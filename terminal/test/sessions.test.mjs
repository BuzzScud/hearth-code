// Background sessions (src/app/sessions.mjs): the frames, the names, the modes a joining window is told,
// and end to end in a pseudo-terminal: ctrl+b, hearth sessions, hearth attach, two windows at once, and closing
// the window a session started in. (The door between Macs went on 28 Dec 2026.)
import { test, expect, afterEach } from 'bun:test';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync, utimesSync, symlinkSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { PassThrough } from 'node:stream';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import { runInPty } from './pty.mjs';
import { T, setup, quit } from './app-setup.mjs';
import { startFakeServer } from './fake-server.mjs';
import { openTerm } from './term.mjs';
import { checkScreen } from './screen-checks.mjs';
import { needs } from './needs.mjs';

// A throwaway home before the models part is imported (it reads HEARTH_CODE_HOME once).
const unitHome = mkdtempSync(join(tmpdir(), 'hearth-code-sessions-'));
process.env.HEARTH_CODE_HOME = join(unitHome, 'home');
const S = await import('../src/app/sessions.mjs');
const { HOME, MODELS, DEFAULT_MODEL, URL_MODEL } = await import('../../models/index.mjs');
const cli = join(import.meta.dir, '..', 'src', 'cli.jsx');
const CTRL_B = '\x02';

test('the tests run in a throwaway home', () => {
  expect(HOME.startsWith(unitHome)).toBe(true);
  expect(S.BG_DIR().startsWith(unitHome)).toBe(true);
});

// A session's keeper runs the launcher in HEARTH_CODE_LAUNCHER: run from inside the app, the tests had the real one, and
// a session started here rebuilt the real app with NODE_ENV=test in it (18 Oct 2026, test-env.mjs).
test('a session the tests start never runs the coding the tests were started from', () => {
  for (const k of ['HEARTH_CODE_LAUNCHER', 'HEARTH_CODE_REPO', 'HEARTH_CODE_RESTART_FILE']) expect([k, process.env[k]]).toEqual([k, undefined]);
});

test('frames come out whole however the bytes are cut, and a giant one is refused', () => {
  const got = [];
  const read = S.frameReader((kind, body) => got.push([kind, Buffer.from(body).toString()]));
  const all = Buffer.concat([S.frame(S.F.HELLO, { cols: 80 }), S.frame(S.F.INPUT, 'abc'), S.frame(S.F.LEAVE)]);
  for (let i = 0; i < all.length; i += 3) read(all.subarray(i, i + 3));
  expect(got).toEqual([[S.F.HELLO, '{"cols":80}'], [S.F.INPUT, 'abc'], [S.F.LEAVE, '{}']]);
  const huge = Buffer.alloc(5);
  huge[0] = S.F.OUTPUT;
  huge.writeUInt32BE(64 * 1024 * 1024, 1);
  expect(() => S.frameReader(() => {})(huge)).toThrow();
});

test('a window that joins is told the modes the app has on, even ones cut in two by a read', () => {
  const m = S.modeTracker();
  m.see(Buffer.from('hi \x1b[?2004h \x1b[?100'));
  m.see(Buffer.from('6h\x1b[?25l text \x1b[?1000h\x1b[?1000l'));
  expect(m.replay()).toBe('\x1b[?2004h\x1b[?1006h\x1b[?25l\x1b[?1000l');
  expect(m.altScreen()).toBeFalsy();
  m.see(Buffer.from('\x1b[?1049h'));
  expect(m.altScreen()).toBe(true);
});

test('names: the folder and a number, home for the home folder, only safe letters', () => {
  expect(S.newName('/x/hearth code')).toBe('hearth-code-1');
  expect(S.newName(process.env.HOME)).toBe('home-1');
  expect(S.newName('/x/___')).toBe('session-1');
  expect(S.validName('agentic-coder-1')).toBe(true);
  expect(S.validName('../etc')).toBe(false);
  expect(S.readRecord('../../x')).toBe(null);
});

test('a session line: name, folder, age, who is watching; another Mac\'s home shown as ~', () => {
  const now = Date.parse('2026-10-03T12:00:00Z');
  expect(S.describe({ name: 'a-1', folder: '/Users/someone/p', started: '2026-10-03T11:30:00Z', viewers: 0 }, now, { mac: false })).toBe('a-1 · ~/p · 30 min · in the background');
  expect(S.describe({ name: 'a-1', folder: '/tmp/p', started: '2026-10-03T09:00:00Z', viewers: 2 }, now)).toBe('a-1 · /tmp/p · 3 h · 2 windows open');
});






