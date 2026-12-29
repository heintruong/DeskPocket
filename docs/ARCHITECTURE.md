# Kiến trúc hệ thống DeskPocket

Tài liệu này nói **các phần của app nằm ở đâu, nói chuyện với nhau ra sao, và vì sao**. Mọi thay đổi chạm tới ranh giới giữa các phần phải khớp với tài liệu này. Muốn làm khác thì sửa tài liệu trước, chủ dự án duyệt, rồi mới code.

| Tài liệu | Lo phần nào |
|---|---|
| **ARCHITECTURE.md** (file này) | Công nghệ, các phần của hệ thống, giao thức, bảo mật, kết quả rà |
| [DESIGN.md](DESIGN.md) | Thiết kế giao diện: tinh thần, bố cục, thành phần, chuyển động, lời văn |
| [UI-SPEC.md](UI-SPEC.md) | Loại card, luật card, `desk` API, hợp đồng `backend` |
| [THEMES.md](THEMES.md) · [CHARACTERS.md](CHARACTERS.md) | Token, hiệu ứng, âm thanh · chuẩn nhân vật |
| [AGENTS.md](../AGENTS.md) | Quy trình làm việc cho agent |

Mỗi quyết định có một nhãn:
- **[Chốt]**: chủ dự án đã quyết. Không tự đổi.
- **[Đề xuất]**: hướng khuyến nghị, chờ chủ dự án duyệt.
- **[Cần quyết]**: phải chủ dự án quyết trước khi làm lát liên quan (hiện không còn điểm nào).
- **[Chưa quyết]**: thuộc PRD, xem [UI-SPEC.md](UI-SPEC.md) mục 7.

Cập nhật: 2026-12-23 (nhiều tài khoản; tách `src/app.js`, tiện ích trên bàn). Rà kiến trúc hai lượt ngày 22/12. Lượt một do agent viết tài liệu tự rà. Lượt hai là review độc lập, đối chiếu với code và tài liệu Claude Agent SDK. Kèm một bản so sánh thư viện vẽ giao diện.

## 1. Bức tranh tổng thể

```
┌─────────────────────────── Trình duyệt ───────────────────────────┐
│  index.html + src/  (JavaScript thuần, không build)               │
│   canvas, card, dải, khung chi tiết ──► desk API (src/app.js)      │
│                                           ▲                        │
│                          backend ─────────┘                        │
│        src/bridge.js (cầu nối SSE + POST) · ?mock: src/mock.js     │
│        (cầu nối tự suy ra hiệu ứng, nhân vật, camera từ trạng thái)│
└──────────────────────────────┬─────────────────────────────────────┘
                               │ SSE + POST, chỉ 127.0.0.1, JSON theo id
┌──────────────────────────────▼──── Tiến trình nền (daemon/) ───────┐
│  Node, JavaScript + @ts-check                                      │
│   phục vụ file tĩnh (thay scripts/serve.py), kiểm tra Host/Origin  │
│   tài khoản (mỗi tab một đăng nhập) · card ↔ session Claude        │
│   Claude Agent SDK ──► binary Claude Code (đi kèm SDK) ──► Claude  │
└────────────────────────────────────────────────────────────────────┘
```

Cả hai nửa đã chạy (lát 1). Mở với `?mock` thì backend là `src/mock.js`, chạy ngay trong trình duyệt, không cần daemon.

Card Trình duyệt đi một đường riêng: trang nói chuyện thẳng với tiện ích DeskPocket (`extension/`) trong cùng trình duyệt, daemon không tham gia (mục 7, điểm 20).

## 2. Các quyết định

| Chủ đề | Quyết định | Nhãn |
|---|---|---|
| Nơi chạy | **Local trước**, trên máy người dùng. Dịch vụ hosted để sau | [Chốt] |
| Lõi agent | **Claude Agent SDK** bản TypeScript. SDK chạy binary Claude Code đi kèm, nên có sẵn tool, quyền, session, skill | [Chốt] |
| Tiến trình nền | **Node**, viết **JavaScript ESM** có `// @ts-check` và JSDoc, không build. Không dùng Rust: SDK không có bản Rust, và thời gian chờ nằm ở model | [Chốt] |
| `node_modules` | Chỉ có trong `daemon/`. Giao diện không có bước build, không có `node_modules` | [Chốt] |
| Card ↔ session | **Mỗi card một session** (chủ dự án duyệt 22/12, plan lát 2). Gõ tiếp vào card thì tiếp session đó. Rẽ nhánh hay tách việc từ một lượt thì fork ngay sau câu trả lời của lượt đó (mục 5). Claude không tự mở thêm card việc | [Chốt] nguyên tắc |
| Lưu bàn làm việc | Daemon giữ bản gốc và ghi mỗi tab một file trong `~/.deskpocket/` (mục 6, "Lưu bàn"; [plan lát 3](plans/2026-12-24-lat-3-luu-tru.md)). **Đã đọc lại được:** mở lại app hay tải lại trang thì bàn về và hỏi tiếp được trong card cũ. Đóng card là cất vào kho "Đã đóng" (`closed-<id tab>.json`), mở lại được | [Chốt] 24/12 |
| Đăng nhập | Khi phát triển: dùng đăng nhập Claude Code sẵn có. **Trước khi phát hành cho người khác** phải chuyển sang API key hoặc được Anthropic duyệt (tài liệu Agent SDK không cho sản phẩm bên thứ ba cung cấp đăng nhập claude.ai) | [Chốt] |
| Công nghệ giao diện | Giữ **JavaScript thuần**, thêm **lit-html** làm thư viện vẽ, chuyển dần từng phần (mục 3). Thư viện khác vẫn phải hỏi | [Chốt] 22/12 |
| File khi nhiều nhánh chạy song song | Fork không tách file. **Xếp hàng theo thư mục:** mỗi thư mục chỉ một lượt sửa file chạy tại một thời điểm, lượt khác hiện "đang chờ"; hỏi đáp vẫn song song. **Bản riêng** (29/12, [plan](plans/2026-12-29-worktree.md)): người dùng bật lúc hỏi thì việc đó chạy ở một git worktree riêng nên không phải chờ; không bao giờ tự bật. Card con dùng chung chỗ với card đầu. Đưa kết quả về thư mục chính: giai đoạn 2, chưa có | [Chốt] 22/12, thêm bản riêng 29/12 |
| Cấu hình Claude Code của người dùng | **Nạp chữ, không nạp cấu hình:** `CLAUDE.md` và skill của dự án, cộng `CLAUDE.md` và skill **riêng của người dùng** trong thư mục cấu hình của tab (`~/.claude/CLAUDE.md`, `~/.claude/skills`; từ 27/12, để card biết người dùng quen dùng công cụ nào như Claude Code ở terminal; cách nạp ở mục 7, điểm 10). Không nạp gì khác trong `.claude/` của dự án (`settings.json`, agents, commands, rules, output styles), cũng không nạp quyền hay hook cá nhân trong `~/.claude` (riêng máy chủ MCP thì có, của người dùng và của dự án, từ 25/12: mục 7, điểm 18): mở một repo lạ không được phép tự chạy mã hay đổi quyền. Cách khóa: mục 7, điểm 10. **Chốt 29/12** ([plan](plans/2026-12-29-tuong-duong-claude-code.md)): hook cá nhân vẫn không chạy; `settings.json` của dự án và của người dùng vẫn không nạp. **Từ 30/12** có thêm hai thứ: phần chữ (skill, lệnh) của plugin mà người dùng tự bật, qua một **bản chép đã lọc**, không kèm hook, máy chủ MCP hay chương trình của nó; và riêng luật cấm `permissions.deny` trong `.claude/settings.json` của dự án, chỉ để siết thêm. Mục đích: để mọi thao tác có thể thay đổi, và mọi thao tác ra ngoài thư mục, đều qua vùng xin quyền trên card. Thao tác chỉ đọc trong thư mục được tự cho phép (hành vi của Claude Code) | [Chốt] 22/12 |
| Chạy lệnh | **Không** bật "Bỏ qua quyền" từ giao diện, trừ khi daemon được chạy với cờ cho phép riêng. **Bật sandbox** cho lệnh Bash; lệnh bị nó chặn thì card xin chạy ngoài, người dùng cho phép mới chạy (27/12, mục 7 điểm 5). Trên Windows DeskPocket chưa dùng sandbox nên không có Bash (24/12, mục 7 "Trên Windows") | [Chốt] 22/12 |
| Nhiều tài khoản | **Mỗi tab là một tài khoản Claude với một bàn riêng.** **Mỗi tab là một instance Claude Code** đặt ở thư mục nhà, dùng chung được với terminal: `claude` là đăng nhập mặc định của máy (`~/.claude`), `claude-<tên>` có thư mục cấu hình `~/.claude-<tên>` (`CLAUDE_CONFIG_DIR`; ở terminal: `alias claude-worker='CLAUDE_CONFIG_DIR=~/.claude-worker claude'`). Instance gắn với một tài khoản: chưa đăng nhập hoặc mất đăng nhập thì đăng nhập bằng `claude auth login` (gói Claude hoặc Console) do Claude Code tự làm trên trình duyệt; **không có đăng xuất**, cần tài khoản khác thì tạo instance khác. Đóng tab không đăng xuất, không xóa gì trên đĩa; DeskPocket không bao giờ xóa instance. Mỗi tài khoản một bộ session trong daemon; khóa thư mục và giới hạn 3 lượt chạy dùng chung, vì đó là giới hạn của máy. Chi tiết: mục 6, 7, [plan tài khoản](plans/2026-12-23-tai-khoan.md) và [plan instance](plans/2026-12-23-instance-claude.md). **Trước khi phát hành cho người khác** phải bỏ cách đăng nhập gói Claude hoặc được Anthropic duyệt (dòng "Đăng nhập" ở trên) | [Chốt] 23/12 |
| Nhạc radio | **Tạm thời** phát thẳng MP3 của Purrple Cat (CC BY 4.0, 7 kênh theo 7 tuyến trên jazzplaylist.com) từ `purrplecat-audio.pages.dev`, bằng thẻ `<audio>`, danh sách cố định trong `src/radio.js`. Nguồn chính thức khi phát hành còn mở. Đã bỏ YouTube vì bị đòi xác nhận robot ([plan](plans/2026-12-22-radio.md)) | [Tạm] 23/12 |
| Phát hành và cập nhật | Bản zip trên GitHub Releases, **tự hỏi cập nhật khi mở** (`scripts/update.mjs`). Chỉ dành cho bản zip; làm bản desktop thì đọc mục 11 trước | [Chốt] 25/12 |
| Devlog, nhiều người cùng làm | Chưa thiết kế | [Chưa quyết] |

## 3. Công nghệ giao diện

Vấn đề cần giải: `render(c)` dựng lại cả card, và `refreshModal` dựng lại cả khung chi tiết, mỗi lần dữ liệu đổi. Việc này làm mất focus, vùng đang bôi đen, cú bấm đang dở, nạp lại iframe của card sản phẩm. Khi chữ của Claude chạy ra từng mẩu, mỗi mẩu sẽ dựng lại một lần.

Đã so sánh (số liệu từ npm và GitHub, 2026-12-22):

| Lựa chọn | Kết luận |
|---|---|
| **lit-html** 3.3.3, BSD-3, 3,2 KB gzip, một file ESM tự chứa, rất năng động | **Chọn.** Template vẫn là template literal như hiện nay. Tự escape chữ, nên bỏ được `esc()` và cả loại lỗi XSS do quên escape. Đây là điểm quyết định, vì chữ của Claude sẽ vào DOM của một app nói chuyện được với daemon có quyền chạy lệnh. Chỉ phần đổi mới chạm DOM, nên chữ chạy dần chỉ sửa một nút chữ. Giữ nguyên `data-act`, `life`, nhân vật, đường nối SVG. Chuyển được dần từng phần: helper cũ còn trả chuỗi thì bọc `unsafeHTML` (an toàn vì chúng đã escape) |
| idiomorph 0.8.0, 0BSD | Phương án dự phòng. Đổi gần như một dòng (`morph` thay `innerHTML`), giữ focus. Nhưng vẫn phải tự escape, còn ở bản 0.x, so khớp theo phỏng đoán, và có thể xóa chữ đang gõ trong ô không focus |
| Giữ JS thuần, sửa đúng chỗ | Đủ cho chữ chạy dần, giống `appendLog`. Nhưng mỗi vùng sống cần code vá riêng, phình ra khi daemon đẩy trạng thái liên tục |
| Preact + htm | Mạnh nếu sau này có nhiều form và trạng thái chia sẻ, nhưng gần như viết lại mỗi view, cần import map, `htm` không cập nhật từ 2022 |
| morphdom, uhtml, petite-vue, Alpine, Solid không build | Loại. Lý do theo thứ tự: cũ hơn idiomorph; một người duy trì; bỏ dở; 20 KB và chạy `new Function`; nhiều file kèm import map |

**Cách áp dụng** (đã duyệt 22/12): lưu `lit-html.js` và thư mục `directives/` vào `src/vendor/lit-html/`, ghi nguồn và giấy phép. Bắt đầu từ chỗ đau nhất (vùng chữ chạy dần, khung chi tiết), chuyển dần từng helper. Ô ghi chú `contenteditable` chỉ dựng một lần. `attachInput` chỉ gắn một lần cho mỗi ô.

### Bản đồ module giao diện

`src/app.js` từng giữ mọi thứ; ngày 23/12 được tách theo [plan](plans/2026-12-23-tach-app.md). Đọc bảng này trước để biết sửa file nào.

| File | Giữ gì | Không làm gì |
|---|---|---|
| `src/state.js` | Mọi card (`cards`), các bàn (`layers`: camera, vòng ngữ cảnh), bàn đang mở (`cur`, `cam`), `layer(id)` lấy bàn theo id và tạo nếu chưa có, `showLayer(id)` đổi bàn, `world` (khung chứa mọi bàn), `MOCK` (đang mở `?mock`), hàm tra card (`here`, `onShow` có đang thấy card không, `kids`, `branchOf`, `alive`, `nameOf`, `cardOf`) | Không vẽ card |
| `src/layout.js` | Tự xếp chỗ (`settle`, `shift`, `subBottom`), đường nối (`drawEdges`, `orth`), lịch vẽ mỗi khung hình một lần (`relayout`), phép tính của khung (`boxOf`, `dropFrame`, `tidy`) | Không biết nội dung card |
| `src/find.js` | Khớp chữ khi tìm card, thuần: bỏ dấu (`plain`, hộp chọn thư mục dùng chung), mọi từ phải có mặt, khớp ở tên đứng trước, đoạn trích, chỗ tô chữ khớp; chữ tìm được của một card (`textsOf`) và của một nhánh đã đóng (`branchTexts`), daemon dùng chung |
| `src/search.js` | Ô tìm card: ô gõ, nút lọc, danh sách kết quả, phím. `src/app.js` đưa các dòng vào (`findRows`), khớp chữ là việc của `src/find.js` |
| `src/groups.js` | Khung có tên gom việc: danh sách khung của từng bàn, ghi và dựng lại, id nào vào và rời khung, card nào đang ẩn trong khung gập (`tuck`), vẽ khung và xấp | Không bắt kéo thả, không dời card: `app.js` làm, kể cả khi bấm nút gập, mở, xếp theo tên (`onGroup`). Backend không biết khung |
| `src/card-view.js` | Nội dung card việc và ghi chú: hội thoại, danh sách, xin quyền, câu hỏi, kế hoạch, bước chạy, khung gõ | Nhận card, trả template; không đổi gì trên bàn |
| `src/record.js` | Dữ liệu của card: áp một tin vào card (`apply`), đổi ra JSON và ngược lại (`pack`, `readCard`, `revive`), cắt bớt (`trim`). Daemon dùng chung | Không DOM, không vẽ, không chứa lời cho người dùng: lời ghi quyết định, tên mặc định do `app.js` đưa vào |
| `src/beside.js` | Nội dung card đi kèm: tài liệu, Thành quả, Tiến độ (`worked`, `progTpl`); khung chạy HTML của agent | Không tự ghim hay gỡ card |
| `src/attach.js` | File đính kèm: chọn, dán, kéo thả, kiểm loại và cỡ, tải lên, lời cho mã lỗi (`SAY`) | Không biết card, không import lit-html (cầu nối và test Node cũng dùng) |
| `src/att-view.js` | Thẻ của file đính kèm và hộp xem ảnh lớn | Chỉ vẽ |
| `src/live.js` | Card Trình duyệt: tab nào thuộc card nào, mức hình, nối với tiện ích (`extension/`), đổi chuột và phím thành tin | Không import gì, không vẽ, không biết tên công cụ nào. `app.js` đưa hàm vào qua `createLive` |
| `src/notify.js` | Khi nào báo (`shouldNotify`, `lostNews`), khi nào gợi ý bật (`canTip`, `addMissed`, `topNews`), tiêu đề tab (`tabTitle`), lớp mỏng bọc `Notification` của trình duyệt | Không biết card hay cài đặt, không import gì. Trong `app.js`, thông báo của card chỉ bắn từ `render`, thông báo mất kết nối chỉ từ `desk.lost` |
| `src/ui.js` | Icon, `$`, `esc`, `chip`, `toast` | |
| `src/widgets.js`, `src/widgets/` | Tiện ích trên bàn (mục dưới) | Không đụng card |
| `src/app.js` | Phần nối tất cả: `desk` API, `render`, thêm và đóng card, ghim (`attach`, `autoPin`, `pin`), bảng nút `ACT`, kéo và camera, thu phóng, ô soạn, dải "Việc của bạn", khung chi tiết, tab | |

**Ai được import ai:** chỉ gọi xuống, không vòng.

```
app.js → card-view.js → beside.js → state.js → ui.js → life.js, desks.js
         card-view.js → controls.js → attach.js → wire.js
         card-view.js, beside.js → att-view.js
bridge.js, mock.js → attach.js → wire.js
app.js → layout.js   → state.js
app.js → groups.js   → layout.js, controls.js, card-view.js, record.js
app.js → search.js   → find.js, life.js
app.js, folders.js, controls.js, mock.js, daemon/closed.js → find.js
app.js → live.js     ⇢ extension/ (tin nhắn, không import)
app.js, daemon/saved.js → record.js → turns.js, artifact.js
app.js → widgets.js  → widgets/*.js → ui.js, controls.js
         widgets.js  → look.js
```

- Không file nào import `app.js`. Cần gọi ngược lên thì để `app.js` gọi, hoặc nhận hàm qua tham số (như `wire`).
- `ui.js` không phải lá: nó import `life.js` (kéo theo `look.js`, tức cài đặt đã lưu) và `desks.js`. Nạp nó trong Node vẫn được, nhưng test nào gọi `$` hay `toast` thì phải có `document` giả; cần cài đặt đọc ra đúng ý thì đặt thêm `localStorage` giả trước khi import.
- `cur` và `cam` đọc ở đâu cũng được và luôn là giá trị mới nhất. Chỉ `showLayer()` được trỏ chúng sang bàn khác.
- `state.js` đụng DOM ngay lúc nạp (cần `#world`). Test chạy bằng Node phải dựng `document` giả trước, xem `scripts/layout-test.mjs`.
- Trong `layout.js`: **đo hết rồi mới ghi**. Đọc cỡ card xen giữa các lần ghi thì trình duyệt dàn lại cả bàn ở mỗi đường nối; bản cũ mất 16 ms mỗi bước kéo ở 48 card vì vậy, nay 1,4 ms.

**Việc nào sửa ở đâu:**

| Việc | File |
|---|---|
| Card Tiến độ, thêm loại card đi kèm | `beside.js`; lượt nào có danh sách và luật thu gọn ở `turns.js` (`listed`, `foldTodos`); CSS `.prog`, `.td` ở `index.html` |
| Tin giữa trang và tiện ích | `src/live.js` và `extension/bg.js`, tăng `VERSION` ở **cả hai**; lệnh được phép ở `extension/input.js`; ca trong `scripts/live-test.mjs` |
| Card có thêm một trường cần lưu | Bảng `CARD`, `TURN` trong `record.js` (tên và kiểu; trường không có tên ở đó thì không được ghi), kèm ca trong `scripts/record-test.mjs` |
| Mở lại bàn (lát 1b) | Đọc từ `state.js`: card ở `cards`, camera và vòng ngữ cảnh qua `layer(id)`. Dựng lại qua `addCard` trong `app.js`, nhớ đẩy bộ đếm `seq` qua id lớn nhất đã lưu. Trên card còn có thứ chỉ của màn hình, không lưu: `el`, `inner`, `chibi`, `decide`, `confirm`, `sq`; trên lượt là `ans`, trên danh sách là `sel` (một `Set`). `changed` trỏ thẳng tới một lượt trong `turns`, nên lưu id của lượt đó |
| Đổi cách card việc trông ra sao | `card-view.js`, CSS ở `index.html` |
| Nút mới trên card | HTML ở `card-view.js` với `data-act`, xử lý ở `ACT` trong `app.js` |
| Luật xếp chỗ, hình đường nối | `layout.js`, thêm ca vào `scripts/layout-test.mjs` |
| Thêm tiện ích | Một file trong `src/widgets/` |

**Cố ý để lại trong `app.js`:**

