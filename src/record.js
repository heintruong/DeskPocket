// The data of a card, built from what a backend says about it. The desk (src/app.js) and the daemon (daemon/saved.js) share these
// functions, so a card saved by the daemon is the card you saw. No DOM, no effects, and no words of our own: what the user reads comes in as data.
//   apply(card, msg)        one message changes the card in place
//   pack(card)              the part of a card worth keeping, as plain JSON (no page state, no Map or Set)
//   readCard(json)          the card again, or null when the JSON is not one; readCards(list) does a whole desk
//   revive(card)            a card that was at work when it was saved is a stopped one
//   forPage(packed)         what of a packed card the page gets: not the session ids, nor the rest that only the daemon needs
//   readView(json)          how a desk is laid out, or null; hold(view, id, text) keeps unread text as a draft
//   readPart(json)          some parts of a layout (what a page tells the daemon, what the daemon tells the other pages), or null; mergeView,
//                           diffView, rebase put parts together, find what changed, and keep what you did here over what another page did
//   worth(card)             is there anything in it to come back to? An empty branch is not kept when you close it
//   trim(packed, max)       a packed card of at most `max` bytes, the oldest and heaviest details going first
// Table of cases: docs/plans/2026-12-24-lat-3-luu-tru.md. Checked by scripts/record-test.mjs.
import { last, begin, settle, finish, putList, unqueue, rejoin } from './turns.js';
import { KINDS, FILES } from './artifact.js';
import { MAX_THUMB, SHOT_CODES, WATCH_CODES } from './wire.js';

/* ===== messages: `t` and its fields are those of src/wire.js (FROM_DAEMON), plus `decide {note, turn}`: your answer to an `ask`, in words,
   and the turn (the object, null for none) that was the last one when it was asked ===== */
const APPLY = {
  turn(c, { id, text, atts }) { delete c.halted; delete c.lowered; delete c.retry; begin(c, { id, text, atts }); }, // on the move again
  unsent: (c, { id }) => unqueue(c, id), // → what goes back to the prompt box
  update(c, { patch }) {
    const { body, todos, ...rest } = patch, t = last(c); // body and todos belong to the last turn; error to the card and to the turn it ended
    Object.assign(c, rest);
    if (t && todos) t.todos = todos;
    if (patch.changes) { c.changed = t; if (c.recount) c.recount = 'new'; } // the turn that last changed the files
    settle(c, patch);
  },
  // what you chose for this card, on whichever page. A new mode is your own choice: the line about the old one going back to asking is done with
  cfg(c, { cfg }) { if (cfg.mode && cfg.mode !== c.cfg?.mode) delete c.lowered; Object.assign(c.cfg ??= {}, cfg); },
  usage(c, { context }) { c.context = context; },
  stream(c, { text }) { const t = last(c); if (t) t.stream += text; },
  log(c, { line }) { last(c)?.logs.push(line); },
  list: (c, l) => putList(c, l),
  // a picture a tool gave back. `code`: one that cannot be shown, only counted. `thumb`: the small copy of a picture that is there already → was it still missing?
  shot(c, { id, tool, code, thumb }) {
    if (thumb) { const s = c.turns.flatMap(t => t.shots ?? []).find(s => s.id === id && !s.thumb); if (s) s.thumb = thumb; return !!s; }
    const t = last(c); if (!t) return;
    const l = t.shots ??= [], s = code && l.find(s => s.code === code);
    if (s) s.n++; else l.push(code ? { tool, code, n: 1 } : { id, tool });
  },
  // something the agent made; the same id again is a new version of it → the artifact, null for a kind nobody can show
  // `as`: the id it gets when it comes without one; such a thing is always new
  // One of FILES has a single, empty version; `size` and `at` (ms) are those of the file on the disk, and the same id again only brings them up to date
  attach(c, { id, as, kind, title, content, path, size, at }) {
    if (!KINDS.includes(kind)) return null;
    const list = c.artifacts ??= [], file = FILES.includes(kind), text = file ? '' : String(content ?? '');
    let a = id != null && list.find(x => x.id === String(id));
    if (!a) list.push(a = { id: String(id ?? as), kind, title: title || '', path, versions: [] });
    else {
      if (FILES.includes(a.kind) !== file) { a.versions = []; delete a.size; delete a.at; } // a document became a picture, or the other way round
      Object.assign(a, { kind, title: title || a.title, path: path ?? a.path });
    }
    if (file) Object.assign(a, { size, at });
    if (a.versions.at(-1)?.content !== text) a.versions.push({ content: text, at: Date.now() });
    return a;
  },
  // the card waits for you; the question stays in the turn's history. A plan is an artifact too: its versions stay
  ask(c, { kind, data }) {
    if (kind === 'plan') APPLY.attach(c, { id: 'plan', kind: 'md', content: data.plan });
    const { sel, ...asked } = data;
    note(last(c), { k: 'ask', kind, ...asked });
    c.status = 'wait';
  },
  decide(c, { note: t, turn = last(c) }) {
    if (!t) return; // cancelled, nothing was decided
    note(turn, { k: 'decide', t });
    c.status = 'working';
  },
  compact: (c, { state, auto }) => note(last(c), { k: 'compact', state, auto }), // the context was squeezed (or not): src/wire.js
  watch: (c, { code, tool, min }) => note(last(c), { k: 'watch', code, ...(tool && { tool }), min }), // the daemon stepped in: src/wire.js
};
const note = (t, e) => t?.events.push({ ...e, at: t.logs.length });
export const apply = (c, m) => APPLY[m.t]?.(c, m);

