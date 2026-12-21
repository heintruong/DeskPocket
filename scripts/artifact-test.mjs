#!/usr/bin/env node
// Checks the artifact helpers (src/artifact.js): node scripts/artifact-test.mjs
import assert from 'node:assert/strict';
import { lineDiff, frameDoc } from '../src/artifact.js';

const s = d => d.map(x => x.k + x.t).join('|');
assert.equal(s(lineDiff('a\nb\nc', 'a\nb\nc')), ' a| b| c');
assert.equal(s(lineDiff('a\nb\nc', 'a\nc')), ' a|-b| c');
assert.equal(s(lineDiff('a\nc', 'a\nb\nc')), ' a|+b| c');
assert.equal(s(lineDiff('a\nb', 'a\nx')), ' a|-b|+x');
assert.equal(s(lineDiff('', 'x')), '-|+x');
assert.equal(s(lineDiff(null, null)), ' ');
assert.equal(lineDiff('1\n2\n3\n4', '0\n2\n4\n5').filter(x => x.k === ' ').length, 2); // keeps the longest common part

const csp = "default-src 'none'";
assert.ok(frameDoc('<p>x</p>').startsWith('<meta http-equiv="Content-Security-Policy"'));
assert.ok(frameDoc('<p>x</p>').includes(csp));
assert.ok(frameDoc('<!DOCTYPE html><p>x</p>').startsWith('<!DOCTYPE html><meta')); // doctype stays first: standards mode
assert.ok(frameDoc('  <!doctype html>\n<p>x</p>').includes('<!doctype html><meta'));
assert.ok(frameDoc('<p>x</p>').endsWith('<p>x</p>'));
console.log('artifact: ok');
