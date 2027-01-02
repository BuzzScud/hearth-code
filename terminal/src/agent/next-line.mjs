// The model's "Next: …" line (2 Jan 2027, "Next line + clear words"). hearth's door sends a tool call only once it is
// whole, so while a long one is written the screen had nothing to show but a guess ("Planning the next step"). On a
// service that sends calls whole the model says, before each call, one short line of what it will do; the screen shows
// that line while the call is written (window steps.js, app/think-words.mjs), and once the call lands the line goes with
// its step, faint over its row, not as a line said between steps (which would start a new part of the reply).

// The line the model gets, in its Tool use list (prompt.mjs), only on a service that sends a call whole.
export const NEXT_LINE = '- Before each tool call, write one short line that starts with "Next:" and says in everyday words what the call will do and what for, such as "Next: writing login.js, the sign-in form" or "Next: running the tests to check the fix". This server sends a call only once it is whole, so this line is all the user sees while you write it. One line, under 15 words; none before your final answer.';

const NEXT = /^\s*(?:[*_]{1,2})?next\s*:(?:[*_]{1,2})?\s*(\S.*?)\s*$/i;

// A reply's words split at its last line when that line is "Next: …": line, the words after "Next:" (no markdown
// marks); rest, what it said before it. null when its last line is not one.
export function nextLineOf(text) {
  const ls = String(text ?? '').replace(/\s+$/, '').split('\n');
  const m = NEXT.exec(ls.at(-1) ?? '');
  return m ? { line: m[1].replace(/[*_`]+/g, '').trim(), rest: ls.slice(0, -1).join('\n').trim() } : null;
}
