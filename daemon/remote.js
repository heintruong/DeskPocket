// @ts-check
// Kết nối từ thiết bị khác: dò mạng, công tắc, các cửa của cổng từ xa, ghép và gỡ thiết bị. Không biết HTTP: daemon/server.js đưa vào hàm nghe.
// Luật: docs/ARCHITECTURE.md mục 7 điểm 22, bảng đầy đủ ở docs/plans/2026-12-29-dien-thoai.md phần C.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import os from 'node:os';
import { MAX_DEVICES } from '../src/wire.js';
import { oneLine } from './blobs.js';

const CODE_LIFE = 5 * 60_000, DEVICE_LIFE = 90 * 86_400_000; // ms
export const DEVICE_AGE = DEVICE_LIFE / 1000; // giây, cho `Max-Age` của cookie `dpd`

/** @param {string} s */
const sha = (s) => createHash('sha256').update(s).digest('hex');
/** Hai mã băm hex cùng độ dài. @param {string} a @param {string} b */
const same = (a, b) => timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));

/**
 * Các mạng IPv4 của máy mà thiết bị khác có thể gọi tới. Chỉ `private` (đã mã hóa) là chọn được.
 * ponytail: chỉ nhận ra Tailscale, qua dải `100.64.0.0/10` của nó. Nhà mạng cũng có thể cấp dải này (CGNAT) thẳng cho máy: khi đó mạng ấy bị ghi nhầm là đã mã hóa.
 * Mạng riêng khác (ZeroTier, WireGuard tự dựng) thì ghi `lan`. Cần chắc hơn thì hỏi chính chương trình của mạng đó.
 * @param {NodeJS.Dict<{address: string, family: string, internal: boolean}[]>} ifaces kết quả của `os.networkInterfaces()`
 * @returns {{addr: string, name: string, kind: 'private'|'lan'}[]}
 */
export function netsOf(ifaces) {
  return Object.entries(ifaces).flatMap(([name, list]) => (list ?? []).filter((x) => x.family === 'IPv4' && !x.internal && !x.address.startsWith('169.254.')).map((x) => {
    const [a, b] = x.address.split('.').map(Number), tail = a === 100 && b >= 64 && b < 128;
    return { addr: x.address, name: tail ? 'Tailscale' : name, kind: /** @type {'private'|'lan'} */ (tail ? 'private' : 'lan') };
  }));
}

