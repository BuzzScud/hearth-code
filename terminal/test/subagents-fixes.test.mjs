// The sub agents audit's nine faults (27 Dec 2026, the owner: "they get stuck alot", "hit the limit", "audit it all", then "All 9",
// "Don't send them there", "Only code requests"). In their saved chats since 17 Dec 63 helpers ran, every one in ~/Desktop, and of
// those not stopped 46% hit their step limit and 41% finished. Each test here failed on the code before the fix (main dbda0760).
// Pretend servers only (fake-server.mjs, fake-anthropic.mjs, a pretend hearth door): no model is asked anything.
import { test, expect } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.HEARTH_CODE_HOME ??= mkdtempSync(join(tmpdir(), 'hearth-code-subfixes-home-'));
process.env.HEARTH_CODE_MEMORY_SAVE ??= 'off';
const R = await import('../src/shared/subagent-rules.mjs');
const { Agent } = await import('../src/agent/agent.mjs');
const { systemPrompt } = await import('../src/agent/prompt.mjs');
const { LIMIT_REPORT, namesCode } = await import('../src/agent/agent-said.mjs');
const { checkReport, isProject } = await import('../src/agent/helper-proof.mjs');
const SD = await import('../src/window/subagents-data.mjs');
const { MODELS, DEFAULT_MODEL, GENERIC_REMOTE, setEndpoint, dropEndpoint } = await import('../../models/index.mjs');
const { startFakeServer } = await import('./fake-server.mjs');
const { startFakeAnthropic } = await import('./fake-anthropic.mjs');

const D = R.DEFAULTS;
const tmp = (name) => mkdtempSync(join(tmpdir(), `hearth-code-subfixes-${name}-`));
// a folder of n text files; a repository (a project) unless project: false
const folder = (n = 12, { project = true } = {}) => { const d = tmp('f'); if (project) mkdirSync(join(d, '.git')); for (let i = 0; i < n; i++) writeFileSync(join(d, `f${i}.mjs`), `export const v${i} = ${i};\n`); return d; };
const isHelperReq = (req) => String(req.messages?.[0]?.content ?? '').includes('# You are a helper');
const lastUser = (req) => String(req.messages.findLast((m) => m.role === 'user')?.content ?? '');

// ---- a pretend hearth door (as subagent-rules.test.mjs has it): the conversation's model, and helpers that answer at once ----
async function fakeDoor() {
  const seen = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    if (req.url !== '/api/chat') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(req.url === '/api/version' ? { version: '0.40.0' } : {})); return; }
    const main = body.model === 'hearth' && req.headers['x-hearth-job'] !== 'side';
    seen.push({ main, messages: body.messages });
    const message = { role: 'assistant', content: main ? 'Done.' : 'Found it: f1.mjs:1 `export const v1 = 1;`.' };
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    res.write(`${JSON.stringify({ model: body.model, message, done: false })}\n`);
    res.end(`${JSON.stringify({ model: body.model, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 10, prompt_eval_duration: 1e6, eval_count: 5, eval_duration: 1e6 })}\n`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => new Promise((r) => server.close(r)) };
}
// What the door's conversation was handed before its first step, and the notes the chat showed.
async function sentFirst(text, cwd, rules = {}) {
  const door = await fakeDoor();
  setEndpoint(door.url, { remote: true, kind: 'openai', ollama: true, hearth: true, hearthSizes: ['hearth-2b', 'hearth-4b', 'hearth-9b'], thinks: true, tools: true, model: 'hearth', numCtx: 131072, free: true });
  try {
    const a = new Agent({ url: door.url, model: { ...MODELS[DEFAULT_MODEL], remote: { model: 'hearth' } }, cwd, system: 'x', memory: false, flows: false, mode: 'bypass', way: 'model', hooks: [], thinking: false, ctx: 131072, subagents: true });
    a.subRules = { ...rules, 'explore.steps': 5 };
    const notes = [];
    a.on('note', (e) => notes.push(String(e.text)));
    await a.send(text);
    const first = door.seen.find((x) => x.main);
    const handed = first.messages.find((m) => m.role === 'assistant' && m.tool_calls?.some((c) => c.function?.name === 'Agent'));
    return { parts: (handed?.tool_calls ?? []).map((c) => JSON.parse(typeof c.function.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function.arguments)).description), notes };
  } finally { dropEndpoint?.(door.url); await door.close(); }
}

