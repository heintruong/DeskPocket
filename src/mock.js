// Fake backend. Everything here is scripted demo data; the real one (Agent SDK) will implement the same
// methods and talk to the canvas only through the `desk` API (see docs/UI-SPEC.md §5–6).
//
//   backend.ask(text, desk, cfg)          user asked a new question from the composer
//   backend.prompt(card, text, desk, cfg) user typed into a card, or pressed a suggested next step
//   backend.stop(card, desk)              user pressed Stop
//   backend.retry(card, desk, cfg)        user pressed Retry on a card in error
//   backend.commands / backend.files      what the `/` and `@` menus list (data only)
//   backend.samples                       ready-made questions the composer offers (data only; the mock lists one per scenario)
// cfg = { model, mode, effort, files, images }. Scenario picked from the words: devlog · plan · mockup · doc · files · plain Q&A.

const sleep = ms => new Promise(r => setTimeout(r, ms));
const STOP = Symbol('card closed or stopped');
// diff lines as text: first char is the kind ('+', '-', ' '), the rest after one space is the code
const D = s => s.split('\n').map(l => ({ k: l[0], t: l.slice(2) }));

const TASKS = [
  { card: { ref: 'DEV-142', title: 'Fix login redirect loop', summary: 'OAuth callback làm mất returnTo khi cookie session refresh trên Safari.',
            assignee: { name: 'Minh', color: 'peach' }, file: 'auth/callback.ts' },
    work: { grep: 'returnTo', diff: D(`  @@ -31,7 +31,12 @@
- const returnTo = req.cookies.returnTo
+ // Safari ITP refreshes the session cookie mid-flow: carry returnTo in OAuth state
+ const returnTo = decodeState(req.query.state).returnTo
+   ?? req.cookies.returnTo
+   ?? '/'
  if (!isSafeRedirect(returnTo)) return res.redirect('/')
- res.clearCookie('returnTo')
+ res.clearCookie('returnTo', { sameSite: 'lax' })
  return res.redirect(returnTo)`), edit: 'auth/callback.ts', add: 18, del: 6, files: 2,
            more: [{ path: 'auth/callback.test.ts', status: 'added', add: 13, del: 0 }],
            report: { title: 'Fix redirect loop', summary: 'Giữ returnTo qua lần refresh cookie, thêm test cho Safari ITP.' } } },
  { card: { ref: 'DEV-150', title: 'Add CSV export to reports', summary: 'Stream các dòng analytics đã lọc ra CSV chuẩn RFC-4180, có UTF-8 BOM cho Excel.',
            assignee: { name: 'An', color: 'peri' }, file: 'src/reports/export.ts' },
    work: { grep: 'exportReport', diff: D(`  @@ -14,9 +14,16 @@
- return rows.map(r => Object.values(r).join(','))
+ import { stringify } from 'csv-stringify'
+ const BOM = '\\uFEFF'
+ const s = stringify({ header: true, quoted_match: /[",\\n]/ })
  for (const r of rows) {
+   s.write(normalize(r))
  }
+ return streamWithPrefix(BOM, s)`), edit: 'csvSerializer.ts', add: 124, del: 8, files: 3,
            more: [{ path: 'src/reports/export.ts', status: 'modified', add: 61, del: 6 }, { path: 'src/reports/export.test.ts', status: 'added', add: 56, del: 0 }],
            report: { title: 'CSV export added', summary: 'Dùng csv-stringify có sẵn, stream không buffer toàn bộ dữ liệu, kèm BOM cho Excel.' } } },
  { card: { ref: 'DEV-153', title: 'Update onboarding copy', summary: 'Làm mới tooltip empty-state và checklist chào mừng cho đợt launch Q4.',
            file: 'docs/welcome.md' }, // nobody assigned: a task card does not need an owner
    work: { grep: 'welcome', diff: D(`  @@ -3,6 +3,6 @@
-   "empty.title": "No data yet",
+   "empty.title": "Bắt đầu với dự án đầu tiên",
-   "empty.body": "Create something to get started.",
+   "empty.body": "Tạo dự án, mời đồng đội, xong trong 2 phút.",
    "checklist.title": "Welcome!",
-   "checklist.step1": "Set up profile",
+   "checklist.step1": "Hoàn thiện hồ sơ",`), edit: 'onboarding/copy.json', add: 32, del: 27, files: 2,
            more: [{ path: 'onboarding/copy.en.json', status: 'modified', add: 30, del: 25 }],
            report: { title: 'Onboarding copy updated', summary: 'Cập nhật 14 chuỗi copy, giữ nguyên key i18n, đã soát chính tả.' } } },
];
// what a refined question can still turn up; a task already found for this question is never created again
const MORE = [
  { card: { ref: 'DEV-158', title: 'Rate-limit password reset', summary: 'Chặn spam email reset: tối đa 3 lần mỗi giờ cho một tài khoản.',
            assignee: { name: 'Minh', color: 'peach' }, file: 'auth/reset.ts' },
    work: { grep: 'sendResetEmail', diff: D(`  @@ -8,4 +8,11 @@
  export async function requestReset(email) {
+   const n = await counter.hit(\`reset:\${email}\`, { windowSec: 3600 })
+   if (n > 3) throw new HttpError(429, { retryAfter: counter.ttl(\`reset:\${email}\`) })
    const user = await findUser(email)
    await sendResetEmail(user)`), edit: 'auth/reset.ts', add: 41, del: 3, files: 2,
            more: [{ path: 'auth/reset.test.ts', status: 'added', add: 34, del: 0 }],
            report: { title: 'Reset rate-limited', summary: 'Thêm bộ đếm theo tài khoản, trả 429 kèm thời gian chờ, có test.' } } },
  { card: { ref: 'DEV-161', title: 'Dark mode cho email', summary: 'Template email bị trắng xoá trên Apple Mail chế độ tối.',
            assignee: { name: 'Huy', color: 'mint' }, file: 'emails/base.mjml' },
    work: { grep: 'prefers-color-scheme', diff: D(`  @@ -12,3 +12,8 @@
  <mj-attributes>
+   <mj-style>
+     @media (prefers-color-scheme: dark) { .bg { background: #1c1b22 !important } }
+   </mj-style>
-   <mj-image src="logo-white-bg.png" />
+   <mj-image src="logo-transparent.png" />`), edit: 'emails/base.mjml', add: 27, del: 9, files: 1,
            report: { title: 'Email dark mode', summary: 'Thêm màu cho chế độ tối, logo có nền trong suốt.' } } },
  { card: { ref: 'DEV-164', title: 'Flaky test checkout', summary: 'Test thanh toán fail ngẫu nhiên trên CI do chờ webhook.',
            assignee: { name: 'An', color: 'peri' }, file: 'tests/checkout.spec.ts' },
    work: { grep: 'waitForWebhook', diff: D(`  @@ -40,6 +40,4 @@
    await page.click('#pay')
-   await page.waitForTimeout(3000)
-   // webhook usually arrived by now
-   expect(await order.status()).toBe('paid')
+   await waitForWebhook('payment.succeeded', { timeout: 15000 })
+   await expect.poll(() => order.status()).toBe('paid')`), edit: 'tests/checkout.spec.ts', add: 12, del: 15, files: 1,
            report: { title: 'Checkout test ổn định', summary: 'Thay sleep cố định bằng chờ sự kiện, chạy 50 lần không fail.' } } },
];
const ACTIONS = {
  commit: { label: 'Commit', steps: ['Stage các file thay đổi', 'Viết commit message', 'git commit'], result: t => `a3f9c1e · feat: ${t}` },
  pr:     { label: 'Pull request', steps: ['Push branch', 'Tạo pull request', 'Gắn reviewer'], result: () => 'PR #218 đã mở · chờ review' },
  deploy: { label: 'Deploy', steps: ['Build', 'Chạy test', 'Ship lên staging'], result: () => 'staging.example.dev · live ✓' },
};
const kindOf = t => /deploy|ship|lên sóng|staging/i.test(t) ? 'deploy' : /\bpr\b|pull request/i.test(t) ? 'pr' : /commit/i.test(t) ? 'commit' : null;
const work = new WeakMap();   // task card → its script data
const found = new WeakMap();  // devlog root → refs of every task it ever produced
const stopped = new WeakSet(); // cards the user pressed Stop on
const current = new WeakMap(); // card → token of the script running on it; a newer run supersedes the old one
const again = new WeakMap();  // card in error → how to run it again (Retry)

