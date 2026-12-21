// A steady, smaller prompt on hearth (20 Dec 2026, the owner's picks 2, 3, 4 and 5 of the prompt-size report, from 46
// minutes of the M2's coder: 28 whole reads of a chat again, 49 of the 58 minutes spent waiting for a first word).
//   2. each tool result small as it comes in (about 1,500 tokens, a command's about 1,000 with its end kept, the whole saved);
//   3. no trims in the middle of a chat (no-rereads.test.mjs, hearth-tools-kept.test.mjs, hearth-fit.test.mjs);
//   4. a picture left out once stays a line, so a message never changes back and forth;
//   5. a third long chat at once on hearth from this Mac is told it may push another off a fast seat.
import { test, expect, beforeEach } from 'bun:test';
import { mkdtempSync, realpathSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.HEARTH_CODE_HOME ??= mkdtempSync(join(tmpdir(), 'hearth-code-steady-home-'));
process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
const { Agent } = await import('../src/agent/agent.mjs');
const { openAIMessages, ollamaMessages, keptImages } = await import('../src/agent/images.mjs');
const { prepare, execute } = await import('../src/agent/tools.mjs');
const { cutEnds } = await import('../src/agent/tools-web.mjs');
const { RESULT_SMALL, BASH_SMALL } = await import('../src/agent/agent-said.mjs');
const { LONG_CHAT, markLong, clearLong, longChatsWords } = await import('../src/agent/long-chats.mjs');
const { MODELS, DEFAULT_MODEL, setEndpoint, dropEndpoint } = await import('../../models/index.mjs');

const pic = (n) => ({ path: `~/Desktop/shot-${n}.png`, mime: 'image/png', data: `data-${n}`, w: 1280, h: 800 });
const shown = (msg) => (Array.isArray(msg.content) ? msg.content.filter((p) => p.type === 'image_url').length : 0);

test('a picture left out once stays a line: a later picture and a trim that takes it away leave the first message as it was', () => {
  // A chat that begins with four screenshots, as the one that went 83k, 115k, 83k, 116k, 84k that morning.
  const first = { role: 'user', content: 'look at these', images: [pic(1), pic(2), pic(3), pic(4)] };
  const messages = [{ role: 'system', content: 'x' }, first, { role: 'assistant', content: 'ok' }];
  const one = openAIMessages(messages);
  expect(shown(one[1])).toBe(3); // the latest three go; the first is a line
  expect(one[1].content[0].text).toContain('[a picture shown earlier: ~/Desktop/shot-1.png');
  // A Read brings a fifth picture: the second screenshot becomes a line too (one change, the only one).
  const read = { role: 'tool', tool_call_id: 'r1', content: 'shot-5.png', images: [pic(5)] };
  messages.push({ role: 'assistant', content: '', tool_calls: [{ id: 'r1', type: 'function', function: { name: 'Read', arguments: '{"path":"shot-5.png"}' } }] }, read);
  const two = openAIMessages(messages);
  expect(shown(two[1])).toBe(2);
  // The trim takes that result away: before, the second screenshot came back and the whole chat was read again. Now the
  // first message is word for word what it was in the request before.
  messages.splice(3, 2);
  const three = openAIMessages(messages);
  expect(JSON.stringify(three[1])).toBe(JSON.stringify(two[1]));
  // Ollama's own shape keeps the same pictures, and the marks are on the chat's own messages (they are saved with it).
  expect(ollamaMessages(messages)[1].images).toEqual(['data-3', 'data-4']);
  expect(first.images.map((i) => Boolean(i.dropped))).toEqual([true, true, false, false]);
  expect([...keptImages(messages)].map((i) => i.data)).toEqual(['data-4', 'data-3']);
});

test("a chat's own messages carry the marks through the step that sends them", () => {
  const a = new Agent({ url: 'http://127.0.0.1:1', model: MODELS[DEFAULT_MODEL], cwd: realpathSync(tmpdir()), system: 'x', memory: false, flows: false, thinking: false });
  a.messages.push({ role: 'user', content: 'see', images: [pic(1), pic(2), pic(3), pic(4)] });
  openAIMessages(a.withTurnNotes(a.messages));
  expect(a.messages[1].images.filter((i) => i.dropped).length).toBe(1);
});

test('on hearth a tool result is small as it comes in; a file you attach and other services keep the old room', () => {
  const HEARTH = 'http://127.0.0.1:7/steady';
  setEndpoint(HEARTH, { remote: true, kind: 'openai', ollama: true, hearth: true, model: 'hearth' });
  const make = (url) => new Agent({ url, model: { ...MODELS[DEFAULT_MODEL], remote: { model: 'hearth' } }, cwd: realpathSync(tmpdir()), system: 'x', ctx: 131072, memory: false, flows: false, thinking: false });
  try {
    const h = make(HEARTH);
    expect(h.maxResultChars).toBe(30_000); // what a file you attach still keeps
    expect(h.toolResultChars).toBe(RESULT_SMALL);
    expect(h.bashResultChars).toBe(BASH_SMALL);
    const was = process.env.HEARTH_CODE_SMALL_RESULTS;
    process.env.HEARTH_CODE_SMALL_RESULTS = 'off';
    expect(h.toolResultChars).toBe(30_000);
    expect(h.bashResultChars).toBe(null);
    if (was === undefined) delete process.env.HEARTH_CODE_SMALL_RESULTS; else process.env.HEARTH_CODE_SMALL_RESULTS = was;
    const other = make('http://127.0.0.1:8/other');
    expect(other.toolResultChars).toBe(other.maxResultChars);
    expect(other.bashResultChars).toBe(null);
  } finally { dropEndpoint(HEARTH); }
});

test("a command's long output keeps its start and its end, and the whole is saved to Read", async () => {
  process.env.HEARTH_CODE_SCRIPTS_DIR = mkdtempSync(join(tmpdir(), 'hearth-code-steady-scripts-'));
  const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-steady-'));
  const env = { cwd, maxResultChars: RESULT_SMALL, bashChars: BASH_SMALL, bash: { maxLines: 400 } };
  const args = { command: `for i in $(seq 1 300); do echo "line $i of the build log, long enough to count"; done; echo "TOTAL: 2 failed, 298 passed"` };
  const r = await execute('Bash', args, prepare('Bash', args, env), env);
  const [shownPart] = r.text.split('\n(The whole output');
  expect(shownPart.length).toBeLessThanOrEqual(BASH_SMALL + 80);
  expect(r.text).toContain('line 1 of the build log');
  expect(r.text).toContain('TOTAL: 2 failed, 298 passed'); // the end, where a failure or a count is
  expect(r.text).toMatch(/characters cut here/);
  const saved = /is saved as (SCRIPTS\/out-\d+\.txt)/.exec(r.text)?.[1];
  expect(saved).toBeTruthy();
  const file = join(process.env.HEARTH_CODE_SCRIPTS_DIR, saved.slice('SCRIPTS/'.length));
  expect(existsSync(file)).toBe(true);
  expect(readFileSync(file, 'utf8')).toContain('line 150 of the build log');
  // Without the hearth room it is as before: the start kept, up to the old limit.
  const wide = { cwd, maxResultChars: 30_000, bash: { maxLines: 400 } };
  const w = await execute('Bash', args, prepare('Bash', args, wide), wide);
  expect(w.text).not.toMatch(/characters cut here/);
  delete process.env.HEARTH_CODE_SCRIPTS_DIR;
}, 30_000);

test('cutEnds keeps a third at the start and the rest at the end, on whole lines', () => {
  const text = Array.from({ length: 200 }, (_, i) => `row ${i + 1}`).join('\n');
  const out = cutEnds(text, 600);
  expect(out.length).toBeLessThan(700);
  expect(out.startsWith('row 1\n')).toBe(true);
  expect(out.endsWith('row 200')).toBe(true);
  expect(out).toMatch(/\n… \([\d,]+ characters cut here\) …\nrow \d+\n/);
  expect(cutEnds('short', 600)).toBe('short');
});

let home;
beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'hearth-code-long-chats-')); });

