// How sub agents work, as settings (24 Dec 2026, the owner: "create a toggleable and tunable hearth code page that controls every
// aspect of sub agent operation … avoid hardcoding values; use tunable parameters instead"). Until then each of these was a number
// in the code: 60 steps a helper (HELPER_STEPS since 24 Dec 2026), 3 helpers before the first step, a folder of 6 files too small to send any, a reminder at the 3rd
// and 8th look in a row, 4 side by side. Now each is one row of SPEC: its name, what it does, its range, and today's value as its
// default, so a settings file that says nothing changes nothing. Two are new behaviour, not old values (27 Dec 2026, the owner's
// picks after the sub agents audit: in their chats helpers searched the whole Desktop for "update memory and stop here"):
// first.projectsOnly and first.codeOnly, both on; off brings back what was done before.
//   SPEC            every setting, in the order the page shows them; the page, the checks and the guide are made from it
//   DEFAULTS        { key: value } of today's values
//   readRules(s)    a saved { key: value } (settings.json "subagentRules": only what differs) → { values, own, problems }: every
//                   key with a value in its range; own: the keys that are yours; problems: what was put back, in words
//   changed(s,k,v)  the saved object with one setting changed (the default again: the key leaves it) → { saved } or { error }
//   rulesNow()      the values in force, from the source the app gives (setRulesSource: the settings file, read again every 2 s)
// Pure but for that source: the agent (agent-helpers.mjs, agent-work.mjs, client.mjs), the tools (jobs.mjs), the loops (loops.mjs)
// and the window's page (window/subagents.js) all read these and nothing else.

// What an explore or a lookup helper may use (tools-defs.mjs EXPLORE_TOOLS: subagent-rules.test.mjs holds the two together).
export const LOOK_TOOLS = ['Read', 'List', 'Search', 'Map', 'CodeSearch', 'LSP', 'Database', 'WebFetch', 'WebSearch', 'TodoWrite'];

export const GROUPS = [
  { id: 'first', name: 'Sent first', tab: 'Sent first', about: 'Helpers the app sends before the model’s first step, side by side, so it starts from their reports.' },
  { id: 'remind', name: 'Reminders', tab: 'Reminders', about: 'A line that tells the model to hand a long search to its helpers.' },
  { id: 'kinds', name: 'Kinds of helper', tab: 'Kinds', about: 'What each kind may do, and for how long.' },
  { id: 'atOnce', name: 'How many at once', tab: 'At once', about: 'How many helpers work at the same time.' },
  { id: 'reports', name: 'Reports and checks', tab: 'Reports', about: 'What happens to what a helper says it found.' },
];

