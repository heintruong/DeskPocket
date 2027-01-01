// Tài khoản trên giao diện: mỗi tab là một instance Claude Code với một bàn riêng (docs/plans/2026-12-23-instance-claude.md).
// Chỉ có hàm thuần trả về chuỗi hoặc dữ liệu, không đụng DOM: chạy được trong node (scripts/desks-test.mjs).
import { missing } from './release.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const COLORS = ['peri', 'mint', 'butter', 'peach', 'rose'];
export const MAX = 8; // số tab tối đa, như daemon
export const GEAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

// Chấm của một tài khoản: chữ cái đầu trên màu của nó. Màu chỉ nhận tên token trong COLORS: giá trị này thành CSS.
export const initial = a => [...String(a?.name ?? '').trim()][0]?.toUpperCase() ?? '?';
export const dotStyle = a => { const c = COLORS.includes(a?.color) ? a.color : 'peri'; return `--c:var(--${c});--ct:var(--${c}-t)`; };

/* Mức dùng gói của một tài khoản (`limits` của src/wire.js). Chỉ nói về chính tài khoản đó: không câu nào nhắc hay gợi ý dùng tài khoản khác. */
const NEAR = 75, STALE = 3600_000; // từ bao nhiêu phần trăm thì tab hiện con số · khung không có giờ đặt lại: số đo dùng được bao lâu (ms)
const two = n => String(n).padStart(2, '0');
const hm = d => `${two(d.getHours())}:${two(d.getMinutes())}`, dm = d => `${d.getDate()}/${d.getMonth() + 1}`;
/** Lúc `ms`: cùng ngày với `now` thì "19:20", khác ngày thì "07:00 31/12". `short` (chỗ hẹp trên tab): khác ngày thì chỉ ngày, trừ khi còn dưới 12 giờ: "00:38" lúc 22:38 không thể đọc nhầm là giờ đã qua. */
export function clock(ms, now, short = false) {
  const d = new Date(ms), today = d.toDateString() === new Date(now).toDateString();
  return today || (short && ms - now < 12 * 3600_000) ? hm(d) : short ? dm(d) : `${hm(d)} ${dm(d)}`;
}
/** Những gì còn đúng lúc `now` → {level: null|'ok'|'near'|'full', used, until, rows}. Trong một khung mức dùng chỉ tăng, nên số cũ vẫn là mức tối thiểu tới giờ
 *  đặt lại; qua giờ đó thì bỏ khung, không đoán là 0. Giới hạn riêng của một model chỉ nằm ở `rows`: hết nó thì tài khoản vẫn dùng được. */
export function usageOf(limits, now) {
  const rows = (Array.isArray(limits?.windows) ? limits.windows : []).filter(w => w.resets == null ? now - limits.at < STALE : now < w.resets);
  const all = rows.filter(w => w.kind !== 'model'), hit = all.filter(w => w.hit);
  if (!all.length) return { level: null, used: 0, until: null, rows };
  const used = Math.max(...all.map(w => w.used)), until = hit.length && hit.every(w => w.resets != null) ? Math.max(...hit.map(w => w.resets)) : null;
  return { level: hit.length ? 'full' : used >= NEAR ? 'near' : 'ok', used, until, rows };
}
const windowName = w => w.kind === 'five_hour' ? '5 giờ' : w.kind === 'seven_day' ? 'Tuần' : w.kind === 'model' ? `Tuần, riêng ${w.name}` : 'Giới hạn khác';
/** Các khung thành một dòng, cho lời khi rê chuột và trình đọc màn hình. */
const usageSay = (rows, now) => rows.map(w => `${windowName(w)}: ${w.hit ? 'đã dùng hết' : w.used + '%'}${w.resets == null ? '' : `, đặt lại ${clock(w.resets, now)}`}.`).join(' ');

