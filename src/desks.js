// Tài khoản trên giao diện: mỗi tài khoản một tab, một bàn (docs/plans/2026-12-23-tai-khoan.md).
// Chỉ có hàm thuần trả về chuỗi hoặc dữ liệu, không đụng DOM: chạy được trong node (scripts/desks-test.mjs).
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const COLORS = ['peri', 'mint', 'butter', 'peach', 'rose'];
export const MAX = 8; // số tài khoản tối đa, như daemon
export const GEAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

// Chấm của một tài khoản: chữ cái đầu trên màu của nó. Màu chỉ nhận tên token trong COLORS: giá trị này thành CSS.
export const initial = a => [...String(a?.name ?? '').trim()][0]?.toUpperCase() ?? '?';
export const dotStyle = a => { const c = COLORS.includes(a?.color) ? a.color : 'peri'; return `--c:var(--${c});--ct:var(--${c}-t)`; };

/** Các tab. counts: {[id]: {you, run}} số card Cần bạn và Đang chạy của từng bàn; chỉ tab đang ẩn mới hiện. */
export function tabsHtml(list, cur, counts = {}) {
  return list.map(a => {
    const on = a.id === cur, n = on ? {} : counts[a.id] ?? {}, name = esc(a.name);
    const mark = on ? GEAR : n.you ? `<b class="tc">${n.you}</b>` : n.run ? '<i class="tr"></i>' : '';
    const say = on ? `${name}, đang mở. Bấm để mở cài đặt tài khoản` : name + (n.you ? `, ${n.you} việc cần bạn` : n.run ? ', đang chạy' : '');
    return `<button class="tab${on ? ' on' : ''}" role="tab" aria-selected="${on}" data-desk="${esc(a.id)}" title="${on ? 'Cài đặt tài khoản này' : name}" aria-label="${say}">`
      + `<span class="dot" style="${dotStyle(a)}">${esc(initial(a))}</span><span class="tn">${name}</span>${mark}</button>`;
  }).join('');
}

/** Kết nối chung (backend.onStatus) gộp với tài khoản đang xem → chấm kết nối và viên thuốc báo. show: có hiện viên thuốc không. */
export function notice(conn, acct) {
  if (conn.connected === false) return { color: 'rose', text: conn.note, show: true, action: null };
  if (conn.connected === null) return { color: 'butter', text: conn.note, show: false, action: null };
  if (acct?.auth === false) return { color: 'rose', text: 'Tab này chưa đăng nhập Claude.', show: true, action: 'login' };
  return { color: 'mint', show: false, action: null,
    text: `Đã nối với DeskPocket${acct?.email ? ` · ${acct.email}` : ''}${acct?.limits?.status === 'rejected' ? ' · chạm giới hạn dùng Claude' : ''}` };
}

const COLOR_NAME = { peri: 'Tím xanh', mint: 'Xanh bạc hà', butter: 'Vàng bơ', peach: 'Cam đào', rose: 'Hồng' };
const btn = (act, text, cls = '') => `<button class="btn${cls}" data-do="${act}">${text}</button>`;

/** Trang "Tài khoản" của ngăn cài đặt, nói về tài khoản `a` của bàn đang xem. Ô tên luôn là phần tử đầu (src/panel.js giữ nó lại khi đang gõ).
 *  list: mọi tài khoản · claude: mặc định cho card mới của bàn này · cfg: các lựa chọn {model, mode, effort} dạng [[id, nhãn]] (CFG của src/controls.js)
 *  asking: đang hỏi lại trước khi xóa · risk: lời cảnh báo của chế độ quyền đang chọn. Email, tên, gói, lỗi là dữ liệu ngoài: escape hết. */
export function settingsHtml(a, list, claude, cfg, { asking = false, risk = '' } = {}) {
  const twin = a.auth === true && a.email ? list.find(o => o.id !== a.id && o.auth === true && o.email === a.email) : null;
  // Trước khi phát hành cho người khác: phải bỏ cách đăng nhập gói Claude (data-kind="claude") hoặc được Anthropic duyệt
  // (docs/ARCHITECTURE.md mục 2, dòng "Đăng nhập").
  const [color, say, btns] = a.login ? ['butter', 'Trình duyệt đang mở trang đăng nhập. Xong ở đó thì quay lại đây.', btn('cancel', 'Hủy', ' wide')]
    : a.auth === true ? ['mint', [a.email, a.plan].filter(Boolean).map(esc).join(' · ') || 'Đã đăng nhập',
      `<div class="row2">${btn('check', 'Kiểm tra lại')}${a.main ? '' : btn('logout', 'Đăng xuất')}</div>`]
    : a.auth === false ? ['rose', 'Chưa đăng nhập',
      '<button class="btn pri wide" data-do="login" data-kind="claude">Đăng nhập bằng gói Claude</button>'
      + '<button class="btn wide" data-do="login" data-kind="console">Dùng Console (trả theo lượt dùng)</button>']
    : ['butter', 'Đang hỏi Claude Code…', ''];
  const pick = (k, head) => `<label class="fld"><span>${head}</span><select data-cfg="${k}">${cfg[k].map(([v, l]) =>
    `<option value="${esc(v)}"${v === claude[k] ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  return `<label class="fld"><span>Tên</span><input data-acct="name" value="${esc(a.name)}" maxlength="24" autocomplete="off" spellcheck="false"></label>
    <div class="fld"><span>Màu</span><div class="acols">${COLORS.map(c =>
      `<button class="acol${c === a.color ? ' on' : ''}" data-color="${c}" style="${dotStyle({ color: c })}" aria-label="${COLOR_NAME[c]}" title="${COLOR_NAME[c]}" aria-pressed="${c === a.color}"></button>`).join('')}</div></div>
    <h3 class="pn-sec">Kết nối</h3>
    <p class="astat" style="--c:var(--${color})">${say}</p>
    ${btns}
    ${a.error ? `<p class="hint warn">${esc(a.error)}</p>` : ''}
    ${a.main ? '<p class="hint">Dùng chung đăng nhập với Claude Code trên máy này.</p>' : ''}
    ${twin ? `<p class="hint">Đang trùng tài khoản với tab ${esc(twin.name)}. Muốn dùng tài khoản khác thì đăng xuất ở đây, đổi tài khoản trên claude.ai rồi đăng nhập lại.</p>` : ''}
    <h3 class="pn-sec">Mặc định cho card mới</h3>
    ${pick('model', 'Model')}${pick('mode', 'Chế độ quyền')}
    ${risk ? `<p class="hint${claude.mode === 'bypass' ? ' warn' : ''}">${esc(risk)}.</p>` : ''}
    ${pick('effort', 'Mức suy nghĩ')}
    ${a.main ? '' : asking
      ? `<div class="adel"><p>Xóa đăng nhập, lịch sử phiên và mọi card trong tab này? Không lấy lại được.</p><div class="row2">${btn('keep', 'Thôi')}${btn('remove', 'Xóa', ' danger')}</div></div>`
      : btn('ask', 'Xóa tài khoản này', ' wide quiet')}`;
}
