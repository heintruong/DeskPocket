// @ts-check
// Tiến trình con của daemon/terminal.js, chạy với môi trường của một tab: `list` hoặc `read <mã phiên> <json>`. In một JSON ra stdout.
import { getSessionInfo, getSessionMessages, listSessions } from '@anthropic-ai/claude-agent-sdk';
import { MAX_LIST, cardOf, isSession } from './terminal.js';

const [, , what, session, more] = process.argv;
const name = (/** @type {any} */ s) => String(s.customTitle || s.firstPrompt || s.summary || '').replace(/\s+/g, ' ').trim().slice(0, 200);

async function read() {
  const info = isSession(session) ? await getSessionInfo(session) : undefined;
  if (!info?.cwd) return { code: 'term-gone' };
  const { status, model, effort } = JSON.parse(more);
  const card = cardOf({ info, messages: await getSessionMessages(session), status, cfg: { model, effort } });
  return card ? { card } : { code: 'term-empty' };
}
// includeProgrammatic: false bỏ phiên của chính các card (và của `claude -p`)
const list = async () => (await listSessions({ limit: MAX_LIST, includeProgrammatic: false })).filter((s) => s.cwd).map((s) => ({ id: s.sessionId, name: name(s), folder: s.cwd, at: s.lastModified }));
process.stdout.write(JSON.stringify(what === 'list' ? await list() : await read()));
