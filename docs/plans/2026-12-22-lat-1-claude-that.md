# Lát 1: nối Claude thật · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Ngày: 2026-12-22 · Nhánh: `claude/lat-1-claude-that-35e237` · Trạng thái: **xong Task 0–8 (22/12), đã review toàn nhánh, chưa gộp: chờ chủ dự án duyệt**. Gộp dạng squash, vì lịch sử nhánh còn fixture cũ có danh sách connector của tài khoản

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
| Thử lại bằng fork tại uuid trước lượt lỗi (ARCHITECTURE mục 5) | Chạy lại đúng câu vào chính card lỗi, cùng tham số session của lượt đó (resume session của cha, fork, hoặc session mới) và cùng thư mục |

## Global Constraints

- Giao diện: không bước build, không `node_modules`; chỉ thêm `src/vendor/lit-html/` (BSD-3, ghi nguồn và giấy phép trong `src/vendor/lit-html/LICENSE`).
- `node_modules` chỉ trong `daemon/`; `daemon/node_modules/` vào `.gitignore`; ghim chính xác phiên bản SDK trong `daemon/package.json`.
- Không thêm thư viện nào khác (kể cả `ws`): dùng SSE + `fetch`. **Lệch so với ARCHITECTURE mục 6** (ghi WebSocket): nội dung tin giữ nguyên, chỉ đổi đường truyền. Task 1 sửa tài liệu.
- Cổng 5180, chỉ nghe `127.0.0.1`. Không đổi về 5173.
- CSS chỉ dùng token; chữ giao diện tiếng Việt theo [DESIGN.md](../DESIGN.md) mục 9.
- Daemon không biết giao diện; giao diện không import SDK; giữa hai bên chỉ JSON gọi card bằng id ([ARCHITECTURE.md](../ARCHITECTURE.md) mục 4).
- Ánh xạ cấu hình: `mode` `ask→'default'`, `edits→'acceptEdits'`, `plan→'default'` (lát 1), `bypass→'bypassPermissions'` **chỉ khi** daemon chạy với `--allow-bypass`, nếu không thì trả `err` "Bỏ qua quyền đang bị tắt". `model`: `opus`/`sonnet`/`haiku` (alias của SDK). `effort`: `low`/`medium`/`high`/`max`.
- Chỉ nạp `CLAUDE.md` và skill của dự án, không nạp quyền, hook, plugin, MCP, `CLAUDE.md` và bộ nhớ cá nhân: dùng đúng **cấu hình chốt** ở mục "Kết quả spike" (`settingSources: ['project']` + `settings` + `managedSettings` + `strictMcpConfig` + `tools` cố định).
- Tiến trình Claude Code con nhận `env` đã lọc các biến của phiên Claude host (`cleanEnv`, mục "Kết quả spike"), để daemon chạy từ trong một phiên Claude Code vẫn giống như mở từ terminal.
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
| `index.html` (sửa) | Chỉ báo kết nối, kiểu vùng chữ chạy dần |
| `docs/*.md`, `AGENTS.md`, `README.md` (sửa) | Cập nhật trong cùng task thay đổi |

---

### Task 0: Spike: kiểm chứng Agent SDK trước khi xây

Không phải code sản phẩm. Mục tiêu: chốt những điểm ARCHITECTURE mục 5 ghi "cần kiểm", và ghi lại message thật làm fixture. **Nếu một điểm làm hỏng thiết kế, dừng lại báo chủ dự án trước khi làm Task 1.**

**Files:**
- Create: `daemon/package.json`, `daemon/spike.mjs` (đã xóa ở Task 8), `daemon/test/fixtures/*.jsonl`
- Modify: file plan này (thêm mục "Kết quả spike" ở cuối), `.gitignore`

- [x] **Step 1:** `daemon/package.json` với `"type": "module"`, `"private": true`, cài `@anthropic-ai/claude-agent-sdk` phiên bản mới nhất, ghim chính xác. Thêm `daemon/node_modules/` vào `.gitignore` (đã có sẵn: mẫu `node_modules/` phủ cả `daemon/`).
- [x] **Step 2:** `daemon/spike.mjs` chạy từng thí nghiệm, mỗi thí nghiệm ghi mọi message SDK ra `daemon/test/fixtures/<tên>.jsonl` (một JSON mỗi dòng):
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
- [x] **Step 3:** Chạy `node daemon/spike.mjs`, đọc fixture, ghi **Kết quả spike** cuối plan: mỗi thí nghiệm một dòng (xác nhận / khác tài liệu / chặn), kèm tên trường thật. Sửa các Task 3–5 nếu tên trường khác.
- [x] **Step 4: Commit** `daemon/package.json`, `package-lock.json`, `.gitignore`, fixtures, plan (không commit `spike.mjs` nếu chứa đường dẫn cá nhân).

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

- [x] **Step 1: Test** `scripts/wire-test.mjs` (cùng kiểu `scripts/md-test.mjs`, `node:assert`):
  - `check(FROM_UI, {t:'prompt', req:1, card:'a', text:'hi', cfg:{}})` → `null`
  - `check(FROM_UI, {t:'prompt', req:1, text:'hi'})` → chuỗi có chữ `card`
  - `check(FROM_UI, {t:'rm', req:1})` → chuỗi khác `null`
  - `cleanPatch({status:'done', el:1, id:'x', inner:2, __proto__:{}})` → `{status:'done'}`
- [x] **Step 2:** Chạy `node scripts/wire-test.mjs`, thấy lỗi vì chưa có `src/wire.js`.
- [x] **Step 3:** Viết `src/wire.js` theo Interfaces.
- [x] **Step 4:** Chạy lại, thấy `✓`.
- [x] **Step 5: Tài liệu.**
  - [ARCHITECTURE.md](../ARCHITECTURE.md) mục 6: đường truyền là SSE (`GET /events`, daemon → trình duyệt) + `POST /msg` (trình duyệt → daemon, trả `ok`/`err` trong thân phản hồi); tin `bye {reason}` khi tab khác chiếm; bảng tin trỏ về `src/wire.js`.
  - [UI-SPEC.md](../UI-SPEC.md):
    - Mục 6, hợp đồng `backend` thêm: `close(card, desk)`, `ready` (Promise, tùy chọn; app chờ nó trước khi ẩn màn tải), `onStatus(fn)` (tùy chọn; `fn({connected, auth, limits, queue})`), `files` có thể là hàm `(folder) → string[]`.
    - Mục 5, `desk` API thêm: `desk.stream(card, text)`, nối chữ đang chạy ra vào `card.stream`; `desk.update` với `body` thì xóa `stream`.
  - [ARCHITECTURE.md](../ARCHITECTURE.md) mục 7 (theo review mốc 1): thêm hai rủi ro đã biết, đã chấp nhận cho lát 1: (1) `managedSettings` (dùng để khóa luật quyền và hook của dự án) bị bỏ qua trên máy có cấu hình quản lý của công ty (MDM, `managed-settings.json`), khi đó luật `permissions.allow` của dự án có hiệu lực và lệnh khớp luật không qua card; (2) hook `PreToolUse` chạy trước `canUseTool`, nên khóa thư mục bị giữ cả lúc chờ người dùng duyệt quyền, nhánh khác cùng thư mục hiện "đang chờ thư mục (nhánh khác đang làm)". Mục 5: thêm một dòng trỏ về "Kết quả spike" trong plan này (đã chạy thử, đổi "Chưa chạy thử").
