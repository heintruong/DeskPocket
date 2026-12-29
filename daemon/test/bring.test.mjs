import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import { createApart } from '../apart.js';
import { NoSwap, goodPath, looker, merge, swap } from '../bring.js';
import { BOX, between, commit, git, put, set, tmp, trap } from './fixtures/repos.mjs';

// "Đưa về" với `git` thật, repo tạm và thư mục nhà giả. Số ca (B…) là số dòng của bảng ở docs/plans/2026-12-29-worktree.md.
const WIN = process.platform === 'win32', posix = { skip: WIN && 'Windows: không có symlink hay quyền kiểu Unix' };
const read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8'), has = (dir, f) => !!fs.lstatSync(path.join(dir, f), { throwIfNoEntry: false });
const rm = (dir, f) => fs.rmSync(path.join(dir, f), { recursive: true });
/** Mọi thứ trong `dir` trừ `.git`: tên, loại, quyền, nội dung. */
const shot = (dir, at = '') => fs.readdirSync(path.join(dir, at)).filter(n => at || n !== '.git').sort().flatMap(n => {
  const f = path.posix.join(at, n), st = fs.lstatSync(path.join(dir, f));
  return st.isDirectory() ? [f + '/', ...shot(dir, f)] : [`${f} ${st.isSymbolicLink() ? '-> ' + fs.readlinkSync(path.join(dir, f)) : (st.mode & 0o777).toString(8) + ' ' + fs.readFileSync(path.join(dir, f), 'latin1')}`];
});
/** Repo có `files` (tên → nội dung), và một bản riêng của nó. */
async function pair(files = { 'a.txt': 'a\n' }, { conf = [], opts = {}, before = () => {} } = {}) {
  const s = set({ files: [], opts });
  for (const [k, v] of [['core.autocrlf', 'false'], ...conf]) git(s.repo, 'config', k, v); // Git trên Windows đặt sẵn `true`; ca B20 bật lại
  for (const [f, text] of Object.entries(files)) put(s.repo, f, text);
  before(s);
  commit(s.repo);
  const a = await s.apart.create(s.repo, 'việc');
  assert.ok(a.cwd, JSON.stringify(a));
  return { ...s, a, own: a.cwd, mark: () => git(s.repo, 'rev-parse', 'refs/deskpocket/' + path.basename(a.cwd)), left: () => s.apart.left(a.cwd), bring: (from = s.repo, signal) => s.apart.bring(a.cwd, from, signal) };
}
/** Từ chối đúng mã, đúng file, và không gì đổi: file, index, mốc, chỗ giữ file cũ. */
async function stays(s, code, files, from = s.repo) {
  const was = [shot(s.repo), git(s.repo, 'ls-files', '-s'), s.mark()];
  const r = await s.bring(from);
  assert.equal(r.code, code); if (files) assert.deepEqual(r.files.sort(), files);
  assert.deepEqual([shot(s.repo), git(s.repo, 'ls-files', '-s'), s.mark()], was, 'thư mục chính như cũ');
  clean(s);
}
const clean = s => assert.deepEqual(fs.readdirSync(s.root), [path.basename(s.own)], 'không sót gì ở ~/.deskpocket-wt');
const N = 40, lines = (over = {}) => Array.from({ length: N }, (_, i) => (over[i] ?? 'dòng ' + i) + '\n').join('');

