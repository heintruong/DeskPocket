# Nhân vật trên card: chuẩn asset

Nhân vật là các bé pixel ngồi trên mép card và đổi tư thế theo việc Claude đang làm. Nhân vật được đóng gói thành **bộ nhân vật** (pack). Mỗi bộ có phong cách và bộ phận riêng, và người dùng chọn bộ giống như chọn theme.

| Bộ | Phong cách |
|---|---|
| `pocket` (Pocket · văn phòng) | Chibi văn phòng: hoodie, tai mèo, tai nghe, gõ laptop. Bộ mặc định |
| `office` (Dân văn phòng) | Pixel 32×32 đầu to: lập trình viên, sếp, kế toán, nhân viên thiếu ngủ |
| `workers` (Công nhân) | Pixel 32×32 đầu to, đội mũ bảo hộ: thợ xây, kỹ sư công trình, thợ hàn, thợ mỏ |

`office` và `workers` tự vẽ cho DeskPocket, là sprite sheet PNG sinh bởi `scripts/draw-people.py` (mục 7). Cả hai dạng bộ (vẽ bằng chuỗi ký tự ở mục 2–6, và sprite sheet PNG ở mục 7) đều được hỗ trợ. Nguồn nhân vật chất lượng cao vẫn chưa chốt (xem [AGENTS.md](../AGENTS.md) mục 6).

Có **ba cấp** tùy chỉnh:

| Ai | Làm gì | Ở đâu |
|---|---|---|
| **Người dùng** | Chọn bộ; trong bộ, tạo nhân vật bằng bộ phận có sẵn và đổi màu; chia sẻ qua JSON | **Cài đặt (⚙) → Nhân vật**, hoặc file `.json` |
| **Người vẽ asset** | Vẽ thêm bộ phận cho một bộ có sẵn | `assets/characters/<bo>.js` |
| **Người làm bộ mới** | Tạo cả một bộ nhân vật mới (mục 6) | file mới trong `assets/characters/` |
| **Họa sĩ pixel** | Vẽ bộ nhân vật bằng sprite sheet PNG trong Aseprite/Photoshop (mục 7) | `assets/characters/<bo>/*.png` + `<bo>.js` |

Sau mọi thay đổi, chạy kiểm tra:

```bash
node scripts/check.mjs                              # kiểm tra mọi bộ nhân vật và theme
node scripts/check.mjs nhan-vat.json                # kiểm tra thêm một file nhân vật (bộ pocket)
node scripts/check.mjs nhan-vat.json --pack <id-bo>  # … theo một bộ khác
```

---

## 1. Nhân vật dạng JSON (cho người dùng)

Một nhân vật là một object JSON gồm **bộ phận được chọn** và **6 màu**. JSON luôn thuộc về một bộ, vì tên bộ phận khác nhau giữa các bộ. Ví dụ dưới đây thuộc bộ `pocket`:

```json
{
  "id": "mochi",
  "name": "Mochi",
  "hairStyle": "short",
  "outfit": "hoodie",
  "accessory": "catears",
  "skin":   "#FFE0CC",
  "hair":   "#6B4A3A",
  "top":    "#AEB8FF",
  "pants":  "#4A4E69",
  "shoes":  "#5B5468",
  "accent": "#FFB3C7"
}
```

| Trường | Bắt buộc | Giá trị |
|---|---|---|
| `id` | ✓ | Chuỗi không rỗng, không trùng trong bộ nhân vật |
| `name` | ✓ | Tên hiển thị, tối đa 16 ký tự trong bảng Cài đặt |
| `hairStyle` | ✓ | Một khoá trong `HAIR` của bộ. Pocket: `short` · `bob` · `bun` · `spiky` |
| `outfit` | ✓ | Một khoá trong `OUTFITS`. Pocket: `hoodie` · `tee` · `jacket` |
| `accessory` | ✓ | Một khoá trong `ACCESSORIES`. Pocket: `none` · `glasses` · `headphones` · `catears` |
| `skin`, `hair`, `top`, `pants`, `shoes`, `accent` | ✓ | Màu dạng `#RRGGBB` (đúng 6 chữ số hex) |