- `desk`, `ACT`, `render`, đóng card: chúng nối các vùng với nhau. Tách ra chỉ biến lời gọi thẳng thành một danh sách hàm truyền qua lại.
- Khung chi tiết và thanh bôi đen: gọi hai chiều với phần còn lại. Là phần nên tách kế tiếp, khi có việc sửa chính nó.
- Kéo, camera, cụm thu phóng: cùng sửa `cam`. Cụm thu phóng là điều khiển của bàn, không phải tiện ích.

### Tiện ích trên bàn

Tiện ích là thứ nhỏ nằm cạnh công việc, như radio. Mỗi tiện ích một file, tự dựng DOM và tự mang CSS. Khung nằm ở `src/widgets.js`, mẫu để chép là `src/widgets/radio.js`.

```js
export const radio = {
  id: 'radio',                    // cũng là class (.w-radio) và khóa trong settings.widgets
  css: `.w-radio{…}`,
  mount(el, { saved, save }) {…}, // el: khung trống đã nằm đúng chỗ · saved: cài đặt đã lưu · save(patch): lưu thêm
};
```

**Thêm một tiện ích:**

1. Tạo `src/widgets/<id>.js` theo khuôn trên.
2. Trong `src/widgets.js`: import nó và thêm vào `WIDGETS`. Đầu danh sách nằm dưới cùng, cái sau xếp lên trên.
3. Chạy `node scripts/check.mjs`, rồi xem ở `?mock`: sáng, tối, và cửa sổ hẹp hơn 920px.
4. Thêm một dòng vào bảng thành phần của [DESIGN.md](DESIGN.md) và cây thư mục trong `README.vi.md`.

**Luật.** Dòng có ✓ thì `check.mjs` bắt được **lỗi thường gặp**, không phải bảo đảm: nó vẫn lọt những thứ như tên màu hiếm, `.w-x ~ .card`, token không tồn tại, hay `style=` viết trong HTML. Bộ kiểm qua không có nghĩa là đúng luật; người review vẫn phải đọc CSS.

- ✓ CSS chỉ dùng token, không màu cứng, không `data-mode`, không `@import` hay `url()`.
- ✓ Mọi selector bắt đầu bằng `.w-<id>`, viết phẳng, không lồng luật trong luật (trình duyệt cũ bỏ hết luật lồng). `@media` bọc ngoài thì được. Tên `@keyframes` bắt đầu bằng `w-<id>-`.
- **Mọi class và `@keyframes` có tiền tố riêng** (`r-next`, không phải `next`), không mượn `@keyframes` của `index.html`. Luật ở trên chỉ ngăn CSS của tiện ích lọt ra ngoài; CSS chung trong `index.html` vẫn lọt vào được. Radio từng cao thêm 7px vì class `.next` trùng với vùng gợi ý trên card.
- Không tự đặt vị trí: cột `#dock` lo góc màn hình và cửa sổ hẹp.
- Không gọi `desk` hay backend, không tự gọi mạng. Cần nguồn ngoài (như file nhạc của radio) thì chủ dự án duyệt từng tên miền trong CSP của `daemon/server.js`.
- Cần toast, icon, menu thì import từ `src/ui.js` và `src/controls.js`.

**Chưa có, và khi nào cần:**

- **Bật/tắt tiện ích:** làm khi có tiện ích thứ hai. Lúc đó khuôn cần thêm tên hiển thị và hàm dừng.
- **Nội dung người dùng viết** (ví dụ ghi chú nhanh): chờ lát lưu trữ. `save` chỉ dành cho cài đặt; hai cửa sổ cùng mở sẽ ghi đè nhau.
- **Dữ liệu tài khoản** (ví dụ hạn mức): app sẽ đưa vào một hàm chỉ đọc khi có tiện ích thật sự cần.

## 4. Ranh giới: không được phá

Bảng ở [AGENTS.md](../AGENTS.md) mục 3 giữ nguyên. Thêm cho phần tích hợp:

1. **Chỉ `desk` API đổi bàn làm việc.** Cầu nối (SSE + POST) chỉ là một `backend` khác: nhận tin từ daemon rồi gọi `desk`.
2. **Daemon không biết gì về giao diện.** Không DOM, vị trí, hiệu ứng, màu, nhân vật, camera. Nhân vật làm gì, lúc nào ăn mừng, lúc nào trượt camera: **cầu nối tự suy ra** từ trạng thái và loại sự kiện. Mock hiện gọi thẳng `desk.mood`, `celebrate`, `focus` thì cứ giữ, vì mock chạy trong trình duyệt.
3. **Giao diện không biết gì về SDK.** Không import SDK, không đọc message thô của Claude. Chuyển từ message của SDK sang sự kiện card là việc của daemon.
4. **Giữa trình duyệt và daemon chỉ có JSON, chỉ gọi card bằng id.** Không truyền object, hàm hay Promise.
5. **Cầu nối lọc trường.** `desk.update` đang gộp nguyên patch vào card (`Object.assign`), và `addCard` cho dữ liệu ghi đè `id`, `el`. Cầu nối chỉ cho qua các trường dữ liệu đã khai báo trong [UI-SPEC.md](UI-SPEC.md) mục 2.
6. **Một chỗ giữ sự thật.** Lát 1: sự thật về bàn nằm trong trình duyệt, sự thật về session nằm ở daemon. Mất kết nối thì daemon dừng mọi việc (mục 6), nên hai bên không lệch nhau. Lát 3 chuyển sự thật sang daemon: daemon dựng và ghi bản gốc của card, giao diện dựng lại bàn từ đó mỗi lần nối vào. Bố cục (vị trí, camera, nháp, ghi chú) thì trang đang mở là gốc, daemon chỉ giữ bản mới nhất nó báo.

## 5. Ánh xạ thao tác giao diện ↔ Agent SDK

Theo tài liệu SDK (code.claude.com/docs/en/agent-sdk: typescript, sessions, permissions, user-input, streaming). **Đã chạy thử** ở lát 1: xem "Kết quả spike" cuối [docs/plans/2026-12-22-lat-1-claude-that.md](plans/2026-12-22-lat-1-claude-that.md).

| Thao tác | Agent SDK |
|---|---|
| Hỏi câu mới | `query()` với `cwd`, `model`, `effort`, `permissionMode`, `canUseTool`, `includePartialMessages: true`. Lấy `session_id` từ message khởi tạo. Dùng **chế độ đầu vào streaming** (prompt là `AsyncIterable` mở tới khi có kết quả), vì Dừng bằng `interrupt()`, đổi chế độ sau khi duyệt kế hoạch và gửi ảnh đều cần chế độ này |
| Gõ tiếp vào một card | Card không chạy: mở `query()` mới theo **luật chọn session** bên dưới: `resume`, hoặc `resume` + `forkSession: true` + `resumeSessionAt: <uuid tin cuối của câu trả lời>`. **Không được** dùng `resumeSessionAt` mà thiếu `forkSession`: nó cắt cụt session gốc. Mỗi **lượt** lưu session và uuid tin cuối của mình |
| Gõ khi card đang chạy | Đẩy vào đúng `AsyncIterable` của `query()` đang chạy, **mỗi lần một câu**, câu kế chỉ đẩy khi câu trước đã thành lượt. Đo thật: đẩy hai câu thì Claude Code gộp chúng thành một lượt và có thể bỏ sót một câu. `extraArgs: {'replay-user-messages': null}` làm SDK phát lại câu với đúng uuid khi Claude đọc, daemon báo `turn` lúc đó. Claude có thể đọc câu ngay sau một bước công cụ và trả lời gộp |
| Hỏi ở bản riêng | `cfg.apart: true`: `daemon/apart.js` tạo worktree `~/.deskpocket-wt/<repo>-<6 ký tự>` từ commit gần nhất, trên nhánh `deskpocket/<tên việc>`, kèm mốc `refs/deskpocket/<tên>`. Tạo xong **rồi mới** sinh card, `cwd` là chỗ đó; khóa thư mục theo `cwd` nên không phải chờ. Trang mất kết nối trong lúc tạo thì gỡ. Câu đầu của mỗi session mới mở bằng khối `<workspace>` (`apartNote`): đang ở đâu, nhánh nào, thiếu gì. Đo với Claude Code thật và API giả: nối hay fork session khi `cwd` đổi thì vẫn nhớ mạch; commit trong sandbox được; ghi vào repo gốc, `.git/config`, `.git/hooks` bị chặn |
| Rẽ nhánh từ một lượt | `split` với `items: []`: card con giữ `{card, turn}` nguồn. Câu đầu của nó theo luật chọn session, đi ngược từ lượt đó |
| Tiếp một phiên Claude Code | `listSessions({includeProgrammatic: false})`, `getSessionInfo`, `getSessionMessages`, gọi trong **một tiến trình con** (`daemon/terminal-read.js`) có môi trường của tab, vì SDK chọn thư mục cấu hình theo biến môi trường của tiến trình gọi nó. Có cả phiên của app Claude desktop. Phiên có thư mục không làm việc được thì bỏ khỏi danh sách ngay ở tiến trình con, bằng đúng phép xét của mọi card (`trueCase` rồi `unfitFolder`, `daemon/security.js`): phiên hiện ra thì mở và hỏi tiếp được, và ổ mạng chậm không làm đứng daemon. Trạng thái đang mở lấy từ `claude agents --json`. `cardOf` (`daemon/terminal.js`) dựng bản ghi card, rồi card đi đúng đường của card đọc từ file. Mọi lượt mang `cut` nên câu đầu **luôn fork** từ câu trả lời cuối: nối cùng id khi terminal còn mở thì hai bên mất lượt của nhau mà không báo lỗi (đo 29/12). Terminal đang làm dở một câu, hoặc không biết trạng thái mà câu cuối chưa xong: bỏ câu đó, cùng mọi câu mà nó được gõ thêm vào giữa chừng (`isQueuedCommand`), vì đó là một việc. `GUIDE` không có tác dụng ở card này, vì phiên giữ prompt gốc của terminal; công cụ `document`, `list` vẫn có. Phiên còn việc nền chưa xong thì Claude Code phát một `result` rỗng (`origin.kind: 'task-notification'`) trước khi đọc câu đầu: `run` bỏ qua nó, không thì card báo xong sớm và Dừng không dừng được gì. Chi tiết: [plan](plans/2026-12-29-phien-terminal-len-ban.md) |
| Tách việc | `split` với `items`: mỗi dòng một card con ở `todo`, **chưa gọi `query()`**. Tên và chi tiết của dòng nằm chờ trong daemon (`seed`), thành phần đầu của câu đầu tiên khi người dùng bấm Bắt đầu (`prompt` với chữ trống) hoặc gửi lời dặn. Chữ trống ở mọi trường hợp khác bị từ chối |
| Nén ngữ cảnh (`/compact`) | Gửi như một câu thường: Claude Code nhận ra lệnh ở **đầu** tin. Kết quả đọc từ `status.compact_result` và `result.local_command`; không có `compact_result` là chưa có gì để nén. Điểm nối của lượt là uuid của chính câu `/compact` (`result.user_message_uuid`), **không bao giờ** là `compact_boundary`: fork ở đó thì Claude quên sạch (đã đo). Rẽ nhánh từ lượt trước khi nén vẫn nhớ đúng tới lượt đó. Chưa có cuộc trò chuyện để nối thì từ chối (`compact-none`), không mở session mới. Câu `/compact` nằm trong hàng chờ thành lượt ngay khi bắt đầu nén, không đợi tin phát lại. API từ chối lúc nén (401, 429, 500) thì Claude Code chỉ trả `failed` kèm chữ tiếng Anh, không có mã lỗi (đo 29/12 với API giả) |
| Dừng | Luôn thắng. CLI chưa nhận prompt (chưa có `init`): `abortController`, vì `interrupt()` lúc đó bị bỏ qua. Nhận rồi: `interrupt()`, để phần đã trả lời được ghi vào session; quá 3 giây không có `result` thì `abortController`. Còn câu đã đẩy mà Claude chưa đọc thì hủy hẳn tiến trình ngay khi có `result`, vì Claude Code sẽ tự chạy tiếp câu đó; lượt sau fork từ trước nó. Daemon báo `done` + "✕ Đã dừng" và `unsent` ngay khi nhận `stop`, sau đó lượt này không gửi gì cho card nữa |
| Thử lại | Bỏ lượt lỗi rồi chạy lại câu của nó: cùng luật chọn session, **luôn fork**, cùng id lượt. Card đã có nhánh vẫn thử lại được |
| Xin quyền | `canUseTool` trả `{behavior:'allow', updatedInput}` hoặc `{behavior:'deny', message}`. Tool chờ tới khi callback trả về. Chỉ việc nguy hiểm mới tới người dùng (mục 7, điểm 5): hook `PreToolUse` cho phép phần còn lại trước đó |
| Máy chủ MCP của người dùng | `mcpServers` trong options. Claude Code chờ mọi máy chủ nối xong rồi mới gọi model, nên công cụ có ngay ở câu đầu; máy chủ treo thì lượt chờ tối đa 30 giây rồi chạy tiếp (đo 25/12) |
| Đổi chế độ khi card đang chạy | Theo câu mới gửi. **Chặt hơn** (thứ tự chặt → lỏng: plan, ask, edits, bypass): `setPermissionMode` ngay khi daemon nhận câu, kể cả câu còn chờ; plan thì hạ xuống ask trước, vào plan lúc đưa câu cho Claude. Tool đang tới phải chờ đổi xong mới được xét. SDK từ chối, trả chế độ khác hoặc im quá 10 giây: **dừng lượt**, card báo lỗi, các câu chờ quay về ô gõ. **Lỏng hơn:** chỉ khi Claude đọc câu đó (`isReplay`), không bao giờ nới cho lượt đang chạy; không nới được thì giữ chế độ cũ và ghi log. Nhiều câu cùng chờ thì theo câu chặt nhất. `bypass` chọn được ngay ở giao diện (28/12) |
| Đổi model, effort khi card đang chạy | `setModel`, `applyFlagSettings({effortLevel})` ngay trước khi đưa câu mới cho Claude, sau khi câu trước đã bắt đầu được trả lời. Đo thật: đặt lúc `isReplay` thì muộn mất một câu trả lời |
| Câu hỏi lựa chọn | `canUseTool` với tool `AskUserQuestion`; trả lời qua `updatedInput: {questions, answers}`. Một lần hỏi có 1–4 câu: daemon mở từng câu một bằng `ask {kind:'choice'}`, xong hết mới trả. Chọn nhiều thì nối bằng `, `. Có cả khi Không thư mục |
| Tài liệu | Công cụ riêng `mcp__desk__document` (`daemon/desk-tools.js`, máy chủ MCP chạy ngay trong daemon), và file `.md`, `.html`, `.htm` do Write tạo mới trong thư mục. Cả hai thành tin `attach`. Công cụ chỉ đưa chữ lên bàn, nên được phép không hỏi, **đúng theo tên**; tên khác cùng tiền tố theo luật chung của công cụ MCP |
| Danh sách việc | Công cụ `mcp__desk__list`, cùng máy chủ và cùng luật với `document`, thành tin `list`. Dòng sai hay quá dài thì cả danh sách bị trả lại cho Claude sửa. Lời mô tả công cụ đã đo với Claude thật ([plan lát 2](plans/2026-12-22-lat-2-card-la-mot-viec.md), mốc 4); đổi thì đo lại |
| Bộ hướng dẫn cho Claude | `GUIDE` trong `daemon/guide.js`, đặt ở `systemPrompt` (dạng chuỗi) của mọi lượt, kể cả Không thư mục; lần hỏi tài khoản thì không. Đã thử với Claude Code thật và API giả: SDK coi chuỗi này là **prompt tùy biến**; không đặt thì prompt đó rỗng, nên yêu cầu chỉ thêm đúng một khối, phần còn lại giữ nguyên, `CLAUDE.md` vẫn được nạp. **Không** dùng preset `claude_code`: nó thay prompt và đổi cách Claude làm mọi việc. Session ghi lại prompt ở lượt đầu nên sửa `GUIDE` chỉ có tác dụng với card mới. Đổi chữ thì đo lại ([plan](plans/2026-12-23-tien-do.md)) |
| Đường dẫn trong log | Trong thư mục làm việc thì tương đối; ngoài thư mục (kể cả qua symlink) thì đầy đủ, không cắt. Vùng xin quyền luôn hiện đủ |
| Thành quả | `daemon/changes.js`: `originalFile` trong `tool_use_result` của Write, Edit, NotebookEdit, cộng với so thời gian sửa và cỡ file **trước và sau từng lệnh Bash**: mốc lấy sau khi bạn đã cho phép, đóng khi lệnh xong, hỏng hoặc bị từ chối; lệnh chạy nền thì tới khi nó báo xong. Chỉ tính trong lúc card **giữ khóa thư mục**, nên việc của card khác không lẫn vào. Gửi bằng `update {changes}` trước khi báo `done`, và cả khi lượt bị dừng |
| Kế hoạch | `canUseTool` với `ExitPlanMode`, `input.plan` là markdown. Duyệt: trả `updatedPermissions: [{type:'setMode', mode, destination:'session'}]`, `mode` chỉ nhận edits hoặc ask và không lỏng hơn câu đang chờ; "Sửa" là deny kèm lời góp ý. Lúc lập kế hoạch card không giữ khóa thư mục. Không thư mục thì không có công cụ này. Claude Code ghi file kế hoạch vào `plans/` trong thư mục cấu hình của tài khoản (`~/.claude/plans/` với `claude`) và không dọn. Đặt `settings: {useAutoModeDuringPlan: false}`, vì mặc định lệnh shell trong lúc lập kế hoạch đi qua bộ phân loại tự động, không hỏi người dùng |
| Todo | Mặc định không có `TodoWrite` lẫn `Task*`. Daemon liệt kê các tool `Task*` trong `tools` và dựng todo từ lời gọi `TaskCreate`, `TaskUpdate` (`in_progress` thành `now`, `deleted` thì bỏ khỏi danh sách, `subject` là đổi tên); không có message `SDKTask*` cho todo. Kết quả `TaskList` (`tool_use_result.tasks`) là nguồn đúng nhất: có thì dựng lại cả danh sách. `TaskCreate` trả id đã có thì Claude Code đã đánh số lại, bỏ danh sách cũ. Danh sách nằm ở **lượt** (`Turn.tasks`): lần chạy mới bắt đầu bằng bản sao của lượt mà `route` nối tiếp, cả khi resume lẫn fork (rẽ nhánh, tách việc, Thử lại), và gửi lại ngay đầu lượt nếu còn việc chưa xong. Không có trần số dòng hay độ dài tên. Đo 24/12 (Haiku 5.5, macOS): sau khi fork, Claude Code **không giữ** danh sách mà lập danh sách mới, đánh số lại từ 1; daemon nhận ra và card nhánh hiện đúng danh sách mới |
| Log tool | Khối `tool_use` trong message `assistant`; tool của subagent có `parent_tool_use_id` |
| Chữ chạy dần | `stream_event` (chỉ session chính) |
| Vòng ngữ cảnh | `getContextUsage()`, đo **theo từng session**. Trên thanh trên cùng vẫn là một vòng, hiện số của card được cập nhật gần nhất |
| Chi phí, giới hạn | `result.total_cost_usd`, `modelUsage`; `rate_limit_event`. Với đăng nhập gói thuê bao, chi phí chỉ mang tính tham khảo: hiện mức dùng và giới hạn thay cho tiền. Mức dùng của từng tài khoản hỏi bằng một hàm **còn thử nghiệm** của SDK, không tốn lượt, lúc hỏi tài khoản và sau mỗi lượt (cách nhau ít nhất 60 giây); `rate_limit_event` tới ngay trong lượt: `rejected` thì ghi khung đó là đã hết, `allowed` hay `allowed_warning` thì gỡ các khung đang ghi hết của cả tài khoản, không chờ đo lại. Tên hàm chỉ nằm trong `daemon/limits.js`; nâng SDK mà hàm đổi thì `daemon/test/limits.test.mjs` báo, mất hàm thì không có phần trăm, còn "đã hết" vẫn hiện và vẫn tự gỡ nhờ `rate_limit_event` ([plan](plans/2026-12-29-muc-dung-tai-khoan.md)). Không hiện chi phí |
| Đăng nhập, model | `accountInfo()` và `supportedModels()` trong một `query` chưa gửi prompt, cho từng tài khoản (`probeAccount`); lỗi `authentication_failed`. `accountInfo()` không kiểm khóa có dùng được không |

**Luật chọn session** (một hàm cho gõ tiếp, rẽ nhánh và Thử lại: `route` trong `daemon/sessions.js`):

