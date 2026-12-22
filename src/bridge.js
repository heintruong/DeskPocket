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
    if (['working', 'wait'].includes(c.status)) end(c, error);
    else if (refused.delete(c)) end(c);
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
const refused = new WeakMap(); // card → {text, back}: prompt daemon chưa nhận, và trạng thái card trước đó
const inflight = new WeakSet(); // card đang có prompt hoặc Thử lại chưa được trả lời
const end = (card, error = ENDED) => apply(card, { status: 'error', busy: null, error, retry: false });
// prompt, retry: mỗi card một tin một lúc; lỗi hiện ngay trên card đó. Prompt bị từ chối thì Thử lại gửi lại đúng prompt ấy,
// không chạy lại lượt cũ của card (có thể chạy lại lệnh).
async function turn(card, msg) {
  if (inflight.has(card)) return;
  const id = idOf.get(card), back = refused.get(card)?.back ?? { status: card.status, error: card.error ?? null };
  if (!id) return end(card);
  inflight.add(card);
  try {
    await post({ ...msg, card: id });
    if (msg.t === 'prompt' && refused.delete(card)) apply(card, { ...back, retry: undefined }); // hết lỗi gửi; lỗi thật từ trước thì còn
  } catch (e) {
    if (!idOf.has(card)) return end(card);
    if (msg.t === 'prompt') refused.set(card, { text: msg.text, back });
    apply(card, { status: 'error', busy: null, error: e.message, retry: msg.t === 'prompt' || undefined });
  } finally { inflight.delete(card); }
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
  else if (s === 'done' && card.type === 'reply' && body != null) { // `done` không kèm `body` là đã dừng, không ăn mừng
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
  log(m) { const c = byId.get(m.card); if (c) desk.log(c, String(m.line)); },
  stream(m) { const c = byId.get(m.card); if (c) desk.stream(c, m.text); },
  usage(m) { apply(byId.get(m.card), { context: m.context }); },
  async ask(m) {
    const c = byId.get(m.card);
    if (!c) return;
    if (m.kind !== 'perm') return console.warn(`[bridge] loại quyết định lạ: ${m.kind}`);
    const value = await desk.permission(c, { tool: m.data?.tool, command: m.data?.command, change: m.data?.change });
    if (st.connected) post({ t: 'answer', ask: m.ask, value }).catch(() => {}); // daemon có thể đã tự hủy quyết định này
  },
  files(m) { lists.set(m.folder, m.list); onFiles(); },
};

export const backend = {
  commands: [], samples: [], folders: [],
  ready,
  onStatus(fn) { listener = fn; fn({ ...st }); },
  onFiles(fn) { onFiles = fn; },
  // lỗi (vd. thư mục sai) thì Promise bị từ chối; giao diện hiện thông báo nhanh
  async ask(text, d, cfg) {
    desk = d;
    await post({ t: 'ask', text, cfg });
    if (cfg.folder && !backend.folders.includes(cfg.folder)) backend.folders.push(cfg.folder);
  },
  prompt: (card, text, d, cfg) => turn(card, { t: 'prompt', text, cfg }),
  retry: (card, d, cfg) => turn(card, refused.has(card) ? { t: 'prompt', text: refused.get(card).text, cfg } : { t: 'retry', cfg }),
  blocked: card => !idOf.has(card) ? ENDED : inflight.has(card) ? 'Đang gửi câu trước, chờ một chút.' : null,
  stop(card) {
    const id = idOf.get(card);
    if (id) post({ t: 'stop', card: id }).catch(e => idOf.has(card) && apply(card, { status: 'error', busy: null, error: e.message }));
  },
  close(card) { // daemon đóng cả nhánh
    const id = idOf.get(card);
    for (const [k, c] of byId) if (!desk.alive(c)) byId.delete(k);
    if (id) post({ t: 'close', card: id }).catch(() => {});
  },
  // ponytail: hỏi một lần cho mỗi thư mục, file tạo sau đó chỉ hiện khi nối lại; cần tươi hơn thì hỏi lại mỗi lần mở menu
  files(folder) {
    if (!folder) return [];
    if (!lists.has(folder)) { lists.set(folder, []); post({ t: 'files', folder }).catch(() => lists.delete(folder)); }
    return lists.get(folder) ?? [];
  },
};
connect();
