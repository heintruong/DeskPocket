// Lời cho bản mới và cho việc tải Claude Code (tin `release`, `agent` của src/wire.js). Module thuần: trả chữ và tên việc, nơi vẽ tự gắn nút (viên gợi ý và viên báo ở src/app.js, Cài đặt → Ứng dụng ở src/panel.js).

/** Mã (GET_CODES của src/wire.js) → lời. Đủ mọi mã: scripts/release-test.mjs. */
export const WHY = {
  'get-net': 'Mạng bị ngắt hoặc quá chậm.',
  'get-none': 'Không thấy file cần tải trên máy chủ.',
  'get-sum': 'File tải về không đúng mã kiểm nên đã bị xóa.',
  'get-unpack': 'Không giải nén được file tải về.',
  'get-full': 'Ổ đĩa đã đầy.',
  'get-disk': 'Không ghi được vào thư mục cài của DeskPocket. Hãy tắt DeskPocket, mở lại rồi thử lần nữa.',
  'up-key': 'Bản này chưa có khóa để kiểm bản cập nhật. Hãy tải bản mới từ trang phát hành.',
  'up-sig': 'File tải về không có chữ ký đúng của DeskPocket nên đã bị xóa.',
  'up-version': 'Số bản trong file tải về không khớp nên đã bị xóa.',
  'up-none': 'Bản mới này không còn chờ ở đây nữa.',
  'start-none': 'Bản này chưa tự chạy khi đăng nhập được.',
  'start-long': 'Đường dẫn tới DeskPocket dài quá mức Windows cho phép ở mục tự chạy.',
  'start-fail': 'Máy không cho ghi mục tự chạy.',
  'remove-none': 'Bản này không tự gỡ được.',
};
/** Phần đã tải, trống khi chưa biết cả file bao lớn. @param {{got?: number, total?: number}} m */
const part = ({ got = 0, total = 0 }) => total ? ` ${Math.floor(got / total * 100)}%` : '';

/** Tin `release` → {text, no, yes}; `no`, `yes`: [việc, nhãn] hoặc null; việc: 'later' | 'get' | 'wait' | 'now'. Không có gì để nói thì null. */
export function offer(r) {
  const later = ['later', 'Để sau'], v = r?.version;
  switch (r?.state) {
    case 'new': return r.move ? { text: 'Có bản DeskPocket chạy nền, không cần giữ cửa sổ đen.', no: later, yes: ['get', 'Chuyển sang'] } : { text: `Có bản DeskPocket ${v}.`, no: later, yes: ['get', 'Cập nhật'] };
    case 'loading': return { text: `Đang tải DeskPocket ${v}…${part(r)}`, no: null, yes: null };
    case 'ready': return { text: `Đã tải xong DeskPocket ${v}. Còn việc đang chạy.`, no: ['now', 'Dừng việc và cập nhật'], yes: ['wait', 'Cập nhật khi xong việc'] };
    case 'waiting': return { text: `Xong việc đang chạy thì DeskPocket lên bản ${v}.`, no: ['now', 'Dừng việc và cập nhật'], yes: null };
    case 'failed': return { text: `Chưa cập nhật được. ${WHY[r.code] ?? ''}`.trim(), no: later, yes: ['get', 'Thử lại'] };
    case 'back': return { text: `DeskPocket ${v} không chạy được trên máy này nên đã quay về bản trước.`, no: later, yes: ['get', 'Thử lại'] };
    default: return null;
  }
}

/** Linux: máy chưa chạy được sandbox của Claude Code (`app.sandbox` trong tin `welcome`) → lời, hoặc null. */
export const BOX = { missing: 'Lệnh của Claude đang chạy không có lớp bảo vệ: máy thiếu bubblewrap hoặc socat.', blocked: 'Máy này đang chặn lớp bảo vệ của Claude nên nhiều lệnh sẽ hỏng.' };
export const BOX_GUIDE = 'https://github.com/heintruong/DeskPocket/blob/main/docs/CAI-DAT.md#thêm-cho-linux';
export const boxOffer = app => Object.hasOwn(BOX, app?.sandbox ?? '') ? { text: BOX[app.sandbox], no: ['box-hide', 'Ẩn'], yes: ['box-guide', 'Xem cách sửa'] } : null;

/** Máy chưa có Claude Code để chạy: vì sao, theo tin `agent` (không có tin thì là bản clone hay bản zip thiếu thư viện) → {text, tip, loading, retry}. */
export function missing(m) {
  if (m?.state === 'loading') return { text: `Đang tải Claude Code…${part(m)}`, tip: 'Chỉ lần đầu. Bàn dùng được ngay, hỏi Claude thì chờ tải xong.', loading: true, retry: false };
  if (m?.state === 'failed') return { text: `Chưa tải được Claude Code. ${WHY[m.code] ?? ''}`.trim(), tip: 'Kiểm tra lại mạng rồi thử lại.', loading: false, retry: true };
  return { text: 'DeskPocket thiếu bản Claude Code đi kèm.', tip: 'Tắt DeskPocket, xóa thư mục <code>daemon/node_modules</code>, chạy <code>node scripts/setup.mjs</code> rồi mở lại.', loading: false, retry: false };
}
