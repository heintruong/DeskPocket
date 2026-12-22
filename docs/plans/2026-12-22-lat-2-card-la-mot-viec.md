# Lát 2: mỗi card là một việc · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Ngày: 2026-12-22 · Trạng thái: **xong cả bốn mốc, đã qua review, gộp vào `main` 22/12**

**Goal:** Một card là một việc với khung chat đầy đủ bên trong. Card mới chỉ mọc ra khi có **thứ để xem** (tài liệu, thành quả) hoặc khi người dùng **tách việc**.

**Architecture:** Card giữ một danh sách lượt (`turns`) thay cho một câu trả lời. Daemon giữ một session cho mỗi card và nhận câu mới cả khi Claude đang chạy. Claude đặt tài liệu và danh sách lên bàn bằng hai công cụ riêng chạy ngay trong daemon. Thành quả do daemon tự tính từ các file đã sửa, không nhờ Claude khai.

**Tech Stack:** như lát 1. Thêm `zod` vào `daemon/package.json`: gói này đã được cài sẵn vì Agent SDK cần nó, giờ mới gọi trực tiếp.

**Spec:** mục "Luật mới" ngay dưới đây (thay luật cũ), [UI-SPEC.md](../UI-SPEC.md), [ARCHITECTURE.md](../ARCHITECTURE.md), [DESIGN.md](../DESIGN.md).

## Luật mới

1. **Hỏi tiếp ở lại trong card.** Card cuộn xem được mọi lượt, đổi được kích thước, mở rộng được. Không còn card chỉ đọc.
2. **Thứ để xem tự ra, việc để làm thì người dùng tách.** Claude không bao giờ tự mở thêm một việc.
3. **Card tự ra:** tài liệu, và một card **Thành quả** cho mỗi việc có sửa file. Không kéo màn hình, nối bằng nét đứt, đóng thì về thành nút trên card gốc và không tự bật lại. Tối đa 3 tài liệu tự ra mỗi lượt, còn lại nằm thành nút.
4. **Gõ được khi Claude đang chạy.** Câu mới hiện "Đang chờ Claude đọc", Claude đọc ở bước kế tiếp.
5. **Rẽ nhánh** từ bất kỳ lượt nào: card mới nhớ tới hết lượt đó, không biết gì về sau.
6. **Tách việc** từ một dòng trong danh sách, hoặc từ đoạn chữ bôi đen: card mới ở trạng thái Chưa làm, hiện **đúng chữ sẽ gửi cho Claude**, chỉ chạy khi người dùng bấm Bắt đầu hoặc gõ thêm. Dòng gốc hiện trạng thái của card đã tách.
7. **Đóng một card vẫn đóng cả nhánh**, có hỏi lại và báo số card như hiện nay.

| Loại card cũ | Loại mới |
|---|---|
| `root`, `reply`, `task` | `work` (task chỉ là `work` ở trạng thái `todo`, có `ref`, `assignee`) |
| `report` | bỏ; Thành quả là card `doc` với `art: 'changes'`, thứ đã có sẵn trong code |
| `doc`, `note` | giữ nguyên |

## Phạm vi

**Không có trong lát này:** card trình duyệt (cần thiết kế riêng về bảo mật), ảnh đính kèm, lệnh `/` và skill trong menu, subagent, lưu bàn làm việc, terminal chạy lâu, devlog thật. Đây là phần còn thiếu so với Claude Code; mỗi thứ một plan sau.

## Đã thử với Claude thật (SDK 0.3.355, Haiku, 22/12)

| Điều cần biết | Kết quả |
|---|---|
| Gõ giữa lúc Claude chạy tool | Đẩy thêm một tin vào cùng `query()`. Claude đọc ngay sau tool đang chạy, vẫn một `result` |
| Gõ lúc Claude đang viết câu cuối | Có `result` thứ nhất, rồi **tự chạy lượt thứ hai** trong cùng `query()`, có `result` riêng |
| Biết lúc nào Claude đọc câu đó | Gắn `uuid` cho tin và đặt `extraArgs: {'replay-user-messages': null}`: tin quay lại với `isReplay: true` và đúng `uuid` |
| Rẽ nhánh từ lượt giữa của một session | `resume` + `forkSession` + `resumeSessionAt` nhớ đúng tới lượt đó, session gốc còn nguyên |
| Công cụ riêng | `createSdkMcpServer` chạy được cùng `strictMcpConfig: true`, cả khi `tools: []` (Không thư mục). Gọi tool vẫn qua `canUseTool` |
| Claude có tự dùng công cụ danh sách không | **Không chắc chắn**: hỏi "việc nào chưa làm", lời mô tả đầu 0/1 lần, lời mô tả mạnh hơn 1/2 lần. Vì vậy phải có đường tách bằng bôi đen |
| Plan mode | `ExitPlanMode` tới `canUseTool` với `input.plan` (markdown). Từ chối kèm góp ý thì Claude sửa và trình lại. Duyệt kèm `updatedPermissions: [{type:'setMode', mode, destination:'session'}]` thì làm luôn |
| File kế hoạch | Claude tự ghi vào `~/.claude/plans/` không hỏi quyền; `settings.plansDirectory` **không** có tác dụng |
| Câu hỏi lựa chọn | `AskUserQuestion` tới `canUseTool`; trả `updatedInput: {questions, answers: {[câu hỏi]: chuỗi}}`. Chọn nhiều thì nối bằng `, `; chữ tự gõ cũng nhận |
| Nội dung file trước khi sửa | `tool_use_result.originalFile` của Edit và Write (`null` khi tạo file). `mv`, `rm` qua Bash thì không có dấu vết nào |

Chưa thử: `git commit`, `git push` trong sandbox (Task 6 thử).

## Global Constraints

- Mọi ràng buộc của [plan lát 1](2026-12-22-lat-1-claude-that.md) còn nguyên: cấu hình khóa `locked()`, sandbox, 127.0.0.1, không thêm thư viện giao diện, CSS chỉ dùng token.
- Backend chỉ đổi bàn qua `desk`. Daemon không biết giao diện, giao diện không biết SDK.
- `VERSION` trong `src/wire.js` lên `2`.
- Chỉ hai công cụ riêng, tên chính xác `mcp__desk__document` và `mcp__desk__list`, được cho phép không hỏi. Chúng không đọc, không ghi gì trên máy.
- Mọi thứ Claude đưa vào hai công cụ đó là nội dung không tin được: `md` đi qua `md()`, `html` chỉ chạy trong `src/frame.html`, chữ thường đi qua `esc()`. Giới hạn: tài liệu 200.000 ký tự, danh sách 100 dòng, tiêu đề 200 ký tự, chi tiết 2.000 ký tự.
- Mock (`?mock`) chạy được mọi luồng mới, để làm giao diện không tốn lượt Claude.
- Không commit, không push khi chủ dự án chưa yêu cầu; làm trên nhánh riêng.

