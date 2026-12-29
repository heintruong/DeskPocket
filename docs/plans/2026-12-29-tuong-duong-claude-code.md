# Lấp khoảng trống so với Claude Code

**Trạng thái:** mục L4 trong [CAI-THIEN.md](../CAI-THIEN.md). Giai đoạn 1 được duyệt ngày 29/12: phiên điều phối duyệt theo quyền chủ dự án giao ("plan bạn thấy ổn thì triển khai"); đã code trên nhánh `worktree-l4-tuong-duong-claude-code`, chờ gộp, xem [Kết quả giai đoạn 1](#kết-quả-giai-đoạn-1-2912). Câu 2 đến 6 được chủ dự án duyệt cùng ngày, lời do phiên điều phối chuyển: "Duyệt theo khuyến nghị. L2 và L4 theo khuyến nghị". Giai đoạn 2 đã code trên cùng nhánh, chờ review, xem [Kết quả giai đoạn 2](#kết-quả-giai-đoạn-2-2912). Giai đoạn 3a phải đo thêm và viết bảng ca, phiên điều phối đọc rồi mới code. Giai đoạn 3b không làm.

## Câu hỏi cho chủ dự án

| # | Câu hỏi | Khuyến nghị | Trả lời |
|---|---|---|---|
| 1 | Duyệt giai đoạn 1 (`/compact` thật) như mô tả dưới đây? | Duyệt | Đã duyệt 29/12 |
| 2 | `/clear` trong một card làm gì? | **A:** mở ô "Hỏi Claude" với đúng thư mục, model, chế độ của card; card cũ ở nguyên trên bàn | A, duyệt 29/12 (giai đoạn 2) |
| 3 | `/rewind` trong một card làm gì? | **A:** chọn một câu đã hỏi, mở card nhánh từ ngay trước câu đó; card cũ và file trên đĩa không đổi | A, duyệt 29/12 (giai đoạn 2). Không dùng `rewindFiles` |
| 4 | Có nạp **phần chữ** của plugin cá nhân (skill, lệnh) không? Không hook, không máy chủ MCP, không chương trình | Có. Không phải gỡ khóa nào | Có, duyệt 29/12 (giai đoạn 3a). Đo ra phải gỡ khóa thì dừng và hỏi lại |
| 5 | Có chạy **hook cá nhân** trong card không? Đây là nới một lớp bảo mật | Chưa. Chờ có người thật sự cần một hook cụ thể | Chưa chạy, chốt 29/12: không làm 3b |
| 6 | `settings.json` của dự án: giữ nguyên là không nạp? | Giữ. Chỉ nên nhận luật **cấm** (`permissions.deny`), vì nó chỉ siết thêm | Giữ, chỉ nhận luật cấm, duyệt 29/12 (giai đoạn 3a) |

## Mục tiêu

Việc gì làm được trong Claude Code thì trong card cũng phải làm được. Ba chỗ đang thiếu: `/compact` chỉ chạy ở mock, `/clear` và `/rewind` chỉ báo "chưa quyết", và cấu hình cá nhân của người dùng (hook, plugin, `settings.json`) không được nạp.

**Xong là khi:**

- Gõ `/compact` trong card thì ngữ cảnh được nén thật, và câu sau vẫn nhớ chuyện cũ.
- `/clear` và `/rewind` làm đúng điều chủ dự án chọn.
- Với hook, plugin và `settings.json`, chủ dự án có đủ thông tin để quyết, và quyết định được ghi vào [ARCHITECTURE.md](../ARCHITECTURE.md).

**Không làm ở plan này:** các lệnh và khả năng ở bảng cuối (chỉ liệt kê); đổi luật chọn session cho câu hỏi thường.

## Đã đo (29/12, macOS, SDK 0.3.355, Claude Code 2.1.355)

Đo ngoài repo, dùng đúng `optionsFor` của daemon. `/compact`, `/clear`, `/rewind`: Haiku thật. File, hook, plugin: Claude Code thật với API giả và thư mục nhà tạm. Mỗi ca chạy một lần, trừ khi ghi khác. **Chưa đo gì trên Windows.**

### `/compact`, `/clear`, `/rewind`

| Điều cần biết | Kết quả |
|---|---|
| Gửi `/compact` như một câu thường | Chạy. Lần lượt có `status: 'compacting'`, `compact_result: 'success'`, `compact_boundary`, rồi `result` với chữ rỗng và `local_command: 'compact'`. Mất khoảng 4 giây |
| Hội thoại dài | 97.547 token còn 17.117 |
| Hội thoại ngắn | Không giảm: 16.092 thành 16.420, vì phần lớn là phần cố định |
| Hỏi tiếp sau khi nén (`resume`) | Nhớ đủ mọi mã đã dặn (3/3) |
| Rẽ nhánh từ lượt **trước** khi nén | Vẫn được, và nhớ đúng tới lượt đó (4/4) |
| Fork đúng tại `compact_boundary` | **Quên sạch** |
| Fork tại câu `/compact` (uuid daemon đã đặt) | Nhớ đủ (2/2). Đây là điểm nối đúng |
| Bấm Dừng lúc đang nén | `compact_result: 'failed'`, chữ "Compaction canceled."; hội thoại còn nguyên |
| Chưa có gì để nén | `result` thành công, chữ "Error: No messages to compact", không có `compact_boundary` |
| `/compact` gửi lúc Claude đang trả lời | Chạy sau khi trả lời xong, đúng thứ tự |
| `/compact` kèm lời dặn nhiều dòng | Lời dặn vào bản tóm tắt: giữ được một mã nằm ở lượt bị dừng (1/1) |
| `/clear` qua SDK | Có chạy: mở session mới, session cũ còn nguyên và resume được |
| `/rewind` qua SDK | Không có: "isn't available in this environment" |

**Lỗi đang có trong bản hiện tại:** menu `/` chặn `/compact` trơn, nhưng gõ `/compact giữ mã` rồi Enter thì câu vẫn tới Claude Code và nén thật. Sau đó daemon coi lượt này là chưa được trả lời nên câu kế tiếp fork về **trước** lúc nén. Người dùng tốn một lần nén mà không được gì, và card không nói gì. Giai đoạn 1 sửa lỗi này.

### Quay lại file (`rewindFiles`)

| Điều cần biết | Kết quả |
|---|---|
| File sửa bằng Edit, Write | Trở về trước lượt đã chọn; file tạo mới bị xóa |
| File sửa bằng lệnh | **Không** quay lại. Tài liệu ghi thêm: thư mục và phần lớn việc của agent phụ cũng không |
| File người dùng tự sửa sau đó | **Bị ghi đè, không báo** |
| Xem trước (`dryRun`) | Cho danh sách file và số dòng, không đổi gì |
| Sau khi fork bằng `query()` | Vẫn tìm thấy mốc |
| Điều kiện | Phải bật `enableFileCheckpointing` từ trước; lượt cũ hơn không có mốc |

### Hook, plugin, `settings.json`

| Cách nạp | Hook của người dùng | Mã của repo lạ |
|---|---|---|
| Khóa như hiện nay | Không chạy | Không chạy |
| Bỏ khóa hook, không làm gì thêm | Không chạy | **Chạy**: hook khai trong `SKILL.md` của repo, khi Claude dùng skill đó |
| Thêm nguồn `user` vào `settingSources` | Chạy | **Chạy**, như trên. Biến `env` của người dùng cũng vào mọi lệnh |
| Đưa riêng khối `hooks` của người dùng qua `settings` | Chạy | **Chạy**, như trên |
| Gói hook người dùng thành plugin, kèm `strictPluginOnlyCustomization: ['hooks']` | Chạy | Không chạy. Nhưng khóa này nằm ở `managedSettings`: **bỏ `managedSettings` ra thì hook của repo lại chạy** |
| Plugin qua tùy chọn `plugins`, giữ nguyên khóa | Không chạy | Không chạy. Skill và lệnh của plugin **có** nạp; máy chủ MCP và `bin/` của plugin thì không |

Khi hook của người dùng được chạy:

- Nó chạy **ngoài sandbox**.
- Nó trả `allow` thì thẻ hỏi sửa file biến mất. Lệnh `rm` thì vẫn hỏi, vì `ask` của daemon thắng.
- Nó đổi được lệnh **sau** khi daemon đã xét: `ls` được cho qua, hook đổi thành `rm -rf …`, và lệnh đó chạy không hỏi.
- `$PWD` và `CLAUDE_PROJECT_DIR` là thư mục tạm của daemon, không phải thư mục làm việc. Chỉ trường `cwd` trong dữ liệu gửi vào hook là đúng, nên nhiều hook có sẵn sẽ chạy sai chỗ.

Luật cấm: thêm `Bash(touch *)` vào `managedSettings.permissions.deny` thì lệnh bị chặn, dù hook của daemon trả `allow`.

## Giai đoạn 1: `/compact` thật

### Người dùng thấy gì

1. Gõ `/compact` trong card đã có hội thoại, hoặc `/compact` kèm lời dặn ("/compact giữ phần API"). Câu hiện như một lượt; card ghi "đang nén ngữ cảnh…".
2. Nén xong, lượt đó có một dòng "Đã nén ngữ cảnh", và vòng ngữ cảnh cập nhật. Các lượt cũ vẫn đọc được trên card.
3. Không nén được thì card vẫn dùng tiếp như trước, với một dòng nói rõ: "Chưa có gì để nén" hoặc "Chưa nén được, cuộc trò chuyện còn nguyên".
4. Claude đang chạy thì `/compact` xếp hàng như câu gõ thêm. **Dừng** hủy được việc nén.
5. Ô "Hỏi Claude", card chưa hỏi gì và card tài liệu: báo "Mở một card đang trò chuyện rồi gõ /compact ở đó", không gửi gì.
6. Claude Code tự nén khi gần đầy thì card cũng ghi một dòng "Claude đã tự nén ngữ cảnh". Hiện việc này xảy ra mà card không nói gì.

### Cách làm

- **Không thêm tin nào từ trình duyệt.** `/compact` đi bằng `prompt` như câu thường, nên hàng chờ, Dừng, giới hạn ba lượt và lưu bàn dùng lại nguyên.
- **`daemon/translate.js`:** đọc `compact_result`, `compact_boundary` và `local_command`, rồi phát một tin mới `compact {card, state, auto}`, `state` là `done`, `none` hoặc `failed`. Chữ tiếng Anh của Claude Code không ra card. Lúc đang nén, `busy` là mã `compacting`.
- **Điểm nối:** nén xong thì `lastUuid` của lượt là uuid của chính câu `/compact`, không bao giờ là `compact_boundary`.
- **`daemon/sessions.js`, `route`:** câu gửi đi phải bắt đầu bằng `/compact`, nên câu của các lượt chưa được trả lời đứng **sau** nó, thành lời dặn. Lượt `/compact` không thành thì không bị kể lại như một yêu cầu đã hủy.
- **`src/record.js`:** thêm loại sự kiện `compact` vào `EVENT` của lượt, để dòng này được lưu. Lời văn chọn ở `src/card-view.js` và `src/bridge.js`.
- **`src/wire.js`:** thêm tin `compact`, hai mã từ chối, tăng `VERSION`. Phiên khác cũng có thể tăng số này, nên lấy số lúc tới lượt code.
- **`src/app.js`, `src/mock.js`:** bỏ câu "có ở bản sau"; mock phát cùng tin `compact`.

### Bảng đầu vào → đầu ra

**`daemon/translate.js`:**

| # | Đầu vào | Đầu ra |
|---|---|---|
| 1 | `status: 'compacting'` | `update {busy: 'compacting'}` |
| 2 | `success`, boundary `manual`, `result` của `compact` | `compact {state: 'done', auto: false}`, `update {status: 'done', body: ''}`; `lastUuid` = uuid câu `/compact` |
| 3 | Như 2, tin phát lại câu `/compact` tới sau boundary (gửi lúc đang chạy) | Như 2, dòng nằm ở lượt `/compact`, không ở lượt trước |
| 4 | Không có `compact_result`, chữ "Error: No messages to compact" | `state: 'none'`; chữ tiếng Anh không vào `body` |
| 5 | `compact_result: 'failed'` | `state: 'failed'`; `status` là `done`, không phải `error`. Trừ khi tiến trình đã nhận `rate_limit_event` `rejected`: card là `error` "Chạm giới hạn dùng Claude" kèm giờ, có Thử lại |
| 6 | Boundary `auto` giữa một lượt thường | `compact {state: 'done', auto: true}`; câu trả lời và `lastUuid` của lượt không đổi |
| 7 | Hai lần nén trong một tiến trình, lần sau hỏng | `done` rồi `failed`: lần sau không dùng lại kết quả lần trước |
| 8 | `result` của lệnh khác (`local_command: 'context'`) | Như hiện nay: chữ hiện ở câu trả lời |

**`daemon/sessions.js`:**

| # | Đầu vào | Đầu ra |
|---|---|---|
| 1 | `/compact` ở card đã trả lời | `resume`, chữ gửi đi đúng `/compact` |
| 2 | `/compact giữ mã` | Chữ gửi đi giữ nguyên lời dặn |
| 3 | Câu thường sau khi nén xong | `resume`, không fork, không khối bối cảnh |
| 4 | Câu thường sau khi nén hỏng hoặc bị dừng | Nối từ lượt trả lời gần nhất; bối cảnh không nhắc `/compact` |
| 5 | Rẽ nhánh từ lượt trước khi nén | Fork tại `lastUuid` của lượt đó |
| 6 | Rẽ nhánh từ lượt `/compact` | Fork tại uuid câu `/compact` |
| 7 | Lượt trước bị dừng, chưa trả lời gì; rồi `/compact` | Chữ gửi đi bắt đầu bằng `/compact`, câu bị dừng nằm sau |
| 8 | `/compact` ở card Todo chưa bắt đầu, hoặc trong `ask` | Từ chối `compact-none`; phần việc đang chờ (`seed`) còn nguyên |
| 9 | `/compact` ở card nhánh chưa hỏi gì | Fork từ lượt nguồn rồi nén |
| 10 | `/compact` kèm file | Từ chối `compact-files`; file về lại kho |
| 11 | `/compact` khi session cũ không còn | Lần đầu daemon chưa biết, nên chạy và báo `session-gone` như câu thường; từ lần sau là `compact-none`. Không mở session mới |
| 12 | `/compacted là gì`, `nói về /compact`, ở ô soạn và trong card | Câu hỏi thường |
| 13 | Đóng rồi mở lại card đã nén, hỏi tiếp | Như ca 3 |
| 14 | `/compact` ở nhánh vừa rẽ từ lượt bị dừng, tiến trình của lượt đó chưa thoát | Chờ nó thoát rồi mới xét, nối đúng câu trả lời dở |
| 15 | Nhánh mở bằng `/compact`, session của nhánh đã mất, bấm Thử lại | Nối từ lượt nguồn, chữ gửi đi không có khối bối cảnh rỗng |

### Kiểm tra

- Hai bảng trên thành ca trong `daemon/test/translate.test.mjs` và `sessions.test.mjs`; thêm ca cho `scripts/record-test.mjs`, `wire-test.mjs`, `bridge-test.mjs`. Chạy trên macOS và Windows.
- Haiku thật, qua giao diện: nén một hội thoại dài, hỏi lại chuyện cũ, rẽ nhánh từ lượt trước khi nén, Dừng lúc đang nén, khởi động lại daemon rồi hỏi tiếp.
- Đo lại ca 7 với Haiku ít nhất 5 lần: hiện mới 1/1.
- Mock, trình duyệt tích hợp, sáng và tối, console không lỗi.
- Tài liệu: UI-SPEC mục 4, 5, 6, 7; ARCHITECTURE mục 5 và 6.

### Kết quả giai đoạn 1 (29/12)

Làm đúng plan, thêm bốn điều chỉ thấy khi code và chạy thử:

1. **Nén bị dừng thì không có nút Tiếp tục.** Nút đó bảo Claude "tiếp tục việc đang làm dở", mà lượt `/compact` không có việc nào dở.
2. **Không ăn mừng khi nén xong**, vì không có câu trả lời nào. Lượt thường không có chữ nào thì vẫn ăn mừng.
3. **Nhánh mà câu đầu là `/compact` không mang tên "/compact"**: câu hỏi thật kế tiếp mới đặt tên.
4. **Nén hỏng thì card chỉ ghi "Chưa nén được, cuộc trò chuyện còn nguyên", không nói lý do.** Đo với API giả trả 401, 429 và 500: Claude Code luôn trả `failed` kèm một câu tiếng Anh, không có mã lỗi. Chưa đăng nhập thì câu hỏi kế tiếp báo rõ như thường lệ. Chạm giới hạn mà Claude Code đã báo trước bằng `rate_limit_event` thì card báo lỗi kèm giờ ngay (ca 5 của `translate`).

Review độc lập tìm ra sáu điểm. Năm điểm đã sửa, mỗi điểm có ca test:

- Tiến trình chết lúc đang nén: card bỏ nhầm session còn nguyên và quên chuyện cũ (nặng nhất). Lý do là `init` chỉ tới sau khi nén xong.
- Bấm Dừng khi có `/compact` và câu khác cùng chờ: hai câu về ô gõ thành một lệnh nén, câu hỏi thật không ai trả lời.
- Dừng lúc `/compact` xếp hàng đang nén: "Đã dừng" ghi nhầm vào lượt đã trả lời xong.
- Nhánh mở bằng `/compact` không được đặt tên nếu câu thật gõ lúc đang nén.
- Câu thường gõ ngay sau một `/compact` bị từ chối thì bị từ chối lây.

Điểm thứ sáu là câu số 4 ở trên: plan từng ghi sai, đo lại rồi sửa lời.

**Đã thử với Haiku thật:**

| Việc | Kết quả |
|---|---|
| Nén một hội thoại đọc ba file, qua giao diện | Vòng ngữ cảnh 12% xuống 2%, câu sau lên 6% (số ngay sau khi nén chưa tính phần cố định) |
| Hỏi lại chuyện cũ sau khi nén | Nhớ đủ hai mã |
| Rẽ nhánh từ lượt trước khi nén | Chỉ nhớ tới lượt đó |
| Dừng lúc đang nén, rồi hỏi tiếp | Nhớ đủ |
| Gõ `/compact` lúc Claude đang trả lời | Trả lời xong mới nén, dòng "Đã nén" ở đúng lượt |
| Tắt daemon, mở lại, hỏi tiếp | Nhớ đủ ba mã |
| Ca 7: câu của lượt bị dừng còn sau khi nén | 6/6 trên macOS, 1/1 trên Windows |

**Chưa thử:** Claude Code tự nén vì gần đầy (chỉ có test theo kiểu tin trong SDK); giao diện trên Windows.

**Lưu ý khi dùng tiếp:**

- **Không quay về bản dùng `VERSION` 16 sau khi đã nén.** Bản đó không đọc được card có dòng nén, kể cả card chỉ bị Claude tự nén: card bị ẩn, card con mất chỗ nối và mất hẳn khi bản cũ ghi lại bàn. Trong kho "Đã đóng" thì "Dọn hết" của bản cũ xóa luôn card đó.
- **Nâng SDK thì đo lại thứ tự tin khi nén.** Trường `local_command_source` không có trong `sdk.d.ts` 0.3.355, và `init` tới sau khi nén xong là điều đo được, không phải điều tài liệu hứa.

## Giai đoạn 2: `/clear` và `/rewind`

Trong Claude Code, `/clear` mở cuộc trò chuyện mới, cuộc cũ mở lại được bằng `/resume`. `/rewind` cho chọn một câu cũ, rồi chọn quay lại cả code lẫn hội thoại, chỉ hội thoại, chỉ code, hoặc tóm tắt từ đó.

### `/clear`

| Lựa chọn | Được | Mất |
|---|---|---|
| **A. Mở ô "Hỏi Claude" với cấu hình của card, card cũ ở nguyên** (khuyến nghị) | Đúng nguyên tắc mỗi card một session. Không mất gì, không đụng card con. Chỉ sửa giao diện | Card cũ vẫn chiếm chỗ tới khi người dùng đóng |
| B. Cất card vào "Đã đóng", mở card trống tại chỗ đó | Giống Claude Code nhất | Đóng card là đóng cả nhánh, nên việc con đang chạy bị dừng |
| C. Giữ card, câu sau mở session mới | Không thêm card | Card hiện những lượt mà Claude không còn nhớ; trái nguyên tắc mỗi card một session |
| D. Bỏ `/clear` khỏi menu | Không phải làm gì | Người quen Claude Code gõ mà không thấy |

Với A, cấu hình lấy từ card chỉ dùng cho câu đó, không đổi mặc định trong Cài đặt.

### `/rewind`

| Lựa chọn | Được | Mất |
|---|---|---|
| **A. Chọn một câu, mở card nhánh từ lượt ngay trước nó, chữ của câu đó nằm sẵn trong ô gõ** (khuyến nghị) | Dùng lại rẽ nhánh đã có, không đụng daemon. Đường cũ còn nguyên để so | File trên đĩa không quay lại; phải nói rõ điều đó |
| B. Cắt các lượt sau ngay trong card | Giống Claude Code nhất | Mất các lượt đã cắt; card con mọc từ những lượt đó mất gốc |
| C. Như A, thêm nút đưa file về như cũ | Đủ cả hai phần | Ghi đè phần người dùng tự sửa; không gỡ được việc do lệnh làm; chạm file mà card khác cùng thư mục vừa sửa |

- Với A, chọn câu **đầu tiên** thì không có lượt nào đứng trước, nên làm như `/clear` A và để sẵn chữ của câu đó.
- C nên là một plan riêng sau A. Nó cần xem trước danh sách file, cảnh báo file đã đổi từ lúc đó, và giữ khóa thư mục khi ghi.
- `/clear` và `/rewind` gõ kèm chữ hiện vẫn lọt tới Claude Code. Giai đoạn này chặn ở giao diện như `/compact`.

Giai đoạn 2 theo A và A không cần luật mới ở daemon. Phần logic thuần nằm trong `src/turns.js`: `ownCommand` nhận ra hai lệnh (các ca ở `scripts/turns-test.mjs`), `rewinds` chọn câu nào quay lại được và rẽ nhánh từ lượt nào. Bảng của `rewinds`:

| # | Card | Danh sách, mới nhất trước (câu → rẽ từ) |
|---|---|---|
| 1 | Card gốc, ba lượt 1, 2, 3 | 3 → 2; 2 → 1; 1 → cuộc trò chuyện mới |
| 2 | Lượt 3 có file đính kèm | Như ca 1, kèm số file để nhắc thêm lại |
| 3 | Như ca 1 nhưng là nhánh, hoặc tách từ một việc | 3 → 2; 2 → 1. Không có câu 1: phần Claude biết trước nó nằm ngoài card |
| 4 | Chưa có lượt nào | Rỗng |
| 5 | Một lượt, không có chữ (card việc bấm "Bắt đầu") | Rỗng |

### Kết quả giai đoạn 2 (29/12)

- **Gần như chỉ sửa giao diện.** Daemon chỉ thêm `msg` vào tin `root`, để card mới giữ đúng cấu hình đã gửi cùng câu. Trước đó card lấy mặc định của bàn, nên câu thứ hai trong card có thể chạy ở chế độ quyền rộng hơn (review độc lập bắt được). `/clear` dùng lại ô "Hỏi Claude", `/rewind` dùng lại "Rẽ nhánh từ đây". Không dùng `rewindFiles`.
- Cấu hình lấy từ card đi theo lần mở ô soạn đó (`cbox.cfg`, hàm `asked` trong `src/app.js`), không ghi vào Cài đặt; bị từ chối gửi thì ô mở lại vẫn còn cấu hình ấy.
- Gõ tay kèm chữ thì `/clear <câu>` để sẵn câu trong ô soạn; `/rewind <chữ>` mở danh sách, chữ còn nguyên trong ô gõ. Cả hai không tới Claude Code. `/reset` và `/new` là tên khác của `/clear` (SDK ghi vậy), nhưng có skill mang đúng tên đó thì skill chạy; daemon biết có skill nào nên daemon xét. Daemon cũng từ chối `/clear`, `/rewind` nếu có câu lọt tới (`desk-command`). Tên khác của `/rewind` thì không, vì lệnh đó qua SDK chỉ báo không dùng được.
- **Đã thử trên mock:** card chế độ riêng, đổi chế độ trong ô soạn, mở lại ô soạn thường, câu giữa, câu đầu, card nhánh, khung mở rộng, chọn bằng phím thật, sáng và tối.
- **Đã thử với Haiku thật** (macOS): bảo nhớ mã A, B, C ở ba câu rồi `/rewind` tới câu B: nhánh chỉ kể mã A, card cũ còn đủ ba câu. `/clear` rồi hỏi "đã bảo nhớ mã nào chưa": "Chưa". Lần thử này cũng bắt được một lỗi mà mock không có (danh sách thiếu câu đầu vì xét nhầm `summary`), đã sửa và có ca test.
- **Còn sót, biết trước:** card tách từ một dòng không có mã (`ref`), được mở lại từ "Đã đóng" mà không có card nguồn, thì câu đầu của nó vẫn được mời quay lại; câu hỏi mới khi đó thiếu cả hội thoại của card nguồn lẫn nội dung việc của dòng ấy. Chữ của câu và card cũ không mất. Để sau: daemon gửi cờ "card này nối từ chỗ khác" trong tin `restore`, `rewinds` xét cờ đó thay cho `ref`.
- **Card tách ra giữ đúng mức quyền đang hiện** (review giai đoạn 2, 30/12): `split` mang theo `cfg` của card nguồn, daemon kiểm rồi ghi vào bản lưu của card con. Trước đó đổi chip từ "Bỏ qua quyền" sang "Hỏi từng lần", chưa gửi câu nào mà rẽ nhánh rồi tải lại trang, thì nhánh về lại "Bỏ qua quyền".
- **Chưa sửa, có từ trước:** chip của **chính card** cũng vậy. Đổi chip mà chưa gửi câu nào rồi tải lại trang thì card hiện lại mức của lần chạy gần nhất, vì daemon chỉ biết cấu hình mới khi có câu mang nó. Sửa thì cần một tin mới từ trang (`cfg {acct, card, cfg}` lúc đổi chip) và một chỗ trong bản lưu cho cấu hình đã chọn mà chưa chạy.
- **Chưa thử:** màn hình chạm, trình đọc màn hình, giao diện trên Windows (bộ test đã chạy ở đó).

## Giai đoạn 3: hook, plugin và `settings.json`

Luật hiện nay ([ARCHITECTURE.md](../ARCHITECTURE.md) mục 2 và mục 7 điểm 10): mở một repo lạ không được phép tự chạy mã hay đổi quyền.

**Trả lời ngắn cho câu "có nạp được phần của người dùng mà không nạp phần của repo lạ không?":**

- **Plugin, phần chữ:** được, khóa giữ nguyên.
- **Hook cá nhân:** về kỹ thuật là được, bằng cách gói thành plugin và khóa riêng hook. Nhưng hook của chính người dùng vẫn có thể chạy mã của repo. Ví dụ hook tự chạy `prettier` sau mỗi lần sửa: `prettier` đọc file cấu hình là mã JavaScript nằm trong repo, và hook chạy ngoài sandbox. (Suy ra từ cách hook chạy, chưa dựng thử ca này.)

| Thứ | Mang lại | Rủi ro | Khuyến nghị |
|---|---|---|---|
| **Plugin cá nhân: skill và lệnh** | Skill quen dùng ở terminal có trong card | Chữ của plugin lái được Claude, như skill cá nhân đang nạp. Mọi thao tác vẫn qua luật quyền | Nạp (3a) |
| **Plugin cá nhân: hook, `bin/`** | Plugin chạy đủ như ở terminal | Như hook cá nhân, thêm việc plugin tự cập nhật thì mã đổi theo | Chưa |
| **Plugin cá nhân: máy chủ MCP** | Công cụ của plugin | Chạy ngoài sandbox. Đã có cơ chế chung cho MCP ở mục 7 điểm 18 | Để plan riêng, đi qua cơ chế đó |
| **Hook cá nhân** | Tự định dạng, ghi log, chặn lệnh, nhắc việc | Chạy ngoài sandbox. Bỏ được thẻ hỏi sửa file, đổi được lệnh sau khi daemon đã xét, có thể kéo theo mã của repo | Chưa (3b) |
| **`settings.json` cá nhân, trừ hook** | Biến môi trường, luật cho phép quen dùng | Luật cho phép làm mất thẻ hỏi; `env` có thể đổi địa chỉ API hoặc đưa bí mật vào mọi lệnh | Không nạp; chỉ nhận luật cấm |
| **`settings.json` của dự án** | Luật chung của nhóm, hook của repo | Người lạ viết. Đã biết từ trước: chỉ cần gõ "hi" là nó chạy được mã, đổi địa chỉ API, tự cho phép lệnh | Không nạp; chỉ nhận luật cấm |

### 3a. Chữ của plugin và luật cấm (duyệt 29/12, chưa code)

- **Không gỡ khóa nào.** Daemon đọc plugin đang bật ở **mức người dùng**, rồi đưa vào `plugins` kèm `skipMcpDiscovery: true`. Plugin do dự án bật thì không bao giờ tính.
- Skill trong `~/.claude` hiện bị cấm đọc để giữ token, nên plugin phải được **chép** sang thư mục tạm như skill cá nhân đang làm. Chỉ chép `skills/` và `commands/`: hook, `bin/`, khai báo MCP không nằm trong bản chép, thành lớp chặn thứ hai.
- Luật cấm trong `settings.json` được **cộng thêm** vào `managedSettings.permissions.deny`, và không bao giờ thay luật `NO_READ`. Dòng `allow`, `ask` và mọi khóa khác bị bỏ.
- **Phải đo trước khi code:** máy có cấu hình quản lý của công ty (nơi `managedSettings` bị bỏ), và Windows.
- Đo xong thì viết bảng đầu vào → đầu ra vào đây, kèm lớp bảo mật nào bị đụng, rồi phiên điều phối đọc trước khi code. Bảng gồm ít nhất: plugin tắt, plugin do dự án bật, đường dẫn trỏ ra ngoài kho plugin, file hỏng, `settings.json` của repo cố nới quyền.

### 3b. Hook cá nhân (không làm, chốt 29/12)

Cách ít nới nhất tìm được: một công tắc trong Cài đặt, **mặc định tắt**; daemon gói khối `hooks` của người dùng thành plugin tạm và đặt `strictPluginOnlyCustomization: ['hooks']`. Việc này gỡ `disableAllHooks` và `allowManagedHooksOnly`, tức là nới một lớp bảo mật, nên cần ba điều kiện:

1. Trên máy mà `managedSettings` bị bỏ thì không được bật. Chưa biết cách nhận ra chắc chắn; chưa có cách thì chưa làm.
2. Lớp dự phòng: gỡ khối `hooks` khỏi `SKILL.md` của repo khi dựng thư mục cấu hình, để thiếu một khóa thì mã của repo vẫn không chạy.
3. Lệnh bị hook đổi phải được xét lại theo luật "việc nguy hiểm mới hỏi". Chưa có cách làm.

Ba điều kiện này còn hai chỗ chưa có lời giải. Nhu cầu hay gặp nhất, được báo khi việc xong, DeskPocket đã có sẵn (mục N2). Vì vậy khuyến nghị là chưa làm.

## Những thứ khác của Claude Code mà card chưa có

Chỉ liệt kê, chưa thiết kế. Cột "Hiện trạng" lấy từ code và các phép đo trên.

| Khả năng | Hiện trạng trong card |
|---|---|
| Agent phụ, kể cả agent tự định nghĩa (`.claude/agents`) | Không có: công cụ này không nằm trong `TOOLS` |
| Skill và lệnh của dự án, của người dùng trong menu `/` | Claude tự dùng được skill, nhưng menu không liệt kê (`backend.commands` rỗng) |
| Lệnh tự viết (`.claude/commands`), output style, `.claude/rules` | Cố ý không nạp |
| `/context`, `/usage` | Gõ tay là chạy (đã đo ở tầng SDK), menu không có. Mức dùng là mục L3 |
| `/code-review`, `/security-review`, `/init` | Claude Code báo là có; chưa thử trong card |
| `/resume` một phiên ở terminal | Chưa có, là mục L2 |
| `/add-dir`: thêm thư mục làm việc | Chưa có |
| `/memory` và bộ nhớ tự động | Tắt (`autoMemoryEnabled: false`) |
| `/permissions`: xem và sửa luật quyền | Chưa có; chỉ có chế độ quyền và "cả card" |
| `/mcp`: xem, tắt, đăng nhập máy chủ | Chỉ báo máy chủ không nối được |
| `/export`: xuất hội thoại | Chưa có |
| `/goal`, `/loop`, việc hẹn giờ | Chưa thử |
| `!lệnh` để tự chạy một lệnh | Chưa có |
| Theo dõi lệnh chạy nền | Chưa có chỗ xem riêng; công cụ `Monitor` không mở |
| Việc song song bằng worktree | Chưa có, là mục L1 |

Nếu chọn một việc làm tiếp sau L4, mình nghiêng về **skill trong menu `/`**: Claude đã dùng được skill, chỉ thiếu chỗ để người dùng thấy và chọn.

## Lựa chọn mình tự quyết, chủ dự án xem lại khi duyệt

1. `/compact` là một lượt trong card, không phải hành động ẩn: nhờ vậy xếp hàng, dừng, lưu và rẽ nhánh dùng lại nguyên.
2. Không hiện số token trước và sau. `post_tokens` là 5.252 trong khi ngữ cảnh thật là 16.420, nên con số đó dễ gây hiểu lầm; vòng ngữ cảnh đã nói đủ.
3. Nén hỏng không phải lỗi của card: card vẫn dùng được, nên không hiện vùng lỗi và nút Thử lại.
4. Báo cả lần Claude tự nén, vì cùng một tin và người dùng nên biết.
5. Trong menu, chọn `/compact` là gửi ngay; muốn dặn thêm thì gõ tay cả câu.

## Thứ tự làm

1. Giai đoạn 1: một phiên, Opus, effort medium. Đụng `daemon/` nên cần review độc lập và chạy test trên Windows.
2. Giai đoạn 2: cùng nhánh, sau khi giai đoạn 1 được review; commit riêng.
3. Giai đoạn 3a: đo và bổ sung plan, phiên điều phối đọc, rồi mới code; đụng cấu hình khóa nên review bảo mật riêng.
4. Giai đoạn 3b: không làm. Mở lại khi có người cần một hook cụ thể và ba điều kiện đều có lời giải.

## Chưa biết

- Windows: mọi điều trong phần "Đã đo", trừ `/compact` và hỏi tiếp sau đó.
- Lúc Claude Code tự nén vì gần đầy: chưa gây ra được trong phép đo; ca 6 của `translate` dựa vào kiểu `trigger: 'auto'` trong SDK.
- Máy có cấu hình quản lý thật: mới giả lập bằng cách bỏ `managedSettings`.
- Agent do plugin khai có được nạp khi giữ khóa không: chưa xem.
- Tài liệu không nói plugin nạp qua SDK có qua bước hỏi tin cậy thư mục hay không.

## Nguồn

- Tài liệu Claude Code: [lệnh trong SDK](https://code.claude.com/docs/en/agent-sdk/skills), [file checkpointing](https://code.claude.com/docs/en/agent-sdk/file-checkpointing), [checkpointing](https://code.claude.com/docs/en/checkpointing), [hooks](https://code.claude.com/docs/en/hooks), [plugins](https://code.claude.com/docs/en/plugins/loading), [settings](https://code.claude.com/docs/en/settings). Đây là bản hiện hành, không chắc khớp từng chữ với 0.3.355; chỗ nào khác thì theo phần đã đo và `sdk.d.ts` của bản đang cài.
