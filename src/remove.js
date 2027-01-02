// Cài đặt → Ứng dụng → Gỡ DeskPocket (docs/UI-SPEC.md §4, docs/plans/2027-01-02-go-app.md): chọn thứ bị xóa, giữ nút để gỡ. Chỉ gặp `backend.app` và `backend.owns`.
//   createRemovePage({app, owns, toast, running, done}) → {el, draw(), leave()}
//   running(): số việc đang chạy · done(): lời gỡ đã được nhận, DeskPocket đang tắt
import { render, html, nothing } from './vendor/lit-html/lit-html.js';
import { sizeText } from './controls.js';
import { baseName } from './path.js';
import { forget } from './look.js';
import { holder, refused, warning } from './owns.js';

const titleOf = r => r.repo ? baseName(r.repo) : r.own.replace(/-[0-9a-f]{6}$/, '');
/** Bản riêng DeskPocket không xóa giúp được: repo gốc đã mất, đang nằm tạm, hay không xét được. */
const stuck = r => r.state !== 'gone' && (['lost', 'aside'].includes(r.state) || !!r.no);
/** Điều sẽ mất cùng các bản riêng, mỗi bản một dòng {name, text}; phần đã làm thì vẫn vào nhánh. */
export function losing(rows) {
  return rows.map(r => {
    if (stuck(r)) return { name: titleOf(r), text: 'DeskPocket không xóa giúp được, sẽ ở lại.' };
    const w = warning(r), lose = r.state === 'gone' ? [] : [w.lose?.join(''), w.git?.join(''), r.cut && w.more[0]];
    return { name: titleOf(r), text: [...lose, r.old && `Bản cũ của file từ ${r.old.times} lần đưa về thì mất hẳn.`].filter(Boolean).join(' ') || 'Không mất gì.' };
  });
}
/** Xóa các bản riêng bằng đúng đường của mục Bản riêng → [{name, text}] những bản chưa xóa được, và vì sao. Một bản hỏng không chặn bản khác. */
export async function dropAll(owns, rows) {
  const no = [];
  for (const r of rows) {
    if (stuck(r)) continue;
    let old = false;
    try { if (r.state !== 'gone') await owns.drop(r.own, r.seen); old = true; if (r.old) await owns.clear(r.own, r.old); } catch (e) { no.push({ name: titleOf(r), text: refused(e, old) }); }
  }
  return no;
}

export function createRemovePage({ app, owns, toast, running, done }) {
  const el = document.createElement('div'); el.className = 'gone';
  let on = false, size = null, rows = null, failed = null, busy = '', no = [], keep = {}; // on: hộp đang mở · keep: mục đã bỏ chọn · no: bản riêng chưa xóa được
  const grip = holder(() => go());
  const look = () => { failed = null; return Promise.all([app.removeInfo(), owns.list()]).then(([s, l]) => { size = s; rows = l; }, e => { failed = e.message; }).finally(draw); };
  function open() { on = true; keep = {}; no = []; size = rows = null; draw(); look().then(() => el.querySelector('.goneq')?.scrollIntoView({ block: 'nearest' })); }
  function leave() { if (!busy) on = false; }
  async function go() {
    if (busy || !size) return;
    busy = 'Đang gỡ…'; no = []; draw();
    try {
      if (rows.length && !keep.own) {
        busy = 'Đang cất bản riêng vào nhánh…'; draw(); no = await dropAll(owns, rows);
        if (no.length) { rows = await owns.list(); keep = { ...keep, own: true }; busy = ''; return draw(); } // chưa gỡ gì: đọc lý do đã, giữ nút lần nữa thì gỡ phần còn lại
      }
      busy = 'Đang gỡ…'; draw();
      await app.remove({ claude: !keep.claude, desk: !keep.desk });
      await forget(!keep.desk); done();
    } catch (e) { toast(e.message); }
    busy = ''; draw();
  }
  const pick = (id, name, bytes, note, fixed) => html`<label class="gonei"><input type="checkbox" data-gone=${id} .checked=${!keep[id]} ?disabled=${fixed || !!busy} @change=${e => { keep = { ...keep, [id]: !e.target.checked }; draw(); }}>
    <span><b>${name}</b>${bytes ? html` <small>${sizeText(bytes)}</small>` : nothing}<span class="hint">${note}</span></span></label>`;
  const lines = list => list.length ? html`<ul>${list.map(x => html`<li><b>${x.name}</b>: ${x.text}</li>`)}</ul>` : nothing;
  const question = () => {
    const n = running();
    return html`<div class="ownq goneq" role="group" aria-label="Gỡ DeskPocket">
      ${failed ? html`<p class="cq">${failed}</p>` : !size ? html`<p class="cq" role="status">Đang xem DeskPocket để gì trên máy…</p>` : html`<p class="cq">Mục còn dấu chọn sẽ bị xóa. Bỏ dấu chọn để giữ lại.</p>
      ${pick('app', 'DeskPocket', size.app, 'Ứng dụng và mục tự chạy khi đăng nhập máy.', true)}
      ${size.claude ? pick('claude', 'Claude Code đã tải cho DeskPocket', size.claude, 'Giữ lại thì lần sau cài không phải tải lần nữa.') : nothing}
      ${pick('desk', 'Bàn, hội thoại và cài đặt', size.desk, html`Gồm cả việc trong Đã đóng. <span class="lose">Xóa là <b>mất hẳn</b>.</span> Giữ lại thì cài lại là thấy bàn cũ.`)}
      ${rows.length ? pick('own', `Bản riêng (${rows.length})`, 0, html`Phần đã làm được cất vào nhánh của repo trước khi xóa.${keep.own ? nothing : lines(losing(rows))}`) : nothing}
      ${no.length ? html`<div class="hint warn" role="alert">Chưa gỡ gì. Các bản riêng này chưa xóa được:${lines(no)}Giữ nút lần nữa thì DeskPocket được gỡ, còn chúng ở lại.</div>` : nothing}
      <p class="cq">Dự án của bạn, Claude Code ở terminal và đăng nhập của nó không bị đụng tới.${n ? html` <span class="lose">${n} việc đang chạy sẽ dừng.</span>` : nothing}</p>`}
      <div class="cb"><button class="btn" ?disabled=${!!busy} @click=${() => { on = false; draw(); el.querySelector('.btn').focus({ preventScroll: true }); }}>Thôi</button>
      ${failed ? html`<button class="btn" @click=${() => { failed = null; draw(); look(); }}>Thử lại</button>` : busy ? html`<button class="btn" disabled role="status">${busy}</button>`
        : html`<button class="btn hold" data-hold ?disabled=${!size} @pointerdown=${grip.down} @pointerup=${grip.stop} @pointercancel=${grip.stop} @lostpointercapture=${grip.stop} @blur=${grip.stop} @keydown=${grip.keydown} @keyup=${grip.keyup}><i></i><span>Giữ để gỡ</span></button>`}</div></div>`;
  };
  function draw() {
    render(html`<div class="set"><div><label id="s-gone-n">Gỡ DeskPocket</label><p class="hint">Xóa DeskPocket khỏi máy này. Bạn chọn được thứ muốn giữ lại.</p></div>
      <button class="btn" aria-labelledby="s-gone-n" aria-expanded=${on} ?disabled=${!!busy} @click=${() => { if (on) { on = false; draw(); } else open(); }}>Gỡ…</button></div>${on ? question() : nothing}`, el);
  }
  return { el, draw, leave };
}
