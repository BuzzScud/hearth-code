// What a loop's words say (loops.mjs, moved here on 13 Oct 2026 so each file can be read whole): /loop as typed
// (parseLoop), a task asked about first (unclearOf), a loop in a sentence (readSentence), a loop's own rules as the
// form types them (rulesOf, fieldsOf, limitWhy), what each run is told (loopNote), a fixing loop that is stuck
// (stuckWhy) and how a run ended, in a line for the board (summaryOf). No files and no processes: loops.mjs has those
// and gives every name here on to the files that import it.
import { readNever, readDays, readSched, schedWords } from './loop-when.mjs';

export const KINDS = ['debug', 'test', 'web', 'task'];
const UNIT = { s: 1, m: 60, h: 3600, d: 86_400 };
// The shortest gap between two runs of a loop (a test sets HEARTH_CODE_LOOP_MIN_SECS).
export const minSecs = (env = process.env) => Math.max(1, Number(env.HEARTH_CODE_LOOP_MIN_SECS) || 60);
export const SELF_SECS = 600; // no time given: ten minutes, unless a run says NEXT RUN IN <n> MIN
export const RETRY_SECS = 15; // a debugging loop tries again this long after a miss
export const MAX_HOURS = 24;
export const MAX_USD = 5;
export const UNTIL_RUNS = 20; // "until it's done" for a loop with no tests to say so: at most this many runs, when no number is given
// A loop on set days, or with a day or more between its runs (21 Dec 2026): the 24 hours every other loop ends after are not
// for it, or it would never run twice; and it is brought back when its process has gone (loops-keeper.mjs).
export const longLived = (l) => Boolean(l?.never) || Boolean(l?.sched) || (l?.every ?? 0) >= 86_400;
// A loop that never stops (23 Dec 2026, the owner: "i want to make a loop that is trully a loop"; their picks): only you end it, or a
// limit you typed. A run that says LOOP DONE does not, nor does a fix that gets no closer. A question nobody answers is skipped after
// its wait and kept for you; the same one again is skipped at once. A run that could not reach the model, or had no tokens left, is
// tried again after a longer wait each time (BACK_OFF) and counts as no run. every: 0 is a pace too: the next run starts as the last
// one ends ("right away"), but for one that found nothing to do (QUIET_MS: it answered at once with no step), which waits IDLE_SECS.
export const BACK_OFF = [15, 30, 60, 120, 300];
export const QUIET_MS = 30_000;
export const IDLE_SECS = 60;
// ---- how one loop works, over the window's own settings (23 Dec 2026, the owner: "add more settings and live controls") ----
//   effort   its thinking, a level's id (the model's own list); null: as the window has it
//   agents   sub agents, true or false; null: as the window has it
//   wait     minutes a question waits for you before it is skipped, 0 at once; null: the usual (ASK_WAIT); FOR_ME: for ever
//   longest  minutes a run may take; null: no limit
//   server   the server its runs ask for first, by the id hearth's door gives it (boreas, atlas-seats); null: Auto, the door's
//            own pick. A preference, never a hold: a step goes elsewhere when that server is busy or away, and says so (24 Dec 2026)
// A question waits this long on every loop, then is skipped and kept for you (24 Dec 2026, the owner's pick "Wait 2 min, then
// skip": a loop on set days had asked "May it run: ps …" at 3:50 AM and waited 6 h 52 min for the yes). Until then only a loop
// that never stops skipped (after 10 minutes) and every other one waited for ever, which null meant. Now null is the usual,
// and only a loop set to "Waits for me" by hand (FOR_ME) waits for ever; one saved before today with null takes the usual.
export const ASK_WAIT = 2;
export const FOR_ME = 'me';
export const waitOf = (l) => (l?.wait === FOR_ME ? null : l?.wait ?? ASK_WAIT);
export const NEVER_LONGEST = 120;
export const OWN_KEYS = ['effort', 'agents', 'wait', 'longest', 'server'];
// What a loop's runs may use, as the chat's + menu has it (agent.mjs connectorsNow); a loop's own answer goes over these.
export const CONNECTORS = { web: true, browser: false, screen: true };
// The ones a form or a file names, and whether it never stops: carried along as they are.
export const moreOf = (f) => Object.fromEntries(['never', ...OWN_KEYS].filter((k) => f?.[k] !== undefined).map((k) => [k, f[k]]));
const AS_IS = /^(|as is|as the window|as \/effort|default)$/i;
// One of them as a form, a file or a control says it → its value, or undefined when it cannot be read.
export function readOwn(key, v) {
  const t = String(v ?? '').trim().toLowerCase();
  if (key === 'effort') return AS_IS.test(t) ? null : /^[a-z][a-z0-9_-]{0,19}$/.test(t) ? t : undefined;
  if (key === 'agents') return AS_IS.test(t) ? null : /^(on|yes|true)$/.test(t) ? true : /^(off|no|false)$/.test(t) ? false : undefined;
  if (key === 'server') return AS_IS.test(t) || /^(auto|any|fastest|auto \(fastest\))$/.test(t) ? null : /^[a-z0-9][a-z0-9-]{0,39}$/.test(t) ? t : undefined;
  if (key === 'wait' && /^(for ?ever|for me)$/.test(t)) return FOR_ME;
  if (/^(for ?ever|for me|no limit|none|any|the usual)$/.test(t) || t === '') return null;
  const m = /^(\d{1,4})\s*(m|min|mins|minutes?|h|hours?)?$/.exec(t);
  if (!m) return undefined;
  const n = Number(m[1]) * (/^h/.test(m[2] ?? '') ? 60 : 1);
  return key === 'longest' && n < 1 ? undefined : n <= 1440 ? n : undefined;
}
// The same said back, for a form and a loop's file.
export const ownField = (key, v) => (key === 'server' ? v ?? 'auto' : key === 'agents' ? (v == null ? 'as the window' : v ? 'on' : 'off') : key === 'effort' ? v ?? 'as the window' : key === 'wait' ? (v === FOR_ME ? 'for me' : `${v ?? ASK_WAIT} min`) : v == null ? 'no limit' : `${v} min`);
export const PRESET = {
  debug: 'Some tests in this folder fail. Find why and fix the code until every test passes.',
  test: 'Run the tests. Say which fail and why. This is only a question: change no file.',
};
export const guessKind = (message) => (/\b(fix|debug|bug|bugs|broken)\b/i.test(message) ? 'debug'
  : /https?:\/\/|\b(web|page|pages|site|sites|url|release|releases|browse|news|blog)\b|\b[a-z0-9-]+\.(com|org|net|io|sh|dev|ai|app|co)\b/i.test(message) ? 'web'
  : /\b(test|tests|check|lint|build)\b/i.test(message) ? 'test' : 'task');
