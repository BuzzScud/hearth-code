// The Sub agents page's data (24 Dec 2026, the owner: a page "that controls every aspect of sub agent operation", with proof that a
// change is in force; their rule: no acted work on a page). subagents-data.mjs reads a saved conversation's helpers as lanes on a
// clock and works out how the same run would go with the settings; places.mjs gives the page all of it, saves a change for this Mac,
// and runs the test. The page itself is in window-loops.test.mjs (a real browser); the settings in subagent-rules.test.mjs.
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = join(mkdtempSync(join(tmpdir(), 'hearth-code-subpage-')), 'home');
process.env.HEARTH_CODE_HOME = home;
const SD = await import('../src/window/subagents-data.mjs');
const SR = await import('../src/shared/subagent-rules.mjs');
const { makePlaces, TEST_PROMPT } = await import('../src/window/places.mjs');
const { readSettingsFile } = await import('../src/app/store.mjs');

// A saved conversation as store.mjs keeps it: a question, three helpers sent first (two at once from 0:00, one from 0:10), then the
// model's own looks. T: its start.
const T = Date.UTC(2026, 11, 24, 16, 36, 0);
const helper = (call, arg, startS, secs, calls, more = {}) => ({ type: 'tool', key: call, label: 'Explore', arg: `${arg}, handed to a helper first`, call, at: T + (startS + secs) * 1000, ms: 5,
  view: { kind: 'agent', steps: calls, secs, reason: 'done', tokens: calls * 100, trail: Array.from({ length: calls }, (_, i) => ({ at: T + (startS + (secs / calls) * (i + 1)) * 1000, label: i % 2 ? 'Read' : 'Search', arg: `f${i}.mjs` })), ...more } });
const session = (extra = []) => ({ id: '2026-12-24T16-36-00-000Z', title: 'fix the size check in shared/agent.mjs', cwd: '/p', items: [
  { type: 'user', key: 'u1', text: 'fix the size check in shared/agent.mjs', at: T },
  helper('agent_first_1_0', 'where it is', 0, 100, 20, { reason: 'limit' }), helper('agent_first_1_1', 'its tests', 0, 60, 12, { replies: 6 }), helper('agent_first_1_2', 'what depends on it', 10, 40, 8, { replies: 8 }),
  ...[110, 120, 130, 140].map((s, i) => ({ type: 'tool', key: `r${i}`, label: 'Read', arg: `a${i}.mjs`, at: T + s * 1000, ms: 400 })),
  { type: 'tool', key: 'e1', label: 'Update', arg: 'shared/agent.mjs', at: T + 150_000, ms: 300 },
  ...extra,
  { type: 'done', key: 'd', at: T + 160_000 },
] });

test('a saved run as lanes on a clock: the model’s own steps, and each helper from its start to its end with what it did', () => {
  const run = SD.runOf(session());
  expect(run).toMatchObject({ id: '2026-12-24T16-36-00-000Z', title: 'fix the size check in shared/agent.mjs', at: T, secs: 160, work: true, chars: 38 });
  expect(run.lanes.map((l) => [l.main ? 'main' : l.kind, l.name, l.first ?? null, l.start ?? null, l.took ?? null, l.steps?.length ?? l.steps, l.replies ?? null])).toEqual([
    ['main', 'The chat’s model', null, null, null, 5, null],
    ['explore', 'where it is', true, 0, 100, 20, 30], // stopped at its limit before replies were kept: the 30 there were then
    ['explore', 'its tests', true, 0, 60, 12, 6], ['explore', 'what depends on it', true, 10, 40, 8, 8]]);
  expect(run.lanes[0].steps.map((s) => [s.label, s.at, s.look])).toEqual([['Read', 110, true], ['Read', 120, true], ['Read', 130, true], ['Read', 140, true], ['Update', 150, false]]);
  expect(run.lanes[1].trail).toHaveLength(20);
  // the last request with helpers is the one drawn; a conversation with none is no run
  expect(SD.runOf({ items: [{ type: 'user', text: 'hi', at: T }, { type: 'text', at: T + 5 }] })).toBe(null);
  expect(SD.runOf(null)).toBe(null);
});

