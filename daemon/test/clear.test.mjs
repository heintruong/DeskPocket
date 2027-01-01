import '../../scripts/fake-home.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import zlib from 'node:zlib';
import { createApart } from '../apart.js';
import { startedAt } from '../rundir.js';
import { BOX, commit, git, put, refs, set, trap, trees } from './fixtures/repos.mjs';

// Xóa bản riêng và chỗ giữ bản cũ, với `git` thật, repo tạm và thư mục nhà giả. Số trần là 9 ca của giai đoạn 4, D… và K… là hai bảng thêm 30/12 ở docs/plans/2026-12-29-worktree.md.
const WIN = process.platform === 'win32', posix = { skip: WIN && 'Windows: không có symlink hay quyền kiểu Unix' };
const has = (p) => !!fs.lstatSync(p, { throwIfNoEntry: false }), rm = (p) => fs.rmSync(p, { recursive: true, force: true });
const ready = async () => true;
/** Repo có `files`, và một bản riêng của nó. */
async function pair(files = { 'a.txt': 'a\n' }, { conf = [], opts = {}, before = () => {} } = {}) {
  const s = set({ files: [], opts });
  for (const [k, v] of [['core.autocrlf', 'false'], ...conf]) git(s.repo, 'config', k, v);
  for (const [f, text] of Object.entries(files)) put(s.repo, f, text);
  before(s);
  commit(s.repo);
  const a = await s.apart.create(s.repo, 'việc');
  assert.ok(a.cwd, JSON.stringify(a));
  const name = path.basename(a.cwd), row = async (x = s.apart) => (await x.list()).find((r) => r.own === name);
  const again = () => createApart({ home: s.home, box: BOX, ...opts }); // daemon mở lại
  return { ...s, a, own: a.cwd, name, moc: path.join(s.root, '.moc-' + name), cu: path.join(s.root, '.cu-' + name), row, again,
    drop: async (o = {}, x = s.apart) => x.drop(name, { ready, seen: (await row(x))?.seen, ...o }), show: (f, at = 'deskpocket/viec') => git(s.repo, 'show', `${at}:${f}`) };
}
/** Bản riêng mất hết dấu vết, trừ nhánh `kept`. */
function gone(s, kept) {
  assert.ok(!has(s.own), 'thư mục'); assert.ok(!has(s.moc), '.moc'); assert.equal(trees(s.repo), 1, 'worktree');
  assert.deepEqual(refs(s.repo).split('\n').sort(), ['refs/heads/main', ...kept.map((b) => 'refs/heads/' + b)].sort());
  assert.deepEqual(fs.readdirSync(s.root).filter((n) => !n.startsWith('.cu-')), []);
}
/** Từ chối đúng mã, và không gì mất: thư mục, `.git`, nhánh, sổ. */
async function stays(s, code, files, o = {}, x = s.apart) {
  const all = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).map((f) => path.join(f.parentPath, f.name)).sort(), was = all(s.own);
  const r = await s.drop(o, x);
  assert.equal(r.code, code, JSON.stringify(r)); if (files) assert.deepEqual(r.files.sort(), files);
  assert.deepEqual(all(s.own), was); assert.equal(git(s.own, 'rev-parse', '--show-toplevel').replaceAll('/', path.sep), s.own);
  assert.ok(has(s.moc)); assert.equal(JSON.parse(fs.readFileSync(s.moc, 'utf8')).leaving, undefined);
}
/** Vài lần cất giả, như `bring` để lại. */
const keep = (s, ...l) => l.forEach((text, i) => put(s.cu, `2026-12-30_10000${i}.000-aaaaa${i}/src/a.txt`, text));

it('1: chưa ai đụng vào thì tự xóa: thư mục, nhánh, mốc đều mất', async () => {
  const s = await pair();
  assert.deepEqual(s.apart.spare(), [s.name]);
  assert.deepEqual(await s.drop({ auto: true, seen: undefined }), { kept: null, did: true });
  gone(s, []);
});

it('2, 3: đã sửa file, có commit, hay chỉ có file bị bỏ qua: không tự xóa, còn trong danh sách', async (t) => {
  for (const [name, f, left] of [
    ['sửa', (s) => put(s.own, 'a.txt', 'b\n'), 1], ['thêm', (s) => put(s.own, 'moi.txt'), 1], ['xóa', (s) => rm(path.join(s.own, 'a.txt')), 1], ['commit', (s) => { put(s.own, 'a.txt', 'c\n'); commit(s.own); }, 1],
    ['commit rỗng', (s) => commit(s.own), 0], ['chỉ .env', (s) => put(s.own, '.env', 'x'), 0], ['git add rồi xóa', (s) => { put(s.own, 'moi.txt'); git(s.own, 'add', '-A'); rm(path.join(s.own, 'moi.txt')); }, 0],
    ['nhánh khác', (s) => git(s.own, 'switch', '-qc', 'khac'), 0],
  ]) await t.test(name, async () => {
    const s = await pair({ 'a.txt': 'a\n', '.gitignore': '.env\n' }); f(s);
    assert.deepEqual(await s.drop({ auto: true, seen: undefined }), { kept: null, did: false });
    const r = await s.row();
    assert.equal(r.state, 'ok'); assert.equal(r.left, left); assert.equal(r.repo, s.repo); assert.deepEqual(r.hidden.files, name === 'chỉ .env' ? ['.env'] : []);
    assert.ok(Date.now() - r.at < 120_000, 'tuổi');
  });
});

it('4: xóa bản có phần chưa commit: thư mục mất, nhánh giữ đủ; file bị bỏ qua mất; hook không chạy', async () => {
  const s = await pair({ 'a.txt': 'a\n', 'bo.txt': 'bỏ', '.gitignore': '.env\n', 'd/x.txt': 'x' });
  const hooks = ['pre-commit', 'post-commit', 'post-checkout', 'reference-transaction', 'post-index-change'].map((h) => { const x = trap(s.box, h); fs.writeFileSync(path.join(s.repo, '.git', 'hooks', h), `#!/bin/sh\n${x.cmd}\n`, { mode: 0o755 }); return x; });
  put(s.own, 'a.txt', 'sửa\n'); put(s.own, 'mới/ở đây.txt', 'mới'); put(s.own, '.env', 'bí mật'); rm(path.join(s.own, 'bo.txt'));
  const r = await s.row();
  assert.deepEqual([r.left, r.hidden.files, r.branch], [3, ['.env'], 'deskpocket/viec']);
  const was = [fs.readFileSync(path.join(s.repo, '.git', 'index')), git(s.repo, 'rev-parse', 'HEAD')];
  assert.deepEqual(await s.drop(), { kept: 'deskpocket/viec', did: true });
  assert.ok(hooks.every((h) => !h.ran()), 'không hook nào chạy');
  gone(s, ['deskpocket/viec']);
  assert.equal(s.show('a.txt'), 'sửa'); assert.equal(s.show('mới/ở đây.txt'), 'mới');
  assert.deepEqual(git(s.repo, '-c', 'core.quotePath=false', 'ls-tree', '-r', '--name-only', 'deskpocket/viec').split('\n').sort(), ['.gitignore', 'a.txt', 'd/x.txt', 'mới/ở đây.txt'].sort());
  assert.deepEqual([fs.readFileSync(path.join(s.repo, '.git', 'index')), git(s.repo, 'rev-parse', 'HEAD')], was, 'thư mục chính như cũ');
  assert.equal(git(s.repo, 'fsck', '--no-dangling'), '');
});

it('5, D14: còn việc đang làm ở đó thì từ chối; hai lần bấm cùng lúc thì một lần xóa', async () => {
  const s = await pair(); put(s.own, 'a.txt', 'b\n');
  await stays(s, 'apart-running', undefined, { ready: async () => false });
  const { seen } = await s.row();
  let blocked = null;
  const [a, b] = await Promise.all([s.apart.drop(s.name, { seen, ready: async (dir) => { blocked = s.apart.leaving(path.join(dir, 'trong')); return true; } }), s.apart.drop(s.name, { ready, seen })]);
  assert.equal(blocked, 'now', 'chặn việc mới trước khi hỏi');
  assert.deepEqual([a.code, b.code].filter(Boolean).length, 1); assert.ok(['apart-running', 'apart-gone'].includes(a.code ?? b.code));
  gone(s, ['deskpocket/viec']);
  assert.equal((await s.apart.drop(s.name, { ready, seen })).code, 'apart-gone');
  assert.equal(s.apart.leaving(s.own), null);
});

it('9, D17, K6: thư mục lạ, tên lạ, symlink: không liệt kê, không đụng', async () => {
  const s = await pair(), out = path.join(s.box, 'ngoai'); put(out, 'x.txt', 'của người dùng');
  put(s.root, 'du-an-cua-toi/x.txt'); put(s.root, 'du-an-abcdef/x.txt'); put(s.root, '.cu-linh tinh/1/x.txt'); put(s.root, 'le.txt');
  const link = (n) => { try { fs.symlinkSync(out, path.join(s.root, n), 'junction'); } catch {} };
  link('lien-ket-abcdef'); link('.cu-lien-ket-abcdef');
  git(s.repo, 'worktree', 'add', '-q', path.join(s.root, 'cua-toi-123456'), '-b', 'cua-toi'); // worktree của người dùng, trùng dạng tên
  assert.deepEqual((await s.apart.list()).map((r) => r.own), [s.name]);
  for (const n of ['..', '.', '', '../ngoai', s.name + '/', '.cu-' + s.name, 'du-an-cua-toi', 'du-an-abcdef', 'lien-ket-abcdef', 'cua-toi-123456', null, 7, {}, [s.name + 'x'], s.name.toUpperCase()]) {
    assert.equal((await s.apart.drop(n, { ready, seen: '' })).code, 'apart-gone', JSON.stringify(n));
    assert.ok((await s.apart.clear(n, { times: 1, size: 1 })).code, JSON.stringify(n));
    if (n !== 'cua-toi-123456') assert.equal(s.apart.place(n, false), null, JSON.stringify(n)); // worktree của người dùng thì chỉ ra được, không xóa
    assert.equal(s.apart.place(n, true), null, JSON.stringify(n));
  }
  assert.equal(fs.readFileSync(path.join(out, 'x.txt'), 'utf8'), 'của người dùng');
  for (const f of ['du-an-cua-toi/x.txt', 'du-an-abcdef/x.txt', '.cu-linh tinh/1/x.txt', 'le.txt', 'cua-toi-123456/a.txt']) assert.ok(has(path.join(s.root, f)), f);
});

it('D1: file mang cờ assume-unchanged, skip-worktree', async () => {
  const s = await pair({ 'a.txt': 'a\n', 'b.txt': 'b\n', 'c.txt': 'c\n', 'd.txt': 'd\n' });
  git(s.own, 'update-index', '--assume-unchanged', 'a.txt'); git(s.own, 'update-index', '--skip-worktree', 'b.txt', 'c.txt');
  put(s.own, 'a.txt', 'giấu 1\n'); put(s.own, 'b.txt', 'giấu 2\n'); rm(path.join(s.own, 'c.txt')); rm(path.join(s.own, 'd.txt'));
  assert.equal(git(s.own, 'status', '--porcelain'), 'D d.txt', 'git không thấy');
  assert.equal((await s.drop({ auto: true })).did, false);
  assert.equal((await s.drop()).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
  assert.deepEqual([s.show('a.txt'), s.show('b.txt'), s.show('c.txt')], ['giấu 1', 'giấu 2', 'c']);
  assert.throws(() => s.show('d.txt'));
});

it('D2: kho có sẵn object giả mang mã của file sắp ghi', async () => {
  const s = await pair(), text = 'phần của agent\n';
  const oid = crypto.createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex'), f = path.join(s.repo, '.git', 'objects', oid.slice(0, 2), oid.slice(2));
  put(s.own, 'moi.txt', text);
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, zlib.deflateSync(`blob 3\0giả`.normalize()));
  const r = await s.drop();
  assert.ok(['apart-mark', 'apart-fail'].includes(r.code), JSON.stringify(r));
  assert.equal(fs.readFileSync(path.join(s.own, 'moi.txt'), 'utf8'), text);
  assert.equal(git(s.repo, 'rev-parse', 'deskpocket/viec'), git(s.repo, 'rev-parse', 'main'), 'nhánh chưa dời');
});

