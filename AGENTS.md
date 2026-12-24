# DeskPocket: quy ước làm việc cho agent

File này dành cho **mọi agent** làm việc trên repo: Claude Code, Codex, Cursor… Đọc hết trước khi sửa code. Mâu thuẫn giữa file này và thói quen mặc định của agent thì **file này thắng**. Mâu thuẫn giữa file này và chỉ dẫn trực tiếp của chủ dự án thì **chủ dự án thắng**.

## 1. Dự án đang ở đâu

- DeskPocket là "bàn làm việc" để làm việc với Claude bằng **card trên canvas** thay cho khung chat. Tổng quan và cấu trúc thư mục: [README.md](README.md). Kiến trúc hệ thống, các quyết định đã chốt và kết quả rà kiến trúc: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Giai đoạn hiện tại: đã nối Claude thật (lát 1), mỗi card là một việc (lát 2, [plan](docs/plans/2026-12-22-lat-2-card-la-mot-viec.md)), và mỗi tab một tài khoản với bàn riêng ([plan](docs/plans/2026-12-23-tai-khoan.md)); tab là một instance Claude Code ở thư mục nhà ([plan](docs/plans/2026-12-23-instance-claude.md)).** Claude chạy local qua daemon và Agent SDK ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)). Mở với `?mock` thì vẫn là kịch bản giả trong `src/mock.js`. Bàn được lưu ở `~/.deskpocket/` và mở lại được, card cũ hỏi tiếp đúng mạch, đóng card là cất vào kho "Đã đóng" để mở lại sau ([plan](docs/plans/2026-12-24-lat-3-luu-tru.md)). Chưa có: devlog.
- Thế mạnh cạnh tranh của sản phẩm là **giao diện**: đẹp, dễ thương nhưng chuyên nghiệp, tạo hứng thú làm việc. Thay đổi về giao diện phải giữ được chất lượng đó, theo [docs/DESIGN.md](docs/DESIGN.md) (tinh thần thiết kế, bố cục, thành phần, chữ, chuyển động, lời văn).
- **Chưa có PRD cho business logic.** Đừng tự quyết các điểm ở mục 6.
- `lucky-desk.html` ở thư mục gốc là bản prototype một file cũ, đã được thay bằng `index.html` + `src/`. Không sửa file đó.

## 2. Chạy và kiểm tra

```bash
cd daemon && npm install      # một lần
node daemon/server.js         # daemon + giao diện, http://localhost:5180 (tùy chọn --port N, --allow-bypass)
python3 scripts/serve.py      # chỉ giao diện với mock (?mock), http://localhost:5180, đã tắt cache
node scripts/test.mjs         # mọi bài kiểm tra, không gọi Claude thật. Chạy riêng một bài: node scripts/<tên>-test.mjs, daemon: node --test daemon/
```

- App dùng ES module, **phải mở qua server**, không mở thẳng file được.
- Cổng 5173 trên máy này đang bị một app khác chiếm. Đừng đổi về 5173.
- Mỗi tab của daemon thật là một instance Claude Code của máy: `~/.claude` hoặc `~/.claude-<tên>`, cũng là đăng nhập mà terminal đang dùng. Danh sách tab nằm ở `~/.deskpocket/`. Test **không được đụng** `~/.claude*` và `~/.deskpocket` thật: dùng thư mục tạm làm thư mục nhà giả (`home` của `createAccounts`, hoặc `HOME` tạm), không chạy `claude auth` thật.
- **Không có test tự động cho giao diện.** Một thay đổi chỉ được coi là xong khi:
  1. `node scripts/test.mjs` qua hết;
  2. đã mở app trên trình duyệt và **chạy thử đúng luồng bị ảnh hưởng**, xem console không có lỗi;
  3. với thay đổi về hình ảnh: đã chụp màn hình hoặc tự xem bằng mắt, ở **cả chế độ sáng và tối**.
- Khi báo kết quả, nói rõ đã kiểm tra những gì và **chưa** kiểm tra được những gì (âm thanh, thiết bị khác…).

## 3. Ranh giới kiến trúc: không được phá

