// Đo độ mượt của bàn khi có nhiều card: 50, 100, 200 card, và 200 card trong đó 20 card đang chạy (docs/CAI-THIEN.md, N3).
//   node scripts/perf-check.mjs [--out <thư mục>] [--browser <đường dẫn Edge hoặc Chrome>] [--quick] [--soak <giây>] [--headed]
// Cùng cách với scripts/ui-check.mjs: tự bật daemon ở cổng trống với thư mục nhà tạm, mở bản ?mock trong một trình duyệt riêng với hồ sơ
// tạm, lái qua cổng gỡ lỗi, rồi dọn hết. Không gọi Claude, không sửa gì của app: bàn mẫu được dựng từ đây qua `desk.clear` và
// `desk.restore`, đúng đường mà bàn đã lưu quay lại. Kết quả: ket-qua.json và ket-qua.md trong thư mục --out.
//   --quick   thử nhanh xem script còn chạy không: một cỡ bàn, 2 lần lặp, 10 giây theo dõi bộ nhớ. Số của nó không dùng để kết luận
//   --soak    số giây theo dõi bộ nhớ với 20 card đang chạy (mặc định 300)
//   --headed  mở cửa sổ thật thay vì chạy không giao diện
// Không nằm trong scripts/test.mjs: đây là đo, không phải kiểm đúng sai. Đừng chạy hai bản cùng lúc trên một máy.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { cpus, platform, release, tmpdir, totalmem } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const flag = k => process.argv.includes(k), arg = k => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const QUICK = flag('--quick'), HEADED = flag('--headed'), REPS = QUICK ? 2 : 5, SECS = QUICK ? 1 : 1.5, SOAK = +(arg('--soak') ?? (QUICK ? 10 : 300));
const CASES = QUICK ? [[50, 3]] : [[50, 3], [100, 3], [200, 3], [200, 20]]; // [số card, trong đó bao nhiêu card đang chạy]
const W = 1920, H = 1080, FAR = .35; // cỡ trang; FAR: mức thu nhỏ nhất của bàn, lúc nhìn thấy nhiều card nhất
const E = process.env;
const browser = arg('--browser') ?? [
  E['ProgramFiles(x86)'] && join(E['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
  E.ProgramFiles && join(E.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'),
  E.ProgramFiles && join(E.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
  E.LOCALAPPDATA && join(E.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium',
].find(p => p && existsSync(p));
if (!browser || !existsSync(browser)) { console.error(`Không thấy ${browser ?? 'Edge hay Chrome'}. Chỉ đường bằng --browser <đường dẫn>.`); process.exit(2); }

const out = arg('--out') ?? mkdtempSync(join(tmpdir(), 'deskpocket-perf-'));
mkdirSync(out, { recursive: true });
const home = mkdtempSync(join(tmpdir(), 'deskpocket-home-')), profile = mkdtempSync(join(tmpdir(), 'deskpocket-edge-'));
const freePort = () => new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const up = async (url, what) => { for (let i = 0; i < 100; i++, await sleep(200)) try { return await fetch(url); } catch {} throw new Error(what + ' không lên'); };

const kids = [];
const run = (cmd, args, env) => { const k = spawn(cmd, args, { cwd: root, env, stdio: 'ignore' }); kids.push(k); return k; };
const gone = k => new Promise(ok => k.exitCode !== null || k.signalCode ? ok() : k.once('exit', ok));
async function tidyUp() {
  for (const k of kids) try { k.kill(); } catch {}
  await Promise.race([Promise.all(kids.map(gone)), sleep(5000)]);
  for (const d of [home, profile]) try { rmSync(d, { recursive: true, force: true, maxRetries: 40, retryDelay: 300 }); } catch (e) { console.error(`Chưa xóa được ${d}: ${e.code}`); }
}
process.once('SIGINT', () => tidyUp().then(() => process.exit(130)));

/* ===== một phiên của cổng gỡ lỗi ===== */
async function cdp(url) {
  const ws = new WebSocket(url), wait = new Map(), on = new Map(); let id = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('không nối được cổng gỡ lỗi')); });
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } else on.get(m.method)?.(m.params);
  };
  return { on: (k, f) => on.set(k, f), send: (method, params = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); }) };
}

