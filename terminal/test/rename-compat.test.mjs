// The rename from Bonsai Code to Agentic Coder (28 Sep 2026; the app is hearth code since 20 Dec 2026, whose old names
// still work: old-names.test.mjs): since 3 Oct 2026 the Bonsai names are no longer read
// (the owner's pick in the clean-up plan of 30 Sep): a BONSAI_* switch, the old state-folder switch
// and folder, and a .bonsai/ project folder do nothing, and the new names work as before.
import { test, expect } from 'bun:test';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { msEnv } from '../src/app/update.mjs';
import { memoryOn } from '../src/app/autosave.mjs';
import { plistText, install } from '../src/app/review.mjs';

// Sets some names for one call and puts them back afterwards.
const withEnv = (vars, fn) => {
  const was = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  const put = (o) => { for (const [k, v] of Object.entries(o)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
  try { put(vars); return fn(); } finally { put(was); }
};

test('a BONSAI_* switch is no longer read; its HEARTH_CODE_* name works', () => {
  withEnv({ HEARTH_CODE_NO_MEMORY: undefined, BONSAI_NO_MEMORY: '1' }, () => expect(memoryOn({})).toBe(true));
  withEnv({ HEARTH_CODE_NO_MEMORY: '1', BONSAI_NO_MEMORY: undefined }, () => expect(memoryOn({})).toBe(false));
  withEnv({ HEARTH_CODE_NO_MEMORY: undefined, BONSAI_NO_MEMORY: undefined }, () => expect(memoryOn({})).toBe(true));
});

test('the update timers answer to their HEARTH_CODE_* names, never the BONSAI_* ones', () => {
  withEnv({ HEARTH_CODE_UPDATE_EVERY: '123', BONSAI_UPDATE_EVERY: undefined }, () => expect(msEnv('UPDATE_EVERY', 20000)).toBe(123));
  withEnv({ HEARTH_CODE_UPDATE_EVERY: undefined, BONSAI_UPDATE_EVERY: '456' }, () => expect(msEnv('UPDATE_EVERY', 20000)).toBe(20000));
  withEnv({ HEARTH_CODE_FETCH_EVERY: '0', BONSAI_FETCH_EVERY: undefined }, () => expect(msEnv('FETCH_EVERY', 300000)).toBe(0)); // 0 = never
});

// The state folder is read when registry.mjs loads, so each try is its own process.
const homeWith = (env) => {
  const clean = { ...process.env }; delete clean.HEARTH_CODE_HOME; delete clean.BONSAI_HOME;
  const script = `const { HOME } = await import(${JSON.stringify(join(import.meta.dir, '..', '..', 'models', 'registry.mjs'))}); console.log(HOME);`;
  const r = spawnSync('bun', ['-e', script], { encoding: 'utf8', env: { ...clean, ...env }, timeout: 20_000 });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return r.stdout.trim();
};

test('the state folder: HEARTH_CODE_HOME sets it, and the old BONSAI_HOME is not read', () => {
  expect(homeWith({ BONSAI_HOME: '/tmp/old-home' })).not.toBe('/tmp/old-home');
  expect(homeWith({ HEARTH_CODE_HOME: '/tmp/new-home', BONSAI_HOME: '/tmp/old-home' })).toBe('/tmp/new-home');
});

test('the nightly review is scheduled under the new job name and the new switch, for the app that is really installed', () => {
  const p = plistText('/Users/me/.hearth-code/app/hearth-code');
  expect(p).toContain('<key>Label</key><string>com.hearth-code.memory-review</string>');
  expect(p).toContain('<key>HEARTH_CODE_NO_UPDATE</key>');
  expect(p.toLowerCase()).not.toContain('bonsai');
  // With no app there, it says so in the new name and touches nothing (no scheduler call).
  expect(() => install({ bin: '/nonexistent/hearth-code' })).toThrow('the hearth code app is not installed');
});
