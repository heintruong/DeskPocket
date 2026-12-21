# Plan triển khai: hỏi đáp thường và điều khiển kiểu Claude Code

> **Cho agent thực thi:** dùng superpowers:subagent-driven-development (khuyên dùng) hoặc superpowers:executing-plans, làm lần lượt từng task. Đánh dấu tiến độ bằng `- [ ]`.

**Mục tiêu:** câu hỏi thường ra card trả lời. Mọi quyết định của người dùng (xin quyền, câu hỏi lựa chọn, duyệt kế hoạch, bước tiếp theo) nằm ngay trên card. Có thanh điều khiển model / chế độ / effort, có `/`, `@`, Dừng, Thử lại. Devlog chỉ còn là một kịch bản. Thêm: chọn nhiều card để dời, và xóa nhánh kiểu dây cháy.

**Kiến trúc:**
- `app.js` thêm loại card `reply`, một **vùng quyết định** chung cho mọi card, và trường `next`. Bỏ card `perm`/`action`, vì cả hai thành vùng trên card.
- Phần điều khiển (chip cấu hình, menu `/` `@`) tách sang `src/controls.js`. Markdown tách sang `src/md.js`.
- `mock.js` chọn kịch bản theo chữ trong câu hỏi và chỉ chạm bàn qua `desk`.

**Công nghệ:** ES module thuần, không build, không thư viện. Kiểm tra bằng `node scripts/check.mjs`, một bài test node cho markdown, và trình duyệt.

**Trạng thái:** đã làm trên nhánh `feat/hoi-dap-thuong` (2026-12-21), đã review và sửa theo review; chưa commit.

**Thiết kế:** [docs/plans/2026-12-21-hoi-dap-thuong-design.md](2026-12-21-hoi-dap-thuong-design.md) (đã duyệt). Đọc cả hai file.

## Ràng buộc chung