const sw = (key, group, label, about, def = true) => ({ key, group, label, about, type: 'switch', def });
const num = (key, group, label, about, def, min, max, unit, more = {}) => ({ key, group, label, about, type: 'number', def, min, max, unit, ...more });
export const SPEC = [
  sw('first.on', 'first', 'Send helpers first', 'Before its first step on a request about the code, the app sends helpers to search, as if the model had asked for them. Off: the model starts by itself.'),
  num('first.work', 'first', 'For a request for work', 'How many go out when you ask for a change: where the code is, then its tests, then what depends on it. 0: none.', 3, 0, 3, 'helpers'),
  num('first.question', 'first', 'For a question', 'How many go out when you ask a question: where the code is, then what depends on it. 0: none.', 2, 0, 2, 'helpers'),
  num('first.smallFiles', 'first', 'Skip a folder this small', 'With this many files or fewer the model reads the folder whole, which is quicker than sending helpers. 0: never skip.', 6, 0, 50, 'files'),
  num('first.minChars', 'first', 'Shortest message', 'A message shorter than this sends none ("ok", "go on").', 12, 0, 200, 'characters'),
  sw('first.projectsOnly', 'first', 'Only in a project folder', 'A folder with no .git and no project file at its top (your Desktop, your home folder) sends none: a search of everything in it runs out of steps. Off: any folder.'),
  sw('first.codeOnly', 'first', 'Only for a message that names code', 'Only a message that names a file, a path, a name from the code, a code word (function, test, bug, repo…) or the project sends them. "stop here" or "did you fix it?" sends none. Off: any question, or any request about the code.'),
  sw('first.loopsCodeOnly', 'first', 'In a loop, only for a job about code', 'A loop that fixes or tests code, or works in a project, sends them. One that watches a folder or this Mac does not. Off: every loop sends them.'),
  sw('remind.on', 'remind', 'Remind the model', 'After several looks of its own in a row (a read, a search, a list), its next result ends with a line: hand the rest of this search to helpers.'),
  num('remind.first', 'remind', 'First reminder after', 'Looks of its own in a row before the first reminder.', 3, 2, 20, 'looks'),
  num('remind.second', 'remind', 'Second reminder after', 'Looks in a row before the second and last reminder. 0, or no more than the first: none.', 8, 0, 40, 'looks'),
  sw('explore.on', 'kinds', 'Explore helpers', 'They search and read, and change nothing. Off: the model is told to search itself.'),
  num('explore.steps', 'kinds', 'Steps an explore helper may take', 'A step is one reply of the helper, and one reply may make several tool calls. At its limit it is asked for its report from what it has found.', 60, 5, 100, 'steps'),
  { key: 'explore.tools', group: 'kinds', label: 'What an explore helper may use', about: 'Each tool an explore or a lookup helper may call. All of them only look.', type: 'set', choices: LOOK_TOOLS, def: LOOK_TOOLS },
  sw('lookup.on', 'kinds', 'Lookup helpers', 'One quick fact from the files, on hearth’s small model. Off: the model looks the fact up itself.'),
  num('lookup.steps', 'kinds', 'Steps a lookup helper may take', 'A lookup is short by design.', 6, 2, 30, 'steps'),
  sw('general.on', 'kinds', 'General helpers', 'They may change files and run commands, in your mode or a stricter one. Off: the model makes every change itself.'),
  num('general.steps', 'kinds', 'Steps a general helper may take', 'Also for the kinds your own agent files add.', 60, 5, 100, 'steps'),
  { key: 'room', group: 'kinds', label: 'Memory of a helper on a model of its own', about: 'How much a helper on another model of the same service may hold before it sums up. More holds longer searches and takes longer to read.', type: 'choice', choices: [16_384, 32_768, 65_536], def: 32_768, unit: 'tokens' },
  num('atOnce.side', 'atOnce', 'Side by side', 'Helpers that work at the same moment; more wait their turn. The model is told the number. The pill’s menu sets it with In the background. On hearth, past what its door takes from a key they wait too.', 4, 1, 8, 'helpers'),
  num('atOnce.background', 'atOnce', 'In the background', 'Helpers the model does not wait for. 0: it always waits for its helpers.', 4, 0, 8, 'helpers'),
  sw('report.atLimit', 'reports', 'Ask for a report at the step limit', 'A helper that reached its limit with nothing written is asked once for what it found. Off: its findings are lost with it.'),
  num('report.limitSteps', 'reports', 'Steps to write that report', 'How many steps it gets for it.', 2, 1, 5, 'steps'),
  sw('report.check', 'reports', 'Check a report against the files', 'The lines a look-only helper cites are read from the files and put under its report; what the files do not have is said.'),
  sw('report.claims', 'reports', 'Check the files a report says it made', 'A report that says a file was saved when it was not is caught.'),
  num('report.rechecks', 'reports', 'Send a wrong report back', 'How many times a report the check found wrong goes back to its helper to look again. 0: it is passed on with what was wrong.', 1, 0, 2, 'times'),
];
export const KEYS = SPEC.map((s) => s.key);
// The pill's menu (27 Dec 2026, the owner: "pick … whether to use 2, 4, 6 or 8 sub agents"; their picks: "Most at once + told", one
// number for the background too): the numbers it offers. atOnce(saved, n) → the saved set with Side by side and In the background
// both n ({ saved } or { error }), as the pill, /subagents 6 and the Settings page save it.
export const AT_ONCE_PICKS = [2, 4, 6, 8];
export function atOnce(saved, n) {
  const a = changed(saved, 'atOnce.side', n);
  if (a.error) return a;
  const b = changed(a.saved, 'atOnce.background', n);
  return b.error ? b : { saved: b.saved, value: a.value };
}
export const DEFAULTS = Object.freeze(Object.fromEntries(SPEC.map((s) => [s.key, s.type === 'set' ? [...s.def] : s.def])));
const BY_KEY = new Map(SPEC.map((s) => [s.key, s]));
export const specOf = (key) => BY_KEY.get(key) ?? null;

// One value as its setting takes it → { value } or { error }. A number may come as text ("20"); a switch as on/off.
export function readValue(key, v) {
  const s = BY_KEY.get(key);
  if (!s) return { error: `No such setting: ${key}` };
  if (s.type === 'switch') {
    if (v === true || v === false) return { value: v };
    const t = String(v ?? '').trim().toLowerCase();
    return /^(on|yes|true|1)$/.test(t) ? { value: true } : /^(off|no|false|0)$/.test(t) ? { value: false } : { error: `${s.label}: on or off` };
  }
  if (s.type === 'number') {
    const n = typeof v === 'number' ? v : /^\s*-?\d+\s*$/.test(String(v ?? '')) ? Number(v) : NaN;
    if (!Number.isInteger(n)) return { error: `${s.label}: a whole number from ${s.min} to ${s.max}` };
    if (n < s.min || n > s.max) return { error: `${s.label}: from ${s.min} to ${s.max}` };
    return { value: n };
  }
  if (s.type === 'choice') {
    const n = Number(v);
    return s.choices.includes(n) ? { value: n } : { error: `${s.label}: one of ${s.choices.join(', ')}` };
  }
  // a set: the choices that are on, in the list's own order; none is not a set (the helper could do nothing)
  const list = Array.isArray(v) ? v.map(String) : String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const bad = list.filter((x) => !s.choices.includes(x));
  if (bad.length) return { error: `${s.label}: no such choice: ${bad.join(', ')}` };
  const on = s.choices.filter((c) => list.includes(c));
  return on.length ? { value: on } : { error: `${s.label}: at least one` };
}
const same = (a, b) => (Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]) : a === b);

