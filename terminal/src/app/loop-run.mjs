// One run of a loop (/loop, app/loops.mjs), from the run's side. The window that owns the loop
// starts `hearth -p --loop-events` for each run; this is how the two talk:
//   the run writes one JSON line per thing that happens to its stdout:
//     { t: 'tool', label, arg, error, given, test, failed, out }   a step (test: it ran the tests; failed: they failed, when known;
//                                                     out: the last lines it printed, or why it failed)
//     { t: 'running', label, arg }                     a step begun (the loop's chat shows it under way)
//     { t: 'live', what, text }                       what it is thinking or writing now (what: 'thinking' | 'writing'), its last words
//     { t: 'thought', text, secs }                    a thought over: its words and how long it thought
//     { t: 'note', text }                             a line from the app
//     { t: 'text', text, final }                      what the model said
//     { t: 'ask', id, kind, name, text, options, always, sig, auto }   it waits for an answer (auto: Auto's check asks, and why)
//     { t: 'heard', text, after }                     a note you typed reached the model with that step's result
//     { t: 'page', when, page, count, skipped, secs }  the loop's page check: when 'start' (checking), 'before' or 'after' the run
//     { t: 'factory', when, look, since, did, error }  the loop's look at hearth's Code Factory (factory-look.mjs): when 'start'
//                                                     (reading), then 'look'; did: what the owner's button did first
//     { t: 'confirm', when, command, ok, failed, failing, timedOut, skipped, secs }   a fixing loop's run said LOOP DONE:
//                                                     the app's own run of the tests (when 'start', then 'after'; confirmDone)
//     { t: 'model', name, doing, ahead, tps, used, ctx, tokens, level, mode, agents }   the model as it works (watch)
//     { t: 'helper', id, kind, task, model, steps, last, doing, now, log, started, tokens, done, secs, reason }   one of its sub
//                                                     agents (doing: thinking, writing or working; now: the step under way)
//     { t: 'end', reason, final, secs, steps, tests, usd, point, until, files }   the run is over (tests: { ok, count? },
//                                                     count = how many fail; usd: what it cost on a paid service;
//                                                     point…until: its copies for undo, rewind.mjs; files: what it changed)
//   the window writes to its stdin:
//     { t: 'answer', id, choice: 'yes' | 'always' | 'no', text }   to an ask
//     { t: 'note', text }   a note typed to the loop: read with its next step's result, or as the next
//                           message when the turn ends first
//     { t: 'set', mode, effort, agents, server, conn, steps, disallow }   a live control: from its next step
//     { t: 'helper-stop', id }             one sub agent stopped, the run goes on
//     { t: 'hold', on }                    held between two steps, or let go on from there
//     { t: 'stop' }         end the run now
// Nothing else is printed on stdout, so a line that does not parse is not from here.

import { thinkingLevel } from '../../../models/index.mjs';
import { testCommand } from '../agent/prompt.mjs';
import { allowsCover } from '../shared/command-words.mjs';
import { readFileSync as readFile, existsSync as hasFile } from 'node:fs';
import { join as joinPath } from 'node:path';
import { runCommand } from '../tools/run.mjs';
import { readResults } from '../flows/results.mjs';
import { tokFor } from '../agent/agent-said.mjs';

// A run that ends its answer with the line LOOP DONE says the whole job is finished (loops.mjs readEnding).
export const saysDone = (text) => /^\W*LOOP DONE\W*$/im.test(String(text ?? ''));

