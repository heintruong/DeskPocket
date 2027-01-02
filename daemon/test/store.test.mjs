// Kho (daemon/store.js) trong thư mục tạm, không đụng ~/.deskpocket thật. Bảng ca: docs/plans/2026-12-24-lat-3-luu-tru.md.
import { WIN, mode, modeOf, lockOut } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore, FORMAT } from '../store.js';

const KEY = 'desk-claude';
function world() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-store-')), dir = path.join(root, '.deskpocket'), file = path.join(dir, KEY + '.json');
  process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
  return { root, dir, file, store: createStore(dir), ls: () => fs.existsSync(dir) ? fs.readdirSync(dir).sort() : null };
}

test('không có file → doc null, đọc không tạo gì; ghi rồi đọc lại y như cũ, chỉ chủ máy đọc được', async () => {
  const { dir, file, store, ls } = world();
  assert.deepEqual([await store.read(KEY), ls()], [{ doc: null, note: null }, null]);
  await store.write(KEY, { cards: [{ a: 'chữ' }] });
  assert.deepEqual(await store.read(KEY), { doc: { version: FORMAT, cards: [{ a: 'chữ' }] }, note: null });
  assert.deepEqual([modeOf(dir), modeOf(file), ls()], [mode(0o700), mode(0o600), [KEY + '.json']]);
});

test('file hỏng: để sang bên, báo corrupt; bản mới hơn: để sang bên, báo newer; lần ghi sau không đè lên chúng', async () => {
  for (const [text, note, ext] of [['{hỏng', 'corrupt', 'hong'], ['[]', 'corrupt', 'hong'], ['null', 'corrupt', 'hong'], ['{"cards":[]}', 'corrupt', 'hong'], ['', 'corrupt', 'hong'], [JSON.stringify({ version: FORMAT + 1, x: 1 }), 'newer', 'moi']]) {
    const { dir, file, store, ls } = world();
    fs.mkdirSync(dir); fs.writeFileSync(file, text);
    assert.deepEqual(await store.read(KEY), { doc: null, note }, text);
    const [kept] = ls(); assert.match(kept, new RegExp(`^${KEY}\\.json\\.${ext}-\\d+$`));
    await store.write(KEY, { cards: [] });
    assert.deepEqual([fs.readFileSync(path.join(dir, kept), 'utf8'), ls().length], [text, 2]);
  }
});

test('ghi dở còn .tmp thì file chính nguyên vẹn; ghi hỏng thì báo lỗi, file cũ còn nguyên, không để lại rác', async t => {
  const { dir, file, store, ls } = world();
  await store.write(KEY, { n: 1 }); fs.writeFileSync(file + '.99-1.tmp', '{"n":');
  assert.equal((await store.read(KEY)).doc.n, 1);
  fs.rmSync(file + '.99-1.tmp'); let free = lockOut(t, dir, 'writeFile');
  try { await assert.rejects(store.write(KEY, { n: 2 }), { code: 'EACCES' }); } finally { free(); }
  assert.deepEqual([(await store.read(KEY)).doc.n, ls()], [1, [KEY + '.json']]);
  await store.write(KEY, { n: 3 }); assert.equal((await store.read(KEY)).doc.n, 3, 'lỗi trước không chặn lần ghi sau');
  free = lockOut(t, file, 'readFile'); await assert.rejects(store.read(KEY), { code: 'EACCES' }); assert.deepEqual(ls(), [KEY + '.json'], 'không đọc được không có nghĩa là hỏng'); free();
});

test('file đích đang bị chương trình khác đọc (Windows từ chối đổi tên đè lên): chờ nó nhả rồi ghi được', async () => {
  const w = world(); await w.store.write(KEY, { a: 1 }); const held = fs.openSync(w.file, 'r'); setTimeout(() => fs.closeSync(held), 120);
  await w.store.write(KEY, { a: 2 }); assert.equal((await w.store.read(KEY)).doc.a, 2); assert.deepEqual(w.ls(), [KEY + '.json']);
});

