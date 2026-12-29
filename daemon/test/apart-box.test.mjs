import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { boxed, createApart } from '../apart.js';
import { BOX, commit, git, put, real, refs, refuses, set, tmp, trap } from './fixtures/repos.mjs';

// Bản riêng, macOS: `git` của daemon chạy trong sandbox. Số ca theo bảng "Bước sandbox" của docs/plans/2026-12-29-worktree.md.
// Các ca gọi thẳng `run` bỏ qua mọi bước xét: chúng chứng minh lớp này tự đứng được.
const no = process.platform !== 'darwin' ? 'chỉ macOS có lớp này' : !BOX && 'đang ở trong một sandbox khác, không lồng được';
const it = (name, fn) => test(name, { skip: no }, fn);
const bin = no ? '' : real(path.join(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), 'git'));
const env = { ...process.env, LC_ALL: 'C' };
const run = (s, write, ...a) => { const r = spawnSync(BOX, [...boxed(bin, s.home, write), '-C', s.repo, ...a], { encoding: 'utf8', env }); return { code: r.status, out: r.stdout + r.stderr }; };
const out = (s, n = 'ra') => { const d = path.join(s.box, n); fs.mkdirSync(d); return d; };
const lines = '*.txt filter=la\n';
const filtered = (opts) => { const s = set({ files: ['a.txt'], opts }); put(s.repo, '.gitattributes', lines); commit(s.repo); return s; };
/** Cấu hình ở mức người dùng, gỡ khi xong. */
const mine = (t, s, ...kv) => { const file = path.join(os.homedir(), '.gitconfig'); t.after(() => fs.rmSync(file, { force: true })); for (const [k, v] of kv) git(s.repo, 'config', '--global', k, v); };

it('S2, S14: git của Apple và git đứng đầu PATH; tên thư mục có dấu nháy, ngoặc, gạch chéo ngược', async () => {
  for (const PATH of [process.env.PATH, '/usr/bin:/bin']) for (const name of ['repo', 'a "b") (allow file-write*) \\ é ;x']) {
    const s = set({ name, opts: { env: { ...process.env, PATH } } }), a = await s.apart.create(s.repo, 'x');
    assert.ok(a.cwd, `${PATH} ${name}: ${a.code}`);
    assert.equal(git(a.cwd, 'status', '--porcelain'), '');
    await a.undo(); assert.equal(refs(s.repo), 'refs/heads/main'); assert.deepEqual(fs.readdirSync(s.root), []);
  }
});

it('S3, S4: không bước xét nào, repo khai bộ lọc, hook, fsmonitor: không chương trình nào chạy', async t => {
  const kinds = { smudge: x => [['filter.la.smudge', x.cmd]], clean: x => [['filter.la.clean', x.cmd]], process: x => [['filter.la.process', x.cmd]],
    'smudge required': x => [['filter.la.smudge', x.cmd], ['filter.la.required', 'true']], 'lệnh một từ': x => [['filter.la.smudge', x.file]],
    fsmonitor: x => [['core.fsmonitor', x.cmd]], 'hook trong cấu hình': x => [['hook.la.command', x.cmd], ['hook.la.event', 'post-checkout']],
    'hook file': x => { fs.writeFileSync(path.join(x.repo, '.git', 'hooks', 'post-checkout'), `#!/bin/sh\n${x.cmd}\n`, { mode: 0o755 }); return []; } };
  kinds['tất cả'] = x => Object.entries(kinds).filter(([k]) => k !== 'tất cả').flatMap(([, f]) => f(x));
  for (const [name, f] of Object.entries(kinds)) await t.test(name, () => {
    const s = filtered(), x = trap(s.box, 'x'), file = put(s.box, 'mot-tu', `#!/bin/sh\n${x.cmd}\n`), to = out(s), git0 = path.join(s.repo, '.git');
    fs.chmodSync(file, 0o755);
    for (const [k, v] of f({ ...x, file, repo: s.repo })) git(s.repo, 'config', k, v);
    put(s.repo, 'a.txt', 'b.txt'); // cùng cỡ: `status` phải đọc nội dung qua bộ lọc
    const a = run(s, [git0], 'status', '--porcelain'), b = run(s, [git0, path.join(to, 'w')], 'worktree', 'add', '-q', path.join(to, 'w'));
    assert.ok(!x.ran());
    if (name !== 'hook file') assert.match(a.out + b.out, /cannot (exec|fork)/, 'bị chặn thì git có nói, daemon dựa vào chữ này');
    spawnSync('git', ['-C', s.repo, 'status']); spawnSync('git', ['-C', s.repo, 'worktree', 'add', '-q', path.join(to, 'doi-chung')]);
    assert.ok(x.ran(), 'đối chứng: ngoài sandbox thì chạy');
  });
});

