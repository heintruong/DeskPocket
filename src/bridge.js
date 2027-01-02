// Backend thật: nối với daemon (daemon/server.js) qua SSE `/events` + `POST /msg` (docs/ARCHITECTURE.md mục 6).
// Chỉ đổi bàn qua `desk`. Camera, nhân vật, ăn mừng suy ra từ trạng thái card ở đây; daemon không biết tới chúng.
import { VERSION, FROM_DAEMON, MAX_FILE, MAX_PAGES, MAX_TABS, MAX_DEVICES, check, cleanPatch, uuid } from './wire.js';
import { readView, readPart, mergeView, diffView, rebase, isId, hold } from './record.js';
import { SAY, thumbOf } from './attach.js';
import { WHY } from './release.js';

const LOST = 'Mất kết nối với DeskPocket. Đang nối lại…';
const FULL = `Đã đủ ${MAX_PAGES} nơi đang mở bàn này. Đóng bớt một nơi thì trang này tự vào.`, TABS = `Thiết bị này đang mở đủ ${MAX_TABS} trang DeskPocket. Đóng bớt một trang thì trang này tự vào.`;
const GONE = left => `DeskPocket đang tự gỡ khỏi máy, xong trong khoảng nửa phút. Còn vài thứ bạn tự bỏ nếu có: ${left.length ? 'DeskPocket trong Applications (kéo vào Thùng rác), ' : ''}biểu tượng ứng dụng và tiện ích DeskPocket trong trình duyệt, file đã tải về.`;
const QUIT = { local: 'DeskPocket đã tắt, bàn của bạn đã được lưu. Mở lại DeskPocket trên máy này để dùng tiếp.', remote: 'DeskPocket ở máy kia đã tắt. Mở lại nó ở máy đó để dùng tiếp.' };
const ENDED = 'Card này không còn ở DeskPocket. Hãy tải lại trang.';
// mã về card (CARD_CODES của src/wire.js) → lời cho người dùng
const CODES = {
  'folder-gone': 'Thư mục làm việc của card này không còn, nên card chỉ để xem. Đưa thư mục về chỗ cũ rồi tải lại trang để hỏi tiếp.',
  'apart-gone': 'Bản riêng của card này không còn trên đĩa, nên card chỉ để xem. Phần đã commit trên nhánh của nó vẫn ở trong repo: ở nhánh đó, hoặc ở nhánh đã gộp nó.',
  'apart-rest': 'Bản riêng của card này đã xóa dở, nên card chỉ để xem. Phần đã làm nằm ở nhánh git của nó. Vào Cài đặt → Bản riêng để xóa nốt.',
  'apart-leaving': 'Bản riêng của card này đang được xóa nên câu này chưa chạy. Nếu sau đó nó vẫn còn thì hỏi lại được.',
  'apart-running': 'Claude còn đang làm ở bản riêng này. Đợi xong rồi đưa về.',
  'apart-bad': 'Bản riêng cần một thư mục làm việc. Chọn thư mục rồi hỏi lại.',
  'apart-no-git': 'Máy này chưa có git, hoặc git cũ hơn bản 2.26. Cài git mới rồi thử lại, hoặc tắt Bản riêng.',
  'apart-repo': 'Thư mục này không phải repo git nên không tạo được bản riêng. Tắt Bản riêng để hỏi thẳng trong thư mục.',
  'apart-empty': 'Repo này chưa có commit nào. Commit một lần rồi thử lại, hoặc tắt Bản riêng.',
  'apart-sub': 'Thư mục này chưa được commit nên bản riêng sẽ không có nó. Commit rồi thử lại, hoặc tắt Bản riêng.',
  'apart-long': 'Có file mang đường dẫn quá dài với Windows nên không tạo được bản riêng. Bật git config core.longpaths true, hoặc tắt Bản riêng.',
  'apart-program': 'Cấu hình git của repo này tự khai chương trình riêng (bộ lọc, hook) hoặc nạp thêm file cấu hình khác, nên DeskPocket không tạo bản riêng ở đây. Hãy tắt Bản riêng.',
  'apart-filter': 'Cấu hình git của máy này (thường ở ~/.gitconfig) có hook, hoặc bộ lọc mà repo này dùng tới (như git-crypt). DeskPocket chặn chương trình chạy cùng git khi tạo bản riêng trên macOS. Hãy tắt Bản riêng.',
  'apart-config': 'Cấu hình git của máy này (thường ở ~/.gitconfig) nạp một file ở chỗ cất bí mật, như ~/.ssh hay ~/.docker. DeskPocket không cho git đọc chỗ đó khi tạo bản riêng. Dời file ấy ra nơi khác, hoặc tắt Bản riêng.',
  'apart-volume': 'Bản riêng chưa dùng được với repo ở ổ đĩa khác với thư mục nhà. Hãy tắt Bản riêng.',
  'apart-name': 'Repo này có sẵn một nhánh tên deskpocket, nên git không tạo được nhánh deskpocket/… cho bản riêng. Đổi tên nhánh đó, hoặc tắt Bản riêng.',
  'apart-remote': 'Bản riêng chưa dùng được với repo ở ổ mạng, hay repo lấy dữ liệu từ chỗ khác. Hãy tắt Bản riêng.',
  'apart-fail': 'Không tạo được bản riêng, và repo vẫn như cũ. Hãy thử lại, hoặc tắt Bản riêng.',
  'folder-own': 'Đây là chỗ DeskPocket cất dữ liệu của chính nó nên Claude không làm việc ở đây được. Hãy hỏi trong một thư mục khác.',
  'closed-gone': 'Việc này không còn trong Đã đóng.',
  'closed-busy': 'Việc này còn đang dừng nên chưa mở lại được. Nó vẫn nằm trong Đã đóng, hãy thử lại sau vài giây.',
  'closed-stay': 'Không mở lại được việc này. Nó vẫn nằm trong Đã đóng.',
  'closed-huge': 'Việc này dài quá nên chưa xem trước được. Mở lại thì đọc được đủ.',
  'closed-shut': 'Không ghi được file Đã đóng nên chưa cất card này. Card vẫn ở trên bàn.',
  'closed-big': 'Nhánh này quá lớn nên không cất một lần được. Hãy đóng từng card con trước.',
  'closed-stuck': 'Không lưu được một card của nhánh này nên chưa cất. Card vẫn ở trên bàn.',
  'pages-full': FULL, 'page-gone': 'Trang này chưa nối với DeskPocket. Hãy thử lại.',
  'term-gone': 'Phiên này không còn nữa.',
  'term-empty': 'Phiên này chưa có câu nào làm xong nên chưa đưa lên bàn được. Hãy thử lại khi Claude trả lời xong ở bên đó.',
  'term-fail': 'Không đọc được phiên Claude Code. Hãy thử lại.',
  'made-none': 'Card này không còn giữ file đó nữa.',
  'made-gone': 'File không còn ở chỗ cũ.',
  'made-open': 'Máy không mở được trình quản lý file.',
  'remote-bad': 'Không dùng được địa chỉ này. Địa chỉ mạng phải đang có trên máy; địa chỉ riêng phải có dạng https://tên-máy, không kèm đường dẫn.',
  'remote-plain': 'Mạng này không mã hóa nên chưa dùng được. Hãy chọn một mạng riêng như Tailscale.',
  'remote-port': 'Cổng dành cho thiết bị khác đang bị một chương trình khác dùng. Chạy DeskPocket với --remote-port và một số khác.',
  'remote-local': 'Việc này chỉ làm được trên máy đang chạy DeskPocket.',
  'remote-denied': 'Hệ điều hành không cho mở cổng dành cho thiết bị khác. Chạy DeskPocket với --remote-port và một số khác.',
  'remote-full': `Đã đủ ${MAX_DEVICES} thiết bị. Gỡ bớt một thiết bị rồi thêm lại.`,
  'remote-off': 'Kết nối chưa bật, hoặc mạng đã chọn đang không có trên máy.',
  'remote-save': 'Đã đổi, nhưng không ghi được cài đặt nên lần khởi động sau sẽ về như cũ.',
  'deny-big': 'Luật cấm của dự án và của riêng bạn cộng lại quá nhiều (tối đa 200 luật, 8.000 ký tự) nên Claude chưa chạy. Gộp bớt permissions.deny trong settings.json, settings.local.json của dự án hoặc settings.json của bạn rồi thử lại.',
  'deny-big-apart': 'Luật cấm của dự án và của riêng bạn cộng lại nhiều hơn mức một bản riêng chứa được, vì mỗi luật phải chặn ở cả bản riêng lẫn thư mục chính, nên Claude chưa chạy. Gộp bớt permissions.deny trong các file settings, hoặc hỏi lại mà không bật bản riêng.',
  'stalled': 'Việc này treo nhiều lần liên tiếp nên DeskPocket đã dừng. Hỏi tiếp để đổi cách làm, hoặc bấm Thử lại để chạy lại câu này.',
  'session-gone': 'Claude Code đã dọn cuộc trò chuyện cũ của card này. Hỏi lại thì Claude bắt đầu cuộc trò chuyện mới, kèm các câu bạn đã hỏi.',
};
const said = e => Object.hasOwn(CODES, e ?? '') ? CODES[e] : e; // `error` của card và của lượt: mã, hoặc chữ sẵn có
const worded = d => { // cả một card
  if (d?.error) d.error = said(d.error);
  if (Array.isArray(d?.turns)) for (const t of d.turns) if (t?.error) t.error = said(t.error);
  return d;
};
const LOOK = 1000; // ms giữa hai lần xem bố cục có đổi không
const reload = { label: 'Tải lại trang', run: () => location.reload() };

