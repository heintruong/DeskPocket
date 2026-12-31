#!/usr/bin/env node
// Run every check, one after another: check.mjs, each scripts/*-test.mjs, then the daemon's tests.
//   node scripts/test.mjs
// A failing or hanging one does not stop the rest; exits 1 with the list of what failed. Only exit codes count.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const runs = ['check.mjs', ...readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('-test.mjs')).sort()].map(f => [`scripts/${f}`]);
runs.push(['--test', 'daemon/test/*.test.mjs']); // mẫu tên, không phải thư mục: Node trên Windows hiểu thư mục là một module

const limitOf = (/** @type {string[]} */ args) => args[0] === '--test' ? 1200 : 240; // seconds a run may take. The daemon's take two minutes on a Mac and close to eleven (645 s, 31/12) on a 4-core Windows PC: git runs for real in many of them
const failed = [];
for (const args of runs) {
  const name = `node ${args.join(' ')}`;
  console.log(`\n▶ ${name}`);
  if (args[0] === '--test' && !existsSync(new URL('../daemon/node_modules', import.meta.url))) {
    console.error('✕ thiếu daemon/node_modules: chạy `node scripts/setup.mjs` trước');
    failed.push(name);
    continue;
  }
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', timeout: limitOf(args) * 1000 });
  if (r.error?.code === 'ETIMEDOUT') failed.push(`${name} (quá ${limitOf(args)} giây, đã dừng)`);
  else if (r.status !== 0) failed.push(name);
}

if (failed.length) { console.error(`\n✕ ${failed.length}/${runs.length} bài hỏng:\n  ${failed.join('\n  ')}`); process.exit(1); }
console.log(`\n✓ Qua hết ${runs.length} bài`);
