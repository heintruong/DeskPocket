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

Cập nhật: 2026-12-22, sau khi rà kiến trúc hai lượt. Lượt một do agent viết tài liệu tự rà. Lượt hai là review độc lập, đối chiếu với code và tài liệu Claude Agent SDK. Kèm một bản so sánh thư viện vẽ giao diện.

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
│   quản lý session: card ↔ session Claude, hàng đợi quyết định      │
│   Claude Agent SDK ──► binary Claude Code (đi kèm SDK) ──► Claude  │
└────────────────────────────────────────────────────────────────────┘
```

Cả hai nửa đã chạy (lát 1). Mở với `?mock` thì backend là `src/mock.js`, chạy ngay trong trình duyệt, không cần daemon.

## 2. Các quyết định

| Chủ đề | Quyết định | Nhãn |
|---|---|---|
| Nơi chạy | **Local trước**, trên máy người dùng. Dịch vụ hosted để sau | [Chốt] |
| Lõi agent | **Claude Agent SDK** bản TypeScript. SDK chạy binary Claude Code đi kèm, nên có sẵn tool, quyền, session, skill | [Chốt] |
| Tiến trình nền | **Node**, viết **JavaScript ESM** có `// @ts-check` và JSDoc, không build. Không dùng Rust: SDK không có bản Rust, và thời gian chờ nằm ở model | [Chốt] |
| `node_modules` | Chỉ có trong `daemon/`. Giao diện không có bước build, không có `node_modules` | [Chốt] |
| Card ↔ session | **Mỗi nhánh một session.** Câu hỏi gốc mở session. Gõ vào card cuối nhánh thì tiếp session đó. Gõ vào card không phải cuối nhánh thì fork tại tin nhắn cuối của card đó (mục 5) | [Chốt] nguyên tắc |
| Lưu bàn làm việc | Lát 1 **chưa lưu**. Tải lại trang là bàn trống | [Chốt] |
| Đăng nhập | Khi phát triển: dùng đăng nhập Claude Code sẵn có. **Trước khi phát hành cho người khác** phải chuyển sang API key hoặc được Anthropic duyệt (tài liệu Agent SDK không cho sản phẩm bên thứ ba cung cấp đăng nhập claude.ai) | [Chốt] |
| Công nghệ giao diện | Giữ **JavaScript thuần**, thêm **lit-html** làm thư viện vẽ, chuyển dần từng phần (mục 3). Thư viện khác vẫn phải hỏi | [Chốt] 22/12 |
| File khi nhiều nhánh chạy song song | Fork không tách file. **Xếp hàng theo thư mục:** mỗi thư mục chỉ một lượt sửa file chạy tại một thời điểm, lượt khác hiện "đang chờ"; hỏi đáp vẫn song song. Git worktree để sau | [Chốt] 22/12 |
| Cấu hình Claude Code của người dùng | **Chỉ nạp của dự án:** `CLAUDE.md` và skill trong thư mục làm việc. Không nạp gì khác trong `.claude/` của dự án (`settings.json`, agents, commands, rules, output styles) hay `.mcp.json`, cũng không nạp quyền, hook, plugin cá nhân trong `~/.claude`: mở một repo lạ không được phép tự chạy mã hay đổi quyền. Cách khóa: mục 7, điểm 10. Mục đích: để mọi thao tác có thể thay đổi, và mọi thao tác ra ngoài thư mục, đều qua vùng xin quyền trên card. Thao tác chỉ đọc trong thư mục được tự cho phép (hành vi của Claude Code) | [Chốt] 22/12 |
| Chạy lệnh | **Không** bật "Bỏ qua quyền" từ giao diện, trừ khi daemon được chạy với cờ cho phép riêng. **Bật sandbox** cho lệnh Bash; xem lại sau spike nếu nó cản việc bình thường | [Chốt] 22/12 |
| Devlog, nhiều tài khoản, nhiều người cùng làm, nhạc radio | Chưa thiết kế | [Chưa quyết] |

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

## 4. Ranh giới: không được phá

Bảng ở [AGENTS.md](../AGENTS.md) mục 3 giữ nguyên. Thêm cho phần tích hợp:

1. **Chỉ `desk` API đổi bàn làm việc.** Cầu nối (SSE + POST) chỉ là một `backend` khác: nhận tin từ daemon rồi gọi `desk`.
2. **Daemon không biết gì về giao diện.** Không DOM, vị trí, hiệu ứng, màu, nhân vật, camera. Nhân vật làm gì, lúc nào ăn mừng, lúc nào trượt camera: **cầu nối tự suy ra** từ trạng thái và loại sự kiện. Mock hiện gọi thẳng `desk.mood`, `celebrate`, `focus` thì cứ giữ, vì mock chạy trong trình duyệt.
3. **Giao diện không biết gì về SDK.** Không import SDK, không đọc message thô của Claude. Chuyển từ message của SDK sang sự kiện card là việc của daemon.
4. **Giữa trình duyệt và daemon chỉ có JSON, chỉ gọi card bằng id.** Không truyền object, hàm hay Promise.
5. **Cầu nối lọc trường.** `desk.update` đang gộp nguyên patch vào card (`Object.assign`), và `addCard` cho dữ liệu ghi đè `id`, `el`. Cầu nối chỉ cho qua các trường dữ liệu đã khai báo trong [UI-SPEC.md](UI-SPEC.md) mục 2.
6. **Một chỗ giữ sự thật.** Lát 1: sự thật về bàn nằm trong trình duyệt, sự thật về session nằm ở daemon. Mất kết nối thì daemon dừng mọi việc (mục 6), nên hai bên không lệch nhau. Khi làm lưu trữ, sự thật chuyển hẳn sang daemon.

## 5. Ánh xạ thao tác giao diện ↔ Agent SDK

Theo tài liệu SDK (code.claude.com/docs/en/agent-sdk: typescript, sessions, permissions, user-input, streaming). **Đã chạy thử** ở lát 1: xem "Kết quả spike" cuối [docs/plans/2026-12-22-lat-1-claude-that.md](plans/2026-12-22-lat-1-claude-that.md).

| Thao tác | Agent SDK |
|---|---|
| Hỏi câu mới | `query()` với `cwd`, `model`, `effort`, `permissionMode`, `canUseTool`, `includePartialMessages: true`. Lấy `session_id` từ message khởi tạo. Dùng **chế độ đầu vào streaming** (prompt là `AsyncIterable` mở tới khi có kết quả), vì Dừng bằng `interrupt()`, đổi chế độ sau khi duyệt kế hoạch và gửi ảnh đều cần chế độ này |
| Gõ tiếp vào một card | Theo **luật chọn session** bên dưới: `resume`, hoặc `resume` + `forkSession: true` + `resumeSessionAt: <uuid tin cuối của câu trả lời>`. **Không được** dùng `resumeSessionAt` mà thiếu `forkSession`: nó cắt cụt session gốc. Mỗi card lưu uuid tin cuối của mình |
| Sửa câu hỏi gốc | Không sửa được tin nhắn đã gửi. Mở session mới, hoặc fork tại lượt 0 |
| Dừng | Luôn thắng. CLI chưa nhận prompt (chưa có `init`): `abortController`, vì `interrupt()` lúc đó bị bỏ qua. Nhận rồi: `interrupt()`, để phần đã trả lời được ghi vào session; quá 3 giây không có `result` thì `abortController`. Daemon báo `done` + "✕ Đã dừng" ngay khi nhận `stop`, sau đó lượt này không gửi gì cho card nữa |
| Thử lại | Cùng luật chọn session, tính từ card cha: fork tại uuid trước lượt lỗi rồi gửi lại câu hỏi. Card đã có card con thì từ chối |
| Xin quyền | `canUseTool` trả `{behavior:'allow', updatedInput}` hoặc `{behavior:'deny', message}`. Tool chờ tới khi callback trả về |
| Câu hỏi lựa chọn (lát 2, chưa chạy thử) | `canUseTool` với tool `AskUserQuestion`; trả lời qua `updatedInput: {questions, answers}`. Một lần hỏi có **1–4 câu, mỗi câu 2–4 lựa chọn**, trong khi `desk.choose` hiện chỉ có một câu |
| Kế hoạch (lát 2, chưa chạy thử) | `canUseTool` với `ExitPlanMode`. Duyệt thì gọi `setPermissionMode`; "Sửa" là deny kèm lời góp ý. Đặt `settings: {useAutoModeDuringPlan: false}`, vì mặc định lệnh shell trong lúc lập kế hoạch đi qua bộ phân loại tự động, không hỏi người dùng |
| Todo | Mặc định không có `TodoWrite` lẫn `Task*`. Daemon liệt kê các tool `Task*` trong `tools` và dựng todo từ lời gọi `TaskCreate`, `TaskUpdate`; không có message `SDKTask*` cho todo |
| Log tool | Khối `tool_use` trong message `assistant`; tool của subagent có `parent_tool_use_id` |
| Chữ chạy dần | `stream_event` (chỉ session chính) |
| Vòng ngữ cảnh | `getContextUsage()`, đo **theo từng session**. Trên thanh trên cùng vẫn là một vòng, hiện số của card được cập nhật gần nhất |
| Chi phí, giới hạn | `result.total_cost_usd`, `modelUsage`; `rate_limit_event`. Với đăng nhập gói thuê bao, chi phí chỉ mang tính tham khảo: hiện mức dùng và giới hạn thay cho tiền. Lát 1 chỉ dùng `rate_limit_event`, không hiện chi phí |
| Đăng nhập | `accountInfo()` khi khởi động; lỗi `authentication_failed` |