/** Các tab. counts: {[id]: {you, run}} số card Cần bạn và Đang chạy của từng bàn; chỉ tab đang ẩn mới hiện. */
export function tabsHtml(list, cur, counts = {}, now = Date.now()) {
  return list.map(a => {
    const on = a.id === cur, n = on ? {} : counts[a.id] ?? {}, name = esc(a.name), u = usageOf(a.auth === false ? null : a.limits, now), told = esc(usageSay(u.rows, now));
    const mark = on ? GEAR : n.you ? `<b class="tc">${n.you}</b>` : n.run ? '<i class="tr"></i>' : '';
    const say = on ? `${name}, đang mở. Bấm để mở cài đặt tài khoản` : name + (n.you ? `, ${n.you} việc cần bạn` : n.run ? ', đang chạy' : '');
    const use = u.level === 'full' ? `<span class="tu">hết${u.until ? ` tới ${clock(u.until, now, true)}` : ''}</span>` : u.level === 'near' ? `<span class="tu">${u.used}%</span>` : '';
    return `<button class="tab${on ? ' on' : ''}" role="tab" aria-selected="${on}" data-desk="${esc(a.id)}" title="${on ? 'Cài đặt tài khoản này' : name}${told ? '\n' + told : ''}" aria-label="${say}${told ? '. ' + told : ''}">`
      + `<span class="dot${u.level ? ' use' : ''}${u.level === 'full' ? ' full' : ''}" style="${dotStyle(a)}${u.level ? `;--u:${u.used}` : ''}">${esc(initial(a))}</span><span class="tn">${name}</span>${use}${mark}</button>`;
  }).join('');
}

const SAVED = { // vì sao bàn đã lưu không về được (SAVED_CODES, VIEW_CODES của src/wire.js)
  corrupt: 'File lưu bàn này bị hỏng nên bàn bắt đầu trống. File cũ vẫn được giữ trong ~/.deskpocket.',
  newer: 'Bàn này do bản DeskPocket mới hơn lưu nên chưa mở được ở đây. File cũ vẫn được giữ trong ~/.deskpocket.',
  unread: 'Không đọc được file lưu bàn này, hoặc file quá lớn. File được để yên, việc mới trên bàn sẽ không được lưu trong lần chạy này.',
  'closed-corrupt': 'File lưu Đã đóng của bàn này bị hỏng nên danh sách bắt đầu trống. File cũ vẫn được giữ trong ~/.deskpocket.',
  'closed-newer': 'Danh sách Đã đóng của bàn này do bản DeskPocket mới hơn lưu nên chưa mở được ở đây. File cũ vẫn được giữ trong ~/.deskpocket.',
  'closed-unread': 'Không đọc được file lưu Đã đóng của bàn này, hoặc file quá lớn. File được để yên, và trong lần chạy này không đóng được card nào.',
  'view-too-big': 'Ghi chú và chữ đang gõ trên bàn này quá dài nên chỗ sắp xếp mới chưa được lưu. Hãy bớt chữ.',
  'view-bad': 'Chỗ sắp xếp mới của bàn này chưa lưu được.',
};
/** Máy chưa có Claude Code đi kèm SDK (bản cài còn đang tải: `missing` của src/release.js; máy có cài CLI riêng cũng không thay được: DeskPocket chỉ chạy bản đi kèm). Daemon không gửi `agent` thì coi như có. */
const noAgent = a => a?.agent === false;
const SAMPLE = '<a class="btn" href="?mock" target="_blank" rel="noopener">Xem bản mẫu</a>'; // chạy được mà không cần agent
/** Kết nối chung (backend.onStatus) gộp với tài khoản đang xem → chấm kết nối và viên thuốc báo. show: có hiện viên thuốc không. */
export function notice(conn, acct, now = Date.now()) {
  if (conn.connected === false) return { color: 'rose', text: conn.note, show: true, action: null };
  if (conn.connected === null) return { color: 'butter', text: conn.note, show: false, action: null };
  if (noAgent(acct)) { const m = missing(conn.agent); return { color: m.loading ? 'butter' : 'rose', text: m.text, show: true, action: m.loading ? null : m.retry ? 'agent-get' : 'agent' }; }
  if (acct?.auth === false) return { color: 'rose', text: 'Tab này chưa đăng nhập Claude.', show: true, action: 'login' };
  const kept = [acct?.saved, acct?.savedClosed].filter(k => Object.hasOwn(SAVED, k ?? '')).map(k => SAVED[k]).join(' '); // của bàn và của Đã đóng: không che nhau
  if (kept) return { color: 'butter', text: kept, show: true, action: 'saved' };
  return { color: 'mint', show: false, action: null,
    text: `Đã nối với DeskPocket${acct?.email ? ` · ${acct.email}` : ''}${usageOf(acct?.limits, now).level === 'full' ? ' · chạm giới hạn dùng Claude' : ''}${conn.pages > 1 ? ` · ${conn.pages} nơi đang mở bàn này` : ''}` };
}

