// Cài đặt → Kết nối (docs/UI-SPEC.md §4): cho điện thoại vào bàn này. Chỉ hiện ở phía máy. Nói chuyện với `backend.remote`, không biết gì về daemon.
//   createRemotePage({remote, toast, changed}) → {el, draw(), enter(), side()}
//   el: hộp của trang, src/panel.js gắn vào khung bên phải · enter(): trang vừa được mở · changed(side): trang này ở phía nào, 'local' hay 'remote'
import { render, html, nothing } from './vendor/lit-html/lit-html.js';
import { encode } from './vendor/uqr/uqr.js';
import { ago } from './controls.js';
import { copy } from './ui.js';

const AGAIN = 300, CALM = 4000; // như menu Đã đóng: ms tối thiểu giữa hai lần bấm Gỡ · ms rồi nút trở lại như cũ
const MAC = /^Mac/.test(globalThis.navigator?.platform ?? ''); // mục này chỉ hiện trên chính máy chạy DeskPocket, nên trình duyệt ở máy nào thì daemon ở máy đó

/** Địa chỉ HTTPS gõ vào → {https} (null: để trống) hoặc {error}. Daemon vẫn xét lại; ở đây chỉ để nói cho dễ hiểu. */
export function httpsOf(typed) {
  const t = typed.trim();
  if (!t) return { https: null };
  try { const u = new URL(t); if (u.protocol === 'https:' && !u.username && !u.password && ['', '/'].includes(u.pathname) && !u.search && !u.hash) return { https: u.origin }; } catch { /* không phải địa chỉ */ }
  return { error: 'Địa chỉ phải có dạng https://tên-máy, không có gì phía sau.' };
}
/** Mạng dùng khi bật: cái đang chọn, nếu không thì mạng riêng đầu tiên. Đã khai chỉ đường HTTPS thì không tự mở thêm đường. */
export const netOf = (nets, link, pick) => pick !== undefined ? pick : link.addr ?? (link.https ? null : nets?.find(n => n.kind === 'private')?.addr ?? null);
/**
 * Tin sẽ gửi khi đổi một thứ trong mục này: {send}, hoặc {error, guide}. `p`: thứ vừa đổi. Hai đường đi cùng nhau vì `remote.set` thay trọn cả hai.
 * Tắt thì luôn gửi được, với hai địa chỉ đang dùng: chữ gõ dở trong ô HTTPS không được giữ cửa mở.
 */
export function wish(link, nets, pick, typed, p) {
  if (p.on === false) return { send: { on: false, addr: link.addr, https: link.https } };
  const h = httpsOf(typed ?? link.https ?? '');
  if (h.error) return { error: h.error };
  const send = { on: link.on, addr: netOf(nets, link, pick), https: h.https, ...p };
  return send.on && !send.addr && !send.https ? { error: 'Chưa có mạng riêng nào để dùng. Làm theo hướng dẫn ở đầu mục, hoặc khai một địa chỉ HTTPS.', guide: true } : { send };
}
/** Tạo được mã ghép: mọi đường đều mở, hoặc mất mạng riêng mà còn địa chỉ HTTPS (đường dẫn của mã đi bằng HTTPS). */
export const canPair = link => link.state === 'on' || link.state === 'net-gone' && !!link.https;
/** Điện thoại phải ở đâu thì mở được đường dẫn của mã. Địa chỉ HTTPS của `tailscale serve` cũng chỉ có trong mạng Tailscale. */
export const reach = url => { const u = new URL(url); return u.protocol === 'https:' && !u.hostname.endsWith('.ts.net') ? 'Điện thoại phải vào được địa chỉ dưới đây.' : 'Điện thoại phải đang ở trong cùng mạng Tailscale.'; };
/** Hai máy cùng tên thì phân biệt bằng lúc ghép và chỗ ghép. */
export const origin = d => `Ghép ${new Date(d.at).toLocaleString('vi', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })} · ${d.from ? `từ ${d.from}` : 'qua HTTPS'}`;
/** Thời gian còn lại của mã, "4:59". */
export const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// tối trên nền sáng ở cả hai chế độ, lề 4 ô: máy quét cần vậy
function qr(text) {
  const { data, size } = encode(text, { ecc: 'M', border: 4 });
  const d = data.flatMap((row, y) => row.map((on, x) => on ? `M${x} ${y}h1v1h-1z` : '')).join('');
  return html`<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="Mã QR để thêm thiết bị"><path d=${d}/></svg>`;
}

