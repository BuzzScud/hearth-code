// The Loop tool in the app itself (loop-tool.test.mjs is the agent's side): the terminal app in a pseudo-terminal, a
// stand-in model that calls Loop the way the 29 Dec chat did, and the loop's card drawn over the prompt. Not now starts
// nothing (the app's loops stay empty), and the app quits.
import { test, expect } from 'bun:test';
import { runInPty } from './pty.mjs';
import { setup, quit } from './app-setup.mjs';
import { startFakeServer } from './fake-server.mjs';

test('asked to keep an eye on something, the app shows the Loop card (not "There is no tool called Loop"); Not now starts nothing', async () => {
  const { cwd, env } = setup();
  const fake = await startFakeServer([
    { tool: { name: 'Loop', args: { message: 'Check the C64 studio distillation: is it still running, and how far is the log?', every: '30m', until: '2h', name: 'Watch the C64 studio distillation' } } },
    { text: 'Fine, no loop.' },
  ]);
  try {
    const app = await runInPty({ cwd, env: { ...env, HEARTH_CODE_MEMORY_SAVE: 'off' }, url: fake.url, args: ['--no-flows'], cols: 124, rows: 40, timeoutMs: 90_000, steps: [
      { wait: '? for shortcuts' },
      { type: 'keep an eye on the C64 run every 30 minutes for 2 hours' }, { key: 'enter' },
      { wait: 'Start the loop' }, { sleep: 400 }, { snapshot: 'card', has: ['Watch the C64 studio distillation', 'Not now'] },
      { type: '2' }, { wait: 'Fine, no loop.' }, { sleep: 300 },
      ...quit,
    ] });
    expect(app.text).not.toContain('There is no tool called');
    expect(app.snapshots.card).toContain('Start the loop “Watch the C64 studio distillation”? every 30m');
    expect(app.snapshots.card).toMatch(/1\. Start[\s\S]*2\. Not now/);
    // What the model was told after the card: Not now, so no loop.
    const told = fake.requests.at(-1).messages.filter((m) => m.role === 'tool').map((m) => String(m.content));
    expect(told.at(-1)).toContain('The user pressed Not now');
  } finally { await fake.close(); }
});
