// The loop that watches hearth's Code Factory, and what came with it (21 Dec 2026): the app's own look at the factory
// (factory-look.mjs), the card's buttons (loops.mjs direct), loops that go on after their window closed (loops-keeper.mjs), a
// button on a loop of another window (places.mjs actElsewhere) and the model's Loop tool (tools/loop.mjs).
import { test, expect } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'hearth-code-factory-'));
process.env.HEARTH_CODE_HOME = join(root, 'home');
process.env.HEARTH_CODE_LOOP_MIN_SECS = '60';
const F = await import('../src/app/factory-look.mjs');
const L = await import('../src/app/loops.mjs');
const W = await import('../src/app/loops-words.mjs');
const { parseLoopFile, loopFileText, libraryOf } = await import('../src/app/loop-files.mjs');
const { cardsOf, loopStart, loopAdopt } = await import('../src/window/bridge-loops.mjs');
const { loopsElsewhere, actElsewhere } = await import('../src/window/places.mjs');
const { handOffLoops, runKeeper, backgroundNow } = await import('../src/app/loops-keeper.mjs');
const { loopDoor, factoryAsk, factoryChange } = await import('../src/app/loop-door.mjs');
const { loopTool } = await import('../src/tools/loop.mjs');
const { loopIO } = await import('../src/app/loop-run.mjs');
const { decide } = await import('../src/agent/permissions.mjs');
const { toolDefs } = await import('../src/agent/tools-defs.mjs');

// ---- a pretend factory behind a pretend MCP hub, answering as hearth's tools do -----------------------------------
const list = (o = {}) => ['tests', 'web', 'phone', 'practice'].map((c) => ({ context: `change / ${c} (pull_request)`, state: o[c] ?? 'success' }));
function factory({ ready = [], not = [], one = {}, deploys = [], tools = ['factory_status', 'pull_request_status', 'list_deploys', 'get_ready', 'fix_pull_request'], name = 'hearth-factory' } = {}) {
  const f = { ready, not, one, deploys, calls: [], answers: {} };
  f.hub = {
    ready: async () => [], status: () => [], connected: () => [{ cfg: { name: 'gitea' }, tools: [{ name: 'list_pulls' }] }, { cfg: { name }, tools: tools.map((t) => ({ name: t })) }],
    async call(server, tool, args) {
      f.calls.push([server, tool, args]);
      if (f.answers[tool]) return f.answers[tool](args);
      if (tool === 'factory_status') return { structuredContent: { ready: f.ready, not_ready: f.not, getting_ready: [] } };
      if (tool === 'list_deploys') return { content: [{ type: 'text', text: JSON.stringify({ deploys: f.deploys }) }] };
      if (tool === 'pull_request_status') return { structuredContent: { number: args.number, title: `t${args.number}`, state: 'open', url: `https://git.example/pulls/${args.number}`, head: 'aaaaaaaaaaaaaaaa', shipping: false, checkList: list(), ...f.one[args.number] } };
      return { structuredContent: { ok: true } };
    },
  };
  return f;
}
const at = () => 1_800_000_000_000;

test('what to watch, as the file and the chat say it', () => {
  expect(F.readWatch('all open · ready')).toEqual({ numbers: null, goal: 'ready' });
  expect(F.readWatch('#2562, 2563 2562 · shipped')).toEqual({ numbers: [2562, 2563], goal: 'shipped' });
  expect(F.watchWords(F.readWatch('2562 · shipped'))).toBe('#2562 · until shipped');
});

