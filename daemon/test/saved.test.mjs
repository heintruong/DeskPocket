// Bản lưu của bàn (daemon/saved.js), chạy qua `createAccounts` thật với `query` giả và thư mục nhà tạm. Không gọi Claude thật, không đụng ~/.claude* hay ~/.deskpocket.
import { mode, modeOf, lockOut } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createAccounts } from '../accounts.js';
import { createSaved } from '../saved.js';
import { readCard, readCards, revive } from '../../src/record.js';

process.setMaxListeners(0); // mỗi thế giới giả tự dọn thư mục tạm lúc thoát
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null };
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const init = (sid = 's1') => ({ type: 'system', subtype: 'init', session_id: sid });
const said = (uuid, ...content) => ({ type: 'assistant', parent_tool_use_id: null, uuid, message: { content } });
const chars = text => ({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
const result = text => ({ type: 'result', subtype: 'success', is_error: false, result: text });
const hang = signal => new Promise((_, rej) => { const no = () => rej(new DOMException('Đã hủy', 'AbortError')); if (signal.aborted) no(); else signal.addEventListener('abort', no); });

/** `script(options, text)`: các tin của một lượt. */
function world(script, saveOpts) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-saved-'))), home = path.join(root, 'home'), out = [];
  process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(home);
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [] };
    const it = (async function* () { const { value } = await prompt[Symbol.asyncIterator]().next(); yield* script(options, value.message.content); })();
    return Object.assign(it, { interrupt: async () => {}, getContextUsage: async () => ({ percentage: 7 }) });
  };
  const a = createAccounts({ home, query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', stopMs: 20, saveOpts, emit: m => out.push(m) });
  const dir = path.join(home, '.deskpocket'), file = (id = 'claude') => path.join(dir, `desk-${id}.json`);
  const s = a.of('claude'), doc = id => { try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return null; } };
  return { a, s, out, home, query, dir, file, doc, root,
    ask: (text, f) => s.ask({ text, cfg: CFG, msg: randomUUID(), ...f }), prompt: (card, text, f) => s.prompt({ card, text, cfg: CFG, msg: randomUUID(), ...f }),
    status: (id, st) => until(() => out.findLast(m => m.t === 'update' && m.card === id && m.patch.status)?.patch.status === st, `${id} ${st}`) };
}
const card = (d, id = 'd1') => d?.cards.find(c => c.id === id);

test('một lượt đủ thứ: file ghi ngay khi xong, quyền 0600, readCard đọc lại được, chỉ có file của bàn', async () => {
  let w; w = world(async function* (o) {
    yield init(); yield chars('đang…');
    yield said('u1', { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: 'a.txt' } }, { type: 'tool_use', id: 't2', name: 'TaskCreate', input: { subject: 'Bước một' } });
    yield { type: 'user', parent_tool_use_id: null, uuid: 'u2', message: { content: [{ type: 'tool_result', tool_use_id: 't2' }] }, tool_use_result: { task: { id: 1 } } };
    await o.canUseTool('Bash', { command: 'rm a' }, { signal: o.abortController.signal });
    yield said('u3', { type: 'text', text: 'Xong rồi.' }); yield result('Xong rồi.');
  });
  await w.ask('làm việc');
  await until(() => w.out.some(m => m.t === 'ask'), 'câu hỏi'); await w.s.answer({ ask: w.out.find(m => m.t === 'ask').ask, value: true });
  const t0 = Date.now(); await until(() => card(w.doc())?.status === 'done', 'file'); assert.ok(Date.now() - t0 < 1500, 'không chờ hết 2 giây');
  assert.deepEqual([modeOf(w.file()), modeOf(w.dir), fs.readdirSync(w.dir).sort()], [mode(0o600), mode(0o700), ['accounts.json', 'desk-claude.json', 'empty']]);
  const d = w.doc(), c = readCard(card(d)), [t] = c.turns;
  assert.deepEqual([d.version, d.n, c.title, c.status, c.cfg, t.state, t.body, t.logs, t.sid, t.lastUuid], [1, 1, 'Làm việc', 'done', CFG, 'done', 'Xong rồi.', ['› Read a.txt'], 's1', 'u3']);
  assert.deepEqual([t.tasks, t.todos, t.events], [new Map([['1', { t: 'Bước một', done: false }]]), [{ t: 'Bước một', done: false }], [{ k: 'ask', kind: 'perm', tool: 'Bash', command: 'rm a', forCard: true, at: 1 }]]);
});

