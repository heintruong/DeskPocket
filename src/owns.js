// Cài đặt → Bản riêng (docs/UI-SPEC.md §4): mọi bản riêng của máy, xóa một bản, xóa chỗ giữ bản cũ của nó. Nói chuyện với `backend.owns`, không biết gì về daemon.
//   createOwnsPage({owns, toast, far}) → {el, draw(), enter()}
//   el: hộp của trang, src/panel.js gắn vào khung bên phải · enter(): trang vừa được mở · far(): trang này ở thiết bị khác, nên không mở được trình quản lý file
import { render, html, nothing } from './vendor/lit-html/lit-html.js';
import { ago, sizeText } from './controls.js';
import { baseName } from './path.js';

const HOLD = 900; // ms giữ nút, như khi đóng card (`askClose` của src/app.js)
/** Vài tên đầu: "a, b và 3 thứ khác". */
export const names = ({ files, more }) => files.join(', ') + (more ? ` và ${more} thứ khác` : '');
const ASIDE = 'Một chương trình đang giữ bản riêng này nên nó còn nằm tạm ở một thư mục tên .xoa-…, không mất gì. Đóng chương trình đó rồi mở lại trang này: nó tự về chỗ cũ.';
const BUSY = 'Lần xóa trước vẫn đang chạy. Đợi một lát rồi mở lại trang này. Phần đã làm đã nằm đủ ở nhánh.';
const BOOK = 'Phần ghi nhận của lần xóa trước bị mất hoặc hỏng, nên DeskPocket không biết file nào đã bị gỡ và không xóa tiếp. Phần đã làm có thể đã nằm ở một nhánh deskpocket/… của repo: kiểm bằng git log, chép ra thứ còn cần, rồi xóa tay thư mục này và chạy git worktree prune ở repo.';
const SAFE = 'Bản riêng vẫn còn nguyên.';
// vì sao chưa xóa được một bản riêng: OWN_CODES và vài mã khác của src/wire.js
const NO = {
  'apart-more': () => 'Vừa có thêm thứ bị git bỏ qua ở đó. Đọc lại phần sẽ mất rồi giữ nút lần nữa.',
  'apart-running': () => 'Còn việc đang làm ở bản riêng này. Đợi xong, hoặc bấm Dừng ở card đó, rồi xóa.',
  'apart-gone': () => 'Bản riêng này không còn ở đó nữa.',
  'apart-nested': f => `Trong bản riêng có repo git khác (${names(f)}), mà DeskPocket không cất giúp phần ở đó được. Lo xong phần đó rồi xóa. ${SAFE}`,
  'apart-mid': () => `Ở bản riêng này git còn giữ việc dở: đang gộp, rebase, bisect, hoặc phần cất tạm của một lần gộp. Làm cho xong hoặc hủy rồi xóa. ${SAFE}`,
  'apart-locked': () => `Bản riêng này đang được khóa bằng git worktree lock. Mở khóa bằng git worktree unlock rồi xóa. ${SAFE}`,
  'apart-other': () => `Bản riêng này không còn nối đúng với repo mà nó tách ra, nên không chắc phần đã làm được cất vào đâu. ${SAFE}`,
  'apart-held': () => `Có chương trình đang mở bản riêng này, như terminal hay trình soạn thảo. Đóng nó rồi thử lại. ${SAFE}`,
  'apart-aside': () => ASIDE,
  'apart-torn': () => `Ở bản riêng này có commit đã bị bỏ lại (sau amend, reset…) mà kho git thiếu một phần lịch sử của nó, nên DeskPocket không giữ giúp được, thử lại cũng vậy. Xem bằng git reflog ở thư mục đó và chép ra thứ cần giữ. Không cần nữa thì chạy git reflog expire --expire=now HEAD ở đó rồi xóa lại. ${SAFE}`,
  'apart-new': f => `Từ lần xóa dở tới giờ, ở đó có thứ mới, hoặc khác bản đã cất ở nhánh: ${names(f)}. Thứ nào còn cần mà chưa commit thì chép ra chỗ khác. Bỏ chúng khỏi bản riêng, chạy git reset ở đó, rồi xóa lại.`,
  'apart-busy': () => BUSY,
  'apart-book': () => BOOK,
  'apart-rest': () => 'Chưa xóa hết: còn file không xóa được. Phần đã làm đã nằm đủ ở nhánh của nó. Đóng chương trình đang mở các file đó rồi xóa lại.',
  'apart-lossy': f => `Commit không giữ được đúng nội dung của ${names(f)}, vì cấu hình git lược hoặc bỏ sót một phần. Chép ra chỗ khác, dời nó khỏi bản riêng, rồi xóa lại. ${SAFE}`,
  'apart-half': () => 'Một lần Đưa về của repo này bị ngắt giữa chừng và chưa khép lại. Bấm Đưa về ở card đó, hoặc làm theo lời trên card, rồi xóa.',
  'apart-wait': () => 'Có thể một DeskPocket khác đang đưa kết quả về repo này. Chờ vài phút rồi thử lại.',
  'apart-mark': () => `Kho git của repo thiếu hoặc hỏng một phần, nên không chắc phần đã làm được cất đủ. ${SAFE}`,
  'apart-filter': () => `Cấu hình git của máy này có hook hoặc bộ lọc mà các file này dùng tới, và DeskPocket chặn chương trình chạy cùng git trên macOS. ${SAFE}`,
  'apart-program': () => `Cấu hình git của repo này khai chương trình riêng hoặc nạp thêm file cấu hình khác. Bỏ phần đó rồi thử lại. ${SAFE}`,
};
const NOOLD = {
  'apart-gone': () => 'Bản cũ ở đây đã được xóa rồi.',
  'apart-more': () => 'Vừa có thêm bản cũ được giữ ở đó. Xem lại rồi giữ nút lần nữa.',
  'apart-half': () => 'Có một lần Đưa về đang làm hoặc bị ngắt giữa chừng, và nó cần chỗ này. Khép lần đó lại rồi xóa.',
  'apart-held': () => 'Có chương trình đang mở thư mục này. Đóng nó rồi thử lại. Chưa bản cũ nào bị xóa.',
};
/** Lời cho một lần xóa bị từ chối. @param e lỗi của `backend.owns`: `code`, `files`; `lost`: không rõ đã tới nơi chưa */
export const refused = (e, old = false) => e.lost ? e.message : ((old ? NOOLD : NO)[e.code]?.(e.files ?? { files: [], more: 0 }) ?? (old ? 'Chưa xóa được. Hãy thử lại.' : `Chưa xóa được. ${SAFE} Hãy thử lại.`));
/** Các ý ngắn về một bản riêng, dưới tên của nó. */
export function facts(r, now) {
  const n = r.desk.length, use = [n && `${n} card đang dùng`, r.closed && `${r.closed} việc trong Đã đóng`, r.away && 'có thể có card ở tab đang đóng'].filter(Boolean);
  return [r.state === 'ok' && (r.left < 0 ? 'chưa đếm được phần đã đổi' : r.left ? `${r.left} file chưa đưa về` : 'không còn gì chưa đưa về'), `tạo ${ago(r.at, now, 'vừa xong')}`, ...(use.length ? use : r.away ? [] : ['không card nào dùng'])].filter(Boolean);
}
/** Điều người dùng phải biết trước khi giữ nút xóa bản riêng: phần còn lại, phần sẽ mất, repo git sẽ mất cùng lịch sử (hoặc null), thêm…. */
export function warning(r) {
  const own = r.branch && (r.state === 'rest' || r.branch.startsWith('deskpocket/')), hid = r.hidden.files.length, git = r.repos.files.length;
  return { keep: own ? ['Phần đã làm còn ở nhánh ', r.branch, ', kể cả file chưa commit. Nhánh đó đã gộp vào nhánh đang mở ở thư mục chính thì được xóa luôn.'] : ['Phần đã làm được cất ở một nhánh mới tên ', 'deskpocket/giu-…', ', kể cả file chưa commit.'],
    lose: hid ? ['File bị git bỏ qua thì ', 'mất hẳn', `: ${names(r.hidden)}.`] : null,
    git: git ? [`Trong đó có repo git riêng: ${names(r.repos)}. Xóa là mất `, 'cả lịch sử commit', ' của nó.'] : null,
    more: [r.cut && 'Chỗ bị bỏ qua có nhiều thư mục quá nên chưa xem hết: có thể còn repo git khác bên trong.', r.desk.length && `${r.desk.length} card đang dùng sẽ chỉ còn để xem.`, r.closed && 'Việc trong Đã đóng mở lại thì cũng chỉ để xem.', r.old && 'Bản cũ của file trong thư mục của bạn vẫn được giữ.'].filter(Boolean) };
}
export const DROPPED = ({ kept, also }) => `Đã xóa bản riêng. ${kept ? `Phần đã làm ở nhánh ${kept}` : 'Nhánh của nó đã gộp vào nhánh đang mở ở thư mục chính nên cũng được xóa'}${also ? `. Commit không còn ở nhánh nào thì giữ ở ${also}` : ''}`;

