// Radio: 7 kênh nhạc của Purrple Cat, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
// Danh sách và thứ tự lấy từ 7 tuyến trên https://jazzplaylist.com/jazz-playlists/ ngày 23/12/2026. Tạm thời phát thẳng từ máy chủ của họ:
// trước khi phát hành phải chép file về hoặc hỏi nghệ sĩ. Đổi máy chủ thì đổi cả `media-src` trong daemon/server.js.
const HOST = 'https://purrplecat-audio.pages.dev/audio/';
export const CREDIT = { by: 'Purrple Cat', license: 'CC BY 4.0', source: 'https://jazzplaylist.com/about/' };
export const CHANNELS = [
  { id: 'late-night-jazz', name: 'Late Night Jazz', tracks: [
    { name: 'After Hours', album: 'Night Train', file: 'night-train/03-after-hours' },
    { name: 'Serenity Now', album: 'Tranquil Trails', file: 'tranquil-trails/01-serenity-now' },
    { name: 'Happy Trails', album: 'Oasis', file: 'oasis/03-happy-trails' },
    { name: 'Looking Up', album: 'Tranquil Trails', file: 'tranquil-trails/08-looking-up' },
    { name: 'Entering the Dream World', album: 'Brain Fog', file: 'brain-fog/01-entering-the-dream-world' },
    { name: 'It Was Just a Dream', album: 'Up All Night', file: 'up-all-night/04-it-was-just-a-dream' },
    { name: 'Road Trip', album: 'Just Relax', file: 'just-relax/03-road-trip' },
    { name: 'Low Tide', album: 'Oasis', file: 'oasis/10-low-tide' },
    { name: 'Dancing Shadows', album: 'City Nights', file: 'city-nights/11-dancing-shadows' },
    { name: 'Bird Watching', album: 'Cat Nap', file: 'cat-nap/07-bird-watching' },
    { name: 'Weightless', album: 'Sleep Tight', file: 'sleep-tight/14-weightless' },
    { name: 'Torn', album: 'City Nights 2', file: 'city-nights-2/08-torn' },
    { name: 'Desolate', album: 'Sands of Time', file: 'sands-of-time/07-desolate' },
    { name: 'Bird Bath', album: 'Signs of Life', file: 'signs-of-life/02-bird-bath' },
    { name: 'Wish You Were Here', album: 'City Nights', file: 'city-nights/04-wish-you-were-here' },
  ] },
  { id: 'rainy-day-jazz', name: 'Rainy Day Jazz', tracks: [
    { name: 'Cold & Rainy', album: 'Up All Night', file: 'up-all-night/06-cold-rainy' },
    { name: 'Undertow', album: 'Eye of the Storm', file: 'eye-of-the-storm/13-undertow' },
    { name: 'Mirage', album: 'Sands of Time', file: 'sands-of-time/04-mirage' },
    { name: 'Tunnels', album: 'Night Train', file: 'night-train/06-tunnels' },
    { name: 'Tracks to Nowhere', album: 'Night Train', file: 'night-train/09-tracks-to-nowhere' },
    { name: 'Deja Vu', album: 'Sea of Stars', file: 'sea-of-stars/10-deja-vu' },
    { name: 'Meteorites', album: 'Sea of Stars', file: 'sea-of-stars/01-meteorites' },
    { name: 'Contact', album: 'Signs of Life', file: 'signs-of-life/07-contact' },
    { name: 'Lush', album: 'Tranquil Trails', file: 'tranquil-trails/06-lush' },
    { name: 'Tumbleweeds', album: 'Sands of Time', file: 'sands-of-time/06-tumbleweeds' },
    { name: 'Tiny Ballerina', album: 'A Good Book', file: 'a-good-book/03-tiny-ballerina' },
    { name: 'Out of Place', album: 'Sleep Tight', file: 'sleep-tight/09-out-of-place' },
    { name: 'Crossroads', album: 'Night Train', file: 'night-train/04-crossroads' },
    { name: 'Flickering Light in the Dark', album: 'Brain Fog', file: 'brain-fog/04-flickering-light-in-the-dark' },
    { name: 'Butterfly', album: 'Happy Place', file: 'happy-place/11-butterfly' },
  ] },
  { id: 'morning-coffee-jazz', name: 'Morning Coffee Jazz', tracks: [
    { name: 'Coffee Jelly', album: 'A Good Book', file: 'a-good-book/02-coffee-jelly' },
    { name: 'Look on the Bright Side', album: 'Just Relax', file: 'just-relax/10-look-on-the-bright-side' },
    { name: 'Sweater Weather', album: 'Snowbound', file: 'snowbound/02-sweater-weather' },
    { name: 'UFO', album: 'Multiverse', file: 'multiverse/10-ufo' },
    { name: 'Swimming With Whales', album: 'Pelagic Journey', file: 'pelagic-journey/05-swimming-with-whales' },
    { name: 'Exhale', album: 'Multiverse', file: 'multiverse/07-exhale' },
    { name: 'Creation', album: 'Multiverse', file: 'multiverse/02-creation' },
    { name: 'Windy', album: 'Above the Clouds', file: 'above-the-clouds/02-windy' },
    { name: 'Fourth Dimension', album: 'Multiverse', file: 'multiverse/04-fourth-dimension' },
    { name: "Crow's Call", album: 'Endless Forest', file: 'endless-forest/10-crows-call' },
    { name: 'Carousel', album: 'Dino Land', file: 'dino-land/13-carousel' },
    { name: 'Lost Souls', album: 'Dino Land', file: 'dino-land/05-lost-souls' },
    { name: 'Frolic', album: 'Bloom', file: 'bloom/08-frolic' },
    { name: 'Lighthouse', album: 'Eye of the Storm', file: 'eye-of-the-storm/04-lighthouse' },
    { name: 'There Was Nothing I Could Do', album: 'Now or Never', file: 'now-or-never/08-there-was-nothing-i-could-do' },
  ] },
  { id: 'cozy-fireside-jazz', name: 'Cozy Fireside Jazz', tracks: [
    { name: 'Hot Chocolate', album: 'Snowbound', file: 'snowbound/06-hot-chocolate' },
    { name: 'Taking a Bath and Jumping Into Bed', album: 'Nostalgia and Moving On', file: 'nostalgia-and-moving-on/06-taking-a-bath-and-jumping-into-bed' },
    { name: 'Lost Paradise', album: 'Mellow Skies', file: 'mellow-skies/08-lost-paradise' },
    { name: 'Treat Time', album: 'Cat Nap', file: 'cat-nap/02-treat-time' },
    { name: 'Desert Rain', album: 'Sands of Time', file: 'sands-of-time/05-desert-rain' },
    { name: 'Field of Fireflies', album: 'Mellow Skies', file: 'mellow-skies/09-field-of-fireflies' },
    { name: 'Bliss', album: 'Above the Clouds', file: 'above-the-clouds/06-bliss' },
    { name: 'Wanderlust', album: 'Tranquil Trails', file: 'tranquil-trails/09-wanderlust' },
    { name: 'Frigid', album: 'Snowbound', file: 'snowbound/08-frigid' },
    { name: 'Warm Horizon', album: 'Mellow Skies', file: 'mellow-skies/01-warm-horizon' },
    { name: 'Opening the Window for Some Fresh Air', album: 'Indigo Dreams', file: 'indigo-dreams/06-opening-the-window-for-some-fresh-air' },
    { name: 'Transformation', album: 'Multiverse 2', file: 'multiverse-2/03-transformation' },
    { name: 'Box of Kittens', album: 'Brain Fog', file: 'brain-fog/05-box-of-kittens' },
    { name: 'Disassociate', album: 'Just Relax', file: 'just-relax/04-disassociate' },
    { name: 'Flourish', album: 'Bloom', file: 'bloom/01-flourish' },
  ] },
  { id: 'study-jazz', name: 'Study Jazz', tracks: [
    { name: 'Bookworm', album: 'A Good Book', file: 'a-good-book/01-bookworm' },
    { name: 'Convergence', album: 'Multiverse 2', file: 'multiverse-2/12-convergence' },
    { name: 'The Portal', album: 'Sands of Time', file: 'sands-of-time/13-the-portal' },
    { name: 'Foggy Window', album: 'Just Relax', file: 'just-relax/05-foggy-window' },
    { name: 'Sigh', album: 'Nostalgia and Moving On', file: 'nostalgia-and-moving-on/04-sigh' },
    { name: 'Snow Angels', album: 'Snowbound', file: 'snowbound/07-snow-angels' },
    { name: "It's Going to Be a Good Day", album: 'Now or Never', file: 'now-or-never/04-its-going-to-be-a-good-day' },
    { name: 'Cat Nap', album: 'Cat Nap', file: 'cat-nap/01-cat-nap' },
    { name: 'Ice Skating', album: 'Snowbound', file: 'snowbound/03-ice-skating' },
    { name: 'Timeless', album: 'Sea of Stars', file: 'sea-of-stars/09-timeless' },
    { name: 'Manifestations of the Heart', album: 'Nostalgia and Moving On', file: 'nostalgia-and-moving-on/10-manifestations-of-the-heart' },
    { name: 'Just Relax', album: 'Just Relax', file: 'just-relax/02-just-relax' },
    { name: 'Loading Screen', album: 'Nostalgia and Moving On', file: 'nostalgia-and-moving-on/03-loading-screen' },
    { name: 'Summer Crush', album: 'A Good Book', file: 'a-good-book/05-summer-crush' },
    { name: 'Fluffy', album: 'Above the Clouds', file: 'above-the-clouds/04-fluffy' },
  ] },
  { id: 'city-jazz-after-dark', name: 'City Jazz After Dark', tracks: [
    { name: 'Downtown', album: 'City Nights 3', file: 'city-nights-3/02-downtown' },
    { name: 'Unreality', album: 'Multiverse 2', file: 'multiverse-2/08-unreality' },
    { name: "Who's There?", album: 'Endless Forest', file: 'endless-forest/09-whos-there' },
    { name: 'In the Walls', album: 'Cypress Manor', file: 'cypress-manor/09-in-the-walls' },
    { name: 'A Short Walk With You', album: 'Up All Night', file: 'up-all-night/01-a-short-walk-with-you' },
    { name: 'Turn Back', album: 'Endless Forest', file: 'endless-forest/05-turn-back' },
    { name: 'Rewind', album: 'Multiverse 2', file: 'multiverse-2/07-rewind' },
    { name: 'Endless Forest', album: 'Endless Forest', file: 'endless-forest/01-endless-forest' },
    { name: 'Come One, Come All', album: 'Dino Land', file: 'dino-land/01-come-one-come-all' },
    { name: 'Fake Mustache', album: 'A Good Book', file: 'a-good-book/09-fake-mustache' },
    { name: 'Ancient Trees', album: 'Endless Forest', file: 'endless-forest/02-ancient-trees' },
    { name: 'Distant Ships', album: 'Sea of Stars 2', file: 'sea-of-stars-2/06-distant-ships' },
    { name: 'Corner Store', album: 'City Nights 3', file: 'city-nights-3/04-corner-store' },
    { name: 'What Lies Beyond', album: 'Sands of Time', file: 'sands-of-time/14-what-lies-beyond' },
    { name: 'Learning to Love Myself', album: 'Now or Never', file: 'now-or-never/05-learning-to-love-myself' },
  ] },
  { id: 'upbeat-jazz', name: 'Upbeat Jazz', tracks: [
    { name: 'Happy', album: 'A Good Book', file: 'a-good-book/08-happy' },
    { name: 'Skeleton Dance', album: 'Cypress Manor', file: 'cypress-manor/05-skeleton-dance' },
    { name: 'Step Right Up', album: 'Dino Land', file: 'dino-land/06-step-right-up' },
    { name: 'Skyscrapers', album: 'City Nights 3', file: 'city-nights-3/05-skyscrapers' },
    { name: 'Ghosties', album: 'Cypress Manor', file: 'cypress-manor/03-ghosties' },
    { name: 'Beach Resort', album: 'Just Relax', file: 'just-relax/01-beach-resort' },
    { name: 'Bayou Blues', album: 'Cypress Manor', file: 'cypress-manor/08-bayou-blues' },
    { name: 'This Feeling', album: 'Indigo Dreams', file: 'indigo-dreams/02-this-feeling' },
    { name: 'Paradox', album: 'Multiverse 2', file: 'multiverse-2/11-paradox' },
    { name: 'Chugging Along', album: 'Night Train', file: 'night-train/05-chugging-along' },
    { name: 'Downpour', album: 'Eye of the Storm', file: 'eye-of-the-storm/02-downpour' },
    { name: 'Tricks', album: 'Endless Forest', file: 'endless-forest/03-tricks' },
    { name: 'Trying Something New', album: 'Now or Never', file: 'now-or-never/06-trying-something-new' },
    { name: 'Shopping Spree', album: 'Snowbound', file: 'snowbound/09-shopping-spree' },
    { name: 'Uninvited', album: 'Cypress Manor', file: 'cypress-manor/13-uninvited' },
  ] },
];
const channelOf = (id) => CHANNELS.find((c) => c.id === id);
export const trackUrl = (t) => `${HOST}${t.file}.mp3`;

