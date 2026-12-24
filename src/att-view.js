// What the files of a question, and the pictures a tool gave back, look like: a chip each, a picture opens large. The files themselves: src/attach.js.
import { render, html, nothing } from './vendor/lit-html/lit-html.js';
import { MAX_SHOTS } from './wire.js';

const DOC = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>`;
/** One chip per file; a picture opens large. edit: with a remove button (data-act="unatt", data-i). */
export const attsTpl = (atts, edit) => atts?.length ? html`<div class="atts">${atts.map((a, i) => html`<span class="att${a.thumb ? ' pic' : ''}${a.up ? ' up' : ''}" title=${a.up ? `Đang tải lên: ${a.name}` : a.name} style=${a.pct == null ? nothing : `--p:${a.pct}%`}>${a.thumb
  ? html`<button class="see" aria-label=${'Xem ảnh ' + a.name} @click=${e => e.detail < 2 && seeImage(a)}><img src=${a.thumb} alt="" draggable="false"></button>`
  : html`${DOC}<span>${a.name}</span>${a.pct == null ? nothing : html`<b>${a.pct}%</b>`}`}${edit ? html`<button class="ax" data-act="unatt" data-i=${i} aria-label=${'Gỡ ' + a.name}>×</button>` : nothing}</span>`)}</div>` : nothing;

export const shotName = s => `Ảnh từ ${s.tool.replace(/^mcp__/, '').replace('__', ' · ')}`;
const NOT = { 'shot-big': 'quá lớn (trên 5 MB hoặc 40 triệu điểm ảnh)', 'shot-bad': 'không phải ảnh PNG, JPEG, GIF hay WebP', 'shot-many': `mỗi lượt hiện tối đa ${MAX_SHOTS} ảnh` };
/** The pictures of a turn, then how many are not here and why. One without its small copy (still being made, or gone) is only a name. */
export const shotsTpl = shots => shots?.length ? html`<div class="atts shots">${shots.filter(s => s.id).map(s => html`<span class="att${s.thumb ? ' pic' : ''}" title=${shotName(s)}>${s.thumb
  ? html`<button class="see" data-act="shot" data-id=${s.id} aria-label=${'Xem lớn: ' + shotName(s)}><img src=${s.thumb} alt="" draggable="false"></button>`
  : html`${DOC}<span>${shotName(s)}</span>`}</span>`)}</div>${shots.filter(s => s.code).map(s => html`<div class="cut">${s.n} ảnh không hiện: ${NOT[s.code]}</div>`)}` : nothing;

/** a: {name, thumb}, and the whole picture: `file`, or `src`, an address that may be gone by now */
export function seeImage(a) {
  const dlg = document.createElement('dialog'), r = new FileReader(), big = new Image(); dlg.className = 'imgv'; dlg.setAttribute('aria-label', a.name);
  const draw = src => render(html`<img src=${src} alt=${a.name}><div><span>${a.name}</span><button class="ico" aria-label="Đóng">×</button></div>`, dlg);
  draw(a.thumb); r.onload = () => draw(r.result); big.onload = () => draw(a.src);
  if (a.file) r.readAsDataURL(a.file); else if (a.src) big.src = a.src;
  dlg.addEventListener('keydown', e => e.stopPropagation()); // the desk's shortcuts stay out; Esc closes the dialog by itself
  dlg.addEventListener('click', e => { if (e.detail < 2) dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}
