import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createChanges } from '../changes.js';
import { png } from './fixtures/files.mjs';

const tmps = [];
const tmp = () => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-ch-'))); tmps.push(d); return d; };
process.on('exit', () => tmps.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

/** Thư mục có sẵn `files`, và các việc mà Claude làm trong đó, theo đúng hình dạng kết quả tool của SDK. */
function desk(files = {}, dir = tmp()) {
  const at = f => path.join(dir, f), read = f => { try { return fs.readFileSync(at(f), 'utf8'); } catch { return null; } };
  const put = (f, s) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), s); };
  for (const [f, s] of Object.entries(files)) put(f, s);
  const card = () => {
    const ch = createChanges(dir);
    return { ch, list: () => ch.list(),
      write: async (f, s) => { await ch.look(); const old = read(f); put(f, s); return ch.note({ type: old === null ? 'create' : 'update', filePath: at(f), content: s, structuredPatch: [], originalFile: old }); },
      edit: async (f, a, b) => { await ch.look(); const old = read(f); put(f, old.replace(a, b)); return ch.note({ filePath: at(f), oldString: a, newString: b, originalFile: old, structuredPatch: [], userModified: false, replaceAll: false }); },
      bash: async fn => { await ch.start('b'); fn(at); await ch.ended('b'); },
    };
  };
  return { dir, at, read, put, card, ...card() };
}
const show = l => l.map(f => [f.path, f.status, f.add, f.del, f.via, f.hidden].filter(x => x !== undefined).join(' '));
const marked = f => f.lines.filter(l => l.k !== ' ').map(l => l.k + l.t);

test('hai lần sửa một file: một diff gộp từ trước lần đầu tới bây giờ', async () => {
  const d = desk({ 'a.txt': 'một\nhai\nba\n' });
  await d.edit('a.txt', 'hai', 'HAI'); await d.edit('a.txt', 'ba', 'BA');
  const l = await d.list();
  assert.deepEqual(show(l), ['a.txt modified 2 2']);
  assert.deepEqual(marked(l[0]), ['-hai', '-ba', '+HAI', '+BA']);
});

test('sửa rồi trả lại như cũ, tạo rồi xóa: biến khỏi danh sách', async () => {
  const d = desk({ 'a.txt': 'một\n' });
  await d.edit('a.txt', 'một', 'hai'); assert.equal((await d.list()).length, 1);
  await d.edit('a.txt', 'hai', 'một');
  await d.write('b.txt', 'x'); await d.bash(at => fs.rmSync(at('b.txt')));
  assert.deepEqual(await d.list(), []);
});

test('Bash: mv thành một file xóa, một file thêm; sửa thì chỉ biết tên; file đã sửa bằng Edit thì vẫn có bản cũ', async () => {
  const d = desk({ 'a.txt': 'x\ny\n', 'b.txt': 'cũ', 'c.txt': 'một\n' });
  await d.edit('c.txt', 'một', 'hai');
  await d.bash(at => { fs.renameSync(at('a.txt'), at('z.txt')); fs.writeFileSync(at('b.txt'), 'mới hơn'); fs.writeFileSync(at('c.txt'), 'ba\n'); });
  const l = await d.list();
  assert.deepEqual(show(l), ['a.txt deleted bash', 'b.txt modified bash', 'c.txt modified 1 1 bash', 'z.txt added 2 0 bash']);
  assert.deepEqual(marked(l[2]), ['-một', '+ba']);
  assert.deepEqual([l[0].lines, l[1].lines], [[], []]);
});

test('Bash đổi rồi Edit cùng file: không quên phần đổi qua lệnh', async () => {
  const d = desk({ 'a.txt': 'một\n' });
  await d.bash(at => fs.writeFileSync(at('a.txt'), 'hai hai\n')); await d.edit('a.txt', 'hai hai', 'ba');
  assert.deepEqual(show(await d.list()), ['a.txt modified bash']);
});

