// Background commands (Bash with background: true): a dev server, a watcher or a long test run
// keeps going while the model works on. Each gets an id (job1, job2…); the Jobs tool reads what
// it printed since the model last looked, or stops it. One that ends by itself is said to the
// model: with its next step while a reply runs, or as a message of its own once the reply is over
// (agent.mjs jobEnded). Jobs stop when the window closes (stopAll, and the exit hook below for a
// quit that skips it).
import { startShell, signalCommand, looksFor, proxyFor } from './run.mjs';
import { fenceHint } from './sandbox.mjs';
import { rulesNow } from '../shared/subagent-rules.mjs';
import { homedir } from 'node:os';
import { screenLines, progressOf } from './job-look.mjs';

// Commands running at once, at most: a fifth is refused with the list. Helpers in the background count on their own, against the
// Sub agents number, so they never take a command's place.
export const MAX_RUNNING = 4;
const commands = (busy) => busy.filter((j) => !j.agent);
// What a job keeps of its output, in characters (the newest; what fell off is counted).
const KEEP_CHARS = 200_000;
// The lines one look shows at most: the first and last halves of what is new.
const LOOK_LINES = 80;
// How long a start waits for its first lines (and for a command that ends at once).
const FIRST_MS = 1500;

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;

export const took = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${s % 60} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

// The lines of text, the first and last halves when there are more than max.
export function capLines(text, max = LOOK_LINES) {
  const lines = text.replace(ANSI, '').replace(/\r(?!\n)/g, '\n').replace(/\n$/, '').split('\n');
  if (!text) return [];
  return lines.length > max ? [...lines.slice(0, max / 2), `… ${lines.length - max} lines not shown …`, ...lines.slice(-max / 2)] : lines;
}

const live = new Set(); // every Jobs with something running, for the exit hook
let hooked = false;
function hookExit() {
  if (hooked) return;
  hooked = true;
  // A quit that never called stopAll (a crash, process.exit) still takes its jobs with it.
  process.on('exit', () => { for (const jobs of live) jobs.stopAll({ now: true }); });
}

export class Jobs {
  // onEnd(job): a job ended (by itself, or stopped: job.stopped says by whom).
  constructor({ onEnd = null, firstMs = FIRST_MS } = {}) {
    this.onEnd = onEnd;
    this.firstMs = firstMs;
    this.all = [];
    this.n = 0;
  }

  running() { return this.all.filter((j) => !j.ended); }

  // id as the model writes it: "job2", "2", 2, "Job 2".
  get(id) {
    const n = Number(String(id ?? '').replace(/^\s*job\s*/i, ''));
    return Number.isInteger(n) ? this.all.find((j) => j.n === n) ?? null : null;
  }

  // Starts command in the background: { job } or { error }. Resolves once its first lines are
  // in (FIRST_MS), or when it ended before that.
  async start(command, { cwd, sandbox = {}, description = '', firstMs = this.firstMs } = {}) {
    const busy = this.running();
    if (commands(busy).length >= MAX_RUNNING) return { error: `${commands(busy).length} background jobs are running already, the most there may be: ${commands(busy).map((j) => j.id).join(', ')}. Stop one with Jobs (its id and "stop": true) first, or run this one without background.` };
    const { child, fenced, mark } = startShell(command, { cwd, sandbox, look: await looksFor(command, sandbox), proxy: await proxyFor(sandbox) });
    const n = ++this.n;
    const job = { n, id: `job${n}`, command, description, cwd, pid: child.pid, started: Date.now(), ended: null, code: null, out: '', seen: 0, dropped: 0, stopped: null, fenced, child, mark, marked: [] };
    this.all.push(job);
    live.add(this);
    hookExit();
    const take = (d) => {
      job.out += d;
      job.lastOut = Date.now();
      if (job.out.length > KEEP_CHARS) {
        const cut = job.out.length - KEEP_CHARS;
        job.out = job.out.slice(cut);
        job.seen = Math.max(0, job.seen - cut);
        job.dropped += cut;
      }
    };
    // As text, decoded across pieces: a Buffer added to a string is read one piece at a time, so a letter of several bytes cut
    // between two pieces came out as two marks.
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    const ended = new Promise((resolve) => {
      const end = (code) => {
        if (job.ended) return;
        job.ended = Date.now();
        job.code = code;
        clearTimeout(job.force);
        if (fenced) job.out += fenceHint(job.out, { open: Boolean(sandbox?.open), own: Boolean(sandbox?.own), command });
        if (!this.running().length) live.delete(this);
        resolve();
        this.onEnd?.(job);
      };
      child.on('close', (code, sig) => end(code ?? (sig ? 128 : null)));
      child.on('error', (e) => { job.out += String(e.message ?? e); end(1); });
    });
    await Promise.race([ended, new Promise((r) => setTimeout(r, firstMs).unref?.())]);
    return { job };
  }

