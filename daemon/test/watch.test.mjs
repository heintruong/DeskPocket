// Canh lượt treo và lượt chạy quá dài: bảng trong docs/plans/2026-12-31-canh-viec-treo.md, mỗi dòng một ca. `createAccounts`, `createPages`, `createNews` thật; `query` giả, thư mục nhà tạm,
// đồng hồ giả (`pass`): không ca nào chờ thật. Không gọi Claude thật, không đụng ~/.claude* hay ~/.deskpocket. Dòng 19 chạy daemon thật với cờ sai nên nó thoát ngay.
import { envOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createAccounts } from '../accounts.js';
import { createPages } from '../pages.js';
import { createNews } from '../notify.js';
import { optionsFor } from '../sessions.js';
import { WATCH, createClock } from '../watch.js';
import { FROM_DAEMON, check } from '../../src/wire.js';
import { readCard } from '../../src/record.js';
import { rewinds } from '../../src/turns.js';

process.setMaxListeners(0);
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null }, MIN = 60_000;
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what) => { const end = Date.now() + 5000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await wait(1); } };
const SID = randomUUID(); // bản lưu chỉ nhận mã session là UUID
const init = (sid = SID) => ({ type: 'system', subtype: 'init', session_id: sid });
const said = (uuid, ...content) => ({ type: 'assistant', parent_tool_use_id: null, uuid, message: { content } });
const text = t => ({ type: 'text', text: t }), use = (id, name = 'Bash') => ({ type: 'tool_use', id, name, input: { command: 'npm test' } });
const back = (id, content = 'ok', is_error = false) => ({ type: 'user', parent_tool_use_id: null, uuid: randomUUID(), message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } });
const ok = { type: 'result', subtype: 'success', is_error: false, result: '' };
const stopped = why => ({ type: 'result', subtype: 'error_during_execution', is_error: true, terminal_reason: why, errors: ['[ede_diagnostic]'] });
const replay = m => ({ type: 'user', isReplay: true, uuid: m.uuid, parent_tool_use_id: null, message: m.message });
const progress = { type: 'tool_progress', tool_use_id: 'x', tool_name: 'Bash', parent_tool_use_id: 't1', elapsed_time_seconds: 30 };

/** `script(call, options)`: các tin của một tiến trình. `call.send(tin)` từ ngoài, `call.cut()`: chờ bị ngắt. `mute`: Claude Code không trả lời `interrupt()`. */
function world(script, { watch = {}, mute = false, home: old, settleMs = 200 } = {}) {
  const root = old ?? fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-watch-'))), home = path.join(root, 'home'), out = [], shown = [], calls = [];
  if (!old) { process.on('exit', () => fs.rmSync(root, { recursive: true, force: true })); fs.mkdirSync(home); }
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [] };
    const input = prompt[Symbol.asyncIterator](), signal = options.abortController.signal;
    const dead = new Promise((_, no) => { const f = () => no(new DOMException('Đã hủy', 'AbortError')); if (signal.aborted) f(); else signal.addEventListener('abort', f); }); dead.catch(() => {});
    let hit = () => {}; const queue = []; let wake = () => {};
    const call = { options, got: [], ints: 0, read: async () => { const { value } = await Promise.race([input.next(), dead]); if (value) call.got.push(value); return value; },
      cut: () => Promise.race([new Promise(r => { hit = r; }), dead]), send: m => { queue.push(m); wake(); },
      feed: async function* () { for (;;) { while (queue.length) { const m = queue.shift(); if (m === null) return; yield m; } await Promise.race([new Promise(r => { wake = r; }), dead]); } } };
    calls.push(call);
    return Object.assign((async function* () { yield* script(call, options, calls.length); })(), { interrupt: async () => { call.ints++; if (mute) return new Promise(() => {}); hit(); return { still_queued: [] }; },
      getContextUsage: async () => ({ percentage: 7 }), setPermissionMode: async mode => ({ mode }), setModel: async () => {}, applyFlagSettings: async () => {} });
  };
  let now = 1e6; const beats = new Set();
  const pages = createPages(), news = createNews({ alone: () => !pages.size(), os: 'darwin', spawn: (_, args) => { shown.push(args.slice(-2)); return { on() {} }; } });
  const a = createAccounts({ home, query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', stopMs: 20, settleMs,
    watch: { step: 15 * MIN, tool: 60 * MIN, check: 30 * MIN, now: () => now, every: f => { beats.add(f); return () => beats.delete(f); }, ...watch },
    emit: m => { if (['watch', 'update', 'turn'].includes(m.t)) assert.equal(check(FROM_DAEMON, m), null); pages.emit(m); out.push(m); news.hear(m); } }), s = a.of('claude');
  const of = (t, id = 'd1') => out.filter(m => m.t === t && m.card === id);
  return { a, s, out, calls, shown, beats, of, root,
    wish: () => news.handle.notify({ on: true, kinds: { need: true, error: true, done: true }, say: { need: 'cần', error: 'lỗi', done: 'xong' } }),
    /** Từng nhịp 10 giây như thật. */
    async pass(min, each) { for (let i = 0; i < min * 6; i++) { now += WATCH.tick; for (const f of [...beats]) f(); if (each && i % 6 === 0) { each(); await wait(1); } } await wait(3); },
    jump(ms) { now += ms; for (const f of [...beats]) f(); },
    ask: async (t = 'Chạy test', f) => { assert.deepEqual(await s.ask({ text: t, cfg: CFG, msg: randomUUID(), ...f }), { ok: true }); return out.findLast(m => m.t === 'root').id; },
    say: (t, card = 'd1') => s.prompt({ card, text: t, cfg: {}, msg: randomUUID() }),
    status: (st, id = 'd1') => until(() => of('update', id).findLast(m => m.patch.status)?.patch.status === st, `${id} ${st}`),
    last: (id = 'd1') => of('update', id).findLast(m => m.patch.status).patch,
    notes: (id = 'd1') => of('watch', id).map(({ code, tool, min }) => [code, tool, min]),
    saved: () => { try { return JSON.parse(fs.readFileSync(path.join(home, '.deskpocket', 'desk-claude.json'), 'utf8')); } catch { return null; } },
    end: async () => { a.disconnectAll(); await a.idle(); } };
}
const REFUSED = "The user doesn't want to proceed with this tool use. STOP what you are doing and wait for the user";
/** Treo ở một lệnh `times` lần, rồi trả lời. */
const hangs = (times, tool = 'Bash') => async function* (call) {
  let m = await call.read(); yield init(); yield replay(m); yield said(randomUUID(), text('Để mình chạy.'));
  for (let i = 1; ; i++) {
    if (i > times) { yield said(randomUUID(), text('Xong rồi.')); yield ok; return; }
    if (tool) yield said(randomUUID(), use('t' + i, tool));
    await call.cut(); if (tool) yield back('t' + i, REFUSED, true); yield stopped(tool ? 'aborted_tools' : 'aborted_streaming');
    m = await call.read(); if (!m) return; yield replay(m);
  }
};
/** Tin do test gửi từng cái. */
const manual = async function* (call) { yield init(); yield replay(await call.read()); yield* call.feed(); };
const started = (w, n = 1) => until(() => w.of('log').length >= n, 'công cụ chạy');
const hook = (w, name = 'PostToolUse', more = {}, k = 0) => w.calls[k].options.hooks[name][0].hooks[0]({ hook_event_name: name, tool_name: 'Bash', ...more }, 'x', { signal: new AbortController().signal });

