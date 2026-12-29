import { WIN } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApart } from '../apart.js';
import { worktreeGit } from '../mcp.js';
import { readPlain } from '../paths.js';
import { commit, git, put, real, refs, refuses, set, tmp, trap } from './fixtures/repos.mjs';

// Bản riêng, repo không đáng tin: không chương trình nào của nó chạy, không hỏi tới máy khác (docs/ARCHITECTURE.md mục 7, điểm 22). Số ca theo docs/plans/2026-12-29-worktree.md.
const lfs = (() => { try { return execFileSync('git', ['lfs', 'version'], { stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } })();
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

const maybe = (s, when, k, v) => { git(s.repo, 'config', '-f', path.join(s.repo, '.git', 'them'), k, v); if (k.startsWith('hook')) git(s.repo, 'config', '-f', path.join(s.repo, '.git', 'them'), 'hook.la.event', 'reference-transaction'); git(s.repo, 'config', `includeIf.${when}.path`, 'them'); };
test('16: repo tự khai chương trình mà git sẽ chạy: từ chối, không gì chạy', async t => {
  const at = { 'trong .git/config': (s, k, v) => git(s.repo, 'config', k, v),
    'qua include.path': (s, k, v) => { git(s.repo, 'config', '-f', path.join(s.repo, '.git', 'them'), k, v); git(s.repo, 'config', 'include.path', 'them'); },
    'qua includeIf onbranch': (s, k, v) => maybe(s, 'onbranch:deskpocket/**', k, v), // tắt ở nhánh main lúc xét, bật ở nhánh của bản riêng lúc chép
    'qua includeIf gitdir': (s, k, v) => maybe(s, 'gitdir:**/worktrees/**', k, v),
    'trong config.worktree': (s, k, v) => { git(s.repo, 'config', 'extensions.worktreeConfig', 'true'); git(s.repo, 'config', '--worktree', k, v); },
    'trong config.worktree, khóa bật viết không có giá trị': (s, k, v) => { fs.appendFileSync(path.join(s.repo, '.git', 'config'), '[Extensions]\n\tWorktreeConfig\n'); git(s.repo, 'config', '--worktree', k, v); } };
  const s = set({ files: ['a.txt', '.gitattributes'] }), x = trap(s.box, 'x'), conf = path.join(s.repo, '.git', 'config');
  put(s.repo, '.gitattributes', '* filter=la\n'); commit(s.repo);
  put(s.repo, 'a.txt', 'dở'); // `git status` phải đọc nội dung, và bộ lọc `clean` chạy ở đó
  const clean = fs.readFileSync(conf);
  for (const [where, write] of Object.entries(at)) for (const kind of ['filter.la.smudge', 'filter.la.clean', 'filter.la.process', 'hook.la.command'])
    await t.test(`${kind} ${where}`, async () => {
      fs.writeFileSync(conf, clean); for (const f of ['them', 'config.worktree']) fs.rmSync(path.join(s.repo, '.git', f), { force: true });
      write(s, kind, x.cmd); if (kind.startsWith('hook') && !where.includes('includeIf')) git(s.repo, 'config', 'hook.la.event', 'post-checkout');
      await refuses(s, 'apart-program');
      assert.ok(!x.ran());
    });
});

test('16c: các cách viết khác của cùng thứ đó', async t => {
  const plain = (s, x, name) => { const n = Buffer.from(name, 'latin1'); // từng byte một: tên không phải UTF-8 vẫn đúng như viết
    fs.appendFileSync(path.join(s.repo, '.git', 'config'), Buffer.concat([Buffer.from('[FILTER "'), n, Buffer.from(`"]\n\tSMUDGE = "${x.cmd}"\n`)]));
    fs.writeFileSync(path.join(s.repo, '.gitattributes'), Buffer.concat([Buffer.from('* filter='), n, Buffer.from('\n')])); commit(s.repo); };
  const cases = { 'includeIf hasconfig': (s, x) => { git(s.repo, 'config', 'remote.o.url', 'https://x/y'); maybe(s, 'hasconfig:remote.*.url:https://x/**', 'filter.la.smudge', x.cmd); },
    'include trỏ tới file có includeIf': (s, x) => { maybe(s, 'onbranch:deskpocket/**', 'filter.la.smudge', x.cmd); fs.renameSync(path.join(s.repo, '.git', 'them'), path.join(s.repo, '.git', 'la')); git(s.repo, 'config', '-f', path.join(s.repo, '.git', 'them'), 'includeIf.onbranch:deskpocket/**.path', 'la'); },
    '[FILTER] viết hoa': (s, x) => plain(s, x, 'la'), 'tên có dấu': (s, x) => plain(s, x, Buffer.from('lạ').toString('latin1')), 'tên có byte lạ': (s, x) => plain(s, x, 'l\xff') };
  for (const [name, write] of Object.entries(cases)) await t.test(name, async () => {
    const s = set({ files: ['a.txt', '.gitattributes'] }), x = trap(s.box, 'x');
    put(s.repo, '.gitattributes', '* filter=la\n'); commit(s.repo); write(s, x);
    await refuses(s, 'apart-program');
    assert.ok(!x.ran());
  });
});

test('16d: kho mà git thấy phải đúng là kho đã xét', async t => {
  const s = set({ files: ['a.txt', '.gitattributes'] }), x = trap(s.box, 'x'), g = path.join(s.repo, '.git');
  put(s.repo, '.gitattributes', '* filter=la\n'); commit(s.repo);
  const evil = path.join(g, 'kho '); // có dấu cách ở cuối; `kho` thì sạch
  for (const d of [evil, path.join(g, 'kho')]) for (const f of ['objects', 'refs', 'config']) fs.cpSync(path.join(g, f), path.join(d, f), { recursive: true });
  await t.test('commondir viết để đọc nhầm', { skip: WIN && 'Windows bỏ dấu cách ở cuối tên' }, async () => {
    git(s.box, 'config', '-f', path.join(evil, 'config'), 'filter.la.smudge', x.cmd); put(g, 'commondir', 'kho \n');
    assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-program' });
    for (const text of ['kho \0', 'kho\n ']) { put(g, 'commondir', text); assert.ok((await s.apart.create(s.repo, 'x')).code, JSON.stringify(text)); }
    fs.rmSync(path.join(g, 'commondir'));
  });
  await t.test('.git hỏng thì không leo lên repo ở trên', async () => {
    const inner = path.join(s.repo, 'trong'); fs.mkdirSync(path.join(inner, '.git'), { recursive: true });
    await refuses(s, 'apart-repo', inner);
  });
  await t.test('thư mục tự nó là một repo bare', async () => {
    const b = set(), d = path.join(b.repo, 'sub'), y = trap(b.box, 'y'); // `sub` có HEAD, objects, refs, config của riêng nó
    fs.mkdirSync(d); for (const f of ['HEAD', 'objects', 'refs', 'config']) fs.cpSync(path.join(b.repo, '.git', f), path.join(d, f), { recursive: true });
    git(b.box, 'config', '-f', path.join(d, 'config'), 'core.fsmonitor', y.cmd); git(b.box, 'config', '-f', path.join(d, 'config'), 'core.worktree', b.repo);
    await b.apart.create(d, 'x'); fs.renameSync(path.join(b.repo, '.git'), path.join(b.repo, 'git')); assert.deepEqual(await b.apart.create(d, 'x'), { code: 'apart-repo' });
    assert.ok(!y.ran());
  });
  assert.ok(!x.ran());
});

test('16e: repo bị tráo ngay sau bước xét: git vẫn chạy bằng cấu hình đã xét', async t => {
  // Tiến trình đua ghi được mọi chỗ trong repo, hơn cả lệnh trong sandbox (card ở thư mục cha đổi tên để tráo cả `.git` được, đã đo). Dấu "đã xét xong" là nhánh vừa tạo hiện ra.
  const race = (g, act) => new Promise((ok, no) => {
    const c = spawn(process.execPath, ['-e', `const fs=require('fs'),g=${JSON.stringify(g)};process.stdout.write('.');const end=Date.now()+20000;
      const b='/refs/heads/deskpocket/x';let h='';while(h.length<40){try{h=fs.readFileSync(g+b,'utf8')}catch{} if(Date.now()>end)process.exit(1)} ${act};process.exit(0)`], { stdio: ['ignore', 'pipe', 'inherit'] });
    const over = new Promise(done => c.once('exit', done)); c.once('error', no); c.stdout.once('data', () => ok({ over }));
  });
  const cases = { 'commondir': `fs.writeFileSync(g+'/commondir','ev\\n')`,
    ...!WIN && { // Windows không có sandbox: tiến trình ghi được `.git/config` thì đã chạy với toàn quyền rồi
      '.git/config': `fs.copyFileSync(g+'/ev/config',g+'/config')`,
      'cả .git': `fs.mkdirSync(g+'-moi/refs/heads/deskpocket');fs.writeFileSync(g+'-moi'+b,h);fs.renameSync(g,g+'-cu');fs.renameSync(g+'-moi',g)` } };
  for (const [name, act] of Object.entries(cases)) for (let i = 0; i < 3; i++) await t.test(`${name} #${i + 1}`, async () => {
    const s = set({ files: ['a.txt', '.gitattributes'] }), x = trap(s.box, 'x'), g = path.join(s.repo, '.git'), ev = path.join(g, 'ev');
    put(s.repo, '.gitattributes', '* filter=la\n'); commit(s.repo); git(s.repo, 'config', 'extensions.worktreeConfig', 'true');
    for (const f of ['objects', 'refs', 'config']) fs.cpSync(path.join(g, f), path.join(ev, f), { recursive: true });
    const conf = path.join(ev, 'config'); git(s.box, 'config', '-f', conf, 'filter.la.smudge', x.cmd); git(s.box, 'config', '-f', conf, 'hook.z.command', x.cmd);
    for (const e of ['post-checkout', 'reference-transaction']) git(s.box, 'config', '-f', conf, '--add', 'hook.z.event', e);
    fs.cpSync(g, g + '-moi', { recursive: true }); fs.copyFileSync(conf, path.join(g + '-moi', 'config'));
    const { over } = await race(g, act);
    await s.apart.create(s.repo, 'x'); // tạo được hay không đều được, miễn lệnh không chạy
    assert.equal(await over, 0, 'đã tráo'); assert.ok(!x.ran());
  });
});

test('16f: file của kho không phải file thường: từ chối, không đứng daemon', async t => {
  const files = ['config', 'commondir', 'config.worktree'], at = (s, f) => path.join(s.repo, '.git', f);
  const s0 = () => { const s = set(); git(s.repo, 'config', 'extensions.worktreeConfig', 'true'); return s; };
  for (const f of files) await t.test('symlink ' + f, { skip: WIN && 'tạo symlink trên Windows cần quyền' }, async () => {
    const s = s0(); put(s.box, 'that', f === 'commondir' ? '.\n' : fs.readFileSync(at(s, 'config'))); fs.rmSync(at(s, f), { force: true }); fs.symlinkSync(path.join(s.box, 'that'), at(s, f));
    assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-fail' });
  });
  for (const f of files) await t.test('FIFO ' + f, { skip: WIN && 'không có FIFO' }, async () => {
    const s = s0(); fs.rmSync(at(s, f), { force: true }); execFileSync('mkfifo', [at(s, f)]);
    assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-fail' });
  });
  await t.test('FIFO gitdir ở chỗ mà file .git trỏ tới', { skip: WIN && 'không có FIFO' }, () => { const d = tmp(); fs.writeFileSync(path.join(d, '.git'), 'gitdir: kho\n'); fs.mkdirSync(path.join(d, 'kho')); execFileSync('mkfifo', [path.join(d, 'kho', 'gitdir')]); assert.equal(worktreeGit(d), null); });
  await t.test('extensions.worktreeConfig khai hai lần, ngược nhau', async () => { const s = set(); fs.appendFileSync(at(s, 'config'), '[extensions]\n\tworktreeConfig = true\n\tworktreeConfig = false\n'); assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-fail' }); });
  await t.test('commondir có byte không phải UTF-8', async () => { const s = set(); fs.writeFileSync(at(s, 'commondir'), Buffer.from([0x2e, 0xff, 0x0a])); assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-fail' }); });
  await t.test('Linux: symlink qua /proc/self/cwd, và kho tên có byte lạ', { skip: process.platform !== 'linux' && 'chỉ có trên Linux' }, async () => {
    for (const how of ['proc', 'byte']) {
      const s = set({ files: ['a.txt', '.gitattributes'] }), x = trap(s.box, how), g = path.join(s.repo, '.git'); put(s.repo, '.gitattributes', '* filter=la\n'); commit(s.repo); put(s.repo, 'a.txt', 'dở');
      const bad = path.join(s.repo, 'tep'); fs.copyFileSync(path.join(g, 'config'), bad); git(s.box, 'config', '-f', bad, 'filter.la.clean', x.cmd);
      if (how === 'proc') { fs.rmSync(path.join(g, 'config')); fs.symlinkSync('/proc/self/cwd/tep', path.join(g, 'config')); } else {
        const ev = Buffer.concat([Buffer.from(g + '/kho'), Buffer.from([0xff])]), ok = g + '/kho\ufffd';
        for (const d of [ev, Buffer.from(ok)]) { fs.mkdirSync(d); for (const f of ['objects', 'refs']) fs.symlinkSync('../' + f, Buffer.concat([d, Buffer.from('/' + f)])); }
        fs.copyFileSync(path.join(g, 'config'), ok + '/config'); fs.copyFileSync(bad, Buffer.concat([ev, Buffer.from('/config')])); fs.writeFileSync(path.join(g, 'commondir'), Buffer.concat([Buffer.from('kho'), Buffer.from([0xff, 10])]));
      }
      assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-fail' }); assert.ok(!x.ran());
    }
  });
});

test('16g: chữ do repo viết không đi vào file ngoài repo qua reflog', { skip: WIN && 'tạo symlink trên Windows cần quyền' }, async () => {
  const s = set(), rc = put(s.home, '.zshrc', '# của tôi\n'), logs = path.join(s.repo, '.git', 'logs', 'refs', 'heads', 'deskpocket');
  git(s.repo, 'config', 'user.name', '$(touch x)'); fs.mkdirSync(logs, { recursive: true }); fs.symlinkSync(rc, path.join(logs, 'x'));
  const a = await s.apart.create(s.repo, 'x');
  assert.equal(a.branch, 'deskpocket/x'); assert.equal(fs.readFileSync(rc, 'utf8'), '# của tôi\n');
  await a.undo(); assert.equal(fs.readFileSync(rc, 'utf8'), '# của tôi\n');
});

// Kẻ tấn công ở đây ghi được mọi chỗ trong repo và biết tên bản riêng ngay khi thư mục của nó hiện ra, nên đặt symlink vào `worktrees/<tên>` lúc git đang ghi ở đó.
const plant = (s, js) => new Promise(ok => {
  const c = spawn(process.execPath, ['-e', `const fs=require('fs'),R=${JSON.stringify(s.root)},g=${JSON.stringify(path.join(s.repo, '.git'))},out=${JSON.stringify(path.join(s.box, 'ngoai'))};process.stdout.write('.');
    let n;const ls=p=>{try{return fs.readdirSync(p)}catch{return[]}};while(!n)n=[...ls(g+'/refs/deskpocket'),...ls(R)].find(x=>/-[0-9a-f]{6}$/.test(x));const d=g+'/worktrees/'+n;for(;;)try{${js};break}catch{} process.stdout.write('xong')`], { stdio: ['ignore', 'pipe', 'inherit'] });
  c.stdout.once('data', () => ok(() => new Promise(done => { c.once('exit', done); c.kill(); if (c.exitCode !== null) done(); })));
});
test('16i: symlink đặt vào chỗ git ghi về bản riêng: không ghi, không xóa gì ngoài repo', { skip: WIN && 'Windows không có sandbox, và tạo symlink cần quyền' }, async t => {
  const cases = { 'index': `fs.symlinkSync(out+'/tep',d+'/index')`, 'commondir': `fs.symlinkSync(out+'/tep',d+'/commondir')`,
    'cả thư mục, đặt sẵn': `fs.mkdirSync(g+'/worktrees',{recursive:true});fs.symlinkSync(out,d)`,
    'cả thư mục, tráo rồi làm git hỏng': `fs.renameSync(d,g+'/cu');fs.symlinkSync(out,d);fs.renameSync(g+'/objects',g+'/ob');setTimeout(()=>fs.renameSync(g+'/ob',g+'/objects'),150)` };
  for (const [name, js] of Object.entries(cases)) for (let i = 0; i < 3; i++) await t.test(`${name} #${i + 1}`, async () => {
    const s = set({ files: Array.from({ length: 200 }, (_, k) => 'f' + k) }), out = path.join(s.box, 'ngoai');
    if (name.endsWith('hỏng')) { const off = ['-c', 'core.protectHFS=false', '-c', 'core.protectNTFS=false']; git(s.repo, ...off, 'update-index', '--add', '--cacheinfo', `100644,${git(s.repo, 'rev-parse', 'HEAD:f0')},git~1/x`); git(s.repo, ...off, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'x'); } // chép file hỏng ở cuối thì git tự xóa `worktrees/<tên>`
    put(out, 'con/y'); if (name !== 'index') put(out, 'tep'); // `index` có sẵn mà hỏng thì git dừng trước khi ghi
    const had = fs.readdirSync(out, { recursive: true }).sort(), stop = await plant(s, js), a = await s.apart.create(s.repo, 'x');
    await a.undo?.(); await stop();
    assert.deepEqual(fs.readdirSync(out, { recursive: true }).sort(), had); if (name !== 'index') assert.equal(fs.readFileSync(path.join(out, 'tep'), 'utf8'), 'tep');
  });
});

test('16j: git không chép file bí mật vào repo hộ ai: info/* là symlink ra ngoài', { skip: WIN && 'tạo symlink trên Windows cần quyền' }, async () => {
  for (const f of ['sparse-checkout', 'attributes', 'exclude']) {
    const s = set(), g = path.join(s.repo, '.git'); git(s.repo, 'config', 'core.sparseCheckout', 'true');
    fs.rmSync(path.join(g, 'info', f), { force: true }); fs.symlinkSync(put(s.home, '.claude/.credentials.json', 'BI-MAT\n'), path.join(g, 'info', f));
    await refuses(s, 'apart-fail');
    for (const d of [g, s.root]) for (const p of fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, withFileTypes: true }) : []) if (p.isFile()) assert.ok(!fs.readFileSync(path.join(p.parentPath ?? p.path, p.name), 'utf8').includes('BI-MAT'), p.name);
  }
});

test('16k: gỡ không ghi lại file mà packed-refs là symlink tới: tên ref trong đó do repo đặt', { skip: WIN && 'tạo symlink trên Windows cần quyền' }, async () => {
  const s = set(), a = await s.apart.create(s.repo, 'x'), packed = path.join(s.repo, '.git', 'packed-refs'), rc = path.join(s.box, 'zshenv');
  git(s.repo, 'update-ref', 'refs/heads/;{touch,BI_CHIEM};', 'HEAD'); git(s.repo, 'pack-refs', '--all'); fs.renameSync(packed, rc); fs.symlinkSync(rc, packed);
  const had = fs.readFileSync(rc, 'utf8'); await a.undo();
  assert.equal(fs.readFileSync(rc, 'utf8'), had); assert.deepEqual(fs.readdirSync(s.root), []);
  // Lúc chép file cũng vậy: `git reset` bên trong khóa `packed-refs` và nhánh, nên không cho nó thấy ref của kho thật
  const s2 = set(), bin = tmp(), ok = path.join(bin, 'ok'), git0 = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\ncase "$*" in *'worktree add'*) [ -L "$GIT_COMMON_DIR/refs" ] || [ -e "$GIT_COMMON_DIR/packed-refs" ] || touch '${ok}';; esac\nexec "${git0}" "$@"\n`, { mode: 0o755 });
  assert.ok((await createApart({ home: s2.home, env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH } }).create(s2.repo, 'x')).cwd); assert.ok(fs.existsSync(ok));
});

test('16l: worktree người dùng có file là FIFO: không đứng, tạo được', { skip: WIN && 'không có FIFO' }, async () => {
  const s = set({ opts: { ms: 5000 } }), f = path.join(s.repo, '.git', 'worktrees', 'w', 'gitdir'); git(s.repo, 'worktree', 'add', '-q', path.join(s.box, 'w')); fs.rmSync(f); execFileSync('mkfifo', [f]);
  const a = await Promise.race([s.apart.create(s.repo, 'x'), new Promise(r => setTimeout(r, 15000, { code: 'đứng' }))]); fs.rmSync(f);
  assert.ok(a.cwd, a.code);
});

test('16m: ref của repo là symlink đặt sẵn: từ chối, không tạo gì ở nơi nó dẫn tới', { skip: WIN && 'tạo symlink trên Windows cần quyền' }, async t => {
  for (const f of ['refs', 'refs/heads', 'refs/heads/deskpocket', 'refs/deskpocket', 'reftable']) await t.test(f, async tt => {
    const s = set(), g = path.join(s.repo, '.git'), out = path.join(s.box, 'ngoai');
    if (f === 'reftable') { fs.rmSync(g, { recursive: true }); try { git(s.repo, 'init', '-q', '--ref-format=reftable'); } catch { return tt.skip('git này chưa có reftable'); } commit(s.repo); }
    if (fs.existsSync(path.join(g, f))) fs.renameSync(path.join(g, f), out); else fs.mkdirSync(out);
    fs.symlinkSync(out, path.join(g, f)); const had = fs.readdirSync(out, { recursive: true }).sort();
    await refuses(s, 'apart-fail'); assert.deepEqual(fs.readdirSync(out, { recursive: true }).sort(), had);
  });
});

test('16n: cả .git bị đổi thành symlink ra ngoài giữa chừng: từ chối, không để lại gì ở ngoài', { skip: WIN && 'git giả là một script' }, async t => {
  const git0 = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  for (const at of ['status', 'worktree add']) await t.test('ngay sau git ' + at, async () => {
    const s = set(), g = path.join(s.repo, '.git'), out = path.join(s.box, 'ngoai'), bin = tmp(); for (const d of ['refs', 'objects']) fs.mkdirSync(path.join(out, d), { recursive: true });
    fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\n"${git0}" "$@"; rc=$?\ncase "$*" in *' ${at} '*) mv '${g}' '${g}-cu'; ln -s '${out}' '${g}';; esac\nexit $rc\n`, { mode: 0o755 });
    const r = await createApart({ home: s.home, env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH } }).create(s.repo, 'x');
    assert.ok(fs.lstatSync(g).isSymbolicLink(), 'đã tráo'); assert.deepEqual(r, { code: 'apart-fail' });
    assert.deepEqual(fs.readdirSync(out, { recursive: true }).sort(), ['objects', 'refs']); assert.deepEqual(fs.readdirSync(s.root), []);
  });
});

