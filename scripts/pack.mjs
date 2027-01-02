#!/usr/bin/env node
// Dựng các file của một bản phát hành từ commit đang đứng: docs/ARCHITECTURE.md mục 11.
//   node scripts/pack.mjs <thư mục ra> [--key <khóa bí mật Ed25519, PEM>]
// Ra: DeskPocket.zip (dạng nhẹ, người dùng tự có Node; bản 0.3.0 chỉ nhận được dạng này), ba gói kèm Node cho Windows x64, macOS Apple silicon, Linux x64, và `.sig` của từng gói khi có khóa. Cần git, npm, tar, mạng. Máy nào cũng dựng được cả ba.
import { spawnSync } from 'node:child_process';
import { createHash, createPrivateKey, sign, verify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchFile } from '../daemon/download.js';
import { KEY } from '../daemon/release-key.js';
import { unzip } from '../daemon/unzip.js';
import { inside, signed } from '../daemon/updates.js';
import { APP } from './launch.mjs';

// Node đi kèm. Đổi bản: lấy mã SHA-256 ở https://nodejs.org/dist/v<bản>/SHASUMS256.txt
const NODE = '26.15.1';
const PACKS = {
  'DeskPocket-windows-x64.zip': { file: `node-v${NODE}-win-x64`, sha256: 'd2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e', node: 'node.exe', start: 'DeskPocket.cmd' },
  'DeskPocket-macos-arm64.zip': { file: `node-v${NODE}-darwin-arm64`, sha256: '61736b6519adcc3142aba5a7cffe0763cd750f96b58a27ea4c95f109d9fe6515', node: 'node', start: null },
  'DeskPocket-linux-x64.zip': { file: `node-v${NODE}-linux-x64`, sha256: '1866b4e5a0116e006cdffd40c32980429760613406df18fa5e8900efd0a662cd', node: 'node', start: 'DeskPocket.sh' },
};
/** `.app` của macOS. Chạy nền, không có cửa sổ riêng nên không hiện ở Dock (LSUIElement). @param {string} v */
const plist = v => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
${Object.entries({ CFBundleName: 'DeskPocket', CFBundleDisplayName: 'DeskPocket', CFBundleIdentifier: 'app.deskpocket', CFBundleExecutable: 'DeskPocket', CFBundleIconFile: 'icon', CFBundlePackageType: 'APPL', CFBundleInfoDictionaryVersion: '6.0', CFBundleShortVersionString: v, CFBundleVersion: v, LSMinimumSystemVersion: '13.5' }).map(([k, x]) => `  <key>${k}</key><string>${x}</string>`).join('\n')}
  <key>LSUIElement</key><true/>
  <key>LSArchitecturePriority</key><array><string>arm64</string></array>
</dict></plist>
`;
/** File .icns từ các PNG: mỗi ảnh một khối `tên 4 chữ + cỡ + PNG`. */
const icns = parts => { const all = parts.map(([type, png]) => { const h = Buffer.alloc(8); h.write(type, 'latin1'); h.writeUInt32BE(png.length + 8, 4); return Buffer.concat([h, png]); }), h = Buffer.alloc(8); h.write('icns', 'latin1'); h.writeUInt32BE(all.reduce((n, b) => n + b.length, 8), 4); return Buffer.concat([h, ...all]); };
const EMPTY = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'; // cây rỗng của git: `git archive` chỉ còn các file thêm vào
/** Phần của repo nằm trong gói. Không có bài test, tài liệu, và file khởi động của các dạng khác. */
export const INSIDE = ['index.html', 'src', 'assets', 'extension', 'daemon', 'scripts/start.mjs', 'scripts/keeper.mjs', 'scripts/launch.mjs', 'scripts/remove.mjs', 'scripts/DeskPocket.cmd', 'scripts/DeskPocket.sh', ':!daemon/test'];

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
      const win = p.node === 'node.exe', file = p.file + (win ? '.zip' : '.tar.gz'), got = path.join(out, `node-${NODE}`, file), bin = fs.mkdtempSync(path.join(tmp, 'node-')); fs.mkdirSync(path.dirname(got), { recursive: true });
      const sum = () => createHash('sha256').update(fs.readFileSync(got)).digest('hex');
      if (!fs.existsSync(got) || sum() !== p.sha256) { fs.rmSync(got, { force: true }); console.log(`… Tải ${file}`); await fetchFile(`https://nodejs.org/dist/v${NODE}/${file}`, got, { algo: 'sha256' }); }
      if (sum() !== p.sha256) throw new Error(`${got} không đúng mã SHA-256`);
      const [exe, license] = [`${p.file}/${win ? '' : 'bin/'}${p.node}`, `${p.file}/LICENSE`], node = path.join(bin, p.node), note = path.join(bin, 'LICENSE-node.txt'); // giấy phép của Node đòi đi kèm
      const from = win ? unzip(fs.readFileSync(got), [exe, license]) : new Map([exe, license].map(f => [f, run('tar', ['-xzOf', '-', f], { input: fs.readFileSync(got) })]));
      fs.writeFileSync(node, /** @type {any} */ (from.get(exe)), { mode: 0o755 }); fs.writeFileSync(note, /** @type {any} */ (from.get(license)));
      const zip = path.join(out, name), script = f => { const to = path.join(bin, f === 'DeskPocket-macos.sh' ? 'DeskPocket' : f); fs.writeFileSync(to, run('git', ['show', `HEAD:scripts/${f}`]), { mode: 0o755 }); return to; };
      const put = (dir, ...files) => [`--prefix=${dir}`, ...files.map(f => `--add-file=${f}`)], parts = put(inside(name), ...(p.start ? [script(p.start)] : []), path.join(root, 'scripts', 'launch.mjs'), node, note, path.join(tmp, APP), path.join(tmp, 'version'));
      if (!p.start) { // macOS: cả gói là một DeskPocket.app
        const info = path.join(bin, 'Info.plist'), icon = path.join(bin, 'icon.icns'), png = n => fs.readFileSync(path.join(root, 'assets', n)); fs.writeFileSync(info, plist(version)); fs.writeFileSync(icon, icns([['ic08', png('icon.png')], ['ic09', png('icon-512.png')]]));
        parts.push(...put(inside(name), icon), ...put('DeskPocket.app/Contents/', info), ...put('DeskPocket.app/Contents/MacOS/', script('DeskPocket-macos.sh')));
      }
      run('git', ['archive', '--format=zip', ...parts, '-o', zip, EMPTY]);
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