Màu `accent` dùng cho phụ kiện và điểm nhấn: gọng kính, tai nghe, viền áo (Pocket).

**Chia sẻ một nhân vật:**
1. Ở Cài đặt → Nhân vật, bấm **Sao chép JSON**.
2. Người nhận chọn **cùng bộ nhân vật**, chọn một ô, bấm **Nhập JSON** rồi dán vào.

JSON sai chuẩn hoặc thuộc bộ khác sẽ bị từ chối kèm lý do.

Mỗi bộ có **4 ô** nhân vật, lưu riêng theo từng bộ trong trình duyệt, nên đổi bộ qua lại không mất chỉnh sửa. Card nhớ **số ô** chứ không nhớ nhân vật: card câu hỏi đầu tiên dùng ô 1 (nhân vật của tài khoản), các card nối sau nó lần lượt dùng ô 2, 3, 4 rồi quay vòng. Vì vậy đổi bộ là mọi card trên bàn đổi theo ngay.

---

## 2. Lưới và bảng màu (cho người vẽ asset)

### Lưới

Mỗi bộ tự chọn lưới (`GRID`), tỉ lệ hiển thị (`SCALE`) và hàng "ngồi" (`SEAT`): các hàng **dưới** `SEAT` thò xuống, vắt qua mép card. Pocket: 16×23 ở 3× (48×69 px), `SEAT: 20`. Lưới dày hơn cùng tỉ lệ nhỏ hơn (ví dụ 24×28 ở 2×) cho cảm giác 16-bit chi tiết hơn. Bảng toạ độ dưới đây là của bộ Pocket.

- Mỗi nhân vật Pocket vẽ trên lưới **16 × 23 pixel**, hiển thị ở **tỉ lệ 3×** (48 × 69 px trên card).
- Đầu to, thân nhỏ. Hai hàng cuối (y = 21–22) là **chân**: phần này thò xuống, vắt qua mép card khi nhân vật ngồi.

Các vùng chuẩn (toạ độ y tính từ 0 ở trên cùng, x từ 0 bên trái):

| Vùng | y | x | Ghi chú |
|---|---|---|---|
| Khoảng trống trên đầu | 0–2 | | Chỉ cho tóc búi, tai, ăng-ten… |
| Đầu (gồm viền) | 3–14 | 0–15 | Rộng nhất ở y = 8–11 |
| Mắt | 9–10 | 4–5 và 10–11 | Mỗi mắt 2×2 |
| Má | 11 | 3–4 và 11–12 | |
| Miệng | 12–13 | 7–8 | |
| Thân áo | 15–18 | 4–11 | Viền thân ở x = 3 và 12 |
| Quần | 19–20 | 5–10 | |
| Giày và viền dưới | 21–22 | 3–12 | |
| Tay (thả xuôi) | 16–19 | 2–3 và 12–13 | Tay giơ lên có thể vươn tới y = 12, x = 0 hoặc 15 |

Bộ phận mới nên bám các vùng này, để ghép được với mọi bộ phận khác.

### Ký tự màu

Mỗi pixel là **một ký tự**. Dấu `.` là trong suốt (giữ nguyên pixel của lớp bên dưới).

| Ký tự | Màu | Lấy từ |
|---|---|---|
| `O` | Viền | Cố định `#2E2433` |
| `S` / `s` | Da / da tối (bóng) | `skin` / tự tối đi 12% |
| `C` | Má hồng | `skin` trộn hồng |
| `E` | Tròng mắt | Cố định `#2E2433` |
| `W` | Trắng (điểm sáng mắt, dây áo, áo sơ mi) | Cố định `#FFFFFF` |
| `M` | Miệng | Cố định `#C2506A` |
| `H` / `h` / `w` / `D` | Tóc / tóc tối / tóc sáng (bóng tóc) / tóc tối sâu | `hair` / tối 22% / sáng 25% / tối 42% |
| `T` / `t` / `U` / `u` | Áo / áo tối / áo sáng (ánh giáp) / áo tối sâu | `top` / tối 16% / sáng 28% / tối 34% |
| `P` / `p` | Quần / quần tối | `pants` / tối 22% |
| `B` / `b` | Giày / giày tối | `shoes` / tối 28% |
| `A` / `a` / `N` | Điểm nhấn / tối / sáng (tròng mắt, đá quý, ánh lửa) | `accent` / tối 22% / sáng 35% |
| `L` / `G` | Xám kim loại (nắp laptop, lưỡi kiếm, chữ trong sách) / trắng | Cố định |

