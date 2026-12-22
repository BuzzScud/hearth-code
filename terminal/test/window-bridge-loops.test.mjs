// The window's Loops page and the box's new acts (19 Dec 2026, the owner: "make loops show when you click the page
// and redesign it" and "allow me to copy and click in the chat field like claude code"): this window's loops as the
// page's cards read them (bridge-loops.mjs loopsForWindow), the page's buttons and starts done by the loops engine
// as the board's keys do them (loopAct, loopStart), and the state carrying them and the box's count (bridge.mjs).
// The loops engine itself is loops.test.mjs; the page's drawing is window-page.test.mjs; the box's words as act
// 'input' and its Stop are window.test.mjs.
import { test, expect } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';

// A throwaway home before the loops engine is imported (it reads HEARTH_CODE_HOME once, as loops.test.mjs does).
const home = join(mkdtempSync(join(tmpdir(), 'hearth-code-wbl-')), 'home');
process.env.HEARTH_CODE_HOME = home;
process.env.HEARTH_CODE_LOOP_MIN_SECS = '60';
const { makeBridge } = await import('../src/window/bridge.mjs');
const { loopsForWindow, loopAct, loopStart, loopLibrary, everyText, cardsOf } = await import('../src/window/bridge-loops.mjs');
const L = await import('../src/app/loops.mjs');
const { newUi } = await import('../src/app/loops-board.mjs');

// A window's loops with pretend runs and a clock the test moves (loops.test.mjs). A folder of its own per test.
let seq = 0;
function window({ status = {}, spend = 0 } = {}) {
  const clock = { t: 1_800_000_000_000 };
  const runs = [];
  const st = { on: true, name: 'Stand-in', where: 'this Mac', limit: 1, mode: 'ask', ...status };
  const money = { usd: spend };
  const dir = join(home, `w${++seq}`);
  const m = new L.Loops({
    home: dir, pid: process.pid, folder: '/tmp/demo', name: 'demo-1', now: () => clock.t, status: () => st, spend: () => money.usd,
    start: (spec) => { const fns = []; const h = { spec, sent: [], killed: false, on: (f) => fns.push(f), send: (x) => h.sent.push(x), kill: () => { h.killed = true; }, emit: (e) => fns.forEach((f) => f(e)) }; runs.push(h); return h; },
  });
  const pass = (ms) => { clock.t += ms; m.tick(); };
  return { m, runs, st, money, clock, pass, dir };
}
// The page's side: the buttons as the page sends them, and what the page was told.
function page(self, loops) {
  const said = [];
  const say = (text, warn) => said.push([String(text), Boolean(warn)]);
  return { said, act: (op, id) => loopAct({ ...self, loopsRef: { current: loops } }, { op, id }, say), start: (m) => loopStart(self, m, say) };
}

test('how often, from the page\'s seconds, as the form\'s words read it: none is left empty', () => {
  expect(everyText(3600)).toBe('1h');
  expect(everyText(600)).toBe('10m');
  expect(everyText(300)).toBe('5m');
  expect(everyText(90)).toBe('90s');
  expect(everyText(0)).toBe(''); // a loop that fixes tests then runs until done: no time of its own
  expect(everyText(null)).toBe('');
  expect(everyText('')).toBe('');
  expect(everyText('abc')).toBe('');
  expect(everyText(-5)).toBe('');
});

