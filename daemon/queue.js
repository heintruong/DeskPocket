// @ts-check
// Hàng đợi thuần logic: khóa thư mục, giới hạn lượt chạy, hàng quyết định theo card.
import path from 'node:path';

/** @param {AbortSignal} [signal] */
const abortError = (signal) =>
  signal?.reason ?? new DOMException('Đã hủy', 'AbortError');

/** Semaphore FIFO; chờ có thể hủy bằng signal. */
class Semaphore {
  /** @param {number} max */
  constructor(max) {
    this.free = max;
    /** @type {Array<() => void>} */
    this.q = [];
  }

  get waiting() { return this.q.length; }

  /** @param {AbortSignal} [signal] @returns {Promise<() => void>} */
  acquire(signal) {
    if (signal?.aborted) return Promise.reject(abortError(signal));
    if (this.free > 0) { this.free--; return Promise.resolve(this.#releaser()); }
    return new Promise((resolve, reject) => {
      const grant = () => { signal?.removeEventListener('abort', onAbort); resolve(this.#releaser()); };
      const onAbort = () => {
        const i = this.q.indexOf(grant);
        if (i >= 0) this.q.splice(i, 1);
        reject(abortError(signal));
      };
      this.q.push(grant);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  #releaser() {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const next = this.q.shift();
      if (next) next(); // chuyển thẳng chỗ cho người chờ kế tiếp
      else this.free++;
    };
  }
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
    /** @type {Set<{roots: string[], got: Promise<() => void>[]}>} */
    this.trees = new Set();
  }

  /** @param {string} folder @param {AbortSignal} [signal] @returns {Promise<() => void>} */
  async acquire(folder, signal) {
    let s = this.locks.get(folder);
    if (!s) {
      this.locks.set(folder, (s = new Semaphore(1)));
      for (const t of this.trees) if (t.roots.some((r) => near(r, folder))) t.got.push(s.acquire()); // người giữ cả cây giữ luôn chỗ mới
    }
    const release = await s.acquire(signal);
    // ponytail: Map không dọn thư mục cũ; chỉ vài thư mục mỗi phiên.
    return release;
  }

  /**
   * Giữ `roots` và mọi thư mục nằm trong hay chứa chúng, tất cả cùng lúc: việc sửa cả cây (đưa bản riêng về). Còn một chỗ bận thì không giữ chỗ nào khác trong lúc chờ nó, để việc
   * khác khỏi xếp hàng sau một người chưa làm được gì. Tới lượt thì xem lại từ đầu, vì trong lúc chờ có thể đã có người ở một thư mục con mới.
   * ponytail: nhiều thư mục con thay nhau bận suốt thì chờ mãi; cần thì xếp chỗ trước cho người chờ lâu.
   * @param {string[]} roots @param {AbortSignal} signal @param {() => void} wait gọi khi phải chờ @returns {Promise<() => void>}
   */
  async acquireTree(roots, signal, wait) {
    for (let mine = () => {}, at = ''; ;) {
      const all = [...new Set([...roots, ...[...this.locks.keys()].filter((f) => roots.some((r) => near(r, f)))])].filter((f) => f !== at), busy = all.find((f) => this.locks.get(f)?.free === 0);
      if (busy === undefined) {
        const tree = { roots, got: all.map((f) => this.acquire(f)) }; // đều đang trống nên có ngay, không ai chen được
        this.trees.add(tree);
        return () => { this.trees.delete(tree); mine(); tree.got.forEach((p) => p.then((r) => r())); };
      }
      mine(); mine = () => {}; wait();
      mine = await this.acquire(at = busy, signal);
    }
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
