import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import zlib from 'node:zlib';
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
  return { ...s, a, own: a.cwd, mark: () => git(s.repo, 'rev-parse', 'refs/deskpocket/' + path.basename(a.cwd)), left: async () => (await s.apart.left(a.cwd)).n, bring: (from = s.repo, signal) => s.apart.bring(a.cwd, from, signal) };
}
/** Từ chối đúng mã, đúng file, và không gì đổi: file, index, mốc, chỗ giữ file cũ. */
async function stays(s, code, files, from = s.repo) {
  const was = [shot(s.repo), git(s.repo, 'ls-files', '-s'), s.mark()];
  const r = await s.bring(from);
  assert.equal(r.code, code); if (files) assert.deepEqual(r.files.sort(), files);
  assert.deepEqual([shot(s.repo), git(s.repo, 'ls-files', '-s'), s.mark()], was, 'thư mục chính như cũ');
  clean(s);
}
/** Không sót gì, trừ chỗ giữ bản cũ của file chưa commit (`.cu-…`): ca nào có cất thì tự xét bằng `kept`. */
const clean = s => assert.deepEqual(fs.readdirSync(s.root).filter(n => !n.startsWith('.cu-')).sort(), ['.moc-' + path.basename(s.own), path.basename(s.own)], 'không sót gì ở ~/.deskpocket-wt');
const blind = fs.existsSync(path.join(path.dirname(put(tmp(), 'a')), 'A')); // ổ đĩa chứa repo tạm không phân biệt hoa thường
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
  if (!WIN) { fs.chmodSync(path.join(s.own, 'chay.sh'), 0o777 & ~process.umask()); fs.symlinkSync('/khong/co/dau', path.join(s.own, 'lien-ket')); }
  assert.equal(await s.left(), WIN ? 7 : 9);
  assert.deepEqual(await s.bring(), { n: WIN ? 7 : 9, nested: [], auto: [] });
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
  const r = await s.bring(); assert.deepEqual({ ...r, old: r.old.n }, { old: 1, n: 1, nested: [], auto: [] }); assert.deepEqual(kept(s), [[`c ${mode()} c\n`]], 'chỉ `c`, thứ duy nhất bị thay lần này');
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
  assert.equal((await s.apart.left(a.cwd)).n, 2);
  assert.equal((await s.apart.bring(a.cwd, path.join(s.repo, 'web'))).n, 2);
  assert.deepEqual([read(s.repo, 'web/a'), read(s.repo, 'b')], ['2', '3']);
});

