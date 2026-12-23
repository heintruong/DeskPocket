// @ts-check
// Công cụ riêng của DeskPocket cho Claude, chạy ngay trong daemon. Chúng chỉ đưa chữ lên bàn: không đọc, không ghi gì trên máy, nên
// được dùng không phải hỏi. Mọi thứ Claude đưa vào là dữ liệu chưa đáng tin: kiểm ở đây, còn giao diện hiển thị như nội dung lạ.
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

export const MAX_DOC = 200000; // ký tự
const MAX_TITLE = 200, MAX_REF = 40, MAX_DETAIL = 2000, MAX_ITEMS = 100, MAX_MARK = 120;
export const MAX_MARKS = 20; // mốc Claude đặt trong một lượt
export const DESK_TOOLS = ['mcp__desk__document', 'mcp__desk__list', 'mcp__desk__mark']; // đúng tên, không theo tiền tố

// Lời mô tả đã đo với Claude thật (docs/plans/2026-12-22-lat-2-card-la-mot-viec.md, "Mốc 2 và 3"). Đổi chữ nào thì đo lại.
const ABOUT = `Put a document on the user's desk, next to this conversation, where they can read, keep and compare versions of it.
Use it ONLY when the user asks for a document as the result: a report, guide, spec, proposal, letter, mockup or web page they will read or keep, and did not ask for a file.
Do NOT use it for ordinary answers, explanations, summaries of what you did, plans or short lists: write those as text.
If the user wants a file in the working folder, write the file instead: new .md and .html files show up on the desk by themselves, so never do both.
Calling it again with the same title replaces that document with a new version. Always pass the full content. Afterwards do not repeat the content in your reply; one or two sentences are enough.`;

const ABOUT_LIST = `Show a list of separate work items as rows on the desk; the user can open any row as its own card. ALWAYS call this instead of writing the items as text whenever your answer is two or more things the user may act on one by one: tickets, tasks, unfinished items, bugs, review findings, suggestions to choose from. After calling it, do not repeat the items in text.
This includes a review: when the user asks you to review or find problems and you found two or more, call this with one row per problem (location, reason and fix in its detail) instead of writing them as headings, bullets or a table.
Do NOT call it when the user asks what something is, what it does or how it works: answer in text, even if you notice problems on the way.`;

// Chưa đo với Claude thật: docs/plans/2026-12-23-tien-do.md, việc 4.
const ABOUT_MARK = `Put one milestone on the user's desk: a single line that tells them, without opening the conversation, how far this piece of work has come.
Use it during work with several steps, at the turning points the desk cannot see by itself: you found the cause, you chose an approach, a large part is finished, something unexpected changed the plan. A whole task usually has 2 to 6.
Do NOT use it when you simply answer a question or explain something, nor for single actions (reading a file, running a command, one edit). Do not repeat a todo, a changed file, a document or the end of your turn: the desk already shows those.
Say what you found or decided, not what you are about to do. Then keep working: it does not replace anything in your reply.`;

const no = (/** @type {string} */ text) => ({ content: [{ type: /** @type {const} */ ('text'), text }], isError: true });

/** @param {(d: {id: string, title: string, kind: 'md'|'html', content: string}) => void} show */
export const documentTool = (show) => async (/** @type {any} */ a) => {
  const title = typeof a?.title === 'string' ? a.title.replace(/\s+/g, ' ').trim() : '';
  if (!title || title.length > MAX_TITLE) return no(`The title must be 1 to ${MAX_TITLE} characters.`);
  if (a.kind !== 'md' && a.kind !== 'html') return no('kind must be "md" or "html".');
  if (typeof a.content !== 'string' || !a.content.trim()) return no('The content is empty.');
  if (a.content.length > MAX_DOC) return no(`The document is too long: ${a.content.length} characters, the limit is 200,000. Shorten it or split it into several documents.`);
  show({ id: 'doc:' + title, title, kind: a.kind, content: a.content });
  return { content: [{ type: /** @type {const} */ ('text'), text: 'The document is on the desk.' }] };
};

