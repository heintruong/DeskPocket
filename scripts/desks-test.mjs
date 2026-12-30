#!/usr/bin/env node
// Checks the pure parts of the account tabs (src/desks.js): node scripts/desks-test.mjs
import assert from 'node:assert/strict';
import { tabsHtml, notice, dotStyle, initial, settingsHtml, usageHtml, usageOf, clock, addMenuHtml, newInstance } from '../src/desks.js';

const A = { id: 'claude', name: 'Cá nhân', color: 'peri' }, B = { id: 'claude-worker', name: '<b>Worker</b>', color: 'mint' };
const tabs = (cur, counts) => tabsHtml([A, B], cur, counts).split('</button>').filter(Boolean);

let [a, b] = tabs('claude', { claude: { you: 3, run: 1 }, 'claude-worker': { you: 2, run: 1 } });
assert.ok(!b.includes('<b>Worker'), 'tên được escape');
assert.ok(b.includes('&lt;b&gt;Worker&lt;/b&gt;'));
assert.ok(b.includes('<b class="tc">2</b>') && b.includes('2 việc cần bạn'), 'tab ẩn có số việc Cần bạn, cả trong nhãn đọc màn hình');
assert.ok(!a.includes('class="tc"') && !a.includes('class="tr"') && !a.includes('việc cần bạn'), 'tab đang mở không có số');
assert.ok(a.includes('aria-selected="true"') && a.includes('<svg') && b.includes('aria-selected="false"') && !b.includes('<svg'), 'bánh răng chỉ ở tab đang mở');
assert.ok(a.includes('data-desk="claude"') && a.includes('>C</span>') && a.includes('--c:var(--peri)'));

[a, b] = tabs('claude', { 'claude-worker': { you: 0, run: 2 } });
assert.ok(b.includes('class="tr"') && b.includes('đang chạy') && !b.includes('class="tc"'), 'không có việc Cần bạn thì chấm đang chạy');
[a, b] = tabs('claude-worker', {});
assert.ok(!a.includes('class="tc"') && !a.includes('class="tr"') && b.includes('<svg'), 'bàn yên thì không có dấu gì');

assert.equal(dotStyle({ color: 'rose' }), '--c:var(--rose);--ct:var(--rose-t)');
assert.equal(dotStyle({ color: 'red;x:url(//x)' }), '--c:var(--peri);--ct:var(--peri-t)', 'màu lạ thành peri');
assert.equal(initial({ name: ' ánh' }), 'Á');
assert.equal(initial({}), '?');

const on = { connected: true, note: 'Đã nối với DeskPocket', action: null }, me = { auth: true, email: 'a@b.c', limits: null };
assert.deepEqual(notice({ connected: false, note: 'Mất kết nối' }, { auth: false }), { color: 'rose', text: 'Mất kết nối', show: true, action: null }, 'mất kết nối thắng trước');
assert.deepEqual(notice({ connected: null, note: 'Đang nối…' }, undefined), { color: 'butter', text: 'Đang nối…', show: false, action: null });
assert.deepEqual(notice(on, { auth: false }), { color: 'rose', text: 'Tab này chưa đăng nhập Claude.', show: true, action: 'login' });
assert.deepEqual(notice(on, me), { color: 'mint', text: 'Đã nối với DeskPocket · a@b.c', show: false, action: null });
assert.equal(notice(on, { ...me, limits: { at: 0, windows: [{ kind: 'five_hour', name: null, used: 100, resets: 9e15, hit: true }] } }).text, 'Đã nối với DeskPocket · a@b.c · chạm giới hạn dùng Claude');
assert.deepEqual(notice(on, { auth: false, agent: false }), { color: 'rose', text: 'DeskPocket thiếu bản Claude Code đi kèm.', show: true, action: 'agent' }, 'không có agent thì nói điều đó trước, đăng nhập chưa làm được');
assert.equal(notice(on, { auth: false, agent: true }).action, 'login');
assert.equal(notice(on, { auth: null, email: null }).show, false, 'đang hỏi Claude Code: chưa báo gì');
assert.equal(notice({ ...on, pages: 2 }, me).text, 'Đã nối với DeskPocket · a@b.c · 2 nơi đang mở bàn này'); assert.equal(notice({ ...on, pages: 1 }, me).text, 'Đã nối với DeskPocket · a@b.c', 'chỉ có trang này: không nói');
assert.equal(notice({ connected: true }, undefined).text, 'Đã nối với DeskPocket', 'mock: không có onStatus, danh sách chưa về');

