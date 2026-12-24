// A loop on set days (21 Dec 2026, the owner: "schdule loops and all"): it waits for its first time, runs at each one, once for
// the times that passed while the Mac slept, and goes on past the 24 hours other loops end after; its pace changed and said back;
// and it is there again after its window closed, after the process that ran it went with the Mac, and after an update.
// What the words mean is loop-when.test.mjs; every other rule of a loop is loops.test.mjs.
import { test, expect } from 'bun:test';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'hearth-code-sched-'));
process.env.HEARTH_CODE_HOME = join(root, 'home');
process.env.HEARTH_CODE_LOOP_MIN_SECS = '60';
const L = await import('../src/app/loops.mjs');
const W = await import('../src/app/loops-words.mjs');
const { handOffLoops, runKeeper, bringBack } = await import('../src/app/loops-keeper.mjs');
const { parseLoopFile, loopFileText } = await import('../src/app/loop-files.mjs');
const { endsWords } = await import('../src/app/loop-door.mjs');

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const at = (s) => new Date(s).getTime(); // this Mac's own time
const REACH = { name: 'M', where: 'its service', limit: 3, mode: 'ask' };
let seq = 0;
// A window's loops with pretend runs and a clock the test moves. Monday 21 Dec 2026, 8 in the morning.
function windowIn({ home = join(root, `w${++seq}`), start = '2026-12-21T08:00:00', status = {}, reach = null, pid = process.pid } = {}) {
  const clock = { t: at(start) }, runs = [];
  const m = new L.Loops({ home, pid, folder: root, name: 'demo', now: () => clock.t, reach: () => reach, status: () => ({ on: true, name: 'M', where: 'its service', limit: 3, mode: 'ask', ...status }),
    start: (spec) => { const fns = []; const r = { spec, sent: [], emit: (ev) => fns.forEach((f) => f(ev)) }; runs.push(r); return { on: (f) => fns.push(f), send: (x) => r.sent.push(x), kill() {} }; } });
  const w = { m, runs, clock, home, to(s) { clock.t = typeof s === 'number' ? clock.t + s : at(s); m.tick(); }, end(more = {}) { runs.at(-1).emit({ t: 'end', reason: 'done', final: 'All pass.', secs: 1, steps: 1, ...more }); } };
  return w;
}
// (read on the tests' own Monday, as every clock here is: a last day of 23 Dec 2026 "had passed" from the 24th on, by the real clock)
const rules = (every, more = {}) => { const r = W.rulesOf({ message: 'run the tests and say what fails', every, ...more }, { now: at('2026-12-21T08:00:00') }); if (r.error) throw new Error(r.error); return r.rules; };

test('it waits for its first time, runs at each one, and the 24 hours of other loops are not for it', () => {
  const w = windowIn();
  const l = w.m.add(rules('weekdays at 9:00'));
  expect(l).toMatchObject({ every: null, until: false, sched: { days: [0, 1, 2, 3, 4], time: '09:00' }, nextAt: at('2026-12-21T09:00:00'), endsAt: null });
  w.to('2026-12-21T08:59:59'); expect(w.runs.length).toBe(0);
  w.to('2026-12-21T09:00:00'); expect(w.runs.length).toBe(1);
  expect(w.runs[0].spec.prompt).toContain('Run 1 of a loop that runs weekdays at 09:00');
  expect(w.runs[0].spec.prompt).not.toContain('NEXT RUN IN'); // its times are yours, not the run's
  w.to(4 * MIN); w.end({ final: 'All pass.\nNEXT RUN IN 5 MIN' });
  expect(l.nextAt).toBe(at('2026-12-22T09:00:00'));
  w.to('2026-12-25T09:00:00'); w.end(); // Friday
  expect(l.nextAt).toBe(at('2026-12-28T09:00:00'));
  // a loop every 10 minutes beside it still ends after its 24 hours
  const other = w.m.add(rules('10m'));
  w.to('2026-12-27T09:00:00');
  expect([other.state, l.state]).toEqual(['done', 'waiting']);
  w.to('2027-02-01T09:00:01'); w.end();
  expect([l.state, l.runs.length]).toEqual(['waiting', 3]);
});

