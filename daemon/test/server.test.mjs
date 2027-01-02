// Chạy daemon/server.js thật ở một cổng trống: HOME tạm, không có đăng nhập, API trỏ vào cổng chết nên không thể gọi Claude thật.
import { WIN, envOf, mode, modeOf } from '../../scripts/fake-home.mjs';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { png, pad } from './fixtures/files.mjs';
import { VERSION } from '../../src/wire.js';

const SERVER = fileURLToPath(new URL('../server.js', import.meta.url));
let home, tmp, port, child, cookie, page = '', err = '';
const kids = []; // mọi daemon đã chạy: một bài hỏng giữa chừng cũng không để lại tiến trình nào

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function start() {
  if (child && child.exitCode === null && child.signalCode === null) { const gone = new Promise(r => child.once('exit', r)); child.kill('SIGKILL'); await gone; } // mỗi nhà một daemon (lock.test.mjs). Trên Windows các ca SIGTERM bị bỏ qua nên cái trước còn sống
  port = await freePort();
  child = spawn(process.execPath, [SERVER, '--port', String(port)], { env: { ...envOf(home, tmp), ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' }, stdio: ['ignore', 'pipe', 'pipe'] });
  kids.push(child);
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
const post = (m, h = {}) => req('/msg', { method: 'POST', body: typeof m === 'string' ? m : JSON.stringify(m), headers: { cookie, origin: origin(), 'dp-page': page, ...h } });
/** Mở một trang, chờ `welcome`; từ đó `post` là của trang này. `msgs()`: các tin nó đã nhận. */
async function enter(headers = {}) {
  const { code, res } = await req('/events', { headers: { cookie, ...headers }, keep: true });
  assert.equal(code, 200);
  let got = ''; const msgs = () => got.split('\n\n').slice(0, -1).filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)));
  res.on('error', () => {}); await new Promise(r => res.on('data', c => { got += c; if (msgs().length) r(); }));
  assert.equal(msgs()[0].t, 'welcome');
  return { res, msgs, page: page = msgs()[0].page };
}

before(async () => {
  home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-test-')), 'home'); // cấp ngoài cũng của bài này: tên thoát ra (`../x`) là thấy, và không lẫn với file có sẵn trong thư mục tạm chung
  fs.mkdirSync(home);
  tmp = path.join(home, 'tmp'); fs.mkdirSync(tmp); // mọi thứ daemon ghi ra đĩa nằm trong đây
  await start();
  cookie = (await req('/')).headers['set-cookie'][0].split(';')[0];
});
after(async () => {
  for (const c of kids) if (c.exitCode === null && c.signalCode === null) { const gone = new Promise(r => c.once('exit', r)); c.kill('SIGKILL'); await gone; }
  fs.rmSync(path.dirname(home), { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); // Windows: file còn mở thì chưa xóa được
});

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

test('/blob: đủ các lớp của /msg, trần 5 MB và 50 MB, loại theo byte đầu, không trang nào nối thì không nhận', async () => {
  const PNG = Buffer.from('89504e470d0a1a0a00', 'hex'), h = { cookie, origin: origin(), 'dp-acct': 'claude', 'dp-name': encodeURIComponent('ảnh.txt') };
  const up = (body, over = {}) => { const headers = { ...h, 'dp-page': page, ...over }; for (const k in headers) if (headers[k] === undefined) delete headers[k]; return req('/blob', { method: 'POST', body, headers }); };
  assert.equal((await up(PNG, { cookie: undefined })).code, 401);
  assert.equal((await up(PNG, { cookie: 'dp=sai' })).code, 401);
  assert.equal((await up(PNG, { host: 'evil.com' })).code, 403);
  for (const o of [undefined, 'null', 'http://evil.com', `http://localhost:${port + 1}`]) assert.equal((await up(PNG, { origin: o })).code, 403, String(o));
  assert.equal((await req('/blob', { headers: { cookie } })).code, 404, 'chỉ POST');
  const off = await up(PNG); assert.deepEqual([off.code, JSON.parse(off.text).code], [409, 'att-offline']);
  const sse = await enter();
  for (const p of [undefined, '', 'sai']) { const r = await up(PNG, { 'dp-page': p }); assert.deepEqual([r.code, JSON.parse(r.text).code], [409, 'att-offline'], 'dp-page: ' + p); }
  const good = await up(PNG, { 'content-type': 'text/html' });
  assert.equal(good.code, 200);
  assert.match(good.text, /^\{"id":"[0-9a-f-]{36}","kind":"image","size":9\}$/, 'không tin tên hay Content-Type');
  assert.equal((await up(PNG, { 'dp-name': '%zz' })).code, 200, 'tên hỏng');
  assert.equal(JSON.parse((await up('x'.repeat(5 * 1024 * 1024))).text).size, 5 * 1024 * 1024, 'đúng 5 MB thì nhận');
  for (const [body, code, name] of [['x'.repeat(5 * 1024 * 1024 + 1), 413, 'att-too-big'], [Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 413, 'att-too-big'], ['', 400, 'att-empty']]) {
    const r = await up(body);
    assert.deepEqual([r.code, JSON.parse(r.text)], [code, { t: 'err', req: null, message: name, code: name }]);
  }
  for (const acct of ['lạ', '__proto__', undefined]) {
    const r = await up(PNG, { 'dp-acct': acct && encodeURIComponent(acct) });
    assert.deepEqual([r.code, JSON.parse(r.text).code], [404, 'att-tab'], String(acct));
  }
  // loại khác: trên đĩa, đúng 50 MB thì nhận, hơn thì cắt kể cả khi không khai cỡ (chunked), không để lại gì
  const disk = () => fs.readdirSync(tmp, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)).filter(f => { const [top, next] = path.relative(tmp, f).split(path.sep); return process.platform === 'darwin' || (top.startsWith(`dp-${child.pid}-`) && next !== '.git'); }); // Claude Code cũng để file của nó trong thư mục tạm (Windows, Linux), và trên Linux dựng sẵn khung trong `.git` trống của `runDir` cho sandbox của nó
  const zip = await up(Buffer.alloc(50 * 1024 * 1024), { 'dp-name': encodeURIComponent('../../x.ZIP') });
  assert.deepEqual([zip.code, JSON.parse(zip.text).kind, JSON.parse(zip.text).size], [200, 'other', 50 * 1024 * 1024]);
  const [on] = disk(), dir = path.dirname(on);
  assert.equal(path.basename(on), JSON.parse(zip.text).id + '.zip');
  assert.deepEqual([disk().length, modeOf(on), modeOf(dir)], [1, mode(0o600), mode(0o700)]);
  const big = await up(Buffer.alloc(50 * 1024 * 1024 + 1), { 'transfer-encoding': 'chunked' });
  assert.deepEqual([big.code, JSON.parse(big.text).code, disk().length], [413, 'att-huge', 1]);
  const none = await post({ t: 'ask', acct: 'claude', text: 'x', cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: null }, msg: crypto.randomUUID(), atts: [JSON.parse(zip.text).id], req: 9 });
  assert.equal(JSON.parse(none.text).code, 'att-folder', 'không thư mục: daemon cũng từ chối');
  await new Promise(r => { // bỏ dở khi đã ghi ra đĩa
    const s = net.connect(port, '127.0.0.1', () => {
      s.write(`POST /blob HTTP/1.1\r\nHost: localhost:${port}\r\nCookie: ${cookie}\r\nOrigin: ${origin()}\r\ndp-page: ${page}\r\ndp-acct: claude\r\nContent-Length: 20000000\r\n\r\n`);
      s.write(Buffer.alloc(8 * 1024 * 1024));
    });
    const t = setInterval(() => { if (disk().length === 2) { clearInterval(t); s.destroy(); r(); } }, 5);
    s.on('error', () => {});
  });
  for (let i = 0; i < 200 && disk().length > 1; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(disk().length, 1, 'phần dở đã xóa');
  assert.equal((await up('chữ', { 'transfer-encoding': 'chunked' })).code, 200);
  assert.equal((await post('x'.repeat(1024 * 1024 + 1))).code, 413, '/msg vẫn 1 MB');
  // file lạ trong câu hỏi: từ chối bằng mã, không card nào ra đời
  const m = { t: 'ask', acct: 'claude', text: 'x', cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: null }, msg: crypto.randomUUID(), atts: ['khong-co'], req: 1 };
  assert.deepEqual(JSON.parse((await post(m)).text), { t: 'err', req: 1, message: 'att-gone', code: 'att-gone' });
  await raw(`POST /blob HTTP/1.1\r\nHost: localhost:${port}\r\nCookie: ${cookie}\r\nOrigin: ${origin()}\r\ndp-page: ${page}\r\nContent-Length: 999\r\n\r\nabc`); // bỏ dở
  sse.res.destroy();
  await new Promise(r => setTimeout(r, 50));
  await alive();
});

