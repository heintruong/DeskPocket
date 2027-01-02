// Fake backend. Everything here is scripted demo data; the real one (src/bridge.js) has the same methods and talks to
// the canvas only through the `desk` API (see docs/UI-SPEC.md §5–6).
//
//   backend.upload(file, on, tick)             a file attached for the desk `on` → {id, kind, size}; tick(0…1) for a big one; ask, prompt, retry take `atts` last
//   backend.ask(text, desk, cfg, on, atts)     user asked a new question from the composer: a new card on the desk (account) `on`
//   backend.prompt(card, text, desk, cfg, id, atts)  user typed into a card (busy or not), or pressed a suggested next step
//   backend.split(card, {turn, items}, desk)   user branched from a turn (items empty), or made cards out of rows of a list
//   backend.stop(card, desk)                   user pressed Stop
//   backend.retry(card, desk, cfg, atts)       user pressed Retry on a card in error
//   backend.pick(card, p)                      user changed the model, mode or effort chip of a card (`p`: just what changed): keep it. Rejected: the chip goes back
//   backend.commands / backend.files           what the `/` and `@` menus list (data only)
//   backend.desks / backend.folders(desk)      the accounts (one tab and one desk each) and each desk's recent folders
//   backend.close / backend.closed             a closed branch is kept, listed, opened again or forgotten (the daemon does it with files)
//   backend.terminal.list(on) / open(on, session, cfg, desk)   Claude Code sessions, and one of them split off into a card
//   backend.made(card, path, at)               where to load a file the card made (null: nowhere)
//   backend.reveal(card, path)                 show that file in the machine's file manager
//   backend.remote                             other devices on this desk: the networks, the switch, pairing, the list
//   backend.owns                               every copy of a repo on this machine, and the old versions kept for it: list, delete, show in the file manager
//   backend.bring(card, stop, desk)            what a card made in its copy of the repo goes into your folder; stop: do not wait for it any more. The result is `card.bring`
//   backend.samples                            ready-made questions the composer offers (data only; one per scenario)
// cfg = { model, mode, effort, files }. Every scenario runs inside one card, one turn per question. It is picked from
// the words: commit/PR/deploy · DEV-… · devlog · plan · mockup · doc · tidy (a long list of steps) · files · pictures and video · plain Q&A.

import { MAX_FILE, MAX_OTHER, MAX_DEVICES, fileKind, uuid, COMPACT } from './wire.js';
import { SAY, thumbOf } from './attach.js';
import { pack, readCard, revive, worth } from './record.js';
import { branchTexts } from './find.js';
import { ownCommand } from './turns.js';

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
const ACTIONS = {
  commit: { label: 'Commit', steps: ['Stage các file thay đổi', 'Viết commit message', 'git commit'], result: 'a3f9c1e · đã commit' },
  pr:     { label: 'Pull request', steps: ['Push branch', 'Tạo pull request', 'Gắn reviewer'], result: 'PR #218 đã mở · chờ review' },
  deploy: { label: 'Deploy', steps: ['Build', 'Chạy test', 'Ship lên staging'], result: 'staging.example.dev · live ✓' },
};
const COMMIT = { ask: 'Commit thay đổi này?', actions: [{ label: 'Commit' }, { label: 'Mở PR', prompt: 'mở PR' }] };

const pick = (text, cfg) => COMPACT.test(text) ? 'compact' : /bị treo|treo mãi|chạy lâu/i.test(text) ? 'hung' :
  /dịch vụ khác/i.test(text) ? 'outside' : /trình duyệt/i.test(text) ? 'browser' : /deploy|ship|lên sóng|staging/i.test(text) ? 'deploy' : /\bpr\b|pull request/i.test(text) ? 'pr' : /commit/i.test(text) ? 'commit'
  : /DEV-\d+/i.test(text) ? 'task'
  : /\bmcp\b/i.test(text) ? 'mcp'
  : /biểu đồ|video|âm thanh/i.test(text) ? 'media'
  : /jira|devlog|ticket|việc của tôi|\btask/i.test(text) ? 'devlog'
  : cfg?.mode === 'plan' || /kế hoạch|\bplan\b/i.test(text) ? 'plan'
  : /mockup|html|trang web|landing/i.test(text) ? 'mockup'
  : /tài liệu|viết doc|readme|hướng dẫn/i.test(text) ? 'doc'
  : /dọn/i.test(text) ? 'tidy'
  : /tạo|dời|di chuyển|sửa|đổi tên|\bmove\b|rename/i.test(text) ? 'files'
  : 'chat';
const short = t => { t = t.replace(/\s+/g, ' ').trim(); return (t[0]?.toUpperCase() + t.slice(1)).slice(0, 46) + (t.length > 46 ? '…' : ''); };

const queues = new WeakMap(); // card → what the user said and Claude has not read yet: [{id, text, cfg}]
const running = new WeakMap(); // card → token of the run on it; Stop takes it away
const seeds = new WeakMap(); // card made from a row → the work itself, sent in front of the first text
const halted = new WeakMap(); // card stopped half way → {it, kind, n, said}: where "tiếp tục" picks the scenario up again
const lastSaid = new WeakMap(); // card → its last {id, text, cfg} (Retry)

/* ---- accounts: one tab, one desk each. Same shape and refusals as the daemon (src/wire.js, daemon/accounts.js); all in memory ---- */
const MODELS = [['opus', 'Opus 5.6'], ['sonnet', 'Sonnet 5.6'], ['fable', 'Fable 5.2'], ['haiku', 'Haiku 5.5']].map(([id, name]) => ({ id, name }));
const COLORS = ['peri', 'mint', 'butter', 'peach', 'rose'];
const acct = (id, name, color, more) => ({ id, name, color, main: id === 'claude', auth: false, email: null, plan: null, models: MODELS, folders: [], login: null, error: null, limits: null, ...more });
// mức dùng mẫu: mỗi khung [kind, phần trăm, đặt lại sau mấy giờ, tên model]. Ba tài khoản cho đủ mọi dáng của tab: bình thường, gần hết (Worker, sau khi đăng nhập), đã hết (Personal, mở bằng +)
const used = (...w) => ({ at: Date.now(), windows: w.map(([kind, used, h, name = null]) => ({ kind, name, used, resets: Date.now() + h * 3600_000, hit: used >= 100 })) });
let accts = [
  acct('claude', 'Cá nhân', 'peri', { auth: true, email: 'ban@example.com', plan: 'Claude Max', folders: ['~/Projects/deskpocket', '~/Projects/website', '~/Documents/ghi-chu'],
    limits: used(['five_hour', 42, 3], ['seven_day', 61, 60], ['model', 30, 60, 'Opus']) }),
  acct('claude-worker', 'Worker', 'mint', { folders: ['~/Projects/website'] }),
];
// the pretend disk: instances that are not open as a tab, with the sign-in each one keeps (a closed tab comes back as it was)
const disk = new Map([['claude-personal', { auth: true, email: 'personal@example.com', plan: 'Claude Pro', limits: used(['five_hour', 100, 2], ['seven_day', 57, 90]) }], ['claude-work', {}]]);
const logins = new Map(); // account id → timer of the pretend sign-in
let tell = () => {};
const publish = () => tell(accts.map(a => ({ ...a })));
const stopLogin = a => { clearTimeout(logins.get(a.id)); logins.delete(a.id); a.login = null; };
const on = f => async (id, arg) => {
  const a = accts.find(a => a.id === id);
  if (!a) throw new Error('Tab này không còn.');
  f(a, arg); publish();
};
const desks = {
  on(fn) { tell = fn; publish(); },
  instances: async () => [...disk.keys()],
  async add(id) {
    if (typeof id !== 'string' || id.length > 40 || !/^claude(-[a-z0-9]+)*$/.test(id)) throw new Error('Tên instance chỉ gồm chữ thường không dấu, số và dấu gạch nối, tối đa 40 ký tự.');
    if (accts.some(a => a.id === id)) throw new Error('Instance này đang mở ở một tab.');
    if (accts.length >= 8) throw new Error('Tối đa 8 tab.');
    const name = id === 'claude' ? 'Cá nhân' : (id[7].toUpperCase() + id.slice(8)).slice(0, 24);
    accts.push(acct(id, name, COLORS.find(c => !accts.some(a => a.color === c)) ?? COLORS[accts.length % COLORS.length], disk.get(id)));
    disk.delete(id);
    publish();
    return id;
  },
  set: on((a, { name, color }) => {
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 24) throw new Error('Tên phải có từ 1 đến 24 ký tự.');
    if (!COLORS.includes(color)) throw new Error('Màu không hợp lệ.');
    Object.assign(a, { name: name.trim(), color });
  }),
  login: on((a, kind) => {
    if (!['claude', 'console'].includes(kind)) throw new Error('Cách đăng nhập không hợp lệ.');
    if (a.login) throw new Error('Tab này đang chờ đăng nhập trên trình duyệt.');
    if (a.auth) throw new Error('Tab này đã đăng nhập.');
    Object.assign(a, { login: kind, error: null });
    logins.set(a.id, setTimeout(() => { // the real one waits for the sign-in page in the browser
      stopLogin(a);
      Object.assign(a, { auth: true, email: `${a.id.slice(7) || 'ban'}@example.com`, plan: kind === 'console' ? 'API key' : 'Claude Pro',
        limits: kind === 'console' ? used() : used(['five_hour', 82, 1.5], ['seven_day', 48, 90]) });
      publish();
    }, 2000));
  }),
  cancel: on(stopLogin),
  remove: on(a => { // closes the tab; the instance keeps its sign-in. ponytail: the daemon also refuses while a card runs
    if (accts.length < 2) throw new Error('Đây là tab cuối cùng nên chưa đóng được.');
    stopLogin(a); accts = accts.filter(x => x !== a); disk.set(a.id, { auth: a.auth, email: a.email, plan: a.plan, limits: a.limits });
  }),
  check: on(() => {}),
};

