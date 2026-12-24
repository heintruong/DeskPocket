// @ts-check
// Máy chủ MCP mà người dùng đã cài cho Claude Code: đọc cấu hình, quyết quyền từng công cụ, và giữ kín bí mật nằm trong cấu hình.
// Tiến trình MCP chạy NGOÀI sandbox, nên lớp bảo vệ là việc xin quyền. Luật: docs/ARCHITECTURE.md mục 7, điểm 18.
import fs from 'node:fs';
import { DESK_TOOLS } from './desk-tools.js';

export const JIRA = 't4c-jira';
const JIRA_READ = ['jira_search', 'jira_get_issue', 'jira_get_issue_images', 'jira_get_transitions'];
const ISSUE = /^[A-Za-z][A-Za-z0-9_]{0,99}-\d{1,10}$/; // mã task đi vào đường dẫn của Jira: không nhận gì khác
const EACH_TIME = ['bsk']; // một công cụ gộp nhiều thao tác, nên cho phép cả card là quá rộng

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
 * Hàm che mọi giá trị trong cấu hình `servers` khỏi một câu báo lỗi: nguyên văn, sau khi khai triển `${VAR}`, và từng phần của địa chỉ hay
 * header, và dạng viết trong JSON. Chuỗi dưới 6 ký tự thì để yên, không thì câu lỗi nát vụn. Chỉ dùng cho câu báo lỗi. @param {Record<string, any>} servers @param {NodeJS.ProcessEnv} [env]
 */
export function hider(servers, env = process.env) {
  const raw = Object.values(servers).flatMap((v) => [v.command, v.url, ...(v.args ?? []), ...Object.values(v.env ?? {}), ...Object.values(v.headers ?? {})]).filter(str);
  const full = raw.map((s) => s.replace(/\$\{(\w+)(?::-([^}]*))?\}/g, (/** @type {string} */ m, /** @type {string} */ k, /** @type {string|undefined} */ d) => env[k] ?? d ?? m));
  const hidden = [...new Set([...raw, ...full].flatMap((s) => [s, ...s.split(/:\/\/|[\s?&=@]+/)]).flatMap((s) => [s, JSON.stringify(s).slice(1, -1)]))].filter((s) => s.length >= 6).sort((a, b) => b.length - a.length);
  return (/** @type {string} */ text) => hidden.reduce((t, s) => t.replaceAll(s, '•••'), text);
}

/**
 * Luật quyền cho công cụ MCP, theo **đúng tên**; không tin lời máy chủ tự khai (`readOnlyHint`). null: không phải công cụ MCP, hoặc của chính
 * DeskPocket. `forCard`: người dùng được chọn cho phép công cụ này trong cả card. `why`: câu cho Claude khi bị từ chối. @param {string} name @param {any} input
 * @returns {{act: 'allow'|'ask'|'deny', server: string, tool: string, forCard: boolean, why: string}|null}
 */
export function mcpRule(name, input) {
  if (!name.startsWith('mcp__') || DESK_TOOLS.includes(name)) return null;
  const [, server, tool] = /^mcp__(.+?)__(.+)$/s.exec(name) ?? [name, '', name];
  const is = (/** @type {'allow'|'ask'|'deny'} */ act, why = '') => ({ act, server, tool, forCard: act === 'ask' && server !== '' && !EACH_TIME.includes(server), why });
  if (server !== JIRA) return is('ask');
  if (!JIRA_READ.includes(tool)) return is('deny', 'DeskPocket can only read Jira for now: searching, reading an issue, its images and its transitions. Nothing was changed. Tell the user so.');
  const key = input?.issue_key;
  return key === undefined || (typeof key === 'string' && ISSUE.test(key)) ? is('allow') : is('deny', 'issue_key must be a single issue key such as DEV-142.');
}