it('merge: bảng ba bên', () => {
  const f = (oid, mode = '100644') => ({ oid, mode }), X = '100755', L = '120000', A = f('a'), B = f('b'), C = f('c');
  for (const [name, b, o, t, want] of [
    ['bản riêng sửa', A, A, B, B], ['chỉ thư mục chính sửa', A, B, A, B], ['hai bên giống nhau', A, B, B, B], ['cả hai sửa', A, B, C, f('')],
    ['thêm', null, null, A, A], ['cùng thêm, khác nhau', null, A, B, false], ['cùng thêm, khác quyền chạy', null, A, f('a', X), f('a', X)],
    ['xóa', A, A, null, null], ['cả hai xóa', A, null, null, null], ['xóa, bên kia sửa', A, B, null, false], ['sửa, bên kia xóa', A, null, B, false],
    ['đổi quyền chạy, bên kia sửa', A, B, f('a', X), f('b', X)], ['sửa, bên kia đổi quyền chạy', A, f('a', X), B, f('b', X)],
    ['thành symlink', A, A, f('l', L), f('l', L)], ['thành symlink, bên kia sửa', A, B, f('l', L), false], ['hai symlink khác nhau', f('l', L), f('m', L), f('n', L), false],
  ]) assert.deepEqual(merge(b, o, t), want, name);
});

it('goodPath: không ra ngoài, không vào .git', () => {
  for (const p of ['a', 'a/b c', '.gitignore', 'a/.github/x', '..a/b', 'git~x']) assert.ok(goodPath(p), p);
  for (const p of ['', '/a', 'a/', 'a//b', '.', '../a', 'a/../b', '.git/x', 'a/.GIT/x', '.git', '.git./x', '.git /x', 'GIT~1/x', '.g\u200cit/hooks/x', 'a\0b', 'a\uFFFDb']) assert.ok(!goodPath(p), JSON.stringify(p));
  if (WIN) for (const p of ['a\\b', 'c:x', 'nul', 'a/con.txt', 'a.']) assert.ok(!goodPath(p), p);
});

it('B1: sửa, thêm, xóa, đổi tên, nhị phân, file chạy được, symlink: thư mục chính y như vậy, chưa commit, index không đổi', async () => {
  const s = await pair({ 'sua.txt': 'cũ\n', 'xoa/sau/x.txt': 'x\n', 'ten cũ.txt': lines(), 'giu.txt': 'giữ\n', 'chay.sh': '#!/bin/sh\n' });
  const index = git(s.repo, 'ls-files', '-s'), head = git(s.repo, 'rev-parse', 'HEAD');
  put(s.own, 'sua.txt', 'mới\n'); put(s.own, `moi/đây ${WIN ? "'nháy'" : '"nháy"'}.txt`, 'm\n'); rm(s.own, 'xoa'); fs.renameSync(path.join(s.own, 'ten cũ.txt'), path.join(s.own, 'tên mới.txt'));
  put(s.own, 'anh.bin', Buffer.from([0, 1, 2, 255, 0])); put(s.own, 'rong', '');
  if (!WIN) { fs.chmodSync(path.join(s.own, 'chay.sh'), 0o755); fs.symlinkSync('/khong/co/dau', path.join(s.own, 'lien-ket')); }
  assert.equal(await s.left(), WIN ? 7 : 9);
  assert.deepEqual(await s.bring(), { n: WIN ? 7 : 9, nested: [] });
  assert.deepEqual(shot(s.repo), shot(s.own));
  assert.equal(git(s.repo, 'ls-files', '-s'), index); assert.equal(git(s.repo, 'rev-parse', 'HEAD'), head);
  assert.equal(await s.left(), 0); clean(s);
});

it('B2, B3: cùng một file: khác dòng thì gộp, phần sửa dở còn; cùng dòng, hay file nhị phân, thì vướng và không file nào đổi', async () => {
  const s = await pair({ 'a.txt': lines(), 'b.bin': '\0a', 'c.txt': 'c\n' });
  put(s.own, 'a.txt', lines({ 2: 'riêng' })); put(s.own, 'c.txt', 'c2\n');
  put(s.repo, 'a.txt', lines({ 2: 'chính' })); await stays(s, 'apart-clash', ['a.txt']);
  put(s.repo, 'a.txt', lines({ 30: 'chính' })); put(s.own, 'b.bin', '\0b'); put(s.repo, 'b.bin', '\0c'); await stays(s, 'apart-clash', ['b.bin']);
  put(s.repo, 'b.bin', '\0a');
  assert.equal((await s.bring()).n, 3);
  assert.equal(read(s.repo, 'a.txt'), lines({ 2: 'riêng', 30: 'chính' })); assert.equal(read(s.repo, 'c.txt'), 'c2\n');
});

