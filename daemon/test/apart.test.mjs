import { WIN } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApart } from '../apart.js';
import { runDir } from '../rundir.js';
import { commit, git, put, real, refs, refuses, set, tmp, trees } from './fixtures/repos.mjs';
import { readServers } from '../mcp.js';

// Bản riêng: tạo, đặt tên, gỡ. Số ca là số dòng của bảng ở docs/plans/2026-12-29-worktree.md; các ca về repo không đáng tin ở apart-guard.test.mjs.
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
  const cases = [['🎉', 'viec'], ['../../x', 'x'], ['-rf', 'rf'], ['con', 'viec'], ['a'.repeat(300), 'a'.repeat(40)], ['x'.repeat(39) + ' yy', 'x'.repeat(39)], ['Sửa lỗi hàm cộng trong tinh.js, rồi cho biết b…', 'sua-loi-ham-cong-trong-tinh-js-roi-cho'], ['x'.repeat(40) + ' yy', 'x'.repeat(40)], ['Đổi `$(id)` @{1}', 'doi-id-1'], ['', 'viec']];
  const got = await Promise.all(cases.map(async ([title]) => (await s.apart.create(s.repo, title)).branch)); // cùng lúc cho nhanh, nên ba tên `viec` chia nhau số đuôi không theo thứ tự
  cases.forEach(([title, want], i) => want === 'viec' || assert.equal(got[i], 'deskpocket/' + want, title));
  assert.deepEqual(got.filter((_, i) => cases[i][1] === 'viec').sort(), ['deskpocket/viec', 'deskpocket/viec-2', 'deskpocket/viec-3']);
});

test('13: năm lần tạo cùng lúc, cùng tên', async () => {
  const s = set(), l = await Promise.all(Array.from({ length: 5 }, () => s.apart.create(s.repo, 'cùng tên')));
  assert.deepEqual(l.map(x => x.branch).sort(), ['', '-2', '-3', '-4', '-5'].map(x => 'deskpocket/cung-ten' + x));
  assert.equal(new Set(l.map(x => x.cwd)).size, 5);
});

test('14: repo đã có nhánh tên deskpocket', async () => { const s = set(); git(s.repo, 'branch', 'deskpocket'); await refuses(s, 'apart-name'); git(s.repo, 'pack-refs', '--all'); await refuses(s, 'apart-name'); });

test('18: Windows, đường dẫn quá 260 ký tự', { skip: !WIN && 'giới hạn của Windows' }, async () => {
  const s = set();
  git(s.repo, 'config', 'core.longpaths', 'true');
  const blob = git(s.repo, 'rev-parse', 'HEAD:a.txt'), long = Array.from({ length: 5 }, () => 'x'.repeat(50)).join('/') + '/f.txt';
  git(s.repo, 'update-index', '--add', '--cacheinfo', `100644,${blob},${long}`);
  git(s.repo, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'dài'); git(s.repo, 'config', '--unset', 'core.longpaths');
  await refuses(s, 'apart-long');
});

