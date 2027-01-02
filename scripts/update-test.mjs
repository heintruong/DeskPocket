// Tự cập nhật (scripts/update.mjs) với GitHub giả và thư mục tạm: node scripts/update-test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { TAR, update } from './update.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-update-')), said = []; console.log = console.error = s => said.push(s);
const write = (dir, files) => { for (const [f, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); } };
const tree = dir => Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)).map(f => [path.relative(dir, f).replaceAll('\\', '/'), fs.readFileSync(f, 'utf8')]).filter(([f]) => !f.startsWith('.update/')).sort());
const pkg = v => JSON.stringify({ version: v });
const zipOf = v => { const d = path.join(tmp, 'z' + v), z = d + '.zip'; write(d, { 'DeskPocket/daemon/package.json': pkg(v), 'DeskPocket/src/app.js': 'mới', 'DeskPocket/DeskPocket.cmd': 'mới', 'DeskPocket/them/a.txt': 'thêm' });
  write(d, { 'DeskPocket/DeskPocket.command': '#!/bin/sh\n' });
  if (process.platform !== 'linux') { assert.equal(spawnSync(TAR, ['-a', '-cf', z, '-C', d, 'DeskPocket']).status, 0); return fs.readFileSync(z); }
  spawnSync('git', ['init', '-q'], { cwd: d }); const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: d }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; }; // tar của Linux không tạo được zip: dựng bằng git, đúng như lúc phát hành
  git('add', 'DeskPocket'); return git('archive', '--format=zip', '--prefix=DeskPocket/', git('write-tree', '--prefix=DeskPocket/').toString().trim()); };
const good = zipOf('0.10.0');

let tag, zip, hits = 0; // GitHub giả: chưa có bản nào thì /latest chuyển về trang /releases
const web = http.createServer((q, r) => { hits++; if (q.url === '/latest') return r.writeHead(302, { location: tag ? `/releases/tag/${tag}` : '/releases' }).end(); r.writeHead(zip && q.url === `/download/${tag}/DeskPocket.zip` ? 200 : 404).end(zip); });
await new Promise(r => web.listen(0, '127.0.0.1', r)); const releases = `http://127.0.0.1:${web.address().port}`;
const before = { 'daemon/package.json': pkg('0.9.0'), 'daemon/node_modules/x/i.js': 'thư viện', 'src/app.js': 'cũ', 'src/bo.js': 'bản mới đã bỏ', 'DeskPocket.cmd': 'cũ', 'cua-toi.txt': 'người dùng để đây' };
let n = 0; const run = async (o = {}) => { const root = path.join(tmp, `thư mục (${++n}) & 100%`); write(root, { ...before, ...o.files }); let asked = 0; said.length = 0;
  const got = await update({ root, releases, ask: () => (asked++, o.yes ?? true), ...(o.rename && { rename: o.rename }), ...(o.releases && { releases: o.releases }) }); return { root, got, asked, files: tree(root) }; };
const same = (r, asked, name) => { assert.equal(r.got, undefined, name); assert.equal(r.asked, asked, name); for (const [f, s] of Object.entries(before)) assert.equal(r.files[f], s, `${name}: ${f}`); assert.ok(!r.files['them/a.txt'], name); };

try {
  same(await run(), 0, 'chưa phát hành bản nào'); assert.deepEqual(said, [], 'không có gì mới thì im lặng');
  for (tag of ['v0.9.0', 'v0.8.9', 'v1.0.0-beta', 'ban-thu']) same(await run(), 0, tag);
  tag = 'v0.10.0'; zip = good;
  same(await run({ yes: false }), 1, 'để sau');
  hits = 0; same(await run({ files: { '.git/HEAD': 'x' } }), 0, 'bản clone'); assert.equal(hits, 0, 'bản clone không hỏi GitHub');
  same(await run({ releases: 'http://127.0.0.1:1' }), 0, 'không có mạng'); assert.match(said.join(), /Chạy bản đang có/);

  const ok = await run(); assert.equal(ok.got, '0.10.0', said.join());
  assert.deepEqual(ok.files, Object.fromEntries(Object.entries({ 'daemon/package.json': pkg('0.10.0'), 'daemon/node_modules/x/i.js': 'thư viện', 'src/app.js': 'mới', 'DeskPocket.cmd': 'mới', 'DeskPocket.command': '#!/bin/sh\n', 'them/a.txt': 'thêm', 'cua-toi.txt': 'người dùng để đây' }).sort()));
  if (process.platform === 'linux') assert.ok(fs.statSync(path.join(ok.root, 'DeskPocket.command')).mode & 0o100, 'file để bấm chạy được');
  assert.equal(fs.readFileSync(path.join(ok.root, '.update/old/src/bo.js'), 'utf8'), 'bản mới đã bỏ', 'bản cũ còn giữ');
  assert.equal(await update({ root: ok.root, releases, ask: () => assert.fail('đã mới nhất mà còn hỏi') }), undefined);

  for (const at of ['src', 'node_modules']) { // hỏng giữa chừng: mọi thứ đã đổi phải về chỗ cũ
    let broke = 0; same(await run({ rename: (a, b) => { if (!broke || broke < 5) if (path.basename(b) === at && !b.includes('.update')) { broke++; throw new Error('đang bị giữ'); } fs.renameSync(a, b); } }), 1, `hỏng ở ${at}`); assert.equal(broke, 5); assert.match(said.join(), /đang bị giữ/); }
  zip = zipOf('0.9.5'); same(await run(), 1, 'số bản trong zip sai'); assert.match(said.join(), /ghi bản 0\.9\.5/);
  zip = Buffer.from('không phải zip'); same(await run(), 1, 'zip hỏng');
  zip = null; same(await run(), 1, 'thiếu file zip'); assert.match(said.join(), /404/);
} finally { web.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
process.stdout.write('✓ update\n');
