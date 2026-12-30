// Thử giao diện trong một trình duyệt thật, không cần ai ngồi bấm: tìm card, khung, sắp xếp lại bàn, tìm trong "Đã đóng", phiên Claude Code, bản riêng (docs/UI-SPEC.md §3 luật 12, §4).
//   node scripts/ui-check.mjs [--out <thư mục ảnh>] [--browser <đường dẫn Edge hoặc Chrome>]
// Tự bật daemon ở một cổng trống với thư mục nhà tạm (không đụng ~/.claude và ~/.deskpocket thật), mở bản ?mock trong Edge hoặc
// Chrome không giao diện với hồ sơ tạm, bấm chuột và gõ phím qua cổng gỡ lỗi của trình duyệt, chụp ảnh sáng và tối, rồi dọn hết.
// Không nằm trong scripts/test.mjs: cần một trình duyệt, và ảnh vẫn phải có người xem. Dùng để kiểm trên Windows qua ssh.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
const gone = k => new Promise(ok => k.exitCode !== null || k.signalCode ? ok() : k.once('exit', ok));
async function tidyUp() {
  for (const k of kids) try { k.kill(); } catch {}
  await Promise.race([Promise.all(kids.map(gone)), sleep(5000)]);
  // Windows: tiến trình con của trình duyệt còn giữ file hồ sơ thêm một lúc sau khi nó thoát
  for (const d of [home, profile]) try { rmSync(d, { recursive: true, force: true, maxRetries: 40, retryDelay: 300 }); } catch (e) { console.error(`Chưa xóa được ${d}: ${e.code}`); }
}

const checks = [], errors = [];
const check = (name, ok, note = '') => { checks.push({ name, ok: !!ok, note: String(note) }); console.log(`${ok ? '✓' : '✕'} ${name}${note ? ': ' + note : ''}`); };
let send = async () => {};
try {
  const appPort = await freePort(), bugPort = await freePort();
  // như daemon/test/server.test.mjs: env tối thiểu, thư mục nhà tạm, API trỏ vào cổng chết. Khóa và đăng nhập của máy không tới được daemon, và nó không gọi được Claude thật
  run(process.execPath, ['daemon/server.js', '--port', String(appPort)], { PATH: E.PATH, HOME: home, USERPROFILE: home, TMPDIR: home, TEMP: home, TMP: home, ANTHROPIC_BASE_URL: 'http://127.0.0.1:9',
    ...(process.platform === 'win32' && { SystemRoot: E.SystemRoot, APPDATA: join(home, 'AppData', 'Roaming'), LOCALAPPDATA: join(home, 'AppData', 'Local') }) });
  await up(`http://localhost:${appPort}/`, 'daemon');
  // Edge tự đăng nhập tài khoản của máy vào hồ sơ trống rồi đồng bộ tiện ích về; một tiện ích mở tab riêng, tab thử bị ẩn và thôi vẽ khung hình (30/12)
  run(browser, ['--headless=new', '--disable-sync', '--disable-extensions', `--remote-debugging-port=${bugPort}`, `--user-data-dir=${profile}`, '--window-size=1400,900', '--no-first-run', 'about:blank']);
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
  await clickOn(`document.querySelector('.menu.shut [data-do=reopen]')`); await sleep(1200);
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
} catch (e) {
  check('Kịch bản chạy hết', false, e.message);
  try { writeFileSync(join(out, 'loi.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } catch {}
}
check('Console không có lỗi', !errors.length, errors.slice(0, 5).join(' | '));
try { await Promise.race([send('Browser.close'), sleep(2000)]); } catch {}
await tidyUp();
const bad = checks.filter(c => !c.ok).length;
console.log(bad ? `✕ ${bad} bước hỏng. Ảnh ở ${out}` : `✓ Qua hết ${checks.length} bước. Xem ảnh sáng và tối ở ${out}`);
process.exit(bad ? 1 : 0);
