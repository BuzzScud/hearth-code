// How sub agents work, as settings (24 Dec 2026, the owner: "create a toggleable and tunable hearth code page that controls every
// aspect of sub agent operation … avoid hardcoding values; use tunable parameters instead … maintain backward compatibility").
// shared/subagent-rules.mjs is the one place for them. Here: the defaults are the values that were fixed in the code until then; a
// saved set is read into its ranges; and each setting changes what the logic does (a pretend hearth door for what needs one).
import { test, expect } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.HEARTH_CODE_HOME ??= mkdtempSync(join(tmpdir(), 'hearth-code-subrules-home-'));
const R = await import('../src/shared/subagent-rules.mjs');
const { HELPER_STEPS, LOOKUP_STEPS, OWN_HELPER_CTX } = await import('../src/agent/agent-said.mjs');
const { EXPLORE_TOOLS } = await import('../src/agent/tools-defs.mjs');
const { HEARTH_SIDE_JOBS } = await import('../src/agent/client.mjs');
const { MAX_RUNNING } = await import('../src/tools/jobs.mjs');
const { Agent } = await import('../src/agent/agent.mjs');
const { SUBAGENTS_TIP } = await import('../src/agent/agent-notes.mjs');
const { MODELS, DEFAULT_MODEL, setEndpoint, dropEndpoint, endpointOf: endpointOfUrl } = await import('../../models/index.mjs');

test('the defaults are the values the code had: a settings file that says nothing changes nothing', () => {
  const d = R.DEFAULTS;
  expect([d['explore.steps'], d['general.steps'], d['lookup.steps'], d.room]).toEqual([HELPER_STEPS, HELPER_STEPS, LOOKUP_STEPS, OWN_HELPER_CTX]);
  expect([...d['explore.tools']].sort()).toEqual([...EXPLORE_TOOLS].sort());
  expect([d['atOnce.side'], d['atOnce.background']]).toEqual([HEARTH_SIDE_JOBS, MAX_RUNNING]);
  expect([d['first.on'], d['first.work'], d['first.question'], d['first.smallFiles'], d['first.minChars'], d['first.loopsCodeOnly']]).toEqual([true, 3, 2, 6, 12, true]);
  expect([d['remind.on'], d['remind.first'], d['remind.second']]).toEqual([true, 3, 8]);
  expect([d['report.atLimit'], d['report.limitSteps'], d['report.check'], d['report.claims'], d['report.rechecks']]).toEqual([true, 2, true, true, 1]);
  expect([d['explore.on'], d['lookup.on'], d['general.on']]).toEqual([true, true, true]);
  // every setting has a group that exists, a name, words that say what it does, and a default in its own range
  for (const s of R.SPEC) {
    expect([s.key, R.GROUPS.some((g) => g.id === s.group), s.label.length > 3, s.about.length > 20]).toEqual([s.key, true, true, true]);
    expect([s.key, R.readValue(s.key, s.def)]).toEqual([s.key, { value: s.def }]);
  }
  expect(new Set(R.KEYS).size).toBe(R.SPEC.length);
  for (const empty of [null, undefined, {}, [], 'x', 7]) expect(R.readRules(empty)).toEqual({ values: { ...R.DEFAULTS }, own: [], problems: [] });
});