for (const [saved, say] of [['corrupt', /bị hỏng/], ['newer', /mới hơn/], ['unread', /sẽ không được lưu/], ['view-too-big', /quá dài/], ['view-bad', /chưa lưu được/]]) {
  const n = notice(on, { ...me, saved }); assert.match(n.text, say); assert.deepEqual([n.show, n.action], [true, 'saved']);
}
{ const t = notice(on, { ...me, saved: 'unread', savedClosed: 'closed-unread' }).text; assert.match(t, /sẽ không được lưu/); assert.match(t, /không đóng được card nào/); }
assert.equal(notice(on, { ...me, savedClosed: 'closed-corrupt' }).action, 'saved');
for (const saved of [null, undefined, 'lạ', 'constructor']) assert.equal(notice(on, { ...me, saved }).show, false);
assert.equal(notice(on, { auth: false, saved: 'corrupt' }).action, 'login', 'chưa đăng nhập được báo trước');

/* mức dùng gói: bảng `usageOf` của docs/plans/2026-12-29-muc-dung-tai-khoan.md */
{
  const NOW = +new Date(2026, 11, 29, 14, 5), at = (d, h, m = 0) => +new Date(2026, 11, d, h, m), H = 3600_000;
  const win = (kind, used, resets = at(29, 19, 20), name = null) => ({ kind, name, used, resets, hit: used >= 100 }), use = (...windows) => ({ at: NOW, windows });
  const sum = (l, now = NOW) => { const { level, used, until, rows } = usageOf(l, now); return [level, used, until, rows.map(r => r.kind)]; };
  const week = u => win('seven_day', u, at(31, 7));
  for (const l of [null, undefined, use(), { at: NOW, windows: 'x' }, { at: NOW }]) assert.deepEqual(sum(l), [null, 0, null, []]);
  assert.deepEqual(sum(use(win('five_hour', 42), week(61))), ['ok', 61, null, ['five_hour', 'seven_day']], 'khung đầy hơn');
  assert.deepEqual([74, 75].map(u => usageOf(use(win('five_hour', u)), NOW).level), ['ok', 'near']);
  assert.deepEqual(sum(use(win('five_hour', 100), week(61))), ['full', 100, at(29, 19, 20), ['five_hour', 'seven_day']]);
  assert.equal(usageOf(use(win('five_hour', 100), week(100)), NOW).until, at(31, 7), 'cả hai đã hết: giờ muộn hơn');
  assert.deepEqual(sum(use(win('five_hour', 100), week(61)), at(29, 20)), ['ok', 61, null, ['seven_day']], 'qua giờ đặt lại');
  assert.deepEqual(sum(use(win('five_hour', 100)), at(29, 19, 20)), [null, 0, null, []], 'đúng giờ đặt lại');
  assert.deepEqual([59, 60].map(m => usageOf(use(win('five_hour', 9, null)), NOW + m * 60000).level), ['ok', null]);
  assert.deepEqual(sum(use(win('five_hour', 20), win('model', 100, at(31, 7), 'Opus'))), ['ok', 20, null, ['five_hour', 'model']], 'hết một model: tài khoản vẫn dùng được');
  assert.equal(usageOf(use(win('other', 100)), NOW).level, 'full');
  assert.deepEqual(sum(use(win('five_hour', 100, null))), ['full', 100, null, ['five_hour']]);
  assert.deepEqual([clock(at(29, 19, 20), NOW), clock(at(31, 7), NOW), clock(at(31, 7), NOW, true), clock(at(29, 16, 5), NOW, true)], ['19:20', '07:00 31/12', '31/12', '16:05']);
  assert.deepEqual([clock(at(30, 0, 38), at(29, 22, 38), true), clock(at(30, 0, 38), at(29, 22, 38))], ['00:38', '00:38 30/12'], 'tối muộn: hai tiếng nữa thì ghi giờ, không ghi "30/12"');
  assert.deepEqual([at(30, 12, 30), at(30, 0, 59), at(30, 1), at(29, 23, 59)].map(t => clock(t, at(29, 13), true)), ['30/12', '00:59', '30/12', '23:59'], 'khác ngày và còn từ 12 giờ thì ghi ngày: "12:30" lúc 13:00 đọc như giờ đã qua');

  const tab = (limits, more) => tabsHtml([{ ...A, auth: true, limits, ...more }], 'khác', {}, NOW), bare = tab(null);
  assert.ok(!/ use|class="tu"|--u/.test(bare), 'chưa có số: tab như cũ');
  assert.equal(tab(use()), bare, 'không có giới hạn gói: như cũ'); assert.equal(tab(use(win('five_hour', 90)), { auth: false }), tab(null, { auth: false }), 'chưa đăng nhập: như cũ');
  let t = tab(use(win('five_hour', 42), week(61))); assert.ok(t.includes('class="dot use"') && t.includes('--u:61') && !t.includes('class="tu"'), 'dưới 75: chỉ có vòng');
  assert.ok(t.includes('5 giờ: 42%, đặt lại 19:20. Tuần: 61%, đặt lại 07:00 31/12.'));
  assert.ok(tab(use(win('five_hour', 82))).includes('<span class="tu">82%</span>'));
  t = tab(use(win('five_hour', 100))); assert.ok(t.includes('<span class="tu">hết tới 19:20</span>') && t.includes('dot use full') && t.includes('5 giờ: đã dùng hết, đặt lại 19:20.'));
  assert.ok(tab(use(week(100))).includes('hết tới 31/12')); assert.ok(tab(use(win('five_hour', 100, null))).includes('<span class="tu">hết</span>'));

  const page = (limits, more) => usageHtml({ ...A, auth: true, limits, ...more }, NOW);
  assert.equal(page(use(win('five_hour', 1)), { auth: false }) + page(null, { auth: null }), '');
  assert.match(page(null), /Chưa có số/); assert.match(page(use()), /không báo giới hạn gói/); assert.match(page({ at: 1, windows: [win('five_hour', 5, 2)] }), /Chưa có số/, 'số đã hết hiệu lực');
  t = page(use(win('five_hour', 42), week(100), win('model', 30, at(31, 7), '<b>x')));
  assert.ok(t.includes('Đặt lại lúc 19:20') && t.includes('Đã hết') && t.includes('Tuần, riêng &lt;b&gt;x') && !t.includes('<b>x') && t.includes('Đo lúc 14:05'));
  // chỉ nói về chính tài khoản đó: không câu nào gợi ý đổi tài khoản để né giới hạn. Câu lỗi trên card: daemon/test/translate.test.mjs
  const me = l => ({ ...A, auth: true, email: 'a@b.c', plan: 'Pro', models: [], folders: [], login: null, error: null, limits: l }), cfg = { model: [], mode: [], effort: [] };
  const beside = (l, more) => settingsHtml(me(l), [me(l), { ...me(l), id: 'claude-b', name: 'B', ...more }], {}, cfg); // có một tab nữa: khác email, trùng email cùng gói, trùng email khác gói
  assert.ok(beside(null).includes('Đang trùng tài khoản với tab B, nên hai tab dùng chung một giới hạn.'));
  assert.ok(beside(null, { plan: 'Team' }).includes('Đang trùng tài khoản với tab B.'), 'khác gói thì mỗi gói một giới hạn');
  const all = (l, now) => tab(l) + page(l) + notice({ connected: true }, me(l), now).text + beside(l, { email: 'khac@b.c' }) + beside(l) + beside(l, { plan: 'Team' });
  assert.match(all(use(week(100)), NOW), /chạm giới hạn dùng Claude/);
  for (const l of [null, use(), use(win('five_hour', 82)), use(win('five_hour', 100), week(100)), use(win('other', 100))]) assert.doesNotMatch(all(l, NOW), /(tab|tài khoản|instance) khác|chuyển|còn trống|nâng gói|đổi sang/i);
}

