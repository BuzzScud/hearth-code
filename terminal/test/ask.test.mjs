// Asking you when the request is unclear: the model's Ask tool, the question
// before starting (src/flows/clarify.mjs), and the answers hook for runs
// without a screen.
import { test, expect } from 'bun:test';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Agent } from '../src/agent/agent.mjs';
import { systemPrompt } from '../src/agent/prompt.mjs';
import { MODELS, DEFAULT_MODEL } from '../../models/index.mjs';
import { needsClarifying, FIX_QUESTION, FIX_QUESTION_NO_TESTS } from '../src/flows/clarify.mjs';
import { runHeadless } from '../src/headless.mjs';
import { startFakeServer } from './fake-server.mjs';

const model = MODELS[DEFAULT_MODEL];
const project = () => { const d = join(mkdtempSync(join(tmpdir(), 'hearth-code-ask-')), 'project'); cpSync(join(import.meta.dir, '..', 'demo-project'), d, { recursive: true }); return d; };
const plainFolder = () => { const d = join(mkdtempSync(join(tmpdir(), 'hearth-code-ask-')), 'notes'); cpSync(join(import.meta.dir, '..', '..', 'models', 'evals', 'bench', 'tasks', '18-writing-noncode-folder', 'project'), d, { recursive: true }); return d; };

async function run(prompt, replies, { flows = false, answer, cwd = project() } = {}) {
  const fake = await startFakeServer(replies);
  const events = [];
  const agent = new Agent({ url: fake.url, model, cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: false, mode: 'edits', flows,
    ask: async (req) => { events.push({ type: 'ask', name: req.name, req }); return typeof answer === 'function' ? answer(req) : answer ?? { choice: 'answer', text: 'export.mjs' }; } });
  for (const t of ['assistant', 'tool', 'note', 'route']) agent.on(t, (e) => events.push({ type: t, ...e }));
  const reason = await agent.send(prompt);
  await fake.close();
  return { reason, events, agent, cwd, fake };
}

test('needsClarifying: a bare "fix it" and lone words ask; real requests do not', () => {
  expect(needsClarifying('fix the bug')).toBe('fix');
  expect(needsClarifying('Fix it!')).toBe('fix');
  expect(needsClarifying('fix the test')).toBe('fix');
  expect(needsClarifying('api')).toBe('model');
  expect(needsClarifying('cleanup')).toBe('model');
  expect(needsClarifying('TEST')).toBe(null); // = run the tests
  expect(needsClarifying('make it faster')).toBe('model');
  for (const clear of ['add a --json flag to export.mjs', 'explain export.mjs', 'run the tests', 'hello', 'thanks!', 'why is it slow?', 'rename toCsv to toCSV', 'The tests fail. Fix the bug.', 'delete trades.json', 'fix the crash when the summary is empty in report.mjs']) {
    expect([clear, needsClarifying(clear)]).toEqual([clear, null]);
  }
});

test('the Ask tool: the question reaches you, the answer goes back to the model', async () => {
  const { reason, events, agent } = await run('do the thing', [
    { tool: { name: 'Ask', args: { question: 'Which file should change?', options: ['export.mjs', 'export.test.mjs'] } } },
    { text: 'Understood: export.mjs.' },
  ]);
  expect(reason).toBe('done');
  const ask = events.find((e) => e.type === 'ask');
  expect(ask.name).toBe('Ask');
  // Bare choices: no about lines, none recommended, one answer (agent/questions.mjs).
  expect(ask.req.args).toEqual({ question: 'Which file should change?', options: ['export.mjs', 'export.test.mjs'], about: ['', ''], recommended: -1, several: false });
  const tool = events.find((e) => e.type === 'tool' && e.label === 'Ask');
  expect(tool.view).toEqual({ kind: 'answer', question: 'Which file should change?', text: 'export.mjs' });
  expect(agent.messages.find((m) => m.role === 'tool').content).toBe('The user answered: export.mjs');
  expect(events.at(-1).text).toBe('Understood: export.mjs.');
});

test('the Ask tool: closing the question ends the turn', async () => {
  const { reason, events } = await run('do the thing', [{ tool: { name: 'Ask', args: { question: 'What?' } } }, { text: 'never sent' }], { answer: { choice: 'no' } });
  expect(reason).toBe('declined');
  expect(events.find((e) => e.type === 'tool' && e.label === 'Ask').view.kind).toBe('declined');
});

