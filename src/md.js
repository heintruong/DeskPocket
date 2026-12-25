// Tiny markdown for card text (headings, nested lists, tables, quotes, links, bold/italic, code). Everything is escaped first,
// so text from a backend can never inject HTML. Checked by scripts/md-test.mjs.
// Text the user is asked to approve, as HTML: characters you cannot see (or that reorder the line) are spelled out, so what
// you read is what runs. Emoji keep their own joiners.
const HIDDEN = /(?<![\p{ExtPict}\p{EMod}\ufe0f])[\u200d\ufe0f]|(?![\u200d\ufe0f])(?:[\p{C}\p{Z}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2800\u3164\ufe00-\ufe0f\uffa0]|[\u{e0100}-\u{e01ef}])/gu;
export const reveal = s => esc(String(s ?? '')).replace(HIDDEN, c => ' \n\t'.includes(c) ? c
  : `<span class="uc">U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}</span>`);
// One line of the log in words; the caller still reveal()s it. `› mcp__server__tool` reads "server · tool". `⊘ <code> <tool>`: the daemon
// blocked that call, and the words for its code are chosen here. The words of a tool always come after ✕, so a tool cannot fake a ⊘.
const BLOCKED = { 'jira-write': 'DeskPocket chưa ghi vào Jira', 'jira-delete': 'DeskPocket không xóa task Jira', 'jira-long': 'nội dung quá dài để hiện hết trên thẻ', 'jira-key': 'mã task không đúng dạng' };
export function logText(line) {
  const [, mark, code, server, tool] = /^(›|⊘ (\S+)) mcp__(.+?)__(.+)$/s.exec(line) ?? [];
  return !mark ? line : mark === '›' ? `› ${server} · ${tool}` : `✕ Đã chặn ${server} · ${tool}${Object.hasOwn(BLOCKED, code) ? ': ' + BLOCKED[code] : ''}`;
}
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Links open in a new tab and only to the web or a mail program. Pictures are links too: loading one by itself would tell its server what
// you read, and a page could smuggle text out in the address. A label that names another site gets the real one next to it.
const UNESC = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const plain = h => h.replace(/&(?:amp|lt|gt|quot|#39);/g, m => UNESC[m]);
const web = u => { try { const x = new URL(plain(u)); return /^(https?|mailto):$/.test(x.protocol) ? x : null; } catch { return null; } };
const anchor = (x, label) => `<a href="${esc(x.href)}" title="${esc(x.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
// Bare addresses in escaped text; `link(address)` makes the HTML
const bare = (s, link) => s.replace(/https?:\/\/(?:(?!&(?:quot|#39|lt|gt);)[^\s\u0000|`\\])+/g, u => {
  let end = u.length, extra = u.split(')').length - u.split('(').length; // punctuation after the address is the sentence's; a ")" is the address's only when it opened there
  for (;;) {
    const c = u[end - 1];
    if (/[.,:!?*~'\]}]/.test(c) || c === ';' && !u.endsWith('&amp;', end)) end--; else if (c === ')' && extra > 0) end--, extra--; else break;
  }
  const a = u.slice(0, end); return web(a) ? link(a) + u.slice(end) : u;
});
const inCode = h => bare(h, a => anchor(web(a), a)); // the address as written: no bold or italics in code
function inline(s) {
  const held = [], hold = h => `\u0000${held.push(h) - 1}\u0000`;
  const back = h => h.replace(/\u0000(\d+)\u0000/g, (_, i) => back(held[i])); // what is held only holds what came before it
  const style = t => t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(?<![\p{L}\p{N}_])__(.+?)__(?![\p{L}\p{N}_])/gu, '<b>$1</b>')
    .replace(/\*([^\s*](?:.*?[^\s*])?)\*/g, '<i>$1</i>').replace(/(?<![\p{L}\p{N}_])_([^\s_](?:.*?[^\s_])?)_(?![\p{L}\p{N}_])/gu, '<i>$1</i>').replace(/~~(.+?)~~/g, '<s>$1</s>');
  const link = (label, u, icon = '') => {
    const x = web(u), says = plain(back(label).replace(/<[^>]*>/g, '')), host = x?.host ?? '';
    if (!x) return `${hold(style(label))}${says === plain(u) ? '' : ' ' + hold(`<code>${u}</code>`)}`; // a path in the folder, or a scheme that is not opened from here
    const other = /[^\s.]\.[^\s.]/.test(says) && host && !says.toLowerCase().includes(host);
    return hold(anchor(x, icon + style(label))) + (other ? hold(` <small>(${esc(host)})</small>`) : '');
  };
  s = esc(s.replace(/\u0000/g, '')).replace(/(`+)(.+?)\1(?!`)/g, (_, _t, c) => hold(`<code>${c}</code>`)); // code spans keep their stars
  const URL_ = '((?:[^\\s()\\u0000]|\\([^\\s()\\u0000]*\\))+)(?:\\s+&(?:quot|#39);[^\\u0000]*?&(?:quot|#39);)?\\)';
  s = s.replace(new RegExp(`!\\[([^\\[\\]]*)\\]\\(${URL_}`, 'g'), (_, alt, u) => link(alt || 'Mở ảnh', u, 'Ảnh: '))
    .replace(new RegExp(`\\[((?:[^\\[\\]]|\\[[^\\[\\]]*\\])+)\\]\\(${URL_}`, 'g'), (_, t, u) => link(t, u))
    .replace(/&lt;((?:https?:\/\/|mailto:)(?:(?!&gt;)[^\s\u0000])+)&gt;/g, (_, u) => link(u, u))
    .replace(/\u0000(\d+)\u0000/g, (t, i) => held[i].startsWith('<code>') ? hold(`<code>${inCode(held[i].slice(6, -7))}</code>`) : t); // only code outside a link is still here: a link never holds another
  return back(style(bare(s, a => link(a, a))));
}

