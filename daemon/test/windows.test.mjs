// Những gì khác đi trên Windows. Phần đầu là phép xét chữ và cấu hình, chạy trên mọi máy; phần sau hỏi ổ đĩa thật nên chỉ chạy trên Windows.
// Bảng ca: docs/plans/2026-12-24-mvp-dong-nghiep.md, "Lát 1".
import { WIN } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { oddName, remote, backdoor, inside, under, relative, listDrives } from '../paths.js';
import { optionsFor, outsideCwd, secretRead, inAttached, askData, createSessions, probeAccount } from '../sessions.js';
import { resolveFolder, sameFolder, staticPath } from '../security.js';

const only = { skip: !WIN && 'cần ổ đĩa của Windows' };
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-win-'))); dirs.push(d); return d; };

test('lệnh theo nền tảng: Windows có PowerShell không sandbox, chỉ ở card có thư mục; lệnh khỏi hỏi thì chạy, còn lại hỏi, Plan mode như cũ; macOS và Linux giữ nguyên', async () => {
  const tools = ['AskUserQuestion', 'ExitPlanMode', 'Read', 'Write', 'Edit', 'NotebookEdit', 'Bash', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Skill', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'ToolSearch'];
  const cwd = tmp(), of = (platform, folder = true) => { const o = optionsFor({ cwd, folder }, { mode: 'ask' }, platform); return [o.sandbox, o.tools, o.disallowedTools, o.hooks.PreToolUse[0].matcher]; };
  const CMD = ['Bash', 'PowerShell', 'Monitor'], M = 'Read|Glob|Grep|Bash|Edit|Write|NotebookEdit';
  for (const os of ['darwin', 'linux']) assert.deepEqual(of(os), [{ enabled: true, allowUnsandboxedCommands: true, filesystem: { denyRead: ['~/.claude.json*', '~/.claude', '~/.claude-*'] } }, tools, undefined, M], os);
  assert.equal('disallowedTools' in optionsFor({ cwd, folder: true }, { mode: 'ask' }, 'darwin'), false);
  const win = tools.map(t => t === 'Bash' ? 'PowerShell' : t);
  assert.deepEqual(of('win32'), [{ enabled: false }, win, ['Bash', 'Monitor'], M + '|PowerShell|Monitor']);
  assert.deepEqual(of('win32', false).slice(0, 3), [{ enabled: false }, ['AskUserQuestion', 'ToolSearch'], CMD]);
  for (const os of ['darwin', 'linux']) for (const folder of [true, false]) { const [sandbox] = of(os, folder); assert.deepEqual([sandbox.enabled, 'failIfUnavailable' in sandbox], [true, false], os + ': bắt buộc có sandbox'); }
  const env = os => optionsFor({ cwd, folder: true }, { mode: 'ask' }, os).env.CLAUDE_CODE_USE_POWERSHELL_TOOL; assert.equal(env('win32'), '1');
  const may = async (os, tool_name, { folder = true, permission_mode = 'default', command = 'dir', ...t } = {}) => (await optionsFor({ cwd, folder, ...t }, { mode: 'ask' }, os).hooks.PreToolUse[0].hooks[0]({ tool_name, permission_mode, tool_input: { command } }, 't', { signal: new AbortController().signal })).hookSpecificOutput?.permissionDecision;
  for (const t of ['Bash', 'Monitor']) assert.equal(await may('win32', t), 'deny', t);
  for (const t of CMD) assert.equal(await may('win32', t, { folder: false }), 'deny', t + ', không thư mục');
  const planning = () => true;
  assert.equal(await may('win32', 'PowerShell', { free: () => true }), 'allow'); assert.equal(await may('win32', 'PowerShell'), 'ask', 'không khỏi hỏi thì hỏi');
  assert.equal(await may('win32', 'PowerShell', { planning }), undefined, 'Plan mode: Claude Code tự quyết');
  // `C:\x` chỉ là đường dẫn tuyệt đối trên Windows; máy khác coi nó là tên file trong thư mục làm việc
  for (const command of ['git status', 'dir; GIT.exe diff', '& "git" log', 'g""it status', "gi't' status", 'gi`t status', 'gi“t” status', 'dir ."."', 'cat “C:x”', ...(WIN ? ['cat “C:\\x”'] : [])]) assert.equal(await may('win32', 'PowerShell', { command, planning }), 'ask', command);
  assert.equal(await may('darwin', 'Bash', { free: () => true }), 'allow');
  let probe; await probeAccount(a => { probe = a.options; return { accountInfo: async () => ({}), supportedModels: async () => [] }; });
  assert.deepEqual(probe.disallowedTools, WIN ? CMD : undefined, 'cả lần hỏi tài khoản');
});

test('Windows, Plan mode: lệnh PowerShell chạm ra ngoài thư mục thì hỏi, viết kiểu nào cũng vậy; không hỏi đĩa ở máy khác', only, () => {
  const cwd = tmp(), out = tmp(), at = command => outsideCwd('PowerShell', { command }, cwd); fs.mkdirSync(path.join(cwd, 'src')); fs.symlinkSync(out, path.join(cwd, 'ra'), 'junction');
  for (const c of ['npm test', 'Get-ChildItem -Recurse src', 'Get-Content .\\src\\a.js', 'git status; git diff', `Get-Content "${cwd}\\src\\a.js"`, 'Get-Content -Path:src\\a.js', 'Get-ChildItem | Where-Object { $_.Length -gt 10 }', '', 'Get-ChildItem *.js']) assert.equal(at(c), null, c);
  for (const c of ['Get-Content ..\\x', 'gc ~/.ssh/id', 'gc $HOME\\x', 'gc $env:USERPROFILE\\x', 'gc ${env:TEMP}', 'gc C:\\Windows\\win.ini', 'gc C:x', "gc 'C:\\Program Files\\x'", 'gc -Path:C:\\x', 'gc /Windows/win.ini', 'gci HKCU:\\Software', 'gci env:', 'gc FileSystem::C:\\x', '[IO.File]::ReadAllText("a")',
    `gc "${out}\\x"`, 'gc ra\\x', 'gc \\\\may-khac\\o\\x', 'gc //may-khac/o/x', 'gc \\\\?\\C:\\x', 'gc $_x', 'gc NUL', Array.from({ length: 3000 }, (_, i) => 'a' + i).join(' ')]) assert.equal(at(c), 'ask', c.slice(0, 60));
});

test('tên mà Windows hiểu khác chữ viết ra: thiết bị, luồng phụ, dấu chấm và khoảng trắng ở cuối', () => {
  for (const n of ['CON', 'nul', 'NUL.txt', 'con .txt', 'aux', 'prn.log', 'COM1', 'lpt9.txt', 'COM¹', 'CONIN$', 'conout$', 'a.txt:x', 'a.txt::$DATA', '.git::$INDEX_ALLOCATION', 'link.', 'link ', 'a. .', '...', 'nul\\a', 'x\\con\\y', 'x./a', '\\??\\C:\\x'])
    assert.equal(oddName('C:\\w\\' + n), true, n);
  for (const n of ['a.txt', '.env', 'console.js', 'null', 'com10', 'com', 'lpt.txt', 'my con', 'a b.txt', ' a', 'aux2', '..x', 'nul-1.txt', '']) assert.equal(oddName('C:\\w\\' + n), false, n);
  assert.deepEqual([oddName('\\\\srv\\share\\a'), oddName('\\\\srv\\share\\nul'), oddName('C:\\')], [false, true, false]);
});

test('ổ mạng khác và đường dẫn thiết bị là ở chỗ khác; cùng ổ mạng thì không', () => {
  for (const [p, root, want] of [['\\\\srv\\share\\a', 'C:\\w', true], ['\\\\srv\\share\\a', '\\\\srv\\share\\w', false], ['\\\\SRV\\Share\\a', '\\\\srv\\share\\w', false], ['\\\\srv\\other\\a', '\\\\srv\\share\\w', true],
    ['\\\\srv.evil.com\\share\\a', '\\\\srv\\share\\w', true], ['\\\\.\\pipe\\x', 'C:\\w', true], ['\\\\?\\C:\\w\\a', 'C:\\w', true], ['\\\\?\\UNC\\srv\\share\\a', '\\\\srv\\share\\w', true], ['C:\\w\\a', 'C:\\w', false], ['D:\\x', 'C:\\w', false],
    ['\\\\srv\\share\\a', '\\\\srv\\share', false], ['\\\\srv\\share', '\\\\srv\\share\\', false], ['\\\\srv\\share2', '\\\\srv\\share', true]])
    assert.equal(remote(p, root), want, p);
  for (const p of ['\\\\?\\C:\\x', '\\\\.\\C:\\x', '\\\\localhost\\C$\\Users\\me\\.deskpocket', '\\\\localhost\\c$', '\\\\127.0.0.1\\ADMIN$\\x']) assert.equal(backdoor(p), true, p);
  for (const p of ['C:\\x', '\\\\srv\\share\\C$', '\\\\srv\\data$\\x', '\\\\srv\\share']) assert.equal(backdoor(p), false, p);
});

test('danh sách ổ đĩa: ổ mạng chết không giữ quá hai luồng, không làm mất ổ đã biết, không chờ lâu', async () => {
  let now = 0, most = 0; /** @type {Function[]} */ const hung = [], asked = [];
  const access = async p => { asked.push(p); most = Math.max(most, ++now); try { if ('QR'.includes(p[0])) await new Promise(r => hung.push(r)); else if (!'CDZ'.includes(p[0])) throw Error('không có'); } finally { now--; } };
  const t0 = Date.now(), [a, b] = await Promise.all([listDrives(access), listDrives(access)]);
  assert.deepEqual([a, b, most], [['C:', 'D:'], ['C:', 'D:'], 2], 'hai ổ chết thì dừng hỏi'); assert.ok(Date.now() - t0 < 2500);
  const n = asked.length; assert.deepEqual(await listDrives(access), ['C:', 'D:'], 'còn treo: theo câu trả lời trước'); assert.equal(asked.length, n, 'không hỏi thêm');
  hung.forEach(r => r()); await new Promise(r => setTimeout(r, 5));
  hung.length = 0; const third = listDrives(async p => { if (!'CZ'.includes(p[0])) throw Error('không có'); });
  assert.deepEqual(await third, ['C:', 'Z:'], 'ổ đã rút thì mất, ổ mới thì hiện');
});

test('Windows: trong hay ngoài thư mục, viết kiểu nào cũng ra cùng câu trả lời', only, () => {
  const base = tmp(), cwd = path.join(base, 'Work'), out = path.join(base, 'Work2'); for (const d of [cwd, out, path.join(cwd, 'src')]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(cwd, 'src', 'a.txt'), 'x'); fs.writeFileSync(path.join(out, 's.txt'), 'x');
  fs.symlinkSync(out, path.join(cwd, 'link'), 'junction');
  const f = path.join(cwd, 'src', 'a.txt'), drive = cwd.slice(0, 2);
  for (const p of [f, f.toUpperCase(), f.toLowerCase(), f.replaceAll('\\', '/'), 'src\\a.txt', 'src/a.txt', '.\\src\\..\\src\\a.txt', 'SRC\\mới.txt', 'mới\\b.txt', '', cwd + '\\', cwd.slice(2) + '\\src'])
    assert.equal(inside(p, cwd), true, p);
  for (const p of [out, out + '\\s.txt', '..\\Work2\\s.txt', '../Work2', 'src\\..\\..\\Work2\\s.txt', 'link\\s.txt', 'LINK\\s.txt', 'link\\mới.txt', 'link.\\s.txt', 'link \\s.txt', '~\\x', 'C:\\Windows\\win.ini', '\\Windows', 'Z:\\x', drive + '..\\Work2\\s.txt',
    '\\\\127.0.0.1\\không-có\\x', '//127.0.0.1/không-có/x', '\\\\.\\pipe\\x', '\\\\?\\' + f, 'NUL', 'src\\con.txt', 'src\\a.txt:x', 'src\\a.txt::$DATA', 'a.txt.', cwd + ':x', cwd + '::$INDEX_ALLOCATION\\src\\a.txt'])
    assert.equal(inside(p, cwd), false, p);
  assert.deepEqual([under(out.toUpperCase() + '\\x', out), under(cwd, out)], [true, false]);
  fs.symlinkSync(path.join(cwd, 'v2'), path.join(cwd, 'v1'), 'junction'); fs.symlinkSync(path.join(cwd, 'v1'), path.join(cwd, 'v2'), 'junction');
  assert.throws(() => fs.realpathSync.native(path.join(cwd, 'v1')), e => !['ENOENT', 'ENOTDIR'].includes(e.code), 'junction vòng: lỗi khác "không có"');
  assert.deepEqual([inside('v1\\x', cwd), secretRead('Read', { file_path: 'v1\\x' }, cwd), under(path.join(cwd, 'v1', 'x'), out), typeof askData('Write', { file_path: 'v1\\x', content: '' }, cwd).change.outside], [false, true, true, 'string'], 'không biết trỏ đi đâu: ở ngoài, coi như riêng tư, và lệnh cấm vẫn cấm');
  assert.equal(relative(cwd, f), 'src/a.txt');
});

test('Windows: đọc ra ngoài thư mục thì được; ổ mạng khác, đường dẫn thiết bị, tên lạ thì từ chối; tên riêng tư thì hỏi', only, async () => {
  const base = tmp(), cwd = path.join(base, 'w'), out = path.join(base, 'out'), f = path.join(out, 'README.md'); for (const d of [cwd, out, path.join(base, '.ssh')]) fs.mkdirSync(d); fs.writeFileSync(f, 'x'); fs.symlinkSync(path.join(base, '.ssh'), path.join(cwd, 'noi'), 'junction');
  const hook = optionsFor({ cwd, folder: true, free: (t, i) => !secretRead(t, i, cwd) }, { mode: 'ask' }).hooks.PreToolUse[0].hooks[0];
  const act = async (tool_name, tool_input) => (await hook({ tool_name, tool_input }, 't', { signal: new AbortController().signal })).hookSpecificOutput?.permissionDecision;
  for (const p of [f, f.replaceAll('\\', '/'), f.toUpperCase(), '..\\out\\README.md', 'C:\\Windows\\win.ini', '\\Windows', 'src\\mới.txt']) for (const [t, k] of [['Read', 'file_path'], ['Grep', 'path'], ['Glob', 'path'], ['Glob', 'pattern']]) assert.equal(await act(t, { [k]: p }), 'allow', t + ' ' + p);
  for (const p of ['**\\*.js', 'C:\\Windows\\*']) assert.equal(await act('Glob', { pattern: p }), 'allow', p);
  for (const p of ['\\\\srv\\share\\x', '//srv/share/x', '\\\\.\\pipe\\x', '\\\\?\\' + f, '\\\\localhost\\C$\\x', 'NUL', 'src\\con.txt', f + ':x', f + '::$DATA', f + '.', '{src,//srv/share}/x']) for (const [t, k] of [['Read', 'file_path'], ['Grep', 'path'], ['Glob', 'path'], ['Glob', 'pattern']]) assert.equal(await act(t, { [k]: p }), 'deny', t + ' ' + p);
  for (const p of ['@(\\\\srv\\share|src)\\*', '(src|//srv/share)/*']) assert.equal(await act('Glob', { pattern: p }), 'deny', p);
  for (const p of ['.env', path.join(base, '.ssh', 'known'), 'noi\\known', 'C:\\x\\.AWS\\a']) assert.equal(await act('Read', { file_path: p }), 'ask', p);
});

test('Windows: file đính kèm đọc được khi viết bằng `\\` hay `/`; chỗ khác, luồng phụ thì không', only, () => {
  const base = tmp(), cwd = path.join(base, 'w'), dir = path.join(base, 'card-a'), f = path.join(dir, 'a.zip'); for (const d of [cwd, dir]) fs.mkdirSync(d); fs.writeFileSync(f, 'x');
  for (const p of [f, f.replaceAll('\\', '/'), f.toUpperCase()]) assert.equal(inAttached('Read', { file_path: p }, cwd, dir), true, p);
  assert.equal(inAttached('Read', { file_path: f }, 'Q:\\dự án', dir), true, 'dự án ở ổ khác với thư mục tạm');
  for (const p of [f + ':x', f + '.', dir + '\\nul', dir + '\\..\\w2\\x', path.join(base, 'card-b', 'x'), '\\\\?\\' + f]) assert.equal(inAttached('Read', { file_path: p }, cwd, dir), false, p);
});

test('Windows: ghi vào tên lạ, đường dẫn thiết bị, ổ mạng khác thì từ chối, và không chạm tới máy đó', only, async t => {
  const cwd = tmp(), att = tmp(), hook = optionsFor({ cwd, folder: true, attRoot: () => att }, { mode: 'edits' }).hooks.PreToolUse[0].hooks[0];
  const may = async f => (await hook({ tool_name: 'Write', tool_input: { file_path: f } }, 't', { signal: new AbortController().signal })).hookSpecificOutput?.permissionDecision;
  for (const f of ['a.txt:x', 'NUL', 'sub\\con.log', 'a.txt.', 'a.txt ', att + '\\x', att.toUpperCase() + '\\x', att + '\\x:y']) assert.equal(await may(f), 'deny', f);
  const local = p => p.replace(/^([A-Z]):/i, '\\\\localhost\\$1$$'), raw = [cwd, att].flatMap(d => ['\\\\?\\' + d, '\\\\.\\' + d, local(d), local(d).replace('localhost', '127.0.0.1'), local(d).replace('localhost', os.hostname())]).map(d => d + '\\x');
  const stat = t.mock.method(fs, 'statSync');
  for (const f of [...raw, ...raw.map(p => p.replaceAll('\\', '/')), '\\\\srv\\share\\x', '//srv/share/x', '\\\\?\\UNC\\srv\\share\\x'])
    for (const [tool_name, k] of [['Write', 'file_path'], ['Edit', 'file_path'], ['NotebookEdit', 'notebook_path']])
      assert.equal((await hook({ tool_name, tool_input: { [k]: f } }, 't', { signal: new AbortController().signal })).hookSpecificOutput?.permissionDecision, 'deny', tool_name + ' ' + f);
  assert.equal(stat.mock.calls.filter(c => String(c.arguments[0]).startsWith('\\\\')).length, 0); stat.mock.restore();
  for (const f of ['a.txt', 'sub\\b.txt', path.join(cwd, 'c.txt')]) assert.equal(await may(f), undefined, f);
  const seen = t.mock.method(fs, 'existsSync');
  assert.equal(askData('Write', { file_path: '\\\\srv\\share\\x.txt', content: 'x' }, cwd).change.outside, '\\\\srv\\share\\x.txt');
  assert.equal(seen.mock.callCount(), 0);
});

test('Windows: chọn thư mục làm việc và phục vụ file tĩnh', only, async () => {
  const dir = tmp(), root = tmp(); fs.mkdirSync(path.join(dir, 'Con cái')); fs.mkdirSync(path.join(root, 'src')); fs.writeFileSync(path.join(root, 'src', 'a.js'), 'x');
  const want = path.join(dir, 'Con cái');
  for (const p of [want, want.toUpperCase(), want.replaceAll('\\', '/'), want + '\\']) assert.equal((await resolveFolder(p)).cwd, want, 'luôn ra một cách viết, để khóa thư mục và so sánh đúng');
  assert.equal((await resolveFolder('~\\')).cwd, fs.realpathSync.native(os.homedir()));
  for (const p of ['\\\\.\\pipe\\', '\\\\.\\C:\\', 'NUL', want + '.txt', 'Q:\\không-có']) assert.ok((await resolveFolder(p)).error, p);
  assert.deepEqual([want, want.toUpperCase(), want.replaceAll('\\', '/'), want + '.'].map(sameFolder), [true, false, false, false]);
  assert.equal(staticPath(root, '/src/a.js'), path.join(root, 'src', 'a.js'));
  for (const p of ['/src\\..\\..\\x', '/src/..%5C..%5Cx', '/src/con', '/src/nul.js', '/src/a.js::$DATA', '/src/a.js:x', '/src/a.js.', '/C:/Windows/win.ini', '//127.0.0.1/x/y']) assert.equal(staticPath(root, p), null, p);
});

test('Windows: `/` trong hộp chọn thư mục là danh sách ổ đĩa', only, async () => {
  const out = [], s = createSessions({ query() {}, emit: m => out.push(m) });
  assert.deepEqual(await s.dirs({ folder: '/' }), { ok: true });
  assert.ok(out[0].path === '/' && out[0].list.includes(os.homedir().slice(0, 2)) && out[0].list.every(d => /^[A-Z]:$/.test(d)), JSON.stringify(out[0]));
});
