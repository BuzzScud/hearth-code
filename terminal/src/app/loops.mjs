// Loops (/loop, 3 Oct 2026, the owner's ask): a message hearth code sends again by itself, every
// so often or until its job is done. Their picks:
//   - a loop belongs to the window it was made in and stops when that window closes;
//   - each run is a fresh conversation, told how the last run ended;
//   - a run that would ask is paused ("needs you") and the other loops go on;
//   - runs work right in the folder; they wait while the model is off (nothing loads by itself);
//   - a loop ends when a run says its job is done, or after 24 hours ($5 on a paid service);
//   - a loop can run on set days at a set time instead (21 Dec 2026, "schdule loops"; loop-when.mjs). It has no 24 hours: it
//     goes on until you stop it. A time that passed while the Mac slept or was off runs once, when it can;
//   - a fixing loop's "done" is checked: the app runs the tests itself and ends it only if they pass (9 Oct);
//   - a debugging run keeps a half-fix when fewer tests fail and none fails newly (agent.mjs).
// The window keeps the loops (Loops below) and starts `hearth -p --loop-events` for each run
// (startRun, loop-run.mjs). What it knows is written to <home>/loops/<pid>/ for the board
// (`hearth loops`, loops-board.mjs), which sends its keys back as small files in cmd/.
import { mkdirSync, writeFileSync, renameSync, readFileSync, readdirSync, rmSync, appendFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { homedir, uptime } from 'node:os';
import { spawn } from 'node:child_process';
import { HOME } from '../../../models/index.mjs';
import { selfCommand } from './sessions.mjs';
import { libraryOf, saveLoop, removeLoop, trustLoop } from './loop-files.mjs';
import { nextOn } from './loop-when.mjs';
import { BACK_OFF, CONNECTORS, PRIORITIES, readCap, readRuns, readSteps, readStopAt, IDLE_SECS, NEVER_LONGEST, OWN_KEYS, QUIET_MS, readEvery, readOwn, LOOP_MODES, MAX_HOURS, MAX_USD, RETRY_SECS, SELF_SECS, UNTIL_RUNS, confirmWords, describe, everyWord, isLoopCommand, limitWhy, longLived, loopCommand, loopNote, minSecs, pageWords, parseLoop, readCard, readEnding, readMarks, readPriority, rulesOf, sessionOf, stuckWhy, summaryOf, unconfirmedWords, whenShort , waitOf } from './loops-words.mjs';
import { lookWords, redKey, redsOf } from './factory-look.mjs';
import { noted } from '../quiet.mjs';
import { serverName } from '../agent/activity.mjs';
import { rulesNow } from '../shared/subagent-rules.mjs';
export { KINDS, LOOP_HELP, LOOP_MODES, PRESET, PRIORITIES, SELF_SECS, STEPS_WORD, checkWords, describe, everyWord, fieldsOf, guessKind, hm, isLoopCommand, kindWord, limitWhy, limitWords, longLived, loopCommand, loopNote, modeName, money, moreOf, paceField, pageWords, parseLoop, readCap, readCheck, readEnding, readEvery, readMarks, readPriority, readRuns, readSentence, readSteps, readStopAt, rulesOf, sessionOf, spokenEvery, stopWords, stuckWhy, summaryOf, unclearOf, whenShort } from './loops-words.mjs';

// ---- the files the board reads -------------------------------------------------------------------
export const loopsDir = (home = HOME) => join(home, 'loops');
export const dirOf = (home, pid) => join(loopsDir(home), String(pid));
const stateFile = (home, pid) => join(dirOf(home, pid), 'state.json');
const cmdDir = (home, pid) => join(dirOf(home, pid), 'cmd');
export const runFile = (home, pid, id, n) => join(dirOf(home, pid), `run-${id}-${n}.jsonl`);
// Whether the process that wrote a state still runs. A number is given out again after a restart of the Mac: a state last written
// before this start is of one that has gone, whatever has its number now (beat: this Mac's clock when it was written).
export const bootedAt = () => Date.now() - uptime() * 1000;
export function alive(pid, beat = null) {
  if (beat && beat < bootedAt() - 5000) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
export const isOpen = (l) => !['done', 'stopped'].includes(l.state);
// What is brought back when its process has gone (loops-keeper.mjs bringBack): its open loops, where a run can reach the model with
// no window (reach). Until 27 Dec 2026 only those on set days or that never stop: one every 10 minutes was lost with its process (the
// Mac restarted) and nothing said so. Now every open loop whose 24 hours have not run out goes on, its 24 hours still counted from its
// start; one whose time ran out while it was gone is not, and reads as over.
export const toBringBack = (s, now = Date.now()) => (s?.reach ? (s.loops ?? []).filter((l) => isOpen(l) && (longLived(l) || !l.endsAt || l.endsAt > now)) : []);
const tilde = (p) => (p && p.startsWith(homedir()) ? `~${p.slice(homedir().length)}` : p);

// The windows that have loops now, oldest first; a folder whose window is gone is removed.
// now: the clock those 3 days are counted on (the caller's own, when it has one: bringBack).
export function listBoards(home = HOME, { now = Date.now() } = {}) {
  let names = [];
  try { names = readdirSync(loopsDir(home)); } catch { return []; }
  const out = [];
  for (const name of names) {
    const pid = Number(name);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    const s = readState(home, pid);
    // Loops that went on after their window closed keep their last state here, for the Loops page (loops-keeper.mjs), 3 days; one on
    // set days, until it is brought back.
    if (!alive(pid, s?.beat)) { if (toBringBack(s, now).length || (s?.background && now - (s.updated ?? 0) < KEPT_MS)) continue; try { rmSync(dirOf(home, pid), { recursive: true, force: true }); } catch {} continue; }
    if (s) out.push(s);
  }
  return out.sort((a, b) => (a.started ?? 0) - (b.started ?? 0));
}
const DAY = 86_400_000;
// What a run hears for a question nobody answered: with words a no is an answer, and the run goes on; without, its turn ends.
const NOBODY = 'Nobody is here to answer, so this was skipped. Go on without it: leave that step out, or do something else that needs no yes. Do not ask for it again in this run.';
// Auto's check would have asked (24 Dec 2026, the owner's pick: in a loop the check never asks; not sure is a no, with its reason).
const NOT_SURE = (why) => `Auto's check did not let this step run by itself${why ? ` (${why})` : ''}, and nobody is here to answer, so it was skipped. Do it another way that stays inside the project folder (Read, Write and Edit, or simpler commands, one thing each), or leave that step out. Do not ask for it again in this run.`;
const KEPT_MS = 3 * DAY;
export function readState(home, pid) { try { return JSON.parse(readFileSync(stateFile(home, pid), 'utf8')); } catch { return null; } }
export function readRun(home, pid, id, n) {
  let text = '';
  try { text = readFileSync(runFile(home, pid, id, n), 'utf8'); } catch { return []; }
  const out = [];
  for (const line of text.split('\n')) { if (!line) continue; try { out.push(JSON.parse(line)); } catch { /* a line half written */ } }
  return out;
}
let cmdSeq = 0;
// A key pressed on the board, for the window to act on at its next look (half a second at most).
export function sendCommand(home, pid, cmd) {
  const dir = cmdDir(home, pid);
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const name = `${Date.now()}-${process.pid}-${++cmdSeq}`;
    writeFileSync(join(dir, `${name}.tmp`), JSON.stringify(cmd), { mode: 0o600 });
    renameSync(join(dir, `${name}.tmp`), join(dir, `${name}.json`));
    return true;
  } catch { return false; }
}

// ---- one run, as a process -----------------------------------------------------------------------
// spec: { folder, prompt, mode, url, slots, local, flows, allow, owner, steps, rewind, resume }. Answers { send, kill, on, pid }.
// resume: a transcript file (HEARTH_CODE_TRANSCRIPT's) whose conversation the run carries on (the web's follow-ups).
export function startRun(spec, { self = selfCommand(), env = process.env } = {}) {
  const args = ['-p', '--loop-events', '--mode', spec.mode ?? 'ask', ...(spec.url ? ['--url', spec.url, ...(spec.slots > 1 ? ['--slots', String(spec.slots)] : [])] : spec.local ? ['--local'] : []), ...(spec.flows === false ? ['--no-flows'] : [])];
  const child = spawn(self[0], [...self.slice(1), ...args], {
    cwd: spec.folder, stdio: ['pipe', 'pipe', 'pipe'],
    // The memory is read, never saved to, by a run nobody watches; what it costs counts under its window.
    env: { ...env, HEARTH_CODE_LOOP_SPEC: JSON.stringify({ prompt: spec.prompt, allow: spec.allow ?? [], ...(spec.once?.length ? { once: spec.once } : {}), ...(spec.effort ? { effort: spec.effort } : {}), ...(spec.agents != null ? { agents: spec.agents } : {}), ...(spec.helpersFirst === false ? { helpersFirst: false } : {}), ...(spec.server ? { server: spec.server } : {}), ...(spec.conn ? { conn: spec.conn } : {}), steps: spec.steps ?? null, rewind: spec.rewind ?? null, ...(spec.resume ? { resume: spec.resume } : {}), ...(spec.check ? { check: spec.check } : {}), ...(spec.confirm ? { confirm: true } : {}), ...(spec.testsFirst === false ? { testsFirst: false } : {}), ...(spec.unattended ? { unattended: true } : {}), ...(spec.allows?.length ? { allows: spec.allows } : {}) }), HEARTH_CODE_NO_UPDATE: '1', HEARTH_CODE_MEMORY_SAVE: 'off', HEARTH_CODE_SPEND_PID: String(spec.owner ?? process.pid), HEARTH_CODE_OPEN: 'off' },
  });
  const fns = [];
  let carry = '', err = '', ended = false;
  const emit = (ev) => { if (ev.t === 'end') { if (ended) return; ended = true; } for (const f of fns) f(ev); };
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    carry += d;
    for (let i = carry.indexOf('\n'); i >= 0; i = carry.indexOf('\n')) { const line = carry.slice(0, i); carry = carry.slice(i + 1); if (line[0] !== '{') continue; try { emit(JSON.parse(line)); } catch { /* not a line of ours */ } }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
  child.on('error', (e) => emit({ t: 'end', reason: 'error', final: `The run could not start: ${e.message}` }));
  // A run that ends without saying so (a crash, the model gone): its last words on stderr say why.
  // Said once its output has closed, so a last line still on its way is read first; a run whose
  // output stays open after it exits (something it started still holds it) is ended 2 s later.
  const gone = (code) => emit({ t: 'end', reason: 'error', final: err.trim().split('\n').filter((l) => l.trim() && !l.startsWith('·')).slice(-1)[0] ?? `the run ended (code ${code})` });
  child.on('close', (code) => gone(code));
  child.on('exit', (code) => setTimeout(() => gone(code), 2000).unref?.());
  child.stdin.on('error', () => {});
  return {
    pid: child.pid,
    on(fn) { fns.push(fn); },
    send(msg) { try { child.stdin.write(`${JSON.stringify(msg)}\n`); } catch { /* it has ended */ } },
    // wait: you stopped it (or start it over), so it is given 10 s to keep its copy for undo and say
    // its last word; the window closing gives it 1.5 s.
    kill({ wait = false } = {}) { try { child.stdin.write('{"t":"stop"}\n'); } catch {} setTimeout(() => { try { child.kill('SIGTERM'); } catch {} }, wait ? 10_000 : 1500).unref?.(); },
  };
}

// Whether a folder has tests to run, from its top level only (the setup says so beside each folder):
// a package.json with a test script, a test folder, a *.test.* or *_test.* file, or pytest's files.
export function hasTests(folder) {
  let names = [];
  try { names = readdirSync(folder); } catch { return false; }
  if (names.some((n) => /^(tests?|__tests__|spec)$/.test(n) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(n) || /^test_.*\.py$|_test\.(py|go)$/.test(n) || /^(pytest\.ini|conftest\.py)$/.test(n))) return true;
  if (!names.includes('package.json')) return false;
  try { return Boolean(JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).scripts?.test); } catch { return false; }
}

