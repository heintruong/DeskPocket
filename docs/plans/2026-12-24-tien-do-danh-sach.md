# Card Tiến độ thành danh sách việc

Trạng thái: **đã duyệt** (24/12), theo đề xuất. Làm sau khi phần gửi file được commit, trên nhánh `feat/tien-do-danh-sach` từ `main`. Thay phần "nhật ký mốc" của [plan Tiến độ](2026-12-23-tien-do.md).

## Vì sao

Chủ dự án: card Tiến độ "hơi lê thê, không gọn gàng và dính luôn các trả lời của người dùng, tôi muốn nó giống tiến độ mặc định của claude hơn". Tức là một danh sách việc có trạng thái, không phải nhật ký theo giờ.

## Sẽ có gì

1. **Nội dung:** card Tiến độ hiện danh sách việc của Claude (todo) ở lượt gần nhất có danh sách. Mỗi dòng một việc, ba trạng thái: xong (tick), đang làm (nổi lên), chưa làm (mờ). Đầu card ghi "3/8 việc".
2. **Bỏ khỏi card:** câu người dùng hỏi, "Bạn đã cho phép", "Bạn đã duyệt kế hoạch", "Tài liệu: …", "Đã đổi N file", "Xong lượt này", "Đang chờ bạn…" và cột giờ. Các thứ này vẫn nằm trong card việc.
3. **Danh sách dài:** quá khoảng mười dòng thì các việc đã xong thu thành một dòng "N việc đã xong", bấm để mở.
4. **Khi nào có card và ô tick "Tiến độ":** khi card việc có danh sách việc. Không có danh sách thì không có card, không có ô tick. Luật "Tự đưa ra bàn", đóng thì mất tick, tick lại thì ra, giữ như hiện nay.
5. **Dòng "✓ 3/3 việc" trong card việc:** giữ làm tóm tắt.

## Bỏ đi

- Công cụ `mcp__desk__mark`, tin wire `mark`, `desk.mark`, giới hạn 20 mốc mỗi lượt, dòng về `mark` trong `GUIDE` (`daemon/guide.js`) và `ABOUT_MARK`. `GUIDE` còn lại phần `document` và `list`.
- `src/marks.js` và `scripts/marks-test.mjs`: bỏ, hoặc thu lại còn đúng phần thuần mà card mới cần (ví dụ thu gọn việc đã xong), kèm test.
- CSS của đường ray mốc (`.marks`, `.mk`…) không còn dùng.
- Wire lên VERSION mới vì bỏ một loại tin.

## Giữ nguyên

- Trạng thái ba mức của todo lấy từ dữ liệu daemon đang gửi trong `update({todos})`. Nếu hiện daemon chỉ gửi xong/chưa xong mà không có "đang làm" thì thêm trường đó ở `daemon/translate.js`, gửi dữ liệu chứ không gửi lời.
- Ranh giới `AGENTS.md` mục 3: token, không màu cứng, backend chỉ qua `desk` API.

## Đầu vào → đầu ra (phần logic thuần)

`TaskUpdate` ở `daemon/translate.js`, danh sách đang có v1, v2 (test: `daemon/test/translate.test.mjs`):

| Đầu vào cho v1 | Danh sách gửi đi |
|---|---|
| `in_progress` | v1 có `now: true`; gọi lại lần nữa thì không gửi |
| `pending` sau khi đang làm | v1 về chưa làm, không còn `now` |
| `completed` | v1 `done: true`, không còn `now` |
| `in_progress` sau khi đã xong | v1 mở lại: `done: false, now: true` |
| `subject` mới | đổi tên v1; tên trống thì bỏ qua |
| `deleted` | chỉ còn v2; xóa nốt v2 thì gửi danh sách rỗng |
| id lạ, id đã xóa, trạng thái lạ, chỉ đổi `description` | không gửi gì |

Các tool khác, và sang lượt (`daemon/translate.js`, cùng file test):

