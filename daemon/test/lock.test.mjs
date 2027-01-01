// Mỗi thư mục nhà một daemon (daemon/lock.js). Bảng ca: docs/plans/2027-01-01-zip-kem-node-pwa.md phần C. Daemon thật, nhà giả, API trỏ vào cổng chết.
import { WIN, envOf, mode, modeOf } from '../../scripts/fake-home.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { portOf } from '../lock.js';

const at = (f) => fileURLToPath(new URL(f, import.meta.url)), SERVER = at('../server.js'), START = at('../../scripts/start.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-lock-')), kids = [];
const gone = (c) => c.exitCode !== null || c.signalCode !== null ? Promise.resolve(c.exitCode) : new Promise((r) => c.once('close', r));
const kill = (c) => { c.kill('SIGKILL'); return gone(c); };
after(async () => { for (const c of kids) await kill(c); fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });

let n = 0;
/** Một nhà giả: `own` là ~/.deskpocket của nó. */
function house() { const home = path.join(root, `nhà ${++n}`), own = path.join(home, '.deskpocket'); fs.mkdirSync(path.join(home, 'tmp'), { recursive: true }); return { home, own, info: path.join(own, 'daemon.json') }; }
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
/** Chạy `file` ở nhà `h` → tiến trình, có thêm `port`, `out` (mọi chữ nó in ra), `says(re)` chờ tới khi in ra `re`. */
async function run(h, file = SERVER, port) {
  port ??= await freePort();
  const c = spawn(process.execPath, [file, '--no-open', '--port', String(port)], { env: { ...envOf(h.home, path.join(h.home, 'tmp')), ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' }, stdio: ['ignore', 'pipe', 'pipe'] });
  kids.push(c); Object.assign(c, { port, out: '' });
  for (const s of [c.stdout, c.stderr]) s.setEncoding('utf8').on('data', (d) => { c.out += d; c.emit('said'); });
  c.says = (re) => new Promise((ok, no) => { const see = () => re.test(c.out) && ok(c.out); c.on('said', see); see(); c.once('close', (code) => re.test(c.out) ? ok(c.out) : no(new Error(`thoát ${code}: ${c.out}`))); });
  return c;
}
const up = (c) => c.says(/DeskPocket: http/);

test('daemon đầu chạy và ghi cổng; cái thứ hai cùng nhà thoát mã 3 và nói cổng; nhà khác thì chạy song song', async () => {
  const h = house(), a = await run(h); await up(a);
  const { version } = JSON.parse(fs.readFileSync(at('../package.json'), 'utf8'));
  assert.deepEqual(JSON.parse(fs.readFileSync(h.info, 'utf8')), { pid: a.pid, port: a.port, version });
  assert.deepEqual([modeOf(h.info), modeOf(h.own)], [mode(0o600), mode(0o700)]);
  const b = await run(h); assert.equal(await gone(b), 3); assert.match(b.out, new RegExp(`đang chạy sẵn: http://localhost:${a.port}\\b`));
  const same = await run(h, SERVER, a.port); assert.equal(await gone(same), 3, 'cùng cổng cũng vậy'); assert.doesNotMatch(same.out, /đang bận/);
  assert.equal(JSON.parse(fs.readFileSync(h.info, 'utf8')).pid, a.pid, 'cái bị từ chối không đụng vào file của cái đang chạy');
  const c = await run(house()); await up(c);
  assert.equal(a.exitCode, null);
});

test('daemon.json hỏng hay thiếu mà khóa có người giữ: nói không rõ cổng, không đoán', async () => {
  const h = house(), a = await run(h); await up(a);
  for (const text of ['{"port":', '{"port":"5180"}', '{"port":0}', 'null', null]) {
    text === null ? fs.rmSync(h.info) : fs.writeFileSync(h.info, text);
    assert.equal(portOf(h.own), null, String(text));
  }
  const b = await run(h); assert.equal(await gone(b), 3); assert.match(b.out, /không rõ ở cổng nào/);
});

test('bị giết ngang: khóa tự nhả, daemon.json cũ bị thay', async () => {
  const h = house(), a = await run(h); await up(a); await kill(a);
  assert.equal(portOf(h.own), a.port, 'file cũ còn đó');
  const b = await run(h); await up(b); assert.equal(portOf(h.own), b.port);
});

test('tắt gọn thì daemon.json không còn', { skip: WIN && 'Windows không có tín hiệu tắt gọn; nút Tắt: quit.test.mjs' }, async () => {
  const h = house(), a = await run(h); await up(a); a.kill('SIGTERM'); assert.equal(await gone(a), 0); assert.ok(!fs.existsSync(h.info));
});

test('cổng của app khác: báo bận, và không để lại khóa hay daemon.json', async () => {
  const h = house(), s = net.createServer(); await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const a = await run(h, SERVER, s.address().port); assert.equal(await gone(a), 1); assert.match(a.out, /đang bận/); s.close();
  assert.ok(!fs.existsSync(h.info)); await up(await run(h));
});

test('không tạo được file khóa: không chạy, nói vì sao', async () => {
  const h = house(); fs.writeFileSync(h.own, 'không phải thư mục');
  const a = await run(h); assert.equal(await gone(a), 1); assert.match(a.out, /Không giữ được file khóa/);
  const k = house(); fs.mkdirSync(path.join(k.own, 'lock.db'), { recursive: true });
  const b = await run(k); assert.equal(await gone(b), 1); assert.match(b.out, /Không giữ được file khóa.*lock\.db/);
});

test('bấm đúp nhiều lần cùng lúc, mỗi lần một cổng: một cái chạy, các cái kia mở trang của nó', async () => {
  const h = house(), all = await Promise.all([1, 2, 3, 4].map(() => run(h, START)));
  await Promise.all(all.map((c) => c.says(/Giữ cửa sổ này mở|đang chạy sẵn/)));
  const main = all.filter((c) => /Giữ cửa sổ này mở/.test(c.out)); assert.equal(main.length, 1, all.map((c) => c.out).join('\n---\n'));
  for (const c of all) if (c !== main[0]) { assert.equal(await gone(c), 0, c.out); assert.match(c.out, new RegExp(`đang chạy sẵn: http://localhost:${main[0].port}\\b`)); }
  const late = await run(h, START); assert.equal(await gone(late), 0); assert.match(late.out, new RegExp(`đang chạy sẵn: http://localhost:${main[0].port}\\b`));
});
