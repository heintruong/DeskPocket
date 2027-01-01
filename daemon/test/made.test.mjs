// File card tạo ra để xem: ba hàm thuần và chỗ trên đĩa. Bảng: docs/plans/2026-12-28-xem-moi-file.md.
import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signature, madeKind, byteRange, placeOf, openMade, revealCommand } from '../made.js';
import { png, avif, pad } from './fixtures/files.mjs';

const kind = (b, name = 'x') => { const k = signature(b, name); return `${k.kind} ${k.mime}`; };
const OTHER = 'other application/octet-stream';

test('loại file theo 32 byte đầu', () => {
  const riff = t => pad('RIFF\x10\0\0\0' + t), ftyp = b => pad('\0\0\0\x20ftyp' + b);
  for (const [what, b, want] of [
    ['PNG', png(1, 1), 'image image/png'], ['JPEG', pad('\xff\xd8\xff\xe0'), 'image image/jpeg'], ['GIF', pad('GIF89a'), 'image image/gif'], ['WebP', riff('WEBPVP8 '), 'image image/webp'],
    ['avif', ftyp('avif'), 'image image/avif'], ['avis', ftyp('avis'), 'image image/avif'], ['M4A', ftyp('M4A '), 'audio audio/mp4'], ['MOV', ftyp('qt  '), 'video video/quicktime'], ['MP4', ftyp('isom'), 'video video/mp4'],
    ['WebM', pad('\x1a\x45\xdf\xa3'), 'video video/webm'], ['PDF', pad('%PDF-1.7'), 'pdf application/pdf'],
    ['ID3', pad('ID3\x04'), 'audio audio/mpeg'], ['FF Fx', pad('\xff\xfb\x90'), 'audio audio/mpeg'], ['FF Ex', pad('\xff\xe3\x90'), 'audio audio/mpeg'],
    ['WAV', riff('WAVEfmt '), 'audio audio/wav'], ['OGG', pad('OggS'), 'audio audio/ogg'], ['FLAC', pad('fLaC'), 'audio audio/flac'],
    ['AVI', riff('AVI LIST'), OTHER], ['trống', Buffer.alloc(0), OTHER], ['PNG cụt', png(1, 1).subarray(0, 11), OTHER], ['zip', pad('PK\x03\x04'), OTHER],
    ['chữ UTF-16 (`>` của PowerShell)', Buffer.from('\ufeffmột hai ba bốn', 'utf16le'), OTHER], ['toàn FF', Buffer.alloc(32, 0xff), OTHER],
  ]) assert.equal(kind(b), want, what);
});

test('SVG: phải vừa là chữ mở đầu đúng, vừa có đuôi .svg; tên của loại khác không có nghĩa gì', () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), xml = Buffer.from('\ufeff<?xml version="1.0"?>\n<svg/>'), html = Buffer.from('<!doctype html><script>alert(1)</script>');
  for (const b of [svg, xml]) assert.deepEqual([kind(b, 'a.svg'), kind(b, 'A.SVG'), kind(b, 'a.txt'), kind(b, 'a.svg.html')], ['image image/svg+xml', 'image image/svg+xml', OTHER, OTHER]);
  assert.deepEqual([kind(html, 'anh.png'), kind(html, 'anh.svg'), kind(png(1, 1), 'a.html')], [OTHER, OTHER, 'image image/png']);
});

test('ảnh quá 40 triệu điểm ảnh, hay không đọc được kích thước: không xem được', () => {
  const of = (b, n = 'x') => madeKind(b, n).kind;
  assert.deepEqual([of(png(8000, 5000)), of(png(8000, 5001)), of(png(0, 5)), of(pad('\x89PNG\r\n\x1a\n'))], ['image', 'other', 'other', 'other']);
  assert.deepEqual([of(avif(8000, 5000)), of(avif(8000, 5001)), of(avif(64, 64, [60000, 60000])), of(pad('\0\0\0\x20ftypavif'))], ['image', 'other', 'other', 'other'], 'AVIF: hộp lớn nhất');
  assert.deepEqual([of(Buffer.from('<svg width="99999999"/>'), 'a.svg'), of(pad('%PDF-1.4')), of(pad('OggS'))], ['image', 'pdf', 'audio'], 'loại khác không có điểm ảnh để đếm');
});

test('Range, file 1000 byte', () => {
  for (const [h, want] of [[undefined, null], ['bytes=0-', [0, 999]], ['bytes=100-199', [100, 199]], ['bytes=900-5000', [900, 999]], ['bytes=-100', [900, 999]], ['bytes=-5000', [0, 999]], ['bytes=999-', [999, 999]],
    ['bytes=1000-', 'none'], ['bytes=-0', 'none'], ['bytes=5-2', null], ['bytes=a-b', null], ['bytes=0-1,5-6', null], ['bytes=-', null], ['items=0-1', null], ['', null]]) {
    const r = byteRange(h, 1000);
    assert.deepEqual(r && r !== 'none' ? [r.start, r.end] : r, want, String(h));
  }
});

test('chỗ trên đĩa: không ra ngoài, không qua symlink; tên có dấu cách, dấu tiếng Việt, `~`, dấu phẩy thì được', t => {
  const top = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-made-'))), dir = path.join(top, 'dự án'), out = path.join(top, 'ngoài');
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  for (const d of [path.join(dir, 'biểu đồ'), out]) fs.mkdirSync(d, { recursive: true });
  for (const f of ['biểu đồ/doanh thu, quý 1.png', '~nháp.png']) { fs.writeFileSync(path.join(dir, f), png(2, 3)); assert.equal(placeOf(dir, f), path.join(dir, f)); }
  fs.writeFileSync(path.join(out, 'x.png'), png(2, 3));
  fs.symlinkSync(out, path.join(dir, 'ra'), 'junction'); fs.symlinkSync(path.join(dir, 'biểu đồ'), path.join(dir, 'trong'), 'junction');
  for (const f of ['../ngoài/x.png', 'biểu đồ/../~nháp.png', path.join(out, 'x.png'), 'ra/x.png', 'trong/doanh thu, quý 1.png']) assert.equal(placeOf(dir, f), null, f);
  assert.deepEqual([openMade(path.join(dir, 'không có')), openMade(dir)], [null, null]);
  const f = openMade(path.join(dir, '~nháp.png')); fs.closeSync(f.fd);
  assert.deepEqual([f.kind, f.mime, f.size, Number.isInteger(f.at)], ['image', 'image/png', png(2, 3).length, true]);
});

test('lệnh chỉ ra file trong thư mục, từng hệ điều hành', t => {
  const was = process.env.SystemRoot; process.env.SystemRoot = 'C:\\Windows';
  t.after(() => { if (was === undefined) delete process.env.SystemRoot; else process.env.SystemRoot = was; });
  assert.deepEqual(revealCommand('/dự án/a b.zip', 'darwin'), ['open', ['-R', '/dự án/a b.zip'], { stdio: 'ignore' }]);
  assert.deepEqual(revealCommand('C:\\dự án\\a, b.zip', 'win32'), ['C:\\Windows\\explorer.exe', ['/select,"C:\\dự án\\a, b.zip"'], { stdio: 'ignore', windowsVerbatimArguments: true }]);
  assert.deepEqual(revealCommand(path.resolve('/x/a b.zip'), 'linux'), ['xdg-open', [path.resolve('/x')], { stdio: 'ignore' }]);
});
