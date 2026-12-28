// Always-on loops (23 Dec 2026, the owner's pick for "a loop that is truly a loop", then "build it all"): a loop that never stops lives
// in a process of its own from before its first run, so a window closing or crashing cuts no run of it; one whose process went (the Mac
// restarted, it was killed) is brought back, and the door's login item asks Terminal to do it every 5 minutes; a run that was cut off
// tells the next where it had got to; and the Mac is kept awake while a loop is on (loops-keeper.mjs, loops.mjs, awake.mjs). The
// page following such a loop is window-loops.test.mjs.
import { test, expect } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'hearth-code-always-'));
process.env.HEARTH_CODE_HOME = join(root, 'home');
const L = await import('../src/app/loops.mjs');
const { handOver, handOffLoops, runKeeper, bringBack, loopsWaiting, wakeLoops, LOOPS_START, ensureLoopsItem, ensureLook, LOOPS_LABEL, downWords, backWords } = await import('../src/app/loops-keeper.mjs');
const { keepAwake } = await import('../src/app/awake.mjs');

const MIN = 60_000;
const REACH = { name: 'M', where: 'its service', limit: 3, mode: 'auto' };
const DEAD = 99_999_998; // no such process
let seq = 0;
// A window's loops with pretend runs and a clock the test moves; its pid is a live one that is not this test's (the process's).
function windowIn({ home = join(root, `w${++seq}`), reach = REACH, pid = process.ppid, goOn = null, awake = null, t0 = 1_800_000_000_000 } = {}) {
  const clock = { t: t0 }, runs = [];
  const m = new L.Loops({ home, pid, folder: root, name: 'shop', now: () => clock.t, reach: () => reach, goOn, awake, status: () => ({ on: true, name: 'M', where: 'its service', limit: 3, mode: 'auto' }), start: fake(runs) });
  return { m, runs, clock, home, to(ms) { clock.t += ms; m.tick(); } };
}
const fake = (runs) => (spec) => { const fns = []; const r = { spec, sent: [], emit: (ev) => fns.forEach((f) => f(ev)) }; runs.push(r); return { on: (f) => fns.push(f), send: (x) => r.sent.push(x), kill() {} }; };
const starter = () => { const got = []; return { got, start: (cmd, args, o) => { got.push({ cmd, args, o }); return { on() {}, unref() {} }; } }; };
const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 5; i++) { if (fn()) return true; await Bun.sleep(5); } return false; };
const rules = (more = {}) => { const r = L.rulesOf({ name: 'Better', mode: 'auto', message: 'make it better', every: 'right away', never: true, ...more }); if (r.error) throw new Error(r.error); return r.rules; };

