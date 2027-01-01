#!/usr/bin/env node
// Dựng các file của một bản phát hành từ commit đang đứng: docs/ARCHITECTURE.md mục 11.
//   node scripts/pack.mjs <thư mục ra> [--key <khóa bí mật Ed25519, PEM>]
// Ra: DeskPocket.zip (dạng nhẹ, người dùng tự có Node; bản 0.3.0 chỉ nhận được dạng này), DeskPocket-windows-x64.zip (kèm Node), và `.sig` của nó khi có khóa. Cần git, npm, mạng.
import { spawnSync } from 'node:child_process';
import { createHash, createPrivateKey, sign, verify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchFile } from '../daemon/download.js';
import { KEY } from '../daemon/release-key.js';
import { unzip } from '../daemon/unzip.js';
import { signed } from '../daemon/updates.js';
import { APP } from './launch.mjs';

// Node đi kèm. Đổi bản: lấy mã SHA-256 ở https://nodejs.org/dist/v<bản>/SHASUMS256.txt
const NODE = '26.15.1';
const PACKS = { 'DeskPocket-windows-x64.zip': { file: `node-v${NODE}-win-x64`, sha256: 'd2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e', node: 'node.exe', start: 'DeskPocket.cmd' } };
const EMPTY = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'; // cây rỗng của git: `git archive` chỉ còn các file thêm vào
/** Phần của repo nằm trong gói. Không có bài test, tài liệu, và file khởi động của các dạng khác. */
export const INSIDE = ['index.html', 'src', 'assets', 'extension', 'daemon', 'scripts/start.mjs', 'scripts/keeper.mjs', 'scripts/launch.mjs', 'scripts/DeskPocket.cmd', ':!daemon/test'];

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { cwd: root, maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'inherit'], ...o }); if (r.status !== 0) throw new Error(`${cmd} ${args[0]}: ${r.error?.message ?? `mã ${r.status}`}`); return r.stdout; };

if (import.meta.main) {
  const args = process.argv.slice(2), k = args.indexOf('--key'), key = k < 0 ? null : createPrivateKey(fs.readFileSync(args.splice(k, 2)[1])), out = path.resolve(args[0] ?? 'dist');
  const version = JSON.parse(run('git', ['show', 'HEAD:daemon/package.json'])).version, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-pack-'));
  fs.mkdirSync(out, { recursive: true });
  try {
    if (/(^|\n)([^\n]*\/)?node_modules\//.test(run('git', ['ls-tree', '-r', '--name-only', 'HEAD']).toString())) throw new Error('commit này có node_modules: bản 0.3.0 không cập nhật được lên zip như vậy');
    run('git', ['archive', '--format=zip', '--prefix=DeskPocket/', '-o', path.join(out, 'DeskPocket.zip'), 'HEAD']);

    const app = path.join(tmp, 'app'); fs.mkdirSync(app);
    run('tar', ['-xf', '-'], { cwd: app, input: run('git', ['archive', 'HEAD', ...INSIDE]) });
    // Chỉ thư viện chạy được ở mọi máy. Claude Code là gói tùy chọn của SDK, app tự tải ở lần chạy đầu
    run('npm', ['ci', '--omit=optional', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: path.join(app, 'daemon'), shell: process.platform === 'win32' });
    const odd = fs.readdirSync(app, { recursive: true }).find(f => /[^\x20-\x7e]/.test(f)); if (odd) throw new Error(`tên file chỉ được dùng chữ không dấu, vì tar của Windows bung sai chữ: ${odd}`);
    run('tar', ['-czf', path.join(tmp, APP), ...fs.readdirSync(app)], { cwd: app, env: { ...process.env, COPYFILE_DISABLE: '1' } });
    fs.writeFileSync(path.join(tmp, 'version'), version);
    for (const [name, p] of Object.entries(PACKS)) {
      const got = path.join(out, `node-${NODE}`, p.file + '.zip'), bin = fs.mkdtempSync(path.join(tmp, 'node-')); fs.mkdirSync(path.dirname(got), { recursive: true });
      const sum = () => createHash('sha256').update(fs.readFileSync(got)).digest('hex');
      if (!fs.existsSync(got) || sum() !== p.sha256) { fs.rmSync(got, { force: true }); console.log(`… Tải ${p.file}`); await fetchFile(`https://nodejs.org/dist/v${NODE}/${p.file}.zip`, got, { algo: 'sha256' }); }
      if (sum() !== p.sha256) throw new Error(`${got} không đúng mã SHA-256`);
      const [exe, license] = [`${p.file}/${p.node}`, `${p.file}/LICENSE`], from = unzip(fs.readFileSync(got), [exe, license]), node = path.join(bin, p.node), note = path.join(bin, 'LICENSE-node.txt'); // giấy phép của Node đòi đi kèm
      fs.writeFileSync(node, /** @type {any} */ (from.get(exe))); fs.writeFileSync(note, /** @type {any} */ (from.get(license)));
      const zip = path.join(out, name);
      run('git', ['archive', '--format=zip', '--prefix=DeskPocket/', ...[path.join(root, 'scripts', p.start), path.join(root, 'scripts', 'launch.mjs'), node, note, path.join(tmp, APP), path.join(tmp, 'version')].map(f => `--add-file=${f}`), '-o', zip, EMPTY]);
      if (key) {
        const what = signed(name, version, createHash('sha512').update(fs.readFileSync(zip)).digest()), sig = sign(null, what, key);
        if (KEY && !verify(null, what, KEY, sig)) throw new Error('khóa này không khớp với khóa công khai trong daemon/release-key.js: ký bằng nó thì mọi máy từ chối bản này');
        fs.writeFileSync(zip + '.sig', sig.toString('base64'));
      }
    }
    for (const f of fs.readdirSync(out, { withFileTypes: true })) if (f.isFile()) console.log(`✓ ${f.name}  ${(fs.statSync(path.join(out, f.name)).size / 1e6).toFixed(1)} MB`);
    if (!key) console.log('Chưa ký: app sẽ không nhận gói này làm bản cập nhật. Ký bằng --key.');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
