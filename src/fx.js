// Effect styles. A style decides how a card looks at every point of its life, so one choice
// stays consistent from birth to destruction. The contract (moments, states) lives in src/life.js,
// explained in docs/THEMES.md → "Vòng đời card". Styles are only ever called through `life`.
//
//   appear(el)            card was just created                       → Promise, done when the card is fully shown
//   charge(el) → { set(p), end(final) }
//                         user is holding "destroy": p goes 0→1, and back down if they let go.
//                         end(true) = destruction follows (keep the look); end(false) = cancelled (restore)
//   disappear(el)         card is being removed                       → Promise; the caller removes el after
//   celebrate(el)         a piece of work on this card finished       → fire and forget
//   states: { <state>(el) → stop() }   optional: animate a lasting state; stop() restores the card
//
// Register more with defineStyle(id, label, { appear, charge, disappear, celebrate, states }).
const sleep = ms => new Promise(r => setTimeout(r, ms));
const nextFrame = () => new Promise(r => requestAnimationFrame(r));

export const styles = {};
export function defineStyle(id, label, hooks) { styles[id] = { id, label, ...hooks }; }

/* ---- pixel particles on one shared screen-space canvas ---- */
let cv, ctx, parts = [], running = false;
function layer() {
  if (cv) return;
  cv = document.createElement('canvas'); cv.className = 'fx-layer'; document.body.appendChild(cv);
  const fit = () => { const d = devicePixelRatio || 1; cv.width = innerWidth * d; cv.height = innerHeight * d; ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0); };
  fit(); addEventListener('resize', fit);
}
function loop() {
  const now = performance.now();
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter(p => p(now));
  ctx.globalAlpha = 1;
  if (parts.length) requestAnimationFrame(loop);
  else { running = false; ctx.clearRect(0, 0, innerWidth, innerHeight); } // don't leave the last frame on screen
}
const kick = () => { if (!running) { running = true; requestAnimationFrame(loop); } };
// The card cut into small square pixels (4px at 100% zoom) with the card's own colors.
const PX = 4;
function grid(el, r) {
  const s = getComputedStyle(el), cs = Math.max(2, Math.round(PX * r.width / el.offsetWidth));
  return { cs, cols: Math.ceil(r.width / cs), rows: Math.ceil(r.height / cs),
    bg: s.backgroundColor, ink: s.color, st: s.getPropertyValue('--st').trim() || s.backgroundColor };
}
const pick = (G, y) => y < 1 ? G.st : Math.random() < .06 ? G.ink : G.bg;
const snap = (v, cs) => Math.round(v / cs) * cs; // positions move in whole pixels → retro, stepped motion
const ease = t => 1 - (1 - t) ** 3;
const SPARK = ['#FFFFFF', '#FFE08A', '#A9B4FF', '#A8E6C4'];

// white hit-flash over a rectangle (action-RPG style)
function flash(getRect, ms, from = .9) {
  const t0 = performance.now();
  parts.push(now => {
    const t = (now - t0) / ms; if (t >= 1) return false;
    const r = getRect(); ctx.globalAlpha = from * (1 - t); ctx.fillStyle = '#fff'; ctx.fillRect(r.left, r.top, r.width, r.height);
    return true;
  });
}
// twinkling plus-shaped pixel stars
function sparkles(r, n, cs, delay = 0) {
  const t0 = performance.now() + delay;
  for (let i = 0; i < n; i++) {
    const x = snap(r.left - 20 + Math.random() * (r.width + 40), cs), y = snap(r.top - 20 + Math.random() * (r.height + 40), cs);
    const life = 380 + Math.random() * 320, start = Math.random() * 200, c = SPARK[i % SPARK.length];
    parts.push(now => {
      const t = (now - t0 - start) / life; if (t < 0) return true; if (t >= 1) return false;
      const big = Math.floor(t * 6) % 2 === 0; // blink between two sizes
      ctx.globalAlpha = 1; ctx.fillStyle = c;
      ctx.fillRect(x, y, cs, cs);
      if (big) { ctx.fillRect(x - cs, y, cs, cs); ctx.fillRect(x + cs, y, cs, cs); ctx.fillRect(x, y - cs, cs, cs); ctx.fillRect(x, y + cs, cs, cs); }
      return true;
    });
  }
}

