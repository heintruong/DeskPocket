// The marks of a card: one line per thing that happened to a piece of work, shown on its Tiến độ card (docs/UI-SPEC.md §2).
// Pure functions that change the list in place; src/app.js, src/beside.js and scripts/marks-test.mjs share them.
//   card.marks: [{k, t, at, n?, cmd?}]   k: ask | you | todo | files | doc | done | bad, noted by the desk; claude: set by Claude (desk.mark)
//   n, cmd: how many permissions in a row this line stands for, and the last command allowed

const MAX = 120; // characters
const KEEP = 500; // ponytail: older marks are dropped for good; keep them somewhere else if someone needs a full history
export const DONE = 'Xong lượt này';
const line = t => { const a = [...String(t ?? '').replace(/\s+/g, ' ').trim()]; return a.length > MAX ? a.slice(0, MAX - 1).join('') + '…' : a.join(''); };
const allowed = (n, cmd, at) => ({ k: 'you', t: line(n > 1 ? `Bạn đã cho phép ${n} lần, gần nhất: ${cmd}` : `Bạn đã cho phép: ${cmd}`), at, n, cmd });

export function addMark(ms, k, t, at = Date.now()) {
  if (k === 'files') { // one line per turn: the count grows
    const i = ms.findLastIndex(m => m.k === 'files');
    if (i > ms.findLastIndex(m => m.k === 'ask')) {
      ms.splice(i, 1);
      const a = ms[i - 1], b = ms[i]; // the permissions it stood between are in a row now
      if (a?.n && b?.n) ms.splice(i - 1, 2, allowed(a.n + b.n, b.cmd, b.at));
    }
  }
  t = line(t);
  if (t) ms.push({ k, t, at });
  if (ms.length > KEEP) ms.splice(0, ms.length - KEEP);
}

// You allowed `cmd`. Permissions in a row are one line that counts, so long work is not 20 lines alike.
export function addAllowed(ms, cmd, at = Date.now()) {
  const n = ms.at(-1)?.n ?? 0;
  if (n) ms.pop();
  ms.push(allowed(n + 1, line(cmd), at));
  if (ms.length > KEEP) ms.splice(0, ms.length - KEEP);
}

// Claude starts on `t`; `before` is the last turn as it was. One that has its answer but was never closed, because `t` was waiting, is done.
export function addTurn(ms, before, t) {
  if (before?.state === 'running' && before.id !== t.id && before.body != null) addMark(ms, 'done', DONE);
  addMark(ms, 'ask', String(t.text ?? '').trim() || 'Bắt đầu');
}

// The todos that went from open to done between two lists of one turn. A new turn starts with an empty list, and one that arrives
// already done was carried over from the turn before (daemon/translate.js, next): its mark is there.
export function addTodos(ms, before, now) {
  const names = done => before.filter(x => x.done === done).map(x => x.t), was = names(true), open = names(false);
  const take = (l, t) => { const i = l.indexOf(t); return i >= 0 && !!l.splice(i, 1); }; // two todos may have the same name
  for (const x of now) if (x.done && !take(was, x.t) && take(open, x.t)) addMark(ms, 'todo', x.t);
}

// A plain question and its answer need no Tiến độ card: something has to have happened in between
export const worth = ms => !!ms?.some(m => !['ask', 'done', 'bad'].includes(m.k));