/* ===== phần chạy trong trang: dựng bàn mẫu, ghi thời gian khung hình ===== */
async function inPage() {
  const st = await import('/src/state.js'), { backend } = await import('/src/mock.js');
  const raf = () => new Promise(r => requestAnimationFrame(r)), task = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  const long = []; new PerformanceObserver(l => long.push(...l.getEntries())).observe({ type: 'longtask' });
  const SAY = ['Cookie `session` thiếu `SameSite=None`, nên trình duyệt bỏ nó khi quay về từ trang đăng nhập.', 'Phần này đọc lại toàn bộ danh sách mỗi lần có thay đổi, nên càng nhiều đơn hàng càng chậm.',
    'Mình đã thử ba cách và đo lại từng cách trên cùng một bộ dữ liệu mẫu.', 'Cách thứ hai ít đụng tới code cũ nhất, và quay lại được nếu có gì sai.', 'Bộ test chạy qua hết, trừ một ca phụ thuộc giờ của máy.'];
  const CODE = '```js\nexport async function load(id) {\n  const row = await db.find(id);\n  if (!row) throw new Error(`không thấy ${id}`);\n  return { ...row, at: Date.now() };\n}\n```';
  const TABLE = '| Cách | Thời gian | Ghi chú |\n|---|---|---|\n| Giữ nguyên | 900 ms | đọc cả bảng |\n| Thêm chỉ mục | 140 ms | thêm 12 MB |\n| Nhớ đệm | 35 ms | phải xóa đúng lúc |';
  const text = n => Array.from({ length: 1 + n % 4 }, (_, i) => [SAY[(n + i) % 5], `## Bước ${i + 1}\n\n- ${SAY[(n + i + 1) % 5]}\n- ${SAY[(n + i + 2) % 5]}\n- **Kết quả:** ổn`, i ? CODE : SAY[(n + 3) % 5], n % 3 ? `1. ${SAY[n % 5]}\n2. ${SAY[(n + 2) % 5]}` : TABLE][(n + i) % 4]).join('\n\n');
  const LINES = ['+', '-', ' ', ' ', '+'].map((k, i) => ({ k, t: `  const dong${i} = await doc(${i});` }));
  const data = (n, extra) => ({ id: 'd' + (1000 + n), type: 'work', status: 'done', title: ['Sửa lỗi đăng nhập trên Safari', 'Tối ưu danh sách đơn hàng', 'Viết lại README', 'So sánh hai thư viện biểu đồ', 'Dọn biến môi trường'][n % 5] + ' ' + n,
    cfg: { model: 'opus', mode: 'ask', effort: 'high', folder: ['~/Projects/website', '~/Projects/deskpocket'][n % 2] },
    turns: Array.from({ length: [1, 3, 2, 6, 1, 4][n % 6] }, (_, i) => ({ id: `t${n}-${i}`, text: `Câu ${i + 1}: ${SAY[(n + i) % 5]}`, body: text(n + i), state: 'done', atts: [], events: [], lists: [],
      logs: Array.from({ length: (n + i) % 5 }, (_, j) => `› Read src/file-${j}.js`) })), ...extra });
  // Mười card một cụm: 8 việc (card đầu, card con, cháu), 1 card Thành quả ghim cạnh, 1 ghi chú. Cụm 1 và 2 (hoặc 1/5 số cụm) nằm trong khung đang mở, một cụm trong khung gập, một khung nhỏ nữa
  function plan(N) {
    const X = 520, Y = 760, rows = [], notes = [], C = N / 10, across = Math.ceil(Math.sqrt(C * 1.1)); let n = 0;
    const groups = [{ id: 'g-lon', name: 'Khung lớn', cards: [] }, { id: 'g-gap', name: 'Khung gập', cards: [], folded: true }, { id: 'g-nho', name: 'Khung nhỏ', cards: [] }];
    const big = Math.max(1, Math.round(C / 5));
    for (let c = 0; c < C; c++) {
      const x0 = (c % across) * X * 4, y0 = Math.floor(c / across) * Y * 3, g = c < big ? groups[0] : c === big ? groups[1] : c === big + 1 ? groups[2] : null;
      const add = (cx, cy, parent, extra, pins) => { const d = data(n++, extra); rows.push({ d, parent, at: { x: x0 + cx * X, y: y0 + cy * Y, moved: true, slot: n % 4, ...(pins && { pins }) } }); if (!parent) g?.cards.push(d.id); return d.id; };
      const a = add(0, 0, null, { changes: [{ path: 'src/a.js', status: 'modified', add: 2, del: 1, lines: LINES }, { path: 'src/b.js', status: 'added', add: 5, del: 0, lines: LINES }] }, { changes: { x: x0 + X, y: y0 + 2 * Y, moved: true } });
      const b = add(1, 0, a); add(2, 0, b); add(1, 1, a); // một việc ba tầng
      const e = add(0, 1, null); add(0, 2, null); add(2, 1, null); add(2, 2, null); void e;
      notes.push({ x: x0 + 3 * X, y: y0, text: `Ghi chú ${c}\n${SAY[c % 5]}` });
    }
    return { rows, notes, groups };
  }
  const P = globalThis.PERF = {
    st, raf, long, desk: globalThis.__desk, running: [],
    // each: mỗi card một task, như khi daemon gửi từng tin; không thì cả bàn một mạch → {sync, stable} ms kể từ lúc gọi
    async build(N, busy, each) {
      P.stopFeed(); const { rows, notes, groups } = plan(N), desk = P.desk, made = new Map(); await P.quiet();
      const t0 = performance.now(); long.length = 0;
      desk.clear('claude', { cam: { x: 60, y: 60, k: 1 }, cards: Object.fromEntries(rows.map(r => [r.d.id, 1])), notes, groups });
      for (const r of rows) { made.set(r.d.id, desk.restore(r.d, { on: 'claude', parent: made.get(r.parent), at: r.at })); if (each) await task(); }
      const sync = performance.now() - t0; await raf(); await raf(); await task(); const first = performance.now() - t0;
      await P.quiet(); const stable = Math.max(first, ...long.map(e => e.startTime + e.duration - t0));
      const all = [...made.values()]; if (all.some(c => !c)) throw new Error('có card không dựng được');
      // card đang chạy trải đều trên bàn, bỏ qua khung gập; trạng thái và nhân vật như src/bridge.js đặt
      const can = all.filter(st.onShow); P.running = Array.from({ length: busy }, (_, i) => can[Math.floor(i * can.length / busy)]);
      P.running.forEach((c, i) => { desk.update(c, { status: 'working', busy: 'đang đọc file…' }); desk.turn(c, { id: `r${i}`, text: 'Làm tiếp giúp mình' }); desk.log(c, '› Read src/app.js'); desk.mood(c, 'type'); });
      await P.quiet(); return { sync, stable };
    },
    async quiet(ms = 400) { for (let t = performance.now(); performance.now() - t < ms;) { const n = long.length; await new Promise(r => setTimeout(r, 100)); if (long.length > n) t = performance.now(); } },
    count: () => ({ card: document.querySelectorAll('.card').length, viec: document.querySelectorAll('.card.work').length, dom: document.querySelectorAll('*').length, nutTrongTrang: (() => { const w = document.createTreeWalker(document); let n = 1; while (w.nextNode()) n++; return n; })(), duongNoi: document.querySelectorAll('.eg').length,
      trongTam: [...st.cards.values()].filter(c => { const r = c.el.getBoundingClientRect(); return st.onShow(c) && r.right > 0 && r.left < innerWidth && r.bottom > 52 && r.top < innerHeight; }).length }),
    cam(x, y, k) { Object.assign(st.cam, { x, y, k }); document.querySelector('#board').dispatchEvent(new WheelEvent('wheel', { deltaX: 0, deltaY: 0, cancelable: true, bubbles: true })); },
    // thời gian giữa hai khung hình liên tiếp, từ start tới stop
    // `doi`: bao nhiêu trạng thái khác nhau của camera, vật đang kéo và ô quét đã hiện ra, để biết thao tác có thật sự chạy
    start() { const me = P.on = {}, dt = P.dt = [], seen = P.seen = new Set(), held = document.getElementsByClassName('dragging'), box = document.querySelector('#marquee').style; let last = 0;
      const f = now => { if (P.on !== me) return; if (last) dt.push(now - last); last = now; seen.add(st.world.style.transform + held[0]?.style.left + held[0]?.style.top + box.width); requestAnimationFrame(f); }; requestAnimationFrame(f); },
    stop() { P.on = null; return P.dt; },
    // một thao tác bấm: sync = thời gian chạy ngay trong lúc bấm; seen = tới khi khung hình đầu tiên sau đó xong; worst = khung dài nhất trong `ms` sau đó
    async op(fn, ms = 800) { await P.quiet(200); P.start(); await raf(); await raf(); const t0 = performance.now(); fn(); const sync = performance.now() - t0; await raf(); await task(); const seen = performance.now() - t0; await new Promise(r => setTimeout(r, ms)); return { sync, seen, worst: Math.max(...P.stop()) }; },
    // một điểm bấm được: trên card thứ `i` đang thấy, trên đầu khung lớn, hoặc trên nền trống
    at(what) {
      const ok = { card: e => e.closest('.card.work') && !e.closest('input,textarea,button,select,label,a,summary,[contenteditable],.thread,.planbox,.rsz,.confirm') && !st.cardOf(e)?.parent, group: e => e.closest('.gh') && !e.closest('button,input'), empty: e => e.id === 'board' || e.id === 'world' }[what];
      for (let y = 300; y < innerHeight - 200; y += 7) for (let x = 300; x < innerWidth - 300; x += 11) { const e = document.elementFromPoint(x, y); if (e && ok(e)) return [x, y]; }
      return null;
    },
    // chữ về dồn dập: mỗi 16 ms một từ cho mỗi card, thỉnh thoảng một dòng công cụ
    feed(cs, every = 16) { let i = 0; P.timer = setInterval(() => { for (const c of cs) { P.desk.stream(c, SAY[i % 5].split(' ')[i % 7] + (i % 40 === 39 ? '\n\n' : ' ')); if (i % 60 === 59) P.desk.log(c, '› Read src/app.js'); } i++; }, every); },
    stopFeed() { clearInterval(P.timer); },
    // những gì đổi trong DOM mà không thuộc card `c`
    watch(c) { const n = { cardKhac: 0, duongNoi: 0, khac: 0 }; const o = new MutationObserver(l => { for (const m of l) { const e = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (c.el.contains(e)) continue; e?.closest('.card') ? n.cardKhac++ : e?.closest('.edges') ? n.duongNoi++ : n.khac++; } });
      o.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); return () => { o.disconnect(); return n; }; },
    async close50() { for (const c of [...st.cards.values()].filter(c => c.type === 'work' && !c.parent).concat([...st.cards.values()].filter(c => c.type === 'work')).slice(0, 50)) await backend.close(c, P.desk, [c]); },
  };
}

