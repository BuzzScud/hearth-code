// End-to-end, the real app in a pseudo-terminal (see app.test.mjs).
// Here: the hub pages opened from the window, and the edited weights.
import { test, expect } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startFakeServer } from './fake-server.mjs';
import { runInPty } from './pty.mjs';
import { T, setup, quit } from './app-setup.mjs';
import { MODELS, DEFAULT_MODEL, URL_MODEL } from '../../models/index.mjs';

// The model on this Mac in these tests is the default one (its file, name and size).
const D = URL_MODEL;
const DN = D.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // its name inside a pattern
const DGB = `${(D.bytes / 1e9).toFixed(1)} GB`;




test('/help: a box in the middle says the Help page opened in the browser; the page has every command, key and setting', async () => {
  const { cwd, env } = setup();
  const fake = await startFakeServer([]);
  let served = null;
  const r = await runInPty({ cwd, env: { ...env, HEARTH_CODE_NO_OPEN: '1' }, args: ['--url', fake.url, '--no-flows'], steps: [
    { wait: '? for shortcuts' }, { type: '/help' }, { key: 'enter' }, { wait: 'esc or enter to close' }, { sleep: 200 }, { snapshot: 'box' },
    { fn: async ({ text }) => { const url = /http:\/\/127\.0\.0\.1:\d+\//.exec(text)[0]; served = { data: await (await fetch(url + 'help.json')).json(), page: await (await fetch(url + 'help')).text(), hub: await (await fetch(url + '?tab=help')).text() }; } },
    { key: 'esc' }, { sleep: 300 }, { snapshot: 'closed' },
    // any other key closes it too, and still reaches the prompt
    { type: '/help' }, { key: 'enter' }, { wait: 'esc or enter to close' }, { sleep: 200 }, { type: 'x' }, { sleep: 300 }, { snapshot: 'typed' },
    // and so does a paste (a bracketed paste, as the terminal sends it)
    { key: 'backspace' }, { type: '/help' }, { key: 'enter' }, { wait: 'esc or enter to close' }, { sleep: 200 }, { key: '\x1b[200~pasted words\x1b[201~' }, { sleep: 300 }, { snapshot: 'pasted' },
    ...quit,
  ] });
  await fake.close();
  const box = r.snapshots.box.split('\n');
  const title = box.findIndex((l) => l.includes('hearth code help'));
  expect(title).toBeGreaterThan(0);
  expect(r.snapshots.box).toContain('Opened a help page in your browser');
  expect(r.snapshots.box).toMatch(/http:\/\/127\.0\.0\.1:\d+\/\?tab=help/);
  expect(r.snapshots.box).not.toContain('/compact'); // no command list in the terminal any more
  expect(r.snapshots.box).not.toContain(':8757/'); // a test's hub never takes the real hub's address
  // in the middle: centred across, and between the conversation and the prompt box
  const top = box.findIndex((l) => l.indexOf('╭') > 4); // the prompt box starts at the left edge
  expect(top).toBeGreaterThan(box.findIndex((l) => l.includes('Welcome')));
  expect(top).toBeLessThan(title);
  expect(top).toBeLessThan(box.findLastIndex((l) => l.startsWith('╭'))); // above the prompt box
  const left = box[top].indexOf('╭'), right = 155 - 1 - box[top].lastIndexOf('╮'); // the pty is 155 wide; the snapshot drops trailing spaces
  expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
  expect(r.snapshots.closed).not.toContain('esc or enter to close');
  expect(r.snapshots.typed).not.toContain('esc or enter to close');
  expect(r.snapshots.typed).toMatch(/> x/);
  expect(r.snapshots.pasted).not.toContain('esc or enter to close');
  expect(r.snapshots.pasted).toMatch(/> pasted words/);
  const { COMMANDS } = await import('../src/app/commands.mjs');
  expect(served.data.commands.map((c) => c.name)).toEqual(COMMANDS.map((c) => c.name)); // every command, from the same list
  // (/tune, 27 Oct 2026: alone it opens its panel, as /effort does)
  expect(served.data.commands.filter((c) => c.menu).map((c) => c.name)).toEqual(['effort', 'mode', 'resume', 'archive', 'delete', 'archived', 'tune', 'alone', 'remote', 'web', 'meters', 'mouse']);
  expect(served.data.keys.flatMap((g) => g.rows.map(([k]) => k))).toContain('shift + ← →');
  expect(served.data.modes.map((m) => m.id)).toEqual(['auto', 'ask', 'edits', 'plan', 'bypass']); // the five modes, Auto first as in /mode
  expect(served.data.effort.map((l) => l.id)).toEqual(['off', 'low', 'medium', 'high', 'extra']); // the default model, hearth: its five
  expect(served.page).toContain('<title>hearth code Help</title>');
  expect(served.hub).toContain('data-tab="help"');
}, T);




test('/instructions opens a working editor in the hub without a downloaded model', async () => {
 const {cwd, env} = setup(); const fake = await startFakeServer([]); let data;
 try {
  const r = await runInPty({cwd,env:{...env,HEARTH_CODE_NO_OPEN:'1'},args:['--url',fake.url,'--no-flows'],steps:[
   {wait:'? for shortcuts'}, {type:'/instructions'}, {key:'enter'}, {wait:'Instructions opened at http://127.0.0.1:'},
   {fn:async ({text}) => { const url = /http:\/\/127\.0\.0\.1:\d+\//.exec(text)[0]; data = await (await fetch(url+'instructions.json')).json(); }}, ...quit,
  ]});
  expect(r.text).toContain('?tab=instructions'); expect(data.sections.general).toContain('evidence'); expect(data.sections.planning).toContain('success checks');
 } finally { await fake.close(); }
}, T);