const PRESET_NAME = { debug: 'Fix the failing tests', test: 'Run the tests' };
const nameOf = (message) => { const t = String(message).replace(/\s+/g, ' ').trim().split(/[.:!?](?:\s|$)/)[0]; return t.length > 28 ? `${t.slice(0, 27)}…` : t; };
export const everyWord = (secs) => (!secs ? '' : secs % 86_400 === 0 ? `${secs / 86_400}d` : secs % 3600 === 0 ? `${secs / 3600}h` : secs % 60 === 0 ? `${secs / 60}m` : `${secs}s`);

// A time as people write it: 10m, 10 min, 10 minutes, 1.5h, 2 hours, 30 seconds, every hour.
const UNIT_WORD = String.raw`(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|d|days?)`;
const LEAD_TIME = new RegExp(String.raw`^(?:every\s+)?(?:(\d+(?:\.\d+)?)\s*${UNIT_WORD}|(?:an?\s+)?(second|minute|hour|day))\b[,:]?\s*`, 'i');
const TAIL_TIME = new RegExp(String.raw`[\s,]+every\s+(?:(\d+(?:\.\d+)?)\s*${UNIT_WORD}|(?:an?\s+)?(second|minute|hour|day))\s*[.!]?$`, 'i');
const secsOf = (m) => Math.round(Number(m[1] ?? 1) * UNIT[(m[2] ?? m[3])[0].toLowerCase()]);
// How often, as the form, a file and the board say it: 10m · weekdays at 09:00 · until done · own pace.
export const paceField = (l) => (l.until ? 'until done' : l.sched ? schedWords(l.sched) : l.every === 0 ? 'right away' : l.every ? everyWord(l.every) : 'own pace');

// What follows /loop: [debug|test|web] [10m] [message] [every 10 minutes]. The time comes first or
// last ("every …"), in short or long words. A kind alone uses its ready-made message; a debugging
// loop with no time runs until its tests pass; any other loop with no time paces itself.
export function parseLoop(text, { min = minSecs() } = {}) {
  let rest = String(text ?? '').trim();
  let kind = null;
  let m = /^(debug|tests?|web)\b\s*/i.exec(rest);
  if (m) { kind = m[1].toLowerCase().replace(/^tests$/, 'test'); rest = rest.slice(m[0].length); }
  let every = null;
  m = LEAD_TIME.exec(rest) ?? TAIL_TIME.exec(rest);
  if (m) { every = secsOf(m); rest = `${rest.slice(0, m.index)}${rest.slice(m.index + m[0].length)}`; }
  let message = rest.trim();
  let name = null;
  if (!message) {
    if (kind && PRESET[kind]) { message = PRESET[kind]; name = PRESET_NAME[kind]; }
    else return { error: kind === 'web' ? 'A web loop needs to know what to look at: /loop web 30m read the Bun release page and tell me when there is a new version' : 'A loop needs a message: /loop 10m check the tests and say what fails' };
  }
  kind ??= guessKind(message);
  let note = '';
  if (every !== null && every < min) { note = ` (the shortest gap is ${everyWord(min)})`; every = min; }
  return { kind, every, until: kind === 'debug' && every === null, message, name: name ?? nameOf(message), note };
}

// A task the rules cannot read well, asked about before the loop starts (4 Oct 2026, the owner's
// pick after "/loop test5m" made a loop whose whole task was the word "test5m"): a kind and a time
// typed together, or a single word. No model is asked. Answers null, or { why, options } for the
// board's setup: use (the kind and time it looks like), keep (the words as they are), again.
const GLUED = /^(tests?|debug|fix|web)(\d+(?:\.\d+)?)(s|m|h|mins?|hrs?)$/i;
export function unclearOf(text) {
  const t = String(text ?? '').trim();
  if (isLoopCommand(t)) return null; // "/loop 2 every 7m" changes a loop that is there
  const g = GLUED.exec(t);
  if (g) {
    const kind = /^t/i.test(g[1]) ? 'test' : /^web$/i.test(g[1]) ? 'web' : 'debug';
    const secs = Math.round(Number(g[2]) * UNIT[g[3][0].toLowerCase()]);
    const what = { test: 'Run the tests', debug: 'Fix the failing tests', web: 'Read a web page' }[kind];
    return { why: `"${t}" looks like two things typed together: "${g[1]}" and "${g[2]}${g[3]}".`, options: [
      { act: 'use', kind, every: everyWord(secs), label: `${what}, every ${everyWord(secs)}`, note: { test: 'runs them and says what fails; changes no file', debug: 'fixes the code until every test passes', web: 'you say which page next' }[kind] },
      { act: 'keep', label: `Keep "${t}" as what each run does`, note: 'the model gets only this word' },
      { act: 'again', label: 'Type it again', note: '' },
    ] };
  }
  const p = parseLoop(t);
  if (p.error || PRESET[p.kind] === p.message || /\s/.test(p.message) || [...p.message].length >= 16 || /^https?:/i.test(p.message)) return null;
  return { why: `"${p.message}" is one word. Each run gets only these words, so say what it should do.`, options: [
    { act: 'again', label: 'Type it again', note: 'e.g. "run the tests and say what fails"' },
    { act: 'keep', label: `Keep "${p.message}" as what each run does`, note: 'the model gets only this word' },
  ] };
}

