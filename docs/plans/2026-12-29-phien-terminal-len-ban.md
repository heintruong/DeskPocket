# Đưa phiên ở terminal lên bàn

**Trạng thái:** chủ dự án duyệt 29/12 theo cả bốn đề xuất. Giai đoạn 1 xong trên nhánh `worktree-l2-phien-terminal`, chờ gộp; kết quả ở cuối file. Giai đoạn 2 để sau. Mục L2 trong `docs/CAI-THIEN.md`.

**Kết luận khảo sát: làm được, và an toàn nếu card là một bản tách ra từ phiên terminal.** Để card ghi tiếp vào chính phiên đó thì không an toàn: khi hai bên cùng mở, mỗi bên mất lượt của bên kia mà không có báo lỗi nào.

## Bốn điểm đã chốt (29/12, theo đề xuất)

1. **Lên bàn rồi thì terminal còn dùng tiếp được không?** Đề xuất: **được, và hai bên tách nhau từ đó.** Card nhớ mọi thứ tới lúc đưa lên. Câu hỏi sau đó ở terminal không sang card, và ngược lại.
2. **Card có cần tự cập nhật khi terminal đang chạy không?** Đề xuất: **chưa.** Làm giai đoạn 1 trước: đưa lên rồi hỏi tiếp ở card. Dùng thử thấy thiếu thì làm giai đoạn 2: card tự hiện thêm lượt mới của terminal cho tới khi bạn hỏi câu đầu ở card.
3. **Chọn phiên ở đâu?** Đề xuất: **một dòng "Tiếp một phiên ở terminal…" trong ô "Hỏi Claude"**, mở ra danh sách phiên gần đây của tab đang xem, mọi thư mục, mới nhất trước. (Đổi 30/12, V7: tên mục là "Tiếp một phiên Claude Code…", phiên thiếu thư mục thì ẩn.)
4. **Card hiện lịch sử cũ tới đâu?** Đề xuất: **50 lượt gần nhất**, gồm câu bạn hỏi, câu trả lời và các bước đã làm. Claude vẫn nhớ phần cũ hơn. Phiên đã `/compact` thì chỉ hiện được phần sau lần compact cuối.

## Kết quả khảo sát

Môi trường đo: macOS, sau đó Windows 11 (Node 24); Agent SDK 0.3.355 (Claude Code 2.1.355 đi kèm). Claude Code thật chạy trong terminal giả lập, API model giả, thư mục nhà tạm. Không đọc `~/.claude` thật, không gọi Claude thật.

### Đã kiểm, bằng chạy thử

| Câu hỏi | Kết quả |
|---|---|
| Liệt kê phiên của terminal | `listSessions()` thấy, kể cả khi terminal đang mở: tên, câu đầu, thư mục, giờ sửa. Có `includeProgrammatic: false` thì chỉ còn phiên của terminal, không lẫn phiên của card |
| Đọc hội thoại | `getSessionMessages()` trả câu hỏi, câu trả lời, lời gọi công cụ. Sau `/compact` chỉ còn bản tóm tắt và phần sau đó. Lệnh `!`, `/lệnh` lẫn trong đó dưới dạng thẻ như `<bash-input>` |
| Hỏi tiếp theo id, terminal đã đóng | Được, Claude nhớ đủ. Đóng rồi mở lại ở terminal cũng thấy lượt của daemon |
| **Hỏi tiếp cùng id khi terminal còn mở** | **Mất lượt, không báo lỗi.** Daemon hỏi Q6, terminal hỏi Q7: terminal không biết Q6. Daemon hỏi tiếp Q8 thì không biết Q7. Sau khi terminal đóng, lần nối kế tiếp mất hẳn Q6 và Q8 |
| Tách (`forkSession`) khi terminal đang rảnh hoặc đang chạy | An toàn. File phiên gốc không thêm dòng nào từ daemon, terminal chạy tiếp như thường |
| Tách giữa lúc terminal đang làm dở | Nếu tách ở cuối, câu đang làm dở đi theo sang card. Thêm `resumeSessionAt` là câu trả lời xong gần nhất thì không còn |
| Biết terminal có đang mở không | `claude agents --json` cho mã phiên, `status` (`idle`, `busy`, `waiting`), thư mục. Terminal thoát thì mất khỏi danh sách |
| Quyền có theo sang không | Không. Terminal ở `bypassPermissions`, card tách ra vẫn chạy `default` |
| Lời hướng dẫn của DeskPocket (`GUIDE`) | **Không có tác dụng** ở card này: phiên giữ lời hướng dẫn gốc của terminal. Công cụ `document`, `list` vẫn có |
| Nhiều tab | `listSessions` chọn thư mục theo `CLAUDE_CONFIG_DIR` của tiến trình đang gọi nó |
| Tốc độ | 1.500 phiên: liệt kê 50 phiên hết 34 ms, trong tiến trình con riêng 147 ms. Đọc phiên khoảng 60 MB hết 161 ms |
| **Thử trọn luồng** | Phiên terminal đang bận → bản ghi card → file bàn → daemon hiện có mở lại → hỏi hai câu. Card nhớ đúng, terminal hỏi tiếp không mất gì. Không sửa dòng nào trong `daemon/` |