it('D3: HEAD rời nhánh, hay ở nhánh của người dùng: vào nhánh mới', async (t) => {
  for (const [name, f, branch] of [['rời nhánh', (s) => { git(s.own, 'checkout', '-q', '--detach'); put(s.own, 'x.txt', '1'); commit(s.own); }], ['nhánh của người dùng', (s) => git(s.own, 'switch', '-qc', 'cua-toi'), 'cua-toi']]) await t.test(name, async () => {
    const s = await pair(); f(s); put(s.own, 'a.txt', 'dở\n');
    const was = git(s.own, 'rev-parse', 'HEAD');
    const r = await s.drop();
    assert.equal(r.kept, 'deskpocket/giu-' + s.name, JSON.stringify(r));
    gone(s, ['deskpocket/viec', r.kept, ...(branch ? [branch] : [])]);
    assert.equal(s.show('a.txt', r.kept), 'dở'); assert.equal(git(s.repo, 'rev-parse', r.kept + '^'), was);
    if (branch) assert.equal(git(s.repo, 'rev-parse', branch), was);
  });
});

it('D4: đang gộp hay cherry-pick dở', async () => {
  const s = await pair(); put(s.own, 'a.txt', 'b\n'); const c = commit(s.own);
  git(s.own, 'reset', '-q', '--hard', 'HEAD^'); put(s.own, 'a.txt', 'c\n'); commit(s.own);
  assert.throws(() => git(s.own, 'cherry-pick', c));
  await stays(s, 'apart-mid');
});

