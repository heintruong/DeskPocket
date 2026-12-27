#!/usr/bin/env node
// Checks the Trình duyệt card (src/live.js) and the extension it talks to (extension/): node scripts/live-test.mjs
// Each row of the tables in docs/plans/2026-12-27-card-trinh-duyet.md is a case here. No browser: `chrome` is a stand-in.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { command } from '../extension/input.js';

globalThis.document = { documentElement: { style: { setProperty() {} }, dataset: {} } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { createLive, toolKey, spot, keyMsg, EXT } = await import('../src/live.js');
const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
const src = readFileSync(new URL('../src/live.js', import.meta.url), 'utf8'), bg = readFileSync(new URL('../extension/bg.js', import.meta.url), 'utf8');

/* ---- the two halves fit together ---- */
const id = [...crypto.createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32)].map(c => String.fromCharCode(97 + parseInt(c, 16))).join('');
assert.equal(EXT, id);
assert.equal(/VERSION = (\d+)/.exec(src)[1], /VERSION = (\d+)/.exec(bg)[1]);
assert.equal(/t: 'hello', v: (\d+)/.exec(readFileSync(new URL('../src/mock.js', import.meta.url), 'utf8'))[1], /VERSION = (\d+)/.exec(src)[1]); // the stand-in of ?mock speaks the same version
assert.deepEqual(manifest.permissions, ['debugger']); // one permission, and pages of this address only
assert.equal(manifest.host_permissions, undefined);
assert.deepEqual(manifest.externally_connectable.matches, ['http://localhost:5180/*', 'http://127.0.0.1:5180/*']);

/* ---- which log lines are a tool that may drive a browser ---- */
for (const [line, key] of [['› mcp__bsk__bsk_page', 'bsk'], ['› mcp__my_server__a__b', 'my_server'], ['› Bash npx playwright test', 'Bash'], ['› PowerShell bsk open x', 'PowerShell'], ['› Agent', 'Agent'],
  ['› mcp__desk__list', null], ['› Read a.js', null], ['› Bashful', null], ['✕ lỗi', null], ['Bash x', null]]) assert.equal(toolKey(line), key, line);

