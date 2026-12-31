# Ghi chú phát hành cho bản kế tiếp (bản nháp)

**Trạng thái:** đã dùng cho bản `v0.3.0`, phát hành 31/12 (chủ dự án chốt số bản 31/12). Soạn 30/12 theo [ARCHITECTURE.md](../ARCHITECTURE.md) mục 11, bổ sung 31/12. Bản trước là `v0.2.2` (28/12).

**Soạn từ:** 219 commit từ `v0.2.2` tới commit "Bản 0.3.0", 17 plan được thêm hay sửa trong khoảng đó, và [CAI-THIEN.md](../CAI-THIEN.md). Bản nháp đầu soạn ở `527abd0` (166 commit); phần sau đó được đối chiếu lại 31/12 theo từng commit không phải commit gộp.

**Phải rà lại trước khi dùng:**

- Mục "điện thoại" và "xem mọi file" lấy từ README và plan của hai phần đó; người soạn không làm hai phần này.
- Đã chạy lại hai lệnh ở mục 11 ngày 31/12 và bổ sung: luật cấm ở cài đặt riêng, giữ phiên 30 ngày, nút đứng yên khi card dài ra, xóa bản riêng, chạy tiếp khi vắng, canh lượt treo.
- Bản tiếng Việt ở cuối là bản rút gọn, như các bản trước.

## Bản tiếng Anh (dán vào `--notes`)