test('hai card cùng thư mục: mỗi card chỉ thấy việc của mình, kể cả trên cùng một file', async () => {
  const d = desk({ 'a.txt': '1\n2\n3\n4\n5\n6\n7\n8\n9\n', 'b.txt': 'b\n' }), A = d.card(), B = d.card();
  await A.edit('a.txt', '1', 'A1'); await A.bash(() => {}); await A.list(); A.ch.end();
  await B.edit('a.txt', '5', 'B5'); await B.edit('b.txt', 'b', 'bb'); await B.bash(at => fs.writeFileSync(at('moi.txt'), 'x')); await B.list(); B.ch.end();
  assert.deepEqual((await A.list()).map(marked), [['-1', '+A1']]); // hỏi thêm một lượt không sửa gì
  await A.bash(() => {}); await A.edit('a.txt', '9', 'A9');
  const a = await A.list(), b = await B.list();
  assert.deepEqual(show(a), ['a.txt modified 2 2']);
  assert.deepEqual(marked(a[0]), ['-1', '+A1', '-9', '+A9']);
  assert.deepEqual(show(b), ['a.txt modified 1 1', 'b.txt modified 1 1', 'moi.txt added 1 0 bash']);
  assert.deepEqual(marked(b[0]), ['-5', '+B5']);
});

test('file người dùng hay card khác đổi khi card này không giữ thư mục: không tính', async () => {
  const d = desk({ 'a.txt': 'một\n', 'b.txt': 'x' });
  await d.bash(() => {}); await d.list(); d.ch.end();
  fs.writeFileSync(d.at('b.txt'), 'người khác');
  assert.deepEqual(await d.list(), []);
  await d.bash(() => {}); assert.deepEqual(await d.list(), []);
});

test('file lớn, nhị phân: chỉ tên và lý do', async () => {
  const d = desk({ 'a.bin': 'x' });
  await d.write('to.txt', 'x'.repeat(200 * 1024 + 1)); await d.edit('a.bin', 'x', 'a\0b');
  await d.ch.note({ type: 'update', filePath: d.at('a.bin'), content: '', structuredPatch: [], originalFile: null });
  assert.deepEqual(show(await d.list()), ['a.bin modified nhiphan', 'to.txt added lon']);
});

test('20.000 dòng khác hẳn nhau: dưới 1 giây, coi như file lớn; khác vài dòng thì vẫn so được', async () => {
  const lines = (p, n = 20000) => Array.from({ length: n }, (_, i) => p + i % 9).join('\n');
  const d = desk({ 'a.txt': lines('a'), 'b.txt': lines('b') + '\nhết' });
  await d.write('a.txt', lines('c')); await d.edit('b.txt', 'hết', 'xong');
  const t = Date.now(), l = await d.list();
  assert.ok(Date.now() - t < 1000);
  assert.deepEqual(show(l), ['a.txt modified lon', 'b.txt modified 1 1']);
  assert.ok(l[1].lines.length < 12);
});

test('mỗi khối giữ 3 dòng quanh chỗ đổi, đầu khối ghi số dòng', async () => {
  const d = desk({ 'a.txt': Array.from({ length: 30 }, (_, i) => 'd' + (i + 1)).join('\n') });
  await d.edit('a.txt', 'd5\n', 'D5\n'); await d.edit('a.txt', 'd25\n', 'D25\n');
  const [f] = await d.list();
  assert.deepEqual(f.lines.filter(l => l.t.startsWith('@@')).map(l => l.t), ['@@ -2,7 +2,7 @@', '@@ -22,7 +22,7 @@']);
  assert.equal(f.lines.length, 2 * (1 + 8));
  await d.write('moi.txt', 'x\n');
  assert.equal((await d.list())[1].lines[0].t, '@@ -0,0 +1,1 @@');
});

test('rất nhiều thay đổi: tổng diff gửi đi có giới hạn, file ngoài giới hạn chỉ hiện tên', async () => {
  const d = desk();
  for (let i = 0; i < 9; i++) await d.write(`f${i}.txt`, 'x'.repeat(150000));
  const l = await d.list();
  assert.equal(l.length, 9);
  assert.deepEqual([l[0].hidden, l[8].hidden, l[8].lines], [undefined, 'lon', []]);
  assert.ok(JSON.stringify(l).length < 1.1e6);
});

test('đường dẫn ra ngoài thư mục, kể cả qua symlink: bỏ qua, không đọc', async () => {
  const out = tmp(), d = desk({ 'a.txt': 'x' });
  fs.writeFileSync(path.join(out, 'mat.md'), 'BÍ MẬT');
  fs.symlinkSync(out, d.at('ra'));
  for (const p of [path.join(out, 'mat.md'), d.at('ra/mat.md'), d.at('../x.md')])
    assert.equal(d.ch.note({ type: 'create', filePath: p, content: 'x', structuredPatch: [], originalFile: null }), null);
  await d.bash(at => { fs.symlinkSync(path.join(out, 'mat.md'), at('lien-ket.md')); });
  assert.ok(!JSON.stringify(await d.list()).includes('MẬT'));
  assert.deepEqual(await d.list(), []);
});