it('S5, S6: ghi qua symlink ra ngoài, vào cấu hình, hook, bản riêng khác: bị chặn', async t => {
  const s = set(), to = out(s), g = path.join(s.repo, '.git'), head = git(s.repo, 'rev-parse', 'HEAD'), W = [path.join(g, 'refs'), path.join(g, 'reftable')], ref = n => run(s, W, '-c', 'core.logAllRefUpdates=false', 'update-ref', n, head);
  assert.equal(ref('refs/heads/lanh').code, 0, 'đối chứng: chỗ được ghi thì ghi được');
  fs.symlinkSync(to, path.join(g, 'refs', 'heads', 'ra')); assert.notEqual(ref('refs/heads/ra/x').code, 0);
  assert.notEqual(run(s, W, 'config', 'a.b', '1').code, 0);
  assert.notEqual(run(s, W, 'config', '--file', path.join(g, 'hooks', 'x'), 'a.b', '1').code, 0);
  const khac = path.join(s.home, '.deskpocket-wt', 'khac'); fs.mkdirSync(khac, { recursive: true });
  assert.notEqual(run(s, [...W, path.join(s.home, '.deskpocket-wt', 'nay')], 'config', '--file', path.join(khac, 'x'), 'a.b', '1').code, 0);
  assert.deepEqual([fs.readdirSync(to), fs.readdirSync(khac), git(s.repo, 'config', '--default', '', 'a.b')], [[], [], '']);
  await t.test('chính `refs` là symlink ra ngoài', () => {
    fs.renameSync(path.join(g, 'refs'), path.join(to, 'refs')); fs.symlinkSync(path.join(to, 'refs'), path.join(g, 'refs'));
    assert.notEqual(ref('refs/heads/y').code, 0); assert.ok(!fs.existsSync(path.join(to, 'refs', 'heads', 'y')));
  });
});

it('S5c: `.git` bị tráo thành symlink sau lần xét, ngay trước khi ghi nhánh hay mốc: không ghi được gì ở nơi nó dẫn tới', async () => {
  for (const nth of [1, 2]) {
    const s = set(), g = path.join(s.repo, '.git'), to = out(s); for (const d of ['refs/heads', 'refs/deskpocket']) fs.mkdirSync(path.join(to, d), { recursive: true });
    fs.symlinkSync(path.join(g + '-cu', 'objects'), path.join(to, 'objects')); // `git` vẫn thấy đủ commit
    // Tráo trước khi daemon dựng hồ sơ cho lệnh đó: đúng lúc nó hỏi các thư mục trong nhà
    const real0 = fs.readdirSync; let n = 0, swapped = false;
    const stack = () => /boxed/.test(new Error().stack ?? '');
    fs.readdirSync = (p, ...a) => { if (p === s.home && stack() && /isNew/.test(new Error().stack ?? '') && ++n === nth) { fs.renameSync(g, g + '-cu'); fs.symlinkSync(to, g); swapped = true; } return real0(p, ...a); };
    let r; try { r = await s.apart.create(s.repo, 'x'); } finally { fs.readdirSync = real0; }
    assert.ok(swapped, 'đã tráo'); assert.equal(r.code, 'apart-fail');
    assert.deepEqual(fs.readdirSync(path.join(to, 'refs'), { recursive: true }).sort(), ['deskpocket', 'heads'], 'lần ' + nth);
  }
});

