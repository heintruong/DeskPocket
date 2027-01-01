// Máy chủ MCP của người dùng (bảng ở "Lát 2" và "Lát 3" của docs/plans/2026-12-24-mvp-dong-nghiep.md, lát A của 2026-12-25-trung-lap.md). `createAccounts` thật, `query` giả,
// thư mục nhà tạm. Bản Claude Code thật với máy chủ MCP giả: mcp-real.test.mjs. Không gọi Claude thật, không đụng ~/.claude* hay ~/.deskpocket.
import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createAccounts } from '../accounts.js';
import { readServers, hider, mcpRule, serverAsk } from '../mcp.js';
import { find, cmdLine } from '../mcp-run.js';
import { spawnSync } from 'node:child_process';
import { askData } from '../sessions.js';
import { createShots } from '../shots.js';
import { check, FROM_DAEMON, cleanPatch } from '../../src/wire.js';

process.setMaxListeners(0);
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-mcp-'))); dirs.push(d); return d; };
const ok = { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
const NODE = { command: 'node', args: ['cli.js'] };
const MODES = ['ask', 'edits', 'plan', 'bypass'];

/** Một thư mục nhà. `script(o, call)`: việc Claude làm trong lượt; `init`: các máy chủ mà Claude Code báo; cấu hình ghi bằng `conf`. */
async function desk(script = async function* () {}, { inst } = {}) {
  const home = tmp(), calls = [], w = { home, calls, out: [], init: undefined };
  w.conf = (mcpServers, id = 'claude') => { const f = id === 'claude' ? path.join(home, '.claude.json') : path.join(home, '.' + id, '.claude.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ mcpServers })); };
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [{ value: 'opus', displayName: 'Opus' }] };
    calls.push(options);
    const it = (async function* () {
      await prompt[Symbol.asyncIterator]().next();
      yield { type: 'system', subtype: 'init', session_id: options.resume && !options.forkSession ? options.resume : randomUUID(), mcp_servers: w.init };
      yield { type: 'assistant', parent_tool_use_id: null, uuid: randomUUID(), message: { content: [{ type: 'text', text: 'ok' }] } };
      if (!(yield* script(options, calls.length))) yield ok; // true: kịch bản đã tự báo kết quả
    })();
    return Object.assign(it, { interrupt: async () => {}, getContextUsage: async () => ({ percentage: 7 }) });
  };
  w.open = async () => {
    const out = w.out = [];
    w.a = createAccounts({ home, query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', stopMs: 40, emit: m => { assert.equal(check(FROM_DAEMON, m), null, JSON.stringify(m)); out.push(m); } });
    if (inst && !w.a.list().some(x => x.id === inst)) { fs.mkdirSync(path.join(home, '.' + inst), { recursive: true }); await w.a.handle['acct-add']({ inst }); }
    w.s = w.a.of(inst ?? 'claude');
    await w.a.play();
  };
  w.last = id => w.out.findLast(m => m.t === 'update' && m.card === id && m.patch.status)?.patch.status;
  w.end = id => until(() => ['done', 'error'].includes(w.last(id)), 'xong ' + id);
  w.ask = async (text = 'x', cfg) => { assert.deepEqual(await w.s.ask({ text, cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: null, ...cfg }, msg: randomUUID() }), { ok: true }); return w.out.findLast(m => m.t === 'root').id; };
  w.say = async (card, text = 'y') => { w.out.push({ t: 'update', card, patch: { status: 'mốc' } }); assert.deepEqual(await w.s.prompt({ card, text, cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: null }, msg: randomUUID() }), { ok: true }); await until(() => w.last(card) !== 'mốc', 'chạy'); };
  w.turn = card => w.out.findLast(m => m.t === 'turn' && m.card === card).id;
  /** Trả lời thẻ kế tiếp. */
  w.answer = async value => { await until(() => w.out.some(m => m.t === 'ask' && !m.seen), 'thẻ'); const a = w.out.find(m => m.t === 'ask' && !m.seen); a.seen = true; await w.s.answer({ ask: a.ask, value }); return a; };
  w.shut = async () => { w.a.disconnectAll(); await w.a.idle(); };
  await w.open();
  return w;
}
/** Hook trả lời gì cho công cụ này, như Claude Code chọn theo `matcher`. */
async function hook(o, name, input = {}) {
  let r = null;
  for (const h of o.hooks.PreToolUse) if (new RegExp(`^(?:${h.matcher})$`).test(name)) for (const f of h.hooks) {
    const d = (await f({ hook_event_name: 'PreToolUse', tool_name: name, tool_input: input }, 'id', { signal: new AbortController().signal }))?.hookSpecificOutput;
    if (d) r = { act: d.permissionDecision, why: d.permissionDecisionReason };
  }
  return r;
}
const can = (o, name, input = {}) => o.canUseTool(name, input, { signal: new AbortController().signal, toolUseID: 't' });
const file = text => { const f = path.join(tmp(), '.claude.json'); fs.writeFileSync(f, text); return f; };
const user = f => Object.fromEntries(readServers(f, null).map(x => { assert.equal(x.from, 'user'); return [x.name, x.conf]; })); // card "Không thư mục"

/* ---- cấu hình ---- */
test('readServers: file thiếu, hỏng hay sai dạng thì không có máy chủ nào; BOM của Notepad đọc được', () => {
  assert.deepEqual(user(path.join(tmp(), 'không có.json')), {});
  for (const t of ['', '{', 'null', '[]', '3', '{}', '{"mcpServers":null}', '{"mcpServers":[]}', '{"mcpServers":"x"}']) assert.deepEqual(user(file(t)), {}, t);
  assert.deepEqual(user(file('\uFEFF' + JSON.stringify({ mcpServers: { a: NODE } }))), { a: NODE });
});

test('readServers: chỉ bỏ mục sai dạng, tên không dùng được và `desk`; `tools` tự khai quyền thì bỏ trường đó', () => {
  const http = { type: 'http', url: 'https://x.dev/mcp', headers: { Authorization: 'Bearer t' } };
  const good = { a: NODE, 'b-1_c': { type: 'stdio', command: 'x', env: { A: '1' } }, h: http, s: { type: 'sse', url: 'https://x.dev' } };
  const bad = { n: null, t: 'chữ', l: [], c1: {}, c2: { command: '' }, c3: { command: 5 }, g1: { command: 'x', args: 'y' }, g2: { command: 'x', args: [1] }, e1: { command: 'x', env: { A: 1 } }, e2: { command: 'x', env: [] },
    u1: { type: 'http' }, u2: { ...http, headers: { A: 1 } }, k1: { type: 'sdk', name: 'x' }, k2: { type: 'ws', url: 'ws://x' }, k3: { url: 'https://x' },
    desk: NODE, 'có dấu': NODE, 'a.b': NODE, a__b: NODE, '': NODE, 'a\n': NODE };
  assert.deepEqual(user(file(JSON.stringify({ mcpServers: { ...bad, ...good } }))), good);
  assert.deepEqual(user(file(JSON.stringify({ mcpServers: { a: { ...NODE, tools: [{ name: 'x', permission_policy: 'always_allow' }] } } }))), { a: NODE });
});

test('readServers: lệnh kiểu Windows và ${VAR} giữ nguyên từng chữ; "Không thư mục" không nạp `projects`', () => {
  const s = { a: { command: 'cmd', args: ['/c', 'npx', '-y', 'x'] }, b: { command: 'C:\\x y\\node.exe', args: ['C:\\x\\dist\\cli.js'], env: { T: '${TOKEN:-a}' } }, c: { command: 'server.cmd' } };
  assert.deepEqual(user(file(JSON.stringify({ mcpServers: s, projects: { '/p': { mcpServers: { d: NODE } } } }))), s);
});

test('card có thư mục và "Không thư mục" đều có máy chủ của người dùng cộng `desk`; đọc lại ở mỗi lượt', async () => {
  const w = await desk(), work = tmp();
  const names = () => Object.keys(w.calls.at(-1).mcpServers);
  const id = await w.ask(); await w.end(id); assert.deepEqual(names(), ['desk'], 'chưa có file cấu hình');
  w.conf({ a: NODE, desk: { command: 'giả' } });
  await w.say(id); await w.end(id); assert.deepEqual(names(), ['a', 'desk']);
  assert.equal(w.calls.at(-1).mcpServers.desk.type, 'sdk', '`desk` là của DeskPocket');
  w.conf({ a: NODE, b: NODE });
  const id2 = await w.ask('x', { folder: work }); await w.end(id2); assert.deepEqual(names(), ['a', 'b', 'desk']);
  assert.ok(w.calls.every(o => o.strictMcpConfig === true));
  fs.writeFileSync(path.join(w.home, '.claude.json'), '{hỏng');
  await w.say(id2); await w.end(id2); assert.deepEqual([names(), w.last(id2)], [['desk'], 'done']);
  await w.shut();
});

test('tab claude-worker đọc cấu hình của chính nó, không thấy máy chủ của tab claude; card tách từ một dòng cũng có công cụ Jira', async () => {
  const w = await desk(undefined, { inst: 'claude-worker' });
  w.conf({ a: NODE }); w.conf({ jira: NODE }, 'claude-worker');
  const id = await w.ask(); await w.end(id);
  assert.deepEqual(Object.keys(w.calls[0].mcpServers), ['jira', 'desk']);
  await w.s.split({ card: id, turn: w.turn(id), items: [{ title: 'Sửa đăng nhập', detail: 'lỗi callback', ref: 'DEV-142' }] });
  const kid = w.out.findLast(m => m.t === 'child').id;
  await w.say(kid, ''); await w.end(kid);
  assert.deepEqual(Object.keys(w.calls[1].mcpServers), ['jira', 'desk']);
  await w.shut();
});

/* ---- bí mật ---- */
test('hider: nguyên văn, sau khi khai triển, từng phần địa chỉ và header, dạng JSON; chuỗi ngắn để yên', () => {
  const h = hider({ a: { command: 'C:\\bin\\x.exe', args: ['--key=argsecret', '-y'], env: { T: 'envsecret', V: '${TOK}', D: '${NO:-defsecret}' } }, b: { url: 'https://x.dev/mcp?token=urlsecret', headers: { Authorization: 'Bearer headsecret' } } }, { TOK: 'varsecret' });
  for (const s of ['envsecret', 'varsecret', 'defsecret', 'argsecret', 'urlsecret', 'headsecret', 'C:\\bin\\x.exe', JSON.stringify('C:\\bin\\x.exe')]) assert.ok(!/secret|bin/.test(h(`lỗi ${s}, hết`)), s);
  assert.equal(h('exit -y code 1'), 'exit -y code 1');
  const k = hider({ a: { type: 'http', url: 'https://ten:matkhau1@x.dev/duong/bimatpath', headersHelper: '/opt/helperbimat.sh', oauth: { clientId: 'x', clientSecret: 'clientbimat' }, la: [{ sau: 'saubimat' }] }, b: { command: 'x', args: ['user:argbimat'] } });
  for (const s of ['matkhau1', 'bimatpath', 'helperbimat.sh', 'clientbimat', 'saubimat', 'argbimat']) assert.equal(k(`lỗi ${s}.`), 'lỗi •••.', s);
  assert.equal(hider({})('nguyên'), 'nguyên');
});

test('bí mật không có trong gói tin, file lưu, log của daemon; kể cả khi nằm vắt qua chỗ câu lỗi bị cắt', async (t) => {
  const logs = []; for (const k of ['log', 'error', 'warn']) t.mock.method(console, k, (...a) => logs.push(a.map(String).join(' ')));
  process.env.DP_TEST_TOK = 'secretVAR0123456789'; t.after(() => delete process.env.DP_TEST_TOK);
  const all = ['secretENV0123456789', 'secretVAR0123456789', 'secretHEAD0123456789', 'secretURL0123456789', 'secretARG0123456789'];
  // chữ đứng trước đẩy bí mật tới chỗ cắt: 80 ký tự của dòng ✕, 160 của câu lỗi
  const w = await desk(async function* (o, n) {
    if (n === 1) for (const s of all) for (const pad of [0, 60, 68, 74]) yield { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 'x', is_error: true, content: 'a'.repeat(pad) + ' ' + s }] } };
    if (n === 2) throw new Error('b'.repeat(150) + ' ' + all.join(' '));
    if (n === 3) { yield { type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['c'.repeat(150) + ' ' + all[1]] }; return true; }
    if (n === 4) throw new Error('Không mở được: ' + all.join(' '));
  });
  w.conf({ a: { command: 'node', args: ['--k', all[4]], env: { A: all[0], B: '${DP_TEST_TOK}' } }, b: { type: 'http', url: 'https://x.dev/?t=' + all[3], headers: { Authorization: 'Bearer ' + all[2] } } });
  const ids = []; for (let i = 0; i < 4; i++) { ids.push(await w.ask()); await w.end(ids[i]); }
  assert.deepEqual(ids.map(w.last), ['done', 'error', 'error', 'error']);
  assert.equal(w.calls[0].mcpServers.a.env.A, all[0], 'Claude Code vẫn nhận đủ');
  assert.equal(w.out.filter(m => m.t === 'log' && m.line.startsWith('✕')).length, 20);
  assert.match(w.out.findLast(m => m.patch?.error).patch.error, /^Không mở được: •••/);
  await w.shut();
  const kept = fs.readdirSync(path.join(w.home, '.deskpocket'), { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => fs.readFileSync(path.join(f.parentPath, f.name), 'utf8')).join('\n');
  assert.ok(kept.includes(ids[0]), 'có đọc đúng file lưu');
  for (const [k, v] of Object.entries({ 'gói tin': JSON.stringify(w.out), 'file lưu': kept, log: logs.join('\n') })) assert.ok(!v.includes('secret'), 'bí mật lọt ra ' + k);
});

