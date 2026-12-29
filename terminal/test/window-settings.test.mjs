// The window's Settings pop-up (21 Dec 2026, the owner: "make the settings pop up in a window, instead of in the chat", then
// "ensure the settings are in there when i click on the setting page"): the real app behind the real window server, asked
// for every row and changed as the page's clicks do (src/window/settings-panes.mjs, bridge-settings.mjs, settings.js).
import { test, expect, beforeAll, afterAll } from 'bun:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runWindow } from '../src/window/server.mjs';
import { SETTINGS } from '../src/app/commands.mjs';
import { startFakeServer } from './fake-server.mjs';
import { setup } from './app-setup.mjs';

const until = async (f, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = f(); if (v) return v; await Bun.sleep(25); } return null; };
let e, fake, done, ws, chat = [], got = [], last = null;
const json = (f) => JSON.parse(readFileSync(join(e.env.HEARTH_CODE_HOME, f), 'utf8'));
// One ask, and the answer to it: the row's page, the list, what was said.
async function ask(m) {
  got = [];
  ws.send(JSON.stringify({ t: 'act', ...m }));
  const a = await until(() => got.find((x) => x.t === 'set' && x.name === m.name && (m.do !== 'set-do' || x.said?.id === m.id)));
  if (!a) throw new Error(`no answer to ${JSON.stringify(m)}`);
  return a;
}
const change = (name, id, value) => ask({ do: 'set-do', name, id, value });
const show = (name) => ask({ do: 'set-show', name });
const blocks = (a) => a.pane.tabs.flatMap((t) => t.blocks);
const rowsOf = (a, tab) => a.pane.tabs.find((t) => t.id === tab).blocks.filter((b) => b.t === 'rows').flatMap((b) => b.rows);

beforeAll(async () => {
  e = setup(); fake = await startFakeServer([]);
  let url = null;
  const { HEARTH_CODE_HELPERS: _h, HEARTH_CODE_HOOKS: _k, ...env } = process.env; // the test run sets these; here the switches decide
  done = runWindow({ folder: e.cwd, open: false, command: [process.execPath, join(import.meta.dir, '..', 'src', 'cli.jsx')], onUrl: (u) => { url = u; }, say: () => {}, another: () => {},
    env: { ...env, ...e.env, HEARTH_CODE_DEV_URL: fake.url ?? `http://127.0.0.1:${fake.port}`, NODE_ENV: 'test', HEARTH_CODE_NO_OPEN: '1', HEARTH_CODE_LAST_MODE: 'on', HEARTH_CODE_WINDOW_NOTIFY: 'off' } });
  await until(() => url);
  ws = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?'));
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); got.push(m); const st = m.t === 'hello' ? m.state : m.t === 'state' ? m : null; if (st) { last = st; if (st.order) chat = st.order; } };
  await until(() => last && chat.length); // its welcome is in, so what comes after is not the start's own
}, 40_000);
afterAll(async () => { process.emit('SIGTERM'); await Promise.race([done, Bun.sleep(10_000)]); ws?.close(); await fake?.stop?.(); }, 15_000);

test('every row of /settings has its own settings on its page: something to read or change, never a sentence and a button', async () => {
  const before = chat.length, open = await ask({ do: 'set-open', name: 'permissions' });
  const names = SETTINGS.flatMap((g) => g.rows.map((r) => r.name));
  expect(open.groups.flatMap((g) => g.rows.map((r) => r.name))).toEqual(names);
  for (const name of names) {
    const a = await show(name);
    expect([name, blocks(a).some((b) => ['rows', 'kv', 'pick', 'field', 'text', 'form'].includes(b.t))]).toEqual([name, true]);
    expect([name, JSON.stringify(a.pane).includes('could not be read')]).toEqual([name, false]);
  }
  expect(chat.length).toBe(before); // /stats and /doctor say theirs in the pop-up, not in the chat
}, 30_000);

test('a switch, a helper and a hook flip, are kept in settings.json and show it at once', async () => {
  const on = (a, name) => a.groups.flatMap((g) => g.rows).find((r) => r.name === name).on;
  for (const [name, key] of [['meters', 'meters'], ['mouse', 'mouse'], ['subagents', 'subagents'], ['alone', 'alone']]) { // (Model at start went with this Mac's model, 28 Dec 2026)
    for (const v of [true, false]) { const a = await change(name, `flip:${name}`, v); expect([name, v, on(a, name), blocks(a)[0].rows[0].on, json('settings.json')[key]]).toEqual([name, v, v, v, v]); expect(a.said.text).not.toBe(''); }
  }
  const h = await change('helpers', 'helper:rag', false);
  expect(blocks(h).find((b) => b.t === 'rows').rows.map((r) => r.on)).toEqual([true, true, false, true]);
  expect(json('settings.json').helpers).not.toContain('rag');
  await change('hooks', 'hook:drift', true);
  expect(json('settings.json').hooks).toContain('drift');
}, 30_000);

