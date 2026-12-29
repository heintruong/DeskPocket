// find() của src/find.js: mỗi dòng "Bảng find(q, rows)" trong docs/plans/2026-12-29-tim-kiem-va-khung.md là một ca.
//   node scripts/find-test.mjs
import assert from 'node:assert/strict';
import { find, marks } from '../src/find.js';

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

console.log('✓ tìm card: đủ 15 ca');
