// hearth code working on itself (agent-work.mjs, the owner's pick 8 Oct 2026): a turn on the Claude
// API in Bypass that changed the app's own code and ran its tests, which passed, restarts the window on
// that code once the answer is in. Not when the tests failed, not when only a doc or test changed, not
// when the model already asked the App tool for the restart, and never on a local model.
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Agent } from '../src/agent/agent.mjs';
import { systemPrompt } from '../src/agent/prompt.mjs';
import { MODELS, DEFAULT_MODEL, setEndpoint, dropEndpoint, URL_MODEL } from '../../models/index.mjs';
import { startFakeServer } from './fake-server.mjs';

process.env.HEARTH_CODE_HOME = mkdtempSync(join(tmpdir(), 'self-restart-home-'));
process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
const model = URL_MODEL;

// A folder shaped like the app's repo (update.mjs findRepo: terminal/src/cli.jsx), with one passing test.
function repoLike() {
  const repo = mkdtempSync(join(tmpdir(), 'self-restart-repo-'));
  mkdirSync(join(repo, 'terminal', 'src', 'agent'), { recursive: true });
  writeFileSync(join(repo, 'terminal', 'src', 'cli.jsx'), '');
  writeFileSync(join(repo, 'ok.test.mjs'), "import { test } from 'node:test';\ntest('ok', () => {});\n");
  writeFileSync(join(repo, 'bad.test.mjs'), "import { test } from 'node:test';\ntest('bad', () => { throw new Error('no'); });\n");
  return repo;
}

async function turn(replies, { cwd, mode = 'bypass', app = true, env = {} } = {}) {
  const repoWas = process.env.HEARTH_CODE_REPO;
  process.env.HEARTH_CODE_REPO = cwd; // update.mjs findRepo: this folder stands for the app's repo
  const fake = await startFakeServer(replies);
  const restarts = [];
  const notes = [];
  const agent = new Agent({ url: fake.url, model, cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: false, ctx: 32768, mode, flows: false, way: 'model', verify: false, ask: async () => ({ choice: 'yes' }) });
  if (app) agent.app = { restart: async (reason) => { restarts.push(reason); return { ok: true }; }, command: async () => ({ notes: [] }), setting: async () => ({ value: null }) };
  agent.on('note', (e) => notes.push(e.text));
  try {
    const reason = await agent.send('change the app', env);
    return { reason, restarts, notes, turn: agent.turn };
  } finally { if (repoWas === undefined) delete process.env.HEARTH_CODE_REPO; else process.env.HEARTH_CODE_REPO = repoWas; dropEndpoint(fake.url); await fake.close(); }
}

const write = (path) => ({ name: 'Write', args: { path, content: '// changed\n' } });
const tests = (file = 'ok.test.mjs') => ({ name: 'Bash', args: { command: `node --test ${file}` } });


test('no restart when the tests failed, when only a test file changed, or when there is no window', async () => {
  const cwd = repoLike();
  const failed = await turn([{ tools: [write('terminal/src/agent/new.mjs')] }, { tools: [tests('bad.test.mjs')] }, { text: 'It fails; I stop here.' }, { text: 'Still failing.' }, { text: 'Still failing.' }], { cwd });
  expect(failed.restarts).toEqual([]);
  const onlyTest = await turn([{ tools: [write('terminal/test/new.test.mjs')] }, { tools: [tests()] }, { text: 'Added a test.' }], { cwd });
  expect(onlyTest.restarts).toEqual([]);
  const noApp = await turn([{ tools: [write('terminal/src/agent/new.mjs')] }, { tools: [tests()] }, { text: 'Done.' }], { cwd, app: false });
  expect(noApp.restarts).toEqual([]);
}, 60_000);



test('outside self (Auto on the Claude API) nothing restarts, even with the same change and passing tests', async () => {
  const cwd = repoLike();
  const r = await turn([{ tools: [write('terminal/src/agent/new.mjs')] }, { tools: [tests()] }, { text: 'Done.' }], { cwd, mode: 'auto' });
  expect(r.restarts).toEqual([]);
}, 30_000);

// Main, always (18 Oct 2026): the hearth command builds the app from GitHub's main only, so a change still only in
// the folder is not restarted on: the restart says to push it first, and the window stays as it is.
test("a change not on GitHub's main yet: the restart says to push it first, and the window stays", async () => {
  const { appBridge } = await import('../src/app/app-self.mjs');
  const repo = repoLike();
  const g = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).trim();
  g('init', '-q', '-b', 'main'); g('add', '-A'); g('commit', '-qm', 'start');
  g('update-ref', 'refs/remotes/origin/main', g('rev-parse', 'HEAD'));
  writeFileSync(join(repo, 'terminal', 'src', 'agent', 'new.mjs'), '// changed\n');
  const shown = [];
  const self = { updateRef: { current: { repo } }, push: (n) => shown.push(n.text) };
  const keep = { file: process.env.HEARTH_CODE_RESTART_FILE, build: process.env.HEARTH_CODE_BUILD };
  process.env.HEARTH_CODE_RESTART_FILE = join(repo, 'restart');
  process.env.HEARTH_CODE_BUILD = join(repo, 'build');
  try {
    const r = await appBridge(self).restart('new.mjs changed and the tests pass', { files: ['terminal/src/agent/new.mjs'] });
    expect(r.error).toBe("terminal/src/agent/new.mjs is not on GitHub's main yet, and the hearth command runs main only: commit and push to main, then restart (/update). To try it before that: bun run start in the repo.");
    expect(shown).toEqual([]); // no "Restarting…": nothing left
  } finally {
    for (const [k, v] of [['HEARTH_CODE_RESTART_FILE', keep.file], ['HEARTH_CODE_BUILD', keep.build]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});