test('notebook, kết quả lạ, file bị giữ lại chưa ghi (staged)', async () => {
  const d = desk({ 'n.ipynb': 'mới' });
  d.ch.note({ notebook_path: d.at('n.ipynb'), original_file: 'cũ', updated_file: 'mới', new_source: '', edit_mode: 'replace' });
  for (const r of [null, 'Error: x', [], { filePath: 5 }, { file: { filePath: d.at('n.ipynb') }, type: 'text' }, { type: 'create', filePath: d.at('b.txt'), originalFile: null, staged: true }]) assert.equal(d.ch.note(r), null);
  const [f, ...more] = await d.list();
  assert.deepEqual([f.path, marked(f), more], ['n.ipynb', ['-cũ', '+mới'], []]);
});

test('note trả lại nội dung để đưa tài liệu ra bàn: đường dẫn tương đối, có phải mới tạo', async () => {
  const d = desk({ 'README.md': 'x' });
  assert.deepEqual(await d.write('docs/a.md', '# A'), { path: 'docs/a.md', created: true, content: '# A' });
  assert.deepEqual(await d.edit('README.md', 'x', 'y'), { path: 'README.md', created: false, content: 'y' });
});

test('CRLF: dòng không đổi thì không bị tính là đổi', async () => {
  const d = desk({ 'a.txt': 'một\r\nhai\r\n' });
  await d.ch.look(); fs.writeFileSync(d.at('a.txt'), 'một\r\nHAI\r\n');
  d.ch.note({ filePath: d.at('a.txt'), oldString: 'hai', newString: 'HAI', originalFile: 'một\nhai\n' });
  assert.deepEqual(marked((await d.list())[0]), ['-hai', '+HAI']);
});

test('người dùng lưu file giữa hai lệnh, hay sau lệnh cuối: không tính, kể cả khi chưa hết lượt', async () => {
  const d = desk({ 'nguoi.txt': '1\n', 'claude.txt': 'a\n' });
  await d.bash(at => fs.writeFileSync(at('claude.txt'), 'a\nb\n'));
  d.put('nguoi.txt', '1\nngười dùng tự sửa\n'); d.put('nguoi-moi.txt', 'x');
  await d.bash(() => {});
  d.put('nguoi.txt', '1\nsửa nữa nè\n');
  assert.deepEqual(show(await d.list()), ['claude.txt modified bash']);
});

test('người dùng sửa chính file Claude đã đổi, giữa hai lệnh: chỉ phần của Claude', async () => {
  const d = desk({ 'a.txt': '1\n2\n3\n4\n5\n6\n7\n8\n9\n' });
  await d.edit('a.txt', '1', 'C1');
  d.put('a.txt', d.read('a.txt').replace('5', 'NGƯỜI'));
  await d.bash(at => fs.writeFileSync(at('a.txt'), d.read('a.txt').replace('9', 'C9')));
  const [f] = await d.list();
  assert.deepEqual(marked(f), ['-1', '+C1', '-9', '+C9']);
});

test('chờ duyệt quyền nằm trước khi lệnh chạy: người dùng sửa lúc đó không tính; bị từ chối cũng vậy', async () => {
  const d = desk({ 'nguoi.txt': '1\n', 'claude.txt': 'a\n' });
  await d.ch.start('x'); d.ch.cancel('x'); // hook trước tool, rồi mở thẻ xin quyền
  d.put('nguoi.txt', '1\n2\n');
  await d.ch.start('x'); d.put('claude.txt', 'a\nb\n'); await d.ch.ended('x'); // đã cho phép
  assert.deepEqual(show(await d.list()), ['claude.txt modified bash']);
  await d.ch.start('y'); d.ch.cancel('y'); d.put('nguoi.txt', '1\n2\n3\n'); // từ chối
  assert.deepEqual(show(await d.list()), ['claude.txt modified bash']);
});

