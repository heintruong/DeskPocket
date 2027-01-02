#!/usr/bin/env node
// Checks the browser <-> daemon contract (src/wire.js): node scripts/wire-test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { VERSION, FROM_UI, FROM_DAEMON, CARD_FIELDS, COMPACT, SKIP_CODES, check, cleanPatch, uuid } from '../src/wire.js';

assert.equal(check(FROM_UI, { t: 'prompt', req: 1, acct: 'claude', card: 'a', text: 'hi', cfg: {}, msg: 'm', atts: [] }), null);
assert.match(check(FROM_UI, { t: 'prompt', req: 1, acct: 'claude', card: 'a', text: 'hi', cfg: {}, msg: 'm' }), /atts/);
assert.match(check(FROM_UI, { t: 'retry', req: 1, acct: 'claude', card: 'a', cfg: {} }), /atts/);
assert.match(check(FROM_UI, { t: 'prompt', req: 1, card: 'a', text: 'hi', cfg: {}, msg: 'm' }), /acct/);
assert.match(check(FROM_UI, { t: 'prompt', req: 1, acct: 'claude', text: 'hi' }), /card/);
assert.equal(VERSION, 32);
{ // `notify`: đúng ba loại, đúng kiểu; lời từ 1 đến 40 ký tự
  const kinds = { need: true, error: true, done: false }, say = { need: 'a', error: 'b', done: 'x'.repeat(40) }, m = { t: 'notify', req: 1, on: true, kinds, say }, odd = s => JSON.parse(s);
  assert.equal(check(FROM_UI, m), null); assert.equal(check(FROM_UI, { ...m, on: false }), null);
  for (const bad of [{ on: 1 }, { on: null }, { on: 'true' }, { kinds: undefined }, { kinds: null }, { kinds: [true, true, true] }, { kinds: { need: true, error: true } }, { kinds: { ...kinds, done: 1 } }, { kinds: { ...kinds, lạ: true } }, { say: undefined }, { say: 'x' }, { say: { ...say, done: '' } },
    { say: { ...say, done: '  ' } }, { say: { ...say, done: 'x'.repeat(41) } }, { say: { ...say, done: 'x'.repeat(1000) } }, { say: { ...say, done: 5 } }, { kinds: odd('{"__proto__":{"need":true,"error":true,"done":true}}') }, { kinds: odd('{"need":true,"error":true,"done":true,"__proto__":{}}') },
    { say: odd('{"__proto__":{"need":"a","error":"b","done":"c"}}') }, { say: Object.create(say) }]) assert.ok(check(FROM_UI, { ...m, ...bad }), JSON.stringify(bad));
}
for (const c of SKIP_CODES) assert.ok(readFileSync(new URL('../src/card-view.js', import.meta.url), 'utf8').includes(`\n '${c}':'`), `${c}: card phải có lời, không thì nó im lặng`);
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
assert.equal(check(FROM_DAEMON, { t: 'welcome', version: 10, accounts: [] }), null, 'daemon bản cũ: tin vẫn tới chỗ so `version`');
assert.match(check(FROM_DAEMON, { t: 'accounts' }), /list/);
assert.equal(check(FROM_UI, { t: 'view', req: 1, acct: 'claude', view: {} }), null);
assert.match(check(FROM_UI, { t: 'view', req: 1, acct: 'claude' }), /view/);
assert.equal(check(FROM_UI, { t: 'reopen', req: 1, acct: 'claude', item: 'd1' }), null);
assert.equal(check(FROM_UI, { t: 'forget', req: 1, acct: 'claude', item: null }), null, 'null là dọn hết, khác với thiếu');
assert.equal(check(FROM_UI, { t: 'peek', req: 1, acct: 'claude', item: 'd1' }), null);
for (const t of ['peek', 'reopen', 'forget']) { assert.match(check(FROM_UI, { t, req: 1, acct: 'claude' }), /item/); assert.match(check(FROM_UI, { t, req: 1, item: 'd1' }), /acct/); }
assert.equal(check(FROM_UI, { t: 'reveal', req: 1, acct: 'claude', card: 'd1', path: 'a.zip' }), null);
for (const f of ['acct', 'card', 'path']) assert.match(check(FROM_UI, { t: 'reveal', req: 1, acct: 'claude', card: 'd1', path: 'a.zip', [f]: undefined }), new RegExp(f));
assert.equal(check(FROM_DAEMON, { t: 'closed', acct: 'claude', list: [] }), null);
assert.match(check(FROM_DAEMON, { t: 'closed', acct: 'claude' }), /list/);
assert.equal(check(FROM_UI, { t: 'answer', req: 1, acct: 'claude', ask: 'a1', value: true }), null, '`note` là tùy chọn');
assert.equal(check(FROM_DAEMON, { t: 'desk', acct: 'claude', view: {}, note: null }), null);
assert.match(check(FROM_DAEMON, { t: 'desk', acct: 'claude', view: {} }), /note/);
assert.equal(check(FROM_DAEMON, { t: 'restore', acct: 'claude', id: 'd1', parent: null, data: {} }), null);
assert.match(check(FROM_DAEMON, { t: 'restore', acct: 'claude', id: 'd1', data: {} }), /parent/);
for (const m of [{ t: 'root', id: 'd1', data: {} }, { t: 'ask', ask: 'a1', card: 'd1', kind: 'perm', data: {} }]) assert.match(check(FROM_DAEMON, m), /acct/);
assert.equal(check(FROM_DAEMON, { t: 'turn', card: 'a', id: 't', text: 'x', atts: [] }), null);
// Kết nối: `addr`, `https` của `remote-set` là tùy chọn, daemon tự xét
for (const m of [{ t: 'remote-nets' }, { t: 'remote-pair' }, { t: 'remote-set', on: false }, { t: 'remote-drop', device: 'x' }]) assert.equal(check(FROM_UI, { req: 1, ...m }), null);
assert.match(check(FROM_UI, { t: 'remote-set', req: 1 }), /on/); assert.match(check(FROM_UI, { t: 'remote-drop', req: 1 }), /device/);
{ const m = { t: 'remote', on: false, addr: null, https: null, port: 5181, state: 'off', devices: [], side: 'local' }; assert.equal(check(FROM_DAEMON, m), null); assert.match(check(FROM_DAEMON, { ...m, side: undefined }), /side/); }
// trang mở qua http ở địa chỉ khác localhost không có `crypto.randomUUID`: `uuid` không được cần nó, và không chỗ nào trong src/ gọi nó
{ const was = crypto.randomUUID; Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true, writable: true });
  const ids = Array.from({ length: 500 }, uuid); crypto.randomUUID = was;
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); assert.equal(new Set(ids).size, 500); }
{ const src = new URL('../src/', import.meta.url); for (const f of readdirSync(src, { recursive: true })) if (f.endsWith('.js')) assert.doesNotMatch(readFileSync(new URL(f.replaceAll('\\', '/'), src), 'utf8'), /randomUUID\(/, `src/${f}: dùng uuid() của src/wire.js`); }
assert.match(check(FROM_DAEMON, { t: 'turn', card: 'a', id: 't', text: 'x' }), /atts/);
// việc một trang vừa làm, cho các trang khác: đủ trường thì nhận, thiếu trường cuối thì không
for (const m of [{ t: 'root', acct: 'claude', id: 'd1', data: {}, cfg: {} }, { t: 'child', id: 'd2', parent: 'd1', data: {}, cfg: {} }, { t: 'cfg', card: 'a', cfg: {} }, { t: 'queued', card: 'a', id: 't', text: 'x', atts: [] }, { t: 'answered', card: 'a', ask: 'a1', value: false, note: '' }, { t: 'gone', cards: ['d1'] }, { t: 'thumb', card: 'a', shot: 's', data: 'data:' }, { t: 'auto', cmd: true, mcp: false }, { t: 'view', acct: 'claude' }]) {
  assert.equal(check(FROM_DAEMON, m), null); const { [Object.keys(m).at(-1)]: _, ...less } = m; assert.match(check(FROM_DAEMON, less), /thiếu/);
}
assert.equal(check(FROM_DAEMON, { t: 'unsent', card: 'a' }), null);
assert.equal(check(FROM_DAEMON, { t: 'compact', card: 'a', state: 'done', auto: false }), null);
assert.match(check(FROM_DAEMON, { t: 'compact', card: 'a', auto: false }), /state/);
assert.equal(check(FROM_DAEMON, { t: 'watch', card: 'a', code: 'watch-cut', tool: null, min: 15 }), null);
assert.match(check(FROM_DAEMON, { t: 'watch', card: 'a', min: 15 }), /code/);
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
assert.match(check(FROM_DAEMON, { t: 'bye', reason: 'tab khác' }), /lạ/);
assert.equal(check(FROM_DAEMON, { t: 'ok', req: 3 }), null);
assert.match(check(FROM_DAEMON, { t: 'err', req: 3 }), /message/);

assert.deepEqual(cleanPatch({ status: 'done', el: 1, id: 'x', inner: 2, __proto__: {} }), { status: 'done' });
assert.deepEqual(cleanPatch(JSON.parse('{"__proto__":{"a":1},"title":"t"}')), { title: 't' });
assert.deepEqual(cleanPatch(null), {});
for (const f of ['body', 'ref', 'changes']) assert.ok(CARD_FIELDS.includes(f), f);
console.log('wire-test: ok');
