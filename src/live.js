// The Trình duyệt card: shows the browser tab an agent is testing, and takes your mouse and keys when the card is expanded. The pictures come
// from DeskPocket's own extension (extension/), straight to this page; the daemon has no part in it. Which tool drives the tab does not matter:
// a tab that comes under control while a card runs a tool is that card's (docs/plans/2026-12-27-card-trinh-duyet.md has the table of cases).
//
//   c.live = {tabs: [ids, the last one is on show], key: the tool that opened it, data, w, h, title, url, on: attached now, off: you said no}
import { stateOf } from './life.js';

export const EXT = 'eacifpppeikckcjdnoihohfekjmmbhcp'; // comes from `key` in extension/manifest.json
const VERSION = 2, GRACE = 1500; // ms: a tab found this long after its tool was over is still that tool's (the extension looks twice a second or so)

// a log line of a tool that may drive a browser → what to know it by next time: its MCP server, or the tool itself. Others → null
export function toolKey(line) {
  const m = /^› (?:mcp__(?!desk__)(.+?)__|(Bash|PowerShell|Agent|Task)(?: |$))/.exec(line);
  return m ? m[1] ?? m[2] : null;
}

/**
 * h: connect() → a port, or null when there is none · on(): is it switched on · cards(): every card
 *    level(c) → 'full' | 'small' | 'pause' · changed(c): draw the card again · frame(c): a new picture · now()
 */
