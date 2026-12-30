#!/usr/bin/env node
// Checks the settings (src/look.js), with two tabs of one browser open at the same time: node scripts/look-test.mjs
import assert from 'node:assert/strict';

/* one storage, and an event for every tab but the one that wrote, only when the value changed: as in a browser */
let stored = null, writes = 0, writer = null, loading = null;
const tabs = new Map(), root = { style: { setProperty() {} }, dataset: {} };
globalThis.document = { documentElement: root };
globalThis.addEventListener = (t, f) => { if (t === 'storage') tabs.set(loading, f); };
const tell = (from, newValue, key = 'deskpocket.settings') => { for (const [n, f] of tabs) if (n !== from) { const was = writer; writer = n; f({ key, newValue }); writer = was; } };
globalThis.localStorage = { getItem: () => stored, setItem(k, v) { writes++; if (v === stored) return; stored = v; tell(writer, v, k); } };
const open = async name => {
  loading = name; const m = await import(`../src/look.js?tab=${name}`), seen = [];
  for (const id of ['clean', 'khac']) m.defineTheme({ id, name: id, tokens: { light: {}, dark: {} }, defaults: { fx: 'pop', sound: 'soft', pack: 'office' } });
  m.onChange((_, patch, remote) => seen.push([Object.keys(patch).sort().join(), remote]));
  return { ...m, seen, set(p) { writer = name; m.set(p); writer = null; } };
};
const A = await open('a'), B = await open('b');
const same = (what, ...keys) => { for (const k of keys) assert.deepEqual(B.settings[k], A.settings[k], `${what}: ${k}`); };

// đổi ở tab này thì tab kia có ngay, và không ghi lại (nếu không hai tab trả lời nhau mãi)
A.set({ theme: 'khac' });
assert.equal(B.settings.theme, 'khac'); assert.equal(root.dataset.theme, 'khac');
assert.equal(writes, 1); assert.deepEqual([A.seen, B.seen], [[['theme', false]], [['theme', true]]]);
// tab kia ghi thứ khác: thay đổi của tab này còn nguyên
B.set({ volume: .2 }); A.set({ mode: 'dark' }); B.set({ showChars: false });
assert.deepEqual([A.settings.theme, A.settings.volume, A.settings.mode, A.settings.showChars], ['khac', .2, 'dark', false]);
same('mọi cài đặt', ...Object.keys(A.DEFAULTS)); assert.equal(writes, 4);
// tắt tự cho phép ở một tab: tab kia không bật lại khi ghi
A.set({ auto: { cmd: true, mcp: false } }); B.set({ auto: { ...B.settings.auto, cmd: false } }); A.set({ volume: 1 });
assert.equal(A.settings.auto.cmd, false); assert.equal(JSON.parse(stored).auto.cmd, false);
// thông báo: đổi và trả lời lời mời ở tab này thì tab kia biết
A.set({ notifyTip: false }); A.set({ notify: { ...A.settings.notify, on: true } }); same('thông báo', 'notify', 'notifyTip');

// bàn đang xem là của riêng từng tab; model, chế độ… thì theo bàn
const show = (T, id) => T.set({ desks: { ...T.settings.desks, [T.settings.desk]: T.settings.claude }, desk: id, claude: { ...T.DEFAULTS.claude, ...T.settings.desks[id] } }); // như showDesk của src/app.js
B.set({ claude: { ...B.settings.claude, mode: 'plan' } }); same('cùng bàn', 'claude');
show(B, 'claude-2'); assert.deepEqual([A.settings.desk, A.settings.claude.mode, B.settings.claude.mode], ['claude', 'plan', 'ask']);
B.set({ claude: { ...B.settings.claude, mode: 'edits', folder: '/x' } });
assert.deepEqual([A.settings.claude.mode, A.settings.claude.folder, A.settings.desks['claude-2'].mode], ['plan', undefined, 'edits'], 'bàn khác không đổi mặc định của bàn này');
A.set({ claude: { ...A.settings.claude, mode: 'ask' } });
assert.deepEqual([B.settings.desk, B.settings.claude.mode, B.settings.desks.claude.mode], ['claude-2', 'edits', 'ask']);
show(B, 'claude'); assert.equal(B.settings.claude.mode, 'ask', 'về bàn cũ thì có cái tab kia vừa chọn');
show(A, 'claude-2'); assert.deepEqual([A.settings.claude.mode, A.settings.claude.folder], ['edits', '/x']);

// thứ lạ trong kho: bỏ qua, không về mặc định
const was = JSON.stringify(A.settings), n = writes;
for (const [v, k] of [[null], ['{hỏng'], ['null'], ['7'], ['{"theme":"clean"}', 'thứ khác']]) tell(null, v, k);
assert.equal(JSON.stringify(A.settings), was); assert.equal(writes, n);
// bản cũ ghi (thiếu mục, hình dạng cũ): đủ mục, đúng hình dạng
assert.deepEqual(A.theirs({ desk: 'main', radio: 'study-jazz', pack: 'đã gỡ', characters: [], volume: .3 }, 'claude'),
  { ...A.DEFAULTS, volume: .3, widgets: { radio: { channel: 'study-jazz' } } });
stored = 'null'; assert.deepEqual((await open('c')).settings, A.whole({}));

console.log('OK: cài đặt, hai tab');
