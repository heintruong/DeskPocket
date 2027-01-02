// Cài từ gói (scripts/launch.mjs), đọc zip (daemon/unzip.js) và các file của gói (scripts/pack.mjs): node scripts/install-test.mjs. Gói giả, thư mục tạm, không mạng.
// Bảng ca: docs/plans/2027-01-01-zip-kem-node-pwa.md phần B, F.
import { WIN } from './fake-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP, CMD, NODE, START, back, baseDir, baseOf, currentOf, previousOf, prune, settle, unpack, use, versions } from './launch.mjs';
import { unzip, unzipAll } from '../daemon/unzip.js';

const root = fileURLToPath(new URL('..', import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-cài (1) & 100% ')), git = (args, o) => { const r = spawnSync('git', args, { maxBuffer: 1 << 28, ...o }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; };
const write = (dir, files) => { for (const [f, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); } };
const read = (...f) => fs.readFileSync(path.join(...f), 'utf8');
/** Gói giả của bản `v`: start.mjs in ra bản, tham số và Node đang chạy nó. `real`: kèm Node thật của máy này, chỉ cho ca chạy nó, vì mỗi lần cài là thêm 150 MB ở thư mục tạm. */
let n = 0;
function pack(v, { inside = v, app, real } = {}) {
  const src = path.join(tmp, `ma-${++n}`), dir = path.join(tmp, `goi-${n}`, 'DeskPocket'); fs.mkdirSync(dir, { recursive: true });
  write(src, { 'daemon/package.json': JSON.stringify({ version: inside }), 'scripts/start.mjs': `console.log(JSON.stringify([${JSON.stringify(v)}, process.argv.slice(2), process.execPath])); process.exitCode = process.argv[2] === 'hỏng' ? 7 : 0;`,
    'scripts/launch.mjs': read(root, 'scripts/launch.mjs') + `\n// ${v}`, [`scripts/${START}`]: read(root, 'scripts', START), 'extension/manifest.json': v, 'src/a b.js': v, 'scripts/keeper.mjs': '//', 'daemon/server.js': '//' });
  assert.equal(spawnSync('tar', ['-czf', path.join('..', path.basename(path.dirname(dir)), 'DeskPocket', APP), ...fs.readdirSync(src)], { cwd: src }).status, 0);
  if (app) fs.writeFileSync(path.join(dir, APP), app);
  write(dir, { version: v }); fs.copyFileSync(path.join(root, 'scripts/launch.mjs'), path.join(dir, 'launch.mjs')); fs.copyFileSync(path.join(root, 'scripts', START), path.join(dir, START)); const node = path.join(tmp, NODE); if (!real) fs.writeFileSync(path.join(dir, NODE), 'node giả'); else { if (!fs.existsSync(node)) fs.copyFileSync(process.execPath, node); fs.linkSync(node, path.join(dir, NODE)); }
  return dir;
}

try {
  { // chỗ cài
    assert.equal(baseDir({ LOCALAPPDATA: 'C:\\Users\\Hà\\AppData\\Local' }, 'C:\\Users\\Hà', 'win32'), 'C:\\Users\\Hà\\AppData\\Local\\DeskPocket');
    assert.equal(baseDir({}, 'C:\\Users\\Hà', 'win32'), 'C:\\Users\\Hà\\AppData\\Local\\DeskPocket');
    assert.equal(baseDir({}, '/Users/hà', 'darwin'), '/Users/hà/Library/Application Support/DeskPocket'); assert.equal(baseDir({}, '/home/hà', 'linux'), '/home/hà/.local/share/deskpocket'); }

  const base = path.join(tmp, 'chỗ cài'), a = pack('0.5.0'), b = pack('0.10.0');
  assert.equal(currentOf(base), null); assert.deepEqual(versions(base), []);
  assert.equal(await unpack(a, base), '0.5.0'); assert.equal(baseOf(path.join(base, 'versions', '0.5.0')), null, 'mới bung, chưa dùng');
  await use(base, '0.5.0'); assert.equal(previousOf(base), null, 'lần cài đầu không có gì để quay về'); assert.equal(read(base, 'current'), '0.5.0'); assert.equal(read(base, 'versions/0.5.0/src/a b.js'), '0.5.0');
  assert.equal(baseOf(path.join(base, 'versions', '0.5.0')), base); assert.equal(baseOf(root), null, 'bản clone không phải bản cài');
  assert.match(read(base, 'launch.mjs'), /\/\/ 0\.5\.0$/); assert.equal(read(base, 'extension/manifest.json'), '0.5.0'); assert.ok(fs.existsSync(path.join(base, NODE)));

  // cập nhật: bung cạnh bản đang dùng, bản đó không đổi cho tới `use`
  fs.writeFileSync(path.join(base, 'versions/0.5.0/src/dau.js'), 'còn nguyên'); await unpack(b, base); assert.equal(currentOf(base), '0.5.0');
  assert.equal(await unpack(a, base), '0.5.0', 'có sẵn thì thôi'); assert.equal(read(base, 'versions/0.5.0/src/dau.js'), 'còn nguyên');
  await use(base, '0.10.0'); assert.equal(previousOf(base), '0.5.0', 'chưa chạy được lần nào thì còn nhớ bản trước'); assert.equal(currentOf(base), '0.10.0'); assert.equal(read(base, 'extension/manifest.json'), '0.10.0'); assert.deepEqual(versions(base), ['0.10.0', '0.5.0'], '0.10 mới hơn 0.5');

  // bản mới không chạy được: về bản trước, và lần sau bung lại từ gói. Chạy được rồi thì thôi nhớ
  await back(base, '0.5.0', '0.10.0'); assert.equal(currentOf(base), '0.5.0'); assert.equal(previousOf(base), null); assert.deepEqual(versions(base), ['0.5.0']);
  { const c = pack('0.11.0'), at = path.join(tmp, 'nâng hai lần'); for (const d of [a, b, c]) await unpack(d, at); await use(at, '0.5.0'); settle(at); await use(at, '0.10.0'); await use(at, '0.11.0'); assert.equal(previousOf(at), '0.5.0', 'nâng hai lần liền: quay về bản đã chạy được, không phải bản chưa ai mở');
    fs.rmSync(path.join(at, 'versions/0.5.0/extension'), { recursive: true }); await assert.rejects(back(at, '0.5.0', '0.11.0')); assert.equal(previousOf(at), '0.5.0', 'quay về đứt giữa chừng: lần sau còn quay về được'); }
  await unpack(b, base); await use(base, '0.10.0'); settle(base); assert.equal(previousOf(base), null); assert.deepEqual(versions(base), ['0.10.0', '0.5.0']);
  // file của một bản mất, hay rỗng vì mất điện lúc ghi: mở lại gói là lành
  for (const hurt of [f => fs.rmSync(f), f => fs.writeFileSync(f, '')]) { hurt(path.join(base, 'versions/0.10.0/daemon/server.js')); assert.equal(currentOf(base), '0.5.0'); await unpack(b, base); assert.equal(currentOf(base), '0.10.0'); }
  { // lần cài đầu đứt sau khi bung, trước khi ghi `current`: bấm lại là xong, không kẹt mãi
    const half = path.join(tmp, 'cài dở'); await unpack(pack('0.5.0', { real: true }), half); fs.copyFileSync(path.join(a, 'launch.mjs'), path.join(half, 'launch.mjs')); const r = spawnSync(process.execPath, [path.join(half, 'launch.mjs')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr); assert.equal(read(half, 'current'), '0.5.0'); assert.equal(baseOf(path.join(half, 'versions', '0.5.0')), half); fs.rmSync(half, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }

  { // file nhớ không xóa được (Windows: đang bị giữ; ở đây là một thư mục) thì vẫn đổi bản được
    const at = path.join(tmp, 'không xóa được'); await unpack(a, at); for (const f of ['bad', 'previous']) fs.mkdirSync(path.join(at, f), { recursive: true }); await use(at, '0.5.0'); settle(at); assert.equal(currentOf(at), '0.5.0'); }

  { // file nhớ không xóa được (Windows: đang bị giữ; ở đây là một thư mục) thì vẫn đổi bản được
    const at = path.join(tmp, 'không xóa được'); await unpack(a, at); for (const f of ['bad', 'previous']) fs.mkdirSync(path.join(at, f), { recursive: true }); await use(at, '0.5.0'); settle(at); assert.equal(currentOf(at), '0.5.0'); }

  // `current` hỏng, hay trỏ vào bản không còn: dùng bản mới nhất đang có
  for (const bad of ['', '..\\..\\x', '../../x', '9.9.9', '0.5']) { fs.writeFileSync(path.join(base, 'current'), bad); assert.equal(currentOf(base), '0.10.0', JSON.stringify(bad)); }
  fs.rmSync(path.join(base, 'current')); assert.equal(currentOf(base), '0.10.0');

  // gói hỏng: không để lại gì, bản đang có còn nguyên
  const before = fs.readdirSync(path.join(base, 'versions'));
  for (const [dir, why] of [[pack('0.11.0', { app: Buffer.from('không phải gói') }), /không bung được/], [pack('0.11.0', { inside: '0.9.0' }), /bên trong là 0\.9\.0/], [pack('../x'), /không đúng dạng/]]) await assert.rejects(unpack(dir, base), why);
  { const cut = pack('0.11.0'), f = path.join(cut, APP); fs.truncateSync(f, Math.floor(fs.statSync(f).size / 2)); await assert.rejects(unpack(cut, base), /không bung được/, 'tải dở'); }
  assert.deepEqual(fs.readdirSync(path.join(base, 'versions')), before);
  await Promise.all([unpack(pack('0.12.0'), base), unpack(pack('0.12.0'), base)]); assert.ok(versions(base).includes('0.12.0'), 'hai lần cùng lúc');

  fs.mkdirSync(path.join(base, 'versions/.new-1/x'), { recursive: true }); fs.mkdirSync(path.join(base, 'versions/cua-toi'));
  prune(base, ['0.12.0', '0.10.0']); assert.deepEqual(fs.readdirSync(path.join(base, 'versions')).sort(), ['0.10.0', '0.12.0', 'cua-toi'], 'giữ hai bản, không đụng thứ lạ');

  { // bấm file trong thư mục vừa giải nén, chỗ cài nằm trong nhà giả
    const a = pack('0.5.0', { real: true }), b = pack('0.10.0', { real: true });
    const env = { ...process.env, LOCALAPPDATA: path.join(os.homedir(), 'AppData', 'Local') }, at = baseDir(env);
    const go = (dir, args = []) => { const r = spawnSync(path.join(dir, NODE), [path.join(dir, 'launch.mjs'), ...args], { encoding: 'utf8', env }); return [r.status, `${r.stdout}${r.stderr}`]; };
    const said = ([code, out], want = 0) => { assert.equal(code, want, out); return JSON.parse(out.trim().split('\n').at(-1)); };
    assert.deepEqual(said(go(a, ['--no-open', 'có dấu & cách'])), ['0.5.0', ['--no-open', 'có dấu & cách'], path.join(at, 'versions', '0.5.0', NODE)], 'chạy bằng Node đi kèm, từ chỗ cài');
    fs.rmSync(path.dirname(a), { recursive: true, force: true }); assert.equal(said(go(at))[0], '0.5.0', 'xóa thư mục giải nén rồi vẫn mở được');
    assert.equal(said(go(b))[0], '0.10.0', 'zip mới hơn: cài'); fs.rmSync(path.join(at, 'current')); assert.equal(said(go(b))[0], '0.10.0'); assert.equal(read(at, 'current'), '0.10.0', 'lần cài trước đứt: mở lại zip là lành'); assert.equal(said(go(pack('0.6.0', { real: true })))[0], '0.10.0', 'zip cũ hơn: không hạ bản'); assert.deepEqual(versions(at), ['0.10.0', '0.5.0']);
    await back(at, '0.5.0', '0.10.0'); { const r = go(b); assert.equal(said(r)[0], '0.5.0', 'zip của bản đã hỏng: không thử lại mỗi lần mở'); assert.match(r[1], /0\.10\.0 đã không chạy được/); } assert.equal(said(go(pack('0.11.0', { real: true })))[0], '0.11.0', 'bản mới hơn nữa thì cài'); assert.ok(!fs.existsSync(path.join(at, 'bad')));
    assert.equal(said(go(at, ['hỏng']), 7)[0], '0.11.0', 'mã thoát đi ra ngoài');
    fs.rmSync(path.join(at, 'versions'), { recursive: true }); const [code, out] = go(at); assert.equal(code, 1); assert.match(out, /không thấy bản nào/);
    if (!WIN) { // file để bấm: trong thư mục giải nén (mất quyền chạy của Node vẫn mở được), ở chỗ cài, qua đường dẫn có dấu cách, và khi chỉ kéo riêng nó ra
      const sh = (f, args = []) => { const r = spawnSync('sh', [f, ...args], { cwd: os.homedir(), encoding: 'utf8', env, input: '' }); return [r.status, `${r.stdout}${r.stderr}`]; }, d = pack('0.12.0', { real: true }); fs.rmSync(path.join(d, NODE)); fs.copyFileSync(process.execPath, path.join(d, NODE)); fs.chmodSync(path.join(d, NODE), 0o644);
      assert.deepEqual(said(sh(path.join(d, START), ['a b', '$x']))[1], ['a b', '$x']); assert.ok(fs.statSync(path.join(at, CMD)).mode & 0o100); const r = spawnSync(path.join(at, CMD), ['c'], { encoding: 'utf8', env, input: '' }); assert.deepEqual(said([r.status, `${r.stdout}${r.stderr}`]).slice(0, 2), ['0.12.0', ['c']]); assert.equal(said(sh(path.join(at, CMD), ['hỏng']), 7)[0], '0.12.0', 'mã thoát đi ra ngoài');
      const link = path.join(tmp, 'lối tắt'); fs.symlinkSync(path.join(at, CMD), link); { const r = spawnSync(link, ['d'], { encoding: 'utf8', env: { ...env, CDPATH: '/' }, input: '' }); assert.deepEqual(said([r.status, `${r.stdout}${r.stderr}`])[1], ['d'], 'qua symlink'); }
      const alone = path.join(tmp, 'một mình.sh'); fs.copyFileSync(path.join(d, START), alone); const [c, t] = sh(alone); assert.equal(c, 1); assert.match(t, /Chưa giải nén/); }
    if (WIN) {
      const cmd = (dir, args) => { const r = spawnSync(process.env.ComSpec, ['/d', '/c', `.\\${CMD}`, ...args], { cwd: dir, encoding: 'utf8', env, input: '' }); return [r.status, `${r.stdout}${r.stderr}`]; };
      assert.deepEqual(said(cmd(b, ['a', 'b']))[1], ['a', 'b']); fs.rmSync(path.join(b, 'launch.mjs')); const [c, t] = cmd(b, []); assert.equal(c, 1); assert.match(t, /Chưa giải nén/); }
  }

  { // đọc zip: của git (như khi phát hành), nén và không nén
    const dir = path.join(tmp, 'zip'), names = ['DeskPocket/a.txt', 'DeskPocket/b.bin']; write(dir, { 'a.txt': 'chữ '.repeat(5000), 'b.bin': Buffer.from([0, 1, 2, 255]), 'thừa.txt': 'x' }); git(['init', '-q'], { cwd: dir }); // kho riêng: bài này cũng chạy ở bản chép không có .git
    const zip = (...more) => git(['archive', '--format=zip', ...more, '--prefix=DeskPocket/', ...['a.txt', 'b.bin', 'thừa.txt'].map(f => `--add-file=${path.join(dir, f)}`), '4b825dc642cb6eb9a060e54bf8d69288fbee4904'], { cwd: dir });
    for (const z of [zip(), zip('-0')]) { const m = unzip(z, names); assert.deepEqual([...m.keys()].sort(), names); assert.equal(m.get(names[0]).toString(), 'chữ '.repeat(5000)); assert.deepEqual([...m.get(names[1])], [0, 1, 2, 255]); }
    const z = zip('-0'), bad = Buffer.from(z); bad[z.indexOf('chữ chữ') + 1] ^= 1; assert.throws(() => unzip(bad, names), /hỏng/, 'sai một bit');
    for (const [what, buf] of [['trống', Buffer.alloc(0)], ['không phải zip', Buffer.alloc(5000, 65)], ['cụt đầu', z.subarray(200)], ['cụt đuôi', z.subarray(0, -30)]]) assert.throws(() => unzip(buf, names), /hỏng/, what);
    assert.throws(() => unzip(z, ['DeskPocket/c']), /thiếu/); assert.throws(() => unzip(z, names, 1000), /hỏng/, 'quá lớn');
    const bomb = Buffer.from(zip()), at = bomb.lastIndexOf('DeskPocket/a.txt') - 46; bomb.writeUInt32LE(10, at + 24); assert.throws(() => unzip(bomb, names), { code: 'get-unpack' }, 'bung ra nhiều hơn mục lục khai'); }

  { // bung cả zip (bản zip nhẹ trên Linux): bỏ thư mục ngoài cùng, tên ra ngoài thì không ghi gì
    const src = path.join(tmp, 'cả zip'), to = path.join(tmp, 'ra đây'), make = (prefix, f) => git(['archive', '--format=zip', `--prefix=${prefix}`, `--add-file=${path.join(src, f)}`, '--prefix=DeskPocket/sub/', `--add-file=${path.join(src, 'b.command')}`, '4b825dc642cb6eb9a060e54bf8d69288fbee4904'], { cwd: src }); write(src, { 'a.txt': 'a', 'b.command': 'b' }); git(['init', '-q'], { cwd: src });
    unzipAll(make('DeskPocket/', 'a.txt'), to); assert.equal(read(to, 'a.txt'), 'a'); assert.equal(read(to, 'sub/b.command'), 'b'); if (!WIN) assert.ok(fs.statSync(path.join(to, 'sub/b.command')).mode & 0o100);
    const evil = path.join(tmp, 'zip xấu'); for (const p of ['DeskPocket/../../', 'DeskPocket//', '']) { assert.throws(() => unzipAll(make(p, 'a.txt'), path.join(evil, 'trong')), { code: 'get-unpack' }, p); assert.ok(!fs.existsSync(evil), p); } }

  if (fs.existsSync(path.join(root, '.git'))) { // gói phát hành phải có đủ những file mà app nạp, và zip nhẹ không được có node_modules: bản 0.3.0 không cập nhật được lên zip như vậy
    const { INSIDE } = await import('./pack.mjs'), inside = git(['ls-files', '-z', ...INSIDE], { cwd: root }).toString().split('\0').filter(Boolean), all = git(['ls-files', '-z'], { cwd: root }).toString();
    assert.ok(!/(^|[\0/])node_modules\//.test(all)); assert.ok(!inside.some(f => f.startsWith('daemon/test/')));
    for (const f of inside.filter(f => /^(daemon|scripts)\/.*\.m?js$/.test(f))) for (const [, to] of read(root, f).matchAll(/^\s*(?:import|export)\b[^'"\n]*?from '(\.[^']+)'|^import '(\.[^']+)'/gm)) if (to) assert.ok(inside.includes(path.posix.join(path.posix.dirname(f), to)), `${f} nạp ${to} mà gói không có`);
    for (const f of inside.filter(f => f.startsWith('daemon/'))) assert.ok(!/scripts\/(update|start|setup)\.mjs'/.test(read(root, f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')), `${f}: bản zip nhẹ vừa cập nhật còn giữ module cũ của file đó`);
    assert.ok(!/[^\r]\n/.test(read(root, 'scripts/DeskPocket.cmd')), 'scripts/DeskPocket.cmd phải là CRLF'); for (const f of ['DeskPocket.sh', 'DeskPocket-macos.sh']) { assert.ok(!/\r/.test(read(root, 'scripts', f)), `${f} phải là LF`); if (!WIN) assert.equal(spawnSync('sh', ['-n', path.join(root, 'scripts', f)]).status, 0, f); } }
} finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }
console.log('✓ install');
