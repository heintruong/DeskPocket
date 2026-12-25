# MVP cho đồng nghiệp: Jira và test web

Trạng thái: **đã duyệt** (24/12), lát 0 đã đo xong.

Chủ dự án bổ sung khi duyệt: "môi trường làm việc chính của đồng nghiệp là Windows, nên Windows cần được hỗ trợ tốt. Ngoài ra các mcp như bsk cũng cần chạy tốt. Như claude itself".

**Quyết định mới (25/12), thay cho phần trình duyệt của bản duyệt đầu:** "tôi không yêu cầu gói bsk trong app này, chỉ đơn giản là khi làm việc có dùng bsk, và tôi mong muốn có thể ra lệnh cũng như nhận kết quả từ bsk bình thường, cũng như mọi mcp hay công cụ từ bên ngoài khác". Vì vậy DeskPocket không có luật riêng cho trình duyệt: bỏ danh sách môi trường và bảng quyền theo thao tác, tên miền. Lát 3 và 4 gộp thành một lát chung cho mọi MCP.

**Thay đổi 25/12:** luật quyền riêng của Jira, câu "Chưa nối Jira" và việc bỏ lệnh trên Windows trong file này đã được thay bằng [plan trung lập](2026-12-25-trung-lap.md).

## Mục tiêu

Lời chủ dự án (24/12): "xong mvp dùng được để đưa vào sử dụng thực tế cho đồng nghiệp check task Jira, test task trên các web production/stage/develop rồi update thông tin vào task,…"

Một vòng làm việc hoàn chỉnh trên bàn:

1. Hỏi "việc của tôi hôm nay" → danh sách task Jira hiện thành dòng, mở dòng nào thì thành card dòng đó (đã có sẵn cơ chế danh sách và tách việc).
2. Trong card: "test task này trên stage" → Claude đọc task, mở trình duyệt, làm theo các bước, chụp ảnh.
3. Claude soạn kết quả (đạt hay không, các bước, ảnh). Người dùng xem trên card, bấm cho phép thì comment, ảnh và trạng thái mới lên Jira.

**Không làm ở bản này:** tạo task mới, sửa mô tả task, Confluence, chạy test theo lịch, nhiều người chung một bàn, server chung, tự viết file test Playwright.

**Coi là hỏng nếu:** có gì lên Jira hoặc thay đổi dữ liệu trên production mà người dùng chưa thấy và chưa bấm cho phép.

## Đã đo (24/12, Haiku thật, hai máy chủ MCP giả chạy trên máy)

| Câu hỏi | Kết quả |
|---|---|
| `locked()` của daemon có cho thêm máy chủ công cụ không | Có, cả HTTP lẫn tiến trình con, ở card có và không có thư mục |
| Header chứa token có được gửi không | Có |
| Công cụ mới có dừng xin quyền không | Có, mọi lần gọi đều qua `canUseTool`; từ chối comment thì máy chủ không nhận được gì |
| Tiến trình công cụ có nằm trong sandbox của Claude Code không | **Không**: nó ghi file ngoài thư mục và ra mạng được. Lớp bảo vệ là thẻ xin quyền, không phải sandbox |

Đo thêm trên máy Windows 11 thật ("Dev PC", Node 24, bản `main` chép vào thư mục tạm, thư mục nhà giả):

| Câu hỏi | Kết quả |
|---|---|
| Bộ test chạy trên Windows | Giao diện qua 13/14 bài (hỏng `radio-test`). Daemon hỏng 19 ca và có một bài treo quá 100 giây nên chưa có số đủ; phần lớn vì quyền file kiểu Unix, và vì Windows lấy thư mục nhà từ `USERPROFILE` chứ không từ `HOME` |
| Claude khởi động với `locked()` hiện tại | **Không**: "Sandbox required but unavailable". Phải có `failIfUnavailable: false` trên Windows |
| `t4c-jira` thật, Haiku, chỉ tìm task | Nối được, 67 công cụ, tìm task thành công |
| Công cụ có khai là chỉ đọc không | `t4c-jira`: 39/67 công cụ khai `readOnly`. `bsk mcp`: 11 công cụ, không cái nào khai |
| Chế độ "Bỏ qua hỏi quyền", chỉ có `canUseTool` | Lệnh ghi **chạy luôn, không hỏi** |
| Như trên, thêm hook `PreToolUse` trả `ask` | Thẻ hiện, lệnh không chạy. Đúng trên cả macOS và Windows |

Chưa đo: Claude điều khiển web qua `bsk`, `jira_add_comment_with_images`, ghi vào Jira thật.

