// Chạy daemon/server.js thật ở một cổng trống: HOME tạm, không có đăng nhập, API trỏ vào cổng chết nên không thể gọi Claude thật.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../server.js', import.meta.url));
let home, port, child, cookie, err = '';

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function start() {
  port = await freePort();
  const { PATH, TMPDIR } = process.env;
  child = spawn(process.execPath, [SERVER, '--port', String(port)], { env: { PATH, TMPDIR, HOME: home, ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr.on('data', d => { err += d; });
  await new Promise((r, rej) => { child.stdout.once('data', r); child.once('exit', () => rej(new Error('daemon thoát: ' + err))); });
}
/** http thô: đặt được Host, đường dẫn hỏng. `keep`: trả luôn khi có header (SSE). */
const req = (p, { method = 'GET', headers = {}, body, keep } = {}) => new Promise((resolve, reject) => {
  const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: `localhost:${port}`, ...headers } }, res => {
    if (keep) return resolve({ code: res.statusCode, res, headers: res.headers });
    let text = ''; res.on('data', c => { text += c; }).on('end', () => resolve({ code: res.statusCode, text, headers: res.headers })).on('error', reject);
  });
  r.on('error', reject);
  r.end(body);
});
/** Gửi nguyên byte rồi đóng. */
const raw = text => new Promise(r => { const s = net.connect(port, '127.0.0.1', () => { s.write(text); setTimeout(() => s.destroy(), 50); }); s.on('error', () => {}).on('close', r); });
const alive = async () => { assert.equal((await req('/')).code, 200, 'daemon vẫn trả lời'); assert.equal(child.exitCode, null, err); };
const origin = () => `http://localhost:${port}`;
const post = (m, h = {}) => req('/msg', { method: 'POST', body: typeof m === 'string' ? m : JSON.stringify(m), headers: { cookie, origin: origin(), ...h } });

before(async () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-test-'));
  await start();
  cookie = (await req('/')).headers['set-cookie'][0].split(';')[0];
});
after(() => { child.kill('SIGKILL'); fs.rmSync(home, { recursive: true, force: true }); });

test('đường dẫn hỏng, method lạ: có mã lỗi, daemon không chết', async () => {
  for (const p of ['//', '///', '//a', '/%', '/%zz', '/%00', '/src', '/src/', '/src/vendor', '/../daemon/server.js', '/daemon/server.js', '/AGENTS.md', '/.git', '/khong-co', '//events', 'http://[', '/?a=%'])
    assert.equal((await req(p)).code, p === '/?a=%' ? 200 : 404, p);
  for (const method of ['PUT', 'DELETE', 'OPTIONS', 'PROPFIND', 'HEAD']) assert.equal((await req('//', { method })).code, 404, method);
  await raw('GET // HTTP/1.1\r\n\r\n'); // không có Host
  await raw(`CONNECT x:1 HTTP/1.1\r\nHost: localhost:${port}\r\n\r\n`);
  await raw(`GET /events HTTP/1.1\r\nHost: localhost:${port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);
  await raw('rác\r\n\r\n');
  await alive();
});

test('401, 403: thiếu cookie, sai Host, sai Origin, trang khác mở /events', async () => {
  assert.equal((await req('/events')).code, 401);
  assert.equal((await req('/events', { headers: { cookie: 'dp=sai' } })).code, 401);
  assert.equal((await req('/msg', { method: 'POST', body: '{}' })).code, 401);
  for (const host of ['evil.com', `evil.com:${port}`, 'localhost', `localhost:${port + 1}`]) assert.equal((await req('/', { headers: { host } })).code, 403, host);
  for (const o of ['http://evil.com', `http://localhost:${port + 1}`, 'null']) {
    assert.equal((await post({}, { origin: o })).code, 403, o);
    assert.equal((await req('/events', { headers: { cookie, origin: o } })).code, 403, o);
  }
  assert.equal((await req('/msg', { method: 'POST', body: '{}', headers: { cookie } })).code, 403, 'thiếu Origin');
  for (const site of ['same-site', 'cross-site', 'none']) assert.equal((await req('/events', { headers: { cookie, 'sec-fetch-site': site } })).code, 403, site);
  await alive();
});

test('413 khi tin quá lớn; tin bị bỏ dở; tin hỏng', async () => {
  assert.equal((await post('x'.repeat(1024 * 1024 + 1))).code, 413);
  await raw(`POST /msg HTTP/1.1\r\nHost: localhost:${port}\r\nCookie: ${cookie}\r\nOrigin: ${origin()}\r\nContent-Length: 999\r\n\r\n{"t"`);
  await alive();
});

