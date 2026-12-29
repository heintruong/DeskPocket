import '../../scripts/fake-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { FolderLock, Limiter, DecisionQueue } from '../queue.js';

const tick = () => new Promise((r) => setImmediate(r));
const state = (p) => { const s = { done: false }; p.then(() => (s.done = true), () => (s.done = true)); return s; };

test('FolderLock: FIFO theo thư mục', async () => {
  const l = new FolderLock();
  const relA = await l.acquire('/x');
  const b = l.acquire('/x'); const sb = state(b);
  const relC = await l.acquire('/y');
  await tick();
  assert.equal(sb.done, false);
  relA();
  const relB = await b;
  relB(); relC();
});

test('FolderLock: hủy bằng signal rời hàng, người sau vẫn có', async () => {
  const l = new FolderLock();
  const relA = await l.acquire('/x');
  const ac = new AbortController();
  const b = l.acquire('/x', ac.signal);
  const c = l.acquire('/x');
  ac.abort();
  await assert.rejects(b, { name: 'AbortError' });
  relA();
  (await c)();
});

test('FolderLock: signal đã hủy sẵn thì ném ngay; hủy sau khi được cấp không hỏng', async () => {
  const l = new FolderLock();
  const pre = new AbortController(); pre.abort();
  await assert.rejects(l.acquire('/x', pre.signal), { name: 'AbortError' });
  const ac = new AbortController();
  const rel = await l.acquire('/x', ac.signal);
  ac.abort();
  const w = l.acquire('/x'); const sw = state(w);
  await tick();
  assert.equal(sw.done, false);
  rel();
  (await w)();
});

test('FolderLock: nhả hai lần là no-op', async () => {
  const l = new FolderLock();
  const rel = await l.acquire('/x');
  const w = l.acquire('/x');
  rel();
  const relW = await w;
  rel(); // không được nhả khóa của W
  const z = l.acquire('/x'); const sz = state(z);
  await tick();
  assert.equal(sz.done, false);
  relW();
  (await z)();
});

test('Limiter(3): 4 việc, 3 chạy, 1 chờ', async () => {
  const lim = new Limiter(3);
  let started = 0; const fins = [];
  const job = () => { started++; return new Promise((r) => fins.push(r)); };
  const ps = [1, 2, 3, 4].map(() => lim.run(job));
  await tick();
  assert.equal(started, 3);
  assert.equal(lim.waiting, 1);
  fins[0]('a');
  await tick();
  assert.equal(started, 4);
  assert.equal(lim.waiting, 0);
  fins.slice(1).forEach((f) => f());
  assert.equal(await ps[0], 'a');
  await Promise.all(ps);
});

test('Limiter: fn lỗi vẫn nhả chỗ; hủy khi chờ thì rời hàng', async () => {
  const lim = new Limiter(1);
  await assert.rejects(lim.run(async () => { throw new Error('x'); }), /x/);
  let fin;
  const p1 = lim.run(() => new Promise((r) => (fin = r)));
  const ac = new AbortController();
  let ran = false;
  const p2 = lim.run(async () => { ran = true; }, ac.signal);
  await tick();
  assert.equal(lim.waiting, 1);
  ac.abort();
  await assert.rejects(p2, { name: 'AbortError' });
  assert.equal(lim.waiting, 0);
  fin(); await p1;
  assert.equal(ran, false);
  assert.equal(await lim.run(async () => 7), 7);
});

test('DecisionQueue: mỗi card một quyết định mở', async () => {
  const q = new DecisionQueue(); const opened = [];
  q.onOpen((a) => opened.push(a));
  const p1 = q.open('a', 'perm', { tool: 'Edit' });
  const p2 = q.open('a', 'perm', { tool: 'Bash' });
  const pb = q.open('b', 'perm', {});
  assert.equal(opened.length, 2); // a#1 và b
  assert.equal(opened[0].card, 'a');
  assert.equal(typeof opened[0].ask, 'string');
  assert.equal(q.answer(opened[0].ask, 'ok'), true);
  assert.equal(await p1, 'ok');
  assert.equal(opened.length, 3);
  assert.equal(opened[2].data.tool, 'Bash');
  assert.notEqual(opened[2].ask, opened[0].ask);
  assert.equal(q.answer(opened[0].ask, 'again'), false);
  q.answer(opened[2].ask, 'two'); assert.equal(await p2, 'two');
  q.answer(opened[1].ask, 'b'); assert.equal(await pb, 'b');
});