// /loop <a sentence> (9 Oct 2026, the owner: "can we make 1 command for it all? … easier to set up"):
// the words as people say them, read for how often and when it stops, the rest being what each run
// does. "run the tests every 10 min until 6pm", "check bun.sh/blog every hour, stop after 5 runs",
// "fix the failing tests until they pass". A phrase of time or count is taken out of the message; a
// goal ("until they pass") stays in it, and makes a fixing loop run until done. No model is asked.
// Answers { fields, found } (the setup's fields, rulesOf reads them; found: the phrases it took), or
// { error } when nothing is left to do.
const STOP_COUNT = String.raw`(?:(?:and\s+)?(?:stop|end)\s+)?after\s+(\d+)\s+(?:runs?|times|tries)|(\d+)\s+times`;
const STOP_TIME = String.raw`(?:(?:and\s+)?(?:stop|end)\s+(?:at\s+)?|until\s+|till\s+|(?:and\s+)?stop\s+at\s+)(\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2})`;
const STOP_FOR = String.raw`for\s+(?:the\s+next\s+)?(\d+(?:\.\d+)?)\s*(minutes?|mins?|m|hours?|hrs?|h)\b|for\s+(?:an?\s+)(hour|minute)\b`;
const EVERY_ANY = new RegExp(String.raw`(?:^|[\s,])(?:every\s+(?:(\d+(?:\.\d+)?)\s*${UNIT_WORD}|(?:an?\s+)?(second|minute|hour|day))|(hourly|daily))\b`, 'i');
const UNTIL_DONE = /\buntil\s+(?:(?:they|it|all|every\s+test|the\s+tests?)\s+)*(?:all\s+)?(?:pass(?:es)?|is\s+(?:fixed|green|done)|are\s+(?:fixed|green)|(?:it'?s|its)\s+(?:fixed|done)|done|green|fixed)\b/i;
export function readSentence(text, { now = Date.now() } = {}) {
  let rest = String(text ?? '').trim().replace(/^\/loops?\b\s*/i, '');
  const found = [];
  const fields = { every: null, runs: 'no limit', stopAt: 'none' };
  // "never stop", "non-stop", "until I stop it": it goes on for good, right after each run unless a pace is said too.
  const nv = readNever(rest);
  if (nv?.rest) rest = nv.rest;
  const take = (re, fn) => { const m = new RegExp(re.source ?? re, 'i').exec(rest); if (!m) return; found.push(m[0].trim().replace(/^,\s*/, '')); fn(m); rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`; };
  // A kind and a time first, as /loop always read them ("test 5m", "debug", "web 30m …").
  const lead = /^(debug|tests?|web)\b\s*/i.exec(rest);
  let kind = null;
  if (lead) { kind = lead[1].toLowerCase().replace(/^tests$/, 'test'); rest = rest.slice(lead[0].length); }
  // Set days and a time ("every weekday at 9"), unless a gap is there ("every 10 min"): loop-when.mjs.
  const gap = LEAD_TIME.exec(rest) ?? EVERY_ANY.exec(rest);
  const set = !gap || (/day|daily/i.test(gap[0]) && !/\d/.test(gap[0])) ? readDays(rest) : null;
  if (set) { found.push(...set.found); fields.every = schedWords(set.sched); rest = set.rest; }
  const lt = set ? null : LEAD_TIME.exec(rest);
  if (lt) { found.push(lt[0].trim()); fields.every = everyWord(secsOf(lt)); rest = rest.slice(lt[0].length); }
  if (!fields.every) take(EVERY_ANY, (m) => { fields.every = m[4] ? (m[4].toLowerCase() === 'daily' ? '1d' : '1h') : everyWord(secsOf([m[0], m[1], m[2], m[3]])); });
  take(new RegExp(STOP_COUNT, 'i'), (m) => { fields.runs = m[1] ?? m[2]; });
  take(new RegExp(STOP_TIME, 'i'), (m) => { fields.stopAt = m[1].replace(/\s+/g, ''); });
  take(new RegExp(STOP_FOR, 'i'), (m) => { fields.stopAt = m[1] ? `${m[1]}${m[2][0].toLowerCase()}` : m[3].toLowerCase() === 'hour' ? '1h' : '1m'; });
  // What is left is what each run does, tidied of the commas and "and"s the phrases leave.
  let message = rest.replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/(^|[,.]\s*)(and|then)\s*$/i, '').replace(/[\s,;:-]+$/, '').replace(/^[\s,;:-]+/, '').trim();
  if (!message && kind && PRESET[kind]) message = PRESET[kind];
  if (!message) return { error: kind === 'web' ? 'Say what to read: /loop read the Bun release page every hour' : 'Say what each run should do: /loop run the tests every 10 min' };
  kind ??= guessKind(message);
  const until = !nv && kind === 'debug' && !set && (!fields.every || UNTIL_DONE.test(message));
  // A stop time that cannot be read is left to the setup, which says so.
  if (fields.stopAt !== 'none' && readStopAt(fields.stopAt, now).error) fields.stopAt = 'none';
  return { fields: { message, kind, every: until ? 'until done' : fields.every ?? (nv ? 'right away' : 'own pace'), runs: fields.runs, stopAt: fields.stopAt, ...(nv ? { never: true } : {}) }, found };
}

// A gap as said aloud: 10 min, 90 s, hour, 2 hours, day.
export const spokenEvery = (secs) => (secs % 86_400 === 0 ? (secs === 86_400 ? 'day' : `${secs / 86_400} days`) : secs % 3600 === 0 ? (secs === 3600 ? 'hour' : `${secs / 3600} hours`) : secs % 60 === 0 ? `${secs / 60} min` : `${secs} s`);
// ---- a loop's own rules (4 Oct 2026, the owner's ask: "i want to be able to control it more") ----
// Set in the board's setup and form (^N makes a loop, ^O changes one) or with /loop <n> <rule>. Their picks: a
// loop can stop after a number of runs or at a time, have a spending cap of its own, and wait for
// your go before each run; it also has its own mode and the steps a run may take. Empty = no limit.
export const LOOP_MODES = ['ask', 'edits', 'auto', 'plan'];
export const STEPS_WORD = 'as /effort'; // no steps of its own: /effort's Steps per request
// A goal's priority, and the steps of a goal: lines ticked off on the board (22 Dec 2026, the owner's redesigned Loops page).
export const PRIORITIES = ['low', 'normal', 'high'];
export const readPriority = (v) => (PRIORITIES.includes(String(v ?? '').toLowerCase()) ? String(v).toLowerCase() : null);
// Steps as text (one a line) or as [{ t, done }]: up to 20, each up to 120 chars; null when there are none.
export function readMarks(v) {
  const rows = typeof v === 'string' ? v.split('\n').map((t) => ({ t, done: false }))
    : Array.isArray(v) ? v.map((m) => ({ t: String(typeof m === 'string' ? m : m?.t ?? '').trim(), done: Boolean(m?.done) })) : [];
  const marks = rows.map((m) => ({ t: m.t.slice(0, 120), done: m.done })).filter((m) => m.t).slice(0, 20);
  return marks.length ? marks : null;
}
const KIND_WORD = { debug: 'Fix the tests', test: 'Run the tests', web: 'Read the web', task: 'Any task' };
export const kindWord = (k) => KIND_WORD[k] ?? KIND_WORD.task;
const MODE_NAME = { ask: 'Manual', edits: 'Accept edits', auto: 'Auto', plan: 'Plan', bypass: 'Bypass permissions' };
export const modeName = (m) => MODE_NAME[m] ?? MODE_NAME.ask;
const NONE = /^(|-|—|none|no|off|no limit|never)$/i;
export const hm = (t) => new Date(t).toTimeString().slice(0, 5);
export const money = (usd) => `$${Number(usd || 0).toFixed(2)}`;
// How often, as typed in the form: 10m, 90s, 2 hours, weekdays at 9:00, own pace, until done (not a loop that only runs tests).
export function readEvery(text, { kind = 'task', min = minSecs() } = {}) {
  const t = String(text ?? '').trim().replace(/^every\s+/i, '');
  if (/^(until( it is)? done|until done|until the tests pass)$/i.test(t)) return kind !== 'test' ? { every: null, until: true, note: '' } : { error: 'Only a loop that fixes tests runs until done: give a time, or its own pace' };
  if (/^right away$/i.test(t)) return { every: 0, until: false, note: '' };
  if (NONE.test(t) || /^(its )?own pace$/i.test(t)) return kind === 'debug' && !/pace/i.test(t) ? { every: null, until: true, note: '' } : { every: null, until: false, note: '' };
  const set = readSched(t);
  if (set) return set.error ? { error: set.error } : { every: null, until: false, sched: set, note: '' };
  const m = new RegExp(String.raw`^(\d+(?:\.\d+)?)\s*${UNIT_WORD}$`, 'i').exec(t);
  if (!m) return { error: 'How often: a time like 10m, 90s or 2h, days like "weekdays at 9:00", or "own pace"' };
  const secs = secsOf(m);
  return secs < min ? { every: min, until: false, note: ` (the shortest gap is ${everyWord(min)})` } : { every: secs, until: false, note: '' };
}
// Stop at: a time of day (18:30, 6pm, 6:30 pm: the next time it comes round), a while from now (2h), or a last day
// (2026-12-28: its end; with a time after it, that time).
export function readStopAt(text, now = Date.now()) {
  const t = String(text ?? '').trim();
  if (NONE.test(t)) return { stopAt: null };
  const day = /^(?:on\s+)?(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(t);
  if (day) {
    const [y, mo, d, h = 23, mi = 59] = day.slice(1).map((x) => (x == null ? undefined : Number(x)));
    const end = new Date(y, mo - 1, d, h, mi, day[4] ? 0 : 59, 0);
    if (end.getMonth() !== mo - 1 || end.getDate() !== d || h > 23 || mi > 59) return { error: 'Stop at: a day like 2026-12-28' };
    return end.getTime() > now ? { stopAt: end.getTime() } : { error: 'Stop at: that day has passed' };
  }
  const lead = new RegExp(String.raw`^(?:in\s+)?(\d+(?:\.\d+)?)\s*${UNIT_WORD}$`, 'i').exec(t);
  if (lead) return { stopAt: now + secsOf(lead) * 1000 };
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(t);
  if (!m || (!m[2] && !m[3])) return { error: 'Stop at: a time like 18:30 or 6pm, or a while like 2h' };
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (m[3]) { if (h < 1 || h > 12) return { error: 'Stop at: an hour from 1 to 12 with am or pm' }; h = (h % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0); }
  if (h > 23 || min > 59) return { error: 'Stop at: a time like 18:30' };
  const at = new Date(now);
  at.setHours(h, min, 0, 0);
  if (at.getTime() <= now) at.setDate(at.getDate() + 1);
  return { stopAt: at.getTime() };
}
// A stop time said back: its hour when that is within a day (18:30), else its day (28 Dec), and as the form takes it again.
const lastMinute = (d) => d.getHours() === 23 && d.getMinutes() === 59;
const isFar = (t, now) => t - now > 86_400_000 || (t > now && lastMinute(new Date(t)));
export function stopWords(t, now = Date.now()) {
  if (!isFar(t, now)) return hm(t);
  const d = new Date(t);
  return `${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'short' })}${lastMinute(d) ? '' : ` ${hm(t)}`}`;
}
const stopField = (t, now = Date.now()) => { const d = new Date(t), two = (n) => String(n).padStart(2, '0'); return isFar(t, now) ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}${lastMinute(d) ? '' : ` ${hm(t)}`}` : hm(t); };
// When a run is, for a line of words: its hour today, the day with it further off.
export const whenShort = (t, now = Date.now()) => (new Date(t).toDateString() === new Date(now).toDateString() ? hm(t) : t - now < 7 * 86_400_000 ? `${new Date(t).toLocaleDateString('en-US', { weekday: 'short' })} ${hm(t)}` : stopWords(t, now));
export function readRuns(text) {
  const t = String(text ?? '').trim().replace(/\s*runs?$/i, '');
  if (NONE.test(t)) return { maxRuns: null };
  return /^\d+$/.test(t) && Number(t) >= 1 && Number(t) <= 1000 ? { maxRuns: Number(t) } : { error: 'Stop after: a number of runs, 1 to 1000, or "no limit"' };
}
export function readCap(text) {
  const t = String(text ?? '').trim();
  if (NONE.test(t)) return { usdCap: null };
  const m = /^\$?\s*(\d+(?:\.\d{1,2})?)$/.exec(t);
  return m && Number(m[1]) > 0 ? { usdCap: Number(m[1]) } : { error: 'Spending cap: dollars, like $1 or 0.50, or "none"' };
}
export function readSteps(text) {
  const t = String(text ?? '').trim().replace(/\s*steps?$/i, '');
  if (NONE.test(t) || /^(default|as \/?effort)$/i.test(t)) return { steps: null };
  return /^\d+$/.test(t) && Number(t) >= 5 && Number(t) <= 200 ? { steps: Number(t) } : { error: 'Steps a run: 5 to 200, or "as /effort"' };
}
// A loop's page check (rules/loops: "- Page check: {page}"), its blank answered: "index.html · who can use it"
// → { page, access }; nothing → null. Its run checks the page before it starts (cli.jsx, flows/layoutcheck.mjs).
export function readCheck(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  // The Code Factory's check (rules/loops/watch-the-factory.md), its blanks answered: "factory: all open · ready" (factory-look.mjs readWatch).
  const factory = /^factory:\s*(.*)$/i.exec(t);
  if (factory) return { factory: factory[1].trim() || 'all open' };
  const page = t.replace(/\s*·.*$/, '').trim();
  return page ? { page, access: /·\s*(who can use it|access)/i.test(t) } : null;
}
// The cards of the Loops page (21 Dec 2026, the owner: "i want to make different loop cards"): a loop's file or its own
// setting names one, else the one that fits what it does.
export const CARDS = ['tests', 'fixing', 'pr', 'page', 'report', 'factory'];
export const readCard = (text) => { const t = String(text ?? '').trim().toLowerCase(); return CARDS.includes(t) ? t : null; };
// The factory card needs the factory's own numbers, so only a loop that reads the factory has it.
export const cardOf = (l) => {
  const own = readCard(l?.card);
  if (l?.check?.factory) return own ?? 'factory';
  if (own && own !== 'factory') return own;
  return l?.check?.page ? 'page' : l?.kind === 'test' ? 'tests' : l?.kind === 'debug' ? 'fixing' : 'report';
};
export const checkWords = (c) => (c?.factory ? `factory: ${c.factory}` : c ? `${c.page}${c.access ? ' · who can use it' : ''}` : '');
// What a loop may run by itself (27 Dec 2026, the owner's pick "Ask + an Allows line"): in Ask mode a run nobody watches had every
// test, build and `gh run list` skipped after its 2 minutes, so 15 of the 20 ready-made loops could not do their own job alone. Words:
// "the tests", "the build", "the linter" (this folder's own commands: loop-run.mjs allowsCmds), or a command as typed (`gh run list`).
// Kept as tests · build · lint · the command; 8 at most. Matched in the run by shared/command-words.mjs allowsCover.
export const ALLOWS_MAX = 8;
const ALLOW_WORD = { tests: /^(?:the\s+)?tests?$/i, build: /^(?:the\s+)?build$/i, lint: /^(?:the\s+)?lint(?:er)?$/i };
export function readAllows(v) {
  const list = Array.isArray(v) ? v : String(v ?? '').split(/\s*(?:·|;|,|\n)\s*/);
  const out = [];
  for (const raw of list) {
    const w = String(raw ?? '').replace(/^[`'"]+|[`'"]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!w || /^(?:none|nothing|-)$/i.test(w)) continue;
    const word = Object.keys(ALLOW_WORD).find((k) => ALLOW_WORD[k].test(w)) ?? w.slice(0, 80);
    if (!out.includes(word)) out.push(word);
  }
  return out.slice(0, ALLOWS_MAX);
}
export const allowsWord = (w) => ({ tests: 'the tests', build: 'the build', lint: 'the linter' })[w] ?? w;
export const allowsField = (list) => (list ?? []).map(allowsWord).join(' · ');
// The form's fields, as typed, made into a loop's rules. Answers { rules } or { error, field }.
export function rulesOf(f, { now = Date.now(), min = minSecs() } = {}) {
  const message = String(f.message ?? '').trim();
  if (!message) return { error: 'A loop needs a message: what should each run do?', field: 'message' };
  const kind = KINDS.includes(f.kind) ? f.kind : guessKind(message);
  const steps = [['every', readEvery(f.every, { kind, min })], ['runs', readRuns(f.runs)], ['stopAt', readStopAt(f.stopAt, now)], ['cap', readCap(f.cap)], ['steps', readSteps(f.steps)]];
  const bad = steps.find(([, r]) => r.error);
  if (bad) return { error: bad[1].error, field: bad[0] };
  const mode = LOOP_MODES.includes(f.mode) || f.mode === 'bypass' ? f.mode : 'ask';
  const own = {};
  for (const k of OWN_KEYS) if (f[k] !== undefined) { own[k] = readOwn(k, f[k]); if (own[k] === undefined) return { error: { effort: 'Thinking: one of the model\'s levels', agents: 'Sub agents: on or off', wait: 'A question waits: minutes, like 10, or "for me"', server: 'Server: auto, or a server\'s name as hearth gives it, like boreas', longest: 'Longest run: a time like 30 min or 2h, or "no limit"' }[k], field: k }; }
  const [every, runs, stopAt, cap, st] = steps.map(([, r]) => r);
  // Until it is done, with no tests that can say so: not for ever.
  const most = every.until && kind !== 'debug' && !runs.maxRuns ? UNTIL_RUNS : runs.maxRuns;
  // A loop loaded or saved by name keeps it (loop-files.mjs); else a name from its words.
  const name = String(f.name ?? '').trim().slice(0, 60) || (PRESET[kind] === message ? PRESET_NAME[kind] : nameOf(message));
  return { rules: { message, kind, name, every: every.every, until: every.until, ...(f.never !== undefined ? { never: Boolean(f.never) && !every.until } : {}), ...own, ...(every.sched ? { sched: every.sched } : {}), maxRuns: most, stopAt: stopAt.stopAt, usdCap: cap.usdCap, steps: st.steps, mode, askFirst: Boolean(f.askFirst), ...(f.unattended !== undefined ? { unattended: Boolean(f.unattended) } : {}), ...(f.allows !== undefined ? { allows: readAllows(f.allows) } : {}), picture: f.picture ?? null, ...(f.marks !== undefined ? { marks: readMarks(f.marks) } : {}), ...(f.priority !== undefined ? { priority: readPriority(f.priority) } : {}), ...('check' in f ? { check: readCheck(f.check) } : {}), ...('card' in f ? { card: readCard(f.card) } : {}) }, note: every.note };
}
// A loop's rules as the form shows them, to change them.
export function fieldsOf(l, now = Date.now()) {
  return { message: l.message, kind: l.kind, every: paceField(l), runs: l.maxRuns ? String(l.maxRuns) : 'no limit', stopAt: l.stopAt ? stopField(l.stopAt, now) : 'none', cap: l.usdCap ? money(l.usdCap) : 'none', steps: l.steps ? String(l.steps) : STEPS_WORD, mode: l.mode ?? 'ask', askFirst: Boolean(l.askFirst), ...(l.never ? { never: true } : {}), ...(l.unattended ? { unattended: true } : {}), ...(l.allows?.length ? { allows: allowsField(l.allows) } : {}), ...Object.fromEntries(OWN_KEYS.filter((k) => l[k] !== undefined && (l.never || l[k] !== null)).map((k) => [k, ownField(k, l[k])])), ...(l.check ? { check: checkWords(l.check) } : {}), ...(l.card ? { card: l.card } : {}) };
}
// Why a loop has reached one of its limits, or null. Runs stopped to start over do not count.
export function limitWhy(l, now = Date.now()) {
  if (l.maxRuns && (l.counted ?? 0) >= l.maxRuns) return `ran its ${l.maxRuns} run${l.maxRuns === 1 ? '' : 's'}`;
  if (l.stopAt && now >= l.stopAt) return lastMinute(new Date(l.stopAt)) ? 'its last day is over' : `reached its stop time, ${hm(l.stopAt)}`;
  if (l.usdCap && (l.spent ?? 0) >= l.usdCap) return `spent ${money(l.spent)} of its ${money(l.usdCap)}`;
  return null;
}
// The limits a loop has, a few words each, for the window's list (short: for a box on the board).
export function limitWords(l, { short = false } = {}) {
  const out = [];
  if (l.maxRuns) out.push(short ? `${l.counted ?? 0}/${l.maxRuns} runs` : `${l.counted ?? 0} of ${l.maxRuns} runs`);
  if (l.stopAt) out.push(short ? `till ${stopWords(l.stopAt)}` : `ends ${stopWords(l.stopAt)}`);
  const whole = (usd) => money(usd).replace(/\.00$/, '');
  if (l.usdCap) out.push(short ? `${whole(l.spent)}/${whole(l.usdCap)}` : `${money(l.spent)} of ${money(l.usdCap)}`);
  return out;
}
// The rewind copies of one loop's runs (rewind.mjs), kept apart from the window's own.
export const sessionOf = (pid, id) => `loop-${pid}-${id}`;

// The lines a run's message ends with: which run this is, a line for each earlier run (the last
// JOURNAL of them, the newest said in full), and the two words a run can end the loop or set its
// own pace with. Before 4 Oct 2026 only the last run was told, so a later run could try again what
// an earlier one had tried and seen fail.
const JOURNAL = 8;
export function loopNote(loop, n, { now = Date.now() } = {}) {
  const at = (t) => new Date(t).toTimeString().slice(0, 5);
  const parts = [`Run ${n} of a loop that ${loop.until ? 'runs until its job is done' : loop.sched ? `runs ${schedWords(loop.sched)}` : loop.every ? `runs every ${everyWord(loop.every)}` : loop.every === 0 ? 'runs again as soon as a run ends' : 'paces itself'}; each run is a fresh conversation.`];
  const runs = loop.runs.slice(-JOURNAL);
  if (runs.length) {
    const earlier = runs[0].n - 1;
    const line = (r, max) => {
      const words = String((r.unconfirmed || (r.reason && r.reason !== 'done') ? r.summary : r.said || r.summary) || 'nothing said').replace(/\s+/g, ' ').trim();
      const fails = r.failing > 0 ? `, ${r.failing} test${r.failing === 1 ? '' : 's'} still failing` : '';
      return `- Run ${r.n} at ${at(r.startedAt)}${fails}: ${words.length > max ? `${words.slice(0, max - 1)}…` : words}`;
    };
    // A loop that checks or reads the same thing each run is meant to repeat itself; one that fixes or makes something is not.
    const anew = ['debug', 'task'].includes(loop.kind) ? '\nDo not try again what an earlier run tried and saw fail.' : '';
    parts.push(`What the earlier runs did${earlier > 0 ? ` (the last ${runs.length}; ${earlier} before them are not listed)` : ''}, oldest first:\n${runs.map((r, i) => line(r, i === runs.length - 1 ? 400 : 160)).join('\n')}${anew}\n`);
  }
  const last = loop.runs.at(-1);
  if (last?.unconfirmed) {
    const u = last.unconfirmed;
    parts.push(`Run ${last.n} said LOOP DONE, but ${u.timedOut ? `the app's own run of ${u.command} did not finish in time` : `when the app ran ${u.command} itself, ${u.failed ?? 'some'} test${u.failed === 1 ? '' : 's'} failed${u.failing?.length ? ` (${u.failing.slice(0, 5).join('; ')})` : ''}`}. The loop goes on until that command passes.`);
  }
  // Your lasting messages (the loop's chat, "Every run"), and a goal's own steps: which are done, and how to say one is.
  if (loop.standing?.length) parts.push(`The user said, for every run:\n${loop.standing.map((s) => `- ${String(s.text).replace(/\s+/g, ' ')}`).join('\n')}\n`);
  if (loop.marks?.some((m) => !m.done)) parts.push(`The steps of its goal:\n${loop.marks.map((m, i) => `${i + 1}. ${m.done ? '(done) ' : ''}${m.t}`).join('\n')}\nWork on the first one that is not done. When a step is really finished, end your answer with the line: STEP DONE <its number>\n`);
  // A run before this one was cut off part way (its window closed, its process ended, its time ran out, the model stopped answering)
  if (loop.carry) {
    const c = loop.carry;
    parts.push(`Run ${c.n} was cut off before it finished: ${c.why}.${c.steps?.length ? ` Its last steps were:\n${c.steps.map((s) => `- ${s}`).join('\n')}\n` : ''}${c.said ? ` It had said: ${c.said}\n` : ''} Carry on from where it got to: look at what is already done before doing it again.\n`);
  }
  if (loop.never) { parts.push('This loop never ends by itself: only the user stops it. When the job looks finished, say so, and the next run looks for the next thing to make better. A step that waits for a yes nobody gives is skipped: go on with something that does not need it.'); return `(${parts.join(' ').replace(/\n /g, '\n')})`; }
  parts.push(`If the whole job is finished for good and no further run is needed, end your answer with the line: LOOP DONE${loop.kind === 'debug' && !loop.check ? ' (the app then runs the tests itself, and the loop ends only if they pass)' : ''}`);
  if (loop.allows?.length) parts.push(`These run with no question, as named, with their own options, and only readers after a |: ${loop.allows.map(allowsWord).join(', ')}. Anything joined to them with ; or && is asked as usual.`);
  if (loop.unattended) parts.push('You run unattended: never ask the user anything. Make the sensible choice, note what you assumed in your report, and finish the run.');
  if (!loop.every && loop.every !== 0 && !loop.until && !loop.sched) parts.push('You may set when the next run starts by ending with the line: NEXT RUN IN <minutes> MIN');
  return `(${parts.join(' ').replace(/\n /g, '\n')})`;
}
// A debugging loop that is not getting closer: its last two runs ended with tests failing, the
// second with as many as the first or more. Answers why in a line, or null. It then waits for
// you (Loops.finish) instead of trying the same thing again: a note, r or p sends it on.
export function stuckWhy(loop) {
  if (loop.kind !== 'debug') return null;
  const [b, a] = loop.runs.slice(-2);
  // A loop that fixes a page (its page check): by the problems the check still found after each run.
  if (loop.check) {
    const left = (r) => r?.page?.left;
    if (!a || !b || [a, b].some((r) => r.reason === 'interrupted') || !(left(a) > 0) || !(left(b) > 0) || left(a) < left(b)) return null;
    return `${left(a)} problem${left(a) === 1 ? '' : 's'} still on the page after runs ${b.n} and ${a.n}: it is not getting closer`;
  }
  if (!a || !b || [a, b].some((r) => r.reason === 'interrupted') || !(a.failing > 0) || !(b.failing > 0) || a.failing < b.failing) return null;
  const n = a.failing;
  return `${n} test${n === 1 ? '' : 's'} still fail${n === 1 ? 's' : ''} after runs ${b.n} and ${a.n}: it is not getting closer`;
}
// What a run's last words say about the loop: done for good, and when to run next.
export function readEnding(text) {
  const t = String(text ?? '');
  const next = /^\W*NEXT RUN IN (\d+(?:\.\d+)?)\s*MIN/im.exec(t);
  const steps = [...t.matchAll(/^\W*STEPS? DONE:?\s*([\d,\s]+)\W*$/gim)].flatMap((m) => m[1].match(/\d+/g).map(Number));
  return { ...(steps.length ? { steps } : {}), done: /^\W*LOOP DONE\W*$/im.test(t), nextSecs: next ? Math.min(3600, Math.max(60, Math.round(Number(next[1]) * 60))) : null, said: t.replace(/^\W*(LOOP DONE|STEPS? DONE:?\s*[\d,\s]+|NEXT RUN IN [\d.]+\s*MIN\w*)\W*$/gim, '').trim() };
}
// The page check's line on the board: checking, what it found, or why it could not look.
export function pageWords(ev) {
  const what = ev.when === 'after' ? 'After the run, the page check' : 'The page check';
  if (ev.when === 'start') return `Checking ${ev.page} in a hidden browser…`;
  if (ev.skipped) return `${what} of ${ev.page} could not run: ${ev.skipped}`;
  return `${what} of ${ev.page}: ${ev.count ? `${ev.count} problem${ev.count === 1 ? '' : 's'}` : 'nothing broken'} (${Number(ev.secs ?? 0).toFixed(1)} s)`;
}
// The app's own run of the tests after a LOOP DONE, in a line for the run's log on the board.
export function confirmWords(ev) {
  if (ev.when === 'start') return `It said LOOP DONE: checking with ${ev.command}…`;
  if (ev.skipped) return `It said LOOP DONE; nothing to check it with (${ev.skipped})`;
  if (ev.timedOut) return `${ev.command} did not finish in time: not done`;
  if (ev.ok) return `${ev.command} passes (${Number(ev.secs ?? 0)} s): done`;
  return `${ev.command}: ${ev.failed ?? 'some'} test${ev.failed === 1 ? '' : 's'} still fail: not done`;
}
// A run that said LOOP DONE while the app's run of the tests failed, in a line (its summary).
export function unconfirmedWords(u) {
  return u.timedOut ? `said done, but ${u.command} did not finish in time` : `said done, but ${u.failed ?? 'some'} test${u.failed === 1 ? '' : 's'} still fail (${u.command})`;
}
// One line about how a run ended, for the board.
export function summaryOf(said, reason) {
  const t = String(said ?? '').replace(/[*`#>]/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const line = t.find((l) => /[a-z]/i.test(l)) ?? '';
  const one = line.length > 90 ? `${line.slice(0, 89)}…` : line;
  if (reason === 'done') return one || 'done, nothing said';
  const why = { interrupted: 'stopped', long: 'took too long, so it was ended', declined: 'you said no', error: 'it failed', steps: 'out of steps', stuck: 'stuck' }[reason] ?? `stopped (${reason})`;
  return one ? `${why}: ${one}` : why;
}

// /loop <n> <what>: every 7m (or weekdays at 9:00) · runs 5 · stop 18:30 · cap $1 · mode auto · steps 20 · ask on|off · go · skip ·
// undo [run] · redo [keep] [note] · note <text> · message <text> · again · stop · pause · run.
// Answers { id, op, … } or { error }.
export const LOOP_HELP = '/loop <n> every 7m · every weekday at 9 · runs 5 · stop 18:30 · cap $1 · mode auto · steps 20 · ask on · go · skip · undo · redo <note> · note <text> · message <text> · again · stop · pause · run';
// A number then one of these words is a loop's rule; a number then a time ("/loop 10 minutes …") is a new loop.
const VERBS = 'every|pace|runs|after|until|stop|end|ends|cap|spend|steps|mode|ask|message|edit|undo|redo|over|note';
export const isLoopCommand = (text) => new RegExp(String.raw`^\d+(\s+(${VERBS})\b.*|\s+(again|go|skip|pause|run)\s*)?$`, 'is').test(String(text ?? '').trim());
export function loopCommand(text, { now = Date.now(), min = minSecs() } = {}) {
  const m = /^(\d+)\s*(\S*)\s*(.*)$/s.exec(String(text ?? '').trim());
  if (!m) return { error: LOOP_HELP };
  const id = Number(m[1]);
  const verb = m[2].toLowerCase();
  const rest = m[3].trim();
  const rule = (r) => (r.error ? { error: r.error } : { id, op: 'rule', rules: r.rules, note: r.note ?? '' });
  if (verb === 'every' || verb === 'pace') {
    const e = readEvery(rest, { kind: /until/i.test(rest) ? 'debug' : 'task', min });
    return e.error ? e : rule({ rules: { every: e.every, until: e.until, ...(e.sched ? { sched: e.sched } : {}) }, note: e.note });
  }
  if (verb === 'runs' || verb === 'after') { const r = readRuns(rest); return r.error ? r : rule({ rules: { maxRuns: r.maxRuns } }); }
  if (verb === 'until' && /^done$/i.test(rest)) return rule({ rules: { every: null, until: true } });
  if ((verb === 'stop' && rest) || verb === 'until' || verb === 'end' || verb === 'ends') { const r = readStopAt(rest.replace(/^at\s+/i, ''), now); return r.error ? r : rule({ rules: { stopAt: r.stopAt } }); }
  if (verb === 'cap' || verb === 'spend') { const r = readCap(rest); return r.error ? r : rule({ rules: { usdCap: r.usdCap } }); }
  if (verb === 'steps') { const r = readSteps(rest); return r.error ? r : rule({ rules: { steps: r.steps } }); }
  if (verb === 'mode') {
    const w = rest.toLowerCase().replace(/\s+/g, '-');
    const mode = { manual: 'ask', ask: 'ask', 'accept-edits': 'edits', accept: 'edits', edits: 'edits', auto: 'auto', plan: 'plan', bypass: 'bypass' }[w];
    return mode ? rule({ rules: { mode } }) : { error: 'Mode: manual, accept edits, auto or plan' };
  }
  if (verb === 'ask') return /^(on|off)$/i.test(rest) ? rule({ rules: { askFirst: /on/i.test(rest) } }) : { error: 'Ask first: /loop <n> ask on, or ask off' };
  if (verb === 'unattended') return /^(on|off)$/i.test(rest) ? rule({ rules: { unattended: /on/i.test(rest) } }) : { error: 'Unattended: /loop <n> unattended on, or unattended off' };
  if (verb === 'message' || verb === 'edit') {
    if (!rest) return { error: 'A loop needs a message' };
    return rule({ rules: { message: rest, name: nameOf(rest), kind: guessKind(rest) } });
  }
  if (verb === 'undo') { const n = /^(?:run\s*)?(\d+)$/i.exec(rest); return { id, op: 'undo', n: n ? Number(n[1]) : null }; }
  if (verb === 'redo' || verb === 'over') { const k = /^keep\b\s*/i.exec(rest); return { id, op: 'redo', keep: Boolean(k), text: k ? rest.slice(k[0].length) : rest }; }
  if (verb === 'note') return rest ? { id, op: 'note', text: rest } : { error: 'A note needs words: /loop <n> note <text>' };
  if (['again', 'go', 'skip', 'stop', 'pause', 'run'].includes(verb) && !rest) return { id, op: verb };
  return { error: LOOP_HELP };
}

// One line about a loop, for the window's own notes (/loop alone lists them).
export function describe(l, now = Date.now()) {
  const pace = l.until ? 'until its job is done' : l.sched ? schedWords(l.sched) : l.every === 0 ? 'one run after another' : l.every ? `every ${everyWord(l.every)}` : 'at its own pace';
  const left = Math.max(0, Math.round((l.nextAt - now) / 1000));
  const state = l.current?.needs ? 'needs you' : l.current ? `running (run ${l.current.n})` : l.stuck ? `needs you: ${l.stuck}` : l.ready ? `run ${l.ready.n} waits for your go` : l.state === 'redoing' ? 'starting over' : l.state === 'paused' ? 'paused' : l.state === 'off' ? `waits: ${l.offWhy ?? 'the model is off'}` : l.state === 'done' ? `ended: ${l.doneWhy}` : l.state === 'stopped' ? 'stopped' : l.queued ? 'next in line' : l.sched && left > 5400 ? `next run ${whenShort(l.nextAt, now)}` : `next run in ${left < 90 ? `${left}s` : `${Math.round(left / 60)}m`}`;
  return [l.kind, pace, ...limitWords(l), state].join(' · ');
}
