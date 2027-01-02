// The memory menu's readings and buttons (21 Dec 2026, bridge.mjs): each reading of the Mac (every 5 s) goes to the window
// with what is using it (mac-apps.mjs) and how it moved. The past is kept in <home>/mac-memory.json, so a new window has
// it at once: any app with a window writes it, whichever finds it a minute old, so it is written once a minute however
// many are open. The apps are looked at then, and at every reading while the menu is open.
import { readFileSync, readdirSync, mkdirSync, statSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { memOf } from './mac-memory.mjs';
import { readProcs, groupProcs, topApps } from './mac-apps.mjs';
import { writeWhole, findSession } from './store.mjs';
import { stateHome } from '../shared/state-home.mjs';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const OPEN_MS = 25_000; // the page says every 10 s that its menu is still open; one that went away stops saying so
const KEEP_MB = 20; // an app under this is not worth a line in the past
const RANK = { fine: 0, tight: 1, critical: 2 };
const list = (a) => (Array.isArray(a) ? a.filter(Array.isArray) : []);

// Readings [time, GB, pressure, swap, how many] drawn together, one for each `ms`: the mean, the worst pressure, the last time.
export function drawnTogether(points, ms) {
  const by = new Map(), of = (p) => p[4] ?? 1;
  for (const p of points) { const k = Math.floor(p[0] / ms); if (by.has(k)) by.get(k).push(p); else by.set(k, [p]); }
  return [...by.values()].map((g) => { const n = g.reduce((a, p) => a + of(p), 0); return [g.at(-1)[0], Math.round((g.reduce((a, p) => a + p[1] * of(p), 0) / n) * 100) / 100, g.reduce((w, p) => (RANK[p[2]] > RANK[w] ? p[2] : w), 'fine'), g.at(-1)[3] ?? 0, n]; });
}
// The kept ones with the newer in their place: the oldest of the newer may have lost its first readings, so of two for
// the same time the one made of more stays.
function joined(kept, points, ms) {
  const by = new Map(kept.map((p) => [Math.floor(p[0] / ms), p]));
  for (const p of drawnTogether(points, ms)) { const k = Math.floor(p[0] / ms); if ((by.get(k)?.[4] ?? 0) <= p[4]) by.set(k, p); }
  return [...by.values()].sort((a, b) => a[0] - b[0]);
}
// The past with new readings in it: 5 s apart for 5 minutes, 30 s for an hour, 5 minutes for a day; the apps by the
// minute for an hour and every 10 minutes for a day.
export function pastWith(was, readings, apps, now) {
  const since = (a, ms) => a.filter((x) => now - x[0] < ms && x[0] <= now);
  // two windows' readings side by side: one every 5 s is enough
  const m5 = since([...list(was?.m5), ...readings].sort((a, b) => a[0] - b[0]), 5 * MIN + 10_000).reduce((o, p) => { if (!o.length || p[0] - o.at(-1)[0] >= 3000) o.push(p); else if (p !== o.at(-1)) o[o.length - 1] = p; return o; }, []);
  const h1 = since(joined(list(was?.h1), m5, 30_000), HOUR), d1 = since(joined(list(was?.d1), h1, 5 * MIN), DAY);
  const all = [...list(was?.a1), ...(apps ? [[now, apps]] : [])];
  const a1 = since(all, HOUR), ad = list(was?.ad);
  if (apps && (!ad.length || now - ad.at(-1)[0] >= 10 * MIN)) ad.push([now, apps]);
  return { v: 1, at: now, m5, h1, d1, a1, ad: since(ad, DAY) };
}

const run = (cmd, args) => new Promise((done) => execFile(cmd, args, { encoding: 'utf8', timeout: 60_000 }, (e, out, err) => done({ ok: !e, err: String(err || e?.message || '') })));

export function macWatch({ send, said = () => {}, home = process.env.HEARTH_CODE_HOME ?? stateHome(), look = readProcs, exec = run, kill = (pid) => process.kill(pid, 'SIGTERM'), now = Date.now, pid = process.pid } = {}) {
  const file = join(home, 'mac-memory.json');
  const titles = new Map(); // conversation id → its name
  let ring = [], past = null, mem = null, groups = null, at = 0, openAt = 0, looking = null;
  // the file as it is now, read again only once another app wrote it
  let kept = { mtime: null, past: null };
  const read = () => {
    try {
      const mtime = statSync(file).mtimeMs;
      if (mtime !== kept.mtime) { const p = JSON.parse(readFileSync(file, 'utf8')); kept = { mtime, past: p?.v === 1 ? p : null }; }
      return kept.past;
    } catch { return null; }
  };
  const isOpen = () => now() - openAt < OPEN_MS;

  // Each hearth code on this Mac says which conversation it has open (conv-sync.mjs noteOpen): pid → its name.
  function chats() {
    const out = new Map(); let names = [];
    try { names = readdirSync(join(home, 'open')).filter((f) => /^\d+\.json$/.test(f)); } catch { return out; }
    for (const f of names) {
      try {
        const { id } = JSON.parse(readFileSync(join(home, 'open', f), 'utf8'));
        if (!titles.has(id)) { const t = String(findSession(id)?.title ?? '').replace(/\[Image #\d+\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140); if (t) titles.set(id, t); }
        out.set(parseInt(f, 10), titles.get(id) ?? 'New conversation');
      } catch { /* closed as it was read */ }
    }
    return out;
  }
  const lookNow = () => (looking ??= look().then((procs) => { if (procs.length) { groups = groupProcs(procs, { titles: chats(), self: pid }); at = now(); } }).catch(() => {}).finally(() => { looking = null; }));

  function tell() {
    if (!mem) return;
    const p = pastWith(past, ring, null, now()), sw = p.m5;
    const msg = { t: 'mem', mem, swapUp: Math.max(0, Math.round(((sw.at(-1)?.[3] ?? 0) - (sw[0]?.[3] ?? 0)) * 100) / 100) };
    if (isOpen()) {
      msg.past = { m5: { mac: p.m5, apps: p.a1.slice(-7) }, h1: { mac: p.h1, apps: p.a1 }, d1: { mac: p.d1, apps: p.ad } };
      if (groups) msg.apps = { at, list: topApps(groups, 7).map(({ path, ...g }) => g) };
    }
    send(msg);
  }
  // A reading of the Mac (panels-machine.mjs).
  async function reading(m) {
    const v = memOf(m); if (!v) return;
    mem = v;
    const t = now();
    ring = [...ring.filter((p) => t - p[0] < 6 * MIN), [t, v.used, v.pressure, v.swap ?? 0]];
    if (!past) past = read();
    tell();
    const saved = read(), due = !saved || t - saved.at >= MIN || saved.at > t;
    if (!due && saved.at !== past?.at) past = saved; // another window's app wrote it
    if (!due && !isOpen()) return;
    await lookNow();
    if (due) {
      const apps = groups ? Object.fromEntries(groups.filter((g) => g.mem >= KEEP_MB).map((g) => [g.id, g.mem])) : null;
      past = pastWith(saved ?? past, ring, apps, now());
      try { mkdirSync(home, { recursive: true }); writeWhole(file, JSON.stringify(past)); } catch { /* a full disk: the past is this window's alone */ }
    }
    if (isOpen()) tell();
  }

  // The page's buttons. Quit asks the app itself to, as ⌘Q does, so it can still ask about something not saved.
  async function act(m) {
    if (m.do === 'mem-open') { const was = isOpen(); openAt = m.on ? now() : 0; if (m.on && !was) { past = read() ?? past; tell(); await lookNow(); if (isOpen()) tell(); } return; }
    if (m.do === 'mem-monitor') { const r = await exec('/usr/bin/open', ['-a', 'Activity Monitor']); if (!r.ok) said('Activity Monitor did not open', true); return; }
    if (m.do === 'mem-quit') {
      const g = groups?.find((x) => x.id === m.app && x.kind === 'app' && x.path); if (!g) return;
      const r = await exec('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'tell application (item 1 of argv) to quit', '-e', 'end run', g.path]);
      if (!r.ok) said(/-1743/.test(r.err) ? `macOS did not allow it: System Settings › Privacy & Security › Automation` : /-128/.test(r.err) ? `${g.name} stayed open` : `${g.name} did not quit`, true);
      await lookNow(); tell(); return;
    }
    if (m.do === 'mem-close') {
      // looked at again first: the number must still be a conversation of hearth code's, and not one of this window's
      await looking; await lookNow();
      const part = groups?.find((g) => g.id === 'hearth')?.parts.find((p) => p.chat && p.pid === m.pid);
      if (!part || part.here) { said('That conversation is closed already'); tell(); return; }
      try { kill(part.pid); said('Closed. It stays in your conversations.'); } catch { said('It did not close', true); }
      setTimeout(async () => { await lookNow(); tell(); }, 1500).unref?.();
    }
  }
  return { reading, act };
}