test('ghi trễ: yên 2 giây thì ghi, đổi liên tục thì chậm nhất 5 giây; không có gì mới thì không ghi', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const wrote = [], saved = createSaved({ key: 'desk-claude', store: { read: async () => ({ doc: null, note: null }), write: async (_, d) => { wrote.push(structuredClone(d)); } } });
  const e = { turns: [], pending: new Map(), waiting: [], from: null, seed: '', model: '', effort: '', mode: 'ask', folder: false, cwd: '/x' };
  const go = async ms => { t.mock.timers.tick(ms); for (let i = 0; i < 10; i++) await Promise.resolve(); };
  saved.take({ t: 'root', id: 'd1', data: { type: 'work', status: 'working' } }, e);
  await go(1999); assert.equal(wrote.length, 0); await go(1); assert.equal(wrote.length, 1);
  await go(9000); assert.equal(wrote.length, 1);
  for (let i = 0; i < 4; i++) { saved.take({ t: 'usage', card: 'd1', context: i }, e); await go(1500); }
  assert.deepEqual([wrote.length, wrote[1].cards[0].context], [2, 3], 'ghi ở giây thứ 5 dù vẫn đang đổi');
  saved.take({ t: 'turn', card: 'd1', id: 'a', text: 'a' }, e); saved.take({ t: 'update', card: 'd1', patch: { status: 'done', body: 'x' } }, e);
  saved.take({ t: 'usage', card: 'd1', context: 9 }, e);
  await go(0); assert.equal(wrote.length, 3, 'lượt xong: ghi ngay, tin theo sau không đẩy lùi');
  saved.close('d1'); await go(0); assert.deepEqual([wrote[3].items.map(x => x.id), wrote[4]], [['d1'], { n: 1, view: { cards: {}, notes: [] }, cards: [] }], 'đóng card: ghi ngay, kho trước rồi mới tới bàn');
  saved.take({ t: 'accounts', list: [] }); saved.take({ t: 'log', card: 'd9', line: 'x' }); await saved.flush(); assert.equal(wrote.length, 5);
});

test('mất kết nối giữa chừng: card còn trong file, chữ dở và câu chưa đọc còn đủ; câu hỏi mới sau đó đứng cạnh card cũ; id đếm tiếp', async () => {
  const w = world(async function* (o) { yield init(); yield said('u1', { type: 'text', text: 'nửa' }); yield chars('nửa câu'); await hang(o.abortController.signal); });
  await w.ask('dài'); await until(() => w.out.some(m => m.t === 'stream'), 'chữ'); await w.prompt('d1', 'câu chờ');
  w.a.disconnectAll(); await w.a.idle();
  const c = card(w.doc()); assert.deepEqual([c.status, c.turns[0].state, c.turns[0].body, c.turns[0].sid, c.turns[0].lastUuid, c.queue.map(q => q.text)], ['stopped', 'stopped', 'nửa câu', 's1', 'u1', []]);
  assert.deepEqual([c.halted, c.draft], [true, 'câu chờ'], 'câu chưa đọc không có trang nào nhận: vào nháp');
  const r = revive(readCard(c)); assert.deepEqual([r.status, r.halted, r.draft], ['stopped', true, 'câu chờ']);
  await w.ask('mới'); w.a.disconnectAll(); await w.a.idle();
  assert.deepEqual([w.doc().n, w.doc().cards.map(x => x.id)], [2, ['d1', 'd2']]);
});

test('bấm Dừng, Thử lại, rẽ nhánh, tách việc, đóng nhánh', async () => {
  let n = 0;
  const w = world(async function* (o, text) {
    yield init('s' + ++n); if (text === 'treo') { yield chars('dở'); await hang(o.abortController.signal); }
    if (text === 'hỏng') { yield { type: 'result', is_error: true, result: 'lỗi rồi' }; return; }
    yield said('u' + n, { type: 'text', text: 'ok' }); yield result('ok');
  });
  await w.ask('treo'); await until(() => w.out.some(m => m.t === 'stream'), 'chữ'); await w.s.stop({ card: 'd1' }); await w.a.idle();
  assert.deepEqual([card(w.doc()).status, card(w.doc()).turns[0].state, card(w.doc()).turns[0].logs], ['stopped', 'stopped', ['✕ Đã dừng']]);
  await w.ask('hỏng'); await w.status('d2', 'error'); await w.s.retry({ card: 'd2', cfg: { ...CFG, effort: 'high' } }); await w.status('d2', 'error'); await w.a.idle();
  assert.deepEqual([card(w.doc(), 'd2').turns.length, card(w.doc(), 'd2').error, card(w.doc(), 'd2').cfg.effort], [1, 'lỗi rồi', 'high']);
  const turn = w.out.find(m => m.t === 'turn' && m.card === 'd1').id;
  const row = (title, detail) => ({ title, detail, ref: '' });
  const took = card(w.doc()); assert.ok(took.turns[0].id === turn);
  await w.s.split({ card: 'd1', turn, items: [row('Việc A', 'chi tiết')] }); await w.s.split({ card: 'd1', turn, items: [] }); await w.a.idle();
  const kid = card(w.doc(), 'd3'); assert.deepEqual([kid.parent, kid.status, kid.title, kid.summary, kid.from, kid.cfg], ['d1', 'todo', 'Việc A', 'chi tiết', { card: 'd1', turn }, CFG]);
  assert.equal(card(w.doc(), 'd4').meta, 'Nhánh từ: Treo');
  assert.deepEqual(readCards(w.doc().cards).map(c => [c.id, c.parent]), [['d1', undefined], ['d2', undefined], ['d3', 'd1'], ['d4', 'd1']]);
  await w.s.close({ card: 'd1' }); await w.a.idle(); assert.deepEqual([w.doc().n, w.doc().cards.map(c => c.id)], [4, ['d2']]);
});

