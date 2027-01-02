// Cập nhật từ giao diện (daemon/updates.js) với GitHub giả và cặp khóa sinh tại chỗ. Bảng ca: docs/plans/2027-01-01-zip-kem-node-pwa.md phần F. Cổng từ xa bị từ chối: remote.test.mjs.
import '../../scripts/fake-home.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createUpdates, inside as placeIn, signed } from '../updates.js';
import { KEY } from '../release-key.js';
import { APP, CMD, NODE, START, currentOf, versions } from '../../scripts/launch.mjs';
import { GET_CODES } from '../../src/wire.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-cập nhật & ')), PACK = 'DeskPocket-thử.zip';
const pair = () => { const { publicKey, privateKey } = generateKeyPairSync('ed25519'); return { key: publicKey.export({ type: 'spki', format: 'pem' }), secret: privateKey }; };
const ours = pair(), theirs = pair(), sigOf = (zip, v, { secret } = ours, name = PACK) => sign(null, signed(name, v, createHash('sha512').update(zip).digest()), secret).toString('base64');
const write = (dir, files) => { for (const [f, s] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); } };
const inside = (v) => ({ 'daemon/package.json': JSON.stringify({ version: v }), 'scripts/start.mjs': '//', 'scripts/keeper.mjs': '//', 'daemon/server.js': '//', 'scripts/launch.mjs': `// ${v}`, [`scripts/${START}`]: v, 'extension/a.json': v });
let n = 0;
/** Zip phát hành của bản `v`; `says`: số ghi ở ngoài. */
function zipOf(v, says = v) {
  const d = path.join(tmp, `z${++n}`), app = path.join(d, 'app'); write(app, inside(v)); const tgz = path.join(d, APP);
  assert.equal(spawnSync('tar', ['-czf', path.join('..', APP), ...fs.readdirSync(app)], { cwd: app }).status, 0);
  write(d, { version: says, [NODE]: 'node giả', 'launch.mjs': '', [CMD]: '' });
  spawnSync('git', ['init', '-q'], { cwd: d }); // kho riêng: bài này cũng chạy ở bản chép không có .git
  const r = spawnSync('git', ['archive', '--format=zip', '--prefix=DeskPocket/', ...['version', NODE, 'launch.mjs', CMD].map((f) => `--add-file=${path.join(d, f)}`), `--add-file=${tgz}`, '4b825dc642cb6eb9a060e54bf8d69288fbee4904'], { cwd: d, maxBuffer: 1 << 26 }); assert.equal(r.status, 0, String(r.stderr));
  return r.stdout;
}
const good = zipOf('0.10.0');

let tag, files = {}, hits = []; // GitHub giả. `files`: đường dẫn → nội dung, hoặc hàm (res)
const web = http.createServer((q, r) => { const u = decodeURIComponent(q.url); hits.push(u); if (u === '/latest') return r.writeHead(302, { location: tag ? `/releases/tag/${tag}` : '/releases' }).end(); const f = files[u]; typeof f === 'function' ? f(r) : r.writeHead(f ? 200 : 404).end(f); });
await new Promise((r) => web.listen(0, '127.0.0.1', r)); const releases = `http://127.0.0.1:${web.address().port}`;
after(() => { web.close(); web.closeAllConnections(); fs.rmSync(tmp, { recursive: true, force: true }); });
const serve = (v, zip, sig = sigOf(zip, v)) => { tag = `v${v}`; files = { [`/download/v${v}/${PACK}`]: zip, ...(sig && { [`/download/v${v}/${PACK}.sig`]: sig }) }; hits = []; };