test('times that passed while the Mac slept, or while a run was busy, are run once', () => {
  const w = windowIn();
  const l = w.m.add(rules('every day at 9:00'));
  // asleep from Monday morning to Thursday afternoon: four times passed, one run
  w.to('2026-12-24T15:20:00');
  expect(w.runs.length).toBe(1);
  w.to(MIN); w.end();
  expect([w.runs.length, l.nextAt]).toEqual([1, at('2026-12-25T09:00:00')]);
  w.to(1000); expect(w.runs.length).toBe(1);
  // a run that waits for your answer over the next time: that one is run when it is over, once
  w.to('2026-12-25T09:00:00');
  w.runs[1].emit({ t: 'ask', id: 1, kind: 'permission', name: 'Bash', text: 'May it run: x', options: [] });
  w.to('2026-12-28T12:00:00'); expect(w.runs.length).toBe(2);
  w.m.answer(l.id, 'yes'); w.end(); w.m.tick();
  expect(w.runs.length).toBe(3);
  w.to(MIN); w.end();
  expect(l.nextAt).toBe(at('2026-12-29T09:00:00'));
});

test('paused, left out, run now and started again: each goes on at the next set time', () => {
  const w = windowIn();
  const l = w.m.add(rules('weekdays at 9:00', { askFirst: true }));
  w.to('2026-12-21T09:00:00');
  expect(w.m.ready).toEqual([l]);
  w.m.notNow(l.id);
  expect([l.state, l.ready, l.nextAt]).toEqual(['waiting', null, at('2026-12-22T09:00:00')]);
  expect(w.m.log.at(-1).text).toBe('run 1 left out: the next one Tue 09:00');
  w.m.edit(l.id, { askFirst: false });
  // paused over two of its times: no run the moment it goes on
  w.m.pause(l.id); w.to('2026-12-23T12:00:00'); w.m.pause(l.id); w.m.tick();
  expect([w.runs.length, l.nextAt]).toEqual([0, at('2026-12-24T09:00:00')]);
  // run now: today's own time still comes
  w.to('2026-12-24T08:00:00'); w.m.runNow(l.id); expect(w.runs.length).toBe(1);
  w.to(5 * MIN); w.end();
  expect(l.nextAt).toBe(at('2026-12-24T09:00:00'));
  w.m.stop(l.id); expect(w.m.edit(l.id, {}, { again: true }).text).toMatch(/starts again/);
  expect([l.state, l.nextAt, l.endsAt]).toEqual(['waiting', at('2026-12-24T09:00:00'), null]);
});

test('its pace changes both ways, by /loop <n>, by the form and by the keys, and is said back in words the form reads', () => {
  const w = windowIn();
  const l = w.m.add(rules('10m'));
  expect(l.endsAt).toBe(at('2026-12-22T08:00:00'));
  expect(w.m.command('1 every weekday at 5pm').text).toMatch(/saved · test · weekdays at 17:00 · next run Mon 17:00|weekdays at 17:00 · next run 17:00/);
  expect(l).toMatchObject({ every: null, sched: { days: [0, 1, 2, 3, 4], time: '17:00' }, nextAt: at('2026-12-21T17:00:00'), endsAt: null });
  expect(W.fieldsOf(l).every).toBe('weekdays at 17:00');
  expect(W.rulesOf(W.fieldsOf(l)).rules.sched).toEqual(l.sched);
  expect(w.m.command('1 every Mon and Thu at 14:00').text).toContain('Mon, Thu at 14:00');
  expect(w.m.command('1 every someday').error).toMatch(/How often/);
  expect(w.m.command('1 every weekday at 25:00').error).toMatch(/Which days/);
  expect(l.sched).toEqual({ days: [0, 3], time: '14:00' }); // a pace it could not read changed nothing
  w.m.command('1 every 30m');
  expect(l).toMatchObject({ every: 1800, sched: null });
  expect(l.endsAt).toBe(at('2026-12-22T08:00:00'));
  w.m.apply({ op: 'edit', id: 1, fields: { ...W.fieldsOf(l), every: 'weekends at 10:00' } });
  expect(l.sched).toEqual({ days: [5, 6], time: '10:00' });
  w.m.setEvery(l.id, 600);
  expect(l).toMatchObject({ every: 600, sched: null });
  expect(l.endsAt).not.toBeNull();
});

