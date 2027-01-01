// Nhiều trang cùng lúc (docs/ARCHITECTURE.md mục 6): bảng "Khi nào dừng" và bản chụp cho trang vào sau. `createPages` và `createAccounts` thật, `query` giả, thư mục nhà tạm.
// Các dòng về HTTP (409 khi `dp-page` sai hay trang đã rời, 503 cho trang thứ 6 ở cổng chính) nằm ở server.test.mjs, về cửa từ xa ở remote.test.mjs.
import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createAccounts } from '../accounts.js';
import { createPages } from '../pages.js';
import { EventEmitter } from 'node:events';
import { createRemote } from '../remote.js';
import { createSaved } from '../saved.js';
import { MAX_PAGES, MAX_TABS } from '../../src/wire.js';
import { readCard } from '../../src/record.js';

process.setMaxListeners(0);
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null };
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const init = (sid = 's1') => ({ type: 'system', subtype: 'init', session_id: sid });
const said = (uuid, ...content) => ({ type: 'assistant', parent_tool_use_id: null, uuid, message: { content } });
const chars = text => ({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
const result = text => ({ type: 'result', subtype: 'success', is_error: false, result: text });

/** `script(options, text, gate, next)`: các tin của một lượt; `gate()` treo tới khi bài gọi `go()`, hoặc tới khi lượt bị hủy · `next()`: tin kế tiếp daemon đẩy vào tiến trình này. */
function world(script) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-pages-'))), home = path.join(root, 'home');
  process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(home);
  let go = () => {}, stopped = 0;
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [] };
    const cut = new Promise((_, no) => options.abortController.signal.addEventListener('abort', () => no(new DOMException('Đã hủy', 'AbortError')))); cut.catch(() => {});
    const gate = () => Promise.race([new Promise(r => { go = r; }), cut]);
    const input = prompt[Symbol.asyncIterator](), next = async () => (await input.next()).value;
    const it = (async function* () { const { message } = await next(); yield* script(options, message.content, gate, next); })();
    return Object.assign(it, { interrupt: async () => { stopped++; options.abortController.abort(); }, getContextUsage: async () => ({ percentage: 7 }) });
  };
  const pages = createPages(), out = []; // `out`: mọi tin daemon phát, cả khi không có trang nào nghe
  const a = createAccounts({ home, query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', stopMs: 20, emit: m => { out.push(m.t); pages.emit(m); } });
  const s = a.of('claude');
  /** Như `events` của daemon/server.js. */
  const enter = async (who = 'local') => {
    const got = [], id = pages.join(m => got.push(structuredClone(m)), who); if (!id) return null;
    const p = { id, got, auto: a.auto(), leave: () => pages.leave(id), all: (t, f = () => true) => got.filter(m => m.t === t && f(m)), last: t => got.findLast(m => m.t === t),
      card: (c = 'd1') => got.findLast(m => m.t === 'restore' && m.id === c)?.data, status: (c = 'd1') => got.findLast(m => m.t === 'update' && m.card === c && m.patch.status)?.patch.status };
    await a.play(id); return p;
  };
  return { a, s, pages, out, enter, go: () => go(), stopped: () => stopped, ask: (p, text = 'việc') => s.ask({ text, cfg: CFG, msg: randomUUID(), by: p.id }) };
}
/** Một lượt: viết "một ", chờ, viết "hai", xong. */
const slow = async function* (o, text, gate) { yield init(); yield chars('một '); await gate(); yield chars('hai'); yield said('u1', { type: 'text', text: 'một hai' }); yield result('một hai'); };
/** Một lượt xin quyền rồi xong. */
const perm = async function* (o) {
  yield init(); const r = await o.canUseTool('Bash', { command: 'rm a' }, { signal: o.abortController.signal });
  yield said('u1', { type: 'text', text: r.behavior }); yield result(r.behavior);
};
const streamed = p => p.all('stream').map(m => m.text).join('');

/* ---------- Trang cuối cùng rời: bảng phần A của docs/plans/2026-12-31-chay-khi-vang.md. Không gì nối Kết nối vào đây nữa: bật hay tắt như nhau ---------- */
test('A1 · một trang rời, còn trang khác: lượt chạy tiếp, quyết định giữ nguyên, trang còn lại không nhận tin gì thêm', async () => {
  const w = world(slow), a = await w.enter(), b = await w.enter();
  await w.ask(a); await until(() => streamed(b) === 'một ', 'chữ'); const n = b.got.length;
  a.leave(); assert.deepEqual([b.got.length, w.stopped()], [n, 0]);
  w.go(); await until(() => b.status() === 'done', 'xong'); assert.deepEqual([streamed(b), b.all('update', m => m.patch.body).at(-1).patch.body], ['một hai', 'một hai']); assert.equal(streamed(a), 'một ', 'trang đã rời không nhận gì nữa');
  const p = world(perm), x = await p.enter(), y = await p.enter();
  await p.ask(x); await until(() => y.last('ask'), 'xin quyền'); x.leave(); await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(await p.s.answer({ ask: y.last('ask').ask, value: true, note: 'ok' }), { ok: true }, 'quyết định còn đó'); await until(() => y.status() === 'done', 'xong');
  assert.equal(y.all('update', m => m.patch.body).at(-1).patch.body, 'allow');
});

test('A2 · trang cuối cùng rời lúc lượt đang chạy: chạy tới xong, trang vào sau thấy đủ, card không mang `halted`', async () => {
  const w = world(slow), a = await w.enter(), b = await w.enter(); await w.ask(a); await until(() => streamed(a), 'chữ');
  a.leave(); b.leave(); await new Promise(r => setTimeout(r, 50)); assert.deepEqual([w.stopped(), w.s.busy()], [0, true], 'quá `stopMs` mà vẫn chạy');
  w.go(); await w.a.idle(); const c = await w.enter();
  assert.deepEqual([w.stopped(), c.card().status, c.card().halted, c.card().turns[0].state, c.card().turns[0].body], [0, 'done', undefined, 'done', 'một hai']);
});

test('A3 · trang cuối cùng rời lúc quyết định đang mở: chờ, trang vào sau nhận lại nó và trả lời được', async () => {
  const p = world(perm), x = await p.enter(); await p.ask(x); await until(() => x.last('ask'), 'xin quyền'); x.leave(); await new Promise(r => setTimeout(r, 30));
  const y = await p.enter(); assert.deepEqual([y.card().status, y.all('ask').map(m => [m.ask, m.again])], ['wait', [[x.last('ask').ask, true]]]);
  assert.deepEqual(await p.s.answer({ ask: y.last('ask').ask, value: true, note: 'ok' }), { ok: true }); await until(() => y.status() === 'done', 'xong'); assert.equal(y.all('update', m => m.patch.body).at(-1).patch.body, 'allow');
});

/** Một lượt viết chữ, chờ, rồi xin quyền. */
const later = async function* (o, text, gate) { yield init(); yield chars('…'); await gate(); yield* perm(o); };
test('A4 · quyết định mới mở lúc không có trang: chạy tới đó thì chờ, hiện khi có trang vào', async () => {
  const w = world(later), a = await w.enter(); await w.ask(a); await until(() => streamed(a), 'chữ'); a.leave(); w.go(); await new Promise(r => setTimeout(r, 30));
  assert.equal(w.s.busy(), true); const b = await w.enter();
  assert.deepEqual([b.card().status, b.all('ask').length, b.last('ask').data.command, b.card().turns[0].events.length], ['wait', 1, 'rm a', 1]);
  await w.s.answer({ ask: b.last('ask').ask, value: false, note: 'không' }); await until(() => b.status() === 'done', 'xong'); assert.equal(b.all('update', m => m.patch.body).at(-1).patch.body, 'deny');
});

test('A5 · câu Claude chưa đọc lúc trang cuối cùng rời: ở lại hàng chờ, được đọc như thường, không về nháp', async () => {
  const w = world(async function* (o, text, gate, next) {
    yield init(); yield chars('một '); await gate(); yield said('u1', { type: 'text', text: 'một' }); yield result('một');
    const { uuid, message } = await next(); yield { type: 'user', isReplay: true, uuid, message }; yield said('u2', { type: 'text', text: 'hai' }); yield result('hai');
  }), a = await w.enter(); await w.ask(a); await until(() => streamed(a), 'chữ');
  await w.s.prompt({ card: 'd1', text: 'câu thêm', cfg: CFG, msg: randomUUID() }); a.leave(); await new Promise(r => setTimeout(r, 30));
  const b = await w.enter(); assert.deepEqual([b.card().queue.map(q => q.text), b.last('desk').held, b.last('desk').view.cards.d1?.draft], [['câu thêm'], undefined, undefined]); b.leave();
  w.go(); await w.a.idle(); const c = await w.enter();
  assert.deepEqual([c.card().status, c.card().queue, c.card().turns.map(t => [t.text, t.body]), w.out.includes('unsent')], ['done', [], [['việc', 'một'], ['câu thêm', 'hai']], false]);
});

test('A6 · việc đang chờ lúc trang cuối cùng rời (chờ tiến trình cũ thoát, kiểm thư mục): chạy tiếp', async () => {
  let n = 0;
  const w = world(async function* (o) {
    yield init(); if (n++) { yield said('u2', { type: 'text', text: 'ok' }); return yield result('ok'); }
    yield chars('…'); await new Promise(r => o.abortController.signal.addEventListener('abort', () => setTimeout(r, 40))); throw new Error('thoát chậm');
  }), a = await w.enter(); await w.ask(a); await until(() => streamed(a), 'chữ'); await w.s.stop({ card: 'd1' });
  const p = w.s.prompt({ card: 'd1', text: 'nữa', cfg: CFG, msg: randomUUID(), by: a.id }); assert.equal(n, 1, 'tiến trình cũ chưa thoát'); a.leave(); assert.deepEqual(await p, { ok: true }); await w.a.idle();
  const b = await w.enter(); assert.deepEqual([n, b.card().status, b.card().turns.map(t => [t.text, t.state])], [2, 'done', [['việc', 'stopped'], ['nữa', 'done']]]);
  const asked = w.ask(b, 'mới'); assert.equal(b.last('root'), undefined, 'còn đang kiểm thư mục'); b.leave(); assert.deepEqual(await asked, { ok: true }); await w.a.idle(); assert.equal((await w.enter()).card('d2').status, 'done');
});

test('A7 · `auto` đang bật, trang cuối cùng rời: lệnh nguy hiểm tới lúc vắng được cho phép, trang vào sau thấy nó vẫn bật', async () => {
  const w = world(later), a = await w.enter(); await w.a.handle.auto({ cmd: true, mcp: false }); await w.ask(a); await until(() => streamed(a), 'chữ'); a.leave(); w.go(); await w.a.idle();
  const b = await w.enter(); assert.deepEqual([b.auto, b.card().status, b.card().turns[0].body, b.card().turns[0].events.length], [{ cmd: true, mcp: false }, 'done', 'allow', 0]);
  // tắt ở trang này thì lúc vắng cũng là tắt
  await w.a.handle.auto({ cmd: false, mcp: false }); await w.ask(b); await until(() => b.all('stream', m => m.card === 'd2').length, 'chữ'); b.leave(); w.go(); await new Promise(r => setTimeout(r, 30)); assert.equal((await w.enter()).card('d2').status, 'wait'); w.a.disconnectAll(); await w.a.idle();
});

test('`auto` đang bật, trang vào khi trang khác còn mở: thấy nó đang bật; trang đã bật rời đi thì vẫn bật', async () => {
  const w = world(perm), a = await w.enter(); await w.a.handle.auto({ cmd: true, mcp: false }); const b = await w.enter(); assert.deepEqual(b.auto, { cmd: true, mcp: false });
  a.leave(); assert.deepEqual(w.a.auto(), { cmd: true, mcp: false }); await w.ask(b); await until(() => b.status() === 'done', 'xong'); assert.equal(b.all('ask').length, 0, 'đang bật: không hỏi');
});

test('A8 · chưa trang nào nói `auto`: tắt, và trang vào sau cũng biết là chưa ai nói', async () => {
  const w = world(perm), a = await w.enter(); assert.equal(a.auto, null); await w.ask(a); await until(() => a.last('ask'), 'xin quyền'); a.leave(); assert.equal((await w.enter()).auto, null); w.a.disconnectAll(); await w.a.idle();
});

test('A11 · tắt daemon, dù còn trang hay không: dừng và giữ, quyết định bị từ chối, `auto` mất', async () => {
  for (const seen of [true, false]) {
    const w = world(slow), a = await w.enter(); await w.a.handle.auto({ cmd: true, mcp: true }); await w.ask(a); await until(() => streamed(a), 'chữ'); if (!seen) a.leave();
    w.a.disconnectAll(); await w.a.idle(); assert.deepEqual([w.stopped(), w.a.auto()], [1, null]); if (seen) assert.equal(a.status(), 'done');
    const b = await w.enter(); assert.deepEqual([b.card().status, b.card().halted, b.card().turns[0].state, b.card().turns[0].body], ['stopped', true, 'stopped', 'một ']);
    const p = world(perm), x = await p.enter(); await p.ask(x); await until(() => x.last('ask'), 'xin quyền'); if (!seen) x.leave(); p.a.disconnectAll(); await p.a.idle();
    assert.match((await p.s.answer({ ask: x.last('ask').ask, value: true })).message, /không còn/); const y = await p.enter(); assert.deepEqual([y.card().status, y.all('ask').length], ['stopped', 0]);
  }
});

test('tắt daemon: từ lúc đó không trang nào vào thêm hay giao thêm được việc; trang đang mở vẫn nhận tin tới cuối', async () => {
  const w = world(slow), a = await w.enter(); assert.ok(w.pages.has(a.id, 'local')); w.pages.shut();
  assert.deepEqual([w.pages.has(a.id, 'local'), await w.enter(), w.pages.full('local')], [false, null, 0]); w.pages.emit({ t: 'x' }); assert.ok(a.last('x'));
});

/** Kết nối thật bên cạnh `w` như daemon/server.js, cửa giả. */
async function linked(w) {
  const addr = '100.101.102.103', remote = createRemote({ port: 2, main: 1, store: { read: async () => ({ doc: null }), write: async () => {} }, emit: w.pages.emit, nets: () => [{ addr, name: 'Tailscale', kind: 'private' }], listen: async () => async () => {} });
  await remote.start(); await remote.set({ on: true, addr }); return remote;
}

test('A9 · tắt Kết nối lúc không còn trang nào, hay còn trang đang xem: lượt chạy tiếp', async () => {
  for (const seen of [true, false]) {
    const w = world(slow), remote = await linked(w), a = await w.enter(); await w.ask(a); await until(() => streamed(a), 'chữ'); if (!seen) a.leave();
    assert.equal((await remote.set({ on: false })).ok, true); await new Promise(r => setTimeout(r, 30)); assert.deepEqual([w.stopped(), w.s.busy()], [0, true]);
    w.go(); await w.a.idle(); assert.equal((await w.enter()).card().status, 'done');
  }
});

test('A10 · gỡ thiết bị khi lượt của nó đang chạy: nó rời ngay, lượt chạy tiếp và trang trên máy trả lời được; không còn trang nào thì cũng vậy', async () => {
  for (const seen of [true, false]) {
    const w = world(later), remote = await linked(w), pc = seen && await w.enter();
    const d = remote.device(`dpd=${await remote.claim(remote.pair().url.split('#')[1], 'iPhone', 'x')}`, 'x'), far = await w.enter('direct ' + d.id);
    const res = Object.assign(new EventEmitter(), { destroy() { this.emit('close'); } }); res.on('close', far.leave); remote.hold(d, res, true);
    await w.ask(far); await until(() => streamed(far), 'chữ'); await remote.handle['remote-drop']({ device: d.id });
    assert.deepEqual([w.pages.has(far.id, 'direct ' + d.id), w.stopped(), w.s.busy()], [false, 0, true]); w.go(); await new Promise(r => setTimeout(r, 30));
    const p = pc || await w.enter(); await until(() => p.last('ask'), 'xin quyền'); assert.equal(far.last('ask'), undefined, 'thiết bị đã gỡ không nhận gì nữa');
    await w.s.answer({ ask: p.last('ask').ask, value: true, note: 'ok' }); await until(() => p.status() === 'done', 'xong');
  }
});

test('trang vào giữa lượt đang chạy: thấy đúng lúc này (chữ, chữ bận, câu chờ), chữ nối tiếp không lặp không hụt; trang kia và bản ghi không đổi gì', async () => {
  const w = world(slow), a = await w.enter(); await w.ask(a); await until(() => streamed(a) === 'một ', 'chữ'); await w.s.prompt({ card: 'd1', text: 'câu thêm', cfg: CFG, msg: randomUUID() });
  const n = a.got.length, b = await w.enter(), c = readCard(b.card());
  assert.deepEqual([a.got.length, a.all('desk').length], [n, 1], 'bản chụp chỉ tới trang mới');
  assert.deepEqual([c.status, c.halted, c.turns[0].state, c.turns[0].stream, c.turns[0].body, c.queue.map(q => q.text)], ['working', undefined, 'running', 'một ', null, ['câu thêm']]);
  const { busy } = a.last('root').data; assert.ok(busy); assert.deepEqual(b.all('update').map(m => m.patch), [{ busy }], 'chữ bận không nằm trong bản lưu nên đi riêng');
  const again = await w.enter(); assert.deepEqual(again.card(), b.card(), 'chụp không sửa bản ghi'); assert.equal(again.last('desk').held, undefined);
  w.go(); await until(() => streamed(a) === 'một hai', 'chữ sau'); assert.equal(c.turns[0].stream + streamed(b), 'một hai'); w.a.disconnectAll(); await w.a.idle();
});

test('trang vào lúc đang có quyết định mở: vẫn chờ, hiện đúng một lần, lịch sử không ghi hai lần; trả lời được từ trang đó, trang kia theo cùng; trả lời lần hai bị từ chối', async () => {
  const w = world(perm), a = await w.enter(); await w.ask(a); await until(() => a.last('ask'), 'xin quyền'); const n = a.got.length, b = await w.enter();
  assert.equal(a.got.length, n); assert.equal(a.last('ask').again, undefined);
  const { acct, ...q } = b.last('ask'), { acct: _, ...first } = a.last('ask'); assert.deepEqual(q, { ...first, again: true });
  assert.deepEqual([b.card().status, b.card().turns[0].events.map(e => e.k), b.all('ask').length], ['wait', ['ask'], 1]);
  assert.ok(b.got.indexOf(b.last('ask')) > b.got.indexOf(b.last('restore')), 'card tới trước quyết định của nó');
  assert.deepEqual(await w.s.answer({ ask: q.ask, value: true, note: 'Bạn đã cho phép' }), { ok: true }); assert.match((await w.s.answer({ ask: q.ask, value: false, note: 'Bạn đã từ chối' })).message, /không còn/);
  await until(() => a.status() === 'done' && b.status() === 'done', 'xong ở cả hai'); const c = await w.enter();
  assert.deepEqual([c.card().turns[0].events.map(e => e.k), c.card().turns[0].events[1].t, c.all('ask').length], [['ask', 'decide'], 'Bạn đã cho phép', 0]);
});

test('mức dùng nằm trong danh sách tài khoản: mọi trang nhận, trang vào sau có nó ở `welcome`; Claude cho chạy lại thì thôi', async () => {
  let info = { status: 'rejected', rateLimitType: 'five_hour', resetsAt: 4e9 };
  const w = world(async function* (o, text, gate) { yield init(); yield { type: 'rate_limit_event', rate_limit_info: info }; yield* slow(o, text, gate); }), a = await w.enter(), b = await w.enter(), hit = l => l[0].limits?.windows.some(x => x.hit) ?? false;
  await w.ask(a); await until(() => [a, b].every(p => p.all('accounts').some(m => hit(m.list))), 'giới hạn'); assert.equal(hit(w.a.list()), true, '`welcome` gửi đúng danh sách này'); w.go(); await until(() => b.status() === 'done', 'xong');
  info = { status: 'allowed' }; await w.a.idle(); await w.ask(b); await until(() => [a, b].every(p => !hit(p.last('accounts').list)), 'gỡ'); assert.equal(hit(w.a.list()), false); w.a.disconnectAll(); await w.a.idle();
});

test('`root`, `child`, `restore` mang `by` của trang đã yêu cầu, tới mọi trang; trả lời của `files`, `dirs` chỉ về trang đã hỏi', async () => {
  const w = world(async function* () { yield init(); yield said('u1', { type: 'text', text: 'ok' }); yield result('ok'); }), a = await w.enter(), b = await w.enter();
  await w.ask(a); await until(() => b.status() === 'done', 'xong'); const turn = b.last('turn').id;
  await w.s.split({ card: 'd1', turn, items: [{ title: 'Con', detail: '', ref: '' }], by: b.id }); await w.s.close({ card: 'd1' }); await w.s.reopen({ item: 'd1', by: b.id });
  for (const p of [a, b]) assert.deepEqual([p.last('root').by, p.last('child').by, p.all('restore').map(m => [m.id, m.by])], [a.id, b.id, [['d1', b.id], ['d2', b.id]]]);
  await w.s.dirs({ folder: null, by: a.id }); assert.deepEqual([a.all('dirs').length, b.all('dirs').length, 'to' in a.last('dirs')], [1, 0, false]);
});

test('câu Claude chưa đọc lúc tắt daemon: trang vào sau nhận ở nháp, và riêng ở `held` cho trang đang giữ bố cục của mình; báo bố cục rồi thì thôi', async () => {
  const w = world(slow), a = await w.enter(); await w.ask(a); await until(() => streamed(a), 'chữ'); await w.s.prompt({ card: 'd1', text: 'câu thêm', cfg: CFG, msg: randomUUID() });
  await w.s.view({ view: { cards: { d1: { x: 1, y: 2, draft: 'đang gõ' } }, notes: [] } }); w.a.disconnectAll(); await w.a.idle();
  for (let i = 0; i < 2; i++) { const b = await w.enter(); assert.deepEqual([b.last('desk').view.cards.d1.draft, b.last('desk').held, b.card().queue], ['câu thêm\nđang gõ', { d1: 'câu thêm' }, []]); }
  await w.s.view({ view: { cards: { d1: { x: 1, y: 2, draft: 'câu thêm\nđang gõ' } }, notes: [] } }); assert.equal((await w.enter()).last('desk').held, undefined);
});

test('đủ chỗ: trang thứ 9 không vào được, tám trang kia không bị đụng tới', async () => {
  const w = world(slow), all = []; for (let i = 0; i < MAX_PAGES; i++) all.push(await w.enter('máy ' + i));
  assert.deepEqual([MAX_PAGES, await w.enter(), w.pages.full('local'), new Set(all.map(p => p.id)).size], [8, null, 8, 8]); await w.ask(all[0]); await until(() => all.every(p => streamed(p) === 'một '), 'mọi trang cùng nhận');
  all[3].leave(); assert.equal(w.stopped(), 0); assert.ok(await w.enter()); w.a.disconnectAll(); await w.a.idle();
});

test('một thiết bị ở một cửa mở tối đa 5 trang: trình duyệt chỉ có 6 kết nối tới một địa chỉ; nơi khác vẫn vào được; mã trang chỉ đúng với nơi đã mở nó', async () => {
  const w = world(slow), mine = []; for (let i = 0; i < MAX_TABS; i++) mine.push(await w.enter());
  assert.deepEqual([MAX_TABS, await w.enter(), w.pages.full('local'), w.pages.full('direct a')], [5, null, 5, 0]);
  const far = await w.enter('direct a'); assert.deepEqual([w.pages.has(far.id, 'direct a'), w.pages.has(far.id, 'direct b'), w.pages.has(far.id, 'local'), w.pages.has(mine[0].id, 'direct a'), w.pages.has('lạ', 'local'), w.pages.has(undefined, undefined)], [true, false, false, false, false, false]);
  mine[0].leave(); assert.equal(w.pages.full('local'), 0); assert.ok(await w.enter());
});

/* ---------- Đồng bộ giữa các trang: hai bảng phần B của docs/plans/2026-12-29-dien-thoai.md ---------- */
const OTHERS = ['queued', 'answered', 'gone', 'thumb', 'auto', 'view'];
/** Tin mà cả hai trang nhận, bỏ `acct`: giống hệt nhau, và mang `by` của trang đã làm. */
const heard = (a, b, t, by) => { const [x, y] = [a, b].map(p => p.all(t).map(({ acct, t, ...m }) => m)); assert.deepEqual(x, y, t + ': hai trang nhận như nhau'); return x.map(({ by: who, ...m }) => { assert.equal(who, by.id); return m; }); };

test('`queued`: câu gõ vào card đang bận tới mọi trang, kèm tên file và cờ của nút; câu bị từ chối thì không', async () => {
  const w = world(slow), a = await w.enter(), b = await w.enter(); await w.ask(a); await until(() => streamed(a), 'chữ'); const id = randomUUID(), more = { card: 'd1', cfg: CFG };
  await w.s.prompt({ ...more, text: 'thêm', msg: id, by: b.id }); await w.s.prompt({ ...more, text: 'tiếp tục', msg: 'x', by: b.id }); const two = randomUUID(); await w.s.prompt({ ...more, text: 'nút', msg: two, auto: true, by: b.id }); await w.s.prompt({ ...more, text: 'giả', msg: randomUUID(), auto: 'có', by: b.id });
  assert.deepEqual(heard(a, b, 'queued', b).map(({ id, ...m }) => m), [{ card: 'd1', text: 'thêm', atts: [] }, { card: 'd1', text: 'nút', atts: [], auto: true }, { card: 'd1', text: 'giả', atts: [] }]);
  // Dừng: mọi trang nhận đúng một `unsent`; bản chụp cho trang vào sau không có câu nào ở hàng chờ
  await w.s.stop({ card: 'd1' }); assert.deepEqual([a, b].map(p => p.all('unsent').length), [1, 1]); assert.deepEqual((await w.enter()).card().queue, []); w.a.disconnectAll(); await w.a.idle();
});

test('`turn` mang tên và loại file đính kèm, `queued` cũng vậy; không có file thì mảng rỗng', async () => {
  const w = world(slow), a = await w.enter(), b = await w.enter(), put = name => w.a.blobs('claude').put(name, Buffer.from('chữ')).id;
  await w.ask(a); await until(() => streamed(b), 'chữ'); assert.deepEqual(b.last('turn').atts, []);
  w.go(); await until(() => b.status() === 'done', 'xong'); const id = put('ghi chú.txt'), msg = randomUUID(); assert.deepEqual(await w.s.prompt({ card: 'd1', text: 'xem', cfg: CFG, msg, atts: [id], by: a.id }), { ok: true });
  await until(() => b.last('turn').id === msg, 'lượt'); const atts = [{ name: 'ghi chú.txt', kind: 'text' }]; assert.deepEqual([b.last('queued').atts, b.last('turn').atts], [atts, atts]); w.a.disconnectAll(); await w.a.idle();
});

test('câu tới đúng lúc card không chạy được nữa: mọi trang nhận `unsent`, không trang nào kẹt câu trong hàng chờ', async () => {
  const w = world(async function* (o) { yield init(); yield chars('…'); await new Promise(r => o.abortController.signal.addEventListener('abort', () => setTimeout(r, 30))); throw new Error('thoát chậm'); }), a = await w.enter(), b = await w.enter();
  await w.ask(a); await until(() => streamed(a), 'chữ'); await w.s.stop({ card: 'd1' }); const p = w.s.prompt({ card: 'd1', text: 'nữa', cfg: CFG, msg: randomUUID(), by: a.id });
  assert.equal(b.last('queued').text, 'nữa', 'chờ tiến trình cũ thoát cũng là chờ'); await w.s.stop({ card: 'd1' }); await p; assert.deepEqual([a, b].map(x => x.all('unsent').length), [1, 1]); w.a.disconnectAll(); await w.a.idle();
});

test('`answered`: tới mọi trang trước tin "đang làm" của card; kế hoạch mang chế độ; quyết định đã đóng thì không có tin nào; lời ghi lạ thành trống', async () => {
  const w = world(async function* (o) { yield init(); for (const n of [1, 2]) await o.canUseTool('Bash', { command: 'rm ' + n }, { signal: o.abortController.signal }); yield result('ok'); }), a = await w.enter(), b = await w.enter();
  await w.ask(a); await until(() => b.last('ask'), 'hỏi'); const { ask } = b.last('ask'); await w.s.answer({ ask, value: true, note: 'Bạn đã cho phép', by: b.id });
  assert.deepEqual(heard(a, b, 'answered', b), [{ card: 'd1', ask, value: true, note: 'Bạn đã cho phép' }]);
  await until(() => a.all('ask').length === 2, 'hỏi lần hai'); const at = a.got.findIndex(m => m.t === 'answered'); assert.ok(a.got.slice(at).some(m => m.t === 'update' && m.patch.status === 'working') || a.got.slice(at).some(m => m.t === 'ask')); assert.ok(!a.got.slice(a.got.findIndex(m => m.t === 'ask'), at).some(m => m.t === 'update' && m.patch.status && m.patch.status !== 'wait'));
  assert.match((await w.s.answer({ ask, value: false, note: 'muộn', by: a.id })).message, /không còn/); assert.equal(a.all('answered').length, 1, 'trả lời muộn: không phát');
  await w.s.answer({ ask: a.last('ask').ask, value: { ok: true, mode: 'edits' }, note: { x: 1 }, by: b.id }); assert.deepEqual([a.last('answered').value, a.last('answered').note], [{ ok: true, mode: 'edits' }, '']); w.a.disconnectAll(); await w.a.idle();
});

test('`gone`: đóng card thì cả nhánh, gốc đứng đầu, tới mọi trang, rồi mới tới kho; card không có thì không có tin', async () => {
  const w = world(async function* () { yield init(); yield said('u1', { type: 'text', text: 'ok' }); yield result('ok'); }), a = await w.enter(), b = await w.enter(); await w.ask(a); await until(() => b.status() === 'done', 'xong');
  await w.s.split({ card: 'd1', turn: b.last('turn').id, items: [], by: a.id }); const n = b.got.length; await w.s.close({ card: 'd1', by: a.id });
  assert.deepEqual(heard(a, b, 'gone', a), [{ cards: ['d1', 'd2'] }]); assert.deepEqual(b.got.slice(n).map(m => m.t), ['gone', 'closed']); await w.s.close({ card: 'd1', by: b.id }); await w.s.close({ card: 'd9', by: b.id }); assert.equal(b.all('gone').length, 1);
  await w.ask(a); await w.s.split({ card: 'd3', turn: b.last('turn').id, items: [], by: a.id }); await w.s.close({ card: 'd4', by: b.id }); assert.deepEqual(b.last('gone').cards, ['d4'], 'nhánh trống, không vào kho: vẫn rời mọi trang'); await until(() => b.status('d3') === 'done', 'xong'); await w.a.idle();
});

test('`thumb`: bản nhỏ đầu tiên tới mọi trang; bản thứ hai, ảnh lạ, dữ liệu không phải ảnh thì bị từ chối và không phát', async () => {
  const PNG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const pic = { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG.split(',')[1] } }] }] } };
  const w = world(async function* (o, text, gate) { yield init(); yield said('u1', { type: 'tool_use', id: 't1', name: 'mcp__a__b', input: {} }); yield pic; await gate(); yield result('ok'); }), a = await w.enter(), b = await w.enter(); await w.ask(a);
  await until(() => b.last('shot'), 'ảnh'); const shot = b.last('shot').id, m = { card: 'd1', shot, data: PNG, by: a.id }; assert.ok(shot);
  assert.deepEqual(await w.s.thumb(m), { ok: true }); for (const bad of [m, { ...m, shot: 'lạ' }, { ...m, card: 'd9' }, { ...m, data: 'data:text/html;base64,PGI+' }]) assert.equal((await w.s.thumb(bad)).code, 'shot-bad'); assert.deepEqual(heard(a, b, 'thumb', a), [{ card: 'd1', shot, data: PNG }]); w.a.disconnectAll(); await w.a.idle();
});

