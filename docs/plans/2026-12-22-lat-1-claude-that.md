# Lát 1: nối Claude thật · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Ngày: 2026-12-22 · Nhánh: `feat/lat-1-claude-that` · Trạng thái: **đã duyệt 22/12**, làm trong session phụ, Claude ở session chính review

**Goal:** Gõ một câu hỏi ở ô soạn thì Claude thật (qua Agent SDK, chạy local) trả lời trên card: chữ chạy dần, log tool, todo, xin quyền ngay trên card, Dừng, Thử lại, gõ tiếp vào card. Mọi lớp bảo mật đã chốt có mặt từ đầu.

**Architecture:** Thêm tiến trình nền `daemon/` (Node) bọc Claude Agent SDK, phục vụ luôn file tĩnh. Trình duyệt có thêm `src/bridge.js`, một `backend` mới nói chuyện với daemon và chỉ gọi `desk` API. Mock giữ nguyên (mở `?mock`). Giao diện bắt đầu dùng lit-html cho phần vẽ card, để chữ chạy dần không dựng lại cả card.

**Tech Stack:** Node 26 (ESM, `// @ts-check`), `@anthropic-ai/claude-agent-sdk` (chỉ trong `daemon/`), lit-html 3.3.3 (lưu trong `src/vendor/`), Server-Sent Events + `fetch` (có sẵn trong trình duyệt và Node, không thêm thư viện), `node:test`.

**Spec:** [docs/ARCHITECTURE.md](../ARCHITECTURE.md) (mục 2–10), [docs/UI-SPEC.md](../UI-SPEC.md) (mục 2, 3, 5, 6), [docs/DESIGN.md](../DESIGN.md).

## Phạm vi

**Có trong lát 1:** hỏi câu mới · card trả lời có chữ chạy dần · log tool · todo · xin quyền (xếp hàng theo card) · Dừng · Thử lại · gõ tiếp vào card cuối nhánh (resume) · gõ vào card vừa được mở khóa (fork tại tin nhắn cuối của card) · đóng card dừng session · trạng thái kết nối, đăng nhập, giới hạn · ngữ cảnh theo card · xếp hàng sửa file theo thư mục · giới hạn số lượt chạy cùng lúc · danh sách file `@` theo thư mục · toàn bộ ARCHITECTURE mục 7.

**Để lát 2** (khi gặp thì làm như ghi bên phải):

| Việc | Lát 1 xử lý tạm |
|---|---|
| Câu hỏi lựa chọn (`AskUserQuestion`) | `disallowedTools: ['AskUserQuestion']` |
| Plan mode, duyệt kế hoạch | Chế độ `plan` chạy như `ask`, card ghi một dòng log "Plan mode có ở bản sau" |
| Gõ vào card gốc để mở nhánh mới | Mở **session mới** cùng thư mục (fork từ câu gốc để lát 2) |
| Sản phẩm của agent (`desk.attach`) | Không gửi |
| Ảnh đính kèm | Bỏ qua, ghi log "Ảnh chưa được gửi ở bản này" |

## Global Constraints

- Giao diện: không bước build, không `node_modules`; chỉ thêm `src/vendor/lit-html/` (BSD-3, ghi nguồn và giấy phép trong `src/vendor/lit-html/LICENSE`).
- `node_modules` chỉ trong `daemon/`; `daemon/node_modules/` vào `.gitignore`; ghim chính xác phiên bản SDK trong `daemon/package.json`.
- Không thêm thư viện nào khác (kể cả `ws`): dùng SSE + `fetch`. **Lệch so với ARCHITECTURE mục 6** (ghi WebSocket): nội dung tin giữ nguyên, chỉ đổi đường truyền. Task 1 sửa tài liệu.
- Cổng 5180, chỉ nghe `127.0.0.1`. Không đổi về 5173.
- CSS chỉ dùng token; chữ giao diện tiếng Việt theo [DESIGN.md](../DESIGN.md) mục 9.
- Daemon không biết giao diện; giao diện không import SDK; giữa hai bên chỉ JSON gọi card bằng id ([ARCHITECTURE.md](../ARCHITECTURE.md) mục 4).
- Ánh xạ cấu hình: `mode` `ask→'default'`, `edits→'acceptEdits'`, `plan→'default'` (lát 1), `bypass→'bypassPermissions'` **chỉ khi** daemon chạy với `--allow-bypass`, nếu không thì trả `err` "Bỏ qua quyền đang bị tắt". `model`: `opus`/`sonnet`/`haiku` (alias của SDK). `effort`: `low`/`medium`/`high`/`max`.
- `settingSources` chỉ nạp `CLAUDE.md` và skill của dự án, không nạp quyền, hook, plugin cá nhân (cách làm chính xác do Task 0 xác định).
- Sandbox bật cho Bash: `sandbox: {enabled: true, allowUnsandboxedCommands: false}`.
- Tối đa **3** lượt chạy cùng lúc; lượt thứ 4 trở đi xếp hàng, card hiện chữ bận "đang chờ lượt…".
- Mỗi lần xong: `node scripts/check.mjs` hợp lệ; với thay đổi giao diện, chạy thử trên trình duyệt ở cả sáng và tối ([AGENTS.md](../../AGENTS.md) mục 2).

## Review Focus

