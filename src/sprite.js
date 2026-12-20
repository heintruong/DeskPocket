// Pixel character renderer: (pack, character config, animation frame) → crisp canvas.
// Two kinds of pack: drawn as text layers (default), or PNG sprite sheets (kind: 'sheet') with palette swap.
// A pack is one file in assets/characters/ (see docs/CHARACTERS.md).

const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const shade = (c, t) => t < 0 ? mix(c, '#1b1420', -t) : mix(c, '#ffffff', t);

export function palette(c) {
  return {
    O: '#2E2433', E: '#2E2433', W: '#FFFFFF', M: '#C2506A', L: '#C9CCD6', G: '#FFFFFF',
    S: c.skin, s: shade(c.skin, -.12), C: mix(c.skin, '#FF7B9C', .45),
    H: c.hair, h: shade(c.hair, -.22), w: shade(c.hair, .25), D: shade(c.hair, -.42),
    T: c.top, t: shade(c.top, -.16), U: shade(c.top, .28), u: shade(c.top, -.34),
    P: c.pants, p: shade(c.pants, -.22), B: c.shoes, b: shade(c.shoes, -.28),
    A: c.accent, a: shade(c.accent, -.22), N: shade(c.accent, .35),
  };
}

function paint(grid, layer) {
  if (!layer) return;
  if (Array.isArray(layer)) return layer.forEach(l => paint(grid, l));
  layer.rows.forEach((row, i) => [...row].forEach((k, x) => { if (k !== '.' && grid[layer.y + i]) grid[layer.y + i][x] = k; }));
}

export function compose(A, c, f) {
  const g = Array.from({ length: A.GRID.h }, () => Array(A.GRID.w).fill('.'));
  paint(g, A.BASE);
  paint(g, A.OUTFITS[c.outfit]);
  paint(g, A.HAIR[c.hairStyle]);
  paint(g, A.EYES[f.eyes || 'open']);
  paint(g, A.CHEEKS);
  paint(g, A.MOUTH[f.mouth || 'smile']);
  paint(g, A.ACCESSORIES[c.accessory]);
  paint(g, A.ARMS[f.arms || 'down']);
  if (f.prop) paint(g, A.PROPS[f.prop]);
  return g;
}

const cache = new Map(); // ponytail: unbounded, fine for a handful of characters; add LRU if users make hundreds
export function render(A, c, f, scale = 3) {
  const key = A.id + JSON.stringify(c) + JSON.stringify(f) + scale;
  let cv = cache.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = A.GRID.w * scale; cv.height = A.GRID.h * scale;
  const x = cv.getContext('2d'), P = palette(c);
  compose(A, c, f).forEach((row, y) => row.forEach((k, i) => { if (k !== '.') { x.fillStyle = P[k] || '#f0f'; x.fillRect(i * scale, y * scale, scale, scale); } }));
  cache.set(key, cv);
  return cv;
}

/* ---- sprite-sheet packs (kind: 'sheet'): PNG frames + palette swap ---- */
const images = new Map();
function image(src) { // loads once; null until ready (the sprite simply keeps its last frame meanwhile)
  let e = images.get(src);
  if (!e) { e = { img: new Image(), ready: false }; e.img.onload = () => { e.ready = true; }; e.img.src = src; images.set(src, e); }
  return e.ready ? e.img : null;
}
const toHsl = h => {
  let [r, g, b] = rgb(h).map(v => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1)), hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hh * 60, s, l];
};
const fromHsl = ([h, s, l]) => {
  h = ((h % 360) + 360) % 360; s = Math.min(1, Math.max(0, s)); l = Math.min(1, Math.max(0, l));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map(v => Math.round((v + m) * 255));
};
// Each swap ramp lists the sheet's colors for one editable field, base color first. Every color is moved
// by the same hue/saturation/lightness offset it had from the base, so shading survives the recolor.
function swapMap(sheet, c) {
  const map = new Map();
  for (const [field, ramp] of Object.entries(sheet.swap || {})) {
    if (!c[field] || c[field].toUpperCase() === ramp[0].toUpperCase()) continue;
    const b = toHsl(ramp[0]), t = toHsl(c[field]);
    for (const src of ramp) { const h = toHsl(src); map.set(src.toUpperCase(), fromHsl([t[0] + h[0] - b[0], t[1] + h[1] - b[1], t[2] + h[2] - b[2]])); }
  }
  return map;
}
const hex2 = v => v.toString(16).padStart(2, '0');
function renderSheet(A, c, row, col, scale) {
  const sheet = A.SHEETS[c.sheet] || Object.values(A.SHEETS)[0], key = A.id + JSON.stringify(c) + row + ':' + col + scale;
  let cv = cache.get(key);
  if (cv) return cv;
  const img = image(sheet.src);
  if (!img) return null;
  const { w, h } = A.GRID, small = document.createElement('canvas');
  small.width = w; small.height = h;
  const sx = small.getContext('2d', { willReadFrequently: true });
  sx.drawImage(img, col * w, row * h, w, h, 0, 0, w, h);
  const map = swapMap(sheet, c);
  if (map.size) {
    const data = sx.getImageData(0, 0, w, h), d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const to = map.get(('#' + hex2(d[i]) + hex2(d[i + 1]) + hex2(d[i + 2])).toUpperCase());
      if (to) [d[i], d[i + 1], d[i + 2]] = to;
    }
    sx.putImageData(data, 0, 0);
  }
  cv = document.createElement('canvas');
  cv.width = w * scale; cv.height = h * scale;
  const x = cv.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(small, 0, 0, cv.width, cv.height);
  cache.set(key, cv);
  return cv;
}

// A live, animated sprite. get() → { pack, char } is read every tick, so edits and pack switches show at once.
// size: 'card' (pack.SCALE, sits on the card edge at pack.SEAT), 'mini' (≈⅔), 'big' (2×) for the editor.
const live = new Set();
const SIZE = { card: 1, mini: 2 / 3, big: 2 };
export function mount(get, state = 'idle', size = 'card') {
  const cv = document.createElement('canvas'); cv.className = 'sprite';
  const h = { cv, get, size, state, t0: performance.now(),
    set(s) { if (s !== h.state) { h.state = s; h.t0 = performance.now(); draw(h, h.t0); } } };
  live.add(h); draw(h, h.t0);
  return h;
}
function draw(h, now) {
  const { pack: A, char } = h.get();
  const st = A.STATES[h.state] || A.STATES.idle, scale = Math.max(1, Math.round((A.SCALE || 3) * SIZE[h.size]));
  const n = A.kind === 'sheet' ? st.frames : st.frames.length, i = Math.floor((now - h.t0) / 1000 * st.fps) % n;
  const fr = A.kind === 'sheet' ? renderSheet(A, char, st.row, i, scale) : render(A, char, st.frames[i], scale);
  if (!fr || fr === h.last) return;
  h.last = fr;
  if (h.cv.width !== fr.width || h.cv.height !== fr.height) {
    h.cv.width = fr.width; h.cv.height = fr.height;
    // feet below the SEAT row hang over the card's top edge
    if (h.size === 'card') h.cv.style.marginBottom = -((A.GRID.h - (A.SEAT ?? A.GRID.h - 3)) * scale) + 'px';
  }
  const x = h.cv.getContext('2d');
  x.clearRect(0, 0, h.cv.width, h.cv.height); x.drawImage(fr, 0, 0);
}
const ticker = setInterval(() => {
  const now = performance.now();
  for (const h of live) h.cv.isConnected ? draw(h, now) : live.delete(h);
}, 1000 / 12);
ticker.unref?.(); // lets node scripts that import this module exit
