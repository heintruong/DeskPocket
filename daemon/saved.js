// @ts-check
// Bản lưu của một bàn (tab): dựng lại từng card từ chính các tin daemon phát (`apply` của src/record.js, cùng code với giao diện), thêm thứ
// chỉ daemon biết (session, danh sách việc, cấu hình, card nguồn), rồi ghi vào kho. Lát 1a: chỉ ghi, chưa đọc lại để khôi phục.
// Hội thoại, lệnh, diff nằm dạng chữ thường. Không lưu nội dung file đính kèm, token, cookie, biến môi trường: chỉ các trường có tên trong
// src/record.js được ghi. Plan: docs/plans/2026-12-24-lat-3-luu-tru.md.
import { apply, pack, readCard, trim } from '../src/record.js';
import { last, same } from '../src/turns.js';
import { cleanPatch } from '../src/wire.js';

const TRIES = 3; // số lần tự ghi lại sau lỗi, tới khi có một lần ghi được; thay đổi mới thì luôn thử
const MAX_CARD_DOC = 2 * 1024 * 1024; // mỗi card trong file; quá thì cắt lịch sử cũ (`trim`)

/** @typedef {import('./sessions.js').Card} Card */
/** @param {any[]} atts */
const names = (atts) => atts.map(({ name, kind }) => ({ name, kind }));
/** @param {Card} e */
const cfgOf = (e) => ({ model: e.model, effort: e.effort, mode: e.mode, folder: e.folder ? e.cwd : null });

/**
 * @param {{store: {read: (key: string) => Promise<any>, write: (key: string, doc: object) => Promise<void>}, key: string, delay?: number, most?: number, max?: number}} o
 * Ghi sau khi yên `delay` ms, chậm nhất `most` ms kể từ thay đổi đầu; lượt xong, đóng card, mất kết nối thì ghi ngay
 */