Chỉ dùng các ký tự trên. Ký tự lạ sẽ bị `check.mjs` báo lỗi. Các màu tối và sáng được **tính tự động** từ màu gốc, nên người dùng chỉ chọn 6 màu mà nhân vật vẫn có đổ bóng.

**Lời khuyên để pixel đẹp:**
- Luôn có viền `O` quanh khối lớn.
- Đổ bóng `s`/`h`/`t` ở cùng một phía cho thống nhất. Bộ mẫu đổ bóng phía dưới và hai bên.
- Thêm 1–2 pixel `w` làm bóng tóc.
- Tránh đường chéo 1px dài.

---

## 3. Lớp và cách ghép

Mỗi bộ phận là một **lớp**:

```js
{ y: 9, rows: [
  '....WE....WE....',   // mỗi chuỗi đúng 16 ký tự = một hàng
  '....EE....EE....',
] }
```

Bộ phận gồm nhiều mảng rời nhau thì dùng một mảng lớp, ví dụ tóc búi (búi ở y = 0, tóc ở y = 3):

```js
bun: [ { y: 0, rows: [...] }, { y: 3, rows: [...] } ],
```

Thứ tự vẽ, lớp sau đè lớp trước:

```
BASE → OUTFITS[outfit] → HAIR[hairStyle] → EYES[frame.eyes] → CHEEKS → MOUTH[frame.mouth]
     → ACCESSORIES[accessory] → ARMS[frame.arms] → PROPS[frame.prop]
```

Hệ quả cần nhớ:
- Tóc nằm dưới mắt, nên tóc mái không được xuống quá y = 8.
- Phụ kiện nằm trên tóc, nên kính và tai nghe đè được lên tóc.
- Tay và đạo cụ nằm trên cùng, nên laptop che được thân người.

### Thêm một kiểu tóc mới

1. Thêm vào `HAIR` trong file của bộ, ví dụ `assets/characters/pocket.js`:
   ```js
   ponytail: [{ y: 3, rows: [ /* 16 ký tự mỗi hàng */ ] }],
   ```
2. Thêm nhãn tiếng Việt vào `LABELS.hairStyle`:
   ```js
   ponytail: 'Đuôi ngựa'
   ```
3. Chạy `node scripts/check.mjs`. Kiểu tóc mới tự xuất hiện trong bảng Cài đặt.

Trang phục (`OUTFITS` + `LABELS.outfit`) và phụ kiện (`ACCESSORIES` + `LABELS.accessory`) thêm theo cùng cách. Một phụ kiện có thể là `null` để biểu diễn "không có", như `none`.

---

## 4. Tư thế và hoạt ảnh

Mỗi trạng thái là một danh sách **frame** chạy lặp theo `fps`. Một frame chọn biến thể cho các lớp động:

```js
type: { fps: 8, frames: [ { arms: 'typeA', prop: 'laptop' }, { arms: 'typeB', prop: 'laptop' } ] },
```

| Khoá trong frame | Chọn từ | Mặc định |
|---|---|---|
| `arms` | `ARMS` | `down` |
| `eyes` | `EYES` | `open` |
| `mouth` | `MOUTH` | `smile` |
| `prop` | `PROPS` | không có |

**Năm trạng thái bắt buộc.** Giao diện gọi đúng các tên này:

| Trạng thái | Khi nào | Bộ mẫu làm gì |
|---|---|---|
| `idle` | Card đang chờ, không có việc | Đứng yên, 8 frame ở 4fps, frame cuối chớp mắt |
| `think` | Claude đang đọc hoặc suy nghĩ | Liếc mắt sang bên, thỉnh thoảng chớp |
| `type` | Claude đang làm (sửa file, chạy lệnh) | Gõ laptop, hai tay thay phiên |
| `wait` | Cần người dùng duyệt quyền | Vẫy tay, miệng mở |
| `done` | Vừa xong việc | Giơ hai tay, mắt cười `^ ^` |