test('two new Sent first switches, both on: a folder that is no project, or a message that names no code, sends none and says why', () => {
  expect([D['first.projectsOnly'], D['first.codeOnly']]).toEqual([true, true]); // the owner's picks, 27 Dec 2026
  expect(R.firstParts(D, { work: true, project: false, code: true })).toEqual({ parts: [], why: 'this folder is not a project (no .git or project file at its top)' });
  expect(R.firstParts(D, { work: true, project: true, code: false })).toEqual({ parts: [], why: 'the message names no code, file or project' });
  expect(R.firstParts(D, { work: true, project: true, code: true }).parts).toHaveLength(3);
  // off: as before; unknown (a saved run of long ago): not held against it
  expect(R.firstParts({ ...D, 'first.projectsOnly': false, 'first.codeOnly': false }, { work: true, project: false, code: false }).parts).toHaveLength(3);
  expect(R.firstParts(D, { work: false }).parts).toHaveLength(2);
  expect(R.changed({}, 'first.projectsOnly', false).saved).toEqual({ 'first.projectsOnly': false });
});

test('fault 1 · in a folder that is not a project no helpers search first, and the chat says why once; as a repository it sends them', async () => {
  const WORK = 'fix the size check in shared/agent.mjs';
  expect([isProject(folder(3)), isProject(folder(3, { project: false }))]).toEqual([true, false]);
  const plain = folder(12, { project: false });
  const no = await sentFirst(WORK, plain);
  expect(no.parts).toEqual([]);
  expect(no.notes.filter((t) => /this folder is not a project/.test(t))).toHaveLength(1);
  expect((await sentFirst(WORK, folder(12))).parts).toEqual(['where it is', 'its tests', 'what depends on it']);
  // a project's own file at its top is a project too; and the switch off brings back the old rule
  const withPackage = folder(12, { project: false });
  writeFileSync(join(withPackage, 'package.json'), '{"name":"x"}\n');
  expect((await sentFirst(WORK, withPackage)).parts).toHaveLength(3);
  expect((await sentFirst(WORK, plain, { 'first.projectsOnly': false })).parts).toHaveLength(3);
}, 60_000);

// The owner's own messages that sent helpers first in the audit (their words, cut): the follow-ups and the ones about no code send none.
const NONE = ['update memory and stop here', 'stop here and update memory', 'DID YOU FIX IT?', 'can we fix all 9? how?', 'how many containers is hydra runnign right now?',
  'create a html report of all of this and add it to my desktop please', 'ANALYZE MY MAC , THEN CLAUDE CODE / WHAT ACCOUNTS ARE SET UP?', '[Image #1]  what is this?',
  'i need you to study this entire site / and make sure that we understand everything. we need to look at all pages and report on it all'];
const SOME = ['Fix the API monitoring modal that is being cut off on the right side.', 'do we use "qwen3-embedding:0.6b" at all in hearth ? the repo ? check',
  'there are 2 pull requests in the code fatcory that have errors and wont get ready', 'Create one self-contained HTML file called subagents-test.html on my Desktop.',
  'we need to fix the sub agents in hearth / help me do that / Investigate the codebase', 'test and make sure subv agents work correctly',
  'monitor the pull requests in the code fatcory and fix all errors', 'invesotgate every single part of the hearth repo', 'where is parse defined?', 'fix the size check in shared/agent.mjs'];

test('fault 2 · only a message that names code sends helpers first: the owner’s follow-ups send none, their code requests still do', async () => {
  for (const t of NONE) expect([t, namesCode(t, { folder: '/x/proj' })]).toEqual([t, false]);
  for (const t of SOME) expect([t, namesCode(t, { folder: '/x/proj' })]).toEqual([t, true]);
  // the project by its folder's name
  expect([namesCode('can we make sub agents better in hearth ?', { folder: '/x/proj' }), namesCode('can we make sub agents better in hearth ?', { folder: '/x/hearth' })]).toEqual([false, true]);
  // a folder of everything is no project's name: "my desktop" in ~/Desktop names nothing
  expect([namesCode('create a html report of all of this and add it to my desktop please', { folder: '/Users/x/Desktop' }), namesCode('tidy my documents', { folder: '/Users/x/Documents' })]).toEqual([false, false]);
  const repo = folder(12);
  expect((await sentFirst('update memory and stop here', repo)).parts).toEqual([]);
  expect((await sentFirst('DID YOU FIX IT?', repo)).parts).toEqual([]);
  expect((await sentFirst('where is the size check defined in the code?', repo)).parts).toEqual(['where it is', 'what depends on it']);
  expect((await sentFirst('update memory and stop here', repo, { 'first.codeOnly': false })).parts).toHaveLength(3); // off: as before
}, 60_000);

