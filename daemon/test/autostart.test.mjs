// Tự chạy khi đăng nhập máy (daemon/autostart.js) với registry giả. Bảng ca: docs/plans/2027-01-01-zip-kem-node-pwa.md phần H.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAutostart, desktopEntry, launchAgent, windowsCommand } from '../autostart.js';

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

// macOS và Linux: một file ở nhà giả. launchctl giả: `off` là danh sách mục bị tắt trong System Settings.
function files(platform, o = {}) {
  const home = fs.mkdtempSync(path.join(os.homedir(), 'tự chạy-')), off = new Set(), calls = [], file = platform === 'darwin' ? path.join(home, 'Library/LaunchAgents/app.deskpocket.plist') : path.join(o.config ?? path.join(home, '.config'), 'autostart/deskpocket.desktop');
  const ctl = async ([what, who]) => { calls.push([what, who]); if (what === 'enable') off.clear(); return { code: 0, out: `disabled services = {\n\t"com.x" => disabled\n${[...off].map((x) => `\t"app.deskpocket" => ${x}\n`).join('')}}` }; };
  return { file, off, calls, home, a: createAutostart({ base: '/home/hà & co/deskpocket', platform, home, ctl, config: undefined, ...o }) };
}
test('macOS, Linux: bật, hỏi, tắt bằng một file; bật lại thì ghi đúng lệnh', async () => {
  for (const os of ['darwin', 'linux']) {
    const m = files(os), ask = async (on) => (await m.a.autostart({ on })).on; assert.equal(await ask(null), false); assert.equal(await ask(true), true); assert.match(fs.readFileSync(m.file, 'utf8'), /launch\.mjs/); assert.equal(await ask(null), true);
    fs.writeFileSync(m.file, 'hỏng'); assert.equal(await ask(true), true); assert.match(fs.readFileSync(m.file, 'utf8'), /launch\.mjs/); assert.equal(await ask(false), false); assert.ok(!fs.existsSync(m.file)); assert.equal(await ask(false), false, 'tắt cái đang tắt');
  }
});
test('người dùng tự tắt ở chỗ khác: nói là đang tắt, bật lại ở đây thì chạy lại', async () => {
  for (const line of ['Hidden=true', 'X-GNOME-Autostart-enabled=false']) { const l = files('linux'); await l.a.autostart({ on: true }); fs.appendFileSync(l.file, line + '\n'); assert.equal((await l.a.autostart({ on: null })).on, false, line); assert.equal((await l.a.autostart({ on: true })).on, true); }
  for (const word of ['disabled', 'true']) { const m = files('darwin'); await m.a.autostart({ on: true }); m.off.add(word); assert.equal((await m.a.autostart({ on: null })).on, false, word); assert.equal((await m.a.autostart({ on: true })).on, true); }
});
test('đường dẫn có ký tự khó: plist và .desktop vẫn đúng; ký tự điều khiển thì từ chối; không ghi được thì nói', async () => {
  assert.ok(launchAgent('/U/a & <b>').includes('<string>/U/a &amp; &lt;b&gt;/node</string><string>/U/a &amp; &lt;b&gt;/launch.mjs</string><string>--no-open</string>'));
  assert.match(launchAgent('/a'), /<key>RunAtLoad<\/key><true\/>\n  <key>AbandonProcessGroup<\/key><true\/>/, 'thiếu khóa sau thì launchd dọn luôn daemon khi launch.mjs thoát');
  assert.equal(desktopEntry('/50% "x').split('\n')[4], 'Exec=/usr/bin/env "/50%% \\\\"x/node" "/50%% \\\\"x/launch.mjs" --no-open', 'qua env, `%` viết đôi'); // nguyên văn: hàm đọc ngược ở dưới coi `%` đơn cũng đúng
  // đọc ngược theo Desktop Entry Specification: chuỗi, rồi ngoặc kép, rồi %%
  const back = (/** @type {string} */ t) => [.../** @type {any} */ (t.match(/^Exec=(.*) --no-open$/m))[1].replace(/\\\\/g, '\\').matchAll(/"((?:\\.|[^"\\])*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1').replace(/%%/g, '%'));
  for (const d of ['/home/hà/x y', '/a & b', '/100%/%f', '/$HOME/`id`', '/a"b', '/a\\b', "/o'x;y"]) assert.deepEqual(back(desktopEntry(d)), [`${d}/node`, `${d}/launch.mjs`], d);
  assert.equal((await files('linux', { base: '/a=b' }).a.autostart({ on: true })).code, 'start-none');
  for (const os of ['linux', 'darwin']) { const m = files(os); await m.a.autostart({ on: true }); fs.writeFileSync(m.file, fs.readFileSync(m.file, 'utf8').replaceAll('/home/', '/cho-khac/')); assert.equal((await m.a.autostart({ on: null })).on, false, 'mục của chỗ cài khác'); }
  assert.equal((await files('linux', { base: '/a\nExec=rm' }).a.autostart({ on: true })).code, 'start-none'); assert.equal((await files('linux', { base: null }).a.autostart({ on: true })).code, 'start-none');
  const m = files('linux'); fs.writeFileSync(path.join(m.home, '.config'), 'là file'); assert.equal((await m.a.autostart({ on: true })).code, 'start-fail');
  const c = files('linux', { config: path.join(os.homedir(), 'cấu hình') }); await c.a.autostart({ on: true }); assert.ok(fs.existsSync(c.file), 'theo XDG_CONFIG_HOME');
});
