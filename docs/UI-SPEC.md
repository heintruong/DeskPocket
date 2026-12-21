# DeskPocket: đặc tả giao diện

Tài liệu này mô tả **giao diện làm được gì** và **ranh giới giữa giao diện và phần điều khiển** (backend). Đây chưa phải PRD. Các câu hỏi về business logic nằm ở mục 7, là đầu vào cho PRD sau này.

Hiện tại backend là `src/mock.js`: toàn bộ dữ liệu và kịch bản trong đó là giả. Backend thật (Claude Agent SDK) sẽ thay thế file này mà **không cần sửa giao diện**, miễn là tuân theo mục 5 và 6.

---

## 1. Khái niệm

| Khái niệm | Là gì |
|---|---|
| **Bàn (desk)** | Canvas vô hạn nền lưới, kéo nền để di chuyển, Ctrl/⌘ + cuộn để zoom (35–160%) |
| **Card** | Đơn vị làm việc trên bàn. Mỗi card có một **loại** và một **trạng thái** |
| **Đường nối** | Nối card cha (cạnh phải) với card con (cạnh trái); chỉ đi ngang và dọc, bo góc ở chỗ rẽ |
| **Nhánh** | Một card cùng toàn bộ con cháu của nó |
| **Nhân vật** | Bé pixel ngồi trên mép card, cho biết việc đang diễn ra. Xem [CHARACTERS.md](CHARACTERS.md) |

## 2. Loại card

Mọi card có các trường chung do giao diện quản lý: `id`, `type`, `parent`, `status`, `locked`, `charSlot` (ô nhân vật 0–3), `events` (các prompt người dùng đã gõ), `logs` (các dòng log).

| Loại | Dùng cho | Dữ liệu riêng (backend cung cấp) | Người dùng làm được |
|---|---|---|---|
| `root` | Câu hỏi gốc người dùng gõ ở ô soạn | `text`, `count` (số card con tìm được), `revisions [{n, text, added}]` | Gõ prompt (sửa hoặc thu hẹp câu hỏi), mở rộng, đóng |
| `task` | Một việc cần làm (ví dụ ticket từ devlog) | `ref`, `title`, `summary`, `assignee {name, color}`, `file` | Gõ prompt, mở rộng, đóng |
| `report` | Báo cáo kết quả của một task | `title`, `summary`, `add`, `del`, `files`, `diff [{k:'+'│'-'│' ', t}]`, `file`, `revisions [{n, text, add, del}]` | Gõ prompt (sửa thêm), Commit, Open PR, Deploy, mở rộng, đóng |
| `perm` | Claude xin quyền dùng công cụ | `tool`, `command` | Cho phép, Từ chối |
| `action` | Việc chạy theo bước (commit, PR, deploy…) | `label`, `steps [chuỗi]`, `step` (số bước đã xong), `result` | Đóng |
| `note` | Ghi chú tay, không gọi Claude | `text` | Gõ chữ trực tiếp, đóng |

### Trạng thái

Danh sách trạng thái là **chung cho cả app** và chỉ khai báo ở `src/life.js`. Đó là nguồn sự thật duy nhất: nhãn, màu, chữ khi bận, đường nối sáng. Bảng dưới là các trạng thái hiện có:

| `status` | Ý nghĩa | Hiển thị |
|---|---|---|
| `todo` | Chưa làm | Dải màu `--peach`; ô gõ prompt mở |
| `working` | Claude đang làm | Dải `--peri`, chấm sáng chạy trên đường nối vào card; ô gõ thay bằng "Claude đang làm…"; phong cách có sẵn thêm viền sáng nhịp thở |
| `wait` | Đang chờ người dùng (xin quyền) | Dải `--butter`, đường nối sáng; ô gõ thay bằng "Đang chờ bạn duyệt quyền…" |
| `done` | Xong | Dải `--mint`; ô gõ mở lại |

**Thêm trạng thái:** một dòng `defineState(...)` trong `src/life.js`, chọn token màu có sẵn (hoặc thêm token theo [THEMES.md](THEMES.md) mục 2), và tùy chọn khai báo chuyển động trong `states` của phong cách. Không sửa `app.js` hay CSS. Chi tiết: [THEMES.md](THEMES.md) mục 4.

Đặt trạng thái **mới cho nghiệp vụ** (ví dụ `error`) là việc của PRD (mục 7); khung chỉ đảm bảo thêm vào là chạy.

`locked` (chỉ đọc) là cờ riêng, xếp chồng lên trạng thái: dải màu xám, không có ô gõ và nút đóng, và các nút hành động bị vô hiệu.

## 3. Luật hoạt động

