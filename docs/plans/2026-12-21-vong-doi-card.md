# Plan: khung vòng đời card (MVP)

Ngày: 2026-12-21 · Nhánh: `feat/vong-doi-card` · Trạng thái: **đã duyệt, đã làm** (2026-12-21)

## Vì sao

Chuẩn vòng đời hiện có 4 khoảnh khắc (`appear`, `celebrate`, `charge`, `disappear`), nhưng:

- **Trạng thái card** (todo, working, wait, done) nằm rải ở 5 chỗ: màu trong CSS (`index.html` dòng 70–75), nhãn chip (`STATUS` trong `app.js`), chữ "đang bận" (`foot()`), đường nối sáng (`drawEdges()`), nhịp thở viết cứng trong CSS. Thêm một trạng thái phải sửa cả 5 chỗ, và phong cách không đổi được dáng vẻ của trạng thái.
- **Mỗi khoảnh khắc được gọi ở nhiều chỗ** (`addCard`, `closeCard`, `desk.celebrate`, `askClose`, nút Xem thử). Hiệu ứng và âm thanh ghép tay ở từng chỗ, nút Xem thử chép lại logic.
- **Không có lưới an toàn:** phong cách ném lỗi hoặc `disappear` không bao giờ xong thì card treo trên bàn. `check.mjs` không kiểm phong cách có đủ hàm.
- Chưa tôn trọng `prefers-reduced-motion`.

Thời điểm: token `--rose` đã được ghi là màu "Lỗi/Từ chối" nhưng chưa trạng thái nào dùng. Khi PRD thêm card lỗi, plan… thì trạng thái mới sẽ tới; làm khung trước khi có theme thứ hai thì rẻ hơn.

## Mục tiêu

1. **Danh sách trạng thái chung cho cả app**, khai báo ở một chỗ. Thêm trạng thái = một dòng `defineState(...)` + token màu, **không** sửa `app.js` hay CSS.
2. **Theme/phong cách quyết định trạng thái trông và chuyển động ra sao.** Không khai báo thì có mặc định an toàn (chỉ đổi màu dải).
3. **Mọi khoảnh khắc đi qua một chỗ gọi duy nhất** (hiệu ứng + âm thanh + lưới an toàn). Nút Xem thử dùng chính chỗ đó và tự chạy qua mọi trạng thái đã đăng ký.
4. `check.mjs` bắt được: phong cách thiếu khoảnh khắc, phong cách khai báo trạng thái không tồn tại, trạng thái trỏ tới token màu không bắt buộc.

**Đo thành công:** thử thêm một trạng thái giả trong lúc kiểm tra (ví dụ `review`, màu `rose`) chỉ bằng một dòng, card hiện đúng màu và nhãn, Xem thử chạy qua nó; xong thì bỏ dòng đó đi.

## Không làm (anti-goal)

- Không thêm trạng thái thật mới (`error`…): thuộc PRD (UI-SPEC mục 7).
- Không đụng nhân vật, đường nối, nền động, âm thanh theo trạng thái.
- Không biến thành engine animation chung; không thêm thư viện.
- Nhãn riêng theo loại card ("Đang sửa", "Ready", "Đang chạy") vẫn để trong phần vẽ card: đó là chuyện của loại card.

## Thiết kế

### `src/life.js` (mới): hợp đồng vòng đời + chỗ gọi duy nhất

```js
// Khoảnh khắc: xảy ra một lần. Mọi phong cách BẮT BUỘC có đủ.
export const MOMENTS = {
  appear:    { sound: 'appear' },
  celebrate: { sound: 'done' },
  charge:    { sound: 'crack' },   // phát ở mỗi 1/4 khi p tăng
  disappear: { sound: 'disappear' },
};

// Trạng thái: kéo dài. Danh sách chung cho cả app.
export const STATES = {};
export function defineState(id, { label, color, busy, flow }) { … }
//   label: nhãn chip · color: tên token màu (không có --) · busy: chữ thay ô gõ khi đang bận
//   flow: đường nối vào card sáng và có chấm chạy
defineState('todo',    { label: 'Todo',      color: 'peach' });
defineState('working', { label: 'Đang làm',  color: 'peri',   busy: 'Claude đang làm…', flow: true });
defineState('wait',    { label: 'Chờ duyệt', color: 'butter', busy: 'Đang chờ bạn duyệt quyền…', flow: true });
defineState('done',    { label: 'Xong',      color: 'mint' });

// Chỗ gọi duy nhất
export const life = {
  appear(el, { silent }) → Promise,   // + âm thanh appear
  celebrate(el),                      // + âm thanh done
  charge(el) → { set(p), end(final) },// + âm thanh crack mỗi 1/4
  disappear(el) → Promise,            // + âm thanh disappear; LUÔN resolve
  state(el, status),                  // dừng chuyển động trạng thái cũ, bật cái mới, đặt màu
};
```

