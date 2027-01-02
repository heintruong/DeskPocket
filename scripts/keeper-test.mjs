// Trông coi (scripts/keeper.mjs) và cách mở của bản cài (scripts/start.mjs): node scripts/keeper-test.mjs. Chỗ cài giả với daemon giả, nhà giả cho từng ca. Bảng ca: docs/plans/2027-01-01-zip-kem-node-pwa.md phần E.
import { WIN, envOf } from './fake-home.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { NODE, currentOf, previousOf, use, versions } from './launch.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-trông coi & '))), pids = new Set();
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
/** Daemon giả: ghi tham số vào `chay.log`, rồi làm theo `lam-<bản>` ở nhà: `ok` nghe và chờ lệnh ở file `lenh` (mã thoát), `im` sống mà không nghe, số là thoát ngay với mã đó. */
const SERVER = `import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
const own = path.join(os.homedir(), '.deskpocket'), v = JSON.parse(fs.readFileSync(new URL('package.json', import.meta.url))).version, args = process.argv.slice(2), port = +args[args.indexOf('--port') + 1], f = n => path.join(own, n);
fs.appendFileSync(f('chay.log'), JSON.stringify({ v, args, pid: process.pid, cwd: process.cwd(), path: process.env.PATH }) + '\\n'); const how = fs.existsSync(f('lam-' + v)) ? fs.readFileSync(f('lam-' + v), 'utf8') : 'ok';
if (/^\\d+$/.test(how)) { console.error('daemon giả hỏng có chủ ý'); process.exit(+how); }
if (how === 'ok') http.createServer((q, r) => r.end('<title>DeskPocket</title>')).listen(port, '127.0.0.1', () => fs.writeFileSync(f('daemon.json'), JSON.stringify({ pid: process.pid, port, version: v })));
setInterval(() => { let c; try { c = fs.readFileSync(f('lenh'), 'utf8'); fs.rmSync(f('lenh')); } catch { return; } fs.rmSync(f('daemon.json'), { force: true }); process.exit(+c); }, 50);`;