```markdown
## What's new

- **Your desk on your phone.** On a phone the desk becomes a list: start work, answer permission requests, open any card in full. Several pages and devices can be open at once and stay in step. Off by default. It opens only inside a private, encrypted network such as Tailscale, or at an HTTPS address of your own, never on plain Wi-Fi.
- **Two jobs in the same git repo.** Turn on "Bản riêng" (own copy) and the card works in its own git worktree, so it does not wait for the folder. "Đưa về" brings its changes back to your folder, uncommitted. Edits to different parts of a file are merged; if both sides changed the same lines, nothing is touched and the card names the file. **Cài đặt → Bản riêng** lists every own copy: hold the button to delete one. Its work stays on its `deskpocket/…` branch, uncommitted changes included; files ignored by git (`.env`, `node_modules`) are lost, and the page names them first. A copy no card uses and nobody touched is deleted by itself.
- **Continue any Claude Code session.** Bring a session you started in the terminal or the Claude desktop app onto the desk as a card ("Tiếp một phiên Claude Code…"). The card is a copy that branches off; the original session is not changed.
- **See any file Claude makes.** Images, PDFs, video and audio that a card creates or edits open from the card.
- **Find and tidy.** Find any card by typing a few words (`/` or `⌘/Ctrl + F`), accents optional. Gather cards into a named frame, fold it, sort it. One button puts the whole desk in a grid, with undo.
- **Old cards can still be asked.** Claude Code deletes conversations after 30 days, including the ones behind your cards. DeskPocket now keeps the conversations of the cards on the desk and in "Đã đóng", unless you or your company set `cleanupPeriodDays` yourself, or DeskPocket has not run for about three weeks while you kept using Claude Code. If your company sets the retention period through server-managed settings, MDM or the Windows registry, DeskPocket cannot see it and keeps card conversations longer than that.
- **Work keeps running with no page open.** Close every page and the running cards carry on. The computer shows a notification when a card finishes or needs you (on macOS it carries the Script Editor icon for now).
- **A stuck step is interrupted.** A step that stands still for 15 minutes, or 60 minutes while a tool is running, is interrupted and Claude is told to find another way. A run that goes on for 30 minutes gets a reminder to check itself, without being interrupted. The card shows a "DeskPocket can thiệp" line each time; a step interrupted twice that is still stuck becomes an error with "Thử lại".
- **Buttons stay where they are while a card grows.** A button you are about to press no longer slides away when new text makes a card taller.
- **Closed cards.** Read a closed card without reopening it, and search the "Đã đóng" list by what was said in the cards.
- **`/compact`, `/clear` and `/rewind` inside a card.** `/compact` really compacts the session; `/clear` opens a fresh card with the same folder, model and mode; `/rewind` opens a branch from just before the turn you pick. The old card and the files on disk stay as they are.
- **Plugins.** Skills and commands of the plugins you enabled in Claude Code are loaded (not their hooks, MCP servers or programs).
- **Plan usage on the tab.** Each account tab shows how much of the plan's limits is used and when they reset.
- **A prompt to turn on notifications** when you come back after missing something.
- **Model, mode and effort chips are remembered** when the page reloads.
- **The desk rests when nothing is running.** An open desk with no running card used most of a CPU core; now it uses almost none.

## Changes to permissions and safety

- **`permissions.deny` rules are honored**, in own copies too: the project's (`.claude/settings.json`, `.claude/settings.local.json`) and yours (`~/.claude/settings.json`, or the tab's own config folder). Cards without a folder follow your rules as well. All files together can hold up to 200 rules or 8,000 characters; above that the card does not run and says so. If one of the files cannot be read, the card names it. Nothing else in these files is loaded.
- **A skill cannot give itself tools.** Skills are loaded through a filtered copy, so an `allowed-tools` line in a skill does not let it run tools without asking, also on machines with company-managed Claude Code settings. Skills from plugins also lose `model` and `effort`, so a plugin cannot switch a card to another model.
- **Some personal skills are skipped.** A personal skill made of per-file symlinks, or one that points into `~/.claude/plugins`, is no longer loaded: this closes a way for Claude Code's sign-in files to reach a card. The terminal names each skipped skill.
- **"Đưa về" keeps what it replaces.** A file with uncommitted changes that "Đưa về" replaces or removes is kept under `~/.deskpocket-wt`, and the card says how many files and where. If your branch got new commits after the own copy was made, every file it replaces is kept. Nothing there is cleaned up automatically; after 200 times or 1 GB for one own copy, "Đưa về" refuses until you make room in **Cài đặt → Bản riêng** (Settings → Own copies).
- **Own copies on Windows have no sandbox.** On macOS the git commands of an own copy run in a sandbox. On Windows there is none: DeskPocket checks the repo's git configuration first and refuses repos that include other config files, declare their own programs, or have symlinks in sensitive places.
- **"Tự cho phép" stays on when the last page closes.** It used to turn itself off. If it is on, commands that would have asked you run while you are away too. It is still off after DeskPocket restarts.
- **A split-off card uses the permission mode shown on its chip.** It used to copy the mode of the previous run.
- **"Bỏ qua quyền" survives a page reload.** A card you just switched to it stays that way after reloading the page; restarting DeskPocket lowers it again.

## Good to know

- Do not go back to an older version once a card has been compacted, also when Claude compacted it on its own: the older version cannot read that card. If you must go back, copy `~/.deskpocket` somewhere else first.
- A page left open from the older version must be reloaded after the update.
- An own copy cannot be created when the repo is on a different drive than your home folder (macOS, Linux), or, on macOS, when your `~/.gitconfig` declares hooks or filters. The message says which.
- On a computer that draws without a graphics card, moving the mouse over cards on a desk with 100 or more cards is slower than before.
- A tool that really needs more than 60 silent minutes is interrupted like a stuck one.
- Do not go back to an older version once a card shows a "DeskPocket can thiệp" line: the older version cannot read that card.

The zip version asks to update when you open it.

---

Tiếng Việt: dùng bàn từ điện thoại (mặc định tắt, chỉ qua mạng riêng như Tailscale hoặc địa chỉ HTTPS của bạn); "Bản riêng" cho hai việc trong cùng một repo git và nút "Đưa về"; tiếp một phiên Claude Code có sẵn thành card; xem ảnh, PDF, video, âm thanh mà Claude tạo ra; tìm card, khung, sắp xếp lại bàn; đọc và tìm trong kho "Đã đóng"; `/compact`, `/clear`, `/rewind` trong card; skill và lệnh của plugin; mức dùng của gói trên tab; card để quá 30 ngày vẫn hỏi tiếp được (DeskPocket giữ cuộc trò chuyện khỏi bị Claude Code dọn; công ty đặt thời hạn lưu qua máy chủ quản lý, MDM hay registry thì DeskPocket không thấy và giữ lâu hơn); lời gợi ý bật thông báo; chip model, chế độ, effort được nhớ khi tải lại trang; bàn không còn ngốn CPU khi không có gì chạy. Về quyền và an toàn: luật `permissions.deny` của dự án (cả `settings.local.json`) và của riêng bạn được tôn trọng, tổng cộng tối đa 200 luật hoặc 8.000 ký tự; skill không tự cấp công cụ cho mình được; skill cá nhân dạng symlink từng file bị bỏ qua; "Đưa về" giữ lại bản cũ của file nó thay ở `~/.deskpocket-wt` (không tự dọn, trần 200 lần hoặc 1 GB); trên Windows bản riêng không có sandbox; "Bỏ qua quyền" vừa chọn nay còn sau khi tải lại trang. Đừng quay về bản cũ khi đã có card từng nén; cần thì chép `~/.deskpocket` ra chỗ khác trước. Đóng hết trang thì việc vẫn chạy và máy báo khi card xong hay cần bạn; "Tự cho phép" không còn tự tắt khi hết trang; bước đứng im 15 phút (60 phút khi có công cụ đang chạy) bị ngắt và card ghi "DeskPocket can thiệp".
```

