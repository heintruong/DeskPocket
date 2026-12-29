import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApart } from '../../apart.js';

// Repo tạm với `git` thật và thư mục nhà giả, cho apart.test.mjs và apart-guard.test.mjs. Số ca là số dòng của bảng ở docs/plans/2026-12-29-worktree.md.
export const real = fs.realpathSync.native;
const tmps = [];
export const tmp = (name = 'dp-apart-') => { const d = real(fs.mkdtempSync(path.join(os.tmpdir(), name))); tmps.push(d); return d; };
process.on('exit', () => tmps.forEach(d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {} }));
const SBX = '/usr/bin/sandbox-exec', mac = process.platform === 'darwin';
/** Sandbox của `git` trên macOS. Rỗng: hệ khác, hay test đang chạy trong một sandbox khác nên không lồng được; khi đó các ca chạy như trên Linux, và apart-box.test.mjs bỏ qua. */
export const BOX = mac && !spawnSync(SBX, ['-p', '(version 1)(allow default)(deny network*)', '/usr/bin/true']).status ? SBX : '';
/** `opts` để một script `sh` đứng giữa daemon và `git`; `$REAL "$@"` là chạy thật. macOS: đứng trước `sandbox-exec`, vì sandbox không cho chạy một `git` giả. */
export const between = (bin, script) => {
  const real = BOX || execFileSync('which', ['git'], { encoding: 'utf8' }).trim(), f = path.join(bin, BOX ? 'sandbox' : 'git');
  fs.writeFileSync(f, `#!/bin/sh\nREAL='${real}'\n${script}\n`, { mode: 0o755 });
  return BOX ? { box: f } : { box: '', env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH } };
};
export const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
export const put = (dir, f, text = f) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
export const commit = (dir, msg = 'x') => { git(dir, 'add', '-A'); git(dir, '-c', 'user.name=a', '-c', 'user.email=a@b.c', 'commit', '--allow-empty', '-qm', msg); return git(dir, 'rev-parse', 'HEAD'); };
/** Repo có một commit, và chỗ tạo bản riêng với thư mục nhà riêng. */
export function set({ name = 'repo', files = ['a.txt'], opts = {} } = {}) {
  const box = tmp(), home = path.join(box, 'nha'), repo = path.join(box, name);
  fs.mkdirSync(home); fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  files.forEach(f => put(repo, f));
  if (files.length) commit(repo);
  return { box, home, repo, root: path.join(home, '.deskpocket-wt'), apart: createApart({ home, box: BOX, ...opts }) };
}
export const refs = repo => git(repo, 'for-each-ref', '--format=%(refname)');
export const trees = repo => git(repo, 'worktree', 'list', '--porcelain').match(/^worktree /gm).length;
/** Trả đúng mã, và không để lại gì trong repo hay trên đĩa. */
export async function refuses(s, code, cwd = s.repo, title = 'việc') {
  const had = [refs(s.repo), trees(s.repo)];
  assert.deepEqual(await s.apart.create(cwd, title), { code });
  assert.deepEqual([refs(s.repo), trees(s.repo)], had, 'repo như cũ');
  if (fs.existsSync(s.root) && !fs.lstatSync(s.root).isSymbolicLink()) assert.deepEqual(fs.readdirSync(s.root), []);
}
/** Lệnh ghi dấu là nó đã chạy. Git chạy nó qua `sh`, trên Windows cũng vậy. */
export const trap = (box, name) => { const f = path.join(box, 'RAN-' + name).replaceAll('\\', '/'); return { cmd: `touch '${f}'; cat`, ran: () => fs.existsSync(f) }; };