`life.*` lấy phong cách đang chọn qua `fx()` trong `look.js` như hôm nay.

**Lưới an toàn** (trong `life`, không trong từng phong cách):
- `appear`: lỗi hoặc quá 1,5s → xoá `opacity/transform/translate/scale/rotate/filter/visibility` inline, card hiện bình thường.
- `disappear`: lỗi hoặc quá 1,2s → vẫn resolve để giao diện xoá phần tử.
- `celebrate`, `charge`, `states`: lỗi thì bỏ qua (ghi `console.warn`), không làm hỏng thao tác của người dùng.

**Giảm chuyển động:** khi `prefers-reduced-motion: reduce`, `life` dùng phong cách `fade` bất kể cài đặt, và không bật chuyển động trạng thái (chỉ đổi màu). *(Quyết định của agent, xem cuối file.)*

**Chồng lấn:** `disappear` có thể đến khi `appear` chưa xong. Ghi thành quy định trong tài liệu: phong cách phải chịu được; `life` không chờ `appear`. Không viết thêm code.

### Phong cách: thêm `states` (tùy chọn)

```js
defineStyle('pop', 'Lò xo', {
  appear, celebrate, charge, disappear,          // bắt buộc như cũ
  states: {
    working: el => { el.classList.add('breathe'); return () => el.classList.remove('breathe'); },
  },
});
```

- Hàm trạng thái nhận `el`, bắt đầu chuyển động, **trả về hàm dừng**. Hàm dừng phải trả card về y nguyên.
- Trạng thái không có trong `states` → chỉ đổi màu dải.
- Cả 3 phong cách hiện có khai báo `working` = nhịp thở hiện tại (giữ đúng giao diện hôm nay). Phong cách `pixel` có thể đổi sang nhịp theo bước sau này, không trong MVP.
- Đổi phong cách trong Cài đặt → `life.state` chạy lại cho mọi card đang có.
- `render` chạy rất thường (mỗi dòng log), nên `life.state` nhớ trạng thái và phong cách đang áp trên `el`, **không làm gì** nếu cả hai không đổi.

### Thay đổi CSS (`index.html`)

- Bỏ 4 dòng `.card[data-status=…]` và dòng vá `.card.pop[data-status=working]`.
- `.card{--st:var(--state, var(--line))}`; `life.state` đặt `--state: var(--<color>)` inline. `.card.locked{--st:var(--line)}` giữ nguyên nên khóa vẫn thắng.
- Nhịp thở thành class `.card.breathe{animation:alive …}` (giữ keyframes `alive`). Để không đụng animation của `pop`, hiệu ứng xuất hiện của `pop` chuyển sang `el.animate(...)` (WAAPI) với đúng keyframes và easing cũ; bỏ class `.card.pop` và keyframes `pop`.
- `data-status` vẫn được đặt trên card (cho CSS khác và debug), chỉ không còn dùng để tô màu.

### `app.js`

- `addCard` → `life.appear(c.el, { silent: c.silent })`.
- `closeCard` → `life.disappear(x.el).then(() => x.el.remove())`; bỏ `sound('disappear')` riêng.
- `desk.celebrate` → `life.celebrate(c.el)`.
- `askClose` → `life.charge(c.el)`; bỏ đếm `ticks` và `sound('crack')` (đã vào `life`).
- `render` → `life.state(c.el, c.status)`; `STATUS` bỏ, chip dùng `STATES[c.status].label`; `foot()` dùng `STATES[c.status].busy`; `drawEdges()` dùng `STATES[c.status].flow`.
  - `flow` của `wait` áp cho mọi loại card thay vì chỉ `task`. Thực tế chỉ card `task` có trạng thái `wait` (perm có nét đứt riêng), nên giao diện không đổi.
- Trạng thái không đăng ký (backend gửi sai) → coi như `todo` và `console.warn` một lần.
- Nút Xem thử: xuất hiện → lần lượt mọi trạng thái trong `STATES` (mỗi cái ~1s) → ăn mừng → gồng → biến mất, tất cả qua `life`.

### `scripts/check.mjs`

