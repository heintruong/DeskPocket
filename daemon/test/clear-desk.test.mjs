import '../../scripts/fake-home.mjs';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import { createAccounts } from '../accounts.js';
import { FROM_DAEMON, check } from '../../src/wire.js';
import { commit, git, put, set } from './fixtures/repos.mjs';

// Dọn bản riêng qua daemon: card, "Đã đóng", nhiều tab, tin tới mọi trang. `git` thật, Claude giả. Số ca như clear.test.mjs.
const until = async (f, what) => { const end = Date.now() + 15_000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise((r) => setTimeout(r, 5)); } };
const has = (p) => !!fs.lstatSync(p, { throwIfNoEntry: false });

/** Daemon trên một repo tạm. `work[câu]`: việc Claude giả làm ở `cwd`; `gate[câu]`: gọi thì lượt đó mới xong. */
function world() {
  const s = set(), out = [], work = {}, gate = {}, opened = [];
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({ tokenSource: 'none' }), supportedModels: async () => [] };
    const run = (async function* () {
      const m = (await prompt[Symbol.asyncIterator]().next()).value, c = m?.message?.content, text = typeof c === 'string' ? c : c?.at(-1)?.text ?? '';
      const key = Object.keys(work).find((k) => text.includes(k)), sid = randomUUID();
      yield { type: 'system', subtype: 'init', session_id: sid, tools: [], mcp_servers: [] };
      if (key) await work[key](options.cwd, (k) => new Promise((ok) => { gate[k] = ok; }));
      yield { type: 'assistant', uuid: randomUUID(), session_id: sid, message: { role: 'assistant', content: [{ type: 'text', text: 'xong' }] } };
      yield { type: 'result', subtype: 'success', is_error: false, result: 'xong', session_id: sid, uuid: randomUUID() };
    })();
    return Object.assign(run, { interrupt: async () => {}, getContextUsage: async () => ({ percentage: 1 }) });
  };
  const spawn = (...a) => { const c = Object.assign(new EventEmitter(), { stdout: { resume() {} }, stderr: { resume() {} }, kill() {}, unref() {} }); if (a[0] !== '/claude') opened.push(a); setImmediate(() => c.emit('spawn')); return c; };
  const make = () => createAccounts({ home: s.home, query, spawn, claude: '/claude', plugOpts: {}, emit: (m) => { assert.equal(check(FROM_DAEMON, m), null, JSON.stringify(m)); out.push(m); } });
  const w = { ...s, out, work, gate, opened, make, a: make(), cfg: { model: 'opus', mode: 'ask', effort: 'low', folder: s.repo, apart: true } };
  /** Một card ở bản riêng mới. */
  w.own = async (text = 'xem', acct = 'claude') => {
    const from = out.length, r = await w.a.of(acct).ask({ text, cfg: w.cfg, msg: randomUUID() }); assert.deepEqual(r, { ok: true });
    const m = out.slice(from).find((x) => x.t === 'root' && x.acct === acct), dir = m.cfg.folder; return { id: m.id, dir, name: path.basename(dir), moc: path.join(s.root, '.moc-' + path.basename(dir)) };
  };
  w.done = async (id) => { await until(() => out.some((m) => m.t === 'update' && m.card === id && ['done', 'error'].includes(m.patch.status)), 'xong'); await w.a.idle(); };
  w.row = async (name) => (await w.a.handle['own-list']()).list.find((r) => r.own === name);
  w.drop = async (name) => w.a.handle['own-drop']({ own: name, seen: (await w.row(name))?.seen ?? '' });
  w.again = async () => { await w.a.idle(); w.a = make(); await w.a.play(); await w.a.idle(); return w.a; };
  return w;
}

