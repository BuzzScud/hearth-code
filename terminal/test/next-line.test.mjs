// The model's "Next: …" line (next-line.mjs, 2 Jan 2027): on a service that sends a tool call only once it is whole (an
// Ollama service, hearth's door), the model gets one more Tool use line asking for it; the line is read off the end of
// its words; and in the app it goes with the step it names instead of being a line said between steps.
import { test, expect } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startFakeServer } from './fake-server.mjs';
import { runInPty } from './pty.mjs';
import { T, setup, quit } from './app-setup.mjs';

process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
const { NEXT_LINE, nextLineOf } = await import('../src/agent/next-line.mjs');
const { systemPrompt } = await import('../src/agent/prompt.mjs');
const { Agent } = await import('../src/agent/agent.mjs');
const { helperPrompt } = await import('../src/agent/agent-said.mjs');
const { URL_MODEL, setEndpoint, dropEndpoint } = await import('../../models/index.mjs');

test('the line read off the end of its words: what follows "Next:", and what it said before it', () => {
  expect(nextLineOf('Next: writing login.js, the sign-in form')).toEqual({ line: 'writing login.js, the sign-in form', rest: '' });
  expect(nextLineOf('The form goes on the home page.\n\nNext: **editing** index.html  \n')).toEqual({ line: 'editing index.html', rest: 'The form goes on the home page.' });
  expect(nextLineOf('**Next:** running the tests')?.line).toBe('running the tests');
  expect(nextLineOf('next : reading `cart.mjs`')?.line).toBe('reading cart.mjs');
  // only its last line, only at the start of that line, and never an empty one
  for (const t of ['Next: reading it\nand then more', 'The next: step', 'Nextly, the tests', 'Next:', 'Next:   ', '', null, undefined]) expect(nextLineOf(t)).toBe(null);
});

test('the model gets the line only where asked, on either set of instructions', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-next-'));
  expect(NEXT_LINE).toMatch(/^- Before each tool call, write one short line that starts with "Next:"/);
  expect(systemPrompt({ cwd, git: 'none', nextLine: true })).toContain(`\n${NEXT_LINE}\n`);
  expect(systemPrompt({ cwd, git: 'none', set: 'remote', nextLine: true })).toContain(`\n${NEXT_LINE}\n`);
  expect(systemPrompt({ cwd, git: 'none' })).not.toContain(NEXT_LINE);
  expect(systemPrompt({ cwd, git: 'none', set: 'remote' })).not.toContain(NEXT_LINE);
});

test('an agent on an Ollama service gets it with its next message; one elsewhere, or a helper, does not', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-next-'));
  const url = 'http://127.0.0.1:9/next-line-test';
  const make = (o = {}) => new Agent({ url, model: { ...URL_MODEL, remote: { model: 'qwen' } }, cwd, system: systemPrompt({ cwd, git: 'none' }), memory: false, flows: false, way: 'app', instructions: 'local', ...o });
  try {
    setEndpoint(url, { remote: true, kind: 'ollama', key: null, model: 'qwen', label: 'svc', ollama: true });
    const a = make();
    expect(a.nextLineNow()).toBe(true);
    a.loadChanges();
    expect(a.messages[0].content).toContain(NEXT_LINE);
    // a helper (agent-helpers.mjs marks it once made): not asked, and the conversation's line is not handed to it
    const helper = Object.assign(make(), { isHelper: true });
    expect(helper.nextLineNow()).toBe(false);
    expect(helperPrompt(a.messages[0].content, 'explore')).not.toContain(NEXT_LINE);
    expect(helperPrompt(a.messages[0].content, 'explore')).toContain('# You are a helper');
    // the same conversation on a service that streams its calls: the line goes with the next message
    setEndpoint(url, { remote: true, kind: 'llama', key: null, model: 'qwen', label: 'svc' });
    expect(a.nextLineNow()).toBe(false);
    a.loadChanges();
    expect(a.messages[0].content).not.toContain(NEXT_LINE);
  } finally { dropEndpoint(url); }
});

// The newest conversation file in the home's sessions folder.
function saved(home) {
  const dir = join(home, 'sessions');
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).flatMap((d) => readdirSync(join(dir, d)).filter((f) => f.endsWith('.json')).map((f) => join(dir, d, f)));
  return files.length ? JSON.parse(readFileSync(files.sort().at(-1), 'utf8')) : null;
}

test('in the app, the line goes with the step it names: no line said between steps, the model keeps its own words', async () => {
  const { base, cwd, env } = setup();
  const home = join(base, 'home');
  const fake = await startFakeServer([{ text: 'Let me look first.\nNext: listing the folder', tool: { name: 'List', args: { path: '.' } } }, { text: 'It holds export.mjs and its tests.' }]);
  await runInPty({ cwd, env, url: fake.url, args: ['--no-flows'], steps: [
    { wait: '? for shortcuts' },
    { type: 'what is in this folder?' }, { key: 'enter' },
    { wait: 'It holds export.mjs', ms: 20_000 }, { waitGone: 'esc to interrupt' }, { sleep: 600 },
    ...quit,
  ] });
  await fake.close();
  const s = saved(home);
  expect(s).not.toBeNull();
  const step = s.items.find((x) => x.type === 'tool' && x.next);
  expect(step).toMatchObject({ label: expect.stringMatching(/^List/), next: 'listing the folder' });
  // what it said before the line is a line of its own, as before; the line itself is not
  expect(s.items.filter((x) => x.type === 'text').map((x) => x.text)).toEqual(['Let me look first.', 'It holds export.mjs and its tests.']);
  expect(JSON.stringify(s.items.filter((x) => x.type === 'text'))).not.toContain('Next:');
  // the answer's step has no line
  expect(s.items.filter((x) => x.type === 'tool' && x.next)).toHaveLength(1);
  // the conversation the model reads keeps its words whole
  expect(s.messages.some((m) => m.role === 'assistant' && String(m.content ?? '').includes('Next: listing the folder'))).toBe(true);
}, T);