test('the same run with other settings: who is not sent, who stops sooner, who waits its turn, where the reminders come', () => {
  const run = SD.runOf(session()), D = SR.DEFAULTS, of = (more) => SD.forecast(run, { ...D, ...more });
  const lanes = (f) => f.lanes.filter((l) => !l.main).map((l) => (l.sent ? [l.name, l.start, l.took, l.waited, l.cutAt] : [l.name, 'not sent', l.why]));
  // with the settings it ran with (saved before 24 Dec 2026: the one stopped at its limit had the 30 steps a helper had then), as it
  // ran, and nothing is said to change
  const same = of({ 'explore.steps': 30 });
  expect([same.changed, lanes(same)]).toEqual([false, [['where it is', 0, 100, 0, null], ['its tests', 0, 60, 0, null], ['what depends on it', 10, 40, 0, null]]]);
  expect(same.totals).toMatchObject({ sent: 3, of: 3, secs: 200, wasSecs: 200, tokens: 4000, wasTokens: 4000, wait: 0, firstDone: 100, wasFirstDone: 100, reminders: 1 });
  expect(same.lanes[0].reminders).toEqual([{ at: 130, after: 3 }]); // its 3rd look in a row
  // today's defaults (60 steps a helper since the done cap, 1d01a72): the one its limit of 30 stopped would have gone on, and only that
  const now = of({});
  expect([now.changed, lanes(now), now.lanes.filter((l) => l.longer).map((l) => l.name)]).toEqual([true, lanes(same), ['where it is']]);
  // fewer sent first, in the order they are sent
  expect(lanes(of({ 'first.work': 1 }))).toEqual([['where it is', 0, 100, 0, null], ['its tests', 'not sent', 'only 1 is sent first'], ['what depends on it', 'not sent', 'only 1 is sent first']]);
  expect(lanes(of({ 'first.on': false })).map((l) => l[2])).toEqual(Array(3).fill('sending helpers first is off'));
  expect(lanes(of({ 'first.minChars': 50 })).map((l) => l[2])).toEqual(Array(3).fill('the message is shorter than 50 characters'));
  expect(lanes(of({ 'explore.on': false })).map((l) => l[2])).toEqual(Array(3).fill('explore helpers are off'));
  // a lower step limit: the one that used 30 replies stops at a third of its calls with 10; one that used 6 does not; and with a
  // higher limit the one its limit stopped would have gone on (how far is not claimed)
  const ten = of({ 'explore.steps': 10 });
  expect(lanes(ten)).toEqual([['where it is', 0, 35, 0, 10], ['its tests', 0, 60, 0, null], ['what depends on it', 10, 40, 0, null]]);
  expect([ten.lanes[1].cutStep, ten.lanes[1].report, ten.lanes[1].tokens, ten.totals.firstDone, ten.changed]).toEqual([7, true, 700, 60, true]);
  expect(of({ 'explore.steps': 10, 'report.atLimit': false }).lanes[1].report).toBe(false);
  expect(lanes(of({ 'explore.steps': 5 }))).toEqual([['where it is', 0, 15, 0, 5], ['its tests', 0, 50, 0, 5], ['what depends on it', 10, 25, 0, 5]]);
  expect([of({ 'explore.steps': 60 }).lanes[1].longer, of({ 'explore.steps': 60 }).lanes[2].longer ?? false]).toEqual([true, false]);
  // one at a time: each waits for the one before it
  const one = of({ 'atOnce.side': 1 });
  expect(lanes(one)).toEqual([['where it is', 0, 100, 0, null], ['its tests', 100, 60, 100, null], ['what depends on it', 160, 40, 150, null]]);
  expect(one.totals).toMatchObject({ wait: 250, firstDone: 200, wasFirstDone: 100 });
  expect(lanes(of({ 'atOnce.side': 2 }))[2]).toEqual(['what depends on it', 60, 40, 50, null]);
  // the reminders
  expect(of({ 'remind.first': 2, 'remind.second': 4 }).lanes[0].reminders).toEqual([{ at: 120, after: 2 }, { at: 140, after: 4 }]);
  expect(of({ 'remind.on': false }).lanes[0].reminders).toEqual([]);
  expect(SD.forecast(null, D)).toBe(null);
});

