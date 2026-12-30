// @ts-check
// Tiến trình con của daemon/terminal.js, chạy với môi trường của một tab: `list <chỗ tạm> <chỗ cất dữ liệu>` hoặc `read <mã phiên> <json>`. In một JSON ra stdout.
import { getSessionInfo, getSessionMessages, listSessions } from '@anthropic-ai/claude-agent-sdk';
import { MAX_LIST, cardOf, isSession } from './terminal.js';
import { trueCase, unfitFolder } from './security.js';

const [, , what, a, more] = process.argv;
const name = (/** @type {any} */ s) => String(s.customTitle || s.firstPrompt || s.summary || '').replace(/\s+/g, ' ').trim().slice(0, 200);

async function read() {
  const info = isSession(a) ? await getSessionInfo(a) : undefined;
  if (!info?.cwd) return { code: 'term-gone' };
  const { status, model, effort } = JSON.parse(more);
  const card = cardOf({ info, messages: await getSessionMessages(a), status, cfg: { model, effort } });
  return card ? { card } : { code: 'term-empty' };
}
async function list() {
  /** @type {Map<string, string|null>} */ const seen = new Map(); // mỗi thư mục hỏi đĩa một lần
  const out = [];
  for (const s of await listSessions({ includeProgrammatic: false })) { // false bỏ phiên của chính các card (và của `claude -p`)
    if (!s.cwd) continue;
    if (!seen.has(s.cwd)) { const f = trueCase(s.cwd); seen.set(s.cwd, unfitFolder(f, a, more || null) ? null : f); }
    const folder = seen.get(s.cwd);
    if (folder && out.push({ id: s.sessionId, name: name(s), folder, at: s.lastModified }) === MAX_LIST) break;
  }
  return out;
}
process.stdout.write(JSON.stringify(what === 'list' ? await list() : await read()));
