// Bộ nhân vật "Dân văn phòng": sprite sheet PNG 32×32, tự vẽ cho DeskPocket. Sinh bởi scripts/draw-people.py, đừng sửa tay.
const sheet = f => new URL('./office/' + f, import.meta.url).href;

const SHEETS = {
  dev: { label: 'Lập trình viên', src: sheet('dev.png'),
    swap: {"skin": ["#FFE3CC", "#F2B79B", "#FFA9A6"], "hair": ["#4C4680", "#453C76", "#3E326C", "#9D99B9"], "top": ["#4F78E8", "#4864CA", "#9EB5F2"], "pants": ["#3E4470", "#3A3A69"], "shoes": ["#EEF1FA", "#A099B6", "#F3F5FC"], "accent": ["#5FEFB0", "#52B998", "#BFF9DF"]} },
  boss: { label: 'Sếp', src: sheet('boss.png'),
    swap: {"skin": ["#FFE3CC", "#F2B79B", "#FFA9A6"], "hair": ["#B9BECF", "#9C9CB6"], "top": ["#46507E", "#404475", "#999FB8"], "pants": ["#363E66", "#333561"], "shoes": ["#2E2B48", "#2C234B", "#6D6B7F"]} },
  acct: { label: 'Kế toán', src: sheet('acct.png'),
    swap: {"skin": ["#FFE3CC", "#F2B79B", "#FFA9A6"], "hair": ["#6B4632", "#5E3C38", "#50323F", "#AE998E"], "top": ["#8FB4E8", "#7B94CA", "#C1D6F2"], "pants": ["#4A4E78", "#43426F"], "shoes": ["#6B4433", "#51323F", "#977C70"], "accent": ["#E8475F", "#B83B5B"]} },
  sleepy: { label: 'Nhân viên thiếu ngủ', src: sheet('sleepy.png'),
    swap: {"skin": ["#FFE3CC", "#F2B79B", "#FFA9A6"], "hair": ["#D08A45", "#AF7347", "#8A594A", "#E5BF99"], "top": ["#8FA3D9", "#7B87BE", "#C1CCEA"], "pants": ["#5B4A3E", "#503F42"], "shoes": ["#F2F4FA", "#A29BB6", "#F6F7FC"], "accent": ["#46C3B0", "#3F9898"]} },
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
  {"id": "dev", "name": "Bin", "sheet": "dev", "skin": "#FFE3CC", "hair": "#4C4680", "top": "#4F78E8", "pants": "#3E4470", "shoes": "#EEF1FA", "accent": "#5FEFB0"},
  {"id": "boss", "name": "Sếp Hòa", "sheet": "boss", "skin": "#FFE3CC", "hair": "#B9BECF", "top": "#46507E", "pants": "#363E66", "shoes": "#2E2B48"},
  {"id": "acct", "name": "Tín", "sheet": "acct", "skin": "#FFE3CC", "hair": "#6B4632", "top": "#8FB4E8", "pants": "#4A4E78", "shoes": "#6B4433", "accent": "#E8475F"},
  {"id": "sleepy", "name": "Gà Gật", "sheet": "sleepy", "skin": "#FFE3CC", "hair": "#D08A45", "top": "#8FA3D9", "pants": "#5B4A3E", "shoes": "#F2F4FA", "accent": "#46C3B0"},
];

export default { id: 'office', name: 'Dân văn phòng', kind: 'sheet', SCALE: 2, SEAT: 29, GRID: { w: 32, h: 32 }, SHEETS, STATES, LABELS, PRESETS };
