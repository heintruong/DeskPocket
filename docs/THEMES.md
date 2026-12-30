# Viết theme cho DeskPocket

Theme quyết định **bộ màu và hình khối**, **hiệu ứng card**, **âm thanh** và **bộ nhân vật mặc định** của bàn làm việc. Một theme là **một file JavaScript** trong `src/themes/`. Bạn không phải sửa CSS hay code giao diện.

```
src/themes/clean.js   ← theme mặc định, dùng làm mẫu
src/look.js           ← nơi đăng ký theme và lưu cài đặt người dùng
src/life.js           ← hợp đồng vòng đời card: khoảnh khắc và trạng thái (mục 4)
src/fx.js             ← các phong cách hiệu ứng card (mục 4)
src/sfx.js            ← các gói âm thanh
```

## 1. Tạo theme trong 4 bước

1. Chép `src/themes/clean.js` thành `src/themes/<ten-theme>.js`.
2. Đổi `id` (chữ thường, không dấu, không trùng) và `name` (tên hiện trong bảng Cài đặt).
3. Sửa `tokens` và `defaults` (xem mục 2 và 3).
4. Thêm một dòng import trong `src/app.js`, ngay dưới theme mặc định:
   ```js
   import './themes/clean.js';
   import './themes/ten-theme.js';
   ```
5. Chạy kiểm tra:
   ```bash
   node scripts/check.mjs
   ```
   Theme mới sẽ xuất hiện trong **Cài đặt (⚙) → Giao diện → Theme**.

Cấu trúc một theme:

```js
import { defineTheme } from '../look.js';

defineTheme({
  id: 'midnight',
  name: 'Midnight',
  defaults: { fx: 'pixel', sound: 'chip', pack: 'pocket' },
  tokens: {
    base:  { radius: '6px', font: '…', mono: '…', 'grid-size': '16px' }, // dùng chung cho mọi chế độ
    dark:  { bg: '#0B0D17', card: '#161A2B', /* … */ },                 // chỉ có dark cũng được
  },
});
```

## 2. Token: hợp đồng màu sắc và hình khối

Mỗi token trở thành một biến CSS `--<tên>`. Giao diện **chỉ** đọc màu qua các biến này, nên mọi chỗ trên bàn làm việc đổi theo theme. `node scripts/check.mjs` báo lỗi nếu `<style>` của `index.html` có màu cứng hoặc viết riêng cho `data-mode`, `data-theme`. Ngoại lệ duy nhất: `html,body{background:var(--bg,#F7F3EC)}`, màu nền dùng tạm để không nháy trắng trước khi `app.js` nạp theme. Giới hạn đã biết: chế độ tối vẫn thấy nền kem trong lúc đó. Máy kiểm bắt các dạng màu cứng thường gặp, không bảo đảm hết: tên màu ngoài danh sách của nó vẫn lọt.

CSS của tiện ích trên bàn nằm trong module của nó (`src/widgets/<id>.js`), không nằm ở `index.html`, và cũng chỉ dùng token ([ARCHITECTURE.md](ARCHITECTURE.md), "Tiện ích trên bàn").

- Token đặt trong `base` áp dụng cho mọi chế độ.
- Token đặt trong `light` hoặc `dark` chỉ áp dụng cho chế độ đó, và ghi đè `base` nếu trùng tên.
- Mọi token dưới đây là **bắt buộc**. `node scripts/check.mjs` báo lỗi nếu chế độ nào thiếu token nào.

### Hình khối và chữ

| Token | Dùng cho | Ví dụ (Clean) |
|---|---|---|
| `radius` | Độ bo góc của card, bảng Cài đặt | `16px` |
| `font` | Chữ giao diện | `Inter, system-ui, …` |
| `mono` | Code, log, mã ticket | `"JetBrains Mono", …` |
| `grid-size` | Kích thước ô lưới nền ở zoom 100% | `24px` |

### Nền và bề mặt

| Token | Dùng cho |
|---|---|
| `bg` | Nền bàn làm việc |
| `grid` | Màu đường lưới (nên rất nhạt, khoảng 3–10% độ đậm) |
| `glow` | Quầng sáng ở giữa nền (`transparent` để tắt) |
| `card` | Nền card, bảng, nút |
| `code` | Nền ô log, ô gõ, ô code bên trong card |
| `note`, `note-text` | Nền và chữ của card ghi chú |
| `disc` | Màu đĩa nhạc của radio (rãnh đĩa tự pha từ `disc` và `muted`, nhãn giữa đĩa dùng `peach`) |
| `qr-ink`, `qr-paper` | Mực và giấy của mã QR ở Cài đặt → Kết nối. Đặt trong `base`: mực phải tối, giấy phải sáng ở cả hai chế độ, vì nhiều máy quét không đọc được mã âm bản |
| `shadow`, `shadow-hi` | Bóng của card khi bình thường và khi nổi lên (hover, kéo, panel) |