### Đo trên Windows (29/12, trước khi viết giao diện)

Giống macOS: liệt kê và đọc đúng khi terminal đang mở, trạng thái `busy` đúng, card tách ra hỏi hai câu đúng mạch, phiên gốc không thêm dòng nào từ daemon, danh sách không lẫn phiên của card. `claude agents --json` hết 126 ms.

### Theo tài liệu Claude Code và Agent SDK

- Mở một phiên ở hai nơi thì cả hai ghi chung một file và có thể thiếu tin; tài liệu khuyên dùng `--fork-session` ([sessions](https://code.claude.com/docs/en/sessions)). Khớp với kết quả đo.
- Dạng file hội thoại là chuyện nội bộ, có thể đổi ở mọi bản. Vì vậy chỉ đọc qua hàm của SDK, không tự đọc file.
- `claude agents --json` là cách được hỗ trợ để đọc trạng thái phiên từ bên ngoài ([agent view](https://code.claude.com/docs/en/agent-view)). Trang đó ghi "research preview".
- Phiên bị xóa sau `cleanupPeriodDays`, mặc định 30 ngày.

### Suy ra

- Terminal và card cùng sửa một thư mục thì có thể đè nhau: khóa thư mục của DeskPocket chỉ biết các card. Chuyện này đã có từ trước, nhưng tính năng này làm nó dễ gặp hơn, nên giao diện phải nhắc.
- Thẻ của lệnh `!`, `/lệnh` và cờ của bản tóm tắt compact không có trong tài liệu SDK, nên bản SDK sau có thể đổi. Khi đó card chỉ hiện thừa vài dòng thẻ, không mất câu nào. Bài test với Claude Code thật sẽ báo khi nâng SDK.

### Chưa kiểm

- Phiên của app Claude desktop và phiên chạy nền (`claude --bg`) có nằm trong danh sách không.
- Phiên có việc hẹn giờ (`/loop`) khi tách thì việc hẹn có đi theo không.
- Phiên thật tạo bởi bản Claude Code cũ hơn. (Claude thật đã thử 30/12, kết quả ở cuối file.)

## Mục tiêu

Người dùng bắt đầu việc ở terminal, rồi muốn theo dõi và hỏi tiếp ở chỗ dễ nhìn hơn.

**Xong là khi:** chọn một phiên terminal trong danh sách, card hiện lên với lịch sử của nó, hỏi tiếp thì Claude nhớ đúng chuyện cũ, và phiên ở terminal không mất gì.

**Không làm ở bản này:**

- Card và terminal dùng chung một phiên.
- Đưa card về terminal bằng một nút. Phiên của card vẫn mở được ở terminal bằng `claude --resume <mã>`, đã thử.
- Đổi tên, xóa hay sửa phiên của terminal.
- Khóa thư mục giữa card và terminal.
- Hiện ảnh, tài liệu, diff của phần lịch sử cũ.

## Card đến từ terminal khác card thường ở đâu

| Thứ card thường có | Card từ terminal |
|---|---|
| Mã session và tin cuối của từng lượt, để hỏi tiếp và rẽ nhánh | Có, lấy từ phiên. Câu đầu tiên luôn tách ra session mới |
| Câu hỏi, câu trả lời, các bước | Có, 50 lượt gần nhất |
| Model, mức suy nghĩ | Theo ô soạn lúc đưa lên |
| Chế độ quyền | Luôn "Hỏi từng lần" |
| Thành quả, tài liệu, ảnh, danh sách việc | Trống. Có từ câu hỏi mới trở đi |
| File đính kèm | Chỉ còn số file, không mở lại được |
| Lời hướng dẫn của DeskPocket | Không có, nên Claude có thể ít tự đưa tài liệu và danh sách ra bàn hơn |

## Người dùng thấy gì (giai đoạn 1)

1. Trong ô "Hỏi Claude" có dòng **"Tiếp một phiên ở terminal…"**.
2. Bấm thì mở danh sách 50 phiên gần nhất của tab đang xem. Mỗi dòng: tên phiên, thư mục, sửa cách đây bao lâu, và nhãn **"Đang mở ở terminal"** nếu có. Trên cùng có ô lọc theo tên và thư mục.
3. Danh sách trống thì ghi "Tab này chưa có phiên nào ở terminal."
4. Chọn một phiên: card hiện giữa màn hình, trạng thái "Đã xong", không gì tự chạy.
5. Ngay dưới lượt cuối lấy từ terminal có một ghi chú, tùy trường hợp. Plan đầu để nó ở đầu card; đổi khi làm, vì card dài mở ra ở cuối hội thoại nên không ai thấy.
   - "Tách từ phiên ở terminal tới đây. Câu hỏi từ đây không sang terminal."
   - Phiên còn mở thì thêm: "Lúc tách, terminal còn đang mở: hai bên cùng sửa một file thì có thể đè nhau."
   - Terminal đang làm dở một câu thì thêm: "Câu chưa làm xong ở terminal không có trong card. Hai bên cùng sửa một file thì có thể đè nhau."
6. Thư mục của phiên không còn thì card chỉ để xem, như card thường gặp chuyện đó.
7. Đưa cùng một phiên lên hai lần thì được hai card riêng.

## Cách làm

Dựng **bản ghi card** từ phiên terminal rồi cho đi đúng đường của card đọc từ file. Không thêm cách chạy lượt nào: cờ `cut` có sẵn ở `Turn` làm `route` luôn tách từ `lastUuid`.

- **`daemon/terminal.js`** (mới), hai phần:
  - Phần đọc: chạy một tiến trình Node con với môi trường của tab (`envFor`), gọi `listSessions`, `getSessionInfo`, `getSessionMessages`. Dùng tiến trình con vì SDK chọn tab theo biến môi trường, mà một daemon phục vụ nhiều tab cùng lúc. Trạng thái đang mở lấy từ `claude agents --json`.
  - Phần thuần: `cardOf({ info, messages, status, cfg })` → bản ghi card. Dùng lại `createTranslator` và `apply`, nên dòng bước, câu trả lời và tóm tắt giống card thường.
- **`daemon/saved.js`**: `adopt(card, make, codeOf)`, dùng chung phần dựng card với `reopen`, trả tin `restore`.
- **Giao thức** (`src/wire.js`, tăng `VERSION`):
  - `term-list {acct}` → `ok {list: [{id, name, folder, at, status}]}`, `status` là `null`, `idle`, `busy` hoặc `waiting`.
  - `term-open {acct, session, cfg}` → tin `restore`, rồi `ok {id}`.
  - Mã từ chối: `term-gone` (phiên không còn), `term-empty` (không có câu nào để hiện), `term-fail` (không đọc được). Lời do giao diện chọn.
- **Bản ghi card** thêm một trường `origin: {from, turn}` cho dòng ghi chú (`from`: `terminal`, `terminal-open`, `terminal-busy`; `turn`: id lượt cuối lấy từ terminal). Trường này có trong `src/record.js`, nên còn sau khi mở lại app.
- **Giao diện**: `backend.terminal {list, open}`, tùy chọn như `backend.closed`. Mock có vài phiên mẫu.

### Bảo mật

**Không nới lớp nào.** Lớp phải giữ nguyên:

- Agent vẫn bị cấm đọc `~/.claude.json*`, `~/.claude/`, `~/.claude-*/`: `NO_READ`, `denyRead` của sandbox và `store` không đổi. `daemon/test/locks-real.test.mjs` phải qua nguyên vẹn.
- Cấu hình khóa cho mọi `query()`, luật quyền, các lớp localhost: không đổi.

**Lớp bị đụng tới, và vì sao vẫn an toàn:**

| Thay đổi | Vì sao an toàn |
|---|---|
| Daemon đọc thêm hội thoại của terminal trong `projects/` của tab | Cùng người dùng, cùng máy. Daemon vốn đã đọc cấu hình MCP, skill và `CLAUDE.md` ở đó. Chỉ đọc, qua hàm của SDK |
| Trang web xin được danh sách và nội dung phiên | Qua đủ `Host`, `Origin`, cookie như mọi tin. Trang chỉ gửi mã phiên dạng UUID và tên tab, không gửi đường dẫn |
| Nội dung phiên nằm thêm ở `~/.deskpocket/` | Cùng mức với card thường: file `0600`. Chỉ câu hỏi, câu trả lời và dòng bước rút gọn; không chép kết quả công cụ |
| Chữ trong phiên có thể đến từ file lạ | Đi qua `readCard` và cùng đường escape với card thường. Không gì chạy trước khi bạn gửi câu mới |
| Thư mục lấy từ phiên | Qua `unfit` như mọi card, xét lại ngay trước mỗi lần chạy |

Khi làm xong thì ghi điều này vào `docs/ARCHITECTURE.md` mục 7, cạnh điểm 10 và 17.

### Bảng `cardOf`

| # | Đầu vào | Kết quả |
|---|---|---|
| 1 | Hai câu hỏi, hai câu trả lời, phiên đã dừng | Hai lượt `done`, mỗi lượt có `sid`, `lastUuid` là câu trả lời của nó, `cut: true`; card `done` |
| 2 | Câu hỏi → gọi `Read` → kết quả → trả lời | Một lượt, một dòng bước `› Read a.txt`, nội dung file không có trong bản ghi |
| 3 | `status: 'busy'`, lượt cuối chưa trả lời xong | Bỏ lượt cuối, `lastUuid` là của lượt trước |
| 4 | `status: 'waiting'` | Như ca 3 |
| 5 | `status: 'idle'` | Giữ đủ mọi lượt |
| 6 | Đã dừng, câu cuối chưa có câu trả lời nào | Lượt cuối `stopped`, không có `lastUuid` |
| 7 | Không biết trạng thái (`claude agents` lỗi), lượt cuối chưa kết thúc bằng câu trả lời | Coi như đang bận: bỏ lượt cuối |
| 8 | Chỉ có một lượt và nó đang làm dở | `null` → `term-empty` |
| 9 | Phiên đã compact | Bản tóm tắt không thành lượt; card có `trimmed` |
| 10 | Tin của `/lệnh` và kết quả của nó | Không thành lượt |
| 11 | `!echo chao` rồi Claude trả lời | Một lượt, câu là `! echo chao` |
| 12 | Tin của subagent (`parent_tool_use_id` khác `null`) | Bỏ |
| 13 | Câu hỏi kèm hai ảnh | Lượt có chữ của câu, đếm hai file đính kèm |
| 14 | 80 lượt | 50 lượt cuối, có `trimmed` |
| 15 | Bản ghi vượt 2 MB | `trim` sẵn có cắt lịch sử cũ |
| 16 | `cfg.mode` là `bypass` | Card ở `ask` |
| 17 | Tin sai hình dạng (`message` là `null`, thiếu `content`) | Bỏ tin đó, không ném |
| 18 | Không có tên phiên | Tên lấy từ câu hỏi đầu |
| 19 | Tin báo việc nền đã xong (`origin.kind` khác `human`) và câu trả lời cho nó | Không thành lượt; câu trả lời vào lượt trước |
| 20 | Đã dừng hoặc rảnh, lượt cuối dừng ở lời gọi công cụ hay kết quả của nó | Lượt cuối `stopped`, vẫn có `lastUuid` |
| 21 | Công cụ báo lỗi | Không có dòng `✕`: nó mang chữ của kết quả công cụ |
| 22 | Đang bận với một `/lệnh` chưa có trả lời | Không mất lượt nào, ghi chú nói có câu chưa xong |
| 23 | Đang bận, câu cuối là câu gõ thêm khi Claude đang làm câu trước (`isQueuedCommand`) | Bỏ cả hai: đó là một việc. Câu trước đã dừng hẳn hay đã trả lời xong thì ở lại |
| 24 | Như ca 23 nhưng đã làm xong | Câu trước `done`, thân trống (giao diện ghi "Claude trả lời gộp ở lượt sau") |
| 25 | Công cụ trả về ảnh | Không có ảnh và không có ghi chú lỗi ảnh |

### Bảng `term-list`, `term-open`

| # | Đầu vào | Kết quả |
|---|---|---|
| 1 | Tab `claude` và tab `claude-x`, hỏi cùng lúc | Mỗi tab đúng phiên của mình |
| 2 | Có cả phiên của card | Phiên của card không nằm trong danh sách |
| 3 | Tab chưa có phiên nào | Danh sách rỗng, không lỗi |
| 4 | `claude agents` lỗi hoặc quá 5 giây | Vẫn có danh sách, `status` là `null` |
| 5 | Tiến trình đọc lỗi hoặc quá 15 giây | `term-fail`, tiến trình bị hủy |
| 6 | `session` là `../../x`, chuỗi trống, số | `term-gone`, không chạm đĩa |
| 7 | UUID đúng dạng nhưng không có, hoặc của tab khác | `term-gone` |
| 8 | Thư mục của phiên đã xóa | Card hiện, chỉ để xem (`folder-gone`) |
| 9 | Thư mục nằm trong `~/.deskpocket` | Card hiện, chỉ để xem (`folder-own`) |
| 10 | Mở cùng phiên hai lần | Hai card, hai id |
| 11 | Đưa lên, khởi động lại daemon, rồi mới hỏi | Vẫn tách đúng chỗ, phiên gốc không đổi |
| 12 | Phiên bị Claude Code dọn sau khi đưa lên | Lỗi `session-gone` và cách xử lý sẵn có |
| 13 | Danh sách: thư mục không còn trên máy, là symlink, nằm trong `~/.deskpocket`, hay chứa cả chỗ tạm của DeskPocket | Phiên không có trong danh sách; 50 phiên là 50 phiên còn hiện |
| 14 | Danh sách, Windows: thư mục gõ khác chữ hoa thường | Vẫn có, `folder` là đường dẫn thật |

## Giai đoạn

1. **Đưa lên và hỏi tiếp.** Đo trên Windows trước; kết quả khác macOS thì dừng và báo. Rồi tới daemon kèm test, rồi giao diện.
2. **Tự cập nhật theo terminal** (chỉ làm nếu câu 2 trả lời là có). Daemon đọc lại phiên vài giây một lần, chỉ khi trang đang mở và card chưa được hỏi câu nào. Hỏi câu đầu thì thôi theo dõi. Cần plan ngắn riêng.

Giai đoạn 1 đụng `src/controls.js`, `src/bridge.js`, `src/mock.js` và `src/wire.js`, có thể trùng với mục khác đang làm song song, nên trước khi báo xong phải gộp `main` mới nhất vào nhánh và chạy lại mọi bài test.

## Lựa chọn mình tự quyết

1. Luôn tách, kể cả khi terminal đã đóng. Một luật thì không phải đoán terminal có mở lại không.
2. Đọc bằng tiến trình con, không đổi `CLAUDE_CONFIG_DIR` của daemon.
3. Không tự chèn lời hướng dẫn DeskPocket vào câu đầu: lời đó chưa đo với Claude thật.
4. Danh sách gồm mọi thư mục, vì người dùng thường nhớ việc hơn là nhớ thư mục.

## Kiểm tra

- Hai bảng trên thành `daemon/test/terminal.test.mjs`; thêm một bài với Claude Code thật và API giả cho ca "phiên gốc không đổi".
- `node scripts/test.mjs` trên macOS và Windows.
- Trên cả hai máy, thư mục nhà tạm: terminal đang mở, đang bận, đã đóng, đã compact; rồi hỏi tiếp ở cả hai bên.
- Trình duyệt tích hợp, sáng và tối, console không lỗi: danh sách dài, danh sách trống, card nhiều lượt, card chỉ để xem.
- Một lần với Haiku thật: hỏi chuyện cũ, xem Claude có nhớ không. Phần này dùng một phiên trong `~/.claude` thật, nên hỏi chủ dự án trước khi chạy.
- Tài liệu sửa cùng lúc: `docs/ARCHITECTURE.md` (mục 5, 6, 7), `docs/UI-SPEC.md` (mục 4, 5), hai file README.

## Kết quả giai đoạn 1 (29/12)

**Đã kiểm, bằng chạy thử** (Claude Code thật, API model giả, thư mục nhà tạm; không đụng `~/.claude*` hay `~/.deskpocket` thật):

- Hai bảng ở trên thành 39 ca trong `daemon/test/terminal.test.mjs`. Hai ca chạy Claude Code thật: đưa lên, mở lại app, hỏi hai câu, phiên gốc giữ nguyên từng byte; và phiên còn việc nền chưa xong, hỏi rồi bấm Dừng. `node scripts/test.mjs` qua hết trên macOS và Windows; `locks-real.test.mjs` không sửa dòng nào.
- Terminal thật đang mở, trên cả hai máy: câu hỏi trong card không sang terminal, câu hỏi ở terminal không sang card, câu đang làm dở không theo sang, phiên gốc không có dòng nào do daemon ghi. Trên Windows danh sách hết 339 ms, đưa lên hết 508 ms; trên macOS 126 ms và 190 ms.
- Giao diện, sáng và tối, console không lỗi: danh sách dài, lọc, bàn phím, danh sách trống, card nhiều lượt, card chỉ để xem, tải lại trang. `scripts/ui-check.mjs` có thêm bước này và qua hết trên macOS và Windows.

**Review trước khi gộp tìm ra, đã sửa** (các ca 19 đến 22 là từ đây):

- Phiên còn việc nền chưa xong (dev server chẳng hạn): câu đầu trong card báo xong với câu trả lời rỗng, Claude vẫn chạy và nút Dừng không dừng được. Sửa ở `run` trong `daemon/sessions.js`, chỗ mọi card cùng đi qua.
- Tin báo việc nền hiện thành câu người dùng hỏi; terminal bị đóng giữa lúc làm thì lượt dở hiện "Đã xong"; một tin sai hình dạng làm hỏng cả lần đọc.

**Review độc lập lần hai tìm ra, đã sửa** (ca 23 đến 25): câu gõ thêm giữa chừng làm nửa việc đang chạy theo sang card và hiện "Đã dừng"; ghi chú sai về ảnh của công cụ; trên Windows, thư mục gõ khác chữ hoa thường làm card báo mất thư mục (Claude Code ghi đúng chữ đã gõ, đo trên Dev PC).

**Gộp với `main` có N1, N2, L3, L4 (30/12).** `VERSION` thành 18. `/compact`, `/clear`, `/rewind` ở card từ terminal chạy như card thường; `/rewind` không mời quay lại trước lượt đầu khi card đã bị cắt phần đầu, vì trước nó còn chuyện không nằm trên card. Card từ terminal đã đóng tìm được theo nội dung trong "Đã đóng". Hai ca test mới, một ca chạy Claude Code thật.

**Thử với Claude thật (30/12, chủ dự án đồng ý; Haiku, macOS).** Dữ liệu DeskPocket nằm ở thư mục tạm (`dir` của `createAccounts`), `~/.deskpocket` thật không đổi. MCP riêng của người dùng không bật trong lần thử này. Mỗi card hỏi hai câu, không dùng công cụ nào.

| Phiên | Đưa lên | Hỏi tiếp | Phiên gốc |
|---|---|---|---|
| Đã đóng, 36 KB, ở repo tạm từ 22/12, có một lượt bị dừng | 2 lượt, 181 ms | Chép đúng câu đầu của phiên, nhớ câu vừa hỏi | Mã băm khớp |
| Terminal tự mở, đang rảnh | 1 lượt, `terminal-open`, 171 ms | Như trên | Mã băm khớp; terminal hỏi tiếp vẫn nhớ chuyện của nó |
| Vẫn terminal đó, đang viết một bài dài | 2 lượt xong, câu đang làm không theo sang, `terminal-busy`, 187 ms | Như trên | Mã băm khớp lúc card trả lời xong; terminal làm xong bài của nó |

Câu đầu ở card luôn fork, câu sau nối vào bản tách; bản tách không hiện lại trong danh sách. Danh sách 50 phiên trong 790 phiên thật hết khoảng 150 ms. Phiên chỉ có một `/lệnh` thì báo `term-empty`, đúng ca 8.

Thấy thêm: danh sách có cả phiên của app Claude desktop (`entrypoint: claude-desktop`), và phiên có thư mục `C:\…` không có trên máy này, đưa lên thì chỉ để xem. Chủ dự án chốt 30/12 (V7): giữ mọi phiên, đổi tên mục thành "Tiếp một phiên Claude Code…", ẩn phiên thiếu thư mục.

**Chưa kiểm:** Claude thật trên Windows; card dùng công cụ hay MCP với Claude thật sau khi tách; phiên đang chạy của app Claude desktop, phiên nền `claude --bg`, phiên có việc hẹn giờ; phiên do bản Claude Code cũ hơn 2.1.355 tạo.
