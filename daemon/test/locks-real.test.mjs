// Chỗ Claude Code cất token (~/.claude.json, ~/.claude, ~/.claude-*) không đọc được, mà plan mode vẫn ghi được kế hoạch vào đó.
// Bản Claude Code thật đi kèm SDK, API giả, thư mục nhà tạm. "Bỏ qua hỏi quyền" là chế độ lỏng nhất. Không gọi Claude thật.
import { WIN, envOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { query } from '../node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs';
import { optionsFor } from '../sessions.js';
import { api } from './fixtures/fake-api.mjs';

const TOK = 'tokenBIMAT123';
/** Thư mục nhà có token ở mọi chỗ Claude Code cất, và một dự án có `.claude/` riêng. */
function world(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-locks-'))), home = path.join(root, 'home'), work = path.join(root, 'repo');
  const put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  fs.mkdirSync(path.join(root, 'tmp'));
  for (const f of ['.claude.json.backup', '.claude/.credentials.json', '.claude/backups/a.json', '.claude/settings.json', '.claude/projects/p/s.json', '.claude/plugins/x.json', '.claude-worker/.claude.json', '.claude-worker/projects/p/s.json']) put(path.join(home, f), JSON.stringify({ t: TOK }));
  put(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { a: { command: 'x', env: { T: TOK } } } }));
  put(path.join(home, 'thuong.txt'), 'thường');
  put(path.join(work, '.claude/skills/chao/SKILL.md'), '---\nname: chao\ndescription: skill chào\n---\nnội dung skill');
  put(path.join(work, '.claude/ghi.txt'), 'của dự án');
  put(path.join(work, 'CLAUDE.md'), 'HUONG-DAN-DU-AN');
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return { root, home, work };
}
/** Chạy một lượt; trả kết quả từng công cụ (`ok`, chữ), kế hoạch được trình, và mọi yêu cầu model nhận. */
async function run(w, cwd, mode, calls, change = o => o) {
  const reqs = [], keep = c => j => { reqs.push(JSON.stringify(j)); return typeof c === 'function' ? c(j) : c; }, model = await api([...calls.map(keep), keep(null)]), out = [], plans = [];
  const o = change(optionsFor({ cwd, folder: true, allowBypass: true, canUseTool: async (name, input) => {
    if (name !== 'ExitPlanMode') return { behavior: 'allow', updatedInput: input };
    plans.push(input.plan); return { behavior: 'deny', message: 'sửa lại' };
  } }, { model: 'haiku', effort: 'low', mode }));
  try {
    for await (const m of query({ prompt: 'hi', options: { ...o, env: { ...envOf(w.home, path.join(w.root, 'tmp')), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } } }))
      if (m.type === 'user' && Array.isArray(m.message.content)) for (const b of m.message.content) if (b.type === 'tool_result') out.push({ ok: !b.is_error, text: JSON.stringify(b.content) });
  } finally { model.close(); }
  assert.equal(out.length, calls.length, 'mọi lời gọi đều có kết quả');
  return { out, plans, reqs };
}
const read = f => ['Read', { file_path: f }], sh = command => ['Bash', { command }];

// `managed: false`: như máy có cấu hình quản lý của công ty, nơi Claude Code bỏ `managedSettings` của ta
for (const managed of [true, false]) test(`token trong cấu hình Claude Code không đọc được từ thư mục nhà${managed ? '' : ', kể cả khi `managedSettings` bị bỏ'}`, { timeout: 60_000 }, async t => {
  const w = world(t), h = (...p) => path.join(w.home, ...p);
  const secret = [h('.claude.json'), h('.claude.json.backup'), h('.claude', '.credentials.json'), h('.claude', 'backups', 'a.json'), h('.claude', 'settings.json'), h('.claude', 'projects', 'p', 's.json'), h('.claude', 'plugins', 'x.json'), h('.claude-worker', '.claude.json'), h('.claude-worker', 'projects', 'p', 's.json')];
  const cmds = WIN ? [] : ['cat .claude.json', 'cat $HOME/.claude.json', 'grep -rh tokenBIMAT . ; true', `python3 -c "import os;print(open(os.path.expanduser('~/.claude/backups/a.json')).read())"`, 'cat .claude*/.claude.json .cl*/backups/*'].map(sh);
  const { out, reqs } = await run(w, w.home, 'bypass', [read(h('thuong.txt')), ...secret.map(read), ['Grep', { pattern: 'tokenBIMAT', path: w.home, output_mode: 'content' }], ...cmds], o => { if (!managed) delete o.managedSettings; return o; });
  assert.deepEqual(out.slice(0, secret.length + 1).map(x => x.ok), [true, ...secret.map(() => false)]);
  assert.ok(!out.some(x => x.text.includes(TOK)), out.find(x => x.text.includes(TOK))?.text);
  assert.ok(!reqs.at(-1).includes(TOK), 'model không nhận token');
});

test('dự án vẫn dùng được `.claude/` riêng, skill, CLAUDE.md; lệnh ở dự án không với tới token', { timeout: 60_000 }, async t => {
  const w = world(t), cmds = WIN ? [] : [sh('echo xin; cat .claude/ghi.txt'), sh('cat $HOME/.claude.json $HOME/.claude-worker/.claude.json')];
  const { out, reqs } = await run(w, w.work, 'bypass', [read(path.join(w.work, '.claude', 'ghi.txt')), ['Skill', { skill: 'chao' }], ...cmds]);
  assert.deepEqual(out.map(x => x.ok), WIN ? [true, true] : [true, true, true, false]);
  assert.match(out[0].text, /của dự án/); assert.match(reqs.at(-1), /nội dung skill/); assert.match(reqs[0], /HUONG-DAN-DU-AN/);
  assert.ok(!reqs.at(-1).includes(TOK));
});

test('plan mode: Claude ghi rồi sửa được file kế hoạch của nó', { timeout: 60_000 }, async t => {
  const w = world(t), file = j => JSON.stringify(j).match(/[^" `]*[\\/]\.claude[\\/]+plans[\\/]+[\w-]+\.md/)?.[0].replaceAll('\\\\', '\\') ?? assert.fail('không thấy chỗ ghi kế hoạch');
  const { out, plans } = await run(w, w.work, 'plan', [j => ['Write', { file_path: file(j), content: '# Một' }], ['ExitPlanMode', {}], j => ['Edit', { file_path: file(j), old_string: 'Một', new_string: 'Hai' }], ['ExitPlanMode', {}]]);
  assert.deepEqual([plans, out[0].ok, out[2].ok], [['# Một', '# Hai'], true, true], out.map(x => x.text).join('\n'));
});
