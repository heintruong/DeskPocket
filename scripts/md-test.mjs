#!/usr/bin/env node
// Checks the tiny markdown renderer (src/md.js): node scripts/md-test.mjs
import assert from 'node:assert/strict';
import { md } from '../src/md.js';

assert.equal(md('# A'), '<h4>A</h4>');
assert.equal(md('## A\n### B'), '<h5>A</h5><h6>B</h6>');
assert.equal(md('**b** và *i*'), '<p><b>b</b> và <i>i</i></p>');
assert.equal(md('- x\n- y'), '<ul><li>x</li><li>y</li></ul>');
assert.equal(md('1. x\n2. y'), '<ol><li>x</li><li>y</li></ol>');
assert.equal(md('`a<b>`'), '<p><code>a&lt;b&gt;</code></p>');
assert.equal(md('`**x**`'), '<p><code>**x**</code></p>');
assert.equal(md('```\n<script>x</script>\n```'), '<pre><code>&lt;script&gt;x&lt;/script&gt;</code></pre>');
assert.equal(md('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
assert.equal(md('a\nb\n\nc'), '<p>a<br>b</p><p>c</p>');
assert.equal(md('văn\n- x'), '<p>văn</p><ul><li>x</li></ul>');
assert.equal(md(''), '');
assert.equal(md(null), '');
console.log('md: ok');