test('chip vừa siết mà chưa gửi câu nào: card tách ra giữ mức đang hiện khi tải lại trang, không lấy lại mức của lần chạy trước', async () => {
  const w = world(async function* (o, text) { yield init(); yield said('u-' + text, { type: 'text', text: 'ừ' }); yield result('ừ'); }), wide = { cfg: { ...CFG, mode: 'bypass' } }, shown = { ...CFG, effort: 'high' };
  await w.ask('một', wide); await w.status('d1', 'done'); await w.a.idle(); await w.prompt('d1', 'hai', wide); await until(() => card(w.doc())?.turns[1]?.state === 'done', 'câu hai'); await w.a.idle();
  const [one, two] = w.out.filter(m => m.t === 'turn').map(m => m.id), split = f => w.s.split({ card: 'd1', turn: two, items: [], ...f });
  assert.deepEqual(await split(), { ok: true }); assert.deepEqual(await w.s.pick({ card: 'd1', cfg: shown }), { ok: true });
  for (const f of [{}, { turn: one }, { items: [{ title: 'Việc' }] }]) assert.deepEqual(await split(f), { ok: true }); // Rẽ nhánh · `/rewind` về trước câu hai · tách một việc
  await w.s.split({ card: 'd2', turn: one, items: [] }).then(r => assert.equal(r.ok, false, 'card chưa hỏi thì không có lượt để tách'));
  w.out.length = 0; w.a.disconnectAll(); await w.a.play();
  const got = w.out.filter(m => m.t === 'restore').map(m => [m.id, m.data.cfg.mode, m.data.cfg.effort]);
  assert.deepEqual(got, [['d1', 'ask', 'high'], ['d2', 'bypass', 'low'], ['d3', 'ask', 'high'], ['d4', 'ask', 'high'], ['d5', 'ask', 'high']]);
  await w.prompt('d3', 'ba'); await w.status('d3', 'done'); await w.a.idle(); assert.deepEqual(card(w.doc(), 'd3').cfg, CFG, 'chạy rồi thì theo câu vừa gửi');
});

test('dòng danh sách đã tách nhớ card của nó; đóng card rồi tách lại thì là card mới', async () => {
  const saved = createSaved({ key: 'desk-claude', store: { read: async () => {}, write: async (_, d) => { doc = JSON.parse(JSON.stringify(d)); } } }); let doc;
  const e = f => ({ turns: [], pending: new Map(), waiting: [], from: null, seed: '', folder: false, ...f }), p = e(), kid = e({ from: { card: 'd1', turn: 'a', list: 'l', row: 1 } });
  const item = { title: 'Hai', detail: 'x', ref: 'R' }, data = { title: 'Hai', summary: 'x', ref: 'R', status: 'todo', type: 'work' };
  for (const m of [{ t: 'root', id: 'd1', data: { type: 'work' } }, { t: 'turn', card: 'd1', id: 'a', text: 'a' }, { t: 'list', card: 'd1', id: 'l', title: 'L', items: [{ title: 'Một' }, item] }]) saved.take(m, p);
  const cards = async () => { await saved.flush(); return doc.cards[0].turns[0].lists[0].items.map(i => i.card); };
  await saved.flush(); saved.take({ t: 'child', id: 'd2', parent: 'd1', data }, kid); assert.deepEqual(await cards(), [null, 'd2']);
  saved.close('d2'); saved.take({ t: 'child', id: 'd3', parent: 'd1', data }, kid); assert.deepEqual(await cards(), [null, 'd3']);
});

test('file đính kèm: chỉ lưu tên và loại', async () => {
  const w = world(async function* () { yield init(); yield said('u1', { type: 'text', text: 'ok' }); yield result('ok'); });
  const up = w.a.blobs('claude').receive('bí mật.txt'); up.write(Buffer.from('NOI-DUNG-KIN')); const { id } = up.end();
  process.env.DP_TEST_KIN = 'BIEN-MOI-TRUONG';
  await w.ask('đọc', { atts: [id] }); await w.status('d1', 'done'); await w.a.idle(); delete process.env.DP_TEST_KIN;
  const text = fs.readFileSync(w.file(), 'utf8'); for (const k of ['NOI-DUNG-KIN', Buffer.from('NOI-DUNG-KIN').toString('base64'), 'BIEN-MOI-TRUONG', id]) assert.ok(!text.includes(k), k);
  assert.deepEqual(card(w.doc()).turns[0].atts, [{ name: 'bí mật.txt', kind: 'text' }]);
});

test('mỗi tab một file; đóng tab thì file ở lại, mở lại tab thì không tự đè; accounts.json không bị đụng', async () => {
  const w = world(async function* () { yield init(); yield said('u1', { type: 'text', text: 'ok' }); yield result('ok'); });
  await w.a.handle['acct-add']({ inst: 'claude-b' }); await w.ask('một');
  await w.a.of('claude-b').ask({ text: 'hai', cfg: CFG, msg: randomUUID() }); await w.status('claude-b-d1', 'done'); await w.a.of('claude-b').idle();
  const was = fs.readFileSync(path.join(w.dir, 'accounts.json'), 'utf8');
  await w.status('d1', 'done'); await w.a.idle(); assert.equal(fs.readFileSync(path.join(w.dir, 'accounts.json'), 'utf8'), was);
  assert.deepEqual([w.doc().cards.map(c => c.id), w.doc('claude-b').cards.map(c => c.id)], [['d1'], ['claude-b-d1']]);
  assert.deepEqual(await w.a.handle['acct-remove']({ acct: 'claude-b' }), { ok: true });
  await w.a.handle['acct-add']({ inst: 'claude-b' }); await w.a.idle(); assert.equal(w.doc('claude-b').cards.length, 1);
});

