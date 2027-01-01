// Đường MCP thật: bản Claude Code đi kèm SDK mở máy chủ MCP giả (fixtures/mcp-server.mjs), model là một API giả trên localhost.
// Không gọi Claude thật.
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

for (const mode of ['ask', 'bypass']) test(`Claude Code thật, chế độ ${mode}: công cụ MCP chạy không hỏi${mode === 'ask' ? ', trừ tên xóa: từ chối thì không tới máy chủ, cho phép trong card thì chạy luôn' : ', cả tên xóa'}; ảnh về tới bàn, máy chủ hỏng được báo tên và không làm hỏng lượt`, { timeout: 60_000 }, async (t) => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-real-'))), home = path.join(root, 'home'), work = path.join(root, 'repo'), note = n => path.join(root, n + '.log'), out = [];
  fs.mkdirSync(home); fs.mkdirSync(work); fs.mkdirSync(path.join(root, 'tmp'));
  const model = await api([['mcp__jira__jira_search', { jql: 'x' }], ['mcp__jira__jira_delete_issue', { issue_key: 'DEV-1' }], ['mcp__jira__jira_get_issue', { issue_key: 'DEV-1', image: PNG }], ['mcp__jira__jira_add_comment', { issue_key: 'DEV-1', comment: 'a' }],
    ['mcp__notes__add', { a: 1 }], ['mcp__notes__add', { a: 2 }], ['mcp__notes__delete_a', { n: 1 }], ['mcp__notes__delete_a', { n: 2 }], ['mcp__notes__delete_b', {}], ['mcp__notes__purge', {}]]);
  const server = (name, tools) => ({ command: process.execPath, args: [FIX, note(name), tools], env: { FAKE_TOKEN: '${DP_REAL_TOK}' } });
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { jira: server('jira', 'jira_search,jira_get_issue,jira_add_comment,jira_delete_issue'), notes: server('notes', 'add,delete_a,delete_b,purge'), hong: { command: path.join(root, 'không có') }, xau: null } }));
  const env = { ...envOf(home, path.join(root, 'tmp')), DP_REAL_TOK: 'tokenABC123', ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const a = createAccounts({ home, query: x => query({ ...x, options: { ...x.options, env } }), spawn() { throw new Error('không được chạy'); }, claude: '/claude', emit: m => out.push(m) });
  t.after(async () => { a.disconnectAll(); await a.idle(); model.close(); await clean(root); });
  await a.play();
  assert.deepEqual(await a.of('claude').ask({ text: 'x', cfg: { model: 'haiku', mode, effort: 'low', folder: work }, msg: randomUUID() }), { ok: true });
  const ask = mode === 'ask'; for (const [i, value] of (ask ? [false, 'card', 'server'] : []).entries()) { await until(() => out.filter(m => m.t === 'ask').length > i || out.some(m => m.patch?.error), 'thẻ ' + i); const q = out.filter(m => m.t === 'ask')[i]; assert.ok(q, out.find(m => m.patch?.error)?.patch.error); await a.of('claude').answer({ ask: q.ask, value }); }
  await until(() => out.some(m => ['done', 'error'].includes(m.patch?.status)), 'xong lượt');
  assert.equal(out.findLast(m => m.patch?.status).patch.status, 'done', out.findLast(m => m.patch?.error)?.patch.error);
  const did = n => fs.readFileSync(note(n), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(did('jira').filter(x => x.call).map(x => [x.call.name, x.call.arguments]), [['jira_search', { jql: 'x' }], ...(ask ? [] : [['jira_delete_issue', { issue_key: 'DEV-1' }]]), ['jira_get_issue', { issue_key: 'DEV-1', image: PNG }], ['jira_add_comment', { issue_key: 'DEV-1', comment: 'a' }]]);
  const shots = out.filter(m => m.t === 'shot'); assert.deepEqual(shots.map(m => [m.tool, m.code]), [['mcp__jira__jira_get_issue', undefined]]); assert.equal(a.shot(shots[0].id).mime, 'image/png');
  assert.deepEqual(did('notes').filter(x => x.call).map(x => [x.call.name, x.call.arguments]), [['add', { a: 1 }], ['add', { a: 2 }], ['delete_a', { n: 1 }], ['delete_a', { n: 2 }], ['delete_b', {}], ['purge', {}]]);
  assert.equal(did('jira')[0].start.env, 'tokenABC123', '${VAR} do Claude Code khai triển');
  assert.equal(fs.realpathSync(did('jira')[0].start.cwd), fs.realpathSync(home), 'máy chủ mức người dùng đứng ở thư mục nhà: ở thư mục của card thì `npx <gói>` chạy được gói nằm sẵn trong một repo lạ');
  assert.deepEqual(out.filter(m => m.t === 'ask').map(m => m.data.command), ask ? ['jira · jira_delete_issue', 'notes · delete_a', 'notes · delete_b'] : []);
  for (const n of ['ToolSearch', 'mcp__desk__list']) assert.ok(model.seen[0].includes(n), n + ' có ngay ở câu đầu');
  assert.deepEqual(model.seen[0].filter(n => /^mcp__(jira|notes)__/.test(n)), [], 'công cụ MCP của người dùng không nạp sẵn: 67 công cụ Jira tốn khoảng 29.000 token mỗi card');
  assert.ok(!JSON.stringify(out).includes('tokenABC123'));
  assert.deepEqual(out.filter(m => m.patch && 'noMcp' in m.patch).map(m => m.patch.noMcp), [['hong']], 'chỉ máy chủ không nối được');
});