test('`auto`: đổi công tắc ở một trang thì mọi trang biết; giá trị lạ là tắt', async () => {
  const w = world(perm), a = await w.enter(), b = await w.enter(); await w.a.handle.auto({ cmd: true, mcp: 'x', by: a.id }); assert.deepEqual(heard(a, b, 'auto', a), [{ cmd: true, mcp: false }]); assert.deepEqual((await w.enter()).auto, { cmd: true, mcp: false });
});

test('`view`: phát đúng phần đã nhận, không camera, chỉ card trên bàn; trang vào sau thấy bản đã gộp; bị từ chối thì không phát', async () => {
  const w = world(async function* () { yield init(); yield said('u1', { type: 'text', text: 'ok' }); yield result('ok'); }), a = await w.enter(), b = await w.enter(); await w.ask(a); await w.ask(a); await until(() => b.status('d2') === 'done', 'xong');
  const send = (p, view) => w.s.view({ view, by: p.id }), now = async () => { const p = await w.enter(); p.leave(); return p.last('desk').view; }, groups = [{ id: 'g', name: 'Khung', cards: ['d1'] }], notes = [{ x: 0, y: 0, text: 'A' }], cam = { x: 5, y: 5, k: 1 };
  await send(a, { cards: { d1: { x: 1, y: 1 }, d99: { x: 9 } }, cam }); assert.deepEqual(heard(a, b, 'view', a), [{ cards: { d1: { x: 1, y: 1 } } }], 'card không có trên bàn và camera: không phát');
  await send(a, { cam: { x: 6, y: 5, k: 1 } }); await send(a, { cards: { d99: { x: 1 } } }); assert.equal(b.all('view').length, 1); assert.deepEqual((await now()).cam, { x: 6, y: 5, k: 1 }, 'camera vẫn được lưu');
  await send(a, { groups }); await send(b, { cards: { d2: { x: 2, y: 2 } } }); assert.deepEqual([(await now()).groups, (await now()).cards], [groups, { d1: { x: 1, y: 1 }, d2: { x: 2, y: 2 } }], 'B dời card không làm mất khung A vừa tạo');
  await send(a, { notes }); await send(b, { notes: [{ x: 1, y: 1, text: 'B' }] }); assert.equal((await now()).notes[0].text, 'B', 'người gửi sau thắng'); await send(a, { cards: { d1: { x: 7, y: 7 } } }); await send(b, { cards: { d1: { x: 8, y: 8 } } }); assert.equal((await now()).cards.d1.x, 8);
  await send(b, { cards: { d1: { x: 8, y: 8, draft: 'nháp', fresh: true } } }); await send(a, { cards: { d1: { x: 8, y: 8, draft: 'nháp' } } }); assert.deepEqual([b.last('view').cards.d1, (await now()).cards.d1], [{ x: 8, y: 8, draft: 'nháp' }, { x: 8, y: 8, draft: 'nháp' }], 'cờ "Mới xong" tắt');
  const n = b.got.length; for (const [view, code] of [[null, 'view-bad'], ['x', 'view-bad'], [{ cards: 'x' }, 'view-bad'], [{ notes: [{ x: 'a' }] }, 'view-bad'], [{ groups: [{}] }, 'view-bad'], [{ notes: [{ x: 0, y: 0, text: 'x'.repeat(256 * 1024) }] }, 'view-too-big']]) assert.equal((await send(a, view)).code, code); assert.equal(b.got.length, n); assert.equal((await now()).notes[0].text, 'B');
  assert.deepEqual(await send(a, {}), { ok: true }); assert.equal(b.got.length, n, 'không có gì đổi: không phát'); assert.ok(b.got.filter(m => OTHERS.includes(m.t)).every(m => 'by' in m));
});

