// What fills the context, and how it grew (20 Dec 2026, the owner: "show the metrics in the menu, on what is taking the
// context / … context history"). The model menu's Context view draws these.
//   ctxParts(messages)    the conversation sorted into parts, in tokens, plus what came back from each kind of tool and
//                         the biggest single things in it
//   ctxHistory(messages)  the running count after each of its steps, and the steps where you wrote
// Each count is an estimate from the characters (agent-said.mjs tokensAt, at the agent's learnt rate when given); when the
// real count is known (`used`, the server's own after a reply), every part is scaled so they add up to it.
import { TOK_PER, tokensAt } from '../agent/agent-said.mjs';

// The parts in a fixed order: the order is the colour each keeps (the menu's palette), never their size.
export const CTX_PARTS = [
  ['rules', 'Instructions', 'the system prompt and the tool list'],
  ['notes', 'Project notes', 'the code map and memory given at the start'],
  ['you', 'Your messages', 'what you wrote'],
  ['think', 'Its thinking', 'kept between its steps'],
  ['said', 'Its replies', 'what it wrote to you'],
  ['calls', 'Its tool calls', 'what it sent: edits, new files, commands'],
  ['results', 'Tool results', 'what came back: files, output, searches'],
];
const TOOL_WORD = { Read: 'Files read', Bash: 'Commands', Search: 'Searches', Grep: 'Searches', Glob: 'Searches', List: 'Searches', WebFetch: 'Web pages', WebSearch: 'Web pages', Web: 'Web pages' };
// Room the tool list takes when it isn't counted (the ledger's own figure, ledger.mjs recount).
export const TOOL_ROOM = 1300;

const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('') : '');
// What a call was about, in a few words: its file, command, pattern or address (first line)
function argOf(a) {
  try {
    const o = JSON.parse(a || '{}');
    const w = String(o.path ?? o.file_path ?? o.file ?? o.command ?? o.pattern ?? o.query ?? o.url ?? '').split('\n')[0].trim();
    // a file by its last two parts (…/window/server.mjs): the folder it sits in says enough, and no home path is shown
    return (o.path ?? o.file_path ?? o.file) ? w.split('/').filter(Boolean).slice(-2).join('/') : w;
  } catch { return ''; }
}

export function ctxParts(messages = [], { used = null, per = TOK_PER, room = TOOL_ROOM, top = 3 } = {}) {
  const tok = (s) => tokensAt(s, per);
  const parts = Object.fromEntries(CTX_PARTS.map(([id]) => [id, 0]));
  const tools = new Map(), calls = new Map(), items = [];
  parts.rules += room;
  for (const m of messages) {
    const t = tok(textOf(m.content));
    if (m.role === 'system') parts.rules += t;
    else if (m.role === 'user') parts.you += t;
    else if (m.role === 'assistant') {
      parts.said += t;
      parts.think += tok(m.reasoning_content ?? '');
      for (const c of m.tool_calls ?? []) {
        const a = c.function?.arguments ?? '';
        calls.set(c.id, { name: c.function?.name ?? 'tool', arg: argOf(a) });
        parts.calls += tok(a);
      }
    } else if (m.role === 'tool') {
      const call = calls.get(m.tool_call_id) ?? { name: 'tool', arg: '' };
      // the opening read (agent-memory.mjs giveOpening): the code map and memory, given before the first step
      if (m.opening) { parts.notes += t; continue; }
      parts.results += t;
      const w = TOOL_WORD[call.name] ?? 'Other tools', g = tools.get(w) ?? { tokens: 0, n: 0 };
      g.tokens += t; g.n += 1; tools.set(w, g);
      items.push({ tool: call.name, arg: call.arg, tokens: t });
    }
  }
  const sum = Object.values(parts).reduce((a, b) => a + b, 0);
  const k = used > 0 && sum > 0 ? used / sum : 1, r = (n) => Math.round(n * k);
  return {
    total: used > 0 ? Math.round(used) : sum,
    counted: used > 0, // false: every number is the estimate from the characters
    parts: CTX_PARTS.map(([id, label, note]) => ({ id, label, note, tokens: r(parts[id]) })),
    tools: [...tools].map(([label, g]) => ({ label, n: g.n, tokens: r(g.tokens) })).sort((a, b) => b.tokens - a.tokens),
    biggest: items.sort((a, b) => b.tokens - a.tokens).slice(0, top).map((x) => ({ ...x, tokens: r(x.tokens) })),
  };
}

// The running count after each step (each of its replies), scaled the same way; asks: the steps your messages came
// before (0-based, the step that answered them).
export function ctxHistory(messages = [], { used = null, per = TOK_PER, room = TOOL_ROOM } = {}) {
  const tok = (s) => tokensAt(s, per);
  let n = room, asked = false;
  const points = [], asks = [];
  for (const m of messages) {
    n += tok(textOf(m.content)) + tok(m.reasoning_content ?? '') + (m.tool_calls ?? []).reduce((a, c) => a + tok(c.function?.arguments ?? ''), 0);
    if (m.role === 'user') asked = true;
    if (m.role === 'assistant') { if (asked) { asks.push(points.length); asked = false; } points.push(n); }
  }
  if (!points.length || points[points.length - 1] !== n) points.push(n);
  const k = used > 0 && n > 0 ? used / n : 1;
  return { points: points.map((v) => Math.round(v * k)), asks };
}