test('1 · tin đều, tổng dưới CHECK: không gì xảy ra', async () => {
  const w = world(manual); await w.ask(); await until(() => w.calls[0]?.got.length, 'nhận câu');
  await w.pass(29, () => w.calls[0].send(said(randomUUID(), text('…'))));
  assert.deepEqual([w.notes(), w.calls[0].ints, await hook(w)], [[], 0, {}]); w.calls[0].send(ok); w.calls[0].send(null); await w.status('done'); await w.a.idle(); assert.equal(w.beats.size, 0, 'xong thì thôi canh');
});

test('2 · chỉ có tool_progress suốt TOOL: ngắt, câu cứu trong cùng tiến trình, một dòng ghi chú, vẫn một lượt, không thông báo', async () => {
  let call; const w = world(async function* (c) { call = c; const it = hangs(1)(c); for (;;) { const p = it.next(); const r = await p; if (r.done) return; yield r.value; } });
  w.wish(); await w.ask(); await started(w); await w.pass(59.5); assert.equal(call.ints, 0); await w.pass(1); await w.status('done');
  assert.deepEqual([w.calls.length, call.ints, w.notes(), w.of('turn').length, w.shown], [1, 1, [['watch-cut', 'Bash', 60]], 1, [['xong', 'Chạy test']]]);
  assert.match(call.got[1].message.content, /^\[From DeskPocket, not from the user\] The Bash step showed no sign of life for 60 minutes/);
  assert.equal(w.last().body, 'Để mình chạy.\n\nXong rồi.', 'chữ nói trước lúc treo còn đủ');
  assert.ok(!w.of('log').some(m => /user/.test(m.line)), 'không ghi là người dùng từ chối'); await w.a.idle();
  const p = world(manual); await p.ask(); await until(() => p.calls[0]?.got.length, 'nhận câu'); p.calls[0].send(said('u1', use('t1'))); await started(p);
  await p.pass(61, () => p.calls[0].send(progress)); assert.deepEqual([p.calls[0].ints, p.notes()], [1, [['watch-cut', 'Bash', 60]]], 'tool_progress không phải động tĩnh'); await p.end();
});

test('3 · không tin nào, không công cụ nào đang chạy: như trên, không có tên công cụ', async () => {
  const w = world(hangs(1, null)); await w.ask(); await until(() => w.calls[0]?.got.length, 'nhận câu'); await wait(5); await w.pass(15.5); await w.status('done');
  assert.deepEqual(w.notes(), [['watch-cut', null, 15]]); assert.match(w.calls[0].got[1].message.content, /This turn showed no sign/); await w.a.idle();
});

