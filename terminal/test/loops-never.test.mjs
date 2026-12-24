// A loop that never stops, and how one loop works over the window's own settings (23 Dec 2026, the owner: "i want to make a loop that is
// trully a loop", then "add more settings and live controls … ensure i can see the model and sub agents too"): what ends it and what does
// not, a question nobody answers, a model that cannot be reached, a run that takes too long or finds nothing to do, the live controls, and
// what a run says of its model and its sub agents (loops.mjs, loops-words.mjs, loop-run.mjs). The page is window-loops.test.mjs.
import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

const home = join(mkdtempSync(join(tmpdir(), 'hearth-code-never-')), 'home');
process.env.HEARTH_CODE_HOME = home;
const L = await import('../src/app/loops.mjs');
const { loopIO, levelOf } = await import('../src/app/loop-run.mjs');
const { parseLoopFile, loopFileText } = await import('../src/app/loop-files.mjs');
const { readNever } = await import('../src/app/loop-when.mjs');
const { commandOf, cardsOf } = await import('../src/window/bridge-loops.mjs');

const MIN = 60_000, HOUR = 60 * MIN;
// The engine on a clock of the test's own. play(spec, h): what a run does, h.at(ms, event).
let seq = 0;
function world(play) {
  const w = { t: 1_800_000_000_000, due: [], runs: [], play };
  w.m = new L.Loops({
    home: join(home, `w${++seq}`), pid: 90000 + seq, folder: home, name: 'shop', now: () => w.t, status: () => ({ on: true, name: 'M', limit: 3, mode: 'auto' }),
    start: (spec) => {
      const fns = [], h = { spec, sent: [], killed: false, over: false };
      h.emit = (e) => { if (e.t === 'end') { if (h.over) return; h.over = true; } fns.forEach((f) => f(e)); };
      h.at = (ms, e) => w.due.push([w.t + ms, () => { if (!h.over) h.emit(e); }]);
      w.runs.push(h); w.play(h, w.runs.length);
      return { on: (f) => fns.push(f), send: (x) => { h.sent.push(x); h.heard?.(x); }, kill: () => { h.killed = true; h.over = true; } };
    },
  });
  w.go = (ms, step = 1000) => { for (const end = w.t + ms; w.t < end;) { w.t += step; const now = w.due.filter(([t]) => t <= w.t); w.due = w.due.filter(([t]) => t > w.t); now.forEach(([, f]) => f()); w.m.tick(); } };
  w.add = (f) => { const r = L.rulesOf({ name: 'Better', mode: 'auto', message: 'make it better', every: 'right away', never: true, ...f }); expect(r.error).toBeUndefined(); return w.m.add(r.rules); };
  return w;
}
const step = { t: 'tool', label: 'Edit', arg: 'a.mjs' };
const works = (final = 'ok', ms = 5 * MIN) => (h) => { h.at(1000, step); h.at(ms, { t: 'end', reason: 'done', final }); };
const asks = (sig = 'Bash:bun add x') => (h) => { h.at(1000, step); h.at(2000, { t: 'ask', id: 1, kind: 'permission', name: 'Bash', text: 'May it run: bun add x', sig, always: 'this command' }); h.heard = (x) => { if (x.t === 'answer') h.at(MIN, { t: 'end', reason: 'done', final: 'went on without it' }); }; };

test('two days of runs that each say LOOP DONE do not end it; one that may end does at the first', () => {
  const w = world(works('All done.\nLOOP DONE')), l = w.add();
  w.go(48 * HOUR, 10_000);
  expect([l.state, l.endsAt, l.runs.length, l.counted > 500]).toEqual(['running', null, 60, true]);
  expect(l.saidDone).toBe(l.runs.at(-1).n);
  expect(L.loopNote(l, 2)).toContain('never ends by itself');
  expect(L.loopNote(l, 2)).not.toContain('LOOP DONE');
  const o = world(works('LOOP DONE')), one = o.add({ never: undefined, every: '10m' });
  o.go(HOUR);
  expect([one.state, one.runs.length]).toEqual(['done', 1]);
});

