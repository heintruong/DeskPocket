// Backend thật: nối với daemon (daemon/server.js) qua SSE `/events` + `POST /msg` (docs/ARCHITECTURE.md mục 6).
// Chỉ đổi bàn qua `desk`. Camera, nhân vật, ăn mừng suy ra từ trạng thái card ở đây; daemon không biết tới chúng.
import { VERSION, FROM_DAEMON, check, cleanPatch } from './wire.js';

const LOST = 'Mất kết nối với DeskPocket. Đang nối lại…';
const CUT = 'Mất kết nối giữa chừng, lượt này đã dừng. Hãy hỏi một câu mới.';
const ENDED = 'Phiên của card này đã kết thúc. Hãy hỏi một câu mới.';
const reload = { label: 'Tải lại trang', run: () => location.reload() };

let desk = null;           // giao diện đưa vào ở mỗi lần gọi; tin về card chỉ đến sau `ask` đầu tiên
let es = null, req = 0;
let byId = new Map();      // id của daemon → card
let idOf = new WeakMap();  // card → id của daemon
const last = new WeakMap(); // trạng thái cuối daemon báo (card.status có thể đã đổi trước vì người dùng vừa bấm)
const dirs = new Map();    // thư mục đang hỏi cho hộp chọn → hàm trả lời
const lists = new Map();   // thư mục → danh sách file cho menu `@`

/* ===== trạng thái kết nối: connected null = đang nối ===== */
const st = { connected: null, auth: null, limits: null, queue: null, note: 'Đang nối với DeskPocket…', action: null };
let listener = () => {}, onFiles = () => {}, email = '', opened;
const ready = new Promise(r => { opened = r; });
function status(patch) {
  Object.assign(st, patch);
  if (st.connected) st.note = st.auth === false ? 'Chưa đăng nhập Claude Code. Chạy `claude` trong terminal, gõ /login, rồi hỏi lại.'
    : `Đã nối với DeskPocket${email && ` · ${email}`}${st.limits?.status === 'rejected' ? ' · chạm giới hạn dùng Claude' : ''}`;
  listener({ ...st });
}

function lost(note, action = null, error = CUT) {
  const cards = [...byId.values()];
  byId = new Map(); idOf = new WeakMap(); lists.clear(); // daemon bỏ mọi card khi đứt kết nối
  status({ connected: false, note, action });
  for (const c of cards) { // phiên đã mất: card không chạy tiếp được nữa nên không mời Thử lại
    if (c.queue.length) desk.unsent(c); // câu Claude chưa đọc quay lại ô gõ
    if (['working', 'wait'].includes(c.status)) apply(c, { status: 'error', busy: null, error, retry: false });
    else if (c.status === 'error') apply(c, { retry: false });
  }
  opened();
}
function stale() { // daemon chạy lại nên token mới: cookie của trang này không dùng được nữa
  es?.close(); es = null;
  lost('DeskPocket vừa khởi động lại', reload);
}
const send = msg => fetch('/msg', { method: 'POST', body: JSON.stringify(msg) });

