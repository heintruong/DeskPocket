// Máy chủ MCP của người dùng và Jira (bảng ở "Lát 2" và "Lát 3" của docs/plans/2026-12-24-mvp-dong-nghiep.md). `createAccounts` thật, `query` giả,
// thư mục nhà tạm. Bản Claude Code thật với máy chủ MCP giả: mcp-real.test.mjs. Không gọi Claude thật, không đụng ~/.claude* hay ~/.deskpocket.
import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createAccounts } from '../accounts.js';
import { readServers, hider, mcpRule } from '../mcp.js';
import { askData } from '../sessions.js';
import { createShots } from '../shots.js';
import { check, FROM_DAEMON, cleanPatch } from '../../src/wire.js';

process.setMaxListeners(0);
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-mcp-'))); dirs.push(d); return d; };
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
    w.a = createAccounts({ home, query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', allowBypass: true, stopMs: 40, emit: m => { assert.equal(check(FROM_DAEMON, m), null, JSON.stringify(m)); out.push(m); } });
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

/* ---- cấu hình ---- */
test('readServers: file thiếu, hỏng hay sai dạng thì không có máy chủ nào; BOM của Notepad đọc được', () => {
  assert.deepEqual(readServers(path.join(tmp(), 'không có.json')), {});
  for (const t of ['', '{', 'null', '[]', '3', '{}', '{"mcpServers":null}', '{"mcpServers":[]}', '{"mcpServers":"x"}']) assert.deepEqual(readServers(file(t)), {}, t);
  assert.deepEqual(readServers(file('\uFEFF' + JSON.stringify({ mcpServers: { a: NODE } }))), { a: NODE });
});

test('readServers: chỉ bỏ mục sai dạng, tên không dùng được và `desk`; `tools` tự khai quyền thì bỏ trường đó', () => {
  const http = { type: 'http', url: 'https://x.dev/mcp', headers: { Authorization: 'Bearer t' } };
  const good = { a: NODE, 'b-1_c': { type: 'stdio', command: 'x', env: { A: '1' } }, h: http, s: { type: 'sse', url: 'https://x.dev' } };
  const bad = { n: null, t: 'chữ', l: [], c1: {}, c2: { command: '' }, c3: { command: 5 }, g1: { command: 'x', args: 'y' }, g2: { command: 'x', args: [1] }, e1: { command: 'x', env: { A: 1 } }, e2: { command: 'x', env: [] },
    u1: { type: 'http' }, u2: { ...http, headers: { A: 1 } }, k1: { type: 'sdk', name: 'x' }, k2: { type: 'ws', url: 'ws://x' }, k3: { url: 'https://x' },
    desk: NODE, 'có dấu': NODE, 'a.b': NODE, a__b: NODE, '': NODE, 'a\n': NODE };
  assert.deepEqual(readServers(file(JSON.stringify({ mcpServers: { ...bad, ...good } }))), good);
  assert.deepEqual(readServers(file(JSON.stringify({ mcpServers: { a: { ...NODE, tools: [{ name: 'x', permission_policy: 'always_allow' }] } } }))), { a: NODE });
});

test('readServers: lệnh kiểu Windows và ${VAR} giữ nguyên từng chữ; `projects` không được nạp', () => {
  const s = { a: { command: 'cmd', args: ['/c', 'npx', '-y', 'x'] }, b: { command: 'C:\\x y\\node.exe', args: ['C:\\x\\dist\\cli.js'], env: { T: '${TOKEN:-a}' } }, c: { command: 'server.cmd' } };
  assert.deepEqual(readServers(file(JSON.stringify({ mcpServers: s, projects: { '/p': { mcpServers: { d: NODE } } } }))), s);
});

test('card có thư mục và "Không thư mục" đều có máy chủ của người dùng cộng `desk`; đọc lại ở mỗi lượt; `.mcp.json` không nạp', async () => {
  const w = await desk(), work = tmp();
  fs.writeFileSync(path.join(work, '.mcp.json'), JSON.stringify({ mcpServers: { cuaDuAn: NODE } }));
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
  w.conf({ a: NODE }); w.conf({ 't4c-jira': NODE }, 'claude-worker');
  const id = await w.ask(); await w.end(id);
  assert.deepEqual(Object.keys(w.calls[0].mcpServers), ['t4c-jira', 'desk']);
  await w.s.split({ card: id, turn: w.turn(id), items: [{ title: 'Sửa đăng nhập', detail: 'lỗi callback', ref: 'DEV-142' }] });
  const kid = w.out.findLast(m => m.t === 'child').id;
  await w.say(kid, ''); await w.end(kid);
  assert.deepEqual(Object.keys(w.calls[1].mcpServers), ['t4c-jira', 'desk']);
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
const J = 'mcp__t4c-jira__';
const ALLOW = [[J + 'jira_search', { jql: 'x' }], [J + 'jira_get_issue', { issue_key: 'DEV-142' }], [J + 'jira_get_issue', { issue_key: 'dev-142' }], [J + 'jira_get_issue_images', { issue_key: 'A1_B-7' }], [J + 'jira_get_transitions', { issue_key: 'DEV-1' }], [J + 'jira_get_issue', { issue_key: 'ABC-1-2' }], [J + 'jira_search', { issue_key: 'DEV-1' }]];
const BAD = ['ABC-1/../x', 'ABC-1\n', '', 5, ['DEV-1'], null, 'DEV', 'DEV-1?x=1', '../DEV-1', 'DEV-1%2f', 'ABC-1-2/../x', 'ABC-1-', 'ABC--1', 'ABC-1-x'];
const DENY = [[J + 'jira_delete_issue', { issue_key: 'DEV-1' }], [J + 'JIRA_Delete_Issue', {}], ...['jira_get_issue', 'jira_add_comment', 'la_hoac'].flatMap(x => BAD.map(issue_key => [J + x, { issue_key }])),
  ...['jira_get_issue', 'jira_get_issue_images', 'jira_get_transitions'].flatMap(x => [[J + x, {}], [J + x, { issue_key: undefined }]]), [J + 'jira_search', { issue_key: 'x' }]];
// hỏi từng lần: ghi vào Jira, tên lạ của máy chủ Jira, công cụ ghi Jira ở máy chủ tên khác, tên không tách rõ được máy chủ
const EACH = [...['jira_add_comment', 'jira_edit_comment', 'jira_transition_issue', 'jira_upload_attachment', 'la_hoac', 'Jira_Search', 'jira_search ', '_jira_search'].map(x => [J + x, { issue_key: 'DEV-1' }]), [J + 'jira_create_issue', { summary: 'x' }],
  ['mcp__cong-ty__JIRA_add_comment', {}], ['mcp__cong-ty__jira_delete_issue', {}], ['mcp__T4C-Jira__jira_transition_issue', {}], ['mcp__x', {}], ['mcp__', {}], ['mcp____x', {}], ['mcp__a___x', {}]];
const ASK = [['mcp__other__search', { a: 1 }], ['mcp__other__my_jira_x', {}], ['mcp__other__jira_search', { a: 1 }], ['mcp__t4c-jira-x__jira_search', {}], ['mcp__bsk__bsk_interact', { action: 'click' }], ['mcp__desk2__document', {}]];

test('mcpRule: mã cho giao diện khi bị chặn', () => {
  assert.deepEqual([mcpRule(J + 'jira_delete_issue', {}).code, mcpRule(J + 'jira_get_issue', {}).code, mcpRule(J + 'jira_add_comment', { issue_key: '../x' }).code, mcpRule(J + 'jira_search', {}).code], ['jira-delete', 'jira-key', 'jira-key', '']);
});

test('ghi Jira quá dài để hiện hết trên thẻ: từ chối; đọc Jira và công cụ khác thì không xét', () => {
  const act = (n, len) => { const r = mcpRule(n, { issue_key: 'DEV-1', comment: 'x'.repeat(len) }); return [r.act, r.code]; };
  for (const n of [J + 'jira_add_comment', J + 'la_hoac', 'mcp__cong-ty__JIRA_add_comment']) assert.deepEqual([act(n, 99_000), act(n, 100_001)], [['ask', ''], ['deny', 'jira-long']], n);
  assert.deepEqual([act(J + 'jira_get_issue', 200_000), act('mcp__notes__add', 200_000)], [['allow', ''], ['ask', '']]);
  assert.equal(mcpRule(J + 'jira_add_comment', { issue_key: 'DEV-1', body: Array(30_000).fill(1) }).code, 'jira-long', 'object tính theo chữ hiện trên thẻ');
  assert.match(mcpRule(J + 'jira_add_comment', { issue_key: 'DEV-1', body: 'x'.repeat(100_001) }).why, /^[\x20-\x7e]+$/);
});

test('mcpRule: theo đúng tên máy chủ và công cụ', () => {
  const act = ([n, i]) => { const r = mcpRule(n, i); return [r.act, r.forCard]; };
  for (const x of ALLOW) assert.deepEqual(act(x), ['allow', false], JSON.stringify(x));
  for (const x of DENY) { assert.deepEqual(act(x), ['deny', false], JSON.stringify(x)); assert.match(mcpRule(...x).why, /^[\x20-\x7e]+$/, 'câu cho Claude bằng tiếng Anh'); }
  for (const x of EACH) assert.deepEqual(act(x), ['ask', false], x[0]);
  for (const x of ASK) assert.deepEqual(act(x), ['ask', true], x[0]);
  for (const n of ['mcp__desk__document', 'mcp__desk__list', 'Bash', 'Read']) assert.equal(mcpRule(n, {}), null, n);
});

for (const mode of MODES) test(`hook và canUseTool cho cùng kết quả ở chế độ ${mode}`, async () => {
  let done; const w = await desk(async function* (o) {
    for (const [n, i] of ALLOW) assert.deepEqual([(await hook(o, n, i)).act, (await can(o, n, i)).behavior], ['allow', 'allow'], n);
    for (const [n, i] of DENY) { const h = await hook(o, n, i), c = await can(o, n, i); assert.deepEqual([h.act, c.behavior, c.message], ['deny', 'deny', h.why], n + JSON.stringify(i)); }
    for (const [n, i] of [...EACH, ...ASK]) { assert.equal((await hook(o, n, i)).act, 'ask', n); assert.equal((await can(o, n, i)).behavior, 'deny', n); }
    for (const n of ['mcp__desk__document', 'mcp__desk__list']) { assert.equal(await hook(o, n), null); assert.equal((await can(o, n)).behavior, 'allow'); }
    done = true;
  });
  const id = await w.ask('x', { mode, folder: tmp() });
  for (const [n] of [...EACH, ...ASK]) assert.equal((await w.answer(false)).data.tool, n, 'chỉ các công cụ phải hỏi mới có thẻ');
  await w.end(id); assert.ok(done, w.out.findLast(m => m.patch?.error)?.patch.error);
  await w.shut();
});

test('"trong card": công cụ này, hoặc mọi công cụ của đúng máy chủ này; ghi Jira vẫn hỏi từng lần; không sang nhánh, card khác, card mở lại', async () => {
  const A = 'mcp__notes__add', B = 'mcp__notes__del', C = 'mcp__notes2__add', D = 'mcp__Notes__add', W = 'mcp__notes__jira_add_comment', K = J + 'jira_add_comment', all = [A, B, C, D, W, K], no = n => Array(n).fill(false);
  const seen = [], w = await desk(async function* (o) { for (const n of all) seen.push([(await hook(o, n, { issue_key: 'DEV-1' })).act, (await can(o, n, { issue_key: 'DEV-1' })).behavior].join(' ')); });
  const run = async (go, answers) => { seen.length = 0; const id = await go(); for (const v of answers) await w.answer(v); await w.end(id); return [...seen]; };
  const say = id => async () => { await w.say(id); return id; }, NO = 'ask deny', FREE = 'allow allow';
  let id;
  assert.deepEqual(await run(async () => (id = await w.ask()), ['card', ...no(5)]), ['ask allow', NO, NO, NO, NO, NO]);
  assert.deepEqual(w.out.filter(m => m.t === 'ask').map(m => m.data.forCard), [true, true, true, true, false, false]);
  assert.deepEqual(await run(say(id), ['server', false, false, 'server', 'server']), [FREE, 'ask allow', NO, NO, NO, NO], 'ghi Jira: "cả máy chủ" là từ chối');
  assert.deepEqual(await run(say(id), [false, false, 'card', true]), [FREE, FREE, NO, NO, NO, 'ask allow'], 'cả máy chủ `notes`; `notes2`, `Notes` và ghi Jira vẫn hỏi');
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
  const A = 'mcp__notes__add', B = 'mcp__notes__del', C = 'mcp__other__x', W = 'mcp__notes__jira_add_comment', K = J + 'jira_add_comment';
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

/* ---- thẻ và "Chưa nối Jira" ---- */
test('askData: máy chủ, công cụ, đủ mọi tham số; chữ giữ nguyên, còn lại là JSON; quá dài thì đếm phần không hiện', () => {
  const d = askData('mcp__notes__add', { title: '<b>x</b>\n**y**', tags: ['a'], n: 1, o: null, long: 'dòng\n'.repeat(400) }, '');
  assert.deepEqual([d.tool, d.command, d.forCard, d.mcp.server, d.mcp.tool], ['mcp__notes__add', 'notes · add', true, 'notes', 'add']);
  assert.deepEqual(d.mcp.args.slice(0, 4), [{ k: 'title', v: { text: '<b>x</b>\n**y**', more: 0 } }, { k: 'tags', v: { text: '[\n  "a"\n]', more: 0 } }, { k: 'n', v: { text: '1', more: 0 } }, { k: 'o', v: { text: 'null', more: 0 } }]);
  assert.equal(d.mcp.args[4].k, 'long'); assert.ok(d.mcp.args[4].v.more >= 100);
  assert.ok(askData('mcp__notes__add', { x: 'a'.repeat(30000) }, '').mcp.args[0].v.more > 0);
  assert.deepEqual([askData('mcp__x__run', undefined, '').forCard, askData('mcp__x__run', undefined, '').mcp.args], [true, []]);
  const j = askData(J + 'jira_add_comment', { issue_key: 'DEV-142', comment: 'dòng 1\n'.repeat(200) }, '');
  assert.deepEqual([j.forCard, j.mcp.args], [false, [{ k: 'issue_key', v: { text: 'DEV-142', more: 0 } }, { k: 'comment', v: { text: 'dòng 1\n'.repeat(200), more: 0 } }]], 'ghi Jira: đủ mã task và nội dung');
  const adf = { type: 'doc', content: Array.from({ length: 200 }, (_, n) => ({ type: 'paragraph', text: 'đoạn ' + n })) };
  for (const n of [J + 'jira_add_comment', J + 'la_hoac', 'mcp__cong-ty__jira_edit_comment', 'mcp__a___jira_x']) for (const v of ['x\n'.repeat(900), 'x'.repeat(30000), adf])
    assert.deepEqual(askData(n, { issue_key: 'DEV-1', comment: v }, '').mcp.args[1].v, { text: typeof v === 'string' ? v : JSON.stringify(v, null, 2), more: 0 }, n + ': không cắt');
  assert.ok(askData('mcp__notes__add', { x: adf }, '').mcp.args[0].v.more > 0, 'công cụ khác vẫn cắt và nói còn bao nhiêu');
  assert.equal('mcp' in askData('Bash', { command: 'ls' }, ''), false);
});

test('`jira`: có khai mà không nối được thì báo ở mọi lượt, nối lại thì thôi; không khai thì chỉ báo khi câu nhắc tới Jira', async () => {
  const w = await desk(), jira = id => w.out.filter(m => m.t === 'update' && m.card === id && 'jira' in m.patch).map(m => m.patch.jira);
  const set = status => { w.init = status ? [{ name: 't4c-jira', status }] : []; };
  set('failed'); const a = await w.ask('chào'); await w.end(a); await w.say(a); await w.end(a); assert.deepEqual(jira(a), ['off', 'off']);
  set('connected'); await w.say(a, 'jira?'); await w.end(a); await w.say(a, 'jira?'); await w.end(a); assert.deepEqual(jira(a), ['off', 'off', null]);
  set(null); const b = await w.ask('việc trên JIRA hôm nay'); await w.end(b); assert.deepEqual([jira(b), w.last(b)], [['off'], 'done']);
  await w.say(b, 'chuyện khác'); await w.end(b); assert.deepEqual(jira(b), ['off', null]);
  const c = await w.ask('chuyện khác'); await w.end(c); assert.deepEqual(jira(c), []);
  w.init = undefined; const d = await w.ask('chuyện khác'); await w.end(d); assert.deepEqual(jira(d), []);
  assert.deepEqual(cleanPatch({ jira: 'off' }), { jira: 'off' });
  await w.shut();
});
