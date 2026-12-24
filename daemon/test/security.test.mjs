import { WIN } from '../../scripts/fake-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import { checkHost, checkOrigin, newToken, staticPath, resolveFolder } from '../security.js';

test('checkHost', () => {
  assert.equal(checkHost('127.0.0.1:5180', 5180), true);
  assert.equal(checkHost('localhost:5180', 5180), true);
  assert.equal(checkHost('evil.com:5180', 5180), false);
  assert.equal(checkHost(undefined, 5180), false);
  assert.equal(checkHost('localhost:5181', 5180), false);
});

test('checkOrigin', () => {
  assert.equal(checkOrigin('http://localhost:5180', 5180), true);
  assert.equal(checkOrigin('http://127.0.0.1:5180', 5180), true);
  assert.equal(checkOrigin('http://localhost:5180.evil.com', 5180), false);
  assert.equal(checkOrigin('null', 5180), false);
  assert.equal(checkOrigin(undefined, 5180), false);
});

test('staticPath', () => {
  const root = path.resolve('/r'), at = (...p) => path.join(root, ...p);
  assert.equal(staticPath(root, '/'), at('index.html'));
  assert.equal(staticPath(root, '/src/app.js'), at('src', 'app.js'));
  assert.equal(staticPath(root, '/assets/characters/a.png'), at('assets', 'characters', 'a.png'));
  for (const p of ['/../daemon/server.js', '/%2e%2e/.env', '/daemon/package.json', '/.git/config', '/src/../daemon/x', '/src/%00x', '/%zz'])
    assert.equal(staticPath(root, p), null, p);
});

test('resolveFolder', async () => {
  assert.ok((await resolveFolder('/khong/co/that')).error);
  assert.deepEqual(await resolveFolder(null), { cwd: null });
  assert.equal((await resolveFolder('~')).cwd, await fs.realpath(os.homedir()));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dp-'));
  const file = path.join(dir, 'f.txt');
  await fs.writeFile(file, 'x');
  const r = await resolveFolder(file);
  assert.ok(r.error);
  assert.equal(r.cwd, null);
  await fs.rm(dir, { recursive: true });
});

test('newToken', () => {
  const a = newToken();
  assert.equal(a.length, 64);
  assert.match(a, /^[0-9a-f]+$/);
  assert.notEqual(a, newToken());
});

test('staticPath không theo symlink ra ngoài', async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dp-')));
  await fs.mkdir(path.join(dir, 'src'));
  await fs.writeFile(path.join(dir, 'secret'), 'x');
  await fs.symlink(path.join(dir, 'secret'), path.join(dir, 'src', 'link.js'));
  await fs.writeFile(path.join(dir, 'src', 'ok.js'), 'x');
  assert.equal(staticPath(dir, '/src/link.js'), null);
  assert.equal(staticPath(dir, '/src/ok.js'), path.join(dir, 'src', 'ok.js'));
  await fs.rm(dir, { recursive: true });
});