test('a look: the counts, four checks each, why, and what failed, all from the factory and never from a model', async () => {
  const f = factory({
    ready: [{ pr: 1, title: 'One' }],
    not: [{ pr: 2, title: 'Two', why: ['tests pending', 'phone pending'] }, { pr: 3, title: 'Three', why: ['tests failure'] }, { pr: 4, title: 'Four', why: ['clashes with graphite-ui'] }, { pr: 5, title: 'Five', why: ['tests pending'] }],
    one: {
      1: { checkList: list({ practice: 'pending' }) }, 2: { checkList: list({ tests: 'pending', phone: 'pending', practice: 'pending' }) },
      3: { checkList: list({ tests: 'failure' }), failed: [{ check: 'tests2', tests: [{ name: 'words are never cut', file: 'textfit.test.mjs' }, { name: 'other' }], log: 'running\nerror: expected 0, got 12\nmore' }] },
      5: { checkList: [...list({ tests: 'pending' }), { context: 'change / tests3 (pull_request)', state: 'failure' }] },
    },
  });
  const look = await F.readFactory(f.hub, 'all open', { now: at });
  expect(look.server).toBe('hearth-factory');
  expect(look.counts).toEqual({ ready: 1, not: 3, ship: 0, failed: 1, shipped: 0 });
  const by = Object.fromEntries(look.prs.map((p) => [p.n, p]));
  expect(by[1]).toMatchObject({ state: 'ready', checks: { tests: 'ok', web: 'ok', phone: 'ok', practice: 'run' }, url: 'https://git.example/pulls/1' });
  expect(by[2]).toMatchObject({ state: 'wait', why: '2 checks waiting' });
  expect(by[3]).toMatchObject({ state: 'failed', why: 'tests failed', fail: { test: 'words are never cut', file: 'textfit.test.mjs', line: 'error: expected 0, got 12', more: 1 } });
  expect(by[4]).toMatchObject({ state: 'held', why: 'clashes with the main branch' });
  // a part that failed while the rest still run is not a failure yet
  expect(by[5]).toMatchObject({ state: 'wait', why: 'tests part 3 failed, rest running' });
  // it only read
  expect(new Set(f.calls.map(([, t]) => t))).toEqual(new Set(['factory_status', 'pull_request_status']));
  const note = F.factoryNote(look, { first: true });
  expect(note).toContain('Ready 1 · Not ready 3 · Shipping 0 · Failed 1');
  expect(note).toContain('#3 Three: FAILED. tests failed: words are never cut (textfit.test.mjs). error: expected 0, got 12');
});

test('one that left was shipped when a deploy names it, though a ship closes it; else it was closed', async () => {
  const f = factory({ ready: [{ pr: 9, title: 'Nine' }], one: { 1: { state: 'closed' }, 2: { state: 'closed' } }, deploys: [{ version: '0.8.715', title: 'ship of #1 #7' }] });
  const prev = { prs: [{ n: 1, title: 'One', state: 'ready', checks: {} }, { n: 2, title: 'Two', state: 'wait', checks: {} }], gone: [] };
  const look = await F.readFactory(f.hub, 'all open', { prev, now: at });
  expect(look.gone).toMatchObject([{ n: 1, how: 'shipped', version: '0.8.715' }, { n: 2, how: 'closed', version: null }]);
  expect(F.sinceLook(prev, look).map((s) => `#${s.n} ${s.text}`)).toEqual(['#9 joined, Ready', '#1 shipped in 0.8.715', '#2 was closed']);
  // the one in a deploy is known for good; the closed one is looked at again for a dozen looks, then kept as it is
  let last = look;
  const asked = () => f.calls.filter(([, t, a]) => t === 'pull_request_status' && a.number === 2).length;
  for (let i = 0; i < 12; i++) last = await F.readFactory(f.hub, 'all open', { prev: last, now: at });
  expect([last.gone.map((g) => [g.n, g.how]), asked(), f.calls.filter(([, t, a]) => t === 'pull_request_status' && a.number === 1).length]).toEqual([[[1, 'shipped'], [2, 'closed']], 13, 1]);
  const n = f.calls.length;
  last = await F.readFactory(f.hub, 'all open', { prev: last, now: at });
  expect([last.gone.length, f.calls.slice(n).filter(([, t]) => t === 'list_deploys')]).toEqual([2, []]);
});