export function createRemotePage({ remote, toast, changed }) {
  const el = document.createElement('div'); el.className = 'link';
  let link = null, nets = null, pick, typed = null, pair = null, busy = false, job = Promise.resolve(), guide = null, armed = null, calm = 0, tick = 0;
  // pick: mạng vừa chọn khi Kết nối còn tắt · typed: chữ trong ô HTTPS chưa áp dụng · pair: {url, until, had: id các thiết bị đã có} · armed: {id, since} thiết bị đang chờ bấm Gỡ lần hai

  remote?.on(r => {
    const was = link; link = r;
    if (pair) {
      const come = r.devices.find(d => !pair.had.has(d.id));
      if (come) { pair = null; toast(`${come.name} đã kết nối`); } else if (!r.on) pair = null;
    }
    if (was?.side !== r.side) changed(r.side);
    draw();
  });

  const run = f => { // một việc một lúc: bấm hai lần chỉ gửi một
    if (busy) return Promise.resolve(); busy = true; draw();
    return job = f().catch(e => toast(e.message)).finally(() => { busy = false; draw(); });
  };
  const look = () => remote.nets().then(l => { nets = l; guide ??= !l.some(n => n.kind === 'private'); draw(); }, e => { nets = []; toast(e.message); draw(); });
  const again = () => { nets = null; draw(); look(); };
  /** Đổi đường thì mã đang hiện hết dùng được. */
  async function apply(p) {
    if (p.on === false) await job; // rời ô HTTPS để bấm Tắt thì ô đó vừa gửi một tin: chờ nó rồi mới tắt
    const { send, error, guide: g } = wish(link, nets, pick, typed, p);
    if (error) { if (g) guide = true; return void toast(error); }
    return run(() => remote.set(send).then(() => { if (send.on) pick = undefined, typed = null; pair = null; }));
  }
  const pickNet = async addr => { pick = addr; if (link.on) { await apply({}); pick = undefined; } draw(); }; // bị từ chối thì về mạng đang dùng
  const add = () => run(async () => { const had = new Set(link.devices.map(d => d.id)); pair = { ...await remote.pair(), had }; }).then(() => { const b = el.querySelector('.pairbox'); b?.scrollIntoView({ block: 'nearest' }); b?.querySelector('.btn').focus({ preventScroll: true }); });
  const clip = async text => toast(await copy(text) ? 'Đã sao chép' : 'Trình duyệt không cho sao chép. Hãy chọn chữ rồi chép tay.');
  function drop(d) {
    const now = performance.now();
    if (armed?.id !== d.id) { armed = { id: d.id, since: now }; clearTimeout(calm); calm = setTimeout(() => { armed = null; draw(); }, CALM); return draw(); }
    if (now - armed.since < AGAIN) return; // bấm đúp không phải là hai lần
    clearTimeout(calm); armed = null; run(() => remote.drop(d.id).then(() => toast(`Đã gỡ ${d.name}`)));
  }

  const status = () => {
    if (!link.on) return nothing;
    const [color, text] = link.state === 'net-gone' ? ['butter', html`Không thấy mạng đã chọn trên máy này. Mở lại Tailscale thì DeskPocket tự nối lại, hoặc chọn mạng khác.${link.https ? html` Vẫn vào được qua <code>${link.https}</code>.` : nothing}`]
      : link.state === 'port-busy' ? ['rose', `Cổng ${link.port} đang bị chương trình khác dùng. Tắt chương trình đó thì DeskPocket tự mở lại.`]
      : link.state === 'port-denied' ? ['rose', `Hệ điều hành không cho mở cổng ${link.port}. Chạy DeskPocket với --remote-port và một số khác.`]
      : ['mint', html`Đang mở ở <code>${[link.addr && `http://${link.addr}:${link.port}`, link.https].filter(Boolean).join(' · ')}</code>`];
    return html`<p class="astat" role="status" style=${`--c:var(--${color})`}>${text}</p>`;
  };
  const cmd = text => html`<span class="cmdline"><code>${text}</code><button class="btn" @click=${() => clip(text)}>Sao chép</button></span>`;
  const netRows = () => {
    const now = netOf(nets, link, pick), gone = link.addr && !nets.some(n => n.addr === link.addr);
    const good = nets.filter(n => n.kind === 'private'), rest = nets.filter(n => n.kind !== 'private'); // máy ảo, Docker… thêm cả chục mạng: gộp lại để không đẩy phần Thiết bị ra khỏi tầm mắt
    return html`${good.map(n => html`<label class="net"><input type="radio" name="net" .value=${n.addr} ?disabled=${busy}
        @change=${() => pickNet(n.addr)}><span><b>${n.name}</b><code>${n.addr}</code></span><small>đã mã hóa</small></label>`)}
      ${rest.length ? html`<div class="net off"><span>${rest.map(n => html`<i>${n.name} <code>${n.addr}</code></i>`)}</span><small>không mã hóa, chưa dùng được</small></div>` : nothing}
      ${gone ? html`<p class="hint">Mạng đã chọn trước đây (${link.addr}) không còn trên máy này.</p>` : nothing}
      ${good.length ? nothing : html`<p class="hint">Chưa thấy mạng riêng nào. Cài Tailscale theo hướng dẫn ở đầu mục, rồi bấm Dò lại.</p>`}`;
  };
  const pairRow = () => {
    if (!pair) return html`<div class="set"><div><b class="sl">Thêm thiết bị</b><p class="hint">Hiện một mã để điện thoại quét. Mã dùng được một lần, trong 5 phút.</p></div><button class="btn pri" ?disabled=${busy || !canPair(link)} @click=${add}>Thêm thiết bị</button></div>`;
    const left = pair.until - Date.now(), over = left <= 0;
    return html`<div class="pairbox">${over ? nothing : qr(pair.url)}<div>
      <b class="sl">${over ? 'Mã đã hết hạn' : 'Quét mã này bằng máy ảnh của điện thoại'}</b>
      <p class="hint">${over ? 'Tạo mã mới để thêm thiết bị.' : html`${reach(pair.url)} Mã còn dùng được <span class="clock">${clock(left)}</span>.`}</p>
      ${over ? nothing : html`<code class="purl">${pair.url}</code>`}
      <div class="btns wrap">${over ? html`<button class="btn pri" ?disabled=${busy} @click=${add}>Tạo mã mới</button>` : html`<button class="btn" @click=${() => clip(pair.url)}>Sao chép đường dẫn</button>`}<button class="btn" @click=${() => { pair = null; draw(); }}>Thôi</button></div>
    </div></div>`;
  };
  const devRows = () => link.devices.length ? html`<ul class="devs">${link.devices.map(d => { const sure = armed?.id === d.id; return html`<li><i class=${d.live ? 'up' : ''}></i>
      <div><b>${d.name}</b><small>${d.live ? 'Đang mở bàn này' : `Thấy lần cuối ${ago(d.seen, Date.now(), 'vừa xong')}`}</small><small>${origin(d)}</small></div>
      <button class=${'btn' + (sure ? ' sure' : '')} ?disabled=${busy} aria-label=${`${sure ? 'Bấm lần nữa để gỡ' : 'Gỡ'} ${d.name}. ${origin(d)}`} @click=${() => drop(d)}>${sure ? 'Bấm lần nữa' : 'Gỡ'}</button></li>`; })}</ul>
      <p class="hint">Gỡ thì thiết bị rời bàn ngay. Muốn vào lại phải quét mã mới. Tắt Kết nối thì danh sách này vẫn được giữ.</p>` : html`<p class="hint">Chưa có thiết bị nào.</p>`;

  function draw() {
    clearTimeout(tick);
    if (!el.isConnected || !link) return;
    render(html`
      <details class="guide" ?open=${guide === true} @toggle=${e => { guide = e.target.open; }}><summary>Chưa dùng Tailscale bao giờ? <b>Xem hướng dẫn 3 bước</b></summary>
        <ol><li>Cài <b>Tailscale</b> trên máy này và trên điện thoại (<code>tailscale.com/download</code>), đăng nhập cùng một tài khoản ở cả hai.</li>
          <li>Bật công tắc ngay bên dưới, để nguyên mạng Tailscale đang được chọn.</li>
          <li>Bấm <b>Thêm thiết bị</b>, rồi quét mã bằng máy ảnh của điện thoại.</li></ol>
        <p class="hint">Tailscale là một mạng riêng đã mã hóa, nối các máy của bạn với nhau dù ở nhà hay ở ngoài. ${link.https ? 'DeskPocket mở cửa trong mạng đó và ở địa chỉ HTTPS bạn đã khai.' : 'DeskPocket chỉ mở cửa trong mạng đó.'}</p></details>
      <div class="set"><div><label for="s-link" id="s-link-n">Cho thiết bị khác vào bàn này</label><p class="hint" id="s-link-d">Khi bật, việc đang làm chạy tiếp cả khi không còn trang nào mở, tới lúc xong hoặc cần bạn.</p></div>
        <input type="checkbox" role="switch" class="switch" id="s-link" aria-labelledby="s-link-n" aria-describedby="s-link-d" .checked=${link.on} ?disabled=${!link.on && (busy || !nets)}
          @change=${async e => { const s = e.target; await apply({ on: s.checked }); s.checked = link.on; }}></div>
      ${status()}
      ${link.on ? html`<p class="hint">Thiết bị đã thêm làm được mọi thứ như ngồi ở máy này, kể cả chạy lệnh. Chỉ thêm máy của bạn.</p>` : nothing}
      <h3 class="pn-sec">Mạng</h3>
      <div class="nets" role="radiogroup" aria-label="Mạng">${nets ? netRows() : html`<p class="hint">Đang dò mạng của máy…</p>`}</div>
      <div class="btns"><button class="btn" ?disabled=${!nets || busy} @click=${again}>Dò lại</button></div>
      <h3 class="pn-sec">Thiết bị</h3>
      ${link.on ? pairRow() : nothing}
      ${devRows()}
      <h3 class="pn-sec">HTTPS</h3>
      <div class="set"><div><label for="s-https" id="s-https-n">Địa chỉ HTTPS (tùy chọn)</label><p class="hint" id="s-https-d">Thêm một lớp chặn trang web lạ. Vào bàn từ một máy tính khác thì còn nhận được thông báo của trình duyệt; trên điện thoại thì chưa.</p></div>
        <input id="s-https" aria-describedby="s-https-d" placeholder="https://" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" .value=${typed ?? link.https ?? ''} ?disabled=${busy}
          @input=${e => { typed = e.target.value; }} @change=${() => { if (link.on && (httpsOf(typed ?? '').https !== link.https || httpsOf(typed ?? '').error)) apply({}); }}></div>
      <details class="guide"><summary><b>Cách thêm HTTPS</b></summary>
        <p class="hint warn">Luôn trỏ vào đúng cổng <code>${link.port}</code> như dưới đây. Không bao giờ trỏ proxy vào cổng chính <code>${location.port}</code>: cổng đó không hỏi khóa thiết bị.</p>
        <h4>Với Tailscale, 2 bước</h4>
        <ol><li>Chạy lệnh này trên máy này. Nếu Tailscale chưa bật HTTPS, lệnh in ra một đường dẫn để bật.${cmd(`tailscale serve --bg ${link.port}`)}${MAC ? html`<p class="hint">Tailscale cài từ App Store không có lệnh ngắn đó, dùng lệnh này:</p>${cmd(`/Applications/Tailscale.app/Contents/MacOS/Tailscale serve --bg ${link.port}`)}` : nothing}</li>
          <li>Dán địa chỉ <code>https://tên-máy.tên-mạng.ts.net</code> mà lệnh in ra vào ô ở trên.</li></ol>
        <p class="hint">Thiết bị đã thêm từ trước phải quét mã lại một lần, vì địa chỉ đã khác.</p>
        <h4>Với tên miền riêng</h4>
        <p class="hint">Dựng một reverse proxy có chứng chỉ (Caddy, nginx…) chuyển tên miền về <code>127.0.0.1:${link.port}</code>, giữ nguyên <code>Host</code>, rồi dán địa chỉ vào ô ở trên.</p>
        <p class="hint warn">Tên miền công khai thì cả internet gõ được vào cổng này. Giữa họ và quyền chạy lệnh trên máy bạn chỉ có khóa của thiết bị và mã 5 phút. Nên đặt nó sau một mạng riêng, hoặc thêm một lớp đăng nhập ở proxy.</p></details>`, el);
    for (const i of el.querySelectorAll('[name=net]')) i.checked = i.value === netOf(nets, link, pick); // bấm vào thì trình duyệt đã tự đổi, lit không biết
    if (pair && Date.now() < pair.until) tick = setTimeout(draw, 1000 - (Date.now() % 1000));
  }
  return { el, draw, enter() { again(); }, side: () => link?.side ?? null };
}
