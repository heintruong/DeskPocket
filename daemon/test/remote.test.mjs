// Kết nối từ thiết bị khác: mỗi dòng của các bảng ở docs/plans/2026-12-29-dien-thoai.md phần C là một ca. Nửa đầu xét daemon/remote.js với cổng giả và đồng hồ giả;
// nửa sau chạy daemon/server.js thật trong một máy giả (fixtures/fake-net.mjs), mọi cổng đều ở 127.0.0.1.
import { envOf, mode, modeOf } from '../../scripts/fake-home.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { netsOf, httpsOf, deviceName, createRemote } from '../remote.js';
import { createStore } from '../store.js';
import { guess } from '../../src/pair.js';

const TAIL = '100.101.102.103', TS = 'https://mac.tail1234.ts.net', MIN = 60_000, DAY = 86_400_000;
const sha = s => createHash('sha256').update(s).digest('hex');
const until = async (f, what) => { for (let i = 0; !await f(); i++) { assert.ok(i < 400, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 5)); } };

/* ===== hàm thuần ===== */
test('dò mạng: từng dòng của bảng', () => {
  const one = (name, address, o) => netsOf({ [name]: [{ address, family: 'IPv4', internal: false, ...o }] });
  const lan = (addr, name) => [{ addr, name, kind: 'lan' }], priv = addr => [{ addr, name: 'Tailscale', kind: 'private' }];
  assert.deepEqual(one('lo0', '127.0.0.1', { internal: true }), []);
  for (const a of [TAIL, '100.64.0.0', '100.127.255.255']) assert.deepEqual(one('utun4', a), priv(a), a);
  for (const a of ['100.63.255.255', '100.128.0.0', '10.100.64.1', '1.100.64.0']) assert.deepEqual(one('utun4', a), lan(a, 'utun4'), a);
  assert.deepEqual(one('en0', '192.168.1.20'), lan('192.168.1.20', 'en0')); assert.deepEqual(one('Wi-Fi', '192.168.1.20'), lan('192.168.1.20', 'Wi-Fi'));
  assert.deepEqual(one('utun10', '10.49.0.2'), lan('10.49.0.2', 'utun10')); assert.deepEqual(one('bridge100', '192.168.139.3'), lan('192.168.139.3', 'bridge100'));
  assert.deepEqual(one('en0', '169.254.7.7'), []);
  assert.deepEqual(one('en0', 'fe80::1', { family: 'IPv6' }), []); assert.deepEqual(one('utun4', 'fd7a:115c:a1e0::1', { family: 'IPv6' }), []);
  assert.deepEqual(netsOf({}), []); assert.deepEqual(netsOf({ en0: undefined }), []);
  assert.deepEqual(netsOf({ en0: [{ address: '192.168.1.20', family: 'IPv4', internal: false }], utun4: [{ address: TAIL, family: 'IPv4', internal: false }] }).map(n => n.kind), ['lan', 'private']);
});

test('địa chỉ HTTPS: nhận và từ chối', () => {
  for (const [s, want] of [[TS, TS], ['https://desk.example.com/', 'https://desk.example.com'], ['https://desk.example.com:8443', 'https://desk.example.com:8443'], ['https://desk.example.com:443', 'https://desk.example.com'], ['https://MAC.Tail1234.ts.net', TS]]) assert.equal(httpsOf(s), want, s);
  for (const s of ['http://desk.example.com', 'https://desk.example.com/a', 'https://desk.example.com?a', 'https://desk.example.com/?', 'https://desk.example.com#a', 'https://desk.example.com/#', 'https://u:p@desk.example.com', 'https://u@desk.example.com',
    'https://localhost', 'https://localhost:5181', 'https://LOCALHOST.', 'https://a.localhost', 'https://127.0.0.1', 'https://127.1', 'https://0x7f.1', 'https://2130706433', 'https://0.0.0.0', 'https://[::1]', 'https://[::ffff:127.0.0.1]',
    'desk.example.com', 'https://', 'ftp://desk.example.com', 'javascript:1', ' https://desk.example.com', 'https://desk.example.com\\a', '', 'https://' + 'a.'.repeat(130) + 'com', 5, null, undefined, {}, [TS]]) assert.equal(httpsOf(s), null, String(s));
});