/* ---- the page's half ---- */
function desk({ on = true, level = 'small', there = true } = {}) {
  const cards = [], sent = [], ports = []; let t = 0;
  const d = { cards, sent, ports, level, on, tick: ms => t += ms, card(id) { const c = { id, type: 'work', status: 'working' }; cards.push(c); return c; },
    get port() { return ports.at(-1); }, hear: m => ports.at(-1).hear(m), shown: () => sent.filter(m => m.t === 'show' || m.t === 'drop').map(m => `${m.t} ${m.tab}${m.level ? ' ' + m.level : ''}`), frames: 0 };
  d.live = createLive({ on: () => d.on, cards: () => cards, now: () => t, level: () => d.level, changed() {}, frame() { d.frames++; },
    connect() { if (!there) return null; const p = { onMessage: { addListener: f => p.hear = f }, onDisconnect: { addListener: f => p.cut = f }, postMessage: m => sent.push(m), disconnect() { p.gone = true; } }; ports.push(p); return p; } });
  d.start = (tabs = [], v = 2) => { d.live.sync(); d.hear({ t: 'hello', v, tabs }); };
  return d;
}
{ // a tab that comes under control while the card runs a tool is that card's; pictures go to it; the turn ends → let go
  const d = desk(), c = d.card('a'); d.start();
  d.live.tool(c, '› mcp__bsk__open'); d.hear({ t: 'tab', tab: 7 });
  assert.deepEqual(d.shown(), ['show 7 small']);
  d.hear({ t: 'frame', tab: 7, data: 'x', w: 100, h: 50 }); assert.equal(c.live.data, 'x'); assert.equal(d.frames, 1);
  d.live.ack(c); assert.deepEqual(d.sent.at(-1), { t: 'ack', tab: 7 });
  d.live.input(c, { kind: 'text', text: 'a' }); assert.equal(d.sent.at(-1).t, 'ack'); // the small card takes no input
  d.level = 'full'; d.live.sync(); assert.equal(d.shown().at(-1), 'show 7 full');
  d.live.input(c, { kind: 'text', text: 'a' }); assert.deepEqual(d.sent.at(-1), { kind: 'text', text: 'a', t: 'input', tab: 7 });
  d.level = 'pause'; d.live.sync(); assert.equal(d.shown().at(-1), 'show 7 pause');
  const n = d.sent.length; d.live.sync(); assert.equal(d.sent.length, n); // nothing new, nothing said
  c.status = 'done'; d.live.sync(); assert.equal(d.port.gone, true); assert.equal(c.live.on, null); assert.equal(c.live.data, 'x'); // the last picture stays
  // the next turn, the same tool, the tab still under control: the same card, no new event needed
  c.status = 'working'; d.start([7]); assert.equal(c.live.on, null); d.live.tool(c, '› Bash npm test'); assert.equal(c.live.on, null); // another tool: not a test
  d.live.tool(c, '› mcp__bsk__click'); assert.equal(c.live.on.tab, 7);
}
{ // two cards at once: the one whose tool ran last · a new tab: the card moves on to it, and back when it closes
  const d = desk(), a = d.card('a'), b = d.card('b'); d.start();
  d.live.tool(a, '› mcp__x__go'); d.tick(10); d.live.tool(b, '› Bash pw'); d.hear({ t: 'tab', tab: 1 });
  assert.equal(a.live, undefined); assert.equal(b.live.on.tab, 1);
  d.tick(10); d.live.tool(a, '› mcp__x__go'); d.hear({ t: 'tab', tab: 2 }); assert.equal(a.live.on.tab, 2);
  d.hear({ t: 'tab', tab: 3 }); assert.equal(a.live.on.tab, 3); assert.deepEqual(d.shown().slice(-2), ['drop 2', 'show 3 small']);
  d.hear({ t: 'gone', tab: 3, why: 'closed' }); assert.equal(a.live.on.tab, 2);
  d.hear({ t: 'gone', tab: 2, why: 'closed' }); assert.equal(a.live.on, null);
  a.status = 'done'; d.live.sync(); assert.equal(b.live.on.tab, 1); assert.equal(d.port.gone, undefined); // the other one goes on
  b.status = 'wait'; d.live.sync(); assert.equal(b.live.on.tab, 1); // it asks you something: still its turn
}
{ // nobody runs a tool, or it was over a while ago: some other tab (your own DevTools), not ours
  const d = desk(), c = d.card('a'); d.start([5]);
  d.hear({ t: 'tab', tab: 1 }); d.live.tool(c, '› Read a.js'); d.hear({ t: 'tab', tab: 2 });
  d.live.tool(c, '› mcp__x__go'); d.live.text(c); d.tick(1600); d.hear({ t: 'tab', tab: 3 });
  assert.equal(c.live, undefined); assert.deepEqual(d.sent, []);
  d.live.tool(c, '› mcp__x__go'); d.live.text(c); d.tick(400); d.hear({ t: 'tab', tab: 4 }); assert.equal(c.live.on.tab, 4); // just over: found late
}
{ // a tool that stays attached between turns: its tab was controlled before the card ran anything. It goes to another address while a card runs a tool → that card's
  const d = desk(), a = d.card('a'), b = d.card('b'); d.start([5, 6]);
  d.hear({ t: 'moved', tab: 5 }); assert.equal(a.live, undefined); // nobody runs a tool: your own DevTools
  d.live.tool(a, '› Read a.js'); d.hear({ t: 'moved', tab: 5 }); assert.equal(a.live, undefined);
  d.live.tool(a, '› Bash bsk open x'); d.hear({ t: 'moved', tab: 5 }); assert.equal(a.live.on.tab, 5);
  d.hear({ t: 'moved', tab: 9 }); assert.equal(a.live.on.tab, 5); // a tab nobody told us of
  d.tick(10); d.live.tool(b, '› Bash pw'); d.hear({ t: 'moved', tab: 5 }); assert.equal(a.live.on.tab, 5); assert.equal(b.live, undefined); // on show on a card: stays there
  d.hear({ t: 'moved', tab: 6 }); assert.equal(b.live.on.tab, 6);
}
{ // you pressed Cancel on the browser's bar: no more in this turn, again in the next
  const d = desk(), c = d.card('a'); d.start(); d.live.tool(c, '› mcp__x__go'); d.hear({ t: 'tab', tab: 1 });
  d.hear({ t: 'gone', tab: 1, why: 'cancel' }); d.live.tool(c, '› mcp__x__go'); d.hear({ t: 'tab', tab: 2 }); assert.equal(c.live.on ?? null, null);
  c.status = 'done'; d.live.sync(); c.status = 'working'; d.start([2]); d.live.tool(c, '› mcp__x__go'); assert.equal(c.live.on.tab, 2);
}
{ // switched off · no extension · another version · gone half way: the turn is none the wiser
  const off = desk({ on: false }); off.card('a'); off.live.sync(); assert.equal(off.ports.length, 0);
  const none = desk({ there: false }), c = none.card('a'); none.live.sync(); none.live.sync(); none.live.tool(c, '› mcp__x__go'); assert.equal(none.live.state, 'none');
  const old = desk(); old.card('a'); old.start([], 1); assert.equal(old.live.state, 'old'); old.live.sync(); assert.equal(old.ports.length, 1);
  const d = desk(), k = d.card('a'); d.start(); d.live.tool(k, '› mcp__x__go'); d.hear({ t: 'tab', tab: 1 }); d.port.cut(); assert.equal(k.live.on, null); d.live.sync(); assert.equal(d.ports.length, 1);
  d.on = false; d.live.sync(); assert.equal(d.live.state, 'idle');
}

