// A task handed over from another Mac, run here (the Remote tool's task, tools/remote.mjs, 19 Dec 2026): the door
// (door.mjs) takes its hello and its prompt, then runTask runs `hearth -p --events` in the folder and mode named and sends
// the run's events back as they come, then how it ended. The Mac that asked letting go stops the run here. there, untilde
// and tilde are the door's own (a folder that answers in time; ~ as this Mac's home, both ways).
import { spawn } from 'node:child_process';
import { F, PROTO, frame, appCommand } from './sessions.mjs';
import { readFeedLine } from '../agent/feed.mjs';

const TASK_MODES = ['plan', 'auto', 'edits', 'ask', 'bypass'];
// The events a task sends back, and of each only what says what happened (a file's whole text stays here).
const TASK_EVENTS = new Set(['tool', 'tool-ask', 'assistant', 'note', 'todos', 'turn-end', 'end']);
function taskEvent(ev) {
  const clip = (x, n) => (typeof x === 'string' ? x.slice(0, n) : undefined);
  if (ev.t === 'tool') return { t: 'tool', name: ev.name, label: clip(ev.label, 60), arg: clip(ev.arg, 200), error: Boolean(ev.error), message: ev.error ? clip(ev.view?.message, 200) : undefined };
  if (ev.t === 'assistant') return { t: 'assistant', text: clip(ev.text, 60_000) };
  if (ev.t === 'note') return { t: 'note', text: clip(ev.text, 400), tone: ev.tone };
  if (ev.t === 'tool-ask') return { t: 'tool-ask', name: ev.name, why: clip(ev.why ?? ev.question, 300) };
  if (ev.t === 'todos') return { t: 'todos', items: Array.isArray(ev.value ?? ev.items) ? (ev.value ?? ev.items).slice(0, 30).map((x) => ({ text: clip(x?.text, 160), status: x?.status })) : [] };
  return { t: ev.t };
}
export async function runTask({ h, prompt, sock, who, mac, startEnv, log, there, untilde, tilde }) {
  const say = (text) => { if (!sock.destroyed) sock.end(frame(F.NOTE, { text })); };
  const task = prompt.trim();
  if (!task) { say('the task came with no prompt'); return; }
  const folder = untilde(String(h.folder ?? '').trim() || '~');
  const mode = TASK_MODES.includes(h.mode) ? h.mode : 'auto';
  if (!(await there(folder, 3000))) { say(`No folder ${h.folder ?? folder} on ${mac || 'that Mac'}.`); return; }
  if (sock.destroyed) return;
  const cmd = appCommand(['-p', '--events', '--mode', mode, '--folder', folder, task], startEnv);
  let child;
  try { child = spawn(cmd[0], cmd.slice(1), { cwd: folder, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...startEnv, HEARTH_CODE_TASK_FROM: String(who ?? '') } }); } catch (e) { say(`the task did not start: ${e.message}`); return; }
  log(`${who} handed over a task in ${tilde(folder)} (${mode})`);
  sock.write(frame(F.NAMED, { v: PROTO, mac, task: true, pid: child.pid, folder: tilde(folder), mode }));
  let buf = '';
  let err = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (c) => {
    buf += c;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const ev = readFeedLine(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (ev && TASK_EVENTS.has(ev.t) && !sock.destroyed) sock.write(frame(F.OUTPUT, taskEvent(ev)));
    }
  });
  child.stderr.on('data', (c) => { err = (err + c).slice(-20_000); });
  const kill = (sig) => { try { process.kill(-child.pid, sig); } catch { try { child.kill(sig); } catch {} } };
  let ended = false;
  child.on('error', (e) => { err += e.message; });
  child.on('close', (code, sig) => {
    ended = true;
    log(`the task from ${who} ended (exit code ${code ?? sig})`);
    if (!sock.destroyed) sock.end(frame(F.ENDED, { code: code ?? (sig ? 128 : 1), err: err.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').slice(-4000) }));
  });
  // The Mac that asked let go: the run here stops with it (its whole group), and is made to after 3 s.
  sock.on('close', () => {
    if (ended) return;
    log(`${who} let go of its task; it is stopped`);
    kill('SIGTERM');
    setTimeout(() => { if (!ended) kill('SIGKILL'); }, 3000).unref?.();
  });
}