// A saved set → every setting with a value in its range. What cannot be read is the default again, and said.
export function readRules(saved) {
  const values = { ...DEFAULTS, 'explore.tools': [...DEFAULTS['explore.tools']] }, own = [], problems = [];
  const s = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  for (const [key, v] of Object.entries(s)) {
    if (!BY_KEY.has(key)) { problems.push(`${key}: no such setting, left out`); continue; }
    const r = readValue(key, v);
    if (r.error) { problems.push(`${r.error} (it said ${JSON.stringify(v)}: the default is used)`); continue; }
    values[key] = r.value;
    if (!same(r.value, DEFAULTS[key])) own.push(key);
  }
  return { values, own, problems };
}
// One setting changed → the set to save: only what differs from the defaults is kept, so a default that changes later is followed.
export function changed(saved, key, v) {
  const r = readValue(key, v);
  if (r.error) return r;
  const next = { ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) };
  for (const k of Object.keys(next)) if (!BY_KEY.has(k)) delete next[k];
  if (same(r.value, DEFAULTS[key])) delete next[key]; else next[key] = r.value;
  return { saved: next, value: r.value };
}

// The values in force. source(): the saved set (the app gives the settings file's, cli.jsx; a test its own); read again at most
// every 2 s, so a change on the page counts for a chat, a loop's run and their helpers without a restart.
let source = () => null, cache = null;
export function setRulesSource(fn, { everyMs = 2000 } = {}) { source = typeof fn === 'function' ? fn : () => null; cache = null; setRulesSource.everyMs = everyMs; }
// A change just saved (the pill's number): read again at the next ask, not up to 2 s later.
export function rulesChanged() { cache = null; }
setRulesSource.everyMs = 2000;
export function rulesNow(now = Date.now()) {
  if (cache && now - cache.at < setRulesSource.everyMs) return cache.values;
  let saved = null;
  try { saved = source(); } catch { saved = null; }
  cache = { at: now, values: readRules(saved).values };
  return cache.values;
}

// The values in force for one agent: a set of its own (subRules: a test's, as a set or a function giving one), else the saved one.
// Asked with the agent as an argument, so a part of an agent used by itself (a test's) needs no method for it.
export const rulesFor = (agent) => (agent?.subRules ? readRules(typeof agent.subRules === 'function' ? agent.subRules() : agent.subRules).values : rulesNow());

// ---- what the settings mean, as the logic and the page's forecast both ask it --------------------------------------------------
// The helpers sent before the first step: which, in order. work: a request for a change (else a question).
export const FIRST_PARTS = { work: ['where it is', 'its tests', 'what depends on it'], question: ['where it is', 'what depends on it'] };
// project: the folder is a project (helper-proof.mjs isProject); code: the message names code (agent-said.mjs namesCode). Unknown
// (undefined): not held against it, as a saved run of long ago may not say.
export function firstParts(R, { work = false, chars = Infinity, files = Infinity, loop = false, codeJob = true, project, code } = {}) {
  if (!R['first.on']) return { parts: [], why: 'sending helpers first is off' };
  if (loop && R['first.loopsCodeOnly'] && !codeJob) return { parts: [], why: 'this loop’s job is not about code' };
  if (R['first.projectsOnly'] && project === false) return { parts: [], why: 'this folder is not a project (no .git or project file at its top)' };
  if (R['first.codeOnly'] && code === false) return { parts: [], why: 'the message names no code, file or project' };
  if (chars < R['first.minChars']) return { parts: [], why: `the message is shorter than ${R['first.minChars']} characters` };
  if (R['first.smallFiles'] > 0 && files <= R['first.smallFiles']) return { parts: [], why: `the folder has ${files} files: small enough to read whole` };
  const n = work ? R['first.work'] : R['first.question'];
  return n > 0 ? { parts: FIRST_PARTS[work ? 'work' : 'question'].slice(0, n), why: null } : { parts: [], why: `none are sent for ${work ? 'a request for work' : 'a question'}` };
}
// Whether the result of the n-th look of its own in a row ends with the reminder.
export const remindAt = (R, n) => Boolean(R['remind.on']) && (n === R['remind.first'] || (R['remind.second'] > R['remind.first'] && n === R['remind.second']));
// A helper's step limit, by its kind (explore, lookup, general; a kind of your own agent files: as a general one).
export const stepsFor = (R, kind) => R[`${kind === 'explore' || kind === 'lookup' ? kind : 'general'}.steps`];
// Whether one of the app's own kinds may be sent.
export const kindOn = (R, kind) => R[`${kind === 'explore' || kind === 'lookup' ? kind : 'general'}.on`] !== false;