1. **Mối nối** là lượt gần nhất mà Claude đã **thật sự trả lời** (có tin `assistant` mang chữ hoặc `tool_use`), hoặc lượt `/compact` đã nén xong, đi ngược từ lượt cuối của card, hết card thì sang lượt nguồn ở card cha. Mới nghĩ, hay chỉ có tin báo lỗi, thì chưa tính. Lượt nguồn còn đang chạy thì bỏ qua.
2. Mối nối là lượt cuối của chính card này → `resume`. Còn lại (lượt giữa chừng, lượt ở card cha, Thử lại, lượt bị dừng khi còn câu Claude chưa đọc) → fork ngay sau câu trả lời của mối nối.
3. Không có mối nối nào → session mới.
4. Câu của các lượt chưa được trả lời nằm giữa mối nối và chỗ đang gõ được kèm theo thứ tự trong **một khối bối cảnh** trước câu mới (`withContext`): nói rõ người dùng đã nói các câu đó, lượt bị dừng hoặc lỗi trước khi Claude trả lời, việc được nhờ **đã hủy** và chỉ làm nếu câu mới yêu cầu. Lời văn này đã đo với Haiku thật; đổi thì đo lại. Câu mới là `/compact` thì khối này đứng **sau** nó, thành lời dặn cho bản tóm tắt (`compactWith`; đo 29/12: 6/6 với Haiku trên macOS, 1/1 trên Windows). Lượt `/compact` không thành thì không được kể lại. Lượt vừa bị dừng thì chờ tiến trình của nó thoát rồi mới tính. Khối dựng lại từ câu riêng của từng lượt nên không lồng nhau. Thử lại gửi câu của chính nó như thường, vì người dùng muốn chạy lại đúng câu đó. Tiêu đề card chỉ lấy câu mới. File đính kèm của các câu đó không đi theo: câu nào có file thì ngay dưới nó có một dòng nói rõ bao nhiêu file nay không còn, để Claude không đoán nội dung. File loại khác (trên đĩa) của chính card thì còn đó, nên dòng ấy ghi lại tên và đường dẫn. **Session đã bị dọn** (`session-gone`) thì dùng khối khác, `lostContext`: các câu trong đó phần lớn đã được trả lời, chỉ lượt bị dừng hay lỗi mới nói là đã hủy, kèm 2.000 ký tự đầu của câu trả lời gần nhất còn trong bản ghi; tối đa 20 lượt cuối, 50.000 ký tự, mỗi câu 10.000. Lời này **chưa đo** với Claude thật.

**Đo lại với Claude thật (22/12, sau khi card giữ nhiều lượt):** "dừng rồi hỏi việc khác" đạt 6/6 với Haiku và 6/6 với Sonnet: việc đã dừng không được làm tiếp, chuyện cũ vẫn nhớ, câu chưa đọc không bao giờ được chạy.

**Kết quả thử** (SDK 0.3.355, macOS; chi tiết trong plan):

- Fork, resume đúng như tài liệu; session gốc không bị cắt. Không còn tiến trình con nào sót lại sau các thí nghiệm.
- `canUseTool` không bị gọi song song khi Claude gọi nhiều tool một lúc. Daemon vẫn xếp hàng theo card.
- Thao tác chỉ đọc trong thư mục được tự cho phép, không gọi `canUseTool`.
- `interrupt()` trả `result` lỗi, rồi SDK ném thêm lỗi; mọi `result` lỗi đều vậy.
- `settingSources: ['project']` một mình thì `.claude/settings.json` của dự án chạy được mã. `managedSettings` chỉ khóa luật quyền, hook, plugin; phần còn lại (`apiKeyHelper`, `env`, `sandbox`…) phải chặn bằng `projectConfigRoot` (mục 7, điểm 10).
- Sandbox chặn ghi ra ngoài thư mục và chặn nối với chương trình khác trên máy; lệnh trong sandbox vẫn hỏi quyền.
- Với `allowUnsandboxedCommands: true`, Claude Code dặn Claude: bị sandbox chặn thì gọi lại với `dangerouslyDisableSandbox: true` (Haiku làm đúng, 27/12). Lệnh gọi kiểu đó vẫn tới `canUseTool` dù hook PreToolUse đã trả `allow`.
- Hook `PreToolUse` chạy trước `canUseTool`. Các lệnh Bash trong một tin chạy lần lượt.
- Claude Code tự đọc mọi `@đường-dẫn` trong câu hỏi, không qua hook, không hỏi (mục 7, điểm 14).
- `accountInfo()` hỏi được mà không tốn lượt. Chưa gặp `rate_limit_event` `rejected` thật.
- Ở plan mode, Claude Code có thể tự dùng Sonnet dù card chọn Haiku.
- `git commit` chạy được trong sandbox. `git push` tới remote là một thư mục ngoài thư mục làm việc thì bị sandbox chặn. Chưa thử push qua mạng.
- Sandbox cho lệnh ghi ở **hai** chỗ: thư mục làm việc, và chỗ tạm riêng của Claude Code `/tmp/claude-<uid>` (nó đặt `TMPDIR` về đó). Chỗ tạm này dùng chung cho mọi phiên Claude Code của người dùng trên máy.

## 6. Giao thức trình duyệt ↔ daemon [Đề xuất]

Mọi tin là JSON có `t` (loại tin). Card được gọi bằng `id` do **daemon** đặt; id tài khoản là tên instance Claude Code của tab (`claude` hoặc `claude-<tên>`); card của tab khác `claude` có tiền tố `<id tài khoản>-` nên id không trùng giữa các tab. Tin về card từ trình duyệt mang `acct` (id tài khoản) để daemon chuyển tới đúng bộ session; `acct` lạ thì trả lỗi "Tab này không còn." Id quyết định (`a1`…) đếm riêng từng tài khoản, nên `answer` cũng phải mang `acct` của tin `ask`. Mọi tin từ trình duyệt có `req` (số thứ tự); daemon trả `ok {req}` hoặc `err {req, message, code?}`; có `code` thì giao diện chọn lời theo mã. Giao diện hiện câu vừa gõ ở trạng thái chờ **ngay khi gửi**; câu bị từ chối thì chữ và file đính kèm quay về ô gõ kèm lý do.

**Đường truyền:** SSE + POST. Trình duyệt mở `GET /events` (daemon → trình duyệt, tin đầu là `welcome`) và gửi tin bằng `POST /msg` (trình duyệt → daemon); `ok`/`err` nằm trong thân phản hồi của POST. Tab khác chiếm thì tab cũ nhận `bye {reason}` rồi đóng.

**Daemon không tin tin nhận được:** `cfg` phải đúng kiểu và nằm trong danh sách (`mode`, `model`, `effort`, `folder`, và `apart` ở `ask`), câu hỏi phải là chuỗi. Không có trang nào đang mở `/events` thì `/msg` trả 409: không chạy gì khi không ai xem để duyệt hay dừng. Việc còn đang chờ (kiểm thư mục, chờ tiến trình cũ thoát) lúc mất kết nối thì bỏ, câu của nó vào nháp của card.

**Tắt daemon** (Ctrl+C, SIGTERM, SIGHUP): trả deny, dừng mọi lượt, đóng kết nối, đợi Claude Code thoát (tối đa 4 giây; đo thật khoảng 2,5 giây, lệnh Bash đang chạy cũng dừng). Tín hiệu thứ hai thì thoát ngay. `kill -9` thì daemon không kịp làm gì: Claude Code và lệnh đang chạy vẫn sống. Trên Windows, SIGTERM từ tiến trình khác giết ngay như `kill -9`, không handler nào chạy: bàn vẫn còn vì đã ghi ra đĩa trong lúc chạy, thư mục tạm được dọn ở lần khởi động sau.

**Xác thực và phiên bản:** token là giá trị ngẫu nhiên daemon tạo mỗi lần khởi động, gửi kèm `index.html` dưới dạng cookie `dp` (`HttpOnly; SameSite=Strict`). `EventSource` và `fetch` tự gửi cookie nên token không bao giờ nằm trong URL. Thiếu hoặc sai cookie ở `/events`, `/msg`, `/blob`, `/shot` hay `/made` thì trả 401. Daemon gửi `welcome {version, …}` đầu tiên trên `/events`; nếu `version !== VERSION` thì giao diện báo lỗi và đóng kết nối. Bảng tin đầy đủ và kiểm tra trường bắt buộc: `src/wire.js` (`FROM_UI`, `FROM_DAEMON`, `check`), dùng chung cho trình duyệt và daemon; bảng dưới chỉ để đọc nhanh.

**File đính kèm: `POST /blob`.** Thân là byte thô của một file; header `dp-acct` là id tab, `dp-name` là tên file (`encodeURIComponent`). Trả `{id, kind, size}`, `kind` là `image` (PNG, JPEG, GIF, WebP), `pdf`, `text` hoặc `other` (mọi loại còn lại: Word, zip, âm thanh…). Câu hỏi mang `atts: [id]`, tối đa 10 file; ảnh, PDF, chữ cộng lại tối đa 20 MB. Daemon dựng nội dung tin gồm các file theo đúng thứ tự rồi tới chữ của câu: khối ảnh, khối tài liệu PDF (có tên), hoặc khối chữ mở đầu bằng `[Attached file: tên]`. Trước mỗi ảnh có một khối chữ `[Attached image: tên]`, vì khối ảnh không mang tên. Claude Code nhận câu thì file bị bỏ; câu bị trả về (`unsent`, card đóng, không chạy được) thì file ở lại thêm 10 phút. Vì vậy `retry` cũng mang `atts`: trình duyệt giữ file và tải lên lại trước khi Thử lại.

Loại `other` không nằm trong câu: daemon ghi ra đĩa, câu mang khối chữ `[Attached file: tên]` kèm đường dẫn, Claude tự mở bằng `Read` hoặc lệnh. Chỉ card có thư mục làm việc nhận loại này; daemon xét ở câu hỏi, vì lúc tải lên chưa biết file thuộc card nào. Claude Code nhận câu thì file **ở lại** thư mục đính kèm của card tới khi card đóng.

| Mã lỗi | HTTP ở `/blob` | Nghĩa |
|---|---|---|
| `att-too-big` | 413 | Ảnh, PDF hay chữ quá 5 MB |
| `att-huge` | 413 | File quá 50 MB |
| `att-empty` | 400 | File trống |
| `att-full` | 507 | Kho của daemon đã đầy: 100 MB trong bộ nhớ, 1 GB trên đĩa |
| `att-disk` | 507 | Không ghi được ra đĩa |
| `att-offline` | 409 | Trang này không phải trang đang nối |
| `att-tab` | 404 | Tab không còn |
| `att-many` · `att-sum` | (chỉ ở câu hỏi) | Quá 10 file · ảnh, PDF, chữ quá 20 MB |
| `att-card` | (chỉ ở câu hỏi) | File loại khác của card quá 200 MB |
| `att-folder` | (chỉ ở câu hỏi) | File loại khác ở card không có thư mục |
| `att-gone` | (chỉ ở câu hỏi) | File hết hạn, đã dùng, thuộc tab khác, hoặc Thử lại thiếu file |

**Ảnh do công cụ MCP trả về: `GET /shot/<id>`.** Tin `shot` chỉ mang id; trang tải ảnh gốc ở địa chỉ này, thu nhỏ rồi gửi bản nhỏ về bằng tin `thumb` để lưu cùng card. Không còn ảnh gốc thì 404 (mục 7, điểm 19).

**File card tạo hoặc sửa: `GET /made/<id card>/<đường dẫn>`** ([plan](plans/2026-12-28-xem-moi-file.md); mục 7, điểm 21). Đường dẫn tương đối trong thư mục của card, đúng như ở `changes[].path` hay `artifacts[].path`, từng đoạn qua `encodeURIComponent`; phần sau `?` bị bỏ qua, nên trang thêm `?v=<at>` được để nạp lại khi file đổi. Byte không đi qua JSON: trả bằng stream, có `Range` (một khoảng; dạng khác thì trả cả file) để tua video. Chỉ trả ảnh, PDF, video, âm thanh; mọi trường hợp không được xem đều là 404.

| Mã | Khi nào |
|---|---|
| 200 · 206 | Cả file · một khoảng |
| 401 · 403 | Thiếu cookie · từ trang khác, hoặc ảnh, video, âm thanh bị nạp trong khung |
| 404 | Card không có trên bàn, thư mục của card không còn, đường dẫn ngoài danh sách của card hay ngoài thư mục, qua symlink, file không còn, tên riêng tư, không phải loại xem được |
| 416 | Khoảng nằm ngoài file |

**Trình duyệt → daemon**

| `t` | Khi nào |
|---|---|
| `ask {acct, text, cfg, msg, atts}` | Hỏi câu mới từ ô soạn. `msg`: UUID do trình duyệt đặt cho câu, cũng là `id` của lượt. `cfg.apart: true`: làm ở bản riêng, cần `cfg.folder`; không tạo được thì từ chối câu với một mã `apart-…` (`APART_CODES` của `src/wire.js`) |
| `prompt {acct, card, text, cfg, msg, atts}` | Gõ vào card (cả khi đang chạy), hoặc bấm một bước tiếp theo. `text` trống: Bắt đầu một việc đã tách. `text` là `/compact…` thì có thể bị từ chối: `compact-none` (chưa có gì để nén), `compact-files` (kèm file). `/clear`, `/rewind`, và `/new`, `/reset` khi không có skill trùng tên: `ask`, `prompt`, `retry` đều từ chối `desk-command`, vì đó là lệnh của bàn |
| `split {acct, card, turn, items, cfg?}` | Tách việc từ một lượt. `items` rỗng: rẽ nhánh; có `[{title, detail, ref, list?, row?}]`: mỗi việc một card con ở `todo`, chưa chạy. `list`, `row`: id danh sách và số dòng, khi việc là một dòng của danh sách. `cfg`: cấu hình đang hiện trên card nguồn, ghi vào bản lưu của card con; thiếu thì bản lưu chép cái đã lưu của card nguồn |
| `pick {acct, card, cfg}` | Người dùng vừa đổi chip cấu hình của card. Daemon kiểm như mọi `cfg` khác rồi **chỉ ghi vào bản lưu**: không đổi quyền, model hay mức suy nghĩ của lượt đang chạy, không chạy gì; `cfg.folder` bị bỏ qua, thư mục luôn là của card. Trang gửi lần lượt, đổi nhanh nhiều lần thì lần cuối thắng; không tới được daemon thì chip về mức daemon đang giữ ([bảng ca](plans/2026-12-30-luu-chip-card.md)) |
| `stop {acct, card}` · `retry {acct, card, cfg, atts}` | Dừng · Thử lại (`atts`: các file của lượt đó, vừa tải lên lại) |
| `thumb {acct, card, shot, data}` | Bản nhỏ của ảnh `shot`, dạng `data:` URL, tối đa 64 KB. Sai dạng, sai card, hay ảnh đã có bản nhỏ thì `shot-bad` |
| `auto {cmd, mcp}` | Hai công tắc tự cho phép trong Cài đặt → Quyền (mục 7, điểm 5). Gửi mỗi khi nối vào (nếu có cái đang bật) và mỗi khi đổi. Không thuộc tài khoản nào, áp cho mọi tab |
| `answer {acct, ask, value, note?}` | Trả lời một quyết định. `note`: lời ghi do giao diện viết, chỉ để lưu (tối đa 4.000 ký tự) |
| `view {acct, view}` | Bố cục của bàn (`desk.layout`), gửi khi có đổi, xem mỗi giây một lần, và lúc rời trang. Tối đa 256 KB (`view-too-big`), sai hình dạng thì `view-bad`; bị từ chối thì bản cũ còn nguyên. Trang chỉ coi là đã gửi khi daemon trả lời; không tới được thì nhịp sau gửi lại |
| `close {acct, card}` | Người dùng đóng card (qua `backend.close(card, desk)`): dừng và cất cả nhánh. `ok` mang `id` của mục trong kho, không có khi nhánh trống. Từ chối, card ở lại bàn: `closed-shut`, `closed-big`, `closed-stuck` |
| `reveal {acct, card, path}` | Chỉ ra một file của card trong Finder, Explorer hay trình quản lý file, không mở nó. Cùng danh sách và cùng cách xét đường dẫn với `/made`, nhưng nhận mọi loại và mọi tên. Từ chối: `made-none` (không phải file của card, ra ngoài thư mục, qua symlink, hoặc card không còn), `made-gone` (file hay thư mục không còn), `made-open` (máy không chạy được lệnh) |
| `reopen {acct, item}` | Mở lại một mục của "Đã đóng": các `restore` rồi `closed`. Từ chối: `closed-gone`, `closed-busy`, `closed-stay` |
| `forget {acct, item}` | Xóa hẳn một mục; `item: null` là tất cả. Chỉ xóa trong file kho, không đụng `~/.claude` |
| `term-list {acct}` | 50 phiên Claude Code gần nhất của tab có thư mục còn làm việc được, mới nhất trước: `ok` mang `list: [{id, name, folder, at, status}]`. `status` là `idle`, `busy`, `waiting` khi phiên đang mở, `null` khi không mở hoặc không biết. Không đọc được: `term-fail` |
| `term-open {acct, session, cfg}` | Tách một card ra từ phiên đó: một `restore` (không theo `desk`), rồi `ok` mang `id` của card. `cfg` cho model và mức suy nghĩ; chế độ quyền luôn về `ask`, thư mục lấy từ phiên. Từ chối: `term-gone`, `term-empty` (chưa có câu nào làm xong), `term-fail` |
| `closed-texts {acct}` | Chữ để tìm trong "Đã đóng"; `ok` mang `list`: `[{id, texts: [string]}]`, chỉ câu hỏi, câu trả lời, danh sách việc, mô tả, câu chờ, tên và mã card con. Không có mã session, nhật ký hay diff. Trang hỏi khi mở một chỗ tìm rồi tự khớp, để daemon không phải quét chữ trong lúc các card khác đang chạy |
| `files {folder}` | Danh sách file cho menu `@` theo thư mục (lọc theo `q` làm ở giao diện). `files` và `dirs` không thuộc tài khoản nào, chạy ở tab đầu danh sách |
| `dirs {folder}` | Các thư mục con, cho hộp chọn thư mục. `folder: null` là thư mục nhà |
| `acct-add {inst}` | Mở tab cho instance `inst` (`claude` hoặc `claude-<tên>`). Chưa có thư mục `~/.<inst>` thì tạo (`0700`), có sẵn thì dùng nguyên. Tên tab: "Cá nhân" cho `claude`, còn lại là phần sau `claude-` viết hoa chữ đầu; màu chưa dùng kế tiếp; `ok` mang `id` (chính là `inst`). Từ chối: tên sai, instance đang mở ở một tab, đã đủ 8 tab, `~/.<inst>` không phải thư mục thật (file, symlink) |
| `acct-list {}` | Các instance có trên đĩa mà chưa mở thành tab; `ok` mang `list`: `claude` nếu chưa mở, rồi các thư mục thật `~/.claude-*` có tên hợp lệ mà Claude Code đã dùng (có `.claude.json` hoặc `projects`; symlink và file không tính). Công cụ khác cũng đặt thư mục kiểu `~/.claude-<tên>`, nên thư mục chưa có dấu của Claude Code thì không mời; gõ tên vẫn mở được |
| `acct-set {acct, name, color}` | Đổi tên (1–24 ký tự), màu (`peri`, `mint`, `butter`, `peach`, `rose`) |
| `acct-login {acct, kind}` · `acct-cancel {acct}` | Chạy `claude auth login` (`kind`: `claude` gói Claude, `console` trả theo lượt dùng) · thôi chờ. Từ chối khi đang chờ hoặc đã đăng nhập. Thoát mã 0 thì hỏi lại tài khoản; mã khác, hoặc quá 10 phút, thì `error` |
| `acct-remove {acct}` | Đóng tab: dừng mọi card của nó và bỏ khỏi danh sách. **Không** đăng xuất, không xóa gì trên đĩa: mở lại được bằng `acct-add`. Từ chối với tab cuối cùng, và khi tab còn lượt chưa thoát hẳn. Không có tin đăng xuất |
| `acct-check {acct}` | Hỏi lại Claude Code về tài khoản này |

**Daemon → trình duyệt**

