// Remote: your other machines from here (the owner's ask, 19 Dec 2026: "can we also add tools to talk to another machine?
// like my m4 and m2? over tailscale?"; picks "1 · Full", "Both", "Read freely, ask to change").
//
// One tool, by action:
// - machines: who there is (tools/machines.mjs: Tailscale, ~/.ssh/config, your nicknames), online or not;
// - run: one command there, over ssh, with its output and exit code;
// - read / write: a file there (read numbered as Read numbers lines; write makes its folders);
// - copy: a file or a folder between here and there, either way ("m2:~/notes.txt" names the side over there);
// - job: a command there in the background, a job here (Jobs, WaitFor and Monitor work on it as on any job);
// - task: hand a whole task to the other Mac's hearth code (`hearth -p` there, through its door, or over ssh when its
//   door is older), a job here whose end brings its answer.
// A command there ends with its ssh connection (guarded): a timeout, esc or a stopped job here stops it there too. What
// it may do is judged in permissions.mjs (remoteNeeds): what only reads runs, a change asks every time, a secret always.
import { spawn } from 'node:child_process';
import { existsSync, statSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, resolve } from 'node:path';
import { isReadOnly, runsTests } from '../shared/command-words.mjs';
import { capLines } from './jobs.mjs';
import { projectPath } from './fileops.mjs';
import { sshHint } from './ssh.mjs';
import { doorTask } from '../shared/doors.mjs';
import { listMachines, resolveMachine, machineLabel, sshRun, sshArgs, sshBin, sshCheck, remoteCommand, remoteDir, shq } from './machines.mjs';