// "Đã đóng" until the page is reloaded. ponytail: a branch comes back as a first card even when its parent is still there; the daemon links it again
const shut = new Map(), boxOf = on => shut.get(on) ?? shut.set(on, []).get(on); let hear = () => {}, seq = 0, table;
const tellShut = on => hear(on, boxOf(on).map(({ cards, ...x }) => x));
const closed = {
  on(fn) { hear = fn; },
  async peek(on, item) {
    const x = boxOf(on).find(x => x.id === item); if (!x) throw Object.assign(new Error('Việc này không còn trong Đã đóng.'), { code: 'closed-gone' });
    return structuredClone(x.cards.map(c => c.data));
  },
  async reopen(on, item) {
    const l = boxOf(on), i = l.findIndex(x => x.id === item); if (i < 0) throw new Error('Việc này không còn trong Đã đóng.');
    const made = new Map(); for (const { data, parent, at } of l.splice(i, 1)[0].cards) made.set(data.id, table.restore(data, { on, parent: made.get(parent), at }));
    table.returned(made.get(item)); tellShut(on);
  },
  async forget(on, item) { shut.set(on, item === null ? [] : boxOf(on).filter(x => x.id !== item)); tellShut(on); },
  texts: async on => boxOf(on).map(({ id, cards }) => ({ id, texts: branchTexts(cards.map(x => x.data)) })),
};

// Claude Code sessions, for the first tab only (the other one shows the empty list)
const MIN = 60000, TERM = [
  ['Sửa lỗi đăng nhập bị lặp trên Safari', '~/Projects/website', 4, 'idle', [['Trang đăng nhập cứ quay lại chính nó trên Safari, tìm giúp nguyên nhân', 'Cookie `session` thiếu `SameSite=None`, nên Safari bỏ nó khi quay về từ trang OAuth.\n\n- Chỗ đặt cookie: `auth/callback.ts`\n- Chrome vẫn chạy vì còn cookie cũ'], ['Sửa đi, nhớ thêm test', 'Đã sửa và thêm một ca test cho đường quay về. Cả bộ test **qua hết**.']]],
  ['Viết lại README cho người mới', '~/Projects/deskpocket', 12, 'busy', [['Đọc README rồi nói chỗ nào người mới dễ vướng', 'Có ba chỗ: thiếu bước cài Node, lệnh chạy nằm quá xa phía dưới, và chưa nói cổng mặc định.']]],
  ['Tối ưu truy vấn danh sách đơn hàng', '~/Projects/website', 95, null, Array.from({ length: 14 }, (_, i) => [`Thử cách ${i + 1}`, `Cách ${i + 1}: còn ${900 - i * 60} ms. ${i % 3 ? 'Chỉ mục hiện có đã đủ.' : 'Nên thêm chỉ mục cho cột `created_at`.'}`])],
  ...['Dọn các biến môi trường không dùng', 'So sánh hai thư viện biểu đồ', 'Chuyển test sang chạy song song', 'Tìm chỗ rò bộ nhớ khi mở nhiều tab', 'Giải thích luồng thanh toán để viết tài liệu cho cả nhóm, gồm cả hoàn tiền và đối soát cuối ngày', 'Nâng phiên bản Node lên 24', 'Đặt lại tên các cột trong bảng khách hàng', 'Viết script nhập dữ liệu mẫu', 'Rà quyền truy cập của API nội bộ']
    .map((t, i) => [t, ['~/Projects/website', '~/Documents/ghi-chu', '~/Projects/deskpocket'][i % 3], 300 + i * 1500, null, [[t, 'Xong rồi. Phần tóm tắt nằm ở cuối phiên.']]]),
].map(([name, folder, ago, status, turns], i) => ({ id: `phien-${i}`, name, folder, at: Date.now() - ago * MIN, status, turns }));
const terminal = {
  async list(on) { await sleep(250); return on === 'claude' ? TERM.map(({ turns, ...x }) => x) : []; },
  async open(on, session, cfg, desk) {
    await sleep(300); const x = TERM.find(x => x.id === session); if (!x) throw new Error('Phiên này không còn nữa.');
    desk.returned(desk.restore({ id: 'd' + ++seq, type: 'work', status: 'done', title: x.name, origin: { from: x.status === 'busy' ? 'terminal-busy' : x.status ? 'terminal-open' : 'terminal', turn: `${x.id}-${x.turns.length - 1}` }, cfg: { ...cfg, mode: 'ask', folder: x.folder },
      turns: x.turns.map(([text, body], i) => ({ id: `${x.id}-${i}`, text, body, state: 'done', atts: [], logs: [], events: [], lists: [] })) }, { on }));
  },
};

