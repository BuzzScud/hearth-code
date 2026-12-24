// What a run does now, in its loop's chat (24 Dec 2026, the owner, of a loop on screen: "how do we make it so the screen looks more
// alive and shows what the model is doing?", their picks: all of it, in the Chat steps): a run says the step under way, its thinking
// and its answer as they come, each thought once it is over and the end of what each step printed (loop-run.mjs); the engine holds
// what is live with the run and keeps the rest in the run's record (loops.mjs); a sub agent says what it does now
// (agent-helpers.mjs). The page that draws it is window-loops.test.mjs; the commands that no longer ask, permissions.test.mjs.
import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { startFakeServer } from './fake-server.mjs';

const home = join(mkdtempSync(join(tmpdir(), 'hearth-code-live-')), 'home');
process.env.HEARTH_CODE_HOME = home;
process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
const L = await import('../src/app/loops.mjs');
const { loopIO, outOf } = await import('../src/app/loop-run.mjs');
const { makePlaces } = await import('../src/window/places.mjs');
const { cardsOf } = await import('../src/window/bridge-loops.mjs');

const later = (ms) => new Promise((r) => setTimeout(r, ms));
// The run's side, with a stand-in agent that has the real events (agent-model.mjs reasoning, text, stats; agent-step.mjs tool-running).
function side() {
  const input = new PassThrough(), output = new PassThrough(), lines = [];
  output.setEncoding('utf8'); output.on('data', (d) => lines.push(...d.split('\n').filter(Boolean).map((x) => JSON.parse(x))));
  const io = loopIO({ input, output, mode: 'auto' });
  return { io, lines, of: (t) => lines.filter((x) => x.t === t) };
}
const standIn = () => Object.assign(new EventEmitter(), { model: { thinkingLevels: [], thinkingEffort: 'medium' }, thinking: true, effort: null, mode: 'auto', subagents: true, stats: { outTokens: 500 }, modelName: () => 'hearth-4', setMode() {} });

test('a run says what it thinks and writes as it comes, each thought once it is over, and the step under way', async () => {
  const s = side(), a = standIn();
  s.io.watch(a);
  // it thinks: the words so far come in pieces (all: the whole of this reply's thinking)
  let all = '';
  for (const w of ['netstat shows ', 'no pids here, ', 'so I will map ', 'the ports with lsof.']) { all += w; a.emit('reasoning', { text: w, all }); }
  await later(520);
  expect(s.of('live').at(-1)).toEqual({ t: 'live', what: 'thinking', text: 'netstat shows no pids here, so I will map the ports with lsof.' });
  expect(s.of('live').length).toBeLessThanOrEqual(2); // about twice a second, however fast the pieces come
  // its tokens count as it thinks: its stats come only when the reply ends (the page had said "117 tokens" through a 76 s think)
  await later(480); // (the model's own line is said about once a second)
  expect(s.of('model').at(-1)).toMatchObject({ doing: 'thinking' });
  expect(s.of('model').at(-1).tokens).toBeGreaterThan(500);
  expect(s.of('thought')).toEqual([]);
  // it starts its answer: the thought is over, said once with how long it took, and the answer comes the same way
  a.emit('text', { text: 'All ', all: 'All ' }); a.emit('text', { text: 'clear.', all: 'All clear.' });
  await later(1000);
  expect(s.of('thought')).toEqual([{ t: 'thought', text: 'netstat shows no pids here, so I will map the ports with lsof.', secs: expect.any(Number) }]);
  expect(s.of('live').at(-1)).toEqual({ t: 'live', what: 'writing', text: 'All clear.' });
  expect(s.lines.findIndex((x) => x.t === 'thought')).toBeLessThan(s.lines.findIndex((x) => x.t === 'live' && x.what === 'writing'));
  // the reply ends (its stats): the true count, nothing said twice, and nothing more of it comes late
  a.emit('stats', { tps: 41.27, ctxUsed: 20000, ctx: 131072, outTokens: 530 });
  await later(1100);
  expect(s.of('thought')).toHaveLength(1);
  expect(s.of('model').at(-1)).toMatchObject({ tokens: 530, tps: 41.3 });
  const counts = s.of('model').map((x) => x.tokens).filter((n) => n != null);
  expect(counts.slice(0, -1).every((n, i) => i === 0 || n >= counts[i - 1])).toBe(true); // a thought over still counts: it never went back down
  const said = s.of('live').length;
  await later(500);
  expect(s.of('live')).toHaveLength(said);
  // a step begun, with what it runs; a sub agent's progress comes as more of the same step, and only its first is said
  a.emit('tool-running', { id: 'c1', name: 'Bash', label: 'Bash', arg: 'lsof -nP -iTCP -sTCP:LISTEN' });
  a.emit('tool-running', { id: 'c2', name: 'Agent', label: 'Agent', arg: 'Write the log' });
  a.emit('tool-running', { id: 'c2', name: 'Agent', label: 'Agent', arg: 'Write the log · 1 step · Read(last.txt)' });
  a.emit('tool', { id: 'c2', label: 'Agent', arg: 'Write the log' });
  a.emit('tool-running', { id: 'c2', name: 'Agent', label: 'Agent', arg: 'Write the log' }); // the same id again, after it ended, is a new step
  expect(s.of('running')).toEqual([{ t: 'running', label: 'Bash', arg: 'lsof -nP -iTCP -sTCP:LISTEN' }, { t: 'running', label: 'Agent', arg: 'Write the log' }, { t: 'running', label: 'Agent', arg: 'Write the log' }]);
  // a reply of thinking only, then a step: the thought is a line before the step begins
  const b = side(), c = standIn();
  b.io.watch(c);
  c.emit('reasoning', { text: 'x', all: 'Read the file first.' });
  c.emit('tool-running', { id: 'c1', name: 'Read', label: 'Read', arg: 'last.txt' });
  expect(b.lines.filter((x) => x.t === 'thought' || x.t === 'running').map((x) => x.t)).toEqual(['thought', 'running']);
  // a reply that thinks again after some words: the second thought is only what is new
  c.emit('reasoning', { text: 'x', all: 'First.' }); c.emit('text', { text: 'Then ', all: 'Then ' }); c.emit('reasoning', { text: 'x', all: 'First. And second.' }); c.emit('stats', { outTokens: 9 });
  expect(b.of('thought').slice(1).map((x) => x.text)).toEqual(['First.', 'And second.']);
  // a long thought is kept by its end
  const long = `${'word '.repeat(2000)}the end`;
  c.emit('reasoning', { text: 'x', all: long }); c.emit('stats', { outTokens: 9 });
  expect(b.of('thought').at(-1).text.length).toBeLessThanOrEqual(2401);
  expect(b.of('thought').at(-1).text).toMatch(/^…word [\s\S]* the end$/);
});