test('a saved set is read into its ranges: what cannot be read is the default again, and said', () => {
  const r = R.readRules({ 'explore.steps': 20, 'first.work': '1', 'remind.on': 'off', room: 65536, 'explore.tools': ['Search', 'Read'], 'general.steps': 3, 'atOnce.side': 9, 'lookup.steps': 'many', nope: 1, 'first.on': 'maybe', 'explore.on': true });
  expect(r.values).toMatchObject({ 'explore.steps': 20, 'first.work': 1, 'remind.on': false, room: 65536, 'explore.tools': ['Read', 'Search'], 'general.steps': HELPER_STEPS, 'atOnce.side': 4, 'lookup.steps': 6, 'first.on': true });
  expect(r.own.sort()).toEqual(['explore.steps', 'explore.tools', 'first.work', 'remind.on', 'room']); // explore.on: said, and the default
  expect(r.problems).toHaveLength(5);
  expect(r.problems.join(' | ')).toMatch(/Steps a general helper may take: from 5 to 100.*Side by side: from 1 to 8.*a whole number from 2 to 30.*nope: no such setting.*Send helpers first: on or off/);
  // one setting changed: only what differs from the defaults is kept
  let saved = {};
  for (const [k, v] of [['explore.steps', 20], ['first.work', 0], ['explore.steps', HELPER_STEPS], ['explore.tools', 'Read, Search']]) saved = R.changed(saved, k, v).saved;
  expect(saved).toEqual({ 'first.work': 0, 'explore.tools': ['Read', 'Search'] });
  expect(R.changed(saved, 'explore.tools', []).error).toBe('What an explore helper may use: at least one');
  expect(R.changed(saved, 'explore.tools', ['Read', 'Bash']).error).toContain('no such choice: Bash');
  expect(R.changed(saved, 'atOnce.side', 0).error).toBe('Side by side: from 1 to 8');
  expect(R.changed({ old: 1, 'first.work': 0 }, 'first.work', 3).saved).toEqual({});
});

test('what the settings mean: who is sent first, when the reminder comes, each kind’s steps', () => {
  const d = R.DEFAULTS, of = (more) => ({ ...d, ...more });
  expect(R.firstParts(d, { work: true }).parts).toEqual(['where it is', 'its tests', 'what depends on it']);
  expect(R.firstParts(d, { work: false }).parts).toEqual(['where it is', 'what depends on it']);
  expect(R.firstParts(of({ 'first.work': 2 }), { work: true }).parts).toEqual(['where it is', 'its tests']);
  expect(R.firstParts(of({ 'first.question': 1 }), { work: false }).parts).toEqual(['where it is']);
  expect(R.firstParts(of({ 'first.work': 0 }), { work: true })).toEqual({ parts: [], why: 'none are sent for a request for work' });
  expect(R.firstParts(of({ 'first.on': false }), { work: true }).why).toBe('sending helpers first is off');
  expect(R.firstParts(d, { work: true, chars: 5 }).why).toBe('the message is shorter than 12 characters');
  expect(R.firstParts(d, { work: true, files: 6 }).why).toBe('the folder has 6 files: small enough to read whole');
  expect(R.firstParts(d, { work: true, files: 7 }).parts).toHaveLength(3);
  expect(R.firstParts(of({ 'first.smallFiles': 0 }), { work: true, files: 1 }).parts).toHaveLength(3);
  expect(R.firstParts(d, { work: true, loop: true, codeJob: false }).why).toBe('this loop’s job is not about code');
  expect(R.firstParts(of({ 'first.loopsCodeOnly': false }), { work: true, loop: true, codeJob: false }).parts).toHaveLength(3);
  const at = (r) => Array.from({ length: 12 }, (_, i) => i + 1).filter((n) => R.remindAt(r, n));
  expect([at(d), at(of({ 'remind.first': 5, 'remind.second': 10 })), at(of({ 'remind.second': 0 })), at(of({ 'remind.second': 3 })), at(of({ 'remind.on': false }))]).toEqual([[3, 8], [5, 10], [3], [3], []]);
  expect(['explore', 'lookup', 'general', 'reviewer'].map((k) => R.stepsFor(of({ 'explore.steps': 12, 'lookup.steps': 4, 'general.steps': 40 }), k))).toEqual([12, 4, 40, 40]);
  expect(['explore', 'lookup', 'general', 'reviewer'].map((k) => R.kindOn(of({ 'lookup.on': false, 'general.on': false }), k))).toEqual([true, false, false, false]);
});

