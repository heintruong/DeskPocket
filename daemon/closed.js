// @ts-check
// Kho "Đã đóng" của một bàn (tab): mỗi mục là một nhánh card đã đóng, nằm trong `closed-<tab>.json`, cùng dạng card với bản lưu của bàn.
// Chỉ giữ, liệt kê và dọn; đóng và mở lại card: daemon/saved.js. Plan: docs/plans/2026-12-24-lat-3-luu-tru.md.
import { readCards, readView, sizeOf } from '../src/record.js';
import { branchTexts } from '../src/find.js';
import { below } from './paths.js';
import { MAX_FILE } from './store.js';

const MAX_AGE = 30 * 24 * 3600 * 1000; // ms. Claude Code cũng tự xóa session sau 30 ngày
const MAX_ITEMS = 50, MAX_SIZE = 20 * 1024 * 1024; // số nhánh · byte của cả kho
const MAX_DOC = MAX_FILE - 8 * 1024 * 1024; // byte: quá thì file không ghi được nữa. Chừa chỗ cho phần cuối của lượt đang thoát (`redo`)

/** @typedef {{id: string, at: number, place: Record<string, any>, cards: any[], size: number}} Item `id`: id card gốc của nhánh · `at`: lúc đóng · `place`: chỗ của từng card · `cards`: như `pack`, gốc đứng đầu, cha trước con */