1. **Đường dẫn lạ tới server tĩnh** (`/../daemon/server.js`, `/%2e%2e/.env`, `/daemon/package.json`, `/.git/config`): phải trả 404, chỉ phục vụ `index.html`, `src/`, `assets/`. Test ở Task 2.
2. **Đóng card khi đang chạy hoặc đang chờ xin quyền:** lượt bị dừng, quyết định đang chờ trả deny, không còn tiến trình Claude Code nào sót lại, không lỗi console. Test ở Task 5.
3. **Tải lại trang hoặc mất kết nối giữa lượt:** mọi `canUseTool` đang chờ trả deny, mọi lượt dừng, khóa thư mục được nhả. Test ở Task 5.
4. **Nội dung độc hại trong chữ của Claude** (`<img src=x onerror=…>`, `<script>`, chuỗi trong tên tool hay lệnh): hiện nguyên văn, không chạy. Test ở Task 6 và Task 4.
5. **Chưa đăng nhập Claude Code, hoặc chạm giới hạn dùng:** card chuyển `error` với hướng dẫn làm gì tiếp ("Chạy `claude` rồi `/login`" · "Chạm giới hạn, thử lại sau HH:MM"), dải trạng thái báo đúng. Test ở Task 4.

---

## Cấu trúc file

| File | Trách nhiệm |
|---|---|
| `src/wire.js` (mới) | Hợp đồng chung trình duyệt ↔ daemon: phiên bản giao thức, danh sách tin, kiểm tin, danh sách trường card được phép. Cả hai bên import |
| `daemon/package.json`, `daemon/server.js` (mới) | HTTP: file tĩnh, cookie token, SSE `/events`, `POST /msg`. Nối các module dưới |
| `daemon/security.js` (mới) | Kiểm `Host`, `Origin`, token; giải đường dẫn tĩnh an toàn; giải thư mục làm việc |
| `daemon/queue.js` (mới) | Khóa sửa file theo thư mục, giới hạn lượt chạy, hàng đợi quyết định theo card |
| `daemon/translate.js` (mới) | Đổi message của SDK thành tin cho trình duyệt |
| `daemon/sessions.js` (mới) | Card ↔ session, gọi `query()`, ask/prompt/stop/retry/close/answer, dọn dẹp khi mất kết nối |
| `daemon/test/*.test.mjs`, `daemon/test/fixtures/` (mới) | Test `node:test`, message SDK ghi lại từ spike |
| `src/bridge.js` (mới) | `backend` nói chuyện với daemon; suy ra nhân vật, ăn mừng, camera từ trạng thái |
| `src/vendor/lit-html/` (mới) | lit-html vendored |
| `src/app.js` (sửa) | Chọn backend, vẽ card bằng lit-html, `desk.stream`, báo `backend.close`, trạng thái kết nối, ngữ cảnh theo card |
| `src/controls.js` (sửa) | `attachInput` nhận `files` là mảng hoặc hàm |
| `src/mock.js` (sửa) | Kịch bản hỏi đáp dùng `desk.stream` để thử chữ chạy dần không cần daemon |
| `index.html` (sửa) | Chỉ báo kết nối, kiểu vùng chữ chạy dần, `<meta name="dp">` |
| `docs/*.md`, `AGENTS.md`, `README.md` (sửa) | Cập nhật trong cùng task thay đổi |

---

### Task 0: Spike: kiểm chứng Agent SDK trước khi xây

Không phải code sản phẩm. Mục tiêu: chốt những điểm ARCHITECTURE mục 5 ghi "cần kiểm", và ghi lại message thật làm fixture. **Nếu một điểm làm hỏng thiết kế, dừng lại báo chủ dự án trước khi làm Task 1.**

**Files:**
- Create: `daemon/package.json`, `daemon/spike.mjs` (xóa trước khi gộp nhánh), `daemon/test/fixtures/*.jsonl`
- Modify: file plan này (thêm mục "Kết quả spike" ở cuối), `.gitignore`

