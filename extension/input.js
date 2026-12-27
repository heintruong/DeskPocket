// What the page may do to a tab: this list and nothing else. The page sends data, never the name of a command.
// command(msg, box) → [method, params] for chrome.debugger.sendCommand, or null for anything odd. `box`: the size of the tab {w, h}.
const num = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi; // NaN fails both
const word = v => typeof v === 'string' && v.length <= 32;
const MOUSE = ['mousePressed', 'mouseReleased', 'mouseMoved', 'mouseWheel'], KEY = ['keyDown', 'rawKeyDown', 'keyUp'];
const BUTTON = ['none', 'left', 'middle'], EDIT = ['selectAll', 'undo', 'copy', 'cut'];

export function command(m, box) {
  if (!m || !box) return null;
  const { kind, type, mods = 0 } = m;
  if (!Number.isInteger(mods) || !num(mods, 0, 15)) return null;
  if (kind === 'mouse') {
    const { x, y, button = 'none', buttons = 0, clicks = 0, dx = 0, dy = 0 } = m;
    if (!MOUSE.includes(type) || !BUTTON.includes(button) || !num(x, 0, box.w) || !num(y, 0, box.h)) return null;
    if (!Number.isInteger(buttons) || !num(buttons, 0, 7) || !Number.isInteger(clicks) || !num(clicks, 0, 3) || !num(dx, -5000, 5000) || !num(dy, -5000, 5000)) return null;
    return ['Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: clicks, modifiers: mods, ...(type === 'mouseWheel' && { deltaX: dx, deltaY: dy }) }];
  }
  if (kind === 'key') {
    const { key, code, vk, text = '', edit } = m;
    if (!KEY.includes(type) || !word(key) || !word(code) || !word(text) || !Number.isInteger(vk) || !num(vk, 0, 255) || (edit != null && !EDIT.includes(edit))) return null;
    return ['Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers: mods, ...(text && { text }), ...(edit && { commands: [edit] }) }];
  }
  if (kind === 'text') return typeof m.text === 'string' && m.text && m.text.length <= 10000 ? ['Input.insertText', { text: m.text }] : null;
  return null;
}