it('file có đoạn lặp: gộp đúng chỗ, không dán vào đoạn giống nó', async () => {
  const part = 'if (x) {\n  a();\n}\n\n', s = await pair({ 'a.js': part.repeat(8) });
  const edit = (n, to) => part.repeat(n) + to + part.repeat(7 - n);
  put(s.own, 'a.js', edit(6, 'if (x) {\n  b();\n}\n\n')); put(s.repo, 'a.js', 'đầu\n' + part.repeat(8));
  assert.equal((await s.bring()).n, 1);
  assert.equal(read(s.repo, 'a.js'), 'đầu\n' + edit(6, 'if (x) {\n  b();\n}\n\n'));
});

it('B4, B5: file mới trùng tên; một bên xóa, bên kia sửa', async () => {
  const s = await pair({ 'x': 'x\n', 'y': 'y\n', '.gitignore': 'z\n' });
  put(s.own, 'moi', 'riêng\n'); put(s.repo, 'moi', 'chính\n'); await stays(s, 'apart-clash', ['moi']);
  put(s.repo, 'moi', 'riêng\n');
  put(s.own, '.gitignore', ''); put(s.own, 'z', 'riêng\n'); put(s.repo, 'z', 'bị bỏ qua\n'); await stays(s, 'apart-clash', ['z']); rm(s.repo, 'z');
  rm(s.own, 'x'); put(s.repo, 'x', 'x2\n'); put(s.own, 'y', 'y2\n'); rm(s.repo, 'y'); await stays(s, 'apart-clash', ['x', 'y']);
  put(s.repo, 'x', 'x\n'); put(s.repo, 'y', 'y\n');
  assert.equal((await s.bring()).n, 5); assert.deepEqual(shot(s.repo), shot(s.own));
});

it('B6, B7, B8, B10: đã commit một nửa; đưa hai lần, có gc ở giữa; không có gì mới; file bị bỏ qua', async () => {
  const s = await pair({ 'a': '1\n', 'b': '1\n', '.gitignore': 'node_modules\n' });
  put(s.own, 'node_modules/x', 'x'); assert.equal(await s.left(), 0); await stays(s, 'apart-none', []);
  put(s.own, 'a', '2\n'); commit(s.own); put(s.own, 'b', '2\n'); put(s.own, 'c', 'c\n');
  assert.equal((await s.bring()).n, 3); assert.ok(!has(s.repo, 'node_modules'));
  git(s.repo, 'reflog', 'expire', '--expire=now', '--all'); git(s.repo, 'gc', '-q', '--prune=now');
  assert.equal(await s.left(), 0);
  put(s.repo, 'a', 'người dùng sửa tiếp\n'); put(s.own, 'c', 'c2\n'); // `a` không có gì mới ở bản riêng nên không vướng
  assert.deepEqual(await s.bring(), { n: 1, nested: [] });
  assert.deepEqual(['a', 'b', 'c'].map(f => read(s.repo, f)), ['người dùng sửa tiếp\n', '2\n', 'c2\n']);
});

it('left không ghi gì vào kho của repo', async () => {
  const s = await pair(), count = () => git(s.repo, 'count-objects', '-v'), was = count();
  put(s.own, 'to.bin', 'x'.repeat(1e6)); put(s.own, 'a.txt', 'b\n');
  assert.equal(await s.left(), 2); assert.equal(count(), was);
});