/* ===== to JSON and back ===== */
const str = v => typeof v === 'string', obj = v => !!v && typeof v === 'object' && !Array.isArray(v), arr = f => v => Array.isArray(v) && v.every(f);
const num = Number.isFinite, one = (...l) => v => l.includes(v), bool = v => typeof v === 'boolean';
const shape = (must, may = {}) => v => obj(v) && Object.keys(must).every(k => must[k](v[k])) && Object.keys(may).every(k => v[k] == null || may[k](v[k]));
const ATT = shape({ name: str, kind: str }), DIFF = shape({ k: one('+', '-', ' '), t: str });
// What a card shows goes through these, field by field: a file on the disk is not to be trusted, and one odd value would break the drawing of the card
const PART = shape({ text: str, more: num }), ASKED = { plan: shape({ plan: str }), choice: shape({ question: str, options: arr(shape({ label: str }, { hint: str })) }),
  perm: shape({ command: str }, { tool: str, outside: bool, mcp: shape({ server: str, tool: str, args: arr(shape({ k: str, v: PART })) }), change: shape({ new: PART }, { old: PART, over: bool, all: bool, mode: str, cell: str, outside: str }) }) };
const EVENT = v => shape({ at: num })(v) && (v.k === 'decide' ? str(v.t) : v.k === 'compact' ? one('done', 'none', 'failed')(v.state) : v.k === 'watch' ? shape({ code: one(...WATCH_CODES), min: num }, { tool: str })(v) : v.k === 'ask' && Object.hasOwn(ASKED, v.kind) && ASKED[v.kind](v));
const CHANGE = shape({ path: str, status: one('modified', 'added', 'deleted', 'renamed') }, { lines: arr(DIFF), from: str, add: num, del: num, via: str, hidden: str, kind: one(...FILES, 'other'), size: num, at: num });
const LIST = shape({ id: str, items: arr(shape({ title: str }, { detail: str, ref: str, card: str })) }, { title: str });
// The small copy of a picture. It goes into an <img> as it is
export const isThumb = v => str(v) && v.length <= MAX_THUMB && /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
const SHOT = shape({ tool: str }, { id: v => str(v) && /^[\w-]{1,64}$/.test(v), thumb: isThumb, code: one(...SHOT_CODES), n: num });
const STEP = shape({ t: str }, { done: bool, now: bool });
const TASKS = arr(v => Array.isArray(v) && v.length === 2 && str(v[0]) && STEP(v[1]));
// Every field that is kept, with its type. What is not here lives on the page only: el, decide, busy, sel, thumb…
const TURN = {
  must: { id: str, text: str, state: v => ['running', 'done', 'stopped', 'error'].includes(v), atts: arr(ATT), logs: arr(str), events: arr(EVENT), lists: arr(LIST) },
  // sid, lastUuid, cut, lost, tasks: the daemon's own, to go on with the session (daemon/sessions.js, `Turn`)
  may: { body: str, error: str, todos: arr(STEP), shots: arr(SHOT), sid: str, lastUuid: str, cut: bool, lost: bool, tasks: TASKS },
};
// The id of a card, as the daemon makes them: `d1`, or `<tab>-d1`. It goes into the page as it is. The digits have an end, or counting on from them stops being exact
export const isId = v => str(v) && /^([a-z0-9-]+-)?d\d{1,15}$/.test(v);
const FEW = shape({ files: arr(str) }, { more: num });
const CARD = {
  must: { id: isId, type: str,
    status: str, turns: arr(shape(TURN.must, TURN.may)) },
  may: { parent: str, title: str, summary: str, meta: str, ref: str, file: str, assignee: shape({ name: v => str(v) && v !== '' }, { color: str }), error: str, next: shape({ actions: arr(shape({ label: str }, { prompt: str })) }, { ask: str }), context: num, retry: bool, changed: str, draft: str,
    changes: arr(CHANGE), queue: arr(shape({ id: str, text: str, atts: arr(ATT) })),
    artifacts: arr(shape({ id: str, kind: v => KINDS.includes(v), title: str, versions: v => arr(shape({ content: str }, { at: num }))(v) && v.length > 0 }, { path: str, size: num, at: num })),
    lowered: bool, // its permission mode went back to asking when the app was opened again
    bring: shape({}, { left: num, done: num, nested: FEW, auto: FEW, old: shape({ n: num, at: str }), no: v => FEW(v) && str(v.code) }), // what of that copy is not back in your folder yet: `Bring` in src/wire.js
    apart: shape({ from: str, branch: str }, { dirty: num }), // it works in a copy of the repo of its own (daemon/apart.js); cfg.folder is where that copy is
    halted: bool, trimmed: bool, // stopped because the app closed, not by you · part of its history was cut away
    origin: shape({ from: one('terminal', 'terminal-open', 'terminal-busy'), turn: str }), // split off from a session in a terminal · one that was open there · and was at work on a text that did not come along
    recount: one('old', 'new'), // `changes` after the app was opened again: the list from before · a new one, counted from then
    base: v => obj(v) && str(v.sid) && str(v.lastUuid) && TASKS(v.tasks), // where a branch goes on from when the card it came from is not on the desk
    cfg: shape({ model: str, effort: str, mode: str }, { folder: str }), from: shape({ card: str, turn: str }, { list: str, row: num }) }, // the daemon's own (the page gets cfg)
};
const only = (o, { must, may }) => { const out = {}; for (const k of [...Object.keys(must), ...Object.keys(may)]) if (o[k] != null) out[k] = o[k]; return out; };
const attsOf = l => (l ?? []).map(({ name, kind }) => ({ name, kind })); // never the content, nor the thumbnail made from it