// "Bàn có khung": the desk comes back the way a saved one does (clear, every card restored, then the "Đã đóng" list), with two frames on it, one of
// them folded. What is on the desk goes. The cards are the guide to frames and to finding cards: what they say is what you can try right there
const GUIDE = {
  frames: [
    { name: 'Bắt đầu ở đây', cards: [
      { title: 'Khung là gì', q: 'Khung dùng để làm gì?', a: `Khung gom các việc liên quan vào một chỗ và có tên do bạn đặt. Card này đang nằm trong một khung. Mọi thứ trên bàn này là bản thử: cứ kéo, gom, gập thoải mái.

- **Dời cả khung:** kéo ở dòng tên của khung.
- **Đổi tên:** bấm vào tên.
- **Thêm việc:** kéo một card rồi thả vào khung. Card con đi theo card đầu.
- **Lấy ra:** kéo card thả ra ngoài khung.` },
      { title: 'Gom card thành khung', q: 'Làm sao gom card thành khung?', a: `1. Chọn card: giữ \`⌘\` hoặc \`Ctrl\` rồi bấm từng card, hoặc giữ \`Shift\` rồi kéo trên nền trống.
2. Bấm **Gom thành khung** ở thanh hiện phía dưới, hoặc nhấn \`⌘/Ctrl + G\`.
3. Gõ tên rồi \`Enter\`.

Thử luôn với hai card nằm ngoài khung ở hàng dưới.`,
        kids: [{ title: 'Card con đi theo card đầu', q: 'Card con thì sao?', a: 'Khung chứa cả một việc: card đầu và mọi card con của nó. Kéo card này ra ngoài khung thì card bên trái cũng đi theo, và ngược lại.' }] },
    ] },
    { name: 'Bấm xấp này để mở', cards: [
      { title: 'Gập khung cho gọn', q: 'Bàn nhiều khung quá thì làm sao?', fresh: true, a: `Bấm nút gập ở đầu khung: khung thành một xấp nhỏ, như xấp bạn vừa bấm.

- Việc bên trong **vẫn chạy**.
- Xấp đếm việc Cần bạn, Đang chạy, Mới xong, để bạn không bỏ sót.
- Bấm xấp để mở lại, kéo xấp để dời cả khung.` },
      { title: 'Xếp theo tên, bỏ khung', q: 'Trong khung còn làm được gì?', fresh: true, a: `Menu \`⋯\` ở đầu khung có hai mục:

- **Xếp theo tên:** các việc trong khung xếp thành lưới, từ A tới Z.
- **Bỏ khung:** khung mất, card ở lại nguyên chỗ.` },
    ] },
  ],
  loose: [
    { title: 'Tìm card', q: 'Bàn nhiều card thì tìm thế nào?', a: `Nhấn \`/\` hoặc \`⌘/Ctrl + F\`, hoặc bấm kính lúp ở thanh trên cùng.

- Gõ không cần dấu: thử \`gap khung\`.
- Tìm trong tên card, tên khung, thư mục, câu hỏi và câu trả lời.
- \`Enter\` là tới card. Card nằm trong khung đang gập thì khung tự mở.` },
    { title: 'Thử gom card này', q: 'Thử ở đâu?', a: 'Giữ `⌘` hoặc `Ctrl` rồi bấm card này và card "Tìm card" bên cạnh, sau đó bấm **Gom thành khung**.' },
  ],
};
function guideDesk(desk, on) {
  const W = 540, ROW = 620, plan = []; // the open frame in a row on top; under it the two loose cards and the pile. Cards nobody dragged push each other down when a font makes them taller
  const line = (k, at, parent) => { const id = 'd' + ++seq; plan.push({ k, id, at, parent }); (k.kids ?? []).forEach((x, i) => line(x, { x: at.x + W, y: at.y + i * ROW }, id)); return id; };
  const [open, pile] = GUIDE.frames, far = open.cards.length * W; // the pile stands under the last column of the open frame
  const groups = [{ id: 'guide-0', name: open.name, cards: open.cards.map((k, i) => line(k, { x: i * W, y: 0 })) },
    { id: 'guide-1', name: pile.name, folded: true, cards: pile.cards.map((k, i) => line(k, { x: far, y: ROW + i * ROW })) }];
  GUIDE.loose.forEach((k, i) => line(k, { x: i * W, y: ROW }));
  desk.clear(on, { cards: {}, notes: [], groups });
  const made = new Map();
  for (const { k, id, at, parent } of plan) made.set(id, desk.restore({ id, type: 'work', status: 'done', title: k.title,
    turns: [{ id: uuid(), text: k.q, body: k.a, state: 'done', atts: [], logs: [], events: [], lists: [] }] }, { on, parent: made.get(parent), at: { ...at, fresh: !!k.fresh } }));
  tellShut(on); // what the daemon sends after the last card: the desk now knows all of them are back
  desk.focus(...[...made.values()].filter(Boolean));
}