| `t` | Ý nghĩa |
|---|---|
| `root {acct, id, msg, data, folder?}` · `child {id, parent, data}` | Card mới; `acct` là bàn nhận card, `msg` là id của câu đã mở nó (trang gắn lại cấu hình đã gửi cùng câu). Card ở bản riêng: `folder` là chỗ của bản riêng, `data.apart` là `{from, branch, dirty}` (thư mục người dùng chọn, nhánh, số file chưa commit ở đó) |
| `update {card, patch}` · `log {card, line}` | Thay đổi card. `patch` chỉ gồm trường trong `CARD_FIELDS`. `noMcp`: tên các máy chủ MCP không nối được ở lượt này, `null` khi đã nối lại; không lưu. `noSkills`: tên skill, lệnh của plugin bị bỏ (mục 7, điểm 10), nói một lần; không lưu. `skipped`: phần cấu hình không nạp được ở lượt này, mỗi thứ một mã của `SKIP_CODES` (`deny-unread`, `plugins-off`), `null` khi đã đủ; không lưu. Trong `changes`, dòng không so được từng dòng (`hidden`) mà file còn đó có thêm `kind` (`image`, `pdf`, `video`, `audio`, `other`), `size` (byte), `at` (lúc sửa, ms) |
| `turn {card, id, text}` | Claude bắt đầu đọc câu này: từ đây `log`, `stream`, `body`, `todos`, `error` thuộc về lượt đó |
| `unsent {card}` | Các câu Claude chưa đọc sẽ không được chạy: trả về ô gõ |
| `attach {card, id, kind, title, content, path, size?, at?}` · `list {card, id, title, items}` | Sản phẩm; cùng `id` là phiên bản mới. `kind` là `image`, `pdf`, `video`, `audio`: file card **tạo mới**, `id` là `path`, `content` rỗng, có `size` và `at`; gửi sau `changes`, trước khi báo xong; tối đa 12 mỗi card, quá thì chỉ nằm trong `changes`; file đổi tiếp thì gửi lại cùng `id`, chỉ cập nhật `size`, `at` · danh sách việc của lượt đang chạy, `items [{title, detail, ref}]` |
| `shot {card, id, tool, code?}` | Một ảnh do công cụ MCP `tool` trả về, thuộc lượt đang chạy. Không hiện được thì `id: null` và `code`: `shot-big` (quá 5 MB hoặc 40 triệu điểm ảnh), `shot-bad` (không phải PNG, JPEG, GIF, WebP, hay không đọc được kích thước), `shot-many` (quá 12 ảnh một lượt) |
| `compact {card, state, auto}` | Ngữ cảnh vừa được nén, thuộc lượt đang chạy. `state`: `done`, `none` (chưa có gì để nén), `failed` (hội thoại còn nguyên). `auto: true`: Claude Code tự nén giữa lượt. Lúc đang nén, `busy` là mã `compacting`; lượt `/compact` xong bằng `update` có `body: ''`, chữ tiếng Anh của Claude Code không ra card |
| `stream {card, text}` | Chữ đang chạy ra. Kết thúc khi có `update` mang `body`: nội dung đó **thay** phần chữ đã chạy |
| `ask {acct, ask, card, kind, data}` | Mở quyết định. Kế hoạch: `kind: 'plan'`, `data: {plan}`, trả `{ok, mode?, note?}`. Câu hỏi: `kind: 'choice'`, `data: {question, options, multi, at?}`, trả chuỗi, mảng chuỗi hoặc `null`. Xin quyền: `kind: 'perm'`, `data: {tool, command, change?, mcp?, forCard?}`, trả `true`, `false`, hoặc `'card'` (công cụ này) và `'server'` (mọi công cụ của máy chủ này) khi có `forCard`; thẻ của lệnh và của công cụ dựng sẵn khác cũng có `forCard`, chỉ nhận `'card'` (mục 7, điểm 10, "Khỏi hỏi"); `change` là nội dung sẽ ghi, `mcp` là công cụ MCP và mọi tham số (hình dạng ở [UI-SPEC.md](UI-SPEC.md) mục 5). Daemon **xếp hàng quyết định theo card**: card đang có một quyết định mở thì cái sau chờ; tới lượt mà câu trả lời trước đã cho phép nó trong card thì nó chạy luôn, không mở thẻ. Hiện `openDecision` tự hủy quyết định cũ, nên quyết định thứ hai lặng lẽ từ chối cái thứ nhất |
| `usage {card, context}` | Phần trăm ngữ cảnh session của card đã dùng. Mức dùng gói là của tài khoản, nằm trong `accounts` |
| `welcome {version, accounts, ext}` | Tin đầu tiên trên `/events`. `ext`: đường dẫn tuyệt đối của thư mục `extension/` trên máy này, để Cài đặt → Trình duyệt cho chép khi cài tiện ích (daemon vẫn không tham gia việc chiếu). `accounts`: mỗi phần tử `{id, name, color, main, agent, auth, email, plan, models, folders, limits, login, error}`; `id` là tên instance, `main` là `true` với `claude` (chỉ để giao diện ghi chú); `agent` là `false` khi máy không có Claude Code để chạy (thiếu file đi kèm SDK), xem lại mỗi lần gửi; `auth` là `true`, `false`, hoặc `null` khi đang hỏi lần đầu; `folders` là thư mục gần đây, mới nhất trước, tối đa 8: đã dùng trong lần chạy này rồi tới của các card trong bản lưu và kho Đã đóng, bỏ thư mục mà card không chạy được ở đó; chỉ để gợi ý, chọn vẫn bị xét như mọi thư mục; `models [{id, name}]` lấy từ `supportedModels()` (bỏ `default` và model cũ `claude-…`); `limits` là mức dùng gói: `null` khi chưa biết, hoặc `{at, windows: [{kind, name, used, resets, hit}]}` với `at` là lúc đo (ms), `kind` là `five_hour`, `seven_day`, `model` (giới hạn tuần riêng của model `name`) hoặc `other`, `used` là phần trăm nguyên 0–100, `resets` là lúc đặt lại (ms) hoặc `null`, `hit` là đã hết; `windows` rỗng khi Claude không báo giới hạn gói (API key). Chỉ nằm trong RAM, không ghi đĩa, không ghi log; `login` khác `null` khi đang chờ đăng nhập |
| `accounts {list}` | Cả danh sách tài khoản, gửi mỗi khi có gì đổi. Daemon hỏi Claude Code lúc khởi động; mỗi lần trang nối vào thì hỏi lại tab chưa đăng nhập (có thể vừa đăng nhập ở terminal) và tab đã hỏi cách đây hơn một giờ (để thấy model mới). Không hỏi được (lỗi, quá 20 giây) thì giữ điều đã biết, không coi là chưa đăng nhập. Mức dùng tới sau email, trong một `accounts` khác, chờ tối đa 8 giây; đổi sang email khác thì bỏ số cũ |
| `files {folder, list}` | Trả lời `files` của trình duyệt |
| `dirs {folder, path, home, list}` | Trả lời `dirs`: `path` là đường dẫn thật, `list` là tên các thư mục con (cả thư mục ẩn, giao diện tự lọc). Chỉ đọc đúng thư mục người dùng mở, không quét sâu: quét cả thư mục nhà sẽ làm macOS hỏi quyền liên tục. Trên Windows, `/` trả về danh sách ổ đĩa (`C:`, `D:`) |
| `desk {acct, view, note}` | Bàn đã lưu của một tab: mỗi lần trang nối vào (cả khi `EventSource` tự nối lại) và khi một tab vừa mở. Trang gỡ card cũ của bàn rồi dựng lại. `note`: `null`, `corrupt`, `newer` (mỗi sự cố báo một lần) hoặc `unread` (báo ở mọi lần nối, vì lần chạy đó không lưu được gì) |
| `restore {acct, id, parent, data, code?, at?}` | `code: 'folder-gone'`, `'apart-gone'` (bản riêng không còn) hoặc `'folder-own'`: card chỉ để xem. `at`: chỗ của card khi mở lại từ "Đã đóng" (đi lẻ, không theo `desk`; card từ `term-open` cũng vậy). Còn lại: theo sau `desk`, mỗi card một tin, cha trước con. Id card trong `root`, `child`, `restore` phải đúng mẫu (`isId` của `src/record.js`), sai thì trang bỏ tin. `data` là card dạng `pack` đã bỏ thứ chỉ daemon cần (`forPage`: không có mã session). SSE không có trần cỡ: card thường tới khoảng 2 MB, đo được 1,4 MB với tài liệu ở mức trần |
| `closed {acct, list, note?}` | Kho "Đã đóng" của một tab: `[{id, name, count, folder, at}]`, không có nội dung (muốn có thì hỏi `closed-texts`). Gửi sau loạt `restore` của `desk` (kèm `note`: null hoặc mã về file kho) và mỗi khi kho đổi |
| `ok {req}` · `err {req, message, code?}` · `bye {reason}` | Kết quả của một tin POST (`ok` của `acct-add` có thêm `id`, của `acct-list`, `closed-texts` và `term-list` có thêm `list`, của `close` và `term-open` có thêm `id`) · tab trình duyệt khác đã chiếm kết nối |

**Mất kết nối và nhiều tab trình duyệt (lát 1):** chỉ một tab trình duyệt hoạt động (khác với tab tài khoản trong app); tab thứ hai được báo "đang mở ở tab khác". Mất kết nối thì daemon **trả deny cho mọi `canUseTool` đang chờ**, dừng mọi lượt đang chạy **của mọi tài khoản**, và **giữ card lại** ("dừng và giữ"). Dừng đúng như nút Dừng (`halt`): `interrupt()`, quá `stopMs` mới hủy hẳn; khóa thư mục nhả khi tiến trình thoát; câu Claude chưa đọc vào nháp trong bản lưu; card đang chạy hay đang chờ bạn thành "Đã dừng" kèm cờ `halted`. Không có trang nào nối vào thì không gì mới được chạy. **Giới hạn đã biết:** trong tối đa 3 giây (`stopMs`) giữa `interrupt()` và lúc hủy hẳn, lượt đang giữ khóa ở chế độ tự sửa file có thể chạy thêm một công cụ. Chỉ đóng tab tài khoản mới bỏ card khỏi bộ nhớ (`dispose`). Ở trang, cầu nối tự chuyển các card đang chạy hoặc đang chờ sang lỗi cho tới khi nối lại. Không có cơ chế này, một lượt có thể treo mãi chờ câu trả lời không bao giờ tới.

**Lưu bàn.** `daemon/saved.js` nghe mọi tin mà `createSessions` phát, áp chúng bằng cùng hàm `apply` với giao diện, thêm thứ chỉ daemon biết (mã session, tin cuối và danh sách việc của từng lượt, cấu hình đang hiện trên chip, câu chưa đọc, card và lượt nguồn), cộng bố cục trang báo, rồi ghi cả bàn vào `desk-<id tab>.json` qua `daemon/store.js`.
- **Lúc ghi:** yên 2 giây, chậm nhất 5 giây sau thay đổi đầu; ngay khi lượt kết thúc, đóng card, mất kết nối, tắt daemon (`idle` chờ ghi xong). `kill -9` thì mất tối đa khoảng 5 giây cuối. Không ghi được thì lượt vẫn chạy, daemon báo ở terminal, tự ghi lại tối đa 3 lần cách nhau 5 giây, và thử lại mỗi khi có thay đổi mới. Một card không gói được thì chỉ card đó vắng mặt trong lần ghi.
- **Lúc đọc:** một lần, khi tab mở, trước mọi card mới và mọi lần ghi (`saved.ready`). File hỏng hay của bản mới hơn thì để sang bên và bàn trống. Lỗi đọc khác (quyền, đĩa), file quá 128 MB hoặc quá 5.000 card thì lần chạy đó **không ghi gì** lên file (ghi ra quá 128 MB cũng bị từ chối, file cũ còn nguyên). Phần tử không qua được `readCard`, hay trùng id với card trước nó, thì không hiện nhưng vẫn được ghi lại nguyên trong file; số `n` tính cả id của chúng, bỏ qua số từ 1e14 trở lên. Bố cục trong file cũng qua `readView`, trần 256 KB và chỉ giữ chỗ của card có trên bàn.
- **Kho "Đã đóng"** (`daemon/closed.js`, do `saved.js` giữ), file `closed-<id tab>.json`: `{items: [{id, at, place, cards}]}`, `id` là id card gốc của nhánh.
  - **Cất** (`saved.close`): ghi kho **trước** rồi mới ghi bàn; ghi kho hỏng thì bàn chưa ghi, nên chết giữa chừng thì card nằm ở cả hai file chứ không mất, và lúc đọc lại bản trên bàn thắng. Lượt đang chạy bị hủy và khóa nhả ngay như trước; `sid`, `lastUuid`, Thành quả tới muộn của nó vẫn vào mục đã cất. Nhánh không có lượt, tên, nháp hay câu chờ thì không cất.
  - **Mở lại** (`saved.reopen`): chờ tiến trình cũ của nhánh thoát (quá hạn: `closed-busy`), dựng card rồi phát `restore` kèm `at`. Mục khuất khỏi danh sách nhưng **ở lại trong file kho tới khi một lần ghi bàn có đủ card của nó đã thành công**; bàn không ghi được thì nó ở lại mãi, lần chạy sau vẫn còn. Dựng card hỏng giữa chừng: gỡ phần đã dựng, mục còn nguyên (`closed-stay`). Như vậy daemon chết lúc nào thì mỗi card cũng nằm ở ít nhất một file. Mọi luật ở "Card sống từ file" giữ nguyên. Nhánh có cha không còn trên bàn nối tiếp bằng `base {sid, lastUuid, tasks}` ghi ở card gốc lúc cất; không ra trang, và hai mã phải là UUID.
  - **Không cất được** (`saved.bar`, xét trước khi đụng tới nhánh): kho không ghi được trong lần chạy này (`closed-shut`), nhánh lớn hơn trần file (`closed-big`), có card không gói được (`closed-stuck`). Card ở lại bàn, lượt đang chạy vẫn chạy.
  - **Đóng card đang chạy thì hủy cứng**, không `interrupt()`: khóa thư mục nhả ngay và không công cụ nào chạy thêm sau khi bạn đã đóng. Đo 24/12 (Haiku 5.5, macOS), hủy giữa lúc `Bash` đang chạy và lúc đang chờ quyền: hỏi tiếp được, Claude biết lệnh bị dừng hay chưa chạy, và rẽ nhánh từ đúng tin cuối của lượt bị cắt cũng nhớ đúng.
  - **Dọn** lúc đọc và lúc cất: quá 50 mục, file quá 20 MB, cũ nhất trước; quá 30 ngày thì chỉ dọn lúc cất, để đồng hồ máy nhảy tới không làm mất sạch kho; mục mới nhất luôn ở lại dù một mình nó quá cỡ. Mục không đọc được thì ẩn, giữ nguyên trong file, chỉ mất khi Dọn hết. File hỏng hay của bản mới hơn để sang bên như file bàn (`closed-corrupt`, `closed-newer`, `closed-unread`), mã đi trong `closed.note`; `closed-unread` báo ở mọi lần nối. Một trong hai file không đọc được thì id card mới đếm từ giờ hiện tại, để không trùng id nằm trong file đó.
- **Phát lại** (`play`): `revive` từng card (đang chạy hay đang chờ thành "Đã dừng", lượt đã có câu trả lời thì là Xong; câu chưa đọc vào nháp của bố cục phát ra, và ở lại trong bản lưu tới khi trang báo bố cục có card đó), rồi `desk` và các `restore`. `desk.view.cards` có tên mọi card của bàn (chưa có bố cục thì `{}`), nên trang biết ngay bàn có trống không.
- **Card sống từ file** (`saved.wake` → `wake` trong `daemon/sessions.js`), một lần, trước mọi việc khác. File dùng để **nối tiếp**, không để nới quyền:
  - **Chế độ quyền không sống qua một lần mở lại.** `edits`, `bypass` hay chế độ lạ trong file luôn thành `ask`; `ask` và `plan` giữ nguyên. Card mang cờ `lowered` để trang nói rõ, gỡ khi có lượt mới. Lời báo cũng mất khi bạn chọn chế độ khác trên chip. Chỉ tải lại trang thì card giữ cái đang hiện trên chip: bản lưu ghi cấu hình của chip (`saved.pick`: câu vừa nhận, tin `pick`, kế hoạch vừa duyệt), không ghi cấu hình của lượt đang chạy. Mọi lần chạy dùng `cfg` do trang gửi, qua `bad(cfg)` và `allowed` như câu mới. Effort lạ thành `medium`; model lạ bị từ chối lúc gửi.
  - **File quyết định thư mục và loại card** (có thư mục hay không): đổi `cfg.folder` trong file thì card chạy ở chỗ mới. Đây không phải ranh giới bảo mật: ai ghi được file thì đang chạy với quyền của chính bạn. Chip thư mục trên card luôn là chỗ card sẽ chạy.
  - **Thư mục được xét** (`stuck`) lúc nhận câu, sau khi chờ tiến trình cũ thoát, và ngay trước khi mở Claude Code: phải đúng là đường dẫn thật, còn đó, là thư mục, không chứa chỗ tạm của daemon (`folder-gone`), không nằm trong `~/.deskpocket` (`folder-own`, cả khi chọn cho card mới). Giữa lần xét cuối và lúc Claude Code khởi động vẫn còn một khoảng rất ngắn.
  - `sid`, `lastUuid` phải là UUID, vì chúng thành tham số dòng lệnh của Claude Code. `from` chỉ được trỏ tới card cha. Lời giao việc của card Todo (`seed`) không nằm trong file: dựng lại từ `ref`, `title`, `summary` hiện trên card.
  - **Biết và để vậy:** card làm việc ở thư mục nhà với chế độ tự sửa file thì Claude ghi được `~/.deskpocket/desk-*.json`, tức là sửa được bàn. Các luật trên giữ cho việc đó không nới được quyền sau khi mở lại. Cấm chọn thư mục nhà là chuyện của chủ dự án.
- **Session không còn** (`session-gone`): `resume` trả `error_during_execution` với "No conversation found with session ID", hoặc trả lỗi bất kỳ hay tự thoát ("exited with code") trước khi có `init`, tin `assistant` hay `status: compacting` nào (lượt `/compact` thì `init` chỉ tới sau khi nén xong). Không khởi động được tiến trình thì không tính. Đúng câu "No conversation found…" thì session mất thật: daemon bỏ mã ấy khỏi mọi lượt đang dùng nó, kể cả của card khác, và đánh dấu lượt `lost`. Các lỗi còn lại chỉ là đoán, nên chỉ bỏ ở card gặp lỗi; nhánh đang nối bằng lượt của card cha thì để yên lượt đó. Card nhớ trong bộ nhớ (`Card.shun`, nhánh rẽ ra sau đó nhận bản sao) là đừng nối session ấy nữa; `base` trong bản lưu không bị xóa. Khởi động lại daemon, hay đóng card rồi mở lại, thì `shun` mất: card chưa có câu trả lời mới sẽ thử lại một lần, có thể gặp lỗi này thêm một lần. Cả hai trường hợp, câu sau của card mở session mới, kèm các câu đã hỏi (`lostContext`, mục 5), nên lỗi này không lặp lại.
- **Cờ `halted`** ("dừng lúc tắt"): đặt khi mất kết nối, tắt daemon, hoặc khi đọc file của lần chạy bị ngắt đột ngột; gỡ khi card có lượt mới.
- **Trang nối lại sau khi đứt mạng:** bố cục và nháp ở chính trang đó mới hơn nên được giữ; vừa bị tab khác chiếm (`bye`) thì lấy bản của daemon. Trang không gửi `view` trước khi nhận `desk`.
- **Sau khi mất kết nối** lượt đã dừng im lặng như sau nút Dừng, nhưng `sid` và `lastUuid` của nó vẫn được nghe tới khi tiến trình thoát, rồi ghi vào file. Tắt daemon thì chờ các lượt thoát xong mới ghi lần cuối (tối đa 4 giây).
- **Hình dạng:** `{version, n, view, cards: [...]}`, card cha đứng trước card con; `n` là số lớn nhất đã dùng làm id card. Card quá 2 MB thì `trim` cắt lịch sử cũ cho tới khi vừa. Đó **không phải trần cứng**: lượt cuối, bản mới nhất của mỗi tài liệu, câu hỏi, mã session và danh sách việc không bao giờ bị cắt.
- **Bộ nhớ:** thứ bị cắt khỏi file thì bản ghi trong daemon cũng bỏ, cùng lúc gói (chậm nhất 5 giây sau thay đổi). Còn lại không có trần: phần không bị cắt nói trên, và số card trên bàn.
- **Dòng danh sách → card con:** nối theo `list` và `row` của `split`, khi dòng đó vẫn cùng tên (danh sách có thể vừa bị thay).
- **Daemon chết đột ngột** (`kill -9`): card nằm trong file đúng như lúc đó (`working`, lượt `running`); lúc đọc lại `revive` mới đổi thành "Đã dừng" kèm `halted`. Id card mới đếm tiếp từ `n`.

## 7. Bảo mật tiến trình nền [bắt buộc trước khi chạy agent thật]

Daemon cho Claude đọc, sửa file và chạy lệnh. Nó mở cổng trên localhost, nên mọi trang web đang mở đều có thể thử nối vào. Một trang web khác vẫn gửi được yêu cầu tới cổng này (CORS không ngăn việc gửi, chỉ ngăn việc đọc), nên không được tin vào luật CORS.