export function pack(c) {
  const out = only(c, CARD);
  out.turns = c.turns.map(t => ({
    ...only(t, TURN), atts: attsOf(t.atts), body: t.stream || t.body, // what was streaming is what there is of an answer
    state: t.state === 'running' && t.body != null && !t.stream ? 'done' : t.state, // answered: only the next text was still to come
    lists: t.lists.map(({ id, title, items }) => ({ id, title, items: items.map(({ title, detail, ref, card }) => ({ title, detail, ref, card })) })),
    ...(t.tasks ? { tasks: [...t.tasks] } : {}),
  }));
  out.queue = (c.queue ?? []).map(q => ({ ...q, atts: attsOf(q.atts) }));
  if (c.changed) out.changed = c.changed.id; // a turn of this card
  if (c.base) out.base = { ...c.base, tasks: [...c.base.tasks] };
  return out;
}

export function forPage({ from, base, draft, ...c }) { // draft: goes with the layout (hold)
  return { ...c, turns: c.turns.map(({ sid, lastUuid, cut, lost, tasks, ...t }) => t) };
}

export function readCard(j) {
  if (!shape(CARD.must, CARD.may)(j)) return null;
  const c = only(structuredClone(j), CARD);
  c.turns = c.turns.map(t => ({ body: null, todos: null, error: null, ...only(t, TURN), stream: '', ...(t.state === 'running' && { stream: t.body ?? '', body: null }), ...(t.tasks ? { tasks: new Map(t.tasks) } : {}),
    lists: t.lists.map(l => ({ ...l, sel: new Set(), items: l.items.map(i => ({ ...i, card: i.card ?? null, asked: false })) })) }));
  c.queue ??= [];
  if (c.bring) delete c.bring.going; // nothing goes on by itself after a restart
  if (c.base) c.base = { ...c.base, tasks: new Map(c.base.tasks) };
  if (c.changed) c.changed = c.turns.find(t => t.id === c.changed);
  return c;
}