test('20 · hai ngưỡng đứng im: có công cụ đang chạy thì 60 phút, không thì 15; công cụ bắt đầu hay kết thúc thì tính lại', async () => {
  const run = async watch => { const w = world(manual, { watch }); await w.ask(); await until(() => w.calls[0]?.got.length, 'nhận câu'); await wait(5); return Object.assign(w, { tell: async m => { w.calls[0].send(m); await wait(5); } }); };
  const a = await run(); await a.pass(14); await a.tell(said(randomUUID(), use('t1'))); await a.pass(20); assert.equal(a.calls[0].ints, 0, 'công cụ vừa bắt đầu');
  await a.pass(30); await a.tell(back('t1')); await a.pass(14.5); assert.equal(a.calls[0].ints, 0, 'công cụ vừa xong'); await a.pass(1); assert.deepEqual([a.calls[0].ints, a.notes()], [1, [['watch-cut', null, 15]]]); await a.end();
  const b = await run(); await b.tell(said(randomUUID(), use('t1'), use('t2', 'mcp__x__y'))); await b.tell(back('t1')); await b.pass(59, () => b.calls[0].send(progress)); assert.equal(b.calls[0].ints, 0, 'còn một công cụ');
  await b.pass(1.5); assert.deepEqual(b.notes(), [['watch-cut', 'mcp__x__y', 60]]); await b.end();
  const c = await run({ tool: 0 }); await c.tell(said(randomUUID(), use('t1'))); await c.pass(300); assert.equal(c.calls[0].ints, 0, 'tool 0'); await c.tell(back('t1')); await c.pass(15.5); assert.deepEqual(c.notes(), [['watch-cut', null, 15]]); await c.end();
  const d = await run({ step: 0, check: 0 }); await d.pass(300); assert.equal(d.calls[0].ints, 0, 'step 0'); await d.tell(said(randomUUID(), use('t1'))); await d.pass(60.5); assert.deepEqual(d.notes(), [['watch-cut', 'Bash', 60]]); await d.end();
});

test('4 · treo lần 3 sau cùng một câu: dừng và giữ, lỗi `stalled`, một thông báo lỗi; Thử lại thì tính từ đầu', async () => {
  const w = world(hangs(3)); w.wish(); await w.ask(); for (let i = 1; i <= 3; i++) { await started(w, i); await w.pass(60.5); await until(() => w.calls[0].ints === i, 'ngắt ' + i); }
  await w.status('error'); await w.a.idle();
  assert.deepEqual([w.last(), w.notes().length, w.calls[0].got.length, w.shown], [{ status: 'error', busy: null, error: 'stalled' }, 2, 3, [['lỗi', 'Chạy test']]]);
  await w.s.retry({ card: 'd1', cfg: {} }); await started(w, 4); await w.pass(60.5); await until(() => w.calls[1].got.length === 2, 'lại được cứu'); await w.end();
});

test('5 · câu mới sau hai lần cứu: số lần cứu về 0; câu đó đang chờ lúc treo thì nó đi tiếp, không cần câu cứu', async () => {
  const w = world(hangs(3)); await w.ask(); for (let i = 1; i <= 2; i++) { await started(w, i); await w.pass(60.5); await until(() => w.calls[0].got.length === i + 1, 'cứu ' + i); }
  await started(w, 3); assert.deepEqual(await w.say('đổi cách khác'), { ok: true }); await w.pass(60.5); await w.status('done');
  assert.deepEqual([w.of('turn').map(m => m.text), w.calls[0].got.at(-1).message.content, w.notes().length], [['Chạy test', 'đổi cách khác'], 'đổi cách khác', 3]); await w.a.idle();
});

test('6 · chờ quyết định 2 giờ: không tính; trả lời xong thì đồng hồ chạy lại từ lúc đó', async () => {
  const w = world(async function* (call, o) { yield init(); yield replay(await call.read()); yield said('u1', use('t1')); await o.canUseTool('Bash', { command: 'rm a' }, { signal: o.abortController.signal }); await call.cut(); yield stopped('aborted_tools'); await call.read(); yield said('u2', text('ừ')); yield ok; });
  await w.ask(); await w.status('wait'); await w.pass(120); assert.deepEqual([w.notes(), await hook(w)], [[], {}]);
  await w.s.answer({ ask: w.out.find(m => m.t === 'ask').ask, value: true }); await w.status('working'); await w.pass(59.5); assert.equal(w.calls[0].ints, 0); await w.pass(1); await w.status('done'); assert.equal(w.notes().length, 1); await w.a.idle();
});