test('a last day, and once a day or slower: both go on past 24 hours, and end when they should', () => {
  const w = windowIn();
  const l = w.m.add(rules('every day at 9:00', { stopAt: '2026-12-23' }));
  expect(l.stopAt).toBe(at('2026-12-23T23:59:59'));
  // (its field as read on that Monday: a stop within a day, or behind us, is written by its hour, so by the real clock this was
  // "23:59" from 23 Dec 2026 on)
  expect([W.limitWords(l), W.fieldsOf(l, at('2026-12-21T08:00:00')).stopAt]).toEqual([[`ends ${W.stopWords(l.stopAt)}`], '2026-12-23']);
  for (const d of ['21', '22', '23']) { w.to(`2026-12-${d}T09:00:00`); w.end(); }
  w.to('2026-12-24T00:00:00');
  expect([l.state, l.doneWhy, w.runs.length]).toEqual(['done', 'its last day is over', 3]);
  expect(W.readStopAt('2026-12-20', at('2026-12-21T08:00:00')).error).toMatch(/has passed/);
  expect(W.readStopAt('2026-02-30', at('2026-01-21T08:00:00')).error).toMatch(/a day like/);
  const slow = windowIn();
  const s = slow.m.add(rules('1d'));
  slow.to(1000); slow.end();
  slow.to(DAY + 1000); expect(slow.runs.length).toBe(2); // before: it had ended after its first run
  expect(s.endsAt).toBeNull();
  expect(endsWords(rules('10m'))).toBe('until you stop it, 24 hours at most');
  expect(endsWords(rules('weekdays at 9:00'))).toBe('until you stop it');
  expect(endsWords(rules('weekdays at 9:00', { stopAt: '2030-01-05' }))).toBe('until 5 Jan');
});

test('until it is done, with no tests that can say so: 20 runs at most, and a run of its tests does not end it', () => {
  expect(W.rulesOf({ message: 'translate the next chapter of the guide', every: 'until done' }).rules).toMatchObject({ kind: 'task', until: true, maxRuns: 20 });
  expect(W.rulesOf({ message: 'translate the next chapter', every: 'until done', runs: '4' }).rules.maxRuns).toBe(4);
  expect(W.rulesOf({ message: 'fix the failing tests', every: 'until done' }).rules).toMatchObject({ kind: 'debug', maxRuns: null });
  const w = windowIn();
  const l = w.m.add(W.rulesOf({ message: 'translate the next chapter of the guide', every: 'until done' }).rules);
  w.to(1000); w.end({ tests: { ok: true } });
  expect(l.state).toBe('waiting');
  w.to(16_000); w.end({ final: 'That was the last page.\nLOOP DONE' });
  expect([l.state, l.doneWhy]).toEqual(['done', 'the run said its job is done']);
});

test('the $5 of a window is for 24 hours: a loop that goes on for weeks is held by what it spent today', () => {
  const w = windowIn({ status: {} });
  const l = w.m.add(rules('every day at 9:00'));
  for (const d of ['21', '22', '23', '24']) { w.to(`2026-12-${d}T09:00:00`); w.end({ usd: 2 }); }
  expect([l.state, l.spent]).toEqual(['waiting', 8]); // 8 dollars in four days, 2 of them today
  w.to('2026-12-24T09:30:00'); w.m.runNow(l.id); w.end({ usd: 4 }); w.m.tick();
  expect([l.state, l.offWhy]).toEqual(['off', expect.stringContaining('has spent $6.00')]);
  w.to('2026-12-25T10:00:00'); // what it spent yesterday morning is over a day old
  expect(w.runs.length).toBe(6);
});