// Ask more about look and scope (22 Dec 2026, the owner's picks): an answer that hedges on the
// reading of a visual request goes back once, to ask with the Ask tool or say its reading plainly.
test('a hedged answer to a visual request goes back once; a plain answer stands', async () => {
  const { reason, events, agent } = await run('apply that same layout as the Network tab to all of the tools tabs', [
    { text: 'Done — I moved the scroll into the content box. If you meant the whole look, let me know and I will adjust.' },
    { text: 'Done: I took the Network strip and frame, because that is the layout you pointed at.' },
  ]);
  expect(reason).toBe('done');
  const backs = agent.messages.filter((m) => m.role === 'user' && m.content.includes('hedges on which reading'));
  expect(backs.length).toBe(1); // once per message, not again after the plain answer
  expect(events.some((e) => e.type === 'note' && /hedged on a visual choice/.test(e.text))).toBe(true);
});

// The window's box (9 Oct 2026, app/app-ask.mjs): an asker marked together gets every question
// in one request, a tab each, and gives every answer back at once.
async function runTogether(replies, answer) {
  const fake = await startFakeServer(replies);
  const asks = [];
  const events = [];
  const cwd = project();
  const agent = new Agent({ url: fake.url, model, cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: false, mode: 'edits', flows: false,
    ask: Object.assign(async (req) => { asks.push(req); return answer; }, { together: true }) });
  agent.on('tool', (e) => events.push(e));
  const reason = await agent.send('add usage to the footer');
  await fake.close();
  return { reason, asks, events, agent };
}
const QUESTIONS = { question: 'What should the footer show?', header: 'Footer', options: ['Time left', 'Messages used'], more: [{ question: 'Which pages?', options: ['Home', 'Settings'], several: true }] };

test('the Ask tool on the window: every question at once with its tab name, every answer back at once', async () => {
  const { reason, asks, events, agent } = await runTogether([{ tool: { name: 'Ask', args: QUESTIONS } }, { text: 'Planned.' }], { choice: 'answers', answers: ['Time left', 'Home, also Help'] });
  expect(reason).toBe('done');
  expect(asks.length).toBe(1);
  expect(asks[0].args.questions.map((q) => [q.question, q.header ?? ''])).toEqual([['What should the footer show?', 'Footer'], ['Which pages?', '']]);
  expect(events.filter((e) => e.label === 'Ask').map((e) => e.view)).toEqual([
    { kind: 'answer', question: 'What should the footer show?', text: 'Time left' },
    { kind: 'answer', question: 'Which pages?', text: 'Home, also Help' },
  ]);
  expect(agent.messages.find((m) => m.role === 'tool').content).toBe('The user answered:\n1. What should the footer show? → Time left\n2. Which pages? → Home, also Help');
});

test('the Ask tool on the window: a question sent unanswered goes as skipped; esc after one answer sends it and ends the turn', async () => {
  let r = await runTogether([{ tool: { name: 'Ask', args: QUESTIONS } }, { text: 'Planned.' }], { choice: 'answers', answers: [null, 'Home'] });
  expect(r.reason).toBe('done');
  expect(r.agent.messages.find((m) => m.role === 'tool').content).toBe('The user answered:\n1. What should the footer show? → (skipped)\n2. Which pages? → Home');
  r = await runTogether([{ tool: { name: 'Ask', args: QUESTIONS } }, { text: 'never sent' }], { choice: 'answers', answers: ['Time left', null], stopped: true });
  expect(r.reason).toBe('declined');
  expect(r.agent.messages.find((m) => m.role === 'tool').content).toBe('The user answered 1 of 2 questions, then stopped:\n1. What should the footer show? → Time left\n2. Which pages? → (not answered)\nWait for their next message.');
  expect(r.events.filter((e) => e.label === 'Ask').map((e) => e.view.kind)).toEqual(['answer', 'declined']);
  r = await runTogether([{ tool: { name: 'Ask', args: QUESTIONS } }, { text: 'never sent' }], { choice: 'no' });
  expect(r.reason).toBe('declined');
});

test('"fix the bug" in a plain folder asks what is wrong first; the answer joins the conversation', async () => {
  const { reason, events, agent, fake } = await run('fix the bug', [{ text: 'I looked at the notes; nothing is broken.' }], { flows: true, cwd: plainFolder(), answer: { choice: 'answer', text: 'the shopping list has a typo' } });
  expect(reason).toBe('done');
  const ask = events.find((e) => e.type === 'ask');
  expect(ask.req.args.question).toBe(FIX_QUESTION_NO_TESTS);
  expect(agent.messages.slice(1, 4).map((m) => [m.role, m.content])).toEqual([['user', 'fix the bug'], ['assistant', FIX_QUESTION_NO_TESTS], ['user', 'the shopping list has a typo']]);
  // The model's request carries the question and the answer.
  const sent = fake.requests.at(-1).messages.map((m) => m.content).join('\n');
  expect(sent).toContain(FIX_QUESTION_NO_TESTS);
  expect(sent).toContain('the shopping list has a typo');
  expect(events.find((e) => e.type === 'tool' && e.label === 'Ask').view.text).toBe('the shopping list has a typo');
});