test('the limits you typed still end it, and so does Stop', () => {
  const w = world(works()), l = w.add({ runs: '3' });
  w.go(2 * HOUR);
  expect([l.state, l.doneWhy]).toEqual(['done', 'ran its 3 runs']);
  const s = world(works()), x = s.add();
  s.go(HOUR); s.m.stop(x.id); s.go(HOUR);
  expect([x.state, x.trouble]).toEqual(['stopped', null]);
});

test('a question nobody answers is skipped after its wait, in words that let the run go on; the same one again at once; and it is kept for you', () => {
  // two minutes on every loop since 24 Dec 2026 (the owner's pick "Wait 2 min, then skip"; ten until then, for one that never stops)
  const w = world(asks()), l = w.add();
  w.go(110_000);
  expect([l.state, l.wait, l.skips.length]).toEqual(['needs', null, 0]);
  w.go(15_000);
  expect(l.skips).toMatchObject([{ text: 'May it run: bun add x', times: 1, n: 1 }]);
  expect(w.runs[0].sent).toEqual([{ t: 'answer', id: 1, choice: 'no', text: expect.stringContaining('Nobody is here to answer') }]);
  w.go(5 * MIN);
  expect(w.runs.length).toBeGreaterThan(3); // no other wait for the same question
  expect(l.skips).toHaveLength(1);
  expect(l.skips[0].times).toBe(w.runs.filter((h) => h.sent.length).length);
  // for me, picked by hand: only then does it wait for ever
  const o = world(asks()), one = o.add({ wait: 'for me' });
  o.go(5 * HOUR, 10_000);
  expect([one.state, one.wait, one.skips.length]).toEqual(['needs', 'me', 0]);
  // at once
  const z = world(asks()), now = z.add({ wait: '0' });
  z.go(5000);
  expect([now.skips.length, now.state]).toEqual([1, 'running']);
});

test('what was skipped: allowed from now on, allowed once, answered in words, or left', () => {
  const w = world(works()), l = w.add();
  const put = (key, always, sig = key) => { l.skips = [{ key, text: `May it run: ${key}`, kind: 'permission', always, sig, at: w.t, n: 1, times: 1 }]; };
  put('Bash:a', 'this command'); expect(w.m.apply({ op: 'skip-allow', id: l.id, key: 'Bash:a' })).toContain('from now on');
  put('Bash:git commit', null); expect(w.m.apply({ op: 'skip-allow', id: l.id, key: 'Bash:git commit' })).toContain('once');
  expect([l.allowed, l.once]).toEqual([['Bash:a'], ['Bash:git commit']]);
  w.go(2000);
  expect([w.runs[0].spec.allow, w.runs[0].spec.once, l.once]).toEqual([['Bash:a'], ['Bash:git commit'], []]);
  put('Which colour?', null, null); w.m.apply({ op: 'skip-answer', id: l.id, key: 'Which colour?', text: 'blue' });
  expect(w.runs[0].sent.at(-1)).toMatchObject({ t: 'note', text: expect.stringMatching(/Which colour\?.*blue/) });
  put('Bash:b', 'x'); w.m.apply({ op: 'skip-leave', id: l.id, key: 'Bash:b' });
  expect([l.skips, l.allowed]).toEqual([[], ['Bash:a']]);
  expect(w.m.apply({ op: 'skip-allow', id: l.id, key: 'Bash:b' })).toMatchObject({ warn: true });
});

test('a model that cannot be reached, or no tokens left: longer waits, no run counted, what you allowed once kept, and it goes on by itself', () => {
  for (const reason of ['error', 'tokens']) {
    const w = world((h) => h.at(1000, { t: 'end', reason, final: 'hearth is away' })), l = w.add({ runs: '5' });
    l.once = ['Bash:x'];
    w.go(HOUR);
    expect([l.state, l.counted, l.runs.length, l.once]).toEqual(['waiting', 0, 0, ['Bash:x']]);
    expect(l.trouble).toMatchObject({ why: 'hearth is away', tokens: reason === 'tokens' });
    expect(w.runs.length).toBeLessThan(20); // an hour of tries: not one after another
    w.play = works(); w.go(10 * MIN + 5000);
    expect([l.trouble, l.runs.length]).toEqual([null, 1]);
  }
});

