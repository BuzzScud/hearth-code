// What the Sub agents page draws (24 Dec 2026, the owner: a page "that controls every aspect of sub agent operation", in the look
// of their Run Timeline component, with proof that a change is in force; their rule: no acted work on a page). Pure readers:
//   runsWithHelpers(home, { limit })   the newest saved conversations in which sub agents worked, newest first (their files, read only)
//   helpersOf(list)                    every helper of those conversations, with how it ended (the page's cards)
//   runOf(session)                     one of them as lanes on a clock: the conversation's own steps, and each helper from its
//                                      start to its end with the steps it took (store.mjs keeps each row's time, and a helper's
//                                      row its seconds, steps, tokens and trail)
//   forecast(run, R)                   the same run as it would go with the settings R (shared/subagent-rules.mjs): who is not sent,
//                                      who stops at a lower step limit, who waits its turn, where the reminders come. Every time in
//                                      it is one the run recorded: nothing is made up, and what the run did not record is not claimed.
//   liveRun(events)                    a test run under way (loop-run.mjs's events) in the same shape
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { firstParts, kindOn, remindAt, stepsFor } from '../shared/subagent-rules.mjs';
import { isProject } from '../agent/helper-proof.mjs';
import { namesCode } from '../agent/agent-said.mjs';

const one = (s, n = 120) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// A look of the conversation's own (agent-work.mjs counts these in a row for the reminder): by the row's label, as the window says it.
const LOOKS = /^(Read|List|Search|Map|CodeSearch|LSP|Database)\b/;
const kindOf = (label) => (/^explore$/i.test(label) ? 'explore' : /^lookup$/i.test(label) ? 'lookup' : /^agent$/i.test(label) ? 'general' : String(label ?? '').toLowerCase());
const FIRST = / ?,? ?handed to a helper first$/;