const WAIT = 20000; // ms

/**
 * Phát lần lượt, hết kênh thì quay lại đầu. Bài lỗi thì sang bài sau; lỗi liền cả một vòng thì dừng.
 * Chờ tải quá `WAIT` thì cũng dừng, không sang bài sau: mạng rớt thì bài nào cũng treo. Bấm phát thì tải lại đúng bài, từ chỗ đang nghe.
 * Không tải gì trước lần bấm phát đầu tiên.
 * @param {HTMLAudioElement} audio @param {() => void} draw gọi mỗi khi trạng thái đổi @param {string} id kênh lúc đầu, không có thì Rainy Day Jazz
 */
export function createRadio(audio, draw, id) {
  let fails = 0, loaded = false;
  /** @type {{track: object, at: number}|null} */ let held = null; // bài và giây đang nghe lúc mạng treo, giữ tới khi có bài phát được hoặc người dùng đổi bài
  /** @type {ReturnType<typeof setTimeout>|undefined} */ let timer;
  const r = {
    channel: channelOf(id) ?? channelOf('rainy-day-jazz') ?? CHANNELS[0],
    i: 0,         // bài thứ mấy trong kênh
    on: false,     // người dùng muốn nghe
    busy: false,   // đang chờ tải
    failed: false, // đã dừng vì hết một vòng không bài nào phát được, hoặc chờ quá lâu
    get track() { return r.channel.tracks[r.i]; },
    get skipping() { return fails > 0; },
    toggle() {
      if (r.on) { r.on = false; r.busy = false; audio.pause(); changed(); }
      else { fails = 0; start(); }
    },
    /** @param {number} d 1 là bài sau, -1 là bài trước */
    step(d) { fails = 0; held = null; move(d); if (r.on) start(); else changed(); },
    /** Sang kênh khác, từ bài đầu; id lạ thì bỏ qua. @param {string} id */
    tune(id) { const c = channelOf(id); if (c && c !== r.channel) { r.channel = c; r.i = 0; r.step(0); } },
  };
  /** Mọi thay đổi trạng thái đi qua đây: chỉ có hẹn giờ khi đang chờ tải, và chỉ một cái. */
  const changed = () => {
    if (!r.busy) { clearTimeout(timer); timer = undefined; } else timer ??= setTimeout(stuck, WAIT);
    draw();
  };
  const stuck = () => {
    held = { track: r.track, at: audio.currentTime }; loaded = false;
    r.on = false; r.busy = false; r.failed = true; // trước `pause()`, để sự kiện `pause` không báo thêm lần nữa
    audio.pause(); changed();
  };
  const move = (d) => { r.i = (r.i + d + r.channel.tracks.length) % r.channel.tracks.length; loaded = false; r.failed = false; };
  const start = () => {
    r.on = true; r.busy = true; r.failed = false;
    clearTimeout(timer); timer = undefined; // bài mới thì chờ lại từ đầu
    if (!loaded) {
      audio.src = trackUrl(r.track); loaded = true;
      audio.currentTime = held?.track === r.track ? held.at : 0; // luôn gán: vị trí đặt trước khi có metadata không mất khi đổi `src`
    }
    // Đổi bài giữa chừng làm play() cũ bị hủy (AbortError), file lỗi thì có sự kiện `error` lo. Chỉ còn trường hợp trình duyệt không cho phát.
    audio.play().catch((e) => { if (e.name === 'NotAllowedError') { r.on = false; r.busy = false; changed(); } });
    changed();
  };
  audio.addEventListener('playing', () => { r.busy = false; changed(); });
  // chạy được vài giây mới tính là bài tốt: bài nào cũng kêu một chút rồi lỗi thì vẫn phải dừng sau một vòng
  audio.addEventListener('timeupdate', () => { if (r.on && !r.busy && audio.currentTime > 3) { fails = 0; held = null; } });
  audio.addEventListener('waiting', () => { if (r.on) { r.busy = true; changed(); } });
  audio.addEventListener('ended', () => { move(1); start(); });
  audio.addEventListener('error', () => {
    loaded = false;
    if (!r.on) return;
    fails++; move(1);
    if (fails < r.channel.tracks.length) return start();
    fails = 0; r.on = false; r.busy = false; r.failed = true; changed();
  });
  // phím nhạc trên bàn phím, tai nghe: trình duyệt tự dừng hoặc phát
  audio.addEventListener('pause', () => { if (r.on && audio.paused && !audio.ended) { r.on = false; r.busy = false; changed(); } });
  audio.addEventListener('play', () => {
    if (r.on || audio.paused) return;
    if (!loaded) return start(); // đã đổi bài lúc dừng: thẻ audio còn giữ bài cũ
    r.on = true; changed();
  });
  return r;
}
