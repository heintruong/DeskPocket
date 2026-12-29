// @ts-check
// Các trang đang mở bàn: mỗi trang một kết nối `/events` và một mã `page` ngẫu nhiên. Tin về bàn tới mọi trang; tin có `to` chỉ tới trang đó.
// Không biết HTTP: daemon/server.js đưa vào hàm gửi của từng kết nối. Luật nhiều trang: docs/ARCHITECTURE.md mục 6.
import { randomUUID } from 'node:crypto';
import { MAX_PAGES } from '../src/wire.js';

/** @param {{empty: () => void}} o `empty`: gọi khi trang cuối cùng vừa rời */
export function createPages({ empty }) {
  /** @type {Map<string, (msg: any) => void>} */ const pages = new Map();
  return {
    /** Trang mới vào → `page` của nó, null khi đã đủ chỗ. Từ đây nó nhận mọi tin. @param {(msg: any) => void} send */
    join(send) {
      if (pages.size >= MAX_PAGES) return null;
      const page = randomUUID();
      pages.set(page, send);
      return page;
    },
    /** @param {string} page */
    leave(page) { if (pages.delete(page) && !pages.size) empty(); },
    /** @param {any} page */
    has: (page) => pages.has(page),
    full: () => pages.size >= MAX_PAGES,
    size: () => pages.size,
    /** Không có trang nào thì bỏ: trang vào sau nhận bản chụp. @param {any} msg */
    emit({ to, ...msg }) { for (const [page, send] of pages) if (!to || to === page) send(msg); },
  };
}