/** @param {{store: {read: (key: string) => Promise<any>, write: (key: string, doc: object) => Promise<void>}, key: string, mine: RegExp, now?: () => number, max?: number, most?: number}} o `mine`: dạng id card của tab này */
export function createClosed({ store, key, mine, now = Date.now, max = MAX_SIZE, most = MAX_DOC }) {
  /** @type {Item[]} */ let items = []; // mới nhất đứng trước
  /** @type {Item[]} */ let home = []; // đang về bàn: không còn trong danh sách, nhưng ở lại trong file tới khi file bàn đã có card của nó (`landed`)
  /** @type {any[]} */ let odd = []; // mục mà bản này không đọc được: giữ nguyên trong file, "Dọn hết" thì bỏ
  let dirty = false, shut = false; // `shut`: không đọc được file nên không bao giờ ghi lên nó
  /** @type {null|'closed-corrupt'|'closed-newer'|'closed-unread'} */ let note = null;

  const weigh = (/** @type {Omit<Item, 'size'>} */ { id, at, place, cards }) => ({ id, at, place, cards, size: sizeOf({ id, at, place, cards }) });
  /** Mục trong file chưa đáng tin: đúng dạng id, card nào cũng đọc được, gốc đứng đầu. @param {any} j @returns {Item|null} */
  function read(j) {
    if (typeof j?.id !== 'string' || !mine.test(j.id) || !Number.isFinite(j.at) || !Array.isArray(j.cards)) return null;
    /** @type {any[]} */ const rest = [], got = readCards(j.cards, rest);
    if (rest.length || got[0]?.id !== j.id || !got.every((c) => mine.test(c.id)) || got.slice(1).some((c) => !c.parent)) return null;
    return weigh({ id: j.id, at: Math.min(j.at, now()), place: readView({ cards: j.place ?? {}, notes: [] })?.cards ?? {}, cards: j.cards });
  }
  /** Bỏ mục quá hạn (`old`), rồi bỏ cũ nhất trước cho tới khi vừa. Mục mới nhất luôn ở lại, dù một mình nó đã quá cỡ: người dùng vừa cất nó. @param {boolean} old */
  function sweep(old) {
    const had = items.length, since = now() - MAX_AGE;
    items = items.filter((x) => !old || x.at >= since).slice(0, MAX_ITEMS);
    let size = sizeOf(odd) + items.reduce((n, x) => n + x.size, 0);
    while (size > max && items.length > 1) size -= /** @type {Item} */ (items.pop()).size;
    if (items.length < had) dirty = true;
  }

  const ready = Promise.resolve().then(() => store.read(key)).then((r) => {
    note = r?.note ? /** @type {any} */ ('closed-' + r.note) : null;
    for (const j of Array.isArray(r?.doc?.items) ? r.doc.items : []) {
      const x = read(j);
      if (x && !items.some((y) => y.cards.some((c) => x.cards.some((d) => c.id === d.id)))) items.push(x); else odd.push(j);
    }
    if (odd.length) console.error(`Kho ${key}: ${odd.length} mục không đọc được nên không hiện; chúng vẫn được giữ trong file.`);
    items.sort((a, b) => b.at - a.at);
    sweep(false); // không theo tuổi: đồng hồ máy nhảy tới một lần là mất sạch kho dù không ai làm gì
  }).catch((err) => {
    shut = true;
    note = 'closed-unread';
    console.error(`Không đọc được kho ${key}, lần chạy này kho sẽ không được lưu: ${/** @type {any} */ (err)?.code ?? err}`);
  });

  return {
    ready,
    /** Sự cố lúc đọc, sau `ready`. Báo một lần; không ghi được thì báo mãi, vì nó đang diễn ra. */
    note() { const say = note; if (!shut) note = null; return say; },
    /** Không ghi được trong lần chạy này. */
    shut: () => shut,
    /** Thêm `size` byte thì file còn ghi được không (mục cũ hơn thì dọn được, mục đang về và mục không đọc được thì không). @param {number} size */
    fits: (size) => size + sizeOf(odd) + home.reduce((n, x) => n + x.size, 0) <= most,
    /** Id của mọi card trong kho, kể cả trong mục không đọc được. @returns {string[]} */
    ids: () => [...items.flatMap((x) => x.cards), ...odd.flatMap((j) => Array.isArray(j?.cards) ? j.cards : [])].map((c) => c?.id).filter((id) => typeof id === 'string' && mine.test(id)),
    /** Bỏ mục có card còn trên bàn: daemon chết giữa lúc đóng hay mở lại, bản trên bàn thắng. @param {(id: string) => boolean} has */
    settle(has) { const keep = items.filter((x) => !x.cards.some((c) => has(c.id))); if (keep.length < items.length) { items = keep; dirty = true; } },
    /** Cất một nhánh. @param {string} id @param {any[]} cards @param {Record<string, any>} place @returns {Item} */
    put(id, cards, place) { const x = weigh({ id, at: now(), place, cards }); items.unshift(x); dirty = true; sweep(true); return x; },
    /** Bản mới của card `c` trong mục `x`: lượt cuối của nó vừa thoát hẳn. @param {Item} x @param {any} c */
    redo(x, c) { if (!items.includes(x)) return; x.cards = x.cards.map((o) => o.id === c.id ? c : o); x.size = weigh(x).size; dirty = true; },
    /** Card của mục `id`; null là của mọi mục. @param {any} id @returns {any[]} */
    cards: (id) => items.filter((x) => id === null || x.id === id).flatMap((x) => x.cards),
    /** @param {any} id */
    get: (id) => items.find((x) => x.id === id),
    /** Mục `x` về bàn. @param {Item} x */
    lift(x) { items = items.filter((y) => y !== x); home.push(x); },
    /** Các mục đang về. Chụp trước khi dựng tài liệu của bàn, rồi báo lại bằng `landed` khi bàn đã nằm trên đĩa. */
    home: () => [...home],
    /** @param {Item[]} l @param {Set<string>} on id các card trong file bàn vừa ghi */
    landed(l, on) { const keep = home.filter((x) => !l.includes(x) || !x.cards.every((c) => on.has(c.id))); if (keep.length < home.length) { home = keep; dirty = true; } },
    /** Các card `ids` lại vừa được đóng, trước khi mục cũ của chúng kịp rời file: phần đó giờ thuộc mục mới. @param {Set<string>} ids */
    part(ids) {
      if (!home.some((x) => x.cards.some((c) => ids.has(c.id)))) return;
      home = home.map((x) => weigh({ ...x, cards: x.cards.filter((c) => !ids.has(c.id)) })).filter((x) => x.cards.length);
      dirty = true;
    },
    /** Lấy ra khỏi kho; `id` null là bỏ hết. → có gì đổi không. @param {any} id */
    drop(id) {
      const had = items.length + odd.length;
      items = id === null ? [] : items.filter((x) => x.id !== id);
      if (id === null) odd = [];
      if (items.length + odd.length === had) return false;
      return dirty = true;
    },
    /** Số mục có card làm việc trong `dir`. @param {string} dir */
    inDir: (dir) => items.filter((x) => x.cards.some((c) => typeof c.cfg?.folder === 'string' && below(c.cfg.folder, dir))).length,
    /** Danh sách cho trang: không có nội dung hội thoại. */
    list: () => items.map(({ id, at, cards }) => ({ id, at, count: cards.length, name: [cards[0].ref, cards[0].title || cards[0].meta].filter(Boolean).join(' · '), folder: cards[0].apart?.from ?? cards[0].cfg?.folder ?? null })),
    /** Chữ để tìm trong từng mục; chỉ gửi khi trang hỏi. Không có mã session, nhật ký hay diff. */
    texts: () => items.map(({ id, cards }) => ({ id, texts: branchTexts(cards) })),
    /** Ghi nếu có gì đổi; ghi hỏng thì ném, lần sau ghi lại. */
    async flush() {
      if (!dirty || shut) return;
      dirty = false;
      try { await store.write(key, { items: [...[...items, ...home].map(({ size, ...x }) => x), ...odd] }); } catch (err) { dirty = true; throw err; }
    },
  };
}