test('the values in force come from the source the app gives, read again as it changes', () => {
  let saved = { 'explore.steps': 11 };
  R.setRulesSource(() => saved, { everyMs: 1000 });
  try {
    expect(R.rulesNow(5000)['explore.steps']).toBe(11);
    saved = { 'explore.steps': 22 };
    expect(R.rulesNow(5500)['explore.steps']).toBe(11); // not read again yet
    expect(R.rulesNow(6100)['explore.steps']).toBe(22);
    R.setRulesSource(() => { throw new Error('no file'); });
    expect(R.rulesNow(1)).toEqual({ ...R.DEFAULTS });
  } finally { R.setRulesSource(null); }
  expect(R.rulesNow()).toEqual({ ...R.DEFAULTS });
});

// ---- the logic follows them: a pretend hearth door, as subagents-switch.test.mjs has it ----
async function fakeDoor(main, { helperMs = 0 } = {}) {
  const seen = [];
  let n = 0, helped = 0, inFlight = 0, most = 0;
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch {}
    if (req.url !== '/api/chat') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(req.url === '/api/version' ? { version: '0.40.0' } : {})); return; }
    const isMain = body.model === 'hearth' && req.headers['x-hearth-job'] !== 'side';
    const tools = (body.tools ?? []).map((t) => t.function?.name);
    const rec = { main: isMain, tools, messages: body.messages };
    seen.push(rec);
    // a helper never stops by itself here: it reads the next file each time (the same call again would be stopped as a repeat)
    if (!isMain && tools.length && helperMs) { inFlight++; most = Math.max(most, inFlight); await new Promise((r) => setTimeout(r, helperMs)); inFlight--; }
    const answer = isMain ? main(body, ++n) ?? { content: 'Done.' } : tools.length ? (helperMs ? { content: 'Found it: f1.txt:1 `the file 1`.' } : { tool_calls: [[tools.includes('Read') ? 'Read' : tools[0], { path: `f${helped++ % 12}.txt` }]] }) : { content: 'ok' };
    const message = { role: 'assistant', content: answer.content ?? '', ...(answer.tool_calls ? { tool_calls: answer.tool_calls.map(([name, args]) => ({ function: { name, arguments: args } })) } : {}) };
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    res.write(`${JSON.stringify({ model: body.model, message, done: false })}\n`);
    res.end(`${JSON.stringify({ model: body.model, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 10, prompt_eval_duration: 1e6, eval_count: 5, eval_duration: 1e6 })}\n`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, most: () => most, close: () => new Promise((r) => server.close(r)) };
}
// a project (a repository: helpers are sent first only in one since 27 Dec 2026) of so many text files
const folder = (files = 12, { project = true } = {}) => { const dir = mkdtempSync(join(tmpdir(), 'hearth-code-subrules-')); if (project) mkdirSync(join(dir, '.git')); for (let i = 0; i < files; i++) writeFileSync(join(dir, `f${i}.txt`), `the file ${i}\n`); return dir; };
const onDoor = (url, rules, cwd = folder()) => {
  setEndpoint(url, { remote: true, kind: 'openai', ollama: true, hearth: true, hearthSizes: ['hearth-2b', 'hearth-4b', 'hearth-9b'], thinks: true, tools: true, model: 'hearth', numCtx: 131072, free: true });
  const a = new Agent({ url, model: { ...MODELS[DEFAULT_MODEL], remote: { model: 'hearth' } }, cwd, system: 'x', memory: false, flows: false, mode: 'bypass', way: 'model', hooks: [], thinking: false, ctx: 131072, subagents: true });
  a.subRules = rules;
  return a;
};
const firstOf = (door) => { const first = door.seen.find((x) => x.main), handed = first.messages.find((m) => m.role === 'assistant' && m.tool_calls?.some((c) => c.function?.name === 'Agent')); return (handed?.tool_calls ?? []).map((c) => JSON.parse(typeof c.function.arguments === 'string' ? c.function.arguments : JSON.stringify(c.function.arguments)).description); };

