// /settings: the commands kept out of the / menu, in one grouped menu (the
// real app in a pseudo-terminal, see app.test.mjs), and `hearth hub [tab]`.
import { test, expect } from 'bun:test';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { startFakeServer } from './fake-server.mjs';
import { runInPty, rowChanged } from './pty.mjs';
import { T, setup, quit, quitTyped } from './app-setup.mjs';
import { COMMANDS, SETTINGS, IN_SETTINGS, TYPED_ONLY, WHEN_ROOM, REMOTE_ONLY, matchCommands } from '../src/app/commands.mjs';
import { helpData, cliHelpText } from '../src/app/help.mjs';

const CLI = join(import.meta.dir, '..', 'src', 'cli.jsx');
// Each ↓ waits for the menu's ❯ to move (pty.mjs `until`), not a fixed 60 ms: on a busy Mac two keys that close
// together reached the app as one, and the menu stopped a row short of Stats (18 Nov 2026).
const down = (n) => Array.from({ length: n }, () => ({ key: 'down', until: rowChanged }));

test('the / menu holds 18 commands and /settings 15 more; every one is still a command, and the Help page lists both parts', () => {
  // Where a side question can be taken (a remote, a server with a second lane): the 18, /btw among them.
  const menu = matchCommands('/', { side: true }).map((c) => c.name);
  expect(menu).toEqual(['help', 'status', 'clear', 'compact', 'btw', 'agents', 'effort', 'mode', 'design', 'rewind', 'resume', 'model', 'remote', 'loop', 'mcp', 'jobs', 'settings', 'exit']);
  // /btw is off where no second model or lane can take it (3 Oct 2026, only on a remote): it leaves the menu and
  // the next of the when-there-is-room rows takes its place.
  expect([...REMOTE_ONLY]).toEqual(['btw']);
  const here = matchCommands('/').map((c) => c.name);
  expect(here).toEqual(['help', 'status', 'clear', 'compact', 'agents', 'effort', 'mode', 'design', 'skills', 'rewind', 'resume', 'model', 'remote', 'loop', 'mcp', 'jobs', 'settings', 'exit']);
  expect(matchCommands('/btw')).toEqual([]);
  expect(matchCommands('/btw', { side: true }).map((c) => c.name)).toEqual(['btw']);
  expect(COMMANDS.some((c) => c.name === 'btw')).toBe(true); // typed in full it runs, and says where it works
  expect([...IN_SETTINGS]).toEqual(['permissions', 'meters', 'mouse', 'helpers', 'subagents', 'alone', 'hooks', 'rules', 'instructions', 'memory', 'web', 'stats', 'doctor', 'init', 'update']);
  expect(SETTINGS.map((g) => g.group)).toEqual(['Setup', 'Tools']);
  for (const n of IN_SETTINGS) {
    expect(COMMANDS.some((c) => c.name === n)).toBe(true); // typed in full it still runs
    expect(menu).not.toContain(n);
  }
  // On an Ollama-style service: /tune and /profiles come in.
  const onService = matchCommands('/', { service: true, side: true, remote: true }).map((c) => c.name);
  expect(onService).toEqual(['help', 'clear', 'compact', 'btw', 'agents', 'effort', 'mode', 'design', 'rewind', 'resume', 'model', 'tune', 'profiles', 'remote', 'loop', 'mcp', 'settings', 'exit']);
  expect(COMMANDS.some((c) => c.name === 'subagents')).toBe(true);
  expect([...TYPED_ONLY]).toEqual(['home', 'archive', 'delete', 'archived', 'browser']);
  // The when-there-is-room rows, in the order they come in as the window grows (the last is the first to go).
  expect([...WHEN_ROOM]).toEqual(['tune', 'loop', 'mcp', 'jobs', 'status', 'skills', 'bot', 'steps', 'plugins', 'context', 'connections', 'powers', 'logout']);
  const rows = (room) => matchCommands('/', { room }).map((c) => c.name);
  for (const room of [18, 19, 20, 21, 22, 23]) expect(rows(room)).toHaveLength(room);
  expect(rows(19).filter((n) => !rows(18).includes(n))).toEqual(['bot']); // one more row: the next of them
  expect(rows(20).filter((n) => !rows(19).includes(n))).toEqual(['steps']);
  expect(rows(21).filter((n) => !rows(20).includes(n))).toEqual(['plugins']);
  for (const [q, names] of [['/pl', ['plugins']], ['/loop', ['loop']], ['/mc', ['mcp']], ['/sta', ['status']], ['/j', ['jobs']], ['/jo', ['jobs']], ['/se', ['settings']], ['/te', ['remote', 'steps', 'context']]]) {
    expect([q, matchCommands(q).map((c) => c.name)]).toEqual([q, names]); // typed, each shows in any window (the / menu's order)
  }
  const tall = matchCommands('/', { room: 49, side: true }).map((c) => c.name);
  expect(tall).toEqual(['help', 'status', 'clear', 'compact', 'btw', 'agents', 'effort', 'mode', 'design', 'skills', 'plugins', 'rewind', 'resume', 'model', 'logout', 'remote', 'loop', 'mcp', 'jobs', 'steps', 'bot', 'settings', 'context', 'connections', 'powers', 'exit']);
  for (const gone of ['calc', 'math', 'start', 'stop', 'test', 'tests', 'arena', 'weights', 'docs', 'bonsai', 'key', 'jumptomac', 'machines', 'morning', 'autostart']) {
    expect([gone, COMMANDS.some((c) => c.name === gone)]).toEqual([gone, false]); // taken out with what they ran (28 Dec 2026)
  }
  // Nothing lost, nothing in both: every command is in the tallest menu on a hearth service, in /settings, or typed only.
  const all = matchCommands('/', { room: 99, side: true, remote: true, service: true, hearth: true }).map((c) => c.name);
  expect([...all, ...IN_SETTINGS, ...TYPED_ONLY].sort()).toEqual(COMMANDS.map((c) => c.name).sort());
  // /profiles on a remote only, under /model; /usage on hearth only
  expect(matchCommands('/', { side: true, remote: true }).map((c) => c.name)).toContain('profiles');
  expect(menu).not.toContain('profiles');
  expect(matchCommands('/doc')).toEqual([]); // half a hidden name finds nothing
  const h = helpData();
  expect(h.commands.filter((c) => c.settings).map((c) => c.name).sort()).toEqual([...IN_SETTINGS].sort());
  expect(h.settings.flatMap((g) => g.names)).toEqual([...IN_SETTINGS]);
});

