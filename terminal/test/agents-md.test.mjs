// This repo's AGENTS.md stays short enough for a small model: hearth code reads it at the start
// of every session here, before the first message, and it had grown one feature note at a time
// from 5,400 to 8,000 characters in two days. Only the rules go in it.
import { test, expect } from 'bun:test';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { projectNotes } from '../src/agent/prompt.mjs';

const root = join(import.meta.dir, '..', '..');
const read = (n) => readFileSync(join(root, n), 'utf8');
const LIMIT = 4000;

test('AGENTS.md stays short enough for a small model', () => {
  const n = read('AGENTS.md').length;
  expect(n > LIMIT ? `AGENTS.md is ${n.toLocaleString('en-US')} characters; the limit is ${LIMIT.toLocaleString('en-US')}, so a small model reads it quickly. Keep only rules in it: how a feature works goes in a comment beside its code.` : null).toBeNull();
});

test('AGENTS.md keeps its headings, so a cut drops whole sections and names them', () => {
  const heads = read('AGENTS.md').split('\n').filter((l) => /^## /.test(l)).map((l) => l.slice(3));
  for (const h of ['Commands', 'Hard rules', 'Where things go']) expect(heads).toContain(h);
});

// This repo's rules are AGENTS.md alone (its long AGENTS-DETAILS.md went); its CLAUDE.md, for working on the repo
// with other tools, only points at it. hearth code reads AGENTS.md, whole.
test('the repo\'s rules are AGENTS.md, read whole with room to spare; CLAUDE.md only points at it', () => {
  expect(existsSync(join(root, 'AGENTS-DETAILS.md'))).toBe(false);
  expect(read('AGENTS.md')).not.toContain('AGENTS-DETAILS');
  expect(read('CLAUDE.md').trim().split('\n')).toEqual(['@AGENTS.md']);
  const { text, sources, mapped } = projectNotes(root, undefined, { memory: false, home: root });
  expect(sources.map((s) => [s.name.split('/').pop(), s.status])).toEqual([['AGENTS.md', 'whole']]);
  expect(text).toContain('## Hard rules');
  expect(mapped ?? []).toEqual([]);
  expect(text.length).toBeLessThan(12000); // the smallest rules room
});