/* ---- mouse and keys ---- */
const r = { left: 100, top: 50, width: 400, height: 200 }, box = { w: 1200, h: 600 };
assert.deepEqual(spot({ clientX: 300, clientY: 150 }, r, box), { x: 600, y: 300 });
assert.deepEqual(spot({ clientX: 0, clientY: 999 }, r, box), { x: 0, y: 600 }); // dragged out of the picture: its edge
const k = (key, more) => ({ key, code: 'K', keyCode: 65, ...more });
assert.equal(keyMsg(k('Escape'), 'keyDown'), null); assert.equal(keyMsg(k('a', { isComposing: true }), 'keyDown'), null); assert.equal(keyMsg(k('Process', { keyCode: 229 }), 'keyDown'), null);
assert.equal(keyMsg(k('r', { metaKey: true }), 'keyDown', true), null); assert.equal(keyMsg(k('v', { ctrlKey: true }), 'keyDown', false), null); // reload stays yours, paste comes as text
assert.equal(keyMsg(k('a', { metaKey: true }), 'keyDown', true).edit, 'selectAll'); assert.equal(keyMsg(k('a', { ctrlKey: true }), 'keyDown', false).edit, undefined);
assert.equal(keyMsg(k('@', { ctrlKey: true, altKey: true }), 'keyDown', false).type, 'rawKeyDown'); // AltGr writes
assert.equal(keyMsg(k('Enter'), 'keyDown').text, '\r');
assert.ok(command(keyMsg(k('Enter'), 'keyDown'), box)); assert.ok(command(keyMsg(k('a'), 'keyUp'), box));

/* ---- what the extension lets through ---- */
const M = { kind: 'mouse', type: 'mousePressed', x: 10, y: 10, button: 'left', buttons: 1, clicks: 1 };
assert.equal(command(M, box)[0], 'Input.dispatchMouseEvent'); assert.deepEqual(command({ kind: 'text', text: 'ế' }, box), ['Input.insertText', { text: 'ế' }]);
for (const bad of [null, {}, { ...M, x: 1201 }, { ...M, y: -1 }, { ...M, x: NaN }, { ...M, x: '10' }, { ...M, type: 'mouseX' }, { ...M, button: 'right' }, { ...M, clicks: 9 }, { ...M, mods: 99 }, { ...M, type: 'mouseWheel', dy: Infinity },
  { kind: 'key', type: 'char', key: 'a', code: 'KeyA', vk: 65 }, { kind: 'key', type: 'keyDown', key: 'a', code: 'KeyA', vk: 65, edit: 'paste' }, { kind: 'key', type: 'keyDown', key: 'x'.repeat(33), code: 'KeyA', vk: 65 },
  { kind: 'text', text: '' }, { kind: 'text', text: 'x'.repeat(10001) }, { kind: 'text', text: {} }, { kind: 'Runtime.evaluate', expression: '1' }]) assert.equal(command(bad, box), null, JSON.stringify(bad));
assert.equal(command(M, null), null); // no picture yet: no size to check against

/* ---- the extension itself, with a stand-in for `chrome` ---- */
const bus = () => { const l = new Set(); return { addListener: f => l.add(f), removeListener: f => l.delete(f), fire: (...a) => [...l].forEach(f => f(...a)), size: () => l.size }; };
let targets = [], calls = []; const evs = { onEvent: bus(), onDetach: bus() }, join = bus(), wait = ms => new Promise(r => setTimeout(r, ms));
globalThis.chrome = { runtime: { onConnectExternal: join }, debugger: { ...evs, getTargets: async () => targets.map(t => ({ type: 'page', title: 'T' + t.tabId, url: 'u', ...t })),
  attach: async ({ tabId }) => { if (tabId === 13) throw new Error('no'); calls.push('attach ' + tabId); }, detach: async ({ tabId }) => { calls.push('detach ' + tabId); }, sendCommand: async ({ tabId }, m, p) => { calls.push(`${m} ${tabId}${p.maxWidth ? ' ' + p.maxWidth : ''}${p.everyNthFrame ? ' nth' : ''}`); } } };
