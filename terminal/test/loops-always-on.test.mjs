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
const { handOver, handOffLoops, runKeeper, bringBack, loopsWaiting, wakeLoops, LOOPS_START } = await import('../src/app/loops-keeper.mjs');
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

test('the door’s login item: loops whose process went open Terminal on a file that brings them back, once in 15 minutes', () => {
  const home = join(root, 'door'), w = windowIn({ home, pid: process.pid });
  w.m.background = true; w.m.add(rules()); w.m.add(rules({ name: 'Tests', every: '10m', never: false })); w.m.save();
  renameSync(L.dirOf(home, process.pid), L.dirOf(home, DEAD));
  const opened = [], t = w.clock.t, wake = (now, env = { HEARTH_CODE_HOME: home }) => wakeLoops(['/Users/x/.hearth-code/app/hearth-code'], { home, env, now, open: (f) => opened.push(f) });
  expect(loopsWaiting(home)).toBe(1); // the one every 10 minutes is over with its process, as before
  expect(wake(t)).toBe(1);
  expect(opened).toEqual([LOOPS_START(home)]);
  const text = readFileSync(LOOPS_START(home), 'utf8');
  expect(text).toStartWith('#!/bin/sh\n');
  expect(text).toContain(`export HEARTH_CODE_HOME='${home}'\n'/Users/x/.hearth-code/app/hearth-code' loops-keep --back\nexit\n`);
  expect([wake(t + 5 * MIN), wake(t + 10 * MIN)]).toEqual([0, 0]); // the next looks: not again so soon
  expect(wake(t + 16 * MIN)).toBe(1);
  expect(opened.length).toBe(2);
  expect(wake(t + 40 * MIN, { HEARTH_CODE_LOOPS_KEEP: 'off' })).toBe(0);
  // brought back: nothing waits, and nothing opens
  bringBack({ home, self: ['hearth'], env: {}, start: starter().start });
  expect(L.readState(home, DEAD).loops.map((l) => l.name)).toEqual(['Tests']); // what is over stays to read
  expect(loopsWaiting(home)).toBe(1); // in the post, nobody has taken it yet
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

