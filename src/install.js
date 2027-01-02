// Cài DeskPocket thành ứng dụng của máy (PWA): service worker và lời mời cài của trình duyệt. Chỉ giao diện, không biết gì về daemon. Hiện ở Cài đặt → Ứng dụng (src/panel.js).
const nav = globalThis.navigator, ua = nav?.userAgent ?? '';
let offer = null, changed = () => {}; // offer: sự kiện mà trình duyệt đưa khi cài được; dùng một lần

/** Trang này đang chạy trong cửa sổ riêng của ứng dụng. */
const inApp = () => !!globalThis.matchMedia?.('(display-mode: standalone)').matches || nav?.standalone === true;

/** Cài bằng cách nào → {way: 'app' đang là ứng dụng | 'ask' bấm nút là cài | 'hand' làm tay, text}. */
export function wayOf({ app, offer, ua, touch = 0 }) {
  if (app) return { way: 'app', text: 'Bạn đang mở DeskPocket như một ứng dụng.' };
  if (offer) return { way: 'ask', text: 'DeskPocket có cửa sổ và biểu tượng riêng, không lẫn với các tab khác.' };
  const text = /iPhone|iPad/.test(ua) || /Macintosh/.test(ua) && touch > 1 ? 'Bấm nút Chia sẻ của trình duyệt, rồi chọn Thêm vào Màn hình chính.'
    : /Firefox\//.test(ua) ? 'Firefox chưa cài được theo cách này. Mở DeskPocket bằng Edge hoặc Chrome để cài.'
    : /Chrome\//.test(ua) ? 'Bấm biểu tượng cài ứng dụng ở cuối thanh địa chỉ. Không thấy thì có thể DeskPocket đã được cài rồi.'
    : /Macintosh/.test(ua) ? 'Trong Safari, mở menu Tệp rồi chọn Thêm vào Dock.' : 'Mở DeskPocket bằng Edge hoặc Chrome để cài.';
  return { way: 'hand', text };
}
export const way = () => wayOf({ app: inApp(), offer, ua, touch: nav?.maxTouchPoints });
/** Hỏi cài, bằng hộp của trình duyệt → đã đồng ý chưa. */
export async function install() {
  const e = offer; offer = null; if (!e) return false;
  await e.prompt(); const yes = (await e.userChoice).outcome === 'accepted';
  changed(); return yes;
}
/** f(): cách cài vừa đổi. */
export const onWay = f => { changed = f; };

globalThis.addEventListener?.('beforeinstallprompt', e => { e.preventDefault(); offer = e; changed(); });
globalThis.addEventListener?.('appinstalled', () => { offer = null; changed(); });
/** Chỉ có ở https và localhost; không đăng ký được thì bàn vẫn chạy như thường, chỉ thiếu trang "chưa chạy". */
export const serve = () => { nav?.serviceWorker?.register('/src/sw.js', { scope: '/' }).catch(e => console.warn('[pwa]', e.message)); };