test('its words in a sentence, and in a file, kept and read again', () => {
  const read = (t) => { const r = W.readSentence(t); return [r.fields.every, r.fields.message, r.found]; };
  expect(read('run the tests every weekday at 9 and tell me what broke')).toEqual(['weekdays at 09:00', 'run the tests and tell me what broke', ['every weekday at 9']]);
  expect(read('/loop every Monday morning summarise last week')).toEqual(['Mondays at 09:00', 'summarise last week', ['every Monday morning']]);
  expect(read('fix the failing tests every night at 11pm')).toEqual(['every day at 23:00', 'fix the failing tests', ['every night at 11pm']]);
  expect(read('read the news daily')[0]).toBe('every day at 09:00');
  // a gap in it is the gap, and when it stops is not when it runs
  expect(read('check the site every 10 min until 6pm').slice(0, 2)).toEqual(['10m', 'check the site']);
  expect(read('check the site every 2 days')[0]).toBe('2d');
  const file = parseLoopFile('# Morning tests\nRuns the tests each weekday.\n\n- Kind: test\n- Every: weekdays at 9:00\n- Until: no limit\n- Mode: plan\n\n## Each run\nRun the tests.');
  expect(W.rulesOf({ ...file.fields, message: file.message }).rules).toMatchObject({ sched: { days: [0, 1, 2, 3, 4], time: '09:00' }, mode: 'plan' });
  expect(parseLoopFile(loopFileText(file))).toEqual(file);
});

test('only the last 60 runs keep their steps, so it does not fill the disk', () => {
  const w = windowIn();
  const l = w.m.add(rules('every day at 9:00'));
  for (let i = 0; i < 64; i++) { w.to(l.nextAt); w.runs.at(-1).emit({ t: 'text', text: `run ${i + 1}` }); w.end(); }
  const kept = readdirSync(L.dirOf(w.home, process.pid)).filter((f) => f.startsWith('run-')).length;
  expect([l.runs.length, l.runs[0].n, kept]).toEqual([60, 5, 60]);
  expect(readFileSync(L.runFile(w.home, process.pid, l.id, 64), 'utf8')).toContain('run 64');
});

// ---- when no window is open -----------------------------------------------------------------------------------------
const starter = () => { const got = []; return { got, start: (cmd, args, o) => { got.push({ cmd, args, o }); return { on() {}, unref() {} }; } }; };
const fake = (runs) => (spec) => { const fns = []; runs.push({ spec, emit: (ev) => fns.forEach((f) => f(ev)) }); return { on: (f) => fns.push(f), send() {}, kill() {} }; };
const until = async (fn, ms = 2000) => { for (let i = 0; i < ms / 5; i++) { if (fn()) return true; await Bun.sleep(5); } return false; };
const DEAD = 99_999_999; // no such process

