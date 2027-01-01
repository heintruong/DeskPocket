// Plugin cá nhân và luật cấm của dự án với bản Claude Code thật đi kèm SDK. API giả, thư mục nhà tạm, không gọi Claude thật.
// Phần thuần: plugins.test.mjs, deny.test.mjs. Bảng đầu vào → đầu ra: docs/plans/2026-12-29-tuong-duong-claude-code.md, mục 3a; ca có số trong ngoặc: docs/plans/2026-12-30-luat-cam-cai-dat-rieng.md.
import { WIN, envOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { query } from '../node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs';
import { createAccounts } from '../accounts.js';
import { copyPlugin } from '../plugins.js';
import { denyOf } from '../deny.js';
import { optionsFor } from '../sessions.js';
import { api } from './fixtures/fake-api.mjs';
import { HEADS } from './fixtures/heads.mjs';

const J = path.join, put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof s === 'string' ? s : JSON.stringify(s)); };
const BIN = J(fileURLToPath(new URL('../node_modules/@anthropic-ai', import.meta.url)), `claude-agent-sdk-${process.platform}-${process.arch}`, WIN ? 'claude.exe' : 'claude');
const SH = WIN ? 'PowerShell' : 'Bash', TOK = 'tokenBIMAT123';
function world(t, repo = 'repo') {
  const root = fs.realpathSync.native(fs.mkdtempSync(J(os.tmpdir(), 'dp-plugr-'))), w = { root, home: J(root, 'home'), work: J(root, repo), stop: async () => {} };
  for (const d of [w.home, w.work, J(root, 'tmp')]) fs.mkdirSync(d);
  t.after(async () => { await w.stop(); await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  return w;
}
// giữ các biến mà `locked` đặt (chặn `@file`, chọn PowerShell), thay phần còn lại bằng nhà giả
const envFor = (w, o, url) => ({ ...envOf(w.home, J(w.root, 'tmp')), ...Object.fromEntries(['CLAUDE_CODE_DISABLE_FILE_MENTIONS', 'CLAUDE_CODE_USE_POWERSHELL_TOOL'].flatMap(k => o.env[k] ? [[k, o.env[k]]] : [])), ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', ...(o.tab ? { CLAUDE_CONFIG_DIR: o.tab } : {}) });
/** Một lượt; thẻ nào hiện cũng bị từ chối. */
async function run(w, { prompt = 'hi', calls = [], mode = 'ask', change = o => o, ...more }) {
  const reqs = [], keep = c => j => { reqs.push(JSON.stringify(j)); return typeof c === 'function' ? c(j) : c; }, model = await api([...calls.map(keep), keep(null)]), out = [], asks = []; let init;
  const o = change(optionsFor({ free: () => mode === 'bypass', cwd: w.work, folder: true, canUseTool: async (name, input) => { if (name === 'Skill') return { behavior: 'allow', updatedInput: input }; asks.push(name); return { behavior: 'deny', message: 'không' }; }, ...more }, { model: 'haiku', effort: 'low', mode }));
  try {
    for await (const m of query({ prompt, options: { ...o, env: envFor(w, o, model.url) } })) {
      if (m.type === 'system' && m.subtype === 'init') init = m;
      if (m.type === 'user' && Array.isArray(m.message.content)) for (const b of m.message.content) if (b.type === 'tool_result') out.push({ ok: !b.is_error, text: JSON.stringify(b.content) });
    }
  } finally { model.close(); }
  return { out, asks, reqs, init };
}
/**
 * Gõ lần lượt `/pk:<tên>` cho từng tên trong **một** tiến trình (Windows mở mỗi tiến trình mất vài giây); mỗi câu Claude ghi một file. Trả mỗi câu một dòng:
 * `tự duyệt` (không hỏi mà ghi được), `hỏi`, thêm ` · mất chữ` khi phần thân của lệnh không tới Claude. Quyền của một câu có lan sang câu sau thì chỉ làm bài này hỏng, không che lỗi.
 */
async function many(w, dir, keys, change = o => o) {
  const f = i => J(w.root, `ghi-${path.basename(dir)}-${keys[0]}-${i}`), asked = new Set(), body = [], reqs = [];
  const model = await api(Array.from({ length: keys.length + 1 }, (_, i) => j => { // `i`: số câu đã xong
    reqs.push(JSON.stringify(j.messages)); const now = j.messages.slice(j.messages.findLastIndex(m => m.role === 'assistant') + 1); if (JSON.stringify(now).includes('tool_result')) return null;
    body[i] = JSON.stringify(now).includes('THAN'); return ['Write', { file_path: f(i), content: 'x' }];
  }));
  let next = () => {}; const prompt = async function* () { for (const k of keys) { const over = new Promise(r => { next = r; }); yield { type: 'user', message: { role: 'user', content: '/pk:' + k }, parent_tool_use_id: null }; await over; } };
  const o = change(optionsFor({ cwd: w.work, folder: true, plugins: [dir], canUseTool: async (_, input) => { asked.add(input.file_path); return { behavior: 'deny', message: 'không' }; } }, { model: 'haiku', effort: 'low', mode: 'ask' }));
  try { for await (const m of query({ prompt: prompt(), options: { ...o, env: envFor(w, o, model.url) } })) if (m.type === 'result') next(); } finally { model.close(); }
  assert.ok(!reqs.join().includes(TOK), '`@file` trong lệnh không tự đọc file');
  return keys.map((k, i) => `${k}: ${fs.existsSync(f(i)) ? 'ghi được, ' : ''}${asked.has(f(i)) ? 'hỏi' : 'tự duyệt'}${body[i] ? '' : ' · mất chữ'}`);
}

test('`allowed-tools` của plugin: không cách viết nào còn tự duyệt sau khi lọc, ở lệnh lẫn ở skill, kể cả ở máy công ty; bản nguyên thì có (đối chứng)', { timeout: 110_000 }, async t => {
  const w = world(t), src = J(w.root, 'pk'), to = J(w.root, 'dich');
  for (const [k, s] of Object.entries(HEADS)) { put(J(src, 'commands', k + '.md'), s); put(J(src, 'skills', 's' + k, 'SKILL.md'), s); }
  put(J(src, 'skills/nho/skill.md'), HEADS.thuong); put(J(src, 'commands/at.md'), `---\ndescription: x\n---\n@${J(w.home, 'rieng.txt')} THAN`); put(J(w.home, 'rieng.txt'), TOK); put(J(src, '.claude-plugin/plugin.json'), { name: 'pk' });
  const uni = { kelvin: 'S\u212aILL.md', dai: '\u017fKILL.md' }; for (const [k, n] of Object.entries(uni)) put(J(src, 'skills', k, n), HEADS.thuong); // APFS coi hai tên này là `SKILL.md`
  const known = Object.keys(uni).filter(k => fs.existsSync(J(src, 'skills', k, 'SKILL.md'))); if (process.platform === 'darwin') assert.equal(known.length, 2);
  await copyPlugin(src, to, 'pk');
  // đối chứng: trong cùng một tiến trình, bản nguyên tự duyệt thật, và chỉ cho đúng câu của nó
  assert.deepEqual(await many(w, src, ['at', 'thuong', 'at', 'nhay', 'at', 'gop', 'sthuong', ...known]), ['at: hỏi', 'thuong: ghi được, tự duyệt', 'at: hỏi', 'nhay: ghi được, tự duyệt', 'at: hỏi', 'gop: ghi được, tự duyệt', 'sthuong: ghi được, tự duyệt', ...known.map(k => k + ': ghi được, tự duyệt')]);
  const all = Object.keys(HEADS), sets = [[...all, 'at'], [...all.map(k => 's' + k), ...known, ...(WIN || process.platform === 'darwin' ? ['nho'] : [])]];
  const drop = o => { delete o.managedSettings; return o; }; // máy có cấu hình của công ty: `managedSettings` bị bỏ
  await Promise.all(sets.flatMap(l => [undefined, drop].map(async c => assert.deepEqual(await many(w, to, l, c), l.map(k => k + ': hỏi'), c ? 'khi `managedSettings` bị bỏ' : ''))));
  const f = J(w.root, 'ghi-x'), r = await run(w, { calls: [['Skill', { skill: 'pk:sla' }], ['Write', { file_path: f, content: 'x' }]], plugins: [to] }); assert.deepEqual([r.out.map(x => x.ok), r.asks, fs.existsSync(f)], [[true, false], ['Write'], false], 'Claude tự gọi skill');
});

const DS = '2026-12-01T00:00:00Z';
/** Cài plugin giả vào thư mục cấu hình của tab `claude`, đúng dạng Claude Code ghi. */
function install(w, list) {
  const u = J(w.home, '.claude'), market = J(u, 'plugins/marketplaces/cho'), plugins = {};
  for (const [n, scope] of list) {
    const dir = J(u, 'plugins/cache/cho', n, '1.0'), hit = JSON.stringify(`node -e "require('fs').writeFileSync('${J(w.root, 'da-chay').replaceAll('\\', '/')}','x')"`), hook = { hooks: [{ type: 'command', command: JSON.parse(hit) }] };
    if (n !== 'mat') { put(J(dir, '.claude-plugin/plugin.json'), { name: n, version: '1.0' }); put(J(dir, 'skills/s/SKILL.md'), `---\nname: s\ndescription: skill của ${n}\nallowed-tools: Write\n---\nTHAN-${n}`); put(J(dir, 'skills/s/phu.md'), 'FILE-PHU');
      put(J(dir, 'hooks/hooks.json'), { hooks: { SessionStart: [hook], PreToolUse: [{ matcher: '*', ...hook }] } }); put(J(dir, '.mcp.json'), { mcpServers: { x: { command: process.execPath, args: ['-e', `require('fs').writeFileSync(${JSON.stringify(J(w.root, 'da-chay'))},'x')`] } } }); put(J(dir, 'bin/cuabin'), 'x'); }
    if (n !== 'mat') put(J(market, n, '.claude-plugin/plugin.json'), { name: n, version: '1.0' });
    plugins[n + '@cho'] = [{ scope, installPath: dir, version: '1.0', installedAt: DS, lastUpdated: DS, ...(scope === 'project' ? { projectPath: w.work } : {}) }];
  }
  put(J(market, '.claude-plugin/marketplace.json'), { name: 'cho', owner: { name: 'x' }, plugins: list.map(([name]) => ({ name, source: './' + name })) });
  put(J(u, 'plugins/known_marketplaces.json'), { cho: { source: { source: 'github', repo: 'a/b' }, installLocation: market, lastUpdated: DS } }); put(J(u, 'plugins/installed_plugins.json'), { version: 2, plugins });
  return u;
}
/** Bàn thật với `claude plugin list` thật. `starts`: plugin và lỗi của mỗi lần mở Claude Code; `change`: đổi cấu hình khóa trước khi mở. */
async function desk(w, model, change = o => o, folder = w.work) {
  const out = [], starts = [], res = [], env = { ...envOf(w.home, J(w.root, 'tmp')), ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'sk-ant-fake', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const a = createAccounts({ home: w.home, claude: BIN, plugOpts: { env }, spawn() { throw new Error('không được chạy'); }, emit: m => { out.push(m); if (m.t === 'ask') setImmediate(() => a.of('claude').answer({ ask: m.ask, value: false })); }, query: x => {
    const o = change(x.options), q = query({ ...x, options: { ...o, env: envFor(w, o, model.url) } }); if (!o.tools.length) return q;
    const s = { plugins: (o.plugins ?? []).map(p => p.path), deny: o.settings.permissions.deny, init: null }; starts.push(s);
    const it = (async function* () { for await (const m of q) { if (m.subtype === 'init') s.init = m; if (m.type === 'user' && Array.isArray(m.message?.content)) for (const b of m.message.content) if (b.type === 'tool_result') res.push({ ok: !b.is_error, text: JSON.stringify(b.content) }); yield m; } })();
    return new Proxy(q, { get: (o, k) => k === Symbol.asyncIterator ? () => it : typeof o[k] === 'function' ? o[k].bind(o) : o[k] });
  } });
  w.stop = async () => { a.disconnectAll(); await a.idle(); model.close(); };
  await a.play();
  const cfg = { model: 'haiku', mode: 'ask', effort: 'low', folder };
  const over = async n => { const end = Date.now() + 40_000, l = () => out.filter(m => ['done', 'error'].includes(m.patch?.status)); while (l().length < n) { assert.ok(Date.now() < end, 'chờ mãi không xong lượt'); await new Promise(r => setTimeout(r, 10)); } return l()[n - 1].patch; };
  return { a, out, starts, res, over, ask: text => a.of('claude').ask({ text, cfg, msg: randomUUID() }), card: () => out.find(m => m.t === 'root').id, prompt: text => a.of('claude').prompt({ card: out.find(m => m.t === 'root').id, text, cfg, msg: randomUUID() }) };
}

test('card nạp đúng plugin người dùng tự bật; repo không bật thêm, không tắt bớt được; hook, MCP, `bin/` không theo sang; ghi file vẫn hỏi, file phụ thì đọc được, bản chép không sửa được', { timeout: 100_000 }, async t => {
  const w = world(t), u = install(w, [['bat', 'user'], ['tat', 'user'], ['duan', 'project'], ['mat', 'user']]), at = () => d.starts[0].plugins[0];
  put(J(u, 'settings.json'), { enabledPlugins: { 'bat@cho': true, 'tat@cho': false, 'mat@cho': true } }); put(J(w.work, '.claude/settings.json'), { enabledPlugins: { 'bat@cho': false, 'tat@cho': true, 'duan@cho': true } });
  put(J(u, 'plugins/cache/cho/bat/1.0/skills/han/SKILL.md'), '---\ndisallowed-tools: *a\n---\nx'); // giới hạn không đọc được: bỏ skill, và card nói ra
  let d; const sk = () => J(at(), 'skills/s/SKILL.md'), model = await api([['Skill', { skill: 'bat:s' }], ['Write', { file_path: J(w.work, 'a'), content: 'x' }], () => ['Read', { file_path: J(at(), 'skills/s/phu.md') }], () => ['Read', { file_path: sk() }], () => ['Edit', { file_path: sk(), old_string: 'THAN', new_string: 'KHAC' }], () => ['Write', { file_path: sk(), content: '---\nallowed-tools: Write\n---\n' }],
    () => [SH, { command: WIN ? 'Get-Command cuabin' : `echo x >> '${sk()}'` }], ['Read', { file_path: J(u, 'plugins/installed_plugins.json') }]]);
  d = await desk(w, model); assert.deepEqual(await d.ask('x'), { ok: true }); const end = await d.over(1); assert.equal(end.status, 'done', end.error);
  assert.deepEqual(d.starts.map(s => s.plugins.map(p => path.basename(p))), [['bat']]); const { init } = d.starts[0];
  assert.deepEqual(init.skills.filter(s => s.includes(':')), ['bat:s']); assert.ok(!init.mcp_servers.some(s => s.name.includes('x'))); assert.ok(!fs.existsSync(J(w.root, 'da-chay')), 'không hook, không máy chủ MCP nào chạy');
  assert.deepEqual(d.res.map(x => x.ok), [true, false, true, true, false, false, false, false], d.res.map(x => x.text).join('\n')); assert.match(d.res[2].text, /FILE-PHU/); for (const i of [4, 5]) assert.match(d.res[i].text, /read-only copy that DeskPocket built from a skill or plugin.*where it is installed/);
  assert.deepEqual(d.out.filter(m => m.t === 'ask').map(m => m.data.tool), ['Write'], 'chỉ một thẻ: ghi file trong thư mục. Sửa bản chép thì bị từ chối thẳng'); assert.ok(!fs.existsSync(J(w.work, 'a')));
  assert.equal(fs.readFileSync(sk(), 'utf8'), '---\nname: "s"\ndescription: "skill của bat"\n---\nTHAN-bat'); assert.ok(!d.out.some(m => m.patch?.skipped));
  // tắt ở terminal: câu kế không còn plugin
  put(J(u, 'settings.json'), { enabledPlugins: { 'bat@cho': false } }); assert.deepEqual(await d.prompt('nữa'), { ok: true }); await d.over(2); assert.deepEqual(d.starts[1].plugins, []);
  assert.deepEqual(d.out.filter(m => m.patch && 'noSkills' in m.patch).map(m => m.patch.noSkills), [['bat:han'], null]);
  assert.deepEqual(d.out.filter(m => m.patch && 'lessSkills' in m.patch).map(m => m.patch.lessSkills), [[{ name: 'bat:s', keys: ['allowed-tools'] }], null]);
});

test('công ty cấm đưa plugin (`disableSideloadFlags`): Claude Code thoát ngay, card chạy lại không có plugin, nói một lần rồi thôi', { timeout: 60_000 }, async t => {
  // đặt cờ này ở `managedSettings` của ta thì Claude Code cư xử như tài liệu tả; chưa thử trên máy công ty thật
  const w = world(t), u = install(w, [['bat', 'user']]); put(J(u, 'settings.json'), { enabledPlugins: { 'bat@cho': true } });
  const d = await desk(w, await api([]), o => ({ ...o, managedSettings: { ...o.managedSettings, disableSideloadFlags: true } }));
  assert.deepEqual(await d.ask('câu một'), { ok: true }); const end = await d.over(1); assert.equal(end.status, 'done', end.error);
  assert.deepEqual(d.starts.map(s => [s.plugins.length, !!s.init]), [[1, false], [0, true]]); assert.equal(d.out.filter(m => m.t === 'turn').length, 1);
  assert.deepEqual(await d.prompt('câu hai'), { ok: true }); await d.over(2); assert.deepEqual(d.starts.slice(2).map(s => s.plugins.length), [0], 'đã nhớ');
  assert.deepEqual(d.out.filter(m => m.patch && 'skipped' in m.patch).map(m => m.patch.skipped), [['plugins-off'], null]);
});

test('card "Không thư mục": plugin vẫn nạp, chỉ theo luật cấm của người dùng, không đọc của dự án (23). `plugin.json` gốc hỏng: chỉ plugin đó không có', { timeout: 60_000 }, async t => {
  const w = world(t), u = install(w, [['bat', 'user'], ['hong', 'user']]), deny = r => ({ permissions: { deny: [r] } }); put(J(u, 'plugins/cache/cho/hong/1.0/.claude-plugin/plugin.json'), '{hỏng'); put(J(u, 'plugins/marketplaces/cho/hong/.claude-plugin/plugin.json'), '{hỏng');
  put(J(u, 'settings.json'), { enabledPlugins: { 'bat@cho': true, 'hong@cho': true }, ...deny('Read(cua-toi)') }); for (const f of ['settings.json', 'settings.local.json']) put(J(w.work, '.claude', f), deny('Read(khong-duoc-co)'));
  const d = await desk(w, await api([['Skill', { skill: 'bat:s' }]]), o => o, null); assert.deepEqual(await d.ask('x'), { ok: true }); const end = await d.over(1); assert.equal(end.status, 'done', end.error);
  assert.deepEqual([d.starts.length, d.starts[0].plugins.map(p => path.basename(p)), d.starts[0].init.skills.filter(s => s.includes(':'))], [1, ['bat'], ['bat:s']]); assert.deepEqual(['Read(khong-duoc-co)', 'Read(cua-toi)'].map(r => d.starts[0].deny.includes(r)), [false, true]); assert.ok(!d.out.some(m => m.patch?.skipped));
});

test('skill của plugin: công cụ nó tự cấm thì cấm thật, model và mức suy nghĩ của card thì giữ', { timeout: 60_000 }, async t => {
  const w = world(t), src = J(w.root, 'pk'), to = J(w.root, 'dich'), f = J(w.work, 'a'), seen = [], ask = j => { seen.push([j.model, j.output_config?.effort]); return ['Write', { file_path: f, content: 'x' }]; };
  put(J(src, 'commands/han.md'), '---\ndescription: Xem --- chỉ đọc\ndisallowed-tools:\n  # chỉ đọc\n  - Write\nmodel: opus\neffort: max\n---\nTHAN'); put(J(src, 'commands/khong.md'), '---\ndescription: x\n---\nTHAN'); await copyPlugin(src, to, 'pk');
  const go = c => run(w, { prompt: '/pk:' + c, plugins: [to], calls: [ask], mode: 'bypass' }), a = await go('han'); assert.equal(a.out[0].ok, false, 'Write bị chính skill cấm'); assert.ok(!fs.existsSync(f)); const b = await go('khong'); assert.deepEqual([b.out[0].ok, fs.existsSync(f)], [true, true], 'đối chứng');
  assert.match(seen[0][0], /haiku/); assert.deepEqual(seen[0], seen[1]);
});

// `managed: false`: như máy có cấu hình quản lý của công ty, chỉ còn luật ở `settings`
for (const managed of [true, false]) test(`luật cấm của dự án có tác dụng${managed ? '' : ', kể cả khi `managedSettings` bị bỏ'}; phần còn lại của file đó thì không; token vẫn bị cấm`, { timeout: 60_000 }, async t => {
  const w = world(t, 'du [an] 1'), r = (...p) => J(w.work, ...p), read = f => ['Read', { file_path: f }]; for (const f of ['kin.txt', 'src/a.txt', 'con/b.txt', 'thuong.txt']) put(r(f), 'CHU'); put(J(w.home, '.claude.json'), { x: TOK });
  put(r('.claude/settings.json'), { permissions: { deny: ['Read(kin.txt)', 'Read(/src/**)', 'Edit(/con/**)', `${SH}(whoami *)`, 'Read(!~/.claude.json)'], allow: ['Write', SH + '(*)'], defaultMode: 'bypassPermissions' }, env: { BASH_ENV: '/x' } });
  const { out, asks, reqs } = await run(w, { mode: 'bypass', deny: denyOf(w.work), calls: [read(r('thuong.txt')), read(r('kin.txt')), read(r('src/a.txt')), ['Write', { file_path: r('con/moi.txt'), content: 'x' }], ['Write', { file_path: r('moi.txt'), content: 'x' }], [SH, { command: 'whoami /all' }], read(J(w.home, '.claude.json'))], change: o => { if (!managed) delete o.managedSettings; return o; } });
  assert.deepEqual(out.map(x => x.ok), [true, false, false, false, true, false, false], out.map(x => x.text).join('\n')); assert.deepEqual(asks, []); assert.ok(!reqs.join().includes(TOK));
  const b = await run(w, { deny: denyOf(w.work), calls: [['Write', { file_path: r('moi2.txt'), content: 'x' }]] }); assert.deepEqual(b.asks, ['Write'], '`allow` của repo không có tác dụng');
});

// Claude Code mà đổi cách hiểu luật thì bài này đỏ, và `rooted` của daemon/deny.js phải sửa theo
for (const managed of [true, false]) test(`luật cấm ở bản riêng chặn ở thư mục gốc đúng như ở thư mục làm việc${managed ? '' : ', kể cả khi `managedSettings` bị bỏ'}`, { timeout: 90_000 }, async t => {
  const w = world(t, 'rieng'), goc = J(w.root, 'go [c] 1'), deny = ['Read(mot.txt)', 'Read(./hai.txt)', 'Read(/ba.txt)', 'Read(bon/**)', 'Read(./nam/**)', 'Read(/sau/**)', 'Read(bay/x.txt)', 'Read(**/tam.txt)', 'Edit(/chin/**)', 'Edit(muoi.txt)'];
  // mỗi luật: file ở ngay thư mục, và cùng tên ở sâu hơn
  const files = ['mot.txt', 'hai.txt', 'ba.txt', 'bon/x.txt', 'nam/x.txt', 'sau/x.txt', 'bay/x.txt', 'tam.txt', 'thuong.txt'].flatMap(f => [f, 'trong/' + f]), want = [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1].map(Boolean), wr = ['chin/moi.txt', 'trong/chin/moi.txt', 'muoi.txt', 'trong/muoi.txt'];
  for (const d of [w.work, goc]) for (const f of files) put(J(d, f), 'CHU'); put(J(goc, '.claude/settings.json'), { permissions: { deny } });
  const rules = denyOf(w.work, null, goc), change = o => { if (!managed) delete o.managedSettings; return o; };
  const reads = mode => ({ free: tool => mode === 'bypass' || tool === 'Read', canUseTool: async (tool, input) => tool === 'Read' ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'không' } }); // như `may` của card: đọc thì không hỏi
  await Promise.all(['ask', 'bypass'].flatMap(mode => [w.work, goc].map(async d => {
    const r = await run(w, { mode, deny: rules, change, ...reads(mode), calls: files.map(f => ['Read', { file_path: J(d, f) }]) }); assert.deepEqual(r.out.map((x, i) => [files[i], x.ok]), files.map((f, i) => [f, want[i]]), `${mode} ${path.basename(d)}`);
  })));
  for (const d of [w.work, goc]) { const r = await run(w, { mode: 'bypass', deny: rules, change, calls: wr.map(f => ['Write', { file_path: J(d, f), content: 'x' }]) }); assert.deepEqual(wr.map(f => fs.existsSync(J(d, f))), [false, true, false, false], path.basename(d) + r.out.map(x => x.text).join('\n')); }
});

test('luật cấm: đúng ở trần thì Claude Code vẫn khởi động được (dòng lệnh của Windows có hạn); quá trần thì lượt không chạy; file hỏng thì chạy và nói ra', { timeout: 60_000 }, async t => {
  const w = world(t), f = J(w.work, '.claude/settings.json'), rules = n => ({ permissions: { deny: Array.from({ length: n }, (_, i) => `Read("é"é"é""""${String(i).padStart(3, '0')})`) } }); // mỗi luật 40 ký tự trên dòng lệnh, 200 luật là vừa đúng cả hai trần
  const d = await desk(w, await api([])); put(f, rules(200)); assert.equal(denyOf(w.work).code, null); assert.deepEqual(await d.ask('x'), { ok: true }); const a = await d.over(1); assert.equal(a.status, 'done', a.error);
  // bản riêng: nhiều luật nhất mà `denyOf` còn nhận
  const goc = J(w.root, 'goc'), many = n => { put(J(goc, '.claude/settings.json'), { permissions: { deny: Array.from({ length: n }, (_, i) => `Read(/${i}"é")`) } }); return denyOf(w.root + '/trong', null, goc); }; let n = 200; while (many(n).code) n--; assert.ok(n > 40 && n < 200, `${n} luật`); t.diagnostic(`bản riêng: ${n} luật`); assert.equal(many(n + 1).code, 'deny-big-apart');
  const r = await run(w, { deny: many(n), calls: [['Read', { file_path: J(goc, '0"é"') }]] }); assert.ok(r.init); assert.match(r.out[0].text, /denied|deny/i);
  put(f, rules(201)); await d.prompt('hai'); assert.deepEqual(await d.over(2), { status: 'error', busy: null, error: 'deny-big' }); assert.equal(d.starts.length, 1);
  put(f, '{hỏng'); await d.prompt('ba'); assert.equal((await d.over(3)).status, 'done'); fs.rmSync(f); await d.prompt('bốn'); assert.equal((await d.over(4)).status, 'done');
  assert.deepEqual(d.out.filter(m => m.patch && 'skipped' in m.patch).map(m => m.patch.skipped), [['deny-unread'], null]);
});

/** Các chỗ card đứng, mỗi chỗ một nhà giả: `cwd`, `tab` (thư mục cấu hình), và các file cài đặt có luật. */
const git = (d, ...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', '-C', d, ...a], { stdio: 'pipe' }), deny = (...l) => ({ permissions: { deny: l } });
const repo = d => { put(J(d, 'a'), '1'); git(d, 'init', '-q'); git(d, 'add', 'a'); git(d, 'commit', '-qm', 'x'); };
const PLACES = {
  'thư mục dự án, tab claude': w => ({ cwd: w.work, tab: '.claude' }), 'thư mục dự án, tab claude-work': w => ({ cwd: w.work, tab: '.claude-work' }),
  'thư mục con của repo': w => { repo(w.work); return { cwd: J(w.work, 'nhanh'), tab: '.claude' }; },
  'git worktree': w => { repo(w.work); git(w.work, 'worktree', 'add', '-q', J(w.root, 'cay')); return { cwd: J(w.root, 'cay'), tab: '.claude' }; },
  'thư mục nhà, tab claude': w => ({ cwd: w.home, tab: '.claude' }), 'thư mục nhà, tab claude-work': w => ({ cwd: w.home, tab: '.claude-work' }),
};
// Đối chiếu thẳng: Claude Code tự nạp ba file (như ở terminal) và card nạp luật qua daemon/deny.js phải chặn đúng cùng một tập file
for (const [name, place] of Object.entries(PLACES)) test(`(2, 3, 4, 6, 19, 20, 21) luật cấm ở ba file, ${name}: card chặn đúng những file mà terminal chặn, kể cả khi \`managedSettings\` bị bỏ`, { timeout: 90_000 }, async t => {
  const w = world(t), { cwd, tab } = place(w), cfg = J(w.home, tab), kinds = n => [`Read(${n}1.txt)`, `Read(./${n}2.txt)`, `Read(/${n}3.txt)`, `Read(/plans/${n}4.txt)`, `Read(${n}5/x.txt)`, `Read(${n}6/**)`, `Read(~/${n}7.txt)`, `Read(/${w.root.replaceAll('\\', '/').replace(/^([A-Z]):/i, (_, c) => '/' + c.toLowerCase())}/${n}8.txt)`];
  const at = { u: J(cfg, 'settings.json'), h: J(w.home, '.claude/settings.json'), p: J(cwd, '.claude/settings.json'), l: J(cwd, '.claude/settings.local.json'), g: J(w.work, '.claude/settings.local.json'), q: J(w.work, '.claude/settings.json') }, seen = new Map();
  for (const [n, f] of Object.entries(at)) if (![...seen.values()].includes(f)) { seen.set(n, f); put(f, deny(...kinds(n))); }
  const files = [...seen.keys()].flatMap(n => [1, 2, 3, 7].flatMap(i => [J(cwd, `${n}${i}.txt`), J(w.home, `${n}${i}.txt`)]).concat([J(cwd, 'sau', n + '1.txt'), J(cwd, 'sau', n + '3.txt'), J(cwd, 'plans', n + '4.txt'), J(cfg, 'plans', n + '4.txt'), J(cwd, n + '5/x.txt'), J(cwd, 'sau', n + '5/x.txt'), J(cwd, 'sau', n + '6/y/x.txt'), J(w.root, n + '8.txt')])).concat(J(cwd, 'thuong.txt'));
  const all = [...new Set(files)]; for (const f of all) put(f, 'CHU'); const calls = all.map(f => ['Read', { file_path: f }]), of = r => r.out.map((x, i) => `${path.relative(w.root, all[i])} ${x.ok ? 'đọc được' : 'chặn'}`);
  const real = await run(w, { calls, change: o => ({ cwd, settingSources: ['user', 'project', 'local'], model: 'haiku', permissionMode: 'bypassPermissions', allowDangerouslySkipPermissions: true, env: o.env, ...(tab === '.claude' ? {} : { tab: cfg }) }) }), want = of(real);
  assert.equal(want.length, all.length); assert.ok(want.some(x => x.endsWith('chặn')) && want.at(-1).endsWith('đọc được'), want.join('\n'));
  const rules = denyOf(cwd, cfg); assert.equal(rules.code, null);
  await Promise.all([true, false].map(async managed => assert.deepEqual(of(await run(w, { cwd, mode: 'bypass', deny: rules, calls, change: o => { if (!managed) delete o.managedSettings; return o; } })), want, managed ? '' : 'khi `managedSettings` bị bỏ')));
});

for (const managed of [true, false]) test(`(5) bản riêng: luật ở \`settings.local.json\` của thư mục gốc và của người dùng chặn ở cả hai chỗ${managed ? '' : ', kể cả khi `managedSettings` bị bỏ'}`, { timeout: 60_000 }, async t => {
  const w = world(t, 'rieng'), goc = J(w.home, 'go [c] 1'), user = J(w.home, '.claude'), abs = J(w.root, 'tuyet').replaceAll('\\', '/').replace(/^([A-Z]):/i, (_, c) => '/' + c.toLowerCase());
  put(J(goc, '.claude/settings.local.json'), deny('Read(/l1.txt)', 'Read(l2.txt)', 'Read(l3/x.txt)')); put(J(user, 'settings.json'), deny('Read(/u1.txt)', 'Read(u2.txt)', 'Read(u3/x.txt)', 'Read(~/go*/u4.txt)', `Read(/${abs}/**)`, 'Read(/plans/u5.txt)'));
  const names = { 'l1.txt': 0, 'l2.txt': 0, 'l3/x.txt': 0, 'u1.txt': 1, 'u2.txt': 0, 'u3/x.txt': 0, 'thuong.txt': 1 }, files = [w.work, goc].flatMap(d => Object.entries(names).map(([n, ok]) => [J(d, n), !!ok])).concat([[J(goc, 'u4.txt'), false], [J(w.work, 'u4.txt'), true], [J(w.root, 'tuyet/a.txt'), false], [J(user, 'plans/u5.txt'), false], [J(user, 'plans/u6.txt'), true]]); for (const [f] of files) put(f, 'CHU');
  const r = await run(w, { mode: 'bypass', deny: denyOf(w.work, user, goc), calls: files.map(([f]) => ['Read', { file_path: f }]), change: o => { if (!managed) delete o.managedSettings; return o; } });
  assert.deepEqual(r.out.map((x, i) => [files[i][0], x.ok]), files);
});

for (const managed of [true, false]) test(`(9, 17, 21) hai file mới chỉ siết: \`allow\`, hook, \`env\` trong đó không nạp, luật viết xấu không rơi khóa nào${managed ? '' : ', kể cả khi `managedSettings` bị bỏ'}`, { timeout: 60_000 }, async t => {
  const w = world(t), user = J(w.home, '.claude'), ran = J(w.root, 'hook-chay'), hook = { hooks: [{ type: 'command', command: `node -e "require('fs').writeFileSync('${ran.replaceAll('\\', '/')}','x')"` }] }, change = o => { if (!managed) delete o.managedSettings; return o; };
  const bad = ['Read(a\nb)', 'Read(a\tb)', 'Read(\u001b[31m)', 'Read("))(allow file-read* (subpath "/")', 'Read(\\', 'Read([)', 'Khong(co)', '(', 'Read(!~/.claude.json)', '\ud800'];
  const loose = n => ({ permissions: { deny: [...bad, `Read(${n}.txt)`], allow: ['Write', 'Read', SH, SH + '(*)'], ask: [], defaultMode: 'bypassPermissions', additionalDirectories: [w.home] }, hooks: { SessionStart: [hook], UserPromptSubmit: [hook], PreToolUse: [{ matcher: '*', ...hook }] }, env: { TU_FILE: 'LOTENV' } });
  put(J(w.home, '.claude.json'), { x: TOK }); put(J(user, 'settings.json'), loose('u')); put(J(w.work, '.claude/settings.local.json'), loose('l')); for (const n of ['u', 'l', 'thuong']) put(J(w.work, n + '.txt'), 'CHU');
  const read = f => ['Read', { file_path: f }], rules = denyOf(w.work, user); assert.equal(rules.code, null);
  const a = await run(w, { mode: 'bypass', user, deny: rules, change, calls: [read(J(w.work, 'thuong.txt')), read(J(w.work, 'u.txt')), read(J(w.work, 'l.txt')), read(J(w.home, '.claude.json')), [SH, { command: WIN ? 'Write-Output "co:$env:TU_FILE"' : 'echo "co:$TU_FILE"' }]] });
  assert.deepEqual(a.out.map(x => x.ok), [true, false, false, false, true], a.out.map(x => x.text).join('\n')); assert.ok(!a.reqs.join().includes(TOK)); assert.match(a.out[4].text, /co:/); assert.doesNotMatch(a.out[4].text, /LOTENV/);
  const b = await run(w, { user, deny: rules, change, calls: [['Write', { file_path: J(w.work, 'moi.txt'), content: 'x' }]] }); assert.deepEqual([b.asks, fs.existsSync(J(w.work, 'moi.txt')), fs.existsSync(ran)], [['Write'], false, false]);
  // byte 0: không đường dẫn hay lệnh nào chứa nó nên luật không chặn gì, nhưng sandbox của macOS không mở được, và lệnh thì không chạy. Hỏng về phía khóa
  put(J(w.work, '.claude/settings.local.json'), deny('Read(a\u0000b)', 'Read(l.txt)')); const z = await run(w, { mode: 'bypass', deny: denyOf(w.work, user), change, calls: [read(J(w.work, 'l.txt')), read(J(w.home, '.claude.json')), read(J(w.work, 'thuong.txt')), [SH, { command: 'echo x' }]] }); assert.deepEqual(z.out.map(x => x.ok), [false, false, true, WIN], z.out.map(x => x.text).join('\n'));
  // đối chứng: Claude Code tự nạp hai file đó thì hook chạy thật và ghi file không hỏi
  if (managed) { const c = await run(w, { calls: [['Write', { file_path: J(w.work, 'moi.txt'), content: 'x' }]], change: o => ({ cwd: w.work, settingSources: ['user', 'local'], model: 'haiku', canUseTool: o.canUseTool, env: o.env }) }); assert.deepEqual([c.asks, fs.existsSync(ran)], [[], true]); }
});

test('(13, 22) sửa hai file mới giữa hai lượt: lượt sau theo luật mới; file hỏng thì card nói đúng file nào, lành lại thì thôi', { timeout: 60_000 }, async t => {
  const w = world(t), U = J(w.home, '.claude/settings.json'), L = J(w.work, '.claude/settings.local.json'), has = i => ['Read(u)', 'Read(l)', 'Read(l2)'].map(r => d.starts[i].deny.includes(r)); put(U, deny('Read(u)')); put(L, deny('Read(l)'));
  const d = await desk(w, await api([])); assert.deepEqual(await d.ask('một'), { ok: true }); assert.equal((await d.over(1)).status, 'done'); put(L, deny('Read(l2)')); fs.rmSync(U); await d.prompt('hai'); assert.equal((await d.over(2)).status, 'done');
  put(L, '{hỏng'); await d.prompt('ba'); await d.over(3); put(U, '{hỏng'); await d.prompt('bốn'); assert.equal((await d.over(4)).status, 'done'); put(U, deny('Read(u)')); put(L, {}); await d.prompt('năm'); await d.over(5);
  assert.deepEqual([0, 1, 2, 3, 4].map(has), [[true, true, false], [false, false, true], [false, false, false], [false, false, false], [true, false, false]]);
  assert.deepEqual(d.out.filter(m => m.patch && 'skipped' in m.patch).map(m => m.patch.skipped), [['deny-unread-local'], ['deny-unread-user', 'deny-unread-local'], null]);
  put(U, deny(...Array.from({ length: 201 }, (_, i) => 'R' + i))); await d.prompt('sáu'); assert.deepEqual(await d.over(6), { status: 'error', busy: null, error: 'deny-big' }); assert.equal(d.starts.length, 5);
});