test('this window\'s loops as the page\'s cards read them, with the board\'s buttons for each state', () => {
  const { m, pass } = window();
  expect(loopsForWindow(m)).toEqual([]);
  expect(loopsForWindow(null)).toEqual([]);
  // waiting for its next run: the board's own buttons, open kept for the chat
  const l = m.add(L.parseLoop('5m check the build and say what fails'), { folder: m.folder });
  const card = () => loopsForWindow(m).find((c) => c.id === l.id);
  expect(card()).toMatchObject({ id: l.id, kind: 'test', every: 300, state: 'wait', runs: 0, message: 'check the build and say what fails' });
  expect(card().buttons.map(([id]) => id)).toEqual(['run', 'pause', 'stop', 'undo']);
  // a run under way
  pass(1000);
  expect(m.loop(l.id).current).toMatchObject({ n: 1 });
  expect(card()).toMatchObject({ state: 'work', runs: 1 });
  expect(card().buttons.map(([id]) => id)).toEqual(['pause', 'stop', 'redo']);
  // it asks you something mid-run, and with choices the page picks one
  m.loop(l.id).current.needs = { id: 'q1', text: 'Change 2 files?' };
  expect(card()).toMatchObject({ state: 'needs', question: 'Change 2 files?' });
  expect(card().buttons.map(([id]) => id)).toEqual(['yes', 'no']);
  m.loop(l.id).current.needs = { id: 'q2', kind: 'question', text: 'Which one?', options: ['a', 'b'] };
  expect(card().buttons.map(([id]) => id)).toEqual(['pick1', 'pick2']);
  m.loop(l.id).current.needs = null;
  // done: start again, or undo its last run
  m.loop(l.id).current = null;
  m.loop(l.id).runs.push({ n: 1, startedAt: 1, endedAt: 2, ok: true, summary: 'all pass' });
  m.loop(l.id).state = 'done';
  expect(card()).toMatchObject({ state: 'done', runs: 1, last: 'all pass' });
  expect(card().buttons.map(([id]) => id)).toEqual(['again', 'undo', 'clear']);
  // paused: resume, stop, undo
  const l2 = m.add(L.parseLoop('10m tidy the notes'), { folder: m.folder });
  m.pause(l2.id);
  const pz = loopsForWindow(m).find((c) => c.id === l2.id);
  expect(pz).toMatchObject({ state: 'paused' });
  expect(pz.buttons.map(([id]) => id)).toEqual(['pause', 'stop', 'undo']);
  // ask first: a run waits for your go
  const l3 = m.add({ kind: 'test', name: 'Gated', message: 'run the tests', every: 300, until: false, askFirst: true }, { folder: m.folder });
  pass(1000);
  expect(m.loop(l3.id).ready).toMatchObject({ n: 1 });
  const rd = loopsForWindow(m).find((c) => c.id === l3.id);
  expect(rd).toMatchObject({ state: 'needs', question: 'Run 1 waits for your go' });
  expect(rd.buttons.map(([id]) => id)).toEqual(['go', 'skip', 'rules']);
  // until its job is done: no time of its own
  const l4 = m.add(L.parseLoop('debug'), { folder: m.folder });
  expect(loopsForWindow(m).find((c) => c.id === l4.id).every).toBeNull();
});

test("the Loops page's buttons go to the loops engine as the board's keys do: act 'loop'", () => {
  const { m, runs, st, pass } = window();
  const l = m.add(L.parseLoop('5m run the tests and say what fails'), { folder: m.folder });
  const p = page({ loopsBadgeOf: () => null, setLoopsBadge: () => {}, setLoopsTick: () => {} }, m);
  // a loop that is not there any more, and an op that is not a loop's
  p.act('stop', 999);
  expect(p.said.at(-1)).toEqual(['That loop is not in this window any more', true]);
  p.act('fly', l.id);
  expect(p.said.at(-1)).toEqual(['\u201cfly\u201d is not something a loop does', true]);
  // pause a waiting loop, then let it go again
  p.act('pause', l.id);
  expect(m.loop(l.id).state).toBe('paused');
  expect(p.said.at(-1)[0]).toContain('paused');
  p.act('pause', l.id);
  expect(m.loop(l.id).state).toBe('waiting');
  expect(p.said.at(-1)[0]).toContain('going again');
  // stop it: its runs so far stay; stop again says it has ended
  p.act('stop', l.id);
  expect(m.loop(l.id).state).toBe('stopped');
  expect(p.said.at(-1)[0]).toContain('stopped');
  p.act('stop', l.id);
  expect(p.said.at(-1)).toEqual([`${l.name} has already ended`, false]);
  // start again with its words: it waits for its next run
  p.act('again', l.id);
  expect(m.loop(l.id).state).toBe('waiting');
  expect(p.said.at(-1)[0]).toContain('starts again');
  // run it now: the model is on, the run starts; while it runs, it is already running
  p.act('run', l.id);
  expect(runs).toHaveLength(1);
  expect(m.loop(l.id).state).toBe('running');
  expect(p.said.at(-1)[0]).toContain('running now');
  p.act('run', l.id);
  expect(p.said.at(-1)[0]).toContain('already running');
  // with the model off, the page is told to start it in the chat first
  st.on = false; st.why = 'the model is off';
  const l2 = m.add(L.parseLoop('5m check the build'), { folder: m.folder });
  p.act('run', l2.id);
  expect(p.said.at(-1)).toEqual(['the model is off: /start in the chat first', true]);
  expect(runs).toHaveLength(1); // no run started
});

