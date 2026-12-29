// The Mcp door (24 Dec 2026, the owner's pick "12 by name, 46 behind the Mcp door"): the file, git, terminal, debugging
// and waiting tools of 19 Dec are no longer definitions in every request. They are one line each inside the Mcp tool
// (shared/mcp-names.mjs mcpToolDef), reached through it in two steps (only "tool": its arguments; with "arguments": it
// runs as the call by name would) or by name in one, and the list never moves. On a context under 64k they fold to one
// line, listed when asked. On the Claude API they go by name, deferred. Measured on 24 Dec from the app's own request log:
// 67 tools went with every request, about 14k tokens of a 70k prompt, and these 46 got 3 calls in 437.
// A scripted stand-in is the model (fake-server.mjs); hearth is the same stand-in with hearth: true on its endpoint.
import { test, expect } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startFakeServer } from './fake-server.mjs';

process.env.HEARTH_CODE_HOME = mkdtempSync(join(tmpdir(), 'hearth-code-door-home-'));
process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
process.env.HEARTH_CODE_REMOTE_KEYSTORE = 'file';
delete process.env.HEARTH_CODE_TOOLS_ON_DEMAND;
const { Agent } = await import('../src/agent/agent.mjs');
const { systemPrompt } = await import('../src/agent/prompt.mjs');
const { DOOR_TOOL_DEFS, DOOR_TOOLS, toolDefs } = await import('../src/agent/tools-defs.mjs');
const { MODELS, DEFAULT_MODEL, setEndpoint, dropEndpoint, URL_MODEL } = await import('../../models/index.mjs');

const model = URL_MODEL;
const project = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'hearth-code-door-'))); writeFileSync(join(d, 'notes.txt'), 'Hello world\n'); return d; };
const call = (name, args) => ({ tool: { name, args } });
const names = (r) => (r.tools ?? []).map((t) => t.function.name);
const mcpOf = (r) => (r.tools ?? []).find((t) => t.function.name === 'Mcp')?.function;
const tok = (x) => Math.ceil(JSON.stringify(x).length / 3.6);

// One conversation on a service (an OpenAI-compatible model on another machine; hearth: the same with hearth's abilities).
async function run(replies, { hearth = false, kind = 'openai', requests = ['do the thing'], ctx = null, mode = 'bypass' } = {}) {
  const cwd = project();
  const fake = await startFakeServer(replies);
  setEndpoint(fake.url, { remote: true, kind, model: 'some-model', label: 'svc', ...(hearth ? { hearth: true } : {}) });
  const agent = new Agent({ url: fake.url, model, cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: false, flows: false, verify: false, confirmPlan: false, way: 'model', web: { search: 'off', fetch: true }, mode, ask: async () => ({ choice: 'yes' }), ...(ctx ? { ctx } : {}) });
  agent.toolsOnDemand = 'auto';
  const tools = [];
  agent.on('tool', (e) => tools.push(e));
  for (const r of requests) await agent.send(r);
  await fake.close();
  dropEndpoint(fake.url);
  const sent = fake.requests.filter((r) => r.stream);
  const results = agent.messages.filter((m) => m.role === 'tool').map((m) => String(m.content));
  return { agent, cwd, sent, tools, results };
}

test('the door: 46 tools of 19 Dec, each with a name of its own; eleven by name on App, and door: true lists them with the rest', () => {
  expect(DOOR_TOOL_DEFS.length).toBe(46);
  expect(new Set(DOOR_TOOL_DEFS.map((d) => d.name)).size).toBe(46);
  for (const name of ['CopyFile', 'FileTree', 'GitStatus', 'GitWorktree', 'ShellSession', 'CmdHistory', 'LogTail', 'WatchExpr', 'WaitFor', 'Monitor']) expect(DOOR_TOOLS.has(name)).toBe(true);
  expect(toolDefs('app').map((d) => d.name)).toEqual(['Read', 'List', 'Search', 'Edit', 'Write', 'Bash', 'TodoWrite', 'Ask', 'Jobs', 'PlanMode', 'Skill']); // Remote went with the other machines (28 Dec 2026)
  expect(toolDefs('app', null, { door: true }).length).toBe(57); // 58 until Remote went (28 Dec 2026)
  for (const d of toolDefs('app')) expect(DOOR_TOOLS.has(d.name)).toBe(false);
});

test('on hearth: none of the 46 by name, every one a line in the Mcp tool, and the top about 6k tokens lighter than with them', async () => {
  const { sent } = await run([{ text: 'Ready.' }], { hearth: true });
  const list = names(sent[0]);
  for (const hidden of ['CopyFile', 'GitStatus', 'ShellSession', 'Debugger', 'WaitFor']) expect(list).not.toContain(hidden);
  expect(list).toEqual(expect.arrayContaining(['Read', 'Bash', 'PlanMode', 'Skill', 'Mcp']));
  expect(list).not.toContain('Remote');
  expect(list).not.toContain('MoreTools');
  const mcp = mcpOf(sent[0]);
  expect(mcp.description).toContain("hearth code's own tools");
  for (const d of DOOR_TOOL_DEFS) expect(mcp.description).toContain(`\n- ${d.name}: `);
  expect(mcp.description).not.toContain('asked before'); // a server's line: no server here
  expect(tok(mcp)).toBeLessThan(1700);
  // 24 Dec 2026 on the same stand-in: 66 tools, 13,865 tokens before; 21 tools, 7,939 after.
  expect(tok(sent[0].tools)).toBeLessThan(8500);
  expect(sent[0].tools.length).toBeLessThan(25);
});