### Chữ và đường kẻ

| Token | Dùng cho |
|---|---|
| `text` | Chữ chính |
| `muted` | Chữ phụ, nhãn, placeholder |
| `line` | Viền nút, viền ô nhập |
| `hair` | Đường kẻ rất mảnh bên trong card, viền mảnh |
| `edge` | Đường nối giữa các card khi không hoạt động |

### Màu nhấn và màu trạng thái

| Token | Dùng cho |
|---|---|
| `accent` | Nút chính, đường nối đang chạy hoặc đang chờ bạn, chấm sáng trên đường nối, ô nhập đang focus |
| `accent-soft` | Nền nhạt đi kèm accent (bong bóng tin nhắn, chip đang chọn) |
| `on-accent` | Chữ đặt trên nền `accent` |
| `peach` · `peri` · `mint` · `butter` · `rose` | Màu trạng thái: Todo và Đã dừng · Đang làm · Xong · Chờ bạn · Lỗi. Trạng thái nào dùng màu nào khai báo trong `src/life.js` (mục 4). Dùng cho dải màu đầu card, chip, confetti |
| `peach-t` · `peri-t` · `mint-t` · `butter-t` · `rose-t` | Màu **chữ** đặt trên nền nhạt của màu trạng thái tương ứng. Cần đủ tương phản (khuyến nghị ≥ 4.5:1) |
| `wait-line` | Viền của vùng quyết định trên card (xin quyền, câu hỏi, kế hoạch) |

**Quy tắc khi chọn màu:**
- Card phải tách được khỏi nền nhờ `card` khác `bg`, hoặc nhờ `shadow`.
- Màu trạng thái phải phân biệt được với nhau, kể cả khi đặt cạnh nhau ở dạng dải màu mỏng 3px.
- Khi có cả `light` và `dark`, giữ **cùng ý nghĩa màu** cho hai chế độ: `mint` luôn là "xong".

**Chế độ sáng/tối.** Theme có thể có `light`, `dark`, hoặc chỉ một trong hai. Nếu theme chỉ có một chế độ, nút đổi chế độ sẽ giữ nguyên chế độ duy nhất đó.

## 3. Mặc định: phong cách hiệu ứng, âm thanh, bộ nhân vật

`defaults` chọn sẵn cho theme. Người dùng có thể ghi đè từng mục trong bảng Cài đặt. Giá trị `Theo theme` trong bảng nghĩa là dùng đúng `defaults` của theme.

| Khoá | Giá trị có sẵn |
|---|---|
| `fx` (phong cách hiệu ứng) | `pop` (Lò xo) · `fade` (Mờ dịu) · `pixel` (Pixel). Xem mục 4 |
| `sound` | `off` · `soft` (nhẹ nhàng) · `chip` (8-bit) |
| `pack` (bộ nhân vật) | `pocket`. Xem [CHARACTERS.md](CHARACTERS.md) |

## 4. Vòng đời card và phong cách hiệu ứng

Hiệu ứng **không chọn lẻ từng cái**. Người dùng chọn một **phong cách**, và phong cách đó lo dáng vẻ của card **suốt vòng đời**. Nhờ vậy card không bao giờ "xuất hiện kiểu pixel nhưng chết kiểu lò xo", hay "chọn Co lại mà vẫn thấy vết nứt".

Hợp đồng vòng đời nằm ở **một file duy nhất**: `src/life.js`. Giao diện không bao giờ gọi thẳng phong cách. Mọi lời gọi đi qua `life`, nơi lo luôn âm thanh, chế độ giảm chuyển động và lưới an toàn.

Vòng đời có hai loại điểm:

| Loại | Là gì | Phong cách |
|---|---|---|
| **Khoảnh khắc** (`MOMENTS`) | Xảy ra một lần: xuất hiện, ăn mừng, gồng, biến mất | **Bắt buộc** có đủ |
| **Trạng thái** (`STATES`) | Kéo dài: todo, đang làm, chờ duyệt, xong… | **Tùy chọn**. Không khai báo thì card chỉ đổi màu dải |