- [x] **Step 6: Commit** `src/wire.js scripts/wire-test.mjs docs/ARCHITECTURE.md docs/UI-SPEC.md`.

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

- [x] **Step 1: Test** `daemon/test/security.test.mjs`:
  - `checkHost('127.0.0.1:5180', 5180)` true; `checkHost('evil.com:5180', 5180)` false; `checkHost(undefined, 5180)` false; `checkHost('localhost:5181', 5180)` false
  - `checkOrigin('http://localhost:5180', 5180)` true; `checkOrigin('http://localhost:5180.evil.com', 5180)` false; `checkOrigin('null', 5180)` false
  - `staticPath(root, '/')` → `<root>/index.html`; `'/src/app.js'` → hợp lệ; `'/../daemon/server.js'`, `'/%2e%2e/.env'`, `'/daemon/package.json'`, `'/.git/config'`, `'/src/../daemon/x'` → `null`
  - `resolveFolder('/khong/co/that')` → có `error`; `resolveFolder(null)` → `{cwd: null}`; `resolveFolder('~')` → `cwd` là thư mục nhà (đã realpath)
  - `newToken()` dài 64 ký tự, hai lần gọi khác nhau
- [x] **Step 2:** `node --test daemon/` → FAIL (chưa có module).
- [x] **Step 3:** Viết `daemon/security.js`, rồi `daemon/server.js` (`node:http`, không framework). Kiểu MIME cho `.html .js .svg .css .json .png`.
- [x] **Step 4:** `node --test daemon/` → PASS. Chạy `node daemon/server.js`, thử bằng `curl`:
  - `curl -i http://127.0.0.1:5180/` → 200, có `Set-Cookie: dp=`
  - `curl -i -H 'Host: evil.com' http://127.0.0.1:5180/` → 403
  - `curl -i http://127.0.0.1:5180/events` (không cookie) → 401
  - `curl -i --path-as-is http://127.0.0.1:5180/../daemon/server.js` → 404
- [x] **Step 5: Tài liệu.** AGENTS.md mục 2 và README: cách chạy daemon (`cd daemon && npm install`, rồi `node daemon/server.js`); `scripts/serve.py` vẫn dùng được cho làm giao diện với mock (`?mock`); thêm lệnh `node --test daemon/` và `node scripts/wire-test.mjs` vào danh sách kiểm tra.
- [x] **Step 6: Commit.**

---

### Task 3: Hàng đợi: thư mục, lượt chạy, quyết định

**Files:**
- Create: `daemon/queue.js`, `daemon/test/queue.test.mjs`

**Interfaces:**
- Produces:
  - `class FolderLock { acquire(folder: string, signal?: AbortSignal) → Promise<() => void> }`: FIFO theo thư mục; trả hàm nhả; `signal` hủy thì rời hàng và ném `AbortError`. Nhả hai lần không lỗi.
  - `class Limiter { constructor(max: number); run<T>(fn: () => Promise<T>, signal?: AbortSignal) → Promise<T>; get waiting(): number }`
  - `class DecisionQueue { open(card: string, kind: string, data: object) → Promise<any>; answer(askId: string, value: any) → boolean; cancelCard(card: string, value: any): void; cancelAll(value: any): void; onOpen(fn: (ask: {ask, card, kind, data}) => void) }`: mỗi card chỉ một quyết định mở; cái sau chờ cái trước được trả lời rồi mới gọi `onOpen`. `ask` id là chuỗi duy nhất.

- [x] **Step 1: Test** `daemon/test/queue.test.mjs`:
  - FolderLock: A giữ `/x`, B xin `/x` thì chờ, C xin `/y` thì có ngay; A nhả thì B có. B hủy bằng `signal` thì rời hàng, C sau B vẫn có.
  - Limiter(3): 4 việc → 3 chạy, `waiting === 1`; một việc xong → việc thứ 4 chạy.
  - DecisionQueue: mở 2 quyết định cùng card → `onOpen` gọi 1 lần; trả lời cái đầu → `onOpen` gọi cho cái thứ hai; `cancelCard('a', false)` → mọi Promise của card `a` trả `false`; `answer('khong-co', 1)` → `false`.
- [x] **Step 2:** `node --test daemon/` → FAIL.
- [x] **Step 3:** Viết `daemon/queue.js`.
- [x] **Step 4:** `node --test daemon/` → PASS.
- [x] **Step 5: Commit.**

---

### Task 4: Đổi message SDK thành tin cho trình duyệt

**Files:**
- Create: `daemon/translate.js`, `daemon/test/translate.test.mjs`
- Test data: `daemon/test/fixtures/*.jsonl` từ Task 0 (`auth-error.jsonl` là message thật từ spike; thêm `rate-limit.jsonl` tự dựng theo hình dạng `rate_limit_event` và `assistant.error: 'rate_limit'` ghi ở "Kết quả spike")

**Interfaces:**
- Consumes: tên trường message thật từ "Kết quả spike".
- Produces: `createTranslator({card: string, emit: (msg) => void}) → {feed(sdkMsg): void, lastUuid(): string|null, sessionId(): string|null}`. Quy tắc:
  - `system/init` → nhớ `session_id`.
  - `stream_event` có `event.type === 'content_block_delta'` và `event.delta.type === 'text_delta'` → `{t:'stream', card, text: event.delta.text}`. Bỏ qua delta khác (`thinking_delta`, `signature_delta`).
  - `assistant`: khối `tool_use` → `{t:'log', card, line:'› <Tool> <tóm tắt>'}` (tóm tắt: `file_path`, `command` hoặc `pattern`, cắt 80 ký tự); `TaskCreate`/`TaskUpdate` không ghi `log` mà cập nhật danh sách todo của lượt: `TaskCreate {subject}` thêm mục khi `tool_result` tương ứng về (id lấy từ `tool_use_result.task.id`), `TaskUpdate {taskId, status}` đánh dấu `done` khi `status === 'completed'`; mỗi lần đổi → `{t:'update', card, patch:{todos:[{t, done}]}}` (bỏ qua `taskId` không có trong danh sách). Mỗi khối nội dung đến trong một message `assistant` riêng: nhớ `uuid` của message assistant cuối.
  - Khối `tool_result` có `is_error: true` (trong message `user`) → `{t:'log', card, line:'✕ <content rút gọn, 80 ký tự>'}`.
  - `rate_limit_event` → nhớ `rate_limit_info`; `status !== 'allowed'` → `{t:'status', limits: rate_limit_info}`.
  - `result` thành công → `{t:'update', card, patch:{status:'done', busy:null, body, summary, title}}`: `body` là toàn bộ chữ assistant; `summary` là đoạn đầu, tối đa 160 ký tự; `title` là chữ đầu của câu hỏi (cùng cách `short()` trong `src/mock.js`, 46 ký tự). (`usage` do `sessions.js` gửi, vì `getContextUsage()` là hàm của `Query`, không có trong message.)
  - `result` bị dừng (`subtype: 'error_during_execution'` và `terminal_reason: 'aborted_streaming'`) → `{t:'update', card, patch:{status:'done', busy:null}}` + `{t:'log', card, line:'✕ Đã dừng'}`.
  - `result` lỗi khác (`is_error: true`) mà không thuộc hai trường hợp dưới → `status:'error'`, `error` là `result.result` hoặc `errors[0]` rút gọn.
  - Lỗi đăng nhập (`assistant.error === 'authentication_failed'`; lưu ý `result` lúc đó có `subtype:'success'` nhưng `is_error:true`) → `status:'error'`, `error:'Chưa đăng nhập Claude Code. Chạy \`claude\` trong terminal rồi gõ /login, sau đó bấm Thử lại.'`; giới hạn dùng (`assistant.error === 'rate_limit'` hoặc `rate_limit_info.status === 'rejected'`) → `error:'Chạm giới hạn dùng Claude. Thử lại sau <HH:MM>.'` (giờ từ `resetsAt * 1000`) + `{t:'status', …}`.