test('/settings: two groups, a value on every row, enter runs the row (Stats), Status bar opens its own menu, esc closes, and the hidden names still run typed in full', async () => {
  const { cwd, env } = setup();
  const fake = await startFakeServer([]);
  const r = await runInPty({ cwd, env, args: ['--url', fake.url, '--no-flows'], steps: [
    { wait: '? for shortcuts' },
    { type: '/se' }, { wait: 'Everything else in one menu' }, { key: 'enter' }, { wait: 'enter opens it' }, { sleep: 200 }, { snapshot: 'menu' },
    ...down(10), { key: 'down', until: /❯ Stats\s/ }, { snapshot: 'stats' }, { key: 'enter' }, { wait: 'writing speed' },
    { type: '/settings' }, { key: 'enter' }, { wait: 'enter opens it' }, { sleep: 150 }, { key: 'down', until: rowChanged }, { key: 'enter' }, { wait: 'Kept for next time' }, { sleep: 150 }, { snapshot: 'meters' }, { key: 'esc' }, { wait: 'Kept the status bar as off' },
    { type: '/settings' }, { key: 'enter' }, { wait: 'enter opens it' }, { sleep: 150 }, { key: 'up', until: /❯ Update\s/ }, { snapshot: 'wrapped' }, { key: 'esc' }, { sleep: 300 }, { snapshot: 'closed' },
    { type: '/doctor' }, { sleep: 250 }, { snapshot: 'typed' }, { key: 'enter' }, { wait: 'model server' },
    { type: '/do' }, { key: 'enter' }, { wait: 'Unknown command /do' },
    ...quitTyped,
  ] });
  await fake.close();
  // The menu (7 Oct 2026, "3 · Launcher"): a rule with its name, its line, then name and value in
  // a list, the row you are on in full beside it.
  const all = r.snapshots.menu.split('\n');
  const top = all.findIndex((l) => /^\s{2}── Settings · /.test(l));
  expect(top).toBeGreaterThanOrEqual(0);
  const m = all.slice(top).join('\n');
  expect(m).toContain('Everything not in the / menu. Each still works typed in full, like /doctor.');
  for (const g of ['Setup', 'Tools']) expect(m).toMatch(new RegExp(`^\\s{2}${g}\\s`, 'm'));
  expect(m).not.toMatch(/^\s{2}Pages\s/m); // the hub's model pages went with this Mac's models (28 Dec 2026)
  expect(m).toMatch(/❯ Permissions\s+0 saved · manual\s/); // the first row of Setup
  expect(m).toMatch(/^\s{2}Setup\s+│\s+Permissions$/m); // its card beside the list, from the top
  expect(m).toContain('what runs without asking, what never runs');
  expect(m).toMatch(/Status bar\s+off\s/);
  expect(m).toMatch(/Mouse\s+on\s/); // on unless turned off
  expect(m).toMatch(/Helpers\s+\d of 4 on\s/);
  expect(m).toMatch(/Sub agents\s+on\s/); // the sub agents switch, on unless turned off (4 Dec 2026)
  expect(m).toMatch(/Hooks\s+all run: App decides/);
  for (const gone of ['Model at start', 'Test record', 'Arena', 'Weights', 'Docs']) expect(m).not.toContain(gone);
  expect(m).toMatch(/Update\s+\d+\.\d+\.\d+ · nothing new/);
  expect(m).toMatch(/Web\s+no search · pages on/);
  // every row has something in its value column: no blank cell
  const rows = m.split('\n').filter((l) => /^\s{2}(❯ | {2})[A-Z]/.test(l));
  expect(rows).toHaveLength(15);
  for (const l of rows) expect(l).toMatch(/^\s{2}(❯ | {2})\S[\w ]*?\s{2,}\S/);
  expect(r.snapshots.stats).toMatch(/❯ Stats\s/);
  expect(r.snapshots.meters).toMatch(/2\. Off.*✔ in use/);
  expect(r.snapshots.wrapped).toMatch(/❯ Update\s/); // ↑ from the top wraps to the last row
  expect(r.snapshots.closed).not.toContain('enter opens it');
  expect(r.snapshots.typed).not.toMatch(/^\s{2}\/doctor\s/m); // no menu under a hidden name…
  expect(r.text).toContain('Doctor'); // …and enter still runs it
  expect(r.text).toContain('Unknown command /do. /settings has the ones not in the / menu, and /help lists them all.');
}, T);