test('a run that answers at once with no step had nothing to do: the next one waits a minute', () => {
  const w = world((h) => h.at(2000, { t: 'end', reason: 'done', final: 'Nothing to do.' })), l = w.add();
  w.go(10 * MIN);
  expect(w.runs.length).toBeLessThan(12);
  expect(l.quiet).toBe(true);
  const o = world((h) => { h.at(1000, step); h.at(2000, { t: 'end', reason: 'done', final: 'ok' }); }), busy = o.add();
  o.go(MIN);
  expect([busy.quiet, o.runs.length > 15]).toEqual([false, true]);
});

test('a run that takes longer than it may is ended and the next one goes on; the time a question waited is not its own', () => {
  const w = world((h) => h.at(1000, step)), l = w.add({ longest: '30 min' });
  w.go(31 * MIN);
  expect([w.runs[0].killed, w.runs.length, l.runs[0].summary]).toEqual([true, 2, 'ended: it took longer than 30m']);
  const q = world(asks()), x = q.add({ longest: '5 min', wait: '10' });
  q.go(12 * MIN);
  expect([q.runs[0].killed, x.runs[0].reason]).toEqual([false, 'done']);
  expect(world(works()).add().longest).toBe(120);
  expect(world(works()).add({ never: undefined, every: '10m' }).longest).toBe(null);
});

test('the live controls: what changes reaches the run under way, and the loop keeps it', () => {
  const w = world(works('ok', 30 * MIN)), l = w.add();
  w.go(5000);
  const set = (k, v) => w.m.apply({ op: 'set', id: l.id, k, v });
  expect(set('mode', 'plan')).toContain('from its next step');
  set('effort', 'high'); set('agents', 'off');
  expect(w.runs[0].sent).toEqual([{ t: 'set', mode: 'plan' }, { t: 'set', effort: 'high' }, { t: 'set', agents: false }]);
  expect(set('wait', '30')).toContain('saved');
  set('longest', '4h'); set('every', '10m');
  expect([l.mode, l.effort, l.agents, l.wait, l.longest, l.every, l.never]).toEqual(['plan', 'high', false, 30, 240, 600, true]);
  for (const [k, v] of [['mode', 'bypass'], ['wait', 'x'], ['longest', '0'], ['every', 'soon'], ['folder', '/']]) expect([k, set(k, v)]).toMatchObject([k, { warn: true }]);
  // off: it ends as any other loop does; on again: it does not
  set('never', 'off'); expect([l.never, l.endsAt > w.t, l.wait]).toEqual([false, true, 30]);
  set('never', 'on'); expect([l.never, l.endsAt, l.wait]).toEqual([true, null, 30]);
  // the next run now
  expect(w.m.apply({ op: 'cut', id: l.id })).toBe('The next run starts');
  w.go(2000);
  expect([w.runs[0].killed, w.runs.length, l.runs[0].summary, w.runs[1].spec.effort, w.runs[1].spec.agents]).toEqual([true, 2, 'stopped by you', 'high', false]);
});

test('its rules in the terminal board, in /loop <n>, in the Library and in plain words keep what they do not name', () => {
  const w = world(works()), l = w.add({ effort: 'extra', agents: 'off', wait: '2', longest: '1h' });
  const was = [l.never, l.effort, l.agents, l.wait, l.longest];
  w.m.edit(l.id, L.rulesOf({ message: 'other words', every: '5m', mode: 'auto' }).rules); // a board that names none of them
  expect([l.never, l.effort, l.agents, l.wait, l.longest]).toEqual(was);
  w.m.command(`${l.id} every 7m`); expect([l.never, l.every]).toEqual([true, 420]);
  const f = L.fieldsOf(l);
  expect(f).toMatchObject({ never: true, effort: 'extra', agents: 'off', wait: '2 min', longest: '60 min' });
  const file = parseLoopFile(loopFileText({ name: 'Better', message: 'make it better', fields: { ...f, every: 'right away' } }));
  expect(L.rulesOf({ message: file.message, ...file.fields }).rules).toMatchObject({ never: true, every: 0, effort: 'extra', agents: false, wait: 2, longest: 60 });
  w.m.command(`${l.id} every until done`); expect([l.until, l.never]).toEqual([true, false]);
  expect(L.readSentence('make the pages faster, never stop').fields).toMatchObject({ message: 'make the pages faster', every: 'right away', never: true });
  expect(L.readSentence('fix the broken tests every 5 min non-stop').fields).toMatchObject({ every: '5m', never: true });
  expect(L.readSentence('run the tests every 5 min').fields.never).toBeUndefined();
  expect([readNever('stop the server'), readNever('say when it stops')]).toEqual([null, null]);
});

