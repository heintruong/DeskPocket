# Thiết kế: hỏi đáp thường và điều khiển kiểu Claude Code

Ngày: 2026-12-21 · Trạng thái: **đã duyệt** (2026-12-21) · Plan: [2026-12-21-hoi-dap-thuong.md](2026-12-21-hoi-dap-thuong.md) · Giai đoạn: prototype giao diện (mọi thứ vẫn là mock)

## 1. Vì sao

Mockup hiện tại chỉ có một kịch bản: hỏi gì cũng ra "đọc devlog → 3 task". Nhìn vào, DeskPocket giống một nền tảng quản lý task.

Thực tế chủ dự án dùng Claude cho mọi việc. Ví dụ là chính lúc dựng dự án này: phân tích ý tưởng, lên kế hoạch, bảo Claude tạo thư mục rồi dời file và session vào đó. Phần lớn là trò chuyện, suy nghĩ và thao tác file, không có ticket nào.

Mục tiêu của DeskPocket là **trực quan hóa các session làm việc với Claude thành card**: chuyên nghiệp, tạo hứng thú làm việc, không phục vụ riêng Jira hay devlog.

## 2. Mục tiêu, ngoài phạm vi, điều cấm

**Mục tiêu**
- Câu hỏi thường ra **card trả lời**, không bị ép thành dáng ticket.
- Điều khiển được khoảng **90% những gì Claude Code chỉnh được**: model, chế độ quyền, effort, dừng, slash command, `@file`, đính kèm ảnh, câu hỏi lựa chọn, plan mode, todo, nén ngữ cảnh.
- Devlog → task vẫn còn, nhưng chỉ là **một kịch bản**, không còn là mặc định.

**Ngoài phạm vi lần này**
- Nhiều agent có vai và skill riêng, tự phân việc. Chủ dự án thấy hay nhưng để sau. Hiện chỉ có **một agent**; nhân vật trên card là để vui và báo hiệu, không phải người được giao.
- Nối Claude thật, lưu bàn làm việc, tab tài khoản.
- Ý nghĩa thật của card ↔ session: resume hay fork, `/clear` hay "quay lại lượt trước" làm gì với session. Vẫn chưa quyết (AGENTS.md mục 6). Ở đây chỉ làm giao diện, hành vi để mock.
- Gom hoặc thu gọn cây khi dài. Chủ dự án chấp nhận cây dài như hiện tại.

**Điều cấm (chạy được vẫn coi là hỏng)**
- Câu trả lời dạng chữ trông như hàng phụ, kém đẹp hơn card task.
- Mỗi lần Claude hỏi hoặc xin quyền lại nở thêm một node, làm cây rối vì thao tác chứ không vì công việc.
- Phá ranh giới kiến trúc (AGENTS.md mục 3): giao diện biết về devlog, màu viết cứng, hiệu ứng gắn thẳng vào card.

## 3. Những gì chủ dự án đã quyết

1. **Dáng card giữ như hiện tại.** Bỏ phần chỉ có nghĩa với task được phân công: người được giao và mã ticket thành **tùy chọn**.
2. **Bàn vẫn là cái cây như hiện tại**, việc nhiều thì rất dài.
3. **Điều khiển kiểu "chung làm mặc định, card ghi đè khi cần"** (phương án C ở mockup): thanh trên cùng đặt mặc định; card nào cần thì đổi riêng.
4. **Card trả lời kiểu "tóm tắt, kết quả nở thành card con"** (phương án C). Chủ dự án thấy phương án B (đọc được ngay trên card) cũng ổn, chọn **thử C trước**.
5. **Cái gì cần người dùng bấm để quyết định thì nằm ngay trên card nơi nó có tác dụng, không tách node riêng.** Gồm xin quyền, câu hỏi lựa chọn, duyệt kế hoạch, các bước đang chạy.
6. **Kết quả Claude làm ra, ví dụ báo cáo file đã sửa kèm diff, là card con riêng.**
7. **Không có nút hành động cố định.** Commit/Open PR/Deploy hiện đang gắn cứng trên card report: bỏ đi. Cuối mỗi lượt, Claude tự đề xuất bước tiếp theo bằng **một câu hỏi kèm 1–3 nút**, giống ô "bước tiếp theo" của Claude Code. Nút nào hiện là do Claude chọn theo ngữ cảnh; lượt không có gì cần quyết thì không có nút.
8. **Gõ vào card câu hỏi gốc thì mở nhánh mới**: một card `reply` mới dưới card gốc, nhánh cũ giữ nguyên. Kịch bản devlog giữ cách hiện tại (bản sửa, "+N").
9. **Chọn nhiều card để dời** (4.10).
10. **Xóa card cha vẫn xóa cả nhánh**, nhưng nhánh biến mất **lần lượt từ cha tới con như dây cháy thuốc nổ** (4.11).

