// A CLAUDE.md may import the map of a long rules file (rulesMap) instead of the whole file: this app still reads the file
// itself through the map (its map with the rules, its matching parts with each request), as it would the file.
// (This repo's own AGENTS-DETAILS.md and its map went on 28 Dec 2026: its CLAUDE.md imports AGENTS.md alone.)
import { test, expect } from 'bun:test';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rulesMap, importedFiles, MAP_MARK } from '../src/agent/rule-imports.mjs';

const ROOT = join(import.meta.dir, '..', '..');

test('this repo\'s CLAUDE.md imports AGENTS.md alone', () => {
  expect(readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8').trim().split('\n')).toEqual(['@AGENTS.md']);
});

test('this app follows the map to the file it maps', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rules-map-'));
  const details = '# D\n\n## Part one\n\n- one\n\n## Part two\n\n- two\n';
  writeFileSync(join(dir, 'D.md'), details);
  writeFileSync(join(dir, 'D-MAP.md'), rulesMap('D.md', details));
  const claude = '@AGENTS.md\n@D-MAP.md\n';
  writeFileSync(join(dir, 'AGENTS.md'), 'rules');
  writeFileSync(join(dir, 'CLAUDE.md'), claude);
  const got = importedFiles(join(dir, 'CLAUDE.md'), claude, { home: dir });
  expect(got.map((f) => f.path)).toEqual([join(dir, 'AGENTS.md'), join(dir, 'D.md')]);
  expect(got[1].text).toBe(details.trim());
  expect(MAP_MARK.exec(rulesMap('D.md', details))[1]).toBe('D.md');
});