async function pixelAppear(el) {
  layer(); el.style.opacity = '0'; await nextFrame();
  const r0 = el.getBoundingClientRect();
  if (!r0.width) { el.style.opacity = ''; return; }
  const G = grid(el, r0), t0 = performance.now(), live = () => el.isConnected ? el.getBoundingClientRect() : r0;
  let done = false;
  for (let y = 0; y < G.rows; y++) for (let x = 0; x < G.cols; x++) {
    const fx = x / G.cols, fy = y / G.rows, a = Math.random() * 6.283, d = 60 + Math.random() * 200;
    const ox = Math.cos(a) * d, oy = Math.sin(a) * d - 40, delay = Math.random() * 220 + fy * 160, dur = 300 + Math.random() * 160, color = pick(G, y);
    parts.push(now => {
      if (done) return false;
      const t = (now - t0 - delay) / dur; if (t < 0) return true;
      const e = ease(Math.min(1, t)), r = live(), cs = G.cs * r.width / r0.width;
      ctx.globalAlpha = Math.min(1, t * 4); ctx.fillStyle = color;
      ctx.fillRect(r.left + fx * r.width + snap(ox * (1 - e), cs), r.top + fy * r.height + snap(oy * (1 - e), cs), cs, cs);
      return true;
    });
  }
  kick();
  await sleep(820);
  done = true; el.style.opacity = '';
  flash(live, 180); sparkles(live(), 6, G.cs); kick();
}

// Shatter: the card flashes, splits into jagged chunks that fly and spin (in steps), then each chunk
// crumbles into 4px pixels that fall and bounce.
async function pixelShatter(el) {
  layer();
  const r = el.getBoundingClientRect(), G = grid(el, r), t0 = performance.now() + 70;
  const nx = 4, ny = 3, J = Math.min(r.width / nx, r.height / ny) * .32, floor = r.bottom + 34;
  const P = [...Array(nx + 1)].map((_, i) => [...Array(ny + 1)].map((_, j) => ({
    x: r.left + i / nx * r.width + (i % nx ? (Math.random() - .5) * 2 * J : 0),
    y: r.top + j / ny * r.height + (j % ny ? (Math.random() - .5) * 2 * J : 0),
  })));
  flash(() => r, 110, 1);
  document.body.classList.add('fx-quake'); setTimeout(() => document.body.classList.remove('fx-quake'), 260);
  el.style.visibility = 'hidden';
  const cx0 = r.left + r.width / 2, cy0 = r.top + r.height / 2;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const poly = [P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]];
    const cx = poly.reduce((a, p) => a + p.x, 0) / 4, cy = poly.reduce((a, p) => a + p.y, 0) / 4;
    const local = poly.map(p => ({ x: p.x - cx, y: p.y - cy }));
    // texture: a few ink pixels inside the chunk, plus the status strip on the top row
    const specks = [...Array(6)].map(() => ({ x: snap((Math.random() - .5) * r.width / nx * .7, G.cs), y: snap((Math.random() - .5) * r.height / ny * .7, G.cs) }));
    let x = cx, y = cy, a = 0, vx = (cx - cx0) / r.width * 10 + (Math.random() - .5) * 3, vy = (cy - cy0) / r.height * 6 - (4 + Math.random() * 5);
    const va = (Math.random() - .5) * .25, breakAt = 260 + Math.random() * 260;
    let broken = false;
    parts.push(now => {
      const t = now - t0;
      if (t > 0) { vy += .5; x += vx; y += vy; a += va; }
      if (t > breakAt && !broken) { // crumble into pixels at the chunk's current place
        broken = true;
        const ang = Math.round(a / .26) * .26, cos = Math.cos(ang), sin = Math.sin(ang);
        const minX = Math.min(...local.map(p => p.x)), maxX = Math.max(...local.map(p => p.x));
        const minY = Math.min(...local.map(p => p.y)), maxY = Math.max(...local.map(p => p.y));
        for (let ly = minY; ly < maxY; ly += G.cs) for (let lx = minX; lx < maxX; lx += G.cs) {
          if (!inside(local, lx, ly)) continue;
          const top = j === 0 && ly - minY < G.cs * 1.5;
          shard(x + lx * cos - ly * sin, y + lx * sin + ly * cos, vx * .6 + (Math.random() - .5) * 4, vy * .5 - Math.random() * 4,
                top ? G.st : Math.random() < .05 ? G.ink : G.bg, G.cs, floor, now);
        }
        return false;
      }
      ctx.save(); ctx.translate(snap(x, G.cs), snap(y, G.cs)); ctx.rotate(Math.round(a / .26) * .26); // rotate in 15° steps
      ctx.globalAlpha = 1; ctx.beginPath(); local.forEach((p, k) => k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath();
      ctx.fillStyle = G.bg; ctx.fill();
      if (j === 0) { ctx.save(); ctx.clip(); ctx.fillStyle = G.st; ctx.fillRect(-r.width, Math.min(...local.map(p => p.y)), r.width * 2, G.cs); ctx.restore(); }
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(40,30,50,.35)'; ctx.stroke();
      ctx.fillStyle = G.ink; ctx.globalAlpha = .5; specks.forEach(s => ctx.fillRect(s.x, s.y, G.cs, G.cs));
      ctx.restore();
      return true;
    });
  }
  sparkles(r, 10, G.cs, 40);
  kick();
  await sleep(40);
}