  // A helper agent in the background (the Agent tool's background: true): a job like a command's, so Jobs lists it, shows its steps
  // since the last look and stops it, and its end is news for the model with its report. run(signal, say) → { text, error? }:
  // say(line) adds a step to what it printed. name: the agent's own (agent2), to send it back.
  startAgent(run, { description = '', name = 'agent' } = {}) {
    const busy = this.running();
    // Helpers in the background at once (0: none, the model waits for its helpers)
    const most = rulesNow()['atOnce.background'], agents = busy.filter((j) => j.agent);
    if (most <= 0) return { error: 'Background helpers are off (the Sub agents page): run this agent without background.' };
    if (agents.length >= most) return { error: `${agents.length} background helper${agents.length === 1 ? ' is' : 's are'} running already, the most your Sub agents number allows: ${agents.map((j) => j.id).join(', ')}. Wait for one, stop one with Jobs (its id and "stop": true), or run this agent without background.` };
    const n = ++this.n;
    const controller = new AbortController();
    const job = { n, id: `job${n}`, agent: name, command: `agent ${name}${description ? `: ${description}` : ''}`, description, started: Date.now(), ended: null, code: null, out: '', seen: 0, dropped: 0, stopped: null, controller, report: '' };
    this.all.push(job);
    const say = (line) => { job.out += `${String(line)}\n`; job.lastOut = Date.now(); };
    // Stopped before its run began (a stop right after the start): it ends at once, as stopped.
    Promise.resolve()
      .then(() => (controller.signal.aborted ? { text: 'It was stopped before it started.', error: true } : run(controller.signal, say)))
      .then((r) => { job.report = String(r?.text ?? ''); job.code = r?.error ? 1 : 0; }, (e) => { job.report = `It stopped: ${e?.message ?? e}`; job.code = 1; })
      .finally(() => { job.ended = Date.now(); this.onEnd?.(job); });
    return { job };
  }

  // Text a job printed, kept as a command's is (the newest KEEP_CHARS; what fell off is counted).
  append(job, d) {
    job.out += d;
    job.lastOut = Date.now();
    if (job.out.length > KEEP_CHARS) {
      const cut = job.out.length - KEEP_CHARS;
      job.out = job.out.slice(cut);
      job.seen = Math.max(0, job.seen - cut);
      job.dropped += cut;
    }
  }

  // What job printed since the last look (and marks it seen): { lines, dropped }.
  look(job, max = LOOK_LINES) {
    const fresh = job.out.slice(job.seen);
    job.seen = job.out.length;
    const dropped = job.dropped - (job.droppedSeen ?? 0);
    job.droppedSeen = job.dropped;
    return { lines: capLines(fresh, max), dropped };
  }

  // The last lines job printed (marks them seen).
  tail(job, max = 20) {
    job.seen = job.out.length;
    return capLines(job.out, max * 2).slice(-max);
  }

  // Stops job and everything it started, in its group or not (signalCommand): SIGTERM, then SIGKILL after 2 s.
  // by: who stopped it ('model', 'you', 'quit'), kept so its end is not told to the model as news.
  stop(job, by = 'model') {
    if (job.ended) return false;
    job.stopped = by;
    if (job.controller) { job.controller.abort(); return true; }
    signalCommand(job.child, job.mark, 'SIGTERM', job.marked);
    job.force = setTimeout(() => signalCommand(job.child, job.mark, 'SIGKILL', job.marked), 2000);
    job.force.unref?.();
    return true;
  }

