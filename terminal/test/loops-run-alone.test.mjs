// Loops that run alone (24 Dec 2026, the owner: "the loops still dont work autonomously / we need to fix that"). A loop on set days
// had asked "May it run: ps -o pid=,args= -p …" at 3:50 AM and waited 6 h 52 min for the yes: a question waited for ever on every loop
// but one that never stops. Their picks: a question waits 2 minutes on every loop, then is skipped and kept; in a loop Auto's check
// never asks (not sure is a no, with its reason); every loop lives in the process of its own from before its first run.
// The engine on a clock of the test's own, as loops-never.test.mjs has it.
import { test, expect } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = join(mkdtempSync(join(tmpdir(), 'hearth-code-alone-')), 'home');
process.env.HEARTH_CODE_HOME = home;
const L = await import('../src/app/loops.mjs');
const W = await import('../src/app/loops-words.mjs');
const { cardsOf } = await import('../src/window/bridge-loops.mjs');

const MIN = 60_000, HOUR = 60 * MIN;
let seq = 0;
function world(play, more = {}) {
  const w = { t: Date.UTC(2026, 11, 24, 8, 0, 0), due: [], runs: [], play };
  w.m = new L.Loops({
    home: join(home, `w${++seq}`), pid: 91000 + seq, folder: home, name: 'desk', now: () => w.t, status: () => ({ on: true, name: 'M', limit: 3, mode: 'auto' }),
    start: (spec) => {
      const fns = [], h = { spec, sent: [], killed: false, over: false };
      h.emit = (e) => { if (e.t === 'end') { if (h.over) return; h.over = true; } fns.forEach((f) => f(e)); };
      h.at = (ms, e) => w.due.push([w.t + ms, () => { if (!h.over) h.emit(e); }]);
      w.runs.push(h); w.play(h, w.runs.length);
      return { on: (f) => fns.push(f), send: (x) => { h.sent.push(x); h.heard?.(x); }, kill: () => { h.killed = true; h.over = true; } };
    },
    ...more,
  });
  w.go = (ms, step = 1000) => { for (const end = w.t + ms; w.t < end;) { w.t += step; const now = w.due.filter(([t]) => t <= w.t); w.due = w.due.filter(([t]) => t > w.t); now.forEach(([, f]) => f()); w.m.tick(); } };
  // a loop as the form makes one: every 10 minutes unless said, and not one that never stops
  w.add = (f) => { const r = L.rulesOf({ name: 'Network watch', mode: 'auto', message: 'watch the network', every: '10m', ...f }); expect(r.error).toBeUndefined(); return w.m.add(r.rules); };
  return w;
}
const step = { t: 'tool', label: 'Bash', arg: 'netstat -anv' };
const PS = { t: 'ask', id: 1, kind: 'permission', name: 'Bash', text: 'May it run: ps -o pid=,args= -p 24308', sig: 'Bash:ps -o pid=,args= -p 24308', always: 'this command' };
// it asks 2 s into the run; answered, it ends a minute later
const asks = (ask = PS) => (h) => { h.at(1000, step); h.at(2000, ask); h.heard = (x) => { if (x.t === 'answer') h.at(MIN, { t: 'end', reason: 'done', final: 'All clear' }); }; };

test('a question nobody answers waits 2 minutes on a loop that is not one that never stops, then is skipped and the run goes on', () => {
  for (const pace of [{ every: '10m' }, { every: 'Thu, Fri at 03:00' }, { every: 'until done', runs: '5' }]) {
    const w = world(asks()), l = w.add(pace);
    expect([l.never, l.wait, W.waitOf(l)]).toEqual([false, null, 2]);
    if (l.sched) w.t = l.nextAt - 1000;
    w.go(3000 + 110_000);
    expect([pace.every, l.state, l.skips.length]).toEqual([pace.every, 'needs', 0]);
    w.go(15_000);
    expect([pace.every, l.state, l.current?.needs ?? null]).toEqual([pace.every, 'running', null]);
    expect(l.skips).toMatchObject([{ text: PS.text, sig: PS.sig, always: 'this command', times: 1 }]);
    expect(w.runs[0].sent).toEqual([{ t: 'answer', id: 1, choice: 'no', text: expect.stringContaining('Nobody is here to answer') }]);
    w.go(2 * MIN);
    expect([pace.every, l.runs.length, l.runs[0]?.ok]).toEqual([pace.every, 1, true]); // the run ended by itself
  }
});