// The run's side: a stand-in agent with the real events (agent-model.mjs stats, agent-helpers.mjs helper).
const later = (ms) => new Promise((r) => setTimeout(r, ms));
function side(opts) {
  const input = new PassThrough(), output = new PassThrough(), lines = [];
  output.setEncoding('utf8'); output.on('data', (d) => lines.push(...d.split('\n').filter(Boolean).map((x) => JSON.parse(x))));
  const io = loopIO({ input, output, mode: 'auto', ...opts });
  return { io, lines, say: (o) => input.write(`${JSON.stringify(o)}\n`), of: (t) => lines.filter((x) => x.t === t) };
}
const LEVELS = [{ id: 'off', label: 'Off', effort: null }, { id: 'medium', label: 'Medium', effort: 'medium' }, { id: 'extra', label: 'Extra high', effort: 'xhigh' }];
const standIn = () => Object.assign(new EventEmitter(), { model: { thinkingLevels: LEVELS, thinkingEffort: 'medium' }, thinking: true, effort: null, mode: 'auto', subagents: true, modelName: () => 'hearth-4', setMode(m) { this.mode = m; }, stopped: [], stopHelper(id) { this.stopped.push(id); return true; } });

test('a run says its model and each sub agent as they work, and takes the live controls', async () => {
  const s = side(), a = standIn();
  s.io.watch(a, { effort: 'extra', agents: true });
  await later(5);
  expect([a.thinking, a.effort]).toEqual([true, 'extra']);
  expect(s.of('model')).toMatchObject([{ name: 'hearth-4', doing: 'starting', level: 'Extra high', agents: true }]);
  const h = (more) => a.emit('helper', { id: 'x1', kind: 'Explore', task: 'Read the pages', model: 'hearth-4', steps: 1, last: 'Read(a)', started: 5, tokens: 10, log: ['⏺ Read(a)'], ...more });
  h(); h({ tokens: 20 }); h({ steps: 2, last: 'Read(b)', log: ['⏺ Read(a)', '⏺ Read(b)'] }); h({ steps: 2, done: true, secs: 12.4, reason: 'done' });
  await later(5);
  expect(s.of('helper').map((x) => [x.steps, x.done, x.log.length])).toEqual([[1, false, 1], [2, false, 2], [2, true, 1]]); // its tokens alone say nothing new
  expect(s.of('helper').at(-1)).toMatchObject({ secs: 12, reason: 'done' });
  for (let i = 0; i < 200; i++) a.emit('reasoning', { text: 'x' });
  a.emit('stats', { tps: 41.27, ctxUsed: 20000, ctx: 131072, outTokens: 900 });
  await later(1000);
  expect(s.of('model').length).toBeLessThan(4); // about once a second, however fast it goes
  expect(s.of('model').at(-1)).toMatchObject({ doing: 'thinking', tps: 41.3, used: 20000, ctx: 131072, tokens: 900 });
  s.say({ t: 'set', mode: 'plan' }); s.say({ t: 'set', effort: 'off' }); s.say({ t: 'set', agents: false }); s.say({ t: 'helper-stop', id: 'x1' });
  await later(20);
  expect([a.mode, a.thinking, a.subagents, a.stopped]).toEqual(['plan', false, false, ['x1']]);
  s.say({ t: 'set', effort: null }); s.say({ t: 'set', effort: 'nonsense' });
  await later(20);
  expect([a.thinking, a.effort]).toEqual([true, null]); // as the window had it; a level it does not have changes nothing
  expect(levelOf(a.model, 'nonsense')).toBe(null);
  // pressed while the run was still starting: it counts from its first step
  const e = side(), slow = standIn();
  e.say({ t: 'set', mode: 'plan' }); e.say({ t: 'set', effort: 'off' });
  await later(20);
  e.io.watch(slow, { effort: 'extra', agents: true });
  expect([slow.mode, slow.thinking]).toEqual(['plan', false]);
});

