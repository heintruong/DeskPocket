// Thông báo của daemon khi không còn trang nào: bảng phần B của docs/plans/2026-12-31-chay-khi-vang.md. `createPages`, `createAccounts` và `createNews` thật, nối như daemon/server.js; `query` và `spawn` giả,
// thư mục nhà tạm: không thông báo nào hiện ra máy. B10 (tin sai dạng) còn ở scripts/wire-test.mjs, cửa nhận tin ở remote.test.mjs, trang gửi tin ở scripts/bridge-test.mjs.
import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn as real } from 'node:child_process';
import { createAccounts } from '../accounts.js';
import { createPages } from '../pages.js';
import { commandOf, createNews, createWatch } from '../notify.js';
import { FROM_UI, check } from '../../src/wire.js';

process.setMaxListeners(0);
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null };
const ALL = { need: true, error: true, done: true }, SAY = { need: 'Cần bạn duyệt', error: 'Có lỗi', done: 'Xong' }, WISH = { on: true, kinds: ALL, say: SAY };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what) => { const end = Date.now() + 5000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await wait(2); } };
const init = { type: 'system', subtype: 'init', session_id: 's1' }, chars = { type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '…' } } };
const ok = [{ type: 'assistant', parent_tool_use_id: null, uuid: 'u1', message: { content: [{ type: 'text', text: 'câu trả lời' }] } }, { type: 'result', subtype: 'success', is_error: false, result: 'câu trả lời' }];