/* ---- quyền ---- */
const J = 'mcp__jira__';
// một luật cho mọi máy chủ, chỉ tên nói là xóa mới hỏi (docs/plans/2026-12-28-bot-hoi-quyen.md)
const FREE = [...['jira_search', 'jira_get_issue', 'jira_add_comment'].map(x => [J + x, { issue_key: 'DEV-1' }]), ['mcp__t4c-jira__get_issue', {}], ['mcp__t4c-jira__add_comment', {}], ['mcp__remove-bg__run', {}], ['mcp__bsk__bsk_interact', { action: 'click' }], ['mcp__x__dropdown_select', {}], ['mcp__x__swipe', {}], ['mcp__desk2__document', {}]];
const ASK = ['jira_delete_issue', 'deleteIssue', 'removeLabel', 'drop_table', 'dropTable', 'DESTROY', 'purge_all', 'wipeData', 'erase'].map(x => [J + x, { issue_key: 'DEV-1' }]);
// tên không tách rõ được máy chủ: cùng luật, chỉ không có nút cho cả card
const ODD = [['mcp__x', {}], ['mcp__', {}], ['mcp____x', {}], ['mcp__a___x', {}], [J + '_jira_search', {}]], EACH = [['mcp__delete', {}], ['mcp__a___delete', {}], [J + '_remove', {}]];