- [ ] **Step 1:** `daemon/package.json` với `"type": "module"`, `"private": true`, cài `@anthropic-ai/claude-agent-sdk` phiên bản mới nhất, ghim chính xác. Thêm `daemon/node_modules/` vào `.gitignore`.
- [ ] **Step 2:** `daemon/spike.mjs` chạy từng thí nghiệm, mỗi thí nghiệm ghi mọi message SDK ra `daemon/test/fixtures/<tên>.jsonl` (một JSON mỗi dòng):
  - `chat`: câu hỏi ngắn không dùng tool, `includePartialMessages: true`, prompt dạng `AsyncIterable` → ghi lại `system/init`, `stream_event`, `assistant`, `result`.
  - `tools`: yêu cầu đọc một file và chạy `ls` trong một thư mục tạm, `canUseTool` cho phép → ghi lại `tool_use`, `tool_result`, thứ tự gọi `canUseTool`. **Ghi rõ `canUseTool` có bị gọi song song không** (yêu cầu Claude chạy 2 lệnh một lúc).
  - `deny`: `canUseTool` trả deny → message lỗi tool trông ra sao.
  - `interrupt`: gọi `interrupt()` giữa lúc stream → message cuối, `result.subtype`.
  - `resume`/`fork`: lượt 2 bằng `resume`; lượt 3 bằng `resume` + `forkSession: true` + `resumeSessionAt: <uuid assistant của lượt 1>` → kiểm session gốc không bị cắt và nhánh fork không nhớ lượt 2.
  - `todos`: model `opus`, yêu cầu việc 3 bước → todo đến qua `TodoWrite` hay `Task*` (ghi lại hình dạng).
  - `settings`: tìm cách nạp `CLAUDE.md` + skill của dự án mà **không** nạp quyền/hook trong `.claude/settings.json` của dự án và `~/.claude` (thử `settingSources: ['project']` có nạp `permissions.allow` không; nếu có, tìm phương án: `settingSources: []` + `systemPrompt` preset + nối `CLAUDE.md`).
  - `sandbox`: lệnh `touch ../ngoai.txt` khi sandbox bật trên macOS → bị chặn ra sao; lệnh trong thư mục vẫn chạy.
  - `hook`: `PreToolUse` hook trả về sau `await` 3 giây có làm lượt chờ đúng không (dùng cho khóa thư mục).
  - `auth`: cách biết đã đăng nhập chưa mà không tốn lượt (`accountInfo()` trên một `Query` chưa gửi prompt?); message khi chưa đăng nhập (chạy với `HOME` tạm để giả lập) và khi gặp `rate_limit_event`.
  - `options`: `model: 'opus'`, `effort: 'max'`, `getContextUsage()` có chạy không, tên trường đúng.
- [ ] **Step 3:** Chạy `node daemon/spike.mjs`, đọc fixture, ghi **Kết quả spike** cuối plan: mỗi thí nghiệm một dòng (xác nhận / khác tài liệu / chặn), kèm tên trường thật. Sửa các Task 3–5 nếu tên trường khác.
- [ ] **Step 4: Commit** `daemon/package.json`, `package-lock.json`, `.gitignore`, fixtures, plan (không commit `spike.mjs` nếu chứa đường dẫn cá nhân).

---

### Task 1: Hợp đồng chung `src/wire.js`

**Files:**
- Create: `src/wire.js`, `scripts/wire-test.mjs`
- Modify: `docs/ARCHITECTURE.md` mục 6 (SSE + POST, thêm `bye`), `docs/UI-SPEC.md` mục 5, 6

**Interfaces:**
- Produces:
  - `export const VERSION = 1`
  - `export const FROM_UI = {ask:['text','cfg'], prompt:['card','text','cfg'], stop:['card'], retry:['card','cfg'], answer:['ask','value'], close:['card'], files:['folder']}`. Mỗi tin từ trình duyệt có thêm `req` (số nguyên tăng dần).
  - `export const FROM_DAEMON = {welcome:['version','models','account','limits','folders'], ok:['req'], err:['req','message'], root:['id','data'], child:['id','parent','data'], update:['card','patch'], log:['card','line'], stream:['card','text'], ask:['ask','card','kind','data'], usage:['card','context'], status:['auth','limits','queue'], files:['folder','list'], bye:['reason']}`
  - `export function check(table, msg) → string|null`: trả lỗi (tiếng Việt, ngắn) nếu `msg.t` không có trong bảng hoặc thiếu trường bắt buộc; `null` nếu hợp lệ.
  - `export const CARD_FIELDS = ['type','status','busy','title','summary','body','text','meta','todos','error','next','context']`
  - `export function cleanPatch(patch) → object`: chỉ giữ khóa trong `CARD_FIELDS`, bỏ khóa khác (không ném lỗi).

- [ ] **Step 1: Test** `scripts/wire-test.mjs` (cùng kiểu `scripts/md-test.mjs`, `node:assert`):
  - `check(FROM_UI, {t:'prompt', req:1, card:'a', text:'hi', cfg:{}})` → `null`
  - `check(FROM_UI, {t:'prompt', req:1, text:'hi'})` → chuỗi có chữ `card`
  - `check(FROM_UI, {t:'rm', req:1})` → chuỗi khác `null`
  - `cleanPatch({status:'done', el:1, id:'x', inner:2, __proto__:{}})` → `{status:'done'}`
- [ ] **Step 2:** Chạy `node scripts/wire-test.mjs`, thấy lỗi vì chưa có `src/wire.js`.
- [ ] **Step 3:** Viết `src/wire.js` theo Interfaces.
- [ ] **Step 4:** Chạy lại, thấy `✓`.
- [ ] **Step 5: Tài liệu.**
  - [ARCHITECTURE.md](../ARCHITECTURE.md) mục 6: đường truyền là SSE (`GET /events`, daemon → trình duyệt) + `POST /msg` (trình duyệt → daemon, trả `ok`/`err` trong thân phản hồi); tin `bye {reason}` khi tab khác chiếm; bảng tin trỏ về `src/wire.js`.
  - [UI-SPEC.md](../UI-SPEC.md):
    - Mục 6, hợp đồng `backend` thêm: `close(card, desk)`, `ready` (Promise, tùy chọn; app chờ nó trước khi ẩn màn tải), `onStatus(fn)` (tùy chọn; `fn({connected, auth, limits, queue})`), `files` có thể là hàm `(folder) → string[]`.
    - Mục 5, `desk` API thêm: `desk.stream(card, text)`, nối chữ đang chạy ra vào `card.stream`; `desk.update` với `body` thì xóa `stream`.