// ---- 18 Nov 2026, the audit: where the key may go, when it is shown, what a socket without it may hold ----




// ---- end to end: needs a Bun with a pretend terminal (1.3.5 and later) ----------------------------------

const homes = [];
// Every session a test left running is stopped.
afterEach(() => {
  for (const h of homes.splice(0)) {
    let files = [];
    try { files = readdirSync(join(h, 'background')).filter((f) => f.endsWith('.json')); } catch {}
    for (const f of files) { try { process.kill(JSON.parse(readFileSync(join(h, 'background', f), 'utf8')).pid, 'SIGKILL'); } catch {} }
  }
});
function sessionsEnv() {
  const { cwd, env, base } = setup();
  homes.push(env.HEARTH_CODE_HOME);
  // What runInPty gives the app it starts, for one started here (hearth --bg) too.
  const quiet = { HEARTH_CODE_NO_OPEN: '1', HEARTH_CODE_FETCH_EVERY: '0', HEARTH_CODE_CLAUDE_NOTES: 'off', HEARTH_CODE_TIPS: 'off', HEARTH_CODE_MEMORY_LINE: 'off', HEARTH_CODE_HOME_LOOK: 'launcher', HEARTH_CODE_BOT: 'off', HEARTH_CODE_STEPS: 'open', TERM: 'xterm-256color' };
  return { cwd, base, env: { ...env, ...quiet, HEARTH_CODE_SESSIONS: 'on', HEARTH_CODE_MEMORY_SAVE: 'off' } };
}
const coding = (args, { cwd, env }) => spawnSync('bun', [cli, ...args], { cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 20_000 });
// The same without stopping this process: the door the test runs must answer meanwhile.
function codingAsync(args, { cwd, env }) {
  return new Promise((resolve) => {
    const p = spawn('bun', [cli, ...args], { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (c) => { stdout += c; });
    p.stderr.on('data', (c) => { stderr += c; });
    const t = setTimeout(() => p.kill('SIGKILL'), 20_000);
    p.on('close', (status) => { clearTimeout(t); resolve({ status, stdout, stderr }); });
  });
}
const records = (env) => { try { return readdirSync(join(env.HEARTH_CODE_HOME, 'background')).filter((f) => f.endsWith('.json')); } catch { return []; } };
async function until(fn, ms = 15_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await new Promise((r) => setTimeout(r, 100)); }
  return false;
}

test.skipIf(!S.canHost())('ctrl+b leaves the app running; hearth sessions lists it; hearth attach <name> opens that one with what was typed; quitting there ends only it', async () => {
  const { cwd, env } = sessionsEnv();
  const fake = await startFakeServer([]);
  try {
    const a = await runInPty({ cwd, env, url: fake.url, args: [], steps: [
      { wait: '? for shortcuts', ms: 30_000 }, { type: 'hello there' }, { sleep: 400 }, { key: CTRL_B },
      { wait: 'Still running in the background: demo-project-1' },
    ] });
    expect(a.code).toBe(0);
    expect(a.text).toContain('hearth attach demo-project-1');
    // On a line of its own, under the prompt box, not over its edge.
    expect(a.text.split('\n').find((l) => l.includes('Still running in the background'))).not.toMatch(/[─╯╰]/);
    expect(records(env)).toEqual(['demo-project-1.json']);

    // A second one, so hearth attach must open the one named.
    expect(coding(['--bg'], { cwd, env: { ...env, HEARTH_CODE_DEV_URL: fake.url } }).stdout).toContain('Started in the background: demo-project-2');
    const listed = coding(['sessions'], { cwd, env });
    expect(listed.stdout).toContain('demo-project-1 · ');
    expect(listed.stdout).toContain('demo-project-2 · ');
    expect(listed.stdout).toContain('in the background');
    // A name that is no session here: said, with the ones that do run here (another Mac's went with the door, 28 Dec 2026).
    const other = await codingAsync(['attach', 'demo-project-9'], { cwd, env });
    expect(other.status).toBe(1);
    expect(other.stderr).toContain('No background session called demo-project-9 here. These run here: demo-project-1, demo-project-2.');

    // Opened again in a smaller window: the whole screen is drawn again at its size, the typed text still there.
    const b = await runInPty({ cwd, env, cols: 100, rows: 30, args: ['attach', 'demo-project-1'], steps: [
      { wait: 'hello there' }, { wait: '? for shortcuts' }, { sleep: 300 }, { snapshot: 'open' },
      { key: 'ctrlC' }, { sleep: 300 }, { key: 'ctrlC' }, { sleep: 200 }, { key: 'ctrlC' },
      { wait: 'Continue this conversation with' },
    ] });
    expect(b.snapshots.open).toContain('Welcome');
    expect(b.code).toBe(0);
    // demo-project-1 ended; demo-project-2 still runs.
    expect(await until(() => records(env).join() === 'demo-project-2.json')).toBe(true);
    const after = coding(['sessions'], { cwd, env }).stdout;
    expect(after).toContain('demo-project-2 · ');
    expect(after).not.toContain('demo-project-1');
  } finally { await fake.close(); }
}, 90_000);

