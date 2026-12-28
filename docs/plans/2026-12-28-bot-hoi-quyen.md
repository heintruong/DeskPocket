# Bớt hỏi quyền: công cụ đã cài là để dùng

**Trạng thái:** chủ dự án yêu cầu 28/12, sau khi thử bản 0.2.1 trên máy Windows của đồng nghiệp (bản release tải về). Đã code trên nhánh `bot-hoi-quyen`, test qua trên macOS và Windows (Dev PC), thử thật bằng Haiku trên macOS; chưa thử thật trên Windows, chưa commit.

## Lời chủ dự án (28/12)

- "Việc hạn chế sử dụng này là không cần thiết và gây phiền." (t4c-jira cài ở mức người dùng không gọi được, cài lại trong dự án thì được.)
- "Công cụ được cài trên máy là để dùng, nên không có lý do gì bị chặn, và cần thiết thì cũng phải đọc file ở ngoài, không chặn."
- "Người dùng chọn thì phải cho dùng, không yêu cầu bật gì thêm" (về cờ `--allow-bypass`); "chọn chế độ này thì đổi màu nút chế độ cho nguy hiểm tí là được".
- "Các nút Model, Chế độ, mức suy nghĩ khi click vào thì chỉ nên show nội dung thuộc lĩnh vực của nó."
- "Hỏi rất nhiều dù đã chọn chế độ không hỏi"; "cái gì cho phép một lần rồi thì mọi lệnh liên quan nó không cần hỏi lại"; "chỉ có lệnh nguy hiểm như xóa dữ liệu hoặc đọc giá trị private mới cần hỏi".

## Luật mới

Một nguyên tắc cho mọi nền tảng: **chỉ hỏi khi việc đó nguy hiểm** (xóa dữ liệu, đọc giá trị riêng tư, ghi ra ngoài thư mục). Chế độ "Bỏ qua quyền" không hỏi gì.

| Việc | Hỏi từng lần | Tự nhận sửa file | Plan mode | Bỏ qua quyền |
|---|---|---|---|---|
| Đọc file, trong hay ngoài thư mục (Read, Glob, Grep) | không hỏi | không hỏi | không hỏi | không hỏi |
| Đọc file có tên riêng tư (bảng dưới) | hỏi | hỏi | hỏi | không hỏi |
| Đọc chỗ cất đăng nhập của Claude Code (`~/.claude.json*`, `~/.claude*` trừ `plans/`) | cấm | cấm | cấm | cấm |
| Sửa file trong thư mục | hỏi | không hỏi | không sửa | không hỏi |
| Sửa file ngoài thư mục | hỏi | hỏi | không sửa | không hỏi |
| Lệnh thường | không hỏi | không hỏi | như cũ | không hỏi |
| Lệnh nguy hiểm (bảng dưới) | hỏi | hỏi | như cũ | không hỏi |
| Lệnh bị sandbox chặn, gọi lại ngoài sandbox (macOS, Linux), không nguy hiểm | không hỏi | không hỏi | như cũ | không hỏi |
| Công cụ MCP của máy chủ người dùng đã cài | không hỏi | không hỏi | như cũ | không hỏi |
| Công cụ MCP có tên xóa (`delete`, `remove`, `drop`, `destroy`, `purge`, `wipe`, `erase`) | hỏi | hỏi | như cũ | không hỏi |
| Máy chủ MCP do `.mcp.json` của repo khai, lần đầu mở | hỏi một lần, nhớ mãi (như cũ) | như bên | như bên | không hỏi, không ghi nhớ |
| Tìm web, mở trang (WebSearch, WebFetch) | không hỏi | không hỏi | như cũ | không hỏi |
| Câu hỏi lựa chọn, duyệt kế hoạch | như cũ | như cũ | như cũ | như cũ |

Thẻ hỏi nào cũng giữ nút **cho cả card** như hiện nay: đã cho phép một lần thì card đó không hỏi lại loại việc đó.

**Lệnh nguy hiểm** (`risky` trong `daemon/sessions.js`, xét chữ của lệnh sau khi bỏ dấu nháy):

- Xóa dữ liệu: `rm`, `rmdir`, `unlink`, `shred`, `del`, `erase`, `rd`, `Remove-Item` (và bí danh `ri`), `Clear-Content`, `Clear-RecycleBin`, `Format-Volume`, `format`, `mkfs`, `dd`, `diskpart`, `truncate`, `find … -delete`, `git reset --hard`, `git clean`, `git push --force`/`-f`, `git branch -D`, `git checkout --`/`git restore`, `drop table|database`, `truncate table`, `delete from`.
- Đọc giá trị riêng tư: lệnh có mẩu chữ khớp tên riêng tư (bảng dưới), hoặc `printenv`, `env` đứng một mình, `Get-ChildItem Env:`, `security find-…-password`, `cmdkey`.

