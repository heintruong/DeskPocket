// Đưa phiên ở terminal lên bàn: hai bảng trong docs/plans/2026-12-29-phien-terminal-len-ban.md. Phần cuối chạy Claude Code thật đi kèm SDK với API giả.
// Thư mục nhà tạm: không đụng ~/.claude* hay ~/.deskpocket, không gọi Claude thật.
import { commit, git } from './fixtures/repos.mjs';
import { WIN, envOf } from '../../scripts/fake-home.mjs';
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { query as real } from '../node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs';
import { createAccounts } from '../accounts.js';
import { cardOf, createTerminal } from '../terminal.js';
import { readCard, sizeOf } from '../../src/record.js';
import { api } from './fixtures/fake-api.mjs';

process.setMaxListeners(0);
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })));
const tmp = () => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-term-'))); dirs.push(d); return d; };
const quiet = t => t.mock.method(console, 'error', () => {});
const until = async (f, what, ms = 5000) => { const end = Date.now() + ms; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 5)); } };

/* ===== cardOf ===== */
const SID = randomUUID(), CWD = path.resolve(os.tmpdir(), 'dp-repo'), CFG = { model: 'opus', effort: 'low' };
let k = 0;
const msg = (type, content, more = {}) => ({ type, uuid: 'u' + ++k, session_id: SID, parent_tool_use_id: null, parent_agent_id: null, message: { role: type, content }, ...more });
const ask = (text, more) => msg('user', text, more);
const reply = (text, stop = 'end_turn', more) => { const m = msg('assistant', [{ type: 'text', text }], more); m.message.stop_reason = stop; return m; };
const use = (name, input) => { const m = msg('assistant', [{ type: 'tool_use', id: 'toolu_1', name, input }]); m.message.stop_reason = 'tool_use'; return m; };
const gave = content => msg('user', [{ type: 'tool_result', tool_use_id: 'toolu_1', content }]);
const make = (messages, status = 'off', info = {}, cfg = {}) => {
  const c = cardOf({ info: { sessionId: SID, cwd: CWD, firstPrompt: 'câu đầu', ...info }, messages, status, cfg: { ...CFG, ...cfg } });
  if (c) assert.ok(readCard({ ...c, id: 'd1' }), 'bản ghi phải đọc lại được như card trong file');
  return c;
};
const brief = c => c && c.turns.map(t => [t.text, t.body, t.state]);

