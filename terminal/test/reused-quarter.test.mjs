// Reused tokens count a quarter on hearth (27 Dec 2026, the owner's pick A · Full): "this chat" counts as hearth's own meter does,
// the card says what was read, reused and written, a helper that only looks gets the short instructions on hearth, and the skills
// list that goes with every step keeps each row to one short line.
import { test, expect } from 'bun:test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

process.env.HEARTH_CODE_HOME = mkdtempSync(join(tmpdir(), 'hearth-code-reused-home-'));
process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
const { setEndpoint } = await import('../../models/index.mjs');
const { Agent } = await import('../src/agent/agent.mjs');
const { HEARTH_REUSED_SHARE, hearthCounted } = await import('../src/agent/hearth-usage.mjs');
const { hearthCard, partsWords, useShown, tok } = await import('../src/app/hearth-usage-card.mjs');
const { textOf } = await import('../src/app/card-pieces.mjs');
const { skillsList } = await import('../src/agent/prompt-files.mjs');

const HEARTH = 'https://reused-test.hearth.monster/door';
const OTHER = 'http://127.0.0.1:59999';
setEndpoint(HEARTH, { remote: true, kind: 'openai', hearth: true, model: 'hearth-4.0' });
setEndpoint(OTHER, { remote: true, kind: 'openai', model: 'other' });
const counter = (url) => {
  const told = [];
  const a = { url, spent: { tokens: 0, in: 0, out: 0, reused: 0 }, onSpent: (u) => told.push(u) };
  return { a, told, add: (u) => Agent.prototype.countSpent.call(a, u) };
};

test('on hearth a reused token counts a quarter in "this chat"; elsewhere every token counts', () => {
  expect(HEARTH_REUSED_SHARE).toBe(0.25);
  expect(hearthCounted({ read: 1000, reused: 800, wrote: 10 })).toBe(410);
  // more reused than read never counts below a quarter of what was read
  expect(hearthCounted({ read: 100, reused: 900, wrote: 0 })).toBe(25);
  const h = counter(HEARTH);
  h.add({ prompt_tokens: 1000, cached_tokens: 800, completion_tokens: 10 });
  h.add({ prompt_tokens: 1200, cached_tokens: 1000, completion_tokens: 20 });
  expect(h.a.spent).toEqual({ tokens: 410 + 470, in: 2200, out: 30, reused: 1800 });
  // a helper's steps go to the conversation with what it reused
  expect(h.told.at(-1)).toEqual({ prompt_tokens: 1200, completion_tokens: 20, cached_tokens: 1000, hearth: true });
  // a helper on another service, under a conversation on hearth: counted by the helper's service
  h.add({ prompt_tokens: 1000, cached_tokens: 800, completion_tokens: 10, hearth: false });
  expect(h.a.spent).toEqual({ tokens: 410 + 470 + 1010, in: 3200, out: 40, reused: 2600 });
  const o = counter(OTHER);
  o.add({ prompt_tokens: 1000, cached_tokens: 800, completion_tokens: 10 });
  expect(o.a.spent).toEqual({ tokens: 1010, in: 1000, out: 10, reused: 800 });
  // no count of reused tokens: every token counts, as before
  const n = counter(HEARTH);
  n.add({ prompt_tokens: 500, completion_tokens: 5 });
  expect(n.a.spent).toEqual({ tokens: 505, in: 500, out: 5, reused: 0 });
});

test('saved and resumed: the count comes back as it was; a chat saved before keeps read + written', () => {
  const a = { toolsJoined: [], mcpFrozen: null, spent: { tokens: 880, in: 2200, out: 30, reused: 1800 } };
  const saved = Agent.prototype.toolsSaved.call(a);
  const b = {};
  Agent.prototype.toolsResumed.call(b, saved);
  expect(b.spent).toEqual({ tokens: 880, in: 2200, out: 30, reused: 1800 });
  Agent.prototype.toolsResumed.call(b, { spent: { tokens: 1010, in: 1000, out: 10 } });
  expect(b.spent).toEqual({ tokens: 1010, in: 1000, out: 10, reused: 0 });
  Agent.prototype.toolsResumed.call(b, { spent: { in: 1000, out: 10 } });
  expect(b.spent.tokens).toBe(1010);
});

test('the card says what this chat read, reused and wrote', () => {
  const words = `read ${tok(22_000)} · reused ${tok(18_000)} · wrote ${tok(300)}`;
  expect(partsWords({ read: 22_000, reused: 18_000, wrote: 300 })).toBe(words);
  expect(partsWords({ read: 0, reused: 0, wrote: 0 })).toBe('');
  const staff = { limited: false, name: 'staff key', used: 0, today: 43_907, jobs: 3 };
  const text = hearthCard(staff, 72, { chat: 8_800, parts: { read: 22_000, reused: 18_000, wrote: 300 } }).map(textOf);
  expect(text.some((l) => l.includes('This chat') && l.includes(tok(8_800)))).toBe(true);
  expect(text.some((l) => l.includes(words))).toBe(true);
  for (const l of text) expect(l.length).toBe(72);
  expect(useShown(staff, { tokens: 880, in: 2200, out: 30, reused: 1800 }).chatN).toEqual({ tokens: 880, in: 2200, out: 30, reused: 1800 });
});

test('on hearth a helper that only looks gets the short instructions; a general helper and your own agents keep the whole set', () => {
  const src = readFileSync(join(import.meta.dir, '..', 'src', 'agent', 'agent-helpers.mjs'), 'utf8');
  expect(src).toContain("const small = Boolean(awayHere) || (!own && (kind === 'explore' || kind === 'lookup') && Boolean(endpointOf(this.url)?.hearth));");
  expect(src).toContain('system: small ? smallHelperPrompt(kind, { hearth: canOf(this).costlySteps }) : helperPrompt(this.messages[0].content, kind, own)');
});

test('the skills list with every step keeps each row to one short line; Read SKILLS gives them whole', () => {
  const about = 'Steps for a long kind of task that says a great deal about when it fits, which files it reads and what it checks before it ends';
  const all = [{ slug: 'long-one', name: 'Long one', about, words: [] }, { slug: 'short-one', name: 'Short one', about: 'a short one', words: [] }];
  const each = skillsList(all, { path: 'SKILLS' });
  expect(each).toContain('- SKILLS/short-one: a short one');
  expect(each).toContain(`- SKILLS/long-one: ${about.slice(0, 109)}…`);
  expect(each).not.toContain(about);
  expect(skillsList(all, { path: 'SKILLS', full: true })).toContain(`- SKILLS/long-one: ${about}`);
});