1. **Chỉ nghe ở `127.0.0.1`.**
2. **Kiểm tra header `Host`** của mọi yêu cầu (trang, `GET /events`, `GET /shot`, `GET /made`, `POST /msg`, `POST /blob`): chỉ nhận đúng `127.0.0.1:<cổng>` và `localhost:<cổng>`. Thiếu bước này, kẻ tấn công dùng **DNS rebinding** trỏ tên miền của họ về máy bạn và đọc được trang chứa token.
3. **Kiểm tra `Origin`** của `POST /msg` và `POST /blob`, so khớp chính xác với origin của app; POST thiếu `Origin` thì từ chối; `GET /events`, `GET /shot` và `GET /made` có `Origin` sai hoặc `Sec-Fetch-Site` khác `same-origin` cũng bị từ chối (trang ở cổng khác trên localhost vẫn gửi được cookie).
4. **Token ngẫu nhiên mỗi lần chạy**, chỉ đưa cho trang app do chính daemon phục vụ, dưới dạng cookie `dp` (xem mục 6), không đặt trong URL.
5. **Thư mục làm việc (`cwd`) không phải ranh giới.** Lệnh Bash vẫn chạy được ra ngoài. Lớp giới hạn là sandbox của SDK (`shell` trong `daemon/sessions.js`), mà lệnh xin ra ngoài thì được, nên giao diện không được hứa là "chỉ trong thư mục". Trên Windows chưa dùng sandbox: xem "Trên Windows" ở cuối mục này.
    - **Chỉ hỏi khi việc đó nguy hiểm** (chủ dự án yêu cầu 28/12, bảng đầy đủ ở [plan](plans/2026-12-28-bot-hoi-quyen.md)): xóa dữ liệu, đọc giá trị riêng tư, ghi ra ngoài thư mục. "Bỏ qua quyền" không hỏi gì; chọn được ở giao diện, không cần cờ. Câu hỏi lựa chọn và kế hoạch thì luôn tới người dùng.

      | Việc | Hỏi từng lần, Tự nhận sửa file | Plan mode | Bỏ qua quyền |
      |---|---|---|---|
      | Đọc file ở bất kỳ đâu (Read, Glob, Grep) | không hỏi | không hỏi | không hỏi |
      | Đọc file có tên riêng tư (`secret`: `.env`, `.ssh`, `*.pem`, tên có `token`…), kể cả qua symlink | hỏi | hỏi | không hỏi |
      | Đọc chỗ cất đăng nhập của Claude Code (điểm 10) | cấm | cấm | cấm |
      | Lệnh thường, trong hay ngoài sandbox | không hỏi | Claude Code quyết; ra ngoài sandbox, chạm ra ngoài thư mục (`outsideCwd`), `git` trên Windows thì hỏi | không hỏi |
      | Lệnh nguy hiểm (`risky`) | hỏi | như dòng trên | không hỏi |
      | Công cụ MCP (điểm 18) | chỉ hỏi khi tên nói là xóa | hỏi | không hỏi |
      | WebSearch, WebFetch | không hỏi | hỏi | không hỏi |

    - **Một chỗ quyết:** `may` trong `daemon/sessions.js`, hook và `canUseTool` cùng hỏi nó, xét lại ở từng lần gọi. `risky` và `secret` là hàm thuần xét **chữ**: một script tự xóa file, tên ghép trong biến, mẫu như `.e*` đều lọt; ngược lại `echo token` thì hỏi thừa. Lời nhắn của `git commit` không xét.
    - **Ra ngoài sandbox:** Claude gọi lại lệnh với `dangerouslyDisableSandbox`; lệnh thường thì chạy luôn, lệnh nguy hiểm thì hỏi và thẻ mang `outside: true`. Lệnh ở ngoài chạy với **toàn quyền của người dùng**: ghi được ngoài thư mục, và chương trình nó gọi đọc được cả chỗ cất đăng nhập. Luật cấm đọc (điểm 10) chặn lệnh đọc thẳng như `cat ~/.claude.json`, và `store` từ chối lệnh nhắc tới chỗ cất đăng nhập; lệnh không nhắc tên chỗ đó (một script, `grep -r x ~`) thì vẫn đọc được.
    - **Cho phép một lần cho cả card** nằm trong `granted` (chỉ card đó, chỉ lần chạy daemon này, không theo nhánh): mọi lệnh của card, mọi lần đọc tên riêng tư, công cụ hay máy chủ MCP, và đúng một công cụ dựng sẵn khác (WebSearch, WebFetch ở Plan mode). Hai công tắc `auto` áp cho mọi card: lệnh nguy hiểm, công cụ MCP có tên xóa cũng không hỏi; bật thì thẻ đang chờ được cho phép luôn. Plan mode thì công tắc và điều đã cho phép về lệnh không tính. Không bao giờ phủ: sửa file (đã có chế độ "Tự nhận sửa file"), câu hỏi, kế hoạch, máy chủ của `.mcp.json`, công cụ MCP có tên xóa mà không tách rõ máy chủ.
    - Daemon chỉ giữ công tắc trong RAM, chỉ đúng `true` mới là bật, và trang mất kết nối thì về tắt.
    - Repo tự khai `sandbox` lỏng trong `.claude/settings.json` không có tác dụng (`projectConfigRoot`, điểm 10).
    - Kiểm: `daemon/test/outside.test.mjs` (từng chế độ quyền), `sessions.test.mjs` (`risky`, `secret`, `secretRead`), `locks-real.test.mjs` (Claude Code thật, model giả).
6. **"Không thư mục"** (Claude không đọc hay sửa file): SDK không có sẵn chế độ này. Daemon đặt `tools: ['AskUserQuestion']` (chỉ để hỏi lại bạn), thêm hai công cụ `document` và `list` của DeskPocket và máy chủ MCP của người dùng (cùng luật quyền với card có thư mục, điểm 18: một công cụ MCP vẫn chạm được vào máy), và một `cwd` trống cố định: `~/.deskpocket/empty/` (`0700`, chỉ có `.git` trống để Claude Code không đi ngược lên thư mục nhà), để session của các card này nằm chung một chỗ qua các lần khởi động. Chỗ đó phải là thư mục thật của bạn và không có gì khác bên trong (`fixedEmpty`, xét lại ngay trước khi mở Claude Code), vì Claude Code đọc `CLAUDE.md` và cấu hình git ở `cwd`; không đạt thì để yên nó và dùng thư mục tạm của lần chạy. `CLAUDE.md`, `CLAUDE.local.md`, `.claude/` ở `~/.deskpocket` nằm trong `claudeMdExcludes`. Lần hỏi tài khoản vẫn dùng thư mục tạm.
7. **Kiểm tra đường dẫn thư mục** bằng realpath: giá trị đến từ trình duyệt (lưu trong localStorage).
8. **"Bỏ qua quyền"** bật từ giao diện, không cần cờ (28/12; `--allow-bypass` của bản cũ bị bỏ qua). `allowDangerouslySkipPermissions` luôn bật để đổi được giữa chừng, tự nó không nới gì. Lớp bảo vệ trước trang web lạ là điểm 1–4. Card mở lại từ file lưu luôn về "hỏi từng lần".
9. **Không bật `Access-Control-Allow-Origin: *`.**
10. **Cấu hình khóa cho mọi `query()`** (`locked` trong `daemon/sessions.js`, kể cả lần hỏi tài khoản). Dự án là thứ không tin được: chỉ cần mở một repo lạ rồi gõ "hi", `.claude/settings.json` của nó đã có thể chạy mã ngoài sandbox, đổi địa chỉ API và lấy khóa, tự cho phép lệnh, hay mở rộng thư mục được ghi. Vì vậy:
    - `projectConfigRoot` trỏ vào một thư mục tạm của daemon, trong đó **chỉ có** `.claude/skills`, mỗi skill của dự án một symlink. Skill nào có thư mục hoặc `SKILL.md` nằm ngoài thư mục làm việc (qua symlink), hoặc `SKILL.md` trỏ tới chỗ cất token, thì bỏ riêng skill đó. Thư mục làm việc là thư mục nhà thì `.claude` ở đó chính là thư mục cấu hình của tab: không coi là skill của dự án, chỉ dùng skill riêng. Claude Code đọc cấu hình dự án ở đó, không đọc trong thư mục làm việc. Daemon dựng lại nó trước mỗi lượt nếu khác đi. Skill riêng của người dùng cũng vào đây, trùng tên thì skill của dự án thắng. Chúng được **chép** sang thư mục tạm chứ không symlink: trong `~/.claude` công cụ đọc file và sandbox đều bị cấm (xem "Cấm đọc chỗ Claude Code cất token" ngay dưới), mà skill cần đọc file phụ của nó; Read, Glob, Grep vào bản chép không bao giờ hỏi, dù tên file là gì, và luật cấm đọc chỗ cất token xét theo đường dẫn nên không theo tới bản chép. Vì vậy (sửa 30/12) `copySkill` **chỉ chép thứ nằm trong chính thư mục của skill sau `realpath`**: symlink, junction trỏ ra ngoài thì bỏ, trỏ trong skill thì chép nội dung, trỏ vòng lên thư mục cha thì bỏ; chỉ nhận file thường và thư mục. Thư mục của skill được giải thành đường dẫn thật **một lần** rồi chỉ so chữ: nó có thể nằm trong dự án mà lệnh của card đang ghi, và lệnh đó đổi được nó thành symlink tới `~/.claude`. Liên kết cứng tới file cất token của một instance (`.claude.json`, `.credentials.json` và bản sao lưu) thì nhận ra bằng mã file và bỏ; `CLAUDE.md` riêng cũng vậy. Mỗi skill tối đa 10.000 mục và 200 MB, quá thì bỏ skill đó. Chép hỏng giữa chừng thì xóa bản dở, lượt sau thử lại. Bỏ cả skill khi `SKILL.md` trỏ ra ngoài, hoặc thư mục của skill nằm ở chỗ bị cấm (trừ `skills/`) hay chứa cả thư mục cấu hình. Cả thư mục skill là symlink tới chỗ khác (`~/.agents/skills/…`) thì vẫn dùng được. Skill riêng bị bỏ thì terminal của daemon có một dòng nêu tên và lý do. Skill quản lý bằng symlink từng file (`stow --no-folding`: `SKILL.md` là symlink sang `~/dotfiles/…`) và skill trỏ vào `~/.claude/plugins/…` hiện bị bỏ. Còn hở: liên kết cứng tới một file khác ở ngoài thì không phân biệt được với file thường (pnpm cũng dùng liên kết cứng). Skill của dự án không được chép nên file phụ của nó vẫn theo luật cấm đọc (đo bằng Claude Code thật, `locks-real.test.mjs`). Chỉ chép lại khi `SKILL.md` đổi. `CLAUDE.md` của người dùng đi kèm lời hướng dẫn chung (`systemPrompt`), không theo `@file` trong đó, tối đa 40.000 ký tự, và khi là symlink thì đích phải là file `.md`; như lời hướng dẫn chung, nó có tác dụng từ card mới. `settings.json`, hook, rules của người dùng vẫn không nạp. Thư mục làm việc chứa chỗ tạm này (ví dụ `/`) thì bị từ chối.
    - `CLAUDE.md` vẫn đọc từ thư mục làm việc (kể cả `@AGENTS.md`), trừ khi nó là symlink trỏ ra ngoài. `.claude/rules` bị loại.
    - `managedSettings` giữ làm lớp thứ hai. `disableSkillShellExecution`: skill không tự chạy lệnh lúc nạp.
    - **Plugin cá nhân: chỉ chữ, chỉ qua bản chép đã lọc** (`daemon/plugins.js`, từ 30/12). Đưa plugin nguyên bản thì dòng `allowed-tools` trong skill của nó tự duyệt được `Write`, kể cả ra ngoài thư mục làm việc, và **không khóa nào ở trên phủ chỗ này**: `allowManagedPermissionRulesOnly` cố ý chừa plugin đưa qua tùy chọn `plugins`. Vì vậy an toàn dựa vào phép lọc:
      - *Nạp cái nào:* hỏi `claude plugin list --json` ở **thư mục trống** với thư mục cấu hình của tab, nên repo không bật thêm hay tắt bớt được. Chỉ lấy plugin cài ở mức người dùng, đang bật, không lỗi. Hỏi lại khi `settings.json` hoặc `plugins/installed_plugins.json` của tab đổi. Hỏi hỏng thì giữ danh sách cũ, lượt vẫn chạy.
      - *Chép gì:* chỉ `skills/` và `commands/`, chỉ file thường và thư mục thật sự nằm trong plugin; `plugin.json` viết mới, chỉ có tên. Không có `bin/`, vì trên Windows không khóa nào giữ thư mục đó khỏi đường tìm chương trình; không có `.claude-plugin` bên trong một skill. Tối đa 5.000 mục, 50 MB mỗi plugin. Chép không đồng bộ, nên các card khác không phải chờ. Liên kết cứng tới chỗ cất đăng nhập thì bỏ (`loginFiles`, như skill riêng); tới file khác ở ngoài plugin thì không nhận ra được.
      - *Lọc file nào:* mọi thứ mà hệ file mở được bằng tên `SKILL.md`, dù tên trên đĩa viết kiểu gì, và mọi file trong `commands/` có đuôi `.md` hoặc mở đầu bằng `---`. **Đừng chọn file chỉ bằng phép so chữ:** APFS coi `S\u212AILL.md` (dấu Kelvin) và `\u017FKILL.md` (chữ ſ) là `SKILL.md`; bản đầu của phép lọc bỏ sót hai tên đó và skill tự ghi được file (review 30/12). Trên Windows, tên có dấu chấm hay khoảng trắng ở cuối thì bỏ.
      - *Lọc gì:* phần đầu của các file đó luôn được **viết lại**, chỉ gồm các khóa trong `KEEP`, mỗi giá trị là một chuỗi JSON. Đây là danh sách cho phép: khóa lạ, kể cả khóa Claude Code thêm sau này, đều mất. `model` và `effort` cũng mất: đó là lựa chọn của người dùng trên card. **Thêm khóa vào `KEEP` là nới bảo mật.** Khóa tác giả dùng để tự giới hạn (`disallowed-tools`, `disable-model-invocation`) mà không đọc chắc được thì bỏ cả skill hay lệnh đó, vì nạp thiếu giới hạn là nạp ở dạng lỏng hơn; card nói tên thứ bị bỏ một lần cho mỗi bản của plugin (`noSkills`). `daemon/test/plugins-real.test.mjs` thử 22 cách viết và hai tên file trên với Claude Code thật, có đối chứng.
      - Bản chép của **mọi** tab nằm chung một thư mục (`plugRoot`). Card nào cũng bị từ chối `Edit`, `Write` vào đó, ở mọi chế độ, kể cả bản của tab khác, vì sửa nó là thêm lại được `allowed-tools`. Đọc bản của tab mình thì không hỏi. Lệnh thì sandbox giữ (macOS); lệnh chạy ngoài sandbox, và lệnh trên Windows, **vẫn ghi được** vào đó. Vì vậy daemon giữ mã băm của cả bản chép (tên, loại, nội dung) và so lại trước mỗi lần tiến trình của card khởi động; sai thì chép lại từ nguồn, nguồn không còn thì thôi đưa plugin vào (1.000 file: 12 ms trên macOS). Tiến trình đang chạy thì không được so lại. Lệnh như vậy cũng sửa được plugin gốc, nhưng bản gốc luôn qua phép lọc.
      - *Công ty cấm* (`disableSideloadFlags`): Claude Code thoát ngay khi được đưa plugin. Daemon chạy lại một lần không có plugin; lần đó chạy được thì các lượt sau thôi đưa vào, tới khi danh sách đổi, và card nói một lần (`plugins-off`). Mới thử bằng cách đặt cờ này ở `managedSettings` của ta, chưa thử trên máy công ty thật.
      - *Chi phí:* tên và mô tả của mọi skill nằm trong ngữ cảnh của **mọi** card, khoảng 2.800 đến 2.900 ký tự mỗi yêu cầu cho một plugin cỡ `superpowers` hay `ponytail` (đo 30/12). Muốn bớt thì tắt plugin ở terminal.
    - **Luật cấm của dự án** (`daemon/deny.js`, từ 30/12). Trong `.claude/settings.json` của thư mục làm việc, daemon chỉ đọc `permissions.deny` và cộng **sau** `NO_READ`, ở cả `managedSettings` lẫn `settings`. Luật cấm thắng mọi chế độ quyền và không gỡ được khóa nào (đo với luật `!`, luật hỏng, thư mục làm việc là thư mục nhà). Luật bắt đầu bằng `!` và mục không phải chuỗi thì bỏ. Ở `settings`, `Tool(/x)` được viết lại thành đường dẫn tuyệt đối, vì ở đó nó neo sai chỗ. Quá 200 luật hoặc 8.000 ký tự thì lượt **không chạy** (`deny-big`): luật nằm hai lần trên dòng lệnh, mà Windows chỉ cho 32.767 ký tự (một dấu `"` tốn 4 ký tự, nên đếm theo độ dài ở đó), và bỏ bớt luật là âm thầm nới. File hỏng, quá 1 MB hay là symlink ra ngoài thì lượt vẫn chạy và card nói ra (`deny-unread`). Không đọc `settings.local.json`, cũng không đọc `settings.json` của người dùng: thư mục làm việc là thư mục nhà thì không đọc file nào, dù card ở tab nào. Card ở **bản riêng** (điểm 22) lấy luật của cả thư mục gốc, vì file cấu hình chưa commit không theo sang. Claude biết đường dẫn thư mục gốc, nên mỗi luật công cụ file có thêm một bản chặn ở đó (`rooted`), nằm ở **cả** `managedSettings` lẫn `settings`; chỉ đặt ở `settings` thì máy thường không tính (review lần hai, 30/12). Cách viết lại theo đúng cách Claude Code hiểu luật: `/x` và `a/b` neo ở thư mục, `x`, `./x` và `x/**` khớp ở mọi tầng; bài thật so hai thư mục với nhau nên Claude Code đổi cách hiểu thì bài đỏ. Trần đếm trên luật dự án khai; ở bản riêng mỗi luật nằm trên dòng lệnh tới bốn lần nên có thêm trần 24.000 ký tự cho cả bốn, quá thì `deny-big-apart`. **Card gỡ được luật cho lần chạy sau** bằng cách sửa chính `.claude/settings.json`: `Write`, `Edit` vào đó hiện thẻ ở "Hỏi từng lần" và "Tự nhận sửa file", nhưng không hỏi ở "Bỏ qua quyền", và lệnh ngoài sandbox ghi được không hỏi. Luật `Bash(…)` không áp dụng cho PowerShell; trên Windows, luật `Read(…)`, `Edit(…)` không chặn được lệnh tự mở file (`[IO.File]::…`). Cả hai như Claude Code ở terminal.
    - **Cấm đọc chỗ Claude Code cất token** (`NO_READ` trong `daemon/sessions.js`; đo 25/12 trên macOS bằng Claude Code thật, `daemon/test/locks-real.test.mjs`): `~/.claude.json*`, `~/.claude/`, `~/.claude-*/`, ở mọi chế độ quyền, kể cả khi thư mục làm việc là thư mục nhà. Hai lớp: luật `Read(~/…)` cho `Read`, `Grep`, `Glob`; `sandbox.filesystem.denyRead` cho lệnh. Luật đặt ở cả `managedSettings` lẫn `settings`: máy thường chỉ tính luật ở `managedSettings`, máy có cấu hình quản lý của công ty thì bỏ `managedSettings`. Từ 28/12 đây là lớp duy nhất giữ `Read`, `Grep`, `Glob` khỏi chỗ này; đo lại trên macOS: hook trả `allow` luật vẫn thắng, và đường dẫn qua symlink, viết hoa, `/System/Volumes/Data/…` đều bị cấm. **Lớp thứ ba, cho lệnh** (`store` trong `daemon/sessions.js`, 28/12): lệnh thường nay không hỏi, và lệnh ngoài sandbox hay mọi lệnh trên Windows không có sandbox giữ, nên hook từ chối lệnh có chữ `.claude.json` (kể cả bản sao lưu và của instance khác), `.credentials.json`, mục Keychain `Claude Code-credentials`, hoặc thư mục cấu hình ở thư mục nhà (`~/.claude`, `$HOME/.claude-<tên>`, `%USERPROFILE%\.claude`…, trừ `skills/` và `plans/`), ở mọi chế độ kể cả "Bỏ qua quyền". Đây là phép xét chữ: mẫu (`~/.cl*`), tên ghép trong biến, `cd ~` rồi đường dẫn tương đối, tìm cả thư mục nhà (`grep -r x ~`) và chương trình tự mở file vẫn lọt.
    - **Chừa đúng `~/.claude/plans/`** (và `plans/` của instance khác) ở lớp luật: cấm đọc một file là cấm luôn ghi nó, mà plan mode ghi kế hoạch vào đó. Luật không viết được "trừ ra" (`!…`, `[!p]`, `[^p]` đều không chạy) nên dùng ba mẫu tên cộng lại. Tên bắt đầu bằng ký tự ngoài chữ không dấu, số, `.`, `_`, `-` thì lọt lớp này; Claude Code không đặt tên như vậy. `.claude/` của dự án không bị ảnh hưởng.
