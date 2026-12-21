// PlanMode and Skill (Claude Code's EnterPlanMode/ExitPlanMode and Skill; the owner's ask, 20 Dec
// 2026): the definitions (tools-defs.mjs), the decisions in each mode (permissions.mjs), and the
// calls run for real (tools.mjs; agent.mjs planModeEnter/planModeExit).
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.HEARTH_CODE_HOME = mkdtempSync(join(tmpdir(), 'hearth-code-plan-skill-home-'));
process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
// A saved skill of the app's home (skill-store.mjs skillsDir), the stable place a skill lives.
mkdirSync(join(process.env.HEARTH_CODE_HOME, 'skills'), { recursive: true });
writeFileSync(join(process.env.HEARTH_CODE_HOME, 'skills', 'tidy-up.md'), '# Tidy up\n\n- Words: tidy\n- About: the test skill\n\n1. Step one\n2. Step two\n');
const { toolDefs } = await import('../src/agent/tools-defs.mjs');
const { decide } = await import('../src/agent/permissions.mjs');
const { execute } = await import('../src/agent/tools.mjs');
const { Agent } = await import('../src/agent/agent.mjs');

const MODES = ['ask', 'edits', 'auto', 'plan', 'bypass'];
const project = () => mkdtempSync(join(tmpdir(), 'hearth-code-plan-skill-proj-'));

test('PlanMode and Skill are in the tool list, each with a description and object parameters', () => {
  const defs = toolDefs('app');
  const names = defs.map((d) => d.name);
  expect(new Set(names).size).toBe(names.length); // no two tools with one name
  for (const name of ['PlanMode', 'Skill']) {
    expect(names).toContain(name);
    const d = defs.find((x) => x.name === name);
    expect(d.description.length).toBeGreaterThan(20);
    expect(d.parameters.type).toBe('object');
  }
});

test('both run in every mode: Skill only reads, PlanMode only tightens or asks', () => {
  for (const mode of MODES) {
    expect(decide('Skill', { name: 'tidy-up' }, { mode }).decision).toBe('allow');
    expect(decide('PlanMode', { action: 'enter' }, { mode }).decision).toBe('allow');
  }
});

test('Skill opens a skill by name, the file Read "SKILLS/<name>" would', async () => {
  const r = await execute('Skill', { name: 'tidy-up' }, {}, { cwd: project(), rulesSet: 'local' });
  expect(r.error).toBeUndefined();
  expect(r.text).toContain('Step one');
  expect(r.view.kind).toBe('read');
});

test('Skill without a name, or with one that is not there, says so', async () => {
  const env = { cwd: project(), rulesSet: 'local' };
  const noName = await execute('Skill', {}, {}, env);
  expect(noName.error).toBe(true);
  const noSuch = await execute('Skill', { name: 'no-such-skill-anywhere' }, {}, env);
  expect(noSuch.error).toBe(true);
  expect(noSuch.text).toContain('No skill');
});

const agentOf = (mode, ask) => new Agent({ url: 'http://127.0.0.1:1', model: null, cwd: project(), system: 'test', flows: false, mode, ask });

test('PlanMode enter tightens to plan and remembers the mode; exit goes back on a yes', async () => {
  let asked = null;
  const agent = agentOf('ask', async (req) => { asked = req; return { choice: 'yes' }; });
  const enter = agent.planModeEnter();
  expect(enter.error).toBeUndefined();
  expect(agent.mode).toBe('plan');
  const exit = await agent.planModeExit('1. add the flag\n2. run the test that covers it', undefined);
  expect(asked?.kind).toBe('plan');
  expect(exit.error).toBeUndefined();
  expect(agent.mode).toBe('ask');
  // already in plan: enter says so and changes nothing
  agent.planModeEnter();
  expect(agent.mode).toBe('plan');
});

test('PlanMode exit stays in plan on a no, and refuses when not in plan', async () => {
  const agent = agentOf('ask', async () => ({ choice: 'no', text: 'not that plan' }));
  agent.planModeEnter();
  const exit = await agent.planModeExit('1. rewrite the whole app', undefined);
  expect(exit.error).toBe(true);
  expect(agent.mode).toBe('plan'); // still in plan: the user said no
  const outOfPlan = agentOf('edits', async () => ({ choice: 'yes' }));
  const refused = await outOfPlan.planModeExit('1. nothing', undefined);
  expect(refused.error).toBe(true);
  expect(refused.text).toContain('not in plan mode');
});

test('PlanMode refuses where there is no conversation (a helper), and exit needs the plan', async () => {
  const none = await execute('PlanMode', { action: 'enter' }, {}, { cwd: project() });
  expect(none.error).toBe(true);
  expect(none.text).toContain('shift+tab');
  const agent = agentOf('ask', async () => ({ choice: 'yes' }));
  const noPlan = await execute('PlanMode', { action: 'exit' }, {}, { cwd: project(), planMode: { enter: () => agent.planModeEnter(), exit: (plan) => agent.planModeExit(plan, undefined) } });
  expect(noPlan.error).toBe(true);
  expect(noPlan.text).toContain('plan');
});