// Backend thật: nối với daemon (daemon/server.js) qua SSE `/events` + `POST /msg` (docs/ARCHITECTURE.md mục 6).
// Chỉ đổi bàn qua `desk`. Camera, nhân vật, ăn mừng suy ra từ trạng thái card ở đây; daemon không biết tới chúng.
import { VERSION, FROM_DAEMON, MAX_FILE, check, cleanPatch } from './wire.js';
import { readView, isId } from './record.js';
import { SAY, thumbOf } from './attach.js';

const LOST = 'Mất kết nối với DeskPocket. Đang nối lại…';
const CUT = 'Mất kết nối giữa chừng, lượt này đã dừng. Nối lại được thì card hỏi tiếp được.';
const ENDED = 'Card này không còn ở DeskPocket. Hãy tải lại trang.';
// mã về card (CARD_CODES của src/wire.js) → lời cho người dùng
const CODES = {
  'folder-gone': 'Thư mục làm việc của card này không còn, nên card chỉ để xem. Đưa thư mục về chỗ cũ rồi tải lại trang để hỏi tiếp.',
  'apart-gone': 'Bản riêng của card này không còn trên đĩa, nên card chỉ để xem. Nhánh git của nó vẫn còn trong repo, cùng những gì đã commit ở đó.',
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
  'closed-shut': 'Không ghi được file Đã đóng nên chưa cất card này. Card vẫn ở trên bàn.',
  'closed-big': 'Nhánh này quá lớn nên không cất một lần được. Hãy đóng từng card con trước.',
  'closed-stuck': 'Không lưu được một card của nhánh này nên chưa cất. Card vẫn ở trên bàn.',
  'term-gone': 'Phiên này không còn nữa.',
  'term-empty': 'Phiên này chưa có câu nào làm xong nên chưa đưa lên bàn được. Hãy thử lại khi Claude trả lời xong ở bên đó.',
  'term-fail': 'Không đọc được phiên Claude Code. Hãy thử lại.',
  'made-none': 'Card này không còn giữ file đó nữa.',
  'made-gone': 'File không còn ở chỗ cũ.',
  'made-open': 'Máy không mở được trình quản lý file.',
  'deny-big': 'Dự án này khai quá nhiều luật cấm trong .claude/settings.json (tối đa 200 luật, 8.000 ký tự) nên Claude chưa chạy. Gộp bớt luật rồi thử lại.',
  'deny-big-apart': 'Dự án này khai nhiều luật cấm hơn mức một bản riêng chứa được, vì mỗi luật phải chặn ở cả bản riêng lẫn thư mục chính, nên Claude chưa chạy. Gộp bớt luật trong .claude/settings.json, hoặc hỏi lại mà không bật bản riêng.',
  'session-gone': 'Claude Code đã dọn cuộc trò chuyện cũ của card này. Hỏi lại thì Claude bắt đầu cuộc trò chuyện mới, kèm các câu bạn đã hỏi.',
};
const said = e => Object.hasOwn(CODES, e ?? '') ? CODES[e] : e; // `error` của card và của lượt: mã, hoặc chữ sẵn có
const LOOK = 1000; // ms giữa hai lần xem bố cục có đổi không
const reload = { label: 'Tải lại trang', run: () => location.reload() };

let desk = null;           // giao diện đưa vào lúc mở (`backend.open`), trước mọi tin về card
let es = null, req = 0;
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
const shown = new Set();   // bàn mà bố cục ở trang này là mới nhất: đã dựng xong từ `desk`, và chưa tab khác nào chiếm
const looks = new Map();   // id tài khoản → bố cục gần nhất daemon đã trả lời: nhận, hoặc từ chối (JSON)
const flying = new Map();  // id tài khoản → bố cục đang gửi
const read = new Map();    // id tài khoản → mã về bản lưu mà người dùng đã bấm "Đã hiểu"
const shut = new Map();    // id tài khoản → kho "Đã đóng" của bàn đó, như daemon báo
const coming = new Map();  // mục đang nhờ mở lại ở trang này → bàn của nó: nhánh về đủ thì đưa vào tầm nhìn
const landing = new Set(); // card tách từ một phiên Claude Code mà `restore` tới sau `ok`: về thì đưa vào tầm nhìn
const boxNotes = new Map(), boxRead = new Map(); // như `notes`, `read`, cho file kho "Đã đóng"
const notes = new Map();   // id tài khoản → mã về bản lưu mà người dùng cần biết (src/desks.js, `notice`)