## 4. Thiết kế

### 4.1 Loại card

| Loại | Thay đổi |
|---|---|
| `root` | Giữ. Dòng meta hiện tóm tắt chung, ví dụ "đã trả lời" hoặc "3 task", thay cho câu cố định "đang đọc devlog…". Chữ khi bận do backend đặt (xem 4.6). Gõ vào card gốc thì backend mở **nhánh mới**: một `reply` mới dưới card gốc (kịch bản devlog giữ cách hiện tại) |
| **`reply`** (mới) | Câu trả lời của Claude. Hiện: `title` (Claude đặt), `summary` 2–3 dòng, chip "🔧 N tool" (đếm từ `logs`), chip model khi card đang ghi đè, vùng quyết định (4.2), bước tiếp theo (4.2), ô gõ. Nút ⤢ mở rộng: toàn bộ câu trả lời `body` (markdown) và từng lần gọi tool. Gõ vào card thì backend nở **card `reply` mới** nối sau; luật chỉ đọc giữ nguyên |
| `task` | Giữ cho kịch bản devlog. `ref` và `assignee` thành tùy chọn; thiếu thì không hiện chip mã và avatar |
| `report` | Giữ, vẫn là card con. **Bỏ 3 nút Commit/Open PR/Deploy cố định**, cả ở card mở rộng; thay bằng bước tiếp theo do Claude đề xuất (4.2). Khi người dùng bấm, việc chạy theo bước (commit, PR…) hiện **ngay trên card** (dạng "các bước chạy"), không nở card `action` |
| `perm` | **Bỏ khỏi bàn.** Xin quyền hiện ngay trên card đang chạy |
| `action` | **Bỏ khỏi bàn.** Các bước chạy hiện ngay trên card được bấm |
| `note` | Giữ nguyên |

Card nối từ card trả lời: `reply` (lượt tiếp theo), `report` (kết quả có diff). Card `task` chỉ nối từ `root` trong kịch bản devlog.

### 4.2 Vùng quyết định ngay trên card

Mọi card có thể có **một** vùng quyết định đang mở, nằm giữa phần nội dung và ô gõ. Khi vùng này mở:
- card ở trạng thái `wait`;
- ô gõ thay bằng chữ "Đang chờ bạn…";
- đóng card thì coi như từ chối hoặc hủy (giống luật đóng `perm` hiện nay).

Có 4 dạng:

| Dạng | Hiện | Kết quả trả về backend |
|---|---|---|
| Xin quyền | công cụ + lệnh (`code`), nút Cho phép / Từ chối | `true` / `false` |
| Câu hỏi lựa chọn | câu hỏi, 2–4 lựa chọn (nhãn + mô tả ngắn), có thể chọn nhiều, thêm một ô "Khác…" để gõ | nhãn đã chọn, hoặc chữ gõ |
| Duyệt kế hoạch | kế hoạch (markdown, cuộn được nếu dài), nút **Duyệt · tự nhận sửa file**, **Duyệt · hỏi từng lần** và **Sửa** (mở ô gõ góp ý). Như Claude Code: duyệt là rời Plan mode, giao diện tự đặt chế độ của card theo nút đã bấm | `{ ok: true }` hoặc `{ ok: false, note }` |
| Các bước chạy | nhãn, danh sách bước với dấu tích, thanh tiến độ, kết quả khi xong (như card `action` hiện nay) | không cần trả lời |

Dạng "các bước chạy" không chờ người dùng, nên card ở `working` chứ không phải `wait`.

**Bước tiếp theo** (khác 4 dạng trên vì không chặn Claude giữa chừng): khi một lượt xong, Claude có thể để lại một câu hỏi ngắn kèm 1–3 nút, nút đầu là đề xuất của Claude (nổi bật). Card vẫn ở `done`, ô gõ vẫn mở. Bấm nút thì gửi chữ của nút như một prompt bình thường (`backend.prompt`), áp dụng đủ luật chỉ đọc. Người dùng gõ prompt khác thì bước tiếp theo biến mất. Thay cho các nút Commit/Open PR/Deploy cố định.

### 4.3 Thứ Claude đang làm hiện trên card

