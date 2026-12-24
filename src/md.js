// Tiny markdown for card text (headings, lists, bold/italic, code). Everything is escaped first,
// so text from a backend can never inject HTML. Checked by scripts/md-test.mjs.
// Text the user is asked to approve, as HTML: characters you cannot see (or that reorder the line) are spelled out, so what
// you read is what runs. Emoji keep their own joiners.
const HIDDEN = /(?<![\p{ExtPict}\p{EMod}\ufe0f])[\u200d\ufe0f]|(?![\u200d\ufe0f])(?:[\p{C}\p{Z}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2800\u3164\ufe00-\ufe0f\uffa0]|[\u{e0100}-\u{e01ef}])/gu;
export const reveal = s => esc(String(s ?? '')).replace(HIDDEN, c => ' \n\t'.includes(c) ? c
  : `<span class="uc">U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}</span>`);
// One line of the log in words; the caller still reveal()s it. `› mcp__server__tool` reads "server · tool". `⊘ <code> <tool>`: the daemon
// blocked that call, and the words for its code are chosen here. The words of a tool always come after ✕, so a tool cannot fake a ⊘.
const BLOCKED = { 'jira-write': 'DeskPocket chưa ghi vào Jira', 'jira-key': 'mã task không đúng dạng' };
export function logText(line) {
  const [, mark, code, server, tool] = /^(›|⊘ (\S+)) mcp__(.+?)__(.+)$/s.exec(line) ?? [];
  return !mark ? line : mark === '›' ? `› ${server} · ${tool}` : `✕ Đã chặn ${server} · ${tool}${Object.hasOwn(BLOCKED, code) ? ': ' + BLOCKED[code] : ''}`;
}
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function inline(s) {
  const code = [];
  s = esc(s).replace(/`([^`]+)`/g, (_, c) => `\u0000${code.push(c) - 1}\u0000`); // code spans keep their stars
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${code[i]}</code>`);
}

// The same text cut at its blank lines (never inside a code block): md(text) is every block's md, joined. A block that is
// finished never changes again while the text after it streams in.
export function blocks(text) {
  const out = []; let cur = [], pre = false;
  for (const line of String(text ?? '').split('\n')) {
    if (/^```/.test(line)) pre = !pre;
    if (pre || line.trim()) cur.push(line);
    else if (cur.length) { out.push(cur.join('\n')); cur = []; }
  }
  if (cur.length) out.push(cur.join('\n'));
  return out;
}

export function md(text) {
  const out = [];
  let list = null, para = [], pre = null;
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`), para = [];
    if (list) out.push(`<${list.tag}${list.start}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`), list = null;
  };
  for (const line of String(text ?? '').split('\n')) {
    if (pre) { if (/^```/.test(line)) { out.push(`<pre><code>${esc(pre.join('\n'))}</code></pre>`); pre = null; } else pre.push(line); continue; }
    if (/^```/.test(line)) { flush(); pre = []; continue; }
    const h = line.match(/^(#{1,3})\s+(.*)/), ul = line.match(/^\s*[-*]\s+(.*)/), ol = line.match(/^\s*(\d{1,9})\.\s+(.*)/);
    if (h) { flush(); out.push(`<h${h[1].length + 3}>${inline(h[2])}</h${h[1].length + 3}>`); }
    else if (ul || ol) {
      const tag = ul ? 'ul' : 'ol';
      if (para.length || list?.tag !== tag) flush();
      (list ??= { tag, start: ol && +ol[1] !== 1 ? ` start="${ol[1]}"` : '', items: [] }).items.push((ul ?? ol).at(-1));
    } else if (!line.trim()) flush();
    else { if (list) flush(); para.push(line); }
  }
  if (pre) out.push(`<pre><code>${esc(pre.join('\n'))}</code></pre>`);
  flush();
  return out.join('');
}