test('helpers sent first follow the settings: how many, for which message, in which folder; off sends none', async () => {
  const WORK = 'fix the size check in shared/agent.mjs', ASK = 'where is the size check defined in the code?';
  for (const [rules, text, files, want] of [
    [{}, WORK, 8, ['where it is', 'its tests', 'what depends on it']], // as before
    [{ 'first.work': 1 }, WORK, 8, ['where it is']],
    [{ 'first.work': 0 }, WORK, 8, []],
    [{ 'first.question': 1 }, ASK, 8, ['where it is']],
    [{ 'first.on': false }, WORK, 8, []],
    [{ 'first.minChars': 60 }, WORK, 8, []],
    [{}, WORK, 3, []], // a folder of 3 files: read whole, as before
    [{ 'first.smallFiles': 0 }, WORK, 3, ['where it is', 'its tests', 'what depends on it']],
    [{ 'first.smallFiles': 10 }, WORK, 8, []],
  ]) {
    const door = await fakeDoor(() => ({ content: 'Done.' }));
    try { const a = onDoor(door.url, rules, folder(files)); a.subRules = { ...rules, 'explore.steps': 5 }; await a.send(text); expect([JSON.stringify(rules), files, firstOf(door)]).toEqual([JSON.stringify(rules), files, want]); } finally { dropEndpoint?.(door.url); await door.close(); }
  }
}, 60_000);

test('a helper stops at its kind’s step limit, is asked for its report or not, and a kind switched off is refused in words', async () => {
  // an explore helper that never stops listing: it takes its steps, then the report it is asked for
  const run = async (rules) => {
    const door = await fakeDoor((body, n) => (n === 1 ? { tool_calls: [['Agent', { description: 'look around', prompt: 'list the folder until told otherwise', kind: 'explore' }]] } : { content: 'All clear.' }));
    try {
      const a = onDoor(door.url, { 'first.on': false, ...rules }), rows = [];
      a.on('tool', (e) => { if (e.name === 'Agent') rows.push(e); });
      await a.send('have a helper look around this folder for me please');
      const helper = door.seen.filter((x) => !x.main && x.tools.length);
      return { calls: helper.length, tools: [...new Set(helper.flatMap((x) => x.tools))].sort(), row: rows.at(-1), said: door.seen.filter((x) => x.main).at(-1).messages.findLast((m) => m.role === 'tool')?.content ?? '' };
    } finally { dropEndpoint?.(door.url); await door.close(); }
  };
  // its replies: one a step up to its limit, then the ones it gets to write its report (asked for it, or not)
  const none = await run({ 'explore.steps': 5, 'report.atLimit': false });
  const more = await run({ 'explore.steps': 9, 'report.atLimit': false });
  expect([more.calls - none.calls, none.said.includes('(it ended without a report)')]).toEqual([4, true]);
  const five = await run({ 'explore.steps': 5, 'report.limitSteps': 1 });
  const long = await run({ 'explore.steps': 5, 'report.limitSteps': 4 });
  expect([five.calls > none.calls, long.calls - five.calls, five.row.view.content.includes('step limit reached: asked for its report')]).toEqual([true, 3, true]);
  expect(none.row.view.content.includes('asked for its report')).toBe(false);
  // what it may use: the tools left on, and only those
  const few = await run({ 'explore.steps': 5, 'explore.tools': ['List', 'Read'] });
  expect(few.tools).toEqual(['List', 'Read']);
  expect([five.tools.length > few.tools.length, few.tools.every((t) => five.tools.includes(t)), five.tools.every((t) => EXPLORE_TOOLS.has(t))]).toEqual([true, true, true]);
  // explore helpers off: nothing is sent, and the model is told to do it itself
  const off = await run({ 'explore.on': false });
  expect([off.calls, off.row.error, off.row.view.message, off.said]).toEqual([0, true, 'explore helpers are off', 'Explore helpers are off (the Sub agents page). Do this part yourself with Search, List and Read.']);
}, 60_000);