// The last request of a saved conversation in which a helper worked → { id, title, at, end, secs, chars, lanes } or null.
export function runOf(s) {
  const items = Array.isArray(s?.items) ? s.items : [];
  const isAgent = (i) => i?.type === 'tool' && i.view?.kind === 'agent';
  const lastAgent = items.findLastIndex(isAgent);
  if (lastAgent < 0) return null;
  const from = items.slice(0, lastAgent + 1).findLastIndex((i) => i?.type === 'user');
  const nextUser = items.findIndex((i, k) => k > lastAgent && i?.type === 'user');
  const rows = items.slice(Math.max(0, from), nextUser < 0 ? items.length : nextUser);
  const timed = rows.filter((i) => Number.isFinite(i?.at));
  if (!timed.length) return null;
  const helpers = rows.filter(isAgent).map((i, n) => {
    const secs = Number(i.view.secs) || 0, start = i.at - secs * 1000;
    const trail = (i.view.trail ?? []).filter((t) => Number.isFinite(t?.at) && t.label !== 'App').map((t) => ({ at: t.at, label: String(t.label ?? ''), arg: one(t.arg, 90), ...(t.error ? { error: true } : {}) }));
    const first = FIRST.test(String(i.arg ?? '')) || String(i.call ?? '').startsWith('agent_first');
    return { id: String(i.call ?? i.key ?? `h${n}`), kind: kindOf(i.label), label: String(i.label ?? 'Agent'), task: one(String(i.arg ?? '').replace(FIRST, ''), 80), first, start, end: i.at, secs, steps: Number(i.view.steps) || trail.length, tokens: Number(i.view.tokens) || 0, reason: String(i.view.reason ?? ''), trail,
      // its replies: what its step limit counts. A run saved before 24 Dec 2026 did not keep them: one that stopped at its limit had
      // used the 30 there were then, and of one that ended by itself nothing is known (so nothing is claimed about a lower limit)
      replies: Number.isFinite(i.view.replies) ? i.view.replies : String(i.view.reason ?? '') === 'limit' ? 30 : null,
      // its replies when the step limit stopped it, before the report (saved since 27 Dec 2026)
      stepReplies: Number.isFinite(i.view.stepReplies) ? i.view.stepReplies : null };
  });
  const t0 = Math.min(timed[0].at - (Number(timed[0].ms) || 0), ...helpers.map((h) => h.start));
  const end = Math.max(...timed.map((i) => i.at));
  const own = rows.filter((i) => i?.type === 'tool' && !isAgent(i) && Number.isFinite(i.at)).map((i, n) => ({ id: String(i.key ?? `s${n}`), label: String(i.label ?? ''), arg: one(i.arg, 90), at: i.at, ms: Number(i.ms) || 0, look: LOOKS.test(String(i.label ?? '')), ...(i.error ? { error: true } : {}) }));
  const asked = rows.find((i) => i?.type === 'user');
  // the folder it ran in and the message, for the Sent first switches (27 Dec 2026): whether the folder is a project, whether the
  // message names code; a folder no longer on this Mac is not held against it
  const folder = String(s.cwd ?? ''), ask = String(asked?.text ?? '');
  const project = folder && existsSync(folder) ? isProject(folder) : undefined, code = ask ? namesCode(ask, { folder }) : undefined;
  const sec = (t) => Math.max(0, Math.round((t - t0) / 100) / 10);
  return {
    folder, project, code,
    id: String(s.id ?? ''), title: one(String(s.title ?? '').replace(/\[Image #\d+\]\s*/g, ''), 90) || 'Untitled chat', at: t0, secs: sec(end), chars: String(asked?.text ?? s.title ?? '').length,
    work: helpers.some((h) => h.first && h.task === 'its tests'),
    lanes: [
      { id: 'main', main: true, name: 'The chat’s model', role: 'Main', steps: own.map((x) => ({ id: x.id, label: x.label, arg: x.arg, at: sec(x.at), took: Math.round(x.ms / 100) / 10, look: x.look, ...(x.error ? { error: true } : {}) })) },
      ...helpers.map((h) => ({ id: h.id, kind: h.kind, name: h.task || h.label, role: h.kind === 'general' ? 'General' : h.kind === 'lookup' ? 'Lookup' : h.kind === 'explore' ? 'Explore' : h.label, first: h.first, start: sec(h.start), took: Math.round(h.secs * 10) / 10, steps: h.steps, replies: h.replies, stepReplies: h.stepReplies, tokens: h.tokens, reason: h.reason,
        trail: h.trail.map((t) => ({ at: sec(t.at), label: t.label, arg: t.arg, ...(t.error ? { error: true } : {}) })) })),
    ],
  };
}

// The newest saved conversations in which helpers worked: [{ file, id, title, at, helpers, folder }], read from each folder's saved ones.
export function runsWithHelpers(home, { limit = 8, look = 400 } = {}) {
  const dir = join(home, 'sessions');
  let files = [];
  try { for (const d of readdirSync(dir)) { const f = join(dir, d); let names = []; try { names = readdirSync(f); } catch { continue; } for (const n of names) if (n.endsWith('.json')) { try { files.push({ file: join(f, n), m: statSync(join(f, n)).mtimeMs, folder: d }); } catch {} } } } catch { return []; }
  files.sort((a, b) => b.m - a.m);
  const out = [];
  for (const f of files.slice(0, look)) {
    if (out.length >= limit) break;
    let raw;
    try { raw = readFileSync(f.file, 'utf8'); } catch { continue; }
    if (!raw.includes('"kind":"agent"')) continue; // most have none: not parsed
    let s;
    try { s = JSON.parse(raw); } catch { continue; }
    const run = runOf(s);
    if (run && run.lanes.length > 1) out.push({ file: f.file, id: run.id, title: run.title, at: run.at, helpers: run.lanes.length - 1, secs: run.secs, folder: String(s.cwd ?? '') });
  }
  return out;
}
// Every helper of the saved conversations in list (runsWithHelpers' rows), for the Sub agents page's cards (28 Dec 2026, the owner
// picked "3 · Helpers": every helper of every saved chat, with how it ended): [{ id, title, at, helpers: [{ id, name, role, kind,
// first, took, steps, replies, stepReplies, tokens, reason }] }], no trail (the page asks for one chat's run when a card is pressed).
// A file read before and not changed since is not read again.
const SEEN = new Map();
export function helpersOf(list) {
  return (list ?? []).map((r) => {
    let m = 0; try { m = statSync(r.file).mtimeMs; } catch { return null; }
    const was = SEEN.get(r.file);
    const run = was && was.m === m ? was.run : readRun(r.file);
    SEEN.set(r.file, { m, run });
    if (!run) return null;
    return { id: r.id, title: r.title, at: r.at, helpers: run.lanes.filter((l) => !l.main).map((l) => ({ id: l.id, name: l.name, role: l.role, kind: l.kind, first: Boolean(l.first), took: l.took, steps: l.steps, replies: l.replies ?? null, stepReplies: l.stepReplies ?? null, tokens: l.tokens, reason: l.reason ?? '' })) };
  }).filter(Boolean);
}
export function readRun(file) { try { return existsSync(file) ? runOf(JSON.parse(readFileSync(file, 'utf8'))) : null; } catch { return null; } }

// The run as it would go with these settings. Each helper lane gets: sent (false: why), start and took as they would be, waited
// (seconds in line), cutAt (the step it would stop at: stopsAt, the second) and report (asked for one there). The main lane gets
// reminders: the seconds at which a reminder would end one of its results. totals: { sent, of, secs, tokens, wait, firstDone }.
export function forecast(run, R) {
  if (!run) return null;
  const lanes = run.lanes.map((l) => ({ ...l }));
  const main = lanes.find((l) => l.main), helpers = lanes.filter((l) => !l.main);
  // who is sent before the first step
  const firsts = firstParts(R, { work: run.work, chars: run.chars, project: run.project, code: run.code });
  for (const h of helpers) {
    h.was = { start: h.start, took: h.took, steps: h.steps, tokens: h.tokens };
    h.sent = true; h.why = null; h.waited = 0; h.cutAt = null; h.report = false;
    if (h.first && !firsts.parts.includes(h.name)) { h.sent = false; h.why = firsts.why ?? `only ${firsts.parts.length} ${firsts.parts.length === 1 ? 'is' : 'are'} sent first`; }
    else if (['explore', 'lookup', 'general'].includes(h.kind) && !kindOn(R, h.kind)) { h.sent = false; h.why = `${h.kind} helpers are off`; }
    if (!h.sent) continue;
    // its step limit (it counts replies): with fewer than it used, it stops about where that share of its calls ended in the run;
    // with more than the limit that stopped it, it would have gone on, and how far is not known
    const most = stepsFor(R, h.kind);
    // what its limit counted: its replies before the report (27 Dec 2026: the report's own were counted, so a helper stopped at 60 that
    // then wrote its report, 62, was drawn as cut at 60 with nothing changed); an older row stopped at its limit with a few more than
    // this limit was stopped at this limit
    const used = h.stepReplies ?? (h.reason === 'limit' && h.replies != null && h.replies >= most && h.replies <= most + 5 ? most : h.replies);
    if (used != null && used > most && h.trail.length) {
      const n = Math.max(1, Math.min(h.trail.length, Math.round(h.trail.length * most / h.replies))), at = h.trail[n - 1].at;
      h.cutAt = most; h.cutStep = n; h.report = Boolean(R['report.atLimit']);
      h.tokens = Math.round(h.was.tokens * (n / h.trail.length));
      h.steps = n; h.took = Math.max(0.1, Math.round((at - h.start) * 10) / 10);
    } else if (h.reason === 'limit' && used != null && most > used) h.longer = true;
    else if (h.replies == null && most < 30) h.unknown = true; // an older run that ended by itself: its replies were not kept
  }
  // side by side: past the most at once, the next one waits for the first that ends
  const most = Math.max(1, R['atOnce.side']), going = [];
  for (const h of helpers.filter((x) => x.sent).sort((a, b) => a.start - b.start)) {
    let start = h.start;
    const busy = () => going.filter((e) => e > start);
    while (busy().length >= most) start = Math.min(...busy());
    h.waited = Math.round((start - h.start) * 10) / 10;
    h.start = Math.round(start * 10) / 10;
    going.push(h.start + h.took);
  }
  // the reminders: after so many looks of its own in a row (a step that is no look starts the count again)
  const reminders = [];
  if (main) { let row = 0; for (const s of main.steps) { row = s.look && !s.error ? row + 1 : 0; if (row && remindAt(R, row)) reminders.push({ at: s.at, after: row }); } main.reminders = reminders; }
  const sent = helpers.filter((h) => h.sent), firstSent = sent.filter((h) => h.first), firstWas = helpers.filter((h) => h.first);
  const endOf = (list, was) => (list.length ? Math.max(...list.map((h) => (was ? h.was.start + h.was.took : h.start + h.took))) : 0);
  return {
    ...run, lanes,
    totals: {
      sent: sent.length, of: helpers.length,
      secs: Math.round(sent.reduce((n, h) => n + h.took, 0) * 10) / 10, wasSecs: Math.round(helpers.reduce((n, h) => n + h.was.took, 0) * 10) / 10,
      tokens: sent.reduce((n, h) => n + h.tokens, 0), wasTokens: helpers.reduce((n, h) => n + h.was.tokens, 0),
      wait: Math.round(sent.reduce((n, h) => n + h.waited, 0) * 10) / 10,
      // when the model's own first step can start: the last helper sent first has reported
      firstDone: Math.round(endOf(firstSent, false) * 10) / 10, wasFirstDone: Math.round(endOf(firstWas, true) * 10) / 10,
      reminders: reminders.length,
    },
    changed: helpers.some((h) => !h.sent || h.cutAt || h.waited > 0 || h.longer),
  };
}

// A test run under way or over, from its events (loop-run.mjs: helper, tool, model, end), in the same shape as a saved one.
export function liveRun({ title = 'Test run', started, now = Date.now(), events = [] } = {}) {
  const sec = (t) => Math.max(0, Math.round((t - started) / 100) / 10);
  const hs = new Map(), own = [];
  let ended = null;
  for (const e of events) {
    if (e.t === 'helper') {
      const h = hs.get(e.id) ?? { id: String(e.id), first: String(e.id).startsWith('agent_first'), at0: e.started ?? e.at, trail: [], seen: 0 };
      Object.assign(h, { kind: kindOf(e.kind), label: String(e.kind ?? 'Agent'), task: one(String(e.task ?? '').replace(FIRST, ''), 80), steps: e.steps ?? h.steps ?? 0, tokens: e.tokens ?? h.tokens ?? 0, done: Boolean(e.done), reason: e.reason ?? '', secs: e.secs ?? null, last: e.at });
      if ((e.steps ?? 0) > h.seen) { h.seen = e.steps; h.trail.push({ at: sec(e.at), label: String(e.last ?? 'Step').split('(')[0], arg: one(String(e.last ?? '').replace(/^[^(]*\(?|\)$/g, ''), 90) }); }
      hs.set(e.id, h);
    } else if (e.t === 'tool' && !e.given) own.push({ id: `s${own.length}`, label: String(e.label ?? ''), arg: one(e.arg, 90), at: sec(e.at), took: 0, look: LOOKS.test(String(e.label ?? '')), ...(e.error ? { error: true } : {}) });
    else if (e.t === 'end') ended = e;
  }
  const helpers = [...hs.values()].map((h) => { const start = sec(h.at0 ?? started); return { id: h.id, kind: h.kind, name: h.task || h.label, role: h.kind === 'general' ? 'General' : h.kind === 'lookup' ? 'Lookup' : h.kind === 'explore' ? 'Explore' : h.label, first: h.first, start, took: Math.max(0.1, Math.round((h.done && h.secs != null ? h.secs : sec(h.done ? h.last : now) - start) * 10) / 10), steps: h.steps, tokens: h.tokens, reason: h.done ? h.reason || 'done' : 'working', going: !h.done, trail: h.trail }; });
  return { id: 'test', test: true, title, at: started, secs: sec(ended?.at ?? now), going: !ended, reason: ended?.reason ?? null, said: one(ended?.final, 400), work: helpers.some((h) => h.name === 'its tests'), chars: 999,
    lanes: [{ id: 'main', main: true, name: 'The chat’s model', role: 'Main', steps: own }, ...helpers] };
}