test('lệnh bị dừng giữa chừng, không có kết quả: phần đã đổi vẫn hiện', async () => {
  const d = desk({ 'a.txt': 'một\n' });
  await d.ch.start('x'); d.put('a.txt', 'dở dang\n');
  assert.deepEqual(show(await d.list()), ['a.txt modified bash']);
});

test('hai lệnh chạy cùng lúc: tính tới khi lệnh cuối xong; lệnh khác đang chờ duyệt thì không kéo dài', async () => {
  const d = desk();
  await d.ch.start('x'); await d.ch.start('y'); d.put('1.txt', '1'); await d.ch.ended('x');
  d.put('2.txt', '2'); await d.ch.start('z'); d.ch.cancel('z'); d.put('3.txt', '3'); await d.ch.ended('y');
  d.put('nguoi.txt', 'x'); await d.ch.ended('x'); // báo xong lần nữa thì không sao
  assert.deepEqual((await d.list()).map(f => f.path), ['1.txt', '2.txt', '3.txt']);
});

test('Edit trong lúc một lệnh chạy nền: mỗi bên một phần, không tính hai lần', async () => {
  const d = desk({ 'a.txt': 'một\nhai\n', 'b.txt': 'b\n' });
  await d.ch.start('nen'); d.put('b.txt', 'b2 b2\n');
  await d.edit('a.txt', 'một', 'MỘT'); d.put('c.txt', 'c\n'); await d.ch.ended('nen');
  assert.deepEqual(show(await d.list()), ['a.txt modified 1 1', 'b.txt modified bash', 'c.txt added 1 0 bash']);
});

test('dòng không so được từng dòng có thêm loại, cỡ, lúc sửa của file trên đĩa; dòng có diff, dòng đã xóa thì không', async () => {
  const d = desk({ 'cu.png': png(1, 1), 'xoa.png': png(1, 1), 'a.txt': 'một\n' });
  await d.edit('a.txt', 'một', 'hai');
  await d.bash(at => {
    fs.writeFileSync(at('cu.png'), png(2, 2, 1)); fs.rmSync(at('xoa.png'));
    fs.writeFileSync(at('lớn.mp4'), Buffer.concat([Buffer.from('\0\0\0\x20ftypisom'), Buffer.alloc(300 * 1024)])); // quá cỡ để so, vẫn phải biết là video
    fs.writeFileSync(at('chu.pdf'), '%PDF-1.4\n% toàn chữ, không byte 0\n'); // reportlab ghi như vậy
    fs.writeFileSync(at('dai.txt'), 'x'.repeat(300 * 1024)); fs.writeFileSync(at('z.zip'), 'PK\x03\x04' + '\0'.repeat(20)); fs.writeFileSync(at('ve.svg'), '<svg xmlns="x"/>');
  });
  const by = Object.fromEntries((await d.list()).map(c => [c.path, c])), at = f => Math.round(fs.statSync(d.at(f)).mtimeMs), see = f => [by[f].status, by[f].hidden, by[f].kind, by[f].size, by[f].at];
  assert.deepEqual(see('cu.png'), ['modified', 'nhiphan', 'image', png(2, 2, 1).length, at('cu.png')]); // khác cỡ với ảnh cũ: Windows có thể không đổi giờ sửa khi ghi lại ngay (`key` ở changes.js)
  assert.deepEqual(see('lớn.mp4'), ['added', 'lon', 'video', 300 * 1024 + 12, at('lớn.mp4')]);
  assert.deepEqual(see('chu.pdf').slice(0, 3), ['added', 'nhiphan', 'pdf']);
  assert.deepEqual([see('dai.txt').slice(0, 3), see('z.zip').slice(0, 3)], [['added', 'lon', 'other'], ['added', 'nhiphan', 'other']]);
  for (const f of ['a.txt', 've.svg', 'xoa.png']) assert.ok(!('kind' in by[f]) && !('size' in by[f]) && !('at' in by[f]), f);
  assert.deepEqual([by['ve.svg'].add, by['xoa.png'].status], [1, 'deleted']);
  fs.writeFileSync(d.at('cu.png'), 'chữ thường, không còn là ảnh'); assert.equal((await d.list()).find(c => c.path === 'cu.png').kind, 'other', 'file đổi thì xét lại');
  fs.rmSync(d.at('cu.png')); assert.ok(!('kind' in (await d.list()).find(c => c.path === 'cu.png')), 'file người dùng đã xóa: không còn gì để nói');
});
