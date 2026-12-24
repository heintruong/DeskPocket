#!/usr/bin/env node
// Checks the pure parts of the folder picker (src/folders.js): node scripts/folders-test.mjs
import assert from 'node:assert/strict';
globalThis.document = { createTreeWalker: () => ({}), createComment: () => ({}), createElement: () => ({}) }; // lit-html touches it on import
const { matches, crumbs, typed } = await import('../src/folders.js');
const { join, parent, baseName } = await import('../src/path.js');

const L = ['.git', 'Ảnh', 'Dự án', 'my-app', 'App'];
assert.deepEqual(matches(L, ''), ['Ảnh', 'Dự án', 'my-app', 'App'], 'thư mục ẩn không hiện');
assert.deepEqual(matches(L, 'app'), ['App', 'my-app'], 'tên bắt đầu bằng chữ đang gõ đứng trước');
assert.deepEqual(matches(L, 'du an'), ['Dự án']);
assert.deepEqual(matches(['Dự án'.normalize('NFD')], 'dự'), ['Dự án'.normalize('NFD')]);
assert.deepEqual(matches(L, '.g'), ['.git']);

const c = (p, h = '/Users/a') => crumbs(p, h).map(s => `${s.name}=${s.path}`);
assert.deepEqual(c('/Users/a/x/y'), ['Máy này=/', 'a=/Users/a', 'x=/Users/a/x', 'y=/Users/a/x/y']);
assert.deepEqual(c('/Users/ab'), ['Máy này=/', 'Users=/Users', 'ab=/Users/ab'], 'chỉ giống phần đầu tên thì không phải trong thư mục nhà');
assert.deepEqual(c('/'), ['Máy này=/']);

assert.equal(typed('abc', '/x'), null);
assert.equal(typed('~', '/x'), null);
assert.deepEqual(typed('~/De', '/x'), { head: '~/', dir: '~/' });
assert.deepEqual(typed('/a/b/c', '/x'), { head: '/a/b/', dir: '/a/b/' });
assert.deepEqual(typed('b/c', '/x'), { head: 'b/', dir: '/x/b/' });

// lên một cấp, xuống một cấp, tên
for (const [p, up] of [['/', '/'], ['/a', '/'], ['/a/b', '/a'], ['/a/b/', '/a'], ['/a/x\\y', '/a']]) assert.equal(parent(p), up, p);
assert.deepEqual([join('/', 'a'), join('/a', 'b')], ['/a', '/a/b']);
assert.deepEqual(['/a/b', '/a/x\\y', '/'].map(baseName), ['b', 'x\\y', '/'], 'dấu \\ trong tên trên macOS là chữ thường');

// Windows: nhận ra từ hình dạng đường dẫn; `/` là "trên mọi ổ đĩa"
const H = 'C:\\Users\\a';
assert.deepEqual(c('C:\\Users\\a\\x\\y', H), ['Máy này=/', 'a=C:\\Users\\a', 'x=C:\\Users\\a\\x', 'y=C:\\Users\\a\\x\\y']);
assert.deepEqual(c('C:\\Users\\ab', H), ['Máy này=/', 'C:=C:\\', 'Users=C:\\Users', 'ab=C:\\Users\\ab']);
assert.deepEqual(c('D:\\', H), ['Máy này=/', 'D:=D:\\']);
assert.deepEqual(c('/', H), ['Máy này=/']);
assert.deepEqual(c('\\\\srv\\share\\a', H), ['Máy này=/', '\\\\srv\\share=\\\\srv\\share', 'a=\\\\srv\\share\\a']);
for (const [p, up] of [['C:\\', '/'], ['C:\\a', 'C:\\'], ['C:\\a\\b', 'C:\\a'], ['C:\\a\\b\\', 'C:\\a'], ['\\\\srv\\share\\a', '\\\\srv\\share'], ['\\\\srv\\share', '/'], ['\\\\srv\\share\\', '/']]) assert.equal(parent(p), up, p);
assert.deepEqual([join('/', 'D:'), join('D:\\', 'a'), join('D:\\a', 'b'), join('\\\\srv\\share', 'a')], ['D:\\', 'D:\\a', 'D:\\a\\b', '\\\\srv\\share\\a']);
assert.deepEqual(['C:\\a\\b', 'C:/a/b', 'C:\\', '\\\\srv\\share\\a'].map(baseName), ['b', 'b', 'C:', 'a']);
assert.deepEqual(typed('D:\\x\\y', H), { head: 'D:\\x\\', dir: 'D:\\x\\' });
assert.deepEqual(typed('D:/x', H), { head: 'D:/', dir: 'D:/' });
assert.deepEqual(typed('D:\\x', '/'), { head: 'D:\\', dir: 'D:\\' }, 'đang ở danh sách ổ đĩa');
assert.deepEqual(typed('b\\c', H), { head: 'b\\', dir: H + '\\b\\' });
assert.deepEqual(typed('~\\De', H), { head: '~\\', dir: '~\\' });
assert.deepEqual(typed('\\\\srv\\share\\a', H), { head: '\\\\srv\\share\\', dir: '\\\\srv\\share\\' });
for (const v of ['\\', '\\\\', '\\\\srv', '\\\\srv\\', '\\\\srv\\share']) assert.equal(typed(v, H), null, 'đang gõ dở ổ mạng: ' + v);
assert.equal(typed('x\\y', '/a'), null, 'macOS: dấu \\ là chữ thường trong tên');
console.log('folders-test: ok');