- [x] **Step 1: Test** `daemon/test/translate.test.mjs`, nạp từng fixture và so tin phát ra:
  - `chat.jsonl` → có ít nhất 1 `stream`, kết thúc bằng `update` `status:'done'` có `body` khác rỗng; `sessionId()` khác `null`; `lastUuid()` khác `null`.
  - `tools.jsonl` → có `log` bắt đầu bằng `› Read` và `› Bash`.
  - `todos.jsonl` → có `update` với `todos` là mảng 3 mục `{t, done}`, `update` cuối có cả 3 `done: true`; không có `log` `› TaskCreate`.
  - `deny.jsonl` → có `log` bắt đầu bằng `✕`.
  - `interrupt.jsonl` → có `log` `'✕ Đã dừng'`.
  - `auth-error.jsonl` → `update` `status:'error'`, `error` chứa `/login`.
  - Lệnh chứa `<img src=x onerror=alert(1)>` → dòng `log` giữ nguyên chuỗi (escape là việc của giao diện, Task 6).
- [x] **Step 2:** `node --test daemon/` → FAIL.
- [x] **Step 3:** Viết `daemon/translate.js`.
- [x] **Step 4:** `node --test daemon/` → PASS.
- [x] **Step 5: Commit.**

---

### Task 5: Session: card ↔ Claude

**Files:**
- Create: `daemon/sessions.js`, `daemon/test/sessions.test.mjs`
- Modify: `daemon/server.js` (nối `POST /msg` vào sessions, gửi `welcome` thật)

**Interfaces:**
- Consumes: `FolderLock`, `Limiter`, `DecisionQueue` (Task 3); `createTranslator` (Task 4); `resolveFolder` (Task 2).
- Produces: `createSessions({query, emit, allowBypass}) → {ask(msg), prompt(msg), stop(msg), retry(msg), answer(msg), close(msg), files(msg), disconnectAll()}`. `query` là hàm `query` của SDK, được **truyền vào** để test thay bằng hàm giả. Mỗi hàm trả `Promise<{ok:true}|{ok:false, message}>`.
  - Bảng card của daemon: `id → {parent, sessionId, lastUuid, folder, cfg, running: AbortController|null, isTip}`. Id card do daemon đặt (`'d' + số`).
  - `optionsFor(card, cfg) → object` (export để test): `cwd`; `model`; `effort`; `permissionMode` theo Global Constraints; `includePartialMessages: true`; `disallowedTools: ['AskUserQuestion']`; toàn bộ **cấu hình chốt** ở "Kết quả spike" (`settingSources`, `settings`, `managedSettings`, `strictMcpConfig`, `mcpServers`, `tools`, `sandbox`, `env: cleanEnv(process.env)`); `canUseTool` đi qua `DecisionQueue` với `kind:'perm'`, `data:{tool, command}`; hook `PreToolUse` cho `Edit|Write|NotebookEdit|Bash` lấy `FolderLock` của thư mục (giữ tới hết lượt). Phần session:
    - card mới từ `ask` hoặc từ card gốc → không `resume`;
    - card cuối nhánh → `{resume: sessionId}`;
    - card vừa được mở khóa (con đã bị đóng) → `{resume: sessionId, forkSession: true, resumeSessionAt: lastUuid}`.
  - `cwd: null` (Không thư mục) → `tools: []` và `cwd` là thư mục tạm trống (`fs.mkdtemp`).
  - Chạy một lượt: prompt là `AsyncIterable` giữ mở tới khi có `result`; sau `result` gọi `q.getContextUsage({detail:'summary'})` → `{t:'usage', card, context: percentage}`, rồi mới đóng prompt. **Bọc `for await` trong `try/catch`**: SDK ném lỗi ngay sau mỗi `result` lỗi (dừng, chưa đăng nhập); lỗi ném sau khi đã có `result` thì bỏ qua, lỗi ném khi chưa có `result` thì card `error`.
  - Khóa thư mục lấy trong hook `PreToolUse`; hook chạy trước `canUseTool`, nên khóa được giữ cả lúc chờ người dùng duyệt (chấp nhận ở lát 1).
  - `ask`: tạo card `root` (`{t:'root', id, data:{text, status:'working', busy:'đang nghĩ…'}}`), rồi card `reply` con khi có message đầu tiên, root chuyển `done` `meta:'đã trả lời'`.
  - `prompt` vào `reply` cuối nhánh → card `reply` mới nối sau.
  - Lượt chạy qua `Limiter(3)`; đang chờ lượt thì `update busy:'đang chờ lượt…'`; đang chờ khóa thư mục thì `busy:'đang chờ thư mục (nhánh khác đang làm)…'`.
  - `cleanEnv(env) → object` (export để test): bỏ `CLAUDECODE`, `CLAUDE_CODE_*` (trừ `CLAUDE_CODE_OAUTH_TOKEN` và `CLAUDE_CODE_USE_*`), `CLAUDE_AGENT_SDK_*`, `CLAUDE_PID`, `CLAUDE_EFFORT`, `AI_AGENT`; giữ mọi biến khác (kể cả `CLAUDE_CONFIG_DIR`, `ANTHROPIC_*`, `PATH`, `HOME`).
  - **Ra ngoài thư mục (theo review mốc 1).** Hook `PreToolUse` cho `Read|Glob|Grep|Bash` (cùng hook với khóa thư mục hoặc hook riêng): `Read`/`Glob`/`Grep` có đường dẫn (`file_path`, `path`, hoặc `pattern` là đường dẫn tuyệt đối hay bắt đầu bằng `~`) nằm ngoài `cwd` sau khi giải `~` và chuẩn hóa → trả quyết định **deny** kèm lý do tiếng Việt; `Bash` có lệnh chạm đường dẫn ngoài `cwd` (token bắt đầu bằng `/`, `~` hoặc chứa `..`, giải theo `cwd`, ngoài `cwd`) → trả quyết định **ask** để đi qua `canUseTool` (thẻ xin quyền), không tự cho phép. Hàm thuần `outsideCwd(tool, input, cwd) → 'deny'|'ask'|null` export để test. Tên trường đầu ra của hook (`hookSpecificOutput.permissionDecision` …) lấy theo `sdk.d.ts`.
  - **`enabledPlugins` (theo review mốc 1):** thử thêm `enabledPlugins: {}` vào `settings` (hoặc khóa tương đương trong `managedSettings`); nếu chạy được không lỗi thì giữ, không thì ghi vào ARCHITECTURE mục 7 là rủi ro đã biết.
  - `stop`: `interrupt()`, quyết định của card trả deny. `close`: như `stop` cho card và mọi con cháu, xóa khỏi bảng. `disconnectAll`: `DecisionQueue.cancelAll(false)`, dừng mọi lượt, nhả mọi khóa, xóa bảng.
  - `cfg.mode === 'bypass'` mà không có `allowBypass` → `{ok:false, message:'Bỏ qua quyền đang bị tắt. Chạy daemon với --allow-bypass để bật.'}`.
  - `answer`: `DecisionQueue.answer`; `value` của quyết định quyền là boolean.