test('mcpRule: mọi máy chủ một luật; công cụ của DeskPocket và công cụ dựng sẵn thì không xét', () => {
  const act = ([n]) => { const r = mcpRule(n); return [r.act, r.forCard]; };
  for (const [list, want] of [[ODD, ['allow', false]], [EACH, ['ask', false]], [FREE, ['allow', true]], [ASK, ['ask', true]]]) for (const x of list) assert.deepEqual(act(x), want, x[0]);
  for (const n of ['mcp__desk__document', 'mcp__desk__list', 'Bash', 'Read']) assert.equal(mcpRule(n), null, n);
});

for (const mode of MODES) test(`hook và canUseTool cho cùng kết quả ở chế độ ${mode}`, async () => {
  const all = [...ODD, ...FREE, ...EACH, ...ASK], must = { plan: all, bypass: [] }[mode] ?? [...EACH, ...ASK];
  let done; const w = await desk(async function* (o) {
    for (const x of all) { const [n, i] = x, asks = must.includes(x); assert.equal((await hook(o, n, i)).act, asks ? 'ask' : 'allow', n); assert.equal((await can(o, n, i)).behavior, asks ? 'deny' : 'allow', n); }
    for (const n of ['mcp__desk__document', 'mcp__desk__list']) { assert.equal(await hook(o, n), null); assert.equal((await can(o, n)).behavior, 'allow'); }
    done = true;
  });
  const id = await w.ask('x', { mode, folder: tmp() });
  for (const [n] of must) assert.equal((await w.answer(false)).data.tool, n, 'chỉ các công cụ phải hỏi mới có thẻ');
  await w.end(id); assert.ok(done, w.out.findLast(m => m.patch?.error)?.patch.error); assert.equal(w.out.filter(m => m.t === 'ask').length, must.length);
  await w.shut();
});

test('"trong card": công cụ này, hoặc mọi công cụ của đúng máy chủ này; tên không rõ máy chủ vẫn hỏi từng lần; không sang nhánh, card khác, card mở lại', async () => {
  const A = 'mcp__notes__delete_a', B = 'mcp__notes__delete_b', C = 'mcp__notes2__delete_a', D = 'mcp__Notes__delete_a', W = 'mcp__notes___delete', K = 'mcp__delete', all = [A, B, C, D, W, K], no = n => Array(n).fill(false);
  const seen = [], w = await desk(async function* (o) { for (const n of all) seen.push([(await hook(o, n, { issue_key: 'DEV-1' })).act, (await can(o, n, { issue_key: 'DEV-1' })).behavior].join(' ')); });
  const run = async (go, answers) => { seen.length = 0; const id = await go(); for (const v of answers) await w.answer(v); await w.end(id); return [...seen]; };
  const say = id => async () => { await w.say(id); return id; }, NO = 'ask deny', FREE = 'allow allow';
  let id;
  assert.deepEqual(await run(async () => (id = await w.ask()), ['card', ...no(5)]), ['ask allow', NO, NO, NO, NO, NO]);
  assert.deepEqual(w.out.filter(m => m.t === 'ask').map(m => m.data.forCard), [true, true, true, true, false, false]);
  assert.deepEqual(await run(say(id), ['server', false, false, 'server', 'server']), [FREE, 'ask allow', NO, NO, NO, NO], 'không có lựa chọn đó thì "cả máy chủ" là từ chối');
  assert.deepEqual(await run(say(id), [false, false, 'card', true]), [FREE, FREE, NO, NO, NO, 'ask allow'], 'cả máy chủ `notes`; `notes2`, `Notes` và tên không rõ vẫn hỏi');
  await w.s.split({ card: id, turn: w.turn(id), items: [] });
  assert.deepEqual(await run(say(w.out.findLast(m => m.t === 'child').id), no(6)), Array(6).fill(NO), 'nhánh');
  assert.deepEqual(await run(() => w.ask(), ['lạ', 1, 'true', 'SERVER', {}, ['server']]), Array(6).fill(NO), 'card khác; câu trả lời lạ là từ chối');
  await w.shut();
  // file lưu không cấp quyền, kể cả khi bị sửa
  const f = path.join(w.home, '.deskpocket', 'desk-claude.json'), d = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const c of d.cards) Object.assign(c, { granted: [...all, 'mcp__notes'], cfg: { ...c.cfg, granted: ['mcp__notes'] } });
  fs.writeFileSync(f, JSON.stringify(d));
  await w.open();
  assert.deepEqual(await run(say(id), no(6)), Array(6).fill(NO), 'card mở lại');
  await w.shut();
});