**Luật chọn session** (một hàm cho cả gõ tiếp và Thử lại: `route` trong `daemon/sessions.js`):

1. **Mối nối** là card gần nhất, đi ngược từ card đang gõ (Thử lại: từ card cha), mà Claude đã **thật sự trả lời**: có tin `assistant` mang chữ hoặc `tool_use`. Mới nghĩ, hay chỉ có tin báo lỗi, thì chưa tính.
2. Chưa ai đi tiếp từ mối nối → `resume`. Đã có, kể cả card đó nay đã đóng, bị dừng hay lỗi → fork ngay sau câu trả lời của mối nối.
3. Không có mối nối tới tận card gốc → session mới.
4. Câu hỏi của các card chưa được trả lời nằm giữa mối nối và chỗ đang gõ được kèm theo thứ tự trong **một khối bối cảnh** trước câu mới (`withContext`): nói rõ người dùng đã nói các câu đó, lượt bị dừng hoặc lỗi trước khi Claude trả lời, việc được nhờ **đã hủy** và chỉ làm nếu câu mới yêu cầu. Lời văn này đã đo với Haiku thật; đổi thì đo lại. Câu gốc cũng vậy nếu lượt đầu của nó chưa được trả lời; lượt đầu vừa bị dừng thì chờ nó thoát rồi mới tính, còn đang chạy thật thì không chờ và không kèm. Khối dựng lại từ câu riêng của từng card nên không lồng nhau. Thử lại gửi câu của chính nó như thường, vì người dùng muốn chạy lại đúng câu đó. Tiêu đề card chỉ lấy câu mới.

**Card gốc ở lát 1:** card gốc không có câu trả lời của riêng nó để fork, nên gõ vào card gốc khi câu gốc đã được trả lời là mở session mới, Claude không nhớ câu gốc. Fork từ câu gốc để lát 2.

**Kết quả thử** (SDK 0.3.355, macOS; chi tiết trong plan):

- Fork, resume đúng như tài liệu; session gốc không bị cắt. Không còn tiến trình con nào sót lại sau các thí nghiệm.
- `canUseTool` không bị gọi song song khi Claude gọi nhiều tool một lúc. Daemon vẫn xếp hàng theo card.
- Thao tác chỉ đọc trong thư mục được tự cho phép, không gọi `canUseTool`.
- `interrupt()` trả `result` lỗi, rồi SDK ném thêm lỗi; mọi `result` lỗi đều vậy.
- `settingSources: ['project']` một mình thì `.claude/settings.json` của dự án chạy được mã. `managedSettings` chỉ khóa luật quyền, hook, plugin; phần còn lại (`apiKeyHelper`, `env`, `sandbox`…) phải chặn bằng `projectConfigRoot` (mục 7, điểm 10).
- Sandbox chặn ghi ra ngoài thư mục; lệnh trong sandbox vẫn hỏi quyền.
- Hook `PreToolUse` chạy trước `canUseTool`.
- `accountInfo()` hỏi được mà không tốn lượt. Chưa gặp `rate_limit_event` `rejected` thật.
- Chưa thử: nội dung kế hoạch của `ExitPlanMode` nằm ở trường nào (lát 2).

## 6. Giao thức trình duyệt ↔ daemon [Đề xuất]