test('long chats on this Mac: each says it is working, the third is counted, and one that ended or whose process is gone is not', () => {
  const file = join(home, 'long-chats.json');
  const now = Date.now();
  expect(markLong('1:a', { tokens: 90_000, now, file })).toBe(0);
  expect(markLong('1:b', { tokens: 80_000, now, file })).toBe(1);
  expect(markLong('1:c', { tokens: 70_000, now, file })).toBe(2);
  expect(markLong('1:c', { tokens: 71_000, now, file })).toBe(2); // the same chat again is not another
  clearLong('1:a', { now, file });
  expect(markLong('1:c', { tokens: 72_000, now, file })).toBe(1);
  // a chat that hasn't said so for three minutes is over, and so is one whose process is gone
  expect(markLong('1:d', { tokens: 70_000, now: now + 4 * 60_000, file })).toBe(0);
  markLong('9:e', { tokens: 70_000, now, file, pid: 2 ** 22 + 12345 });
  expect(markLong('1:f', { tokens: 70_000, now, file })).toBe(1);
  expect(longChatsWords(2)).toMatch(/^2 other long chats are working on hearth from this Mac\. Its fast servers have 2 seats each/);
});

test('on hearth the third long chat is told once a conversation; a short chat, a helper and another service are not', () => {
  const was = process.env.HEARTH_CODE_HOME;
  process.env.HEARTH_CODE_HOME = home;
  const HEARTH = 'http://127.0.0.1:7/long';
  setEndpoint(HEARTH, { remote: true, kind: 'openai', ollama: true, hearth: true, model: 'hearth' });
  try {
    const now = Date.now();
    markLong('x:1', { tokens: 90_000, now });
    markLong('x:2', { tokens: 90_000, now });
    const make = (url, o = {}) => Object.assign(new Agent({ url, model: { ...MODELS[DEFAULT_MODEL], remote: { model: 'hearth' } }, cwd: realpathSync(tmpdir()), system: 'x', ctx: 131072, memory: false, flows: false, thinking: false }), o);
    const said = (a) => { const out = []; a.on('note', (e) => out.push(e.text)); return out; };
    const long = make(HEARTH, { turn: {} });
    const notes = said(long);
    long.ctxUsed = LONG_CHAT + 5_000;
    long.longChatCheck();
    long.longChatCheck();
    expect(notes.filter((t) => /other long chats are working on hearth/.test(t)).length).toBe(1);
    long.longChatDone();
    // your next message in the same chat: not said again; a new conversation in the window: said once more
    long.turn = {};
    long.longChatCheck();
    expect(notes.length).toBe(1);
    long.longChatDone();
    long.conversation = 'another';
    long.turn = {};
    long.longChatCheck();
    expect(notes.length).toBe(2);
    long.longChatDone();
    for (const a of [make(HEARTH, { turn: {}, ctxUsed: 20_000 }), make(HEARTH, { turn: {}, ctxUsed: LONG_CHAT + 5_000, isHelper: true }), make('http://127.0.0.1:8/else', { turn: {}, ctxUsed: LONG_CHAT + 5_000 })]) {
      const n = said(a);
      a.longChatCheck();
      expect(n).toEqual([]);
    }
  } finally {
    dropEndpoint(HEARTH);
    if (was === undefined) delete process.env.HEARTH_CODE_HOME; else process.env.HEARTH_CODE_HOME = was;
  }
});
