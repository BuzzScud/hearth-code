// What the Agents page shows of each conversation (21 Dec 2026, the owner's pick "3 · Bento board"): its requests and when
// each ran, its steps, to-dos, files, question and last words. Pure readers, no screen:
//   ofRun(run, now)     a tab of this window, from what the window holds of it (server.mjs st: view.mjs's items and steps)
//   ofSaved(s, now)     a saved conversation (store.mjs's file): one closed today, or a tab that sleeps
//   closedToday(...)    today's saved conversations of this folder that no window has open, newest first
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { stepView } from './view.mjs';
import { sessionsDirOf } from '../app/store.mjs';
import { openHere } from '../app/conv-sync.mjs';
import { ctxParts } from '../app/ctx-parts.mjs';
import { HOME } from '../../../models/index.mjs';

const ACTS = 40; // the newest rows sent to the page
const NOT_STEPS = new Set(['think', 'said', 'note', 'machine', 'check']);
const ERRORS = new Set(['error', 'stuck', 'limit']);
const one = (s, n) => { const t = String(s ?? '').replace(/[*`#]/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// A saved conversation's id is when it started (store.mjs newSessionId): 2026-12-21T19-50-06-641Z.
export const startOf = (id) => { const m = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d+)Z$/.exec(String(id ?? '')); return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null; };
const midnightOf = (t) => new Date(t).setHours(0, 0, 0, 0);

// The conversation as one list of events, oldest first: { k: you | said | step | think | done, at, … }.
function eventsOfRun(st) {
  const out = [], seen = new Set(), steps = st.steps ?? {};
  const step = (d) => { if (d && !seen.has(d.key)) { seen.add(d.key); out.push(ofStep(d)); } };
  const parts = (list) => { for (const p of list ?? []) { if (p.line || (p.said && !p.plan && p.title)) out.push({ k: 'said', at: null, text: p.full ?? p.line ?? p.title }); for (const k of p.keys ?? []) step(steps[k]); } };
  for (const k of st.order ?? []) {
    const v = st.items?.[k];
    if (v?.t === 'user') out.push({ k: 'you', at: null, text: v.text });
    else if (v?.t === 'text') out.push({ k: 'said', at: null, text: v.text });
    else if (v?.t === 'taskrun') parts(v.parts);
    else if (v?.t === 'step') step(v.step);
    else if (v?.t === 'done') out.push({ k: 'done', at: v.at || null, secs: v.secs ?? 0, reason: v.reason ?? 'done', text: v.text ?? null });
  }
  parts(st.last?.held?.parts);
  return out;
}
const eventsOfSaved = (items, says) => (items ?? []).map((x) => (x.type === 'user' ? { k: 'you', at: null, text: x.text }
  : x.type === 'done' ? { k: 'done', at: x.at || null, secs: x.secs ?? 0, reason: x.reason ?? 'done', text: x.text ?? null }
    : ['tool', 'text', 'thinking'].includes(x.type) ? ofStep(stepView(x.type === 'tool' && !x.say && says.has(x.arg) ? { ...x, say: says.get(x.arg) } : x)) : null)).filter(Boolean);
// What the model said each command is for, from its own calls: a chat saved before its steps kept it (tool items' say).
function saysOf(messages) {
  const out = new Map();
  for (const m of messages ?? []) for (const c of m.tool_calls ?? []) { if (c.function?.name !== 'Bash') continue; try { const a = JSON.parse(c.function.arguments); if (a.command && a.description) out.set(a.command, a.description); } catch { /* cut off */ } }
  return out;
}
function ofStep(d) {
  if (d.k === 'said') return { k: 'said', at: d.at, text: d.text };
  if (NOT_STEPS.has(d.k)) return { k: 'think', at: d.at };
  return { k: 'step', at: d.at, ms: d.ms ?? null, label: String(d.label ?? d.k), say: one(d.say, 120), arg: one(d.path ?? d.arg, 200), err: Boolean(d.err), ...(d.k === 'diff' && !d.err ? { file: { name: d.path, add: d.add, del: d.del, created: d.created } } : {}), ...(d.k === 'todos' ? { todos: d.items } : {}) };
}

// The events → what the page draws. live: { working, asking, start } of a tab at work.
function summary(events, { now, start = null, live = null } = {}) {
  const times = new Array(events.length); // your own messages carry no time: the next row's
  for (let i = events.length - 1, t = null; i >= 0; i--) { t = events[i].k === 'done' ? (events[i].at ? events[i].at - events[i].secs * 1000 : t) : events[i].at ?? t; times[i] = events[i].at ?? t; }
  const turns = [], files = new Map(), acts = [], marks = [];
  let cur = null, todos = [], said = null, end = null, steps = 0;
  events.forEach((v, i) => {
    const t = times[i];
    if (v.k === 'done') {
      const at = v.at ?? t ?? now;
      turns.push({ a: Math.min(at - v.secs * 1000, cur?.a ?? Infinity), b: at, end: v.reason, ask: cur?.ask ?? null, n: cur?.n ?? 0 });
      end = { reason: v.reason, text: v.text, at }; cur = null;
      acts.push({ k: 'end', at, reason: v.reason, secs: v.secs });
      return;
    }
    if (v.k === 'you') { if (!cur || cur.n) cur = { a: t ?? now, ask: one(v.text, 300), n: 0 }; end = null; }
    else { cur ??= { a: t ?? now, ask: null, n: 0 }; end = null; }
    if (v.k === 'said') said = one(v.text, 420);
    if (v.k === 'you' || v.k === 'said') acts.push({ k: v.k, at: t ?? null, text: one(v.text, 420) });
    if (v.k !== 'step') return;
    steps++; cur.n++; if (v.at) marks.push(v.at);
    if (v.todos) todos = v.todos.map((x) => ({ text: x.text, status: x.done ? 'done' : x.now ? 'in_progress' : 'pending' }));
    if (v.file) { const f = files.get(v.file.name) ?? { name: v.file.name, add: 0, del: 0, created: false }; f.add += v.file.add; f.del += v.file.del; f.created ||= Boolean(v.file.created); files.set(v.file.name, f); }
    acts.push({ k: 'step', at: v.at, ms: v.ms, label: v.label, say: v.say, arg: v.arg, err: v.err });
  });
  const lastAt = times.findLast((t) => t != null) ?? null;
  if (live?.working || live?.asking) { if (live.start) { cur ??= { ask: null, n: 0 }; cur.a = live.start; } if (cur) turns.push({ a: cur.a, b: null, end: live.asking ? 'asks' : 'work', ask: cur.ask, n: cur.n }); }
  else if (cur) turns.push({ a: cur.a, b: lastAt ?? cur.a, end: 'open', ask: cur.ask, n: cur.n });
  const from = times.find((t) => t != null) ?? null;
  const list = [...files.values()];
  return { start: start ?? from, from, turns, marks, acts: acts.slice(-ACTS), todos, files: list.slice(-40), filesN: list.length, add: list.reduce((n, f) => n + f.add, 0), del: list.reduce((n, f) => n + f.del, 0), steps, said, end, lastAt };
}

// The question or permission that waits: its words, and the rows a click can answer. more: it takes several answers, so
// it is answered in the chat itself. typed: your own words can answer it.
export function questionOf(p) {
  if (!p) return null;
  if (p.box) {
    const t = p.box.tabs[0], more = p.box.tabs.length > 1 || Boolean(t?.several);
    return { id: p.id, ask: true, more, typed: !more, text: one(t?.question || p.question || p.title, 600), n: p.box.tabs.length, options: (t?.options ?? []).map((o, row) => ({ row, label: o.label, about: o.about ?? '', best: Boolean(o.recommended), type: Boolean(o.type) })).filter((o) => !o.type && !t.options[o.row]?.chat) };
  }
  return { id: p.id, ask: false, more: false, typed: false, text: one(p.question || p.title || 'It asks to go on', 300), what: one(p.command || p.path, 600) || null, n: 1, options: (p.options ?? []).map((label, row) => ({ row, label, about: '', best: false })) };
}

const stateOfEnd = (end) => (!end ? 'done' : end.reason === 'done' ? 'done' : ERRORS.has(end.reason) ? 'error' : 'stopped');
// One tab, awake. state: server.mjs stateOf's word; alert, since: the run's own.
export function ofRun(run, { state, now = Date.now() } = {}) {
  const st = run.st ?? {}, l = st.last, live = l?.live ?? {};
  const working = state === 'work', asking = state === 'asks';
  const s = summary(eventsOfRun(st), { now, start: startOf(l?.session), live: { working, asking, start: live.turnStart ?? null } });
  const kind = run.dead || run.alert?.kind === 'error' ? 'error' : asking ? 'needs' : working ? 'work' : s.turns.length ? stateOfEnd(s.end) : 'new';
  const since = asking ? run.since : working ? live.turnStart ?? run.since : s.end?.at ?? run.since ?? s.lastAt;
  return { ...s, kind, since: since ?? null, session: l?.session ?? null, question: asking ? questionOf(l.perm) : null, why: kind === 'error' ? run.alert?.why ?? s.end?.text ?? null : null,
    doing: working ? one(live.writing?.path ? `Writing ${live.writing.path}` : live.running ? (live.running.say || [live.running.label, live.running.arg].filter(Boolean).join(' ')) : live.task || live.thinking || '', 220) || null : null,
    ctxUsed: l?.stats?.ctxUsed ?? null, ctx: l?.stats?.ctx ?? null, model: l?.served?.model ?? l?.modelName ?? null, draft: Boolean(l?.input?.value) };
}

export function ofSaved(s, { now = Date.now(), ctx = null } = {}) {
  const r = summary(eventsOfSaved(s.items, saysOf(s.messages)), { now, start: startOf(s.id) });
  let used = null; try { used = ctxParts(s.messages ?? []).total || null; } catch { /* not counted */ }
  return { ...r, session: s.id, title: one(s.title, 160) || 'Untitled chat', kind: stateOfEnd(r.end), since: r.end?.at ?? r.lastAt ?? (Date.parse(s.updated) || null), question: null, why: r.end && ERRORS.has(r.end.reason) ? r.end.text : null, doing: null, ctxUsed: used, ctx, model: null, draft: false };
}

// One reader a window: a file is read again only when it changed, the folder looked through at most every EVERY ms.
const EVERY = 4000, MOST = 40;
// The app saves under its folder's real path, so a folder opened through a link is read there too.
const realOf = (folder) => { try { return realpathSync(folder); } catch { return folder; } };
export function savedReader({ folder, home = HOME, dir = sessionsDirOf(realOf(folder)) } = {}) {
  const kept = new Map(); // file → { t, v }
  let at = 0, day = null, list = [], elsewhere = 0;
  const read = (id, now) => {
    const f = join(dir, `${id}.json`);
    try {
      const t = statSync(f).mtimeMs, had = kept.get(f);
      if (had?.t === t) return had.v;
      const v = ofSaved(JSON.parse(readFileSync(f, 'utf8')), { now });
      kept.set(f, { t, v }); return v;
    } catch { return null; }
  };
  return {
    one: read,
    // mine: the conversations of this window's own tabs → { list, elsewhere } (how many more another window has open)
    today(mine, now = Date.now()) {
      const d = midnightOf(now);
      if (now - at >= EVERY || day !== d) {
        at = now; day = d; list = [];
        if (existsSync(dir)) {
          const names = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => { try { return [f.slice(0, -5), statSync(join(dir, f)).mtimeMs]; } catch { return null; } }).filter((x) => x && x[1] >= d).sort((a, b) => b[1] - a[1]).slice(0, MOST * 2);
          // a file only copied or tidied today says nothing of today: its last row does
          list = names.map(([id]) => read(id, now)).filter((x) => x && (x.lastAt ?? 0) >= d);
          const keep = new Set(names.map(([id]) => join(dir, `${id}.json`))); for (const f of kept.keys()) if (!keep.has(f)) kept.delete(f);
        }
        list.sort((a, b) => (b.since ?? 0) - (a.since ?? 0));
      }
      const others = new Set(openHere({ home })); elsewhere = list.filter((x) => !mine.has(x.session) && others.has(x.session)).length;
      return { list: list.filter((x) => !mine.has(x.session) && !others.has(x.session)).slice(0, MOST), elsewhere };
    },
  };
}
