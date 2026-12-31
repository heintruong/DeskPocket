// @ts-check
// Canh một lượt đang chạy: đứng im quá `step`, hay quá `tool` khi có công cụ đang chạy, thì ngắt; chạy liên tục quá `check` thì nhắc Claude tự kiểm (docs/plans/2026-12-31-canh-viec-treo.md).
// Ở đây chỉ có đồng hồ và lời nói với Claude; ngắt, gửi, ghi chú lên card là của daemon/sessions.js.

const MIN = 60_000;
export const MAX_CUTS = 2; // số lần cứu sau mỗi câu của người dùng; treo lần nữa thì dừng và giữ

/** @typedef {{step: number, tool: number, check: number, tick: number, now: () => number, every: (f: () => void, ms: number) => () => void}} Watch `step`, `tool`, `check`: ms, 0 là tắt cái đó · `tool` dài hơn vì công cụ MCP có thể chạy lâu mà im lặng (chủ dự án chốt 31/12) · `tick`: nhịp đồng hồ · `now`, `every`: cho test */
/** @type {Watch} */
export const WATCH = { step: 15 * MIN, tool: 60 * MIN, check: 30 * MIN, tick: 10_000, now: Date.now, every: (f, ms) => { const t = setInterval(f, ms); t.unref(); return () => clearInterval(t); } };

/** Đồng hồ của một card, đo thời gian **thật sự chạy**: khoảng chờ người, chờ thư mục và khoảng máy ngủ không tính. @param {Watch} w */
export function createClock({ step, tool, check, tick, now }) {
  let at = now(), quiet = 0, ran = 0;
  return {
    /** Một nhịp. `still`: card đang chờ người hay chờ thư mục. `busy`: có công cụ đang chạy. → đã đứng im quá hạn. @param {boolean} still @param {boolean} busy */
    beat(still, busy) {
      const d = now() - at;
      at += d;
      if (still) { quiet = 0; return false; }
      if (d > 3 * tick) return false; // nhịp tới trễ: máy vừa ngủ
      quiet += d; ran += d;
      const most = busy ? tool : step;
      return most > 0 && quiet >= most;
    },
    /** Claude Code vừa có động tĩnh. */
    heard() { quiet = 0; },
    /** Mốc kiểm tính lại: người dùng vừa gõ, hay vừa nhắc xong. */
    mark() { ran = 0; },
    due: () => check > 0 && ran >= check,
    quiet: () => minutes(quiet),
    ran: () => minutes(ran),
  };
}
const minutes = (/** @type {number} */ ms) => Math.max(1, Math.round(ms / MIN));
const long = (/** @type {number} */ min) => `${min} minute${min > 1 ? 's' : ''}`;

/** Câu cứu, gửi sau khi ngắt. Kết quả mà Claude Code ghi cho bước bị ngắt nói là người dùng từ chối, nên phải nói lại cho đúng. @param {string|null} tool @param {number} min */
export const rescue = (tool, min) => `[From DeskPocket, not from the user] ${tool ? `The ${tool} step` : 'This turn'} showed no sign of life for ${long(min)}, so DeskPocket interrupted it. The user did not reject it and did not ask you to stop, whatever the tool result says.

First find out why it hung: waiting for input, a watch mode or a server that never exits, the network, a lock. Do not run the same thing again unchanged: give it a time limit, make it non-interactive, or go another way. Then go on with the work that was cut off. If you cannot, stop and report what is done, what is left and what is in the way.`;

/** Câu kiểm, đưa kèm kết quả của một công cụ khi lượt đã chạy lâu. @param {number} min */
export const review = (min) => `[From DeskPocket, not from the user] You have been working on this for ${long(min)} without a word from the user. Check yourself before going on: what did the user ask for, what is done, what is left? If the same error has come back more than 3 times, or you are doing something nobody asked for, stop and report where things stand. If you are on track, say so in one line and continue.`;
