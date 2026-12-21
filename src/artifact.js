// Pure helpers for what an agent makes (docs/UI-SPEC.md §5 `desk.attach`). Checked by scripts/artifact-test.mjs.

export const KINDS = ['md', 'html'];

// Line diff between two texts (LCS): [{k:' '|'+'|'-', t}], old lines before new ones where they differ.
// ponytail: O(n·m) table, fine for documents of a few hundred lines; Myers diff if they get long.
export function lineDiff(a, b) {
  a = String(a ?? '').split('\n'); b = String(b ?? '').split('\n');
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ k: ' ', t: a[i] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ k: '-', t: a[i++] });
    else out.push({ k: '+', t: b[j++] });
  }
  while (i < n) out.push({ k: '-', t: a[i++] });
  while (j < m) out.push({ k: '+', t: b[j++] });
  return out;
}

// An agent's HTML for an <iframe sandbox="allow-scripts" srcdoc>: no network at all (CSP), and the browser's
// own light page defaults underneath, so unstyled HTML stays readable on a dark desk. Goes after the doctype,
// so the page keeps standards mode; the agent's own styles still win over the defaults.
const HEAD = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:"><style>html{color-scheme:light;background:Canvas;color:CanvasText}</style>`;
export const frameDoc = html => String(html ?? '').replace(/^(\s*<!doctype[^>]*>)?/i, m => m + HEAD);