test('không có trang nào đang nối thì không nhận tin; nối rồi thì nhận; tin hỏng trả 400', async () => {
  const m = { t: 'close', acct: 'main', card: 'x', req: 1 };
  assert.equal((await post(m)).code, 409);
  const sse = await req('/events', { headers: { cookie, 'sec-fetch-site': 'same-origin' }, keep: true });
  assert.equal(sse.code, 200);
  assert.match(String(await new Promise(r => sse.res.once('data', r))), /"t":"welcome"/);
  assert.equal((await post(m)).code, 200);
  for (const bad of ['{', 'null', '[]', '{"t":"constructor","req":1}', '{"t":"folders","req":1}', '{"t":"busy","req":1}', '{"t":"close","card":"x","req":1}']) assert.equal((await post(bad)).code, 400, bad);
  for (const acct of ['lạ', '__proto__', 'constructor', ['main'], null]) assert.match((await post({ ...m, acct })).text, /Tab này không còn/, String(acct));
  assert.match((await post({ t: 'acct-login', acct: 'main', kind: 'x', req: 2 })).text, /không hợp lệ/);
  assert.match((await post({ t: 'acct-remove', acct: 'main', req: 3 })).text, /của máy/);
  sse.res.destroy(); // đứt giữa chừng
  await new Promise(r => setTimeout(r, 50));
  assert.equal((await post(m)).code, 409);
  await alive();
});

test('chưa đăng nhập: welcome mang danh sách tài khoản, báo chưa đăng nhập ngay hoặc trong tin `accounts` theo sau; dữ liệu nằm trong HOME, chỉ chủ đọc được', { timeout: 30000 }, async () => {
  const { res } = await req('/events', { headers: { cookie }, keep: true });
  let got = '';
  await new Promise(r => res.on('data', c => { got += c; if (/"auth":false/.test(got)) r(); }));
  const first = JSON.parse(got.split('\n')[0].slice(6));
  assert.deepEqual([first.t, first.version, first.accounts.map(a => [a.id, a.main])], ['welcome', 3, [['main', true]]]);
  res.destroy();
  await new Promise(r => setTimeout(r, 50));
  const again = await req('/events', { headers: { cookie }, keep: true });
  assert.match(String(await new Promise(r => again.res.once('data', r))), /"t":"welcome".*"auth":false/, 'lần nối sau biết luôn');
  again.res.destroy();
  assert.equal(fs.statSync(path.join(home, '.deskpocket')).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(home, '.deskpocket', 'accounts.json')).mode & 0o777, 0o600);
});

test('trang chính: chống nhúng khung, CSP; không phục vụ khi đang được nạp làm khung', async () => {
  const r = await req('/');
  const csp = r.headers['content-security-policy'];
  assert.equal(r.headers['x-frame-options'], 'DENY');
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  for (const d of ["default-src 'none'", "script-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "connect-src 'self'", "frame-src 'self'", "form-action 'none'"]) assert.ok(csp.split('; ').includes(d), d);
  for (const dest of ['iframe', 'frame', 'embed', 'object', 'fencedframe']) for (const p of ['/', '/index.html', '/?mock', '/src/app.js'])
    assert.equal((await req(p, { headers: { 'sec-fetch-dest': dest } })).code, 403, dest + p);
  assert.equal((await req('/', { headers: { 'sec-fetch-dest': 'document' } })).code, 200);
  // trang xem sản phẩm: chỉ trang của app nhúng được, tự nó không có quyền gì
  const f = await req('/src/frame.html', { headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' } });
  assert.equal(f.code, 200);
  assert.equal(f.headers['set-cookie'], undefined);
  for (const d of ['sandbox allow-scripts', "default-src 'none'", "frame-ancestors 'self'"]) assert.ok(f.headers['content-security-policy'].split('; ').includes(d), d);
});

test('SIGTERM: thoát êm và dọn thư mục tạm', async () => {
  const mine = () => fs.readdirSync(os.tmpdir()).filter(d => d.startsWith(`dp-${child.pid}-`));
  assert.equal(mine().length, 1);
  const code = new Promise(r => child.once('exit', r));
  child.kill('SIGTERM');
  assert.equal(await code, 0);
  assert.equal(mine().length, 0);
});
