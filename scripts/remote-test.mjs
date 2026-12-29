// Kiểm tra phần thuần của mục Kết nối (src/remote.js): địa chỉ HTTPS, mạng được chọn sẵn, đếm ngược. Luật thật ở daemon/test/remote.test.mjs.
import assert from 'node:assert/strict';
globalThis.document ??= { createTreeWalker() {}, createComment() {}, querySelector() {}, addEventListener() {} }; // lit-html và src/controls.js đụng tới lúc nạp
globalThis.addEventListener ??= () => {};
const { httpsOf, netOf, clock, wish, canPair, reach, origin } = await import('../src/remote.js');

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
// tắt luôn gửi được, dù ô HTTPS đang có gì; đổi thứ khác thì ô đó phải đúng
const open = { on: true, addr: ts.addr, https: null, state: 'on' };
for (const typed of [null, '', 'http://sai', 'https://moi.example.com']) assert.deepEqual(wish(open, [ts], undefined, typed, { on: false }), { send: { on: false, addr: ts.addr, https: null } }, `tắt khi ô HTTPS là ${typed}`);
assert.deepEqual(wish({ ...open, addr: null, https: 'https://a.b' }, null, undefined, 'x', { on: false }).send, { on: false, addr: null, https: 'https://a.b' }, 'chưa dò xong mạng cũng tắt được');
assert.ok(wish({ ...open, on: false }, [ts], undefined, 'http://sai', { on: true }).error, 'bật với ô HTTPS sai thì nói ra');
assert.ok(wish(open, [ts], undefined, 'http://sai', {}).error);
assert.deepEqual(wish(open, [ts], undefined, 'https://a.b/', {}), { send: { on: true, addr: ts.addr, https: 'https://a.b' } });
assert.equal(wish({ ...open, on: false, addr: null }, [lan], undefined, null, { on: true }).guide, true, 'không có mạng riêng: mở hướng dẫn');

for (const [state, https, ok] of [['on', null, true], ['on', 'https://a.b', true], ['net-gone', null, false], ['net-gone', 'https://a.b', true], ['port-busy', 'https://a.b', false], ['port-denied', null, false], ['off', 'https://a.b', false]])
  assert.equal(canPair({ state, https }), ok, `${state} ${https}`);
assert.match(reach('http://100.101.102.103:5181/#x'), /Tailscale/);
assert.match(reach('https://mac.tail1234.ts.net/#x'), /Tailscale/);
assert.doesNotMatch(reach('https://desk.example.com/#x'), /Tailscale/);
const at = new Date(2026, 11, 30, 2, 5).getTime(); // giờ của máy này
assert.match(origin({ at, from: '100.64.0.9' }), /^Ghép (?=.*02:05)(?=.*30).* · từ 100\.64\.0\.9$/);
assert.match(origin({ at, from: null }), / · qua HTTPS$/);
console.log('remote-test: ok');