/** `script(options, gate)`: các tin của một lượt. `shown`: các thông báo đã gọi, [tiêu đề, thân]. */
function world(script, o = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-notify-'))), home = path.join(root, 'home'), shown = [], out = [];
  process.on('exit', () => fs.rmSync(root, { recursive: true, force: true })); fs.mkdirSync(home);
  let go = () => {};
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [] };
    const cut = new Promise((_, no) => options.abortController.signal.addEventListener('abort', () => no(new DOMException('Đã hủy', 'AbortError')))); cut.catch(() => {});
    const gate = () => Promise.race([new Promise(r => { go = r; }), cut]);
    return Object.assign((async function* () { await prompt[Symbol.asyncIterator]().next(); yield* script(options, gate); })(), { interrupt: async () => options.abortController.abort(), getContextUsage: async () => ({ percentage: 7 }) });
  };
  const pages = createPages(), news = createNews({ alone: () => !pages.size(), os: 'darwin', spawn: (cmd, args) => { shown.push(args.slice(-2)); return { on() {} }; }, ...o });
  const a = createAccounts({ home, query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', stopMs: 20, emit: m => { pages.emit(m); out.push(m); news.hear(m); } }), s = a.of('claude');
  const enter = async () => { const id = pages.join(() => {}, 'local'); await a.play(id); return { leave: () => pages.leave(id) }; };
  return { a, s, news, shown, out, enter, go: () => go(), wish: w => news.handle.notify(w), end: async () => { a.disconnectAll(); await a.idle(); },
    ask: async (text = 'Sửa lỗi') => { assert.deepEqual(await s.ask({ text, cfg: CFG, msg: randomUUID() }), { ok: true }); await until(() => out.some(m => m.t === 'stream'), 'chữ'); } };
}
const slow = async function* (o, gate) { yield init; yield chars; await gate(); yield* ok; };
const perm = async function* (o, gate) { yield init; yield chars; await gate(); await Promise.all(['rm a', 'rm b'].map(command => o.canUseTool('Bash', { command }, { signal: o.abortController.signal }))); yield* ok; };
const broken = async function* (o, gate) { yield init; yield chars; await gate(); yield { type: 'result', subtype: 'success', is_error: true, result: 'hỏng ở /Users/ai/bi-mat' }; };
/** Giao một việc, đóng trang, để nó chạy tiếp. */
const away = async (script, wish = WISH, o) => { const w = world(script, o), p = await w.enter(); if (wish) await w.wish(wish); await w.ask(); p.leave(); w.go(); return w; };

test('B1 · không trang, card đang chạy sang xong: một thông báo, tiêu đề do trang chọn, thân là tên card', async () => {
  const w = await away(slow, { ...WISH, say: { ...SAY, done: 'Hoàn tất' } }); await w.a.idle(); assert.deepEqual(w.shown, [['Hoàn tất', 'Sửa lỗi']]);
});

test('B2, B3, B4 · còn một trang; chưa trang nào gửi `notify`; tắt cả, hay tắt đúng loại đó: không báo', async () => {
  const w = world(slow), p = await w.enter(), q = await w.enter(); await w.wish(WISH); await w.ask(); p.leave(); w.go(); await w.a.idle(); assert.deepEqual(w.shown, []); q.leave(); await wait(10); assert.deepEqual(w.shown, [], 'xong lúc còn trang: đóng trang sau đó cũng không báo bù');
  for (const wish of [null, { ...WISH, on: false }, { ...WISH, kinds: { ...ALL, done: false } }]) { const x = await away(slow, wish); await x.a.idle(); assert.deepEqual(x.shown, [], JSON.stringify(wish)); }
});

test('B5 · quyết định mở lúc không có trang: đúng một thông báo, kể cả khi hai quyết định cùng mở; không có lệnh trong đó', async () => {
  const w = await away(perm); await until(() => w.out.some(m => m.t === 'ask'), 'hỏi'); await wait(30); assert.deepEqual(w.shown, [['Cần bạn duyệt', 'Sửa lỗi']]); await w.end(); assert.equal(w.shown.length, 1);
});

test('B6 · card sang lỗi: một thông báo, không có nội dung lỗi', async () => { const w = await away(broken); await w.a.idle(); assert.deepEqual(w.shown, [['Có lỗi', 'Sửa lỗi']]); });

test('B7 · card vừa tạo, card bị Dừng, tin không đổi trạng thái: không báo; trạng thái được theo dõi cả khi thông báo đang tắt', async () => {
  const w = world(slow), p = await w.enter(); await w.wish(WISH); await w.ask(); p.leave(); await w.s.stop({ card: 'd1' }); await w.a.idle(); assert.deepEqual(w.shown, []);
  const hear = createWatch(), up = (patch, card = 'd1') => hear({ t: 'update', card, patch }, WISH), on = (t, m) => hear({ t, ...m }, WISH);
  for (const status of ['todo', 'working', 'wait', 'error', 'done']) assert.equal(on('root', { id: 'x' + status, data: { status, title: 'A' } }), null, 'vừa tạo ' + status);
  on('root', { id: 'd1', data: { status: 'working', title: 'A' } }); on('turn', { card: 'd1' });
  assert.deepEqual([up({ busy: 'x' }), up({ status: 'wait' }), up({ status: 'wait' }), up({ status: 'working' }), up({ title: 'B', status: 'done', body: 'x' }), up({ status: 'done' })], [null, { kind: 'need', name: 'A' }, null, null, { kind: 'done', name: 'B' }, null]);
  on('turn', { card: 'd1' }); up({ status: 'working' }); assert.equal(up({ status: 'done' }), null, 'lượt mới chưa có câu trả lời mà `done`: đã dừng');
  on('turn', { card: 'd1' }); up({ status: 'working' }); on('restore', { id: 'd1', data: { status: 'working', title: 'B' } }); assert.deepEqual(up({ status: 'done', body: '' }), { kind: 'done', name: 'B' }, 'bản chụp giữa lượt không làm mất dấu');
  hear({ t: 'update', card: 'd1', patch: { status: 'wait' } }, { ...WISH, on: false }); assert.equal(up({ status: 'wait' }), null, 'đã chờ từ lúc thông báo còn tắt');
  on('gone', { cards: ['d1'] }); assert.deepEqual([up({ status: 'error' }), up({ status: 'error' }, 'lạ')], [null, null]);
  on('child', { id: 'd2', data: { status: 'todo' } }); up({ status: 'working' }, 'd2'); assert.deepEqual(up({ status: 'error' }, 'd2'), { kind: 'error', name: '' }, 'chưa có tên thì thân trống');
});

const cmd = (name, o = 'darwin') => { let c; const n = createNews({ alone: () => true, os: o, spawn: (...a) => { c = a; return { on() {} }; } }); n.handle.notify(WISH); n.tell('done', name); return c; };
test('B8 · tên card được làm sạch và cắt như ở trang', () => {
  assert.equal(cmd('a\n\tb\u0000c\u001b[31m \u202egnp.exe\u2066')[1].at(-1), 'a b c [31m gnp.exe'); assert.equal(cmd('é'.repeat(500))[1].at(-1), 'é'.repeat(79) + '…'); assert.equal(cmd('')[1].at(-1), '');
});

test('B9 · ký tự lạ tới hệ điều hành nguyên văn, không qua shell, XML không vỡ', () => {
  const odd = `-e "a" 'b' \`id\` $(id) %PATH% <b>&amp;</b> ]]> ; & | \\n C:\\new $env:X \ud800`, back = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
  for (const o of ['darwin', 'win32', 'linux']) { const [, args, opts] = cmd(odd, o); assert.ok(!opts.shell, o); assert.ok(args.every(a => typeof a === 'string')); }
  const [m, margs] = cmd(odd); assert.deepEqual([m, margs.slice(-3)], ['/usr/bin/osascript', ['--', 'Xong', odd]]); assert.deepEqual(margs.slice(0, -2), cmd('khác')[1].slice(0, -2), 'script không đổi theo tên');
  const [w, wargs, { env }] = cmd(odd, 'win32'), x = env.DP_TOAST; assert.match(w, /\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe$/); assert.deepEqual(wargs, cmd('khác', 'win32')[1], 'script không đổi theo tên'); assert.deepEqual(wargs.slice(0, 3), ['-NoProfile', '-NonInteractive', '-Command']); assert.ok(!wargs[3].includes('"'));
  const [, title, body, src] = /^<toast><visual><binding template="ToastGeneric"><text>([^<>]*)<\/text><text>([^<>]*)<\/text><image placement="appLogoOverride" src="([^<>"]*)"\/><\/binding><\/visual><\/toast>$/.exec(x);
  assert.ok(!/&(?!#\d+;)/.test(x)); assert.deepEqual([back(title), back(body)], ['Xong', odd.toWellFormed()]); assert.ok(fs.existsSync(new URL(back(src))), 'logo có thật');
  const [l, largs] = cmd(odd, 'linux'); assert.equal(l, 'notify-send'); assert.deepEqual(largs.slice(-3, -1), ['--', 'Xong']); assert.ok(fs.existsSync(largs[1].slice('--icon='.length)));
  assert.equal(largs.at(-1).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\\\\/g, '\\'), odd); assert.ok(!/[<>]/.test(largs.at(-1)), 'thân được hiểu như HTML');
});