Mọi tin là JSON có `t` (loại tin). Card được gọi bằng `id` do **daemon** đặt. Mọi tin từ trình duyệt có `req` (số thứ tự); daemon trả `ok {req}` hoặc `err {req, message}`. Giao diện khóa card cha và ghi vào lịch sử **ngay khi gửi**, không chờ `ok`; prompt bị từ chối thì card đang gõ báo lỗi, Thử lại gửi lại đúng prompt đó.

**Đường truyền:** SSE + POST. Trình duyệt mở `GET /events` (daemon → trình duyệt, tin đầu là `welcome`) và gửi tin bằng `POST /msg` (trình duyệt → daemon); `ok`/`err` nằm trong thân phản hồi của POST. Tab khác chiếm thì tab cũ nhận `bye {reason}` rồi đóng.

**Daemon không tin tin nhận được:** `cfg` phải đúng kiểu và nằm trong danh sách (`mode`, `model`, `effort`, `folder`), câu hỏi phải là chuỗi. Không có trang nào đang mở `/events` thì `/msg` trả 409: không chạy gì khi không ai xem để duyệt hay dừng. Việc còn đang chờ (kiểm thư mục, chờ tiến trình cũ thoát) lúc mất kết nối thì bỏ.

**Tắt daemon** (Ctrl+C, SIGTERM, SIGHUP): trả deny, dừng mọi lượt, đóng kết nối, đợi Claude Code thoát (tối đa 4 giây; đo thật khoảng 2,5 giây, lệnh Bash đang chạy cũng dừng). Tín hiệu thứ hai thì thoát ngay. `kill -9` thì daemon không kịp làm gì: Claude Code và lệnh đang chạy vẫn sống.

**Xác thực và phiên bản:** token là giá trị ngẫu nhiên daemon tạo mỗi lần khởi động, gửi kèm `index.html` dưới dạng cookie `dp` (`HttpOnly; SameSite=Strict`). `EventSource` và `fetch` tự gửi cookie nên token không bao giờ nằm trong URL. Thiếu hoặc sai cookie ở `/events` hay `/msg` thì trả 401. Daemon gửi `welcome {version, …}` đầu tiên trên `/events`; nếu `version !== VERSION` thì giao diện báo lỗi và đóng kết nối. Bảng tin đầy đủ và kiểm tra trường bắt buộc: `src/wire.js` (`FROM_UI`, `FROM_DAEMON`, `check`), dùng chung cho trình duyệt và daemon; bảng dưới chỉ để đọc nhanh.

**Trình duyệt → daemon**

| `t` | Khi nào |
|---|---|
| `ask {text, cfg}` | Hỏi câu mới từ ô soạn |
| `prompt {card, text, cfg}` | Gõ vào card, hoặc bấm một bước tiếp theo |
| `stop {card}` · `retry {card, cfg}` | Dừng · Thử lại |
| `answer {ask, value}` | Trả lời một quyết định |
| `close {card}` | Người dùng đóng card (qua `backend.close(card, desk)`) |
| `files {folder}` | Danh sách file cho menu `@` theo thư mục (lọc theo `q` làm ở giao diện) |

**Daemon → trình duyệt**

| `t` | Ý nghĩa |
|---|---|
| `root {id, data}` · `child {id, parent, data}` | Card mới |
| `update {card, patch}` · `log {card, line}` | Thay đổi card. `patch` chỉ gồm trường trong `CARD_FIELDS`. (`attach` cho sản phẩm: để lát 2) |
| `stream {card, text}` | Chữ đang chạy ra. Kết thúc khi có `update` mang nội dung cuối: nội dung đó **thay** phần chữ đã chạy |
| `ask {ask, card, kind, data}` | Mở quyết định. Xin quyền: `kind: 'perm'`, `data: {tool, command, change?}`, `change` là nội dung sẽ ghi (hình dạng ở [UI-SPEC.md](UI-SPEC.md) mục 5). Daemon **xếp hàng quyết định theo card**: card đang có một quyết định mở thì cái sau chờ. Hiện `openDecision` tự hủy quyết định cũ, nên quyết định thứ hai lặng lẽ từ chối cái thứ nhất |
| `usage {card, context}` | Ngữ cảnh và mức dùng của session của card |
| `status {auth, limits, queue}` | Trạng thái chung: chưa đăng nhập (hỏi lại mỗi lần trang nối vào), chạm giới hạn. `queue` để dành cho số lượt đang chờ, lát 1 luôn `null` (card đang chờ hiện bằng chữ bận) |
| `welcome {version, models, account, limits, folders}` | Tin đầu tiên trên `/events` |
| `files {folder, list}` | Trả lời `files` của trình duyệt |
| `ok {req}` · `err {req, message}` · `bye {reason}` | Kết quả của một tin POST · tab khác đã chiếm kết nối |