- [ ] **Step 6: Commit** `src/wire.js scripts/wire-test.mjs docs/ARCHITECTURE.md docs/UI-SPEC.md`.

---

### Task 2: Daemon: server và bảo mật

**Files:**
- Create: `daemon/security.js`, `daemon/server.js`, `daemon/test/security.test.mjs`
- Modify: `AGENTS.md` mục 2, `README.md` (Chạy, Cấu trúc)

**Interfaces:**
- Consumes: `VERSION`, `FROM_UI`, `check` từ `src/wire.js`.
- Produces:
  - `checkHost(host: string|undefined, port: number) → boolean`: chỉ `127.0.0.1:<port>` hoặc `localhost:<port>`.
  - `checkOrigin(origin: string|undefined, port: number) → boolean`: so khớp chính xác `http://127.0.0.1:<port>` hoặc `http://localhost:<port>`; thiếu `Origin` ở `POST` → `false`.
  - `newToken() → string`: 32 byte ngẫu nhiên (`crypto.randomBytes`), hex.
  - `staticPath(root: string, urlPath: string) → string|null`: giải mã URL, chuẩn hóa, chỉ trả đường dẫn tuyệt đối nằm trong `root/index.html`, `root/src/`, `root/assets/`; còn lại `null`. `/` → `index.html`.
  - `resolveFolder(input: string|null) → Promise<{cwd: string|null, error?: string}>`: mở `~`, `realpath`, phải là thư mục tồn tại; `null` → `{cwd: null}` (Không thư mục).
  - `server.js` chạy được bằng `node daemon/server.js [--allow-bypass]`. Khi phục vụ `index.html`: đặt cookie `dp=<token>; HttpOnly; SameSite=Strict; Path=/`, `Cache-Control: no-store`. Mọi yêu cầu: sai `Host` → 403. `GET /events` và `POST /msg`: thiếu hoặc sai cookie → 401; `POST` sai `Origin` → 403; thân quá 1 MB → 413.
  - Chỉ một kết nối SSE hoạt động: kết nối mới đến thì gửi `bye {reason:'other-tab'}` cho kết nối cũ rồi đóng nó. Kết nối SSE đóng → gọi `sessions.disconnectAll()` (Task 5; ở task này để hàm rỗng).
  - Task này chưa có Claude: `welcome` gửi `models` từ `CFG`, `account: null`, `limits: null`, `folders: []`.

- [ ] **Step 1: Test** `daemon/test/security.test.mjs`:
  - `checkHost('127.0.0.1:5180', 5180)` true; `checkHost('evil.com:5180', 5180)` false; `checkHost(undefined, 5180)` false; `checkHost('localhost:5181', 5180)` false
  - `checkOrigin('http://localhost:5180', 5180)` true; `checkOrigin('http://localhost:5180.evil.com', 5180)` false; `checkOrigin('null', 5180)` false
  - `staticPath(root, '/')` → `<root>/index.html`; `'/src/app.js'` → hợp lệ; `'/../daemon/server.js'`, `'/%2e%2e/.env'`, `'/daemon/package.json'`, `'/.git/config'`, `'/src/../daemon/x'` → `null`
  - `resolveFolder('/khong/co/that')` → có `error`; `resolveFolder(null)` → `{cwd: null}`; `resolveFolder('~')` → `cwd` là thư mục nhà (đã realpath)
  - `newToken()` dài 64 ký tự, hai lần gọi khác nhau
- [ ] **Step 2:** `node --test daemon/` → FAIL (chưa có module).
- [ ] **Step 3:** Viết `daemon/security.js`, rồi `daemon/server.js` (`node:http`, không framework). Kiểu MIME cho `.html .js .svg .css .json .png`.
- [ ] **Step 4:** `node --test daemon/` → PASS. Chạy `node daemon/server.js`, thử bằng `curl`:
  - `curl -i http://127.0.0.1:5180/` → 200, có `Set-Cookie: dp=`
  - `curl -i -H 'Host: evil.com' http://127.0.0.1:5180/` → 403
  - `curl -i http://127.0.0.1:5180/events` (không cookie) → 401
  - `curl -i --path-as-is http://127.0.0.1:5180/../daemon/server.js` → 404
- [ ] **Step 5: Tài liệu.** AGENTS.md mục 2 và README: cách chạy daemon (`cd daemon && npm install`, rồi `node daemon/server.js`); `scripts/serve.py` vẫn dùng được cho làm giao diện với mock (`?mock`); thêm lệnh `node --test daemon/` và `node scripts/wire-test.mjs` vào danh sách kiểm tra.
- [ ] **Step 6: Commit.**

---

### Task 3: Hàng đợi: thư mục, lượt chạy, quyết định

**Files:**
- Create: `daemon/queue.js`, `daemon/test/queue.test.mjs`