it('file sửa cùng cỡ, cùng giờ với index: vẫn thấy là đổi', async () => {
  const s = await pair({ 'a.txt': 'aaaa\n' }), f = path.join(s.own, 'a.txt'), st = fs.statSync(f);
  fs.writeFileSync(f, 'bbbb\n'); fs.utimesSync(f, st.atime, st.mtime);
  assert.equal(await s.left(), 1);
});

it('B9: `from` là thư mục con: đưa cả file ngoài nó', async () => {
  const s = set({ files: ['web/a', 'b'] }), a = await s.apart.create(path.join(s.repo, 'web'), 'x');
  put(a.cwd, 'a', '2'); put(a.cwd, '../b', '3');
  assert.equal(await s.apart.left(a.cwd), 2);
  assert.equal((await s.apart.bring(a.cwd, path.join(s.repo, 'web'))).n, 2);
  assert.deepEqual([read(s.repo, 'web/a'), read(s.repo, 'b')], ['2', '3']);
});

it('B11: repo git lồng trong bản riêng: không đưa, nêu tên, chương trình của nó không chạy', async () => {
  const s = await pair(), nest = path.join(s.own, 'ngoài/kho'), x = trap(s.box, 'x');
  fs.mkdirSync(nest, { recursive: true }); git(nest, 'init', '-q'); put(nest, 'f', 'aa'); commit(nest);
  const evil = () => { put(nest, '.gitattributes', '* filter=x\n'); put(nest, 'f', 'bb'); for (const k of ['clean', 'process']) git(nest, 'config', 'filter.x.' + k, x.cmd); git(nest, 'config', 'core.fsmonitor', x.cmd); };
  evil(); put(s.own, 'a.txt', 'b\n');
  assert.equal(await s.left(), 1);
  assert.deepEqual(await s.bring(), { n: 1, nested: ['ngoài/kho/'] });
  git(s.own, 'update-index', '--add', '--cacheinfo', `160000,${git(nest, 'rev-parse', 'HEAD')},ngoài/kho`); // nay là submodule trong index
  put(s.own, 'a.txt', 'c\n');
  assert.deepEqual(await s.bring(), { n: 1, nested: ['ngoài/kho/'] });
  assert.ok(!has(s.repo, 'ngoài')); assert.ok(!x.ran());
});

it('B12: symlink ra ngoài ở thư mục chính: không ghi xuyên qua', posix, async () => {
  const s = await pair({ 'a': 'a\n', 'd/f': 'f\n' }), out = tmp(); put(out, 'a', 'a\n'); put(out, 'f', 'f\n');
  const was = shot(out);
  put(s.own, 'd/x', 'x\n'); rm(s.repo, 'd'); fs.symlinkSync(out, path.join(s.repo, 'd')); await stays(s, 'apart-clash', ['d/x']);
  put(s.own, 'd/f', 'f2\n'); await stays(s, 'apart-clash', ['d/f', 'd/x']);
  fs.unlinkSync(path.join(s.repo, 'd')); put(s.repo, 'd/f', 'f\n');
  put(s.own, 'a', 'a2\n'); rm(s.repo, 'a'); fs.symlinkSync(path.join(out, 'a'), path.join(s.repo, 'a')); await stays(s, 'apart-clash', ['a']);
  assert.deepEqual(shot(out), was);
});

it('B13: thư mục thành file, thành symlink, và ngược lại', posix, async () => {
  const s = await pair({ 'd/a': 'a\n', 'd/sau/b': 'b\n', 'e/a': 'a\n', 'f': 'f\n' }, { before: s => fs.symlinkSync('/tmp', path.join(s.repo, 'l')) });
  rm(s.own, 'd'); put(s.own, 'd', 'file\n'); rm(s.own, 'e'); fs.symlinkSync('/etc', path.join(s.own, 'e'));
  rm(s.own, 'f'); put(s.own, 'f/g', 'g\n'); rm(s.own, 'l'); put(s.own, 'l/m', 'm\n');
  put(s.repo, 'd/sau/rieng', 'của người dùng\n'); await stays(s, 'apart-clash', ['d']);
  rm(s.repo, 'd/sau/rieng');
  assert.ok((await s.bring()).n); assert.deepEqual(shot(s.repo), shot(s.own));
});