test('1: hai câu, hai câu trả lời: hai lượt, mỗi lượt một điểm nối, luôn tách', () => {
  const a = reply('A'), b = reply('B'), c = make([ask('một'), a, ask('hai'), b]);
  assert.deepEqual(brief(c), [['một', 'A', 'done'], ['hai', 'B', 'done']]);
  assert.deepEqual(c.turns.map(t => [t.sid, t.lastUuid, t.cut]), [[SID, a.uuid, true], [SID, b.uuid, true]]);
  assert.deepEqual([c.status, c.origin.from, c.title, c.cfg, c.trimmed], ['done', 'terminal', 'Câu đầu', { ...CFG, mode: 'ask', folder: CWD }, undefined]);
});
test('2: các bước thành dòng rút gọn, nội dung file không vào bản ghi', () => {
  const c = make([ask('đọc'), use('Read', { file_path: path.join(CWD, 'a.txt') }), gave('NOI-DUNG-FILE'), reply('xong')]);
  assert.deepEqual([brief(c), c.turns[0].logs], [[['đọc', 'xong', 'done']], ['› Read a.txt']]);
  assert.ok(!JSON.stringify(c).includes('NOI-DUNG-FILE'));
});
const half = () => [ask('một'), reply('A'), ask('hai'), use('Read', { file_path: 'a' }), gave('x')];
for (const s of ['busy', 'waiting']) test(`3, 4: terminal đang ${s}: bỏ câu làm dở, nối từ câu xong gần nhất`, () => {
  const m = half(), c = make(m, s);
  assert.deepEqual([brief(c), c.turns[0].lastUuid, c.origin.from], [[['một', 'A', 'done']], m[1].uuid, 'terminal-busy']);
});
test('terminal ghi là đang bận mà câu cuối đã xong: giữ đủ', () => { const c = make([ask('một'), reply('A')], 'busy'); assert.deepEqual([brief(c), c.origin.from], [[['một', 'A', 'done']], 'terminal-open']); });
test('5: terminal rảnh: giữ mọi lượt, kể cả câu đã dừng giữa chừng', () => {
  const m = [...half(), ask([{ type: 'text', text: '[Request interrupted by user]' }])], c = make(m, 'idle');
  assert.deepEqual([c.turns.length, c.turns[1].state, c.turns[1].lastUuid, c.status, c.origin.from], [2, 'stopped', m[4].uuid, 'stopped', 'terminal-open']);
});
test('6: đã đóng, câu cuối chưa có trả lời', () => { const c = make([ask('một'), reply('A'), ask('hai')]); assert.deepEqual([c.turns[1].state, c.turns[1].lastUuid, c.turns[1].sid, c.status], ['stopped', undefined, undefined, 'stopped']); });
test('7: không biết trạng thái: coi như đang bận', () => { const c = make(half(), null); assert.deepEqual([c.turns.length, c.origin.from], [1, 'terminal-busy']); assert.equal(make([ask('một'), reply('A')], null).origin.from, 'terminal'); });
test('8: chỉ có một câu và đang làm dở, hay phiên trống', () => { assert.equal(make([ask('một')], 'busy'), null); assert.equal(make([]), null); });
test('9: phiên đã compact: bản tóm tắt không thành lượt', () => {
  const c = make([ask('This session is being continued…', { isCompactSummary: true, is_meta: true }), reply('cũ'), ask('sau'), reply('B')]);
  assert.deepEqual([brief(c), c.trimmed], [[['sau', 'B', 'done']], true]);
});
test('10: lệnh / và kết quả của nó không thành lượt; lệnh mà Claude trả lời thì có', () => {
  const cmd = (n, a = '') => ask(`<command-name>${n}</command-name>\n <command-message>x</command-message>\n <command-args>${a}</command-args>`), out = ask('<local-command-stdout>ok</local-command-stdout>');
  assert.deepEqual(brief(make([ask('một'), reply('A'), cmd('/cost'), out, cmd('/review', 'src'), reply('R')])), [['một', 'A', 'done'], ['/review src', 'R', 'done']]);
});
test('11: lệnh ! mà Claude trả lời', () => assert.deepEqual(brief(make([ask('<bash-input>echo chao</bash-input>'), ask('<bash-stdout>chao</bash-stdout><bash-stderr></bash-stderr>'), reply('ok')])), [['! echo chao', 'ok', 'done']]));
test('12: tin của subagent thì bỏ', () => assert.deepEqual(brief(make([ask('một'), ask('việc phụ', { parent_tool_use_id: 't' }), reply('phụ', 'end_turn', { parent_tool_use_id: 't' }), reply('A')])), [['một', 'A', 'done']]));
test('13: câu kèm ảnh', () => { const c = make([ask([{ type: 'image', source: {} }, { type: 'image', source: {} }, { type: 'text', text: 'xem' }]), reply('A')]); assert.deepEqual([c.turns[0].text, c.turns[0].atts.map(a => a.kind)], ['xem', ['image', 'image']]); });
test('14: 80 lượt: 50 lượt cuối', () => { const c = make(Array.from({ length: 80 }, (_, i) => [ask('c' + i), reply('t' + i)]).flat()); assert.deepEqual([c.turns.length, c.turns[0].text, c.turns.at(-1).body, c.trimmed], [50, 'c30', 't79', true]); });
test('15: quá 2 MB thì cắt lịch sử cũ, câu trả lời cuối ở lại', () => { const c = make(Array.from({ length: 30 }, (_, i) => [ask('c' + i), reply('y'.repeat(200000) + i)]).flat()); assert.ok(sizeOf(c) <= 2 * 1024 * 1024); assert.ok(c.trimmed && c.turns.at(-1).body.endsWith('29')); });
test('16: chế độ quyền luôn là hỏi từng lần', () => assert.equal(make([ask('một', { permissionMode: 'bypassPermissions' }), reply('A')], 'off', {}, { mode: 'bypass' }).cfg.mode, 'ask'));
test('17: tin sai hình dạng thì bỏ, không ném', () => assert.deepEqual(brief(make([null, {}, { type: 'user', message: null }, { type: 'user', message: {} }, ask([null, 3, { type: 'text' }]), ask('một'), { type: 'assistant', message: { content: 5 } }, reply('A')])), [['một', 'A', 'done']]));
test('17: khối lạ trong câu trả lời hay cạnh kết quả công cụ cũng chỉ bỏ tin đó', () => {
  for (const bad of [msg('assistant', 'chữ'), msg('assistant', [null]), msg('assistant', [{ type: 'tool_use' }]), msg('user', [null, { type: 'tool_result', tool_use_id: 'x' }])]) assert.deepEqual(brief(make([ask('một'), bad, reply('A')])), [['một', 'A', 'done']]);
});
test('báo việc nền đã xong không phải câu của người dùng; Claude trả lời nó thì vào câu trước', () => {
  const xml = '<task-notification>\n<task-id>b1</task-id></task-notification>', want = [['một', 'A\n\nB', 'done'], ['hai', 'C', 'done']];
  for (const more of [{ origin: { kind: 'task-notification' } }, {}]) assert.deepEqual(brief(make([ask('một', { origin: { kind: 'human' } }), reply('A'), ask(xml, more), reply('B'), ask('hai'), reply('C')])), want);
});
test('terminal bị đóng giữa lúc làm: lượt cuối là đã dừng, vẫn nối được; lời lỗi của công cụ không vào bản ghi', () => {
  const m = [ask('một'), reply('để xem', null), use('Bash', { command: 'x' }), msg('user', [{ type: 'tool_result', tool_use_id: 'toolu_1', is_error: true, content: '401 token=BI-MAT' }])];
  for (const l of [m, m.slice(0, 3)]) { const c = make(l); assert.deepEqual([c.status, c.turns[0].body, c.turns[0].lastUuid, c.turns[0].logs], ['stopped', 'để xem', l.at(-1).uuid, ['› Bash x']]); assert.ok(!JSON.stringify(c).includes('BI-MAT')); }
  assert.equal(make([ask('một'), reply('A', null)]).status, 'done', 'bản Claude Code cũ không ghi stop_reason');
});
const joinedIn = () => [ask('một'), reply('A'), ask('hai'), use('Bash', { command: 'x' }), gave('x'), ask('ba', { isQueuedCommand: true }), use('Bash', { command: 'y' })];
test('23: gõ thêm câu khi Claude đang làm, terminal đang bận: cả việc đó không theo sang', () => {
  const m = joinedIn(); for (const s of ['busy', 'waiting', null]) { const c = make(m, s); assert.deepEqual([brief(c), c.turns[0].lastUuid, c.status, c.origin.from], [[['một', 'A', 'done']], m[1].uuid, 'done', 'terminal-busy']); }
  assert.deepEqual(brief(make([...m, gave('y'), ask('bốn', { isQueuedCommand: true }), ask('năm', { isQueuedCommand: true })], 'busy')), [['một', 'A', 'done']], 'gõ thêm nhiều câu');
  assert.equal(make(m.slice(2), 'busy'), null, 'không còn gì để hiện');
});
test('23: câu trước đã dừng hẳn, hay đã trả lời xong, thì ở lại dù câu sau còn dở', () => {
  const stop = ask('[Request interrupted by user]'), m = joinedIn();
  assert.deepEqual(brief(make([...m.slice(0, 5), stop, ...m.slice(5)], 'busy')).at(-1), ['hai', '', 'stopped']);
  assert.deepEqual(brief(make([...m.slice(0, 5), stop, ask('ba'), use('Bash', { command: 'y' })], 'busy')).at(-1), ['hai', '', 'stopped']);
  assert.deepEqual(brief(make([...m.slice(0, 5), reply('B'), ...m.slice(5)], 'busy')).at(-1), ['hai', 'B', 'done']);
});
test('24: gõ thêm câu khi Claude đang làm, rồi xong: câu trước không phải đã dừng', () => {
  const m = [...joinedIn(), gave('y'), reply('C')]; for (const s of ['idle', 'off']) assert.deepEqual([brief(make(m, s)), make(m, s).status], [[['một', 'A', 'done'], ['hai', '', 'done'], ['ba', 'C', 'done']], 'done']);
  assert.deepEqual(brief(make([ask('một'), ask('hai', { isQueuedCommand: true }), reply('B')])), [['một', null, 'done'], ['hai', 'B', 'done']], 'câu trước chưa có gì');
  assert.deepEqual(brief(make(joinedIn())), [['một', 'A', 'done'], ['hai', '', 'done'], ['ba', '', 'stopped']], 'terminal bị đóng giữa lúc làm');
});
test('25: ảnh công cụ trả về: không ghi chú gì về ảnh', () => {
  const png = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } }, c = make([ask('chụp'), use('mcp__web__shot', {}), gave([png]), reply('xong')]);
  assert.deepEqual([brief(c), c.turns[0].shots ?? [], c.turns[0].logs.length], [[['chụp', 'xong', 'done']], [], 1]); assert.ok(!JSON.stringify(c).includes('shot-bad'));
});
test('terminal đang bận với một /lệnh chưa có trả lời: ghi chú nói có việc chưa xong, không mất lượt nào', () => {
  const m = [ask('một'), reply('A'), ask('<command-name>/review</command-name>')]; assert.deepEqual([make(m, 'busy').origin.from, brief(make(m, 'busy')), make(m, 'idle').origin.from], ['terminal-busy', [['một', 'A', 'done']], 'terminal-open']);
});
test('18: tên lấy từ tên phiên, rồi câu đầu', () => { const m = [ask('câu hỏi'), reply('A')]; assert.deepEqual([make(m, 'off', { customTitle: 'tên riêng' }).title, make(m, 'off', { firstPrompt: undefined }).title], ['Tên riêng', 'Câu hỏi']); });
test('lời báo lỗi của Claude Code không phải câu trả lời; nhắc của hệ thống không hiện', () => {
  const e = reply('API Error'); e.message.model = '<synthetic>';
  const c = make([ask('một<system-reminder>ẩn</system-reminder>'), e]); assert.deepEqual([brief(c), c.turns[0].lastUuid], [[['một', null, 'stopped']], undefined]);
});