/* ---------- Cấu hình của card là sự thật chung: mặc định của một trang không bao giờ nới quyền của card đã có ---------- */
/** Ghi lại chế độ và model mà mỗi lần mở Claude Code thật sự nhận. */
const spy = () => { const ran = []; return { ran, script: async function* (o) { ran.push([o.permissionMode, o.model]); yield init(); yield said(randomUUID(), { type: 'text', text: 'ok' }); yield result('ok'); } }; };
const say = (w, p, cfg, card = 'd1') => w.s.prompt({ card, text: 'tiếp', cfg, msg: randomUUID(), by: p.id });
const done = (p, n, card = 'd1') => until(() => p.all('update', m => m.card === card && m.patch.status === 'done').length === n, `xong ${n}`);

test('`cfg`: card tạo ở A "Hỏi từng lần", B hỏi tiếp mà không đụng chip thì vẫn "Hỏi từng lần"; B đổi chip thì được, A thấy, trang vào sau cũng thấy', async () => {
  const { ran, script } = spy(), w = world(script), a = await w.enter(), b = await w.enter(); await w.ask(a); await done(b, 1);
  assert.deepEqual([a.last('root').cfg, b.last('root').cfg], [CFG, CFG], 'card mới mang cấu hình của nó tới mọi trang');
  assert.deepEqual(await say(w, b, {}), { ok: true }); await done(b, 2); assert.deepEqual([ran.at(-1), a.all('cfg').length], [['default', 'opus'], 0], 'không đổi gì: không nới, không phát');
  await say(w, b, { mode: 'bypass' }); await done(b, 3); assert.equal(ran.at(-1)[0], 'bypassPermissions', 'B chủ động đổi thì được');
  assert.deepEqual(heard(a, b, 'cfg', b), [{ card: 'd1', cfg: { ...CFG, mode: 'bypass' } }]); assert.deepEqual((await w.enter()).card().cfg, { ...CFG, mode: 'bypass' });
  // A siết lại; B chưa kịp thấy và cũng không đụng chip: không được kéo card về chế độ cũ
  await say(w, a, { mode: 'ask' }); await done(a, 4); await say(w, b, {}); await done(a, 5); assert.equal(ran.at(-1)[0], 'default');
  // đổi model ở B không mang theo chế độ; thư mục là của card
  await say(w, b, { effort: 'high', folder: os.homedir() }); await done(a, 6); assert.deepEqual([ran.at(-1), a.last('cfg').cfg], [['default', 'opus'], { ...CFG, effort: 'high' }]);
  // sai thì từ chối cả câu, card giữ cấu hình cũ, không phát
  const n = a.got.length; for (const cfg of [{ mode: 'lạ' }, { effort: 5 }, { model: 'gpt' }, null, [], 'x']) assert.ok((await say(w, b, cfg)).message, JSON.stringify(cfg)); assert.equal(a.got.length, n); assert.equal((await w.enter()).card().cfg.mode, 'ask'); await w.a.idle();
});

