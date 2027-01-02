// Tự chạy khi đăng nhập máy (daemon/autostart.js) với registry giả. Bảng ca: docs/plans/2027-01-01-zip-kem-node-pwa.md phần H.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutostart, windowsCommand } from '../autostart.js';

const SYS = 'C:\\Windows', BASE = 'C:\\Users\\Ha\\AppData\\Local\\DeskPocket';
/** reg.exe giả: `keys` là {khóa: giá trị của mục DeskPocket}. */
function machine(o = {}) {
  const keys = {}, calls = [];
  const run = async (args) => {
    calls.push(args); const [what, key, , name] = args; assert.equal(name, 'DeskPocket', 'chỉ đụng mục của mình'); if (o.denied && what !== 'query') return { code: 1, out: '' };
    if (what === 'query') return key in keys ? { code: 0, out: `\r\n${key}\r\n    DeskPocket    ${keys[key]}\r\n` } : { code: 1, out: '' };
    if (what === 'delete') { const had = key in keys; delete keys[key]; return { code: had ? 0 : 1, out: '' }; }
    keys[key] = `${args[5]}    ${args[7]}`; return { code: 0, out: '' };
  };
  return { keys, calls, at: (/** @type {string} */ part) => Object.keys(keys).find((k) => k.endsWith(part)), a: createAutostart({ base: BASE, platform: 'win32', run, ...o }) };
}

test('lệnh Windows: đúng từng ký tự khó', () => {
  assert.equal(windowsCommand(BASE, SYS), `"C:\\Windows\\System32\\conhost.exe" --headless "${BASE}\\node.exe" "${BASE}\\launch.mjs" --no-open`);
  for (const name of ['Nguyễn Hà', 'a & b', '100%', '%TEMP%', "o'x", '(1)', 'a^b', 'a;b']) assert.ok(windowsCommand(`C:\\Users\\${name}`, SYS).includes(`"C:\\Users\\${name}\\node.exe" "C:\\Users\\${name}\\launch.mjs"`), name);
  assert.ok(windowsCommand('C:\\a"b', SYS).includes('"C:\\a\\"b\\node.exe"'), 'dấu nháy không đóng sớm tham số (Windows không cho tên như vậy, nhưng lệnh vẫn phải đúng)');
});

test('bật, hỏi, tắt: trạng thái đọc từ máy', async () => {
  const m = machine(); assert.deepEqual(await m.a.autostart({ on: null }), { ok: true, on: false });
  assert.deepEqual(await m.a.autostart({ on: true }), { ok: true, on: true }); assert.match(m.keys[m.at('\\CurrentVersion\\Run')], /^REG_SZ {4}"[^"]+conhost\.exe" --headless /);
  assert.deepEqual(await m.a.autostart({ on: null }), { ok: true, on: true }); assert.deepEqual(await m.a.autostart({ on: false }), { ok: true, on: false }); assert.deepEqual(m.keys, {});
  assert.deepEqual(await m.a.autostart({ on: false }), { ok: true, on: false }, 'tắt cái đang tắt');
});

test('bị tắt trong Task Manager: nói là đang tắt, bật lại ở đây thì chạy lại', async () => {
  const m = machine(); await m.a.autostart({ on: true }); const run = m.at('\\CurrentVersion\\Run'), off = run.replace('\\Run', '\\Explorer\\StartupApproved\\Run');
  m.keys[off] = 'REG_BINARY    030000008C6F1E0B5A0ADB01'; assert.equal((await m.a.autostart({ on: null })).on, false); m.keys[off] = 'REG_BINARY    020000000000000000000000'; assert.equal((await m.a.autostart({ on: null })).on, true);
  m.keys[off] = 'REG_BINARY    030000008C6F1E0B5A0ADB01'; assert.equal((await m.a.autostart({ on: true })).on, true); assert.ok(!(off in m.keys));
});

test('không ghi được thì nói vì sao', async () => {
  const code = async (o, on = true) => { const m = machine(o), r = await m.a.autostart({ on }); return [r.ok, r.code, m.calls.filter((c) => c[0] !== 'query').length]; };
  assert.deepEqual(await code({ base: null }), [false, 'start-none', 0], 'không phải bản cài'); assert.deepEqual(await code({ base: 'C:\\Users\\' + 'x'.repeat(90) }), [false, 'start-long', 0], 'quá 260 ký tự: không ghi lệnh bị cắt');
  assert.deepEqual((await code({ denied: true })).slice(0, 2), [false, 'start-fail']);
});
