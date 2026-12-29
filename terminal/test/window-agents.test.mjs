// The Agents page's data (21 Dec 2026, "3 · Bento board"; src/window/agents-data.mjs) and what its clicks do in the app:
// an answer in your own words (keys-pickers.mjs permPick), a message (bridge.mjs act 'say'), a tab not shown (server.mjs toTab).
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, symlinkSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ofRun, ofSaved, questionOf, savedReader, startOf } from '../src/window/agents-data.mjs';
import { viewItem, stepView } from '../src/window/view.mjs';
import { askBoxOf } from '../src/window/bridge.mjs';
import { askState } from '../src/app/app-ask.mjs';
import { pickerKeysPart } from '../src/app/keys-pickers.mjs';
import { saveSession } from '../src/app/store.mjs';
import { runWindow } from '../src/window/server.mjs';
import { startFakeServer } from './fake-server.mjs';
import { setup } from './app-setup.mjs';

const T = new Date(2026, 11, 21, 12, 0, 0).getTime(), min = 60_000;
const items = [
  { key: 'u1', type: 'user', text: 'Fix the rounding' },
  { key: 't1', type: 'tool', label: 'Update Todos', arg: '', view: { kind: 'todos', items: [{ text: 'Find it', status: 'done' }, { text: 'Fix it', status: 'in_progress' }] }, at: T, ms: 1 },
  { key: 't2', type: 'tool', label: 'Bash', arg: 'bun test cart', say: 'Run the cart tests', view: { kind: 'bash', code: 1, lines: ['1 fail'] }, error: true, at: T + min, ms: 4000 },
  { key: 't3', type: 'tool', label: 'Update', arg: 'cart.mjs', view: { kind: 'diff', path: 'src/cart.mjs', hunk: [{ type: '+', text: 'a' }, { type: '+', text: 'b' }, { type: '-', text: 'c' }] }, at: T + 2 * min, ms: 5 },
  { key: 'x1', type: 'text', text: 'It rounds **right** now.', at: T + 3 * min },
  { key: 'd1', type: 'done', reason: 'done', secs: 240, at: T + 4 * min },
  { key: 'u2', type: 'user', text: 'And the tax?' },
  { key: 't4', type: 'tool', label: 'Read', arg: 'tax.mjs', view: { kind: 'read', lines: 9 }, at: T + 10 * min, ms: 3 },
  { key: 'd2', type: 'done', reason: 'interrupted', text: 'Interrupted', secs: 60, at: T + 11 * min },
];

test('a saved chat: its requests and their times, steps by name, to-dos, files, its last words, and that YOU stopped it', () => {
  const r = ofSaved({ id: '2026-12-21T09-00-00-000Z', title: 'Fix the rounding', items, messages: [] }, { now: T + 60 * min });
  expect(r.turns.map((t) => [t.a - T, t.b - T, t.end, t.ask, t.n])).toEqual([[0, 4 * min, 'done', 'Fix the rounding', 3], [10 * min, 11 * min, 'interrupted', 'And the tax?', 1]]);
  expect(r).toMatchObject({ kind: 'stopped', since: T + 11 * min, steps: 4, filesN: 1, add: 2, del: 1, said: 'It rounds right now.' });
  expect(r.todos).toEqual([{ text: 'Find it', status: 'done' }, { text: 'Fix it', status: 'in_progress' }]);
  expect(r.acts.find((a) => a.arg === 'bun test cart')).toMatchObject({ say: 'Run the cart tests', err: true, ms: 4000 });
  expect(ofSaved({ id: 'x', items: items.slice(0, 6) }).kind).toBe('done');
  expect(ofSaved({ id: 'x', items: [items[0], { key: 'd', type: 'done', reason: 'limit', text: 'Stopped at the step limit', secs: 1, at: T }] })).toMatchObject({ kind: 'error', why: 'Stopped at the step limit' });
  // a chat saved before steps kept their words: found in the model's own call
  const old = ofSaved({ id: 'x', items: [{ key: 'b', type: 'tool', label: 'Bash', arg: 'ls -la', view: { kind: 'bash', lines: [] }, at: T }], messages: [{ role: 'assistant', tool_calls: [{ function: { name: 'Bash', arguments: '{"command":"ls -la","description":"List the files"}' } }] }] });
  expect(old.acts[0].say).toBe('List the files');
  // a file that is not whole, or empty, is a chat with nothing in it, never a throw
  expect(ofSaved({ id: 'x' })).toMatchObject({ turns: [], steps: 0, title: 'Untitled chat' });
  expect(startOf('2026-12-21T09-00-00-000Z')).toBe(Date.parse('2026-12-21T09:00:00.000Z'));
  expect(startOf('conv-tax')).toBe(null);
});