## Đối chiếu ba nguồn

| Nguồn | Có trong ghi chú | Cố ý không đưa vào |
|---|---|---|
| Commit từ `v0.2.2` | Mọi nhóm thay đổi người dùng thấy được, theo các lần gộp: xem mọi file, tìm kiếm và khung, sắp xếp lại bàn, kho "Đã đóng", thông báo, mức dùng, phiên Claude Code, ba lệnh trong card, plugin và luật cấm, lọc skill, bản riêng và "Đưa về", lưu chip, điện thoại, bàn không nghỉ | Sửa test, tài liệu, script đo và `ui-check`; các bản sửa sau review mà người dùng không thấy khác (mất dữ liệu ở "Đưa về" chưa từng tới tay người dùng vì tính năng chưa phát hành) |
| Plan | 12 plan tính năng đều có dòng tương ứng | `2026-12-30-do-do-muot.md` chỉ góp dòng "bàn nghỉ" và dòng rê chuột ở "Good to know" |
| `CAI-THIEN.md` | N1 tới N4, L1 tới L4, V6, V9, V10, V12, V13, V14, V23, V25 | V11, V24: giới hạn hẹp, ghi ở tài liệu kỹ thuật; T2: dòng "Old cards" (làm sau khi soạn bản nháp); T3, T4: các dòng "Work keeps running", "A stuck step", "Tự cho phép" và hai dòng cuối ở "Good to know", thêm 31/12 theo báo cáo của phiên làm hai việc đó và đối chiếu với plan, UI-SPEC; câu "không quay về bản cũ khi card có dòng DeskPocket can thiệp" khớp ARCHITECTURE mục 11 (bản trước `VERSION` 28) và đã thêm vào CAI-DAT mục 6; V14: đã sửa 31/12 nên bỏ dòng nút "Tách ra" ở "Good to know" và thêm dòng "Buttons stay"; T1, L5 tới L8: chưa làm |

## Việc phải làm khi phát hành

Theo mục 11: tăng `version` trong `daemon/package.json`, chạy hết test trên macOS và Windows, commit và push `main`, tạo `DeskPocket.zip` bằng `git archive`, rồi `gh release create` với thẻ `v` cộng đúng số bản. Trước đó nên thử một vòng với Claude thật (Haiku) trên bản sẽ phát hành: từ lúc gộp các nhánh chiều 30/12 chưa có lần thử nào.