// Every loop since 24 Dec 2026 (the owner's pick "Closing the window keeps the run"): until then the window kept the ones that may end,
// and closing it stopped their run under way, which started over in the background.
test('a loop goes to a process of its own before its first run, one that may end too; the window closing cuts none of their runs', async () => {
  const s = starter(), w = windowIn({ goOn: (m, ids) => handOver(m, ids, m.reach(), { self: ['hearth'], env: {}, start: s.start }) });
  const never = w.m.add(rules()), often = w.m.add(rules({ name: 'Tests', message: 'run the tests', every: 'Thu, Fri at 03:00', never: false })), soon = w.m.add(rules({ name: 'Watch', message: 'watch the network', every: '10m', never: false }));
  w.to(1000);
  // gone from the window before a run of theirs started here, and a process started for them (one, with no folder named: it takes the post)
  expect(w.m.loops).toEqual([]);
  expect(w.runs).toEqual([]);
  expect(s.got.map((g) => g.args)).toEqual([['loops-keep']]);
  const post = readdirSync(L.loopsDir(w.home)).filter((f) => f.startsWith('keep-'));
  expect(post.length).toBe(1);
  // the process: it takes them, keeps where each came from, and runs the ones that are due
  const runs = [], clock = { t: w.clock.t };
  const over = runKeeper(null, { home: w.home, pid: process.pid, every: 5, now: () => clock.t, signals: false, start: fake(runs), awake: null });
  expect(await until(() => runs.length === 2)).toBe(true);
  expect(runs.map((r) => r.spec.prompt.split('\n')[0]).sort()).toEqual(['make it better', 'watch the network']);
  expect(L.readState(w.home, process.pid)).toMatchObject({ background: true, loops: [{ name: 'Better', never: true, was: `${process.ppid}:${never.id}` }, { name: 'Tests', never: false, state: 'waiting', was: `${process.ppid}:${often.id}` }, { name: 'Watch', never: false, was: `${process.ppid}:${soon.id}` }] });
  // the window closes (or crashes): it has nothing left to hand over, no other process starts, and the runs under way go on
  const s2 = starter();
  expect(handOffLoops(w.m, REACH, { self: ['hearth'], env: {}, start: s2.start })).toBe(0);
  expect(s2.got).toEqual([]);
  await Bun.sleep(60);
  expect(L.readState(w.home, process.pid).loops.map((l) => [l.name, l.current?.n ?? null])).toEqual([['Better', 1], ['Tests', null], ['Watch', 1]]);
  expect(runs.length).toBe(2); // none started over
  const watch = runs.find((r) => r.spec.prompt.startsWith('watch the network'));
  watch.emit({ t: 'tool', label: 'Bash', arg: 'netstat -anv' }); watch.emit({ t: 'end', reason: 'done', final: 'All clear', secs: 1, steps: 1 });
  expect(await until(() => L.readState(w.home, process.pid).loops.find((l) => l.name === 'Watch').runs.length === 1)).toBe(true);
  expect(L.readState(w.home, process.pid).loops.find((l) => l.name === 'Watch').runs[0]).toMatchObject({ n: 1, ok: true, summary: 'All clear' });
  const first = runs.find((r) => r.spec.prompt.startsWith('make it better'));
  first.emit({ t: 'tool', label: 'Edit', arg: 'menu.jsx' }); first.emit({ t: 'end', reason: 'done', final: 'Made the menu one line.', secs: 1, steps: 1 });
  clock.t += 2000;
  const better = () => runs.filter((r) => r.spec.prompt.startsWith('make it better'));
  expect(await until(() => better().length === 2)).toBe(true); // and the next right away
  expect(better()[1].spec.prompt).toContain('Run 2 of a loop that runs again as soon as a run ends');
  expect(better()[1].spec.prompt).not.toContain('NEXT RUN IN');
  for (const l of L.readState(w.home, process.pid).loops) L.sendCommand(w.home, process.pid, { op: 'stop', id: l.id });
  expect(await over).toBe(0);
});

test('where a run cannot reach the model without the window (this Mac’s own model), it stays and runs there, as before', () => {
  const s = starter(), w = windowIn({ reach: null, goOn: (m, ids) => handOver(m, ids, m.reach(), { self: ['hearth'], env: {}, start: s.start }) });
  w.m.add(rules());
  w.to(1000);
  expect([w.m.loops.length, w.runs.length, s.got.length]).toEqual([1, 1, 0]);
  // and turned off (HEARTH_CODE_LOOPS_KEEP=off): the same
  const w2 = windowIn({ goOn: (m, ids) => handOver(m, ids, m.reach(), { self: ['hearth'], env: { HEARTH_CODE_LOOPS_KEEP: 'off' }, start: s.start }) });
  w2.m.add(rules()); w2.to(1000);
  expect([w2.m.loops.length, w2.runs.length, s.got.length]).toEqual([1, 1, 0]);
});

