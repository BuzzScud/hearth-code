// End-to-end, the real app in a pseudo-terminal (see app.test.mjs).
// Here: /effort, the panel with the Effort row, the search's rows and the
// limits that move up and down, kept in settings.json. (/increase was folded
// into it on 29 Sep 2026; the Search rows came the same day.)
import { test, expect } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { startFakeServer } from './fake-server.mjs';
import { runInPty, rowChanged } from './pty.mjs';
import { T, setup, quit } from './app-setup.mjs';
import { MODELS, DEFAULT_MODEL, URL_MODEL } from '../../models/index.mjs';

// The stand-in plays the default model (its file name and its name on screen).
const D = URL_MODEL;
const DN = D.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // its name inside a pattern

const settingsOf = (base) => JSON.parse(readFileSync(join(base, 'home', 'settings.json'), 'utf8'));
// The row the panel's ❯ is on. Each key waits for the screen to show it (pty.mjs `until`), not a fixed 80 ms: on a
// busy Mac two keys 80 ms apart reached the app as one, and the cursor ended a row short (18 Nov 2026).
const at = (row) => new RegExp(`❯ ${row}\\s`);
// Who decides sits between Effort and the limits (the Search rows went with this Mac's search models, 28 Dec 2026).
const PAST_SEARCH = ['Who decides'].map((row) => ({ key: 'down', until: at(row) }));

// The Thinking cap from auto (14 Dec 2026, "Follow effort") to 8,192: four steps right.
const TO_8K = ['1,024', '2,048', '4,096', '8,192'].map((n) => ({ key: 'right', until: new RegExp(`Thinking cap\\s+◀ ${n} tokens`) }));

test('/effort: Effort and every limit with its cost, ←→ moves one, enter saves it for next time, Reset all puts them back', async () => {
  const { cwd, env, base } = setup();
  const fake = await startFakeServer([]);
  const r = await runInPty({ cwd, env, args: ['--url', fake.url, '--no-flows'], steps: [
    { wait: 'Welcome' },
    { type: '/effort' }, { key: 'enter' }, { wait: 'Reset all' }, { sleep: 150 }, { snapshot: 'panel' },
    // Effort is the first row; down to Tries per fix, up one step (8 → 12), and Steps down one (40 → 20)
    ...PAST_SEARCH, { key: 'down', until: at('Context') }, { key: 'down', until: at('Thinking cap') }, { key: 'down', until: at('Tries per fix') }, { key: 'right', until: /Tries per fix\s+◀ 12\s/ }, { key: 'down', until: at('Steps per request') }, { key: 'left', until: /Steps per request\s+◀ 20\s/ }, { snapshot: 'moved' },
    { key: 'enter' }, { wait: 'Saved:' }, { sleep: 150 }, { snapshot: 'saved' },
    // opened again it shows the saved values; esc keeps them
    { type: '/effort' }, { key: 'enter' }, { wait: 'Reset all' }, { sleep: 150 }, { snapshot: 'again' }, { key: 'esc' }, { wait: 'Effort and limits kept as they were' },
    // up from the first row is Reset all
    { type: '/effort' }, { key: 'enter' }, { wait: 'Reset all' }, { key: 'up', until: rowChanged }, { key: 'enter' }, { wait: 'Tries per fix 12 → 8' },
    ...quit,
  ] });
  await fake.close();
  const panel = r.snapshots.panel;
  for (const label of ['Effort and limits', 'Effort', '── Limits', 'Context', 'Thinking cap', 'Tries per fix', 'Steps per request', 'Command output', 'Command timeout', 'Trim at', 'Summarize at', 'Look first', 'Reset all']) expect(panel).toContain(label);
  expect(panel).toMatch(/Look first\s+◀ auto\s+▶\s+default · follows Effort: none on Low · answers as soon as it is ready/); // Effort is Low
  expect(panel).toMatch(/Reset all\s+↑↓ choose · ←→ change/); // the keys' hint sits on the Reset all line
  expect(panel).toMatch(/Who decides\s+◀ App\s+▶\s+default · the app sorts, reads ahead and checks, as before/);
  for (const gone of ['── Search', 'Embedder', 'Retriever', 'Reranker']) expect(panel).not.toContain(gone);
  expect(panel).toMatch(/Context\s+◀ auto\s+▶\s+↻ default · the server’s own/);
  expect(panel).toMatch(/Effort\s+◀ Low\s+▶\s+default · answers straight away/);
  expect(panel).toMatch(/Thinking cap\s+◀ auto · follows Effort ▶\s+↻ default · High only: not used while Effort is Low/); // Effort is Low
  expect(panel).toMatch(/Tries per fix\s+◀ 8/);
  expect(panel).toContain('↑↓ choose · ←→ change · enter saves · esc cancels · ↻ restarts model');
  expect(r.snapshots.moved).toMatch(/Tries per fix\s+◀ 12\s+▶ •/);
  expect(r.snapshots.moved).toMatch(/Steps per request\s+◀ 20\s+▶ •/);
  expect(r.snapshots.saved).toContain('Saved: Tries per fix 8 → 12 · Steps per request 40 → 20. In use from the next step; kept for next time.');
  expect(r.snapshots.again).toMatch(/Tries per fix\s+◀ 12\s+▶  /); // saved: no • any more
  expect(settingsOf(base).limits).toEqual({});
}, T);