it('D5, D6: repo lồng, submodule đã và chưa lấy về', async () => {
  const sub = set({ name: 'trong' });
  const make = () => pair({ 'a.txt': 'a\n' }, { before: (s) => git(s.repo, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', sub.repo, 'sub') });
  const a = await make(); assert.deepEqual(fs.readdirSync(path.join(a.own, 'sub')), []);
  put(a.own, 'a.txt', 'b\n');
  assert.equal((await a.drop()).kept, 'deskpocket/viec'); gone(a, ['deskpocket/viec']);
  assert.match(git(a.repo, 'ls-tree', 'deskpocket/viec', 'sub'), /^160000/);
  const b = await make(); git(b.own, '-c', 'protocol.file.allow=always', 'submodule', 'update', '-q', '--init');
  await stays(b, 'apart-nested');
  const c = await pair(); git(c.own, 'init', '-q', 'trong'); put(c.own, 'trong/x.txt');
  await stays(c, 'apart-nested', ['trong/']);
});

it('D7: có thêm file bị bỏ qua sau khi xem danh sách, hay không gửi mã đã xem', async () => {
  const s = await pair({ 'a.txt': 'a\n', '.gitignore': '.env*\nnm/\n*.o\n' }); put(s.own, '.env', '1'); put(s.own, 'nm/x/y.js'); put(s.own, 'src/a.o'); put(s.own, 'src/a.c'); put(s.own, 'lib/b.o');
  const { seen, hidden } = await s.row(); assert.deepEqual(hidden, { files: ['.env', 'lib/', 'nm/', 'src/a.o'], more: 0 });
  await stays(s, 'apart-more', undefined, { seen: undefined }); await stays(s, 'apart-more', undefined, { seen: 'x' });
  put(s.own, '.env.local', '2'); await stays(s, 'apart-more', undefined, { seen });
  rm(path.join(s.own, '.env.local')); rm(path.join(s.own, '.env')); // bớt đi thì được
  assert.equal((await s.drop({ seen })).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
  assert.equal(s.show('src/a.c'), 'src/a.c');
});

it('D8: đã git add một bản rồi sửa tiếp, hay git add -f một file bị bỏ qua', async () => {
  const s = await pair({ 'a.txt': 'a\n', '.gitignore': '*.log\n' });
  put(s.own, 'a.txt', 'bản đã add\n'); put(s.own, 'chi-add.txt', 'chỉ có ở index\n'); put(s.own, 'x.log', 'nhật ký\n'); git(s.own, 'add', '-A'); git(s.own, 'add', '-f', 'x.log');
  put(s.own, 'a.txt', 'bản sau\n'); rm(path.join(s.own, 'chi-add.txt'));
  assert.equal((await s.drop()).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
  assert.equal(s.show('a.txt'), 'bản sau'); assert.equal(s.show('x.log'), 'nhật ký');
  assert.equal(s.show('a.txt', 'deskpocket/viec^'), 'bản đã add'); assert.equal(s.show('chi-add.txt', 'deskpocket/viec^'), 'chỉ có ở index'); assert.throws(() => s.show('chi-add.txt'));
});

it('D9: git không nhận đúng byte trên đĩa: chỉ khác kiểu xuống dòng thì được, khác hơn thì từ chối', async () => {
  const s = await pair({ 'a.txt': 'a\n', '.gitattributes': '*.txt text\n*.u16 text working-tree-encoding=UTF-16\n' });
  put(s.own, 'a.txt', 'dòng\r\nhai\r\n');
  assert.equal((await s.drop()).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']); assert.equal(s.show('a.txt'), 'dòng\nhai');
  if (WIN) return; // bộ lọc của máy ở đó chạy qua `sh` của Git, đã có ca riêng ở bring.test.mjs
  const b = await pair({ 'a.txt': 'a\n', '.gitattributes': '*.nb filter=luoc\n' }), rc = path.join(process.env.HOME, '.gitconfig');
  try {
    git(b.repo, 'config', '--global', 'filter.luoc.clean', 'grep -v KET-QUA');
    put(b.own, 'x.nb', 'code\nKET-QUA 42\n');
    const r = await b.drop(); // macOS: sandbox không cho chạy bộ lọc
    assert.ok(['apart-lossy', 'apart-filter'].includes(r.code), JSON.stringify(r)); if (!BOX) assert.deepEqual(r.files, ['x.nb']);
    assert.equal(fs.readFileSync(path.join(b.own, 'x.nb'), 'utf8'), 'code\nKET-QUA 42\n');
  } finally { fs.rmSync(rc, { force: true }); }
});

it('D10, D11: nhánh đã gộp thì mất, đang được đứng hay đã gói thì còn', async (t) => {
  const work = async () => { const s = await pair(); put(s.own, 'a.txt', 'b\n'); commit(s.own); return s; };
  await t.test('gộp thẳng', async () => { const s = await work(); git(s.repo, 'merge', '-q', '--ff-only', 'deskpocket/viec'); assert.deepEqual(await s.drop(), { kept: null, did: true }); gone(s, []); });
  await t.test('gộp có commit gộp, rồi đi tiếp', async () => { const s = await work(); put(s.repo, 'm.txt'); commit(s.repo); git(s.repo, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'merge', '-q', '--no-ff', '-m', 'g', 'deskpocket/viec'); put(s.repo, 'n.txt'); commit(s.repo); assert.deepEqual(await s.drop(), { kept: null, did: true }); gone(s, []); });
  await t.test('chưa gộp', async () => { const s = await work(); assert.equal((await s.drop()).kept, 'deskpocket/viec'); });
  await t.test('gộp rồi mà còn phần chưa commit', async () => { const s = await work(); git(s.repo, 'merge', '-q', 'deskpocket/viec'); put(s.own, 'a.txt', 'c\n'); assert.equal((await s.drop()).kept, 'deskpocket/viec'); assert.equal(s.show('a.txt'), 'c'); });
  await t.test('thư mục chính đang đứng ở nhánh đó', async () => { const s = await work(); git(s.own, 'checkout', '-q', '--detach'); git(s.repo, 'switch', '-q', 'deskpocket/viec'); assert.equal((await s.drop()).did, true); assert.ok(!has(s.own)); assert.equal(git(s.repo, 'symbolic-ref', 'HEAD'), 'refs/heads/deskpocket/viec'); assert.equal(git(s.repo, 'status', '--porcelain'), ''); });
  await t.test('hai nơi cùng đứng ở nhánh đã gộp', async () => { const s = await work(); git(s.repo, 'checkout', '-q', '--ignore-other-worktrees', 'deskpocket/viec'); assert.equal((await s.drop()).kept, 'deskpocket/viec'); assert.ok(!has(s.own)); assert.equal(git(s.repo, 'rev-parse', 'HEAD'), git(s.repo, 'rev-parse', 'deskpocket/viec')); });
  await t.test('gói rồi mới có commit', async () => { const s = await pair(); git(s.repo, 'pack-refs', '--all'); put(s.own, 'a.txt', 'b\n'); commit(s.own); git(s.repo, 'merge', '-q', 'deskpocket/viec'); const top = git(s.repo, 'rev-parse', 'HEAD'); assert.equal((await s.drop()).kept, 'deskpocket/viec'); assert.equal(git(s.repo, 'rev-parse', 'deskpocket/viec'), top); });
  await t.test('đã gói', async () => { const s = await work(); git(s.repo, 'merge', '-q', 'deskpocket/viec'); git(s.repo, 'pack-refs', '--all'); const packed = () => fs.readFileSync(path.join(s.repo, '.git', 'packed-refs'), 'utf8').split('\n').filter((l) => !WIN || !l.includes(' refs/deskpocket/')), p = packed(); assert.equal((await s.drop()).kept, 'deskpocket/viec'); assert.ok(!has(s.own)); assert.deepEqual(packed(), p); }); // Windows không có sandbox: git gỡ được mốc của DeskPocket khỏi file này, dòng khác thì nguyên
});

it('D12: graft hay object giả làm nhánh trông như đã gộp', async () => {
  const s = await pair(); put(s.own, 'a.txt', 'việc\n'); const c = commit(s.own); put(s.repo, 'm.txt'); const m = commit(s.repo);
  put(s.repo, '.git/info/grafts', `${m} ${c}\n`);
  assert.equal((await s.drop()).kept, 'deskpocket/viec'); assert.ok(!has(s.own));
  const b = await pair(); put(b.own, 'a.txt', 'việc\n'); const c2 = commit(b.own); put(b.repo, 'm.txt'); const m2 = commit(b.repo);
  const body = git(b.repo, 'cat-file', 'commit', m2).replace(/^parent .*$/m, 'parent ' + c2) + '\n', f = path.join(b.repo, '.git', 'objects', m2.slice(0, 2), m2.slice(2));
  fs.chmodSync(f, 0o644); fs.writeFileSync(f, zlib.deflateSync(`commit ${Buffer.byteLength(body)}\0${body}`));
  const r = await b.drop(); assert.equal(r.kept, 'deskpocket/viec', JSON.stringify(r)); assert.equal(b.show('a.txt'), 'việc');
});

// D21–D60: từ sáu lượt review độc lập 30/12
const admin = (s) => git(s.own, 'rev-parse', '--absolute-git-dir'), ME = ['-c', 'user.name=a', '-c', 'user.email=a@b.c'];
it('D21, D37: symlink đặt sẵn, hay cả `.git/worktrees/<x>` bị tráo thành symlink: daemon không ghi gì ở đó', posix, async () => {
  const s = await pair(), out = path.join(s.box, 'ngoai'), at = admin(s), index = fs.readFileSync(path.join(at, 'index')), real = {}, bad = []; put(out, 'index', 'của người dùng'); put(s.own, 'a.txt', 'b\n');
  for (const f of ['index.dp-' + process.pid, 'index.lock']) fs.symlinkSync(path.join(out, 'index'), path.join(at, f));
  for (const f of ['copyFileSync', 'writeFileSync', 'renameSync']) { real[f] = fs[f]; fs[f] = (...a) => { const to = String(a[f === 'writeFileSync' ? 0 : 1]); if (path.dirname(to) === at) bad.push([f, to]); return real[f](...a); }; }
  fs.chmodSync(s.own, 0o555); try { assert.equal((await s.drop()).code, 'apart-fail'); } finally { fs.chmodSync(s.own, 0o755); }
  assert.deepEqual(fs.readFileSync(path.join(at, 'index')), index);
  try { assert.equal((await s.drop()).kept, 'deskpocket/viec'); } finally { Object.assign(fs, real); }
  assert.deepEqual(bad, []); assert.equal(fs.readFileSync(path.join(out, 'index'), 'utf8'), 'của người dùng'); assert.equal(s.show('a.txt'), 'b');
});

it('D22: phần cất tạm của một lần gộp, ref riêng của worktree, commit rồi reset: không mất lặng lẽ', async (t) => {
  await t.test('MERGE_AUTOSTASH', async () => {
    const s = await pair({ 'a.txt': 'a\n', 'b.txt': 'b\n' }); git(s.own, 'switch', '-qc', 'x'); put(s.own, 'a.txt', 'x\n'); commit(s.own); git(s.own, 'switch', '-q', 'deskpocket/viec'); put(s.own, 'a.txt', 'y\n'); commit(s.own); put(s.own, 'b.txt', 'chưa commit\n');
    assert.throws(() => git(s.own, ...ME, 'merge', '--squash', '--autostash', 'x')); assert.ok(has(path.join(admin(s), 'MERGE_AUTOSTASH')));
    await stays(s, 'apart-mid');
  });
  await t.test('refs/worktree', async () => {
    const s = await pair(), was = git(s.own, 'rev-parse', 'HEAD'); put(s.own, 'a.txt', 'riêng\n'); commit(s.own); git(s.own, 'update-ref', 'refs/worktree/giu', 'HEAD'); git(s.own, 'reset', '-q', '--hard', was);
    await stays(s, 'apart-mid'); await stays(s, 'apart-mid', undefined, { auto: true });
  });
  await t.test('commit rồi reset: không tự xóa', async () => {
    const s = await pair(), was = git(s.own, 'rev-parse', 'HEAD'); put(s.own, 'a.txt', 'riêng\n'); commit(s.own); git(s.own, 'reset', '-q', '--hard', was);
    assert.deepEqual(await s.drop({ auto: true }), { kept: null, did: false }); assert.ok(has(s.own));
  });
  await t.test('không có nhật ký: không biết, nên không tự xóa', async () => {
    const s = await pair(undefined, { conf: [['core.logAllRefUpdates', 'false']] }), was = git(s.own, 'rev-parse', 'HEAD'); rm(path.join(admin(s), 'logs')); put(s.own, 'a.txt', 'riêng\n'); commit(s.own); git(s.own, 'reset', '-q', '--hard', was);
    assert.deepEqual(await s.drop({ auto: true }), { kept: null, did: false }); assert.equal((await s.drop()).did, true);
  });
});

it('D23: ảnh bị `* text` lược mất byte: từ chối, bản đúng trên đĩa còn nguyên', async () => {
  const s = await pair({ 'a.txt': 'a\n', '.gitattributes': '* text eol=lf\n' }), png = Buffer.from('89504e470d0a1a0a0000000d49484452ff0d0a00aa', 'hex'); fs.writeFileSync(path.join(s.own, 'anh.png'), png); put(s.own, 'crlf.txt', 'a\r\nb\r\n');
  await stays(s, 'apart-lossy', ['anh.png']); assert.ok(fs.readFileSync(path.join(s.own, 'anh.png')).equals(png));
});

it('D24: người dùng đã `git worktree lock`: không xóa, cũng không tự xóa', async () => {
  const s = await pair(); git(s.repo, 'worktree', 'lock', s.own);
  await stays(s, 'apart-locked', undefined, { auto: true }); await stays(s, 'apart-locked');
  git(s.repo, 'worktree', 'unlock', s.own); assert.equal((await s.drop()).did, true);
});

it('D25: `.git` của bản riêng bị trỏ sang một bản clone khác: từ chối, clone không bị ghi', async () => {
  const s = await pair(), clone = path.join(s.box, 'clone'), evil = path.join(s.box, 'evil'); git(s.box, 'clone', '-q', s.repo, clone); put(s.own, 'a.txt', 'việc quý\n');
  const was = refs(clone); put(evil, 'gitdir', path.join(s.own, '.git') + '\n'); put(evil, 'commondir', path.join(clone, '.git') + '\n'); put(evil, 'HEAD', git(s.repo, 'rev-parse', 'HEAD') + '\n'); fs.rmSync(path.join(s.own, '.git')); put(s.own, '.git', `gitdir: ${evil}\n`);
  assert.equal((await s.row()).no, 'apart-other'); assert.equal((await s.drop()).code, 'apart-other');
  assert.equal(fs.readFileSync(path.join(s.own, 'a.txt'), 'utf8'), 'việc quý\n'); assert.equal(refs(clone), was);
});

it('D31: bản riêng tạo từ một worktree khác, worktree đó đã gỡ: vẫn xóa được, tự xóa cũng được', async () => {
  for (const auto of [true, false]) {
    const s = set({ files: ['a.txt'] }), wt = path.join(s.box, 'wt'); git(s.repo, 'worktree', 'add', '-q', '-b', 'khac', wt);
    const a = await s.apart.create(wt, 'việc'), own = path.basename(a.cwd); assert.ok(a.cwd, JSON.stringify(a)); git(s.repo, 'worktree', 'remove', wt); if (!auto) put(a.cwd, 'a.txt', 'việc quý\n');
    const r = (await s.apart.list()).find((r) => r.own === own); assert.equal(r.no, undefined);
    assert.equal((await s.apart.drop(own, { ready, seen: r.seen, auto })).did, true); assert.ok(!has(a.cwd));
    if (!auto) assert.equal(git(s.repo, 'show', 'deskpocket/viec:a.txt'), 'việc quý');
  }
});

it('D26, D27: bỏ qua bằng `.git/info/exclude`; thư mục vừa bỏ theo dõi: vẫn xóa được, đúng phần đã nói', async () => {
  const s = await pair(); put(s.repo, '.git/info/exclude', 'ghi-chu.txt\n'); put(s.own, 'ghi-chu.txt');
  assert.deepEqual((await s.row()).hidden.files, ['ghi-chu.txt']); assert.equal((await s.drop()).did, true); gone(s, []);
  const b = await pair({ 'a.txt': 'a\n', 'build/a.js': '1' }); put(b.own, '.gitignore', 'build/\n'); git(b.own, 'rm', '-rq', '--cached', 'build'); put(b.own, 'build/b.js', '2');
  assert.deepEqual((await b.row()).hidden.files, ['build/']); assert.deepEqual(await b.drop(), { kept: 'deskpocket/viec', did: true }); gone(b, ['deskpocket/viec']);
});

it('D28: symlink có trong repo: xóa được ngay lần đầu, nhánh không mang commit thừa', async (t) => {
  let s; try { s = await pair({ 'a.txt': 'a\n', 'd/x.txt': 'x' }, { conf: [['core.symlinks', 'true']], before: (s) => { fs.symlinkSync('a.txt', path.join(s.repo, 'lk'), 'file'); fs.symlinkSync('d', path.join(s.repo, 'ld'), 'dir'); } }); } catch (e) { if (e.code === 'EPERM') return t.skip('máy này không cho tạo symlink'); throw e; }
  assert.ok(fs.lstatSync(path.join(s.own, 'lk')).isSymbolicLink()); const was = git(s.own, 'rev-parse', 'HEAD'); assert.ok(has(path.join(s.repo, 'd/x.txt')));
  put(s.own, 'a.txt', 'b\n'); assert.equal((await s.drop()).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
  assert.equal(git(s.repo, 'diff', '--name-only', was, 'deskpocket/viec'), 'a.txt');
});

it('D29: worktree khác nằm trong thư mục bị bỏ qua (`.claude/worktrees/…`): từ chối, nêu tên', async () => {
  const s = await pair({ 'a.txt': 'a\n', '.gitignore': '.claude/\n' }), con = path.join(s.own, '.claude', 'worktrees', 'trong'); git(s.own, 'worktree', 'add', '-q', '--detach', con); put(con, 'quy.txt');
  assert.deepEqual((await s.row()).nested, ['.claude/worktrees/trong/']); await stays(s, 'apart-nested', ['.claude/worktrees/trong/']); assert.ok(has(path.join(con, 'quy.txt')));
});

it('D30: thư mục đã git add rồi được thay bằng symlink; kho `reftable`', posix, async (t) => {
  await t.test('symlink', async () => {
    const s = await pair(); put(s.own, 'd/x', '1'); git(s.own, 'add', '-A'); fs.renameSync(path.join(s.own, 'd'), path.join(s.own, 'e')); fs.symlinkSync('e', path.join(s.own, 'd')); put(s.own, 'e/x', '2');
    assert.equal((await s.drop()).kept, 'deskpocket/viec'); assert.equal(s.show('e/x'), '2'); assert.equal(s.show('d/x', 'deskpocket/viec~1'), '1');
  });
  await t.test('reftable', async (t) => {
    const make = async () => pair(undefined, { before: (s) => { rm(path.join(s.repo, '.git')); git(s.repo, 'init', '-q', '-b', 'main', '--ref-format=reftable'); } });
    let s; try { s = await make(); } catch (e) { if (/ref-format/.test(String(e.stderr ?? e))) return t.skip('git cũ'); throw e; }
    assert.equal((await s.row()).branch, 'deskpocket/viec'); assert.deepEqual(await s.drop({ auto: true }), { kept: null, did: false });
    put(s.own, 'a.txt', 'b\n'); const c = commit(s.own); git(s.own, 'reset', '-q', '--hard', 'HEAD^'); put(s.own, 'a.txt', 'c\n'); commit(s.own); assert.throws(() => git(s.own, ...ME, 'cherry-pick', c ?? 'HEAD@{2}'));
    assert.equal((await s.drop()).code, 'apart-mid'); assert.ok(has(s.own));
  });
});

it('D13: symlink và junction dẫn ra ngoài: chỉ liên kết mất', async () => {
  const s = await pair({ 'a.txt': 'a\n', '.gitignore': 'nm\n' }), out = path.join(s.box, 'ngoai'); put(out, 'trong/x.txt', 'của người dùng'); fs.writeFileSync(path.join(out, 'y.txt'), 'y');
  fs.symlinkSync(out, path.join(s.own, 'nm'), 'junction');
  if (!WIN) { fs.symlinkSync(out, path.join(s.own, 'ra'), 'dir'); fs.symlinkSync(path.join(out, 'y.txt'), path.join(s.own, 'y')); }
  assert.equal((await s.drop()).did, true); gone(s, WIN ? [] : ['deskpocket/viec']);
  assert.equal(fs.readFileSync(path.join(out, 'trong/x.txt'), 'utf8'), 'của người dùng'); assert.ok(has(path.join(out, 'y.txt')));
});

it('D15, K4: đang có lần đưa về dở, của nó hay của repo', async () => {
  const s = await pair(); put(s.own, 'a.txt', 'b\n'); keep(s, 'cũ');
  const other = await s.apart.create(s.repo, 'khác'), kho = await s.row();
  for (const [own, code] of [[s.name, 'apart-half'], [path.basename(other.cwd), 'apart-half']]) {
    const book = path.join(s.root, `.giu-99999998-abcdefabcdef-${own}`); put(book, 'old/a.txt', 'file của người dùng');
    await stays(s, code);
    const r = await s.apart.clear(s.name, kho.old);
    if (own === s.name) { assert.equal(r.code, 'apart-half'); assert.ok(has(s.cu)); } else assert.equal(r.at, s.cu);
    rm(book);
  }
  const book = path.join(s.root, `.giu-${process.ppid}-abcdefabcdef-${s.name}`); fs.mkdirSync(book); fs.writeFileSync(path.join(book, 'so.json'), '{}'); // daemon khác còn đang tráo
  await stays(s, 'apart-wait');
});

it('D16: daemon chết ở từng bước, mở lại thì làm nốt', async (t) => {
  const start = async () => { const s = await pair(); put(s.own, 'a.txt', 'việc\n'); put(s.own, 'moi.txt', 'mới\n'); return s; };
  const at = async (s) => { // như thể chết ngay sau khi ghi `leaving`
    const adm = git(s.own, 'rev-parse', '--absolute-git-dir').replaceAll('/', path.sep); commit(s.own);
    const t = JSON.parse(fs.readFileSync(s.moc, 'utf8')); fs.writeFileSync(s.moc, JSON.stringify({ ...t, leaving: { git: adm, commit: git(s.own, 'rev-parse', 'HEAD'), ref: 'refs/heads/deskpocket/viec' } }));
  };
  await t.test('trước khi xóa file nào', async () => {
    const s = await start(); await at(s); const x = s.again(); await x.resume();
    assert.ok(has(path.join(s.own, 'moi.txt'))); assert.equal((await s.row(x)).state, 'rest'); assert.equal(x.leaving(s.own), 'rest', 'card ở đó chỉ để xem');
    const tip = git(s.repo, 'rev-parse', 'deskpocket/viec');
    assert.equal((await s.drop({}, x)).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']); assert.equal(git(s.repo, 'rev-parse', 'deskpocket/viec'), tip, 'không commit thêm');
  });
  await t.test('giữa lúc xóa: đã mất một phần, cả .git', async () => {
    const s = await start(); await at(s); rm(path.join(s.own, 'a.txt')); rm(path.join(s.own, '.git')); const x = s.again(); await x.resume();
    assert.ok(has(path.join(s.own, 'moi.txt'))); assert.equal((await s.row(x)).state, 'rest');
    assert.equal((await s.drop({}, x)).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']); assert.equal(s.show('a.txt'), 'việc', 'nhánh vẫn đủ file');
  });
  await t.test('giữa lúc xóa, rồi ai đó viết thêm', async () => {
    const s = await start(); await at(s); rm(path.join(s.own, 'a.txt')); put(s.own, 'sau.txt', 'viết sau'); const x = s.again(); await x.resume();
    assert.deepEqual(await s.drop({}, x), { code: 'apart-new', files: ['sau.txt'] }); assert.equal(fs.readFileSync(path.join(s.own, 'sau.txt'), 'utf8'), 'viết sau');
    rm(path.join(s.own, 'sau.txt')); assert.equal((await s.drop({}, x)).kept, 'deskpocket/viec'); assert.equal(s.show('a.txt'), 'việc'); gone(s, ['deskpocket/viec']);
  });
  await t.test('còn thư mục rỗng', async () => { const s = await start(); await at(s); for (const n of fs.readdirSync(s.own)) rm(path.join(s.own, n)); await s.again().resume(); gone(s, ['deskpocket/viec']); });
  await t.test('thư mục đã mất', async () => { const s = await start(); await at(s); rm(s.own); const x = s.again(); assert.deepEqual(await x.list(), []); await x.resume(); gone(s, ['deskpocket/viec']); assert.equal(s.show('moi.txt'), 'mới'); });
  await t.test('nhánh đã gộp', async () => { const s = await start(); await at(s); rm(s.own); git(s.repo, 'merge', '-q', 'deskpocket/viec'); await s.again().resume(); gone(s, []); });
  await t.test('Windows: đang thử đổi tên', async () => { const s = await start(); fs.renameSync(s.own, path.join(s.root, '.xoa-' + s.name)); await s.again().resume(); assert.ok(has(path.join(s.own, 'moi.txt'))); });
});

it('D18: repo gốc đã mất hay dời đi', async () => {
  const s = await pair(); put(s.own, 'a.txt', 'b\n'); fs.renameSync(s.repo, s.repo + '-moi');
  assert.equal((await s.row()).state, 'lost'); assert.equal((await s.apart.drop(s.name, { ready, seen: '' })).code, 'apart-gone');
  assert.equal(fs.readFileSync(path.join(s.own, 'a.txt'), 'utf8'), 'b\n'); assert.equal(s.apart.place(s.name, false), s.own);
});

it('D19: thư mục chính đã commit --amend, bản riêng chưa đụng gì', async () => {
  const s = await pair(); put(s.repo, 'a.txt', 'khác\n'); git(s.repo, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qa', '--amend', '-m', 'y');
  assert.deepEqual(await s.drop({ auto: true }), { kept: 'deskpocket/viec', did: true }); gone(s, ['deskpocket/viec']);
});

it('D20: Windows, có chương trình đang đứng trong đó: từ chối trước khi xóa file nào', { skip: !WIN && 'chỉ Windows' }, async () => {
  const { spawn } = await import('node:child_process');
  const s = await pair(); put(s.own, 'a.txt', 'b\n'); fs.mkdirSync(path.join(s.own, 'd'));
  const c = spawn('cmd.exe', ['/k'], { cwd: path.join(s.own, 'd'), stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  try { await new Promise((ok) => setTimeout(ok, 500)); await stays(s, 'apart-held'); } finally { await new Promise((ok) => { c.once('close', ok); c.stdin.end('exit\r\n'); }); }
  assert.equal((await s.drop()).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
});

it('D38: git không xóa được gì: nhánh, HEAD, index như trước lúc bấm; bấm lại thì xóa được, không thừa nhánh', posix, async (t) => {
  for (const [name, before, kept] of [['ở nhánh của nó', () => {}, 'deskpocket/viec'], ['HEAD rời, có commit bỏ lại', (s) => { git(s.own, 'checkout', '-q', '--detach'); put(s.own, 'bo.txt'); commit(s.own); git(s.own, 'reset', '-q', '--hard', 'HEAD^'); }, null]]) await t.test(name, async () => {
    const s = await pair(); before(s); put(s.own, 'a.txt', 'b\n'); put(s.own, 'them.txt'); git(s.own, 'add', 'them.txt');
    const look = () => [refs(s.repo), git(s.repo, 'for-each-ref', '--format=%(objectname)', 'refs/heads'), git(s.own, 'rev-parse', 'HEAD'), git(s.own, 'status', '--porcelain')], was = look();
    fs.chmodSync(s.own, 0o555); // không xóa được gì ở tầng ngoài
    try { assert.equal((await s.drop()).code, 'apart-fail'); } finally { fs.chmodSync(s.own, 0o755); }
    assert.deepEqual(look(), was); assert.equal((await s.row()).state, 'ok'); assert.equal(s.apart.leaving(s.own), null);
    const r = await s.drop(), giu = 'deskpocket/giu-' + s.name; assert.deepEqual(r, kept ? { kept, did: true } : { kept: giu, also: giu + '-2', did: true });
    gone(s, kept ? [kept] : [giu, giu + '-2', 'deskpocket/viec']); assert.equal(s.show('a.txt', r.kept), 'b');
  });
});

it('D39: thư mục đã mất mà dọn chỗ ghi nhận hỏng: là đã xóa, lần mở sau dọn nốt', posix, async () => {
  const s = await pair(), real = fs.renameSync; put(s.own, 'a.txt', 'b\n');
  fs.renameSync = (a, b) => { if (path.basename(b) === 'bo') throw Object.assign(new Error('EIO'), { code: 'EIO' }); return real(a, b); };
  try { assert.deepEqual(await s.drop(), { kept: 'deskpocket/viec', did: true }); } finally { fs.renameSync = real; }
  assert.ok(!has(s.own)); assert.ok(has(s.moc)); assert.equal(s.show('a.txt'), 'b'); assert.deepEqual(await s.apart.list(), []);
  await s.again().resume(); gone(s, ['deskpocket/viec']);
});

it('D32, D33, D34: thư mục chính không đứng ở một nhánh khác, hay đang làm dở: nhánh ở lại', async (t) => {
  const work = async () => { const s = await pair(); put(s.own, 'a.txt', 'việc\n'); return { ...s, c: commit(s.own) }; };
  const stay = async (s) => { assert.deepEqual(await s.drop(), { kept: 'deskpocket/viec', did: true }); assert.ok(!has(s.own)); assert.equal(git(s.repo, 'rev-parse', 'deskpocket/viec'), s.c); };
  const fails = (s, ...a) => assert.throws(() => git(s.repo, ...ME, ...a));
  await t.test('HEAD rời đúng ở đó', async () => { const s = await work(); git(s.repo, 'checkout', '-q', '--detach', 'deskpocket/viec'); await stay(s); git(s.repo, 'switch', '-q', 'main'); assert.equal(git(s.repo, 'fsck', '--no-reflogs', '--unreachable'), ''); });
  await t.test('rebase vướng rồi hủy', async () => { const s = await work(); put(s.repo, 'a.txt', 'của tôi\n'); commit(s.repo); fails(s, 'rebase', 'deskpocket/viec'); await stay(s); git(s.repo, 'rebase', '--abort'); assert.equal(git(s.repo, 'rev-parse', 'deskpocket/viec'), s.c); });
  await t.test('đã gộp, mà đang cherry-pick dở', async () => { const s = await work(); git(s.repo, 'switch', '-qc', 'x'); put(s.repo, 'a.txt', 'x\n'); commit(s.repo); git(s.repo, 'switch', '-q', 'main'); git(s.repo, 'merge', '-q', 'deskpocket/viec'); fails(s, 'cherry-pick', 'x'); await stay(s); });
  await t.test('đã gộp, mà đang bisect', async () => { const s = await work(); git(s.repo, 'merge', '-q', 'deskpocket/viec'); git(s.repo, 'bisect', 'start', '--no-checkout'); await stay(s); });
  await t.test('nhánh đang đứng chỉ là ref trỏ tới nó', async () => { const s = await work(); git(s.repo, 'symbolic-ref', 'refs/heads/bi-danh', 'refs/heads/deskpocket/viec'); fs.writeFileSync(path.join(s.repo, '.git', 'HEAD'), 'ref: refs/heads/bi-danh\n'); await stay(s); });
});

it('D35: commit chỉ còn trong nhật ký của bản riêng thì có một nhánh giữ', async (t) => {
  const inside = (s, ref, c) => git(s.repo, 'merge-base', '--is-ancestor', c, ref) === '', only = async (s, lost, kept = null) => {
    const r = await s.drop(), also = 'deskpocket/giu-' + s.name; assert.deepEqual(r, { kept, also, did: true }, JSON.stringify(r));
    for (const c of lost) assert.ok(inside(s, also, c)); gone(s, [also, ...(kept ? [kept] : [])].filter(Boolean));
  };
  await t.test('commit lúc HEAD rời', async () => { const s = await pair(); git(s.own, 'checkout', '-q', '--detach'); put(s.own, 'q.txt'); const c = commit(s.own); git(s.own, 'switch', '-q', 'deskpocket/viec'); await only(s, [c]); assert.equal(git(s.repo, 'rev-parse', 'deskpocket/giu-' + s.name), c); });
  await t.test('nhiều đỉnh: --amend rồi reset', async () => {
    const s = await pair(); put(s.own, 'a.txt', '1\n'); const a = commit(s.own); put(s.own, 'a.txt', '2\n'); git(s.own, ...ME, 'commit', '-qa', '--amend', '-m', 'y'); const b = git(s.own, 'rev-parse', 'HEAD'); git(s.own, 'reset', '-q', '--hard', 'HEAD^');
    put(s.own, 'a.txt', '3\n'); commit(s.own); await only(s, [a, b], 'deskpocket/viec'); assert.equal(s.show('a.txt'), '3');
  });
  await t.test('đã ở một nhánh khác', async () => { const s = await pair(); git(s.own, 'checkout', '-q', '--detach'); put(s.own, 'q.txt'); commit(s.own); git(s.own, 'branch', 'khac'); git(s.own, 'switch', '-q', 'deskpocket/viec'); assert.deepEqual(await s.drop(), { kept: null, did: true }); gone(s, ['khac']); });
  await t.test('nhật ký nhắc tới commit không còn trong kho', async () => { const s = await pair(); fs.appendFileSync(path.join(admin(s), 'logs', 'HEAD'), `${git(s.own, 'rev-parse', 'HEAD')} ${'ab'.repeat(20)} a <a@b.c> 1 +0000\tx\n`); assert.deepEqual(await s.drop(), { kept: null, did: true }); });
  await t.test('kho reftable', async (t) => {
    const s = set({ files: [] }); try { rm(path.join(s.repo, '.git')); git(s.repo, 'init', '-q', '-b', 'main', '--ref-format=reftable'); } catch { return t.skip('git cũ'); }
    put(s.repo, 'a.txt'); commit(s.repo); const own = (await s.apart.create(s.repo, 'việc')).cwd, name = path.basename(own); git(own, 'checkout', '-q', '--detach'); put(own, 'q.txt'); const c = commit(own); git(own, 'switch', '-q', 'deskpocket/viec');
    assert.equal((await s.apart.drop(name, { ready, seen: (await s.apart.list())[0].seen })).also, 'deskpocket/giu-' + name); assert.equal(git(s.repo, 'rev-parse', 'deskpocket/giu-' + name), c);
  });
});

it('D36: repo git độc lập trong thư mục bị bỏ qua: nêu tên trước khi xóa, có thêm thì hỏi lại', async () => {
  const s = await pair({ 'a.txt': 'a\n', '.gitignore': 'vendor/\n' }); put(s.own, 'vendor/x/y.txt'); git(s.own, 'init', '-q', 'vendor/sau/lib'); git(s.own, 'init', '-q', '--bare', 'vendor/tran.git'); fs.symlinkSync(s.repo, path.join(s.own, 'vendor', 'noi'), 'junction');
  const r = await s.row(); assert.deepEqual([r.nested, r.hidden.files, r.repos, r.cut], [[], ['vendor/'], { files: ['vendor/sau/lib/', 'vendor/tran.git/'], more: 0 }, false]);
  git(s.own, 'init', '-q', 'vendor/moi'); await stays(s, 'apart-more', undefined, { seen: r.seen });
  assert.equal((await s.drop()).did, true); assert.ok(!has(s.own)); assert.ok(has(path.join(s.repo, 'a.txt')), 'không đi theo liên kết');
});

it('D41: tên không phải chuỗi thì không lọt qua lệnh nào', async () => {
  const s = await pair(); keep(s, 'cũ'); const { old, seen } = await s.row();
  assert.equal((await s.apart.drop([s.name], { ready, seen })).code, 'apart-gone'); assert.equal((await s.apart.clear([s.name], old)).code, 'apart-gone'); assert.equal(s.apart.place([s.name], true), null); assert.equal(s.apart.place([s.name], false), null);
  assert.ok(has(s.own)); assert.ok(has(s.cu));
});

it('D42: bản riêng còn nằm ở `.xoa-…`: vẫn trong danh sách, xem lại thì về chỗ cũ', async () => {
  const s = await pair(), real = fs.renameSync, aside = path.join(s.root, '.xoa-' + s.name); put(s.own, 'a.txt', 'b\n');
  fs.renameSync = (a, b) => { if (b === s.own) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return real(a, b); };
  try {
    if (WIN) { const r = await s.drop(); assert.deepEqual([r.code, r.files], ['apart-aside', [aside]]); } else real(s.own, aside);
    const r = await s.row(); assert.equal(r.state, 'aside'); assert.equal(r.repo, s.repo); assert.equal(s.apart.place(s.name, false), aside); assert.equal((await s.apart.drop(s.name, { ready, seen: '' })).code, 'apart-aside');
  } finally { fs.renameSync = real; }
  assert.equal((await s.row()).state, 'ok'); assert.ok(!has(aside)); assert.equal(fs.readFileSync(path.join(s.own, 'a.txt'), 'utf8'), 'b\n'); assert.equal((await s.drop()).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
});

/** Tên các mục của `d`, theo thứ tự hệ file liệt kê: cũng là thứ tự `git` xóa. `readdirSync` thì xếp lại theo tên. */
const onDisk = (d) => { const all = [], h = fs.opendirSync(d); for (let e; (e = h.readSync());) all.push(e.name); h.closeSync(); return all; };
/** Chạy `f` khi `d` không xóa được: Unix thì thu quyền ghi, Windows thì có tiến trình (chính nó) vào đứng ở đó ngay sau lần thử đổi tên. */
async function jam(d, own, f) {
  if (!WIN) { fs.chmodSync(d, 0o555); try { return await f(); } finally { fs.chmodSync(d, 0o755); } }
  const real = fs.renameSync, was = process.cwd(); fs.renameSync = (a, b) => { real(a, b); if (b === own) process.chdir(d); };
  try { return await f(); } finally { process.chdir(was); fs.renameSync = real; }
}
/** Bản riêng 42 file mà lần xóa đầu hỏng thật giữa chừng: `git worktree remove` gỡ vài file rồi gặp một thư mục không cho xóa. `before`: việc ở bản riêng trước đó. */
async function torn(before = () => {}) {
  for (let k = 0; k < 8; k++) { // thư mục bị khóa có khi đứng đầu hay gần cuối, tùy hệ file xếp tên nó ở đâu: mỗi lần thử một tên
    const lock = 'f2k' + (k || ''), files = { 'a.txt': 'a\n', [lock + '/x.txt']: 'x\n' }; for (let i = 0; i < 40; i++) files[`f${i}.txt`] = i + '\n';
    const s = { ...await pair(files), lock }; put(s.own, 'a.txt', 'v1\n'); before(s); put(s.own, 'a.txt', 'v2\n'); put(s.own, 'moi.txt', 'mới\n');
    const { seen } = await s.row(), held = path.join(s.own, lock), r = await jam(held, s.own, () => s.drop({ seen }));
    const tip = JSON.parse(fs.readFileSync(s.moc, 'utf8')).leaving?.commit, all = [...Object.keys(files), 'moi.txt'], left = all.filter((f) => has(path.join(s.own, f)));
    if (tip && left.length < all.length && left.filter((f) => /^f\d+\.txt$/.test(f)).length > 3) return { ...s, r, tip, held, all: all.sort(), left, tree: (at) => git(s.repo, 'ls-tree', '-r', '--name-only', at).split('\n').sort() };
  }
  assert.fail('không dựng được một lần xóa dở');
}
it('D43: lần xóa đầu hỏng thật một phần, bấm lại: đỉnh nhánh đủ file, không thêm commit', async (t) => {
  const again = async (s, x = s.apart) => { assert.deepEqual(s.tree(s.tip), s.all, 'lần đầu'); const r = await s.drop({}, x); assert.equal(git(s.repo, 'rev-parse', r.kept), s.tip, 'không thêm commit'); assert.ok(!has(s.own)); assert.deepEqual(fs.readdirSync(s.root), []); assert.equal(s.show('a.txt', r.kept), 'v2'); return r; };
  const off = (s) => { git(s.own, 'checkout', '-q', '--detach'); git(s.own, 'add', 'a.txt'); };
  for (const [name, before] of [['không git add', undefined], ['có git add', (s) => git(s.own, 'add', 'a.txt')], ['HEAD rời', off]]) await t.test(name, async () => { const s = await torn(before); assert.equal(s.r.code, 'apart-rest'); assert.equal((await s.row()).state, 'rest'); const r = await again(s); git(s.repo, 'merge', '-q', r.kept); assert.deepEqual(git(s.repo, 'ls-files').split('\n').sort(), s.all, 'gộp vào thư mục chính'); });
  await t.test('mất sổ', async () => { const s = await torn(); rm(path.join(s.root, '.do-' + s.name)); assert.deepEqual(await s.drop(), { code: 'apart-new', files: ['a.txt'] }); git(s.own, 'reset', '-q'); await again(s); }); // index cũ còn giữ bản trước của a.txt, mà không còn gì nói là nó cũ
});

it('D44: giữa hai lần xóa, ai đó xóa thì không có nghĩa gì; sửa, thêm, git add thì từ chối và nêu tên, mang đi rồi mới xóa được', async (t) => {
  for (const [name, before] of [['ở nhánh của nó', (s) => git(s.own, 'add', 'a.txt')], ['HEAD rời', (s) => git(s.own, 'checkout', '-q', '--detach')]]) await t.test(name, async () => {
    const s = await torn(before), at = (f) => path.join(s.own, f), l = s.left.filter((f) => /^f\d+\.txt$/.test(f)), [bo, sua, quyen, link] = l; assert.ok(link, 'còn ít nhất bốn file'); const old = Object.fromEntries(l.map((f) => [f, fs.readFileSync(at(f))])), had = refs(s.repo);
    const no = async (...files) => { const r = await s.drop(); assert.deepEqual(r, { code: 'apart-new', files: r.files }); assert.deepEqual(r.files.sort(), files.sort()); assert.equal(refs(s.repo), had); assert.equal((await s.row()).state, 'rest'); };
    rm(at(bo)); put(s.own, 'cat.txt', 'đã add\n'); git(s.own, 'add', 'cat.txt'); put(s.own, 'cat.txt', 'bản sau\n'); put(s.own, sua, 'sửa sau\n'); put(s.own, 'moi/x.txt'); put(s.own, '.DS_Store', 'của Finder');
    if (!WIN) { fs.chmodSync(at(quyen), 0o755); rm(at(link)); fs.symlinkSync(bo, at(link)); }
    await no('cat.txt', sua, 'moi/x.txt', ...(WIN ? [] : [quyen, link])); assert.equal(fs.readFileSync(at('cat.txt'), 'utf8'), 'bản sau\n');
    rm(at('cat.txt')); rm(at('moi')); for (const f of [sua, quyen, link]) { rm(at(f)); fs.writeFileSync(at(f), old[f]); }
    await no('cat.txt'); git(s.own, 'reset', '-q'); // chỉ còn ở index
    const r = await s.drop(); assert.equal(r.did, true, JSON.stringify(r)); assert.equal(git(s.repo, 'rev-parse', r.kept), s.tip); assert.deepEqual(s.tree(r.kept), s.all); assert.ok(!has(s.own));
  });
});

it('D45: xóa dở mà còn nằm ở `.xoa-…`: mở lại daemon không coi là đã xóa xong', async () => {
  const s = await pair(), at = admin(s).replaceAll('/', path.sep), real = fs.renameSync; put(s.own, 'a.txt', 'v\n'); commit(s.own);
  fs.writeFileSync(s.moc, JSON.stringify({ ...JSON.parse(fs.readFileSync(s.moc, 'utf8')), leaving: { git: at, commit: git(s.own, 'rev-parse', 'HEAD'), ref: 'refs/heads/deskpocket/viec' } })); put(s.own, 'sau.txt', 'viết sau');
  real(s.own, path.join(s.root, '.xoa-' + s.name)); fs.renameSync = (a, b) => { if (b === s.own) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); return real(a, b); };
  const x = s.again(); try { await x.resume(); assert.ok(has(s.moc)); assert.ok(has(at)); assert.equal((await s.row(x)).state, 'aside'); } finally { fs.renameSync = real; }
  assert.equal((await s.row(x)).state, 'rest'); assert.deepEqual((await s.drop({}, x)).files, ['sau.txt']); rm(path.join(s.own, 'sau.txt')); assert.equal((await s.drop({}, x)).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
});

it('D46: tên nhánh, ref mốc đặt sẵn là ref trỏ sang nhánh khác: không nhánh nào ngoài deskpocket/ bị tạo hay dời', async (t) => {
  for (const to of ['ngoai', 'main']) await t.test('giu-… → ' + to, async () => {
    const s = await pair(), main = git(s.repo, 'rev-parse', 'main'); git(s.own, 'symbolic-ref', 'refs/heads/deskpocket/giu-' + s.name, 'refs/heads/' + to); git(s.own, 'checkout', '-q', '--detach'); put(s.own, 'q.txt'); const c = commit(s.own);
    const r = await s.drop(); assert.match(r.kept, /^deskpocket\/giu-/); assert.equal(git(s.repo, 'rev-parse', r.kept), c); assert.equal(git(s.repo, 'rev-parse', 'main'), main); assert.ok(!refs(s.repo).includes('ngoai'));
  });
  await t.test('lúc tạo bản riêng', async () => {
    const s = set(), main = git(s.repo, 'rev-parse', 'main'); git(s.repo, 'symbolic-ref', 'refs/heads/deskpocket/viec', 'refs/heads/ngoai'); assert.ok((await s.apart.create(s.repo, 'việc')).cwd); assert.ok(!refs(s.repo).includes('ngoai')); assert.equal(git(s.repo, 'rev-parse', 'main'), main);
  });
  await t.test('ref mốc, lúc đưa về', async () => {
    const s = await pair(), main = git(s.repo, 'rev-parse', 'main'); git(s.own, 'symbolic-ref', 'refs/deskpocket/' + s.name, 'refs/heads/main'); put(s.own, 'a.txt', 'b\n'); await s.apart.bring(s.own, s.repo); assert.equal(git(s.repo, 'rev-parse', 'main'), main);
  });
});

it('D47: commit bị bỏ lại thiếu lịch sử trong kho: nói đúng là thử lại không được, làm theo lời thì xóa được', async () => {
  const s = await pair(); git(s.own, 'checkout', '-q', '--detach'); put(s.own, 'p.txt'); const p = commit(s.own); put(s.own, 'q.txt'); commit(s.own); git(s.own, 'switch', '-q', 'deskpocket/viec'); rm(path.join(s.repo, '.git', 'objects', p.slice(0, 2), p.slice(2)));
  await stays(s, 'apart-torn'); git(s.own, 'reflog', 'expire', '--expire=now', 'HEAD'); assert.deepEqual(await s.drop(), { kept: null, did: true }); gone(s, []);
});

/** Xóa `s` ở một daemon thật, một tiến trình riêng. `after`: tự chết ngay khi đổi tên xong một file có tên bắt đầu bằng chữ đó · SIGTERM: tắt như `shutdown`, không chờ. */
const APART = new URL('../apart.js', import.meta.url).href;
const daemon = (s, after = '') => spawn(process.execPath, ['--input-type=module', '-e', `import fs from 'node:fs'; import path from 'node:path'; import { createApart } from ${JSON.stringify(APART)};
  const [home, box, own, after] = process.argv.slice(1), x = createApart({ home, box }), real = fs.renameSync; process.on('SIGTERM', () => { x.stop(); process.exit(0); });
  const { seen } = (await x.list()).find((r) => r.own === own); if (after) fs.renameSync = (a, b) => { real(a, b); if (path.basename(b).startsWith(after)) process.kill(process.pid, 'SIGKILL'); };
  await x.drop(own, { ready: async () => true, seen });`, s.home, BOX, s.name, after], { stdio: 'ignore', env: { ...process.env, HOME: s.home, USERPROFILE: s.home } });
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), lives = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

it('D48: daemon chết hay tắt giữa lúc git đang xóa: git cũ còn chạy thì chưa ai đụng gì, xong rồi thì gỡ nốt; nhánh luôn đủ file', async (t) => {
  for (const how of WIN ? ['SIGKILL'] : ['SIGKILL', 'SIGTERM']) await t.test(how, async () => {
    const files = { 'a.txt': 'a\n' }; for (let i = 0; i < (WIN ? 6000 : 20000); i++) files[`d${i % 200}/t${i}.txt`] = i + '\n';
    const s = await pair(files); put(s.own, 'a.txt', 'v2\n'); const count = (none = 0) => { try { return fs.readdirSync(s.own).length; } catch { return none; } }, was = count(), held = path.join(s.own, onDisk(s.own).findLast((n) => /^d\d+$/.test(n))); if (!WIN) fs.chmodSync(held, 0o555); // git không xóa hết được: phần còn lại phải tới tay lần bấm sau. Khóa thư mục git gặp sau cùng, vì gặp nó là git dừng
    const c = daemon(s), over = new Promise((ok) => c.once('exit', ok)); let pid = 0; try { for (const end = Date.now() + 120_000; count(was) > was - 5;) { assert.ok(Date.now() < end && c.exitCode === null, 'chưa kịp bắt gặp lúc đang xóa'); await nap(1); } // Windows: `probe` đổi tên thư mục trong chốc lát
    const born = () => JSON.parse(fs.readFileSync(s.moc, 'utf8')).leaving.act.born;
    if (!WIN) { pid = Number(execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').find((l) => l.includes('worktree remove ' + s.own))?.trim().split(/\s+/)[0]); assert.ok(pid, 'git đang xóa'); process.kill(pid, 'SIGSTOP'); for (const end = Date.now() + 10_000; !born();) { assert.ok(Date.now() < end, 'giờ khởi động của git vào sổ'); await nap(5); } } // đứng yên để chắc là nó còn sống lúc mở lại
    c.kill(how); await over; const x = s.again(); await x.resume();
    if (pid) {
      const left = count(); assert.ok(lives(pid) && left > 1, 'git còn dở');
      const r = await s.row(x), no = await s.drop({}, x); process.kill(pid, 'SIGCONT'); for (const end = Date.now() + 60_000; lives(pid);) { assert.ok(Date.now() < end); await nap(20); }
      assert.deepEqual([r?.state, r?.no, no.code], ['rest', 'apart-busy', 'apart-busy']); assert.ok(count() < left, 'git cũ đã xóa tiếp'); fs.chmodSync(held, 0o755);
    }
    while (WIN && (await s.row(x))?.no === 'apart-busy') await nap(200); // `git` thật còn chạy, dù cái vỏ đã chết cùng daemon
    if ((await s.row(x))) assert.equal((await s.drop({}, x)).kept, 'deskpocket/viec');
    gone(s, ['deskpocket/viec']); assert.equal(git(s.repo, 'ls-tree', '-r', '--name-only', 'deskpocket/viec').split('\n').length, Object.keys(files).length); assert.equal(git(s.repo, 'rev-list', '--count', 'main..deskpocket/viec'), '1'); assert.deepEqual(fs.readdirSync(s.root), []);
    } finally { if (c.exitCode === null && !c.signalCode) c.kill('SIGKILL'); if (pid && lives(pid)) process.kill(pid, 'SIGKILL'); } // hỏng giữa chừng thì `git` còn đang bị SIGSTOP
  });
});

it('D48, Windows: cái vỏ `git` đã chết cùng daemon, `git` thật còn chạy: vẫn là còn đang xóa', { skip: !WIN && 'chỉ Windows có hai tiến trình git' }, async () => {
  const s = await torn(), t = JSON.parse(fs.readFileSync(s.moc, 'utf8')), at = Date.now();
  const c = spawn('git', ['-c', 'alias.cho=!sleep 15; :', 'cho', 'worktree', 'remove', s.own], { stdio: 'ignore', windowsHide: true }), over = new Promise((ok) => c.once('exit', ok)); await nap(3000); c.kill(); await over; assert.ok(!lives(c.pid));
  fs.writeFileSync(s.moc, JSON.stringify({ ...t, leaving: { ...t.leaving, act: { at, pid: c.pid } } }));
  assert.equal((await s.row()).no, 'apart-busy'); assert.equal((await s.drop()).code, 'apart-busy');
  while ((await s.row())?.no === 'apart-busy') { assert.ok(Date.now() - at < 90_000); await nap(500); }
  assert.equal(JSON.parse(fs.readFileSync(s.moc, 'utf8')).leaving.act, undefined); assert.equal((await s.drop()).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
});

it('D49: lần đầu gỡ mất luật bỏ qua: trang vẫn nêu tên phần sẽ mất, không gì bị bỏ qua lên nhánh', async (t) => {
  for (const [name, make] of [
    ['.gitignore ở gốc', (d) => ({ dot: '.gitignore', files: { '.gitignore': `.env\n${d}/\n` }, own: { [d + '/lib/.env']: 'MAT_KHAU=1' }, lose: [d + '/'] })],
    ['.venv tự bỏ qua mình', (d) => ({ dot: `.${d}/.gitignore`, files: {}, own: { [`.${d}/.gitignore`]: '*\n', [`.${d}/${d}/.env`]: 'MAT_KHAU=1' }, at: `.${d}/${d}`, lose: [`.${d}/`] })],
    ['.gitattributes', (d) => ({ dot: '.gitattributes', files: { '.gitattributes': '*.crlf text eol=crlf\n', [d + '/lib/w.crlf']: 'a\nb\n' }, own: {}, lose: [] })],
  ]) await t.test(name, async () => {
    for (let k = 0; ; k++) { // thứ tự git xóa tùy ổ đĩa, phải dựng sao cho file đó mất trước: theo tên thì đổi tên, theo lúc tạo (tmpfs: mới nhất trước) thì lượt lẻ tạo lại file đó sau cùng
      assert.ok(k < 30, 'không dựng được'); const m = make('nm' + k), files = { 'a.txt': 'a\n', ...m.files }, s = await pair(files); put(s.own, 'a.txt', 'v2\n'); for (const [f, text] of Object.entries(m.own)) put(s.own, f, text);
      if (k % 2) { const f = path.join(s.own, m.dot), text = fs.readFileSync(f); rm(f); fs.writeFileSync(f, text); }
      const { seen } = await s.row(), r = await jam(path.join(s.own, m.at ?? `nm${k}/lib`), s.own, () => s.drop({ seen })); if (r.code !== 'apart-rest' || has(path.join(s.own, m.dot))) continue;
      const row = await s.row(), tip = git(s.repo, 'rev-parse', 'deskpocket/viec'); assert.equal(row.state, 'rest'); assert.deepEqual(row.hidden.files, m.lose);
      if (m.lose.length) assert.equal((await s.drop({ seen: '' })).code, 'apart-more');
      assert.deepEqual(await s.drop(), { kept: 'deskpocket/viec', did: true }); gone(s, ['deskpocket/viec']); assert.equal(git(s.repo, 'rev-parse', 'deskpocket/viec'), tip);
      assert.deepEqual(git(s.repo, 'ls-tree', '-r', '--name-only', tip).split('\n').sort(), Object.keys(files).sort()); return;
    }
  });
});

it('D50: daemon chết sau khi ghi sổ, trước khi dời nhánh: bấm lại, hay thư mục đã bị xóa tay, thì commit vẫn lên nhánh', async (t) => {
  for (const hand of [false, true]) await t.test(hand ? 'thư mục bị xóa tay' : 'bấm lại', async () => {
    const s = await pair(); put(s.own, 'a.txt', 'v2\n'); put(s.own, 'moi.txt', 'mới'); await new Promise((ok) => daemon(s, '.moc-').once('exit', ok));
    const { commit: c, was } = JSON.parse(fs.readFileSync(s.moc, 'utf8')).leaving; assert.equal(git(s.repo, 'rev-parse', 'deskpocket/viec'), was); assert.notEqual(c, was);
    const x = s.again(); if (hand) rm(s.own); await x.resume();
    if (!hand) { assert.equal(x.leaving(s.own), 'rest'); assert.equal(fs.readFileSync(path.join(s.own, 'moi.txt'), 'utf8'), 'mới'); assert.deepEqual(await s.drop({}, x), { kept: 'deskpocket/viec', did: true }); }
    assert.equal(git(s.repo, 'rev-parse', 'deskpocket/viec'), c); assert.equal(s.show('moi.txt'), 'mới'); gone(s, ['deskpocket/viec']);
  });
});

it('D51: nhánh giữ phần đã làm bị xóa hay dời đi giữa hai lần: commit đó có một nhánh khác', async (t) => {
  for (const [name, move] of [['xóa', (s) => git(s.repo, 'update-ref', '-d', 'refs/heads/deskpocket/viec')], ['dời', (s) => { const c = commit(s.repo); git(s.repo, 'update-ref', 'refs/heads/deskpocket/viec', c); }]]) await t.test(name, async () => {
    const s = await torn(); move(s); const r = await s.drop(); assert.equal(r.kept, 'deskpocket/giu-' + s.name, JSON.stringify(r)); assert.equal(git(s.repo, 'rev-parse', r.kept), s.tip); assert.deepEqual(s.tree(r.kept), s.all); assert.ok(!has(s.own));
  });
});

it('D52: sparse-checkout không đặt `.gitignore` ra đĩa: thứ bị bỏ qua vẫn được nêu tên, không lên nhánh', async () => {
  const s = await pair({ 'a.txt': 'a\n', '.gitignore': '.env\n' }); git(s.own, 'sparse-checkout', 'set', '--no-cone', '/*', '!/.gitignore'); assert.ok(!has(path.join(s.own, '.gitignore'))); put(s.own, '.env', 'MAT_KHAU=1'); put(s.own, 'a.txt', 'v2\n');
  assert.deepEqual((await s.row()).hidden.files, ['.env']); assert.equal((await s.drop()).kept, 'deskpocket/viec'); assert.deepEqual(git(s.repo, 'ls-tree', '-r', '--name-only', 'deskpocket/viec').split('\n'), ['.gitignore', 'a.txt']);
});

it('D53: bản đã xóa dở có lối ra: làm đúng lời báo thì xóa được, không nhánh nào thiếu file', async (t) => {
  const half = (s) => s.left.find((f) => /^f\d+\.txt$/.test(f)), full = (s, r) => { assert.equal(r.did, true, JSON.stringify(r)); assert.equal(git(s.repo, 'rev-parse', r.kept), s.tip); assert.deepEqual(s.tree(r.kept), s.all); assert.ok(!has(s.own)); };
  await t.test('HEAD rời, git add rồi git reset', async () => {
    const s = await torn((s) => { git(s.own, 'checkout', '-q', '--detach'); git(s.own, 'add', 'a.txt'); }); put(s.own, 'them.txt', 'x'); git(s.own, 'add', 'them.txt');
    assert.deepEqual(await s.drop(), { code: 'apart-new', files: ['them.txt'] }); rm(path.join(s.own, 'them.txt')); git(s.own, 'reset', '-q'); full(s, await s.drop());
  });
  for (const loose of [false, true]) await t.test('sửa rồi commit tay' + (loose ? ', HEAD rời, không có nhật ký' : ''), async () => {
    const s = await torn(), f = half(s); if (loose) { git(s.own, 'checkout', '-q', '--detach'); git(s.repo, 'config', 'core.logAllRefUpdates', 'false'); rm(path.join(git(s.own, 'rev-parse', '--absolute-git-dir'), 'logs')); }
    put(s.own, f, 'sửa'); const c = commit(s.own); assert.deepEqual(await s.drop(), { code: 'apart-new', files: [f] }); // commit đó thiếu những file mà lần đầu đã gỡ
    rm(path.join(s.own, f)); git(s.own, 'reset', '-q'); const r = await s.drop(); full(s, r); assert.equal(r.kept, loose ? 'deskpocket/viec' : 'deskpocket/giu-' + s.name); assert.equal(git(s.repo, 'rev-parse', loose ? r.also : 'deskpocket/viec'), c);
  });
});

it('D57: commit tay lên nhánh của bản đã xóa dở, kiểu nào cũng vậy: phần đã cất có nhánh riêng, trang nói đúng nhánh đó', async (t) => {
  const id = ['-c', 'user.name=a', '-c', 'user.email=a@b.c'];
  for (const [name, by] of [['index cũ', () => {}], ['cây rỗng', (s) => git(s.own, 'read-tree', '--empty')], ['không đổi gì', (s) => git(s.own, 'read-tree', s.tip)]]) await t.test(name, async () => {
    const s = await torn(); assert.equal((await s.row()).branch, 'deskpocket/viec'); by(s); git(s.own, ...id, 'commit', '-q', '--allow-empty', '-m', 'tay'); const c = git(s.own, 'rev-parse', 'HEAD');
    if (name === 'index cũ') assert.equal(s.show('a.txt'), 'a'); // không file nào bị xóa, nhưng là bản cũ
    assert.equal((await s.row()).branch, null);
    if (name === 'index cũ') { assert.equal((await jam(s.held, s.own, () => s.drop())).code, 'apart-rest'); assert.equal((await s.row()).branch, 'deskpocket/giu-' + s.name); } // hỏng thêm lần nữa: vẫn nhánh ấy, không thêm nhánh
    assert.deepEqual(await s.drop(), { kept: 'deskpocket/giu-' + s.name, did: true });
    assert.equal(git(s.repo, 'rev-parse', 'deskpocket/giu-' + s.name), s.tip); assert.equal(git(s.repo, 'rev-parse', 'deskpocket/viec'), c); gone(s, ['deskpocket/giu-' + s.name, 'deskpocket/viec']);
  });
});

it('D58: daemon chết lúc `.git` của bản riêng đang trỏ vào kho dựng tạm, và kho đó còn: mở lại thì nối về repo', async () => {
  const s = await torn(), adm = git(s.own, 'rev-parse', '--absolute-git-dir'), dot = path.join(s.own, '.git'), was = fs.readFileSync(dot, 'utf8'), hold = path.join(s.home, 'kho-tam'), ban = path.join(hold, 'worktrees', 'ban');
  for (const d of ['objects', 'refs']) fs.mkdirSync(path.join(hold, d), { recursive: true }); fs.mkdirSync(ban, { recursive: true }); fs.writeFileSync(path.join(hold, 'HEAD'), 'ref: refs/heads/x\n'); fs.writeFileSync(path.join(hold, 'config'), '');
  fs.copyFileSync(path.join(adm, 'HEAD'), path.join(ban, 'HEAD')); fs.writeFileSync(path.join(ban, 'commondir'), '../..\n'); fs.writeFileSync(path.join(ban, 'gitdir'), dot.replaceAll('\\', '/') + '\n'); fs.writeFileSync(dot, `gitdir: ${ban.replaceAll('\\', '/')}\n`);
  const x = s.again(); await x.resume(); assert.equal(fs.realpathSync.native(git(s.own, 'rev-parse', '--absolute-git-dir')), fs.realpathSync.native(adm)); assert.notEqual(was, ''); assert.equal((await s.row(x)).no, undefined); assert.equal((await s.drop({}, x)).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
});

it('D59: junction ở chỗ bị bỏ qua (Windows: git ghi tên nó như thư mục): bấm lại vẫn xóa được, nơi nó dẫn tới còn nguyên', async () => {
  let to; const link = (s) => fs.symlinkSync(to, path.join(s.own, 'nm'), 'junction');
  const s = await torn((s) => { to = path.join(s.home, 'dich'); put(to, 'quy.txt', 'quý'); put(s.repo, '.git/info/exclude', 'nm\n'); link(s); });
  if (!has(path.join(s.own, 'nm'))) link(s); // Windows gỡ liên kết trước khi git xóa: dựng lại như khi daemon chết trước lúc đó
  assert.deepEqual((await s.row()).hidden.files, [WIN ? 'nm/' : 'nm']); assert.equal((await s.drop()).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']); assert.equal(fs.readFileSync(path.join(to, 'quy.txt'), 'utf8'), 'quý');
});

it('D60: git cũ xong đúng giữa một lần mở trang hay một lần bấm: lượt đó vẫn là còn đang xóa, lượt sau mới nối lại và xóa', { skip: WIN && 'Windows không hỏi theo PID; ca D48 trên Windows xét chung' }, async () => {
  const s = await torn(), t = JSON.parse(fs.readFileSync(s.moc, 'utf8')), c = spawn('sleep', ['60'], { stdio: 'ignore' }), real = process.kill, act = () => JSON.parse(fs.readFileSync(s.moc, 'utf8')).leaving.act;
  const once = async (f) => { let n = 0; process.kill = (pid, sig) => { if (pid === c.pid && !sig && ++n > 1) throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' }); return real.call(process, pid, sig); }; try { return await f(); } finally { process.kill = real; } }; // câu hỏi đầu: còn sống; từ câu thứ hai: đã xong
  try {
    fs.writeFileSync(s.moc, JSON.stringify({ ...t, leaving: { ...t.leaving, act: { at: Date.now(), pid: c.pid } } }));
    assert.equal((await once(() => s.row())).no, 'apart-busy'); assert.equal((await once(() => s.apart.drop(s.name, { ready, seen: '' }))).code, 'apart-busy'); assert.ok(act());
  } finally { c.kill(); await new Promise((ok) => c.exitCode === null && !c.signalCode ? c.once('exit', ok) : ok()); }
  assert.equal((await s.row()).no, undefined); assert.equal(act(), undefined); assert.equal((await s.drop()).kept, 'deskpocket/viec'); gone(s, ['deskpocket/viec']);
});

it('D54: phần ghi nhận của lần xóa dở hỏng hay mất: từ chối, không commit, không dời nhánh', async (t) => {
  const bad = { 'was sai': (l) => ({ ...l, was: 'x' }), 'ref sai': (l) => ({ ...l, ref: 'x' }), 'thiếu commit': ({ commit: _, ...l }) => l, 'git tương đối': (l) => ({ ...l, git: 'x' }), 'thiếu git': ({ git: _, ...l }) => l, 'không phải object': () => 'x', 'mất leaving': () => undefined, 'mốc không đọc được': null, 'mất mốc': null };
  const s = await torn(), text = fs.readFileSync(s.moc, 'utf8'), m = JSON.parse(text), had = refs(s.repo), left = fs.readdirSync(s.own).sort();
  for (const [name, f] of Object.entries(bad)) await t.test(name, async () => {
    if (f) fs.writeFileSync(s.moc, JSON.stringify({ ...m, leaving: f(m.leaving) })); else if (name === 'mất mốc') rm(s.moc); else fs.writeFileSync(s.moc, '{');
    const x = s.again(); await x.resume(); const r = await s.row(x); assert.deepEqual([r.state, r.no], ['rest', 'apart-book']); assert.equal(x.leaving(s.own), 'rest'); assert.ok(!x.spare().includes(s.name));
    for (const o of [{}, { auto: true }]) assert.equal((await s.drop(o, x)).code, 'apart-book');
    assert.equal(refs(s.repo), had); assert.deepEqual(fs.readdirSync(s.own).sort(), left);
  });
  fs.writeFileSync(s.moc, text); assert.equal((await s.drop()).kept, 'deskpocket/viec'); assert.deepEqual(fs.readdirSync(s.root), []);
  await t.test('sổ có phần tử sai: coi như mất sổ', async () => { const s = await torn(), p = path.join(s.root, '.do-' + s.name); fs.writeFileSync(p, JSON.stringify({ ...JSON.parse(fs.readFileSync(p, 'utf8')), hidden: [1] })); assert.deepEqual(await s.drop(), { code: 'apart-new', files: ['a.txt'] }); });
  await t.test('daemon chết trước khi `leaving` vào mốc: chưa đụng gì, xóa như lần đầu', async () => {
    const s = await pair(), real = fs.renameSync; put(s.own, 'a.txt', 'v2\n'); fs.renameSync = (a, b) => { if (b === s.moc) throw new Error('chết'); real(a, b); }; try { assert.notEqual((await s.drop()).did, true); } finally { fs.renameSync = real; }
    assert.ok(!has(path.join(s.root, '.do-' + s.name))); const x = s.again(); await x.resume(); assert.equal((await s.row(x)).state, 'ok'); assert.equal((await s.drop({}, x)).kept, 'deskpocket/viec'); assert.equal(s.show('a.txt'), 'v2'); assert.deepEqual(fs.readdirSync(s.root), []);
  });
});

it('D55: tên trong danh sách bị bỏ qua đổi loại giữa hai lần: là thứ mới, từ chối và nêu tên', async () => {
  const s = await torn((s) => { put(s.repo, '.git/info/exclude', '.env\nnm/\n'); put(s.own, s.lock + '/.env', 'x'); put(s.own, s.lock + '/nm/i.js', 'x'); });
  rm(path.join(s.own, s.lock + '/.env')); git(s.own, 'init', '-q', s.lock + '/.env'); put(s.own, s.lock + '/.env/quy.txt', 'việc quý'); rm(path.join(s.own, s.lock + '/nm')); put(s.own, s.lock + '/nm', 'nay là file');
  assert.deepEqual((await s.row()).hidden.files, []); const r = await s.drop(); assert.equal(r.code, 'apart-new'); assert.deepEqual(r.files.sort(), [s.lock + '/.env/', s.lock + '/.env/quy.txt', s.lock + '/nm']); assert.ok(has(path.join(s.own, s.lock + '/.env/quy.txt')));
  rm(path.join(s.own, s.lock + '/.env')); rm(path.join(s.own, s.lock + '/nm')); put(s.own, s.lock + '/.env', 'x'); assert.deepEqual((await s.row()).hidden.files, [s.lock + '/.env']); assert.equal((await s.drop()).kept, 'deskpocket/viec');
});

it('D56: nhận ra git cũ theo giờ khởi động hệ điều hành trả về, không theo đồng hồ của máy', { skip: WIN && 'Windows hỏi theo dòng lệnh, không theo PID' }, async () => {
  const s = await torn(), t = JSON.parse(fs.readFileSync(s.moc, 'utf8')), c = spawn('sleep', ['60'], { stdio: 'ignore' });
  try {
    const born = await startedAt(c.pid); assert.ok(born);
    for (const [at, b, no] of [[born, born, 'apart-busy'], [born - 3_600_000, born, 'apart-busy'], [born + 3_600_000, born, 'apart-busy'], [born, born - 60_000, undefined], [born, undefined, 'apart-busy'], [born - 3_600_000, undefined, undefined]]) {
      fs.writeFileSync(s.moc, JSON.stringify({ ...t, leaving: { ...t.leaving, act: { at, pid: c.pid, ...(b && { born: b }) } } })); assert.equal((await s.row()).no, no, JSON.stringify([at - born, b && b - born]));
    }
  } finally { c.kill('SIGKILL'); }
  assert.equal((await s.drop()).kept, 'deskpocket/viec');
});

it('K1, K5, K10: xóa chỗ giữ bản cũ đúng thứ đã thấy', async () => {
  const s = await pair(); keep(s, 'một', 'hai'); fs.writeFileSync(path.join(s.cu, '.DS_Store'), 'x');
  const t = JSON.parse(fs.readFileSync(s.moc, 'utf8')); fs.writeFileSync(s.moc, JSON.stringify({ ...t, done: 1, old: { n: 1, at: path.join(s.cu, 'x') } }));
  const { old } = await s.row(); assert.deepEqual(old, { times: 2, size: Buffer.byteLength('mộthai') + 1, at: s.cu }); assert.equal(s.apart.place(s.name, true), s.cu);
  for (const was of [{}, { times: 2 }, { times: 1, size: old.size }, { times: '2', size: old.size }]) assert.equal((await s.apart.clear(s.name, was)).code, 'apart-more');
  put(s.cu, 'lần-nữa/a.txt'); assert.equal((await s.apart.clear(s.name, old)).code, 'apart-more'); rm(path.join(s.cu, 'lần-nữa')); assert.ok(has(s.cu));
  const l = await Promise.all([s.apart.clear(s.name, old), s.apart.clear(s.name, old)]);
  assert.deepEqual(l.map((r) => r.code ?? r.at).sort(), [s.cu, 'apart-gone'].sort());
  assert.ok(!has(s.cu)); assert.ok(has(s.own)); assert.equal((await s.row()).old, null);
  const now = JSON.parse(fs.readFileSync(s.moc, 'utf8')); assert.equal(now.old, undefined); assert.equal(now.done, 1);
  assert.deepEqual(fs.readdirSync(s.root).sort(), ['.moc-' + s.name, s.name].sort());
});

it('K2, K3, K11: bản riêng mất rồi thì bản cũ vẫn còn, vẫn hiện, vẫn xóa được', async (t) => {
  for (const [name, f] of [['xóa ở đây', (s) => s.drop()], ['tự xóa', (s) => s.drop({ auto: true })], ['xóa tay', (s) => git(s.repo, 'worktree', 'remove', s.own)]]) await t.test(name, async () => {
    const s = await pair(); keep(s, 'cũ'); await f(s); assert.ok(!has(s.own));
    const x = s.again(); await x.resume(); const r = await s.row(x);
    assert.deepEqual([r.state, r.old.times], ['gone', 1]); assert.equal(fs.readFileSync(path.join(s.cu, '2026-12-30_100000.000-aaaaa0/src/a.txt'), 'utf8'), 'cũ');
    assert.equal((await x.clear(s.name, r.old)).at, s.cu); assert.ok(!has(s.cu)); assert.deepEqual(await x.list(), []);
  });
});

it('K7, K8: liên kết trong bản cũ dẫn ra ngoài; chết sau khi đổi tên thì lần sau xóa nốt', async () => {
  const s = await pair(), out = path.join(s.box, 'ngoai'); put(out, 'x.txt'); keep(s, 'cũ'); fs.symlinkSync(out, path.join(s.cu, '2026-12-30_100000.000-aaaaa0', 'lk'), 'junction');
  assert.equal((await s.apart.clear(s.name, (await s.row()).old)).at, s.cu); assert.ok(has(path.join(out, 'x.txt')));
  put(s.root, `.bo-abcdef-${s.name}/1/a.txt`); put(s.root, '.bo-cua toi/x.txt'); try { fs.symlinkSync(out, path.join(s.root, `.bo-aaaaaa-${s.name}`), 'junction'); } catch {}
  await s.again().resume();
  assert.ok(!has(path.join(s.root, `.bo-abcdef-${s.name}`))); assert.ok(has(path.join(s.root, '.bo-cua toi/x.txt'))); assert.ok(has(path.join(out, 'x.txt')));
});

it('K9: đầy, dọn, rồi đưa về được', async () => {
  const s = await pair({ 'a.txt': 'a\n' }, { opts: { shelves: { times: 1, size: 1024 ** 3 } } });
  const go = async (text) => { put(s.own, 'a.txt', text); return s.apart.bring(s.own, s.repo); };
  assert.equal((await go('1\n')).n, 1); assert.equal((await go('2\n')).n, 1);
  assert.equal((await go('3\n')).code, 'apart-full');
  const { old } = await s.row(); assert.equal(old.times, 1);
  assert.equal((await s.apart.clear(s.name, old)).at, s.cu); assert.equal((await go('3\n')).n, 1);
});

it('macOS: xóa bản riêng không mở thêm chỗ ghi nào trong sandbox', { skip: !BOX && 'chỉ macOS có lớp này' }, async () => {
  const log = [], s = await pair(), bin = path.join(s.box, 'bin'); fs.mkdirSync(bin);
  const f = path.join(bin, 'sandbox'), out = path.join(s.box, 'ghi.txt'); fs.writeFileSync(f, `#!/bin/sh\nfor a in "$@"; do case "$a" in W[0-9]*=*) echo "$a" >> '${out}';; esac; done\nexec ${BOX} "$@"\n`, { mode: 0o755 });
  const x = createApart({ home: s.home, box: f }); put(s.own, 'a.txt', 'b\n');
  assert.equal((await s.drop({}, x)).kept, 'deskpocket/viec');
  for (const l of new Set(fs.readFileSync(out, 'utf8').trim().split('\n'))) { const p = l.slice(l.indexOf('=') + 1); if (!/\/\.git-\d+-\w{6}$/.test(p) && p !== s.own && !['objects', 'refs', 'reftable'].some((d) => p === path.join(s.repo, '.git', d))) log.push(p); }
  assert.deepEqual(log, []);
});
