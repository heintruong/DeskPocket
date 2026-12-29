import { WIN } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApart } from '../apart.js';
import { readServers } from '../mcp.js';

// `git` thật, trên repo tạm và thư mục nhà giả. Số ca là số dòng của bảng ở docs/plans/2026-12-29-worktree.md.
const real = fs.realpathSync.native;
const tmps = [];
const tmp = (name = 'dp-apart-') => { const d = real(fs.mkdtempSync(path.join(os.tmpdir(), name))); tmps.push(d); return d; };
process.on('exit', () => tmps.forEach(d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {} }));
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const put = (dir, f, text = f) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
const commit = (dir, msg = 'x') => { git(dir, 'add', '-A'); git(dir, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', msg); return git(dir, 'rev-parse', 'HEAD'); };
/** Repo có một commit, và chỗ tạo bản riêng với thư mục nhà riêng. */
function set({ name = 'repo', files = ['a.txt'], opts = {} } = {}) {
  const box = tmp(), home = path.join(box, 'nha'), repo = path.join(box, name);
  fs.mkdirSync(home); fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  files.forEach(f => put(repo, f));
  if (files.length) commit(repo);
  return { box, home, repo, root: path.join(home, '.deskpocket-wt'), apart: createApart({ home, ...opts }) };
}
const refs = repo => git(repo, 'for-each-ref', '--format=%(refname)');
const trees = repo => git(repo, 'worktree', 'list', '--porcelain').match(/^worktree /gm).length;
/** Trả đúng mã, và không để lại gì trong repo hay trên đĩa. */
async function refuses(s, code, cwd = s.repo, title = 'việc') {
  const had = [refs(s.repo), trees(s.repo)];
  assert.deepEqual(await s.apart.create(cwd, title), { code });
  assert.deepEqual([refs(s.repo), trees(s.repo)], had, 'repo như cũ');
  if (fs.existsSync(s.root) && !fs.lstatSync(s.root).isSymbolicLink()) assert.deepEqual(fs.readdirSync(s.root), []);
}
/** Lệnh ghi dấu là nó đã chạy. Git chạy nó qua `sh`, trên Windows cũng vậy. */
const trap = (box, name) => { const f = path.join(box, 'RAN-' + name).replaceAll('\\', '/'); return { cmd: `touch '${f}'; cat`, ran: () => fs.existsSync(f) }; };

test('1, 10, 11: thư mục, nhánh, mốc cùng trỏ vào HEAD; tên nhánh không dấu; trùng tên thì -2', async () => {
  const s = set(), head = git(s.repo, 'rev-parse', 'HEAD');
  const a = await s.apart.create(s.repo, 'Sửa lỗi đăng nhập'), b = await s.apart.create(s.repo, 'Sửa lỗi đăng nhập');
  assert.deepEqual([a.from, a.branch, a.dirty, b.branch], [s.repo, 'deskpocket/sua-loi-dang-nhap', 0, 'deskpocket/sua-loi-dang-nhap-2']);
  assert.equal(path.dirname(a.cwd), s.root);
  assert.match(path.basename(a.cwd), /^repo-[0-9a-f]{6}$/);
  assert.equal(git(a.cwd, 'rev-parse', 'HEAD'), head);
  assert.equal(git(a.cwd, 'symbolic-ref', '--short', 'HEAD'), a.branch);
  assert.equal(git(s.repo, 'rev-parse', 'refs/deskpocket/' + path.basename(a.cwd)), head);
  assert.equal(fs.readFileSync(path.join(a.cwd, 'a.txt'), 'utf8'), 'a.txt');
  assert.equal(git(a.cwd, 'status', '--porcelain'), '');
});

test('2: file chưa commit không có ở bản riêng, được đếm, và thư mục chính không đổi', async () => {
  const s = set({ files: ['a.txt', '.gitignore'] });
  put(s.repo, '.gitignore', 'node_modules\n'); commit(s.repo);
  put(s.repo, 'a.txt', 'dở'); put(s.repo, 'thư mới/b c.txt'); put(s.repo, 'node_modules/x/index.js');
  const was = git(s.repo, 'status', '--porcelain'), a = await s.apart.create(s.repo, 'x');
  assert.equal(a.dirty, 2);
  assert.equal(fs.readFileSync(path.join(a.cwd, 'a.txt'), 'utf8'), 'a.txt');
  assert.deepEqual(fs.readdirSync(a.cwd).sort(), ['.git', '.gitignore', 'a.txt']);
  assert.deepEqual([git(s.repo, 'status', '--porcelain'), git(s.repo, 'symbolic-ref', '--short', 'HEAD')], [was, 'main']);
});

test('3, 4: thư mục con: đứng ở đúng thư mục đó; chưa từng commit thì từ chối', async t => {
  const s = set({ files: ['a.txt', 'packages/web/b.txt'] }), a = await s.apart.create(path.join(s.repo, 'packages', 'web'), 'x');
  assert.equal(path.relative(path.dirname(a.cwd), a.cwd), 'web');
  assert.equal(a.from, path.join(s.repo, 'packages', 'web'));
  assert.ok(fs.existsSync(path.join(a.cwd, 'b.txt')) && s.apart.ours(a.cwd));
  const n = set(); put(n.repo, 'moi/c.txt');
  await refuses(n, 'apart-sub', path.join(n.repo, 'moi'));
  await t.test('trong commit nó là symlink trỏ ra ngoài', { skip: WIN && 'symlink cần quyền trên Windows' }, async () => {
    const l = set({ files: [] }); fs.symlinkSync(l.box, path.join(l.repo, 'sub')); commit(l.repo);
    fs.unlinkSync(path.join(l.repo, 'sub')); fs.mkdirSync(path.join(l.repo, 'sub'));
    await refuses(l, 'apart-sub', path.join(l.repo, 'sub'));
  });
});

test('5, 6: không phải repo git; repo chưa có commit', async () => {
  const s = set(), other = tmp();
  await refuses(s, 'apart-repo', other);
  await refuses(s, 'apart-repo', path.join(s.repo, '.git'));
  const e = set({ files: [] });
  assert.deepEqual(await e.apart.create(e.repo, 'x'), { code: 'apart-empty' });
  assert.ok(!fs.existsSync(e.root));
});

test('7: máy không có git, hoặc git quá cũ', async t => {
  const s = set(), bin = tmp();
  s.apart = createApart({ home: s.home, env: { PATH: bin } });
  await refuses(s, 'apart-no-git');
  await t.test('cũ hơn 2.26', { skip: WIN && 'git giả là một script' }, async () => {
    fs.writeFileSync(path.join(bin, 'git'), '#!/bin/sh\necho "git version 2.25.4"\n', { mode: 0o755 });
    await refuses(s, 'apart-no-git');
  });
});

test('8, 9: HEAD tách khỏi nhánh; worktree do người dùng tự tạo', async () => {
  const s = set(), first = git(s.repo, 'rev-parse', 'HEAD');
  put(s.repo, 'b.txt'); const second = commit(s.repo);
  git(s.repo, 'checkout', '-q', first);
  assert.equal(git((await s.apart.create(s.repo, 'x')).cwd, 'rev-parse', 'HEAD'), first);
  const mine = path.join(s.box, 'cua-toi'); git(s.repo, 'worktree', 'add', '-q', mine, 'main');
  const a = await s.apart.create(real(mine), 'x');
  assert.deepEqual([git(a.cwd, 'rev-parse', 'HEAD'), a.from], [second, real(mine)]);
});

test('12: tên việc nào cũng ra tên nhánh hợp lệ', async () => {
  const s = set();
  for (const [title, want] of [['🎉', 'viec'], ['../../x', 'x'], ['-rf', 'rf'], ['con', 'viec-2'], ['a'.repeat(300), 'a'.repeat(40)], ['x'.repeat(39) + ' yy', 'x'.repeat(39)], ['Sửa lỗi hàm cộng trong tinh.js, rồi cho biết b…', 'sua-loi-ham-cong-trong-tinh-js-roi-cho'], ['x'.repeat(40) + ' yy', 'x'.repeat(40)], ['Đổi `$(id)` @{1}', 'doi-id-1'], ['', 'viec-3']])
    assert.equal((await s.apart.create(s.repo, title)).branch, 'deskpocket/' + want, title);
});

test('13: năm lần tạo cùng lúc, cùng tên', async () => {
  const s = set(), l = await Promise.all(Array.from({ length: 5 }, () => s.apart.create(s.repo, 'cùng tên')));
  assert.deepEqual(l.map(x => x.branch).sort(), ['', '-2', '-3', '-4', '-5'].map(x => 'deskpocket/cung-ten' + x));
  assert.equal(new Set(l.map(x => x.cwd)).size, 5);
});

test('14: repo đã có nhánh tên deskpocket', async () => { const s = set(); git(s.repo, 'branch', 'deskpocket'); await refuses(s, 'apart-fail'); });

test('15: hook và fsmonitor của repo không chạy', async () => {
  const s = set(), traps = ['post-checkout', 'reference-transaction', 'post-index-change'].map(n => {
    const x = trap(s.box, n); fs.writeFileSync(path.join(s.repo, '.git', 'hooks', n), `#!/bin/sh\n${x.cmd}\n`, { mode: 0o755 }); return x;
  });
  const fsm = trap(s.box, 'fsmonitor');
  git(s.repo, 'config', 'core.fsmonitor', fsm.cmd);
  assert.ok((await s.apart.create(s.repo, 'x')).cwd);
  assert.deepEqual([...traps, fsm].map(x => x.ran()), [false, false, false, false]);
  git(s.repo, 'worktree', 'add', '-q', path.join(s.box, 'doi-chung')); // đối chứng: không tắt thì chúng chạy
  assert.ok(traps[0].ran() && traps[1].ran());
});

test('16: repo tự khai chương trình mà git sẽ chạy: từ chối, không gì chạy', async t => {
  const at = { 'trong .git/config': (s, k, v) => git(s.repo, 'config', k, v),
    'qua include.path': (s, k, v) => { git(s.repo, 'config', '-f', path.join(s.repo, '.git', 'them'), k, v); git(s.repo, 'config', 'include.path', 'them'); },
    'trong config.worktree': (s, k, v) => { git(s.repo, 'config', 'extensions.worktreeConfig', 'true'); git(s.repo, 'config', '--worktree', k, v); } };
  for (const [where, write] of Object.entries(at)) for (const kind of ['filter.la.smudge', 'filter.la.clean', 'filter.la.process', 'hook.la.command'])
    await t.test(`${kind} ${where}`, async () => {
      const s = set({ files: ['a.txt', '.gitattributes'] }), x = trap(s.box, 'x');
      put(s.repo, '.gitattributes', '* filter=la\n'); commit(s.repo);
      write(s, kind, x.cmd); if (kind.startsWith('hook')) git(s.repo, 'config', 'hook.la.event', 'post-checkout');
      put(s.repo, 'a.txt', 'dở'); // `git status` phải đọc nội dung, và bộ lọc `clean` chạy ở đó
      await refuses(s, 'apart-program');
      assert.ok(!x.ran());
    });
});

test('16b: repo tải một phần: không tự tải tiếp, không chạy chương trình của remote', async () => {
  const s = set(), part = path.join(s.box, 'mot-phan'), x = trap(s.box, 'uploadpack');
  git(s.repo, 'config', 'uploadpack.allowFilter', 'true');
  git(s.box, 'clone', '-q', '--no-checkout', '--filter=blob:none', 'file://' + (WIN ? '/' : '') + s.repo.replaceAll('\\', '/'), part);
  git(part, 'config', 'remote.origin.uploadpack', x.cmd + ' #'); git(part, 'config', 'protocol.allow', 'always');
  await refuses({ ...s, repo: real(part) }, 'apart-fail');
  assert.ok(!x.ran());
});

test('17: bộ lọc trong cấu hình của người dùng (git-lfs) thì được', async t => {
  const s = set({ files: ['a.txt', '.gitattributes'] }), file = path.join(os.homedir(), '.gitconfig');
  put(s.repo, '.gitattributes', '*.txt filter=lfs\n'); commit(s.repo);
  t.after(() => fs.rmSync(file, { force: true }));
  git(s.repo, 'config', '--global', 'filter.lfs.smudge', 'cat'); git(s.repo, 'config', '--global', 'filter.lfs.clean', 'cat');
  assert.ok((await s.apart.create(s.repo, 'x')).cwd);
});

test('18: Windows, đường dẫn quá 260 ký tự', { skip: !WIN && 'giới hạn của Windows' }, async () => {
  const s = set();
  git(s.repo, 'config', 'core.longpaths', 'true');
  const blob = git(s.repo, 'rev-parse', 'HEAD:a.txt'), long = Array.from({ length: 5 }, () => 'x'.repeat(50)).join('/') + '/f.txt';
  git(s.repo, 'update-index', '--add', '--cacheinfo', `100644,${blob},${long}`);
  git(s.repo, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'dài'); git(s.repo, 'config', '--unset', 'core.longpaths');
  await refuses(s, 'apart-long');
});

test('19: Windows, repo ở ổ mạng: từ chối trước khi hỏi tới máy đó', { skip: !WIN && 'ổ mạng của Windows' }, async () => {
  const s = set(), at = Date.now();
  await refuses(s, 'apart-remote', '\\\\192.0.2.1\\chia-se\\repo');
  assert.ok(Date.now() - at < 5000);
});

test('20: quá giờ: git dừng hẳn, không để lại gì', async t => {
  const s = set({ opts: { ms: 1 } });
  await refuses(s, 'apart-fail');
  await t.test('giữa lúc chép file', { skip: WIN && 'git giả là một script' }, async () => {
    const bin = tmp(), git0 = execFileSync('which', ['git'], { encoding: 'utf8' }).trim(), pid = path.join(bin, 'pid');
    fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\n"${git0}" "$@"; rc=$?\ncase "$*" in *"worktree add"*) sleep 60 & echo $! > "${pid}"; wait;; esac\nexit $rc\n`, { mode: 0o755 });
    s.apart = createApart({ home: s.home, ms: 3000, env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH } });
    await refuses(s, 'apart-fail');
    assert.throws(() => process.kill(Number(fs.readFileSync(pid, 'utf8')), 0), { code: 'ESRCH' }, 'cả tiến trình con');
  });
});

test('21: tên repo có dấu cách, chữ tiếng Việt, dấu nháy', async () => {
  const s = set({ name: "Dự án của tôi's", files: ['Tài liệu/đọc tôi.txt'] }), a = await s.apart.create(path.join(s.repo, 'Tài liệu'), 'x');
  assert.match(path.basename(path.dirname(a.cwd)), /^du-an-cua-toi-s-[0-9a-f]{6}$/);
  assert.ok(fs.existsSync(path.join(a.cwd, 'đọc tôi.txt')));
});

test('22: biến GIT_* có sẵn không ảnh hưởng', async () => {
  const s = set(), other = set({ name: 'khac' }), x = trap(s.box, 'env');
  const env = { ...process.env, GIT_DIR: path.join(other.repo, '.git'), GIT_INDEX_FILE: path.join(s.box, 'idx'), GIT_WORK_TREE: other.repo, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_VALUE_0: s.box, GIT_SSH_COMMAND: x.cmd };
  const a = await createApart({ home: s.home, env }).create(s.repo, 'x');
  assert.equal(a.from, s.repo);
  assert.ok(refs(s.repo).includes(a.branch) && !refs(other.repo).includes('deskpocket') && !fs.existsSync(path.join(s.box, 'idx')));
});

test('23: ~/.deskpocket-wt là symlink (junction)', async () => {
  const s = set(), to = tmp();
  fs.symlinkSync(to, s.root, 'junction');
  await refuses(s, 'apart-fail');
  assert.deepEqual(fs.readdirSync(to), []);
});

test('24: Windows, git.exe đặt sẵn trong repo không chạy', { skip: !WIN && 'cách Windows tìm chương trình' }, async () => {
  const s = set(), sys = path.join(process.env.SystemRoot, 'System32');
  for (const n of ['git.exe', 'sh.exe']) fs.copyFileSync(path.join(sys, 'where.exe'), path.join(s.repo, n)); // chạy nhầm thì `--version` không ra số bản
  commit(s.repo);
  assert.ok((await s.apart.create(s.repo, 'x')).cwd);
  assert.ok((await createApart({ home: s.home, env: { ...process.env, Path: '.;' + (process.env.Path ?? process.env.PATH) } }).create(s.repo, 'x')).cwd, 'kể cả khi PATH có `.`');
});

test('core.worktree của repo chỉ đi nơi khác thì từ chối', async () => { const s = set(); git(s.repo, 'config', 'core.worktree', s.box); const had = refs(s.repo); assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-fail' }); assert.equal(refs(s.repo), had); });

test('submodule, repo bare có worktree: tạo được', async () => {
  const s = set(), lib = set({ name: 'lib' });
  git(s.repo, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', lib.repo, 'lib'); commit(s.repo);
  const a = await s.apart.create(path.join(s.repo, 'lib'), 'x');
  assert.ok(a.cwd && s.apart.ours(a.cwd), a.code);
  const bare = path.join(s.box, 'kho.git'), tree = path.join(s.box, 'cay'); git(s.box, 'clone', '-q', '--bare', s.repo, bare); git(bare, 'worktree', 'add', '-q', tree);
  assert.ok((await s.apart.create(real(tree), 'x')).cwd);
});

test('gỡ bản vừa tạo: thư mục, nhánh, mốc đều mất, thư mục chính không đổi', async () => {
  const s = set(), had = refs(s.repo), a = await s.apart.create(s.repo, 'x');
  await a.undo();
  assert.deepEqual([refs(s.repo), trees(s.repo), fs.readdirSync(s.root)], [had, 1, []]);
});

test('ours: chỉ nhận đúng bản riêng mà repo cũng ghi nhận', async t => {
  const s = set({ files: ['a.txt', 'sub/b.txt'] }), a = await s.apart.create(s.repo, 'x'), { ours } = s.apart;
  assert.equal(ours(a.cwd).dir, a.cwd);
  assert.equal(ours(path.join(a.cwd, 'sub')).dir, a.cwd);
  for (const no of [s.repo, s.root, s.home, path.join(s.root, 'khong-co'), a.cwd + path.sep, path.join(a.cwd, '..', path.basename(a.cwd), 'nope')]) assert.equal(ours(no), null, no);
  const fake = path.join(s.root, 'gia-123456'); // file `.git` giả, trỏ vào chỗ ghi của bản riêng thật
  fs.mkdirSync(fake); fs.copyFileSync(path.join(a.cwd, '.git'), path.join(fake, '.git'));
  assert.equal(ours(fake), null);
  git(s.root, 'init', '-q', 'thuong'); assert.equal(ours(path.join(s.root, 'thuong')), null, 'repo thường, không phải worktree');
  git(path.join(a.cwd, 'sub'), 'init', '-q'); assert.equal(ours(path.join(a.cwd, 'sub')), null, 'repo lồng bên trong');
  await t.test('symlink trong đó', () => { fs.symlinkSync(a.cwd, path.join(s.root, 'lien-ket'), 'junction'); assert.equal(ours(path.join(s.root, 'lien-ket')), null); });
});

test('máy chủ MCP cài cho repo chính vẫn dùng ở bản riêng; .mcp.json thì đọc ở bản riêng', async () => {
  const s = set({ files: [] }); put(s.repo, '.mcp.json', JSON.stringify({ mcpServers: { cua_repo: { command: 'x' } } })); commit(s.repo);
  const file = put(s.box, 'c.json', JSON.stringify({ projects: { [s.repo]: { mcpServers: { cua_toi: { command: 'y' } } } } })), a = await s.apart.create(s.repo, 'x');
  assert.deepEqual(readServers(file, a.cwd, s.home).map(x => [x.name, x.from]), [['cua_repo', 'repo'], ['cua_toi', 'local']]);
});