test("a loop's question mid-run goes to its run as the board's answers do: yes, no, always, a pick", () => {
  const { m, runs, pass } = window();
  const l = m.add(L.parseLoop('5m check the build'), { folder: m.folder });
  const p = page({ loopsBadgeOf: () => null, setLoopsBadge: () => {}, setLoopsTick: () => {} }, m);
  pass(1000); // its run starts, the only one this window allows
  expect(m.loop(l.id).current).toMatchObject({ n: 1 });
  const h = runs.at(-1);
  m.loop(l.id).current.needs = { id: 'q1', text: 'Change 2 files?' };
  p.act('yes', l.id);
  expect(m.loop(l.id).current.needs).toBeNull();
  expect(h.sent.at(-1)).toMatchObject({ t: 'answer', id: 'q1', choice: 'yes' });
  expect(p.said.at(-1)[0]).toContain('yes');
  m.loop(l.id).current.needs = { id: 'q2', text: 'Again?' };
  p.act('no', l.id);
  expect(h.sent.at(-1)).toMatchObject({ t: 'answer', id: 'q2', choice: 'no' });
  expect(p.said.at(-1)[0]).toContain('you said no');
  m.loop(l.id).current.needs = { id: 'q3', text: 'Always?', sig: 'sig-1' };
  p.act('always', l.id);
  expect(m.loop(l.id).allowed).toContain('sig-1');
  expect(p.said.at(-1)[0]).toContain('will not ask this again');
  m.loop(l.id).current.needs = { id: 'q4', kind: 'question', text: 'Which?', options: ['a', 'b'] };
  p.act('pick1', l.id);
  expect(h.sent.at(-1)).toMatchObject({ t: 'answer', id: 'q4', choice: 'yes', text: 'a' });
  expect(p.said.at(-1)[0]).toContain('you picked');
});

test('go and skip on the page answer a run waiting for your go, as y and n on the board do', () => {
  const { m, pass } = window();
  const p = page({ loopsBadgeOf: () => null, setLoopsBadge: () => {}, setLoopsTick: () => {} }, m);
  const gated = () => m.add({ kind: 'test', name: 'Gated', message: 'run the tests', every: 300, until: false, askFirst: true }, { folder: m.folder });
  const l = gated();
  pass(1000); // its run is due and waits for your go
  expect(m.loop(l.id).ready).toMatchObject({ n: 1 });
  p.act('go', l.id);
  expect(m.loop(l.id).ready).toBeNull();
  expect(m.loop(l.id).current).toMatchObject({ n: 1 }); // the run it waited for starts
  expect(p.said.at(-1)[0]).toContain('starts');
  const l2 = gated();
  pass(1000);
  p.act('skip', l2.id);
  expect(m.loop(l2.id).ready).toBeNull();
  expect(m.loop(l2.id).current).toBeNull(); // left out, not run
  expect(p.said.at(-1)[0]).toContain('left out');
});

test("the Loops page's board buttons open the board in the chat at that loop: open, redo, rules", () => {
  const { m } = window();
  const l = m.add(L.parseLoop('5m run the tests and say what fails'), { folder: m.folder });
  const opened = [];
  const ui = newUi();
  const self = { loopsRef: { current: m }, openLoops: () => opened.push('loops'), loopsUi: { current: ui }, loopsBadgeOf: () => null, setLoopsBadge: () => {}, setLoopsTick: () => {} };
  const p = page(self, m);
  p.act('open', l.id);
  expect(opened).toEqual(['loops']); // the board opens in the chat
  expect(ui.view).toBe('watch');
  expect(ui.watch).toMatchObject({ id: l.id, n: null });
  p.act('redo', l.id);
  expect(ui.chat.as).toBe('redo');
  expect(ui.toast?.text).toMatch(/starts over/);
  p.act('rules', l.id);
  expect(ui.view).toBe('setup');
  expect(ui.setup?.id).toBe(l.id);
});