const runOf = (list, last, more = {}) => {
  const ctx = { plan: null, raws: new Map() }, views = list.map((x) => (x.type === 'tool' ? { t: 'step', key: x.key, step: stepView(x) } : viewItem(x, ctx)));
  return { since: T + 11 * min, st: { items: Object.fromEntries(views.map((v) => [v.key, v])), order: views.map((v) => v.key), steps: {}, last: { live: { phase: 'idle' }, stats: { ctx: 1000, ctxUsed: 250 }, ...last } }, ...more };
};
test('a tab of the window reads the same as its saved file; at work, asking, crashed and new each say so', () => {
  const saved = ofSaved({ id: 'x', items }), run = ofRun(runOf(items, {}), { state: 'idle' });
  for (const k of ['kind', 'steps', 'add', 'del', 'said', 'todos', 'marks', 'turns']) expect([k, run[k]]).toEqual([k, saved[k]]);
  const work = ofRun(runOf(items.slice(0, 8), { live: { phase: 'working', turnStart: T + 9 * min, running: { label: 'Bash', arg: 'bun test', say: 'Run the tests' } } }), { state: 'work' });
  expect(work).toMatchObject({ kind: 'work', since: T + 9 * min, doing: 'Run the tests', ctxUsed: 250, ctx: 1000 });
  expect(work.turns.at(-1)).toMatchObject({ a: T + 9 * min, b: null, end: 'work', ask: 'And the tax?' });
  expect(ofRun(runOf(items, {}, { dead: { code: 1 }, alert: { kind: 'error', why: 'The app stopped by itself' } }), { state: 'gone' })).toMatchObject({ kind: 'error', why: 'The app stopped by itself' });
  expect(ofRun({ since: T, st: { items: {}, order: [], steps: {}, last: null } }, { state: 'starting' })).toMatchObject({ kind: 'new', turns: [], question: null });
  // a task row's parts: its steps come from the kept steps, each once, the line it said before them too
  const s = Object.fromEntries(items.filter((x) => x.type === 'tool').map((x) => [x.key, stepView(x)]));
  const grouped = ofRun({ since: T, st: { items: { r: { t: 'taskrun', key: 'r', parts: [{ key: 'p', title: 'I will look', said: true, keys: ['t1', 't2'] }] } }, order: ['r'], steps: s, last: { live: { phase: 'working', turnStart: T }, held: { parts: [{ key: 'q', title: 'Now the fix', said: true, keys: ['t2', 't3'] }] } } } }, { state: 'work' });
  expect([grouped.steps, grouped.said]).toEqual([3, 'Now the fix']);
});

const req = (args) => ({ id: 'q7', name: 'Ask', args });
const ONE = req({ question: 'Which page?', options: ['Delete it', 'Fix it'], about: ['It is junk', ''], recommended: 0 });
test('a question comes with the rows a click can answer; several at once, or several answers, are for the chat itself', () => {
  const q = (r) => questionOf({ id: r.id, name: 'Ask', options: [], box: askBoxOf(askState(r)) });
  expect(q(ONE)).toEqual({ id: 'q7', ask: true, more: false, typed: true, n: 1, text: 'Which page?', options: [{ row: 0, label: 'Delete it', about: 'It is junk', best: true, type: false }, { row: 1, label: 'Fix it', about: '', best: false, type: false }] });
  expect(q(req({ question: 'Which?', options: ['a', 'b'], several: true }))).toMatchObject({ more: true, typed: false });
  expect(q(req({ questions: [{ question: 'A?', options: ['1'] }, { question: 'B?', options: ['2'] }] }))).toMatchObject({ more: true, n: 2 });
  expect(questionOf({ id: 3, title: 'Run this command?', command: 'rm -rf dist', options: ['Yes', 'No'], box: null })).toMatchObject({ ask: false, typed: false, text: 'Run this command?', what: 'rm -rf dist', options: [{ row: 0, label: 'Yes' }, { row: 1, label: 'No' }] });
  expect(questionOf(null)).toBe(null);
});

test('your own words answer the question they were typed for, and no other', () => {
  const answers = [];
  const self = { S: { current: { perm: { req: ONE, options: [], resolve: (r) => answers.push(r) } } }, setPerm(p) { this.S.current.perm = p; }, setPlaceholder() {}, flash() {} };
  const { permPick } = pickerKeysPart(self);
  expect(permPick({ id: 'other', text: 'no' })).toBe(false);
  expect(permPick({ id: 'q7', text: '   ' })).toBe(false);
  expect(answers).toEqual([]);
  expect(permPick({ id: 'q7', text: 'the one in Fixes 2' })).toBe(true);
  expect([answers, self.S.current.perm]).toEqual([[{ choice: 'answer', text: 'the one in Fixes 2' }], null]);
  // the question is gone: a second send does nothing
  expect(permPick({ id: 'q7', text: 'again' })).toBe(false);
  self.S.current.perm = { req: req({ question: 'Which?', options: ['a'], several: true }), options: [], resolve: (r) => answers.push(r) };
  expect(permPick({ id: 'q7', text: 'x' })).toBe(false);
  expect(answers.length).toBe(1);
});