**Interfaces:**
- Produces:
  - `class FolderLock { acquire(folder: string, signal?: AbortSignal) → Promise<() => void> }`: FIFO theo thư mục; trả hàm nhả; `signal` hủy thì rời hàng và ném `AbortError`. Nhả hai lần không lỗi.
  - `class Limiter { constructor(max: number); run<T>(fn: () => Promise<T>, signal?: AbortSignal) → Promise<T>; get waiting(): number }`
  - `class DecisionQueue { open(card: string, kind: string, data: object) → Promise<any>; answer(askId: string, value: any) → boolean; cancelCard(card: string, value: any): void; cancelAll(value: any): void; onOpen(fn: (ask: {ask, card, kind, data}) => void) }`: mỗi card chỉ một quyết định mở; cái sau chờ cái trước được trả lời rồi mới gọi `onOpen`. `ask` id là chuỗi duy nhất.

- [ ] **Step 1: Test** `daemon/test/queue.test.mjs`:
  - FolderLock: A giữ `/x`, B xin `/x` thì chờ, C xin `/y` thì có ngay; A nhả thì B có. B hủy bằng `signal` thì rời hàng, C sau B vẫn có.
  - Limiter(3): 4 việc → 3 chạy, `waiting === 1`; một việc xong → việc thứ 4 chạy.
  - DecisionQueue: mở 2 quyết định cùng card → `onOpen` gọi 1 lần; trả lời cái đầu → `onOpen` gọi cho cái thứ hai; `cancelCard('a', false)` → mọi Promise của card `a` trả `false`; `answer('khong-co', 1)` → `false`.
- [ ] **Step 2:** `node --test daemon/` → FAIL.
- [ ] **Step 3:** Viết `daemon/queue.js`.
- [ ] **Step 4:** `node --test daemon/` → PASS.
- [ ] **Step 5: Commit.**

---

### Task 4: Đổi message SDK thành tin cho trình duyệt

**Files:**
- Create: `daemon/translate.js`, `daemon/test/translate.test.mjs`
- Test data: `daemon/test/fixtures/*.jsonl` từ Task 0 (thêm `auth-error.jsonl`, `rate-limit.jsonl` tự dựng theo hình dạng spike ghi lại)

**Interfaces:**
- Consumes: tên trường message thật từ "Kết quả spike".
- Produces: `createTranslator({card: string, emit: (msg) => void}) → {feed(sdkMsg): void, lastUuid(): string|null, sessionId(): string|null}`. Quy tắc:
  - `system/init` → nhớ `session_id`.
  - `stream_event` có text delta → `{t:'stream', card, text}`.
  - `assistant`: khối `tool_use` → `{t:'log', card, line:'› <Tool> <tóm tắt>'}` (tóm tắt: `file_path`, `command` hoặc `pattern`, cắt 80 ký tự); `TodoWrite` hoặc `Task*` → `{t:'update', card, patch:{todos:[{t, done}]}}`; nhớ `uuid` của message assistant cuối.
  - Kết quả tool lỗi → `{t:'log', card, line:'✕ <lỗi rút gọn>'}`.
  - `result` thành công → `{t:'update', card, patch:{status:'done', busy:null, body, summary, title}}`: `body` là toàn bộ chữ assistant; `summary` là đoạn đầu, tối đa 160 ký tự; `title` là chữ đầu của câu hỏi (cùng cách `short()` trong `src/mock.js`, 46 ký tự). Kèm `{t:'usage', card, context}` nếu có.
  - `result` bị dừng → `{t:'update', card, patch:{status:'done', busy:null}}` + `{t:'log', card, line:'✕ Đã dừng'}`.
  - Lỗi đăng nhập → `status:'error'`, `error:'Chưa đăng nhập Claude Code. Chạy \`claude\` trong terminal rồi gõ /login, sau đó bấm Thử lại.'`; giới hạn dùng → `error:'Chạm giới hạn dùng Claude. Thử lại sau <HH:MM>.'` + `{t:'status', …}`.

- [ ] **Step 1: Test** `daemon/test/translate.test.mjs`, nạp từng fixture và so tin phát ra:
  - `chat.jsonl` → có ít nhất 1 `stream`, kết thúc bằng `update` `status:'done'` có `body` khác rỗng; `sessionId()` khác `null`; `lastUuid()` khác `null`.
  - `tools.jsonl` → có `log` bắt đầu bằng `› Read` và `› Bash`.
  - `todos.jsonl` → có `update` với `todos` là mảng `{t, done}`.
  - `interrupt.jsonl` → có `log` `'✕ Đã dừng'`.
  - `auth-error.jsonl` → `update` `status:'error'`, `error` chứa `/login`.
  - Lệnh chứa `<img src=x onerror=alert(1)>` → dòng `log` giữ nguyên chuỗi (escape là việc của giao diện, Task 6).
- [ ] **Step 2:** `node --test daemon/` → FAIL.
- [ ] **Step 3:** Viết `daemon/translate.js`.
- [ ] **Step 4:** `node --test daemon/` → PASS.
- [ ] **Step 5: Commit.**

---

### Task 5: Session: card ↔ Claude

**Files:**
- Create: `daemon/sessions.js`, `daemon/test/sessions.test.mjs`
- Modify: `daemon/server.js` (nối `POST /msg` vào sessions, gửi `welcome` thật)