let desk = null;           // giao diện đưa vào lúc mở (`backend.open`), trước mọi tin về card
let es = null, req = 0, page = ''; // page: mã của trang này, daemon cho mỗi lần nối
let byId = new Map();      // id của daemon → card
let idOf = new WeakMap();  // card → id của daemon
const last = new WeakMap(); // trạng thái cuối daemon báo (card.status có thể đã đổi trước vì người dùng vừa bấm)
const dirs = new Map();    // thư mục đang hỏi cho hộp chọn → hàm trả lời
const lists = new Map();   // thư mục → danh sách file cho menu `@`
let accts = null;          // tài khoản (mỗi tài khoản một tab, một bàn) như daemon báo; null: chưa nối lần nào
const recent = new Map();  // id tài khoản → thư mục vừa hỏi ở bàn đó, mới nhất trước (daemon chỉ gửi lại danh sách khi tài khoản đổi)
const adding = new Set();  // `desks.add()` đang chờ danh sách có id mới: {id, ok, no}
const asked = new Map();   // id câu vừa hỏi từ ô "Hỏi Claude" → {atts, cfg}: file đính kèm và cấu hình của nó. Lúc hỏi chưa có card nào để giữ
const checked = new Set(); // tài khoản đã nhờ daemon hỏi lại vì vừa trả lời được

const locked = new WeakMap(); // card chỉ để xem → vì sao
const views = new Map();   // id tài khoản → bố cục đang dùng để dựng lại bàn
const shown = new Set();   // bàn đã dựng xong từ `desk`: từ đó bố cục ở trang này mới đáng gửi
const guests = new Set();  // id card mà daemon chưa cho biết chỗ (thường do trang khác vừa tạo): chỗ của nó ở trang này là tạm, chưa báo daemon
const known = new Map();   // id tài khoản → bố cục daemon đang giữ, theo các tin `desk` và `view`: khác nó là chưa gửi
const looks = new Map();   // id tài khoản → các phần vừa gửi mà daemon đã trả lời: nhận, hoặc từ chối (JSON)
const flying = new Map();  // id tài khoản → các phần đang gửi
const trips = new Set();   // các lần gửi bố cục chưa có trả lời
const stay = new Map();    // id card bạn đang đứng trong ô gõ lúc trang khác đổi nháp của nó → chữ của bạn, giữ tới khi bạn gõ tiếp (thì của bạn thắng) hay rời ô (thì theo trang kia)
const cfgs = new WeakMap(), CFG_KEYS = ['model', 'effort', 'mode']; // card → cấu hình daemon đang giữ cho nó. `card.cfg` khác ở đâu thì đó là chip bạn đã đổi mà chưa gửi
const asks = new WeakMap(); // card → id quyết định đang mở trên nó
const read = new Map();    // id tài khoản → mã về bản lưu mà người dùng đã bấm "Đã hiểu"
const shut = new Map();    // id tài khoản → kho "Đã đóng" của bàn đó, như daemon báo
const coming = new Map();  // mục đang nhờ mở lại ở trang này → bàn của nó: nhánh về đủ thì đưa vào tầm nhìn
const landing = new Set(); // card tách từ một phiên Claude Code mà `restore` tới sau `ok`: về thì đưa vào tầm nhìn
const boxNotes = new Map(), boxRead = new Map(); // như `notes`, `read`, cho file kho "Đã đóng"
const notes = new Map();   // id tài khoản → mã về bản lưu mà người dùng cần biết (src/desks.js, `notice`)