it('B14: đổi tên chỉ khác hoa thường: file còn, tên mới', async () => {
  const s = await pair({ 'A.txt': 'a\n', 'Thu/x': 'x\n' });
  fs.renameSync(path.join(s.own, 'A.txt'), path.join(s.own, 'a.txt')); git(s.own, 'rm', '-q', '--cached', 'A.txt'); git(s.own, 'add', 'a.txt');
  assert.equal((await s.bring()).n, 2);
  assert.deepEqual(fs.readdirSync(s.repo).sort(), ['.git', 'Thu', 'a.txt']); assert.equal(read(s.repo, 'a.txt'), 'a\n');
});

it('B14: file mới chỉ khác hoa thường với file của người dùng: vướng, không đè', { skip: !fs.existsSync(new URL('./BRING.test.mjs', import.meta.url)) && 'ổ đĩa phân biệt hoa thường' }, async () => {
  const s = await pair(); put(s.own, 'moi.txt', 'riêng\n'); put(s.repo, 'MOI.txt', 'chính\n'); await stays(s, 'apart-clash', ['moi.txt']);
});

it('B15: index của bản riêng có tên đi vào .git', async () => {
  const s = await pair(), at = path.join(s.repo, '.git/worktrees', path.basename(s.own), 'index');
  const oid = execFileSync('git', ['-C', s.own, 'hash-object', '-w', '--stdin'], { input: '#!/bin/sh\n', encoding: 'utf8' }).trim();
  git(s.own, 'update-index', '--add', '--cacheinfo', `100755,${oid},xgit/hooks/post-commit`); git(s.own, 'update-index', '--skip-worktree', 'xgit/hooks/post-commit'); // không có trên đĩa mà git vẫn tin là còn
  const b = fs.readFileSync(at), i = b.indexOf('xgit/hooks'); b[i] = '.'.charCodeAt(0);
  fs.writeFileSync(at, Buffer.concat([b.subarray(0, -20), (await import('node:crypto')).createHash('sha1').update(b.subarray(0, -20)).digest()]));
  assert.match(git(s.own, 'ls-files'), /^\.git\/hooks\/post-commit$/m, 'git nhận index này');
  put(s.own, 'a.txt', 'b\n'); await stays(s, 'apart-fail'); assert.ok(!has(s.repo, '.git/hooks/post-commit'));
});

it('B16: ghi hỏng giữa chừng: trả lại hết, không sót file tạm', posix, async t => {
  t.mock.method(console, 'error', () => {});
  const s = await pair({ 'a': 'a\n', 'k/b': 'b\n', 'xoa/c': 'c\n', 'z': 'z\n' });
  put(s.own, 'a', 'a2\n'); put(s.own, 'k/b', 'b2\n'); rm(s.own, 'xoa'); put(s.own, 'moi/sau/d', 'd\n'); put(s.own, 'z', 'z2\n');
  fs.chmodSync(path.join(s.repo, 'k'), 0o555);
  try { await stays(s, 'apart-write', ['k/b']); } finally { fs.chmodSync(path.join(s.repo, 'k'), 0o755); }
  assert.ok((await s.bring()).n); assert.deepEqual(shot(s.repo), shot(s.own));
});