// ---- a helper's steps, on a pretend server that answers by who asks (fake-server.mjs route) ----
function agentOn(fake, cwd, rules) {
  const a = new Agent({ url: fake.url, model: MODELS[DEFAULT_MODEL], cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: false, ctx: 32768, mode: 'bypass', flows: false, way: 'model', hooks: [], verify: false, subagents: true, ask: async () => ({ choice: 'yes' }) });
  a.subRules = rules; a.jobs.firstMs = 100;
  return a;
}

test('fault 3 · at its step limit a helper is asked for its report with no tools, and one that keeps calling tools still gives a report', async () => {
  const run = async (atReport) => {
    const d = folder(60);
    let reads = 0;
    const asks = [];
    const fake = await startFakeServer([], { route: (req) => {
      if (isHelperReq(req)) {
        if (req.messages.some((m) => m.role === 'user' && String(m.content) === LIMIT_REPORT)) { asks.push({ tools: req.tools?.length ?? 0, choice: req.tool_choice ?? null }); return atReport(reads); }
        return { tool: { name: 'Read', args: { path: `f${reads++}.mjs` } } };
      }
      return req.messages.some((m) => m.role === 'tool') ? { text: 'Done.' } : { tool: { name: 'Agent', args: { description: 'read', prompt: 'Read the files and report what each exports.', kind: 'explore' } } };
    } });
    const a = agentOn(fake, d, { ...D, 'explore.steps': 5 }), rows = [];
    a.on('tool', (e) => { if (e.name === 'Agent') rows.push(e); });
    try { await a.send('use a helper to read the files'); } finally { await fake.close(); }
    return { asks, said: String(a.messages.findLast((m) => m.role === 'tool')?.content ?? ''), view: rows.at(-1)?.view };
  };
  // a model that goes on calling tools, as on 27 Dec: every try is asked with no tools; the report is made from its steps
  const keeps = await run((n) => ({ tool: { name: 'Read', args: { path: `f${n + 10}.mjs` } } }));
  expect(keeps.asks.length).toBe(D['report.limitSteps']);
  expect(keeps.asks.every((x) => x.choice === 'none')).toBe(true);
  expect(keeps.said).not.toContain('(it ended without a report)');
  expect(keeps.said).toContain('It reached its step limit before it wrote a report. What it looked at last:');
  expect(keeps.said).toContain('Read(f4.mjs)');
  // a model that writes it: its words are the report; and its replies before the report are kept for the page (fault 6)
  const writes = await run(() => ({ text: 'f0.mjs:1 exports v0. Not reached: the rest.' }));
  expect([writes.asks.length, writes.said.includes('f0.mjs:1 exports v0. Not reached: the rest.')]).toEqual([1, true]);
  expect([writes.view.reason, writes.view.stepReplies, writes.view.replies]).toEqual(['limit', 5, 6]);
}, 60_000);

test('fault 4 and 8 · a helper sent back after its step limit gets its full steps again, and each reply is counted once', async () => {
  const d = folder(60);
  let reads = 0;
  const helper = [];
  const fake = await startFakeServer([], { route: (req) => {
    if (isHelperReq(req)) {
      const round = req.messages.some((m) => m.role === 'user' && /Go on and read more/.test(String(m.content))) ? 2 : 1;
      helper.push(round);
      if (lastUser(req) === LIMIT_REPORT) return { text: 'Report: f0.mjs:1 exports v0.' };
      return { tool: { name: 'Read', args: { path: `f${reads++}.mjs` } } };
    }
    const results = req.messages.filter((m) => m.role === 'tool').length;
    if (results === 0) return { tool: { name: 'Agent', args: { description: 'read the files', prompt: 'Read every file and report what each exports.', kind: 'explore' } } };
    if (results === 1) return { tool: { name: 'Agent', args: { agent: 'agent1', prompt: 'Go on and read more of the files, then report.' } } };
    return { text: 'Done.' };
  } });
  const a = agentOn(fake, d, { ...D, 'explore.steps': 5 });
  try { await a.send('use a helper to read the files'); } finally { await fake.close(); }
  // 5 steps and its report, both times (before: 2 steps the second time, the report's limit left on it)
  expect([helper.filter((r) => r === 1).length, helper.filter((r) => r === 2).length]).toEqual([6, 6]);
  // what the chat counted: every request once (before: the helper's first round again when it was sent back)
  expect(a.stats.requests).toBe(fake.requests.filter((q) => q.stream && q.messages).length);
}, 60_000);

