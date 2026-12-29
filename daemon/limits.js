// @ts-check
// Mức dùng gói của một tài khoản: hỏi Claude Code, rồi đổi thành dạng gửi cho trang (`limits` trong src/wire.js). Hàm thuần, trừ `askUsage`.
// Chỗ duy nhất biết dạng của SDK. Plan: docs/plans/2026-12-29-muc-dung-tai-khoan.md.

/** SDK ghi hàm này còn thử nghiệm, có thể đổi hoặc bị bỏ. Mất thì chỉ không có số; daemon/test/limits.test.mjs báo lúc nâng bản SDK. */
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
 * Claude vừa từ chối vì hết giới hạn: khung đó là đã hết, các khung khác giữ nguyên. `status` khác thì trả đúng `old`, vì số đúng tới ngay sau lượt.
 * @param {Limits|null} old @param {any} info `rate_limit_info` của SDK (`resetsAt` tính bằng giây) @param {number} now @returns {Limits|null}
 */
export function refused(old, info, now) {
  if (info?.status !== 'rejected') return old;
  const [kind, name] = Object.hasOwn(TYPES, info.rateLimitType ?? '') ? TYPES[info.rateLimitType] : /** @type {const} */ (['other', null]);
  const windows = [...old?.windows ?? []], i = windows.findIndex((w) => w.kind === kind && w.name === name);
  /** @type {Window} */ const full = { kind, name, used: 100, resets: Number.isFinite(info.resetsAt) ? info.resetsAt * 1000 : windows[i]?.resets ?? null, hit: true };
  if (i < 0) windows.push(full); else windows[i] = full;
  return { at: now, windows };
}