// 21 Dec 2026: 0.8.716 took five, and the card said "was closed" for each: a ship closes the ones it carries a few minutes before
// its deploy is listed. hearth says which deploy a closed one went in, before that deploy has its number.
test('the ones a ship carried are shipped, never "closed": at once by hearth\'s word, or when the deploy is listed', async () => {
  const f = factory({ ready: [{ pr: 9, title: 'Nine' }], one: { 1: { state: 'closed', deploy: 'live' }, 2: { state: 'closed', deploy: null }, 3: { state: 'closed' } } });
  const prev = { prs: [1, 2, 3].map((n) => ({ n, title: `t${n}`, state: 'ready', checks: {} })), gone: [] };
  const look = await F.readFactory(f.hub, 'all open', { prev, now: at });
  expect(look.gone.map((g) => [g.n, g.how, g.version])).toEqual([[1, 'shipped', null], [2, 'closed', null], [3, 'closed', null]]);
  expect(look.counts.shipped).toBe(1);
  f.deploys = [{ version: '0.8.716', title: 'ship of #1 #2' }];
  const next = await F.readFactory(f.hub, 'all open', { prev: look, now: at });
  expect(next.gone.map((g) => [g.n, g.how, g.version])).toEqual([[1, 'shipped', '0.8.716'], [2, 'shipped', '0.8.716'], [3, 'closed', null]]);
  expect(F.sinceLook(look, next).map((s) => `#${s.n} ${s.text}`)).toEqual(['#1 is live in 0.8.716', '#2 shipped in 0.8.716']);
  // one that had only lost its place in the list, and went out later
  const lost = { prs: [], gone: [{ n: 4, title: 't4', how: 'open', version: null }] };
  expect((await F.readFactory(f.hub, 'all open', { prev: lost, now: at })).gone).toMatchObject([{ n: 4, how: 'open' }]);
  f.deploys = [{ version: '0.8.717', title: 'ship of #4' }];
  const out = await F.readFactory(f.hub, 'all open', { prev: lost, now: at });
  expect(F.sinceLook(lost, out).map((s) => `#${s.n} ${s.text}`)).toContain('#4 shipped in 0.8.717');
});

test('one still open is never gone: in the ship it is a row, and a list that lost most of them is no look at all', async () => {
  const prev = { prs: [1, 2, 3, 4].map((n) => ({ n, title: `t${n}`, state: 'ready', checks: {} })), gone: [] };
  // the ship took #1: it is out of the list, open, and shipping
  const f = factory({ ready: [{ pr: 2, title: 'Two' }, { pr: 3, title: 'Three' }], one: { 1: { shipping: true } } });
  const look = await F.readFactory(f.hub, 'all open', { prev, now: at });
  expect(look.prs.find((p) => p.n === 1)).toMatchObject({ state: 'ship', why: 'in the ship now' });
  // #4 is open but not in the list (its label went, say): said as that, never as shipped
  expect(look.gone).toMatchObject([{ n: 4, how: 'open' }]);
  expect(F.sinceLook(prev, look).find((s) => s.n === 4).text).toBe('is not in the factory now, though it is still open');
  expect(F.factoryNote(look, { since: [] })).toContain('#4 t4: still open, not in the factory now (not shipped)');
  // 21 Dec 2026: three old ones and none of the open ones
  const wrong = await F.readFactory(factory({ ready: [{ pr: 90, title: 'old' }] }).hub, 'all open', { prev, now: at });
  expect(wrong.error).toBe("the factory's list is out of step: #1 #2 #3 #4 are open but not in it");
  expect((await F.readFactory(factory({ ready: [{ pr: 90, title: 'old' }] }).hub, '1, 2 · shipped', { now: at })).error).toContain('out of step');
});

test('what changed between two looks, a line each; nothing is nothing', () => {
  const pr = (n, state, checks, more = {}) => ({ n, title: `t${n}`, state, why: state, checks: { tests: 'run', web: 'run', phone: 'run', practice: 'run', ...checks }, head: 'a', ...more });
  const was = { prs: [pr(1, 'wait', { web: 'ok' }), pr(2, 'wait', {}), pr(3, 'failed', { tests: 'bad' }), pr(4, 'wait', {})], gone: [] };
  const now = { prs: [pr(1, 'ready', { tests: 'ok', web: 'ok', phone: 'ok' }), pr(2, 'failed', { tests: 'bad' }, { fail: { test: 'a test' } }), pr(3, 'wait', {}, { head: 'b' }), pr(4, 'wait', { web: 'ok' })], gone: [] };
  expect(F.sinceLook(was, now).map((s) => `#${s.n} ${s.text}`)).toEqual(['#1 became Ready (tests and phone passed)', '#2 tests failed: a test', '#3 has a new commit: its checks run again', '#4 web passed']);
  expect(F.sinceLook(now, now)).toEqual([]);
  expect(F.sinceLook(null, now)).toEqual([]);
});

test('done is the factory\'s word: Ready for the ones named, or shipped when that is the goal', () => {
  const p = (n, state) => ({ n, state });
  expect(F.doneOf({ watch: [1, 2], goal: 'ready', prs: [p(1, 'ready')], gone: [{ n: 2, how: 'shipped' }] })).toBe(true);
  expect(F.doneOf({ watch: [1], goal: 'shipped', prs: [p(1, 'ready')], gone: [] })).toBe(false);
  expect(F.doneOf({ watch: null, goal: 'ready', prs: [], gone: [] })).toBe(false);
  expect(F.doneOf({ watch: null, goal: 'ready', prs: [p(1, 'ready'), p(2, 'wait')], gone: [] })).toBe(false);
});

