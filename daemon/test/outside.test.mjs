// Việc gì hỏi, việc gì không, ở từng chế độ quyền, và hai công tắc tự cho phép: bảng trong docs/plans/2026-12-28-bot-hoi-quyen.md. Phép xét chữ của lệnh và đường dẫn: sessions.test.mjs. `createAccounts` thật, `query` giả, nhà tạm.
// Bản Claude Code thật: locks-real.test.mjs. Không gọi Claude thật, không đụng ~/.claude* hay ~/.deskpocket.
import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createAccounts } from '../accounts.js';
import { optionsFor } from '../sessions.js';
import { check, FROM_UI, FROM_DAEMON } from '../../src/wire.js';

process.setMaxListeners(0);
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const WIN = process.platform === 'win32', CMD = WIN ? 'PowerShell' : 'Bash';
const IN = [CMD, { command: 'npm test' }], OUT = [CMD, { command: 'docker ps', ...(WIN ? {} : { dangerouslyDisableSandbox: true }) }], FAR = [CMD, { command: WIN ? 'Get-Content C:\\Windows\\win.ini' : 'cat /etc/hosts' }];
const RM = [CMD, { command: 'rm -rf build' }], RMOUT = [CMD, { command: 'rm -rf /x', ...(WIN ? {} : { dangerouslyDisableSandbox: true }) }], CAT = [CMD, { command: 'cat .env' }];
const MCP = ['mcp__notes__add', { a: 1 }], DEL = ['mcp__notes__delete_note', {}], ODD = ['mcp__a___x', {}], ODDDEL = ['mcp__a___delete', {}], EDIT = ['Edit', { file_path: 'a.txt', old_string: 'a', new_string: 'b' }];
const WEB = ['WebSearch', { query: 'tin mới' }], FETCH = ['WebFetch', { url: 'https://example.com' }], ENV = ['Read', { file_path: '.env' }], KEYS = ['Grep', { pattern: 'x', path: '~/.ssh' }], AWAY = ['Read', { file_path: path.join(os.tmpdir(), 'x', 'README.md') }], GLOB = ['Glob', { pattern: '**/*.md', path: os.tmpdir() }];