test('`cfg` của card tách ra là của card cha, tới mọi trang; câu đầu gửi từ trang khác không nới quyền', async () => {
  const { ran, script } = spy(), w = world(script), a = await w.enter(), b = await w.enter(); await w.ask(a); await done(b, 1); await say(w, a, { mode: 'plan' }); await done(b, 2);
  await w.s.split({ card: 'd1', turn: b.last('turn').id, items: [{ title: 'Việc', detail: 'chi tiết' }], by: a.id }); await w.s.split({ card: 'd2', turn: 'x', items: [], by: a.id }); const plan = { ...CFG, mode: 'plan' };
  assert.deepEqual([b.last('child').cfg, (await w.enter()).card('d2').cfg], [plan, plan]); await say(w, b, {}, 'd2'); await done(b, 1, 'd2'); assert.equal(ran.at(-1)[0], 'plan'); await w.a.idle();
});

test('`cfg`: Thử lại theo cấu hình của card; đổi chip rồi Thử lại thì mọi trang thấy', async () => {
  const ran = [], w = world(async function* (o) { ran.push(o.permissionMode); yield init(); throw new Error('hỏng'); }), a = await w.enter(), b = await w.enter(), bad = n => until(() => a.all('update', m => m.patch.status === 'error').length === n, 'lỗi ' + n);
  await w.ask(a); await bad(1); await w.a.idle(); assert.deepEqual(await w.s.retry({ card: 'd1', cfg: {}, by: b.id }), { ok: true }); await bad(2); await w.a.idle(); assert.equal(a.all('cfg').length, 0);
  await w.s.retry({ card: 'd1', cfg: { mode: 'edits' }, by: b.id }); await bad(3); await w.a.idle(); assert.deepEqual(ran, ['default', 'default', 'acceptEdits']); assert.deepEqual(heard(a, b, 'cfg', b), [{ card: 'd1', cfg: { ...CFG, mode: 'edits' } }]);
});