test('no factory tools, or an answer it does not know, is said in words', async () => {
  expect((await F.readFactory(factory({ tools: ['x'] }).hub, 'all open')).error).toMatch(/none of your MCP servers/);
  const f = factory(); f.answers.factory_status = () => ({ isError: true, content: [{ type: 'text', text: 'Operators only.' }] });
  expect((await F.readFactory(f.hub, 'all open')).error).toBe('Operators only.');
  expect(F.factoryNote({ error: 'Operators only.' })).toContain('could not read the factory just now: Operators only.');
});

test('a button does one thing to one number: Fix it, Rerun once; what the factory left out is said', async () => {
  const f = factory();
  f.answers.get_ready = ({ numbers }) => ({ structuredContent: numbers[0] === 3 ? { asked: [{ pr: 3 }] } : { asked: [], skipped: [{ pr: numbers[0], why: 'failed twice on this commit' }] } });
  expect(await F.directFactory(f.hub, { what: 'fix', n: 3, about: 'tests failed' })).toMatchObject({ ok: true, card: 'Sent #3 to hearth to fix' });
  expect(await F.directFactory(f.hub, { what: 'rerun', n: 3 })).toMatchObject({ ok: true });
  expect(await F.directFactory(f.hub, { what: 'rerun', n: 4 })).toMatchObject({ ok: false, card: '#4 was not run again: failed twice on this commit' });
  expect(await F.directFactory(f.hub, { what: 'merge', n: 4 })).toMatchObject({ ok: false });
  expect(f.calls).toEqual([['hearth-factory', 'fix_pull_request', { number: 3, what: 'tests failed' }], ['hearth-factory', 'get_ready', { numbers: [3] }], ['hearth-factory', 'get_ready', { numbers: [4] }]]);
});

// ---- the loop itself ----------------------------------------------------------------------------------------------
let seq = 0;
function windowIn({ status = {}, home = join(root, `w${++seq}`), pid = process.pid, handOff = null } = {}) {
  const clock = { t: Date.now() }, runs = [];
  const m = new L.Loops({ home, pid, folder: root, name: 'demo', now: () => clock.t, status: () => ({ on: true, name: 'M', where: 'its service', limit: 3, mode: 'ask', ...status }), spend: () => 1, handOff,
    start: (spec) => { const fns = []; const r = { spec, sent: [], killed: 0, emit: (ev) => fns.forEach((fn) => fn(ev)) }; runs.push(r); return { on: (fn) => fns.push(fn), send: (x) => r.sent.push(x), kill: () => { r.killed++; } }; } });
  return { m, runs, clock, home, go(ms = 2000) { clock.t += ms; m.tick(); } };
}
const FILE = readFileSync(join(import.meta.dir, '../rules/loops/watch-the-factory.md'), 'utf8');
const rulesFor = (check) => W.rulesOf({ ...parseLoopFile(FILE).fields, check, message: parseLoopFile(FILE).message, name: 'Watch the factory' }).rules;
const look = (state, more = {}) => ({ at: 1, secs: 1, watch: null, goal: 'ready', server: 'hearth-factory', prs: [{ n: 7, title: 'Seven', state, why: state === 'failed' ? 'tests failed' : state, checks: { tests: state === 'failed' ? 'bad' : 'ok', web: 'ok', phone: 'ok', practice: 'ok' }, head: 'h1', url: 'https://git.example/pulls/7', ...(state === 'failed' ? { fail: { check: 'tests2', test: 'a test', file: 'a.test.mjs', line: 'expected 1', more: 0 } } : {}), ...more }], gone: [], counts: { ready: 0, not: 0, ship: 0, failed: state === 'failed' ? 1 : 0, shipped: 0 }, done: state === 'ready' });

test('its file reads back, with its blanks in the check, and takes the factory card', () => {
  const f = parseLoopFile(FILE);
  expect(f.fields).toMatchObject({ every: '5m', stopAt: '4h', card: 'factory', check: 'factory: {numbers} · {goal}' });
  expect(f.fills).toEqual([{ key: 'numbers', value: 'all open' }, { key: 'goal', value: 'ready' }]);
  expect(parseLoopFile(loopFileText(f))).toEqual(f);
  const r = rulesFor('factory: 7 · shipped');
  expect(r.check).toEqual({ factory: '7 · shipped' });
  expect(W.readCheck(W.checkWords(r.check))).toEqual(r.check);
  expect(W.cardOf(r)).toBe('factory');
});