const pick = (text, cfg) =>
  /devlog|ticket|việc của tôi|\btask/i.test(text) ? 'devlog'
  : cfg?.mode === 'plan' || /kế hoạch|\bplan\b/i.test(text) ? 'plan'
  : /mockup|html|trang web|landing/i.test(text) ? 'mockup'
  : /tài liệu|viết doc|readme|hướng dẫn/i.test(text) ? 'doc'
  : /tạo|dời|di chuyển|sửa|đổi tên|\bmove\b|rename/i.test(text) ? 'files'
  : 'chat';
const short = t => { t = t.replace(/\s+/g, ' ').trim(); return (t[0]?.toUpperCase() + t.slice(1)).slice(0, 46) + (t.length > 46 ? '…' : ''); };

export const backend = {
  commands: [{ name: '/review', hint: 'Review thay đổi hiện tại' }, { name: '/security-review', hint: 'Soát lỗi bảo mật' }, { name: '/init', hint: 'Viết CLAUDE.md cho repo' }],
  samples: [
    { label: 'Hỏi đáp', text: 'nên làm canvas hay sidebar? phân tích giúp' },
    { label: 'Kế hoạch', text: 'lên kế hoạch dời file ghi chú vào desk/' },
    { label: 'Sửa nhiều file', text: 'tạo thư mục desk/ và dời các file ghi chú vào đó' },
    { label: 'Tài liệu', text: 'viết tài liệu hướng dẫn cho người mới' },
    { label: 'Mockup HTML', text: 'dựng mockup trang giới thiệu' },
    { label: 'Việc devlog', text: 'xem devlog, việc của tôi hôm nay' },
  ],
  folders: ['~/Projects/deskpocket', '~/Projects/website', '~/Documents/ghi-chu'], // recent work folders for the composer (mock)
  files: ['README.md', 'AGENTS.md', 'docs/UI-SPEC.md', 'docs/THEMES.md', 'docs/CHARACTERS.md', 'src/app.js', 'src/mock.js', 'src/life.js', 'src/controls.js', 'index.html'],

  async ask(text, desk, cfg) {
    const kind = pick(text, cfg);
    if (kind === 'devlog') return devlog(text, desk);
    const root = desk.root({ text, status: 'working', busy: 'đang nghĩ…' });
    return play(root, desk, async () => {
      desk.mood(root, 'think', 'để xem nào…');
      await step(desk, root, 900);
      desk.update(root, { status: 'done', busy: null, meta: 'đã trả lời' });
      desk.mood(root, null);
      reply(root, kind, text, desk, cfg);
    });
  },

  async prompt(card, text, desk, cfg) {
    if (card.type === 'root') return found.has(card) ? play(card, desk, () => refine(card, text, desk)) : reply(card, pick(text, cfg), text, desk, cfg); // a new branch
    if (card.type === 'reply') { desk.mood(card, null); return reply(card, pick(text, cfg), text, desk, cfg); }
    const kind = kindOf(text);
    if (card.type === 'task') {
      const rep = desk.children(card).find(k => k.type === 'report');
      if (!rep) return play(card, desk, () => runTask(card, desk));
      return kind ? play(card, desk, () => runAction(card, kind, desk)) : play(rep, desk, () => revise(rep, text, desk));
    }
    if (card.type === 'report') return play(card, desk, () => kind ? runAction(card, kind, desk) : revise(card, text, desk));
  },

  stop(card) { stopped.add(card); },
  retry(card, desk) { const f = again.get(card); if (f) play(card, desk, f); },
};

