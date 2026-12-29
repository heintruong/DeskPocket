#!/usr/bin/env node
// Checks the browser <-> daemon contract (src/wire.js): node scripts/wire-test.mjs
import assert from 'node:assert/strict';
import { VERSION, FROM_UI, FROM_DAEMON, CARD_FIELDS, COMPACT, check, cleanPatch } from '../src/wire.js';

assert.equal(check(FROM_UI, { t: 'prompt', req: 1, acct: 'claude', card: 'a', text: 'hi', cfg: {}, msg: 'm', atts: [] }), null);
assert.match(check(FROM_UI, { t: 'prompt', req: 1, acct: 'claude', card: 'a', text: 'hi', cfg: {}, msg: 'm' }), /atts/);
assert.match(check(FROM_UI, { t: 'retry', req: 1, acct: 'claude', card: 'a', cfg: {} }), /atts/);
assert.match(check(FROM_UI, { t: 'prompt', req: 1, card: 'a', text: 'hi', cfg: {}, msg: 'm' }), /acct/);
assert.match(check(FROM_UI, { t: 'prompt', req: 1, acct: 'claude', text: 'hi' }), /card/);
assert.equal(VERSION, 22);
assert.equal(check(FROM_UI, { t: 'pick', req: 1, acct: 'claude', card: 'a', cfg: {} }), null);
for (const k of ['acct', 'card', 'cfg']) { const m = { t: 'pick', req: 1, acct: 'claude', card: 'a', cfg: {} }; delete m[k]; assert.match(check(FROM_UI, m), new RegExp(k)); }
assert.match(check(FROM_UI, { t: 'ask', req: 1, acct: 'claude', text: 'hi', cfg: {} }), /msg/);
assert.equal(check(FROM_UI, { t: 'split', req: 1, acct: 'claude', card: 'a', turn: 't', items: [] }), null);
assert.match(check(FROM_UI, { t: 'split', req: 1, acct: 'claude', card: 'a', turn: 't' }), /items/);
assert.equal(check(FROM_UI, { t: 'acct-add', req: 1, inst: 'claude-a' }), null);
assert.match(check(FROM_UI, { t: 'acct-add', req: 1 }), /inst/);
assert.equal(check(FROM_UI, { t: 'acct-list', req: 1 }), null);
assert.notEqual(check(FROM_UI, { t: 'acct-logout', req: 1, acct: 'claude' }), null, 'không còn đăng xuất');
assert.match(check(FROM_UI, { t: 'acct-login', req: 1, acct: 'a' }), /kind/);
assert.match(check(FROM_UI, { t: 'answer', req: 1, ask: 'a1', value: true }), /acct/);
assert.equal(check(FROM_DAEMON, { t: 'welcome', version: 10, accounts: [] }), null);
assert.match(check(FROM_DAEMON, { t: 'accounts' }), /list/);
assert.equal(check(FROM_UI, { t: 'view', req: 1, acct: 'claude', view: {} }), null);
assert.match(check(FROM_UI, { t: 'view', req: 1, acct: 'claude' }), /view/);
assert.equal(check(FROM_UI, { t: 'reopen', req: 1, acct: 'claude', item: 'd1' }), null);
assert.equal(check(FROM_UI, { t: 'forget', req: 1, acct: 'claude', item: null }), null, 'null là dọn hết, khác với thiếu');
for (const t of ['reopen', 'forget']) { assert.match(check(FROM_UI, { t, req: 1, acct: 'claude' }), /item/); assert.match(check(FROM_UI, { t, req: 1, item: 'd1' }), /acct/); }
assert.equal(check(FROM_UI, { t: 'reveal', req: 1, acct: 'claude', card: 'd1', path: 'a.zip' }), null);
for (const f of ['acct', 'card', 'path']) assert.match(check(FROM_UI, { t: 'reveal', req: 1, acct: 'claude', card: 'd1', path: 'a.zip', [f]: undefined }), new RegExp(f));
assert.equal(check(FROM_DAEMON, { t: 'closed', acct: 'claude', list: [] }), null);
assert.match(check(FROM_DAEMON, { t: 'closed', acct: 'claude' }), /list/);
assert.equal(check(FROM_UI, { t: 'answer', req: 1, acct: 'claude', ask: 'a1', value: true }), null, '`note` là tùy chọn');
assert.equal(check(FROM_DAEMON, { t: 'desk', acct: 'claude', view: {}, note: null }), null);
assert.match(check(FROM_DAEMON, { t: 'desk', acct: 'claude', view: {} }), /note/);
assert.equal(check(FROM_DAEMON, { t: 'restore', acct: 'claude', id: 'd1', parent: null, data: {} }), null);
assert.match(check(FROM_DAEMON, { t: 'restore', acct: 'claude', id: 'd1', data: {} }), /parent/);
assert.equal(check(FROM_DAEMON, { t: 'root', acct: 'claude', id: 'd1', msg: 'm', data: {} }), null);
assert.match(check(FROM_DAEMON, { t: 'root', acct: 'claude', id: 'd1', data: {} }), /msg/);
for (const m of [{ t: 'root', id: 'd1', msg: 'm', data: {} }, { t: 'ask', ask: 'a1', card: 'd1', kind: 'perm', data: {} }]) assert.match(check(FROM_DAEMON, m), /acct/);
assert.equal(check(FROM_DAEMON, { t: 'turn', card: 'a', id: 't', text: 'x' }), null);
assert.equal(check(FROM_DAEMON, { t: 'unsent', card: 'a' }), null);
assert.equal(check(FROM_DAEMON, { t: 'compact', card: 'a', state: 'done', auto: false }), null);
assert.match(check(FROM_DAEMON, { t: 'compact', card: 'a', auto: false }), /state/);
for (const [t, want] of [['/compact', true], ['/compact giữ mã', true], ['/compact\ngiữ mã', true], ['/compacted là gì', false], ['nói về /compact', false], [' /compact', false]]) assert.equal(COMPACT.test(t), want, t);
assert.match(check(FROM_DAEMON, { t: 'list', card: 'a', id: 'l', title: 'x' }), /items/);
assert.match(check(FROM_DAEMON, { t: 'mark', card: 'a', text: 'x' }), /lạ/); // bỏ từ bản 8
assert.match(check(FROM_DAEMON, { t: 'attach', card: 'a', id: 'l', kind: 'md', title: 'x', path: null }), /content/);
assert.notEqual(check(FROM_UI, { t: 'rm', req: 1 }), null);
assert.notEqual(check(FROM_UI, { t: '__proto__', req: 1 }), null);
assert.notEqual(check(FROM_UI, { t: 'constructor', req: 1 }), null);
assert.notEqual(check(FROM_UI, null), null);
assert.notEqual(check(FROM_UI, 'x'), null);
assert.match(check(FROM_UI, { t: 'close', acct: 'claude', card: 'a' }), /req/);
assert.match(check(FROM_UI, { t: 'close', acct: 'claude', card: 'a', req: 1.5 }), /req/);
assert.equal(check(FROM_DAEMON, { t: 'bye', reason: 'tab khác' }), null);
assert.equal(check(FROM_DAEMON, { t: 'ok', req: 3 }), null);
assert.match(check(FROM_DAEMON, { t: 'err', req: 3 }), /message/);

assert.deepEqual(cleanPatch({ status: 'done', el: 1, id: 'x', inner: 2, __proto__: {} }), { status: 'done' });
assert.deepEqual(cleanPatch(JSON.parse('{"__proto__":{"a":1},"title":"t"}')), { title: 't' });
assert.deepEqual(cleanPatch(null), {});
for (const f of ['body', 'ref', 'changes']) assert.ok(CARD_FIELDS.includes(f), f);
console.log('wire-test: ok');
