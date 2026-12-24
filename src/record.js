// The data of a card, built from what a backend says about it. The desk (src/app.js) and the daemon (daemon/saved.js) share these
// functions, so a card saved by the daemon is the card you saw. No DOM, no effects, and no words of our own: what the user reads comes in as data.
//   apply(card, msg)        one message changes the card in place
//   pack(card)              the part of a card worth keeping, as plain JSON (no page state, no Map or Set)
//   readCard(json)          the card again, or null when the JSON is not one; readCards(list) does a whole desk
//   revive(card)            a card that was at work when it was saved is a stopped one
//   trim(packed, max)       a packed card of at most `max` bytes, the oldest and heaviest details going first
// Table of cases: docs/plans/2026-12-24-lat-3-luu-tru.md. Checked by scripts/record-test.mjs.
import { last, begin, settle, finish, putList, unqueue } from './turns.js';
import { KINDS } from './artifact.js';

/* ===== messages: `t` and its fields are those of src/wire.js (FROM_DAEMON), plus `decide {note, turn}`: your answer to an `ask`, in words,
   and the turn (the object, null for none) that was the last one when it was asked ===== */
const APPLY = {
  turn: (c, { id, text, atts }) => begin(c, { id, text, atts }),
  unsent: (c, { id }) => unqueue(c, id), // → what goes back to the prompt box
  update(c, { patch }) {
    const { body, todos, ...rest } = patch, t = last(c); // body and todos belong to the last turn; error to the card and to the turn it ended
    Object.assign(c, rest);
    if (t && todos) t.todos = todos;
    if (patch.changes) c.changed = t; // the turn that last changed the files
    settle(c, patch);
  },
  usage(c, { context }) { c.context = context; },
  stream(c, { text }) { const t = last(c); if (t) t.stream += text; },
  log(c, { line }) { last(c)?.logs.push(line); },
  list: (c, l) => putList(c, l),
  // something the agent made; the same id again is a new version of it → the artifact, null for a kind nobody can show
  // `as`: the id it gets when it comes without one; such a thing is always new
  attach(c, { id, as, kind, title, content, path }) {
    if (!KINDS.includes(kind)) return null;
    const list = c.artifacts ??= [], text = String(content ?? '');
    let a = id != null && list.find(x => x.id === String(id));
    if (!a) list.push(a = { id: String(id ?? as), kind, title: title || '', path, versions: [] });
    else Object.assign(a, { kind, title: title || a.title, path: path ?? a.path });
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
};
const note = (t, e) => t?.events.push({ ...e, at: t.logs.length });
export const apply = (c, m) => APPLY[m.t]?.(c, m);

/* ===== to JSON and back ===== */
const str = v => typeof v === 'string', obj = v => !!v && typeof v === 'object' && !Array.isArray(v), arr = f => v => Array.isArray(v) && v.every(f);
const num = v => typeof v === 'number', bool = v => typeof v === 'boolean';
const shape = (must, may = {}) => v => obj(v) && Object.keys(must).every(k => must[k](v[k])) && Object.keys(may).every(k => v[k] == null || may[k](v[k]));
const ATT = shape({ name: str, kind: str }), DIFF = shape({ k: str, t: str });
const LIST = shape({ id: str, items: arr(shape({ title: str }, { detail: str, ref: str, card: str })) }, { title: str });
// Every field that is kept, with its type. What is not here lives on the page only: el, decide, busy, sel, thumb…
const TURN = {
  must: { id: str, text: str, state: v => ['running', 'done', 'stopped', 'error'].includes(v), atts: arr(ATT), logs: arr(str), events: arr(shape({ k: str, at: num })), lists: arr(LIST) },
  // sid, lastUuid, cut, tasks: the daemon's own, to go on with the session (daemon/sessions.js, `Turn`)
  may: { body: str, error: str, todos: arr(shape({ t: str })), sid: str, lastUuid: str, cut: bool, tasks: arr(v => Array.isArray(v) && v.length === 2 && str(v[0]) && obj(v[1])) },
};
const CARD = {
  must: { id: str, type: str, status: str, turns: arr(shape(TURN.must, TURN.may)) },
  may: { parent: str, title: str, summary: str, meta: str, ref: str, file: str, assignee: obj, error: str, next: obj, context: num, retry: bool, changed: str, draft: str,
    changes: arr(shape({ path: str, status: str }, { lines: arr(DIFF) })), queue: arr(shape({ id: str, text: str, atts: arr(ATT) })),
    artifacts: arr(shape({ id: str, kind: v => KINDS.includes(v), title: str, versions: v => arr(shape({ content: str }))(v) && v.length > 0 }, { path: str })),
    halted: bool, trimmed: bool, // stopped because the app closed, not by you · part of its history was cut away
    cfg: obj, seed: str, from: shape({ card: str, turn: str }) }, // the daemon's own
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
  return out;
}

export function readCard(j) {
  if (!shape(CARD.must, CARD.may)(j)) return null;
  const c = only(structuredClone(j), CARD);
  c.turns = c.turns.map(t => ({ body: null, todos: null, error: null, ...only(t, TURN), stream: '', ...(t.state === 'running' && { stream: t.body ?? '', body: null }), ...(t.tasks ? { tasks: new Map(t.tasks) } : {}),
    lists: t.lists.map(l => ({ ...l, sel: new Set(), items: l.items.map(i => ({ ...i, card: i.card ?? null, asked: false })) })) }));
  c.queue ??= [];
  if (c.changed) c.changed = c.turns.find(t => t.id === c.changed);
  return c;
}

// A parent always comes before its children. One that is not there, for whatever reason: the card stands on its own.
export function readCards(list) {
  const out = new Map();
  for (const j of Array.isArray(list) ? list : []) {
    const c = readCard(j); if (!c || out.has(c.id)) continue;
    if (!out.has(c.parent)) delete c.parent;
    out.set(c.id, c);
  }
  return [...out.values()];
}

// Nothing runs after a restart, and nobody waits for your answer any more. Changes a card from readCard in place.
export function revive(c) {
  const l = last(c);
  if (['working', 'wait'].includes(c.status)) {
    if (l?.state === 'running') { finish(c, 'stopped'); c.halted = true; }
    c.status = l?.state ?? 'todo'; // its last text never started: the card is what it was before
  }
  if (c.status === 'error' && l?.atts.length) c.retry = false; // its files are gone
  const back = unqueue(c).map(q => q.text);
  if (back.length) c.draft = [...back, c.draft].filter(Boolean).join('\n');
  return c;
}

/* ===== a card that got too big ===== */
export const sizeOf = v => new TextEncoder().encode(JSON.stringify(v) ?? '').length;
const turnsOf = (c, f) => ({ ...c, turns: c.turns.map((t, i) => i < c.turns.length - 1 ? f(t) : t) }); // never the last one
const versions = n => c => c.artifacts ? { ...c, artifacts: c.artifacts.map(a => ({ ...a, versions: a.versions.slice(-n) })) } : c;
const noText = s => s && { ...s, text: '' };
const CUTS = [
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
