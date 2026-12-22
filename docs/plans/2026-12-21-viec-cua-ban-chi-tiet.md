# Plan: dải "Việc của bạn" và khung chi tiết "kết quả trước"

Ngày: 2026-12-21 · Nhánh: `feat/viec-cua-ban-chi-tiet` · Trạng thái: **đã duyệt, đã làm** (2026-12-21; G không trùng phím nào, các điểm còn lại theo đề xuất); chưa commit

## Vì sao

Bản đánh giá ngày 21/12 rút ra: canvas có hồn, nhưng app **chưa khai thác thứ chat không có**.

- **Không có cái nhìn tổng quan.** Muốn biết card nào đang chờ mình, card nào đang chạy hay đã xong thì phải lướt khắp bàn. Bàn càng đông càng khó, trong khi đây chính là lý do để dùng bàn thay cho chat.
- **Khung chi tiết (⤢) là một khung chat:**
  - Nó kể quá trình từ trên xuống thay vì cho thấy kết quả.
  - Cột phụ chiếm nửa khung mà thường trống ("Không có todo").
  - Modal che canvas, nên mất vị trí của card trong cây.
  - Card đang chờ quyết định thì khung chỉ có nút "Tới card để trả lời".
  - Bước tiếp theo (`next`) có trên card nhưng không có trong khung.

Hai việc này cùng một mục tiêu: **biết ngay việc gì cần mình, và làm tiếp bằng một cú bấm.**

## Mục tiêu

1. **Dải "Việc của bạn"** nổi ở giữa phía trên bàn. Dải đếm số card **Cần bạn**, **Đang chạy**, **Mới xong**; bấm vào là tới đúng card.
2. **Khung chi tiết theo thứ tự kết quả → hành động → quá trình:**
   - Trả lời quyết định và bấm bước tiếp theo ngay trong khung.
   - Đi tới card cha hoặc card con mà không đóng khung.

Cả hai **chỉ là giao diện**: không đổi `desk` API, không đổi `backend`. Mock chỉ sửa dữ liệu diff (Task 0).

## Thiết kế

### 1. Dải "Việc của bạn"

Vị trí: viên thuốc nổi giữa mép trên của bàn, ngay dưới thanh trên cùng (cùng kiểu với thanh công cụ dưới đáy). Bàn trống thì ẩn.

| Nhóm | Gồm card | Màu chấm |
|---|---|---|
| **Cần bạn** | `wait` và `error` | màu của trạng thái `wait` |
| **Đang chạy** | `working` | màu `working` |
| **Mới xong** | `done` + cờ `fresh`, chỉ loại `reply`, `report` (card gốc không tính: tin của nó là các card nó mở ra, đã hiện trên bàn) | màu `done` |

- Nhóm có 0 card thì hiện mờ. Cả ba đều 0 thì dải gọn thành "✓ Bàn yên tĩnh".
- **Bấm một nhóm:** hiện danh sách nhỏ ngay dưới dải. Mỗi dòng có chấm trạng thái, tiêu đề card (hoặc `ref`) và chữ bận hay chữ lỗi. Bấm một dòng thì camera trượt tới card (`ensureVisible`) và card nháy viền một lần.
- **Phím `G`:** tới card "Cần bạn" kế tiếp, xoay vòng.
- **Tiêu đề tab trình duyệt:** `(2) DeskPocket` khi có 2 card cần bạn. Làm việc ở tab khác vẫn biết.
- **Cờ `fresh`:** do giao diện quản lý, backend không biết tới cờ này.
  - Bật khi card chuyển sang `done`.
  - Tắt khi người dùng mở chi tiết card, gõ vào card, hoặc tới card qua dải.
- Màu chỉ lấy qua `stateOf(status).color`. Thêm trạng thái mới thì phải khai báo nó thuộc nhóm nào: thêm trường tùy chọn `group: 'you'│'run'│'done'` vào `defineState` (không khai báo thì không vào nhóm nào). Nhờ vậy dải không viết cứng tên trạng thái.

### 2. Khung chi tiết

**Một cột**, rộng tối đa khoảng 760px để dễ đọc. Bỏ cột phụ cố định.

```
┌──────────────────────────────────────────────────────┐
│ Câu hỏi gốc › DEV-142 › [Fix login…]  Xong  📁 Opus ✕│  ← đường dẫn: bấm để chuyển khung sang card đó
├──────────────────────────────────────────────────────┤
│ KẾT QUẢ                                              │
│  (theo loại card, xem bảng dưới)                     │
│                                                      │
│ [vùng quyết định nếu đang chờ: bấm được ngay đây]    │
│ Lên kế hoạch luôn?  [Lên kế hoạch] [Để sau]          │  ← `next` của card
│                                                      │
│ → Card con: [DEV-142 Xong] [Kết quả · Ready]         │  ← chip, bấm để chuyển khung
│                                                      │
│ ▸ Quá trình · 2 lượt · 5 tool · 1 quyết định         │  ← <details>, mở sẵn khi đang chạy/chờ
├──────────────────────────────────────────────────────┤
│ [ Nhờ Claude làm tiếp…                         (↑) ] │
└──────────────────────────────────────────────────────┘
```

**Phần "Kết quả" theo từng loại card:**

| Loại | Hiện gì |
|---|---|
| `reply` | Câu trả lời markdown đầy đủ (`body`, không có thì `summary`). Todo dạng checklist nếu có |
| `task` | Tiêu đề, mô tả, người giao, file. Nếu đã có `report` con thì thêm khối kết quả của report (như hàng dưới) |
| `report` | Tóm tắt, `+add −del · N files`, các bản sửa (revision). **Diff** là một `<details>` ngay bên dưới, đóng sẵn |
| `root` | Câu hỏi và bản sửa mới nhất. Danh sách task tìm được nằm ở dòng "Card con" |