function connect(quiet) { // quiet: tự thử lại, giữ nguyên thông báo mất kết nối
  es?.close();
  if (!quiet) status({ connected: null, note: 'Đang nối với DeskPocket…', action: null });
  const me = es = new EventSource('/events');
  me.onmessage = e => {
    if (es !== me) return;
    let m; try { m = JSON.parse(e.data); } catch {}
    const bad = check(FROM_DAEMON, m);
    if (bad) return console.warn(`[bridge] bỏ qua tin từ daemon: ${bad}`);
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

/* ===== trình duyệt → daemon ===== */
async function post(msg) {
  const r = await send({ ...msg, req: ++req }).catch(() => null);
  if (!r) throw new Error('Không gửi được tới DeskPocket. Hãy thử lại.');
  if (r.status === 401) { stale(); throw new Error('DeskPocket vừa khởi động lại. Hãy tải lại trang.'); }
  const m = await r.json().catch(() => null);
  if (m?.t !== 'ok') throw new Error(m?.message ?? 'DeskPocket gặp lỗi. Hãy thử lại.');
}
/** Tin về một card. Bị từ chối thì Promise bị từ chối: giao diện hiện lý do, trả chữ về ô gõ. */
async function to(card, msg) {
  const id = idOf.get(card);
  if (!id) throw new Error(ENDED);
  await post({ ...msg, card: id });
}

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
  else if (s === 'done' && card.type === 'work' && body != null) { // `done` không kèm `body` là đã dừng, không ăn mừng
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
const ASK = {
  perm: [(c, d) => desk.permission(c, { tool: d.tool, command: d.command, change: d.change }), 'cần bạn duyệt!'],
  plan: [(c, d) => desk.approve(c, { plan: d.plan }), 'duyệt giúp nha!'],
  choice: [(c, d) => desk.choose(c, { question: d.question, options: d.options, multi: d.multi, at: d.at }), 'hỏi bạn nè!'],
};
const ON = {
  welcome(m) {
    if (m.version !== VERSION) { es.close(); es = null; return lost('DeskPocket đã có bản mới', reload); }
    email = m.account?.email ?? '';
    backend.folders = m.folders;
    // account null cũng có thể là daemon chưa hỏi xong; chưa đăng nhập thật thì có `status {auth:false}` theo sau
    lists.clear(); // danh sách hỏi lúc chưa nối thì không về tab này
    status({ connected: true, auth: m.account ? true : null, limits: m.limits, action: null });
    opened();
  },
  bye() {
    es.close(); es = null; // đóng ngay, không thì EventSource tự nối lại và giành kết nối của tab kia
    lost('DeskPocket đang mở ở tab khác', { label: 'Dùng ở tab này', run: () => connect() }, 'Đã dừng vì DeskPocket được mở ở tab khác. Hãy hỏi một câu mới.');
  },
  status: m => status({ auth: m.auth ?? st.auth, limits: m.limits ?? st.limits, queue: m.queue ?? st.queue }),
  root(m) { const d = cleanPatch(m.data); born(m.id, desk?.root(d), d); },
  child(m) { const p = byId.get(m.parent), d = cleanPatch(m.data); if (p) born(m.id, desk.child(p, d), d); },
  update(m) {
    const p = cleanPatch(m.patch);
    if (p.status) p.retry = undefined; // Thử lại theo luật chung của giao diện
    apply(byId.get(m.card), p);
    if (m.patch?.body != null && st.auth === false) status({ auth: true }); // vừa trả lời được: đã đăng nhập
  },
  turn(m) { const c = byId.get(m.card); if (c) desk.turn(c, { id: m.id, text: m.text }); },
  unsent(m) { const c = byId.get(m.card); if (c) desk.unsent(c); },
  log(m) { const c = byId.get(m.card); if (c) desk.log(c, String(m.line)); },
  attach(m) { const c = byId.get(m.card); if (c) desk.attach(c, { id: m.id, kind: m.kind, title: m.title, content: m.content, path: m.path }); },
  list(m) { const c = byId.get(m.card); if (c) desk.list(c, { id: m.id, title: m.title, items: m.items }); },
  stream(m) { const c = byId.get(m.card); if (c) desk.stream(c, m.text); },
  usage(m) { apply(byId.get(m.card), { context: m.context }); },
  async ask(m) {
    const c = byId.get(m.card);
    if (!c) return;
    const [open, bubble] = ASK[m.kind] ?? [];
    if (!open) return console.warn(`[bridge] loại quyết định lạ: ${m.kind}`);
    desk.mood(c, 'wait', bubble);
    const value = await open(c, m.data ?? {});
    if (st.connected) post({ t: 'answer', ask: m.ask, value }).catch(() => {}); // daemon có thể đã tự hủy quyết định này
  },
  files(m) { lists.set(m.folder, m.list); onFiles(); },
  dirs(m) { dirs.get(m.folder)?.({ path: m.path, home: m.home, list: m.list }); dirs.delete(m.folder); },
};

export const backend = {
  commands: [], samples: [], folders: [],
  ready,
  onStatus(fn) { listener = fn; fn({ ...st }); },
  onFiles(fn) { onFiles = fn; },
  // lỗi (vd. thư mục sai) thì Promise bị từ chối; giao diện hiện thông báo nhanh
  async ask(text, d, cfg) {
    desk = d;
    await post({ t: 'ask', text, cfg, msg: crypto.randomUUID() });
    if (cfg.folder && !backend.folders.includes(cfg.folder)) backend.folders.push(cfg.folder);
  },
  prompt: (card, text, d, cfg, msg) => to(card, { t: 'prompt', text, cfg, msg }), // cả khi card đang chạy: Claude đọc ở chỗ nghỉ kế tiếp
  retry: (card, d, cfg) => to(card, { t: 'retry', cfg }),
  split: (card, { turn, items }) => to(card, { t: 'split', turn, items }),
  blocked: card => idOf.has(card) ? null : ENDED,
  stop(card) {
    const id = idOf.get(card);
    if (id) post({ t: 'stop', card: id }).catch(e => idOf.has(card) && apply(card, { status: 'error', busy: null, error: e.message }));
  },
  close(card) { // daemon đóng cả nhánh
    const id = idOf.get(card);
    for (const [k, c] of byId) if (!desk.alive(c)) byId.delete(k);
    if (id) post({ t: 'close', card: id }).catch(() => {});
  },
  /** Thư mục con của `folder` (null: thư mục nhà) → {path, home, list}. */
  async browse(folder = null) {
    const p = new Promise(r => dirs.set(folder, r)); // `dirs` có thể tới trước khi POST trả lời
    await post({ t: 'dirs', folder });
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
