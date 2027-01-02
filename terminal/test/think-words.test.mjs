// The Terminal view's words while the model has not written its first word (picked "2 · Planning"): planning, thinking
// about what the last step gave it, and past its usual time still thinking; never hearth's line, a server, a reading
// count or "waiting for the service". While a service writes a call it sends whole: its Next line, else writing the next
// step, and that hearth shows it when it is done (2 Jan 2027).
import { test, expect } from 'bun:test';
import React from 'react';
import { renderToString } from 'ink';
import { thinkWords, aboutOf, turnTools } from '../src/app/think-words.mjs';
import { Spinner } from '../src/app/screen.jsx';

const NOW = 1_800_000_000_000;
const ask = { type: 'user', text: 'fix the rounding' };
const read = { type: 'tool', label: 'Read', arg: 'src/cart.mjs', view: { kind: 'read', lines: 40 } };
const edit = { type: 'tool', label: 'Update', arg: 'cart.mjs', view: { kind: 'diff', path: 'src/cart.mjs' } };
const tests = { type: 'tool', label: 'Bash', arg: 'bun test', view: { kind: 'bash', code: 1 } };
const work = (more) => ({ phase: 'working', turnStart: NOW - 30_000, stepStart: NOW - 2_000, rail: true, ...more });

test('what the last step gave it, in a few words', () => {
  expect([read, edit, tests].map(aboutOf)).toEqual(['cart.mjs', 'cart.mjs', 'the test results']);
  expect(aboutOf({ type: 'tool', label: 'Bash', arg: 'ls -la', view: { kind: 'bash' } })).toBe('what the command printed');
  expect(aboutOf({ type: 'tool', label: 'Grep', arg: 'roundCents', view: { kind: 'search' } })).toBe('what the search found');
  expect(aboutOf({ type: 'tool', label: 'WebFetch', arg: 'https://www.example.com/a', view: { kind: 'fetched' } })).toBe('example.com');
  expect(aboutOf({ type: 'tool', label: 'TodoWrite', arg: '2 to-dos', view: { kind: 'todos' } })).toBe('the plan');
  // only the reply under way's calls: an earlier reply's steps are not this one's
  expect(turnTools([read, ask, edit, { type: 'text', text: 'ok' }, tests])).toEqual([edit, tests]);
  expect(turnTools([read, ask])).toEqual([]);
});

test('before the first word: planning, then thinking about what came back, with about how long is left', () => {
  // the reply's first step: in hearth's line, read before its first word, a busy service asked again
  expect(thinkWords(work({ waiting: true, queued: 'Atlas is busy (2 ahead)' }), [ask], NOW)).toBe(' · planning');
  expect(thinkWords(work({ waiting: true, readSecs: 6, readTok: 9500 }), [ask], NOW)).toBe(' · planning (about 4 s left)');
  expect(thinkWords(work({ busyUntil: NOW + 5_000 }), [ask], NOW)).toBe(' · planning');
  // after a step
  expect(thinkWords(work({ waiting: true, readSecs: 6 }), [ask, read], NOW)).toBe(' · thinking about cart.mjs (about 4 s left)');
  expect(thinkWords(work({ waiting: true }), [ask, read, edit, tests], NOW)).toBe(' · thinking about the test results');
  // past its usual time and 15 s more, or a minute with no time known (in the line too): still thinking
  expect(thinkWords(work({ waiting: true, readSecs: 6, stepStart: NOW - 25_000 }), [ask, read], NOW)).toBe(' · still thinking about cart.mjs, taking longer than usual');
  expect(thinkWords(work({ waiting: true, queued: 'Atlas is busy', stepStart: NOW - 70_000 }), [ask], NOW)).toBe(' · still thinking, taking longer than usual');
  expect(thinkWords(work({ waiting: true, readSecs: 6, stepStart: NOW - 10_000 }), [ask], NOW)).toBe(' · planning');
});