**Quá trình:** chuyển nguyên timeline hiện nay (lượt người dùng, tool, quyết định đã chọn, nhãn chỉ đọc) vào trong `<details>`. Dòng tóm tắt đếm số lượt, số tool và số quyết định.

**Hành động trong khung:**
- **Vùng quyết định và bước tiếp theo:** dùng lại đúng HTML của `decideBox(c)` và `nextBox(c)`, với nút `data-act` như trên card. Khung chuyển click về **cùng bảng `ACT`**, nên không có logic thứ hai.
  - Bỏ nút "Tới card để trả lời".
  - Bấm bước tiếp theo hoặc gửi prompt thì đóng khung như hiện nay, để thấy card mới nổi lên.
- **Card thay đổi khi khung đang mở** (quyết định xong, log mới, trạng thái đổi): `render(c)` vẽ lại khung nếu khung đang hiện đúng card đó.
- **Hỏi về một đoạn:** bôi đen chữ trong phần Kết quả thì hiện nút nhỏ **"Hỏi về đoạn này"**. Bấm vào thì ô gõ được điền sẵn `> "đoạn đã chọn" · ` (ô gõ chỉ có một dòng nên trích dẫn nằm cùng dòng), focus vào ô. Gửi vẫn đi qua `onPrompt` như bình thường, **không** thêm luật mới về nhánh.
- **Đường dẫn và chip card con:** chuyển nội dung khung sang card khác (`openModal(other)`). Không đóng khung, không di chuyển camera. `Esc` vẫn đóng khung.

## Các task

- [ ] **Task 0, mock:** diff của report lấy theo từng task. Hiện mọi report dùng chung `DIFF` (code CSV), nên task "Fix login" lại hiện code CSV. Cho mỗi mục trong `TASKS` một `diff` riêng, ngắn và khớp với task.
- [ ] **Task 1, nhóm trạng thái:** thêm `group` vào `defineState` trong `src/life.js`, khai báo cho 5 trạng thái hiện có. Cho `check.mjs` kiểm `group` là một trong 3 giá trị hoặc bỏ trống.
- [ ] **Task 2, dải "Việc của bạn":**
  - HTML/CSS trong `index.html`, chỉ dùng token.
  - Hàm `drawAgenda()` trong `app.js`, gọi ở cuối `render(c)` và khi đóng card.
  - Cờ `fresh`, danh sách bật xuống, phím `G`, tiêu đề tab.
- [ ] **Task 3, khung chi tiết:**
  - Viết lại `openModal` theo thứ tự kết quả → hành động → card con → quá trình, kèm đường dẫn cha.
  - Chuyển click `data-act` trong `#modal` về `ACT`.
  - `render(c)` vẽ lại khung khi khung đang hiện card đó.
  - Bỏ cột phụ và các tab Todo/Tool/Diff.
- [ ] **Task 4, hỏi về một đoạn:** nút nổi khi bôi đen chữ trong phần Kết quả, điền sẵn ô gõ.
- [ ] **Task 5, tài liệu:**
  - `docs/UI-SPEC.md` mục 4: viết lại dòng "Mở rộng card", thêm dòng "Việc của bạn" và phím `G`.
  - `docs/UI-SPEC.md` mục 2: thêm `fresh` vào danh sách trường do giao diện quản lý.
  - `docs/THEMES.md` mục 4: thêm `group` của `defineState`.

## Kiểm tra (mỗi task)

- `node scripts/check.mjs` và `node scripts/md-test.mjs` qua.
- Chạy thử trên trình duyệt, xem cả sáng và tối, console không lỗi:
  1. Hỏi devlog → dải hiện "Đang chạy 1" rồi về 0. Gõ vào một task → "Cần bạn 1". Bấm dòng đó thì camera tới card. **Cho phép ngay trong khung chi tiết** → card chạy tiếp, khung tự cập nhật.
  2. Report xong → "Mới xong 1". Mở chi tiết → về 0. Tiêu đề tab đổi đúng.
  3. Mở chi tiết task: đường dẫn bấm được, chip card con chuyển khung, diff đóng sẵn và mở được.
  4. Câu hỏi thường có `next`: bấm nút trong khung → khung đóng, card mới nổi lên.
  5. Bôi đen một câu trong câu trả lời → "Hỏi về đoạn này" → ô gõ có trích dẫn.
  6. Đóng một card đang `wait` khi khung đang mở card đó: khung đóng, dải giảm, không lỗi.
  7. Bật giảm chuyển động: nháy viền tắt hoặc chỉ đổi màu.

## Ngoài phạm vi (để sau)

- Zoom canvas vào card thay cho modal (hướng B trong buổi đánh giá).
- Nhân vật trong khung chi tiết, màn ăn mừng lớn hơn, mỗi nhánh một nhân vật (hướng C). **Chủ dự án chọn đưa vào hàng chờ (22/12).**
- ~~Duyệt quyền ngay trong danh sách của dải, không cần tới card.~~ Đã làm 22/12 (nhánh `feat/duyet-o-dai`): chỉ cho xin quyền; lựa chọn và kế hoạch vẫn tới card.
- Tổng kết cuối ngày.

## Cần chủ dự án quyết

1. **Vị trí dải:** giữa phía trên bàn (đề xuất), hay gộp vào thanh trên cùng?
2. **"Mới xong" tắt khi nào:** khi mở chi tiết, gõ vào card, hoặc tới card qua dải (đề xuất). Có tính cả khi rê chuột lên card không?
3. **Phím `G`** có trùng ý định phím tắt nào khác của bạn không?
