# Luật cấm ở `settings.local.json` và ở `settings.json` của người dùng

Mục L4 của [CAI-THIEN.md](../CAI-THIEN.md), nối tiếp giai đoạn 3a của [plan tương đương Claude Code](2026-12-29-tuong-duong-claude-code.md). Chủ dự án chốt làm 30/12. Chỉ siết thêm: daemon đọc thêm `permissions.deny` ở hai file, mọi khóa khác của hai file đó vẫn không nạp.

## Đo và tra (Claude Code 2.1.355 đi kèm Agent SDK 0.3.355, API giả, nhà giả)

Claude Code tự nạp cả ba nguồn; mỗi ca là một loạt `Read` ở "Bỏ qua quyền". Đo trên macOS; dòng nào đo ở Windows thì ghi rõ.

| Câu hỏi | Kết quả |
|---|---|
| Cộng các nguồn thế nào? | Gộp: luật ở nguồn nào cũng chặn, không nguồn nào gỡ được của nguồn khác. Tài liệu ghi thứ tự quản lý > `--settings` > local > project > user, nhưng với luật cấm thì thứ tự và luật trùng không đổi kết quả |
| `x`, `./x`, `x/**`, `a/b`, `~/x`, `//x` ở file của người dùng | Như ở file của dự án: `a/b` neo ở **thư mục làm việc**, `x` khớp ở mọi tầng |
| `/x` ở file của người dùng | Neo ở **thư mục cấu hình của tab** (`~/.claude/x`, `~/.claude-work/x`), không phải ở thư mục làm việc. Tài liệu cũng nói vậy. Đây là chỗ duy nhất khác file của dự án |
| `/x` ở `settings.local.json` | Neo ở thư mục làm việc, kể cả khi file nằm ở gốc repo |
| Card ở **thư mục con** của repo git | `settings.json`: chỉ của thư mục làm việc. `settings.local.json`: của thư mục làm việc **và của gốc repo** |
| Card ở một **git worktree** | `settings.local.json`: của worktree và của **gốc repo chính** |
| Ngoại lệ của hai dòng trên | Không đọc ở gốc khi gốc là thư mục nhà (đã đo), và khi chạy trên Windows (đã đo ở đó, ca worktree và thư mục con). Tài liệu thêm: khi gốc, `.git` hay `.claude` của gốc không thuộc người đang chạy (chưa đo) |
| `.git` giả trỏ sang repo khác không ghi nhận nó | Không đọc của repo kia. `gitRoot` (`daemon/mcp.js`) đã xét y như vậy |
| Thư mục làm việc là thư mục nhà, tab `claude` | `~/.claude/settings.json` được tính là **cả hai** nguồn: `/x` chặn ở `~/x` lẫn `~/.claude/x` |
| Thư mục làm việc là thư mục nhà, tab `claude-work` | `~/.claude/settings.json` là file **của dự án**. Bản trước cố ý không đọc; nay đọc, cho giống terminal |
| `~/.claude/settings.local.json` khi làm ở thư mục khác | Không đọc. Tab `claude-work` ở thư mục khác cũng không đọc `~/.claude/settings.json` |
| File là symlink ra ngoài | Claude Code đi theo, ở cả ba nguồn |
| Khóa trùng trong JSON | Bản sau thắng, như `JSON.parse` |
| Số, `null` lẫn trong `deny`; BOM | Bỏ riêng mục đó; BOM không sao |
| JSON hỏng, có chú thích hay phẩy thừa; `allow` hay `defaultMode` sai kiểu | Claude Code lặng lẽ bỏ **cả file** |

## Cách làm

