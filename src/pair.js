// Trang ghép thiết bị: đổi mã sau `#` của đường dẫn lấy khóa thiết bị (cookie `dpd`), rồi vào bàn. Luật ở daemon: docs/ARCHITECTURE.md mục 7 điểm 22.
// Không import gì: thiết bị chưa ghép chỉ tải được đúng file này.

/** Tên gợi ý của thiết bị. iPad tự nhận là Mac, nhưng Mac không có màn cảm ứng. */
export function guess(ua, touch = 0) {
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || /Macintosh/.test(ua) && touch > 1) return 'iPad';
  return [['Android', /Android/], ['Mac', /Macintosh/], ['Windows', /Windows/], ['Linux', /Linux/]].find(([, re]) => re.test(ua))?.[0] ?? '';
}

const NOT = 'Thiết bị này chưa được kết nối. Trên máy, mở Cài đặt → Kết nối rồi quét mã.';
const OLD = 'Mã này đã dùng hoặc đã quá 5 phút. Trên máy, mở Cài đặt → Kết nối, thêm thiết bị rồi quét mã mới.';

if (globalThis.document) {
  const say = document.getElementById('say'), again = document.getElementById('again'), code = location.hash.slice(1);
  const tell = (text, retry = false) => { say.textContent = text; again.hidden = !retry; };
  // Đã ghép rồi mà vẫn thấy trang này: mở đường dẫn từ một app khác thì trình duyệt không gửi cookie `SameSite=Strict`, còn yêu cầu từ chính trang này thì có.
  const back = async () => {
    if (Date.now() - (sessionStorage.dpBack ?? 0) < 10_000) return false; // vừa thử mà vẫn về đây: đừng lặp
    if (!(await fetch('/src/wire.js', { cache: 'no-store' }).catch(() => null))?.ok) return false; // thiết bị chưa ghép thì 401
    sessionStorage.dpBack = Date.now(); location.replace('/'); return true;
  };
  const go = async () => {
    if (!code) return (await back()) || tell(NOT);
    tell('Đang kết nối…');
    const r = await fetch('/pair', { method: 'POST', body: JSON.stringify({ code, name: guess(navigator.userAgent, navigator.maxTouchPoints) }) }).catch(() => null);
    if (!r) return tell('Không gọi được tới máy. Xem lại mạng rồi thử lại.', true);
    history.replaceState(null, '', '/'); // mã đã hết dùng: không để lại trong thanh địa chỉ và lịch sử
    if (r.ok) location.reload(); else (await back()) || tell(OLD); // mã cũ trên máy đã ghép: cứ vào bàn
  };
  again.onclick = go;
  addEventListener('hashchange', () => location.reload()); // quét mã mới khi trang này còn mở: chỉ phần sau `#` đổi nên trình duyệt không tải lại
  go();
}
