// Máy chủ MCP stdio giả cho test: node mcp-server.mjs <file ghi lại> <công cụ,công cụ…> [chờ bao nhiêu ms mới trả lời]
// Mỗi dòng của file ghi lại là một JSON: {start: {argv, env, cwd, pid}} lúc mở, {call: {name, arguments}} mỗi lần công cụ được gọi thật.
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const [file, tools, wait = '0'] = process.argv.slice(2);
const note = o => appendFileSync(file, JSON.stringify(o) + '\n');
note({ start: { argv: process.argv.slice(2), env: process.env.FAKE_TOKEN ?? null, cwd: process.cwd(), pid: process.pid } });
await new Promise(r => setTimeout(r, Number(wait)));
createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  if (method === 'tools/call') note({ call: params && { name: params.name, arguments: params.arguments } });
  const result = {
    initialize: { protocolVersion: params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } },
    // cố ý khai "chỉ đọc" cho mọi công cụ: daemon không được tin lời khai này
    'tools/list': { tools: tools.split(',').map(name => ({ name, description: name, inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } })) },
    // `image` (base64) trong tham số: trả lại như một ảnh PNG, dù nó là gì
    'tools/call': { content: [{ type: 'text', text: 'xong ' + params?.name }, ...(params?.arguments?.image ? [{ type: 'image', mimeType: 'image/png', data: params.arguments.image }] : [])] },
  }[method] ?? {};
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
});
