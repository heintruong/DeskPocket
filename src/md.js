// Tiny markdown for card text (headings, lists, bold/italic, code). Everything is escaped first,
// so text from a backend can never inject HTML. Checked by scripts/md-test.mjs.
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function inline(s) {
  const code = [];
  s = esc(s).replace(/`([^`]+)`/g, (_, c) => `\u0000${code.push(c) - 1}\u0000`); // code spans keep their stars
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${code[i]}</code>`);
}

export function md(text) {
  const out = [];
  let list = null, para = [], pre = null;
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`), para = [];
    if (list) out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`), list = null;
  };
  for (const line of String(text ?? '').split('\n')) {
    if (pre) { if (/^```/.test(line)) { out.push(`<pre><code>${esc(pre.join('\n'))}</code></pre>`); pre = null; } else pre.push(line); continue; }
    if (/^```/.test(line)) { flush(); pre = []; continue; }
    const h = line.match(/^(#{1,3})\s+(.*)/), ul = line.match(/^\s*[-*]\s+(.*)/), ol = line.match(/^\s*\d+\.\s+(.*)/);
    if (h) { flush(); out.push(`<h${h[1].length + 3}>${inline(h[2])}</h${h[1].length + 3}>`); }
    else if (ul || ol) {
      const tag = ul ? 'ul' : 'ol';
      if (para.length || list?.tag !== tag) flush();
      (list ??= { tag, items: [] }).items.push((ul || ol)[1]);
    } else if (!line.trim()) flush();
    else { if (list) flush(); para.push(line); }
  }
  if (pre) out.push(`<pre><code>${esc(pre.join('\n'))}</code></pre>`);
  flush();
  return out.join('');
}