- [x] **Step 1: Test** `daemon/test/sessions.test.mjs` với `query` giả (phát lại fixture, ghi lại options được truyền):
  - `ask` → `emit` nhận `root` rồi `child` (`data.type:'reply'`), cuối cùng `update` `status:'done'`.
  - `prompt` vào reply cuối nhánh → options có `resume` bằng session của nhánh, không có `forkSession`.
  - Đóng reply con rồi `prompt` vào reply cha → options có `forkSession: true` và `resumeSessionAt` bằng `lastUuid` của reply cha.
  - `cfg.mode:'bypass'` không có `allowBypass` → `{ok:false}`, `query` không được gọi.
  - `cfg.folder:'/khong/co/that'` → `{ok:false}` có chữ "thư mục", `query` không được gọi.
  - Review Focus 2: `query` giả treo ở `canUseTool`; `close` card → Promise quyền trả deny, `AbortController` của lượt đã `abort`, bảng card không còn id đó.
  - Review Focus 3: hai lượt đang chạy, một đang giữ khóa thư mục; `disconnectAll()` → cả hai bị abort, `FolderLock.acquire` cho thư mục đó có ngay.
  - 4 `ask` cùng lúc → `query` chỉ được gọi 3 lần cho tới khi một lượt xong; card thứ 4 nhận `busy:'đang chờ lượt…'`.
  - `cleanEnv`: bỏ `CLAUDECODE`, `CLAUDE_CODE_ENTRYPOINT`, `CLAUDE_AGENT_SDK_VERSION`, `AI_AGENT`; giữ `CLAUDE_CODE_OAUTH_TOKEN`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CONFIG_DIR`, `PATH`.
  - `outsideCwd`: `Read {file_path:'~/.zshrc'}` → `'deny'`; `Read {file_path:'<cwd>/a.txt'}` → `null`; `Grep {path:'/etc'}` → `'deny'`; `Glob {pattern:'/Users/**'}` → `'deny'`; `Bash {command:'cat ~/.zshrc'}` → `'ask'`; `Bash {command:'cat ../x'}` → `'ask'`; `Bash {command:'ls src'}` → `null`.
- [x] **Step 2:** `node --test daemon/` → FAIL.
- [x] **Step 3:** Viết `daemon/sessions.js`; nối vào `server.js`: `POST /msg` → `check(FROM_UI, …)` → hàm tương ứng → trả `ok`/`err` với `req`. `welcome.account`: lúc khởi động, mở một `query()` với prompt chưa gửi (generator treo) và `env` đã lọc, gọi `accountInfo()` và `supportedModels()`, rồi `abort`; có `email` hoặc `apiKeySource` khác `'none'` → `{email, subscriptionType}`, không thì `null` (chưa đăng nhập, `status {auth:false}`); `welcome.folders` là các thư mục đã dùng trong lần chạy này.
- [x] **Step 4:** `node --test daemon/` → PASS. Chạy thật một lượt bằng `curl` (lấy cookie từ `GET /`, mở `curl -N /events`, gửi `POST /msg` `ask`), thấy `root`, `child`, `stream`, `update done`.
- [x] **Step 4b (theo review mốc 1): kiểm thật ra ngoài thư mục.** Trước khi có hook chặn, chạy thật (tạm bằng `daemon/spike.mjs` hoặc qua daemon) với `cwd` là một thư mục tạm, ghi lại cái nào chạy mà **không** gọi `canUseTool`: (a) `Read ~/.zshrc`, (b) Bash `cat ~/.zshrc`, (c) `Glob`/`Grep` vào `~`. Sau khi có hook: chạy lại, (a)(c) bị chặn, (b) hiện xin quyền. Ghi kết quả trước/sau vào cuối mục "Kết quả spike". Sửa [ARCHITECTURE.md](../ARCHITECTURE.md) mục 2 dòng "Cấu hình Claude Code của người dùng": "để mọi thao tác có thể thay đổi, và mọi thao tác ra ngoài thư mục, đều qua vùng xin quyền trên card".
- [x] **Step 5: Commit.**

---

### Task 5b: Sửa file ngoài thư mục, symlink (theo review mốc 2)

**Files:**
- Modify: `daemon/sessions.js` (`outsideCwd`, `inside`), `daemon/test/sessions.test.mjs`, file plan này (bảng "Kiểm thêm ở Task 5"), `docs/ARCHITECTURE.md` mục 7 nếu không sửa được symlink

- [x] **Step 1: Kiểm thật trước khi sửa.** Chế độ `edits` (`permissionMode: 'acceptEdits'`), cấu hình chốt, `cwd` là thư mục tạm, model `haiku`, `canUseTool` luôn deny (không ghi gì thật): yêu cầu Write/Edit vào `~/deskpocket-test.txt` và `../x.txt` (và NotebookEdit nếu dễ). Ghi lại thao tác nào chạy mà **không** gọi `canUseTool` (kiểm cả file có bị tạo không, rồi xóa nếu có).
- [x] **Step 2:** Nếu có thao tác bị tự nhận: thêm vào `outsideCwd`: `Write`/`Edit`/`NotebookEdit` có `file_path` (hoặc `notebook_path`) ngoài `cwd` → `'ask'`; hook đăng ký matcher cho cả ba tool; test. Chạy lại Step 1 với hook, ghi "sau".
- [x] **Step 3: Symlink.** `inside()` dùng `path.resolve`, nên symlink nằm trong `cwd` trỏ ra ngoài lọt qua hook. Rẻ thì: realpath `cwd` và realpath thư mục cha gần nhất còn tồn tại của đường dẫn (rồi nối phần chưa tồn tại), so trên đường dẫn thật; test với symlink trong thư mục tạm trỏ ra ngoài → không còn `null`. Không rẻ thì thêm vào ghi chú `ponytail:` sẵn có và ghi vào ARCHITECTURE mục 7 (sandbox vẫn chặn ghi bằng Bash).
- [x] **Step 4:** Ghi kết quả trước/sau vào bảng "Kiểm thêm ở Task 5". `node --test daemon/` → PASS. Commit.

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

- [x] **Step 1:** Tải `lit-html@3.3.3` từ npm registry (tarball), chép `lit-html.js`, `directives/unsafe-html.js` và các file chúng import; ghi `LICENSE`, `README.md` nguồn. Kiểm không có import tới tên gói trần (`import 'lit-html'`).
- [x] **Step 2:** Đổi `render(c)` và `refreshModal` theo Interfaces; thêm `desk.stream`; sửa R9, R15, R17; mock dùng `desk.stream`.
- [x] **Step 3:** `node scripts/check.mjs`, `node scripts/md-test.mjs`, `node scripts/artifact-test.mjs` → hợp lệ.
- [x] **Step 4: Kiểm trên trình duyệt** (`python3 scripts/serve.py`, mở `/?mock`), sáng và tối, console sạch:
  - Hỏi "nên làm canvas hay sidebar?": chữ chạy dần trên card; trong lúc chạy, gõ dở vào ô của card khác, chữ không mất.
  - Mở khung chi tiết card đang chạy, bôi đen một đoạn: vùng bôi đen giữ nguyên khi chữ chạy tiếp; nút "Hỏi về đoạn này" vẫn bấm được.
  - Review Focus 4: sửa tạm mock phát `<img src=x onerror=alert(1)>` qua `desk.stream`: hiện nguyên văn, không có hộp thoại.
  - Chạy lại các luồng cũ: Sửa nhiều file (duyệt ở dải), Kế hoạch, Mockup HTML, Việc devlog, đóng card giữ để phá.
- [x] **Step 5: Commit.**

---

### Task 7: Cầu nối `src/bridge.js` và chỉ báo kết nối

**Files:**
- Create: `src/bridge.js`
- Modify: `src/app.js` (chọn backend, `backend.close` trong `closeCard`, `backend.ready` trước `hideSplash`, `backend.onStatus`, ngữ cảnh theo card, `files` theo thư mục, "Chọn thư mục khác…"), `src/controls.js` (`attachInput` nhận `files` là hàm), `index.html` (chỉ báo kết nối), `docs/UI-SPEC.md` mục 4 (chỉ báo kết nối, ngữ cảnh theo card), `docs/DESIGN.md` mục 2 (vị trí chỉ báo)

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
  - `attachInput` chỉ gắn một lần cho mỗi ô, nên đọc `files` và `commands` **lúc gõ**, không phải lúc gắn (thêm theo review Task 6). Kiểm: danh sách về muộn thì menu tự hiện; đổi thư mục ở ô soạn thì gợi ý đổi theo; chữ đang gõ không mất khi card khác chạy chữ.
  - Không thêm `<meta name="dp">`: token đã nằm trong cookie HttpOnly.

- [x] **Step 1:** Viết `src/bridge.js`, sửa `src/app.js`, `src/controls.js`, `index.html`.
- [x] **Step 2:** `node scripts/check.mjs`, `node scripts/wire-test.mjs`, `node --test daemon/` → hợp lệ.
- [x] **Step 3: Kiểm trên trình duyệt** (chạy ở cổng 5181; sáng và tối chia nhau các luồng, không lặp đủ cả hai) (`node daemon/server.js`, mở `http://localhost:5180`), sáng và tối, console sạch:
  - Hỏi một câu trong thư mục repo này: root rồi reply, chữ chạy dần, log tool, card xong và ăn mừng.
  - Yêu cầu "tạo file `thu.txt` bằng lệnh `touch` rồi tóm tắt" (không dùng `ls`: lệnh chỉ đọc được tự cho phép, không hỏi quyền): xin quyền hiện trên card và ở dải; Cho phép từ dải → chạy tiếp. Lần khác Từ chối → card báo đúng.
  - Dừng giữa chừng → "✕ Đã dừng". Thử lại trên card lỗi → chạy lại.
  - Gõ tiếp vào reply cuối → reply mới, Claude nhớ lượt trước. Đóng reply mới, gõ vào reply cũ → Claude không nhớ lượt đã đóng.
  - Không thư mục: hỏi "liệt kê file ở đây" → Claude nói không có công cụ, không chạy lệnh.
  - Review Focus 3: tải lại trang giữa lượt đang chờ xin quyền → `ps` không còn tiến trình Claude Code của lượt đó.
  - Tắt daemon khi trang đang mở → chấm đỏ, card đang chạy báo mất kết nối, ô gửi khóa; bật lại → chấm xanh.
  - Mở tab thứ hai → tab đầu hiện "đang mở ở tab khác".
  - (Theo review mốc 2) Khởi động lại daemon khi trang đang mở: token đổi nên `EventSource` nối lại sẽ bị 401 mãi. Bridge nhận ra (thử `fetch('/msg')` nhận 401, hoặc lỗi lặp lại) và hiện "DeskPocket vừa khởi động lại" kèm nút **Tải lại trang**, không để chấm vàng "đang nối" vĩnh viễn; bấm nút thì trang nạp lại và nối được.
  - `/?mock` vẫn chạy mọi luồng mock như trước.