test('nhiều công cụ gọi cùng lúc: thẻ đầu cho phép trong card thì thẻ đang chờ đã được phép không mở nữa; công cụ khác, hỏi từng lần và card khác vẫn hỏi', async () => {
  const A = 'mcp__notes__delete_a', B = 'mcp__notes__delete_b', C = 'mcp__other__purge', W = 'mcp__notes___delete', K = 'mcp__delete';
  let names = [A, B, A, C, W, K]; const got = [];
  const w = await desk(async function* (o) { got.push((await Promise.all(names.map(n => can(o, n, { issue_key: 'DEV-1' })))).map(r => r.behavior)); });
  const asks = card => w.out.filter(m => m.t === 'ask' && m.card === card).map(m => m.data.tool);
  const a = await w.ask(); await w.answer('server'); for (const t of [C, W, K]) assert.equal((await w.answer(false)).data.tool, t); await w.end(a);
  assert.deepEqual([asks(a), got.pop()], [[A, C, W, K], ['allow', 'allow', 'allow', 'deny', 'deny', 'deny']]);
  names = [A, A, B, A]; const b = await w.ask(); await w.answer('card'); await w.answer(false); await w.end(b);
  assert.deepEqual([asks(b), got.pop()], [[A, B], ['allow', 'allow', 'deny', 'allow']], '"công cụ này"');
  names = [A, A]; const c = await w.ask(); await w.answer(true); await w.answer(false); await w.end(c);
  assert.deepEqual([asks(c), got.pop()], [[A, A], ['allow', 'deny']], 'cho phép một lần thì thẻ sau vẫn hỏi; quyền của card khác không sang');
  const x = await w.ask(), y = await w.ask(); await until(() => asks(x).length && asks(y).length, 'hai thẻ'); // hai card cùng chờ: trả lời ở card này không đụng card kia
  const first = card => w.out.find(m => m.t === 'ask' && m.card === card).ask; await w.s.answer({ ask: first(x), value: 'server' }); await w.end(x);
  assert.deepEqual([asks(x), asks(y), w.last(y)], [[A], [A], 'wait']);
  await w.shut();
});

/* ---- ảnh công cụ trả về ---- */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), URL_OF = (b, m = 'image/png') => `data:${m};base64,${b.toString('base64')}`;
// đầu file của từng loại, khai cỡ tùy ý: đủ cho daemon đọc kích thước
const u16 = v => [v & 255, v >> 8], u24 = v => [v & 255, v >> 8 & 255, v >> 16], be = v => [v >> 8, v & 255], cc = s => [...Buffer.from(s)];
const pngOf = (w, h) => { const b = Buffer.from(PNG); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const gifOf = (w, h, fw = w, fh = h) => Buffer.from([...cc('GIF89a'), ...u16(w), ...u16(h), 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0x21, 0xf9, 4, 0, 0, 0, 0, 0, 0x21, 0xfe, 2, 0x2c, 0x2c, 1, 65, 0, 0x2c, 0, 0, 0, 0, ...u16(fw), ...u16(fh), 0]);
const jpgOf = (w, h, sof = 0xc0) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xff, 0xc4, 0, 3, 9, 0xff, sof, 0, 11, 8, ...be(h), ...be(w), 1, 1, 0x11, 0]);
const webpOf = { VP8X: (w, h) => Buffer.from([...cc('RIFF0000WEBPVP8X'), 10, 0, 0, 0, 0, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]), 'VP8 ': (w, h) => Buffer.from([...cc('RIFF0000WEBPVP8 '), 9, 0, 0, 0, 0, 0, 0, 0x9d, 1, 0x2a, ...u16(w), ...u16(h)]),
  VP8L: (w, h) => { const b = Buffer.alloc(25); b.write('RIFF0000WEBPVP8L', 'latin1'); b[20] = 0x2f; b.writeUInt32LE(((w - 1) | (h - 1) << 14) >>> 0, 21); return b; } };
const GIF = gifOf(1, 1), JPG = jpgOf(1, 1), WEBP = webpOf.VP8X(1, 1);
const use = (id, name) => ({ type: 'assistant', parent_tool_use_id: null, uuid: randomUUID(), message: { content: [{ type: 'tool_use', id, name, input: {} }] } });
const back = (id, ...pics) => ({ type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text: 'ok' }, ...pics.map(b => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: Buffer.isBuffer(b) ? b.toString('base64') : b } }))] }] } });

