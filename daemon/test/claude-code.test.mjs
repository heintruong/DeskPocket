// Tải Claude Code ở lần chạy đầu của bản cài (daemon/claude-code.js) với registry giả và gói giả.
import '../../scripts/fake-home.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createClaudeCode } from '../claude-code.js';
import { fetchFile } from '../download.js';
import { NODE } from '../../scripts/launch.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-claude & ')), NAME = `claude-agent-sdk-${process.platform}-${process.arch}`, EXE = process.platform === 'win32' ? 'claude.exe' : 'claude';
const write = (dir, files) => { for (const [f, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); } };
let n = 0;
const pack = (files) => { const d = path.join(tmp, `p${++n}`); write(path.join(d, 'package'), files); assert.equal(spawnSync('tar', ['-czf', 'goi.tgz', 'package'], { cwd: d }).status, 0); return fs.readFileSync(path.join(d, 'goi.tgz')); };
const good = pack({ [EXE]: 'claude giả', 'package.json': '{}' }), sri = (b) => 'sha512-' + createHash('sha512').update(b).digest('base64');
let body, hits = 0; const web = http.createServer((q, r) => { hits++; assert.equal(q.url, `/@anthropic-ai/${NAME}/-/x.tgz`); typeof body === 'function' ? body(r) : r.writeHead(body ? 200 : 404, body ? { 'content-length': body.length } : {}).end(body); });
await new Promise((r) => web.listen(0, '127.0.0.1', r)); const registry = `http://127.0.0.1:${web.address().port}`;
after(() => { web.closeAllConnections(); web.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

function setup({ integrity = sri(good), installed = true } = {}) {
  const base = path.join(tmp, `may-${++n}`), lock = JSON.stringify({ packages: { ['node_modules/@anthropic-ai/' + NAME]: { version: '1.2.3', resolved: `https://registry.npmjs.org/@anthropic-ai/${NAME}/-/x.tgz`, integrity } } }), dir = path.join(base, 'versions', '0.5.0', 'daemon'), said = []; let ready = 0;
  write(base, { 'versions/0.5.0/daemon/package-lock.json': lock, 'versions/0.5.0/scripts/start.mjs': '//', 'versions/0.5.0/scripts/keeper.mjs': '//', 'versions/0.5.0/daemon/server.js': '//', [`versions/0.5.0/${NODE}`]: 'node', current: '0.5.0' });
  const make = () => createClaudeCode({ dir, base: installed ? base : null, registry, query: (a) => a, emit: (m) => said.push(m), ready: () => { ready++; } });
  return { base, dir, said, make, c: make(), all: () => { try { return fs.readdirSync(path.join(base, 'claude')); } catch { return []; } }, get ready() { return ready; },
    until: async (f) => { for (let i = 0; i < 1000; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('quá lâu: ' + JSON.stringify(said.at(-1))); } };
}

test('chưa có: tải đúng gói, kiểm, báo tiến độ rồi báo đã có; lần sau không tải nữa', async () => {
  body = good; hits = 0; const t = setup(); assert.equal(t.c.view(), null); t.c.get(); t.c.get(); assert.equal(t.c.view().state, 'loading', 'trang vào lúc đang tải cũng thấy'); await t.until(() => t.ready);
  assert.equal(hits, 1); assert.equal(fs.readFileSync(t.c.file, 'utf8'), 'claude giả'); assert.equal(t.c.file, path.join(t.base, 'claude', '1.2.3', EXE)); assert.deepEqual(t.all(), ['1.2.3']); assert.deepEqual(t.said.at(-1), { t: 'agent', state: 'ok' }); assert.equal(t.c.view(), null);
  if (process.platform !== 'win32') assert.ok(fs.statSync(t.c.file).mode & 0o100);
  const again = t.make(); again.get(); assert.equal(again.view(), null); assert.equal(hits, 1);
});

test('hỏng thì không để lại gì, nói đúng lý do, thử lại được', async () => {
  const bad = pack({ 'khác.txt': 'x' });
  for (const [name, b, integrity, code] of [['sai mã', good, sri(Buffer.from('khác')), 'get-sum'], ['gói không có Claude Code', bad, sri(bad), 'get-unpack'], ['không phải gói', Buffer.from('x'), sri(Buffer.from('x')), 'get-unpack'], ['404', null, undefined, 'get-none'],
    ['đứt giữa chừng', (r) => { r.writeHead(200, { 'content-length': good.length }); r.write(good.subarray(0, 50)); setTimeout(() => r.destroy(), 20); }, undefined, 'get-net']]) {
    body = b; const t = setup({ integrity }); t.c.get(); await t.until(() => t.c.view()?.state === 'failed'); assert.equal(t.c.view().code, code, name); assert.deepEqual(t.all(), [], name); assert.equal(t.ready, 0);
    if (code === 'get-net') { body = good; assert.deepEqual(await t.c.handle['agent-get'](), { ok: true }); await t.until(() => t.ready); }
  }
});

test('dọn phần tải dở của lần bị giết ngang, và bản không còn ai dùng', () => {
  const t = setup(); write(path.join(t.base, 'claude'), { '1.2.3.tai-99/goi.tgz': 'dở', '1.0.0/claude': 'cũ', '1.2.3/a': 'đang dùng', 'cua-toi/b': 'lạ' }); t.make(); assert.deepEqual(t.all().sort(), ['1.2.3', 'cua-toi']);
});

test('bản clone và bản zip nhẹ: dùng bản trong node_modules, không tải', () => {
  hits = 0; const t = setup({ installed: false }); t.c.get(); assert.equal(hits, 0); assert.equal(t.c.view(), null); assert.equal(t.c.file, path.join(t.dir, 'node_modules', '@anthropic-ai', NAME, EXE));
});

test('im lặng quá lâu thì bỏ, không chờ mãi', async () => {
  body = (r) => { r.writeHead(200, { 'content-length': 100 }); r.write('x'); }; await assert.rejects(fetchFile(`${registry}/@anthropic-ai/${NAME}/-/x.tgz`, path.join(tmp, 'im'), { algo: 'sha512', stall: 100 }));
});

test('hỏi Claude: bản cài chỉ tới file vừa tải và không để cấu hình trên dòng lệnh; bản khác để SDK tự tìm', () => {
  const t = setup(), a = t.c.query({ prompt: 'x', options: { model: 'm' } });
  assert.deepEqual(a, { prompt: 'x', options: { model: 'm', pathToClaudeCodeExecutable: t.c.file, settingsDelivery: 'initialize' } }); assert.equal(t.c.file, path.join(t.base, 'claude', '1.2.3', EXE));
  const ask = { prompt: 'x', options: {} }; assert.equal(setup({ installed: false }).c.query(ask), ask);
});
test('file lớn hơn mức cho phép: dừng giữa chừng', async () => {
  body = Buffer.alloc(5000); await assert.rejects(fetchFile(`${registry}/@anthropic-ai/${NAME}/-/x.tgz`, path.join(tmp, 'lon'), { algo: 'sha512', max: 4096 }), /quá lớn/);
});
