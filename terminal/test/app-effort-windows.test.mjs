// Each window keeps its own Effort: on hearth a pick in one window is where a NEW window starts, never a change to
// another one already open (it used to follow within 2 s, app-watch.mjs). A reconnect or a switch back keeps the
// window's own, and a conversation opened again comes back at the Effort it was saved with.
import { test, expect } from 'bun:test';
import { writeFileSync, readFileSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { runInPty } from './pty.mjs';
import { setup, ON_REMOTE, quit } from './app-setup.mjs';
import { modelPart } from '../src/app/app-model.mjs';

const NAME = 'hearth-4.0';
const NO_ENV_KEYS = { HEARTH_CODE_REMOTE_KEYSTORE: 'file', HEARTH_CODE_REMOTE_KEY: '', HEARTH_CODE_THINK_BUDGET: '' };
// A stand-in for hearth's door (it answers Ollama's own calls too): a model that thinks; each chat's think kept, with
// the window it came from (the words "from A", "from B", "from C" in what it was sent).
const door = () => new Promise((ok) => {
  const chats = [];
  const srv = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    const body = b ? JSON.parse(b) : {};
    const json = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    const details = { family: 'qwen35', parameter_size: '27B', quantization_level: 'Q4' };
    if (req.url === '/api/version') return json(200, { version: '0.40.11' });
    if (req.url === '/api/tags') return json(200, { models: [{ name: NAME, size: 16e9, details }] });
    if (req.url === '/api/ps') return json(200, { models: [{ name: NAME, size: 17e9, context_length: 65536 }] });
    if (req.url === '/api/show') return json(200, { details, model_info: { 'qwen35.context_length': 262144 }, capabilities: ['completion', 'tools', 'thinking'] });
    if (req.url === '/api/generate') return json(200, { model: NAME, response: '', done: true, done_reason: 'load' });
    if (req.url === '/v1/models') return json(200, { object: 'list', data: [{ id: NAME, object: 'model' }] });
    if (req.url === '/api/chat') {
      if (!body.stream) return json(200, { model: NAME, message: { role: 'assistant', content: 'ready' }, done: true });
      const last = JSON.stringify((body.messages ?? []).filter((m) => m.role === 'user').at(-1) ?? '');
      chats.push({ think: body.think ?? null, who: /from ([ABC])/.exec(last)?.[1] ?? '?' });
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.write(`${JSON.stringify({ model: NAME, message: { role: 'assistant', content: 'ok, got it.' }, done: false })}\n`);
      res.write(`${JSON.stringify({ model: NAME, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 90, eval_count: 3 })}\n`);
      return res.end();
    }
    json(404, { error: 'not found' });
  });
  srv.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}`, chats, close: () => new Promise((d) => { srv.closeAllConnections?.(); srv.close(d); }) }));
});
// One home on hearth's stand-in, and a second folder (two windows in one folder would make a copy first), both trusted.
function home(url) {
  const { cwd, env, base } = setup();
  const r0 = { source: 'hearth', address: url, port: null, connect: 'http', kind: 'openai', model: NAME, context: 0, key: false, keyEnd: '', keyId: 'hearth' };
  writeFileSync(join(base, 'home', 'settings.json'), JSON.stringify({ remote: { ...r0, use: true }, remotes: { hearth: r0 } }));
  const cwd2 = join(base, 'project-2');
  cpSync(cwd, cwd2, { recursive: true });
  writeFileSync(join(base, 'home', 'trust.json'), JSON.stringify({ [cwd]: new Date().toISOString(), [cwd2]: new Date().toISOString() }));
  return { cwd, cwd2, base, env: { ...env, ...NO_ENV_KEYS }, settings: () => JSON.parse(readFileSync(join(base, 'home', 'settings.json'), 'utf8')) };
}
const open = (cwd, env, steps, args = []) => runInPty({ cwd, env, args: ['--no-flows', ...args], rows: 40, cols: 160, timeoutMs: 60_000, steps: [{ wait: ON_REMOTE, ms: 20_000 }, { sleep: 300 }, ...steps, ...quit] });
const say = (words) => [{ type: words }, { key: 'enter' }, { wait: 'ok, got it' }, { sleep: 400 }];

test('two windows: B on Low stays on Low when A picks High; a new window starts on High, the last pick', async () => {
  const srv = await door();
  const h = home(srv.url);
  const B = open(h.cwd, h.env, [{ type: '/effort low' }, { key: 'enter' }, { wait: 'Effort is low' }, { sleep: 9000 }, { snapshot: 'b' }, ...say('hello from B')]);
  const A = open(h.cwd2, h.env, [{ sleep: 4000 }, { type: '/effort high' }, { key: 'enter' }, { wait: 'Effort is high' }, { sleep: 300 }, { snapshot: 'a' }, ...say('hello from A'), { sleep: 6000 }]);
  const [a, b] = await Promise.all([A, B]);
  const picked = h.settings().remote.tuned[NAME].level;
  const C = await open(h.cwd2, h.env, [{ snapshot: 'c' }, ...say('hello from C')]);
  await srv.close();
  const flat = (x) => x.replace(/\s+/g, ' ');
  // nothing moved in either window: no "changed … in another window" line for its Thinking
  expect(flat(b.snapshots.b)).not.toContain('Thinking High');
  expect(flat(a.snapshots.a)).not.toContain('Thinking Low');
  // each window's request at its own Effort
  const thinkOf = (who) => srv.chats.filter((c) => c.who === who).map((c) => c.think);
  expect(thinkOf('B')).toEqual(['low']);
  expect(thinkOf('A')).toEqual(['high']);
  // the last pick (A's) is where a new window starts
  expect(picked).toBe('high');
  expect(flat(C.snapshots.c)).toContain('effort high');
  expect(thinkOf('C')).toEqual(['high']);
}, 120_000);

test('a conversation opened again comes back at the Effort it was saved with, not the last one picked elsewhere', async () => {
  const srv = await door();
  const h = home(srv.url);
  await open(h.cwd, h.env, [{ type: '/effort low' }, { key: 'enter' }, { wait: 'Effort is low' }, { sleep: 200 }, ...say('hello from A'), { sleep: 800 }]);
  // another window picked High meanwhile
  const f = join(h.base, 'home', 'settings.json'), j = h.settings();
  for (const svc of [j.remote, j.remotes.hearth]) svc.tuned = { ...(svc.tuned ?? {}), [NAME]: { level: 'high' } };
  writeFileSync(f, JSON.stringify(j));
  await open(h.cwd, h.env, [...say('again from A')], ['--continue']);
  await srv.close();
  expect(srv.chats.map((c) => c.think)).toEqual(['low', 'low']);
}, 120_000);

test('a new chat in a window (--level, from its tab) and a window restarted on an update (--effort low --level low) keep their level, not the last one picked elsewhere', async () => {
  const srv = await door();
  const h = home(srv.url);
  const f = join(h.base, 'home', 'settings.json'), j = h.settings();
  for (const svc of [j.remote, j.remotes.hearth]) svc.tuned = { [NAME]: { level: 'high' } }; // another window picked High last
  writeFileSync(f, JSON.stringify(j));
  await open(h.cwd, h.env, [...say('hello from A')], ['--level', 'medium']); // a new chat from a tab on Medium
  await open(h.cwd2, h.env, [...say('hello from B')], ['--effort', 'low', '--level', 'low']); // a restart of a window on Low
  await open(h.cwd2, h.env, [...say('hello from C')]); // a new window: the last pick
  await srv.close();
  const thinkOf = (who) => srv.chats.filter((c) => c.who === who).map((c) => c.think);
  expect([thinkOf('A'), thinkOf('B'), thinkOf('C')]).toEqual([['medium'], ['low'], ['high']]);
  expect(h.settings().remote.tuned[NAME].level).toBe('high'); // nothing of theirs was saved for the other windows
}, 120_000);

// The window's own level, in the code (app-model.mjs ownLevel, saveOwnLevel, useLevel), with a stand-in window.
const LEVELS = ['off', 'low', 'medium', 'high', 'extra'].map((id) => ({ id, label: id, effort: id === 'off' ? null : id }));
const M = { remote: { model: NAME }, thinkingLevels: LEVELS, thinkingDefault: true, thinkingEffort: 'medium' };
function standIn() {
  const calls = [];
  const self = { levelsRef: { current: {} }, opts: {}, agent: { model: M, thinking: true, effort: 'medium' }, model: M, settings: { remote: { source: 'hearth', tuned: {} } } };
  self.setThinking = (on, eff, o) => { calls.push([on, eff, o?.target === null ? 'window only' : 'saved']); self.agent.thinking = on; if (eff) self.agent.effort = eff; };
  return { self, calls, part: modelPart(self) };
}

test('ownLevel: a window takes the last pick once, then keeps its own whatever is saved since; useLevel sets this window only', () => {
  const { self, calls, part } = standIn();
  // coming into use: the last pick anywhere (High), which becomes this window's
  part.ownLevel(M, { level: 'high' });
  expect(calls).toEqual([[true, 'high', 'window only']]);
  expect(self.levelsRef.current).toEqual({ [NAME]: 'high' });
  // a reconnect after another window saved Low: this window stays on High
  part.ownLevel(M, { level: 'low' });
  expect(calls.length).toBe(1);
  expect(self.agent.effort).toBe('high');
  // a conversation opened at Low: this window only
  part.useLevel('low');
  expect(calls.at(-1)).toEqual([true, 'low', 'window only']);
  expect(self.levelsRef.current[NAME]).toBe('low');
  // a level the model does not have changes nothing
  part.useLevel('turbo');
  expect(self.levelsRef.current[NAME]).toBe('low');
});

test('useLevel before the model is up: kept, and taken as it comes into use', () => {
  const { self, calls, part } = standIn();
  self.agent.model = { remote: { model: NAME } };
  self.model = { remote: { model: NAME } }; // not connected yet: no levels
  part.useLevel('extra');
  expect(calls).toEqual([]);
  expect(self.levelsRef.current[NAME]).toBe('extra');
  self.agent.model = M;
  part.ownLevel(M, { level: 'low' });
  expect(calls).toEqual([[true, 'extra', 'window only']]);
});
