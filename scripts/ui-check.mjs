// Thử giao diện trong một trình duyệt thật, không cần ai ngồi bấm: tìm card, khung, sắp xếp lại bàn, tìm và xem việc "Đã đóng", phiên Claude Code, bản riêng, chế độ điện thoại, mục Kết nối (docs/UI-SPEC.md §3 luật 12, §4), và bấm nút lúc card đang nhận chữ (§3 luật 7).
//   node scripts/ui-check.mjs [--out <thư mục ảnh>] [--browser <đường dẫn Edge hoặc Chrome>]
// Tự bật daemon ở một cổng trống với thư mục nhà tạm (không đụng ~/.claude và ~/.deskpocket thật), mở bản ?mock trong Edge hoặc
// Chrome không giao diện với hồ sơ tạm, bấm chuột và gõ phím qua cổng gỡ lỗi của trình duyệt, chụp ảnh sáng và tối, rồi dọn hết.
// Không nằm trong scripts/test.mjs: cần một trình duyệt, và ảnh vẫn phải có người xem. Dùng để kiểm trên Windows qua ssh.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESK, tidy } from './browser.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = k => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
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

const out = arg('--out') ?? mkdtempSync(join(tmpdir(), 'deskpocket-ui-'));
mkdirSync(out, { recursive: true });
const home = mkdtempSync(join(tmpdir(), 'deskpocket-home-')), profile = mkdtempSync(join(tmpdir(), 'deskpocket-edge-'));
const freePort = () => new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const up = async (url, what) => { for (let i = 0; i < 100; i++, await sleep(200)) try { return await fetch(url); } catch {} throw new Error(what + ' không lên'); };

const kids = [];
const run = (cmd, args, env) => { const k = spawn(cmd, args, { cwd: root, env, stdio: 'ignore' }); kids.push(k); return k; };