/* ===== term-list, term-open, qua `createAccounts` thật ===== */
const BIN = path.join(fileURLToPath(new URL('../node_modules/@anthropic-ai', import.meta.url)), `claude-agent-sdk-${process.platform}-${process.arch}`, WIN ? 'claude.exe' : 'claude');
const KEY = 'sk-ant-fake';
/** Một phiên viết tay vào `projects/` của instance `inst`, như Claude Code ghi. */
function session(home, work, { inst = 'claude', texts = ['một', 'hai'], entry = 'cli' } = {}) {
  const id = randomUUID(), dir = path.join(home, '.' + inst, 'projects', work.replace(/[^a-zA-Z0-9]/g, '-')); let up = null;
  const rows = texts.flatMap(t => [['user', t], ['assistant', [{ type: 'text', text: 'TL ' + t }]]]).map(([type, content]) => { const uuid = randomUUID(), r = { parentUuid: up, isSidechain: false, type, uuid, sessionId: id, cwd: work, entrypoint: entry, userType: 'external', version: '2.1.355', timestamp: new Date().toISOString(), message: { role: type, content, ...(type === 'assistant' ? { id: 'm' + uuid, type: 'message', model: 'claude-haiku-5-5', stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } : {}) } }; up = uuid; return r; });
  fs.mkdirSync(dir, { recursive: true }); const file = path.join(dir, id + '.jsonl'); fs.writeFileSync(file, rows.map(r => JSON.stringify(r) + '\n').join(''));
  return { id, file };
}
const desks = []; afterEach(() => { for (const a of desks.splice(0)) a.disconnectAll(); }); // một ca hỏng giữa chừng không để lại Claude Code đang chạy: nó giữ cả bài, không thoát được
/** `claude agents --json` giả: `on` là các phiên đang mở, null thì lỗi; tiến trình đọc thì chạy thật. */
const fakeRun = (on = []) => (file, args, o, cb) => file === process.execPath ? execFile(file, args, o, cb) : on ? cb(null, JSON.stringify(on)) : cb(new Error('không chạy được'));
const probe = { accountInfo: async () => ({}), supportedModels: async () => [{ value: 'opus', displayName: 'Opus' }, { value: 'haiku', displayName: 'Haiku' }] };
async function desk({ home = tmp(), on, run = fakeRun(on), termOpts, query = () => probe } = {}) {
  const work = path.join(home, 'repo'), out = []; fs.mkdirSync(work, { recursive: true });
  const a = createAccounts({ home, query, spawn() { throw new Error('không được chạy'); }, claude: BIN, emit: m => out.push(m), termOpts: { run, ...termOpts } }); desks.push(a);
  await a.play(); await a.refresh(0);
  const of = (id = 'claude') => a.of(id);
  return { a, home, work, out, list: id => of(id)['term-list']({}), open: (session, cfg = {}, id, by) => of(id)['term-open']({ session, by, cfg: { model: 'haiku', effort: 'low', mode: 'ask', folder: null, ...cfg } }),
    cards: () => out.filter(m => m.t === 'restore'), ask: (card, text) => of().prompt({ card, text, cfg: { model: 'haiku', effort: 'low', mode: 'ask', folder: work }, msg: randomUUID() }), shut: async () => { a.disconnectAll(); await a.idle(); } };
}