test("today's closed chats: this folder's, by their last row, none this window has open; a changed file is read again", () => {
  const home = mkdtempSync(join(tmpdir(), 'agents-home-')), dir = join(home, 'chats'); mkdirSync(dir); mkdirSync(join(home, 'open'));
  const now = Date.now(), at = Math.max(now - 1000, new Date(now).setHours(0, 0, 0, 0)), old = now - 3 * 86400e3;
  const put = (id, t, title = id) => writeFileSync(join(dir, `${id}.json`), JSON.stringify({ id, title, items: [{ key: 'd', type: 'done', reason: 'done', secs: 0, at: t }], messages: [] }));
  put('mine', at); put('closed', at); put('there', at); put('copied', old); put('yesterday', old);
  utimesSync(join(dir, 'yesterday.json'), old / 1000, old / 1000);
  writeFileSync(join(dir, 'broken.json'), '{"id":');
  const r = savedReader({ folder: dir, home, dir });
  const a = r.today(new Set(['mine']), now);
  // (a chat another window had open was left out too, until 28 Dec 2026: the shared conversations that marked them went)
  expect(a.list.map((x) => x.session).sort()).toEqual(['closed', 'there']);
  put('closed', at, 'Renamed'); utimesSync(join(dir, 'closed.json'), now / 1000 + 5, now / 1000 + 5);
  expect(r.today(new Set(), now + 1000).list.map((x) => x.title)).toContain('closed'); // looked through every 4 s
  expect(r.today(new Set(), now + 5000).list.map((x) => x.title).sort()).toEqual(['Renamed', 'mine', 'there']);
  expect(savedReader({ folder: dir, home, dir: join(home, 'none') }).today(new Set())).toEqual({ list: [], elsewhere: 0 });
});

test('a folder opened through a link has the chats the app saved under its real path', () => {
  const base = mkdtempSync(join(tmpdir(), 'agents-link-')), real = join(base, 'real'), link = join(base, 'link'); mkdirSync(real); symlinkSync(real, link);
  saveSession(realpathSync(real), 'one', { title: 'Saved there', messages: [], items: [{ key: 'd', type: 'done', reason: 'done', secs: 0, at: Date.now() }] });
  expect(savedReader({ folder: link, home: base }).one('one', Date.now())?.title).toBe('Saved there');
});

// A stand-in app: a chat at work; every act the window hands it is written down, and one is answered in words.
const STAND_IN = `
import net from 'node:net'; import { appendFileSync } from 'node:fs';
const s = net.connect(process.env.HEARTH_CODE_WINDOW_SOCK), n = /-(\\d+)\\.sock$/.exec(process.env.HEARTH_CODE_WINDOW_SOCK)?.[1] ?? '1'; let inbox = '';
s.on('connect', () => { s.write(JSON.stringify({ t: 'hi', key: process.env.HEARTH_CODE_WINDOW_KEY }) + '\\n'); s.write(JSON.stringify({ t: 'state', now: Date.now(), order: ['u'], items: { u: { t: 'user', key: 'u', text: 'chat ' + n } }, live: { phase: 'working', turnStart: Date.now() }, input: { value: '' } }) + '\\n'); });
s.on('data', (d) => { inbox += d; let i; while ((i = inbox.indexOf('\\n')) >= 0) { const l = inbox.slice(0, i); inbox = inbox.slice(i + 1); appendFileSync(process.env.ACTS, n + ' ' + l + '\\n'); s.write(JSON.stringify({ t: 'said', text: 'heard ' + n }) + '\\n'); } });
s.on('error', () => {}); process.stdin.on('data', () => {}); setInterval(() => {}, 1000);
`;
test('a click on the page reaches the chat it names, shown or not; only an answer, a message and Stop pass; its words come back', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'window-agents-')), stand = join(dir, 'stand-in.mjs'), acts = join(dir, 'acts'); writeFileSync(stand, STAND_IN); writeFileSync(acts, '');
  let url = null;
  const done = runWindow({ folder: dir, open: false, command: [process.execPath, stand], env: { ...process.env, ACTS: acts, HEARTH_CODE_WINDOW_NOTIFY: 'off' }, onUrl: (u) => { url = u; }, say: () => {}, another: () => {} });
  const until = async (f) => { for (let i = 0; i < 160; i++) { if (await f()) return true; await Bun.sleep(50); } return false; };
  await until(() => url);
  const ws = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?')), heard = []; ws.onmessage = (e) => heard.push(JSON.parse(e.data)); await new Promise((r) => { ws.onopen = r; });
  const tell = (id, act) => ws.send(JSON.stringify({ t: 'tab', op: 'act', id, act })), page = async () => (await fetch(url.replace('/?', '/places/agents?'))).json();
  ws.send(JSON.stringify({ t: 'tab', op: 'new' }));
  expect(await until(async () => { const a = await page(); return a.active === 2 && a.tabs.length === 2 && a.tabs.every((t) => t.kind === 'work'); })).toBe(true);
  expect(await page()).toMatchObject({ closed: [], elsewhere: 0, max: 8, tabs: [{ id: 1, title: 'chat 1', turns: [{ ask: 'chat 1', end: 'work' }] }, { id: 2 }] });
  tell(1, { do: 'mode', mode: 'bypass' }); tell(1, { do: 'constructor' }); tell(9, { do: 'stop' }); // not the page's to do, or no such tab
  tell(1, { do: 'say', text: 'and the tax?', extra: 1 }); tell(1, { do: 'pick', id: 'q7', at: 0, row: 1 }); tell(1, { do: 'stop' });
  expect(await until(() => heard.filter((m) => m.t === 'said').length === 3)).toBe(true);
  expect(readFileSync(acts, 'utf8').trim().split('\n')).toEqual(['1 {"t":"act","do":"say","text":"and the tax?"}', '1 {"t":"act","do":"pick","id":"q7","at":0,"row":1}', '1 {"t":"act","do":"stop"}']);
  process.emit('SIGTERM'); await Promise.race([done, Bun.sleep(10_000)]); ws.close();
}, 30_000);