**Tên riêng tư** (`secret`, dùng chung cho Read/Glob/Grep và lệnh): một đoạn đường dẫn là `.env` hoặc `.env.*`, `.ssh`, `.aws`, `.gnupg`, `.netrc`, `.npmrc`, `.pypirc`, `.git-credentials`, `.docker/config.json`, `.kube/config`; tên file `id_rsa*`, `id_ed25519*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `*.keystore`; hoặc tên chứa `credential`, `secret`, `token`, `password`, `passwd`.

Đây là phép xét chữ: một script tự xóa file, hay lệnh ghép tên trong biến, sẽ lọt. Chủ dự án chấp nhận đổi lấy việc không bị hỏi liên tục.

## Bảng đầu vào → đầu ra

| Đầu vào | Kết quả mong đợi |
|---|---|
| Read `C:\Users\x\tool\README.md` (ngoài thư mục), mọi chế độ | Chạy, không thẻ |
| Read `~/.claude/skills/a/SKILL.md`, `~/.claude.json` | Từ chối như cũ |
| Read `.env` trong thư mục, chế độ hỏi | Thẻ hỏi; bấm "cả card" thì lần đọc tên riêng tư sau không hỏi |
| Read `~/.ssh/id_rsa`, Bỏ qua quyền | Chạy, không thẻ |
| Read `\\server\share\x` trên Windows | Từ chối như cũ (chỉ hỏi đĩa đã gửi đăng nhập Windows) |
| `node --version`, `npm test`, `bsk open …`, `git status`, `git commit` | Chạy, không thẻ, mọi chế độ trừ Plan |
| `Get-Content C:\other\a.txt` (PowerShell, đường dẫn ngoài thư mục) | Chạy, không thẻ |
| `rm -rf build`, `Remove-Item x`, `git reset --hard`, chế độ hỏi hoặc tự nhận sửa file | Thẻ hỏi, có nút "cả card" |
| `r""m x` (PowerShell, nháy chen giữa) | Thẻ hỏi: xét sau khi bỏ nháy |
| `cat .env`, `type C:\Users\x\.aws\credentials` | Thẻ hỏi |
| Lệnh nguy hiểm, Bỏ qua quyền, Windows và macOS | Chạy, không thẻ |
| macOS: lệnh bị sandbox chặn, Claude gọi lại với `dangerouslyDisableSandbox`, lệnh thường | Chạy, không thẻ |
| macOS: gọi lại ngoài sandbox, lệnh nguy hiểm, chế độ hỏi | Thẻ hỏi, ghi rõ ngoài vùng an toàn |
| `mcp__t4c-jira__get_issue`, `mcp__t4c-jira__add_comment` | Chạy, không thẻ |
| `mcp__x__delete_issue`, chế độ hỏi | Thẻ hỏi, có nút cho công cụ này và cho cả máy chủ |
| `mcp__x__delete_issue`, Bỏ qua quyền | Chạy, không thẻ |
| Chọn "Bỏ qua quyền" khi daemon chạy không có cờ nào | Nhận, lượt chạy |
| Daemon chạy với `--allow-bypass` (bản cũ quen tay) | Cờ bị bỏ qua, không lỗi |
| Card mở lại từ file lưu có chế độ lỏng hơn "hỏi" | Về "hỏi" như cũ (`lowered`) |
| Máy chủ MCP mức người dùng, lệnh là `npx` hay file `.cmd` trên Windows | Mở được: mọi máy chủ stdio đi qua `mcp-run.js`; mức người dùng đứng ở thư mục nhà, của dự án đứng ở thư mục của card |
| Máy chủ khai ở `projects[<thư mục nhà>]` hoặc `projects[<thư mục cha của cwd>]` trong `~/.claude.json` | Có trong card, đứng ở thư mục đã khai; trùng tên thì mục gần `cwd` hơn thắng |
| Máy chủ khai ở dự án không liên quan | Không nạp, như cũ |
| Máy chủ người dùng đã tắt cho dự án này (`/mcp`) | Không nạp, như cũ |
| Hai công tắc trong Cài đặt → Quyền | Còn, đổi nghĩa: bật thì cả lệnh nguy hiểm, cả công cụ MCP có tên xóa cũng không hỏi |
| Plan mode | Không đổi gì |
| Card "Không thư mục" | Không có lệnh, như cũ; máy chủ MCP của người dùng thì có |

## Giao diện

- Ba nút Model, Chế độ quyền, Mức suy nghĩ: mỗi nút mở menu của riêng nó.
- Chọn "Bỏ qua quyền" thì nút chế độ đổi sang màu cảnh báo (token có sẵn), ở card, ở ô soạn và trong Cài đặt.
- Lời mô tả chế độ và hai công tắc trong Cài đặt → Quyền viết lại theo luật mới.

## Lớp bảo vệ bị nới (theo yêu cầu của chủ dự án)

1. **Đọc ra ngoài thư mục không còn bị cấm.** Một trang web hay ticket chứa lời dụ có thể khiến Claude đọc file bất kỳ trên máy rồi gửi đi bằng công cụ khác. Còn lại: cấm đọc chỗ cất đăng nhập của Claude Code, hỏi với tên riêng tư, cấm ổ mạng lạ trên Windows.
2. **Lệnh thường không hỏi nữa**, kể cả lệnh chạm ra ngoài thư mục, lệnh `git` trên Windows (`.git/config` của repo lạ chạy được chương trình), và lệnh gọi lại ngoài sandbox trên macOS. Trên Windows không có sandbox: lệnh chạy với toàn quyền của người dùng.
3. **"Bỏ qua quyền" bật từ giao diện**, không cần `--allow-bypass`, và không hỏi gì: cả lệnh trên Windows, lệnh ngoài sandbox, công cụ MCP, máy chủ MCP của repo.
4. **Công cụ MCP không hỏi** trừ tên xóa: ghi Jira, gửi tin… chạy thẳng.
5. **WebFetch, WebSearch không hỏi.**
6. **File đính kèm của card khác đọc được nếu biết đường dẫn**: hệ quả của mục 1. Ghi vào đó vẫn bị cấm.

7. **`Grep` một thư mục có file riêng tư bên trong thì không hỏi** (chỉ xét đường dẫn được viết ra), nay ở cả ngoài dự án. Riêng `Grep` cả thư mục nhà hay thư mục cha của nó thì hỏi.
8. **Lệnh PowerShell nhắc tới `\\server\share` không hỏi nữa** (hệ quả của mục 2): Windows có thể gửi thông tin đăng nhập tới máy đó.
9. **Nút "cả card" trên thẻ lệnh nay phủ mọi lệnh của card**, gồm lệnh ngoài sandbox; trước có mức chỉ phủ lệnh trong sandbox.

Thêm một lớp mới để bù cho mục 2 (`store` trong `daemon/sessions.js`): hook từ chối, ở mọi chế độ, lệnh có chữ `.claude.json` (kể cả bản sao lưu và của instance khác), `.credentials.json`, mục Keychain `Claude Code-credentials`, hoặc thư mục cấu hình ở thư mục nhà (`~/.claude`, `~/.claude-<tên>`, trừ `skills/` và `plans/`). Đây là phép xét chữ, **không phải lệnh cấm chắc chắn**: lệnh ngoài sandbox và mọi lệnh trên Windows vẫn đọc được chỗ cất đăng nhập nếu không nhắc tên nó (một script, `grep -r x ~`, mẫu `~/.cl*`). Trước đợt này các lệnh đó phải qua thẻ hỏi.

Kết quả review trước khi ra bản (28/12): các điểm 7 đến 9 và giới hạn của `store` do review chỉ ra; đã sửa thêm `risky` (`rd/s/q`, `clc`, `rimraf`, `git push +nhánh`, `git checkout .`, `git stash drop`…).

Giữ nguyên: bảo mật localhost của daemon, cấm công cụ đọc file (Read, Glob, Grep) vào chỗ cất token, file đính kèm chỉ đọc, từ chối đường dẫn thiết bị và tên lạ trên Windows, khóa cấu hình dự án (`projectConfigRoot`, không nạp hook hay `settings.json` của repo), card mở lại từ file lưu hạ về "hỏi".

## Chưa làm trong đợt này

- Plugin, command, agent trong `~/.claude` vẫn không nạp.
- Chưa biết chắc vì sao t4c-jira trên máy đồng nghiệp không nạp (không có cấu hình máy đó). Hai sửa đổi về MCP ở trên phủ hai khả năng hợp lý nhất: máy chủ mức người dùng không mở được trên Windows vì không qua `mcp-run.js`, hoặc máy chủ được khai cho thư mục nhà.

## Các bước

- [x] **1.** Daemon: luật mới ở hook và `permit`, bỏ cờ `--allow-bypass`, MCP (stand-in cho mọi máy chủ stdio, nạp thêm `projects[nhà, thư mục cha]`); test cho mọi dòng của bảng; `docs/ARCHITECTURE.md`, README. Phiên phụ Opus.
- [x] **2.** Giao diện: ba menu riêng, màu nút chế độ, lời văn Cài đặt → Quyền; `docs/UI-SPEC.md`. Phiên chính.
- [x] **3.** `node scripts/test.mjs` trên macOS và trên Windows (Dev PC), thử thật bằng Haiku, xem sáng và tối. Phiên chính.
