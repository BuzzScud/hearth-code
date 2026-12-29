// The Loop tool from the model's side (tools/loop.mjs): a call goes through the call check (tools-args.mjs parseArgs,
// tools-defs.mjs defOf), the window's loops lent through shared/doors.mjs, the card (agent.mjs askLoop) and the loops
// engine. From 21 to 29 Dec 2026 every Loop call was refused with "There is no tool called Loop" (defOf did not know it;
// 9 of 9 in the saved chats), and no test sent one through the agent. One case per way a call can come: a window
// (the terminal app and the Mac window both lend their loops: App.jsx tickLoops), hearth -p and a helper (no loops
// lent, never offered), App and Model.
import { test, expect, afterEach } from 'bun:test';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A throwaway home before the loops engine is imported (it reads HEARTH_CODE_HOME once, as loops.test.mjs does).
const home = join(mkdtempSync(join(tmpdir(), 'hearth-code-looptool-')), 'home');
process.env.HEARTH_CODE_HOME = home;
process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
process.env.HEARTH_CODE_LOOP_MIN_SECS = '60';
const { Agent } = await import('../src/agent/agent.mjs');
const { systemPrompt } = await import('../src/agent/prompt.mjs');
const { parseArgs, noToolText } = await import('../src/agent/tools-args.mjs');
const { lendLoops } = await import('../src/shared/doors.mjs');
const { loopDoor } = await import('../src/app/loop-door.mjs');
const L = await import('../src/app/loops.mjs');
const { URL_MODEL } = await import('../../models/index.mjs');
const { startFakeServer } = await import('./fake-server.mjs');

// The call from the 29 Dec chat (the screenshot at 3:49 PM), as the model sent it.
const CALL = { message: 'Check the C64 studio distillation: is train_micro_model.py still running, and how far is the log?', every: '30m', until: '2026-12-29 20:00', name: 'Watch the C64 studio distillation' };
// The same with an end the clock can't pass ("until 2026-12-29 20:00" is refused by the loop's own rules once that time has
// gone, which is right); the cases below that start it use this.
const LATER = { ...CALL, until: '2h' };

// A window's loops with pretend runs (window-bridge-loops.test.mjs): nothing really runs, the test sees what started.
let seq = 0;
function windowLoops() {
  const runs = [];
  const m = new L.Loops({
    home: join(home, `w${++seq}`), pid: process.pid, folder: '/tmp/demo', name: 'demo-1', now: () => 1_800_000_000_000,
    status: () => ({ on: true, name: 'Stand-in', where: 'this Mac', limit: 1, mode: 'ask' }), spend: () => 0,
    start: (spec) => { const h = { spec, on: () => {}, send: () => {}, kill: () => {} }; runs.push(h); return h; },
  });
  return { m, runs };
}
afterEach(() => lendLoops(null));

async function run(replies, { answer = 'yes', way, helper = false } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-looptool-p-'));
  cpSync(join(import.meta.dir, '..', 'demo-project'), cwd, { recursive: true });
  const fake = await startFakeServer(replies);
  const events = [], asked = [];
  const agent = new Agent({ url: fake.url, model: URL_MODEL, cwd, system: systemPrompt({ cwd, git: 'test' }), ctx: 32768, mode: 'edits', flows: false, ...(way ? { way } : {}),
    ask: async (req) => { asked.push(req); return { choice: answer }; } });
  if (helper) agent.isHelper = true;
  agent.on('tool', (e) => events.push(e));
  try { await agent.send('keep an eye on the C64 run every 30 minutes until 8 PM'); } finally { await fake.close(); }
  const results = agent.messages.filter((m) => m.role === 'tool').map((m) => String(m.content));
  return { agent, events, asked, results, offered: agent.tools().map((t) => t.function.name) };
}