test('windows that close one after the other leave their loops to one process, each with a number of its own', async () => {
  const home = join(root, 'one'), first = windowIn({ home, reach: REACH }), s = starter();
  first.m.add(rules('weekdays at 9:00'));
  first.to('2026-12-21T09:00:00'); first.end(); // a run of its own, whose steps go along
  expect(handOffLoops(first.m, REACH, { self: ['hearth'], env: {}, start: s.start })).toBe(1);
  expect(s.got[0].args[0]).toBe('loops-keep');
  const runs = [], clock = { t: first.clock.t };
  // the window's folder has gone to the post, so this process (its pid is the same here) starts with none
  const over = runKeeper(s.got[0].args[1], { home, pid: process.pid, every: 5, now: () => clock.t, signals: false, start: fake(runs) });
  expect(await until(() => L.readState(home, process.pid)?.loops?.length === 1)).toBe(true);
  expect(L.readState(home, process.pid)).toMatchObject({ background: true, reach: REACH, loops: [{ id: 1, runs: [{ n: 1 }] }] });
  // a second window: the process is there, so none is started
  const second = windowIn({ home, reach: REACH, pid: process.ppid }), s2 = starter();
  second.m.add(rules('Thu at 10:00')); second.m.add(rules('Fri at 10:00'));
  expect(handOffLoops(second.m, REACH, { self: ['hearth'], env: {}, start: s2.start })).toBe(2);
  expect(s2.got).toEqual([]);
  expect(await until(() => L.readState(home, process.pid)?.loops?.length === 3)).toBe(true);
  expect(L.readState(home, process.pid).loops.map((l) => [l.id, l.sched.time])).toEqual([[1, '09:00'], [2, '10:00'], [3, '10:00']]);
  expect(readFileSync(L.runFile(home, process.pid, 1, 1), 'utf8')).toContain('"kind":"user"');
  expect(readdirSync(L.loopsDir(home)).filter((f) => f.startsWith('keep-'))).toEqual([]);
  // one to a different server is not for this process: a process of its own
  const third = windowIn({ home, reach: { ...REACH, url: 'http://127.0.0.1:9', where: 'its server' }, pid: 1 }), s3 = starter();
  third.m.add(rules('Wed at 10:00'));
  expect(handOffLoops(third.m, third.m.reach(), { self: ['hearth'], env: {}, start: s3.start })).toBe(1);
  expect(s3.got.length).toBe(1);
  // its time comes with no window open
  clock.t = at('2026-12-22T09:00:00');
  expect(await until(() => runs.length === 1)).toBe(true);
  runs[0].emit({ t: 'end', reason: 'done', final: 'All pass.', secs: 1, steps: 1 });
  for (const id of [1, 2, 3]) L.sendCommand(home, process.pid, { op: 'stop', id });
  expect(await over).toBe(0);
});

test('the Mac restarted: a loop on set days is brought back with its runs, one every few minutes stays to read', async () => {
  const home = join(root, 'back'), w = windowIn({ home, reach: REACH });
  const day = w.m.add(rules('weekdays at 9:00')), often = w.m.add(rules('10m'));
  w.to('2026-12-21T09:00:00'); w.runs[1].emit({ t: 'end', reason: 'done', final: 'All pass.', secs: 1, steps: 1 });
  w.m.background = true; w.m.save();
  // its process has gone: the same state, under a number nothing has
  renameSync(L.dirOf(home, process.pid), L.dirOf(home, DEAD));
  expect(L.listBoards(home)).toEqual([]);
  expect(existsSync(L.dirOf(home, DEAD))).toBe(true);
  const s = starter();
  expect(bringBack({ home, self: ['hearth'], env: {}, start: s.start, now: at('2026-12-23T12:00:00') })).toBe(1);
  expect(s.got.map((g) => g.args[0])).toEqual(['loops-keep']);
  // (kept by the clock bringBack was given: by the real one its 3 days to read were over from 24 Dec 2026, and the folder went)
  expect(L.readState(home, DEAD).loops.map((l) => l.id)).toEqual([often.id]);
  expect(L.listBoards(home, { now: at('2026-12-23T12:00:00') })).toEqual([]); expect(existsSync(L.dirOf(home, DEAD))).toBe(true); // still there to read
  expect(L.listBoards(home, { now: at('2026-12-24T09:00:01') })).toEqual([]); expect(existsSync(L.dirOf(home, DEAD))).toBe(false); // 3 days on, it goes
  expect(bringBack({ home, self: ['hearth'], env: {}, start: s.start })).toBe(0); // looked at again: nothing more to bring back
  const runs = [], clock = { t: at('2026-12-23T12:00:00') };
  const over = runKeeper(s.got[0].args[1], { home, pid: process.pid, every: 5, now: () => clock.t, signals: false, start: fake(runs) });
  expect(await until(() => runs.length === 1)).toBe(true); // two of its times passed: once
  expect(runs[0].spec.prompt).toMatch(/Run \d of a loop that runs weekdays at 09:00/);
  runs[0].emit({ t: 'end', reason: 'done', final: 'All pass.', secs: 1, steps: 1 });
  expect(await until(() => L.readState(home, process.pid).loops[0].nextAt === at('2026-12-24T09:00:00'))).toBe(true);
  expect(L.readState(home, process.pid).loops[0]).toMatchObject({ name: day.name, state: 'waiting' });
  L.sendCommand(home, process.pid, { op: 'stop', id: 1 });
  expect(await over).toBe(0);
});