test('the reminder to use helpers comes after the looks the settings say, or not at all', async () => {
  const run = async (rules) => {
    const door = await fakeDoor((body, n) => (n <= 6 ? { tool_calls: [['Read', { path: `f${n}.txt` }]] } : { content: 'Done.' }));
    try {
      const a = onDoor(door.url, { 'first.on': false, ...rules });
      await a.send('look through this folder step by step for me please');
      // the results of its six looks (what the app read for it before its first step is not one of them)
      const results = door.seen.filter((x) => x.main).at(-1).messages.filter((m) => m.role === 'tool').map((m) => String(m.content)).slice(-6);
      return results.map((c, i) => (c.includes(SUBAGENTS_TIP.trim().slice(0, 40)) ? i + 1 : 0)).filter(Boolean);
    } finally { dropEndpoint?.(door.url); await door.close(); }
  };
  expect(await run({})).toEqual([3]); // as before: the 3rd (and the 8th, past this run)
  expect(await run({ 'remind.first': 2, 'remind.second': 5 })).toEqual([2, 5]);
  expect(await run({ 'remind.on': false })).toEqual([]);
}, 60_000);

// The pill's number (27 Dec 2026, the owner: "pick … whether to use 2, 4, 6 or 8 sub agents"; their picks: "Most at once + told",
// one number for the background too, and hearth's door raised so more run at once). The model sends 6 helpers in one reply:
// as many as the number and the door allow work at once, the rest wait their turn and say so, and the model is told the number.
test('the pill’s number: up to it at once (never past what the door takes from a key), the rest wait and say so, and the model is told', async () => {
  const six = (body, n) => (n === 1 ? { tool_calls: Array.from({ length: 6 }, (_, i) => ['Agent', { description: `part ${i + 1}`, prompt: `Find part ${i + 1} and report it with file:line.`, kind: 'explore' }]) } : { content: 'Done.' });
  const run = async (saved, sideJobs) => {
    R.setRulesSource(() => ({ 'first.on': false, ...saved }), { everyMs: 0 });
    const door = await fakeDoor(six, { helperMs: 150 });
    try {
      const a = onDoor(door.url, { 'first.on': false, ...saved }); // the agent's rules and the client's are the same file in the app
      setEndpoint(door.url, { ...endpointOfUrl(door.url), hearthSideJobs: sideJobs });
      const waited = new Set();
      a.on('helper', (ev) => { if (ev.doing === 'waiting') waited.add(ev.id); });
      await a.send('look at these six parts of the code');
      const asked = door.seen.find((x) => x.main).messages.findLast((m) => m.role === 'user').content;
      return { most: door.most(), waited: waited.size, told: /Up to (\d+) helpers work at the same time/.exec(asked)?.[1] ?? null };
    } finally { dropEndpoint?.(door.url); await door.close(); R.setRulesSource(null); }
  };
  expect(await run({ 'atOnce.side': 8 }, 8)).toEqual({ most: 6, waited: 0, told: '8' }); // a door that takes 8: all six at once
  expect(await run({ 'atOnce.side': 8 }, null)).toEqual({ most: 4, waited: 2, told: '8' }); // a door from before: its 4, two wait
  expect(await run({ 'atOnce.side': 2 }, 8)).toEqual({ most: 2, waited: 4, told: '2' });
  expect(await run({}, 8)).toEqual({ most: 4, waited: 2, told: '4' }); // nothing saved: 4, as before
}, 60_000);