**Interfaces:**
- Consumes: `FolderLock`, `Limiter`, `DecisionQueue` (Task 3); `createTranslator` (Task 4); `resolveFolder` (Task 2).
- Produces: `createSessions({query, emit, allowBypass}) → {ask(msg), prompt(msg), stop(msg), retry(msg), answer(msg), close(msg), files(msg), disconnectAll()}`. `query` là hàm `query` của SDK, được **truyền vào** để test thay bằng hàm giả. Mỗi hàm trả `Promise<{ok:true}|{ok:false, message}>`.
  - Bảng card của daemon: `id → {parent, sessionId, lastUuid, folder, cfg, running: AbortController|null, isTip}`. Id card do daemon đặt (`'d' + số`).
  - `optionsFor(card, cfg) → object` (export để test): `cwd`; `model`; `effort`; `permissionMode` theo Global Constraints; `includePartialMessages: true`; `disallowedTools: ['AskUserQuestion']`; `sandbox`; `settingSources`/`systemPrompt` theo kết quả spike; `canUseTool` đi qua `DecisionQueue` với `kind:'perm'`, `data:{tool, command}`; hook `PreToolUse` cho `Edit|Write|NotebookEdit|Bash` lấy `FolderLock` của thư mục (giữ tới hết lượt). Phần session:
    - card mới từ `ask` hoặc từ card gốc → không `resume`;
    - card cuối nhánh → `{resume: sessionId}`;
    - card vừa được mở khóa (con đã bị đóng) → `{resume: sessionId, forkSession: true, resumeSessionAt: lastUuid}`.
  - `cwd: null` (Không thư mục) → `tools: []` và `cwd` là thư mục tạm trống (`fs.mkdtemp`).
  - `ask`: tạo card `root` (`{t:'root', id, data:{text, status:'working', busy:'đang nghĩ…'}}`), rồi card `reply` con khi có message đầu tiên, root chuyển `done` `meta:'đã trả lời'`.
  - `prompt` vào `reply` cuối nhánh → card `reply` mới nối sau.
  - Lượt chạy qua `Limiter(3)`; đang chờ lượt thì `update busy:'đang chờ lượt…'`; đang chờ khóa thư mục thì `busy:'đang chờ thư mục…'`.
  - `stop`: `interrupt()`, quyết định của card trả deny. `close`: như `stop` cho card và mọi con cháu, xóa khỏi bảng. `disconnectAll`: `DecisionQueue.cancelAll(false)`, dừng mọi lượt, nhả mọi khóa, xóa bảng.
  - `cfg.mode === 'bypass'` mà không có `allowBypass` → `{ok:false, message:'Bỏ qua quyền đang bị tắt. Chạy daemon với --allow-bypass để bật.'}`.
  - `answer`: `DecisionQueue.answer`; `value` của quyết định quyền là boolean.

- [ ] **Step 1: Test** `daemon/test/sessions.test.mjs` với `query` giả (phát lại fixture, ghi lại options được truyền):
  - `ask` → `emit` nhận `root` rồi `child` (`data.type:'reply'`), cuối cùng `update` `status:'done'`.
  - `prompt` vào reply cuối nhánh → options có `resume` bằng session của nhánh, không có `forkSession`.
  - Đóng reply con rồi `prompt` vào reply cha → options có `forkSession: true` và `resumeSessionAt` bằng `lastUuid` của reply cha.
  - `cfg.mode:'bypass'` không có `allowBypass` → `{ok:false}`, `query` không được gọi.
  - `cfg.folder:'/khong/co/that'` → `{ok:false}` có chữ "thư mục", `query` không được gọi.
  - Review Focus 2: `query` giả treo ở `canUseTool`; `close` card → Promise quyền trả deny, `AbortController` của lượt đã `abort`, bảng card không còn id đó.
  - Review Focus 3: hai lượt đang chạy, một đang giữ khóa thư mục; `disconnectAll()` → cả hai bị abort, `FolderLock.acquire` cho thư mục đó có ngay.
  - 4 `ask` cùng lúc → `query` chỉ được gọi 3 lần cho tới khi một lượt xong; card thứ 4 nhận `busy:'đang chờ lượt…'`.
- [ ] **Step 2:** `node --test daemon/` → FAIL.
- [ ] **Step 3:** Viết `daemon/sessions.js`; nối vào `server.js`: `POST /msg` → `check(FROM_UI, …)` → hàm tương ứng → trả `ok`/`err` với `req`. `welcome.account` lấy theo cách spike tìm được; `welcome.folders` là các thư mục đã dùng trong lần chạy này.
- [ ] **Step 4:** `node --test daemon/` → PASS. Chạy thật một lượt bằng `curl` (lấy cookie từ `GET /`, mở `curl -N /events`, gửi `POST /msg` `ask`), thấy `root`, `child`, `stream`, `update done`.
- [ ] **Step 5: Commit.**

---

### Task 6: Giao diện: lit-html, `desk.stream`, các sửa nhỏ

Làm và kiểm được **không cần daemon**, bằng mock.

**Files:**
- Create: `src/vendor/lit-html/` (`lit-html.js`, `directives/unsafe-html.js`, `LICENSE`, `README.md` ghi nguồn npm `lit-html@3.3.3`)
- Modify: `src/app.js` (`render`, `refreshModal`, `desk`, `attachInput` gọi một lần), `src/mock.js` (kịch bản hỏi đáp), `index.html` (kiểu `.stream`), `docs/DESIGN.md` (thêm `.stream` vào bảng thành phần), `README.md` (Cấu trúc)

