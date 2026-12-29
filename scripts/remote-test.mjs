// Kiểm tra phần thuần của mục Kết nối (src/remote.js): địa chỉ HTTPS, mạng được chọn sẵn, đếm ngược. Luật thật ở daemon/test/remote.test.mjs.
import assert from 'node:assert/strict';
globalThis.document ??= { createTreeWalker() {}, createComment() {}, querySelector() {}, addEventListener() {} }; // lit-html và src/controls.js đụng tới lúc nạp
globalThis.addEventListener ??= () => {};
const { httpsOf, netOf, clock } = await import('../src/remote.js');

for (const [typed, https] of [['', null], ['  ', null], ['https://mac.tail1234.ts.net', 'https://mac.tail1234.ts.net'], [' https://desk.example.com/ ', 'https://desk.example.com'], ['https://desk.example.com:8443', 'https://desk.example.com:8443']])
  assert.deepEqual(httpsOf(typed), { https }, typed);
for (const bad of ['http://desk.example.com', 'desk.example.com', 'https://a.b/x', 'https://a.b/?q', 'https://a.b/#x', 'https://u:p@a.b', 'https://'])
  assert.ok(httpsOf(bad).error, bad);

const lan = { addr: '192.168.1.20', kind: 'lan' }, ts = { addr: '100.101.102.103', kind: 'private' };
assert.equal(netOf([lan, ts], { addr: null, https: null }), ts.addr, 'mạng riêng được chọn sẵn, không bao giờ là Wi-Fi thường');
assert.equal(netOf([lan], { addr: null, https: null }), null);
assert.equal(netOf(null, { addr: null, https: null }), null, 'chưa dò xong');
assert.equal(netOf([lan, ts], { addr: '100.1.1.1', https: null }), '100.1.1.1', 'đã chọn từ trước thì giữ');
assert.equal(netOf([ts], { addr: null, https: 'https://a.b' }), null, 'chỉ dùng HTTPS: không tự mở thêm đường');
assert.equal(netOf([ts], { addr: null, https: 'https://a.b' }, ts.addr), ts.addr);

assert.deepEqual([300_000, 299_001, 59_000, 1, 0, -5].map(clock), ['5:00', '5:00', '0:59', '0:01', '0:00', '0:00']);
console.log('remote-test: ok');