test('/effort with a server given by --url: a new thinking cap is saved, and it says to restart that server', async () => {
  const { cwd, env, base } = setup();
  const fake = await startFakeServer([]);
  const r = await runInPty({ cwd, env, args: ['--url', fake.url, '--no-flows'], steps: [
    { wait: 'Welcome' },
    { type: '/effort' }, { key: 'enter' }, { wait: 'Reset all' },
    ...PAST_SEARCH, { key: 'down', until: at('Context') }, { key: 'down', until: at('Thinking cap') }, ...TO_8K, { key: 'enter' }, { wait: 'restart it yourself' },
    ...quit,
  ] });
  await fake.close();
  expect(r.text).toContain('Saved: Thinking cap auto · follows Effort → 8,192 tokens.');
  expect(settingsOf(base).limits).toEqual({ thinking: 8192 });
}, T);

test('/effort: High and two limits save with ONE enter; the Thinking cap wakes up on High and the note names the new cap', async () => {
  const { cwd, env, base } = setup();
  const fake = await startFakeServer([{ text: 'Hi.' }]);
  const r = await runInPty({ cwd, env, args: ['--url', fake.url, '--no-flows'], steps: [
    { wait: 'Welcome' },
    { type: '/effort' }, { key: 'enter' }, { wait: 'moves a row' }, { sleep: 150 }, { snapshot: 'low' },
    // Effort → High (Thinking cap stops being dimmed), Thinking cap → 8,192, Tries → 12
    { key: 'right', until: /❯ Effort\s+◀ High/ }, { snapshot: 'high', has: ['up to ~5 min per think'] },
    ...PAST_SEARCH, { key: 'down', until: at('Context') }, { key: 'down', until: at('Thinking cap') }, ...TO_8K, { key: 'down', until: at('Tries per fix') }, { key: 'right', until: /Tries per fix\s+◀ 12\s/ }, { snapshot: 'moved' },
    { key: 'enter' }, { wait: 'restart it yourself' },
    { type: 'hi' }, { key: 'enter' }, { wait: 'Hi.' },
    ...quit,
  ] });
  await fake.close();
  expect(r.snapshots.low).toMatch(/Thinking cap\s+◀ auto · follows Effort ▶\s+↻ default · High only: not used while Effort is Low/);
  expect(r.snapshots.high).toMatch(/❯ Effort\s+◀ High\s+▶ •\s+thinks first/);
  expect(r.snapshots.high).toMatch(/Thinking cap\s+◀ auto · follows Effort ▶\s+↻ default · Medium 4,096 · High 8,192 tokens/);
  expect(r.snapshots.moved).toMatch(/Tries per fix\s+◀ 12\s+▶ •/);
  expect(r.text).toContain('Effort is high: it thinks first; stopped at 8,192 tokens.'); // the cap saved in the same enter
  expect(r.text).toContain('Saved: Thinking cap auto · follows Effort → 8,192 tokens · Tries per fix 8 → 12.');
  const saved = settingsOf(base);
  expect([saved.thinking, saved.effort]).toEqual([true, 'high']);
  expect(saved.limits).toEqual({ thinking: 8192, tries: 12 });
  expect(fake.requests.find((q) => q.stream && q.tools).chat_template_kwargs).toEqual({ enable_thinking: true, reasoning_effort: 'high' });
}, T);

