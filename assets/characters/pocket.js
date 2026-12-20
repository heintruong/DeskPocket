// Character pack "Pocket": office chibis. Pure data, no code. Format: docs/CHARACTERS.md
// A character is drawn on a 16×23 pixel grid by stacking layers (strings of palette keys).
// '.' = transparent. Palette keys (colors come from the character config, shades are derived):
//   O outline  S skin  s skin shade  C cheek  E eye  W white  M mouth
//   H hair  h hair shade  w hair light   T top  t top shade   P pants  B shoes
//   A accent  a accent shade   L laptop lid  G laptop logo
// To add a hairstyle / outfit / accessory: add an entry below and a label in LABELS.

const GRID = { w: 16, h: 23 };

const BASE = { y: 3, rows: [
  '.....OOOOOO.....',
  '...OOSSSSSSOO...',
  '..OSSSSSSSSSSO..',
  '.OSSSSSSSSSSSSO.',
  '.OSSSSSSSSSSSSO.',
  'OSSSSSSSSSSSSSSO',
  'OSSSSSSSSSSSSSSO',
  'OSSSSSSSSSSSSSSO',
  'OSSSSSSSSSSSSSSO',
  '.OSSSSSSSSSSSSO.',
  '..OsSSSSSSSSsO..',
  '...OOssssssOO...',
  '....OTTTTTTO....',
  '...OTTTTTTTTO...',
  '...OTTTTTTTTO...',
  '...OttTTTTttO...',
  '....OPPPPPPO....',
  '....OPPOOPPO....',
  '...OBBBOOBBBO...',
  '...OOOO..OOOO...',
]};

const TOP = [
  '.....OOOOOO.....',
  '...OOHHHHHHOO...',
  '..OHHwwHHHHHHO..',
  '.OHHHHHHHHhHHHO.',
  '.OHHHHHHHhHHHHO.',
  'OHhHHhHHHHhHHhHO',
];

const HAIR = {
  short: [{ y: 3, rows: [...TOP, 'OHh..........hHO', 'OH............HO'] }],
  bob: [{ y: 3, rows: [...TOP,
    'OHh..........hHO', 'OHh..........hHO', 'OHh..........hHO', 'OHh..........hHO',
    'OHHh........hHHO', '.OOO........OOO.'] }],
  bun: [
    { y: 0, rows: ['......OOOO......', '.....OHwHHO.....', '.....OHHHhO.....'] },
    { y: 3, rows: [...TOP, 'OHh..........hHO', 'OH............HO'] },
  ],
  spiky: [
    { y: 1, rows: ['...O...OO...O...', '..OHO.OHHO.OHO..', '.OHHHOHHHHOHHHO.'] },
    { y: 4, rows: [...TOP.slice(1), 'OHh..........hHO', 'OH............HO'] },
  ],
};

const OUTFITS = {
  hoodie: [{ y: 15, rows: ['.....tttttt.....', '......W..W......'] }, { y: 18, rows: ['......tttt......'] }],
  tee: [{ y: 15, rows: ['.......SS.......'] }],
  jacket: [{ y: 15, rows: ['.....AWWWWA.....', '.....A.WW.A.....', '.....A....A.....', '.....a....a.....'] }],
};

const EYES = {
  open:  { y: 9,  rows: ['....WE....WE....', '....EE....EE....'] },
  blink: { y: 10, rows: ['....OO....OO....'] },
  happy: { y: 9,  rows: ['.....O....O.....', '....O.O..O.O....'] },
  side:  { y: 9,  rows: ['...WE....WE.....', '...EE....EE.....'] },
};
const CHEEKS = { y: 11, rows: ['...CC......CC...'] };
const MOUTH = {
  smile: { y: 12, rows: ['.......MM.......'] },
  open:  { y: 12, rows: ['.......OO.......', '.......MM.......'] },
};

const ACCESSORIES = {
  none: null,
  glasses: { y: 8, rows: ['...AAAA..AAAA...', '...A..AAAA..A...', '...A..A..A..A...', '...AAAA..AAAA...'] },
  headphones: { y: 2, rows: [
    '....AAAAAAAA....', '...A........A...', '..A..........A..', '.A............A.', '.A............A.',
    '.A............A.', 'aA............Aa', 'aA............Aa', 'aA............Aa', '.a............a.'] },
  catears: { y: 0, rows: ['..OO........OO..', '.OAAO......OAAO.', '.OAaAO....OAaAO.', '..OAaAO..OAaAO..'] },
};