test.skipIf(!S.canHost())('two windows on one session: what one types shows in both, and the app is drawn at the smaller size', async () => {
  const { cwd, env } = sessionsEnv();
  const fake = await startFakeServer([]);
  let typed;
  const bTyped = new Promise((r) => { typed = r; });
  let b = null;
  try {
    const a = await runInPty({ cwd, env, cols: 150, rows: 45, url: fake.url, args: [], steps: [
      { wait: '? for shortcuts', ms: 30_000 },
      { fn: () => {
        b = runInPty({ cwd, env, cols: 100, rows: 30, args: ['attach', 'demo-project-1'], steps: [
          { wait: '? for shortcuts' }, { type: 'from window b' }, { sleep: 600 }, { snapshot: 'b' }, { fn: () => typed() },
          { wait: 'Continue this conversation with', ms: 20_000 },
        ] });
      } },
      { fn: () => bTyped },
      { sleep: 500 }, { snapshot: 'a' },
      { key: 'ctrlC' }, { sleep: 300 }, { key: 'ctrlC' }, { sleep: 200 }, { key: 'ctrlC' },
      { wait: 'Continue this conversation with' },
    ], timeoutMs: 60_000 });
    const rb = await b;
    expect(rb.snapshots.b).toContain('from window b');
    expect(a.snapshots.a).toContain('from window b');
    // The prompt box's edges, in the bigger window: no wider than the smaller one.
    const edges = a.snapshots.a.split('\n').filter((l) => /[╭╰]─/.test(l));
    expect(edges.length).toBeGreaterThan(0);
    for (const l of edges) expect(l.trimEnd().length).toBeLessThanOrEqual(100);
    expect(a.code).toBe(0);
    expect(rb.code).toBe(0);
    expect(await until(() => records(env).length === 0)).toBe(true);
  } finally { await fake.close(); }
}, 90_000);