/** Menu của nút `+`. `agent` false: không có gì để chọn, nói vì sao và dẫn tới bản mẫu. Còn lại: các instance chưa mở (`list`: tên từ backend.desks.instances()), rồi ô gõ tạo instance mới. Tên là dữ liệu ngoài: escape. */
export function addMenuHtml(list, agent = true, getting) {
  if (!agent) { const m = missing(getting); return `<div class="mh">Chưa có agent nào để chọn</div><div class="mnote">${m.text} ${m.tip}</div>${SAMPLE}`; }
  return (list.length ? '<div class="mh">Mở instance</div>' + list.map(id =>
    `<button class="mi" data-inst="${esc(id)}">${esc(id)}<small>${id === 'claude' ? 'Đăng nhập mặc định của Claude Code trên máy' : `~/.${esc(id)}`}</small></button>`).join('') : '')
    + '<div class="mh">Tạo instance mới</div><label class="mnew"><span>claude-</span><input maxlength="33" placeholder="tên" aria-label="Tên instance mới, sau claude-" autocomplete="off" autocapitalize="off" spellcheck="false"></label>'
    + '<div class="mtip">Gõ tên rồi nhấn Enter.</div>';
}
/** Phần tên gõ sau `claude-` → {id} hoặc {error}; cùng luật với daemon (daemon/accounts.js). */
export function newInstance(typed) {
  const t = String(typed).trim();
  if (!t) return { error: 'Hãy gõ tên cho instance mới' };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t)) return { error: 'Tên chỉ gồm chữ thường không dấu, số và dấu gạch nối' };
  if (t.length > 33) return { error: 'Tên dài tối đa 33 ký tự' };
  return { id: 'claude-' + t };
}

const COLOR_NAME = { peri: 'Tím xanh', mint: 'Xanh bạc hà', butter: 'Vàng bơ', peach: 'Cam đào', rose: 'Hồng' };
/** Một dòng của hộp Cài đặt: tên và mô tả bên trái, điều khiển bên phải. ctl(attrs): HTML của điều khiển, nhận các thuộc tính nối nó với tên và mô tả.
 *  name, desc là HTML đã escape · warn: mô tả là lời cảnh báo. */
export const row = (id, name, desc, ctl, warn = false) => `<div class="set"><div><label for="s-${id}" id="s-${id}-n">${name}</label>${desc ? `<p class="hint${warn ? ' warn' : ''}" id="s-${id}-d">${desc}</p>` : ''}</div>${
  ctl(`id="s-${id}" aria-labelledby="s-${id}-n"${desc ? ` aria-describedby="s-${id}-d"` : ''}`)}</div>`;
const btn = (act, text, cls = '') => `<button class="btn${cls}" data-do="${act}">${text}</button>`;

/** Mục "Mức dùng" của trang Tài khoản; src/panel.js vẽ nó riêng, vì nó đổi sau mỗi lượt. Chưa đăng nhập hay đang hỏi lần đầu thì trống. */
export function usageHtml(a, now) {
  if (a.auth !== true) return '';
  const { rows } = usageOf(a.limits, now), hint = t => `<p class="hint">${t}</p>`;
  return '<h3 class="pn-sec">Mức dùng</h3>' + (rows.length
    ? `<div class="uses" style="${dotStyle(a)}">${rows.map(w => { const name = esc(windowName(w)); return `<div class="use1"><b>${name}</b><span>${w.hit ? 'Đã hết' : w.used + '%'}</span>`
      + `<i role="meter" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${w.used}" style="--u:${w.used}"></i>${w.resets == null ? '' : `<small>Đặt lại lúc ${clock(w.resets, now)}</small>`}</div>`; }).join('')}</div>`
      + hint(`Đo lúc ${clock(a.limits.at, now)}, tính cả phần dùng ngoài DeskPocket.`)
    : a.limits && !a.limits.windows.length ? hint('Claude không báo giới hạn gói cho tài khoản này.')
    : hint('Chưa có số. Hỏi Claude một câu, hoặc bấm Kiểm tra lại.'));
}

/** Trang "Tài khoản" của hộp Cài đặt, nói về tài khoản `a` của bàn đang xem. Dòng tên luôn là phần tử đầu (src/panel.js giữ nó lại khi đang gõ).
 *  list: mọi tài khoản · claude: mặc định cho card mới của bàn này · cfg: các lựa chọn {model, mode, effort} dạng [[id, nhãn]] (CFG của src/controls.js)
 *  login: đăng nhập được ở đây (không: trang ở thiết bị khác) · tabs: đóng được tab ở đây · asking: đang hỏi lại trước khi đóng tab · risk: lời cảnh báo của chế độ quyền đang chọn. Email, tên, gói, lỗi là dữ liệu ngoài: escape hết. */
