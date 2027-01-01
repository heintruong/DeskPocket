// API model giả trên localhost cho các bài chạy bản Claude Code thật đi kèm SDK. Không gọi Claude thật.
import http from 'node:http';
import { randomUUID } from 'node:crypto';

/** Lần lượt gọi từng công cụ trong `calls` ([tên, tham số] hoặc hàm nhận yêu cầu rồi trả như vậy), hết thì trả lời bằng chữ. `seen`: tên các công cụ model thấy. */
export async function api(calls) {
  const seen = [], srv = http.createServer((q, s) => {
    let b = ''; q.on('data', d => { b += d; }).on('end', () => {
      if (!q.url.startsWith('/v1/messages') || q.url.includes('count_tokens')) { s.writeHead(200, { 'content-type': 'application/json' }); return s.end('{"input_tokens":1}'); }
      const j = JSON.parse(b), n = j.messages.flatMap(m => Array.isArray(m.content) ? m.content : []).filter(x => x.type === 'tool_result').length;
      if (j.tools?.length) seen.push(j.tools.map(t => t.name));
      const x = j.tools?.length ? calls[n] : null, c = typeof x === 'function' ? x(j) : x, e = (type, d) => s.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
      s.writeHead(200, { 'content-type': 'text/event-stream' });
      e('message_start', { message: { id: 'm' + randomUUID(), type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      e('content_block_start', { index: 0, content_block: c ? { type: 'tool_use', id: 'toolu_' + n, name: c[0], input: {} } : { type: 'text', text: '' } });
      e('content_block_delta', { index: 0, delta: c ? { type: 'input_json_delta', partial_json: JSON.stringify(c[1]) } : { type: 'text_delta', text: 'xong' } });
      e('content_block_stop', { index: 0 }); e('message_delta', { delta: { stop_reason: c ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } }); e('message_stop', {}); s.end();
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); srv.unref(); // ca hỏng trước khi gọi `close` thì bài vẫn thoát được
  return { seen, url: 'http://127.0.0.1:' + srv.address().port, close: () => srv.close() };
}