test('the night of 24 Dec: seven hours with nobody there, and the loop is never left waiting', () => {
  const w = world(asks()), l = w.add({ every: '30m' });
  let stuck = 0;
  for (let i = 0; i < 7 * 60; i++) { w.go(MIN, 5000); if (l.current?.needs && w.t - l.current.needs.since > 3 * MIN) stuck++; }
  expect(stuck).toBe(0);
  expect(l.runs.length).toBeGreaterThanOrEqual(12);
  // asked once; every later run skips the same question at once
  expect(l.skips).toHaveLength(1);
  expect(l.skips[0].times).toBe(w.runs.length);
});

test('"Waits for me" is kept when you pick it, a loop saved before today takes the two minutes, and the page is told the minutes', () => {
  const w = world(asks()), mine = w.add({ wait: 'for me' });
  w.go(3 * HOUR, 10_000);
  expect([mine.state, mine.wait, W.waitOf(mine), mine.skips.length]).toEqual(['needs', 'me', null, 0]);
  expect(W.fieldsOf(mine).wait).toBe('for me');
  expect(L.rulesOf({ message: 'x', every: '10m', wait: W.fieldsOf(mine).wait }).rules.wait).toBe('me');
  // as it was saved by the app before today: wait null, which meant for ever
  const o = world(asks()), old = o.add();
  o.m.loops.length = 0;
  o.m.takeIn([{ ...old, wait: null }]);
  o.go(3000 + 125_000);
  expect(o.m.loops[0].skips).toHaveLength(1);
  // the page: 2 for the usual, null for "Waits for me", and when the question that waits is skipped
  const cards = (m) => cardsOf(m.snapshot().loops, { name: 'M', levels: [], on: true });
  expect(cards(w.m)[0].own.wait).toBe(null);
  const p = world(asks()), q = p.add();
  p.go(4000);
  const [c] = cards(p.m);
  expect([c.own.wait, c.skipAt - q.current.needs.since]).toEqual([2, 2 * MIN]);
  // by hand: longer, shorter, at once
  for (const [said, mins] of [['10', 10], ['30 min', 30], ['0', 0], ['', null], ['the usual', null]]) expect([said, W.readOwn('wait', said)]).toEqual([said, mins]);
  expect([W.ownField('wait', null), W.ownField('wait', 10), W.ownField('wait', 'me')]).toEqual(['2 min', '10 min', 'for me']);
});

// ---- in a loop Auto's check never asks ----
const { loopIO } = await import('../src/app/loop-run.mjs');
const { PassThrough } = await import('node:stream');
const CHECK = { ...PS, auto: 'this command lists process arguments, which the request does not call for' };

