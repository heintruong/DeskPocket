// The turns of a card: one card is one piece of work, one turn is one thing you said and what came of it.
// Pure functions that change the card in place; the desk (src/app.js) and scripts/turns-test.mjs share them.
//   card.turns: [{id, text, atts, state: 'running'|'done'|'stopped'|'error', logs, events, stream, body, todos, lists, error}]; todos: null until the backend sends a list in that turn
//   card.queue: [{id, text, atts, auto?}] said while Claude was still busy, not read yet; auto: a button wrote it (Tiếp tục), not you
//   atts: the files that went along ([{name, kind, thumb?}], src/attach.js); these functions only carry them

import { COMPACT } from './wire.js';

const fresh = ({ id, text, atts = [] }) => ({ id, text, atts, state: 'running', logs: [], events: [], stream: '', body: null, todos: null, lists: [], error: null });

export const last = c => c.turns?.at(-1);
// Texts going back to the prompt box, in the order you said them. A `/compact` goes last: in front, sending the box again would squeeze
// the context with your real question as a note to it, and nobody would answer that question.
export const rejoin = texts => texts.filter(Boolean).sort((a, b) => COMPACT.test(a) - COMPACT.test(b)).join('\n');
export function enqueue(c, { id, text, atts = [], auto }) { (c.queue ??= []).push({ id, text, atts, ...(auto && { auto }) }); }

// Claude starts on this text: a new turn, or the same turn all over again when the id is the last one's (Thử lại)
export function begin(c, t) {
  c.turns ??= [];
  const l = last(c), mine = c.queue?.find(q => q.id === t.id) ?? (l?.id === t.id ? l : null);
  c.queue = (c.queue ?? []).filter(q => q.id !== t.id);
  t = { ...t, atts: t.atts ?? mine?.atts }; // the backend need not repeat the files of a text the card already has
  if (l?.id === t.id) return void (c.turns[c.turns.length - 1] = fresh(t));
  if (l?.state === 'running') finish(c, 'done');
  c.turns.push(fresh(t));
}

// The last turn is over. The final text replaces what streamed; without one, what streamed stays as the answer.
export function finish(c, state, { body, error } = {}) {
  const l = last(c); if (!l) return;
  Object.assign(l, { state, body: body ?? (l.stream || l.body), stream: '', error: error ?? null });
}

// What a backend's update says about the last turn, once the card took its `status`: the answer replaces what streamed, `done` or `error`
// ends a turn that is running. `done` for a turn without an answer: you pressed Stop, and the card is 'stopped' too.
export function settle(c, { status, body, error }) {
  const l = last(c); if (!l) return;
  if (body != null) { l.body = body; l.stream = ''; }
  const answered = l.body != null && !l.stream; // its answer may have come before, with other texts still waiting
  if (l.state === 'running' && ['done', 'error'].includes(status)) finish(c, status === 'error' ? 'error' : answered ? 'done' : 'stopped', { body, error });
  if (c.status === 'done' && l.state === 'stopped') c.status = 'stopped';
}

// You pressed Stop on the last turn and nothing was said since: the card offers Tiếp tục. `retry: false`: its session is gone.
// A stopped /compact left no work half done.
export const resumable = c => c.status === 'stopped' && last(c)?.state === 'stopped' && !c.queue?.length && c.retry !== false && !COMPACT.test(last(c).text);

// Claude's list of steps, [{t, done, now?}] (now: at work on it), lives on across turns: this is the turn that
// holds its latest version, an empty one too. A question in between does not hide it.
export const listed = c => c?.turns?.findLast(t => t.todos);
// A long list folds the steps that are over into one line; `fold` is empty for a short one
export function foldTodos(l, max = 10) {
  const long = l.length > max;
  return { fold: long ? l.filter(x => x.done) : [], rows: long ? l.filter(x => !x.done) : l };
}

