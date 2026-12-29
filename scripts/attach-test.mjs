#!/usr/bin/env node
// Checks the files that go along with a question (src/attach.js, fileKind in src/wire.js): node scripts/attach-test.mjs
import assert from 'node:assert/strict';
import { MAX_FILE, MAX_OTHER, MAX_ATTS, ATT_CODES, fileKind } from '../src/wire.js';
import { SAY, admit, pasted, add, fresh, forget, uploading } from '../src/attach.js';

const MB = 1024 * 1024, bytes = (...b) => Uint8Array.from(b), text = s => new TextEncoder().encode(s);
{ // loại theo nội dung, không theo tên
  const kinds = [
    [bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0), 'image/png'], [bytes(0xff, 0xd8, 0xff, 0xe0), 'image/jpeg'], [text('GIF89a'), 'image/gif'],
    [text('RIFF1234WEBPVP8 '), 'image/webp'], [text('%PDF-1.7'), 'application/pdf'], [text('chữ có dấu'), 'text/plain'], [text('<svg/>'), 'text/plain'], [text('RIFF1234WAVE'), 'text/plain'],
    [bytes(), null], ...[bytes(0x50, 0x4b, 3, 4, 0, 0), bytes(0xff, 0xfe, 0x61, 0x62), text('a\0b'), bytes(0x89, 0x50, 0x4e)].map(b => [b, 'application/octet-stream']),
  ];
  for (const [b, mime] of kinds) assert.equal(fileKind(b)?.mime ?? null, mime, String(mime));
  assert.deepEqual([kinds[0][0], kinds[4][0], kinds[5][0]].map(b => fileKind(b).kind), ['image', 'pdf', 'text']);
}
{ // giới hạn: đúng mức thì nhận, vượt thì bỏ đúng file vượt
  const f = (size, kind = 'text') => ({ size, kind }), z = size => f(size, 'other');
  assert.deepEqual(admit([], [f(MAX_FILE), f(MAX_FILE + 1), f(1)]), { ok: [f(MAX_FILE), f(1)], why: ['att-too-big'] });
  assert.deepEqual(admit([], [z(MAX_OTHER), z(MAX_OTHER + 1)], true), { ok: [z(MAX_OTHER)], why: ['att-huge'] });
  assert.deepEqual(admit([], [f(1), z(1)], false), { ok: [f(1)], why: ['att-folder'] }, 'không thư mục: chỉ loại đọc thẳng');
  assert.deepEqual(admit([], Array.from({ length: 5 }, () => z(MAX_OTHER)), true).why, ['att-card']);
  assert.deepEqual(admit([z(MAX_OTHER)], [f(MAX_FILE)], true).why, [], 'loại khác không tính vào 20 MB');
  assert.deepEqual(admit([], [{ size: MAX_FILE + 1 }], false).why, [], 'chưa đọc thì chưa biết loại');
  assert.deepEqual(admit([], Array.from({ length: MAX_ATTS + 2 }, () => f(1))).why, ['att-many']);
  assert.equal(admit([f(1)], Array.from({ length: MAX_ATTS }, () => f(1))).ok.length, MAX_ATTS - 1);
  const r = admit([f(5 * MB), f(5 * MB)], [f(5 * MB), f(4 * MB), f(2 * MB), f(MB)]);
  assert.deepEqual([r.ok.map(x => x.size / MB), r.why], [[5, 4, 1], ['att-sum']], 'file nhỏ hơn đứng sau vẫn vừa');
}
{ // dán: ảnh chụp thì lấy, chữ kèm ảnh của chính nó (Excel, Word) thì là chữ
  const clip = (files, t = '') => ({ files, getData: () => t }), a = { name: 'a.png' }, b = { name: 'b.md' };
  assert.deepEqual([pasted(clip([a])), pasted(clip([a, b], 'a.png\nb.md')), pasted(clip([a], 'Doanh thu\t12')), pasted(clip([], 'chữ')), pasted(null)], [[a], [a, b], [], [], []]);
}
for (const c of [...ATT_CODES, 'compact-none', 'compact-files', 'desk-command']) assert.ok(SAY[c], `thiếu lời cho ${c}`);