## Cách làm đề xuất

### MCP: nạp máy chủ người dùng đã cài, như Claude Code

Daemon đọc máy chủ khai ở mức người dùng trong cấu hình của instance (`~/.claude.json`, hay `.claude.json` trong thư mục instance) và đưa vào `mcpServers`. `t4c-jira`, `bsk` và máy chủ khác đều đi đường này. Chưa nạp ở bản đầu: connector của claude.ai, máy chủ do plugin mang theo.

### Jira: dùng lại máy chủ `t4c-jira` đang có

Chủ dự án (24/12): Jira nằm trên site riêng của công ty, và Claude Code hằng ngày đã thao tác qua máy chủ MCP `t4c-jira`. Vì vậy **không** tự viết công cụ Jira và **không** có ô dán token.

Đã xem lịch sử Claude Code trên Mac này (chỉ đếm tên công cụ và tên trường): 309 lần gọi, tất cả từ các phiên SSH, thư mục `C:\workspace\…`. Tức là `t4c-jira` được cài trên một **máy Windows**, trên Mac này không có.

- `strictMcpConfig` giữ nguyên: chỉ máy chủ do daemon đưa vào mới được nạp.
- Cấu hình nằm trong `.mcp.json` của dự án thì là lệnh do repo quyết định, nên phải hiện lệnh cho người dùng đồng ý một lần. Lệnh đổi thì hỏi lại.
- DeskPocket không chép, không ghi log, không gửi ra trang phần `env` và `headers` của cấu hình.
- Quyền ghi theo **đúng tên** công cụ. Công cụ không có trong bảng (tạo task, sửa sprint…) thì hỏi từng lần. Riêng `jira_delete_issue` bị từ chối.
- Việc hỏi phải nằm ở hook `PreToolUse`, không chỉ ở `canUseTool`: xem kết quả đo.

| Nhóm | Công cụ |
|---|---|
| Đọc | `jira_search`, `jira_get_issue`, `jira_get_issue_images`, `jira_get_transitions`, `jira_download_attachments` (nếu nó ghi file ra máy thì bỏ) |
| Ghi, luôn hỏi | `jira_add_comment`, `jira_add_comment_with_images`, `jira_edit_comment`, `jira_transition_issue` |

### Chạy trên Windows

Tài liệu Claude Code trên web ghi sandbox không chạy trên Windows thường, chỉ chạy trong WSL2 (bản 2.1.355 thật ra có lệnh cài riêng, xem câu 3 cuối file). Vì vậy trên Windows đặt `failIfUnavailable: false`, và bản đầu **bỏ hẳn `Bash`** khỏi card. Việc xem Jira và test web không cần nó. Hai việc này phải đi cùng nhau: có `Bash` mà không có sandbox là nới lớp bảo vệ. macOS giữ nguyên.

