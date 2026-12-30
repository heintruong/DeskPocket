// @ts-check
// Hàng đợi thuần logic: khóa thư mục, giới hạn lượt chạy, hàng quyết định theo card.
import path from 'node:path';

/** @param {AbortSignal} [signal] */
const abortError = (signal) =>
  signal?.reason ?? new DOMException('Đã hủy', 'AbortError');

/**
 * Hàng chờ. `take` lấy hết chỗ nó cần rồi trả null; còn chỗ nào bận thì không lấy gì, trả chỗ đó để đứng chờ ở đấy. Nó chạy liền một mạch lúc có người nhả, nên không ai thấy một chỗ
 * bị giữ tạm: người chờ nhiều chỗ mà giữ tạm một chỗ rồi nhả thì vài người như vậy chuyền nhau mãi, daemon đứng hẳn.
 * @param {() => Semaphore|null} take @param {() => () => void} give cách nhả, hỏi sau khi đã lấy @param {AbortSignal} [signal] @param {() => void} [wait] gọi khi phải chờ @returns {Promise<() => void>}
 */
function line(take, give, signal, wait) {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    /** @type {Semaphore|null} */ let at = null;
    const go = () => { at = take(); if (at) at.q.push(go); else { signal?.removeEventListener('abort', off); resolve(give()); } };
    const off = () => { if (at) at.q.splice(at.q.indexOf(go), 1); reject(abortError(signal)); };
    go();
    if (at) { signal?.addEventListener('abort', off, { once: true }); wait?.(); }
  });
}
/** Nhả hết `held` rồi mới gọi người chờ, để ai cần nhiều chỗ thì thấy đủ ngay. Gọi lần nữa thì không làm gì. @param {Semaphore[]} held */
const releaser = (held) => () => {
  const all = held.splice(0);
  for (const s of all) s.free++;
  for (const s of all) while (s.free > 0 && s.q.length) s.q.shift()?.(); // mỗi người chờ được thử một lần: chưa đủ chỗ thì nó sang đứng ở chỗ còn bận
};

/** Semaphore FIFO; chờ có thể hủy bằng signal. */
class Semaphore {
  /** @param {number} max */
  constructor(max) {
    this.free = max; // âm: thư mục mới nằm trong nhiều cây đang có người giữ
    /** @type {Array<() => void>} */
    this.q = [];
  }

  get waiting() { return this.q.length; }

  /** @param {AbortSignal} [signal] @returns {Promise<() => void>} */
  acquire(signal) { return line(() => { if (this.free <= 0) return this; this.free--; return null; }, () => releaser([this]), signal); }
}

const near = (/** @type {string} */ a, /** @type {string} */ b) => a === b || [[a, b], [b, a]].some(([x, y]) => y.startsWith(x.endsWith(path.sep) ? x : x + path.sep));

/**
 * Mỗi thư mục một người giữ; FIFO.
 * ponytail: khóa theo đúng một đường dẫn (realpath). Nhánh làm ở `repo` và nhánh làm ở `repo/src` không chờ nhau; cần thì khóa theo
 * quan hệ cha con, hoặc cho mỗi nhánh một git worktree.
 */
export class FolderLock {
  constructor() {
    /** @type {Map<string, Semaphore>} */
    this.locks = new Map();
    /** @type {Set<{roots: string[], held: Semaphore[]}>} */
    this.trees = new Set();
  }

  /** @param {string} folder */
  #at(folder) {
    let s = this.locks.get(folder);
    if (!s) {
      this.locks.set(folder, (s = new Semaphore(1)));
      for (const t of this.trees) if (t.roots.some((r) => near(r, folder))) { s.free--; t.held.push(s); } // người giữ cả cây giữ luôn chỗ mới
    }
    // ponytail: Map không dọn thư mục cũ; chỉ vài thư mục mỗi phiên.
    return s;
  }

  /** @param {string} folder @param {AbortSignal} [signal] @returns {Promise<() => void>} */
  async acquire(folder, signal) { return this.#at(folder).acquire(signal); }

  /**
   * Giữ `roots` và mọi thư mục nằm trong hay chứa chúng, tất cả cùng lúc: việc sửa cả cây (đưa bản riêng về). Còn một chỗ bận thì không giữ chỗ nào trong lúc chờ nó, để việc
   * khác khỏi xếp hàng sau một người chưa làm được gì. Tới lượt thì xem lại từ đầu, vì trong lúc chờ có thể đã có người ở một thư mục con mới.
   * ponytail: nhiều thư mục con thay nhau bận suốt thì chờ mãi; cần thì xếp chỗ trước cho người chờ lâu.
   * @param {string[]} roots @param {AbortSignal} signal @param {() => void} wait gọi khi phải chờ @returns {Promise<() => void>}
   */
  async acquireTree(roots, signal, wait) {
    for (const r of roots) this.#at(r);
    const tree = { roots, held: /** @type {Semaphore[]} */ ([]) };
    return line(() => {
      const all = [...this.locks].filter(([f]) => roots.some((r) => near(r, f))).map(([, s]) => s), busy = all.find((s) => s.free <= 0);
      if (busy) return busy;
      for (const s of all) s.free--;
      tree.held = all; this.trees.add(tree);
      return null;
    }, () => { const give = releaser(tree.held); return () => { this.trees.delete(tree); give(); }; }, signal, wait);
  }
}

