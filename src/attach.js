// Files that go along with a question: pick, paste, drop, check, upload. Both prompt boxes use it; the chips are in src/att-view.js.
// It knows no card: whoever calls gives a holder `to` ({atts}) and says how to draw it. Kinds and limits: src/wire.js, shared with the daemon.
// The backends and the Node tests import it too, so no lit-html here: that one needs a page.
import { MAX_FILE, MAX_OTHER, MAX_ATTS, MAX_ATTS_SIZE, MAX_CARD, MAX_THUMB, fileKind } from './wire.js';

// The daemon refuses with a code, the words are here; the codes after the blank line are the desk's own.
export const SAY = {
  'compact-none': 'Mở một card đang trò chuyện rồi gõ /compact ở đó',
  'compact-files': 'Lệnh /compact không nhận file. Bỏ file ra rồi gửi lại',
  'desk-command': 'Lệnh này do bàn lo, không gửi tới Claude. Gõ lại nó trong ô của card',
  'att-too-big': 'Ảnh, PDF và file chữ tối đa 5 MB',
  'att-huge': 'Mỗi file tối đa 50 MB',
  'att-empty': 'File trống nên không đính được',
  'att-folder': 'Không có thư mục làm việc thì chỉ nhận ảnh, PDF và file chữ. Hãy chọn thư mục để gửi loại file này',
  'att-card': 'Card này đã giữ đủ 200 MB file. Hãy mở card mới',
  'att-disk': 'Máy không ghi được file này, có thể đã hết chỗ',
  'att-gone': 'File đính kèm đã hết hạn. Hãy gửi lại',
  'att-full': 'DeskPocket đang giữ quá nhiều file. Hãy đóng bớt card hoặc thử lại sau ít phút',
  'att-offline': 'Trang này chưa nối với DeskPocket. Hãy thử lại',
  'att-tab': 'Tab này không còn',
  'att-many': `Mỗi câu tối đa ${MAX_ATTS} file`,
  'att-sum': 'Mỗi câu tối đa 20 MB ảnh, PDF và file chữ',

  'att-read': 'Không đọc được file này. Thư mục thì chưa đính được',
  'att-image': 'Ảnh này hỏng hoặc không mở được',
  'att-px': 'Claude chỉ nhận ảnh tối đa 8000 px mỗi cạnh',
};
const fail = code => Object.assign(new Error(SAY[code]), { code });

const total = (atts, other) => atts.reduce((n, a) => a.kind && (a.kind === 'other') === other ? n + a.size : n, 0);
/** Why `f` cannot go next to `have`: a code, or null. No `kind` yet (not read): only what holds for every kind. folder: this card has a work folder. */
export function refuse(have, f, folder) {
  if (f.size > MAX_OTHER) return 'att-huge';
  if (have.length >= MAX_ATTS) return 'att-many';
  if (!f.kind) return null;
  if (f.kind === 'other') return !folder ? 'att-folder' : total(have, true) + f.size > MAX_CARD ? 'att-card' : null; // Claude opens it with tools: none without a folder
  return f.size > MAX_FILE ? 'att-too-big' : total(have, false) + f.size > MAX_ATTS_SIZE ? 'att-sum' : null;
}
/** Which of `files` still fit next to `have` → {ok, why: [codes]}. */
export function admit(have, files, folder) {
  const ok = [], why = new Set();
  for (const f of files) { const no = refuse([...have, ...ok], f, folder); if (no) why.add(no); else ok.push(f); }
  return { ok, why: [...why] };
}
/** The files of a paste. Text copied from an office app brings a picture of itself along: then the text is what you meant. */
export function pasted(data) {
  const files = [...data?.files ?? []], lines = files.length ? data.getData('text/plain').split(/\r?\n/).filter(l => l.trim()) : [];
  return lines.every(l => files.some(f => f.name === l.trim())) ? files : []; // a file copied in Finder brings its own name as text
}
export const uploading = atts => !!atts?.some(a => a.up);