- **Todo**: danh sách việc kèm dấu tích, hiện trên card đang `working`. Xong hết thì gọn lại thành một dòng "✓ 4/4 việc".
- **Log tool**: giữ như hiện nay (6 dòng cuối).
- **Dừng**: card đang `working` có nút "■ Dừng" ngay trong vùng chữ bận. Bấm thì gọi backend dừng; card về `done` hoặc `error`, kèm dòng log "✕ Đã dừng".
- **Lỗi**: thêm trạng thái `error` bằng `defineState` (token màu `rose` có sẵn). Card hiện thông báo lỗi và nút "Thử lại". Thử lại chạy lại **ngay trên card lỗi** (gọi `backend.retry`), không nở card mới.

### 4.4 Điều khiển

**Thanh trên cùng** (thay huy hiệu "Opus 5.5" cố định):
- 3 chip mặc định, mỗi chip mở một menu nhỏ:
  - **model**: Opus 5.5 · Sonnet 5.5 · Haiku 5.5;
  - **chế độ quyền**: Hỏi từng lần · Tự nhận sửa file · Plan mode · Bỏ qua quyền (có cảnh báo);
  - **effort**: Thấp · Vừa · Cao · Rất cao.
- Vòng ngữ cảnh (42%) giữ nguyên.

**Ghi đè trên card:**
- Ở hàng ô gõ có một chip model nhỏ: màu nhạt khi card đang theo mặc định, màu accent khi card ghi đè.
- Bấm chip thì mở bảng ba mục như trên, áp cho card đó.
- **Chủ dự án quyết:** thanh trên cùng chỉ áp cho **card tạo thủ công** (card gốc từ ô soạn). Card tạo từ một card trước đó **chép cấu hình của card cha lúc được tạo**. Đổi thanh trên cùng không ảnh hưởng card đã có.
- Mỗi card giữ một bản cấu hình đầy đủ `cfg = {model, mode, effort}`; đổi trên card thì chỉ card đó và các card con tạo sau nó nhận.
- Chip model màu accent khi model của card khác card cha (card gốc: khác thanh trên cùng lúc tạo), màu nhạt khi giống.

**Ô gõ** (ô soạn và ô gõ trên card, cùng một cơ chế):
- `/` mở menu lệnh (lọc theo chữ gõ): `/model`, `/compact`, `/clear`, `/plan`, `/rewind`, cộng vài lệnh skill giả từ mock.
- `@` mở danh sách file (giả từ mock); chọn thì chèn `@đường/dẫn`.
- 📎 chọn ảnh bằng `<input type=file>`; ảnh hiện thành chip có tên file. Chưa gửi đi đâu.

**Hành vi lệnh trong mock:**
- `/model`: mở bảng ghi đè của card.
- `/plan`: đặt chế độ Plan cho card.
- `/compact`: thêm dòng log "✓ Đã nén ngữ cảnh" và hạ vòng ngữ cảnh.
- `/clear`, `/rewind`: chỉ hiện toast "chưa quyết: phụ thuộc card ↔ session". Chưa quyết nên không giả lập hành vi.

### 4.5 Cấu hình đi tới backend

Giao diện giữ cấu hình; backend chỉ đọc:

```js
backend.ask(text, desk, cfg)          // cfg = { model, mode, effort, files: ['@…'], images: [tên] }
backend.prompt(card, text, desk, cfg) // cfg của chính card (đã chép từ card cha lúc tạo, có thể đã đổi)
backend.stop(card, desk)              // mới: người dùng bấm Dừng
backend.retry(card, desk, cfg)        // mới: Thử lại trên card lỗi, chạy lại tại chỗ
```

Lệnh `/…` do giao diện xử lý (4.4), không gửi xuống backend.

### 4.6 `desk` API: thêm và đổi

| Hàm | Thay đổi |
|---|---|
| `desk.permission(card, {tool, command}) → Promise<boolean>` | Giữ chữ ký. Hiện vùng quyết định trên **chính `card`**, không tạo card `perm` |
| `desk.choose(card, {question, options:[{label, hint?}], multi?}) → Promise<string│string[]│null>` | Mới. `null` khi card bị đóng |
| `desk.approve(card, {plan}) → Promise<{ok, note?}>` | Mới. `plan` là markdown. Đóng card thì trả `{ok:false}` |
| `desk.run(card, {label, steps}) → { step(i), done(result) }` | Mới, thay cho việc tạo card `action` |
| `desk.update(card, {todos:[{t, done}]})` | Trường mới, hiển thị như 4.3 |
| `desk.update(card, {next:{ask, actions:[{label, prompt?}]}})` | Trường mới: bước tiếp theo (4.2). `prompt` mặc định bằng `label`. `next: null` để xóa |
| `desk.update(card, {busy: 'đọc devlog…'})` | Tùy chọn: chữ khi bận riêng của card, ưu tiên hơn chữ mặc định của trạng thái |