test('a step says the end of what it printed, or why it failed; a sub agent says what it does now', async () => {
  expect(outOf({ kind: 'bash', lines: ['COMMAND PID USER', 'rapportd 718 me *:49156 (LISTEN)', '', 'ControlCe 725 me *:7000 (LISTEN)  '] })).toEqual(['COMMAND PID USER', 'rapportd 718 me *:49156 (LISTEN)', 'ControlCe 725 me *:7000 (LISTEN)']);
  expect(outOf({ kind: 'bash', lines: Array.from({ length: 30 }, (_, i) => `line ${i + 1}`) })).toEqual(Array.from({ length: 8 }, (_, i) => `line ${i + 23}`)); // its last eight
  expect(outOf({ kind: 'bash', lines: ['x'.repeat(500)] })[0]).toHaveLength(200);
  expect(outOf({ kind: 'error', message: 'NStatManagerCreate failed' })).toEqual(['NStatManagerCreate failed']);
  expect(outOf({ kind: 'agent', steps: 2, report: 'Listening now: 40. Last run: 39.\nNew since the last run: bun 127.0.0.1:47830\n' })).toEqual(['Listening now: 40. Last run: 39.', 'New since the last run: bun 127.0.0.1:47830']); // a sub agent's report
  expect(outOf({ kind: 'declined', feedback: 'not that folder' })).toEqual(['Declined: not that folder']);
  expect([outOf(null), outOf({ kind: 'bash', lines: [] }), outOf({ kind: 'read', lines: ['a'] })]).toEqual([null, null, null]);
  const s = side(), a = standIn();
  s.io.event('tool', { label: 'Bash', arg: 'lsof -nP', view: { kind: 'bash', lines: ['a', 'b'] } });
  s.io.event('tool', { label: 'Read', arg: 'last.txt' });
  s.io.event('tool', { label: 'Bash', arg: 'nettop -L 1', error: true, view: { kind: 'error', message: 'NStatManagerCreate failed' } });
  await later(5);
  expect(s.of('tool').map((x) => [x.label, x.error, x.out ?? null])).toEqual([['Bash', false, ['a', 'b']], ['Read', false, null], ['Bash', true, ['NStatManagerCreate failed']]]);
  // a sub agent: what it does now is said at once when it changes, and is gone when it ends
  s.io.watch(a);
  const h = (more) => a.emit('helper', { id: 'x1', kind: 'Explore', task: 'Read the snapshot', model: 'hearth-4', steps: 1, last: 'Read(a.txt)', doing: 'working', now: null, started: 5, tokens: 10, log: ['⏺ Read(a.txt)'], ...more });
  h(); h({ tokens: 20 }); h({ doing: 'thinking' }); h({ doing: 'thinking', tokens: 30 }); h({ doing: 'working', now: 'Read(/Users/me/Desktop/Network watch/last.txt)' }); h({ steps: 2, done: true, secs: 3, reason: 'done', doing: 'working', now: 'Read(b.txt)' });
  await later(5);
  expect(s.of('helper').map((x) => [x.doing, x.now, x.done])).toEqual([['working', null, false], ['thinking', null, false], ['working', 'Read(/Users/me/Desktop/Network watch/last.txt)', false], [null, null, true]]);
});