test('danh sách: mỗi tab phiên của mình, không có phiên của card; trạng thái lấy từ Claude Code', async () => {
  const w = await desk(); assert.deepEqual(await w.list(), { ok: true, list: [] }, '3: chưa có phiên nào');
  const s = session(w.home, w.work), x = session(w.home, w.work, { inst: 'claude-x', texts: ['của x'] }); session(w.home, w.work, { entry: 'sdk-ts' });
  assert.equal((await w.a.handle['acct-add']({ inst: 'claude-x' })).ok, true);
  const [l, m] = await Promise.all([w.list(), w.list('claude-x')]);
  assert.deepEqual(l.list.map(({ at, ...r }) => r), [{ id: s.id, name: 'một', folder: w.work, status: null }]); assert.ok(Math.abs(l.list[0].at - Date.now()) < 60000);
  assert.deepEqual(m.list.map(r => [r.id, r.name]), [[x.id, 'của x']]);
  assert.deepEqual(await w.open(x.id), { ok: false, message: 'term-gone', code: 'term-gone' }, '7: phiên của tab khác');
  assert.equal((await w.open(x.id, {}, 'claude-x')).id, 'claude-x-d1');
  const v = await desk({ home: w.home, on: [{ sessionId: s.id, status: 'waiting' }, { sessionId: 'lạ' }] }); assert.equal((await v.list()).list.find(r => r.id === s.id).status, 'waiting');
  const u = await desk({ home: w.home, on: null }); assert.equal((await u.list()).list.find(r => r.id === s.id).status, null, '4: không hỏi được trạng thái');
  await Promise.all([w, v, u].map(d => d.shut()));
});

