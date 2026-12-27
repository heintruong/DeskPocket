// Shows the tab an agent is testing on the Trình duyệt card of DeskPocket. It makes no tab and no window of its own, and it only ever
// attaches to a tab that another tool controls already. How the page uses it: src/live.js. Rules: docs/ARCHITECTURE.md §7.
//
//   page → here   {t:'show', tab, level: 'full'|'small'|'pause'} · {t:'drop', tab} · {t:'ack', tab} (the picture is drawn, send the next)
//                 {t:'input', tab, kind, …} (input.js)
//   here → page   {t:'hello', v, tabs: [tabs controlled already]} · {t:'tab', tab} (a tool took this one) · {t:'frame', tab, data, w, h}
//                 {t:'moved', tab} (a controlled tab we do not show went to another address: its tool is at work on it)
//                 {t:'name', tab, title, url} · {t:'gone', tab, why: 'closed'|'cancel'|'error'}
import { command } from './input.js';

const VERSION = 2; // the same number is in src/live.js
const HOME = ['http://localhost:5180', 'http://127.0.0.1:5180'];
const LOOK = 400; // ms between two looks at which tabs are controlled; it also keeps this worker awake while a turn runs
const LEVEL = { full: { quality: 70, maxWidth: 1280, maxHeight: 1280 }, small: { quality: 50, maxWidth: 480, maxHeight: 480 }, pause: null };
const GAP = 200; // ms between two pictures of a small card. Not `everyNthFrame`: that counts drawings, and a page that stands still never gets there

chrome.runtime.onConnectExternal.addListener(port => {
  if (!HOME.includes(port.sender.origin) || port.sender.frameId) return port.disconnect();
  const seen = new Map(); // tabs some other tool controls, the only ones that may be shown → their address when last looked at
  const mine = new Map(); // tabs we are attached to → {level, box, frame, name, data, timer: small only, the newest picture and when it goes}
  const own = port.sender.tab?.id;
  let over = false, line = Promise.resolve();
  const say = m => { if (!over) port.postMessage(m); };
  const send = (tab, method, params = {}) => chrome.debugger.sendCommand({ tabId: tab }, method, params);
  const leave = tab => mine.delete(tab) ? chrome.debugger.detach({ tabId: tab }).catch(() => {}) : null;

  async function look() {
    const all = (await chrome.debugger.getTargets()).filter(t => t.type === 'page' && t.tabId != null && t.tabId !== own), fresh = [];
    for (const t of all) {
      const m = mine.get(t.tabId), name = t.title + '\n' + t.url;
      if (m) { seen.set(t.tabId, t.url); if (m.name !== name) { m.name = name; say({ t: 'name', tab: t.tabId, title: t.title, url: t.url }); } } // `attached` is about us too here
      else if (!t.attached) seen.delete(t.tabId);
      else if (!seen.has(t.tabId)) { seen.set(t.tabId, t.url); fresh.push(t.tabId); }
      else if (seen.get(t.tabId) !== t.url) { seen.set(t.tabId, t.url); say({ t: 'moved', tab: t.tabId }); }
    }
    for (const id of seen.keys()) if (!all.some(t => t.tabId === id)) { seen.delete(id); say({ t: 'gone', tab: id, why: 'closed' }); }
    return fresh;
  }
  async function show(tab, level) {
    if (!Object.hasOwn(LEVEL, level)) return;
    let m = mine.get(tab);
    if (!m) {
      if (!seen.has(tab)) throw new Error('no tool controls this tab');
      await chrome.debugger.attach({ tabId: tab }, '1.3');
      if (over) return chrome.debugger.detach({ tabId: tab }).catch(() => {}); // the page left while Chrome was at it
      mine.set(tab, m = {});
      await send(tab, 'Emulation.setFocusEmulationEnabled', { enabled: true }); // a tab behind another one draws nothing without this
    }
    if (m.level === level) return;
    if (LEVEL[m.level]) await send(tab, 'Page.stopScreencast');
    m.level = level; m.frame = null;
    if (LEVEL[level]) await send(tab, 'Page.startScreencast', { format: 'jpeg', ...LEVEL[level] });
  }
  const queue = (tab, job) => { line = line.then(job).catch(() => { leave(tab); say({ t: 'gone', tab, why: 'error' }); }); }; // one at a time: a level never overtakes another
  const ON = {
    show: m => queue(m.tab, () => show(m.tab, m.level)),
    drop: m => queue(m.tab, () => leave(m.tab)),
    ack(m) { const x = mine.get(m.tab), f = x?.frame; if (f == null) return; x.frame = null; send(m.tab, 'Page.screencastFrameAck', { sessionId: f }).catch(() => {}); },
    input(m) { const x = mine.get(m.tab), c = x?.level === 'full' && command(m, x.box); if (c) send(m.tab, ...c).catch(() => {}); },
  };
  const onEvent = ({ tabId }, method, p) => {
    const m = method === 'Page.screencastFrame' && mine.get(tabId);
    if (!m) return;
    m.box = { w: p.metadata.deviceWidth, h: p.metadata.deviceHeight };
    if (m.level === 'full') { m.frame = p.sessionId; return say({ t: 'frame', tab: tabId, data: p.data, ...m.box }); }
    send(tabId, 'Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {}); // take them all: one refused here may be the last the page draws
    m.data = p.data;
    m.timer ??= setTimeout(() => { m.timer = null; if (mine.get(tabId) === m && m.level === 'small') say({ t: 'frame', tab: tabId, data: m.data, ...m.box }); }, GAP);
  };
  const onDetach = ({ tabId }, why) => { if (mine.delete(tabId)) say({ t: 'gone', tab: tabId, why: why === 'canceled_by_user' ? 'cancel' : 'closed' }); };

  chrome.debugger.onEvent.addListener(onEvent);
  chrome.debugger.onDetach.addListener(onDetach);
  port.onMessage.addListener(m => { if (Number.isInteger(m?.tab) && Object.hasOwn(ON, m.t)) ON[m.t](m); });
  port.onDisconnect.addListener(() => {
    over = true;
    chrome.debugger.onEvent.removeListener(onEvent); chrome.debugger.onDetach.removeListener(onDetach);
    for (const tab of [...mine.keys()]) leave(tab);
  });
  (async () => {
    say({ t: 'hello', v: VERSION, tabs: await look() });
    while (!over) { await new Promise(r => setTimeout(r, LOOK)); if (!over) for (const tab of await look()) say({ t: 'tab', tab }); }
  })().catch(() => port.disconnect());
});