Hàm nào cũng an toàn khi card đã bị đóng, như hiện nay.

### 4.7 Markdown

`body` và `plan` là markdown. Cần một bộ hiển thị **nhỏ, tự viết, không thư viện**: tiêu đề, danh sách, đậm/nghiêng, `code`, khối code. **Escape mọi thứ trước rồi mới định dạng.** Đây là logic thuần, nên kèm một bài kiểm tra nhỏ chạy được bằng `node` (AGENTS.md mục 4).

### 4.8 Kịch bản mock

Chọn theo chữ trong câu hỏi; không khớp gì thì dùng kịch bản 1.

1. **Hỏi đáp thường** (mặc định):
   - root `working` ("đang nghĩ…") → card `reply` `working`, log 2–3 tool → `done`, có tiêu đề và tóm tắt.
   - Ví dụ phân tích ý tưởng: giữa chừng hỏi lựa chọn bằng `desk.choose` ("Ưu tiên hướng nào?"), chọn xong thì viết tiếp.
2. **Thao tác file** ("tạo", "dời", "sửa", "đổi tên"…):
   - `reply` có todo chạy dần → xin quyền ngay trên card (`Bash: mkdir … && mv …`) → card con `report` (danh sách file đã dời, diff).
   - Ở chế độ "Tự nhận sửa file" thì bỏ bước xin quyền với lệnh sửa file.
3. **Kế hoạch** (chế độ Plan, hoặc có "kế hoạch"/"plan"):
   - `reply` trình kế hoạch → `desk.approve`. Duyệt thì làm như kịch bản 2. Sửa thì viết lại kế hoạch trên cùng card, có dòng "Bản #2".
4. **Devlog** ("devlog", "task", "ticket", "việc của tôi"…): luồng hiện tại, có một task không có người được giao.

Bước tiếp theo trong mock: sau report đề xuất "Commit thay đổi này?" [Commit] [Mở PR]; sau commit đề xuất "Deploy lên staging?" [Deploy]; câu trả lời phân tích đề xuất "Lên kế hoạch luôn?" [Lên kế hoạch]. Lượt không có gì để quyết thì không có nút.
5. **Lỗi**: kịch bản 2 khi người dùng từ chối quyền thì chuyển `error` ("Không dời được file: bạn đã từ chối"), có Thử lại.

Placeholder ô soạn đổi từ câu devlog sang câu chung, ví dụ "Hỏi hay nhờ Claude làm gì đó…".

### 4.9 Card mở rộng (⤢) cho `reply`

- Cột chính: dòng thời gian gồm câu bạn hỏi, câu trả lời markdown đầy đủ, các lần gọi tool, quyết định bạn đã chọn ("Bạn đã cho phép: `mv …`").
- Cột phụ: tab **Todo** và **Tool**.
- Card chỉ đọc mở rộng vẫn xem được, không gõ được (như hiện nay).

### 4.10 Chọn nhiều card để dời

- **⌘ hoặc Ctrl + bấm** vào card: thêm hoặc bỏ card đó khỏi nhóm chọn.
- **Shift + kéo trên nền trống**: quét khung chọn. Card chạm khung là được chọn. Kéo nền không giữ phím thì vẫn là di chuyển bàn.
- Kéo một card đang được chọn thì cả nhóm đi theo. Kéo card chưa được chọn thì chỉ card đó đi, và nhóm chọn bị bỏ.
- `Esc` hoặc bấm nền trống thì bỏ chọn.
- Card được chọn có viền màu `--accent`.
- Chỉ dời. Xóa hay làm gì khác với cả nhóm thì để sau.

### 4.11 Xóa nhánh kiểu dây cháy

Luật không đổi: đóng card là đóng cả nhánh. Riêng phần hình ảnh thì nhánh không biến mất cùng lúc nữa:

1. Card bị xóa chạy `disappear` của phong cách đang chọn, như hiện nay.
2. Từ cổng phải của nó, một **tia lửa** chạy dọc đường nối tới từng card con. Phần dây phía sau tia lửa cháy mất. Các nhánh anh em cháy song song.
3. Tia lửa chạm card con thì card con chạy `disappear`, rồi lửa cháy tiếp xuống con của nó.