test('danh sách: phiên có thư mục không mở được thì ẩn, 50 phiên là 50 phiên còn hiện', async () => {
  const w = await desk(), own = path.join(w.home, '.deskpocket', 'x'), link = path.join(w.home, 'noi'); fs.mkdirSync(own); fs.symlinkSync(w.work, link, 'junction');
  const add = (dir, age, n = 1) => Array.from({ length: n }, (_, i) => { const s = session(w.home, dir, { texts: ['x'] }), at = Date.now() / 1000 - age - i; fs.utimesSync(s.file, at, at); return s.id; });
  for (const [i, dir] of [path.join(w.home, 'mat'), own, link, WIN ? '/khong/co' : 'C:\\khong\\co', path.parse(w.home).root].entries()) add(dir, i, 12); // cái cuối chứa cả chỗ tạm của DeskPocket
  const ids = add(WIN ? w.work.toLowerCase() : w.work, 1000, 55), { list } = await w.list();
  assert.deepEqual(list.map(r => r.id), ids.slice(0, 50)); assert.ok(list.every(r => r.folder === w.work), 'đường dẫn thật, kể cả khi gõ khác chữ hoa thường');
  assert.equal((await w.open(ids[0])).ok, true); assert.equal(w.cards()[0].code, undefined, 'phiên hiện ra thì mở và hỏi tiếp được'); await w.shut();
});