- [x] **Step 4: Commit.**

---

### Task 8: Kiểm toàn bộ và cập nhật tài liệu

**Files:**
- Modify: `docs/ARCHITECTURE.md` (mục 5: đổi "chưa chạy thử" thành kết quả thật; mục 9: đánh dấu các R của lát 1 đã xong; mục 10), `docs/UI-SPEC.md` mục 7 (bỏ các câu đã trả lời), `AGENTS.md` mục 1 (giai đoạn hiện tại), file plan này (Trạng thái)

- [x] **Step 1:** Chạy đủ: `node scripts/check.mjs`, `node scripts/md-test.mjs`, `node scripts/artifact-test.mjs`, `node scripts/wire-test.mjs`, `node --test daemon/` → hợp lệ hết.
- [x] **Step 2:** Chạy lại toàn bộ danh sách kiểm của Task 6 và Task 7 một lượt, sáng và tối; chụp màn hình card đang chạy chữ, card xin quyền, chỉ báo mất kết nối.
- [x] **Step 3:** Rà bảo mật cuối: `curl` 4 lệnh ở Task 2 Step 4; mở một trang HTML khác ở cổng khác thử `fetch('http://localhost:5180/msg')` → bị chặn.
- [x] **Step 4:** Cập nhật tài liệu như danh sách Files; ghi rõ những gì **chưa** kiểm được (âm thanh, máy khác, Windows/Linux, đăng nhập bằng API key).
- [x] **Step 5:** Xóa `daemon/spike.mjs`. Nhờ review toàn nhánh trước khi gộp ([AGENTS.md](../../AGENTS.md) mục 4).
- [ ] **Step 6: Commit.** Gộp vào `main` chỉ khi chủ dự án đồng ý.

---

## Quyết định khi làm