// The whole way, with the real app behind two tabs and a pretend model: a message to the tab not shown is sent and answered,
// the question it then asks comes to the page, your own words answer it, and the step's name is the model's own.
test('the real app: a message and an answer from the page reach a chat that is not the one shown', async () => {
  const { cwd, env } = setup();
  const fake = await startFakeServer([{ tool: { name: 'Bash', args: { command: 'echo hi', description: 'Say hi in the shell' } } }, { tool: { name: 'Ask', args: { question: 'Which colour?', options: ['Red', 'Blue'] } } }, { text: 'Green it is.' }], { route: (r) => (JSON.stringify(r).includes('paint the door') ? null : { text: 'ok' }) });
  let url = null;
  const done = runWindow({ folder: cwd, open: false, command: [process.execPath, join(import.meta.dir, '..', 'src', 'cli.jsx'), '--no-flows', '--mode', 'bypass'], env: { ...process.env, ...env, HEARTH_CODE_DEV_URL: fake.url, HEARTH_CODE_WINDOW_NOTIFY: 'off', HEARTH_CODE_MEMORY_SAVE: 'off' }, onUrl: (u) => { url = u; }, say: () => {}, another: () => {} });
  let a = null;
  const until = async (f) => { for (let i = 0; i < 300; i++) { if (url) { a = await (await fetch(url.replace('/?', '/places/agents?'))).json(); if (f(a)) return true; } await Bun.sleep(100); } return false; };
  expect(await until((x) => x.tabs[0]?.state === 'idle')).toBe(true);
  const ws = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?')); await new Promise((r) => { ws.onopen = r; });
  const tell = (act) => ws.send(JSON.stringify({ t: 'tab', op: 'act', id: 1, act }));
  ws.send(JSON.stringify({ t: 'tab', op: 'new' }));
  expect(await until((x) => x.active === 2 && x.tabs[1]?.state === 'idle')).toBe(true);
  tell({ do: 'say', text: 'paint the door' });
  expect([await until((x) => x.tabs[0].question), a.tabs[0].question?.text, a.active]).toEqual([true, 'Which colour?', 2]);
  expect(a.tabs[0]).toMatchObject({ kind: 'needs', title: 'paint the door', turns: [{ ask: 'paint the door', end: 'asks' }] });
  expect(a.tabs[0].acts.find((x) => x.arg === 'echo hi')?.say).toBe('Say hi in the shell');
  tell({ do: 'pick', id: a.tabs[0].question.id, text: 'green' });
  expect([await until((x) => x.tabs[0].kind === 'done'), a.tabs[0].said, a.tabs[1].kind]).toEqual([true, 'Green it is.', 'new']);
  expect(JSON.stringify(fake.requests.at(-1))).toContain('green');
  ws.close(); process.emit('SIGTERM'); await Promise.race([done, Bun.sleep(12_000)]); fake.close?.();
}, 90_000);