// The engine, with pretend runs and a clock of the test's own.
function world() {
  const w = { t: 1_800_000_000_000, runs: [], dir: home }; // the home the page's own route reads (places.mjs HOME)
  w.m = new L.Loops({ home: w.dir, pid: process.pid, folder: home, name: 'shop', now: () => w.t, status: () => ({ on: true, name: 'M', limit: 3, mode: 'auto' }),
    start: (spec) => { const fns = [], h = { spec, emit: (e) => fns.forEach((f) => f(e)) }; w.runs.push(h); return { on: (f) => fns.push(f), send() {}, kill() {} }; } });
  w.cur = () => w.m.snapshot().loops[0].current;
  return w;
}

test('the engine holds what is live with the run, and a thought over and a step\'s output are lines of its record', async () => {
  const w = world();
  const l = w.m.add(L.rulesOf({ name: 'Network watch', mode: 'auto', message: 'watch the network', every: '15m' }).rules);
  w.t += 1000; w.m.tick();
  const run = w.runs[0], t0 = w.t;
  expect(w.cur()).toMatchObject({ n: 1, running: null, live: null });
  // thinking as it comes: the newest words, and since when (kept while it goes on thinking)
  run.emit({ t: 'live', what: 'thinking', text: 'netstat shows no pids' });
  w.t += 4000;
  run.emit({ t: 'live', what: 'thinking', text: 'netstat shows no pids, so lsof' });
  expect(w.cur().live).toEqual({ what: 'thinking', text: 'netstat shows no pids, so lsof', since: t0, at: t0 + 4000 });
  // the thought is over: a line of the run with its time, and no longer live
  run.emit({ t: 'thought', text: 'netstat shows no pids, so lsof it is.', secs: 76 });
  expect(w.cur().live).toBe(null);
  // a step begun, then done: its output goes in its line
  w.t += 500;
  run.emit({ t: 'live', what: 'writing', text: 'I will' });
  run.emit({ t: 'running', label: 'Bash', arg: 'lsof -nP -iTCP -sTCP:LISTEN' });
  expect(w.cur()).toMatchObject({ running: { label: 'Bash', arg: 'lsof -nP -iTCP -sTCP:LISTEN', at: w.t }, live: null }); // its reply is over
  // and the page gets both with the loop, its own window's and another's alike (bridge-loops.mjs cardsOf: the first build left
  // them out there, so the engine had them and the page drew nothing)
  expect(cardsOf(w.m.loops, {})[0].current).toMatchObject({ running: { label: 'Bash', arg: 'lsof -nP -iTCP -sTCP:LISTEN', at: w.t }, live: null });
  w.t += 3000;
  run.emit({ t: 'tool', label: 'Bash', arg: 'lsof -nP -iTCP -sTCP:LISTEN', error: false, test: false, out: ['rapportd 718 *:49156 (LISTEN)', 'ControlCe 725 *:7000 (LISTEN)'] });
  expect(w.cur()).toMatchObject({ running: null, live: null, step: 'Bash lsof -nP -iTCP -sTCP:LISTEN' });
  run.emit({ t: 'running', label: 'Bash', arg: 'nettop -L 1' });
  run.emit({ t: 'tool', label: 'Bash', arg: 'nettop -L 1', error: true, test: false, out: ['NStatManagerCreate failed'] });
  run.emit({ t: 'tool', label: 'Read', arg: 'last.txt', error: false, test: false });
  // its answer as it comes, then the answer itself
  run.emit({ t: 'live', what: 'writing', text: 'All cl' });
  expect(w.cur().live).toMatchObject({ what: 'writing', text: 'All cl', since: w.t });
  expect(cardsOf(w.m.snapshot().loops, {})[0].current).toMatchObject({ running: null, live: { what: 'writing', text: 'All cl' } });
  run.emit({ t: 'text', text: 'All clear.' });
  expect(w.cur().live).toBe(null);
  // a question: the reply that asked is over, so nothing of it stays live while it waits for you
  run.emit({ t: 'live', what: 'writing', text: 'May I' });
  run.emit({ t: 'ask', id: 1, kind: 'permission', name: 'Bash', text: 'May it run: bun add x', sig: 'Bash:bun add x', always: 'this command' });
  expect(w.cur()).toMatchObject({ live: null, needs: { id: 1 } });
  w.m.answer?.(l.id, 'yes');
  // an empty thought is no line; any other word for what it does is thinking; a long text is kept by its end
  run.emit({ t: 'thought', text: '  ', secs: 2 });
  run.emit({ t: 'live', what: 'dreaming', text: 'x'.repeat(5000) });
  expect([w.cur().live.what, w.cur().live.text.length]).toEqual(['thinking', 1600]);
  const lines = L.readRun(w.dir, process.pid, l.id, 1).filter((x) => !['user', 'loopnote'].includes(x.kind));
  expect(lines.map((x) => [x.kind, x.text, x.secs ?? null, x.out ?? null])).toEqual([
    ['think', 'netstat shows no pids, so lsof it is.', 76, null],
    ['tool', 'Bash(lsof -nP -iTCP -sTCP:LISTEN)', null, ['rapportd 718 *:49156 (LISTEN)', 'ControlCe 725 *:7000 (LISTEN)']],
    ['fail', 'Bash(nettop -L 1)', null, ['NStatManagerCreate failed']],
    ['tool', 'Read(last.txt)', null, null],
    ['text', 'All clear.', null, null],
    ['ask', 'May it run: bun add x', null, null],
    ['answer', 'Yes', null, null],
  ]);
  expect(lines[0].at).toBe(4000); // when the thought ended, from the run's start
  // the page reads the record with each thought whole and each step's output (/places/loops?run=)
  const url = `http://x/places/loops?run=${process.pid}:${l.id}:1`;
  const got = await (await makePlaces({ folder: home }).route(new Request(url), new URL(url))).json();
  expect(got.lines.slice(0, 5).map((x) => [x.kind, x.secs ?? null, x.out ?? null])).toEqual([['think', 76, null], ['tool', null, ['rapportd 718 *:49156 (LISTEN)', 'ControlCe 725 *:7000 (LISTEN)']], ['fail', null, ['NStatManagerCreate failed']], ['tool', null, null], ['text', null, null]]);
  expect(got.lines[0].text).toBe('netstat shows no pids, so lsof it is.');
  expect(got.lines.map((x) => x.i)).toEqual(got.lines.map((_, i) => i)); // each line's own number in the run: what is unfolded is kept by it
  // the run ends: nothing of it is live any more
  run.emit({ t: 'end', reason: 'done', final: 'All clear.', secs: 9, steps: 3 });
  expect(w.m.snapshot().loops[0].current).toBe(null);
  w.m.close();
});

