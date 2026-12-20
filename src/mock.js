// Fake backend. Everything here is scripted demo data; the real one (Agent SDK) will implement the
// same two methods and talk to the canvas only through the `desk` API (see docs/UI-SPEC.md).
//
//   backend.ask(text, desk)          user asked a new question from the composer
//   backend.prompt(card, text, desk) user typed into a card (or pressed Commit / Open PR / Deploy)

const sleep = ms => new Promise(r => setTimeout(r, ms));
const STOP = Symbol('card closed');

const TASKS = [
  { card: { ref: 'DEV-142', title: 'Fix login redirect loop', summary: 'OAuth callback làm mất returnTo khi cookie session refresh trên Safari.',
            assignee: { name: 'Minh', color: 'var(--peach)' }, file: 'auth/callback.ts' },
    work: { grep: 'returnTo', edit: 'auth/callback.ts', add: 18, del: 6, files: 2,
            report: { title: 'Fix redirect loop', summary: 'Giữ returnTo qua lần refresh cookie, thêm test cho Safari ITP.' } } },
  { card: { ref: 'DEV-150', title: 'Add CSV export to reports', summary: 'Stream các dòng analytics đã lọc ra CSV chuẩn RFC-4180, có UTF-8 BOM cho Excel.',
            assignee: { name: 'An', color: 'var(--peri)' }, file: 'src/reports/export.ts' },
    work: { grep: 'exportReport', edit: 'csvSerializer.ts', add: 124, del: 8, files: 3,
            report: { title: 'CSV export added', summary: 'Dùng csv-stringify có sẵn, stream không buffer toàn bộ dữ liệu, kèm BOM cho Excel.' } } },
  { card: { ref: 'DEV-153', title: 'Update onboarding copy', summary: 'Làm mới tooltip empty-state và checklist chào mừng cho đợt launch Q4.',
            assignee: { name: 'Huy', color: 'var(--mint)' }, file: 'docs/welcome.md' },
    work: { grep: 'welcome', edit: 'onboarding/copy.json', add: 32, del: 27, files: 2,
            report: { title: 'Onboarding copy updated', summary: 'Cập nhật 14 chuỗi copy, giữ nguyên key i18n, đã soát chính tả.' } } },
];
const DIFF = [
  { k: ' ', t: '@@ -14,9 +14,16 @@' },
  { k: '-', t: "return rows.map(r => Object.values(r).join(','))" },
  { k: '+', t: "import { stringify } from 'csv-stringify'" },
  { k: '+', t: "const BOM = '\\uFEFF'" },
  { k: '+', t: 'const s = stringify({ header: true, quoted_match: /[",\\n]/ })' },
  { k: ' ', t: 'for (const r of rows) {' },
  { k: '+', t: '  s.write(normalize(r))' },
  { k: ' ', t: '}' },
  { k: '+', t: 'return streamWithPrefix(BOM, s)' },
];
const ACTIONS = {
  commit: { label: 'Commit', steps: ['Stage các file thay đổi', 'Viết commit message', 'git commit'], result: t => `a3f9c1e · feat: ${t}` },
  pr:     { label: 'Pull request', steps: ['Push branch', 'Tạo pull request', 'Gắn reviewer'], result: () => 'PR #218 đã mở · chờ review' },
  deploy: { label: 'Deploy', steps: ['Build', 'Chạy test', 'Ship lên staging'], result: () => 'staging.lucky.dev · live ✓' },
};
const kindOf = t => /deploy|ship|lên sóng|staging/i.test(t) ? 'deploy' : /\bpr\b|pull request/i.test(t) ? 'pr' : /commit/i.test(t) ? 'commit' : null;
const work = new WeakMap(); // card → its script

