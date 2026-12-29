// Widgets: small helpers that sit on the desk beside the work (the radio…). How to add one: docs/ARCHITECTURE.md, "Tiện ích trên bàn".
//
// A widget is one file in src/widgets/, listed in WIDGETS below:
//   { id,                          also its class (.w-<id>) and its key in settings.widgets
//     css,                         tokens only, every rule under .w-<id> (scripts/check.mjs)
//     mount(el, {saved, save}) }   el: its empty box, already in place · saved: what it stored · save(patch): store more. May return {hush}:
//                                  called when the desk goes out of sight (the layout of a phone), to stop what goes on without its buttons
// It imports what it shares with the app (src/ui.js, pickMenu…). It never touches `desk`, the backend or the network.
import { settings, set } from './look.js';
import { radio } from './widgets/radio.js';

export const WIDGETS = [radio]; // from the bottom up

/** → a function that hushes them all. */
export function mountWidgets(dock) {
  const all = [];
  for (const w of WIDGETS) {
    const sheet = new CSSStyleSheet(); sheet.replaceSync(w.css); document.adoptedStyleSheets.push(sheet);
    const el = document.createElement('div'); el.className = `w-${w.id}`; dock.append(el);
    all.push(w.mount(el, { saved: settings.widgets[w.id] ?? {}, save: p => set({ widgets: { ...settings.widgets, [w.id]: { ...settings.widgets[w.id], ...p } } }) }));
  }
  return () => all.forEach(w => w?.hush?.());
}