// A fixing loop is done when its tests pass, not when its run says so (9 Oct 2026, the owner's pick: a run
// said it was finished with tests still failing). After a LOOP DONE the app runs the project's tests itself,
// as the model's commands run (in Bypass with no sandbox, tools.mjs Bash), and says what it found.
// No test command in the folder: nothing to check, and the run's word stands (skipped).
export async function confirmDone({ cwd, mode = 'ask', command = testCommand(cwd), run = runCommand, timeoutMs = Number(process.env.HEARTH_CODE_LOOP_CONFIRM_MS) || 600_000, signal } = {}) {
  if (!command) return { skipped: 'no test command in this folder' };
  const r = await run(command, { cwd, timeoutMs, maxLines: 400, signal, ...(mode === 'bypass' ? { sandbox: false } : {}) });
  const secs = Math.round((r.ms ?? 0) / 1000);
  if (r.timedOut) return { command, ok: false, failed: null, failing: [], timedOut: true, secs };
  const res = readResults(r.whole ?? (r.lines ?? []).join('\n'), r.code ?? 1);
  return { command, ok: res.ok, failed: res.failed ?? (res.ok ? 0 : null), failing: res.failing, secs };
}

// A step that runs the project's tests (the board lights its TESTS step, and a miss turns the run red).
// The agent says which steps those are (ev.tests: permissions.mjs runsTests, the rule its own check
// uses); reading or searching a test file is not one.
export const isTestRun = (ev) => Boolean(ev?.tests);

// What an "always" covers for the loop's later runs: this exact command, every edit, this site.
export function signatureOf(req) {
  if (req.name === 'Bash') return `Bash:${String(req.args?.command ?? '').trim()}`;
  if (['Edit', 'Write', 'Rename', 'Update'].includes(req.name)) return 'Edit:*';
  if (req.name === 'WebFetch') return String(req.rule ?? `WebFetch:${req.args?.url ?? ''}`);
  if (req.name === 'WebSearch') return 'WebSearch';
  if (req.name === 'Screen') return `Screen:${String(req.args?.app ?? '').trim().toLowerCase()}`;
  if (req.name === 'Computer') return `Computer:${String(req.args?.app ?? '').trim().toLowerCase()}`;
  return null; // a question, a test to confirm, a commit: asked every time
}