const SIDE = 240; // px, the longest side of a thumbnail
/** max: the longest side Claude takes; a picture a tool gave back has none. */
export async function thumbOf(blob, max = 8000) { // a data: URL, so the CSP stays as it is
  const b = await createImageBitmap(blob).catch(() => { throw fail('att-image'); });
  if (Math.max(b.width, b.height) > max) throw fail('att-px');
  const k = Math.min(1, SIDE / Math.max(b.width, b.height)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(b.width * k)); cv.height = Math.max(1, Math.round(b.height * k));
  cv.getContext('2d').drawImage(b, 0, 0, cv.width, cv.height); b.close();
  const s = cv.toDataURL('image/webp', .85); // a browser that writes no WebP gives a PNG, which may be too big to keep
  return s.length <= MAX_THUMB ? s : cv.toDataURL('image/jpeg', .8);
}
/**
 * Attach `files` to `to.atts`: [{name, size, kind, thumb, file, up: still uploading, pct: of a big one, id, on, at: when it was uploaded}].
 * folder: whether that card has a work folder · on: the desk whose daemon side keeps them · upload(file, on, tick) → {id}; tick(0…1) while a
 * big file goes up · draw() after every change · say(text): why something was left out.
 */
// ponytail: the browser keeps every attached file until the page reloads (Thử lại and "xem lớn" need it); drop old turns' files if memory hurts
export async function add(to, files, { folder, on, upload, draw, say }) {
  const { ok, why } = admit(to.atts ??= [], files, folder);
  const bad = new Set(why.map(c => SAY[c])), ups = [], tell = () => { if (bad.size) say([...bad].join(' · ')); bad.clear(); }; // one notice: a second would hide the first
  const mine = ok.map(f => ({ name: f.name || 'file', size: f.size, kind: null, thumb: null, file: f, up: true, pct: null, id: null, on, at: 0 }));
  if (!mine.length) return tell();
  to.atts = [...to.atts, ...mine]; draw();
  const drop = (a, e) => { if (to.atts.includes(a)) { to.atts = to.atts.filter(x => x !== a); bad.add(e.message); } draw(); }; // you may have removed it already
  const tick = a => p => { const n = Math.floor(p * 100); if (n !== a.pct && a.up) { a.pct = n; draw(); } };
  for (const a of mine) try { // one at a time: which file is one too many does not depend on which was read first
    const bytes = new Uint8Array(await a.file.arrayBuffer().catch(() => { throw fail('att-read'); }));
    const k = fileKind(bytes); if (!k) throw fail('att-empty');
    const no = refuse(to.atts.filter(x => x !== a && x.kind), { size: bytes.length, kind: k.kind }, folder); if (no) throw fail(no);
    a.file = new File([bytes], a.name, { type: k.mime }); // what was checked is what is sent, even if the file on disk changes
    if (k.kind === 'image') a.thumb = await thumbOf(a.file);
    a.kind = k.kind; draw();
    ups.push(upload(a.file, on, tick(a)).then(r => { a.id = r.id; a.at = Date.now(); a.up = false; a.pct = null; draw(); }).catch(e => drop(a, e)));
  } catch (e) { drop(a, e); }
  tell(); // before the slow part
  await Promise.all(ups); tell();
}
const FRESH = 9 * 60_000; // the daemon keeps an unused file for 10 minutes
/** Uploads again what the daemon no longer has for the desk `on`; null when there is nothing to wait for. */
export function fresh(atts, on, upload) {
  const old = atts.filter(a => !a.id || a.on !== on || Date.now() - a.at > FRESH);
  if (old.some(a => !a.file)) return Promise.reject(fail('att-gone')); // sent from another page: only that one has the file
  return old.length ? Promise.all(old.map(async a => Object.assign(a, { id: (await upload(a.file, on)).id, on, at: Date.now() }))) : null;
}
export const forget = atts => atts.forEach(a => { a.at = 0; }); // the daemon has used or dropped them: `fresh` uploads them again

/** Files dragged in from the machine. find(element) → {el: what lights up, take(files)} or null: nothing there takes files. */
export function initDrop(find) {
  let lit = null;
  const light = el => { if (el !== lit) { lit?.classList.remove('drop'); el?.classList.add('drop'); lit = el; } };
  const over = on => { document.body.classList.toggle('filedrag', on); if (!on) light(null); };
  const files = e => e.dataTransfer?.types.includes('Files');
  document.addEventListener('dragover', e => {
    if (!files(e)) return;
    e.preventDefault(); over(true); // always: otherwise the browser would open the file in place of the desk
    const t = find(e.target); light(t?.el ?? null); e.dataTransfer.dropEffect = t ? 'copy' : 'none';
  });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) over(false); });
  document.addEventListener('drop', e => {
    if (!files(e)) return;
    e.preventDefault(); over(false); find(e.target)?.take([...e.dataTransfer.files]);
  });
}