| Đầu vào | Danh sách |
|---|---|
| `TaskCreate` khi đã có danh sách từ lần chạy trước | thêm vào cuối danh sách cũ |
| `TaskCreate` trả id đã có | bỏ danh sách cũ, chỉ còn việc mới |
| `TaskList` khác bản đang có | dựng lại theo kết quả; giống thì không gửi |
| `TaskList` trả `[]` | danh sách trống |
| `TaskList` lỗi, thiếu `tasks`, `tasks` không phải mảng; tool khác cũng có `tasks` | giữ nguyên |
| `TaskList` có dòng `null` hoặc thiếu id | bỏ dòng đó |
| `next()`, kể cả khi mọi việc đã xong | giữ danh sách; bản của lượt trước không đổi theo |

Lần chạy mới (`daemon/sessions.js`, test: `daemon/test/sessions.test.mjs`):

| Ca | Đầu lượt gửi | Sau đó |
|---|---|---|
| Hỏi tiếp, còn việc dở | danh sách cũ | `TaskUpdate` id cũ đổi đúng dòng |
| Hỏi tiếp, mọi việc đã xong | không gửi | thêm việc thì "3 cũ + 1 mới"; mở lại một việc thì đúng dòng đó |
| Dừng giữa chừng rồi làm tiếp | danh sách lúc dừng | cập nhật tiếp |
| Thử lại lượt đã thêm v2 | danh sách trước lượt đó, không có v2 | thêm lại v2, không trùng |
| Rẽ nhánh từ lượt 1 khi card gốc đã tới lượt 2 | danh sách ở cuối lượt 1 | nhánh đổi không ảnh hưởng card gốc |

`src/turns.js` (test: `scripts/turns-test.mjs`):

| Hàm | Đầu vào | Đầu ra |
|---|---|---|
| `listed` | không có card, chưa có lượt, lượt chưa gửi danh sách (`null`) | `undefined` |
| `listed` | lượt 1 có danh sách, lượt 2 không | lượt 1 |
| `listed` | cả hai lượt có | lượt 2 |
| `listed` | lượt sau xóa hết (`[]`) | lượt sau, danh sách trống; không lấy lại lượt trước |
| `foldTodos` | 0, 3 hoặc đúng 10 việc | không thu, giữ thứ tự |
| `foldTodos` | 11 việc, 4 xong | thu 4, còn 7 |
| `foldTodos` | 11 việc, chưa xong việc nào | không thu, còn 11 |
| `foldTodos` | 12 việc, xong hết | thu 12, còn 0 |

## Các việc

- [x] **1. Giao diện:** card Tiến độ vẽ danh sách việc ba trạng thái, đầu card "x/y việc", thu gọn việc đã xong; điều kiện có card và ô tick theo danh sách việc; mock có kịch bản danh sách ngắn, dài, và việc không có danh sách. Sáng và tối.
- [x] **2. Daemon:** trạng thái "đang làm" cho todo nếu chưa có; gỡ `mark`, `ABOUT_MARK`, dòng `mark` trong `GUIDE`, giới hạn mốc; wire VERSION mới; sửa test.
- [x] **3. Dọn:** `src/marks.js`, test, CSS, các chỗ gọi `mark(...)` trong `src/app.js`; tài liệu `docs/UI-SPEC.md`, `docs/DESIGN.md`, `docs/ARCHITECTURE.md`, `AGENTS.md`, và ghi vào plan Tiến độ cũ là phần mốc đã được thay.
- [ ] **4. Thử thật và review:** Haiku với việc nhiều bước có danh sách việc, việc ngắn không có card; review độc lập.

## Kết quả (24/12)

Việc 1 đến 3 đã xong trên nhánh `feat/tien-do-danh-sach`, chưa commit. Wire VERSION 8. SDK có trạng thái `in_progress` và `deleted` trong `TaskUpdate`; daemon trước đây bỏ qua cả hai, nay gửi thành `now` và bỏ việc khỏi danh sách.

**Khác plan, hoặc plan chưa nói tới**