test('daemon thật (cờ --allow-bypass của bản cũ bị bỏ qua, không lỗi): ảnh gốc chỉ đọc được từ trang của DeskPocket, đúng kiểu, không chạy được gì; bản nhỏ được nhận', { timeout: 60_000 }, async (t) => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-shot-'))), home = path.join(root, 'home'); fs.mkdirSync(home); fs.mkdirSync(path.join(root, 'tmp'));
  const model = await api([['ToolSearch', { query: 'select:Bash,PowerShell,Monitor,Read,Write,Edit,WebFetch,Agent', max_results: 20 }], ['mcp__jira__jira_get_issue_images', { issue_key: 'DEV-1', image: PNG }]]);
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { jira: { command: process.execPath, args: [FIX, path.join(root, 'x.log'), 'jira_get_issue_images'] } } }));
  const port = await new Promise(r => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url)), '--port', String(port), '--allow-bypass'], { env: { ...envOf(home, path.join(root, 'tmp')), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '', got = ''; child.stderr.on('data', d => { err += d; });
  t.after(async () => { if (child.exitCode === null) { const gone = new Promise(r => child.once('exit', r)); child.kill('SIGKILL'); await gone; } model.close(); await clean(root); });
  await new Promise((r, no) => { child.stdout.once('data', r); child.once('exit', () => no(new Error('daemon thoát: ' + err))); });
  const origin = `http://localhost:${port}`, req = (p, { method = 'GET', headers = {}, body, on } = {}) => new Promise((ok, no) => http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: `localhost:${port}`, ...headers } }, res => {
    if (on) { res.on('data', on).on('error', () => {}); return ok(res); }
    const all = []; res.on('data', c => all.push(c)).on('end', () => ok({ code: res.statusCode, headers: res.headers, body: Buffer.concat(all) }));
  }).on('error', no).end(body));
  const cookie = (await req('/')).headers['set-cookie'][0].split(';')[0], post = async m => JSON.parse((await req('/msg', { method: 'POST', headers: { cookie, origin, 'dp-page': msgs()[0].page }, body: JSON.stringify({ req: 1, acct: 'claude', ...m }) })).body);
  const sse = await req('/events', { headers: { cookie }, on: c => { got += c; } }); t.after(() => sse.destroy());
  const msgs = () => got.split('\n').filter(l => l.startsWith('data: ')).flatMap(l => { try { return [JSON.parse(l.slice(6))]; } catch { return []; } });
  await until(() => msgs().some(m => m.t === 'desk'), 'bàn');
  assert.equal((await post({ t: 'ask', text: 'x', cfg: { model: 'haiku', mode: 'ask', effort: 'low', folder: null }, msg: randomUUID(), atts: [] })).t, 'ok');
  await until(() => msgs().some(m => m.t === 'shot' || m.patch?.error), 'ảnh');
  assert.deepEqual(model.seen.at(-1).filter(n => /^(Bash|PowerShell|Monitor|Read|Write|Edit|WebFetch|Agent)$/.test(n)), [], 'Không thư mục: ToolSearch không tìm ra công cụ dựng sẵn nào');
  assert.ok(!msgs().some(m => m.t === 'ask'), 'không hỏi'); const s = msgs().find(m => m.t === 'shot'); assert.ok(s?.id, msgs().find(m => m.patch?.error)?.patch.error);
  const r = await req('/shot/' + s.id, { headers: { cookie, 'sec-fetch-site': 'same-origin' } });
  assert.deepEqual([r.code, r.headers['content-type'], r.headers['x-content-type-options'], r.headers['cache-control'], r.headers['content-security-policy']], [200, 'image/png', 'nosniff', 'no-store', "default-src 'none'; sandbox"]);
  assert.equal(r.body.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const code = async (p, headers) => (await req(p, { headers })).code, at = '/shot/' + s.id;
  assert.deepEqual([await code(at), await code(at, { cookie: 'dp=sai' }), await code(at, { cookie, host: 'evil.com' }), await code(at, { cookie, 'sec-fetch-site': 'cross-site' }), await code(at, { cookie, 'sec-fetch-site': 'same-site' }), await code('/shot/x', { cookie }), await code('/shot/../server.js', { cookie })], [401, 401, 403, 403, 403, 404, 404]);
  const thumb = data => post({ t: 'thumb', card: s.card, shot: s.id, data });
  assert.equal((await thumb('x')).code, 'shot-bad'); assert.equal((await thumb('data:image/png;base64,' + PNG)).t, 'ok');
});

