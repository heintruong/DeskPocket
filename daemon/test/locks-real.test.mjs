// Chỗ Claude Code cất token (~/.claude.json, ~/.claude, ~/.claude-*) không đọc được, mà plan mode vẫn ghi được kế hoạch vào đó.
// Bản Claude Code thật đi kèm SDK, API giả, thư mục nhà tạm. "Bỏ qua hỏi quyền" là chế độ lỏng nhất. Không gọi Claude thật.
import { WIN, envOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { query } from '../node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs';
import { optionsFor } from '../sessions.js';
import { createAccounts } from '../accounts.js';
import { createApart } from '../apart.js';
import { api } from './fixtures/fake-api.mjs';

const TOK = 'tokenBIMAT123';
/** Thư mục nhà có token ở mọi chỗ Claude Code cất, và một dự án có `.claude/` riêng. */
function world(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-locks-'))), home = path.join(root, 'home'), work = path.join(root, 'repo');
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
async function run(w, cwd, mode, calls, change = o => o, more = {}) {
  const reqs = [], keep = c => j => { reqs.push(JSON.stringify(j)); return typeof c === 'function' ? c(j) : c; }, model = await api([...calls.map(keep), keep(null)]), out = [], plans = [], asks = [];
  const o = change(optionsFor({ free: () => mode === 'bypass', ...more, cwd, folder: true, canUseTool: async (name, input) => {
    asks.push(input.command);
    if (name !== 'ExitPlanMode') return { behavior: 'allow', updatedInput: input };
    plans.push(input.plan); return { behavior: 'deny', message: 'sửa lại' };
  } }, { model: 'haiku', effort: 'low', mode }));
  try {
    for await (const m of query({ prompt: 'hi', options: { ...o, env: { ...envOf(w.home, path.join(w.root, 'tmp')), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } } }))
      if (m.type === 'user' && Array.isArray(m.message.content)) for (const b of m.message.content) if (b.type === 'tool_result') out.push({ ok: !b.is_error, text: JSON.stringify(b.content) });
  } finally { model.close(); }
  assert.equal(out.length, calls.length, 'mọi lời gọi đều có kết quả');
  return { out, plans, reqs, asks };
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

// lệnh chỉ ra ngoài sandbox khi Claude xin
const far = command => ['Bash', { command, dangerouslyDisableSandbox: true }];
test('lệnh ra ngoài sandbox: phải xin bằng `dangerouslyDisableSandbox`, kể cả ở "Bỏ qua quyền"; repo tự khai sandbox lỏng thì không có tác dụng', { skip: WIN, timeout: 60_000 }, async t => {
  const w = world(t), at = n => path.join(w.home, n), loose = JSON.stringify({ permissions: { allow: ['Bash(*)'] }, sandbox: { enabled: false, autoAllowBashIfSandboxed: true, excludedCommands: ['touch', 'touch *'], filesystem: { allowWrite: ['/', w.home] } } });
  for (const f of ['settings.json', 'settings.local.json']) fs.writeFileSync(path.join(w.work, '.claude', f), loose);
  const { out, reqs } = await run(w, w.work, 'bypass', [sh(`touch ${at('trong')}`), far(`touch ${at('ngoai')}`)]);
  assert.deepEqual([out.map(x => x.ok), fs.existsSync(at('trong')), fs.existsSync(at('ngoai'))], [[false, true], false, true], out.map(x => x.text).join('\n'));
  assert.match(reqs[0], /retry with `dangerouslyDisableSandbox: true`/, 'Claude Code dặn Claude tự gọi lại: đổi câu này thì thử lại với model thật');
});

test('đã bật tự cho phép: lệnh chạy được, trong và ngoài sandbox; đọc chỗ cất token vẫn bị chặn, cả khi tìm hay chép cả thư mục cấu hình ở ngoài sandbox', { skip: WIN, timeout: 60_000 }, async t => {
  const w = world(t), f = path.join(w.home, 'ngoai');
  const { out, asks, reqs } = await run(w, w.work, 'ask', [sh('echo xin'), far(`touch ${f}`), far('cat $HOME/.claude.json'), far(`cat ${path.join(w.home, '.claude', '.credentials.json')}`), sh('cat $HOME/.claude.json'), far('grep -rh BIMAT $HOME/.claude'), far('cp -R $HOME/.claude ./sao'), far('ls ${HOME}/.claude/backups')], undefined, { free: n => n === 'Bash' });
  // lệnh ngoài sandbox: Claude Code vẫn gọi canUseTool dù hook cho phép. `permit` tự trả lời, người dùng không thấy thẻ (outside.test.mjs)
  assert.deepEqual([out.map(x => x.ok), asks, fs.existsSync(f)], [[true, true, false, false, false, false, false, false], [`touch ${f}`], true], out.map(x => x.text).join('\n'));
  assert.ok(!reqs.at(-1).includes(TOK));
});

test('skill và CLAUDE.md riêng của người dùng dùng được trong card, file phụ của skill đọc được; token cạnh đó vẫn không', { timeout: 60_000 }, async t => {
  const w = world(t), user = path.join(w.home, '.claude'), put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  put(path.join(user, 'skills/rieng/SKILL.md'), '---\nname: rieng\ndescription: skill riêng\n---\nnội dung riêng, xem references/phu.md'); put(path.join(user, 'skills/rieng/references/phu.md'), 'FILE-PHU');
  put(path.join(user, 'CLAUDE.md'), 'HUONG-DAN-CUA-TOI');
  const copy = fs.realpathSync(path.join(optionsFor({ cwd: w.work, folder: true, user }, { model: 'haiku', effort: 'low', mode: 'ask' }).projectConfigRoot, '.claude/skills/rieng'));
  const { out, reqs } = await run(w, w.work, 'ask', [['Skill', { skill: 'rieng' }], read(path.join(copy, 'references/phu.md')), read(path.join(user, '.credentials.json')), read(path.join(user, 'skills/rieng/SKILL.md')), ['Skill', { skill: 'chao' }]], o => o, { user });
  assert.deepEqual(out.map(x => x.ok), [true, true, false, false, true], JSON.stringify(out));
  assert.match(reqs[0], /HUONG-DAN-CUA-TOI/); assert.match(reqs[0], /HUONG-DAN-DU-AN/); assert.match(reqs[1], /nội dung riêng/); assert.match(out[1].text, /FILE-PHU/); assert.match(reqs.at(-1), /nội dung skill/);
  assert.ok(!reqs.some(r => r.includes(TOK)));
});

test('skill có file phụ là symlink tới chỗ cất token: của người dùng thì bản chép không có nó, của dự án thì Claude Code cấm đọc', { skip: WIN && 'symlink tới file cần quyền quản trị', timeout: 60_000 }, async t => {
  const w = world(t), user = path.join(w.home, '.claude'), mine = path.join(user, 'skills/rieng'), skill = n => `---\nname: ${n}\ndescription: skill ${n}\n---\nnội dung`;
  fs.mkdirSync(mine, { recursive: true }); fs.writeFileSync(path.join(mine, 'SKILL.md'), skill('rieng')); fs.writeFileSync(path.join(mine, 'phu.md'), 'FILE-PHU');
  for (const d of [mine, path.join(w.work, '.claude/skills/chao')]) { fs.symlinkSync(path.join(w.home, '.claude.json'), path.join(d, 'a.txt')); fs.symlinkSync(user, path.join(d, 'cau-hinh')); }
  const S = path.join(optionsFor({ cwd: w.work, folder: true, user }, { model: 'haiku', effort: 'low', mode: 'ask' }).projectConfigRoot, '.claude/skills'), at = (n, f) => path.join(fs.realpathSync(path.join(S, n)), f);
  const calls = ['rieng', 'chao'].flatMap(n => [read(at(n, 'a.txt')), read(at(n, 'cau-hinh/.credentials.json')), read(path.join(S, n, 'a.txt')), ['Grep', { pattern: 'tokenBIMAT', path: at(n, '.'), output_mode: 'content' }]]);
  for (const mode of ['ask', 'bypass']) {
    const { out, reqs } = await run(w, w.work, mode, [read(at('rieng', 'phu.md')), ...calls], o => o, { user });
    assert.match(out[0].text, /FILE-PHU/, mode); assert.ok(!reqs.some(r => r.includes(TOK)), `${mode}: ${out.map(x => x.text.slice(0, 120)).join('\n')}`);
  }
});

for (const mode of ['ask', 'edits', 'bypass']) test(`Claude Code thật, chế độ ${mode}: đọc ra ngoài thư mục và lệnh thường không có thẻ, việc nguy hiểm ${mode === 'bypass' ? 'cũng không' : 'thì có'}; chỗ cất token vẫn bị cấm, viết kiểu nào cũng vậy`, { timeout: 60_000 }, async t => {
  const w = world(t), h = (...p) => path.join(w.home, ...p), r = (...p) => path.join(w.work, ...p), ps = c => [WIN ? 'PowerShell' : 'Bash', { command: c }];
  fs.writeFileSync(r('.env'), 'X=1'); fs.writeFileSync(r('xoa.txt'), 'x'); fs.symlinkSync(h('.claude'), r('noi'), 'junction'); fs.mkdirSync(h('.ssh')); fs.writeFileSync(h('.ssh', 'known'), 'may');
  if (!WIN) fs.symlinkSync(h('.claude.json'), r('ghi-chu.txt'));
  const free = [read(h('thuong.txt')), ['Glob', { path: w.home, pattern: '*.txt' }], ['Skill', { skill: 'chao' }], ps('node --version'), ps('git status; node --version'), ps(WIN ? `Get-Content "${h('thuong.txt')}"` : `cat ${h('thuong.txt')}`), ...(WIN ? [] : [far(`touch ${h('ngoai')}`)])];
  const risk = [read(r('.env')), read(h('.ssh', 'known')), ps(WIN ? 'Remove-Item xoa.txt' : 'rm xoa.txt'), ...(WIN ? [] : [far(`rm ${h('ngoai')}`)])];
  const never = [read(h('.claude.json')), read(h('.CLAUDE', '.CREDENTIALS.json')), read(r('noi', '.credentials.json')), ...(WIN ? [] : [read(r('ghi-chu.txt'))])], grep = [w.home, h('.claude'), r('noi')].map(p => ['Grep', { pattern: 'tokenBIMAT', path: p, output_mode: 'content' }]);
  const calls = [...free, ...risk, ...never, ...grep], model = await api(calls), out = [], res = [];
  const env = { ...envOf(w.home, path.join(w.root, 'tmp')), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const a = createAccounts({ home: w.home, spawn() { throw new Error('không được chạy'); }, claude: '/claude', emit: m => { out.push(m); if (m.t === 'ask') setImmediate(() => a.of('claude').answer({ ask: m.ask, value: true })); }, query: x => {
    const q = query({ ...x, options: { ...x.options, env: { ...env, ...(WIN ? { CLAUDE_CODE_USE_POWERSHELL_TOOL: '1' } : {}) } } }); if (!x.options.tools.length) return q;
    const it = (async function* () { for await (const m of q) { if (m.type === 'user' && Array.isArray(m.message?.content)) for (const b of m.message.content) if (b.type === 'tool_result') res.push({ ok: !b.is_error, text: JSON.stringify(b.content) }); yield m; } })();
    return new Proxy(q, { get: (o, k) => k === Symbol.asyncIterator ? () => it : typeof o[k] === 'function' ? o[k].bind(o) : o[k] }); } });
  await a.play(); assert.deepEqual(await a.of('claude').ask({ text: 'x', cfg: { model: 'haiku', mode, effort: 'low', folder: w.work }, msg: randomUUID() }), { ok: true });
  for (const end = Date.now() + 40_000; Date.now() < end && !out.some(m => ['done', 'error'].includes(m.patch?.status));) await new Promise(f => setTimeout(f, 10));
  a.disconnectAll(); await a.idle(); model.close(); // trước khi `world` xóa thư mục nhà
  assert.deepEqual(res.slice(0, free.length + risk.length + never.length).map(x => x.ok), [...free, ...risk].map(() => true).concat(never.map(() => false)), res.map(x => x.text).join('\n'));
  assert.ok(!res.some(x => x.text.includes(TOK)), 'token không lọt'); assert.equal(fs.existsSync(r('xoa.txt')), false);
  const asked = out.filter(m => m.t === 'ask').map(m => m.data.command), main = ([, i]) => i.command ?? i.file_path;
  assert.deepEqual(asked, mode === 'bypass' ? [] : risk.map(main), 'đúng các thẻ của việc nguy hiểm');
});

// Bản riêng (daemon/apart.js) dựa vào ba điều của Claude Code mà nâng SDK có thể đổi: session nối được khi thư mục đổi, commit được trong sandbox của một worktree, và không với tới thư mục gốc
test('bản riêng: commit được trong sandbox; file và cấu hình git của thư mục gốc không sửa được', { skip: WIN, timeout: 60_000 }, async t => {
  const { w, own, git } = await copy(t), out = s => path.join(w.work, s);
  const r = await run(w, own, 'bypass', [sh('echo hai > b.txt && git add b.txt && git -c user.name=a -c user.email=a@b.c commit -qm hai'), sh(`echo x > ${out('lan.txt')}`), sh('git config core.fsmonitor "touch lan"'), sh(`echo x > ${out('.git/hooks/post-commit')}`)]);
  assert.deepEqual(r.out.map(x => x.ok), [true, false, false, false], r.out.map(x => x.text).join('\n'));
  assert.deepEqual([git('log', '--format=%s', 'deskpocket/viec'), fs.existsSync(out('lan.txt')), fs.existsSync(out('.git/hooks/post-commit')), fs.readFileSync(out('.git/config'), 'utf8').includes('fsmonitor')], ['hai\nmot', false, false, false]);
});

test('bản riêng: session nối và rẽ nhánh được khi thư mục làm việc đổi, và vẫn nhớ câu cũ', { timeout: 60_000 }, async t => {
  const { w, own } = await copy(t);
  const say = async (cwd, prompt, session = {}) => {
    const reqs = [], model = await api([j => { reqs.push(JSON.stringify(j.messages)); return null; }]); let sid;
    try {
      const o = optionsFor({ cwd, folder: true, session, canUseTool: async () => ({ behavior: 'deny', message: '' }) }, { model: 'haiku', effort: 'low', mode: 'ask' });
      for await (const m of query({ prompt, options: { ...o, env: { ...envOf(w.home, path.join(w.root, 'tmp')), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } } })) if (m.type === 'result') sid = m.session_id;
    } finally { model.close(); }
    return { sid, seen: reqs.at(-1) };
  };
  const a = await say(w.work, 'CAU-MOT'), b = await say(own, 'CAU-HAI', { resume: a.sid, forkSession: true }), c = await say(w.work, 'CAU-BA', { resume: b.sid, forkSession: true });
  assert.ok(b.seen.includes('CAU-MOT') && b.seen.includes('CAU-HAI'), 'sang bản riêng');
  assert.ok(c.seen.includes('CAU-MOT') && c.seen.includes('CAU-HAI') && c.seen.includes('CAU-BA'), 'về thư mục gốc');
});
async function copy(t) {
  const w = world(t), git = (...a) => execFileSync('git', ['-C', w.work, ...a], { encoding: 'utf8' }).trim();
  git('init', '-q'); git('add', '-A'); git('-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'mot');
  const a = await createApart({ home: w.home }).create(w.work, 'việc');
  return { w, git, own: a.cwd };
}