test('7, 18 · chờ khóa thư mục không tính; card có thư mục, Plan mode cũng được canh', async () => {
  const pre = o => o.hooks.PreToolUse[0].hooks[0]({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: 'a.txt' } }, 'x', { signal: o.abortController.signal });
  const w = world(async function* (call, o, k) { yield init('s' + k); yield replay(await call.read()); if (k < 3) await pre(o); yield said('u' + k, use('t' + k, k < 3 ? 'Write' : 'Grep')); yield* call.feed(); });
  const dir = path.join(w.root, 'repo'); fs.mkdirSync(dir); const cfg = { ...CFG, folder: dir };
  await w.ask('một', { cfg }); await until(() => w.of('log').length, 'giữ khóa'); await w.ask('hai', { cfg }); await until(() => w.of('update', 'd2').some(m => /chờ thư mục/.test(m.patch.busy)), 'chờ khóa');
  await w.pass(60, () => w.calls[0].send(said(randomUUID(), text('…')))); assert.deepEqual([w.notes('d1'), w.notes('d2')], [[], []]);
  await w.ask('ba', { cfg: { ...cfg, mode: 'plan' } }); await until(() => w.of('log', 'd3').length, 'plan chạy'); await w.pass(60.5, () => w.calls[0].send(said(randomUUID(), text('…'))));
  assert.deepEqual([w.notes('d1'), w.notes('d2'), w.notes('d3')], [[], [], [['watch-cut', 'Grep', 60]]]); await w.end();
});

test('18 · card ở bản riêng cũng được canh: cứu trong cùng tiến trình, hay bằng tiến trình mới ở đúng bản riêng đó', async () => {
  for (const mute of [false, true]) {
    const w = world(async function* (call, o, k) { if (k === 1) return yield* hangs(1)(call); yield init(); yield replay(await call.read()); yield said(randomUUID(), text('Xong rồi.')); yield ok; }, { mute });
    const repo = path.join(w.root, 'repo'), git = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'pipe' }); fs.mkdirSync(repo); fs.writeFileSync(path.join(repo, 'a.txt'), 'một');
    git('init', '-q'); git('add', '-A'); git('-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'x');
    await w.ask('Sửa lỗi', { cfg: { ...CFG, folder: repo, apart: true } }); await started(w); await w.pass(60.5); await w.status('done'); await w.a.idle();
    const { cfg, data } = w.out.find(m => m.t === 'root'); assert.ok(data.apart && cfg.folder !== repo, 'ở bản riêng');
    assert.deepEqual([w.calls.map(c => c.options.cwd), w.notes()], [Array(mute ? 2 : 1).fill(cfg.folder), [['watch-cut', 'Bash', 60]]]); assert.match(w.calls.at(-1).got.at(-1).message.content, /^\[From DeskPocket/);
  }
});

/** Một card ở bản riêng mới. `drop`: xóa bản riêng đó như nút ở Cài đặt; không trang nào nối. */
async function owned(w) {
  const repo = path.join(w.root, 'repo'), git = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'pipe', encoding: 'utf8' }).trim(); fs.mkdirSync(repo); fs.writeFileSync(path.join(repo, 'a.txt'), 'một');
  git('init', '-q'); git('add', '-A'); git('-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'x');
  await w.ask('sua', { cfg: { ...CFG, folder: repo, apart: true } }); await started(w); const dir = w.out.find(m => m.t === 'root').cfg.folder, own = path.basename(dir); assert.notEqual(dir, repo);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'dở dang'); const seen = (await w.a.handle['own-list']()).list.find(r => r.own === own).seen;
  return { git, dir, own, moc: path.join(path.dirname(dir), '.moc-' + own), drop: () => w.a.handle['own-drop']({ own, seen }) };
}
/** Lần chạy thứ `n` treo; bị ngắt hay bị hủy rồi vẫn chưa thoát cho tới khi `w.go()`. */
const slow = (n, opts) => { let go; const gate = new Promise(r => { go = r; }); return Object.assign(world(async function* (call, o, k) {
  yield init(); yield replay(await call.read()); if (k > n) { yield said(randomUUID(), text('Xong rồi.')); yield ok; return; } yield said(randomUUID(), text('Để mình chạy.'), use('t1')); try { await call.cut(); } finally { if (k === n) await gate; }
}, { mute: true, settleMs: 5000, ...opts }), { go }); };

// D61–D63: chỗ giao với việc xóa bản riêng, bảng ở docs/plans/2026-12-29-worktree.md
test('D61 · xóa bản riêng lúc card ở đó bị ngắt: đang ngắt, đang chờ tiến trình cũ thoát để cứu thì từ chối; cứu xong mới xóa được, và không gì chạy lại sau đó', async () => {
  const w = slow(1), c = await owned(w); assert.equal((await c.drop()).code, 'apart-running', 'đang treo, chưa tới hạn');
  await w.pass(60.5); await until(() => w.calls[0].ints, 'ngắt'); assert.equal((await c.drop()).code, 'apart-running', 'đang ngắt');
  await wait(60); assert.deepEqual([w.calls[0].options.abortController.signal.aborted, w.calls.length], [true, 1]); assert.equal((await c.drop()).code, 'apart-running', 'câu cứu đang chờ');
  w.go(); await w.status('done'); await w.a.idle(); assert.deepEqual(w.calls.map(x => x.options.cwd), [c.dir, c.dir]);
  assert.deepEqual(await c.drop(), { ok: true, id: 'deskpocket/sua' }); assert.ok(!fs.existsSync(c.dir)); assert.equal(c.git('show', 'deskpocket/sua:a.txt'), 'dở dang');
  await w.pass(200); await wait(50); assert.deepEqual([w.calls.length, fs.existsSync(c.dir), w.of('locked').map(m => m.code)], [2, false, ['apart-gone']]);
  assert.deepEqual([(await w.s.retry({ card: 'd1', cfg: {} })).code, (await w.say('nữa')).code, w.calls.length], ['apart-gone', 'apart-gone', 2]);
});