// Run a script on a card. Closing the card ends it quietly; Stop ends it with a "stopped" line.
// One script per card: starting a new one quietly ends the old one (its next step throws).
async function play(c, desk, f) {
  const token = {}; current.set(c, token); stopped.delete(c);
  try { await f(token); } catch (e) {
    if (e !== STOP) throw e;
    if (current.get(c) === token && desk.alive(c) && stopped.has(c)) { desk.update(c, { status: 'done', busy: null }); desk.log(c, '✕ Đã dừng'); desk.mood(c, null); }
  }
  if (current.get(c) === token) { current.delete(c); stopped.delete(c); }
}
const check = (desk, c) => { if (!desk.alive(c) || stopped.has(c)) throw STOP; };
async function step(desk, c, ms) { const t = current.get(c); await sleep(ms); if (current.get(c) !== t) throw STOP; check(desk, c); }

// A reply card under `from`, running one scenario.
function reply(from, kind, text, desk, cfg) {
  const r = desk.child(from, { type: 'reply', status: 'working', busy: 'đang đọc…', title: short(text) });
  if (!r) return;
  const f = { plan: () => plan(r, text, desk), files: () => files(r, desk, cfg?.mode), doc: () => doc(r, desk), mockup: () => mockup(r, desk), chat: () => chat(r, text, desk) }[kind === 'devlog' ? 'chat' : kind];
  return play(r, desk, f);
}