**Mất kết nối và nhiều tab (lát 1):** chỉ một tab hoạt động; tab thứ hai được báo "đang mở ở tab khác". Mất kết nối thì daemon **trả deny cho mọi `canUseTool` đang chờ**, dừng mọi lượt đang chạy. Cầu nối tự chuyển các card đang chạy hoặc đang chờ sang lỗi. Không có cơ chế này, một lượt có thể treo mãi chờ câu trả lời không bao giờ tới.

## 7. Bảo mật tiến trình nền [bắt buộc trước khi chạy agent thật]

Daemon cho Claude đọc, sửa file và chạy lệnh. Nó mở cổng trên localhost, nên mọi trang web đang mở đều có thể thử nối vào. Một trang web khác vẫn gửi được yêu cầu tới cổng này (CORS không ngăn việc gửi, chỉ ngăn việc đọc), nên không được tin vào luật CORS.

1. **Chỉ nghe ở `127.0.0.1`.**
2. **Kiểm tra header `Host`** của mọi yêu cầu (trang, `GET /events`, `POST /msg`): chỉ nhận đúng `127.0.0.1:<cổng>` và `localhost:<cổng>`. Thiếu bước này, kẻ tấn công dùng **DNS rebinding** trỏ tên miền của họ về máy bạn và đọc được trang chứa token.
3. **Kiểm tra `Origin`** của `POST /msg`, so khớp chính xác với origin của app; POST thiếu `Origin` thì từ chối; `GET /events` có `Origin` sai hoặc `Sec-Fetch-Site` khác `same-origin` cũng bị từ chối (trang ở cổng khác trên localhost vẫn gửi được cookie).
4. **Token ngẫu nhiên mỗi lần chạy**, chỉ đưa cho trang app do chính daemon phục vụ, dưới dạng cookie `dp` (xem mục 6), không đặt trong URL.
5. **Thư mục làm việc (`cwd`) không phải ranh giới.** Lệnh Bash vẫn chạy được ra ngoài. Muốn giới hạn thật thì bật sandbox của SDK (`sandbox: {enabled: true, allowUnsandboxedCommands: false}`). Nếu không bật thì giao diện không được hứa là "chỉ trong thư mục".
6. **"Không thư mục"** (Claude chỉ trò chuyện): SDK không có sẵn chế độ này. Daemon phải đặt `tools: []` (hoặc chỉ công cụ đọc) và một `cwd` tạm trống (một thư mục dùng chung cho cả lần chạy, xóa khi thoát).
7. **Kiểm tra đường dẫn thư mục** bằng realpath: giá trị đến từ trình duyệt (lưu trong localStorage).
8. **"Bỏ qua quyền":** daemon từ chối yêu cầu từ trình duyệt trừ khi chính daemon được bật cờ cho phép (mục 8). Không bao giờ bật `allowDangerouslySkipPermissions` chỉ vì trình duyệt xin.
9. **Không bật `Access-Control-Allow-Origin: *`.**
10. **Cấu hình khóa cho mọi `query()`** (`locked` trong `daemon/sessions.js`, kể cả lần hỏi tài khoản). Dự án là thứ không tin được: chỉ cần mở một repo lạ rồi gõ "hi", `.claude/settings.json` của nó đã có thể chạy mã ngoài sandbox, đổi địa chỉ API và lấy khóa, tự cho phép lệnh, hay mở rộng thư mục được ghi. Vì vậy:
    - `projectConfigRoot` trỏ vào một thư mục tạm của daemon, trong đó **chỉ có** `.claude/skills`, mỗi skill của dự án một symlink. Skill nào có thư mục hoặc `SKILL.md` nằm ngoài thư mục làm việc (qua symlink) thì bỏ riêng skill đó. Claude Code đọc cấu hình dự án ở đó, không đọc trong thư mục làm việc. Daemon dựng lại nó trước mỗi lượt nếu khác đi. Thư mục làm việc chứa chỗ tạm này (ví dụ `/`) thì bị từ chối.
    - `CLAUDE.md` vẫn đọc từ thư mục làm việc (kể cả `@AGENTS.md`), trừ khi nó là symlink trỏ ra ngoài. `.claude/rules` bị loại.
    - `managedSettings` giữ làm lớp thứ hai. `disableSkillShellExecution`: skill không tự chạy lệnh lúc nạp.