| Ranh giới | Quy tắc | Tài liệu |
|---|---|---|
| Giao diện ↔ backend | Backend (`src/bridge.js` nối daemon; `src/mock.js` khi mở `?mock`) **chỉ** thay đổi bàn làm việc qua `desk` API. Giao diện không biết gì về task, devlog hay Claude | [docs/UI-SPEC.md](docs/UI-SPEC.md) mục 5–6 |
| Màu sắc, hình khối | CSS **chỉ** dùng biến token (`var(--card)`…). Không viết màu cứng, không viết CSS riêng cho `[data-mode=dark]`. Thêm token thì thêm vào `REQUIRED_TOKENS` trong `scripts/check.mjs` và vào `docs/THEMES.md` | [docs/THEMES.md](docs/THEMES.md) mục 2 |
| Vòng đời card | Hợp đồng nằm ở `src/life.js`: 4 khoảnh khắc bắt buộc (`appear`, `celebrate`, `charge`, `disappear`) và danh sách trạng thái chung (`defineState`). Mọi hiệu ứng, âm thanh vòng đời và dáng vẻ trạng thái đi qua `life` và **phong cách** đang chọn (`states` của phong cách). Không gắn hiệu ứng hay màu trạng thái thẳng vào card hoặc CSS | [docs/THEMES.md](docs/THEMES.md) mục 4 |
| Nhân vật | Asset nhân vật là **dữ liệu** trong `assets/characters/`, đúng chuẩn bộ nhân vật (dạng chuỗi hoặc sprite sheet PNG). Card lưu **số ô** (`charSlot`), không lưu nhân vật | [docs/CHARACTERS.md](docs/CHARACTERS.md) |
| Luật card | Hỏi tiếp trong card, rẽ nhánh, đóng cả nhánh, hỏi lại khi hủy… theo đúng spec | [docs/UI-SPEC.md](docs/UI-SPEC.md) mục 3 |
| Trình duyệt ↔ daemon | Daemon không biết giao diện, giao diện không biết SDK. Giữa hai bên chỉ có JSON gọi card bằng id. Code mới trong daemon gửi **mã và dữ liệu**, lời văn cho người dùng do giao diện chọn (câu tiếng Việt có sẵn trong daemon sẽ dọn cùng việc đa ngôn ngữ, sau MVP). Daemon bắt buộc có các lớp bảo mật localhost | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) mục 4–7 |

Cần phá một ranh giới thì **dừng lại và hỏi** chủ dự án trước. Đừng tự làm rồi giải thích sau.

## 4. Quy trình

1. **Tính năng mới hoặc thay đổi hành vi:** brainstorm → viết plan ngắn → chủ dự án duyệt → mới code. Plan nằm trong `docs/plans/<ngay>-<ten>.md` nếu dài hơn vài dòng.
   - Plan đụng logic thuần (`src/wire.js`, `layout.js`, `turns.js`, `folders.js`, `daemon/`) thì phần yêu cầu kèm bảng **đầu vào → đầu ra mong đợi**, gồm cả ca sai và ca biên. Mỗi dòng của bảng thành một ca trong bài test. Giao diện không cần bảng này.
2. **Sửa lỗi:** tìm nguyên nhân gốc trước. Sửa ở chỗ mọi luồng cùng đi qua, không vá từng chỗ.
3. **Cập nhật tài liệu trong cùng lần thay đổi.** Đổi hành vi, API, token, chuẩn asset… thì sửa `docs/` ngay, không để "làm sau". Tài liệu trong `docs/` là hợp đồng cho người viết theme, vẽ nhân vật và backend sau này.
4. **Git:**
   - Mỗi tính năng hoặc lỗi làm trên một nhánh riêng, không làm thẳng trên `main`.
   - **Chỉ commit hoặc push khi chủ dự án yêu cầu.**
   - Không commit khóa API, `.env`, hay file tải về chưa rõ giấy phép.
5. **Báo cáo:** ngắn gọn, bằng tiếng Việt, nói cái gì đã chạy và đã kiểm tra, cái gì còn giả lập hoặc chưa kiểm tra.
6. **Lỗi lặp lại:** trước hết đưa vào máy kiểm (`scripts/check.mjs` hoặc một bài test). Chỉ khi không kiểm tự động được mới viết thành quy tắc trong file này. Quy tắc chỉ bị xóa khi thứ nó bảo vệ không còn, hoặc đã có máy kiểm thay nó.

### Về các bộ quy trình cho agent (superpowers, ponytail…)