async function chat(r, text, desk) {
  desk.mood(r, 'think', 'đọc nè…');
  for (const l of ['› Read README.md', '› Glob docs/**/*.md · 4 file']) { await step(desk, r, 700); desk.log(r, l); }
  let choice = null;
  if (/phân tích|ý tưởng|so sánh|\bnên\b|hướng/i.test(text)) { // an idea to weigh: ask which way before writing
    desk.mood(r, 'wait', 'hỏi bạn nè!');
    choice = await desk.choose(r, { question: 'Bạn ưu tiên hướng nào?', options: [
      { label: 'Canvas + card', hint: 'thấy được nhiều mạch việc song song' },
      { label: 'Sidebar session', hint: 'quen thuộc, ít khác biệt' },
      { label: 'Kanban', hint: 'nghiêng về quản lý task' }] });
    check(desk, r);
  }
  desk.update(r, { busy: 'đang viết…' });
  desk.mood(r, 'type', 'viết nè…');
  await step(desk, r, 600); desk.log(r, '› Read docs/UI-SPEC.md');
  await step(desk, r, 600);
  const pickd = choice || 'Canvas + card';
  const body = `## Tóm tắt\nĐi theo hướng **${pickd}**.\n\n## Vì sao\n- Thấy được nhiều mạch làm việc cùng lúc\n- Mỗi card là một bước, nối với nhau thành cây\n- Quyết định nằm ngay trên card, không lạc trong khung chat\n\n## Rủi ro\n1. Cây dài khi việc nhiều\n2. Cần cách quay lại card cũ nhanh\n\n## Bước tiếp\nLên kế hoạch chi tiết cho \`src/app.js\` và \`src/mock.js\`.`;
  for (const w of body.match(/\S+\s*/g)) { await step(desk, r, 40); desk.stream(r, w); } // the answer comes word by word, like a real stream
  desk.update(r, {
    status: 'done', busy: null, body,
    summary: `Đề xuất đi theo hướng ${pickd}: hợp với làm nhiều việc cùng lúc. Rủi ro chính là bàn dài khi việc nhiều.`,
    next: { ask: 'Lên kế hoạch luôn?', actions: [{ label: 'Lên kế hoạch', prompt: 'lên kế hoạch cho hướng này' }] },
  });
  desk.mood(r, 'done', 'xong ✨');
  desk.celebrate(r);
  await step(desk, r, 2200);
  desk.mood(r, 'idle');
}