**Trạng thái tùy chọn**, giao diện dùng nếu bộ có:

| Trạng thái | Khi nào | Không có thì |
|---|---|---|
| `panic` | Người dùng đang định bỏ hẳn một ghi chú hay card trống (bấm ✕, đang giữ nút). Cất card vào Đã đóng thì dùng `wait` rồi `type` | Dùng `idle` |

Bạn có thể thêm trạng thái mới khác, nhưng giao diện chỉ dùng tới khi phần điều khiển (backend) gọi tên đó. Xem `desk.mood()` trong [UI-SPEC.md](UI-SPEC.md).

Ngoài frame pixel, giao diện còn thêm **chuyển động CSS** cho cả khối nhân vật: thở nhẹ khi `idle`, lắc lư khi `think`, nhún khi `type`, nhảy khi `wait` và `done`, run bần bật khi `panic`. Vì vậy frame không cần tự vẽ dịch chuyển lên xuống. Khi hệ điều hành bật giảm chuyển động thì phần CSS này tắt, frame pixel vẫn chạy.

Nhân vật ngồi ở hai chỗ: trên card, và trên mép khung chi tiết khi card được mở rộng. Cả hai dùng cùng `SCALE`, `SEAT` và trạng thái. Khung chi tiết chừa 72px phía trên, nên phần nhô lên khỏi mép (`SEAT × SCALE`) tối đa 60 px; `check.mjs` báo lỗi nếu vượt.

---

## 5. Giới hạn hiện tại

- Bảng màu cố định cho viền, mắt và miệng. Theme chưa đổi được các màu này.
- Editor chỉ có 3 nhóm bộ phận (`hairStyle`, `outfit`, `accessory`) và 6 màu. Bộ nào cần nhiều nhóm hơn thì phải mở rộng editor.

## 6. Tạo một bộ nhân vật mới

1. Chép `assets/characters/pocket.js` thành `assets/characters/<id>.js`.
2. Sửa dòng `export default` cuối file: đổi `id` (chữ thường, không dấu) và `name` (tên hiện trong Cài đặt).
3. Vẽ lại các bộ phận. Một bộ phải có đủ:

   | Khoá | Bắt buộc có |
   |---|---|
   | `GRID` | `{ w, h }`, kích thước lưới |
   | `SCALE` | Số px màn hình cho mỗi pixel khi ngồi trên card (mặc định 3). Nên giữ chiều cao hiển thị `GRID.h × SCALE` khoảng 50–70 px |
   | `SEAT` | Hàng mép card: các hàng từ `SEAT` trở xuống thò qua mép card (mặc định `GRID.h - 3`) |
   | `BASE` | Dáng người |
   | `HAIR`, `OUTFITS`, `ACCESSORIES` | Ít nhất một mục mỗi nhóm; ý nghĩa tùy bộ (ví dụ bộ phiêu lưu có thể dùng `HAIR` cho mũ, `ACCESSORIES` cho vũ khí) |
   | `EYES` | `open`, `blink` |
   | `MOUTH` | `smile` |
   | `CHEEKS` | Một lớp, hoặc `null` |
   | `ARMS` | `down` |
   | `PROPS` | Có thể rỗng `{}` |
   | `STATES` | Đủ 5 trạng thái bắt buộc |
   | `LABELS` | Nhãn cho mọi khoá của `HAIR` / `OUTFITS` / `ACCESSORIES`, và `LABELS.state` cho mọi trạng thái |
   | `PRESETS` | Đúng 4 nhân vật mẫu, `id` không trùng |

4. Đăng ký bộ trong `assets/characters/index.js`:
   ```js
   import myPack from './my-pack.js';
   export const PACKS = Object.fromEntries([pocket, myPack].map(p => [p.id, p]));
   ```
5. Chạy `node scripts/check.mjs`. Bộ mới xuất hiện trong ô **Bộ nhân vật**.

Một theme có thể chọn sẵn bộ nhân vật bằng `defaults.pack`. Xem [THEMES.md](THEMES.md).

**Về bản quyền:** bộ nhân vật phải là thiết kế của chính bạn. Lấy cảm hứng từ một thể loại (chibi RPG, văn phòng, sci-fi…) thì được, nhưng không sao chép nhân vật, tên hay hình vẽ của game hoặc tác phẩm có sẵn.