export function createSaved({ store, key, delay = 2000, most = 5000, max = MAX_CARD_DOC }) {
  /** @type {Map<string, {c: any, e: Card|null, out: any, bad?: boolean}>} `c`: bản ghi · `e`: card đang sống ở daemon, null khi nó đã bị bỏ vì mất kết nối · `out`: dạng để ghi, null khi đã cũ · `bad`: đã báo là không gói được */
  const cards = new Map();
  let n = 0; // số lớn nhất từng dùng làm id, kể cả của card đã đóng
  let dirty = false, urgent = false, since = 0, checked = false, warned = '', tries = 0, over = false;
  /** @type {any} */ let timer = null;
  /** @type {Promise<void>} */ let writing = Promise.resolve();

  /** Chép vào bản ghi những gì chỉ daemon biết. @param {any} c @param {Card} e */
  function facts(c, e) {
    if (e.model) c.cfg = cfgOf(e); // chưa chạy lần nào thì giữ cấu hình lấy từ card cha lúc tách
    c.from = e.from;
    c.seed = e.seed;
    c.queue = [...e.pending.values(), ...e.waiting].map(({ id, text, atts }) => ({ id, text, atts: names(atts) }));
    for (const t of c.turns) {
      const x = e.turns.find((y) => y.id === t.id);
      if (x) Object.assign(t, { sid: x.sid, lastUuid: x.lastUuid, cut: x.cut, tasks: x.tasks, atts: x.atts });
    }
  }
  /** Dạng để ghi của một card, null khi không gói được: chỉ thiếu card đó, cả bàn vẫn ghi. @param {{c: any, e: Card|null, out: any, bad?: boolean}} x */
  function packed(x) {
    if (x.out) return x.out;
    try {
      if (x.e) facts(x.c, x.e);
      const all = pack(x.c), out = trim(all, max);
      if (out !== all) x.c = readCard(out) ?? x.c; // thứ đã cắt khỏi file thì bộ nhớ cũng bỏ: bản ghi không lớn mãi
      x.bad = false;
      return x.out = out;
    } catch (err) {
      if (!x.bad) console.error(`Không lưu được card ${x.c.id}:`, err);
      x.bad = true;
      return null;
    }
  }

  // ponytail: mỗi lần ghi là ghi cả bàn (chỉ card vừa đổi mới gói lại). Bàn hàng trăm MB thì chia mỗi card một file
  function flush() {
    clearTimeout(timer);
    return writing = writing.then(async () => {
      if (!dirty) return;
      dirty = urgent = false;
      since = 0;
      const doc = { n, cards: [...cards.values()].map(packed).filter(Boolean) }; // gói trước khi chạm đĩa: đĩa hỏng thì bộ nhớ vẫn được cắt
      try {
        if (!checked) await store.read(key); // file hỏng hoặc của bản mới hơn được để sang bên trước khi ghi lên
        checked = true;
        await store.write(key, doc);
        warned = '';
        tries = 0;
      } catch (err) { // không ghi được thì việc của Claude vẫn chạy; tự thử lại vài lần, và mỗi lần có thay đổi mới
        if (!dirty && !over && tries++ < TRIES) { timer = setTimeout(flush, most); timer.unref(); } // `dirty`: đã có thay đổi mới, nó tự hẹn rồi
        dirty = true;
        const why = String(/** @type {any} */ (err)?.code ?? err);
        if (why !== warned) console.error(`Không lưu được bàn ${key}: ${why}`);
        warned = why;
      }
    });
  }
  function later(now = false) {
    dirty = true;
    urgent ||= now; // tin theo sau (mức dùng, log) không được đẩy lùi lần ghi ngay
    since ||= Date.now();
    clearTimeout(timer);
    timer = setTimeout(flush, urgent ? 0 : Math.max(0, Math.min(delay, since + most - Date.now()))); // 0: sau khi code đang chạy ghi xong mã session của lượt
    timer.unref();
  }

  /** Card mới. @param {any} m tin `root` hoặc `child` @param {Card} e */
  function born(m, e) {
    if (m.t === 'root') for (const [id, x] of cards) if (!x.e) cards.delete(id); // lát 1a: trang nối lại là bàn trống, câu hỏi mới mở bàn mới. Lát 1b phát lại card cũ thì bỏ dòng này
    n = Math.max(n, Number(/\d+$/.exec(m.id)?.[0] ?? 0));
    const c = { id: m.id, parent: m.parent, status: 'todo', turns: [], queue: [], ...cleanPatch(m.data) };
    cards.set(m.id, { c, e, out: null });
    const p = m.parent && cards.get(m.parent);
    if (p?.e) c.cfg = { ...cfgOf(p.e), folder: e.folder ? e.cwd : null }; // chỉ trong bản lưu: daemon chạy card này bằng cấu hình mà câu đầu mang theo
    // Dòng danh sách đã thành card này: giao diện nhớ dòng bạn bấm, còn `split` chỉ mang chữ. Đúng một dòng cùng chữ mà chưa có card thì là nó;
    // nhiều dòng trùng chữ thì không đoán, để trống. Lát 1b cho `split` mang theo id danh sách và số dòng.
    const t = p && p.c.turns.find((/** @type {any} */ x) => x.id === e.from?.turn);
    const rows = t?.lists.flatMap((/** @type {any} */ l) => l.items).filter((/** @type {any} */ i) => !cards.has(i.card) && same(i, { ...c, detail: c.summary }));
    if (rows?.length === 1) { rows[0].card = m.id; p.out = null; }
  }

  return {
    /** Một tin daemon vừa phát. Không bao giờ ném: hỏng bản lưu thì lượt vẫn chạy. @param {any} m @param {Card|undefined} e card của tin, nếu có */
    take(m, e) {
      try {
        if (m.t === 'root' || m.t === 'child') { if (e) born(m, e); return later(); }
        const x = m.card && cards.get(m.card);
        if (!x) return;
        apply(x.c, m);
        x.out = null;
        later(m.t === 'update' && last(x.c)?.state !== 'running' && ['done', 'error'].includes(m.patch.status));
      } catch (err) { console.error('Bản lưu bỏ qua một tin:', err); }
    },
    /** Card `id` đổi mà không có tin nào: câu mới vào hàng, tiến trình vừa thoát. @param {string} id */
    touch(id) { const x = cards.get(id); if (x?.e) { x.out = null; later(); } },
    /** Người dùng đã đóng các card này. @param {string[]} ids */
    gone(ids) { if (ids.filter((id) => cards.delete(id)).length) later(true); },
    /** Mất kết nối, ngay trước khi daemon bỏ mọi card: chốt bản ghi như lúc này, vẫn giữ. */
    freeze() {
      for (const x of cards.values()) if (x.e) { x.out = null; packed(x); x.e = null; dirty = true; }
      if (dirty) flush();
    },
    /** Ghi nốt thứ còn chờ; xong khi đã nằm trên đĩa (hoặc đã báo lỗi). */
    flush,
    /** Như `flush`, và từ đây không tự ghi lại nữa: tab đóng rồi mở lại có bản lưu mới, bản này không được ghi đè lên. */
    stop() { over = true; return flush(); },
  };
}