// Chạy trong trang: dựng một card đang nhận chữ theo từng kiểu, và đếm lần bấm tới được nơi xử lý. Hai lệnh của bản mock chỉ được ghi lại, không chạy
async function tapping() {
  const { backend } = await import('/src/mock.js'), { cards, cam } = await import('/src/state.js'), desk = globalThis.__desk, wait = ms => new Promise(r => setTimeout(r, ms));
  const WORDS = 'Card đang nhận chữ nên cứ dài thêm từng dòng một và mọi thứ nằm dưới nó bị đẩy xuống'.split(' ');
  let timers = [], made = [], root, n = 0;
  backend.split = async () => { TAP.hits++; }; backend.stop = () => { TAP.hits++; };
  const work = title => { const c = desk.root({ title, cfg: { model: 'opus', mode: 'ask', effort: 'high', folder: '~/x' } }); made.push(c); desk.update(c, { status: 'working', busy: 'đang viết…' }); desk.turn(c, { id: 't' + ++n, text: 'Làm giúp mình' }); return c; };
  const feed = (c, k = 1) => { let i = 0; timers.push(setInterval(() => { for (let j = 0; j < k; j++) desk.stream(c, WORDS[i++ % WORDS.length] + ' '); }, 12)); };
  const ask = c => desk.permission(c, { tool: 'Bash', command: 'npm test' }).then(v => { TAP.said = v; if (v === true) TAP.hits++; });
  const list = (c, k) => desk.list(c, { id: 'l', title: 'Việc', items: Array.from({ length: k }, (_, i) => ({ ref: 'A-' + i, title: 'Việc ' + i, detail: 'Chi tiết của việc này' })) });
  const TAP = globalThis.TAP = {
    hits: 0,
    end() { timers.forEach(clearInterval); timers = []; document.querySelector('#mclose')?.click(); for (const c of made) if (cards.has(c.id)) desk.close(c); made = []; document.querySelectorAll('.card').forEach(e => e.remove()); },
    async setup(kind) {
      TAP.end(); await wait(50); Object.assign(cam, { x: 0, y: 0, k: 1 });
      const c = work('Card đang nhận chữ'); root = c.el;
      if (kind === 'list') list(c, 2);
      if (kind === 'up') { for (let i = 0; i < 150; i++) desk.stream(c, WORDS[i % WORDS.length] + ' '); list(c, 6); }
      if (kind === 'ask' || kind === 'strip') ask(c);
      if (kind === 'under') { const d = work('Card ở dưới'); ask(d); d.y = c.y + c.el.offsetHeight + 80; root = d.el; }
      if (kind === 'panel') { c.el.querySelector('[data-act=expand]').click(); root = document.querySelector('#modal'); }
      await wait(['ask', 'strip', 'under'].includes(kind) ? 600 : 250); // một quyết định vừa hiện chưa nhận câu trả lời trong 0,5 giây đầu
      if (kind === 'up') { const th = c.el.querySelector('.thread'); th.scrollTop = th.scrollHeight - th.clientHeight - 230; await wait(50); }
      if (kind === 'strip') { const d = work('Card khác'); let i = 0; timers.push(setInterval(() => desk.update(d, { status: i++ % 2 ? 'done' : 'working' }), 60)); document.querySelector('#agenda [data-g=you]').click(); root = document.querySelector('#agenda'); await wait(100); } else feed(c, kind === 'panel' ? 4 : 1); // khung mở rộng rộng gấp đôi, nên cần nhiều chữ hơn mới xuống dòng
      TAP.hits = 0; TAP.said = undefined;
    },
    // cho feed chảy vào một card đứng ở cột khác: không đẩy được card nào đang thử
    far() { const d = work('Card ở cột khác'); d.x += 700; d.el.style.left = d.x + 'px'; feed(d); return TAP.farEl = d.el; },
    go() { feed(made[0]); },
    spots() { return [document.querySelector('.card.work [data-act=stop]'), root.querySelector('[data-act=allow]')].map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); },
    quiet() { timers.forEach(clearInterval); timers = []; },
    status(s) { desk.update(made[0], { status: s }); },
    // một card mới, con trỏ gõ đang ở ô của nó
    fresh() { TAP.end(); const c = desk.root({ title: 'Card mới', cfg: { model: 'opus', mode: 'ask', effort: 'high', folder: '~/x' } }); made.push(c); root = c.el; c.el.querySelector('.prompt').focus(); },
    prompt() { const r = root.querySelector('.prompt').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
    // chiều cao khung chat (của khung mở rộng khi nó đang mở) / chiều cao chữ trong đó
    chat(el = root) { const t = el.querySelector('.thread'); return [t.offsetHeight, t.scrollHeight]; },
    // vị trí nút ở từng khung hình → { top: lúc đầu, still: ms đứng yên, moved: px đã dời, step: cú dời lớn nhất giữa hai khung }
    watch(act, ms) { return new Promise(ok => { const y = () => root.querySelector(`[data-act=${act}]`).getBoundingClientRect().top, t0 = performance.now(), top = y(); let was = top, still = 0, step = 0;
      requestAnimationFrame(function f() { const n = y(), t = performance.now() - t0; if (n === top) still = t; step = Math.max(step, Math.abs(n - was)); was = n; t < ms ? requestAnimationFrame(f) : ok({ still, moved: was - top, step }); }); }); },
    // khoảng cách nhỏ nhất giữa card trên và card dưới trong ms tới
    gap(ms) { return new Promise(ok => { const [a, b] = made.map(c => c.el), t0 = performance.now(); let min = 1e9;
      requestAnimationFrame(function f() { min = Math.min(min, b.getBoundingClientRect().top - a.getBoundingClientRect().bottom); performance.now() - t0 < ms ? requestAnimationFrame(f) : ok(Math.round(min)); }); }); },
    corner() { const r = made[0].el.querySelector('.rsz').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
    // trong ms tới: khung chat card trên cao nhất và cỡ người dùng đặt cho nó, card dưới dời bao nhiêu px
    sized(ms) { return new Promise(ok => { const [a, b] = made.map(c => c.el), th = a.querySelector('.thread'), y = () => b.getBoundingClientRect().top, y0 = y(), t0 = performance.now(); let tall = 0;
      requestAnimationFrame(function f() { tall = Math.max(tall, th.offsetHeight); performance.now() - t0 < ms ? requestAnimationFrame(f) : ok({ tall, set: parseInt(a.style.getPropertyValue('--th')), moved: Math.round(y() - y0) }); }); }); },
    at(act) { // giữa nút đầu tiên thấy đủ trong khung chat
      const box = root.querySelector('.thread')?.getBoundingClientRect(), r = [...root.querySelectorAll(`[data-act=${act}]`)].map(e => e.getBoundingClientRect()).find(r => act !== 'lsplit' || r.top > box.top + 40 && r.bottom < box.bottom - 10);
      return r ? [r.left + r.width / 2, r.top + r.height / 2] : null;
    },
  };
}

const checks = [], errors = [];
const check = (name, ok, note = '') => { checks.push({ name, ok: !!ok, note: String(note) }); console.log(`${ok ? '✓' : '✕'} ${name}${note ? ': ' + note : ''}`); };
let send = async () => {}, edge;
try {
  const appPort = await freePort(), bugPort = await freePort();
  // như daemon/test/server.test.mjs: env tối thiểu, thư mục nhà tạm, API trỏ vào cổng chết. Khóa và đăng nhập của máy không tới được daemon, và nó không gọi được Claude thật
  run(process.execPath, ['daemon/server.js', '--port', String(appPort)], { PATH: E.PATH, HOME: home, USERPROFILE: home, TMPDIR: home, TEMP: home, TMP: home, ANTHROPIC_BASE_URL: 'http://127.0.0.1:9',
    ...(process.platform === 'win32' && { SystemRoot: E.SystemRoot, APPDATA: join(home, 'AppData', 'Roaming'), LOCALAPPDATA: join(home, 'AppData', 'Local') }) });
  await up(`http://localhost:${appPort}/`, 'daemon');
  // `--use-mock-keychain`: macOS không hỏi mật khẩu Keychain cho hồ sơ tạm.
  // `--mute-audio`: chạy ẩn thì trình duyệt vẫn phát tiếng của card ra loa máy.
  // Edge tự đăng nhập tài khoản của máy vào hồ sơ trống rồi đồng bộ tiện ích về; một tiện ích mở tab riêng, tab thử bị ẩn và thôi vẽ khung hình (30/12)
  edge = run(browser, ['--headless=new', '--mute-audio', '--disable-sync', '--disable-extensions', `--remote-debugging-port=${bugPort}`, `--user-data-dir=${profile}`, '--window-size=1400,900', '--no-first-run', '--use-mock-keychain', 'about:blank']);
  const tab = (await (await up(`http://127.0.0.1:${bugPort}/json/list`, 'trình duyệt')).json()).find(t => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('không nối được cổng gỡ lỗi')); });
  let id = 0; const wait = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text + ' ' + (m.params.entry.url ?? ''));
  };
  send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (expr, what, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await ev(expr)) return; throw new Error('chờ quá lâu: ' + what); };
  const CTRL = 2; // app nhận cả ⌘ lẫn Ctrl, nên Ctrl dùng được trên mọi máy
  const mouse = (type, x, y, mod, buttons) => send('Input.dispatchMouseEvent', { type, x, y, modifiers: mod, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: 1 });
  const click = async (x, y, mod = 0) => { await mouse('mouseMoved', x, y, mod, 0); await mouse('mousePressed', x, y, mod, 1); await mouse('mouseReleased', x, y, mod, 0); };
  const dragBy = async (x, y, dx, dy) => {
    await mouse('mouseMoved', x, y, 0, 0); await mouse('mousePressed', x, y, 0, 1);
    for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', x + dx * i / 8, y + dy * i / 8, 0, 1); await sleep(30); }
    await mouse('mouseReleased', x + dx, y + dy, 0, 0);
  };
  const center = sel => ev(`(()=>{const e=${sel};if(!e)return null;const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  // Chỗ bấm của một phần tử: chờ tới khi nó hiện, nằm trên cùng ở chỗ đó và **đứng yên** STILL ms liền (menu đang nảy ra, card đang dài thêm, màn hình chào).
  // Xét từng khung hình ngay trong trang rồi trả luôn tọa độ: đo xong mới hỏi lại vị trí thì nó đã dời, và cú bấm rơi vào nút bên cạnh
  const STILL = 250;
  const still = async sel => {
    const p = await ev(`new Promise((ok,no)=>{setTimeout(ok,20000);let e0,k0,at;(function look(){try{
      const e=${sel},r=e?.getBoundingClientRect(),x=r&&r.left+r.width/2,y=r&&r.top+r.height/2,t=e&&document.elementFromPoint(x,y),k=t&&e.contains(t)?[r.left,r.top,r.width,r.height].join():'',now=performance.now();
      if(!k||e!==e0||k!==k0){e0=e;k0=k;at=now}else if(now-at>=${STILL})return ok([x,y]);
      requestAnimationFrame(look)}catch(e){no(e)}})()})`);
    if (!p) throw new Error('chờ quá lâu: bấm được: ' + sel + ' · ' + await ev(`(()=>{const e=${sel},r=e?.getBoundingClientRect(),t=r&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return 'tab '+document.visibilityState+', '+(!e?'không có phần tử':'ở '+[r.left,r.top].map(Math.round)+', trên cùng là '+t?.outerHTML.slice(0,120))})()`));
    return p;
  };
  const clickOn = async (sel, mod) => { const p = await still(sel); await click(p[0], p[1], mod); };
  const key = async (key, code, vk, mod = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers: mod }); };
  const type = text => send('Input.insertText', { text });
  const shot = async name => writeFileSync(join(out, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  // một điểm của card mà kéo, chọn được: không phải ô gõ, nút, khung chat
  const free = i => ev(`(()=>{const c=document.querySelectorAll('.card.work')[${i}],r=c.getBoundingClientRect();
    for(let y=Math.max(70,r.top+8);y<Math.min(r.bottom,innerHeight-120);y+=6)for(let x=r.left+20;x<Math.min(r.right-20,innerWidth);x+=20){
     const e=document.elementFromPoint(x,y);if(e&&c.contains(e)&&!e.closest('input,textarea,button,select,label,a,summary,[contenteditable],.thread,.planbox'))return [x,y]}return null})()`);
  const grp = `document.querySelector('.grp')`, find = `document.querySelector('#find')`;

  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }); // cửa sổ không ai thấy thì trình duyệt có lúc coi là bị che và ngừng vẽ, mà trang vẽ theo khung hình: chờ mãi không thấy gì đổi
  await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://localhost:${appPort}/?mock` });
  await until(`!!document.querySelector('#esamp [data-s]')`, 'chip câu mẫu');
  console.log(`Trình duyệt: ${await ev('navigator.userAgent')}\nẢnh: ${out}`);

  /* một việc có card con */
  await clickOn(`[...document.querySelectorAll('#esamp [data-s]')].find(b=>b.textContent.includes('Jira'))`);
  const split = `[...document.querySelectorAll('.card button')].find(b=>b.textContent.trim()==='Tách ra')`;
  await until(`!!document.querySelector('.menu .mi')||!!${split}`, 'menu thư mục hoặc card'); // hồ sơ mới: lần gửi đầu tiên hỏi thư mục làm việc trước
  if (await ev(`!!document.querySelector('.menu .mi')`)) await clickOn(`document.querySelector('.menu .mi')`);
  await until(`${split}?.closest('.card').dataset.status==='done'`, 'nút Tách ra, lượt đã xong', 40000); // lượt còn chạy thì card còn dài ra và nút còn dời
  await clickOn(split);
  await until(`document.querySelectorAll('.card.work').length>=2`, 'card con');
  await sleep(1500);

  /* chọn, gom, đặt tên */
  const p = await free(1); if (!p) throw new Error('không tìm được chỗ bấm trên card con');
  await click(p[0], p[1], CTRL);
  check('Ctrl + bấm chọn card', await ev(`document.querySelectorAll('.card.selected').length===1`));
  check('Thanh chọn hiện kèm nút Gom thành khung', await ev(`!document.querySelector('#selbar').hidden`), await ev(`document.querySelector('#selbar').innerText.replace(/\\s+/g,' ')`));
  await shot('1-thanh-chon');
  await key('g', 'KeyG', 71, CTRL);
  await until(`!!document.querySelector('.grp input:not([hidden])')`, 'ô tên khung sau Ctrl+G');
  await type('Lỗi tuần này'); await key('Enter', 'Enter', 13);
  await sleep(700);
  check('Ctrl + G gom thành khung và đặt tên', await ev(`${grp}.querySelector('.gn').textContent`) === 'Lỗi tuần này');
  check('Khung lấy cả việc', (await ev(`${grp}.querySelector('.gc').textContent`)) === '2 card', await ev(`${grp}.querySelector('.gc').textContent`));
  await shot('2-khung-sang');

  /* gập, kéo xấp */
  await clickOn(`${grp}.querySelector('.fold-g')`); await sleep(800);
  check('Gập thành xấp, card ẩn', await ev(`${grp}.classList.contains('folded')&&[...document.querySelectorAll('.card.work')].every(c=>getComputedStyle(c).visibility==='hidden')`));
  await shot('3-xap-sang');
  const before = await center(`${grp}.querySelector('.pl')`);
  await dragBy(before[0], before[1], 160, 90); await sleep(600);
  const after = await center(`${grp}.querySelector('.pl')`);
  check('Kéo xấp là dời khung, không mở', Math.abs(after[0] - before[0] - 160) < 12 && await ev(`${grp}.classList.contains('folded')`), `${before.map(Math.round)} → ${after.map(Math.round)}`);

  /* tìm */
  await key('f', 'KeyF', 70, CTRL);
  await until(`!${find}.hidden`, 'ô tìm sau Ctrl+F');
  check('Ctrl + F mở ô tìm', true);
  await type('loi tuan login'); await sleep(700);
  const rows = await ev(`document.querySelectorAll('#find .fr').length`);
  check('Tìm không dấu theo tên khung và nội dung', rows > 0, rows + ' dòng');
  await shot('4-tim-sang');
  await key('Enter', 'Enter', 13); await sleep(1500);
  check('Enter tới card, khung gập tự mở', await ev(`${find}.hidden&&!${grp}.classList.contains('folded')`));
  await key('/', 'Slash', 191);
  await until(`!${find}.hidden`, 'ô tìm sau phím /');
  await key('Escape', 'Escape', 27); await sleep(300);
  check('Phím / mở ô tìm, Esc đóng', await ev(`${find}.hidden`));

  /* menu của khung */
  await clickOn(`${grp}.querySelector('.gh .ico:not(.fold-g)')`);
  await until(`!!document.querySelector('.menu .mi[data-id=tidy]')`, 'menu của khung');
  const roles = `JSON.stringify([...document.querySelectorAll('.menu[role=menu] .mi')].map(b=>b.getAttribute('role')+' '+b.getAttribute('aria-checked')))`;
  check('Mục của menu khung là hành động, không phải lựa chọn', await ev(roles) === '["menuitem null","menuitem null"]', await ev(roles));
  await shot('5-menu-sang');
  await clickOn(`document.querySelector('.menu .mi[data-id=tidy]')`); await sleep(800);
  check('Xếp theo tên chạy, khung còn nguyên', await ev(`!!${grp}&&!${grp}.hidden`));
  await clickOn(`document.querySelector('.r-disc')`); await until(`!!document.querySelector('.menu[role=menu] .mi')`, 'menu kênh nhạc');
  const channels = JSON.parse(await ev(roles));
  check('Menu kênh nhạc là lựa chọn, đúng một kênh đang chọn', channels.every(r => r.startsWith('menuitemradio ')) && channels.filter(r => r.endsWith(' true')).length === 1, channels.join(', '));
  await clickOn(`document.querySelector('.r-disc')`); await sleep(300);
  check('Bấm lại vào nút mở thì menu đóng', await ev(`!document.querySelector('.menu')`));

  /* sắp xếp lại bàn: cần từ hai thứ, nên thêm một ghi chú */
  await clickOn(`document.querySelector('#tb-note')`); await sleep(500);
  await ev(`document.activeElement.blur()`);
  const spots = `JSON.stringify([...document.querySelectorAll('.grp,.card.note')].map(e=>[e.style.left,e.style.top]))`;
  await until(`!document.querySelector('#tb-tidy').disabled`, 'nút Sắp xếp lại bàn sáng lên');
  const was = await ev(spots);
  await clickOn(`document.querySelector('#tb-tidy')`);
  await until(`!!document.querySelector('.menu.tidy')`, 'ô Sắp xếp lại bàn');
  await clickOn(`document.querySelector('.menu.tidy [data-by=made]')`);
  await clickOn(`document.querySelector('.menu.tidy .pri')`); await sleep(900);
  check('Sắp xếp lại bàn theo thời gian tạo', (await ev(spots)) !== was && await ev(`document.querySelector('#toast').classList.contains('on')`), await ev(`document.querySelector('#toast').innerText.replace(/\\s+/g,' ')`));
  await shot('6-sap-xep-sang');
  await clickOn(`document.querySelector('#toast button')`); await sleep(700);
  check('Hoàn tác đưa mọi thứ về chỗ cũ', (await ev(spots)) === was);

  /* chế độ tối */
  await clickOn(`document.querySelector('#theme')`); await sleep(700);
  await shot('7-khung-toi');
  await clickOn(`${grp}.querySelector('.fold-g')`); await sleep(800);
  await shot('8-xap-toi');
  await clickOn(`${grp}.querySelector('.pl')`); await sleep(800);
  check('Bấm xấp thì khung mở', await ev(`!${grp}.classList.contains('folded')`));
  await clickOn(`document.querySelector('#findbtn')`);
  await until(`!${find}.hidden`, 'ô tìm sau nút kính lúp');
  await type('jira'); await sleep(700);
  await shot('9-tim-toi');
  await key('Escape', 'Escape', 27); await sleep(300);
  {
  /* cất cả nhánh rồi tìm trong "Đã đóng" bằng chữ của card con */
  const inShut = async name => {
    await clickOn(`document.querySelector('#tb-closed')`);
    await until(`document.activeElement.matches('.menu.shut input')`, 'con trỏ đứng sẵn trong ô tìm của Đã đóng');
    await type('login'); await sleep(700);
    check(`Tìm trong Đã đóng theo chữ của card con (${name})`, await ev(`document.querySelectorAll('.menu.shut li').length===1&&!!document.querySelector('.menu.shut .sn mark')&&document.querySelector('.menu.shut .mfoot').hidden`), await ev(`document.querySelector('.menu.shut ul').innerText.replace(/\\s+/g,' ')`));
    await shot(name);
  };
  await clickOn(`[...document.querySelectorAll('.card.work button')].find(b=>(b.title||b.getAttribute('aria-label'))==='Đóng')`);
  await until(`!!document.querySelector('[data-hold]')`, 'nút giữ để cất');
  const h = await still(`document.querySelector('[data-hold]')`);
  await mouse('mouseMoved', h[0], h[1], 0, 0); await mouse('mousePressed', h[0], h[1], 0, 1);
  await until(`!document.querySelector('#tb-closed').hidden`, 'nhánh vào Đã đóng'); await mouse('mouseReleased', h[0], h[1], 0, 0); await sleep(1200);
  await inShut('10-da-dong-toi');
  await key('Escape', 'Escape', 27); await sleep(300);
  check('Esc đóng danh sách Đã đóng', await ev(`!document.querySelector('.menu.shut')`));
  await clickOn(`document.querySelector('#tb-closed')`); await until(`document.activeElement.matches('.menu.shut input')`, 'danh sách Đã đóng mở');
  await clickOn(`document.querySelector('#tb-closed')`); await sleep(300);
  check('Bấm lại vào nút Đã đóng thì danh sách đóng', await ev(`!document.querySelector('.menu.shut')&&document.querySelector('#tb-closed').getAttribute('aria-expanded')==='false'`));
  if (await ev(`!!document.querySelector('.menu.shut')`)) await key('Escape', 'Escape', 27);
  // gõ rồi Esc, gõ rồi Tab trước khi danh sách kịp lọc (120 ms)
  const typeNow = more => ev(`(()=>{const i=document.querySelector('.menu.shut input');i.value='login';i.dispatchEvent(new Event('input'));${more}})()`);
  const openShut = async () => { await clickOn(`document.querySelector('#tb-closed')`); await until(`document.activeElement.matches('.menu.shut input')`, 'danh sách Đã đóng mở'); await sleep(50); }; // app gắn phím Esc ngay sau khi mở, sớm hơn thế thì Esc mất
  await openShut(); await typeNow(`i.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await sleep(400);
  check('Gõ rồi Esc ngay: danh sách không tự hiện lại', await ev(`!document.querySelector('.menu.shut')`));
  await openShut(); await typeNow(''); await key('Tab', 'Tab', 9); await sleep(400);
  check('Gõ rồi Tab ngay: con trỏ đứng ở Mở lại', await ev(`document.activeElement.dataset.do==='reopen'`), await ev(`document.activeElement.outerHTML.slice(0,80)`));
  await key('Escape', 'Escape', 27); await sleep(300);
  await clickOn(`document.querySelector('#theme')`); await sleep(700);
  await inShut('11-da-dong-sang');
  await key('ArrowDown', 'ArrowDown', 40);
  check('Mũi tên xuống tới nút Mở lại', await ev(`document.activeElement.dataset.do==='reopen'`));
  for (let i = 0; i < 2; i++) { await clickOn(`document.querySelector('.menu.shut [data-do=reopen]')`); await sleep(500); } await sleep(700); // hai lần bấm
  check('Mở lại đưa cả nhánh về bàn', await ev(`document.querySelectorAll('.card.work').length>=2&&document.querySelector('#tb-closed').hidden`));

  /* phiên Claude Code: chọn bằng bàn phím, card lên bàn kèm ghi chú chỗ tách */
  const cards = await ev(`document.querySelectorAll('.card.work').length`);
  await clickOn(`document.querySelector('#tb-new')`); await sleep(400);
  await clickOn(`document.querySelector('#cterm')`);
  await until(`!!document.querySelector('.menu.term .mi')`, 'danh sách phiên Claude Code'); await sleep(400);
  await shot('12-phien-sang');
  await type('readme'); await sleep(200);
  check('Lọc phiên theo tên', (await ev(`document.querySelectorAll('.menu.term .mi').length`)) === 1);
  await key('Enter', 'Enter', 13);
  await until(`document.querySelectorAll('.card.work').length===${cards + 1}`, 'card từ phiên Claude Code'); await sleep(900);
  check('Đưa phiên lên bàn: ô soạn đóng, card có ghi chú chỗ tách', await ev(`!document.querySelector('#composer').classList.contains('on')&&!!document.querySelector('.card .split')`));
  await shot('13-card-phien-sang');
  await clickOn(`document.querySelector('#theme')`); await sleep(700);
  await shot('14-card-phien-toi');

  /* bản riêng: đang ở chế độ tối, xong thì chụp lại ở chế độ sáng */
  const n = await ev(`document.querySelectorAll('.card.work').length`), chip = `document.querySelector('.card.work .fold span~span')`;
  await clickOn(`document.querySelector('#tb-new')`);
  await clickOn(`document.querySelector('#capart')`); await sleep(200);
  check('Nút Bản riêng bật được', await ev(`document.querySelector('#capart').getAttribute('aria-pressed')`) === 'true');
  await type('sửa lỗi đăng nhập'); await sleep(200);
  await shot('15-o-soan-ban-rieng-toi');
  await key('Enter', 'Enter', 13);
  await until(`document.querySelector('#toast').innerText.includes('Đang tạo bản riêng')`, 'lời báo đang tạo', 3000);
  check('Đang tạo thì chưa có card mới', await ev(`document.querySelectorAll('.card.work').length`) === n);
  await until(`!!${chip}`, 'card ở bản riêng');
  check('Card ghi tên nhánh và số file không có', await ev(`${chip}.textContent==='sua-loi-dang-nhap'&&${chip}.closest('.card').innerText.includes('không có 2 file chưa commit')`), await ev(`${chip}.parentElement.innerText.replace(/\\s+/g,' ')`));
  await sleep(1500); await shot('16-ban-rieng-toi');
  await clickOn(`document.querySelector('#theme')`); await sleep(700);
  await shot('17-ban-rieng-sang');
  await clickOn(`document.querySelector('#tb-new')`); await sleep(300);
  check('Mở ô soạn lại thì Bản riêng tắt', await ev(`document.querySelector('#capart').getAttribute('aria-pressed')`) === 'false');
  await key('Escape', 'Escape', 27); await sleep(300);
  await ev(`${chip}.closest('.card').querySelector('.prompt').focus()`); await type('/clear'); await key('Escape', 'Escape', 27); await key('Enter', 'Enter', 13); await sleep(500);
  check('/clear ở card bản riêng: ô soạn vẫn ở chỗ đó, không mời tạo bản nữa', await ev(`document.querySelector('#composer').classList.contains('on')&&document.querySelector('#cfold').textContent.includes('sua-loi-dang-nhap')&&!document.querySelector('#capart').offsetParent`), await ev(`document.querySelector('#cfold').textContent`));
  await shot('18-clear-ban-rieng-sang');
  await key('Escape', 'Escape', 27); await sleep(300);

  /* đưa về: chờ rồi thôi, vướng một file, rồi đưa được; vướng chụp cả hai chế độ */
  await clickOn(`document.querySelector('#tb-new')`); await clickOn(`document.querySelector('#capart')`); await type('sửa chỗ vướng'); await key('Enter', 'Enter', 13);
  const box = `[...document.querySelectorAll('.card.work')].find(c=>c.innerText.includes('sửa chỗ vướng'))?.querySelector('.bring')`, says = t => `${box}?.innerText.includes('${t}')`, press = a => ev(`${box}.querySelector('[data-act=${a}]').click()`);
  const card = `[...document.querySelectorAll('.card.work')].find(c=>c.innerText.includes('sửa chỗ vướng'))`;
  await until(`(()=>{const c=${card};c?.querySelector('[data-act=allow]')?.click();return !!c?.querySelector('.bring')})()`, 'nút Đưa về', 30000); await ev(`${box}.scrollIntoView({block:'center'})`); await sleep(500); await shot('19-dua-ve-sang');
  await press('bring'); await until(says('Đang chờ tới lượt'), 'đang chờ thư mục'); await shot('20-dang-cho-sang');
  await press('unbring'); await sleep(2300); check('Thôi chờ thì nút Đưa về trở lại, không gì được đưa', await ev(`${says('Đưa 3 file về')}&&!${says('Đã đưa')}`), await ev(`${box}.innerText`));
  await press('bring'); await until(says('Chưa đưa về được'), 'vướng', 5000); await sleep(200);
  check('Vướng: nêu tên file, nói không file nào bị thay, còn nút để thử lại', await ev(`${says('src/dang-nhap.js')}&&${says('Chưa file nào ở đó bị thay')}&&!!${box}.querySelector('[data-act=bring]')`), await ev(`${box}.innerText`));
  await shot('21-vuong-sang'); await clickOn(`document.querySelector('#theme')`); await sleep(700); await shot('22-vuong-toi');
  await press('bring'); await until(says('Đã đưa 3 file về'), 'đã đưa về', 5000); check('Đưa xong thì hết nút, và nêu tên file cấu hình tự chạy được', await ev(`!${box}.querySelector('button')&&${says('.mcp.json')}`), await ev(`${box}.innerText`)); check('Có phần chưa commit bị thay thì nói bản cũ giữ ở đâu', await ev(says('Bản cũ giữ ở /Users/ban/.deskpocket-wt/')), await ev(`${box}.innerText`)); await sleep(200); await shot('23-da-dua-ve-toi'); await clickOn(`document.querySelector('#theme')`); await sleep(700); await shot('24-da-dua-ve-sang');
  // Cài đặt → Bản riêng: nút phải được giữ, thả sớm thì không xóa gì
  const owns = `document.querySelector('.owns')`, mineRow = `${owns}?.querySelector('[data-own=ban-rieng-3f9a1c]')`, btn = l => `[...(${mineRow}?.querySelectorAll('.btn')??[])].find(b=>b.innerText.trim()===${JSON.stringify(l)})`;
  const holdOn = async ms => { const [x, y] = await still(`${owns}.querySelector('[data-hold]')`), at = { x, y, button: 'left', clickCount: 1 }; await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at }); await sleep(ms); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at }); };
  await clickOn(`document.querySelector('#customize')`); await clickOn(`document.querySelector('.pn-tab[data-tab=own]')`); await until(`!!${btn('Xóa bản cũ')}`, 'danh sách bản riêng');
  await clickOn(btn('Xóa')); await sleep(300); await shot('25-xoa-ban-rieng-sang'); await holdOn(300); await sleep(700);
  check('Bản riêng: thả nút sớm thì chưa xóa', await ev(`!!${btn('Xóa')}&&!!${owns}.querySelector('[data-hold]')`));
  const enterKey = async type => send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await clickOn(btn('Xóa bản cũ')); await sleep(300); await enterKey('rawKeyDown'); await sleep(1400); await enterKey('keyUp'); /* giữ bằng bàn phím cũng được */ await until(`!${btn('Xóa bản cũ')}&&!!${btn('Xóa')}`, 'bản cũ đã xóa', 5000);
  await clickOn(btn('Xóa')); await holdOn(1400); await until(`/Còn việc đang làm/.test(${mineRow}?.innerText)`, 'từ chối vì còn card đang chạy', 5000); check('Bản riêng: còn card đang chạy thì từ chối, nói ngay tại dòng đó', true);
  await until(`(()=>{document.querySelectorAll('#world .card.work [data-act=allow]').forEach(b=>b.click());return ![...document.querySelectorAll('#world .card.work')].some(c=>c.innerText.includes('đăng nhập')&&['working','wait'].includes(c.dataset.status))})()`, 'card kia làm xong', 30000);
  await clickOn(btn('Xóa')); await holdOn(1400); await until(`!${mineRow}`, 'bản riêng đã xóa', 5000); check('Bản riêng: giữ đủ lâu thì xóa, và nói phần đã làm ở đâu', await ev(`/Đã xóa bản riêng/.test(document.querySelector('#toast').innerText)`), await ev(`document.querySelector('#toast').innerText`));
  await clickOn(`document.querySelector('#panel [data-close]')`); await sleep(300); check('Card của bản riêng đã xóa chỉ còn để xem', await ev(`/không còn trên đĩa/.test(${card}.innerText)&&!${card}.querySelector('.bring')`));
  }

  /* chế độ điện thoại và mục Kết nối: mỗi cảnh một ảnh sáng, một ảnh tối. Nút đổi sáng tối nằm trong Cài đặt ở điện thoại, nên bấm nó bằng code */
  const both = async name => {
    for (const mode of ['light', 'dark']) {
      await ev(`document.documentElement.dataset.mode===${JSON.stringify(mode)}||document.querySelector('#theme').click()`);
      await until(`document.documentElement.dataset.mode===${JSON.stringify(mode)}`, 'chế độ ' + mode); await sleep(600); await shot(`${name}-${mode === 'light' ? 'sang' : 'toi'}`);
    }
  };
  const size = (width, height, phone) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
  const open = async (width, height, phone, ready, what) => {
    await send('Emulation.setTouchEmulationEnabled', { enabled: phone }); await size(width, height, phone);
    await send('Page.navigate', { url: `http://localhost:${appPort}/?mock` }); await sleep(500); await until(ready, what);
  };
  /** Thấy trọn: trong màn hình, và không bị thứ khác (ô giao việc) che ở giữa hay ở mép dưới. */
  const inside = sel => ev(`(()=>{const e=${sel};if(!e)return false;const r=e.getBoundingClientRect(),x=r.left+r.width/2,on=y=>{const t=document.elementFromPoint(x,y);return !!t&&(e===t||e.contains(t))};
    return r.width>0&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&on(r.top+r.height/2)&&on(r.bottom-3)})()`);
  const row = text => `[...document.querySelectorAll('#home .hr')].find(r=>r.querySelector('.tt').textContent.toLowerCase().includes(${JSON.stringify(text)}))`;

  const phoneOn = `document.body.classList.contains('phone')`, ctext = `document.querySelector('#ctext')`;
  /** Nút Back của máy. */
  const back = async () => { await ev(`history.back()`); await sleep(400); };
  const clean = `history.state?.dp!==1`; // không còn gì đang mở thì cũng không còn mục lịch sử thừa: Back kế tiếp không bị nuốt

  /* cửa sổ hẹp lại trên chính máy đó: chuột và bàn phím thật, bàn đang có card và đang phát radio */
  const tallness = `JSON.stringify([...document.querySelectorAll('.card.work')].map(c=>c.offsetHeight))`, rplay = `document.querySelector('.w-radio .r-play')`;
  await ev(`Object.defineProperty(HTMLMediaElement.prototype,'src',{set(){},configurable:true});HTMLMediaElement.prototype.play=()=>Promise.resolve();0`); // không tải nhạc thật
  await clickOn(rplay); const music = await ev(`${rplay}.title`), high = await ev(tallness);
  await size(375, 812, false); await until(phoneOn, 'cửa sổ hẹp vào chế độ điện thoại'); await sleep(500);
  check('Cửa sổ hẹp: radio đang phát thì dừng', music === 'Tạm dừng' && await ev(`${rplay}.title`) === 'Phát', music);
  check('Cửa sổ hẹp: card ẩn trên bàn không đổi chiều cao', await ev(tallness) === high, high);
  await clickOn(ctext); await type('một câu hỏi'); await key('Enter', 'Enter', 13); await sleep(400);
  check('Cửa sổ hẹp, bàn phím thật: Enter vẫn gửi', await ev(`${ctext}.value===''`));
  await clickOn(`[...document.querySelectorAll('#tabs [data-desk]')].at(-1)`); await sleep(500);
  check('Cửa sổ hẹp trên chính máy đó, chưa đăng nhập: có nút Đăng nhập', await inside(`document.querySelector('#notice button')`), await ev(`document.querySelector('#notice').innerText.replace(/\s+/g,' ')`));
  await clickOn(`document.querySelector('#notice button')`); await sleep(500);
  check('Cửa sổ hẹp: trang Tài khoản cũng đăng nhập được', await ev(`!!document.querySelector('#panel [data-do=login]')`));
  await back(); check('Back đóng Cài đặt mở từ lời báo', await ev(`!document.querySelector('#panel').open&&${clean}`));
  await clickOn(`document.querySelector('#tabs [data-desk]')`); await sleep(300);

  /* máy tính bảng nằm ngang: bàn phím ảo làm trang thấp đi, bàn vẫn là bàn */
  for (const [w, h, low] of [[1100, 760, 400], [960, 600, 300]]) {
    await open(w, h, true, `!!document.querySelector('#tb-new')?.offsetParent`, 'bàn cỡ máy tính bảng');
    await clickOn(`document.querySelector('#tb-new')`); await sleep(300); await size(w, low, true); await sleep(900);
    check(`Máy tính bảng ${w}×${h}: bàn phím ảo mở ra thì vẫn là bàn`, await ev(`matchMedia('(pointer:coarse)').matches&&document.activeElement===${ctext}&&!${phoneOn}`));
    await size(w, h, true);
  }

  await open(375, 812, true, `document.body.classList.contains('phone')&&!!document.querySelector('#csamp [data-s]')`, 'chế độ điện thoại');
  await ev(`[...document.querySelectorAll('#csamp [data-s]')].find(b=>b.title.startsWith('bàn có khung')).scrollIntoView({inline:'center'})`);
  await clickOn(`[...document.querySelectorAll('#csamp [data-s]')].find(b=>b.title.startsWith('bàn có khung'))`);
  await until(`document.querySelectorAll('#home .hs').length>=2&&!!document.querySelector('#home .hr')`, 'danh sách chia theo khung'); await sleep(1200);
  check('Điện thoại: danh sách chia theo khung, không tràn ngang', await ev(`document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('#home .hr')].every(r=>r.getBoundingClientRect().right<=innerWidth+1)`), await ev(`[...document.querySelectorAll('#home .hs')].map(s=>s.innerText.replace(/\\s+/g,' ')).join(' · ')`));
  await both('10-dt-danh-sach');
  await size(360, 740, true); await sleep(400);
  const room = await ev(`(()=>{const i=document.querySelector('.hq input'),c=document.createElement('canvas').getContext('2d'),s=getComputedStyle(i);c.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;return [Math.ceil(c.measureText(i.placeholder).width),i.clientWidth]})()`);
  check('Điện thoại 360px: chữ gợi ý ô tìm không bị cắt', room[0] + 24 < room[1], room.join(' trong ') + 'px'); // chừa chỗ cho nút xóa và phông khác của Windows
  await both('23-dt-360'); await size(375, 812, true); await sleep(400);

  const job = 'chạy lệnh cần dịch vụ khác trên máy';
  await clickOn(`document.querySelector('#ctext')`); await type(job); await sleep(400);
  check('Điện thoại: ô giao việc và nút gửi nằm gọn trong màn hình', await inside(`document.querySelector('#csend')`) && await inside(`document.querySelector('#ctext')`));
  await both('11-dt-o-giao-viec');
  const enter = async () => { for (const t of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type: t, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(t === 'keyDown' && { text: '\r' }) }); };
  await enter();
  check('Điện thoại: Enter là xuống dòng, không gửi', await ev(`${ctext}.value===${JSON.stringify(job + '\n')}&&${ctext}.enterKeyHint==='enter'`), await ev(`JSON.stringify(${ctext}.value)`));
  await size(375, 480, true); await sleep(400); // Android: bàn phím làm cả trang thấp đi, không chỉ phần nhìn thấy
  check('Điện thoại: bàn phím ảo mở ra thì trang biết, ô giao việc nằm ngay trên nó', await ev(`document.body.classList.contains('kb')`) && await inside(`document.querySelector('#csend')`));
  await size(375, 812, true); await sleep(400);
  check('Điện thoại: bàn phím đóng lại', await ev(`!document.body.classList.contains('kb')`));

  /* Back của máy đóng mọi thứ đang mở, chữ đang gõ còn nguyên */
  await ev(`import('/src/mock.js').then(m=>{m.backend.browse=async()=>({path:'/nha/du-an',home:'/nha',list:['web','app']})})`); // bản mẫu không duyệt thư mục được
  const kept = `${ctext}?.value.startsWith(${JSON.stringify(job)})`;
  await clickOn(`document.querySelector('#cfold')`); await until(`!!document.querySelector('body>.menu [data-browse]')`, 'menu thư mục'); await back();
  check('Back đóng menu thư mục', await ev(`!document.querySelector('body>.menu')&&${kept}&&${clean}`));
  await clickOn(`document.querySelector('#cfold')`); await clickOn(`document.querySelector('body>.menu [data-browse]')`);
  await until(`!!document.querySelector('.fpick[open] .fr')`, 'hộp chọn thư mục'); await both('18-dt-chon-thu-muc'); await back();
  check('Back đóng hộp Chọn thư mục khác', await ev(`!document.querySelector('.fpick')&&${kept}&&${clean}`));
  await clickOn(`document.querySelector('#customize')`); await sleep(400);
  const finger = sel => ev(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(sel)})].map(e=>{const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=d=>{const t=document.elementFromPoint(x,y+d);return !!t&&(e===t||e.contains(t))};return hit(-21)&&hit(21)}))`);
  await clickOn(`document.querySelector(".pn-tab[data-tab=acct]")`); await sleep(300);
  check("Điện thoại: ô màu tài khoản đủ 44px cho ngón tay", /^\[(true,?)+\]$/.test(await finger(".acol")), await finger(".acol"));
  await both('19-dt-tai-khoan');
  await send('Browser.grantPermissions', { permissions: ['notifications'] });
  await ev(`document.querySelector('.pn-tab[data-tab=notify]').scrollIntoView({inline:'nearest'})`); await clickOn(`document.querySelector('.pn-tab[data-tab=notify]')`); await clickOn(`document.querySelector('#panel [data-sw=notify]')`);
  await until(`!!document.querySelector('.kinds .tick')`, 'các ô Báo khi');
  check('Điện thoại: các ô Báo khi đủ 44px cho ngón tay', /^\[(true,?)+\]$/.test(await finger('.kinds .tick')), await finger('.kinds .tick'));
  await shot('20-dt-thong-bao-toi');
  await clickOn(`document.querySelector('#panel [data-close]')`); await sleep(400);
  check('Đóng Cài đặt bằng ✕: không để lại mục lịch sử thừa', await ev(`!document.querySelector('#panel').open&&${clean}`));
  await clickOn(`document.querySelector('#csend')`);
  await until(`!!(${row(job)})?.querySelector('[data-act]')`, 'xin quyền trên dòng'); await sleep(900);
  check('Điện thoại: việc vừa giao tự cuộn tới', await inside(`${row(job)}.querySelector('.hgo')`));
  await ev(`[...${row(job)}.querySelectorAll('[data-act]')].at(-1).scrollIntoView({block:'end'})`); await sleep(400); // khung xin quyền cao hơn chỗ trống dưới dòng thì phải cuộn, như người dùng
  check('Điện thoại: cuộn xuống thì thấy đủ các nút trả lời, không nút nào bị ô giao việc che', await ev(`[...${row(job)}.querySelectorAll('[data-act]')].length>=2`) && await inside(`[...${row(job)}.querySelectorAll('[data-act]')].at(-1)`), await ev(`[...${row(job)}.querySelectorAll('[data-act]')].map(b=>b.textContent.trim()).join(' · ')`));
  await both('12-dt-xin-quyen');
  const filter = i => `document.querySelectorAll('.hh .seg button')[${i}]`;
  await ev(`${filter(1)}.click();${row(job)}.querySelector('[data-act=deny]').click()`); await sleep(300); // danh sách vừa đổi, dưới ngón tay là dòng khác
  check('Điện thoại: danh sách vừa đổi chỗ thì chưa nhận cả Từ chối', await ev(`!!${row(job)}.querySelector('[data-act=deny]')`));
  await ev(`${filter(0)}.click()`); await sleep(700);
  await ev(`${row(job)}.querySelector('[data-act=deny]').scrollIntoView({block:'end'})`);
  await clickOn(`[...${row(job)}.querySelectorAll('[data-act]')].find(b=>b.textContent.trim()==='Cho phép')`);
  await until(`${row(job)}.innerText.includes('docker compose ps')`, 'trả lời xong thì card làm tiếp và hỏi lệnh sau'); // kịch bản này có ba lệnh
  const all = `[...${row(job)}.querySelectorAll('[data-act]')].find(b=>b.textContent.trim()==='Cho phép mọi lệnh trong card')`;
  await ev(`${all}.scrollIntoView({block:'end'})`); await sleep(700); await clickOn(all); // chống bấm nhầm: khung vừa hiện chưa nhận câu trả lời trong 0,5 giây
  await until(`/xong/i.test(${row(job)}.querySelector('.hm').textContent)`, 'việc chạy tới xong', 40000);
  check('Điện thoại: trả lời xin quyền ngay trên dòng, việc chạy tiếp tới xong', true);
  await clickOn(`${row(job)}.querySelector('.hgo')`);
  await until(`!!document.querySelector('#mprev')?.offsetParent`, 'card mở kín màn hình'); await sleep(700);
  check('Điện thoại: mở một card, ô hỏi tiếp trong màn hình', await inside(`document.querySelector('#modal .prompt')`));
  await both('13-dt-card');
  const ask = `document.querySelector('#modal .prompt')`;
  await clickOn(ask); await type('dòng một'); await enter(); await type('dòng hai');
  check('Điện thoại: Enter trong ô hỏi tiếp của card cũng là xuống dòng', await ev(`${ask}.value==='dòng một\\ndòng hai'`), await ev(`JSON.stringify(${ask}.value)`));
  await shot('21-dt-hoi-tiep-toi'); await ev(`${ask}.value='';${ask}.dispatchEvent(new Event('input',{bubbles:true}))`);
  await clickOn(`document.querySelector('#mprev')`); await sleep(700);
  check('Điện thoại: nút quay lại về danh sách, Back kế tiếp không bị nuốt', await inside(`document.querySelector('#home .hq')`) && await ev(clean));
  await clickOn(`${row(job)}.querySelector('.hgo')`); await until(`!!document.querySelector('#mprev')?.offsetParent`, 'mở lại card'); await sleep(500);
  await clickOn(`document.querySelector('#modal [data-act=close]')`); await until(`!!document.querySelector('#modal .confirm')`, 'hộp hỏi cất'); await back();
  check('Back khi đang hỏi cất: chỉ bỏ câu hỏi, card còn mở', await ev(`!document.querySelector('.confirm')&&!!document.querySelector('#mprev')?.offsetParent`));
  await back(); check('Back nữa thì về danh sách', await inside(`document.querySelector('#home .hq')`) && await ev(clean));

  /* việc đã đóng: chạm là xem, mở lại phải bấm hai lần */
  const peek = `document.querySelector('dialog.peek[open]')`, again = `${peek}?.querySelector('[data-do=reopen]')`, shut = `document.querySelector('#home .hr.shut .hgo')`, told = `document.querySelector('#toast')`;
  const stow = async () => { // giữ nút để cất, như người dùng
    await until(`!!document.querySelector('.confirm .hold')`, 'hộp hỏi cất'); await sleep(500); const [x, y] = await center(`document.querySelector('.confirm .hold')`);
    await mouse('mouseMoved', x, y, 0, 0); await mouse('mousePressed', x, y, 0, 1); await sleep(1300); await mouse('mouseReleased', x, y, 0, 0); await until(`${told}.innerText.includes('Đã cất')`, 'cất xong');
  };
  await clickOn(`${row(job)}.querySelector('.hgo')`); await until(`!!document.querySelector('#mprev')?.offsetParent`, 'mở card để cất'); await sleep(500);
  await clickOn(`document.querySelector('#modal [data-act=close]')`); await stow(); await sleep(900);
  if (!await ev(`!!${shut}`)) await clickOn(`[...document.querySelectorAll('#home .hs')].at(-1)`);
  await until(`!!${shut}`, 'đoạn Đã đóng'); await ev(`${shut}.scrollIntoView({block:'center'})`); await sleep(300);
  check('Đã đóng: dòng không còn chip Mở lại', await ev(`!${shut}.innerText.includes('Mở lại')`), await ev(`${shut}.innerText.replace(/\\s+/g,' ')`)); await both('24-dt-da-dong');
  const desk = `JSON.stringify([document.querySelectorAll('.card').length,document.querySelectorAll('#home .hr').length,document.querySelectorAll('#home .hr.shut').length])`, had = await ev(desk);
  await clickOn(shut); await until(`!!${peek}?.querySelector('.turn')`, 'nội dung việc đã đóng'); await sleep(500);
  check('Đã đóng, điện thoại: chạm là xem, kín màn hình, đủ câu hỏi và câu trả lời, không gì đổi', await ev(`(()=>{const r=${peek}.getBoundingClientRect();return r.left===0&&r.top===0&&r.width===innerWidth&&r.height===innerHeight&&${peek}.innerText.includes(${JSON.stringify(job)})&&!!${peek}.querySelector('.md')?.innerText.trim()&&${desk}===${JSON.stringify(had)}})()`), had);
  check('Đã đóng: chỉ để đọc, không có ô hỏi hay nút nào ngoài quay lại và Mở lại', await ev(`!${peek}.querySelector('textarea,input,[data-act]:not([data-act=bottom])')&&[...${peek}.querySelectorAll('button')].filter(b=>b.offsetParent).length===2`), await ev(`[...${peek}.querySelectorAll('button')].filter(b=>b.offsetParent).map(b=>b.getAttribute('aria-label')).join(' | ')`));
  check('Đã đóng, điện thoại: nút Mở lại nằm trọn trong màn hình', await inside(again)); await both('25-dt-xem');
  await back(); check('Back đóng màn xem, việc vẫn ở Đã đóng', await ev(`!${peek}&&${desk}===${JSON.stringify(had)}&&${clean}`));
  await clickOn(shut); await until(`!!${again}`, 'màn xem lần hai'); const wide = await ev(`${again}.offsetWidth`); await clickOn(again); await sleep(100);
  check('Mở lại: lần bấm đầu chỉ đổi chữ, nút không nở ra', await ev(`${again}.textContent==='Bấm lần nữa'&&${again}.offsetWidth===${wide}&&${desk}===${JSON.stringify(had)}`)); await sleep(400); await shot('26-dt-bam-lan-nua-toi');
  await clickOn(again); await sleep(900);
  check('Mở lại: lần hai thì việc về danh sách', await ev(`!${peek}&&!!${row(job)}&&!${row(job)}.classList.contains('shut')&&${clean}`));

  /* phiên Claude Code, bản riêng và Đưa về, /rewind, /clear, lời mời bật thông báo: cũng dùng được ở điện thoại */
  await open(375, 812, true, `${phoneOn}&&!!document.querySelector('#csamp [data-s]')`, 'chế độ điện thoại, bàn mới');
  await clickOn(`document.querySelector('#cterm')`); await until(`!!document.querySelector('.menu.term .mi')`, 'danh sách phiên'); await sleep(300);
  check('Điện thoại: danh sách phiên Claude Code nằm gọn trong màn hình', await ev(`(()=>{const r=document.querySelector('.menu.term').getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()`)); await both('28-dt-phien');
  if (!await ev(`!!document.querySelector('.menu.term')`)) await clickOn(`document.querySelector('#cterm')`);
  const first = `document.querySelector('.menu.term .mi')`; await until(`!!${first}`, 'danh sách phiên'); await clickOn(first); await until(`!!document.querySelector('#home .hr')`, 'phiên thành một dòng');
  check('Điện thoại: chọn một phiên thì nó thành một dòng trong danh sách', await ev(`document.querySelectorAll('#home .hr').length===1`));
  await clickOn(`document.querySelector('#cfold')`); await clickOn(`document.querySelector('body>.menu .mi')`); await sleep(400);
  await ev(`document.querySelector('#capart').scrollIntoView({inline:'center'})`); await clickOn(`document.querySelector('#capart')`);
  check('Điện thoại: bật được Bản riêng', await ev(`document.querySelector('#capart').getAttribute('aria-pressed')==='true'`));
  const jam = row('sửa chỗ vướng'), carry = `document.querySelector('#modal .bring')`, sent = `document.querySelector('#modal .send')`;
  await clickOn(ctext); await type('sửa chỗ vướng'); await sleep(200); await clickOn(`document.querySelector('#csend')`);
  await until(`(()=>{const r=${jam};r?.querySelector('[data-act=allow]')?.click();return /xong/i.test(r?.querySelector('.hm')?.textContent||'')})()`, 'việc ở bản riêng xong', 40000);
  await clickOn(`${jam}.querySelector('.hgo')`); await until(`!!document.querySelector('#mprev')?.offsetParent&&!!${carry}?.querySelector('[data-act=bring]')`, 'nút Đưa về trong card'); await sleep(500);
  await ev(`${carry}.querySelector('[data-act=bring]').scrollIntoView({block:'center'})`); await clickOn(`${carry}.querySelector('[data-act=bring]')`); await until(`${carry}.innerText.includes('Chưa đưa về được')`, 'vướng', 15000); await sleep(300);
  check('Điện thoại: Đưa về bị vướng thì nêu tên file, ô hỏi tiếp và nút gửi vẫn trong màn hình', await ev(`${carry}.innerText.includes('src/dang-nhap.js')`) && await inside(ask) && await inside(sent)); await both('29-dt-dua-ve');
  await clickOn(ask); await type('/rewind'); await clickOn(sent); await until(`!!document.querySelector('.menu.sugg')`, 'danh sách câu của /rewind'); await sleep(300);
  check('Điện thoại: /rewind mở danh sách câu, card còn mở', await ev(`document.querySelector('.menu.sugg').innerText.includes('sửa chỗ vướng')&&document.querySelector('#modal').classList.contains('on')`)); await back();
  check('Back đóng danh sách của /rewind, card còn mở', await ev(`!document.querySelector('.menu')&&document.querySelector('#modal').classList.contains('on')`));
  await clickOn(ask); await type('/clear làm lại'); await clickOn(sent); await until(`!document.querySelector('#modal').classList.contains('on')&&${ctext}.value==='làm lại'`, '/clear đưa chữ sang ô giao việc'); await sleep(400);
  check('Điện thoại: /clear hiện cấu hình của card đó, không phải thanh trên cùng', await ev(`!!document.querySelector('#ccfg').offsetParent&&!document.querySelector('#cfgbar').offsetParent&&document.querySelector('#cfold').textContent.includes('sua-loi-dang-nhap')`)); await both('30-dt-clear');
  await ev(`(()=>{const t=document.querySelector('#tip');t.hidden=false;t.querySelector('span').textContent='Có việc chờ bạn duyệt lúc bạn ở chỗ khác. Lần sau báo bạn ngay nhé?'})()`); await sleep(400);
  check('Điện thoại: lời mời bật thông báo không che ô tìm', await inside(`document.querySelector('#home .hq input')`) && await ev(`[...document.querySelectorAll('#tip button')].every(b=>b.offsetHeight>=44)`)); await both('31-dt-loi-moi');

  await open(1400, 900, false, `!document.body.classList.contains('phone')&&!!document.querySelector('#customize')?.offsetParent`, 'bàn cỡ máy tính');
  if (await ev(`!!document.querySelector('#esamp')?.offsetParent`)) await sleep(1500); // màn hình chào còn đang hiện ra

  /* việc đã đóng trên máy: một nhánh hai card, xem từ ô tìm, mở lại từ menu */
  await clickOn(`[...document.querySelectorAll('#esamp [data-s]')].find(b=>b.textContent.includes('Jira'))`);
  await until(`!!document.querySelector('.menu .mi')||!!${split}`, 'menu thư mục hoặc card'); if (await ev(`!!document.querySelector('.menu .mi')`)) await clickOn(`document.querySelector('.menu .mi')`);
  await until(`!!${split}`, 'nút Tách ra', 40000); await clickOn(split); await until(`document.querySelectorAll('.card.work').length===2`, 'card con'); await sleep(1500);
  const work = `document.querySelectorAll('.card.work').length`, button = `document.querySelector('#tb-closed')`;
  await clickOn(`document.querySelector('.card.work [data-act=close]')`); await stow(); await until(`${work}===0&&!${button}.hidden`, 'cất cả nhánh'); await sleep(500);
  await key('f', 'KeyF', 70, CTRL); await until(`!!${find}.querySelector('.fr')`, 'dòng đã đóng trong ô tìm'); await both('27-tim-da-dong');
  await key('Enter', 'Enter', 13); await until(`!!${peek}?.querySelector('.turn')`, 'xem từ ô tìm'); await sleep(500);
  check('Đã đóng, trên máy: chọn ở ô tìm là xem, đủ hai card, không card nào về bàn', await ev(`${peek}.querySelectorAll('section').length===2&&${work}===0&&!${button}.hidden&&!${peek}.querySelector('textarea,input,[data-act]:not([data-act=bottom])')&&![...${peek}.querySelectorAll('.fold-note')].some(n=>n.offsetParent)&&[...${peek}.querySelectorAll('.fold span')].every(e=>e.scrollWidth<=e.clientWidth)`), await ev(`[...${peek}.querySelectorAll('.pht,.pkh')].map(e=>e.innerText.replace(/\\s+/g,' ')).join(' | ')`));
  await both('28-xem'); await key('Escape', 'Escape', 27); await sleep(300); check('Esc đóng màn xem', await ev(`!${peek}&&${work}===0`));
  await clickOn(button); const re = `document.querySelector('.menu.shut [data-do=reopen]')`; await until(`!!${re}`, 'menu Đã đóng'); await sleep(300);
  { const [x, y] = await center(re); for (const n of [1, 2]) for (const t of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', buttons: t === 'mousePressed' ? 1 : 0, clickCount: n }); } await sleep(400);
  check('Menu Đã đóng: bấm đúp Mở lại chỉ là một lần', await ev(`${re}?.textContent==='Bấm lần nữa'&&${work}===0`)); await both('29-menu-da-dong');
  await until(`${re}?.textContent==='Mở lại'`, 'nút trở lại như cũ sau 4 giây'); await clickOn(re); await sleep(400); await clickOn(re); await until(`${work}===2`, 'nhánh về bàn');
  check('Menu Đã đóng: bấm hai lần thì nhánh về bàn', await ev(`${button}.hidden`)); await sleep(1200);
  await clickOn(`document.querySelector('.card.work [data-act=close]')`); await stow(); await until(`${work}===0`, 'cất lần hai'); await clickOn(`${told}.querySelector('button')`); await until(`${work}===2`, 'Hoàn tác');
  check('Hoàn tác sau khi cất vẫn một lần bấm', true); await sleep(1200);
  await clickOn(`document.querySelector('.card.work [data-act=close]')`); await stow(); await until(`${work}===0`, 'cất lần ba'); await sleep(500);
  await key('f', 'KeyF', 70, CTRL); await until(`!!${find}.querySelector('.fr')`, 'ô tìm'); await key('Enter', 'Enter', 13); await until(`!!${peek}?.querySelector('.turn')`, 'xem lần nữa');
  await ev(`import('/src/mock.js').then(m=>m.backend.closed.forget(document.querySelector('#tabs .on').dataset.desk,null))`); await sleep(400);
  check('Đang xem mà nơi khác xóa mục: màn xem đóng, có một dòng báo', await ev(`!${peek}&&${told}.classList.contains('on')`), await ev(`${told}.innerText`));

  // Bản mới: viên gợi ý trên bàn và Cài đặt → Ứng dụng nói cùng một điều, trả lời ở đâu cũng được
  const offer = m => ev(`import('/src/mock.js').then(x=>x.release(${JSON.stringify(m)}))`), tip = `document.querySelector('#tip')`, page = `document.querySelector('#panel .pn-body')`, got = { version: '9.9.0', move: false };
  const answers = at => ev(`[...${at}.querySelectorAll('button[data-act]')].filter(b=>b.offsetHeight&&b.dataset.act).map(b=>b.innerText.trim()).join('|')`);
  await offer({ ...got, state: 'new' }); await until(`${tip}.offsetHeight>0&&/9\\.9\\.0/.test(${tip}.innerText)`, 'viên báo bản mới'); check('Bản mới: viên gợi ý có Để sau và Cập nhật', await inside(`${tip}.querySelector('.pri')`) && await answers(tip) === 'Để sau|Cập nhật', await ev(`${tip}.innerText`)); await both('15-ban-moi');
  await clickOn(`document.querySelector('#customize')`); await clickOn(`document.querySelector('.pn-tab[data-tab=app]')`); await until(`!!document.querySelector('#s-boot')`, 'mục Ứng dụng'); check('Cài đặt → Ứng dụng: số bản, cùng hai nút, công tắc tự chạy đang tắt', await ev(`/DeskPocket 0\\.5\\.0/.test(${page}.innerText)&&!document.querySelector('#s-boot').checked`) && await answers(page) === 'Để sau|Cập nhật', await ev(`${page}.innerText`)); await both('15-ung-dung');
  await clickOn(`document.querySelector('#s-boot')`); await until(`document.querySelector('#s-boot')?.checked`, 'bật tự chạy'); await clickOn(`${page}.querySelector('[data-act=get]')`); await until(`/Đang tải DeskPocket 9\\.9\\.0… \\d+%/.test(${page}.innerText)`, 'tiến độ tải');
  await until(`!!${page}.querySelector('[data-act=now]')`, 'tải xong', 5000); await clickOn(`document.querySelector('#panel [data-close]')`); await sleep(300); check('Tải xong mà còn việc đang chạy: hỏi chờ xong việc hay dừng', await answers(tip) === 'Dừng việc và cập nhật|Cập nhật khi xong việc', await ev(`${tip}.innerText`)); await both('15-tai-xong');
  await offer({ ...got, state: 'failed', code: 'up-sig' }); await sleep(300); check('Cập nhật hỏng: viên gợi ý nói lý do, vừa màn hình', await inside(`${tip}.querySelector('.pri')`) && await ev(`/chữ ký/.test(${tip}.innerText)`), await ev(`${tip}.innerText`)); await shot('15-cap-nhat-hong');
  await clickOn(`${tip}.querySelector('[data-act=later]')`); await until(`!${tip}.offsetHeight`, 'viên gợi ý đi'); await ev(`document.documentElement.dataset.mode==='light'||document.querySelector('#theme').click()`);

  // Linux thiếu sandbox: viên gợi ý chỉ tới hướng dẫn; ẩn rồi thì Cài đặt → Ứng dụng vẫn nói
  await ev(`import('/src/mock.js').then(x=>{x.backend.app.sandbox='missing'})`); await offer({ state: 'none' }); await until(`${tip}.offsetHeight>0&&/bubblewrap/.test(${tip}.innerText)`, 'viên báo thiếu sandbox'); check('Thiếu sandbox: viên gợi ý có Ẩn và Xem cách sửa', await inside(`${tip}.querySelector('.pri')`) && await answers(tip) === 'Ẩn|Xem cách sửa', await ev(`${tip}.innerText`)); await both('15-thieu-sandbox');
  await clickOn(`${tip}.querySelector('[data-act=box-hide]')`); await until(`!${tip}.offsetHeight`, 'ẩn viên gợi ý'); await clickOn(`document.querySelector('#customize')`); await clickOn(`document.querySelector('.pn-tab[data-tab=app]')`); await until(`!!document.querySelector('#s-box')`, 'dòng lớp bảo vệ'); check('Ẩn rồi thì Cài đặt → Ứng dụng vẫn chỉ tới hướng dẫn', await ev(`/CAI-DAT\\.md#/.test(document.querySelector('#s-box').href)&&/mở lại DeskPocket/.test(${page}.innerText)`)); await both('15-sandbox-cai-dat');
  await ev(`import('/src/mock.js').then(x=>{x.backend.app.sandbox=null})`); await clickOn(`document.querySelector('#panel [data-close]')`); await ev(`document.documentElement.dataset.mode==='light'||document.querySelector('#theme').click()`);

  // Gỡ DeskPocket: mọi mục chọn sẵn; bản riêng bị từ chối thì chưa gỡ gì; chỉ gửi đi đúng thứ còn chọn
  await clickOn(`document.querySelector('#customize')`); await clickOn(`document.querySelector('.pn-tab[data-tab=app]')`); const gone = `document.querySelector('#panel .gone')`, boxes = () => ev(`[...${gone}.querySelectorAll('input')].map(b=>b.dataset.gone+(b.checked?'+':'-')+(b.disabled?'khóa':'')).join(' ')`);
  await ev(`import('/src/mock.js').then(({backend:b})=>{globalThis.GO={old:{drop:b.owns.drop,remove:b.app.remove,b}};b.owns.drop=async()=>{throw Object.assign(new Error('x'),{code:'apart-running'})};b.app.remove=async m=>{GO.sent=m;throw new Error('Thử thôi')}})`);
  await clickOn(`${gone}.querySelector('.btn')`); await until(`${gone}.querySelectorAll('input').length===4`, 'danh sách mục để gỡ'); check('Gỡ: mọi mục chọn sẵn, chỉ app là không bỏ chọn được', await boxes() === 'app+khóa claude+ desk+ own+', await boxes()); await both('15-go');
  const goHold = async ms => { await ev(`${gone}.querySelector('[data-hold]').scrollIntoView({block:'nearest'})`); const [x, y] = await still(`${gone}.querySelector('[data-hold]')`); await mouse('mousePressed', x, y, 0, 1); await sleep(ms); await mouse('mouseReleased', x, y, 0, 0); };
  await clickOn(`${gone}.querySelector('[data-gone=claude]')`); await goHold(250); await sleep(500); check('Gỡ: thả tay sớm thì không có gì xảy ra', await ev(`!GO.sent&&!${gone}.querySelector('[role=alert]')`));
  await goHold(1300); await until(`!!${gone}.querySelector('[role=alert]')`, 'lời về bản riêng chưa xóa được'); check('Gỡ: bản riêng đang có việc thì chưa gỡ gì, mục đó tự bỏ chọn', await boxes() === 'app+khóa claude- desk+ own-' && await ev(`!GO.sent&&/Còn việc đang làm/.test(${gone}.innerText)`), await boxes()); await ev(`${gone}.querySelector('[role=alert]').scrollIntoView({block:'center'})`); await both('15-go-tu-choi');
  await goHold(1300); await until(`!!GO.sent`, 'lời gỡ gửi đi'); check('Gỡ: gửi đúng thứ còn chọn', await ev(`JSON.stringify(GO.sent)`) === '{"claude":false,"desk":true}', await ev(`JSON.stringify(GO.sent)`));
  await ev(`GO.old.b.owns.drop=GO.old.drop;GO.old.b.app.remove=GO.old.remove;0`); await clickOn(`document.querySelector('#panel [data-close]')`); await ev(`document.documentElement.dataset.mode==='light'||document.querySelector('#theme').click()`);

  await clickOn(`document.querySelector('#customize')`); await clickOn(`document.querySelector('.pn-tab[data-tab=link]')`);
  await until(`!!document.querySelector('#s-link:not(:disabled)')`, 'mục Kết nối');
  check('Kết nối: mặc định tắt, mạng riêng chọn sẵn, mạng thường không chọn được', await ev(`!document.querySelector('#s-link').checked&&!!document.querySelector('.nets input:checked')&&!document.querySelector('.net.off input')`), await ev(`document.querySelector('.nets').innerText.replace(/\\s+/g,' ')`));
  await clickOn(`document.querySelector('#s-link')`);
  const add = `[...document.querySelectorAll('.link .btn.pri')].find(b=>b.textContent.trim()==='Thêm thiết bị'&&!b.disabled)`;
  await until(`!!${add}`, 'bật Kết nối'); await sleep(400); await both('14-ket-noi');
  await ev(`${add}.scrollIntoView({block:'center'})`); await clickOn(add);
  await until(`!!document.querySelector('.pairbox .qr path')`, 'mã QR');
  await shot('15-ma-qr-toi'); // thiết bị của bản mẫu vào sau 4 giây và khung mã tự đóng: không kịp chụp hai chế độ trong một lần
  check('Kết nối: khung Thêm thiết bị có mã QR và đường dẫn', await ev(`document.querySelector('.pairbox .purl').textContent.startsWith('http')`));
  await until(`!!document.querySelector('.devs li')&&!document.querySelector('.pairbox')`, 'thiết bị vào thì khung mã tự đóng');
  await ev(`document.documentElement.dataset.mode==='light'||document.querySelector('#theme').click()`); await sleep(500);
  await clickOn(add); await until(`!!document.querySelector('.pairbox .qr path')`, 'mã QR lần hai'); await shot('15-ma-qr-sang');
  await until(`document.querySelectorAll('.devs li').length===2`, 'thiết bị thứ hai');
  const devs = await ev(`[...document.querySelectorAll('.devs li')].map(l=>l.innerText.replace(/\\s+/g,' '))`);
  check('Kết nối: hai thiết bị cùng tên vẫn phân biệt được', devs[0] !== devs[1] && devs.every(t => /Ghép .*từ 100\./.test(t)), devs.join(' | '));
  await ev(`document.querySelector('.devs').scrollIntoView({block:'center'})`); await sleep(300); await both('22-thiet-bi');
  await ev(`[...document.querySelectorAll('.link .guide')].forEach(d=>{d.open=true});document.querySelector('.link .guide').scrollIntoView()`); await sleep(400); await both('16-huong-dan');
  await ev(`[...document.querySelectorAll('.link .guide')].at(-1).scrollIntoView({block:'end'})`); await sleep(300);
  check('Kết nối: hướng dẫn HTTPS nói không trỏ proxy vào cổng chính', await ev(`[...document.querySelectorAll('.link .guide')].at(-1).innerText.includes('Không bao giờ trỏ proxy vào cổng chính')`));
  await both('17-huong-dan-https');

  /* chỉ còn địa chỉ HTTPS (tên miền riêng), ô HTTPS còn chữ sai */
  await ev(`import('/src/mock.js').then(m=>m.backend.remote.set({on:true,addr:null,https:'https://desk.example.com'}))`); await sleep(300);
  const net = `document.querySelector('.nets input')`, box = `document.querySelector('#s-https')`;
  await ev(`${box}.value='desk.example.com';${box}.dispatchEvent(new Event('input'));${net}.scrollIntoView({block:'center'})`); await clickOn(`${net}.closest('label')`); await sleep(400);
  check('Kết nối: đổi mạng bị từ chối thì lựa chọn về như cũ', await ev(`!${net}.checked`), await ev(`document.querySelector('#toast').innerText`));
  await ev(`${add}.scrollIntoView({block:'center'})`); await clickOn(add); await until(`!!document.querySelector('.pairbox .qr path')`, 'mã QR của địa chỉ HTTPS');
  check('Kết nối: mã của tên miền riêng không đòi mạng Tailscale', await ev(`!document.querySelector('.pairbox .hint').innerText.includes('Tailscale')`), await ev(`document.querySelector('.pairbox .hint').innerText`));
  await ev(`document.querySelector('#s-link').scrollIntoView({block:'center'})`); await clickOn(`document.querySelector('#s-link')`); await sleep(400);
  check('Kết nối: ô HTTPS còn chữ sai vẫn tắt được', await ev(`!document.querySelector('#s-link').checked&&!document.querySelector('.link .astat')&&${box}.value==='desk.example.com'`));

  /* bấm nút lúc card còn đang dài ra theo chữ: nút dưới con trỏ phải đứng yên (src/still.js). Mỗi kiểu bấm TAPS lần, mỗi lần trên card mới:
     rê chuột tới nút, chờ như người ngắm, nhấn, giữ, thả. Chữ về nhanh hơn thật để lần nào cũng có dòng mới trong lúc đó */
  const TAPS = 8;
  await send('Page.addScriptToEvaluateOnNewDocument', { source: DESK });
  await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: `http://localhost:${appPort}/?mock` });
  await until(`!!globalThis.__desk&&!document.querySelector('#splash')`, 'bàn mới để thử bấm lúc card nhận chữ', 40000);

  /* sắp xếp lại bàn: card con đã kéo đi về cạnh card cha, Hoàn tác trả lại chỗ đã kéo; cả khi chỉ còn một việc lúc ô đang mở */
  await ev(`(async()=>{const {cards}=await import('/src/state.js'),desk=__desk,cfg={model:'opus',mode:'ask',effort:'high',folder:'~/x'},root=title=>desk.root({title,cfg});
    [...cards.values()].filter(c=>!cards.has(c.parent)).forEach(c=>desk.close(c));const a=root('Việc A'),b=root('Việc B'),k=desk.child(a,{type:'work',title:'Con',cfg}),far=()=>{k.x=a.x-900;k.y=a.y+2000;k.moved=true;k.el.style.left=k.x+'px';k.el.style.top=k.y+'px'};
    far();globalThis.FAN={k,a,b,far,at:()=>[k.x-a.x,k.y-a.y,!!k.moved].join(),drop:()=>desk.close(b)}})()`);
  for (const one of [false, true]) {
    await ev('FAN.far()');
    await clickOn(`document.querySelector('#tb-tidy')`); await until(`!!document.querySelector('.menu.tidy')`, 'ô Sắp xếp lại bàn');
    if (one) { await ev('FAN.drop()'); await sleep(900); }
    await clickOn(`document.querySelector('.menu.tidy .pri')`); await sleep(900);
    const [x, y, moved] = (await ev('FAN.at()')).split(',');
    check(`Sắp xếp lại bàn đưa card con đã kéo về cạnh card cha${one ? ', chỉ còn một việc' : ''}`, +x > 0 && +x < 900 && +y === 0 && moved === 'false', await ev('FAN.at()'));
    await clickOn(`document.querySelector('#toast button')`); await sleep(700);
    check(`Hoàn tác đưa card con về chỗ đã kéo${one ? ', chỉ còn một việc' : ''}`, await ev('FAN.at()') === '-900,2000,true', await ev('FAN.at()'));
  }
  await ev('__desk.close(FAN.a)');
  await ev(`(${tapping})()`);
  const aim = async (act, what = act) => { // con trỏ tới nơi mà nút vừa dời thì đi theo, như người
    let at, was; for (let n = 0; n < 10 && (!at || `${at}` !== was); n++) {
      at = await ev(`TAP.at('${act}')`); if (!at) throw new Error(`không thấy nút ${what}`);
      await mouse('mouseMoved', at[0] - 3, at[1], 0, 0); await mouse('mouseMoved', at[0], at[1], 0, 0); await sleep(50); was = `${await ev(`TAP.at('${act}')`)}`;
    }
    return at;
  };
  const press = async ([x, y]) => { await mouse('mousePressed', x, y, 0, 1); await sleep(90); await mouse('mouseReleased', x, y, 0, 0); await sleep(30); };
  for (const [kind, act, what] of [['list', 'lsplit', 'Tách ra'], ['up', 'lsplit', 'Tách ra, khung chat đã cuộn lên'], ['stop', 'stop', 'Dừng'], ['ask', 'allow', 'Cho phép'], ['under', 'allow', 'Cho phép, card phía trên đang dài ra'], ['strip', 'allow', 'Cho phép ở dải Việc của bạn'], ['panel', 'stop', 'Dừng trong khung mở rộng']]) {
    let missed = 0;
    for (let i = 0; i < TAPS; i++) { await ev(`TAP.setup('${kind}')`); const at = await aim(act, what); await sleep(120); await press(at); if (!await ev('TAP.hits')) missed++; }
    check(`Bấm "${what}" lúc card đang nhận chữ`, !missed, `trượt ${missed}/${TAPS}`);
  }
  // dừng lâu trên một nút rồi rê sang nút kề bên, qua khe giữa hai nút: nút kia phải còn ở chỗ mắt đã nhắm lúc bắt đầu rê
  for (const [kind, where] of [['ask', 'cùng card'], ['under', 'card phía trên đang dài ra']]) for (const [a, b, what] of [['allow', 'deny', 'Cho phép sang Từ chối'], ['deny', 'allow', 'Từ chối sang Cho phép']]) {
    let missed = 0; const moved = [];
    for (let i = 0; i < 4; i++) {
      await ev(`TAP.setup('${kind}')`); const from = await aim(a); await sleep(1500); const to = await ev(`TAP.at('${b}')`);
      for (let j = 1; j <= 10; j++) { await mouse('mouseMoved', from[0] + (to[0] - from[0]) * j / 10, from[1] + (to[1] - from[1]) * j / 10, 0, 0); await sleep(12); }
      moved.push(Math.round((await ev(`TAP.at('${b}')`))[1] - to[1])); await press(to); await sleep(100);
      if (await ev('TAP.said') !== (b === 'allow')) missed++;
    }
    check(`Dừng 1,5 giây rồi rê từ ${what}, ${where}`, !missed, `trượt ${missed}/4, nút dời ${moved.join(' ')} px`);
  }
  // rời nút thì lớn tiếp; card ở cột khác thì không bị giữ theo
  await ev(`TAP.setup('stop')`); await ev(`(TAP.far(),0)`); await aim('stop'); const h0 = (await ev('TAP.chat()'))[0], f0 = (await ev('TAP.chat(TAP.farEl)'))[0];
  await sleep(500); const h1 = (await ev('TAP.chat()'))[0], f1 = (await ev('TAP.chat(TAP.farEl)'))[0];
  await mouse('mouseMoved', 5, 450, 0, 0); await sleep(1200); const h2 = (await ev('TAP.chat()'))[0];
  check('Chuột ở trên nút thì khung chat giữ chiều cao, rời ra thì lớn tiếp', h0 === h1 && h2 > h1, [h0, h1, h2].join(' → '));
  check('Card ở cột khác vẫn lớn trong lúc đó', f1 > f0, [f0, f1].join(' → '));
  await ev(`TAP.setup('under')`); await aim('allow'); await sleep(1200); const apart = ev('TAP.gap(1500)'); await mouse('mouseMoved', 5, 450, 0, 0);
  check('Lúc card trên trượt về chiều cao thật, card dưới đi theo, không bị đè', await apart > 40, `gần nhất ${await apart} px`);
  // vừa rời nút đã nắm góc card trên: cỡ mới tính từ chiều cao thật, không từ khung đang bị giữ. Rồi card đã có cỡ thì hết giữ cũng không phình ra
  await ev(`TAP.setup('under')`); await aim('allow'); await sleep(900); const full = (await ev('TAP.chat(document.querySelector(".card.work"))'))[1];
  await dragBy(...await ev('TAP.corner()'), 0, 60); const { set } = await ev('TAP.sized(100)');
  check('Kéo cỡ ngay sau khi rời nút: tính từ chiều cao thật', set >= Math.min(full, 420) + 50, `chữ cao ${full}, kéo thêm 60, đặt ${set} px`);
  await ev(`TAP.setup('under')`); await ev('TAP.quiet()'); await dragBy(...await ev('TAP.corner()'), 0, 120); await sleep(300); await ev('TAP.go()'); await aim('allow'); const sized = await ev('TAP.sized(4500)');
  check('Card đã kéo cỡ: hết giữ thì không phình ra, card dưới không bị đẩy', sized.tall === sized.set && sized.moved === 0, `đặt ${sized.set}, cao nhất ${sized.tall}, card dưới dời ${sized.moved} px`);
  // qua lại giữa hai card cùng cột: mỗi khung chỉ bị giữ tối đa 6 giây
  await ev(`TAP.setup('under')`); const pong = [];
  for (let i = 0; i < 9; i++) { const p = (await ev('TAP.spots()'))[i % 2]; await mouse('mouseMoved', p[0] - 2, p[1], 0, 0); await mouse('mouseMoved', ...p, 0, 0); await sleep(900); pong.push((await ev(`TAP.chat(document.querySelector('.card.work'))`))[0]); }
  check('Qua lại giữa hai card cùng cột: khung card trên không bị giữ mãi', pong[0] === pong[4] && pong.at(-1) > pong[0], pong.join(' '));
  // chuột nằm yên quá thời gian giữ: đứng yên gần 3 giây, rồi nút trượt đi chứ không nhảy một cú
  await ev(`TAP.setup('stop')`); await aim('stop'); const rest = await ev(`TAP.watch('stop',4500)`);
  check('Chuột nằm yên trên nút: giữ gần 3 giây rồi thả, nút trượt đi chứ không nhảy', rest.still > 2000 && rest.still < 3500 && rest.moved > 100 && rest.step < rest.moved / 2, `đứng yên ${Math.round(rest.still)} ms, dời ${Math.round(rest.moved)} px, cú lớn nhất ${Math.round(rest.step)} px`);
  await ev(`TAP.setup('stop')`); const shaky = await aim('stop'), s0 = (await ev('TAP.chat()'))[0];
  for (let i = 0; i < 20; i++) { await mouse('mouseMoved', shaky[0] + i % 2, shaky[1], 0, 0); await sleep(200); }
  const s1 = (await ev('TAP.chat()'))[0]; check('Tay rung trên nút không kéo dài thời gian giữ', s1 > s0, [s0, s1].join(' → '));
  // cuộn lên trong khung đang bị giữ, rồi khung lớn lại và thấy hết chữ: không còn gì để cuộn thì lại bám cuối
  await ev(`TAP.setup('stop')`); await aim('stop'); await sleep(700); await ev('TAP.quiet()');
  const [wx, wy] = await ev(`(()=>{const r=document.querySelector('.card.work .thread').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: wx, y: wy, deltaX: 0, deltaY: -900 }); await sleep(200);
  const freed = () => ev(`(()=>{const t=document.querySelector('.card.work .thread');return [!!t.free,t.offsetHeight,t.scrollHeight,!t.nextElementSibling.hidden]})()`), up1 = await freed();
  await mouse('mouseMoved', 5, 450, 0, 0); await sleep(1300); const up2 = await freed();
  check('Cuộn lên trong khung đang bị giữ: khung lớn lại đủ chữ thì thôi hiện "Xuống cuối"', up1[0] && up1[3] && up2[1] >= up2[2] && !up2[0] && !up2[3], [up1, up2].map(x => x.join(',')).join(' → '));
  // gửi bằng Enter khi chuột nằm trên ô gõ, tay còn chạm chuột: câu trả lời hiện ra đủ
  await ev('TAP.fresh()'); await sleep(300); const typing = await ev('TAP.prompt()'); await mouse('mouseMoved', typing[0] - 20, typing[1], 0, 0);
  await type('Tìm file lớn nhất'); await mouse('mouseMoved', ...typing, 0, 0);
  await key('Enter', 'Enter', 13);
  const seen = []; for (let i = 0; i < 6; i++) { await sleep(400); const p = await ev('TAP.prompt()'); await mouse('mouseMoved', p[0] + i % 2, p[1], 0, 0); seen.push(await ev('TAP.chat()')); }
  check('Gửi bằng Enter khi chuột ở trên ô gõ thì câu trả lời không bị nhốt trong khung bé', seen.at(-1)[1] > seen[0][0] && seen.every(([h, all]) => h >= Math.min(all, 400)), seen.map(x => x.join('/')).join(' '));
  // khung mở rộng vẫn được giữ khi card đổi trạng thái
  await ev(`TAP.setup('panel')`); await aim('stop'); await sleep(200); const p0 = (await ev('TAP.chat()'))[0]; await ev(`TAP.status('wait')`); await sleep(400); const p1 = (await ev('TAP.chat()'))[0];
  check('Khung mở rộng vẫn đứng yên khi card đổi trạng thái', p0 === p1, [p0, p1].join(' → '));
  // cú thả chuột không tới được trang: thấy chuột đi mà không nhấn gì thì coi là đã thả
  await ev(`TAP.setup('stop')`); await mouse('mousePressed', ...await aim('stop'), 0, 1); await sleep(100); const u0 = (await ev('TAP.chat()'))[0];
  for (let i = 0; i < 3; i++) await mouse('mouseMoved', 600 + i * 20, 700, 0, 0);
  await sleep(700); const u1 = (await ev('TAP.chat()'))[0]; await mouse('mouseReleased', 640, 700, 0, 0);
  check('Mất cú thả chuột thì card vẫn lớn tiếp', u1 > u0, [u0, u1].join(' → '));
  await ev('TAP.end()');
} catch (e) {
  // khung hình có còn được vẽ không: trang vẽ theo khung hình, nên trình duyệt ngừng vẽ thì mọi thứ trông như treo
  const draws = await send('Runtime.evaluate', { expression: `Promise.race([new Promise(r=>requestAnimationFrame(()=>r('vẽ'))),new Promise(r=>setTimeout(()=>r('ngừng vẽ'),2000))]).then(s=>document.visibilityState+', '+s)`, awaitPromise: true, returnByValue: true }).then(r => r.result.value).catch(() => '?'); // chưa mở được trang thì `send` chưa nối vào đâu, và lỗi gốc ở e.message mới là thứ cần in
  check('Kịch bản chạy hết', false, `${e.message} (trang: ${draws})`);
  try { writeFileSync(join(out, 'loi.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } catch {}
}
check('Console không có lỗi', !errors.length, errors.slice(0, 5).join(' | '));
try { await Promise.race([send('Browser.close'), sleep(2000)]); } catch {}
await tidy(kids, [home, profile], edge);
const bad = checks.filter(c => !c.ok).length;
console.log(bad ? `✕ ${bad} bước hỏng. Ảnh ở ${out}` : `✓ Qua hết ${checks.length} bước. Xem ảnh sáng và tối ở ${out}`);
process.exit(bad ? 1 : 0);