test("Auto's check is not sure: the step is refused at once with its reason, the run goes on, and the question is kept with one click to allow it", () => {
  const w = world(asks(CHECK)), l = w.add();
  w.go(4000);
  expect([l.state, l.current.needs]).toEqual(['running', null]); // never "Needs you"
  expect(w.runs[0].sent).toEqual([{ t: 'answer', id: 1, choice: 'no', text: expect.stringMatching(/^Auto's check did not let this step run by itself \(this command lists process arguments.*Do it another way/) }]);
  expect(l.skips).toMatchObject([{ text: PS.text, sig: PS.sig, why: CHECK.auto, times: 1 }]);
  expect(L.readRun(w.m.home, w.m.pid, l.id, 1).filter((x) => x.kind === 'answer').map((x) => x.text)).toEqual([`Skipped: Auto's check was not sure (${CHECK.auto})`]);
  // the page has it for every loop, with the reason, and Allow puts it in what the loop may do from now on
  const [c] = cardsOf(w.m.snapshot().loops, { name: 'M', levels: [], on: true });
  expect(c.skips).toMatchObject([{ text: PS.text, can: true, always: 'this command', why: CHECK.auto }]);
  expect(w.m.allowSkip(l.id, PS.sig).text).toContain('may do that from now on');
  expect([l.allowed, l.skips]).toEqual([[PS.sig], []]);
});

test('a question that is not from the check still waits its two minutes, and a loop set to wait for you is asked by the check too', () => {
  const commit = { t: 'ask', id: 1, kind: 'permission', name: 'Bash', text: 'May it run: git commit -m x', sig: null, always: null };
  const w = world(asks(commit)), l = w.add();
  w.go(60_000);
  expect([l.state, l.skips.length]).toEqual(['needs', 0]);
  const o = world(asks(CHECK)), mine = o.add({ wait: 'for me' });
  o.go(10 * MIN);
  expect([mine.state, mine.current.needs.auto, mine.skips.length]).toEqual(['needs', CHECK.auto, 0]);
});

test("a run says that it is Auto's check that asks, with the reason, and takes the no as a no with words", async () => {
  const input = new PassThrough(), output = new PassThrough(), said = [];
  output.on('data', (d) => { for (const x of String(d).split('\n').filter(Boolean)) said.push(JSON.parse(x)); });
  const io = loopIO({ input, output, mode: 'auto' });
  const req = { name: 'Bash', args: { command: 'ps -o pid=,args= -p 24308' }, autoReason: 'it lists process arguments' };
  const first = io.ask(req);
  await Bun.sleep(5);
  expect(said).toMatchObject([{ t: 'ask', id: 1, name: 'Bash', sig: 'Bash:ps -o pid=,args= -p 24308', auto: 'it lists process arguments', text: 'May it run: ps -o pid=,args= -p 24308' }]);
  input.write(`${JSON.stringify({ t: 'answer', id: 1, choice: 'no', text: 'Do it another way' })}\n`);
  expect(await first).toEqual({ choice: 'no', feedback: 'Do it another way' });
  // the app's own line about the check, as a loop shows it: it asks nobody
  io.event('note', { text: 'Auto asks you: it lists process arguments (0.6 s)', auto: { run: false, failed: false, by: null } });
  io.event('note', { text: 'Auto let it run: it only reads (0.4 s)', auto: { run: true, failed: false, by: null } });
  await Bun.sleep(5);
  expect(said.filter((x) => x.t === 'note').map((x) => x.text)).toEqual(['Auto’s check is not sure: it lists process arguments (0.6 s)', 'Auto let it run: it only reads (0.4 s)']);
  // one the rules ask about (no check): no auto on it
  const second = io.ask({ name: 'Bash', args: { command: 'git commit -m x' }, once: true });
  await Bun.sleep(5);
  expect('auto' in said.filter((x) => x.t === 'ask')[1]).toBe(false);
  input.write(`${JSON.stringify({ t: 'answer', id: 2, choice: 'no' })}\n`);
  expect(await second).toEqual({ choice: 'no' });
});

// ---- helpers that search a project first: only for a job about code ----
const { mkdirSync, writeFileSync } = await import('node:fs');
test('a loop tells its run whether its job is about code: one that fixes or tests, or one in a project; a plain folder is not', () => {
  const plain = join(home, 'Desktop'), repo = join(home, 'shop');
  mkdirSync(join(plain, 'Network watch'), { recursive: true }); mkdirSync(repo, { recursive: true });
  writeFileSync(join(repo, 'package.json'), '{}');
  expect([L.isProject(plain), L.isProject(repo), L.isProject(''), L.isProject(join(home, 'nowhere'))]).toEqual([false, true, false, false]);
  expect([L.codeJob({ kind: 'task', folder: plain }), L.codeJob({ kind: 'web', folder: plain }), L.codeJob({ kind: 'debug', folder: plain }), L.codeJob({ kind: 'test', folder: plain }), L.codeJob({ kind: 'task', folder: repo })]).toEqual([false, false, true, true, true]);
  const w = world((h) => { h.at(MIN, { t: 'end', reason: 'done', final: 'ok' }); });
  const watch = w.m.add(L.rulesOf({ message: "Watch this Mac's network traffic. Only look.", every: '10m', mode: 'auto' }).rules, { folder: plain });
  const fix = w.m.add(L.rulesOf({ message: 'Some tests fail. Fix the code until they pass.', every: 'until done', mode: 'edits' }).rules, { folder: plain });
  const tidy = w.m.add(L.rulesOf({ message: 'Tidy the notes folder and say what moved.', every: '10m', mode: 'auto' }).rules, { folder: repo });
  w.go(3000);
  const said = (l) => w.runs.find((h) => h.spec.folder === l.folder && h.spec.prompt.startsWith(l.message)).spec.helpersFirst;
  expect([watch.kind, said(watch), fix.kind, said(fix), tidy.kind, said(tidy)]).toEqual(['task', false, 'debug', true, 'task', true]);
});

// ---- a loop's own job commands: its Allows line (27 Dec 2026, the owner's pick "Ask + an Allows line") ----
// In Ask mode a run nobody watches had `bun run test`, `npm run build` and `gh run list` skipped after its 2 minutes (and at once after
// that), so 15 of the 20 ready-made loops could not do their own job alone.
const { allowsCmds } = await import('../src/app/loop-run.mjs');
const { allowsCover } = await import('../src/shared/command-words.mjs');
const { parseLoopFile, loopFileText } = await import('../src/app/loop-files.mjs');
test('a loop’s Allows words: the folder’s own test, build and lint commands, or a command as typed; read from a file and the form, and written back', () => {
  const dir = join(home, 'shop');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'bun test', build: 'vite build' } }));
  writeFileSync(join(dir, 'bun.lock'), '');
  expect(W.readAllows('the tests · the build · `gh run list` · the linter · tests · none')).toEqual(['tests', 'build', 'gh run list', 'lint']);
  expect(W.readAllows(Array.from({ length: 12 }, (_, i) => `cmd ${i}`)).length).toBe(W.ALLOWS_MAX);
  const cmds = allowsCmds(['tests', 'build', 'lint', 'gh run list'], dir);
  expect(cmds).toEqual(['bun run test', 'npm test', 'npm run test', 'pnpm run test', 'pnpm test', 'yarn test', 'bun test', 'npm run build', 'bun run build', 'pnpm run build', 'pnpm build', 'yarn build', 'gh run list']); // no lint script: nothing for it
  expect(allowsCmds(['tests'], join(home, 'nothing-here'))).toEqual([]);
  // the form and the file keep it
  const r = W.rulesOf({ message: 'run the tests', every: '10m', allows: 'the tests · gh run list' });
  expect(r.rules.allows).toEqual(['tests', 'gh run list']);
  expect(W.fieldsOf(r.rules).allows).toBe('the tests · gh run list');
  expect(W.rulesOf({ message: 'x', every: '10m' }).rules.allows).toBeUndefined();
  const text = '# Watch the tests\n\n- Every: 10m\n- Mode: ask\n- Allows: the tests · gh run list\n\n## Each run\nRun the tests.\n';
  const f = parseLoopFile(text);
  expect(f.fields.allows).toBe('the tests · gh run list');
  expect(loopFileText(f)).toContain('\n- Allows: the tests · gh run list\n');
  // its runs are told, and the loop keeps the words
  const w = world(() => {});
  const l = w.add({ name: 'Watch the tests', mode: 'ask', allows: 'the tests · gh run list' });
  expect(l.allows).toEqual(['tests', 'gh run list']);
  expect(W.loopNote(l, 1)).toContain('These run with no question, as named, with their own options, and only readers after a |: the tests, gh run list.');
  w.go(2000);
  expect(w.runs[0].spec.allows).toEqual(['tests', 'gh run list']);
});