/* trang Tài khoản */
const CFG = { model: [['opus', 'Opus 5.6'], ['fable', 'Fable 5.2']], mode: [['ask', 'Hỏi từng lần'], ['bypass', 'Bỏ qua quyền']], effort: [['low', 'Thấp'], ['xhigh', 'Rất cao']] };
const acct = more => ({ id: 'claude-worker', name: 'Worker', color: 'mint', main: false, auth: false, email: null, plan: null, login: null, error: null, ...more });
const one = (more, opts) => { const x = acct(more); return settingsHtml(x, [x], { model: 'fable', mode: 'ask', effort: 'xhigh' }, CFG, opts); }; // chỉ còn một tab
const page = (more, list = [{ id: 'claude-khac' }], opts) => { const x = acct(more); return settingsHtml(x, [x, ...list], { model: 'fable', mode: 'ask', effort: 'xhigh' }, CFG, opts); };
const dos = h => [...h.matchAll(/data-do="(\w+)"(?: data-kind="(\w+)")?/g)].map(m => m[2] ? `${m[1]}:${m[2]}` : m[1]).join(' ');

let h = page({ auth: null });
assert.ok(h.includes('Đang hỏi Claude Code…'));
assert.equal(dos(h), 'ask', 'đang hỏi: không có nút kết nối nào');
h = page({ auth: true, email: 'a@b.c', plan: 'Claude Max' });
assert.ok(h.includes('a@b.c · Claude Max'));
assert.equal(dos(h), 'check ask');
assert.ok(h.includes('>Kiểm tra lại<') && h.includes('>Đóng tab này<') && !h.includes('Đăng xuất') && !h.includes('Xóa'), 'không tab nào có Đăng xuất hay Xóa');
assert.ok(h.includes('<p class="hint">claude-worker · ~/.claude-worker</p>'), 'dòng ghi instance và thư mục');
h = page({ auth: false });
assert.ok(h.includes('>Chưa đăng nhập<'));
assert.equal(dos(h), 'login:claude login:console ask');
assert.ok(h.includes('>Đăng nhập bằng gói Claude<') && h.includes('>Dùng Console (trả theo lượt dùng)<'));
for (const auth of [false, true, null]) { // đang chờ đăng nhập thắng mọi trạng thái khác
  h = page({ auth, login: 'claude' });
  assert.ok(h.includes('Trình duyệt đang mở trang đăng nhập. Xong ở đó thì quay lại đây.'));
  assert.equal(dos(h), 'cancel ask');
  assert.ok(h.includes('>Hủy<'));
}