- **Nên dùng:**
  - brainstorm và viết plan cho tính năng mới;
  - "kiểm tra trước khi báo xong";
  - nhờ review trước khi gộp nhánh:
    - Reviewer đọc `AGENTS.md` và `docs/` ở bản `main` (`git show main:<file>`), không đọc bản trên nhánh, để nhánh không tự nới luật của chính nó. Nhánh có sửa luật thì nêu riêng cho chủ dự án duyệt.
    - Mọi lớp bảo vệ bị gỡ hoặc nới (bảo mật localhost của daemon, ranh giới mục 3, một bài test bị xóa hay bị làm yếu) phải được nêu rõ kèm lý do.
    - Mỗi phát hiện phải đối chiếu lại với code rồi xếp loại **xác nhận / có thể / bác bỏ** trước khi báo. Phát hiện bị bác bỏ không đưa vào báo cáo.
- **Không áp dụng lúc này:**
  - TDD bắt buộc: giao diện được kiểm tra bằng `check.mjs` và trình duyệt như mục 2. Phần logic thuần, ví dụ validate hay parser, thì viết kèm một bài kiểm tra nhỏ chạy được.
  - Worktree cho mọi việc.
- **Hình dạng code:** viết ít, đơn giản, dùng thứ có sẵn trước. Không thêm thư viện hay framework khi chưa hỏi. Giao diện không có bước build và không có `node_modules`; giữ như vậy trừ khi chủ dự án đồng ý đổi. Riêng tiến trình nền trong `daemon/` (Node) được có `node_modules` (chủ dự án đồng ý 22/12).

## 5. Bản quyền asset

- Nhân vật, hình ảnh, âm thanh phải là **tự làm**, **CC0**, hoặc có giấy phép cho phép dùng trong ứng dụng thương mại. Ghi rõ nguồn và giấy phép khi thêm.
- **Không** sao chép nhân vật, tên hay hình của game hoặc tác phẩm có sẵn, kể cả "phỏng theo". Lấy cảm hứng từ một thể loại (chibi RPG 16-bit…) thì được.
- Ảnh do AI tạo: giấy phép của công cụ (ví dụ MIT) **không** áp dụng cho ảnh đầu ra. Quyền với ảnh tùy điều khoản của dịch vụ AI. Không viết prompt nhắc tên nhân vật hay game có sẵn.

## 6. Chưa quyết: không tự quyết

Các câu hỏi sau thuộc PRD tương lai. Gặp phải thì **hỏi chủ dự án**, hoặc giữ nguyên dạng mock và ghi chú lại:

- Card ↔ session Claude: **đã chốt nguyên tắc** mỗi card một session ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) mục 2). Đóng card thì session được giữ để mở lại từ kho "Đã đóng" (chốt 24/12). Chi tiết từng loại card nằm trong plan tích hợp.
- Devlog là gì: file trong repo, Jira, Linear hay GitHub Issues; card task tạo từ đâu.
- Nhiều tài khoản: **đã chốt** mỗi tab một tài khoản, một bàn riêng; tab là một instance Claude Code ([docs/UI-SPEC.md](docs/UI-SPEC.md) mục 4). Còn mở: ô dán API key, cách đăng nhập khi phát hành cho người khác.
- Kiến trúc chạy: **đã chốt** local trước, daemon Node cộng Agent SDK ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)). Dịch vụ hosted chưa quyết.
- Lưu trữ: **đã chốt** bố cục bàn và lịch sử card lưu ở file của daemon ([plan](docs/plans/2026-12-24-lat-3-luu-tru.md)). Còn mở: nhiều dự án, lưu trên server.
- Mức tương đương Claude Code ở bản đầu.
- Các loại card còn thiếu: terminal, preview, trình duyệt của agent. (Câu hỏi lựa chọn, plan, lỗi đã có, là vùng trên card.)
- Nguồn nhạc cho radio: tạm thời stream 7 tuyến trên jazzplaylist.com của Purrple Cat, CC BY 4.0; nguồn chính thức còn mở.
- Nguồn nhân vật chất lượng cao: đặt họa sĩ, mua gói có giấy phép, hay tạo bằng AI (đang cân nhắc `gykim80/perfectpixel-studio`, chưa thử).

Danh sách gốc: [docs/UI-SPEC.md](docs/UI-SPEC.md) mục 7.