test('D62 · hết lần cứu (`stalled`) mà tiến trình chưa thoát thì vẫn từ chối; thoát rồi mới xóa được', async () => {
  const w = slow(3, { settleMs: 300 }), c = await owned(w);
  for (let k = 1; k <= 3; k++) { await until(() => w.of('log').filter(m => m.line.includes('npm test')).length >= k, 'công cụ chạy ' + k); await w.pass(60.5); } await w.status('error'); assert.equal(w.last().error, 'stalled');
  assert.equal((await c.drop()).code, 'apart-running'); assert.ok(fs.existsSync(path.join(c.dir, 'a.txt'))); w.go(); await w.a.idle();
  assert.deepEqual(await c.drop(), { ok: true, id: 'deskpocket/sua' }); assert.equal(c.git('show', 'deskpocket/sua:a.txt'), 'dở dang'); assert.deepEqual([(await w.s.retry({ card: 'd1', cfg: {} })).code, w.calls.length], ['apart-gone', 3]);
});

test('D63 · bản riêng đã xóa dở, không trang nào nối: câu cứu, Thử lại, câu mới đều không chạy, kể cả sau khi mở lại daemon', async () => {
  const w = slow(1), c = await owned(w), torn = () => { const t = JSON.parse(fs.readFileSync(c.moc, 'utf8')); fs.writeFileSync(c.moc, JSON.stringify({ ...t, leaving: { git: execFileSync('git', ['-C', c.dir, 'rev-parse', '--absolute-git-dir'], { encoding: 'utf8' }).trim(), commit: t.start, ref: 'refs/heads/deskpocket/sua' } })); };
  await w.pass(60.5); await until(() => w.calls[0].options.abortController.signal.aborted, 'bị hủy'); torn(); w.go(); await w.status('error'); await w.a.idle(); assert.deepEqual([w.last().error, w.calls.length], ['apart-rest', 1]);
  const no = async x => [(await x.s.retry({ card: 'd1', cfg: {} })).code, (await x.say('nữa')).code]; assert.deepEqual([await no(w), w.calls.length], [['apart-rest', 'apart-rest'], 1]);
  const x = slow(1, { home: w.root }); await x.a.idle(); assert.deepEqual([await no(x), x.calls.length, x.beats.size], [['apart-rest', 'apart-rest'], 0, 0]); assert.equal(fs.readFileSync(path.join(c.dir, 'a.txt'), 'utf8'), 'dở dang');
});

test('8 · subagent chạy lâu mà tin của nó chảy đều: không treo, và nó không nhận câu kiểm', async () => {
  const w = world(manual); await w.ask(); await until(() => w.calls[0]?.got.length, 'nhận câu'); w.calls[0].send(said('u1', use('t1', 'Agent')));
  await w.pass(40, () => w.calls[0].send({ ...said(randomUUID(), use(randomUUID())), parent_tool_use_id: 't1' }));
  assert.deepEqual([w.calls[0].ints, w.notes(), await hook(w, 'PostToolUse', { agent_id: 'a1' })], [0, [], {}]); await w.end();
});

test('9, 10, 11 · quá CHECK: câu kiểm đi kèm công cụ vừa xong, kể cả công cụ hỏng, một lần mỗi CHECK; gõ thêm thì tính lại; không có công cụ nào nữa thì không có gì', async () => {
  const w = world(manual), alive = () => w.calls[0].send(said(randomUUID(), text('…'))); await w.ask(); await until(() => w.calls[0]?.got.length, 'nhận câu');
  await w.pass(31, alive); assert.deepEqual(w.notes(), [], 'chưa đưa thì chưa ghi');
  const r = (await hook(w)).hookSpecificOutput; assert.equal(r.hookEventName, 'PostToolUse'); assert.match(r.additionalContext, /^\[From DeskPocket, not from the user\] You have been working on this for 31 minutes/);
  assert.deepEqual([w.notes(), await hook(w)], [[['watch-check', undefined, 31]], {}]);
  await w.pass(29, alive); assert.deepEqual(await hook(w), {}); await w.pass(2, alive); assert.equal((await hook(w, 'PostToolUseFailure')).hookSpecificOutput.hookEventName, 'PostToolUseFailure');
  await w.pass(20, alive); await w.say('nhớ thêm cái này'); await w.pass(20, alive); assert.deepEqual([await hook(w), w.notes().length], [{}, 2], '11');
  await w.s.stop({ card: 'd1' }); await w.a.idle();
  const x = world(manual); await x.ask(); await until(() => x.calls[0]?.got.length, 'nhận câu'); await x.pass(31, () => x.calls[0].send(said(randomUUID(), text('…'))));
  x.calls[0].send(ok); x.calls[0].send(null); await x.status('done'); await x.a.idle(); assert.deepEqual([x.notes(), x.calls[0].got.length, x.of('turn').length, await hook(x)], [[], 1, 1, {}], '10');
});