test('its process was killed part way through a run: brought back, and the next run is told where the cut-off one had got to', async () => {
  const w = windowIn({ pid: process.pid });
  w.m.background = true;
  const l = w.m.add(rules());
  w.to(1000);
  w.runs[0].emit({ t: 'tool', label: 'Read', arg: 'menu.jsx' }); w.runs[0].emit({ t: 'tool', label: 'Edit', arg: 'menu.jsx' }); w.runs[0].emit({ t: 'text', text: 'The menu is two lines; making it one.' });
  w.m.save();
  // gone, mid-run: the same state under a number nothing has
  renameSync(L.dirOf(w.home, process.pid), L.dirOf(w.home, DEAD));
  expect(loopsWaiting(w.home)).toBe(1);
  const s = starter();
  expect(bringBack({ home: w.home, self: ['hearth'], env: {}, start: s.start, now: w.clock.t })).toBe(1);
  expect(loopsWaiting(w.home)).toBe(1); // in the post, with no process yet
  const runs = [], clock = { t: w.clock.t };
  const over = runKeeper(s.got[0].args[1], { home: w.home, pid: process.pid, every: 5, now: () => clock.t, signals: false, start: fake(runs), awake: null });
  expect(await until(() => runs.length === 1)).toBe(true);
  expect(loopsWaiting(w.home)).toBe(0);
  const p = runs[0].spec.prompt;
  expect(p).toContain('Run 1 was cut off before it finished: its process had ended (the Mac restarted, or it was stopped).');
  expect(p).toContain('- Read menu.jsx\n- Edit menu.jsx');
  expect(p).toContain('It had said: The menu is two lines; making it one.');
  expect(p).toContain('Carry on from where it got to');
  // told once: the run after it is not
  runs[0].emit({ t: 'tool', label: 'Edit', arg: 'menu.jsx' }); runs[0].emit({ t: 'end', reason: 'done', final: 'One line now.', secs: 1, steps: 1 });
  clock.t += 2000;
  expect(await until(() => runs.length === 2)).toBe(true);
  expect(runs[1].spec.prompt).not.toContain('was cut off');
  L.sendCommand(w.home, process.pid, { op: 'stop', id: l.id });
  expect(await over).toBe(0);
});

test('a run that took longer than it may, or whose model stopped answering part way: the next carries on from it', () => {
  const w = windowIn({ pid: DEAD - 1 });
  w.m.add(rules({ longest: 30 }));
  w.to(1000);
  w.runs[0].emit({ t: 'tool', label: 'Bash', arg: 'bun test' });
  w.to(31 * MIN); // past its 30 minutes: cut, and the next due
  w.to(1000);
  expect(w.runs.length).toBe(2);
  expect(w.runs[1].spec.prompt).toContain('Run 1 was cut off before it finished: it ran longer than 30m, its limit.');
  expect(w.runs[1].spec.prompt).toContain('- Bash bun test');
  // the model stopped answering after a step: tried again later, told where it had got to; one with no step is not told
  w.runs[1].emit({ t: 'tool', label: 'Edit', arg: 'list.jsx' });
  w.runs[1].emit({ t: 'end', reason: 'error', final: 'connection refused', secs: 1, steps: 1 });
  w.to(10 * MIN);
  expect(w.runs.length).toBe(3);
  expect(w.runs[2].spec.prompt).toContain('the model stopped answering');
  expect(w.runs[2].spec.prompt).toContain('- Edit list.jsx');
  w.runs[2].emit({ t: 'end', reason: 'error', final: 'connection refused', secs: 1, steps: 0 });
  w.to(10 * MIN);
  expect(w.runs.length).toBe(4);
  expect(w.runs[3].spec.prompt).not.toContain('was cut off');
});

test('the Mac is kept awake while a loop is on, let go while all are paused or over, and when the window goes', () => {
  const said = [], w = windowIn({ reach: null, awake: (on) => said.push(on) });
  w.to(1000);
  expect(said).toEqual([]); // no loop: nothing asked
  const l = w.m.add(rules({ every: '10m' }));
  w.to(1000);
  expect(said).toEqual([true]);
  expect(L.readState(w.home, process.ppid).awake).toBe(true);
  w.m.apply({ op: 'pause', id: l.id }); w.to(1000);
  w.runs[0].emit({ t: 'end', reason: 'done', final: 'ok', secs: 1, steps: 1 }); w.to(1000); // paused after its run
  expect(said).toEqual([true, false]);
  w.m.apply({ op: 'pause', id: l.id }); w.to(1000); // the same button goes on
  expect(said).toEqual([true, false, true]);
  w.m.close();
  expect(said).toEqual([true, false, true, false]);
});