/* ===== trạng thái kết nối: connected null = đang nối ===== */
const st = { connected: null, note: 'Đang nối với DeskPocket…', action: null };
let listener = () => {}, onDesks = () => {}, onFiles = () => {}, onClosed = () => {}, onRemote = () => {}, onOwns = () => {}, remote = null, opened; // remote: tin `remote` gần nhất
const ready = new Promise(r => { opened = r; });
function status(patch) {
  Object.assign(st, patch);
  if (st.connected) st.note = 'Đã nối với DeskPocket'; // email, giới hạn, chưa đăng nhập: giao diện ghép từ tài khoản đang xem
  listener({ ...st });
}
const tell = () => { if (accts) onDesks(accts.map(a => ({ ...a, saved: notes.get(a.id) ?? null, savedClosed: boxNotes.get(a.id) ?? null }))); };
function setAccounts(list) {
  for (const a of list) if (a.auth !== accts?.find(x => x.id === a.id)?.auth) checked.delete(a.id); // chỉ khi đăng nhập đổi: danh sách còn được gửi lại sau mỗi lần đo mức dùng
  accts = list;
  const has = id => list.some(a => a.id === id);
  for (const [k, c] of byId) if (!has(c.desk)) { byId.delete(k); idOf.delete(c); } // tab đã bị xóa: daemon đã bỏ card của nó
  for (const m of [shown, known, looks, notes, read, shut, boxNotes, boxRead]) for (const id of [...m.keys()]) if (!has(id)) m.delete(id);
  for (const w of adding) if (has(w.id)) { adding.delete(w); w.ok(w.id); }
  tell();
}

/** Mất kết nối: bàn đứng yên như đang thấy, chỉ không gửi gì được. Việc đang chạy ra sao thì trang không biết: nối lại, bản chụp của daemon sẽ nói. */
function lost(note, action = null, quit = false) { // quit: có người tắt DeskPocket, không phải sự cố để báo
  const had = st.connected;
  lists.clear(); asked.clear(); landing.clear(); // danh sách tài khoản thì giữ: tab và mức dùng vẫn hiện
  for (const w of adding) w.no(new Error('Mất kết nối với DeskPocket. Nối lại được thì thử lại.'));
  adding.clear();
  status({ connected: false, note, action });
  tell();
  if (had && !quit) desk?.lost(); // một lần cho cả sự kiện; các lần thử nối lại sau đó không tính
  opened();
}
let moving = false; // daemon vừa báo đang chuyển sang bản khác
/** Trang này đã cũ so với daemon. Vừa đổi bản mà ở đây không còn gì chưa lưu (camera thì không kể) thì tự tải lại; còn thì để bạn bấm. */
function old(note) {
  const unsaved = () => desk?.unsaved?.() || [...shown].some(on => { const { cam, ...rest } = diffView(known.get(on), layoutOf(on)) ?? {}; return Object.keys(rest).length; });
  lost(note, reload); if (moving && !unsaved()) reload.run();
  moving = false;
}
const OUT = 'Thiết bị này đã được gỡ khỏi DeskPocket. Muốn vào lại thì thêm thiết bị trên máy rồi quét mã mới.';
/** Bị từ chối (401). Ở thiết bị khác, một file tĩnh cho biết vì sao: đã gỡ thì cả nó cũng 401. Còn lại là daemon chạy lại nên token mới, cookie của trang này không dùng được nữa. */
async function stale() {
  es?.close(); es = null;
  const out = remote?.side === 'remote' && (await fetch('/src/wire.js', { cache: 'no-store' }).catch(() => null))?.status === 401;
  if (out) lost(OUT); else old('DeskPocket vừa khởi động lại');
  return new Error(out ? OUT : 'DeskPocket vừa khởi động lại. Hãy tải lại trang.');
}
const send = (msg, more) => fetch('/msg', { method: 'POST', headers: { 'dp-page': page }, body: JSON.stringify(msg), ...more });

function connect(quiet) { // quiet: tự thử lại, giữ nguyên thông báo mất kết nối
  es?.close();
  if (!quiet) status({ connected: null, note: 'Đang nối với DeskPocket…', action: null });
  const me = es = new EventSource('/events');
  me.onmessage = e => {
    if (es !== me) return;
    let m; try { m = JSON.parse(e.data); } catch {}
    const bad = check(FROM_DAEMON, m);
    if (bad) return console.warn(`[bridge] bỏ qua tin từ daemon: ${bad}`);
    if (['root', 'child', 'restore'].includes(m.t) && !isId(m.id)) return console.warn('[bridge] bỏ qua card có id lạ'); // id vào thẳng trang
    ON[m.t]?.(m);
  };
  me.onerror = async () => {
    if (es !== me) return;
    lost(st.connected === null ? 'Chưa nối được với DeskPocket. Đang thử lại…' : st.connected ? LOST : st.note);
    if (me.readyState !== EventSource.CLOSED) return; // lỗi mạng: EventSource tự nối lại
    // Server từ chối thì EventSource bỏ hẳn mà không nói mã nào: hỏi lại bằng một tin trống. 401 là token cũ; còn lại thì tự thử tiếp, đủ chỗ thì nói ra.
    const r = await send({}).catch(() => null), why = r?.status === 409 ? await r.json().catch(() => null) : null;
    if (es !== me) return;
    if (r?.status === 401) return stale();
    if (why?.code === 'pages-full') status({ connected: false, note: why.max === MAX_TABS ? TABS : FULL });
    setTimeout(() => { if (es === me) connect(true); }, 3000);
  };
}

