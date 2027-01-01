// Lời của bản mới và của việc tải Claude Code (src/release.js): node scripts/release-test.mjs
import assert from 'node:assert/strict';
import { GET_CODES } from '../src/wire.js';
import { BOX, WHY, boxOffer, missing, offer } from '../src/release.js';
import { addMenuHtml, notice, settingsHtml } from '../src/desks.js';

assert.deepEqual(Object.keys(WHY).sort(), [...GET_CODES].sort(), 'mỗi mã một lời');
const on = { version: '0.6.0', move: false }, acts = r => { const o = offer(r); return [o.no?.[0] ?? null, o.yes?.[0] ?? null]; };
for (const r of [null, undefined, { state: 'none' }, { state: 'lạ' }]) assert.equal(offer(r), null);
assert.deepEqual(acts({ ...on, state: 'new' }), ['later', 'get']); assert.match(offer({ ...on, state: 'new' }).text, /0\.6\.0/); assert.match(offer({ ...on, move: true, state: 'new' }).text, /cửa sổ đen/);
assert.deepEqual(acts({ ...on, state: 'loading' }), [null, null]); assert.match(offer({ ...on, state: 'loading', got: 1, total: 3 }).text, / 33%$/); assert.doesNotMatch(offer({ ...on, state: 'loading', got: 0, total: 0 }).text, /%|NaN/);
assert.deepEqual(acts({ ...on, state: 'ready' }), ['now', 'wait'], 'còn việc đang chạy thì hỏi, nút chính không dừng việc'); assert.deepEqual(acts({ ...on, state: 'waiting' }), ['now', null]);
for (const code of GET_CODES) assert.ok(offer({ ...on, state: 'failed', code }).text.includes(WHY[code])); assert.doesNotMatch(offer({ ...on, state: 'failed', code: 'lạ' }).text, /undefined/);
assert.deepEqual(acts({ ...on, state: 'back' }), ['later', 'get']);

for (const app of [null, undefined, {}, { sandbox: null }, { sandbox: 'lạ' }, { sandbox: 'toString' }]) assert.equal(boxOffer(app), null); for (const k of Object.keys(BOX)) assert.deepEqual([boxOffer({ sandbox: k }).text, boxOffer({ sandbox: k }).no[0], boxOffer({ sandbox: k }).yes[0]], [BOX[k], 'box-hide', 'box-guide']);

const me = { id: 'claude', name: 'Tôi', color: 'peri', agent: false, auth: null }, said = agent => notice({ connected: true, agent }, me);
assert.deepEqual([said({ state: 'loading', got: 5, total: 10 }).color, said({ state: 'loading', got: 5, total: 10 }).action], ['butter', null]); assert.match(said({ state: 'loading', got: 5, total: 10 }).text, /Claude Code… 50%/);
assert.equal(said({ state: 'failed', code: 'get-net' }).action, 'agent-get'); assert.match(said({ state: 'failed', code: 'get-net' }).text, /Mạng/); assert.equal(said(null).action, 'agent', 'bản clone thiếu thư viện: như cũ');
assert.equal(notice({ connected: true, agent: { state: 'failed', code: 'get-net' } }, { ...me, agent: true, auth: true }).color, 'mint', 'có Claude Code rồi thì thôi');
const page = getting => settingsHtml(me, [me], {}, { model: [], mode: [], effort: [] }, { getting });
assert.match(page({ state: 'failed', code: 'get-full' }), /data-do="fetch"/); assert.doesNotMatch(page({ state: 'loading' }), /node_modules|data-do="check"/); assert.match(page(), /node_modules/);
assert.match(addMenuHtml([], false, { state: 'loading' }), /Đang tải/); assert.match(addMenuHtml([], false), /node_modules/); assert.ok(missing({ state: 'loading' }).loading);
console.log('✓ release');
