// Hỏi tiếp card đã lưu (lát 2 của docs/plans/2026-12-24-lat-3-luu-tru.md): nạp card sống từ file, kiểm những gì đọc từ file, dừng và giữ.
// `createAccounts` thật, `query` giả, thư mục nhà tạm. Không gọi Claude thật, không đụng ~/.claude* hay ~/.deskpocket.
import { WIN, mode, modeOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createAccounts } from '../accounts.js';
import { withContext, lostContext } from '../sessions.js';
import { fixedEmpty } from '../rundir.js';
import { sameFolder } from '../security.js';
import { readCard } from '../../src/record.js';

process.setMaxListeners(0);
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null };
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const init = sid => ({ type: 'system', subtype: 'init', session_id: sid });
const said = (uuid, text) => ({ type: 'assistant', parent_tool_use_id: null, uuid, message: { content: [{ type: 'text', text }] } });
const chars = text => ({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
const ok = { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
const cut = { type: 'result', subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_streaming' };
const lost = sid => ({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: [`No conversation found with session ID: ${sid}`] });
const hang = signal => new Promise((_, rej) => { const no = () => rej(new DOMException('Đã hủy', 'AbortError')); if (signal.aborted) no(); else signal.addEventListener('abort', no); });
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-resume-'))); dirs.push(d); return d; };

/** Một thư mục nhà qua nhiều lần chạy daemon. `script(call)`: các tin của một lượt, mặc định trả lời ngay; session mới có id mới, nối lại thì giữ. */
function home(script) {
  const dir = tmp(), calls = [], file = path.join(dir, '.deskpocket', 'desk-claude.json');
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [{ value: 'opus', displayName: 'Opus' }] };
    let stop; const call = { options, text: null, interrupted: new Promise(r => { stop = r; }), stopped: false, sid: options.resume && !options.forkSession ? options.resume : randomUUID(), uuid: randomUUID() };
    calls.push(call);
    const it = (async function* () {
      call.text = (await prompt[Symbol.asyncIterator]().next()).value.message.content;
      if (await (yield* script?.(call) ?? [])) return;
      yield init(call.sid); yield said(call.uuid, 'ok'); yield ok;
    })();
    return Object.assign(it, { interrupt: async () => { call.stopped = true; stop(); }, getContextUsage: async () => ({ percentage: 7 }) });
  };
  /** Chạy daemon (lần nữa) và một trang nối vào. */
  const open = async (opts = {}) => {
    const out = [], a = createAccounts({ home: dir, query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', allowBypass: false, stopMs: 40, emit: m => out.push(m), ...opts }), s = a.of('claude');
    await a.play();
    const w = { a, s, out, card: id => out.findLast(m => m.t === 'restore' && m.id === id), patch: id => Object.assign({}, ...out.filter(m => m.t === 'update' && m.card === id).map(m => m.patch)),
      ask: (text, cfg) => s.ask({ text, cfg: { ...CFG, ...cfg }, msg: randomUUID() }), prompt: (card, text, cfg) => s.prompt({ card, text, cfg: { ...CFG, ...cfg }, msg: randomUUID() }),
      status: (id, st) => until(() => w.patch(id).status === st, `${id} ${st}, đang là ${w.patch(id).status}`),
      async shut() { a.disconnectAll(); await a.idle(); } };
    return w;
  };
  const doc = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  return { dir, calls, open, doc, file, edit(f) { const d = doc(); f(d.cards, d); fs.writeFileSync(file, JSON.stringify(d)); } };
}
const sent = c => [c.text, c.options.resume, c.options.forkSession, c.options.resumeSessionAt];

test('tạo card → tắt → mở lại → hỏi tiếp: `resume` đúng session; nhánh nối từ đúng tin; tên session chỉ đặt khi mở mới', async () => {
  const h = home(), work = tmp(); let w = await h.open();
  await w.ask('một', { folder: work }); await w.status('d1', 'done'); const turn = w.out.find(m => m.t === 'turn').id;
  await w.s.split({ card: 'd1', turn, items: [] }); await w.s.split({ card: 'd1', turn, items: [{ title: 'Việc con', detail: 'chi tiết' }] });
  await w.shut();
  assert.deepEqual([h.calls[0].options.title, h.calls[0].options.cwd], ['DeskPocket · Một', work]);
  w = await h.open(); assert.deepEqual(['d1', 'd2', 'd3'].map(id => [w.card(id).code, w.card(id).parent]), [[undefined, null], [undefined, 'd1'], [undefined, 'd1']]);
  await w.prompt('d1', 'hai', { folder: '/nơi khác' }); await w.status('d1', 'done');
  assert.deepEqual([sent(h.calls[1]), h.calls[1].options.title, h.calls[1].options.cwd], [['hai', h.calls[0].sid, undefined, undefined], undefined, work], 'thư mục là của card');
  await w.prompt('d2', 'rẽ'); await w.status('d2', 'done');
  assert.deepEqual([sent(h.calls[2]), h.calls[2].options.title], [['rẽ', h.calls[0].sid, true, h.calls[0].uuid], undefined]);
  await w.prompt('d3', ''); await w.status('d3', 'done'); // "Bắt đầu" của card Todo
  assert.match(h.calls[3].text, /Việc con[^]*chi tiết/); assert.equal(h.calls[3].options.resume, h.calls[0].sid);
  // rẽ nhánh và tách từ card dựng lại, rồi thêm một lần khởi động nữa
  assert.deepEqual(await w.s.split({ card: 'd2', turn: w.out.find(m => m.t === 'turn' && m.card === 'd2').id, items: [] }), { ok: true });
  await w.shut(); w = await h.open(); await w.prompt('d4', 'sâu'); await w.status('d4', 'done');
  assert.deepEqual(sent(h.calls[4]).slice(1), [h.calls[2].sid, true, h.calls[2].uuid]);
  await w.ask('mới'); assert.equal(w.out.findLast(m => m.t === 'root').id, 'd5'); await w.shut();
});

test('Thử lại trên card dựng lại: gửi lại đúng câu; câu có file đính kèm thì từ chối vì file đã mất', async () => {
  let bad = true; const h = home(async function* () { if (bad) throw new Error('hỏng'); }); let w = await h.open();
  await w.ask('một'); await w.status('d1', 'error'); await w.shut(); bad = false;
  h.edit(cs => { const t = structuredClone(cs[0]); t.id = 'd2'; t.turns[0].atts = [{ name: 'a.txt', kind: 'text', size: 1 }]; cs.push(t); });
  w = await h.open(); assert.deepEqual(await w.s.retry({ card: 'd1', cfg: CFG, atts: [] }), { ok: true }); await w.status('d1', 'done');
  assert.equal(h.calls.at(-1).text, 'một');
  assert.deepEqual([w.card('d2').data.retry, (await w.s.retry({ card: 'd2', cfg: CFG, atts: [] })).code], [false, 'att-gone']); await w.shut();
});

test('chế độ quyền trong file: `edits`, `bypass`, chế độ lạ luôn về `ask` kèm cờ `lowered`, kể cả khi bật --allow-bypass; `ask`, `plan` giữ nguyên', async () => {
  const h = home(); let w = await h.open(); await w.ask('một'); await w.status('d1', 'done'); await w.shut();
  for (const allowBypass of [false, true]) for (const [mode, effort, want] of [['bypass', 'low', ['ask', 'low', true]], ['edits', 'high', ['ask', 'high', true]], ['lạ', 'low', ['ask', 'low', true]], ['__proto__', 'lạ', ['ask', 'medium', true]], ['ask', 'max', ['ask', 'max', false]], ['plan', 'low', ['plan', 'low', false]]]) {
    h.edit(cs => { Object.assign(cs[0].cfg, { mode, effort }); delete cs[0].lowered; }); w = await h.open({ allowBypass });
    const d = w.card('d1').data; assert.deepEqual([d.cfg.mode, d.cfg.effort, !!d.lowered], want, mode + allowBypass);
    w.out.length = 0; await w.a.play(); assert.equal(!!w.card('d1').data.lowered, want[2], 'tải lại trang: lời báo còn'); await w.shut();
  }
  h.edit(cs => { cs[0].cfg.mode = 'bypass'; }); w = await h.open(); const n = h.calls.length;
  assert.equal((await w.prompt('d1', 'x', { mode: 'bypass' })).ok, false); assert.equal((await w.s.retry({ card: 'd1', cfg: { ...CFG, mode: 'bypass' }, atts: [] })).ok, false); assert.equal(h.calls.length, n);
  await w.prompt('d1', 'x', w.card('d1').data.cfg); await w.status('d1', 'done');
  const o = h.calls.at(-1).options; assert.deepEqual([o.permissionMode, !!o.allowDangerouslySkipPermissions, o.sandbox.enabled], ['default', false, process.platform !== 'win32']);
  await w.a.idle(); assert.equal(h.doc().cards[0].lowered, undefined, 'lượt mới gỡ lời báo');
  // người dùng nâng lại; card còn sống qua một lần tải lại trang thì giữ
  await w.prompt('d1', 'y', { mode: 'edits' }); await w.status('d1', 'done'); await w.shut(); w.out.length = 0; await w.a.play();
  assert.deepEqual([w.card('d1').data.cfg.mode, w.card('d1').data.lowered], ['edits', undefined]); await w.shut();
});

test('model trong file không nằm trong danh sách của tài khoản: từ chối, không chạy', async () => {
  const h = home(); let w = await h.open(); await w.ask('một'); await w.status('d1', 'done'); await w.shut();
  h.edit(cs => { cs[0].cfg.model = '--lạ'; }); w = await h.open(); const n = h.calls.length;
  assert.equal((await w.prompt('d1', 'x', w.card('d1').data.cfg)).ok, false); assert.equal(h.calls.length, n); await w.shut();
});

test('thư mục trong file: đã xóa, là symlink, là file, tương đối, chứa chỗ tạm của daemon: chỉ để xem (`folder-gone`), không chạy; đưa về chỗ cũ thì chạy lại', async () => {
  const h = home(), work = tmp(), box = tmp(); let w = await h.open(); await w.ask('một', { folder: work }); await w.status('d1', 'done'); const turn = w.out.find(m => m.t === 'turn').id; await w.shut();
  fs.symlinkSync(work, path.join(box, 'link')); fs.mkdirSync(path.join(work, 'trong')); fs.writeFileSync(path.join(box, 'file'), ''); const n = h.calls.length;
  for (const folder of [path.join(box, 'mất'), path.join(box, 'link'), path.join(box, 'link', 'trong'), path.join(box, 'file'), '.', '', work + '/../' + path.basename(work), path.dirname(work), '/']) {
    h.edit(cs => { cs[0].cfg.folder = folder; }); w = await h.open(); assert.equal(w.card('d1').code, 'folder-gone', folder);
    for (const r of [w.prompt('d1', 'x', { folder: work }), w.s.retry({ card: 'd1', cfg: CFG, atts: [] })]) assert.equal((await r).code, 'folder-gone', folder);
    await w.s.split({ card: 'd1', turn, items: [] }); const { id } = w.out.findLast(m => m.t === 'child'); assert.equal((await w.prompt(id, 'x')).code, 'folder-gone', 'nhánh cũng vậy'); await w.s.close({ card: id });
    await w.shut();
  }
  assert.equal(h.calls.length, n);
  h.edit(cs => { cs[0].cfg.folder = work; }); w = await h.open(); fs.renameSync(work, work + '-x'); dirs.push(work + '-x');
  assert.equal((await w.prompt('d1', 'x')).code, 'folder-gone', 'mất sau khi mở'); fs.renameSync(work + '-x', work);
  await w.prompt('d1', 'x'); await w.status('d1', 'done'); assert.equal(h.calls.at(-1).options.cwd, work); await w.shut();
});

test('mã session trong file không phải UUID: không đưa vào lệnh của Claude Code; `from` trỏ sai: bỏ, không treo', async () => {
  const h = home(); let w = await h.open(); await w.ask('một'); await w.status('d1', 'done'); const turn = w.out.find(m => m.t === 'turn').id; await w.s.split({ card: 'd1', turn, items: [] }); await w.shut();
  for (const [sid, last] of [['--dangerously-skip-permissions'], ['/tmp/x.jsonl'], [''], [randomUUID(), '--x'], [randomUUID(), 'u1']]) {
    h.edit(cs => { cs[0].turns.length = 1; delete cs[0].turns[0].lost; cs[0].turns[0].sid = sid; if (last) cs[0].turns[0].lastUuid = last; cs[1].from = { card: 'd2', turn }; }); w = await h.open();
    await w.prompt('d1', 'x'); await w.status('d1', 'done'); assert.deepEqual(sent(h.calls.at(-1)), [lostContext([{ text: 'một', files: 0, state: 'done', body: 'ok' }], 'x'), undefined, undefined, undefined], sid);
    await w.prompt('d2', 'y'); await w.status('d2', 'done'); assert.equal(h.calls.at(-1).options.resume, undefined); await w.shut();
    h.edit(cs => { cs[1].turns = []; });
  }
  assert.equal(readCard({ id: 'd1', type: 'work', status: 'done', turns: [{ id: 'a', text: 'x', atts: [], tasks: [['1', { t: 1, done: true }]] }] })?.turns[0].tasks, undefined, 'việc sai hình dạng');
});

test('dừng và giữ: mất kết nối thì dừng như nút Dừng, `lastUuid` tới sau vẫn vào file; nối lại rồi hỏi tiếp đúng mạch', async () => {
  const late = randomUUID(), h = home(async function* (c) { if (c.text !== 'dài') return; yield init(c.sid); yield chars('nửa'); await c.interrupted; yield said(late, 'nửa câu'); yield cut; return true; });
  const w = await h.open(); await w.ask('dài'); await until(() => w.out.some(m => m.t === 'stream'), 'chữ'); await w.prompt('d1', 'câu chờ');
  await w.shut(); assert.equal(h.calls[0].stopped, true, 'interrupt trước');
  const c = h.doc().cards[0]; assert.deepEqual([c.status, c.halted, c.draft, c.turns[0].sid, c.turns[0].lastUuid], ['stopped', true, 'câu chờ', h.calls[0].sid, late]);
  w.out.length = 0; await w.a.play(); assert.deepEqual([w.card('d1').data.halted, w.out.find(m => m.t === 'desk').view.cards.d1.draft], [true, 'câu chờ']);
  assert.equal(h.calls.length, 1, 'không trang nào nối thì không gì chạy');
  await w.prompt('d1', 'tiếp'); await w.status('d1', 'done'); assert.deepEqual(sent(h.calls[1]), ['tiếp', h.calls[0].sid, true, late], 'câu chờ đã đưa cho Claude Code rồi rút lại: nối từ tin cuối, như sau nút Dừng');
  await w.a.idle(); assert.equal(h.doc().cards[0].halted, undefined, 'lượt mới gỡ cờ'); await w.shut();
});

test('không chịu dừng thì hủy hẳn sau hạn; hỏi ngay khi tiến trình cũ chưa thoát thì chờ nó rồi mới chạy, câu mới không mất', async () => {
  const h = home(async function* (c) { if (c.text !== 'treo') return; yield init(c.sid); yield chars('…'); await hang(c.options.abortController.signal); });
  const w = await h.open(); await w.ask('treo'); await until(() => w.out.some(m => m.t === 'stream'), 'chữ');
  w.a.disconnectAll(); await w.a.play(); const p = w.prompt('d1', 'mới'); await new Promise(r => setTimeout(r, 5)); assert.equal(h.calls.length, 1); assert.deepEqual(await p, { ok: true });
  await until(() => h.calls[1]?.text, 'câu mới'); assert.deepEqual([h.calls[0].options.abortController.signal.aborted, h.calls[1].text], [true, withContext(['treo'], 'mới')]);
  await w.status('d1', 'done'); await w.shut();
});

test('cờ "dừng lúc tắt": card đang chạy hay chờ quyền thì có; bạn tự dừng, đã xong, Todo thì không; câu xin quyền nhận từ chối', async () => {
  let perm; const h = home(async function* (c) {
    if (c.text === 'xong') return; yield init(c.sid); yield chars('…');
    if (c.text === 'hỏi') perm = await c.options.canUseTool('Bash', { command: 'ls' }, { signal: c.options.abortController.signal });
    await c.interrupted; yield cut; return true; });
  const w = await h.open(); for (const t of ['xong', 'tự dừng', 'hỏi']) await w.ask(t);
  await w.status('d1', 'done'); await until(() => w.out.some(m => m.t === 'ask'), 'xin quyền');
  await w.s.stop({ card: 'd2' }); await w.s.split({ card: 'd1', turn: w.out.find(m => m.t === 'turn').id, items: [] }); await w.shut();
  assert.equal(perm.behavior, 'deny');
  assert.deepEqual(h.doc().cards.map(c => [c.id, c.status, !!c.halted]), [['d1', 'done', false], ['d2', 'stopped', false], ['d3', 'stopped', true], ['d4', 'todo', false]]);
  await w.shut(); assert.equal(h.doc().cards.filter(c => c.halted).length, 1, 'mất kết nối lần nữa: không đổi');
});

test('Tiếp tục mọi việc đã dừng: chạy lần lượt theo hàng đợi, không quá 3 lượt một lúc', async () => {
  let on = 0, most = 0; const h = home(async function* (c) {
    if (c.text.startsWith('dài')) { yield init(c.sid); yield chars('…'); await c.interrupted; yield cut; return true; }
    most = Math.max(most, ++on); await new Promise(r => setTimeout(r, 5)); on--; });
  let w = await h.open(); for (let i = 0; i < 3; i++) await w.ask('dài ' + i);
  await until(() => w.out.filter(m => m.t === 'stream').length === 3, 'ba lượt'); await w.shut();
  h.edit(cs => { for (const i of [4, 5]) cs.push({ ...structuredClone(cs[0]), id: 'd' + i }); }); for (const c of [0, 1]) h.edit(cs => { cs[c].cfg.mode = ['edits', 'bypass'][c]; }); w = await h.open({ allowBypass: true });
  const ids = w.out.filter(m => m.t === 'restore' && m.data.halted).map(m => m.id); assert.equal(ids.length, 5);
  for (const id of ids) assert.deepEqual(await w.prompt(id, 'tiếp', w.card(id).data.cfg), { ok: true });
  for (const id of ids) await w.status(id, 'done'); assert.ok(most <= 3, String(most)); assert.deepEqual(h.calls.slice(3).map(c => c.options.permissionMode), Array(5).fill('default'), 'không chạy với chế độ cũ');
  await w.a.idle(); assert.ok(h.doc().cards.every(c => !c.halted)); await w.shut();
});

test('session đã bị Claude Code dọn: mã `session-gone`; câu sau mở session mới kèm các câu đã hỏi; nhánh của nó cũng vậy; khởi động lại vẫn nhớ', async () => {
  let gone = false; const h = home(async function* (c) { if (gone && c.options.resume) { yield lost(c.options.resume); throw new Error('Claude Code returned an error result'); } });
  let w = await h.open(); await w.ask('một'); await w.status('d1', 'done'); await w.s.split({ card: 'd1', turn: w.out.find(m => m.t === 'turn').id, items: [] }); await w.shut();
  gone = true; w = await h.open(); await w.prompt('d1', 'hai'); await w.status('d1', 'error');
  assert.equal(w.patch('d1').error, 'session-gone'); await w.shut();
  assert.deepEqual(h.doc().cards[0].turns.map(t => t.sid ?? null), [null, null]);
  w = await h.open(); assert.equal(w.card('d1').data.error, 'session-gone');
  await w.prompt('d1', 'ba'); await w.status('d1', 'done');
  assert.deepEqual([sent(h.calls.at(-1)), h.calls.at(-1).options.title], [[lostContext([{ text: 'một', files: 0, state: 'done', body: 'ok' }, { text: 'hai', files: 0, state: 'error' }], 'ba'), undefined, undefined, undefined], 'DeskPocket · Một']);
  await w.prompt('d2', 'rẽ'); await w.status('d2', 'done'); assert.deepEqual([h.calls.at(-1).options.resume, h.calls.at(-1).text], [undefined, lostContext([{ text: 'một', files: 0, state: 'done', body: 'ok' }], 'rẽ')]); await w.shut();
});

test('"Không thư mục": luôn ở ~/.deskpocket/empty (0700, chỉ có .git trống); có thứ lạ bên trong hoặc là symlink thì dùng chỗ tạm và để yên nó', async () => {
  const h = home(), dir = path.join(h.dir, '.deskpocket', 'empty'); let w = await h.open(); await w.ask('một'); await w.status('d1', 'done'); await w.shut();
  assert.deepEqual([h.calls[0].options.cwd, modeOf(dir), fs.readdirSync(dir), fs.readdirSync(path.join(dir, '.git'))], [dir, mode(0o700), ['.git'], []]);
  w = await h.open(); await w.prompt('d1', 'hai'); await w.status('d1', 'done'); assert.equal(h.calls[1].options.cwd, dir);
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), 'x'); await w.prompt('d1', 'ba'); await until(() => h.calls[2]?.text, 'lượt ba');
  assert.ok(h.calls[2].options.cwd !== dir && fs.existsSync(path.join(dir, 'CLAUDE.md'))); await w.shut();
  const box = tmp(), at = n => path.join(box, n);
  fs.mkdirSync(at('a')); fs.symlinkSync(at('a'), at('b')); assert.equal(fixedEmpty(at('b')), null, 'symlink');
  fs.mkdirSync(at('c')); fs.symlinkSync(at('a'), path.join(at('c'), '.git')); assert.equal(fixedEmpty(at('c')), null, '.git là symlink');
  fs.mkdirSync(path.join(at('d'), '.git'), { recursive: true }); fs.writeFileSync(path.join(at('d'), '.git', 'config'), ''); assert.equal(fixedEmpty(at('d')), null, '.git có cấu hình');
  fs.mkdirSync(at('e'), { mode: 0o755 }); assert.equal(fixedEmpty(at('e')), at('e')); assert.equal(modeOf(at('e')), mode(0o700));
  assert.deepEqual([at('a'), at('b'), at('mất'), '.', at('b') + '/../a'].map(sameFolder), [true, false, false, false, false]);
});

test('đóng tab rồi mở lại: card còn và hỏi tiếp được', async () => {
  const h = home(), w = await h.open(); await w.a.handle['acct-add']({ inst: 'claude-b' }); const s = () => w.a.of('claude-b'), id = 'claude-b-d1';
  await s().ask({ text: 'một', cfg: CFG, msg: randomUUID() }); await w.status(id, 'done'); await s().idle();
  assert.deepEqual(await w.a.handle['acct-remove']({ acct: 'claude-b' }), { ok: true }); await w.a.handle['acct-add']({ inst: 'claude-b' }); await until(() => w.card(id), 'card về');
  assert.deepEqual(await s().prompt({ card: id, text: 'hai', cfg: CFG, msg: randomUUID() }), { ok: true }); await until(() => h.calls[1]?.text, 'lượt hai'); assert.equal(h.calls[1].options.resume, h.calls[0].sid); await w.shut();
});

test('lời khi session không còn: đúng chữ, chỉ lượt dừng hoặc lỗi mới là "cancelled", kèm phần đầu câu trả lời gần nhất; trần 20 lượt và 50.000 ký tự', () => {
  const t = (text, f) => ({ text, files: 0, state: 'done', ...f });
  assert.equal(lostContext([t('a', { body: 'cũ' }), t('b\nc', { body: 'gần\nnhất' }), t('d', { state: 'stopped' })], 'mới'), `[Claude Code no longer has this part of the conversation, so you cannot see your earlier replies. These are the messages the user sent in it, oldest first. Most of them were already answered: do not redo that work, use them only as background for the new message.]

> a

> b
> c
[Your reply to it began like this:]
| gần
| nhất

> d
[This one was stopped or failed before you finished. The request is cancelled: act on it only if the new message asks for it.]

[The user's new message:]

mới`);
  const many = lostContext(Array.from({ length: 30 }, (_, i) => t('câu ' + i)), 'x'); assert.ok(!many.includes('> câu 9\n') && many.includes('> câu 10\n') && many.includes('[10 earlier messages left out.]'));
  for (const one of ['x'.repeat(300000), '\n'.repeat(300000), '😀'.repeat(100000)]) for (const n of [1, 30]) {
    const s = lostContext(Array.from({ length: n }, () => t(one, { body: one })), 'câu mới'); assert.ok(s.length < 51000 && s.endsWith('câu mới') && s.isWellFormed() && s.includes('[cut]'), String(s.length));
  }
});

test('nối session hỏng trước khi mở được gì (chuỗi lỗi khác, tiến trình thoát): cũng là `session-gone`, một lần; không khởi động được tiến trình, hay hỏng sau khi đã mở, thì session còn nguyên', async () => {
  assert.equal(lost('x').errors[0], 'No conversation found with session ID: x', 'chuỗi đã đo với Claude thật 24/12');
  let how; const h = home(async function* (c) {
    if (!c.options.resume || !how) return;
    if (how === 'result') { yield { type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['Session file is corrupted'] }; return true; }
    if (how === 'late') { yield init(c.sid); yield { type: 'result', subtype: 'success', is_error: true, result: 'API Error' }; return true; }
    throw new Error(how); });
  for (const [k, gone] of [['result', true], ['Claude Code process exited with code 1', true], ['Failed to spawn Claude Code process: ENOENT', false], ['late', false]]) {
    how = null; const w = await h.open(); await w.ask('một'); const { id } = w.out.findLast(m => m.t === 'root'); await w.status(id, 'done'); await w.s.idle(); const sid = h.calls.at(-1).sid;
    how = k; await w.prompt(id, 'hai'); await w.status(id, 'error'); assert.equal(w.patch(id).error === 'session-gone', gone, k); await w.s.idle();
    how = null; await w.prompt(id, 'ba'); await w.status(id, 'done'); assert.equal(h.calls.at(-1).options.resume, gone ? undefined : sid, k); await w.shut();
  }
});

test('nhánh nối session hỏng: lỗi chỉ là đoán thì card gốc và nhánh khác còn nguyên, chính nhánh đó mở session mới kèm bối cảnh; đúng "No conversation found" thì bỏ ở mọi card', async () => {
  let how; const h = home(async function* (c) {
    if (!c.options.resume || !how) return;
    if (how === 'result') { yield { type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['Session file is corrupted'] }; return true; }
    if (how === 'lost') { yield lost(c.options.resume); return true; }
    throw new Error(how); });
  const one = { text: 'một', files: 0, state: 'done', body: 'ok' }, two = { text: 'hai', files: 0, state: 'error' };
  for (const [k, sure] of [['result', false], ['Claude Code process exited with code 1', false], ['lost', true]]) {
    how = null; const w = await h.open(), last = () => h.calls.at(-1); await w.ask('một'); const { id } = w.out.findLast(m => m.t === 'root'); await w.status(id, 'done'); await w.s.idle();
    const { sid, uuid } = last(), turn = w.out.findLast(m => m.t === 'turn' && m.card === id).id, fork = async () => { await w.s.split({ card: id, turn, items: [] }); return w.out.findLast(m => m.t === 'child').id; };
    const b = await fork(), b2 = await fork(); assert.notEqual(b, b2);
    how = k; await w.prompt(b, 'hai'); await w.status(b, 'error'); assert.equal(w.patch(b).error, 'session-gone', k); await w.s.idle();
    assert.equal(last().options.resume, sid); how = null;
    await w.prompt(b, 'ba'); await w.status(b, 'done'); await w.s.idle(); assert.deepEqual(sent(last()), [lostContext([one, two], 'ba'), undefined, undefined, undefined], k); const own = last().sid;
    await w.prompt(b, 'bốn'); await until(() => last().text === 'bốn', 'lượt bốn'); await w.status(b, 'done'); await w.s.idle(); assert.deepEqual(sent(last()), ['bốn', own, undefined, undefined], k);
    await w.prompt(b2, 'rẽ'); await w.status(b2, 'done'); assert.deepEqual(sent(last()), sure ? [lostContext([one], 'rẽ'), undefined, undefined, undefined] : ['rẽ', sid, true, uuid], k);
    await w.prompt(id, 'tiếp'); await until(() => last().text?.endsWith('tiếp'), 'card gốc'); await w.status(id, 'done'); assert.deepEqual(sent(last()), sure ? [lostContext([one], 'tiếp'), undefined, undefined, undefined] : ['tiếp', sid, undefined, undefined], k);
    await w.shut(); assert.equal(h.doc().cards.find(c => c.id === id).turns[0].sid ?? null, sure ? null : sid, k);
  }
});

test('nhánh của nhánh hỏng không vấp lại; đóng nhánh, đóng cha, mở lại nhánh: thử nối lại một lần, hỏng nữa (đoán hay mất thật) thì câu sau và Thử lại đều kèm bối cảnh, không có câu rỗng', async () => {
  const err = text => ({ text, files: 0, state: 'error' });
  for (const k of ['đoán', 'mất']) {
    let on = false; const h = home(async function* (c) { if (on && c.options.resume) { yield k === 'mất' && on === 2 ? lost(c.options.resume) : { ...lost('x'), errors: ['Session file is corrupted'] }; return true; } });
    let w = await h.open(); const last = () => h.calls.at(-1), go = async (id, text, st) => { const n = h.calls.length; await w.prompt(id, text); await until(() => h.calls[n]?.text, text); await w.s.idle(); assert.equal(w.patch(id).status, st, text); };
    const fork = async id => { await w.s.split({ card: id, turn: w.out.findLast(m => m.t === 'turn' && m.card === id).id, items: [] }); return w.out.findLast(m => m.t === 'child').id; };
    await w.ask('một'); await w.status('d1', 'done'); await w.s.idle(); const { sid, uuid } = last(), b = await fork('d1');
    on = 1; await go(b, 'hai', 'error'); const bb = await fork(b); await go(bb, 'cháu', 'done');
    assert.deepEqual(sent(last()), [lostContext([{ text: 'một', files: 0, state: 'done', body: 'ok' }, err('hai')], 'cháu'), undefined, undefined, undefined], k);
    await w.s.close({ card: b }); await w.s.close({ card: 'd1' }); await w.s.reopen({ item: b });
    if (k === 'đoán') { on = false; await go(b, 'lành', 'done'); assert.deepEqual(sent(last()).slice(1), [sid, true, uuid], 'đoán sai thì nối lại được'); await w.shut(); continue; }
    on = 2; await go(b, 'ba', 'error'); assert.equal(last().options.resume, sid); assert.equal(w.patch(b).error, 'session-gone');
    await w.s.retry({ card: b, cfg: CFG }); await w.s.idle(); assert.deepEqual(sent(last()), [lostContext([err('hai')], 'ba'), undefined, undefined, undefined]); await w.shut();
  }
  // nhánh mở lại chưa có lượt nào, nối bằng `base`: đoán cũng vậy, và file vẫn giữ `base`
  let on = false; const h = home(async function* (c) { if (on && c.options.resume) { yield { ...lost('x'), errors: ['Session file is corrupted'] }; return true; } }), w = await h.open();
  await w.ask('một'); await w.status('d1', 'done'); await w.s.split({ card: 'd1', turn: w.out.find(m => m.t === 'turn').id, items: [{ title: 'Việc' }] }); const { sid } = h.calls[0];
  await w.s.close({ card: 'd2' }); await w.s.close({ card: 'd1' }); await w.s.reopen({ item: 'd2' });
  on = true; await w.prompt('d2', 'hai'); await w.status('d2', 'error'); await w.s.idle(); assert.equal(h.calls.at(-1).options.resume, sid);
  await w.prompt('d2', 'ba'); await w.status('d2', 'done'); await w.s.idle(); assert.equal(h.calls.at(-1).options.resume, undefined);
  assert.equal(h.calls.at(-1).text, lostContext([{ text: 'Việc: Việc\n\nhai', files: 0, state: 'error' }], 'ba')); await w.shut(); assert.equal(h.doc().cards.find(c => c.id === 'd2').base.sid, sid);
});

test('lời giao việc của card Todo: dựng lại từ chữ hiện trên card, không lấy từ file; card đã có lượt, nhánh, hay chữ quá dài thì không có, và câu trống bị từ chối', async () => {
  const h = home(); let w = await h.open(); await w.ask('một'); await w.status('d1', 'done'); const turn = w.out.find(m => m.t === 'turn').id;
  await w.s.split({ card: 'd1', turn, items: [{ ref: 'D-1', title: 'Việc A', detail: 'chi tiết' }, { title: 'Việc B' }] }); await w.s.split({ card: 'd1', turn, items: [] }); await w.shut();
  h.edit(cs => { for (const c of cs) c.seed = 'LỜI ẨN'; cs[2].title = 'x'.repeat(201); }); w = await h.open(); assert.ok(!JSON.stringify(w.out).includes('LỜI ẨN'));
  for (const id of ['d1', 'd3', 'd4']) assert.equal((await w.prompt(id, ' ')).ok, false, id);
  await w.prompt('d2', ''); await w.status('d2', 'done'); assert.equal(h.calls.at(-1).text, 'Việc: D-1 Việc A\nchi tiết');
  await w.prompt('d1', 'hai'); await w.status('d1', 'done'); assert.equal(h.calls.at(-1).text, 'hai'); await w.shut();
});

test('thư mục trong ~/.deskpocket không bao giờ là thư mục làm việc, chọn mới hay đọc từ file; đổi sang chỗ khác có thật, đổi qua lại với "Không thư mục" thì theo file', async () => {
  const h = home(), own = path.join(h.dir, '.deskpocket'), a = tmp(), b = tmp(); let w = await h.open(); for (const d of ['trong', 'empty']) fs.mkdirSync(path.join(own, d));
  for (const f of [own, path.join(own, 'empty'), path.join(own, 'trong')]) assert.equal((await w.ask('x', { folder: f })).code, 'folder-own', f);
  if (WIN) for (const f of ['\\\\?\\' + own, '\\\\.\\' + own, ...['localhost', '127.0.0.1'].map(m => own.replace(/^([A-Z]):/i, `\\\\${m}\\$1$$`))]) {
    const r = await w.ask('x', { folder: f }); assert.ok(r.code === 'folder-own' || (r.ok === false && /Không tìm thấy/.test(r.message)), f + JSON.stringify(r)); // không có quyền vào `C$` thì không tìm thấy
  }
  assert.equal(h.calls.length, 0);
  await w.ask('một', { folder: a }); await w.status('d1', 'done'); await w.ask('hai'); await w.status('d2', 'done'); await w.shut();
  for (const f of [own, path.join(own, 'empty')]) { h.edit(cs => { cs[0].cfg.folder = f; }); w = await h.open(); assert.deepEqual([w.card('d1').code, (await w.prompt('d1', 'x')).code], ['folder-own', 'folder-own']); await w.shut(); }
  const run = async id => { await w.prompt(id, 'x'); await w.status(id, 'done'); const o = h.calls.at(-1).options; return [o.cwd, o.tools.includes('Edit')]; };
  h.edit(cs => { cs[0].cfg.folder = b; }); w = await h.open(); assert.deepEqual([w.card('d1').data.cfg.folder, await run('d1')], [b, [b, true]], 'trang thấy đúng chỗ sẽ chạy'); await w.shut();
  h.edit(cs => { delete cs[0].cfg.folder; cs[1].cfg.folder = a; }); w = await h.open(); assert.deepEqual([await run('d1'), await run('d2')], [[path.join(own, 'empty'), false], [a, true]]); await w.shut();
});

test('"Không thư mục": không đọc hướng dẫn nằm ở ~/.deskpocket; card có thư mục thì cấu hình như cũ; chỗ cố định được xét lại sau khi chờ lượt', async () => {
  const h = home(async function* (c) { if (c.text !== 'treo') return; yield init(c.sid); await c.interrupted; yield cut; return true; }), own = path.join(h.dir, '.deskpocket'), work = tmp(), w = await h.open();
  const skip = o => o.settings.claudeMdExcludes.filter(p => p.startsWith(own)), want = ['CLAUDE.md', 'CLAUDE.local.md', '.claude/**'].map(f => path.join(own, f));
  for (let i = 1; i <= 3; i++) await w.ask('treo'); await until(() => h.calls.length === 3 && h.calls[2].text, 'ba lượt'); assert.deepEqual(skip(h.calls[0].options), want);
  await w.ask('chờ'); await w.ask('chờ', { folder: work }); assert.equal(h.calls.length, 3);
  fs.writeFileSync(path.join(own, 'empty', 'CLAUDE.md'), 'x'); fs.renameSync(work, work + '-x'); dirs.push(work + '-x');
  for (const id of ['d1', 'd2']) await w.s.stop({ card: id }); await w.status('d4', 'done'); await w.status('d5', 'error');
  assert.deepEqual([h.calls.length, h.calls[3].options.cwd === path.join(own, 'empty'), skip(h.calls[3].options), w.patch('d5').error], [4, false, [], 'folder-gone']);
  fs.renameSync(work + '-x', work); await w.s.retry({ card: 'd5', cfg: CFG, atts: [] }); await w.status('d5', 'done'); assert.deepEqual([h.calls[4].options.cwd, skip(h.calls[4].options)], [work, []]); await w.shut();
});

test('thư mục mất trong lúc chờ tiến trình cũ thoát: `folder-gone`, không chạy', async () => {
  const work = tmp(), h = home(async function* (c) { if (c.text !== 'treo') return; yield init(c.sid); await hang(c.options.abortController.signal); }), w = await h.open();
  await w.ask('treo', { folder: work }); await until(() => h.calls[0]?.text, 'lượt'); await new Promise(r => setTimeout(r, 5));
  await w.s.stop({ card: 'd1' }); const p = w.prompt('d1', 'tiếp'); fs.rmdirSync(work); assert.equal((await p).code, 'folder-gone'); assert.equal(h.calls.length, 1);
  fs.mkdirSync(work); await w.prompt('d1', 'tiếp'); await w.status('d1', 'done'); assert.equal(h.calls.length, 2); await w.shut();
});

test('tên session: một dòng, không ký tự điều khiển, xuống dòng Unicode hay đảo chiều; tên đọc từ file cũng vậy', async () => {
  const h = home(); let w = await h.open(); await w.ask('a\u0085b\u2028c\u202Ed\u0000e'); await w.status('d1', 'done'); assert.equal(h.calls[0].options.title, 'DeskPocket · A b c d e'); await w.shut();
  h.edit(cs => { cs[0].title = '--x\u202Ey\n\u2029z' + 'w'.repeat(500); cs[0].turns[0].sid = null; }); w = await h.open(); await w.prompt('d1', 'x'); await w.status('d1', 'done');
  const { title } = h.calls.at(-1).options; assert.ok(title.startsWith('DeskPocket · --x y zw') && title.length < 70, title); await w.shut();
});