const node = path.join(tmp, NODE); fs.copyFileSync(process.execPath, node); // chép một lần rồi liên kết cứng: mỗi ca một bản thì hết chỗ ở /tmp
let n = 0;
async function setup(how = {}, more = {}) {
  const dir = path.join(tmp, String(++n)), home = path.join(dir, 'nhà'), own = path.join(home, '.deskpocket'), base = path.join(dir, 'chỗ cài'), port = await freePort(); fs.mkdirSync(own, { recursive: true }); fs.mkdirSync(path.join(home, 'tmp'));
  const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  for (const v of ['0.5.0', '0.6.0', '0.4.0']) { const at = path.join(base, 'versions', v); fs.mkdirSync(path.join(at, 'extension'), { recursive: true }); fs.cpSync(path.join(root, 'scripts'), path.join(at, 'scripts'), { recursive: true, filter: f => !/-(test|check)\.mjs$/.test(f) });
    write(path.join(at, 'daemon/server.js'), SERVER); for (const f of ['rundir.js', 'paths.js']) fs.copyFileSync(path.join(root, 'daemon', f), path.join(at, 'daemon', f)); write(path.join(at, 'daemon/package.json'), JSON.stringify({ version: v, type: 'module' })); fs.linkSync(node, path.join(at, NODE)); }
  await use(base, '0.5.0'); for (const [v, x] of Object.entries(how)) write(path.join(own, 'lam-' + v), x);
  const env = { ...envOf(home, path.join(home, 'tmp')), TERM: 'dumb', ...more }, file = f => path.join(own, f), read = f => { try { return fs.readFileSync(file(f), 'utf8'); } catch { return ''; } };
  const go = (f, args = []) => { const c = spawn(path.join(base, 'versions/0.5.0', NODE), [path.join(base, 'versions/0.5.0/scripts', f), ...args, '--port', String(port)], { env, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; for (const s of [c.stdout, c.stderr]) s.on('data', d => { out += d; }); pids.add(c.pid); return new Promise(r => c.once('exit', code => setTimeout(() => r([code, out]), 50))); };
  const runs = () => read('chay.log').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).map(r => (pids.add(r.pid), r));
  const until = async (f, what) => { for (const end = Date.now() + 40_000; Date.now() < end; await wait(50)) if (f()) return; throw new Error(`quá lâu: ${what}\n${read('daemon.log')}`); };
  const lives = v => until(() => { try { return JSON.parse(read('daemon.json')).version === v && runs().at(-1).v === v; } catch { return false; } }, `bản ${v} chạy`);
  return { base, home, file, read, go, runs, until, lives, port, tell: code => fs.writeFileSync(file('lenh'), String(code)) };
}
const cases = {
  async 'mã 0: thoát theo; log chỉ chủ máy đọc được; dọn bản thừa'() {
    const t = await setup(), k = t.go('keeper.mjs', ['--watch-step', '7']); await t.lives('0.5.0');
    const [r] = t.runs(); assert.deepEqual(r.args, ['--watch-step', '7', '--port', String(t.port)]); assert.equal(fs.realpathSync.native(r.cwd), fs.realpathSync.native(t.home), 'không đứng trong thư mục của bản');
    assert.deepEqual(fs.readdirSync(path.join(t.base, 'versions')).sort(), ['0.5.0', '0.6.0'], 'giữ bản đang dùng và một bản nữa');
    t.tell(0); assert.equal((await k)[0], 0); assert.equal(t.runs().length, 1); if (!WIN) assert.equal(fs.statSync(t.file('daemon.log')).mode & 0o777, 0o600); },
  async 'mã 75: chạy bản mà current ghi'() {
    const t = await setup(), k = t.go('keeper.mjs'); await t.lives('0.5.0'); await use(t.base, '0.6.0'); t.tell(75); await t.lives('0.6.0'); await wait(500); t.tell(0);
    assert.equal((await k)[0], 0); assert.deepEqual(t.runs().map(r => r.v), ['0.5.0', '0.6.0']); assert.ok(!t.runs()[1].args.includes('--update-failed')); assert.equal(currentOf(t.base), '0.6.0'); },
  async 'mã 75 mà bản mới thoát ngay: quay về bản trước, nói ra'() {
    const t = await setup({ '0.6.0': '1' }), k = t.go('keeper.mjs'); await t.lives('0.5.0'); await use(t.base, '0.6.0'); t.tell(75); await t.until(() => t.runs().length === 3, 'ba lần mở'); await t.lives('0.5.0');
    const last = t.runs()[2]; assert.deepEqual(last.args.slice(-2), ['--update-failed', '0.6.0']); assert.equal(currentOf(t.base), '0.5.0'); assert.match(t.read('daemon.log'), /hỏng có chủ ý[\s\S]*quay về bản 0\.5\.0/); t.tell(0); assert.equal((await k)[0], 0); },
  async 'mã 75 mà bản mới không trả lời trong 20 giây: dừng nó, quay về'() {
    const t = await setup({ '0.6.0': 'im' }), k = t.go('keeper.mjs'); await t.lives('0.5.0'); await use(t.base, '0.6.0'); t.tell(75); await t.until(() => t.runs().length === 3, 'ba lần mở'); await t.lives('0.5.0');
    assert.throws(() => process.kill(t.runs()[1].pid, 0), 'bản im lặng đã bị dừng'); assert.equal(currentOf(t.base), '0.5.0'); t.tell(0); await k; },
  async 'bản vừa đổi mà có daemon khác, hay cổng bận: không phải lỗi của nó, không quay về'() {
    await Promise.all(['3', '4'].map(async code => { const t = await setup({ '0.6.0': code }); await use(t.base, '0.6.0'); assert.equal((await t.go('keeper.mjs'))[0], +code); assert.equal(t.runs().length, 1); assert.equal(currentOf(t.base), '0.6.0'); assert.equal(previousOf(t.base), '0.5.0', 'vẫn còn phải thử'); })); },
  async 'mất điện trong lúc thử bản mới, hay nâng bằng cách mở zip mới: lần mở sau vẫn quay về được'() {
    const t = await setup({ '0.6.0': '1' }); await use(t.base, '0.6.0'); const k = t.go('keeper.mjs'); await t.until(() => t.runs().length === 2, 'hai lần mở'); await t.lives('0.5.0');
    assert.deepEqual(t.runs()[1].args.slice(-2), ['--update-failed', '0.6.0']); assert.equal(currentOf(t.base), '0.5.0'); assert.ok(!versions(t.base).includes('0.6.0'), 'bản hỏng phải bung lại mới dùng được'); t.tell(0); await k; },
  async 'bản mới đã chạy được thì thôi nhớ bản trước; cờ chỉ dành cho lần mở đầu không lặp lại'() {
    const t = await setup(), k = t.go('keeper.mjs', ['--pair', '--remote-https', 'https://x.ts.net']); await t.lives('0.5.0'); assert.ok(t.runs()[0].args.includes('--pair')); await use(t.base, '0.6.0'); t.tell(75); await t.lives('0.6.0');
    await t.until(() => !fs.existsSync(path.join(t.base, 'previous')), 'quên bản trước'); assert.deepEqual(t.runs()[1].args, ['--port', String(t.port)]); t.tell(0); await k; },
  async 'mã 80–83: gỡ đúng phần được bảo, kể cả node đang chạy; file lạ và thứ nằm sau liên kết còn nguyên'() {
    await Promise.all([[83, false, false], [82, true, false], [81, false, true], [80, true, true]].map(async ([code, claude, desk]) => {
      const t = await setup(), dir = path.dirname(t.base), out = path.join(dir, 'ngoài'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'quý.txt'), 'x');
      fs.mkdirSync(path.join(t.base, 'claude', '1.0.0'), { recursive: true }); fs.writeFileSync(path.join(t.base, 'claude', '1.0.0', 'claude'), 'x'); fs.writeFileSync(t.file('desk-claude.json'), 'bàn');
      fs.symlinkSync(out, path.join(t.base, 'versions', '0.5.0', 'lối ra'), 'junction'); fs.symlinkSync(out, t.file('lối ra'), 'junction'); fs.mkdirSync(path.join(t.home, '.deskpocket-wt')); fs.mkdirSync(path.join(t.home, 'tmp', 'dp-4194999-abcdef')); // của một daemon đã chết
      const mine = code === 83 ? [] : ['của tôi.txt']; for (const f of mine) fs.writeFileSync(path.join(t.base, f), 'x');
      const k = t.go('keeper.mjs'); await t.lives('0.5.0'); t.tell(code); assert.equal((await k)[0], 0); const left = [...(claude ? ['claude'] : []), ...mine].sort(), now = () => { try { return fs.readdirSync(t.base).sort(); } catch { return []; } };
      await t.until(() => now().join() === left.join() && (left.length || !fs.existsSync(t.base)), `mã ${code} gỡ xong, còn ${now()}`);
      assert.equal(fs.existsSync(t.file('')), desk, 'bàn'); if (desk) assert.equal(t.read('desk-claude.json'), 'bàn'); if (claude) assert.ok(fs.existsSync(path.join(t.base, 'claude', '1.0.0', 'claude')));
      assert.equal(fs.readFileSync(path.join(out, 'quý.txt'), 'utf8'), 'x'); assert.ok(!fs.existsSync(path.join(t.home, '.deskpocket-wt'))); assert.ok(!fs.existsSync(path.join(t.home, 'tmp', 'dp-4194999-abcdef'))); })); },
  async 'mã gỡ lúc bản mới chưa kịp trả lời: gỡ, không quay về bản cũ'() {
    const t = await setup({ '0.6.0': '83' }); await use(t.base, '0.6.0'); assert.equal((await t.go('keeper.mjs'))[0], 0); await t.until(() => !fs.existsSync(t.base), 'gỡ xong'); assert.ok(!fs.existsSync(t.file(''))); },
  async 'mã khác: thoát theo, không tự chạy lại'() {
    for (const code of ['3', '1']) { const t = await setup({ '0.5.0': code }); assert.equal((await t.go('keeper.mjs'))[0], +code); assert.equal(t.runs().length, 1); }
    const t = await setup(), k = t.go('keeper.mjs'); await t.lives('0.5.0'); process.kill(t.runs()[0].pid, 'SIGKILL'); assert.equal((await k)[0], 1); assert.equal(t.runs().length, 1); },
  async 'PATH: mở từ Finder thì hỏi shell đăng nhập; shell hỏng hay treo thì thêm chỗ hay gặp; mở từ terminal thì giữ nguyên'() {
    if (WIN) return; const PATH = '/usr/bin:/bin', shell = (name, s) => { const f = path.join(tmp, name); fs.writeFileSync(f, `#!/bin/sh\n${s}\n`, { mode: 0o755 }); return f; }, got = async env => { const t = await setup({ '0.5.0': '1' }, { PATH, ...env }); await t.go('keeper.mjs'); return [t.runs()[0].path, t]; };
    const mine = shell('shell của tôi', `[ "$1 $2" = '-ilc /usr/bin/printenv PATH' ] || exit 9; echo 'chào buổi sáng'; echo /sai; sleep 20 & PATH="/opt/của tôi:/usr/bin" exec /bin/sh -c "$2"`); assert.equal((await got({ TERM: '', SHELL: mine }))[0], '/opt/của tôi:/usr/bin:/bin', 'thứ tự của shell trước, không lặp, không có Node đi kèm');
    const [usual, t] = await got({ TERM: '', SHELL: shell('shell hỏng', 'exit 1') }); assert.match(usual, /^\/usr\/bin:\/bin:\/opt\/homebrew\/bin:\/usr\/local\/bin:.*\/nhà\/\.local\/bin$/); assert.match(t.read('daemon.log'), /PATH của shell/);
    const at = Date.now(), kid = path.join(tmp, 'pid con'), hang = shell('shell treo', `sleep 30 & echo $! > '${kid}'; wait`); assert.match((await got({ TERM: '', SHELL: hang }))[0], /homebrew/); assert.ok(Date.now() - at < 15_000, 'không chờ shell treo'); const gone = () => { try { process.kill(+fs.readFileSync(kid, 'utf8'), 0); return /^State:\s+Z/m.test(fs.readFileSync(`/proc/${+fs.readFileSync(kid, 'utf8')}/status`, 'utf8')); } catch { return true; } }; await t.until(gone, 'lệnh mà shell đang chờ cũng dừng');
    { const s = await setup({}, { PATH, TERM: '', SHELL: shell('shell chậm', `touch '${path.join(tmp, 'đang hỏi')}'; sleep 30`) }), k = s.go('keeper.mjs'); await s.until(() => fs.existsSync(path.join(tmp, 'đang hỏi')), 'hỏi shell'); process.kill([...pids].at(-1), 'SIGTERM'); await k; assert.equal(s.runs().length, 0, 'bị bảo dừng lúc đang hỏi shell: không mở daemon'); } assert.equal((await got({ TERM: 'xterm', SHELL: mine }))[0], PATH); },
  async 'log quá cỡ: giữ thêm đúng một file'() {
    const t = await setup({ '0.5.0': '1' }); fs.writeFileSync(t.file('daemon.log'), 'cũ'.repeat(600_000)); await t.go('keeper.mjs'); assert.ok(fs.statSync(t.file('daemon.log.1')).size > 1e6); assert.ok(fs.statSync(t.file('daemon.log')).size < 5000); },
  async 'start: mở nền rồi thoát, mở lần nữa thì vào trang đang chạy'() {
    const t = await setup(); let [code, out] = await t.go('start.mjs', ['--no-open']); assert.equal(code, 0, out); assert.match(out, new RegExp(`chạy nền: http://localhost:${t.port}`)); assert.ok(!t.runs()[0].args.includes('--no-open'));
    [code, out] = await t.go('start.mjs', ['--no-open']); assert.equal(code, 0); assert.match(out, /đang chạy sẵn/); assert.equal(t.runs().length, 1);
    const { pid } = t.runs()[0]; process.kill(pid, 0); t.tell(0); await t.until(() => { try { process.kill(pid, 0); } catch { return true; } }, 'tắt'); },
  async 'start: daemon không mở được thì nói vì sao ngay ở cửa sổ, không lẫn lỗi cũ'() {
    const t = await setup({ '0.5.0': '1' }); fs.writeFileSync(t.file('daemon.log'), 'lỗi của hôm qua\n'); const [code, out] = await t.go('start.mjs', ['--no-open']); assert.equal(code, 1); assert.match(out, /chưa chạy được\.[\s\S]*hỏng có chủ ý[\s\S]*daemon\.log/); assert.doesNotMatch(out, /hôm qua/); },
  async 'start: daemon cũ đang tắt dở (mã 3) thì chờ tới lượt'() {
    const t = await setup({ '0.5.0': '3' }), k = t.go('start.mjs', ['--no-open']); await t.until(() => t.runs().length >= 2, 'thử lại'); fs.writeFileSync(t.file('lam-0.5.0'), 'ok'); const [code, out] = await k; assert.equal(code, 0, out); assert.match(out, /chạy nền/); t.tell(0); await t.until(() => !t.read('daemon.json'), 'tắt'); },
};
let bad = 0;
await Promise.all(Object.entries(cases).map(([name, f]) => f().then(() => console.log('  ✓', name), e => { bad++; console.error('  ✕', name, '\n', e); })));
for (const p of pids) try { process.kill(p, 'SIGKILL'); } catch {}
for (let i = 0; ; i++) try { fs.rmSync(tmp, { recursive: true, force: true }); break; } catch (e) { if (i === 50) { console.error(e); break; } await wait(100); }
if (bad) process.exit(1);
console.log('✓ keeper');