test('tên tab sai: từ chối, không chạm đĩa; ghi chồng nhau thì lần cuối thắng', async () => {
  const { store, ls } = world();
  for (const k of ['desk-', 'desk-../x', 'desk-claude/../../x', 'desk-Claude', 'accounts', 'desk-claude\n', 'x-claude', '', 'desk-claude-' + 'a'.repeat(40)]) {
    await assert.rejects(store.read(k), /không hợp lệ/, k); await assert.rejects(store.write(k, {}), /không hợp lệ/, k);
  }
  assert.equal(ls(), null);
  await Promise.all([1, 2, 3, 4, 5].map(n => store.write('closed-claude-a', { n })));
  assert.deepEqual([(await store.read('closed-claude-a')).doc.n, ls()], [5, ['closed-claude-a.json']]);
});

test('symlink: ở file đích thì chỉ symlink bị thay, ở tên file tạm thì không ghi theo, ở thư mục thì từ chối ghi', async () => {
  const { root, dir, file, store, ls } = world(), kin = path.join(root, 'kín.txt'), same = () => assert.equal(fs.readFileSync(kin, 'utf8'), 'giữ nguyên');
  fs.writeFileSync(kin, 'giữ nguyên'); fs.mkdirSync(dir); fs.symlinkSync(kin, file);
  await store.write(KEY, { n: 1 }); same(); assert.ok(!fs.lstatSync(file).isSymbolicLink()); assert.equal((await store.read(KEY)).doc.n, 1);
  fs.symlinkSync(kin, `${file}.${process.pid}-2.tmp`);
  await assert.rejects(store.write(KEY, { n: 2 }), { code: 'EEXIST' }); same(); assert.equal((await store.read(KEY)).doc.n, 1);
  await store.write(KEY, { n: 3 }); assert.deepEqual([(await store.read(KEY)).doc.n, ls()], [3, [KEY + '.json']]);
  const b = world(), real = path.join(b.root, 'thật'); fs.mkdirSync(real, { mode: 0o755 }); fs.writeFileSync(path.join(real, KEY + '.json'), '{hỏng'); fs.symlinkSync(real, b.dir);
  await assert.rejects(b.store.write(KEY, { n: 1 }), { code: 'ENOTDIR' }); await assert.rejects(b.store.read(KEY), { code: 'ENOTDIR' }, 'cũng không đổi tên file hỏng ở đó');
  assert.deepEqual([fs.readdirSync(real), modeOf(real)], [[KEY + '.json'], mode(0o755)]);
});

test('thư mục có sẵn 0755 thì siết về 0700', { skip: WIN && 'Windows không có quyền kiểu Unix: dựa vào quyền của thư mục người dùng' }, async () => {
  const { dir, store } = world(); fs.mkdirSync(dir); fs.chmodSync(dir, 0o755);
  await store.write(KEY, {}); assert.equal(modeOf(dir), 0o700);
});

test('mở kho: dọn file tạm của daemon đã chết; của daemon còn sống và file khác thì để yên', async () => {
  const { dir, ls } = world(), dead = 2 ** 31 - 4, live = `${KEY}.json.${process.ppid}-1.tmp`, other = `accounts.json.${dead}-1.tmp`;
  fs.mkdirSync(dir); for (const f of [`${KEY}.json.${dead}-1.tmp`, `closed-claude-b.json.${dead}-12.tmp`, live, other, KEY + '.json.hong-1']) fs.writeFileSync(path.join(dir, f), 'x');
  await createStore(dir).read(KEY); assert.deepEqual(ls(), [other, live, KEY + '.json.hong-1'].sort());
});

test('quá trần: đọc thì ném và để yên file, ghi thì ném và file cũ còn nguyên', async () => {
  const { dir, file, store } = world();
  await store.write(KEY, { a: 1 }); const was = fs.readFileSync(file, 'utf8'), small = createStore(dir, 10);
  await assert.rejects(small.read(KEY), { code: 'EFBIG' }); await assert.rejects(small.write(KEY, { b: 'x'.repeat(20) }), { code: 'EFBIG' });
  assert.deepEqual([fs.readdirSync(dir), fs.readFileSync(file, 'utf8')], [[KEY + '.json'], was]);
});