test('B10 · `notify` sai dạng: bị từ chối trước khi tới đây, cài đặt cũ giữ nguyên', () => {
  for (const [bad, m] of Object.entries({ on: { on: 1 }, say: { say: undefined }, dài: { say: { ...SAY, done: 'x'.repeat(1000) } }, proto: { kinds: JSON.parse('{"__proto__":{"need":true,"error":true,"done":true}}') } })) assert.ok(check(FROM_UI, { t: 'notify', req: 1, ...WISH, ...m }), bad);
});

test('B11 · lệnh không có, thoát mã lỗi, treo quá hạn, ném ngay: lượt không ảnh hưởng, tiến trình được dọn, mỗi lần một dòng lỗi không có tên card', async t => {
  const said = [], kids = []; t.mock.method(console, 'error', s => said.push(s));
  const node = code => (_, a, o) => { const p = real(process.execPath, ['-e', code], o); kids.push(p); return p; };
  for (const [spawn, why, ms] of [[(_, a, o) => real('khong-co-lenh-nay', [], o), /ENOENT/], [node('process.exit(3)'), /mã 3/], [node('setInterval(() => {}, 1000)'), /quá lâu/, 300], [() => { throw Object.assign(new Error('x'), { code: 'EPERM' }); }, /EPERM/]]) {
    said.length = 0; const w = await away(slow, WISH, { spawn, ...(ms && { ms }) }); await w.a.idle(); await until(() => said.length, String(why)); await wait(20);
    assert.equal(said.length, 1); assert.match(said[0], why); assert.ok(!said[0].includes('Sửa lỗi')); const p = await w.enter(); assert.equal(w.out.findLast(m => m.t === 'restore').data.status, 'done'); p.leave();
  }
  assert.ok(kids.every(p => p.exitCode !== null || p.signalCode !== null), 'không tiến trình nào còn lại');
});

test('B12 · hai trang gửi `notify` khác nhau: tin sau thắng', async () => {
  const w = world(slow), p = await w.enter(); await w.wish(WISH); await w.wish({ ...WISH, on: false }); await w.ask(); p.leave(); w.go(); await w.a.idle(); assert.deepEqual(w.shown, []); await w.wish(WISH); w.news.tell('done', 'A'); assert.equal(w.shown.length, 1);
});

test('B13 · nền tảng lạ: im', () => { assert.equal(commandOf('aix', 'a', 'b'), null); assert.equal(cmd('A', 'aix'), undefined); });

test('B14 · tắt daemon: không báo gì thêm, lệnh đang chạy thì dừng', async t => {
  const said = []; t.mock.method(console, 'error', s => said.push(s)); let p;
  const n = createNews({ alone: () => true, spawn: (_, a, o) => (p = real(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], o)), os: 'darwin' }); n.handle.notify(WISH); n.tell('done', 'A'); const first = p; n.stop(); n.tell('done', 'B'); assert.equal(p, first);
  await until(() => p.exitCode !== null || p.signalCode !== null, 'dừng'); assert.deepEqual(said, []);
  const w = world(slow), q = await w.enter(); await w.wish(WISH); await w.ask(); q.leave(); w.news.stop(); await w.end(); assert.deepEqual(w.shown, []);
});
