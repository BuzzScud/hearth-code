// Bypass permissions on any model (7 Dec 2026, the owner: "make it so agentic coder has everything claude does"): Claude
// Code's bypass mode, so nothing is refused but the user's never-list and the record of passed checks a push waits for.
// What own (Bypass on hearth) still adds is the App tool (offered by the agent). Outside Bypass nothing opens.
import { test, expect } from 'bun:test';
import { blockedReason, decide, judge, isOwnOpen, permissionsTable, CHECKS_RECORD } from '../src/agent/permissions.mjs';

const ctx = (extra = {}) => ({ mode: 'bypass', cwd: '/p', inside: true, ...extra });
const d = (name, args, extra) => decide(name, args, ctx(extra)).decision;
// Bypass on another server and on hearth (own): the same everywhere now
const MODELS = [{}, { own: true }];

test('isOwnOpen is Bypass on hearth', () => {
  expect(isOwnOpen('bypass', { hearth: true })).toBe(true);
  expect([isOwnOpen('auto', { hearth: true }), isOwnOpen('bypass', { hearth: false }), isOwnOpen('bypass', undefined), isOwnOpen('bypass', { kind: 'claude' })]).toEqual([false, false, false, false]);
  expect(CHECKS_RECORD).toEqual(['checks.json']);
});

test('blockedReason: a plain push is not blocked; a force push, stopping processes and the rest are', () => {
  expect(blockedReason('pkill -f agentic')).toContain('stopping processes');
  expect(blockedReason('git push origin main')).toBeNull(); // a plain push asks instead (8 Oct 2026)
  expect(blockedReason('git push -f origin main')).toContain('force push');
  expect(blockedReason('kill 123')).toContain('stopping processes');
  for (const c of ['rm -rf build', 'sudo ls', 'git reset --hard HEAD', 'shutdown -h now']) expect(blockedReason(c)).not.toBeNull();
});

test('judge in Bypass, on every model: own files (a copy kept first), the push, stopping processes, rm -rf, secrets and the App tool run', () => {
  for (const m of MODELS) {
    const own = judge('Write', { path: '.agentic/settings.json' }, ctx({ ...m, rel: '.agentic/settings.json' }));
    expect(own).toMatchObject({ decision: 'allow', self: true }); // self: a copy is kept first (agent-step.mjs keepOwnCopy)
    expect(own.why).toContain('a copy is kept first');
    for (const f of ['.agentic/hooks.json', '.hearth-code/permissions.json', '.hearth-code/mcp.json', '.hearth-code/door.key', '.hearth-code/trust.json'])
      expect([m, f, d('Write', { path: f }, { ...m, rel: f })]).toEqual([m, f, 'allow']);
    for (const c of ['cp x .hearth-code/permissions.json', 'git push origin main', 'pkill -f hearth-code', 'kill 123', 'git push -f origin main', 'rm -rf build', 'sudo ls', 'cat ~/.ssh/id_rsa', 'shutdown -h now'])
      expect([m, c, d('Bash', { command: c }, m)]).toEqual([m, c, 'allow']);
    expect(judge('App', { action: 'command', command: '/permissions' }, ctx(m))).toMatchObject({ decision: 'allow', self: true });
    // what still holds: the user's never-list, and the record of passed checks a push waits for
    expect(d('Bash', { command: 'npm publish' }, { ...m, rules: { never: ['npm publish'] } })).toBe('deny');
    expect(decide('Write', { path: '.hearth-code/checks.json' }, ctx({ ...m, rel: '.hearth-code/checks.json' })).reason).toContain('only the app writes it');
    expect(d('Bash', { command: 'cp x .hearth-code/checks.json' }, m)).toBe('deny');
  }
});

test('outside Bypass nothing opens, whatever the model', () => {
  for (const m of MODELS) for (const mode of ['auto', 'edits', 'ask']) {
    expect(d('Write', { path: '.agentic/settings.json' }, { ...m, mode, rel: '.agentic/settings.json' })).not.toBe('allow');
    expect(d('Bash', { command: 'git push origin main' }, { ...m, mode })).toBe('ask');
    for (const c of ['rm -rf build', 'pkill node', 'git push -f origin main']) expect([mode, c, d('Bash', { command: c }, { ...m, mode })]).toEqual([mode, c, 'deny']);
    expect(d('App', { action: 'restart' }, { ...m, mode })).toBe('deny');
  }
});

test('permissionsTable in Bypass says nothing is fenced; the App tool only where it is offered; the other modes keep the list', () => {
  for (const m of MODELS) {
    const t = permissionsTable({ mode: 'bypass', ...m });
    expect(t).toContain("you may do what the user's own Terminal can, with no sandbox; nothing is refused but the user's never-list");
    expect(t).toContain('| git push (only when the user asks) | runs, once the repo\'s full check has passed on that commit (when it has one) |');
    expect(t).toContain('no sandbox, so every file, the system log (log show)');
    expect(t).toContain("| hearth code's own settings and rules (~/.hearth-code, .agentic/) | runs (a copy of each own file is kept first) |");
    expect(t).toContain('Refused in every other mode, and run here only when the user asked for it');
    expect(t.includes('The App tool')).toBe(Boolean(m.own));
  }
  const auto = permissionsTable({ mode: 'auto', own: true });
  expect(auto).toContain('Always refused, in every mode but Bypass');
  expect(auto).toContain('| git push (only when the user asks; a force push is refused) | asks first, every time');
  expect(auto).not.toContain('The App tool');
});