export function settingsHtml(a, list, claude, cfg, { asking = false, risk = '', login = true, tabs = true, getting } = {}) {
  const gone = missing(getting);
  // cùng email mà khác gói (Team và Max) thì mỗi gói một giới hạn: chỉ nói trùng, không nói chung giới hạn
  const twin = a.auth === true && a.email ? list.find(o => o.id !== a.id && o.auth === true && o.email === a.email) : null;
  // Trước khi phát hành cho người khác: phải bỏ cách đăng nhập gói Claude (data-kind="claude") hoặc được Anthropic duyệt
  // (docs/ARCHITECTURE.md mục 2, dòng "Đăng nhập").
  const [color, say, btns, tip = ''] = !login && !a.login && a.auth === false && !noAgent(a) ? ['rose', 'Chưa đăng nhập', btn('check', 'Kiểm tra lại'), 'Đăng nhập làm trên máy đang chạy DeskPocket.'] : a.login ? ['butter', login ? 'Trình duyệt đang mở trang đăng nhập. Xong ở đó thì quay lại đây.' : 'Đang đăng nhập trên máy đang chạy DeskPocket.', login ? btn('cancel', 'Hủy') : '']
    : noAgent(a) ? [gone.loading ? 'butter' : 'rose', gone.text, (gone.loading ? '' : gone.retry ? btn('fetch', 'Thử lại') : btn('check', 'Kiểm tra lại')) + SAMPLE, gone.tip]
    : a.auth === true ? ['mint', [a.email, a.plan].filter(Boolean).map(esc).join(' · ') || 'Đã đăng nhập',
      btn('check', 'Kiểm tra lại')] // không có Đăng xuất: instance gắn với một tài khoản
    : a.auth === false ? ['rose', 'Chưa đăng nhập',
      '<button class="btn pri" data-do="login" data-kind="claude">Đăng nhập bằng gói Claude</button>'
      + '<button class="btn" data-do="login" data-kind="console">Dùng Console (trả theo lượt dùng)</button>'
      + SAMPLE, 'Chưa có tài khoản Claude? Bạn vẫn xem được bản mẫu.']
    : ['butter', 'Đang hỏi Claude Code…', ''];
  const pick = (k, head, desc = '', warn = false) => row(k, head, desc, at => `<select ${at} data-cfg="${k}">${cfg[k].map(([v, l]) =>
    `<option value="${esc(v)}"${v === claude[k] ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`, warn);
  return `${row('name', 'Tên', 'Hiện trên tab, tối đa 24 ký tự.', at => `<input ${at} data-acct="name" value="${esc(a.name)}" maxlength="24" autocomplete="off" spellcheck="false">`)}
    ${row('color', 'Màu', '', at => `<div ${at} class="acols" role="group">${COLORS.map(c =>
      `<button class="acol${c === a.color ? ' on' : ''}" data-color="${c}" style="${dotStyle({ color: c })}" aria-label="${COLOR_NAME[c]}" title="${COLOR_NAME[c]}" aria-pressed="${c === a.color}"></button>`).join('')}</div>`)}
    <h3 class="pn-sec">Kết nối</h3>
    <div class="conn"><p class="astat" style="--c:var(--${color})">${say}</p>
    <p class="hint">${a.main ? 'claude · đăng nhập mặc định của Claude Code trên máy' : `${esc(a.id)} · ~/.${esc(a.id)}`}</p>
    ${a.error ? `<p class="hint warn">${esc(a.error)}</p>` : ''}
    ${twin ? `<p class="hint">Đang trùng tài khoản với tab ${esc(twin.name)}${twin.plan === a.plan ? ', nên hai tab dùng chung một giới hạn' : ''}.</p>` : ''}
    ${tip ? `<p class="hint">${tip}</p>` : ''}
    ${btns ? `<div class="btns wrap">${btns}</div>` : ''}</div>
    <div class="usage"></div>
    <h3 class="pn-sec">Mặc định cho card mới</h3>
    ${pick('model', 'Model')}${pick('mode', 'Chế độ quyền', risk && esc(risk) + '.', claude.mode === 'bypass')}${pick('effort', 'Mức suy nghĩ')}
    ${list.length < 2 || !tabs ? '' : asking
      ? `<div class="adel"><p>Đóng tab này? Card được giữ lại, mở lại tab thì xem lại được. Đăng nhập của instance giữ nguyên.</p><div class="btns">${btn('keep', 'Thôi')}${btn('remove', 'Đóng', ' danger')}</div></div>`
      : btn('ask', 'Đóng tab này', ' quiet')}`;
}
