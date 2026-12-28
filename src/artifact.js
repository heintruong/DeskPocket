// Pure helpers for what an agent makes (docs/UI-SPEC.md §5 `desk.attach`). Checked by scripts/artifact-test.mjs.

// `FILES` are shown from the file on the disk: the desk has no content of theirs, only kind, path, size and the time of the last change
export const FILES = ['image', 'pdf', 'video', 'audio'], KINDS = ['md', 'html', ...FILES];

// Line diff between two lists of lines (LCS): [{k:' '|'+'|'-', t}], old lines before new ones where they differ. The shared start and
// end are cut off first; null when what is left is too much to compare (`max` table cells: memory grows with n·m).
export function diffLines(a, b, max = 4e6) {
  let s = 0, e = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const same = t => ({ k: ' ', t }), n = a.length - s - e, m = b.length - s - e, w = m + 1;
  if ((n + 1) * w > max && n && m) return null;
  const x = a.slice(s, s + n), y = b.slice(s, s + m), out = a.slice(0, s).map(same), L = n && m ? new Uint32Array((n + 1) * w) : null;
  if (L) for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * w + j] = x[i] === y[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { out.push(same(x[i])); i++; j++; }
    else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) out.push({ k: '-', t: x[i++] });
    else out.push({ k: '+', t: y[j++] });
  }
  while (i < n) out.push({ k: '-', t: x[i++] });
  while (j < m) out.push({ k: '+', t: y[j++] });
  for (const t of a.slice(a.length - e)) out.push(same(t));
  return out;
}
export const lineDiff = (a, b) => diffLines(String(a ?? '').split('\n'), String(b ?? '').split('\n'));

// An agent's HTML for an <iframe sandbox="allow-scripts" srcdoc>: no network at all (CSP), and the browser's
// own light page defaults underneath, so unstyled HTML stays readable on a dark desk. Goes after the doctype,
// so the page keeps standards mode; the agent's own styles still win over the defaults.
const HEAD = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:"><style>html{color-scheme:light;background:Canvas;color:CanvasText}</style>`;
export const frameDoc = html => String(html ?? '').replace(/^(\s*<!doctype[^>]*>)?/i, m => m + HEAD);