1. Danh sách model của daemon là hằng số trong daemon, không import `src/controls.js`.
2. Translator nhận thêm câu hỏi để đặt tiêu đề card.
3. Daemon nhận `--port N`, mặc định 5180.
4. Chỉ kết nối đang dùng mới được dừng session khi đóng; file tĩnh so theo đường dẫn thật (chống symlink).
5. Card đã đóng không được cấp quyền nữa; lấy ngữ cảnh quá 5 giây thì bỏ, để lượt không bị treo.
6. Daemon tự hủy việc chờ khóa thư mục khi Dừng, không dựa vào SDK.
7. Màu người giao task chỉ nhận tên token.
8. Dừng giữa chừng thì giữ phần chữ đã chạy.
9. Chạy lại trên cùng card thì xóa phần chữ đang chạy cũ.
10. Phần chữ dở được hiện cả khi card đã có `body`; gõ tiếp thì chữ dở thành `body`.
11. Gõ vào reply đã có card con thì fork, không từ chối.
12. Gõ tiếp ngay sau khi xong thì daemon chờ tiến trình cũ thoát.
13. Card lỗi thật vẫn là lỗi khi gõ tiếp; card đã có con thì không có Thử lại.
14. Bỏ `<meta name="dp">`.
15. Sửa luôn các lỗi nhỏ người dùng thấy được: chờ tiến trình cũ có giới hạn, menu `@` sau khi giành lại tab, thông báo nhấp nháy, Thử lại vô ích trên card mất phiên, ghi chú giới hạn đọng lại, toast đè thông báo.
16. Card dừng trước khi Claude nhận thì không được mất trí nhớ: câu đó đi kèm câu sau (quy tắc đã gộp vào 17).
17. Một luật chọn session cho gõ tiếp và Thử lại ([ARCHITECTURE.md](../ARCHITECTURE.md) mục 5).
18. Câu gốc chưa được trả lời cũng đi kèm khi gõ vào card gốc.
19. Câu đã dừng chỉ đi kèm làm bối cảnh, Claude không tự làm tiếp.
20. Đổi lời khối bối cảnh sau khi đo: Haiku nhớ đủ hơn mà vẫn không làm việc đã dừng.

Đợt sửa cuối, theo review toàn nhánh:

21. Cấu hình dự án không nạp nữa, trừ `CLAUDE.md` và skill, bằng `projectConfigRoot` (xem "Cấu hình chốt"). Skill không tự chạy lệnh lúc nạp; `.claude/rules` cũng bị loại.
22. Thẻ xin quyền hiện nội dung sẽ ghi, tối đa 300 dòng hoặc 20.000 ký tự mỗi bên, có đếm dòng không hiện.
23. Thư mục làm việc chứa chỗ tạm của daemon (`/`, thư mục tạm của hệ điều hành) thì từ chối.
24. HTML của agent chuyển từ `srcdoc` sang `src/frame.html`: `srcdoc` thừa kế CSP của trang, nên giữ nó thì phải mở script viết thẳng cho cả app.
25. `/msg` trả 409 khi không có trang nào đang nối.
26. Fixture: xóa file không test nào đọc, bỏ danh sách connector và thông tin máy. Lịch sử git vẫn còn bản cũ: chủ dự án quyết có gộp dạng squash hay không.
27. Đăng nhập qua Bedrock, Vertex… không còn bị báo là chưa đăng nhập.
28. Skill trỏ ra ngoài thư mục (cả thư mục skill hoặc riêng `SKILL.md`) bị bỏ riêng từng cái, skill khác vẫn dùng được.
29. Ghi chú "còn phần chưa hiện" ở thẻ xin quyền dựa trên đo thật, không đoán theo số dòng; chưa đo được thì hiện.

## Chưa kiểm / còn lại

**Chưa kiểm:**

- Âm thanh.
- Bộ gõ Telex thật (mới giả lập sự kiện soạn chữ).
- Máy khác, Windows, Linux.
- Đăng nhập bằng API key; chưa đăng nhập thật trên giao diện.
- Chạm giới hạn thật (`rejected`).
- `--allow-bypass` với Claude thật.
- Máy có cấu hình quản lý của công ty.
- Firefox, Safari: CSP và khung sản phẩm mới thử trên Chrome.
- Lời khối bối cảnh: mới đo với Haiku và vài lượt Sonnet, effort thấp.
- Hiệu ứng chuyển động trong cửa sổ hiện thật (khi kiểm, khung trình duyệt bị ẩn).

**Còn lại, người dùng có thể thấy:**

- Tải lại trang là mất bàn. Mất kết nối thì card cũ không gõ tiếp được.
- Gõ vào card gốc đã được trả lời: session mới, Claude không nhớ câu gốc.
- Plan mode chạy như "Hỏi từng lần", card chỉ ghi "Plan mode có ở bản sau".
- Ảnh đính kèm chưa gửi được; card chỉ ghi một dòng log.
- Không có câu hỏi lựa chọn, subagent, sản phẩm của agent, `/compact`.
- Đọc file ngoài thư mục bị chặn, kể cả file Claude Code tự ghi (kết quả tool dài).
- Card dài ra có thể đè lên card của câu hỏi gốc bên dưới; vùng xin quyền có thể bị thanh công cụ che (dải vẫn trả lời được).
- Chữ dở sau khi Dừng hiện markdown thô; phần dở đã thành `body` chỉ thấy trong khung chi tiết.
- Dừng phải hủy hẳn (quá 3 giây) thì chữ đã hiện có thể không được Claude nhớ.
- Menu `@` chỉ hỏi một lần cho mỗi thư mục; file tạo sau đó hiện khi nối lại. Đường dẫn có dấu cách bị cắt.
- Card gửi lại được prompt bị từ chối thì được đếm lại vào "Mới xong".
- Tắt daemon bằng Ctrl+C, SIGTERM, SIGHUP thì mọi lượt dừng theo, mất khoảng 2,5 giây (tối đa 4). Bị `kill -9` thì Claude Code **và lệnh Bash đang chạy** vẫn sống tiếp, không tự thoát sau vài giây như từng ghi ở đây.
- Thư mục có `.git` độc (tải về dạng file nén) chạy được chương trình qua lệnh git chỉ đọc mà không hỏi: bị sandbox giữ, nhưng đọc được file trong thư mục nhà. Trước khi có người dùng khác: cho mọi lệnh Bash có `git` qua thẻ xin quyền. Chi tiết: [ARCHITECTURE.md](../ARCHITECTURE.md) mục 7.
- `CLAUDE.md` trong thư mục con là symlink trỏ ra ngoài thì vẫn được nạp.
- Máy có cấu hình quản lý của công ty: xem [ARCHITECTURE.md](../ARCHITECTURE.md) mục 7.

---

## Kết quả spike

Chạy 22/12 với `@anthropic-ai/claude-agent-sdk@0.3.355` (Claude Code đi kèm), macOS, Node 26, đăng nhập gói Team. Fixture ở `daemon/test/fixtures/` (đã bỏ đường dẫn nhà, email). Không còn tiến trình Claude Code nào sót lại sau mọi thí nghiệm, kể cả sau `interrupt()` và `abortController.abort()`.