const ARMS = {
  down:  { y: 16, rows: ['..OT........TO..', '..OT........TO..', '..OS........SO..', '...O........O...'] },
  typeA: { y: 16, rows: ['....OS....SO....'] },
  typeB: { y: 15, rows: ['....OS..........', '..........SO....'] },
  waveA: { y: 12, rows: ['..............SS', '.............TT.', '............TT..', '............T...',
                         '..OT............', '..OT............', '..OS............', '...O............'] },
  waveB: { y: 13, rows: ['..............SS', '.............TT.', '............TT..',
                         '..OT............', '..OT............', '..OS............', '...O............'] },
  cheer: { y: 12, rows: ['SS............SS', '.TT..........TT.', '..TT........TT..', '...T........T...'] },
};

const PROPS = {
  laptop: { y: 17, rows: ['..OOOOOOOOOOOO..', '..OLLLLLLLLLLO..', '..OLLLLGGLLLLO..', '.OOOOOOOOOOOOOO.'] },
};

// Animation states: frames are combinations of the layers above.
const idle = { arms: 'down' };
const STATES = {
  idle:  { fps: 4, frames: [idle, idle, idle, idle, idle, idle, idle, { arms: 'down', eyes: 'blink' }] },
  think: { fps: 3, frames: [{ arms: 'down', eyes: 'side' }, { arms: 'down', eyes: 'side' }, { arms: 'down', eyes: 'open' }, { arms: 'down', eyes: 'blink' }] },
  type:  { fps: 8, frames: [{ arms: 'typeA', prop: 'laptop' }, { arms: 'typeB', prop: 'laptop' }] },
  wait:  { fps: 4, frames: [{ arms: 'waveA', mouth: 'open' }, { arms: 'waveB', mouth: 'open' }] },
  done:  { fps: 4, frames: [{ arms: 'cheer', eyes: 'happy', mouth: 'open' }] },
  // optional: shown while the user is about to destroy the card
  panic: { fps: 8, frames: [{ arms: 'cheer', eyes: 'blink', mouth: 'open' }, { arms: 'cheer', eyes: 'open', mouth: 'open' }] },
};

const LABELS = {
  hairStyle: { short: 'Ngắn', bob: 'Bob', bun: 'Búi', spiky: 'Xù' },
  outfit: { hoodie: 'Hoodie', tee: 'Áo thun', jacket: 'Áo khoác' },
  accessory: { none: 'Không', glasses: 'Kính', headphones: 'Tai nghe', catears: 'Tai mèo' },
  state: { idle: 'Rảnh', think: 'Nghĩ', type: 'Gõ', wait: 'Gọi', done: 'Xong', panic: 'Hoảng' },
};

const PRESETS = [
  { id: 'mochi',  name: 'Mochi',  skin: '#FFE0CC', hair: '#6B4A3A', hairStyle: 'short', top: '#AEB8FF', outfit: 'hoodie', pants: '#4A4E69', shoes: '#5B5468', accent: '#FFB3C7', accessory: 'catears' },
  { id: 'peach',  name: 'Peach',  skin: '#FFD9C2', hair: '#E9805F', hairStyle: 'bob',   top: '#FFCBAA', outfit: 'tee',    pants: '#6C5B7B', shoes: '#8A5A44', accent: '#3B3140', accessory: 'glasses' },
  { id: 'matcha', name: 'Matcha', skin: '#F4CDB0', hair: '#2F2A3A', hairStyle: 'bun',   top: '#A8E6C4', outfit: 'jacket', pants: '#3E4A61', shoes: '#EDE7DD', accent: '#FFF4BF', accessory: 'none' },
  { id: 'butter', name: 'Butter', skin: '#FFE6D3', hair: '#E3AE3C', hairStyle: 'spiky', top: '#FFE290', outfit: 'hoodie', pants: '#5A6A8A', shoes: '#C0504D', accent: '#8C97F2', accessory: 'headphones' },
];

export default { id: 'pocket', name: 'Pocket · văn phòng', SCALE: 3, SEAT: 20, GRID, BASE, HAIR, OUTFITS, EYES, CHEEKS, MOUTH, ACCESSORIES, ARMS, PROPS, STATES, LABELS, PRESETS };
