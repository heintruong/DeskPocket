// Look & feel registry: themes + user settings (persisted). Everything visual goes through here.
//
// A theme (see src/themes/clean.js) is:
//   { id, name,
//     tokens:   { base: {...}, light: {...}, dark: {...} }   → CSS variables (--bg, --card, --radius…)
//     defaults: { fx, sound, pack } }                        → ids from fx.js (styles) / sfx.js / assets/characters
// User settings override any theme default ('auto' = use the theme's choice).
import { styles } from './fx.js';
import { packs, play } from './sfx.js';
import { PACKS } from '../assets/characters/index.js';

const KEY = 'deskpocket.settings';
export const DEFAULTS = { theme: 'clean', mode: 'light', fx: 'auto', sound: 'auto', pack: 'auto', volume: .6, showChars: true, autoPin: true, tidy: 'name', phone: { by: 'made', fold: {} }, characters: {}, notify: { on: false, need: true, error: true, done: false }, notifyTip: true, boxTip: true, widgets: {}, // widgets: what each one stored, by its id (src/widgets.js)
  // boxTip: the desk may still say that this Linux machine has no working sandbox; Settings → App always does
  // notifyTip: the page may still offer to switch notifications on (drawTip in src/app.js); false once you answered, there or with the switch
  claude: { model: 'opus', mode: 'ask', effort: 'high' }, // defaults for cards made by hand (top bar, src/controls.js)
  auto: { cmd: false, mcp: false }, // allowed without asking on every card: commands, tools of MCP servers (the daemon is told by src/app.js)
  live: true, // show the browser tab an agent is testing (src/live.js); it only does something once the extension is installed, and installing that is the yes
  desk: 'claude', desks: {} }; // the desk (account tab, named after its Claude Code instance) on show; `claude` is that desk's, the other desks' wait in `desks` (showDesk in src/app.js)
/** What is stored, made whole: defaults filled in, what older versions stored turned into today's shape. */
export function whole(saved) {
  const s = { ...DEFAULTS, ...saved };
  if (Array.isArray(s.characters) || !s.characters) s.characters = {}; // pre-pack format → start fresh
  s.claude = { ...DEFAULTS.claude, ...s.claude };
  s.notify = { ...DEFAULTS.notify, ...s.notify };
  s.auto = { ...DEFAULTS.auto, ...s.auto };
  if (typeof s.desk !== 'string' || !s.desks || typeof s.desks !== 'object') Object.assign(s, { desk: 'claude', desks: {} });
  if (s.desk === 'main') s.desk = 'claude'; // saved before tabs were instances: the machine's own sign-in was `main`
  if (s.desks.main) { s.desks = { claude: s.desks.main, ...s.desks }; delete s.desks.main; }
  if (!s.widgets || typeof s.widgets !== 'object') s.widgets = {};
  if ('radio' in s) { s.widgets = { radio: { channel: s.radio }, ...s.widgets }; delete s.radio; } // the channel was a setting of its own before widgets
  if (s.pack !== 'auto' && !PACKS[s.pack]) s.pack = 'auto'; // the saved pack was removed → follow the theme
  return s;
}
/** What another tab of this browser stored, as the tab that shows `desk` takes it: everything but the desk on show, which each tab has its own of.
 *  `claude` is the one of the desk on show, so it changes places with the one in `desks`. */
export function theirs(saved, desk) {
  const s = whole(saved);
  if (s.desk === desk) return s;
  const desks = { ...s.desks, [s.desk]: s.claude };
  return { ...s, desk, desks, claude: { ...DEFAULTS.claude, ...desks[desk] } };
}
const read = text => { try { const s = JSON.parse(text); return s && typeof s === 'object' ? s : null; } catch { return null; } };
let saved = null;
try { saved = read(localStorage.getItem(KEY)); } catch {}
export const settings = whole(saved);

export const themes = {};
export function defineTheme(t) { themes[t.id] = t; }
export const theme = () => themes[settings.theme] || Object.values(themes)[0];
export const pick = k => settings[k] === 'auto' ? theme().defaults[k] : settings[k];

const subs = new Set();
/** f(settings, patch, remote): after every change. remote: another tab made it, nobody here has a hand on the control. Never calls `set`: two tabs would answer each other for ever. */
export const onChange = f => subs.add(f);
const changed = (patch, remote = false) => { apply(); subs.forEach(f => f(settings, patch, remote)); };
export function set(patch) {
  Object.assign(settings, patch);
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {}
  changed(patch);
}

// Another tab of this browser stored its settings: taken over and shown like a change made here, and not stored again. Without it the next `set` here would write the old ones back
globalThis.addEventListener?.('storage', e => {
  const s = e.key === KEY && read(e.newValue); if (!s) return;
  const patch = Object.fromEntries(Object.entries(theirs(s, settings.desk)).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(settings[k])));
  if (Object.keys(patch).length) { Object.assign(settings, patch); changed(patch, true); }
});

export function apply() {
  const t = theme(), modes = Object.keys(t.tokens).filter(m => m !== 'base');
  const mode = modes.includes(settings.mode) ? settings.mode : modes[0], root = document.documentElement;
  root.dataset.theme = t.id; root.dataset.mode = mode; root.style.colorScheme = mode; // native selects, pickers follow the mode
  const tokens = { ...t.tokens.base, ...t.tokens[mode] };
  for (const [k, v] of Object.entries(tokens)) root.style.setProperty('--' + k, v);
  document.querySelector?.('meta[name=theme-color]')?.setAttribute('content', tokens.bg); // thanh tiêu đề của cửa sổ ứng dụng (PWA)
}

// the active effect style; every card lifecycle point goes through it (see fx.js)
export const fx = () => styles[pick('fx')] || styles.pop;
export const sound = ev => play(pick('sound'), ev, settings.volume);

// Characters: the active pack, and the user's 4-slot roster for it (presets until edited)
export const pack = () => PACKS[pick('pack')] || Object.values(PACKS)[0];
export const roster = () => settings.characters[pack().id] || pack().PRESETS;
export const setRoster = r => set({ characters: { ...settings.characters, [pack().id]: r } });
export const charAt = slot => { const r = roster(); return r[slot % r.length]; };

export { styles, packs, PACKS };
/** DeskPocket đang được gỡ: bỏ service worker (không còn bàn nào để nó chỉ đường), và cài đặt đã nhớ khi `all`. */
export async function forget(all) {
  try { if (all) localStorage.removeItem(KEY); } catch {}
  try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); } catch {}
}
