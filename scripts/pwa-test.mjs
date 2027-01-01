// Cài thành ứng dụng: service worker (src/sw.js), manifest, và cách cài theo trình duyệt (src/install.js): node scripts/pwa-test.mjs
// Bảng ca: docs/plans/2027-01-01-zip-kem-node-pwa.md phần G.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { wayOf } from '../src/install.js';

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), code = read('src/sw.js');
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0 Safari/537.36 Edg/159.0', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/159.0 Safari/537.36';

/** Chạy sw.js trong một service worker giả. `net`: fetch làm gì. → (yêu cầu) → null khi nó không đụng tới, hoặc Response. */
function worker(net, { origin = 'http://localhost:5180', ua = MAC } = {}) {
  const on = {}, calls = [], self = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim() {} }, location: { origin }, navigator: { userAgent: ua } };
  const box = vm.createContext({ self, URL, Response, fetch: async r => { calls.push(r); return net(r); }, get caches() { throw new Error('không được lưu gì'); }, get indexedDB() { throw new Error('không được lưu gì'); } });
  vm.runInContext(code, box);
  const ask = async r => { let got = null; on.fetch({ request: { method: 'GET', mode: 'navigate', destination: 'document', ...r, url: new URL(r.url, origin).href }, respondWith: p => { got = p; } }); return got && await got; };
  return Object.assign(ask, { calls, on });
}
const dead = async () => { throw new TypeError('Failed to fetch'); };

for (const status of [200, 401, 403, 500]) { const was = new Response('x', { status }), ask = worker(async () => was); assert.equal(await ask({ url: '/' }), was, `daemon trả ${status}: đưa nguyên`); }
for (const status of [502, 504]) assert.match(await (await worker(async () => new Response('proxy', { status }), { origin: 'https://may.mang.ts.net' })({ url: '/' })).text(), /Không nối được tới máy của bạn/, `proxy trả ${status}: phía sau nó không có daemon`);
{ const ask = worker(dead); // daemon tắt: chỉ việc mở trang `/` có trang thay, mọi thứ khác lỗi như khi không có service worker
  for (const url of ['/', '/?mock']) { const r = await ask({ url }); assert.equal(r.status, 503); assert.match(r.headers.get('content-security-policy'), /default-src 'none'/); assert.match(await r.text(), /DeskPocket chưa chạy/); }
  for (const r of [{ url: '/', destination: 'iframe' }, { url: '/src/frame.html', destination: 'iframe' }, { url: '/made/c1/a.pdf' }, { url: '/shot/1', mode: 'no-cors', destination: 'image' }, { url: '/src/app.js', mode: 'cors', destination: 'script' },
    { url: '/events', mode: 'cors', destination: '' }, { url: '/msg', method: 'POST', mode: 'cors', destination: '' }, { url: '/blob', method: 'POST', mode: 'cors', destination: '' }, { url: '/', method: 'POST' }, { url: '/', mode: 'cors', destination: '' },
    { url: 'https://example.com/' }, { url: 'http://localhost:5181/' }]) assert.equal(await ask(r), null, 'không đụng ' + JSON.stringify(r));
  assert.equal(ask.calls.length, 2);
}
const text = async (origin, ua) => (await worker(dead, { origin, ua })({ url: '/' })).text();
assert.match(await text('http://localhost:5180', WIN), /DeskPocket\.cmd/); for (const re of [/<b>DeskPocket<\/b>/, /DeskPocket\.command/]) assert.match(await text('http://127.0.0.1:5180', MAC), re); for (const re of [/~\/\.local\/share\/deskpocket\/DeskPocket\.sh/, /DeskPocket\.command/]) assert.match(await text('http://localhost:5180', 'X11; Linux x86_64'), re);
const far = await text('https://may.mang.ts.net', 'iPhone'); assert.match(far, /Không nối được tới máy của bạn/); assert.doesNotMatch(far, /DeskPocket\.c/, 'ở thiết bị khác thì không có file nào để bấm');
for (const t of [far, await text('http://localhost:5180', WIN)]) { assert.match(t, /<meta http-equiv="refresh" content="\d+">/, 'tự thử lại'); assert.doesNotMatch(t, /<script|\bon\w+=|https?:\/\/(?!www\.w3\.org)/, 'không script, không tải gì'); }
for (const word of ['caches', 'indexedDB', 'importScripts', 'postMessage']) assert.ok(!new RegExp(`\\b${word}\\b`).test(code.replace(/\/\/.*/g, '')), 'sw.js không dùng ' + word);

// manifest: các icon có thật, đúng cỡ đã khai
const man = JSON.parse(read('assets/app.webmanifest'));
assert.deepEqual([man.start_url, man.scope, man.display], ['/', '/', 'standalone']);
for (const i of man.icons) { const b = fs.readFileSync(new URL('..' + i.src, import.meta.url)); assert.equal(b.toString('ascii', 1, 4), 'PNG'); assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, i.sizes, i.src); }
assert.ok(['192x192', '512x512'].every(s => man.icons.some(i => i.sizes === s && !i.purpose)) && man.icons.some(i => i.purpose === 'maskable'));
assert.match(read('index.html'), /<link rel="manifest" href="\/assets\/app\.webmanifest" crossorigin="use-credentials">/, 'thiếu use-credentials thì cổng từ xa trả 401');

// cách cài
const way = o => wayOf({ app: false, offer: null, ua: WIN, ...o });
assert.equal(way({ app: true, offer: {} }).way, 'app'); assert.equal(way({ offer: {} }).way, 'ask');
for (const [o, re] of [[{}, /thanh địa chỉ/], [{ ua: 'Mozilla/5.0 (Windows NT 10.0; rv:150.0) Gecko/20100101 Firefox/150.0' }, /Firefox/], [{ ua: 'Mozilla/5.0 (Macintosh) AppleWebKit/605 Version/26 Safari/605' }, /Dock/],
  [{ ua: 'Mozilla/5.0 (Macintosh) AppleWebKit/605 Version/26 Safari/605', touch: 5 }, /Chia sẻ/], [{ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0) CriOS/150' }, /Chia sẻ/], [{ ua: '' }, /Edge hoặc Chrome/]]) { const w = way(o); assert.equal(w.way, 'hand'); assert.match(w.text, re); }
console.log('✓ pwa');
