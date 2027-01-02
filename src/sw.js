// Service worker: chỉ để có một trang nói rõ "DeskPocket chưa chạy" thay cho trang lỗi của trình duyệt khi mở bàn lúc daemon tắt.
// Nó sống lâu hơn trang và hơn cả daemon, nên: chỉ xét đúng việc mở trang `/`, không lưu gì (không Cache, không IndexedDB), không đụng yêu cầu nào khác.
// Trang đó nằm ngay trong file này: đổi chữ là file đổi, trình duyệt tự nhận bản mới. Không nạp được theme của app nên màu lấy từ hệ thống, như src/pair.html.
// Luật: docs/ARCHITECTURE.md mục 7. Kiểm: scripts/pwa-test.mjs.

/** Cách bật DeskPocket trên máy này, theo hệ điều hành mà trình duyệt báo. */
const HOW = {
  win: ['Mở thư mục DeskPocket.', 'Bấm đúp file <b>DeskPocket.cmd</b>.'],
  mac: ['Mở thư mục để DeskPocket, thường là Applications.', 'Bấm đúp <b>DeskPocket</b>, hoặc <b>DeskPocket.command</b> nếu bạn dùng bản có cửa sổ dòng lệnh.'],
  other: ['Mở cửa sổ lệnh.', 'Chạy <b>~/.local/share/deskpocket/DeskPocket.sh</b>, hoặc <b>DeskPocket.command</b> trong thư mục DeskPocket nếu bạn dùng bản có cửa sổ dòng lệnh.'],
};
// cùng hình với assets/icon.svg (scripts/check.mjs so hai bên)
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>DeskPocket</title><defs><linearGradient id="dp-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BCC3FF"/><stop offset="1" stop-color="#7C84F0"/></linearGradient><linearGradient id="dp-denim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4573C9"/><stop offset="1" stop-color="#2D5099"/></linearGradient><clipPath id="dp-in"><rect width="100" height="84"/></clipPath></defs><rect x="4" y="4" width="92" height="92" rx="22" fill="url(#dp-bg)"/><g clip-path="url(#dp-in)"><g class="card"><rect x="20" y="26" width="28" height="36" rx="6" fill="#FFC9A8" transform="rotate(-16 34 44)"/></g><g class="card"><rect x="52" y="26" width="28" height="36" rx="6" fill="#A8E6C4" transform="rotate(14 66 44)"/></g><g class="card"><g transform="rotate(-4 50 38)"><rect x="33" y="17" width="34" height="42" rx="7" fill="#FFFBF4"/><rect x="38" y="22" width="24" height="4" rx="2" fill="#6E77EE"/><rect x="38" y="31" width="20" height="3" rx="1.5" fill="#D9D3CA"/><rect x="38" y="37" width="14" height="3" rx="1.5" fill="#D9D3CA"/></g></g></g><g class="pocket"><rect x="12" y="52" width="76" height="4" fill="#1B2F5E" opacity=".25"/><path d="M12 54H88V68Q88 88 68 88H32Q12 88 12 68Z" fill="url(#dp-denim)"/><path d="M12 54H88V58H12Z" fill="#5A86D6"/><path d="M17 62H83V68Q83 83 68 83H32Q17 83 17 68Z" fill="none" stroke="#F2C46B" stroke-width="1.6" stroke-dasharray="3.2 2.4" stroke-linecap="round"/><path d="M14 56.5H86" stroke="#F2C46B" stroke-width="1.2" stroke-dasharray="3.2 2.4" opacity=".8"/></g></svg>`;

/** host: tên máy trong địa chỉ trang · ua: trình duyệt tự khai */
function offline(host, ua) {
  const here = host === 'localhost' || host === '127.0.0.1', how = HOW[/Windows/.test(ua) ? 'win' : /Macintosh/.test(ua) ? 'mac' : 'other'];
  const say = here ? `<h1>DeskPocket chưa chạy</h1><p>Bàn của bạn vẫn được lưu trên máy. Để mở lại:</p><ol>${how.map(x => `<li>${x}</li>`).join('')}</ol>`
    : '<h1>Không nối được tới máy của bạn</h1><p>Xem máy đó có đang bật và DeskPocket có đang chạy không, rồi xem thiết bị này có vào được mạng của nó không.</p>';
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="3"><title>DeskPocket</title><style>
:root{color-scheme:light dark;font:15px/1.6 Inter,system-ui,sans-serif;background:Canvas;color:CanvasText}
body{min-height:100vh;box-sizing:border-box;margin:0 auto;padding:24px;max-width:25em;display:grid;align-content:center;justify-items:center;text-align:center}
svg{width:88px;height:88px;filter:grayscale(.55);opacity:.85}
h1{font-size:1.4em;line-height:1.3;margin:20px 0 8px}p{margin:0}
ol{text-align:left;margin:12px 0 0;padding-left:1.4em}
small{margin-top:24px;font-size:.87em;color:color-mix(in srgb,CanvasText 68%,Canvas)}
</style></head><body>${ICON}<main>${say}</main><small>Khi nối được, trang này tự vào bàn.</small></body></html>`;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || r.mode !== 'navigate' || r.destination !== 'document' || u.origin !== self.location.origin || u.pathname !== '/') return;
  // 502, 504: daemon không bao giờ trả hai mã này, đó là proxy của đường HTTPS (`tailscale serve`) nói rằng phía sau nó không có ai
  e.respondWith(fetch(r).then(a => { if (a.status === 502 || a.status === 504) throw a; return a; }).catch(() => new Response(offline(u.hostname, self.navigator.userAgent), { status: 503, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" } })));
});