```
appear ──► [todo ⇄ working ⇄ wait ⇄ done …]  ──► celebrate (mỗi lần xong một việc)
                      │
                      └─► người dùng bấm ✕ → giữ nút ──► charge(p: 0→1) ──► disappear
                                                 │
                                                 └─ buông sớm: p tụt về 0 → end(false), card về như cũ
```

### Khoảnh khắc

| Khoảnh khắc | Khi nào | Hàm phải viết | Âm thanh | Hợp đồng |
|---|---|---|---|---|
| **appear** | Card vừa được tạo, đã nằm đúng chỗ trong DOM | `appear(el) → Promise` | `appear` | Kết thúc với card hiển thị bình thường, không để lại `opacity`/`transform`/`visibility` inline |
| **celebrate** | Một việc trên card vừa xong (`desk.celebrate`) | `celebrate(el)` | `done` | Bắn rồi quên. Không đổi layout card |
| **charge** | Người dùng đang giữ nút "Giữ để cất" hoặc "Giữ để bỏ": `p` tăng 0→1, tụt dần nếu buông | `charge(el) → { set(p), end(final) }` | `crack` ở mỗi 1/4 khi `p` tăng | `set(p)` được gọi mỗi khung hình. `end(true)`: card sắp bị hủy, giữ nguyên dáng vẻ hiện tại. `end(false)`: bị hủy thao tác, phải trả card về y nguyên |
| **disappear** | Card bị xoá (người dùng giữ đủ, hoặc backend đóng). Cả nhánh: lần lượt từ cha tới con theo dây cháy | `disappear(el) → Promise` | `disappear` (một lần mỗi tầng của nhánh) | Làm card biến mất; giao diện tự xoá phần tử khi promise xong. Nên dưới 400ms; hiệu ứng dài thì vẽ trên lớp riêng |

Âm thanh do `life` phát, phong cách **không** tự phát.

### Điểm tùy chọn: `fuse` (dây cháy)

Khi một nhánh bị đóng, card cha chạy `disappear`, rồi một tia lửa chạy dọc từng đường nối tới card con; chạm tới đâu card đó `disappear` tới đó (xem [UI-SPEC.md](UI-SPEC.md) mục 3, luật 4).

| Điểm | Hàm (tùy chọn) | Âm thanh | Hợp đồng |
|---|---|---|---|
| **fuse** | `fuse(g, ms) → Promise` | `fuse` (một lần mỗi tầng) | `g` là `<g>` SVG của một đường nối (có `path.edge` và hai `.port`). Chạy trong khoảng `ms` mili giây rồi resolve; giao diện xoá `g` sau đó. Quá `ms + 500` thì giao diện bỏ qua và đi tiếp |

Phong cách không khai báo `fuse` thì dùng cách vẽ mặc định trong `src/life.js`: tia lửa (`.spark`, màu `--butter`, quầng `--peach`) ăn dần đường nối từ cha tới con. Giảm chuyển động: không có tia lửa. `check.mjs` báo lỗi nếu `fuse` có mà không phải hàm.

### Trạng thái

Danh sách trạng thái là **chung cho cả app** (backend đặt bằng `desk.update(card, { status })`). Theme và phong cách chỉ quyết định trạng thái **trông và chuyển động** ra sao.

| Trạng thái | Nhãn | Màu (token) | Đang bận (khóa ô gõ) | Đường nối (`flow`) | Nhóm trên dải "Việc của bạn" |
|---|---|---|---|---|---|
| `todo` | Todo | `peach` | | | |
| `working` | Đang làm | `peri` | "Claude đang làm…" | sáng, chấm chạy (`true`) | `run` (Đang chạy) |
| `wait` | Chờ bạn | `butter` | "Đang chờ bạn…" | sáng, chấm đứng yên (`'still'`) | `you` (Cần bạn) |
| `done` | Xong | `mint` | | | `done` (Mới xong) |
| `stopped` | Đã dừng | `peach` | | | `done` (Mới xong) |
| `error` | Lỗi | `rose` | | | `you` (Cần bạn) |