test('đưa lên: card đủ lịch sử, hai lần là hai card; quyền về hỏi từng lần; còn đó sau khi mở lại app', async () => {
  const w = await desk(), s = session(w.home, w.work), was = fs.readFileSync(s.file, 'utf8');
  assert.deepEqual(await w.open(s.id, { mode: 'bypass' }), { ok: true, id: 'd1' }); assert.deepEqual(await w.open(s.id, {}, undefined, 'trang-a'), { ok: true, id: 'd2' });
  assert.deepEqual(w.cards().map(m => m.by), [undefined, 'trang-a'], 'mọi trang nhận card; chỉ trang đã yêu cầu trượt tới nó');
  const [c] = w.cards(); assert.deepEqual([c.id, c.parent, c.code, c.data.turns.map(t => [t.text, t.body]), c.data.cfg.mode, c.data.lowered, c.data.origin.from, c.data.origin.turn === c.data.turns[1].id], ['d1', null, undefined, [['một', 'TL một'], ['hai', 'TL hai']], 'ask', undefined, 'terminal', true]);
  assert.ok(!JSON.stringify(c).includes(s.id), 'mã phiên không tới trang'); await w.shut();
  const v = await desk({ home: w.home }); assert.deepEqual(v.cards().map(m => [m.id, m.data.origin.from]), [['d1', 'terminal'], ['d2', 'terminal']]); assert.equal((await v.open(s.id)).id, 'd3'); await v.shut();
  assert.equal(fs.readFileSync(s.file, 'utf8'), was, 'phiên gốc không đổi');
});

test('31c (bản riêng): phiên mở ngay trong một bản riêng có card trên bàn thì card cũng là của bản riêng đó', async t => {
  quiet(t); const w = await desk(); git(w.work, 'init', '-q', '-b', 'main'); commit(w.work);
  assert.deepEqual(await w.a.of('claude').ask({ text: 'việc', cfg: { model: 'haiku', effort: 'low', mode: 'ask', folder: w.work, apart: true }, msg: randomUUID() }), { ok: true });
  const { cfg: { folder }, data: { apart } } = w.out.find(m => m.t === 'root'), s = session(w.home, folder);
  assert.equal((await w.open(s.id)).ok, true); const [c] = w.cards();
  assert.deepEqual([c.code, c.data.cfg.folder, c.data.apart, w.a.of('claude').folders()], [undefined, folder, apart, [w.work]]); await w.shut();
});

test('từ chối: mã sai không chạm đĩa, phiên không có, cấu hình sai, không có câu nào, tiến trình đọc hỏng hoặc quá lâu', async t => {
  quiet(t); let ran = 0; const w = await desk({ run: (...x) => { ran++; return fakeRun()(...x); } });
  for (const bad of ['../../x', '', 5, null, SID + '\n']) assert.equal((await w.open(bad)).code, 'term-gone'); assert.equal((await w.open(SID, { model: 'lạ' })).ok, false); assert.equal(ran, 0);
  assert.equal((await w.open(randomUUID())).code, 'term-gone'); assert.equal((await w.open(session(w.home, w.work, { texts: ['<command-name>/cost</command-name>'] }).id)).ok, true);
  const half = session(w.home, w.work, { texts: ['dở'] }); fs.writeFileSync(half.file, fs.readFileSync(half.file, 'utf8').split('\n')[0] + '\n');
  const b = await desk({ home: w.home, on: [{ sessionId: half.id, status: 'busy' }] }); assert.equal((await b.open(half.id)).code, 'term-empty'); assert.equal(b.cards().some(m => m.data.title === 'Dở'), false);
  const slow = await desk({ home: w.home, termOpts: { listMs: 1 } }); assert.equal((await slow.list()).code, 'term-fail'); assert.equal((await slow.open(half.id)).code, 'term-fail');
  await Promise.all([w, b, slow].map(d => d.shut()));
});

test('thư mục của phiên không còn, hay nằm trong ~/.deskpocket: card chỉ để xem', async () => {
  const w = await desk(), own = path.join(w.home, '.deskpocket', 'x'), gone = path.join(w.home, 'gone'); fs.mkdirSync(own);
  await w.open(session(w.home, gone).id); await w.open(session(w.home, own).id);
  assert.deepEqual(w.cards().map(m => m.code), ['folder-gone', 'folder-own']); assert.equal((await w.ask('d1', 'x')).code, 'folder-gone'); await w.shut();
});

test('thư mục gõ khác chữ hoa thường (Windows): card dùng đường dẫn thật và hỏi tiếp được; symlink, junction thì vẫn không', async () => {
  const w = await desk(), link = path.join(w.home, 'noi'); fs.symlinkSync(w.work, link, 'junction');
  await w.open(session(w.home, WIN ? w.work.toLowerCase() : w.work).id); await w.open(session(w.home, link).id);
  assert.deepEqual(w.cards().map(m => [m.code, m.data.cfg.folder]), [[undefined, w.work], ['folder-gone', link]]); await w.shut();
});

