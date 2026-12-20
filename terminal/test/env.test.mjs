// The list of switches (terminal/src/env.mjs) and the code agree: every HEARTH_CODE_* name the terminal's code names is
// in the list, and every name in the list is still named somewhere in the code.
import { test, expect } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SWITCHES, switchesSet, switchesLine } from '../src/env.mjs';

const SRC = join(import.meta.dir, '..', 'src');
function filesIn(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? filesIn(p) : /\.(mjs|jsx|js)$/.test(n) && n !== 'env.mjs' ? [p] : [];
  });
}
const named = new Set(filesIn(SRC).flatMap((f) => readFileSync(f, 'utf8').match(/\bHEARTH_CODE_[A-Z0-9_]+\b/g) ?? []));

test('every switch the code names is in the list', () => {
  const missing = [...named].filter((n) => !SWITCHES[n]).sort();
  expect(missing).toEqual([]);
});

test('every switch in the list is still named in the code', () => {
  const gone = Object.keys(SWITCHES).filter((n) => !named.has(n)).sort();
  expect(gone).toEqual([]);
});

test('each switch says who it is for and what it does', () => {
  for (const [name, s] of Object.entries(SWITCHES)) {
    expect(['you', 'process', 'tests', 'old']).toContain(s.for);
    expect(s.about.length).toBeGreaterThan(5);
    expect(name).toMatch(/^HEARTH_CODE_[A-Z0-9_]+$/);
  }
});

test('the switches set are listed, a key is never shown whole, and /status names only yours', () => {
  const env = { HEARTH_CODE_LEAN: 'on', HEARTH_CODE_SEARCH_KEY: 'abcdef123456', HEARTH_CODE_HOME: '/tmp/x', HEARTH_CODE_MADE_UP: '1', PATH: '/bin' };
  const set = switchesSet(env);
  expect(set.map((s) => s.name)).toEqual(['HEARTH_CODE_HOME', 'HEARTH_CODE_LEAN', 'HEARTH_CODE_MADE_UP', 'HEARTH_CODE_SEARCH_KEY']);
  expect(set.find((s) => s.name === 'HEARTH_CODE_SEARCH_KEY').value).toBe('abcd…');
  expect(set.find((s) => s.name === 'HEARTH_CODE_MADE_UP').for).toBe('unknown');
  expect(switchesLine(env)).toBe('HEARTH_CODE_LEAN=on · HEARTH_CODE_MADE_UP=1 · HEARTH_CODE_SEARCH_KEY=abcd…');
  expect(switchesLine({ HEARTH_CODE_HOME: '/tmp/x' })).toBe(null);
});