- Mỗi phong cách: có đủ hàm cho mọi khóa trong `MOMENTS`; mọi khóa trong `states` phải có trong `STATES` và là hàm.
- Mỗi trạng thái: có `label`, `color` nằm trong `REQUIRED_TOKENS` (nên mọi theme đã bắt buộc có màu đó).
- Kiểm tra ngược (một lần khi làm, không để lại code): tạm xoá `disappear` của một phong cách → `check.mjs` phải báo lỗi.

### Tài liệu (cùng lần thay đổi)

- `docs/THEMES.md` mục 4: viết lại thành "Vòng đời card": hai loại (khoảnh khắc / trạng thái), bảng khoảnh khắc kèm âm thanh, bảng trạng thái, cách khai báo `states`, lưới an toàn, giảm chuyển động, quy định chồng lấn. Mục 5 (âm thanh): ghi rõ sự kiện nào gắn khoảnh khắc nào.
- `docs/UI-SPEC.md` mục 2 "Trạng thái": nguồn sự thật là `src/life.js`; thêm "Cách thêm trạng thái" (3 bước: `defineState`, chọn token màu có sẵn hoặc thêm token theo THEMES mục 2, tùy chọn khai báo `states` trong phong cách). Mục 5: `desk.update` với `status` phải là trạng thái đã đăng ký.
- `AGENTS.md` mục 3 dòng "Hiệu ứng": thêm "trạng thái card khai báo trong `src/life.js`, dáng vẻ trạng thái đi qua `states` của phong cách".
- `README.md`: thêm dòng `src/life.js` vào cấu trúc thư mục; sửa mô tả `src/fx.js` (không chỉ "xuất hiện / biến mất").

## Các bước

1. `src/life.js`: `MOMENTS`, `STATES`, `defineState`, 4 trạng thái hiện có, `life.*` với lưới an toàn và giảm chuyển động.
2. `src/fx.js`: `pop.appear` sang WAAPI; thêm `states.working` cho 3 phong cách; cập nhật chú thích đầu file.
3. `index.html`: sửa CSS như trên.
4. `src/app.js`: chuyển mọi chỗ gọi sang `life`, bỏ `STATUS`, nút Xem thử chạy qua `STATES`, chạy lại `life.state` khi đổi phong cách.
5. `scripts/check.mjs`: kiểm tra phong cách và trạng thái; chạy kiểm tra ngược.
6. Tài liệu: THEMES.md, UI-SPEC.md, AGENTS.md, README.md.
7. Kiểm tra (mục dưới).

## Kiểm tra trước khi báo xong

- `node scripts/check.mjs` hợp lệ; kiểm tra ngược báo lỗi đúng.
- Trình duyệt, `python3 scripts/serve.py`, cả **sáng và tối**, với từng phong cách `pop` / `fade` / `pixel`:
  - Luồng mock đầy đủ: hỏi → card gốc working → task todo → gõ prompt → working (thở) → wait + card xin quyền → cho phép → done + ăn mừng → report.
  - Giữ để xóa (giữ đủ, buông sớm, Thôi/Esc), đóng nhánh, mở khóa card cha.
  - Đổi phong cách khi có card đang working → nhịp thở chuyển đúng, không kẹt.
  - Nút Xem thử chạy qua đủ trạng thái.
  - Thử trạng thái giả `review` (một dòng) rồi bỏ.
  - Thử phong cách hỏng trong console (ném lỗi ở `appear`, `disappear` không bao giờ xong) → card vẫn hiện, vẫn bị xoá.
  - Console không có lỗi. Chụp màn hình trước/sau để so nhịp thở và hiệu ứng `pop` không đổi.
- **Không kiểm được bằng công cụ:** âm thanh (chỉ kiểm được là hàm được gọi), `prefers-reduced-motion` thật trên hệ điều hành (sẽ thử bằng cách ép cờ tạm), thiết bị cảm ứng.

## Quyết định của agent (cần bạn xem)

1. Giảm chuyển động → ép dùng `fade` và tắt chuyển động trạng thái.
2. Ngưỡng an toàn: `appear` 1,5s, `disappear` 1,2s.
3. `flow` của `wait` áp cho mọi loại card (giao diện hôm nay không đổi).
4. Trạng thái lạ từ backend → hiển thị như `todo` kèm cảnh báo console.
5. `pop.appear` chuyển từ class CSS sang WAAPI để không giành thuộc tính `animation` với nhịp thở.
6. Viết `src/life.js` thành file riêng (thay vì nhét vào `fx.js`) để hợp đồng nằm một chỗ, dễ trỏ tới trong tài liệu.
