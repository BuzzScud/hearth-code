// Compact that works (22 Dec 2026, the owner: "when I click compact it doesn't work correctly and reduce"). Four things were
// wrong, found on a stand-in: the count the window shows came only after a reply, so a summary left it at the old number;
// while a summary was written the app did not count as busy, so a message sent then went on the old conversation and
// started a second summary; esc could not stop a summary (no stop of its own: up to the 20-minute first-word limit); and
// /compact while a reply ran was turned away with a notice the window never drew. Their picks: it waits for the reply
// ("like Claude Code"), the model carries on the task after it, and a note, the number and a toast say what it freed.
import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Agent } from '../src/agent/agent.mjs';
import { systemPrompt } from '../src/agent/prompt.mjs';
import { MODELS, DEFAULT_MODEL } from '../../models/index.mjs';
import { startFakeServer } from './fake-server.mjs';
import { slashSession } from '../src/app/slash-session.mjs';
import { runPart, messageQueue } from '../src/app/app-run.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isSummary = (j) => String(j.messages?.[0]?.content ?? '').startsWith('You summarize a coding session');
const NOTES = 'GOAL: a --json flag. DONE: read export.mjs. WORKED OUT: nothing yet. NEXT: add the flag.';

// A real agent on a stand-in server after one short task, with a long tool result in its conversation (87k tokens).
async function bigChat({ summary = NOTES, slow = false } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-compact-'));
  cpSync(join(import.meta.dir, '..', 'demo-project'), cwd, { recursive: true });
  const summaries = [];
  const fake = await startFakeServer([{ tool: { name: 'Read', args: { path: 'export.mjs' } } }, { text: 'Looked.' }], {
    delayMs: slow ? 15 : 2, chunk: slow ? 2 : 6,
    route: (j) => (isSummary(j) ? (summaries.push(j), { text: summary }) : null),
  });
  const agent = new Agent({ url: fake.url, model: MODELS[DEFAULT_MODEL], cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: false, ctx: 131072, mode: 'bypass', flows: false, verify: false, confirmPlan: false, ask: async () => ({ choice: 'yes' }) });
  await agent.send('add a --json flag to export.mjs');
  agent.messages.push({ role: 'assistant', content: '', tool_calls: [{ id: 'c9', type: 'function', function: { name: 'Read', arguments: '{"path":"big.txt"}' } }] });
  agent.messages.push({ role: 'tool', tool_call_id: 'c9', content: 'x'.repeat(300000) });
  agent.ledger.recount(agent.messages);
  return { agent, fake, summaries };
}

test('a compact sends the new count at once, with the count before and after it', async () => {
  const { agent, fake } = await bigChat();
  const before = agent.ctxUsed;
  const stats = [], done = [];
  agent.on('stats', (s) => stats.push(s));
  agent.on('compacted', (e) => done.push(e));
  expect(await agent.compact()).toBe(true);
  await fake.close();
  expect(before).toBeGreaterThan(80000);
  expect(agent.ctxUsed).toBeLessThan(10000);
  // the window's number (App.jsx stats → bridge.mjs meterOf) drops now, not after the next reply
  expect(stats.at(-1)?.ctxUsed).toBe(agent.ctxUsed);
  expect(done).toHaveLength(1);
  expect(done[0]).toMatchObject({ from: before, to: agent.ctxUsed });
});

test('while a summary is written the agent is not idle, and a second ask waits for it: one summary, not two', async () => {
  const { agent, fake, summaries } = await bigChat({ slow: true });
  const first = agent.compact();
  await sleep(40);
  expect(agent.idle()).toBe(false); // what a message, a background job's wake and the busy gate go by
  const second = agent.compact();
  expect(await first).toBe(true);
  await second;
  await fake.close();
  expect(summaries).toHaveLength(1);
  expect(agent.idle()).toBe(true);
});

test('a message sent to the agent while a summary is written waits for it, and is read with the smaller conversation', async () => {
  const { agent, fake } = await bigChat({ slow: true });
  const order = [];
  agent.on('compacted', () => order.push('summary done'));
  agent.on('turn-start', () => order.push('reply starts'));
  const summing = agent.compact();
  await sleep(30);
  const reply = agent.send('what does export.mjs do?');
  await Promise.all([summing, reply]);
  await fake.close();
  expect(order).toEqual(['summary done', 'reply starts']);
  expect(agent.messages.some((m) => m.role === 'assistant' && String(m.content).includes('My memory filled up'))).toBe(true);
  expect(agent.messages.some((m) => m.role === 'tool' && String(m.content).length > 100000)).toBe(false);
});

test('a summary that comes back empty leaves the conversation as it was', async () => {
  const { agent, fake } = await bigChat({ summary: '' });
  const was = agent.messages.length, used = agent.ctxUsed;
  const notes = [];
  agent.on('note', (n) => notes.push(n.text));
  expect(await agent.compact()).toBe(false);
  await fake.close();
  expect([agent.messages.length, agent.ctxUsed]).toEqual([was, used]);
  expect(notes).toContain('The summary came back empty: the conversation is as it was.');
});

test('a summary stopped part way leaves the conversation as it was', async () => {
  const { agent, fake } = await bigChat({ slow: true });
  const was = agent.messages.length;
  const ac = new AbortController();
  const going = agent.compact(ac.signal);
  await sleep(40);
  ac.abort();
  await expect(going).rejects.toBeDefined();
  await fake.close();
  expect(agent.messages.length).toBe(was);
  expect(agent.idle()).toBe(true);
});