test('12 · Dừng lúc câu kiểm sắp tới, lúc đang ngắt, lúc câu cứu đang chạy: như Dừng thường, không gì tự chạy sau đó', async () => {
  const a = world(manual); await a.ask(); await until(() => a.calls[0]?.got.length, 'nhận câu'); await a.pass(31, () => a.calls[0].send(said(randomUUID(), text('…')))); await a.s.stop({ card: 'd1' }); assert.deepEqual([await hook(a), a.notes()], [{}, []]); await a.a.idle();
  const b = world(hangs(2)); await b.ask(); await started(b); await b.pass(60.5); await until(() => b.calls[0].got.length === 2, 'câu cứu'); await started(b, 2); await b.s.stop({ card: 'd1' }); await b.a.idle(); await b.pass(60);
  assert.deepEqual([b.last(), b.of('log').at(-1).line, b.calls.length, b.notes().length, b.of('unsent')], [{ status: 'done', busy: null }, '✕ Đã dừng', 1, 1, []]);
  // đang chờ hồi âm của interrupt, và đang chờ tiến trình bị hủy thoát
  for (const ms of [0, 40]) { const c = world(async function* (call) { yield init(); yield replay(await call.read()); yield said('u1', use('t1')); try { await call.cut(); } finally { await wait(60); } }, { mute: true });
    await c.ask(); await started(c); await c.pass(60.2); await wait(ms); await c.s.stop({ card: 'd1' }); await c.a.idle(); await wait(20);
    assert.deepEqual([c.last(), c.calls.length, c.of('log').filter(m => m.line === '✕ Đã dừng').length, c.of('unsent')], [{ status: 'done', busy: null }, 1, 1, []], String(ms)); }
});

test('13, 14 · tắt daemon lúc câu cứu đang chạy, mở lại: "dừng lúc tắt", không nháp; ghi chú còn đúng chỗ qua khởi động lại và "Đã đóng"; rewind, tách nhánh chỉ theo câu của người dùng', async () => {
  const w = world(hangs(2)); await w.ask(); await started(w); await w.pass(60.5); await started(w, 2); await w.end();
  await until(() => w.saved()?.cards[0]?.halted, 'đã lưu');
  const c = readCard(w.saved().cards[0]), note = { k: 'watch', code: 'watch-cut', tool: 'Bash', min: 60, at: 1 };
  assert.deepEqual([c.status, c.halted, c.draft, c.queue, c.title, c.turns.map(t => t.text), c.turns[0].events], ['stopped', true, undefined, [], 'Chạy test', ['Chạy test'], [note]]);
  const v = world(hangs(0), { home: w.root }); await v.a.play(); v.out.length = 0; // bàn đã nạp xong từ đĩa, lâu bao nhiêu cũng chờ; bỏ các tin phát lại để phần dưới chỉ thấy tin mới
  assert.deepEqual(await v.say('tiếp đi'), { ok: true }); await v.status('done');
  assert.deepEqual([v.calls[0].options.resume, v.calls[0].got[0].message.content], [SID, 'tiếp đi'], 'nối đúng session');
  const turn = v.of('turn')[0].id; assert.deepEqual(await v.s.split({ card: 'd1', turn, items: [] }), { ok: true }); await v.a.idle();
  const { id } = await v.s.close({ card: 'd1' }); const { cards } = await v.s.peek({ item: id }); assert.deepEqual(cards[0].turns[0].events, [note]);
  assert.deepEqual(await v.s.reopen({ item: id }), { ok: true }); await until(() => v.out.some(m => m.t === 'restore'), 'mở lại');
  const r = v.out.findLast(m => m.t === 'restore' && m.id === 'd1').data; assert.deepEqual([r.turns.map(t => t.text), r.turns[0].events], [['Chạy test', 'tiếp đi'], [note]]);
  assert.deepEqual(rewinds(readCard({ ...r, id: 'd1', type: 'work' })).map(t => t.text), ['tiếp đi', 'Chạy test']); await v.end();
});

test('15 · mọi ngưỡng bằng 0: không đồng hồ, không hook; mỗi cái tắt riêng được', async () => {
  const w = world(manual, { watch: { step: 0, tool: 0, check: 0 } }); await w.ask(); await until(() => w.calls[0]?.got.length, 'nhận câu'); assert.deepEqual([w.beats.size, Object.keys(w.calls[0].options.hooks)], [0, ['PreToolUse']]); await w.end();
  const x = world(manual, { watch: { step: 0 } }); await x.ask(); await until(() => x.calls[0]?.got.length, 'nhận câu'); await x.pass(60); assert.equal(x.calls[0].ints, 0); assert.ok((await hook(x)).hookSpecificOutput); await x.end();
  assert.deepEqual(Object.keys(optionsFor({ cwd: '/x', folder: false }, CFG).hooks), ['PreToolUse']);
});