11. **Không yêu cầu nào được làm chết daemon.** Đường dẫn hỏng (`//`), method lạ, tin quá lớn, bên kia bỏ đi giữa chừng đều chỉ nhận mã lỗi.
12. **Chống nhúng khung và CSP.** Trang app có `X-Frame-Options: DENY`, `frame-ancestors 'none'`, và daemon từ chối khi `Sec-Fetch-Dest` nói trang đang được nạp làm khung. CSP: script chỉ từ chính daemon (không script viết thẳng trong trang), chỉ nối về daemon; style viết thẳng vẫn phải cho phép. HTML của agent chạy trong `src/frame.html`, có CSP `sandbox` riêng, không mạng, khác origin với app.

**Rủi ro đã biết, đã chấp nhận cho lát 1:**
- `managedSettings` bị bỏ qua trên máy có cấu hình quản lý của công ty (MDM, `managed-settings.json`), và cấu hình của công ty thì có hiệu lực. Cấu hình của dự án vẫn không nạp, vì `projectConfigRoot` chặn trước. Chưa thử trên máy như vậy.
- **"Tự nhận sửa file" cũng cho Claude xóa file trong thư mục làm việc mà không hỏi** (`rm`, `mv`, `mkdir`…): đó là chế độ `acceptEdits` của Claude Code. Tên chip và menu ghi rõ điều này.
- **Thư mục có sẵn `.git` độc chạy được chương trình mà không qua thẻ xin quyền.** Lệnh git chỉ đọc (`git status`, `git diff`…) được tự cho phép, còn git lại tự chạy chương trình ghi trong `.git/config` và `.git/hooks`: `core.fsmonitor`, `filter.*.clean` (qua status và diff), `diff.external`, `textconv`, hook `post-index-change`. Gặp ở thư mục tải về dạng file nén hay chép từ người khác, không gặp với `git clone`. Chương trình đó chạy **trong sandbox**: không ghi ra ngoài thư mục, không đọc được `~/.ssh`, không nối được localhost. Nhưng nó **đọc được các file khác trong thư mục nhà** và chép chúng vào dự án. Không chặn từng khóa vì git còn nhiều khóa cùng loại. **Trước khi có người dùng khác ngoài chủ dự án:** mọi lệnh Bash có `git` phải qua thẻ xin quyền.
- Symlink trỏ ra ngoài ở `CLAUDE.md` của **thư mục con** chưa bị chặn: Claude đọc file trong thư mục con đó thì nội dung ngoài thư mục lọt vào lượt. (Skill trỏ ra ngoài đã bị bỏ, xem điểm 10.)
- Khóa thư mục theo đúng một đường dẫn: nhánh ở `repo` và nhánh ở `repo/src` không chờ nhau.
- Hook `PreToolUse` chạy trước `canUseTool`, nên khóa thư mục bị giữ cả lúc chờ người dùng duyệt quyền. Nhánh khác cùng thư mục hiện "đang chờ thư mục (nhánh khác đang làm)".
- Claude Code tự tạo thư mục trống `.claude/.cc-writes` trong thư mục làm việc.
- Khối "việc được nhờ đã hủy" (mục 5, luật chọn session) là **lời dặn Claude, không phải rào chắn**. Claude vẫn có thể làm việc đã bị dừng; rào còn lại là vùng xin quyền và sandbox, và ở chế độ "Tự nhận sửa file" thì sửa file trong thư mục không hỏi.
- Kiểm ra ngoài thư mục còn hở với Bash viết đường dẫn qua `$HOME/…` hoặc qua symlink tương đối (`cat link/x`): hook không nhận ra, `canUseTool` vẫn hỏi (đã thử với Claude Code thật).

## 8. Các điểm đã hỏi chủ dự án