test('the pill’s number is saved as both Side by side and In the background, only what differs from the defaults kept', () => {
  expect(R.AT_ONCE_PICKS).toEqual([2, 4, 6, 8]);
  expect(R.atOnce({ 'first.work': 1 }, 6).saved).toEqual({ 'first.work': 1, 'atOnce.side': 6, 'atOnce.background': 6 });
  expect(R.atOnce({ 'atOnce.side': 6, 'atOnce.background': 6 }, '4').saved).toEqual({}); // 4 is the default again
  expect(R.atOnce({}, 9).error).toBe('Side by side: from 1 to 8');
  expect(R.atOnce({}, 'lots').error).toBe('Side by side: a whole number from 1 to 8');
});

test('on the Claude API, a reply’s helpers past the number show at once as waiting their turn', async () => {
  const { fewAtOnce } = await import('../src/agent/agent-work.mjs');
  const told = [], ran = [];
  const out = await fewAtOnce(['a', 'b', 'c', 'd', 'e'], 2, async (x) => { ran.push([x, [...told]]); await Bun.sleep(5); return x.toUpperCase(); }, (x) => told.push(x));
  expect(out).toEqual(['A', 'B', 'C', 'D', 'E']);
  expect(ran[0]).toEqual(['a', ['c', 'd', 'e']]); // the ones that wait are said before any begins
  const a = new Agent({ url: 'http://127.0.0.1:9', model: MODELS[DEFAULT_MODEL], cwd: tmpdir(), system: 'x', memory: false, flows: false, mode: 'bypass', way: 'model', hooks: [], thinking: false, ctx: 32768, subagents: true });
  const evs = [];
  a.on('helper', (ev) => evs.push(ev));
  a.helperWaits({ id: 'call_7', function: { name: 'Agent', arguments: JSON.stringify({ description: 'find the size check', kind: 'explore', prompt: 'x' }) } });
  expect(evs).toEqual([expect.objectContaining({ id: 'call_7', kind: 'Explore', task: 'find the size check', steps: 0, doing: 'waiting', waiting: true })]);
});

test('how many at once: helpers side by side wait their turn past the setting, and background helpers past theirs are refused in words', async () => {
  const side = async (saved) => {
    R.setRulesSource(() => saved, { everyMs: 0 });
    const door = await fakeDoor(() => ({ content: 'Done.' }), { helperMs: 120 });
    try { const a = onDoor(door.url, {}); await a.send('fix the size check in shared/agent.mjs'); return [firstOf(door).length, door.most()]; } finally { dropEndpoint?.(door.url); await door.close(); R.setRulesSource(null); }
  };
  expect(await side({})).toEqual([3, 3]); // as before: all three at the same moment
  expect(await side({ 'atOnce.side': 1 })).toEqual([3, 1]); // all three sent, one at a time
  expect(await side({ 'atOnce.side': 2 })).toEqual([3, 2]);
  // in the background
  const { Jobs } = await import('../src/tools/jobs.mjs');
  const bg = (saved, n) => {
    R.setRulesSource(() => saved, { everyMs: 0 });
    try { const jobs = new Jobs({ cwd: tmpdir() }); const out = []; for (let i = 0; i < n; i++) out.push(jobs.startAgent(() => new Promise(() => {}), { description: 'look', name: `agent${i + 1}` })); jobs.stopAll?.(); return out.map((r) => (r.error ? r.error.split(':')[0] : 'started')); } finally { R.setRulesSource(null); }
  };
  expect(bg({}, 4)).toEqual(['started', 'started', 'started', 'started']);
  expect(bg({ 'atOnce.background': 2 }, 3)).toEqual(['started', 'started', '2 background helpers are running already, the most your Sub agents number allows']);
  // up to 8 since 27 Dec 2026 (the pill's menu), and the ninth is refused
  expect(bg({ 'atOnce.background': 8 }, 9)).toEqual([...Array(8).fill('started'), '8 background helpers are running already, the most your Sub agents number allows']);
  expect(bg({ 'atOnce.background': 0 }, 1)).toEqual(['Background helpers are off (the Sub agents page)']);
}, 60_000);