test('a test run under way, from its events, in the same shape', () => {
  const ev = (ms, e) => ({ ...e, at: T + ms });
  const run = SD.liveRun({ started: T, now: T + 50_000, events: [
    ev(1000, { t: 'helper', id: 'agent_first_9_0', kind: 'Explore', task: 'where it is', steps: 0, started: T + 1000 }),
    ev(9000, { t: 'helper', id: 'agent_first_9_0', kind: 'Explore', task: 'where it is', steps: 1, last: 'List(src)', tokens: 40 }),
    ev(20_000, { t: 'helper', id: 'agent_first_9_0', kind: 'Explore', task: 'where it is', steps: 2, last: 'Read(src/a.mjs)', tokens: 90, done: true, secs: 19, reason: 'done' }),
    ev(2000, { t: 'helper', id: 'agent_first_9_1', kind: 'Explore', task: 'what depends on it', steps: 1, last: 'Search(size)', started: T + 2000 }),
    ev(30_000, { t: 'tool', label: 'Read', arg: 'src/a.mjs' }), ev(31_000, { t: 'tool', label: 'Explore', arg: 'given', given: true }),
  ] });
  expect(run).toMatchObject({ test: true, going: true, secs: 50 });
  expect(run.lanes.map((l) => [l.name, l.start ?? null, l.took ?? null, l.going ?? null, l.trail?.length ?? l.steps.length])).toEqual([['The chat’s model', null, null, null, 1], ['where it is', 1, 19, false, 2], ['what depends on it', 2, 48, true, 1]]);
  const over = SD.liveRun({ started: T, now: T + 90_000, events: [ev(60_000, { t: 'end', reason: 'done', final: 'Five parts: …' })] });
  expect([over.going, over.secs, over.said]).toEqual([false, 60, 'Five parts: …']);
});

