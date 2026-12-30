// find() của src/find.js: mỗi dòng "Bảng find(q, rows)" trong docs/plans/2026-12-29-tim-kiem-va-khung.md là một ca.
// textsOf(): bảng trong docs/plans/2026-12-29-thung-rac.md.
//   node scripts/find-test.mjs
import assert from 'node:assert/strict';
import { find, marks, pieces, shelves, textsOf, branchTexts } from '../src/find.js';

const row = (id, name, ...texts) => ({ id, name, texts });
const ids = l => l.map(x => x.id);
const three = [row(1, 'Một', 'a'), row(2, 'Hai'), row(3, 'Ba')];
const all = [1, 2, 3].map(id => ({ id, at: null, snippet: '' }));

assert.deepEqual(find('', three), all, 'ca 1');
assert.deepEqual(find('   ', three), all, 'ca 2');
assert.deepEqual(find('du an', [row(1, 'Dự án A')]), [{ id: 1, at: 'name', snippet: '' }], 'ca 3');
assert.equal(find('DỰ ÁN', [row(1, 'du an a')])[0].at, 'name', 'ca 4');
assert.deepEqual(ids(find('đăng nhập', [row(1, 'Sửa dang nhap')])), [1], 'ca 5');
assert.equal(find('login bug', [row(1, 'Bug', 'login fails')])[0].at, 'text', 'ca 6');
assert.deepEqual(find('login bug', [row(1, 'Bug', 'nothing')]), [], 'ca 7');
assert.deepEqual(find('abc', three), [], 'ca 8');
assert.deepEqual(ids(find('a', [row(1, 'x', 'a'), row(2, 'a')])), [2, 1], 'ca 9');
assert.deepEqual(ids(find('a', [row(1, 'a1'), row(2, 'a2')])), [1, 2], 'ca 10');
const { snippet } = find('kim', [row(1, 'x', 'z '.repeat(1250) + 'kim' + ' z'.repeat(1250))])[0];
assert.ok(snippet.length <= 90 && snippet.includes('kim') && snippet.startsWith('…') && snippet.endsWith('…'), 'ca 11: ' + snippet);
{ const far = n => find('kim', [row(1, 'x', 'z'.repeat(n) + 'kim' + ' z'.repeat(9000))])[0].snippet; for (const n of [0, 3998, 3999, 4000, 4199, 9000]) assert.ok(far(n).includes('kim'), 'chỗ khớp ở ký tự ' + n); }
{ const long = 'xy'.repeat(150); assert.ok(marks(find(long, [row(1, 'a', 'z'.repeat(3950) + long + 'z'.repeat(3950))])[0].snippet, long.slice(0, 50)).length, 'từ dài nằm vắt qua mốc 4000 vẫn vào đoạn trích'); }
assert.deepEqual(ids(find('a.b(', [row(1, 'a.b(c)'), row(2, 'axb(c)')])), [1], 'ca 12');
assert.deepEqual(ids(find('dự án', [row(1, 'Dự án'.normalize('NFD'))])), [1], 'ca 13');
assert.deepEqual(find('x', []), [], 'ca 14');
{ const r = [row(1, 'x', 'Đăng nhập')]; for (const [q, n] of [['dang', 1], ['nhap', 1], ['abc', 0]]) assert.equal(find(q, r).length, n, 'cùng một mảng, tìm nhiều lần'); }
assert.deepEqual(find('x', [{ id: 1, name: null }, { id: 2 }]), [], 'ca 15');

// chỗ tô chữ khớp: theo chữ gốc, các đoạn chồng nhau thì gộp
assert.deepEqual(marks('Đăng nhập', 'dang nhap'), [[0, 4], [5, 9]]);
assert.deepEqual(marks('abab', 'ab ba'), [[0, 4]]);
assert.deepEqual(marks('👋 chào', 'chao'), [[3, 7]]);

// cắt chữ để tô: ghép lại đúng chữ gốc
assert.deepEqual(pieces('Đăng nhập', 'nhap'), [['Đăng ', false], ['nhập', true]]);
assert.deepEqual([pieces('abc', ''), pieces('', 'a')], [[['abc', false]], []]);