1. **Nối:** card con xuất hiện bên phải card cha, cách 110px. Các con cùng cha xếp dọc, cách nhau 76px để nhân vật ngồi trên card dưới không đè lên card trên. Nhánh nào cao lên thì các nhánh anh em bên dưới tự dịch xuống.
2. **Chỉ đọc:** khi người dùng gõ prompt vào một card, **card cha của nó** chuyển sang chỉ đọc, vì công việc đã tiếp tục ở card sau. Card `root` không bao giờ bị khóa.
3. **Mở khóa:** đóng hết card con của một card đang chỉ đọc thì card đó mở lại, gõ tiếp và đóng được.
4. **Đóng:** đóng một card là đóng **cả nhánh** của nó. Đóng card `perm` (hoặc nhánh chứa nó) được tính là **Từ chối**.
   Khi **người dùng** bấm ✕, card không đóng ngay mà phải qua bước xác nhận:
   - Nhân vật của card hiện lên (kể cả khi card chưa có nhân vật) ở tư thế `panic` và hỏi "Hủy thật hả?!". Một ô nhỏ hiện nút **Thôi** và **Giữ để xóa**, kèm số card nối sau sẽ bị hủy theo.
   - **Giữ** nút (chuột, chạm, hoặc giữ `Space`/`Enter`) trong 0,9 giây. Trong lúc giữ: thanh nút đầy dần, card "gồng" theo phong cách hiệu ứng đang chọn (pixel: nứt và rung; lò xo: co và lắc; mờ dịu: mờ và xám dần), có tiếng `crack` ở mỗi 1/4.
   - **Buông sớm** thì card hồi lại và nhân vật nói "phù… suýt nữa". Giữ đủ thì card chạy hiệu ứng biến mất của cùng phong cách. Vòng đời đầy đủ: [THEMES.md → mục 4](THEMES.md).
   - **Thôi**, `Esc`, hoặc bấm ra ngoài: hủy thao tác, nhân vật trở về như cũ.
   - Backend đóng card bằng `desk.close` thì **không** qua bước xác nhận.
5. **Gõ vào card trước:** khi card con chưa bị gõ vào, người dùng vẫn gõ được vào card cha. Backend quyết định nên tạo nhánh mới hay cập nhật card con.
6. **Nhân vật:** card lưu **số ô** (`charSlot`), không lưu nhân vật. Card `root` dùng ô 1 (nhân vật của tài khoản). Con trực tiếp của `root` lần lượt dùng ô 2, 3, 4 rồi quay vòng. Card sâu hơn dùng ô của card cha. Đổi bộ nhân vật thì mọi card đổi theo ngay.
7. **Bản sửa:** sửa một báo cáo là **thêm** một `revision`, không thay nội dung cũ.
   **Sửa câu hỏi gốc** cũng vậy: câu hỏi đầu tiên luôn giữ nguyên trên card, mỗi lần gõ vào card gốc thêm một `revision`. Task tìm thêm được **nối vào cuối danh sách** con của card gốc; task đã từng tìm ra thì không tạo lại; card đang làm dở không bị đụng tới. Card gốc vẫn không bao giờ bị khóa. Card gốc hiện lời sửa mới nhất và số task, kèm `+N` của lần sửa gần nhất.
8. **Camera:** card mới nằm ngoài màn hình thì camera tự trượt tới, và thu nhỏ nếu cần để thấy cả nhóm.
9. **Kéo:** kéo được card từ bất kỳ đâu trên card, trừ ô nhập, nút bấm và vùng sửa chữ.

## 4. Thao tác chung

| Thao tác | Cách làm |
|---|---|
| Mở app | Màn hình tải: card trong logo trồi lên khỏi túi, nhún nhẹ, rồi chìm lại và mờ dần ra bàn làm việc. Hiện tối thiểu ~1,1 giây; giảm chuyển động thì logo đứng yên. Logo lấy từ `assets/icon.svg` (các lớp `card`, `pocket` là phần được chuyển động). Backend thật sau này nên ẩn màn hình này khi đã kết nối xong (`hideSplash` trong `src/app.js`, chưa có trong `desk` API) |
| Hỏi Claude | Nút `+` giữa màn hình, nút "Hỏi Claude", hoặc phím `N` → ô soạn → `Enter` |
| Ghi chú | Nút "Ghi chú" |
| Thấy toàn bộ bàn | Nút "Vừa màn hình" |
| Mở rộng card | Nút ⤢ trên card `root` / `task` / `report`. `task`, `report`: timeline hội thoại, diff, ô gõ, nút nhanh. `root`: câu hỏi và từng lần sửa theo thứ tự, việc Claude đã làm ở mỗi lượt, danh sách task tìm được (bấm một dòng để đóng khung và trượt tới card đó), ô gõ |
| Đóng ô soạn / card mở rộng | `Esc` |
| Rê chuột lên card | Sáng nhánh của card (cha, ông… và con cháu), làm mờ phần còn lại |
| Cài đặt (⚙ trên thanh trên cùng) | Tab Giao diện: theme, sáng/tối, hiệu ứng, âm thanh. Tab Nhân vật: bộ nhân vật, hiện/ẩn nhân vật trên card, sửa 4 ô. Tự đóng khi bấm ra ngoài, khi focus rời khỏi bảng, hoặc khi nhấn `Esc`. Xem [THEMES.md](THEMES.md), [CHARACTERS.md](CHARACTERS.md) |
| Tab tài khoản (thanh trên cùng) | **Mockup:** bấm một tab thì tab đó sáng lên, bàn làm việc không đổi. Nút `+` chỉ báo "có ở bản thật". Cách tab hoạt động thật nằm ở mục 7 |
| Sáng/tối (☾ ☀) | Đổi nhanh chế độ |
| Radio (góc phải dưới) | Dải gọn: đĩa nhạc (quay khi phát) + tên kênh (dài quá thì cắt bằng `…`, rê chuột để xem đủ) + kênh trước / phát–tạm dừng / kênh sau. **Chưa phát âm thanh thật**: danh sách kênh mới là giao diện, nguồn nhạc chưa chọn |