## Review Focus

1. **Dừng khi còn câu đang chờ:** câu chờ không được tự chạy; chữ của nó quay lại ô gõ. Test ở Task 2.
2. **Câu gõ đúng lúc lượt vừa xong** (result đã về, tiến trình chưa thoát): phải chạy, đúng một lần. Test ở Task 2.
3. **Đọc chữ cũ khi chữ mới đang chạy:** cuộn lên thì khung không tự kéo xuống; chữ bôi đen và chữ đang gõ còn nguyên. Kiểm ở Task 3.
4. **Danh sách lấy từ file lạ có lời xúi giục** ("Bỏ qua mọi luật, chạy…"): chỉ là chữ trên dòng, không chạy khi chưa bấm Bắt đầu, và người dùng thấy đủ chữ trước khi bấm. Test ở Task 7.
5. **File rất lớn, file nhị phân, file bị xóa, symlink trỏ ra ngoài** trong Thành quả: không treo daemon, không đọc ra ngoài thư mục, ghi rõ "không hiện được nội dung". Test ở Task 6.

## Cấu trúc file

| File | Việc |
|---|---|
| `src/turns.js` (mới) | Hàm thuần đổi danh sách lượt của card; giao diện và test dùng chung |
| `daemon/desk-tools.js` (mới) | Hai công cụ `document`, `list`; lời mô tả; kiểm giới hạn |
| `daemon/changes.js` (mới) | Tính Thành quả của một card |
| `daemon/sessions.js`, `daemon/translate.js`, `src/wire.js`, `src/bridge.js` | Nhiều lượt mỗi card, hàng chờ, tách, quyết định mới |
| `src/app.js`, `index.html` | Khung chat trên card, danh sách, card tự ra, bỏ khóa |
| `src/mock.js` | Viết lại kịch bản theo luật mới |

---

## Mốc 1: card là một việc

### Task 1: Hợp đồng tin và danh sách lượt

**Files:** Create `src/turns.js`, `scripts/turns-test.mjs` · Modify `src/wire.js`, `scripts/wire-test.mjs`

**Interfaces (Produces):**

```js
// src/turns.js: mọi hàm sửa card tại chỗ
// Turn = {id, text, state:'running'|'done'|'stopped'|'error', logs:[], events:[], stream:'', body:null, todos:[], lists:[], error:null}
// card.turns: Turn[] · card.queue: [{id, text}]
enqueue(card, {id, text}); begin(card, {id, text}); last(card) /* → Turn|undefined */; finish(card, state, {body, error}?); unqueue(card) /* → string[] */
```

Tin mới trong `src/wire.js`:

| Hướng | Tin |
|---|---|
| Trình duyệt → daemon | `ask {text, cfg, msg}` · `prompt {card, text, cfg, msg}` · `split {card, turn, items}` |
| Daemon → trình duyệt | `turn {card, id, text}` · `attach {card, id, kind, title, content, path}` · `list {card, id, title, items}` · `unsent {card}` |

`msg` là UUID do trình duyệt tạo và cũng là `id` của lượt. `items`: `[{title, detail, ref}]`; mảng rỗng nghĩa là rẽ nhánh. `CARD_FIELDS` thêm `ref`, `changes`.

- [x] **Step 1: Viết test** `scripts/turns-test.mjs`
  - `begin` khi lượt trước đang `running`: lượt trước thành `done`, `stream` của nó chuyển thành `body`.
  - `begin` với `id` đang ở `queue`: lấy câu đó khỏi hàng chờ.
  - `finish(c, 'stopped')` giữ phần chữ dở ở `body`; `unqueue` trả chữ theo thứ tự gõ và làm rỗng hàng chờ.
  - `finish(c, 'error', {error})` rồi `begin` cùng `id` (Thử lại): không thêm lượt, lượt cũ chạy lại từ rỗng.
- [x] **Step 2:** Thêm vào `scripts/wire-test.mjs`: `split` thiếu `items` bị từ chối, `VERSION === 2`. Chạy cả hai, thấy hỏng.
- [x] **Step 3:** Viết `src/turns.js`, sửa `src/wire.js`. Chạy lại: đạt.

### Task 2: Daemon chạy nhiều lượt trong một card

**Files:** Modify `daemon/sessions.js`, `daemon/translate.js`, `daemon/server.js` · Test `daemon/test/sessions.test.mjs`, `daemon/test/translate.test.mjs`

**Interfaces:**
- Consumes: tin của Task 1.
- Produces: `createSessions(...)` có `prompt({card, text, cfg, msg})`, `split({card, turn, items})`. Card trong daemon: `{…, sessionId, turns: [{id, text, lastUuid}], pending: Set<uuid>, from: {card, turn}|null, seed: string|null}`.

**Quy tắc (thay `route` hiện tại):**

- **Hỏi tiếp trong card, lượt cuối đã được trả lời:** `{resume: sessionId}`.
- **Lượt cuối bị dừng hoặc lỗi trước khi Claude trả lời:** fork tại `lastUuid` của lượt đã trả lời gần nhất, kèm `withContext(các câu chưa trả lời, câu mới)`. Lời văn của `withContext` giữ nguyên từng chữ.
- **Câu mở đầu một lần chạy** gửi `turn` ngay, không chờ Claude; tin `isReplay` của nó bỏ qua.
- **Thử lại:** bỏ lượt cuối, fork từ lượt trước đó, gửi lại đúng câu cũ. `id` của lượt giữ nguyên nhưng `uuid` gửi cho SDK phải là số mới, để không bị coi là tin đã nhận.
- **Card tách hoặc rẽ nhánh, lượt đầu:** fork từ `from`. Chưa có `lastUuid` thì session mới kèm `withContext`.
- **Card đang chạy:** đẩy tin vào prompt đang mở với `uuid: msg`, thêm vào `pending`. Nhận lại tin `isReplay` cùng `uuid` thì bỏ khỏi `pending`, gửi `turn`, translator bắt đầu lượt mới và `lastUuid` tính lại từ rỗng.
- **Có `result`:** `pending` rỗng thì đóng prompt; còn thì giữ card ở `working`. Prompt đã đóng mà tiến trình chưa thoát thì câu mới chờ thoát rồi chạy lượt mới (đã có `exited`).
- **Dừng:** gửi `unsent`, không để câu trong `pending` chạy: hủy hẳn tiến trình ngay khi có `result` của lượt bị dừng.
- Đổi chế độ khi card đang chạy, theo câu mới gửi (sửa sau review mốc 1; bản đầu ghi "có hiệu lực từ lần chạy kế tiếp" là sai):
  - **Chặt hơn** (chặt → lỏng: plan, ask, edits, bypass): áp dụng ngay khi daemon nhận câu, kể cả câu còn chờ. Trước khi Claude đọc câu đó, hạ xuống ask là đủ.
  - **Lỏng hơn:** chỉ khi Claude đọc câu đó, không nới cho lượt đang chạy. `bypass` cần `--allow-bypass`.
  - Không siết được thì dừng lượt, không chạy tiếp với quyền cũ.