test('/settings in the smallest window (80 × 24): the whole menu shows, its rule to the last row', async () => {
  const { cwd, env } = setup();
  const fake = await startFakeServer([]);
  const r = await runInPty({ cwd, env, cols: 80, rows: 24, args: ['--url', fake.url, '--no-flows'], steps: [
    // every row shows at this height, the rule on top to the last row
    { wait: '? for shortcuts' }, { type: '/settings' }, { key: 'enter' }, { wait: 'Update' }, { sleep: 300 }, { snapshot: 'menu' }, { key: 'esc' }, { sleep: 300 },
    // with the status bar on there is one line less: the menu's own line goes, its rule stays on screen
    { type: '/meters on' }, { key: 'enter' }, { wait: 'Status bar on' },
    { type: '/settings' }, { key: 'enter' }, { wait: 'Update' }, { sleep: 300 }, { snapshot: 'bar' }, { key: 'esc' }, { sleep: 300 },
    ...quit,
  ] });
  await fake.close();
  const screen = r.snapshots.menu.trimEnd().split('\n').slice(-24).join('\n');
  expect(screen).toMatch(/^\s{2}── Settings · /m); // its top is on screen
  expect(screen).toMatch(/Update\s/);
  expect(screen).toMatch(/Permissions\s/);
  const vb = r.terms.bar.buffer.active; // the window as it is, 24 rows
  const bar = Array.from({ length: 24 }, (_, i) => vb.getLine(vb.baseY + i)?.translateToString(true) ?? '').join('\n');
  expect(bar).toMatch(/^\s{2}── Settings · /m);
  expect(bar).toContain('Everything not in the / menu'); // 15 rows: its line still fits beside the status bar
  expect(bar).toMatch(/Update\s/);
  expect(bar).toMatch(/ctx .* of 32k/); // the status bar under it
}, T);