Ngày 22/12 chủ dự án chọn theo khuyến nghị cả bốn điểm. Kết quả đã ghi vào mục 2:

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Thêm thư viện vẽ giao diện? | Thêm **lit-html** |
| Q2 | Hai nhánh cùng thư mục chạy song song? | Xếp hàng lượt sửa file theo thư mục |
| Q3 | Nạp cấu hình `~/.claude`? | Chỉ nạp `CLAUDE.md` và skill của dự án |
| Q4, Q5 | "Bỏ qua quyền" và sandbox? | Không cho bật từ giao diện; bật sandbox cho Bash |

## 9. Kết quả rà kiến trúc

**Mức:** Nghiêm trọng · Lớn · Vừa · Nhỏ. **Lát:** 1 = nối Claude thật · 2 = lựa chọn, kế hoạch, fork, sản phẩm · 3 = lưu trữ.

| # | Mức | Vấn đề | Hướng xử lý | Lát | Sau lát 1 |
|---|---|---|---|---|---|
| R1 | Nghiêm trọng | Daemon mở cổng localhost, chạy được lệnh: trang web lạ có thể điều khiển (kể cả qua DNS rebinding) | Mục 7, mục 2–4, 11, 12 | 1, trước mọi thứ | Xong. Review cuối tìm thêm: `GET //` làm sập daemon, app nhúng được vào khung; đã sửa, có test chạy server thật |
| R2 | Nghiêm trọng | `cwd` không giới hạn được lệnh Bash; "Không thư mục" không có sẵn trong SDK; giao diện có chip "Bỏ qua quyền" | Mục 7, mục 5–8; sandbox và chặn "Bỏ qua quyền" (Q4, Q5) | 1 | Xong. Chip "Bỏ qua quyền" vẫn hiện, daemon từ chối khi không có cờ |
| R3 | Lớn | Sự thật nằm trong trình duyệt: tải lại trang mất bàn, session ở daemon chạy tiếp hoặc treo chờ quyết định | Mục 6 (mất kết nối thì deny và dừng hết); lát lưu trữ chuyển sự thật sang daemon | 1, 3 | Phần lát 1 xong (mất kết nối thì deny và dừng hết). Lát 3 còn: sự thật chuyển sang daemon |
| R4 | Lớn | Hợp đồng `backend` truyền object, `desk`, Promise; không có `backend.close` | Cầu nối mới, giao thức mục 6, thêm `close` vào [UI-SPEC.md](UI-SPEC.md) mục 6 | 1 | Xong |
| R5 | Lớn | Mỗi card chỉ một quyết định mở; quyết định sau tự hủy quyết định trước | Daemon xếp hàng theo card (mục 6) | 1 | Xong |
| R6 | Lớn | Cấu hình `~/.claude` mặc định được nạp hết: quyền, hook cá nhân có thể chạy ngầm, lệnh không qua `canUseTool` | Q3, `projectConfigRoot` (mục 7, điểm 10) | 1 | Xong. Review cuối thấy `.claude/settings.json` **của dự án** vẫn chạy được mã dù có `managedSettings`; nay không nạp nữa. Chưa thử trên máy có cấu hình quản lý |
| R7 | Lớn | Fork không tách file: nhánh song song sửa đè nhau, đóng card không hoàn tác thay đổi | Q2 | 1 (xếp hàng), 2 (worktree) | Phần xếp hàng xong (đã thử hai nhánh thật cùng thư mục: nhánh sau chờ). Worktree: lát 2 |
| R8 | Vừa | `render` và `refreshModal` dựng lại cả card và khung: mất focus, vùng bôi đen, cú bấm, nạp lại iframe | Mục 3 (lit-html); chữ chạy dần sửa đúng chỗ | 1 | Xong |
| R9 | Vừa | Mỗi `render` xếp riêng một `requestAnimationFrame(settle + drawEdges)`; `subBottom` đệ quy qua `kids()` quét mọi card, tệ hơn O(n²). Chữ chạy dần làm chỗ này nóng | Gộp như `drawAgenda` (một lần mỗi khung hình) | 1 | Xong |
| R10 | Vừa | Giao diện chưa có trạng thái kết nối; `hideSplash()` gọi vô điều kiện | Chỉ báo kết nối, khóa gửi, tự nối lại; ẩn màn tải khi đã `welcome` | 1 | Xong |
| R11 | Vừa | Câu hỏi lựa chọn của SDK có 1–4 câu, `desk.choose` chỉ một câu | Mở rộng `desk.choose` | 2 | Lát 2 |
| R12 | Vừa | Todo của model 5.5 đi qua tool `Task*`, không phải `TodoWrite` | Daemon đổi cả hai về `todos` | 1 | Xong (qua các tool `Task*`) |
| R13 | Vừa | Vòng ngữ cảnh là một vòng chung, ngữ cảnh thật theo từng session | Theo card đang chọn hoặc đang mở | 1 | Xong, khác hướng ghi ở đây: vòng hiện card được cập nhật gần nhất |
| R14 | Vừa | Mỗi `query()` là một tiến trình Claude Code; nhiều nhánh cùng chạy tốn máy | Giới hạn số lượt chạy cùng lúc, hiện hàng đợi | 1 | Xong (tối đa 3 lượt) |
| R15 | Vừa | `backend.files` là mảng tĩnh; regex `@[\w./-]+` bỏ sót đường dẫn có dấu cách hoặc tiếng Việt | Hỏi daemon theo thư mục; sửa regex | 1 | Một phần: danh sách theo thư mục và chữ tiếng Việt được; đường dẫn có dấu cách vẫn bị cắt |
| R16 | Vừa | Một object card trộn dữ liệu, DOM, cờ giao diện, quyết định đang mở | Cầu nối lọc trường (mục 4); khi lưu chỉ lấy phần dữ liệu | 1, 3 | Phần lát 1 xong (cầu nối lọc trường). Lát 3 còn: chỉ lưu phần dữ liệu |
| R17 | Nhỏ | Màu của người giao task chèn vào `style` mà không escape (`src/app.js`, phần task và khung chi tiết) | Escape hoặc chỉ nhận tên token | 1 | Xong |
| R18 | Nhỏ | `src/app.js` nạp cứng mock; file dài khoảng 780 dòng | Chọn backend theo cấu hình (`?mock`); tách `desk` và kho card ra file riêng khi làm cầu nối | 1 | Một phần: chọn backend bằng `?mock` xong; chưa tách `desk` và kho card ra file riêng |
| R19 | Nhỏ | Giao diện tự đổi vài thứ thẳng trên card: kéo, `fresh`, chọn, `locked`, `cfg.mode` | Đi qua một hàm chung khi làm lưu trữ hoặc làm việc chung; riêng `cfg.mode` phải gửi cho daemon ngay lát 1 | 1, 3 | Phần lát 1 xong (`cfg`, gồm chế độ, gửi theo mỗi lượt, áp từ lượt sau). Phần còn lại: lát 3 |
| R20 | Nhỏ | `persistSession` mặc định bật: session của DeskPocket lẫn vào danh sách `claude --resume` của bạn | Quyết khi làm lưu trữ | 3 | Lát 3 |