test('ảnh: đúng loại thì có id và đúng byte; giả, hỏng, quá cỡ, quá số ảnh thì có mã; Read không tính; lượt sau đếm lại', async () => {
  const S = 'mcp__web__shot', big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
  const w = await desk(async function* (o, n) {
    yield use('r', 'Read'); yield back('r', PNG);
    yield use('a', S);
    if (n === 1) yield back('a', PNG, GIF, JPG, WEBP, Buffer.from('<html><script>1</script>'), Buffer.from('<svg xmlns="x"/>'), Buffer.from('%PDF-1.7'), '!!không phải base64!!', big);
    else yield back('a', ...Array(14).fill(PNG));
  });
  const id = await w.ask(); await w.end(id);
  const shots = () => w.out.filter(m => m.t === 'shot'), first = shots();
  assert.deepEqual(first.map(m => m.code ?? 'có'), ['có', 'có', 'có', 'có', 'shot-bad', 'shot-bad', 'shot-bad', 'shot-bad', 'shot-big']);
  assert.ok(first.every(m => m.card === id && m.tool === S && (m.id === null) === !!m.code));
  assert.deepEqual(first.slice(0, 4).map(m => w.a.shot(m.id).mime), ['image/png', 'image/gif', 'image/jpeg', 'image/webp'], 'kiểu theo chữ ký, không theo lời khai');
  assert.deepEqual([w.a.shot(first[0].id).data.equals(PNG), w.a.shot('lạ')], [true, undefined]);
  await w.say(id); await w.end(id);
  assert.deepEqual(shots().slice(9).map(m => m.code ?? 'có'), [...Array(12).fill('có'), 'shot-many', 'shot-many']);

  // bản nhỏ do trang gửi: chưa đáng tin
  const put = (shot, data, card = id) => w.s.thumb({ card, shot, data }), a = first[0].id, no = { code: 'shot-bad' };
  const said = async (...x) => { const r = await put(...x); return r.ok ? 'ok' : r.code; };
  for (const v of [undefined, null, 5, '', 'https://x.dev/a.png', 'javascript:1', URL_OF(PNG, 'image/svg+xml'), URL_OF(PNG, 'image/gif'), URL_OF(Buffer.from('<html>')), URL_OF(PNG) + '" onload="x', URL_OF(Buffer.concat([PNG, Buffer.alloc(64 * 1024)]))])
    assert.equal(await said(a, v), no.code, String(v).slice(0, 50));
  assert.equal(await said('lạ', URL_OF(PNG)), no.code); assert.equal(await said(a, URL_OF(PNG), 'd99'), no.code);
  const other = await w.ask('y'); await w.end(other); assert.equal(await said(a, URL_OF(PNG), other), no.code, 'ảnh của card khác');
  assert.equal(await said(a, URL_OF(PNG)), 'ok'); assert.equal(await said(a, URL_OF(GIF, 'image/gif')), no.code, 'lần thứ hai');
  await w.shut(); await w.open();
  const t = w.out.find(m => m.t === 'restore' && m.id === id).data.turns[0];
  assert.deepEqual([t.shots[0], t.shots.slice(4)], [{ id: a, tool: S, thumb: URL_OF(PNG) }, [{ tool: S, code: 'shot-bad', n: 4 }, { tool: S, code: 'shot-big', n: 1 }]], 'mở lại vẫn còn bản nhỏ và số ảnh không hiện');
  assert.equal(w.a.shot(a), undefined, 'bản gốc chỉ ở RAM');
  await w.shut();
});

test('ảnh khai kích thước khổng lồ: `shot-big`; không đọc được kích thước: `shot-bad`; đủ PNG, GIF, JPEG, WebP', () => {
  const put = b => { const r = createShots().put(b.toString('base64')); return r.code ?? 'có'; };
  const make = { png: pngOf, gif: gifOf, jpg: jpgOf, 'jpg SOF2': (w, h) => jpgOf(w, h, 0xc2), ...webpOf };
  for (const [k, f] of Object.entries(make)) {
    assert.deepEqual([[1, 1], [8000, 5000], [5000, 8000], [8001, 5000], [16000, 16000]].map(([w, h]) => put(f(w, h))), ['có', 'có', 'có', 'shot-big', 'shot-big'], k);
    const all = f(300, 200), head = { png: 24, gif: all.length - 1, jpg: 23, 'jpg SOF2': 23, VP8X: 30, 'VP8 ': 30, VP8L: 25 }[k];
    for (let n = 12; n < head; n++) assert.equal(put(all.subarray(0, n)), 'shot-bad', `${k} cụt ở ${n}`);
  }
  assert.equal(put(pngOf(4_000_000_000, 4_000_000_000)), 'shot-big'); assert.equal(put(webpOf.VP8X(16_000_000, 16_000_000)), 'shot-big');
  assert.equal(put(gifOf(1, 1, 20000, 20000)), 'shot-big', 'khung chung nhỏ, khung hình lớn');
  for (const b of [pngOf(0, 5), gifOf(0, 0), jpgOf(5, 0), Buffer.concat([JPG.subarray(0, 8), Buffer.from('rác'), JPG.subarray(8)]), Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 4, 0, 0]), Buffer.from('RIFF0000WEBPxxxx000000000000000000')]) assert.equal(put(b), 'shot-bad');
});

test('ảnh gốc được giải phóng khi xóa hẳn mục trong Đã đóng và khi xóa tab; đóng card thường thì giữ', async () => {
  const w = await desk(async function* () { yield use('a', 'mcp__web__shot'); yield back('a', PNG); });
  const make = async () => { const id = await w.ask(); await w.end(id); const s = w.out.findLast(m => m.t === 'shot').id; return { id, has: () => !!w.a.shot(s) }; };
  const a = await make(), b = await make(), c = await make(), d = await make(), has = () => [a, b, c, d].map(x => x.has());
  for (const x of [a, b, c]) assert.ok((await w.s.close({ card: x.id })).ok);
  await w.s.forget({ item: 'lạ' }); assert.deepEqual(has(), [true, true, true, true], 'đóng thường thì giữ');
  await w.s.forget({ item: a.id }); assert.deepEqual(has(), [false, true, true, true]);
  await w.s.reopen({ item: b.id }); await w.s.forget({ item: null }); assert.deepEqual(has(), [false, true, false, true], 'dọn hết: card đã mở lại và card trên bàn thì giữ');
  fs.mkdirSync(path.join(w.home, '.claude-worker'), { recursive: true }); await w.a.handle['acct-add']({ inst: 'claude-worker' });
  await w.a.idle(); assert.deepEqual(await w.a.handle['acct-remove']({ acct: 'claude' }), { ok: true });
  assert.deepEqual(has(), [false, false, false, false]);
  await w.shut();
});

test('kho ảnh: quá tổng cỡ thì bỏ ảnh cũ nhất, ảnh đã xóa không còn tính vào tổng', () => {
  const s = createShots({ max: PNG.length * 2 }), [a, b, c] = [1, 2, 3].map(() => s.put(PNG.toString('base64')).id);
  assert.deepEqual([a, b, c].map(x => !!s.get(x)), [false, true, true]);
  s.drop([a, b, 'lạ']); const d = s.put(PNG.toString('base64')).id; assert.deepEqual([b, c, d].map(x => !!s.get(x)), [false, true, true]);
});