test('a real sub agent says what it does now: thinking, the step under way, writing; and its last step once that is done', async () => {
  const { Agent } = await import('../src/agent/agent.mjs');
  const { systemPrompt } = await import('../src/agent/prompt.mjs');
  const { MODELS, DEFAULT_MODEL } = await import('../../models/index.mjs');
  const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-live-helper-'));
  writeFileSync(join(cwd, 'last.txt'), 'rapportd 718 *:49156 (LISTEN)\n');
  const fake = await startFakeServer([
    { tool: { name: 'Agent', args: { description: 'read the snapshot', prompt: 'Read last.txt and say what listens.', kind: 'explore' } } },
    { reasoning: 'The snapshot is in last.txt, so that is the file to read first.', tool: { name: 'Read', args: { path: 'last.txt' } } },
    { text: 'rapportd listens on 49156.' },
    { text: 'One thing listens: rapportd.' },
  ]);
  try {
    const a = new Agent({ url: fake.url, model: MODELS[DEFAULT_MODEL], cwd, system: systemPrompt({ cwd, git: 'none' }), memory: false, flows: false, way: 'model', thinking: true, verify: false, hooks: [], mode: 'edits', confirmPlan: false, checkIns: false });
    const seen = [];
    a.on('helper', (e) => seen.push(e));
    await a.send('what listens? use a helper');
    const did = seen.map((e) => `${e.doing}${e.now ? ` ${e.now}` : ''}`).filter((x, i, all) => x !== all[i - 1]);
    expect(seen[0]).toMatchObject({ doing: 'starting', now: null, steps: 0 });
    expect(did).toEqual(['starting', 'thinking', 'working Read(last.txt)', 'working', 'writing']);
    // the step is "now" only while it runs: with its result it is the last step, and nothing is under way
    expect(seen.find((e) => e.steps === 1)).toMatchObject({ last: 'Read(last.txt)', doing: 'working', now: null });
    expect(seen.at(-1)).toMatchObject({ done: true, reason: 'done', steps: 1 });
  } finally { await fake.close(); }
}, 30_000);