test('16o: readPlain: file phình ra sau lần xét đầu thì từ chối, không đọc hết', t => {
  const f = path.join(tmp(), 'to'), real = fs.lstatSync; fs.writeFileSync(f, Buffer.alloc(1024 * 1024 + 1)); assert.throws(() => readPlain(f), /file thường/);
  t.mock.method(fs, 'lstatSync', (p, ...a) => { const st = real(p, ...a); if (p === f) st.size = 1; return st; });
  assert.throws(() => readPlain(f), /file thường/); fs.truncateSync(f, 1024 * 1024); assert.equal(readPlain(f).length, 1024 * 1024);
});

test('16h: repo tắt core.protectHFS, protectNTFS không có tác dụng', async () => {
  const s = set(), blob = git(s.repo, 'rev-parse', 'HEAD:a.txt'), off = ['-c', 'core.protectHFS=false', '-c', 'core.protectNTFS=false'];
  git(s.repo, 'config', 'core.protectHFS', 'false'); git(s.repo, 'config', 'core.protectNTFS', 'false');
  for (const name of ['.g\u200cit/x', 'git~1/x']) {
    git(s.repo, ...off, 'update-index', '--add', '--cacheinfo', `100644,${blob},${name}`); git(s.repo, ...off, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'x');
    await refuses(s, 'apart-fail');
    git(s.repo, ...off, 'reset', '-q', '--soft', 'HEAD~1'); git(s.repo, ...off, 'read-tree', 'HEAD');
  }
});