/** `swap` với hai file sửa, một file mới; `meddle` chen vào ở bước `fs[fn]` thứ `at`. */
function meddled(t, fn, at, meddle) {
  const root = tmp(), stage = tmp(), bag = path.join(tmp(), 'bag');
  for (const f of ['a', 'd/b']) { put(root, f, 'cũ ' + f); put(stage, f, 'mới ' + f); }
  put(stage, 'n/m', 'mới');
  const look = looker(root, []), jobs = ['a', 'd/b', 'n/m'].map(p => ({ p, at: null, st: null, ...look(p), put: true, keep: true })), was = shot(root);
  const real = fs[fn]; let n = 0;
  const m = t.mock.method(fs, fn, (...a) => { if (++n === at) meddle(root, a); return real(...a); });
  let err = null; try { swap(root, stage, jobs, bag); } catch (e) { err = e; }
  m.mock.restore();
  return { root, was, err, bag, cwd: process.cwd() };
}
it('B16: file đổi, bị chiếm chỗ, hay thư mục bị tráo thành symlink ngay lúc tráo', async t => {
  t.mock.method(console, 'error', () => {});
  const here = process.cwd();
  // người dùng lưu file đúng lúc đó: bản của họ thắng
  let r = meddled(t, 'renameSync', 2, root => put(root, 'd/b', 'người dùng vừa lưu'));
  assert.ok(r.err instanceof NoSwap); assert.equal(r.err.file, 'd/b'); assert.equal(r.err.half, null);
  assert.deepEqual([read(r.root, 'a'), read(r.root, 'd/b'), has(r.root, 'n')], ['cũ a', 'người dùng vừa lưu', false]); assert.ok(!fs.existsSync(r.bag)); assert.equal(r.cwd, here);
  // có file mới hiện ra ở chỗ sắp đặt: không đè nó
  r = meddled(t, 'linkSync', 3, root => put(root, 'n/m', 'của ai đó'));
  assert.equal(r.err.file, 'n/m'); assert.deepEqual([read(r.root, 'a'), read(r.root, 'd/b'), read(r.root, 'n/m')], ['cũ a', 'cũ d/b', 'của ai đó']);
  // không đặt lại được file cũ: nói ra, và giữ nó
  r = meddled(t, 'linkSync', 2, root => { rm(root, 'd'); put(root, 'd', 'chiếm chỗ'); });
  assert.equal(r.err.half, r.bag); assert.equal(read(r.root, 'a'), 'cũ a'); assert.equal(read(r.bag, '1'), 'cũ d/b'); assert.match(read(r.bag, 'DANH-SACH.txt'), /^1\td\/b$/m);
  if (!WIN) {
    const out = tmp(); put(out, 'b', 'ngoài');
    r = meddled(t, 'linkSync', 2, root => { fs.renameSync(path.join(root, 'd'), path.join(root, 'd2')); fs.symlinkSync(out, path.join(root, 'd')); }); // đã đứng trong `d` thật rồi mới bị tráo
    assert.equal(read(out, 'b'), 'ngoài'); assert.deepEqual(fs.readdirSync(out), ['b']);
  }
});

it('B17: `from` không phải repo của bản riêng, bản riêng giả: từ chối, không lệnh git nào chạy', async () => {
  const s = await pair(), other = set(); put(s.own, 'a.txt', 'b\n');
  const bin = tmp(), log = path.join(bin, 'log'), spy = createApart({ home: s.home, ...(WIN ? { box: '' } : between(bin, `echo x >> '${log}'\nexec "$REAL" "$@"`)) });
  const fake = path.join(s.root, 'gia-000000'); fs.mkdirSync(fake); put(fake, '.git', `gitdir: ${path.join(s.repo, '.git/worktrees', path.basename(s.own))}\n`);
  const claims = tmp(); put(claims, '.git', `gitdir: ${path.join(s.repo, '.git')}\n`); put(claims, 'a.txt', 'của người khác\n');
  const linked = tmp(); if (!WIN) fs.symlinkSync(s.repo, path.join(linked, 'r'));
  for (const [cwd, from, code] of [[s.own, other.repo, 'apart-other'], [s.own, path.join(s.box, 'khong-co'), 'apart-other'], [s.own, s.own, 'apart-other'], [s.own, tmp(), 'apart-other'], [s.own, 'repo', 'apart-other'], [s.own, path.join(linked, 'r'), 'apart-other'],
    [s.repo, s.repo, 'apart-gone'], [fake, s.repo, 'apart-gone'], [path.join(s.root, 'khong-co'), s.repo, 'apart-gone'], [s.root, s.repo, 'apart-gone']])
    assert.equal((await spy.bring(cwd, from)).code, code, `${cwd} → ${from}`);
  assert.ok(!fs.existsSync(log), 'chưa lệnh git nào chạy');
  assert.equal((await s.bring(claims)).code, 'apart-other'); assert.equal(read(claims, 'a.txt'), 'của người khác\n');
  assert.equal(await s.apart.left(fake), -1);
  rm(fake, ''); assert.equal((await s.bring()).n, 1);
});