test('the page’s data and its buttons: every setting with what is in force, a change saved for this Mac, your saved runs, and the test', async () => {
  // a saved conversation with helpers in this home, and one without
  const dir = join(home, 'sessions', 'p'); mkdirSync(dir, { recursive: true });
  // a run saved today: its helpers' replies kept, the one stopped at its limit at today's (60 since 24 Dec 2026)
  const today = session();
  today.items.find((i) => i.key === 'agent_first_1_0').view.replies = SR.DEFAULTS['explore.steps'];
  writeFileSync(join(dir, 'a.json'), JSON.stringify(today));
  writeFileSync(join(dir, 'b.json'), JSON.stringify({ id: 'b', title: 'hello', items: [{ type: 'user', text: 'hello', at: T }] }));
  const started = [];
  const startRun = (spec) => { const fns = [], h = { spec, sent: [], killed: false }; started.push(h); h.say = (e) => fns.forEach((f) => f(e)); return { on: (f) => fns.push(f), send: (x) => h.sent.push(x), kill: () => { h.killed = true; } }; };
  const places = makePlaces({ folder: home, startRun });
  const at = (q = '') => `http://x/places/subagents${q}`;
  const get = async (q = '') => (await places.route(new Request(at(q)), new URL(at(q)))).json();
  const post = async (body, q = '') => (await places.route(new Request(at(q), { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }), new URL(at(q)))).json();
  let d = await get();
  expect([d.spec.length, d.groups.map((g) => g.tab), d.own, d.problems, d.on]).toEqual([SR.SPEC.length, ['Sent first', 'Reminders', 'Kinds', 'At once', 'Reports'], [], [], true]);
  expect(d.values).toEqual({ ...SR.DEFAULTS });
  expect([d.runs.map((r) => [r.title, r.helpers]), d.run.lanes.length, d.run.changed, 'file' in d.runs[0]]).toEqual([[['fix the size check in shared/agent.mjs', 3]], 4, false, false]);
  // the page's cards (28 Dec 2026, "3 · Helpers"): every helper of every saved chat, with how it ended and what it used; b.json's chat has none
  expect(d.helpers.map((r) => [r.title, r.helpers.map((h) => [h.name, h.kind, h.reason, h.steps, h.replies, h.stepReplies, h.tokens])])).toEqual([
    ['fix the size check in shared/agent.mjs', [['where it is', 'explore', 'limit', 20, 60, null, 2000], ['its tests', 'explore', 'done', 12, 6, null, 1200], ['what depends on it', 'explore', 'done', 8, 8, null, 800]]]]);
  // a change: saved for this Mac (only what differs), in force, and the picture follows it
  d = await post({ set: { key: 'explore.steps', value: 10 } });
  expect([d.said, d.values['explore.steps'], d.own, d.run.changed, d.run.lanes[1].cutAt]).toEqual(['Steps an explore helper may take: saved', 10, ['explore.steps'], true, 10]);
  expect(readSettingsFile().data.subagentRules).toEqual({ 'explore.steps': 10 });
  d = await post({ set: { key: 'first.work', value: 1 } });
  expect([d.own.sort(), d.run.totals.sent]).toEqual([['explore.steps', 'first.work'], 1]);
  // what is out of range is refused in words, and nothing is saved
  expect(await post({ set: { key: 'atOnce.side', value: 9 } })).toEqual({ error: 'Side by side: from 1 to 8' }); // 8 since 27 Dec 2026
  expect(await post({ set: { key: 'nope', value: 1 } })).toEqual({ error: 'No such setting: nope' });
  expect(readSettingsFile().data.subagentRules).toEqual({ 'explore.steps': 10, 'first.work': 1 });
  // one back to its default, then all of them
  d = await post({ reset: 'explore.steps' });
  expect([d.said, d.own, readSettingsFile().data.subagentRules]).toEqual(['Steps an explore helper may take: the default again', ['first.work'], { 'first.work': 1 }]);
  d = await post({ reset: 'all' });
  expect([d.own, d.run.changed, readSettingsFile().data.subagentRules]).toEqual([[], false, {}]);
  // a settings file written by hand with a value out of range: the default is used, and the page is told
  writeFileSync(join(home, 'settings.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(home, 'settings.json'), 'utf8')), subagentRules: { 'lookup.steps': 500, 'remind.on': false } }));
  d = await get();
  expect([d.values['lookup.steps'], d.values['remind.on'], d.own, d.problems.length]).toEqual([6, false, ['remind.on'], 1]);
  await post({ reset: 'all' });
  // the switch itself
  d = await post({ on: false });
  expect([d.on, d.said, readSettingsFile().data.subagents]).toEqual([false, 'Sub agents are off: the model works alone', false]);
  expect((await post({ on: true })).on).toBe(true);
  // the test: one small request that only looks, with helpers; its questions get a no; one at a time; stopped, it ends
  d = await post({ test: 'start' }, '?run=test');
  expect([d.said, d.test.going, started.length, started[0].spec]).toMatchObject(['The test run has started', true, 1, { folder: home, prompt: TEST_PROMPT, mode: 'ask', agents: true, helpersFirst: true }]);
  expect(await post({ test: 'start' })).toEqual({ error: 'A test run is going already: stop it first' });
  started[0].say({ t: 'helper', id: 'agent_first_3_0', kind: 'Explore', task: 'where it is', steps: 1, last: 'List(.)', started: Date.now() });
  started[0].say({ t: 'ask', id: 7, name: 'Bash', text: 'May it run: rm x' });
  expect(started[0].sent).toEqual([{ t: 'answer', id: 7, choice: 'no', text: 'This is a test that only looks: go on without that step.' }]);
  d = await get('?run=test');
  expect([d.run.test, d.run.going, d.run.lanes.map((l) => l.name)]).toEqual([true, true, ['The chat’s model', 'where it is']]);
  d = await post({ test: 'stop' }, '?run=test');
  expect([d.test.going, d.test.why, started[0].killed]).toEqual([false, 'stopped by you', true]);
  // a test that ends by itself; and one whose model could not be reached says why
  await post({ test: 'start' }, '?run=test');
  started[1].say({ t: 'end', reason: 'error', final: 'the remote model did not answer' });
  d = await get('?run=test');
  expect([d.test.going, d.test.error]).toEqual([false, 'the remote model did not answer']);
  places.stop();
});