11. **Không yêu cầu nào được làm chết daemon.** Đường dẫn hỏng (`//`), method lạ, tin quá lớn, bên kia bỏ đi giữa chừng đều chỉ nhận mã lỗi.
12. **Chống nhúng khung và CSP.** Trang app có `X-Frame-Options: DENY`, `frame-ancestors 'none'`, và daemon từ chối khi `Sec-Fetch-Dest` nói trang đang được nạp làm khung. CSP: script chỉ từ chính daemon (không script viết thẳng trong trang), chỉ nối về daemon; style viết thẳng vẫn phải cho phép. `media-src` có `'self'` cho video, âm thanh từ `/made` (điểm 21), và ngoại lệ duy nhất ra ngoài là nhạc: `https://purrplecat-audio.pages.dev`, để thẻ `<audio>` của radio phát được; không thêm máy chủ nào khác, không nới `connect-src`. HTML của agent chạy trong `src/frame.html`, có CSP `sandbox` riêng, không mạng, khác origin với app.
13. **Tài liệu do Claude tạo là nội dung không tin được**, và từ lát 2 nó tự ra bàn, không cần bạn bấm. `md` đi qua `md()` (escape hết), tên và đường dẫn qua `esc()`, `html` chỉ chạy trong `src/frame.html`. Giới hạn 200.000 ký tự, tên 200 ký tự. File đọc để hiện phải nằm trong thư mục sau `realpath`, không đi theo symlink. Đã thử với Claude thật: `fetch`, ảnh và `Image()` trong trang không gửi được yêu cầu nào, trang không chạm được vào app, và script lặp vô tận không treo bàn (Chrome). Mốc Claude đặt thì chỉ là một dòng chữ qua `reveal()`, có chấm rỗng để không giả được mốc do bàn ghi ("Bạn đã cho phép…").
14. **Chữ do Claude viết có thể thành câu hỏi** (dòng danh sách được tách, đoạn trích), mà Claude thì có thể chép từ một file lạ. Vì vậy: không gì chạy trước khi bạn bấm Bắt đầu, và mọi chữ sẽ gửi đều hiện trên card. Claude Code vốn tự đọc `@đường-dẫn` trong câu hỏi mà không qua hook và không hỏi: một dòng có `@~/…` đủ để đưa file ngoài thư mục vào lượt. `locked` đặt `CLAUDE_CODE_DISABLE_FILE_MENTIONS=1` cho mọi phiên, nên Claude phải gọi `Read` và đi qua hook như mọi lần đọc (tên riêng tư thì hỏi, chỗ cất token thì cấm).
15. **Tài khoản** (`daemon/accounts.js`). Mỗi tab là một instance Claude Code ở thư mục nhà: `claude` (`~/.claude`) hoặc `claude-<tên>` (`~/.claude-<tên>`, là `CLAUDE_CONFIG_DIR` của tab). Dữ liệu của riêng DeskPocket chỉ còn `~/.deskpocket/` (thư mục `0700`) với các file bàn (điểm 17), `trust.json` (điểm 18) và `accounts.json` (`0600`, bản 2: danh sách tab đang mở, chỉ có id, tên, màu; đọc được bản 1, `main` thành `claude`, dòng khác bỏ). DeskPocket không giữ mật khẩu, mã hay API key: token nằm ở chỗ Claude Code tự cất.
    - `id` là tên instance, khớp `/^claude(-[a-z0-9]+)*$/`, là chuỗi, dài tối đa 40; kiểm cả khi nhận từ trình duyệt (`acct-add`) lẫn khi đọc từ file, vì id thành đường dẫn `~/.<id>`. Các tin khác chỉ dùng id để tra trong danh sách.
    - Thư mục của instance phải là **thư mục thật nằm ngay trong thư mục nhà**: symlink (có thể trỏ ra ngoài) và file thì không mở, không liệt kê. Instance mới được tạo bằng `mkdir` không đệ quy, quyền `0700`. Với instance có sẵn daemon không đổi quyền, không ghi gì vào đó. Lúc khởi động, tab có instance đã mất khỏi đĩa thì bỏ khỏi danh sách, không tạo lại.
    - Daemon **không đăng xuất và không xóa** instance nào: không còn chỗ nào gọi `claude auth logout` hay xóa thư mục. Đóng tab chỉ bỏ tab khỏi danh sách.
    - `claude` **không** có `CLAUDE_CONFIG_DIR`, kể cả khi chính daemon được chạy với biến đó (đặt cả về `~/.claude` cũng làm mất đăng nhập). Instance khác: bỏ `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `CLAUDE_CODE_USE_*` khỏi env (`envFor`), không thì khóa của máy lọt sang mọi tab. Cùng một chỗ bọc `query` cho cả lượt thật lẫn lần hỏi tài khoản.
    - Thứ `claude auth` in ra (có địa chỉ đăng nhập) bị đọc bỏ: không ghi log, không gửi lên trình duyệt.
    - File hỏng thì đổi tên thành `accounts.json.hong-<thời điểm>` và bắt đầu lại; dòng có id, tên hay màu sai thì bỏ dòng đó.
16. **File đính kèm** (`POST /blob`, `daemon/blobs.js`). Cùng các lớp với `/msg`: `Host`, cookie `dp`, `Origin` khớp chính xác, và phải có trang đang nối. Mọi lớp này xét trước khi nhận byte nào của thân. Thân tối đa 50 MB (`/msg` vẫn 1 MB); ảnh, PDF, chữ tối đa 5 MB, ép sau khi nhận loại. Loại nhận theo **byte đầu file**, không theo tên hay `Content-Type`; file chữ phải là UTF-8 hợp lệ và không có byte 0. Ảnh, PDF, chữ chỉ nằm trong bộ nhớ; loại khác nằm trên đĩa (dưới đây). Không có đường nào đọc lại qua HTTP; gắn với tab đã tải lên, tab khác dùng id đó thì nhận `att-gone`; mỗi file dùng cho đúng một câu; bỏ sau 10 phút chưa dùng; tổng mọi tab tối đa 100 MB trong bộ nhớ và 1 GB trên đĩa. Tên file là chữ của người ngoài và nằm trong câu gửi Claude, nên được dọn thành một dòng, bỏ ký tự điều khiển và đảo chiều, tối đa 200 ký tự. Hình thu nhỏ và ảnh xem lớn là `data:` URL do trình duyệt tạo, nên CSP không đổi.
    - **Loại khác, trên đĩa.** Nằm trong `att/` của thư mục tạm của daemon (`daemon/rundir.js`), ngoài mọi thư mục làm việc: thư mục `0700`, file `0600`. Tên trên đĩa do daemon đặt (id ngẫu nhiên cộng đuôi chỉ gồm chữ và số); tên gốc chỉ là chữ trong câu. File mở bằng cờ "phải chưa tồn tại", và thư mục đang là symlink thì từ chối. Quá 5 MB thì ghi thẳng ra đĩa theo từng mẩu, không gom trong RAM.
    - File chưa thuộc câu nào nằm ở `att/new`, không card nào đọc được. Câu được nhận thì file chuyển vào thư mục riêng của card (`att/card-…`), tối đa 200 MB mỗi card.
    - **Đọc** (`inAttached` trong `daemon/sessions.js`): `Read`, `Glob`, `Grep` vào thư mục đính kèm của **chính card đó** thì không hỏi, dù tên file là tên riêng tư. So trên đường dẫn thật và theo mọi cách hiểu một đường dẫn (`readings`, xem ngay dưới); đường dẫn tới thư mục đó phải viết thẳng ra; mẫu `Glob` có `..` thì không được, và trong thư mục có symlink, hard link hay thư mục con (daemon không bao giờ tạo) thì bỏ cả ngoại lệ. Card khác, tab khác, nhánh rẽ ra thì theo luật chung của file ngoài thư mục (28/12): đọc được nếu biết đường dẫn. `Write`, `Edit`, `NotebookEdit` vào `att/` luôn bị từ chối; so bằng định danh thư mục (`under` trong `daemon/paths.js`), nên viết hoa hay đi qua `/System/Volumes/Data` cũng không lọt.
    - **Xét đường dẫn của `Read`, `Glob`, `Grep`** (`readPaths`, `secretRead`, cùng file). Ta không biết chắc Claude Code hiểu một chuỗi ra sao, nên xét các cách hiểu thường gặp (`readings`): nguyên văn, cắt khoảng trắng và ký tự không hiện ở hai đầu, bỏ dấu `\`, từng nhánh của `{a,b}` kể cả lồng nhau; cộng với chỗ thật mà nó trỏ tới. Chỉ một cách là tên riêng tư thì hỏi. Chuỗi quá 1024 ký tự, mở ra quá nhiều nhánh hay không phải chuỗi thì từ chối (xét hết thì daemon đứng). Không thấy: `Grep` cả một thư mục mà trong đó có `.env`, và symlink nằm sâu trong thư mục được tìm. **Ghi file** dùng chung các cách hiểu này: lệnh cấm ghi vào `att/`, và dòng "Nằm ngoài thư mục làm việc", "ghi đè file" trên thẻ xin quyền.
    - **Lệnh** đọc file đính kèm thì theo luật chung của lệnh. Sandbox cho đọc mọi chỗ không bị cấm và không cho ghi vào đó. Đã xác nhận bằng chạy thật trên macOS ngày 24/12 (`unzip` đọc được, `touch` bị từ chối); chưa xác nhận trên Linux.
    - **Dọn:** đóng card, xóa tab, hết 10 phút chưa dùng, daemon thoát. Mất kết nối thì không: file loại khác đã vào card sống tới khi đóng card, vì card còn hỏi tiếp được. Daemon chết đột ngột thì lần khởi động sau xóa thư mục `dp-<pid>-…` của những tiến trình không còn chạy (`sweep`). Trước mỗi lượt daemon kiểm lại thư mục tạm: không phải thư mục thật, không phải của mình, hoặc quyền khác `0700` thì mở thư mục mới.
17. **Bản lưu của bàn** (`daemon/store.js`, `daemon/saved.js`, `daemon/closed.js`). Hội thoại, lệnh, diff, tài liệu nằm dạng **chữ thường, không mã hóa** trong `~/.deskpocket/desk-<id tab>.json` và `closed-<id tab>.json` (đã duyệt 24/12), file `0600`, cùng mức với session trong `~/.claude/projects`. Tên tab kiểm bằng `goodId` trước khi thành tên file. Ở tầng card, lượt, file đính kèm và danh sách việc chỉ ghi các trường có tên trong `src/record.js`; bên trong `events`, `todos`, `tasks`, `changes`, `artifacts`, `cfg` thì ghi nguyên thứ daemon đã phát ra cho giao diện hoặc tự giữ. Không nội dung hay hình thu nhỏ của file đính kèm (chỉ tên và loại), không token, cookie, biến môi trường của daemon; nhưng chữ mà Claude viết hay lệnh nó chạy thì lưu nguyên, kể cả khi có bí mật trong đó, và dòng log có thể chứa đường dẫn thư mục đính kèm tạm. Ghi ra file tạm rồi `rename`; thư mục là symlink thì từ chối ghi, quyền rộng hơn `0700` thì siết lại. File hỏng đổi tên thành `.hong-<giờ>`, file do bản DeskPocket mới hơn ghi thành `.moi-<giờ>`, không bao giờ ghi đè lên chúng. **Đọc lại thì coi file là dữ liệu chưa đáng tin:** `readCard` kiểm từng trường mà trang vẽ (id đúng dạng `d<số>`, trạng thái file, số dòng, dấu của dòng diff… chỉ nhận giá trị định sẵn), ở cả daemon lẫn trình duyệt; chữ đi qua cùng đường escape như tin thường. Bố cục từ trình duyệt được kiểm cỡ và kiểu trước khi lưu (`readView`). **Đường ra qua mạng:** từ lát 1b, `/events` phát lại toàn bộ hội thoại, lệnh và diff đã lưu của mọi tab cho trang nào qua được Host, Origin và cookie. Lớp bảo vệ vẫn như trước, nhưng lượng dữ liệu nằm sau nó lớn hơn; quyền file `0600` không che đường này.
    - **Phiên Claude Code của người dùng** (`daemon/terminal.js`, duyệt 29/12). Daemon, không phải agent, đọc hội thoại Claude Code trong `projects/` của tab: chỉ đọc, chỉ qua hàm của SDK, chỉ khi người dùng mở danh sách hoặc chọn một phiên. Agent vẫn bị cấm đọc `~/.claude*` như điểm 10; không lớp nào được nới. Trang chỉ gửi mã phiên dạng UUID (kiểm trước khi chạm đĩa), không gửi đường dẫn; phiên của tab khác thì không tìm thấy. Phiên gốc không bao giờ bị ghi vào. Nội dung được chọn thì nằm thêm trong `desk-<id tab>.json`, chỉ gồm câu hỏi, câu trả lời và dòng bước rút gọn, không có kết quả công cụ; mã phiên không ra trang. Bản ghi qua `readCard`, thư mục qua cùng cách xét như mọi card, quyền của terminal không theo sang. Windows: thư mục chỉ khác đường dẫn thật ở chữ hoa thường (người dùng gõ `cd c:\repo`) thì đổi về đường dẫn thật trước khi xét; symlink, junction vẫn bị từ chối. Hỏi trạng thái bằng `claude agents --json` không phải lúc nào cũng chỉ đọc: thư mục nhà chưa có `.claude.json` thì Claude Code tự tạo file đó và một bản sao trong `.claude/backups/`; đã có thì không file nào đổi (đo 29/12, macOS). Tiến trình đọc hỏng thì log chỉ ghi loại lỗi, vì lời báo có thể mang nội dung phiên.
18. **Máy chủ MCP của người dùng** (`daemon/mcp.js`). Tiến trình MCP chạy **ngoài sandbox**, với quyền của người dùng. Người dùng đã cài thì được dùng: chỉ tên nói là xóa mới hỏi (28/12). Bảng ca đầy đủ: [plan MVP](plans/2026-12-24-mvp-dong-nghiep.md), "Lát 2" và "Lát 3", phần luật riêng của Jira ở đó đã bỏ; kiểm bằng `daemon/test/mcp.test.mjs` và `mcp-real.test.mjs` (Claude Code thật, model và máy chủ giả).
    - **Nguồn** (`readServers`), đọc lại ở mỗi lượt, chỉ đọc; trùng tên thì dòng trên thắng, như Claude Code (đo 25/12):

      | Nguồn | Nạp |
      |---|---|
      | `projects[<gốc git>].mcpServers` trong file cấu hình của instance (`~/.claude.json` với `claude`, `~/.claude-<tên>/.claude.json` với tab khác), chỗ `claude mcp add` mặc định ghi vào. Worktree thì theo repo chính, khi repo chính cũng ghi nhận nó | Luôn |
      | `.mcp.json`, từ thư mục làm việc lên tới gốc git, file gần nhất thắng | **Sau khi người dùng đồng ý** |
      | `projects[<thư mục>].mcpServers` của các thư mục cha nằm ngoài dự án, gần hơn thắng, rồi tới của thư mục nhà (28/12: `claude mcp add` gõ ở thư mục nhà ghi vào đây) | Luôn |
      | `mcpServers` mức người dùng, cũng ở file cấu hình đó | Luôn |

      Thư mục con nằm trong gốc git mà có mục `projects` riêng thì mục đó thắng dòng đầu. Card "Không thư mục" có máy chủ mức người dùng và của thư mục nhà. Dự án không liên quan thì không nạp. Máy chủ đã tắt cho dự án bằng `/mcp` (`disabledMcpServers`, `disabledMcpjsonServers`) thì bỏ. `strictMcpConfig: true` giữ nguyên. **Không nạp:** connector claude.ai, MCP của plugin.
    - **`.mcp.json` do repo viết, mà SDK mở không hỏi**, nên daemon hỏi trước khi Claude Code của lượt đó chạy (`serversOf`). "Bỏ qua quyền" thì mở luôn, không hỏi, không ghi nhớ, trừ máy chủ mà card đó đã từ chối. Thẻ hiện mọi trường, đủ từng chữ, trừ giá trị trong `env` và `headers`: chỗ đó chỉ hiện tên, và `${BIẾN}` nào của máy sẽ được gửi đi. Đồng ý thì nhớ trong `~/.deskpocket/trust.json`, chung mọi tab, chỉ có mã băm của (thư mục, tên, nội dung); một chữ đổi là hỏi lại. **Nội dung file mà lệnh đó chạy đổi thì không hỏi lại**, như Claude Code. Từ chối thì card chạy tiếp không có máy chủ đó, và card đó không hỏi lại. File hỏng, quá 100.000 byte hay trỏ ra ngoài dự án thì bỏ.
    - **Trùng tên mà đã là máy chủ khác** (nội dung đổi, hay dự án khai đè lên máy chủ của người dùng) thì điều đã cho phép trong card cho tên đó bị xóa.
    - **Mục không dùng được thì bỏ, card vẫn chạy:** file thiếu hay hỏng, mục sai dạng, tên có ký tự ngoài chữ, số, `-`, `_` hoặc có `__` (dấu ngăn trong tên công cụ), và tên `desk`. Trường `tools` (cấu hình tự khai quyền) bị bỏ. `${VAR}` do Claude Code khai triển.
    - **Chỗ đứng.** Mọi máy chủ stdio do `daemon/mcp-run.js` mở hộ (`standIn`, 28/12), vì Claude Code mở mọi máy chủ ở `projectConfigRoot` (điểm 10) và SDK không có chỗ khai thư mục chạy. Nhờ vậy `npx` và file `.cmd` cũng mở được trên Windows. Mức người dùng: thư mục nhà, ở mọi card (đứng trong thư mục của card thì `npx <gói>` chạy được gói nằm sẵn trong `node_modules` của một repo lạ). Của dự án: thư mục của card. Khai ở thư mục cha hay thư mục nhà: chính thư mục đó.
    - **Quyền quyết ở hook `PreToolUse`**, để Claude Code không tự hỏi thêm. Hook và `canUseTool` dùng chung một hàm nên luôn khớp nhau. **Một luật cho mọi máy chủ** (chốt 25/12, [plan](plans/2026-12-25-trung-lap.md)): DeskPocket không biết tên máy chủ nào; không tin `readOnlyHint` mà máy chủ tự khai.

      | Công cụ | Hỏi từng lần, Tự nhận sửa file |
      |---|---|
      | Tên có `delete`, `remove`, `destroy`, `purge`, `erase`, hoặc chữ riêng `drop`, `wipe` | Hỏi; được chọn cho phép trong card: đúng công cụ đó, hoặc mọi công cụ của đúng máy chủ đó. Tên không tách rõ được máy chủ (`mcp__delete`, `mcp__a___delete`) thì hỏi từng lần |
      | Còn lại, kể cả công cụ ghi | Không hỏi |

      Plan mode: hỏi mọi công cụ. "Bỏ qua quyền": không hỏi.

      Thẻ hiện **đủ từng chữ** của mọi tham số; cộng lại quá 100.000 ký tự thì cắt bớt và nói còn bao nhiêu dòng.

    - **Cho phép trong card** (`'card'`: công cụ này, `'server'`: mọi công cụ của máy chủ này) chỉ nằm trong bộ nhớ của card đang chạy: không ghi vào file lưu, không đọc từ file, không sang nhánh hay card khác. "Mọi công cụ của máy chủ" không gồm các công cụ hỏi từng lần. Daemon tự kiểm lại: trang gửi hai giá trị này cho thẻ không có lựa chọn đó thì tính là từ chối.
    - **Kết quả quá lớn** (khoảng 50 KB) thì Claude Code cất ra file trong `~/.claude/projects/`, Claude không đọc được và ta không mở. `GUIDE` dặn gọi lại với ít trường hơn hoặc chia trang, và nói rõ khi danh sách chưa đủ.
    - **Bí mật.** Mọi giá trị trong mục cấu hình (`command`, `args`, `env`, `url`, `headers`, `oauth`…) không vào tin gửi trang, file lưu hay log. File hỏng thì im lặng, vì lỗi của `JSON.parse` trích nội dung file. Câu báo lỗi của Claude Code và dòng `✕` được che (`hider`: mọi chuỗi trong cấu hình và từng phần của nó, từ 6 ký tự; che nhầm vài chữ thường thì chấp nhận) **trước khi** cắt ngắn. Cấu hình đi tới Claude Code qua stdin, không nằm trên dòng lệnh.
    - **Máy chủ không nối được:** daemon xem `mcp_servers` trong tin `init`, lúc đó mọi máy chủ đã nối xong hoặc đã hỏng, rồi gửi `update {noMcp: [tên]}` ở mọi lượt còn hỏng. Không cài gì thì không báo gì.
    - **Task lấy từ đâu** (Jira, Trello, một file trong dự án…) là do `CLAUDE.md` của dự án, công cụ đã cài và lời người dùng. `GUIDE` chỉ dặn cách làm: không đoán mã task, đọc task và bình luận trước, chỉ ghi khi được nhờ.
19. **Ảnh do công cụ MCP trả về** (`daemon/shots.js`). Nội dung là của người ngoài (trang web, task).
    - **Chỉ nhận PNG, JPEG, GIF, WebP đúng chữ ký đầu file**, không theo kiểu mà công cụ khai. Tối đa 5 MB và 40 triệu điểm ảnh mỗi ảnh, 12 ảnh mỗi lượt; kích thước đọc từ đầu file, vì vài chục byte cũng khai được một ảnh tốn hàng GB khi giải mã; ảnh bị bỏ thì card nói bao nhiêu và vì sao. Ảnh của subagent chưa hiện, như log của nó.
    - **Bản gốc** là thứ Claude Code đưa ra, không phải byte công cụ gửi: Claude Code đã thu nhỏ ảnh lớn và thay ảnh hỏng bằng chữ trước khi daemon thấy. Nó nằm trong RAM, tối đa 100 MB chung mọi tab, đầy thì bỏ ảnh cũ nhất; xóa hẳn một mục trong "Đã đóng", xóa tab hay tắt daemon là hết. Đóng card thường thì giữ, vì còn mở lại. `GET /shot/<id>` (id ngẫu nhiên) cần đúng `Host`, cookie `dp` và không được gọi từ trang khác hay nạp làm khung; trả đúng kiểu theo chữ ký, `nosniff`, `no-store`, CSP `default-src 'none'; sandbox`. CSP của app không đổi: ảnh cùng origin đã được phép.
    - **Bản nhỏ** (cạnh dài 240 px, tối đa 64 KB) do trang làm, từng ảnh một, daemon kiểm lại chữ ký và chỉ nhận một lần cho đúng ảnh của đúng card, rồi lưu trong file của bàn, dạng thường như phần còn lại của hội thoại. Mở lại bàn thì còn bản nhỏ; bấm vào mà bản gốc đã mất thì xem bản nhỏ. Card quá cỡ thì bản nhỏ của lượt cũ bị cắt trước tiên.

20. **Tiện ích trình duyệt** (`extension/`, Manifest V3; [plan](plans/2026-12-27-card-trinh-duyet.md), kiểm bằng `scripts/live-test.mjs`). Quyền `debugger` với tới được mọi tab, nên tiện ích tự giới hạn, không trông vào trang:
    - Chỉ nhận kết nối từ khung chính của `http://localhost:5180` và `http://127.0.0.1:5180`. Trang HTML của agent chạy trong khung sandbox nên không gọi được. Trang khác chiếm cổng 5180 lúc DeskPocket tắt thì gọi được, nhưng vẫn vướng các giới hạn dưới.
    - Chỉ gắn vào tab **đang bị một công cụ khác điều khiển**, không bao giờ vào tab DeskPocket.
    - Lệnh gửi tới tab là một danh sách cố định: chiếu hình, giả lập đang được nhìn, chuột, phím, chữ. Không chạy JavaScript, không đọc cookie. Trang gửi dữ liệu, không gửi tên lệnh; chuột và phím chỉ nhận khi card đang phóng to.
    - Trang đóng hay mất kết nối thì gỡ khỏi mọi tab.
    - Hình, tên tab, địa chỉ chỉ nằm trong RAM của trang: không ghi đĩa, không gửi daemon, không đưa cho Claude.
    - Mã tiện ích cố định nhờ `key` (khóa công khai) trong manifest. Khóa riêng đã bỏ; đưa lên cửa hàng thì có mã khác, phải đổi `EXT` trong `src/live.js`.