test('keepAwake: macOS’s caffeinate, gone with the process; let go; never off a Mac or when turned off', () => {
  const made = [], start = (cmd, args) => { const c = { cmd, args, killed: false, on() {}, unref() {}, kill() { c.killed = true; } }; made.push(c); return c; };
  const a = keepAwake({ pid: 4242, env: {}, start, platform: 'darwin' });
  expect([a(true), a(true)]).toEqual([true, true]);
  expect(made.map((c) => [c.cmd, c.args])).toEqual([['/usr/bin/caffeinate', ['-i', '-s', '-w', '4242']]]); // once
  expect(a(false)).toBe(false);
  expect(made[0].killed).toBe(true);
  expect(keepAwake({ env: { HEARTH_CODE_LOOPS_AWAKE: 'off' }, start, platform: 'darwin' })(true)).toBe(false);
  expect(keepAwake({ env: {}, start, platform: 'linux' })(true)).toBe(false);
  expect(made.length).toBe(1);
});

// 27 Dec 2026 (the owner's pick "Bring back every loop still inside its time"): before, only a loop on set days or that never stops was
// brought back, and one every 10 minutes was lost with its process (the Mac restarted) with nothing said.
test('a loop every 10 minutes goes on after its process went, inside its 24 hours; one whose 24 hours ran out meanwhile is over', () => {
  const home = join(root, 'plain'), w = windowIn({ home, pid: process.pid });
  w.m.background = true;
  w.m.add(rules({ name: 'Tests', every: '10m', never: false }));
  w.m.add(rules({ name: 'Old', every: '10m', never: false }));
  const t = w.clock.t, [tests, old] = w.m.loops;
  expect(tests.endsAt).toBe(t + 24 * 60 * MIN);
  old.endsAt = t - MIN; // its 24 hours ran out while it was gone
  w.m.save();
  renameSync(L.dirOf(home, process.pid), L.dirOf(home, DEAD));
  expect(L.toBringBack(L.readState(home, DEAD), t).map((l) => l.name)).toEqual(['Tests']);
  expect(loopsWaiting(home, t)).toBe(1);
  const s = starter();
  expect(bringBack({ home, self: ['hearth'], env: {}, start: s.start, now: t })).toBe(1);
  expect(s.got.map((g) => g.args[0])).toEqual(['loops-keep']); // a process for it
  expect(L.readState(home, DEAD).loops.map((l) => l.name)).toEqual(['Old']); // over, kept to read
  const post = readdirSync(L.loopsDir(home)).find((n) => n.startsWith('keep-'));
  const h = JSON.parse(readFileSync(join(L.loopsDir(home), post, 'handed.json'), 'utf8'));
  expect(h.back).toBe(true);
  expect(h.loops.map((l) => [l.name, l.endsAt, l.state])).toEqual([['Tests', t + 24 * 60 * MIN, 'waiting']]); // its 24 hours still count from its start
  // and later than its 24 hours, nothing waits
  expect(loopsWaiting(join(root, 'none'), t)).toBe(0);
});