test('không có trang nào đang nối thì không nhận tin; nối rồi thì nhận; tin hỏng trả 400', async () => {
  const m = { t: 'close', acct: 'claude', card: 'x', req: 1 };
  assert.equal((await post(m)).code, 409);
  const sse = await enter({ 'sec-fetch-site': 'same-origin' });
  for (const p of ['', 'sai', crypto.randomUUID(), page + 'x']) { const r = await post(m, { 'dp-page': p }); assert.deepEqual([r.code, JSON.parse(r.text)], [409, { t: 'err', req: null, message: 'page-gone', code: 'page-gone' }], 'dp-page: ' + p); }
  assert.equal((await req('/msg', { method: 'POST', body: JSON.stringify(m), headers: { cookie, origin: origin() } })).code, 409, 'thiếu dp-page');
  assert.equal((await post(m)).code, 200);
  for (const bad of ['{', 'null', '[]', '{"t":"constructor","req":1}', '{"t":"folders","req":1}', '{"t":"busy","req":1}', '{"t":"close","card":"x","req":1}']) assert.equal((await post(bad)).code, 400, bad);
  for (const acct of ['lạ', 'main', '__proto__', 'constructor', ['claude'], null]) assert.match((await post({ ...m, acct })).text, /Tab này không còn/, String(acct));
  assert.deepEqual(JSON.parse((await post({ t: 'closed-texts', acct: 'claude', req: 2 })).text), { t: 'ok', req: 2, list: [] });
  assert.equal((await post({ t: 'closed-texts', req: 2 })).code, 400, 'thiếu acct'); assert.match((await post({ t: 'closed-texts', acct: 'lạ', req: 2 })).text, /Tab này không còn/);
  const news = { t: 'notify', on: false, kinds: { need: true, error: true, done: false }, say: { need: 'a', error: 'b', done: 'c' }, req: 2 }; // thông báo khi vắng trang: không cần `acct`
  assert.deepEqual(JSON.parse((await post(news)).text), { t: 'ok', req: 2 }); assert.equal((await post({ ...news, say: { need: 'a' } })).code, 400);
  assert.match((await post({ t: 'acct-login', acct: 'claude', kind: 'x', req: 2 })).text, /không hợp lệ/);
  assert.match((await post({ t: 'acct-remove', acct: 'claude', req: 3 })).text, /tab cuối cùng/);
  assert.equal((await post({ t: 'acct-logout', acct: 'claude', req: 4 })).code, 400, 'không còn tin đăng xuất');
  // instance: tên sai không tạo gì; liệt kê và mở instance có sẵn trong HOME tạm; `files` chạy được khi tab đầu không phải `claude`
  for (const inst of ['../x', 'claude/../x', 'Claude-A', 'claude-', ['claude-a']]) assert.match((await post({ t: 'acct-add', inst, req: 5 })).text, /Tên instance/, String(inst));
  assert.deepEqual([fs.readdirSync(home).filter(n => n.startsWith('.claude-') || n === 'x'), fs.existsSync(path.join(home, '..', 'x'))], [[], false]); // ~/.claude ở đây là do chính Claude Code tạo khi được hỏi
  fs.mkdirSync(path.join(home, '.claude-có-sẵn')); fs.mkdirSync(path.join(home, '.claude-w', 'projects'), { recursive: true }); fs.mkdirSync(path.join(home, '.claude-mem')); // thư mục của công cụ khác: không mời
  assert.deepEqual(JSON.parse((await post({ t: 'acct-list', req: 6 })).text), { t: 'ok', req: 6, list: ['claude-w'] });
  assert.deepEqual(JSON.parse((await post({ t: 'acct-add', inst: 'claude-w', req: 7 })).text), { t: 'ok', req: 7, id: 'claude-w' });
  assert.deepEqual(JSON.parse((await post({ t: 'acct-remove', acct: 'claude', req: 8 })).text), { t: 'ok', req: 8 });
  assert.deepEqual(JSON.parse((await post({ t: 'files', folder: home, req: 9 })).text), { t: 'ok', req: 9 });
  assert.deepEqual(JSON.parse((await post({ t: 'acct-add', inst: 'claude', req: 10 })).text), { t: 'ok', req: 10, id: 'claude' });
  assert.deepEqual(JSON.parse((await post({ t: 'acct-remove', acct: 'claude-w', req: 11 })).text), { t: 'ok', req: 11 });
  assert.ok(fs.statSync(path.join(home, '.claude-w')).isDirectory(), 'đóng tab không xóa gì');
  Object.assign(m, { req: 12 });
  sse.res.destroy(); // đứt giữa chừng
  await new Promise(r => setTimeout(r, 50));
  assert.equal((await post(m)).code, 409);
  await alive();
});

