// Nạp trước server.js (`node --import`): việc hẹn mỗi giờ không tự chạy mà chạy khi bài test gửi 'hour' qua IPC, khỏi chờ một tiếng thật.
const real = globalThis.setInterval, hourly = [];
globalThis.setInterval = /** @type {any} */ ((fn, ms, ...rest) => {
  if (ms !== 3600_000) return real(fn, ms, ...rest);
  hourly.push(fn);
  return real(() => {}, ms);
});
process.on('message', (m) => { if (m === 'hour') hourly.forEach((f) => f()); });