test.skipIf(!S.canHost())('closing the window a session started in ends it, as closing a window always did', async () => {
  const { cwd, env } = sessionsEnv();
  const fake = await startFakeServer([]);
  try {
    let host = null;
    await runInPty({ cwd, env, url: fake.url, args: ['--ctx', '31744'], steps: [
      { wait: '? for shortcuts', ms: 30_000 },
      { fn: () => {
        host = JSON.parse(readFileSync(join(env.HEARTH_CODE_HOME, 'background', 'demo-project-1.json'), 'utf8')).pid;
        // The window's own program: the one started with these words that the host did not start
        // (from the code or the built app; the shell lines around it quote them, so they do not match).
        const app = spawnSync('pgrep', ['-P', String(host)], { encoding: 'utf8' }).stdout.trim().split('\n');
        const all = spawnSync('pgrep', ['-f', '--', '--ctx 31744'], { encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean);
        const win = all.filter((p) => !app.includes(p));
        expect(win.length).toBe(1);
        process.kill(Number(win[0]), 'SIGHUP');
      } },
      { sleep: 500 },
    ] });
    expect(host).not.toBe(null);
    expect(await until(() => records(env).length === 0, 20_000)).toBe(true);
    expect(await until(() => { try { process.kill(host, 0); return false; } catch { return true; } })).toBe(true);
  } finally { await fake.close(); }
}, 90_000);



// ---- 3 Oct 2026, the audit's gaps: a stalled window, wrong keys together, a folder for a new session, a lost link ----


test('the folders conversations were had in, latest first: none that is gone or a throwaway one', async () => {
  const dir = join(unitHome, 'convs');
  const repo = join(import.meta.dir, '..', '..');
  const conv = (slug, id, cwd, title, at) => {
    mkdirSync(join(dir, slug), { recursive: true });
    const f = join(dir, slug, `${id}.json`);
    // As saveSession writes it: the title first, the folder among the last keys.
    writeFileSync(f, JSON.stringify({ title, messages: [], cwd, id, updated: new Date(at).toISOString() }));
    utimesSync(f, at / 1000, at / 1000);
  };
  const t = Date.parse('2026-10-03T10:00:00Z');
  conv('terminal', 'a', join(repo, 'terminal'), 'older in terminal', t - 9000);
  conv('terminal', 'b', join(repo, 'terminal'), 'the menu', t - 1000);
  conv('models', 'a', join(repo, 'models'), 'the bench', t - 5000);
  conv('home', 'a', homedir(), 'a question', t - 7000);
  conv('gone', 'a', join(repo, 'no-such-folder'), 'gone', t - 100);
  conv('tmp', 'a', unitHome, 'a test project', t - 50);
  const { recentFolders } = await import('../src/app/store.mjs');
  expect(recentFolders({ dir }).map((f) => [f.folder, f.title, f.convs])).toEqual([
    [join(repo, 'terminal'), 'the menu', 2], [join(repo, 'models'), 'the bench', 1], [homedir(), 'a question', 1],
  ]);
  expect(recentFolders({ dir, max: 1 }).length).toBe(1);
  expect(recentFolders({ dir: join(unitHome, 'nothing-here') })).toEqual([]);
  // Left to the caller to check (the door does, with a time limit): the folder that is gone comes too.
  expect(recentFolders({ dir, exists: null }).map((f) => f.title)).toEqual(['gone', 'the menu', 'the bench', 'a question']);
  // Only the first and last bytes of a conversation are read, never the whole of it: one whose
  // middle is not even JSON (and 3 MB long) is read all the same, quotes in its title included.
  mkdirSync(join(dir, 'big'), { recursive: true });
  writeFileSync(join(dir, 'big', 'z.json'), `{"title":"the \\"big\\" one","messages":[${'x'.repeat(3_000_000)}],"cwd":${JSON.stringify(join(repo, 'tools'))},"id":"z","updated":"2026-10-03T11:00:00.000Z"}`);
  utimesSync(join(dir, 'big', 'z.json'), (t + 5000) / 1000, (t + 5000) / 1000);
  const t0 = performance.now();
  expect(recentFolders({ dir })[0]).toEqual({ folder: join(repo, 'tools'), title: 'the "big" one', updated: '2026-10-03T11:00:00.000Z', convs: 1 });
  expect(performance.now() - t0).toBeLessThan(500);
  // A throwaway run is told by its folder's name: its file is never opened (this one cannot be read as one).
  mkdirSync(join(dir, 'private-var-folders-x-T-agentic-e2e-1-demo-project'), { recursive: true });
  writeFileSync(join(dir, 'private-var-folders-x-T-agentic-e2e-1-demo-project', 'a.json'), 'not a conversation');
  expect(recentFolders({ dir }).length).toBe(4);
  // And what the app itself saves is what this reads (the two are written apart: store.mjs).
  const { saveSession } = await import('../src/app/store.mjs');
  saveSession(join(repo, 'terminal'), 'made-by-the-app', { title: 'saved by the app', messages: [{ role: 'user', content: 'hi' }] });
  expect(recentFolders().map((f) => [f.folder, f.title])).toEqual([[join(repo, 'terminal'), 'saved by the app']]);
});



// A session whose program is not the app: `cmd` in a host of its own, in the throwaway home.
async function plainHost(name, cmd, home) {
  const spec = { name, folder: unitHome, cmd, cols: 100, rows: 30 };
  const p = spawn('bun', [cli, 'session-host'], { cwd: unitHome, stdio: 'ignore', env: { ...process.env, HEARTH_CODE_HOME: home, HEARTH_CODE_HOST_SPEC: JSON.stringify(spec) } });
  const file = join(home, 'background', `${name}.json`);
  const ok = await until(() => { try { const r = JSON.parse(readFileSync(file, 'utf8')); return r.socket && existsSync(r.socket); } catch { return false; } });
  if (!ok) { p.kill('SIGKILL'); throw new Error('the host did not start'); }
  return { stop: () => p.kill('SIGKILL'), record: () => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } } };
}