export const REMOTE = new Set(['Remote']);
const REMOTE_ACTIONS = ['machines', 'run', 'read', 'write', 'copy', 'job', 'task'];
const COPY_MAX = 200 * 1024 * 1024;
// A line of `hearth -p --events` (agent/feed.mjs, whose version 1 this reads): the event, or null for any other line.
const feedLine = (line) => { try { const o = JSON.parse(line); return o && o.v === 1 && typeof o.t === 'string' ? o : null; } catch { return null; } };
const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.max(lo, Math.min(hi, n)) : d; };
const clip = (s, n = 200) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n)}…` : t; };

// A file or a command naming one of the places secrets live (as the sandbox keeps them closed here, sandbox.mjs
// SECRET_FILES): it always asks, whatever it does.
const SECRET = /(?:^|[\s'"=:/~])\.(?:ssh|aws|gnupg|netrc|npmrc|pypirc|password-store|docker\/config\.json|kube\/config|config\/gh|config\/gcloud)(?:\b|\/|$)|\bid_(?:rsa|dsa|ecdsa|ed25519)\b|(?:^|[\s'"/])\.env(?:\.[\w.-]+)?(?=$|[\s'"])|_history\b|Keychains?\b|\bsecurity\s+(?:find|dump|export)-/i;
const namesSecret = (text) => SECRET.test(String(text ?? ''));

// What a Remote call does, for permissions.mjs: 'read' (it only looks: the list, a file read, a command that only reads
// or runs tests), 'change' (anything else: a write, a copy, a command that changes things, a task not in plan mode) or
// 'secret' (it names a place secrets live).
export function remoteNeeds(args = {}) {
  const action = actionOf(args);
  const words = [args.command, args.path, args.from, args.to, args.cwd, args.folder, args.prompt].filter((x) => typeof x === 'string').join(' ');
  if (namesSecret(words)) return 'secret';
  if (action === 'machines' || action === 'read') return 'read';
  if (action === 'run' || action === 'job') {
    const c = String(args.command ?? '').trim();
    return c && (isReadOnly(c) || runsTests(c)) ? 'read' : 'change';
  }
  if (action === 'task') return String(args.mode ?? '').toLowerCase() === 'plan' ? 'read' : 'change';
  return 'change';
}
const actionOf = (args = {}) => {
  const a = String(args.action ?? '').trim().toLowerCase();
  if (REMOTE_ACTIONS.includes(a)) return a;
  return args.prompt ? 'task' : args.content != null ? 'write' : args.from || args.to ? 'copy' : args.command ? 'run' : args.path ? 'read' : 'machines';
};

// The command, so that it ends when the ssh connection does: it runs in the background of a shell that waits for it,
// while a watcher reads the connection's input, which this end keeps open and never writes; when ssh here ends (a time
// limit, esc, a job stopped, the app gone), that input closes and the watcher stops everything the command started
// (sshd gives each connection a group of its own). A program the command sends off on purpose (nohup, a daemon) stays.
// Its exit code is the command's.
export function guarded(command) {
  return [
    'exec 3<&0',
    `(\n${command}\n) </dev/null 3<&- &`,
    'p=$!',
    '( cat <&3 >/dev/null 2>&1; kill -TERM 0 ) >/dev/null 2>&1 &',
    'w=$!',
    'exec 3<&-',
    'wait $p; s=$?',
    'kill $w 2>/dev/null',
    'exit $s',
  ].join('\n');
}

// A path there, as its shell should read it: ~ and ~/… are its home, anything else is taken as written (a relative path
// is from the home folder, or from cwd when given).
function remotePath(p) {
  const t = String(p ?? '').trim();
  if (!t || t === '~') return '"$HOME"';
  if (t.startsWith('~/')) return `"$HOME"/${shq(t.slice(2))}`;
  return shq(t);
}

// The machine named, ready to reach: { m, target } or { error }.
async function reach(name, opts = {}) {
  const r = await resolveMachine(name, opts);
  if (r.error) return { error: r.error };
  const m = r.machine;
  if (m.self) return { error: `${machineLabel(m)} is this machine: use Bash, Read and the other tools here for it.` };
  if (m.online === false) return { error: `${machineLabel(m)} is offline on Tailscale${m.lastSeen ? ` (Tailscale last saw it ${m.lastSeen})` : ''}. Ask the user to wake it or to check Tailscale there; do not keep trying.` };
  return { m, target: m.ssh };
}
// Why ssh did not get there, as tools/ssh.mjs words it (with what to do), else its last line.
const failed = (r, target) => {
  const err = String(r.err ?? '').trim();
  const hint = sshHint(err, { open: true, command: `ssh ${target} true` });
  return `${err.split('\n').filter(Boolean).slice(-3).join('\n')}${hint}`;
};

// ---- the actions --------------------------------------------------------------------------------------------------
async function machinesAction(args) {
  const list = await listMachines();
  if (!list.length) return { text: 'No machines are known: Tailscale did not answer here and ~/.ssh/config names none.' };
  const checks = args.check === true ? await Promise.all(list.map((m) => (m.self || m.online === false ? null : sshCheck(m.ssh, { timeoutMs: 8000 })))) : [];
  const rows = list.map((m, i) => {
    const where = m.self ? 'this machine' : m.online == null ? 'not on Tailscale (from ~/.ssh/config)' : m.online ? 'online' : `offline${m.lastSeen ? `, last seen ${m.lastSeen}` : ''}`;
    const c = checks[i];
    const ssh = m.self ? '' : ` · ssh ${m.ssh}${c ? (c.ok ? ` ✓ (${c.ms} ms)` : ` ✗ ${c.why}`) : ''}`;
    return `${machineLabel(m)} · ${m.os ?? 'system unknown'} · ${where}${m.address ? ` · ${m.address}` : ''}${ssh}`;
  });
  return { text: `${rows.join('\n')}\nName one by its nickname or name: Remote {"action": "run", "machine": "${list.find((m) => !m.self)?.nicks[0] ?? list.find((m) => !m.self)?.name ?? 'm2'}", "command": "…"}.${args.check === true ? '' : ' check: true tries ssh on each.'}` };
}

async function runAction(args, { signal }) {
  const command = String(args.command ?? '').trim();
  if (!command) return { text: 'Remote run needs "command": what to run there.', error: true };
  const t = await reach(args.machine);
  if (t.error) return { text: t.error, error: true };
  const secs = clamp(args.timeout, 1, 600, 120);
  const r = await sshRun(t.target, remoteCommand(guarded(command), { cwd: args.cwd }), { timeoutMs: secs * 1000, signal });
  // What it wrote to stderr too, as Bash shows it (not ssh's own notices about known hosts).
  const err = String(r.err ?? '').split('\n').filter((l) => l.trim() && !/^Warning: Permanently added /.test(l)).join('\n');
  const out = capLines(`${r.out}${err ? `${r.out && !r.out.endsWith('\n') ? '\n' : ''}${err}` : ''}`, 150);
  const where = machineLabel(t.m);
  if (r.stopped) return { text: `Stopped by the user; it was stopped on ${where} too.${out.length ? `\n${out.join('\n')}` : ''}`, error: true };
  if (r.code === 255 && !r.out && !r.timedOut) return { text: `ssh did not get to ${where}:\n${failed(r, t.target)}`, error: true };
  const tail = r.timedOut ? `(stopped after ${secs} s, there too; for a longer one use action job)` : `(exit code ${r.code} on ${where})`;
  const cd = r.code === 2 && args.cwd && /cd:.*(?:no such file|not a directory)|can't cd/i.test(r.err) ? `\n(There is no folder ${args.cwd} on ${where}.)` : '';
  return { text: `${out.join('\n') || '(no output)'}\n${tail}${cd}`, ...(r.code !== 0 || r.timedOut ? { error: true } : {}) };
}

async function readAction(args, { signal }) {
  if (!String(args.path ?? '').trim()) return { text: 'Remote read needs "path": the file there.', error: true };
  const t = await reach(args.machine);
  if (t.error) return { text: t.error, error: true };
  const from = Math.max(1, Math.floor(Number(args.offset) || 1));
  const lim = clamp(args.limit, 1, 2000, 400);
  const script = [
    `f=${remotePath(args.path)}`,
    'if [ -d "$f" ]; then echo "__AC_DIR"; ls -la "$f"; exit 0; fi',
    '[ -f "$f" ] || { echo "__AC_NONE"; exit 3; }',
    'if [ -s "$f" ] && ! grep -Iq . "$f"; then printf "__AC_BINARY %s\\n" "$(wc -c < "$f" | tr -d " ")"; exit 0; fi',
    'printf "__AC_LINES %s\\n" "$(wc -l < "$f" | tr -d " ")"',
    `awk -v a=${from} -v b=${from + lim - 1} 'NR>=a && NR<=b { printf "%6d\\t%s\\n", NR, $0 } NR>b { exit }' "$f"`,
  ].join('\n');
  const r = await sshRun(t.target, remoteCommand(script, { cwd: args.cwd }), { timeoutMs: 60_000, signal });
  const where = machineLabel(t.m);
  if (r.code === 255 && !r.out) return { text: `ssh did not get to ${where}:\n${failed(r, t.target)}`, error: true };
  const lines = r.out.split('\n');
  if (lines[0] === '__AC_NONE') return { text: `There is no file ${args.path} on ${where}.`, error: true };
  if (lines[0] === '__AC_DIR') return { text: `${args.path} on ${where} is a folder:\n${capLines(lines.slice(1).join('\n'), 150).join('\n')}` };
  if (lines[0].startsWith('__AC_BINARY')) return { text: `${args.path} on ${where} is not text (${lines[0].split(' ')[1]} bytes). Copy it here with action copy to look at it.` };
  if (!lines[0].startsWith('__AC_LINES')) return { text: `Could not read ${args.path} on ${where}: ${clip(r.err || r.out, 400)}`, error: true };
  const total = Number(lines[0].split(' ')[1]) || 0;
  const body = lines.slice(1).join('\n').replace(/\n$/, '');
  const shownTo = Math.min(total, from + lim - 1);
  const more = shownTo < total ? `\n(${total} lines; lines ${from}–${shownTo} shown. offset ${shownTo + 1} reads on.)` : '';
  return { text: `${args.path} on ${where}:\n${body || '(empty)'}${more}` };
}

async function writeAction(args, { signal }) {
  if (!String(args.path ?? '').trim()) return { text: 'Remote write needs "path": the file there.', error: true };
  if (args.content == null) return { text: 'Remote write needs "content": the whole text of the file.', error: true };
  const t = await reach(args.machine);
  if (t.error) return { text: t.error, error: true };
  const content = String(args.content);
  const script = `f=${remotePath(args.path)}; mkdir -p "$(dirname "$f")" && cat ${args.append === true ? '>>' : '>'} "$f" && printf "__AC_OK %s\\n" "$(wc -c < "$f" | tr -d " ")"`;
  const r = await sshRun(t.target, remoteCommand(script, { cwd: args.cwd }), { timeoutMs: 120_000, signal, input: content });
  const where = machineLabel(t.m);
  if (r.code === 255 && !r.out) return { text: `ssh did not get to ${where}:\n${failed(r, t.target)}`, error: true };
  const ok = /__AC_OK (\d+)/.exec(r.out);
  if (!ok) return { text: `Could not write ${args.path} on ${where}: ${clip(r.err || r.out || `exit code ${r.code}`, 400)}`, error: true };
  return { text: `${args.append === true ? 'Added to' : 'Wrote'} ${args.path} on ${where} (${Buffer.byteLength(content)} bytes${args.append === true ? `; ${ok[1]} bytes now` : ''}).` };
}

// "m2:~/notes.txt" → { machine: 'm2', path: '~/notes.txt' }; a path here → { path }.
function sideOf(text) {
  const t = String(text ?? '').trim();
  const m = /^([A-Za-z0-9][\w.@-]*):(.*)$/.exec(t);
  return m && !/^[A-Za-z]:[\\/]/.test(t) ? { machine: m[1], path: m[2] || '~' } : { path: t };
}
// A path here for a copy: inside the project, or anywhere in Bypass.
function localSide(cwd, given, bypass) {
  const t = String(given ?? '').trim();
  if (bypass) return { abs: t.startsWith('~/') ? resolve(homedir(), t.slice(2)) : isAbsolute(t) ? t : resolve(cwd, t), shown: t };
  const p = projectPath(cwd, t);
  return p.error ? { error: `${p.error} (in Bypass any folder here may be used)` } : { abs: p.abs, shown: p.rel };
}
// Two programs with the one's output into the other's input: { code, err } of the second (the first's err too).
function pipeTwo(a, b, { signal } = {}) {
  return new Promise((done) => {
    const one = spawn(a.file, a.args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: a.cwd, env: a.env ?? process.env });
    const two = spawn(b.file, b.args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: b.cwd, env: b.env ?? process.env });
    let err = '';
    let bytes = 0;
    let tooBig = false;
    // Piped (so a slow far side holds the near one back), and counted.
    one.stdout.on('data', (c) => {
      bytes += c.length;
      if (bytes > COPY_MAX && !tooBig) { tooBig = true; one.kill('SIGTERM'); two.kill('SIGTERM'); }
    });
    one.stdout.pipe(two.stdin);
    one.stdin.on('error', () => {});
    two.stdin.on('error', () => {});
    // ssh's own input stays open until the copy ends (guarded's watcher on the far side reads it).
    if (!a.holdInput) one.stdin.end();
    one.stderr.on('data', (c) => { err += c; });
    two.stderr.on('data', (c) => { err += c; });
    two.stdout.resume();
    const stop = () => { try { one.kill('SIGTERM'); } catch {} try { two.kill('SIGTERM'); } catch {} };
    signal?.addEventListener('abort', stop, { once: true });
    let firstCode = null;
    one.on('close', (code) => { firstCode = code; if (a.holdInput) { try { one.stdin.end(); } catch {} } });
    two.on('close', (code) => { signal?.removeEventListener('abort', stop); try { one.stdin.end(); } catch {} done({ code: tooBig ? 27 : code ?? 1, first: firstCode, err: err.slice(-4000), bytes, tooBig }); });
    one.on('error', (e) => { err += e.message; });
    two.on('error', (e) => { err += e.message; });
  });
}

async function copyAction(args, { cwd, signal, bypass }) {
  const from = sideOf(args.from);
  const to = sideOf(args.to);
  if (!from.path || !to.path) return { text: 'Remote copy needs "from" and "to": one of them on the other machine, written machine:path ("m2:~/notes.txt"), the other a path here.', error: true };
  if (Boolean(from.machine) === Boolean(to.machine)) return { text: 'Remote copy goes between here and one machine: write exactly one side as machine:path ("m2:~/notes.txt").', error: true };
  const push = Boolean(to.machine);
  const t = await reach(push ? to.machine : from.machine);
  if (t.error) return { text: t.error, error: true };
  const where = machineLabel(t.m);
  const here = localSide(cwd, push ? from.path : to.path, bypass);
  if (here.error) return { text: here.error, error: true };
  const there = push ? to.path : from.path;
  const tarEnv = { ...process.env, COPYFILE_DISABLE: '1' }; // no ._ files from this Mac's tar

  if (push) {
    if (!existsSync(here.abs)) return { text: `There is no ${here.shown} here.`, error: true };
    if (statSync(here.abs).isDirectory()) {
      // A folder: its contents go into the folder named there (made when it is not there).
      const script = `d=${remotePath(there)}; mkdir -p "$d" && tar -xf - -C "$d" && echo __AC_OK`;
      const r = await pipeTwo({ file: 'tar', args: ['-cf', '-', '-C', here.abs, '.'], env: tarEnv }, { file: sshBin(), args: sshArgs(t.target, remoteCommand(script)) }, { signal });
      if (r.tooBig) return { text: `${here.shown} is over ${COPY_MAX / 1024 / 1024} MB packed: copy a smaller part, or use rsync with Remote job.`, error: true };
      return r.code === 0 ? { text: `Copied the folder ${here.shown} into ${there} on ${where} (${(r.bytes / 1024).toFixed(0)} KB packed).` } : { text: `The folder did not copy to ${where}: ${clip(r.err, 600)}`, error: true };
    }
    const size = statSync(here.abs).size;
    if (size > COPY_MAX) return { text: `${here.shown} is ${(size / 1024 / 1024).toFixed(0)} MB, over the ${COPY_MAX / 1024 / 1024} MB a copy takes: use rsync with Remote job.`, error: true };
    // A path there that ends in / (or is a folder there) gets the file by its own name.
    const name = basename(here.abs);
    const script = `f=${remotePath(there)}; case ${shq(there)} in */) f="$f"${shq(name)};; esac; [ -d "$f" ] && f="$f"/${shq(name)}; mkdir -p "$(dirname "$f")" && cat > "$f" && printf "__AC_OK %s\\n" "$f"`;
    const r = await sshRun(t.target, remoteCommand(script), { timeoutMs: 600_000, signal, input: readFileSync(here.abs) });
    const ok = /__AC_OK (.+)/.exec(r.out);
    if (!ok) return { text: `${here.shown} did not copy to ${where}: ${r.code === 255 ? failed(r, t.target) : clip(r.err || r.out, 400)}`, error: true };
    return { text: `Copied ${here.shown} (${size} bytes) to ${ok[1].trim()} on ${where}.` };
  }

  // From there to here.
  const kind = await sshRun(t.target, remoteCommand(`f=${remotePath(there)}; if [ -d "$f" ]; then echo dir; elif [ -f "$f" ]; then printf "file %s\\n" "$(wc -c < "$f" | tr -d " ")"; else echo none; fi`), { timeoutMs: 30_000, signal });
  if (kind.code === 255 && !kind.out) return { text: `ssh did not get to ${where}:\n${failed(kind, t.target)}`, error: true };
  const k = kind.out.trim().split(/\s+/);
  if (k[0] === 'none') return { text: `There is no ${there} on ${where}.`, error: true };
  if (k[0] === 'dir') {
    mkdirSync(here.abs, { recursive: true });
    const r = await pipeTwo({ file: sshBin(), args: sshArgs(t.target, remoteCommand(`tar -cf - -C ${remotePath(there)} .`)), holdInput: true }, { file: 'tar', args: ['-xf', '-', '-C', here.abs], env: tarEnv }, { signal });
    if (r.tooBig) return { text: `${there} on ${where} is over ${COPY_MAX / 1024 / 1024} MB packed: copy a smaller part.`, error: true };
    return r.code === 0 ? { text: `Copied the folder ${there} from ${where} into ${here.shown} (${(r.bytes / 1024).toFixed(0)} KB packed).` } : { text: `The folder did not copy from ${where}: ${clip(r.err, 600)}`, error: true };
  }
  const size = Number(k[1]) || 0;
  if (size > COPY_MAX) return { text: `${there} on ${where} is ${(size / 1024 / 1024).toFixed(0)} MB, over the ${COPY_MAX / 1024 / 1024} MB a copy takes: use rsync with Remote job.`, error: true };
  const r = await sshRun(t.target, remoteCommand(`cat ${remotePath(there)}`), { timeoutMs: 600_000, signal, raw: true, maxChars: COPY_MAX + 1 });
  if (r.code !== 0) return { text: `${there} did not copy from ${where}: ${r.code === 255 ? failed(r, t.target) : clip(r.err, 400)}`, error: true };
  const dest = existsSync(here.abs) && statSync(here.abs).isDirectory() ? resolve(here.abs, basename(there)) : here.abs;
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, r.out);
  return { text: `Copied ${there} from ${where} to ${bypass ? dest : projectRel(cwd, dest)} (${r.out.length} bytes).` };
}
const projectRel = (cwd, abs) => { const p = projectPath(cwd, abs); return p.error ? abs : p.rel; };

// A command there in the background: a job here (Jobs.startTask), its output as it comes, its end news with its exit code.
async function jobAction(args, { jobs }) {
  const command = String(args.command ?? '').trim();
  if (!command) return { text: 'Remote job needs "command": what to run there.', error: true };
  if (!jobs) return { text: 'Background jobs are not available here: use action run.', error: true };
  const t = await reach(args.machine);
  if (t.error) return { text: t.error, error: true };
  const where = machineLabel(t.m);
  const remote = remoteCommand(guarded(command), { cwd: args.cwd });
  const r = jobs.startTask((signal, put) => streamSsh(t.target, remote, { signal, put }), { command: `on ${where}: ${command}`, description: args.description ?? '', kind: 'remote', machine: where });
  if (r.error) return { text: r.error, error: true };
  await new Promise((res) => setTimeout(res, 1500));
  const first = capLines(r.job.out, 30);
  return { text: `Started ${r.job.id} on ${where}: ${command}${r.job.ended ? `\nIt already ended (exit code ${r.job.code}).` : '\nJobs reads what it prints and stops it (there too); WaitFor waits for a line of it or its end; Monitor watches it. You are told when it ends.'}${first.length ? `\nIts first lines:\n${first.join('\n')}` : ''}` };
}
// ssh with its output put into a job as it comes: { code }. The input stays open (guarded's watcher reads it) until the
// command ends; a stop closes the connection, and the command there with it.
function streamSsh(target, command, { signal, put, putErr = put }) {
  return new Promise((done) => {
    let child;
    try { child = spawn(sshBin(), sshArgs(target, command), { stdio: ['pipe', 'pipe', 'pipe'], env: process.env }); } catch (e) { put(e.message); done({ code: 255 }); return; }
    child.stdin.on('error', () => {});
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', put);
    let err = '';
    child.stderr.on('data', (c) => { err += c; putErr(c); });
    const stop = () => { try { child.kill('SIGTERM'); } catch {} setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 2000).unref?.(); };
    signal.addEventListener('abort', stop, { once: true });
    child.on('error', (e) => put(e.message));
    child.on('close', (code, sig) => {
      signal.removeEventListener('abort', stop);
      if (code === 255) putErr(sshHint(err, { open: true, command: `ssh ${target} true` }));
      done({ code: code ?? (sig ? 128 : 1) });
    });
  });
}

// ---- task: the other Mac's hearth code ---------------------------------------------------------------------------
const TASK_MODES = ['plan', 'auto', 'edits', 'ask', 'bypass'];
// One event of the other agent as a line of the job (taskEvent's shape, app/door.mjs).
function taskLine(ev) {
  if (ev.t === 'tool') return `• ${ev.label ?? ev.name}${ev.arg ? ` ${clip(ev.arg, 160)}` : ''}${ev.error ? ` ✗ ${clip(ev.message ?? '', 120)}` : ''}`;
  if (ev.t === 'note' && ev.text) return `· ${clip(ev.text, 300)}`;
  if (ev.t === 'tool-ask') return `? it would ask: ${ev.name ?? ''}${ev.why ? ` (${clip(ev.why, 200)})` : ''}`;
  if (ev.t === 'todos' && Array.isArray(ev.items) && ev.items.length) return `☐ plan: ${ev.items.map((x) => `${x.status === 'done' || x.status === 'completed' ? '✓' : '·'} ${x.text}`).join(' ')}`;
  return null;
}

async function taskAction(args, { jobs }) {
  const prompt = String(args.prompt ?? '').trim();
  if (!prompt) return { text: 'Remote task needs "prompt": the task, as you would write it to hearth code there.', error: true };
  const folder = String(args.folder ?? args.cwd ?? '').trim();
  if (!folder) return { text: 'Remote task needs "folder": the project folder on that machine (~/… is its home), where it works.', error: true };
  if (!jobs) return { text: 'Background jobs are not available here, so a task cannot be handed over.', error: true };
  const t = await reach(args.machine);
  if (t.error) return { text: t.error, error: true };
  const mode = TASK_MODES.includes(String(args.mode ?? '').toLowerCase()) ? String(args.mode).toLowerCase() : 'auto';
  const where = machineLabel(t.m);
  const r = jobs.startTask((signal, put) => runTaskThere({ m: t.m, target: t.target, folder, prompt, mode, signal, put }), { command: `task on ${where} (${mode}, ${folder}): ${clip(prompt, 80)}`, kind: 'task', machine: where });
  if (r.error) return { text: r.error, error: true };
  await new Promise((res) => setTimeout(res, 2500));
  const first = capLines(r.job.out, 20);
  return { text: `Handed the task to ${where}'s hearth code as ${r.job.id} (mode ${mode}, in ${folder}). It works there on its own; Jobs shows its steps and stops it, WaitFor waits for its end, and its answer comes to you when it ends.${first.length ? `\nSo far:\n${first.join('\n')}` : ''}` };
}

