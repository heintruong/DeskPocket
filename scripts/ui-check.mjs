// Thử giao diện trong một trình duyệt thật, không cần ai ngồi bấm: tìm card, khung, sắp xếp lại bàn, chế độ điện thoại, mục Kết nối (docs/UI-SPEC.md §3 luật 12, §4).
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
  // `--use-mock-keychain`: macOS không hỏi mật khẩu Keychain cho hồ sơ tạm.
  run(browser, ['--headless=new', `--remote-debugging-port=${bugPort}`, `--user-data-dir=${profile}`, '--window-size=1400,900', '--no-first-run', '--use-mock-keychain', 'about:blank']);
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
  const clickOn = async (sel, mod) => {
    // chờ tới khi phần tử thật sự nằm trên cùng ở chỗ sẽ bấm (màn hình chào, hiệu ứng hiện ra)
    await until(`(()=>{const e=${sel};if(!e)return false;const r=e.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(e===t||e.contains(t))})()`, 'bấm được: ' + sel);
    let p = await center(sel); // còn đang trượt vào thì chờ nó đứng yên, không thì bấm trượt
    for (let i = 0, was; i < 20 && String(was) !== String(p); i++) { was = p; await sleep(80); p = await center(sel); }
    await click(p[0], p[1], mod);
  };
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
  await until(`!!${split}`, 'nút Tách ra', 40000);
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
  await shot('5-menu-sang');
  await clickOn(`document.querySelector('.menu .mi[data-id=tidy]')`); await sleep(800);
  check('Xếp theo tên chạy, khung còn nguyên', await ev(`!!${grp}&&!${grp}.hidden`));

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
  await key('Escape', 'Escape', 27);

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
  await clickOn(`document.querySelector('.pn-tab[data-tab=notify]')`); await clickOn(`document.querySelector('#panel [data-sw=notify]')`);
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
} catch (e) {
  // khung hình có còn được vẽ không: trang vẽ theo khung hình, nên trình duyệt ngừng vẽ thì mọi thứ trông như treo
  const draws = await send('Runtime.evaluate', { expression: `Promise.race([new Promise(r=>requestAnimationFrame(()=>r('vẽ'))),new Promise(r=>setTimeout(()=>r('ngừng vẽ'),2000))]).then(s=>document.visibilityState+', '+s)`, awaitPromise: true, returnByValue: true }).then(r => r.result.value, () => '?');
  check('Kịch bản chạy hết', false, `${e.message} (trang: ${draws})`);
  try { writeFileSync(join(out, 'loi.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); } catch {}
}
check('Console không có lỗi', !errors.length, errors.slice(0, 5).join(' | '));
try { await Promise.race([send('Browser.close'), sleep(2000)]); } catch {}
await tidyUp();
const bad = checks.filter(c => !c.ok).length;
console.log(bad ? `✕ ${bad} bước hỏng. Ảnh ở ${out}` : `✓ Qua hết ${checks.length} bước. Xem ảnh sáng và tối ở ${out}`);
process.exit(bad ? 1 : 0);
