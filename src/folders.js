// The folder picker: browse the folders of this machine and pick one to work in. UI only: `browse(folder)` → {path, home, list}
// comes from the backend (folder null = home; it may reject with a message to show).
import { render, html, nothing } from './vendor/lit-html/lit-html.js';
import { WIN, sep, topOf, join, parent, baseName } from './path.js';

const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase(); // "du an" finds "Dự án"
/** Names that contain `q`, those starting with it first. Hidden folders only when `q` starts with a dot. */
export function matches(list, q) {
  const k = plain(q.trim()), hit = list.filter(n => (k[0] === '.' || n[0] !== '.') && plain(n).includes(k));
  return [...hit.filter(n => plain(n).startsWith(k)), ...hit.filter(n => !plain(n).startsWith(k))];
}
/** The path as steps to click; everything up to the home folder is one step. */
export function crumbs(path, home) {
  const s = sep(path), inHome = path === home || path.startsWith(home + s), out = [{ name: 'Máy này', path: '/' }], top = topOf(path);
  let at = inHome ? home : top;
  if (inHome) out.push({ name: home.split(s).at(-1), path: home });
  else if (top) out.push({ name: top.replace(/\\$/, ''), path: top });
  for (const name of path.slice(at.length).split(s).filter(Boolean)) out.push({ name, path: at = join(at, name) });
  return out;
}
/** A typed or pasted path: the folder to open and what is left to filter by. null when it is only a name. */
export function typed(value, cur) {
  const win = WIN.test(cur) || WIN.test(value), i = Math.max(value.lastIndexOf('/'), win ? value.lastIndexOf('\\') : -1) + 1, head = value.slice(0, i);
  if (win && /^\\(\\[^\\]*(\\[^\\]*)?)?$/.test(value)) return null; // `\\server\share` still being typed
  return i ? { head, dir: /^[/~]/.test(head) || (win && /^(\\|[a-z]:)/i.test(head)) ? head : join(cur, head) } : null;
}

const MAX = 300; // rows drawn at once; typing finds the rest
const FOLDER = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;

/** Resolves with the picked path, or null when cancelled. current: the folder in use, the picker opens next to it. */
export function pickDir(browse, current) {
  const dlg = document.createElement('dialog'); dlg.className = 'fpick'; dlg.setAttribute('aria-label', 'Chọn thư mục làm việc');
  document.body.append(dlg);
  let cur = null, rows = [], sel = -1, err = '', busy = false, seq = 0;
  const input = () => dlg.querySelector('input'), child = n => join(cur.path, n);

  const draw = () => {
    const q = input()?.value ?? '';
    const all = cur ? matches(cur.list, q) : []; rows = all.slice(0, MAX); sel = Math.min(sel, rows.length - 1);
    const steps = cur ? crumbs(cur.path, cur.home) : [], to = target(), root = to === '/';
    render(html`
      <div class="fh"><b>Chọn thư mục làm việc</b><button class="ico" data-x aria-label="Đóng" @click=${() => dlg.close()}>×</button></div>
      <input type="text" placeholder="Lọc theo tên, hoặc dán đường dẫn" aria-label="Lọc theo tên, hoặc dán đường dẫn" spellcheck="false" autocomplete="off"
        role="combobox" aria-expanded="true" aria-controls="fplist" aria-activedescendant=${sel >= 0 ? 'fp' + sel : nothing} @input=${onInput} @compositionend=${onInput} @keydown=${onKey}>
      <nav aria-label="Đường dẫn">${steps.map((s, i) => html`${i ? html`<span>›</span>` : nothing}<button ?disabled=${i === steps.length - 1} @click=${() => go(s.path)}>${s.name}</button>`)}</nav>
      ${err ? html`<p class="ferr" role="alert">${err}</p>` : nothing}
      <div class="fl${busy ? ' busy' : ''}" id="fplist" role="listbox" aria-label="Thư mục con">
        ${rows.map((n, i) => html`<button class="fr${i === sel ? ' on' : ''}" id=${'fp' + i} role="option" aria-selected=${i === sel} tabindex="-1" title=${n}
          @click=${e => e.detail < 2 && go(child(n))}>${FOLDER}<span>${n}</span><i>›</i></button>`)}
        ${all.length > MAX ? html`<p>Còn ${all.length - MAX} thư mục nữa. Gõ tên để tìm.</p>` : nothing}
        ${rows.length || (err && !cur) ? nothing : html`<p>${!cur || busy ? 'Đang mở…' : q ? 'Không có thư mục nào khớp.' : 'Không có thư mục con nào ở đây.'}</p>`}
      </div>
      <div class="ff"><span class="khint"><kbd>↑</kbd><kbd>↓</kbd> <kbd>Enter</kbd> mở · <kbd>⌫</kbd> lên một cấp</span>
        <button class="btn" @click=${() => dlg.close()}>Hủy</button>
        <button class="btn pri" ?disabled=${!to || busy || root} title=${root ? 'Cả máy thì quá rộng. Hãy mở một thư mục bên trong.' : to ?? ''} @click=${choose}>${to && !root ? html`Chọn “<span>${baseName(to)}</span>”` : 'Chọn'}</button></div>`, dlg);
  };
  const target = () => sel >= 0 ? child(rows[sel]) : input()?.value.trim() ? null : cur?.path; // the highlighted folder, or the open one; none when what you typed matches nothing
  // a row can be a symlink: hand over the real path, as the daemon remembers it, or the menu would list the folder twice
  const choose = async () => { const to = target(); if (!to || busy || to === '/') return; busy = true; draw(); dlg.close(sel < 0 ? to : await browse(to).then(r => r.path, () => to)); };
  /** head: the typed text this answers; it leaves the input once the folder is open. */
  async function go(dir, head) {
    const me = ++seq; busy = true; err = ''; draw();
    try {
      const r = await browse(dir); if (me !== seq) return;
      cur = r; const box = input();
      box.value = head && box.value.startsWith(head) ? box.value.slice(head.length) : '';
      sel = box.value ? 0 : -1; busy = false; draw(); dlg.querySelector('.fl').scrollTop = 0; box.focus();
    } catch (e) {
      if (me !== seq) return;
      if (!cur && dir !== null) return go(null); // the folder used last time is gone
      busy = false; err = e.message; draw();
    }
  }
  function onInput(e) {
    const p = !e.isComposing && cur && typed(input().value, cur.path);
    if (p) return go(p.dir, p.head);
    err = ''; sel = input().value.trim() ? 0 : -1; draw();
  }
  function onKey(e) {
    if (e.isComposing) return;
    const v = input().value, step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && rows.length) { e.preventDefault(); sel = sel < 0 ? (step > 0 ? 0 : rows.length - 1) : (sel + step + rows.length) % rows.length; draw(); dlg.querySelector('.fr.on').scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); if (busy || e.repeat) return; if (v.trim() === '~') go(null); else if (sel >= 0) go(child(rows[sel])); else if (!v.trim()) choose(); }
    else if (e.key === 'Backspace' && !v && !e.repeat && cur && !busy && cur.path !== '/') { e.preventDefault(); go(parent(cur.path)); }
  }
  dlg.addEventListener('keydown', e => e.stopPropagation()); // the desk's shortcuts stay out; Esc closes the dialog by itself
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  draw(); dlg.showModal(); input().focus();
  go(current ? parent(current) : null);
  return new Promise(done => dlg.addEventListener('close', () => { seq++; dlg.remove(); done(dlg.returnValue || null); }));
}