test('nhiều trang: mỗi trang một `page`; tin về bàn tới mọi trang, trả lời của `files`, `dirs` chỉ về trang đã hỏi; `by` lấy từ header; trang thứ 9 bị từ chối, có chỗ thì vào được', async () => {
  const until = async (f, what) => { for (let i = 0; !f(); i++) { assert.ok(i < 400, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 5)); } };
  const a = await enter(), b = await enter(), has = (p, t) => p.msgs().filter(m => m.t === t), say = async (p, m) => JSON.parse((await post({ acct: 'claude', req: 1, ...m }, { 'dp-page': p.page })).text);
  assert.notEqual(a.page, b.page);
  for (const p of [a, b]) await until(() => has(p, 'closed').length === 1, 'bản chụp');
  assert.equal((await say(b, { t: 'files', folder: home, by: a.page })).t, 'ok'); assert.equal((await say(a, { t: 'dirs', folder: home })).t, 'ok');
  assert.equal((await say(a, { t: 'acct-set', name: 'Nhà', color: 'mint' })).t, 'ok');
  for (const p of [a, b]) await until(() => has(p, 'accounts').some(m => m.list[0].name === 'Nhà'), 'tin chung');
  assert.deepEqual([a, b].map(p => [has(p, 'files').length, has(p, 'dirs').length]), [[0, 1], [1, 0]], 'trường `by` trong thân không đổi được nơi nhận');
  assert.ok(![...a.msgs(), ...b.msgs()].some(m => 'to' in m));
  const seats = p => has(p, 'pages').at(-1)?.n; assert.deepEqual([seats(a), seats(b)], [2, 2], 'mọi trang biết có mấy nơi đang mở');
  // một trang rời, trang kia vẫn nối và vẫn gửi được; mã của trang đã rời thì thôi
  a.res.destroy(); for (let i = 0; i < 100 && (await post({ t: 'acct-list', req: 1 }, { 'dp-page': a.page })).code !== 409; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal((await post({ t: 'acct-list', req: 1 }, { 'dp-page': a.page })).code, 409); assert.equal((await say(b, { t: 'acct-set', name: 'Cá nhân', color: 'peri' })).t, 'ok');
  assert.equal(seats(b), 1);
  const more = []; for (let i = 0; i < 4; i++) more.push(await enter());
  const sixth = await req('/events', { headers: { cookie }, keep: true }); sixth.res.destroy(); assert.equal(sixth.code, 503);
  const why = await post({}, { 'dp-page': '' }); assert.deepEqual([why.code, JSON.parse(why.text)], [409, { t: 'err', req: null, message: 'pages-full', code: 'pages-full', max: 5 }], 'trang bị từ chối hỏi được vì sao');
  assert.equal((await say(b, { t: 'acct-list' })).t, 'ok', 'năm trang đang mở không bị đụng tới');
  more[0].res.destroy(); let in6; for (let i = 0; i < 100 && in6?.code !== 200; i++) { in6 = await req('/events', { headers: { cookie }, keep: true }); if (in6.code !== 200) { in6.res.resume(); await new Promise(r => setTimeout(r, 5)); } }
  assert.equal(in6.code, 200); for (const p of [b, in6, ...more]) p.res.destroy();
  for (let i = 0; i < 100 && (await post({ t: 'acct-list', req: 1 }, { 'dp-page': b.page })).code !== 409; i++) await new Promise(r => setTimeout(r, 5));
  await alive();
});