test('card quá lớn thì cắt trong file; file có sẵn của bản mới hơn thì để sang bên; không ghi được thì lượt vẫn chạy, lần sau thử lại', async t => {
  const w = world(async function* (o, text) { yield init(); yield said('u1', { type: 'text', text: 'x'.repeat(3000) }); yield result(''); }, { max: 5000 });
  fs.writeFileSync(w.file(), '{"version":99}');
  await w.ask('một'); await w.status('d1', 'done'); await w.a.idle();
  assert.equal(fs.readdirSync(w.dir).filter(f => f.startsWith('desk-claude.json.moi-')).length, 1); assert.ok(!card(w.doc()).trimmed);
  const say = t.mock.method(console, 'error', () => {}); const free = lockOut(t, w.dir, 'writeFile');
  try { await w.prompt('d1', 'hai'); await until(() => w.out.filter(m => m.patch?.status === 'done').length === 2, 'lượt hai'); await w.a.idle(); } finally { free(); }
  assert.deepEqual([say.mock.callCount(), String(say.mock.calls[0].arguments[0])], [1, 'Không lưu được bàn desk-claude: EACCES']); assert.equal(card(w.doc()).turns.length, 1);
  await w.a.idle(); const c = card(w.doc()); assert.deepEqual([c.trimmed, c.turns.map(x => [x.text, !!x.body, x.sid])], [true, [['một', false, 's1'], ['hai', true, 's1']]]);
});

/** Bản lưu với kho giả, không qua `createAccounts`. `fail()` thật thì lần ghi đó hỏng. */
function bare(o = {}, fail = () => false) {
  const wrote = []; let tries = 0;
  const saved = createSaved({ key: 'desk-claude', store: { read: async () => {}, write: async (_, d) => { tries++; if (fail()) throw Object.assign(new Error('x'), { code: 'ENOSPC' }); wrote.push(JSON.parse(JSON.stringify(d))); } }, ...o });
  const e = f => ({ turns: [], pending: new Map(), waiting: [], from: null, seed: '', model: 'opus', effort: 'low', mode: 'ask', folder: false, cwd: '/x', ...f });
  const root = (id, x = e()) => { saved.take({ t: 'root', id, data: { type: 'work', title: id } }, x); saved.take({ t: 'turn', card: id, id: 'a', text: 'a' }, x); return x; };
  return { saved, wrote, e, root, tries: () => tries };
}

test('một card không gói được: chỉ thiếu card đó, báo một dòng, hết hỏng thì về lại; tin làm `apply` ném thì bỏ qua', async t => {
  const { saved, wrote, e, root } = bare(), say = t.mock.method(console, 'error', () => {}), ids = () => wrote.at(-1).cards.map(c => c.id);
  root('d1'); const bad = root('d2', e({ pending: null }));
  await saved.flush(); assert.deepEqual([ids(), say.mock.callCount()], [['d1'], 1]);
  saved.touch('d2'); await saved.flush(); assert.equal(say.mock.callCount(), 1, 'không báo lại');
  bad.pending = new Map(); saved.touch('d2'); await saved.flush(); assert.deepEqual(ids(), ['d1', 'd2']);
  assert.doesNotThrow(() => saved.take({ t: 'update', card: 'd1' }, undefined)); assert.equal(say.mock.callCount(), 2);
  saved.take({ t: 'log', card: 'd1', line: 'sau đó' }); await saved.flush(); assert.deepEqual(wrote.at(-1).cards[0].turns[0].logs, ['sau đó']);
});

test('đóng card không có trong bàn, hay không đóng gì: không ghi', async () => {
  const { saved, wrote, root } = bare();
  saved.close('d9'); saved.close(undefined); await saved.flush(); assert.equal(wrote.length, 0);
  root('d1'); await saved.flush(); saved.close('d9'); await saved.flush(); assert.equal(wrote.length, 1);
});

test('ghi lỗi thì tự ghi lại, tối đa 3 lần; ghi được thì thôi; tab đã đóng thì không ghi lại', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] }); t.mock.method(console, 'error', () => {});
  let broken = true; const go = async ms => { t.mock.timers.tick(ms); for (let i = 0; i < 20; i++) await Promise.resolve(); };
  const a = bare({}, () => broken); a.root('d1'); await go(2000); assert.equal(a.tries(), 1);
  for (let i = 0; i < 6; i++) await go(5000); assert.equal(a.tries(), 4, 'một lần đầu, ba lần lại');
  a.saved.take({ t: 'usage', card: 'd1', context: 1 }); await go(2000); await go(5000); assert.equal(a.tries(), 5, 'thay đổi mới thì thử, không mở lại chuỗi');
  broken = false; a.saved.take({ t: 'usage', card: 'd1', context: 2 }); await go(2000); await go(20000); assert.deepEqual([a.tries(), a.wrote.length], [6, 1]);
  broken = true; const b = bare({}, () => broken); b.root('d1'); await go(2000); broken = false; await go(5000); assert.equal(b.wrote.length, 1, 'tự ghi lại được');
  broken = true; const c = bare({}, () => broken); c.root('d1'); await c.saved.stop(); await go(20000); assert.equal(c.tries(), 1);
});

