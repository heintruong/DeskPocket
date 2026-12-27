// DeskPocket.cmd, DeskPocket.command và scripts/start.mjs: node scripts/start-test.mjs. Nhà giả, không mở trình duyệt, không cài gì, không gọi Claude.
import { WIN } from './fake-home.mjs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), start = path.join(root, 'scripts', 'start.mjs'), node = process.execPath;
if (!fs.existsSync(path.join(root, 'daemon/node_modules'))) { console.log('bỏ qua: chưa cài thư viện'); process.exit(0); }
const listen = f => new Promise(r => { const s = http.createServer(f).listen(0, '127.0.0.1', () => r(s)); });
const say = r => [r.status, `${r.stdout}${r.stderr}`], run = (file, args, o) => say(spawnSync(file, args, { encoding: 'utf8', timeout: 30_000, ...o }));
const cmd = (dir, args, env) => run(process.env.ComSpec, ['/d', '/c', '.\\DeskPocket.cmd', ...args], { cwd: dir, env: { ...process.env, ...env }, input: '' });

const busy = await listen((q, r) => r.end('app khác')), taken = String(busy.address().port);
{ const child = spawn(node, [start, '--no-open', '--port', taken], { stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; for (const s of [child.stdout, child.stderr]) s.on('data', d => { out += d; });
  assert.equal(await new Promise(r => child.once('close', r)), 1); assert.match(out, /đang bận/, 'cổng của app khác: báo, không mở nhầm app đó'); }
const free = await listen(() => {}), port = String(free.address().port); await new Promise(r => free.close(r));
const app = spawn(node, [start, '--no-open', '--port', port], { stdio: ['ignore', 'pipe', 'inherit'] }); let out = '';
try {
  await new Promise((r, no) => { app.stdout.on('data', d => { out += d; if (/Giữ cửa sổ này mở/.test(out)) r(); }); app.once('exit', () => no(new Error('thoát sớm: ' + out))); setTimeout(() => no(new Error('quá lâu: ' + out)), 30_000).unref(); });
  assert.ok(!out.includes('Đang cài'), 'đã có thư viện thì không cài lại');
  if (WIN) { const [code, text] = cmd(root, ['--no-open', '--port', port]); assert.equal(code, 0, text); assert.match(text, /đang chạy sẵn/); }
} finally { app.kill(); busy.close(); }

if (WIN) {
  const bytes = fs.readFileSync(path.join(root, 'DeskPocket.cmd'), 'utf8'); assert.ok(!/[^\r]\n/.test(bytes), 'DeskPocket.cmd phải là CRLF');
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-cmd-')), 'thư mục (1) & 100%'); fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true }); fs.copyFileSync(path.join(root, 'DeskPocket.cmd'), path.join(dir, 'DeskPocket.cmd'));
  try {
    let [code, text] = cmd(dir, []); assert.equal(code, 1); assert.match(text, /Chưa giải nén/);
    fs.writeFileSync(path.join(dir, 'scripts', 'start.mjs'), 'console.log(JSON.stringify([process.cwd(), process.argv.slice(2)]))');
    const sys = path.join(process.env.SystemRoot, 'System32'); [code, text] = cmd(dir, [], { PATH: sys, Path: sys, ProgramFiles: dir, ProgramW6432: dir }); assert.equal(code, 1); assert.match(text, /chưa có Node\.js/);
    fs.appendFileSync(path.join(dir, 'scripts', 'start.mjs'), `;(await import('node:fs')).writeFileSync('DeskPocket.cmd', 'echo ĐỌC NHẦM\\r\\n'.repeat(200))`); // như khi cập nhật thay file này
    [code, text] = cmd(dir, ['a', 'b']); assert.equal(code, 0, text); assert.deepEqual(JSON.parse(text), [fs.realpathSync.native(dir), ['a', 'b']]);
  } finally { fs.rmSync(path.dirname(dir), { recursive: true, force: true }); }
}
if (!WIN) { // DeskPocket.command: cùng các ca với file .cmd
  const file = path.join(root, 'DeskPocket.command'); assert.ok(fs.statSync(file).mode & 0o111, 'DeskPocket.command phải chạy được (chmod +x)'); assert.ok(!fs.readFileSync(file, 'utf8').includes('\r'), 'DeskPocket.command phải là LF');
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-cmd-')), 'thư mục (1) & 100%'), sh = (args, env) => run(path.join(dir, 'DeskPocket.command'), args, { cwd: os.tmpdir(), env: { ...process.env, ...env }, input: '' });
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true }); fs.copyFileSync(file, path.join(dir, 'DeskPocket.command'));
  try {
    let [code, text] = sh([]); assert.equal(code, 1); assert.match(text, /Chưa giải nén/);
    fs.writeFileSync(path.join(dir, 'scripts', 'start.mjs'), 'console.log(JSON.stringify([process.cwd(), process.argv.slice(2)]))');
    const home = path.join(dir, 'nhà'); fs.mkdirSync(home); [code, text] = sh([], { PATH: '/usr/bin:/bin', HOME: home });
    if (!['/usr/bin', '/bin', '/usr/local/bin', '/opt/homebrew/bin'].some(d => fs.existsSync(path.join(d, 'node')))) { assert.equal(code, 1); assert.match(text, /chưa có Node\.js/); } // máy có Node ở chỗ chung thì không thử được ca này
    fs.appendFileSync(path.join(dir, 'scripts', 'start.mjs'), `;(await import('node:fs')).writeFileSync('DeskPocket.command', 'echo ĐỌC NHẦM\\n'.repeat(200))`); // như khi cập nhật thay file này
    [code, text] = sh(['a', 'b c'], { PATH: `${path.dirname(node)}:/usr/bin:/bin` }); assert.equal(code, 0, text); assert.deepEqual(JSON.parse(text), [fs.realpathSync.native(dir), ['a', 'b c']]);
    fs.writeFileSync(path.join(dir, 'scripts', 'start.mjs'), 'process.exit(3)'); fs.copyFileSync(file, path.join(dir, 'DeskPocket.command'));
    [code] = sh([], { PATH: `${path.dirname(node)}:/usr/bin:/bin` }); assert.equal(code, 3, 'mã thoát của start.mjs đi ra ngoài');
  } finally { fs.rmSync(path.dirname(dir), { recursive: true, force: true }); }
}
console.log('✓ start');