test('chưa đăng nhập: welcome mang danh sách tài khoản, báo chưa đăng nhập ngay hoặc trong tin `accounts` theo sau; dữ liệu nằm trong HOME, chỉ chủ đọc được', { timeout: 30000 }, async () => {
  const { res } = await req('/events', { headers: { cookie }, keep: true });
  let got = '';
  await new Promise(r => res.on('data', c => { got += c; if (/"auth":false/.test(got)) r(); }));
  const first = JSON.parse(got.split('\n')[0].slice(6));
  assert.deepEqual([first.t, first.version, first.accounts.map(a => [a.id, a.main])], ['welcome', VERSION, [['claude', true]]]);
  assert.ok(path.isAbsolute(first.ext) && fs.existsSync(path.join(first.ext, 'manifest.json')), 'welcome chỉ đúng thư mục của tiện ích');
  assert.deepEqual([first.app.version, first.app.kind], [JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, fs.existsSync(new URL('../../.git', import.meta.url)) ? 'clone' : 'zip']);
  res.destroy();
  await new Promise(r => setTimeout(r, 50));
  const again = await req('/events', { headers: { cookie }, keep: true });
  assert.match(String(await new Promise(r => again.res.once('data', r))), /"t":"welcome".*"auth":false/, 'lần nối sau biết luôn');
  again.res.destroy();
  assert.equal(modeOf(path.join(home, '.deskpocket')), mode(0o700));
  assert.equal(modeOf(path.join(home, '.deskpocket', 'accounts.json')), mode(0o600));
});