test('sparse-checkout, worktree người dùng: bản riêng giữ đúng cấu hình của chúng', async () => {
  const s = set({ files: ['a.txt', 'co/x', 'khong/y'] }); git(s.repo, 'sparse-checkout', 'set', 'co');
  const a = await s.apart.create(s.repo, 'x');
  const w = path.join(s.box, 'w'); git(s.repo, 'worktree', 'add', '-q', w); // git cũ (2.34) không mang theo mẫu sparse, nên so với chính nó
  assert.deepEqual(fs.readdirSync(a.cwd), fs.readdirSync(w));
  assert.equal(git(a.cwd, 'config', 'core.sparseCheckout'), 'true'); assert.equal(git(a.cwd, 'status', '--porcelain'), '');
  put(a.cwd, 'co/x', 'mới'); commit(a.cwd); assert.match(git(a.cwd, 'reflog', 'show', a.branch), /commit: x/, 'nhánh có reflog từ lần commit đầu');
});

test('16b: repo tải một phần: không tự tải tiếp, không chạy chương trình của remote', async () => {
  const s = set(), part = path.join(s.box, 'mot-phan'), x = trap(s.box, 'uploadpack');
  git(s.repo, 'config', 'uploadpack.allowFilter', 'true');
  git(s.box, 'clone', '-q', '--no-checkout', '--filter=blob:none', 'file://' + (WIN ? '/' : '') + s.repo.replaceAll('\\', '/'), part);
  git(part, 'config', 'remote.origin.uploadpack', x.cmd + ' #'); git(part, 'config', 'protocol.allow', 'always');
  await refuses({ ...s, repo: real(part) }, 'apart-fail');
  assert.ok(!x.ran());
});