test('fault 5 · the report check: a file past the 3,000-file list is found, not called missing; a short name finds its file; two of a name are not checked, not wrong', () => {
  const d = tmp('big');
  mkdirSync(join(d, 'aaa'));
  for (let i = 0; i < 3100; i++) writeFileSync(join(d, 'aaa', `n${String(i).padStart(4, '0')}.txt`), 'x\n');
  mkdirSync(join(d, 'src', 'deep'), { recursive: true });
  writeFileSync(join(d, 'src', 'deep', 'target.mjs'), 'export const a = 1;\nexport function sizeCheck(n) { return n < 9; }\n');
  for (const cite of ['target.mjs:2', 'deep/target.mjs:2', 'src/deep/target.mjs:2']) {
    const r = checkReport(`It is at ${cite}: \`export function sizeCheck(n) { return n < 9; }\``, d);
    expect([cite, r.problems, r.proof.some((p) => p.startsWith(join('src', 'deep', 'target.mjs:2')))]).toEqual([cite, [], true]);
  }
  // a file that is nowhere: still a problem when the files were all seen
  const small = folder(4);
  expect(checkReport('It is at nothere.mjs:3.', small).problems).toEqual(['nothere.mjs is not in the project']);
  // two files of one name: by the end of its path the right one; by its name alone, not checked (and not sent back for)
  mkdirSync(join(small, 'a')); mkdirSync(join(small, 'b'));
  writeFileSync(join(small, 'a', 'util.mjs'), 'export const fromA = 1;\n'); writeFileSync(join(small, 'b', 'util.mjs'), 'export const fromB = 2;\n');
  expect(checkReport('See b/util.mjs:1.', small).proof[0]).toBe(`${join('b', 'util.mjs')}:1  export const fromB = 2;`);
  const both = checkReport('See util.mjs:1.', small);
  expect([both.problems, both.unchecked]).toEqual([[], ['util.mjs (2 files have that name: cite it from the folder)']]);
});

test('fault 6 · the page’s forecast leaves out the report’s own replies: a helper stopped at 60 is not drawn as cut at 60', () => {
  const trail = Array.from({ length: 107 }, (_, i) => ({ at: i * 15, label: 'Read', arg: `f${i}` }));
  const run = (lane) => ({ id: 't', title: 't', at: 0, secs: 1700, chars: 100, work: false, lanes: [{ id: 'main', main: true, steps: [] }, { id: 'h', kind: 'explore', name: 'Audit', first: false, start: 0, took: 1668, steps: 107, reason: 'limit', tokens: 1000, trail, ...lane }] });
  // a row saved before stepReplies (27 Dec 2026, today's chat): 60 replies and the 2 of its report
  const old = SD.forecast(run({ replies: 62 }), D);
  expect([old.changed, old.lanes[1].cutAt]).toEqual([false, null]);
  expect(SD.forecast(run({ replies: 62 }), { ...D, 'explore.steps': 30 }).lanes[1].cutAt).toBe(30);
  // a row saved now says it
  expect(SD.forecast(run({ replies: 62, stepReplies: 60 }), D).changed).toBe(false);
  expect(SD.forecast(run({ replies: 62, stepReplies: 60 }), { ...D, 'explore.steps': 80 }).lanes[1].longer).toBe(true);
});