test("a loop started from the page goes as the board's Start does: act 'loop-start'", () => {
  const { m } = window();
  const self = { loopsOf: () => m, loopsBadgeOf: () => null, setLoopsBadge: () => {}, setLoopsTick: () => {} };
  const p = page(self, m);
  // no loops engine in this window
  loopStart({ loopsOf: () => null }, { message: 'x' }, (t, w) => p.said.push([String(t), Boolean(w)]));
  expect(p.said.at(-1)).toEqual(['Loops cannot start in this window', true]);
  // a new one from the form: its words, its name, its pace
  p.start({ name: 'Watch the docs', message: 'check the docs build and say what fails', every: 600, mode: 'ask' });
  expect(m.loops).toHaveLength(1);
  expect(m.loops[0]).toMatchObject({ name: 'Watch the docs', message: 'check the docs build and say what fails', every: 600, mode: 'ask' });
  expect(p.said.at(-1)[0]).toMatch(/^Loop 1 started/);
  // no words: nothing starts
  p.start({ name: 'x', message: '' });
  expect(m.loops).toHaveLength(1);
  expect(p.said.at(-1)).toEqual(['Type what each run should do first', true]);
  // from the Library: a loop whose blanks have ready answers starts as it is
  p.start({ from: 'ready:dev-server-check' });
  expect(m.loops).toHaveLength(2);
  expect(m.loops[1]).toMatchObject({ kind: 'web', every: 300 });
  expect(m.loops[1].message).toContain('http://localhost:5173');
  // from the Library with its blanks answered on the page, and one not there any more
  const applied = [];
  const fake = {
    snapshot: () => ({
      library: [{ id: 'yours:watch-a-page', from: 'yours', name: 'Watch a page', about: '', file: null, trusted: true, picture: null,
        message: 'Open {url} and say what you see.', fields: { kind: 'web', every: '10m', runs: 'no limit', stopAt: 'none', mode: 'ask', cap: 'none', steps: 'as /effort', askFirst: false },
        fills: [{ key: 'url', value: '' }] }],
      model: { on: true }, places: [{ path: '/tmp/demo' }], mode: 'ask',
    }),
    apply: (c) => { applied.push(c); return { made: 9, text: 'Loop 9 started' }; },
  };
  const q = page({ loopsOf: () => fake, loopsBadgeOf: () => null, setLoopsBadge: () => {}, setLoopsTick: () => {} }, m);
  q.start({ from: 'yours:watch-a-page' });
  expect(applied).toEqual([]); // its blank is not answered: nothing starts
  expect(q.said.at(-1)).toEqual(['Type the url this loop asks for first', true]);
  q.start({ from: 'yours:watch-a-page', fills: { url: 'https://example.com' } });
  expect(applied).toHaveLength(1);
  expect(applied[0].op).toBe('add');
  expect(applied[0].fields.message).toContain('https://example.com');
  expect(q.said.at(-1)).toEqual(['Loop 9 started', false]);
  q.start({ from: 'no-such-loop' });
  expect(q.said.at(-1)).toEqual(['That loop is not in the Library any more', true]);
});

test("the state carries this window's loops and the box's count for the Loops page and the chat field", async () => {
  const { m } = window();
  const l = m.add(L.parseLoop('5m run the tests'), { folder: m.folder });
  const dir = mkdtempSync(join(tmpdir(), 'window-loops-state-'));
  const path = join(dir, 'b.sock');
  const lines = [];
  const srv = net.createServer((s) => { let buf = ''; s.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } }); });
  await new Promise((r) => srv.listen(path, r));
  const bridge = makeBridge(path, 'k');
  const app = { items: [], live: { phase: 'idle' }, input: { value: 'hi', cursor: 2, seq: 4 }, mode: 'ask', width: 100, columns: 100, rows: 30, stepsView: { steps: 'grouped', open: new Set() } };
  bridge.publish(app, { loopsRef: { current: m } });
  for (let i = 0; i < 40 && lines.length < 2; i++) await Bun.sleep(25);
  expect(lines[1]).toMatchObject({ t: 'state', inputSeq: 4 });
  expect(lines[1].loops).toHaveLength(1);
  expect(lines[1].loops[0]).toMatchObject({ id: l.id, state: 'wait', every: 300 });
  // no loops engine and no count in the box: an empty list, and the box keeps its own count
  bridge.publish({ ...app, input: { value: 'hi', cursor: 2 } }, {});
  for (let i = 0; i < 40 && lines.length < 3; i++) await Bun.sleep(25);
  expect(lines[2].loops).toEqual([]);
  expect(lines[2].inputSeq).toBe(0);
  bridge.close(); srv.close();
});
// ---- the bento board's page (21 Dec 2026): words, the form, the Library, set days -------------------------------------------
test('a loop from one line of words: its days and time read out of them, a choice of yours over them, the factory\'s own loop', () => {
  const { m } = window();
  const p = page({ loopsOf: () => m, loopsBadgeOf: () => null, setLoopsBadge: () => {}, setLoopsTick: () => {} }, m);
  p.start({ text: 'run the tests every weekday at 9 and tell me what broke' });
  expect(m.loops.at(-1)).toMatchObject({ name: 'Run the tests', message: 'run the tests and tell me what broke', kind: 'test', sched: { days: [0, 1, 2, 3, 4], time: '09:00' }, every: null, mode: 'auto' });
  p.start({ text: 'check the build every 10 minutes', every: '3600s' });
  expect(m.loops.at(-1)).toMatchObject({ name: 'Check the build', every: 3600, sched: null });
  p.start({ text: 'tidy the notes' }); // no time at all: every 10 minutes, as the page's first choice says
  expect(m.loops.at(-1)).toMatchObject({ every: 600 });
  // until it is done, with only tests to run: a task that says when it is done, 20 runs at most
  p.start({ text: 'run the tests until they all pass', every: 'until done' });
  expect(m.loops.at(-1)).toMatchObject({ kind: 'task', until: true, maxRuns: 20 });
  // the factory, asked for in words: the Library's loop, with its look at the factory
  p.start({ text: 'watch the factory until 2562 ships' });
  expect(m.loops.at(-1)).toMatchObject({ name: 'Watch the factory', check: { factory: '2562 · shipped' } });
  expect(p.said.filter(([, warn]) => warn)).toEqual([]);
  p.start({ text: 'web every 10 min' });
  expect(p.said.at(-1)).toEqual([expect.stringMatching(/^Say what to read/), true]);
});