test('Mcp with only "tool": a door tool\'s arguments and nothing runs; with "arguments" it runs as the call by name, with its own checks', async () => {
  const { sent, results, tools, cwd } = await run([
    call('Mcp', { tool: 'CopyFile' }),
    call('Mcp', { tool: 'CopyFile', arguments: { from: 'notes.txt', to: 'copy.txt' } }),
    { text: 'Copied.' },
  ], { hearth: true });
  expect(results[0]).toMatch(/^CopyFile \(one of hearth code's own tools\)\. Nothing ran yet\./);
  expect(results[0]).toContain('- from*');
  expect(results[0]).toContain('- to*');
  expect(results[0]).toContain('or call CopyFile by name');
  // The first step only looked (the terminal's first tool line is the look, before any CopyFile ran); the second ran
  // CopyFile itself, shown under its own name, and the file is there.
  expect(tools[0]).toMatchObject({ name: 'Mcp', label: 'CopyFile', arg: 'its arguments' });
  expect(tools[0].view.looked).toBe(true);
  expect(tools.findIndex((t) => t.name === 'CopyFile' && !t.error)).toBeGreaterThan(0);
  expect(readFileSync(join(cwd, 'copy.txt'), 'utf8')).toBe('Hello world\n');
  expect(results[1]).not.toMatch(/There is no/);
  // The list the server holds did not move: three requests, one tool list, letter for letter.
  expect(new Set(sent.map((b) => JSON.stringify(b.tools))).size).toBe(1);
});

test('a door tool called by name runs in one step, and on a service with tools on demand no group joins and the list stays', async () => {
  const { sent, tools, agent } = await run([call('Which', { name: 'git' }), { text: 'Found.' }], { ctx: 131072 });
  expect(names(sent[0])).not.toContain('Which');
  expect(names(sent[0])).toContain('MoreTools');
  expect(tools.find((t) => t.name === 'Which' && !t.error)).toBeTruthy();
  expect(agent.toolsJoined).toEqual([]);
  expect(JSON.stringify(sent[1].tools)).toBe(JSON.stringify(sent[0].tools));
  // MoreTools no longer offers the groups of 19 Dec: they are behind the door.
  const more = sent[0].tools.find((t) => t.function.name === 'MoreTools').function;
  for (const gone of ['files', 'git', 'terminal', 'debug', 'watch', 'machines']) expect(more.parameters.properties.group.enum).not.toContain(gone);
  expect(mcpOf(sent[0]).description).toContain('\n- Which: ');
});

test('a context under 64k: the door is one line, "hearth code" lists its 46, and a tool of it still runs through Mcp', async () => {
  const { sent, results, cwd } = await run([
    call('Mcp', { tool: 'hearth code' }),
    call('Mcp', { tool: 'MakeDir', arguments: { path: 'out' } }),
    { text: 'Made.' },
  ], { ctx: 32768 });
  const mcp = mcpOf(sent[0]);
  expect(mcp.description).toContain('- hearth code: 46 tools for files, git, the terminal, debugging and waiting (call Mcp with tool "hearth code" to list them)');
  expect(mcp.description).not.toContain('\n- CopyFile: ');
  expect(tok(mcp)).toBeLessThan(300);
  expect(results[0]).toContain('46 in all');
  for (const d of DOOR_TOOL_DEFS) expect(results[0]).toContain(`\n- ${d.name}: `);
  expect(existsSync(join(cwd, 'out'))).toBe(true);
});

test('any tool of the app\'s asked for through Mcp is the call by its name; a name that is nothing is told the door\'s tools', async () => {
  const { results, tools } = await run([
    call('Mcp', { tool: 'Read', arguments: { path: 'notes.txt' } }),
    call('Mcp', { tool: 'NoSuchThing', arguments: {} }),
    { text: 'Read.' },
  ], { hearth: true });
  expect(results[0]).toContain('Hello world');
  expect(tools.find((t) => t.name === 'Read' && !t.error)).toBeTruthy();
  expect(results[1]).toMatch(/^There is no tool "NoSuchThing" behind Mcp\. The tools there: CopyFile, /);
});

test('on the Claude API the 46 stay by name as before (its prompt cache holds them), nothing deferred, and no Mcp tool without a server', async () => {
  const cwd = project();
  const url = 'https://api.anthropic.com/claude-door-test';
  setEndpoint(url, { remote: true, kind: 'claude', model: 'claude-x', label: 'claude' });
  const agent = new Agent({ url, model, cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: false, flows: false, verify: false, confirmPlan: false, way: 'model', web: { search: 'off', fetch: true }, mode: 'bypass', ask: async () => ({ choice: 'yes' }) });
  const list = agent.tools();
  expect(list.filter((t) => DOOR_TOOLS.has(t.function.name)).length).toBe(46);
  expect(list.every((t) => !t.defer)).toBe(true);
  expect(list.some((t) => t.function.name === 'Mcp')).toBe(false);
  dropEndpoint(url);
});