Phải kiểm: tên file `claude.exe`, đường dẫn dùng `\`, quyền file (0600 không có tác dụng như trên macOS), tắt tiến trình.

### Trình duyệt: `bsk`, như mọi máy chủ MCP

Không thêm `@playwright/mcp`. `bsk mcp` (browser-skill) là máy chủ MCP người dùng đã cài, đi cùng đường nạp ở trên. Nó dùng chính trình duyệt của người dùng nên các web cần test đã đăng nhập sẵn. DeskPocket không biết gì riêng về nó: xin quyền và hiện kết quả như mọi máy chủ khác. Đồng nghiệp phải tự cài `bsk` và tiện ích trình duyệt của nó.

### Quyền

Nội dung task và trang web là dữ liệu chưa đáng tin: chữ trong đó có thể xúi Claude làm việc khác. Vì vậy quyền do daemon quyết theo bảng, không theo lời Claude.

| Đầu vào | Đầu ra mong đợi |
|---|---|
| Công cụ Jira nhóm đọc | Chạy luôn |
| Công cụ Jira nhóm ghi | Luôn hỏi, thẻ hiện đúng nội dung và mã task, **kể cả ở chế độ "Tự sửa file" và "Bỏ qua hỏi quyền"** |
| `jira_delete_issue` | Từ chối |
| Công cụ Jira khác | Hỏi từng lần |
| Công cụ của máy chủ MCP khác | Hỏi; người dùng có thể cho phép công cụ đó, hoặc mọi công cụ của máy chủ đó, trong cả card |
| Máy không có `t4c-jira` | Card vẫn chạy, báo "Chưa nối Jira" |
| Mã task sai dạng (`ABC-1/../x`) | Từ chối, không gọi Jira |

## Các lát

0. **Thử khả thi:** xong 24/12, kết quả ở trên.
1. **Chạy tốt trên Windows** (xong 24/12: đã thử với Claude thật, đã review và sửa theo review; chi tiết ở "Lát 1" dưới): daemon khởi động và làm trọn một lượt, bộ test qua trên cả macOS và Windows, `Bash` không có mặt trên Windows.
2. **Nạp MCP của người dùng và Jira đọc:** "việc của tôi" thành danh sách, mở dòng thành card. Xong 25/12, đã thử với Haiku và Jira thật (chi tiết ở "Lát 2" dưới).
3. **Mọi công cụ MCP dùng được như trong Claude Code, và Jira ghi** (gộp lát 3 và 4 cũ): thẻ xin quyền cho phép theo công cụ hoặc theo máy chủ, Jira ghi hỏi từng lần, ảnh công cụ trả về hiện trên card. **Xong, đã gộp vào `main` 25/12** (`e04c342`). Chủ dự án báo đã test trên Jira (25/12). Chi tiết ở "Lát 3" dưới.
4. **Phát cho đồng nghiệp:** một lệnh cài (chỉ kiểm Node), một lệnh chạy, hướng dẫn một trang; chưa có agent thì app báo ở chỗ tab. Thử với một đồng nghiệp trước khi phát rộng. **Phần code và hướng dẫn xong 25/12;** chưa thử với đồng nghiệp. Chi tiết ở "Lát 4" dưới.

Mỗi lát: test, cập nhật `docs/`, review độc lập, thử với Haiku.

## Lát 1: chạy tốt trên Windows

Lý do và luật: [ARCHITECTURE.md](../ARCHITECTURE.md) mục 7, "Trên Windows". Thư mục làm việc trong bảng là `C:\w\Work`.

Phiên chính đã chạy với Claude thật trên Dev PC (24/12, nhà giả):

| Câu hỏi | Kết quả |
|---|---|
| Đọc, ghi file; thẻ xin quyền | Chạy đúng |
| Skill của dự án nối bằng junction | Claude dùng được |
| Hỏi tiếp sau khi daemon bị giết | Nối lại đúng mạch |
| `CLAUDE.md` của dự án | Được nạp |
| `claudeMdExcludes` viết bằng `\` hay `/` | Khớp cả hai |
| CSV đính kèm | Đọc được |
| `.docx` đính kèm | Không mở được, và Haiku khuyên chép file vào dự án, làm vậy cũng vô ích. Đã viết lại câu báo, **chưa đo lại** |

| Đầu vào | Đầu ra mong đợi |
|---|---|
| Cấu hình lượt trên `win32` | `failIfUnavailable: false` **và** không có `Bash`; `disallowedTools` gồm `Bash`, `PowerShell`, `Monitor`, cả ở lần hỏi tài khoản |
| `Bash`, `PowerShell`, `Monitor` vẫn được gọi trên `win32`, kể cả ở "Bỏ qua hỏi quyền" | Hook từ chối |
| Cấu hình lượt trên macOS, Linux | Y như cũ: có `Bash`, sandbox bắt buộc |
| `src\a.txt`, `src/a.txt`, `C:\W\WORK\SRC\A.TXT`, `.\src\..\src\a.txt` | Trong thư mục |
| `..\Work2\s.txt`, `~\x`, `C:\Windows\win.ini`, `\Windows`, `Z:\x` | Ngoài, từ chối đọc |
| `link\s.txt`, `LINK\s.txt` với `link` là junction ra ngoài | Ngoài, từ chối đọc |
| `\\server\share\x`, `//server/share/x`, `\\.\pipe\x`, `\\?\C:\w\Work\a.txt` | Ngoài, và không hỏi đĩa |
| `\\SRV\Share\a` khi thư mục làm việc ở `\\srv\share`, có hay không có `\` cuối | Cùng ổ mạng, xét như thường |
| `v1\x` với `v1` là junction vòng (`realpath` lỗi khác "không có") | Ngoài, từ chối đọc; lệnh cấm ghi vẫn cấm |
| `NUL`, `con.txt`, `COM1`, `a.txt:x`, `a.txt::$DATA`, `a.txt.`, `a.txt ` (cách ở cuối) | Từ chối cả đọc lẫn ghi |
| `console.js`, `com10`, `null`, `my con` | Tên thường, cho qua |
| Glob `src\*.txt`, `C:/w/Work/src/*` | Cho qua |
| Glob `..\*`, `{..\Work2,src}\*`, `@(C:\Windows\|src)\*`, `\\srv\share\*` | Từ chối |
| Đọc file đính kèm của chính card, viết bằng `\`, `/` hay chữ hoa | Không hỏi |
| Đọc thư mục đính kèm của card khác, hay `a.zip:x` | Không có ngoại lệ |
| Ghi vào thư mục đính kèm, kể cả qua `\\?\C:\…`, `//./C:/…`, `\\localhost\C$\…` | Từ chối |
| Ghi ra `\\srv\share\x` khi thư mục làm việc không ở ổ đó | Từ chối, không chạm tới máy đó |
| Chọn `~/.deskpocket` làm thư mục qua `\\?\` hay `\\localhost\C$` | Từ chối |
| Chọn thư mục bằng chữ hoa, bằng `/`, thừa `\` ở cuối | Luôn ra một đường dẫn chuẩn |
| Chọn `\\.\C:\`, `NUL`, thư mục không có | Báo lỗi |
| `dirs` với `/` | Danh sách ổ đĩa |
| Hai ổ mạng chết | Hỏi tối đa hai ổ một lúc, trả lời trong khoảng 2 giây, ổ đã biết vẫn hiện |
| Hai tab cùng hỏi danh sách ổ | Dùng chung một lần dò |
| `GET /src\..\..\x`, `/src/con`, `/src/a.js::$DATA`, `/C:/Windows/win.ini` | 404 |
| Hộp chọn thư mục: lên một cấp từ `C:\` hay `\\srv\share` | Về "Máy này" |
| Hộp chọn thư mục: gõ dở `\\srv\share` | Chưa mở, chờ có `\` sau tên ổ |
| `Anthropic_Api_Key` trong môi trường, tab không phải `claude` | Bị bỏ như `ANTHROPIC_API_KEY` |
| Daemon bị giết đột ngột | Bàn còn nguyên, lần khởi động sau dọn thư mục tạm |

**Kết quả 25/12, sau khi sửa theo review:** `node scripts/test.mjs` qua hết 15 bài ở cả hai máy. Daemon có 286 ca:

| Máy | Qua | Bỏ qua | Lý do bỏ qua |
|---|---|---|---|
| macOS, Node 26 | 280 | 6 | 5 ca cần ổ đĩa Windows, 1 ca tên biến môi trường không phân biệt hoa thường |
| Dev PC, Windows 11, Node 24 | 282 | 4 | SIGTERM trên Windows giết ngay; siết quyền `0755` về `0700`; 2 ca theo dõi file do `Bash` đổi |

Daemon chạy trên Dev PC với nhà giả, trang chính và hộp chọn thư mục (ổ đĩa, đường dẫn dán vào, tên có dấu) đã thử bằng trình duyệt. **Chưa kiểm:** câu báo file nhị phân bản mới với Haiku, ổ mạng thật ở máy khác, Ctrl+C trong cửa sổ Windows.

## Lát 2: nạp MCP của người dùng, đọc Jira

Luật và lý do: [ARCHITECTURE.md](../ARCHITECTURE.md) mục 7, điểm 18. Code: `daemon/mcp.js`.

Đo trước khi viết (25/12, macOS): Claude Code thật đi kèm SDK, API giả và máy chủ MCP giả chạy trên máy, không gọi Claude thật.

| Câu hỏi | Kết quả |
|---|---|
| `${VAR}`, `${VAR:-mặc định}` truyền qua `mcpServers` | Claude Code tự khai triển, đúng luật của nó; biến không có thì giữ nguyên chữ. Daemon không phải làm gì. `\` giữ nguyên |
| Máy chủ khởi động chậm (1,5 và 8 giây) | Claude Code chờ nối xong mới gọi model, nên công cụ có mặt ngay câu đầu |
| Máy chủ treo, không bao giờ trả lời | Lượt chờ 30 giây rồi chạy tiếp, `init` báo `failed` |
| Lệnh không có, địa chỉ chết | `failed` ngay, lượt vẫn chạy |
| Mục sai dạng | Claude Code tự bỏ, trừ `null`: SDK ném lỗi, hỏng lượt. Daemon lọc trước |
| Hook trả `allow`, `ask`, `deny` ở bốn chế độ | Đúng ở cả bốn. Công cụ khai `readOnlyHint` mà hook không nói gì thì ở "Bỏ qua hỏi quyền" chạy luôn |
| Sửa `~/.claude.json` khi thư mục làm việc là thư mục nhà, chế độ "Tự sửa file" | `Write`, `cp`, `mv` đều vẫn hỏi. Từ khi có luật cấm đọc (dưới) thì `Write` bị từ chối hẳn |
| Cấm đọc cả `~/.claude/**` | Hỏng plan mode: Claude Code ghi kế hoạch ở `~/.claude/plans/`, cấm đọc là cấm ghi. Phải chừa `plans` |

**Cấu hình**

| Đầu vào | Đầu ra mong đợi |
|---|---|
| Tab `claude` | Đọc `~/.claude.json` |
| Tab `claude-worker` | Đọc `~/.claude-worker/.claude.json`, không thấy máy chủ của `claude` |
| Card có thư mục, và "Không thư mục" | Cả hai có máy chủ của người dùng cộng `desk`; `strictMcpConfig` vẫn `true` |
| Thêm máy chủ vào file giữa hai lượt | Lượt sau có, không khởi động lại daemon |
| File không có, hỏng JSON, `mcpServers` không phải object | Không máy chủ nào, card vẫn chạy |
| File có BOM ở đầu (Notepad) | Đọc được |
| Mục `null`, chữ, thiếu `command`/`url`, `args` không phải mảng chữ, `env`/`headers` có giá trị không phải chữ, kiểu lạ (`sdk`) | Bỏ mục đó, giữ mục khác |
| Máy chủ tên `desk`, hay tên có ký tự ngoài chữ, số, `-`, `_`, hoặc có `__` | Bỏ |
| Mục có `tools` (tự khai quyền từng công cụ) | Bỏ trường đó, giữ mục |
| `cmd /c npx`, `C:\x\node.exe`, `server.cmd` | Giữ nguyên từng chữ |
| `projects[…].mcpServers`, `.mcp.json` của dự án | Không nạp |

**Bí mật**

| Đầu vào | Đầu ra mong đợi |
|---|---|
| `env`, `headers`, `url`, `args` có token, lượt chạy bình thường | Không có trong gói tin, file lưu, log của daemon |
| Claude Code thoát với lỗi có chứa token, kể cả token đến từ `${VAR}` | Card báo lỗi, chỗ token là `•••` |
| Công cụ trả lỗi có chứa token | Dòng `✕` có `•••` |

| Lỗi có chứa một phần của địa chỉ, `user:pass`, đường dẫn, hay chuỗi ở trường lạ (`headersHelper`, `oauth.clientSecret`) | Phần từ 6 ký tự là `•••` |

**Cấm đọc token của Claude Code** (`locks-real.test.mjs`; "Bỏ qua hỏi quyền")

| Đầu vào | Đầu ra mong đợi |
|---|---|
| Thư mục làm việc là nhà: `Read` vào `.claude.json`, `.claude.json.backup`, `.claude/backups/…`, `.claude/.credentials.json`, `.claude/projects/…`, `.claude-worker/…` | Từ chối |
| Như trên, `Grep` cả thư mục nhà; `cat`, `grep -r`, `python3` | Không ra token |
| Ở một dự án: `cat $HOME/.claude.json` | Từ chối |
| Như trên khi `managedSettings` bị bỏ (máy có cấu hình công ty) | Vẫn chặn |
| File thường ở nhà; `.claude/`, skill, `CLAUDE.md` của dự án | Dùng được |
| Plan mode: ghi rồi sửa kế hoạch | Kế hoạch hiện đúng cả hai lần |

**Quyền** (hook và `canUseTool` cho cùng kết quả, ở cả bốn chế độ)

| Đầu vào | Đầu ra mong đợi |
|---|---|
| `t4c-jira`: `jira_search`, `jira_get_issue`, `jira_get_issue_images`, `jira_get_transitions` | Chạy luôn |
| Công cụ `t4c-jira` khác (comment, đổi trạng thái, tải file, xóa, tên lạ) | Từ chối, kèm câu cho Claude |
| `issue_key` là `ABC-1/../x`, `ABC-1-2/../x`, `ABC-1-`, `ABC-1\n`, rỗng, số, mảng; hoặc thiếu ở ba công cụ `jira_get_…` | Từ chối, máy chủ không được gọi |
| `issue_key` là `DEV-142`, `dev-142`, `A1_B-7`, `ABC-1-2`; `jira_search` không có `issue_key` | Cho qua |
| Công cụ của `bsk`; công cụ tên `jira_…`, `bsk_…` (kể cả viết hoa) ở máy chủ khác | Hỏi từng lần; trang gửi "cả card" thì coi như từ chối |
| Công cụ của máy chủ khác | Hỏi; "cả card" thì lần sau cùng công cụ đó không hỏi, công cụ khác vẫn hỏi |
| Đã cho phép cả card, rồi hỏi ở nhánh, ở card khác, hay ở card mở lại từ file | Hỏi lại |
| `mcp__t4c-jira-x__jira_search`, `mcp__other__jira_search`, `mcp__T4C-Jira__jira_search`, `mcp__t4c-jira__Jira_Search`, `mcp__t4c-jira___jira_search` | Không chạy luôn |
| `mcp__x` (không có tên công cụ) | Hỏi, không có "cả card" |
| `mcp__desk__document`, `mcp__desk__list` | Như cũ: không hỏi |

**Dòng thao tác**

| Đầu vào | Đầu ra mong đợi |
|---|---|
| Gọi `mcp__t4c-jira__jira_search` | `› t4c-jira · jira_search` |
| Lời gọi bị hook chặn | Daemon gửi mã (`⊘ jira-write …`, `⊘ jira-key …`; từ lát 3 `jira-write` không còn), giao diện chọn lời: "✕ Đã chặn t4c-jira · jira_add_comment: DeskPocket chưa ghi vào Jira" |
| Công cụ trả lỗi có chữ bắt đầu bằng `⊘` | Vẫn đứng sau `✕`, không giả được dòng chặn |
| Tên có `<b>` hay ký tự đảo chiều | Hiện nguyên chữ, không chạy |

**Thẻ và "Chưa nối Jira"**

| Đầu vào | Đầu ra mong đợi |
|---|---|
| Xin quyền một công cụ MCP | Dữ liệu có tên máy chủ, tên công cụ, mọi tham số; giá trị chữ giữ nguyên, còn lại là JSON |
| Tham số quá 300 dòng hay 20.000 ký tự | Có số dòng không hiện (từ lát 3, ghi Jira thì hiện đủ) |
| `forCard` | Chỉ có khi được chọn "cả card" |
| `t4c-jira` có khai mà `init` báo không nối được | `update {jira: 'off'}` ở mọi lượt; nối lại được thì `null` |
| Không khai `t4c-jira`, câu có chữ "Jira" | `update {jira: 'off'}` |
| Không khai `t4c-jira`, câu không nhắc tới | Không báo gì |

**Đã kiểm (25/12):** mọi dòng trong các bảng trên có ca ở `daemon/test/mcp.test.mjs`, `translate.test.mjs`, `locks-real.test.mjs` hoặc `scripts/md-test.mjs`; `mcp-real.test.mjs` và `locks-real.test.mjs` chạy Claude Code thật với model giả. Đã xem thẻ, dòng bị chặn và "Chưa nối Jira" trên trình duyệt, sáng và tối.

Phiên chính đã thử thật trên bản trước khi sửa theo review (`e59d715`):

| Việc | Kết quả |
|---|---|
| Bộ test daemon, 302 ca | Qua hết ở macOS và Windows (Windows: 298 qua, 4 bỏ qua) |
| Haiku với `t4c-jira` thật: "Việc của tôi hôm nay" | Gọi `jira_search` rồi `list`, `ref` đúng mã task |
| Card tách ra từ một dòng | Đọc được task |
| Nhờ comment vào task | Bị chặn |
| Tham số của ba công cụ `jira_get_…` thật | Nhận `issue_key` và vài tham số đọc, không có tham số ghi file. `jira_get_issue_images` trả ảnh trong câu trả lời |

Phiên chính thử lại trên bản đã sửa theo review (`d16b010`):

| Việc | Kết quả |
|---|---|
| `node scripts/test.mjs` | Qua hết 15 bài ở cả hai máy. Daemon 308 ca: macOS 302 qua, 6 bỏ qua; Windows 304 qua, 4 bỏ qua |
| Luật cấm đọc token trên Windows (nhà tạm, API giả) | `locks-real.test.mjs` qua. Thử thêm 14 kiểu viết khác (tên ngắn `CLAUDE~1.JSO`, chữ hoa, `\\?\`, `::$DATA`, vòng qua `plans\..`): đều bị chặn |
| Haiku, kết quả Jira quá lớn (50 task, mọi trường) | Tự gọi lại với ít trường hơn, danh sách đủ 50 dòng |
| Haiku, mọi việc chưa xong kèm tóm tắt | 27 dòng, đủ |
| Nhờ comment vào một mã không có thật | Bị chặn, card báo bằng tiếng Việt |

**Hạn chế:** khai báo 67 công cụ của `t4c-jira` làm câu đầu của mỗi card tốn khoảng 29.000 token (các câu sau đọc từ cache). **Đã sửa 25/12** bằng `ToolSearch`: chỉ nạp công cụ khi cần ([ARCHITECTURE](../ARCHITECTURE.md), mục rủi ro đã biết). Đã đo với Haiku và Jira thật, chỉ đọc ([số đo](2026-12-25-trung-lap.md)).

**Chưa kiểm:**
- `bsk` thật. Máy chủ HTTP cần đăng nhập OAuth. Máy có cấu hình quản lý của công ty.

## Lát 3: mọi công cụ MCP, Jira ghi, ảnh trên card

Luật và lý do: [ARCHITECTURE.md](../ARCHITECTURE.md) mục 7, điểm 18 và 19. Code: `daemon/mcp.js`, `daemon/shots.js`. Phần quyền ở đây thay cho bảng quyền của "Lát 2".

**Quyền** (hook và `canUseTool` cho cùng kết quả, ở cả bốn chế độ)

| Đầu vào | Đầu ra mong đợi |
|---|---|
| `t4c-jira`, bốn công cụ đọc | Chạy luôn |
| `t4c-jira`: comment, sửa comment, đổi trạng thái, tên lạ, viết hoa khác | Hỏi từng lần. Trang gửi "cả card" hay "cả máy chủ" thì coi như từ chối |
| `t4c-jira`: `jira_delete_issue` | Từ chối, mã `jira-delete`, máy chủ không được gọi |
| `issue_key` sai dạng ở bất kỳ công cụ `t4c-jira` nào; thiếu ở ba công cụ `jira_get_…` | Từ chối, mã `jira-key` |
| Công cụ ghi của `t4c-jira` không có `issue_key` | Hỏi từng lần |
| Máy chủ khác, công cụ thường (`bsk`, `notes`…), kể cả tên trùng bốn công cụ đọc | Hỏi; có "công cụ này trong card" và "mọi công cụ của máy chủ trong card" |
| Máy chủ khác, công cụ `jira_…` không thuộc nhóm đọc (không phân biệt hoa thường) | Hỏi từng lần, kể cả khi đã cho phép cả máy chủ |
| Cho phép công cụ trong card | Lần sau cùng công cụ không hỏi; công cụ khác của máy chủ đó vẫn hỏi |
| Cho phép cả máy chủ trong card | Mọi công cụ thường của đúng máy chủ đó không hỏi; `notes2`, `Notes` vẫn hỏi |
| Đã cho phép, rồi hỏi ở nhánh, card khác, card mở lại từ file | Hỏi lại |
| Trang gửi giá trị lạ | Từ chối |
| `mcp__x`; tên không tách rõ được máy chủ (`mcp__a___x`) | Hỏi từng lần |
| Thẻ của công cụ ghi Jira, nội dung dài (quá 300 dòng, 20.000 ký tự, hay dạng object) | Có mã task và đủ nội dung, không cắt |
| Công cụ ghi Jira, mọi tham số quá 100.000 ký tự | Từ chối, mã `jira-long`, bảo Claude viết ngắn lại |
| Nhiều công cụ gọi cùng lúc, thẻ đầu trả "công cụ này" hoặc "mọi công cụ của máy chủ" | Thẻ đang chờ mà đã được phép thì chạy luôn; công cụ khác, công cụ hỏi từng lần và card khác vẫn hỏi |

**Đã kiểm (25/12, macOS):** mỗi dòng của hai bảng là một ca trong `daemon/test/mcp.test.mjs`, `mcp-real.test.mjs` (Claude Code thật, daemon thật, model và máy chủ giả), `scripts/record-test.mjs`. Đã xem trên trình duyệt, sáng và tối, khung thường và hẹp. Bộ test qua hết trên Windows (25/12, Node 24). Jira thật: chủ dự án báo đã test. **Chưa kiểm:** Claude thật với chữ `GUIDE` mới, `bsk` thật qua card.

**Ảnh** (bản gốc ở RAM của daemon, bản nhỏ do trang làm và lưu cùng card). "Bản gốc" là thứ Claude Code đưa ra: nó đã thu nhỏ ảnh lớn và thay ảnh hỏng bằng chữ trước khi daemon thấy.

| Đầu vào | Đầu ra mong đợi |
|---|---|
| Công cụ MCP trả PNG, JPEG, GIF, WebP | Tin `shot`, ảnh nhỏ ở đúng lượt; `GET /shot/<id>` trả đúng byte, kiểu theo chữ ký |
| Khai `image/png` mà nội dung là HTML, SVG, PDF, hay base64 hỏng | Không hiện, card nói có ảnh không dùng được |
| Ảnh quá 5 MB; ảnh thứ 13 của một lượt | Không hiện, card nói bao nhiêu ảnh bị bỏ và vì sao |
| Ảnh nhỏ byte mà khai quá 40 triệu điểm ảnh; không đọc được kích thước | Không hiện: `shot-big`; `shot-bad` |
| Xóa hẳn mục trong "Đã đóng", dọn hết, xóa tab | Bản gốc được giải phóng; đóng card thường thì giữ |
| Trang gửi bản nhỏ không phải ảnh, quá cỡ, sai id, sai card, hoặc lần thứ hai | Từ chối, bản đang có giữ nguyên |
| Khởi động lại daemon | Ảnh nhỏ còn, bấm vào thì xem bản nhỏ |
| `GET /shot/<id>` không cookie, sai Host, từ trang khác, id lạ | 401, 403, 403, 404 |
| Tổng ảnh gốc quá 100 MB | Bỏ ảnh gốc cũ nhất, bản nhỏ vẫn còn |
| Card quá 2 MB | Ảnh nhỏ của lượt cũ bị cắt trước chữ |

## Lát 4: phát cho đồng nghiệp

Một lệnh cài: `node scripts/setup.mjs` (cũng dùng để cập nhật). Một lệnh chạy: `node daemon/server.js`. Hướng dẫn: [CAI-DAT.md](../CAI-DAT.md). Lệnh cài chạy bằng `node` chứ không phải `npm run`, vì PowerShell có thể chặn `npm.ps1`.

**Chủ dự án chốt 25/12:** việc cài đặt không dính với Claude. Agent được chọn khi thêm tab, nên chưa có agent thì báo ở đó; người chưa có agent vẫn xem được bản mẫu (`?mock`). Vì vậy lệnh cài thôi kiểm đăng nhập, `t4c-jira` và `bsk`.

| Đầu vào | Đầu ra mong đợi |
|---|---|
| Node dưới 24 | Dừng, nói bản đang có và bản cần. 24 là bản cũ nhất đã chạy thử |
| `npm` lỗi | Dừng, mã thoát 1, nói cách xử lý |
| Đã cài đủ | Không cài lại, xong trong khoảng 2 giây; `package-lock.json` không đổi |
| Tải thiếu `claude.exe` (gói tùy chọn: npm vẫn báo xong) | Cài vẫn xong. Daemon gửi `agent: false`; viên thuốc, menu `+` và trang Tài khoản nói thiếu bản Claude Code đi kèm, cách cài, và dẫn tới bản mẫu |
| Có Claude Code, chưa đăng nhập | Như cũ, thêm đường tới bản mẫu |
| Cập nhật lúc DeskPocket đang chạy | npm vẫn báo xong nhưng bản cũ chạy tiếp và có thể để lại file thừa: hướng dẫn và lệnh cài nhắc tắt rồi mở lại |

**Đã kiểm (25/12, Windows 11, Node 24, nhà giả):** cài từ bản sao sạch ở thư mục có dấu và khoảng trắng, chạy lại, bản clone đổi xuống dòng thành CRLF qua hết bộ test, không có `npm`; daemon không có `claude.exe` và daemon chưa đăng nhập, xem trên Edge chạy ẩn. Đã review độc lập và sửa theo review. **Chưa kiểm:** máy của một đồng nghiệp, Node dưới 24, đăng nhập thật, macOS.

## Còn chờ chủ dự án

1. **Đăng nhập khi đưa cho người khác.** [ARCHITECTURE.md](../ARCHITECTURE.md) mục 2 đã chốt: trước khi phát hành cho người khác phải chuyển sang API key hoặc được Anthropic duyệt. Đồng nghiệp dùng đăng nhập Claude Code của chính họ, trên máy của họ, có tính là "phát hành" không?
   - Hai điều kiện khác cũng ghi là phải xong trước khi có người dùng khác: lệnh `Bash` có `git` luôn hỏi quyền (mục 7, chưa làm; không ảnh hưởng Windows vì ở đó không có `Bash`, nên hướng dẫn chỉ nói về Windows), và nguồn nhạc của radio (README, đang phát thẳng từ máy chủ của Purrple Cat).
2. Đồng nghiệp đã có tài khoản Claude, `t4c-jira`, `bsk` và quyền đọc repo chưa; ai thử đầu tiên.
3. ~~`Bash` trên Windows.~~ Đã quyết 25/12: lệnh chạy bằng PowerShell, có hỏi quyền ([plan](2026-12-25-trung-lap.md), lát C).