/** Địa chỉ HTTPS người dùng khai → dạng chuẩn, không `/` cuối; null nếu không nhận. @param {unknown} s */
export function httpsOf(s) {
  if (typeof s !== 'string' || s.length > 253 || /[?#@\\\s]/.test(s)) return null;
  let u;
  try { u = new URL(s); } catch { return null; }
  // xét `hostname` sau khi đã chuẩn hóa: `0x7f.1` cũng là 127.0.0.1. IPv6 thì chưa nhận
  return u.protocol !== 'https:' || u.pathname !== '/' || /^(.+\.)?localhost\.?$|^127\.|^0\.|^\[/.test(u.hostname) ? null : u.origin;
}

/** Tên thiết bị do trang ghép đoán, là chữ của người ngoài. @param {unknown} s */
export const deviceName = (s) => [...oneLine(typeof s === 'string' ? s : '')].slice(0, 40).join('').trim() || 'Thiết bị';

/**
 * @typedef {{id: string, name: string, hash: string, at: number, seen: number}} Device `hash`: SHA-256 của khóa; khóa chỉ nằm ở thiết bị · `at`: lúc ghép · `seen`: lần cuối nối vào
 * @typedef {{ok: boolean, code?: string, message?: string, list?: any[], url?: string, until?: number}} Reply
 */
/** @param {any} d @returns {d is Device} */
const isDevice = (d) => typeof d?.id === 'string' && !!d.id && typeof d.name === 'string' && typeof d.hash === 'string' && /^[0-9a-f]{64}$/.test(d.hash) && Number.isFinite(d.at) && Number.isFinite(d.seen);
/** @param {string} code @returns {Reply} */
const no = (code) => ({ ok: false, code, message: code });

/**
 * @param {{store: {read: Function, write: Function}, port: number, emit: (msg: any) => void, link: (on: boolean) => void,
 *   listen: (url: string, host: string) => Promise<() => Promise<void>>, nets?: () => ReturnType<typeof netsOf>, now?: () => number, every?: number}} o
 * `listen`: mở một cửa ở `host`:<cổng từ xa> cho địa chỉ `url`, trả hàm đóng cửa và mọi kết nối của nó · `link`: công tắc đang bật hay tắt · `every`: nhịp xem lại mạng, ms
 */
export function createRemote({ store, port, emit, link, listen, nets = () => netsOf(os.networkInterfaces()), now = Date.now, every = 30_000 }) {
  let on = false, shut = false, state = 'off';
  /** @type {string|null} */ let addr = null;
  /** @type {string|null} */ let https = null;
  /** @type {Device[]} */ let devices = [];
  /** Mã ghép đang sống, nhiều nhất một. @type {{hash: string, until: number}|null} */ let code = null;
  /** Các cửa đang mở: địa chỉ thiết bị gõ → hàm đóng. @type {Map<string, () => Promise<void>>} */ const doors = new Map();
  /** Yêu cầu đang chạy của các thiết bị; `live`: là `/events`. @type {Map<import('node:http').ServerResponse, {id: string, live: boolean}>} */ const held = new Map();
  /** @type {Promise<any>} */ let turn = Promise.resolve(); // đổi công tắc và xem lại mạng: từng việc một
  /** @template T @param {() => Promise<T>} f @returns {Promise<T>} */
  const queue = (f) => (turn = turn.then(f, f));

  const direct = () => addr && `http://${addr}:${port}`;
  const live = (/** @type {string} */ id) => [...held.values()].some((h) => h.id === id && h.live);
  const view = () => ({ t: 'remote', on, addr, https, port, state, devices: devices.map(({ hash, ...d }) => ({ ...d, live: live(d.id) })) });
  const tell = () => emit(view());
  /** Quá 90 ngày thì thôi: `Max-Age` của cookie chỉ là lời dặn cho trình duyệt. */
  const fresh = () => (devices = devices.filter((d) => now() - d.at < DEVICE_LIFE));
  /** @returns {Promise<Reply>} */
  const save = async () => {
    try { if (shut) throw new Error('remote.json không đọc được nên không ghi đè'); await store.write('remote', { on, addr, https, devices }); return { ok: true }; }
    catch (e) { console.error('Chưa lưu được cài đặt Kết nối:', /** @type {any} */ (e).code ?? /** @type {any} */ (e).message); return no('remote-save'); }
  };

  /** Mở, đóng cửa cho khớp với công tắc. Địa chỉ mạng phải đang có trên máy và là mạng riêng: xét ở đây nên file lưu bị sửa cũng không mở được cửa ở mạng khác. */
  async function sync() {
    const there = !!addr && nets().some((n) => n.addr === addr && n.kind === 'private');
    /** @type {[string, string][]} */ const want = [];
    if (on && addr && there) want.push([/** @type {string} */ (direct()), addr]);
    if (on && https) want.push([https, '127.0.0.1']);
    let next = !on ? 'off' : addr && !there ? 'net-gone' : 'on';
    for (const [url, close] of doors) if (!want.some((w) => w[0] === url)) { doors.delete(url); await close(); }
    for (const [url, host] of want) if (!doors.has(url)) {
      try { doors.set(url, await listen(url, host)); } catch (e) { next = /** @type {any} */ (e).code === 'EADDRNOTAVAIL' ? 'net-gone' : 'port-busy'; }
    }
    state = next;
  }
  const again = setInterval(() => { if (on) queue(async () => { const was = state; await sync(); if (state !== was) tell(); }); }, every);
  again.unref();

  /** @param {any} m @returns {Promise<Reply>} */
  const set = (m) => queue(async () => {
    const was = { on, addr, https };
    if (m.on === false) on = false; // địa chỉ và thiết bị thì giữ, để bật lại là dùng tiếp
    else {
      const a = m.addr ?? null, net = nets().find((n) => n.addr === a), h = m.https == null ? null : httpsOf(m.https);
      if (m.on !== true || (a !== null && !net) || (m.https != null && !h) || (!a && !h)) return no('remote-bad');
      if (net?.kind === 'lan') return no('remote-plain');
      on = true; addr = a; https = h;
    }
    await sync();
    if (on && state !== 'on') { // không mở được: về lại như trước
      const why = state === 'net-gone' ? 'remote-bad' : 'remote-port';
      ({ on, addr, https } = was); await sync(); tell();
      return no(why);
    }
    code = null; // đường dẫn đã đưa có thể mang địa chỉ cũ
    link(on); tell();
    return save();
  });
  /** @returns {Reply} */
  function pair() {
    const base = https ?? direct();
    if (!on || !base || !doors.has(base)) return no('remote-off');
    if (fresh().length >= MAX_DEVICES) return no('remote-full');
    const raw = randomBytes(16).toString('base64url');
    code = { hash: sha(raw), until: now() + CODE_LIFE };
    return { ok: true, url: `${base}/#${raw}`, until: code.until };
  }

  return {
    view, set, pair,
    /** Tin từ trang ở cổng chính. @type {Record<string, (m: any) => Promise<Reply>>} */
    handle: {
      'remote-nets': async () => ({ ok: true, list: nets() }),
      'remote-set': set,
      'remote-pair': async () => pair(),
      'remote-drop': async (m) => {
        devices = devices.filter((d) => d.id !== m.device);
        for (const [res, h] of held) if (h.id === m.device) res.destroy(); // cả yêu cầu đang gửi dở: qua cửa rồi mới bị gỡ thì cũng không được làm tiếp
        tell();
        return save();
      },
    },
    /** Đổi mã ghép lấy khóa thiết bị; null khi mã sai, hết hạn, đã dùng. @param {unknown} raw @param {unknown} name */
    claim(raw, name) {
      if (typeof raw !== 'string' || !code || now() >= code.until || !same(code.hash, sha(raw))) return null;
      code = null;
      const key = randomBytes(32).toString('hex');
      devices.push({ id: randomUUID(), name: deviceName(name), hash: sha(key), at: now(), seen: now() });
      tell(); save();
      return key;
    },
    /** Thiết bị giữ khóa trong cookie `dpd`, null khi không có, sai, đã gỡ hoặc quá hạn. @param {string} [cookie] header `Cookie` */
    device(cookie) {
      const key = /(?:^|;\s*)dpd=([^;]*)/.exec(cookie ?? '')?.[1];
      if (!key) return null;
      const hash = sha(key);
      return fresh().find((d) => same(d.hash, hash)) ?? null;
    },
    /** Một yêu cầu của thiết bị `d` bắt đầu chạy; gỡ thiết bị thì nó bị cắt. @param {Device} d @param {import('node:http').ServerResponse} res @param {boolean} isLive là `/events` */
    hold(d, res, isLive) {
      held.set(res, { id: d.id, live: isLive });
      const mark = () => { d.seen = now(); tell(); save(); };
      res.on('close', () => { held.delete(res); if (isLive && devices.includes(d)) mark(); });
      if (isLive) mark();
    },
    /** Đọc file lưu rồi mở lại như lần trước. File hỏng hay dòng sai kiểu thì bỏ: mất thiết bị chỉ là phải ghép lại. */
    start: () => queue(async () => {
      const { doc } = await store.read('remote').catch(() => { shut = true; return { doc: null }; });
      devices = (Array.isArray(doc?.devices) ? doc.devices : []).filter(isDevice).slice(0, MAX_DEVICES).map((/** @type {Device} */ d) => ({ id: d.id, name: deviceName(d.name), hash: d.hash, at: d.at, seen: d.seen }));
      addr = typeof doc?.addr === 'string' ? doc.addr : null;
      https = httpsOf(doc?.https);
      on = doc?.on === true && !!(addr || https);
      link(on);
      await sync(); tell();
    }),
    stop: () => { clearInterval(again); return queue(async () => { for (const close of doors.values()) await close(); doors.clear(); }); },
  };
}
