// The window's Loops page (19 Dec 2026, the owner: "make loops show when you click the page and redesign it"; 21 Dec: every
// loop on this Mac in one place you can steer from any window, then "make a new one … bento board / bento grid style", loops.js):
// a loop as the page reads it, whichever window it runs in, and the page's buttons, starts and edits done by the loops engine
// (loops.mjs Loops.apply), as the board's keys do them (loops-board.mjs press). A loop of this window is acted on here
// (loopAct); one of another window, or one going on in the background, gets the same command as a file in its folder (places.mjs
// /places/loops, sendCommand). What needs the board itself (start over with your words, one run full size) opens the board in the
// chat at that loop, for this window's own.
import { homedir } from 'node:os';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buttonsOf, CYCLE } from '../app/loops-draw.mjs';
import { openSetup, say } from '../app/loops-board.mjs';
import { fieldsFrom, endsWords, factoryAsk } from '../app/loop-door.mjs';
import { findByName } from '../app/loop-files.mjs';
import { nameFrom, readNever } from '../app/loop-when.mjs';
import { allowsWord, cardOf, fieldsOf, guessKind, readMarks, readPriority, readSentence, rulesOf, LOOP_MODES, moreOf, CONNECTORS, OWN_KEYS, waitOf } from '../app/loops-words.mjs';
import { readWatch, redsOf, watchWords } from '../app/factory-look.mjs';
import { readState, dirOf } from '../app/loops.mjs';
import { HOME } from '../../../models/index.mjs';

const over = (l) => l.state === 'done' || l.state === 'stopped';
const statusOf = (loops) => { try { return loops.status?.() ?? {}; } catch { return {}; } };
const modelOf = (loops) => { const st = statusOf(loops); return { name: st.name ?? 'the model', where: st.where ?? '', levels: st.levels ?? [], level: st.level ?? null, agents: st.agents ?? null, servers: st.servers ?? [], on: Boolean(st.on), why: st.why ?? '', wake: Boolean(loops.wake) && !st.on && !/answering|loading/.test(st.why ?? '') }; };
const RUNS_SHOWN = 16; // with the window's state; all its state file has (30), and each run's answer, from places.mjs (full)

