// @ts-check
// Mức dùng gói của một tài khoản: hỏi Claude Code, rồi đổi thành dạng gửi cho trang (`limits` trong src/wire.js). Hàm thuần, trừ `askUsage`.
// Chỗ duy nhất biết dạng của SDK. Plan: docs/plans/2026-12-29-muc-dung-tai-khoan.md.

/** SDK ghi hàm này còn thử nghiệm, có thể đổi hoặc bị bỏ. Mất thì không có phần trăm, còn "đã hết" vẫn đúng nhờ `rated`; daemon/test/limits.test.mjs báo lúc nâng bản SDK. */
export const ASK = 'usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET';

/** Hỏi mức dùng qua một query đang mở: không gửi câu nào, không tốn lượt. Không hỏi được thì null. @param {any} q @returns {Promise<any>} */
export async function askUsage(q) {
  try { return await q[ASK]?.({ skipBehaviors: true }) ?? null; } catch { return null; } // skipBehaviors: đừng đọc mọi transcript của tuần
}

/**
 * @typedef {{kind: 'five_hour'|'seven_day'|'model'|'other', name: string|null, used: number, resets: number|null, hit: boolean}} Window
 * @typedef {{at: number, windows: Window[]}} Limits `windows` trống: đã hỏi, Claude không báo giới hạn gói cho tài khoản này
 */
const MAX_NAME = 40, MAX_MODELS = 8;

/** @param {Window['kind']} kind @param {string|null} name @param {any} w @returns {Window[]} không có hoặc một khung */
function windowOf(kind, name, w) {
  const n = w?.utilization, at = typeof w?.resets_at === 'string' ? Date.parse(w.resets_at) : NaN;
  return typeof n === 'number' && Number.isFinite(n) ? [{ kind, name, used: Math.min(100, Math.max(0, Math.floor(n))), resets: Number.isFinite(at) ? at : null, hit: n >= 100 }] : [];
}

/** Kết quả của `askUsage`. null: không biết thêm gì, giữ số cũ. @param {any} u @param {number} now @returns {Limits|null} */
export function fromUsage(u, now) {
  if (u?.rate_limits_available === false) return { at: now, windows: [] };
  const r = u?.rate_limits;
  if (!r || typeof r !== 'object') return null;
  /** @type {Map<string, Window>} */ const models = new Map(); // cùng một model có thể nằm ở cả hai chỗ: `model_scoped` thắng
  for (const [name, w] of [['Opus', r.seven_day_opus], ['Sonnet', r.seven_day_sonnet], ...(Array.isArray(r.model_scoped) ? r.model_scoped : []).map((/** @type {any} */ m) => [m?.display_name, m])]) {
    if (typeof name === 'string' && name.trim()) for (const x of windowOf('model', name.trim().slice(0, MAX_NAME), w)) models.set(name.trim().toLowerCase(), x);
  }
  return { at: now, windows: [...windowOf('five_hour', null, r.five_hour), ...windowOf('seven_day', null, r.seven_day), ...[...models.values()].slice(0, MAX_MODELS)] };
}

/** @type {Record<string, [Window['kind'], string|null]>} */
const TYPES = { five_hour: ['five_hour', null], seven_day: ['seven_day', null], seven_day_opus: ['model', 'Opus'], seven_day_sonnet: ['model', 'Sonnet'] };

/**
 * Một tin của Claude về giới hạn, tới ngay trong lượt. Không cần `askUsage`: mất hàm đó thì "đã hết" vẫn gỡ được.
 * - `rejected`: khung đó đã hết, các khung khác giữ nguyên.
 * - `allowed`, `allowed_warning`: Claude vừa cho chạy, nên không khung nào của cả tài khoản còn là đã hết: bỏ các khung đó, không đoán còn bao nhiêu.
 *   Khung riêng của một model thì chỉ bỏ khi tin nói đúng khung đó: chạy được Haiku không có nghĩa là còn Opus.
 * @param {Limits|null} old @param {any} info `rate_limit_info` của SDK (`resetsAt` tính bằng giây) @param {number} now
 * @returns {Limits|null} đúng `old` khi không có gì đổi; null khi không còn biết khung nào
 */
export function rated(old, info, now) {
  const [kind, name] = Object.hasOwn(TYPES, info?.rateLimitType ?? '') ? TYPES[info.rateLimitType] : /** @type {const} */ (['other', null]);
  const same = (/** @type {Window} */ w) => w.kind === kind && w.name === name;
  if (info?.status === 'allowed' || info?.status === 'allowed_warning') {
    const left = old?.windows.filter((w) => !w.hit || (w.kind === 'model' && !same(w)));
    return !old || !left || left.length === old.windows.length ? old : left.length ? { ...old, windows: left } : null;
  }
  if (info?.status !== 'rejected') return old;
  const windows = [...old?.windows ?? []], i = windows.findIndex(same);
  /** @type {Window} */ const full = { kind, name, used: 100, resets: Number.isFinite(info.resetsAt) ? info.resetsAt * 1000 : windows[i]?.resets ?? null, hit: true };
  if (i < 0) windows.push(full); else windows[i] = full;
  return { at: now, windows };
}

const STALE = 3600_000; // khung không có giờ đặt lại dùng được bao lâu, như `usageOf` trong src/desks.js
/**
 * Kết quả đo mới `l` thay cho `old`. `askUsage` không bao giờ nói về khung `other`, nên khung `other` đang hết thì giữ tới giờ đặt lại hoặc tới khi Claude cho chạy.
 * @param {Limits|null} old @param {Limits} l @returns {Limits}
 */
export function measured(old, l) {
  const keep = !old ? [] : old.windows.filter((w) => w.kind === 'other' && w.hit && (w.resets == null ? l.at - old.at < STALE : l.at < w.resets));
  if (!old || !keep.length) return l;
  return { at: keep.some((w) => w.resets == null) ? old.at : l.at, windows: [...l.windows, ...keep] }; // không có giờ đặt lại thì hạn tính từ `at`: đo lại không được gia hạn cho nó
}