/* ===== bố cục: xem theo nhịp thay vì móc vào từng chỗ làm nó đổi, nên không sót chỗ nào ===== */
/** Bố cục của bàn `on` để báo daemon. Không kể: chỗ tạm của card (`guests`), trừ khi bạn đã dời nó hay gõ vào nó ở đây; chữ cũ trong ô bạn đang đứng (`stay`). */
function layoutOf(on) {
  const view = desk.layout(on), was = known.get(on)?.cards;
  for (const id of guests) { const p = view.cards[id]; if (p && !p.moved && !p.draft) delete view.cards[id]; }
  for (const [id, text] of stay) { const p = view.cards[id]; if (!p) continue; if ((p.draft ?? '') === text) p.draft = was?.[id]?.draft; else stay.delete(id); }
  return view;
}
/** Bạn đã rời ô gõ: nháp của trang khác vào ô. */
function letIn(on) {
  const at = desk.writing?.(on), now = desk.layout(on).cards;
  for (const [id, text] of stay) if (id !== at && now[id]) {
    stay.delete(id);
    if ((now[id].draft ?? '') === text) desk.arrange(on, { cards: { [id]: { ...now[id], draft: known.get(on)?.cards[id]?.draft } } });
  }
}
function saveLooks(leaving = false) {
  if (!st.connected) return;
  for (const on of shown) {
    letIn(on);
    const part = diffView(known.get(on), layoutOf(on)), j = JSON.stringify(part);
    if (!part) { looks.delete(on); continue; }
    if (j === looks.get(on) || j === flying.get(on) || flying.has(on) && !leaving) continue; // từng tin một: tin cũ không tới sau tin mới
    flying.set(on, j);
    const over = code => { // daemon đã trả lời: không gửi lại đúng các phần này. Không tới được daemon thì nhịp sau gửi lại
      looks.set(on, j); if (!code && part.cam && known.has(on)) known.get(on).cam = part.cam; // phần khác thì tin `view` báo về
      const now = notes.get(on), mine = m => !!m?.startsWith('view-');
      if (!code && mine(read.get(on))) read.delete(on);
      if (now !== code && (code ? !now && read.get(on) !== code : mine(now))) { notes.set(on, code); tell(); } // lời khác đang chờ đọc thì không đè
    };
    const trip = post({ t: 'view', acct: on, view: part }, { keepalive: leaving && j.length < 20000 }) // keepalive chỉ nhận thân nhỏ
      .then(() => over(null), e => { if (e.code?.startsWith('view-')) over(e.code); })
      .finally(() => { trips.delete(trip); if (flying.get(on) === j) flying.delete(on); });
    trips.add(trip);
  }
}
setInterval(() => saveLooks(), LOOK);
globalThis.addEventListener?.('pagehide', () => saveLooks(true));
globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) saveLooks(true); });

/* ===== trình duyệt → daemon ===== */
const post = async (msg, more) => { const m = await reply(send({ ...msg, req: ++req }, more)); if (m.t !== 'ok') throw new Error('DeskPocket gặp lỗi. Hãy thử lại.'); return m; };
/** Câu trả lời của daemon; lỗi thành `Error` có lời cho người dùng, kèm `code` nếu daemon gửi mã, `lost` nếu không rõ daemon đã nhận tin chưa. */
async function reply(sent) {
  const r = await sent.catch(() => null);
  if (!r) throw Object.assign(new Error('Không gửi được tới DeskPocket. Hãy thử lại.'), { lost: true });
  if (r.status === 401) throw await stale();
  const m = await r.json().catch(() => null);
  if (!m || m.t === 'err') throw Object.assign(new Error(SAY[m?.code] ?? CODES[m?.code] ?? WHY[m?.code] ?? m?.message ?? 'DeskPocket gặp lỗi. Hãy thử lại.'), { code: m?.code, files: m?.files, lost: !m });
  return m;
}
/** Như `fetch('/blob')` nhưng báo tiến độ: `fetch` không làm được việc đó. */
const sendBig = (file, headers, tick) => new Promise((ok, no) => {
  const x = new XMLHttpRequest(); x.open('POST', '/blob');
  for (const k in headers) x.setRequestHeader(k, headers[k]);
  x.upload.onprogress = e => tick(e.loaded / e.total);
  x.onload = () => ok({ status: x.status, json: async () => JSON.parse(x.responseText) });
  x.onerror = no; x.send(file);
});
/** Tin về một card. Bị từ chối thì Promise bị từ chối: giao diện hiện lý do, trả chữ về ô gõ. */
async function to(card, msg, more) {
  const id = idOf.get(card);
  const why = backend.blocked(card);
  if (why) throw new Error(why);
  await post({ ...msg, acct: card.desk, card: id }, more);
}
let picks = null; // lần đổi chip còn trên đường: gửi lần lượt, tin sau không về trước tin trước
/** Việc dựa vào cấu hình daemon đang giữ: chờ các lần đổi chip tới nơi đã, không thì daemon chạy bằng mức cũ. */
const settled = f => picks ? picks.catch(() => {}).then(f) : f();