test('"fix the bug" in a project whose tests pass asks; a failing test suite is never asked about', async () => {
  // Passing tests (the demo project): the fixed question, before any model call.
  const a = await run('fix the bug', [{ text: 'not json' }, { text: 'Done; nothing was broken.' }], { flows: true, answer: { choice: 'answer', text: 'toCsv([]) throws' } });
  expect(a.events.find((e) => e.type === 'ask').req.args.question).toBe(FIX_QUESTION);
  expect(a.reason).toBe('done');
  // Failing tests: the fix path is the answer; no question.
  const cwd = join(mkdtempSync(join(tmpdir(), 'hearth-code-ask-')), 'project');
  cpSync(join(import.meta.dir, 'fixture-fix'), cwd, { recursive: true });
  const b = await run('fix the bug', [{ text: '```js\nexport function median(v) { return 0; }\n```' }, { text: 'Done.' }], { flows: true, cwd, answer: { choice: 'no' } });
  expect(b.events.some((e) => e.type === 'ask' && e.name === 'Ask')).toBe(false);
});

test('a lone word: the model judges; when unclear it asks, and the answer travels with the request', async () => {
  // Unclear: one question, then the request (with the answer) is sorted and worked on.
  const a = await run('api', [
    { text: '{"clear": false, "question": "What should be done with the API?"}' },
    { text: 'Added the notes.' },
  ], { flows: true, answer: { choice: 'answer', text: 'add notes about the API to NOTES.md' } });
  expect(a.reason).toBe('done');
  expect(a.events.find((e) => e.type === 'ask').req.args.question).toBe('What should be done with the API?');
  const sorting = a.fake.requests[0];
  expect(sorting.messages[1].content).toContain('Request: "api"');
  expect(sorting.messages[1].content).toContain('export.mjs'); // the file list
  expect(sorting.response_format.type).toBe('json_schema');
  // The loop's first request ends with the answer. ("Added the notes." with no
  // file written is then sent back once: the done-with-nothing-changed check.)
  const loop = a.fake.requests.find((r) => r.messages.at(-1)?.content === 'add notes about the API to NOTES.md').messages;
  expect(a.fake.requests.at(-1).messages.at(-1).content).toMatch(/no file was changed in this message/);
  expect(loop.slice(-3).map((m) => [m.role, m.content])).toEqual([['user', 'api'], ['assistant', 'What should be done with the API?'], ['user', 'add notes about the API to NOTES.md']]);
  // The answer is what gets sorted: "just explain … change nothing" is a question, not a change.
  const c = await run('api', [{ text: '{"clear": false, "question": "What should be done with the API?"}' }, { text: 'It exports toCsv and main.' }], { flows: true, answer: { choice: 'answer', text: 'Just explain what the API in export.mjs does; change nothing.' } });
  expect(c.reason).toBe('done');
  expect(c.events.find((e) => e.type === 'route').kind).toBe('question');
  expect(c.events.filter((e) => e.type === 'tries-done')).toEqual([]);
  // Clear enough: no question.
  const b = await run('TEST', [{ text: '{"clear": true, "question": ""}' }, { text: 'The tests pass.' }], { flows: true });
  expect(b.events.some((e) => e.type === 'ask')).toBe(false);
  expect(b.reason).toBe('done');
});

test('without a screen, the answers hook replies and every question is recorded', async () => {
  const cwd = plainFolder();
  const fake = await startFakeServer([{ text: 'Fixed the typo.' }]);
  const seen = [];
  const run1 = await runHeadless({ prompt: 'fix the bug', cwd, url: fake.url, model, thinking: false, ctx: 32768, autoApprove: true, answers: (q) => { seen.push(q); return 'the list has a typo'; } });
  expect(run1.asked).toEqual([{ question: FIX_QUESTION_NO_TESTS, answer: 'the list has a typo' }]);
  expect(seen).toEqual([FIX_QUESTION_NO_TESTS]);
  // No hook, auto-approved: a stand-in answer keeps the run going; not auto-approved: the turn stops.
  const fake2 = await startFakeServer([{ text: 'Looked around.' }]);
  const run2 = await runHeadless({ prompt: 'fix the bug', cwd, url: fake2.url, model, thinking: false, ctx: 32768, autoApprove: true });
  expect(run2.asked[0].answer).toMatch(/stop and tell me/);
  const fake3 = await startFakeServer([]);
  const run3 = await runHeadless({ prompt: 'fix the bug', cwd, url: fake3.url, model, thinking: false, ctx: 32768 });
  expect(run3.reason).toBe('declined');
  await Promise.all([fake.close(), fake2.close(), fake3.close()]);
});