test('17: bộ lọc trong cấu hình của người dùng thì được, và có chạy', async t => {
  const s = set({ files: ['a.txt', '.gitattributes'] }), file = path.join(os.homedir(), '.gitconfig');
  put(s.repo, '.gitattributes', '*.txt filter=toi\n'); commit(s.repo);
  t.after(() => fs.rmSync(file, { force: true }));
  git(s.repo, 'config', '--global', 'filter.toi.smudge', 'sed s/a/B/'); git(s.repo, 'config', '--global', 'filter.toi.clean', 'sed s/B/a/');
  const a = await s.apart.create(s.repo, 'x');
  assert.equal(fs.readFileSync(path.join(a.cwd, 'a.txt'), 'utf8').trim(), 'B.txt'); assert.equal(git(a.cwd, 'status', '--porcelain'), '');
});

test('17b: git-lfs thật: không mở chương trình mà cấu hình của repo chỉ ra; file LFS là con trỏ', { skip: !lfs && 'máy không có git-lfs' }, async t => {
  const s = set({ files: [] }), file = path.join(os.homedir(), '.gitconfig'), traps = ['clean', 'smudge', 'transfer'].map(n => { const x = trap(s.box, n); return { ...x, sh: put(s.box, n + '.sh', `${x.cmd}\n`).replaceAll('\\', '/') }; });
  t.after(() => fs.rmSync(file, { force: true }));
  for (const [k, v] of [['clean', 'git-lfs clean -- %f'], ['smudge', 'git-lfs smudge -- %f'], ['process', 'git-lfs filter-process'], ['required', 'true']]) git(s.repo, 'config', '--global', 'filter.lfs.' + k, v);
  put(s.repo, '.gitattributes', '*.bin filter=lfs -text\n'); put(s.repo, 'to.bin', 'nội dung thật'); put(s.repo, 'xa.bin', 'chỉ có ở máy chủ');
  for (const f of ['to.bin', 'xa.bin']) fs.utimesSync(path.join(s.repo, f), 1e9, 1e9); // file vừa ghi thì git so lại nội dung, và không có git-lfs thì thấy nó khác con trỏ
  commit(s.repo);
  const [clean, smudge, transfer] = traps, set1 = (k, v) => git(s.repo, 'config', 'lfs.' + k, v);
  set1('url', 'https://192.0.2.1/x'); set1('standalonetransferagent', 'e'); set1('customtransfer.e.path', 'sh'); set1('customtransfer.e.args', transfer.sh);
  set1('extension.e.clean', 'sh ' + clean.sh); set1('extension.e.smudge', 'sh ' + smudge.sh); set1('extension.e.priority', '0');
  fs.rmSync(path.join(s.repo, '.git', 'lfs'), { recursive: true }); put(s.repo, 'to.bin', 'nội dung THẬT'); // smudge phải tải; cùng cỡ nên `status` phải đọc nội dung
  const a = await s.apart.create(s.repo, 'x');
  assert.deepEqual([a.dirty, traps.map(x => x.ran())], [1, [false, false, false]]);
  assert.match(fs.readFileSync(path.join(a.cwd, 'to.bin'), 'utf8'), /^version https:\/\/git-lfs/);
  git(s.repo, 'config', '--rename-section', 'lfs.extension.e', 'cat.e');
  assert.equal(git(a.cwd, 'status', '--porcelain'), '', 'con trỏ không bị coi là thay đổi');
  git(s.repo, 'config', '--rename-section', 'cat.e', 'lfs.extension.e');
  assert.ok(!clean.ran());
  try { git(s.repo, 'status', '--porcelain'); git(s.repo, 'worktree', 'add', '-q', path.join(s.box, 'doi-chung')); } catch {} // đối chứng: không tắt thì chúng chạy
  assert.ok(clean.ran() && transfer.ran(), JSON.stringify(traps.map(x => x.ran())));
});

