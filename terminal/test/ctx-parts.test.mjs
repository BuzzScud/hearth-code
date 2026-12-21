// What fills the context and how it grew (ctx-parts.mjs, 20 Dec 2026, the owner: "show the metrics in the menu, on what is
// taking the context / … context history"): a conversation's messages sorted into parts, what came back from each kind of
// tool, the biggest single things, the running count after each step; scaled to the server's count when it is known.
import { test, expect } from 'bun:test';

const { ctxParts, ctxHistory, CTX_PARTS, TOOL_ROOM } = await import('../src/app/ctx-parts.mjs');

const x = (n) => 'x'.repeat(n);
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
// characters at 3.6 a token: 360 characters are 100 tokens
const chat = [
  { role: 'system', content: x(3600) },
  { role: 'assistant', content: '', tool_calls: [call('o1', 'Read', { path: '/Users/someone/project/README.md' })] },
  { role: 'tool', tool_call_id: 'o1', content: x(720), opening: true },
  { role: 'user', content: x(360) },
  { role: 'assistant', content: x(36), reasoning_content: x(1800), tool_calls: [call('r1', 'Read', { path: '/Users/someone/project/src/window/server.mjs' }), call('b1', 'Bash', { command: 'bun test\nmore' })] },
  { role: 'tool', tool_call_id: 'r1', content: x(7200) },
  { role: 'tool', tool_call_id: 'b1', content: x(1800) },
  { role: 'user', content: x(360) },
  { role: 'assistant', content: x(720), tool_calls: [call('s1', 'Search', { pattern: 'ctxParts' })] },
  { role: 'tool', tool_call_id: 's1', content: x(360) },
  { role: 'assistant', content: x(360) },
];

test('the parts: instructions with the tool list, the opening notes, yours, its thinking, its replies, its calls, what came back', () => {
  const p = ctxParts(chat);
  const by = Object.fromEntries(p.parts.map((q) => [q.id, q.tokens]));
  expect(p.parts.map((q) => q.id)).toEqual(CTX_PARTS.map(([id]) => id)); // the fixed order: each part keeps its colour
  expect(by.rules).toBe(1000 + TOOL_ROOM);
  expect(by.notes).toBe(200);
  expect(by.you).toBe(200);
  expect(by.think).toBe(500);
  expect(by.said).toBe(10 + 200 + 100);
  expect(by.results).toBe(2000 + 500 + 100);
  expect(p.counted).toBe(false);
  expect(p.total).toBe(Object.values(by).reduce((a, b) => a + b, 0));
  // what came back, by kind, biggest first, each with how many; the biggest single things, a file by its last two parts
  expect(p.tools).toEqual([{ label: 'Files read', n: 1, tokens: 2000 }, { label: 'Commands', n: 1, tokens: 500 }, { label: 'Searches', n: 1, tokens: 100 }]);
  expect(p.biggest).toEqual([{ tool: 'Read', arg: 'window/server.mjs', tokens: 2000 }, { tool: 'Bash', arg: 'bun test', tokens: 500 }, { tool: 'Search', arg: 'ctxParts', tokens: 100 }]);
  expect(JSON.stringify(p)).not.toContain('/Users/');
});

test("with the server's count, every part is scaled so they add up to it", () => {
  const raw = ctxParts(chat), used = raw.total * 2;
  const p = ctxParts(chat, { used });
  expect([p.total, p.counted]).toEqual([used, true]);
  expect(Math.abs(p.parts.reduce((a, q) => a + q.tokens, 0) - used)).toBeLessThanOrEqual(p.parts.length);
  expect(p.parts.find((q) => q.id === 'results').tokens).toBe(raw.parts.find((q) => q.id === 'results').tokens * 2);
});

test('how it grew: the running count after each of its steps, rising, ending at the total; the steps that answered you', () => {
  const h = ctxHistory(chat);
  expect(h.points.length).toBe(4); // four replies
  expect(h.points.every((v, i) => i === 0 || v >= h.points[i - 1])).toBe(true);
  expect(h.points.at(-1)).toBe(ctxParts(chat).total);
  expect(h.asks).toEqual([1, 2]); // the first reply after each of your two messages
  const scaled = ctxHistory(chat, { used: 50_000 });
  expect(scaled.points.at(-1)).toBe(50_000);
  // nothing yet: no steps, no parts but the instructions' room
  expect(ctxHistory([])).toEqual({ points: [TOOL_ROOM], asks: [] });
  expect(ctxParts([]).total).toBe(TOOL_ROOM);
});