test('each loop has the card that fits, or the one named; the factory card only with a factory', () => {
  expect(['test', 'debug', 'task', 'web'].map((kind) => W.cardOf({ kind }))).toEqual(['tests', 'fixing', 'report', 'report']);
  expect(W.cardOf({ kind: 'web', check: { page: 'x.html' } })).toBe('page');
  expect(W.cardOf({ kind: 'task', card: 'pr' })).toBe('pr');
  expect(W.cardOf({ kind: 'task', card: 'factory' })).toBe('report');
  const lib = libraryOf({ home: join(root, 'none') });
  expect(lib.find((l) => l.name === 'Watch a pull request').fields.card).toBe('pr');
});

test('red: it needs you, changes nothing by itself, and Fix it goes with a run now, once', () => {
  const w = windowIn();
  const l = w.m.add(rulesFor('factory: all open · ready'));
  w.go();
  expect(w.runs[0].spec.check).toEqual({ factory: 'all open · ready', prev: null, direct: null, told: false });
  w.runs[0].emit({ t: 'factory', when: 'start' });
  w.runs[0].emit({ t: 'factory', when: 'look', look: look('failed'), since: [] });
  w.runs[0].emit({ t: 'end', reason: 'done', final: 'No change\nLOOP DONE', secs: 1, steps: 1 });
  // the model's LOOP DONE does not end it: only the factory does
  expect(l.state).toBe('waiting');
  expect(w.m.reds).toEqual([l]);
  const c = cardsOf(w.m.loops, { on: true })[0];
  expect(c).toMatchObject({ state: 'needs', card: 'factory', factory: { counts: { failed: 1 }, reds: [{ n: 7, test: 'a test', line: 'expected 1' }] } });
  expect(w.m.apply({ op: 'direct', id: l.id, what: 'fix', n: 8 })).toMatchObject({ warn: true });
  expect(w.runs.length).toBe(1);
  expect(w.m.apply({ op: 'direct', id: l.id, what: 'fix', n: 7 })).toMatch(/Sending #7/);
  expect(w.runs.length).toBe(2);
  expect(w.runs[1].spec.check).toMatchObject({ direct: { what: 'fix', n: 7, about: 'tests2 failed · a test · a.test.mjs · expected 1' }, prev: { prs: [{ n: 7 }] } });
  expect(w.m.reds).toEqual([]);
  // it did not go through: it waits for you again
  w.runs[1].emit({ t: 'factory', when: 'look', look: look('failed'), since: [], did: { ok: false, n: 7, what: 'fix', card: '#7: not done' } });
  expect(w.m.reds).toEqual([l]);
  w.runs[1].emit({ t: 'end', reason: 'done', final: 'ok', secs: 1, steps: 1 });
  expect(w.m.apply({ op: 'direct', id: l.id, what: 'leave', n: 7 })).toMatch(/left as it is/);
  expect(w.m.reds).toEqual([]);
  // nothing was sent again with the next look, and a new commit that fails asks again
  w.go(301_000);
  expect(w.runs[2].spec.check.direct).toBeNull();
  w.runs[2].emit({ t: 'factory', when: 'look', look: look('failed', { head: 'h2' }), since: [] });
  expect(w.m.reds).toEqual([l]);
});

test('your own words go to the next run as a note, now; and it ends when the factory says so', () => {
  const w = windowIn();
  const l = w.m.add(rulesFor('factory: all open · ready'));
  w.go();
  w.runs[0].emit({ t: 'factory', when: 'look', look: look('failed'), since: [] });
  w.runs[0].emit({ t: 'end', reason: 'done', final: 'x', secs: 1, steps: 1 });
  w.m.apply({ op: 'direct', id: l.id, what: 'words', n: 7, text: 'ask Get ready to update it' });
  expect(w.runs[1].spec.prompt).toContain('(A note from the user for this run: About #7: ask Get ready to update it)');
  expect(w.runs[1].spec.check.told).toBe(true); // a full run, with its tools; a look with nothing to do is one plain answer
  w.runs[1].emit({ t: 'factory', when: 'look', look: look('ready'), since: [{ n: 7, text: 'became Ready', kind: 'ok' }] });
  w.runs[1].emit({ t: 'end', reason: 'done', final: '#7 became Ready', secs: 1, steps: 1 });
  expect(l).toMatchObject({ state: 'done', doneWhy: 'everything it watched is Ready' });
  expect(cardsOf(w.m.loops)[0].factory.log[0]).toMatchObject({ n: 7, text: 'became Ready' });
});

test('its run reads the factory without asking, and anything that changes it still asks', async () => {
  const { PassThrough } = await import('node:stream');
  const input = new PassThrough(), said = [];
  const io = loopIO({ input, output: { write: (s) => said.push(JSON.parse(s)) } });
  const req = (server, tool) => ({ name: 'Mcp', args: { number: 7 }, mcp: { server, tool } });
  io.readsFrom('hearth-factory', F.FACTORY_READS);
  expect(await io.ask(req('hearth-factory', 'pull_request_status'))).toEqual({ choice: 'yes' });
  expect(said).toEqual([]);
  for (const [i, r] of [req('hearth-factory', 'fix_pull_request'), req('other', 'pull_request_status')].entries()) {
    const p = io.ask(r);
    expect(said[i]).toMatchObject({ t: 'ask', text: expect.stringContaining(`May it use ${r.mcp.server}'s ${r.mcp.tool}`) });
    input.write(`${JSON.stringify({ t: 'answer', id: said[i].id, choice: 'no' })}\n`);
    expect(await p).toEqual({ choice: 'no' });
  }
});

test('a look with nothing to do is one plain answer: no tools, no project, and an empty answer is not a good run', async () => {
  const { plainAnswer } = await import('../src/agent/plain.mjs');
  let sent = null;
  const stream = (words) => async function* (a) { sent = a; for (const text of words) yield { type: 'text', text }; yield { type: 'done' }; };
  expect(await plainAnswer({ url: 'http://x', model: {}, prompt: 'the look', stream: stream(['No ', 'change']) })).toMatchObject({ reason: 'done', finalText: 'No change' });
  expect(sent.tools).toEqual([]);
  expect(sent.messages.map((m) => m.role)).toEqual(['system', 'user']);
  expect(sent.messages[1].content).toBe('the look');
  expect(await plainAnswer({ url: 'http://x', model: {}, prompt: 'the look', stream: stream([]) })).toMatchObject({ reason: 'error' });
});

// ---- after the window closes ---------------------------------------------------------------------------------------
test('a window that closes hands its open loops over; they go on with their runs, limits and copies, and end by themselves', async () => {
  const w = windowIn();
  const l = w.m.add({ ...W.rulesOf({ message: 'say hi', every: '1m', runs: '2' }).rules });
  w.go();
  w.runs[0].emit({ t: 'end', reason: 'done', final: 'first', secs: 1, steps: 1, point: 1 });
  w.go(61_000); // run 2 is going as the window closes
  let started = null;
  w.m.handOff = (m) => handOffLoops(m, { name: 'M', where: 'its service', limit: 3, mode: 'ask' }, { self: ['hearth'], env: { PATH: '/bin', HEARTH_CODE_WINDOW_KEY: 'secret', HEARTH_CODE_IN_HOST: 'x' }, start: (cmd, args, o) => { started = { cmd, args, o }; return { on() {}, unref() {} }; } });
  expect(w.m.leave()).toBe(1);
  expect(w.runs[1].killed).toBe(1);
  const [word, handed] = started.args;
  expect([started.cmd, word, started.o.detached, started.o.stdio]).toEqual(['hearth', 'loops-keep', true, 'ignore']);
  expect(Object.keys(started.o.env).filter((k) => /WINDOW|IN_HOST/.test(k))).toEqual([]);
  // the process: its own pid, the same loop, the run that was cut starts over
  const runs = [], clock = { t: w.clock.t };
  const pid = process.pid; // stands in for the keeper's own
  const over = runKeeper(handed, { home: w.home, pid, every: 5, now: () => clock.t, signals: false, start: (spec) => { const fns = []; runs.push({ spec, emit: (ev) => fns.forEach((f) => f(ev)) }); return { on: (f) => fns.push(f), send() {}, kill() {} }; } });
  for (let i = 0; i < 100 && !runs.length; i++) await Bun.sleep(5);
  expect(runs[0].spec.prompt).toContain('Run 2 of a loop');
  expect(runs[0].spec.rewind).toBe(l.session); // Undo still finds the first run's copy
  expect(L.readState(w.home, pid)).toMatchObject({ background: true, name: 'demo', loops: [{ id: l.id, runs: [{ n: 1 }] }] });
  expect(backgroundNow(w.home)).toEqual({ open: 1, needs: 0 });
  const [card] = await loopsElsewhere(w.home);
  expect(card).toMatchObject({ pid, background: true, gone: false, window: 'demo', state: 'work' });
  runs[0].emit({ t: 'end', reason: 'done', final: 'second', secs: 1, steps: 1 });
  expect(await over).toBe(0); // its 2 runs are done, so the process ends
  expect(L.readState(w.home, pid).loops[0]).toMatchObject({ state: 'done', doneWhy: 'ran its 2 runs' });
});

test('no way to the model without the window, or none open: they end with it, as before', () => {
  const w = windowIn({ handOff: null });
  w.m.add(W.rulesOf({ message: 'say hi', every: '1m' }).rules);
  w.m.handOff = (m) => handOffLoops(m, null, { start: () => { throw new Error('nothing starts'); } });
  expect(w.m.leave()).toBe(0);
  expect(existsSync(L.dirOf(w.home, process.pid))).toBe(false);
  expect(handOffLoops(windowIn().m, { name: 'M' }, { start: () => { throw new Error('nothing starts'); } })).toBe(0);
});

// ---- a loop of another window --------------------------------------------------------------------------------------
test('a button on a loop of another window reaches that window, with what it answered', async () => {
  const w = windowIn();
  const l = w.m.add(rulesFor('factory: all open · ready'));
  w.go();
  w.runs[0].emit({ t: 'factory', when: 'look', look: look('failed'), since: [] });
  w.runs[0].emit({ t: 'end', reason: 'done', final: 'x', secs: 1, steps: 1 });
  w.m.tick();
  const beat = setInterval(() => w.m.tick(), 20);
  try {
    expect((await actElsewhere({ pid: process.pid, id: l.id, op: 'direct', what: 'leave', n: 7 }, w.home)).said).toMatch(/#7 left as it is/);
    expect(await actElsewhere({ pid: process.pid, id: l.id, op: 'pause' }, w.home)).toMatchObject({ ok: true, said: 'Watch the factory: paused' });
    for (let i = 0; i < 50 && l.state !== 'paused'; i++) await Bun.sleep(10);
    expect(l.state).toBe('paused');
    expect(await actElsewhere({ pid: process.pid, id: 99, op: 'stop' }, w.home)).toMatchObject({ ok: false });
    expect(await actElsewhere({ pid: process.pid, id: l.id, op: 'rm -rf' }, w.home)).toMatchObject({ ok: false });
    expect(await actElsewhere({ pid: 'x', id: l.id, op: 'stop' }, w.home)).toMatchObject({ ok: false });
  } finally { clearInterval(beat); }
});

test('a background loop whose process is gone stays to read; Start again makes it here, Clear takes it off', async () => {
  const home = join(root, 'gone'), pid = 99_999_999; // no such process
  mkdirSync(L.dirOf(home, pid), { recursive: true });
  const w = windowIn({ home });
  const l = { ...w.m.add(rulesFor('factory: 7 · shipped')), folder: root, state: 'waiting' };
  writeFileSync(join(L.dirOf(home, pid), 'state.json'), JSON.stringify({ v: 1, pid, name: 'demo', background: true, updated: Date.now(), model: { on: true }, loops: [l, { ...l, id: 2 }] }));
  expect(L.listBoards(home).some((s) => s.pid === pid)).toBe(false);
  expect(existsSync(L.dirOf(home, pid))).toBe(true); // kept, though its process is gone
  const cards = (await loopsElsewhere(home)).filter((c) => c.pid === pid);
  expect(cards).toMatchObject([{ gone: true, state: 'stopped' }, { gone: true }]);
  expect(await actElsewhere({ pid, id: 2, op: 'stop' }, home)).toMatchObject({ ok: false });
  expect(await actElsewhere({ pid, id: 2, op: 'clear' }, home)).toMatchObject({ ok: true });
  const said = [];
  loopAdopt({ loopsOf: () => w.m, loopsRef: { current: w.m } }, { pid, id: l.id }, (t) => said.push(t), home);
  expect(said[0]).toMatch(/started again in this window/);
  expect(w.m.loops.at(-1)).toMatchObject({ check: { factory: '7 · shipped' }, state: 'waiting', runs: [] });
  expect(existsSync(L.dirOf(home, pid))).toBe(false);
});

// ---- the page's New loop, and the model's tool ----------------------------------------------------------------------
test('New loop: its card, when it stops, its cap, and kept in your Library', () => {
  const w = windowIn(), said = [];
  loopStart({ loopsOf: () => w.m }, { name: 'My notes', message: 'summarise the notes', every: 1800, mode: 'plan', card: 'report', until: '5 runs', cap: '$1', askFirst: true, keep: true }, (t, warn) => said.push([t, warn]));
  expect(said[0][1]).toBe(false);
  expect(w.m.loops[0]).toMatchObject({ name: 'My notes', every: 1800, mode: 'plan', card: 'report', maxRuns: 5, usdCap: 1, askFirst: true });
  expect(w.m.libraryNow().find((x) => x.from === 'yours')).toMatchObject({ name: 'My notes', fields: { card: 'report', runs: '5' } });
  w.m.apply({ op: 'card', id: 1, card: 'tests' });
  expect(cardsOf(w.m.loops)[0].card).toBe('tests');
});

test('the Loop tool offers a loop and starts it only on your click', async () => {
  const w = windowIn();
  const door = loopDoor(() => w.m);
  const ask = (answer) => { const seen = []; return { seen, askLoop: async (card) => { seen.push(card); return answer; } }; };
  const args = { loop: 'watch the factory', values: { numbers: '2562, 2563', goal: 'shipped' } };
  const no = ask({ no: true });
  expect((await loopTool(args, no, door)).text).toContain('Not now');
  expect(no.seen[0]).toMatchObject({ name: 'Watch the factory', every: 'every 5m', ends: expect.stringContaining('until #2562 #2563 are shipped'), changes: 'It changes nothing by itself' });
  expect((await loopTool(args, ask({ change: 'every 10 minutes' }), door)).text).toContain('every 10 minutes');
  expect(w.m.loops).toEqual([]);
  expect((await loopTool({ ...args, every: '10m' }, ask({ yes: true }), door)).text).toMatch(/^Started\. Loop 1 started/);
  expect(w.m.loops[0]).toMatchObject({ every: 600, check: { factory: '2562, 2563 · shipped' } });
  // what it cannot do is said so the model can put it right
  expect((await loopTool({ loop: 'nope' }, ask({ yes: true }), door)).text).toContain('Watch the factory');
  expect((await loopTool({ loop: 'Watch CI' }, ask({ yes: true }), door)).text).toContain('needs a value for repo');
  expect((await loopTool(args, ask({ yes: true }), null)).text).toContain('/loop');
  expect(w.m.loops.length).toBe(1);
});

test('asked in plain words, the app reads what to watch itself; a question or other work goes to the model', () => {
  const v = (t) => { const a = factoryAsk(t); return a && [a.values.numbers, a.values.goal, a.every ?? null, a.until ?? null]; };
  expect(v('watch the factory until 2562 ships')).toEqual(['2562', 'shipped', null, null]);
  expect(v('monitor the code factory and tell me when #2562 and #2563 are ready, every 10 min')).toEqual(['2562, 2563', 'ready', '10m', null]);
  expect(v('keep an eye on the factory until 6pm')).toEqual(['all open', 'ready', null, '6pm']);
  for (const t of ['how do I watch the factory?', 'what is in the code factory', 'watch the tests', "don't watch the factory", 'fix 2562 in the factory', 'watch the factory\nand then fix the tests', '/loop watch the factory']) expect(factoryAsk(t)).toBeNull();
  const a = factoryAsk('watch the factory until 2562 ships');
  expect(factoryChange(a, 'every 10 minutes')).toMatchObject({ every: '10m', values: { numbers: '2562', goal: 'shipped' } });
  expect(factoryChange(a, '2563 too, no: only 2570')).toMatchObject({ values: { numbers: '2563, 2570' } });
  expect(factoryChange(a, 'all of them until ready')).toMatchObject({ values: { numbers: 'all open', goal: 'ready' } });
  expect(factoryChange(a, 'make it nicer')).toBeNull();
});

test('the tool is offered only where a window lends its loops, and is let through in every mode since it asks', () => {
  expect(toolDefs('app').map((d) => d.name)).not.toContain('Loop');
  const d = toolDefs('app', null, { loops: [{ name: 'Watch the factory', blanks: ['numbers', 'goal'] }] }).find((x) => x.name === 'Loop');
  expect(d.description).toContain('Watch the factory (values: numbers, goal)');
  for (const mode of ['ask', 'edits', 'auto', 'plan', 'bypass']) expect(decide('Loop', {}, { mode }).decision).toBe('allow');
});