function inside(poly, x, y) { // point in polygon (ray casting)
  let k = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    if ((poly[i].y > y) !== (poly[j].y > y) && x < (poly[j].x - poly[i].x) * (y - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x) k = !k;
  return k;
}
function shard(px, py, vx, vy, color, cs, floor, t0) {
  const life = 500 + Math.random() * 500;
  parts.push(now => {
    const t = (now - t0) / life; if (t >= 1) return false;
    vy += .45; vx *= .98; px += vx; py += vy;
    if (py > floor) { py = floor; vy *= -.35; vx *= .7; }
    ctx.globalAlpha = t < .6 ? 1 : 1 - (t - .6) / .4; ctx.fillStyle = color;
    ctx.fillRect(snap(px, cs), snap(py, cs), cs, cs);
    return true;
  });
}

// Cracks drawn inside a card while the user holds "destroy". Returns { set(progress 0..1), remove() }.
function cracks(el, ox, oy) {
  const w = el.offsetWidth, h = el.offsetHeight, cs = 3, d = devicePixelRatio || 1;
  const cv = document.createElement('canvas'); cv.className = 'cracks';
  cv.width = w * d; cv.height = h * d; el.appendChild(cv);
  const x = cv.getContext('2d'); x.scale(d, d);
  const ink = getComputedStyle(el).color, paths = [];
  const walk = (px, py, dir, n) => {
    const pts = [];
    for (let i = 0; i < n; i++) {
      dir += (Math.random() - .5) * .9;
      px += Math.round(Math.cos(dir)) * cs; py += Math.round(Math.sin(dir)) * cs;
      if (px < 2 || py < 2 || px > w - 4 || py > h - 4) break;
      pts.push([px, py]);
      if (Math.random() < .05 && n > 12) paths.push(walk(px, py, dir + (Math.random() < .5 ? 1 : -1), n / 3 | 0));
    }
    return pts;
  };
  for (let i = 0; i < 6; i++) paths.push(walk(snap(ox, cs), snap(oy, cs), Math.PI * (.55 + i * .17) + (Math.random() - .5) * .3, 30 + Math.random() * 40 | 0));
  return {
    set(p) {
      x.clearRect(0, 0, w, h);
      for (const pts of paths) {
        const n = Math.floor(pts.length * Math.min(1, p * 1.15));
        for (let i = 0; i < n; i++) {
          x.globalAlpha = .65; x.fillStyle = ink; x.fillRect(pts[i][0], pts[i][1], cs, cs);
          x.globalAlpha = .55; x.fillStyle = '#fff'; x.fillRect(pts[i][0], pts[i][1] + cs, cs, 1);
        }
      }
    },
    remove() { cv.remove(); },
  };
}

/* ---------- shared bits ---------- */
const tok = n => getComputedStyle(document.documentElement).getPropertyValue('--' + n).trim();
const shake = (el, px) => { el.style.translate = px ? `${(Math.random() - .5) * px}px ${(Math.random() - .5) * px}px` : ''; };

// paper confetti: smooth, round-ish motion (the "pop" style's celebration)
function confetti(el) {
  layer();
  const r = el.getBoundingClientRect(), cols = ['peri', 'mint', 'peach', 'butter', 'rose'].map(tok), t0 = performance.now();
  for (let i = 0; i < 26; i++) {
    let x = r.right - 40, y = r.top + 4, a = -Math.PI * (.15 + Math.random() * .7), sp = 3 + Math.random() * 4;
    let vx = Math.cos(a) * sp, vy = Math.sin(a) * sp, rot = Math.random() * 6, vr = (Math.random() - .5) * .4;
    const c = cols[i % cols.length], life = 800 + Math.random() * 400;
    parts.push(now => {
      const t = (now - t0) / life; if (t >= 1) return false;
      vy += .18; vx *= .99; x += vx; y += vy; rot += vr;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha = 1 - t * t; ctx.fillStyle = c; ctx.fillRect(-3, -4.5, 6, 9); ctx.restore();
      return true;
    });
  }
  kick();
}
// pixel burst: squares fly up in whole-pixel steps + twinkling stars (the "pixel" style's celebration)
function pixelBurst(el) {
  layer();
  const r = el.getBoundingClientRect(), cs = Math.max(2, Math.round(PX * r.width / el.offsetWidth)), t0 = performance.now();
  const cols = ['peri', 'mint', 'peach', 'butter'].map(tok);
  for (let i = 0; i < 22; i++) {
    let x = r.right - 40, y = r.top, vx = (Math.random() - .5) * 6, vy = -3 - Math.random() * 5;
    const c = cols[i % cols.length], life = 600 + Math.random() * 300;
    parts.push(now => {
      const t = (now - t0) / life; if (t >= 1) return false;
      vy += .3; x += vx; y += vy;
      ctx.globalAlpha = t < .7 ? 1 : 1 - (t - .7) / .3; ctx.fillStyle = c; ctx.fillRect(snap(x, cs), snap(y, cs), cs, cs);
      return true;
    });
  }
  sparkles({ left: r.right - 90, top: r.top - 40, width: 100, height: 50 }, 6, cs);
  kick();
}

// "working" for every built-in style: the card breathes a glow in its state color (.breathe in index.html)
const breathe = el => { el.classList.add('breathe'); return () => el.classList.remove('breathe'); };

/* ---------- the styles ---------- */
defineStyle('pop', 'Lò xo', {
  appear: el => el.animate([{ transform: 'scale(.82) translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: 550, easing: 'cubic-bezier(.34,1.56,.64,1)' }).finished,
  charge(el) {
    return {
      set(p) { el.style.scale = String(1 - p * .07); el.style.rotate = `${(Math.random() - .5) * p * 3}deg`; },
      end(final) { if (!final) { el.style.scale = ''; el.style.rotate = ''; } },
    };
  },
  async disappear(el) { el.classList.add('closing'); await sleep(320); },
  celebrate: confetti,
  states: { working: breathe },
});

defineStyle('fade', 'Mờ dịu', {
  appear: el => el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }).finished,
  charge(el) {
    return {
      set(p) { el.style.opacity = String(1 - p * .55); el.style.filter = `grayscale(${p}) blur(${p * 1.2}px)`; },
      end(final) { if (!final) { el.style.opacity = ''; el.style.filter = ''; } },
    };
  },
  disappear: el => el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0, filter: 'blur(3px)' }], { duration: 240, fill: 'forwards' }).finished,
  celebrate(el) {
    const c = tok('mint');
    el.animate([{ boxShadow: `0 0 0 0 ${c}` }, { boxShadow: `0 0 0 16px transparent` }], { duration: 700, easing: 'ease-out' });
  },
  states: { working: breathe },
});

defineStyle('pixel', 'Pixel', {
  appear: pixelAppear,
  charge(el) {
    const cr = cracks(el, el.offsetWidth - 34, 22);
    return {
      set(p) { cr.set(p); shake(el, p * p * 4); },
      end() { cr.remove(); shake(el, 0); },
    };
  },
  disappear: pixelShatter,
  celebrate: pixelBurst,
  states: { working: breathe },
});