**Interfaces:**
- Produces:
  - `desk.stream(card, text: string)`: nối vào `card.stream`, vẽ lại tối đa một lần mỗi khung hình. `desk.update(card, {body})` xóa `card.stream`.
  - Trong `render(c)`: `paint(html\`…\`, c.inner)` thay cho `c.inner.innerHTML = h`. Mỗi vùng giữ nguyên helper chuỗi hiện có, bọc `unsafeHTML(...)` (đầu card, thân, vùng hành động, chân card). Vùng chữ chạy dần là binding chữ thường `${c.stream}`, **không** qua `unsafeHTML`.
  - Card `reply` đang chạy có `stream`: hiện vùng `.stream` (tối đa 5 dòng, giữ phần cuối, chữ `text`, cỡ 12.5px theo [DESIGN.md](../DESIGN.md)) thay cho `summary`. Khung chi tiết đang mở card đó hiện toàn bộ `stream` ở phần Kết quả.
  - `attachInput` gắn đúng một lần cho mỗi phần tử `input.prompt` (đánh dấu trên phần tử).
  - Gộp `requestAnimationFrame(settle + drawEdges)` của mọi `render` thành một lần mỗi khung hình (cùng cách `drawAgenda`) (R9).
  - Escape màu người giao task trong `style` (R17): chỉ nhận chuỗi khớp `/^[a-z-]+$/` (tên token), còn lại bỏ.
  - Regex `@` thành `/@[^\s@]+/gu` ở cả hai chỗ (R15).
  - Mock: kịch bản `chat` phát câu trả lời bằng `desk.stream` từng mẩu ~40 ms trước `desk.update({body})`.

- [ ] **Step 1:** Tải `lit-html@3.3.3` từ npm registry (tarball), chép `lit-html.js`, `directives/unsafe-html.js` và các file chúng import; ghi `LICENSE`, `README.md` nguồn. Kiểm không có import tới tên gói trần (`import 'lit-html'`).
- [ ] **Step 2:** Đổi `render(c)` và `refreshModal` theo Interfaces; thêm `desk.stream`; sửa R9, R15, R17; mock dùng `desk.stream`.
- [ ] **Step 3:** `node scripts/check.mjs`, `node scripts/md-test.mjs`, `node scripts/artifact-test.mjs` → hợp lệ.
- [ ] **Step 4: Kiểm trên trình duyệt** (`python3 scripts/serve.py`, mở `/?mock`), sáng và tối, console sạch:
  - Hỏi "nên làm canvas hay sidebar?": chữ chạy dần trên card; trong lúc chạy, gõ dở vào ô của card khác, chữ không mất.
  - Mở khung chi tiết card đang chạy, bôi đen một đoạn: vùng bôi đen giữ nguyên khi chữ chạy tiếp; nút "Hỏi về đoạn này" vẫn bấm được.
  - Review Focus 4: sửa tạm mock phát `<img src=x onerror=alert(1)>` qua `desk.stream`: hiện nguyên văn, không có hộp thoại.
  - Chạy lại các luồng cũ: Sửa nhiều file (duyệt ở dải), Kế hoạch, Mockup HTML, Việc devlog, đóng card giữ để phá.
- [ ] **Step 5: Commit.**

---

### Task 7: Cầu nối `src/bridge.js` và chỉ báo kết nối

**Files:**
- Create: `src/bridge.js`
- Modify: `src/app.js` (chọn backend, `backend.close` trong `closeCard`, `backend.ready` trước `hideSplash`, `backend.onStatus`, ngữ cảnh theo card, `files` theo thư mục, "Chọn thư mục khác…"), `src/controls.js` (`attachInput` nhận `files` là hàm), `index.html` (chỉ báo kết nối, `<meta name="dp">`), `docs/UI-SPEC.md` mục 4 (chỉ báo kết nối, ngữ cảnh theo card), `docs/DESIGN.md` mục 2 (vị trí chỉ báo)