// Whether a loop's job is about code (24 Dec 2026, the owner's pick "Helpers only when useful": with sub agents on, the three helpers
// that search a project before the first step (where it is · its tests · what depends on it, agent-helpers.mjs sendHelpersFirst) ran
// about 7 minutes on "watch this Mac's network traffic" in ~/Desktop, and the model wrote "The helpers got confused; I'll do the work
// myself"): a loop that fixes or tests code, or one whose folder is a code project (a repo, or a project's own file at its top).
// Any other loop sends none first; the model may still hand work to a helper itself.
const PROJECT_FILES = ['.git', 'package.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod', 'Package.swift', 'pom.xml', 'build.gradle', 'Gemfile', 'composer.json', 'Makefile'];
export const isProject = (folder) => { const f = String(folder ?? '').replace(/^~(?=\/|$)/, homedir()); return Boolean(f) && PROJECT_FILES.some((n) => existsSync(join(f, n))); };
export const codeJob = (l) => l?.kind === 'debug' || l?.kind === 'test' || isProject(l?.folder);

// Where a run that was cut off had got to, for the next run of its loop to carry on from (loopNote): its last steps, and what it had
// said so far, from the run's own file. why: in words, what cut it off.
function carryOf(home, pid, id, n, why) {
  const lines = readRun(home, pid, id, n);
  const steps = lines.filter((x) => x.kind === 'tool' || x.kind === 'fail').slice(-12).map((x) => `${x.kind === 'fail' ? '(it failed) ' : ''}${String(x.text ?? '').replace(/^(\w+)\(([\s\S]*)\)$/, '$1 $2').split('\n')[0].slice(0, 160)}`);
  const said = String(lines.filter((x) => x.kind === 'text').at(-1)?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
  return { n, why, steps, said };
}
// A loop as another process takes it (loops-keeper.mjs): one that was running starts that run over, told where the run had got to
// (home: where its file is; why: what cut it off).
export function asHanded(l, pid, t, { home = null, why = 'its window closed' } = {}) {
  const was = l.current;
  return { ...l, ...(was && home ? { carry: carryOf(home, pid, l.id, was.n, why) } : {}), current: null, queued: false, pauseAfter: false, offWhy: null, session: l.session ?? sessionOf(pid, l.id),
    state: !isOpen(l) ? l.state : l.state === 'paused' || l.pauseAfter ? 'paused' : 'waiting', nextAt: was || l.state === 'redoing' ? t : l.nextAt, go: was ? true : l.go };
}

// ---- the window's side ---------------------------------------------------------------------------
// status() → { on, why, name, where, limit, mode, url, slots, local }: whether a run can start now
// (the model loaded, the window not answering), how many may run at once, and how a run reaches
// the model. spend() → what this window has spent on a paid service, in dollars.
export class Loops {
  // rewind(session) → the copies of one loop's runs (rewind.mjs), for undo.
  // places() → the folders a new loop may work in besides this window's (your recent projects); wake() turns the
  // model on, for a loop started while it is off (9 Oct 2026, the owner's pick: Start turns it on).
  // reach() → how a run gets to the model without this window ({ url, where, limit, … }), or null when it cannot: written with the
  // state, so loops on set days can be brought back after a crash or a restart.
  constructor({ home = HOME, pid = process.pid, folder = process.cwd(), name = basename(process.cwd()), status = () => ({ on: true, limit: 1 }), spend = () => 0, start = startRun, now = () => Date.now(), onChange = () => {}, maxHours = MAX_HOURS, maxUsd = MAX_USD, rewind = null, places = () => [], wake = null, handOff = null, reach = () => null, goOn = null, awake = null } = {}) {
    Object.assign(this, { home, pid, folder, name, status, spend, start, now, onChange, maxHours, maxUsd, places, wake, handOff, reach, goOn, awake });
    this.rewind = rewind ?? (async (session) => { const { Rewind } = await import('./rewind.mjs'); return new Rewind({ home, session }); });
    this.loops = [];
    this.log = [];
    this.nextId = 1;
    this.started = now();
    this.handles = new Map(); // loop id → the run's process
    this.dirty = false;
    this.closed = false;
    this.last = { on: true, why: '' };
  }
  loop(id) { return this.loops.find((l) => l.id === id) ?? null; }
  get open() { return this.loops.filter(isOpen); }
  get needsYou() { return this.loops.filter((l) => l.current?.needs); }
  // The debugging loops that stopped getting closer and wait for you (stuckWhy).
  get stuck() { return this.loops.filter((l) => l.stuck && !l.current); }
  // The loops watching the factory where a check failed and nothing was said about it yet (factory-look.mjs redsOf).
  get reds() { return this.open.filter((l) => l.factory && redsOf(l.factory.look, l.handled).length); }
  // The loops whose next run waits for your go (Ask first).
  get ready() { return this.loops.filter((l) => l.ready && !l.current); }
  // The oldest question waiting.
  get asking() { return [...this.needsYou].sort((a, b) => a.current.needs.since - b.current.needs.since)[0] ?? null; }
  say(l, kind, text, more = {}) { this.log.push({ at: this.now(), id: l?.id ?? null, kind, text, ...more }); if (this.log.length > 300) this.log.shift(); }
  changed() { this.dirty = true; this.onChange(); }
  // When a loop runs next, counted from `from` (the start of its last run for one on set days, so a time that came while it
  // worked, waited for an answer or slept is run once, after it; the end of its last run for the others).
  nextFrom(l, from, gap = null) { return l.sched ? nextOn(l.sched, from) ?? from + 7 * DAY : from + (l.every ?? (l.until ? RETRY_SECS : gap ?? SELF_SECS)) * 1000; }
  endFrom(l, t) { return longLived(l) ? null : t + this.maxHours * 3_600_000; }
  line(l, run, kind, text, more = {}) { try { mkdirSync(dirOf(this.home, this.pid), { recursive: true, mode: 0o700 }); appendFileSync(runFile(this.home, this.pid, l.id, run.n), `${JSON.stringify({ at: this.now() - run.startedAt, kind, text, ...more })}\n`); } catch (e) { noted('loops mkdirSync', e); /* the board shows less */ } run.lines = (run.lines ?? 0) + 1; }

  // /loop <text>: a new loop in this window's folder, in the mode it is in now.
  // parsed: parseLoop's answer, or rulesOf's rules (the form), which also carry the loop's own limits.
  add(parsed, { folder = this.folder, mode = 'ask' } = {}) {
    const t = this.now();
    const sched = parsed.sched ?? null;
    const l = { id: this.nextId++, kind: parsed.kind, name: parsed.name, message: parsed.message, every: sched ? null : parsed.every, until: sched ? false : parsed.until, sched, folder, mode: parsed.mode ?? mode, state: 'waiting', nextAt: sched ? nextOn(sched, t) : t + 1000, endsAt: this.endFrom(parsed, t), created: t, runs: [], current: null, note: null, queued: false, pauseAfter: false, allowed: [], doneWhy: null, gap: null, stuck: null,
      maxRuns: parsed.maxRuns ?? null, stopAt: parsed.stopAt ?? null, usdCap: parsed.usdCap ?? null, steps: parsed.steps ?? null, askFirst: Boolean(parsed.askFirst), unattended: Boolean(parsed.unattended), allows: parsed.allows ?? [], counted: 0, spent: 0, ready: null, go: false, lastNote: null, picture: parsed.picture ?? null, check: parsed.check ?? null,
      card: parsed.card ?? null, factory: null, handled: [], direct: null, session: sessionOf(this.pid, this.nextId - 1),
      marks: readMarks(parsed.marks), priority: readPriority(parsed.priority),
      never: Boolean(parsed.never), skips: [], once: [], trouble: null, saidDone: null, quiet: false,
      // its chat: what you said to it (talk), what holds for every run (standing), and what its runs may use (conn: only what you set)
      talk: [], standing: parsed.standing ?? [], conn: { ...(parsed.conn ?? {}) },
      // how it works, over the window's settings (loops-words.mjs OWN_KEYS); a question waits the usual (waitOf), and one that never stops runs no longer than this
      effort: parsed.effort ?? null, agents: parsed.agents ?? null, wait: parsed.wait ?? null, server: parsed.server ?? null, longest: parsed.longest !== undefined ? parsed.longest : parsed.never ? NEVER_LONGEST : null };
    this.loops.push(l);
    this.say(l, 'new', parsed.message);
    this.changed();
    return l;
  }

  // Twice a second: the board's keys, then every loop that is due.
  tick() {
    if (this.closed) return;
    this.readCommands();
    const t = this.now();
    // A loop lives in a process of its own (loops-keeper.mjs handOver), from before its first run: this window closing, or crashing,
    // cuts no run of it. Until 24 Dec 2026 only one that never stops did (23 Dec, the owner: "a loop that is truly a loop"); every
    // other loop stayed in its window, and a window that closed stopped the run under way, which then started over in the background
    // (the owner's pick "Closing the window keeps the run": 25 minutes of a run were done twice that night). Where a run cannot reach
    // the model without this window (this Mac's own model), it stays here, as before. Looked at again when that changes, or every 30 s.
    if (this.goOn && !this.background) {
      const ids = this.loops.filter((l) => isOpen(l) && !l.current && l.state !== 'redoing' && !this.handles.has(l.id)).map((l) => l.id), key = ids.join();
      if (ids.length && (key !== this.outKey || t - (this.outAt ?? 0) >= 30_000)) {
        this.outKey = key; this.outAt = t;
        try { if (this.goOn(this, ids)) this.changed(); } catch (e) { noted('loops goOn', e); }
      }
    }
    const st = this.status() ?? { on: true };
    // The window's own spending and its loops' runs (each run says its cost when it ends); of a loop that goes on for days, those of
    // the last 24 hours: the cap was always for 24 hours, the longest a loop could go on.
    const usd = (Number(this.spend()) || 0) + this.loops.reduce((n, l) => n + (longLived(l) ? l.runs.reduce((x, r) => x + (t - r.endedAt < DAY ? r.usd ?? 0 : 0), 0) : l.spent ?? 0), 0);
    const hold = usd >= this.maxUsd ? `this window has spent $${usd.toFixed(2)} on its service: its loops wait` : !st.on ? (st.why || 'the model is off') : '';
    const running = () => this.loops.filter((l) => l.current && !l.current.needs && !l.current.held).length;
    // Of the loops that are due, the high ones go first and the low ones last: what counts when more are due than may run at once.
    const rank = (l) => (l.nextAt <= t ? -PRIORITIES.indexOf(l.priority ?? 'normal') : 9);
    for (const l of [...this.loops].sort((a, b) => rank(a) - rank(b) || a.nextAt - b.nextAt)) {
      if (l.current?.held) continue; // paused by you: neither its question's wait nor its longest run goes on
      if (l.current?.needs) { const w = waitOf(l); if (w != null && t - l.current.needs.since >= w * 60_000) this.skip(l); continue; }
      if (l.current && l.longest && t - l.current.startedAt - (l.current.waited ?? 0) >= l.longest * 60_000) { this.cut(l.id, { long: true }); continue; }
      if (l.current || ['paused', 'done', 'stopped', 'redoing'].includes(l.state)) continue;
      if (l.endsAt && t >= l.endsAt) { this.end(l, 'done', `ran for ${this.maxHours} hours`); continue; }
      const limit = limitWhy(l, t);
      if (limit) { this.end(l, 'done', limit); continue; }
      if (hold) { if (l.state !== 'off' || l.offWhy !== hold) { l.state = 'off'; l.offWhy = hold; this.changed(); } continue; }
      if (l.state === 'off') { l.state = 'waiting'; l.offWhy = null; this.changed(); }
      if (t < l.nextAt) continue;
      // Ask first: a run that is due waits for your go (y on the board, /loop <n> go), and says so once.
      if (l.askFirst && !l.go) {
        if (!l.ready) { l.ready = { n: (l.runs.at(-1)?.n ?? 0) + 1, since: t }; this.say(l, 'ready', `run ${l.ready.n} is ready and waits for your go`); this.changed(); }
        continue;
      }
      // One run at a time on this Mac's model (more on a service): a loop that is due waits its turn.
      if (running() >= Math.max(1, st.limit ?? 1)) { if (!l.queued) { l.queued = true; this.changed(); } continue; }
      l.queued = false;
      this.begin(l, st);
    }
    // While a loop is on, this Mac stays awake (awake.mjs): a sleeping Mac runs nothing. A paused one asks for nothing.
    const want = this.loops.some((l) => isOpen(l) && l.state !== 'paused');
    if (this.awake && want !== Boolean(this.awakeOn)) { this.awakeOn = want; this.dirty = true; try { this.awake(want); } catch (e) { noted('loops awake', e); } }
    if (this.dirty) this.save();
  }

  begin(l, st = this.status() ?? {}) {
    const t = this.now();
    const run = { n: (l.runs.at(-1)?.n ?? 0) + 1, startedAt: t, endedAt: null, ok: null, summary: null, needs: null, lines: 0 };
    l.current = run;
    l.state = 'running';
    l.go = false;
    l.ready = null;
    const note = loopNote(l, run.n, { now: t });
    l.carry = null; // told once, in this note
    this.line(l, run, 'user', l.message);
    this.line(l, run, 'loopnote', note);
    let prompt = `${l.message}\n\n${note}`;
    const told = Boolean(l.note);
    if (l.note) {
      this.line(l, run, 'you', l.note);
      prompt = `${l.message}\n\n(A note from the user for this run: ${l.note})\n\n${note}`;
      l.note = null;
      if (l.lastNote && !l.lastNote.read) l.lastNote.read = { start: run.n };
    }
    this.say(l, 'start', `run ${run.n}`, { n: run.n });
    // The factory's check goes with the last look (what changed is worked out from it) and what you pressed on the card.
    const check = !l.check ? null : l.check.factory ? { factory: l.check.factory, prev: l.factory?.look ?? null, direct: l.direct ?? null, told } : { ...l.check, after: Boolean(l.until) };
    l.direct = null;
    run.once = l.once ?? [];
    l.once = [];
    l.quiet = false;
    let h;
    try { h = this.start({ folder: l.folder, prompt, mode: l.mode, url: st.url ?? null, slots: st.slots ?? 1, local: Boolean(st.local), flows: st.flows, allow: l.allowed, once: run.once, effort: l.effort ?? null, agents: l.agents ?? null, server: l.server ?? null, helpersFirst: rulesNow()['first.loopsCodeOnly'] ? codeJob(l) : true, conn: { ...CONNECTORS, ...l.conn }, owner: this.pid, steps: l.steps, rewind: l.session ?? sessionOf(this.pid, l.id), check, confirm: l.kind === 'debug' && !l.check, testsFirst: !(l.runs.at(-1)?.failing != null), unattended: Boolean(l.unattended), allows: l.allows ?? [] }); }
    catch (e) { this.finish(l, run, { reason: 'error', final: `The run could not start: ${e.message}` }); return; }
    this.handles.set(l.id, h);
    h.on((ev) => this.onEvent(l, run, ev));
    this.changed();
  }

  onEvent(l, run, ev) {
    if (this.closed) return;
    // The last word of a run that was stopped: its copy for undo, and a start over that waited for it.
    if (l.current !== run) { if (ev.t === 'end') this.lateEnd(l, run, ev); return; }
    if (ev.t === 'tool') { run.took = (run.took ?? 0) + 1; run.step = `${ev.label} ${String(ev.arg ?? '').split('\n')[0]}`.trim().slice(0, 90); const failed = ev.test && ev.failed !== undefined ? Boolean(ev.failed) : Boolean(ev.error); this.line(l, run, failed ? 'fail' : 'tool', `${ev.label}(${ev.arg ?? ''})`, { test: Boolean(ev.test), ...(ev.out?.length ? { out: ev.out } : {}) }); if (ev.test && ev.failed !== undefined) run.tests = { ok: !failed }; run.running = null; run.live = null; }
    // What it does now, for the loop's chat (24 Dec 2026, the owner: "show what the model is doing"): the step under way, and its
    // last words of thinking or of its answer as they come (loop-run.mjs). Held with the run only; a thought, once over, is a line.
    else if (ev.t === 'running') { run.running = { label: String(ev.label ?? ''), arg: String(ev.arg ?? ''), at: this.now() }; run.live = null; } // a step begun: its reply is over
    else if (ev.t === 'live') { const what = ev.what === 'writing' ? 'writing' : 'thinking'; run.live = { what, text: String(ev.text ?? '').slice(-1600), since: run.live?.what === what ? run.live.since : this.now(), at: this.now() }; }
    else if (ev.t === 'thought') { if (String(ev.text ?? '').trim()) this.line(l, run, 'think', String(ev.text).slice(-2400), { secs: Number(ev.secs) || 0 }); if (run.live?.what === 'thinking') run.live = null; }
    else if (ev.t === 'note') this.line(l, run, 'note', ev.text);
    // A note you typed reached the model with a step's result (loop-run.mjs heard).
    else if (ev.t === 'heard') {
      this.line(l, run, 'heard', ev.text, { after: ev.after ?? null });
      this.say(l, 'heard', ev.after ? `read your note after ${ev.after}` : 'read your note');
      if (l.lastNote && !l.lastNote.read) l.lastNote.read = { after: ev.after ?? null, n: run.n };
    }
    else if (ev.t === 'text') { this.line(l, run, 'text', ev.text); if (run.live?.what === 'writing') run.live = null; }
    // The model as it works (its state, speed, memory in use) and each of its sub agents, as the run says them (loop-run.mjs watch).
    else if (ev.t === 'model') { const { t: _, ...now } = ev; run.model = { ...(run.model ?? {}), ...now }; }
    else if (ev.t === 'helper') {
      const { t: _, ...h } = ev, list = run.helpers ?? [], at = list.findIndex((x) => x.id === h.id);
      run.helpers = at < 0 ? [...list, h].slice(-24) : list.map((x, i) => (i === at ? { ...x, ...h } : x));
    }
    // The page check (cli.jsx): before the run, and for a loop that fixes until done, again after it.
    else if (ev.t === 'page') {
      run.page = { ...(run.page ?? {}), [ev.when === 'after' ? 'left' : 'found']: ev.skipped ? null : ev.count };
      this.line(l, run, 'page', pageWords(ev));
    }
    // The look at the Code Factory (cli.jsx, factory-look.mjs): the card's numbers, and what changed since the last look.
    else if (ev.t === 'factory') this.looked(l, run, ev);
    // A fixing loop's run said LOOP DONE: the app's own run of the tests (loop-run.mjs confirmDone).
    else if (ev.t === 'confirm') {
      if (ev.when === 'after') run.confirm = { command: ev.command ?? null, ok: Boolean(ev.ok), failed: ev.failed ?? null, failing: ev.failing ?? [], timedOut: Boolean(ev.timedOut), skipped: ev.skipped ?? null };
      this.line(l, run, 'check', confirmWords(ev));
    }
    else if (ev.t === 'ask') {
      run.needs = { id: ev.id, kind: ev.kind, name: ev.name, text: ev.text, options: ev.options ?? [], always: ev.always ?? null, sig: ev.sig ?? null, since: this.now(), ...(ev.auto ? { auto: String(ev.auto) } : {}) };
      run.live = null; // it waits for you: the reply that asked is over
      l.state = 'needs';
      this.line(l, run, 'ask', ev.text);
      this.say(l, 'ask', ev.text);
      // Skipped at once: its questions do not wait, the same one was skipped before, or it is Auto's check that asks (ev.auto, its
      // reason): in a loop that check never asks you, unless you set the loop to wait for you.
      const w = waitOf(l);
      if (w === 0 || (w != null && (ev.auto || l.skips.some((s) => s.key === (ev.sig ?? ev.text))))) this.skip(l);
    } else if (ev.t === 'end') { this.finish(l, run, ev); return; }
    this.changed();
  }

  // One look at the factory, kept with the loop: { look, at, error, log: [{ at, n, text, kind }], did }.
  looked(l, run, ev) {
    if (ev.when === 'start') { run.step = 'Reading the factory'; return; }
    const t = this.now();
    const f = l.factory ?? { look: null, log: [] };
    const log = [...f.log];
    if (ev.did) {
      log.push({ at: t, n: ev.did.n ?? null, text: ev.did.card, kind: ev.did.ok ? '' : 'bad' });
      // What you pressed did not go through: that pull request waits for you again.
      if (!ev.did.ok) l.handled = l.handled.filter((k) => !k.startsWith(`${ev.did.n}:`));
    }
    if (ev.look) for (const s of ev.since ?? []) log.push({ at: t, ...s });
    l.factory = { look: ev.look ?? f.look, at: ev.look ? t : f.at ?? null, error: ev.error ?? null, first: f.first ?? t, log: log.slice(-12) };
    if (ev.look) { run.counts = ev.look.counts; run.watched = Boolean(ev.look.done); }
    run.step = 'Writing what changed';
    this.line(l, run, 'check', lookWords(ev));
  }

  finish(l, run, ev) {
    if (l.current !== run) return;
    this.handles.delete(l.id);
    const end = readEnding(ev.final);
    if (l.never && ['error', 'tokens'].includes(ev.reason) && !run.redo && !run.stopped && l.state !== 'stopped') { this.tryAgain(l, run, ev); return; }
    if (l.never) { l.trouble = null; l.saidDone = end.done ? run.n : null; end.done = false; }
    run.endedAt = this.now();
    // A run is ok (the app's blue) when it finished and the tests it ran last passed; a stop or a miss is red.
    const tests = ev.tests ?? run.tests ?? null;
    run.ok = ev.reason === 'done' && (tests ? tests.ok : true);
    // It said LOOP DONE and the app's own run of the tests did not pass: not done, and the next run is told.
    const c = run.confirm;
    const unconfirmed = ev.reason === 'done' && end.done && c && !c.skipped && !c.ok ? { command: c.command, failed: c.failed, failing: c.failing, timedOut: c.timedOut } : null;
    run.summary = run.redo ? 'stopped to start over' : run.long ? `ended: it took longer than ${everyWord(l.longest * 60)}` : run.stopped ? 'stopped by you' : unconfirmed ? unconfirmedWords(unconfirmed) : summaryOf(end.said, ev.reason);
    run.said = end.said.slice(0, 600);
    run.needs = null;
    // A note that came as the answer was given is the run's next message (loop-run.mjs more): read, with no step after it.
    if (l.lastNote && !l.lastNote.read && l.lastNote.n === run.n && !run.redo && !run.stopped) l.lastNote.read = { late: true, n: run.n };
    const usd = Number(ev.usd) || 0;
    l.spent = (l.spent ?? 0) + usd;
    if (!run.redo) l.counted = (l.counted ?? 0) + 1;
    l.runs.push({ n: run.n, startedAt: run.startedAt, endedAt: run.endedAt, ok: run.ok, summary: run.summary, said: run.said, lines: run.lines, reason: ev.reason, tested: Boolean(tests), failing: Number.isFinite(tests?.count) ? tests.count : null, page: run.page ?? null, usd, point: ev.point ?? null, until: ev.until ?? ev.point ?? null, files: ev.files ?? [], redo: run.redo ?? null, unconfirmed, ...(run.counts ? { counts: run.counts } : {}), ...(run.helpers?.length ? { helpers: run.helpers.map((h) => ({ id: h.id, task: h.task, kind: h.kind, steps: h.steps, secs: h.secs ?? null, done: true, reason: h.done ? h.reason ?? 'done' : 'stopped' })) } : {}) });
    // The last 60 runs: an older one's steps go with it, or a loop on set days would keep a file a run for ever.
    if (l.runs.length > 60) { const old = l.runs.shift(); try { rmSync(runFile(this.home, this.pid, l.id, old.n), { force: true }); } catch {} }
    l.current = null;
    this.say(l, 'end', run.summary, { ok: run.ok, n: run.n, ms: run.endedAt - run.startedAt });
    if (l.state === 'stopped') { this.changed(); return; }
    // Stopped to start over: it waits for the run's copy (lateEnd), puts its changes back if you said so, then runs again.
    if (run.redo) { l.state = 'redoing'; this.redoWait(l, l.runs.at(-1)); this.changed(); return; }
    // A goal's steps it says it finished, ticked (you can untick one).
    if (ev.reason === 'done' && end.steps && l.marks) l.marks = l.marks.map((m, i) => (end.steps.includes(i + 1) ? { ...m, done: true } : m));
    // The job is done: the run said so, or a debugging loop's tests pass.
    // A loop on the factory is done when the factory says so, whatever the run wrote.
    if (l.check?.factory) { if (run.watched) { this.end(l, 'done', l.factory?.look?.goal === 'shipped' ? 'everything it watched is shipped' : 'everything it watched is Ready'); return; } end.done = false; }
    const checked = c && !c.skipped && c.ok ? ` and ${c.command} passes` : '';
    if (ev.reason === 'done' && ((end.done && !unconfirmed) || (l.until && l.kind === 'debug' && tests?.ok && !l.check))) { this.end(l, 'done', end.done ? `the run said its job is done${checked}` : `the tests pass after ${run.n} run${run.n === 1 ? '' : 's'}`); return; }
    const limit = limitWhy(l, this.now());
    if (limit) { this.end(l, 'done', limit); return; }
    l.gap = end.nextSecs;
    // A button pressed on the factory's card during the run: the next one does it, right away.
    const now = l.direct && l.again;
    l.again = false;
    l.nextAt = now ? run.endedAt + 500 : this.nextFrom(l, l.sched ? run.startedAt : run.endedAt, end.nextSecs);
    // Right after the last one, but not in circles: a run that answered at once and took no step had nothing to do.
    if (l.every === 0 && !now && !run.stopped && !run.took && run.endedAt - run.startedAt < QUIET_MS) { l.quiet = true; l.nextAt = run.endedAt + IDLE_SECS * 1000; }
    // Not getting closer: it waits for you rather than trying the same thing again.
    const stuck = l.never ? null : stuckWhy(l);
    if (stuck) { l.pauseAfter = false; l.state = 'paused'; l.stuck = stuck; this.say(l, 'stuck', stuck); }
    else if (l.pauseAfter) { l.pauseAfter = false; l.state = 'paused'; this.say(l, 'state', 'paused'); }
    else l.state = 'waiting';
    if (l.undoNext != null && l.state === 'waiting') this.putBackNow(l);
    this.changed();
  }
  // A run of a loop that never stops did not reach the model, or fell over: no run of its count, and the next try waits longer each time.
  tryAgain(l, run, ev) {
    const tries = (l.trouble?.tries ?? 0) + 1, t = this.now(), wait = BACK_OFF[Math.min(tries, BACK_OFF.length) - 1];
    l.trouble = { since: l.trouble?.since ?? run.startedAt, tries, tokens: ev.reason === 'tokens', why: String(ev.final ?? '').slice(0, 200) };
    l.once = [...new Set([...(run.once ?? []), ...l.once])]; // what you allowed once is still to be used
    if (run.took) l.carry = carryOf(this.home, this.pid, l.id, run.n, ev.reason === 'tokens' ? 'it ran out of tokens' : 'the model stopped answering');
    l.current = null;
    l.nextAt = t + wait * 1000;
    if (l.pauseAfter) { l.pauseAfter = false; l.state = 'paused'; } else if (l.state !== 'stopped') l.state = 'waiting';
    this.say(l, 'state', `could not run: tries again in ${wait} s`);
    this.changed();
  }
  // Nobody answered: the step is refused so the run goes on without it, and what it asked is kept for you (allowSkip, leaveSkip).
  skip(l) {
    const n = l.current.needs, key = n.sig ?? n.text, was = l.skips.find((s) => s.key === key), w = waitOf(l);
    if (was) Object.assign(was, { times: was.times + 1, at: this.now(), n: l.current.n });
    else l.skips = [...l.skips, { key, text: n.text, kind: n.kind, always: n.always ?? null, sig: n.sig ?? null, at: this.now(), n: l.current.n, times: 1, ...(n.auto ? { why: n.auto } : {}) }].slice(-20);
    this.answer(l.id, 'no', null, { said: n.auto ? `Skipped: Auto's check was not sure (${n.auto})` : was ? 'Skipped, as before: nobody has answered it yet' : w ? `Skipped: nobody answered in ${w} minute${w === 1 ? '' : 's'}` : 'Skipped: its questions do not wait', words: n.auto ? NOT_SURE(n.auto) : NOBODY });
  }
  allowSkip(id, key) {
    const l = this.loop(id), s = l?.skips?.find((x) => x.key === key);
    if (!s) return { error: 'That one is not waiting any more' };
    l.skips = l.skips.filter((x) => x !== s);
    if (s.sig) (s.always ? l.allowed : (l.once ??= [])).push(s.sig);
    this.changed();
    return { text: s.always ? `${l.name} may do that from now on` : `${l.name} may do that once, in its next run` };
  }
  leaveSkip(id, key) {
    const l = this.loop(id);
    if (!l?.skips?.some((x) => x.key === key)) return { error: 'That one is not waiting any more' };
    l.skips = l.skips.filter((x) => x.key !== key);
    this.changed();
    return { text: 'Off the list: it asks again if it needs it' };
  }
  // A skipped question answered later, in words: its next step, or its next run, has them.
  answerSkip(id, key, text) {
    const l = this.loop(id), s = l?.skips?.find((x) => x.key === key), words = String(text ?? '').trim();
    if (!s) return { error: 'That one is not waiting any more' };
    if (!words) return { error: 'Type an answer first' };
    l.skips = l.skips.filter((x) => x !== s);
    return { text: this.steer(id, `You asked: ${s.text} The answer: ${words}`) ?? 'Sent' };
  }
  // The run under way ended now, and the next one due at once: "Next run now", or one that took longer than it may (long).
  cut(id, { long = false } = {}) {
    const l = this.loop(id), run = l?.current;
    if (!run || ['done', 'stopped', 'redoing'].includes(l.state)) return false;
    run.stopped = true;
    run.long = long;
    if (long) l.carry = carryOf(this.home, this.pid, l.id, run.n, `it ran longer than ${everyWord(l.longest * 60)}, its limit`);
    this.line(l, run, 'note', long ? `Ended: it took longer than ${everyWord(l.longest * 60)}.` : 'Ended by you: the next run starts.');
    this.handles.get(id)?.kill({ wait: true });
    this.finish(l, run, { reason: long ? 'long' : 'interrupted', final: '' });
    if (l.state === 'waiting' && !l.sched && (!long || l.every === 0)) l.nextAt = this.now() + 500;
    this.changed();
    return true;
  }
  // The run under way held between two of its steps, with its sub agents, and let go on from there. Its time while held is not its own.
  hold(id, on = true) {
    const l = this.loop(id), run = l?.current;
    if (!run || Boolean(run.held) === Boolean(on)) return false;
    if (on) run.held = this.now(); else { run.waited = (run.waited ?? 0) + this.now() - run.held; run.held = null; }
    this.handles.get(id)?.send({ t: 'hold', on: Boolean(on) });
    this.line(l, run, 'note', on ? 'Paused by you, between two steps.' : 'Going on from where it was.');
    this.say(l, 'state', on ? 'paused in the middle of its run' : 'going on');
    this.changed();
    return true;
  }
  // One of its Allows taken off (27 Dec 2026, the Loops page's ×): from its next run, that command asks again.
  unallow(id, word) {
    const l = this.loop(id);
    if (!(l?.allows ?? []).includes(word)) return { error: 'That is not on its list any more' };
    l.allows = l.allows.filter((x) => x !== word);
    this.changed();
    return { text: `${l.name} asks before that again, from its next run` };
  }
  // Something you had allowed it for good, taken back: the run under way asks again too.
  disallow(id, sig) {
    const l = this.loop(id);
    if (!l?.allowed.includes(sig)) return { error: 'That is not on its list any more' };
    l.allowed = l.allowed.filter((x) => x !== sig);
    if (l.current) this.handles.get(id)?.send({ t: 'set', disallow: sig });
    this.changed();
    return { text: `${l.name} asks before that again` };
  }
  // One setting of a loop changed while it goes (the Loops page's live controls). Its mode, thinking and sub agents reach the run under
  // way too, from its next step; the others are the loop's own and count at once. Answers what to say back.
  set(id, k, v) {
    const l = this.loop(id);
    if (!l || ['done', 'stopped'].includes(l.state)) return { error: l ? `${l.name} has ended: Edit starts it again with new rules` : 'No such loop here' };
    const send = (o) => { if (l.current) this.handles.get(id)?.send({ t: 'set', ...o }); };
    if (k === 'every') {
      const e = readEvery(v, { kind: l.kind });
      if (e.error) return e;
      return this.edit(id, { every: e.every, until: e.until, ...(e.sched ? { sched: e.sched } : {}) });
    }
    if (k === 'never') { const on = v === true || v === 'on'; if (on && l.until) return { error: 'It runs until its job is done: pick another pace first' }; const e = this.edit(id, { never: on }); return e.error ? e : { text: `${l.name} ${on ? 'never stops: only you end it, or a limit you typed' : 'stops after 24 hours, or when its job is done'}` }; }
    // its limits (none: '' or 'none'), whether each run waits for your go, which goes first, and what its runs may use
    const limit = { runs: [readRuns, 'maxRuns'], cap: [readCap, 'usdCap'], stopAt: [(x) => readStopAt(x, this.now()), 'stopAt'], steps: [readSteps, 'steps'] }[k];
    if (limit) {
      const r = limit[0](v);
      if (r.error) return r;
      const e = this.edit(id, { [limit[1]]: r[limit[1]] });
      if (k === 'steps') send({ steps: r.steps });
      const has = l[limit[1]], words = { runs: has ? `it ends after ${has} runs` : 'as many runs as it likes', cap: has ? `it ends at $${Number(has).toFixed(2)}` : 'no dollar limit', stopAt: has ? 'it ends at the time you gave' : 'no end time', steps: `${has ? `${has} steps a run at most` : 'as many steps as it needs'}${l.current ? ', from its next step' : ''}` }[k];
      return e.error ? e : { text: `${l.name}: ${words}` };
    }
    if (k === 'askFirst') { this.edit(id, { askFirst: v === true || v === 'on' }); return { text: `${l.name}: ${l.askFirst ? 'each run waits for your go' : 'its runs start by themselves'}` }; }
    if (k === 'priority') { if (!PRIORITIES.includes(v)) return { error: 'low, normal or high' }; l.priority = v; this.changed(); return { text: `${l.name}: ${v === 'high' ? 'goes first' : v === 'low' ? 'goes last' : 'takes its turn'} when several are due` }; }
    if (k in CONNECTORS) {
      const on = v === true || v === 'on';
      l.conn = { ...(l.conn ?? {}), [k]: on };
      send({ conn: { [k]: on } });
      this.say(l, 'state', `${k}: ${on ? 'on' : 'off'}`);
      this.changed();
      return { text: `${l.name}: ${{ web: 'web search', browser: 'the browser', screen: 'your screen' }[k]} is ${on ? 'on' : 'off'}${l.current ? ' from its next step' : ''}` };
    }
    if (k === 'mode') { if (!LOOP_MODES.includes(v)) return { error: 'No such mode' }; l.mode = v; send({ mode: v }); }
    else if (OWN_KEYS.includes(k)) {
      const x = readOwn(k, v);
      if (x === undefined) return { error: 'That is not one of its choices' };
      l[k] = x;
      if (k === 'effort' || k === 'agents' || k === 'server') send({ [k]: x }); // the run under way takes these from its next step
      // a shorter wait counts for the question that waits now
    } else return { error: 'Not a setting of a loop' };
    this.say(l, 'state', `${k}: ${v}`);
    this.changed();
    // (sub agents switched on for a run that began without them: its tools were set as it began, so the next run has them)
    const live = l.current && ['mode', 'effort', 'agents', 'server'].includes(k), next = k === 'agents' && l[k] !== false && l.current?.model?.agents === false;
    if (k === 'server') return { text: `${l.name}: ${l.server ? `asks for ${serverName(l.server)} first, and takes any server when it is not free` : 'takes whichever server is free (Auto)'}${live ? ', from its next step' : ''}` };
    return { text: `${l.name}: ${next ? 'from its next run' : live ? 'from its next step' : 'saved'}` };
  }
  end(l, state, why) { l.state = state; l.doneWhy = why; l.queued = false; l.stuck = null; l.ready = null; l.go = false; this.say(l, 'state', state === 'done' ? `the loop ends: ${why}` : why); this.changed(); }

  // ---- what you can do to a loop (the board's keys, /loop in the window) ----
  answer(id, choice, text = null, { said: as = null, words = null } = {}) {
    const l = this.loop(id);
    const n = l?.current?.needs;
    if (!n) return false;
    const h = this.handles.get(id);
    if (choice === 'always' && n.sig && !l.allowed.includes(n.sig)) l.allowed.push(n.sig);
    const said = as ? as : text != null ? String(text) : choice === 'always' ? `Yes, always${n.always ? ` (${n.always})` : ''}` : choice === 'yes' ? 'Yes' : 'No';
    this.line(l, l.current, 'answer', said);
    if (!as) l.talk = [...(l.talk ?? []), { at: this.now(), text: said, to: n.text, n: l.current.n }].slice(-40);
    this.say(l, 'answer', said);
    l.current.waited = (l.current.waited ?? 0) + this.now() - n.since; // a run's time is its own, not your answer's
    l.current.needs = null;
    l.state = 'running';
    h?.send({ t: 'answer', id: n.id, choice, ...(text ?? words) != null ? { text: String(text ?? words) } : {} });
    this.changed();
    return true;
  }
  // A note to a loop: its run reads it with its next step's result (loop-run.mjs); between runs, the next run starts with it.
  // keep: it holds for every run from now on (standing), until you take it off; else it counts once.
  steer(id, text, { keep = false } = {}) {
    const l = this.loop(id);
    const note = String(text ?? '').trim();
    if (!l || !note) return null;
    this.say(l, 'you', note);
    l.talk = [...(l.talk ?? []), { at: this.now(), text: note, n: l.current?.n ?? null, ...(keep ? { keep: true } : {}) }].slice(-40);
    if (keep) {
      l.standing = [...(l.standing ?? []).filter((s) => s.text !== note), { id: `${this.now()}-${(l.standing?.length ?? 0) + 1}`, text: note.slice(0, 600), at: this.now() }].slice(-12);
      if (!l.current && !['done', 'stopped'].includes(l.state) && !l.stuck) { this.changed(); return `${l.name}: every run from now on`; }
    }
    // The last note, for the board: sent, then read after a step or at the start of a run.
    l.lastNote = { text: note, at: this.now(), n: l.current?.n ?? null, read: null };
    // A loop that ended starts again with the note (its rules as they were, its counts from nothing).
    if (['done', 'stopped'].includes(l.state)) {
      this.edit(id, {}, { again: true });
      l.note = note;
      this.changed();
      return `${l.name} starts again, with your note`;
    }
    if (l.current) {
      this.line(l, l.current, 'you', note);
      this.handles.get(id)?.send({ t: 'note', text: keep ? `${note} (for this run and every one after it)` : note });
      this.changed();
      return `Sent to ${l.name}: it reads it at its next step${keep ? ', and every run after it does too' : ''}`;
    }
    l.note = l.note ? `${l.note}\n${note}` : note;
    // A loop that waits because it was stuck runs again now, with your note.
    if (l.stuck) { l.stuck = null; l.state = 'waiting'; l.nextAt = this.now(); this.changed(); return `${l.name} runs again now, with your note`; }
    this.changed();
    return `${l.name} starts its next run with your note`;
  }
  // The factory card's buttons (21 Dec 2026, the owner: "tell me and i can direct it to fix it"): what is 'fix' (hearth's own
  // fixer gets that pull request, with what failed), 'rerun' (its checks once more), 'leave' (nothing, until its next commit) or
  // 'words' (yours, for the next run to do). fix and rerun are done by the app at the start of a run, now or right after this one.
  direct(id, { what, n = null, text = '' } = {}) {
    const l = this.loop(id);
    if (!l?.check?.factory) return { error: 'That loop does not watch the factory' };
    const p = (l.factory?.look?.prs ?? []).find((x) => x.n === Number(n)) ?? null;
    const handled = () => { if (p) l.handled = [...l.handled.filter((k) => !k.startsWith(`${p.n}:`)), redKey(p)]; };
    if (what === 'words') {
      const words = String(text ?? '').trim();
      if (!words) return { error: 'Type what to do first' };
      const said = this.steer(id, p ? `About #${p.n}: ${words}` : words);
      handled();
      if (!l.current) this.runNow(id);
      this.changed();
      return { text: said ? `${l.name}: doing that now` : 'Not sent' };
    }
    if (['done', 'stopped'].includes(l.state)) return { error: `${l.name} has ended: Start again brings it back` };
    if (!p || p.state !== 'failed') return { error: `#${n} has not failed at the last look: nothing to do` };
    if (what === 'leave') { handled(); this.say(l, 'state', `#${p.n} left as it is`); this.changed(); return { text: `#${p.n} left as it is, until its next commit` }; }
    if (what !== 'fix' && what !== 'rerun') return { error: 'Not something this card does' };
    if (l.direct) return { error: `#${l.direct.n} goes first: press again after the next look` };
    l.direct = { what, n: p.n, ...(what === 'fix' && p.fail ? { about: [`${p.fail.check ?? 'a check'} failed`, p.fail.test, p.fail.file, p.fail.line].filter(Boolean).join(' · ') } : {}) };
    handled();
    this.say(l, 'you', what === 'fix' ? `fix #${p.n}` : `run #${p.n}'s checks again`);
    if (l.current) l.again = true; else this.runNow(id);
    this.changed();
    return { text: what === 'fix' ? `Sending #${p.n} to hearth to fix` : `Asking for #${p.n}'s checks to run again` };
  }
  // An ended loop taken off the list.
  clear(id) {
    const l = this.loop(id);
    if (!l || !['done', 'stopped'].includes(l.state)) return false;
    this.loops = this.loops.filter((x) => x !== l);
    this.changed();
    return true;
  }
  // What was typed in the board's chat box: /loop makes a loop, an open question gets it as its
  // answer, anything else is a note to the picked loop. Answers a line to show.
  typed(text, selId, { mode = 'ask' } = {}) {
    const t = String(text ?? '').trim();
    if (!t) return null;
    const m = /^\/loops?\b\s*(.*)$/is.exec(t);
    if (m && isLoopCommand(m[1])) { const r = this.command(m[1]); return r.then ? r.then((u) => (u.error ? { text: u.error, warn: true } : u.text)) : r.error ? { text: r.error, warn: true } : r.text; }
    if (m) {
      const p = parseLoop(m[1]);
      if (p.error) return p.error;
      const l = this.add(p, { mode: this.status()?.mode ?? mode });
      return { made: l.id, text: `Loop ${l.id} started: ${describe(l, this.now())}${p.note}` };
    }
    if (t.startsWith('/')) return 'Only /loop is a command here. Anything else is a note to the picked loop.';
    const l = this.loop(selId);
    if (l?.current?.needs?.kind === 'question') { this.answer(l.id, 'yes', t); return `Answered ${l.name}`; }
    return this.steer(selId, t);
  }
  runNow(id) {
    const l = this.loop(id);
    if (!l || l.current || ['done', 'stopped'].includes(l.state)) return false;
    if (l.state === 'paused') l.state = 'waiting';
    l.stuck = null;
    l.nextAt = this.now();
    this.changed();
    this.tick();
    return true;
  }
  pause(id) {
    const l = this.loop(id);
    if (!l || ['done', 'stopped'].includes(l.state)) return false;
    if (l.state === 'paused' || l.pauseAfter) { l.pauseAfter = false; l.stuck = null; if (l.state === 'paused') { l.state = 'waiting'; l.nextAt = l.sched ? this.nextFrom(l, this.now()) : Math.max(l.nextAt, this.now() + 1000); } this.say(l, 'state', 'going again'); }
    else if (!l.current) { l.state = 'paused'; this.say(l, 'state', 'paused'); }
    else { l.pauseAfter = true; this.say(l, 'state', 'pauses after this run'); }
    this.changed();
    return true;
  }
  stop(id) {
    const l = this.loop(id);
    if (!l || ['done', 'stopped'].includes(l.state)) return false;
    const run = l.current;
    l.state = 'stopped';
    l.doneWhy = 'stopped by you';
    l.queued = false;
    l.stuck = null;
    l.ready = null;
    this.say(l, 'state', 'stopped by you');
    if (run) { run.stopped = true; this.line(l, run, 'note', 'Stopped by you.'); this.handles.get(id)?.kill({ wait: true }); this.finish(l, run, { reason: 'interrupted', final: '' }); }
    this.changed();
    return true;
  }
  setEvery(id, secs) {
    const l = this.loop(id);
    if (!l || l.until || ['done', 'stopped'].includes(l.state)) return false;
    l.every = Math.max(minSecs(), Math.round(secs));
    l.sched = null;
    l.endsAt ??= this.endFrom(l, this.now());
    if (!l.current) l.nextAt = Math.max(this.now() + 1000, (l.runs.at(-1)?.endedAt ?? this.now()) + l.every * 1000);
    this.changed();
    return true;
  }

  // Ask first: y on the board lets the waiting run start; n leaves this one out (a loop with no
  // time of its own, or one that runs until done, pauses instead).
  go(id) {
    const l = this.loop(id);
    if (!l?.ready) return false;
    l.ready = null;
    l.go = true;
    l.nextAt = Math.min(l.nextAt, this.now());
    this.say(l, 'state', 'you said go');
    this.changed();
    this.tick();
    return true;
  }
  notNow(id) {
    const l = this.loop(id);
    if (!l?.ready) return false;
    const n = l.ready.n;
    l.ready = null;
    if (l.every || l.sched) { l.nextAt = this.nextFrom(l, this.now()); this.say(l, 'state', `run ${n} left out: the next one ${l.sched ? whenShort(l.nextAt, this.now()) : `in ${everyWord(l.every)}`}`); }
    else { l.state = 'paused'; this.say(l, 'state', `run ${n} left out: paused`); }
    this.changed();
    return true;
  }

  // The form (e on the board) or /loop <n> <rule>: new rules for a loop. again: a loop that ended
  // starts again with them (its runs so far stay; its run count and spending start from nothing).
  edit(id, rules, { again = false, named = false } = {}) {
    const l = this.loop(id);
    if (!l) return { error: 'No such loop here' };
    const ended = ['done', 'stopped'].includes(l.state);
    if (ended && !again) return { error: `${l.name} has ended: save it with "start again"` };
    const pace = () => JSON.stringify([l.every ?? null, Boolean(l.until), l.sched ?? null, Boolean(l.never)]), was = pace();
    // Its name stays unless its message changed, or you typed one (named).
    if (rules.name && (named || ('message' in rules && rules.message !== l.message))) l.name = rules.name;
    for (const k of ['message', 'kind', 'every', 'until', 'maxRuns', 'stopAt', 'usdCap', 'steps', 'mode', 'askFirst', 'unattended', 'allows', 'check', 'card', 'marks', 'priority']) if (k in rules) l[k] = rules[k];
    // How it works, and whether it never stops: only what these rules say (the board's own steps and /loop <n> name neither).
    for (const k of OWN_KEYS) if (k in rules) l[k] = rules[k];
    if ('never' in rules && Boolean(rules.never) !== Boolean(l.never)) { l.never = Boolean(rules.never); if (!('longest' in rules)) l.longest = l.never ? l.longest ?? NEVER_LONGEST : null; }
    if (l.until) l.never = false; // until its job is done is an end
    // A new pace takes the old one's place, whichever kind each is.
    if ('every' in rules || 'until' in rules) l.sched = rules.sched ?? null;
    const t = this.now();
    if (ended) {
      Object.assign(l, { state: 'waiting', nextAt: l.sched ? this.nextFrom(l, t) : t + 1000, endsAt: this.endFrom(l, t), doneWhy: null, counted: 0, spent: 0, stuck: null, ready: null, go: false, pauseAfter: false });
      this.say(l, 'state', 'started again');
    } else {
      if (!l.askFirst) l.ready = null;
      // A new pace counts from the last run's end; set days, from now.
      if (was !== pace()) {
        if (!l.current) l.nextAt = l.sched ? this.nextFrom(l, t) : Math.max(t + 1000, this.nextFrom(l, l.runs.at(-1)?.endedAt ?? t, l.gap));
        l.endsAt = longLived(l) ? null : l.endsAt ?? this.endFrom(l, t);
      }
      this.say(l, 'state', 'its rules changed');
    }
    this.changed();
    return { text: `${l.name}: ${ended ? 'starts again' : 'saved'} · ${describe(l, t)}` };
  }

  // Stop the run under way and start it over with your note (^X on the board). putBack: what it
  // changed goes back first (undo), else the new run starts from where it left the files.
  // Between runs: the last run's changes go back if you said so, and a run starts now with the note.
  redo(id, note, { putBack = true } = {}) {
    const l = this.loop(id);
    const text = String(note ?? '').trim();
    if (!l || ['done', 'stopped'].includes(l.state)) return { error: l ? `${l.name} has ended` : 'No such loop here' };
    if (l.state === 'redoing') return { error: `${l.name} is already starting over` };
    this.say(l, 'you', text ? `start over: ${text}` : 'start over');
    if (text) l.lastNote = { text, at: this.now(), n: null, read: null };
    const run = l.current;
    if (run) {
      run.redo = { note: text || null, putBack: Boolean(putBack) };
      this.line(l, run, 'note', putBack ? 'Stopped by you, to start over; its changes go back.' : 'Stopped by you, to start over from here.');
      this.handles.get(id)?.kill({ wait: true });
      this.finish(l, run, { reason: 'interrupted', final: '' });
      return { text: `${l.name}: stopping run ${run.n} to start over${putBack ? ', its changes put back first' : ''}` };
    }
    const last = [...l.runs].reverse().find((r) => !r.undone);
    l.state = 'redoing';
    l.stuck = null;
    l.ready = null;
    this.redoNext(l, { note: text || null, putBack: Boolean(putBack) && Boolean(last) }, last);
    this.changed();
    return { text: `${l.name}: starting over now${putBack && last ? `, run ${last.n}'s changes put back first` : ''}` };
  }
  // A run stopped to start over: wait (10 s at most) for its last word, which carries its copy.
  redoWait(l, rec) {
    rec.waiting = true;
    setTimeout(() => { if (rec.waiting) { rec.waiting = false; this.redoNext(l, rec.redo, null, 'the run ended before its copy was kept: its changes stay'); } }, 10_000).unref?.();
  }
  lateEnd(l, run, ev) {
    const rec = l.runs.find((r) => r.n === run.n);
    if (!rec) return;
    if (ev.point != null && rec.point == null) { rec.point = ev.point; rec.until = ev.until ?? ev.point; rec.files = ev.files ?? []; }
    if (ev.usd) { rec.usd = (rec.usd ?? 0) + Number(ev.usd); l.spent = (l.spent ?? 0) + Number(ev.usd); }
    if (rec.waiting) { rec.waiting = false; this.redoNext(l, rec.redo, rec); }
    this.changed();
  }
  async redoNext(l, redo, rec, why = null) {
    let said = why;
    if (redo?.putBack && rec && rec.point != null && !rec.undone) { const r = await this.undo(l.id, rec.n, { during: true }); said = r.error ?? r.text; }
    if (this.closed || l.state !== 'redoing') return;
    if (said) this.say(l, 'undo', said);
    if (redo?.note) l.note = l.note ? `${l.note}\n${redo.note}` : redo.note;
    l.state = 'waiting';
    l.go = true; // starting over is your go
    l.nextAt = this.now();
    this.changed();
    this.tick();
  }

  // The same while a run is going (a loop that never stops always has one): as soon as that run has ended, before the next begins, which is
  // told of it.
  undoLater(id, n) {
    const l = this.loop(id), rec = l?.runs.find((r) => r.n === Number(n));
    if (!rec || rec.undone || rec.point == null) return { text: rec?.undone ? `Run ${n} was already put back` : `Run ${n} kept no copy to put back`, warn: true };
    l.undoNext = rec.n;
    this.changed();
    return `Run ${rec.n} is put back as soon as this run ends`;
  }
  async putBackNow(l) {
    const n = l.undoNext;
    Object.assign(l, { undoNext: null, state: 'redoing', puttingBack: n });
    const r = await this.undo(l.id, n, { during: true }).catch((e) => ({ error: e.message }));
    l.puttingBack = null;
    if (!r.error) l.note = `${l.note ? `${l.note}\n` : ''}The changes run ${n} made were put back by the user: do not make them again.`;
    this.say(l, 'undo', r.error ?? r.text);
    if (this.closed || l.state !== 'redoing') return;
    l.state = 'waiting';
    this.changed();
  }

  // Put back what run n changed (^B on the board, /loop <n> undo): the files its edits and commands
  // changed, from the copy kept before it ran (rewind.mjs, that run only). A file changed since (by
  // you, another run, another loop) is left alone and named.
  async undo(id, n = null, { during = false } = {}) {
    const l = this.loop(id);
    if (!l) return { error: 'No such loop here' };
    if (l.current && !during) return { error: `${l.name} is running: wait for run ${l.current.n} to end, or start it over (^X)` };
    const rec = n ? l.runs.find((r) => r.n === n) : [...l.runs].reverse().find((r) => r.point != null && !r.undone);
    if (!rec) return { error: n ? `${l.name} has no run ${n}` : `${l.name} has no run to put back` };
    if (rec.undone) return { error: `Run ${rec.n} was already put back` };
    if (rec.point == null) return { error: `Run ${rec.n} kept no copy to put back` };
    let r = null;
    try { const rw = await this.rewind(l.session ?? sessionOf(this.pid, l.id)); r = await rw.restore(rec.point, { until: rec.until ?? rec.point }); } catch (e) { return { error: `Run ${rec.n} could not be put back: ${e.message}` }; }
    if (!r) return { error: `Run ${rec.n}'s copy is gone` };
    rec.undone = { at: this.now(), put: r.put.map((f) => f.rel), skip: r.skip.map((f) => ({ rel: f.rel, why: f.why })), failed: r.failed.map((f) => ({ rel: f.rel, why: f.why })) };
    const names = (list) => (list.length <= 3 ? list.join(', ') : `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`);
    const text = r.put.length ? `Put back run ${rec.n}: ${names(r.put.map((f) => f.rel))}` : `Run ${rec.n} had nothing of its own to put back`;
    const left = [...r.skip, ...r.failed].map((f) => f.rel);
    const said = `${text}${left.length ? ` · left alone: ${names(left)} (changed since)` : ''}`;
    if (!during) this.say(l, 'undo', said);
    this.changed();
    return { text: said };
  }

  // /loop <n> <rule> (the window, and the board's chat box): one rule of loop n changed, or one thing
  // done to it. Answers { text } or { error }, or a promise of one (undo).
  command(text) {
    const c = loopCommand(text, { now: this.now() });
    if (c.error) return c;
    const l = this.loop(c.id);
    if (!l) return { error: `No loop ${c.id} here. /loop lists them.` };
    if (c.op === 'rule') {
      const ended = ['done', 'stopped'].includes(l.state);
      if (ended) return { error: `${l.name} has ended: /loop ${l.id} again starts it again` };
      if (c.rules.until && l.kind === 'test') return { error: 'Only a loop that fixes tests runs until done: give a time, or own pace' };
      if (c.rules.until && l.kind !== 'debug' && !l.maxRuns) c.rules.maxRuns = UNTIL_RUNS;
      const e = this.edit(l.id, c.rules);
      return e.error ? e : { text: `${e.text}${c.note ?? ''}` };
    }
    if (c.op === 'again') return this.edit(l.id, {}, { again: true });
    if (c.op === 'go') return this.go(l.id) ? { text: `${l.name}: run ${l.runs.length + 1} starts` } : { error: `${l.name} is not waiting for a go` };
    if (c.op === 'skip') return this.notNow(l.id) ? { text: `${l.name}: that run is left out` } : { error: `${l.name} is not waiting for a go` };
    if (c.op === 'undo') return this.undo(l.id, c.n ?? null);
    if (c.op === 'redo') return this.redo(l.id, c.text, { putBack: !c.keep });
    if (c.op === 'note') { const r = this.steer(l.id, c.text); return r ? { text: r } : { error: 'A note needs words' }; }
    if (c.op === 'stop') return this.stop(l.id) ? { text: `Stopped: ${l.name}` } : { error: `${l.name} has already ended` };
    if (c.op === 'pause') return this.pause(l.id) ? { text: `${l.name}: paused, or going again` } : { error: `${l.name} has ended` };
    if (c.op === 'run') return this.runNow(l.id) ? { text: `${l.name}: running now` } : { error: `${l.name} cannot run now` };
    return { error: 'Not a loop command' };
  }

  // ---- the board ----
  // One thing the board sent (a key, a typed line, the form): done here, and what to say back, or
  // a promise of it (undo). The board in another terminal sends it as a file (readCommands); the loop
  // screen in this window calls it directly.
  apply(c) {
    // The form or the setup: a new loop (add) or new rules (edit); both checked here again, as typed.
    if (c.op === 'add' || c.op === 'edit') {
      const read = rulesOf(c.fields ?? {}, { now: this.now() });
      if (read.error) return { text: read.error, warn: true };
      if (c.op === 'add') {
        // Its folder: this window's or one of the places offered (a path from the board is never taken as it is).
        const folder = c.fields?.folder ? this.placesNow().find((x) => x.path === c.fields.folder)?.path : this.folder;
        if (!folder) return { text: 'That folder is not one of the places offered here', warn: true };
        // Save and start: kept first, so a name already taken stops it before anything runs.
        const kept = c.save ? this.keep(c.save) : null;
        if (kept?.warn) return kept;
        // A project's loop you did not save: Start was your yes to that very file.
        if (c.trust) { const e = this.libraryNow().find((x) => x.file === c.trust && x.from === 'project'); if (e) { try { trustLoop(this.home, e.file, readFileSync(e.file, 'utf8')); this.libraryKept = null; } catch {} } }
        const l = this.add(read.rules, { mode: read.rules.mode, folder });
        const woke = c.wake && !this.status()?.on ? this.wakeUp() : null;
        return { made: l.id, text: `Loop ${l.id} started: ${describe(l, this.now())}${read.note}${kept ? ` · ${kept.text}` : ''}${woke ? ` · ${woke}` : ''}` };
      }
      const e = this.edit(c.id, read.rules, { again: Boolean(c.again), named: Boolean(c.named) });
      return e.error ? { text: e.error, warn: true } : `${e.text}${read.note}`;
    }
    if (c.op === 'save') return this.keep(c.save ?? {});
    if (c.op === 'remove') { const r = removeLoop(String(c.file ?? ''), { home: this.home, folders: this.placesNow() }); this.libraryKept = null; return r.error ? { text: r.error, warn: true } : { text: `Removed “${c.name ?? 'that loop'}”` }; }
    if (c.op === 'wake') return this.wakeUp() ?? { text: 'The model cannot be turned on from here: /start in the coding window', warn: true };
    if (c.op === 'undo' && c.later && this.loop(c.id)?.current) return this.undoLater(c.id, c.n);
    if (c.op === 'undo') return this.undo(c.id, c.n ?? null).then((u) => ({ text: u.error ?? u.text, warn: Boolean(u.error) }));
    if (c.op === 'redo') { const d = this.redo(c.id, c.text, { putBack: c.putBack !== false }); return d.error ? { text: d.error, warn: true } : d.text; }
    if (c.op === 'direct') { const d = this.direct(c.id, c); return d.error ? { text: d.error, warn: true } : d.text; }
    if (c.op === 'card') { const e = this.edit(c.id, { card: readCard(c.card) }); return e.error ? { text: e.error, warn: true } : 'Its card changed'; }
    // A goal's steps and priority (22 Dec 2026): ticked and set on the board, ended loops included — they are not its pace.
    if (c.op === 'marks') { const l = this.loop(c.id); if (!l) return { text: 'No such loop here', warn: true }; const marks = readMarks(c.marks); if (!marks) return { text: 'A step needs words', warn: true }; l.marks = marks; this.changed(); const left = marks.filter((m) => !m.done).length; return { text: `${l.name}: ${left ? `${left} step${left === 1 ? '' : 's'} left` : 'every step is done'}` }; }
    if (c.op === 'priority') { const l = this.loop(c.id); if (!l) return { text: 'No such loop here', warn: true }; const p = readPriority(c.priority); if (!p) return { text: `${l.name}: No such priority: low, normal or high`, warn: true }; l.priority = p; this.changed(); return { text: `${l.name}: ${p} priority` }; }
    if (c.op === 'note') return this.steer(c.id, c.text, { keep: Boolean(c.keep) }) ?? { text: 'Type something first', warn: true };
    if (c.op === 'standing-off') { const l = this.loop(c.id), was = l?.standing?.length ?? 0; if (l) l.standing = (l.standing ?? []).filter((s) => s.id !== c.key); this.changed(); return l && l.standing.length < was ? `${l.name}: that no longer holds` : { text: 'That is not on its list any more', warn: true }; }
    if (c.op === 'hold') return this.hold(c.id, c.on !== false) ? (c.on !== false ? 'Paused: it goes on from here when you say so' : 'Going on from where it was') : { text: 'No run is under way', warn: true };
    if (c.op === 'disallow') { const r = this.disallow(c.id, c.key); return r.error ? { text: r.error, warn: true } : r.text; }
    if (c.op === 'unallow') { const r = this.unallow(c.id, c.key); return r.error ? { text: r.error, warn: true } : r.text; }
    if (['skip-allow', 'skip-leave', 'skip-answer', 'set'].includes(c.op)) { const r = c.op === 'set' ? this.set(c.id, c.k, c.v) : c.op === 'skip-allow' ? this.allowSkip(c.id, c.key) : c.op === 'skip-answer' ? this.answerSkip(c.id, c.key, c.text) : this.leaveSkip(c.id, c.key); return r.error ? { text: r.error, warn: true } : r.text; }
    if (c.op === 'cut') return this.cut(c.id) ? 'The next run starts' : { text: 'No run is under way', warn: true };
    if (c.op === 'helper-stop') { const l = this.loop(c.id), h = l?.current?.helpers?.find((x) => x.id === c.helper && !x.done); if (!h) return { text: 'That sub-agent has ended', warn: true }; this.handles.get(c.id)?.send({ t: 'helper-stop', id: h.id }); return `Stopping ${h.task || 'that sub-agent'}`; }
    if (c.op === 'clear') return this.clear(c.id) ? 'Cleared' : { text: 'Only a loop that ended is cleared', warn: true };
    if (c.op === 'go') this.go(c.id);
    else if (c.op === 'skip') this.notNow(c.id);
    else if (c.op === 'answer') this.answer(c.id, c.choice, c.text ?? null);
    else if (c.op === 'typed') return this.typed(c.text, c.id);
    else if (c.op === 'run') this.runNow(c.id);
    else if (c.op === 'pause') this.pause(c.id);
    else if (c.op === 'stop') this.stop(c.id);
    else if (c.op === 'every') this.setEvery(c.id, c.secs);
    return null;
  }
  // The folders a loop may work in: this window's first, then the places offered, each once.
  // Read again at most every 30 s: the window's list reads its saved conversations.
  placesNow() {
    const t = this.now();
    if (this.placesKept && t - this.placesKept.at < 30_000) return this.placesKept.list;
    const out = [{ path: this.folder, shown: tilde(this.folder), tests: hasTests(this.folder) }];
    let more = [];
    try { more = this.places() ?? []; } catch {}
    for (const f of more) if (f && !out.some((x) => x.path === f)) out.push({ path: f, shown: tilde(f), tests: hasTests(f) });
    this.placesKept = { at: t, list: out };
    return out;
  }
  // The loops that can be loaded (loop-files.mjs): the ready-made ones, yours, and the places' own.
  // Read again at most every 5 s, and at once after a save.
  libraryNow() {
    const t = this.now();
    if (this.libraryKept && t - this.libraryKept.at < 5000) return this.libraryKept.list;
    let list = [];
    try { list = libraryOf({ home: this.home, folders: this.placesNow() }); } catch {}
    this.libraryKept = { at: t, list };
    return list;
  }
  // Keeps a loop to load again: s = { name, about, message (with its {fill-ins}), fills, picture, fields, where, folder, replace }.
  keep(s) {
    const folder = s.where === 'project' ? this.placesNow().find((x) => x.path === s.folder)?.path : null;
    if (s.where === 'project' && !folder) return { text: 'That project is not one of the places offered here', warn: true };
    const { folder: _, ...fields } = s.fields ?? {};
    const r = saveLoop({ name: s.name, about: s.about, message: s.message, fills: s.fills, picture: s.picture, fields }, { home: this.home, where: s.where, folder, replace: s.replace ?? null });
    this.libraryKept = null;
    if (r.error) return { text: r.error, warn: true };
    return { text: `kept as “${String(s.name).trim()}” ${s.where === 'project' ? `in ${tilde(folder).split('/').pop()}` : 'for you'}: /loop loads it`, kept: r.file };
  }
  // The model on, for a loop (the window's own /start); a line to say, or null where it cannot.
  wakeUp() {
    if (!this.wake) return null;
    try { return this.wake() || 'turning the model on: the first run starts once it is loaded'; } catch { return null; }
  }
  readCommands() {
    let files = [];
    try { files = readdirSync(cmdDir(this.home, this.pid)).filter((f) => f.endsWith('.json')).sort(); } catch { return; }
    for (const f of files) {
      const p = join(cmdDir(this.home, this.pid), f);
      let c = null;
      try { c = JSON.parse(readFileSync(p, 'utf8')); } catch {}
      try { rmSync(p, { force: true }); } catch {}
      if (!c) continue;
      const r = this.apply(c);
      // What the window says back, for the board's own line (said: the command's stamp).
      const reply = (u) => { this.reply = { at: this.now(), stamp: c.stamp ?? null, text: typeof u === 'object' ? u.text : u, made: typeof u === 'object' ? u.made ?? null : null, warn: typeof u === 'object' && Boolean(u.warn) }; this.changed(); };
      if (r?.then) r.then(reply);
      else if (r) reply(r);
    }
  }
  snapshot() {
    const st = this.last = this.status() ?? this.last;
    let reach = null;
    try { reach = this.reach?.() ?? null; } catch { /* the window is on its way out */ }
    return {
      v: 1, pid: this.pid, name: this.name, ...(this.background ? { background: true } : {}), ...(this.awakeOn ? { awake: true } : {}), ...(reach ? { reach } : {}), folder: tilde(this.folder), started: this.started, updated: this.now(), beat: Date.now(), places: this.placesNow(), library: this.libraryNow(),
      model: { name: st.name ?? 'the model', on: Boolean(st.on), why: st.why ?? '', where: st.where ?? 'this Mac', levels: st.levels ?? [], level: st.level ?? null, agents: st.agents ?? null, servers: st.servers ?? [], limit: Math.max(1, st.limit ?? 1), wake: Boolean(this.wake) && !st.on && !/answering|loading/.test(st.why ?? '') }, mode: st.mode ?? 'ask',
      maxHours: this.maxHours, reply: this.reply ?? null,
      loops: this.loops.map((l) => ({ ...l, folder: tilde(l.folder), runs: l.runs.slice(-30), current: l.current ? { n: l.current.n, startedAt: l.current.startedAt, needs: l.current.needs, lines: l.current.lines, tests: l.current.tests ?? null, step: l.current.step ?? null, running: l.current.running ?? null, live: l.current.live ?? null, model: l.current.model ?? null, helpers: l.current.helpers ?? [], held: l.current.held ?? null, waited: l.current.waited ?? 0 } : null })),
      log: this.log.slice(-120),
    };
  }
  save() {
    this.dirty = false;
    try {
      mkdirSync(dirOf(this.home, this.pid), { recursive: true, mode: 0o700 });
      const tmp = `${stateFile(this.home, this.pid)}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.snapshot()), { mode: 0o600 });
      renameSync(tmp, stateFile(this.home, this.pid));
    } catch (e) { noted('loops mkdirSync', e); /* the board shows the last one it read */ }
  }
  // The window closes and its loops go on without it (21 Dec 2026, the owner's pick: "Keep them running"): handOff(this)
  // (loops-keeper.mjs) gives the open ones to a small process of their own. Where they cannot (the model goes with the window),
  // or none is open, they end with it. Answers how many went on.
  leave() {
    if (this.closed) return 0;
    let kept = 0;
    if (this.handOff && this.open.length) { try { kept = this.handOff(this) || 0; } catch (e) { noted('loops handOff', e); } }
    this.close();
    return kept;
  }
  handed() { const t = this.now(); return this.loops.map((l) => asHanded(l, this.pid, t, { home: this.home, why: 'its window closed' })); }
  // Loops another process had (handed(), read back from its file), taken into this one: each keeps its own number where it is
  // free, else gets the next one here. Answers [[its old number, its number here], …], for its runs' files.
  takeIn(loops) {
    return loops.map((l) => {
      const id = this.loop(l.id) ? this.nextId : l.id;
      this.nextId = Math.max(this.nextId, id + 1);
      this.loops.push({ ...l, id });
      return [l.id, id];
    });
  }
  // The window closes: every loop ends with it, a run under way is stopped, and the files go.
  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.awakeOn) { this.awakeOn = false; try { this.awake?.(false); } catch { /* it goes with this process anyway */ } }
    for (const h of this.handles.values()) h.kill();
    this.handles.clear();
    try { rmSync(dirOf(this.home, this.pid), { recursive: true, force: true }); } catch {}
  }
}