// Other devices: same answers as daemon/remote.js, for one made-up private network. A device joins 4 seconds after a link is made.
let link = { on: false, addr: null, https: null, port: 5181, state: 'off', devices: [], side: 'local' }, onRemote = () => {}, joining;
const relink = p => onRemote(link = { ...link, ...p });
const NETS = [{ addr: '100.101.102.103', name: 'Tailscale', kind: 'private' }, { addr: '192.168.1.20', name: 'en0', kind: 'lan' }];
const no = (code, message) => { throw Object.assign(new Error(message), { code }); };
const remote = {
  on(fn) { onRemote = fn; fn(link); },
  nets: async () => NETS,
  async set({ on, addr = null, https = null }) {
    clearTimeout(joining);
    if (!on) return relink({ on: false, state: 'off', devices: link.devices.map(d => ({ ...d, live: false })) });
    const net = NETS.find(n => n.addr === addr);
    if (addr && !net || https && !/^https:\/\/[^/?#@]+\/?$/.test(https) || !addr && !https) no('remote-bad', 'Không dùng được địa chỉ này.');
    if (net?.kind === 'lan') no('remote-plain', 'Mạng này không mã hóa nên chưa dùng được. Hãy chọn một mạng riêng như Tailscale.');
    relink({ on: true, addr, https: https?.replace(/\/$/, '') ?? null, state: 'on' });
  },
  async pair() {
    if (!link.on) no('remote-off', 'Kết nối chưa bật.');
    if (link.devices.length >= MAX_DEVICES) no('remote-full', `Đã đủ ${MAX_DEVICES} thiết bị. Gỡ bớt một thiết bị rồi thêm lại.`);
    clearTimeout(joining); joining = setTimeout(() => relink({ devices: [...link.devices, { id: uuid(), name: 'iPhone', from: link.https ? null : `100.101.102.${110 + link.devices.length}`, at: Date.now(), seen: Date.now(), live: true }] }), 4000);
    return { url: `${link.https ?? `http://${link.addr}:${link.port}`}/#ma-ghep-thu`, until: Date.now() + 300000 };
  },
  async drop(id) { relink({ devices: link.devices.filter(d => d.id !== id) }); },
};
// as the daemon does: a command of the desk is refused, unless a skill has that name (here: one of `commands`)
const OLD = { n: 1, at: '/Users/ban/.deskpocket-wt/.cu-ban-rieng-3f9a1c/2026-12-30_091502-7be2d0' }; // where what you had not committed is kept once it is replaced
const AUTO = { files: ['.mcp.json'], more: 0 }; // what a copy of the repo brings and a tool runs commands from
const mine = text => { if (ownCommand(text, n => backend.commands.some(c => c.name === '/' + n))) throw Object.assign(new Error(SAY['desk-command']), { code: 'desk-command' }); };

// Cài đặt → Bản riêng: the copy the cards of this desk work in (`MINE`, once asked for), one with work and an ignored file, one whose repo moved, one already deleted that still has old versions
const DAY = 86400000, WT = '/Users/ban/.deskpocket-wt/', inOwn = new Set(); let tellOwns = () => {};
const ownRow = (name, repo, branch, more) => ({ own: name, repo, at: Date.now() - DAY, state: 'ok', branch, left: 0, nested: [], hidden: { files: [], more: 0 }, repos: { files: [], more: 0 }, cut: false, seen: '', desk: [], closed: 0, away: false, old: null, ...more });
let copies = [ownRow('sua-bao-cao-51c0de', '/Users/ban/du-an/bao-cao', 'deskpocket/sua-bao-cao', { at: Date.now() - 3 * DAY, left: 4, closed: 1, hidden: { files: ['.env', 'node_modules/', 'vendor/'], more: 2 }, repos: { files: ['vendor/lib/'], more: 0 }, old: { times: 3, size: 2411724, at: WT + '.cu-sua-bao-cao-51c0de' } }),
  ownRow('thu-giao-dien-0a1b2c', '/Users/ban/du-an/trang-chu', 'deskpocket/thu-giao-dien', { at: Date.now() - 9 * DAY, state: 'lost', left: -1 }),
  ownRow('don-anh-77aa01', '/Users/ban/du-an/trang-chu', null, { state: 'gone', left: -1, old: { times: 1, size: 48213, at: WT + '.cu-don-anh-77aa01' } })];
const MINE = 'ban-rieng-3f9a1c', users = r => r.own === MINE ? [...inOwn].filter(c => table?.alive(c)) : [];
const owns = {
  on(fn) { tellOwns = fn; },
  async list() { await sleep(250); return copies.map(r => ({ ...r, desk: users(r).map(c => ({ acct: c.desk, id: c.id, title: c.title })) })); },
  async drop(name) {
    const r = copies.find(x => x.own === name), no = code => { throw Object.assign(new Error(code), { code }); }; if (!r || r.state === 'gone') no('apart-gone');
    await sleep(900); if (users(r).some(c => running.has(c))) no('apart-running');
    for (const c of users(r)) table.lock(c, 'Bản riêng của card này không còn trên đĩa, nên card chỉ để xem. Phần đã commit trên nhánh của nó vẫn ở trong repo: ở nhánh đó, hoặc ở nhánh đã gộp nó.');
    copies = copies.flatMap(x => x !== r ? [x] : x.old ? [{ ...x, state: 'gone', branch: null }] : []); tellOwns(); return { kept: r.left ? r.branch : null, also: null };
  },
  async clear(name) { await sleep(500); copies = copies.flatMap(x => x.own !== name ? [x] : x.state === 'gone' ? [] : [{ ...x, old: null }]); tellOwns(); },
  reveal: async () => { throw new Error('Mở thư mục của máy có ở bản thật.'); },
};

// A new version and the switch "starts with the machine". Nothing is said until `release(m)` is called (scripts/ui-check.mjs), then your answers play on
let tellRelease = () => {}, boot = false;
const NEW = { version: '9.9.0', move: false };
export const release = m => tellRelease(m);
const app = {
  sandbox: null, info: () => ({ version: '0.5.0', kind: 'installed', root: '/mock', sandbox: app.sandbox }), // sandbox: set by scripts/ui-check.mjs, as on a Linux machine without one
  onRelease(fn) { tellRelease = fn; },
  later: async () => release(null),
  async get() { for (let i = 1; i < 10; i++) { release({ ...NEW, state: 'loading', got: i, total: 10 }); await sleep(150); } release({ ...NEW, state: 'ready' }); },
  async go(now) { if (now) throw new Error('Cập nhật có ở bản thật.'); release({ ...NEW, state: 'waiting' }); },
  autostart: async on => boot = on ?? boot, agent: async () => {},
  removeInfo: async () => { await sleep(300); return { app: 257000000, claude: 328425696, desk: 12400000 }; }, remove: async () => { await sleep(600); throw new Error('Gỡ DeskPocket có ở bản thật.'); },
};
export const backend = {
  made: (card, path, at) => MADE[path] ? `${MADE[path].src}?v=${at}` : null,
  reveal: async () => { throw new Error('Mở thư mục của máy có ở bản thật.'); },
  shot: id => shots.get(id), livePort, extDir: () => null, // no daemon: nobody knows where the folder is
  setAuto: async a => { auto = a; },
  desks, closed, terminal, remote, owns,
  async close(c, desk, all) {
    const work = all.filter(x => x.type === 'work'); if (!work.some(worth)) return null;
    const ids = new Map(work.map(x => [x.id, 'd' + ++seq])), id = ids.get(c.id); table = desk; // the ids a saved card has
    boxOf(c.desk).unshift({ id, at: Date.now(), count: work.length, name: [c.ref, c.title || c.meta].filter(Boolean).join(' · '), folder: c.apart?.from ?? c.cfg.folder ?? null,
      cards: work.map(x => ({ parent: ids.get(x.parent), at: { x: x.x, y: x.y, moved: true, slot: x.charSlot }, data: pack(revive(readCard({ ...pack(x), id: ids.get(x.id) }))) })) });
    tellShut(c.desk); return id;
  },
  quit: async () => { throw new Error('Nút Tắt có ở bản thật.'); }, app,
  commands: [{ name: '/review', hint: 'Review thay đổi hiện tại' }, { name: '/security-review', hint: 'Soát lỗi bảo mật' }, { name: '/init', hint: 'Viết CLAUDE.md cho repo' }],
  samples: [
    { label: 'Hỏi đáp', text: 'nên làm canvas hay sidebar? phân tích giúp' },
    { label: 'Kế hoạch', text: 'lên kế hoạch dời file ghi chú vào desk/' },
    { label: 'Sửa nhiều file', text: 'tạo thư mục desk/ và dời các file ghi chú vào đó' },
    { label: 'Việc nhiều bước', text: 'dọn lại dự án trước khi ra bản mới' },
    { label: 'Tài liệu', text: 'viết tài liệu hướng dẫn cho người mới' },
    { label: 'Mockup HTML', text: 'dựng mockup trang giới thiệu' },
    { label: 'Ảnh và video', text: 'vẽ biểu đồ doanh thu và dựng video giới thiệu' },
    { label: 'Việc Jira', text: 'xem Jira, việc của tôi hôm nay' },
    { label: 'Công cụ MCP', text: 'dùng mcp: ghi chú và chụp trang đăng nhập' },
    { label: 'Công cụ của dự án', text: 'dùng mcp riêng của dự án' },
    { label: 'Lệnh ra ngoài', text: 'chạy lệnh cần dịch vụ khác trên máy' },
    { label: 'Test trên trình duyệt', text: 'test trang đăng nhập trên trình duyệt' },
    { label: 'Bản riêng', text: 'bản riêng: sửa lỗi đăng nhập trong lúc việc khác đang chạy' },
    { label: 'Lệnh bị treo', text: 'chạy test, giữa chừng có lệnh bị treo' },
    { label: 'Dừng lúc tắt', text: 'mở lại app khi hai việc còn đang làm dở' },
    { label: 'Bàn có khung', text: 'bàn có khung: hướng dẫn gom việc và tìm card' },
  ],
  folders: desk => accts.find(a => a.id === desk)?.folders ?? [], // recent work folders of that desk, for the composer (mock)
  files: ['README.md', 'AGENTS.md', 'docs/UI-SPEC.md', 'docs/THEMES.md', 'docs/CHARACTERS.md', 'src/app.js', 'src/mock.js', 'src/life.js', 'src/controls.js', 'index.html'],

  async upload(file, on, tick) { // refuses what the daemon refuses (daemon/blobs.js), keeps nothing
    for (let i = 1; i <= 10; i++) { await sleep(file.size > MAX_FILE ? 200 : 50); if (file.size > MAX_FILE) tick?.(i / 10); }
    const no = code => { throw Object.assign(new Error(SAY[code]), { code }); };
    if (file.size > MAX_OTHER) no('att-huge');
    const k = fileKind(new Uint8Array(await file.arrayBuffer())); if (!k) no('att-empty');
    if (k.kind !== 'other' && file.size > MAX_FILE) no('att-too-big');
    return { id: uuid(), kind: k.kind, size: file.size };
  },
  async ask(text, desk, cfg, on, atts) {
    mine(text);
    if (/^bàn có khung/i.test(text)) return guideDesk(desk, on);
    if (/^mở lại app/i.test(text)) { // two pieces of work as they come back after the app was closed on them
      const cut = ['dọn lại dự án trước khi ra bản mới', 'dựng mockup trang giới thiệu'].map(t => { const c = desk.root({ type: 'work', title: short(t), status: 'working', cfg }, on); say(c, { id: uuid(), text: t, cfg, atts: [] }, desk); return c; });
      await sleep(1500);
      for (const c of cut) if (running.has(c)) { this.stop(c, desk); desk.update(c, { halted: true }); }
      return;
    }
    const own = cfg.folder && (cfg.apart || /^bản riêng/i.test(text)); // a copy of the repo: takes a moment, then the card comes
    if (own) await sleep(900);
    const c = desk.root({ type: 'work', title: short(text), status: 'working', busy: 'đang nghĩ…', cfg, ...(own && { folder: '~/.deskpocket-wt/ban-rieng-3f9a1c', apart: { from: cfg.folder, branch: 'deskpocket/sua-loi-dang-nhap', dirty: 2 } }) }, on);
    if (own) { table = desk; inOwn.add(c); if (!copies.some(r => r.own === MINE)) copies.unshift(ownRow(MINE, cfg.folder, 'deskpocket/sua-loi-dang-nhap', { at: Date.now(), left: 3 })); tellOwns(); }
    await say(c, { id: uuid(), text, cfg, atts }, desk);
    if (own && c.status === 'done') desk.update(c, { bring: { left: 3, auto: AUTO } });
  },
  // waits for the folder, then brings it; a question with "vướng" in it: the first time a file is in the way
  async bring(c, stop, desk) {
    const { going: _g, no, ...had } = c.bring, on = g => c.bring.going === g;
    if (stop) return desk.update(c, { bring: had });
    desk.update(c, { bring: { ...had, going: 'wait' } }); await sleep(1600); if (!on('wait')) return;
    desk.update(c, { bring: { ...had, going: 'now' } }); await sleep(500);
    desk.update(c, { bring: /vướng/i.test(c.title) && !no ? { ...had, no: { code: 'apart-clash', files: ['src/dang-nhap.js'], more: 0 } } : { left: 0, done: had.left, auto: AUTO, old: OLD } });
    if (!c.bring.left) { copies = copies.map(r => r.own === MINE ? { ...r, left: 0, old: { times: (r.old?.times ?? 0) + 1, size: (r.old?.size ?? 0) + 8120, at: WT + '.cu-' + MINE } } : r); tellOwns(); }
  },
  async prompt(card, text, desk, cfg, id, atts) {
    mine(text);
    if (seeds.has(card)) { text = [seeds.get(card), text].filter(Boolean).join('\n\n'); seeds.delete(card); }
    if (!card.title && !COMPACT.test(text)) desk.update(card, { title: short(text) }); // a branch is named after its first question
    say(card, { id, text, cfg, atts }, desk);
  },
  async split(card, { turn, items }, desk) {
    for (const { title, detail, ref } of items) seeds.set(desk.child(card, { type: 'work', status: 'todo', title, summary: detail, ref }), `Việc: ${ref ? ref + ' ' : ''}${title}${detail ? '\n' + detail : ''}`);
    if (!items.length) desk.child(card, { type: 'work', status: 'todo', meta: 'Nhánh từ: ' + short(card.turns.find(t => t.id === turn).text) });
  },
  stop(card, desk) {
    const run = running.get(card); if (!run) return;
    running.delete(card); if (run.kind) halted.set(card, run);
    queues.set(card, []);
    desk.unsent(card);
    desk.update(card, { status: 'done', busy: null }); desk.log(card, '✕ Đã dừng'); desk.mood(card, null);
  },
  async pick() {}, // nothing outlives this page, and a closed card is packed with the chip it shows
  async retry(card, desk, cfg) { say(card, { ...lastSaid.get(card), cfg }, desk); },
};

// One run per card. What is typed while it works waits here, and each text becomes the next turn when the one before is over.
async function say(c, item, desk) {
  const q = queues.get(c) ?? []; queues.set(c, q); q.push(item);
  if (running.has(c)) return;
  const run = {}; running.set(c, run); // n: steps over · said: your answers · skip: steps the stopped run had done already
  const go = { check() { if (!desk.alive(c) || running.get(c) !== run) throw STOP; }, async step(ms) { if (run.n >= run.skip) { await sleep(ms); this.check(); } run.n++; }, more: () => q.length > 0 };
  try {
    while (q.length) {
      const it = q.shift(), old = it.old ?? (/^(tiếp tục|làm tiếp)/i.test(it.text) ? halted.get(c) : null); // `old`: Retry of a text that picked a scenario up again
      halted.delete(c); lastSaid.set(c, { ...it, old });
      desk.update(c, { status: 'working', busy: 'đang nghĩ…' }); desk.turn(c, it);
      Object.assign(run, old ? { it: { ...old.it, cfg: it.cfg }, kind: old.kind, skip: old.n, said: [...old.said] } : { it, kind: pick(it.text, it.cfg), skip: -1, said: [] }, { n: 0, asked: 0 });
      await (ACTIONS[run.kind] ? action : SCENES[run.kind])(c, replay(desk, run, () => running.get(c) === run), go, run.it, run.kind);
    }
  } catch (e) { if (e !== STOP) throw e; }
  if (running.get(c) === run) running.delete(c);
}
// The desk as a scenario sees it. Going on after a Stop, the scenario runs again from its top: the steps already over take no time and
// show nothing twice, and the questions you answered are not asked again.
function replay(desk, run, live) {
  const d = { ...desk };
  for (const k of ['log', 'stream', 'attach', 'list']) d[k] = (...a) => run.n > run.skip ? desk[k](...a) : undefined;
  for (const k of ['permission', 'choose', 'approve']) d[k] = async (...a) => {
    const i = run.asked++; if (i < run.said.length) return run.said[i];
    const v = await desk[k](...a); if (live()) run.said.push(v); // Stop cancels the question: that is no answer
    return v;
  };
  return d;
}
// The answer, word by word like a real stream. The card is done, and celebrates, only when nothing else is waiting.
async function finish(c, desk, go, body, patch = {}, bubble = 'xong ✨') {
  for (const w of body.match(/\S+\s*/g)) { await go.step(30); desk.stream(c, w); }
  await go.step(60);
  if (go.more()) return desk.update(c, { ...patch, next: null, body, busy: 'đang nghĩ…' });
  running.delete(c);
  desk.update(c, { ...patch, status: 'done', busy: null, body });
  desk.mood(c, 'done', bubble); desk.celebrate(c);
  sleep(2200).then(() => { if (desk.alive(c) && !running.has(c)) desk.mood(c, 'idle'); });
}
const STALLED = 'Việc này treo nhiều lần liên tiếp nên DeskPocket đã dừng. Hỏi tiếp để đổi cách làm, hoặc bấm Thử lại để chạy lại câu này.'; // as `stalled` in src/bridge.js
const failed = (c, desk, error) => { running.delete(c); desk.unsent(c); queues.set(c, []); desk.update(c, { status: 'error', busy: null, error }); desk.mood(c, null); };
const read = async (c, desk, go, ...lines) => { for (const l of lines) { await go.step(700); desk.log(c, l); } };

// `/compact`, and the ways it can end: "/compact chưa có gì", "/compact hỏng". Claude doing it by itself: any question with "tự nén"
async function compact(c, desk, go, { text }) {
  const state = /chưa có gì/i.test(text) ? 'none' : /hỏng/i.test(text) ? 'failed' : 'done', left = state === 'done' ? { context: 12 } : {};
  desk.update(c, { busy: 'đang nén ngữ cảnh…' });
  await go.step(1500);
  desk.compact(c, { state, auto: false });
  if (go.more()) return desk.update(c, { body: '', busy: 'đang nghĩ…', ...left });
  running.delete(c); desk.update(c, { status: 'done', busy: null, body: '', ...left }); desk.mood(c, null);
}

// A step that hangs: "lệnh bị treo" is cut and goes on another way, "treo mãi" ends stalled. "việc chạy lâu": told to check itself
async function hung(c, desk, go, { text }) {
  desk.mood(c, 'type');
  if (/chạy lâu/i.test(text)) { await read(c, desk, go, '› Bash npm test', '› Edit src/export.js'); desk.watch(c, { code: 'watch-check', min: 30 }); return finish(c, desk, go, 'Đang đúng hướng: đã sửa xong phần xuất CSV, bộ test qua hết.'); }
  for (const tool of /treo mãi/i.test(text) ? ['Bash', 'mcp__jira__search'] : ['Bash']) {
    await read(c, desk, go, tool === 'Bash' ? '› Bash npm test -- --watch' : '› ' + tool);
    await go.step(700); desk.watch(c, { code: 'watch-cut', tool, min: 60 });
  }
  if (/treo mãi/i.test(text)) { await go.step(700); return failed(c, desk, STALLED); }
  await read(c, desk, go, '› Bash npm test -- --run');
  await finish(c, desk, go, 'Lệnh test treo vì đang ở chế độ watch, chờ phím bấm. Mình chạy lại với `--run`: 42 ca, qua hết.');
}

async function chat(c, desk, go, { text }) {
  desk.mood(c, 'think', 'đọc nè…');
  await read(c, desk, go, '› Read README.md', '› Glob docs/**/*.md · 4 file');
  if (/tự nén/i.test(text)) { desk.compact(c, { state: 'done', auto: true }); desk.update(c, { context: 12 }); }
  let choice = null;
  if (/phân tích|ý tưởng|so sánh|\bnên\b|hướng/i.test(text)) { // an idea to weigh: ask which way before writing
    desk.mood(c, 'wait', 'hỏi bạn nè!');
    choice = await desk.choose(c, { at: '1/2', question: 'Bạn ưu tiên hướng nào?', options: [
      { label: 'Canvas + card', hint: 'thấy được nhiều mạch việc song song' },
      { label: 'Sidebar session', hint: 'quen thuộc, ít khác biệt' },
      { label: 'Kanban', hint: 'nghiêng về quản lý task' }] });
    go.check();
    desk.mood(c, 'wait', 'hỏi thêm nè!');
    await desk.choose(c, { at: '2/2', multi: true, question: 'Bản tóm tắt cần có gì?', options: [{ label: 'Rủi ro' }, { label: 'Bước tiếp' }, { label: 'So sánh chi phí' }] });
    go.check();
  }
  desk.update(c, { busy: 'đang viết…' }); desk.mood(c, 'type', 'viết nè…');
  await read(c, desk, go, '› Read docs/UI-SPEC.md');
  await finish(c, desk, go, `## Tóm tắt\nĐi theo hướng **${choice || 'Canvas + card'}**.\n\n## Vì sao\n- Thấy được nhiều mạch làm việc cùng lúc\n- Mỗi card là một việc, hỏi tiếp ở ngay trong card\n- Quyết định nằm ngay trên card, không lạc trong khung chat\n\n## Rủi ro\n1. Bàn chật khi việc nhiều\n2. Cần cách quay lại card cũ nhanh\n\n## Bước tiếp\nLên kế hoạch chi tiết cho \`src/app.js\` và \`src/mock.js\`.`,
    { next: { ask: 'Lên kế hoạch luôn?', actions: [{ label: 'Lên kế hoạch', prompt: 'lên kế hoạch cho hướng này' }] } });
}

// A document in two versions: shows artifacts, versions and compare (desk.attach with the same id)
const ONBOARD = v => `# Bắt đầu với DeskPocket

## Chạy app
1. \`python3 scripts/serve.py\`
2. Mở http://localhost:5180

## Làm việc
- Bấm **Hỏi Claude** (phím N) để mở một câu hỏi
- Mỗi card là một việc, hỏi tiếp ngay trong card
- Việc cần bạn hiện ở dải **Việc của bạn** (phím G)
${v > 1 ? '- Bôi đen một đoạn trong kết quả để hỏi riêng về đoạn đó\n' : ''}
## Kiểm tra
\`node scripts/check.mjs\`${v > 1 ? '\n\n## Gặp lỗi?\nXem console của trình duyệt trước, rồi chạy lại \`check.mjs\`.' : ''}`;
async function doc(c, desk, go) {
  const art = v => ({ id: 'onboarding', kind: 'md', title: 'Hướng dẫn bắt đầu', path: 'docs/onboarding.md', content: ONBOARD(v) });
  desk.mood(c, 'think', 'đọc nè…');
  await read(c, desk, go, '› Read README.md', '› Read AGENTS.md');
  desk.update(c, { busy: 'đang viết…' }); desk.mood(c, 'type', 'viết nè…');
  await read(c, desk, go, '› Write docs/onboarding.md'); desk.attach(c, art(1));
  await read(c, desk, go, '› Edit docs/onboarding.md · thêm mục lỗi'); desk.attach(c, art(2));
  await finish(c, desk, go, 'Đã viết `docs/onboarding.md`: chạy app, làm việc trên bàn, kiểm tra và khi gặp lỗi.',
    { next: { ask: 'Thêm gì nữa?', actions: [{ label: 'Viết bản tiếng Anh', prompt: 'viết bản tiếng Anh của tài liệu' }] } });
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
async function mockup(c, desk, go) {
  desk.mood(c, 'think', 'phác nè…');
  await read(c, desk, go, '› Read docs/UI-SPEC.md', '› Read assets/icon.svg');
  desk.update(c, { busy: 'đang dựng trang…' }); desk.mood(c, 'type', 'dựng nè…');
  await read(c, desk, go, '› Write mockup/landing.html');
  desk.attach(c, { id: 'landing', kind: 'html', title: 'Trang giới thiệu', path: 'mockup/landing.html', content: MOCKUP });
  await finish(c, desk, go, 'Đã dựng mockup trang giới thiệu: tiêu đề, nút "Thử ngay" và ba thẻ tính năng.',
    { next: { ask: 'Chỉnh tiếp?', actions: [{ label: 'Thêm phần bảng giá', prompt: 'thêm phần bảng giá vào mockup' }] } });
}

const PLAN = (n, note) => `## Kế hoạch${n > 1 ? ` (bản #${n})` : ''}\n1. Thêm khung chat vào card trong \`src/app.js\`\n2. Đưa xin quyền lên ngay trên card\n3. Viết kịch bản mock cho hỏi đáp thường\n${n > 1 ? `4. Theo góp ý: ${note}\n` : ''}\n**Không đụng:** theme, nhân vật.`;
async function plan(c, desk, go, it) {
  desk.update(c, { busy: 'lên kế hoạch…' }); desk.mood(c, 'think', 'nghĩ nè…');
  await read(c, desk, go, '› Read src/app.js', '› Grep "desk." · 18 kết quả');
  for (let n = 1, note = ''; ; n++) {
    desk.mood(c, 'wait', 'duyệt giúp nha!');
    const res = await desk.approve(c, { plan: PLAN(n, note) });
    go.check();
    if (res.ok) return files(c, desk, go, { ...it, cfg: { ...it.cfg, mode: res.mode } });
    note = res.note ?? '';
    desk.update(c, { busy: 'sửa kế hoạch…' }); desk.mood(c, 'type', 'sửa nè…');
    await go.step(1200); desk.log(c, `↻ Bản #${n + 1}`);
  }
}

// Claude's list of steps: at(n) = the first n are over and the next one is being worked on
function steps(c, desk, ...names) {
  let n = 0;
  const send = () => desk.update(c, { todos: names.map((t, i) => ({ t, done: i < n, ...(i === n ? { now: true } : {}) })) });
  return { at(i) { n = i; send(); }, add(...more) { names.push(...more); send(); }, drop(t) { names = names.filter(x => x !== t); send(); } };
}

async function files(c, desk, go, { cfg }) {
  const list = steps(c, desk, 'Tìm file liên quan', 'Tạo thư mục desk/', 'Dời file và session chat');
  desk.update(c, { busy: 'đang làm…' }); list.at(0); desk.mood(c, 'type', 'làm nè!');
  await read(c, desk, go, '› Glob **/*desk* · 6 file'); list.at(1);
  if (!['edits', 'bypass'].includes(cfg?.mode)) { // auto-accept and bypass skip the question
    await go.step(600); desk.mood(c, 'wait', 'cần bạn duyệt!');
    const ok = auto.cmd || await desk.permission(c, { tool: 'Bash', command: 'mkdir -p desk && git mv notes/desk*.md sessions/desk-*.jsonl desk/', forCard: true });
    go.check();
    if (!ok) return failed(c, desk, 'Không dời được file: bạn đã từ chối lệnh.');
  }
  desk.mood(c, 'type', 'dời nè…');
  await read(c, desk, go, '› Bash mkdir -p desk'); list.at(2);
  await read(c, desk, go, '› Bash git mv … · 6 file'); list.at(3);
  await finish(c, desk, go, 'Đã tạo `desk/`, dời 6 file cùng session chat vào đó và sửa 2 đường dẫn import.', { next: COMMIT, changes: [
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
    ] }, 'xong rồi ✨');
}

/* ---- a long list of steps: over ten, so the ones that are over fold; Claude adds two and drops one on the way ---- */
async function tidy(c, desk, go) {
  const list = steps(c, desk, 'Đọc cấu trúc thư mục', 'Tìm file không còn ai dùng', 'Xóa import thừa', 'Gộp hai hàm định dạng ngày', 'Đổi tên biến khó hiểu',
    'Tách phần đọc cấu hình', 'Viết test cho phần vừa tách', 'Cập nhật README', 'Soát lại lời báo lỗi trên giao diện', 'Chạy toàn bộ bài kiểm tra', 'Soát lại bản thay đổi', 'Viết ghi chú phát hành');
  desk.update(c, { busy: 'đang dọn…' }); list.at(0); desk.mood(c, 'type', 'dọn nè!');
  for (let i = 1; i <= 13; i++) {
    await read(c, desk, go, `› Bash bước ${i}`); list.at(i);
    if (i === 4) list.add('Sửa bài kiểm tra bị hỏng khi gộp hàm ngày', 'Báo lại các chỗ chưa chắc chắn');
    if (i === 6) list.drop('Cập nhật README');
  }
  await finish(c, desk, go, 'Đã dọn xong. README không phải sửa nên tôi bỏ bước đó.', {}, 'sạch rồi ✨');
}

// Files a command made: a picture and a video the desk can show (drawn and encoded by us, assets/mock/README.md), and a spreadsheet it cannot.
// `size`: that of the file in assets/mock
const MADE = { 'out/doanh-thu.png': { kind: 'image', src: 'assets/mock/doanh-thu.png', size: 3207 }, 'out/gioi-thieu.webm': { kind: 'video', src: 'assets/mock/gioi-thieu.webm', size: 96532 } };
async function media(c, desk, go) {
  desk.mood(c, 'think', 'phác nè…');
  await read(c, desk, go, '› Read data/doanh-thu.csv', '› Write bieu_do.py');
  desk.update(c, { busy: 'đang vẽ…' }); desk.mood(c, 'type', 'vẽ nè!');
  await read(c, desk, go, '› Bash python3 bieu_do.py', '› Bash ffmpeg -i out/khung-%03d.png out/gioi-thieu.webm');
  const at = Date.now(), made = Object.entries(MADE).map(([path, f]) => ({ path, kind: f.kind, size: f.size, at }));
  for (const f of made) desk.attach(c, { ...f, id: f.path, title: f.path.split('/').pop(), content: '' });
  await finish(c, desk, go, 'Đã vẽ biểu đồ doanh thu, dựng video giới thiệu và xuất bảng số liệu ra `out/`.', { changes: [
    ...made.map(f => ({ ...f, status: 'added', hidden: 'nhiphan' })),
    { path: 'out/so-lieu.xlsx', status: 'added', hidden: 'nhiphan', kind: 'other', size: 18432, at },
    { path: 'bieu_do.py', status: 'added', lines: D(`+ import matplotlib.pyplot as plt
+ plt.bar(quy, doanh_thu)
+ plt.savefig('out/doanh-thu.png')`) },
  ] });
}

/* ---- devlog (shown as Jira, for the demo): one scenario among others ---- */
async function devlog(c, desk, go) {
  desk.update(c, { busy: 'đọc Jira…' }); desk.mood(c, 'think', 'đọc Jira…');
  await read(c, desk, go, '› Jira: tìm issue đang mở · 24 issue', '› Lọc việc giao cho bạn');
  desk.list(c, { id: 'devlog', title: 'Việc của bạn trên Jira hôm nay', items: TASKS.map(({ card: k }) => ({ ref: k.ref, title: k.title, detail: k.summary })) });
  await finish(c, desk, go, `Có ${TASKS.length} việc giao cho bạn. Tách việc nào ra thì việc đó có card riêng.`, {}, `tìm thấy ${TASKS.length} việc!`);
}
async function task(c, desk, go, { text, cfg }) {
  const { card: k, work: w } = TASKS.find(t => text.toUpperCase().includes(t.card.ref)) ?? TASKS[0];
  desk.mood(c, 'type', 'typing!');
  await read(c, desk, go, `› Read ${k.file}`, `› Grep "${w.grep}" · 6 kết quả`);
  const side = s => ({ text: w.diff.filter(l => (l.k === ' ' && !l.t.startsWith('@@')) || l.k === s).map(l => l.t).join('\n'), more: 0 });
  const ask = async data => { desk.mood(c, 'wait', 'cần bạn duyệt!'); const ok = await desk.permission(c, data); go.check(); desk.mood(c, 'type', 'typing!'); return ok; };
  if (!['edits', 'bypass'].includes(cfg?.mode) && !await ask({ tool: 'Edit', command: w.edit, change: { old: side('-'), new: side('+') } }))
    return failed(c, desk, 'Chưa sửa được file: bạn đã từ chối.');
  desk.log(c, `› Edit ${w.edit}  +${w.add} −${w.del}`);
  await go.step(600);
  const test = auto.cmd || await ask({ tool: 'Bash', command: 'npm test' });
  await read(c, desk, go, ...(test ? ['› Bash npm test', '✓ 42 passed · 0 failed'] : ['✕ Bỏ qua test (bạn đã từ chối)']), `› Đọc lại ${w.edit}`);
  await finish(c, desk, go, `**${k.ref} · ${w.report.title}.** ${w.report.summary}`,
    { next: COMMIT, changes: [{ path: w.edit, status: 'modified', lines: w.diff }, ...(w.more || [])] }, 'xong rồi ✨');
}

// a tool of an MCP server the user installed: every argument is shown, as text. "mcp hỏng" is the same card with a server that does not connect ("mcp hỏng hết": other parts of the setup are left out too);
// "mcp riêng": the project's own .mcp.json asks first (no tool: the question is about the whole server)
// a page as a browser tool would photograph it: drawn here, so the mock needs no file
function shotOf(w, h) {
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = w; cv.height = h;
  const box = (fill, ...r) => { g.fillStyle = fill; g.fillRect(...r); };
  box('#f4f6fb', 0, 0, w, h); box('#5b6ee1', 0, 0, w, 64); box('#ffffff', w * .3, h * .22, w * .4, h * .56);
  for (const [i, c] of ['#dfe4f2', '#dfe4f2', '#5b6ee1'].entries()) box(c, w * .34, h * (.36 + i * .13), w * .32, h * .07);
  g.fillStyle = '#ffffff'; g.font = '600 24px sans-serif'; g.fillText('example.test', 28, 41);
  return cv;
}
const shots = new Map(); // id → the whole picture, like the daemon while it runs
async function mcp(c, desk, go, { text }) {
  const off = /hỏng/i.test(text);
  desk.update(c, { noMcp: off ? ['tasks'] : null, skipped: /hỏng hết/i.test(text) ? ['deny-unread', 'deny-unread-local', 'deny-unread-user', 'plugins-off'] : null, noSkills: /hỏng hết/i.test(text) ? ['viet-bai:nhap', 'viet-bai:sua'] : null, lessSkills: /hỏng hết/i.test(text) ? [{ name: 'phat-hanh', keys: ['allowed-tools', 'hooks'] }, { name: 'ghi-chu', keys: ['*'] }] : null });
  if (off) return finish(c, desk, go, 'Mình chưa xem được task: máy chủ `tasks` chưa nối được.');
  const arg = (k, v, more = 0) => ({ k, v: { text: v, more } });
  if (/riêng/i.test(text)) {
    desk.mood(c, 'wait', 'cần bạn duyệt!');
    const ok = await desk.permission(c, { tool: '.mcp.json', command: 'kho-hang (.mcp.json)', mcp: { server: 'kho-hang', tool: '', args: [arg('command', 'node'), arg('args', '[\n  "./cong-cu/kho.js",\n  "--cong",\n  "8080"\n]'), arg('env', 'KHO_URL: •••\nKHO_TOKEN: ${KHO_TOKEN}')] } });
    go.check(); desk.mood(c, 'type', 'typing!');
    return finish(c, desk, go, ok ? 'Đã mở máy chủ `kho-hang` của dự án. Mình dùng được công cụ của nó rồi.' : 'Mình làm tiếp mà không có máy chủ `kho-hang` của dự án.');
  }
  const all = new Set(); // allowed for this card: `server` or `server tool`
  for (const [forCard, server, tool, args] of [
    [true, 'notes', 'create_page', [arg('title', 'Ghi chú họp <b>25/12</b>'), arg('tags', '[\n  "họp",\n  "sprint 14"\n]'),
      arg('content', Array.from({ length: 30 }, (_, i) => `${i + 1}. **Việc ${i + 1}** của tuần này, chờ xác nhận`).join('\n'), 212)]],
    [true, 'browser', 'screenshot', [arg('url', 'http://localhost:3000/login')]],
    [true, 'notes', 'list_pages', []],
    [true, 'tasks', 'add_comment', [arg('issue', 'DEV-142'), arg('comment', 'Đã sửa lỗi đăng nhập trên stage.\n\n- Nguyên nhân: cookie hết hạn sớm\n- Đã thử lại 3 lần, đều đạt')]],
  ]) {
    const free = forCard && (auto.mcp || all.has(server) || all.has(`${server} ${tool}`));
    if (!free) desk.mood(c, 'wait', 'cần bạn duyệt!');
    const ok = free || await desk.permission(c, { tool: `mcp__${server}__${tool}`, command: `${server} · ${tool}`, mcp: { server, tool, args }, forCard });
    go.check(); desk.mood(c, 'type', 'typing!');
    if (ok === 'server') all.add(server); else if (ok === 'card') all.add(`${server} ${tool}`);
    if (ok && tool === 'screenshot') {
      for (const [w, h] of [[1280, 800], [390, 844]]) {
        const id = uuid(), cv = shotOf(w, h); shots.set(id, cv.toDataURL());
        desk.shot(c, { id, tool: 'mcp__browser__screenshot' }); desk.shot(c, { id, thumb: await thumbOf(await new Promise(r => cv.toBlob(r)), Infinity) });
      }
      desk.shot(c, { id: null, tool: 'mcp__browser__screenshot', code: 'shot-big' });
    }
    desk.log(c, ok ? `› mcp__${server}__${tool}` : `✕ Bỏ qua ${tool} (bạn đã từ chối)`);
  }
  await finish(c, desk, go, 'Đã chạy xong các công cụ bạn cho phép:\n\n1. Tạo trang\n- có thẻ\n- có nội dung\n2. Chụp trang đăng nhập\n\n3. Liệt kê trang\n\n4. Ghi comment vào DEV-142');
}

// commands the sandbox stops: the first try fails, then the card asks to run them outside it. "mọi lệnh trong card" and the switch in Cài đặt skip the question
let auto = { cmd: false, mcp: false };
async function outside(c, desk, go) {
  let all = false; desk.mood(c, 'type', 'typing!');
  await read(c, desk, go, '› Bash docker compose ps', '✕ Operation not permitted');
  for (const command of ['docker compose up -d db', 'docker compose ps', 'psql -h localhost -c "select count(*) from orders"']) {
    if (!all && !auto.cmd) {
      desk.mood(c, 'wait', 'cần bạn duyệt!');
      const ok = await desk.permission(c, { tool: 'Bash', command, outside: true, forCard: true }); go.check();
      if (!ok) return failed(c, desk, 'Chưa xem được: bạn đã từ chối lệnh.');
      all = ok === 'card'; desk.mood(c, 'type', 'typing!');
    }
    await read(c, desk, go, `› Bash ${command}`);
  }
  await finish(c, desk, go, 'Cơ sở dữ liệu đã chạy, có **1.204** đơn hàng.');
}

/* ---- a page tested in a browser: livePort is the extension (extension/bg.js) with one drawn tab in it ---- */
const page = { step: 0, name: '', x: 0, y: 0, hits: 0 }; // what the pretend tab shows; you can click and type in it
let port = null, tabs = 0; // the page that listens · tabs opened so far
function drawPage() {
  const cv = document.createElement('canvas'), g = cv.getContext('2d'), w = cv.width = 1280, h = cv.height = 800;
  g.drawImage(shotOf(w, h), 0, 0);
  g.fillStyle = '#33405c'; g.font = '500 22px sans-serif'; g.fillText(page.name || 'Email', 450, 325); g.fillText(page.step > 1 ? '••••••••' : 'Mật khẩu', 450, 429);
  g.fillStyle = '#ffffff'; g.fillText(page.step > 2 ? 'Đang đăng nhập…' : `Đăng nhập${page.hits ? ` (${page.hits})` : ''}`, 450, 533);
  g.fillStyle = '#e05a7a'; g.beginPath(); g.arc(page.x, page.y, 9 + 3 * Math.sin(performance.now() / 160), 0, 7); g.fill();
  return cv.toDataURL('image/jpeg', .7).split(',')[1];
}
function livePort() {
  let hear = () => {}, tab = null, level = 'pause', due = true, over = false, at = 0;
  const say = m => setTimeout(() => over || hear(m));
  const loop = now => {
    if (over) return; requestAnimationFrame(loop);
    if (tab == null || level === 'pause' || !due || now - at < (level === 'full' ? 0 : 200)) return;
    due = false; at = now; say({ t: 'frame', tab, data: drawPage(), w: 1280, h: 800 });
  };
  requestAnimationFrame(loop); say({ t: 'hello', v: 2, tabs: [] });
  return port = {
    onMessage: { addListener(f) { hear = f; } }, onDisconnect: { addListener() {} }, disconnect() { over = true; },
    postMessage(m) {
      if (m.t === 'show') { if (tab !== m.tab) say({ t: 'name', tab: m.tab, title: 'Đăng nhập · example.test', url: 'https://example.test/login' }); tab = m.tab; level = m.level; due = true; }
      else if (m.t === 'drop') tab = null;
      else if (m.t === 'ack') due = true;
      else if (m.kind === 'mouse') { Object.assign(page, { x: m.x, y: m.y }); if (m.type === 'mousePressed') page.hits++; }
      else if (m.kind === 'text') page.name += m.text;
      else if (m.key === 'Backspace' && m.type !== 'keyUp') page.name = page.name.slice(0, -1);
    }, opened: () => say({ t: 'tab', tab: ++tabs }),
  };
}
async function browser(c, desk, go) {
  Object.assign(page, { step: 0, name: '', x: 640, y: 120, hits: 0 });
  desk.update(c, { busy: 'đang mở trang…' }); desk.mood(c, 'type', 'test nè!');
  desk.log(c, '› mcp__browser__navigate'); await go.step(600); port?.opened(); await go.step(1500);
  for (const [tool, name, x, y] of [['type', 'minh@example.test', 600, 315], ['type', 'minh@example.test', 600, 420], ['click', 'minh@example.test', 640, 525]]) {
    desk.log(c, `› mcp__browser__${tool}`); page.step++; page.name ||= name;
    for (let i = 1, { x: a, y: b } = page; i <= 20; i++) { page.x = a + (x - a) * i / 20; page.y = b + (y - b) * i / 20; await go.step(40); }
    await go.step(1500);
  }
  await finish(c, desk, go, 'Đã test trang đăng nhập: gõ email, mật khẩu rồi bấm **Đăng nhập**. Trang chuyển đúng, không có lỗi.');
}

// commit / PR / deploy: the steps run on the card that asked for them, then Claude suggests what could come next
async function action(c, desk, go, it, kind) {
  const A = ACTIONS[kind], run = desk.run(c, { label: A.label, steps: A.steps });
  desk.mood(c, 'type', kind === 'deploy' ? 'build…' : 'đang làm…');
  for (let i = 0; i < A.steps.length; i++) { await go.step(1000); run?.step(i + 1); }
  await finish(c, desk, go, A.result, { next: kind === 'commit' ? { ask: 'Deploy lên staging?', actions: [{ label: 'Deploy' }, { label: 'Mở PR', prompt: 'mở PR' }] } : null },
    kind === 'deploy' ? 'lên sóng! 🚀' : 'xong ✨');
}

const SCENES = { chat, compact, hung, doc, mockup, media, plan, files, tidy, devlog, task, mcp, browser, outside };