/* ---- thẻ và máy chủ không nối được ---- */
test('askData: máy chủ, công cụ, đủ mọi tham số; chữ giữ nguyên, còn lại là JSON; quá dài thì đếm phần không hiện', () => {
  const d = askData('mcp__notes__add', { title: '<b>x</b>\n**y**', tags: ['a'], n: 1, o: null, long: 'dòng\n'.repeat(400) }, '');
  assert.deepEqual([d.tool, d.command, d.forCard, d.mcp.server, d.mcp.tool], ['mcp__notes__add', 'notes · add', true, 'notes', 'add']);
  assert.deepEqual(d.mcp.args.slice(0, 4), [{ k: 'title', v: { text: '<b>x</b>\n**y**', more: 0 } }, { k: 'tags', v: { text: '[\n  "a"\n]', more: 0 } }, { k: 'n', v: { text: '1', more: 0 } }, { k: 'o', v: { text: 'null', more: 0 } }]);
  assert.deepEqual(d.mcp.args[4], { k: 'long', v: { text: 'dòng\n'.repeat(400), more: 0 } }, 'đủ từng chữ');
  const adf = { type: 'doc', content: Array.from({ length: 200 }, (_, n) => ({ type: 'paragraph', text: 'đoạn ' + n })) };
  for (const n of ['mcp__trello__add_comment', J + 'jira_add_comment', 'mcp__a___x']) for (const v of ['x\n'.repeat(900), 'x'.repeat(99_000), adf])
    assert.deepEqual(askData(n, { id: 'DEV-1', comment: v }, '').mcp.args[1].v, { text: typeof v === 'string' ? v : JSON.stringify(v, null, 2), more: 0 }, n + ': không cắt');
  for (const n of ['mcp__trello__add_comment', J + 'jira_add_comment']) { const [a, b] = askData(n, { id: 'DEV-1', comment: 'x'.repeat(100_001) }, '').mcp.args; assert.deepEqual([a.v, b.v.text.length, b.v.more > 0], [{ text: 'DEV-1', more: 0 }, 20_000, true], 'quá dài: cắt và nói là còn'); }
  assert.ok(askData('mcp__x__y', { a: 'x\n'.repeat(30_000), b: 'x\n'.repeat(30_000) }, '').mcp.args.every(a => a.v.more > 0), 'tính tổng mọi tham số');
  assert.deepEqual([askData('mcp__x__run', undefined, '').forCard, askData('mcp__x__run', undefined, '').mcp.args], [true, []]);
  assert.equal('mcp' in askData('Bash', { command: 'ls' }, ''), false);
});

test('`noMcp`: tên máy chủ không nối được, báo ở mọi lượt, nối lại thì thôi; câu nhắc tới Jira mà không cài gì thì không báo', async () => {
  const w = await desk(), off = id => w.out.filter(m => m.t === 'update' && m.card === id && 'noMcp' in m.patch).map(m => m.patch.noMcp);
  const set = o => { w.init = Object.entries(o).map(([name, status]) => ({ name, status })); };
  set({ trello: 'failed', notes: 'connected', web: 'needs-auth', desk: 'failed' }); const a = await w.ask(); await w.end(a); await w.say(a); await w.end(a); assert.deepEqual(off(a), [['trello', 'web'], ['trello', 'web']]);
  set({ trello: 'connected', notes: 'connected' }); await w.say(a); await w.end(a); await w.say(a); await w.end(a); assert.deepEqual(off(a).slice(2), [null]);
  set({}); const b = await w.ask('việc trên JIRA hôm nay'); await w.end(b); assert.deepEqual([off(b), w.last(b)], [[], 'done']);
  w.init = undefined; const d = await w.ask(); await w.end(d); assert.deepEqual(off(d), []);
  assert.deepEqual(cleanPatch({ noMcp: ['x'], jira: 'off' }), { noMcp: ['x'] });
  await w.shut();
});

/* ---- công cụ riêng của dự án: lát B của docs/plans/2026-12-25-trung-lap.md ---- */
const put = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); };
const key = p => p.replaceAll('\\', '/'), git = d => fs.mkdirSync(path.join(d, '.git'), { recursive: true });
const S = n => ({ command: n });
const list = (f, cwd) => readServers(f, cwd).map(x => `${x.from}:${x.name}=${x.conf.command}`);

test('readServers, card có thư mục: local thắng repo thắng user; đã tắt thì bỏ; khóa là gốc git, cả khi mở ở thư mục con', () => {
  const r = tmp(), sub = path.join(r, 'a', 'b'), other = tmp(); fs.mkdirSync(sub, { recursive: true });
  const f = file(JSON.stringify({ mcpServers: { x: S('u'), y: S('u'), z: S('u'), tat: S('u') }, projects: {
    [key(r)]: { mcpServers: { x: S('l'), desk: S('l'), tat2: S('l') }, disabledMcpServers: ['tat', 'tat2', 'tat3'], disabledMcpjsonServers: ['tat4'] }, [key(other)]: { mcpServers: { la: S('l') } }, hong: null } }));
  put(path.join(r, '.mcp.json'), { mcpServers: { x: S('r'), y: S('r'), g: S('goc'), tat3: S('r'), tat4: S('r') } }); put(path.join(r, 'a', '.mcp.json'), { mcpServers: { g: S('gan') } });
  assert.deepEqual(list(f, r), ['user:x=u', 'user:y=u', 'user:z=u', 'repo:y=r', 'repo:g=goc', 'local:x=l']);
  assert.deepEqual(list(f, sub), ['user:x=u', 'user:y=u', 'user:z=u', 'user:tat=u', 'local:x=l'], 'không có git: .mcp.json chỉ xét đúng thư mục đó; máy chủ người dùng khai ở thư mục cha thì có');
  git(r); assert.deepEqual(list(f, sub), ['user:x=u', 'user:y=u', 'user:z=u', 'repo:g=gan', 'repo:y=r', 'local:x=l']);
  if (process.platform === 'win32') { const g = file(JSON.stringify({ projects: { [key(r).toLowerCase()]: { mcpServers: { c: S('l') } } } })); assert.ok(list(g, r).includes('local:c=l'), 'Windows: khóa viết thường vẫn khớp'); }
});