const file = (name, data) => new File([data], name);
{ // đính: mờ khi đang tải, file hỏng rời ô kèm một lời báo, gỡ giữa chừng thì không quay lại
  const to = {}, said = []; let draws = 0, let1;
  const opt = { folder: false, on: 'claude', draw: () => draws++, say: t => said.push(t), upload: (f, on) => f.name === 'cham.md' ? new Promise(r => { let1 = r; }) : f.name === 'day.md' ? Promise.reject(new Error(SAY['att-full'])) : Promise.resolve({ id: 'id-' + f.name + '-' + on }) };
  const p = add(to, [file('a.md', 'a'), file('trong.md', ''), file('x.zip', bytes(0x50, 0x4b, 0, 1)), file('day.md', 'd'), file('cham.md', 'c'), { name: 'thu-muc', size: 96, arrayBuffer: () => Promise.reject(new DOMException('x', 'NotFoundError')) }], opt);
  assert.deepEqual([to.atts.length, uploading(to.atts), draws], [6, true, 1]);
  while (!let1) await new Promise(r => setTimeout(r));
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(to.atts.map(a => [a.name, a.kind, a.id, a.up]), [['a.md', 'text', 'id-a.md-claude', false], ['cham.md', 'text', null, true]]);
  to.atts = to.atts.filter(a => a.name !== 'cham.md'); let1({ id: 'x' }); await p;
  assert.deepEqual([to.atts.map(a => a.name), uploading(to.atts), said.length], [['a.md'], false, 1]);
  for (const c of ['att-empty', 'att-folder', 'att-full', 'att-read']) assert.ok(said[0].includes(SAY[c]), c);
}
{ // loại khác ở card có thư mục: nhận, có tiến độ khi đang tải; chữ quá 5 MB thì không
  const to = {}, said = [], seen = [];
  await add(to, [file('a.docx', bytes(0x50, 0x4b, 0, 1)), file('dai.txt', 'x'.repeat(MAX_FILE + 1)), { name: 'to.iso', size: MAX_OTHER + 1 }], { folder: true, on: 'claude', say: t => said.push(t),
    draw: () => seen.push(to.atts[0]?.pct), upload: async (f, on, tick) => { tick(.5); tick(.504); await 0; return { id: 'z' }; } });
  assert.deepEqual([to.atts.map(a => [a.name, a.kind, a.id, a.up, a.pct]), said], [[['a.docx', 'other', 'z', false, null]], [SAY['att-huge'] + ' · ' + SAY['att-too-big']]], 'một lời báo cho mọi file bị bỏ');
  assert.equal(seen.filter((p, i) => p === 50 && seen[i - 1] !== 50).length, 1);
}
{ // tải lại khi daemon không còn giữ: chưa có id, sang bàn khác, quá hạn, hoặc Claude đã đọc
  const now = Date.now(), a = o => ({ id: 'i', on: 'claude', at: now, file: 'f', ...o }), ups = [], up = async (f, on) => { ups.push(on); return { id: 'mới' }; };
  assert.equal(fresh([], 'claude', up), null);
  assert.equal(fresh([a()], 'claude', up), null, 'còn hạn thì gửi ngay');
  const l = [a(), a({ id: null }), a({ at: now - 9.5 * 60_000 })]; await fresh(l, 'claude', up);
  assert.deepEqual([l.map(x => x.id), ups.length], [['i', 'mới', 'mới'], 2]);
  await fresh(l, 'claude-b', up); assert.deepEqual([ups.length, l.map(x => x.on)], [5, ['claude-b', 'claude-b', 'claude-b']]);
  forget(l); await fresh(l, 'claude-b', up); assert.equal(ups.length, 8);
  await assert.rejects(fresh([a({ id: null })], 'claude', () => Promise.reject(new Error('mất mạng'))), /mất mạng/);
}
console.log('attach: ok');