test('allowed once is used up by the first time it is asked; a no with words lets the run go on', async () => {
  const s = side({ once: ['Bash:git commit'] }), req = { name: 'Bash', args: { command: 'git commit' } };
  expect(await s.io.ask(req)).toEqual({ choice: 'yes' });
  const second = s.io.ask(req);
  await later(5);
  expect(s.of('ask')).toHaveLength(1);
  s.say({ t: 'answer', id: 1, choice: 'no', text: 'Nobody is here' });
  expect(await second).toEqual({ choice: 'no', feedback: 'Nobody is here' });
  const plain = s.io.ask({ name: 'Bash', args: { command: 'ls /' } });
  await later(5); s.say({ t: 'answer', id: 2, choice: 'no' });
  expect(await plain).toEqual({ choice: 'no' });
});

test('the page gets the model, the sub agents and the settings of each loop, and its buttons only do what a loop does', () => {
  const w = world((h) => { h.at(500, { t: 'model', name: 'hearth-4', doing: 'thinking', tps: 40 }); h.at(600, { t: 'helper', id: 'x1', task: 'Read the pages', steps: 1, done: false }); h.at(700, { t: 'helper', id: 'x1', task: 'Read the pages', steps: 3, done: false }); h.at(20 * MIN, { t: 'end', reason: 'done', final: 'ok' }); }), l = w.add();
  w.go(3000);
  const [c] = cardsOf(w.m.snapshot().loops, { name: 'hearth 4.0', levels: LEVELS, on: true });
  expect(c).toMatchObject({ never: true, every: 0, own: { effort: null, agents: null, wait: 2, longest: 120 }, model: { name: 'hearth 4.0' }, current: { model: { doing: 'thinking', tps: 40 }, helpers: [{ id: 'x1', steps: 3 }] } });
  const card = w.m.snapshot().loops[0];
  expect(commandOf(card, { op: 'helper-stop', helper: 'x1' }).cmd).toEqual({ op: 'helper-stop', id: l.id, helper: 'x1' });
  expect(w.m.apply({ op: 'helper-stop', id: l.id, helper: 'x1' })).toBe('Stopping Read the pages');
  expect(w.runs[0].sent).toEqual([{ t: 'helper-stop', id: 'x1' }]);
  expect(w.m.apply({ op: 'helper-stop', id: l.id, helper: 'nobody' })).toMatchObject({ warn: true });
  expect(commandOf(card, { op: 'set', k: 'wait', v: 5 }).cmd).toEqual({ op: 'set', id: l.id, k: 'wait', v: '5' });
  w.go(20 * MIN);
  expect(l.runs[0].helpers).toEqual([{ id: 'x1', task: 'Read the pages', kind: undefined, steps: 3, secs: null, done: true, reason: 'stopped' }]); // it never said it ended
});

// ---- the loop's chat and more live controls (23 Dec 2026, the owner: "make this look like the chat box … we need more live controls") ----
test('a message counts once, or for every run until it is taken off; what was said is kept for its chat', () => {
  const w = world(works()), l = w.add();
  w.go(5000);
  const note = (text, keep) => w.m.apply({ op: 'note', id: l.id, text, keep });
  expect(note('skip the slow tests today')).toContain('at its next step');
  expect(note('never touch the logo', true)).toContain('every run after it');
  expect(w.runs[0].sent.map((x) => x.text)).toEqual(['skip the slow tests today', 'never touch the logo (for this run and every one after it)']);
  w.go(6 * MIN);
  const told = w.runs[1].spec.prompt;
  expect(told).toContain('The user said, for every run:\n- never touch the logo');
  expect(told).not.toContain('slow tests');
  expect(l.talk.map((x) => [x.text, Boolean(x.keep), x.n])).toEqual([['skip the slow tests today', false, 1], ['never touch the logo', true, 1]]);
  expect(w.m.apply({ op: 'standing-off', id: l.id, key: l.standing[0].id })).toContain('no longer holds');
  w.go(6 * MIN);
  expect(w.runs[2].spec.prompt).not.toContain('logo');
  expect(w.m.apply({ op: 'standing-off', id: l.id, key: 'x' })).toMatchObject({ warn: true });
  // between runs a lasting one waits for the next run by itself
  const o = world(works('ok', 1000)), x = o.add({ every: '10m' });
  o.go(5000); o.m.apply({ op: 'note', id: x.id, text: 'be brief', keep: true });
  expect([x.note, x.standing.length, x.current]).toEqual([null, 1, null]);
});

