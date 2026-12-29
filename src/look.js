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

export const KEY = 'deskpocket.settings';
export const DEFAULTS = { theme: 'clean', mode: 'light', fx: 'auto', sound: 'auto', pack: 'auto', volume: .6, showChars: true, autoPin: true, tidy: 'name', phone: { by: 'made', fold: {} }, characters: {}, notify: { on: false, need: true, error: true, done: false }, widgets: {}, // widgets: what each one stored, by its id (src/widgets.js)
  claude: { model: 'opus', mode: 'ask', effort: 'high' }, // defaults for cards made by hand (top bar, src/controls.js)
  auto: { cmd: false, mcp: false }, // allowed without asking on every card: commands, tools of MCP servers (the daemon is told by src/app.js)
  live: true, // show the browser tab an agent is testing (src/live.js); it only does something once the extension is installed, and installing that is the yes
  desk: 'claude', desks: {} }; // the desk (account tab, named after its Claude Code instance) on show; `claude` is that desk's, the other desks' wait in `desks` (showDesk in src/app.js)
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
export const settings = { ...DEFAULTS, ...saved };
if (Array.isArray(settings.characters) || !settings.characters) settings.characters = {}; // pre-pack format → start fresh
settings.claude = { ...DEFAULTS.claude, ...settings.claude };
settings.notify = { ...DEFAULTS.notify, ...settings.notify };
settings.auto = { ...DEFAULTS.auto, ...settings.auto };
if (typeof settings.desk !== 'string' || !settings.desks || typeof settings.desks !== 'object') Object.assign(settings, { desk: 'claude', desks: {} });
if (settings.desk === 'main') settings.desk = 'claude'; // saved before tabs were instances: the machine's own sign-in was `main`
if (settings.desks.main) { settings.desks = { claude: settings.desks.main, ...settings.desks }; delete settings.desks.main; }
if (!settings.widgets || typeof settings.widgets !== 'object') settings.widgets = {};
if ('radio' in settings) { settings.widgets = { radio: { channel: settings.radio }, ...settings.widgets }; delete settings.radio; } // the channel was a setting of its own before widgets
if (settings.pack !== 'auto' && !PACKS[settings.pack]) settings.pack = 'auto'; // the saved pack was removed → follow the theme

export const themes = {};
export function defineTheme(t) { themes[t.id] = t; }
export const theme = () => themes[settings.theme] || Object.values(themes)[0];
export const pick = k => settings[k] === 'auto' ? theme().defaults[k] : settings[k];

const subs = new Set();
export const onChange = f => subs.add(f);
export function set(patch) {
  Object.assign(settings, patch);
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {}
  apply();
  subs.forEach(f => f(settings, patch));
}

/** Another tab of this browser wrote its settings (`text`: as stored): they count here too, or the next change here would write the old ones over them.
 *  The desk on show stays the one of this tab. Nothing is written back. */
export function follow(text) {
  let s; try { s = JSON.parse(text); } catch {}
  if (!s || typeof s !== 'object') return;
  const { desk, claude } = settings, desks = { ...s.desks, [s.desk]: s.claude };
  Object.assign(settings, s, { desk, desks, claude: { ...claude, ...desks[desk] } });
  apply();
  subs.forEach(f => f(settings, { elsewhere: true }));
}

export function apply() {
  const t = theme(), modes = Object.keys(t.tokens).filter(m => m !== 'base');
  const mode = modes.includes(settings.mode) ? settings.mode : modes[0], root = document.documentElement;
  root.dataset.theme = t.id; root.dataset.mode = mode; root.style.colorScheme = mode; // native selects, pickers follow the mode
  for (const [k, v] of Object.entries({ ...t.tokens.base, ...t.tokens[mode] })) root.style.setProperty('--' + k, v);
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
