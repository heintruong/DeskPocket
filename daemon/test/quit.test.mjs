// Nút Tắt: tin `quit`, `quitting`, và khóa được nhả để mở lại ngay. Bảng ca: docs/plans/2027-01-01-zip-kem-node-pwa.md phần D. Cổng từ xa bị từ chối: remote.test.mjs.
import { envOf } from '../../scripts/fake-home.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const at = (f) => fileURLToPath(new URL(f, import.meta.url)), SERVER = at('../server.js'), START = at('../../scripts/start.mjs');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-quit-')), own = path.join(home, '.deskpocket'), kids = []; fs.mkdirSync(path.join(home, 'tmp'));
const gone = (c) => c.exitCode !== null || c.signalCode !== null ? Promise.resolve(c.exitCode) : new Promise((r) => c.once('close', r));
after(async () => { for (const c of kids) { c.kill('SIGKILL'); await gone(c); } fs.rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
async function run(file = SERVER) {
  const port = await freePort(), c = spawn(process.execPath, [file, '--no-open', '--port', String(port)], { env: { ...envOf(home, path.join(home, 'tmp')), ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' }, stdio: ['ignore', 'pipe', 'pipe'] });
  kids.push(c); let out = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { out += d; c.emit('said'); });
  await new Promise((ok, no) => { c.on('said', () => /DeskPocket: http/.test(out) && ok()); c.once('close', () => no(new Error(out))); });
  const origin = `http://localhost:${port}`;
  const req = (p, { method = 'GET', headers = {}, body, keep } = {}) => new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: `localhost:${port}`, ...headers } }, (res) => {
      if (keep) return ok(res);
      let text = ''; res.on('data', (d) => { text += d; }).on('end', () => ok({ code: res.statusCode, text, headers: res.headers })).on('error', no);
    }); r.on('error', no); r.end(body);
  });
  const cookie = (await req('/')).headers['set-cookie'][0].split(';')[0];
  /** Mở một trang: `msgs()` các tin nó nhận, `closed` khi kết nối đã đóng. */
  const enter = async () => {
    const res = await req('/events', { headers: { cookie }, keep: true }); let got = ''; const p = { closed: new Promise((r) => res.on('close', r)) };
    p.msgs = () => got.split('\n\n').slice(0, -1).filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)));
    res.on('error', () => {}); await new Promise((r) => res.on('data', (d) => { got += d; if (p.msgs().some((m) => m.t === 'restore' || m.t === 'desk')) r(); }));
    p.page = p.msgs()[0].page; return p;
  };
  const post = (page, m, h = {}) => { const headers = { cookie, origin, 'dp-page': page, ...h }; for (const k in headers) if (headers[k] === undefined) delete headers[k]; return req('/msg', { method: 'POST', body: JSON.stringify(m), headers }); };
  return { c, port, enter, post };
}
const quit = { t: 'quit', req: 1 };

test('thiếu một lớp bảo vệ thì không tắt', async () => {
  const d = await run(), p = await d.enter();
  for (const o of ['http://evil.com', `http://localhost:${d.port + 1}`, 'null', undefined]) assert.equal((await d.post(p.page, quit, { origin: o })).code, 403, String(o));
  for (const cookie of [undefined, 'dp=sai']) assert.equal((await d.post(p.page, quit, { cookie })).code, 401);
  for (const page of [undefined, 'sai']) assert.equal((await d.post(page, quit)).code, 409);
  assert.equal((await d.post(p.page, { t: 'quit' })).code, 400, 'thiếu req');
  assert.ok(!p.msgs().some((m) => m.t === 'quitting')); assert.equal(d.c.exitCode, null);
  d.c.kill('SIGKILL'); await gone(d.c);
});

test('tắt: trả lời rồi mới tắt, mọi trang được báo trước khi mất kết nối, bàn đã nằm trên đĩa, mở lại được ngay', async () => {
  const d = await run(), a = await d.enter(), b = await d.enter();
  const note = { id: 'n-tat', x: 5, y: 6, text: 'gõ ngay trước khi tắt' }, view = { cards: {}, notes: [note] };
  assert.equal(JSON.parse((await d.post(a.page, { t: 'view', acct: 'claude', view, req: 2 })).text).t, 'ok');
  const again = run(START); // mở lại lúc cái cũ còn đang tắt: chờ tới lượt
  const r = await d.post(a.page, quit); assert.deepEqual([r.code, JSON.parse(r.text)], [200, { t: 'ok', req: 1 }]);
  const late = await d.post(a.page, quit).catch(() => null); if (late) assert.equal(late.code, 409, 'lần hai không thoát ngang');
  await Promise.all([a.closed, b.closed]); for (const p of [a, b]) assert.equal(p.msgs().at(-1).t, 'quitting');
  assert.equal(await gone(d.c), 0);
  assert.match(fs.readFileSync(path.join(own, 'desk-claude.json'), 'utf8'), /gõ ngay trước khi tắt/);
  const e = await again.catch((x) => x); // mở quá sớm thì nó thấy trang cũ còn đó và chỉ mở trang: cũng đúng
  if (e instanceof Error) assert.match(e.message, /đang chạy sẵn/);
  const f = e instanceof Error ? await run(START) : e, p = await f.enter();
  assert.match(JSON.stringify(p.msgs().find((m) => m.t === 'desk').view), /gõ ngay trước khi tắt/);
  await f.post(p.page, quit); assert.equal(await gone(f.c), 0); assert.ok(!fs.existsSync(path.join(own, 'daemon.json')));
});

test('gỡ: bản không phải bản cài thì từ chối và chạy tiếp; thiếu lời rõ ràng thì không đoán', async () => {
  const d = await run(), p = await d.enter(), ask = async (m) => { const r = await d.post(p.page, { req: 1, ...m }); return [r.code, JSON.parse(r.text).code]; };
  assert.deepEqual(await ask({ t: 'remove', claude: true, desk: true }), [200, 'remove-none']); assert.deepEqual(await ask({ t: 'remove-info' }), [200, 'remove-none']);
  for (const m of [{}, { claude: true }, { claude: 1, desk: true }, { claude: true, desk: 'false' }, { claude: null, desk: true }]) assert.equal((await ask({ t: 'remove', ...m }))[0], 400, JSON.stringify(m));
  assert.equal((await d.post(p.page, { t: 'remove', req: 1, claude: true, desk: true }, { origin: 'http://evil.com' })).code, 403);
  assert.equal(d.c.exitCode, null); assert.ok(fs.existsSync(own)); d.c.kill('SIGKILL'); await gone(d.c);
});
