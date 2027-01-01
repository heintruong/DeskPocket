// Chip cấu hình của card sống qua lần tải lại trang: từng dòng của bảng trong docs/plans/2026-12-30-luu-chip-card.md.
// `createAccounts` thật, `query` giả, thư mục nhà tạm. Không gọi Claude thật, không đụng ~/.claude* hay ~/.deskpocket.
import '../../scripts/fake-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createAccounts } from '../accounts.js';

process.setMaxListeners(0);
const CFG = { model: 'opus', mode: 'ask', effort: 'low', folder: null }, WIDE = { ...CFG, mode: 'bypass' }, PICKED = { ...CFG, model: 'sonnet', effort: 'high' };
const until = async (f, what) => { const end = Date.now() + 3000; while (!f()) { assert.ok(Date.now() < end, 'chờ mãi không thấy: ' + what); await new Promise(r => setTimeout(r, 2)); } };
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const tmp = () => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'dp-pick-'))); dirs.push(d); return d; };

/** Một thư mục nhà qua nhiều lần chạy daemon. Câu "treo" chờ tới khi `go()` (rồi hỏi quyền chạy lệnh nếu `cmd`), câu "kế" trình kế hoạch. */
function home() {
  const dir = tmp(), set = [], calls = [];
  let go = () => {};
  const query = ({ prompt, options }) => {
    if (!options.tools.length) return { accountInfo: async () => ({}), supportedModels: async () => [{ value: 'opus', displayName: 'Opus' }, { value: 'sonnet', displayName: 'Sonnet' }] };
    const call = { options, asked: null }; calls.push(call);
    const it = (async function* () {
      const inbox = prompt[Symbol.asyncIterator](), sid = options.resume ?? randomUUID(), one = async function* (m) {
        const text = m.message.content;
        if (text.includes('treo')) {
          await new Promise((ok, no) => { go = ok; options.abortController.signal.addEventListener('abort', () => no(new DOMException('Đã hủy', 'AbortError'))); });
          call.asked = await options.canUseTool('Bash', { command: 'rm a' }, { signal: options.abortController.signal, toolUseID: 't1' });
        }
        if (text.includes('kế')) await options.canUseTool('ExitPlanMode', { plan: '# K' }, { signal: options.abortController.signal, toolUseID: 't2' });
        yield { type: 'assistant', parent_tool_use_id: null, uuid: randomUUID(), message: { content: [{ type: 'text', text: 'ừ' }] } };
        yield { type: 'result', subtype: 'success', is_error: false, result: 'ừ' };
      };
      const { value } = await inbox.next(); yield { type: 'system', subtype: 'init', session_id: sid };
      yield* one(value);
      for (let m; !(m = await inbox.next()).done;) { yield { ...m.value, isReplay: true }; yield* one(m.value); }
    })();
    return Object.assign(it, { interrupt: async () => {}, getContextUsage: async () => ({ percentage: 7 }),
      setPermissionMode: async m => { set.push(m); return { mode: m }; }, setModel: async m => { set.push(m); }, applyFlagSettings: async m => { set.push(m); } });
  };
  const open = async () => {
    const out = [], a = createAccounts({ home: dir, query, spawn() { throw new Error('không được chạy'); }, claude: '/claude', stopMs: 20, emit: m => out.push(m) }), s = a.of('claude');
    await a.play();
    const w = { a, s, out, ask: (text, cfg = CFG) => s.ask({ text, cfg, msg: randomUUID() }), prompt: (card, text, cfg = CFG) => s.prompt({ card, text, cfg, msg: randomUUID() }), pick: (card, cfg) => s.pick({ card, cfg }),
      status: (id, st) => until(() => out.findLast(m => m.t === 'update' && m.card === id && m.patch.status)?.patch.status === st, `${id} ${st}`),
      /** Tải lại trang → `data` của card trên trang mới. */
      async reload(id = 'd1') { a.disconnectAll(); await a.idle(); out.length = 0; await a.play(); return out.find(m => m.t === 'restore' && m.id === id)?.data; },
      async shut() { a.disconnectAll(); await a.idle(); } };
    return w;
  };
  return { dir, open, set, calls, go: () => go() };
}
/** Bàn có card `d1` vừa chạy xong một lượt bằng `cfg`. */
async function ran(cfg) { const h = home(), w = await h.open(); assert.deepEqual(await w.ask('một', cfg), { ok: true }); await w.status('d1', 'done'); await w.a.idle(); return { h, w }; }
const OK = { ok: true };

