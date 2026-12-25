#!/usr/bin/env node
// Cài DeskPocket, hoặc cập nhật sau khi lấy bản mới: node scripts/setup.mjs. Chạy lại lúc nào cũng được.
// `--if-needed` (scripts/start.mjs gọi): đã cài đúng bản thì thôi. Chỉ lo Node và thư viện. Máy chưa có agent hay chưa đăng nhập thì app tự nói, ở chỗ tab. Hướng dẫn cho người dùng: docs/CAI-DAT.md.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const NODE = 24; // bản cũ nhất đã chạy thử
if (parseInt(process.versions.node) < NODE) {
  console.error(`✕ Máy đang có Node ${process.versions.node}, DeskPocket cần Node ${NODE} trở lên. Tải ở https://nodejs.org rồi mở cửa sổ mới và chạy lại.`);
  process.exit(1);
}
const auto = process.argv.includes('--if-needed'), read = f => JSON.parse(readFileSync(new URL('../daemon/' + f, import.meta.url), 'utf8'));
const installed = () => { try { return Object.entries(read('package.json').dependencies).every(([n, v]) => read(`node_modules/${n}/package.json`).version === v); } catch { return false; } };
if (auto && installed()) process.exit(0);
console.log(`✓ Node ${process.versions.node}\n… Đang cài thư viện, lần đầu mất vài phút`);
// Qua shell vì npm trên Windows là file .cmd. --no-save: đúng bản trong package-lock.json và không sửa file đó, để lần git pull sau không vướng
const npm = spawnSync('npm install --no-save --no-audit --no-fund --include=optional', { cwd: fileURLToPath(new URL('../daemon', import.meta.url)), shell: true, stdio: 'inherit' });
if (npm.status !== 0) {
  console.error('✕ Chưa cài được thư viện (lỗi của npm ở trên). Hãy xem lại mạng rồi chạy lại lệnh này.');
  process.exit(1);
}
console.log(auto ? '✓ Thư viện\n' : `✓ Thư viện

Chạy DeskPocket:  node daemon/server.js   (đang chạy sẵn thì tắt rồi mở lại)
Mở:               http://localhost:5180
Xem bản mẫu:      http://localhost:5180/?mock   (không cần Claude)`);
