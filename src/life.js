// Card lifecycle: the contract every theme and effect style follows (docs/THEMES.md → "Vòng đời card").
//
//   MOMENTS  happen once. Every effect style MUST implement all of them (scripts/check.mjs enforces it).
//   STATES   last a while. One list for the whole app; the backend sets one with desk.update(card, { status }).
//            A style MAY animate any state through its `states`; otherwise the card only changes color.
//
// The desk never calls a style directly: everything goes through `life`, which adds the sound,
// honors "reduce motion", and keeps a broken style from leaving a card stuck on the desk.
import { fx, sound, styles } from './look.js';

export const MOMENTS = {
  appear:    { sound: 'appear' },    // appear(el) → Promise: card just created, already in place
  celebrate: { sound: 'done' },      // celebrate(el): a piece of work on the card finished (fire and forget)
  charge:    { sound: 'crack' },     // charge(el) → { set(p), end(final) }: user holding "destroy"; sound at each 1/4
  disappear: { sound: 'disappear' }, // disappear(el) → Promise: card is being removed; the desk removes el after
};

// label: chip text · color: a status token (needs `<color>` and `<color>-t`, see THEMES.md §2)
// busy: text replacing the prompt box while in this state · flow: the edge into the card glows and carries a dot
export const STATES = {};
export function defineState(id, { label, color, busy = null, flow = false }) { STATES[id] = { id, label, color, busy, flow }; }

defineState('todo',    { label: 'Todo',      color: 'peach' });
defineState('working', { label: 'Đang làm',  color: 'peri',   busy: 'Claude đang làm…', flow: true });
defineState('wait',    { label: 'Chờ duyệt', color: 'butter', busy: 'Đang chờ bạn duyệt quyền…', flow: true });
defineState('done',    { label: 'Xong',      color: 'mint' });

const warned = new Set();
export function stateOf(id) { // unknown status from a backend → shown as todo, warned once
  if (STATES[id]) return STATES[id];
  if (!warned.has(id)) { warned.add(id); console.warn(`[life] trạng thái "${id}" chưa đăng ký (defineState trong src/life.js), hiển thị như todo`); }
  return STATES.todo;
}

/* ---- safety net ---- */
const LIMIT = { appear: 1500, disappear: 1200 }; // ms a style may take before the desk moves on
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const style = () => calm() ? styles.fade : fx(); // reduce motion: the quiet style, whatever the setting
const warn = (what, e) => console.warn(`[life] ${what}:`, e);
const attempt = (what, f) => { try { return f(); } catch (e) { warn(what, e); } };
const run = (what, f, ms) => Promise.race([
  new Promise(r => r(f())),
  new Promise((_, no) => setTimeout(() => no(new Error(`quá ${ms}ms`)), ms)),
]).then(() => true, e => { warn(what, e); return false; });
const LOOK = ['opacity', 'transform', 'translate', 'scale', 'rotate', 'filter', 'visibility'];
const live = new WeakMap(); // el → { state, style, stop } currently applied

export const life = {
  appear(el, { silent } = {}) {
    if (!silent) sound(MOMENTS.appear.sound);
    const s = style();
    return run('appear', () => s.appear(el), LIMIT.appear).then(ok => { // a failed appear still leaves the card shown
      if (!ok) LOOK.forEach(p => el.style.removeProperty(p));
    });
  },
  celebrate(el) {
    sound(MOMENTS.celebrate.sound);
    attempt('celebrate', () => style().celebrate(el));
  },
  charge(el) {
    const c = attempt('charge', () => style().charge(el)) || {};
    let quarter = 0, last = 0;
    return {
      set(p) {
        const q = Math.floor(p * 4);
        if (p > last && q > quarter) sound(MOMENTS.charge.sound);
        quarter = p ? Math.max(quarter, q) : 0; last = p;
        attempt('charge.set', () => c.set?.(p));
      },
      end: final => attempt('charge.end', () => c.end?.(final)),
    };
  },
  disappear(el, { silent } = {}) { // always resolves, so the desk can remove the element
    if (!silent) sound(MOMENTS.disappear.sound);
    const s = style();
    return run('disappear', () => s.disappear(el), LIMIT.disappear);
  },
  // Put el in a state. Cheap to call on every render: does nothing unless the state or the style changed.
  state(el, id) {
    const st = stateOf(id), s = style(), cur = live.get(el);
    if (cur && cur.state === st.id && cur.style === s) return;
    if (typeof cur?.stop === 'function') attempt(`dừng ${cur.state}`, cur.stop);
    el.style.setProperty('--state', `var(--${st.color})`);
    const start = !calm() && s.states?.[st.id];
    live.set(el, { state: st.id, style: s, stop: start ? attempt(st.id, () => start(el)) : null });
  },
};