/** Một daemon ở bản 0.9.0. `kind`: bản cài, zip nhẹ hay clone. */
function daemon(kind = 'installed', o = {}) {
  const dir = path.join(tmp, `may-${++n}`), base = path.join(dir, 'chỗ cài'), own = path.join(dir, 'own'), root = kind === 'installed' ? path.join(base, 'versions', '0.9.0') : path.join(dir, 'zip'); fs.mkdirSync(own, { recursive: true });
  write(root, { ...inside('0.9.0'), [NODE]: 'node cũ', ...(kind === 'clone' && { '.git/HEAD': '' }) }); if (kind === 'installed') write(base, { current: '0.9.0' });
  const d = { base, own, said: [], left: [], opened: [], busy: false, now: Date.now() };
  const up = d.up = createUpdates({ root, version: '0.9.0', key: ours.key, own, base, releases, pack: PACK, idle: 10, now: () => d.now, emit: (m) => d.said.push(m), busy: () => d.busy, leave: (x) => { d.left.push(x.code, x.next); x.after?.(); }, open: (b) => d.opened.push(b), ...o });
  d.last = () => d.said.at(-1); d.send = (t, m = {}) => up.handle[t](m);
  d.until = async (f) => { for (let i = 0; i < 1000; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail(`quá lâu: ${JSON.stringify(d.last())}`); };
  d.load = async () => { await up.check(); assert.equal(d.last()?.state, 'new', JSON.stringify(d.said)); assert.deepEqual(await d.send('update-get'), { ok: true }); await d.until(() => d.left.length || !['new', 'loading'].includes(d.last().state)); return d.last(); };
  d.clean = () => { assert.deepEqual(versions(base), kind === 'installed' ? ['0.9.0'] : []); assert.equal(currentOf(base), kind === 'installed' ? '0.9.0' : null); if (fs.existsSync(base)) assert.ok(!fs.readdirSync(base).some((f) => f.startsWith('.tai-')), 'không để lại phần tải'); };
  return d;
}

test('chỗ của gói trong zip: đúng nơi scripts/pack.mjs đặt', () => {
  assert.deepEqual(['DeskPocket-windows-x64.zip', 'DeskPocket-macos-arm64.zip', 'DeskPocket-linux-x64.zip'].map(placeIn), ['DeskPocket/', 'DeskPocket.app/Contents/Resources/', 'DeskPocket/']);
});

test('xem bản mới: chỉ nói khi mới hơn, tối đa 6 giờ một lần, không tự tải gì', async () => {
  for (const t of [undefined, 'v0.9.0', 'v0.8.9', 'v1.0.0-beta', 'ban-thu']) { serve('0.10.0', good); tag = t; const d = daemon(); await d.up.check(); assert.deepEqual(d.said, [], String(t)); assert.equal(d.up.view(), null); }
  const off = daemon('installed', { releases: 'http://127.0.0.1:1' }); await off.up.check(); assert.deepEqual(off.said, [], 'mất mạng: im lặng');
  serve('0.10.0', good); const d = daemon(); await d.up.check(); assert.deepEqual(d.said, [{ t: 'release', state: 'new', move: false, version: '0.10.0' }]); assert.deepEqual(d.up.view(), d.said[0], 'trang vào sau cũng thấy');
  await d.up.check(); assert.deepEqual(hits, ['/latest']);
  tag = 'v0.9.0'; hits = []; const e = daemon(); await e.up.check(); tag = 'v0.10.0'; await e.up.check(); e.now += 6 * 3600_000 - 1; await e.up.check(); assert.equal(hits.length, 1); e.now += 1; await e.up.check(); assert.equal(e.last().state, 'new');
  hits = []; const c = daemon('clone'); await c.up.check(); assert.deepEqual([c.said, hits, c.up.kind], [[], [], 'clone']); assert.equal((await c.send('update-get')).code, 'up-none');
});

test('khóa công khai trống: không hỏi, không tải, từ chối', async () => {
  assert.equal(KEY, '', 'chưa có khóa thật trong repo: khi thêm khóa thì bỏ dòng này'); serve('0.10.0', good);
  const d = daemon('installed', { key: KEY }); await d.up.check(); assert.deepEqual([d.said, hits], [[], []]);
  assert.deepEqual(await d.send('update-get'), { ok: false, message: 'up-key', code: 'up-key' }); d.up.back('0.10.0'); assert.equal((await d.send('update-get')).code, 'up-key'); assert.deepEqual(hits, []); d.clean();
});

test('đồng ý: tải, kiểm, bung cạnh bản cũ, đổi current, thoát mã 75', async () => {
  serve('0.10.0', good); const d = daemon(); await d.load();
  assert.deepEqual(d.left, [75, '0.10.0']); assert.equal(currentOf(d.base), '0.10.0'); assert.deepEqual(versions(d.base), ['0.10.0', '0.9.0'], 'bản cũ còn để quay về'); assert.equal(fs.readFileSync(path.join(d.base, 'launch.mjs'), 'utf8'), '// 0.10.0');
  assert.deepEqual(d.opened, [], 'trông coi mở bản mới, không phải daemon'); assert.ok(!fs.readdirSync(d.base).some((f) => f.startsWith('.tai-')));
});

test('có việc đang chạy: tải trước rồi hỏi; khi xong việc, hoặc dừng và cập nhật', async () => {
  serve('0.10.0', good);
  const d = daemon(); d.busy = true; assert.equal((await d.load()).state, 'ready'); assert.deepEqual([d.left, currentOf(d.base)], [[], '0.9.0']);
  assert.equal((await d.send('update-later')).code, 'up-none', 'đã tải xong thì không còn để sau'); await d.send('update-go', { now: false }); assert.equal(d.last().state, 'waiting'); await new Promise((r) => setTimeout(r, 60)); assert.deepEqual(d.left, [], 'việc còn chạy: chờ');
  d.busy = false; await d.until(() => d.left.length); assert.deepEqual(d.left, [75, '0.10.0']);
  const e = daemon(); e.busy = true; await e.load(); assert.deepEqual(await e.send('update-go', { now: true }), { ok: true }); assert.deepEqual(e.left, [], 'trả lời xong mới tắt'); await e.until(() => e.left.length); assert.deepEqual(e.left, [75, '0.10.0']);
  const f = daemon(); assert.equal((await f.send('update-go', { now: true })).code, 'up-none', 'chưa tải gì');
});

test('người dùng mở gói mới hơn lúc bản này còn chạy: rảnh thì đổi luôn, có việc thì hỏi; không cần mạng hay khóa ký', async () => {
  const placed = (v, o) => { const d = daemon('installed', { key: '', releases: 'http://127.0.0.1:1', ...o }); write(path.join(d.base, 'versions', v), { ...inside(v), [NODE]: 'node' }); write(d.base, { current: v, previous: '0.9.0' }); return d; };
  const d = placed('0.10.0'); await Promise.all([d.up.check(), d.up.check()]); assert.deepEqual([d.left, d.said, currentOf(d.base)], [[75, '0.10.0'], [], '0.10.0'], 'hai trang cùng vào: đổi một lần'); assert.equal(fs.readFileSync(path.join(d.base, 'previous'), 'utf8'), '0.9.0', 'bản mới hỏng thì còn chỗ quay về');
  const e = placed('0.10.0'); e.busy = true; await e.up.check(); await e.up.check(); assert.deepEqual([e.left, e.said], [[], [{ t: 'release', state: 'ready', move: false, version: '0.10.0' }]]); await e.send('update-go', { now: false }); assert.equal(e.last().state, 'waiting'); await e.up.check(); assert.equal(e.last().state, 'waiting'); e.busy = false; await e.until(() => e.left.length); assert.deepEqual(e.left, [75, '0.10.0']);
  const b = placed('0.11.0'); b.up.back('0.10.0'); await b.up.check(); assert.deepEqual(b.left, [75, '0.11.0'], 'bản trước hỏng, mở bản mới hơn nữa');
  for (const v of ['0.9.0', '0.8.0']) { const s = placed(v); await s.up.check(); assert.deepEqual([s.left, s.said], [[], []], v); }
});

test('bấm ở hai trang cùng lúc: một lần tải', async () => {
  serve('0.10.0', good); const d = daemon(); await d.up.check(); hits = []; assert.deepEqual(await Promise.all([d.send('update-get'), d.send('update-get')]), [{ ok: true }, { ok: true }]); await d.until(() => d.left.length);
  assert.equal(hits.filter((u) => u.endsWith('.zip')).length, 1); assert.deepEqual(d.left, [75, '0.10.0']);
});

test('để sau: 24 giờ không nhắc bản đó, kể cả sau khi mở lại; bản mới hơn nữa thì nhắc', async () => {
  serve('0.10.0', good); const d = daemon(); await d.up.check(); await d.send('update-later'); assert.equal(d.last().state, 'none'); assert.equal(d.up.view(), null);
  const again = (own, now) => { const e = daemon('installed', { own }); e.now = now; return e; };
  const a = again(d.own, d.now + 23 * 3600_000); await a.up.check(); assert.deepEqual(a.said, []); const b = again(d.own, d.now + 25 * 3600_000); await b.up.check(); assert.equal(b.last().state, 'new');
  tag = 'v0.11.0'; const c = again(d.own, d.now + 3600_000); await c.up.check(); assert.equal(c.last().version, '0.11.0');
  tag = 'v0.10.0'; fs.writeFileSync(path.join(d.own, 'update.json'), 'hỏng'); const e = again(d.own, d.now); await e.up.check(); assert.equal(e.last().state, 'new', 'file nhớ bị hỏng: hỏi lại');
});

test('hỏng ở bước nào thì bản đang có cũng còn nguyên, và nói đúng lý do', async () => {
  const flip = Buffer.from(good); flip[flip.length >> 1] ^= 1; const half = good.subarray(0, good.length >> 1), lie = zipOf('0.9.5', '0.10.0'), other = zipOf('0.9.5'), junk = Buffer.from('không phải zip');
  const cases = {
    'thiếu chữ ký': [good, null, 'up-sig'], 'chữ ký của người khác': [good, sigOf(good, '0.10.0', theirs), 'up-sig'], 'sửa một bit': [flip, sigOf(good, '0.10.0'), 'up-sig'], 'chữ ký rác': [good, '!!', 'up-sig'],
    'chữ ký thật của bản cũ': [other, sigOf(other, '0.9.5'), 'up-sig'], 'chữ ký thật của gói hệ khác': [good, sigOf(good, '0.10.0', ours, 'DeskPocket-khác.zip'), 'up-sig'],
    'ký đúng mà số bản trong gói khác thẻ': [other, sigOf(other, '0.10.0'), 'up-version'], 'ký đúng mà bên trong là bản khác': [lie, sigOf(lie, '0.10.0'), 'up-version'], 'ký đúng mà không phải zip': [junk, sigOf(junk, '0.10.0'), 'get-unpack'],
    'thiếu file': [null, sigOf(good, '0.10.0'), 'get-none'], 'đứt giữa chừng': [(r) => { r.writeHead(200, { 'content-length': good.length }); r.write(half); setTimeout(() => r.destroy(), 20); }, sigOf(good, '0.10.0'), 'get-net'],
  };
  for (const [name, [zip, sig, code]] of Object.entries(cases)) {
    serve('0.10.0', zip ?? good, sig); if (!zip) delete files[`/download/v0.10.0/${PACK}`]; const d = daemon(), m = await d.load();
    assert.equal(m.state, 'failed', name); assert.equal(m.code, code, name); assert.ok(GET_CODES.includes(m.code)); assert.deepEqual(d.left, [], name); d.clean();
    if (name === 'thiếu chữ ký') assert.ok(!hits.some((u) => u.endsWith('.zip')), 'không có chữ ký thì không tải gói');
    if (name === 'đứt giữa chừng') { serve('0.10.0', good); await d.send('update-get'); await d.until(() => d.left.length); assert.deepEqual(d.left, [75, '0.10.0'], 'thử lại được'); }
  }
});

test('bản mới không chạy được, trông coi đã quay về: nói ra, không tự cài lại', async () => {
  serve('0.10.0', good); const d = daemon(); d.up.back('0.10.0'); assert.equal(d.up.view().state, 'back'); await d.up.check(); assert.deepEqual(hits, []); await d.send('update-later'); assert.equal(d.up.view(), null);
});

test('bản zip nhẹ: mời chuyển kể cả khi cùng số bản; cài vào chỗ cố định rồi mới tắt, và mở từ đó', async () => {
  serve('0.9.0', zipOf('0.9.0')); const d = daemon('zip'); assert.equal(d.up.kind, 'zip'); await d.load(); assert.equal(d.said[0].move, true);
  assert.deepEqual(d.left, [0, '0.9.0']); assert.deepEqual(d.opened, [d.base]); assert.equal(currentOf(d.base), '0.9.0');
  const e = daemon('zip', { pack: null }); await e.up.check(); assert.deepEqual(e.said, [], 'nền tảng không có gói: không mời');
  serve('0.9.0', zipOf('0.9.0')); const f = daemon('zip'); write(path.join(f.base, 'versions', '0.12.0'), { ...inside('0.12.0'), [NODE]: 'node' }); write(f.base, { current: '0.12.0' }); await f.load(); assert.equal(currentOf(f.base), '0.12.0', 'chỗ cài đã có bản mới hơn: không hạ');
});