## 5. `desk` API: những gì backend được gọi

Backend **chỉ** thay đổi bàn làm việc qua object `desk` (định nghĩa trong `src/app.js`). Mọi hàm đều an toàn khi gọi trên card đã bị đóng: chúng không làm gì (`child` trả `null`, `permission` trả `false`).

| Hàm | Làm gì |
|---|---|
| `desk.root(data) → card` | Tạo card `root` ở chỗ trống: mép trái màn hình nếu bàn trống, không thì dưới những gì đang có |
| `desk.child(parent, data, opts?) → card` | Tạo card con (`data.type` bắt buộc); trả `null` nếu `parent` đã bị đóng. `opts.quiet`: không tự trượt camera, dùng khi tạo nhiều card rồi gọi `focus` một lần |
| `desk.update(card, patch)` | Gộp `patch` vào dữ liệu card rồi vẽ lại. Dùng để đổi `status` và dữ liệu riêng. `status` phải là trạng thái đã đăng ký trong `src/life.js`; trạng thái lạ hiển thị như `todo` kèm cảnh báo console |
| `desk.log(card, line)` | Thêm một dòng log; card hiện 6 dòng cuối. Dòng bắt đầu bằng `✓` hiện màu xanh, `✕` hiện màu đỏ |
| `desk.mood(card, state, bubble?)` | Đặt trạng thái nhân vật: `idle` · `think` · `type` · `wait` · `done`, kèm bong bóng chữ tùy chọn. `null` cất nhân vật đi. `idle` chỉ làm dịu nhân vật đang có, không tự thêm nhân vật mới |
| `desk.celebrate(card)` | Hiệu ứng ăn mừng của phong cách đang chọn (pháo giấy, vòng sáng hoặc pixel bắn lên) cộng âm thanh `done` |
| `desk.permission(card, {tool, command}) → Promise<boolean>` | Hiện card `perm` nối vào `card`; trả `true` khi Cho phép, `false` khi Từ chối hoặc khi card bị đóng |
| `desk.close(card)` | Đóng card và cả nhánh |
| `desk.alive(card) → boolean` | Card còn trên bàn không. Backend nên kiểm tra sau mỗi bước chờ |
| `desk.children(card) → card[]` | Các card con trực tiếp |
| `desk.focus(...cards)` | Trượt và zoom camera để thấy các card này |

Giao diện tự lo những việc sau, backend **không** phải làm:
- Vị trí card, đường nối, hiệu ứng xuất hiện và biến mất, âm thanh `appear`/`disappear`/`send`/`wait`.
- Ghi prompt vào `events`.
- Áp luật chỉ đọc và mở khóa.

## 6. Backend: những gì giao diện gọi

Một backend là object có hai hàm (xem `src/mock.js`):

```js
export const backend = {
  ask(text, desk)          // người dùng hỏi câu mới từ ô soạn
  prompt(card, text, desk) // người dùng gõ vào card; nút Commit / Open PR / Deploy gửi text 'commit' / 'mở PR' / 'deploy'
};
```

Hai hàm chạy bất đồng bộ; giao diện không chờ kết quả. Backend tự quyết định tạo card gì, nối vào đâu, và nhân vật làm gì.

## 7. Chưa quyết: đầu vào cho PRD

Những điểm sau **chưa** được thiết kế. Mock chỉ giả lập cho có:

- **Card ↔ session Claude:** mỗi card là một session, một lượt, hay một nhánh fork? Gõ vào card cha thì resume hay fork? Sửa câu hỏi gốc thì chạy tiếp cùng session hay mở session mới (mock chỉ giả lập "nối thêm task")? Đóng card thì session ra sao?
- **Devlog là gì:** file trong repo, Jira, Linear hay GitHub Issues? Card `task` được tạo từ đâu?
- **Nhiều tài khoản:** tab tài khoản hoạt động thế nào; mỗi tab là một bàn riêng hay dùng chung? Hiện tab chỉ là **mockup**: bấm thì đổi tab đang sáng, mọi tab dùng chung một bàn.
- **Kiến trúc chạy:** daemon local cộng Agent SDK, hay dịch vụ hosted?
- **Lưu trữ:** bố cục bàn, lịch sử card, nhiều dự án; mở lại app thì thấy gì.
- **Mức tương đương Claude Code ở bản đầu:** plan mode, slash command, MCP, dừng giữa chừng, đổi model…
- **Loại card còn thiếu:** câu hỏi lựa chọn (AskUserQuestion), kế hoạch (plan), terminal, preview, lỗi.
- **Nguồn nhạc cho radio:** nhúng YouTube, stream radio có giấy phép, hay file tự host.