## 7. Bộ nhân vật dạng sprite sheet PNG

Vẽ pixel bằng chuỗi ký tự (mục 2–6) hợp với nhân vật đơn giản. Muốn chất lượng như game 16-bit thật, họa sĩ nên vẽ trong **Aseprite / Photoshop / Pixelorama** rồi xuất **sprite sheet PNG**. DeskPocket đọc trực tiếp các sheet này.

### Dung lượng

Sprite pixel rất nhẹ:

| Nhân vật | Kích thước sheet | PNG |
|---|---|---|
| 24×28 px, 6 trạng thái, tối đa 8 frame | 192×168 px | ~1,7 KB |
| 48×48 px, 40 frame | ~384×240 px | ~10–25 KB |
| 64×64 px, 60 frame, nhiều màu | ~512×512 px | ~30–80 KB |

Trình duyệt chỉ tải sheet của bộ đang dùng, tải một lần rồi giữ trong bộ nhớ. Nên xuất PNG **8-bit có bảng màu** (indexed) cho nhẹ nhất. PNG 32-bit cũng chạy được.

### Bố cục một sheet

- **Một nhân vật = một file PNG.** Mọi frame cùng kích thước `GRID.w × GRID.h`, đặt sát nhau, không viền, không khoảng cách.
- **Mỗi hàng là một trạng thái**, theo `STATES.<tên>.row`. **Mỗi cột là một frame**, đánh số từ trái sang. Hàng nào ít frame hơn thì để trống phần còn lại (trong suốt).
- Nền **trong suốt**. Không khử răng cưa (anti-alias): mỗi pixel phải đúng một màu, nếu không thì hoán đổi màu không bắt được.
- Nhân vật đứng giữa frame, chân chạm đáy. Hàng `SEAT` là mép card, các hàng bên dưới thò qua mép card.

```
          cột 0   cột 1   cột 2 …
hàng 0   [idle ] [idle ] [idle ] … (fps 4, 8 frame)
hàng 1   [think] [think] …
hàng 2   [type ] [type ]
hàng 3   [wait ] [wait ]
hàng 4   [done ]
hàng 5   [panic] [panic]
```

### File khai báo bộ

```js
// assets/characters/my-heroes.js
const sheet = f => new URL('./my-heroes/' + f, import.meta.url).href;

const SHEETS = {
  knight: { label: 'Hiệp sĩ', src: sheet('knight.png'),
            swap: { hair: ['#B8C2D6', '#959CAE', '#CAD1E0', '#76798A'],   // màu gốc đứng đầu, sau đó các sắc độ
                    top:  ['#7F95C4', '#6F80AA', '#A3B3D5', '#5D698C'] } },
  // … mỗi nhân vật một sheet
};
const STATES = {
  idle:  { fps: 4, row: 0, frames: 8 },
  think: { fps: 3, row: 1, frames: 4 },
  type:  { fps: 8, row: 2, frames: 2 },
  wait:  { fps: 4, row: 3, frames: 2 },
  done:  { fps: 4, row: 4, frames: 1 },
  panic: { fps: 8, row: 5, frames: 2 },   // tùy chọn
};
const LABELS = { state: { idle: 'Rảnh', think: 'Nghĩ', type: 'Làm', wait: 'Gọi', done: 'Xong', panic: 'Hoảng' } };
const PRESETS = [ { id: 'k1', name: 'Kiwi', sheet: 'knight', hair: '#B8C2D6', top: '#7F95C4' }, /* … đủ 4 */ ];

export default { id: 'my-heroes', name: 'Anh hùng của tôi', kind: 'sheet', SCALE: 2, SEAT: 25,
                 GRID: { w: 24, h: 28 }, SHEETS, STATES, LABELS, PRESETS };
```

