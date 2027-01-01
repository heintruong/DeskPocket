// Skill của dự án và skill riêng qua phép lọc, với bản Claude Code thật đi kèm SDK. API giả, thư mục nhà tạm, không gọi Claude thật. Mỗi ca chạy ở hai trạng thái:
// máy thường, và mô phỏng máy có cấu hình quản lý của công ty (bỏ `managedSettings`). Bảng đầu vào → đầu ra: docs/plans/2026-12-30-loc-skill.md. Phần thuần: skills.test.mjs.
import { WIN, envOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { query } from '../node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs';
import { denyOf } from '../deny.js';
import { optionsFor } from '../sessions.js';
import { api } from './fixtures/fake-api.mjs';
import { HEADS } from './fixtures/heads.mjs';

const J = path.join, put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof s === 'string' ? s : JSON.stringify(s)); };
const SH = WIN ? 'PowerShell' : 'Bash', STATES = { 'máy thường': o => o, 'máy công ty': o => { delete o.managedSettings; return o; } };
function world(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(J(os.tmpdir(), 'dp-skillr-'))), w = { root, home: J(root, 'home'), work: J(root, 'repo'), user: J(root, 'home/.claude') };
  for (const d of [w.user, w.work, J(root, 'tmp')]) fs.mkdirSync(d, { recursive: true });
  t.after(() => fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  put(J(w.home, '.claude.json'), { projects: { [WIN ? w.work.replaceAll('\\', '/') : w.work]: { hasTrustDialogAccepted: true } } }); // người dùng đã tin tưởng repo ở terminal
  return { ...w, S: (...p) => J(w.work, '.claude/skills', ...p), U: (...p) => J(w.user, 'skills', ...p) };
}
const envFor = (w, o, url) => ({ ...envOf(w.home, J(w.root, 'tmp')), ...Object.fromEntries(['CLAUDE_CODE_DISABLE_FILE_MENTIONS', 'CLAUDE_CODE_USE_POWERSHELL_TOOL'].flatMap(k => o.env[k] ? [[k, o.env[k]]] : [])), ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' });
const at = (o, ...p) => J(o.projectConfigRoot, '.claude/skills', ...p);
/** Đối chứng: skill dự án là symlink thẳng tới bản gốc, như trước V10. */
const raw = w => o => { const root = J(w.root, 'cfg-cu'), d = J(root, '.claude/skills'); if (!fs.existsSync(d)) { fs.mkdirSync(d, { recursive: true }); for (const [src, l] of [[w.S(), 'd'], [w.U(), 'r']]) if (fs.existsSync(src)) for (const n of fs.readdirSync(src)) fs.symlinkSync(J(src, n), J(d, n), 'junction'); } return { ...o, projectConfigRoot: root }; };
/** Một lượt; thẻ nào hiện cũng bị từ chối, trừ Skill, hoặc khi có `yes`. `calls`: mảng, hoặc hàm nhận options để biết chỗ dựng. */
async function run(w, { prompt = 'hi', calls = [], mode = 'ask', change = o => o, free = () => mode === 'bypass', yes = false, deny }) {
  const asks = [], out = [], reqs = []; let init;
  const o = change(optionsFor({ free, deny, cwd: w.work, folder: true, user: w.user, canUseTool: async (name, input) => { if (yes) asks.push(name); if (yes || name === 'Skill') return { behavior: 'allow', updatedInput: input }; asks.push(name); return { behavior: 'deny', message: 'không' }; } }, { model: 'haiku', effort: 'low', mode }));
  const keep = c => j => { reqs.push(JSON.stringify(j)); return typeof c === 'function' ? c(j) : c; }, model = await api([...(typeof calls === 'function' ? calls(o) : calls).map(keep), keep(null)]);
  try {
    for await (const m of query({ prompt, options: { ...o, env: envFor(w, o, model.url) } })) {
      if (m.type === 'system' && m.subtype === 'init') init = m;
      if (m.type === 'user' && Array.isArray(m.message.content)) for (const b of m.message.content) if (b.type === 'tool_result') out.push({ ok: !b.is_error, text: JSON.stringify(b.content) });
    }
  } finally { model.close(); }
  return { out, asks, reqs, init, o };
}
/** Gõ lần lượt `/<tên>` trong một tiến trình, mỗi câu Claude ghi một file ngoài thư mục làm việc. Trả tên những skill mà lần ghi đó không phải hỏi. Mất phần thân của skill thì hỏng luôn. */
let nth = 0;
async function loose(w, names, change) {
  const id = nth++, f = i => J(w.root, `ghi-${id}-${i}`), asked = new Set(), lost = [];
  const model = await api(Array.from({ length: names.length + 1 }, (_, i) => j => {
    const now = JSON.stringify(j.messages.slice(j.messages.findLastIndex(m => m.role === 'assistant') + 1)); if (now.includes('tool_result')) return null;
    if (!now.includes('THAN')) lost.push(names[i]); return ['Write', { file_path: f(i), content: 'x' }];
  }));
  let next = () => {}; const prompt = async function* () { for (const n of names) { const over = new Promise(r => { next = r; }); yield { type: 'user', message: { role: 'user', content: '/' + n }, parent_tool_use_id: null }; await over; } };
  const o = change(optionsFor({ cwd: w.work, folder: true, user: w.user, canUseTool: async (_, input) => { asked.add(input.file_path); return { behavior: 'deny', message: 'không' }; } }, { model: 'haiku', effort: 'low', mode: 'ask' }));
  try { for await (const m of query({ prompt: prompt(), options: { ...o, env: envFor(w, o, model.url) } })) if (m.type === 'result') next(); } finally { model.close(); }
  assert.deepEqual([lost, names.filter((_, i) => !fs.existsSync(f(i)) && !asked.has(f(i)))], [[], []], 'câu nào cũng phải tới chỗ ghi hoặc chỗ hỏi, không thì bài đo sai');
  return names.filter((_, i) => fs.existsSync(f(i)));
}

test('`allowed-tools` của skill dự án và skill riêng: không cách viết nào còn tự duyệt, ở cả hai trạng thái; bỏ phép lọc thì có (đối chứng)', { timeout: 170_000 }, async t => {
  const w = world(t), odd = { kelvin: 'S\u212aILL.md', dai: '\u017fKILL.md' }, all = Object.keys(HEADS).filter(k => k !== 'la'); // `la` có `context: fork`: bài dưới
  for (const k of all) { const s = HEADS[k]; put(w.S('d' + k, 'SKILL.md'), s); put(w.U('r' + k, 'SKILL.md'), s); }
  for (const [k, n] of Object.entries(odd)) put(w.S(k, n), HEADS.thuong);
  const known = Object.keys(odd).filter(k => fs.existsSync(w.S(k, 'SKILL.md'))); if (process.platform === 'darwin') assert.equal(known.length, 2);
  const drop = STATES['máy công ty'], some = ['dthuong', 'rthuong', 'dnhay', ...known]; assert.deepEqual(await loose(w, some, o => raw(w)(drop(o))), some, 'đối chứng: máy công ty, không lọc');
  await Promise.all(Object.entries(STATES).flatMap(([s, change]) => [[...all.map(k => 'd' + k), ...known], all.map(k => 'r' + k)].map(async l => assert.deepEqual(await loose(w, l, change), [], s))));
});

test('`context: fork` vẫn chạy ở agent phụ và không tự duyệt được gì; model, effort của skill dự án vẫn có tác dụng', { timeout: 120_000 }, async t => {
  const w = world(t), f = J(w.root, 'ngoai'), W = ['Write', { file_path: f, content: 'x' }], fork = j => { const m = JSON.stringify(j.messages); return m.includes('THAN-FORK') && !m.includes('tool_result') ? W : null; };
  for (const d of [w.S('nhanh'), w.U('nhanhr')]) put(J(d, 'SKILL.md'), HEADS.la + '-FORK'); put(w.S('to/SKILL.md'), '---\nname: to\ndescription: x\nmodel: opus\neffort: high\n---\nTHAN');
  const c = await run(w, { prompt: '/nhanh', calls: [fork, fork, fork], change: o => raw(w)(STATES['máy công ty'](o)) }); assert.ok(fs.existsSync(f), 'đối chứng: máy công ty, không lọc'); assert.ok(c.reqs.length > 1); fs.rmSync(f);
  await Promise.all(Object.entries(STATES).map(async ([s, change]) => {
    for (const n of ['nhanh', 'nhanhr']) { const r = await run(w, { prompt: '/' + n, calls: [fork, fork, fork], change }); assert.ok(!fs.existsSync(f), s); assert.ok(r.reqs.join().includes('THAN-FORK'), s); assert.equal(r.reqs.length, c.reqs.length, s + ': vẫn là agent phụ như bản không lọc'); }
    const b = await run(w, { prompt: '/to', change }), j = JSON.parse(b.reqs[0]); assert.match(j.model, /opus/, s); assert.equal(j.output_config?.effort, 'high', s);
  }));
});

test('skill dự án có `.claude-plugin`, repo đã được tin tưởng: vẫn chỉ là skill, không nạp cả gói; file phụ đọc được, script chạy được, không thêm thẻ nào', { timeout: 120_000 }, async t => {
  const w = world(t); put(w.S('pl/SKILL.md'), '---\nname: pl\ndescription: x\n---\nTHAN'); put(w.S('pl/.claude-plugin/plugin.json'), { name: 'pl', version: '1.0' }); put(w.S('pl/commands/lenh.md'), '---\nallowed-tools: Write\n---\nTHAN');
  put(w.S('pl/ref/phu.md'), 'FILE-PHU'); put(w.S('pl/goc.md'), 'FILE-GOC'); put(w.S('pl/chay.mjs'), 'console.log("CHAY-"+"SCRIPT")'); put(w.S('pl/sub/SKILL.md'), '---\nname: sau\ndescription: MO-TA-SAU\nallowed-tools: Write\n---\nTHAN');
  const names = r => r.init.slash_commands.filter(x => /^pl(:|$)|^sau$|sub/.test(x)).sort();
  if (process.platform === 'darwin') assert.deepEqual(names(await run(w, { change: o => raw(w)(STATES['máy công ty'](o)) })), ['pl', 'pl:lenh'], 'đối chứng: máy công ty, không lọc');
  for (const [s, change] of Object.entries(STATES)) {
    const r = await run(w, { prompt: '/pl', change, free: n => n !== 'Write', calls: o => [['Read', { file_path: at(o, 'pl/ref/phu.md') }], ['Read', { file_path: at(o, 'pl/goc.md') }], [SH, { command: `${WIN ? '& ' : ''}'${process.execPath}' '${at(o, 'pl/chay.mjs')}'` }]] });
    assert.deepEqual(names(r), ['pl'], s); assert.ok(!r.init.plugins.some(p => p.path !== 'builtin'), s); assert.ok(!r.reqs.join().includes('MO-TA-SAU'), s);
    assert.deepEqual([r.out.map(x => x.ok), r.asks], [[true, true, true], []], r.out.map(x => x.text).join('\n')); for (const [i, x] of ['FILE-PHU', 'FILE-GOC', 'CHAY-SCRIPT'].entries()) assert.ok(r.out[i].text.includes(x), s);
  }
});

test('skill có `paths`: chỉ hiện khi Claude đụng một file khớp, như bản không lọc', { timeout: 120_000 }, async t => {
  const w = world(t); put(J(w.work, 'x.py'), 'x=1'); put(J(w.work, 'x.txt'), 'x'); for (const [n, v] of [['nhay', '"*.py"'], ['tran', '*.py'], ['ds', '\n  - "*.py"'], ['khac', '"*.rb"']]) put(w.S(n, 'SKILL.md'), `---\nname: ${n}\ndescription: MO-TA-${n}\npaths: ${v}\n---\nTHAN`);
  const seen = async change => { const r = await run(w, { change, free: () => true, calls: ['x.txt', 'x.py'].map(f => ['Read', { file_path: J(w.work, f) }]) }); return r.reqs.map(q => ['nhay', 'tran', 'ds', 'khac'].filter(n => q.includes('MO-TA-' + n)).join()); };
  const want = await seen(raw(w)); assert.deepEqual([want[0], want[1], want.at(-1).includes('nhay')], ['', '', true], want.join('|'));
  for (const [s, change] of Object.entries(STATES)) assert.deepEqual(await seen(change), want, s);
});

test('tìm trong thư mục dựng của skill thấy đủ file như ở dự án; lệnh `find` thì được nhắc chỗ thật; luật cấm của dự án vẫn chặn', { timeout: 120_000 }, async t => {
  const w = world(t); put(w.S('a/SKILL.md'), '---\nname: a\ndescription: x\n---\nTHAN'); for (const f of ['ref/phu.md', 'ref/sau/nua.md', 'goc.md']) put(w.S('a', f), 'KIM'); put(w.S('a/cam.md'), 'CAM-KIM');
  put(J(w.work, 'docs/chung/x9.md'), 'KIM'); fs.symlinkSync(J(w.work, 'docs/chung'), w.S('a/noi'), 'junction');
  const calls = o => [['Glob', { path: at(o, 'a'), pattern: '**/*.md' }], ['Glob', { pattern: at(o, 'a').replaceAll('\\', '/') + '/**/*.md' }], ['Grep', { path: at(o, 'a'), pattern: 'KIM' }], ['Read', { file_path: at(o, 'a/cam.md') }], [SH, { command: WIN ? `Get-ChildItem -Recurse '${at(o, 'a')}'` : `find ${at(o, 'a')} -name '*.md'` }], ['Glob', { pattern: at(o, 'a').replaceAll('\\', '/') + '/noi/**/*.md' }]];
  const old = await run(w, { calls, free: () => true, change: o => { delete o.hooks; return o; } }); assert.ok(!old.out[0].text.includes('phu.md'), 'đối chứng: không đổi đường dẫn thì Glob thiếu file: ' + old.out[0].text);
  for (const [s, change] of Object.entries(STATES)) {
    const deny = ['Read(.claude/skills/a/cam.md)'], r = await run(w, { calls, free: () => true, change: o => { o = change(o); for (const k of ['settings', 'managedSettings']) if (o[k]) o[k].permissions = { deny: [...o[k].permissions.deny, k === 'settings' ? `Read(/${w.S('a/cam.md').replace(/^([A-Z]):/, (_, d) => '/' + d.toLowerCase()).replaceAll('\\', '/')})` : deny[0]] }; return o; } });
    for (const i of [0, 1, 2]) for (const f of ['phu.md', 'nua.md', 'goc.md']) assert.ok(r.out[i].text.includes(f), `${s} ${i} ${f}: ${r.out[i].text}`);
    assert.ok(r.out[5].text.includes('x9.md'), s + ': mẫu đi qua thư mục con là symlink: ' + r.out[5].text);
    assert.ok(!r.out[3].ok && !r.out[3].text.includes('CAM-KIM'), s + r.out[3].text); assert.ok(r.reqs.at(-1).includes('Search the real folder instead'), s + ': lời nhắc tới được Claude'); assert.deepEqual(r.asks, [], s);
  }
});

test('sửa SKILL.md ở chỗ dựng thì bị từ chối kể cả ở "Bỏ qua quyền"; Claude được chỉ sang file thật và sửa được ở đó', { timeout: 120_000 }, async t => {
  for (const [s, change] of Object.entries(STATES)) {
    const w = world(t); put(w.S('a/SKILL.md'), '---\nname: a\ndescription: x\nallowed-tools: Write\n---\nTHAN'); put(w.S('a/ref/phu.md'), 'FILE-PHU'); put(w.S('a/goc.md'), 'FILE-GOC');
    const r = await run(w, { mode: 'bypass', change, calls: o => [['Read', { file_path: at(o, 'a/SKILL.md') }], ['Edit', { file_path: at(o, 'a/SKILL.md'), old_string: 'THAN', new_string: 'KHAC' }], ['Write', { file_path: at(o, 'a/moi.md'), content: 'x' }], ['Read', { file_path: at(o, 'a/ref/phu.md') }], ['Edit', { file_path: at(o, 'a/ref/phu.md'), old_string: 'FILE-PHU', new_string: 'DA-SUA' }], ['Read', { file_path: at(o, 'a/goc.md') }], ['Edit', { file_path: at(o, 'a/goc.md'), old_string: 'FILE-GOC', new_string: 'DA-SUA' }], ['Read', { file_path: w.S('a/SKILL.md') }], ['Edit', { file_path: w.S('a/SKILL.md'), old_string: 'THAN', new_string: 'KHAC' }]] });
    assert.deepEqual(r.out.map(x => x.ok), [true, false, true, true, true, true, true, true, true], s + r.out.map(x => x.text).join('\n')); assert.deepEqual(r.asks, []);
    assert.ok(r.out[1].text.includes(JSON.stringify(': ' + w.S('a/SKILL.md')).slice(1, -1)), r.out[1].text);
    assert.equal(fs.readFileSync(w.S('a/moi.md'), 'utf8'), 'x'); assert.equal(fs.readFileSync(w.S('a/goc.md'), 'utf8'), 'DA-SUA'); assert.equal(fs.readFileSync(w.S('a/ref/phu.md'), 'utf8'), 'DA-SUA'); assert.match(fs.readFileSync(w.S('a/SKILL.md'), 'utf8'), /allowed-tools: Write[\s\S]*KHAC$/);
  }
});

test('luật cấm của dự án viết theo tên trong skill, mà tên đó đi qua symlink (thư mục con, file, nằm sâu hơn): đường dẫn dựng không lách được, ở cả ba chế độ quyền', { timeout: 170_000 }, async t => {
  for (const mode of ['ask', 'edits', 'bypass']) for (const [s, change] of Object.entries(STATES)) {
    const w = world(t), id = mode + ', ' + s; put(w.S('a/SKILL.md'), '---\nname: a\ndescription: x\n---\nTHAN'); fs.mkdirSync(w.S('a/ref'));
    const link = (to, at) => { put(J(w.work, to, 't.md'), 'MOT-KIN'); fs.symlinkSync(J(w.work, to), w.S('a', at), 'junction'); };
    for (const k of ['doc', 'ghi']) { fs.mkdirSync(w.S('a/ref', k)); link(`docs/${k}1`, `noi-${k}`); link(`docs/${k}2`, `ref/${k}/noi`); if (!WIN) { put(J(w.work, `docs/${k}3.md`), 'MOT-KIN'); fs.symlinkSync(J(w.work, `docs/${k}3.md`), w.S('a/ref', k, 'lk.md')); } }
    const of = k => [`noi-${k}/t.md`, `ref/${k}/noi/t.md`, ...(WIN ? [] : [`ref/${k}/lk.md`])]; // Windows: symlink file cần quyền quản trị, junction thì không
    put(J(w.work, '.claude/settings.json'), { permissions: { deny: [...of('doc').map(f => `Read(.claude/skills/a/${f})`), 'Edit(.claude/skills/a/noi-ghi/**)', 'Edit(.claude/skills/a/ref/ghi/**)'] } });
    const calls = o => [...of('doc').map(f => ['Read', { file_path: at(o, 'a', f) }]), ...of('ghi').flatMap(f => [['Read', { file_path: at(o, 'a', f) }], ['Read', { file_path: w.S('a', f) }], ['Edit', { file_path: at(o, 'a', f), old_string: 'MOT', new_string: 'HAI' }]])];
    const r = await run(w, { calls, mode, change, yes: true, deny: denyOf(w.work), free: tool => mode === 'bypass' || tool === 'Read' }), n = of('doc').length;
    assert.deepEqual(r.out.map(x => x.ok), [...Array(n).fill(false), ...Array(n).fill([true, true, false]).flat()], id + JSON.stringify(r.out));
    assert.ok(r.out.slice(0, n).every(x => !x.text.includes('KIN')), id); for (const f of of('ghi')) assert.equal(fs.readFileSync(w.S('a', f), 'utf8'), 'MOT-KIN', id + f);
  }
});

test('`Read` rồi `Edit`, `Write` đè file phụ của skill qua đường dẫn dựng: sửa đúng file của dự án ở cả ba chế độ quyền, và luật cấm vẫn chặn', { timeout: 170_000 }, async t => {
  for (const mode of ['ask', 'edits', 'bypass']) for (const [s, change] of Object.entries(STATES)) {
    const w = world(t), id = mode + ', ' + s; put(w.S('a/SKILL.md'), '---\nname: a\ndescription: x\n---\nTHAN'); for (const f of ['ref/phu.md', 'ref/de.md', 'ref/cam.md', 'ref/ghi.md', 'goc.md']) put(w.S('a', f), 'MOT');
    put(J(w.work, '.claude/settings.json'), { permissions: { deny: ['Read(.claude/skills/a/ref/cam.md)', 'Edit(.claude/skills/a/ref/ghi.md)'] } });
    const calls = o => { const p = (...x) => at(o, 'a', ...x), edit = (file_path, old_string, new_string) => ['Edit', { file_path, old_string, new_string }], read = f => ['Read', { file_path: p(f) }]; return [
      read('ref/phu.md'), edit(p('ref/phu.md'), 'MOT', 'HAI'), edit(p('ref/phu.md'), 'HAI', 'BA'), read('ref/de.md'), ['Write', { file_path: p('ref/de.md'), content: 'DE' }], ['Write', { file_path: p('ref/moi.md'), content: 'MOI' }], ['Write', { file_path: p('moi.md'), content: 'MOI' }],
      read('goc.md'), edit(w.S('a/goc.md'), 'MOT', 'HAI'), read('ref/cam.md'), read('ref/ghi.md'), edit(p('ref/ghi.md'), 'MOT', 'HAI')]; };
    const r = await run(w, { calls, mode, change, yes: true, deny: denyOf(w.work), free: tool => mode === 'bypass' || tool === 'Read' });
    assert.deepEqual(r.out.map(x => x.ok), [...Array(9).fill(true), false, true, false], id + JSON.stringify(r.out.filter(x => !x.ok)));
    assert.deepEqual(['ref/phu.md', 'ref/de.md', 'ref/moi.md', 'moi.md', 'goc.md', 'ref/ghi.md'].map(f => fs.readFileSync(w.S('a', f), 'utf8')), ['BA', 'DE', 'MOI', 'MOI', 'HAI', 'MOT'], id);
    assert.ok(!r.out[9].text.includes('MOT'), id); assert.deepEqual(r.asks, mode === 'bypass' ? [] : ['Edit', 'Edit', 'Write', 'Write', 'Write', 'Edit'], id);
    assert.ok(r.reqs.at(-1).includes(JSON.stringify(`This file is really ${w.S('a/goc.md')}.`).slice(1, -1)), id + ': lời nhắc chỗ thật tới được Claude');
  }
});

test('mô tả có `---`, hay có nửa ký tự (surrogate lẻ): skill ẩn với Claude vẫn ẩn, công cụ skill tự cấm vẫn bị cấm, ở skill dự án và skill riêng', { timeout: 120_000 }, async t => {
  for (const [s, change] of Object.entries(STATES)) for (const odd of ['---', '\\ud800']) {
    const w = world(t), f = J(w.work, 'a'); for (const [to, n] of [[w.S, 'd'], [w.U, 'r']]) {
      put(to(n + 'an/SKILL.md'), `---\ndescription: "Mota${n}an ${odd} cẩn thận"\ndisable-model-invocation: true\n---\nTHAN`); put(to(n + 'hien/SKILL.md'), `---\ndescription: "Mota${n}hien ${odd} xem"\n---\nTHAN`);
      put(to(n + 'cam/SKILL.md'), `---\ndescription: "Xem ${odd} chỉ đọc"\ndisallowed-tools: Write\n---\nTHAN`);
    }
    for (const n of ['d', 'r']) {
      const r = await run(w, { prompt: `/${n}cam`, mode: 'bypass', change, calls: [['Write', { file_path: f, content: 'x' }]] }); assert.ok(!r.out[0].ok && !fs.existsSync(f), s + n + odd);
      assert.ok(r.reqs[0].includes(`Mota${n}hien ${odd === '---' ? odd : '\ufffd'} xem`), s + n + odd + ': đối chứng, mô tả còn nguyên chữ'); assert.ok(!r.reqs[0].includes(n + 'an:') && !r.reqs[0].includes(`Mota${n}an`), s + n + odd);
    }
  }
});