test('trang chính: chống nhúng khung, CSP; không phục vụ khi đang được nạp làm khung', async () => {
  const r = await req('/');
  const csp = r.headers['content-security-policy'];
  assert.equal(r.headers['x-frame-options'], 'DENY');
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  for (const d of ["default-src 'none'", "script-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "connect-src 'self'", "media-src 'self' https://purrplecat-audio.pages.dev", "frame-src 'self'", "form-action 'none'"]) assert.ok(csp.split('; ').includes(d), d);
  for (const dest of ['iframe', 'frame', 'embed', 'object', 'fencedframe']) for (const p of ['/', '/index.html', '/?mock', '/src/app.js'])
    assert.equal((await req(p, { headers: { 'sec-fetch-dest': dest } })).code, 403, dest + p);
  assert.equal((await req('/', { headers: { 'sec-fetch-dest': 'document' } })).code, 200);
  // trang xem sản phẩm: chỉ trang của app nhúng được, tự nó không có quyền gì
  const f = await req('/src/frame.html', { headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' } });
  assert.equal(f.code, 200);
  assert.equal(f.headers['set-cookie'], undefined);
  for (const d of ['sandbox allow-scripts', "default-src 'none'", "frame-ancestors 'self'"]) assert.ok(f.headers['content-security-policy'].split('; ').includes(d), d);
});

test('PWA: CSP cho manifest của chính daemon, service worker thấy được `/`, và chỉ nó', async () => {
  assert.ok((await req('/')).headers['content-security-policy'].split('; ').includes("manifest-src 'self'"));
  const man = await req('/assets/app.webmanifest'); assert.deepEqual([man.code, man.headers['content-type']], [200, 'application/manifest+json']);
  const allow = async p => (await req(p)).headers['service-worker-allowed'];
  assert.equal(await allow('/src/sw.js'), '/');
  for (const p of ['/', '/src/app.js', '/src/frame.html', '/assets/app.webmanifest', '/khong-co']) assert.equal(await allow(p), undefined, p);
});

test('SIGTERM: thoát êm, bàn đã nằm trên đĩa và dọn thư mục tạm', { skip: WIN && 'Windows giết ngay khi nhận SIGTERM, không handler nào chạy: xem bài "chết đột ngột"' }, async () => {
  const mine = () => fs.readdirSync(tmp).filter(d => d.startsWith(`dp-${child.pid}-`));
  assert.equal(mine().length, 1);
  const desk = path.join(home, '.deskpocket'); await enter(); // chưa đăng nhập và API là cổng chết: lượt này không tới được Claude
  assert.equal(JSON.parse((await post({ t: 'ask', req: 1, acct: 'claude', text: 'giữ câu này', cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: null }, msg: crypto.randomUUID(), atts: [] })).text).t, 'ok');
  const code = new Promise(r => child.once('exit', r));
  child.kill('SIGTERM');
  assert.equal(await code, 0);
  assert.equal(mine().length, 0);
  assert.deepEqual([fs.readdirSync(desk).sort(), modeOf(path.join(desk, 'desk-claude.json'))], [['accounts.json', 'desk-claude.json', 'empty', 'lock.db'], mode(0o600)]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(desk, 'desk-claude.json'), 'utf8')).cards.map(c => [c.id, c.turns[0].text]), [['d1', 'giữ câu này']]);
});

test('SIGTERM giữa lúc tạo bản riêng: git dừng, bản dở được gỡ rồi daemon mới thoát', { skip: WIN && 'Windows giết ngay khi nhận SIGTERM' }, async () => {
  const repo = path.join(home, 'repo'), wt = path.join(home, '.deskpocket-wt'), git = (...a) => execFileSync('git', ['-C', repo, ...a], { env: envOf(home, tmp), encoding: 'utf8' });
  fs.mkdirSync(repo); git('init', '-q'); fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
  git('add', '-A'); git('-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'x');
  const id = git('rev-parse', 'HEAD:a.txt').trim(), slow = path.join(repo, '.git', 'objects', id.slice(0, 2), id.slice(2)); fs.rmSync(slow, { force: true }); execFileSync('mkfifo', [slow]); // `git` đứng ở đây lúc chép file: bộ lọc chậm thì sandbox trên macOS chặn
  await start();
  cookie = (await req('/')).headers['set-cookie'][0].split(';')[0];
  await enter();
  post({ t: 'ask', req: 1, acct: 'claude', text: 'bản dở', cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: repo, apart: true }, msg: crypto.randomUUID(), atts: [] }).catch(() => {});
  const copying = () => fs.existsSync(wt) && fs.readdirSync(wt).some(d => fs.existsSync(path.join(wt, d, '.git')));
  for (let i = 0; i < 500 && !copying(); i++) await new Promise(r => setTimeout(r, 20));
  await new Promise(r => setTimeout(r, 300)); assert.ok(copying(), 'đang chép ' + err);
  const code = new Promise(r => child.once('exit', r)); child.kill('SIGTERM');
  assert.equal(await code, 0);
  assert.throws(() => fs.openSync(slow, fs.constants.O_WRONLY | fs.constants.O_NONBLOCK), { code: 'ENXIO' }, 'không còn `git` nào đứng đọc');
  assert.deepEqual([git('for-each-ref', '--format=%(refname)').trim().split('\n').length, fs.readdirSync(wt)], [1, []]);
});

test('daemon chết đột ngột: lần khởi động sau dọn thư mục cũ; của daemon còn sống, symlink và tên khác thì để yên', async () => {
  await start();
  const dead = child.pid, had = () => fs.readdirSync(tmp).filter(d => d.startsWith(`dp-${dead}-`));
  cookie = (await req('/')).headers['set-cookie'][0].split(';')[0];
  await enter();
  const saved = () => { try { return fs.readFileSync(path.join(home, '.deskpocket', 'desk-claude.json'), 'utf8').includes('còn sau khi chết'); } catch { return false; } };
  assert.equal(JSON.parse((await post({ t: 'ask', req: 1, acct: 'claude', text: 'còn sau khi chết', cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: null }, msg: crypto.randomUUID(), atts: [] })).text).t, 'ok');
  for (let i = 0; i < 400 && !saved(); i++) await new Promise(r => setTimeout(r, 20));
  assert.ok(saved(), 'bàn nằm trên đĩa mà không cần tắt êm');
  await req('/blob', { method: 'POST', body: Buffer.from([0, 1]), headers: { cookie, origin: origin(), 'dp-page': page, 'dp-acct': 'claude' } });
  assert.equal(had().length, 1);
  const gone = new Promise(r => child.once('exit', r));
  child.kill('SIGKILL'); await gone;
  assert.equal(had().length, 1, 'chết đột ngột nên còn rác');
  const live = `dp-${process.pid}-abcdef`, out = path.join(home, 'ngoai'), link = `dp-${dead}-zzzzzz`;
  for (const d of [path.join(tmp, live), path.join(tmp, 'dp-test-abcdef'), out]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(out, 'x'), 'x'); fs.symlinkSync(out, path.join(tmp, link));
  await start();
  cookie = (await req('/')).headers['set-cookie'][0].split(';')[0];
  const back = await req('/events', { headers: { cookie }, keep: true }); let got = ''; back.res.on('error', () => {});
  await new Promise(r => back.res.on('data', c => { got += c; if (got.includes('còn sau khi chết')) r(); })); back.res.destroy(); // bàn về lại
  for (let i = 0; i < 200 && had().length > 1; i++) await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(had(), [link]);
  assert.ok(fs.existsSync(path.join(tmp, live)) && fs.existsSync(path.join(tmp, 'dp-test-abcdef')) && fs.existsSync(path.join(out, 'x')));
});

