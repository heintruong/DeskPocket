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
import http from 'node:http';
import { spawn } from 'node:child_process';
import { query } from '../node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs';
import { createAccounts } from '../accounts.js';
import { api } from './fixtures/fake-api.mjs';

const until = async (f, what) => { const end = Date.now() + 40_000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 10)); } };
// Windows: file vừa đóng có thể còn bị giữ một lúc. Thử lại khoảng 5 giây mà không chặn vòng lặp sự kiện; vẫn không xóa được thì bài hỏng
const clean = root => fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const FIX = fileURLToPath(new URL('./fixtures/mcp-server.mjs', import.meta.url));

test('Claude Code thật, "Bỏ qua hỏi quyền": đọc Jira chạy luôn, xóa và mã sai không tới máy chủ, ghi Jira và máy chủ khác phải hỏi, ảnh về tới bàn, máy chủ hỏng không làm hỏng lượt', { timeout: 60_000 }, async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-real-'))), home = path.join(root, 'home'), work = path.join(root, 'repo'), note = n => path.join(root, n + '.log'), out = [];
  fs.mkdirSync(home); fs.mkdirSync(work); fs.mkdirSync(path.join(root, 'tmp'));
  const model = await api([['mcp__t4c-jira__jira_search', { jql: 'x' }], ['mcp__t4c-jira__jira_delete_issue', { issue_key: 'DEV-1' }], ['mcp__t4c-jira__jira_get_issue', { issue_key: 'DEV-1/../2' }], ['mcp__t4c-jira__jira_get_issue', { issue_key: 'DEV-1', image: PNG }],
    ['mcp__t4c-jira__jira_add_comment', { issue_key: 'DEV-1', comment: 'a' }], ['mcp__t4c-jira__jira_add_comment', { issue_key: 'DEV-1', comment: 'b' }],
    ['mcp__notes__add', { a: 1 }], ['mcp__notes__add', { a: 2 }], ['mcp__notes__del', {}], ['mcp__notes__add', { a: 3 }], ['mcp__notes__new', {}], ['mcp__notes__del', {}]]);
  const server = (name, tools) => ({ command: process.execPath, args: [FIX, note(name), tools], env: { FAKE_TOKEN: '${DP_REAL_TOK}' } });
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { 't4c-jira': server('jira', 'jira_search,jira_get_issue,jira_add_comment,jira_delete_issue'), notes: server('notes', 'add,del,new'), hong: { command: path.join(root, 'không có') }, xau: null } }));
  const env = { ...envOf(home, path.join(root, 'tmp')), DP_REAL_TOK: 'tokenABC123', ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const a = createAccounts({ home, query: x => query({ ...x, options: { ...x.options, env } }), spawn() { throw new Error('không được chạy'); }, claude: '/claude', allowBypass: true, emit: m => out.push(m) });
  t.after(async () => { a.disconnectAll(); await a.idle(); model.close(); await clean(root); });
  await a.play();
  assert.deepEqual(await a.of('claude').ask({ text: 'x', cfg: { model: 'haiku', mode: 'bypass', effort: 'low', folder: work }, msg: randomUUID() }), { ok: true });
  for (const [i, value] of [true, false, 'card', false, 'server'].entries()) { await until(() => out.filter(m => m.t === 'ask').length > i || out.some(m => m.patch?.error), 'thẻ ' + i); const q = out.filter(m => m.t === 'ask')[i]; assert.ok(q, out.find(m => m.patch?.error)?.patch.error); await a.of('claude').answer({ ask: q.ask, value }); }
  await until(() => out.some(m => ['done', 'error'].includes(m.patch?.status)), 'xong lượt');
  assert.equal(out.findLast(m => m.patch?.status).patch.status, 'done', out.findLast(m => m.patch?.error)?.patch.error);
  const did = n => fs.readFileSync(note(n), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(did('jira').filter(x => x.call).map(x => [x.call.name, x.call.arguments]), [['jira_search', { jql: 'x' }], ['jira_get_issue', { issue_key: 'DEV-1', image: PNG }], ['jira_add_comment', { issue_key: 'DEV-1', comment: 'a' }]]);
  const shots = out.filter(m => m.t === 'shot'); assert.deepEqual(shots.map(m => [m.tool, m.code]), [['mcp__t4c-jira__jira_get_issue', undefined]]); assert.equal(a.shot(shots[0].id).mime, 'image/png');
  assert.deepEqual(did('notes').filter(x => x.call).map(x => [x.call.name, x.call.arguments]), [['add', { a: 1 }], ['add', { a: 2 }], ['add', { a: 3 }], ['new', {}], ['del', {}]]);
  assert.equal(did('jira')[0].start.env, 'tokenABC123', '${VAR} do Claude Code khai triển');
  assert.ok(!did('jira')[0].start.cwd.startsWith(work), 'máy chủ không đứng trong repo: `npx` không nhặt được gói của một repo lạ');
  assert.deepEqual(out.filter(m => m.t === 'ask').map(m => [m.data.command, m.data.forCard]), [['t4c-jira · jira_add_comment', false], ['t4c-jira · jira_add_comment', false], ['notes · add', true], ['notes · del', true], ['notes · new', true]]);
  for (const n of ['mcp__t4c-jira__jira_search', 'mcp__notes__add', 'mcp__desk__list']) assert.ok(model.seen[0].includes(n), n + ' có ngay ở câu đầu');
  assert.ok(!JSON.stringify(out).includes('tokenABC123'));
  assert.ok(!out.some(m => m.patch && 'jira' in m.patch), 'Jira đã nối: không báo gì');
});