export const worth = c => !!(c.turns.length || c.title || c.draft || c.queue?.length);

// A parent always comes before its children. One that is not there, for whatever reason: the card stands on its own.
// rest: gets the elements that were not taken (odd, or an id that is there already), as they are
export function readCards(list, rest) {
  const out = new Map();
  for (const j of Array.isArray(list) ? list : []) {
    const c = readCard(j); if (!c || out.has(c.id)) { rest?.push(j); continue; }
    if (!out.has(c.parent)) delete c.parent;
    out.set(c.id, c);
  }
  return [...out.values()];
}

// Nothing runs after a restart, and nobody waits for your answer any more. Changes a card from readCard in place.
export function revive(c) {
  const l = last(c);
  if (['working', 'wait'].includes(c.status)) {
    const answered = l?.body != null && !l.stream; // as in settle and pack: only other texts were still waiting
    if (l?.state === 'running') { finish(c, answered ? 'done' : 'stopped'); if (!answered) c.halted = true; }
    c.status = l?.state ?? 'todo'; // its last text never started: the card is what it was before
  }
  if (c.status === 'error' && l?.atts.length) c.retry = false; // its files are gone
  const back = unqueue(c).map(q => q.text);
  if (back.length) c.draft = rejoin([...back, c.draft]);
  return c;
}

/* ===== how a desk is laid out: {cam?, cards: {[id]: place}, notes, groups?}. The page says it, the daemon keeps it (docs/ARCHITECTURE.md §6) ===== */
export const MAX_VIEW = 256 * 1024;
const at = v => num(v) && Math.abs(v) < 1e7;
// w, h: only when you changed the size · pins: artifact id → the place of its card, null for one you closed (it does not come out again)
const PLACE = { must: {}, may: { x: at, y: at, w: at, h: at, moved: bool, slot: v => Number.isInteger(v) && v >= 0 && v < 100, fresh: bool, draft: str } };
const NOTE = { must: { x: at, y: at, text: str }, may: {} }, CAM = { must: { x: at, y: at, k: v => num(v) && v >= .1 && v <= 4 }, may: {} };
// a named frame around whole pieces of work, by the id of their first card (src/groups.js). An id may have no card: closed work remembers its frame
export const MAX_GROUPS = 50, MAX_GROUP_CARDS = 200, MAX_GROUP_NAME = 60;
const isKey = v => str(v) && v !== '' && v.length <= 64;
const GROUP = { must: { id: isKey, name: v => str(v) && v.length <= MAX_GROUP_NAME, cards: v => arr(isKey)(v) && v.length <= MAX_GROUP_CARDS }, may: { folded: bool } };
const read = (v, s) => shape(s.must, s.may)(v) ? only(v, s) : undefined;
const all = (o, f) => { const l = obj(o) && Object.entries(o).filter(([k]) => !(k in {})).map(([k, v]) => [k, f(v)]); return l && l.every(([, v]) => v !== undefined) ? Object.fromEntries(l) : undefined; };
function place(v) {
  const p = read(v, PLACE); if (!p || v.pins == null) return p;
  const pins = all(v.pins, x => x === null ? null : read(x, PLACE));
  return pins && { ...p, pins };
}
function groupsOf(l) {
  if (!Array.isArray(l) || l.length > MAX_GROUPS) return undefined;
  const out = l.map(g => read(g, GROUP));
  return out.includes(undefined) || new Set(out.map(g => g.id)).size < out.length ? undefined : out;
}
const notesOf = l => { const out = Array.isArray(l) ? l.map(n => read(n, NOTE)) : [undefined]; return out.includes(undefined) ? undefined : out; };
const PARTS = { cam: v => read(v, CAM), cards: v => all(v, place), notes: notesOf, groups: groupsOf };
// Some parts of a layout: what is missing stays as it is. One odd part and none of it counts
export function readPart(j) {
  if (!obj(j)) return null;
  const out = {};
  for (const k in PARTS) if (j[k] != null && (out[k] = PARTS[k](j[k])) === undefined) return null;
  return out;
}
export function readView(j) { const v = readPart(j); return v?.cards && v.notes ? v : null; }