export function createLive(h) {
  let port = null, base = [], state = 'idle'; // state: idle · wait (no answer yet) · ok · old · none
  let calls = new Map(); // card → {key, at, end}: the last tool it ran in this turn
  const busy = c => !!stateOf(c.status).busy && c.type === 'work';
  const tabOf = c => c.live?.tabs.at(-1);
  const say = m => port?.postMessage(m);
  const holder = tab => h.cards().find(c => c.live?.on && c.live.on.tab === tab);
  const letGo = c => { if (!c.live?.on) return; say({ t: 'drop', tab: c.live.on.tab }); c.live.on = null; h.changed(c); };

  function take(c, tab, key) { // this tab is the card's from now on
    const l = c.live ??= { tabs: [] };
    for (const o of h.cards()) if (o !== c && o.live?.tabs.includes(tab)) { if (o.live.on?.tab === tab) o.live.on = null; o.live.tabs = o.live.tabs.filter(t => t !== tab); h.changed(o); }
    l.tabs = [...l.tabs.filter(t => t !== tab), tab]; l.key = key;
    fit(c); h.changed(c);
  }
  function fit(c) { // what the extension shows of this card is what the desk needs right now
    const l = c.live, tab = tabOf(c);
    if (!l || state !== 'ok') return;
    if (tab == null || l.off || !busy(c)) return letGo(c);
    const level = h.level(c), was = l.on;
    if (was?.tab === tab && was.level === level) return;
    if (was && was.tab !== tab) say({ t: 'drop', tab: was.tab });
    l.on = { tab, level }; say({ t: 'show', tab, level });
    if (was?.tab !== tab) h.changed(c);
  }
  function owner() { // the card whose tool ran last, if one is running or was a moment ago
    const now = h.now();
    return [...calls].filter(([c, x]) => busy(c) && (x.end == null || now - x.end < GRACE)).sort((a, b) => b[1].at - a[1].at)[0];
  }
  const ON = {
    hello(m) { state = m.v === VERSION ? 'ok' : 'old'; base = m.tabs; if (state === 'old') return close(); for (const [c, x] of calls) again(c, x.key); },
    tab(m) { base.push(m.tab); const o = owner(); if (o) take(o[0], m.tab, o[1].key); },
    // a tab some tool held already (a tool that stays attached between turns) goes somewhere else while a card runs a tool: that card drives it now
    moved(m) { const o = owner(); if (o && base.includes(m.tab) && !holder(m.tab)) take(o[0], m.tab, o[1].key); },
    frame(m) { const c = holder(m.tab); if (!c) return; Object.assign(c.live, { data: m.data, w: m.w, h: m.h }); h.frame(c); },
    name(m) { const c = holder(m.tab); if (c) { Object.assign(c.live, { title: m.title, url: m.url }); h.changed(c); } },
    gone(m) {
      base = base.filter(t => t !== m.tab);
      for (const c of h.cards()) if (c.live?.tabs.includes(m.tab)) {
        const l = c.live; if (l.on?.tab === m.tab) l.on = null;
        if (m.why === 'cancel') l.off = true; else l.tabs = l.tabs.filter(t => t !== m.tab); // closed: back to the one before
        fit(c); h.changed(c);
      }
    },
  };
  function again(c, key) { const tab = tabOf(c); if (tab != null && c.live.key === key && base.includes(tab) && !c.live.on) fit(c); } // the tab of an earlier turn, still controlled
  function open() {
    state = 'wait'; base = [];
    const p = port = h.connect(); if (!p) { state = 'none'; return; }
    p.onMessage.addListener(m => port === p && ON[m?.t]?.(m));
    p.onDisconnect.addListener(() => { if (port !== p) return; port = null; state = state === 'wait' ? 'none' : 'lost'; quiet(); });
  }
  function quiet() { for (const c of h.cards()) if (c.live?.on) { c.live.on = null; h.changed(c); } }
  function close() { const p = port, s = state; port = null; quiet(); if (s !== 'old') state = 'idle'; p?.disconnect(); }

  return {
    get state() { return state; },
    tool(c, line) { const key = toolKey(line); if (!line.startsWith('› ')) return; if (!key) return this.text(c); calls.set(c, { key, at: h.now(), end: null }); if (state === 'ok') again(c, key); },
    text(c) { const x = calls.get(c); if (x) x.end ??= h.now(); }, // Claude writes again: the tool is over
    ack(c) { if (c.live?.on) say({ t: 'ack', tab: c.live.on.tab }); }, // the picture is on screen
    input(c, m) { if (c.live?.on?.level === 'full') say({ ...m, t: 'input', tab: c.live.on.tab }); },
    /** Follows the desk: a turn began or ended, a card was closed, expanded, moved off the screen. Cheap, call it whenever. */
    sync() {
      const all = h.cards(), run = all.filter(busy);
      for (const c of [...calls.keys()]) if (!run.includes(c)) calls.delete(c);
      for (const c of all) if (c.live?.off && !busy(c)) c.live.off = false; // the next turn asks again
      if (!h.on() || !run.length) { if (port || state !== 'idle') { close(); state = 'idle'; } return; }
      if (state === 'idle') open(); // once per stretch of work: without the extension there is nothing to try again for
      for (const c of all) if (c.live?.on) fit(c);
    },
  };
}

