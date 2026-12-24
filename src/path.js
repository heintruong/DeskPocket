// Folder paths as the daemon sends them, from a Mac or a Windows machine. Pure text, no page.
// A path of a Windows machine is told by its shape: `C:\…` or `\\server\share\…`. There '/' stands for "above every drive" (its list: C:, D:…).
export const WIN = /^([a-z]:([\\/]|$)|\\\\)/i;
export const sep = p => WIN.test(p) ? '\\' : '/';
/** The part nothing can be cut from: `C:\`, `\\server\share`; empty elsewhere. */
export const topOf = p => /^([a-z]:\\|\\\\[^\\]+\\[^\\]+)/i.exec(p)?.[0] ?? '';
export const join = (dir, name) => dir === '/' ? (/^[a-z]:$/i.test(name) ? name + '\\' : '/' + name) : dir.endsWith(sep(dir)) ? dir + name : dir + sep(dir) + name;
/** One level up; from a drive to the list of drives. */
export const parent = p => { const s = sep(p), q = p.endsWith(s) ? p.slice(0, -1) : p, top = topOf(p); return q.length <= top.length ? '/' : top && q.lastIndexOf(s) < top.length ? top : q.slice(0, q.lastIndexOf(s)) || '/'; };
export const baseName = p => p.split(WIN.test(p) ? /[\\/]/ : '/').filter(Boolean).at(-1) ?? p;