it('S5b: chỗ cất bí mật trong thư mục nhà: không đọc được, kể cả qua symlink hay khi chính nó là symlink', async t => {
  const s = set(), files = ['.claude/.credentials.json', '.claude-viec/x', '.claude.json', '.claude.json.backup', '.ssh/id_ed25519', '.aws/credentials', '.gnupg/k', '.netrc', '.git-credentials',
    '.config/gh/hosts.yml', '.config/git/credentials', '.config/gcloud/x', '.azure/x', '.kube/config', '.docker/config.json', '.codex/auth.json', '.npmrc', '.pypirc', '.deskpocket/desk.json', 'Library/Keychains/k'];
  const read = f => run(s, [], 'hash-object', '--no-filters', f);
  for (const f of files) {
    const p = put(s.home, f, 'bi-mat'), ln = path.join(s.box, 'ln-' + f.replaceAll('/', '_')); fs.symlinkSync(p, ln);
    for (const q of [p, ln, p.toUpperCase()]) assert.match(read(q).out, /Operation not permitted/, q);
  }
  for (const f of ['.gitconfig', '.config/git/ignore', '.claudia/x', '.deskpocket-wt/x', 'viec/.ssh/x']) assert.equal(read(put(s.home, f)).code, 0, f + ' vẫn đọc được');
  await t.test('`~/.ssh` là symlink vào repo dotfiles', () => {
    const s2 = set(), p = put(s2.home, 'dotfiles/ssh/id', 'bi-mat'); fs.symlinkSync(path.dirname(p), path.join(s2.home, '.ssh'));
    assert.match(run(s2, [], 'hash-object', p).out, /Operation not permitted/);
  });
  await t.test('`worktree add` chép `info/sparse-checkout`', () => {
    const g = path.join(s.repo, '.git'), w = path.join(out(s), 'w'); git(s.repo, 'sparse-checkout', 'init');
    fs.rmSync(path.join(g, 'info', 'sparse-checkout')); fs.symlinkSync(path.join(s.home, '.claude/.credentials.json'), path.join(g, 'info', 'sparse-checkout'));
    run(s, [g, w], 'worktree', 'add', '-q', w);
    for (const f of fs.readdirSync(path.join(g, 'worktrees'), { recursive: true })) { const p = path.join(g, 'worktrees', f); if (fs.statSync(p).isFile()) assert.ok(!fs.readFileSync(p, 'utf8').includes('bi-mat'), f); }
  });
});