test('a window that was killed: its loops on set days are brought back too, where the model does not go with it', () => {
  for (const [reach, back] of [[REACH, 1], [null, 0]]) {
    const home = join(root, `killed${back}`), w = windowIn({ home, reach });
    w.m.add(rules('weekdays at 9:00')); w.m.add(rules('10m')); w.m.save();
    renameSync(L.dirOf(home, process.pid), L.dirOf(home, DEAD));
    expect(L.listBoards(home)).toEqual([]);
    expect(existsSync(L.dirOf(home, DEAD))).toBe(Boolean(back));
    const s = starter();
    expect(bringBack({ home, self: ['hearth'], env: {}, start: s.start })).toBe(back);
    expect(s.got.length).toBe(back);
    expect(existsSync(L.dirOf(home, DEAD))).toBe(false);
  }
  // turned off: nothing is started
  expect(bringBack({ home: join(root, 'killed1'), env: { HEARTH_CODE_LOOPS_KEEP: 'off' }, start: () => { throw new Error('nothing starts'); } })).toBe(0);
});

test('a number another process has now, after a restart, is not taken for the one that wrote the file', () => {
  const home = join(root, 'reused'), w = windowIn({ home, reach: REACH });
  w.m.add(rules('weekdays at 9:00')); w.m.save();
  expect(L.listBoards(home).length).toBe(1);
  const f = join(L.dirOf(home, process.pid), 'state.json');
  writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), beat: 1000 })); // written long before this Mac started
  expect(L.listBoards(home)).toEqual([]);
  expect(L.alive(process.pid)).toBe(true);
});

test('what was left half done is taken by the next one, and a hand-over nobody took is started for', () => {
  const home = join(root, 'half'), dir = join(L.loopsDir(home), `keep-5-1.taken-${DEAD}`);
  mkdirSync(dir, { recursive: true });
  const w = windowIn({ home: join(root, 'half2') });
  writeFileSync(join(dir, 'handed.json'), JSON.stringify({ v: 1, from: 'demo', folder: root, reach: REACH, back: true, loops: [w.m.add(rules('weekdays at 9:00'))] }));
  const s = starter();
  bringBack({ home, self: ['hearth'], env: {}, start: s.start });
  expect(s.got.map((g) => g.args)).toEqual([['loops-keep', dir]]);
});

test('an update: the process starts the new app in its place once nothing runs, and its loops go along', async () => {
  const home = join(root, 'update'), w = windowIn({ home, reach: REACH }), s = starter();
  w.m.add(rules('weekdays at 9:00'));
  handOffLoops(w.m, REACH, { self: ['hearth'], env: {}, start: s.start });
  let built = 1;
  const runs = [], clock = { t: at('2026-12-21T09:00:00') };
  const over = runKeeper(s.got[0].args[1], { home, pid: process.pid, every: 5, now: () => clock.t, signals: false, start: fake(runs), built: () => built, again: (m, r) => handOffLoops(m, r, { self: ['hearth'], env: {}, start: s.start }) });
  expect(await until(() => runs.length === 1)).toBe(true);
  built = 2;
  await Bun.sleep(700);
  expect(s.got.length).toBe(1); // a run is going: not yet
  runs[0].emit({ t: 'end', reason: 'done', final: 'All pass.', secs: 1, steps: 1 });
  expect(await over).toBe(0);
  expect(s.got.length).toBe(2);
  expect(JSON.parse(readFileSync(join(s.got[1].args[1], 'handed.json'), 'utf8')).loops).toMatchObject([{ id: 1, runs: [{ n: 1 }], nextAt: at('2026-12-22T09:00:00') }]);
});