// A level of the model's thinking by its id, as the agent takes it; null: as the window had it.
export function levelOf(model, id, first = {}) {
  if (id == null) return { thinking: first.thinking ?? true, effort: first.effort ?? null };
  const lv = (model?.thinkingLevels ?? []).find((l) => l.id === id);
  return lv ? { thinking: Boolean(lv.effort) || lv.id === 'on', effort: lv.id } : null;
}
const levelNow = (a) => { try { return thinkingLevel(a.model, a.thinking, a.effort)?.label ?? null; } catch { return null; } };
const one = (s, n = 160) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// A step's result in a few lines, for the loop's chat (24 Dec 2026): the end of what a command printed, what a sub agent
// reported, or why it failed.
export function outOf(v) {
  if (!v) return null;
  const lines = v.kind === 'bash' || v.kind === 'job' ? v.lines ?? [] : v.kind === 'agent' ? String(v.report ?? '').split('\n') : v.kind === 'error' ? [v.message] : v.kind === 'declined' ? [v.feedback ? `Declined: ${v.feedback}` : 'Declined'] : [];
  const out = lines.map((x) => String(x ?? '').replace(/\s+$/, '')).filter((x) => x.trim()).slice(-8).map((x) => (x.length > 200 ? `${x.slice(0, 199)}…` : x));
  return out.length ? out : null;
}
// The end of a long text, cut at a line or a word where it can be.
const tailText = (s, n) => { const t = String(s ?? '').trim(); if (t.length <= n) return t; const c = t.slice(-n), at = c.search(/\n|\s/); return `…${at >= 0 && at < 80 ? c.slice(at + 1) : c}`; };
// The question as the board shows it: what it wants to do, in a line.
export function askText(req) {
  if (req.name === 'Ask') return { kind: 'question', text: one(req.args?.question, 300), options: (req.args?.options ?? []).map((o) => one(o, 80)), always: null };
  if (req.name === 'Bash') return { kind: 'permission', text: `May it run: ${one(req.args?.command, 140)}`, always: req.once ? null : 'this command' };
  if (req.name === 'Write') return { kind: 'permission', text: `May it write ${one(req.args?.path, 100)}?`, always: req.once ? null : 'every edit' };
  if (req.name === 'Edit' || req.name === 'Update') return { kind: 'permission', text: `May it change ${one(req.args?.path, 100)}?`, always: req.once ? null : 'every edit' };
  if (req.name === 'Rename') return { kind: 'permission', text: `May it rename ${one(req.args?.from ?? req.args?.name, 60)}?`, always: req.once ? null : 'every edit' };
  if (req.name === 'WebFetch') { const site = String(req.rule ?? '').replace(/^WebFetch\((.*)\)$/, '$1') || one(req.args?.url, 80); return { kind: 'permission', text: `May it read ${site}?`, always: req.rule ? site : null }; }
  if (req.name === 'WebSearch') return { kind: 'permission', text: `May it search the web for “${one(req.args?.query, 80)}”?`, always: 'web searches' };
  if (req.name === 'Screen') return { kind: 'permission', text: `May it look at ${String(req.args?.app ?? '').trim() ? `${String(req.args.app).trim()}'s window` : 'the whole screen'}?`, always: 'this app' };
  if (req.name === 'Computer') return { kind: 'permission', text: `May it work in ${one(req.args?.app, 60)} (click, type, press keys)?`, always: 'this app' };
  if (req.mcp?.tool) return { kind: 'permission', text: `May it use ${req.mcp.server}'s ${req.mcp.tool}${Object.keys(req.args ?? {}).length ? `: ${one(JSON.stringify(req.args), 160)}` : ''}?`, always: null };
  if (req.name === 'Test') return { kind: 'permission', text: 'May it use the test it wrote to decide?', always: null };
  return { kind: 'permission', text: `May it use ${req.name}?`, always: null };
}

// mode: the window's mode when the loop was made. allow: what "always" already covers for this loop.
// reads: { server, tools } of an MCP server a factory loop reads without asking (factory-look.mjs FACTORY_READS); set once
// the factory was read (readsFrom). What changes anything there still asks.
// once: what you allowed one time only: used up by the first time it is asked.
// A loop's "Allows:" words as the commands of its folder (27 Dec 2026, loops-words.mjs readAllows): the tests = this folder's own test
// command (prompt.mjs testCommand) and its package script by each runner; the build and the linter = their package scripts; anything
// else is the command as typed. A word this folder has nothing for gives nothing.
const RUNNERS = (script) => [`npm run ${script}`, `bun run ${script}`, `pnpm run ${script}`, `pnpm ${script}`, `yarn ${script}`];
export function allowsCmds(words = [], cwd = process.cwd()) {
  let scripts = {};
  try { scripts = JSON.parse(readFile(joinPath(cwd, 'package.json'), 'utf8')).scripts ?? {}; } catch { /* no package.json */ }
  const out = [];
  for (const w of words ?? []) {
    if (w === 'tests') { const t = testCommand(cwd); if (t) out.push(t); if (scripts.test && !/no test specified/.test(scripts.test)) out.push('npm test', ...RUNNERS('test')); if (t === 'bun run test' && (hasFile(joinPath(cwd, 'bun.lock')) || hasFile(joinPath(cwd, 'bun.lockb')))) out.push('bun test'); }
    else if (w === 'build' || w === 'lint') { if (scripts[w]) out.push(...RUNNERS(w)); }
    else if (w) out.push(String(w));
  }
  return [...new Set(out)];
}

export function loopIO({ input = process.stdin, output = process.stdout, mode = 'ask', allow = [], once = [], unattended = false, allows = [], cwd = process.cwd() } = {}) {
  const own = allowsCmds(allows, cwd); // what its Allows line lets run with no question
  let reads = null;
  const waiting = new Map();
  const notes = [];
  const allowed = new Set(allow), one1 = new Set(once);
  let hold = null; // while you hold it: what the agent waits on
  let agent = null, early = null; // the agent at work (watch), and a control pressed before there was one
  const ac = new AbortController();
  let seq = 0;
  let tests = null;
  let final = '';
  let lastNote = '';
  let lastStep = null; // the step a note typed meanwhile goes with (heard)
  const say = (o) => { try { output.write(`${JSON.stringify(o)}\n`); } catch { /* the window is gone */ } };
  const got = (m) => {
    if (m?.t === 'answer') { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } }
    else if (m?.t === 'note' && String(m.text ?? '').trim()) notes.push(String(m.text).trim());
    else if (m?.t === 'stop') ac.abort();
    // The page's live controls: from the agent's next step. One sub agent stopped by itself; the run goes on without it.
    else if (m?.t === 'set') { if (m.disallow) { allowed.delete(m.disallow); one1.delete(m.disallow); } setLive(m); }
    // held between two steps, and let go again (agent-work.mjs gate): a stop lets go too
    else if (m?.t === 'hold') { if (m.on) hold ??= Promise.withResolvers(); else { hold?.resolve(); hold = null; } tellModel({ held: Boolean(m.on) }, { now: true }); }
    else if (m?.t === 'helper-stop') agent?.stopHelper?.(String(m.id ?? ''));
  };
  // Lines are read with 'readable' and read(), as every key in the app is (see pick.mjs).
  let carry = '';
  input.setEncoding?.('utf8');
  input.on('readable', () => {
    let chunk;
    while ((chunk = input.read()) !== null) {
      carry += chunk;
      for (let i = carry.indexOf('\n'); i >= 0; i = carry.indexOf('\n')) { const line = carry.slice(0, i); carry = carry.slice(i + 1); try { got(JSON.parse(line)); } catch { /* not ours */ } }
    }
  });
  // The window closed: its loops end with it, and so does this run.
  input.on('end', () => { for (const w of waiting.values()) w({ choice: 'no' }); waiting.clear(); ac.abort(); });
  // What the Loops page draws while it works: the model (what it does now, its speed, the memory in use) and each sub agent, from the
  // agent's own events. Said when something changed, at most about once a second; an end at once.
  const seen = { model: {}, timer: null, last: 0, helpers: new Map(), agentsOn: new Set() };
  const tellModel = (patch, { now = false } = {}) => {
    if (Object.keys(patch).every((k) => seen.model[k] === patch[k])) return;
    Object.assign(seen.model, patch);
    const go = () => { clearTimeout(seen.timer); seen.timer = null; seen.last = Date.now(); say({ t: 'model', ...seen.model }); };
    const left = 900 - (Date.now() - seen.last);
    if (now || left <= 0) go(); else if (!seen.timer) { seen.timer = setTimeout(go, left); seen.timer.unref?.(); }
  };
  const tellHelper = (h) => {
    const was = seen.helpers.get(h.id) ?? { at: 0 }, t = Date.now();
    // between its steps only its tokens and what it does move: said once a second, at once when it starts or ends a step or thinks
    if (!h.done && was.steps === h.steps && was.doing === h.doing && was.now === h.now && t - was.at < 1000) return;
    seen.helpers.set(h.id, { at: t, steps: h.steps, doing: h.doing, now: h.now });
    say({ t: 'helper', id: String(h.id), kind: h.kind, task: one(h.task, 120), model: h.model ?? null, steps: h.steps ?? 0, last: one(h.last, 90), doing: h.done ? null : h.doing ?? null, now: h.done || !h.now ? null : one(h.now, 120), started: h.started, tokens: h.tokens ?? 0, background: Boolean(h.background), log: (h.log ?? []).slice(-14).map((s) => one(s, 110)), done: Boolean(h.done), ...(h.done ? { secs: Math.round(h.secs ?? 0), reason: h.reason ?? 'done' } : {}) });
  };
  function setLive(m) {
    if (!agent) { early = { ...early, ...m, ...(early?.conn || m.conn ? { conn: { ...early?.conn, ...m.conn } } : {}) }; return; } // the run is still starting: as soon as its agent is there
    if (m.mode) agent.setMode?.(String(m.mode));
    if ('effort' in m) { const lv = levelOf(agent.model, m.effort, first); if (lv) Object.assign(agent, lv); }
    if (m.conn) for (const [k, on] of Object.entries(m.conn)) agent.setConnector?.(k, on);
    if ('steps' in m) { agent.maxSteps = Number(m.steps) || first.steps; agent.stepsChanged = true; }
    if ('agents' in m) agent.subagents = m.agents == null ? first.agents : Boolean(m.agents);
    if ('server' in m) agent.setServer?.(m.server); // the server its steps ask for first (null: Auto), from its next step
    tellModel({ mode: agent.mode, level: levelNow(agent), agents: agent.subagents !== false }, { now: true });
  }
  let first = { thinking: true, effort: null, agents: true }; // as the window had them
  const hands = mode !== 'ask'; // Accept edits, Auto, Bypass: nobody is asked to confirm a plan
  return {
    signal: ac.signal,
    // The agent of this run, listened to from its first step (headless.mjs onAgent). effort: the loop's own thinking, if it has one;
    // agents: the window's sub agents switch, for a loop put back to "as the window".
    // conn: what this loop's runs may use (web, browser, screen).
    watch(a, { effort = null, agents = a.subagents !== false, conn = null } = {}) {
      agent = a;
      first = { thinking: a.thinking, effort: a.effort, agents, steps: a.maxSteps };
      a.gate = async (signal) => { while (hold && !signal?.aborted && !ac.signal.aborted) await Promise.race([hold.promise, new Promise((r) => { for (const s of [signal, ac.signal]) s?.addEventListener('abort', r, { once: true }); })]); };
      for (const [k, on] of Object.entries(conn ?? {})) a.setConnector?.(k, on);
      const lv = effort == null ? null : levelOf(a.model, effort);
      if (lv) Object.assign(a, lv);
      tellModel({ name: a.modelName?.() ?? null, doing: 'starting', mode: a.mode, level: levelNow(a), agents: a.subagents !== false }, { now: true });
      // What it thinks and writes as it comes, for the loop's chat (24 Dec 2026, the owner: "show what the model is doing"):
      // its last words about twice a second; a thought, once over, as a line of the run with its time. Its tokens and speed
      // count as it writes too (its stats come only when a reply ends: the page said 117 tokens through a 76 s think).
      const live = { what: null, think: '', words: '', t0: 0, thinkT0: 0, base: a.stats?.outTokens ?? 0, thought: 0, cut: 0, timer: null, last: 0 };
      const thoughtOver = () => {
        if (live.think.trim()) say({ t: 'thought', text: tailText(live.think, 2400), secs: Math.max(0, Math.round((Date.now() - live.thinkT0) / 1000)) });
        live.thought += live.think ? tokFor(a, live.think) : 0; // still counted in this reply's tokens
        live.cut += live.think.length; // a reply that thinks again after some words: only what is new is the next thought
        live.think = ''; live.thinkT0 = 0;
      };
      const sendLive = () => {
        clearTimeout(live.timer); live.timer = null; live.last = Date.now();
        if (live.what) say({ t: 'live', what: live.what, text: tailText(live.what === 'thinking' ? live.think : live.words, 1600) });
        const secs = (Date.now() - live.t0) / 1000, made = live.t0 ? live.thought + tokFor(a, live.think + live.words) : 0;
        tellModel({ tokens: live.base + made, ...(secs >= 1.5 && made > 10 ? { tps: Math.round(made / secs * 10) / 10 } : {}) });
      };
      const pieceLive = (what, all) => {
        if (what === 'writing' && live.what === 'thinking') thoughtOver();
        if (!live.t0) live.t0 = Date.now();
        if (what === 'thinking') { live.think = String(all ?? '').slice(live.cut); live.thinkT0 ||= Date.now(); } else live.words = String(all ?? '');
        live.what = what;
        const left = 450 - (Date.now() - live.last);
        if (left <= 0) sendLive(); else if (!live.timer) { live.timer = setTimeout(sendLive, left); live.timer.unref?.(); }
      };
      // a reply over (its stats) or a step begun: what it thought is a line, and the count starts again from the true one
      const turnOver = () => { thoughtOver(); clearTimeout(live.timer); live.timer = null; live.what = null; live.words = ''; live.t0 = 0; live.thought = 0; live.cut = 0; };
      a.on('reasoning', (ev) => { tellModel({ doing: 'thinking', ahead: null }); pieceLive('thinking', ev?.all); });
      a.on('text', (ev) => { tellModel({ doing: 'writing', ahead: null }); pieceLive('writing', ev?.all); });
      a.on('tool-running', (ev) => {
        tellModel({ doing: 'working', ahead: null });
        // a helper's progress lines come as more of the same step: only its first is said (the helper's own card says the rest)
        if (ev?.name === 'Agent' && ev.id) { if (seen.agentsOn.has(ev.id)) return; seen.agentsOn.add(ev.id); }
        turnOver();
        // (a helper's step is its task: the "· 0 steps" after it is its first progress line, and would stand there until it ends)
        say({ t: 'running', label: String(ev?.label ?? ev?.name ?? ''), arg: one(ev?.name === 'Agent' ? String(ev?.arg ?? '').replace(/ · \d+ steps?(?: · [\s\S]*)?$/, '') : ev?.arg, 240) });
      });
      a.on('tool', (ev) => { tellModel({ doing: 'working', ahead: null }); if (ev?.id) seen.agentsOn.delete(ev.id); });
      a.on('queued', (ev) => tellModel({ doing: 'queued', ahead: Number(ev?.ahead) || null }));
      a.on('busy', (ev) => tellModel({ doing: ev?.task ? 'checking' : 'busy', ahead: null }));
      a.on('stats', (s) => { turnOver(); live.base = s.outTokens ?? 0; tellModel({ tps: s.tps ? Math.round(s.tps * 10) / 10 : null, used: s.ctxUsed ?? null, ctx: s.ctx ?? null, tokens: s.outTokens ?? 0 }); });
      a.on('helper', tellHelper);
      if (early) { setLive(early); early = null; }
    },
    event(type, ev) {
      if (type === 'tool') {
        const test = isTestRun(ev);
        // A result not known (piped into tail with the counts cut off) leaves the last one as it was.
        const known = test && ev.tests.failed !== null && ev.tests.failed !== undefined;
        if (known) tests = { ok: !ev.tests.failed, ...(Number.isFinite(ev.tests.count) ? { count: ev.tests.count } : {}) };
        const out = outOf(ev.view);
        say({ t: 'tool', label: ev.label, arg: one(ev.arg, 240), error: Boolean(ev.error), given: Boolean(ev.given), test, ...(known ? { failed: Boolean(ev.tests.failed) } : {}), ...(out ? { out } : {}) });
        if (!ev.given) lastStep = `${ev.label}(${one(ev.arg, 60)})`;
      // (Auto's check that would ask: in a loop it asks nobody, the step is skipped with its reason, loops.mjs; so the line says what the check found)
      } else if (type === 'note') { lastNote = one(ev.auto && !ev.auto.run ? String(ev.text ?? '').replace(/^Auto asks you: /, 'Auto’s check is not sure: ') : ev.text, 400); say({ t: 'note', text: lastNote }); }
      else if (type === 'steered') for (const text of ev.notes ?? []) say({ t: 'heard', text: one(text, 400), after: lastStep });
      else if (type === 'assistant' && String(ev.text ?? '').trim()) { if (ev.final) final = ev.text; say({ t: 'text', text: String(ev.text).trim().slice(0, 4000), final: Boolean(ev.final) }); }
    },
    // The answer to anything the run asks. A plan to confirm and a check-in go to the window only in
    // Manual mode; a "stuck" question is skipped, as in every run nobody watches.
    async ask(req) {
      if (req.name === 'Ask') {
        if (req.kind === 'stuck') return { choice: 'skip' };
        if ((req.kind === 'plan' || req.kind === 'checkin') && hands) return { choice: 'answer', text: req.kind === 'plan' ? 'yes' : 'keep going' };
        // An unattended run decides and notes: a question of its own never waits on the board.
        if (unattended) {
          const q = one(req.args?.question ?? req.args?.text ?? '', 200);
          say({ t: 'note', text: `Answered its own question instead of waiting on you${q ? ` ("${q}")` : ''}: decide, note it in the report, and finish` });
          return { choice: 'answer', text: 'No one is watching: make the sensible choice, note what you assumed in your report, and finish. Do not ask again.' };
        }
      }
      if (reads && req.mcp?.server === reads.server && reads.tools.has(req.mcp.tool)) return { choice: 'yes' };
      const sig = signatureOf(req);
      if (sig && (allowed.has(sig) || one1.delete(sig))) return { choice: 'yes' };
      // one of its own job's commands (its Allows line): in every mode, with no question
      if (req.name === 'Bash' && allowsCover(req.args?.command, own, cwd)) return { choice: 'yes' };
      if (ac.signal.aborted) return { choice: 'no' };
      const id = ++seq;
      // auto: Auto's check would not let it run by itself, with its reason (agent-step.mjs autoReason): the loop skips it at once (loops.mjs)
      const a = await new Promise((resolve) => { waiting.set(id, resolve); say({ t: 'ask', id, name: req.name, sig, ...(req.autoReason ? { auto: one(req.autoReason, 200) } : {}), ...askText(req) }); });
      if (req.name === 'Ask') return a.choice === 'no' && !a.text ? { choice: 'no' } : { choice: 'answer', text: String(a.text ?? (a.choice === 'yes' || a.choice === 'always' ? 'yes' : '')).trim() || 'yes' };
      if (a.choice === 'always' && sig) allowed.add(sig);
      return a.choice === 'yes' || a.choice === 'always' ? { choice: 'yes' } : { choice: 'no', ...(a.text ? { feedback: String(a.text) } : {}) };
    },
    // Notes typed while it worked: with its next step's result (agent.mjs steering), or, when the turn
    // ends first, the next message of the same conversation (more).
    steering() { return notes.splice(0); },
    more() { return notes.length ? notes.shift() : null; },
    // A run that did not finish and said nothing: the app's last line says why (the model gone, out of steps).
    // more: its cost and its copies for undo (cli.jsx).
    // The loop's page check (cli.jsx, flows/layoutcheck.mjs checkPage): what it found, for the board.
    page(when, r = {}) { say({ t: 'page', when, page: r.page ?? '', count: r.problems?.length ?? 0, ...(r.skipped ? { skipped: one(r.skipped, 200) } : {}), secs: r.secs ?? 0 }); },
    // The loop's look at the Code Factory (cli.jsx, factory-look.mjs): what it read, for the card and the board.
    factory(when, r = {}) { say({ t: 'factory', when, ...r }); },
    readsFrom(server, tools) { reads = server ? { server, tools } : null; },
    // The app's own run of the tests after a LOOP DONE (confirmDone): what it found is the run's test result.
    confirm(when, c = {}) {
      if (when === 'after' && !c.skipped) tests = { ok: Boolean(c.ok), ...(Number.isFinite(c.failed) ? { count: c.failed } : {}) };
      say({ t: 'confirm', when, ...(c.command ? { command: one(c.command, 120) } : {}), ...(when === 'after' ? { ok: Boolean(c.ok), failed: c.failed ?? null, failing: (c.failing ?? []).map((n) => one(n, 100)), timedOut: Boolean(c.timedOut), secs: c.secs ?? 0 } : {}), ...(c.skipped ? { skipped: one(c.skipped, 160) } : {}) });
    },
    end(r, more = {}) { say({ t: 'end', reason: r.reason, final: String(r.finalText || final || (r.reason === 'done' ? '' : lastNote)).trim().slice(0, 6000), secs: r.secs, steps: r.steps, tests, ...more }); },
    fail(message) { say({ t: 'end', reason: 'error', final: String(message), secs: 0, steps: 0, tests }); },
  };
}