- **Nguồn:** `<tab>/settings.json`, `<thư mục>/.claude/settings.json`, `<thư mục>/.claude/settings.local.json` và `<gốc repo chính>/.claude/settings.local.json` (trừ các ngoại lệ ở bảng trên). Bản riêng thì thêm các file của thư mục gốc, như trước. Đọc lại ở mỗi lần tiến trình của card khởi động.
- **`/x` của người dùng** viết lại thành `~/<thư mục cấu hình>/x` ở cả hai chỗ đặt luật. Không đổi thành đường dẫn tuyệt đối: `~` ngắn hơn và dùng được cả khi thư mục nhà ở ổ mạng.
- **Trần tính chung:** 200 luật và 8.000 ký tự cho mọi nguồn cộng lại, vì trần đến từ dòng lệnh của Windows mà mọi luật đều nằm ở đó. Quá thì lượt không chạy (`deny-big`, ở bản riêng còn `deny-big-apart`): bỏ nguồn nào cũng là âm thầm nới. Một file được tính cho hai nguồn (thư mục nhà) thì chỉ đếm một lần. Chỉ khi đọc được ở cả hai vai: một file mà vai dự án không đọc được thì vẫn đếm cho người dùng. Trần 24.000 ký tự cho toàn bộ luật nay áp dụng ở mọi card, để bản nhân đôi đó không làm tràn dòng lệnh; card thường không bao giờ chạm tới nó.
- **Không đọc được:** mỗi nguồn một mã, vì người dùng phải biết sửa file nào: `deny-unread` (đã có, `settings.json` của dự án), `deny-unread-local`, `deny-unread-user`. Lượt vẫn chạy, card nói ra. Trang cũ không biết mã mới thì im lặng, nên `VERSION` lên 26 để nó phải tải lại.
- **Đọc file:** như file của dự án, thêm `readPlain` (`daemon/paths.js`): mở với `O_NONBLOCK`, xét lại bằng `fstat`, nên file bị tráo thành FIFO giữa chừng không làm daemon đứng. File trong repo là symlink ra ngoài thì không đọc và báo. File của người dùng thì đi theo symlink: nhiều người để nó trong kho dotfiles, và đó là file của chính họ.
- **Card "Không thư mục"** nay theo luật của người dùng (không đọc file nào của dự án): card đó vẫn có máy chủ MCP của người dùng, nên `mcp__x__xoa` bị cấm ở terminal thì ở đây cũng phải bị cấm.

## Bảng đầu vào → đầu ra

| # | Đầu vào | Đầu ra |
|---|---|---|
| 1 | Ba file, mỗi file một luật riêng và một luật chung | Đủ các luật, luật chung một lần, đứng sau `NO_READ`, ở cả `managedSettings` lẫn `settings` |
| 2 | `settings.local.json`: `Read(/x)` | Như ở `settings.json` của dự án: neo ở thư mục làm việc |
| 3 | Người dùng: `Read(/x)`, tab `claude` và tab `claude-work` | `Read(~/.claude/x)`, `Read(~/.claude-work/x)`; `x` trong dự án vẫn đọc được |
| 4 | Người dùng: `x`, `a/b`, `x/**`, `~/x`, `//x` | Giữ nguyên; card và Claude Code tự nạp file chặn cùng một tập file |
| 5 | Bản riêng: luật ở `settings.local.json` của thư mục gốc, và luật `~/x`, `//x`, `a/b`, `/x` của người dùng | Chặn đúng ở cả bản riêng lẫn thư mục gốc; `/x` của người dùng không chặn nhầm trong dự án |
| 6 | Thư mục con của repo; git worktree | Có thêm luật ở `settings.local.json` của gốc repo chính, `/x` neo ở thư mục làm việc. `settings.json` ở gốc thì không |
| 7 | Như 6, gốc repo là thư mục nhà, hoặc thuộc người khác, hoặc trên Windows | Không đọc file ở gốc |
| 8 | `.git` giả trỏ sang repo khác | Không đọc file của repo kia |
| 9 | Hai file có thêm `allow`, `ask`, `defaultMode`, `additionalDirectories`, `hooks`, `env`, `apiKeyHelper`, `sandbox`, `enabledPlugins` | Bỏ hết. Claude Code thật: `Write` vẫn hỏi, hook không chạy, `env` không vào lệnh |
| 10 | 200 luật chia ở ba file; rồi thêm một | Chạy; rồi `deny-big`. Tương tự với 8.000 ký tự |
| 11 | Bản riêng, ba nguồn vừa trần ở thư mục gốc nhưng nhân lên thì quá | `deny-big-apart` |
| 12 | `settings.local.json`: JSON hỏng, trống, quá 1 MB, là thư mục, là symlink tới file cất đăng nhập hay `/dev/zero`, là FIFO | Không thêm luật nào từ đó, báo `deny-unread-local`, giữ luật của các file khác, daemon không đứng |
| 13 | File của người dùng hỏng | Như 12, báo `deny-unread-user`. Hỏng cả ba thì báo cả ba |
| 14 | File của người dùng là symlink sang chỗ khác (dotfiles) | Đọc được. Trỏ tới `/dev/zero`: báo `deny-unread-user` |
| 15 | `settings.local.json` của worktree là symlink tới file ở gốc repo chính | Đọc một lần, không báo |
| 16 | Khóa trùng; `deny` không phải mảng; mục là số, `null`, mảng, chuỗi rỗng, `Read(!x)` | Như Claude Code và như file của dự án: bản sau thắng; bỏ mục đó, giữ mục khác |
| 17 | Luật có ký tự điều khiển, dấu nháy, chữ chèn vào hồ sơ sandbox | Không rơi khóa nào: token vẫn cấm, luật bên cạnh vẫn chặn |
| 18 | Một luật xấu dài 65.536 ký tự, các mẫu làm regex chạy lùi | `deny-big`, mỗi mẫu dưới 100 ms |
| 19 | Thư mục nhà, tab `claude`: 200 luật ở `~/.claude/settings.json` | Chạy, không `deny-big`; `Read(/x)` chặn cả `~/x` lẫn `~/.claude/x` |
| 20 | Thư mục nhà, tab `claude-work` | Luật của `~/.claude/settings.json` (là của dự án) và của `~/.claude-work/settings.json` |
| 21 | `managedSettings` bị bỏ (mô phỏng máy công ty) | Luật ở cả hai file mới vẫn chặn |
| 22 | Sửa hai file giữa hai lượt | Lượt sau theo luật mới; file lành lại thì lời báo mất |
| 23 | Card "Không thư mục" | Chỉ luật của người dùng |
| 24 | Bản riêng: `settings.json`, `settings.local.json`, hay cả `.claude` là symlink tới đúng chỗ đó ở thư mục gốc | Luật của thư mục gốc còn nguyên, tính một lần, không báo. File ở thư mục gốc hỏng thì vẫn báo |
| 25 | File của dự án là symlink tới `settings.json` của người dùng, không đọc được ở vai dự án (`.claude` của dự án trỏ tới `~/.claude`; thư mục nhà mà `~/.claude` nằm ở kho dotfiles bên ngoài) | Luật của người dùng vẫn tính vào trần: 200 thì chạy, 201 thì `deny-big` |