test('the page: a saved run in a folder that is no project shows its helpers first as not sent, with the reason', () => {
  const plain = folder(12, { project: false }), T = Date.UTC(2026, 11, 27, 17, 0, 0);
  const helper = (call, arg) => ({ type: 'tool', key: call, label: 'Explore', arg: `${arg}, handed to a helper first`, call, at: T + 500_000, ms: 5, view: { kind: 'agent', steps: 30, replies: 30, secs: 500, reason: 'done', tokens: 900, trail: [] } });
  const s = { id: 'x', title: 'can we fix all 9? how?', cwd: plain, items: [{ type: 'user', key: 'u', text: 'fix the size check in shared/agent.mjs', at: T }, helper('agent_first_1_0', 'where it is'), helper('agent_first_1_1', 'its tests'), { type: 'done', key: 'd', at: T + 600_000 }] };
  const run = SD.runOf(s);
  expect([run.project, run.code]).toEqual([false, true]);
  const f = SD.forecast(run, D);
  expect(f.lanes.filter((l) => !l.main).map((l) => [l.sent, l.why])).toEqual([[false, 'this folder is not a project (no .git or project file at its top)'], [false, 'this folder is not a project (no .git or project file at its top)']]);
  expect(SD.forecast(run, { ...D, 'first.projectsOnly': false }).lanes.filter((l) => !l.main).every((l) => l.sent)).toBe(true);
});

test('fault 7 · on the Claude API at most “Side by side” helpers work at once; the rest start as one ends', async () => {
  const most = async (side) => {
    const d = folder(8);
    const fake = await startFakeAnthropic([
      { tools: [1, 2, 3, 4].map((i) => ({ name: 'Agent', args: { description: `part ${i}`, prompt: `Find part ${i} and report it with file:line.`, kind: 'explore' } })) },
      ...[1, 2, 3, 4].map(() => ({ text: 'Found it at f1.mjs:1.', delayMs: 150 })),
      { text: 'Done.' },
    ]);
    setEndpoint(fake.url, { remote: true, kind: 'claude', key: fake.key, model: 'claude-opus-5-5', label: 'claude' });
    try {
      const a = new Agent({ url: fake.url, model: { ...GENERIC_REMOTE, remote: { kind: 'claude' } }, cwd: d, system: systemPrompt({ cwd: d, git: 'test', tests: null }), thinking: false, mode: 'bypass', flows: false, verify: false, confirmPlan: false, checkIns: false, way: 'model', hooks: [], subagents: true, ask: async () => ({ choice: 'yes' }) });
      a.subRules = { ...D, 'atOnce.side': side };
      await a.send('hand the four parts to helpers');
      const hs = fake.seen.filter((x) => x.path.startsWith('/v1/messages')).slice(1, 5);
      expect(hs).toHaveLength(4);
      return Math.max(...hs.map((h) => hs.filter((o) => o.at < h.end && o.end > h.at).length));
    } finally { dropEndpoint(fake.url); await fake.close(); }
  };
  expect(await most(2)).toBe(2);
  expect(await most(1)).toBe(1);
  expect(await most(4)).toBe(4);
}, 60_000);

test('fault 9 · the single-helper path (a smaller model of the same service) asks the same Sent first settings', async () => {
  const url = 'http://127.0.0.1:9';
  setEndpoint(url, { remote: true, kind: 'openai', ollama: true, model: 'bonsai-2:9b' });
  const run = Agent.prototype.runHelper;
  Agent.prototype.runHelper = async () => ({ text: 'The explore helper’s report (1 step, 2 s):\nparse is in f1.mjs:1.' });
  try {
    const ask = async (rules, cwd = folder(8)) => {
      const a = new Agent({ url, model: { ...MODELS[DEFAULT_MODEL], remote: { model: 'bonsai-2:9b' } }, cwd, system: systemPrompt({ cwd, git: 'none' }), memory: false, flows: false, way: 'app', instructions: 'local' });
      a.router = { active: () => true, helper: () => ({ url, model: 'bonsai-2:2b' }) };
      a.subRules = { ...D, ...rules };
      return a.handFirst('where is parse defined?', 'question');
    };
    expect(await ask({})).toBe(true);
    expect(await ask({ 'first.minChars': 50 })).toBe(false); // before: it read only "Send helpers first"
    expect(await ask({ 'first.question': 0 })).toBe(false);
    expect(await ask({ 'first.smallFiles': 10 })).toBe(false);
    expect(await ask({}, folder(8, { project: false }))).toBe(false);
  } finally { Agent.prototype.runHelper = run; dropEndpoint(url); }
}, 30_000);