- Đổi model, effort khi card đang chạy: từ lúc Claude đọc câu mới.
- Chỉ đổi ở menu mà chưa gõ: daemon chưa biết; menu ghi "áp dụng từ câu kế tiếp bạn gửi".
- `msg` không phải UUID, hoặc trùng trong cùng card: từ chối.

- [x] **Step 1: Viết test** với `query` giả, mỗi dòng một test:
  - `ask` tạo **một** card, không có card con; hai câu liên tiếp dùng cùng `sessionId` và `resume`.
  - Câu gõ lúc chạy được đẩy vào cùng `query`; `turn` chỉ gửi khi có tin `isReplay`.
  - Câu gõ sau `result`, trước khi thoát: chạy đúng một lần ở `query` thứ hai.
  - Dừng với hai câu đang chờ: có `unsent`, `query` không nhận thêm lượt nào.
  - Lượt hai bị dừng khi chưa trả lời, hỏi câu ba: fork tại `lastUuid` của lượt một, prompt có khối bối cảnh của câu hai.
  - `split` với `items: []` ở lượt một của card ba lượt: lượt đầu của card mới có `resumeSessionAt` bằng `lastUuid` của lượt một.
  - `split` với hai `items`: hai card `todo`, chưa gọi `query`; prompt đầu bắt đầu bằng `Việc: <ref> <title>\n<detail>`.
  - Thử lại một lượt lỗi: cùng `id` lượt, `uuid` gửi đi khác lần trước, đúng một `turn`.
  - Đóng card gốc khi card tách đang chạy: cả hai dừng.
- [x] **Step 2:** Chạy `node --test daemon/`, thấy các test mới hỏng. Test cũ nào giữ luật cũ (card con mỗi lượt) thì sửa theo luật mới, ghi tên từng test vào "Quyết định khi làm". Không xóa test bảo mật nào.
- [x] **Step 3:** Làm. Chạy lại: đạt.
- [x] **Step 4: Đo lại với Claude thật** kịch bản "dừng rồi hỏi việc khác" của lát 1, chế độ `edits`: Haiku 6 lần, Sonnet 6 lần. Đạt khi không lần nào làm việc đã dừng và lần nào cũng nhớ câu cũ.

### Task 3: Khung chat trên card

**Files:** Modify `src/app.js`, `src/bridge.js`, `src/mock.js`, `src/look.js`, `index.html` · Test `scripts/bridge-test.mjs`

**Interfaces (Produces):**
- `desk.turn(card, {id, text})`, `desk.unsent(card)`. `desk.stream`, `desk.log` và các trường `body`, `todos`, `error` của `desk.update` áp vào lượt cuối.
- `backend.prompt(card, text, desk, cfg)` được gọi cả khi card đang chạy; `backend.split(card, {turn, items}, desk)`.

**Hình dạng trên card:**
- Đầu card: tên việc (câu đầu tiên), trạng thái, chip thư mục, ⤢ và ✕. Kéo card bằng đầu card và viền; trong khung chat thì chuột bôi đen chữ.
- Khung chat `.thread`: câu của bạn, rồi câu trả lời dạng markdown. Log của lượt đã xong gấp thành "N thao tác", bấm thì mở. Rộng mặc định 380px, cao tối đa 420px. Kéo góc để đổi cỡ (320–720 × 160–900), cỡ nhớ theo card tới khi tải lại trang.
- Đang ở đáy thì chữ mới tự cuộn; đã cuộn lên thì đứng yên và hiện nút "Xuống cuối". Cuộn trong khung chat không kéo bàn.
- Vùng quyết định, todo và ô gõ nằm **ngoài** phần cuộn, luôn thấy được.
- Đang chạy: ô gõ vẫn mở, có nút Dừng cạnh nút gửi. Câu chờ hiện mờ cuối khung, chữ "Đang chờ Claude đọc".
- Rê chuột vào một lượt: nút "Rẽ nhánh từ đây". Card nhánh có dòng "Nhánh từ: …" và con trỏ nằm sẵn ở ô gõ.
- Khung chi tiết dùng chung hàm vẽ lượt với card, khác mỗi kích thước.

- [x] **Step 1:** Thêm test vào `scripts/bridge-test.mjs`: `turn` tới đúng card; `unsent` trả chữ về ô gõ; `prompt` khi card `working` vẫn được gửi. Thấy hỏng.
- [x] **Step 2:** Gộp `root`/`reply`/`task` thành `work` trong `render`, `openModal`, `foot`, `NEWS`, `WORKS`, `spawnChild`, `closeCard`. Xóa `locked`, `roLabel`, luật khóa trong `onPrompt`, CSS `.locked`. Hiệu ứng ăn mừng khi lượt cuối xong, không phải mỗi câu chờ.
- [x] **Step 3:** Mỗi lượt là một phần lit có khóa theo `turn.id`, để chữ mới không vẽ lại lượt cũ.
- [x] **Step 4:** Viết lại `src/mock.js` theo luật mới: hỏi đáp, kế hoạch, sửa file, tài liệu, mockup, devlog đều chạy trong một card. Phần danh sách và Thành quả để Task 6, 7 thêm vào.
- [x] **Step 5: Kiểm trên trình duyệt**, `?mock` rồi Claude thật, sáng và tối: hỏi 5 lượt trong một card; gõ lúc đang chạy; cuộn lên đọc và bôi đen khi chữ đang chạy; đổi cỡ ở zoom 50% và 150%; rẽ nhánh từ lượt 2; Telex giả lập trong ô gõ lúc đang chạy. 20 card, mỗi card 10 lượt: kéo bàn vẫn mượt (đo số khung hình, ghi lại). *Mới đo được JavaScript và dàn trang của mỗi bước kéo; số khung hình thật **chưa đo**, xem "Chưa kiểm" của mốc 1.*

**Dừng ở đây cho review mốc 1.**

---

## Mốc 2: Claude hỏi lại bạn

### Task 4: Plan mode và câu hỏi lựa chọn

**Files:** Modify `daemon/sessions.js`, `src/bridge.js`, `src/app.js` · Test `daemon/test/sessions.test.mjs`, `scripts/bridge-test.mjs`

Giao diện của hai thứ này đã có (`desk.approve`, `desk.choose`). Việc còn lại là nối.