// What Claude never read leaves the queue (id: just that one) and goes back to the prompt box, in the order it was typed.
// Not what a button wrote: you never typed it, and the button is there again.
export function unqueue(c, id) {
  const q = c.queue ?? [], out = q.filter(x => !id || x.id === id);
  c.queue = q.filter(x => !out.includes(x));
  return out.filter(x => !x.auto);
}

// You changed the chip of a card to `p` (model, mode, effort). The backend has to keep it (`send(cfg)` → Promise): refused, the chip goes back to the last one
// it did keep, so the chip never shows a permission mode that a reload would not bring back. Changes in a row go one by one; a later one stays on show.
export async function repick(c, p, send) {
  const kept = c.kept ??= { cfg: { ...c.cfg }, lowered: c.lowered, n: 0 }; // what the backend has, while changes are on their way
  Object.assign(c.cfg, p); if (p.mode) delete c.lowered;
  const mine = { cfg: { ...c.cfg }, lowered: c.lowered }; kept.n++;
  try { await send(mine.cfg); Object.assign(kept, mine); }
  finally {
    if (!--kept.n) {
      delete c.kept;
      for (const k of ['model', 'mode', 'effort']) if (c.cfg[k] === mine.cfg[k]) c.cfg[k] = kept.cfg[k]; // set by something else since: that stays
      if (kept.lowered && c.cfg.mode === kept.cfg.mode) c.lowered = kept.lowered;
    }
  }
}

// A list Claude made belongs to the turn it was made in: {id, title, items: [{title, detail, ref, card, asked}], sel}.
// The same id again in that turn replaces it; a row that already has a card keeps it. `card`: the id of the card a row became.
export const same = (a, b) => a.title === b.title && (a.ref || '') === (b.ref || '') && (a.detail || '') === (b.detail || '');
export function putList(c, { id, title, items }) {
  const ls = last(c)?.lists; if (!ls) return;
  let l = ls.find(x => x.id === id); if (!l) ls.push(l = { id, items: [] });
  const old = l.items;
  Object.assign(l, { title, sel: new Set(), items: items.map(i => { const o = old.find(x => same(x, i)); return { ...i, card: o?.card ?? null, asked: o?.asked ?? false }; }) });
}
// A card was born from this one: it belongs to the row you pressed (`asked`), if there is one
export function claim(c, card) {
  const row = c.turns.flatMap(t => t.lists).flatMap(l => l.items).find(i => i.asked && same(i, { ...card, detail: card.summary }));
  if (row) Object.assign(row, { card: card.id, asked: false });
  return !!row;
}

// `/rewind`: the questions of this card you can go back to before, newest first. `after`: the turn to branch from; null: nothing came
// before it, so asking it again is a new conversation. The first question of a branch is not here: what Claude knew
// before it is not in this card. Nor is that of a card from a terminal whose older turns did not come along (`origin`, `trimmed`).
// ponytail: a card made from a row without a `ref`, opened again without the card it came from, passes for a first card (its `summary` tells
// nothing: every turn writes one). Asking again then leaves the work of that row out; the daemon would have to say where the card came from
export const rewinds = c => (c.turns ?? []).map((t, i, l) => ({ id: t.id, text: t.text, files: t.atts.length, after: l[i - 1]?.id ?? null }))
  .filter(t => t.after || t.text && !(c.parent || c.meta || c.ref || c.origin && c.trimmed)).reverse();

// `/clear` and `/rewind` are the desk's own and never reach Claude Code, whatever follows them: → ['clear' | 'rewind', the text after it] or null.
// `/reset` and `/new` are other names of `/clear` there, unless a skill has that very name: Claude Code runs the skill then. has(name): is there one?
export const ownCommand = (text, has = () => false) => {
  const m = /^\/(clear|reset|new|rewind)(?:\s+([\s\S]*))?$/i.exec(text ?? ''), n = m?.[1].toLowerCase(), alias = n === 'reset' || n === 'new';
  return m && !(alias && has(n)) ? [alias ? 'clear' : n, m[2] ?? ''] : null;
};