| Khoá | Ý nghĩa |
|---|---|
| `kind: 'sheet'` | Bắt buộc, để app biết đây là bộ PNG |
| `GRID` | Kích thước **một frame** (px trong file PNG) |
| `SCALE`, `SEAT` | Như mục 2: phóng mấy lần khi ngồi trên card, hàng nào là mép card |
| `SHEETS` | Mỗi mục là một nhân vật gốc: `label`, `src` (đường dẫn PNG), `swap` (tùy chọn) |
| `STATES` | `fps`, `row` (hàng trong sheet, đếm từ 0), `frames` (số frame của hàng đó) |
| `PRESETS` | 4 nhân vật mẫu: `id`, `name`, `sheet` (khoá trong `SHEETS`), và màu cho từng trường có trong `swap` của sheet đó |

### Hai bộ vẽ bằng script: `office` và `workers`

`scripts/draw-people.py` (chỉ cần Python 3, không cần thư viện) vẽ hai bộ này rồi ghi đè `assets/characters/{office,workers}/*.png` và hai file `.js` cùng tên. **Muốn đổi hình thì sửa script rồi chạy lại**, đừng sửa tay file sinh ra:

```bash
python3 scripts/draw-people.py                       # xuất lại hai bộ
python3 scripts/draw-people.py --preview xem.png     # kèm một ảnh gom các frame chính để xem nhanh
```

- Mỗi nhân vật là một hàm (`builder`, `dev`…) và một bảng màu `pal(tóc hoặc mũ, áo, điểm nhấn, giày, quần)`. Mặt, tóc, mũ, tay và các dấu hiệu chung (biển "!", ngôi sao, bóng đèn, mồ hôi) là hàm dùng lại.
- Tư thế `type` là đồ nghề riêng của từng người: gõ code, đóng dấu, giở giấy, ghi chép, đóng đinh, vẽ bản vẽ, hàn, cuốc đá. Tư thế `wait` luôn giơ biển đỏ "!" để nhìn xa vẫn biết card đang cần bạn.
- `swap` do script tự tính từ màu có thật trong hình. Với bộ công nhân, trường `hair` là **màu mũ**.

### Đổi màu: hoán đổi bảng màu (palette swap)

PNG vẽ sẵn thì màu cố định. Để người dùng vẫn đổi được màu tóc, áo…, họa sĩ khai báo `swap`: với mỗi trường màu (`skin`, `hair`, `top`, `pants`, `shoes`, `accent`), liệt kê **các màu thuộc dải đó đúng như trong PNG**, **màu gốc đứng đầu**.

Khi người dùng chọn màu mới, mọi màu trong dải được dịch đúng **độ lệch sắc–bão hòa–sáng** mà chúng có so với màu gốc. Nhờ vậy bóng đổ và điểm sáng vẫn giữ nguyên, chỉ đổi tông màu, giống cách các game cổ điển đổi màu áo.

- Mỗi màu chỉ thuộc **một** dải. Dùng chung một mã màu cho tóc và áo thì cả hai sẽ đổi cùng nhau.
- Màu không khai báo trong `swap` (viền, mắt, chi tiết cố định) giữ nguyên.
- Trường nào không có trong `swap` thì bảng Cài đặt không hiện ô màu cho trường đó.

### Quy trình cho họa sĩ

1. Xuất mẫu từ một bộ có sẵn để có đúng bố cục, kích thước và bảng màu:
   ```bash
   node scripts/export-sheet.mjs pocket my-heroes
   ```
   Lệnh này tạo `assets/characters/my-heroes/*.png` và `assets/characters/my-heroes.js`, với `swap` đã điền sẵn.
2. Mở PNG trong Aseprite, vẽ đè, giữ nguyên lưới frame. Muốn frame to hơn thì đổi `GRID` và kích thước canvas cho khớp.
3. Nếu đổi màu của dải nào, cập nhật lại dải đó trong `swap`. Màu gốc đứng đầu.
4. Đăng ký file trong `assets/characters/index.js`, rồi chạy kiểm tra:
   ```bash
   node scripts/check.mjs
   ```
   Lệnh này kiểm tra PNG đọc được, đủ kích thước cho mọi hàng và cột, chia hết cho frame, `swap` đúng định dạng màu, và 4 nhân vật mẫu hợp lệ.

**Bản quyền:** chỉ dùng sprite do bạn vẽ hoặc có giấy phép dùng (ví dụ CC0, hoặc bản mua có quyền dùng trong ứng dụng). Không dùng sprite trích từ game khác.