// What "always" covers, said as a person reads it (loop-run.mjs signatureOf).
const allowWords = (sig) => { const s = String(sig); return s === 'Edit:*' ? 'Every edit' : s === 'WebSearch' ? 'Web searches' : s.startsWith('Bash:') ? s.slice(5) : /^WebFetch\(/.test(s) ? `Read ${s.slice(9, -1)}` : s.replace(/^(Screen|Computer):/, (_, k) => (k === 'Screen' ? 'Look at ' : 'Work in ')); };
// A file's path from the loop's folder; one outside it from home.
const shortPath = (p, folder) => { const at = String(folder ?? '').replace(/^~(?=\/|$)/, homedir()), f = String(p ?? ''); return at && f.startsWith(`${at}/`) ? f.slice(at.length + 1) : f.replace(homedir(), '~'); };
// What a loop waiting for you waits for, or what it waits for itself, in a few words (loops-draw.mjs nextWords).
function waitWords(l) {
  if (l.ready) return [true, `Run ${(l.runs.at(-1)?.n ?? 0) + 1} waits for your go`];
  if (l.stuck) return [true, `Stuck: ${l.stuck}`];
  if (l.state === 'redoing') return [false, l.puttingBack ? `Putting run ${l.puttingBack}’s changes back` : 'Putting its changes back to start over'];
  if (l.state === 'off') return [false, `Waits: ${l.offWhy ?? 'the model is off'}`];
  if (l.queued) return [false, 'After the run before it'];
  return [false, ''];
}
// Loops as the page reads them (loops.js), with the board's own buttons for each one's state. list: the engine's loops, or the
// ones of a window's state file (the same shape). model: { on, wake } of the window they run in. full: every run with what it said.
export function cardsOf(list, model = {}, { full = false } = {}) {
  return (list ?? []).map((l) => {
    const q = l.current?.needs ?? null;
    const [needs, note] = l.current ? [false, ''] : waitWords(l);
    const reds = over(l) ? [] : redsOf(l.factory?.look, l.handled ?? []);
    const state = q || needs || reds.length ? 'needs' : l.current ? 'work' : l.state === 'done' ? 'done' : l.state === 'stopped' ? 'stopped' : l.state === 'paused' ? 'paused' : 'wait';
    const last = l.runs.at(-1);
    return {
      id: l.id, kind: l.kind, card: cardOf(l), name: l.name, message: String(l.message ?? '').slice(0, full ? 20_000 : 400), steps: l.picture ?? CYCLE[l.kind] ?? CYCLE.task,
      every: l.until || l.sched ? null : l.every ?? 'own', sched: l.sched ?? null, askFirst: Boolean(l.askFirst), stopAt: l.stopAt ?? null, runs: l.current?.n ?? last?.n ?? 0, startedAt: l.created ?? null, spent: l.spent ?? 0,
      ends: endsWords(l), endsAt: l.never ? null : l.endsAt ?? null, max: l.maxRuns ?? null, cap: l.usdCap ?? null, mode: l.mode ?? 'ask', page: l.check?.page ?? null,
      marks: Array.isArray(l.marks) ? l.marks : null, priority: l.priority ?? null,
      // what it skipped while nobody answered (every loop since 24 Dec 2026, not only one that never stops), with why Auto's check was not
      // sure where that is what asked; and when it skips what it asks now
      skips: (l.skips ?? []).map((s) => ({ key: s.key, text: s.text, always: s.always, can: Boolean(s.sig), at: s.at, n: s.n, times: s.times, ...(s.why ? { why: s.why } : {}) })),
      // one that never stops: a model it cannot reach
      ...(l.never ? { never: true, trouble: l.trouble ?? null, saidDone: l.saidDone ?? null, quiet: Boolean(l.quiet) } : {}),
      skipAt: q && waitOf(l) != null && !l.current?.held ? q.since + waitOf(l) * 60_000 : null,
      // its chat: what you said, what holds for every run; what you allowed it for good; what it may use; its steps a run
      talk: (l.talk ?? []).slice(-40), standing: l.standing ?? [], allowed: (l.allowed ?? []).map((k) => ({ key: k, text: allowWords(k) })), allows: (l.allows ?? []).map((w) => ({ key: w, text: allowsWord(w) })), conn: { ...CONNECTORS, ...(l.conn ?? {}) }, stepsMax: l.steps ?? null, counted: l.counted ?? 0, pauseAfter: Boolean(l.pauseAfter), undoNext: l.undoNext ?? null, was: l.was ?? null,
      // how it works, over the window's own settings, and the model it runs on (its levels: what its thinking can be set to)
      // a question's wait as the page reads it: its minutes, the usual ones too, or null for "Waits for me" (loops-words.mjs waitOf)
      own: Object.fromEntries(OWN_KEYS.map((k) => [k, k === 'wait' ? waitOf(l) : l[k] ?? null])), model: { name: model.name ?? null, where: model.where ?? '', levels: model.levels ?? [], level: model.level ?? null, agents: model.agents ?? null, on: Boolean(model.on), servers: (model.servers ?? []).map((v) => ({ id: v.id, name: v.name })) },
      // the run under way: its step, the model as it works, and its sub agents (loop-run.mjs watch)
      current: l.current ? { startedAt: l.current.startedAt + (l.current.waited ?? 0), held: l.current.held ? l.current.held - l.current.startedAt - (l.current.waited ?? 0) : null, step: l.current.step ?? null, lines: l.current.lines ?? 0, running: l.current.running ?? null, live: l.current.live ?? null, model: l.current.model ?? null, helpers: l.current.helpers ?? [] } : null,
      last: last?.summary ?? null, said: last ? String(last.said || last.summary || '').slice(0, 600) : null, lastAt: last?.endedAt ?? null, why: over(l) ? l.doneWhy ?? null : null,
      question: q ? String(q.text ?? q.name ?? 'It asks you something').slice(0, 300) : needs ? note : null, options: q?.kind === 'question' ? (q.options ?? []).slice(0, 3) : [], note: needs ? '' : note,
      // What waits for you, by kind: a permission, a question of its run, a run that waits for your go, or a loop that is stuck.
      asks: q ? { kind: q.kind === 'question' ? 'question' : 'permission', always: q.always ?? null } : needs ? { kind: l.ready ? 'ready' : 'stuck', always: null } : null,
      told: l.lastNote ? { text: String(l.lastNote.text).slice(0, 200), read: Boolean(l.lastNote.read) } : null,
      // The last runs, oldest first: what the strip and the Runs list show.
      history: l.runs.slice(full ? -30 : -RUNS_SHOWN).map((r) => ({ n: r.n, at: r.startedAt, ms: r.endedAt - r.startedAt, ok: r.ok, tested: Boolean(r.tested), failing: r.failing ?? null, left: r.page ? r.page.left ?? r.page.found ?? null : null, words: String(r.summary ?? '').slice(0, 140), usd: r.usd || 0, files: r.files?.length ?? 0, ...(full && r.files?.length ? { names: r.files.slice(0, 40).map((f) => shortPath(f.path ?? f, l.folder)) } : {}), ...(r.helpers?.length ? { helpers: r.helpers } : {}), undone: Boolean(r.undone), reason: r.reason ?? 'done', ...(full ? { said: String(r.said || r.summary || '').slice(0, 600) } : {}), ...(r.counts ? { counts: r.counts } : {}) })),
      ...(l.check?.factory ? { factory: factoryOf(l, reds) } : {}),
      state, nextAt: !l.current && !q && !needs && !note && !over(l) && l.state !== 'paused' && l.nextAt ? l.nextAt : null,
      buttons: [...buttonsOf(l, model).filter(([id]) => id !== 'open').map(([id, words]) => [id, words]), ...(over(l) ? [['clear', 'Clear']] : [])],
    };
  });
}
// The factory's last look for its card: the rows, the counts, what changed lately, and the failed ones waiting for your word.
function factoryOf(l, reds) {
  const f = l.factory, look = f?.look ?? null;
  return {
    at: f?.at ?? null, first: f?.first ?? null, error: f?.error ?? null, counts: look?.counts ?? null, watching: watchWords(readWatch(l.check.factory)),
    prs: (look?.prs ?? []).map((p) => ({ n: p.n, title: p.title, state: p.state, why: p.why, checks: p.checks, url: p.url ?? null })),
    gone: (look?.gone ?? []).slice(-6), log: (f?.log ?? []).slice(-6).reverse(),
    reds: reds.map((p) => ({ n: p.n, why: p.why, test: p.fail?.test ?? null, file: p.fail?.file ?? null, line: p.fail?.line ?? null, more: p.fail?.more ?? 0, flaky: Boolean(p.fail?.flaky), url: p.url ?? null })),
  };
}
// What the page's form changed, over the loop's own rules, as the engine takes it: { fields } or { error }.
const FORM = ['name', 'message', 'every', 'mode', 'runs', 'stopAt', 'cap', 'askFirst', 'never', 'unattended', 'allows', ...OWN_KEYS];
const pick = (f = {}) => Object.fromEntries(FORM.filter((k) => f[k] !== undefined && f[k] !== null).map((k) => [k, k === 'askFirst' || k === 'never' || k === 'unattended' ? Boolean(f[k]) : typeof f[k] === 'number' && k === 'every' ? everyText(f[k]) : String(f[k])]));
// Until it is done: a loop that only runs tests has nothing to be done with, so it is a task that says when it is.
const doneKind = (f) => (f.every === 'until done' && (f.kind ?? guessKind(f.message)) === 'test' ? { ...f, kind: 'task' } : f);
function edited(l, form) {
  const got = pick(form), was = fieldsOf(l);
  const fields = doneKind({ ...was, ...got, ...(got.message && got.message.trim() !== l.message ? { kind: guessKind(got.message) } : {}) });
  if (form?.marks !== undefined) fields.marks = form.marks;
  if (form?.priority !== undefined) fields.priority = form.priority;
  const read = rulesOf(fields);
  return read.error ? { error: read.error } : { fields };
}
// Every loop of this window.
export const loopsForWindow = (loops) => (loops?.loops?.length ? cardsOf(loops.loops, modelOf(loops)) : []);

// A button on a loop's card as the engine takes it: { cmd, said }, or { no, warn } with why not. l: the loop, its engine's own or
// its state file's; model: the window's it runs in.
export function commandOf(l, m, model = {}) {
  const op = String(m.op ?? '');
  const id = l.id;
  const q = l.current?.needs;
  const next = (l.runs.at(-1)?.n ?? 0) + 1;
  if (/^pick[1-3]$/.test(op)) { const opt = q?.options?.[Number(op.slice(4)) - 1]; return opt ? { cmd: { op: 'answer', id, choice: 'yes', text: opt }, said: `${l.name}: you picked “${opt}”` } : { no: 'That question is closed' }; }
  if (op === 'yes' || op === 'always' || op === 'no') return q ? { cmd: { op: 'answer', id, choice: op }, said: op === 'no' ? `${l.name}: you said no` : op === 'always' ? `${l.name}: yes, and it will not ask this again` : `${l.name}: yes` } : { no: 'That question is closed' };
  if (op === 'go' || op === 'skip') return { cmd: { op, id }, said: op === 'go' ? `${l.name}: run ${next} starts` : `${l.name}: that run is left out` };
  if (op === 'again') return { cmd: { op: 'typed', text: `/loop ${id} again`, id }, said: `${l.name}: starting again…` };
  if (op === 'wake') return { cmd: { op: 'wake' }, said: 'Turning the model on…' };
  if (op === 'run') {
    if (l.current) return { no: `${l.name} is already running` };
    if (over(l)) return { no: `${l.name} has ended: Start again brings it back` };
    if (!model.on) return { no: `${model.why || 'The model is off'}: /start in the chat first`, warn: true };
    return { cmd: { op: 'run', id }, said: `${l.name}: running now` };
  }
  if (op === 'pause') return over(l) ? { no: `${l.name} has ended` } : { cmd: { op: 'pause', id }, said: l.state === 'paused' || l.pauseAfter ? `${l.name}: going again` : l.current ? `${l.name}: pauses after this run` : `${l.name}: paused` };
  if (op === 'stop') return over(l) ? { no: `${l.name} has already ended` } : { cmd: { op: 'stop', id }, said: `${l.name}: stopped · its runs so far stay` };
  if (op === 'undo') return { cmd: { op: 'undo', id, n: Number(m.n) || null, ...(m.later ? { later: true } : {}) }, said: m.later && l.current ? `${l.name}: put back when this run ends` : `${l.name}: putting that run's changes back…` };
  if (op === 'clear') return over(l) ? { cmd: { op: 'clear', id }, said: 'Cleared' } : { no: `${l.name} has not ended` };
  if (op === 'card') return { cmd: { op: 'card', id, card: String(m.card ?? '') }, said: 'Its card changed' };
  // A goal's steps and priority (22 Dec 2026): the page ticks them here; the engine says how many are left.
  if (op === 'marks') return { cmd: { op: 'marks', id, marks: m.marks } };
  if (op === 'priority') return { cmd: { op: 'priority', id, priority: String(m.priority ?? '') }, said: `${l.name}: priority set` };
  // Its rules from the page's form, or its days and time as you dragged it on the week; one that ended starts again with them.
  if (op === 'edit') { const e = edited(l, m.fields); return e.error ? { no: e.error, warn: true } : { cmd: { op: 'edit', id, fields: e.fields, named: m.fields?.name != null, again: over(l) }, said: `${l.name}: saved` }; }
  if (op === 'note') {
    const text = String(m.text ?? '').trim();
    if (!text) return { no: 'Type something first' };
    // /loop … and an answer to its open question go as the board's box takes them; the rest is a message, for once or for every run
    return { cmd: text.startsWith('/') || (q?.kind === 'question' && !m.keep) ? { op: 'typed', text, id } : { op: 'note', text: text.slice(0, 4000), id, keep: Boolean(m.keep) }, said: `Sent to ${l.name}` };
  }
  if (op === 'standing-off' || op === 'disallow' || op === 'unallow') return { cmd: { op, id, key: String(m.key ?? '') }, said: `${l.name}: taken off` };
  if (op === 'hold') return l.current ? { cmd: { op, id, on: m.on !== false }, said: `${l.name}: ${m.on !== false ? 'paused' : 'going on'}` } : { no: `${l.name} has no run under way` };
  if (['skip-allow', 'skip-leave', 'skip-answer'].includes(op)) return { cmd: { op, id, key: String(m.key ?? ''), ...(op === 'skip-answer' ? { text: String(m.text ?? '').slice(0, 1000) } : {}) }, said: op === 'skip-allow' ? `${l.name} may do that` : op === 'skip-answer' ? `${l.name}: sent` : 'Off the list' };
  // the live controls: one setting, the next run now, one sub agent stopped
  if (op === 'set') return over(l) ? { no: `${l.name} has ended: Edit starts it again with new rules` } : { cmd: { op, id, k: String(m.k ?? ''), v: String(m.v ?? '').slice(0, 60) }, said: `${l.name}: saved` };
  if (op === 'cut') return l.current ? { cmd: { op, id }, said: `${l.name}: the next run starts` } : { no: `${l.name} has no run under way` };
  if (op === 'helper-stop') return { cmd: { op, id, helper: String(m.helper ?? '') }, said: 'Stopping that sub-agent' };
  if (op === 'direct') return { cmd: { op: 'direct', id, what: String(m.what ?? ''), n: Number(m.n) || null, text: String(m.text ?? '').slice(0, 1000) }, said: `${l.name}: done` };
  return { no: `“${op}” is not something a loop does`, warn: true };
}

// The board in the chat, at one loop; then() puts it where the button leads.
function boardAt(self, loops, l, then) {
  self.openLoops?.({ arg: '' });
  const ui = self.loopsUi?.current;
  if (!ui) return;
  Object.assign(ui, { view: 'main', watch: null, sel: Math.max(0, loops.loops.indexOf(l)), btn: 0, chat: { text: '', as: 'note' } });
  then(ui);
  self.setLoopsTick?.((x) => x + 1);
}

// A button on the card of a loop of this window: act 'loop' { op, id }. said(text, warn) tells the page what came of it.
export function loopAct(self, m, said) {
  const loops = self.loopsRef?.current;
  const l = loops?.loop?.(Number(m.id));
  if (!l) { said('That loop is not in this window any more', true); return; }
  const op = String(m.op ?? '');
  // the board's own: one run full size, start over with your words, its rules
  if (op === 'open') { boardAt(self, loops, l, (ui) => { ui.watch = { id: l.id, n: l.current?.n ?? l.runs.at(-1)?.n ?? null, scroll: 0 }; ui.view = 'watch'; }); return; }
  if (op === 'redo') { boardAt(self, loops, l, (ui) => { ui.chat.as = 'redo'; say(ui, 'Type what to do differently, then enter: the run starts over and its changes go back · ^X again keeps them'); }); return; }
  if (op === 'rules') { boardAt(self, loops, l, (ui) => { const st = loops.snapshot(); openSetup(ui, { loop: l, state: st, mode: st.mode ?? 'ask' }); }); return; }
  const c = commandOf(l, m, modelOf(loops));
  if (c.no) { said(c.no, Boolean(c.warn)); return; }
  const done = (r) => {
    said((typeof r === 'string' ? r : r?.text ?? r?.error) ?? c.said, Boolean(r?.warn || r?.error));
    self.setLoopsBadge?.(self.loopsBadgeOf?.(loops));
    self.setLoopsTick?.((x) => x + 1); // drawn again, so the page's card shows it at once
  };
  const r = loops.apply(c.cmd);
  if (r?.then) r.then(done, (e) => said(e.message, true)); else done(r);
}

// Start again for a loop whose background process has ended (loops-keeper.mjs): made anew here with the rules it had, and taken
// off that process's list. act 'loop-adopt' { pid, id }.
export function loopAdopt(self, m, said, home = HOME) {
  const loops = self.loopsOf?.();
  const pid = Number(m.pid);
  const state = Number.isInteger(pid) && pid > 0 ? readState(home, pid) : null;
  const l = state?.background ? state.loops?.find((x) => x.id === Number(m.id)) : null;
  if (!loops || !l) { said('That loop is gone', true); return; }
  const folder = String(l.folder ?? '').replace(/^~(?=\/|$)/, homedir()) || undefined;
  // Its stop time is of the day it ran, so it goes on without it; its other limits stay.
  const made = loops.add({ ...l, stopAt: null }, { folder, mode: l.mode });
  const left = state.loops.filter((x) => x !== l);
  if (left.length) writeFileSync(join(dirOf(home, pid), 'state.json'), JSON.stringify({ ...state, loops: left }), { mode: 0o600 });
  else rmSync(dirOf(home, pid), { recursive: true, force: true });
  said(`${made.name}: started again in this window`);
  self.setLoopsBadge?.(self.loopsBadgeOf?.(loops));
  self.setLoopsTick?.((x) => x + 1);
}

// How often, from the page's seconds, as the form's words read it (loops-words.mjs readEvery). None is left empty:
// a loop that fixes tests then runs until done, any other at its own pace.
export function everyText(secs) {
  const s = Number(secs);
  if (secs == null || secs === '' || !Number.isFinite(s) || s <= 0) return '';
  return s % 3600 === 0 ? `${s / 3600}h` : s % 60 === 0 ? `${s / 60}m` : `${Math.round(s)}s`;
}
// A loop as the Library keeps it (loop-files.mjs saveLoop), under its name, for you in every project.
const keptAs = (f, entry = null) => ({ name: String(f.name ?? '').trim(), about: entry?.about ?? '', message: f.message, fills: [], picture: f.picture ?? entry?.picture ?? null, where: 'yours',
  fields: { kind: f.kind ?? guessKind(f.message), every: f.every || 'own pace', runs: f.runs ?? 'no limit', stopAt: f.stopAt ?? 'none', cap: f.cap ?? 'none', steps: f.steps ?? 'as /effort', mode: f.mode ?? 'ask', askFirst: Boolean(f.askFirst), ...moreOf(f), ...(f.allows ? { allows: f.allows } : {}), ...(f.check ? { check: f.check } : {}), ...(f.card ? { card: f.card } : {}) } });
// The page's Library: act 'loop-keep' keeps a loop you changed there ({ pid, id } of the loop, its form's words), and 'loop-forget'
// takes one of yours off, its file too.
export function loopLibrary(self, m, said) {
  const loops = self.loopsOf?.();
  if (!loops) { said('Not in this window', true); return; }
  let r = null;
  if (m.do === 'loop-forget') {
    const e = loops.libraryNow().find((x) => x.id === m.id);
    if (!e?.file || e.from === 'ready') { said('Only a loop you kept is removed', true); return; }
    r = loops.apply({ op: 'remove', file: e.file, name: e.name });
  } else {
    const f = pick(m.form);
    if (!f.message || !f.name) { said('Give it a name first', true); return; }
    r = loops.apply({ op: 'save', save: keptAs(f) });
  }
  said(typeof r === 'string' ? r : r?.text ?? 'Done', Boolean(r?.warn));
  self.setLoopsTick?.((x) => x + 1);
}
// Start: act 'loop-start', one from the Library { from, fills } (its blanks answered on the page), or a new one
// { name, message, every, mode, card, until, cap, askFirst, keep }. Both go as the board's Start goes: { op: 'add', fields }
// (loops-board.mjs startSetup); keep puts the new one in your Library too.
// One line of words { text, every } (the board's New loop box) is read as /loop reads it; "watch the factory …" is the Library's own.
// A Library loop changed on the page's form goes with what the form says (m.form) over what its file says.
export function loopStart(self, m, said) {
  const loops = self.loopsOf?.();
  if (!loops) { said('Loops cannot start in this window', true); return; }
  const state = loops.snapshot();
  const from = (id) => (state.library ?? []).find((x) => x.id === id);
  const typed = String(m.text ?? '').trim();
  const factory = typed ? factoryAsk(typed) : null, watch = factory ? findByName(state.library ?? [], factory.loop) : null;
  const entry = m.from ? from(m.from) : watch;
  let fields, trust = null, save = null;
  if (m.from && !entry) { said('That loop is not in the Library any more', true); return; }
  if (entry) {
    const got = fieldsFrom(m.form?.message ? { ...entry, message: String(m.form.message) } : entry, watch ? factory.values : m.fills, state);
    if (got.error) { said(got.error, true); return; }
    ({ fields, trust } = got);
    if (m.card) fields.card = String(m.card);
    if (watch) { const until = factory.until, runs = /^(\d+) runs$/.exec(until ?? '')?.[1]; fields = { ...fields, ...(m.every ? { every: String(m.every) } : factory.every ? { every: factory.every } : {}), ...(runs ? { runs, stopAt: 'none' } : until ? { stopAt: until, runs: 'no limit' } : {}) }; }
    // The form's words: its message has the blanks answered already (fieldsFrom).
    else if (m.form) { const { message: _, ...form } = pick(m.form); fields = { ...fields, ...form }; }
  } else if (typed) {
    const r = readSentence(typed), never = m.never !== undefined ? Boolean(m.never) : Boolean(r.fields?.never);
    if (r.error) { said(r.error, true); return; }
    fields = doneKind({ ...r.fields, never, ...moreOf(m), name: String(m.name ?? '').trim() || nameFrom(readNever(typed)?.rest || typed), mode: LOOP_MODES.includes(m.mode) ? m.mode : 'auto', every: m.every ? String(m.every) : r.fields.every === 'own pace' ? '10m' : r.fields.every,
      ...(m.runs ? { runs: String(m.runs) } : {}), ...(String(m.cap ?? '').trim() ? { cap: String(m.cap).trim() } : {}),
      ...(readMarks(m.marks) ? { marks: readMarks(m.marks) } : {}), ...(readPriority(m.priority) ? { priority: readPriority(m.priority) } : {}) });
  } else {
    const message = String(m.message ?? '').trim();
    if (!message) { said('Type what each run should do first', true); return; }
    const until = String(m.until ?? '').trim();
    const runs = String(m.runs ?? '').trim() || (/^(\d+)\s*(?:runs?|times)?$/i.exec(until)?.[1] ?? null), stopAt = String(m.stopAt ?? '').trim() || (runs ? '' : until);
    fields = doneKind({ message, name: String(m.name ?? '').trim() || nameFrom(message), every: typeof m.every === 'string' && /[a-z]/i.test(m.every) ? m.every : everyText(m.every), mode: String(m.mode ?? 'auto'), ...(m.card ? { card: String(m.card) } : {}),
      ...(runs ? { runs } : {}), ...(stopAt ? { stopAt } : {}), ...(String(m.cap ?? '').trim() ? { cap: String(m.cap).trim() } : {}), ...(m.askFirst ? { askFirst: true } : {}), ...moreOf(m),
      ...(m.marks !== undefined ? { marks: m.marks } : {}), ...(m.priority !== undefined ? { priority: m.priority } : {}) });
  }
  if (m.keep) save = keptAs(fields, entry);
  const r = loops.apply({ op: 'add', fields, trust, save, wake: Boolean(state.model?.wake) });
  said(typeof r === 'string' ? r : r?.text ?? 'Started', Boolean(r?.warn));
  self.setLoopsBadge?.(self.loopsBadgeOf?.(loops));
  self.setLoopsTick?.((x) => x + 1);
}