test('the page\'s form: a Library loop changed before it starts, a loop of this window or another changed, and kept or taken out of the Library', () => {
  const { m } = window();
  const self = { loopsOf: () => m, loopsRef: { current: m }, loopsBadgeOf: () => null, setLoopsBadge: () => {}, setLoopsTick: () => {} };
  const p = page(self, m);
  // from the Library: its blanks answered, its message as changed on the form, days instead of its 5 minutes
  p.start({ from: 'ready:dev-server-check', fills: { url: 'http://localhost:4000' }, form: { name: 'My server', message: 'Open {url} and say what broke since the last run', every: 'weekdays at 09:00', mode: 'plan', runs: '3', cap: 'none', stopAt: 'none', askFirst: true } });
  const l = m.loops.at(-1);
  expect(l).toMatchObject({ name: 'My server', message: 'Open http://localhost:4000 and say what broke since the last run', sched: { days: [0, 1, 2, 3, 4], time: '09:00' }, mode: 'plan', maxRuns: 3, askFirst: true, kind: 'web' });
  // changed: only what the form says; what it does not say stays (its check, its card); a time it cannot take says why
  const said = [];
  const act = (fields) => loopAct(self, { op: 'edit', id: l.id, fields }, (t, w) => said.push([t, Boolean(w)]));
  act({ every: 'Mon, Thu at 14:30', name: 'Server, twice a week' });
  expect(l).toMatchObject({ name: 'Server, twice a week', sched: { days: [0, 3], time: '14:30' }, mode: 'plan', maxRuns: 3, message: expect.stringContaining('localhost:4000') });
  act({ every: '10s' });
  expect(l.every).toBe(60);
  act({ every: 'someday' });
  expect(said.at(-1)).toEqual([expect.stringMatching(/^How often/), true]);
  expect(l.every).toBe(60);
  // one that ended starts again with its new rules
  m.stop(l.id); act({ every: '30m' });
  expect(l).toMatchObject({ state: 'waiting', every: 1800, sched: null });
  // kept in your Library, and taken out of it
  loopLibrary(self, { do: 'loop-keep', form: { name: 'Kept one', message: 'say hello', every: 'weekdays at 09:00', mode: 'ask' } }, (t, w) => said.push([t, Boolean(w)]));
  const kept = m.libraryNow().find((e) => e.name === 'Kept one');
  expect(kept).toMatchObject({ from: 'yours', fields: { every: 'weekdays at 09:00' } });
  loopLibrary(self, { do: 'loop-forget', id: 'ready:watch-ci' }, (t, w) => said.push([t, Boolean(w)]));
  expect(said.at(-1)).toEqual(['Only a loop you kept is removed', true]);
  loopLibrary(self, { do: 'loop-forget', id: kept.id }, (t, w) => said.push([t, Boolean(w)]));
  expect(m.libraryNow().some((e) => e.name === 'Kept one')).toBe(false);
});