test('1, 5, 6: hạ quyền trên chip rồi tải lại trang thì giữ mức mới, không gì tự chạy; lần cuối thắng; gửi câu thì theo câu', async () => {
  const { h, w } = await ran(WIDE);
  assert.deepEqual(await w.pick('d1', PICKED), OK); assert.deepEqual([(await w.reload()).cfg, h.calls.length], [PICKED, 1]);
  for (const mode of ['edits', 'bypass', 'plan', 'edits']) await w.pick('d1', { ...CFG, mode });
  assert.deepEqual((await w.reload()).cfg, { ...CFG, mode: 'edits' });
  await w.prompt('d1', 'hai', PICKED); await w.status('d1', 'done'); await w.a.idle(); assert.deepEqual((await w.reload()).cfg, PICKED); await w.shut();
});

test('2, 3: đổi chip khi card đang chạy không đụng tới lần đang chạy, cả nới lẫn siết', async () => {
  for (const [from, to, asks] of [['ask', 'bypass', true], ['bypass', 'ask', false]]) {
    const h = home(), w = await h.open(); await w.ask('treo', { ...CFG, mode: from }); await until(() => w.out.some(m => m.t === 'turn'), 'lượt'); await new Promise(r => setTimeout(r, 20));
    assert.deepEqual(await w.pick('d1', { ...PICKED, mode: to }), OK); h.go();
    if (asks) { await until(() => w.out.some(m => m.t === 'ask'), 'vẫn phải hỏi'); await w.s.answer({ ask: w.out.find(m => m.t === 'ask').ask, value: true }); }
    await w.status('d1', 'done'); await w.a.idle();
    assert.deepEqual([w.out.some(m => m.t === 'ask'), h.set], [asks, []], from);
    assert.deepEqual((await w.reload()).cfg, { ...PICKED, mode: to }); await w.shut();
  }
});

test('4: câu đang chờ giữ cấu hình của nó, bản lưu giữ chip vừa đổi sau đó', async () => {
  const h = home(), w = await h.open(); await w.ask('treo', WIDE); await until(() => w.out.some(m => m.t === 'turn'), 'lượt'); await new Promise(r => setTimeout(r, 20));
  await w.prompt('d1', 'chờ', { ...WIDE, model: 'sonnet' }); await w.pick('d1', { ...CFG, effort: 'max' }); h.go();
  await until(() => w.out.filter(m => m.t === 'turn').length === 2, 'câu chờ'); await w.status('d1', 'done'); await w.a.idle();
  assert.deepEqual([h.set, (await w.reload()).cfg], [['sonnet'], { ...CFG, effort: 'max' }]); await w.shut();
});

test('7: card không có, đã đóng, của tab khác: từ chối, không bản lưu nào đổi', async () => {
  const { h, w } = await ran(WIDE); await w.ask('hai', WIDE); await w.status('d2', 'done'); await w.a.idle(); await w.s.close({ card: 'd2' }); await w.shut();
  const dir = path.join(h.dir, '.deskpocket'), files = () => fs.readdirSync(dir).filter(f => /^(desk|closed)-/.test(f)).map(f => fs.readFileSync(path.join(dir, f), 'utf8')), was = files();
  for (const id of ['d9', 'd2', 'claude-a-d1', '__proto__', null]) { const r = await w.pick(id, CFG); assert.deepEqual([r.ok, typeof r.message], [false, 'string'], String(id)); }
  await w.shut(); assert.deepEqual(files(), was);
});

test('8, 9: `cfg` sai bị từ chối và không lưu gì; thư mục luôn là của card', async () => {
  const { w } = await ran(WIDE);
  for (const cfg of [undefined, null, 'ask', 7, [], { ...CFG, mode: 'lạ' }, { ...CFG, mode: '__proto__' }, { ...CFG, model: 'lạ' }, { ...CFG, effort: 'lạ' }]) assert.equal((await w.pick('d1', cfg)).ok, false, JSON.stringify(cfg));
  assert.deepEqual(await w.pick('d1', {}), OK); assert.deepEqual((await w.reload()).cfg, WIDE);
  assert.deepEqual(await w.pick('d1', { effort: 'max' }), OK); assert.deepEqual((await w.reload()).cfg, { ...WIDE, effort: 'max' }, 'trang chỉ gửi phần vừa đổi');
  for (const folder of ['/nơi khác', 7, undefined]) assert.deepEqual(await w.pick('d1', { ...CFG, folder, files: ['@x'] }), OK);
  assert.deepEqual((await w.reload()).cfg, CFG); await w.shut();
  const h = home(), work = tmp(), x = await h.open(); await x.ask('một', { ...WIDE, folder: work }); await x.status('d1', 'done'); await x.a.idle();
  await x.pick('d1', { ...CFG, folder: null }); const { cfg } = await x.reload(); assert.deepEqual(cfg, { ...CFG, folder: work });
  await x.prompt('d1', 'hai', cfg); await x.status('d1', 'done'); assert.equal(h.calls.at(-1).options.cwd, work); await x.shut();
});