test('`cfg`: duyệt kế hoạch đổi chế độ thì mọi trang nhận từ daemon; trang nói "bỏ qua quyền" lúc duyệt cũng chỉ thành "hỏi từng lần"', async () => {
  for (const [mode, want] of [['edits', 'edits'], ['bypass', 'ask']]) {
    const w = world(async function* (o) { yield init(); await o.canUseTool('ExitPlanMode', { plan: '# A' }, { signal: o.abortController.signal }); yield result('ok'); }), a = await w.enter(), b = await w.enter();
    await w.s.ask({ text: 'x', cfg: { ...CFG, mode: 'plan' }, msg: randomUUID(), by: a.id }); await until(() => b.last('ask'), 'kế hoạch'); await w.s.answer({ ask: b.last('ask').ask, value: { ok: true, mode }, note: 'duyệt', by: b.id });
    await done(a, 1); for (const p of [a, b]) assert.deepEqual(p.all('cfg').map(m => [m.cfg.mode, m.by]), [[want, undefined]]); assert.equal((await w.enter()).card().cfg.mode, want); await w.a.idle();
  }
});

test('`cfg`: card đọc từ file vẫn về "hỏi từng lần"; hỏi tiếp không đụng chip thì không lấy lại quyền cũ; chọn lại thì dòng nhắc mất, lần mở sau lại về như cũ', async () => {
  const { ran, script } = spy(), w = world(script), a = await w.enter(); await w.ask(a); await done(a, 1); await say(w, a, { mode: 'bypass' }); await done(a, 2); await w.a.stop?.(); await w.a.idle();
  await w.s.close({ card: 'd1', by: a.id }); await w.s.reopen({ item: 'd1', by: a.id }); const c = a.card(); assert.deepEqual([c.cfg.mode, c.lowered], ['ask', true]);
  const b = await w.enter(); assert.deepEqual([b.card().cfg.mode, b.card().lowered], ['ask', true]); await say(w, b, {}); await done(b, 1); assert.deepEqual([ran.at(-1)[0], b.all('cfg').length], ['default', 0]);
  await say(w, b, { mode: 'edits' }); await done(b, 2); const d = (await w.enter()).card(); assert.deepEqual([ran.at(-1)[0], d.cfg.mode, d.lowered], ['acceptEdits', 'edits', undefined]);
  await w.s.close({ card: 'd1', by: a.id }); await w.s.reopen({ item: 'd1', by: a.id }); assert.deepEqual([a.card().cfg.mode, a.card().lowered], ['ask', true]); await w.a.idle();
});