// A document in two versions: shows artifacts, versions and compare (desk.attach with the same id)
const ONBOARD = v => `# Bắt đầu với DeskPocket

## Chạy app
1. \`python3 scripts/serve.py\`
2. Mở http://localhost:5180

## Làm việc
- Bấm **Hỏi Claude** (phím N) để mở một câu hỏi
- Mỗi câu trả lời là một card, nối với card trước
- Việc cần bạn hiện ở dải **Việc của bạn** (phím G)
${v > 1 ? '- Bôi đen một đoạn trong kết quả để hỏi riêng về đoạn đó\n' : ''}
## Kiểm tra
\`node scripts/check.mjs\`${v > 1 ? '\n\n## Gặp lỗi?\nXem console của trình duyệt trước, rồi chạy lại \`check.mjs\`.' : ''}`;
async function doc(r, desk) {
  const art = v => ({ id: 'onboarding', kind: 'md', title: 'Hướng dẫn bắt đầu', path: 'docs/onboarding.md', content: ONBOARD(v) });
  desk.mood(r, 'think', 'đọc nè…');
  for (const l of ['› Read README.md', '› Read AGENTS.md']) { await step(desk, r, 700); desk.log(r, l); }
  desk.update(r, { busy: 'đang viết…' }); desk.mood(r, 'type', 'viết nè…');
  await step(desk, r, 900); desk.log(r, '› Write docs/onboarding.md'); desk.attach(r, art(1));
  await step(desk, r, 1500); desk.log(r, '› Edit docs/onboarding.md · thêm mục lỗi'); desk.attach(r, art(2));
  await step(desk, r, 500);
  desk.update(r, { status: 'done', busy: null, summary: 'Đã viết docs/onboarding.md: chạy app, làm việc trên bàn, kiểm tra và khi gặp lỗi.',
    next: { ask: 'Thêm gì nữa?', actions: [{ label: 'Viết bản tiếng Anh', prompt: 'viết bản tiếng Anh của tài liệu' }] } });
  desk.mood(r, 'done', 'xong ✨'); desk.celebrate(r);
  await step(desk, r, 2200); desk.mood(r, 'idle');
}

