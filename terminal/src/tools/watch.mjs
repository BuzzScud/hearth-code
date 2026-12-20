// Waiting and watching (the owner's ask, 19 Dec 2026: "can we add monitoring tools to agentic coder? if it needs to
// wait for tests, or websockets, etc"; their pick "Both, model picks"):
// - WaitFor holds one step until something is so: a background job prints a line (or ends, with its test counts), a
//   port opens or closes, an address answers, a WebSocket connects or sends a matching message, a file appears,
//   changes or holds a line, a process ends. It ends early when the user writes (agent-step.mjs env.heard) or presses
//   esc, and at its time limit (600 s at most, as Bash's and Jobs' waits). Never a sleep's guess.
// - Monitor watches in the background (a job, a file, an address, a WebSocket): the lines that match are grouped (one
//   batch every 2 s at most) and are news for the model, as a job that ends is (agent.mjs monitorNews): with its next
//   step while a reply runs, and as a message of their own once nothing runs. Four at once at most; each ends at its
//   time (30 min unless it says, 4 h at most) or after its matches (100 unless it says).
// A job that runs on another machine (the Remote tool's job) is a job here, so both work on it the same way.
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import { existsSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';
import { took } from './jobs.mjs';
import { projectPath } from './fileops.mjs';

export const WATCH = new Set(['WaitFor', 'Monitor']);
const WAIT_MAX_SECS = 600;
const MONITORS_MAX = 4;
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g;
const clean = (s) => String(s ?? '').replace(ANSI, '').replace(/\r(?!\n)/g, '\n').replace(/\r\n/g, '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.max(lo, Math.min(hi, n)) : d; };
const clip = (s, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);
const hhmmss = (t = Date.now()) => new Date(t).toTimeString().slice(0, 8);

// A pattern as the model writes it: /re/flags, or plain text (a regular expression, case not minded; one that does not
// compile is taken letter for letter). null: none given.
export function patternOf(text) {
  const t = String(text ?? '');
  if (!t.trim()) return null;
  const m = /^\/(.+)\/([gimsuy]*)$/.exec(t.trim());
  if (m) { try { return new RegExp(m[1], m[2].replace('g', '')); } catch { /* as text below */ } }
  try { return new RegExp(t, 'i'); } catch { return new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
}

// A test run's counts from what it printed: { passed, failed, skipped } (those it says), or null. The last summary in the
// output wins: bun (" 12 pass"), jest/vitest ("Tests: 1 failed, 12 passed"), pytest ("3 passed, 1 failed in 0.2s"),
// mocha ("12 passing"), node --test ("# pass 12"), cargo ("12 passed; 0 failed; 1 ignored").
export function testCounts(text) {
  const lines = clean(text).split('\n').slice(-120);
  const got = {};
  const KIND = { pass: 'passed', passed: 'passed', passing: 'passed', fail: 'failed', failed: 'failed', failing: 'failed', skip: 'skipped', skipped: 'skipped', ignored: 'skipped', todo: 'skipped', pending: 'skipped' };
  for (const line of lines) {
    const node = /^#\s+(pass|fail|skipped|todo)\s+(\d+)\s*$/i.exec(line.trim());
    if (node) { got[KIND[node[1].toLowerCase()]] = Number(node[2]); continue; }
    for (const m of line.matchAll(/(\d+)\s+(passed|passing|pass|failed|failing|fail|skipped|skip|ignored|todo|pending)\b/gi)) {
      // "0 fail" counts; "expect() calls", file names and percentages do not reach here.
      got[KIND[m[2].toLowerCase()]] = Number(m[1]);
    }
  }
  return Object.keys(got).length ? got : null;
}
export const countsLine = (c) => (c ? [c.passed != null ? `${c.passed} passed` : null, c.failed != null ? `${c.failed} failed` : null, c.skipped ? `${c.skipped} skipped` : null].filter(Boolean).join(', ') : '');

// A host the model names: an address or a name ssh and Tailscale know (resolveHost, tools/machines.mjs). localhost is
// tried as 127.0.0.1 and then ::1, as a server may listen on either.
async function hostsFor(host, resolveHost) {
  const h = String(host ?? '').trim() || 'localhost';
  if (h === 'localhost') return ['127.0.0.1', '::1'];
  if (net.isIP(h) || h.includes('.')) return [h];
  const r = resolveHost ? await resolveHost(h).catch(() => null) : null;
  return [r ?? h];
}
// Whether something listens at host:port: true, or false (refused, or no answer within ms).
export function portOpen(host, port, ms = 1500) {
  return new Promise((done) => {
    const s = net.connect({ host, port });
    const end = (ok) => { clearTimeout(t); s.removeAllListeners(); s.destroy(); done(ok); };
    const t = setTimeout(() => end(false), ms);
    s.once('connect', () => end(true));
    s.once('error', () => end(false));
  });
}

// A fetch with a time limit of its own (AbortSignal.timeout never fires under bun test; flows/layoutcheck.mjs).
async function fetchFor(url, ms = 5000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, redirect: 'follow' });
    const text = (await r.text()).slice(0, 200_000);
    return { status: r.status, text };
  } catch (e) { return { error: e.name === 'AbortError' ? `no answer within ${Math.round(ms / 1000)} s` : 'nothing answers there' }; } finally { clearTimeout(t); }
}
const wsUrl = (u) => String(u ?? '').trim().replace(/^http(s?):\/\//i, 'ws$1://');
const httpUrl = (u) => String(u ?? '').trim().replace(/^ws(s?):\/\//i, 'http$1://');
const messageText = async (data) => {
  if (typeof data === 'string') return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8');
  if (data && typeof data.text === 'function') return data.text();
  return String(data ?? '');
};

// A file the model names: inside the project, or anywhere in Bypass (~ is the home folder). → { abs, shown } or { error }.
function watchedFile(cwd, given, { bypass = false } = {}) {
  const t = String(given ?? '').trim();
  if (!t) return { error: 'A path is needed.' };
  if (bypass) {
    const abs = t === '~' ? homedir() : t.startsWith('~/') ? resolve(homedir(), t.slice(2)) : isAbsolute(t) ? t : resolve(cwd, t);
    return { abs, shown: t };
  }
  const p = projectPath(cwd, t);
  return p.error ? { error: p.error } : { abs: p.abs, shown: p.rel };
}
// What a file holds from byte `from` on, up to max bytes, as text: { text, size } (size: the file's now).
function readFrom(abs, from, max = 1_000_000) {
  let size = 0;
  try { size = statSync(abs).size; } catch { return { text: '', size: -1 }; }
  const start = Math.max(0, Math.min(from, size), size - max);
  const n = size - start;
  if (n <= 0) return { text: '', size };
  const buf = Buffer.alloc(n);
  const fd = openSync(abs, 'r');
  try { readSync(fd, buf, 0, n, start); } finally { closeSync(fd); }
  return { text: buf.toString('utf8'), size };
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const pidsNamed = (name) => {
  const r = spawnSync('pgrep', ['-f', name], { encoding: 'utf8', timeout: 5000 });
  return String(r.stdout ?? '').trim().split('\n').map(Number).filter((p) => p && p !== process.pid);
};

// The kind of wait the arguments ask for: what "for" says (with its other names), else what they name.
export function waitKind(args = {}) {
  const f = String(args.for ?? '').trim().toLowerCase();
  const ALIAS = { job: 'job', test: 'job', tests: 'job', output: 'job', line: 'job', port: 'port', url: 'url', http: 'url', https: 'url', page: 'url', websocket: 'websocket', ws: 'websocket', socket: 'websocket', file: 'file', log: 'file', process: 'process', pid: 'process' };
  if (ALIAS[f]) return ALIAS[f];
  if (args.job != null && String(args.job).trim()) return 'job';
  if (/^wss?:\/\//i.test(String(args.url ?? ''))) return 'websocket';
  if (args.url) return 'url';
  if (args.port != null) return 'port';
  if (args.path) return 'file';
  if (args.pid != null || args.name) return 'process';
  return null;
}

// ---- what they reach (permissions.mjs) ----------------------------------------------------------------------------------
// A host on this Mac, your own network or your machines: localhost, a bare name (a machine of Tailscale's or ssh's), .local,
// a Tailscale name (.ts.net) or address, and the private address ranges.
export function localHost(h) {
  const x = String(h ?? '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!x || x === 'localhost' || x === '::1' || (!x.includes('.') && !x.includes(':'))) return true;
  if (x.endsWith('.local') || x.endsWith('.localhost') || x.endsWith('.ts.net') || x.startsWith('fd7a:115c:a1e0:')) return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(x);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}
const hostOf = (u) => { try { return new URL(httpUrl(u)).hostname.replace(/^\[|\]$/g, '').toLowerCase(); } catch { return null; } };
// What a WaitFor or Monitor call reaches: { local } (a job, a process, a port or an address here, on your own network or
// your machines), { file } (judged as Read is), { site } (an address on the internet: asked as WebFetch is) or { bad }.
export function watchNeeds(name, args = {}) {
  if (name === 'Monitor' && String(args.action ?? 'start').toLowerCase() !== 'start') return { local: true };
  const kind = name === 'Monitor' ? String(args.source ?? waitKind(args) ?? '').toLowerCase().replace(/^ws$/, 'websocket').replace(/^log$/, 'file') : waitKind(args);
  if (kind === 'file') return { file: true };
  if (kind === 'url' || kind === 'websocket') {
    const h = hostOf(args.url);
    return !h ? { bad: true } : localHost(h) ? { local: true } : { site: h };
  }
  if (kind === 'port') {
    const h = String(args.host ?? '').trim();
    return !h || localHost(h) ? { local: true } : { site: h.toLowerCase() };
  }
  return { local: true };
}

// ---- WaitFor ----------------------------------------------------------------------------------------------------------
// One wait: { text, error? }. heard: aborted when the user writes; signal: esc. resolveHost(name) → an address (a
// machine of Tailscale's or ssh's, tools/machines.mjs).
export async function waitFor(args = {}, { cwd, jobs = null, signal = null, heard = null, bypass = false, resolveHost = null, tick = null } = {}) {
  const kind = waitKind(args);
  if (!kind) return { text: 'WaitFor needs something to wait for: for "job" (job, pattern), "port" (port, host), "url" (url, status, pattern), "websocket" (url, pattern, send), "file" (path, pattern) or "process" (pid or name).', error: true };
  const secs = clamp(args.timeout, 1, WAIT_MAX_SECS, 120);
  const t0 = Date.now();
  const pattern = patternOf(args.pattern);
  const stopped = () => (heard?.aborted ? 'heard' : signal?.aborted ? 'esc' : Date.now() - t0 >= secs * 1000 ? 'time' : null);
  const waited = () => took(Date.now() - t0);
  const why = (s) => (s === 'heard' ? 'the user sent a message, which comes with this result; answer it first' : s === 'esc' ? 'stopped by the user' : `${secs} s are up`);
  const poll = async (check, every) => {
    for (;;) {
      const r = await check();
      if (r) return r;
      const s = stopped();
      if (s) return { stop: s };
      await (tick ? tick(every) : sleep(every));
    }
  };

  if (kind === 'job') {
    if (!jobs) return { text: 'There are no background jobs here to wait for.', error: true };
    const job = jobs.get(args.job);
    if (!job) return { text: `There is no background job "${args.job ?? ''}". ${jobs.all.length ? `The jobs: ${jobs.all.map((j) => jobs.line(j)).join('; ')}` : 'None has been started: Bash with background: true starts one (Remote with action job, on another machine).'}`, error: true };
    const fromAbs = args.fresh === true ? job.dropped + job.out.length : 0; // fresh: only what it prints from now on
    const textNow = () => clean(job.out.slice(Math.max(0, fromAbs - job.dropped)));
    const r = await poll(() => {
      if (pattern) {
        const lines = textNow().split('\n');
        const i = lines.findIndex((l) => pattern.test(l));
        if (i >= 0) return { hit: lines[i], around: lines.slice(Math.max(0, i - 3), i + 4) };
      }
      if (job.ended) return { ended: true };
      return null;
    }, 200);
    const last = clean(job.out).split('\n').filter((l) => l.trim()).slice(-15);
    const counts = testCounts(job.out);
    const tests = counts ? ` Tests: ${countsLine(counts)}.` : '';
    if (r.hit) return { text: `(Waited ${waited()}: ${job.id} printed a line that matches.)\n${clip(r.hit)}\nAround it:\n${r.around.map((l) => clip(l)).join('\n')}${job.ended ? `\n${jobs.line(job)}` : ''}` };
    if (r.ended) {
      const how = `${job.id} ended, exit code ${job.code ?? '?'}, after ${took(job.ended - job.started)}.${tests}`;
      return { text: `(Waited ${waited()}: ${pattern ? `it ended without a line that matches ${args.pattern}` : 'it ended'}.) ${how}\nIts last lines:\n${last.join('\n')}` };
    }
    return { text: `(Waited ${waited()}: ${why(r.stop)}.) ${jobs.line(job)}${pattern ? `; no line matches ${args.pattern} yet` : ''}.${tests}\nIts last lines:\n${last.slice(-8).join('\n') || '(nothing yet)'}` };
  }

  if (kind === 'port') {
    const port = Number(args.port);
    if (!Number.isInteger(port) || port < 1 || port > 65_535) return { text: 'WaitFor port needs "port": a number from 1 to 65535.', error: true };
    const hosts = await hostsFor(args.host, resolveHost);
    const closed = args.closed === true;
    const where = `${String(args.host ?? '').trim() || 'localhost'}:${port}`;
    const r = await poll(async () => {
      let open = false;
      for (const h of hosts) if (await portOpen(h, port)) { open = true; break; }
      return open !== closed ? { met: true } : null;
    }, 500);
    if (r.met) return { text: `(Waited ${waited()}: ${where} ${closed ? 'is closed: nothing listens there now' : 'is open: something listens there'}.)` };
    return { text: `(Waited ${waited()}: ${why(r.stop)}.) ${where} is still ${closed ? 'open' : 'closed: nothing listens there yet'}.` };
  }

  if (kind === 'url') {
    const url = String(args.url ?? '').trim();
    if (!/^https?:\/\//i.test(url)) return { text: 'WaitFor url needs "url": an http or https address (a ws:// one is a websocket wait).', error: true };
    const want = args.status != null && String(args.status).trim() !== '' ? Number(args.status) : null;
    let last = null;
    const r = await poll(async () => {
      last = await fetchFor(url);
      if (last.error) return null;
      const okStatus = want != null ? last.status === want : last.status < 400;
      if (!okStatus) return null;
      if (pattern && !pattern.test(last.text)) return null;
      return { met: true };
    }, 1000);
    const said = last?.error ? last.error : last ? `status ${last.status}` : 'not asked yet';
    const body = last?.text ? clean(last.text).split('\n').filter((l) => l.trim()).slice(0, 12).map((l) => clip(l, 200)).join('\n') : '';
    if (r.met) return { text: `(Waited ${waited()}: ${url} answers, ${said}${pattern ? `, and its page matches ${args.pattern}` : ''}.)${body ? `\nIts first lines:\n${body}` : ''}` };
    return { text: `(Waited ${waited()}: ${why(r.stop)}.) ${url}: ${said}${want != null ? ` (waiting for ${want})` : ''}${pattern && last?.text ? `; its page does not match ${args.pattern} yet` : ''}.${body ? `\nIts first lines:\n${body}` : ''}` };
  }

  if (kind === 'websocket') {
    const url = wsUrl(args.url);
    if (!/^wss?:\/\//i.test(url)) return { text: 'WaitFor websocket needs "url": a ws:// or wss:// address.', error: true };
    if (typeof globalThis.WebSocket !== 'function') return { text: 'This runtime has no WebSocket.', error: true };
    const seen = [];
    let tries = 0;
    let lastErr = '';
    let opened = false;
    const once = () => new Promise((done) => {
      tries++;
      let ws;
      try { ws = new WebSocket(url); } catch (e) { lastErr = e.message; done(null); return; }
      const finish = (v) => { clearInterval(watch); try { ws.close(); } catch {} done(v); };
      const watch = setInterval(() => { if (stopped()) finish(null); }, 200);
      ws.onopen = () => {
        opened = true;
        if (args.send != null && String(args.send) !== '') { try { ws.send(String(args.send)); } catch {} }
        if (!pattern) finish({ met: 'open' });
      };
      ws.onmessage = async (ev) => {
        const text = await messageText(ev.data);
        seen.push(clip(clean(text), 300));
        if (seen.length > 20) seen.shift();
        if (pattern && pattern.test(text)) finish({ met: 'message', text });
      };
      ws.onerror = (ev) => { lastErr = ev?.message || 'it could not connect'; };
      ws.onclose = (ev) => { lastErr = lastErr || `it closed (code ${ev?.code ?? '?'})`; finish(null); };
    });
    let r = null;
    while (!r && !stopped()) {
      r = await once();
      if (!r && !stopped()) await (tick ? tick(1000) : sleep(1000));
    }
    const msgs = seen.length ? `\nThe last messages:\n${seen.slice(-8).join('\n')}` : '';
    if (r?.met === 'open') return { text: `(Waited ${waited()}: ${url} took the connection${args.send ? ` and was sent ${clip(String(args.send), 80)}` : ''}.)` };
    if (r?.met === 'message') return { text: `(Waited ${waited()}: ${url} sent a message that matches.)\n${clip(clean(r.text), 1500)}${msgs}` };
    return { text: `(Waited ${waited()}: ${why(stopped() ?? 'time')}.) ${url}: ${opened ? (pattern ? `connected, but no message matched ${args.pattern}` : 'connected') : `never connected (${tries} tr${tries === 1 ? 'y' : 'ies'}: ${lastErr || 'no answer'})`}.${msgs}` };
  }

  if (kind === 'file') {
    const f = watchedFile(cwd, args.path, { bypass });
    if (f.error) return { text: f.error, error: true };
    const gone = args.gone === true;
    const startSize = (() => { try { return statSync(f.abs).size; } catch { return -1; } })();
    const startTime = (() => { try { return statSync(f.abs).mtimeMs; } catch { return 0; } })();
    const from = args.fresh === true && startSize > 0 ? startSize : 0;
    const r = await poll(() => {
      const here = existsSync(f.abs);
      if (gone) return here ? null : { met: 'gone' };
      if (!here) return null;
      if (pattern) {
        const { text } = readFrom(f.abs, from);
        const lines = clean(text).split('\n');
        const i = lines.findIndex((l) => pattern.test(l));
        return i >= 0 ? { met: 'line', line: lines[i], around: lines.slice(Math.max(0, i - 2), i + 3) } : null;
      }
      if (args.changed === true) { try { const st = statSync(f.abs); return st.mtimeMs !== startTime || st.size !== startSize ? { met: 'changed' } : null; } catch { return null; } }
      return { met: 'there' };
    }, 250);
    if (r.met === 'gone') return { text: `(Waited ${waited()}: ${f.shown} is gone.)` };
    if (r.met === 'there') return { text: `(Waited ${waited()}: ${f.shown} is there, ${statSync(f.abs).size} bytes.)` };
    if (r.met === 'changed') return { text: `(Waited ${waited()}: ${f.shown} changed; it is ${statSync(f.abs).size} bytes now.)` };
    if (r.met === 'line') return { text: `(Waited ${waited()}: ${f.shown} has a line that matches.)\n${clip(r.line)}\nAround it:\n${r.around.map((l) => clip(l)).join('\n')}` };
    return { text: `(Waited ${waited()}: ${why(r.stop)}.) ${f.shown} ${gone ? 'is still there' : !existsSync(f.abs) ? 'is not there yet' : pattern ? `has no line that matches ${args.pattern} yet` : 'has not changed'}.` };
  }

  // process
  const pid = args.pid != null && String(args.pid).trim() !== '' ? Number(args.pid) : null;
  const name = String(args.name ?? '').trim();
  if (pid == null && !name) return { text: 'WaitFor process needs "pid" or "name".', error: true };
  if (pid != null && (!Number.isInteger(pid) || pid <= 1)) return { text: `That is not a process to wait for (${args.pid}).`, error: true };
  if (name && (name.length > 120 || /[\n;]/.test(name))) return { text: 'That is not a process name to match.', error: true };
  const r = await poll(() => ((pid != null ? !alive(pid) : !pidsNamed(name).length) ? { met: true } : null), 500);
  const what = pid != null ? `process ${pid}` : `every process matching "${name}"`;
  if (r.met) return { text: `(Waited ${waited()}: ${what} ended.)` };
  return { text: `(Waited ${waited()}: ${why(r.stop)}.) ${what} ${pid != null ? 'is still running' : `still runs (${pidsNamed(name).join(', ')})`}.` };
}

// ---- Monitor ----------------------------------------------------------------------------------------------------------
// The watchers of one conversation. onNews(monitor, lines, end): a batch of matching lines (end: why it stopped by itself,
// with its last lines; null while it runs). A monitor stopped by the model or the user is not news.
export class Monitors {
  constructor({ onNews = null, flushMs = 2000, pollMs = 400 } = {}) {
    this.onNews = onNews;
    this.flushMs = flushMs;
    this.pollMs = pollMs;
    this.all = [];
    this.n = 0;
  }

  running() { return this.all.filter((m) => !m.ended); }
  get(id) {
    const n = Number(String(id ?? '').replace(/^\s*mon(?:itor)?\s*/i, ''));
    return Number.isInteger(n) ? this.all.find((m) => m.n === n) ?? null : null;
  }
  line(m, now = Date.now()) {
    const state = !m.ended ? `watching ${took(now - m.started)}` : `${m.stoppedBy ? 'stopped' : 'ended'} after ${took(m.ended - m.started)}${m.endWhy ? ` (${m.endWhy})` : ''}`;
    return `${m.id} · ${state} · ${m.label} · ${m.matches} match${m.matches === 1 ? '' : 'es'}`;
  }

  // Starts one: { monitor } or { error }. source: job | file | url | websocket.
  async start(args = {}, { cwd, jobs = null, bypass = false } = {}) {
    if (this.running().length >= MONITORS_MAX) return { error: `${MONITORS_MAX} monitors are watching already, the most there may be: ${this.running().map((m) => m.id).join(', ')}. Stop one first (Monitor with action stop and its id).` };
    const source = String(args.source ?? waitKind(args) ?? '').toLowerCase().replace(/^ws$/, 'websocket').replace(/^log$/, 'file');
    const pattern = patternOf(args.pattern);
    const minutes = clamp(args.minutes, 1, 240, 30);
    const max = clamp(args.max, 1, 1000, 100);
    const m = { n: ++this.n, id: '', source, pattern, patternText: String(args.pattern ?? ''), label: '', started: Date.now(), until: Date.now() + minutes * 60_000, max, matches: 0, pending: [], dropped: 0, ended: null, stoppedBy: null, endWhy: '', last: [], timers: [], close: null };
    m.id = `mon${m.n}`;
    const add = (line) => {
      const l = clip(clean(line).replace(/\n+$/, ''), 400);
      if (!l.trim()) return;
      if (pattern && !pattern.test(l)) return;
      m.matches++;
      m.last.push(l);
      if (m.last.length > 10) m.last.shift();
      if (m.pending.length < 40) m.pending.push(l); else m.dropped++;
      if (m.matches >= m.max) this.end(m, `${m.max} matches, its most`);
    };
    // Lines arrive in pieces; the part after the last newline waits for the rest.
    let partial = '';
    const feed = (text, { flushPartial = false } = {}) => {
      const parts = (partial + clean(text)).split('\n');
      partial = parts.pop() ?? '';
      for (const p of parts) { if (m.ended) break; add(p); }
      if (flushPartial && partial) { add(partial); partial = ''; }
    };

    if (source === 'job') {
      if (!jobs) return { error: 'There are no background jobs here to watch.' };
      const job = jobs.get(args.job);
      if (!job) return { error: `There is no background job "${args.job ?? ''}". ${jobs.all.length ? `The jobs: ${jobs.all.map((j) => j.id).join(', ')}` : 'Start one first: Bash with background: true, or Remote with action job.'}` };
      m.label = `${job.id} (${clip(job.command, 60)})${pattern ? ` for ${m.patternText}` : ''}`;
      let at = args.from === 'start' ? 0 : job.dropped + job.out.length;
      m.timers.push(setInterval(() => {
        const startIn = Math.max(0, at - job.dropped);
        const fresh = job.out.slice(startIn);
        at = job.dropped + job.out.length;
        if (fresh) feed(fresh);
        if (job.ended && !m.ended) { feed('', { flushPartial: true }); this.end(m, `${job.id} ended, exit code ${job.code ?? '?'}`); }
      }, this.pollMs));
    } else if (source === 'file') {
      const f = watchedFile(cwd, args.path, { bypass });
      if (f.error) return { error: f.error };
      m.label = `${f.shown}${pattern ? ` for ${m.patternText}` : ''}`;
      let at = args.from === 'start' ? 0 : (() => { try { return statSync(f.abs).size; } catch { return 0; } })();
      m.timers.push(setInterval(() => {
        let size;
        try { size = statSync(f.abs).size; } catch { return; } // not there (yet, or rotated away): looked at again
        if (size < at) { at = 0; feed('', { flushPartial: true }); add(`(${f.shown} was cut short or replaced; read from its start)`); }
        if (size === at) return;
        const r = readFrom(f.abs, at, 1_000_000);
        at = r.size;
        feed(r.text);
      }, this.pollMs));
    } else if (source === 'url') {
      const url = String(args.url ?? '').trim();
      if (!/^https?:\/\//i.test(url)) return { error: 'Monitor url needs "url": an http or https address.' };
      const every = clamp(args.every, 2, 3600, 15);
      m.label = `${url} every ${every} s${pattern ? ` for ${m.patternText}` : ''}`;
      let was = null;
      const look = async () => {
        if (m.ended) return;
        const r = await fetchFor(url);
        const state = r.error ? r.error : `status ${r.status}${pattern ? (pattern.test(r.text) ? ', the page matches' : ', the page does not match') : ''}`;
        // The first look and every change are news; a page that stays the same is not.
        if (state !== was) {
          m.matches++;
          const l = `${hhmmss()} ${url}: ${state}${was ? ` (was: ${was})` : ''}`;
          m.last.push(l); if (m.last.length > 10) m.last.shift();
          m.pending.push(l);
          if (m.matches >= m.max) this.end(m, `${m.max} changes, its most`);
        }
        was = state;
      };
      look();
      m.timers.push(setInterval(look, every * 1000));
    } else if (source === 'websocket') {
      const url = wsUrl(args.url);
      if (!/^wss?:\/\//i.test(url)) return { error: 'Monitor websocket needs "url": a ws:// or wss:// address.' };
      if (typeof globalThis.WebSocket !== 'function') return { error: 'This runtime has no WebSocket.' };
      m.label = `${url}${pattern ? ` for ${m.patternText}` : ''}`;
      let ws = null;
      let wasOpen = false;
      const connect = () => {
        if (m.ended) return;
        try { ws = new WebSocket(url); } catch (e) { m.pending.push(`${hhmmss()} could not connect: ${e.message}`); return; }
        ws.onopen = () => {
          m.pending.push(`${hhmmss()} ${wasOpen ? 'connected again' : 'connected'}`);
          wasOpen = true;
          if (args.send != null && String(args.send) !== '') { try { ws.send(String(args.send)); } catch {} }
        };
        ws.onmessage = async (ev) => { add(await messageText(ev.data)); };
        ws.onclose = (ev) => {
          if (m.ended) return;
          if (wasOpen) m.pending.push(`${hhmmss()} the connection closed (code ${ev?.code ?? '?'}); trying again every 3 s`);
          wasOpen = false;
          const again = setTimeout(connect, 3000);
          again.unref?.();
          m.timers.push(again);
        };
        ws.onerror = () => {};
      };
      connect();
      m.close = () => { try { ws?.close(); } catch {} };
    } else {
      return { error: 'Monitor needs "source": job (job, pattern), file (path, pattern), url (url, every, pattern) or websocket (url, pattern, send).' };
    }

    m.timers.push(setInterval(() => this.flush(m), this.flushMs));
    m.timers.push(setInterval(() => { if (Date.now() >= m.until) this.end(m, `its ${minutes} min were up`); }, 1000));
    for (const t of m.timers) t.unref?.();
    this.all.push(m);
    return { monitor: m };
  }

  // The lines that matched since the last batch, as news.
  flush(m, end = null) {
    if (!m.pending.length && !end) return;
    const lines = m.pending.splice(0);
    if (m.dropped) { lines.push(`… and ${m.dropped} more lines`); m.dropped = 0; }
    try { this.onNews?.(m, lines, end); } catch { /* the conversation is gone */ }
  }

  // It stops by itself (its time, its matches, its source ended): what is left is sent, with why.
  end(m, why) {
    if (m.ended) return;
    m.ended = Date.now();
    m.endWhy = why;
    this.clear(m);
    this.flush(m, why);
  }

  // Stopped by the model or you: nothing more is news.
  stop(m, by = 'model') {
    if (m.ended) return false;
    m.ended = Date.now();
    m.stoppedBy = by;
    m.pending = [];
    this.clear(m);
    return true;
  }
  stopAll(by = 'quit') { for (const m of this.running()) this.stop(m, by); }
  clear(m) {
    for (const t of m.timers) { clearInterval(t); clearTimeout(t); }
    m.timers = [];
    try { m.close?.(); } catch {}
  }
}

// One call of the Monitor tool: { text, error? }.
export async function monitorTool(args = {}, { cwd, jobs = null, monitors = null, bypass = false } = {}) {
  if (!monitors) return { text: 'Monitors are not available here (a helper, or a run without a conversation). Use WaitFor instead.', error: true };
  const action = String(args.action ?? (args.id ? (args.stop ? 'stop' : 'read') : args.source || args.job || args.url || args.path ? 'start' : 'list')).toLowerCase();
  if (action === 'list' || action === 'read') {
    if (action === 'read' && args.id) {
      const m = monitors.get(args.id);
      if (!m) return { text: `There is no monitor "${args.id}".`, error: true };
      return { text: `${monitors.line(m)}\nIts last matches:\n${m.last.join('\n') || '(none yet)'}` };
    }
    return { text: monitors.all.length ? monitors.all.map((m) => monitors.line(m)).join('\n') : 'No monitors. Start one with action start and a source: job, file, url or websocket.' };
  }
  if (action === 'stop') {
    if (String(args.id ?? '').toLowerCase() === 'all') { const n = monitors.running().length; monitors.stopAll('model'); return { text: `Stopped ${n} monitor${n === 1 ? '' : 's'}.` }; }
    const m = monitors.get(args.id);
    if (!m) return { text: `There is no monitor "${args.id ?? ''}". ${monitors.all.map((x) => x.id).join(', ') || 'None is running.'}`, error: true };
    if (m.ended) return { text: `${monitors.line(m)}: it is not watching.` };
    monitors.stop(m, 'model');
    return { text: `Stopped ${m.id} (${m.label}) after ${m.matches} match${m.matches === 1 ? '' : 'es'}.` };
  }
  if (action !== 'start') return { text: 'Monitor\'s action is start, list, read or stop.', error: true };
  const r = await monitors.start(args, { cwd, jobs, bypass });
  if (r.error) return { text: r.error, error: true };
  const m = r.monitor;
  return { text: `Watching: ${m.id} watches ${m.label}. ${m.pattern ? 'Each line that matches' : 'Each new line'} comes to you as news, a batch every ${Math.round(monitors.flushMs / 1000)} s at most, while you work and after your reply; it ends after ${Math.round((m.until - m.started) / 60_000)} min or ${m.max} matches. Monitor with action stop and id ${m.id} ends it sooner.` };
}
