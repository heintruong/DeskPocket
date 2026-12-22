// Bộ nhân vật "Công nhân": sprite sheet PNG 32×32, tự vẽ cho DeskPocket. Sinh bởi scripts/draw-people.py, đừng sửa tay.
const sheet = f => new URL('./workers/' + f, import.meta.url).href;

const SHEETS = {
  builder: { label: 'Thợ xây', src: sheet('builder.png'),
    swap: {"skin": ["#FFE3CC", "#F2B79B", "#FFA9A6"], "hair": ["#FFC93C", "#D4A540", "#A67E44", "#FFE194"], "top": ["#FF7A33", "#D46639", "#FFB68F"], "pants": ["#3E5A9A", "#3A4B8A"], "shoes": ["#7A4E2E", "#5A383C", "#A2836D"]} },
  engineer: { label: 'Kỹ sư công trình', src: sheet('engineer.png'),
    swap: {"skin": ["#FFE3CC", "#F2B79B", "#FFA9A6"], "hair": ["#F1F3FA", "#C9C7D8", "#9D96B3", "#F7F8FC"], "top": ["#4F9BD9", "#4880BE", "#9EC8EA"], "pants": ["#4A4E78", "#43426F"], "shoes": ["#5B4A3E", "#473545", "#8C8078"], "accent": ["#3F8FE8", "#3A71C2", "#B2D2F6"]} },
  welder: { label: 'Thợ hàn', src: sheet('welder.png'),
    swap: {"skin": ["#FFE3CC", "#F2B79B", "#FFA9A6"], "hair": ["#E85A4A", "#C24C4B", "#983D4D", "#F2A49B"], "top": ["#8A6A4A", "#77594B", "#BFAD9B"], "pants": ["#3E4470", "#3A3A69"], "shoes": ["#3A3757", "#342A54", "#757389"]} },
  miner: { label: 'Thợ mỏ', src: sheet('miner.png'),
    swap: {"skin": ["#FFE3CC", "#F2B79B", "#FFA9A6"], "hair": ["#4FA36B", "#488766", "#3F6860", "#9ECCAE"], "top": ["#C9504A", "#A9444B"], "pants": ["#4A6FB8", "#435BA1"], "shoes": ["#5B3F2E", "#472F3C", "#8C796D"], "accent": ["#5FE0F0", "#BFF3F9"]} },
};

const STATES = {
  idle: { fps: 4, row: 0, frames: 8 },
  think: { fps: 3, row: 1, frames: 4 },
  type: { fps: 7, row: 2, frames: 4 },
  wait: { fps: 4, row: 3, frames: 2 },
  done: { fps: 4, row: 4, frames: 2 },
  panic: { fps: 8, row: 5, frames: 2 },
};

const LABELS = { state: { idle: 'Rảnh', think: 'Nghĩ', type: 'Làm', wait: 'Gọi', done: 'Xong', panic: 'Hoảng' } };

const PRESETS = [
  {"id": "builder", "name": "Gạch", "sheet": "builder", "skin": "#FFE3CC", "hair": "#FFC93C", "top": "#FF7A33", "pants": "#3E5A9A", "shoes": "#7A4E2E"},
  {"id": "engineer", "name": "Thước", "sheet": "engineer", "skin": "#FFE3CC", "hair": "#F1F3FA", "top": "#4F9BD9", "pants": "#4A4E78", "shoes": "#5B4A3E", "accent": "#3F8FE8"},
  {"id": "welder", "name": "Lửa", "sheet": "welder", "skin": "#FFE3CC", "hair": "#E85A4A", "top": "#8A6A4A", "pants": "#3E4470", "shoes": "#3A3757"},
  {"id": "miner", "name": "Than", "sheet": "miner", "skin": "#FFE3CC", "hair": "#4FA36B", "top": "#C9504A", "pants": "#4A6FB8", "shoes": "#5B3F2E", "accent": "#5FE0F0"},
];

export default { id: 'workers', name: 'Công nhân', kind: 'sheet', SCALE: 2, SEAT: 29, GRID: { w: 32, h: 32 }, SHEETS, STATES, LABELS, PRESETS };
