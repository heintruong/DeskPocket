// Sound packs, synthesized with WebAudio (no audio files). Events: appear, disappear, send, wait, done, crack, fuse.
let ac;
const audio = () => ac ??= new AudioContext();

function tone(vol, { f, f2 = f, type = 'sine', at = 0, d = .12, g = .25 }) {
  const c = audio(), t = c.currentTime + at, o = c.createOscillator(), v = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g * vol, t + .008); v.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(v).connect(c.destination); o.start(t); o.stop(t + d + .02);
}
function noise(vol, { at = 0, d = .32, g = .3, from = 3200, to = 120 }) {
  const c = audio(), t = c.currentTime + at, n = Math.floor(c.sampleRate * d), b = c.createBuffer(1, n, c.sampleRate), ch = b.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), fl = c.createBiquadFilter(), v = c.createGain();
  s.buffer = b; fl.type = 'lowpass';
  fl.frequency.setValueAtTime(from, t); fl.frequency.exponentialRampToValueAtTime(to, t + d);
  v.gain.setValueAtTime(g * vol, t); v.gain.exponentialRampToValueAtTime(.0001, t + d);
  s.connect(fl).connect(v).connect(c.destination); s.start(t);
}

export const packs = {
  off: { label: 'Tắt' },
  soft: { label: 'Nhẹ nhàng',
    appear: v => tone(v, { f: 660, f2: 990, d: .09, g: .12 }),
    disappear: v => tone(v, { f: 520, f2: 260, d: .12, g: .12 }),
    send: v => tone(v, { f: 880, d: .05, g: .08 }),
    wait: v => { tone(v, { f: 784, d: .1, g: .12 }); tone(v, { f: 784, at: .16, d: .1, g: .12 }); },
    done: v => { tone(v, { f: 1047, d: .18, g: .12 }); tone(v, { f: 1319, at: .09, d: .3, g: .12 }); },
    crack: v => noise(v, { d: .07, g: .18, from: 2400, to: 900 }),
    fuse: v => noise(v, { d: .26, g: .07, from: 6500, to: 2600 }) },
  chip: { label: '8-bit',
    appear: v => [523, 659, 784, 1047].forEach((f, i) => tone(v, { f, type: 'square', at: i * .045, d: .06, g: .07 })),
    disappear: v => { noise(v, {}); tone(v, { f: 420, f2: 70, type: 'square', d: .22, g: .08 }); },
    send: v => tone(v, { f: 660, f2: 990, type: 'square', d: .06, g: .06 }),
    wait: v => { tone(v, { f: 988, type: 'square', d: .08, g: .07 }); tone(v, { f: 988, type: 'square', at: .14, d: .08, g: .07 }); },
    done: v => { tone(v, { f: 988, type: 'square', d: .07, g: .08 }); tone(v, { f: 1319, type: 'square', at: .07, d: .3, g: .08 }); },
    crack: v => { noise(v, { d: .06, g: .25, from: 4000, to: 1200 }); tone(v, { f: 180, f2: 90, type: 'square', d: .06, g: .06 }); },
    fuse: v => { noise(v, { d: .2, g: .1, from: 5200, to: 1600 }); tone(v, { f: 240, f2: 120, type: 'square', d: .12, g: .035 }); } },
};

export function play(pack, event, vol = .6) {
  try { packs[pack]?.[event]?.(vol); } catch { /* audio not allowed yet */ }
}
