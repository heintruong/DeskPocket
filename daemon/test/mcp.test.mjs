// Máy chủ MCP của người dùng và Jira (bảng ở "Lát 2" của docs/plans/2026-12-24-mvp-dong-nghiep.md). `createAccounts` thật, `query` giả,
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
const DENY = [...['jira_add_comment', 'jira_transition_issue', 'jira_download_attachment', 'jira_delete_issue', 'la_hoac', 'Jira_Search', 'jira_search ', '_jira_search'].map(x => [J + x, { issue_key: 'DEV-1' }]),
  ...['ABC-1/../x', 'ABC-1\n', '', 5, ['DEV-1'], null, 'DEV', 'DEV-1?x=1', '../DEV-1', 'DEV-1%2f', 'ABC-1-2/../x', 'ABC-1-', 'ABC--1', 'ABC-1-x', undefined].map(issue_key => [J + 'jira_get_issue', { issue_key }]),
  ...['jira_get_issue', 'jira_get_issue_images', 'jira_get_transitions'].map(x => [J + x, {}]), [J + 'jira_search', { issue_key: 'x' }]];
const EACH = [['mcp__bsk__browser_navigate', { url: 'x' }], ['mcp__x', {}], ['mcp__other__jira_search', { a: 1 }], ['mcp__t4c-jira-x__jira_search', {}], ['mcp__T4C-Jira__jira_search', {}], ['mcp__cong-ty__JIRA_add_comment', {}], ['mcp__web__bsk_click', {}], ['mcp__web__Bsk_run', {}]];
const ASK = [['mcp__other__search', { a: 1 }], ['mcp__other__my_jira_x', {}], ['mcp__bsk2__run', {}], ['mcp__desk2__document', {}]];

test('mcpRule: mã cho giao diện khi bị chặn', () => {
  assert.deepEqual([mcpRule(J + 'jira_add_comment', {}).code, mcpRule(J + 'jira_get_issue', {}).code, mcpRule(J + 'jira_search', {}).code], ['jira-write', 'jira-key', '']);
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

test('"cả card": đúng công cụ đó, đúng card đó; không sang nhánh, card khác, card mở lại; bsk thì "cả card" là từ chối', async () => {
  const seen = [], A = 'mcp__notes__add', B = 'mcp__notes__del', S = 'mcp__bsk__run';
  const w = await desk(async function* (o) { for (const n of [A, B, S]) seen.push([n, (await hook(o, n)).act, (await can(o, n)).behavior]); });
  const run = async (go, answers) => { seen.length = 0; const id = await go(); for (const v of answers) await w.answer(v); await w.end(id); return seen.map(x => x.slice(1).join(' ')); };
  let id;
  assert.deepEqual(await run(async () => (id = await w.ask()), ['card', true, 'card']), ['ask allow', 'ask allow', 'ask deny']);
  assert.deepEqual(w.out.filter(m => m.t === 'ask').map(m => m.data.forCard), [true, true, false]);
  assert.deepEqual(await run(async () => { await w.say(id); return id; }, [false, false]), ['allow allow', 'ask deny', 'ask deny'], 'lượt sau của card');
  await w.s.split({ card: id, turn: w.turn(id), items: [] });
  const kid = w.out.findLast(m => m.t === 'child').id;
  assert.deepEqual(await run(async () => { await w.say(kid); return kid; }, [false, false, false]), ['ask deny', 'ask deny', 'ask deny'], 'nhánh');
  assert.deepEqual(await run(() => w.ask(), ['lạ', 1, 'true']), ['ask deny', 'ask deny', 'ask deny'], 'card khác; câu trả lời lạ là từ chối');
  await w.shut();
  // file lưu không cấp quyền, kể cả khi bị sửa
  const f = path.join(w.home, '.deskpocket', 'desk-claude.json'), d = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const c of d.cards) Object.assign(c, { granted: [A, B, S], cfg: { ...c.cfg, granted: [A] } });
  fs.writeFileSync(f, JSON.stringify(d));
  await w.open();
  assert.deepEqual(await run(async () => { await w.say(id); return id; }, [false, false, false]), ['ask deny', 'ask deny', 'ask deny'], 'card mở lại');
  await w.shut();
});

/* ---- thẻ và "Chưa nối Jira" ---- */
test('askData: máy chủ, công cụ, đủ mọi tham số; chữ giữ nguyên, còn lại là JSON; quá dài thì đếm phần không hiện', () => {
  const d = askData('mcp__notes__add', { title: '<b>x</b>\n**y**', tags: ['a'], n: 1, o: null, long: 'dòng\n'.repeat(400) }, '');
  assert.deepEqual([d.tool, d.command, d.forCard, d.mcp.server, d.mcp.tool], ['mcp__notes__add', 'notes · add', true, 'notes', 'add']);
  assert.deepEqual(d.mcp.args.slice(0, 4), [{ k: 'title', v: { text: '<b>x</b>\n**y**', more: 0 } }, { k: 'tags', v: { text: '[\n  "a"\n]', more: 0 } }, { k: 'n', v: { text: '1', more: 0 } }, { k: 'o', v: { text: 'null', more: 0 } }]);
  assert.equal(d.mcp.args[4].k, 'long'); assert.ok(d.mcp.args[4].v.more >= 100);
  assert.ok(askData('mcp__notes__add', { x: 'a'.repeat(30000) }, '').mcp.args[0].v.more > 0);
  assert.deepEqual([askData('mcp__bsk__run', undefined, '').forCard, askData('mcp__bsk__run', undefined, '').mcp.args], [false, []]);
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