test('a window whose link goes quiet opens the same session again by itself, and says so meanwhile; a session that ended meanwhile is said', async () => {
  // A door of the test's own: it names the session and answers check-ins until told to go quiet.
  let quietNow = false;
  let hellos = [];
  let gone = false;
  const server = net.createServer((sock) => {
    const read = S.frameReader((kind, body) => {
      if (kind === S.F.HELLO) {
        const h = S.json(body);
        hellos.push(h);
        if (gone) { sock.end(S.frame(S.F.NOTE, { text: 'No session called demo-1 here.', gone: true })); return; }
        sock.write(S.frame(S.F.NAMED, { name: 'demo-1', v: 2, beats: true, mac: 'work-mac' }));
        sock.write(S.frame(S.F.OUTPUT, `screen ${hellos.length}`));
      } else if (kind === S.F.PING && !quietNow) sock.write(S.frame(S.F.PONG));
    });
    sock.on('data', (c) => read(c));
    sock.on('error', () => {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const input = new PassThrough();
  const output = new PassThrough();
  output.columns = 90; output.rows = 28;
  let shown = '';
  output.on('data', (c) => { shown += c; });
  try {
    const view = S.viewSession({
      name: 'a new session on work-mac', where: 'work-mac', input, output,
      connect: () => net.connect({ host: '127.0.0.1', port }),
      hello: { key: 'k', v: 2, op: 'new', folder: '~/x' },
      again: (n) => ({ key: 'k', v: 2, op: 'attach', name: n, again: true }),
      beatMs: 120, retryMs: 150,
    });
    expect(await until(() => shown.includes('screen 1'), 5000)).toBe(true);
    expect(hellos[0]).toMatchObject({ op: 'new', folder: '~/x', cols: 90, rows: 28 });
    // The link stalls: nothing closes, nothing answers. The window notices, says so, and opens demo-1 again.
    quietNow = true;
    expect(await until(() => shown.includes('Connection to work-mac lost, reconnecting'), 5000)).toBe(true);
    quietNow = false;
    expect(await until(() => shown.includes('screen 2'), 5000)).toBe(true);
    expect(hellos[1]).toMatchObject({ op: 'attach', name: 'demo-1', again: true, key: 'k' });
    // The session ends on the other Mac while the link is down: said, and the window is given back.
    gone = true;
    quietNow = true;
    expect(await view).toBe(0);
    expect(shown).toContain('demo-1 ended on work-mac while the link was down');
  } finally { server.close(); }
}, 30_000);


// ---- 3 Oct 2026, the first try between two real Macs: the other Mac took connections and said nothing for minutes ----



// ---- /jumptomac (3 Oct 2026): the window goes to another Mac's sessions and comes back ----



// ---- the size a session is drawn at (4 Oct 2026, the owner's pick: "the one I'm using") ----

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('keys someone typed, against what a terminal sends by itself', () => {
  for (const k of ['a', '\x1b[A', '\r', '\x1b[<0;10;5M', '\x1b[<64;10;5M', '\x1b[<32;10;5M', '\x1b[12;5Rx']) expect([k, S.typedBySomeone(k)]).toEqual([k, true]);
  // The answer to a cursor question, focus in and out, the mouse moving with no button held.
  for (const k of ['\x1b[12;5R', '\x1b[I', '\x1b[O', '\x1b[<35;10;5M', '\x1b[I\x1b[3;1R']) expect([k, S.typedBySomeone(k)]).toEqual([k, false]);
});

test.skipIf(!S.canHost())('the app is drawn for the window used last (opened, typed in, resized); the window the door opened by itself only shows until it is used; a resize that ends where it began draws it all again', async () => {
  const home = process.env.HEARTH_CODE_HOME;
  // A program that prints its terminal's size at the start and at each change.
  const show = "const p = () => process.stdout.write('[' + process.stdout.rows + ' ' + process.stdout.columns + ']'); p(); process.stdout.on('resize', p); setInterval(() => {}, 1000);";
  const h = await plainHost('size-1', [process.execPath, '-e', show], home);
  const rec = h.record();
  const open = (hello) => new Promise((res) => {
    const s = net.connect(rec.socket);
    const w = { s, out: '', drawn: [] };
    const read = S.frameReader((kind, body) => {
      if (kind === S.F.OUTPUT) w.out += Buffer.from(body).toString('latin1');
      else if (kind === S.F.DRAWN) w.drawn.push(S.json(body));
    });
    s.on('data', (c) => read(c));
    s.on('error', () => {});
    s.on('connect', () => { s.write(S.frame(S.F.HELLO, hello)); res(w); });
  });
  const sizes = (w) => [...w.out.matchAll(/\[(\d+) (\d+)\]/g)].map((m) => `${m[2]}×${m[1]}`);
  const now = (w) => sizes(w).at(-1);
  try {
    const a = await open({ cols: 120, rows: 40 });
    const aOpened = Date.now();
    expect(await until(() => now(a) === '120×40', 5000)).toBe(true);
    expect(await until(() => a.drawn.length > 0, 3000)).toBe(true);
    expect(a.drawn.at(-1)).toEqual({ cols: 120, rows: 40, yours: true, files: true });
    // The window the door opens by itself: smaller, and settling on a size as it opens. The app stays drawn for a
    // (before 4 Oct it shrank to the smallest window), and that window is told the size, to cut its lines.
    const m = await open({ cols: 80, rows: 24, mirror: true });
    m.s.write(S.frame(S.F.SIZE, { cols: 78, rows: 22 }));
    expect(await until(() => m.drawn.length > 0, 3000)).toBe(true);
    await sleep(400);
    expect(now(a)).toBe('120×40');
    expect(m.drawn.at(-1)).toEqual({ cols: 120, rows: 40, yours: false, files: true });
    // A window back after a lost link, or one that only watches (huge, as a watch-only window opens): not used yet.
    const w = await open({ cols: 400, rows: 200, via: 'door', again: true });
    await sleep(400);
    expect(now(a)).toBe('120×40');
    w.s.destroy();
    // What its terminal sends by itself (a cursor answer, focus) is not someone using it.
    m.s.write(S.frame(S.F.INPUT, '\x1b[5;1R\x1b[I'));
    await sleep(400);
    expect(now(a)).toBe('120×40');
    // Typed in: drawn for it, and every window is told.
    m.s.write(S.frame(S.F.INPUT, 'x'));
    expect(await until(() => now(a) === '78×22', 5000)).toBe(true);
    expect(await until(() => a.drawn.at(-1)?.cols === 78 && m.drawn.at(-1)?.cols === 78, 3000)).toBe(true);
    expect([a.drawn.at(-1).yours, m.drawn.at(-1).yours]).toEqual([false, true]);
    // a resized (well after it opened): drawn for a again, at its new size.
    await sleep(Math.max(0, 2200 - (Date.now() - aOpened)));
    a.s.write(S.frame(S.F.SIZE, { cols: 150, rows: 50 }));
    expect(await until(() => now(a) === '150×50', 5000)).toBe(true);
    // Resized and ended where it began: the whole screen again (one row less and back).
    const n = sizes(a).length;
    a.s.write(S.frame(S.F.SIZE, { cols: 150, rows: 50 }));
    expect(await until(() => sizes(a).length >= n + 2, 5000)).toBe(true);
    expect(sizes(a).slice(n)).toEqual(['150×49', '150×50']);
    // a leaves: drawn for the one used before it.
    a.s.write(S.frame(S.F.LEAVE));
    expect(await until(() => now(m) === '78×22', 5000)).toBe(true);
    m.s.destroy();
  } finally { h.stop(); }
}, 40_000);

test('a window narrower than the app is drawn cuts its lines at its edge; on another Mac its size goes once it holds still; leaving puts the wrapping back', async () => {
  const sizes = [];
  let conn = null;
  const server = net.createServer((sock) => {
    conn = sock;
    const read = S.frameReader((kind, body) => {
      if (kind === S.F.HELLO) {
        sock.write(S.frame(S.F.NAMED, { name: 'demo-1', v: 2, beats: true, mac: 'work-mac' }));
        sock.write(S.frame(S.F.DRAWN, { cols: 120, rows: 40 }));
      } else if (kind === S.F.SIZE) sizes.push(S.json(body));
    });
    sock.on('data', (c) => read(c));
    sock.on('error', () => {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const input = new PassThrough();
  const output = new PassThrough();
  output.columns = 100; output.rows = 30;
  let shown = '';
  output.on('data', (c) => { shown += c; });
  const count = (seq) => shown.split(seq).length - 1;
  try {
    const view = S.viewSession({
      name: 'demo-1', where: 'work-mac', input, output,
      connect: () => net.connect({ host: '127.0.0.1', port: server.address().port }),
      hello: { key: 'k', v: 2, op: 'attach', name: 'demo-1' }, again: (n) => ({ key: 'k', v: 2, op: 'attach', name: n, again: true }),
    });
    // 100 columns, drawn at 120: cut.
    expect(await until(() => count('\x1b[?7l') === 1, 5000)).toBe(true);
    // Dragged wider: the wrapping back the moment it is wide enough; one size sent, the last, once it holds still.
    for (const c of [110, 125, 130]) { output.columns = c; output.emit('resize'); await sleep(20); }
    expect(count('\x1b[?7h')).toBe(1);
    expect(sizes).toEqual([]);
    expect(await until(() => sizes.length === 1, 3000)).toBe(true);
    await sleep(250);
    expect(sizes).toEqual([{ cols: 130, rows: 30 }]);
    // Drawn wider again (another window used): cut again. Drawn for this window (mid-drag it can be narrower): not cut.
    conn.write(S.frame(S.F.DRAWN, { cols: 160, rows: 50 }));
    expect(await until(() => count('\x1b[?7l') === 2, 3000)).toBe(true);
    conn.write(S.frame(S.F.DRAWN, { cols: 160, rows: 50, yours: true }));
    expect(await until(() => count('\x1b[?7h') === 2, 3000)).toBe(true);
    // The session ends: the window wraps again, as before it opened.
    conn.end(S.frame(S.F.ENDED, { code: 0 }));
    expect(await view).toBe(0);
    expect(count('\x1b[?7h')).toBe(3);
  } finally { server.close(); }
}, 15_000);


test.skipIf(!S.canHost())('a file dropped into a window on another Mac goes over with the paste: the host saves it and the app gets the saved copy\'s path; a window on this Mac sends the keys as typed', async () => {
  const home = process.env.HEARTH_CODE_HOME;
  // The app: a program that says back every paste it is given (its brackets, its text).
  const h = await plainHost('drop-1', ['/bin/sh', '-c', 'stty raw -echo; exec cat'], home);
  const rec = h.record();
  const away = mkdtempSync(join(tmpdir(), 'hearth-code-other-mac-'));
  const shot = join(away, 'Screenshot 2026-10-08 at 2.54.31 PM.png');
  const big = Buffer.alloc(S.DROP_PIECE + 1234, 7); // two pieces
  writeFileSync(shot, big);
  const paste = (p) => `\x1b[200~${p.replace(/ /g, '\\ ')} \x1b[201~`;
  const input = new PassThrough();
  const output = new PassThrough();
  output.columns = 100; output.rows = 30;
  let shown = '';
  output.on('data', (c) => { shown += c; });
  try {
    const view = S.viewSession({ connect: S.localConnect(rec), name: 'drop-1', where: 'mac-mini', input, output });
    expect(await until(() => h.record()?.viewers === 1, 5000)).toBe(true);
    await sleep(300); // the host's DRAWN (with `files`) has come
    input.write(paste(shot));
    const saved = () => readdirSync(join(home, 'attachments', 'door'), { recursive: true }).find((f) => String(f).endsWith('.png'));
    expect(await until(() => { try { return Boolean(saved()) && shown.includes('attachments/door/'); } catch { return false; } }, 5000)).toBe(true);
    const copy = join(home, 'attachments', 'door', String(saved()));
    expect(readFileSync(copy).equals(big)).toBe(true);
    // The app was given the copy's path, escaped as Terminal types one, and nothing of the other Mac's.
    expect(shown).toContain(S.escapedPath(copy));
    expect(shown).not.toContain(away);
    expect(S.escapedPath('/a b/x (1) PM.png')).toBe('/a\\ b/x\\ \\(1\\)\\ PM.png');
    // Words with a path in them, and a path that is not on this Mac: as typed.
    shown = '';
    input.write('\x1b[200~see /nowhere/x.png\x1b[201~');
    expect(await until(() => shown.includes('see /nowhere/x.png'), 5000)).toBe(true);
    input.write('\x02');
    await view;
  } finally { h.stop(); }
  // A window on this Mac (no `where`) sends the path itself: the file is right there.
  const h2 = await plainHost('drop-2', ['/bin/sh', '-c', 'stty raw -echo; exec cat'], home);
  const in2 = new PassThrough();
  const out2 = new PassThrough();
  out2.columns = 100; out2.rows = 30;
  let shown2 = '';
  out2.on('data', (c) => { shown2 += c; });
  try {
    const view = S.viewSession({ connect: S.localConnect(h2.record()), name: 'drop-2', input: in2, output: out2 });
    expect(await until(() => h2.record()?.viewers === 1, 5000)).toBe(true);
    await sleep(300);
    in2.write(paste(shot));
    expect(await until(() => shown2.includes(away), 5000)).toBe(true);
    in2.write('\x02');
    await view;
  } finally { h2.stop(); }
}, 40_000);

test('a window on another Mac sends a dropped file only to a host that takes files (its DRAWN says so); to an older one, the keys as typed', async () => {
  const got = [];
  let conn = null;
  const server = net.createServer((sock) => {
    conn = sock;
    const read = S.frameReader((kind, body) => {
      if (kind === S.F.HELLO) { sock.write(S.frame(S.F.NAMED, { name: 'demo-1', v: 2, mac: 'work-mac' })); sock.write(S.frame(S.F.DRAWN, { cols: 100, rows: 30 })); }
      else got.push([kind, kind === S.F.INPUT ? Buffer.from(body).toString('utf8') : S.json(body)]);
    });
    sock.on('data', (c) => read(c));
    sock.on('error', () => {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const away = mkdtempSync(join(tmpdir(), 'hearth-code-other-mac-'));
  const notes = join(away, 'my notes.txt');
  writeFileSync(notes, 'remember the milk');
  const paste = `\x1b[200~${notes.replace(/ /g, '\\ ')} \x1b[201~`;
  const input = new PassThrough();
  const output = new PassThrough();
  output.columns = 100; output.rows = 30;
  try {
    const view = S.viewSession({ name: 'demo-1', where: 'work-mac', input, output, connect: () => net.connect({ host: '127.0.0.1', port: server.address().port }), hello: { key: 'k', v: 2, op: 'attach', name: 'demo-1' } });
    expect(await until(() => conn !== null, 3000)).toBe(true);
    await sleep(200);
    input.write(paste); // an older host: no `files`
    expect(await until(() => got.length === 1, 3000)).toBe(true);
    expect(got[0]).toEqual([S.F.INPUT, paste]);
    conn.write(S.frame(S.F.DRAWN, { cols: 100, rows: 30, files: true }));
    await sleep(200);
    input.write(paste);
    expect(await until(() => got.length === 3, 3000)).toBe(true);
    const [file, pasted] = [got[1], got[2]];
    expect(file[0]).toBe(S.F.FILE);
    expect([file[1].name, file[1].part, file[1].last, Buffer.from(file[1].data, 'base64').toString()]).toEqual(['my notes.txt', 0, true, 'remember the milk']);
    expect(pasted[0]).toBe(S.F.PASTE);
    expect(Buffer.from(pasted[1].keys, 'base64').toString()).toBe(paste);
    expect(pasted[1].files).toEqual([{ raw: notes.replace(/ /g, '\\ '), id: file[1].id }]);
    // Words with a path in them are not a drop: as typed.
    input.write(`\x1b[200~look at ${notes.replace(/ /g, '\\ ')} please\x1b[201~`);
    expect(await until(() => got.length === 4, 3000)).toBe(true);
    expect(got[3][0]).toBe(S.F.INPUT);
    conn.end(S.frame(S.F.ENDED, { code: 0 }));
    expect(await view).toBe(0);
  } finally { server.close(); }
}, 15_000);