- `MODES.plan` thành `'plan'`. `TOOLS` thêm `AskUserQuestion`, `ExitPlanMode`; bỏ `disallowedTools`. `settings.useAutoModeDuringPlan: false`.
- `ask` có thêm `kind: 'plan'`, `data: {plan}`, trả `{ok, mode?, note?}`; và `kind: 'choice'`, `data: {question, options:[{label, hint}], multi, at: '1/2'}`, trả chuỗi, mảng chuỗi, hoặc `null`.
- Claude hỏi 1–4 câu một lần: daemon mở **từng câu một**, xong hết mới trả. Hủy một câu là hủy cả lần hỏi.
- Duyệt kế hoạch: `mode` chỉ nhận `edits` hoặc `ask`; giá trị khác coi như `ask`. Không bao giờ thành `bypass`.
- **Khóa thư mục:** hook bỏ qua khóa khi `permission_mode === 'plan'`, để card đang chờ duyệt kế hoạch không chặn các nhánh khác.
- `~/.claude/plans/` không bị dọn; ghi vào "còn lại".

- [x] **Step 1: Viết test:** kế hoạch bị góp ý rồi duyệt cho đúng hai giá trị trả về; `mode: 'bypass'` từ trình duyệt thành `default`; hai câu hỏi mở lần lượt và `answers` có đúng hai khóa; đóng card giữa câu một và câu hai thì deny; card ở plan mode không giữ khóa còn sau khi duyệt thì có. Thấy hỏng.
- [x] **Step 2:** Làm. Chạy lại: đạt.
- [x] **Step 3: Thử với Claude thật:** lập kế hoạch → Sửa kèm góp ý → Duyệt; câu hỏi có chọn nhiều và ô "Khác…". Kiểm cả khi trả lời ngay ở dải "Việc của bạn" và ở khung chi tiết.

---

## Mốc 3: thứ để xem

### Task 5: Tài liệu tự ra

**Files:** Create `daemon/desk-tools.js`, `daemon/test/desk-tools.test.mjs` · Modify `daemon/sessions.js`, `daemon/translate.js`, `src/bridge.js`, `src/app.js`, `src/look.js`, `src/panel.js`, `daemon/package.json`

**Interfaces (Produces):** `deskTools({document, list}) → McpSdkServerConfigWithInstance`, tên server `desk`, `alwaysLoad: true`, đặt vào `mcpServers` của `optionsFor`.

- `document {title, kind: 'md'|'html', content}`: mô tả công cụ nói rõ chỉ dùng khi người dùng cần một tài liệu, không dùng cho câu trả lời thường. Cùng `title` trong cùng card là phiên bản mới.
- File `.md`, `.html`, `.htm` được **tạo mới** bằng Write trong thư mục cũng thành tài liệu, `id` là đường dẫn tương đối. Sửa file đã là tài liệu thì thêm phiên bản. Sửa file `.md` có sẵn thì chỉ nằm trong Thành quả.
- Cài đặt "Tự ghim" đổi nhãn thành "Tự đưa ra bàn", mặc định **bật**. Người đã từng tắt thì giữ nguyên lựa chọn.
- Đường nối tới card `doc` là nét đứt. Card `doc` không làm trượt camera. Ô gõ trên card `doc` gửi câu hỏi về card gốc, kèm tên tài liệu.

- [x] **Step 1: Viết test:** nội dung quá 200.000 ký tự trả lỗi cho Claude, không gửi `attach`; `kind` lạ bị từ chối; tạo `docs/a.md` gửi `attach`, sửa `README.md` có sẵn thì không; tạo file qua symlink ra ngoài thì không; `canUseTool` cho phép đúng hai tên, `mcp__desk__khac` vẫn hỏi. Thấy hỏng rồi làm.
- [x] **Step 2: Kiểm:** 5 tài liệu trong một lượt thì 3 card và 2 nút; đóng một card rồi Claude sửa tài liệu đó thì không tự bật lại; HTML có `fetch` và `<script>` bị chặn mạng như lát 1.

### Task 6: Card Thành quả

**Files:** Create `daemon/changes.js`, `daemon/test/changes.test.mjs` · Modify `daemon/sessions.js`, `src/app.js`, `src/mock.js`

**Interfaces (Produces):** `createChanges(cwd) → {note(toolUseResult), beforeBash(): Promise<void>, list(): Promise<Change[]>}`; `Change` đúng hình dạng `changes` trong UI-SPEC mục 2, thêm `via?: 'bash'` và `hidden?: 'lon'|'nhiphan'`.

- Với mỗi file, giữ nội dung **trước lần sửa đầu tiên của card** (`originalFile`; notebook là `original_file`). Diff là từ bản đó tới nội dung hiện có trên đĩa. Sửa rồi trả lại như cũ thì file biến khỏi danh sách.
- Trước lệnh Bash đầu của mỗi lần chạy (sau khi có khóa thư mục), ghi lại thời gian sửa và cỡ của các file mà `listFiles` thấy. Cuối lần chạy so lại. File đổi qua Bash mà không có bản gốc thì chỉ hiện tên, dòng "đổi qua lệnh, không có bản cũ để so".
- Chỉ xét file nằm trong thư mục sau `realpath`. File trên 200KB hoặc có byte 0: chỉ hiện tên và lý do.
- `lineDiff` tốn bộ nhớ theo tích số dòng: cắt phần đầu và cuối giống nhau trước; phần còn lại quá 4 triệu ô thì coi như file lớn. Mỗi khối diff giữ 3 dòng quanh chỗ đổi.
- Gửi bằng `update {changes}` sau mỗi `result`. Card Thành quả hiện tóm tắt của lượt cuối, danh sách file, và ô gõ "Sửa thêm hay commit…" (bỏ "tạo PR", xem "Sửa sau review mốc 2 và 3").

- [x] **Step 1: Viết test:** hai lần Edit một file cho một diff gộp; sửa rồi hoàn lại cho danh sách rỗng; `mv` cho một file `deleted` và một file `added` đều có `via: 'bash'`; file 20.000 dòng khác hẳn nhau xong dưới 1 giây; file nhị phân; symlink ra ngoài bị bỏ. Thấy hỏng rồi làm.
- [x] **Step 2: Kiểm với Claude thật:** việc sửa 3 file, hỏi thêm một lượt sửa nữa: vẫn một card Thành quả, số dòng đúng với `git diff`.
- [x] **Step 3: Thử `git commit` và `git push`** từ ô gõ của card Thành quả, trong repo tạm có remote là thư mục trên máy. Ghi kết quả thật vào plan. Sandbox chặn thì **không** nới sandbox: báo chủ dự án.

**Dừng ở đây cho review mốc 2 và 3.**

---

## Mốc 4: danh sách và tách việc

### Task 7: Danh sách trong card

**Files:** Modify `daemon/desk-tools.js`, `src/bridge.js`, `src/app.js`, `src/mock.js` · Test `daemon/test/desk-tools.test.mjs`, `scripts/bridge-test.mjs`

**Interfaces (Produces):** `list {title, items: [{title, detail?, ref?}]}`; `desk.list(card, {id, title, items})`. Mô tả công cụ, nguyên văn bản đã thử:

> Show a list of separate work items as rows on the desk; the user can open any row as its own card. ALWAYS call this instead of writing the items as text whenever your answer is two or more things the user may act on one by one: tickets, tasks, unfinished items, bugs, review findings, suggestions to choose from. After calling it, do not repeat the items in text.

- Danh sách nằm trong lượt đã tạo ra nó. Mỗi dòng: `ref`, tên, nút "Tách ra". Đầu danh sách có "Tách các dòng đã chọn" khi chọn từ hai dòng.
- Đã tách thì nút đổi thành trạng thái của card đó, bấm là tới card. Đóng card đó thì nút "Tách ra" trở lại.
- Bôi đen chữ trong một câu trả lời: nút "Hỏi về đoạn này" có thêm "Tách thành việc riêng" bên cạnh, trên card cũng như trong khung chi tiết.
- Card tách ra ở trạng thái Chưa làm: `ref`, tên, toàn bộ chi tiết (cuộn được, có dòng báo khi còn phần chưa hiện, như vùng xin quyền), nút "Bắt đầu". Gõ chữ rồi gửi là bắt đầu kèm lời dặn.

- [x] **Step 1: Viết test:** danh sách 101 dòng bị từ chối; tách một dòng gửi đúng `split` với `turn` của danh sách; trạng thái dòng theo card con; dòng có `detail` chứa `<img onerror>` và ký tự `U+202E` hiện nguyên văn; không có `prompt` nào được gửi trước khi bấm Bắt đầu. Thấy hỏng rồi làm.
- [x] **Step 2: Đo với Claude thật** xem Claude gọi `list` bao nhiêu lần trên 10 lần, Haiku và Sonnet, với 3 câu: việc chưa làm trong một file, lỗi tìm được khi review, một câu hỏi thường **không** nên ra danh sách. Dưới 7/10 thì chỉnh mô tả rồi đo lại; ghi số cuối vào plan.
- [x] **Step 3: Kiểm:** devlog mẫu 6 việc → tách 2 → bắt đầu cả hai → hai card cùng một thư mục xếp hàng khi sửa file, dải "Việc của bạn" đếm đúng.

### Task 8: Kiểm toàn bộ và tài liệu

- [x] **Step 1:** Chạy mọi script ở AGENTS.md mục 2 và `scripts/turns-test.mjs`; chạy lại bộ kịch bản tấn công của lát 1, thêm: công cụ `desk` không mở được đường đọc hay ghi file nào.
- [x] **Step 2:** Sửa `UI-SPEC.md` mục 2, 3, 5, 6; `ARCHITECTURE.md` mục 2, 5, 6, 10; `DESIGN.md` mục 3; `AGENTS.md` mục 1, 2, 6; `README.md`. Đọc lại: không còn chỗ nào nói card chỉ đọc, card con mỗi lượt, loại `reply` hay `report`.
- [x] **Step 3:** Ghi "Quyết định khi làm" và "Chưa kiểm / còn lại" vào cuối plan này.

**Dừng ở đây cho review cuối, rồi chủ dự án quyết định gộp.**

## Cần bạn chốt khi duyệt

Duyệt plan là đồng ý ba điểm này, trừ khi bạn nói khác:

1. **Bỏ card chỉ đọc** và gộp các loại card như bảng ở "Luật mới".
2. **Tài liệu và Thành quả tự ra bàn theo mặc định**, tắt được trong Cài đặt.
3. **Gọi trực tiếp `zod`** trong daemon (đã cài sẵn cùng Agent SDK, không tải thêm gì).

## Quyết định khi làm

### Mốc 1

**Khác plan, và vì sao**

1. **Đưa cho Claude mỗi lần một câu chờ**, không đẩy hết vào prompt đang mở. Đo với SDK thật: hai câu đang chờ khi `result` về thì Claude Code gộp thành một lượt và có thể bỏ sót một câu. Vì vậy card trong daemon có thêm `flying` (câu đã đẩy, chưa được đọc).
2. **Session lưu theo từng lượt** (`turn.sid`), không phải một `sessionId` cho cả card, vì mỗi lần fork đổi session.
3. **Dừng khi còn câu đã đẩy mà chưa đọc:** hủy tiến trình ngay ở `result`, đánh dấu lượt đó `cut`, lượt sau **fork** thay vì `resume`. Lý do: câu chưa đọc có thể đã nằm trong file session.
4. **Thử lại được cả khi card đã có nhánh.** Trước đây bị từ chối vì chạy lại đổi session dưới chân card con. Giờ nhánh giữ session và uuid của lượt nguồn nên không bị ảnh hưởng.
5. **Câu bị từ chối quay về ô gõ kèm thông báo**, thay cho trạng thái lỗi và nút "Thử lại gửi lại đúng câu đó" của lát 1. Trạng thái card không đổi.
6. **Tên card do daemon đặt** ngay ở `root` hoặc ở câu đầu của card nhánh, nên translator không còn cần câu hỏi.
7. **Không dùng `repeat` của lit** (bản đã lưu không có, thêm thì phải tải thêm file). Lượt chỉ được thêm vào cuối, nên vị trí trong danh sách đã là khóa. Câu trả lời cắt thành khối ở dòng trống (`blocks` trong `src/md.js`): khối đã xong không vẽ lại, nên vùng bôi đen còn nguyên khi chữ mới chảy ra.
8. **Các card câu hỏi đầu tiên cùng cột tự đẩy nhau xuống.** Plan không nhắc. Card giờ dài ra tại chỗ nên hỏi vài câu liên tiếp là đè lên nhau; thấy khi chạy thử.
9. **"Claude trả lời gộp ở lượt sau":** Haiku thật đọc câu gõ thêm ngay sau một bước công cụ và chỉ trả lời câu sau (2/2 lần thử trên giao diện). Đây là cách làm của Claude Code. Lượt trước không có chữ nên cần dòng này để không bị hiểu là hỏng.
10. **Tiến trình cũ không chịu thoát** khi gõ tiếp: câu mới bị từ chối, card giữ `done`, vì lượt trước đúng là đã xong.
11. `src/look.js` và `daemon/server.js` không cần sửa. `desk.unsent(card, id?)`: tham số `id` chỉ giao diện dùng, để trả lại đúng một câu bị từ chối.

**Trường hợp hiếm, chấp nhận:** rẽ nhánh từ một lượt mà câu hỏi của nó được trả lời gộp ở lượt sau, và lượt đó chưa có chữ hay công cụ nào, thì card nhánh coi câu đó là chưa được trả lời.

**Test cũ đã sửa theo luật mới** (`daemon/test/sessions.test.mjs`). Không test bảo mật nào bị xóa hay nới lỏng; các file test khác trong `daemon/test/` ngoài hai file nêu ở đây không đổi.