await import('../extension/bg.js');
const visit = (sender = {}) => { const got = [], p = { sender: { origin: 'http://localhost:5180', frameId: 0, tab: { id: 99 }, ...sender }, onMessage: bus(), onDisconnect: bus(), postMessage: m => got.push(m), disconnect() { p.cut = true; }, got, say: m => p.onMessage.fire(m) }; join.fire(p); return p; };
for (const s of [{ origin: 'http://localhost:3000' }, { origin: 'https://localhost:5180' }, { origin: 'null' }, { origin: undefined }, { frameId: 4 }]) assert.equal(visit(s).cut, true, JSON.stringify(s));
targets = [{ tabId: 1, attached: true }, { tabId: 2, attached: false }, { tabId: 13, attached: true }, { tabId: 99, attached: true }];
const p = visit(); await wait(20);
assert.deepEqual(p.got, [{ t: 'hello', v: 2, tabs: [1, 13] }]); // never the DeskPocket tab
for (const tab of [2, 99, 'x']) p.say({ t: 'show', tab, level: 'full' }); p.say({ t: 'show', tab: 1, level: 'huge' }); p.say({ t: 'constructor', tab: 1 }); await wait(20);
assert.deepEqual(calls, []); // nobody controls these: hands off
p.say({ t: 'show', tab: 1, level: 'small' }); p.say({ t: 'show', tab: 1, level: 'full' }); await wait(20);
assert.deepEqual(calls, ['attach 1', 'Emulation.setFocusEmulationEnabled 1', 'Page.startScreencast 1 480', 'Page.stopScreencast 1', 'Page.startScreencast 1 1280']);
calls = []; p.say({ t: 'input', tab: 1, ...M }); assert.deepEqual(calls, []); // no picture yet
evs.onEvent.fire({ tabId: 1 }, 'Page.screencastFrame', { data: 'd', sessionId: 5, metadata: { deviceWidth: 1200, deviceHeight: 600 } });
assert.deepEqual(p.got.at(-1), { t: 'frame', tab: 1, data: 'd', w: 1200, h: 600 });
p.say({ t: 'input', tab: 1, ...M }); p.say({ t: 'input', tab: 1, ...M, x: 5000 }); p.say({ t: 'ack', tab: 1 }); p.say({ t: 'ack', tab: 1 });
assert.deepEqual(calls, ['Input.dispatchMouseEvent 1', 'Page.screencastFrameAck 1']);
p.say({ t: 'show', tab: 13, level: 'full' }); await wait(20); assert.deepEqual(p.got.at(-1), { t: 'gone', tab: 13, why: 'error' });
targets[0].url = 'u2'; targets[2].url = 'u2'; await wait(450); assert.deepEqual(p.got.filter(m => m.t === 'moved'), [{ t: 'moved', tab: 13 }]); // the one on show says `name`, not `moved`
targets[1].attached = true; await wait(450); assert.ok(p.got.some(m => m.t === 'tab' && m.tab === 2)); assert.ok(p.got.some(m => m.t === 'name' && m.title === 'T1'));
targets.splice(1, 1); await wait(450); assert.ok(p.got.some(m => m.t === 'gone' && m.tab === 2 && m.why === 'closed'));
evs.onDetach.fire({ tabId: 1 }, 'canceled_by_user'); assert.deepEqual(p.got.at(-1), { t: 'gone', tab: 1, why: 'cancel' });
// the small card: every picture is taken at once, the newest goes on after a while, also when the page then stands still (27/12: `everyNthFrame` left the card empty)
const pic = data => evs.onEvent.fire({ tabId: 1 }, 'Page.screencastFrame', { data, sessionId: 6, metadata: { deviceWidth: 1200, deviceHeight: 600 } }), pics = () => p.got.filter(m => m.t === 'frame').map(m => m.data);
p.got.length = 0; p.say({ t: 'show', tab: 1, level: 'small' }); await wait(20); assert.equal(calls.at(-1), 'Page.startScreencast 1 480'); calls = [];
pic('a'); pic('b'); pic('c'); assert.deepEqual(calls, Array(3).fill('Page.screencastFrameAck 1')); assert.deepEqual(pics(), []);
await wait(250); assert.deepEqual(pics(), ['c']); pic('d'); await wait(250); assert.deepEqual(pics(), ['c', 'd']);
pic('e'); p.say({ t: 'show', tab: 1, level: 'full' }); await wait(20); pic('F'); await wait(250); assert.deepEqual(pics(), ['c', 'd', 'F']); // expanded meanwhile: an old small picture does not cover the sharp one
p.say({ t: 'show', tab: 1, level: 'small' }); await wait(20); pic('g'); calls = []; p.onDisconnect.fire(); await wait(250); assert.deepEqual(pics(), ['c', 'd', 'F']);
assert.deepEqual(calls, ['detach 1']); assert.equal(evs.onEvent.size() + evs.onDetach.size(), 0); // the page left: off every tab, nothing left behind
console.log('live: ok');