it('1, 2, 3: xóa hẳn khỏi "Đã đóng": chưa đụng gì thì bản riêng mất theo; có thay đổi, có .env thì ở lại và còn trong danh sách', async () => {
  const w = world(); put(w.repo, '.gitignore', '.env\n'); commit(w.repo); w.work['sửa'] = (cwd) => put(cwd, 'a.txt', 'mới'); w.work['mật'] = (cwd) => put(cwd, '.env', 'x');
  const l = []; for (const t of ['xem', 'sửa', 'mật']) { const c = await w.own(t); await w.done(c.id); l.push(c); }
  assert.deepEqual((await w.row(l[1].name)).desk.map((c) => [c.acct, c.id]), [['claude', l[1].id]]);
  for (const c of l) await w.a.of('claude').close({ card: c.id });
  await w.a.idle(); assert.ok(l.every((c) => has(c.dir)), 'đóng card thì bản riêng ở nguyên');
  assert.equal((await w.row(l[0].name)).closed, 1);
  const from = w.out.length;
  for (const c of l) await w.a.of('claude').forget({ item: c.id });
  await w.a.idle();
  assert.deepEqual(l.map((c) => has(c.dir)), [false, true, true]); assert.ok(w.out.slice(from).some((m) => m.t === 'owns'), 'trang đang hiện danh sách phải biết');
  assert.deepEqual([git(w.repo, 'branch', '--list', 'deskpocket/xem'), has(l[0].moc)], ['', false]);
  const rows = (await w.a.handle['own-list']()).list; assert.deepEqual(rows.map((r) => [r.own, r.left, r.hidden.files, r.desk, r.closed, r.away]).sort(), [[l[1].name, 1, [], [], 0, false], [l[2].name, 0, ['.env'], [], 0, false]].sort());
});

it('đóng card trống, và mở lại app: bản riêng không còn card nào thì được dọn', async () => {
  const w = world(), c = await w.own(); await w.done(c.id); await w.a.idle();
  const f = path.join(w.home, '.deskpocket', 'desk-claude.json'), doc = JSON.parse(fs.readFileSync(f, 'utf8')); fs.writeFileSync(f, JSON.stringify({ ...doc, cards: [] })); // như thể nhánh đã quá 30 ngày
  await w.a.idle(); const old = JSON.parse(fs.readFileSync(c.moc, 'utf8')); fs.writeFileSync(c.moc, JSON.stringify({ ...old, by: 99999998 }));
  w.a = w.make(); await w.a.idle(); assert.ok(!has(c.dir));
});

it('6, 7: card ở tab khác, tab đang đóng, hay một bản lưu hỏng: không tự xóa', async (t) => {
  const start = async (acct) => { const w = world(); await w.a.handle['acct-add']({ inst: 'claude-hai' }); const c = await w.own('xem', acct); await w.done(c.id); return { w, c }; };
  await t.test('trong "Đã đóng" của tab khác', async () => {
    const { w, c } = await start('claude-hai'); await w.a.of('claude-hai').close({ card: c.id }); await w.a.of('claude').forget({ item: null }); await w.again(); assert.ok(has(c.dir));
    await w.a.handle['acct-remove']({ acct: 'claude-hai' }); await w.again(); assert.ok(has(c.dir), 'tab đang đóng'); assert.equal((await w.row(c.name)).away, true);
    await w.a.handle['acct-add']({ inst: 'claude-hai' }); await w.a.of('claude-hai').forget({ item: null }); await w.a.idle(); assert.ok(!has(c.dir));
  });
  for (const [name, f, text] of [['hỏng', 'closed-claude-hai.json', '{"version":1,"items":[{'], ['để riêng vì hỏng', 'closed-claude.json.hong-1', 'x'], ['tab đóng, hỏng', 'desk-claude-ba.json', '{']]) await t.test(name, async () => {
    const { w, c } = await start('claude'); await w.a.of('claude').close({ card: c.id }); await w.a.idle();
    fs.writeFileSync(path.join(w.home, '.deskpocket', f), text); await w.again();
    await w.a.of('claude').forget({ item: c.id }); await w.a.idle(); assert.ok(has(c.dir)); assert.equal((await w.row(c.name)).away, true);
  });
});