Giao diện tự làm cho mọi trạng thái, kể cả trạng thái mới:
- Dải màu đầu card và chip trạng thái lấy từ token `color` (nền chip pha từ `--<color>`, chữ dùng `--<color>-t`).
- Ô gõ bị thay bằng chữ `busy` nếu trạng thái có `busy`.
- Đường nối vào card theo `flow` của trạng thái: `true` là sáng, có chấm chạy; `'still'` là sáng y như vậy nhưng chấm đã tới nơi, nằm yên ở cổng của card; `false` là đường thường. Chấm chỉ chạy khi có việc đang làm thật: một chấm chạy là cả trang phải vẽ 60 lần mỗi giây, nên trạng thái chờ người dùng thì dùng `'still'`. Card đang ẩn (khung gập, bàn của tab khác, bản điện thoại) thì không có chấm, để trang được nghỉ.
- Card được đếm vào nhóm `group` trên dải "Việc của bạn" (`you` · `run` · `done`; bỏ trống thì không đếm). Chấm màu của nhóm lấy `color` của trạng thái **đầu tiên** khai báo nhóm đó. Nhóm `done` chỉ đếm card **mới xong** (xem [UI-SPEC.md](UI-SPEC.md) mục 4).

**Thêm trạng thái mới** (một dòng trong `src/life.js`):

```js
defineState('review', { label: 'Chờ review', color: 'rose', busy: null, flow: false, group: 'you' });
```

- `color` phải là token đã bắt buộc, có cả bản `-t` (xem mục 2). Cần màu mới thì thêm token theo mục 2 trước.
- Không phải sửa `app.js` hay CSS. Nút **Xem thử hiệu ứng** tự chạy qua trạng thái mới.
- `node scripts/check.mjs` báo lỗi nếu thiếu nhãn, màu không phải token bắt buộc, `flow` không phải `true`, `'still'`, `false`, hoặc `group` không phải `you`, `run`, `done`.

### Phong cách: chuyển động cho trạng thái

Phong cách có thể khai báo `states`: mỗi khóa là tên một trạng thái đã đăng ký, giá trị là hàm **bắt đầu chuyển động và trả về hàm dừng**. Hàm dừng phải trả card về y nguyên.

```js
states: {
  working: el => { el.classList.add('breathe'); return () => el.classList.remove('breathe'); },
},
```

- Giao diện gọi hàm khi card vào trạng thái, và gọi hàm dừng khi card rời trạng thái hoặc khi người dùng đổi phong cách.
- Ba phong cách có sẵn đều dùng nhịp thở `.breathe` cho `working`: viền sáng theo màu trạng thái (`--st`), nên trạng thái mới dùng lại được ngay.
- Muốn chuyển động bằng CSS thì thêm class trong `index.html`, chỉ dùng biến token. Tránh thuộc tính `animation` trong `appear` (dùng `el.animate(...)`), để hai bên không giành nhau.

### Lưới an toàn và quy định chung

- **Không đổi `left`/`top`** của card (camera và đường nối dựa vào đó). Để rung hoặc co, dùng `translate`, `scale`, `rotate` hoặc `filter`.
- `appear` ném lỗi hoặc chạy quá **1,5 giây**: giao diện xoá các thuộc tính `opacity/transform/translate/scale/rotate/filter/visibility` inline để card vẫn hiện.
- `disappear` ném lỗi hoặc chạy quá **1,2 giây**: giao diện vẫn xoá card.
- `celebrate`, `charge`, hàm trạng thái ném lỗi: bị bỏ qua, ghi cảnh báo trong console, thao tác của người dùng không bị hỏng.
- **Chồng lấn:** `disappear` có thể đến khi `appear` chưa xong (backend đóng card ngay sau khi tạo). Phong cách phải chịu được; giao diện không chờ `appear`.
- **Giảm chuyển động:** khi hệ điều hành bật `prefers-reduced-motion`, giao diện dùng phong cách `fade` bất kể cài đặt và không chạy chuyển động trạng thái (chỉ đổi màu).
- Backend gửi trạng thái chưa đăng ký: card hiển thị như `todo`, console cảnh báo một lần.

### Ba phong cách có sẵn

| | `pop` Lò xo | `fade` Mờ dịu | `pixel` Pixel |
|---|---|---|---|
| **appear** | Bật lên kiểu lò xo | Hiện dần, trượt nhẹ lên | Pixel 4px bay về theo từng bước, chớp trắng, sao lấp lánh |
| **celebrate** | Pháo giấy tròn trịa, xoay mượt | Một vòng sáng màu `--mint` lan ra | Pixel vuông bắn lên theo từng bước, sao lấp lánh |
| **charge** | Card co lại (tới 93%) và lắc lư | Card mờ dần, chuyển xám, nhoè nhẹ | Vết nứt pixel lan từ góc, card rung mạnh dần |
| **disappear** | Co lại, xoay, mờ | Mờ hẳn kèm nhoè | Chớp trắng, rung màn hình, vỡ thành 12 mảng xoay theo bước 15°, mảng vụn thành pixel rơi và nảy |
| **states** | `working`: nhịp thở | `working`: nhịp thở | `working`: nhịp thở |