// How many at once (27 Dec 2026, the pill's number menu): the Sub agents page of the pop-up picks it, keeps it as both Side by side
// and In the background, turns sub agents on with it, and the row says it.
test('sub agents: how many at once is picked on its page, kept for both, and the row says it', async () => {
  const pick = (a) => blocks(a).find((b) => b.t === 'pick' && b.id === 'sub-at');
  const first = await show('subagents');
  expect(pick(first)).toMatchObject({ value: '4', options: [{ v: '2' }, { v: '4' }, { v: '6' }, { v: '8' }] });
  await change('subagents', 'flip:subagents', false);
  const six = await change('subagents', 'sub-at', '6');
  expect([pick(six).value, json('settings.json').subagentRules, json('settings.json').subagents]).toEqual(['6', { 'atOnce.side': 6, 'atOnce.background': 6 }, true]);
  expect(six.groups.flatMap((g) => g.rows).find((r) => r.name === 'subagents')).toMatchObject({ value: 'on · 6 at once', on: true });
  expect(six.said.text).toContain('up to 6 helpers at once');
  const four = await change('subagents', 'sub-at', '4');
  expect([pick(four).value, json('settings.json').subagentRules]).toEqual(['4', {}]);
}, 30_000);

test('permissions: a rule is added, taken out by its words, and refused when it is gone; the start-up mode says what is so', async () => {
  let a = await change('permissions', 'perm-add:allow', 'npm test');
  expect(rowsOf(a, 'allow').map((r) => r.label)).toEqual(['npm test']);
  a = await change('permissions', 'perm-add:allow', 'make lint');
  // the number is old (another window changed the list): the words decide
  a = await change('permissions', 'perm-del:allow:1:make lint');
  expect(rowsOf(a, 'allow').map((r) => r.label)).toEqual(['npm test']);
  a = await change('permissions', 'perm-del:allow:1:make lint');
  expect([a.said.bad, rowsOf(a, 'allow').length]).toEqual([true, 1]);
  const mode = (x) => blocks(x).find((b) => b.id === 'perm-mode');
  expect(mode(a).value).toBe('last');
  a = await change('permissions', 'perm-mode', 'plan');
  expect([mode(a).value, a.groups[0].rows[0].value]).toEqual(['plan', '1 saved · plan']);
  a = await change('permissions', 'perm-mode', 'last');
  expect([mode(a).value, mode(a).options[0].note]).toEqual(['last', 'the mode of the last window you used: plan']);
  await change('permissions', 'perm-mode', 'ask');
  a = await change('permissions', 'perm-try', 'npm test');
  expect(JSON.stringify(a.pane.tabs.find((t) => t.id === 'try'))).toContain('RUNS');
}, 30_000);

test('your own hooks: added, tested, changed, switched off and removed from the page', async () => {
  const v = { event: 'PreToolUse', matcher: 'Bash', command: 'echo hi', timeout: '10' };
  expect((await change('hooks', 'hook-test', v)).said).toMatchObject({ bad: false });
  let a = await change('hooks', 'hook-save:new', v);
  expect(rowsOf(a, 'yours')[0]).toMatchObject({ label: 'echo hi', on: true });
  a = await change('hooks', 'hook-edit:0');
  expect(blocks(a).find((b) => b.t === 'form')).toMatchObject({ id: 'hook-save:0', button: 'Save' });
  a = await change('hooks', 'hook-save:0', { ...v, command: 'echo two' });
  a = await change('hooks', 'yours:0', false);
  expect(rowsOf(a, 'yours')[0]).toMatchObject({ label: 'echo two', on: false });
  expect((await change('hooks', 'hook-save:new', { ...v, command: ' ' })).said.bad).toBe(true);
  a = await change('hooks', 'hook-del:0:echo two');
  expect(rowsOf(a, 'yours')).toEqual([]);
}, 30_000);

test('web, rules, memory and instructions are changed in place; a key is kept, never sent back', async () => {
  let a = await change('web', 'web-search', 'brave');
  expect(json('settings.json').web.search).toBe('brave');
  a = await change('web', 'web-key', 'not-a-real-key-0000wxyz');
  expect([a.said.bad, JSON.stringify(got).includes('not-a-real-key'), JSON.stringify(a.pane).includes('ends in')]).toEqual([false, false, true]);
  expect((await change('web', 'web-key', 'two words')).said.bad).toBe(true);
  a = await change('web', 'web:fetch', false);
  expect(json('settings.json').web).toMatchObject({ search: 'brave', fetch: false });
  a = await change('rules', 'rule-add', 'Always say which file you changed.');
  const r = rowsOf(a, 'always').find((x) => x.label.startsWith('Always say which file'));
  a = await change('rules', r.sw, false);
  expect(rowsOf(a, 'off').map((x) => x.label)).toContain('Always say which file you changed.');
  a = await change('memory', 'memory-save', 'ask');
  expect(a.pane.tabs.map((t) => t.id)).toEqual(['save', 'you', 'here']);
  a = await change('instructions', 'ins:planning', '1. Plan it, then do it.');
  expect(a.said.bad).toBe(false);
  expect(json('instructions.json').sections.planning).toBe('1. Plan it, then do it.');
  a = await change('instructions', 'ins:agents', '# Notes\nRun `bun test`.');
  expect(readFileSync(join(e.cwd, 'AGENTS.md'), 'utf8')).toContain('Run `bun test`.');
}, 30_000);

test('/settings typed in the window opens the pop-up, not a list in the chat', async () => {
  const before = chat.length; got = [];
  ws.send(JSON.stringify({ t: 'keys', data: '/settings' })); await until(() => last.input?.value === '/settings');
  ws.send(JSON.stringify({ t: 'keys', data: '\r' }));
  expect(await until(() => got.some((m) => m.t === 'set-ask'))).toBe(true);
  await Bun.sleep(150);
  expect([last.panel ?? null, chat.length]).toEqual([null, before]);
}, 30_000);