/* ===== trạng thái kết nối: connected null = đang nối ===== */
const st = { connected: null, note: 'Đang nối với DeskPocket…', action: null };
let listener = () => {}, onDesks = () => {}, onFiles = () => {}, onClosed = () => {}, opened;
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
  for (const m of [shown, looks, notes, read, shut, boxNotes, boxRead]) for (const id of [...m.keys()]) if (!has(id)) m.delete(id);
  for (const w of adding) if (has(w.id)) { adding.delete(w); w.ok(w.id); }
  tell();
}

function lost(note, action = null, error = CUT, silent = false) { // silent: người dùng tự gây ra, không cần báo
  const cards = [...byId.values()], had = st.connected;
  byId = new Map(); idOf = new WeakMap(); lists.clear(); asked.clear(); landing.clear(); // daemon bỏ mọi card khi đứt kết nối
  // danh sách tài khoản thì giữ: tab và mức dùng vẫn hiện
  for (const w of adding) w.no(new Error('Mất kết nối với DeskPocket. Nối lại được thì thử lại.'));
  adding.clear();
  status({ connected: false, note, action });
  tell();
  for (const c of cards) { // phiên đã mất: card không chạy tiếp được nữa nên không mời Thử lại hay Tiếp tục
    if (c.queue.length) desk.unsent(c); // câu Claude chưa đọc quay lại ô gõ
    if (['error', 'stopped'].includes(c.status)) apply(c, { retry: false });
  }
  const cut = cards.filter(c => ['working', 'wait'].includes(c.status));
  if (had || cut.length) desk?.lost(cut, { error, silent }); // một lần cho cả sự kiện; các lần thử nối lại sau đó không tính
  for (const c of cut) if (desk.alive(c)) effects(c, { status: 'error' });
  opened();
}
function stale() { // daemon chạy lại nên token mới: cookie của trang này không dùng được nữa
  es?.close(); es = null;
  lost('DeskPocket vừa khởi động lại', reload);
}
// Tab khác đã chiếm kết nối thì không gửi gì: daemon không phân biệt được trang nào gửi, nên vẫn chạy và trả lời sang tab kia, còn trang này chờ mãi
const OFF = {}; let taken = false; // taken: từ `bye` tới lần nối lại
const send = (msg, more) => !taken ? fetch('/msg', { method: 'POST', body: JSON.stringify(msg), ...more }) : Promise.reject(OFF);

function connect(quiet) { // quiet: tự thử lại, giữ nguyên thông báo mất kết nối
  es?.close(); taken = false;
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
    // Server từ chối thì EventSource bỏ hẳn: 401 là token cũ, còn lại thì tự thử tiếp.
    const r = await send({}).catch(() => null);
    if (es !== me) return;
    if (r?.status === 401) stale(); else setTimeout(() => { if (es === me) connect(true); }, 3000);
  };
}

/* ===== bố cục: xem theo nhịp thay vì móc vào từng chỗ làm nó đổi, nên không sót chỗ nào ===== */
function saveLooks(leaving = false) {
  if (!st.connected) return;
  for (const on of shown) {
    const view = desk.layout(on), j = JSON.stringify(view);
    if (j === looks.get(on) || j === flying.get(on) || flying.has(on) && !leaving) continue; // từng tin một: tin cũ không tới sau tin mới
    flying.set(on, j);
    const over = code => { // daemon đã trả lời: không gửi lại đúng bố cục này. Không tới được daemon thì nhịp sau gửi lại
      looks.set(on, j);
      const now = notes.get(on), mine = m => !!m?.startsWith('view-');
      if (!code && mine(read.get(on))) read.delete(on);
      if (now !== code && (code ? !now && read.get(on) !== code : mine(now))) { notes.set(on, code); tell(); } // lời khác đang chờ đọc thì không đè
    };
    post({ t: 'view', acct: on, view }, { keepalive: leaving && j.length < 20000 }) // keepalive chỉ nhận thân nhỏ
      .then(() => over(null), e => { if (e.code?.startsWith('view-')) over(e.code); })
      .finally(() => { if (flying.get(on) === j) flying.delete(on); });
  }
}
setInterval(() => saveLooks(), LOOK);
globalThis.addEventListener?.('pagehide', () => saveLooks(true));
globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) saveLooks(true); });