Chi tiết:
- **Về logic, cả nhánh bị gỡ ngay lập tức:** `desk.alive` trả `false` cho mọi card trong nhánh từ đầu, backend dừng như cũ, luật mở khóa card cha chạy ngay. Chỉ phần nhìn là chạy dần. Card đang cháy không bấm, kéo hay gõ được.
- **Thời lượng:** mỗi đoạn dây khoảng 350ms. Nhánh sâu thì rút ngắn, để cả nhánh xong trong khoảng 2,5 giây (tối thiểu 150ms một đoạn).
- **Âm thanh:** thêm sự kiện âm thanh `fuse` (tiếng xèo ngắn) cho mọi gói âm thanh. Mỗi tầng chỉ phát một tiếng `disappear`, kể cả khi có nhiều card anh em biến mất cùng lúc.
- **Đi qua `life`** như mọi hiệu ứng vòng đời: `life.fuse(edgeEl, ms) → Promise`. `life` có sẵn cách vẽ mặc định (tia lửa màu `--butter`, quầng `--peach`, chỉ dùng token). Phong cách **có thể** tự vẽ lại bằng hàm `fuse` riêng, không bắt buộc.
- **Giảm chuyển động** (`prefers-reduced-motion`): không có tia lửa, cả nhánh biến mất cùng lúc như hiện nay.
- Backend đóng card bằng `desk.close` cũng cháy như vậy.

## 5. Ràng buộc

- Không thư viện, không bước build, không `node_modules`.
- CSS chỉ dùng token. Thêm token thì cập nhật `REQUIRED_TOKENS` trong `scripts/check.mjs` và `docs/THEMES.md`.
- Trạng thái mới chỉ qua `defineState` trong `src/life.js`; hiệu ứng vòng đời đi qua `life`.
- `src/mock.js` chỉ chạm bàn qua `desk`.
- Cập nhật `docs/UI-SPEC.md` trong cùng lần thay đổi:
  - mục 2: bảng loại card, trạng thái `error`;
  - mục 3: luật 4 với vùng quyết định;
  - mục 4: thanh điều khiển, `/`, `@`;
  - mục 5–6: API mới, `cfg`, `stop`;
  - mục 7: gạch các loại card đã có; ghi `/clear`, `/rewind` vẫn chưa quyết.

## 6. Quyết định của người viết (chủ dự án xem lại khi đọc)

- Quy tắc chép cấu hình (chủ dự án nói về model) áp cho cả ba mục: model, chế độ, effort.
- Duyệt kế hoạch có hai nút theo chế độ sẽ dùng tiếp, như Claude Code.
- Thử lại chạy tại chỗ trên card lỗi, thêm `backend.retry`.
- Bấm một bước tiếp theo như gửi một prompt bình thường; với card report, việc chạy theo bước hiện ngay trên card.
- Khi người dùng gõ prompt hoặc bấm nút khác, bước tiếp theo cũ biến mất.
- Thêm trạng thái `error` màu `rose`, nút Thử lại.
- Danh sách model, chế độ, effort, lệnh `/` như 4.4. Cấu hình mặc định lưu cùng cài đặt người dùng hiện có (`look.js`); không lưu bố cục bàn.
- Dây cháy: thời lượng, tiếng `fuse`, màu tia lửa, `life.fuse` là điểm tùy chọn cho phong cách (4.11).
- Chọn nhiều: Shift + kéo nền để quét khung (kéo nền thường vẫn là di chuyển bàn).
- `/clear` và `/rewind` chỉ có trong menu, bấm hiện toast, vì phụ thuộc card ↔ session chưa quyết.
- Chip model luôn có ở hàng ô gõ (nhạt khi theo mặc định) để có chỗ bấm ghi đè. Mockup C chỉ hiện chip khi đã ghi đè.

## 7. Để người làm tự quyết

Bố cục và khoảng cách chi tiết của vùng quyết định, menu `/` và `@`, bảng ghi đè. Chữ trong kịch bản mock. Cách tách file (ví dụ `src/md.js` cho markdown). Bước dọn code của `perm` và `action` cũ.

## 8. Xong khi

- `node scripts/check.mjs` hợp lệ; bài kiểm tra markdown chạy qua.
- Đã chạy trên trình duyệt cả 5 kịch bản ở 4.8, cộng Dừng, ghi đè model trên card, `/` và `@`. Console không lỗi.
- Đã xem cả chế độ sáng và tối.
- Báo rõ cái chưa kiểm tra được (âm thanh, thiết bị cảm ứng).