test('20b: daemon tắt giữa lúc chép file: git dừng ngay, bản đang tạo được gỡ, không nhận lần mới', async t => {
  const s = set({ files: ['a.txt', '.gitattributes'] }), file = path.join(os.homedir(), '.gitconfig'), on = path.join(s.box, 'dang-chep').replaceAll('\\', '/');
  t.after(() => fs.rmSync(file, { force: true }));
  put(s.repo, '.gitattributes', '*.txt filter=cham\n'); commit(s.repo);
  git(s.repo, 'config', '--global', 'filter.cham.smudge', `echo $$ > '${on}'; sleep 60; cat`);
  const had = [refs(s.repo), trees(s.repo)], job = s.apart.create(s.repo, 'x');
  for (let i = 0; i < 500 && !fs.existsSync(on); i++) await new Promise(r => setTimeout(r, 20));
  assert.ok(fs.existsSync(on), 'đang chép');
  const at = Date.now(); s.apart.stop();
  assert.deepEqual(await job, { code: 'apart-fail' });
  assert.ok(Date.now() - at < 4000, 'trong thời gian daemon chờ khi tắt');
  assert.deepEqual([refs(s.repo), trees(s.repo)], had);
  const left = fs.readdirSync(s.root); // Windows: `sleep` còn đứng trong thư mục đó nên chỉ dọn được bên trong
  assert.deepEqual(WIN ? left.flatMap(d => fs.readdirSync(path.join(s.root, d))) : left, []);
  if (!WIN) assert.throws(() => process.kill(Number(fs.readFileSync(on, 'utf8')), 0), { code: 'ESRCH' });
  assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-fail' });
  assert.deepEqual([refs(s.repo), trees(s.repo)], had);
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

test('20c: bộ lọc của người dùng để lại tiến trình nền giữ ống: không chờ nó', async t => {
  const s = set({ files: ['a.txt', '.gitattributes'] }), file = path.join(os.homedir(), '.gitconfig'), pid = path.join(s.box, 'pid').replaceAll('\\', '/');
  const js = put(s.box, 'nen.cjs', `const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},30000)'],{detached:true,stdio:['ignore','ignore','inherit']});require('fs').writeFileSync(${JSON.stringify(pid)},String(c.pid));c.unref()`).replaceAll('\\', '/');
  t.after(() => { fs.rmSync(file, { force: true }); try { process.kill(Number(fs.readFileSync(pid, 'utf8'))); } catch {} });
  put(s.repo, '.gitattributes', '*.txt filter=nen\n'); commit(s.repo);
  git(s.repo, 'config', '--global', 'filter.nen.smudge', `'${process.execPath.replaceAll('\\', '/')}' '${js}'; cat`);
  const at = Date.now(), a = await s.apart.create(s.repo, 'x');
  assert.ok(a.cwd && Date.now() - at < 15000, `${a.code} ${Date.now() - at}`);
  process.kill(Number(fs.readFileSync(pid, 'utf8')), 0); // nó còn sống thật
});

test('20d: daemon tắt đúng lúc ghi ref: không giết lệnh đó, không sót ref hay khóa', { skip: WIN && 'git giả là một script' }, async t => {
  const git0 = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  for (const [name, nth] of [['nhánh', 1], ['nhánh, do `worktree add` khóa', 2], ['mốc', 3]]) await t.test(name, async () => {
    const s = set(), bin = tmp(), had = refs(s.repo), n = path.join(bin, 'n');
    fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\n"${git0}" "$@"; rc=$?\ncase "$*" in *update-ref*) echo x >> "${n}"; sleep .3;; *'worktree add'*) ${nth === 2 ? `l='${s.repo}/.git/refs/heads/deskpocket/x.lock'; touch "$l"; trap 'rm "$l"; touch "${bin}/term"; exit 143' TERM; echo x >> "${n}"; sleep 20 & wait` : `echo x >> "${n}"`};; esac\nexit $rc\n`, { mode: 0o755 });
    const apart = createApart({ home: s.home, env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH } }), job = apart.create(s.repo, 'x');
    while (!fs.existsSync(n) || fs.readFileSync(n, 'utf8').length < nth * 2) await new Promise(r => setTimeout(r, 5));
    apart.stop();
    assert.deepEqual(await job, { code: 'apart-fail' });
    if (nth === 2) assert.ok(fs.existsSync(path.join(bin, 'term')), 'xin dừng trước, để git tự gỡ khóa');
    assert.equal(refs(s.repo), had); assert.deepEqual(fs.readdirSync(path.join(s.repo, '.git'), { recursive: true }).filter(f => f.endsWith('.lock')), []);
  });
});

test('20e: kho dựng riêng: dọn ngay sau mỗi lần; Linux, `/tmp` là ổ khác thì dựng ở thư mục nhà, repo ở ổ khác nhà thì từ chối', async t => {
  const left = () => fs.readdirSync(runDir()).filter(f => f.includes('git-')), s = set();
  assert.ok((await s.apart.create(s.repo, 'x')).cwd); assert.deepEqual(left(), []);
  const s2 = set(); git(s2.repo, 'config', 'filter.la.smudge', 'cat'); await refuses(s2, 'apart-program'); assert.deepEqual(left(), []);
  const shm = '/dev/shm';
  if (!fs.existsSync(shm) || fs.statSync(shm).dev === fs.statSync(os.tmpdir()).dev) return;
  const box = fs.mkdtempSync(path.join(shm, 'dp-apart-')); t.after(() => fs.rmSync(box, { recursive: true, force: true }));
  const far = path.join(box, 'repo'), b = set(); fs.cpSync(b.repo, far, { recursive: true }); fs.mkdirSync(path.join(box, 'nha'));
  assert.deepEqual(await b.apart.create(far, 'x'), { code: 'apart-volume' });
  const a = await createApart({ home: path.join(box, 'nha') }).create(far, 'x'); assert.ok(a.cwd, a.code);
  assert.equal(fs.readdirSync(path.join(box, 'nha', '.deskpocket-wt')).length, 1);
});

test('21: tên repo có dấu cách, chữ tiếng Việt, dấu nháy', async () => {
  const s = set({ name: "Dự án của tôi's", files: ['Tài liệu/đọc tôi.txt'] }), a = await s.apart.create(path.join(s.repo, 'Tài liệu'), 'x');
  assert.match(path.basename(path.dirname(a.cwd)), /^du-an-cua-toi-s-[0-9a-f]{6}$/);
  assert.ok(fs.existsSync(path.join(a.cwd, 'đọc tôi.txt')));
});

test('23: ~/.deskpocket-wt là symlink (junction)', async () => {
  const s = set(), to = tmp();
  fs.symlinkSync(to, s.root, 'junction');
  await refuses(s, 'apart-fail');
  assert.deepEqual(fs.readdirSync(to), []);
});

test('submodule, repo bare có worktree: tạo được', async () => {
  const s = set(), lib = set({ name: 'lib' });
  git(s.repo, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', lib.repo, 'lib'); commit(s.repo);
  const a = await s.apart.create(path.join(s.repo, 'lib'), 'x');
  assert.ok(a.cwd && s.apart.ours(a.cwd), a.code);
  const bare = path.join(s.box, 'kho.git'), tree = path.join(s.box, 'cay'); git(s.box, 'clone', '-q', '--bare', s.repo, bare); git(bare, 'worktree', 'add', '-q', tree);
  assert.ok((await s.apart.create(real(tree), 'x')).cwd);
});

test('16p: repo dùng reftable (`refs/heads` là một file): tạo được, gỡ sạch', async t => {
  const s = set(); fs.rmSync(path.join(s.repo, '.git'), { recursive: true });
  try { git(s.repo, 'init', '-q', '-b', 'main', '--ref-format=reftable'); } catch { return t.skip('git này chưa có reftable'); }
  commit(s.repo); const a = await s.apart.create(s.repo, 'x');
  assert.deepEqual([a.branch, a.cwd && git(a.cwd, 'status', '--porcelain', '-b')], ['deskpocket/x', '## deskpocket/x']);
  await a.undo(); assert.deepEqual([git(s.repo, 'for-each-ref', '--format=%(refname)'), fs.readdirSync(s.root)], ['refs/heads/main', []]);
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
