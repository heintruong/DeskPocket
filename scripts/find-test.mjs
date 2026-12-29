// find() của src/find.js: mỗi dòng "Bảng find(q, rows)" trong docs/plans/2026-12-29-tim-kiem-va-khung.md là một ca.
//   node scripts/find-test.mjs
import assert from 'node:assert/strict';
import { find, marks, shelves } from '../src/find.js';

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
assert.deepEqual(ids(find('a.b(', [row(1, 'a.b(c)'), row(2, 'axb(c)')])), [1], 'ca 12');
assert.deepEqual(ids(find('dự án', [row(1, 'Dự án'.normalize('NFD'))])), [1], 'ca 13');
assert.deepEqual(find('x', []), [], 'ca 14');
assert.deepEqual(find('x', [{ id: 1, name: null }, { id: 2 }]), [], 'ca 15');

// chỗ tô chữ khớp: theo chữ gốc, các đoạn chồng nhau thì gộp
assert.deepEqual(marks('Đăng nhập', 'dang nhap'), [[0, 4], [5, 9]]);
assert.deepEqual(marks('abab', 'ab ba'), [[0, 4]]);
assert.deepEqual(marks('👋 chào', 'chao'), [[3, 7]]);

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

console.log('✓ tìm card: đủ 15 ca · mục lục trên điện thoại: đủ 12 ca');