test('paused in the middle: nothing of its time goes by, another loop may run, and it goes on from there', () => {
  const w = world((h) => { h.at(1000, step); h.heard = (x) => { if (x.t === 'hold' && !x.on) h.at(MIN, { t: 'end', reason: 'done', final: 'ok' }); }; }), l = w.add({ longest: '30 min' });
  w.go(5000);
  expect(w.m.apply({ op: 'hold', id: l.id, on: true })).toContain('Paused');
  expect(w.m.apply({ op: 'hold', id: l.id, on: true })).toMatchObject({ warn: true }); // it is already
  w.go(5 * HOUR, 10_000);
  expect([w.runs[0].killed, Boolean(l.current.held)]).toEqual([false, true]);
  expect(cardsOf(w.m.snapshot().loops)[0].current.held).toBe(4000);
  w.m.apply({ op: 'hold', id: l.id, on: false });
  w.go(2 * MIN);
  expect(w.runs[0].sent).toEqual([{ t: 'hold', on: true }, { t: 'hold', on: false }]);
  expect(l.runs[0].reason).toBe('done');
});

test('its limits, what it may use and which goes first, changed while it goes', () => {
  const w = world(works('ok', 30 * MIN)), l = w.add();
  w.go(5000);
  const set = (k, v) => w.m.apply({ op: 'set', id: l.id, k, v });
  set('runs', '5'); set('cap', '$2'); set('steps', '20'); set('web', 'off'); set('browser', 'on');
  expect([l.maxRuns, l.usdCap, l.steps, l.conn]).toEqual([5, 2, 20, { web: false, browser: true }]);
  expect(w.runs[0].sent).toEqual([{ t: 'set', steps: 20 }, { t: 'set', conn: { web: false } }, { t: 'set', conn: { browser: true } }]);
  expect(l.never).toBe(true); // a limit is not a pace
  set('runs', ''); set('cap', 'none'); expect([l.maxRuns, l.usdCap]).toEqual([null, null]);
  for (const [k, v] of [['runs', 'many'], ['cap', '-1'], ['steps', '2'], ['priority', 'top']]) expect([k, set(k, v)]).toMatchObject([k, { warn: true }]);
  w.m.cut(l.id); w.go(2000);
  expect(w.runs[1].spec.conn).toEqual({ web: false, browser: true, screen: true });
  // allowed for good, taken back
  l.allowed = ['Bash:bun add x'];
  expect(cardsOf(w.m.snapshot().loops)[0].allowed).toEqual([{ key: 'Bash:bun add x', text: 'bun add x' }]);
  w.m.apply({ op: 'disallow', id: l.id, key: 'Bash:bun add x' });
  expect([l.allowed, w.runs[1].sent.at(-1)]).toEqual([[], { t: 'set', disallow: 'Bash:bun add x' }]);
});

test('Priority: of the loops that are due when only some may run, the high one goes first and the low one last', () => {
  const w = world(works());
  w.m.status = () => ({ on: true, limit: 1 });
  const names = ['a', 'b', 'c'].map((n) => w.add({ name: n, every: '10m' }));
  names[2].priority = 'high'; names[0].priority = 'low';
  w.go(17 * MIN);
  expect(w.runs.length).toBeGreaterThan(2);
  expect(names.map((l) => l.runs[0]?.startedAt).map((t, i, all) => all.filter((x) => x < t).length)).toEqual([2, 1, 0]);
});

test('Its steps: each run is told them, and one that says it finished a step ticks it', () => {
  const w = world(works('Drafted it.\nSTEP DONE 1')), l = w.add({ marks: 'draft it\ncheck it' });
  w.go(6 * MIN);
  expect(w.runs[0].spec.prompt).toMatch(/The steps of its goal:\n1\. draft it\n2\. check it/);
  expect(l.marks).toEqual([{ t: 'draft it', done: true }, { t: 'check it', done: false }]);
  expect(l.runs[0].said).toBe('Drafted it.');
  expect(w.runs[1].spec.prompt).toContain('1. (done) draft it');
  l.marks = l.marks.map((m) => ({ ...m, done: true }));
  expect(L.loopNote(l, 9)).not.toContain('STEP DONE');
});