it('B11: repo git lồng trong bản riêng: không đưa, nêu tên, chương trình của nó không chạy', async () => {
  const s = await pair(), nest = path.join(s.own, 'ngoài/kho'), x = trap(s.box, 'x');
  fs.mkdirSync(nest, { recursive: true }); git(nest, 'init', '-q'); put(nest, 'f', 'aa'); commit(nest);
  const evil = () => { put(nest, '.gitattributes', '* filter=x\n'); put(nest, 'f', 'bb'); for (const k of ['clean', 'process']) git(nest, 'config', 'filter.x.' + k, x.cmd); git(nest, 'config', 'core.fsmonitor', x.cmd); };
  evil(); put(s.own, 'a.txt', 'b\n');
  assert.equal(await s.left(), 1);
  assert.deepEqual(await s.bring(), { n: 1, nested: ['ngoài/kho/'], auto: [] });
  git(s.own, 'update-index', '--add', '--cacheinfo', `160000,${git(nest, 'rev-parse', 'HEAD')},ngoài/kho`); // nay là submodule trong index
  put(s.own, 'a.txt', 'c\n');
  const r = await s.bring(); assert.deepEqual({ ...r, old: r.old.n }, { old: 1, n: 1, nested: ['ngoài/kho/'], auto: [] }); assert.deepEqual(kept(s), [[`a.txt ${mode()} b\n`]]);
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

it('B14: file mới chỉ khác hoa thường với file của người dùng: vướng, không đè', { skip: !blind && 'ổ đĩa phân biệt hoa thường' }, async () => {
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
async function meddled(t, fn, at, meddle) {
  const root = tmp(), stage = tmp(), bag = path.join(tmp(), 'bag');
  for (const f of ['a', 'd/b']) { put(root, f, 'cũ ' + f); put(stage, f, 'mới ' + f); }
  put(stage, 'n/m', 'mới');
  const f = { oid: 'x', mode: '100644' }, look = looker(root, []), jobs = ['a', 'd/b', 'n/m'].map(p => ({ p, ...look({ p, base: f, theirs: f }), put: true, keep: true })), was = shot(root);
  const real = fs[fn]; let n = 0;
  const m = t.mock.method(fs, fn, (...a) => { if (++n === at) meddle(root, a); return real(...a); });
  let err = null; try { fs.mkdirSync(bag); await swap({ root, own: 'x', stage, jobs, bag, log: () => {} }); } catch (e) { err = e; }
  m.mock.restore();
  return { root, was, err, bag, cwd: process.cwd() };
}
it('B16: file đổi, bị chiếm chỗ, hay thư mục bị tráo thành symlink ngay lúc tráo', async t => {
  t.mock.method(console, 'error', () => {});
  const here = process.cwd();
  // người dùng lưu file đúng lúc đó: bản của họ thắng
  let r = await meddled(t, 'renameSync', 2, root => put(root, 'd/b', 'người dùng vừa lưu'));
  assert.ok(r.err instanceof NoSwap); assert.equal(r.err.file, 'd/b'); assert.equal(r.err.half, null);
  assert.deepEqual([read(r.root, 'a'), read(r.root, 'd/b'), has(r.root, 'n')], ['cũ a', 'người dùng vừa lưu', false]); assert.ok(shot(path.join(r.bag, 'old')).every(l => l.endsWith('/')), 'chỗ giữ chỉ còn thư mục rỗng'); assert.equal(r.cwd, here);
  // có file mới hiện ra ở chỗ sắp đặt: không đè nó
  r = await meddled(t, 'linkSync', 3, root => put(root, 'n/m', 'của ai đó'));
  assert.equal(r.err.file, 'n/m'); assert.deepEqual([read(r.root, 'a'), read(r.root, 'd/b'), read(r.root, 'n/m')], ['cũ a', 'cũ d/b', 'của ai đó']);
  // không đặt lại được file cũ: nói ra, và giữ nó
  r = await meddled(t, 'linkSync', 2, root => { rm(root, 'd'); put(root, 'd', 'chiếm chỗ'); });
  assert.equal(r.err.half, path.join(r.bag, 'old')); assert.equal(read(r.root, 'a'), 'cũ a'); assert.equal(read(r.bag, 'old/d/b'), 'cũ d/b');
  if (!WIN) {
    const out = tmp(); put(out, 'b', 'ngoài');
    r = await meddled(t, 'linkSync', 2, root => { fs.renameSync(path.join(root, 'd'), path.join(root, 'd2')); fs.symlinkSync(out, path.join(root, 'd')); }); // đã đứng trong `d` thật rồi mới bị tráo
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
  assert.equal((await s.apart.left(fake)).n, -1);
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
  const tag0 = path.join(s.root, '.moc-' + path.basename(s.own)); fs.writeFileSync(tag0, JSON.stringify({ repo: s.repo, mark })); assert.equal(await s.left(), 2);
  const was = shot(s.repo); assert.equal((await s.bring()).n, 2); assert.deepEqual(shot(s.repo), was); assert.equal(await s.left(), 0);
  git(s.repo, 'update-ref', '-d', ref); assert.equal(await s.left(), 0, 'mốc ở daemon, không ở ref');
  fs.writeFileSync(tag0, JSON.stringify({ repo: s.repo, mark: 'a'.repeat(40) })); assert.equal((await s.bring()).code, 'apart-mark'); assert.equal(await s.left(), -1);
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

it('nhiều file: 2.000 file mới, rồi sửa cả 2.000', async t => {
  const n = WIN ? 300 : 2000; // Windows: mỗi thao tác file lâu gấp nhiều lần
  const s = await pair(); for (let i = 0; i < n; i++) put(s.own, `d${i % 40}/f${i}`, 'x' + i);
  const go = async () => { let gap = 0, last = performance.now(); const tick = setInterval(() => { const x = performance.now(); gap = Math.max(gap, x - last); last = x; }, 1), at = Date.now(); assert.equal((await s.bring()).n, n); clearInterval(tick); t.diagnostic(`${Date.now() - at} ms, daemon đứng lâu nhất ${Math.round(gap)} ms`); assert.deepEqual(shot(s.repo), shot(s.own)); };
  await go(); for (let i = 0; i < n; i++) put(s.own, `d${i % 40}/f${i}`, 'y' + i); await go();
});

it('B24: thư mục ở thư mục chính viết khác tên git ghi (hoa thường, dấu kiểu NFD): thêm, sửa, xóa đều vào đúng chỗ đó', { skip: !blind && 'ổ đĩa phân biệt hoa thường' }, async () => {
  const s = await pair({ 'src/a.txt': 'a\n', 'src/b.txt': 'b\n', 'src/sau/c.txt': 'c\n' });
  fs.renameSync(path.join(s.repo, 'src'), path.join(s.repo, 'x')); fs.renameSync(path.join(s.repo, 'x'), path.join(s.repo, 'Src'));
  put(s.own, 'src/moi/m.txt', 'm\n'); put(s.own, 'src/n.txt', 'n\n'); put(s.own, 'src/a.txt', 'a2\n'); rm(s.own, 'src/b.txt'); rm(s.own, 'src/sau');
  assert.equal((await s.bring()).n, 5);
  assert.deepEqual(shot(s.repo), ['Src/', 'Src/a.txt 644 a2\n', 'Src/moi/', 'Src/moi/m.txt 644 m\n', 'Src/n.txt 644 n\n'].map(l => WIN ? l.replace('644', '666') : l)); clean(s);
  if (WIN) return; // NTFS coi hai kiểu dấu là hai tên
  const [nfd, nfc] = ['NFD', 'NFC'].map(f => 'Thư mục/Ảnh'.normalize(f)), v = await pair({ [nfd + '/a.txt']: 'a\n' });
  put(v.own, nfc + '/moi.txt', 'm\n'); put(v.own, nfc + '/a.txt', 'a2\n');
  assert.equal((await v.bring()).n, 2); assert.deepEqual(fs.readdirSync(path.join(v.repo, nfc)).sort(), ['a.txt', 'moi.txt']); assert.deepEqual(fs.readdirSync(v.repo).filter(n => n !== '.git'), ['Thư mục'.normalize('NFD')]);
});

it('B25: thư mục thành file mà ở thư mục chính còn thư mục con rỗng', async () => {
  const s = await pair({ 'd/a': 'a\n' }); rm(s.own, 'd'); put(s.own, 'd', 'file\n'); fs.mkdirSync(path.join(s.repo, 'd/rong/sau'), { recursive: true });
  assert.equal((await s.bring()).n, 2); assert.equal(read(s.repo, 'd'), 'file\n'); clean(s);
});

/** Chạy `code` ở một tiến trình khác, và giết nó ngay trước bước ghi thứ `at` của lần tráo. true: nó bị giết. */
function killed(code, at, args) {
  const pre = `import fs from 'node:fs'; import path from 'node:path'; import { swap, looker } from ${JSON.stringify(new URL('../bring.js', import.meta.url).href)}; import { createApart } from ${JSON.stringify(new URL('../apart.js', import.meta.url).href)};
    const [,...a] = process.argv, die = () => { fs.writeSync(1, 'chết'); process.kill(process.pid, 'SIGKILL'); }; let n = 0; const arm = () => { for (const k of ['renameSync', 'linkSync', 'mkdirSync', 'rmdirSync', 'unlinkSync', 'symlinkSync', 'writeFileSync']) { const real = fs[k]; fs[k] = (...x) => { if (++n === ${at}) die(); return real(...x); }; } };\n`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', pre + code, ...args], { encoding: 'utf8' });
  const cut = r.stdout.endsWith('chết'); // Windows không cho biết tín hiệu
  assert.ok(cut || r.status === 0, r.stderr); return { cut, pid: r.pid };
}
it('B26: daemon bị giết ở bất cứ bước nào của lần tráo: mở lại thì thư mục chính như trước, hoặc đã đủ', async () => {
  const s = await pair(), root = tmp(), stage = tmp(), f = { oid: 'x', mode: '100644' };
  for (const [n, t] of [['a', 'cũ a'], ['bo/sau/x', 'cũ x'], ['d/y', 'cũ y']]) put(root, n, t); fs.mkdirSync(path.join(root, 'd/rong'));
  for (const [n, t] of [['a', 'mới a'], ['d', 'mới d'], ['moi/sau/m', 'mới m']]) put(stage, n, t);
  const files = [['a', f, f], ['bo/sau/x', f, null], ['d', null, f], ['d/y', f, null], ['moi/sau/m', null, f]].map(([p, base, theirs]) => ({ p, base, theirs })), was = shot(root);
  const code = `const [root, stage, deep, files] = a, bag = path.join(deep, '.giu-' + process.pid + '-aa-x'), look = looker(root, JSON.parse(files)); fs.mkdirSync(bag);
    const jobs = JSON.parse(files).map(x => ({ p: x.p, ...look(x), put: !!x.theirs, keep: true })); arm();
    await swap({ root, own: 'x', stage, jobs, bag, log: n => fs.writeFileSync(path.join(bag, 'so.json'), JSON.stringify(n)) });`;
  let at = 1;
  for (; ; at++) {
    const { cut, pid } = killed(code, at, [root, stage, s.root, JSON.stringify(files)]);
    if (!cut) break;
    s.apart.mend(); assert.deepEqual(shot(root), was, `giết trước bước ${at}`); clean(s); assert.ok(pid);
  }
  assert.ok(at > 12, 'đã thử ' + at); assert.deepEqual(shot(root).map(l => l.split(' ')[0]), ['a', 'd', 'moi/', 'moi/sau/', 'moi/sau/m']);
  const bag = path.join(s.root, fs.readdirSync(s.root).find(n => n.startsWith('.giu-'))); fs.writeFileSync(path.join(bag, 'xong'), ''); // chết sau khi xong, chưa kịp dọn
  const now = shot(root); s.apart.mend(); assert.deepEqual(shot(root), now); clean(s);
});

/** Đưa về ở tiến trình khác, và giết nó trước khi đặt file thứ `n` (từ 0). */
const cut = (s, n) => { const code = `const [home, own, repo] = a, real = fs.linkSync, w = fs.writeFileSync; let k = 0; fs.linkSync = (...x) => { if (k++ === ${n}) die(); return real(...x); }; fs.writeFileSync = (p, ...x) => { if (String(p).endsWith('xong') && ${n} < 0) die(); return w(p, ...x); };
  await createApart({ home${BOX ? '' : ", box: ''"} }).bring(own, repo);`; assert.ok(killed(code, 0, [s.home, s.own, s.repo]).cut); return path.join(s.root, fs.readdirSync(s.root).find(f => f.startsWith('.giu-'))); };
it('B27: bị giết giữa lúc đưa về thật: phần dở của người dùng còn nguyên, bấm lại thì về đủ; chỗ đã có file khác thì nói bản cũ ở đâu, không đè', async t => {
  t.mock.method(console, 'error', () => {});
  const s = await pair({ a: 'a', b: 'b', c: 'c' }); put(s.repo, 'a', 'dở của người dùng'); for (const x of ['b', 'c', 'd']) put(s.own, x, x + '2');
  const was = shot(s.repo), run = () => { cut(s, 1); assert.notDeepEqual(shot(s.repo), was); };
  run(); s.apart.mend(); assert.deepEqual(shot(s.repo), was); clean(s); assert.equal((await s.apart.left(s.own)).back, true);
  run(); put(s.repo, 'c', 'ai đó vừa tạo'); s.apart.mend();
  const { half } = await s.apart.left(s.own); assert.equal(read(half, 'c'), 'c'); assert.deepEqual([fs.readdirSync(s.repo).sort(), ...['a', 'b', 'c'].map(x => read(s.repo, x))], [['.git', 'a', 'b', 'c'], 'dở của người dùng', 'b', 'ai đó vừa tạo']);
  assert.deepEqual(await s.bring(), { code: 'apart-half', files: [half] });
  fs.rmSync(half, { recursive: true }); put(s.repo, 'c', 'c');
  assert.equal((await s.bring()).n, 3); assert.deepEqual(['a', 'b', 'c', 'd'].map(x => read(s.repo, x)), ['dở của người dùng', 'b2', 'c2', 'd2']); clean(s); assert.equal((await s.apart.left(s.own)).back, undefined);
});

it('B28: agent dời ref mốc sang một cây có `.env`: không xóa `.env` của người dùng; file bị git bỏ qua thì không thay, không xóa', async () => {
  const s = await pair({ 'a.txt': 'a\n', '.gitignore': '.env\n*.log\n' }); put(s.repo, '.env', 'KHOA=1\n'); put(s.own, 'a.txt', 'b\n');
  put(s.own, '.env', 'KHOA=1\n'); git(s.own, 'add', '-f', '.env'); const tree = git(s.own, 'write-tree'); git(s.own, 'rm', '-q', '-f', '--cached', '.env'); rm(s.own, '.env');
  git(s.own, 'update-ref', 'refs/deskpocket/' + path.basename(s.own), tree);
  assert.equal((await s.bring()).n, 1); assert.deepEqual([read(s.repo, '.env'), read(s.repo, 'a.txt')], ['KHOA=1\n', 'b\n']);
  put(s.own, 'x.log', '1'); git(s.own, 'add', '-f', 'x.log'); assert.equal((await s.bring()).n, 1); assert.equal(read(s.repo, 'x.log'), '1');
  put(s.own, 'x.log', '2'); await stays(s, 'apart-ignored', ['x.log']); git(s.own, 'rm', '-q', '-f', 'x.log'); await stays(s, 'apart-ignored', ['x.log']);
  git(s.repo, 'add', '-f', 'x.log'); assert.equal((await s.bring()).n, 1); assert.ok(!has(s.repo, 'x.log'), 'git ở thư mục chính theo dõi rồi thì được');
});

it('B29: thay đổi trong submodule: nêu tên, cả khi không còn gì khác để đưa', async () => {
  const sub = set(), s = await pair(undefined, { before: s => git(s.repo, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', sub.repo, 'phu') }), phu = path.join(s.own, 'phu');
  for (const [name, edit, nested] of [['chưa lấy về', () => {}, []], ['chưa lấy về mà có file', () => put(phu, 'moi', 'm'), ['phu/']],
    ['đã lấy về', () => { rm(phu, 'moi'); git(s.own, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'update', '--init'); }, []], ['file mới', () => put(phu, 'moi', 'm'), ['phu/']],
    ['sửa dở', () => { rm(phu, 'moi'); put(phu, 'a.txt', 'sửa'); }, ['phu/']], ['commit mới', () => commit(phu), ['phu/']]]) {
    edit(); assert.deepEqual(await s.apart.left(s.own), { n: 0, nested, auto: [], half: null }, name);
  }
  assert.deepEqual(await s.bring(), { code: 'apart-none', files: ['phu/'] });
});

it('B30: `.gitattributes` là bản sau khi đưa về, kể cả khi thư mục chính đã có một bản khác', async () => {
  const s = await pair({ '.gitattributes': '*.png binary\n', 'phu/.gitattributes': '*.txt text eol=crlf\n', 'phu/x.txt': 'x\n' });
  put(s.own, '.gitattributes', '*.png binary\n*.bat text eol=crlf\n'); put(s.own, 'x.bat', 'a\r\nb\r\n'); put(s.own, 'phu/x.txt', 'x\r\ny\r\n');
  assert.equal((await s.bring()).n, 3); assert.deepEqual([read(s.repo, 'x.bat'), read(s.repo, 'phu/x.txt')], ['a\r\nb\r\n', 'x\r\ny\r\n']);
});

it('B31: `.git` là symlink, hay tách ra chỗ khác: đưa về được đúng repo đó, không nhận repo khác chỉ tới cùng kho', async () => {
  for (const how of WIN ? ['tách'] : ['symlink', 'tách']) {
    const s = set(), kho = path.join(s.box, 'kho');
    if (how === 'tách') git(s.repo, 'init', '-q', '--separate-git-dir', kho); else { fs.renameSync(path.join(s.repo, '.git'), kho); fs.symlinkSync(kho, path.join(s.repo, '.git')); }
    const a = await s.apart.create(s.repo, 'v'); assert.ok(a.cwd, how + JSON.stringify(a)); put(a.cwd, 'a.txt', '2');
    const fake = tmp(); put(fake, '.git', `gitdir: ${kho}\n`); assert.equal((await s.apart.bring(a.cwd, fake)).code, 'apart-other');
    assert.equal((await s.apart.bring(a.cwd, s.repo)).n, 1); assert.equal(read(s.repo, 'a.txt'), '2');
  }
});

it('B32: file cấu hình mà công cụ tự chạy lệnh trong đó: vẫn đưa, và nêu tên', async () => {
  const s = await pair(), auto = ['.claude/settings.json', '.envrc', '.gitignore', '.mcp.json', 'goi/.vscode/tasks.json']; for (const f of [...auto, 'tasks.json', '.vscode/ghi-chu.md']) put(s.own, f, f === '.gitignore' ? '# x' : '{}');
  assert.deepEqual((await s.apart.left(s.own)).auto.sort(), auto); assert.deepEqual((await s.bring()).auto.sort(), auto); assert.ok(has(s.repo, '.mcp.json'));
  rm(s.own, '.mcp.json'); assert.deepEqual((await s.bring()).auto, [], 'xóa thì không có gì để chạy');
  rm(s.own, '.gitignore'); for (let i = 0; i < 6; i++) put(s.own, '.claude/hooks/a' + i, 'x'); put(s.own, '.mcp.json', '{"a":1}'); put(s.own, 'cfg/tasks.json', '{}');
  const more = [...Array(6).keys()].map(i => '.claude/hooks/a' + i); if (!WIN) { fs.symlinkSync('cfg', path.join(s.own, '.vscode2')); rm(s.own, '.vscode'); fs.renameSync(path.join(s.own, '.vscode2'), path.join(s.own, '.vscode')); }
  assert.deepEqual((await s.bring()).auto, ['.gitignore', '.mcp.json', ...(WIN ? [] : ['.vscode']), ...more], 'thứ đáng xem nhất đứng trước, cả `.vscode` là symlink');
});

it('B34 (N2): file chưa commit của người dùng, mà bản riêng cũng có: bản riêng xóa hay sửa nó thì vướng; commit rồi thì được', async () => {
  const s = await pair(), one = async (edit, f = 'notes.md') => { edit(); await stays(s, 'apart-clash', [f]); };
  put(s.repo, 'notes.md', 'ghi chú\n'); put(s.own, 'notes.md', 'ghi chú\n'); put(s.own, 'a.txt', 'b\n'); assert.equal((await s.bring()).n, 2);
  await one(() => rm(s.own, 'notes.md')); await one(() => put(s.own, 'notes.md', 'Claude\n')); assert.equal(read(s.repo, 'notes.md'), 'ghi chú\n');
  git(s.repo, 'add', 'notes.md'); await one(() => rm(s.own, 'notes.md')); // mới ở index thì chưa nằm ở lịch sử nào
  commit(s.repo); assert.equal((await s.bring()).n, 1); assert.ok(!has(s.repo, 'notes.md'));
  // file git có theo dõi, người dùng đang sửa dở, Claude chép cả phần đó sang rồi làm tiếp
  const t = await pair({ 'a.txt': lines() }); put(t.repo, 'a.txt', lines({ 2: 'của người dùng' }));
  put(t.own, 'a.txt', lines({ 2: 'của người dùng' })); assert.equal((await t.bring()).n, 1); put(t.own, 'a.txt', lines()); await stays(t, 'apart-clash', ['a.txt']);
  put(t.own, 'a.txt', lines({ 2: 'của người dùng', 30: 'Claude' })); await stays(t, 'apart-clash', ['a.txt']); commit(t.repo); assert.equal((await t.bring()).n, 1); assert.equal(read(t.repo, 'a.txt'), lines({ 2: 'của người dùng', 30: 'Claude' }));
  // bản riêng gộp sẵn phần của người dùng trong một lần: lần sau bỏ phần đó đi cũng vướng
  const u = await pair({ 'a.txt': lines() }); put(u.repo, 'a.txt', lines({ 2: 'của người dùng' })); put(u.own, 'a.txt', lines({ 2: 'của người dùng', 30: 'Claude' }));
  assert.equal((await u.bring()).n, 1); put(u.own, 'a.txt', lines({ 30: 'Claude' })); await stays(u, 'apart-clash', ['a.txt']);
});

it('B35 (N2): `.env` của người dùng: agent thêm nó vào index của thư mục chính, hay bỏ dòng `.env` trong `.gitignore`, cũng không xóa được', async () => {
  for (const how of ['index', '.gitignore', 'exclude']) {
    const s = await pair({ 'a.txt': 'a\n', '.gitignore': '.env\n' }); put(s.repo, '.env', 'K=1\n'); put(s.own, '.env', 'K=1\n'); put(s.own, 'a.txt', 'b\n'); git(s.own, 'add', '-f', '.env');
    if (how === '.gitignore') put(s.own, '.gitignore', '# x\n');
    const r = await s.bring(); assert.equal(r.code, undefined); if (how === '.gitignore') assert.deepEqual(r.auto, ['.gitignore']);
    rm(s.own, '.env'); if (how === 'index') git(s.repo, 'add', '-f', '.env'); if (how === 'exclude') fs.appendFileSync(path.join(s.repo, '.git/info/exclude'), '\n!.env\n');
    await stays(s, 'apart-clash', ['.env']); assert.equal(read(s.repo, '.env'), 'K=1\n');
  }
});

it('B36: thứ chính DeskPocket đặt vào thì sửa tiếp, xóa được dù chưa commit; bị người dùng sửa thì vướng. Bản riêng lấy commit mới của thư mục chính về thì không vướng oan', async () => {
  const s = await pair({ 'a.txt': lines() }); put(s.own, 'moi.txt', '1\n'); put(s.own, 'a.txt', lines({ 3: 'x' })); assert.equal((await s.bring()).n, 2);
  put(s.own, 'moi.txt', '2\n'); assert.equal((await s.bring()).n, 1); assert.equal(read(s.repo, 'moi.txt'), '2\n');
  put(s.repo, 'moi.txt', 'người dùng\n'); rm(s.own, 'moi.txt'); await stays(s, 'apart-clash', ['moi.txt']); put(s.repo, 'moi.txt', '2\n'); assert.equal((await s.bring()).n, 1); assert.ok(!has(s.repo, 'moi.txt'));
  put(s.repo, 'chung.txt', 'c\n'); commit(s.repo); commit(s.own); git(s.own, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'merge', '-q', 'main', '-m', 'x'); assert.equal((await s.bring()).n, 1);
  put(s.own, 'chung.txt', 'c2\n'); assert.equal((await s.bring()).n, 1); assert.equal(read(s.repo, 'chung.txt'), 'c2\n');
  // bản riêng có từ trước khi daemon ghi mốc: chưa biết gì về phần chưa commit thì chỉ đụng thứ đã nằm trong commit
  const o = await pair({ 'a.txt': 'a\n' }); fs.rmSync(path.join(o.root, '.moc-' + path.basename(o.own))); put(o.own, 'a.txt', 'b\n'); assert.equal((await o.bring()).n, 1); put(o.own, 'a.txt', 'c\n'); assert.equal((await o.bring()).n, 1);
});

it('B40 (N2): bản riêng cũ chưa có file mốc, ref mốc đã bị dời sang cây có file chưa commit của người dùng: lần đầu hay lần sau cũng không xóa được', async () => {
  const s = await pair({ 'a.txt': 'a\n' }); fs.rmSync(path.join(s.root, '.moc-' + path.basename(s.own)));
  put(s.repo, '.env', 'K=1\n'); put(s.own, '.env', 'K=1\n'); git(s.own, 'add', '-f', '.env'); const ref = git(s.own, 'for-each-ref', '--format=%(refname)', 'refs/deskpocket').trim();
  git(s.own, 'update-ref', ref, git(s.own, 'write-tree').trim()); put(s.own, 'a.txt', 'b\n'); assert.equal((await s.bring()).n, 1);
  rm(s.own, '.env'); await stays(s, 'apart-clash', ['.env']); assert.equal(read(s.repo, '.env'), 'K=1\n');
});

it('B37 (N5): daemon chết khi mọi file đã đặt đủ: mở lại thì coi là xong, không kéo lùi phần người dùng đã commit', async () => {
  for (const at of ['xong', 'mốc']) {
    const s = await pair({ a: 'a', b: 'b' }); put(s.own, 'a', 'a2'); rm(s.own, 'b'); put(s.own, 'c', 'c'); cut(s, -1);
    if (at === 'mốc') fs.writeFileSync(path.join(s.root, fs.readdirSync(s.root).find(f => f.startsWith('.giu-')), 'xong'), '');
    commit(s.repo); const now = shot(s.repo); s.apart.mend(); assert.deepEqual(shot(s.repo), now); assert.deepEqual(shot(s.repo), shot(s.own)); clean(s);
    assert.deepEqual(await s.apart.left(s.own), { n: 0, nested: [], auto: [], half: null, done: 3 });
    put(s.own, 'c', 'c2'); assert.equal((await s.bring()).n, 1); assert.equal((await s.apart.left(s.own)).done, undefined);
  }
});

it('B38 (N3, N4): số tiến trình bị dùng lại, daemon khác đang làm, sổ hỏng: không nói là chưa file nào bị thay, không đưa thêm gì vào', async t => {
  t.mock.method(console, 'error', () => {});
  const s = await pair({ a: 'a', b: 'b' }), other = createApart({ home: s.home, box: BOX }); for (const f of ['a', 'b', 'c']) put(s.own, f, f + '2');
  const two = await s.apart.create(s.repo, 'hai'); put(two.cwd, 'z', 'z'); const was = shot(s.repo); let dir = cut(s, 1); const half = shot(s.repo); assert.notDeepEqual(half, was);
  const as = pid => { const to = dir.replace(/giu-\d+/, 'giu-' + pid), f = path.join(dir, 'so.json'); fs.writeFileSync(f, read(dir, 'so.json').replaceAll(JSON.stringify(dir).slice(1, -1), JSON.stringify(to).slice(1, -1))); fs.renameSync(dir, to); dir = to; };
  as(process.ppid); // tiến trình có thật, khởi động trước khi có sổ: có thể là daemon khác đang làm
  for (const own of [s.own, two.cwd]) assert.deepEqual(await other.bring(own, s.repo), { code: 'apart-wait', files: [] }); assert.deepEqual(shot(s.repo), half);
  const kid = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']); as(kid.pid); // tiến trình khởi động sau: số đó đã là của chương trình khác
  try { const at = new Date(Date.now() - 60_000); fs.utimesSync(dir, at, at); other.mend(); assert.deepEqual(shot(s.repo), was); assert.equal((await other.left(s.own)).back, true); } finally { kid.kill(); }
  for (const bad of ['{', '{}', null]) {
    dir = cut(s, 1); const f = path.join(dir, 'so.json'), good = fs.readFileSync(f), old = path.join(dir, 'old'); fs.writeFileSync(f, bad ?? JSON.stringify({ ...JSON.parse(good), root: s.box }));
    other.mend(); for (const own of [s.own, two.cwd]) { assert.equal((await other.left(own)).half, old); assert.deepEqual(await other.bring(own, s.repo), { code: 'apart-half', files: [old] }); }
    fs.writeFileSync(f, good); other.mend(); assert.deepEqual(shot(s.repo), was);
  }
});

/** Mọi file đang giữ của bản riêng ở `s`, theo từng lần. */
const kept = s => { const at = path.join(s.root, '.cu-' + path.basename(s.own)); return fs.existsSync(at) ? fs.readdirSync(at).sort().map(n => shot(path.join(at, n)).filter(l => !l.endsWith('/'))) : []; };
const mode = (n, x) => WIN ? '666' : x ? '700' : '600';
it('B41 (P1): dòng chưa commit của người dùng mà bản riêng cũng có, trong một file hai bên cùng sửa: bản riêng bỏ hay viết lại dòng đó thì vướng', async () => {
  for (const next of [{ 27: 'C' }, { 2: 'viết lại', 27: 'C' }]) {
    const s = await pair({ 'a.txt': lines() }), now = lines({ 2: 'X', 15: 'Y', 27: 'C' }); put(s.repo, 'a.txt', lines({ 2: 'X', 15: 'Y' })); put(s.own, 'a.txt', lines({ 2: 'X', 27: 'C' }));
    assert.equal((await s.bring()).n, 1); assert.equal(read(s.repo, 'a.txt'), now);
    put(s.own, 'a.txt', lines(next)); await stays(s, 'apart-clash', ['a.txt']);
    put(s.own, 'a.txt', lines({ 2: 'X', 27: 'C', 35: 'D' })); assert.equal((await s.bring()).n, 1); assert.equal(read(s.repo, 'a.txt'), lines({ 2: 'X', 15: 'Y', 27: 'C', 35: 'D' }), 'sửa chỗ khác thì không vướng');
    put(s.own, 'a.txt', lines(next)); await stays(s, 'apart-clash', ['a.txt']); // và vẫn còn nhớ
    commit(s.repo); put(s.repo, 'a.txt', lines({ 2: 'X', 15: 'Y', 20: 'dở', 27: 'C', 35: 'D' })); assert.equal((await s.bring()).n, 1, 'dòng đó đã commit (P4)');
    assert.equal(read(s.repo, 'a.txt'), lines({ ...next, 15: 'Y', 20: 'dở' }));
  }
  // hai bên cùng xóa một dòng: bản riêng thêm nó lại thì cũng là đụng tới phần của người dùng
  const cut = (o, n) => lines(o).split('\n').filter(l => l !== 'dòng ' + n).join('\n'), d = await pair({ 'a.txt': lines() }); put(d.repo, 'a.txt', cut({ 15: 'Y' }, 2)); put(d.own, 'a.txt', cut({ 27: 'C' }, 2));
  assert.equal((await d.bring()).n, 1); put(d.own, 'a.txt', lines({ 27: 'C' })); await stays(d, 'apart-clash', ['a.txt']);
  // phần dở ở chỗ khác hẳn: đưa mấy lần cũng được
  const t = await pair({ 'a.txt': lines().slice(0, -1) }); put(t.repo, 'a.txt', lines({ 2: 'U' }).slice(0, -1)); for (const i of [20, 21, 30, 39]) { put(t.own, 'a.txt', lines({ [i]: 'C' }).slice(0, -1)); assert.equal((await t.bring()).n, 1); assert.equal(read(t.repo, 'a.txt'), lines({ 2: 'U', [i]: 'C' }).slice(0, -1)); }
});

it('B42 (P4): file vào danh sách rồi được commit, người dùng sửa dở chỗ khác: bản riêng sửa chỗ không trùng thì được', async () => {
  const s = await pair(); put(s.repo, 'notes.md', lines()); put(s.own, 'notes.md', lines()); put(s.own, 'a.txt', 'b\n'); assert.equal((await s.bring()).n, 2);
  commit(s.repo); put(s.repo, 'notes.md', lines({ 2: 'U' })); put(s.own, 'notes.md', lines({ 27: 'C' })); assert.equal((await s.bring()).n, 1); assert.equal(read(s.repo, 'notes.md'), lines({ 2: 'U', 27: 'C' }));
  put(s.own, 'notes.md', lines({ 2: 'C' })); await stays(s, 'apart-clash', ['notes.md']); rm(s.own, 'notes.md'); await stays(s, 'apart-clash', ['notes.md']);
});

it('B43 (P1): mỗi lần thay hay xóa file có phần chưa commit thì bản cũ được giữ ngoài repo, đủ byte, chỉ mình đọc được', async () => {
  const s = await pair({ 'a.txt': lines(), 'd/b': 'b\n', c: 'c\n', g: 'g\n' }), dirty = lines({ 2: 'U' });
  put(s.repo, 'a.txt', dirty); put(s.own, 'a.txt', lines({ 30: 'C' })); put(s.own, 'c', 'c2\n'); put(s.own, 'd/moi', '1\n');
  const r = await s.bring(); assert.equal(r.n, 3); assert.equal(r.old.n, 1); assert.equal(path.dirname(r.old.at), path.join(s.root, '.cu-' + path.basename(s.own))); assert.equal(read(r.old.at, 'a.txt'), dirty);
  assert.deepEqual(kept(s), [[`a.txt ${mode()} ${Buffer.from(dirty).toString('latin1')}`]], '`c` đã commit thì không giữ'); if (!WIN) for (const d of [r.old.at, path.dirname(r.old.at)]) assert.equal(fs.statSync(d).mode & 0o777, 0o700);
  // lần hai: thứ DeskPocket đặt lần trước mà chưa commit cũng được giữ, kể cả khi bị xóa
  if (!WIN) fs.chmodSync(path.join(s.repo, 'd/moi'), 0o755); rm(s.own, 'd/moi'); const two = await s.bring(); if (WIN) assert.equal(two.old.n, 1); else assert.equal(two.code ?? two.old.n, 'apart-clash');
  if (!WIN) { fs.chmodSync(path.join(s.repo, 'd/moi'), 0o644); assert.equal((await s.bring()).old.n, 1); } assert.deepEqual(kept(s).flat().filter(l => l.startsWith('d/')), [`d/moi ${mode()} 1\n`]);
  commit(s.repo); put(s.own, 'c', 'c3\n'); const all = await s.bring(); assert.equal(all.old.n, 1, 'đã commit hết, nhưng là commit mới: B61'); assert.equal(read(all.old.at, 'c'), 'c2\n');
  // nội dung còn ở commit cũ, nhưng nhánh đang đứng không có file đó
  for (const how of ['nhánh khác', 'reset']) {
    const t = await pair({ 'a.txt': 'a\n' }, { before: t => { commit(t.repo); put(t.repo, 'f', 'F\n'); } });
    if (how === 'reset') git(t.repo, 'reset', '-q', 'HEAD~1'); else { git(t.repo, 'checkout', '-qb', 'k'); git(t.repo, 'rm', '-q', '--cached', 'f'); git(t.repo, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'x'); }
    rm(t.own, 'f'); const r = await t.bring(); assert.equal(r.n, 1, how); assert.ok(!has(t.repo, 'f')); assert.equal(read(r.old.at, 'f'), 'F\n');
  }
  // danh sách trong file mốc bị sửa tay: lớp trên hụt, bản cũ vẫn còn
  const f = await pair(), tag = path.join(f.root, '.moc-' + path.basename(f.own)); put(f.repo, 'n', 'U\n'); put(f.own, 'n', 'U\n'); put(f.own, 'a.txt', 'b\n'); await f.bring();
  fs.writeFileSync(tag, JSON.stringify({ ...JSON.parse(fs.readFileSync(tag)), risky: [] })); rm(f.own, 'n'); const g = await f.bring(); assert.equal(read(g.old.at, 'n'), 'U\n');
});

it('B44 (P1): hết chỗ giữ thì không đưa; không cất được thì bản cũ ở nguyên chỗ và được nêu ra', async t => {
  t.mock.method(console, 'error', () => {});
  for (const shelves of [{ times: 1, size: 1e9 }, { times: 9, size: 3 }]) {
    const s = await pair({ 'a.txt': 'a\n' }, { opts: { shelves } }), at = path.join(s.root, '.cu-' + path.basename(s.own)); put(s.own, 'n', '1\n'); assert.equal((await s.bring()).n, 1);
    put(s.own, 'n', '2\n'); assert.equal((await s.bring()).old.n, 1); put(s.own, 'n', '3\n'); await stays(s, 'apart-full', [at]);
    commit(s.repo); await stays(s, 'apart-full', [at]); rm(s.root, path.basename(at)); assert.equal((await s.bring()).old.n, 1, 'commit không bớt được chỗ giữ, xóa bớt thì được');
  }
  const s = await pair(), at = path.join(s.root, '.cu-' + path.basename(s.own)); put(s.own, 'n', '1\n'); await s.bring(); put(s.own, 'n', '2\n'); fs.writeFileSync(at, 'chiếm chỗ');
  assert.equal((await s.bring()).code, 'apart-fail'); rm(s.root, path.basename(at)); assert.equal(read(s.repo, 'n'), '1\n');
  const real = fs.renameSync, m = t.mock.method(fs, 'renameSync', (a, b) => { if (String(b).includes('.cu-')) throw Object.assign(new Error('đĩa đầy'), { code: 'ENOSPC' }); return real(a, b); });
  const r = await s.bring(); assert.equal(r.n, 1); assert.equal(read(s.repo, 'n'), '2\n'); assert.equal(read(r.old.at, 'n'), '1\n'); assert.equal((await s.apart.left(s.own)).half, r.old.at);
  m.mock.restore(); const l = await s.apart.left(s.own); assert.equal(l.half, null); assert.equal(read(l.old.at, 'n'), '1\n'); clean(s); // lần sau cất nốt
});

it('B45 (P1): daemon chết trước hay giữa lúc cất: mở lại thì cất nốt và nói ra', async () => {
  for (const at of [0, 1, 2]) {
    const s = await pair({ a: 'a', b: 'b', c: 'c' }); for (const x of ['a', 'b']) { put(s.repo, x, x + ' dở'); put(s.own, x, x + ' dở'); } put(s.own, 'c', 'c1'); await s.bring(); commit(s.own);
    put(s.own, 'c', 'c2'); put(s.own, 'n', '1'); await s.bring(); const had = kept(s).length; put(s.own, 'c', 'c3'); put(s.own, 'n', '2');
    assert.ok(killed(`const [home, own, repo] = a, real = fs.renameSync; let k = 0; fs.renameSync = (x, y) => { if (String(y).includes('.cu-') && k++ === ${at}) die(); return real(x, y); }; await createApart({ home${BOX ? '' : ", box: ''"} }).bring(own, repo);`, 0, [s.home, s.own, s.repo]).cut || at === 2);
    put(s.repo, 'c', 'người dùng sửa ngay sau đó'); if (at < 2) s.apart.mend();
    assert.deepEqual([read(s.repo, 'n'), read(s.repo, 'c'), read(s.repo, 'a')], ['2', 'người dùng sửa ngay sau đó', 'a dở']); clean(s); assert.equal(kept(s).length, had + 1); assert.deepEqual(kept(s).at(-1), [`c ${mode()} c2`, `n ${mode()} 1`]);
    if (at < 2) { const l = await s.apart.left(s.own); assert.deepEqual([l.done, l.old.n, read(l.old.at, 'n')], [2, 2, '1']); }
  }
});

it('B46 (P2, P3): chết khi đã đủ mà có file thành thư mục, hay đổi tên chỉ khác hoa thường: không kéo lùi. Chỉ đổi quyền chạy mà chưa làm gì: không báo là xong', async () => {
  for (const edit of [s => { rm(s.own, 'd'); put(s.own, 'd/x', 'x'); }, s => git(s.own, 'mv', 'Doc.md', 'doc.md')]) {
    const s = await pair({ d: 'f', 'Doc.md': 'D' }); edit(s); cut(s, -1); commit(s.repo); const now = shot(s.repo); s.apart.mend(); assert.deepEqual(shot(s.repo), now); assert.equal((await s.apart.left(s.own)).done, 2); clean(s);
  }
  if (WIN) return;
  const s = await pair({ a: 'a' }); fs.chmodSync(path.join(s.own, 'a'), 0o755); assert.ok(killed(`const [home, own, repo] = a, real = fs.renameSync; fs.renameSync = (x, y) => { if (String(y).includes('.giu-')) die(); return real(x, y); }; await createApart({ home${BOX ? '' : ", box: ''"} }).bring(own, repo);`, 0, [s.home, s.own, s.repo]).cut);
  s.apart.mend(); const l = await s.apart.left(s.own); assert.deepEqual([l.n, l.back, l.done], [1, true, undefined]); assert.equal((await s.bring()).n, 1); assert.ok(fs.statSync(path.join(s.repo, 'a')).mode & 0o100);
});

const crlf = s => s.replaceAll('\n', '\r\n');
/** Bộ lọc mức máy, kiểu nbstripout: bỏ mọi dòng OUT lúc commit. Sandbox của macOS chặn bộ lọc nên ở đó chạy như trên Linux. */
const strip = () => { const home = tmp(); put(home, '.gitconfig', '[filter "strip"]\n\tclean = sed /^OUT/d\n\tsmudge = cat\n'); return { box: '', env: { ...process.env, HOME: home, USERPROFILE: home, GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig') } }; };
it('B47: phần mà git không thấy (kiểu xuống dòng, chữ bị bộ lọc lược): không mất lặng lẽ, bản cũ được cất hay lần đưa bị từ chối', async () => {
  const OUT = lines() + 'OUT chạy 3 giờ\n', open = (attr, o) => pair({ 'a.txt': lines(), '.gitattributes': attr }, o), saved = async (s, was) => { const r = await s.bring(); assert.equal(r.old?.n, 1, JSON.stringify(r)); assert.equal(read(r.old.at, 'a.txt'), was); };
  for (const o of [{}, { conf: [['core.autocrlf', 'true']] }]) { // chỉ kiểu xuống dòng khác: cất, không vướng. Commit không đổi được gì ở đây nên vướng là kẹt mãi
    const cr = WIN || !!o.conf, s = await open('* text=auto\n', o), was = cr ? lines() : crlf(lines()); // git trên Windows tự đặt CRLF cho `text=auto`
     put(s.repo, 'a.txt', was); put(s.own, 'a.txt', lines({ 5: 'C' })); await saved(s, was);
    assert.equal(read(s.repo, 'a.txt'), (cr ? crlf : String)(lines({ 5: 'C' })));
    const d = await open('* text=auto\n', o); put(d.repo, 'a.txt', was); rm(d.own, 'a.txt'); await saved(d, was); assert.ok(!has(d.repo, 'a.txt'));
  }
  if (!WIN) { const s = await open('* text=auto\n'), was = lines({ 2: 'X\r' }); put(s.repo, 'a.txt', was); fs.chmodSync(path.join(s.own, 'a.txt'), 0o755); await saved(s, was); } // chỉ đổi quyền chạy
  for (const [attr, was, o, head] of [['* ident\n', '$Id: ghi chú của tôi $\n' + lines(), {}, '$Id$\n' + lines()], ['*.txt filter=strip\n', OUT, { opts: strip() }, lines()]]) {
    for (const edit of [s => put(s.own, 'a.txt', head.replace('dòng 5', 'C')), s => rm(s.own, 'a.txt')]) {
      const s = await pair({ 'a.txt': head, '.gitattributes': attr }, o); put(s.repo, 'a.txt', was); edit(s); await stays(s, 'apart-lossy', ['a.txt']); assert.deepEqual(kept(s), []);
      put(s.repo, 'a.txt', was.replace('dòng 30', 'U')); await stays(s, has(s.own, 'a.txt') ? 'apart-lossy' : 'apart-clash', ['a.txt']); // cả khi file còn có phần mà git thấy
      put(s.repo, 'a.txt', head); const r = await s.bring(); assert.equal(r.n, 1, 'trả về bản đã commit thì được'); assert.equal(r.old?.n, attr.includes('ident') ? 1 : undefined);
    }
  }
});

it('B47: file vừa được chương trình khác sửa sau khi git đọc: nói là vừa sửa, không đổ cho bộ lọc', posix, async () => {
  const bin = tmp(), s = await pair({ 'a.txt': lines() }, { opts: between(bin, `"$REAL" "$@"; c=$?; case "$*" in *checkout-index*) [ -f '${bin}/file' ] && echo thêm >> "$(cat '${bin}/file')";; esac; exit $c`) });
  put(s.own, 'a.txt', lines({ 5: 'C' })); put(bin, 'file', path.join(s.repo, 'a.txt')); const r = await s.bring(); assert.deepEqual([r.code, r.files], ['apart-write', ['a.txt']]); assert.equal(read(s.repo, 'a.txt'), lines() + 'thêm\n'); clean(s);
});

it('B48: thư mục chính sạch thì không cất gì, kể cả khi git đổi kiểu xuống dòng hay điền mã `$Id$`; file LF đã commit ở repo autocrlf thì không kẹt', async t => {
  const none = async s => { const r = await s.bring(); assert.equal(r.n, 1, JSON.stringify(r)); assert.equal(r.old, undefined); assert.deepEqual(kept(s), []); };
  const fresh = s => { rm(s.repo, 'a.txt'); git(s.repo, 'checkout', '-q', '--', 'a.txt'); };
  const kinds = { 'autocrlf của repo': [{}, { conf: [['core.autocrlf', 'true']] }], 'autocrlf của máy': [{}, { before: s => git(s.repo, 'config', '--unset', 'core.autocrlf') }], eol: [{ '.gitattributes': '* text eol=crlf\n' }], ident: [{ '.gitattributes': '* ident\n' }], 'không gì': [{}] };
  for (const [what, [more, o]] of Object.entries(kinds)) for (const edit of [s => put(s.own, 'a.txt', '$Id$\n' + lines({ 5: 'C' })), s => rm(s.own, 'a.txt')]) {
    const s = await pair({ 'a.txt': '$Id$\n' + lines(), ...more }, o); fresh(s); if (what.includes('máy')) t.diagnostic(`git của máy này: a.txt ${read(s.repo, 'a.txt').includes('\r\n') ? 'CRLF' : 'LF'}`); edit(s); await none(s);
  }
  const s = await pair({ 'a.txt': '1\n' }, { conf: [['core.autocrlf', 'true']] }); assert.equal(read(s.repo, 'a.txt'), '1\n'); // công cụ ghi LF rồi commit: `git status` sạch, git không viết lại file
  put(s.own, 'a.txt', '2\r\n'); assert.equal((await s.bring()).old.n, 1); assert.equal(read(s.repo, 'a.txt'), '2\r\n'); commit(s.repo); put(s.own, 'a.txt', '3\r\n'); assert.equal((await s.bring()).old.n, 1);
});

/** Cây `id` của repo với `lines` thay cho các mục cùng tên, và chỗ của một object rời. Nội dung mới không ghi vào kho: chỉ cây nhắc tới nó. */
const raw = (s, input, ...a) => execFileSync('git', ['-C', s.own, ...a], { input, encoding: 'utf8' }).trim(), loose = (s, id) => path.join(s.repo, '.git/objects', id.slice(0, 2), id.slice(2));
const treeWith = (s, id, name, text) => raw(s, [...git(s.own, 'ls-tree', id).split('\n').filter(l => !l.endsWith('\t' + name)), `100644 blob ${raw(s, text, 'hash-object', '--stdin')}\t${name}`].join('\n') + '\n', 'mktree', '--missing');
/** Đặt nội dung của object `to` vào chỗ của `id`. */
const forge = (s, id, to) => { fs.rmSync(loose(s, id), { force: true }); fs.mkdirSync(path.dirname(loose(s, id)), { recursive: true }); fs.writeFileSync(loose(s, id), fs.readFileSync(loose(s, to))); };

it('B49 (V16): agent dựng lại `HEAD` trong kho cho có phần chưa commit của người dùng (`refs/replace`; đối chứng: commit-graph giả, ghi đè cây gốc, vốn đã không lọt): file đó vẫn không mất', async t => {
  t.mock.method(console, 'error', () => {});
  const sh = (s, input, ...a) => execFileSync('git', ['-C', s.own, ...a], { input, encoding: 'utf8' }).trim();
  const objects = (s, ...p) => path.join(s.repo, '.git/objects', ...p), over = (f, b) => { fs.rmSync(f, { force: true }); fs.writeFileSync(f, b); };
  const ways = {
    replace: (s, head, tree) => git(s.own, 'replace', head, git(s.own, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit-tree', tree, '-m', 'x')),
    'commit-graph': (s, head, tree) => {
      const was = git(s.own, 'rev-parse', 'HEAD^{tree}'); git(s.own, 'commit-graph', 'write', '--reachable');
      const f = objects(s, 'info/commit-graph'), b = fs.readFileSync(f), at = b.indexOf(Buffer.from(was, 'hex')); assert.ok(at > 0);
      Buffer.from(tree, 'hex').copy(b, at); crypto.createHash('sha1').update(b.subarray(0, -20)).digest().copy(b, b.length - 20); over(f, b);
    },
    'ghi đè cây': (s, head, tree) => { const was = git(s.own, 'rev-parse', 'HEAD^{tree}'), at = x => objects(s, x.slice(0, 2), x.slice(2)); over(at(was), fs.readFileSync(at(tree))); },
  };
  for (const [name, forge] of Object.entries(ways)) for (const [f, was, edit] of [['moi.txt', 'chưa theo dõi\n', () => {}], ['a.txt', lines({ 2: 'U chưa commit' }), s => put(s.own, 'a.txt', lines({ 20: 'C' }))]]) {
    const s = await pair({ 'a.txt': lines() }); put(s.repo, f, was); edit(s);
    const oid = sh(s, was, 'hash-object', '--stdin'), head = git(s.own, 'rev-parse', 'HEAD'), rest = git(s.own, 'ls-tree', head).split('\n').filter(l => !l.endsWith('\t' + f)); // không ghi nội dung vào kho: chỉ cây nhắc tới nó
    forge(s, head, sh(s, [...rest, `100644 blob ${oid}\t${f}`].join('\n') + '\n', 'mktree', '--missing'));
    const r = await s.bring(), now = has(s.repo, f) && read(s.repo, f);
    assert.ok(now === was || f === 'a.txt' && now.includes('U chưa commit') && read(r.old.at, f) === was, `${name}, ${f}: ${JSON.stringify([r, now])}`);
  }
});

it('B55 (V16): ghi đè cây của một thư mục con: git không thấy sai mã băm, daemon tự băm lại thì thấy', async t => {
  t.mock.method(console, 'error', () => {});
  for (const [f, edit] of [['d/e/b.txt', 'd/e/b.txt'], ['d/e/moi.txt', 'd/e/c.txt']]) for (const at of ['HEAD:d/e', 'HEAD:d']) {
    const s = await pair({ 'a.txt': 'a\n', 'd/e/b.txt': 'b\n', 'd/e/c.txt': 'c\n' }); put(s.repo, f, 'U chưa commit\n');
    const was = git(s.own, 'rev-parse', at), e = treeWith(s, git(s.own, 'rev-parse', 'HEAD:d/e'), path.basename(f), 'U chưa commit\n');
    forge(s, was, at === 'HEAD:d/e' ? e : raw(s, `040000 tree ${e}\te\n`, 'mktree'));
    put(s.own, edit, 'C\n');
    await stays(s, 'apart-mark', []); assert.equal(read(s.repo, f), 'U chưa commit\n');
  }
});

it('B56 (V16): ghi đè cây con chỉ của `HEAD`, hay dời nhánh tới commit nhắc nội dung không có thật: vướng, hay bản cũ được cất', async t => {
  t.mock.method(console, 'error', () => {});
  const as = ['-c', 'user.name=a', '-c', 'user.email=a@b.c'];
  { // người dùng đã commit thêm sau khi tạo bản riêng, nên mốc và `HEAD` là hai cây khác nhau
    const s = await pair({ 'd/b.txt': lines(), 'd/c.txt': 'c\n' }); put(s.repo, 'd/c.txt', 'c2\n'); git(s.repo, ...as, 'commit', '-qam', 'x');
    const mine = lines({ 2: 'U chưa commit' }), was = git(s.repo, 'rev-parse', 'HEAD:d'); put(s.repo, 'd/b.txt', mine); put(s.own, 'd/b.txt', lines({ 20: 'C' }));
    forge(s, was, treeWith(s, was, 'b.txt', mine));
    const r = await s.bring(); assert.equal(r.old?.n, 1, JSON.stringify(r)); assert.equal(read(r.old.at, 'd/b.txt'), mine); assert.equal(read(s.repo, 'd/b.txt'), lines({ 2: 'U chưa commit', 20: 'C' }));
  }
  for (const has of ['không có', 'có mà sai nội dung']) { // `risky` đã có tên file; blob thiếu, hay là một object khác mang tên nó
    const s = await pair(); put(s.repo, 'moi.txt', 'ghi chú\n'); put(s.own, 'moi.txt', 'ghi chú\n'); assert.equal((await s.bring()).n, 1); fs.rmSync(path.join(s.own, 'moi.txt'));
    const id = raw(s, 'ghi chú\n', 'hash-object', '--stdin'), c = git(s.own, ...as, 'commit-tree', treeWith(s, 'HEAD', 'moi.txt', 'ghi chú\n'), '-p', 'HEAD', '-m', 'x');
    git(s.own, 'update-ref', git(s.repo, 'symbolic-ref', 'HEAD'), c); fs.rmSync(loose(s, id), { force: true });
    if (has !== 'không có') forge(s, id, git(s.own, 'rev-parse', 'HEAD:a.txt'));
    await stays(s, 'apart-clash', ['moi.txt']);
  }
  { // commit thật, nội dung thật: không vướng, xóa theo, bản cũ được cất (B61)
    const s = await pair(); put(s.repo, 'moi.txt', 'ghi chú\n'); put(s.own, 'moi.txt', 'ghi chú\n'); await s.bring(); fs.rmSync(path.join(s.own, 'moi.txt'));
    git(s.repo, 'add', 'moi.txt'); git(s.repo, ...as, 'commit', '-qm', 'x'); const r = await s.bring(); assert.equal(r.old?.n, 1, JSON.stringify(r)); assert.equal(read(r.old.at, 'moi.txt'), 'ghi chú\n'); assert.ok(!has(s.repo, 'moi.txt'));
  }
});

it('B56b (V16): cây lặp một tên thư mục cả nghìn lần ở mỗi tầng: không làm daemon đọc theo cấp số nhân', async t => {
  t.mock.method(console, 'error', () => {});
  const s = await pair({ 'a/a/a/a/b.txt': 'b\n' }); put(s.own, 'a/a/a/a/b.txt', 'C\n');
  let id = git(s.own, 'rev-parse', 'HEAD:a/a/a/a'); for (let i = 0; i < 4; i++) id = raw(s, Buffer.concat(Array(1000).fill(Buffer.concat([Buffer.from('40000 a\0'), Buffer.from(id, 'hex')]))), 'hash-object', '-w', '-t', 'tree', '--literally', '--stdin');
  git(s.own, 'update-ref', git(s.repo, 'symbolic-ref', 'HEAD'), git(s.own, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit-tree', id, '-m', 'x'));
  const at = Date.now(); assert.equal((await s.bring()).n, 1); assert.ok(Date.now() - at < 20_000);
});

it('B57 (V16): file `.idx`, `multi-pack-index` giả chỉ một mã sang object khác, hay `alternates` có object giả: cũng như ghi đè object', async t => {
  t.mock.method(console, 'error', () => {});
  for (const midx of [false, true]) {
    const s = await pair({ 'a.txt': 'a\n', 'd/b.txt': 'b\n' }); put(s.repo, 'd/b.txt', 'U chưa commit\n');
    const was = git(s.own, 'rev-parse', 'HEAD:d'), to = treeWith(s, was, 'b.txt', 'U chưa commit\n'); put(s.own, 'd/b.txt', 'C\n');
    git(s.repo, 'update-ref', 'refs/heads/giu', git(s.own, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit-tree', to, '-m', 'x')); // `repack` chỉ gói thứ có ref
    const dir = path.join(s.repo, '.git/objects/pack'), ids = execFileSync('git', ['-C', s.repo, 'cat-file', '--batch-all-objects', '--batch-check=%(objectname)'], { encoding: 'utf8' }).split('\n').filter(x => x && x !== raw(s, 'U chưa commit\n', 'hash-object', '--stdin'));
    raw(s, ids.join('\n') + '\n', 'pack-objects', '-q', path.join(dir, 'pack')); git(s.repo, 'prune-packed', '-q'); if (midx) git(s.repo, 'multi-pack-index', 'write');
    const f = path.join(dir, midx ? 'multi-pack-index' : fs.readdirSync(dir).find(n => n.endsWith('.idx'))), b = fs.readFileSync(f), n = ids.length, row = x => [...ids].sort().indexOf(x);
    // đổi chỗ trong gói của `was` thành của `to`: bảng offset 4 byte, hay của midx là 8 byte (số gói, offset)
    const [at, wide] = midx ? [(() => { for (let i = 12; ; i += 12) if (b.toString('latin1', i, i + 4) === 'OOFF') return Number(b.readBigUInt64BE(i + 4)); })(), 8] : [8 + 1024 + n * 24, 4];
    b.copy(b, at + row(was) * wide, at + row(to) * wide, at + row(to) * wide + wide);
    crypto.createHash('sha1').update(b.subarray(0, -20)).digest().copy(b, b.length - 20); fs.chmodSync(f, 0o666); fs.rmSync(f); fs.writeFileSync(f, b);
    assert.match(git(s.repo, 'ls-tree', '-r', 'HEAD'), new RegExp(raw(s, 'U chưa commit\n', 'hash-object', '--stdin')), 'git tin bản giả');
    await stays(s, 'apart-mark', []);
  }
  if (WIN) return; // có `alternates` thì `vet` từ chối
  const s = await pair({ 'd/b.txt': 'b\n' }), was = git(s.own, 'rev-parse', 'HEAD:d'), far = tmp(); put(s.repo, 'd/b.txt', 'U chưa commit\n'); put(s.own, 'd/b.txt', 'C\n');
  const to = loose(s, treeWith(s, was, 'b.txt', 'U chưa commit\n')); fs.mkdirSync(path.join(far, was.slice(0, 2))); fs.copyFileSync(to, path.join(far, was.slice(0, 2), was.slice(2))); fs.rmSync(loose(s, was), { force: true });
  put(s.repo, '.git/objects/info/alternates', far + '\n'); assert.match(git(s.repo, 'ls-tree', '-r', 'HEAD'), new RegExp(raw(s, 'U chưa commit\n', 'hash-object', '--stdin')), 'git tin bản giả');
  await stays(s, 'apart-mark', []);
});

it('B58 (V20): chương trình đang giữ file mở ghi tiếp giữa lúc tráo, sau lần băm lại: phần đó được cất, kể cả khi cỡ và giờ sửa vẫn như cũ', posix, async t => {
  for (const same of [false, true]) {
    const s = await pair({ 'a.txt': 'aaaa\n', b: 'b' }); put(s.own, 'a.txt', 'mới\n'); put(s.own, 'b', 'b2');
    const f = path.join(s.repo, 'a.txt'); fs.utimesSync(f, 1e9, 1e9);
    const fd = fs.openSync(f, 'r+'), real = fs.linkSync; let done = false;
    const m = t.mock.method(fs, 'linkSync', (...x) => { if (!done) { done = true; fs.writeSync(fd, 'UUUU', 0); if (same) fs.futimesSync(fd, 1e9, 1e9); } return real(...x); });
    const r = await s.bring(); m.mock.restore(); fs.closeSync(fd);
    assert.ok(done); assert.equal(r.old?.n, 1, JSON.stringify(r)); assert.equal(read(r.old.at, 'a.txt'), 'UUUU\n'); assert.equal(read(s.repo, 'a.txt'), 'mới\n'); clean(s);
  }
});

it('B59 (V20): daemon chết khi đã đặt đủ file, file cũ còn bị ghi thêm lúc daemon tắt: mở lại thì cất nó và nói ra', async () => {
  for (const at of ['xong', 'mốc']) {
    const s = await pair({ 'a.txt': 'log 1\n', b: 'b' }); put(s.own, 'a.txt', 'mới\n'); put(s.own, 'b', 'b2'); const bag = cut(s, -1);
    if (at === 'mốc') fs.writeFileSync(path.join(bag, 'xong'), '');
    fs.appendFileSync(path.join(bag, 'old', 'a.txt'), 'ghi lúc daemon tắt\n'); s.apart.mend();
    const l = await s.apart.left(s.own); assert.deepEqual([l.done, l.old?.n], [2, 1], JSON.stringify(l)); assert.equal(read(l.old.at, 'a.txt'), 'log 1\nghi lúc daemon tắt\n'); assert.equal(read(s.repo, 'a.txt'), 'mới\n'); clean(s);
  }
});

it('B60 (V20): nội dung ở `HEAD` bị ghi đè sau khi daemon đã băm, ngay trước lúc git dựng lại: phần git lược đi vẫn được thấy', posix, async () => {
  for (const box of new Set(['', BOX])) for (const [attr, head, mine, code] of [['a.txt ident\n', '$Id$\nx\n', '$Id: ghi chú của tôi $\nx\n', 'apart-lossy'], ['a.txt text\n', 'a\nb\n', 'a\r\nb\r\n']]) {
    const bin = tmp(), go = path.join(bin, 'go'), real = box || execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in *" checkout-index "*) [ -f '${go}' ] && . '${go}';; esac\nexec '${real}' "$@"\n`, { mode: 0o755 });
    const s = await pair({ '.gitattributes': attr, 'a.txt': head }, { opts: box ? { box: path.join(bin, 'git') } : { box, env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH } } });
    put(s.repo, 'a.txt', mine); put(s.own, 'a.txt', 'của agent\n'); const id = git(s.repo, 'rev-parse', 'HEAD:a.txt'), at = path.join(s.repo, '.git/objects', id.slice(0, 2), id.slice(2)), fake = path.join(bin, 'fake');
    fs.writeFileSync(fake, zlib.deflateSync(Buffer.from(`blob ${Buffer.byteLength(mine)}\0${mine}`))); fs.writeFileSync(go, `rm -f '${at}'; cp '${fake}' '${at}'\n`);
    const r = await s.bring(); assert.equal(git(s.repo, 'cat-file', '-p', id), mine.trim(), 'git tin bản giả'); assert.equal(r.code, code, JSON.stringify(r));
    if (code) assert.equal(read(s.repo, 'a.txt'), mine); else assert.equal(read(r.old.at, 'a.txt'), mine); clean(s);
  }
});

it('B63: đĩa đầy, hay chỗ tạm bị xóa, đúng lúc daemon ghi nội dung đọc từ git ra file: từ chối, thư mục chính như cũ, daemon không thoát', async t => {
  t.mock.method(console, 'error', () => {});
  const open = fs.openSync, write = fs.writeSync, at = p => String(p).includes(path.sep + 'bytes' + path.sep), oops = code => { throw Object.assign(new Error(code), { code }); };
  for (const how of ['ghi', 'mở']) {
    const s = await pair({ 'a.txt': lines(), b: 'b\n' }), mine = new Set(); put(s.own, 'a.txt', lines({ 5: 'C' })); rm(s.own, 'b'); let hit = 0;
    const o = t.mock.method(fs, 'openSync', (p, ...x) => { if (how === 'mở' && at(p)) { hit++; oops('ENOENT'); } const fd = open(p, ...x); if (at(p)) mine.add(fd); return fd; });
    const w = t.mock.method(fs, 'writeSync', (fd, ...x) => { if (mine.has(fd)) { hit++; oops('ENOSPC'); } return write(fd, ...x); });
    try { await stays(s, 'apart-fail', []); } finally { o.mock.restore(); w.mock.restore(); }
    assert.equal(hit, 1, how); assert.equal((await s.bring()).n, 2, 'hết sự cố thì đưa được');
  }
  // file ghi thiếu mà không báo lỗi: `hash-object` ra mã khác. Không phải repo mất gì, nên không nói là mất mốc
  const s = await pair({ 'a.txt': lines() }); put(s.own, 'a.txt', 'b\n'); const m = t.mock.method(fs, 'openSync', (p, ...x) => { const fd = open(p, ...x); return at(p) ? (fs.closeSync(fd), open(p + '.khac', ...x)) : fd; });
  try { await stays(s, 'apart-fail', []); } finally { m.mock.restore(); }
});

/** Lệnh của agent, từ bản riêng: commit thật `text` ở `name` lên nhánh mà thư mục chính đang đứng. Trả cách gỡ: dời nhánh về, xóa object. */
const smuggle = (s, name, text) => {
  const head = git(s.repo, 'rev-parse', 'HEAD'), br = git(s.repo, 'symbolic-ref', 'HEAD'), id = raw(s, text, 'hash-object', '-w', '--stdin');
  git(s.own, 'update-ref', br, git(s.own, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit-tree', treeWith(s, head, name, text), '-p', head, '-m', 'x'));
  return () => { git(s.own, 'update-ref', br, head); fs.rmSync(loose(s, id), { force: true }); assert.throws(() => git(s.repo, 'cat-file', '-e', id)); };
};
it('B61 (V16): agent commit thật phần chưa commit của người dùng, đưa về, rồi gỡ commit đó: bản cũ được cất', async () => {
  { // file chưa theo dõi: lần 1 bản riêng có y như vậy, lần 2 bản riêng xóa nó
    const s = await pair(), t = 'ghi chú chưa commit\n'; put(s.repo, 'moi.txt', t); put(s.own, 'moi.txt', t); assert.equal((await s.bring()).n, 1); rm(s.own, 'moi.txt');
    const undo = smuggle(s, 'moi.txt', t), r = await s.bring(); undo(); assert.equal(r.old?.n, 1, JSON.stringify(r)); assert.equal(read(r.old.at, 'moi.txt'), t); assert.ok(!has(s.repo, 'moi.txt')); clean(s);
  }
  { // commit có từ trước lần 1 và còn nguyên ở lần 2: `HEAD` lúc đưa về lần trước không làm mốc được
    const s = await pair({ 'a.txt': lines(), b: 'b\n' }), mine = lines({ 2: 'U chưa commit' }); put(s.repo, 'a.txt', mine); put(s.own, 'a.txt', mine); put(s.own, 'b', 'b2\n');
    const undo = smuggle(s, 'a.txt', mine), one = await s.bring(); assert.equal(one.n, 2); put(s.own, 'a.txt', lines({ 20: 'C' })); const r = await s.bring(); undo();
    assert.equal(read(s.repo, 'a.txt'), lines({ 20: 'C' })); assert.equal(r.old?.n, 1, JSON.stringify(r)); assert.equal(read(r.old.at, 'a.txt'), mine); clean(s);
  }
});

it('B62: thư mục chính không còn ở commit lúc tạo bản riêng thì mọi file bị thay hay xóa đều được cất; còn ở đó thì không', async t => {
  t.mock.method(console, 'error', () => {});
  const as = ['-c', 'user.name=a', '-c', 'user.email=a@b.c'], files = { a: 'a\n', b: 'b\n', c: 'c\n' }, before = s => { commit(s.repo); put(s.repo, 'cu', '1\n'); };
  const tag = s => path.join(s.root, '.moc-' + path.basename(s.own)), edit = (s, f) => { const t = JSON.parse(fs.readFileSync(tag(s))); f(t); fs.writeFileSync(tag(s), JSON.stringify(t)); };
  const other = s => { put(s.repo, 'khac', 'x\n'); commit(s.repo); };
  for (const [what, move, kept] of [
    ['không đổi gì', () => {}, 0], ['nhánh khác, cùng commit', s => git(s.repo, 'checkout', '-qb', 'k'), 0], ['HEAD tách rời, cùng commit', s => git(s.repo, 'checkout', '-q', '--detach'), 0],
    ['commit mới rồi lùi về đúng commit lúc tạo', s => { other(s); git(s.repo, 'reset', '-q', '--hard', 'HEAD~1'); }, 0],
    ['commit mới, không đụng file nào ở đây', other, 2], ['commit rỗng', s => git(s.repo, ...as, 'commit', '-q', '--allow-empty', '-m', 'y'), 2], ['amend, cây như cũ', s => git(s.repo, ...as, 'commit', '-q', '--amend', '-m', 'lời khác'), 2],
    ['lùi về commit cha', s => git(s.repo, 'reset', '-q', 'HEAD~1'), 2], ['HEAD tách rời ở commit khác', s => { git(s.repo, 'checkout', '-q', '--detach'); other(s); }, 2], ['nhánh chưa có commit nào', s => git(s.repo, 'checkout', '-q', '--orphan', 'k'), 2],
    ['bản riêng tạo từ trước khi có mốc này', s => edit(s, t => { delete t.start; }), 2], ['mốc ghi sai', s => edit(s, t => { t.start = 'HEAD'; }), 'apart-mark'],
  ]) {
    const s = await pair(files, { before }); put(s.own, 'a', 'a2\n'); rm(s.own, 'b'); put(s.own, 'moi', '1\n'); move(s);
    const r = await s.bring(); if (typeof kept === 'string') { assert.equal(r.code, kept, what); assert.equal(read(s.repo, 'a'), 'a\n'); continue; }
    assert.equal(r.n, 3, what + JSON.stringify(r)); assert.equal(r.old?.n ?? 0, kept, what); if (kept) assert.deepEqual([read(r.old.at, 'a'), read(r.old.at, 'b')], ['a\n', 'b\n'], what); clean(s);
  }
  { // mốc đứng yên qua các lần đưa về; bản cũ trùng từng byte với bản cất lần trước vẫn được cất
    const s = await pair(files); other(s); for (const text of ['a2\n', 'a3\n']) { put(s.repo, 'a', 'a\n'); put(s.own, 'a', 'a\n'); await s.bring(); put(s.own, 'a', text); const r = await s.bring(); assert.equal(read(r.old.at, 'a'), 'a\n', text); }
  }
  { // chết giữa chừng rồi mở lại: mốc còn
    const s = await pair(files); put(s.own, 'a', 'a2\n'); put(s.own, 'b', 'b2\n'); cut(s, -1); s.apart.mend(); put(s.own, 'c', 'c2\n'); assert.equal((await s.bring()).old, undefined); other(s); put(s.own, 'c', 'c3\n'); assert.equal((await s.bring()).old.n, 1);
  }
  { // hết chỗ giữ
    const s = await pair(files, { opts: { shelves: { times: 9, size: 3 } } }); other(s); put(s.own, 'a', 'a2\n'); rm(s.own, 'b'); await stays(s, 'apart-full', [path.join(s.root, '.cu-' + path.basename(s.own))]);
  }
});

// Giữ cờ `core.commitGraph=false` của `git()`, cho mọi lệnh hỏi git về commit. Không chứng minh gì về phần daemon tự băm lại: phần đó là B55 tới B57
it('B49b (V16): commit-graph giả nói `HEAD` là cây khác: số file chưa commit lúc tạo bản riêng vẫn đúng', async () => {
  const s = await pair(), head = git(s.repo, 'rev-parse', 'HEAD'), was = git(s.repo, 'rev-parse', 'HEAD^{tree}'), to = raw(s, `100644 blob ${raw(s, 'khác\n', 'hash-object', '-w', '--stdin')}\ta.txt\n`, 'mktree');
  git(s.repo, 'commit-graph', 'write', '--reachable');
  const f = path.join(s.repo, '.git/objects/info/commit-graph'), b = fs.readFileSync(f), at = b.indexOf(Buffer.from(was, 'hex')); assert.ok(at > 0);
  Buffer.from(to, 'hex').copy(b, at); crypto.createHash('sha1').update(b.subarray(0, -20)).digest().copy(b, b.length - 20); fs.chmodSync(f, 0o666); fs.rmSync(f); fs.writeFileSync(f, b);
  assert.notEqual(git(s.repo, 'status', '--porcelain'), '', 'git tin commit-graph giả'); assert.equal(git(s.repo, 'rev-parse', 'HEAD'), head);
  assert.equal((await s.apart.create(s.repo, 'việc hai')).dirty, 0);
});

it('B50 (V17): thư mục daemon đang đứng bị xóa: đưa về vẫn xong, hay hỏng thì vẫn trả lại hết', posix, async t => {
  t.mock.method(console, 'error', () => {});
  const here = process.cwd(), lost = async f => { const d = tmp(); process.chdir(d); process.cwd(); fs.rmdirSync(d); try { return await f(); } finally { process.chdir(here); } };
  const s = await pair({ a: 'a', 'd/b': 'b' }); put(s.own, 'a', 'a2'); put(s.own, 'd/b', 'b2');
  await lost(async () => { assert.equal((await s.bring()).n, 2); assert.equal(process.cwd(), '/'); }); assert.deepEqual(shot(s.repo), shot(s.own)); clean(s);
  await lost(async () => {
    const r = await meddled(t, 'linkSync', 2, root => put(root, 'd/b', 'của ai đó'));
    assert.ok(r.err instanceof NoSwap, String(r.err)); assert.deepEqual([read(r.root, 'a'), read(r.root, 'd/b')], ['cũ a', 'của ai đó']); assert.equal(r.err.half, path.join(r.bag, 'old'));
  });
  const x = await pair({ a: 'a', b: 'b' }); put(x.own, 'a', 'a2'); put(x.own, 'b', 'b2'); const was = shot(x.repo); cut(x, 0); await lost(() => x.apart.mend()); assert.deepEqual(shot(x.repo), was, 'khép lần dở'); clean(x);
});

it('B51 (V20): chương trình khác ghi cùng cỡ rồi đặt lại giờ sửa, sau khi daemon đã so: phần đó còn', posix, async t => {
  t.mock.method(console, 'error', () => {});
  const s = await pair({ 'a.txt': lines(), b: 'b' }); put(s.own, 'a.txt', lines({ 20: 'C' })); put(s.own, 'b', 'b2');
  const f = path.join(s.repo, 'a.txt'), real = fs.renameSync; let done = false; fs.utimesSync(f, 1e9, 1e9);
  const m = t.mock.method(fs, 'renameSync', (x, y) => { if (!done && String(y).includes('.giu-')) { done = true; const d = fs.openSync(f, 'r+'); fs.writeSync(d, 'UU'); fs.closeSync(d); fs.utimesSync(f, 1e9, 1e9); } return real(x, y); });
  const r = await s.bring(); m.mock.restore();
  assert.ok(done); assert.ok(has(s.repo, 'a.txt') && read(s.repo, 'a.txt').startsWith('UU'), JSON.stringify(r)); assert.deepEqual([r.code, r.files], ['apart-write', ['a.txt']]); assert.equal(read(s.repo, 'b'), 'b'); clean(s);
});

it('B52 (V20): `.gitmodules` của người dùng là symlink chưa theo dõi, bản riêng thêm một file cùng tên: vướng, không thay lặng lẽ', posix, async () => {
  const s = await pair(); fs.symlinkSync('../cua/toi', path.join(s.repo, '.gitmodules')); put(s.own, '.gitmodules', '# agent\n'); await stays(s, 'apart-clash', ['.gitmodules']);
});

it('B53 (V20): file lớn chỉ khác kiểu xuống dòng, file UTF-16 mà git dựng lại theo thứ tự byte khác: không từ chối oan, bản cũ được cất', async () => {
  const big = ('x'.repeat(98) + '\n').repeat(180_000), s = await pair({ 'a.txt': big }, { conf: [['core.autocrlf', 'true']] }); assert.equal(git(s.repo, 'status', '--short'), '');
  rm(s.own, 'a.txt'); let r = await s.bring(); assert.equal(r.old?.n, 1, JSON.stringify(r)); assert.equal(read(r.old.at, 'a.txt'), big);
  const le = t => Buffer.concat([Buffer.from([255, 254]), Buffer.from(t, 'utf16le')]), u = await pair({ 'a.txt': le(lines()), '.gitattributes': '*.txt text working-tree-encoding=UTF-16\n' }); assert.equal(git(u.repo, 'status', '--short'), '');
  put(u.own, 'a.txt', le(lines({ 5: 'C' }))); r = await u.bring(); assert.ok(!r.code, JSON.stringify(r)); if (r.old || process.platform === 'darwin') assert.ok(fs.readFileSync(path.join(r.old.at, 'a.txt')).equals(le(lines()))); // `iconv` của hệ khác dựng lại đúng thứ tự byte thì không cần cất
  const v = await pair({ 'a.txt': big, '.gitattributes': '*.txt filter=strip\n' }, { opts: strip() }); put(v.repo, 'a.txt', big + 'OUT\n'); rm(v.own, 'a.txt'); await stays(v, 'apart-lossy', ['a.txt']); // file lớn mà khác hơn thế thì vẫn từ chối
});

it('B54 (V20): bộ lọc mức máy đọc lại chính file của người dùng (`%f`) lúc dựng: vẫn nhận ra phần nó lược đi', posix, async () => {
  const o = strip(); fs.appendFileSync(path.join(o.env.HOME, '.gitconfig'), '\tsmudge = "cat; grep ^OUT %f || true"\n');
  for (const edit of [s => put(s.own, 'd/a.txt', lines({ 5: 'C' })), s => rm(s.own, 'd/a.txt')]) {
    const s = await pair({ 'd/a.txt': lines(), 'd/.gitattributes': '*.txt filter=strip\n' }, { opts: o }); put(s.repo, 'd/a.txt', lines() + 'OUT của tôi\n'); edit(s); await stays(s, 'apart-lossy', ['d/a.txt']);
  }
});

it('B39 (N7): hai tên chỉ khác hoa thường: nói đúng chuyện đó', { skip: !blind && 'ổ đĩa phân biệt hoa thường' }, async () => {
  for (const [x, y, files] of [['Moi.txt', 'moi.txt', ['Moi.txt', 'moi.txt']], ['Src/a', 'src/b', ['Src', 'src']]]) {
    const s = await pair(), oid = git(s.own, 'hash-object', '-w', 'a.txt'); for (const p of [x, y]) { put(s.own, p, 'a\n'); git(s.own, 'update-index', '--add', '--cacheinfo', `100644,${oid},${p}`); }
    await stays(s, 'apart-twin', files);
  }
});

it('B33: Windows: file đang mở ở chương trình khác: không đưa, mọi file như cũ; đóng rồi thì được', { skip: !WIN && 'chỉ Windows khóa file đang mở' }, async t => {
  t.mock.method(console, 'error', () => {});
  const s = await pair({ a: 'a', b: 'b' }); put(s.own, 'a', 'a2'); put(s.own, 'b', 'b2'); put(s.own, 'c', 'c');
  const ps = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${path.join(s.repo, 'b')}','Open','ReadWrite','Read'); 'mo'; [Console]::In.ReadLine() | Out-Null; $f.Close()`], { stdio: ['pipe', 'pipe', 'inherit'] });
  try { await new Promise(r => ps.stdout.once('data', r)); await stays(s, 'apart-write', ['b']); } finally { ps.stdin.end('\n'); await new Promise(r => ps.exitCode === null ? ps.once('exit', r) : r()); }
  assert.equal((await s.bring()).n, 3); assert.equal(read(s.repo, 'b'), 'b2');
});