/** Tối đa `max` việc chạy cùng lúc. */
export class Limiter {
  /** @param {number} max */
  constructor(max) { this.sem = new Semaphore(max); }

  get waiting() { return this.sem.waiting; }

  /** @template T @param {() => Promise<T>} fn @param {AbortSignal} [signal] @returns {Promise<T>} */
  async run(fn, signal) {
    const release = await this.sem.acquire(signal);
    try { return await fn(); } finally { release(); }
  }
}

/**
 * @typedef {{ask: string, card: string, kind: string, data: object}} Ask
 */

/** Mỗi card chỉ một quyết định mở; cái sau chờ cái trước được trả lời. */
export class DecisionQueue {
  constructor() {
    this.n = 0;
    /** @type {Map<string, {open: Ask|null, free?: () => boolean, waiting: Array<{ask: Ask, resolve: (v: any) => void, free: () => boolean}>}>} */
    this.cards = new Map();
    /** @type {Map<string, (v: any) => void>} ask id đang mở -> resolve */
    this.opened = new Map();
    /** @type {(ask: Ask) => void} */
    this.handler = () => {};
  }

  /** @param {(ask: Ask) => void} fn */
  onOpen(fn) { this.handler = fn; }

  /** Card đang có quyết định chờ người dùng không. @param {string} card */
  has(card) { return !!this.cards.get(card)?.open; }

  /** `signal` hủy thì chỉ quyết định này trả `false`, cái khác của card vẫn chờ. `got`: nhận câu trả lời trước khi quyết định kế tiếp mở ·
   * `free`: xét ngay trước khi mở một quyết định đang chờ; true thì nó trả `true` luôn, không hỏi nữa.
   * @param {string} card @param {string} kind @param {object} data @param {AbortSignal} [signal] @param {{got?: (v: any) => void, free?: () => boolean}} [o] @returns {Promise<any>} */
  open(card, kind, data, signal, { got = () => {}, free = () => false } = {}) {
    if (signal?.aborted) return Promise.resolve(false);
    return new Promise((res) => {
      const onAbort = () => {
        const w = this.cards.get(card)?.waiting ?? [], i = w.findIndex((x) => x.ask === ask);
        if (i >= 0) { w.splice(i, 1); resolve(false); } else this.answer(ask.ask, false);
      };
      const resolve = (/** @type {any} */ v) => { signal?.removeEventListener('abort', onAbort); res(v); };
      signal?.addEventListener('abort', onAbort, { once: true });
      const done = (/** @type {any} */ v) => { got(v); resolve(v); };
      let c = this.cards.get(card);
      if (!c) this.cards.set(card, (c = { open: null, waiting: [] }));
      const ask = { ask: 'a' + ++this.n, card, kind, data };
      if (c.open) c.waiting.push({ ask, resolve: done, free });
      else this.#start(c, ask, done, free);
    });
  }

  /** @param {{open: Ask|null, free?: () => boolean}} c @param {Ask} ask @param {(v: any) => void} resolve @param {() => boolean} free */
  #start(c, ask, resolve, free) {
    c.open = ask; c.free = free;
    this.opened.set(ask.ask, resolve);
    this.handler(ask);
  }

  /** @param {string} askId @param {any} value */
  answer(askId, value) {
    const resolve = this.opened.get(askId);
    if (!resolve) return false;
    this.opened.delete(askId);
    const card = [...this.cards.values()].find((c) => c.open?.ask === askId);
    resolve(value);
    if (card) {
      card.open = null;
      let next = card.waiting.shift();
      for (; next?.free(); next = card.waiting.shift()) next.resolve(true);
      if (next) this.#start(card, next.ask, next.resolve, next.free);
    }
    return true;
  }

  /** Quyết định đang mở mà nay khỏi hỏi (`free`) thì trả `true`. */
  recheck() { for (const c of [...this.cards.values()]) if (c.open && c.free?.()) this.answer(c.open.ask, true); }

  /** @param {string} card @param {any} value */
  cancelCard(card, value) {
    const c = this.cards.get(card);
    if (!c) return;
    this.cards.delete(card);
    if (c.open) { this.opened.get(c.open.ask)?.(value); this.opened.delete(c.open.ask); }
    for (const w of c.waiting) w.resolve(value);
  }

  /** @param {any} value */
  cancelAll(value) {
    for (const card of [...this.cards.keys()]) this.cancelCard(card, value);
  }
}