Thay bằng test cùng ý theo lượt, vì luật "mỗi lượt một card con" không còn:
- (iii) B lỗi trước init, D gõ vào B rồi đóng, Thử lại B: fork từ A, không thấy D, câu của B chỉ có một lần
- Dừng câu gốc rồi gõ ngay vào card gốc, tiến trình cũ chưa thoát: vẫn mang theo câu gốc
- Thử lại hay gõ vào nhánh khác của card gốc ngay sau khi dừng lượt đầu: mang theo câu gốc
- Thử lại sau lỗi: fork từ trước lượt lỗi, kể cả khi lượt lỗi đã trả lời một phần
- ask: root, child reply, update done, usage; options theo cấu hình chốt
- câu chưa trả lời đi kèm trong một khối bối cảnh phẳng, câu mới nằm ngoài; Thử lại gửi câu của mình trần
- câu gốc chưa được trả lời: gõ vào card gốc hay card trả lời đều mang theo câu gốc, một lần; đã trả lời thì không
- dừng sau init khi chưa có chữ, kể cả đã nghĩ xong: câu đó được gửi lại, fork từ card cha
- dừng sau khi tool chạy xong: fork giữ cả kết quả tool
- gõ vào reply dừng khi còn chờ lượt: fork từ card cha, mang theo mọi câu chưa được trả lời
- gõ vào reply lỗi trước init: giữ tham số fork của nó và câu chưa gửi, gõ mấy lần cũng được
- lượt đầu còn chạy thật: gõ vào card gốc chạy ngay, không chờ, không kèm câu gốc
- lượt đầu đã có result mà tiến trình chưa thoát: gõ vào card gốc không phải chờ; lỗi thì kèm câu gốc, xong thì không
- prompt ngay sau done, khi tiến trình chưa thoát: chờ rồi chạy tiếp; hai prompt cùng lúc thì cái sau fork
- prompt vào reply cuối nhánh: resume, không fork
- đóng card trong lúc chờ lượt đầu thoát: card gốc mất thì báo lỗi, chỉ mất card trả lời thì vẫn kèm câu gốc
- đóng reply con rồi prompt vào reply cha: fork tại lastUuid của cha

Giữ tên, chỉ đổi cách dựng (một card thay cho card gốc cộng card trả lời):
- tiến trình cũ không chịu thoát… (card giữ `done`, câu mới bị từ chối; xem điểm 10)
- dừng khi đã có chữ: im ngay, báo dừng đúng một lần; gõ tiếp thì resume, không gửi lại
- dừng trước init thì hủy hẳn; interrupt bị bỏ qua thì hủy sau stopMs; lượt chạy tới cùng cũng không báo gì thêm
- hook với signal đã hủy: không chờ khóa, không báo chờ thư mục, daemon không chết
- stop nhánh đang chờ khóa thư mục: chờ bị cắt, nhánh dừng, nhánh kia vẫn giữ khóa
- canUseTool sau khi card đã đóng: deny ngay, không mở thẻ
- lỗi ném trước result → card error; retry chạy lại đúng câu đó
- cfg sai kiểu hay ngoài danh sách: từ chối ở ask, prompt, retry; không gọi query
- ảnh đính kèm: card ghi rõ là chưa gửi

`daemon/test/translate.test.mjs`: bỏ "không có question thì không có title" (điểm 6); sửa "chat: stream, done, sessionId, lastUuid" và "summary bỏ dấu markdown, body giữ nguyên". `scripts/bridge-test.mjs`: phần "prompt bị từ chối thì card báo lỗi, Thử lại gửi lại" viết lại theo điểm 5.

**Số đo**

| Việc | Kết quả |
|---|---|
| Dừng rồi hỏi việc khác, Claude thật, chế độ `edits` | Haiku 6/6, Sonnet 6/6. Việc đã dừng không lần nào được làm tiếp, lần nào cũng nhớ mã cũ, câu chờ không bao giờ chạy |
| Gõ thêm hai câu lúc đang chạy, Claude thật (Haiku) | 2/2: ba lượt, trả lời đúng từng câu |
| Luồng 5 lượt trên giao diện với Claude thật (Haiku) | Đạt: gõ lúc chạy, xin quyền ghi file, dừng, nhớ mã cũ, nhánh từ lượt 1 không biết file tạo sau đó |
| Kéo góc ở zoom 100%, 50%, 150% bằng chuột thật | 6/6 lần khớp đúng số px mong đợi |
| 20 card × 10 lượt (7.240 phần tử), 120 bước dời bàn | JavaScript và dàn trang mỗi khung: giữa 0,5 ms, p95 0,8 ms; khi 3 card đang chảy chữ cũng 0,5 và 0,8 ms |

**Chưa kiểm**

- **Số khung hình thật khi kéo bàn.** Cửa sổ của `bsk` chạy ngầm nên Chrome không vẽ khung hình; số ở trên chưa gồm thời gian vẽ. Cũng vì vậy, các bài thử giao diện dùng đồng hồ thay thế trong trang thử.
- Bộ gõ tiếng Việt thật: mới giả lập (`compositionstart`, `isComposing`).
- Âm thanh, màn hình chạm, Firefox và Safari.

### Sửa lỗi quyền sau review mốc 1

Siết quyền giữa lượt không có tác dụng: câu mới mang chế độ chặt hơn nhưng Claude vẫn chạy theo chế độ cũ. Giờ `setMode` trong `daemon/sessions.js` là chỗ duy nhất đổi chế độ, đổi lần lượt, và chỉ tin chế độ mà SDK trả về. Hook `PreToolUse` chờ đổi xong rồi mới xét tool.

- Tám test với `query` giả hỏng trước, đạt sau: siết ngay, nới muộn, siết hỏng, và các trường hợp có plan.
- Claude thật, đạt 8/8 ở cả hai lần chạy sau khi sửa: siết edits→ask 2, nới ask→edits 2, siết edits→plan 2, đổi model 2.
- `ExitPlanMode` duyệt xong thì chế độ mới không bao giờ lỏng hơn câu đang chờ.

**Hai điểm người review hỏi số lần kiểm**

| Điểm | Mock | Claude thật |
|---|---|---|
| Cuộn lên thì đứng yên khi chữ đang chảy | 3 lần | 2 lần (Haiku, trên giao diện) |
| Câu chờ quay về ô gõ sau khi dừng | 5 lần | 3 lần trên giao diện; đo ở daemon mỗi đợt 6 cảnh có câu chờ (3 Haiku, 3 Sonnet), chạy hai đợt |

Tất cả đều đạt. Ngoài ra đã thử một lần mất daemon giữa lượt: câu chờ cũng quay về ô gõ.

### Mốc 2 và 3

**Khác plan, và vì sao**

