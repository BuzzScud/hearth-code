// The Keychain's entries were under agentic-coder-remote until 20 Dec 2026 (the app was Agentic Coder, now hearth code):
// a key kept there is still read, and copied to the new name the first time, so nothing is typed in again; the old
// entry stays. A stand-in for /usr/bin/security keeps the entries here: the real Keychain is never touched.
import { test, expect } from 'bun:test';
import { fromKeychain } from '../runtime/remote.mjs';

const keychain = (entries) => {
  const calls = [];
  const run = (cmd, args, opts = {}) => {
    calls.push(args[0]);
    if (args[0] === 'find-generic-password') {
      const v = entries[`${args[args.indexOf('-s') + 1]}:${args[args.indexOf('-a') + 1]}`];
      return v ? { status: 0, stdout: `${v}\n` } : { status: 44, stdout: '' };
    }
    if (args[0] === '-i') {
      const m = /-a "([^"]+)" -s "([^"]+)" -l "[^"]*" -w "([^"]+)"/.exec(opts.input);
      entries[`${m[2]}:${m[1]}`] = m[3];
    }
    return { status: 0, stdout: '' };
  };
  return { run, calls };
};

test('a key under the old name is read and copied to the new one once; the old entry stays', () => {
  const entries = { 'agentic-coder-remote:default': 'sk-old-key' };
  const k = keychain(entries);
  expect(fromKeychain('default', k.run)).toBe('sk-old-key');
  expect(entries['hearth-code-remote:default']).toBe('sk-old-key');
  expect(entries['agentic-coder-remote:default']).toBe('sk-old-key');
  k.calls.length = 0;
  expect(fromKeychain('default', k.run)).toBe('sk-old-key');
  expect(k.calls).toEqual(['find-generic-password']); // found under the new name: one look, nothing written
});

test('the new name wins, and no key anywhere is none', () => {
  const k = keychain({ 'hearth-code-remote:default': 'sk-new', 'agentic-coder-remote:default': 'sk-old' });
  expect(fromKeychain('default', k.run)).toBe('sk-new');
  expect(fromKeychain('mcp-github', k.run)).toBe(null);
  expect(k.calls.filter((c) => c === '-i')).toEqual([]);
});
