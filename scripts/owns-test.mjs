#!/usr/bin/env node
// Kiểm tra lời của mục Bản riêng (src/owns.js): điều phải nói trước khi xóa, và vì sao chưa xóa được. Luật thật ở daemon/test/clear*.test.mjs.
import assert from 'node:assert/strict';
const el = () => ({ classList: { add() {} }, append() {}, setAttribute() {} }); // src/state.js, lit-html và src/controls.js đụng tới lúc nạp
globalThis.document = { documentElement: { style: { setProperty() {} }, dataset: {} }, createTreeWalker: () => ({}), createComment() {}, querySelector: el, createElement: el, createElementNS: el, addEventListener() {} };
globalThis.location = { search: '' }; globalThis.addEventListener ??= () => {};
const { DROPPED, facts, names, refused, warning } = await import('../src/owns.js');
const { APART_CODES, BRING_CODES, OWN_CODES } = await import('../src/wire.js');

const row = o => ({ own: 'viec-0a1b2c', repo: '/r', at: 0, state: 'ok', branch: 'deskpocket/viec', left: 0, nested: [], hidden: { files: [], more: 0 }, repos: { files: [], more: 0 }, cut: false, seen: '', desk: [], closed: 0, away: false, old: null, ...o });
const all = r => { const w = warning(r); return [w.keep.join(''), w.lose?.join('') ?? '', w.git?.join('') ?? '', ...w.more].join(' '); };
// nhánh của DeskPocket thì phần đã làm ở đó; HEAD rời hay nhánh của người dùng thì một nhánh mới
assert.match(all(row()), /còn ở nhánh deskpocket\/viec, kể cả file chưa commit/); assert.match(all(row()), /đã gộp .* thì được xóa luôn/); assert.doesNotMatch(all(row()), /mất/);
for (const branch of [null, 'main', 'deskpocket']) assert.match(all(row({ branch })), /nhánh mới tên deskpocket\/giu-/);
// file bị bỏ qua: luôn nói là mất, có tên
assert.match(all(row({ hidden: { files: ['.env', 'dist/'], more: 3 } })), /mất hẳn: \.env, dist\/ và 3 thứ khác/);
assert.match(all(row({ desk: [{}, {}], closed: 1, old: { times: 1, size: 1 } })), /2 card đang dùng sẽ chỉ còn để xem\. Việc trong Đã đóng .* chỉ để xem\. Bản cũ .* vẫn được giữ/);
// repo git độc lập ở chỗ bị bỏ qua: nêu đích danh, và nói mất cả lịch sử; chưa xem hết thì nói là chưa xem hết
assert.match(all(row({ hidden: { files: ['vendor/'], more: 0 }, repos: { files: ['vendor/lib/'], more: 0 } })), /repo git riêng: vendor\/lib\/\. Xóa là mất cả lịch sử commit/); assert.match(all(row({ cut: true })), /chưa xem hết/);
// sau khi xóa: nói đúng nhánh nào còn, nhánh nào mới có
assert.match(DROPPED({ kept: 'deskpocket/a', also: null }), /ở nhánh deskpocket\/a$/); assert.match(DROPPED({ kept: null, also: null }), /đã gộp vào nhánh đang mở .* cũng được xóa$/); assert.match(DROPPED({ kept: null, also: 'deskpocket/giu-a' }), /giữ ở deskpocket\/giu-a$/);
assert.equal(names({ files: ['a'], more: 0 }), 'a');
// không đếm được thì không nói là không còn gì; tab đang đóng thì không nói là không card nào dùng
assert.match(facts(row({ left: -1 }), 1).join(), /chưa đếm được/); assert.match(facts(row(), 1).join(), /không còn gì chưa đưa về.*không card nào dùng/); assert.match(facts(row({ left: 2 }), 1).join(), /2 file chưa đưa về/);
{ const t = facts(row({ away: true }), 1).join(); assert.match(t, /tab đang đóng/); assert.doesNotMatch(t, /không card nào/); }
assert.doesNotMatch(facts(row({ state: 'lost' }), 1).join(), /đưa về/);
// mọi mã đều có lời, không lọt mã ra ngoài; mã riêng của việc xóa có lời riêng; mất mạng thì không nói là vẫn còn nguyên
const said = new Set(), f = { files: ['x'], more: 1 };
for (const code of [...OWN_CODES, ...APART_CODES, ...BRING_CODES, 'apart-gone', 'apart-running', 'apart-rest', undefined]) for (const old of [false, true]) { const t = refused({ code, files: f }, old); assert.ok(t && !/apart-|undefined/.test(t), code); if (!old && OWN_CODES.includes(code)) said.add(t); }
assert.equal(said.size, OWN_CODES.length); assert.match(refused({ code: 'apart-nested', files: f }), /x và 1 thứ khác/); assert.match(refused({ code: 'apart-nested' }), /repo git khác/);
assert.equal(refused({ lost: true, message: 'Không gửi được' }), 'Không gửi được'); assert.match(refused({ code: 'apart-torn' }), /thử lại cũng vậy/); assert.doesNotMatch(refused({ code: 'apart-torn' }), /Hãy thử lại/);
for (const code of ['apart-rest', 'apart-aside']) assert.doesNotMatch(refused({ code }), /còn nguyên/);

console.log('owns-test: ok');
