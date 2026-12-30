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
// busy: text replacing the prompt box while in this state · flow: the edge into the card glows and a dot runs along it;
//   'still': it glows just the same, but the dot has arrived and rests at the card. Nothing moves, so a desk that only waits for you costs nothing
// group: which pile of the "Việc của bạn" strip counts the card — 'you' (needs you) · 'run' (running) · 'done' (just done) · none
export const GROUPS = ['you', 'run', 'done'];
export const STATES = {};
export function defineState(id, { label, color, busy = null, flow = false, group = null }) { STATES[id] = { id, label, color, busy, flow, group }; }

defineState('todo',    { label: 'Todo',      color: 'peach' });
defineState('working', { label: 'Đang làm',  color: 'peri',   busy: 'Claude đang làm…', flow: true, group: 'run' });
defineState('wait',    { label: 'Chờ bạn',   color: 'butter', busy: 'Đang chờ bạn…', flow: 'still', group: 'you' });
defineState('done',    { label: 'Xong',      color: 'mint',   group: 'done' });
defineState('stopped', { label: 'Đã dừng',  color: 'peach',  group: 'done' }); // you pressed Stop half way: the desk sets it, a backend just says 'done' without a body
defineState('error',   { label: 'Lỗi',       color: 'rose',   group: 'you' });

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
const live = new WeakMap();
// default fuse: a spark (tokens --butter / --peach, CSS .spark) eats the edge from parent to child
function burn(g, ms) {
  const path = g.querySelector('path.edge'), L = path.getTotalLength(), ports = g.querySelectorAll('.port');
  const spark = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  spark.setAttribute('r', '5'); spark.setAttribute('class', 'spark'); g.append(spark);
  path.style.transition = 'none'; path.style.strokeDasharray = `${L} ${L}`; ports[0]?.style.setProperty('opacity', '0');
  return new Promise(res => {
    const t0 = performance.now();
    const f = now => {
      const p = Math.min(1, (now - t0) / ms), pt = path.getPointAtLength(p * L);
      spark.setAttribute('cx', pt.x); spark.setAttribute('cy', pt.y); path.style.strokeDashoffset = String(-p * L);
      if (p < 1) requestAnimationFrame(f); else { spark.remove(); res(); }
    };
    requestAnimationFrame(f);
  });
} // el → { state, style, stop } currently applied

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
  // A spark runs along an edge (SVG <g> with path.edge) of a branch being closed, burning it. Optional for a style:
  // a style's own fuse(g, ms) is used when it has one, else the default below. Reduce motion: no spark.
  fuse(g, ms, { silent } = {}) {
    if (calm()) return Promise.resolve();
    if (!silent) sound('fuse');
    const s = style();
    return run('fuse', () => (s.fuse || burn)(g, ms), ms + 500);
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