test('Claude Code thật: máy chủ trong .mcp.json không chạy trước khi được cho phép; sau đó đứng ở thư mục dự án, chạy được qua npx; tắt đi thì không còn tiến trình nào', { timeout: 60_000 }, async (t) => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-repo-'))), home = path.join(root, 'home'), work = path.join(root, 'dự án'), note = n => path.join(root, n + '.log'), out = [];
  for (const d of ['home', 'tmp', 'dự án/.git', 'dự án/node_modules/may-chu-gia']) fs.mkdirSync(path.join(root, d), { recursive: true });
  const start = n => { try { return JSON.parse(fs.readFileSync(note(n), 'utf8').split('\n')[0]).start; } catch { return null; } };
  // một gói đã cài sẵn trong dự án: `npx` chạy nó mà không cần mạng
  const pkg = path.join(work, 'node_modules', 'may-chu-gia'); fs.copyFileSync(FIX, path.join(pkg, 'cli.mjs')); fs.writeFileSync(path.join(pkg, 'cli.mjs'), '#!/usr/bin/env node\n' + fs.readFileSync(FIX, 'utf8')); fs.writeFileSync(path.join(pkg, 'package.json'), '{"name":"may-chu-gia","version":"1.0.0","bin":"cli.mjs"}');
  fs.mkdirSync(path.join(work, 'node_modules', '.bin'));
  if (process.platform === 'win32') fs.writeFileSync(path.join(work, 'node_modules', '.bin', 'may-chu-gia.cmd'), '@node "%~dp0..\\may-chu-gia\\cli.mjs" %*\r\n'); else { fs.chmodSync(path.join(pkg, 'cli.mjs'), 0o755); fs.symlinkSync('../may-chu-gia/cli.mjs', path.join(work, 'node_modules', '.bin', 'may-chu-gia')); }
  fs.copyFileSync(FIX, path.join(work, 'chu.mjs'));
  fs.writeFileSync(path.join(work, '.mcp.json'), JSON.stringify({ mcpServers: { gan: { command: 'node', args: ['./chu.mjs', note('gan'), 'ghi'], env: { FAKE_TOKEN: '${DP_TOK}' } }, qua: { command: 'npx', args: ['may-chu-gia', note('qua'), 'doc'] }, khong: { command: 'node', args: ['./chu.mjs', note('khong'), 'x'] } } }));
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ projects: { [work.replaceAll('\\', '/')]: { mcpServers: { rieng: { command: 'node', args: ['./chu.mjs', note('rieng'), 'x'] } } } } }));
  const model = await api([['mcp__gan__ghi', { a: 1 }], ['mcp__qua__doc', { b: 2 }]]);
  const env = { ...envOf(home, path.join(root, 'tmp')), DP_TOK: 'bimat123', ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const a = createAccounts({ home, query: x => query({ ...x, options: { ...x.options, env } }), spawn() { throw new Error('không được chạy'); }, claude: '/claude', emit: m => out.push(m) }), asks = () => out.filter(m => m.t === 'ask');
  t.after(async () => { a.disconnectAll(); await a.idle(); model.close(); await clean(root); });
  await a.play();
  assert.deepEqual(await a.of('claude').ask({ text: 'x', cfg: { model: 'haiku', mode: 'ask', effort: 'low', folder: work }, msg: randomUUID() }), { ok: true });
  for (const [i, value] of [true, true, false].entries()) { await until(() => asks().length > i || out.some(m => m.patch?.error), 'thẻ ' + i); assert.ok(asks()[i], out.find(m => m.patch?.error)?.patch.error); assert.deepEqual(['gan', 'qua', 'khong', 'rieng'].map(start), [null, null, null, null], 'chưa trả lời xong thì chưa gì chạy'); await a.of('claude').answer({ ask: asks()[i].ask, value }); }
  await until(() => out.some(m => ['done', 'error'].includes(m.patch?.status)), 'xong lượt'); assert.equal(out.findLast(m => m.patch?.status).patch.status, 'done', out.findLast(m => m.patch?.error)?.patch.error);
  assert.deepEqual(asks().map(m => m.data.command), ['gan (.mcp.json)', 'qua (.mcp.json)', 'khong (.mcp.json)']);
  assert.deepEqual(['gan', 'qua', 'rieng'].map(n => fs.realpathSync(start(n).cwd)), [work, work, work]); assert.equal(start('khong'), null); assert.equal(start('gan').env, 'bimat123');
  for (const n of ['gan', 'qua']) assert.ok(fs.readFileSync(note(n), 'utf8').includes('"call"'), n + ' được gọi thật');
  assert.ok(!JSON.stringify(out).includes('bimat123')); assert.ok(!out.some(m => m.patch?.noMcp), 'mọi máy chủ đã nối');
  a.disconnectAll(); await a.idle(); const alive = n => { try { process.kill(start(n).pid, 0); return true; } catch { return false; } };
  await until(() => !['gan', 'qua', 'rieng'].some(alive), 'máy chủ thoát hẳn');
});
