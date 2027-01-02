// Lời nhắc về sandbox trên Linux (daemon/sandbox.js) với lệnh giả. Lớp chặn thật của Ubuntu không dựng được ở đây: cần sudo.
import { WIN } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkSandbox } from '../sandbox.js';

const ok = { missing: false, ok: true, err: '' }, gone = { missing: true, ok: false, err: '' };
/** @param {Record<string, any>} o kết quả theo tên lệnh; `thử`: lần thử namespace */
const say = (o, platform = 'linux') => { const seen = []; const r = checkSandbox(/** @type {any} */ (platform), (c) => { const k = c.length > 3 ? 'thử' : c[0]; seen.push(k); return o[k] ?? ok; }); return [r, seen.length]; };

test('đủ thì thôi; thiếu gói hay bị chặn thì nói đúng cái nào', () => {
  assert.deepEqual(say({}), [null, 3]); assert.equal(say({ bwrap: gone })[0], 'missing'); assert.equal(say({ socat: gone })[0], 'missing');
  for (const err of ['unshare: write failed /proc/self/uid_map: Operation not permitted', 'bwrap: setting up uid map: Permission denied', 'bwrap: No permissions to create a new namespace, likely because the kernel does not allow non-privileged user namespaces.']) assert.equal(say({ thử: { missing: false, ok: false, err } })[0], 'blocked');
  assert.equal(say({ thử: { missing: false, ok: false, err: 'bwrap: execvp unshare: No such file or directory' } })[0], null, 'hỏng vì lý do khác: không kết luận');
  for (const p of ['win32', 'darwin']) assert.deepEqual(say({ bwrap: gone }, p), [null, 0], `${p}: không chạy gì`);
});
test('máy không dùng tiếng Anh: vẫn đọc được lỗi của hệ điều hành', { skip: WIN }, () => {
  const dir = fs.mkdtempSync(path.join(os.homedir(), 'bin-')), was = { PATH: process.env.PATH, LC_ALL: process.env.LC_ALL };
  fs.writeFileSync(path.join(dir, 'socat'), '#!/bin/sh\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'bwrap'), '#!/bin/sh\n[ "$1" = --version ] && exit 0\n[ "$LC_ALL" = C ] && echo "unshare: Operation not permitted" >&2 || echo "unshare: Thao tác không được phép" >&2\nexit 1\n', { mode: 0o755 });
  try { process.env.PATH = `${dir}:${was.PATH}`; process.env.LC_ALL = 'vi_VN.UTF-8'; assert.equal(checkSandbox('linux'), 'blocked'); }
  finally { process.env.PATH = was.PATH; if (was.LC_ALL === undefined) delete process.env.LC_ALL; else process.env.LC_ALL = was.LC_ALL; }
});