it('4, 5: card đang chạy thì từ chối; dừng rồi thì xóa được, card chỉ còn để xem ở mọi trang, câu mới bị từ chối', async () => {
  const w = world(); w.work['dài'] = async (cwd, wait) => { put(cwd, 'a.txt', 'dở dang'); await wait('dài'); };
  const c = await w.own('dài'); await until(() => w.gate['dài'], 'đang làm');
  const no = await w.drop(c.name); assert.equal(no.code, 'apart-running'); assert.ok(has(path.join(c.dir, 'a.txt')));
  assert.equal(w.out.at(-1).t, 'owns'); w.gate['dài'](); await w.done(c.id);
  const from = w.out.length, r = await w.drop(c.name); assert.deepEqual(r, { ok: true, id: 'deskpocket/dai' });
  assert.ok(!has(c.dir)); assert.equal(git(w.repo, 'show', 'deskpocket/dai:a.txt'), 'dở dang');
  assert.deepEqual(w.out.slice(from).filter((m) => m.t === 'locked'), [{ t: 'locked', card: c.id, code: 'apart-gone', acct: 'claude' }]);
  assert.equal((await w.a.of('claude').prompt({ card: c.id, text: 'nữa', cfg: w.cfg, msg: randomUUID() })).code, 'apart-gone');
  assert.equal((await w.a.of('claude').bring({ card: c.id })).code, 'apart-gone');
  await w.again(); assert.equal(w.out.findLast((m) => m.t === 'restore' && m.id === c.id).code, 'apart-gone');
});

it('đua: câu mới tới lúc đang xóa, và hai trang cùng bấm', async () => {
  const w = world(); w.work['sửa'] = (cwd) => put(cwd, 'a.txt', 'mới'); let ran = 0; w.work['chen'] = () => { ran++; };
  const c = await w.own('sửa'); await w.done(c.id); const { seen } = await w.row(c.name), drop = () => w.a.handle['own-drop']({ own: c.name, seen });
  const two = Promise.all([drop(), drop()]); await new Promise((ok) => setTimeout(ok, 60));
  const p = await w.a.of('claude').prompt({ card: c.id, text: 'chen', cfg: w.cfg, msg: randomUUID() }); assert.ok(['apart-rest', 'apart-gone'].includes(p.code), JSON.stringify(p));
  assert.deepEqual((await two).map((r) => r.code ?? r.id), ['deskpocket/sua', 'apart-gone']); assert.equal(ran, 0); assert.equal(git(w.repo, 'show', 'deskpocket/sua:a.txt'), 'mới');
});

it('K1: xóa bản cũ thì dòng "bản cũ ở …" trên card mất ở mọi trang, mở lại app cũng không hiện lại', async () => {
  const w = world(); let n = 0; w.work['sửa'] = (cwd) => put(cwd, 'a.txt', 'lần ' + ++n);
  const c = await w.own('sửa'), brings = () => w.out.filter((m) => m.t === 'update' && m.card === c.id && m.patch.bring).at(-1).patch.bring; await w.done(c.id);
  const go = async () => { await w.a.of('claude').bring({ card: c.id }); await until(() => brings().done && !brings().going, 'đã đưa'); };
  await go(); await w.a.of('claude').prompt({ card: c.id, text: 'sửa', cfg: { ...w.cfg, folder: c.dir }, msg: randomUUID() }); await until(() => brings().left === 1, 'đếm lại'); await go();
  assert.ok(brings().old?.at); await w.a.idle();
  const { old } = await w.row(c.name); assert.equal(old.times, 1);
  assert.equal((await w.a.handle['own-clear']({ own: c.name, times: 9, size: old.size })).code, 'apart-more');
  assert.deepEqual(await w.a.handle['own-clear']({ own: c.name, times: old.times, size: old.size }), { ok: true });
  assert.equal(brings().old, undefined); assert.equal(brings().left, 0); assert.ok(!has(old.at)); assert.ok(has(c.dir));
  await w.again(); assert.equal(w.out.findLast((m) => m.t === 'restore' && m.id === c.id).data.bring?.old, undefined);
});

it('own-reveal: chỉ mở đúng bản riêng và chỗ giữ của nó', async () => {
  const w = world(), c = await w.own(); await w.done(c.id);
  assert.deepEqual(await w.a.handle['own-reveal']({ own: c.name, old: false }), { ok: true }); assert.ok(w.opened[0][1].join().includes(c.dir));
  for (const [own, old] of [[c.name, true], ['../x', false], ['', false], [null, true]]) assert.equal((await w.a.handle['own-reveal']({ own, old })).code, 'apart-gone');
  assert.equal(w.opened.length, 1);
});
