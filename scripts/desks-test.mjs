#!/usr/bin/env node
// Checks the pure parts of the account tabs (src/desks.js): node scripts/desks-test.mjs
import assert from 'node:assert/strict';
import { tabsHtml, notice, dotStyle, initial, settingsHtml } from '../src/desks.js';

const A = { id: 'main', name: 'Cá nhân', color: 'peri' }, B = { id: 'a1b2c3d4e', name: '<b>Worker</b>', color: 'mint' };
const tabs = (cur, counts) => tabsHtml([A, B], cur, counts).split('</button>').filter(Boolean);

let [a, b] = tabs('main', { main: { you: 3, run: 1 }, a1b2c3d4e: { you: 2, run: 1 } });
assert.ok(!b.includes('<b>Worker'), 'tên được escape');
assert.ok(b.includes('&lt;b&gt;Worker&lt;/b&gt;'));
assert.ok(b.includes('<b class="tc">2</b>') && b.includes('2 việc cần bạn'), 'tab ẩn có số việc Cần bạn, cả trong nhãn đọc màn hình');
assert.ok(!a.includes('class="tc"') && !a.includes('class="tr"') && !a.includes('việc cần bạn'), 'tab đang mở không có số');
assert.ok(a.includes('aria-selected="true"') && a.includes('<svg') && b.includes('aria-selected="false"') && !b.includes('<svg'), 'bánh răng chỉ ở tab đang mở');
assert.ok(a.includes('data-desk="main"') && a.includes('>C</span>') && a.includes('--c:var(--peri)'));

[a, b] = tabs('main', { a1b2c3d4e: { you: 0, run: 2 } });
assert.ok(b.includes('class="tr"') && b.includes('đang chạy') && !b.includes('class="tc"'), 'không có việc Cần bạn thì chấm đang chạy');
[a, b] = tabs('a1b2c3d4e', {});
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
assert.equal(notice(on, { ...me, limits: { status: 'rejected' } }).text, 'Đã nối với DeskPocket · a@b.c · chạm giới hạn dùng Claude');
assert.equal(notice(on, { auth: null, email: null }).show, false, 'đang hỏi Claude Code: chưa báo gì');
assert.equal(notice({ connected: true }, undefined).text, 'Đã nối với DeskPocket', 'mock: không có onStatus, danh sách chưa về');

/* trang Tài khoản */
const CFG = { model: [['opus', 'Opus 5.6'], ['fable', 'Fable 5.2']], mode: [['ask', 'Hỏi từng lần'], ['bypass', 'Bỏ qua quyền']], effort: [['low', 'Thấp'], ['xhigh', 'Rất cao']] };
const acct = more => ({ id: 'a1b2c3d4e', name: 'Worker', color: 'mint', main: false, auth: false, email: null, plan: null, login: null, error: null, ...more });
const page = (more, list = [], opts) => { const x = acct(more); return settingsHtml(x, [x, ...list], { model: 'fable', mode: 'ask', effort: 'xhigh' }, CFG, opts); };
const dos = h => [...h.matchAll(/data-do="(\w+)"(?: data-kind="(\w+)")?/g)].map(m => m[2] ? `${m[1]}:${m[2]}` : m[1]).join(' ');

let h = page({ auth: null });
assert.ok(h.includes('Đang hỏi Claude Code…'));
assert.equal(dos(h), 'ask', 'đang hỏi: không có nút kết nối nào');
h = page({ auth: true, email: 'a@b.c', plan: 'Claude Max' });
assert.ok(h.includes('a@b.c · Claude Max'));
assert.equal(dos(h), 'check logout ask');
assert.ok(h.includes('>Kiểm tra lại<') && h.includes('>Đăng xuất<') && h.includes('>Xóa tài khoản này<'));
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

h = page({ id: 'main', main: true, auth: true, email: 'a@b.c' });
assert.equal(dos(h), 'check', 'main: không Đăng xuất, không Xóa');
assert.ok(!h.includes('Đăng xuất') && !h.includes('Xóa'));
assert.ok(h.includes('Dùng chung đăng nhập với Claude Code trên máy này.'));
assert.ok(!page({ auth: true }).includes('Dùng chung đăng nhập'));
assert.equal(dos(page({ id: 'main', main: true, auth: false })), 'login:claude login:console');
assert.equal(dos(page({ id: 'main', main: true }, [], { asking: true })), 'login:claude login:console', 'main không bao giờ có câu hỏi xóa');

const other = more => ({ id: 'main', name: '<i>Cá nhân</i>', auth: true, email: 'a@b.c', ...more });
h = page({ auth: true, email: 'a@b.c' }, [other()]);
assert.ok(h.includes('Đang trùng tài khoản với tab &lt;i&gt;Cá nhân&lt;/i&gt;. Muốn dùng tài khoản khác thì đăng xuất ở đây, đổi tài khoản trên claude.ai rồi đăng nhập lại.'));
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

h = page({ auth: true }, [], { asking: true });
assert.equal(dos(h), 'check logout keep remove');
assert.ok(h.includes('Xóa đăng nhập, lịch sử phiên và mọi card trong tab này? Không lấy lại được.') && h.includes('>Thôi<') && h.includes('btn danger" data-do="remove">Xóa<'));
assert.ok(h.trimStart().startsWith('<label class="fld"><span>Tên</span><input data-acct="name"'), 'ô tên là phần tử đầu: src/panel.js dựa vào đó');
console.log('desks-test: ok');