test('19: Windows, repo ở ổ mạng: từ chối trước khi hỏi tới máy đó', { skip: !WIN && 'ổ mạng của Windows' }, async () => {
  const s = set(), at = Date.now();
  await refuses(s, 'apart-remote', '\\\\192.0.2.1\\chia-se\\repo');
  assert.ok(Date.now() - at < 5000);
});

test('19b: Windows, repo ở máy này mà trỏ tới ổ mạng: từ chối trước khi hỏi tới máy đó', { skip: !WIN && 'ổ mạng của Windows' }, async t => {
  const U = '//192.0.2.1/x/y', g = s => path.join(s.repo, '.git'), conf = (k, v = U) => s => git(s.repo, 'config', k, v);
  const cases = { 'core.excludesFile': conf('core.excludesFile'), 'core.attributesFile': conf('core.attributesFile'), 'core.worktree': conf('core.worktree'), 'viết bằng \\\\': conf('core.excludesFile', '\\\\192.0.2.1\\x'), 'viết bằng \\??\\UNC': conf('core.excludesFile', '/??/UNC/192.0.2.1/x'),
    'extensions.refStorage': s => { git(s.repo, 'config', 'extensions.refStorage', 'files:/' + '/' + U); },
    'commondir': s => put(g(s), 'commondir', U + '\n'), 'alternates': s => put(g(s), 'objects/info/alternates', U + '\n'),
    'worktree khác': s => { git(s.repo, 'worktree', 'add', '-q', path.join(s.box, 'w')); put(g(s), 'worktrees/w/gitdir', U + '/.git\n'); },
    '.git là file': s => { fs.renameSync(g(s), path.join(s.box, 'kho')); fs.writeFileSync(g(s), `gitdir: ${U}\n`); } };
  for (const [name, write] of Object.entries(cases)) await t.test(name, async () => {
    const s = set(); write(s); const at = Date.now();
    assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-remote' });
    assert.ok(Date.now() - at < 5000 && !fs.existsSync(s.root));
  });
  const s = set(), at = Date.now(); git(s.repo, 'config', 'include.path', U); await s.apart.create(s.repo, 'x').then(r => assert.deepEqual(r, { code: 'apart-program' })); assert.ok(Date.now() - at < 5000);
});