test('Claude Code thật: đưa lên, mở lại app rồi hỏi hai câu: Claude nhớ chuyện cũ, phiên gốc không thêm dòng nào; phiên của card không vào danh sách', { timeout: 60_000 }, async () => {
  const home = tmp(), reqs = [], model = await api([j => { reqs.push(JSON.stringify(j.messages)); return null; }]), tmpd = path.join(home, 'tmp'); fs.mkdirSync(tmpd);
  const env = { ...envOf(home, tmpd), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: KEY, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }, sessions = [];
  const query = x => { if (x.options.tools.length) sessions.push(x.options); return x.options.tools.length ? real({ ...x, options: { ...x.options, env } }) : probe; };
  const run = (f, a, o, cb) => execFile(f, a, o, cb); // cả `claude agents --json` thật
  const w = await desk({ home, query, run }), s = session(home, WIN ? w.work.toLowerCase() : w.work, { texts: ['QA mot', 'QB hai'] }), was = fs.readFileSync(s.file, 'utf8');
  assert.equal((await w.list()).list[0].status, null); assert.equal((await w.open(s.id)).id, 'd1'); await w.shut();
  const v = await desk({ home, query, run }), over = n => until(() => v.out.filter(m => m.t === 'update' && ['done', 'error'].includes(m.patch.status)).length === n, 'lượt ' + n, 25000);
  assert.deepEqual(await v.ask('d1', 'QC ba'), { ok: true }); await over(1); assert.deepEqual(await v.ask('d1', 'QD bon'), { ok: true }); await over(2);
  assert.deepEqual(v.out.filter(m => m.patch?.error), []); assert.ok(['QA', 'QB', 'QC'].every(q => reqs[0].includes(q)) && ['QA', 'QB', 'QC', 'QD'].every(q => reqs.at(-1).includes(q)));
  assert.deepEqual([sessions[0].resume, sessions[0].forkSession, sessions[0].permissionMode, sessions[1].forkSession], [s.id, true, 'default', undefined]); assert.notEqual(sessions[1].resume, s.id);
  assert.equal(fs.readFileSync(s.file, 'utf8'), was); assert.deepEqual((await v.list()).list.map(r => r.id), [s.id]);
  await v.shut(); model.close();
});

test('card từ terminal đã đóng: tìm được theo câu hỏi, câu trả lời; lệnh của bàn thì từ chối', async () => {
  const w = await desk(), s = session(w.home, w.work); await w.open(s.id); const d = w.a.of('claude');
  for (const t of ['/clear', '/rewind', '/new x']) assert.equal((await w.ask('d1', t)).code, 'desk-command');
  await d.close({ card: 'd1' }); const { list } = await d['closed-texts']({}); assert.deepEqual(list.map(x => x.texts), [['TL hai', 'một', 'TL một', 'hai', 'TL hai']]); assert.ok(!JSON.stringify(list).includes(s.id)); await w.shut();
});

test('Claude Code thật: /compact ở card từ terminal nén bản tách rồi hỏi tiếp được; /rewind về giữa phiên thì Claude không biết câu sau; phiên gốc nguyên vẹn', { timeout: 60_000 }, async () => {
  const home = tmp(), reqs = [], model = await api([j => { reqs.push(JSON.stringify(j.messages)); return null; }]), tmpd = path.join(home, 'tmp'); fs.mkdirSync(tmpd);
  const env = { ...envOf(home, tmpd), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: KEY, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }, runs = [];
  const query = x => { if (!x.options.tools.length) return probe; runs.push(x.options); return real({ ...x, options: { ...x.options, env } }); };
  const w = await desk({ home, query }), s = session(home, w.work, { texts: ['QA mot', 'QB hai', 'QC ba'] }), was = fs.readFileSync(s.file, 'utf8');
  const over = n => until(() => w.out.filter(m => m.t === 'update' && ['done', 'error'].includes(m.patch.status)).length === n, 'lượt ' + n, 25000), at = i => [runs[i].resume, runs[i].forkSession, runs[i].resumeSessionAt];
  await w.open(s.id); const turns = w.cards()[0].data.turns; assert.equal((await w.ask('d1', '/compact')).ok, true); await over(1); await w.ask('d1', 'QD bon'); await over(2);
  assert.deepEqual(w.out.filter(m => m.t === 'compact').map(m => m.state), ['done']); assert.deepEqual(at(0).slice(0, 2), [s.id, true]); assert.notEqual(runs[1].resume, s.id); assert.equal(runs[1].forkSession, undefined);
  const k = reqs.length; assert.deepEqual(await w.a.of('claude').split({ card: 'd1', turn: turns[0].id, items: [], cfg: { model: 'haiku', effort: 'low', mode: 'ask' } }), { ok: true });
  const kid = w.out.findLast(m => m.t === 'child').id; await w.ask(kid, 'QE lai'); await over(3);
  assert.deepEqual(at(2).slice(0, 2), [s.id, true]); assert.ok(['QA', 'QE'].every(q => reqs.at(-1).includes(q)) && !['QB', 'QC', 'QD'].some(q => reqs.slice(k).some(r => r.includes(q))));
  assert.deepEqual(w.out.filter(m => m.patch?.error), []); assert.equal(fs.readFileSync(s.file, 'utf8'), was); await w.shut(); model.close();
});