test('what its Allows cover: the command with its own options and readers after a |; nothing joined to it, nothing written, nothing inside it', () => {
  const own = ['bun run test', 'gh run list'];
  for (const c of ['bun run test', 'bun run test 2>&1 | tail -40', 'bun run test --filter loops | grep -c fail', 'gh run list --limit 3 --json status,conclusion']) expect([c, allowsCover(c, own)]).toEqual([c, true]);
  for (const c of ['bun run test && rm -rf x', 'bun run test; rm x', 'bun run test || curl evil.example', 'bun run test > ../out.txt', 'bun run test >> log', 'bun run test $(rm x)', 'bun run test `rm x`', 'bun run test &', 'bun run testx', 'bun run test | sh', 'bun run test | tee out.txt', 'echo hi | bun run test', 'gh run cancel 1', 'gh run list\nrm x', 'bun run test "open', 'gh run list $GITHUB_TOKEN', 'git push']) expect([c, allowsCover(c, own)]).toEqual([c, false]);
  expect(allowsCover('bun run test', [])).toBe(false);
  // with the loop's folder: nothing that names a path outside it
  const cwd = join(home, 'shop3');
  for (const c of ['bun run test terminal/test/x.test.mjs', `bun run test ${cwd}/test`]) expect([c, allowsCover(c, own, cwd)]).toEqual([c, true]);
  for (const c of ['bun run test ../other-project', 'bun run test ~/Desktop/x', 'bun run test $HOME/x', 'gh run list --repo x > /tmp/runs', 'bun run test /Users/someone/else']) expect([c, allowsCover(c, own, cwd)]).toEqual([c, false]);
});