21. **File card tạo hoặc sửa** (`daemon/made.js`, `GET /made` và tin `reveal`; chủ dự án duyệt bốn chỗ nới 28/12, [plan](plans/2026-12-28-xem-moi-file.md)). Nội dung do agent hay người ngoài làm ra.
    - **Xem được gì:** cùng `Host`, cookie `dp` và luật "không từ trang khác" như `/shot`. Card phải đang trên bàn, thư mục của nó còn dùng được; đường dẫn phải khớp đúng một dòng `changes` hoặc `artifacts` trong bản lưu của card. Bản lưu cũng chưa đáng tin, nên đường dẫn thật còn phải nằm trong thư mục và trùng với đường dẫn viết ra: không `..`, không qua symlink, kể cả symlink trỏ vào trong. Tên riêng tư (`secret`) thì không trả.
    - **Loại theo chữ ký đầu file**, tên không có nghĩa gì, trừ SVG (là chữ nên cần thêm đuôi `.svg`). Ảnh quá 40 triệu điểm ảnh hay không đọc được kích thước thì không trả; với AVIF lấy kích thước lớn nhất khai trong file.
    - **Trả về** `nosniff`, `no-store`. Ảnh, video, âm thanh kèm CSP `default-src 'none'; sandbox` và bị 403 khi nạp trong khung, nên script trong SVG không chạy ở đâu cả.
    - **PDF được nạp trong `iframe`, không `sandbox`:** trình xem PDF của Chrome, Edge không chạy trong khung sandbox. Chỉ khi chữ ký là `%PDF-`; có `X-Frame-Options: SAMEORIGIN`; `frame-src 'self'` của app vẫn chặn khung chuyển hướng ra ngoài.
    - **`reveal` chạy đúng một lệnh**, tham số dạng mảng, không qua shell, và chỉ mở thư mục: `open -R <file>`, `explorer /select,"<file>"`, `xdg-open <thư mục chứa>`. Không có "mở bằng app của máy": agent tạo được `.bat`, `.command`, mở là chạy. Tên riêng tư thì vẫn chỉ ra được, vì không lộ nội dung. `explorer` tự cắt dòng lệnh theo dấu phẩy nên daemon tự đặt nháy (`windowsVerbatimArguments`; tên file trên Windows không chứa được dấu nháy); chưa thử trên Windows thật.
    - **Biết và để vậy:** giữa lúc xét đường dẫn và lúc mở file còn một khoảng rất ngắn, một lệnh đang chạy có thể đổi một thư mục cha thành symlink. Khi đó vẫn chỉ ra được ảnh, PDF, video, âm thanh, và chỉ cho trang của chính bạn.

22. **Bản riêng: daemon tự chạy `git`** (`daemon/apart.js`, chỗ duy nhất; [plan](plans/2026-12-29-worktree.md), duyệt 29/12). Lệnh này chạy **ngoài sandbox**, trên repo có thể không đáng tin, mà cấu hình của repo chạy được chương trình. Không lớp nào ở trên bị gỡ hay nới. Mỗi ý dưới đây có ca trong `daemon/test/apart-guard.test.mjs` (dừng và gỡ: `apart.test.mjs`):
    - **Hook và fsmonitor bị tắt:** `core.hooksPath` trỏ vào một thư mục không bao giờ được tạo, `core.fsmonitor=false`.
    - **Xét repo trước lệnh `git` đầu tiên ở đó** (`vet`), chỉ bằng Node và `git config --file … --no-includes`: `rev-parse` thôi cũng đã đi theo `include.path`. Xét `config` của kho và `config.worktree`. File cấu hình hay file con trỏ là symlink, FIFO, hoặc con trỏ có byte không phải UTF-8 thì từ chối: git và daemon có thể đọc ra hai thứ khác nhau, và FIFO làm đứng daemon. Sau đó so kho và thư mục mà `git` thấy với kho đã xét, khác thì từ chối; `GIT_CEILING_DIRECTORIES` và `safe.bareRepository=explicit` không cho nó sang một repo khác.
    - **Xét xong thì `git` không đọc cấu hình của repo nữa** (macOS, Linux). Một lệnh đang chạy trong sandbox tráo được repo ngay sau bước xét. Đã đo với sandbox thật của Claude Code: card đứng ở repo thì `.git/config`, `commondir`, `hooks` bị chặn ghi, nhưng card đứng ở **thư mục cha** thì ghi được `commondir`, và đổi tên để thay được cả `.git`; `config` của submodule và của repo bare thì luôn ghi được. Nên `git` chạy với một **kho chung dựng riêng** (`stand`), ở chỗ sandbox không ghi được: `config` là bản đã xét, `objects`, `shallow` là symlink tới kho thật. Windows không có sandbox để mà thoát, nên ở đó chỉ ghim đường dẫn của kho.
    - **`git` cũng không ghi về bản riêng ở trong repo** (macOS, Linux). Ghi thẳng ở đó thì symlink đặt vào `worktrees/<tên>` đúng lúc làm `git` ghi file ra ngoài repo (`index` thành `~/.zshenv` là chạy lệnh), hay xóa sạch một thư mục khác khi nó tự dọn; đã tái hiện cả hai. Vì vậy:
        - `worktrees` của kho dựng riêng là thư mục thật; xong hết daemon mới đổi tên `<tên>` sang kho thật. Gỡ thì đổi tên ngược ra rồi mới xóa. Đổi tên cần cùng ổ đĩa: dựng trong `runDir`, khác ổ thì trong `~/.deskpocket-wt`, vẫn khác nữa thì từ chối (`apart-volume`).
        - Lúc chép file, `git` chỉ thấy một `refs` riêng có đúng nhánh vừa tạo, không thấy `packed-refs`. Lúc gỡ cũng không thấy `packed-refs`: xóa ref là ghi lại cả file đó, đi theo symlink, mà tên ref bên trong do repo đặt (đã đo).
        - Reflog của nhánh mới không đi vào repo, nơi file ấy có thể là symlink ra `~/.zshrc`.
        - Trước mỗi lần ghi vào kho thật (`update-ref`, chuyển `<tên>` sang), daemon xét lại đường dẫn thật của kho, `worktrees`, `refs`, `refs/heads`, `refs/heads/deskpocket`, `refs/deskpocket`, `reftable`: có symlink thì từ chối. Mốc `refs/deskpocket/<tên>` ghi sau cùng.
        - **Còn lại:** tráo đúng giữa lúc xét và lúc ghi. Qua `update-ref` thì ra ngoài repo được một file có tên do daemon đặt, nội dung chỉ là mã commit (với `reftable`: file của định dạng đó, và có thể gộp, xóa bảng cũ). Qua lần đổi tên thì ra ngoài được một thư mục mới tên `<repo>-<6 ký tự>`, không ghi đè, không xóa gì (lật `worktrees` liên tục: 2 trên 40 lần). Đổi tên là thao tác của Node, mà Node không có `renameat`, nên bước sandbox cho `git` **không** đóng khe này.
    - **`git` không chép hộ file nào của kho sang chỗ agent đọc được** (macOS, Linux). `worktree add` chép nội dung `info/sparse-checkout`; nó là symlink tới chỗ cất token thì vòng qua luật cấm đọc ở điểm 10 (đã tái hiện). Daemon tự đọc `info/sparse-checkout`, `info/attributes`, `info/exclude`, chỉ nhận file thường tới 1 MB (xét lại trên chính file đã mở), không thì từ chối. `packed-refs`, `shallow`, `HEAD`, `index` thì `git` đọc nhưng không chép ra đâu.
    - `rev-parse` đầu tiên là lệnh duy nhất đọc cấu hình thật; nó không chạy chương trình nào, và cần chạy trước khi ghim để git còn xét chủ của thư mục (`safe.directory`).
    - `core.protectHFS`, `core.protectNTFS` luôn bật; tên trong reflog là `DeskPocket`, không phải `user.name` do repo viết.
    - **Từ chối tạo** (`apart-program`) khi cấu hình của repo có: bộ lọc `filter.*.clean|smudge|process`; hook khai trong cấu hình `hook.*.command` (git 2.54 trở đi, chạy bất chấp `core.hooksPath`; đo với 2.55); và **mọi** `include.path`, `includeIf.*.path`. Phải cấm cả lời nạp thêm vì `includeIf "onbranch:…"`, `"gitdir:…"` tắt lúc xét mà bật lúc chép file, khi `git` đứng ở nhánh và thư mục của bản riêng (đã đo: lệnh chạy được). Khai ở cấu hình của người dùng hay của máy thì vẫn được.
    - **git-lfs bị tắt trong các lệnh này** (`-c filter.lfs.*=`, `GIT_LFS_SKIP_SMUDGE=1`): nó cài ở mức người dùng nhưng mở chương trình mà cấu hình của repo chỉ ra (`lfs.extension.*`, `lfs.customtransfer.*`; đo với git-lfs 3.7.1 trên Windows). Vì thế file LFS ở bản riêng chỉ là con trỏ, cần thì `git lfs pull`.
    - **Không mạng:** `GIT_ALLOW_PROTOCOL=none`, `GIT_NO_LAZY_FETCH=1`. Repo tải một phần (partial clone) tự tải tiếp ngay lúc tạo và chạy `remote.*.uploadpack` (đã đo). Repo kiểu đó mà thiếu file thì không tạo được.
    - **Trên Windows, không hỏi tới ổ mạng** (`apart-remote`), vì hỏi là gửi thông tin đăng nhập. Đã đo `git` đi theo từng hướng này: `include.path`, `core.excludesFile`, `core.attributesFile`, `core.worktree`, `extensions.refStorage`, file `commondir`, `objects/info/alternates`, `worktrees/*/gitdir`. Giá trị `core.*`, `extensions.*` hay file con trỏ (kể cả file `.git`) có `//`, `\\` hay `??` thì từ chối; có `alternates` thì luôn từ chối.
    - Tham số dạng mảng, không qua shell. Mọi biến `GIT_*` của môi trường bị bỏ. Quá 2 phút hay 64 MB chữ thì dừng cả nhóm tiến trình: xin dừng (SIGTERM) để `git` tự gỡ khóa, 1 giây sau mới giết. `git` đã xong mà bộ lọc của người dùng để lại tiến trình nền giữ ống thì chỉ chờ 1 giây.
    - Tiến trình đứng ở thư mục của daemon và dùng `git -C`; trên Windows chỉ tìm `git` ở mục tuyệt đối của `PATH`. Đo trên Windows: `git.exe`, `sh.exe` đặt sẵn trong repo không chạy, kể cả khi `PATH` có `.`.
    - **Windows chỉ có lớp xét rồi từ chối** (chủ dự án chốt 30/12: bật cả Windows). Ở đó không có sandbox và `git` ghi thẳng vào kho, nên các ý ghi "macOS, Linux" ở trên không áp dụng: repo bị tráo ngay sau bước xét thì lệnh của nó vẫn có thể chạy, chỉ `commondir` là đã đóng. Chấp nhận vì lệnh thường của Claude trên Windows vốn đã chạy với toàn quyền của người dùng, nên bản riêng không cho một lệnh đang chạy thêm quyền nào.
    - `core.worktree` dẫn đi nơi khác, `~/.deskpocket-wt` là symlink, repo ở ổ mạng trên Windows: từ chối. Submodule không được xét tới và trống ở bản riêng.
    - Hỏng giữa chừng thì gỡ thư mục, nhánh, mốc vừa tạo; ref chỉ xóa khi còn trỏ đúng commit xuất phát. Tắt daemon giữa lúc tạo cũng vậy: `stop` dừng `git` đang chạy (trừ `update-ref`, dừng giữa chừng thì sót ref), gỡ, rồi daemon mới thoát (chờ tối đa 4 giây). Cả lần gỡ có một hạn chung 15 giây. Kho dựng riêng được dọn ngay sau mỗi lần, kể cả khi từ chối; daemon chết đột ngột thì lần khởi động sau dọn (`sweep`, chỉ tên `.git-<pid>-…` của tiến trình đã chết, bản riêng không bao giờ mang tên đó). Ngoài lúc đó **không gì tự bị xóa**.
    - **Biết và để vậy:** Claude vẫn đọc được thư mục chính, và lệnh xin ra ngoài sandbox (điểm 5) hay chế độ "Bỏ qua quyền" thì sửa được: bản riêng không phải ranh giới. Các ý trên chỉ có nghĩa với lệnh còn ở trong sandbox. Bộ lọc khác do chính người dùng cài ở mức máy vẫn chạy, và nó có đọc cấu hình của repo hay không là tùy nó; trên Windows, dừng giữa chừng thì bộ lọc đó có thể còn chạy nốt và để lại một thư mục rỗng. Số file chưa commit có thể dư với file git-lfs vừa ghi xong. Trên Windows, thư mục con trong `.git` là symlink trỏ tới ổ mạng thì chưa xét, và reflog vẫn ghi vào repo (tạo được symlink ở đó cần quyền riêng). Daemon chết đột ngột (`kill -9`, và mọi kiểu giết tiến trình trên Windows) đúng lúc đang tạo thì có thể để lại một thư mục, nhánh và mốc không card nào biết.

### Trên Windows

Các điểm trên vẫn áp dụng. Phần này chỉ ghi chỗ khác đi; macOS và Linux không đổi gì. Bảng ca đầy đủ: [plan MVP](plans/2026-12-24-mvp-dong-nghiep.md), "Lát 1", kiểm bằng `daemon/test/windows.test.mjs`.