// 27 Dec 2026 (the plan's step 6): FileVault runs nothing of yours before a login, so after a restart a loop may wait hours; it says so.
test('after a restart, the loop says how long it waited for a login and how many of its runs were missed, and the process says it in its chat', async () => {
  const home = join(root, 'down'), w = windowIn({ home, pid: process.pid });
  w.m.background = true;
  w.m.add(rules({ name: 'Tests', every: '10m', never: false }));
  const t0 = new Date(2027, 0, 5, 3, 2).getTime(), [l] = w.m.loops; // Tue 5 Jan 2027, 3:02 AM: its process wrote last
  l.nextAt = t0 + 5 * MIN; l.endsAt = t0 + 20 * 60 * MIN;
  w.m.save();
  const file = join(L.dirOf(home, process.pid), 'state.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), beat: t0, updated: t0 }));
  renameSync(L.dirOf(home, process.pid), L.dirOf(home, DEAD));
  const booted = t0 + 2 * MIN, now = new Date(2027, 0, 5, 8, 15).getTime(); // the Mac came back at 3:04; the login was at 8:15
  expect(bringBack({ home, self: ['hearth'], env: {}, start: starter().start, now, booted })).toBe(1);
  const post = join(L.loopsDir(home), readdirSync(L.loopsDir(home)).find((n) => n.startsWith('keep-')));
  const h = JSON.parse(readFileSync(join(post, 'handed.json'), 'utf8'));
  expect(h.why).toBe('The Mac restarted at 3:04 AM. It went on at 8:15 AM, after the login');
  expect(h.missed).toEqual({ [l.id]: 30 }); // 3:07 to 8:15, every 10 minutes
  expect(backWords(h.why, 30)).toBe('The Mac restarted at 3:04 AM. It went on at 8:15 AM, after the login. 30 runs missed meanwhile; the next one runs now.');
  expect(backWords('Its process ended at 3:02 AM. It went on at 3:05 AM', 0)).toBe('Its process ended at 3:02 AM. It went on at 3:05 AM.');
  // a process that stopped with no restart: no time for it (its last write may be hours before it stopped), only when it went on
  expect(downWords({ beat: t0 }, { now, booted: t0 - 24 * 60 * MIN })).toBe('Its process had stopped. It went on at 8:15 AM');
  // a restart on another day says the day
  expect(downWords({ beat: t0 - 48 * 60 * MIN }, { now, booted: t0 - 24 * 60 * MIN + 2 * MIN })).toBe('The Mac restarted at Mon 3:04 AM. It went on at 8:15 AM, after the login');
  // the process that takes it says it in the loop's own line, once
  const kpid = process.ppid, runs = [];
  const done = runKeeper(post, { home, pid: kpid, every: 20, start: fake(runs), awake: null, signals: false, now: () => now });
  expect(await until(() => (L.readState(home, kpid)?.log ?? []).some((x) => x.kind === 'state'), 3000)).toBe(true);
  expect(L.readState(home, kpid).log.filter((x) => x.kind === 'state').map((x) => x.text)).toEqual([backWords(h.why, 30)]);
  L.sendCommand(home, kpid, { op: 'stop', id: L.readState(home, kpid).loops[0].id });
  expect(await Promise.race([done, Bun.sleep(5000).then(() => 'still going')])).toBe(0);
});

// 27 Dec 2026 (the owner's pick "Yes, add it"): before, only the door's login item looked for loops waiting, and only while the door
// was on; with it off, loops waited after a restart until hearth code or a Terminal opened.
test('the loops’ own login item: put in as a loop goes to the background, loaded once, and taken out by its own look when no loop is left', () => {
  const home = join(root, 'item'), agents = join(root, 'agents'), calls = [], launch = (...a) => { calls.push(a); return { status: 0 }; };
  const on = { env: { HEARTH_CODE_HOME: home }, agents, launch, platform: 'darwin', app: null }, app = ['/Users/x/.hearth-code/app/hearth-code'];
  // a loop given to the background puts it in, with the window's own command
  const got = [], s = starter(), w = windowIn({ home, pid: process.pid, goOn: (m, ids) => handOver(m, ids, m.reach(), { self: app, env: {}, start: s.start, item: (o) => got.push(o) }) });
  w.m.add(rules({ name: 'Tests', every: '10m', never: false }));
  w.to(1000);
  expect(got).toEqual([{ cmd: app }]);
  expect(ensureLoopsItem({ cmd: app, home, ...on })).toBe(true);
  const file = join(agents, `${LOOPS_LABEL}.plist`), text = readFileSync(file, 'utf8');
  expect(text).toContain('<key>Label</key><string>com.hearth-code.loops</string>');
  expect(text).toContain('<array><string>/Users/x/.hearth-code/app/hearth-code</string><string>loops-keep</string><string>--ensure</string></array>');
  expect(text).toContain('<key>RunAtLoad</key><true/>');
  expect(text).toContain('<key>StartInterval</key><integer>300</integer>');
  expect(text).toContain(`<key>HEARTH_CODE_HOME</key><string>${home}</string>`);
  expect(calls).toEqual([['bootstrap', `gui/${process.getuid()}`, file]]);
  expect(ensureLoopsItem({ cmd: app, home, ...on })).toBe(false); // there already: nothing again
  expect(calls.length).toBe(1);
  // never in the tests, off a Mac, or with the loops' process turned off
  for (const more of [{ env: { HEARTH_CODE_LOOPS_ITEM: 'off' } }, { platform: 'linux' }, { env: { HEARTH_CODE_LOOPS_KEEP: 'off' } }]) expect(ensureLoopsItem({ cmd: app, home, ...on, agents: join(root, 'agents-off'), ...more })).toBe(false);
  expect(existsSync(join(root, 'agents-off'))).toBe(false);
  // the installed app when there is one, not a copy run with bun (its cli.jsx may be gone by the next login), as the door's item
  expect(ensureLoopsItem({ cmd: ['/x/bun', '/Users/x/worktrees/w/terminal/src/cli.jsx'], home, ...on, app: '/Users/x/.hearth-code/app/hearth-code', agents: join(root, 'agents-app') })).toBe(true);
  expect(readFileSync(join(root, 'agents-app', `${LOOPS_LABEL}.plist`), 'utf8')).toContain('<array><string>/Users/x/.hearth-code/app/hearth-code</string><string>loops-keep</string><string>--ensure</string></array>');
  calls.length = 1;
  expect(ensureLoopsItem({ cmd: app, home })).toBe(false); // the tests' own preload (HEARTH_CODE_LOOPS_ITEM=off): the real LaunchAgents are never touched
  // a loop in the post (handed over, not yet taken): its look keeps the item
  expect(ensureLook(app, { home, ...on, now: w.clock.t, open: () => {} })).not.toBe('dropped');
  expect(existsSync(file)).toBe(true);
  // nothing open anywhere, nothing waits: the item goes
  const empty = join(root, 'item-empty');
  expect(ensureLook(app, { home: empty, ...on, now: w.clock.t, open: () => { throw new Error('nothing waits'); } })).toBe('dropped');
  expect(existsSync(file)).toBe(false);
  expect(calls.at(-1)).toEqual(['bootout', `gui/${process.getuid()}/com.hearth-code.loops`]);
});

test('the door’s login item: loops whose process went open Terminal on a file that brings them back, once in 15 minutes', () => {
  const home = join(root, 'door'), w = windowIn({ home, pid: process.pid });
  w.m.background = true; w.m.add(rules()); w.m.add(rules({ name: 'Tests', every: '10m', never: false })); w.m.save();
  renameSync(L.dirOf(home, process.pid), L.dirOf(home, DEAD));
  const opened = [], t = w.clock.t, wake = (now, env = { HEARTH_CODE_HOME: home }) => wakeLoops(['/Users/x/.hearth-code/app/hearth-code'], { home, env, now, open: (f) => opened.push(f) });
  expect(loopsWaiting(home)).toBe(2); // the one every 10 minutes too, inside its 24 hours (27 Dec 2026; before, it was over with its process)
  expect(wake(t)).toBe(2);
  expect(opened).toEqual([LOOPS_START(home)]);
  const text = readFileSync(LOOPS_START(home), 'utf8');
  expect(text).toStartWith('#!/bin/sh\n');
  expect(text).toContain(`export HEARTH_CODE_HOME='${home}'\n'/Users/x/.hearth-code/app/hearth-code' loops-keep --back\nexit\n`);
  expect([wake(t + 5 * MIN), wake(t + 10 * MIN)]).toEqual([0, 0]); // the next looks: not again so soon
  expect(wake(t + 16 * MIN)).toBe(2);
  expect(opened.length).toBe(2);
  expect(wake(t + 40 * MIN, { HEARTH_CODE_LOOPS_KEEP: 'off' })).toBe(0);
  // brought back: nothing waits, and nothing opens
  bringBack({ home, self: ['hearth'], env: {}, start: starter().start });
  expect(L.readState(home, DEAD)).toBe(null); // both went on: nothing is left over to read
  expect(loopsWaiting(home)).toBe(2); // in the post, nobody has taken them yet
  expect(wakeLoops(['h'], { home: join(root, 'nothing-here'), env: {}, now: t, open: (f) => opened.push(f) })).toBe(0);
  expect(opened.length).toBe(2);
});

// The process for real: a bun of its own with the real engine and pretend runs, killed with no warning in the middle of a run.
const KEEPER = (home) => `
const { runKeeper } = await import(${JSON.stringify(join(import.meta.dir, '../src/app/loops-keeper.mjs'))});
const start = (spec) => { process.stdout.write(JSON.stringify({ prompt: spec.prompt }) + '\\n'); const fns = []; setTimeout(() => fns.forEach((f) => f({ t: 'tool', label: 'Read', arg: 'menu.jsx' })), 50); return { on: (f) => fns.push(f), send() {}, kill() {} }; };
process.exit(await runKeeper(process.argv[2] ?? '', { home: ${JSON.stringify(home)}, every: 20, start, awake: null }));
`;
async function keeper(home, arg = '') {
  const script = join(home, `keeper-${++seq}.mjs`);
  writeFileSync(script, KEEPER(home));
  const child = Bun.spawn([process.execPath, script, arg], { env: { ...process.env, HEARTH_CODE_HOME: home }, stdout: 'pipe', stderr: 'ignore' });
  const reader = child.stdout.getReader(), prompts = [];
  let text = '';
  const next = async () => { for (;;) { const i = text.indexOf('\n'); if (i >= 0) { const line = text.slice(0, i); text = text.slice(i + 1); return JSON.parse(line).prompt; } const { value, done } = await reader.read(); if (done) return null; text += new TextDecoder().decode(value); } };
  return { child, next, prompts };
}

test('for real: the process is killed (kill -9) in the middle of a run, and another brings the loop back where it was', async () => {
  const home = join(root, 'real'), s = starter(), kids = [], w = windowIn({ home, t0: Date.now(), goOn: (m, ids) => handOver(m, ids, m.reach(), { self: ['hearth'], env: {}, start: s.start }) });
  try {
  w.m.add(rules());
  w.to(1000);
  expect(s.got.length).toBe(1);
  const k1 = await keeper(home);
  kids.push(k1.child);
  expect(await Promise.race([k1.next(), Bun.sleep(8000).then(() => 'nothing in 8 s')])).toStartWith('make it better');
  // its first step is written down, then it is killed: no clean-up, no last state
  expect(await until(() => (L.readState(home, k1.child.pid)?.loops?.[0]?.current?.step ?? '').startsWith('Read'), 5000)).toBe(true);
  k1.child.kill(9);
  await k1.child.exited;
  expect(loopsWaiting(home)).toBe(1);
  const s2 = starter();
  expect(bringBack({ home, self: ['hearth'], env: {}, start: s2.start })).toBe(1);
  const k2 = await keeper(home, s2.got[0].args[1]);
  kids.push(k2.child);
  const p = await Promise.race([k2.next(), Bun.sleep(8000).then(() => 'nothing in 8 s')]);
  expect(p).toContain('Run 1 was cut off before it finished: its process had ended');
  expect(p).toContain('- Read menu.jsx');
  expect(await until(() => L.readState(home, k2.child.pid)?.loops?.[0]?.current?.n === 1, 5000)).toBe(true);
  k2.child.kill('SIGTERM');
  expect(await k2.child.exited).toBe(0);
  expect(loopsWaiting(home)).toBe(1); // still open, its process gone: the next look brings it back again
  } finally { for (const c of kids) c.kill(9); }
}, 30_000);