## Kết quả

Bài test: `daemon/test/deny.test.mjs` (phần thuần), các ca có số ở cuối `daemon/test/plugins-real.test.mjs` (Claude Code thật, API giả). Ca 2, 3, 4, 6, 19, 20, 21 không viết sẵn đáp án: cùng một bộ file, một bên Claude Code tự nạp ba file như ở terminal, một bên card nạp qua daemon, hai bên phải chặn đúng cùng một tập file, ở sáu chỗ đứng. Claude Code đổi cách hiểu thì bài đỏ.

Đã chạy 30/12, cả bộ: macOS (21 bài script, 845 ca daemon) và Windows (21 bài script, 768 ca daemon, 57 ca khác vốn bỏ qua trên Windows). Một luật xấu dài 65.536 ký tự mất nhiều nhất 14 ms trên macOS, 61 ms trên Windows; có một lượt Dev PC bận đo ra 102 ms ở mẫu 90.000 luật, nên bài đo hai lần và lấy lần nhanh hơn, ngưỡng 100 ms giữ nguyên. Lời mới trên card đã xem ở sáng và tối, bản `?mock`.

**Bài test cũ phải sửa** vì hành vi đổi theo đề bài, đều theo hướng siết:

- `plugins.test.mjs`, ca thư mục nhà: trước khẳng định không đọc file nào, nay khẳng định có luật, ở mọi tab.
- `plugins-real.test.mjs`, card "Không thư mục": trước khẳng định không đọc luật nào, nay khẳng định có luật của người dùng và không có của dự án.
- `wire-test.mjs`: `VERSION` 26; thêm một phép xét là mã nào trong `SKIP_CODES` cũng có lời trên card.

**Còn hở, đã đo:**

- Card tự gỡ được luật ở `settings.local.json` cho lần chạy sau, y như ở `settings.json` của dự án. Ở "Bỏ qua quyền", `Write` và lệnh ngoài sandbox ghi được cả hai file mà không hỏi; lệnh trong sandbox thì không ghi được (đo trên macOS). Ở "Hỏi từng lần" và "Tự nhận sửa file", `Write` hiện thẻ. Đây là V11 trong [CAI-THIEN.md](../CAI-THIEN.md), đang chờ chủ dự án; quyết thế nào thì áp dụng cho cả hai file.
- Luật `Read(~/.claude/skills/<tên>/…)` chặn file gốc nhưng không chặn bản chép skill riêng mà daemon dựng cho card, vì bản chép ở đường dẫn khác. `Skill(<tên>)` thì chặn được cả skill.
- Luật chứa byte 0 làm sandbox của macOS không mở được, nên mọi lệnh của card bị từ chối. Đây là hỏng về phía khóa, và luật như vậy không chặn được gì ở đâu cả, nên để nguyên.

**Khác terminal, cố ý chặt hơn hoặc nói rõ hơn:** file có khóa khác sai kiểu (`allow: 5`) thì terminal bỏ cả file, card vẫn lấy luật cấm trong đó; file của dự án là symlink ra ngoài thì terminal đi theo, card không đọc và báo; quá trần thì terminal vẫn chạy, card không chạy và báo.

**Chưa biết, chưa đo:** máy có cấu hình quản lý thật của công ty (mới mô phỏng bằng cách bỏ `managedSettings`); thư mục nhà ở ổ mạng Windows; Linux; gốc repo thuộc người khác với Claude Code thật (chỉ theo tài liệu).