// The same text cut at its blank lines (never inside a code block): md(text) is every block's md, joined. A block that is
// finished never changes again while the text after it streams in.
const FENCE = /^\s*```/;
export function blocks(text) {
  const out = []; let cur = [], pre = false;
  for (const line of String(text ?? '').split('\n')) {
    if (FENCE.test(line)) pre = !pre;
    if (pre || line.trim()) cur.push(line);
    else if (cur.length) { out.push(cur.join('\n')); cur = []; }
  }
  if (cur.length) out.push(cur.join('\n'));
  return out;
}

// items [{ind, tag, start, h}] → nested lists by indent; a list of the other kind at the same level closes this one
function lists(items) {
  let k = 0;
  const level = ind => {
    let h = '', tag = '';
    while (k < items.length && items[k].ind >= ind) {
      const it = items[k++];
      if (it.tag !== tag) h += (tag && `</li></${tag}>`) + `<${it.tag}${it.start}><li>`, tag = it.tag; else h += '</li><li>';
      h += it.h.join('<br>');
      if (items[k]?.ind > it.ind + 1) h += level(items[k].ind);
    }
    return h + `</li></${tag}>`;
  };
  let out = ''; while (k < items.length) out += level(Math.min(items[k].ind, items[0].ind));
  return out;
}
const RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const cells = l => l.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
function table(rows) {
  const al = cells(rows[1]).map(c => c.endsWith(':') ? c.startsWith(':') ? 'center' : 'right' : '');
  const row = (l, t) => { const c = cells(l); return `<tr>${al.map((a, i) => `<${t}${a ? ` style="text-align:${a}"` : ''}>${inline(c[i] ?? '')}</${t}>`).join('')}</tr>`; };
  return `<div class="tw"><table><thead>${row(rows[0], 'th')}</thead><tbody>${rows.slice(2).map(l => row(l, 'td')).join('')}</tbody></table></div>`;
}

export function md(text, deep = 0) {
  const out = [], lines = String(text ?? '').split('\n');
  let list = null, para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`), para = [];
    if (list) out.push(lists(list)), list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FENCE.test(line)) {
      flush(); const pad = line.search(/\S/), pre = [];
      while (++i < lines.length && !FENCE.test(lines[i])) pre.push(lines[i].slice(Math.min(pad, Math.max(0, lines[i].search(/\S|$/)))));
      out.push(`<pre><code>${inCode(esc(pre.join('\n')))}</code></pre>`); continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)/), li = line.match(/^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)/);
    if (!line.trim()) flush();
    else if (h) { flush(); const n = Math.min(6, h[1].length + 3); out.push(`<h${n}>${inline(h[2])}</h${n}>`); }
    else if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) { flush(); out.push('<hr>'); }
    else if (line.includes('|') && lines[i + 1]?.includes('|') && RULE.test(lines[i + 1]) && cells(line).length === cells(lines[i + 1]).length) {
      flush(); const rows = [line, lines[++i]];
      while (lines[i + 1]?.includes('|') && !FENCE.test(lines[i + 1])) rows.push(lines[++i]);
      out.push(table(rows));
    } else if (/^\s*>/.test(line) && deep < 3) {
      flush(); const q = [line]; while (/^\s*>/.test(lines[i + 1] ?? '')) q.push(lines[++i]);
      out.push(`<blockquote>${md(q.map(l => l.replace(/^\s*> ?/, '')).join('\n'), deep + 1)}</blockquote>`);
    } else if (li) {
      if (para.length) flush();
      const box = li[3].match(/^\[([ xX])\]\s+(.*)/);
      (list ??= []).push({ ind: li[1].replace(/\t/g, '    ').length, tag: li[2] ? 'ol' : 'ul', start: li[2] && +li[2] !== 1 ? ` start="${li[2]}"` : '', h: [box ? (box[1] === ' ' ? '☐ ' : '☑ ') + inline(box[2]) : inline(li[3])] });
    } else if (list && /^\s/.test(line)) list.at(-1).h.push(inline(line.trim())); // the item goes on
    else { if (list) flush(); para.push(line); }
  }
  flush();
  return out.join('');
}