/* ---------- Tin và trường có từ nhánh chính (`pick`, bản riêng, plugin, `/compact`…) khi nhiều trang cùng mở ---------- */
test('`pick`: đổi chip mà chưa gửi câu nào thì mọi trang thấy, kèm `by`; trang vào sau cũng thấy; hỏi tiếp từ trang kia chạy bằng mức đó', async () => {
  const { ran, script } = spy(), w = world(script), a = await w.enter(), b = await w.enter(); await w.ask(a); await done(a, 1); await w.a.idle(); const plan = { ...CFG, mode: 'plan' };
  assert.deepEqual(await w.s.pick({ card: 'd1', cfg: { mode: 'plan' }, by: b.id }), { ok: true }); assert.deepEqual(heard(a, b, 'cfg', b), [{ card: 'd1', cfg: plan }]); assert.deepEqual([(await w.enter()).card().cfg, ran.length], [plan, 1], 'không gì tự chạy');
  const n = a.got.length; assert.deepEqual(await w.s.pick({ card: 'd1', cfg: { mode: 'plan' }, by: a.id }), { ok: true }); assert.equal((await w.s.pick({ card: 'd1', cfg: { mode: 'lạ' }, by: a.id })).ok, false); assert.equal(a.got.length, n, 'không đổi, hoặc sai: không phát');
  await say(w, a, {}); await done(b, 2); assert.equal(ran.at(-1)[0], 'plan'); await w.a.idle();
});

