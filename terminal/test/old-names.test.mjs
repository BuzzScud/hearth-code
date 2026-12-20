// hearth code was Agentic Coder until 20 Dec 2026 (the owner's rename): the old names keep working (old-names.mjs). A
// switch by its AGENTIC_* name, the state folder ~/.agentic-coder moved once with a link left, only by the app starting
// (start-names.mjs), while the rest (the models part's scripts, a check, a bench) uses whichever folder is the real one;
// the program found by its old path, and an old login item taken out (never this Mac's real ones in a test). Every
// folder here is a throwaway: HOME is one of its own wherever a process is started.
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, lstatSync, readlinkSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { oldSwitches, moveOldHome, stateHome, onlyLeftovers, installedApp, dropOldItem } from '../src/old-names.mjs';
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
    // A new Mac: nothing to move. Both there, the new one a home of its own (its settings): the new one is used, the old
    // left alone.
    expect(move(home())).toBe('none');
    const both = before();
    mkdirSync(join(both, '.hearth-code'));
    writeFileSync(join(both, '.hearth-code', 'settings.json'), '{"model":"new"}\n');
    expect(move(both)).toBe('there');
    expect(lstatSync(join(both, '.agentic-coder')).isDirectory()).toBe(true);
  });
}

// What the M2 had on 20 Dec 2026: the hourly update ran the new code's window build before the move, and the door made a
// new key, so ~/.hearth-code held only those. That is not a home yet: put aside, the move goes on, the old files win.
const leftovers = (h) => {
  writeFileSync(join(h, '.agentic-coder', 'door.key'), 'old-key\n');
  mkdirSync(join(h, '.hearth-code', 'build', 'window-target'), { recursive: true });
  mkdirSync(join(h, '.hearth-code', 'logs'), { recursive: true });
  writeFileSync(join(h, '.hearth-code', 'logs', 'window-build.log'), 'built\n');
  writeFileSync(join(h, '.hearth-code', 'door.key'), 'new-key\n');
  writeFileSync(join(h, '.hearth-code', 'door.json'), '{}\n');
  writeFileSync(join(h, '.hearth-code', 'restart.123'), '');
  return h;
};

test('a ~/.hearth-code of leftovers only (a window build, logs, the door\'s key) is put aside and the move goes on', () => {
  const h = leftovers(before());
  expect(onlyLeftovers(join(h, '.hearth-code'))).toBe(true);
  expect(moveOldHome(h)).toBe('moved');
  expect(readFileSync(join(h, '.hearth-code', 'settings.json'), 'utf8')).toBe('{"model":"kept"}\n');
  expect(readFileSync(join(h, '.hearth-code', 'door.key'), 'utf8')).toBe('old-key\n'); // the key the other Macs know
  expect(readlinkSync(join(h, '.agentic-coder'))).toBe('.hearth-code');
  // The leftovers are kept in the moved folder, nothing beside it.
  const kept = readdirSync(join(h, '.hearth-code', 'backups')).filter((f) => f.startsWith('before-move-'));
  expect(kept.length).toBe(1);
  expect(readFileSync(join(h, '.hearth-code', 'backups', kept[0], 'door.key'), 'utf8')).toBe('new-key\n');
  expect(existsSync(join(h, '.hearth-code', 'backups', kept[0], 'build', 'window-target'))).toBe(true);
  expect(readdirSync(h).filter((f) => f.startsWith('.hearth-code.'))).toEqual([]);
  // One thing of a real home in it (here, MCP servers) and it is the home: nothing moves.
  const real = leftovers(before());
  writeFileSync(join(real, '.hearth-code', 'mcp.json'), '{"servers":{}}\n');
  expect(onlyLeftovers(join(real, '.hearth-code'))).toBe(false);
  expect(moveOldHome(real)).toBe('there');
  expect(lstatSync(join(real, '.agentic-coder')).isDirectory()).toBe(true);
  expect(readFileSync(join(real, '.hearth-code', 'door.key'), 'utf8')).toBe('new-key\n');
});

