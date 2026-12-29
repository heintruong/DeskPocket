// Nạp bằng `node --import` trước daemon/server.js: máy giả có đúng một mạng Tailscale `100.101.102.103` và một Wi-Fi, để test không cần địa chỉ thật và không mở cổng nào ra ngoài.
// Cổng nghe ở địa chỉ đó thành 127.0.0.1:$DP_TEST_DIRECT; yêu cầu tới cổng ấy như từ máy `x-test-peer`, không nói thì từ một điện thoại. Nghe ở bất kỳ địa chỉ nào khác, hay không nói địa chỉ (mọi mạng), thì hỏng luôn.
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';

const v4 = (address, internal = false) => ({ address, family: 'IPv4', internal });
os.networkInterfaces = () => ({ lo0: [v4('127.0.0.1', true)], utun4: [v4('100.101.102.103')], en0: [v4('192.168.1.20')] });
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (a, b, c) {
  const o = typeof a === 'object' ? a : { port: a, host: b };
  if (o.host === '100.101.102.103') return listen.call(this, Number(process.env.DP_TEST_DIRECT), '127.0.0.1', c);
  if (o.host !== '127.0.0.1') throw new Error('test: nghe ở địa chỉ lạ ' + o.host);
  return listen.call(this, a, b, c);
};
const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (name, req, ...rest) {
  if (name === 'request' && req.socket.localPort === Number(process.env.DP_TEST_DIRECT)) Object.defineProperty(req.socket, 'remoteAddress', { value: req.headers['x-test-peer'] ?? '100.64.0.9', configurable: true });
  return emit.call(this, name, req, ...rest);
};