it('đưa về một worktree khác của người dùng, và về submodule', async () => {
  const s = set(), wt = path.join(s.box, 'wt'); git(s.repo, 'worktree', 'add', '-q', wt, '-b', 'khac');
  const a = await s.apart.create(wt, 'x'); put(a.cwd, 'a.txt', '2'); assert.equal((await s.apart.bring(a.cwd, wt)).n, 1); assert.deepEqual([read(wt, 'a.txt'), read(s.repo, 'a.txt')], ['2', 'a.txt']);
  const top = set(); git(top.repo, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', s.repo, 'phu'); commit(top.repo);
  const b = await top.apart.create(path.join(top.repo, 'phu'), 'x'); assert.ok(b.cwd, JSON.stringify(b));
  put(b.cwd, 'a.txt', '3'); assert.equal((await top.apart.bring(b.cwd, path.join(top.repo, 'phu'))).n, 1); assert.equal(read(top.repo, 'phu/a.txt'), '3');
});

it('B18: chương trình repo khai sau khi đã tạo bản riêng', async () => {
  const s = await pair({ 'a.txt': lines(), '.gitattributes': '*.txt diff=x merge=x\n' }), x = trap(s.box, 'x');
  for (const k of ['diff.external', 'diff.x.command', 'diff.x.textconv', 'merge.x.driver', 'core.fsmonitor', 'core.pager', 'core.editor', 'core.sshCommand', 'merge.tool', 'mergetool.x.cmd']) git(s.repo, 'config', k, x.cmd);
  const hooks = path.join(s.repo, '.git/hooks'); fs.mkdirSync(hooks, { recursive: true }); for (const h of ['post-index-change', 'reference-transaction', 'post-checkout']) fs.writeFileSync(path.join(hooks, h), `#!/bin/sh\n${x.cmd}\n`, { mode: 0o755 });
  put(s.own, 'a.txt', lines({ 2: 'riêng' })); put(s.repo, 'a.txt', lines({ 30: 'chính' }));
  assert.equal(await s.left(), 1); assert.equal((await s.bring()).n, 1);
  assert.equal(read(s.repo, 'a.txt'), lines({ 2: 'riêng', 30: 'chính' })); assert.ok(!x.ran());
  put(s.own, 'a.txt', lines({ 3: 'riêng' }));
  for (const k of ['filter.x.clean', 'filter.x.smudge', 'hook.x.command', 'include.path']) { git(s.repo, 'config', k, k === 'include.path' ? 'khong-co' : x.cmd); assert.equal((await s.bring()).code, 'apart-program', k); assert.equal(await s.left(), -1); git(s.repo, 'config', '--unset-all', k); }
  assert.ok(!x.ran());
});

it('B19: bộ lọc mức máy: macOS từ chối và không đổi gì, máy khác thì chạy như git của người dùng', async t => {
  const conf = put(tmp(), 'gitconfig', '[filter "hoa"]\n\tclean = tr A-Z a-z\n\tsmudge = tr a-z A-Z\n'), had = process.env.GIT_CONFIG_GLOBAL;
  t.after(() => { if (had === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = had; });
  const home = tmp(); fs.copyFileSync(conf, path.join(home, '.gitconfig')); const env = { ...process.env, HOME: home, USERPROFILE: home };
  const s = await pair({ 'a.txt': 'a\n' }, { opts: { env } });
  put(s.own, '.gitattributes', '*.hoa filter=hoa\n'); put(s.own, 'x.hoa', 'ABC\n');
  if (BOX) return stays(s, 'apart-filter');
  assert.equal((await s.bring()).n, 2); assert.equal(read(s.repo, 'x.hoa'), 'ABC\n');
});

it('B20: autocrlf: thư mục chính vẫn CRLF, sửa hai chỗ vẫn gộp; safecrlf không làm hỏng', async () => {
  const crlf = s => s.replaceAll('\n', '\r\n');
  const s = await pair({ 'a.txt': crlf(lines()), 'b.txt': 'b\r\n' }, { conf: [['core.autocrlf', 'true']] });
  git(s.repo, 'config', 'core.safecrlf', 'true');
  assert.equal(read(s.own, 'a.txt'), crlf(lines()));
  put(s.own, 'a.txt', crlf(lines({ 2: 'riêng' }))); put(s.repo, 'a.txt', crlf(lines({ 30: 'chính' }))); put(s.own, 'b.txt', 'b2\n'); put(s.own, 'm.txt', 'm\n');
  assert.equal((await s.bring()).n, 3);
  assert.deepEqual(['a.txt', 'b.txt', 'm.txt'].map(f => read(s.repo, f)), [crlf(lines({ 2: 'riêng', 30: 'chính' })), 'b2\r\n', 'm\r\n']);
});

it('B21, B22: mốc chưa kịp dời; mốc bị xóa', async () => {
  const s = await pair({ 'a': 'a\n', 'b': 'b\n' }), mark = s.mark(), ref = 'refs/deskpocket/' + path.basename(s.own);
  put(s.own, 'a', 'a2\n'); rm(s.own, 'b'); assert.equal((await s.bring()).n, 2);
  git(s.repo, 'update-ref', ref, mark); assert.equal(await s.left(), 2);
  const was = shot(s.repo); assert.equal((await s.bring()).n, 2); assert.deepEqual(shot(s.repo), was); assert.equal(await s.left(), 0);
  git(s.repo, 'update-ref', '-d', ref); assert.equal((await s.bring()).code, 'apart-mark'); assert.equal(await s.left(), -1);
});

it('B23: file cũ giữ quyền của nó', posix, async () => {
  const s = await pair({ 'a': 'a\n' }); fs.chmodSync(path.join(s.repo, 'a'), 0o600); put(s.own, 'a', 'b\n'); assert.equal((await s.bring()).n, 1); assert.equal(read(s.repo, 'a'), 'b\n');
  assert.equal(fs.statSync(path.join(s.repo, 'a')).mode & 0o777, 0o600); assert.equal(fs.statSync(path.join(s.repo, 'a')).nlink, 1);
});

it('bị thôi giữa chừng, hay daemon tắt: không đổi gì', async () => {
  const s = await pair(); put(s.own, 'a.txt', 'b\n');
  assert.equal((await s.bring(s.repo, AbortSignal.abort())).code, 'apart-off'); assert.equal(read(s.repo, 'a.txt'), 'a\n');
  const p = s.bring(); s.apart.stop(); assert.equal((await p).code, 'apart-fail'); assert.equal(read(s.repo, 'a.txt'), 'a\n'); clean(s);
});

it('nhiều file: 2.000 file mới', async t => {
  const s = await pair(); for (let i = 0; i < 2000; i++) put(s.own, `d${i % 40}/f${i}`, 'x' + i);
  const at = Date.now(); assert.equal((await s.bring()).n, 2000); t.diagnostic(`${Date.now() - at} ms`); assert.deepEqual(shot(s.repo), shot(s.own));
});
