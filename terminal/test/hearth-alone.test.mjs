// Working alone on hearth (25 Nov 2026, the owner: "can we give it more tools? more permissions? more skills? … i need
// it to be able to do everything alone"). Their picks: its own settings and the App tool open in Bypass there, its own
// questions answered by itself, 300 steps, thinking held by the clock (hearth-see.test.mjs), Claude's notes readable
// (the facts about them still stay on this Mac). The push and stopping processes stay as they were.
// Since 21 Dec 2026 (the owner: "to ask you questions and wait for the answer in bypass. its answering for me right
// now and thats wrong") answering its own questions is OPT-IN: "alone": true or /alone on; by default every question
// comes to the user and waits, in Bypass as in every mode.
import { test, expect, beforeEach } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.HEARTH_CODE_HOME ??= mkdtempSync(join(tmpdir(), 'hearth-code-hearth-alone-home-'));

const { Agent } = await import('../src/agent/agent.mjs');
const { ALONE_NOTE, OWN_OPEN, BYPASS_OPEN } = await import('../src/agent/agent-said.mjs');
const { MODELS, DEFAULT_MODEL, setEndpoint, dropEndpoint } = await import('../../models/index.mjs');
const { fakeOllama } = await import('./fake-ollama.mjs');

const local = MODELS[DEFAULT_MODEL];
const model = { ...local, remote: { model: 'coder:30b' } };
let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'hearth-code-hearth-alone-')); });

// An agent on a pretend service; ask: what answers a question put to the user (counted).
const on = (url, { hearth = true, mode = 'bypass', ask } = {}) => {
  setEndpoint(url, { remote: true, kind: 'openai', ollama: true, hearth, thinks: true, model: 'coder:30b', numCtx: 65536, keepAlive: -1, free: true });
  return new Agent({ url, model, cwd: dir, system: 'x', memory: false, flows: false, mode, way: 'model', hooks: [], thinking: false, ctx: 65536, ask });
};

test('alone is opt-in on hearth in Bypass: another mode, another service, "alone": true answers its own, HEARTH_CODE_ALONE=off never does', () => {
  const url = 'http://127.0.0.1:9/alone-a';
  const other = 'http://127.0.0.1:9/alone-b';
  try {
    const a = on(url);
    expect(a.aloneOn()).toBe(false); // 21 Dec 2026: by default every question comes to the user and waits
    expect(a.ownOn()).toBe(true);
    expect(a.selfOn()).toBe(false);
    a.mode = 'auto';
    expect([a.aloneOn(), a.ownOn()]).toEqual([false, false]);
    a.mode = 'bypass';
    a.alone = true;
    expect([a.aloneOn(), a.ownOn()]).toEqual([true, true]); // the setting turns the questions back to it, only the questions
    a.alone = false;
    expect(a.aloneOn()).toBe(false);
    a.alone = true;
    process.env.HEARTH_CODE_ALONE = 'off';
    expect(a.aloneOn()).toBe(false);
    delete process.env.HEARTH_CODE_ALONE;
    const b = on(other, { hearth: false });
    expect([b.aloneOn(), b.ownOn()]).toEqual([false, false]);
  } finally { delete process.env.HEARTH_CODE_ALONE; dropEndpoint?.(url); dropEndpoint?.(other); }
});

test('its own question is answered by the app: nobody is asked, the recommended choice is named, and the work goes on', async () => {
  const url = 'http://127.0.0.1:9/alone-c';
  let asked = 0;
  try {
    const a = on(url, { ask: async () => { asked++; return { choice: 'yes', text: 'Red' }; } });
    a.alone = true; // working alone is opt-in (21 Dec 2026): this test switches it on
    a.turn = { asked: [] };
    const seen = [];
    a.on('tool', (e) => seen.push(e));
    a.on('note', (e) => seen.push({ note: e.text }));
    const r = await a.runStep({ id: 'q1', name: 'Ask', args: JSON.stringify({ question: 'Which colour for the header?', options: ['Blue (Recommended)', 'Red'] }) });
    expect(asked).toBe(0);
    expect(r.error).toBeFalsy();
    expect(r.stop).toBeUndefined();
    expect(r.text).toContain('Nobody is here to answer: you are working alone');
    expect(r.text).toContain('Which colour for the header? → take the choice you marked as recommended: Blue');
    expect(r.text).toContain('do not ask again');
    expect(r.text).toContain('do not do a different task instead');
    expect(a.turn.askedUser).toBe(true);
    expect(a.turn.alone).toEqual(['Which colour for the header?']);
    expect(seen.find((e) => e.view?.kind === 'answer').view.text).toBe('left to it (working alone): Blue');
    expect(seen.some((e) => /Working alone: it answers its own question and goes on \(shift\+tab to another mode and it asks you again\)/.test(e.note ?? ''))).toBe(true);
    // Several at once, none marked: each is named, the safest is asked for.
    const two = await a.runStep({ id: 'q2', name: 'Ask', args: JSON.stringify({ question: 'Delete the old folder?', options: ['Yes', 'No'], more: [{ question: 'What should the file be called?' }] }) });
    expect(two.text).toContain('1. Delete the old folder? → take the safest of your choices');
    expect(two.text).toContain('2. What should the file be called? → decide it yourself, the safest way');
    expect(asked).toBe(0);
    // Another mode: the question comes to you.
    a.mode = 'auto';
    const put = await a.runStep({ id: 'q3', name: 'Ask', args: JSON.stringify({ question: 'Which colour?', options: ['Blue', 'Red'] }) });
    expect(asked).toBe(1);
    expect(put.text).toContain('The user answered: Red');
  } finally { dropEndpoint?.(url); }
});