test('Reset all puts Effort back to its default too, and Effort alone saves without a "Saved:" limits note', async () => {
  const { cwd, env, base } = setup();
  writeFileSync(join(base, 'home', 'settings.json'), JSON.stringify({ thinking: true, effort: 'high', limits: { tries: 16 } }));
  const fake = await startFakeServer([]);
  const r = await runInPty({ cwd, env, args: ['--url', fake.url, '--no-flows'], steps: [
    { wait: 'Welcome' },
    // saved High + 16 tries → Reset all
    { type: '/effort' }, { key: 'enter' }, { wait: 'Reset all' }, { sleep: 150 }, { snapshot: 'saved' },
    { key: 'up', until: rowChanged }, { key: 'enter' }, { wait: 'Tries per fix 16 → 8' }, { sleep: 150 },
    // Effort alone: Low → High, no limit touched
    { type: '/effort' }, { key: 'enter' }, { wait: 'Reset all' }, { sleep: 150 }, { key: 'right', until: /❯ Effort\s+◀ High/ }, { key: 'enter' }, { wait: 'Effort is high' }, { sleep: 200 },
    // nothing changed
    { type: '/effort' }, { key: 'enter' }, { wait: 'Reset all' }, { sleep: 150 }, { key: 'enter' }, { wait: 'Effort and limits unchanged' },
    ...quit,
  ] });
  await fake.close();
  expect(r.snapshots.saved).toMatch(/❯ Effort\s+◀ High\s+▶\s+thinks first/);
  expect(r.snapshots.saved).toMatch(/Tries per fix\s+◀ 16\s+▶/);
  expect(r.text).toContain('Effort is low: it answers straight away'); // Reset all
  expect(r.text).not.toContain('Saved: Effort'); // Effort is said in its own note, not as a limit
  expect(r.text).toContain('Effort is high: it thinks first');
  const saved = settingsOf(base);
  expect([saved.thinking, saved.effort]).toEqual([true, 'high']);
  expect(saved.limits).toEqual({});
}, T);

test('/increase is gone: not in the "/" menu, and typing it is an unknown command; /effort is the one place', async () => {
  const { cwd, env } = setup();
  const fake = await startFakeServer([]);
  const r = await runInPty({ cwd, env, args: ['--url', fake.url, '--no-flows'], steps: [
    { wait: 'Welcome' },
    { type: '/in' }, { sleep: 250 }, { snapshot: 'menu' },
    { type: 'crease' }, { key: 'enter' }, { wait: 'Unknown command /increase' },
    ...quit,
  ] });
  await fake.close();
  expect(r.snapshots.menu).toMatch(/\/init\s/); // the "/in" list still has /init…
  expect(r.snapshots.menu).not.toContain('/increase'); // …and not /increase
  expect(r.text).toContain('Unknown command /increase. /settings has the ones not in the / menu, and /help lists them all.');
}, T);

test('saved limits are read at start: /stats lists them', async () => {
  const { cwd, env, base } = setup();
  writeFileSync(join(base, 'home', 'settings.json'), JSON.stringify({ limits: { tries: 16, steps: 80 } }));
  const fake = await startFakeServer([]);
  const r = await runInPty({ cwd, env, args: ['--url', fake.url, '--no-flows'], steps: [
    { wait: 'Welcome' }, { type: '/stats' }, { key: 'enter' }, { wait: '/effort moves them' },
    ...quit,
  ] });
  await fake.close();
  expect(r.text).toContain('context auto · thinking cap auto · follows Effort · 16 tries · 80 steps · /effort moves them');
}, T);