export const backend = {
  async ask(text, desk) {
    const root = desk.root({ text, status: 'working' });
    desk.mood(root, 'think', 'đọc devlog…');
    await sleep(1700);
    if (!desk.alive(root)) return;
    desk.update(root, { status: 'done', count: TASKS.length });
    desk.mood(root, 'done', `tìm thấy ${TASKS.length} việc!`);
    const tasks = [];
    for (const t of TASKS) {
      const c = desk.child(root, { type: 'task', status: 'todo', ...t.card }, { quiet: true });
      work.set(c, t.work); tasks.push(c);
      await sleep(150);
      if (!desk.alive(root)) return;
    }
    desk.focus(root, ...tasks);
    await sleep(2000);
    desk.mood(root, 'idle');
  },

  async prompt(card, text, desk) {
    const kind = kindOf(text);
    try {
      if (card.type === 'task') {
        const rep = desk.children(card).find(k => k.type === 'report');
        if (!rep) return await runTask(card, desk);
        return kind ? await runAction(card, kind, desk) : await revise(rep, text, desk);
      }
      if (card.type === 'report') return kind ? await runAction(card, kind, desk) : await revise(card, text, desk);
    } catch (e) { if (e !== STOP) throw e; }
  },
};

async function step(desk, c, ms) { await sleep(ms); if (!desk.alive(c)) throw STOP; }

async function runTask(c, desk) {
  const w = work.get(c);
  desk.update(c, { status: 'working', logs: [] });
  desk.mood(c, 'type', 'typing!');
  for (const l of [`› Read ${c.file}`, `› Grep "${w.grep}" · 6 kết quả`, `› Edit ${w.edit}  +${w.add} −${w.del}`]) { await step(desk, c, 800); desk.log(c, l); }
  await step(desk, c, 600);
  desk.update(c, { status: 'wait' });
  desk.mood(c, 'wait', 'cần bạn duyệt!');
  const ok = await desk.permission(c, { tool: 'Bash', command: 'npm test' });
  if (!desk.alive(c)) return;
  desk.update(c, { status: 'working' });
  desk.mood(c, 'type', 'chạy test…');
  if (ok) { await step(desk, c, 700); desk.log(c, '› Bash npm test'); await step(desk, c, 1100); desk.log(c, '✓ 42 passed · 0 failed'); }
  else { await step(desk, c, 500); desk.log(c, '✕ Bỏ qua test (bạn đã từ chối)'); }
  await step(desk, c, 700);
  desk.update(c, { status: 'done' });
  desk.mood(c, 'done', 'xong rồi ✨');
  desk.celebrate(c);
  await step(desk, c, 350);
  const rep = desk.child(c, { type: 'report', status: 'done', ...w.report, add: w.add, del: w.del, files: w.files, diff: DIFF, file: w.edit, revisions: [] });
  desk.mood(c, null);
  desk.mood(rep, 'done', 'báo cáo nè!'); // the character hops over to the new card
  await sleep(2200);
  if (desk.alive(rep) && rep.status === 'done') desk.mood(rep, 'idle');
}

async function revise(r, text, desk) {
  desk.update(r, { status: 'working' });
  desk.mood(r, 'type', 'sửa nè…');
  await step(desk, r, 2300);
  const add = 5 + Math.floor(Math.random() * 30), del = Math.floor(Math.random() * 12);
  desk.update(r, { status: 'done', add: r.add + add, del: r.del + del, revisions: [...r.revisions, { n: r.revisions.length + 2, text, add, del }] });
  desk.mood(r, 'done', 'đã cập nhật!');
  desk.celebrate(r);
  await step(desk, r, 2200);
  desk.mood(r, 'idle');
}

async function runAction(from, kind, desk) {
  const A = ACTIONS[kind];
  const a = desk.child(from, { type: 'action', status: 'working', label: A.label, steps: A.steps, step: 0 });
  desk.mood(from, null);
  desk.mood(a, 'type', kind === 'deploy' ? 'build…' : 'đang làm…');
  for (let i = 0; i < A.steps.length; i++) { await step(desk, a, 1000); desk.update(a, { step: i + 1 }); }
  desk.update(a, { status: 'done', result: A.result((from.title || 'update').toLowerCase()) });
  desk.mood(a, 'done', kind === 'deploy' ? 'lên sóng! 🚀' : 'xong ✨');
  desk.celebrate(a);
  await step(desk, a, 2400);
  desk.mood(a, 'idle');
}