/** @typedef {{title: string, detail: string, ref: string}} Row */
/**
 * Dòng nào sai thì trả cả danh sách về cho Claude sửa, không cắt bớt: chữ trong dòng sau này thành lời giao việc, người dùng phải
 * thấy đủ. Cùng giới hạn với `split` trong sessions.js. @param {(l: {id: string, title: string, items: Row[]}) => void} show
 */
export const listTool = (show) => async (/** @type {any} */ a) => {
  const line = (/** @type {any} */ v) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  const title = line(a?.title);
  if (!title || title.length > MAX_TITLE) return no(`The title must be 1 to ${MAX_TITLE} characters.`);
  if (!Array.isArray(a.items) || !a.items.length || a.items.length > MAX_ITEMS) return no(`items must have 1 to ${MAX_ITEMS} rows.`);
  /** @type {Row[]} */ const items = [];
  for (const [i, x] of a.items.entries()) {
    const it = { title: line(x?.title), detail: x?.detail ?? '', ref: line(x?.ref ?? '') };
    if (!it.title || it.title.length > MAX_TITLE) return no(`Row ${i + 1}: the title must be 1 to ${MAX_TITLE} characters.`);
    if (typeof it.detail !== 'string' || it.detail.length > MAX_DETAIL) return no(`Row ${i + 1}: the detail must be text of at most ${MAX_DETAIL} characters.`);
    if (it.ref.length > MAX_REF) return no(`Row ${i + 1}: the ref must be at most ${MAX_REF} characters.`);
    items.push(it);
  }
  show({ id: 'list:' + title, title, items });
  return { content: [{ type: /** @type {const} */ ('text'), text: 'The list is on the desk and the user can read every row. Do not write the items again: finish with one or two sentences.' }] };
};

/** Mốc trên card Tiến độ. `show` trả false khi lượt này đã đủ mốc. @param {(text: string) => boolean} show */
export const markTool = (show) => async (/** @type {any} */ a) => {
  const text = typeof a?.text === 'string' ? a.text.replace(/\s+/g, ' ').trim() : '';
  if (!text || [...text].length > MAX_MARK) return no(`The text must be one line of 1 to ${MAX_MARK} characters.`);
  if (!show(text)) return no(`This turn already has ${MAX_MARKS} milestones, the limit. Keep working without adding more.`);
  return { content: [{ type: /** @type {const} */ ('text'), text: 'The milestone is on the desk. Keep working.' }] };
};

/** @param {{document: (d: {id: string, title: string, kind: 'md'|'html', content: string}) => void, list: (l: {id: string, title: string, items: Row[]}) => void, mark: (text: string) => boolean}} on */
export const deskTools = ({ document, list, mark }) => createSdkMcpServer({ name: 'desk', alwaysLoad: true, tools: [
  tool('document', ABOUT, {
    title: z.string().describe('Short name of the document, in the language of the user'),
    kind: z.enum(['md', 'html']).describe('md: Markdown. html: one self-contained page; scripts run, but nothing can be loaded from the network'),
    content: z.string().describe('The whole document, at most 200,000 characters'),
  }, documentTool(document)),
  tool('list', ABOUT_LIST, {
    title: z.string().describe('Short name of the list, in the language of the user'),
    items: z.array(z.object({
      title: z.string().describe('What to do, one line'),
      detail: z.string().optional().describe('What someone needs to know to do it, at most 2,000 characters. It becomes the opening message of the new card, so make it stand on its own'),
      ref: z.string().optional().describe('Ticket id such as DEV-142, only if the source has one'),
    })).describe('One row per item, at most 100'),
  }, listTool(list)),
  tool('mark', ABOUT_MARK, {
    text: z.string().describe('One line, at most 120 characters, in the language of the user'),
  }, markTool(mark)),
] });