test('bộ nhớ có trần: thứ đã cắt lúc ghi thì bản ghi cũng bỏ, dù đĩa có hỏng; card chạy tiếp được', async t => {
  t.mock.method(console, 'error', () => {}); let broken = true;
  const { saved, wrote, root } = bare({ max: 20000 }, () => broken); root('d1');
  const doc = i => saved.take({ t: 'attach', card: 'd1', id: 'x', kind: 'md', title: 'X', content: i + 'x'.repeat(3000) });
  for (let i = 0; i < 9; i++) doc(i); await saved.flush();
  broken = false; saved.take({ t: 'log', card: 'd1', line: 'l' }); await saved.flush();
  assert.deepEqual(wrote[0].cards[0].artifacts[0].versions.map(v => v.content[0]), ['4', '5', '6', '7', '8'], 'cắt từ lần ghi hỏng');
  saved.take({ t: 'stream', card: 'd1', text: 'tiếp' }); doc('m'); await saved.flush();
  const c = wrote.at(-1).cards[0]; assert.deepEqual([c.turns[0].state, c.turns[0].body, c.turns[0].logs, c.artifacts[0].versions.length], ['running', 'tiếp', ['l'], 6]);
});

test('hai dòng trùng chữ: đúng dòng bạn bấm thành card, danh sách đã bị thay thì không nối; card con mang trong file cấu hình mà daemon phát', async () => {
  const { saved, wrote, e, root } = bare(), p = root('d1'), kid = e({ from: { card: 'd1', turn: 'a', list: 'l', row: 1 }, model: '', effort: '' }), cfg = CFG;
  saved.take({ t: 'list', card: 'd1', id: 'l', title: 'L', items: [{ title: 'Hai' }, { title: 'Hai' }, { title: 'Ba' }] }, p);
  saved.take({ t: 'child', id: 'd2', parent: 'd1', data: { type: 'work', status: 'todo', title: 'Hai' }, cfg }, kid);
  saved.take({ t: 'child', id: 'd3', parent: 'd1', data: { type: 'work', status: 'todo', title: 'Ba' }, cfg }, kid); await saved.flush();
  const [c, k] = wrote[0].cards; assert.deepEqual(c.turns[0].lists[0].items.map(i => i.card), [null, 'd2', null]);
  assert.deepEqual(k.cfg, CFG);
});