- **Lệnh chạy bằng PowerShell, không có sandbox** (duyệt 25/12, [plan](plans/2026-12-25-trung-lap.md), lát C), như Claude Code trên Windows. Lệnh chạy với **toàn quyền của người dùng**: mã của dự án (`npm test`) đọc được cả file ngoài thư mục và chỗ cất đăng nhập. Từ 28/12 chỉ lệnh nguy hiểm mới hỏi (điểm 5), nên một repo lạ có mã độc thì không có lớp nào giữ lại. Kiểm bằng Claude Code thật ở `daemon/test/commands-real.test.mjs`:
  - Phép xét chữ bỏ dấu nháy và `` ` `` trước, vì `r""m` vẫn là `rm`.
  - Plan mode như cũ: Claude Code tự cho phép lệnh mà nó xét là chỉ đọc, hook hỏi thêm lệnh có mẩu chữ chỉ ra ngoài thư mục (`psFar`) và **mọi lệnh có `git`**, vì `.git/config` của một repo lạ chạy được chương trình ngay khi `git status`. Các chế độ khác thì `git` chạy không hỏi.
  - Card "Không thư mục" không có công cụ chạy lệnh, `Bash` và `Monitor` bị cấm ở mọi card: không có trong `tools`, cấm bằng `disallowedTools`, và hook từ chối.
  - `sandbox.enabled` là `false` hẳn, không để "có thì dùng": khi có sandbox, Claude Code tự cho phép lệnh. `claude sandbox install` (cần quyền quản trị, tạo một tài khoản Windows) có thể đóng chỗ hở này sau; chưa thử.
- **Kiểm lại mỗi lần nâng SDK:** một giá trị sai trong `settings` làm SDK bỏ **toàn bộ** `settings`. Khi bắt buộc có sandbox thì lượt báo lỗi rồi dừng; trên Windows không bắt buộc nên lượt chạy tiếp (chú thích của `sandbox` trong `sdk.d.ts`, 0.3.355). Tức là một khóa bị đổi tên có thể làm mất lặng lẽ `disableAllHooks`, `claudeMdExcludes` và các khóa khác trong `settings`.
- **Một file, một cách viết.** Đường dẫn được đổi bằng `realpath` bản native, ra đúng chữ hoa thường và tên dài. Trong tin gửi giao diện và trong Thành quả, đường dẫn tương đối luôn dùng `/`.
- **Tên lạ** (`oddName` trong `daemon/paths.js`): tên thiết bị (`NUL`, `con.txt`, `COM1`), luồng phụ (`a.txt:x`, `::$DATA`), tên có dấu chấm hay khoảng trắng ở cuối. Windows mở ra thứ khác với chữ viết, nên đọc, ghi, phục vụ file tĩnh và chọn thư mục đều từ chối, kể cả ở "Bỏ qua quyền". Vài tên hợp lệ hiếm gặp cũng bị từ chối theo.
- **Máy khác** (`remote`): đường dẫn `\\server\share` khác ổ của thư mục làm việc, `\\.\` và `\\?\` thì `Read`, `Glob`, `Grep` bị từ chối ở mọi chế độ, và daemon kết luận chỉ bằng chữ. Chỉ hỏi đĩa thôi cũng đã nối tới máy đó và gửi thông tin đăng nhập Windows. Thư mục làm việc do chính người dùng chọn thì được nằm trên ổ mạng.
- **Lối vòng vào ổ đĩa của chính máy này.** `\\?\C:\…`, `\\.\C:\…` và `\\localhost\C$\…` là cùng một chỗ với `C:\…`. Vì vậy `Edit`, `Write`, `NotebookEdit` tới đường dẫn thiết bị hay ổ mạng khác ổ của thư mục làm việc bị hook **từ chối hẳn**, không hỏi, không đoán tên máy; nếu không thì lệnh cấm ghi vào `att/` bị lọt. Chọn thư mục làm việc qua share quản trị (`C$`, `ADMIN$`) hay đường dẫn thiết bị cũng bị từ chối (`backdoor`).
- **Không biết đường dẫn trỏ đi đâu thì chọn phía chặt.** `realpath` lỗi vì lý do khác "không có" (junction vòng, không có quyền): phép kiểm "trong thư mục" trả lời là ở ngoài, còn lệnh cấm trả lời là cấm.
- **Danh sách ổ đĩa** (`listDrives`) hỏi tối đa hai ổ một lúc, cả lượt 2 giây: ổ mạng chết giữ một luồng của Node rất lâu, mà Node chỉ có bốn luồng cho mọi việc với file. Ổ đang treo không hiện; vẫn dán đường dẫn vào được.
- **Quyền file.** Windows không có `0600`, `0700` hay uid, nên daemon không đặt và không kiểm. Lớp bảo vệ là quyền của thư mục người dùng: `~/.deskpocket` và thư mục tạm đều nằm trong đó. Nếu `TEMP` bị trỏ ra chỗ dùng chung thì lớp này mất. Kiểm "là thư mục thật, không phải symlink hay junction" vẫn còn.
- **Skill của dự án** nối bằng junction, vì symlink cần quyền quản trị. Không nối được thì bỏ skill đó, lượt vẫn chạy.
- **Biến môi trường** không phân biệt hoa thường, nên `envFor` và `cleanEnv` bỏ khóa của máy dù tên viết kiểu nào.
- **`claudeMdExcludes`** trên Windows khớp cả mẫu viết bằng `\` lẫn `/` (đo 24/12).
- **Chưa kiểm:** ổ mạng thật ở máy khác, Ctrl+C trong cửa sổ Windows, và câu báo file nhị phân bản mới (chưa đo lại với Haiku).

**Rủi ro đã biết, đã chấp nhận:**
- Trên Windows, symlink nằm sẵn trong dự án mà trỏ tới `\\server\share` thì phép kiểm `realpath` vẫn chạm tới máy đó. Lệnh PowerShell nhắc tới ổ mạng thì cũng không bị chặn. Tạo symlink cần quyền quản trị hoặc Developer Mode, và junction không trỏ được ra ổ mạng.
- Cấm đọc token (điểm 10) chỉ phủ cấu hình của Claude Code. Token ở chỗ khác (`~/.ssh`, `~/.aws`, `.env`…) thì theo luật "tên riêng tư": hỏi, còn ở "Bỏ qua quyền" thì không hỏi. Công cụ MCP, và lệnh chạy ngoài sandbox, thì chương trình của chúng không bị luật này chặn.
- **Lời dụ trong một trang web, ticket hay file lạ** có thể khiến Claude đọc file bất kỳ trên máy (trừ chỗ cất đăng nhập, và tên riêng tư thì hỏi) rồi gửi đi bằng WebFetch, công cụ MCP hay một lệnh, không thẻ nào hiện ra. Chủ dự án chấp nhận 28/12, đổi lấy việc không bị hỏi liên tục.
- Trên máy có cấu hình quản lý của công ty, nếu công ty bật `allowManagedPermissionRulesOnly` thì luật `Read` của ta bị bỏ; lệnh vẫn bị `denyRead` của sandbox chặn, trừ khi cấu hình đó tắt sandbox. Chưa thử trên máy như vậy, mới giả lập bằng cách bỏ `managedSettings`. `disableSideloadFlags` còn từ chối cả máy chủ MCP mà daemon đưa vào: ở máy đó, card có máy chủ MCP có thể không chạy được (theo tài liệu, chưa thử).
- Trên Linux chưa đo luật cấm đọc này.
- Việc che bí mật chỉ áp cho câu báo lỗi. Máy chủ MCP in token của chính nó trong kết quả thì Claude đọc được và có thể chép lại vào câu trả lời.
- Công cụ MCP của người dùng chỉ được nạp khi Claude tìm bằng `ToolSearch` (có tên này trong `tools`; thiếu nó thì mọi công cụ nằm sẵn trong từng yêu cầu: máy chủ Jira có 67, khoảng 29.000 token mỗi card). Kéo theo: `Task*`, `ExitPlanMode`, `WebFetch`, `WebSearch`, `NotebookEdit` cũng phải tìm rồi mới dùng. `ToolSearch` chỉ tìm ra công cụ có trong `tools`: không ra lệnh trên Windows, không ra công cụ chạm máy ở card Không thư mục. Đo với Haiku thật (25/12): câu "1+1 bằng mấy?" từ 44.671 xuống 6.385 token, Claude tự tìm ra Jira và `ExitPlanMode` ([số đo](plans/2026-12-25-trung-lap.md)). Chưa đo với Opus, Sonnet: có còn tự lập danh sách việc như trước không.
- `managedSettings` bị bỏ qua trên máy có cấu hình quản lý của công ty (MDM, `managed-settings.json`), và cấu hình của công ty thì có hiệu lực. Cấu hình của dự án vẫn không nạp, vì `projectConfigRoot` chặn trước. Chưa thử trên máy như vậy.
- **"Tự nhận sửa file" cũng cho Claude xóa file trong thư mục làm việc mà không hỏi** (`rm`, `mv`, `mkdir`…): đó là chế độ `acceptEdits` của Claude Code. Tên chip và menu ghi rõ điều này.
- **Thư mục có sẵn `.git` độc chạy được chương trình mà không qua thẻ xin quyền** **.** Lệnh git thường (`git status`, `git diff`…) không hỏi, còn git lại tự chạy chương trình ghi trong `.git/config` và `.git/hooks`: `core.fsmonitor`, `filter.*.clean` (qua status và diff), `diff.external`, `textconv`, hook `post-index-change`. Gặp ở thư mục tải về dạng file nén hay chép từ người khác, không gặp với `git clone`. Trên macOS, Linux chương trình đó chạy **trong sandbox**: không ghi ra ngoài thư mục, không đọc được `~/.ssh`, không nối được localhost. Nhưng nó **đọc được các file khác trong thư mục nhà** và chép chúng vào dự án. Không chặn từng khóa vì git còn nhiều khóa cùng loại. Trên Windows không có sandbox: nó chạy với toàn quyền của người dùng (chủ dự án chấp nhận 28/12, thay cho ý định cũ là hỏi mọi lệnh `git`).
- Symlink trỏ ra ngoài ở `CLAUDE.md` của **thư mục con** chưa bị chặn: Claude đọc file trong thư mục con đó thì nội dung ngoài thư mục lọt vào lượt. (Skill trỏ ra ngoài đã bị bỏ, xem điểm 10.)
- Khóa thư mục theo đúng một đường dẫn: nhánh ở `repo` và nhánh ở `repo/src` không chờ nhau.
- **Bản riêng** không có file git bỏ qua (`node_modules`, `.env`), submodule thì trống, file git-lfs chỉ là con trỏ; **không tạo được** ở repo mà cấu hình riêng có `include` (kể cả `../.gitconfig` của nhóm), hay có bộ lọc cài theo repo: git-crypt, git-annex, nbstripout, `git lfs install --local`; trên Windows thêm bản `clone --shared`/`--reference` và repo có giá trị `core.*` chứa `//` hay `\\`; `CLAUDE.md` ở thư mục cha của repo và đường dẫn kiểu `../du-an-ben-canh` không còn đúng ở đó; `.mcp.json` được hỏi lại ở mỗi bản riêng. Mỗi bản là một bản đầy đủ trên đĩa, và hiện chỉ xóa được bằng `git worktree remove` ở terminal.
- Hook `PreToolUse` chạy trước `canUseTool`, nên khóa thư mục bị giữ cả lúc chờ người dùng duyệt quyền. Nhánh khác cùng thư mục hiện "đang chờ thư mục (nhánh khác đang làm)".
- Claude Code tự tạo thư mục trống `.claude/.cc-writes` trong thư mục làm việc. Git không thấy nó (thư mục trống), DeskPocket không tự xóa.
- Bạn lưu một file **đúng lúc** một lệnh Bash của card đang chạy (kể cả lệnh chạy nền) thì file đó bị tính vào Thành quả của card: không có cách phân biệt.
- Thành quả nhận ra file bị lệnh đổi bằng **giờ sửa và cỡ**. Trên Windows, đồng hồ của ổ đĩa nhảy từng nhịp (tới 16 ms): file vừa được ghi rồi bị ghi lại **đúng cỡ cũ trong cùng một nhịp** thì không bị coi là đổi; ổ có giờ sửa thô hơn (FAT32: 2 giây) thì khoảng đó rộng theo, trên mọi máy. Mốc lấy trước khi lệnh chạy, nên ca này chỉ gặp khi có ai ghi file đó ngay trước lệnh. Lệnh **đặt lại giờ sửa cũ** (`cp -p`, `touch -r`, `tar x`) mà file ra đúng cỡ cũ và đúng giờ cũ thì cũng bị sót, không cần trùng nhịp. Chấp nhận: muốn chắc thì mỗi lần quét phải đọc nội dung mọi file trong thư mục.
- Khối "việc được nhờ đã hủy" (mục 5, luật chọn session) là **lời dặn Claude, không phải rào chắn**. Claude vẫn có thể làm việc đã bị dừng; rào còn lại là vùng xin quyền và sandbox, và ở chế độ "Tự nhận sửa file" thì sửa file trong thư mục không hỏi.
- Ở Plan mode, phép kiểm lệnh chạm ra ngoài thư mục còn hở với Bash viết đường dẫn qua `$HOME/…`, qua dấu `\` hay ngoặc nhọn (`cat \/etc/passwd`, `cat .\./x`, `cat {/etc/passwd,x}`), hoặc qua symlink tương đối (`cat link/x`): hook không nhận ra, `canUseTool` vẫn hỏi (đã thử với Claude Code thật).

## 8. Các điểm đã hỏi chủ dự án

Ngày 22/12 chủ dự án chọn theo khuyến nghị cả bốn điểm. Kết quả đã ghi vào mục 2:

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Thêm thư viện vẽ giao diện? | Thêm **lit-html** |
| Q2 | Hai nhánh cùng thư mục chạy song song? | Xếp hàng lượt sửa file theo thư mục |
| Q3 | Nạp cấu hình `~/.claude`? | Chỉ nạp `CLAUDE.md` và skill: của dự án, và từ 27/12 của chính người dùng. Từ 30/12 thêm skill, lệnh của plugin người dùng tự bật (đã lọc). Cấu hình khác thì không |
| Q4, Q5 | "Bỏ qua quyền" và sandbox? | Không cho bật từ giao diện; bật sandbox cho Bash, ra ngoài thì phải xin (27/12) |

## 9. Kết quả rà kiến trúc

**Mức:** Nghiêm trọng · Lớn · Vừa · Nhỏ. **Lát:** 1 = nối Claude thật · 2 = lựa chọn, kế hoạch, fork, sản phẩm · 3 = lưu trữ.

| # | Mức | Vấn đề | Hướng xử lý | Lát | Sau lát 1 |
|---|---|---|---|---|---|
| R1 | Nghiêm trọng | Daemon mở cổng localhost, chạy được lệnh: trang web lạ có thể điều khiển (kể cả qua DNS rebinding) | Mục 7, mục 2–4, 11, 12 | 1, trước mọi thứ | Xong. Review cuối tìm thêm: `GET //` làm sập daemon, app nhúng được vào khung; đã sửa, có test chạy server thật |
| R2 | Nghiêm trọng | `cwd` không giới hạn được lệnh Bash; "Không thư mục" không có sẵn trong SDK; giao diện có chip "Bỏ qua quyền" | Mục 7, mục 5–8; sandbox và chặn "Bỏ qua quyền" (Q4, Q5) | 1 | Xong. Chip "Bỏ qua quyền" vẫn hiện, daemon từ chối khi không có cờ |
| R3 | Lớn | Sự thật nằm trong trình duyệt: tải lại trang mất bàn, session ở daemon chạy tiếp hoặc treo chờ quyết định | Mục 6 (mất kết nối thì deny và dừng hết); lát lưu trữ chuyển sự thật sang daemon | 1, 3 | Phần lát 1 xong (mất kết nối thì deny và dừng hết). Lát 3, phần 1a: daemon đã dựng và ghi bản gốc; 1b: bàn được phát lại cho giao diện, chỉ để xem; 2: nối lại session, dừng và giữ. Xong |
| R4 | Lớn | Hợp đồng `backend` truyền object, `desk`, Promise; không có `backend.close` | Cầu nối mới, giao thức mục 6, thêm `close` vào [UI-SPEC.md](UI-SPEC.md) mục 6 | 1 | Xong |
| R5 | Lớn | Mỗi card chỉ một quyết định mở; quyết định sau tự hủy quyết định trước | Daemon xếp hàng theo card (mục 6) | 1 | Xong |
| R6 | Lớn | Cấu hình `~/.claude` mặc định được nạp hết: quyền, hook cá nhân có thể chạy ngầm, lệnh không qua `canUseTool` | Q3, `projectConfigRoot` (mục 7, điểm 10) | 1 | Xong. Review cuối thấy `.claude/settings.json` **của dự án** vẫn chạy được mã dù có `managedSettings`; nay không nạp nữa. Chưa thử trên máy có cấu hình quản lý |
| R7 | Lớn | Fork không tách file: nhánh song song sửa đè nhau, đóng card không hoàn tác thay đổi | Q2 | 1 (xếp hàng), 2 (worktree) | Phần xếp hàng xong (đã thử hai nhánh thật cùng thư mục: nhánh sau chờ). Worktree: hỏi một việc ở bản riêng xong 29/12; đưa kết quả về, chia việc con, dọn: [plan](plans/2026-12-29-worktree.md) |
| R8 | Vừa | `render` và `refreshModal` dựng lại cả card và khung: mất focus, vùng bôi đen, cú bấm, nạp lại iframe | Mục 3 (lit-html); chữ chạy dần sửa đúng chỗ | 1 | Xong |
| R9 | Vừa | Mỗi `render` xếp riêng một `requestAnimationFrame(settle + drawEdges)`; `subBottom` đệ quy qua `kids()` quét mọi card, tệ hơn O(n²). Chữ chạy dần làm chỗ này nóng | Gộp như `drawAgenda` (một lần mỗi khung hình) | 1 | Xong |
| R10 | Vừa | Giao diện chưa có trạng thái kết nối; `hideSplash()` gọi vô điều kiện | Chỉ báo kết nối, khóa gửi, tự nối lại; ẩn màn tải khi đã `welcome` | 1 | Xong |
| R11 | Vừa | Câu hỏi lựa chọn của SDK có 1–4 câu, `desk.choose` chỉ một câu | Mở rộng `desk.choose` | 2 | Xong: daemon mở từng câu một, `at` cho biết câu thứ mấy |
| R12 | Vừa | Todo của model 5.5 đi qua tool `Task*`, không phải `TodoWrite` | Daemon đổi cả hai về `todos` | 1 | Xong (qua các tool `Task*`) |
| R13 | Vừa | Vòng ngữ cảnh là một vòng chung, ngữ cảnh thật theo từng session | Theo card đang chọn hoặc đang mở | 1 | Xong, khác hướng ghi ở đây: vòng hiện card được cập nhật gần nhất |
| R14 | Vừa | Mỗi `query()` là một tiến trình Claude Code; nhiều nhánh cùng chạy tốn máy | Giới hạn số lượt chạy cùng lúc, hiện hàng đợi | 1 | Xong (tối đa 3 lượt) |
| R15 | Vừa | `backend.files` là mảng tĩnh; regex `@[\w./-]+` bỏ sót đường dẫn có dấu cách hoặc tiếng Việt | Hỏi daemon theo thư mục; sửa regex | 1 | Một phần: danh sách theo thư mục và chữ tiếng Việt được; đường dẫn có dấu cách vẫn bị cắt |
| R16 | Vừa | Một object card trộn dữ liệu, DOM, cờ giao diện, quyết định đang mở | Cầu nối lọc trường (mục 4); khi lưu chỉ lấy phần dữ liệu | 1, 3 | Phần lát 1 xong (cầu nối lọc trường). Lát 3, phần 1a: card và lượt chỉ lưu các trường có tên trong `src/record.js`; phần 2: daemon dựng card sống từ đúng các trường đó. Xong |
| R17 | Nhỏ | Màu của người giao task chèn vào `style` mà không escape (`src/app.js`, phần task và khung chi tiết) | Escape hoặc chỉ nhận tên token | 1 | Xong |
| R18 | Nhỏ | `src/app.js` nạp cứng mock; file dài khoảng 780 dòng | Chọn backend theo cấu hình (`?mock`); tách `desk` và kho card ra file riêng khi làm cầu nối | 1 | Xong: chọn backend bằng `?mock`; kho card ở `src/state.js`, phần vẽ và xếp chỗ ra file riêng (mục 3, Bản đồ module giao diện). `desk` cố ý ở lại `app.js` |
| R19 | Nhỏ | Giao diện tự đổi vài thứ thẳng trên card: kéo, `fresh`, chọn, `locked`, `cfg.mode` | Đi qua một hàm chung khi làm lưu trữ hoặc làm việc chung; riêng `cfg.mode` phải gửi cho daemon ngay lát 1 | 1, 3 | Phần lát 1 xong (`cfg`, gồm chế độ, gửi theo mỗi lượt, áp từ lượt sau). Lát 3: bố cục, dấu chưa xem, nháp do trang gửi qua `view`. Xong |
| R20 | Nhỏ | `persistSession` mặc định bật: session của DeskPocket lẫn vào danh sách `claude --resume` của bạn | Chấp nhận, vì cần session để hỏi tiếp; tên session mới mang tiền tố `DeskPocket · <tên việc>` (tùy chọn `title` của SDK), nối lại hay rẽ nhánh thì không đặt lại | 3 | Xong |

Không thấy vấn đề ở: ranh giới token và theme, hợp đồng vòng đời, chuẩn nhân vật, luật card. Các phần này độc lập với backend và có kiểm tra (`scripts/check.mjs`).

## 10. Lộ trình

1. **Lát 1, nối Claude thật.** Đã gộp vào `main` 22/12 (trạng thái từng mục R ở mục 9). Phần chưa kiểm và còn lại: cuối [plan lát 1](plans/2026-12-22-lat-1-claude-that.md).
   - Spike: kiểm các điểm chưa chắc ở mục 5.
   - Daemon có đủ bảo mật mục 7.
   - Cầu nối, chọn backend, giao thức mục 6.
   - Hỏi từ ô soạn ra card có chữ chạy dần.
   - Log tool, todo, xin quyền có xếp hàng, Dừng.
   - Trạng thái kết nối và đăng nhập, mức dùng theo card.
   - Xếp hàng sửa file theo thư mục.
   - Các mục R của lát 1.
2. **Lát 2, mỗi card là một việc.** Theo [plan lát 2](plans/2026-12-22-lat-2-card-la-mot-viec.md): khung chat nhiều lượt, rẽ nhánh từ một lượt, kế hoạch, câu hỏi lựa chọn, tài liệu, Thành quả, danh sách và tách việc. Đã gộp vào `main` 22/12. Ảnh và file đính kèm: [plan riêng](plans/2026-12-24-gui-anh-va-file.md). Subagent, worktree để plan sau.
3. **Lát 3, lưu trữ (xong):** sự thật chuyển sang daemon, mở lại app thấy bàn cũ, card đã đóng mở lại được.
4. **Nhiều tài khoản** (23/12, [plan](plans/2026-12-23-tai-khoan.md)): mỗi tab một tài khoản, một bàn riêng, model lấy thật. Làm trước lát 3 theo ý chủ dự án.
5. **Bản riêng** (29/12, [plan](plans/2026-12-29-worktree.md)): việc song song trong cùng một repo bằng git worktree. Giai đoạn 1 xong, giai đoạn 2 đã duyệt, 3 và 4 chưa duyệt.
6. **Sau đó, theo PRD:** devlog, nhiều người cùng làm, đóng gói app desktop (đọc mục 11 trước), API key trước khi phát hành.

Mỗi lát có plan riêng trong `docs/plans/`, chủ dự án duyệt trước khi code.

## 11. Phát hành và cập nhật

### Bản zip (đang dùng, chốt 25/12)

`scripts/start.mjs` gọi `scripts/update.mjs` mỗi lần mở, trước khi cài thư viện và chạy daemon:

1. Xem `releases/latest` của repo chuyển hướng về bản nào. Không gửi gì ngoài yêu cầu đó, chờ tối đa 3 giây.
2. Bản đó mới hơn `version` trong `daemon/package.json` (nơi duy nhất ghi số bản) thì hỏi. Người dùng không đồng ý thì không tải gì.
3. Tải `DeskPocket.zip` của bản đó, giải nén vào `.update/new`, kiểm số bản, rồi đổi tên từng mục vào chỗ. Bản cũ nằm lại ở `.update/old`, `node_modules` được giữ.
4. Lỗi ở bước nào thì trả mọi thứ về chỗ cũ và chạy bản đang có. Bản clone (có `.git`) không tự cập nhật.

**Quay về bản cũ:** không quay về bản trước `/compact` (`VERSION` 16 trong `src/wire.js`) khi trên bàn đã có card từng nén, kể cả do Claude tự nén. Bản cũ không đọc được card đó: nó ẩn đi, card con mất hẳn khi bàn được ghi lại, và "Dọn hết" của kho "Đã đóng" xóa luôn. Cần quay về thì chép `~/.deskpocket` ra chỗ khác trước.

Chỉ bản được phát hành mới tới người dùng, push lên `main` thì không. **Chưa có chữ ký số:** file được tin vì tải qua HTTPS từ repo này, nên ai chiếm được tài khoản GitHub thì đưa được mã tới mọi máy. Tài khoản đó phải bật xác thực hai bước.

Phát hành một bản, chỉ khi chủ dự án yêu cầu: tăng `version` trong `daemon/package.json`, chạy hết test, commit và push `main`, rồi:

```bash
git archive --format=zip --prefix=DeskPocket/ -o /tmp/DeskPocket.zip HEAD
gh release create v0.1.0 /tmp/DeskPocket.zip --target main --title "DeskPocket 0.1.0" --notes "Có gì mới"
```

Thẻ phải là `v` cộng đúng số bản, file phải tên `DeskPocket.zip`: sai một trong hai thì máy người dùng không cập nhật.

### Khi làm bản cài desktop: phải cân nhắc

Chưa quyết dùng công nghệ đóng gói nào. Lúc viết plan cho bản desktop thì xét từng điểm:

| Điểm | Vì sao |
|---|---|
| **Bỏ `scripts/update.mjs` và `DeskPocket.cmd`**, dùng bộ cập nhật của công cụ đóng gói | Cách thay file tại chỗ không dùng được cho app đã cài: thư mục cài có thể không cho ghi, và sửa file bên trong làm hỏng chữ ký. Để cả hai cùng chạy thì chúng giẫm lên nhau |
| **Ký số** cho Windows và macOS, bộ cập nhật kiểm chữ ký | Bản zip chưa có lớp này |
| **Dữ liệu giữ ở `~/.deskpocket`** | Người dùng bản zip chuyển sang không mất bàn. Gỡ app không được tự xóa thư mục này |
| **Đường chuyển từ zip sang desktop** | Máy dùng bản zip chỉ hiểu `DeskPocket.zip` ở địa chỉ cũ. Cần một bản zip cuối báo và dẫn tới bộ cài; đừng đổi hay gỡ địa chỉ này trước khi mọi người đã chuyển |
| **Repo chuyển về riêng tư** | Máy người dùng tải không đăng nhập, nên cập nhật sẽ ngừng. Cần một repo public riêng chỉ chứa bản phát hành, và một bản zip trỏ sang đó trước khi đóng repo này |
| **Hai bản cùng chạy** | Zip và desktop dùng chung `~/.deskpocket` và cổng 5180. Phải chặn hoặc nhận ra nhau |
| **Node và Claude Code đi kèm** | Bộ cài phải mang theo Node; bản zip đang nhờ Node người dùng tự cài |
| **Giữ thói quen** | Hỏi trước khi cập nhật, và lỗi thì vẫn mở được bản đang có |

Dịch vụ hosted thì cập nhật trên server, không dùng gì ở mục này.