test('Claude Code thật, phiên còn việc nền chưa xong: câu đầu không báo xong sớm, và Dừng thì dừng thật', { timeout: 60_000 }, async t => {
  const home = tmp(), tmpd = path.join(home, 'tmp'); fs.mkdirSync(tmpd); const file = path.join(home, 'repo', 'moi.txt'), model = await api([() => ['Write', { file_path: file, content: 'x' }], () => ['Write', { file_path: file, content: 'x' }]]);
  const env = { ...envOf(home, tmpd), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: KEY, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }, raw = [];
  const query = x => { if (!x.options.tools.length) return probe; const q = real({ ...x, options: { ...x.options, env } }), all = q[Symbol.asyncIterator].bind(q); q[Symbol.asyncIterator] = async function* () { for await (const m of { [Symbol.asyncIterator]: all }) { if (m.type === 'result') raw.push(m.origin?.kind); yield m; } }; return q; };
  const w = await desk({ home, query }); t.after(async () => { model.close(); await Promise.race([w.shut(), new Promise(r => setTimeout(r, 5000).unref())]); });
  const s = session(home, w.work, { texts: ['QA mot'] }), rows = fs.readFileSync(s.file, 'utf8').trim().split('\n').map(l => JSON.parse(l)); // QA → Bash chạy nền → trả lời
  const use = structuredClone(rows[1]), got = { ...structuredClone(rows[0]), uuid: randomUUID(), parentUuid: null, toolUseResult: { stdout: '', stderr: '', interrupted: false, isImage: false, backgroundTaskId: 'b8tti2lx8' } };
  Object.assign(use, { uuid: randomUUID() }); use.message = { ...use.message, id: 'mnen', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'toolu_nen', name: 'Bash', input: { command: 'sleep 300', run_in_background: true } }] };
  got.parentUuid = use.uuid; got.message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_nen', content: 'Command running in background with ID: b8tti2lx8.', is_error: false }] }; rows[1].parentUuid = got.uuid;
  fs.writeFileSync(s.file, [rows[0], use, got, rows[1]].map(r => JSON.stringify(r) + '\n').join(''));
  await w.open(s.id); const n = w.out.length, since = () => w.out.slice(n), ends = () => since().filter(m => ['done', 'error'].includes(m.patch?.status));
  assert.deepEqual(await w.ask('d1', 'QB ghi file'), { ok: true }); await until(() => since().some(m => m.t === 'ask'), 'hỏi quyền ghi file', 25000);
  assert.deepEqual(raw, ['task-notification'], 'Claude Code vẫn phát kết quả rỗng này: không còn thì bỏ được chỗ xử lý nó'); assert.deepEqual(ends(), [], 'chưa xong thì không báo xong');
  await w.a.of('claude').stop({ card: 'd1' }); assert.equal(ends().length, 1); await w.shut(); assert.ok(!fs.existsSync(file)); assert.ok(!since().some(m => m.t === 'turn' && m.text.includes('QA')));
});

test('tiến trình đọc chạy với môi trường của tab', async () => {
  const seen = []; const x = createTerminal({ env: { CLAUDE_CONFIG_DIR: '/nha/.claude-x' }, claude: '/claude', run: (f, a, o, cb) => { seen.push(o.env.CLAUDE_CONFIG_DIR); cb(null, '[]'); } });
  assert.deepEqual(await x.list(), []); assert.deepEqual(seen, ['/nha/.claude-x', '/nha/.claude-x']);
});