/** Đóng daemon rồi mở lại trên cùng thư mục nhà. */
const reopen = w => { const out = [], a = createAccounts({ home: w.home, query: w.query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', stopMs: 20, emit: m => out.push(m) }); return { a, out, s: a.of('claude') }; };
const restored = out => out.filter(m => m.t === 'desk' || m.t === 'restore');

test('cả vòng: tạo card → tắt → mở lại → `desk` và `restore` đúng, cha trước con; nối lại hai lần y hệt; card mới đứng sau với id mới', async () => {
  let n = 0;
  const w = world(async function* (o, text) {
    yield init('s' + ++n);
    if (text === 'treo') { yield chars('dở dang'); await hang(o.abortController.signal); }
    if (text === 'hỏi') await o.canUseTool('Bash', { command: 'rm a' }, { signal: o.abortController.signal });
    yield said('u' + n, { type: 'text', text: 'ok' }); yield result('ok');
  });
  await w.a.play(); assert.deepEqual(restored(w.out), [{ t: 'desk', acct: 'claude', view: { cards: {}, notes: [] }, note: null }], 'chưa có gì: bàn trống');
  await w.ask('hỏi'); await until(() => w.out.some(m => m.t === 'ask'), 'câu hỏi');
  assert.deepEqual(await w.s.answer({ ask: w.out.find(m => m.t === 'ask').ask, value: true, note: 'Bạn đã cho phép' }), { ok: true });
  assert.match((await w.s.answer({ ask: 'lạ', value: true, note: 'x' })).message ?? JSON.stringify(await w.s.answer({ ask: 'lạ', value: true })), /không còn/);
  await w.status('d1', 'done');
  const turn = w.out.find(m => m.t === 'turn').id;
  await w.s.split({ card: 'd1', turn, items: [] });
  await w.ask('treo'); await until(() => w.out.some(m => m.t === 'stream' && m.card === 'd3'), 'chữ'); await w.prompt('d3', 'câu chờ');
  const view = { cam: { x: 3, y: 4, k: .8 }, cards: { d1: { x: 10, y: 20, slot: 2, fresh: true }, d3: { x: 5, y: 6, draft: 'đang gõ' }, d99: { x: 1, y: 1 } }, notes: [{ x: 1, y: 2, text: 'nhớ' }] };
  assert.deepEqual(await w.s.view({ view }), { ok: true });
  w.a.disconnectAll(); await w.a.idle();

  const r = reopen(w); await r.a.play();
  const [desk, ...cards] = restored(r.out);
  assert.deepEqual([desk.t, desk.note, desk.view], ['desk', null, { ...view, cards: { d1: view.cards.d1, d2: {}, d3: { x: 5, y: 6, draft: 'câu chờ\nđang gõ' } } }], 'card không có trên bàn thì bố cục cũng bỏ; mọi card của bàn đều có tên ở đây');
  assert.deepEqual(cards.map(m => [m.acct, m.id, m.parent, m.data.status, !!m.data.halted]), [['claude', 'd1', null, 'done', false], ['claude', 'd2', 'd1', 'todo', false], ['claude', 'd3', null, 'stopped', true]]);
  assert.deepEqual([cards[0].data.turns[0].events.map(e => e.k + (e.t ?? '')), cards[2].data.turns[0].body, cards[2].data.queue, cards[2].data.draft], [['ask', 'decideBạn đã cho phép'], 'dở dang', [], undefined]);
  assert.ok(!/"(sid|lastUuid|seed|from)"/.test(JSON.stringify(cards)), 'mã session không ra trang');
  for (const m of cards) assert.ok(readCard(JSON.parse(JSON.stringify(m.data))));
  const one = JSON.stringify(restored(r.out)); r.out.length = 0; r.a.disconnectAll(); await r.a.play(); assert.equal(JSON.stringify(restored(r.out)), one, 'lần nối thứ hai: nháp không nhân đôi');

  await r.s.ask({ text: 'mới', cfg: CFG, msg: randomUUID() }); assert.equal(r.out.find(m => m.t === 'root').id, 'd4');
  await r.s.close({ card: 'd1' }); await r.a.idle();
  assert.deepEqual([w.doc().n, w.doc().cards.map(c => c.id), Object.keys(w.doc().view.cards)], [4, ['d3', 'd4'], ['d3']], 'đóng card cũ: cả nhánh mất, card khác còn');
});

test('thư mục gần đây còn sau khi khởi động lại: từ card trên bàn và trong kho, mới nhất trước, không trùng, tối đa 8; thư mục không dùng được thì không hiện', async () => {
  const w = world(async function* () { yield init(); yield said('u', { type: 'text', text: 'ok' }); yield result('ok'); }), CLAUDE = r => r.a.list()[0].folders;
  const dirs = Array.from({ length: 10 }, (_, i) => { const d = path.join(w.root, 'việc ' + i); fs.mkdirSync(d); return d; }), ask = async (s, f) => assert.deepEqual(await s.ask({ text: 'x', cfg: { ...CFG, folder: f }, msg: randomUUID() }), { ok: true });
  for (const i of [0, 1, 2, 0]) await ask(w.s, dirs[i]);
  await ask(w.s, null); await w.status('d5', 'done'); await w.a.idle();
  assert.deepEqual(w.s.folders(), [dirs[0], dirs[2], dirs[1]], 'dùng lại thì lên đầu');
  await w.s.close({ card: 'd2' }); await w.a.idle();

  let r = reopen(w); await r.a.play();
  assert.deepEqual(CLAUDE(r), [dirs[0], dirs[2], dirs[1]], 'dirs[1] chỉ còn trong kho Đã đóng');
  assert.deepEqual(r.out.findLast(m => m.t === 'accounts').list[0].folders, CLAUDE(r), 'trang nối vào trước khi đọc xong bản lưu vẫn nhận được');
  const before = JSON.stringify(w.doc().cards);
  fs.rmdirSync(dirs[1]); fs.rmdirSync(dirs[2]); fs.symlinkSync(dirs[3], dirs[2]);
  assert.deepEqual(CLAUDE(r), [dirs[0]], 'không còn, thành symlink');
  assert.equal((await r.s.ask({ text: 'x', cfg: { ...CFG, folder: dirs[1] }, msg: randomUUID() })).ok, false, 'chọn vẫn bị xét');
  await r.a.idle(); assert.equal(JSON.stringify(w.doc().cards), before, 'liệt kê không đổi file');

  const own = path.join(w.dir, 'trong'), d = w.doc(), c = d.cards.find(c => c.cfg.folder); fs.mkdirSync(own);
  d.cards.push(...[...dirs.slice(3), own, w.dir, 'tương/đối', '/'].map((folder, i) => ({ ...c, id: 'd' + (20 + i), cfg: { ...c.cfg, folder } })));
  fs.writeFileSync(w.file(), JSON.stringify(d));
  r = reopen(w); await r.a.play();
  assert.deepEqual(CLAUDE(r), [...dirs.slice(3).reverse(), dirs[0]], 'trong ~/.deskpocket, đường dẫn tương đối, cả ổ đĩa: không hiện');
  const more = path.join(w.root, 'mới'); fs.mkdirSync(more); await ask(r.s, more); await r.a.idle();
  assert.deepEqual(CLAUDE(r), [more, ...dirs.slice(3).reverse()], 'tối đa 8');
});

test('file hỏng, file của bản mới hơn: bàn trống kèm mã, file cũ còn nguyên; không đọc được: không bao giờ ghi đè', async t => {
  t.mock.method(console, 'error', () => {});
  for (const [text, note, tail] of [['{hỏng', 'corrupt', '.hong-'], ['{"version":99,"cards":[]}', 'newer', '.moi-']]) {
    const w = world(async function* () { yield init(); yield result('ok'); }); await w.a.idle();
    fs.mkdirSync(w.dir, { recursive: true }); fs.writeFileSync(w.file(), text);
    const r = reopen(w); await r.a.play();
    assert.deepEqual(restored(r.out).map(m => [m.t, m.note]), [['desk', note]]);
    const old = fs.readdirSync(w.dir).filter(f => f.startsWith('desk-claude.json' + tail)); assert.equal(fs.readFileSync(path.join(w.dir, old[0]), 'utf8'), text);
  }
  const wrote = [], e = { turns: [], pending: new Map(), waiting: [], from: null, seed: '' };
  const s = createSaved({ key: 'desk-claude', store: { read: async () => { throw Object.assign(new Error('x'), { code: 'EACCES' }); }, write: async (_, d) => { wrote.push(d); } } });
  await s.ready; assert.equal(s.play()[0].note, 'unread');
  s.take({ t: 'root', id: 'd1', data: { type: 'work' } }, e); await s.flush(); await s.stop(); assert.deepEqual([wrote.length, s.play()[0].note], [0, 'unread']);
});

test('card hỏng trong file: chỉ bỏ card đó, vẫn giữ nó trong file; id của tab khác không lọt vào; id mới đếm tiếp', async t => {
  t.mock.method(console, 'error', () => {}); const wrote = [];
  const ok = { id: 'd5', type: 'work', status: 'done', turns: [] }, bad = { id: 'd3', type: 'work' }, other = { ...ok, id: 'claude-b-d9' };
  const s = createSaved({ key: 'desk-claude', store: { read: async () => ({ doc: { version: 1, n: 2, cards: [bad, ok, other], view: 'lạ' }, note: null }), write: async (_, d) => { wrote.push(JSON.parse(JSON.stringify(d))); } } });
  await s.ready; assert.deepEqual([s.top(), s.play().map(m => m.id ?? m.t)], [5, ['desk', 'd5', 'closed']]);
  assert.equal(s.look({ cards: { d5: { x: 1 } }, notes: [] }), null); await s.flush();
  assert.deepEqual([wrote[0].cards, wrote[0].view.cards], [[{ ...ok, queue: [] }, other, bad], { d5: { x: 1 } }]);
});

/** Bản lưu đọc từ `doc` có sẵn; `wrote`: các lần ghi. */
function from(doc) {
  const wrote = [], s = createSaved({ key: 'desk-claude', store: { read: async () => ({ doc: { version: 1, ...doc }, note: null }), write: async (_, d) => { wrote.push(JSON.parse(JSON.stringify(d))); } } });
  return { s, wrote };
}
const DONE = { type: 'work', status: 'done', turns: [] };

test('id và `n` trong file bị sửa tay: quá lớn thì bỏ qua; card không đọc được vẫn giữ chỗ id của nó; hai card trùng id thì giữ cả hai trong file', async t => {
  t.mock.method(console, 'error', () => {});
  const huge = { ...DONE, id: 'd' + '9'.repeat(23) };
  for (const n of [Number.MAX_SAFE_INTEGER, 1e23, -1, 2.5, '7', null]) { const { s } = from({ n, cards: [huge, { ...DONE, id: 'd4' }] }); await s.ready; assert.deepEqual([s.top(), s.play().length], [4, 3], String(n)); }
  const bad = { id: 'd9', type: 'work' }, twin = { ...DONE, id: 'd4', title: 'bản hai' };
  const { s, wrote } = from({ n: 1, cards: [{ ...DONE, id: 'd4', title: 'bản một' }, bad, twin, huge, null] }); await s.ready;
  assert.deepEqual([s.top(), s.play()[1].data.title], [9, 'bản một']);
  s.look({ cards: {}, notes: [] }); await s.flush();
  assert.deepEqual(wrote[0].cards.slice(1).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1), [bad, twin, huge, null].sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
});

test('bố cục trong file: chỉ giữ chỗ của card có trên bàn, bỏ khóa lạ, quá trần thì bỏ cả bố cục', async () => {
  const cards = [{ ...DONE, id: 'd4' }], view = JSON.parse('{"cards":{"d4":{"x":1},"d99":{"x":2},"__proto__":{"x":3},"constructor":{"x":4}},"notes":[]}');
  const a = from({ cards, view }); await a.s.ready; assert.deepEqual(Object.keys(a.s.play()[0].view.cards), ['d4']);
  const b = from({ cards, view: { cards: { d4: { x: 1 } }, notes: [{ x: 0, y: 0, text: 'x'.repeat(256 * 1024) }] } }); await b.s.ready; assert.deepEqual(b.s.play()[0].view, { cards: { d4: {} }, notes: [] });
});

test('khung (`groups`) đi trọn vòng trang → file → trang, kể cả id của việc đã đóng; `closed` tới sau mọi `restore`', async () => {
  const groups = [{ id: 'g1', name: 'Lỗi tuần này', cards: ['d4', 'd77'] }], file = { cards: [{ ...DONE, id: 'd4' }, { ...DONE, id: 'd5' }] };
  const a = from(file); await a.s.ready; assert.equal(a.s.look({ cards: { d4: { x: 1 } }, notes: [], groups }), null); await a.s.flush();
  const b = from(a.wrote.at(-1)); await b.s.ready;
  for (const s of [a.s, b.s, b.s]) { const l = s.play(); assert.deepEqual([l[0].view.groups, l.map(m => m.t)], [groups, ['desk', 'restore', 'restore', 'closed']]); }
});

test('file quá nhiều card: coi như không đọc được, không bao giờ ghi đè; mã báo ở mọi lần nối', async t => {
  t.mock.method(console, 'error', () => {});
  const { s, wrote } = from({ cards: Array.from({ length: 5001 }, (_, i) => ({ ...DONE, id: 'd' + (i + 1) })) }); await s.ready;
  assert.deepEqual([s.play().length, s.play()[0].note], [2, 'unread']); s.look({ cards: {}, notes: [] }); await s.flush(); assert.equal(wrote.length, 0);
});

test('câu chưa đọc ở lại trong bản lưu tới khi trang báo bố cục có card đó', async () => {
  const { s } = from({ cards: [{ ...DONE, id: 'd4', queue: [{ id: 'q', text: 'chờ', atts: [] }] }] }); await s.ready;
  const draft = () => s.play()[0].view.cards.d4?.draft;
  assert.deepEqual([draft(), draft()], ['chờ', 'chờ']); assert.equal(s.look({ cards: 'x' }), 'view-bad'); assert.equal(draft(), 'chờ');
  s.look({ cards: { d4: { x: 1, draft: 'chờ thêm' } }, notes: [] }); assert.equal(draft(), 'chờ thêm');
});

test('`view`: quá 256 KB hoặc sai hình dạng thì từ chối và giữ bản cũ; card không nhắc tới thì giữ chỗ', async () => {
  const { saved, root } = bare(), view = () => saved.play()[0].view; root('d1'); root('d2');
  assert.equal(saved.look({ cards: { d1: { x: 1, y: 1 }, d2: { x: 2, y: 2 } }, notes: [] }), null);
  const was = JSON.stringify(view());
  assert.equal(saved.look({ cards: {}, notes: [{ x: 0, y: 0, text: 'x'.repeat(256 * 1024) }] }), 'view-too-big');
  for (const v of [null, 'x', [], { cards: { d1: { x: '1' } }, notes: [] }]) assert.equal(saved.look(v), 'view-bad');
  assert.equal(JSON.stringify(view()), was);
  saved.look({ cards: { d1: { x: 9 } }, notes: [] }); assert.deepEqual(view().cards, { d1: { x: 9 }, d2: { x: 2, y: 2 } });
  // từng phần: phần không gửi thì giữ nguyên, kể cả khung; mảng rỗng mới là bỏ hết
  const groups = [{ id: 'g', name: 'Khung', cards: ['d1'] }], notes = [{ x: 1, y: 1, text: 'n' }], cam = { x: 1, y: 2, k: 1 };
  for (const part of [{ groups }, { notes }, { cam }, { cards: { d2: { x: 5 } } }, {}]) assert.equal(saved.look(part), null);
  assert.deepEqual(view(), { cards: { d1: { x: 9 }, d2: { x: 5 } }, notes, cam, groups }); saved.look({ groups: [] }); assert.deepEqual(view().groups, []);
  // từng phần đều vừa mà cả bàn quá cỡ thì từ chối: ghi ra là lần sau không đọc lại được
  const half = 'x'.repeat(150 * 1024); assert.equal(saved.look({ notes: [{ x: 0, y: 0, text: half }] }), null); assert.equal(saved.look({ cards: { d1: { x: 9, draft: half } } }), 'view-too-big'); assert.deepEqual(view().cards.d1, { x: 9 });
});

test('mỗi tab phát bàn của mình; đóng tab rồi mở lại thì card về ngay; trang rời đi khi đang đọc thì không hỏng', async () => {
  const w = world(async function* () { yield init(); yield said('u1', { type: 'text', text: 'ok' }); yield result('ok'); });
  await w.a.handle['acct-add']({ inst: 'claude-b' }); await w.a.of('claude-b').ask({ text: 'hai', cfg: CFG, msg: randomUUID() }); await w.status('claude-b-d1', 'done');
  await w.a.handle['acct-remove']({ acct: 'claude-b' }); w.out.length = 0;
  await w.a.handle['acct-add']({ inst: 'claude-b' }); await until(() => w.out.some(m => m.t === 'restore'), 'bàn của tab');
  assert.deepEqual(restored(w.out).map(m => [m.t, m.acct, m.id]), [['desk', 'claude-b', undefined], ['restore', 'claude-b', 'claude-b-d1']]);
  const list = w.out.findIndex(m => m.t === 'accounts'); assert.ok(list >= 0 && list < w.out.findIndex(m => m.t === 'desk'), 'trang biết tab trước khi nhận bàn');
});
