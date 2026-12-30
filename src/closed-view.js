// A closed piece of work, to read only (docs/UI-SPEC.md §4 "Đã đóng"): the cards of the branch in a dialog, drawn by the same templates as a
// card on the desk. Nothing here is on the desk: no entry in `cards`, no place, nothing saved. The only thing it asks the backend for is `load`.
import { render, html, nothing } from './vendor/lit-html/lit-html.js';
import { unsafeHTML } from './vendor/lit-html/directives/unsafe-html.js';
import { I, esc, chip, stChip } from './ui.js';
import { nameOf } from './state.js';
import { readCard } from './record.js';
import { threadTpl, folderChip, brief, errBox, watchPerm } from './card-view.js';
import { ago, twice } from './controls.js';

/** x: a row of `backend.closed.on`. load() → the cards, root first; reopen(): pressed twice; shot(card, button): a picture opens large; back: a phone, where ✕ is "go back".
 *  → the dialog. It goes away by itself once closed. */
export function viewClosed(x, { load, reopen, shot, back }) {
  const dlg = document.createElement('dialog'), two = twice(), name = x.name || 'Việc mới'; dlg.className = 'panel peek'; dlg.setAttribute('aria-label', `Đã đóng: ${name}`);
  let list = [], say = 'Đang mở…';
  const close = html`<button class="ico" data-x aria-label=${back ? 'Quay lại' : 'Đóng'}>${unsafeHTML(back ? I.back : I.close)}</button>`;
  const one = (c, i) => html`<section data-id=${c.id}>${i ? unsafeHTML(`<div class="pkh">${c.parent ? I.branch : ''}${c.ref ? chip('id', esc(c.ref)) : ''}<b>${esc(nameOf(c))}</b>${stChip(c.status)}</div>`) : nothing}
    ${unsafeHTML(brief(c, true))}${threadTpl(c, true, true)}${unsafeHTML(errBox(c, true))}</section>`;
  const draw = () => { render(html`<div class="ph">${back ? close : nothing}<div class="phm"><div class="pht"><div class="title" title=${name}>${name}</div>${list.length ? unsafeHTML(stChip(list[0].status)) : nothing}</div>
      <div class="phx"><small>Đã cất ${ago(x.at, Date.now(), 'vừa xong')}${x.count > 1 ? ` · ${x.count} card` : ''}</small>${unsafeHTML(folderChip({ cfg: { folder: x.folder } }))}</div></div><span class="sp"></span>${back ? nothing : close}</div>
    <div class="pb" tabindex="0" autofocus>${say ? html`<p class="pks" role="status">${say}</p>` : list.map(one)}</div>
    <div class="pf"><span>Chỉ để xem. Mở lại thì việc về bàn và hỏi tiếp được.</span><button class="btn pri" data-do="reopen" data-t="Mở lại" data-l=${`Mở lại: ${name}`} aria-label=${`Mở lại: ${name}`}>Mở lại</button></div>`, dlg); watchPerm(dlg); };
  dlg.addEventListener('keydown', e => { e.stopPropagation(); if (e.repeat && ['Enter', ' '].includes(e.key)) e.preventDefault(); }); // the desk's shortcuts stay out; a held key is one press; Esc closes the dialog by itself
  dlg.addEventListener('focusout', e => { if (e.target === two.armed) two.calm(); });
  dlg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (e.target === dlg || b?.matches('[data-x]')) return dlg.close();
    if (b?.dataset.act === 'shot') return shot(list.find(c => c.id === b.closest('section').dataset.id), b);
    if (b?.dataset.do === 'reopen' && two.press(b, e)) { dlg.close(); reopen(); }
  });
  dlg.addEventListener('close', () => { two.calm(); dlg.remove(); });
  draw(); document.body.append(dlg); dlg.showModal();
  load().then(l => { list = l.map(readCard).filter(Boolean); say = list.length ? '' : 'Không đọc được việc này.'; }, e => { say = e.message; }).then(() => dlg.open && draw());
  return dlg;
}