// ponytail: a place, all notes, all frames: each is taken whole and the last page to send wins. Notes one by one need an id for each
export const mergeView = (view, part) => ({ ...view, ...part, cards: { ...view.cards, ...part.cards } });
const alike = (a, b) => a === b || !!a && !!b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)
  && Object.keys({ ...a, ...b }).every(k => alike(a[k], b[k])); // a field that is undefined is one that is not there
/** The parts of `now` that are not in `base`, or null when there are none. No `groups` in a layout: no frames. */
export function diffView(base, now) {
  const cards = Object.entries(now.cards).filter(([id, p]) => !alike(p, base.cards[id])), out = cards.length ? { cards: Object.fromEntries(cards) } : {};
  for (const k of ['cam', 'notes']) if (now[k] && !alike(now[k], base[k])) out[k] = now[k];
  if (!alike(now.groups ?? [], base.groups ?? [])) out.groups = now.groups ?? [];
  return Object.keys(out).length ? out : null;
}
/** The desk was `base`, here it became `now`, elsewhere `to`: what you did here stays, the rest is as in `to`. A place goes field by field, so
 *  one page can move a card while another writes in it. The camera is the one here. */
export function rebase(base, now, to) {
  const mine = k => now[k] && !alike(now[k], base[k]) ? now[k] : to[k];
  const cards = Object.entries(to.cards).map(([id, p]) => {
    const was = base.cards[id] ?? {}, cur = now.cards[id]; if (!cur) return [id, p];
    return [id, Object.fromEntries([...Object.keys(PLACE.may), 'pins'].map(k => [k, alike(cur[k], was[k]) ? p[k] : cur[k]]).filter(([, v]) => v !== undefined))];
  });
  const groups = alike(now.groups ?? [], base.groups ?? []) ? to.groups : now.groups ?? [], cam = now.cam ?? to.cam;
  return { ...(cam && { cam }), cards: Object.fromEntries(cards), notes: mine('notes') ?? [], ...(groups && { groups }) };
}
// Text Claude never read goes in front of what you typed since: there it stays until you send it or change it
export function hold(view, id, text) {
  const p = view.cards[id] ??= {};
  p.draft = rejoin([text, p.draft]);
}

/* ===== a card that got too big ===== */
export const sizeOf = v => new TextEncoder().encode(JSON.stringify(v) ?? '').length;
const turnsOf = (c, f) => ({ ...c, turns: c.turns.map((t, i) => i < c.turns.length - 1 ? f(t) : t) }); // never the last one
const versions = n => c => c.artifacts ? { ...c, artifacts: c.artifacts.map(a => ({ ...a, versions: a.versions.slice(-n) })) } : c;
const noText = s => s && { ...s, text: '' };
const CUTS = [
  c => turnsOf(c, t => t.shots ? { ...t, shots: t.shots.map(({ thumb, ...s }) => s) } : t),
  versions(5), versions(2), versions(1),
  c => ({ ...c, turns: c.turns.map(t => ({ ...t, events: t.events.map(e => e.change ? { ...e, change: { ...e.change, old: noText(e.change.old), new: noText(e.change.new) } } : e) })) }),
  c => c.changes ? { ...c, changes: c.changes.map(({ lines, ...f }) => ({ ...(lines && { add: lines.filter(l => l.k === '+').length, del: lines.filter(l => l.k === '-').length }), ...f })) } : c, // the counts stay
  c => turnsOf(c, t => ({ ...t, logs: [] })),
];
// Your questions, the session ids and the list of steps always stay, and so does the last turn: a card may still be over `max` after this.
export function trim(c, max) {
  if (sizeOf(c) <= max) return c;
  for (const cut of CUTS) if (sizeOf(c = cut(c)) <= max) return c;
  let over = sizeOf(c = { ...c, trimmed: true }) - max;
  return turnsOf(c, t => { // the oldest first
    if (over <= 0) return t;
    const less = { ...t, body: null, events: [] };
    over -= sizeOf(t) - sizeOf(less);
    return less;
  });
}