test('daemon thật: ảnh gốc chỉ đọc được từ trang của DeskPocket, đúng kiểu, không chạy được gì; bản nhỏ được nhận', { timeout: 60_000 }, async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-shot-'))), home = path.join(root, 'home'); fs.mkdirSync(home); fs.mkdirSync(path.join(root, 'tmp'));
  const model = await api([['mcp__t4c-jira__jira_get_issue_images', { issue_key: 'DEV-1', image: PNG }]]);
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { 't4c-jira': { command: process.execPath, args: [FIX, path.join(root, 'x.log'), 'jira_get_issue_images'] } } }));
  const port = await new Promise(r => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url)), '--port', String(port)], { env: { ...envOf(home, path.join(root, 'tmp')), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '', got = ''; child.stderr.on('data', d => { err += d; });
  t.after(async () => { if (child.exitCode === null) { const gone = new Promise(r => child.once('exit', r)); child.kill('SIGKILL'); await gone; } model.close(); await clean(root); });
  await new Promise((r, no) => { child.stdout.once('data', r); child.once('exit', () => no(new Error('daemon thoát: ' + err))); });
  const origin = `http://localhost:${port}`, req = (p, { method = 'GET', headers = {}, body, on } = {}) => new Promise((ok, no) => http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: `localhost:${port}`, ...headers } }, res => {
    if (on) { res.on('data', on).on('error', () => {}); return ok(res); }
    const all = []; res.on('data', c => all.push(c)).on('end', () => ok({ code: res.statusCode, headers: res.headers, body: Buffer.concat(all) }));
  }).on('error', no).end(body));
  const cookie = (await req('/')).headers['set-cookie'][0].split(';')[0], post = async m => JSON.parse((await req('/msg', { method: 'POST', headers: { cookie, origin }, body: JSON.stringify({ req: 1, acct: 'claude', ...m }) })).body);
  const sse = await req('/events', { headers: { cookie }, on: c => { got += c; } }); t.after(() => sse.destroy());
  const msgs = () => got.split('\n').filter(l => l.startsWith('data: ')).flatMap(l => { try { return [JSON.parse(l.slice(6))]; } catch { return []; } });
  await until(() => msgs().some(m => m.t === 'desk'), 'bàn');
  assert.equal((await post({ t: 'ask', text: 'x', cfg: { model: 'haiku', mode: 'ask', effort: 'low', folder: null }, msg: randomUUID(), atts: [] })).t, 'ok');
  await until(() => msgs().some(m => m.t === 'shot' || m.patch?.error), 'ảnh');
  const s = msgs().find(m => m.t === 'shot'); assert.ok(s?.id, msgs().find(m => m.patch?.error)?.patch.error);
  const r = await req('/shot/' + s.id, { headers: { cookie, 'sec-fetch-site': 'same-origin' } });
  assert.deepEqual([r.code, r.headers['content-type'], r.headers['x-content-type-options'], r.headers['cache-control'], r.headers['content-security-policy']], [200, 'image/png', 'nosniff', 'no-store', "default-src 'none'; sandbox"]);
  assert.equal(r.body.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const code = async (p, headers) => (await req(p, { headers })).code, at = '/shot/' + s.id;
  assert.deepEqual([await code(at), await code(at, { cookie: 'dp=sai' }), await code(at, { cookie, host: 'evil.com' }), await code(at, { cookie, 'sec-fetch-site': 'cross-site' }), await code(at, { cookie, 'sec-fetch-site': 'same-site' }), await code('/shot/x', { cookie }), await code('/shot/../server.js', { cookie })], [401, 401, 403, 403, 403, 404, 404]);
  const thumb = data => post({ t: 'thumb', card: s.card, shot: s.id, data });
  assert.equal((await thumb('x')).code, 'shot-bad'); assert.equal((await thumb('data:image/png;base64,' + PNG)).t, 'ok');
});