test('hearth -p follows /effort\'s Search rows: the saved retriever is used, Embedder Off leaves every search to words', async () => {
  const { defaultLimits } = await import('../src/app/limits.mjs');
  const model = MODELS[DEFAULT_MODEL];
  const fake = await startFakeServer([{ text: 'Hello.' }]);
  const r = await runHeadless({ prompt: 'hello', cwd: project(), url: fake.url, model, thinking: false, ctx: 32768, limits: { ...defaultLimits(model), embedder: 'off', retriever: 'hybrid' } });
  expect(r.search).toEqual({ embedder: 'off', retriever: 'hybrid', reranker: 'off' });
  // no limits given (the practice bench): the old way
  const fake2 = await startFakeServer([{ text: 'Hello.' }]);
  const r2 = await runHeadless({ prompt: 'hello', cwd: project(), url: fake2.url, model, thinking: false, ctx: 32768 });
  expect(r2.search.retriever).toBe('meaning');
  expect(r2.search.reranker).toBe('off');
  await Promise.all([fake.close(), fake2.close()]);
});

// 23 Dec 2026, the owner's picks "1 · One box everywhere" and "A note on the pick": the model reads what was picked,
// whether it was the one it recommended, the note with it, and words typed alone as their own words.
const LAYOUT = { question: 'Where should the card go?', header: 'Place', options: [{ label: 'Top bar', recommended: true, preview: '[card][card]\n──────────' }, { label: 'Side panel' }], more: [{ question: 'Which pages?', options: ['Home', 'Settings'], several: true }, { question: 'Anything else?', options: ['No', 'Yes'] }] };

test('the Ask tool on the window: a pick with its note, the recommended one marked, and their own words', async () => {
  const results = [{ picked: ['Top bar'], note: 'show me 3 designs', own: '' }, { picked: ['Home', 'Settings'], note: '', own: '' }, { picked: [], note: '', own: 'keep it small' }];
  const { reason, asks, agent } = await runTogether([{ tool: { name: 'Ask', args: LAYOUT } }, { text: 'Planned.' }], { choice: 'answers', answers: ['Top bar · note: show me 3 designs', 'Home, Settings', 'keep it small'], results });
  expect(reason).toBe('done');
  // the sketch reaches the box
  expect(asks[0].args.questions[0].previews).toEqual(['[card][card]\n──────────', '']);
  expect(agent.messages.find((m) => m.role === 'tool').content).toBe('The user answered:\n1. Where should the card go? → Top bar (the one you recommended) · their note: show me 3 designs\n2. Which pages? → Home, Settings\n3. Anything else? → in their own words: keep it small');
});

test('the Ask tool on the window: Chat about this instead sends what was answered and the model waits', async () => {
  const r = await runTogether([{ tool: { name: 'Ask', args: LAYOUT } }, { text: 'never sent' }], { choice: 'answers', answers: ['Side panel', null, null], results: [{ picked: ['Side panel'], note: '', own: '' }, null, null], stopped: true, chat: true });
  expect(r.reason).toBe('declined');
  expect(r.agent.messages.find((m) => m.role === 'tool').content).toBe('The user wants to talk these questions over before answering. What they answered so far:\n1. Where should the card go? → Side panel\n2. Which pages? → (not answered)\n3. Anything else? → (not answered)\nDo not ask again now: wait for their next message.');
  expect(r.agent.askEnd).toEqual({ chat: true, sent: 1 }); // the window's end line: "You chose to talk it over"
});

test('the Ask tool: a question with one choice goes back to the model once, before the user sees it', async () => {
  const thin = { question: 'Go on?', options: ['Yes'] };
  const r = await runTogether([{ tool: { name: 'Ask', args: thin } }, { tool: { name: 'Ask', args: thin } }, { text: 'Planned.' }], { choice: 'answers', answers: ['Yes'] });
  expect(r.reason).toBe('done');
  const tools = r.agent.messages.filter((m) => m.role === 'tool').map((m) => m.content);
  expect(tools[0]).toBe('Question 1 ("Go on?") gives only one choice. Give 2 to 4 different choices, or none for a question they answer in their own words, then Ask again with every question.');
  // once a reply: the second is shown as it is
  expect(r.asks.length).toBe(1);
  expect(tools[1]).toBe('The user answered: Yes');
});