// chữ tìm được của một card
const card = (o, ...turns) => ({ turns, ...o }), turn = o => ({ text: '', lists: [], ...o });
assert.deepEqual(textsOf(card({}, turn({ text: 'hỏi', body: 'đáp' }))), ['hỏi', 'đáp'], 'textsOf ca 1');
assert.deepEqual(textsOf(card({}, turn({ body: null, stream: 'đang viết' }))), ['đang viết'], 'textsOf ca 2');
assert.deepEqual(textsOf(card({}, turn({ lists: [{ title: 'Danh sách', items: [{ ref: 'A-1', title: 'Việc', detail: 'chi tiết' }] }] }))), ['Danh sách', 'A-1', 'Việc', 'chi tiết'], 'textsOf ca 3');
assert.deepEqual(textsOf(card({ queue: [{ id: 'q', text: 'câu chờ' }] })), ['câu chờ'], 'textsOf ca 4');
assert.deepEqual(textsOf({ turns: [{ text: 'chỉ có câu hỏi' }] }), ['chỉ có câu hỏi'], 'textsOf ca 5');
assert.deepEqual(textsOf(card({ title: 'Tên', summary: '' })), [], 'textsOf ca 6');
assert.deepEqual(textsOf(card({ summary: 'mô tả', changes: [{ path: 'x' }], artifacts: [{ title: 'y' }] }, turn({ text: 'a', logs: ['nhật ký'], sid: 's1', lastUuid: 'u1' }))), ['mô tả', 'a'], 'textsOf ca 7');
assert.deepEqual(branchTexts([card({ title: 'Gốc', ref: 'G-1', summary: 'g' }), card({ title: 'Con', ref: 'C-1' }, turn({ text: 'c' }))]), ['g', 'C-1', 'Con', 'c'], 'nhánh: tên card con có, tên gốc thì không');

// mục lục trên điện thoại: chia theo khung, thứ tự, card nhánh
const job = (id, n, o = {}) => ({ id, n, up: [], frame: null, name: id, need: false, ...o });
const look = (rows, frames = [], by = 'made') => shelves(rows, frames, by).map(s => [s.frame, s.need, s.rows.map(r => '.'.repeat(r.depth) + r.id).join(' ')]);
assert.deepEqual(look([]), [], 'bàn trống');
assert.deepEqual(look([job('a', 1), job('b', 2), job('c', 3)]), [[null, 0, 'c b a']], 'mới nhất trước');
assert.deepEqual(look([job('a', 3, { name: 'Việc 10' }), job('b', 1, { name: 'Việc 2' }), job('c', 2, { name: 'Ăn' })], [], 'name'), [[null, 0, 'c b a']], 'theo tên, tiếng Việt, số theo giá trị');
assert.deepEqual(look([job('a', 1, { need: true }), job('b', 2), job('c', 3, { need: true })]), [[null, 2, 'c a b']], 'cần bạn lên đầu, trong đó mới nhất trước');
assert.deepEqual(look([job('a', 1, { need: true, name: 'z' }), job('b', 2)], [], 'name'), [[null, 1, 'a b']], 'theo tên thì cần bạn vẫn lên đầu');
assert.deepEqual(look([job('a', 1), job('a1', 3, { up: ['a'] }), job('a2', 4, { up: ['a1', 'a'] }), job('b', 2)]), [[null, 0, 'b a .a1 ..a2']], 'nhánh thụt dưới cha, không tự lên đầu');
assert.deepEqual(look([job('a', 1), job('a1', 2, { up: ['a'] }), job('a2', 3, { up: ['a'], need: true }), job('b', 9)]), [[null, 1, 'a .a2 .a1 b']], 'nhánh cần bạn kéo cả việc lên đầu');
assert.deepEqual(look([job('a', 1), job('a2', 4, { up: ['a1', 'a'] })]), [[null, 0, 'a .a2']], 'cha bị lọc bỏ: treo vào tổ tiên gần nhất');
assert.deepEqual(look([job('a2', 4, { up: ['a1', 'a'] })]), [[null, 0, 'a2']], 'không còn tổ tiên nào: đứng riêng');
assert.deepEqual(look([job('a', 1), job('b', 2, { frame: 'k2' }), job('c', 3, { frame: 'k1', need: true })], ['k1', 'k2', 'k3']), [['k1', 1, 'c'], ['k2', 0, 'b'], [null, 0, 'a']], 'khung theo thứ tự trên bàn, khung không có dòng thì bỏ, ngoài khung cuối cùng');
assert.deepEqual(look([job('a', 1, { frame: 'đã-xóa' })], []), [[null, 0, 'a']], 'khung lạ: coi như ngoài khung');
assert.deepEqual(look([job('g', Infinity), job('h', Infinity), job('a', 1)]), [[null, 0, 'g h a']], 'không rõ số thứ tự: giữ thứ tự vào');

console.log('✓ tìm card: đủ 15 ca của find, 7 ca của textsOf · mục lục trên điện thoại: đủ 12 ca');