/** Is the extension there? → 'ok' · 'old' (another version) · 'none' · 'browser' (this browser has no such thing) */
export function probe(connect) {
  if (!/Chrome\//.test(navigator.userAgent)) return Promise.resolve('browser'); // Edge says so too
  return new Promise(res => {
    const p = connect(), end = v => { clearTimeout(t); res(v); try { p?.disconnect(); } catch {} }, t = setTimeout(() => end('none'), 3000);
    if (!p) return end('none');
    p.onMessage.addListener(m => m?.t === 'hello' && end(m.v === VERSION ? 'ok' : 'old'));
    p.onDisconnect.addListener(() => end('none'));
  });
}
/** The page only has `chrome.runtime` when an extension listens to its address. */
export function connect() {
  try { const p = chrome.runtime.connect(EXT, { name: 'live' }); p.onDisconnect.addListener(() => void chrome.runtime.lastError); return p; } catch { return null; } // read, or the console calls it an error
}

/* ===== your mouse and keys, on the expanded card ===== */
const MAC = /Mac/.test(globalThis.navigator?.platform ?? ''), BTN = ['left', 'middle'], EDIT = { a: 'selectAll', z: 'undo', c: 'copy', x: 'cut' };
const mods = e => (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
/** Where on the tab: `r` is the picture on screen, `box` the size of the tab {w, h}. Never outside it. */
export const spot = (e, r, box) => ({ x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * box.w, y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * box.h });
/** A key as the extension takes it, or null for one that is not the tab's: Esc closes the card, the browser keeps its shortcuts, letters come as text. */
export function keyMsg(e, type, mac = MAC) {
  if (e.isComposing || e.keyCode === 229 || e.key === 'Escape') return null;
  const own = mac ? e.metaKey : e.ctrlKey && !e.altKey, letter = e.key.length === 1;
  if (own && letter && !EDIT[e.key.toLowerCase()]) return null; // paste comes in as text too
  const m = { kind: 'key', type, key: e.key, code: e.code, vk: e.keyCode, mods: mods(e) };
  if (type === 'keyUp') return m;
  m.type = 'rawKeyDown';
  if (own && letter) { if (mac) m.edit = EDIT[e.key.toLowerCase()]; }
  else if (e.key === 'Enter') { m.type = 'keyDown'; m.text = '\r'; }
  return m;
}
/** root: the expanded panel · card(): the card on show there · send(c, msg) */
export function wireInput(root, card, send) {
  const pic = e => e.target.closest?.('.livebox')?.querySelector('img'), keys = () => root.querySelector('.livekeys');
  let held = null, moved = null, raf = 0; // held: the picture you pressed on · moved: the last move or wheel of this frame
  const mouse = (e, img, more) => { const c = card(); if (c?.live?.w) return { kind: 'mouse', ...spot(e, img.getBoundingClientRect(), c.live), mods: mods(e), ...more }; };
  const go = m => { const c = card(); if (c && m) send(c, m); };
  const flush = () => { cancelAnimationFrame(raf); raf = 0; const m = moved; moved = null; go(m); };
  const later = m => { if (!m) return; if (moved && moved.type !== m.type) flush(); if (moved?.type === 'mouseWheel') { m.dx += moved.dx; m.dy += moved.dy; } moved = m; raf ||= requestAnimationFrame(flush); };
  root.addEventListener('mousedown', e => { const img = pic(e); if (!img) return; e.preventDefault(); keys()?.focus({ preventScroll: true });
    if (!BTN[e.button]) return; flush(); held = img; go(mouse(e, img, { type: 'mousePressed', button: BTN[e.button], buttons: e.buttons & 7 & ~2, clicks: Math.min(3, e.detail || 1) })); });
  addEventListener('mouseup', e => { if (!held || !BTN[e.button]) return; const img = held; held = null; flush(); go(mouse(e, img, { type: 'mouseReleased', button: BTN[e.button], clicks: Math.min(3, e.detail || 1) })); });
  addEventListener('mousemove', e => { const img = held ?? (root.contains(e.target) ? pic(e) : null); if (img) later(mouse(e, img, { type: 'mouseMoved', button: held ? 'left' : 'none', buttons: held ? 1 : 0 })); });
  root.addEventListener('wheel', e => { const img = pic(e); if (!img) return; e.preventDefault(); const k = e.deltaMode ? 32 : 1; later(mouse(e, img, { type: 'mouseWheel', dx: e.deltaX * k, dy: e.deltaY * k })); }, { passive: false });
  root.addEventListener('contextmenu', e => { if (pic(e)) e.preventDefault(); }); // the menu would open in the other window
  root.addEventListener('keydown', e => { if (e.target !== keys()) return; const m = keyMsg(e, 'keyDown'); if (!m) return;
    if (e.key.length > 1 || m.edit || (e.ctrlKey && !e.altKey)) e.preventDefault(); go(m); }); // a letter still goes into the box, where the input method makes text of it
  root.addEventListener('keyup', e => { if (e.target === keys()) go(keyMsg(e, 'keyUp')); });
  const text = t => { const v = t.value; t.value = ''; if (v) go({ kind: 'text', text: v.slice(0, 10000) }); };
  root.addEventListener('input', e => { if (e.target === keys() && !e.isComposing) text(e.target); });
  root.addEventListener('compositionend', e => { if (e.target === keys()) text(e.target); });
}