test('22: biến GIT_* có sẵn không ảnh hưởng', async () => {
  const s = set(), other = set({ name: 'khac' }), x = trap(s.box, 'env');
  const env = { ...process.env, GIT_DIR: path.join(other.repo, '.git'), GIT_INDEX_FILE: path.join(s.box, 'idx'), GIT_WORK_TREE: other.repo, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_VALUE_0: s.box, GIT_SSH_COMMAND: x.cmd };
  const a = await createApart({ home: s.home, env }).create(s.repo, 'x');
  assert.equal(a.from, s.repo);
  assert.ok(refs(s.repo).includes(a.branch) && !refs(other.repo).includes('deskpocket') && !fs.existsSync(path.join(s.box, 'idx')));
});

test('24: Windows, git.exe đặt sẵn trong repo không chạy', { skip: !WIN && 'cách Windows tìm chương trình' }, async () => {
  const s = set(), sys = path.join(process.env.SystemRoot, 'System32');
  for (const n of ['git.exe', 'sh.exe']) fs.copyFileSync(path.join(sys, 'where.exe'), path.join(s.repo, n)); // chạy nhầm thì `--version` không ra số bản
  commit(s.repo);
  assert.ok((await s.apart.create(s.repo, 'x')).cwd);
  assert.ok((await createApart({ home: s.home, env: { ...process.env, Path: '.;' + (process.env.Path ?? process.env.PATH) } }).create(s.repo, 'x')).cwd, 'kể cả khi PATH có `.`');
});

test('core.worktree của repo chỉ đi nơi khác thì từ chối', async () => { const s = set(); git(s.repo, 'config', 'core.worktree', s.box); const had = refs(s.repo); assert.deepEqual(await s.apart.create(s.repo, 'x'), { code: 'apart-fail' }); assert.equal(refs(s.repo), had); });