test('/made: chỉ file của card đang trên bàn, chỉ loại xem được, đúng các lớp của /shot; Range; PDF là thứ duy nhất nạp được trong khung', async () => {
  const gone = new Promise(r => child.once('exit', r)); child.kill('SIGKILL'); await gone;
  const work = path.join(fs.realpathSync.native(home), 'dự án 1'), out = path.join(home, 'ngoai2'), body = Buffer.concat([pad('\0\0\0\x20ftypisom'), Buffer.from(Array.from({ length: 968 }, (_, i) => i % 251))]);
  for (const d of [path.join(work, 'biểu đồ'), out]) fs.mkdirSync(d, { recursive: true });
  const chart = `biểu đồ/doanh thu #1${process.platform === 'win32' ? '' : '?'} 50%.png`; // Windows không cho `?` trong tên file
  const files = { [chart]: png(3, 2), 'phim.mp4': body, 'bao.pdf': pad('%PDF-1.7'), 'nhac.mp3': pad('ID3\x04'), 've.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>', 'a.txt': 'chữ', 'x.zip': pad('PK\x03\x04'), 'gia.png': '<!doctype html><script>1</script>', 'token.png': png(1, 1), 'lạ.png': png(1, 1) };
  for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(work, f), b);
  fs.writeFileSync(path.join(out, 'ngoai.png'), png(1, 1)); fs.symlinkSync(out, path.join(work, 'ra'), 'junction');
  if (!WIN) fs.symlinkSync(path.join(out, 'ngoai.png'), path.join(work, 'link.png'));
  const listed = [...Object.keys(files).filter(f => !['lạ.png', 'nhac.mp3'].includes(f)), 'mất.png', 'ra/ngoai.png', 'link.png', '../ngoai2/ngoai.png', path.join(out, 'ngoai.png')];
  const card = (id, folder) => ({ id, type: 'work', status: 'done', title: 'T', cfg: { model: 'opus', effort: 'low', mode: 'ask', folder }, turns: [], queue: [], changes: listed.map(path => ({ path, status: 'added', lines: [] })),
    artifacts: [{ id: 'nhac.mp3', kind: 'audio', title: 'nhac.mp3', path: 'nhac.mp3', size: 32, at: 1, versions: [{ content: '' }] }] });
  fs.writeFileSync(path.join(home, '.deskpocket', 'desk-claude.json'), JSON.stringify({ version: 1, n: 3, view: { cards: {}, notes: [] }, cards: [card('d1', work), card('d2', path.join(home, 'không còn')), card('d3', null)] }));
  await start(); cookie = (await req('/')).headers['set-cookie'][0].split(';')[0];
  const sse = await enter();
  for (let i = 0; i < 400 && !sse.msgs().some(m => m.t === 'closed'); i++) await new Promise(r => setTimeout(r, 5));
  const url = (f, id = 'd1') => `/made/${id}/${f.split('/').map(encodeURIComponent).join('/')}`;
  const get = (f, headers = {}, id) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port, path: f.startsWith('/made') ? f : url(f, id), headers: { host: `localhost:${port}`, cookie, 'sec-fetch-site': 'same-origin', ...headers } }, r => { const l = []; r.on('data', c => l.push(c)).on('end', () => ok({ code: r.statusCode, headers: r.headers, body: Buffer.concat(l) })).on('error', no); }).on('error', no));
  const SAFE = "default-src 'none'; sandbox";
  // ai hỏi
  assert.deepEqual([(await get(chart, { cookie: '' })).code, (await get(chart, { cookie: 'dp=sai' })).code], [401, 401]);
  for (const h of [{ origin: 'http://evil.com' }, { origin: `http://localhost:${port + 1}` }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'none' }, { host: 'evil.com' }]) assert.equal((await get(chart, h)).code, 403, JSON.stringify(h));
  assert.equal((await req(url(chart), { method: 'POST', headers: { cookie, origin: origin() } })).code, 404, 'chỉ GET');
  // hỏi gì
  for (const id of ['d2', 'd3', 'd9', '__proto__', '']) assert.equal((await get(chart, {}, id)).code, 404, 'card ' + id);
  for (const f of ['lạ.png', 'mất.png', 'ra/ngoai.png', 'link.png', path.join(out, 'ngoai.png'), 'a.txt', 'x.zip', 'gia.png', 'token.png', 'biểu đồ']) assert.equal((await get(f)).code, 404, f);
  for (const p of ['/made/d1/..%2Fngoai2%2Fngoai.png', '/made/d1/../ngoai2/ngoai.png', '/made/d1/%2e%2e/ngoai2/ngoai.png', '/made/d1/%zz', '/made/d1/a%00.png', '/made/d1/', '/made/d1', '/made/']) assert.equal((await get(p)).code, 404, p);
  // xem được: kiểu theo chữ ký, không chạy được gì, không nạp được làm khung
  for (const [f, mime, dest] of [[chart, 'image/png', 'image'], ['ve.svg', 'image/svg+xml', 'image'], ['phim.mp4', 'video/mp4', 'video'], ['nhac.mp3', 'audio/mpeg', 'audio']]) {
    const r = await get(f, { 'sec-fetch-dest': dest }), h = r.headers;
    assert.deepEqual([r.code, h['content-type'], h['content-security-policy'], h['x-content-type-options'], h['cache-control'], h['accept-ranges'], h['content-length']], [200, mime, SAFE, 'nosniff', 'no-store', 'bytes', String(Buffer.from(files[f]).length)], f);
    assert.ok(r.body.equals(Buffer.from(files[f])), f);
    for (const d of ['iframe', 'frame', 'embed', 'object', 'fencedframe']) assert.equal((await get(f, { 'sec-fetch-dest': d })).code, 403, f + d);
  }
  assert.equal((await get('/made/d1/' + encodeURIComponent(chart) + '?v=1')).code, 200, 'mã hóa cả đường dẫn một lần cũng được; phần sau `?` bị bỏ');
  if (WIN) assert.equal((await get('/made/d1/' + encodeURIComponent(chart.replace('/', '\\')))).code, 200, 'dấu `\\` của Windows');
  const pdf = await get('bao.pdf', { 'sec-fetch-dest': 'iframe' });
  assert.deepEqual([pdf.code, pdf.headers['content-type'], pdf.headers['content-security-policy'], pdf.headers['x-frame-options'], pdf.headers['x-content-type-options']], [200, 'application/pdf', undefined, 'SAMEORIGIN', 'nosniff']);
  assert.equal((await get('bao.pdf', { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'cross-site' })).code, 403, 'trang khác nhúng PDF');
  // một phần file
  for (const [range, code, from, to] of [['bytes=0-', 206, 0, 999], ['bytes=100-199', 206, 100, 199], ['bytes=-100', 206, 900, 999], ['bytes=900-5000', 206, 900, 999], ['bytes=5-2', 200, 0, 999]]) {
    const r = await get('phim.mp4', { range });
    assert.deepEqual([r.code, r.headers['content-range'], r.headers['content-length'], r.body.equals(body.subarray(from, to + 1))], [code, code === 206 ? `bytes ${from}-${to}/1000` : undefined, String(to - from + 1), true], range);
  }
  const no = await get('phim.mp4', { range: 'bytes=1000-' }); assert.deepEqual([no.code, no.headers['content-range'], no.body.length], [416, 'bytes */1000', 0]);
  // bỏ dở giữa chừng nhiều lần (tua video): file được đóng, daemon vẫn sống
  fs.writeFileSync(path.join(work, 'phim.mp4'), Buffer.concat([body, Buffer.alloc(30 * 1024 * 1024)]));
  for (let i = 0; i < 20; i++) await new Promise(r => { const q = http.get({ host: '127.0.0.1', port, path: url('phim.mp4'), headers: { host: `localhost:${port}`, cookie } }, res => res.once('data', () => { q.destroy(); r(); })); q.on('error', () => {}); });
  await new Promise(r => setTimeout(r, 100));
  if (process.platform === 'linux') assert.equal(fs.readdirSync(`/proc/${child.pid}/fd`).filter(n => { try { return fs.readlinkSync(`/proc/${child.pid}/fd/${n}`).endsWith('phim.mp4'); } catch { return false; } }).length, 0);
  if (process.platform === 'darwin') assert.doesNotMatch(spawnSync('/usr/sbin/lsof', ['-p', String(child.pid)], { encoding: 'utf8' }).stdout, /phim\.mp4/);
  // tin `reveal`: ngoài danh sách thì mã lỗi, không lệnh nào
  assert.deepEqual(JSON.parse((await post({ t: 'reveal', acct: 'claude', card: 'd1', path: 'lạ.png', req: 5 })).text), { t: 'err', req: 5, message: 'made-none', code: 'made-none' });
  assert.equal((await post({ t: 'reveal', acct: 'claude', card: 'd1', req: 6 })).code, 400);
  // đóng card là hết xem
  assert.equal(JSON.parse((await post({ t: 'close', acct: 'claude', card: 'd1', req: 7 })).text).t, 'ok');
  assert.equal((await get(chart)).code, 404);
  sse.res.destroy(); await alive();
});