/* ===== tính ===== */
const sorted = l => [...l].sort((a, b) => a - b), pct = (l, p) => sorted(l)[Math.min(l.length - 1, Math.floor(l.length * p))], med = l => pct(l, .5), r1 = v => v == null ? null : Math.round(v * 10) / 10;
const both = l => ({ giua: r1(med(l)), xau: r1(Math.max(...l)) }); // trung vị và giá trị xấu nhất của các lần lặp
const frames = dt => ({ khung: dt.length, p50: med(dt), p95: pct(dt, .95), max: Math.max(...dt), tren33: dt.filter(d => d > 33.4).length, tren50: dt.filter(d => d > 50).length, fps: 1000 * dt.length / dt.reduce((a, b) => a + b, 0) });
const fold = runs => Object.fromEntries(Object.keys(runs[0]).map(k => [k, both(runs.map(r => r[k]))]));

const report = { luc: new Date().toISOString(), may: `${cpus()[0].model.trim()}, ${cpus().length} luồng, ${Math.round(totalmem() / 2 ** 30)} GB`, he: `${platform()} ${release()}`, cua: `${W}×${H}, hệ số 1`, lap: REPS, giay: SECS, ca: [] };
// cả máy đang bận bao nhiêu % trong một giây, kể cả việc của người khác: số đo trên máy đang bận thì không tin được
const busyNow = async () => { const sum = () => cpus().reduce(([i, a], { times: t }) => [i + t.idle, a + t.user + t.nice + t.sys + t.irq + t.idle], [0, 0]), a = sum(); await sleep(1000); const b = sum(); return Math.round(100 * (1 - (b[0] - a[0]) / (b[1] - a[1]))); };
const errors = []; let failed = null;
try {
  report.mayBanTruoc = await busyNow() + '%';
  const appPort = await freePort(), bugPort = await freePort();
  run(process.execPath, ['daemon/server.js', '--port', String(appPort)], { PATH: E.PATH, HOME: home, USERPROFILE: home, TMPDIR: home, TEMP: home, TMP: home, ANTHROPIC_BASE_URL: 'http://127.0.0.1:9',
    ...(process.platform === 'win32' && { SystemRoot: E.SystemRoot, APPDATA: join(home, 'AppData', 'Roaming'), LOCALAPPDATA: join(home, 'AppData', 'Local') }) });
  await up(`http://localhost:${appPort}/`, 'daemon');
  run(browser, [...(HEADED ? [] : ['--headless=new']), `--remote-debugging-port=${bugPort}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', // tiện ích cài sẵn cho cả máy có thể tự mở tab che trang đang đo: trang bị che thì ngừng vẽ
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', 'about:blank']);
  const tab = (await (await up(`http://127.0.0.1:${bugPort}/json/list`, 'trình duyệt')).json()).find(t => t.type === 'page');
  const whole = await cdp((await (await fetch(`http://127.0.0.1:${bugPort}/json/version`)).json()).webSocketDebuggerUrl), page = await cdp(tab.webSocketDebuggerUrl), { send } = page;
  page.on('Runtime.exceptionThrown', p => errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text));
  page.on('Runtime.consoleAPICalled', p => p.type === 'error' && errors.push(p.args.map(a => a.value ?? a.description).join(' ')));
  const ev = async expr => {
    let t; const late = new Promise((_, no) => { t = setTimeout(() => no(new Error('trang không trả lời sau 120 giây: cửa sổ bị che, hay màn hình đã tắt?')), 120e3); });
    const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), late]).finally(() => clearTimeout(t));
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Performance.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); // máy có thể đang tắt hiệu ứng: đo lúc có hiệu ứng
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  // app gọi backend.open(desk) khi backend có hàm đó (bản mock không có): lấy `desk` ra từ đây, không sửa src/
  // Tiện ích trình duyệt giả của bản mock giữ một vòng requestAnimationFrame chạy mãi, bản thật không có: coi như máy chưa cài tiện ích, không thì số lúc đứng yên sai
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.search.includes('mock'))import('/src/mock.js').then(({backend})=>{backend.open=d=>{globalThis.__desk=d};
    backend.livePort=()=>null})` });
  const open = async () => {
    await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: `http://localhost:${appPort}/?mock` });
    for (let i = 0; !await ev(`!!globalThis.__desk&&!document.querySelector('#splash')`); i++) { if (i > 150) throw new Error('app không lên, hoặc không lấy được desk'); await sleep(100); }
    await ev(`(${inPage})()`);
  };
  await open();
  const gpu = await whole.send('SystemInfo.getInfo');
  Object.assign(report, { trinhDuyet: await ev('navigator.userAgentData?.brands.map(b=>b.brand+" "+b.version).join(", ")||navigator.userAgent'), ban: (await whole.send('Browser.getVersion')).product, kieu: HEADED ? 'có cửa sổ' : 'không giao diện',
    gpu: gpu.gpu.devices.map(d => d.deviceString || `${d.vendorString} ${d.vendorId}:${d.deviceId}`).join('; '), gl: gpu.gpu.auxAttributes?.glRenderer, veBangGpu: gpu.gpu.featureStatus?.gpu_compositing, rasterGpu: gpu.gpu.featureStatus?.rasterization });
  console.log(`${report.may}\n${report.ban}, ${report.kieu}, ${report.cua}\nGPU: ${report.gl ?? report.gpu}; ghép lớp: ${report.veBangGpu}, raster: ${report.rasterGpu}\nKết quả: ${out}\n`);

  /* chuột: chờ trang xử lý xong mỗi lần nhích rồi mới nhích tiếp, nên trang chậm thì ít khung hơn, không dồn hàng */
  const mouse = (type, x, y, buttons = 0, modifiers = 0, more) => send('Input.dispatchMouseEvent', { type, x, y, modifiers, button: buttons || type === 'mouseReleased' ? 'left' : 'none', buttons, ...(type !== 'mouseMoved' && { clickCount: 1 }), ...more });
  // Chỉ khoảng này được đo: tìm chỗ bấm, nhấn xuống và thả ra nằm ngoài. `probe`: máy ghi đang bật cho lượt này (timeline hoặc lấy mẫu CPU)
  let probe = null;
  const during = async step => {
    await probe?.start(); const a = await metrics(); await ev('PERF.start()');
    for (const t0 = Date.now(); Date.now() - t0 < SECS * 1000;) await step((Date.now() - t0) / 1000);
    const f = frames(await ev('PERF.stop()')), b = await metrics(), d = k => (b[k] - a[k]) / f.khung; await probe?.stop();
    return { ...f, doi: await ev('PERF.seen.size'), ban: 1000 * d('TaskDuration'), js: 1000 * d('ScriptDuration'), style: 1000 * d('RecalcStyleDuration'), layout: 1000 * d('LayoutDuration'), lanLayout: d('LayoutCount') };
  };
  const round = (x, y, r) => t => [x + r * Math.sin(t * 5), y + r * .6 * Math.sin(t * 7)]; // đường đi của tay: vòng quanh chỗ bấm
  const drag = async (what, r, mod = 0) => {
    const p = await ev(`PERF.at('${what}')`); if (!p) throw new Error('không thấy chỗ bấm: ' + what);
    const go = round(...p, r); await mouse('mouseMoved', ...p, 0, mod); await mouse('mousePressed', ...p, 1, mod);
    const f = await during(t => mouse('mouseMoved', ...go(t), 1, mod));
    await mouse('mouseMoved', ...p, 1, mod); await mouse('mouseReleased', ...p, 0, mod); return f;
  };
  const wheel = (x, y, dx, dy, mod = 0) => mouse('mouseWheel', x, y, 0, mod, { deltaX: dx, deltaY: dy });
  const cam = async (x, y, k) => { await ev(`PERF.cam(${x},${y},${k})`); await ev('PERF.quiet(200)'); };
  const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const cpuOf = async () => { const m = {}; for (const p of (await whole.send('SystemInfo.getProcessInfo')).processInfo) m[p.type] = (m[p.type] ?? 0) + p.cpuTime; return m; };
  const cpu = async secs => { const k0 = (await metrics()).RecalcStyleCount, a = await cpuOf(), t0 = Date.now(); await sleep(secs * 1000); const b = await cpuOf(), k1 = (await metrics()).RecalcStyleCount, s = (Date.now() - t0) / 1000, d = k => 100 * ((b[k] ?? 0) - (a[k] ?? 0)) / s; return { trang: d('renderer'), gpu: d('GPU'), kieu: (k1 - k0) / s, /* số lần tính lại kiểu mỗi giây: gần 60 là trang vẽ không nghỉ */ tong: Object.keys(b).reduce((n, k) => n + d(k), 0) }; };
  const memory = async () => {
    await send('HeapProfiler.collectGarbage'); await send('HeapProfiler.collectGarbage'); const m = await metrics(), ids = (await whole.send('SystemInfo.getProcessInfo')).processInfo;
    // bộ nhớ riêng của từng tiến trình (Windows: private bytes; macOS: cột MEM của top), không cộng phần dùng chung nhiều lần
    let own = new Map(); const unit = { K: 1 / 1024, M: 1, G: 1024 };
    try { own = process.platform === 'win32' ? new Map(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${ids.map(p => p.id).join(',')} -ErrorAction SilentlyContinue | % { "$($_.Id) $($_.PrivateMemorySize64)" }`], { encoding: 'utf8' }).trim().split(/\r?\n/).map(l => l.split(' ')).map(([i, v]) => [+i, v / 2 ** 20]))
      : new Map([...execFileSync('top', ['-l', '1', '-stats', 'pid,mem'], { encoding: 'utf8' }).matchAll(/^(\d+)\*?\s+(\d+)([KMG])/gm)].map(([, i, v, u]) => [+i, v * unit[u]])); } catch {}
    const sum = l => own.size ? Math.round(l.reduce((n, p) => n + (own.get(p.id) ?? 0), 0)) : null;
    return { heap: r1(m.JSHeapUsedSize / 2 ** 20), nut: m.Nodes, nghe: m.JSEventListeners, trangMB: sum(ids.filter(p => p.type === 'renderer')), gpuMB: sum(ids.filter(p => p.type === 'GPU')), tatCaMB: sum(ids) };
  };
  const times = async (f, n = REPS) => { const l = []; for (let i = 0; i < n; i++) l.push(await f(i)); return l; };

  /* nguyên nhân: một lượt ghi timeline (thời gian riêng của từng việc) và một lượt lấy mẫu CPU (hàm nào), tách khỏi lượt đo vì chúng làm chậm */
  const trace = async f => {
    const evs = []; whole.on('Tracing.dataCollected', p => evs.push(...p.value)); const done = new Promise(r => whole.on('Tracing.tracingComplete', r));
    probe = { start: () => whole.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.stack', 'disabled-by-default-devtools.timeline.frame', 'blink.user_timing'], excludedCategories: ['*'] } }), stop: () => whole.send('Tracing.end').then(() => done) };
    let r; try { r = await f(); } finally { probe = null; }
    const by = {}; for (const e of evs) if (e.name === 'FireAnimationFrame') by[e.pid] = (by[e.pid] ?? 0) + 1; // tiến trình của trang: nơi khung hình của app chạy
    const pid = +Object.entries(by).sort((a, b) => b[1] - a[1])[0]?.[0], viec = {}, layoutBoi = {}, byThread = new Map();
    for (const e of evs) if (e.ph === 'X') { const k = e.pid + ':' + e.tid; byThread.has(k) ? byThread.get(k).push(e) : byThread.set(k, [e]); }
    for (const l of byThread.values()) { // thời gian riêng = trừ việc con nằm trong nó
      const st = []; l.sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0));
      for (const e of l) { while (st.length && st.at(-1).ts + st.at(-1).dur <= e.ts) st.pop(); e.self = e.dur ?? 0; if (st.length) st.at(-1).self -= e.dur ?? 0; st.push(e); }
      for (const e of l) {
        if (e.name === 'RunTask' || e.pid !== pid && e.name !== 'GPUTask') continue;
        const v = viec[e.name] ??= { n: 0, ms: 0, pt: 0 }; v.n++; v.ms += e.self / 1000; v.pt += e.args.elementCount ?? 0; // pt: số phần tử bị tính lại kiểu
        const top = e.name === 'Layout' && (e.args.beginData?.stackTrace ?? e.args.data?.stackTrace)?.[0]; if (e.name === 'Layout') { const k = top ? `${top.functionName || '(vô danh)'} ${top.url.split('/').pop()}:${top.lineNumber}` : 'cuối khung hình (không bị ép)'; const x = layoutBoi[k] ??= { n: 0, ms: 0 }; x.n++; x.ms += e.dur / 1000; }
      }
    }
    const top = (o, k) => Object.entries(o).sort((a, b) => b[1].ms - a[1].ms).slice(0, k).map(([ten, v]) => ({ ten, moiKhung: r1(v.ms / r.khung * 10) / 10, lan: r1(v.n / r.khung), ...(v.pt && { phanTu: Math.round(v.pt / r.khung) }) }));
    const ve = k => evs.filter(e => e.pid === pid && e.name === k).length;
    return { khung: r.khung, p50: r1(r.p50), p95: r1(r.p95), veRa: ve('DrawFrame'), rot: ve('DroppedFrame'), viec: top(viec, 14), layoutBoi: top(layoutBoi, 8) };
  };
  await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 500 });
  const profile2 = async f => {
    let p, r; probe = { start: () => send('Profiler.start'), stop: async () => { p = (await send('Profiler.stop')).profile; } };
    try { r = await f(); } finally { probe = null; }
    const by = new Map(p.nodes.map(n => [n.id, n])), up = new Map(); for (const n of p.nodes) for (const k of n.children ?? []) up.set(k, n.id);
    const self = {}, total = {}, name = n => `${n.callFrame.functionName || '(vô danh)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
    p.samples.forEach((id, i) => { const ms = (p.timeDeltas[i + 1] ?? 0) / 1000, seen = new Set(); let n = by.get(id); if (['(idle)', '(root)', '(program)'].includes(n.callFrame.functionName)) return; self[name(n)] = (self[name(n)] ?? 0) + ms;
      for (let k = id; k != null; k = up.get(k)) { const s = name(by.get(k)); if (!seen.has(s) && by.get(k).callFrame.url.includes('/src/')) { seen.add(s); total[s] = (total[s] ?? 0) + ms; } } });
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([ten, ms]) => ({ ten, moiKhung: Math.round(ms / r.khung * 100) / 100 }));
    return { tong: top(total), rieng: top(self) };
  };

  /* mốc: bàn trống, để biết sàn của máy và trình duyệt này */
  await mouse('mouseMoved', 5, 500);
  const gestures = {
    'Kéo dời bàn, 100%': [async () => cam(60, 60, 1), () => drag('empty', 260)],
    'Kéo dời bàn, 35%': [async () => cam(60, 80, FAR), () => drag('empty', 260)],
    'Thu phóng, 35% ↔ 160%': [async () => cam(60, 80, FAR), async () => { const f = await during(t => wheel(900, 500, 0, Math.floor(t / .75) % 2 ? 9 : -9, 2)); return f; }],
    'Kéo một card, 100%': [async () => cam(60, 60, 1), () => drag('card', 160)],
    'Kéo khung lớn, 35%': [async () => cam(400, 330, FAR), () => drag('group', 160)],
    'Quét chọn, 35%': [async () => cam(60, 80, FAR), async () => { const f = await drag('empty', 260, 8); await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); return f; }],
    'Rê chuột qua các card, 35%': [async () => cam(60, 80, FAR), () => during(t => mouse('mouseMoved', 960 + 800 * Math.sin(t * 3), 560 + 380 * Math.sin(t * 4.3)))],
    'Đứng yên': [async () => cam(60, 80, FAR), () => during(() => sleep(100))],
  };
  const gesture = async name => { const [set, go] = gestures[name]; await set(); return go; };
  report.moc = { boNho: await memory() }; for (const g of ['Kéo dời bàn, 100%', 'Đứng yên']) { const go = await gesture(g); report.moc[g] = fold(await times(go)); }
  const say = (k, v) => console.log(`  ${k.padEnd(34)} ${v}`), line = f => `${f.fps.giua} khung/giây · p50 ${f.p50.giua} · p95 ${f.p95.giua} (xấu ${f.p95.xau}) · >33ms ${f.tren33.giua} · >50ms ${f.tren50.giua} · bận ${f.ban.giua} ms/khung`;
  console.log('Bàn trống'); say('Kéo dời bàn', line(report.moc['Kéo dời bàn, 100%']));

  for (const [N, busy] of CASES) {
    const c = { card: N, dangChay: busy, mayBanTruoc: 0, luot: {}, bam: {}, nguyenNhan: {} }; report.ca.push(c);
    await open(); c.mayBanTruoc = await busyNow(); // trang mới, bàn trống: hầu hết là việc khác của máy
    console.log(`\n${N} card, ${busy} đang chạy (trước đó máy bận ${c.mayBanTruoc}%)`);
    await ev(`PERF.build(${N},${busy},false)`); await cam(60, 80, FAR); c.dem = await ev('PERF.count()'); if (c.dem.card !== N) throw new Error(`bàn có ${c.dem.card} card, cần ${N}`);
    c.boNho = await memory(); say('Bộ nhớ, trang mới', JSON.stringify({ ...c.dem, ...c.boNho }));
    c.dungMotMach = fold(await times(() => ev(`PERF.build(${N},${busy},false)`))); c.dungTungCard = fold(await times(() => ev(`PERF.build(${N},${busy},true)`)));
    say('Dựng bàn (ms)', `một mạch ${c.dungMotMach.stable.giua} (xấu ${c.dungMotMach.stable.xau}) · từng card ${c.dungTungCard.stable.giua} (xấu ${c.dungTungCard.stable.xau})`);
    c.boNhoSau = await memory(); say('Bộ nhớ sau 10 lần dựng lại', JSON.stringify(c.boNhoSau));
    await ev('PERF.close50()'); await cam(60, 80, FAR);
    writeFileSync(join(out, `ban-${N}-${busy}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

    for (const g of Object.keys(gestures)) { const go = await gesture(g); c.luot[g] = fold(await times(go)); if (c.luot[g].doi.giua < 5 && !/^(Rê|Đứng)/.test(g)) throw new Error('thao tác không làm bàn đổi: ' + g); say(g, line(c.luot[g])); }
    // chữ về dồn dập: một card, rồi mọi card đang chạy; `khac`: DOM đổi ngoài card đó
    await cam(60, 80, FAR);
    const feed = (list, go) => async () => { await ev(`PERF.feed(${list});0`); try { return await go(); } finally { await ev('PERF.stopFeed()'); } };
    c.luot['Một card nhận chữ dồn dập'] = fold(await times(feed('[PERF.running[0]]', () => during(() => sleep(100)))));
    c.khac = await ev(`(async()=>{const off=PERF.watch(PERF.running[0]);PERF.start();PERF.feed([PERF.running[0]]);await new Promise(r=>setTimeout(r,2000));PERF.stopFeed();const khung=PERF.stop().length;return {khung,...off()}})()`);
    const pan = await gesture('Kéo dời bàn, 35%');
    c.luot[`${busy} card nhận chữ, vừa kéo bàn`] = fold(await times(feed('PERF.running,100', pan)));
    for (const g of Object.keys(c.luot).slice(-2)) say(g, line(c.luot[g])); say('DOM đổi ngoài card nhận chữ', JSON.stringify(c.khac));

    /* các nút bấm một lần */
    const op = (code, ms) => ev(`PERF.op(()=>{${code}},${ms ?? 800})`), $ = s => `document.querySelector('${s}')`;
    const bam = async (name, f) => { c.bam[name] = fold(await times(f)); say(name, `thấy sau ${c.bam[name].seen.giua} ms (xấu ${c.bam[name].seen.xau}) · khung dài nhất ${c.bam[name].worst.giua} (xấu ${c.bam[name].worst.xau})`); };
    await bam('Vừa màn hình', async i => { await cam(i * 50, 0, 1); return op(`${$('#tb-fit')}.click()`); });
    await bam('Mở ô Tìm card', async () => { const r = await op(`${$('#findbtn')}.click()`, 200); await ev(`${$('#findbtn')}.click()`); return r; });
    await ev(`${$('#findbtn')}.click()`);
    // ô tìm chờ 120 ms sau phím cuối rồi mới tìm: đo cú tìm đó qua khung dài nhất
    await bam('Gõ vào ô Tìm card', i => op(`const b=${$('#find input')};b.value='${['don hang', 'cookie', 'safari', 'bo nho', 'chi muc'][i]}';b.dispatchEvent(new Event('input'))`, 500));
    await ev(`${$('#findbtn')}.click()`);
    await bam('Mở kho Đã đóng, 50 mục', async () => { const r = await op(`${$('#tb-closed')}.click()`, 200); if (await ev(`document.querySelectorAll('.menu.shut li').length`) !== 50) throw new Error('kho không đủ 50 mục'); await ev(`${$('#tb-closed')}.click()`); return r; });
    await bam('Sắp xếp lại bàn', async () => { await ev(`${$('#tb-tidy')}.click()`); const r = await op(`${$('.menu.tidy .pri')}.click()`); await ev(`${$('#toast button')}.click()`); await ev('PERF.quiet()'); return r; });
    c.layoutMs = r1(await ev(`(()=>{const t=performance.now();for(let i=0;i<20;i++)JSON.stringify(PERF.desk.layout('claude'));return (performance.now()-t)/20})()`)); // src/bridge.js làm việc này mỗi giây

    /* đứng yên tốn bao nhiêu CPU (% của một lõi), và bỏ từng thứ chạy mãi thì còn bao nhiêu: chỉ bỏ trên trang đang đo */
    await cam(60, 80, FAR); await mouse('mouseMoved', 5, 500);
    const css = s => `(()=>{const e=document.createElement('style');e.className='bo';e.textContent=${JSON.stringify(s)};document.head.append(e)})()`;
    const FULL = CASES.at(-1)[0] === N && CASES.at(-1)[1] === busy, noSmil = `document.querySelectorAll('animateMotion').forEach(e=>e.remove())`, undo = `document.querySelectorAll('.bo').forEach(e=>e.remove())`;
    const idle = async (k, code) => { await ev(code + ';0'); await sleep(500); c.dungYen[k] = fold(await times(() => cpu(QUICK ? 1 : 3))); await ev(undo); };
    c.dungYen = {}; await idle('như app', '');
    if (FULL) { // chỉ ở ca cuối. Mỗi dòng bỏ đúng những gì nó ghi, không cộng dồn; animateMotion xóa rồi thì phải dựng lại bàn
      await idle('chỉ bỏ viền thở (.breathe)', css('.card.breathe{animation:none!important}'));
      await idle('bỏ mọi animation CSS', css('*,*::before,*::after{animation:none!important}'));
      await idle('chỉ bỏ animateMotion của đường nối', noSmil);
      await idle('bỏ cả viền thở và animateMotion', css('.card.breathe{animation:none!important}')); // animateMotion vừa bị xóa vẫn còn vắng: chỉ cần một trong hai còn chạy là trang vẽ không nghỉ
      await ev(`PERF.build(${N},0,false)`); await cam(60, 80, FAR);
      await idle('không card nào chạy', '');
      await idle('không card nào chạy, bỏ animateMotion', noSmil);
    }
    for (const [k, v] of Object.entries(c.dungYen)) say('CPU: ' + k, `trang ${v.trang.giua}% · GPU ${v.gpu.giua}% · tổng ${v.tong.giua}% (xấu ${v.tong.xau}%) · tính lại kiểu ${v.kieu.giua} lần/giây`);
    if (FULL) { // ghi timeline và lấy mẫu
      await ev(`PERF.build(${N},${busy},false)`);
      for (const g of Object.keys(gestures)) { const go = await gesture(g); c.nguyenNhan[g] = { ...await trace(go), cpu: await profile2(go) }; }
      await cam(60, 80, FAR); const go = () => during(() => sleep(100)), one = f => async () => { await ev('PERF.feed([PERF.running[0]]);0'); try { return await f(go); } finally { await ev('PERF.stopFeed()'); } };
      c.nguyenNhan['Một card nhận chữ dồn dập'] = { ...await one(trace)(), cpu: await one(profile2)() };
      const build = async () => { await probe.start(); await ev('PERF.start()'); await ev(`PERF.build(${N},${busy},true)`); const f = frames(await ev('PERF.stop()')); await probe.stop(); return f; }; c.nguyenNhan['Dựng bàn từng card'] = { ...await trace(build), cpu: await profile2(build) };
    }
  }

  /* bộ nhớ theo thời gian: 20 card đang chạy, mỗi giây mỗi card vẽ lại một lần mà không thêm chữ, nên phần tăng lên không phải do nội dung */
  const last = CASES.at(-1); await ev(`PERF.build(${last[0]},20,false)`); await cam(60, 80, FAR);
  await ev(`(()=>{let i=0;PERF.timer=setInterval(()=>{const c=PERF.running[i++%PERF.running.length];PERF.desk.update(c,{busy:'đang đọc file '+(i%7)+'…'})},50)})()`);
  report.boNhoTheoGiay = []; console.log(`\nBộ nhớ trong ${SOAK} giây`);
  for (let t = 0; t <= SOAK; t += Math.max(5, SOAK / 10)) { const m = { giay: Math.round(t), ...await memory() }; report.boNhoTheoGiay.push(m); say(m.giay + ' giây', JSON.stringify(m)); if (t < SOAK) await sleep(Math.max(5, SOAK / 10) * 1000); }
  await ev('PERF.stopFeed()');
  try { await Promise.race([whole.send('Browser.close'), sleep(2000)]); } catch {}
} catch (e) { failed = e; }
await tidyUp();
report.loi = errors;

/* bảng Markdown */
const cell = v => v ? `${v.giua} / ${v.xau}` : '', head = report.ca.map(c => `${c.card} card, ${c.dangChay} chạy`), table = (title, rows) => `\n### ${title}\n\n| | ${head.join(' | ')} |\n|---|${head.map(() => '---').join('|')}|\n${rows.map(([k, f]) => `| ${k} | ${report.ca.map(c => f(c) ?? '').join(' | ')} |`).join('\n')}\n`;
const names = k => [...new Set(report.ca.flatMap(c => Object.keys(c[k])))];
const luot = [['Khung/giây', 'fps'], ['p50 (ms)', 'p50'], ['p95 (ms)', 'p95'], ['Khung trên 33 ms', 'tren33'], ['Khung trên 50 ms', 'tren50'], ['Luồng chính bận mỗi khung (ms)', 'ban'], ['JS mỗi khung (ms)', 'js'], ['Layout mỗi khung (ms)', 'layout'], ['Số lần layout mỗi khung', 'lanLayout']];
const { ca, moc, boNhoTheoGiay, ...info } = report;
writeFileSync(join(out, 'ket-qua.json'), JSON.stringify(report, null, 1));
writeFileSync(join(out, 'ket-qua.md'), `${Object.entries(info).map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.length : v}`).join('\n')}\n\nMỗi ô: trung vị / xấu nhất của ${REPS} lần.\n`
  + table('Dựng bàn', [['Một mạch (ms)', c => cell(c.dungMotMach?.stable)], ['Từng card một (ms)', c => cell(c.dungTungCard?.stable)]])
  + luot.map(([t, k]) => table(t, names('luot').map(g => [g, c => cell(c.luot[g]?.[k])]))).join('')
  + table('Bấm một lần: tới khi thấy (ms)', names('bam').map(g => [g, c => cell(c.bam[g]?.seen)])) + table('Bấm một lần: khung dài nhất sau đó (ms)', names('bam').map(g => [g, c => cell(c.bam[g]?.worst)]))
  + table('Đứng yên: CPU, % của một lõi (trang · GPU · tổng)', [...new Set(ca.flatMap(c => Object.keys(c.dungYen ?? {})))].map(k => [k, c => { const v = c.dungYen?.[k]; return v && `${v.trang.giua} · ${v.gpu.giua} · ${v.tong.giua}`; }]))
  + table('Bộ nhớ và DOM', [['Máy bận trước khi đo (%)', c => c.mayBanTruoc], ['JS heap (MB)', c => c.boNho?.heap], ['Tiến trình trang (MB)', c => c.boNho?.trangMB], ['Tiến trình GPU (MB)', c => c.boNho?.gpuMB], ['Cả trình duyệt (MB)', c => c.boNho?.tatCaMB], ['Trang, sau khi dựng lại 10 lần (MB)', c => c.boNhoSau?.trangMB], ['Phần tử DOM', c => c.dem?.dom], ['Đường nối', c => c.dem?.duongNoi], ['Card trong tầm nhìn ở 35%', c => c.dem?.trongTam], ['Ghi bố cục (ms)', c => c.layoutMs]]));
console.log(failed ? `\n✕ Dừng giữa chừng: ${failed.stack}` : `\n✓ Đo xong. Bảng và số thô ở ${out}`);
if (errors.length) console.log(`✕ Console có ${errors.length} lỗi: ${errors.slice(0, 3).join(' | ')}`);
process.exit(failed || errors.length ? 1 : 0);