test('a real agent waits between two of its steps while it is held, its web switch holds for its helpers too, and its steps can be changed', async () => {
  const { Agent } = await import('../src/agent/agent.mjs');
  const { systemPrompt } = await import('../src/agent/prompt.mjs');
  const { MODELS, DEFAULT_MODEL } = await import('../../models/index.mjs');
  const { startFakeServer } = await import('./fake-server.mjs');
  const { writeFileSync } = await import('node:fs');
  const d = mkdtempSync(join(tmpdir(), 'hearth-code-hold-')); writeFileSync(join(d, 'a.mjs'), '1');
  let n = 0;
  const fake = await startFakeServer([], { route: () => (n++ < 3 ? { tool: { name: 'Read', args: { path: 'a.mjs', offset: n } } } : { text: 'Done.' }) });
  try {
    const s = side(), agent = new Agent({ url: fake.url, model: MODELS[DEFAULT_MODEL], cwd: d, system: systemPrompt({ cwd: d, git: 'test' }), thinking: false, ctx: 32768, mode: 'bypass', flows: false, way: 'model', hooks: [], verify: false, ask: async () => ({ choice: 'yes' }) });
    s.io.watch(agent, { conn: { web: false, screen: true, browser: false } });
    expect(agent.connectorsNow()).toMatchObject({ web: false, screen: true, browser: false });
    agent.once('tool', () => s.say({ t: 'hold', on: true }));
    const run = agent.send('read a.mjs');
    await later(700);
    const held = n;
    await later(400);
    expect([n, held < 4]).toEqual([held, true]); // not one more request while it is held
    expect(s.of('model').at(-1).held).toBe(true);
    s.say({ t: 'set', steps: 50 }); s.say({ t: 'hold', on: false });
    expect(await run).toBe('done');
    expect([n, agent.maxSteps]).toEqual([4, 50]);
    // held, then stopped: it does not wait for ever
    n = 0; s.say({ t: 'hold', on: true }); await later(20);
    const ac = new AbortController(), two = agent.send('again', { signal: ac.signal });
    await later(150); ac.abort();
    expect(await two).toBe('interrupted');
  } finally { await fake.close(); }
}, 20_000);

test('a run put back while the next one is going: done when that one ends, before another begins, and the next is told', async () => {
  const w = world(works()), l = w.add();
  const undone = [];
  w.m.rewind = async () => ({ restore: async (point) => { undone.push([point, w.runs.length, Boolean(l.current)]); return { put: [{ rel: 'a.mjs' }], skip: [], failed: [] }; } });
  w.go(6 * MIN);
  l.runs[0].point = 7;
  expect(w.m.apply({ op: 'undo', id: l.id, n: 1, later: true })).toContain('as soon as this run ends');
  expect(cardsOf(w.m.snapshot().loops)[0].undoNext).toBe(1);
  w.go(5 * MIN);
  await later(5); w.go(3000);
  expect(undone).toEqual([[7, 2, false]]);
  expect(l.runs[0].undone.put).toEqual(['a.mjs']);
  expect(w.runs[2].spec.prompt).toContain('The changes run 1 made were put back by the user');
  expect(w.m.apply({ op: 'undo', id: l.id, n: 1, later: true })).toMatchObject({ warn: true });
});

test('what each control answers says what is now so, not only "saved"', () => {
  const w = world(works()), l = w.add(), set = (k, v) => { const r = w.m.apply({ op: 'set', id: l.id, k, v }); return String(r.text ?? r).replace(`${l.name}: `, ''); };
  expect([set('web', 'off'), set('browser', 'on'), set('runs', '40'), set('runs', ''), set('cap', '2.5'), set('steps', '20'), set('steps', '')]).toEqual(['web search is off', 'the browser is on', 'it ends after 40 runs', 'as many runs as it likes', 'it ends at $2.50', '20 steps a run at most', 'as many steps as it needs']);
  w.go(3000);
  expect([set('web', 'on'), set('steps', '20')]).toEqual(['web search is on from its next step', '20 steps a run at most, from its next step']);
});
