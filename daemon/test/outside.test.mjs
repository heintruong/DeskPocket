// Lệnh chạy ngoài sandbox và hai công tắc tự cho phép: mỗi dòng của bảng trong docs/plans/2026-12-27-khong-cai-tay.md. `createAccounts` thật, `query` giả, nhà tạm.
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
const IN = [CMD, { command: 'npm test' }], OUT = [CMD, { command: 'docker ps', ...(WIN ? {} : { dangerouslyDisableSandbox: true }) }];
const MCP = ['mcp__notes__add', { a: 1 }], ODD = ['mcp__a___x', {}], EDIT = ['Edit', { file_path: 'a.txt', old_string: 'a', new_string: 'b' }];

/** Một nhà tạm, mỗi card đứng chờ: `call(card, tool)` là Claude gọi công cụ, trả 'chạy' (không hỏi), hoặc thẻ đang mở `{data, answer, done}`. */
async function desk(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-out-'))), work = path.join(root, 'repo'), out = [], opts = [], ends = [];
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
  const a = createAccounts({ home: path.join(root, 'home'), query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', allowBypass: true, stopMs: 40, emit: m => { assert.equal(check(FROM_DAEMON, m), null); out.push(m); } });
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

test('chưa bật gì: lệnh ra ngoài thì hỏi ở mọi chế độ, thẻ nói rõ; từ chối thì chặn', async t => {
  for (const mode of ['ask', 'edits', 'plan', 'bypass']) {
    const w = await desk(t), c = await w.card(mode), r = await w.call(c, OUT);
    assert.notEqual(r, 'chạy', mode);
    assert.deepEqual([r.data.command, r.data.outside, r.data.forCard], ['docker ps', WIN ? undefined : true, mode === 'plan' ? undefined : true], mode);
    assert.equal(await r.answer(false), 'chặn'); assert.equal(await w.asks(c, OUT), 'hỏi', 'từ chối rồi thì lần sau vẫn hỏi');
  }
});

test('lệnh thường (macOS, Linux): "cả card" chỉ phủ lệnh trong sandbox không chạm ra ngoài thư mục; trả lời lạ là từ chối; Plan mode không có nút', { skip: WIN }, async t => {
  const w = await desk(t), c = await w.card(), FAR = ['Bash', { command: 'cat /etc/hosts' }];
  for (const v of ['server', 'CARD', 1, {}, ['card']]) assert.equal(await (await w.call(c, IN)).answer(v), 'chặn', JSON.stringify(v));
  const r = await w.call(c, IN); assert.deepEqual(r.data, { tool: 'Bash', command: 'npm test', forCard: true }); assert.equal(await r.answer('card'), 'chạy');
  assert.deepEqual([await w.call(c, IN), await w.asks(c, OUT), await w.asks(c, FAR), await w.asks(c, MCP), await w.asks(c, EDIT)], ['chạy', 'hỏi', 'hỏi', 'hỏi', 'hỏi']);
  const d = await w.card('ask', path.join(w.work, '..', 'home')); assert.equal(await w.asks(d, IN), 'hỏi', 'card khác vẫn hỏi');
  const p = await w.card('plan'), q = await w.call(p, IN); assert.equal(q.data.forCard, undefined); assert.equal(await q.answer('card'), 'chặn');
});

test('công cụ khác (tìm web, mở trang): cho phép một lần cho cả card thì thôi hỏi đúng công cụ đó, ở card đó; sửa file không có lựa chọn này', async t => {
  const w = await desk(t), c = await w.card(), WEB = ['WebSearch', { query: 'tin mới' }], FETCH = ['WebFetch', { url: 'https://example.com' }];
  const r = await w.call(c, WEB); assert.deepEqual(r.data, { tool: 'WebSearch', command: 'tin mới', forCard: true });
  assert.equal(await r.answer(true), 'chạy'); assert.equal(await w.asks(c, WEB), 'hỏi', '"Cho phép" thường chỉ cho một lần');
  assert.equal(await (await w.call(c, WEB)).answer('card'), 'chạy');
  assert.deepEqual([await w.call(c, WEB), await w.asks(c, FETCH), await w.asks(c, IN), await w.asks(c, EDIT)], ['chạy', 'hỏi', 'hỏi', 'hỏi']);
  const e = await w.call(c, EDIT); assert.equal(e.data.forCard, undefined); assert.equal(await e.answer('card'), 'chặn');
  const d = await w.card('plan'); assert.equal(await (await w.call(d, WEB)).answer('card'), 'chạy'); assert.equal(await w.call(d, WEB), 'chạy', 'tìm web là đọc: Plan mode cũng nhớ');
});

test('"mọi lệnh trong card": lệnh trong và ngoài sandbox thôi hỏi, chỉ ở card đó, không gồm công cụ khác', async t => {
  const w = await desk(t), c = await w.card();
  assert.equal(await (await w.call(c, OUT)).answer('card'), 'chạy');
  assert.deepEqual([await w.call(c, OUT), await w.call(c, IN), await w.asks(c, MCP), await w.asks(c, EDIT)], ['chạy', 'chạy', 'hỏi', 'hỏi']);
  const d = await w.card('ask', path.join(w.work, '..', 'home')); assert.equal(await w.asks(d, OUT), 'hỏi');
});

test('công tắc: mỗi cái chỉ phủ phần của nó, cho mọi card, có tác dụng ngay cả khi tắt; tên MCP không tách rõ thì vẫn hỏi', async t => {
  const w = await desk(t), c = await w.card(), all = async () => [await w.asks(c, IN), await w.asks(c, OUT), await w.asks(c, MCP), await w.asks(c, ODD), await w.asks(c, EDIT)];
  await w.auto(true, false); assert.deepEqual(await all(), ['chạy', 'chạy', 'hỏi', 'hỏi', 'hỏi']);
  await w.auto(false, true); assert.deepEqual(await all(), ['hỏi', 'hỏi', 'chạy', 'hỏi', 'hỏi']);
  await w.auto(true, true); assert.deepEqual(await all(), ['chạy', 'chạy', 'chạy', 'hỏi', 'hỏi']);
  await w.auto(false, false); assert.deepEqual(await all(), ['hỏi', 'hỏi', 'hỏi', 'hỏi', 'hỏi']);
  for (const v of ['true', 1, {}, null]) { await w.auto(v, v); assert.deepEqual((await all()).slice(0, 3), ['hỏi', 'hỏi', 'hỏi'], JSON.stringify(v)); }
  assert.equal(check(FROM_UI, { t: 'auto', req: 1, cmd: true, mcp: false }), null); assert.ok(check(FROM_UI, { t: 'auto', req: 1, cmd: true }));
});

test('câu hỏi lựa chọn và kế hoạch vẫn tới người dùng khi hai công tắc đều bật', async t => {
  const w = await desk(t), c = await w.card('plan'); await w.auto(true, true);
  const q = await w.call(c, ['AskUserQuestion', { questions: [{ question: 'A hay B?', header: 'x', multiSelect: false, options: [{ label: 'A', description: '' }, { label: 'B', description: '' }] }] }]);
  assert.equal(q.data.question, 'A hay B?'); await q.answer('A');
  const p = await w.call(c, ['ExitPlanMode', { plan: '# Làm' }]); assert.equal(p.data.plan, '# Làm'); await p.answer({ ok: false });
});

test('Plan mode: công tắc và "mọi lệnh trong card" không có tác dụng', async t => {
  const w = await desk(t), c = await w.card('plan'); await w.auto(true, true);
  assert.deepEqual([await w.asks(c, IN), await w.asks(c, OUT), await w.asks(c, MCP)], ['hỏi', 'hỏi', 'hỏi']);
});

test('bật lúc đang có thẻ chờ: thẻ được cho phép luôn, kể cả thẻ xếp hàng; thẻ loại khác vẫn chờ', async t => {
  const w = await desk(t), c = await w.card(), a = await w.call(c, OUT);
  const o = { signal: new AbortController().signal, toolUseID: 'z' }, b = c.o.canUseTool(...IN, o), m = c.o.canUseTool(...MCP, o);
  await w.auto(true, false); assert.equal(await a.done, 'chạy'); assert.equal((await b).behavior, 'allow');
  await until(() => w.out.findLast(x => x.t === 'ask').data.tool === MCP[0], 'thẻ MCP'); await w.auto(true, true); assert.equal((await m).behavior, 'allow');
});

test('lệnh được tự cho phép đổi file thì Thành quả vẫn có file đó', async t => {
  const w = await desk(t), c = await w.card(), id = randomUUID(); await w.auto(true, false);
  assert.equal(await w.call(c, OUT, id), 'chạy'); fs.writeFileSync(path.join(w.work, 'moi.txt'), 'mới');
  const n = w.out.length; w.finish(); await until(() => w.out.slice(n).some(m => m.t === 'update' && m.patch.changes?.some(x => x.path === 'moi.txt')), 'moi.txt trong Thành quả');
});

test('trang mất kết nối: hai công tắc về tắt', async t => {
  const w = await desk(t); await w.auto(true, true); w.a.disconnectAll();
  const c = await w.card(); assert.deepEqual([await w.asks(c, OUT), await w.asks(c, MCP)], ['hỏi', 'hỏi']);
});

test('card "Không thư mục" không có lệnh', () => assert.deepEqual(optionsFor({ cwd: os.tmpdir(), folder: false }, { mode: 'ask' }).tools, ['AskUserQuestion', 'ToolSearch']));