test('the call check knows Loop on both ways: the 29 Dec call is not "no tool called"', () => {
  for (const way of ['app', 'model']) {
    const p = parseArgs('Loop', JSON.stringify(CALL), way);
    expect(p.error).toBeUndefined();
    expect(p.args).toMatchObject({ message: CALL.message, every: '30m', until: '2026-12-29 20:00', name: CALL.name });
  }
});

test('a window: the Loop call reaches its card, Start starts it once, and nothing runs before its first turn', async () => {
  const { m, runs } = windowLoops();
  lendLoops(loopDoor(() => m));
  const { events, asked, results, offered } = await run([{ tool: { name: 'Loop', args: LATER } }, { text: 'It checks every 30 minutes until 20:00.' }]);
  expect(offered).toContain('Loop');
  expect(asked.filter((a) => a.kind === 'loop')).toHaveLength(1);
  expect(asked[0].args.loop).toMatchObject({ name: 'Watch the C64 studio distillation', every: 'every 30m' });
  expect(results[0]).toStartWith('Started.');
  expect(events.find((e) => e.name === 'Loop')?.error).toBeFalsy();
  expect(m.loops.map((l) => l.name)).toEqual(['Watch the C64 studio distillation']);
  expect(runs).toHaveLength(0);
});

test('a window, Not now: nothing starts, and the model is told not to offer it again', async () => {
  const { m } = windowLoops();
  lendLoops(loopDoor(() => m));
  const { results } = await run([{ tool: { name: 'Loop', args: LATER } }, { text: 'Fine.' }], { answer: 'no' });
  expect(results[0]).toContain('The user pressed Not now');
  expect(m.loops).toHaveLength(0);
});

test('a window on Model (the lean harness, hearth\'s service): the same card and the same start', async () => {
  const { m } = windowLoops();
  lendLoops(loopDoor(() => m));
  const { agent, results, offered } = await run([{ tool: { name: 'Loop', args: LATER } }, { text: 'On.' }], { way: 'model' });
  expect(agent.way).toBe('model');
  expect(offered).toContain('Loop');
  expect(results[0]).toStartWith('Started.');
  expect(m.loops).toHaveLength(1);
});

test('hearth -p (no window lends its loops): Loop is not offered, and a call anyway is told where loops start, in words', async () => {
  lendLoops(null);
  const { results, offered } = await run([{ tool: { name: 'Loop', args: LATER } }, { text: 'Ok.' }]);
  expect(offered).not.toContain('Loop');
  expect(results[0]).toContain('Loops start only in a hearth code window');
  expect(results[0]).not.toContain('There is no tool called');
});

test('a helper: never offered Loop even in a window, and a call anyway starts nothing', async () => {
  const { m } = windowLoops();
  lendLoops(loopDoor(() => m));
  const { results, offered, asked } = await run([{ tool: { name: 'Loop', args: LATER } }, { text: 'Ok.' }], { helper: true });
  expect(offered).not.toContain('Loop');
  expect(results[0]).toContain('Loops start only in a hearth code window');
  expect(asked).toHaveLength(0);
  expect(m.loops).toHaveLength(0);
});

test('"There is no tool called" lists the tools this chat was sent (Loop among them), not a short default list', async () => {
  const { m } = windowLoops();
  lendLoops(loopDoor(() => m));
  const { results, offered } = await run([{ tool: { name: 'NoSuchTool', args: {} } }, { text: 'Ok.' }]);
  const listed = /The tools are: (.*?)(?:, and the ones the Mcp tool lists)?\.(?: And the MCP tools|$)/.exec(results[0])?.[1].split(', ');
  expect(listed).toEqual(offered);
  expect(listed).toContain('Loop');
});

test('the sentence itself: the Mcp line only when the Mcp tool is in the list', () => {
  expect(noToolText('X', ['Read', 'Loop'])).toBe('There is no tool called "X". The tools are: Read, Loop.');
  expect(noToolText('X', ['Read', 'Mcp'])).toBe('There is no tool called "X". The tools are: Read, Mcp, and the ones the Mcp tool lists.');
});
