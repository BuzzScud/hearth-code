// hearth code was Agentic Coder until 20 Dec 2026 (the owner's rename): the old names keep working (old-names.mjs). A
// switch by its AGENTIC_* name, the state folder ~/.agentic-coder moved once with a link left, only by the app starting
// (start-names.mjs), while the rest (the models part's scripts, a check, a bench) uses whichever folder is the real one;
// the program found by its old path, and an old login item taken out (never this Mac's real ones in a test). Every
// folder here is a throwaway: HOME is one of its own wherever a process is started.
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, lstatSync, readlinkSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { oldSwitches, moveOldHome, stateHome, installedApp, dropOldItem } from '../src/old-names.mjs';
import { stateHome as modelsStateHome } from '../../models/index.mjs';

const home = () => realpathSync(mkdtempSync(join(tmpdir(), 'hearth-code-old-names-')));
// A home as a Mac had it before the rename: ~/.agentic-coder with a setting in it.
const before = () => {
  const h = home();
  mkdirSync(join(h, '.agentic-coder', 'app'), { recursive: true });
  writeFileSync(join(h, '.agentic-coder', 'settings.json'), '{"model":"kept"}\n');
  return h;
};

test('a switch by its old name works as its new one, which wins when both are given; the old ones go', () => {
  const env = { AGENTIC_NO_UPDATE: '1', AGENTIC_WINDOW: 'off', HEARTH_CODE_WINDOW: 'on', PATH: '/bin' };
  expect(oldSwitches(env)).toEqual(['HEARTH_CODE_NO_UPDATE']);
  expect(env).toEqual({ HEARTH_CODE_NO_UPDATE: '1', HEARTH_CODE_WINDOW: 'on', PATH: '/bin' });
});

{
  const move = moveOldHome;
  test('~/.agentic-coder moves to ~/.hearth-code once, and the old name is a link to it', () => {
    const h = before();
    expect(move(h)).toBe('moved');
    expect(readFileSync(join(h, '.hearth-code', 'settings.json'), 'utf8')).toBe('{"model":"kept"}\n');
    expect(lstatSync(join(h, '.agentic-coder')).isSymbolicLink()).toBe(true);
    expect(readlinkSync(join(h, '.agentic-coder'))).toBe('.hearth-code');
    expect(readFileSync(join(h, '.agentic-coder', 'settings.json'), 'utf8')).toBe('{"model":"kept"}\n'); // by the old path too
    expect(move(h)).toBe('there');
    // A new Mac: nothing to move. Both there (the new one made first): the new one is used, the old left alone.
    expect(move(home())).toBe('none');
    const both = before();
    mkdirSync(join(both, '.hearth-code'));
    expect(move(both)).toBe('there');
    expect(lstatSync(join(both, '.agentic-coder')).isDirectory()).toBe(true);
  });
}

for (const [who, inUse] of [['the app', stateHome], ['the models part', modelsStateHome]]) {
  test(`${who}: the folder in use is ~/.hearth-code, or ~/.agentic-coder while that is still the real one`, () => {
    const h = before();
    expect(inUse(h)).toBe(join(h, '.agentic-coder'));
    moveOldHome(h);
    expect(inUse(h)).toBe(join(h, '.hearth-code'));
    expect(inUse(home())).toMatch(/\.hearth-code$/); // a new Mac
  });
}

// What happens as a process starts, so each try is a process of its own with a throwaway HOME (never the real one).
const started = (file, env) => spawnSync('bun', ['-e', `await import(${JSON.stringify(file)}); console.log(JSON.stringify({ win: process.env.HEARTH_CODE_WINDOW ?? null, old: process.env.AGENTIC_WINDOW ?? null }))`],
  { encoding: 'utf8', env: { PATH: process.env.PATH, ...env }, timeout: 20_000 });