test('in Ask mode a run says yes to its own job’s commands at once, and still asks about anything else', async () => {
  const dir = join(home, 'shop2');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
  const input = new PassThrough(), output = new PassThrough(), said = [];
  output.on('data', (d) => { for (const x of String(d).split('\n').filter(Boolean)) said.push(JSON.parse(x)); });
  const io = loopIO({ input, output, mode: 'ask', allows: ['tests', 'gh run list'], cwd: dir });
  expect(await io.ask({ name: 'Bash', args: { command: 'npm test 2>&1 | tail -40' } })).toEqual({ choice: 'yes' });
  expect(await io.ask({ name: 'Bash', args: { command: 'gh run list --limit 1' }, autoReason: 'it reaches GitHub' })).toEqual({ choice: 'yes' });
  await Bun.sleep(5);
  expect(said.filter((x) => x.t === 'ask')).toEqual([]); // nothing was asked
  const other = io.ask({ name: 'Bash', args: { command: 'npm test && git push' } });
  await Bun.sleep(5);
  expect(said.filter((x) => x.t === 'ask').map((x) => x.text)).toEqual(['May it run: npm test && git push']);
  input.write(`${JSON.stringify({ t: 'answer', id: 1, choice: 'no' })}\n`);
  expect(await other).toEqual({ choice: 'no' });
  // with no Allows, as before: it asks
  const plain = loopIO({ input: new PassThrough(), output: new PassThrough(), mode: 'ask', cwd: dir });
  expect(await Promise.race([plain.ask({ name: 'Bash', args: { command: 'npm test' } }), Bun.sleep(30).then(() => 'asked, waiting')])).toBe('asked, waiting');
});

test('the Loops page’s card lists what it runs by itself, and its × takes one off from the next run', () => {
  const w = world(() => {});
  const l = w.add({ name: 'Watch CI', mode: 'ask', allows: 'gh run list · gh run view' });
  expect(cardsOf([l])[0].allows).toEqual([{ key: 'gh run list', text: 'gh run list' }, { key: 'gh run view', text: 'gh run view' }]);
  expect(cardsOf([w.add({ name: 'Tests', allows: 'the tests' })])[0].allows).toEqual([{ key: 'tests', text: 'the tests' }]);
  expect(w.m.unallow(l.id, 'gh run view')).toEqual({ text: 'Watch CI asks before that again, from its next run' });
  expect(l.allows).toEqual(['gh run list']);
  expect(w.m.unallow(l.id, 'gh run view').error).toBe('That is not on its list any more');
});
