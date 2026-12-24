// Loops that go on after their window closed (21 Dec 2026, the owner's pick for "when you close a window": "Keep them
// running"). Before, a loop ended with its window. Now the window leaves its open loops in the post (<home>/loops/keep-…, with
// their runs' files) for a small process of their own (`hearth loops-keep`), with no window: the same engine (loops.mjs), the
// same limits (24 hours, $5 with what the window had spent, each loop's own), the same files, so every Loops page and `hearth
// loops` shows and steers them. One process does it for every window that closes: it looks at the post every 2 s, and one is
// started only when none is there. It ends once they have all ended, and leaves their last state for the Loops page (3 days, or
// Clear).
// Only where a run reaches its model without the window: a service (/remote) or a server given with --url. A model loaded on
// this Mac goes with the window, and so do its loops, as before. HEARTH_CODE_LOOPS_KEEP=off: as before everywhere.
//
// Set days (the same day: "schdule loops"): a loop for every Monday has to be there on Monday. Where its process went with it
// still open (the Mac restarted, a window was killed), its last state is put in the post too and a process started for it
// (bringBack): as a window opens, and as a Terminal opens (the launcher's on_open). Never from a login item: macOS lets what one
// starts read no Desktop folder (door.mjs). A time that passed meanwhile runs once. After an update of the app the process
// starts the new one in its place, when no run is going (as the door does).
//
// A loop that never stops (23 Dec 2026, "a loop that is truly a loop"): the window gives it to this process before its first run
// (handOver), so the window closing or crashing cuts none of its runs, and the Loops page follows it here. It is brought back like
// one on set days, and the door's login item looks every 5 minutes (wakeLoops: Terminal opens on loops-start.command). The process
// keeps the Mac awake while a loop is on (awake.mjs), and a run that was cut off tells the next where it had got to (loops.mjs carryOf).
// Every loop since 24 Dec 2026 (the owner's pick "Closing the window keeps the run"): given over before its first run the same way,
// so the hand-over of a closing window above is only for what could not go before (a loop made a moment ago).
import { chmodSync, mkdirSync, renameSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { HOME } from '../../../models/index.mjs';
import { selfCommand } from './sessions.mjs';
import { Loops, alive, asHanded, dirOf, isOpen, loopsDir, listBoards, longLived, readState, toBringBack } from './loops.mjs';
import { keepAwake } from './awake.mjs';
import { noted } from '../quiet.mjs';
import { serversSeen } from '../agent/activity.mjs';

const HANDED = 'handed.json';
const DAY = 24 * 3_600_000;
const NEEDS_MS = DAY; // a question nobody answered for a day: a no, or the process would wait for ever (that loop stops, unless it has set days)
const POST_MS = 2000; // how often the process looks at the post
const isOff = (v) => /^(off|0|false|no)$/i.test(String(v ?? ''));
const keyOf = (reach) => `${reach?.url ?? ''} ${reach?.where ?? ''}`;

// ---- the post ----
// What waits to be taken: a folder a hand-over, claimed by its new name. One whose taker went before it was done is there again.
function postNow(home) {
  let names = [];
  try { names = readdirSync(loopsDir(home)); } catch { return []; }
  const out = [];
  for (const name of names.sort()) {
    const m = /^keep-.*?(?:\.taken-(\d+))?$/.exec(name);
    if (!m || (m[1] && alive(Number(m[1])))) continue;
    const dir = join(loopsDir(home), name);
    try { out.push({ dir, h: JSON.parse(readFileSync(join(dir, HANDED), 'utf8')) }); } catch { /* being written, or not one of ours */ }
  }
  return out;
}
let posted = 0;
const newPost = (home, pid) => join(loopsDir(home), `keep-${pid}-${Date.now()}-${++posted}`);
// The processes going now that reach a model the same way.
const keepersOf = (home, reach, now = Date.now()) => listBoards(home, { now }).filter((s) => s.background && s.reach && keyOf(s.reach) === keyOf(reach));

// A process for them, on its own: not this window's child, and with nothing of the window's (its socket, its key, the session it ran in).
function startKeeper(arg, { self = selfCommand(), env = process.env, start = spawn, cwd = homedir() } = {}) {
  const own = Object.fromEntries(Object.entries(env).filter(([k]) => !/^(HEARTH_CODE|AGENTIC)_(WINDOW|IN_HOST|LOOP_SPEC|ON_OPEN)/.test(k)));
  const child = start(self[0], [...self.slice(1), 'loops-keep', ...(arg ? [arg] : [])], { cwd, detached: true, stdio: 'ignore', env: { ...own, HEARTH_CODE_NO_UPDATE: '1' } });
  child.on?.('error', (e) => noted('loops keeper', e));
  child.unref?.();
}

// The window's side, called as it closes (loops.mjs leave): its open loops written down with their runs' files, and the process
// started, unless one is there already. reach: how a run gets to the model without this window ({ name, limit, mode, url, slots,
// flows }), or null. Everything here is done at once (no waiting): the window is leaving. Answers how many loops went on.
export function handOffLoops(m, reach, { self = selfCommand(), env = process.env, start = spawn } = {}) {
  if (!reach || isOff(env.HEARTH_CODE_LOOPS_KEEP)) return 0;
  const open = m.open.length;
  if (!open) return 0;
  const loops = m.handed();
  for (const h of m.handles.values()) h.kill();
  m.handles.clear();
  const there = keepersOf(m.home, reach).some((s) => s.pid !== m.pid);
  mkdirSync(loopsDir(m.home), { recursive: true, mode: 0o700 });
  // The runs so far (their lines) go along; a window whose loops never wrote anything has no folder yet.
  const from = dirOf(m.home, m.pid), dir = newPost(m.home, m.pid);
  if (!existsSync(from)) mkdirSync(from, { recursive: true, mode: 0o700 });
  // Written before it is in the post, so what is found there is whole.
  writeFileSync(join(from, HANDED), JSON.stringify({ v: 1, from: m.name, folder: m.folder, nextId: m.nextId, spent: Number(m.spend()) || 0, started: m.started, reach, loops }), { mode: 0o600 });
  renameSync(from, dir);
  if (!there) startKeeper(dir, { self, env, start, cwd: m.folder });
  return open;
}

// One window's loops, given to the process while the window goes on (Loops.tick goOn; every loop since 24 Dec 2026): the same post, with their runs'
// files, before a run of theirs starts (none is under way). Each keeps where it came from (was), so the Loops page follows it.
// Answers how many went.
export function handOver(m, ids, reach, { self = selfCommand(), env = process.env, start = spawn } = {}) {
  if (!reach || isOff(env.HEARTH_CODE_LOOPS_KEEP)) return 0;
  const pick = m.loops.filter((l) => ids.includes(l.id) && isOpen(l) && !l.current && !m.handles.has(l.id));
  if (!pick.length) return 0;
  const t = m.now(), there = keepersOf(m.home, reach).some((s) => s.pid !== m.pid);
  mkdirSync(loopsDir(m.home), { recursive: true, mode: 0o700 });
  // Made under a name the post does not read, then put there whole.
  const part = join(loopsDir(m.home), `part-${m.pid}-${t}-${++posted}`), from = dirOf(m.home, m.pid);
  mkdirSync(part, { recursive: true, mode: 0o700 });
  let files = [];
  try { files = readdirSync(from); } catch {}
  for (const f of files) { const x = /^run-(\d+)-\d+\.jsonl$/.exec(f); if (x && pick.some((l) => l.id === Number(x[1]))) try { renameSync(join(from, f), join(part, f)); } catch {} }
  const loops = pick.map((l) => ({ ...asHanded(l, m.pid, t), was: `${m.pid}:${l.id}` }));
  writeFileSync(join(part, HANDED), JSON.stringify({ v: 1, from: m.name, folder: m.folder, nextId: m.nextId, spent: 0, started: m.started, reach, loops }), { mode: 0o600 });
  renameSync(part, newPost(m.home, m.pid));
  m.loops = m.loops.filter((l) => !pick.includes(l));
  m.changed();
  m.save();
  if (!there) startKeeper(null, { self, env, start, cwd: m.folder });
  return pick.length;
}

// What waits to go on with no process to take it: loops on set days, or that never stop, whose process has gone (the Mac restarted,
// it was killed), and hand-overs no process took. The door's login item looks every 5 minutes (wakeLoops).
export function loopsWaiting(home = HOME) {
  let names = [], n = 0;
  try { names = readdirSync(loopsDir(home)); } catch { return 0; }
  for (const name of names) {
    const pid = Number(name);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    const s = readState(home, pid);
    if (s && !alive(pid, s.beat)) n += toBringBack(s).length;
  }
  for (const { h } of postNow(home)) if (!keepersOf(home, h.reach).length) n += (h.loops ?? []).filter(isOpen).length;
  return n;
}
export const LOOPS_START = (home) => join(home, 'loops-start.command');
function loopsStartText(cmd, agenticHome = process.env.HEARTH_CODE_HOME) {
  const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  return `#!/bin/sh
# Opened in Terminal by hearth code's login item (com.hearth-code.door) when loops that never stop, or run on set days, had lost
# their process (the Mac restarted): they go on from Terminal, so their runs may use your Desktop. This window can be closed.
${agenticHome ? `export HEARTH_CODE_HOME=${q(agenticHome)}\n` : ''}${cmd.map(q).join(' ')} loops-keep --back
exit
`;
}
// The login item's look (door.mjs ensure): loops waiting → Terminal opens on loops-start.command, which runs `hearth loops-keep
// --back` (bringBack). Never the process itself: one a login item starts may not read a project on the Desktop. Once in 15 minutes
// at most, so a loop that cannot go on does not open Terminal every 5. Answers how many wait.
export function wakeLoops(cmd, { home = HOME, env = process.env, now = Date.now(), open = (f) => spawnSync('/usr/bin/open', ['-g', '-a', 'Terminal', f], { timeout: 15_000 }) } = {}) {
  if (isOff(env.HEARTH_CODE_LOOPS_KEEP)) return 0;
  const n = loopsWaiting(home);
  if (!n) return 0;
  const mark = join(loopsDir(home), 'woken');
  let last = 0;
  try { last = Number(readFileSync(mark, 'utf8')) || 0; } catch {}
  if (now - last < 15 * 60_000) return 0;
  const file = LOOPS_START(home);
  writeFileSync(file, loopsStartText(cmd, env.HEARTH_CODE_HOME), { mode: 0o755 });
  chmodSync(file, 0o755);
  writeFileSync(mark, String(now), { mode: 0o600 });
  open(file);
  return n;
}

// Loops on set days whose process has gone, put in the post; and a process for whatever waits there with none to take it (what a
// closing window left a moment ago is its own). Answers how many loops go on again.
export function bringBack({ home = HOME, self = selfCommand(), env = process.env, start = spawn, now = Date.now() } = {}) {
  if (isOff(env.HEARTH_CODE_LOOPS_KEEP)) return 0;
  let names = [], n = 0;
  try { names = readdirSync(loopsDir(home)); } catch { return 0; }
  for (const name of names) {
    const pid = Number(name);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    const s = readState(home, pid);
    if (!s || alive(pid, s.beat)) continue;
    const back = toBringBack(s);
    if (!back.length) continue;
    const from = dirOf(home, pid), rest = s.background ? s.loops.filter((l) => !back.includes(l)) : [];
    const folder = String(s.folder ?? '').replace(/^~(?=\/|$)/, homedir()) || homedir();
    try {
      const loops = back.map((l) => ({ ...asHanded(l, pid, now, { home, why: 'its process had ended (the Mac restarted, or it was stopped)' }), folder: String(l.folder ?? folder).replace(/^~(?=\/|$)/, homedir()) }));
      writeFileSync(join(from, HANDED), JSON.stringify({ v: 1, from: s.name, folder, spent: 0, started: s.started, reach: s.reach, back: true, loops }), { mode: 0o600 });
      renameSync(from, newPost(home, pid)); // two that look at once: one of them gets it
    } catch { continue; }
    n += back.length;
    // Its other loops, over with it, stay to read as before.
    if (rest.length) try { mkdirSync(from, { recursive: true, mode: 0o700 }); writeFileSync(join(from, 'state.json'), JSON.stringify({ ...s, loops: rest }), { mode: 0o600 }); } catch (e) { noted('loops bringBack', e); }
  }
  const started = new Set(); // one process a way to the model
  for (const { dir, h } of postNow(home)) {
    if (started.has(keyOf(h.reach))) continue;
    let late = true;
    try { late = Date.now() - statSync(dir).mtimeMs > 60_000; } catch {}
    if (!late && !(h.back && !keepersOf(home, h.reach, now).length)) continue;
    started.add(keyOf(h.reach));
    startKeeper(dir, { self, env, start });
  }
  return n;
}

// The process: the loops as handed over, ticked until none is open and none is in the post. Answers when it is over (its state
// stays in its folder). from: the folder it was started for; built(): when the app it runs was last built.
export async function runKeeper(from, { home = HOME, pid = process.pid, every = 500, start, now = () => Date.now(), awake = keepAwake(), signals = true, built = () => { try { return statSync(process.execPath).mtimeMs; } catch { return 0; } }, again = null } = {}) {
  const first = postNow(home).find((p) => p.dir === from);
  if (!first && existsSync(String(from ?? '')) === false && !postNow(home).length) { process.stderr.write('hearth loops-keep: nothing to go on with\n'); return 1; }
  const h0 = first?.h ?? postNow(home)[0]?.h;
  if (!h0) return 1;
  const r = h0.reach ?? {};
  const spent = []; // what each window had spent when it closed: its cap was for 24 hours
  rmSync(dirOf(home, pid), { recursive: true, force: true });
  const m = new Loops({
    home, pid, folder: h0.folder, name: h0.from, now, ...(start ? { start } : {}), reach: () => r, awake,
    status: () => ({ on: true, name: r.name ?? 'the model', where: r.where ?? 'its service', limit: r.limit ?? 1, mode: r.mode ?? 'ask', url: r.url ?? null, slots: r.slots ?? 1, local: false, flows: r.flows, levels: r.levels ?? [], level: r.level ?? null, agents: r.agents ?? null, servers: r.where === 'its service' ? serversSeen({ model: r.name }) : [] }),
    spend: () => spent.reduce((n, x) => n + (now() - x.at < DAY ? x.usd : 0), 0),
  });
  m.background = true;
  m.started = h0.started ?? now();
  // Everything in the post for this process: claimed, taken in, written down here, and only then let go.
  const take = () => {
    for (const { dir, h } of postNow(home)) {
      if (keyOf(h.reach) !== keyOf(r)) continue;
      const mine = `${dir.replace(/\.taken-\d+$/, '')}.taken-${pid}`;
      try { renameSync(dir, mine); } catch { continue; }
      mkdirSync(dirOf(home, pid), { recursive: true, mode: 0o700 });
      const ids = new Map(m.takeIn(h.loops ?? []));
      m.nextId = Math.max(m.nextId, h.nextId ?? 0);
      let files = [];
      try { files = readdirSync(mine); } catch {}
      for (const f of files) { const x = /^run-(\d+)-(\d+)\.jsonl$/.exec(f), id = x && ids.get(Number(x[1])); if (id) try { renameSync(join(mine, f), join(dirOf(home, pid), `run-${id}-${x[2]}.jsonl`)); } catch {} }
      spent.push({ at: now(), usd: Number(h.spent) || 0 });
      for (const id of ids.values()) { const l = m.loop(id); if (isOpen(l)) m.say(l, 'state', h.back ? 'its process had ended: it goes on in the background' : 'its window closed: it goes on in the background'); }
      m.changed();
      m.save();
      rmSync(mine, { recursive: true, force: true });
    }
  };
  take();
  const at0 = built();
  return new Promise((resolve) => {
    let timer = null, looked = Date.now(), asked = Date.now();
    const over = (code) => { clearInterval(timer); for (const x of m.handles.values()) x.kill(); m.handles.clear(); m.save(); m.closed = true; if (m.awakeOn) { m.awakeOn = false; awake?.(false); } resolve(code); };
    const look = () => {
      if (Date.now() - looked >= Math.min(POST_MS, every * 4)) { looked = Date.now(); take(); }
      m.tick();
      for (const l of m.needsYou) if (now() - l.current.needs.since > NEEDS_MS) { if (longLived(l)) m.answer(l.id, 'no'); else m.stop(l.id); }
      // The app was updated: the new one goes on with them, once nothing runs.
      if (Date.now() - asked >= Math.min(60_000, every * 120)) {
        asked = Date.now();
        if (built() !== at0 && !m.handles.size && m.open.length && (again ?? handOffLoops)(m, r)) { clearInterval(timer); m.closed = true; resolve(0); return; }
      }
      if (!m.open.length && !m.handles.size) { take(); if (!m.open.length) over(0); }
    };
    timer = setInterval(look, every);
    if (signals) for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => over(0));
    look();
  });
}

// The loops going on with no window now, for the note a new window starts with: how many, and how many wait for you.
export function backgroundNow(home = HOME) {
  const loops = listBoards(home).filter((s) => s.background).flatMap((s) => s.loops ?? []).filter(isOpen);
  return { open: loops.length, needs: loops.filter((l) => l.current?.needs || l.stuck || l.ready).length };
}
