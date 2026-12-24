// @ts-check
// Máy chủ MCP mà người dùng đã cài cho Claude Code: đọc cấu hình, quyết quyền từng công cụ, và giữ kín bí mật nằm trong cấu hình.
// Tiến trình MCP chạy NGOÀI sandbox, nên lớp bảo vệ là việc xin quyền. Luật: docs/ARCHITECTURE.md mục 7, điểm 18.
import fs from 'node:fs';
import { DESK_TOOLS } from './desk-tools.js';

export const JIRA = 't4c-jira';
const JIRA_READ = ['jira_search', 'jira_get_issue', 'jira_get_issue_images', 'jira_get_transitions'];
const ISSUE = /^[A-Za-z][A-Za-z0-9_]{0,99}(?:-\d{1,10}){1,9}$/; // mã task đi vào đường dẫn của Jira: không nhận gì khác
/** Có thể ghi vào Jira. Xét cả tên công cụ, vì người dùng có thể đặt tên máy chủ khác. @param {string} server @param {string} tool */
export const jiraWrite = (server, tool) => !JIRA_READ.includes(tool) && (server === JIRA || /^_*jira_/i.test(tool));
/** Một tham số như người dùng thấy trên thẻ xin quyền. @param {any} v */
export const argText = (v) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2)) ?? '';
const MAX_WRITE = 100_000; // ký tự của mọi tham số, như trên thẻ. Một comment của Jira tối đa 32.767 ký tự
// Hỏi từng lần, không có "cả card": ghi vào Jira, và tên không tách rõ được máy chủ (`mcp__a___x`: `a` hay `a_`), vì quyền "cả máy chủ" phải khớp đúng máy chủ
const eachTime = (/** @type {string} */ server, /** @type {string} */ tool) => !server || tool.startsWith('_') || jiraWrite(server, tool);

const obj = (/** @type {any} */ v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (/** @type {any} */ v) => typeof v === 'string' && v !== '';
const words = (/** @type {any} */ v) => v === undefined || (obj(v) && Object.values(v).every((x) => typeof x === 'string'));
/** `__` ngăn tên máy chủ với tên công cụ (`mcp__<máy chủ>__<công cụ>`), nên trong tên máy chủ thì không được có. @param {string} name @param {any} v */
const usable = (name, v) => /^[\w-]+$/.test(name) && !name.includes('__') && name !== 'desk' && obj(v)
  && (v.type === undefined || v.type === 'stdio' ? str(v.command) && (v.args === undefined || (Array.isArray(v.args) && v.args.every((/** @type {any} */ x) => typeof x === 'string'))) && words(v.env)
    : ['http', 'streamable-http', 'sse'].includes(v.type) && str(v.url) && words(v.headers));

/**
 * `mcpServers` mức người dùng trong file cấu hình của một instance. Không đọc được, hay một mục sai dạng, thì bỏ và **im lặng**: lỗi của
 * `JSON.parse` trích cả nội dung file. `${VAR}` do Claude Code khai triển (đã đo). `tools` là quyền mà cấu hình tự cho: bỏ. @param {string} file
 * @returns {Record<string, any>}
 */
export function readServers(file) {
  let all;
  try { all = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))?.mcpServers; } catch { return {}; }
  return Object.fromEntries(Object.entries(obj(all) ? all : {}).filter(([n, v]) => usable(n, v)).map(([n, { tools, ...v }]) => [n, v]));
}

/**
 * Hàm che **mọi chuỗi** trong cấu hình `servers` khỏi một câu báo lỗi, ở trường nào cũng vậy: nguyên văn, sau khi khai triển `${VAR}`, từng phần
 * của địa chỉ, header, đường dẫn, và dạng viết trong JSON. Chuỗi dưới 6 ký tự thì để yên, không thì câu lỗi nát vụn. Che nhầm vài chữ thường thì chấp nhận; chỉ dùng cho câu báo lỗi. @param {Record<string, any>} servers @param {NodeJS.ProcessEnv} [env]
 */
export function hider(servers, env = process.env) {
  /** @type {string[]} */ const raw = [];
  JSON.stringify(Object.values(servers), (_, v) => { if (typeof v === 'string') raw.push(v); return v; });
  const full = raw.map((s) => s.replace(/\$\{(\w+)(?::-([^}]*))?\}/g, (/** @type {string} */ m, /** @type {string} */ k, /** @type {string|undefined} */ d) => env[k] ?? d ?? m));
  const hidden = [...new Set([...raw, ...full].flatMap((s) => [s, ...s.split(/[\s?&=@:/\\]+/)]).flatMap((s) => [s, JSON.stringify(s).slice(1, -1)]))].filter((s) => s.length >= 6).sort((a, b) => b.length - a.length);
  return (/** @type {string} */ text) => hidden.reduce((t, s) => t.replaceAll(s, '•••'), text);
}

/**
 * Luật quyền cho công cụ MCP, theo **đúng tên**; không tin lời máy chủ tự khai (`readOnlyHint`). null: không phải công cụ MCP, hoặc của chính
 * DeskPocket. `forCard`: người dùng được chọn cho phép công cụ này, hoặc mọi công cụ `forCard` của máy chủ này, trong cả card. `why`: câu cho Claude khi bị từ chối; `code`: mã để giao diện chọn lời. @param {string} name @param {any} input
 * @returns {{act: 'allow'|'ask'|'deny', server: string, tool: string, forCard: boolean, why: string, code: string}|null}
 */
export function mcpRule(name, input) {
  if (!name.startsWith('mcp__') || DESK_TOOLS.includes(name)) return null;
  const [, server, tool] = /^mcp__(.+?)__(.+)$/s.exec(name) ?? [name, '', name];
  const is = (/** @type {'allow'|'ask'|'deny'} */ act, why = '', code = '') => ({ act, server, tool, forCard: act === 'ask' && !eachTime(server, tool), why, code });
  const long = jiraWrite(server, tool) && Object.entries(input ?? {}).reduce((n, [k, v]) => n + k.length + argText(v).length, 0) > MAX_WRITE; // người dùng phải thấy hết những gì sẽ ghi
  const ask = () => long ? is('deny', 'The user must see everything that is written to Jira, and this is too long to show. Nothing was changed. Write it shorter, or split it into several calls.', 'jira-long') : is('ask');
  if (server !== JIRA) return ask();
  if (/^jira_delete_issue$/i.test(tool)) return is('deny', 'DeskPocket does not delete Jira issues. Nothing was changed. Tell the user so.', 'jira-delete');
  const key = input?.issue_key;
  if (key === undefined ? /^jira_get_/.test(tool) && JIRA_READ.includes(tool) : typeof key !== 'string' || !ISSUE.test(key)) return is('deny', 'issue_key must be a single issue key such as DEV-142.', 'jira-key');
  return JIRA_READ.includes(tool) ? is('allow') : ask();
}