for (const [who, inUse] of [['the app', stateHome], ['the models part', modelsStateHome]]) {
  test(`${who}: a ~/.hearth-code of leftovers only is not the folder in use yet; ~/.agentic-coder still is`, () => {
    const h = leftovers(before());
    expect(inUse(h)).toBe(join(h, '.agentic-coder'));
    writeFileSync(join(h, '.hearth-code', 'settings.json'), '{}\n');
    expect(inUse(h)).toBe(join(h, '.hearth-code'));
    // Leftovers with no old folder (a new Mac): the new one.
    const fresh = home();
    mkdirSync(join(fresh, '.hearth-code', 'build'), { recursive: true });
    expect(inUse(fresh)).toBe(join(fresh, '.hearth-code'));
  });
}

// The launcher's own move (hearth-code-launcher.sh, before anything else it does), run alone with a throwaway HOME.
const LAUNCHER_MOVE = (() => {
  const text = readFileSync(join(import.meta.dir, '..', 'app', 'hearth-code-launcher.sh'), 'utf8');
  return text.slice(0, text.indexOf('\nREPO='));
})();
const launcherMove = (h) => spawnSync('/bin/sh', ['-c', LAUNCHER_MOVE], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: h }, timeout: 20_000 });

test('the launcher: moves the old folder, puts a ~/.hearth-code of leftovers aside first, leaves a real one alone', () => {
  const plain = before();
  expect(launcherMove(plain).status).toBe(0);
  expect(readlinkSync(join(plain, '.agentic-coder'))).toBe('.hearth-code');
  expect(readFileSync(join(plain, '.hearth-code', 'settings.json'), 'utf8')).toBe('{"model":"kept"}\n');
  const h = leftovers(before());
  writeFileSync(join(h, '.hearth-code', '.DS_Store'), '');
  expect(launcherMove(h).status).toBe(0);
  expect(readlinkSync(join(h, '.agentic-coder'))).toBe('.hearth-code');
  expect(readFileSync(join(h, '.hearth-code', 'door.key'), 'utf8')).toBe('old-key\n');
  const kept = readdirSync(join(h, '.hearth-code', 'backups')).filter((f) => f.startsWith('before-move-'));
  expect(kept.length).toBe(1);
  expect(readFileSync(join(h, '.hearth-code', 'backups', kept[0], 'door.key'), 'utf8')).toBe('new-key\n');
  expect(readdirSync(h).filter((f) => f.startsWith('.hearth-code.'))).toEqual([]);
  const real = leftovers(before());
  writeFileSync(join(real, '.hearth-code', 'history.jsonl'), '{}\n');
  expect(launcherMove(real).status).toBe(0);
  expect(lstatSync(join(real, '.agentic-coder')).isDirectory()).toBe(true);
  expect(readFileSync(join(real, '.hearth-code', 'door.key'), 'utf8')).toBe('new-key\n');
  // Run again after a move: nothing to do.
  expect(launcherMove(plain).status).toBe(0);
  expect(readlinkSync(join(plain, '.agentic-coder'))).toBe('.hearth-code');
});

test('the window build makes no second ~/.hearth-code while ~/.agentic-coder is still the real folder', () => {
  const build = readFileSync(join(import.meta.dir, '..', 'app', 'window', 'build.sh'), 'utf8');
  const pick = build.slice(build.indexOf('home="'), build.indexOf('target="'));
  const homeOf = (h, env = {}) => spawnSync('/bin/sh', ['-c', `${pick}\necho "$home"`], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: h, ...env } }).stdout.trim();
  const h = before();
  expect(homeOf(h)).toBe(join(h, '.agentic-coder'));
  expect(homeOf(h, { HEARTH_CODE_HOME: join(h, 'own') })).toBe(join(h, 'own'));
  moveOldHome(h);
  expect(homeOf(h)).toBe(join(h, '.hearth-code'));
  expect(homeOf(home())).toMatch(/\.hearth-code$/);
});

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