// A small page with a script: shows an HTML artifact running in the sandbox. Its colors are the page's own, not the desk's.
const MOCKUP = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>
body{font:15px/1.5 system-ui,sans-serif;margin:0;background:#f6f3ff;color:#2a2540}
.hero{padding:44px 32px 28px;text-align:center}h1{font-size:30px;margin:0 0 8px}p{color:#6a6385;margin:0 0 18px}
button{font:inherit;font-weight:600;padding:10px 22px;border:0;border-radius:999px;background:#7c6cf0;color:#fff;cursor:pointer}
.row{display:flex;gap:12px;justify-content:center;padding:0 32px 40px}.c{background:#fff;border-radius:14px;padding:16px;width:170px;box-shadow:0 2px 10px #0001}
</style></head><body>
<div class="hero"><h1>Bàn làm việc của bạn</h1><p>Mỗi việc là một card. Claude làm, bạn duyệt.</p><button id="b">Thử ngay</button><p id="n" style="margin-top:12px"></p></div>
<div class="row"><div class="c"><b>Hỏi</b><br>Một câu hỏi, một card.</div><div class="c"><b>Duyệt</b><br>Quyền và kế hoạch ngay trên card.</div><div class="c"><b>Xong</b><br>Kết quả, diff, bước tiếp.</div></div>
<script>let k=0;b.onclick=()=>{n.textContent='Đã bấm '+(++k)+' lần'}</script></body></html>`;
async function mockup(r, desk) {
  desk.mood(r, 'think', 'phác nè…');
  for (const l of ['› Read docs/UI-SPEC.md', '› Read assets/icon.svg']) { await step(desk, r, 700); desk.log(r, l); }
  desk.update(r, { busy: 'đang dựng trang…' }); desk.mood(r, 'type', 'dựng nè…');
  await step(desk, r, 1200); desk.log(r, '› Write mockup/landing.html');
  desk.attach(r, { id: 'landing', kind: 'html', title: 'Trang giới thiệu', path: 'mockup/landing.html', content: MOCKUP });
  desk.update(r, { status: 'done', busy: null, summary: 'Đã dựng mockup trang giới thiệu: tiêu đề, nút "Thử ngay" và ba thẻ tính năng.',
    next: { ask: 'Chỉnh tiếp?', actions: [{ label: 'Thêm phần bảng giá', prompt: 'thêm phần bảng giá vào mockup' }] } });
  desk.mood(r, 'done', 'xong ✨'); desk.celebrate(r);
  await step(desk, r, 2200); desk.mood(r, 'idle');
}

const PLAN = (n, note) => `## Kế hoạch${n > 1 ? ` (bản #${n})` : ''}\n1. Thêm loại card \`reply\` vào \`src/app.js\`\n2. Đưa xin quyền lên ngay trên card\n3. Viết kịch bản mock cho hỏi đáp thường\n${n > 1 ? `4. Theo góp ý: ${note}\n` : ''}\n**Không đụng:** theme, nhân vật.`;
async function plan(r, text, desk) {
  desk.update(r, { busy: 'lên kế hoạch…', title: /kế hoạch|plan/i.test(text) ? 'Kế hoạch' : 'Kế hoạch: ' + short(text) });
  desk.mood(r, 'think', 'nghĩ nè…');
  for (const l of ['› Read src/app.js', '› Grep "desk." · 18 kết quả']) { await step(desk, r, 700); desk.log(r, l); }
  let n = 1, note = '';
  for (;;) {
    desk.mood(r, 'wait', 'duyệt giúp nha!');
    const res = await desk.approve(r, { plan: PLAN(n, note) });
    check(desk, r);
    if (res.ok) { desk.update(r, { summary: 'Kế hoạch đã duyệt, đang làm.' }); return files(r, desk, res.mode); }
    if (!res.note) return; // cancelled
    n++; note = res.note;
    desk.update(r, { busy: 'sửa kế hoạch…' }); desk.mood(r, 'type', 'sửa nè…');
    await step(desk, r, 1200); desk.log(r, `↻ Bản #${n}`);
  }
}

async function files(r, desk, mode) {
  const todos = [{ t: 'Tìm file liên quan', done: false }, { t: 'Tạo thư mục desk/', done: false }, { t: 'Dời file và session chat', done: false }];
  const tick = i => { todos[i].done = true; desk.update(r, { todos: [...todos] }); };
  desk.update(r, { status: 'working', busy: 'đang làm…', summary: r.summary || 'Tạo thư mục desk/ và dời các file liên quan vào đó.', todos: [...todos] });
  desk.mood(r, 'type', 'làm nè!');
  await step(desk, r, 800); desk.log(r, '› Glob **/*desk* · 6 file'); tick(0);
  await step(desk, r, 600);
  const cmd = 'mkdir -p desk && git mv notes/desk*.md sessions/desk-*.jsonl desk/';
  if (mode !== 'edits' && mode !== 'bypass') { // auto-accept and bypass skip the question
    desk.mood(r, 'wait', 'cần bạn duyệt!');
    const ok = await desk.permission(r, { tool: 'Bash', command: cmd });
    check(desk, r);
    if (!ok) {
      again.set(r, () => files(r, desk, 'ask'));
      desk.update(r, { status: 'error', busy: null, error: 'Không dời được file: bạn đã từ chối lệnh.' });
      desk.mood(r, null);
      return;
    }
  }
  desk.mood(r, 'type', 'dời nè…');
  await step(desk, r, 700); desk.log(r, '› Bash mkdir -p desk'); tick(1);
  await step(desk, r, 900); desk.log(r, '› Bash git mv … · 6 file'); tick(2);
  await step(desk, r, 500);
  desk.update(r, { status: 'done', busy: null, summary: 'Đã tạo desk/ và dời 6 file cùng session chat vào đó.' });
  desk.mood(r, 'done', 'xong rồi ✨');
  desk.celebrate(r);
  await step(desk, r, 350);
  const rep = desk.child(r, { type: 'report', status: 'done', title: 'Dời 6 file vào desk/', summary: 'Đổi chỗ 6 file, sửa 2 đường dẫn import.', add: 2, del: 2, files: 6, revisions: [],
    changes: [
      { path: 'desk/desk-idea.md', from: 'notes/desk-idea.md', status: 'renamed' },
      { path: 'desk/desk-plan.md', from: 'notes/desk-plan.md', status: 'renamed' },
      { path: 'desk/sessions/desk-01.jsonl', from: 'sessions/desk-01.jsonl', status: 'renamed' },
      { path: 'desk/sessions/desk-02.jsonl', from: 'sessions/desk-02.jsonl', status: 'renamed' },
      { path: 'src/app.js', status: 'modified', lines: D(`  @@ -2,4 +2,4 @@
  import { render } from './render.js'
- import plan from '../notes/desk-plan.md'
+ import plan from '../desk/desk-plan.md'
  import { mount } from './sprite.js'`) },
      { path: 'README.md', status: 'modified', lines: D(`  @@ -18,3 +18,3 @@
  ## Ghi chú
- Ý tưởng ban đầu: [notes/desk-idea.md](notes/desk-idea.md)
+ Ý tưởng ban đầu: [desk/desk-idea.md](desk/desk-idea.md)`) },
    ],
    next: { ask: 'Commit thay đổi này?', actions: [{ label: 'Commit' }, { label: 'Mở PR', prompt: 'mở PR' }] } });
  desk.mood(r, null);
  desk.mood(rep, 'done', 'báo cáo nè!');
  await sleep(2200);
  if (desk.alive(rep) && rep.status === 'done') desk.mood(rep, 'idle');
}

/* ---- devlog: one scenario among others ---- */
function devlog(text, desk) {
  const root = desk.root({ text, status: 'working', busy: 'đọc devlog…', revisions: [] });
  found.set(root, new Set(TASKS.map(t => t.card.ref)));
  return play(root, desk, () => listTasks(root, desk));
}
async function listTasks(root, desk) {
  desk.mood(root, 'think', 'đọc devlog…');
  for (const l of ['› Read devlog · 24 mục', '› Lọc việc giao cho bạn', `✓ Tìm thấy ${TASKS.length} việc`]) { await step(desk, root, 560); desk.log(root, l); }
  desk.update(root, { status: 'done', busy: null, count: TASKS.length });
  desk.mood(root, 'done', `tìm thấy ${TASKS.length} việc!`);
  const tasks = [];
  for (const t of TASKS) {
    const c = desk.child(root, { type: 'task', status: 'todo', ...t.card }, { quiet: true });
    if (!c) return;
    work.set(c, t.work); tasks.push(c);
    await step(desk, root, 150);
  }
  desk.focus(root, ...tasks);
  await step(desk, root, 2000);
  desk.mood(root, 'idle');
}

async function runTask(c, desk) {
  const w = work.get(c);
  desk.update(c, { status: 'working', logs: [] });
  desk.mood(c, 'type', 'typing!');
  for (const l of [`› Read ${c.file}`, `› Grep "${w.grep}" · 6 kết quả`]) { await step(desk, c, 800); desk.log(c, l); }
  const side = k => ({ text: w.diff.filter(l => (l.k === ' ' && !l.t.startsWith('@@')) || l.k === k).map(l => l.t).join('\n'), more: 0 });
  const auto = ['edits', 'bypass'].includes(c.cfg?.mode); // these modes edit without asking
  if (!auto) desk.mood(c, 'wait', 'cần bạn duyệt!');
  const edit = auto || await desk.permission(c, { tool: 'Edit', command: w.edit, change: { old: side('-'), new: side('+') } });
  check(desk, c);
  if (!edit) { again.set(c, () => runTask(c, desk)); desk.update(c, { status: 'error', error: 'Chưa sửa được file: bạn đã từ chối.' }); desk.mood(c, null); return; }
  desk.mood(c, 'type', 'typing!');
  desk.log(c, `› Edit ${w.edit}  +${w.add} −${w.del}`);
  await step(desk, c, 600);
  desk.mood(c, 'wait', 'cần bạn duyệt!');
  const ok = await desk.permission(c, { tool: 'Bash', command: 'npm test' });
  check(desk, c);
  desk.mood(c, 'type', 'chạy test…');
  if (ok) { await step(desk, c, 700); desk.log(c, '› Bash npm test'); await step(desk, c, 1100); desk.log(c, '✓ 42 passed · 0 failed'); }
  else { await step(desk, c, 500); desk.log(c, '✕ Bỏ qua test (bạn đã từ chối)'); }
  await step(desk, c, 700);
  desk.update(c, { status: 'done' });
  desk.mood(c, 'done', 'xong rồi ✨');
  desk.celebrate(c);
  await step(desk, c, 350);
  const rep = desk.child(c, { type: 'report', status: 'done', ...w.report, add: w.add, del: w.del, files: w.files, changes: [{ path: w.edit, status: 'modified', lines: w.diff }, ...(w.more || [])], revisions: [],
    next: { ask: 'Commit thay đổi này?', actions: [{ label: 'Commit' }, { label: 'Mở PR', prompt: 'mở PR' }] } });
  desk.mood(c, null);
  desk.mood(rep, 'done', 'báo cáo nè!'); // the character hops over to the new card
  await sleep(2200);
  if (desk.alive(rep) && rep.status === 'done') desk.mood(rep, 'idle');
}

// The user refined the devlog question: keep the original, add a revision, append new tasks under the list.
// ponytail: mock picks the next 2 unseen tasks from MORE; a real backend decides from the refined question.
async function refine(root, text, desk) {
  const seen = found.get(root) || new Set();
  desk.update(root, { status: 'working', busy: 'lọc lại…' });
  desk.mood(root, 'think', 'lọc lại…');
  for (const l of [`› Đọc lại devlog theo: "${text}"`, '› So với danh sách đã có']) { await step(desk, root, 700); desk.log(root, l); }
  const fresh = MORE.filter(t => !seen.has(t.card.ref)).slice(0, 2);
  await step(desk, root, 500);
  desk.log(root, fresh.length ? `✓ Thêm ${fresh.length} việc mới` : '✓ Không có việc mới');
  const added = [];
  for (const t of fresh) {
    seen.add(t.card.ref);
    const c = desk.child(root, { type: 'task', status: 'todo', ...t.card }, { quiet: true });
    work.set(c, t.work); added.push(c);
    await step(desk, root, 150);
  }
  desk.update(root, { status: 'done', busy: null, count: root.count + added.length, revisions: [...(root.revisions || []), { n: (root.revisions?.length || 0) + 1, text, added: added.length }] });
  desk.mood(root, 'done', added.length ? `thêm ${added.length} việc!` : 'không có việc mới');
  if (added.length) { desk.celebrate(root); desk.focus(root, ...added); }
  await step(desk, root, 2200);
  desk.mood(root, 'idle');
}

async function revise(r, text, desk) {
  desk.update(r, { status: 'working' });
  desk.mood(r, 'type', 'sửa nè…');
  await step(desk, r, 2300);
  const add = 5 + Math.floor(Math.random() * 30), del = Math.floor(Math.random() * 12);
  desk.update(r, { status: 'done', add: r.add + add, del: r.del + del, revisions: [...r.revisions, { n: r.revisions.length + 2, text, add, del }],
    next: { ask: 'Commit bản sửa này?', actions: [{ label: 'Commit' }] } });
  desk.mood(r, 'done', 'đã cập nhật!');
  desk.celebrate(r);
  await step(desk, r, 2200);
  desk.mood(r, 'idle');
}

// commit / PR / deploy: the steps run on the card that asked for them, then Claude suggests what could come next
async function runAction(from, kind, desk) {
  const A = ACTIONS[kind];
  const run = desk.run(from, { label: A.label, steps: A.steps });
  if (!run) return;
  desk.mood(from, 'type', kind === 'deploy' ? 'build…' : 'đang làm…');
  for (let i = 0; i < A.steps.length; i++) { await step(desk, from, 1000); run.step(i + 1); }
  run.done(A.result((from.title || 'update').toLowerCase()));
  desk.update(from, { next: kind === 'commit' ? { ask: 'Deploy lên staging?', actions: [{ label: 'Deploy' }, { label: 'Mở PR', prompt: 'mở PR' }] } : null });
  desk.mood(from, 'done', kind === 'deploy' ? 'lên sóng! 🚀' : 'xong ✨');
  desk.celebrate(from);
  await step(desk, from, 2400);
  desk.mood(from, 'idle');
}