for (const auth of [null, false]) { // máy không có agent: không mời đăng nhập, vẫn xem được bản mẫu
  h = page({ auth, agent: false });
  assert.equal(dos(h), 'check ask');
  assert.ok(h.includes('DeskPocket thiếu bản Claude Code đi kèm.') && h.includes('href="?mock"'));
}
assert.ok(page({ auth: false }).includes('href="?mock"') && !page({ auth: true }).includes('?mock'));

h = page({ id: 'claude', main: true, auth: true, email: 'a@b.c' });
assert.equal(dos(h), 'check ask', 'claude: đóng được như mọi tab, không Đăng xuất');
assert.ok(!h.includes('Đăng xuất') && !h.includes('Xóa'));
assert.ok(h.includes('<p class="hint">claude · đăng nhập mặc định của Claude Code trên máy</p>') && !h.includes('~/.claude'));
assert.ok(!page({ auth: true }).includes('đăng nhập mặc định'));
assert.equal(dos(page({ id: 'claude', main: true, auth: false })), 'login:claude login:console ask');
for (const more of [{}, { auth: true }, { id: 'claude', main: true }]) for (const asking of [false, true]) { // tab cuối cùng: không có nút Đóng, không có câu hỏi
  h = one(more, { asking });
  assert.ok(!h.includes('Đóng') && !/data-do="(ask|keep|remove)"/.test(h), JSON.stringify(more));
}
assert.ok(page({ id: 'claude-<x>' }).includes('claude-&lt;x&gt; · ~/.claude-&lt;x&gt;'), 'id được escape');

const other = more => ({ id: 'claude', name: '<i>Cá nhân</i>', auth: true, email: 'a@b.c', plan: null, ...more });
h = page({ auth: true, email: 'a@b.c' }, [other()]);
assert.ok(h.includes('Đang trùng tài khoản với tab &lt;i&gt;Cá nhân&lt;/i&gt;, nên hai tab dùng chung một giới hạn.'));
for (const list of [[], [other({ email: 'x@b.c' })], [other({ auth: false })]]) assert.ok(!page({ auth: true, email: 'a@b.c' }, list).includes('Đang trùng'));
assert.ok(!page({ auth: false, email: null }, [other({ email: null })]).includes('Đang trùng'), 'chưa có email thì không coi là trùng');