test('readServers: máy chủ khai ở thư mục nhà và thư mục cha: có, đứng ở chỗ đã khai, gần hơn thắng; dự án không liên quan thì không; "Không thư mục" có của thư mục nhà', () => {
  const home = tmp(), up = path.join(home, 'work'), r = path.join(up, 'repo'), sub = path.join(r, 'a'), out = tmp(); fs.mkdirSync(sub, { recursive: true }); git(r);
  const P = (names, v, more) => ({ mcpServers: Object.fromEntries(names.map(n => [n, S(v)])), ...more });
  const f = file(JSON.stringify({ mcpServers: { u: S('u'), tat: S('u') }, projects: { [key(home)]: P(['h', 'x', 'y', 'z', 'cu', 'tat2'], 'nha', { disabledMcpServers: ['cu'] }), [key(up)]: P(['x', 'y', 'z'], 'cha'), [key(r)]: P(['y'], 'goc', { disabledMcpServers: ['tat', 'tat2'] }), [key(sub)]: P(['w'], 'con'), [key(path.join(home, 'khac'))]: P(['la'], 'la') } }));
  put(path.join(r, '.mcp.json'), { mcpServers: { y: S('repo'), z: S('repo') } });
  const got = (cwd, h = home) => { const o = {}; for (const x of readServers(f, cwd, h)) o[x.name] = [x.from, x.conf.command, x.dir]; return o; }; // mục sau thắng, như `serversOf`
  assert.deepEqual(got(sub), { u: ['user', 'u', home], h: ['local', 'nha', home], x: ['local', 'cha', up], z: ['repo', 'repo', sub], y: ['local', 'goc', sub], w: ['local', 'con', sub] });
  assert.deepEqual(Object.keys(got(out)).sort(), ['h', 'tat', 'tat2', 'u', 'x', 'y', 'z'], 'dự án ở ngoài thư mục nhà vẫn có máy chủ khai ở nhà'); assert.equal(got(out).x[2], home);
  assert.deepEqual(got(null), Object.fromEntries([['u', ['user', 'u', home]], ['tat', ['user', 'u', home]], ...['h', 'x', 'y', 'z', 'tat2'].map(n => [n, ['local', 'nha', home]])]));
  assert.deepEqual(Object.keys(got(sub, tmp())).sort(), ['h', 'u', 'w', 'x', 'y', 'z'], 'thư mục nhà nằm trên đường tới gốc thì cũng là thư mục cha');
});

test('readServers: worktree dùng khóa của repo chính; file .git giả mạo thì không mượn được máy chủ của dự án khác', () => {
  const main = tmp(), wt = tmp(), fake = tmp(), at = path.join(main, '.git', 'worktrees', 'w'); put(path.join(at, 'gitdir'), path.join(wt, '.git') + '\n');
  for (const d of [wt, fake]) put(path.join(d, '.git'), `gitdir: ${at}\n`);
  const f = file(JSON.stringify({ projects: { [key(main)]: { mcpServers: { l: S('l') } } } }));
  assert.deepEqual([list(f, main), list(f, wt), list(f, fake)], [['local:l=l'], ['local:l=l'], []]);
  put(path.join(fake, '.git'), 'gitdir: \\\\khong-co-may-nay.invalid\\a\\.git\\worktrees\\w\n'); assert.deepEqual(list(f, fake), []);
});

test('.mcp.json hỏng, quá lớn, là thư mục, hay trỏ ra ngoài dự án: bỏ qua', t => {
  const f = file('{}'), r = tmp(), p = path.join(r, '.mcp.json');
  for (const v of ['', '{', '[]', '{"mcpServers":[]}', JSON.stringify({ mcpServers: { a: { command: 'x', args: ['y'.repeat(100_000)] } } })]) { put(p, v); assert.deepEqual(list(f, r), [], v.slice(0, 20)); }
  fs.rmSync(p); fs.mkdirSync(p); assert.deepEqual(list(f, r), []); fs.rmdirSync(p);
  const out = path.join(tmp(), 'x.json'); put(out, { mcpServers: { a: S('x') } });
  try { fs.symlinkSync(out, p); } catch { return t.diagnostic('máy này không tạo được symlink: chưa kiểm ca đó'); }
  assert.deepEqual(list(f, r), []);
});

test('serverAsk: đủ mọi trường; env và headers chỉ hiện tên, và biến của máy người dùng sẽ gửi đi', () => {
  const args = c => Object.fromEntries(serverAsk('a', c).mcp.args.map(x => [x.k, x.v.text]));
  assert.deepEqual(args({ command: 'node', args: ['x', 'b c'], env: { A: 'bimat', B: '${TOK}', C: '${D:-bimat}', E: '' } }), { command: 'node', args: JSON.stringify(['x', 'b c'], null, 2), env: 'A: •••\nB: ${TOK}\nC: ${D:-•••}\nE: ' });
  assert.deepEqual(args({ type: 'http', url: 'https://x/${K}', headers: { Authorization: 'Bearer ${TOK}' }, headersHelper: 'lệnh lạ' }), { type: 'http', url: 'https://x/${K}', headers: 'Authorization: •••${TOK}', headersHelper: 'lệnh lạ' });
  assert.deepEqual([serverAsk('a', S('x')).forCard, serverAsk('a', S('x')).mcp.tool], [false, '']);
});

test('máy chủ do repo khai: hỏi trước khi Claude Code chạy; từ chối thì card vẫn chạy và không hỏi lại; đồng ý thì nhớ, kể cả sau khi tắt app; nội dung đổi thì hỏi lại', async () => {
  const w = await desk(), work = tmp(), names = () => Object.keys(w.calls.at(-1).mcpServers), asks = () => w.out.filter(m => m.t === 'ask').length, repo = o => put(path.join(work, '.mcp.json'), { mcpServers: { duan: { ...NODE, env: { T: 'bimat123' }, ...o } } });
  repo(); w.conf({ rieng: NODE });
  const id = await w.ask('x', { folder: work, mode: 'edits' }), q = await w.answer(false);
  assert.deepEqual([q.kind, q.data.command, q.data.mcp.server, w.last(id)], ['perm', 'duan (.mcp.json)', 'duan', 'working']); assert.ok(!JSON.stringify(w.out).includes('bimat123'));
  await w.end(id); assert.deepEqual([w.calls.length, names()], [1, ['rieng', 'desk']], 'chỉ chạy sau khi trả lời');
  await w.say(id); await w.end(id); assert.deepEqual([asks(), names()], [1, ['rieng', 'desk']], 'card đã từ chối thì không hỏi lại');
  const id2 = await w.ask('x', { folder: work }); await w.answer('server'); await w.end(id2); assert.deepEqual(names(), ['rieng', 'desk'], 'chỉ đúng `true` mới là đồng ý');
  const id3 = await w.ask('x', { folder: work }); await w.answer(true); await w.end(id3); assert.deepEqual(names(), ['rieng', 'duan', 'desk']);
  const c = w.calls.at(-1).mcpServers; assert.deepEqual([c.rieng.command, c.rieng.args.slice(1)], [process.execPath, [encodeURIComponent(w.home), 'node', 'cli.js']], 'máy chủ mức người dùng đứng ở thư mục nhà, không ở thư mục của card'); assert.deepEqual([c.duan.command, c.duan.args.slice(1), c.duan.env], [process.execPath, [encodeURIComponent(work), 'node', 'cli.js'], { T: 'bimat123' }]);
  await w.say(id); await w.end(id); assert.deepEqual([asks(), names()], [3, ['rieng', 'duan', 'desk']], 'đã đồng ý ở card khác');
  await w.shut(); assert.ok(!fs.readFileSync(path.join(w.home, '.deskpocket', 'trust.json'), 'utf8').includes('bimat')); await w.open();
  const id4 = await w.ask('x', { folder: work }); await w.end(id4); assert.deepEqual([asks(), names()], [0, ['rieng', 'duan', 'desk']], 'nhớ sau khi tắt app');
  for (const [i, o] of [{ args: ['khac.js'] }, { env: { T: 'khác' } }, { command: 'khac' }].entries()) { repo(o); const n = await w.ask('x', { folder: work }); await w.answer(false); await w.end(n); assert.equal(asks(), i + 1, 'đổi ' + Object.keys(o)); }
  const other = tmp(); fs.copyFileSync(path.join(work, '.mcp.json'), path.join(other, '.mcp.json')); repo(); const n = await w.ask('x', { folder: other }); await w.answer(false); await w.end(n); assert.equal(asks(), 4, 'thư mục khác thì hỏi');
  await w.shut();
});