1. `src/marks.js` và bài test của nó bị xóa hẳn; hai hàm thuần mới nằm ở `src/turns.js`, test ở `scripts/turns-test.mjs`.
2. Việc đang làm có ký hiệu là vòng tròn xoay (như bước đang chạy), không phải ô vuông: ô vuông có chấm trông y như ô tick "Tiến độ" đã chọn.
3. Danh sách trong card việc cũng hiện "đang làm", dùng chung một dòng với card Tiến độ. Ở đó danh sách dài **không** thu gọn.
4. Claude xóa hết việc khi card Tiến độ đang trên bàn: card ở lại, ghi "Danh sách việc đang trống", đóng bằng ✕.
5. Dấu tick: `.td.ok` và `.step.ok` dùng chung một kiểu; tương phản đo được 3,83 ở sáng, 4,91 ở tối.

## Sửa sau review và lần thử thật đầu tiên (24/12)

Thử Haiku thật cho thấy hỏi tiếp trong cùng card làm mất danh sách cũ ("1/1 việc"). Đã sửa cùng các điểm review nêu:

1. **Danh sách sống qua các lượt.** Daemon giữ danh sách ở từng lượt; lần chạy mới bắt đầu bằng bản sao của lượt mà nó nối tiếp (bảng ở trên). Giữ theo lượt chứ không theo card, vì Thử lại và rẽ nhánh quay về một lượt cũ. Xong hết thì không gửi lại đầu lượt, để câu hỏi thường không nhắc lại "✓ 5/5 việc"; card Tiến độ vẫn còn.
2. **"Đang làm" chỉ khi lượt đang chạy**, sửa ở `todoRow` nên cả hai card cùng hưởng.
3. **Tương phản** (sáng / tối, đo trên trình duyệt):

| | Card việc | Card Tiến độ | Cần |
|---|---|---|---|
| Chữ việc chưa làm (`--sub`) | 5,31 / 6,73 | 4,88 / 7,41 | 4,5 |
| Vòng đang làm (`--peri-t`) | 6,09 / 8,89 | 5,59 / 9,79 | 3 |
| Viền ô chưa làm (`--muted`, trên card đi kèm là `--sub`) | 3,57 / 4,83 | 4,88 / 7,41 | 3 |
| Dấu tick | 3,83 / 4,91 (sáng nay là 4,97, xem dưới) | 3,83 / 4,91 (4,97) | 3 |

   `--sub` có sẵn ở `.card.doc`, nay khai báo ở `html` để card việc dùng chung; không phải token của theme.
4. **Hiệu năng:** card Tiến độ chỉ vẽ lại khi có lượt mới, `todos` hoặc `status`; đo được 0 thay đổi trên card khi chữ đang chạy.

**Đã đo với Claude thật (24/12, Haiku 5.5, macOS):** sau khi rẽ nhánh, Claude Code không giữ danh sách mà lập danh sách mới, đánh số từ 1. Card nhánh hiện danh sách của card gốc cho tới khi Claude tạo việc mới; daemon thấy id trùng thì bỏ bản cũ, và card hiện đúng danh sách mới.

## Bổ sung (24/12, nhánh `fix/bon-viec-nho`)

- **Card việc thôi lặp danh sách khi card Tiến độ đang trên bàn:** chỉ còn một dòng "x/y việc" kèm tên việc đang làm (`todos` trong `src/card-view.js`, `progOut` trong `src/beside.js`). Khung mở rộng vẫn hiện đủ. Luật: docs/UI-SPEC.md mục 3, luật 10.
- **`mint-t` chế độ sáng: `#2E8A5C` → `#25764E`**, cùng sắc xanh, đậm hơn. Chế độ tối không đổi. Tương phản ở chế độ sáng:

| Chỗ dùng | Trước | Sau |
|---|---|---|
| Nhãn "Xong", dấu tick của việc và của bước chạy | 3,83 | 4,97 |
| "✓ k/k việc", dòng log ✓, số dòng thêm, dải "Bàn yên tĩnh" (nền trắng) | 4,28 | 5,56 |
| Dòng log ✓ trong khung log | 3,90 | 5,06 |
| Kết quả bước chạy, ô "A" (file thêm) trên nền trắng | 3,97 | 5,15 |
| Số dòng thêm · ô "A" trên card Thành quả | 3,93 · 3,72 | 5,11 · 4,83 |
| Chữ cái trên chấm tab màu `mint` | 3,57 | 4,63 |
