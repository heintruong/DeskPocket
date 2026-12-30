// @ts-check
// Bản lưu của một bàn (tab): dựng lại từng card từ chính các tin daemon phát (`apply` của src/record.js, cùng code với giao diện), thêm thứ
// chỉ daemon biết (session, danh sách việc, cấu hình, card nguồn) và bố cục mà trang báo, rồi ghi vào kho. Lúc mở thì đọc lại; mỗi lần trang
// nối vào thì phát lại (`play`) để trang dựng lại bàn. `createSessions` dựng card sống từ bản ghi (`wake`) để hỏi tiếp được.
// Hội thoại, lệnh, diff nằm dạng chữ thường. Không lưu nội dung file đính kèm, token, cookie, biến môi trường: chỉ các trường có tên trong
// src/record.js được ghi. Plan: docs/plans/2026-12-24-lat-3-luu-tru.md.
import { apply, pack, readCard, readCards, revive, trim, forPage, readView, readPart, mergeView, hold, sizeOf, worth, MAX_VIEW } from '../src/record.js';
import { last, rejoin } from '../src/turns.js';
import { cleanPatch } from '../src/wire.js';
import { createClosed } from './closed.js';
import { isSession } from './terminal.js';

const MAX_CARDS = 5000; // card trong một file; quá thì coi như không đọc được
const MAX_N = 1e14; // số đếm lớn hơn là file bị sửa tay: theo nó thì `n + 1` không còn đúng, mọi card mới trùng id
export const MAX_NOTE = 4000; // ký tự của một lời ghi quyết định
const TRIES = 3; // số lần tự ghi lại sau lỗi, tới khi có một lần ghi được; thay đổi mới thì luôn thử
const MAX_CARD_DOC = 2 * 1024 * 1024; // mỗi card trong file; quá thì cắt lịch sử cũ (`trim`)
const MAX_PEEK = 4 * 1024 * 1024; // cả nhánh trong một lần xem; quá thì mỗi card được một phần đều nhau, và cắt rồi mà còn quá gấp đôi thì thôi

/** @typedef {import('./sessions.js').Card} Card */
/** @param {any[]} atts */
const names = (atts) => atts.map(({ name, kind }) => ({ name, kind }));
/** Trường của card nói về lượt này, không nằm trong file: trang vào sau nhận riêng. */
const NOW = ['busy', 'noMcp', 'skipped', 'noSkills', 'lessSkills'];
/** @param {string} id */
const num = (id) => Number(/\d+$/.exec(id)?.[0] ?? 0);

/**
 * @param {{store: {read: (key: string) => Promise<any>, write: (key: string, doc: object) => Promise<void>}, key: string, delay?: number, most?: number, max?: number, now?: () => number, maxClosed?: number, mostClosed?: number}} o
 * Ghi sau khi yên `delay` ms, chậm nhất `most` ms kể từ thay đổi đầu; lượt xong, đóng card, mất kết nối thì ghi ngay
 */