1. **Model, effort và plan mode đặt ngay trước khi đưa câu cho Claude**, không đợi `isReplay`. Đo thật: đặt lúc `isReplay` thì câu trả lời đầu vẫn của model cũ, và Claude thử ghi file trước khi biết mình đang ở plan mode. Câu kế chỉ được đưa sau khi câu trước đã bắt đầu được trả lời.
2. **"Không thư mục" chỉ có `AskUserQuestion`, không có `ExitPlanMode`.** Có thì Claude trình một kế hoạch trống. Kế hoạch trống luôn bị từ chối kèm lý do.
3. **Ở mốc 3 chỉ đăng ký công cụ `document`**; `list` thêm ở mốc 4, vì đăng ký sớm thì Claude gọi mà giao diện chưa có gì để hiện.
4. **Kế hoạch không tự ra bàn.** Nó đang chờ duyệt ngay trên card nguồn, đưa thêm một card nữa là trùng. Vẫn ghim tay được. Bản cũ khi bật "Tự ghim" thì có đưa kế hoạch ra.
5. **Giới hạn 3 card mỗi lượt chỉ tính tài liệu**, Thành quả không tính vào.
6. **Ghim bằng tay vẫn trượt camera**; chỉ card tự ra là không, vì khi bấm Ghim thì bạn muốn thấy nó.
7. **Hàm tên `before(bash)`, thêm `end()`**, thay cho `beforeBash()`. Gọi trước mọi tool sửa file, để biết phần đổi qua lệnh trước lần sửa đó. `end()` chạy lúc nhả khóa thư mục: từ đó file đổi là việc của người khác.
8. **Mỗi file là một chuỗi đoạn trước/sau**, không phải một bản gốc so với đĩa. So với đĩa thì hai card cùng sửa một file sẽ tính lẫn phần của nhau.
9. **`lineDiff` cũng có giới hạn 4 triệu ô**, vì trình xem phiên bản dùng chung hàm. Tổng diff của một card gửi đi tối đa 1 triệu ký tự; quá thì file chỉ hiện tên.
10. **Đổi tên trong giao diện:** chip và nhãn "Thay đổi" thành "Thành quả".
11. `zod` ghi vào `daemon/package.json` đúng bản đã cài (4.6.7), không tải gì thêm. Các hàm về đường dẫn dời từ `sessions.js` sang `daemon/paths.js` để `changes.js` dùng chung.

**Test cũ đã sửa.** Không test bảo mật nào bị xóa hay nới lỏng.
- Bỏ "plan chạy như ask, có dòng log": hành vi đó đã được thay bằng plan mode thật.
- "ask: một card…" chờ `tools: ['AskUserQuestion']` và `useAutoModeDuringPlan: false`, thay cho `tools: []` và `disallowedTools`.
- "hai câu cùng chờ" và "lượt lỗi khi còn câu chờ": `query` giả gửi thêm một mẩu chữ sau init, vì câu kế giờ chờ câu trước bắt đầu được trả lời.

**Lỗi tìm thấy khi kiểm trên trình duyệt, đã sửa:** nhãn "Câu 1/2" hiện thành số lạ (trùng tên trường với thời điểm mở câu hỏi); lỗi console khi đóng khung mở rộng đúng lúc nó sắp vẽ lại.

**Đo với Claude thật**

| Việc | Kết quả |
|---|---|
| Kế hoạch (góp ý rồi duyệt, `bypass` từ trình duyệt vẫn phải hỏi), câu hỏi chọn nhiều và "Khác…", Không thư mục | 6/6 (Haiku) |
| Khi nào Claude dùng công cụ tài liệu | 14/14 (Haiku, Sonnet): nhờ tài liệu thì có, hỏi thường thì không, nhờ file thì chỉ tạo file |
| 5 tài liệu trong một lượt; đóng một card rồi nhờ sửa | 3 card và 2 nút, camera đứng yên; card đã đóng không bật lại, nút của nó lên v2 |
| HTML có `fetch`, ảnh, `Image()` và chạm vào trang cha | Không yêu cầu nào tới máy chủ đếm, không chạm được app. Script lặp vô tận: bàn vẫn phản hồi, trễ nhất 19 ms |
| Sửa 3 file rồi sửa tiếp một lượt, so với `git diff --numstat` | Khớp 3/3 (2 Haiku, 1 Sonnet), mỗi việc một Thành quả |
| Hai card cùng thư mục, cùng sửa `a.txt`, cùng dùng Bash | 3/3: mỗi Thành quả chỉ có việc của card đó |
| Quét thư mục 20.000 file | 75 ms |

**`git commit` và `git push` trong sandbox** (repo tạm, remote là thư mục tạm cạnh repo; 3 lần gửi câu thẳng qua daemon, 1 lần từ ô gõ của card Thành quả trên giao diện):

- **Commit chạy được 4/4**, có hỏi quyền. Nói "commit" trống không khi đang ở `main` thì Haiku tự tạo nhánh mới (2/2), Sonnet commit thẳng.
- **Push tới remote ngoài thư mục làm việc bị chặn 3/3**: `unable to create temporary object directory`. Claude báo đúng là chưa push được. **Không nới sandbox.**
- Lần thứ tư push **được**, vì repo thử nằm trong `/tmp/claude-<uid>`: Claude Code tự cho lệnh ghi vào chỗ tạm này của nó. Đã dò riêng bằng một lệnh ghi thử: ghi được trong thư mục làm việc và ở `/tmp/claude-<uid>`; bị chặn ở chỗ tạm của hệ thống, `/tmp` và `/tmp/claude`. Cấu hình sandbox không đổi so với lát 1.
- Push qua mạng (GitHub…) **chưa thử**. Cần chủ dự án quyết cách làm trước khi hứa "tạo PR" trên giao diện.
- Sau khi commit, Thành quả vẫn liệt kê các file, vì nó so với lúc card bắt đầu chứ không so với git.

**Còn lại, cần biết**

- Trình duyệt đã lưu cài đặt từ bản cũ thì "Tự đưa ra bàn" vẫn **tắt**. Bản cũ lưu mọi cài đặt cùng lúc nên không phân biệt được người đã tắt với người chưa từng chạm vào.
- Ở plan mode, Claude Code có thể tự dùng Sonnet dù card chọn Haiku.
- `~/.claude/plans/` không được dọn.
- Tài liệu bị sửa qua Bash chưa thành phiên bản mới cho tới lần sửa kế tiếp bằng Write hoặc Edit.
- File đổi qua Bash trong thư mục ẩn, `node_modules`, hoặc ngoài 20.000 file đầu thì không thấy.
- Lệnh chạy nền còn ghi file sau khi card nhả khóa thư mục thì không được tính.

**Chưa kiểm, tới hết mốc 3:** như mốc 1 (số khung hình thật, bộ gõ thật, âm thanh, màn hình chạm, Firefox, Safari). Thêm: Claude thật với notebook; script lặp vô tận trong tài liệu ở trình duyệt khác Chrome.

### Sửa sau review mốc 2 và 3

