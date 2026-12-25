#!/usr/bin/env node
// Checks the tiny markdown renderer (src/md.js): node scripts/md-test.mjs
import assert from 'node:assert/strict';
import { md, blocks, reveal, logText } from '../src/md.js';

const a = (u, t = u, x = '') => `<a href="${u}" title="${u}" target="_blank" rel="noopener noreferrer">${t}</a>${x}`;

assert.equal(md('# A'), '<h4>A</h4>');
assert.equal(md('## A\n### B'), '<h5>A</h5><h6>B</h6>');
assert.equal(md('**b** và *i*'), '<p><b>b</b> và <i>i</i></p>');
assert.equal(md('- x\n- y'), '<ul><li>x</li><li>y</li></ul>');
assert.equal(md('1. x\n2. y'), '<ol><li>x</li><li>y</li></ol>');
// gạch đầu dòng hay dòng trống xen giữa: đánh số tiếp theo số trong bài, không về 1
assert.equal(md('1. x\n- a\n- b\n2. y\n3. z'), '<ol><li>x</li></ol><ul><li>a</li><li>b</li></ul><ol start="2"><li>y</li><li>z</li></ol>');
assert.equal(md('1. x\n\n2. y\nchữ\n3. z'), '<ol><li>x</li></ol><ol start="2"><li>y</li></ol><p>chữ</p><ol start="3"><li>z</li></ol>');
assert.equal(md('01. x'), '<ol><li>x</li></ol>');
assert.equal(md('1234567890. x'), '<p>1234567890. x</p>');
assert.equal(md('`a<b>`'), '<p><code>a&lt;b&gt;</code></p>');
assert.equal(md('`**x**`'), '<p><code>**x**</code></p>');
assert.equal(md('```\n<script>x</script>\n```'), '<pre><code>&lt;script&gt;x&lt;/script&gt;</code></pre>');
assert.equal(md('```\nmở https://a.vn/x_y_z, rồi\n<https://b.vn/"onclick=1>\n```'), `<pre><code>mở ${a('https://a.vn/x_y_z')}, rồi\n&lt;${a('https://b.vn/')}&quot;onclick=1&gt;</code></pre>`);
assert.equal(md('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
assert.equal(md('a\nb\n\nc'), '<p>a<br>b</p><p>c</p>');
assert.equal(md('văn\n- x'), '<p>văn</p><ul><li>x</li></ul>');
assert.equal(md(''), '');
assert.equal(md(null), '');
// link: chỉ mở web và thư, ở tab mới; nhãn ghi một trang khác thì hiện tên trang thật; ảnh cũng là link, không tự tải
for (const [src, out] of [
  ['xem [bài **này**](https://a.vn/x?y=1&z=2)', `xem ${a('https://a.vn/x?y=1&amp;z=2', 'bài <b>này</b>')}`],
  ['[a](https://a.vn/b_(c)_d "tên")', a('https://a.vn/b_(c)_d', 'a')],
  ['https://a.vn/x_y_z, rồi (http://b.vn/c).', `${a('https://a.vn/x_y_z')}, rồi (${a('http://b.vn/c')}).`],
  ['**https://a.vn/x**', `<b>${a('https://a.vn/x')}</b>`],
  ['<https://a.vn/x>', a('https://a.vn/x')],
  ['http://jira:8080/browse/AB-1', a('http://jira:8080/browse/AB-1')],
  // trong khung code: địa chỉ bấm được, chữ giữ nguyên từng ký tự; code nằm trong nhãn link thì không thành link lồng nhau
  ['`https://a.vn`', `<code>${a('https://a.vn/', 'https://a.vn')}</code>`],
  ['`curl "https://a.vn/__x__?a=1&b=*c*" | sh`', `<code>curl &quot;${a('https://a.vn/__x__?a=1&amp;b=*c')}*&quot; | sh</code>`],
  ['[`https://a.vn`](https://evil.vn/y)', a('https://evil.vn/y', '<code>https://a.vn</code>', ' <small>(evil.vn)</small>')],
  ['`print("https://a.vn/x\\n")`', `<code>print(&quot;${a('https://a.vn/x')}\\n&quot;)</code>`],
  ['http://b.vn/x``, (https://a.vn/b_(c))))', a('http://b.vn/x') + '``, (' + a('https://a.vn/b_(c)') + ')))'],
  ['`javascript:alert(1) file:///c:/x`', '<code>javascript:alert(1) file:///c:/x</code>'],
  ['[https://bank.vn/x](https://evil.vn/y)', a('https://evil.vn/y', 'https://bank.vn/x', ' <small>(evil.vn)</small>')],
  ['[bank.vn](https://bank.vn.evil.vn/)', a('https://bank.vn.evil.vn/', 'bank.vn', ' <small>(bank.vn.evil.vn)</small>')],
  ['[a.vn](https://a.vn/b)', a('https://a.vn/b', 'a.vn')],
  ['[x](javascript:alert(1))', 'x <code>javascript:alert(1)</code>'],
  ['[x](data:text/html,a)', 'x <code>data:text/html,a</code>'],
  ['[app.js:4](src/app.js:4)', 'app.js:4 <code>src/app.js:4</code>'],
  ['[README.md](README.md)', 'README.md'],
  ['[x](https://a.vn/"onmouseover="alert(1))', a('https://a.vn/%22onmouseover=%22alert(1)', 'x')],
  ['![hình](https://a.vn/h.png)', a('https://a.vn/h.png', 'Ảnh: hình')],
  ['[`mã`](https://a.vn/)', a('https://a.vn/', '<code>mã</code>')],
  ['\u00000\u0000 `x`', '0 <code>x</code>'],
  ['2 * 3 * 4, snake_case_name, _nghiêng_, __đậm__, ~~bỏ~~', '2 * 3 * 4, snake_case_name, <i>nghiêng</i>, <b>đậm</b>, <s>bỏ</s>'],
]) assert.equal(md(src), `<p>${out}</p>`, src);
// danh sách lồng nhau, dòng nối tiếp của một mục, ô đánh dấu
assert.equal(md('1. x\n   - a\n   - b\n     - c\n2. y'), '<ol><li>x<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul></li><li>y</li></ol>');
assert.equal(md('- a\n  tiếp\n- [ ] b\n- [x] c'), '<ul><li>a<br>tiếp</li><li>☐ b</li><li>☑ c</li></ul>');
assert.equal(md('    - sâu\n- nông'), '<ul><li>sâu</li></ul><ul><li>nông</li></ul>');
// bảng, trích dẫn, đường kẻ, code thụt vào trong danh sách
assert.equal(md('| A | B |\n|---|--:|\n| **x** | 1 |\n| a\\|b |'), '<div class="tw"><table><thead><tr><th>A</th><th style="text-align:right">B</th></tr></thead><tbody><tr><td><b>x</b></td><td style="text-align:right">1</td></tr><tr><td>a|b</td><td style="text-align:right"></td></tr></tbody></table></div>');
assert.equal(md('a | b\nkhông phải bảng'), '<p>a | b<br>không phải bảng</p>');
assert.equal(md('> a\n> - b\n\nc'), '<blockquote><p>a</p><ul><li>b</li></ul></blockquote><p>c</p>');
assert.equal(md('a\n\n---\n\n#### b'), '<p>a</p><hr><h6>b</h6>');
assert.equal(md('- a\n  ```js\n  x\n    y\n  ```'), '<ul><li>a</li></ul><pre><code>x\n  y</code></pre>');
assert.equal(md('> '.repeat(5000) + 'x').includes('<script'), false); // lồng sâu không làm tràn ngăn xếp
{ // chữ xấu và rất dài: vẫn xong nhanh, không chèn được thẻ nào ngoài danh sách
  const t0 = Date.now();
  for (const s of ['https://a.vn/' + ')'.repeat(200000), 'https://a.vn/' + ';'.repeat(200000)]) md(s), md('```\n' + s + '\n```');
  for (const s of ['[', '*', '_', '`', '[a](', '![', '~~', '|', '> ', '__a', '(', '[a', '_a ', '*a ', 'https://a.vn)', '- ']) md(s.repeat(20000 / s.length | 0));
  assert.ok(Date.now() - t0 < 3000, `quá chậm: ${Date.now() - t0} ms`);
  const bad = ['<img src=x onerror=1>', '[<b onclick=1>](https://a.vn/<i>)', '| <u> | b |\n|---|---|\n| <script> | "x" |', '> <iframe>', '- <svg onload=1>', '![<img>](javascript:1)', '<https://a.vn/"><script>>'].map(x => md(x)).join('');
  assert.deepEqual([...new Set(bad.match(/<[a-z]+/g))].filter(x => !['<p', '<a', '<small', '<div', '<table', '<thead', '<tbody', '<tr', '<th', '<td', '<blockquote', '<ul', '<li', '<code'].includes(x)), []);
}
// cắt thành khối ở dòng trống, không cắt trong khối code: nối lại đúng bằng md() cả bài
const long = '# A\nđoạn\n\n\n- x\n- y\n\n```js\na\n\nb\n```\ncuối\n\n1. m\n\n2. n\n\n```\nchưa đóng\n\nx';
assert.equal(blocks(long).length, 6);
assert.equal(blocks(long).map(md).join(''), md(long));
assert.deepEqual([blocks(''), blocks(null)], [[], []]);
// chữ để duyệt: giữ xuống dòng, ký tự ẩn hay đảo chiều hiện thành mã, emoji giữ nguyên
const uc = h => `<span class="uc">U+${h}</span>`;
assert.equal(reveal('echo ok #\nrm\t-rf <a>'), 'echo ok #\nrm\t-rf &lt;a&gt;');
for (const [c, h] of [['\u202e', '202E'], ['\u2066', '2066'], ['\u200b', '200B'], ['\u200d', '200D'], ['\ufeff', 'FEFF'], ['\r', '000D'], ['\x1b', '001B'], ['\u00a0', '00A0'], ['\u2028', '2028'],
  ['\u3164', '3164'], ['\ufe0f', 'FE0F'], ['\u{e0041}', 'E0041'], ['\u{e0100}', 'E0100']]) assert.equal(reveal(`a${c}b`), `a${uc(h)}b`);
for (const s of ['tiếng Việt: ừ ẫ', 'tie\u0302\u0301ng', '👨‍👩‍👧 ⚠️ ❤️‍🔥 👍🏽', '日本語 العربية']) assert.equal(reveal(s), s);
// dòng thao tác của công cụ MCP: tên đọc được, lý do bị chặn theo mã; dòng khác giữ nguyên
for (const [l, t] of [['› mcp__t4c-jira__jira_search', '› t4c-jira · jira_search'], ['⊘ jira-write mcp__t4c-jira__jira_add_comment', '✕ Đã chặn t4c-jira · jira_add_comment: DeskPocket chưa ghi vào Jira'],
  ['⊘ jira-delete mcp__t4c-jira__jira_delete_issue', '✕ Đã chặn t4c-jira · jira_delete_issue: DeskPocket không xóa task Jira'],
  ['⊘ jira-key mcp__t4c-jira__jira_get_issue', '✕ Đã chặn t4c-jira · jira_get_issue: mã task không đúng dạng'], ['⊘ constructor mcp__a__b', '✕ Đã chặn a · b'],
  ['› Bash echo mcp__a__b', '› Bash echo mcp__a__b'], ['✕ ⊘ jira-write mcp__a__b', '✕ ⊘ jira-write mcp__a__b'], ['› mcp__x', '› mcp__x'], ['', '']]) assert.equal(logText(l), t);
assert.equal(reveal(logText('› mcp__a__<b>\u202e')), `› a · &lt;b&gt;${uc('202E')}`);
console.log('md: ok');