// The night of 24 Dec 2026: the fix that would have let the step run was installed at 4:40 AM, and the loop's run had been waiting on
// its question since 3:50 AM, so the process never had a moment with nothing running. With the two minutes it has.
test('an update while a run waits on a question nobody answers: skipped after two minutes, the run ends, and the new app goes on with the loop', async () => {
  const home = join(root, 'update-ask'), w = windowIn({ home, reach: REACH, start: '2026-12-24T02:58:00' }), s = starter();
  w.m.add(W.rulesOf({ message: 'watch the network', every: 'Thu, Fri at 03:00', mode: 'auto' }, { now: at('2026-12-24T02:58:00') }).rules);
  handOffLoops(w.m, REACH, { self: ['hearth'], env: {}, start: s.start });
  let built = 1;
  const runs = [], clock = { t: at('2026-12-24T03:00:00') }, sent = [];
  const start = (spec) => { const h = fake(runs)(spec), r = runs.at(-1); return { ...h, send: (x) => { sent.push(x); if (x.t === 'answer') setTimeout(() => r.emit({ t: 'end', reason: 'done', final: 'Baseline saved.', secs: 1, steps: 3 }), 20); } }; };
  const over = runKeeper(s.got[0].args[1], { home, pid: process.pid, every: 5, now: () => clock.t, signals: false, start, built: () => built, again: (m, r) => handOffLoops(m, r, { self: ['hearth'], env: {}, start: s.start }) });
  expect(await until(() => runs.length === 1)).toBe(true);
  runs[0].emit({ t: 'ask', id: 1, kind: 'permission', name: 'Bash', text: 'May it run: ps -o pid=,args= -p 24308', sig: 'Bash:ps -o pid=,args= -p 24308', always: 'this command', options: [] });
  built = 2;
  await Bun.sleep(700);
  expect([s.got.length, sent.length]).toEqual([1, 0]); // the run waits for its answer: nothing yet
  clock.t += 2 * MIN + 1000;
  expect(await over).toBe(0);
  expect(sent).toMatchObject([{ t: 'answer', id: 1, choice: 'no' }]);
  expect(s.got.length).toBe(2);
  expect(JSON.parse(readFileSync(join(s.got[1].args[1], 'handed.json'), 'utf8')).loops).toMatchObject([{ id: 1, runs: [{ n: 1, ok: true, summary: 'Baseline saved.' }], skips: [{ text: 'May it run: ps -o pid=,args= -p 24308', times: 1 }], nextAt: at('2026-12-25T03:00:00') }]);
});

// Since 24 Dec 2026 a question waits two minutes on every loop (loops-run-alone.test.mjs); a day is only reached by one set to
// "Waits for me" by hand.
test('nobody answered for a day, on loops that wait for you: the run gets a no and the loop goes on; one with no set days stops, as before', async () => {
  const home = join(root, 'asks'), w = windowIn({ home, reach: REACH }), s = starter();
  w.m.add(rules('every day at 9:00', { wait: 'for me' })); w.m.add(rules('10m', { name: 'often', wait: 'for me' }));
  handOffLoops(w.m, REACH, { self: ['hearth'], env: {}, start: s.start });
  const runs = [], clock = { t: at('2026-12-21T09:00:00') }, sent = [];
  const over = runKeeper(s.got[0].args[1], { home, pid: process.pid, every: 5, now: () => clock.t, signals: false, start: (spec) => { const h = fake(runs)(spec); return { ...h, send: (x) => sent.push(x) }; } });
  expect(await until(() => runs.length === 2)).toBe(true);
  for (const r of runs) r.emit({ t: 'ask', id: 1, kind: 'permission', name: 'Bash', text: 'May it run: x', options: [] });
  clock.t += 25 * HOUR;
  expect(await until(() => sent.length >= 1)).toBe(true);
  expect(sent[0]).toMatchObject({ t: 'answer', choice: 'no' });
  const states = () => L.readState(home, process.pid).loops.map((l) => l.state);
  expect(await until(() => states()[1] === 'stopped')).toBe(true);
  expect(states()[0]).toBe('running');
  L.sendCommand(home, process.pid, { op: 'stop', id: 1 });
  expect(await over).toBe(0);
});