  stopAll({ now = false, by = 'quit' } = {}) {
    for (const job of this.running()) {
      job.stopped = by;
      if (job.controller) { job.controller.abort(); continue; }
      signalCommand(job.child, job.mark, now ? 'SIGKILL' : 'SIGTERM', job.marked);
      if (!now) { job.force = setTimeout(() => signalCommand(job.child, job.mark, 'SIGKILL', job.marked), 2000); job.force.unref?.(); }
    }
  }

  // What the window says about job: its id, what it is in a few words, and when it started.
  shown(job) { return { id: job.id, about: aboutOf(job), started: job.started }; }

  // The commands still running, for the chip over the message box once a reply has ended (helpers are not commands).
  shownAll() { return commands(this.running()).map((j) => this.shown(j)); }

  // The job card's chips: every job not removed with its chip's ✕ (one that ended stays, saying how), helpers too, each
  // with how far it has got when its output says so. Six at most: every one still running, then the newest that ended.
  shownCard(most = 6) {
    const kept = this.all.filter((j) => !j.dismissed), ended = kept.filter((j) => j.ended);
    const shown = new Set([...kept.filter((j) => !j.ended), ...ended.slice(Math.max(0, ended.length - Math.max(0, most - (kept.length - ended.length))))]);
    return kept.filter((j) => shown.has(j)).map((j) => ({ ...this.shown(j), ended: j.ended, code: j.code, stopped: j.stopped, helper: Boolean(j.agent), pct: progressOf(j.out.slice(-4000))?.pct ?? null }));
  }

  // What the job card shows of job: its newest lines as a terminal leaves them, how far it has got, and the rest of what
  // is known of it. Marks nothing seen: the model's next look still gets every line.
  detail(job, max = 40) {
    const recent = job.out.slice(-24_000);
    const lines = screenLines(recent);
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const home = homedir(), cwd = job.cwd ? (job.cwd === home || job.cwd.startsWith(home + '/') ? '~' + job.cwd.slice(home.length) : job.cwd) : null;
    return { ...this.shown(job), command: job.command, description: job.description, cwd, pid: job.pid ?? null, helper: Boolean(job.agent), ended: job.ended, code: job.code, stopped: job.stopped,
      lines: lines.slice(-max), more: Math.max(0, lines.length - max), printed: job.out.length + job.dropped, lastOut: job.lastOut ?? null, progress: progressOf(recent), report: job.agent && job.ended ? String(job.report ?? '').slice(0, 3000) : null };
  }

  // The chip of a job that ended, taken off with its ✕ (one still running keeps its chip).
  dismiss(job) { if (!job?.ended) return false; job.dismissed = true; return true; }

  // One line about job: "job1 · running 2 min 5 s · npm run dev".
  line(job, now = Date.now()) {
    const state = !job.ended ? `running ${took(now - job.started)}`
      : job.stopped ? `stopped after ${took(job.ended - job.started)}`
        : `ended, exit code ${job.code ?? '?'} after ${took(job.ended - job.started)}`;
    return `${job.id} · ${state} · ${job.command}`;
  }
}

// What a job is, in a few words: the Bash call's own description without its "Run" or "Start" ("Run 30-minute Claude
// session watch" → "30-minute Claude session watch"), else the command's first line.
export function aboutOf(job) {
  const said = String(job.description ?? '').replace(/\s+/g, ' ').trim().replace(/^(?:run|start|launch)\s+(?:the\s+)?(?=\S)/i, '');
  const text = said || String(job.command ?? '').split('\n')[0].trim();
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

// The job a Jobs call is about, for the step's header while it runs (agent-step.mjs 'tool-running'): which job, what it
// is, and what the call does: waits up to wait seconds (the tool's own rule, at most max), looks once, or stops it. null
// for the list, a job that is not there or has ended, and a helper.
export function jobStep(jobs, args = {}, { max = 600, now = Date.now() } = {}) {
  const id = String(args?.id ?? '').trim();
  const job = id && jobs ? jobs.get(id) : null;
  if (!job || job.ended || job.agent) return null;
  const stop = args.stop === true || args.stop === 'true';
  const wait = stop ? 0 : Math.min(max, Math.max(0, Math.round(Number(args.wait) || 0)));
  return { ...jobs.shown(job), act: stop ? 'stop' : wait ? 'wait' : 'look', wait, from: now };
}