test('a call a service sends whole: writing the next step, about how much is written, shown when done; past its most, taking longer', () => {
  expect(thinkWords(work({ whole: true, lastTokenAt: NOW - 200_000, wholeTps: 18 }), [ask, read], NOW)).toBe(' · writing the next step (about 3.6k tokens written, hearth shows it when it’s done)');
  expect(thinkWords(work({ whole: true, lastTokenAt: NOW - 40_000 }), [ask, read], NOW)).toBe(' · writing the next step (hearth shows it when it’s done)');
  expect(thinkWords(work({ whole: true, lastTokenAt: NOW - 398_000, wholeTps: 31, room: 3000 }), [ask], NOW)).toBe(' · writing the first step, taking longer than usual');
  // nothing sent past its reading time and 15 s more
  expect(thinkWords(work({ whole: true, waiting: true, readSecs: 5, stepStart: NOW - 125_000, wholeTps: 9 }), [ask], NOW)).toBe(' · writing the first step (about 1.1k tokens written, hearth shows it when it’s done)');
  // under 15 s of quiet: not yet
  expect(thinkWords(work({ whole: true, lastTokenAt: NOW - 5_000, wholeTps: 18 }), [ask], NOW)).toBe(null);
});

test('its Next line: the words it said, from the moment it says them; none on a service that streams its calls', () => {
  const next = 'Next: writing cart.mjs, the rounding fix';
  // said 20 s ago at 18 a second: about 360 tokens of the call written since
  expect(thinkWords(work({ whole: true, text: next, lastTokenAt: NOW - 20_000, wholeTps: 18 }), [ask, read], NOW)).toBe(' · next: writing cart.mjs, the rounding fix (about 360 tokens written, hearth shows it when it’s done)');
  // a moment after it is said (under 15 s of quiet), and after what it said before it
  expect(thinkWords(work({ whole: true, text: next, lastTokenAt: NOW - 1_000 }), [ask, read], NOW)).toBe(' · next: writing cart.mjs, the rounding fix (hearth shows it when it’s done)');
  expect(thinkWords(work({ whole: true, text: 'It floors.\n**Next:** fixing cart.mjs', lastTokenAt: NOW - 1_000 }), [ask, read], NOW)).toBe(' · next: fixing cart.mjs (hearth shows it when it’s done)');
  expect(thinkWords(work({ whole: true, text: next, lastTokenAt: NOW - 398_000, wholeTps: 31, room: 3000 }), [ask], NOW)).toBe(' · next: writing cart.mjs, the rounding fix, taking longer than usual');
  // not its last line, not yet a Next line, or a service that streams its calls: the words stream as they are
  expect(thinkWords(work({ whole: true, text: next + '\nand then', lastTokenAt: NOW - 1_000 }), [ask], NOW)).toBe(null);
  expect(thinkWords(work({ whole: true, text: 'Nex', lastTokenAt: NOW - 1_000 }), [ask], NOW)).toBe(null);
  expect(thinkWords(work({ whole: false, text: next, lastTokenAt: NOW - 1_000 }), [ask], NOW)).toBe(null);
});

test('while it writes, runs a tool or is idle: none of these words', () => {
  expect(thinkWords(work({ text: 'Done.', firstTokenAt: NOW - 1_000 }), [ask], NOW)).toBe(null);
  expect(thinkWords(work({ running: { label: 'Bash', arg: 'bun test' } }), [ask], NOW)).toBe(null);
  expect(thinkWords(work({ writing: { name: 'Edit', path: 'cart.mjs' }, waiting: false }), [ask], NOW)).toBe(null);
  expect(thinkWords({ phase: 'idle' }, [ask], NOW)).toBe(null);
});

test('the Terminal line says planning or writing, never the line, a server or a reading count', () => {
  const line = (live, items) => renderToString(React.createElement(Spinner, { app: { live: { verb: 'Whittling', tokens: 0, ...live }, now: NOW, items, width: 200, sessionTokens: 0, spinner: 'dots' } }), { columns: 200 });
  const inLine = line(work({ waiting: true, queued: 'Atlas is busy with a customer’s answer (2 ahead)' }), [ask]);
  expect(inLine).toContain('Whittling… (30s');
  expect(inLine).toContain('· planning ·');
  expect(inLine).not.toMatch(/line|Atlas|server/);
  const reading = line(work({ waiting: true, readSecs: 6, readTok: 12_400 }), [ask, read]);
  expect(reading).toContain('· thinking about cart.mjs (about 4 s left) ·');
  expect(reading).not.toMatch(/reading|12\.4k/);
  expect(line(work({ busyUntil: NOW + 4_000 }), [ask, read])).not.toMatch(/waiting for the service|trying again/);
  expect(line(work({ whole: true, lastTokenAt: NOW - 200_000, wholeTps: 18 }), [ask, read])).toContain('writing the next step (about 3.6k tokens written, hearth shows it when it’s done)');
});
