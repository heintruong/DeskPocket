// Lời nhắc về sandbox trên Linux (daemon/sandbox.js) với lệnh giả. Lớp chặn thật của Ubuntu không dựng được ở đây: cần sudo.
import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSandbox } from '../sandbox.js';

const ok = { missing: false, ok: true, err: '' }, gone = { missing: true, ok: false, err: '' };
/** @param {Record<string, any>} o kết quả theo tên lệnh; `thử`: lần thử namespace */
const say = (o, platform = 'linux') => { const seen = []; const r = checkSandbox(/** @type {any} */ (platform), (c) => { const k = c.length > 3 ? 'thử' : c[0]; seen.push(k); return o[k] ?? ok; }); return [r, seen.length]; };

test('đủ thì thôi; thiếu gói hay bị chặn thì nói đúng cái nào', () => {
  assert.deepEqual(say({}), [null, 3]); assert.equal(say({ bwrap: gone })[0], 'missing'); assert.equal(say({ socat: gone })[0], 'missing');
  for (const err of ['unshare: write failed /proc/self/uid_map: Operation not permitted', 'bwrap: setting up uid map: Permission denied']) assert.equal(say({ thử: { missing: false, ok: false, err } })[0], 'blocked');
  assert.equal(say({ thử: { missing: false, ok: false, err: 'bwrap: execvp unshare: No such file or directory' } })[0], null, 'hỏng vì lý do khác: không kết luận');
  for (const p of ['win32', 'darwin']) assert.deepEqual(say({ bwrap: gone }, p), [null, 0], `${p}: không chạy gì`);
});