test('as the app starts: the old switches read as the new ones and the folder moved, not in a test run', () => {
  const h = before();
  // Started by a launcher (its old switch name, as an older launcher gives it): moved. Run from source: not.
  const src = before();
  expect(started(join(import.meta.dir, '..', 'src', 'start-names.mjs'), { HOME: src }).status).toBe(0);
  expect(lstatSync(join(src, '.agentic-coder')).isDirectory()).toBe(true);
  const r = started(join(import.meta.dir, '..', 'src', 'start-names.mjs'), { HOME: h, AGENTIC_WINDOW: 'off', AGENTIC_LAUNCHER: join(h, '.local', 'bin', 'coding') });
  expect(r.status).toBe(0);
  expect(JSON.parse(r.stdout)).toEqual({ win: 'off', old: null });
  expect(existsSync(join(h, '.hearth-code', 'settings.json'))).toBe(true);
  // In a test run (NODE_ENV=test), or with a home of its own, the folder is never moved.
  const t = before();
  expect(started(join(import.meta.dir, '..', 'src', 'start-names.mjs'), { HOME: t, NODE_ENV: 'test', HEARTH_CODE_LAUNCHER: '/x/coding' }).status).toBe(0);
  expect(started(join(import.meta.dir, '..', 'src', 'start-names.mjs'), { HOME: t, AGENTIC_HOME: join(t, 'own'), HEARTH_CODE_LAUNCHER: '/x/coding' }).status).toBe(0);
  // Only defining them changes nothing: a module that imports old-names.mjs for a function moves nothing.
  expect(started(join(import.meta.dir, '..', 'src', 'old-names.mjs'), { HOME: t }).status).toBe(0);
  expect(lstatSync(join(t, '.agentic-coder')).isDirectory()).toBe(true);
});

test('a script of the models part (the test record, a bench, a check) never moves it: it uses the real folder', () => {
  const h = before();
  const r = spawnSync('bun', ['-e', `const { HOME } = await import(${JSON.stringify(join(import.meta.dir, '..', '..', 'models', 'registry.mjs'))}); console.log(HOME);`], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: h }, timeout: 20_000 });
  expect(r.status).toBe(0);
  expect(r.stdout.trim()).toBe(join(h, '.agentic-coder'));
  expect(lstatSync(join(h, '.agentic-coder')).isDirectory()).toBe(true);
  expect(existsSync(join(h, '.hearth-code'))).toBe(false);
});

test('the installed program by every path it has had', () => {
  for (const p of ['.hearth-code/app/hearth-code', '.hearth-code/app/agentic-coder', '.agentic-coder/app/agentic-coder']) expect(installedApp(join('/Users/me', p), '/Users/me')).toBe(true);
  for (const p of ['.hearth-code/app/hearth-code.commit', 'bin/hearth-code', 'Desktop/hearth-code/dist/hearth-code']) expect(installedApp(join('/Users/me', p), '/Users/me')).toBe(false);
});

test('a login item by its old name goes when one is put in by its new name; never the real Mac\'s in a test', () => {
  const h = home();
  const dir = join(h, 'Library', 'LaunchAgents');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'com.agentic-coder.door.plist'), '<plist/>');
  const calls = [];
  const run = (cmd, args) => { calls.push([cmd, ...args]); return { status: 0 }; };
  expect(dropOldItem('door', { home: h, uid: 501, run })).toBe(true);
  expect(existsSync(join(dir, 'com.agentic-coder.door.plist'))).toBe(false);
  expect(calls).toEqual([['/bin/launchctl', 'print', 'gui/501/com.agentic-coder.door'], ['/bin/launchctl', 'bootout', 'gui/501/com.agentic-coder.door']]);
  // With the real launchctl in a test run: nothing at all.
  writeFileSync(join(dir, 'com.agentic-coder.web.plist'), '<plist/>');
  expect(dropOldItem('web', { home: h })).toBe(false);
  expect(existsSync(join(dir, 'com.agentic-coder.web.plist'))).toBe(true);
});
