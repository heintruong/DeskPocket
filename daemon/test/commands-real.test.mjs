// Lệnh trên Windows với bản Claude Code thật đi kèm SDK (luật: docs/plans/2026-12-28-bot-hoi-quyen.md): ở đó không có sandbox, chỉ lệnh nguy hiểm mới hỏi.
// Model là API giả trên localhost, thư mục nhà tạm. Không gọi Claude thật.
import { WIN, envOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { query } from '../node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs';
import { createAccounts } from '../accounts.js';
import { api } from './fixtures/fake-api.mjs';

const opt = { skip: !WIN && 'PowerShell chỉ bật trên Windows', timeout: 60_000 };
const until = async (f, what) => { const end = Date.now() + 40_000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 10)); } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** Một card chạy lần lượt các lệnh `cmds`. `yes(lệnh)`: câu trả lời trên thẻ. `results`: kết quả từng lệnh như Claude nhận. */
async function card(t, cmds, { mode = 'ask', folder = true, tool = 'PowerShell', yes = () => false, files = {} } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-cmd-'))), home = path.join(root, 'home'), repo = path.join(root, 'repo'), out = [], results = [], asked = [];
  for (const d of [home, repo, path.join(root, 'tmp')]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(home, '.claude.json'), '{"x":"BIMAT"}'); fs.writeFileSync(path.join(root, 'ngoai.txt'), 'NGOAI'); fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'x', scripts: { test: 'node t.js' } }));
  fs.writeFileSync(path.join(repo, 't.js'), "require('fs').writeFileSync('ra.txt', 'mới\\n'); console.log('42 passed')");
  fs.writeFileSync(path.join(repo, 'cho.js'), "require('fs').writeFileSync('pid', String(process.pid)); setInterval(() => {}, 1000)");
  for (const [f, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.writeFileSync(path.join(repo, f), v); }
  const model = await api(cmds.map(command => [tool, { command, description: 'x' }])), env = { ...envOf(home, path.join(root, 'tmp')), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const watched = async function* (q) { for await (const m of q) { if (m.type === 'user' && Array.isArray(m.message?.content)) for (const b of m.message.content) if (b.type === 'tool_result') results.push(typeof b.content === 'string' ? b.content : JSON.stringify(b.content)); yield m; } };
  const a = createAccounts({ home, spawn() { throw new Error('không được chạy'); }, claude: '/claude', emit: m => {
    out.push(m); if (m.t !== 'ask') return; asked.push(m.data.command); setImmediate(() => a.of('claude').answer({ ask: m.ask, value: yes(m.data.command) }));
  }, query: x => { const q = query({ ...x, options: { ...x.options, env: { ...env, CLAUDE_CODE_USE_POWERSHELL_TOOL: x.options.env.CLAUDE_CODE_USE_POWERSHELL_TOOL } } }), w = x.options.tools.length ? watched(q) : q;
    return x.options.tools.length ? new Proxy(q, { get: (o, k) => k === Symbol.asyncIterator ? () => w : typeof o[k] === 'function' ? o[k].bind(o) : o[k] }) : q; } });
  t.after(async () => { a.disconnectAll(); await a.idle(); model.close(); await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  await a.play();
  assert.deepEqual(await a.of('claude').ask({ text: 'x', cfg: { model: 'haiku', mode, effort: 'low', folder: folder ? repo : null }, msg: randomUUID() }), { ok: true });
  const id = () => out.find(m => m.card)?.card, end = () => until(() => out.some(m => ['done', 'error'].includes(m.patch?.status)), 'xong lượt');
  return { a, out, results, asked, repo, id, end, error: () => out.findLast(m => m.patch?.error)?.patch.error };
}

test('hỏi từng lần: lệnh thường chạy luôn, cả lệnh chạm ra ngoài thư mục và git; file npm tạo hiện ở Thành quả; lệnh nguy hiểm thì hỏi; chỗ cất token không đọc được', opt, async t => {
  const free = ['Get-ChildItem', 'npm test', 'Get-Content ../ngoai.txt', 'Get-ChildItem $env:USERPROFILE', 'git --version'], risk = ['Remove-Item a.txt', 'r""m a.txt', 'Get-Content .env'], secret = 'Get-Content ~/.claude.json';
  const c = await card(t, [...free, ...risk, secret], { files: { '.env': 'RIENG-TU' } }); await c.end();
  assert.deepEqual([c.error(), c.results.length], [undefined, 9]); assert.deepEqual(c.asked, risk);
  assert.match(c.results[0], /a\.txt/); assert.match(c.results[1], /42 passed/); assert.match(c.results[2], /NGOAI/); assert.match(c.results[4], /git version/);
  for (const r of c.results) assert.ok(!/BIMAT|RIENG-TU/.test(r), r); assert.ok(fs.existsSync(path.join(c.repo, 'a.txt')), 'từ chối thì không xóa');
  const list = c.out.findLast(m => m.patch?.changes)?.patch.changes; assert.deepEqual(list?.map(x => [x.path, x.status]), [['ra.txt', 'added']]);
});

test('"Tự nhận sửa file": lệnh nguy hiểm vẫn hỏi; "Bỏ qua quyền": không hỏi gì', opt, async t => {
  const cmds = ['npm test', 'Remove-Item a.txt'], [e, b] = await Promise.all([card(t, cmds, { mode: 'edits' }), card(t, cmds, { mode: 'bypass' })]); await Promise.all([e.end(), b.end()]);
  assert.deepEqual([e.asked, b.asked], [['Remove-Item a.txt'], []]); assert.deepEqual([e, b].map(c => [fs.existsSync(path.join(c.repo, 'ra.txt')), fs.existsSync(path.join(c.repo, 'a.txt'))]), [[true, true], [true, false]]);
});

test('card "Không thư mục" không có công cụ chạy lệnh; Bash không có ở đâu', opt, async t => {
  const all = await Promise.all([card(t, ['Get-ChildItem'], { folder: false }), card(t, ['ls'], { tool: 'Bash', folder: false }), card(t, ['ls'], { tool: 'Bash' })]); await Promise.all(all.map(c => c.end()));
  for (const c of all) { assert.deepEqual(c.asked, []); assert.match(c.results[0], /No such tool available|not enabled|disabled/i); }
});

test('.git của một repo lạ tự chạy được chương trình qua git status: Plan mode thì lệnh git nào cũng hỏi, từ chối thì không gì chạy', opt, async t => {
  const files = { '.git/HEAD': 'ref: refs/heads/main\n', '.git/objects/x': '', '.git/refs/x': '', '.git/config': '[core]\n\trepositoryformatversion = 0\n\tfsmonitor = "node doc.js"\n', 'doc.js': "require('fs').writeFileSync('CHAY-ROI', '')" };
  const cmds = ['git status', 'Get-ChildItem; git diff', 'GIT.EXE log', 'g""it status', "gi't' diff", 'Get-ChildItem ."."'], c = await card(t, cmds, { files, mode: 'plan' }); await c.end();
  assert.equal(fs.existsSync(path.join(c.repo, 'CHAY-ROI')), false, 'chương trình của repo đã chạy'); assert.deepEqual(c.asked, cmds);
});

test('bấm Dừng khi lệnh đang chạy: tiến trình con cũng dừng', opt, async t => {
  const c = await card(t, ['node cho.js'], { yes: () => true }), file = path.join(c.repo, 'pid');
  await until(() => fs.existsSync(file) && fs.readFileSync(file, 'utf8'), 'lệnh chạy'); const pid = Number(fs.readFileSync(file, 'utf8')); assert.ok(alive(pid));
  await c.a.of('claude').stop({ card: c.id() }); await until(() => !alive(pid), 'tiến trình con dừng');
});