test('16 · máy ngủ một giờ rồi thức: khoảng đó không tính, tính tiếp từ lúc thức', async () => {
  const w = world(hangs(1)); await w.ask(); await started(w); await w.pass(55); w.jump(60 * MIN); await wait(3); assert.equal(w.calls[0].ints, 0); await w.pass(4.5); assert.equal(w.calls[0].ints, 0); await w.pass(1); await w.status('done'); assert.deepEqual(w.notes(), [['watch-cut', 'Bash', 60]]); await w.a.idle();
  let t = 0; const c = createClock({ ...WATCH, now: () => t }); t += 31_000; c.beat(false, false); assert.deepEqual([c.quiet(), c.due()], [1, false]);
});

test('17 · interrupt không có hồi âm: hủy tiến trình rồi nối session bằng câu cứu; chưa nhận prompt thì chạy lại câu gốc; vẫn treo thì `stalled`', async () => {
  const w = world(async function* (call, o, k) { yield init(); yield replay(await call.read()); if (k > 1) { yield said('u9', text('Xong rồi.')); yield ok; return; } yield said('u1', text('Để mình chạy.'), use('t1')); await call.cut(); }, { mute: true });
  await w.ask(); await started(w); await w.pass(60.5); await w.status('done');
  assert.deepEqual([w.calls.length, w.calls[1].options.resume, w.calls[1].options.forkSession, w.of('turn').length, w.last().body], [2, SID, undefined, 1, 'Để mình chạy.\n\nXong rồi.']); assert.match(w.calls[1].got[0].message.content, /^\[From DeskPocket/); await w.a.idle();
  const dead = world(async function* (call) { await call.read(); await call.cut(); }, { mute: true }); dead.wish(); await dead.ask('làm đi');
  for (let k = 1; k <= 3; k++) { await until(() => dead.calls[k - 1]?.got.length, 'tiến trình ' + k); await dead.pass(15.5); } await dead.status('error'); await dead.a.idle();
  assert.deepEqual([dead.last().error, dead.calls.map(c => c.got[0].message.content), dead.of('turn').length, dead.notes().length, dead.shown.length], ['stalled', ['làm đi', 'làm đi', 'làm đi'], 1, 2, 1]);
  assert.equal(new Set(dead.calls.map(c => c.got[0].uuid)).size, 3, 'Claude Code nhận id mới');
});

/** Tiến trình 1 nói, làm rồi treo; các tiến trình sau: `init` rồi im tới khi test gửi tin. Không tiến trình nào trả lời `interrupt()`. */
const mutes = (...work) => world(async function* (call, o, k) { yield init(); yield replay(await call.read()); if (k === 1) { yield* work; yield said('00000000-0000-4000-8000-000000000001', text('Để mình chạy.'), use('t1')); } yield* call.feed(); }, { mute: true });
const rescued = async (w, k) => { await w.pass(k === 2 ? 60.5 : 15.5); await until(() => w.calls[k - 1]?.got.length, 'tiến trình ' + k); await wait(5); };

test('17 · tiến trình cứu chưa nói gì mà bấm Dừng, hay tắt daemon: điểm nối của lượt còn nguyên, câu sau nối đúng session', async () => {
  const w = mutes(); await w.ask(); await started(w); await rescued(w, 2); await w.s.stop({ card: 'd1' }); await w.a.idle(); await w.say('tiếp đi'); await until(() => w.calls[2]?.got.length, 'câu sau');
  assert.deepEqual([w.calls[2].options.resume, w.calls[2].got[0].message.content], [SID, 'tiếp đi']); await w.end();
  const x = mutes(); await x.ask(); await started(x); await rescued(x, 2); await x.end(); await until(() => x.saved()?.cards[0]?.halted, 'đã lưu');
  const t = x.saved().cards[0].turns[0]; assert.deepEqual([t.sid, t.lastUuid], [SID, '00000000-0000-4000-8000-000000000001']);
});

test('17 · tiến trình cứu cũng treo từ đầu: lần cứu sau vẫn nối session, không chạy lại câu gốc; hết lần cứu thì `stalled`, hỏi tiếp vẫn nối được', async () => {
  const w = mutes(); await w.ask(); await started(w); await rescued(w, 2); await rescued(w, 3);
  assert.deepEqual(w.calls.map(c => c.options.resume), [undefined, SID, SID]); for (const c of w.calls.slice(1)) assert.match(c.got[0].message.content, /^\[From DeskPocket/);
  await w.pass(15.5); await w.status('error'); await w.a.idle(); assert.equal(w.last().error, 'stalled'); await w.say('tiếp đi'); await until(() => w.calls[3]?.got.length, 'câu sau');
  assert.deepEqual([w.calls[3].options.resume, w.calls[3].got[0].message.content], [SID, 'tiếp đi']); await w.end();
});

test('17 · danh sách việc đi theo sang tiến trình cứu: việc xong ở đó thì lượt sau và bản lưu đều ghi là xong', async () => {
  const made = { ...back('k1'), tool_use_result: { task: { id: '1' } } }, make = (id, name, input) => ({ type: 'tool_use', id, name, input });
  const w = mutes(said(randomUUID(), make('k1', 'TaskCreate', { subject: 'Việc A' }), make('k2', 'TaskCreate', { subject: 'Việc B' })), made, { ...back('k2'), tool_use_result: { task: { id: '2' } } });
  await w.ask(); await started(w); await rescued(w, 2); const todos = () => w.of('update').findLast(m => m.patch.todos)?.patch.todos.map(d => [d.t, d.done]);
  w.calls[1].send(said(randomUUID(), make('k3', 'TaskUpdate', { taskId: '1', status: 'completed' }))); w.calls[1].send(back('k3')); w.calls[1].send(said(randomUUID(), text('Xong A.'))); w.calls[1].send(ok); w.calls[1].send(null);
  await w.status('done'); await w.a.idle(); assert.deepEqual(todos(), [['Việc A', true], ['Việc B', false]]);
  await w.say('tiếp đi'); await until(() => w.calls[2]?.got.length, 'câu sau'); assert.deepEqual(todos(), [['Việc A', true], ['Việc B', false]]); await w.end();
  await until(() => w.saved()?.cards[0]?.halted, 'đã lưu'); assert.deepEqual(w.saved().cards[0].turns.map(t => JSON.stringify(t.tasks).match(/"done":(true|false)/g)), [['"done":true', '"done":false'], ['"done":true', '"done":false']]);
});

test('câu của người dùng đang chờ mà phải hủy tiến trình: câu đó chạy ở tiến trình mới, không về nháp; /compact treo thì `stalled` ngay', async () => {
  const w = world(async function* (call, o, k) { yield init(); yield replay(await call.read()); if (k > 1) { yield said('u9', text('ừ')); yield ok; return; } yield said('u1', use('t1')); await call.cut(); }, { mute: true });
  await w.ask(); await started(w); await w.say('đổi cách'); await w.pass(60.5); await w.status('done');
  assert.deepEqual([w.of('turn').map(m => m.text), w.calls[1].got[0].message.content, w.of('unsent')], [['Chạy test', 'đổi cách'], 'đổi cách', []]); assert.notEqual(w.calls[1].got[0].uuid, w.of('turn')[1].id, 'id mới'); await w.a.idle();
  const c = world(async function* (call, o, k) { yield init(); yield replay(await call.read()); if (k === 1) { yield said('u1', text('ừ')); yield ok; return; } await call.cut(); yield stopped('aborted_streaming'); });
  await c.ask(); await c.status('done'); await c.a.idle(); await c.say('/compact'); await until(() => c.calls[1]?.got.length, 'nén'); await wait(5); await c.pass(15.5); await c.status('error'); assert.deepEqual([c.last().error, c.notes()], ['stalled', []]); await c.a.idle();
});

test('Thử lại (từ một trang chưa kịp cập nhật) chen vào lúc chờ tiến trình bị hủy thoát: câu cứu bị bỏ, chỉ câu gốc chạy lại', async () => {
  // `start` hết hạn chờ lần một rồi mới chờ lần hai, nên Thử lại tới sau mà đi trước: tiến trình thoát trong lần chờ hai (1000 tới 1200 ms sau lúc hủy)
  const w = world(async function* (call, o, k) {
    yield init(); yield replay(await call.read());
    if (k === 1) { yield said(randomUUID(), use('t1')); try { await call.cut(); } finally { await wait(1100); } }
    for (let m = true; m;) { yield said(randomUUID(), text('Xong rồi.')); yield ok; m = await call.read(); if (m) yield replay(m); }
  }, { mute: true, settleMs: 1000 });
  await w.ask(); await started(w); await w.pass(60.2); await until(() => w.calls[0].options.abortController.signal.aborted, 'hủy'); await wait(300);
  assert.deepEqual(await w.s.retry({ card: 'd1', cfg: {} }), { ok: true }); await w.status('done'); await w.a.idle();
  assert.deepEqual([w.calls.length, w.calls[1].got.map(m => m.message.content), w.last().body], [2, ['Chạy test'], 'Xong rồi.']);
});

test('19 · cờ sai: daemon báo rồi thoát', () => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-watch-'))); process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
  const server = fileURLToPath(new URL('../server.js', import.meta.url));
  for (const [f, ...v] of [['--watch-step', '-1'], ['--watch-step', 'lâu'], ['--watch-check'], ['--watch-check', '1e3'], ['--watch-check', '1441'], ['--watch-tool', '-1'], ['--watch-tool', 'lâu'], ['--watch-tool'], ['--watch-tool', '1441']]) {
    const r = spawnSync(process.execPath, [server, f, ...v], { env: envOf(root, root), encoding: 'utf8', timeout: 20_000 }); assert.equal(r.status, 1, [f, ...v].join(' ')); assert.match(r.stderr, new RegExp(`${f} phải là số phút từ 0 đến 1440`));
  }
});