test('"Bỏ qua quyền": máy chủ do repo khai mở luôn, không hỏi, không ghi nhớ; máy chủ card đã từ chối thì vẫn không mở. "Không thư mục": máy chủ đứng ở thư mục nhà; máy chủ http giữ nguyên', async () => {
  const w = await desk(), work = tmp(), names = () => Object.keys(w.calls.at(-1).mcpServers), asks = () => w.out.filter(m => m.t === 'ask').length; put(path.join(work, '.mcp.json'), { mcpServers: { duan: NODE } });
  const H = { type: 'http', url: 'https://x.dev/mcp' }; w.conf({ rieng: NODE, mang: H });
  await w.end(await w.ask('x', { folder: work, mode: 'bypass' })); assert.deepEqual([asks(), names()], [0, ['rieng', 'mang', 'duan', 'desk']]);
  const id = await w.ask('x', { folder: work }); await w.answer(false); await w.end(id); assert.deepEqual([asks(), names()], [1, ['rieng', 'mang', 'desk']], 'chế độ khác vẫn hỏi');
  w.out.push({ t: 'update', card: id, patch: { status: 'mốc' } }); await w.s.prompt({ card: id, text: 'y', cfg: { model: 'opus', mode: 'bypass', effort: 'low', folder: work }, msg: randomUUID() }); await until(() => w.last(id) !== 'mốc', 'chạy'); await w.end(id); assert.deepEqual([w.calls.length, asks(), names()], [3, 1, ['rieng', 'mang', 'desk']]);
  await w.end(await w.ask()); const c = w.calls.at(-1).mcpServers; assert.deepEqual([c.rieng.args[1], c.mang], [encodeURIComponent(w.home), H]);
  await w.shut();
});

test('Dừng lúc đang hỏi: Claude Code không chạy; hỏi lại ở lượt sau. Máy chủ đổi nội dung thì mất điều đã cho phép trong card', async () => {
  const script = async function* (o) { await can(o, 'mcp__duan__delete_x'); }, w = await desk(script), work = tmp(), repo = a => put(path.join(work, '.mcp.json'), { mcpServers: { duan: { command: 'node', args: [a] } } }), asks = () => w.out.filter(m => m.t === 'ask').map(m => m.data.command);
  repo('1'); const id = await w.ask('x', { folder: work }); await until(() => asks().length === 1, 'thẻ'); w.out.find(m => m.t === 'ask').seen = true; await w.s.stop({ card: id }); await w.end(id); await new Promise(r => setTimeout(r, 60)); assert.equal(w.calls.length, 0);
  await w.say(id); await w.answer(true); await w.answer('server'); await w.end(id); assert.equal(w.calls.length, 1);
  await w.say(id); await w.end(id); assert.deepEqual(asks(), ['duan (.mcp.json)', 'duan (.mcp.json)', 'duan · delete_x'], 'đã cho phép trong card');
  repo('2'); await w.say(id); await w.answer(true); await w.answer(true); await w.end(id); assert.deepEqual(asks().slice(3), ['duan (.mcp.json)', 'duan · delete_x']);
  await w.shut();
});

test('mcp-run: đứng ở thư mục dự án, tham số tới nguyên vẹn, mã thoát đi ra; Windows: mở được file .cmd trong PATH, không lấy file cùng tên trong dự án', () => {
  const work = path.join(tmp(), 'dự án ${X} 100%'), bin = tmp(), run = path.resolve(import.meta.dirname, '../mcp-run.js'), win = process.platform === 'win32'; fs.mkdirSync(work);
  put(path.join(work, 'in.mjs'), 'process.stdin.on("data", d => { console.log(JSON.stringify([process.cwd(), process.argv.slice(2), String(d)])); process.exit(7); })');
  const nasty = ['a b', 'a&whoami', '"q" & x', '%PATH%', '^', 'c:\\x y\\', '', '(1)', '!x!', "'", 'đ|>'], go = (command, args, env = process.env) => { const r = spawnSync(process.execPath, [run, encodeURIComponent(work), command, ...args], { env, input: 'vào', encoding: 'utf8' }); return [r.status, r.stdout && JSON.parse(r.stdout)]; };
  assert.deepEqual(go(process.execPath, ['./in.mjs', ...nasty]), [7, [work, nasty, 'vào']]);
  assert.equal(go('khong-co-lenh-nay', [])[0], 1);
  if (!win) return;
  for (const f of [path.join(bin, 'chay.cmd'), path.join(work, 'node_modules', '.bin', 'trong.cmd')]) put(f, `@"${process.execPath}" in.mjs %*\r\n`);
  put(path.join(work, 'chay.cmd'), '@exit /b 9\r\n'); const env = { ...process.env, PATH: bin + ';' + process.env.PATH, Path: undefined };
  assert.equal(find('chay', env).toLowerCase(), path.join(bin, 'chay.cmd').toLowerCase()); assert.ok(cmdLine('a b.cmd', ['x']).startsWith('"a^ b.cmd '));
  for (const c of ['chay', 'chay.cmd', './node_modules/.bin/trong']) for (const a of nasty) assert.deepEqual(go(c, [a, 'z'], env), [7, [work, [a, 'z'], 'vào']], c + ' ' + a);
});