it('S7: không mạng', async () => {
  let n = 0; const srv = net.createServer(c => { n++; c.destroy(); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const s = set(), url = `git://127.0.0.1:${srv.address().port}/x`;
  const go = (cmd, a) => new Promise(r => spawn(cmd, a, { stdio: 'ignore', env }).on('close', r)); // không đồng bộ: máy chủ thử nằm ngay ở đây
  await go(BOX, [...boxed(bin, s.home, []), 'ls-remote', url]); assert.equal(n, 0);
  await go(bin, ['ls-remote', url]); assert.ok(n > 0, 'đối chứng'); srv.close();
});

it('S8, S9, S10: bộ lọc mức máy: từ chối bằng mã riêng khi repo dùng tới, không thì thôi', async t => {
  for (const kind of ['smudge', 'clean', 'process', 'smudge một từ']) await t.test(kind, async t => {
    const s = filtered(); mine(t, s, ['filter.la.' + kind.split(' ')[0], kind.includes('từ') ? 'cat' : 'sed s/a/B/']);
    if (kind === 'clean') put(s.repo, 'a.txt', 'b.txt'); // cùng cỡ: `status` phải lọc nội dung mới biết
    await refuses(s, 'apart-filter');
  });
  await t.test('không dùng tới', async t => { const s = set(); mine(t, s, ['filter.la.smudge', 'cat']); assert.ok((await s.apart.create(s.repo, 'x')).cwd); });
  for (const event of ['post-checkout', 'reference-transaction', 'post-index-change']) await t.test('hook ' + event, async t => { const s = set(); mine(t, s, ['hook.x.command', 'true'], ['hook.x.event', event]); await refuses(s, 'apart-filter'); });
  await t.test('cấu hình của máy nạp file ở chỗ cấm đọc', async t => { const s = set(), f = put(s.home, '.docker/g', '[a]\nb=1\n'); mine(t, s, ['include.path', f]); await refuses(s, 'apart-config'); });
  await t.test('qua includeIf gitdir', async t => {
    const s = filtered(), them = path.join(s.box, 'them'); git(s.repo, 'config', '--file', them, 'filter.la.smudge', 'cat'); mine(t, s, [`includeIf.gitdir:**.path`, them]);
    await refuses(s, 'apart-filter');
  });
});

it('S11: git-lfs cài ở mức người dùng: tạo được, file là con trỏ, không bị từ chối oan', async t => {
  const s = set(), con = 'version https://git-lfs.github.com/spec/v1\noid sha256:' + 'a'.repeat(64) + '\nsize 3\n'; put(s.repo, 'to.bin', con); put(s.repo, '.gitattributes', '*.bin filter=lfs diff=lfs merge=lfs -text\n'); commit(s.repo);
  mine(t, s, ['filter.lfs.smudge', 'git-lfs smudge -- %f'], ['filter.lfs.clean', 'git-lfs clean -- %f'], ['filter.lfs.process', 'git-lfs filter-process'], ['filter.lfs.required', 'true']);
  const a = await s.apart.create(s.repo, 'x'); assert.ok(a.cwd, a.code); assert.equal(fs.readFileSync(path.join(a.cwd, 'to.bin'), 'utf8'), con);
});

it('S12: không có sandbox-exec, hay nó không chạy được: không tạo, không lệnh nào chạy trần ở repo', async t => {
  t.mock.method(console, 'error', () => {}); // daemon ghi lý do ra log
  const bad = put(tmp(), 'hong', '#!/bin/sh\necho "sandbox-exec: sandbox_apply: Operation not permitted" >&2\nexit 71\n'); fs.chmodSync(bad, 0o755);
  for (const box of ['/khong/co', bad]) {
    const s = set(), to = tmp(), log = path.join(to, 'log'), git0 = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(to, 'git'), `#!/bin/sh\necho "$*" >> '${log}'\nexec '${git0}' "$@"\n`, { mode: 0o755 });
    s.apart = createApart({ home: s.home, box, env: { ...process.env, PATH: to + path.delimiter + process.env.PATH } });
    await refuses(s, 'apart-fail');
    const ran = fs.readFileSync(log, 'utf8').trim().split('\n'); assert.ok(ran.length === 2 && ran.every(l => /--(version|exec-path)$/.test(l)), ran.join('\n'));
  }
  assert.ok(console.error.mock.callCount() >= 2);
});

it('S12c: `sandbox-exec` không áp hồ sơ nữa: tự thử một lần thì biết, không tạo, bộ lọc không chạy', async t => {
  t.mock.method(console, 'error', () => {});
  const s = filtered(), x = trap(s.box, 'x'), log = path.join(s.box, 'log'); mine(t, s, ['filter.la.smudge', x.cmd]);
  for (const body of ['while [ "$1" = -p ] || [ "$1" = -D ]; do shift 2; done\nexec "$@"', 'exit 0']) {
    const box = put(tmp(), 'gia', `#!/bin/sh\necho x >> '${log}'\n${body}\n`); fs.chmodSync(box, 0o755); fs.rmSync(log, { force: true });
    s.apart = createApart({ home: s.home, box });
    await refuses(s, 'apart-fail'); await refuses(s, 'apart-fail');
    assert.equal(fs.readFileSync(log, 'utf8'), 'x\n', 'chỉ một lần thử, không lệnh git nào'); assert.ok(!x.ran());
  }
});

it('S16: không dừng được tiến trình ở ngoài sandbox; git vẫn dừng được con của nó', async () => {
  const s = set(), ngoai = spawn('/bin/sleep', ['20']), a = boxed(process.execPath, s.home, []);
  const js = `const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)']);const k=p=>{try{process.kill(p,'SIGTERM');return 'được'}catch(e){return e.code}};setTimeout(()=>{console.log(k(${ngoai.pid}),k(c.pid));process.exit()},200)`;
  const r = spawnSync(BOX, [...a, '-e', js], { encoding: 'utf8' });
  assert.equal(r.stdout.trim(), 'EPERM được', r.stderr); assert.equal(ngoai.signalCode, null); ngoai.kill();
});

it('S12b: sandbox chỉ phủ `git`: lần đổi tên của Node đi theo symlink được, lớp giữ là lần xét của daemon', async () => {
  const s = set(), to = out(s), g = path.join(s.repo, '.git'); fs.symlinkSync(to, path.join(g, 'worktrees'));
  await assert.rejects(fs.promises.rename(path.join(s.repo, 'khong-co'), path.join(g, 'worktrees', 'x')), { code: 'ENOENT' });
  fs.renameSync(put(s.box, 'thu'), path.join(g, 'worktrees', 'thu')); assert.deepEqual(fs.readdirSync(to), ['thu'], 'Node của daemon ghi qua symlink được: không có sandbox nào ở đây');
  fs.rmSync(path.join(to, 'thu')); assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-fail' }); assert.deepEqual([fs.readdirSync(to), refs(s.repo)], [[], 'refs/heads/main']);
});
