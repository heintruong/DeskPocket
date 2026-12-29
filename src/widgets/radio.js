// The radio's bar. The player and its channels are src/radio.js; saved: {channel}.
import { I, $, toast } from '../ui.js';
import { pickMenu } from '../controls.js';
import { CHANNELS, CREDIT, createRadio } from '../radio.js';

const css = `
.w-radio{height:48px;display:flex;align-items:center;gap:10px;padding:0 6px 0 7px;background:var(--card);border-radius:16px;box-shadow:var(--shadow-hi)}
/* record: grooves + a sheen so the spin is visible; label and hole on top */
.w-radio .r-disc{width:34px;height:34px;flex:none;padding:0;border:0;border-radius:50%;transition:box-shadow .15s;animation:w-radio-spin 3s linear infinite;animation-play-state:paused;
  background:radial-gradient(circle,var(--card) 0 7%,var(--peach) 8% 30%,transparent 31%),
    conic-gradient(transparent 0 8%,color-mix(in srgb,var(--muted) 45%,transparent) 12%,transparent 18% 58%,color-mix(in srgb,var(--muted) 45%,transparent) 62%,transparent 68%),
    repeating-radial-gradient(circle,var(--disc) 0 2px,color-mix(in srgb,var(--disc) 80%,var(--muted)) 2px 3px)}
.w-radio.r-playing .r-disc{animation-play-state:running}
.w-radio .r-disc:hover,.w-radio .r-disc[aria-expanded=true]{box-shadow:0 0 0 3px var(--accent-soft)}
.w-radio .r-disc:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.w-radio .r-text{width:124px;font-size:11px;line-height:1.25}
.w-radio .r-text>:not([hidden]){display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.w-radio .r-text b{font-weight:600}
.w-radio .r-ch,.w-radio .r-by,.w-radio .r-say{color:var(--muted);font-size:10.5px;text-decoration:none}
.w-radio .r-by:hover{color:var(--accent);text-decoration:underline}
.w-radio .r-say.r-bad{color:var(--rose-t)}
.w-radio .r-keys{display:flex;align-items:center;gap:2px}
.w-radio .r-keys button{width:34px;height:34px;border:0;border-radius:10px;background:none;color:var(--muted);display:grid;place-items:center;padding:0}
.w-radio .r-keys button:hover{background:var(--code);color:var(--text)}
.w-radio .r-keys svg{width:18px;height:18px}
.w-radio .r-keys button.r-play{width:38px;height:38px;border-radius:50%;background:var(--accent);color:var(--on-accent)}
.w-radio .r-keys button.r-play:hover{background:var(--accent);color:var(--on-accent);filter:brightness(1.06)}
.w-radio .r-keys button.r-play svg{width:16px;height:16px}
.w-radio .r-eq{display:inline-flex;gap:2px;align-items:flex-end;height:10px}
.w-radio .r-eq i{width:2px;height:3px;background:var(--mint-t);border-radius:1px}
.w-radio.r-playing .r-eq i{animation:w-radio-eq .8s ease-in-out infinite}
.w-radio .r-eq i:nth-child(2){animation-delay:.2s!important}
.w-radio .r-eq i:nth-child(3){animation-delay:.4s!important}
@media (prefers-reduced-motion:reduce){.w-radio .r-disc,.w-radio.r-playing .r-eq i{animation:none}}
@keyframes w-radio-spin{to{transform:rotate(360deg)}}
@keyframes w-radio-eq{50%{height:10px}}`;

function mount(el, { saved, save }) {
  el.innerHTML = `<button class="r-disc" title="Chọn kênh nhạc" aria-haspopup="menu" aria-expanded="false"></button><span class="r-eq"><i></i><i></i><i></i></span>`
    + `<div class="r-text"><small class="r-ch"></small><b class="r-name"></b><a class="r-by" target="_blank" rel="noopener noreferrer" href="${CREDIT.source}">${CREDIT.by} · ${CREDIT.license}</a><span class="r-say" aria-live="polite"></span></div>`
    + `<div class="r-keys"><button class="r-prev" title="Bài trước" aria-label="Bài trước">${I.prev}</button><button class="r-play" aria-label="Phát"></button><button class="r-next" title="Bài sau" aria-label="Bài sau">${I.next}</button></div>`;
  const [disc, ch, name, by, note, play] = ['.r-disc', '.r-ch', '.r-name', '.r-by', '.r-say', '.r-play'].map(s => $(s, el));
  const radio = createRadio(new Audio(), draw, saved.channel);
  function draw() {
    const t = radio.track, on = radio.channel.name, label = radio.on ? 'Tạm dừng' : 'Phát';
    const say = radio.failed ? 'Không tải được nhạc' : radio.busy ? (radio.skipping ? 'Bài lỗi, thử bài khác…' : 'Đang tải…') : '';
    el.classList.toggle('r-playing', radio.on && !radio.busy); name.textContent = t.name; ch.textContent = on; disc.setAttribute('aria-label', `Chọn kênh nhạc, đang chọn ${on}`);
    el.title = `${on}: ${t.name} · ${t.album}\nMusic by ${CREDIT.by}, ${CREDIT.license}, jazzplaylist.com`;
    by.hidden = !!say; note.textContent = say; note.classList.toggle('r-bad', radio.failed);
    play.innerHTML = radio.on ? I.pause : I.play; play.title = label; play.setAttribute('aria-label', label);
    if (radio.failed) toast('Radio không tải được nhạc. Kiểm tra mạng rồi bấm phát lại.');
  }
  disc.onclick = () => pickMenu(disc, 'Kênh nhạc', CHANNELS.map(c => ({ id: c.id, name: c.name, note: `${c.tracks.length} bài` })), radio.channel.id,
    id => { if (id !== radio.channel.id) { save({ channel: id }); radio.tune(id); } }, el);
  $('.r-prev', el).onclick = () => radio.step(-1);
  $('.r-next', el).onclick = () => radio.step(1);
  play.onclick = () => radio.toggle();
  draw();
  return { hush() { if (radio.on) radio.toggle(); } };
}

export const radio = { id: 'radio', css, mount };