**Interfaces:**
- Consumes: `VERSION`, `FROM_DAEMON`, `check`, `cleanPatch` từ `src/wire.js`; `desk` API (gồm `desk.stream`).
- Produces: `export const backend` đủ hợp đồng [UI-SPEC.md](../UI-SPEC.md) mục 6 (sau Task 1): `ask, prompt, stop, retry, close, ready, onStatus, files(folder), folders, commands, samples: []`.
  - Chọn backend trong `src/app.js`: `?mock` trong URL thì `src/mock.js`, còn lại `src/bridge.js`.
  - Kết nối: `new EventSource('/events')` (cookie đi kèm); gửi bằng `fetch('/msg', {method:'POST', body: JSON.stringify({req, …})})`, đọc `ok`/`err` từ thân phản hồi. `err` của `ask` → `toast(message)`; `err` của tin gắn với một card → `desk.update(card, {status:'error', error: message})`, để card hiện lỗi kèm nút Thử lại. Không đổi thứ tự trong `onPrompt`, vì `prompt` của mock chỉ trả về khi chạy xong cả kịch bản.
  - Bảng `id daemon → card`. Tin `root`/`child` → `desk.root`/`desk.child` với `cleanPatch(data)`; `update` → `desk.update(card, cleanPatch(patch))`; `log`, `stream` → hàm cùng tên; `ask kind:'perm'` → `desk.permission` rồi gửi `answer`; `usage` → `update {context}`.
  - Tự suy ra hiệu ứng: card mới → `desk.focus`; `status` chuyển `working` → `desk.mood(card,'type')`; `wait` → `mood 'wait', 'cần bạn duyệt!'`; `done` (reply) → `desk.celebrate` + `mood 'done', 'xong ✨'` rồi `mood null` sau 2 giây; `error` → `mood null`.
  - Mất kết nối (`EventSource` lỗi): mọi card đang `working`/`wait` → `update {status:'error', error:'Mất kết nối với DeskPocket. Đang nối lại…'}`; quyết định đang mở hủy. `bye` → đóng `EventSource`, hiện thông báo "DeskPocket đang mở ở tab khác" kèm nút **Dùng ở tab này** (mở lại kết nối).
  - Chỉ báo kết nối: chấm nhỏ cạnh vòng ngữ cảnh trên thanh trên cùng: `mint` đã nối, `butter` đang nối, `rose` mất kết nối hoặc chưa đăng nhập; `title` nói rõ trạng thái. Mất kết nối thì nút gửi ở ô soạn và card bị khóa (`disabled`).
  - Vòng ngữ cảnh: hiện `context` của card được cập nhật gần nhất (mock không có thì giữ như cũ).
  - "Chọn thư mục khác…": `window.prompt('Đường dẫn thư mục làm việc')`, gửi kèm câu hỏi; daemon kiểm và trả `err` nếu sai. Ghi chú `// ponytail: window.prompt, thay bằng hộp chọn của hệ điều hành khi đóng gói app desktop`.
  - Menu `@`: `files` là hàm đọc cache theo thư mục; mở menu lần đầu cho một thư mục thì gửi `files {folder}`, cache kết quả.

- [ ] **Step 1:** Viết `src/bridge.js`, sửa `src/app.js`, `src/controls.js`, `index.html`.
- [ ] **Step 2:** `node scripts/check.mjs`, `node scripts/wire-test.mjs`, `node --test daemon/` → hợp lệ.
- [ ] **Step 3: Kiểm trên trình duyệt** (`node daemon/server.js`, mở `http://localhost:5180`), sáng và tối, console sạch:
  - Hỏi một câu trong thư mục repo này: root rồi reply, chữ chạy dần, log tool, card xong và ăn mừng.
  - Yêu cầu "chạy `ls` rồi tóm tắt": xin quyền hiện trên card và ở dải; Cho phép từ dải → chạy tiếp. Lần khác Từ chối → card báo đúng.
  - Dừng giữa chừng → "✕ Đã dừng". Thử lại trên card lỗi → chạy lại.
  - Gõ tiếp vào reply cuối → reply mới, Claude nhớ lượt trước. Đóng reply mới, gõ vào reply cũ → Claude không nhớ lượt đã đóng.
  - Không thư mục: hỏi "liệt kê file ở đây" → Claude nói không có công cụ, không chạy lệnh.
  - Review Focus 3: tải lại trang giữa lượt đang chờ xin quyền → `ps` không còn tiến trình Claude Code của lượt đó.
  - Tắt daemon khi trang đang mở → chấm đỏ, card đang chạy báo mất kết nối, ô gửi khóa; bật lại → chấm xanh.
  - Mở tab thứ hai → tab đầu hiện "đang mở ở tab khác".
  - `/?mock` vẫn chạy mọi luồng mock như trước.
- [ ] **Step 4: Commit.**

---

### Task 8: Kiểm toàn bộ và cập nhật tài liệu

**Files:**
- Modify: `docs/ARCHITECTURE.md` (mục 5: đổi "chưa chạy thử" thành kết quả thật; mục 9: đánh dấu các R của lát 1 đã xong; mục 10), `docs/UI-SPEC.md` mục 7 (bỏ các câu đã trả lời), `AGENTS.md` mục 1 (giai đoạn hiện tại), file plan này (Trạng thái)

- [ ] **Step 1:** Chạy đủ: `node scripts/check.mjs`, `node scripts/md-test.mjs`, `node scripts/artifact-test.mjs`, `node scripts/wire-test.mjs`, `node --test daemon/` → hợp lệ hết.
- [ ] **Step 2:** Chạy lại toàn bộ danh sách kiểm của Task 6 và Task 7 một lượt, sáng và tối; chụp màn hình card đang chạy chữ, card xin quyền, chỉ báo mất kết nối.
- [ ] **Step 3:** Rà bảo mật cuối: `curl` 4 lệnh ở Task 2 Step 4; mở một trang HTML khác ở cổng khác thử `fetch('http://localhost:5180/msg')` → bị chặn.
- [ ] **Step 4:** Cập nhật tài liệu như danh sách Files; ghi rõ những gì **chưa** kiểm được (âm thanh, máy khác, Windows/Linux, đăng nhập bằng API key).
- [ ] **Step 5:** Xóa `daemon/spike.mjs`. Nhờ review toàn nhánh trước khi gộp ([AGENTS.md](../../AGENTS.md) mục 4).
- [ ] **Step 6: Commit.** Gộp vào `main` chỉ khi chủ dự án đồng ý.

---

## Kết quả spike

*(Task 0 điền vào đây.)*