export function createSaved({ store, key, delay = 2000, most = 5000, max = MAX_CARD_DOC, peekMax = MAX_PEEK, now, maxClosed, mostClosed }) {
  /** @type {Map<string, {c: any, e: Card|null, out: any, bad?: boolean, ask?: {id: string, turn: string|undefined}}>} `c`: bản ghi · `e`: card đang sống ở daemon, null khi vừa đọc từ file · `ask`: quyết định đang mở và lượt lúc hỏi · `out`: dạng để ghi, null khi đã cũ · `bad`: đã báo là không gói được */
  const cards = new Map();
  let n = 0; // số lớn nhất từng dùng làm id, kể cả của card đã đóng
  let dirty = false, urgent = false, since = 0, warned = '', tries = 0, over = false;
  /** @type {any} */ let view = { cards: {}, notes: [] }; // bố cục: hình dạng ở `readView`
  let closed = false; // không đọc được file: lần chạy này không bao giờ ghi lên nó
  /** @type {null|'corrupt'|'newer'|'unread'} */ let note = null; // sự cố chưa báo cho trang
  /** @type {any[]} */ let odd = []; // card trong file mà bản này không đọc được: ghi lại nguyên như cũ, không làm mất
  /** @type {any} */ let timer = null;
  /** @type {Promise<void>} */ let writing = Promise.resolve();

  const mine = new RegExp(`^${key === 'desk-claude' ? '' : key.slice(5) + '-'}d\\d{1,15}$`); // id card của tab này
  const shut = createClosed({ store, key: 'closed-' + key.slice(5), mine, now, max: maxClosed, most: mostClosed }); // kho "Đã đóng" của tab này
  let put = false; // vừa cất một nhánh: kho phải nằm trên đĩa trước khi bàn thôi giữ nhánh đó
  /** @type {Map<string, {x: any, item: any}>} */ const leaving = new Map(); // card đã cất mà lượt cuối chưa thoát hẳn: mã session còn có thể tới
  /** Đọc xong bản lưu và kho. Không card nào ra đời trước lúc này, nên id mới không bao giờ trùng id cũ. */
  const ready = Promise.resolve(store.read(key)).then((r) => {
    const d = r?.doc;
    note = r?.note ?? null;
    if (!d) return;
    const list = Array.isArray(d.cards) ? d.cards : [];
    if (list.length > MAX_CARDS) throw Object.assign(new Error('Quá nhiều card.'), { code: 'EFBIG' });
    const ours = (/** @type {any} */ j) => typeof j?.id === 'string' && mine.test(j.id);
    odd = list.filter((/** @type {any} */ j) => !ours(j));
    for (const c of readCards(list.filter(ours), odd)) cards.set(c.id, { c, e: null, out: null });
    if (odd.length) console.error(`Bàn ${key}: ${odd.length} card trong bản lưu không đọc được nên không hiện; chúng vẫn được giữ trong file.`);
    for (const x of [d.n, ...list.filter(ours).map((/** @type {any} */ j) => num(j.id))]) if (Number.isInteger(x) && x > n && x < MAX_N) n = x; // cả card không đọc được: card mới không được trùng id với nó
    if (sizeOf(d.view ?? null) <= MAX_VIEW) view = kept(readView(d.view) ?? view);
  }).catch((err) => { // quyền, đĩa: không biết trong file có gì nên không bao giờ ghi đè lên nó
    closed = true;
    note = 'unread';
    console.error(`Không đọc được bàn ${key}, lần chạy này bàn sẽ không được lưu: ${/** @type {any} */ (err)?.code ?? err}`);
  }).then(() => shut.ready).then(() => {
    for (const id of shut.ids()) if (num(id) < MAX_N) n = Math.max(n, num(id)); // card mới không được trùng id với card trong kho
    if (closed || shut.shut()) n = Math.max(n, Date.now()); // không biết file kia đã dùng những id nào: trùng thì lần sau một trong hai card bị coi là bản cũ
    shut.settle((id) => cards.has(id));
    return shut.flush().catch(() => {}); // vừa dọn lúc nạp; hỏng thì lần ghi sau ghi lại
  });

  /** Chỉ giữ chỗ của card đang có trên bàn. @param {any} v */
  const kept = (v) => ({ ...v, cards: Object.fromEntries(Object.entries(v.cards).filter(([k]) => cards.has(k))) });

  /** Chép vào bản ghi những gì chỉ daemon biết. @param {any} c @param {Card} e */
  function facts(c, e) {
    c.from = e.from;
    c.base = e.base;
    c.queue = [...e.pending.values(), ...e.waiting].map(({ id, text, atts, auto }) => ({ id, text, atts: names(atts), ...(auto && { auto }) }));
    for (const t of c.turns) {
      const x = e.turns.find((y) => y.id === t.id);
      if (x) Object.assign(t, { sid: x.sid, lastUuid: x.lastUuid, cut: x.cut, lost: x.lost, tasks: x.tasks, atts: x.atts });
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
      await ready;
      const kept = () => shut.flush().catch((err) => console.error(`Không lưu được kho Đã đóng của ${key}: ${/** @type {any} */ (err)?.code ?? err}`));
      if (!dirty || closed) return kept();
      const first = put, home = shut.home(); // chụp trước khi gói: mục nào về sau lúc này thì đợi lần ghi sau
      put = dirty = urgent = false;
      since = 0;
      const doc = { n, view, cards: [...[...cards.values()].map(packed).filter(Boolean), ...odd] }; // gói trước khi chạm đĩa: đĩa hỏng thì bộ nhớ vẫn được cắt
      try {
        if (first) await shut.flush(); // hỏng thì bàn cũng chưa ghi: nhánh vừa đóng còn trong file bàn
        await store.write(key, doc);
        shut.landed(home, new Set(doc.cards.map((c) => c?.id))); // giờ mới rời file kho: chết lúc nào card cũng nằm ở ít nhất một file
        warned = '';
        tries = 0;
      } catch (err) { // không ghi được thì việc của Claude vẫn chạy; tự thử lại vài lần, và mỗi lần có thay đổi mới
        if (!dirty && !over && tries++ < TRIES) { timer = setTimeout(flush, most); timer.unref(); } // `dirty`: đã có thay đổi mới, nó tự hẹn rồi
        dirty = true;
        put ||= first;
        const why = String(/** @type {any} */ (err)?.code ?? err);
        if (why !== warned) console.error(`Không lưu được bàn ${key}: ${why}`);
        warned = why;
        return;
      }
      await kept();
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
    n = Math.max(n, num(m.id));
    const c = { id: m.id, parent: m.parent, status: 'todo', turns: [], queue: [], ...cleanPatch(m.data), ...(m.cfg && { cfg: { ...m.cfg } }) };
    cards.set(m.id, { c, e, out: null });
    const p = m.parent && cards.get(m.parent);
    // dòng danh sách đã thành card này, đúng dòng bạn bấm; so tên để không nối nhầm khi danh sách vừa bị thay
    const { turn, list, row } = e.from ?? {};
    const i = p && list !== undefined && p.c.turns.find((/** @type {any} */ x) => x.id === turn)?.lists.find((/** @type {any} */ l) => l.id === list)?.items[row ?? -1];
    if (p && i && i.title === c.title) { i.card = m.id; p.out = null; }
  }

  /** Tin `restore` của một card, null khi không gói được. Card đang sống thì chụp đúng như lúc này, không sửa bản ghi; câu mà lần dừng trước trả lại vào nháp ở bố cục `v`. @param {string} id @param {any} x @param {any} v @param {(id: string) => string|null} codeOf */
  function shown(id, x, v, codeOf) {
    if (!x.e) { revive(x.c); x.out = null; }
    const c = x.c, code = codeOf(id), data = packed(x);
    if (c.draft) hold(v, id, c.draft);
    const lost = c.status === 'error' && last(c)?.atts.length; // file của câu lỗi chỉ nằm ở trang đã gửi nó
    return data && { t: 'restore', id, parent: cards.has(c.parent) ? c.parent : null, data: { ...forPage(data), ...(lost && { retry: false }) }, ...(code && { code }) };
  }

  /** Các bản ghi `list` (cha trước con) lên bàn thành card sống → các tin `restore`. Hỏng giữa chừng thì ném, bàn như cũ. @param {any[]} list @param {Record<string, any>} place @param {(c: any) => Card} make @param {(id: string) => string|null} codeOf @returns {any[]} */
  function seat(list, place, make, codeOf) {
    try {
      for (const c of list) {
        cards.set(c.id, { c, e: null, out: null });
        if (place[c.id]) view.cards[c.id] = place[c.id];
      }
      wake(make);
      return list.map((c) => {
        const v = { cards: { [c.id]: structuredClone(view.cards[c.id] ?? {}) } }, m = shown(c.id, cards.get(c.id), v, codeOf);
        if (!m) throw new Error(`Không gói được card ${c.id}.`);
        return { ...m, at: v.cards[c.id] };
      });
    } catch (err) {
      for (const c of list) { cards.delete(c.id); delete view.cards[c.id]; }
      throw err;
    }
  }
  /** Dựng card sống cho mọi bản ghi chưa có. @param {(c: any) => Card} make */
  function wake(make) {
    for (const x of cards.values()) if (!x.e) { revive(x.c); x.e = make(x.c); x.out = null; }
  }

  /** Id của cả nhánh `id`, cha trước con; rỗng khi không có card đó. @param {string} id */
  function tree(id) {
    const out = new Set(cards.has(id) ? [id] : []);
    for (const [k, x] of cards) if (out.has(x.c.parent)) out.add(k); // cha luôn đứng trước con
    return out;
  }
  /** Có gì để cất không. @param {any[]} docs */
  const full = (docs) => docs.some((c) => worth({ ...c, draft: c.draft || view.cards[c.id]?.draft }));

  return {
    /** Một tin daemon vừa phát. Không bao giờ ném: hỏng bản lưu thì lượt vẫn chạy. @param {any} m @param {Card|undefined} e card của tin, nếu có */
    take(m, e) {
      try {
        if (m.t === 'root' || m.t === 'child') { if (e) born(m, e); return later(); }
        const x = m.card && (cards.get(m.card) ?? leaving.get(m.card)?.x); // card vừa cất: Thành quả lúc tiến trình thoát
        if (!x?.e) return;
        if (m.t === 'ask') x.ask = { id: m.ask, turn: last(x.c)?.id };
        apply(x.c, m);
        x.out = null;
        later(m.t === 'update' && last(x.c)?.state !== 'running' && ['done', 'error'].includes(m.patch.status));
      } catch (err) { console.error('Bản lưu bỏ qua một tin:', err); }
    },
    /** Card `id` đổi mà không có tin nào: câu mới vào hàng, tiến trình vừa thoát. @param {string} id */
    touch(id) {
      const g = leaving.get(id), x = cards.get(id); if (x?.e) { x.out = null; later(); }
      if (!g) return;
      if (!g.x.e.running) leaving.delete(id);
      g.x.out = null;
      const c = packed(g.x);
      if (c) { shut.redo(g.item, c); later(); }
    },
    /** Mã vì sao nhánh `id` không cất được, hỏi trước khi đụng tới nó: card phải ở lại bàn. null: cất được, hoặc không có gì để cất. @param {string} id */
    bar(id) {
      const ids = [...tree(id)], docs = ids.map((k) => packed(/** @type {any} */ (cards.get(k))));
      if (docs.some((c) => !c)) return 'closed-stuck'; // không gói được: cất thì mất
      if (!full(docs)) return null;
      return shut.shut() ? 'closed-shut' : shut.fits(sizeOf(docs) + sizeOf(ids.map((k) => view.cards[k]))) ? null : 'closed-big';
    },
    /**
     * Người dùng đã đóng card này: cả nhánh rời bàn, vào kho "Đã đóng" → id mục kho, null khi nhánh trống nên bỏ hẳn. Việc còn
     * dở thành "Đã dừng", không mang cờ "dừng lúc tắt" vì chính người dùng đóng nó. @param {string} id
     */
    close(id) {
      const out = tree(id);
      if (!out.size) return null;
      /** @type {Record<string, any>} */ const place = {};
      const list = [...out].map((k) => /** @type {any} */ (cards.get(k)));
      for (const x of list) { const { halted } = x.c; revive(x.c); if (!halted) delete x.c.halted; x.out = null; }
      const docs = list.map((x) => packed(x)).filter(Boolean), some = full(docs);
      shut.part(out);
      for (const k of out) {
        if (view.cards[k]) { const { fresh, ...p } = view.cards[k]; place[k] = p; } // đóng là đã xem
        cards.delete(k);
        delete view.cards[k];
      }
      later(true);
      if (docs[0]?.id !== id || !some) return null;
      const item = shut.put(id, docs.filter((c) => c.id === id || docs.some((p) => p.id === c.parent)), place);
      put = true;
      for (const x of list) if (x?.e?.running) leaving.set(x.c.id, { x, item });
      return id;
    },
    /** Id mọi card trong mục `item`, null khi không có mục đó. @param {any} item @returns {string[]|null} */
    inside: (item) => shut.get(item)?.cards.map((/** @type {any} */ c) => c.id) ?? null,
    /** Nhánh `item` để xem: mỗi card như `restore.data`, gốc trước, cha trước con; null khi không có mục đó, 'closed-huge' khi quá lớn. Dựng từ bản chép: kho và bàn không đổi. @param {any} item @returns {any[]|'closed-huge'|null} */
    peek(item) {
      const x = shut.get(item);
      if (!x) return null;
      let out = readCards(x.cards).map((c) => { revive(c); return forPage(pack(c)); });
      if (sizeOf(out) > peekMax) out = out.map((c) => trim(c, peekMax / out.length));
      return sizeOf(out) > 2 * peekMax ? 'closed-huge' : out;
    },
    /**
     * Nhánh `item` rời kho, về bàn đúng chỗ cũ → các tin `restore`, null khi không có mục đó. Cha còn trên bàn thì nối lại, không thì gốc nhánh
     * thành card đầu. Card dựng lại đúng như card đọc từ file (`wake`). Hỏng giữa chừng thì ném, mục còn nguyên trong kho. @param {any} item @param {(c: any) => Card} make @param {(id: string) => string|null} codeOf
     */
    reopen(item, make, codeOf) {
      const x = shut.get(item);
      if (!x || x.cards.some((c) => cards.has(c.id))) return null;
      const list = readCards(x.cards), up = x.cards[0].parent;
      if (cards.has(up)) list[0].parent = up;
      const out = seat(list, x.place, make, codeOf);
      shut.lift(x);
      later(true);
      return out;
    },
    /**
     * Một card dựng từ ngoài bàn (phiên ở terminal, daemon/terminal.js), id đã đặt: qua `readCard` như card đọc từ file → tin `restore`. Hỏng thì ném, bàn như cũ.
     * @param {any} doc @param {(c: any) => Card} make @param {(id: string) => string|null} codeOf
     */
    adopt(doc, make, codeOf) {
      const c = readCard(doc);
      if (!c || cards.has(c.id)) throw new Error('Bản ghi card không hợp lệ.');
      const [m] = seat([c], {}, make, codeOf);
      n = Math.max(n, num(c.id));
      later(true);
      return m;
    },
    /** Id ảnh trong mục `item` của kho "Đã đóng" (null: mọi mục); không nói mục nào thì của cả tab, kể cả trên bàn. @param {any} [item] @returns {string[]} */
    shots: (item) => [...shut.cards(item ?? null), ...(item === undefined ? [...cards.values()].map((x) => x.c) : [])].flatMap((c) => c.turns.flatMap((/** @type {any} */ t) => (t.shots ?? []).map((/** @type {any} */ s) => s.id))).filter(Boolean),
    /** Xóa hẳn một mục; null là dọn hết. → có gì đổi không. @param {any} item */
    forget(item) { const did = shut.drop(item); if (did) flush(); return did; },
    /** Số mục "Đã đóng" có card làm việc trong `dir`. @param {string} dir */
    closedIn: (dir) => shut.inDir(dir),
    /** Kho "Đã đóng", rút gọn cho trang. */
    closed: () => shut.list(),
    /** Chữ để tìm trong kho đó: [{id, texts}]. */
    closedTexts: () => shut.texts(),
    /** Bản nhỏ của ảnh `shot` trong card `id` → có nhận không: ảnh không có, hay đã có bản nhỏ, thì không. @param {string} id @param {any} shot @param {string} thumb */
    thumb(id, shot, thumb) {
      const x = cards.get(id), did = !!x && apply(x.c, { t: 'shot', id: shot, thumb });
      if (did) { x.out = null; later(); }
      return did;
    },
    /** Người dùng trả lời quyết định `ask`; `words`: lời ghi do giao diện viết, hủy thì không có. @param {string} ask @param {any} words */
    decided(ask, words) {
      if (typeof words !== 'string' || !words) return;
      for (const x of cards.values()) if (x.e && x.ask?.id === ask) {
        const turn = x.ask.turn;
        apply(x.c, { t: 'decide', note: words.slice(0, MAX_NOTE), turn: x.c.turns.find((/** @type {any} */ t) => t.id === turn) ?? null });
        x.out = null;
        later();
      }
    },
    /** Các phần bố cục trang vừa đổi → null, hoặc mã lỗi và bản cũ còn nguyên. Phần không gửi, card không nhắc tới: như cũ. @param {any} v */
    look(v) {
      if (sizeOf(v) > MAX_VIEW) return 'view-too-big';
      const now = readPart(v);
      if (!now) return 'view-bad';
      const next = kept(mergeView(view, now));
      if (sizeOf(next) > MAX_VIEW) return 'view-too-big'; // từng phần thì vừa, cả bàn thì không: ghi ra là lần sau không đọc lại được
      view = next;
      for (const k in now.cards) { const x = cards.get(k); if (x?.c.draft) { delete x.c.draft; x.out = null; } } // ô gõ trên trang đã nhận câu chưa đọc
      later();
      return null;
    },
    /** `path` có phải file mà card `id` trên bàn đã đổi hay đưa ra không: danh sách được phép của `/made` và `reveal`. @param {string} id @param {string} path */
    made(id, path) { const c = cards.get(id)?.c; return [...c?.changes ?? [], ...c?.artifacts ?? []].some((/** @type {any} */ x) => x.path === path); },
    ready,
    /** Lượt `turn` của card `id` theo bản ghi: trạng thái, câu trả lời. @param {string} id @param {string} turn */
    turn: (id, turn) => cards.get(id)?.c.turns.find((/** @type {any} */ t) => t.id === turn),
    /** Thư mục của các card trên bàn và trong kho, card tạo sau đứng trước (id card tăng dần, chung cho cả hai). Lấy từ file nên chưa đáng tin. @returns {string[]} */
    folders: () => [...new Set([...[...cards.values()].map(({ c }) => ({ id: c.id, folder: c.apart?.from ?? c.cfg?.folder })), ...shut.list()].sort((a, b) => num(b.id) - num(a.id)).map((x) => x.folder).filter((f) => typeof f === 'string'))],
    /** Mã phiên mà bàn và kho "Đã đóng" còn trỏ tới, ở lượt nào hay ở `base` của nhánh: thứ daemon/keep.js giữ. File bàn chưa đáng tin: chỉ lấy đúng dạng mã phiên. @returns {Set<string>} */
    sessions: () => new Set([...[...cards.values()].flatMap((x) => [x.c, x.e]), ...shut.cards(null)].flatMap((c) => c ? [c.base, ...c.turns] : []).map((t) => t?.sid).filter(isSession)),
    /** Số lớn nhất đã dùng làm id card. */
    top: () => n,
    /** Bản chụp để một trang dựng bàn, sau `ready`: `desk`, mỗi card một `restore` (kèm `update` cho thứ đang diễn ra mà file không giữ: `NOW`), rồi `closed`. `codeOf(id)`: mã vì sao card chỉ để xem, hoặc null.
     * Câu mà lần dừng trước trả lại thành nháp, và ở lại trong bản ghi tới khi trang báo bố cục có card đó: bố cục bị từ chối thì chữ không mất. `desk.held`: riêng các câu đó, cho trang đang giữ bố cục mới hơn.
     * @param {(id: string) => string|null} [codeOf] */
    play(codeOf = () => null) {
      /** @type {any[]} */ const out = [], v = structuredClone(view), say = note;
      /** @type {Record<string, string>} */ const held = {};
      if (!closed) note = null; // mỗi sự cố báo một lần; không ghi được thì là chuyện đang diễn ra, trang nào cũng cần biết
      for (const [id, x] of cards) {
        v.cards[id] ??= {}; // trang biết ngay bàn có card, không hiện màn trống
        const m = shown(id, x, v, codeOf);
        if (m) out.push(m);
        const { draft } = x.c, patch = Object.fromEntries(NOW.filter((k) => x.c[k]).map((k) => [k, x.c[k]]));
        if (x.c.bring?.going) patch.bring = x.c.bring; // đang đưa về: `readCard` bỏ `going`
        if (draft) held[id] = draft;
        if (m && Object.keys(patch).length) out.push({ t: 'update', card: id, patch });
      }
      return [{ t: 'desk', view: v, note: say, ...(Object.keys(held).length && { held }) }, ...out, { t: 'closed', list: shut.list(), note: shut.note() }];
    },
    /**
     * Dựng card sống cho mỗi card đọc từ file, cha trước con, đúng một lần sau `ready`. `make` nhận bản ghi (việc còn dở đã thành "Đã dừng")
     * và trả card của daemon. @param {(c: any) => Card} make
     */
    wake,
    /**
     * Card `id` vừa bị dừng vì mất kết nối. `texts`: câu Claude chưa đọc, không có trang nào nhận nên vào nháp ở đây · `on`: lượt đang chạy,
     * chưa trả lời xong thì card mang cờ "dừng lúc tắt". @param {string} id @param {string[]} texts @param {boolean} on
     */
    paused(id, texts, on) {
      const x = cards.get(id);
      if (!x) return;
      const c = x.c, back = texts.filter(Boolean);
      if (back.length) c.draft = rejoin([...back, c.draft]);
      if (!c.turns.length) c.status = 'todo'; // câu đầu chưa kịp chạy
      else if (on && c.status === 'stopped') c.halted = true;
      x.out = null;
      later(true);
    },
    /** Ghi nốt thứ còn chờ; xong khi đã nằm trên đĩa (hoặc đã báo lỗi). */
    flush,
    /** Như `flush`, và từ đây không tự ghi lại nữa: tab đóng rồi mở lại có bản lưu mới, bản này không được ghi đè lên. */
    stop() { over = true; return flush(); },
  };
}