/* ===== daemon → bàn ===== */
function apply(card, patch) {
  if (!card || !desk.alive(card)) return;
  const was = last.get(card);
  desk.update(card, patch);
  if (patch.status && patch.status !== was) effects(card, patch);
}
function effects(card, { status: s, body }) {
  last.set(card, s);
  if (s === 'working') desk.mood(card, 'type');
  else if (s === 'wait') desk.mood(card, 'wait', 'cần bạn duyệt!');
  else if (s === 'done' && card.type === 'work' && body != null && !card.turns?.at(-1)?.events.some(x => x.k === 'compact' && !x.auto)) { // `done` không kèm `body` là đã dừng, còn lượt `/compact` thì chẳng có câu trả lời nào: không ăn mừng
    desk.celebrate(card); desk.mood(card, 'done', 'xong ✨');
    setTimeout(() => { if (last.get(card) === 'done') desk.mood(card, null); }, 2000);
  } else desk.mood(card, null);
}
/** @param mine trang này đã yêu cầu card đó: chỉ khi ấy camera mới trượt tới, và chỗ trang này xếp cho nó mới là chỗ thật */
function born(id, card, data, mine, cfg) {
  if (!card) return; // card cha vừa bị đóng
  cfgs.set(card, { ...cfg });
  byId.set(id, card); idOf.set(card, id);
  if (mine) { desk.focus(card); guests.delete(id); } else guests.add(id);
  if (data.status) effects(card, data);
}
const shotUrl = id => `/shot/${id}`;
/** Xếp hàng làm bản nhỏ của ảnh `id`: cho card, và cho daemon lưu. Ảnh gốc không còn hay không mở được thì card chỉ có tên ảnh. */
let line = Promise.resolve(); // từng ảnh một: giải mã một ảnh lớn tốn hàng trăm MB
const small = (c, id) => { line = line.then(() => smallOne(c, id)); };
async function smallOne(c, id) {
  if (!desk.alive(c) || c.turns?.some(t => t.shots?.some(s => s.id === id && s.thumb))) return; // trang khác đã làm xong
  try {
    const r = await fetch(shotUrl(id)); if (!r.ok) return;
    const data = await thumbOf(await r.blob(), Infinity);
    desk.shot(c, { id, thumb: data });
    await to(c, { t: 'thumb', shot: id, data });
  } catch {}
}
const ASK = { // how: (told, again), như ở `desk`
  perm: [(c, d, ...how) => desk.permission(c, { tool: d.tool, command: d.command, change: d.change, mcp: d.mcp, forCard: d.forCard, outside: d.outside }, ...how), 'cần bạn duyệt!'],
  plan: [(c, d, ...how) => desk.approve(c, { plan: d.plan }, ...how), 'duyệt giúp nha!'],
  choice: [(c, d, ...how) => desk.choose(c, { question: d.question, options: d.options, multi: d.multi, at: d.at }, ...how), 'hỏi bạn nè!'],
};
let app = null, release = null, onRelease = () => {}; // app: {version, kind, root} của daemon đang nối · release: tin `release` mới nhất
let auto = { cmd: false, mcp: false }, onAuto = () => {}, mine = false, note = null, ext = null; // mine: bạn vừa đổi công tắc ở trang này mà daemon chưa nhận · note: cài đặt thông báo · ext: thư mục của tiện ích trên máy này, daemon cho biết khi nối
const tellAuto = () => post({ t: 'auto', ...auto }).then(() => { mine = false; });
const tellNotify = () => post({ t: 'notify', ...note }).catch(() => {}); // ở thiết bị khác thì daemon từ chối: thông báo hiện trên máy đang chạy nó
const ON = {
  welcome(m) {
    if (m.version !== VERSION) { es.close(); es = null; return old('DeskPocket đã có bản mới'); }
    page = m.page; moving = false;
    lists.clear(); // danh sách hỏi lúc chưa nối thì không về trang này
    status({ connected: true, action: null, ...(st.agent && { agent: null }) });
    setAccounts(m.accounts); ext = m.ext ?? null; app = m.app ?? null; onRelease(release = null); // còn bản mới để nói thì tin `release` tới ngay sau
    if (m.auto && !mine) onAuto(auto = m.auto); // daemon đang giữ, dù còn trang khác hay không: theo điều đang áp dụng, trừ khi bạn vừa đổi trong lúc mất kết nối
    else tellAuto().catch(() => {}); // chưa trang nào nói từ lúc daemon chạy: trang này nói. Cả khi tắt, để trang vào sau không bật thay
    if (note) tellNotify();
    opened();
  },
  accounts: m => setAccounts(m.list),
  remote({ t, ...r }) { onRemote(remote = r); },
  quitting: m => { moving = !!m.next; lost(m.removed ? GONE(m.removed.left) : m.next ? `DeskPocket đang chuyển sang bản ${m.next}…${release?.move && app ? ` Thư mục cũ từ nay không dùng tới: ${app.root}. Có nạp tiện ích trình duyệt từ đó thì nạp lại trước khi xóa.` : ''}` : QUIT[remote?.side] ?? QUIT.local, null, true); },
  agent({ t, ...m }) { status({ agent: m }); },
  release({ t, ...m }) { onRelease(release = m.state === 'none' ? null : m); },
  owns: () => onOwns(),
  locked(m) { const c = byId.get(m.card), why = CODES[m.code] ?? CODES['apart-gone']; if (c) { locked.set(c, why); desk.lock(c, why); } }, // bản riêng của card vừa bị xóa
  pages(m) { status({ pages: m.n }); },
  // Bàn đã lưu: gỡ hết card đang có rồi dựng lại, nên nối lại bao nhiêu lần cũng không nhân đôi. Vừa đứt mạng mà trang này có chỗ sắp xếp hay chữ đang gõ chưa tới được daemon thì giữ đúng những phần đó
  desk(m) {
    const on = m.acct, kept = readView(m.view) ?? { cards: {}, notes: [] }, view = shown.has(on) ? rebase(known.get(on), layoutOf(on), kept) : kept; // nối lại thì bạn vẫn đang nhìn đúng chỗ cũ
    for (const id in m.held) if (view.cards[id] && !view.cards[id].draft?.startsWith(m.held[id])) hold(view, id, m.held[id]); // câu Claude chưa đọc: chữ gõ ở đây không biết daemon vừa trả nó lại
    for (const [k, c] of byId) if (c.desk === on) { byId.delete(k); guests.delete(k); stay.delete(k); }
    views.set(on, view); known.set(on, kept); shown.add(on); looks.delete(on);
    if (m.note && m.note !== read.get(on)) notes.set(on, m.note); // daemon báo một lần: lời chưa đọc thì ở lại
    desk.clear(on, view); tell();
  },
  restore(m) {
    const d = worded(m.data), why = m.code ? CODES[m.code] ?? CODES['folder-gone'] : undefined;
    const put = m.at && readPart({ cards: { x: m.at } })?.cards.x, at = put || views.get(m.acct)?.cards[m.id];
    const c = d?.id === m.id && desk.restore(d, { on: m.acct, parent: byId.get(m.parent), at, locked: why });
    if (!c) return console.warn(`[bridge] không dựng lại được card ${m.id}`);
    if (put && known.has(m.acct)) known.get(m.acct).cards[m.id] = put;
    if (at?.x == null && m.by !== page) guests.add(m.id); // trang tạo ra nó chưa kịp báo chỗ
    cfgs.set(c, { ...d.cfg }); byId.set(c.id, c); idOf.set(c, c.id); if (why) locked.set(c, why); last.set(c, c.status);
    if (c.status === 'working') effects(c, c); // còn đang chạy ở daemon
    for (const t of c.turns ?? []) for (const s of t.shots ?? []) if (s.id && !s.thumb) small(c, s.id); // trang đóng trước khi làm xong bản nhỏ
    if (landing.delete(m.id)) desk.returned(c);
  },
  closed(m) {
    shut.set(m.acct, m.list); onClosed(m.acct, m.list, m.note ?? null);
    if (m.note && m.note !== boxRead.get(m.acct)) { boxNotes.set(m.acct, m.note); tell(); }
    for (const [id, on] of coming) if (on === m.acct && !m.list.some(x => x.id === id)) { coming.delete(id); const c = byId.get(id); if (c && desk.alive(c)) desk.returned(c); } // mục đã rời kho: cả nhánh đã tới trước tin này
  },
  root(m) { const d = cleanPatch(m.data); born(m.id, desk?.root({ ...d, id: m.id, cfg: m.cfg, quiet: m.by !== page }, m.acct), d, m.by === page, m.cfg); }, // card trên bàn mang luôn id của daemon: bố cục và dòng danh sách gọi card bằng nó
  child(m) {
    const p = byId.get(m.parent), d = cleanPatch(m.data), mine = m.by === page;
    if (p) born(m.id, desk.child(p, { ...d, id: m.id, cfg: m.cfg }, { quiet: !mine }), d, mine, m.cfg);
  },
  cfg(m) {
    const c = byId.get(m.card), was = cfgs.get(c); if (!c) return;
    cfgs.set(c, m.cfg);
    if (c.kept) { if (m.cfg.mode !== was?.mode) delete c.kept.lowered; for (const k of CFG_KEYS) c.kept.cfg[k] = m.cfg[k]; } // chip đang chờ trả lời mà bị từ chối thì về mức này
    if (m.by === page) return; // card ở đây đã mang nó, và bạn có thể vừa đổi tiếp
    const next = Object.fromEntries(CFG_KEYS.filter(k => m.cfg[k] !== c.cfg?.[k] && c.cfg?.[k] === was?.[k]).map(k => [k, m.cfg[k]])); // chip bạn vừa đổi, tin `pick` còn trên đường, thì còn nguyên
    if (Object.keys(next).length) desk.cfg(c, next);
  },
  update(m) {
    const p = cleanPatch(m.patch);
    if (p.error) p.error = said(p.error);
    if (p.busy === 'compacting') p.busy = 'đang nén ngữ cảnh…';
    if (p.status) p.retry = undefined; // Thử lại theo luật chung của giao diện
    const c = byId.get(m.card);
    apply(c, p);
    // vừa trả lời được mà tab còn ghi chưa đăng nhập (vd. đăng nhập trong terminal): nhờ daemon hỏi lại, nó sẽ gửi `accounts`
    if (p.body != null && c && !checked.has(c.desk) && accts?.find(a => a.id === c.desk)?.auth === false) {
      checked.add(c.desk); post({ t: 'acct-check', acct: c.desk }).catch(() => {});
    }
  },
  turn(m) { const c = byId.get(m.card); if (c) desk.turn(c, { id: m.id, text: m.text, atts: asked.get(m.id) ?? m.atts }); asked.delete(m.id); },
  /* việc trang khác vừa làm */
  queued(m) { const c = byId.get(m.card); if (c && m.by !== page) desk.queued(c, { id: m.id, text: m.text, atts: m.atts, auto: m.auto }); },
  answered(m) { const c = byId.get(m.card); if (c && asks.get(c) === m.ask) { asks.delete(c); desk.answered(c, m.value, m.note); } }, // trang đã trả lời thì đã bỏ nó khỏi `asks`
  gone(m) { if (m.by !== page) for (const id of m.cards) { const c = byId.get(id); byId.delete(id); if (c) desk.gone(c); } }, // gốc đứng đầu và kéo cả nhánh đi; các id sau không còn gì để gỡ
  thumb(m) { const c = byId.get(m.card); if (c && m.by !== page) desk.shot(c, { id: m.shot, thumb: m.data }); },
  auto(m) { if (m.by !== page) onAuto(auto = { cmd: m.cmd, mcp: m.mcp }); },
  view(m) {
    const on = m.acct, base = known.get(on), part = readPart(m); if (!base || !part) return;
    const to = mergeView(base, part); looks.delete(on);
    if (m.by !== page) {
      for (const id in part.cards) if (guests.delete(id)) { const p = desk.layout(on).cards[id]; if (p && !p.moved && !p.draft) base.cards[id] = p; } // chỗ tạm thì nhường
      const at = desk.writing?.(on), text = desk.layout(on).cards[at]?.draft, now = layoutOf(on), next = rebase(base, now, to);
      if (part.cards?.[at] && (next.cards[at].draft ?? '') !== (text ?? '')) { stay.set(at, text ?? ''); next.cards[at].draft = now.cards[at].draft = text; }
      const change = diffView(now, next); if (change) desk.arrange(on, change);
    }
    known.set(on, to);
  },
  unsent(m) { const c = byId.get(m.card); if (c) desk.unsent(c, m.id); }, // có `id`: chỉ câu đó
  log(m) { const c = byId.get(m.card); if (c) desk.log(c, String(m.line)); },
  attach(m) { const c = byId.get(m.card); if (c) desk.attach(c, { id: m.id, kind: m.kind, title: m.title, content: m.content, path: m.path, ...(m.at != null && { size: m.size, at: m.at }) }); },
  shot(m) { const c = byId.get(m.card); if (c) { desk.shot(c, { id: m.id, tool: m.tool, code: m.code }); if (m.id) small(c, m.id); } },
  compact(m) { const c = byId.get(m.card); if (c) desk.compact(c, { state: m.state, auto: m.auto }); },
  watch(m) { const c = byId.get(m.card); if (c) desk.watch(c, { code: m.code, tool: m.tool, min: m.min }); },
  list(m) { const c = byId.get(m.card); if (c) desk.list(c, { id: m.id, title: m.title, items: m.items }); },
  stream(m) { const c = byId.get(m.card); if (c) desk.stream(c, m.text); },
  usage(m) { apply(byId.get(m.card), { context: m.context }); },
  async ask(m) {
    const c = byId.get(m.card);
    if (!c) return;
    const [open, bubble] = ASK[m.kind] ?? [];
    if (!open) return console.warn(`[bridge] loại quyết định lạ: ${m.kind}`);
    desk.mood(c, 'wait', bubble);
    let note; // lời ghi quyết định, để bản lưu ở daemon cũng có. Không có lời là không ai trả lời
    asks.set(c, m.ask);
    const value = await open(c, m.data ?? {}, t => { note = t; }, !!m.again);
    // Hộp hỏi khép lại mà bạn chưa trả lời (gỡ bàn để dựng lại, trang khác đã trả lời, Dừng, đóng card) thì không gửi gì: quyết định là của daemon, nó tự hủy khi lượt dừng.
    // `acct` của tin hỏi, không phải tab đang mở: hai tài khoản có thể cùng có quyết định `a1`
    if (!note || asks.get(c) !== m.ask) return; // trang khác đã trả lời thì `answered` đã gỡ nó
    asks.delete(c);
    post({ t: 'answer', acct: m.acct, ask: m.ask, value, note }).catch(() => {}); // daemon có thể đã tự hủy quyết định này
  },
  files(m) { lists.set(m.folder, m.list); onFiles(); },
  dirs(m) { dirs.get(m.folder)?.({ path: m.path, home: m.home, list: m.list }); dirs.delete(m.folder); },
};