Không thấy vấn đề ở: ranh giới token và theme, hợp đồng vòng đời, chuẩn nhân vật, luật card. Các phần này độc lập với backend và có kiểm tra (`scripts/check.mjs`).

## 10. Lộ trình

1. **Lát 1, nối Claude thật.** Đã làm xong (trạng thái từng mục R ở mục 9), chờ chủ dự án đồng ý gộp vào `main`. Phần chưa kiểm và còn lại: cuối [plan lát 1](plans/2026-12-22-lat-1-claude-that.md).
   - Spike: kiểm các điểm chưa chắc ở mục 5.
   - Daemon có đủ bảo mật mục 7.
   - Cầu nối, chọn backend, giao thức mục 6.
   - Hỏi từ ô soạn ra card có chữ chạy dần.
   - Log tool, todo, xin quyền có xếp hàng, Dừng.
   - Trạng thái kết nối và đăng nhập, mức dùng theo card.
   - Xếp hàng sửa file theo thư mục.
   - Các mục R của lát 1.
2. **Lát 2:** câu hỏi lựa chọn nhiều câu, kế hoạch, fork từ câu gốc, sản phẩm của agent, ảnh đính kèm, subagent, worktree nếu cần.
3. **Lát 3, lưu trữ:** sự thật chuyển sang daemon, mở lại app thấy bàn cũ.
4. **Sau đó, theo PRD:** devlog, nhiều tài khoản, nhiều người cùng làm, đóng gói app desktop, API key trước khi phát hành.

Mỗi lát có plan riêng trong `docs/plans/`, chủ dự án duyệt trước khi code.