test('tên thiết bị: dọn như tên file đính kèm; trang ghép đoán tên', () => {
  for (const [s, want] of [['iPhone', 'iPhone'], ['', 'Thiết bị'], ['  \n\u202e ', 'Thiết bị'], ['a\nb\u0000c', 'a b c'], ['é'.repeat(50), 'é'.repeat(40)], [5, 'Thiết bị'], [undefined, 'Thiết bị']]) assert.equal(deviceName(s), want, JSON.stringify(s));
  assert.deepEqual([guess('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)'), guess('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5), guess('Mozilla/5.0 (Macintosh; Intel Mac OS X)'), guess('Mozilla/5.0 (Linux; Android 16)'), guess('Mozilla/5.0 (Windows NT 10.0)'), guess('x')], ['iPhone', 'iPad', 'Mac', 'Android', 'Windows', '']);
});

/* ===== createRemote với cổng giả ===== */
/** `nets`: mạng đang có, đổi được giữa chừng · `busy`: cửa không mở được · `open`: các cửa đang mở `url@host`. */
function fake(doc = null, o = {}) {
  const f = { doc, docs: [], said: [], links: [], open: [], t: 1e12, nets: [{ addr: TAIL, name: 'Tailscale', kind: 'private' }, { addr: '192.168.1.20', name: 'en0', kind: 'lan' }], busy: null };
  f.remote = createRemote({ port: 5181, store: { read: async () => { if (o.unread) throw new Error('EACCES'); return { doc: f.doc, note: null }; }, write: async (k, d) => { assert.equal(k, 'remote'); if (o.shut) throw new Error('ENOSPC'); f.docs.push(structuredClone(d)); } },
    emit: m => f.said.push(m), link: on => f.links.push(on), nets: () => f.nets, now: () => f.t, every: o.every,
    listen: async (url, host) => { if (f.busy) throw Object.assign(new Error(f.busy), { code: f.busy }); const at = `${url}@${host}`; assert.ok(!f.open.some(x => x.endsWith('@' + host)), 'cùng một chỗ nghe thì cửa cũ phải đóng trước'); f.open.push(at); return async () => { f.open = f.open.filter(x => x !== at); }; } });
  f.set = m => f.remote.set(m).then(r => r.ok ? 'ok' : r.code);
  f.code = () => f.remote.pair().url.split('#')[1];
  f.join = (name = 'iPhone') => f.remote.claim(f.code(), name);
  return f;
}
const res = () => Object.assign(new EventEmitter(), { destroy() { this.dead = true; this.emit('close'); } });
const DIRECT = `http://${TAIL}:5181@${TAIL}`;

test('bật, tắt: từng dòng của bảng', async () => {
  const f = fake(); await f.remote.start();
  assert.deepEqual([f.remote.view().state, f.open, f.links], ['off', [], [false]], 'mặc định là tắt');
  for (const [m, want] of [
    [{ on: true, addr: '192.168.1.20', https: null }, 'remote-plain'],
    ...['0.0.0.0', '127.0.0.1', '::', 'localhost', 'mac', '100.101.102.104', '', 5, {}, [TAIL], true].map(addr => [{ on: true, addr, https: null }, 'remote-bad']),
    ...['http://desk.example.com', 'https://desk.example.com/a', 'https://localhost', 5, ''].map(https => [{ on: true, addr: TAIL, https }, 'remote-bad']),
    [{ on: true, addr: null, https: null }, 'remote-bad'], [{ on: true }, 'remote-bad'], [{ on: 1, addr: TAIL }, 'remote-bad'], [{ on: 'false' }, 'remote-bad'], [{ on: null }, 'remote-bad'],
  ]) { assert.equal(await f.set(m), want, JSON.stringify(m)); assert.deepEqual([f.open, f.remote.view().on, f.docs], [[], false, []], 'bị từ chối thì không đổi gì'); }

  assert.equal(await f.set({ on: true, addr: TAIL, https: null }), 'ok');
  assert.deepEqual([f.open, f.links.at(-1), f.docs.at(-1), f.said.at(-1)], [[DIRECT], true, { on: true, addr: TAIL, https: null, devices: [] }, { t: 'remote', on: true, addr: TAIL, https: null, port: 5181, state: 'on', devices: [] }]);
  assert.equal(await f.set({ on: true, addr: TAIL, https: 'https://desk.example.com/' }), 'ok');
  assert.deepEqual([f.open, f.docs.at(-1).https], [[DIRECT, 'https://desk.example.com@127.0.0.1'], 'https://desk.example.com']);
  assert.equal(await f.set({ on: true, addr: null, https: TS }), 'ok', 'chỉ HTTPS; đổi địa chỉ thì cửa cũ đóng trước');
  assert.deepEqual(f.open, [`${TS}@127.0.0.1`]);
  assert.equal(await f.set({ on: true, addr: '192.168.1.20', https: TS }), 'remote-plain'); assert.deepEqual(f.open, [`${TS}@127.0.0.1`]);

  f.join(); f.code();
  assert.equal(await f.set({ on: false }), 'ok');
  assert.deepEqual([f.open, f.links.at(-1), f.remote.view().state, f.remote.view().devices.length], [[], false, 'off', 1], 'tắt: đóng cửa, giữ thiết bị');
  assert.deepEqual([f.docs.at(-1).on, f.docs.at(-1).https, f.docs.at(-1).devices.length, f.remote.pair().code], [false, TS, 1, 'remote-off']);
});

test('cổng từ xa đang bận: từ chối, công tắc và cửa cũ như trước; không ghi được file thì nói ra', async () => {
  const f = fake(); await f.remote.start(); f.busy = 'EADDRINUSE';
  assert.equal(await f.set({ on: true, addr: TAIL }), 'remote-port'); assert.deepEqual([f.remote.view().on, f.remote.view().addr, f.remote.view().state, f.docs], [false, null, 'off', []]);
  f.busy = null; assert.equal(await f.set({ on: true, addr: TAIL }), 'ok'); f.busy = 'EADDRINUSE';
  assert.equal(await f.set({ on: true, addr: TAIL, https: TS }), 'remote-port');
  assert.deepEqual([f.open, f.remote.view().https, f.remote.view().state], [[DIRECT], null, 'on'], 'đường đang chạy không bị đụng');
  const g = fake(null, { shut: true }); await g.remote.start(); assert.equal(await g.set({ on: true, addr: TAIL }), 'remote-save'); assert.deepEqual([g.open, g.remote.view().on], [[DIRECT], true], 'đã áp dụng');
  const h = fake(null, { unread: true }); await h.remote.start(); assert.equal(await h.set({ on: true, addr: TAIL }), 'remote-save'); assert.deepEqual(h.docs, [], 'file không đọc được thì không ghi đè');
});

test('lúc khởi động: mở lại như lần trước; địa chỉ không còn thì `net-gone`, tự thử lại, thiết bị giữ nguyên; địa chỉ mất giữa chừng cũng vậy', async () => {
  const dev = { id: 'a', name: 'iPhone', hash: sha('k'), at: 1e12, seen: 1e12 };
  const f = fake({ version: 1, on: true, addr: TAIL, https: null, devices: [dev] }, { every: 5 }), all = f.nets; f.nets = [];
  await f.remote.start();
  assert.deepEqual([f.remote.view().state, f.remote.view().on, f.open, f.links, f.remote.view().devices.map(d => d.id), f.remote.pair().code], ['net-gone', true, [], [true], ['a'], 'remote-off']);
  f.nets = all; await until(() => f.open.length, 'thử lại'); await until(() => f.said.at(-1).state === 'on', 'báo trang'); assert.deepEqual(f.open, [DIRECT]);
  f.nets = []; await until(() => !f.open.length, 'mất mạng thì đóng cửa'); await until(() => f.said.at(-1).state === 'net-gone', 'báo trang');
  await f.remote.stop();
  const g = fake({ version: 1, on: true, addr: '192.168.1.20', https: TS, devices: [] }); await g.remote.start();
  assert.deepEqual([g.open, g.remote.view().state], [[`${TS}@127.0.0.1`], 'net-gone'], 'file bị sửa thành mạng không mã hóa: không mở ở đó, đường HTTPS vẫn chạy');
  for (const addr of ['0.0.0.0', '127.0.0.1', '::']) { const h = fake({ version: 1, on: true, addr, https: null, devices: [] }); await h.remote.start(); assert.deepEqual(h.open, [], addr); }
});

test('remote.json sai kiểu: bỏ dòng hỏng, không đoán', async () => {
  const ok = { id: 'a', name: 'x\ny', hash: sha('k'), at: 1e12, seen: 1e12 };
  const f = fake({ version: 1, on: true, addr: 5, https: 'http://x', devices: [null, 5, 'a', {}, { ...ok, hash: 'k' }, { ...ok, hash: sha('k').toUpperCase() }, { ...ok, id: 5 }, { ...ok, id: '' }, { ...ok, name: 5 }, { ...ok, at: '1' }, { ...ok, at: null }, { ...ok, seen: undefined }, { ...ok, thêm: 1 }] });
  await f.remote.start();
  assert.deepEqual([f.remote.view().on, f.remote.view().devices, f.open, f.links], [false, [{ id: 'a', name: 'x y', at: 1e12, seen: 1e12, live: false }], [], [false]]);
  assert.equal(f.remote.device('dpd=k')?.id, 'a');
  for (const doc of [{ version: 1 }, { version: 1, on: 'true', addr: TAIL, devices: 'x' }, { version: 1, on: 1, addr: TAIL, devices: {} }]) { const g = fake(doc); await g.remote.start(); assert.deepEqual([g.remote.view().on, g.remote.view().devices, g.open], [false, [], []]); }
  const many = fake({ version: 1, devices: Array.from({ length: 9 }, (_, i) => ({ ...ok, id: 'd' + i })) }); await many.remote.start(); assert.equal(many.remote.view().devices.length, 5);
});

test('mã ghép: 128 bit, một lần, 5 phút, mã mới thì mã cũ chết, đổi công tắc thì chết; file chỉ có SHA-256 của khóa', async () => {
  const f = fake(); await f.remote.start(); assert.equal(f.remote.pair().code, 'remote-off'); assert.equal(f.remote.claim('x', 'x'), null, 'chưa xin mã nào');
  await f.set({ on: true, addr: TAIL });
  const p = f.remote.pair(), raw = p.url.split('#')[1];
  assert.deepEqual([p.url.split('#')[0], p.until, Buffer.from(raw, 'base64url').length], [`http://${TAIL}:5181/`, f.t + 5 * MIN, 16]);
  for (const bad of ['', raw + 'a', raw.slice(1), raw.toUpperCase(), undefined, null, 5, {}, [raw]]) assert.equal(f.remote.claim(bad, 'x'), null, String(bad));
  const key = f.remote.claim(raw, 'iPhone'); assert.match(key, /^[0-9a-f]{64}$/); assert.equal(f.remote.claim(raw, 'x'), null, 'dùng lại');
  await until(() => f.docs.at(-1).devices.length, 'lưu'); assert.deepEqual(f.docs.at(-1).devices[0], { id: f.remote.view().devices[0].id, name: 'iPhone', hash: sha(key), at: f.t, seen: f.t });
  assert.ok(!JSON.stringify([f.docs, f.said]).includes(key)); assert.ok(!JSON.stringify(f.said).includes(sha(key)), 'mã băm cũng không ra trang');
  const old = f.code(), next = f.code(); assert.equal(f.remote.claim(old, 'x'), null, 'mã cũ'); f.t += 5 * MIN; assert.equal(f.remote.claim(next, 'x'), null, 'đúng 5 phút là hết');
  const kept = f.code(); f.t += 5 * MIN - 1; assert.ok(f.remote.claim(kept, 'x'));
  const gone = f.code(); await f.set({ on: true, addr: TAIL, https: TS }); assert.equal(f.remote.claim(gone, 'x'), null); assert.ok(f.remote.pair().url.startsWith(TS + '/#'), 'có HTTPS thì dùng nó');
  while (f.remote.view().devices.length < 5) f.join(); assert.equal(f.remote.pair().code, 'remote-full');
  await f.remote.handle['remote-drop']({ device: f.remote.view().devices[4].id }); assert.ok(f.remote.pair().ok, 'gỡ bớt thì ghép được');
});

test('khóa thiết bị: đúng thì nhận, sai, đã gỡ, quá 90 ngày thì không; gỡ là cắt mọi yêu cầu của đúng thiết bị đó', async () => {
  const f = fake(); await f.remote.start(); await f.set({ on: true, addr: TAIL });
  const a = f.join('A'), b = f.join('B'), A = f.remote.device(`dp=1; dpd=${a}`), B = f.remote.device(`dpd=${b}; dp=1`);
  assert.deepEqual([A.name, B.name], ['A', 'B']);
  for (const c of [undefined, '', 'dpd=', 'dpd=sai', `xdpd=${a}`, `dp=${a}`, `dpd=${sha(a)}`, `dpd=${a}0`]) assert.equal(f.remote.device(c), null, String(c));
  const ea = res(), eb = res(), slow = res(); f.remote.hold(A, ea, false); f.t += 5; f.remote.hold(A, ea, true); f.remote.hold(B, eb, true); f.remote.hold(A, slow, false);
  assert.deepEqual(f.said.at(-1).devices.map(d => [d.name, d.live, d.seen]), [['A', true, f.t], ['B', true, f.t]]);
  f.t += 5; eb.emit('close'); assert.deepEqual(f.said.at(-1).devices.map(d => [d.live, d.seen]), [[true, f.t - 5], [false, f.t]], 'lần cuối thấy: lúc rời');
  assert.equal((await f.remote.handle['remote-drop']({ device: A.id })).ok, true);
  assert.deepEqual([ea.dead, slow.dead, eb.dead, f.remote.device(`dpd=${a}`), f.remote.device(`dpd=${b}`)?.name], [true, true, undefined, null, 'B']);
  assert.deepEqual([f.docs.at(-1).devices.map(d => d.name), f.said.at(-1).devices.map(d => d.name)], [['B'], ['B']]);
  for (const device of ['lạ', null, {}]) assert.equal((await f.remote.handle['remote-drop']({ device })).ok, true); assert.equal(f.remote.view().devices.length, 1);
  f.t = B.at + 90 * DAY - 1; assert.ok(f.remote.device(`dpd=${b}`)); f.t++; assert.equal(f.remote.device(`dpd=${b}`), null);
});

test('kho nhận khóa `remote`: ghi rồi đọc lại, chỉ chủ máy đọc được', async () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-remote-')), 'x'), s = createStore(dir);
  await s.write('remote', { on: false }); assert.deepEqual([(await s.read('remote')).doc, modeOf(path.join(dir, 'remote.json'))], [{ version: 1, on: false }, mode(0o600)]);
  fs.rmSync(path.dirname(dir), { recursive: true, force: true });
});

/* ===== daemon thật ===== */
const SERVER = fileURLToPath(new URL('../server.js', import.meta.url)), FAKE = pathToFileURL(fileURLToPath(new URL('./fixtures/fake-net.mjs', import.meta.url))).href;
const freePorts = async n => { const ss = await Promise.all(Array.from({ length: n }, () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => r(s)); }))); const ps = ss.map(s => s.address().port); await Promise.all(ss.map(s => new Promise(r => s.close(r)))); return ps; };
const kids = [], homes = [];
after(async () => {
  for (const c of kids) if (c.exitCode === null && c.signalCode === null) { const gone = new Promise(r => c.once('exit', r)); c.kill('SIGKILL'); await gone; }
  for (const h of homes) fs.rmSync(h, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});
const newHome = () => { const h = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-far-')); homes.push(h); fs.mkdirSync(path.join(h, 'tmp')); return h; };
/** Một daemon trong máy giả. Ba cổng: chính · từ xa (đường HTTPS) · chỗ thay cho `TAIL:<cổng từ xa>`. */
async function daemon(home = newHome(), args = []) {
  const [port, far, direct] = await freePorts(3), d = { home, port, far, direct, out: '', err: '' };
  d.child = spawn(process.execPath, ['--import', FAKE, SERVER, ...args, '--port', String(port), '--remote-port', String(far)], { env: { ...envOf(home, path.join(home, 'tmp')), ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', DP_TEST_DIRECT: String(direct) }, stdio: ['ignore', 'pipe', 'pipe'] });
  kids.push(d.child); d.child.stdout.on('data', c => { d.out += c; }); d.child.stderr.on('data', c => { d.err += c; });
  d.gone = new Promise(r => d.child.once('exit', r));
  await Promise.race([until(() => d.out.includes('DeskPocket: http'), 'daemon chạy'), d.gone]);
  const main = `localhost:${port}`;
  d.tail = `${TAIL}:${far}`;
  d.req = (at, p, { method = 'GET', headers = {}, body, keep } = {}) => new Promise((ok, no) => {
    const host = { main, direct: d.tail, https: new URL(TS).host }[at];
    const r = http.request({ host: '127.0.0.1', port: { main: port, direct, https: far }[at], path: p, method, headers: { host, ...headers } }, res => {
      if (keep) return ok({ code: res.statusCode, res, headers: res.headers });
      let text = ''; res.on('data', c => { text += c; }).on('end', () => ok({ code: res.statusCode, text, headers: res.headers })).on('error', no);
    });
    r.on('error', no); r.end(body);
  });
  d.code = async (...a) => (await d.req(...a)).code;
  d.origin = at => ({ main: `http://${main}`, direct: `http://${d.tail}`, https: TS })[at];
  /** Mở một trang ở cửa `at`, đủ cookie `dp`; `dpd`: khóa thiết bị. */
  d.enter = async (at, dpd) => {
    const first = await d.req(at, '/', { headers: dpd ? { cookie: dpd } : {} }), cookie = [dpd, first.headers['set-cookie'][0].split(';')[0]].filter(Boolean).join('; ');
    const { code, res } = await d.req(at, '/events', { headers: { cookie }, keep: true }); assert.equal(code, 200);
    const p = { cookie, set: first.headers['set-cookie'][0], res, closed: false }; let got = '';
    p.msgs = () => got.split('\n\n').slice(0, -1).filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)));
    p.last = () => p.msgs().filter(m => m.t === 'remote').at(-1);
    res.on('data', c => { got += c; }).on('error', () => {}).on('close', () => { p.closed = true; });
    await until(() => p.last(), 'bản chụp có tin `remote`');
    p.page = p.msgs()[0].page;
    p.post = (m, h) => d.req(at, '/msg', { method: 'POST', body: JSON.stringify({ req: 1, ...m }), headers: { cookie, origin: d.origin(at), 'dp-page': p.page, ...h } });
    p.say = async m => JSON.parse((await p.post(m)).text);
    return p;
  };
  /** Xin mã ở trang `p` của cổng chính rồi ghép ở cửa `at` → cookie `dpd=…`. */
  d.pair = async (p, at, name = 'iPhone') => {
    const { url } = await p.say({ t: 'remote-pair' });
    const r = await d.claim(at, { code: url.split('#')[1], name }); assert.equal(r.code, 200); return { url, set: r.headers['set-cookie'][0], dpd: r.headers['set-cookie'][0].split(';')[0] };
  };
  d.claim = (at, body, h) => d.req(at, '/pair', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { origin: d.origin(at), ...h } });
  return d;
}

test('daemon thật: cửa nào chỉ nhận Host và Origin của cửa đó', { timeout: 60000 }, async () => {
  const d = await daemon(), pc = await d.enter('main');
  assert.deepEqual([pc.last().on, pc.last().state, pc.last().side, pc.last().port], [false, 'off', 'local', d.far]);
  for (const at of ['direct', 'https']) await assert.rejects(d.req(at, '/'), /ECONNREFUSED/, 'tắt thì không có cổng nào');
  assert.deepEqual(await pc.say({ t: 'remote-nets' }), { t: 'ok', req: 1, list: [{ addr: TAIL, name: 'Tailscale', kind: 'private' }, { addr: '192.168.1.20', name: 'en0', kind: 'lan' }] });
  for (const [m, code] of [[{ on: true, addr: '192.168.1.20' }, 'remote-plain'], [{ on: true, addr: '0.0.0.0' }, 'remote-bad']]) assert.deepEqual(await pc.say({ t: 'remote-set', ...m }), { t: 'err', req: 1, message: code, code });
  const squat = net.createServer(); await new Promise(r => squat.listen(d.far, '127.0.0.1', r));
  assert.equal((await pc.say({ t: 'remote-set', on: true, addr: null, https: TS })).code, 'remote-port'); await new Promise(r => squat.close(r));
  assert.equal((await pc.say({ t: 'remote-set', on: true, addr: TAIL, https: null })).t, 'ok');
  await assert.rejects(d.req('https', '/', { headers: { host: 'mac.tail1234.ts.net' } }), /ECONNREFUSED/, 'chưa khai HTTPS thì không có cửa đó');
  assert.equal(await d.code('direct', '/', { headers: { host: 'mac.tail1234.ts.net' } }), 403, 'chưa khai địa chỉ HTTPS');
  assert.equal((await pc.say({ t: 'remote-set', on: true, addr: TAIL, https: TS })).t, 'ok');

  const main = `localhost:${d.port}`, evil = ['evil.com', 'mac.tail1234.ts.net.evil.com', `localhost:${d.far}`, `127.0.0.1:${d.far}`, main, TAIL];
  for (const host of [d.tail, 'mac.tail1234.ts.net', ...evil.filter(h => h !== main)]) assert.equal(await d.code('main', '/', { headers: { host } }), 403, 'cổng chính: ' + host);
  for (const host of [...evil, 'mac.tail1234.ts.net']) assert.equal(await d.code('direct', '/', { headers: { host } }), 403, 'trực tiếp: ' + host);
  for (const host of [...evil, d.tail, `mac.tail1234.ts.net:${d.far}`]) assert.equal(await d.code('https', '/', { headers: { host } }), 403, 'HTTPS: ' + host);
  assert.equal(await d.code('direct', '/'), 200); assert.equal(await d.code('https', '/'), 200); assert.equal(await d.code('https', '/', { headers: { host: 'MAC.Tail1234.ts.net' } }), 200, 'so chữ thường');

  for (const at of ['direct', 'https']) {
    const { dpd } = await d.pair(pc, at), far = await d.enter(at, dpd);
    assert.equal(far.last().side, 'remote'); assert.equal((await far.post({ t: 'acct-list' })).code, 200, at);
    const wrong = [main, `127.0.0.1:${d.port}`, 'evil.com', 'mac.tail1234.ts.net', d.tail].map(h => 'http://' + h).concat(TS, `https://${d.tail}`, 'null').filter(o => o !== d.origin(at));
    for (const origin of wrong) for (const [p, method] of [['/msg', 'POST'], ['/blob', 'POST'], ['/events', 'GET'], ['/shot/x', 'GET'], ['/made/x/y', 'GET']]) assert.equal(await d.code(at, p, { method, headers: { cookie: far.cookie, origin, 'dp-page': far.page } }), 403, `${at} ${p} ${origin}`);
    for (const p of ['/msg', '/blob']) assert.equal(await d.code(at, p, { method: 'POST', headers: { cookie: far.cookie, 'dp-page': far.page } }), 403, 'thiếu Origin');
    for (const site of ['same-site', 'cross-site', 'none']) assert.equal(await d.code(at, '/events', { headers: { cookie: far.cookie, 'sec-fetch-site': site } }), 403, site);
    assert.equal(await d.code(at, '/', { headers: { cookie: far.cookie, 'sec-fetch-dest': 'iframe' } }), 403);
    // cookie lấy được ở phía từ xa không dùng được ở cổng chính, và ngược lại
    assert.equal(await d.code('main', '/msg', { method: 'POST', headers: { cookie: far.cookie, origin: d.origin('main'), 'dp-page': far.page } }), 401);
    assert.equal(await d.code(at, '/events', { headers: { cookie: `${dpd}; ${pc.cookie}` } }), 401);
    // cầm được thiết bị cũng không mở thêm cửa, không ghép thêm được thiết bị
    for (const m of [{ t: 'remote-nets' }, { t: 'remote-set', on: false }, { t: 'remote-pair' }, { t: 'remote-drop', device: far.last().devices[0].id }]) assert.deepEqual(await far.say(m), { t: 'err', req: 1, message: 'remote-local', code: 'remote-local' }, m.t);
    far.res.destroy();
  }
  assert.equal(pc.last().on, true); assert.equal((await pc.say({ t: 'remote-set' })).t, 'err', 'thiếu `on`');
});

test('daemon thật: chưa ghép thì chỉ có trang ghép; ghép; gỡ thì SSE đóng ngay; tắt thì đóng trang từ xa', { timeout: 60000 }, async () => {
  const d = await daemon(), pc = await d.enter('main');
  await pc.say({ t: 'remote-set', on: true, addr: TAIL, https: TS });
  const locked = async (at, h, why) => {
    const cookie = { cookie: h }, page = await d.req(at, '/', { headers: cookie });
    assert.deepEqual([page.code, page.text.includes('/src/pair.js'), page.headers['set-cookie'], page.headers['x-frame-options']], [200, true, undefined, 'DENY'], why);
    assert.equal(await d.code(at, '/src/pair.js', { headers: cookie }), 200, why);
    for (const p of ['/index.html', '/src/app.js', '/src/pair.html', '/src/../src/app.js', '/assets/icon.svg', '/events', '/shot/x', '/made/x/y', '/khong-co', '/favicon.ico', '/pair', '//']) assert.equal(await d.code(at, p, { headers: cookie }), 401, `${why}: ${p}`);
    for (const p of ['/msg', '/blob', '/', '/src/pair.js']) assert.equal(await d.code(at, p, { method: 'POST', body: '{}', headers: { ...cookie, origin: d.origin(at) } }), 401, `${why}: POST ${p}`);
    assert.equal(await d.code(at, '/', { method: 'PUT', headers: cookie }), 401);
  };
  for (const at of ['direct', 'https']) { await locked(at, '', 'chưa ghép'); await locked(at, 'dpd=sai; ' + pc.cookie, 'khóa sai, dù có `dp` của cổng chính'); }

  // bảng POST /pair
  assert.equal((await d.claim('direct', { code: 'x', name: 'x' })).code, 403, 'chưa xin mã nào');
  const { url, until: end } = await pc.say({ t: 'remote-pair' }), code = url.split('#')[1]; assert.ok(url.startsWith(TS + '/#') && end > Date.now() + 4 * MIN);
  for (const origin of [undefined, 'null', 'http://evil.com', TS, d.origin('main')]) assert.equal((await d.req('direct', '/pair', { method: 'POST', body: JSON.stringify({ code }), headers: origin ? { origin } : {} })).code, 403, String(origin));
  for (const body of ['', '{', 'x']) assert.equal((await d.claim('direct', body)).code, 400, body);
  for (const body of ['null', '[]', '5', '{}', { code: code + 'x' }, { code: [code] }]) assert.equal((await d.claim('direct', body)).code, 403, JSON.stringify(body));
  assert.equal((await d.claim('direct', JSON.stringify({ code, name: 'x'.repeat(1024) }))).code, 413);
  assert.equal((await d.claim('main', { code, name: 'x' })).code, 404, 'cổng chính không có đường này');
  const got = await d.claim('direct', { code, name: ' iPhone\n' }), set = got.headers['set-cookie'][0], dpd = set.split(';')[0];
  assert.equal(got.code, 200); assert.match(set, /^dpd=[0-9a-f]{64}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=7776000$/);
  assert.equal((await d.claim('direct', { code, name: 'x' })).code, 403, 'mã dùng lại');
  assert.match((await d.pair(pc, 'https', 'iPad')).set, /; Max-Age=7776000; Secure$/);
  await until(() => pc.last().devices.length === 2, 'trang trên máy thấy thiết bị mới'); assert.deepEqual(pc.last().devices.map(x => [x.name, x.live]), [['iPhone', false], ['iPad', false]]);

  // đã ghép: có `dpd` mà thiếu `dp` thì 401; vào `/` lấy `dp`; file tĩnh, bàn
  for (const p of ['/events', '/shot/x', '/made/x/y']) assert.equal(await d.code('direct', p, { headers: { cookie: dpd } }), 401, p);
  assert.equal(await d.code('direct', '/msg', { method: 'POST', body: '{}', headers: { cookie: dpd, origin: d.origin('direct') } }), 401);
  assert.equal(await d.code('direct', '/src/app.js', { headers: { cookie: dpd } }), 200); assert.equal(await d.code('direct', '/daemon/server.js', { headers: { cookie: dpd } }), 404);
  const far = await d.enter('direct', dpd); assert.match(far.set, /^dp=[0-9a-f]{64}; HttpOnly; SameSite=Strict; Path=\/$/);
  await until(() => pc.last().devices[0].live, 'đang mở'); assert.equal(pc.last().side, 'local'); assert.equal(far.last().side, 'remote');
  assert.equal(far.msgs()[0].t, 'welcome', '`welcome` luôn đứng đầu');
  const file = path.join(d.home, '.deskpocket', 'remote.json'), saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual([modeOf(file), saved().devices[0].hash, fs.readFileSync(file, 'utf8').includes(dpd.slice(4))], [mode(0o600), sha(dpd.slice(4)), false]);

  // gỡ khi đang nối, và khi đang gửi dở một tin
  const slow = net.connect(d.direct, '127.0.0.1'); let cut = false; slow.on('error', () => {}).on('close', () => { cut = true; });
  slow.write(`POST /msg HTTP/1.1\r\nHost: ${d.tail}\r\nCookie: ${far.cookie}\r\nOrigin: ${d.origin('direct')}\r\ndp-page: ${pc.page}\r\nContent-Length: 99\r\n\r\n{`); await new Promise(r => setTimeout(r, 50));
  assert.equal((await pc.say({ t: 'remote-drop', device: pc.last().devices[0].id })).t, 'ok');
  await until(() => far.closed && cut, 'mọi kết nối của nó đóng'); await locked('direct', far.cookie, 'đã gỡ');
  assert.deepEqual(saved().devices.map(x => x.name), ['iPad']); assert.equal(pc.closed, false);
  assert.equal((await d.claim('direct', { code, name: 'x' })).code, 403);

  // đủ 5 thiết bị
  while (pc.last().devices.length < 5) { const n = pc.last().devices.length; await d.pair(pc, 'https'); await until(() => pc.last().devices.length > n, 'thêm'); }
  assert.equal((await pc.say({ t: 'remote-pair' })).code, 'remote-full');

  // tắt: đóng cổng và trang từ xa, giữ thiết bị; bật lại thì khóa cũ còn dùng được; daemon chạy lại cũng vậy
  await pc.say({ t: 'remote-drop', device: pc.last().devices[4].id }); const again = await d.pair(pc, 'direct'), p2 = await d.enter('direct', again.dpd);
  assert.equal((await pc.say({ t: 'remote-set', on: false })).t, 'ok'); await until(() => p2.closed, 'trang từ xa đóng'); assert.equal(pc.closed, false);
  for (const at of ['direct', 'https']) await assert.rejects(d.req(at, '/'), /ECONNREFUSED/);
  assert.deepEqual([pc.last().devices.length, saved().on, saved().devices.length], [5, false, 5]);
  await pc.say({ t: 'remote-set', on: true, addr: TAIL, https: null }); (await d.enter('direct', again.dpd)).res.destroy();
  d.child.kill('SIGKILL'); await d.gone;
  const e = await daemon(d.home); await until(async () => await e.code('direct', '/', { headers: { cookie: again.dpd } }).catch(() => 0) === 200, 'tự mở lại');
  assert.equal((await e.enter('direct', again.dpd)).last().state, 'on'); assert.equal(await e.code('direct', '/events', { headers: { cookie: p2.cookie } }), 401, '`dp` của lần chạy trước: tải lại trang là có cái mới');
});

test('daemon thật: remote.json hỏng thì tắt, để sang bên; hai cờ dòng lệnh', { timeout: 60000 }, async () => {
  const home = newHome(), dir = path.join(home, '.deskpocket'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'remote.json'), '{hỏng');
  const d = await daemon(home, ['--pair']); await until(() => d.out.includes('Chưa có đường dẫn ghép: remote-off'), 'chưa bật'); const pc = await d.enter('main');
  assert.deepEqual([pc.last().on, pc.last().devices, fs.readdirSync(dir).some(f => f.startsWith('remote.json.hong-'))], [false, [], true]);
  d.child.kill('SIGKILL'); await d.gone;
  const e = await daemon(home, ['--remote-https', TS + '/', '--pair']); await until(() => e.out.includes('#'), 'đường dẫn ghép');
  const url = /https:\S+/.exec(e.out)[0]; assert.match(url, /^https:\/\/mac\.tail1234\.ts\.net\/#[\w-]{22}$/);
  const r = await e.claim('https', { code: url.split('#')[1], name: 'Android' }); assert.equal(r.code, 200); assert.equal((await e.enter('https', r.headers['set-cookie'][0].split(';')[0])).last().https, TS);
  await assert.rejects(e.req('direct', '/'), /ECONNREFUSED/, 'cờ chỉ bật đường HTTPS');
  for (const [args, why] of [[['--remote-https', 'http://desk.example.com'], /remote-bad/], [['--remote-port', 'x'], /--remote-port/], [['--remote-port', '0'], /--remote-port/]]) {
    const bad = await daemon(newHome(), args); assert.equal(await bad.gone, 1, args.join(' ')); assert.match(bad.err, why);
  }
});