// The task, through the door when this Mac keeps a key for it (app/door.mjs taskOnMac), else over ssh (`coding -p --events`
// there). → { code, report }: report is the other agent's last answer (or why it did not run).
async function runTaskThere({ m, target, folder, prompt, mode, signal, put }) {
  let answer = '';
  const onEvent = (ev) => {
    if (ev.t === 'assistant' && ev.text) answer = String(ev.text);
    const line = taskLine(ev);
    if (line) put(`${line}\n`);
  };
  const taskOnMac = doorTask(); // app/door.mjs, when this run loaded it
  let why = '';
  if (taskOnMac && m.tailscale && /^macos$/i.test(m.os ?? '')) {
    try {
      put(`(through ${machineLabel(m)}'s door)\n`);
      const r = await taskOnMac(m.name, { folder, prompt, mode }, { signal, onEvent });
      return { code: r.code, report: answer ? `Its answer:\n${answer}` : `It ended with exit code ${r.code} and no answer.${r.err ? `\n${clip(r.err.trim(), 1500)}` : ''}` };
    } catch (e) {
      if (e.stopped) return { code: 130, report: 'Stopped; it was stopped there too.' };
      why = e.message;
      put(`(the door: ${why}; going over ssh instead)\n`);
    }
  }
  // `coding`, not `hearth`: the other Mac may run a version from before 20 Dec 2026, which has only that name.
  const command = remoteCommand(guarded(`coding -p --events --mode ${mode} --folder ${remoteDir(folder)} ${shq(prompt)}`));
  let buf = '';
  let plain = ''; // what it printed that is not the feed: a hearth code from before --events prints its answer so
  let errText = '';
  const r = await streamSsh(target, command, {
    signal,
    put: (c) => {
      buf += c;
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        const ev = feedLine(line);
        if (ev) onEvent(ev.t === 'tool' ? { t: 'tool', name: ev.name, label: ev.label, arg: ev.arg, error: ev.error, message: ev.view?.message } : ev.t === 'todos' ? { t: 'todos', items: ev.value ?? [] } : ev);
        else if (line.trim()) plain = `${plain}${line}\n`.slice(-8000);
      }
    },
    putErr: (c) => { errText = `${errText}${c}`.slice(-4000); },
  });
  if (signal.aborted) return { code: 130, report: 'Stopped; it was stopped there too.' };
  if (answer) return { code: r.code, report: `Its answer:\n${answer}` };
  if (r.code === 0 && plain.trim()) return { code: 0, report: `Its answer:\n${plain.trim()}` };
  const said = `${errText}\n${plain}`.trim().split('\n').filter((l) => l.trim()).slice(-6).join('\n');
  return { code: r.code || 1, report: `It gave no answer (exit code ${r.code}).${said ? `\n${said}` : ''}${/command not found|not found: coding/.test(said) ? `\n(${machineLabel(m)} has no coding command: install hearth code there first.)` : ''}${why ? `\n(The door first: ${why}.)` : ''}` };
}

// One call of the Remote tool: { text, error? }.
export async function remoteTool(args = {}, { cwd, signal, jobs = null, bypass = false } = {}) {
  try {
    switch (actionOf(args)) {
      case 'machines': return await machinesAction(args);
      case 'run': return await runAction(args, { signal });
      case 'read': return await readAction(args, { signal });
      case 'write': return await writeAction(args, { signal });
      case 'copy': return await copyAction(args, { cwd, signal, bypass });
      case 'job': return await jobAction(args, { jobs });
      case 'task': return await taskAction(args, { jobs });
      default: return { text: `Remote's action is one of ${REMOTE_ACTIONS.join(', ')}.`, error: true };
    }
  } catch (e) {
    return { text: `Remote failed: ${e.message}`, error: true };
  }
}