/** Một nhà tạm, mỗi card đứng chờ: `call(card, tool)` là Claude gọi công cụ, trả 'chạy' (không hỏi), hoặc thẻ đang mở `{data, answer, done}`. */
async function desk(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-out-'))), work = path.join(root, 'repo'), out = [], opts = [], ends = [];
  fs.mkdirSync(work); fs.mkdirSync(path.join(root, 'home')); fs.writeFileSync(path.join(work, 'a.txt'), 'a');
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [{ value: 'opus', displayName: 'Opus' }] };
    const it = (async function* () {
      await prompt[Symbol.asyncIterator]().next();
      yield { type: 'system', subtype: 'init', session_id: randomUUID() };
      opts.push(options); await new Promise(r => { ends.push(r); options.abortController.signal.addEventListener('abort', r); });
      yield { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
    })();
    return Object.assign(it, { interrupt: async () => {}, setPermissionMode: async () => {}, getContextUsage: async () => ({ percentage: 1 }) });
  };
  const a = createAccounts({ home: path.join(root, 'home'), query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', stopMs: 40, emit: m => { assert.equal(check(FROM_DAEMON, m), null); out.push(m); } });
  t.after(async () => { ends.forEach(f => f()); a.disconnectAll(); await a.idle(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  await a.play();
  const w = { a, out, work, finish: () => ends.splice(0).forEach(f => f()), auto: (cmd, mcp) => a.handle.auto({ cmd, mcp }) };
  w.card = async (mode = 'ask', folder = work) => {
    const n = opts.length; assert.deepEqual(await a.of('claude').ask({ text: 'x', cfg: { model: 'opus', mode, effort: 'low', folder }, msg: randomUUID() }), { ok: true });
    const id = out.findLast(m => m.t === 'root').id; await until(() => opts.length > n, 'lượt chạy'); return { id, o: opts[n], mode };
  };
  w.call = async (c, [tool, input], id = randomUUID()) => {
    const signal = new AbortController().signal, pm = { ask: 'default', edits: 'acceptEdits', plan: 'plan', bypass: 'bypassPermissions' }[c.mode]; let act = null;
    for (const h of c.o.hooks.PreToolUse) if (new RegExp(`^(?:${h.matcher})$`).test(tool)) for (const f of h.hooks) act = (await f({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, permission_mode: pm }, id, { signal }))?.hookSpecificOutput?.permissionDecision ?? act;
    if (act === 'allow' && input.dangerouslyDisableSandbox) act = 'ask'; // Claude Code vẫn gọi canUseTool (đo ở locks-real.test.mjs)
    if (act === 'allow' || (act === null && c.mode === 'bypass')) return 'chạy'; // như Claude Code: hook cho phép, hoặc "Bỏ qua hỏi quyền", thì không gọi canUseTool
    const n = out.length, res = c.o.canUseTool(tool, input, { signal, toolUseID: id }); let r; res.then(x => { r = x.behavior === 'allow' ? 'chạy' : 'chặn'; });
    await until(() => r || out.slice(n).some(m => m.t === 'ask' && m.card === c.id), 'thẻ hoặc kết quả');
    if (r) return r;
    const m = out.findLast(x => x.t === 'ask' && x.card === c.id);
    return { data: m.data, done: res.then(x => x.behavior === 'allow' ? 'chạy' : 'chặn'), answer: async v => { await a.of('claude').answer({ ask: m.ask, value: v }); return (await res).behavior === 'allow' ? 'chạy' : 'chặn'; } };
  };
  /** Hỏi rồi bị từ chối: 'hỏi'. */
  w.asks = async (c, x) => { const r = await w.call(c, x); if (r === 'chạy' || r === 'chặn') return r; assert.equal(await r.answer(false), 'chặn'); return 'hỏi'; };
  return w;
}

const FREE = { IN, FAR, OUT, MCP, ODD, WEB, FETCH }, READ = { AWAY, GLOB }, RISK = { RM, RMOUT, CAT, DEL, ODDDEL, ENV, KEYS };
for (const mode of ['ask', 'edits', 'plan', 'bypass']) test(`chế độ ${mode}: chỉ việc nguy hiểm mới hỏi, Plan mode như cũ, "Bỏ qua quyền" không hỏi gì`, async t => {
  const w = await desk(t), c = await w.card(mode), all = async o => { for (const k in o) o[k] = await w.asks(c, o[k]); return o; }, same = (o, v) => Object.fromEntries(Object.keys(o).map(k => [k, v]));
  assert.deepEqual(await all({ ...READ }), same(READ, 'chạy'));
  assert.deepEqual(await all({ ...FREE }), same(FREE, mode === 'plan' ? 'hỏi' : 'chạy'));
  assert.deepEqual(await all({ ...RISK }), same(RISK, mode === 'bypass' ? 'chạy' : 'hỏi'));
  if (mode === 'ask') assert.equal(await w.asks(c, EDIT), 'hỏi'); // các chế độ khác: Claude Code tự quyết
  if (mode === 'bypass') { const s = { signal: new AbortController().signal, toolUseID: 'z' }; assert.equal((await c.o.canUseTool(...EDIT, s)).behavior, 'allow', 'chỗ mà chính Claude Code còn hỏi, như .git, .claude'); }
});

test('lệnh nguy hiểm: thẻ nói rõ khi ra ngoài sandbox; "cả card" phủ mọi lệnh của card đó, không gồm công cụ khác; trả lời lạ là từ chối; Plan mode không có nút', async t => {
  const w = await desk(t), c = await w.card();
  for (const v of ['server', 'CARD', 1, {}, ['card']]) assert.equal(await (await w.call(c, RM)).answer(v), 'chặn', JSON.stringify(v));
  const out = await w.call(c, RMOUT); assert.deepEqual([out.data.command, out.data.outside, out.data.forCard], ['rm -rf /x', WIN ? undefined : true, true]); assert.equal(await out.answer(true), 'chạy'); assert.equal(await w.asks(c, RMOUT), 'hỏi', '"Cho phép" thường chỉ cho một lần');
  const r = await w.call(c, RM); assert.deepEqual(r.data, { tool: CMD, command: 'rm -rf build', forCard: true }); assert.equal(await r.answer('card'), 'chạy');
  assert.deepEqual([await w.call(c, RM), await w.call(c, RMOUT), await w.call(c, CAT), await w.asks(c, DEL), await w.asks(c, ENV), await w.asks(c, EDIT)], ['chạy', 'chạy', 'chạy', 'hỏi', 'hỏi', 'hỏi']);
  const d = await w.card('ask', path.join(w.work, '..', 'home')); assert.equal(await w.asks(d, RM), 'hỏi', 'card khác vẫn hỏi');
  const p = await w.card('plan'), q = await w.call(p, RM); assert.equal(q.data.forCard, undefined); assert.equal(await q.answer('card'), 'chặn');
});

test('đọc file có tên riêng tư: "cả card" phủ mọi lần đọc như vậy ở card đó, cả Plan mode; không gồm lệnh', async t => {
  for (const mode of ['ask', 'plan']) {
    const w = await desk(t), c = await w.card(mode), r = await w.call(c, ENV); assert.deepEqual(r.data, { tool: 'Read', command: '.env', forCard: true }); assert.equal(await r.answer('card'), 'chạy');
    assert.deepEqual([await w.call(c, ENV), await w.call(c, KEYS), await w.asks(c, CAT)], ['chạy', 'chạy', 'hỏi'], mode);
    const d = await w.card(mode, path.join(w.work, '..', 'home')); assert.equal(await w.asks(d, ENV), 'hỏi');
  }
});

test('Plan mode: tìm web, mở trang cho phép một lần cho cả card thì thôi hỏi đúng công cụ đó; sửa file không có lựa chọn này', async t => {
  const w = await desk(t), c = await w.card('plan'), r = await w.call(c, WEB); assert.deepEqual(r.data, { tool: 'WebSearch', command: 'tin mới', forCard: true }); assert.equal(await r.answer('card'), 'chạy');
  assert.deepEqual([await w.call(c, WEB), await w.asks(c, FETCH), await w.asks(c, IN)], ['chạy', 'hỏi', 'hỏi']);
  const d = await w.card(), e = await w.call(d, EDIT); assert.equal(e.data.forCard, undefined); assert.equal(await e.answer('card'), 'chặn');
});

test('công tắc: mỗi cái chỉ phủ phần của nó, cho mọi card, có tác dụng ngay cả khi tắt; tên MCP không tách rõ mà nói là xóa thì vẫn hỏi', async t => {
  const w = await desk(t), c = await w.card(), all = async () => [await w.asks(c, RM), await w.asks(c, RMOUT), await w.asks(c, DEL), await w.asks(c, ODDDEL), await w.asks(c, EDIT), await w.asks(c, ENV)];
  await w.auto(true, false); assert.deepEqual(await all(), ['chạy', 'chạy', 'hỏi', 'hỏi', 'hỏi', 'hỏi']);
  await w.auto(false, true); assert.deepEqual(await all(), ['hỏi', 'hỏi', 'chạy', 'hỏi', 'hỏi', 'hỏi']);
  await w.auto(true, true); assert.deepEqual(await all(), ['chạy', 'chạy', 'chạy', 'hỏi', 'hỏi', 'hỏi']);
  await w.auto(false, false); assert.deepEqual(await all(), Array(6).fill('hỏi'));
  for (const v of ['true', 1, {}, null]) { await w.auto(v, v); assert.deepEqual((await all()).slice(0, 3), ['hỏi', 'hỏi', 'hỏi'], JSON.stringify(v)); }
  assert.equal(check(FROM_UI, { t: 'auto', req: 1, cmd: true, mcp: false }), null); assert.ok(check(FROM_UI, { t: 'auto', req: 1, cmd: true }));
});

test('câu hỏi lựa chọn và kế hoạch vẫn tới người dùng khi hai công tắc đều bật, và ở "Bỏ qua quyền"', async t => {
  const w = await desk(t), c = await w.card('plan'), b = await w.card('bypass', path.join(w.work, '..', 'home')); await w.auto(true, true);
  const Q = { questions: [{ question: 'A hay B?', header: 'x', multiSelect: false, options: [{ label: 'A', description: '' }, { label: 'B', description: '' }] }] }, q = await w.call(c, ['AskUserQuestion', Q]);
  assert.equal(q.data.question, 'A hay B?'); await q.answer('A');
  const r = b.o.canUseTool('AskUserQuestion', Q, { signal: new AbortController().signal, toolUseID: 'q' }); await until(() => w.out.some(m => m.t === 'ask' && m.card === b.id), 'câu hỏi'); await w.a.of('claude').answer({ ask: w.out.findLast(m => m.t === 'ask').ask, value: 'B' }); assert.deepEqual((await r).updatedInput.answers, { 'A hay B?': 'B' });
  const p = await w.call(c, ['ExitPlanMode', { plan: '# Làm' }]); assert.equal(p.data.plan, '# Làm'); await p.answer({ ok: false });
});

test('Plan mode: công tắc và "mọi lệnh trong card" không có tác dụng', async t => {
  const w = await desk(t), c = await w.card('plan'); await w.auto(true, true);
  assert.deepEqual([await w.asks(c, IN), await w.asks(c, OUT), await w.asks(c, MCP)], ['hỏi', 'hỏi', 'hỏi']);
});

test('bật lúc đang có thẻ chờ: thẻ được cho phép luôn, kể cả thẻ xếp hàng; thẻ loại khác vẫn chờ', async t => {
  const w = await desk(t), c = await w.card(), a = await w.call(c, RMOUT);
  const o = { signal: new AbortController().signal, toolUseID: 'z' }, b = c.o.canUseTool(...RM, o), m = c.o.canUseTool(...DEL, o);
  await w.auto(true, false); assert.equal(await a.done, 'chạy'); assert.equal((await b).behavior, 'allow');
  await until(() => w.out.findLast(x => x.t === 'ask').data.tool === DEL[0], 'thẻ MCP'); await w.auto(true, true); assert.equal((await m).behavior, 'allow');
});

test('lệnh không hỏi mà đổi file thì Thành quả vẫn có file đó', async t => {
  const w = await desk(t), c = await w.card(), id = randomUUID();
  assert.equal(await w.call(c, OUT, id), 'chạy'); fs.writeFileSync(path.join(w.work, 'moi.txt'), 'mới');
  const n = w.out.length; w.finish(); await until(() => w.out.slice(n).some(m => m.t === 'update' && m.patch.changes?.some(x => x.path === 'moi.txt')), 'moi.txt trong Thành quả');
});

test('trang mất kết nối: hai công tắc về tắt', async t => {
  const w = await desk(t); await w.auto(true, true); w.a.disconnectAll();
  const c = await w.card(); assert.deepEqual([await w.asks(c, RM), await w.asks(c, DEL)], ['hỏi', 'hỏi']);
});

test('card "Không thư mục" không có lệnh', () => assert.deepEqual(optionsFor({ cwd: os.tmpdir(), folder: false }, { mode: 'ask' }).tools, ['AskUserQuestion', 'ToolSearch']));

test('sửa hay đọc file phụ của skill dự án qua đường dẫn dựng: thẻ hiện file thật, không báo ở ngoài thư mục; việc sửa vẫn chạy với đường dẫn Claude viết', async t => {
  const w = await desk(t), S = (...p) => path.join(w.work, '.claude/skills/a', ...p); fs.mkdirSync(S('ref'), { recursive: true }); for (const f of ['SKILL.md', 'ref/phu.md', 'ref/.env']) fs.writeFileSync(S(f), 'x');
  const c = await w.card(), at = path.join(c.o.projectConfigRoot, '.claude/skills/a/ref'), input = { file_path: path.join(at, 'phu.md'), old_string: 'x', new_string: 'y' };
  const e = await w.call(c, ['Edit', input]); assert.deepEqual([e.data.command, e.data.change.outside], [S('ref/phu.md'), undefined]); await e.answer(true); assert.equal(await e.done, 'chạy');
  const r = await w.call(c, ['Read', { file_path: path.join(at, '.env') }]); assert.equal(r.data.command, S('ref/.env')); await r.answer(false);
});