/* ===== trình duyệt → daemon ===== */
const post = async (msg, more) => { const m = await reply(send({ ...msg, req: ++req }, more)); if (m.t !== 'ok') throw new Error('DeskPocket gặp lỗi. Hãy thử lại.'); return m; };
/** Câu trả lời của daemon; lỗi thành `Error` có lời cho người dùng, kèm `code` nếu daemon gửi mã, `lost` nếu không rõ daemon đã nhận tin chưa. */
async function reply(sent) {
  const r = await sent.catch(e => e === OFF ? OFF : null);
  if (r === OFF) throw new Error('DeskPocket đang mở ở tab khác. Bấm “Dùng ở tab này” rồi thử lại.');
  if (!r) throw Object.assign(new Error('Không gửi được tới DeskPocket. Hãy thử lại.'), { lost: true });
  if (r.status === 401) { stale(); throw new Error('DeskPocket vừa khởi động lại. Hãy tải lại trang.'); }
  const m = await r.json().catch(() => null);
  if (!m || m.t === 'err') throw Object.assign(new Error(SAY[m?.code] ?? CODES[m?.code] ?? m?.message ?? 'DeskPocket gặp lỗi. Hãy thử lại.'), { code: m?.code, lost: !m });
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
let picks = Promise.resolve(); // lần đổi chip gần nhất: gửi lần lượt, tin sau không về trước tin trước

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
function born(id, card, data) {
  if (!card) return; // card cha vừa bị đóng
  byId.set(id, card); idOf.set(card, id);
  desk.focus(card);
  if (data.status) effects(card, data);
}
const shotUrl = id => `/shot/${id}`;
/** Xếp hàng làm bản nhỏ của ảnh `id`: cho card, và cho daemon lưu. Ảnh gốc không còn hay không mở được thì card chỉ có tên ảnh. */
let line = Promise.resolve(); // từng ảnh một: giải mã một ảnh lớn tốn hàng trăm MB
const small = (c, id) => { line = line.then(() => smallOne(c, id)); };
async function smallOne(c, id) {
  if (!desk.alive(c)) return;
  try {
    const r = await fetch(shotUrl(id)); if (!r.ok) return;
    const data = await thumbOf(await r.blob(), Infinity);
    desk.shot(c, { id, thumb: data });
    await to(c, { t: 'thumb', shot: id, data });
  } catch {}
}
const ASK = {
  perm: [(c, d, told) => desk.permission(c, { tool: d.tool, command: d.command, change: d.change, mcp: d.mcp, forCard: d.forCard, outside: d.outside }, told), 'cần bạn duyệt!'],
  plan: [(c, d, told) => desk.approve(c, { plan: d.plan }, told), 'duyệt giúp nha!'],
  choice: [(c, d, told) => desk.choose(c, { question: d.question, options: d.options, multi: d.multi, at: d.at }, told), 'hỏi bạn nè!'],
};
let auto = { cmd: false, mcp: false }, ext = null; // ext: thư mục của tiện ích trên máy này, daemon cho biết khi nối
const tellAuto = () => post({ t: 'auto', ...auto });
const ON = {
  welcome(m) {
    if (m.version !== VERSION) { es.close(); es = null; return lost('DeskPocket đã có bản mới', reload); }
    lists.clear(); // danh sách hỏi lúc chưa nối thì không về tab này
    status({ connected: true, action: null });
    setAccounts(m.accounts); ext = m.ext ?? null;
    if (auto.cmd || auto.mcp) tellAuto(); // daemon không nhớ: mỗi lần nối là tắt, tới khi trang nói lại
    opened();
  },
  accounts: m => setAccounts(m.list),
  bye() {
    shown.clear(); // từ đây bố cục của tab kia mới là mới nhất
    es.close(); es = null; taken = true; // đóng ngay, không thì EventSource tự nối lại và giành kết nối của tab kia
    lost('DeskPocket đang mở ở tab khác', { label: 'Dùng ở tab này', run: () => connect() }, 'Đã dừng vì DeskPocket được mở ở tab khác.', true);
  },
  // Bàn đã lưu: gỡ hết card đang có rồi dựng lại, nên nối lại bao nhiêu lần cũng không nhân đôi. Vừa đứt mạng thì chỗ sắp xếp và chữ đang gõ ở trang này mới hơn bản lưu
  desk(m) {
    const on = m.acct, own = shown.has(on) ? desk.layout(on) : null, kept = readView(m.view) ?? { cards: {}, notes: [] };
    const view = own ? { ...own, cards: { ...kept.cards, ...own.cards } } : kept;
    for (const [k, c] of byId) if (c.desk === on) byId.delete(k);
    views.set(on, view); shown.add(on); looks.delete(on);
    if (m.note && m.note !== read.get(on)) notes.set(on, m.note); // daemon báo một lần: lời chưa đọc thì ở lại
    desk.clear(on, view); tell();
  },
  restore(m) {
    const d = m.data, why = m.code ? CODES[m.code] ?? CODES['folder-gone'] : undefined;
    if (d?.error) d.error = said(d.error);
    if (Array.isArray(d?.turns)) for (const t of d.turns) if (t?.error) t.error = said(t.error);
    const c = d?.id === m.id && desk.restore(d, { on: m.acct, parent: byId.get(m.parent), at: (m.at && readView({ cards: { x: m.at }, notes: [] })?.cards.x) ?? views.get(m.acct)?.cards[m.id], locked: why });
    if (!c) return console.warn(`[bridge] không dựng lại được card ${m.id}`);
    byId.set(c.id, c); idOf.set(c, c.id); if (why) locked.set(c, why); last.set(c, c.status);
    for (const t of c.turns ?? []) for (const s of t.shots ?? []) if (s.id && !s.thumb) small(c, s.id); // trang đóng trước khi làm xong bản nhỏ
    if (landing.delete(m.id)) desk.returned(c);
  },
  closed(m) {
    shut.set(m.acct, m.list); onClosed(m.acct, m.list, m.note ?? null);
    if (m.note && m.note !== boxRead.get(m.acct)) { boxNotes.set(m.acct, m.note); tell(); }
    for (const [id, on] of coming) if (on === m.acct && !m.list.some(x => x.id === id)) { coming.delete(id); const c = byId.get(id); if (c && desk.alive(c)) desk.returned(c); } // mục đã rời kho: cả nhánh đã tới trước tin này
  },
  root(m) { const d = cleanPatch(m.data), { apart, ...cfg } = asked.get(m.msg)?.cfg ?? {}; born(m.id, desk?.root({ ...d, id: m.id, ...(cfg.model && { cfg }), ...(typeof m.folder === 'string' && { folder: m.folder }) }, m.acct), d); }, // `cfg`: cái đã gửi cùng câu, có thể khác mặc định của bàn (`/clear`). Card trên bàn mang luôn id của daemon: bố cục và dòng danh sách gọi card bằng nó
  child(m) { const p = byId.get(m.parent), d = cleanPatch(m.data); if (p) born(m.id, desk.child(p, { ...d, id: m.id }), d); },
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
  turn(m) { const c = byId.get(m.card); if (c) desk.turn(c, { id: m.id, text: m.text, atts: asked.get(m.id)?.atts }); asked.delete(m.id); },
  unsent(m) { const c = byId.get(m.card); if (c) desk.unsent(c); },
  log(m) { const c = byId.get(m.card); if (c) desk.log(c, String(m.line)); },
  attach(m) { const c = byId.get(m.card); if (c) desk.attach(c, { id: m.id, kind: m.kind, title: m.title, content: m.content, path: m.path, ...(m.at != null && { size: m.size, at: m.at }) }); },
  shot(m) { const c = byId.get(m.card); if (c) { desk.shot(c, { id: m.id, tool: m.tool, code: m.code }); if (m.id) small(c, m.id); } },
  compact(m) { const c = byId.get(m.card); if (c) desk.compact(c, { state: m.state, auto: m.auto }); },
  list(m) { const c = byId.get(m.card); if (c) desk.list(c, { id: m.id, title: m.title, items: m.items }); },
  stream(m) { const c = byId.get(m.card); if (c) desk.stream(c, m.text); },
  usage(m) { apply(byId.get(m.card), { context: m.context }); },
  async ask(m) {
    const c = byId.get(m.card);
    if (!c) return;
    const [open, bubble] = ASK[m.kind] ?? [];
    if (!open) return console.warn(`[bridge] loại quyết định lạ: ${m.kind}`);
    desk.mood(c, 'wait', bubble);
    let note; // lời ghi quyết định, để bản lưu ở daemon cũng có
    const value = await open(c, m.data ?? {}, t => { note = t; });
    // `acct` của tin hỏi, không phải tab đang mở: hai tài khoản có thể cùng có quyết định `a1`
    if (st.connected) post({ t: 'answer', acct: m.acct, ask: m.ask, value, note }).catch(() => {}); // daemon có thể đã tự hủy quyết định này
  },
  files(m) { lists.set(m.folder, m.list); onFiles(); },
  dirs(m) { dirs.get(m.folder)?.({ path: m.path, home: m.home, list: m.list }); dirs.delete(m.folder); },
};

const ids = atts => atts.map(a => a.id);
export const backend = {
  commands: [], samples: [],
  extDir: () => ext, // thư mục của tiện ích trên máy này, null khi chưa nối
  setAuto({ cmd, mcp }) { auto = { cmd: !!cmd, mcp: !!mcp }; return st.connected ? tellAuto() : Promise.resolve(); }, // tự cho phép, theo Cài đặt
  open(d) { desk = d; }, // giao diện đã sẵn sàng: từ đây card đã lưu lên bàn được
  ready,
  onStatus(fn) { listener = fn; fn({ ...st }); }, // chỉ trạng thái kết nối: {connected, note, action}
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
    const msg = crypto.randomUUID();
    asked.set(msg, { atts, cfg }); // `turn` có thể tới trước khi POST trả lời
    await post({ t: 'ask', acct: on, text, cfg, msg, atts: ids(atts) }).catch(e => { asked.delete(msg); throw e; });
    if (cfg.folder && ![...byId.values()].some(c => c.apart && c.cfg.folder === cfg.folder)) recent.set(on, [cfg.folder, ...recent.get(on) ?? []]);
  },
  /** Tải một file đính kèm lên cho bàn `on` → {id, kind, size}. Daemon giữ 10 phút nếu chưa câu nào dùng. `tick(0…1)`: tiến độ của file lớn. */
  upload(file, on, tick) {
    const headers = { 'dp-acct': on, 'dp-name': encodeURIComponent(file.name) };
    return reply(tick && file.size > MAX_FILE ? sendBig(file, headers, tick) : fetch('/blob', { method: 'POST', headers, body: file }));
  },
  prompt: (card, text, d, cfg, msg, atts = []) => to(card, { t: 'prompt', text, cfg, msg, atts: ids(atts) }), // cả khi card đang chạy: Claude đọc ở chỗ nghỉ kế tiếp
  retry: (card, d, cfg, atts = []) => to(card, { t: 'retry', cfg, atts: ids(atts) }), // `atts`: file của lượt đó, đã tải lên lại
  split: (card, { turn, items }) => to(card, { t: 'split', turn, items, cfg: card.cfg }), // `cfg`: chip vừa đổi thì chưa câu nào mang nó tới daemon
  /** Chip cấu hình của card vừa đổi thành `cfg`: daemon lưu lại. `keepalive`: bấm chip rồi tải lại trang ngay thì tin vẫn đi.
   * Mất câu trả lời thì daemon có thể đã lưu rồi: gửi lại một lần (lưu hai lần cũng như một). Vẫn mất thì chip về mức cũ, và lúc nối lại daemon dựng bàn theo bản lưu. */
  pick(card, cfg) {
    const go = () => to(card, { t: 'pick', cfg }, { keepalive: true });
    return picks = picks.catch(() => {}).then(go).catch(e => { if (e.lost) return go(); throw e; });
  },
  shot: shotUrl, // địa chỉ ảnh gốc của một ảnh do công cụ trả về; có thể không còn
  // địa chỉ một file card làm ra; `at` đổi là file đã đổi. `card.id` là id của daemon, có cả khi `desk.restore` đang dựng card, trước lúc trang này ghi nó vào `idOf`
  made: (card, path, at) => `/made/${card.id}/${path.split('/').map(encodeURIComponent).join('/')}?v=${at}`,
  /** Đưa kết quả của bản riêng về thư mục chính; `stop` là thôi chờ. Kết quả tới ở `card.bring`. */
  bring: (card, stop) => to(card, { t: 'bring', ...(stop && { stop: true }) }),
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