// `hearth hub <tab>` prints the hub's address with its tab, then waits for ctrl+c.
function hubLine(args, env) {
  return new Promise((resolve, reject) => {
    const p = spawn('bun', [CLI, ...args], { env: { ...process.env, ...env, HEARTH_CODE_NO_OPEN: '1', HEARTH_CODE_HUB_PORT: '0', HEARTH_CODE_NO_UPDATE: '1' } });
    let out = '';
    const done = (v) => { clearTimeout(t); p.kill('SIGINT'); resolve(v); };
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`no hub line: ${out}`)); }, 15_000);
    p.stdout.on('data', (d) => { out += d; const m = /\?tab=(\w+)/.exec(out); if (m) done(m[1]); });
    p.on('exit', (code) => { if (code) reject(new Error(`exit ${code}: ${out}`)); });
  });
}

test('hearth hub [tab]: --help lists it once instead of one word each; each tab opens, the old words still work, an unknown tab says which exist', async () => {
  const { env } = setup();
  const help = spawnSync('bun', [CLI, '--help'], { encoding: 'utf8', env: { ...process.env, ...env } }).stdout;
  expect(help).toContain('hearth hub [tab]');
  for (const w of ['instructions', 'memory']) expect(help).not.toMatch(new RegExp(`^  hearth ${w}\\s`, 'm'));
  for (const tab of ['help', 'remote', 'memory', 'instructions', 'profiles']) expect(await hubLine(['hub', tab], env)).toBe(tab);
  expect(await hubLine(['hub', 'Memory'], env)).toBe('memory'); // any case
  expect(await hubLine(['hub'], env)).toBe('help'); // none named: Help
  expect(await hubLine(['memory'], env)).toBe('memory'); // the old word
  expect(await hubLine(['instructions'], env)).toBe('instructions');
  const bad = spawnSync('bun', [CLI, 'hub', 'notes'], { encoding: 'utf8', env: { ...process.env, ...env } });
  expect(bad.status).toBe(1);
  expect(bad.stderr).toContain('hearth hub: no tab called notes. Tabs: help, remote, memory, instructions, profiles, map, command.');
  // The model pages went with this Mac's models (28 Dec 2026), as the Calculator tab went with the calculator link (18 Oct 2026).
  for (const gone of ['weights', 'arena', 'tests', 'docs', 'bonsai', 'calc']) expect(spawnSync('bun', [CLI, 'hub', gone], { encoding: 'utf8', env: { ...process.env, ...env } }).stderr).toContain(`hearth hub: no tab called ${gone}.`);
}, T);

// The audit of 18 Nov 2026: a settings.json that did not parse was read as the defaults, and the window's first save (the
// mode it is in, lastMode) wrote them over it. Now the window says so as it opens, and the file stays as it was.
test('a settings.json that cannot be read is said as the window opens, and its first save leaves it as it was', async () => {
  const { readFileSync, writeFileSync, mkdirSync } = await import('node:fs');
  const { cwd, env } = setup();
  mkdirSync(env.HEARTH_CODE_HOME, { recursive: true });
  const file = join(env.HEARTH_CODE_HOME, 'settings.json');
  const broken = '{ "remotes": { "ollama": { "url": "http://10.0.0.9:11434" } }, "limits": { "steps": 40 },, }\n';
  writeFileSync(file, broken);
  const fake = await startFakeServer([]);
  const r = await runInPty({ cwd, env: { ...env, HEARTH_CODE_LAST_MODE: 'on' }, args: ['--url', fake.url, '--no-flows', '--mode', 'edits'], steps: [
    { wait: '? for shortcuts' }, { wait: 'cannot be read' }, { sleep: 300 }, { snapshot: 'open' },
    { key: '\x1b[Z' }, { sleep: 400 }, // shift+tab: the mode changes, a save more
    ...quit,
  ] });
  await fake.close();
  expect(r.snapshots.open).toMatch(/settings\.json cannot be read/);
  expect(readFileSync(file, 'utf8')).toBe(broken);
}, T);