test('what the page gets of a loop: its days, its steps, what waits for you by kind, and every run with what it said', () => {
  const { m, pass } = window();
  const l = m.add(L.rulesOf({ message: 'run the tests', every: 'weekdays at 9:00' }).rules, { folder: m.folder });
  m.loop(l.id).runs.push({ n: 1, startedAt: 1, endedAt: 5001, ok: false, summary: '2 fail', said: 'Two fail:\n- a\n- b', tested: true, failing: 2, reason: 'done', usd: 0, files: [] });
  const [c] = cardsOf(m.loops, { on: true }, { full: true });
  expect(c).toMatchObject({ sched: { days: [0, 1, 2, 3, 4], time: '09:00' }, every: null, steps: [['RUN', 'the tests'], ['READ', 'what fails'], ['FIND', 'why'], ['TELL', 'you']], asks: null, history: [{ n: 1, ms: 5000, failing: 2, said: 'Two fail:\n- a\n- b', reason: 'done' }] });
  expect(cardsOf(m.loops, { on: true })[0].history[0].said).toBeUndefined(); // the window's state stays light
  const asks = (patch) => { Object.assign(m.loop(l.id), patch); return cardsOf(m.loops, {})[0].asks; };
  expect(asks({ current: { n: 2, startedAt: 1, needs: { kind: 'question', text: 'Which?', options: ['a'] } } })).toEqual({ kind: 'question', always: null });
  expect(asks({ current: { n: 2, startedAt: 1, needs: { kind: 'permission', text: 'May it run: x', always: 'this command' } } })).toEqual({ kind: 'permission', always: 'this command' });
  expect(asks({ current: null, ready: { n: 2 } })).toEqual({ kind: 'ready', always: null });
  expect(asks({ ready: null, stuck: 'not getting closer', state: 'paused' })).toEqual({ kind: 'stuck', always: null });
  expect(asks({ stuck: null, state: 'off', offWhy: 'this window is answering' })).toBeNull();
  expect(cardsOf(m.loops, {})[0].note).toBe('Waits: this window is answering');
  pass(1);
});

test('a goal from the page keeps its steps and priority, and the page ticks them (22 Dec 2026)', () => {
  const { m } = window();
  const self = { loopsOf: () => m, loopsBadgeOf: () => null, setLoopsBadge: () => {}, setLoopsTick: () => {} };
  const p = page(self, m);
  // started with steps and a priority: both land on the loop, and the page's card carries them
  p.start({ message: 'get the report out', every: 3600, name: 'Report', marks: 'draft the report\nreview it\nsend it', priority: 'high' });
  expect(m.loops).toHaveLength(1);
  expect(m.loops[0].marks).toEqual([{ t: 'draft the report', done: false }, { t: 'review it', done: false }, { t: 'send it', done: false }]);
  expect(m.loops[0].priority).toBe('high');
  const card = () => cardsOf(m.loops, { on: true })[0];
  expect(card().marks).toHaveLength(3);
  expect(card().priority).toBe('high');
  // a step ticked: the engine answers how many are left, and the card shows it
  const act = (op, extra) => loopAct({ ...self, loopsRef: { current: m } }, { op, id: m.loops[0].id, ...extra }, (t, w) => p.said.push([String(t), Boolean(w)]));
  act('marks', { marks: m.loops[0].marks.map((x, i) => (i === 0 ? { ...x, done: true } : x)) });
  expect(p.said.at(-1)[0]).toBe('Report: 2 steps left');
  expect(card().marks[0].done).toBe(true);
  // every step done: the answer says so
  act('marks', { marks: m.loops[0].marks.map((x) => ({ ...x, done: true })) });
  expect(p.said.at(-1)[0]).toBe('Report: every step is done');
  // a priority set: the card carries it
  act('priority', { priority: 'low' });
  expect(card().priority).toBe('low');
  expect(p.said.at(-1)[0]).toBe('Report: low priority');
  // an unknown priority: refused, and the loop keeps its own
  act('priority', { priority: 'urgent' });
  expect(p.said.at(-1)).toEqual(['Report: No such priority: low, normal or high', true]);
  expect(card().priority).toBe('low');
  // the typed path carries the tile's own rules too: name, mode, runs, cap
  p.start({ text: 'run the tests every weekday at 9', name: 'Test sweep', mode: 'auto', runs: '5', cap: '$2.00' });
  expect(m.loops.at(-1)).toMatchObject({ name: 'Test sweep', mode: 'auto', maxRuns: 5, usdCap: 2 });
  // and a loop started with no marks has none: the tile shows no steps
  expect(cardsOf(m.loops, { on: true }).at(-1).marks).toBeNull();
});
