#!/usr/bin/env node
// Checks the radio (src/radio.js) with a fake <audio>: node scripts/radio-test.mjs
import assert from 'node:assert/strict';
import { CHANNELS, trackUrl, createRadio } from '../src/radio.js';

assert.deepEqual(CHANNELS.map((c) => c.name), ['Late Night Jazz', 'Rainy Day Jazz', 'Morning Coffee Jazz', 'Cozy Fireside Jazz', 'Study Jazz', 'City Jazz After Dark', 'Upbeat Jazz']);
const all = CHANNELS.flatMap((c) => c.tracks);
assert.ok(CHANNELS.every((c) => c.tracks.length === 15));
assert.equal(new Set(all.map(trackUrl)).size, 105);
for (const t of all) { assert.ok(t.name && t.album); assert.match(trackUrl(t), /^https:\/\/purrplecat-audio\.pages\.dev\/audio\/[a-z0-9-]+\/\d\d-[a-z0-9-]+\.mp3$/); }
const T = CHANNELS[1].tracks, N = T.length, url = (i) => trackUrl(T[i]); // kênh mặc định

function setup(id) {
  const audio = Object.assign(new EventTarget(), {
    paused: true, ended: false, loads: [], reject: null,
    play() { this.paused = false; return this.reject ? Promise.reject(this.reject) : Promise.resolve(); },
    pause() { this.paused = true; fire('pause'); },
  });
  Object.defineProperty(audio, 'src', { set(u) { audio.loads.push(u); audio.paused = true; audio.ended = false; } });
  const fire = (n) => audio.dispatchEvent(new Event(n));
  return { audio, fire, r: createRadio(audio, () => {}, id) };
}

{ // chưa bấm phát thì không tải gì, kể cả khi đổi bài
  const { audio, r } = setup();
  r.step(-1); assert.equal(r.i, N - 1);
  r.step(1); assert.equal(r.i, 0);
  assert.deepEqual(audio.loads, []);
}
{ // phát, dừng, phát tiếp cùng bài: không tải lại
  const { audio, fire, r } = setup();
  r.toggle(); assert.ok(r.on && r.busy); fire('playing'); assert.ok(!r.busy);
  r.toggle(); assert.ok(!r.on && audio.paused);
  r.toggle(); assert.deepEqual(audio.loads, [url(0)]);
}
{ // đổi bài khi đang phát; hết bài cuối thì về bài đầu
  const { audio, fire, r } = setup();
  r.toggle(); fire('playing'); r.step(-1);
  assert.equal(audio.loads.at(-1), url(N - 1));
  audio.paused = audio.ended = true; fire('pause'); assert.ok(r.on, 'hết bài không phải là dừng');
  fire('ended'); assert.equal(r.i, 0); assert.equal(audio.loads.at(-1), url(0)); assert.ok(r.on);
}
{ // một bài lỗi thì bỏ qua; chạy được vài giây thì đếm lại từ đầu
  const { audio, fire, r } = setup();
  r.toggle(); fire('error'); assert.equal(r.i, 1); assert.ok(r.on && r.skipping);
  fire('playing'); audio.currentTime = 4; fire('timeupdate'); assert.ok(!r.skipping);
}
{ // bài nào cũng kêu một chút rồi lỗi: vẫn dừng sau một vòng
  const { audio, fire, r } = setup();
  r.toggle(); for (let k = 0; k < N + 5; k++) { fire('playing'); audio.currentTime = 1; fire('timeupdate'); fire('error'); }
  assert.equal(audio.loads.length, N); assert.ok(!r.on && r.failed);
}
{ // dừng, đổi bài, rồi bấm phím nhạc: phát đúng bài đang hiện, không phải bài cũ
  const { audio, fire, r } = setup();
  r.toggle(); fire('playing'); r.toggle(); r.step(1);
  audio.play(); fire('play');
  assert.equal(r.i, 1); assert.deepEqual(audio.loads, [url(0), url(1)]); assert.ok(r.on && !audio.paused);
}
{ // mọi bài đều lỗi: thử đúng một vòng rồi dừng, bấm phát thì thử lại
  const { audio, fire, r } = setup();
  r.toggle(); for (let k = 0; k < N + 5; k++) fire('error');
  assert.equal(audio.loads.length, N); assert.ok(!r.on && !r.busy && r.failed); assert.equal(r.i, 0);
  r.toggle(); assert.ok(r.on && !r.failed); assert.equal(audio.loads.length, N + 1);
}
{ // trình duyệt không cho phát; phím nhạc dừng và phát
  const a = setup(); a.audio.reject = Object.assign(new Error(), { name: 'NotAllowedError' });
  a.r.toggle(); await new Promise((f) => setTimeout(f)); assert.ok(!a.r.on && !a.r.busy);
  const b = setup(); b.r.toggle(); b.fire('playing');
  b.audio.pause(); assert.ok(!b.r.on);
  b.audio.play(); b.fire('play'); assert.ok(b.r.on);
}
{ // kênh đã nhớ; kênh lạ thì về Rainy Day Jazz
  assert.equal(setup('study-jazz').r.channel.name, 'Study Jazz');
  for (const id of [undefined, 'khong-co', 'auto', 3, null, {}, [], '']) assert.equal(setup(id).r.channel.name, 'Rainy Day Jazz');
}
{ // id lạ: bỏ qua, đang nghe gì thì nghe tiếp
  const { audio, fire, r } = setup('study-jazz');
  r.toggle(); fire('playing'); r.step(2);
  const n = audio.loads.length;
  for (const id of ['khong-co', undefined, null, 3, {}]) r.tune(id);
  assert.equal(r.channel.name, 'Study Jazz'); assert.equal(r.i, 2); assert.equal(audio.loads.length, n); assert.ok(r.on);
}
{ // đổi kênh lúc dừng: về bài đầu, không tải; lúc phát: phát luôn bài đầu kênh mới; chọn lại kênh đang nghe: không đổi gì
  const { audio, fire, r } = setup();
  r.step(3); r.tune('upbeat-jazz'); assert.equal(r.i, 0); assert.ok(!r.on); assert.deepEqual(audio.loads, []);
  r.toggle(); fire('playing'); r.step(1); r.tune('study-jazz');
  assert.ok(r.on && r.i === 0); assert.equal(audio.loads.at(-1), trackUrl(CHANNELS[4].tracks[0]));
  r.step(1); const n = audio.loads.length; r.tune('study-jazz'); assert.equal(r.i, 1); assert.equal(audio.loads.length, n);
}
{ // đếm bài lỗi theo số bài của kênh đang nghe
  const { audio, fire, r } = setup();
  const c = r.channel; r.channel = { ...c, tracks: c.tracks.slice(0, 3) };
  r.toggle(); for (let k = 0; k < 9; k++) fire('error');
  assert.equal(audio.loads.length, 3); assert.ok(r.failed);
}
console.log('radio: OK');