- Làm trên nhánh `feat/hoi-dap-thuong` tách từ `main`. **Không commit hay push**, chủ dự án yêu cầu mới làm.
- Không thêm thư viện, không bước build, không `node_modules`.
- CSS chỉ dùng biến token. Không viết màu cứng, không viết CSS riêng cho `[data-mode=dark]`. Không cần token mới: `rose`/`rose-t` đã có trong `REQUIRED_TOKENS`.
- Trạng thái mới chỉ qua `defineState` trong `src/life.js`. Hiệu ứng vòng đời chỉ qua `life`.
- `src/mock.js` chỉ gọi `desk.*`. Giao diện không biết gì về devlog.
- Đổi hành vi hay API thì sửa `docs/UI-SPEC.md` **trong cùng task**.
- Chữ trên giao diện bằng tiếng Việt.
- Một task xong khi:
  - `node scripts/check.mjs` báo hợp lệ;
  - `node scripts/md-test.mjs` qua (từ Task 1 trở đi);
  - đã mở `python3 scripts/serve.py` (http://localhost:5180) và chạy thử đúng luồng của task, console không lỗi;
  - với thay đổi hình ảnh: đã xem cả sáng và tối.
- Lưu cấu hình Claude trong `settings.claude`, **không** dùng `settings.mode`: tên đó đã là sáng/tối.

## Review Focus

1. **Đóng card khi vùng quyết định đang mở:** Promise phải trả giá trị "hủy" (`false` / `null` / `{ok:false}`), mock không treo, không lỗi console. Có bước kiểm tra trong Task 2 và Task 3.
2. **Gõ prompt hoặc bấm Dừng khi card đang chờ quyết định:** khi `wait`, ô gõ bị thay bằng chữ chờ, nên không gõ được. Dừng phải hủy vùng quyết định như khi đóng. Kiểm tra ở Task 6.
3. **Markdown có HTML hoặc ký tự lạ từ backend:** phải hiện nguyên văn, không chạy script. Có test trong Task 1.
4. **Card mở rộng (⤢) của card đang chờ hoặc đang chạy:** xem được, không vỡ, không có nút Commit/PR/Deploy cố định. Kiểm tra ở Task 4 và Task 5.
5. **Bấm bước tiếp theo hai lần liên tiếp:** chỉ gửi một prompt; bấm xong thì `next` bị xóa ngay. Kiểm tra ở Task 4.

---

### Task 1: Bộ hiển thị markdown

**Files:**
- Tạo: `src/md.js`
- Tạo: `scripts/md-test.mjs`

**Interfaces:**
- Produces: `export function md(text: string): string`. Trả HTML đã escape. Hỗ trợ `#`/`##`/`###`, danh sách `-` và `1.`, `**đậm**`, `*nghiêng*`, `` `code` ``, khối ```` ``` ````, đoạn văn tách bằng dòng trống. Dòng không khớp gì là văn bản thường.

- [ ] **Bước 1: Viết test** `scripts/md-test.mjs` (dùng `node:assert/strict`, import `../src/md.js`):

```js
assert.equal(md('# A'), '<h4>A</h4>');                       // tiêu đề trong card nhỏ: # → h4, ## → h5, ### → h6
assert.equal(md('**b** và *i*'), '<p><b>b</b> và <i>i</i></p>');
assert.equal(md('- x\n- y'), '<ul><li>x</li><li>y</li></ul>');
assert.equal(md('1. x\n2. y'), '<ol><li>x</li><li>y</li></ol>');
assert.equal(md('`a<b>`'), '<p><code>a&lt;b&gt;</code></p>');
assert.equal(md('```\n<script>x</script>\n```'), '<pre><code>&lt;script&gt;x&lt;/script&gt;</code></pre>');
assert.equal(md('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
assert.equal(md('a\n\nb'), '<p>a</p><p>b</p>');
assert.equal(md(''), '');
console.log('md: ok');
```

- [ ] **Bước 2:** `node scripts/md-test.mjs` → lỗi vì chưa có `src/md.js`.
- [ ] **Bước 3:** viết `md()`. Escape cả dòng **trước**, rồi mới thay định dạng inline. Duyệt từng dòng, gom khối liên tiếp (danh sách, đoạn văn, khối code).
- [ ] **Bước 4:** `node scripts/md-test.mjs` → `md: ok`.
- [ ] **Bước 5:** thêm dòng `node scripts/md-test.mjs` vào mục "Kiểm tra" của `README.md` và AGENTS.md mục 2.

---

### Task 2: Vùng quyết định trên card; bỏ card `perm` và `action`

**Files:**
- Sửa: `src/app.js` (`render`, `foot`, `desk.permission`, `drawEdges`, `ACT`, `closeCard`)
- Sửa: `src/life.js` (thêm trạng thái)
- Sửa: `index.html` (CSS `.decide`, `.run`; bỏ `.card.perm`, `.card.action`)
- Sửa: `src/mock.js` (`runTask`, `runAction`)
- Sửa: `docs/UI-SPEC.md` mục 2, 3 (luật 4), 5

**Interfaces:**
- Produces:
  - Trường card `c.decide = { kind: 'perm'|'choice'|'plan', ...dữ liệu, resolve(v) }`. Hàm nội bộ `openDecision(c, kind, data, cancelValue) → Promise`:
    - đặt `status:'wait'`, vẽ vùng quyết định;
    - khi trả lời: xóa `c.decide`, đặt `status:'working'`;
    - khi card bị đóng: resolve `cancelValue`.
    
    Task 3 và Task 6 dùng hàm này.
  - `desk.permission(card, {tool, command}) → Promise<boolean>`: giữ chữ ký, giờ hiện trên chính `card`.
  - `desk.run(card, {label, steps: string[]}) → {step(i: number), done(result: string)} | null`:
    - đặt `c.run = {label, steps, step: 0, result: null}` và `status:'working'`;
    - `done()` đặt `status:'done'`.
    - Vẽ như card `action` cũ, nằm trong card.
  - `defineState('error', { label: 'Lỗi', color: 'rose' })`.
- Bỏ: loại card `perm` và `action`, class CSS và nhánh `render` tương ứng, nhánh `dashed` trong `drawEdges`.

- [ ] **Bước 1:** viết `openDecision` và phần vẽ dạng `perm` (công cụ + lệnh + Cho phép/Từ chối, `data-act="allow"|"deny"` gọi `c.decide.resolve(true|false)`). Đổi `desk.permission` dùng `openDecision(c,'perm',{tool,command},false)`, kèm `sound('wait')` như cũ. `closeCard` gọi resolve giá trị hủy cho mọi card trong nhánh còn `decide`.
- [ ] **Bước 2:** viết `desk.run` và phần vẽ `c.run` (dùng lại markup `.steps`/`.bar`/`.result` của card `action` cũ).
- [ ] **Bước 3:** thêm `defineState('error', …)`. `foot()` khi `status==='error'` hiện thông báo `c.error` và nút "Thử lại" `data-act="retry"`. Task 6 nối nút này với backend; tạm thời bấm thì không làm gì.
- [ ] **Bước 4:** sửa `mock.js`:
  - `runTask`: vẫn gọi `desk.permission(c, …)`, giờ hiện trên card task.
  - `runAction(from, kind)`: dùng `desk.run(from, …)` thay vì `desk.child(…{type:'action'})`.
- [ ] **Bước 5:** kiểm tra.
  - `node scripts/check.mjs` → hợp lệ.
  - Trên trình duyệt, kịch bản devlog: gõ vào task → card task chuyển "Chờ duyệt", nút Cho phép/Từ chối nằm **trong card**, không có node mới. Bấm Cho phép → chạy tiếp, ra card report.
  - Lặp lại nhưng **bấm ✕ đóng task khi đang chờ duyệt** → card đóng, console sạch (Review Focus 1).
  - Bấm Commit trên report → các bước chạy ngay trên report.
  - Xem trạng thái Lỗi bằng nút "Xem thử" trong Cài đặt (nó tự chạy qua mọi trạng thái). Xem sáng và tối.
- [ ] **Bước 6:** cập nhật UI-SPEC:
  - mục 2: bỏ `perm`/`action`, thêm `error`;
  - mục 3 luật 4: đóng card đang có vùng quyết định = từ chối;
  - mục 5: `desk.permission` mới, `desk.run`.

---

### Task 3: Câu hỏi lựa chọn và duyệt kế hoạch

**Files:**
- Sửa: `src/app.js`, `index.html` (CSS `.decide` cho lựa chọn và kế hoạch)
- Sửa: `docs/UI-SPEC.md` mục 5

**Interfaces:**
- Consumes: `openDecision` (Task 2), `md()` (Task 1).
- Produces:
  - `desk.choose(card, {question: string, options: {label: string, hint?: string}[], multi?: boolean}) → Promise<string | string[] | null>`. Có ô "Khác…": gõ rồi Enter thì trả chữ gõ. Có `multi` thì thêm nút Gửi. Hủy thì `null`.
  - `desk.approve(card, {plan: string}) → Promise<{ok: true, mode: 'edits'|'ask'} | {ok: false, note?: string}>`.
    - Nút "Duyệt · tự nhận sửa file" → `mode:'edits'`.
    - Nút "Duyệt · hỏi từng lần" → `mode:'ask'`.
    - "Sửa" mở ô góp ý, Enter thì trả `{ok:false, note}`.
    - Hủy thì `{ok:false}`.
    - Khi `ok`, UI đặt `card.cfg.mode = mode`. Nếu Task 6 chưa xong thì `card.cfg` có thể chưa có, cứ gán.
  - Kế hoạch vẽ bằng `md(plan)` trong khung cuộn, cao tối đa khoảng 220px.

- [ ] **Bước 1:** viết `desk.choose` và phần vẽ dạng `choice`.
- [ ] **Bước 2:** viết `desk.approve` và phần vẽ dạng `plan`.
- [ ] **Bước 3:** kiểm tra tạm. Trong console trình duyệt, sau khi có một card task trên bàn, gọi qua module: thêm tạm `window.__desk = desk` khi kiểm tra, **xóa trước khi xong task**.
  - `choose` với 3 lựa chọn: bấm một lựa chọn → Promise trả đúng nhãn.
  - Gõ "Khác…" → trả chữ gõ.
  - Đóng card khi đang chờ → trả `null`.
  - `approve`: cả 3 nút trả đúng giá trị; đóng card → `{ok:false}`.
  - Xem sáng và tối.
- [ ] **Bước 4:** UI-SPEC mục 5 thêm `desk.choose`, `desk.approve`.

---

### Task 4: Bước tiếp theo thay cho nút hành động cố định

**Files:**
- Sửa: `src/app.js` (`render` nhánh `report`, `openModal`, `onPrompt`, `ACT`), `index.html` (CSS `.next`)
- Sửa: `src/mock.js`
- Sửa: `docs/UI-SPEC.md` mục 2, 5, 6

**Interfaces:**
- Produces:
  - Trường card `c.next = {ask: string, actions: {label: string, prompt?: string}[]} | null`.
  - Vẽ trên mọi loại card có ô gõ, đặt trên ô gõ. Nút đầu kiểu `btn pri`, các nút sau kiểu `btn`. Không vẽ khi card `locked` hoặc đang bận.
  - `ACT.next` gửi `onPrompt(c, action.prompt ?? action.label)`.
  - `onPrompt` đặt `c.next = null` **trước** khi gọi backend (Review Focus 5).
- Bỏ: 3 nút Commit/Open PR/Deploy trên report, `ACT.commit/pr/deploy`, hàng `.qa` trong `openModal`.

- [ ] **Bước 1:** sửa `render`, `onPrompt`, `ACT`, `openModal` như trên.
- [ ] **Bước 2:** `mock.js`:
  - report vừa tạo: `desk.update(rep, {next: {ask: 'Commit thay đổi này?', actions: [{label: 'Commit'}, {label: 'Mở PR', prompt: 'mở PR'}]}})`;
  - commit xong: `next = {ask: 'Deploy lên staging?', actions: [{label: 'Deploy'}]}`;
  - PR hoặc deploy xong: `next: null`.
  
  `kindOf()` giữ nguyên.
- [ ] **Bước 3:** kiểm tra kịch bản devlog đến report:
  - thấy câu hỏi và 2 nút; bấm Commit → các bước chạy trên report, rồi hiện "Deploy lên staging?";
  - **bấm nhanh hai lần** một nút → chỉ một lần chạy;
  - gõ prompt khác → nút cũ biến mất;
  - mở ⤢ → không còn nút cố định (Review Focus 4).
  
  Xem sáng và tối.
- [ ] **Bước 4:** UI-SPEC:
  - mục 2: report không còn nút cố định;
  - mục 5: trường `next`;
  - mục 6: bỏ câu "nút Commit / Open PR / Deploy gửi text …", thay bằng "bấm bước tiếp theo gửi `prompt` của nút".

---

### Task 5: Card `reply`, todo, chữ bận riêng, card gốc chung chung

**Files:**
- Sửa: `src/app.js` (`render`, `foot`, `openModal`, `headBtns`, `desk.update`), `index.html` (CSS `.card.reply`, `.todos`, `.md`)
- Sửa: `docs/UI-SPEC.md` mục 2, 4, 5

**Interfaces:**
- Consumes: `md()` (Task 1).
- Produces:
  - Loại card `reply`. Trường: `title`, `summary`, `body` (markdown), `logs`, `todos`, `events`.
    - Card hiện: chip trạng thái, ⤢ ✕, tiêu đề, tóm tắt, todo, log (6 dòng), chip `🔧 N tool` (N = số dòng log bắt đầu bằng `›`), vùng quyết định, `next`, ô gõ.
    - Rộng 320px như task.
  - `c.todos = {t: string, done: boolean}[]`. Khi tất cả xong, gọn lại thành một dòng `✓ k/k việc`.
  - `c.busy: string | null`: nếu có và trạng thái là trạng thái bận thì `foot()` hiện chữ này thay cho `stateOf(status).busy`.
  - Card gốc: nếu `c.count` có giá trị thì giữ dòng "N task" như cũ (devlog); nếu không thì hiện `c.meta ?? ''`. Bỏ câu viết cứng "đang đọc devlog…" (backend dùng `busy`).
  - Card `task`: `ref` và `assignee` tùy chọn; thiếu thì không vẽ chip mã hoặc avatar.
  - `openModal` cho `reply`:
    - cột chính: câu hỏi của card cha (hoặc `events`), `md(body)`, các dòng log, quyết định đã chọn;
    - cột phụ: tab **Todo** và **Tool**.
    - `openModal` của `root` liệt kê con là `reply` bằng `title`.
  - App ghi lại mỗi quyết định khi resolve vào `c.events` dạng `{k: 'decide', t: 'Bạn đã cho phép: npm test'}`, để card mở rộng hiện được.

- [ ] **Bước 1:** vẽ `reply`, `todos`, `busy`; sửa card gốc và card `task` như trên.
- [ ] **Bước 2:** `openModal` cho `reply`; ghi `events` khi quyết định.
- [ ] **Bước 3:** kiểm tra tạm qua `window.__desk` (**xóa trước khi xong task**):
  - tạo root rồi `child(root, {type:'reply', status:'working', title, summary, body, todos})`;
  - log 3 dòng, đánh dấu todo dần, đặt `busy`, cuối cùng `done`;
  - mở ⤢ thấy markdown đẹp, tab Todo/Tool.
  
  Kịch bản devlog vẫn chạy đúng (meta "3 task"). Xem sáng và tối.
- [ ] **Bước 4:** UI-SPEC:
  - mục 2: thêm `reply`; `task` có `ref`/`assignee` tùy chọn;
  - mục 4: card mở rộng của `reply`;
  - mục 5: `todos`, `busy`, `meta`.

---

### Task 6: Cấu hình model / chế độ / effort, Dừng, Thử lại

**Files:**
- Tạo: `src/controls.js`
- Sửa: `src/look.js` (`DEFAULTS.claude`), `src/app.js` (`addCard`, `foot`, `onPrompt`, `submitComposer`, `ACT`), `index.html` (thanh trên cùng: thay `<span class="badge">Opus 5.5</span>`; CSS `.cfgchip`, `.menu`)
- Sửa: `src/mock.js` (chữ ký mới, `stop`, `retry`)
- Sửa: `docs/UI-SPEC.md` mục 4, 5, 6

**Interfaces:**
- Produces trong `src/controls.js`:
  - `export const CFG`:
    ```js
    {
      model:  [['opus', 'Opus 5.5'], ['sonnet', 'Sonnet 5.5'], ['haiku', 'Haiku 5.5']],
      mode:   [['ask', 'Hỏi từng lần'], ['edits', 'Tự nhận sửa file'], ['plan', 'Plan mode'], ['bypass', 'Bỏ qua quyền']],
      effort: [['low', 'Thấp'], ['medium', 'Vừa'], ['high', 'Cao'], ['max', 'Rất cao']],
    }
    ```
  - `export function cfgMenu(anchor: Element, cfg: {model, mode, effort}, onPick: (patch) => void): void`. Mở menu ba mục cạnh `anchor`. Đóng khi bấm ra ngoài hoặc `Esc`. Mục `bypass` có dòng cảnh báo màu `rose-t`.
  - `export function initTopBar(el: Element): void`. Vẽ 3 chip từ `settings.claude`; chọn thì `set({claude: {...}})`.
- `look.js`: `DEFAULTS.claude = {model: 'opus', mode: 'ask', effort: 'high'}`.
- `app.js`:
  - `addCard` đặt `c.cfg = o.cfg ?? (cha ? {...cha.cfg} : {...settings.claude})`. Chép **lúc tạo**: đổi thanh trên cùng sau đó không ảnh hưởng card đã có.
  - Hàng ô gõ có chip model `data-act="cfg"`. Màu accent khi `c.cfg.model !== (cha?.cfg.model ?? c.rootModel)`, với `c.rootModel` = model của thanh trên cùng lúc tạo card gốc.
  - Bấm chip → `cfgMenu` → sửa `c.cfg` rồi vẽ lại.
- Backend mới:
  ```js
  backend.ask(text, desk, cfg)
  backend.prompt(card, text, desk, cfg)   // cfg = {...card.cfg, files, images}
  backend.stop(card, desk)
  backend.retry(card, desk, cfg)
  ```
  `files`/`images` là mảng rỗng tới Task 7.
- Dừng: khi card đang `working`, `foot()` thêm nút `■ Dừng` (`data-act="stop"`) vào vùng chữ bận. Khi `wait` thì Dừng nằm cạnh vùng quyết định. Bấm thì:
  - resolve vùng quyết định đang mở bằng giá trị hủy (Review Focus 2);
  - gọi `backend.stop(c, desk)`.
- Thử lại (`data-act="retry"`): gọi `backend.retry(c, desk, c.cfg)`.
- `mock.js`:
  - `stop`: thêm card vào `WeakSet stopped`. `step()` ném `STOP` khi card đã đóng **hoặc** đã bị dừng. Bắt `STOP` do dừng thì `desk.update(c, {status: 'done'})` và `desk.log(c, '✕ Đã dừng')`.
  - `retry`: chạy lại kịch bản của card tại chỗ.

- [ ] **Bước 1:** `controls.js`, `DEFAULTS.claude`, thanh trên cùng.
- [ ] **Bước 2:** `c.cfg` trong `addCard`, chip trên card và menu ghi đè.
- [ ] **Bước 3:** chữ ký backend mới; Dừng; Thử lại; sửa `mock.js` cho khớp.
- [ ] **Bước 4:** kiểm tra.
  - Đổi model trên thanh → card đã có không đổi chip; hỏi câu mới → card gốc mang model mới.
  - Đổi model trên một card → card con tạo sau nó mang model đó, chip accent; card anh em không đổi.
  - Bấm Dừng khi task đang chạy → "✕ Đã dừng", về Xong.
  - Bấm Dừng khi đang chờ duyệt quyền → vùng quyết định đóng, không lỗi.
  - Tải lại trang → thanh trên cùng giữ lựa chọn.
  - Xem sáng và tối.
- [ ] **Bước 5:** UI-SPEC:
  - mục 4: thanh điều khiển, chip trên card, quy tắc chép cấu hình;
  - mục 5–6: chữ ký backend mới, `stop`, `retry`.

---

### Task 7: Ô gõ: `/`, `@`, đính kèm ảnh

**Files:**
- Sửa: `src/controls.js`, `src/app.js` (ô soạn và ô gõ trên card, card mở rộng), `index.html` (nút 📎 ở ô soạn, CSS menu gợi ý và chip tệp)
- Sửa: `src/mock.js` (danh sách file và lệnh giả)
- Sửa: `docs/UI-SPEC.md` mục 4

**Interfaces:**
- Consumes: `cfgMenu` (Task 6).
- Produces trong `src/controls.js`:
  - `export function attachInput(input: HTMLInputElement|HTMLTextAreaElement, {commands, files, onCommand, attach}): {files(): string[], images(): string[], clear(): void}`.
    - Gõ `/` ở đầu ô: menu lệnh lọc theo chữ. ↑ ↓ Enter để chọn, Esc để đóng. Chọn thì gọi `onCommand(name)` và xóa ô.
    - Gõ `@`: menu file lọc theo chữ; chọn thì chèn `@đường/dẫn `.
    - `attach`: phần tử chứa nút 📎. Mở `<input type=file accept="image/*">`, ảnh hiện thành chip có tên file, có ✕ để gỡ.
- Lệnh và file giả do backend cung cấp: `backend.commands: {name, hint}[]` và `backend.files: string[]` trong `mock.js`. Đây là dữ liệu, giao diện chỉ hiển thị.
- Lệnh do giao diện xử lý, không gửi xuống backend:
  - `/model` mở `cfgMenu` của card (ở ô soạn: của thanh trên cùng);
  - `/plan` đặt `cfg.mode = 'plan'`;
  - `/compact` thêm log `✓ Đã nén ngữ cảnh` và hạ vòng ngữ cảnh ở thanh trên cùng về khoảng 12%;
  - `/clear`, `/rewind` hiện toast `Chưa quyết: phụ thuộc card ↔ session`.
  
  Lệnh skill giả từ mock (ví dụ `/review`) gửi như prompt thường.
- Khi gửi, `cfg.files` và `cfg.images` lấy từ `attachInput`.

- [ ] **Bước 1:** `attachInput` và menu lệnh.
- [ ] **Bước 2:** menu `@` và đính kèm ảnh.
- [ ] **Bước 3:** gắn vào ô soạn, ô gõ trên card (gắn lại sau mỗi `render`) và ô gõ ở card mở rộng.
- [ ] **Bước 4:** kiểm tra.
  - `/` hiện menu, lọc, chọn bằng phím; `/plan` đổi chip chế độ; `/clear` hiện toast.
  - `@` chèn đường dẫn.
  - 📎 chọn ảnh → chip hiện, gỡ được.
  - Esc đóng menu mà không đóng ô soạn trong cùng lần nhấn.
  - Xem sáng và tối.
- [ ] **Bước 5:** UI-SPEC mục 4: `/`, `@`, 📎 và danh sách lệnh.

---

### Task 8: Kịch bản mock và tài liệu cuối

**Files:**
- Sửa: `src/mock.js`, `index.html` (placeholder `#ctext`), `README.md` (mô tả), `docs/UI-SPEC.md` mục 7

**Interfaces:**
- Consumes: mọi API ở Task 2–7.
- Produces: `backend.ask` chọn kịch bản theo `text` và `cfg` (thứ tự ưu tiên như dưới), không khớp thì dùng kịch bản 1:

  | Kịch bản | Khi | Diễn biến |
  |---|---|---|
  | 4. Devlog | `/devlog\|task\|ticket\|việc của tôi/i` | luồng hiện tại; một task không có `assignee` |
  | 3. Kế hoạch | `cfg.mode==='plan'` hoặc `/kế hoạch\|plan/i` | `reply` (`busy: 'lên kế hoạch…'`) → `desk.approve`. Duyệt thì chạy như kịch bản 2. Sửa thì viết lại kế hoạch trên cùng card, có dòng log `› Bản #2`, rồi hỏi lại |
  | 2. Thao tác file | `/tạo\|dời\|di chuyển\|sửa\|đổi tên/i` | `reply` với 3 todo chạy dần → `desk.permission(reply, {tool: 'Bash', command: 'mkdir desk && mv …'})` (bỏ qua bước này khi `cfg.mode` là `edits` hoặc `bypass`) → con `report` (diff dời file) với `next` Commit. **Từ chối** → `status: 'error'`, `error: 'Không dời được file: bạn đã từ chối'` (kịch bản 5) |
  | 1. Hỏi đáp | còn lại | root `busy: 'đang nghĩ…'` → `reply` `working`, 2–3 dòng log → giữa chừng `desk.choose(reply, {question: 'Ưu tiên hướng nào?', options: […3]})` → `done` với `title`, `summary`, `body` markdown và `next: {ask: 'Lên kế hoạch luôn?', actions: [{label: 'Lên kế hoạch'}]}` |

  - Gõ vào `reply` → con `reply` mới; chọn kịch bản theo chữ gõ, như `ask`.
  - Gõ vào card gốc (không phải devlog) → **nhánh mới**: con `reply` mới của card gốc. Card gốc devlog giữ `refine` hiện có.
  - `retry` chạy lại kịch bản của card tại chỗ.
  - `root.meta = 'đã trả lời'` khi xong.
  - Placeholder ô soạn: `Hỏi hay nhờ Claude làm gì đó…`. Gửi ô soạn trống thì không làm gì (sửa sau review: placeholder không còn là câu hỏi mẫu).

- [ ] **Bước 1:** viết các kịch bản trong `mock.js`. Giữ `sleep`/`step`/`STOP` hiện có.
- [ ] **Bước 2:** placeholder; README mô tả DeskPocket là bàn làm việc chung, devlog là một kịch bản.
- [ ] **Bước 3:** UI-SPEC mục 7: gạch các loại card đã có (câu hỏi lựa chọn, kế hoạch, lỗi); ghi rõ `/clear`, `/rewind` và card ↔ session vẫn chưa quyết.
- [ ] **Bước 4:** kiểm tra toàn bộ.
  - `node scripts/check.mjs`, `node scripts/md-test.mjs`.
  - Trên trình duyệt chạy đủ 5 kịch bản, gõ tiếp vào `reply`, gõ vào card gốc ra nhánh mới, Dừng, Thử lại, ghi đè model, `/`, `@`.
  - Console sạch; xem sáng và tối; chụp màn hình mỗi kịch bản.
  - Báo rõ cái chưa kiểm tra được (âm thanh, cảm ứng).

---

### Task 9: Chọn nhiều card để dời

**Files:**
- Sửa: `src/app.js` (khối "pan / drag", `keydown` Esc), `index.html` (CSS `.card.selected`, `#marquee`)
- Sửa: `docs/UI-SPEC.md` mục 3 (luật 9), mục 4

**Interfaces:**
- Produces:
  - `const selected = new Set<cardId>()` trong `app.js`.
  - Class `.card.selected` có viền `var(--accent)`.
  - Khung quét `#marquee` dùng nền `--accent-soft`, viền `--accent`.
- Hành vi (thiết kế 4.10):
  - ⌘/Ctrl + bấm card: bật/tắt chọn, **không** bắt đầu kéo.
  - Shift + kéo nền trống: vẽ khung (tọa độ màn hình); thả thì chọn mọi card có hình chữ nhật (tọa độ world) giao với khung.
  - Kéo card đang được chọn: mọi card được chọn dịch cùng `dx/dy`. Kéo card chưa được chọn: xóa nhóm chọn, chỉ card đó đi.
  - Bấm nền trống không giữ phím, hoặc `Esc`: xóa nhóm chọn. `Esc` vẫn đóng ô soạn hoặc card mở rộng như cũ.
  - Card bị đóng thì bỏ khỏi `selected`.

- [ ] **Bước 1:** sửa `pointerdown`/`pointermove`/`pointerup` trên `board` theo hành vi trên.
- [ ] **Bước 2:** kiểm tra.
  - ⌘ + bấm 3 card rồi kéo một trong ba → cả ba đi, đường nối vẽ lại đúng.
  - Shift + kéo nền → khung hiện, thả ra chọn đúng.
  - Kéo nền thường vẫn di chuyển bàn.
  - Bấm vào ô gõ hoặc nút trong card đang được chọn vẫn dùng được.
  - Esc bỏ chọn.
  - Xem sáng và tối.
- [ ] **Bước 3:** UI-SPEC: mục 3 luật 9 (kéo nhiều card), mục 4 (thao tác chọn).

---

### Task 10: Xóa nhánh kiểu dây cháy

**Files:**
- Sửa: `src/life.js` (thêm `life.fuse`), `src/sfx.js` (sự kiện `fuse` cho gói `soft` và `chip`), `src/app.js` (`closeCard`, `drawEdges`), `index.html` (CSS `.eg.burning`, `.spark`, `.card.burning`)
- Sửa: `scripts/check.mjs` (nếu phong cách khai báo `fuse` thì nó phải là hàm)
- Sửa: `docs/THEMES.md` mục 4 (bảng khoảnh khắc: thêm `fuse` là điểm **tùy chọn**; âm thanh `fuse`), `docs/UI-SPEC.md` mục 3 luật 4

**Interfaces:**
- Produces:
  - `life.fuse(edgeG: SVGGElement, ms: number) → Promise<void>`:
    - phát `sound('fuse')`;
    - nếu phong cách có `fuse(edgeG, ms)` thì dùng nó; không thì dùng mặc định: một `circle.spark` (`fill: var(--butter)`, quầng `var(--peach)`) chạy dọc path bằng `getPointAtLength`, phần path phía sau ẩn đi bằng `stroke-dashoffset`;
    - giới hạn an toàn `ms + 500`;
    - giảm chuyển động: resolve ngay.
  - `closeCard(c)`:
    - gỡ cả nhánh khỏi `cards` **ngay** (logic như cũ: `confirm.cancel`, `onGone`, resolve vùng quyết định, mở khóa card cha);
    - chạy phần nhìn bất đồng bộ theo tầng: `life.disappear(c.el)`, rồi với mỗi con: `life.fuse(cạnh tới con, seg)` song song, rồi `life.disappear(con.el, {silent: không phải con đầu tiên của tầng})`, đệ quy.
    - `seg = clamp(2500 / độ sâu nhánh, 150, 350)` ms.
    - Mọi card trong nhánh có class `.card.burning` (`pointer-events: none`) ngay từ đầu.
    - Phần tử DOM của card và cạnh chỉ bị xóa khi phần nhìn của nó xong.
  - `drawEdges` không xóa và không vẽ lại cạnh có class `burning`.

- [ ] **Bước 1:** `sfx.js` thêm `fuse`. Gói `soft`: `noise` ngắn, nhẹ, lọc cao. Gói `chip`: `noise` cộng `tone` vuông thấp.
- [ ] **Bước 2:** `life.fuse` cùng lưới an toàn; `check.mjs` kiểm `fuse` nếu có.
- [ ] **Bước 3:** viết lại phần nhìn của `closeCard`; `drawEdges` bỏ qua cạnh đang cháy.
- [ ] **Bước 4:** kiểm tra.
  - Kịch bản devlog đến report rồi commit, cho nhánh sâu 2–3 tầng. Giữ để xóa card gốc → card gốc nổ, lửa chạy tới 3 task song song, rồi tới report.
  - Thử với cả 3 phong cách hiệu ứng.
  - Bật "giảm chuyển động" của hệ điều hành (hoặc giả lập trong DevTools) → cả nhánh biến mất cùng lúc.
  - Đóng nhánh khi mock đang chạy trên một card con → mock dừng, console sạch.
  - Kéo hoặc di chuyển bàn trong lúc đang cháy → không lỗi.
  - Xem sáng và tối.
  - Âm thanh: chỉ kiểm tra được là không lỗi, **không** nghe được. Ghi rõ khi báo cáo.
- [ ] **Bước 5:** THEMES.md mục 4 và UI-SPEC mục 3 luật 4.