h = page({ error: 'Đăng nhập chưa xong. <Hãy> thử lại.' });
assert.ok(h.includes('Đăng nhập chưa xong. &lt;Hãy&gt; thử lại.'));
h = page({ name: '<b>W"</b>', auth: true, email: '<b>@x', plan: '<b>Pro' });
assert.ok(!h.includes('<b>') && h.includes('value="&lt;b&gt;W&quot;&lt;/b&gt;"') && h.includes('&lt;b&gt;@x · &lt;b&gt;Pro'), 'tên, email, gói được escape');
assert.ok(h.includes('maxlength="24"'));

h = page({});
assert.deepEqual([...h.matchAll(/<option value="(\w+)" selected>([^<]+)/g)].map(m => m[1] + '=' + m[2]), ['fable=Fable 5.2', 'ask=Hỏi từng lần', 'xhigh=Rất cao'], 'ba ô chọn đúng giá trị đang dùng');
assert.equal((h.match(/<option /g) || []).length, 6);
assert.ok(/data-color="mint"[^>]*aria-label="Xanh bạc hà"[^>]*aria-pressed="true"/.test(h) && (h.match(/aria-pressed="false"/g) || []).length === 4, 'ô màu đang chọn');
assert.ok(!h.includes('không hỏi'));
assert.ok(page({}, [], { risk: 'Claude chạy mọi lệnh, không hỏi' }).includes('Claude chạy mọi lệnh, không hỏi.'));

h = page({ auth: true }, undefined, { asking: true });
assert.equal(dos(h), 'check keep remove');
assert.ok(h.includes('Đóng tab này? Card được giữ lại, mở lại tab thì xem lại được. Đăng nhập của instance giữ nguyên.') && h.includes('>Thôi<') && h.includes('btn danger" data-do="remove">Đóng<'));
assert.match(h, /^<div class="set"><div><label for="s-name"[^>]*>Tên<\/label>.*?<\/div><input id="s-name"[^>]* data-acct="name"/, 'dòng tên là phần tử đầu: src/panel.js dựa vào đó');

/* menu của nút + */
h = addMenuHtml(['claude'], false);
assert.ok(h.includes('Chưa có agent nào để chọn') && h.includes('href="?mock"') && !/data-inst|<input/.test(h), 'không có agent: chỉ có lời báo và bản mẫu');
h = addMenuHtml(['claude', 'claude-personal', 'claude-<x>']);
assert.deepEqual([...h.matchAll(/data-inst="([^"]+)">([^<]+)<small>([^<]+)/g)].map(m => m.slice(1)), [['claude', 'claude', 'Đăng nhập mặc định của Claude Code trên máy'],
  ['claude-personal', 'claude-personal', '~/.claude-personal'], ['claude-&lt;x&gt;', 'claude-&lt;x&gt;', '~/.claude-&lt;x&gt;']]);
assert.ok(h.includes('>Mở instance<') && h.includes('>Tạo instance mới<') && h.includes('<span>claude-</span><input maxlength="33"'), 'tiền tố hiện sẵn, chỉ gõ phần tên');
h = addMenuHtml([]);
assert.ok(!h.includes('Mở instance') && !h.includes('class="mi"') && h.includes('>Tạo instance mới<'), 'không còn instance nào chưa mở: chỉ có ô tạo mới');
for (const [typed, id] of [['worker', 'claude-worker'], [' my-team-2 ', 'claude-my-team-2'], ['a'.repeat(33), 'claude-' + 'a'.repeat(33)]]) assert.deepEqual(newInstance(typed), { id });
assert.match(newInstance('').error, /Hãy gõ tên/); assert.match(newInstance('  ').error, /Hãy gõ tên/);
for (const bad of ['Worker', 'việc', 'a b', '../x', 'a/b', '-a', 'a-', 'a--b', 'a.b', 'claude_x']) assert.match(newInstance(bad).error, /chữ thường/, bad);
assert.match(newInstance('a'.repeat(34)).error, /33/);
console.log('desks-test: ok');