| Thí nghiệm | Kết quả | Chi tiết, tên trường thật |
|---|---|---|
| `chat` | Xác nhận | `system/init` (có `session_id`, `tools`, `skills`, `model`), `system/status`, `rate_limit_event`, `stream_event`, `assistant`, `result/success`. Chữ chạy dần: `stream_event.event.type === 'content_block_delta'` và `event.delta.type === 'text_delta'` → `event.delta.text`. Bỏ qua `thinking_delta`, `signature_delta`. `parent_tool_use_id: null` ở session chính. Mỗi khối nội dung là **một** message `assistant` riêng, có `uuid` riêng (cùng `message.id`). `result.result` là chữ cuối |
| `tools` | Xác nhận, có điểm khác | `canUseTool` **không bao giờ gọi song song**: hai lệnh `touch` cùng lượt, lệnh sau chờ callback lệnh trước trả về. Thao tác chỉ đọc (`Read` trong thư mục, `ls`, `pwd`, `echo`) được Claude Code tự cho phép, **không** gọi `canUseTool`. Kết quả tool nằm trong message `user`, khối `tool_result`; message có thêm `tool_use_result` (dữ liệu có cấu trúc) và `tool_result_meta[].permission_decision` |
| `deny` | Xác nhận | Khối `tool_result` có `is_error: true`, `content` là chuỗi `message` của deny. Lượt chạy tiếp, `result/success`. Không có message riêng cho deny |
| `interrupt` | Khác tài liệu | `interrupt()` trả `{still_queued: []}`. Sau đó: message `user` chữ `[Request interrupted by user]`, rồi `result` với `subtype: 'error_during_execution'`, `is_error: true`, `terminal_reason: 'aborted_streaming'`. **Rồi vòng `for await` ném lỗi** `Claude Code returned an error result: …`. Mọi `result` lỗi (kể cả chưa đăng nhập) đều kèm lần ném này |
| `resume` / `fork` | Xác nhận | `resume` giữ nguyên `session_id`. `resume` + `forkSession: true` + `resumeSessionAt: <uuid assistant cuối của lượt 1>` cho `session_id` mới; nhánh fork nhớ lượt 1, không nhớ lượt 2. Resume lại session gốc sau đó vẫn nhớ cả hai: **session gốc không bị cắt** |
| `todos` | Khác tài liệu | Mặc định **không có** `TodoWrite` lẫn `TaskCreate` (model opus chạy `ToolSearch` không thấy, rồi làm luôn không có todo). Liệt kê `TaskCreate`, `TaskUpdate`, `TaskList`, `TaskGet` trong tùy chọn `tools` thì có: `TaskCreate {subject, description, activeForm}` → `tool_use_result.task.id` (chuỗi `'1'`, `'2'`…); `TaskUpdate {taskId, status: 'pending'│'in_progress'│'completed'}`. Các tool `Task*` tự được cho phép, không qua `canUseTool`. Không có message `SDKTask*` cho todo (các message đó dành cho việc chạy nền) |
| `settings` | Khác tài liệu, có cách xử lý | Thư mục **đã tin cậy**, `settingSources: ['project']`: nạp `CLAUDE.md` và skill dự án, nhưng **hook dự án chạy** và luật `permissions.allow` làm `canUseTool` bị bỏ qua (đúng R6). `settingSources: []` + nối `CLAUDE.md` vào `systemPrompt`: không có skill dự án. Cách chốt (xem dưới): `'project'` + khóa bằng `managedSettings`: có `CLAUDE.md` (kể cả `@AGENTS.md`), có skill dự án, hook không chạy, `touch p.txt` vẫn hỏi `canUseTool`. Ngoài ra, kể cả với `settingSources: []`, Claude Code vẫn nạp `~/.claude/CLAUDE.md` (coi là CLAUDE.md "Project" vì thư mục nhà là cha của `cwd`) và bộ nhớ tự động `~/.claude/projects/<dự án>/memory/MEMORY.md`. Tắt bằng `claudeMdExcludes` và `autoMemoryEnabled: false` (đã kiểm bằng `getContextUsage().memoryFiles`) |
| `sandbox` | Xác nhận | macOS: `touch ../ngoai.txt` → `Exit code 1 · touch: ../ngoai.txt: Operation not permitted`, file không được tạo; `touch trong.txt` chạy bình thường. Sandbox **không** tự cho phép lệnh (`autoAllowBashIfSandboxed` mặc định `false`): cả hai lệnh vẫn hỏi `canUseTool`, kèm `options.blockedPath` |
| `hook` | Xác nhận | Hook `PreToolUse` (callback) chờ 3 giây thì tool chờ theo. Hook chạy **trước** `canUseTool` (hook 2622–5623 ms, `canUseTool` 5637 ms), và chạy cả với lệnh tự được cho phép. Hệ quả: khóa thư mục bị giữ cả lúc chờ người dùng duyệt |
| `auth` | Xác nhận | `accountInfo()` chạy được trên một `Query` **chưa gửi prompt**, mất 0,1–0,4 giây, không tốn lượt: đã đăng nhập → `{email, organization, subscriptionType, apiProvider}`; chưa đăng nhập → `{tokenSource: 'none', apiProvider: 'firstParty'}` (không có `email`). `supportedModels()` cũng chạy được, trả `value`: `default, opus, sonnet, fable, haiku, …`. Lượt chạy khi chưa đăng nhập: message `assistant` có `error: 'authentication_failed'`, chữ `Not logged in · Please run /login`; `result` **`subtype: 'success'` nhưng `is_error: true`**; rồi ném lỗi. Giới hạn: mỗi lượt có một `rate_limit_event` với `rate_limit_info {status: 'allowed'│'allowed_warning'│'rejected', resetsAt (giây epoch), rateLimitType, utilization?}`; chưa gặp `rejected` thật, `assistant.error` có giá trị `'rate_limit'` |
| `options` | Xác nhận | `model: 'opus'` → `claude-opus-5-6`; `effort: 'max'` nhận. `getContextUsage({detail: 'summary'})` chạy được sau `result`, **khi prompt còn mở**: `{totalTokens, maxTokens, percentage, categories, memoryFiles}`. `result` có `usage`, `modelUsage`, `total_cost_usd`, `num_turns`, `terminal_reason` |
| Môi trường | Phát hiện thêm | Daemon chạy từ bên trong một phiên Claude Code hoặc Claude desktop (như khi agent tự kiểm) kế thừa các biến `CLAUDECODE`, `CLAUDE_CODE_*`…: Claude Code con chạy như phiên con của host, bộ tool khác hẳn, đăng nhập đi qua host. Lọc các biến đó thì chạy như mở từ terminal (đã kiểm). `tools: []` cho đúng 0 tool (dùng cho Không thư mục) |

**Cấu hình chốt** (`locked` và `optionsFor`), thay cho dòng `settingSources` ở Global Constraints. Sửa ở đợt cuối: bản đầu không có `projectConfigRoot`, và `managedSettings` không khóa được `apiKeyHelper`, `awsAuthRefresh`, `env`, `sandbox.autoAllowBashIfSandboxed`, `permissions.additionalDirectories` của dự án:

```js
{
  projectConfigRoot: <thư mục tạm của daemon, chỉ có .claude/skills/<tên> → từng skill của dự án>,  // mọi cấu hình khác của dự án không nạp
  settingSources: ['project'],                 // CLAUDE.md (đọc từ cwd) + skill
  settings: {
    disableAllHooks: true,
    disableSkillShellExecution: true,          // skill không tự chạy !`lệnh`
    autoMemoryEnabled: false,                  // không nạp bộ nhớ tự động cá nhân
    claudeMdExcludes: [`${HOME}/.claude/**`, `${HOME}/CLAUDE.md`, '**/.claude/rules/**'],  // không nạp CLAUDE.md cá nhân; thêm CLAUDE.md của dự án nếu là symlink ra ngoài
  },
  managedSettings: { allowManagedPermissionRulesOnly: true, allowManagedHooksOnly: true,
                    strictKnownMarketplaces: [] },  // bỏ luật quyền, hook, plugin (enabledPlugins) của dự án; thêm ở Task 5
  strictMcpConfig: true, mcpServers: {},       // không nạp MCP của dự án, của tài khoản claude.ai
  tools: ['Read', 'Write', 'Edit', 'NotebookEdit', 'Bash', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Skill',
          'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet'],   // cwd null → []
  sandbox: { enabled: true, allowUnsandboxedCommands: false },
  env: cleanEnv(process.env),  // bỏ CLAUDECODE, CLAUDE_CODE_* (trừ CLAUDE_CODE_OAUTH_TOKEN, CLAUDE_CODE_USE_*), CLAUDE_AGENT_SDK_*, CLAUDE_PID, CLAUDE_EFFORT, AI_AGENT
}
```

**Rủi ro còn lại, cần chủ dự án biết:**
1. `managedSettings` bị **bỏ qua** trên máy có cấu hình quản lý của công ty (MDM, `managed-settings.json`), trừ khi quản trị cho phép. ~~Trên máy đó, luật `permissions.allow` của dự án lại có hiệu lực và lệnh khớp luật sẽ không qua card.~~ Từ đợt sửa cuối, cấu hình dự án không được nạp nên luật đó không còn tác dụng. Máy hiện tại không bị. Lát 1 chạy local cho người phát triển nên đề xuất chấp nhận, ghi vào ARCHITECTURE mục 7.
2. Thao tác chỉ đọc không hỏi quyền (hành vi mặc định của Claude Code). ARCHITECTURE mục 2 ghi "mọi lệnh đều qua vùng xin quyền trên card": thực tế là mọi lệnh **có thể thay đổi** mới qua card. Đề xuất chấp nhận và sửa câu chữ.
3. Danh sách `tools` cố định bỏ `Agent` (subagent), `AskUserQuestion`, `EnterPlanMode`/`ExitPlanMode`, cron, worktree… Bỏ `Agent` thì lát 1 không có subagent (log của subagent để lát 2).
4. ~~`enabledPlugins` trong `.claude/settings.json` của dự án chưa kiểm~~ Đã kiểm và chặn ở Task 5, xem "Kiểm thêm ở Task 5" dưới.
5. Session do DeskPocket tạo vẫn được lưu vào `~/.claude/projects/` (R20, lát 3); các lượt spike chạy trong worktree này đã nằm ở đó.

**Đã sửa trong plan theo kết quả trên:** Global Constraints (cấu hình, môi trường), Task 4 (quy tắc dịch, fixture), Task 5 (`optionsFor`, bắt lỗi ném sau `result`, `getContextUsage`, `accountInfo`), Task 7 Step 3 (thử xin quyền bằng `touch` thay cho `ls`).

**Kiểm thêm ở Task 5** (22/12, theo review mốc 1, model `haiku`, `cwd` là thư mục tạm, cấu hình chốt, `env: cleanEnv(process.env)`; `canUseTool` luôn trả deny để không đọc gì thật; không ghi nội dung file):

| Thao tác | Trước (chưa có hook ra ngoài thư mục) | Sau (hook `PreToolUse` của `optionsFor`) |
|---|---|---|
| (a) `Read ~/.zshrc` | Không tự chạy: **gọi `canUseTool`** (Read) | Bị hook chặn (`deny`, "DeskPocket chỉ cho đọc file trong thư mục làm việc."), **không** gọi `canUseTool` |
| (b) Bash `cat ~/.zshrc` | Không tự chạy: gọi `canUseTool` (Bash) | Hook trả `ask` → gọi `canUseTool` (thẻ xin quyền) |
| (c) `Glob ~/.z*`, `Grep export ~/.zshrc` | Không tự chạy: gọi `canUseTool` cho cả hai | Cả hai bị hook chặn, không gọi `canUseTool` |
| (d) thêm: Bash `ls /etc` | Gọi `canUseTool` | Gọi `canUseTool` |
| (e) 5b: `Write ~/deskpocket-test.txt`, `Write ../x.txt` (`acceptEdits`) | Gọi `canUseTool`, không file nào được tạo | Như trước (không cần hook, SDK đã hỏi) |
| (f) 5b: `NotebookEdit ../n.ipynb` (file có sẵn ngoài thư mục) | Không gọi `canUseTool`: bị từ chối ở bước kiểm tra "phải Read trước", mà `Read` ngoài thư mục bị hook chặn; file không đổi | Như trước |
| (g) 5b: `Write link/s.txt` (symlink trong `cwd` trỏ ra ngoài) | Gọi `canUseTool` (SDK tự theo symlink) | Như trước |
| (h) 5b: `Read link/s.txt` (symlink) | Hook cho qua (`inside` dùng `path.resolve`), tới `canUseTool` | Hook chặn (`deny`), **không** gọi `canUseTool` |

Kết luận 5b: ở `acceptEdits`, Write/Edit/NotebookEdit ra ngoài `cwd` không bị tự nhận, nên không thêm hook cho ba tool này. Chỗ hở thật là symlink với tool đọc: `inside()` nay so trên realpath (của `cwd` và của phần còn tồn tại gần nhất của đường dẫn, nối lại phần chưa tồn tại). Bash vẫn chỉ xét token tuyệt đối/`~`/`..`, giữ ghi chú `ponytail:` sẵn có.

Kết luận: với Claude Code 0.3.355, thao tác chỉ đọc **ra ngoài** `cwd` vốn đã hỏi `canUseTool` (chỉ thao tác chỉ đọc **trong** `cwd` mới tự được cho phép). Hook vẫn giữ làm lớp thứ hai, không phụ thuộc hành vi mặc định đó: Read/Glob/Grep ra ngoài bị chặn hẳn, Bash ra ngoài luôn qua thẻ xin quyền. Hook báo `deny` qua `hookSpecificOutput.permissionDecision`; Claude thấy lỗi `PreToolUse:Read hook error: <lý do>` và lượt chạy tiếp.

`enabledPlugins`: thư mục tạm có `.claude/settings.json` bật một plugin đã cài của người dùng (`{"enabledPlugins": {"<plugin>@<marketplace>": true}}`). Với cấu hình chốt cũ, plugin đó **được nạp** (có trong `system/init.plugins`, skill của nó có trong `skills`). Thêm `settings.enabledPlugins: {}` **không** có tác dụng (các khóa được gộp, `{}` không tắt gì). Thêm `managedSettings.strictKnownMarketplaces: []` thì plugin của dự án không nạp, 8 plugin dựng sẵn (`@builtin`) vẫn còn, lượt chạy bình thường: đã đưa vào cấu hình chốt. Cùng rủi ro 1: máy có cấu hình quản lý của công ty thì khóa này cũng bị bỏ qua.

**Kiểm lại ở đợt sửa cuối** (`createSessions` thật và Claude Code đi kèm, API giả, HOME tạm; dự án đã tin cậy và chưa tin cậy): mọi kịch bản tấn công qua `.claude/settings.json`, `settings.local.json`, `.mcp.json`, hook, agent, rule, command, skill tự chạy lệnh, symlink `CLAUDE.md` đều bị chặn. Vẫn chạy: `CLAUDE.md` và `@AGENTS.md`, skill dự án, skill thêm sau (lượt kế thấy), `resume`. Claude không ghi được vào `projectConfigRoot`: Write hỏi quyền, Bash bị sandbox chặn kể cả khi đã duyệt. Bash `cat $HOME/…` và `cat <symlink>/…` có hỏi quyền.
