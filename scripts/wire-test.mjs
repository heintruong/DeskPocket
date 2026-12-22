#!/usr/bin/env node
// Checks the browser <-> daemon contract (src/wire.js): node scripts/wire-test.mjs
import assert from 'node:assert/strict';
import { VERSION, FROM_UI, FROM_DAEMON, CARD_FIELDS, check, cleanPatch } from '../src/wire.js';

assert.equal(check(FROM_UI, { t: 'prompt', req: 1, card: 'a', text: 'hi', cfg: {}, msg: 'm' }), null);
assert.match(check(FROM_UI, { t: 'prompt', req: 1, text: 'hi' }), /card/);
assert.equal(VERSION, 2);
assert.match(check(FROM_UI, { t: 'ask', req: 1, text: 'hi', cfg: {} }), /msg/);
assert.equal(check(FROM_UI, { t: 'split', req: 1, card: 'a', turn: 't', items: [] }), null);
assert.match(check(FROM_UI, { t: 'split', req: 1, card: 'a', turn: 't' }), /items/);
assert.equal(check(FROM_DAEMON, { t: 'turn', card: 'a', id: 't', text: 'x' }), null);
assert.equal(check(FROM_DAEMON, { t: 'unsent', card: 'a' }), null);
assert.match(check(FROM_DAEMON, { t: 'list', card: 'a', id: 'l', title: 'x' }), /items/);
assert.match(check(FROM_DAEMON, { t: 'attach', card: 'a', id: 'l', kind: 'md', title: 'x', path: null }), /content/);
assert.notEqual(check(FROM_UI, { t: 'rm', req: 1 }), null);
assert.notEqual(check(FROM_UI, { t: '__proto__', req: 1 }), null);
assert.notEqual(check(FROM_UI, { t: 'constructor', req: 1 }), null);
assert.notEqual(check(FROM_UI, null), null);
assert.notEqual(check(FROM_UI, 'x'), null);
assert.notEqual(check(FROM_UI, { t: 'close', card: 'a' }), null); // thiếu req
assert.notEqual(check(FROM_UI, { t: 'close', card: 'a', req: 1.5 }), null);
assert.equal(check(FROM_DAEMON, { t: 'bye', reason: 'tab khác' }), null);
assert.equal(check(FROM_DAEMON, { t: 'ok', req: 3 }), null);
assert.match(check(FROM_DAEMON, { t: 'err', req: 3 }), /message/);

assert.deepEqual(cleanPatch({ status: 'done', el: 1, id: 'x', inner: 2, __proto__: {} }), { status: 'done' });
assert.deepEqual(cleanPatch(JSON.parse('{"__proto__":{"a":1},"title":"t"}')), { title: 't' });
assert.deepEqual(cleanPatch(null), {});
for (const f of ['body', 'ref', 'changes']) assert.ok(CARD_FIELDS.includes(f), f);
console.log('wire-test: ok');