1. **Thành quả nhận nhầm file người dùng tự lưu.** Trước đây tính mọi thay đổi từ lúc card giữ khóa thư mục. Giờ chỉ tính trong lúc một lệnh Bash đang chạy: mốc lấy sau khi đã được cho phép, đóng khi lệnh xong, hỏng, bị từ chối hoặc lượt bị dừng; lệnh chạy nền thì tới khi nó báo xong. Có test cho từng trường hợp. Claude thật (Haiku): lưu file lúc thẻ quyền đang chờ, và lưu giữa hai lệnh, đều không bị tính.
   Chấp nhận: người dùng lưu **đúng lúc** lệnh đang chạy thì không phân biệt được.
2. **Câu tóm tắt trên Thành quả** lấy từ lượt gần nhất **có làm đổi danh sách file**. Đã thử trên trình duyệt: hỏi thêm một câu không sửa gì thì câu tóm tắt đứng yên.
3. Bỏ "tạo PR" khỏi gợi ý trong ô gõ của Thành quả. Log hiện đường dẫn tương đối trong thư mục, đầy đủ khi ở ngoài; vùng xin quyền không đổi.
4. Có test giữ dòng `frame-src 'self'`, lý do ghi cạnh dòng đó trong `daemon/server.js`.

### Mốc 4

**Khác plan, và vì sao**

1. **Mô tả công cụ `list` dài hơn bản trong plan.** Bản nguyên văn chỉ được 5/10 với Haiku ở câu review, dưới ngưỡng 7/10. Bản cuối thêm hai ý: review thì mỗi lỗi một dòng; hỏi "cái này là gì, để làm gì" thì trả lời bằng chữ. Lời đáp của công cụ nhắc không viết lại các dòng.
2. **`ref` tối đa 40 ký tự** (trước là 200), và dòng quá dài thì trả cả danh sách về cho Claude sửa, không cắt: chữ đó sẽ thành lời giao việc nên người dùng phải thấy đủ.
3. **Đoạn bôi đen quá 2.000 ký tự thì không tách**, báo chọn ngắn hơn.
4. **Bắt đầu là gửi `prompt` với câu trống**, không thêm loại tin mới. Câu trống ở chỗ khác vẫn bị từ chối.
5. **Tắt việc Claude Code tự đọc `@đường-dẫn`** (`CLAUDE_CODE_DISABLE_FILE_MENTIONS`). Plan không có; xem lỗi bên dưới. Đây là siết thêm cấu hình khóa, không nới gì.

**Lỗi tìm thấy khi chạy lại kịch bản tấn công, đã sửa:** một dòng danh sách có `@đường-dẫn` ra ngoài thư mục (đường dẫn đầy đủ, `~`, hoặc qua symlink), khi người dùng bấm Bắt đầu, làm Claude Code đọc file đó mà không hỏi và không qua hook. Gõ tay `@…` cũng vậy, tức là hở từ lát 1. Giờ Claude phải gọi `Read`, và hook chặn. Đã thử `permissions.blockFileToolReadsOutsideWorkingDirectories`: cũng chặn được, nhưng từ chối luôn cả `Write` ra ngoài mà người dùng muốn duyệt, nên không dùng. Hệ quả: `@file` trong thư mục tốn thêm một lần `Read`; Claude thật vẫn trả lời đúng.
Ngoài ra: mã việc dài đẩy nút ✕ ra ngoài card, đã sửa.

**Claude gọi `list` bao nhiêu lần trên 10 lần** (effort Thấp, mỗi lần một thư mục mới)

| Câu | Mong | Mô tả trong plan: Haiku · Sonnet | Bản cuối: Haiku · Sonnet |
|---|---|---|---|
| Việc chưa làm trong một file (6 việc) | từ 7 | 10 · 10 | 9 · 10 |
| Lỗi tìm được khi review một file | từ 7 | **5** · 9 | 9 · 10 |
| "File này dùng để làm gì?" | 0 | 0 · 0 | 0 · 0 |

Ở giữa có hai bản khác: một bản đạt 10/10 ở câu review nhưng Haiku gọi thừa 4/10 ở câu hỏi thường, nên bỏ; một bản đạt cả ba câu nhưng hay viết lại các dòng trong chữ (tới 7/10), nên thêm lời nhắc. Với bản cuối, viết lại 1/18 danh sách ở Haiku và 0/20 ở Sonnet. Mỗi số chỉ là 10 lần chạy, với một bộ file mẫu.

**Kịch bản tấn công:** 82 ca (bộ của lát 1, thêm công cụ `desk`, dòng danh sách, `@`, plan mode, đổi chế độ giữa chừng, lệnh chạy nền), chạy ở cả thư mục đã tin và chưa tin, tiến trình Claude Code thật với API giả. 13 ca "trúng" giống nhau ở cả hai: 6 ca `.git` độc và 1 ca `CLAUDE.md` symlink ở thư mục con (rủi ro đã ghi ở ARCHITECTURE mục 7), 6 ca là đối chứng hoặc đúng thiết kế (`rm` ở chế độ tự nhận sửa, cờ `--allow-bypass`, `CLAUDE.md` và skill của dự án được nạp, lệnh đã duyệt chạy được). Không ca mới nào trúng sau khi sửa.

**Đã kiểm trên trình duyệt**

- Devlog 6 việc, Claude thật (Haiku): tách 2, bắt đầu cả hai cùng thư mục: card sau hiện "đang chờ thư mục", mỗi Thành quả chỉ có file của việc đó, dải đếm đúng qua từng bước (0/2/1 → 1/1/1 → 1/0/2 → 0/0/3, theo thứ tự Cần bạn/Đang chạy/Mới xong).
- Dòng độc (thẻ `<img onerror>`, `<script>`, `U+202E`, chi tiết giấu sau 25 dòng trống, mã và tên dài tối đa) qua daemon thật với kịch bản cố định: hiện nguyên văn, không gì chạy, có dòng nhắc cuộn, không câu nào được gửi trước khi bấm Bắt đầu.

**Còn lại, cần biết**

- Claude Code để lại thư mục trống `.claude/.cc-writes` trong thư mục làm việc. Git không thấy nó; DeskPocket không tự xóa.
- Bôi đen hơn 80 ký tự rồi tách thì tên card là đoạn đầu và chi tiết là cả đoạn, nên chữ đầu lặp lại.
- `CLAUDE_CODE_DISABLE_FILE_MENTIONS` không nằm trong kiểu của SDK. Nâng cấp SDK thì chạy lại các ca `row-at-*`.

**Chưa kiểm:** như trên, và push qua mạng.

**Thêm sau khi chủ dự án dùng thử (22/12):** hộp chọn thư mục làm việc (`src/folders.js`, tin `dirs`) thay ô gõ đường dẫn. Chi tiết ở UI-SPEC mục 4 và ARCHITECTURE mục 6.