// The app's side, on a stand-in agent: a `self` with what /compact uses, anything else a no-op.
function app({ busy = false, said = 10 } = {}) {
  const agent = new EventEmitter();
  Object.assign(agent, { busy, sending: false, compacting: null, messages: [], said: () => said, compact: null });
  const state = { live: { phase: busy ? 'working' : 'idle' }, perm: null, starting: false };
  const got = { flash: [], notes: [], sent: [], slash: [], wake: 0, after: [] };
  const own = {
    agent, S: { current: state },
    queuedRef: messageQueue(), setQueued: () => {},
    compactAfterRef: { current: null }, setCompactAfter: (v) => got.after.push(v),
    abortRef: { current: null }, jobWakeRef: { current: () => { got.wake++; } },
    agentRef: { current: agent }, monthRef: { current: {} }, sessionTokens: { current: 0 }, lastCheck: { current: null }, turnSpend: { current: null },
    railOn: { current: false }, pre: { current: null }, copyRef: { current: null }, switchBackRef: { current: null }, agentsRef: { current: null },
    flash: (t) => got.flash.push(t), push: (it) => { if (it.type === 'note') got.notes.push(it.text); },
    setLive: (f) => { state.live = typeof f === 'function' ? f(state.live) : f; },
    sendPrompt: (q) => got.sent.push(q), runSlash: (l) => got.slash.push(l), modelOffNow: () => false,
  };
  const self = new Proxy(own, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' ? () => {} : undefined) });
  return { self, agent, state, got, slash: slashSession(self) };
}

test('/compact while a reply runs waits for the reply to end; asked again it is taken back', async () => {
  const a = app({ busy: true });
  await a.slash('compact', '', true, '/compact');
  expect(a.self.compactAfterRef.current).toEqual({ arg: '' });
  expect(a.got.flash).toEqual(['Compact after this reply: it runs when this reply ends']);
  await a.slash('compact', '', true, '/compact');
  expect(a.self.compactAfterRef.current).toBe(null);
  expect(a.got.after).toEqual([{ arg: '' }, null]);
  expect(a.got.flash.at(-1)).toBe('Compact after this reply: cancelled');
});

test('/compact gives the summary its own stop: esc stops it, it says so, and what you typed meanwhile goes after', async () => {
  const a = app();
  let signal = null;
  a.agent.compact = (s) => { signal = s; a.agent.compacting = new Promise(() => {}); return new Promise((ok, bad) => s.addEventListener('abort', () => bad(new Error('aborted')))); };
  const going = a.slash('compact', '', false, '/compact');
  await sleep(5);
  expect(a.state.live.verb).toBe('Compacting');
  expect(a.self.abortRef.current?.signal).toBe(signal); // what esc stops (app-run.mjs interruptFn)
  a.self.queuedRef.current = 'what does export.mjs do?'; // typed while it worked (app-keys.mjs queues it)
  a.agent.compacting = null;
  a.self.abortRef.current.abort();
  await going;
  await sleep(80);
  expect(a.got.notes).toEqual(['Compact stopped: the conversation is as it was.']);
  expect(a.state.live.phase).toBe('idle');
  expect(a.self.abortRef.current).toBe(null);
  expect(a.got.sent).toEqual(['what does export.mjs do?']);
});

test('a message typed while a summary is written waits in the queue, then goes on the smaller conversation', async () => {
  const a = app();
  let finish;
  a.agent.compact = () => { a.agent.compacting = new Promise(() => {}); return new Promise((ok) => { finish = () => { a.agent.compacting = null; ok(true); }; }); };
  const going = a.slash('compact', '', false, '/compact');
  await sleep(5);
  a.self.queuedRef.current = 'now add the flag';
  expect(a.got.sent).toEqual([]);
  finish();
  await going;
  await sleep(80);
  expect(a.got.sent).toEqual(['now add the flag']);
});

test('when the reply ends the waiting compact runs before what was typed meanwhile; a reply you stopped drops it', async () => {
  const a = app({ busy: true });
  const off = runPart(a.self).agentEvents();
  a.self.compactAfterRef.current = { arg: 'keep the test names' };
  a.self.queuedRef.current = 'then add the flag';
  a.agent.busy = false;
  a.agent.emit('turn-end', { reason: 'done', secs: 3, steps: 2 });
  await sleep(150);
  expect(a.got.slash).toEqual(['/compact keep the test names']);
  expect(a.got.sent).toEqual([]); // it waits for the summary (slash-session.mjs sends it after)
  expect(a.self.queuedRef.current).toBe('then add the flag');
  expect(a.self.compactAfterRef.current).toBe(null);
  // stopped with esc: dropped, said, and what was typed goes as before
  a.self.compactAfterRef.current = { arg: '' };
  a.self.queuedRef.current = null;
  a.agent.emit('turn-end', { reason: 'interrupted', secs: 1, steps: 1 });
  await sleep(150);
  expect(a.got.slash).toHaveLength(1);
  expect(a.got.notes).toContain('Compact after this reply: dropped, the reply was stopped');
  off();
});

test('a message sent while a summary is written is queued, not sent on the old conversation', async () => {
  const { keysPart } = await import('../src/app/app-keys.mjs');
  const a = app();
  const history = [];
  Object.assign(a.self, { setInput: () => {}, setShowShortcuts: () => {}, histIdx: { current: null }, answerRef: { current: null }, historyRef: { current: history }, setTip: () => {}, cwd: mkdtempSync(join(tmpdir(), 'hearth-code-compact-keys-')) });
  const queued = [];
  a.self.setQueued = (v) => queued.push(v);
  a.agent.compacting = new Promise(() => {}); // /compact is writing its summary
  keysPart(a.self).submitFn('now add the flag');
  expect(a.got.sent).toEqual([]);
  expect(a.self.queuedRef.current).toBe('now add the flag');
  expect(queued).toEqual(['now add the flag']);
});