/** Các sự kiện của một nút phải giữ mới làm, `done` khi giữ đủ: thả sớm thì lùi lại. Vẽ thẳng vào nút, vì lit không vẽ lại ở mỗi khung hình. */
export function holder(done) {
  let p = 0, on = false, was = 0, raf = 0, b = null;
  const step = now => {
    if (!b?.isConnected) { on = false; p = raf = 0; return; } // danh sách vẽ lại, nút này đã rời trang
    const dt = Math.min(50, now - was); was = now; p = Math.max(0, Math.min(1, p + (on ? dt / HOLD : -dt / 260))); b.querySelector('i').style.width = p * 100 + '%';
    if (p >= 1) { on = false; p = raf = 0; b.querySelector('i').style.width = 0; return done(); } // nút này có thể được giữ lần nữa
    raf = on || p ? requestAnimationFrame(step) : 0;
  };
  const start = e => { b = e.currentTarget; if (on) return; on = true; was = performance.now(); raf ||= requestAnimationFrame(step); }, stop = () => { on = false; };
  const key = e => e.key === ' ' || e.key === 'Enter';
  return { down: e => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} start(e); }, stop, keydown: e => { if (key(e)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) start(e); } }, keyup: e => { if (key(e)) stop(); } };
}

export function createOwnsPage({ owns, toast, far = () => false }) {
  const el = document.createElement('div'); el.className = 'owns';
  let rows = null, failed = null, ask = null, busy = null, no = null, fresh = 0;
  // ask: {own, old} đang hỏi trước khi xóa · busy: như vậy, đang xóa · no: {own, old, text} vì sao lần xóa vừa rồi không được · fresh: số của lần hỏi danh sách mới nhất

  const look = () => { const n = ++fresh; return owns.list().then(l => { if (n !== fresh) return; rows = l; failed = null; if (ask && !l.some(r => r.own === ask.own && (!ask.old || r.old))) ask = null; draw(); }, e => { if (n === fresh) { failed = e.message; draw(); } }); };
  owns?.on(() => { if (el.isConnected) look(); });

  const is = (x, r, old) => x?.own === r.own && x.old === old;
  const open = (r, old) => { no = null; ask = { own: r.own, old }; draw(); const b = el.querySelector('.ownq'); b?.scrollIntoView({ block: 'nearest' }); b?.querySelector('[data-hold]').focus({ preventScroll: true }); };
  const shut = r => { ask = null; draw(); (el.querySelector(`[data-own="${r.own}"] .btn`) ?? el).focus?.({ preventScroll: true }); };
  async function drop(r, old) {
    if (busy) return;
    busy = { own: r.own, old }; ask = no = null; draw();
    let why = null;
    try {
      if (old) { await owns.clear(r.own, r.old); toast('Đã xóa bản cũ'); } else toast(DROPPED(await owns.drop(r.own, r.seen)));
    } catch (e) { why = refused(e, old); }
    busy = null; await look();
    if (why) if (rows?.some(x => x.own === r.own && (old ? x.old : x.state !== 'gone'))) no = { own: r.own, old, text: why }; else toast(why); // không còn dòng nào để nói ở đó
    draw();
  }
  const reveal = (r, old) => owns.reveal(r.own, old).catch(e => toast(e.message));

  let grip = null; // của câu đang hỏi: vẽ lại giữa lúc giữ thì vẫn là nó
  const question = (r, old, text) => {
    if (grip?.of !== ask) grip = { of: ask, ...holder(() => drop(r, old)) };
    const g = grip;
    return html`<div class="ownq" role="group" aria-label=${old ? 'Xóa bản cũ' : 'Xóa bản riêng'}><p class="cq">${text}</p><div class="cb"><button class="btn" @click=${() => shut(r)}>Thôi</button>
      <button class="btn hold" data-hold @pointerdown=${g.down} @pointerup=${g.stop} @pointercancel=${g.stop} @lostpointercapture=${g.stop} @blur=${g.stop} @keydown=${g.keydown} @keyup=${g.keyup}><i></i><span>Giữ để xóa</span></button></div></div>`;
  };
  const show = (r, old) => far() ? nothing : html`<button class="btn" @click=${() => reveal(r, old)}>Hiện trong thư mục</button>`;
  const kill = (r, old, l) => is(busy, r, old) ? html`<button class="btn" disabled>Đang xóa…</button>` : html`<button class="btn" ?disabled=${!!busy} aria-expanded=${is(ask, r, old)} @click=${() => is(ask, r, old) ? shut(r) : open(r, old)}>${l}</button>`;
  const denied = (r, old) => is(no, r, old) ? html`<p class="hint warn" role="alert">${no.text}</p>` : nothing;
  const say = ([a, b, c]) => html`${a}<b>${b}</b>${c}`;
  function row(r, now) {
    const name = r.repo ? baseName(r.repo) : r.own.replace(/-[0-9a-f]{6}$/, ''), gone = r.state === 'gone', stay = ['lost', 'aside'].includes(r.state) || !!r.no, w = warning(r);
    return html`<li data-own=${r.own}>
      <div class="ownh"><div><b title=${r.repo ?? r.own}>${name}</b>${r.branch || gone ? html`<code>${r.branch ?? r.own}</code>` : nothing}
        <small>${gone ? 'Bản riêng đã xóa, còn giữ bản cũ của file' : facts(r, now).join(' · ')}</small></div>
        ${gone ? nothing : html`<div class="btns">${show(r, false)}${stay ? nothing : kill(r, false, 'Xóa')}</div>`}</div>
      ${r.desk.length ? html`<p class="hint">Card: ${r.desk.slice(0, 3).map(c => `“${c.title || 'chưa có tên'}”`).join(', ')}${r.desk.length > 3 ? '…' : ''}</p>` : nothing}
      ${r.no === 'apart-busy' || r.no === 'apart-book' ? html`<p class="hint warn">${NO[r.no]()}</p>`
        : r.state === 'rest' ? html`<p class="hint warn">Lần xóa trước chưa xong. Phần đã làm đã nằm ở nhánh; xóa lại để dọn nốt. Thứ gì viết thêm vào đây từ lúc đó thì không được cất giúp nữa.</p>`
        : r.state === 'lost' ? html`<p class="hint warn">Repo gốc không còn ở chỗ cũ, nên DeskPocket không cất phần đã làm vào nhánh được và không tự xóa. Xem rồi xóa tay thư mục này.</p>`
        : r.state === 'aside' ? html`<p class="hint warn">${ASIDE}</p>`
        : r.no ? html`<p class="hint warn">DeskPocket không xét được bản riêng này nên không xóa giúp được. Mở thư mục để xem, hoặc dùng <code>git worktree remove</code>.</p>` : nothing}
      ${is(ask, r, false) ? question(r, false, html`${say(w.keep)} ${w.lose ? html`<span class="lose">${say(w.lose)}${w.git ? html` ${say(w.git)}` : nothing}</span> ` : nothing}${w.more.join(' ')}`) : denied(r, false)}
      ${r.old ? html`<div class="ownh old"><div><small>Đang giữ bản cũ từ ${r.old.times} lần đưa về · ${sizeText(r.old.size)}</small></div><div class="btns">${show(r, true)}${kill(r, true, 'Xóa bản cũ')}</div></div>
        ${is(ask, r, true) ? question(r, true, html`Đây là bản cũ của các file <b>trong thư mục của bạn</b>, giữ lại trước mỗi lần đưa về. Có bản không nằm ở đâu khác. <span class="lose">Xóa là <b>mất hẳn</b>.</span>`) : denied(r, true)}` : nothing}</li>`;
  }
  function draw() {
    if (!el.isConnected) return;
    const now = Date.now();
    render(html`<p class="hint">Bản riêng là một bản đầy đủ của repo, để một việc không phải chờ việc khác sửa xong cùng thư mục. Đóng card thì bản riêng vẫn còn. Bản không còn card nào và chưa ai đụng vào thì DeskPocket tự xóa.</p>
      ${failed ? html`<p class="hint warn" role="alert">${failed}</p><div class="btns"><button class="btn" @click=${enter}>Thử lại</button></div>` : !rows ? html`<p class="hint" role="status">Đang xem các bản riêng…</p>`
        : rows.length ? html`<ul>${rows.map(r => row(r, now))}</ul>` : html`<p class="hint">Chưa có bản riêng nào. Bật Bản riêng trong ô Hỏi Claude khi chọn một repo git.</p>`}`, el);
  }
  function enter() { failed = ask = no = null; draw(); look(); }
  return { el, draw, enter };
}
