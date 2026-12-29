// @ts-check
// Các trang đang mở bàn: mỗi trang một kết nối `/events` và một mã `page` ngẫu nhiên. Tin về bàn tới mọi trang; tin có `to` chỉ tới trang đó.
// Không biết HTTP: daemon/server.js đưa vào hàm gửi của từng kết nối. Luật nhiều trang: docs/ARCHITECTURE.md mục 6.
import { randomUUID } from 'node:crypto';
import { MAX_PAGES, MAX_TABS } from '../src/wire.js';

/** @param {{empty: () => void}} o `empty`: gọi khi trang cuối cùng vừa rời */
export function createPages({ empty }) {
  /** `who`: cửa và thiết bị mà trang vào bằng, là một chuỗi do daemon/server.js đặt. @type {Map<string, {send: (msg: any) => void, who: string}>} */ const pages = new Map();
  let shut = false;
  /** Vì sao `who` không mở thêm được trang: trần đang chạm, 0 là còn chỗ. @param {string} who */
  const full = (who) => pages.size >= MAX_PAGES ? MAX_PAGES : [...pages.values()].filter((p) => p.who === who).length >= MAX_TABS ? MAX_TABS : 0;
  return {
    /** Trang mới vào → `page` của nó, null khi đã đủ chỗ hoặc daemon đang tắt. Từ đây nó nhận mọi tin. @param {(msg: any) => void} send @param {string} who */
    join(send, who) {
      if (shut || full(who)) return null;
      const page = randomUUID();
      pages.set(page, { send, who });
      return page;
    },
    /** @param {string} page */
    leave(page) { if (pages.delete(page) && !pages.size) empty(); },
    /** Trang này đang nối, và chính `who` đã mở nó: mã trang lấy được ở thiết bị khác thì không dùng được. @param {any} page @param {string} who */
    has: (page, who) => !shut && pages.has(page) && pages.get(page)?.who === who,
    full,
    /** Daemon đang tắt: từ đây không trang nào vào thêm hay giao thêm việc; trang đang mở vẫn nhận tin tới lúc kết nối đóng. */
    shut() { shut = true; },
    size: () => pages.size,
    /** Không có trang nào thì bỏ: trang vào sau nhận bản chụp. @param {any} msg */
    emit({ to, ...msg }) { for (const [page, { send }] of pages) if (!to || to === page) send(msg); },
  };
}