test('DecisionQueue: `got` chạy trước khi quyết định kế tiếp mở; `free` thì trả true, không mở', async () => {
  const q = new DecisionQueue(), opened = []; let on = false; q.onOpen((a) => opened.push(a.data));
  const free = () => on, first = q.open('a', 'perm', 1, undefined, { got: (v) => { on = v === 'card'; }, free });
  const rest = [q.open('a', 'perm', 2, undefined, { free }), q.open('a', 'perm', 3), q.open('a', 'perm', 4, undefined, { free })], b = q.open('b', 'perm', 5, undefined, { free });
  q.answer('a1', 'card'); assert.deepEqual([await first, await rest[0], opened, q.has('a')], ['card', true, [1, 5, 3], true]);
  q.answer('a3', false); assert.deepEqual([await rest[1], await rest[2], opened, q.has('a'), q.has('b')], [false, true, [1, 5, 3], false, true]);
  q.answer('a5', false); assert.equal(await b, false);
});

test('DecisionQueue: cancelCard trả giá trị, không onOpen thêm', async () => {
  const q = new DecisionQueue(); const opened = [];
  q.onOpen((a) => opened.push(a));
  const ps = [q.open('a', 'perm', {}), q.open('a', 'perm', {}), q.open('a', 'perm', {})];
  const pb = q.open('b', 'perm', {});
  q.cancelCard('a', false);
  assert.deepEqual(await Promise.all(ps), [false, false, false]);
  assert.equal(opened.length, 2);
  assert.equal(q.answer(opened[0].ask, 1), false);
  q.answer(opened[1].ask, 'b'); assert.equal(await pb, 'b');
});

test('DecisionQueue: cancelAll; answer id lạ', async () => {
  const q = new DecisionQueue(); const opened = [];
  q.onOpen((a) => opened.push(a));
  const ps = [q.open('a', 'k', {}), q.open('a', 'k', {}), q.open('b', 'k', {})];
  q.cancelAll(null);
  assert.deepEqual(await Promise.all(ps), [null, null, null]);
  assert.equal(opened.length, 2);
  assert.equal(q.answer('khong-co', 1), false);
  // dùng lại được sau khi hủy
  const p = q.open('a', 'k', {});
  assert.equal(opened.length, 3);
  q.answer(opened[2].ask, 5); assert.equal(await p, 5);
});

test('acquireTree: đủ mọi chỗ mới giữ, chờ thì không giữ chỗ nào, người tới sau ở thư mục con mới cũng chờ', async () => {
  const p = (...x) => path.resolve('/r', ...x), lock = new FolderLock(), on = new AbortController().signal, log = [], some = () => new Promise(r => setImmediate(r));
  const a = await lock.acquire(p('a')), r = await lock.acquire(p()); await (await lock.acquire(p('khac') + 'x'))();
  let free; const tree = lock.acquireTree([p(), p('../wt')], on, () => log.push('chờ')).then(f => { free = f; });
  r(); await some(); (await lock.acquire(p()))(); // vẫn còn `a`: không giữ `r` trong lúc chờ nó
  a(); await tree; assert.ok(log.length); let got = 0;
  for (const x of [p(), p('a'), p('moi'), p('moi/sau'), p('..')]) lock.acquire(x).then(() => got++);
  await some(); assert.equal(got, 0); await lock.acquire(p('../ngoai')); free(); await some(); assert.equal(got, 5);
  const stop = new AbortController(), no = lock.acquireTree([p()], stop.signal, () => {}); stop.abort(); await assert.rejects(no);
});
