// Kho "Đã đóng" (lát 3 của docs/plans/2026-12-24-lat-3-luu-tru.md): cất nhánh, mở lại, xóa hẳn, luật dọn, file kho không đáng tin.
// `createAccounts` thật, `query` giả, thư mục nhà tạm. Không gọi Claude thật, không đụng ~/.claude* hay ~/.deskpocket.
import { mode, modeOf } from '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createAccounts } from '../accounts.js';
import { createClosed } from '../closed.js';
import { createSaved } from '../saved.js';

process.setMaxListeners(0);
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null };
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const init = sid => ({ type: 'system', subtype: 'init', session_id: sid });
const said = (uuid, text) => ({ type: 'assistant', parent_tool_use_id: null, uuid, message: { content: [{ type: 'text', text }] } });
const chars = text => ({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
const ok = { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
const hang = signal => new Promise((_, rej) => { const no = () => rej(new DOMException('Đã hủy', 'AbortError')); if (signal.aborted) no(); else signal.addEventListener('abort', no); });
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-resume-'))); dirs.push(d); return d; };

/** Một thư mục nhà qua nhiều lần chạy daemon. `script(call)`: các tin của một lượt, mặc định trả lời ngay; session mới có id mới, nối lại thì giữ. */
function home(script) {
  const dir = tmp(), calls = [], file = path.join(dir, '.deskpocket', 'desk-claude.json');
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [{ value: 'opus', displayName: 'Opus' }] };
    let stop; const call = { options, text: null, interrupted: new Promise(r => { stop = r; }), stopped: false, sid: options.resume && !options.forkSession ? options.resume : randomUUID(), uuid: randomUUID() };
    calls.push(call);
    const it = (async function* () {
      call.text = (await prompt[Symbol.asyncIterator]().next()).value.message.content;
      if (await (yield* script?.(call) ?? [])) return;
      yield init(call.sid); yield said(call.uuid, 'ok'); yield ok;
    })();
    return Object.assign(it, { interrupt: async () => { call.stopped = true; stop(); }, getContextUsage: async () => ({ percentage: 7 }) });
  };
  /** Chạy daemon (lần nữa) và một trang nối vào. */
  const open = async (opts = {}) => {
    const out = [], a = createAccounts({ home: dir, query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', stopMs: 40, emit: m => out.push(m), ...opts }), s = a.of('claude');
    await a.play();
    const w = { a, s, out, card: id => out.findLast(m => m.t === 'restore' && m.id === id), patch: id => Object.assign({}, ...out.filter(m => m.t === 'update' && m.card === id).map(m => m.patch)),
      ask: (text, cfg) => s.ask({ text, cfg: { ...CFG, ...cfg }, msg: randomUUID() }), prompt: (card, text, cfg) => s.prompt({ card, text, cfg: { ...CFG, ...cfg }, msg: randomUUID() }),
      status: (id, st) => until(() => w.patch(id).status === st, `${id} ${st}, đang là ${w.patch(id).status}`),
      closed: () => out.findLast(m => m.t === 'closed').list, look: cards => s.view({ view: { cards, notes: [] } }), close: card => s.close({ card }), reopen: item => s.reopen({ item }), peek: item => s.peek({ item }), forget: item => s.forget({ item }),
      async shut() { a.disconnectAll(); await a.idle(); } };
    return w;
  };
  const box = path.join(dir, '.deskpocket', 'closed-claude.json'), kept = () => JSON.parse(fs.readFileSync(box, 'utf8'));
  const doc = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  return { dir, calls, open, doc, file, box, kept, editBox(f) { const d = kept(); f(d.items, d); fs.writeFileSync(box, JSON.stringify(d)); }, edit(f) { const d = doc(); f(d.cards, d); fs.writeFileSync(file, JSON.stringify(d)); } };
}
const sent = c => [c.text, c.options.resume, c.options.forkSession, c.options.resumeSessionAt];
const quiet = t => t.mock.method(console, 'error', () => {});
const tree = async w => { // d1 có hai lượt; d2 rẽ từ lượt đầu, d3 là việc tách ra chưa chạy
  await w.ask('một'); await w.status('d1', 'done'); const turn = w.out.find(m => m.t === 'turn').id; await w.prompt('d1', 'hai'); await until(() => w.out.filter(m => m.t === 'usage').length === 2, 'lượt hai'); await w.s.idle();
  await w.s.split({ card: 'd1', turn, items: [] }); await w.s.split({ card: 'd1', turn, items: [{ ref: 'D-1', title: 'Việc con' }] }); return turn;
};

test('đóng nhánh → tắt → mở lại daemon → kho còn → mở lại nhánh → hỏi tiếp `resume` đúng; chỗ cũ, chế độ hạ, chưa xem thì thôi', async () => {
  const h = home(), work = tmp(); let w = await h.open();
  await w.ask('một', { folder: work, mode: 'edits' }); await w.status('d1', 'done'); await w.s.idle(); const turn = w.out.find(m => m.t === 'turn').id;
  await w.s.split({ card: 'd1', turn, items: [] }); await w.look({ d1: { x: 5, y: 6, fresh: true, draft: 'gõ dở' }, d2: { x: 7, y: 8 } });
  assert.deepEqual(await w.close('d1'), { ok: true, id: 'd1' }); const [x] = w.closed(); assert.deepEqual([w.closed().length, x.id, x.count, x.name, x.folder, Math.abs(Date.now() - x.at) < 5000], [1, 'd1', 2, 'Một', work, true]);
  assert.ok(!JSON.stringify(w.closed()).includes(h.calls[0].sid)); await w.shut();
  assert.deepEqual([h.doc().cards, h.doc().n, h.kept().items.length, modeOf(h.box)], [[], 2, 1, mode(0o600)]);
  w = await h.open(); assert.deepEqual([w.closed().map(c => c.id), w.card('d1'), w.out.map(m => m.t).filter(t => t !== 'accounts')], [['d1'], undefined, ['desk', 'closed']]);
  w.out.length = 0; assert.deepEqual(await w.reopen('d1'), { ok: true });
  assert.deepEqual(w.out.filter(m => ['restore', 'closed'].includes(m.t)).map(m => [m.t, m.id, m.parent, m.at]), [['restore', 'd1', null, { x: 5, y: 6, draft: 'gõ dở' }], ['restore', 'd2', 'd1', { x: 7, y: 8 }], ['closed', undefined, undefined, undefined]]);
  assert.deepEqual([w.closed(), w.card('d1').data.cfg.mode, w.card('d1').data.lowered, w.card('d1').data.status], [[], 'ask', true, 'done']); assert.ok(!/"(sid|lastUuid|from|base)"/.test(JSON.stringify(w.out)));
  await w.prompt('d1', 'hai', { ...w.card('d1').data.cfg }); await w.status('d1', 'done'); await w.prompt('d2', 'rẽ'); await w.status('d2', 'done');
  assert.deepEqual([sent(h.calls[1]), h.calls[1].options.permissionMode, h.calls[1].options.cwd, sent(h.calls[2])], [['hai', h.calls[0].sid, undefined, undefined], 'default', work, ['rẽ', h.calls[0].sid, true, h.calls[0].uuid]]);
  await w.ask('mới'); assert.equal(w.out.findLast(m => m.t === 'root').id, 'd3'); await w.shut(); assert.deepEqual([h.kept().items, h.doc().cards.map(c => c.id)], [[], ['d1', 'd2', 'd3']]);
});

test('đóng nhánh con: cha còn thì nối lại vào cha; cha không còn thì thành card đầu, vẫn nối tiếp đúng câu trả lời nó rẽ ra, kể cả sau khi tắt và đóng thêm lần nữa', async () => {
  const h = home(); let w = await h.open(); await tree(w);
  await w.look({ d2: { draft: 'ý' } }); assert.equal((await w.close('d2')).id, 'd2'); await w.reopen('d2'); assert.equal(w.card('d2').parent, 'd1');
  await w.look({ d2: { draft: '' } }); await w.close('d2'); await w.close('d3'); await w.close('d1'); assert.deepEqual(w.closed().map(x => [x.id, x.name, x.count]), [['d1', 'Một', 1], ['d3', 'D-1 · Việc con', 1]], 'nhánh trống bỏ hẳn');
  await w.reopen('d3'); assert.equal(w.card('d3').parent, null); await w.shut(); w = await h.open(); await w.close('d3'); await w.reopen('d3');
  await w.prompt('d3', ''); await w.status('d3', 'done'); assert.deepEqual(sent(h.calls.at(-1)), ['Việc: D-1 Việc con', h.calls[0].sid, true, h.calls[0].uuid]); await w.s.idle();
  await w.prompt('d3', 'tiếp'); await until(() => h.calls.at(-1).text === 'tiếp', 'lượt'); assert.deepEqual(sent(h.calls.at(-1)).slice(1, 3), [h.calls.at(-2).sid, undefined]);
  await w.reopen('d1'); assert.equal(w.card('d1').parent, null); await w.shut();
});

test('nhánh trống (chưa lượt, không tên, không nháp) đóng là bỏ hẳn; có nháp thì cất; đóng card không có thì thôi', async () => {
  const h = home(), w = await h.open(); await tree(w); const n = w.out.filter(m => m.t === 'closed').length;
  assert.deepEqual([await w.close('d2'), await w.close('d9'), w.out.filter(m => m.t === 'closed').length], [{ ok: true }, { ok: true }, n]);
  await w.s.split({ card: 'd1', turn: w.out.find(m => m.t === 'turn').id, items: [] }); await w.look({ d4: { draft: 'ý hay' } }); assert.equal((await w.close('d4')).id, 'd4'); await w.reopen('d4'); assert.equal(w.card('d4').at.draft, 'ý hay'); await w.shut();
});

test('đóng card đang chạy: hủy ngay, câu chờ vào nháp, mở lại là "Đã dừng" không cờ; mã session tới muộn vẫn vào kho; mở lại ngay thì chờ tiến trình thoát', async () => {
  let late; const h = home(async function* (c) { if (c.text !== 'treo') return; yield init(c.sid); yield said(c.uuid, 'nửa'); yield chars('dở');
    await new Promise(r => c.options.abortController.signal.addEventListener('abort', r)); await new Promise(r => { late = r; }); throw new DOMException('Đã hủy', 'AbortError'); }), w = await h.open();
  await w.ask('treo'); await until(() => w.out.some(m => m.t === 'stream'), 'chữ'); await w.prompt('d1', 'câu chờ'); await w.close('d1'); assert.ok(h.calls[0].options.abortController.signal.aborted);
  let back = false; const p = w.reopen('d1').then(r => { back = r; }); await new Promise(r => setTimeout(r, 30)); assert.equal(back, false); late(); await p; assert.deepEqual(back, { ok: true });
  const { data, at } = w.card('d1'); assert.deepEqual([data.status, data.halted, data.queue, at.draft, data.turns.length], ['stopped', undefined, [], 'câu chờ', 1]);
  await w.prompt('d1', 'tiếp'); await w.status('d1', 'done'); assert.equal(h.calls[1].options.resume, h.calls[0].sid); await w.shut();
});

test('Xóa hẳn, Dọn hết; mục lạ: `closed-gone`, không đổi gì; hai lần mở lại chỉ một lần được', async () => {
  const h = home(), w = await h.open(); for (const t of ['a', 'b', 'c']) await w.ask(t); for (const id of ['d1', 'd2', 'd3']) { await w.status(id, 'done'); await w.close(id); }
  for (const item of ['d9', '', '__proto__', 1, {}, [], 'd1 ', null]) assert.equal((await w.reopen(item)).code, 'closed-gone', String(item));
  await w.forget('d9'); await w.forget({}); assert.deepEqual(w.closed().map(x => x.id), ['d3', 'd2', 'd1']);
  await w.forget('d2'); assert.deepEqual(w.closed().map(x => x.id), ['d3', 'd1']); await w.a.idle(); assert.deepEqual(h.kept().items.map(x => x.id), ['d3', 'd1']);
  assert.deepEqual((await Promise.all([w.reopen('d1'), w.reopen('d1')])).map(r => r.ok), [true, false]);
  await w.forget(null); assert.deepEqual(w.closed(), []); await w.a.idle(); assert.deepEqual([h.kept().items, h.doc().cards.map(c => c.id)], [[], ['d1']]); await w.shut();
});

test('xem một mục đã đóng: cả nhánh như lúc mở lại, gốc trước; hỏi hai lần như nhau; bàn, kho, file, Claude không bị đụng tới, không tin nào phát ra', async () => {
  const h = home(), w = await h.open(); await tree(w); await w.look({ d1: { x: 5, y: 6, draft: 'gõ dở' } }); await w.close('d1'); await w.a.idle();
  const disk = () => [h.file, h.box].map(f => [fs.readFileSync(f, 'utf8'), fs.statSync(f).mtimeMs]), was = disk(), calls = h.calls.length, list = w.closed(); w.out.length = 0;
  const a = await w.peek('d1'); assert.deepEqual([a.ok, a.cards.map(c => [c.id, c.parent])], [true, [['d1', undefined], ['d2', 'd1'], ['d3', 'd1']]]);
  assert.deepEqual(a.cards[0].turns.map(t => [t.text, t.body]), [['một', 'ok'], ['hai', 'ok']]); assert.ok(!/"(sid|lastUuid|from|base|draft)"/.test(JSON.stringify(a)));
  a.cards[0].turns.length = 0; const b = await w.peek('d1'); assert.deepEqual([b.cards[0].turns.length, await w.peek('d1')], [2, b], 'sửa bản đã nhận không đụng tới kho');
  await w.a.idle(); await new Promise(r => setTimeout(r, 80)); assert.deepEqual([w.out, h.calls.length, disk()], [[], calls, was]);
  await w.reopen('d1'); assert.deepEqual(w.out.filter(m => m.t === 'restore').map(m => ({ ...m.data, lowered: undefined })), b.cards.map(c => ({ ...c, lowered: undefined })), 'mở lại sau khi xem vẫn đủ');
  assert.deepEqual([list.map(x => x.id), w.closed()], [['d1'], []]); await w.shut();
});

test('xem mục không có: `closed-gone` như `reopen`, kể cả mục vừa mở lại (file bàn chưa ghi xong), vừa xóa hẳn, của tab khác; kho không đọc được thì từ chối, daemon còn sống', async t => {
  quiet(t); const h = home(); let w = await h.open(); for (const x of ['a', 'b', 'c']) await w.ask(x); for (const id of ['d1', 'd2', 'd3']) { await w.status(id, 'done'); await w.close(id); }
  for (const item of ['d9', 'claude-b-d1', '', '__proto__', 1, {}, [], 'd1 ', null, undefined]) assert.deepEqual(await w.peek(item), { ok: false, message: 'closed-gone', code: 'closed-gone' }, String(item));
  await w.forget('d2'); assert.equal((await w.peek('d2')).code, 'closed-gone'); await w.a.idle();
  await w.reopen('d1'); assert.equal((await w.peek('d1')).code, 'closed-gone'); assert.ok(h.kept().items.some(x => x.id === 'd1'), 'mục còn trong file kho: đúng là chưa ghi xong'); assert.equal((await w.peek('d3')).ok, true); await w.shut();
  fs.rmSync(h.box); fs.mkdirSync(h.box); w = await h.open(); assert.equal((await w.peek('d3')).code, 'closed-gone'); await w.ask('còn sống'); await until(() => h.calls.length === 4, 'lượt'); await w.shut();
});

test('xem nhánh rất lớn: cắt lịch sử cũ theo `trim`, câu hỏi và lượt cuối còn; cắt rồi mà vẫn quá lớn thì `closed-huge`, mục vẫn mở lại được', async () => {
  const turn = (id, n) => ({ id, text: 'hỏi ' + id, atts: [], logs: [], events: [], lists: [], state: 'done', body: 'x'.repeat(n) }), card = (id, turns, parent) => ({ id, type: 'work', status: 'done', turns, ...(parent && { parent }) });
  const at = 1, items = [{ id: 'd1', at, place: {}, cards: [card('d1', [turn('a', 9000), turn('b', 9000), turn('c', 100)]), card('d2', [turn('e', 50)], 'd1')] }, { id: 'd3', at, place: {}, cards: [card('d3', [turn('f', 50000)])] }];
  const d = disk({ 'closed-claude': { version: 1, items } }), s = d.open({ peekMax: 4000 }); await s.ready;
  const l = s.peek('d1'); assert.deepEqual(l.map(c => [c.id, c.trimmed, c.turns.map(x => [x.text, x.body?.length ?? null])]), [['d1', true, [['hỏi a', null], ['hỏi b', null], ['hỏi c', 100]]], ['d2', undefined, [['hỏi e', 50]]]]);
  assert.equal(s.peek('d3'), 'closed-huge'); assert.equal(s.reopen('d3', make, none).length, 1); assert.equal(s.reopen('d1', make, none)[0].data.turns[0].body.length, 9000, 'xem không cắt bản trong kho');
});

test('closed-texts: chữ để tìm của từng mục, đủ cả card con; không có mã session; mục mở lại hay xóa thì hết', async t => {
  quiet(t); const h = home(), text = async w => { const r = await w.s['closed-texts']({}); assert.equal(r.ok, true); return r.list; }; let w = await h.open();
  assert.deepEqual(await text(w), [], 'kho rỗng');
  await tree(w); await w.prompt('d2', 'chỉ card con có câu này'); await w.status('d2', 'done'); await w.s.idle(); await w.ask('riêng'); await w.status('d4', 'done'); await w.s.idle();
  await w.close('d1'); await w.close('d4'); const l = await text(w), of = id => l.find(x => x.id === id).texts;
  assert.deepEqual(l.map(x => x.id), w.closed().map(x => x.id)); assert.deepEqual(of('d4'), ['ok', 'riêng', 'ok'], 'mô tả, câu hỏi, câu trả lời');
  for (const s of ['một', 'hai', 'chỉ card con có câu này', 'D-1', 'Việc con']) assert.ok(of('d1').includes(s), s);
  assert.ok(!h.calls.some(c => JSON.stringify(l).includes(c.sid) || JSON.stringify(l).includes(c.uuid)), 'không có mã session, mã tin');
  await w.shut(); h.editBox(l => l.push({ id: 'd30' })); w = await h.open(); assert.deepEqual((await text(w)).map(x => x.id).sort(), ['d1', 'd4'], 'đọc từ file; mục không đọc được thì không có');
  await w.reopen('d1'); assert.deepEqual((await text(w)).map(x => x.id), ['d4']); await w.forget('d4'); assert.deepEqual(await text(w), []); await w.shut();
});

test('closed-texts: mỗi tab chỉ trả kho của mình', async () => {
  const cards = id => [{ id, type: 'work', status: 'done', turns: [{ id: 't', text: 'chữ của ' + id, state: 'done', atts: [], logs: [], events: [], lists: [] }] }], store = { read: async () => null, write: async () => {} };
  const [a, b] = [['closed-claude', /^d\d+$/, 'd1'], ['closed-claude-b', /^claude-b-d\d+$/, 'claude-b-d1']].map(([key, mine, id]) => { const c = createClosed({ store, key, mine }); c.put(id, cards(id), {}); return c; });
  assert.deepEqual([a.texts(), b.texts()], [[{ id: 'd1', texts: ['chữ của d1'] }], [{ id: 'claude-b-d1', texts: ['chữ của claude-b-d1'] }]]);
});

test('file kho hỏng, của bản mới hơn: để sang bên, kho trống, bàn còn nguyên, có mã; không đọc được thì không ghi đè', async t => {
  quiet(t);
  for (const [text, note, tail] of [['{hỏng', 'closed-corrupt', '.hong-'], ['{"version":99}', 'closed-newer', '.moi-']]) {
    const h = home(); let w = await h.open(); await w.ask('một'); await w.status('d1', 'done'); await w.shut(); fs.writeFileSync(h.box, text);
    w = await h.open(); assert.deepEqual([w.out.find(m => m.t === 'desk').note, w.out.find(m => m.t === 'closed').note, w.closed(), !!w.card('d1')], [null, note, [], true]); w.out.length = 0; await w.a.play(); assert.equal(w.out.find(m => m.t === 'closed').note, null, 'báo một lần'); assert.ok(fs.readdirSync(path.dirname(h.box)).some(f => f.startsWith('closed-claude.json' + tail)));
    assert.equal((await w.close('d1')).id, 'd1'); await w.shut(); assert.equal(h.kept().items.length, 1);
  }
  const h = home(); let w = await h.open(); await w.shut(); fs.mkdirSync(h.box); w = await h.open(); const say = () => w.out.findLast(m => m.t === 'closed' && 'note' in m).note; assert.equal(say(), 'closed-unread'); w.out.length = 0; await w.a.play(); assert.equal(say(), 'closed-unread', 'lần nối nào cũng báo');
  // kho không ghi được: không cho cất, card còn nguyên và hỏi tiếp được; nhánh trống thì vẫn bỏ được; id mới không đụng id trong file kho không đọc được
  await w.ask('x'); const id = w.out.findLast(m => m.t === 'root').id; assert.ok(Number(id.slice(1)) > 1e12); await w.status(id, 'done'); assert.deepEqual(await w.close(id), { ok: false, message: 'closed-shut', code: 'closed-shut' }); assert.deepEqual(w.closed(), []);
  await w.prompt(id, 'nữa'); await until(() => h.calls.length === 2, 'hỏi tiếp'); await w.s.idle(); await w.s.split({ card: id, turn: w.out.find(m => m.t === 'turn').id, items: [] }); assert.deepEqual(await w.close(w.out.findLast(m => m.t === 'child').id), { ok: true }); await w.shut(); assert.ok(fs.statSync(h.box).isDirectory()); assert.equal(h.doc().cards.length, 1);
});

test('mục trong file bị sửa: id lạ, card hỏng, gốc sai chỗ thì không hiện mà vẫn giữ trong file; quyền, thư mục, mã session kiểm như card của bàn; id mới không trùng', async t => {
  quiet(t); const h = home(); let w = await h.open(); fs.mkdirSync(path.join(h.dir, '.deskpocket', 'empty'), { recursive: true }); await w.ask('một', { folder: tmp() }); await w.status('d1', 'done'); await w.close('d1'); await w.shut();
  const good = h.kept().items[0], own = path.join(h.dir, '.deskpocket'), like = (id, f) => { const x = structuredClone(good); x.id = x.cards[0].id = id; f?.(x, x.cards[0]); return x; };
  const odd = [null, 7, { id: 'd30' }, like('claude-b-d5'), like('d31"'), like('d32', (x, c) => { c.turns = 'x'; }), like('d33', x => { x.id = 'd34'; }), like('d35', x => { x.at = '9'; }), like('d36', x => { x.cards.push({ ...x.cards[0], id: 'd37' }); }), like('d1')];
  h.editBox((l, d) => { d.items = [...['bypass', 'edits', 'lạ'].map((m, i) => like('d1' + i, (_, c) => { c.cfg.mode = m; })), like('d14', (_, c) => { c.cfg.folder = path.join(own, 'empty'); }), like('d15', (_, c) => { c.cfg.folder = '/không/có'; }), like('d16', (_, c) => { c.turns[0].sid = '--x'; }),
    like('d17', (x, c) => { c.parent = 'd17'; c.from = { card: 'd17', turn: c.turns[0].id }; c.base = { sid: '--x', lastUuid: 'y', tasks: [] }; x.place = { d17: { x: 'a' } }; }), good, ...odd]; });
  w = await h.open(); assert.deepEqual(w.closed().map(x => x.id).sort(), ['d1', 'd10', 'd11', 'd12', 'd14', 'd15', 'd16', 'd17']);
  for (const { id } of w.closed()) assert.deepEqual(await w.reopen(id), { ok: true }, id);
  for (const id of ['d10', 'd11', 'd12']) assert.deepEqual([w.card(id).data.cfg.mode, w.card(id).data.lowered], ['ask', true]);
  assert.deepEqual(['d14', 'd15', 'd16'].map(id => w.card(id).code), ['folder-own', 'folder-gone', undefined]); assert.equal((await w.prompt('d14', 'x')).code, 'folder-own');
  for (const id of ['d16', 'd17']) { await w.prompt(id, 'x'); await w.status(id, 'done'); } assert.deepEqual(h.calls.slice(-2).map(c => c.options.resume), [undefined, good.cards[0].turns[0].sid]);
  await w.ask('mới'); assert.equal(w.out.findLast(m => m.t === 'root').id, 'd38'); await w.shut(); assert.deepEqual(h.kept().items, JSON.parse(JSON.stringify(odd)));
  w = await h.open(); await w.forget(null); await w.shut(); assert.deepEqual(h.kept().items, [], 'Dọn hết bỏ cả mục không đọc được');
});

test('daemon chết giữa lúc đóng hay mở lại: card có ở cả hai file thì bản trên bàn thắng; file bàn hỏng thì id mới vẫn không trùng với kho', async t => {
  quiet(t); const h = home(); let w = await h.open(); await w.ask('một'); await w.status('d1', 'done'); await w.shut(); const desk = fs.readFileSync(h.file);
  w = await h.open(); await w.close('d1'); await w.shut(); const box = fs.readFileSync(h.box); fs.writeFileSync(h.file, desk);
  w = await h.open(); assert.deepEqual([w.closed(), !!w.card('d1')], [[], true]); await w.shut(); assert.deepEqual(h.kept().items, []);
  fs.writeFileSync(h.box, box); fs.writeFileSync(h.file, '{hỏng'); w = await h.open(); assert.equal(w.closed().length, 1); await w.ask('mới'); assert.equal(w.out.findLast(m => m.t === 'root').id, 'd2'); await w.shut();
});

test('không ghi được kho thì file bàn chưa bỏ nhánh vừa đóng; ghi lại được thì cả hai đúng', async t => {
  quiet(t); const disk = {}; let bad = true; const e = { turns: [], pending: new Map(), waiting: [], from: null, folder: false };
  const s = createSaved({ key: 'desk-claude', delay: 0, most: 5, store: { read: async () => ({ doc: null, note: null }), write: async (k, d) => { if (bad && k.startsWith('closed')) throw new Error('đầy'); disk[k] = JSON.parse(JSON.stringify(d)); } } });
  await s.ready; s.take({ t: 'root', id: 'd1', data: { type: 'work', title: 'x' } }, e); await s.flush(); assert.equal(s.close('d1'), 'd1'); await s.flush();
  assert.deepEqual([disk['desk-claude'].cards.length, disk['closed-claude']], [1, undefined]); bad = false; await until(() => !disk['desk-claude'].cards.length, 'tự ghi lại'); assert.equal(disk['closed-claude'].items.length, 1);
});

test('luật dọn: quá 30 ngày, quá 50 nhánh, quá cỡ thì bỏ cũ nhất trước; mục vừa cất luôn ở lại; dọn cả lúc nạp; kho rỗng vẫn là file hợp lệ', async () => {
  const DAY = 864e5; let now = 1e12, doc = null; const make = max => createClosed({ key: 'closed-claude', mine: /^d\d+$/, now: () => now, max, store: { read: async () => ({ doc, note: null }), write: async (_, d) => { doc = JSON.parse(JSON.stringify({ version: 1, ...d })); } } });
  const card = (id, title = '') => ({ id, type: 'work', status: 'done', turns: [], title }), ids = c => c.list().map(x => x.id);
  let c = make(); await c.ready; c.put('d1', [card('d1')], {}); now += 20 * DAY; c.put('d2', [card('d2')], {}); now += 10 * DAY; c.put('d3', [card('d3')], {}); assert.deepEqual(ids(c), ['d3', 'd2', 'd1'], 'đúng 30 ngày thì còn');
  now += 1; c.put('d4', [card('d4')], {}); assert.deepEqual(ids(c), ['d4', 'd3', 'd2']); await c.flush();
  now += 25 * DAY; c = make(); await c.ready; assert.deepEqual(ids(c), ['d4', 'd3', 'd2'], 'nạp thì không dọn theo tuổi'); now += 9999 * DAY; c = make(); await c.ready; await c.flush(); assert.deepEqual([ids(c), doc.items.length], [['d4', 'd3', 'd2'], 3], 'đồng hồ nhảy tới: kho còn nguyên');
  now -= 99999 * DAY; c = make(); await c.ready; assert.deepEqual([ids(c), c.list().every(x => x.at === now)], [['d4', 'd3', 'd2'], true], 'đồng hồ lùi'); now += 31 * DAY; c.put('d5', [card('d5')], {}); assert.deepEqual(ids(c), ['d5'], 'cất mục mới thì dọn theo tuổi'); c.drop(null);
  for (let i = 1; i <= 52; i++) { now++; c.put('d' + i, [card('d' + i)], {}); } assert.deepEqual([ids(c).length, ids(c)[0], ids(c).at(-1)], [50, 'd52', 'd3']);
  c = make(3000); doc = null; await c.ready; c.drop(null); for (const i of [1, 2, 3, 4]) { now++; c.put('d' + i, [card('d' + i, 'x'.repeat(800))], {}); } assert.deepEqual(ids(c), ['d4', 'd3', 'd2']);
  c.put('d5', [card('d5', 'x'.repeat(9000))], {}); assert.deepEqual(ids(c), ['d5']); c.put('d6', [card('d6')], {}); assert.deepEqual(ids(c), ['d6']);
  doc = { version: 1, items: [{ id: 'd7', at: now + 999 * DAY, place: {}, cards: [card('d7')] }] }; c = make(); await c.ready; assert.equal(c.list()[0].at, now, 'giờ ở tương lai không sống mãi');
});

test('đóng tab tài khoản rồi mở lại: bàn và kho đều về', async () => {
  const h = home(), w = await h.open(); fs.mkdirSync(path.join(h.dir, '.claude-b')); await w.a.handle['acct-add']({ inst: 'claude-b' }); const s = w.a.of('claude-b');
  for (const text of ['một', 'hai']) await s.ask({ text, cfg: CFG, msg: randomUUID() }); await until(() => w.patch('claude-b-d2').status === 'done' && w.patch('claude-b-d1').status === 'done', 'xong'); await s.close({ card: 'claude-b-d1' }); await s.idle();
  assert.equal((await w.a.handle['acct-remove']({ acct: 'claude-b' })).ok, true); w.out.length = 0; await w.a.handle['acct-add']({ inst: 'claude-b' }); await until(() => w.out.some(m => m.t === 'closed'), 'kho');
  assert.deepEqual([w.closed().map(x => x.id), !!w.card('claude-b-d2')], [['claude-b-d1'], true]); await w.shut();
});

/* ---------- chết giữa hai lần ghi: card luôn nằm ở ít nhất một file ---------- */
/** Kho trong bộ nhớ, ghi lại ảnh cả hai file sau mỗi lần ghi. `o.bad(khóa)`: lần ghi này hỏng. */
function disk(start = {}, o = {}) {
  const files = structuredClone(start), shots = [];
  const store = { read: async k => { if (o.unread === k) throw new Error('đọc'); return { doc: files[k] ? structuredClone(files[k]) : null, note: null }; }, write: async (k, d) => { if (o.bad?.(k)) throw new Error('đầy'); files[k] = JSON.parse(JSON.stringify({ version: 1, ...d })); shots.push(structuredClone(files)); } };
  return { files, shots, o, open: (more = {}) => createSaved({ key: 'desk-claude', delay: 0, most: 5, store, ...more }) };
}
const live = () => ({ turns: [], pending: new Map(), waiting: [], from: null, folder: false, model: '', effort: '', mode: 'ask' }), make = () => live(), none = () => null;
const add = (s, id, parent) => s.take({ t: parent ? 'child' : 'root', id, parent, data: { type: 'work', title: id } }, live());
const at = f => [f['desk-claude']?.cards.map(c => c.id) ?? [], f['closed-claude']?.items.flatMap(x => x.cards.map(c => c.id)) ?? []];
/** Mở lại daemon từ một ảnh: mỗi card phải thấy được đúng một lần, trên bàn hoặc trong kho. */
async function whole(shot, ids, what) {
  const s = disk(shot).open(); await s.ready; const got = [...s.play().filter(m => m.t === 'restore').map(m => m.id), ...s.closed().flatMap(x => s.inside(x.id))];
  assert.deepEqual(got.sort(), [...ids].sort(), what + ' ' + JSON.stringify(at(shot)));
}

test('daemon chết sau bất kỳ lần ghi nào khi đóng, mở lại, Hoàn tác ngay, đóng A cùng lúc mở lại B, đóng lại một phần nhánh vừa mở: không mất card nào', async () => {
  const start = async () => { const d = disk(), s = d.open(); await s.ready; for (const [id, p] of [['d1'], ['d2', 'd1'], ['d3', 'd2'], ['d4']]) add(s, id, p); s.close('d4'); await s.flush(); d.shots.length = 0; return { d, s }; };
  const runs = {
    'đóng': s => { s.close('d1'); }, 'mở lại': s => { s.reopen('d4', make, none); }, 'Hoàn tác ngay': s => { s.close('d1'); s.reopen('d1', make, none); }, 'đóng A, mở lại B': s => { s.close('d1'); s.reopen('d4', make, none); }, 'mở lại B, đóng A': s => { s.reopen('d4', make, none); s.close('d1'); },
    'mở lại rồi đóng lại': s => { s.reopen('d4', make, none); s.close('d4'); },
    'mở lại rồi đóng một phần': async s => { s.close('d1'); await s.flush(); s.reopen('d1', make, none); s.close('d2'); await s.flush(); s.reopen('d2', make, none); s.close('d3'); },
    'mở lại giữa lúc đang ghi': async s => { s.close('d1'); const p = s.flush(); await Promise.resolve(); s.reopen('d1', make, none); s.reopen('d4', make, none); await p; },
  };
  for (const [what, run] of Object.entries(runs)) {
    const { d, s } = await start(); await run(s); await s.flush(); await s.flush(); assert.ok(d.shots.length);
    for (const shot of d.shots) await whole(shot, ['d1', 'd2', 'd3', 'd4'], what);
    const [desk, box] = at(d.files); assert.deepEqual(desk.filter(id => box.includes(id)), [], what + ': xong thì mỗi card ở đúng một file');
  }
});

test('file bàn không ghi được: mở lại xong mục vẫn nằm trong file kho; ghi lại được thì mới rời', async t => {
  quiet(t); const d = disk(); let s = d.open(); await s.ready; add(s, 'd1'); s.close('d1'); await s.flush();
  let full = true; d.o.bad = k => full && k === 'desk-claude'; s.reopen('d1', make, none); await s.flush(); assert.deepEqual([s.closed(), at(d.files)[1]], [[], ['d1']]); s.forget(null); await s.flush(); assert.deepEqual(at(d.files)[1], ['d1'], 'Dọn hết không đụng mục đang về');
  full = false; await until(() => !at(d.files)[1].length, 'tự ghi lại'); assert.deepEqual(at(d.files), [['d1'], []]);
  s.close('d1'); await s.flush(); d.o.unread = 'desk-claude'; s = d.open(); await s.ready; assert.equal(s.reopen('d1', make, none).length, 1); add(s, 'd2'); s.close('d2'); await s.flush(); assert.deepEqual(at(d.files), [[], ['d2', 'd1']], 'bàn không đọc được: mục ở lại');
  assert.ok(s.top() > 1e12); d.o.unread = null; s = d.open(); await s.ready; assert.deepEqual(s.closed().map(x => x.id).sort(), ['d1', 'd2']);
});

test('mở lại mà dựng card hỏng giữa chừng: mục còn nguyên, bàn không có card nửa vời; hết hỏng thì mở được', async t => {
  quiet(t); const d = disk(), s = d.open(); await s.ready; add(s, 'd1'); add(s, 'd2', 'd1'); s.look({ cards: { d1: { x: 1 } }, notes: [] }); s.close('d1'); await s.flush(); const was = structuredClone(d.files);
  let k = 0; assert.throws(() => s.reopen('d1', () => { if (k++) throw new Error('hỏng'); return live(); }, none), /hỏng/); await s.flush(); assert.deepEqual([d.files, s.closed().length, s.play().filter(m => m.t === 'restore')], [was, 1, []]);
  assert.deepEqual(s.reopen('d1', make, none).map(m => [m.id, m.at]), [['d1', { x: 1 }], ['d2', {}]]);
});

test('không cất được thì card ở lại bàn: có card không gói được, nhánh lớn hơn file kho', async t => {
  quiet(t); const d = disk(), s = d.open({ mostClosed: 4000 }); await s.ready; add(s, 'd1'); add(s, 'd2', 'd1'); assert.equal(s.bar('d1'), null); assert.equal(s.bar('d9'), null);
  for (const id of ['d1', 'd2']) { const bad = d.open(); await bad.ready; add(bad, 'd1'); add(bad, 'd2', 'd1'); bad.take({ t: 'update', card: id, patch: { summary: 1n } }); assert.equal(bad.bar('d1'), 'closed-stuck', id); }
  s.take({ t: 'update', card: 'd2', patch: { summary: 'x'.repeat(5000) } }); assert.deepEqual([s.bar('d1'), s.bar('d2')], ['closed-big', 'closed-big']);
  const h = home(), w = await h.open({ saveOpts: { mostClosed: 10 } }); await w.ask('một'); await w.status('d1', 'done'); assert.equal((await w.close('d1')).code, 'closed-big'); await w.prompt('d1', 'hai'); await until(() => h.calls.length === 2, 'vẫn hỏi được'); await w.shut(); assert.equal(h.doc().cards.length, 1);
});

test('card đã nén: đóng, tắt, mở lại rồi hỏi tiếp vẫn resume, không fork; dòng "đã nén" còn đó', async () => {
  const h = home(async function* (c) { if (c.text !== '/compact') return; yield init(c.sid); yield { type: 'system', subtype: 'status', status: null, compact_result: 'success' };
    yield { ...ok, result: '', local_command: 'compact', user_message_uuid: turn }; return true; });
  let turn, w = await h.open(); await w.ask('một'); await w.status('d1', 'done'); await w.s.idle();
  turn = randomUUID(); await w.s.prompt({ card: 'd1', text: '/compact', cfg: CFG, msg: turn }); await until(() => w.out.some(m => m.t === 'compact'), 'nén'); await w.s.idle();
  await w.close('d1'); await w.shut(); w = await h.open(); await w.reopen('d1');
  const t = w.card('d1').data.turns.at(-1); assert.deepEqual([t.state, t.body, t.events], ['done', '', [{ k: 'compact', state: 'done', auto: false, at: 0 }]]);
  await w.prompt('d1', 'hai'); await w.status('d1', 'done'); assert.deepEqual(sent(h.calls[2]), ['hai', h.calls[0].sid, undefined, undefined]); await w.shut();
});