Nút **Xem thử hiệu ứng** trong Cài đặt chạy đủ vòng đời theo thứ tự: xuất hiện → lần lượt mọi trạng thái đã đăng ký → ăn mừng → gồng → biến mất.

### Viết phong cách mới

Đăng ký trong `src/fx.js` (hoặc một file được import trước `src/app.js`). Phải có **đủ 4 khoảnh khắc**; `states` là tùy chọn:

```js
import { defineStyle } from './fx.js';

defineStyle('drop', 'Rơi', {
  appear: el => el.animate([{ translate: '0 -40px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 300, easing: 'ease-out' }).finished,
  celebrate: el => el.animate([{ translate: '0 0' }, { translate: '0 -8px' }, { translate: '0 0' }], { duration: 300 }),
  charge: el => ({
    set: p => { el.style.translate = `0 ${p * 6}px`; },          // card lún xuống
    end: final => { if (!final) el.style.translate = ''; },
  }),
  disappear: el => el.animate([{ translate: '0 0', opacity: 1 }, { translate: '0 60px', opacity: 0 }], { duration: 250, fill: 'forwards' }).finished,
  states: {
    wait: el => { const a = el.animate([{ rotate: '-.6deg' }, { rotate: '.6deg' }], { duration: 300, iterations: Infinity, direction: 'alternate' }); return () => a.cancel(); },
  },
});
```

Thông tin đọc được từ card `el`:
- `el.getBoundingClientRect()`: vị trí trên màn hình, đã tính zoom.
- `getComputedStyle(el).backgroundColor` và `.color`: màu nền và màu chữ.
- `getComputedStyle(el).getPropertyValue('--st')`: màu trạng thái hiện tại của card.

Phong cách `pixel` là ví dụ vẽ hạt trên một lớp canvas chung, dùng chung các hàm `flash`, `sparkles`.

`node scripts/check.mjs` báo lỗi nếu: phong cách thiếu khoảnh khắc nào, `states` có khóa không phải trạng thái đã đăng ký hoặc không phải hàm, hoặc `defaults.fx` của theme trỏ tới phong cách chưa đăng ký.

## 5. Viết gói âm thanh mới

Thêm một mục vào `packs` trong `src/sfx.js`. Mỗi sự kiện là một hàm nhận `vol` (từ 0 đến 1) và có thể bỏ trống:

```js
bubble: { label: 'Bong bóng',
  appear:    v => tone(v, { f: 500, f2: 900, d: .08, g: .1 }),
  disappear: v => tone(v, { f: 900, f2: 300, d: .1,  g: .1 }),
  send: …, wait: …, done: … },
```

| Sự kiện | Khi nào phát |
|---|---|
| `appear` | Khoảnh khắc `appear`: card mới xuất hiện |
| `disappear` | Khoảnh khắc `disappear`: đóng card (một lần cho cả nhánh) |
| `send` | Người dùng gửi prompt vào card |
| `wait` | Claude cần người dùng quyết định (xin quyền, câu hỏi, kế hoạch) |
| `done` | Khoảnh khắc `celebrate`: một việc hoàn thành |
| `crack` | Khoảnh khắc `charge`: mỗi 1/4 khi người dùng giữ nút "Giữ để cất" hoặc "Giữ để bỏ" |
| `fuse` | Dây cháy khi đóng nhánh: một lần mỗi tầng (tiếng xèo ngắn) |

`tone()` (sóng sine, square…) và `noise()` (tiếng nổ, tiếng vỡ) là hai hàm dựng sẵn trong `sfx.js`. Bạn cũng có thể phát file âm thanh nếu muốn, chỉ cần giữ âm lượng theo tham số `vol`.

## 6. Những gì theme **chưa** điều khiển được

Các mục sau sẽ là điểm mở rộng tiếp theo, chưa có trong cấu trúc hiện tại:
- Nền động (sao lấp lánh, mưa…).
- Kiểu đường nối khác (cong, nét pixel…).
- Bộ icon riêng.

Khi cần, mỗi mục sẽ được thêm thành một khoá mới trong định nghĩa theme, và tài liệu này sẽ được cập nhật.
