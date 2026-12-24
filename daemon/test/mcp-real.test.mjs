// Đường MCP thật: bản Claude Code đi kèm SDK mở máy chủ MCP giả (fixtures/mcp-server.mjs), model là một API giả trên localhost.
// Không gọi Claude thật. Kiểm ở "Bỏ qua hỏi quyền", chế độ duy nhất mà `canUseTool` không được gọi, nên hook là lớp duy nhất.
import { envOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { query } from '../node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs';
import { createAccounts } from '../accounts.js';
import { api } from './fixtures/fake-api.mjs';

const until = async (f, what) => { const end = Date.now() + 40_000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 10)); } };
const FIX = fileURLToPath(new URL('./fixtures/mcp-server.mjs', import.meta.url));

test('Claude Code thật, "Bỏ qua hỏi quyền": đọc Jira chạy luôn, ghi Jira và mã sai không tới máy chủ, máy chủ khác phải hỏi, máy chủ hỏng không làm hỏng lượt', { timeout: 60_000 }, async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-real-'))), home = path.join(root, 'home'), work = path.join(root, 'repo'), note = n => path.join(root, n + '.log'), out = [];
  fs.mkdirSync(home); fs.mkdirSync(work); fs.mkdirSync(path.join(root, 'tmp'));
  const model = await api([['mcp__t4c-jira__jira_search', { jql: 'x' }], ['mcp__t4c-jira__jira_add_comment', { issue_key: 'DEV-1' }], ['mcp__t4c-jira__jira_get_issue', { issue_key: 'DEV-1/../2' }], ['mcp__t4c-jira__jira_get_issue', { issue_key: 'DEV-1' }],
    ['mcp__notes__add', { a: 1 }], ['mcp__notes__add', { a: 2 }], ['mcp__notes__del', {}], ['mcp__notes__add', { a: 3 }]]);
  const server = (name, tools) => ({ command: process.execPath, args: [FIX, note(name), tools], env: { FAKE_TOKEN: '${DP_REAL_TOK}' } });
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { 't4c-jira': server('jira', 'jira_search,jira_get_issue,jira_add_comment'), notes: server('notes', 'add,del'), hong: { command: path.join(root, 'không có') }, xau: null } }));
  const env = { ...envOf(home, path.join(root, 'tmp')), DP_REAL_TOK: 'tokenABC123', ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const a = createAccounts({ home, query: x => query({ ...x, options: { ...x.options, env } }), spawn() { throw new Error('không được chạy'); }, claude: '/claude', allowBypass: true, emit: m => out.push(m) });
  t.after(async () => { a.disconnectAll(); await a.idle(); model.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  await a.play();
  assert.deepEqual(await a.of('claude').ask({ text: 'x', cfg: { model: 'haiku', mode: 'bypass', effort: 'low', folder: work }, msg: randomUUID() }), { ok: true });
  for (const [i, value] of ['card', false].entries()) { await until(() => out.filter(m => m.t === 'ask').length > i || out.some(m => m.patch?.error), 'thẻ ' + i); const q = out.filter(m => m.t === 'ask')[i]; assert.ok(q, out.find(m => m.patch?.error)?.patch.error); await a.of('claude').answer({ ask: q.ask, value }); }
  await until(() => out.some(m => ['done', 'error'].includes(m.patch?.status)), 'xong lượt');
  assert.equal(out.findLast(m => m.patch?.status).patch.status, 'done', out.findLast(m => m.patch?.error)?.patch.error);
  const did = n => fs.readFileSync(note(n), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(did('jira').filter(x => x.call).map(x => [x.call.name, x.call.arguments]), [['jira_search', { jql: 'x' }], ['jira_get_issue', { issue_key: 'DEV-1' }]]);
  assert.deepEqual(did('notes').filter(x => x.call).map(x => [x.call.name, x.call.arguments]), [['add', { a: 1 }], ['add', { a: 2 }], ['add', { a: 3 }]]);
  assert.equal(did('jira')[0].start.env, 'tokenABC123', '${VAR} do Claude Code khai triển');
  assert.ok(!did('jira')[0].start.cwd.startsWith(work), 'máy chủ không đứng trong repo: `npx` không nhặt được gói của một repo lạ');
  assert.deepEqual(out.filter(m => m.t === 'ask').map(m => [m.data.command, m.data.forCard]), [['notes · add', true], ['notes · del', true]]);
  for (const n of ['mcp__t4c-jira__jira_search', 'mcp__notes__add', 'mcp__desk__list']) assert.ok(model.seen[0].includes(n), n + ' có ngay ở câu đầu');
  assert.ok(!JSON.stringify(out).includes('tokenABC123'));
  assert.ok(!out.some(m => m.patch && 'jira' in m.patch), 'Jira đã nối: không báo gì');
});