const ids = atts => atts.map(a => a.id);
/** Chỉ điều bạn đã đổi trên card ở trang này: phần còn lại daemon theo cấu hình của card, không theo thứ trang này đang hiện hay mặc định của nó. */
const picked = (card, cfg) => { const was = cfgs.get(card); return Object.fromEntries(CFG_KEYS.filter(k => cfg[k] !== was?.[k]).map(k => [k, cfg[k]])); };
/** Card mà daemon chưa giữ đủ cấu hình (file lưu thiếu `cfg`): chip vừa đổi `p` đi kèm những chip còn thiếu, như card đang hiện, để daemon có đủ mà nhận. */
const whole = (card, p) => { const was = cfgs.get(card) ?? {}; return { ...Object.fromEntries(CFG_KEYS.filter(k => was[k] == null && card.cfg?.[k] != null).map(k => [k, card.cfg[k]])), ...p }; };
export const backend = {
  commands: [], samples: [],
  extDir: () => ext, // thư mục của tiện ích trên máy này, null khi chưa nối
  setAuto({ cmd, mcp }) {
    const was = auto; auto = { cmd: !!cmd, mcp: !!mcp };
    if (was.cmd === auto.cmd && was.mcp === auto.mcp) return Promise.resolve();
    mine = !!page; // chưa nối lần nào thì đây chỉ là giá trị trang nhớ từ trước, không phải điều bạn vừa chọn
    return st.connected ? tellAuto() : Promise.resolve();
  }, // tự cho phép, theo Cài đặt. Vừa theo trang khác (`onAuto`) thì không báo ngược lại
  onAuto(fn) { onAuto = fn; }, // fn({cmd, mcp}): đây là điều daemon đang áp dụng, hoặc trang khác vừa đổi nó
  setNotify(n) { if (JSON.stringify(n) === JSON.stringify(note)) return; note = n; if (st.connected) tellNotify(); }, // cài đặt thông báo ({on, kinds, say}, `wish` của src/notify.js): daemon báo thay khi không còn trang nào
  open(d) { desk = d; }, // giao diện đã sẵn sàng: từ đây card đã lưu lên bàn được
  ready,
  onStatus(fn) { listener = fn; fn({ ...st }); }, // chỉ trạng thái kết nối: {connected, note, action, pages: số nơi đang mở bàn}
  onFiles(fn) { onFiles = fn; },
  /** Tài khoản: mỗi tài khoản một tab, một bàn. Lệnh bị từ chối thì Promise bị từ chối kèm lý do. */
  desks: {
    on(fn) { onDesks = fn; tell(); }, // fn(list) mỗi khi có gì đổi; mỗi phần tử như trong src/wire.js, thêm `saved`, `savedClosed`
    /** Các instance Claude Code có trên máy mà chưa mở thành tab: ['claude', 'claude-worker'…]. */
    instances: async () => (await post({ t: 'acct-list' })).list ?? [],
    /** Mở tab cho instance `inst` (chưa có thì daemon tạo) → id của tab, khi nó đã có trong danh sách: `accounts` (SSE) có thể tới trước hoặc sau `ok` (POST). */
    async add(inst) {
      const { id } = await post({ t: 'acct-add', inst });
      if (!accts?.some(a => a.id === id)) await new Promise((ok, no) => adding.add({ id, ok, no }));
      return id;
    },
    seen(id) { for (const [n, r] of [[notes, read], [boxNotes, boxRead]]) if (n.has(id)) { r.set(id, n.get(id)); n.delete(id); } tell(); }, // đã đọc lời báo về bản lưu
    set: (id, { name, color }) => post({ t: 'acct-set', acct: id, name, color }),
    remove: id => post({ t: 'acct-remove', acct: id }), // đóng tab: đăng nhập của instance giữ nguyên
    login: (id, kind) => post({ t: 'acct-login', acct: id, kind }), // kind: 'claude' | 'console'
    cancel: id => post({ t: 'acct-cancel', acct: id }),
    check: id => post({ t: 'acct-check', acct: id }),
  },
  /** Thư mục gần đây của bàn `on`, mới nhất trước. */
  folders: on => [...new Set([...recent.get(on) ?? [], ...accts?.find(a => a.id === on)?.folders ?? []])].slice(0, 8),
  // `on`: id bàn (tài khoản) nhận card. Lỗi (vd. thư mục sai) thì Promise bị từ chối; giao diện hiện thông báo nhanh
  async ask(text, d, cfg, on, atts = []) {
    desk = d;
    const msg = uuid();
    asked.set(msg, atts); // `turn` có thể tới trước khi POST trả lời
    await post({ t: 'ask', acct: on, text, cfg, msg, atts: ids(atts) }).catch(e => { asked.delete(msg); throw e; });
    if (cfg.folder && ![...byId.values()].some(c => c.apart && c.cfg.folder === cfg.folder)) recent.set(on, [cfg.folder, ...recent.get(on) ?? []]);
  },
  /** Tải một file đính kèm lên cho bàn `on` → {id, kind, size}. Daemon giữ 10 phút nếu chưa câu nào dùng. `tick(0…1)`: tiến độ của file lớn. */
  upload(file, on, tick) {
    const headers = { 'dp-page': page, 'dp-acct': on, 'dp-name': encodeURIComponent(file.name) };
    return reply(tick && file.size > MAX_FILE ? sendBig(file, headers, tick) : fetch('/blob', { method: 'POST', headers, body: file }));
  },
  prompt(card, text, d, cfg, msg, atts = []) {
    saveLooks(); // ô gõ vừa trống: các trang khác biết trước khi thấy câu
    const { auto } = card.queue?.find(q => q.id === msg) ?? {};
    return settled(() => to(card, { t: 'prompt', text, cfg: picked(card, cfg), msg, atts: ids(atts), ...(auto && { auto: true }) }));
  }, // cả khi card đang chạy: Claude đọc ở chỗ nghỉ kế tiếp
  retry: (card, d, cfg, atts = []) => settled(() => to(card, { t: 'retry', cfg: picked(card, cfg), atts: ids(atts) })), // `atts`: file của lượt đó, đã tải lên lại
  split: (card, { turn, items }) => settled(() => to(card, { t: 'split', turn, items })), // card con lấy cấu hình daemon đang giữ
  /** Chip cấu hình của card vừa đổi `p` (một phần của cấu hình): daemon giữ lại, các trang khác theo. `keepalive`: bấm chip rồi tải lại trang ngay thì tin vẫn đi.
   * Mất câu trả lời thì daemon có thể đã lưu rồi: gửi lại một lần (lưu hai lần cũng như một). Vẫn mất thì chip về mức cũ, và lúc nối lại daemon dựng bàn theo bản lưu. */
  pick(card, p) {
    const go = () => to(card, { t: 'pick', cfg: whole(card, p) }, { keepalive: true }), sent = settled(go).catch(e => { if (e.lost) return go(); throw e; });
    const done = () => { if (picks === sent) picks = null; };
    (picks = sent).then(done, done);
    return sent;
  },
  shot: shotUrl, // địa chỉ ảnh gốc của một ảnh do công cụ trả về; có thể không còn
  // địa chỉ một file card làm ra; `at` đổi là file đã đổi. `card.id` là id của daemon, có cả khi `desk.restore` đang dựng card, trước lúc trang này ghi nó vào `idOf`
  made: (card, path, at) => `/made/${card.id}/${path.split('/').map(encodeURIComponent).join('/')}?v=${at}`,
  /** Đưa kết quả của bản riêng về thư mục chính; `stop` là thôi chờ. Kết quả tới ở `card.bring`. */
  bring: (card, stop) => to(card, { t: 'bring', ...(stop && { stop: true }) }),
  /** Tắt DeskPocket trên máy này; mọi trang tự nói là nó đã tắt. Thứ vừa đổi ở trang này phải tới nơi trước: tắt rồi thì không gửi được nữa. ponytail: trang khác đang gõ dở thì mất tối đa một nhịp `LOOK`. */
  async quit() { await Promise.all(trips); saveLooks(); await Promise.all(trips); await post({ t: 'quit' }); },
  /** Bản đang chạy, bản mới, Claude Code của bản cài, tự chạy khi đăng nhập máy. Ở thiết bị khác thì daemon từ chối hết. */
  app: {
    info: () => app, // {version, kind: 'clone'|'zip'|'installed', root}, null khi chưa nối
    onRelease(fn) { onRelease = fn; }, // fn(tin `release`, hoặc null khi không có gì để nói)
    get: () => post({ t: 'update-get' }), later: () => post({ t: 'update-later' }), go: now => post({ t: 'update-go', now }),
    agent: () => post({ t: 'agent-get' }),
    removeInfo: async () => (await post({ t: 'remove-info' })).list[0], // {app, claude, desk}: byte, 0 là không có
    async remove({ claude, desk }) { await Promise.all(trips); await post({ t: 'remove', claude, desk }); }, // true là bỏ cả thứ đó; mọi trang tự nói là đang gỡ
    autostart: on => post({ t: 'autostart', on }).then(m => m.on === true), // true, false để đổi, null chỉ hỏi → trạng thái thật của máy
  },
  reveal: (card, path) => to(card, { t: 'reveal', path }), // chỉ ra file trong trình quản lý file của máy
  blocked: card => locked.get(card) ?? (idOf.has(card) ? null : ENDED),
  stop(card) {
    const id = idOf.get(card);
    if (id) post({ t: 'stop', acct: card.desk, card: id }).catch(e => idOf.has(card) && apply(card, { status: 'error', busy: null, error: e.message }));
  },
  /** Người dùng đóng card: daemon cất cả nhánh → id mục trong "Đã đóng", null khi không có gì để cất. Bị từ chối (kho không ghi được, mất kết nối…): card phải ở lại bàn. */
  async close(card) {
    if (card.type === 'work' && !st.connected) throw new Error('Đang mất kết nối nên chưa cất được. Card vẫn ở trên bàn.');
    const id = idOf.get(card);
    for (const [k, c] of byId) if (!desk.alive(c)) byId.delete(k);
    return id ? post({ t: 'close', acct: card.desk, card: id }).then(m => m.id ?? null) : null;
  },
  /** Kho "Đã đóng" của mỗi bàn. Lệnh bị từ chối thì Promise bị từ chối kèm lý do. */
  closed: {
    on(fn) { onClosed = fn; for (const [on, list] of shut) fn(on, list, boxNotes.get(on) ?? null); }, // fn(bàn, [{id, name, count, folder, at}], mã của SAVED_CODES hoặc null) mỗi khi đổi, mới nhất trước
    peek: async (on, item) => ((await post({ t: 'peek', acct: on, item })).cards ?? []).map(worded), // để xem thôi: các card của nhánh, gốc trước
    reopen(on, item) { coming.set(item, on); return post({ t: 'reopen', acct: on, item }).catch(e => { coming.delete(item); throw e; }); },
    forget: (on, item) => post({ t: 'forget', acct: on, item }), // `item` null: dọn hết
    texts: on => post({ t: 'closed-texts', acct: on }).then(m => m.list ?? []), // chữ để tìm: [{id, texts}]
  },
  /** Phiên Claude Code của tab, ở terminal hay app Claude: chọn một phiên thì một card tách ra từ nó lên bàn, phiên gốc dùng tiếp được. */
  terminal: {
    list: async on => (await post({ t: 'term-list', acct: on })).list ?? [], // [{id, name, folder, at, status}], mới nhất trước; `status` có: phiên đang mở
    async open(on, session, cfg) {
      const { id } = await post({ t: 'term-open', acct: on, session, cfg }), c = byId.get(id);
      if (c) desk.returned(c); else landing.add(id);
    },
  },
  /** Mọi bản riêng của máy, và chỗ giữ bản cũ của chúng. Bị từ chối thì Promise bị từ chối kèm `code`, có thể `files`: {files, more}. */
  owns: {
    on(fn) { onOwns = fn; }, // fn() khi danh sách có thể đã đổi: hỏi lại `list`
    list: async () => (await post({ t: 'own-list' })).list ?? [], // [OwnRow] của src/wire.js
    drop: (own, seen) => post({ t: 'own-drop', own, seen }).then(m => ({ kept: m.id ?? null, also: m.also ?? null })), // `kept`: nhánh còn lại, null khi nhánh đã gộp nên xóa luôn · `also`: nhánh mới giữ các commit không còn ở nhánh nào
    clear: (own, { times, size }) => post({ t: 'own-clear', own, times, size }),
    reveal: (own, old) => post({ t: 'own-reveal', own, old }),
  },
  /** Kết nối từ thiết bị khác. Chỉ trang trên máy (`side` là 'local') đổi được. Bị từ chối thì Promise bị từ chối kèm lý do và `code`. */
  remote: {
    on(fn) { onRemote = fn; if (remote) fn(remote); }, // fn({on, addr, https, port, state, devices, side}) như ở src/wire.js, mỗi khi đổi
    nets: async () => (await post({ t: 'remote-nets' })).list ?? [], // [{addr, name, kind: 'private'|'lan'}]; chỉ `private` là chọn được
    set: ({ on, addr = null, https = null }) => post({ t: 'remote-set', on, addr, https }),
    async pair() { const { url, until } = await post({ t: 'remote-pair' }); return { url, until }; }, // đường dẫn cho thiết bị mới, dùng một lần, tới `until` (ms)
    drop: id => post({ t: 'remote-drop', device: id }),
  },
  /** Thư mục con của `folder` (null: thư mục nhà) → {path, home, list}. */
  async browse(folder = null) {
    const p = new Promise(r => dirs.set(folder, r)); // `dirs` có thể tới trước khi POST trả lời
    try { await post({ t: 'dirs', folder }); } catch (e) { dirs.delete(folder); throw e; }
    return p;
  },
  // ponytail: hỏi một lần cho mỗi thư mục, file tạo sau đó chỉ hiện khi nối lại; cần tươi hơn thì hỏi lại mỗi lần mở menu
  files(folder) {
    if (!folder) return [];
    if (!lists.has(folder)) { lists.set(folder, []); post({ t: 'files', folder }).catch(() => lists.delete(folder)); }
    return lists.get(folder) ?? [];
  },
};
connect();