test('Thử lại vừa bấm, chưa kịp chạy thì trang khác siết chip: chạy bằng mức mới nhất, không bằng mức lúc bấm', async () => {
  const modes = [], w = world(async function* (o) { modes.push(o.permissionMode); yield init(); if (modes.length === 1) yield { type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['x'] }; else { yield said('u1', { type: 'text', text: 'ok' }); yield result('ok'); } }), a = await w.enter(), b = await w.enter();
  await w.s.ask({ text: 'việc', cfg: { ...CFG, mode: 'edits' }, msg: randomUUID(), by: a.id }); await until(() => a.status() === 'error', 'lỗi'); await w.a.idle();
  const again = w.s.retry({ card: 'd1', cfg: { mode: 'bypass' }, by: a.id }); assert.deepEqual(await w.s.pick({ card: 'd1', cfg: { mode: 'ask' }, by: b.id }), { ok: true });
  assert.deepEqual(await again, { ok: true }); await done(a, 1); assert.deepEqual([modes, (await w.enter()).card().cfg.mode], [['acceptEdits', 'default'], 'ask']); await w.a.idle();
});

test('trang vào sau biết điều chỉ có trong lượt này: plugin và skill bị bỏ, đang đưa bản riêng về', async () => {
  const saved = createSaved({ key: 'desk-claude', store: { read: async () => {}, write: async () => {} } }), e = { turns: [], pending: new Map(), waiting: [], from: null, seed: '', folder: false, cfg: CFG };
  await saved.flush(); saved.take({ t: 'root', acct: 'claude', id: 'd1', cfg: CFG, data: { type: 'work', title: 'T', status: 'working' } }, e); const put = p => saved.take({ t: 'update', card: 'd1', patch: p }, e);
  const now = { noMcp: ['x'], skipped: ['a@b'], noSkills: { skills: 1 }, lessSkills: { skills: 2 }, bring: { left: 2, going: 'wait' } }; put(now);
  const patch = () => saved.play().find(m => m.t === 'update')?.patch; assert.deepEqual(patch(), now);
  put({ skipped: null, noSkills: null, lessSkills: null, noMcp: null, bring: { left: 2 } }); assert.equal(patch(), undefined, 'hết rồi thì thôi');
});

test('`closed-texts` chỉ trả lời trang đã hỏi; đóng card thì mọi trang nhận', async () => {
  const w = world(spy().script), a = await w.enter(), b = await w.enter(); await w.ask(a); await done(a, 1); await w.a.idle(); await w.s.close({ card: 'd1', by: a.id }); assert.deepEqual([a, b].map(p => p.last('closed').list.map(x => x.id)), [['d1'], ['d1']]);
  const n = [a, b].map(p => p.got.length); assert.deepEqual((await w.s['closed-texts']({ by: b.id })).list.map(x => x.id), ['d1']); assert.deepEqual([a, b].map(p => p.got.length), n);
});