test('the note with a request says what is open on hearth, and that it works alone only while it does; the App tool is offered there', async () => {
  expect(OWN_OPEN).toContain("hearth code's own settings, rules, skills, hooks and memory may change too");
  expect(OWN_OPEN).toContain('the App tool runs its slash commands');
  // since 7 Dec 2026 (the owner: "make it so agentic coder has everything claude does") every Bypass says it is the
  // user's own Terminal, with how to act on that, as Claude Code's own rules say
  for (const t of [OWN_OPEN, BYPASS_OPEN]) {
    expect(t).toContain("Bypass permissions is on: you may do whatever the user's own Terminal can");
    expect(t).toContain('commands run with no sandbox');
    expect(t).toContain("Nothing is refused but the user's never-list, and a git push waits for the repo's full check when it has one");
    expect(t).toContain('never stop a server or process you did not start');
    expect(t).toContain('ssh, scp and rsync log in to servers');
  }
  expect(OWN_OPEN.startsWith(BYPASS_OPEN)).toBe(true);
  // What one request carries, on a stand-in service.
  const sent = async ({ hearth = true, alone } = {}) => {
    const svc = await fakeOllama({});
    try {
      const a = on(svc.url, { hearth });
      if (alone !== undefined) a.alone = alone;
      expect(await a.send('hello')).toBe('done');
      const body = svc.seen.filter((x) => x.path === '/api/chat').map((x) => x.body)[0];
      return { said: body.messages.map((m) => String(m.content)).join('\n'), tools: (body.tools ?? []).map((t) => t.function.name) };
    } finally { dropEndpoint?.(svc.url); await svc.close?.(); }
  };
  const here = await sent({ alone: true }); // the note goes with a request only while working alone is on
  expect(here.said).toContain(OWN_OPEN);
  expect(here.said).toContain(ALONE_NOTE);
  expect(here.tools).toContain('App');
  expect((await sent()).said).not.toContain(ALONE_NOTE); // nothing chosen: off
  const asking = await sent({ alone: false });
  expect(asking.said).toContain(OWN_OPEN);
  expect(asking.said).not.toContain(ALONE_NOTE);
  const elsewhere = await sent({ hearth: false });
  expect(elsewhere.said).toContain(BYPASS_OPEN);
  expect(elsewhere.said).not.toContain(OWN_OPEN);
  expect(elsewhere.said).not.toContain(ALONE_NOTE);
  expect(elsewhere.tools).not.toContain('App');
});

test("Claude's notes: all of them may be seen on hearth, the project's own on another service, none when Memory sent is none", async () => {
  const { memorySent } = await import('../src/agent/opening.mjs');
  const url = 'http://127.0.0.1:9/alone-notes-a';
  const other = 'http://127.0.0.1:9/alone-notes-b';
  try {
    const a = on(url);
    const b = on(other, { hearth: false });
    // What Memory sent says for a service that is not the owner's own machine: the project's own.
    expect(memorySent(a.model, 'mine')).toBe('project');
    expect(a.notesSent()).toBe('all');
    expect(b.notesSent()).toBe('project');
    // On this Mac nothing is held back, as before.
    const here = new Agent({ url: 'http://127.0.0.1:9', model: local, cwd: dir, system: 'x', memory: false, flows: false, hooks: [] });
    expect(here.notesSent()).toBe('all');
  } finally { dropEndpoint?.(url); dropEndpoint?.(other); }
});

test('a run with no window (hearth -p, a loop) follows the same switch: off unless it was switched on', async () => {
  const { runHeadless } = await import('../src/headless.mjs');
  const said = async (more) => {
    const svc = await fakeOllama({});
    try {
      on(svc.url); // the stand-in is hearth
      await runHeadless({ prompt: 'hello', cwd: dir, url: svc.url, model: on(svc.url).model, thinking: false, ctx: 65536, mode: 'bypass', way: 'model', flows: false, rank: false, helpers: [], ...more });
      return svc.seen.filter((x) => x.path === '/api/chat').map((x) => JSON.stringify(x.body.messages)).join('\n');
    } finally { dropEndpoint?.(svc.url); await svc.close?.(); }
  };
  const note = JSON.stringify(ALONE_NOTE).slice(1, -1);
  expect(await said({})).not.toContain(note);
  expect(await said({ alone: true })).toContain(note);
});
