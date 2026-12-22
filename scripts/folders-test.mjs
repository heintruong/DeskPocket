#!/usr/bin/env node
// Checks the pure parts of the folder picker (src/folders.js): node scripts/folders-test.mjs
import assert from 'node:assert/strict';
globalThis.document = { createTreeWalker: () => ({}), createComment: () => ({}), createElement: () => ({}) }; // lit-html touches it on import
const { matches, crumbs, typed } = await import('../src/folders.js');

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
console.log('folders-test: ok');