test('10, 11: card con chưa chạy cũng nhớ chip của nó; con lấy mức đang hiện của cha', async () => {
  const { w } = await ran(WIDE), turn = w.out.find(m => m.t === 'turn').id, split = () => w.s.split({ card: 'd1', turn, items: [] });
  await split(); await w.pick('d2', PICKED);
  assert.deepEqual([(await w.reload('d2')).cfg, (await w.reload('d1')).cfg], [PICKED, WIDE]);
  await w.pick('d1', CFG); await split(); assert.deepEqual((await w.reload('d3')).cfg, CFG); await w.shut();
});

test('12, 13: khởi động lại daemon thì luật hạ quyền vẫn thắng mức vừa chọn', async () => {
  for (const [mode, want] of [['bypass', ['ask', true]], ['edits', ['ask', true]], ['plan', ['plan', false]], ['ask', ['ask', false]]]) {
    const { h, w } = await ran(CFG); await w.pick('d1', { ...PICKED, mode }); await w.shut();
    const x = await h.open(), { cfg, lowered } = x.out.find(m => m.t === 'restore').data;
    assert.deepEqual([cfg.mode, !!lowered, cfg.model, cfg.effort], [...want, 'sonnet', 'high'], mode); await x.shut();
  }
});

test('14, 15: chọn lại chế độ thì lời báo hạ quyền mất hẳn, chỉ đổi model thì còn', async () => {
  const { h, w } = await ran(WIDE); await w.shut(); const x = await h.open();
  await x.pick('d1', PICKED); assert.equal((await x.reload()).lowered, true);
  await x.pick('d1', { ...PICKED, mode: 'edits' }); const d = await x.reload(); assert.deepEqual([d.lowered, d.cfg.mode], [undefined, 'edits']); await x.shut();
});

test('16: duyệt kế hoạch đổi chế độ thì bản lưu đổi theo chip', async () => {
  for (const mode of ['edits', 'ask']) {
    const h = home(), w = await h.open(); await w.ask('kế', { ...CFG, mode: 'plan' }); await until(() => w.out.some(m => m.t === 'ask'), 'kế hoạch');
    await w.s.answer({ ask: w.out.find(m => m.t === 'ask').ask, value: { ok: true, mode } }); await w.status('d1', 'done'); await w.a.idle();
    assert.deepEqual((await w.reload()).cfg, { ...CFG, mode }); await w.shut();
  }
});

test('17: đóng rồi mở lại từ "Đã đóng": mức vừa chọn, qua luật hạ quyền', async () => {
  for (const [mode, want] of [['plan', 'plan'], ['bypass', 'ask']]) {
    const { w } = await ran(CFG); await w.pick('d1', { ...PICKED, mode }); const { id } = await w.s.close({ card: 'd1' }); w.out.length = 0;
    assert.deepEqual(await w.s.reopen({ item: id }), OK); const { cfg } = w.out.find(m => m.t === 'restore').data; assert.deepEqual([cfg.mode, cfg.model], [want, 'sonnet']); await w.shut();
  }
});

test('21: card ở bản riêng đổi chip như card thường; thư mục vẫn là bản riêng', async () => {
  const h = home(), repo = tmp(), git = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
  fs.writeFileSync(path.join(repo, 'a.txt'), 'một'); git('init', '-q'); git('add', '-A'); git('-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '-qm', 'x');
  const w = await h.open(); assert.deepEqual(await w.ask('một', { ...WIDE, folder: repo, apart: true }), OK); await w.status('d1', 'done'); await w.a.idle();
  const { apart, folder } = (m => ({ apart: m.data.apart, folder: m.cfg.folder }))(w.out.find(m => m.t === 'root')), want = { ...PICKED, folder };
  assert.ok(folder !== repo && apart.from === repo, folder);
  for (const other of [repo, null, '/nơi khác']) assert.deepEqual(await w.pick('d1', { ...PICKED, folder: other, apart: false }), OK);
  const d = await w.reload(); assert.deepEqual([d.cfg, d.apart, h.calls.length], [want, apart, 1]);
  await w.prompt('d1', 'hai', d.cfg); await w.status('d1', 'done'); await w.a.idle(); assert.equal(h.calls.at(-1).options.cwd, folder);
  await w.pick('d1', { ...PICKED, mode: 'bypass' }); await w.shut();
  const x = await h.open(), r = x.out.find(m => m.t === 'restore').data; assert.deepEqual([r.cfg, r.apart, r.lowered], [want, apart, true]); await x.shut();
});
