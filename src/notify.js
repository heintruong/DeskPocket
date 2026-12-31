// Telling you about a card while you are somewhere else: which change of state is worth a system notification, the page title, and a thin
// layer over the browser's Notification. It knows no card and no setting: src/app.js calls it from the one place every state goes through.
// A notification also shows on the lock screen: it says the state and the name of the work, never a command, a path or an answer.
// With no page open the daemon tells you (daemon/notify.js), by the same `shouldNotify` and `short`, in the words of `wish`.

const KIND = { wait: 'need', error: 'error', done: 'done' }; // card status → kind; the others are no news (`stopped`: you did that yourself)
const SAY = { need: 'Cần bạn duyệt', error: 'Có lỗi', done: 'Xong', lost: 'Mất kết nối với DeskPocket' };

/** A card went from `prev` (none: it was just made, no news) to `next`: the kind of notification, or null. on: switched on and allowed by the browser; kinds: {need, error, done}. */
export const shouldNotify = (prev, next, { away, on, kinds }) => away && on && prev && prev !== next && kinds[KIND[next]] ? KIND[next] : null;

/** The connection went, with `open` cards at work or waiting for you: one piece of news, not one per card. → the text under the title, or null for no notification.
 *  It goes with the kind "Lỗi". */
export const lostNews = (open, { away, on, kinds }) => away && on && kinds.error ? (open ? `${open} việc đang làm dở` : '') : null;

/** May the page offer to switch notifications on? tip: the offer was not answered yet; on: the switch. Not when the browser has none or blocks them: the button could do nothing. */
export const canTip = ({ tip, on, permission }) => tip && !on && (permission === 'default' || permission === 'granted');

/** You missed one more of `kind` while you were away → the kinds missed (a new Set). back: you have been back since the last one, so what you saw then is over. */
export const addMissed = (kinds, kind, back) => new Set([...(back ? [] : kinds), kind]);

/** Of the kinds you missed while you were away (a Set), the one worth naming, or null. */
export const topNews = kinds => ['need', 'error', 'done'].find(k => kinds.has(k)) ?? null;

/** need: cards that need you; fresh: finished ones you have not looked at (not those you stopped). One number for both, the way other sites count what waits for you. */
export const tabTitle = (base, need, fresh) => (need + fresh ? `(${need + fresh}) ` : '') + base;

const MAX = 80;
const letters = new Intl.Segmenter('vi', { granularity: 'grapheme' }); // letters as you see them: a joined emoji, or a letter with its marks, is one
// control characters count as spaces; the ones that turn the direction of the text could make a name read as something else: out
export const short = s => {
  const l = [...letters.segment(s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim())].map(x => x.segment);
  return l.length > MAX ? l.slice(0, MAX - 1).join('') + '…' : l.join('');
};

/* ---- the browser's side ---- */
/** What the daemon may tell you once no page is open: `on` as the switch shows it, the kinds, and the words. The daemon refuses any other key, so none is passed on. set: settings.notify */
export const wish = ({ on, need, error, done }) => ({ on: !!on && permission() === 'granted', kinds: { need: !!need, error: !!error, done: !!done }, say: { need: SAY.need, error: SAY.error, done: SAY.done } });
export const away = () => document.hidden || !document.hasFocus();
/** 'granted' · 'denied' · 'default' (not asked yet) · 'none' (this browser has no notifications). */
export const permission = () => globalThis.Notification?.permission ?? 'none';
/** Only from a click of yours: the browser shows its own question. → the permission afterwards */
export async function askPermission() {
  try { await new Promise((ok, no) => Notification.requestPermission(ok)?.then(ok, no)); } catch {} // older Safari: a callback, no promise
  return permission();
}

// Two tabs of one browser hear the same news: the first to take the lock tells you, and none while you are looking at one of them
const LOOKING = 'deskpocket-looking', HOLD = 3000, mine = new Set();
let leave = null;
/** You came to this tab, or left it: the other tabs have to know. */
export function look() {
  const locks = globalThis.navigator?.locks; if (!locks) return;
  if (away()) { leave?.(); leave = null; }
  else if (!leave) { const gone = new Promise(r => { leave = r; }); locks.request(LOOKING, { mode: 'shared' }, () => gone); }
}
export function show(kind, id, text, open) {
  const locks = globalThis.navigator?.locks, key = `deskpocket-${kind}-${id}`;
  if (!locks || mine.has(key)) return tell(kind, id, text, open);
  locks.request(key, { ifAvailable: true }, async got => {
    if (!got || (await locks.query()).held.some(l => l.name === LOOKING)) return;
    mine.add(key); tell(kind, id, text, open);
    await new Promise(r => setTimeout(r, HOLD)); mine.delete(key); // until the slowest tab has heard it
  }).catch(() => {});
}
const shown = new Map(); // card id (or 'lost') → its notification, while it is there
/** One per id: a new one takes the place of the one before (`tag`) and still alerts (`renotify`). open: runs when you click it. */
function tell(kind, id, text, open) {
  let n;
  try { n = new Notification(SAY[kind], { body: short(text), tag: 'deskpocket-' + id, renotify: true, icon: 'assets/icon.png' }); }
  catch { return; } // Chrome on Android has the class but refuses to make one
  shown.set(id, n);
  n.onclick = () => { window.focus(); n.close(); open?.(); };
  n.onclose = () => { if (shown.get(id) === n) shown.delete(id); }; // the one it replaced closes too, later
}
export function drop(id) { shown.get(id)?.close(); shown.delete(id); }
export function clear() { for (const id of [...shown.keys()]) drop(id); }
