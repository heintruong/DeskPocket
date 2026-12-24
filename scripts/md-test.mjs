#!/usr/bin/env node
// Checks the tiny markdown renderer (src/md.js): node scripts/md-test.mjs
import assert from 'node:assert/strict';
import { md, blocks, reveal, logText } from '../src/md.js';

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
assert.equal(md('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
assert.equal(md('a\nb\n\nc'), '<p>a<br>b</p><p>c</p>');
assert.equal(md('văn\n- x'), '<p>văn</p><ul><li>x</li></ul>');
assert.equal(md(''), '');
assert.equal(md(null), '');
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
  ['⊘ jira-key mcp__t4c-jira__jira_get_issue', '✕ Đã chặn t4c-jira · jira_get_issue: mã task không đúng dạng'], ['⊘ constructor mcp__a__b', '✕ Đã chặn a · b'],
  ['› Bash echo mcp__a__b', '› Bash echo mcp__a__b'], ['✕ ⊘ jira-write mcp__a__b', '✕ ⊘ jira-write mcp__a__b'], ['› mcp__x', '› mcp__x'], ['', '']]) assert.equal(logText(l), t);
assert.equal(reveal(logText('› mcp__a__<b>\u202e')), `› a · &lt;b&gt;${uc('202E')}`);
console.log('md: ok');
