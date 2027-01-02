// The Mac's memory, live in the footer: "● Mac 14.6/16 GB", the dot in
// Activity Monitor's pressure colours. Units are Activity Monitor's (GB =
// 2^30 bytes), so a 16 GB Mac says 16. (A panel beside the welcome box,
// drawn once as the window opened, was taken out on 28 Sep: it went stale.)
import { execFileSync } from 'node:child_process';

// Activity Monitor's gigabytes (2^30 bytes), which is what "16 GB" means on a Mac.
export const gib = (b) => b / 2 ** 30;

// vm_stat's counts, in bytes, by label ("Pages free").
function vmStat() {
  const out = execFileSync('vm_stat', { encoding: 'utf8' });
  const page = Number(/page size of (\d+) bytes/.exec(out)?.[1] ?? 16384);
  return (label) => Number(new RegExp(`${label}:\\s+(\\d+)`).exec(out)?.[1] ?? 0) * page;
}
const freeOf = (get) => get('Pages free') + get('Pages inactive') + get('Pages speculative') + get('Pages purgeable');

// The Mac's memory as Activity Monitor shows it (kept from models/runtime/memory.mjs when the models on this Mac went,
// 28 Dec 2026; back 2 Jan 2027, the owner: "add the memory indicator back"): the whole of it, what is free, what macOS
// has compressed, the swap in use, and the pressure (1 fine, 2 tight, 4 critical: Activity Monitor's green, yellow,
// red), with Activity Monitor's own rows where vm_stat has them. null off a Mac, or when it can't be read.
export function macMemory() {
  if (process.platform !== 'darwin') return null;
  try {
    const [total, swap, level] = execFileSync('sysctl', ['-n', 'hw.memsize', 'vm.swapusage', 'kern.memorystatus_vm_pressure_level'], { encoding: 'utf8' }).trim().split('\n');
    const get = vmStat();
    const s = /used = ([\d.]+)([KMG])/.exec(swap);
    const fileBacked = get('File-backed pages'), anon = get('Anonymous pages'), purgeable = get('Pages purgeable');
    const am = fileBacked > 0 && anon > 0 ? { free: get('Pages free'), cached: fileBacked + purgeable, app: Math.max(0, anon - purgeable), wired: get('Pages wired down') } : {};
    return {
      total: Number(total),
      avail: freeOf(get),
      compressed: get('Pages occupied by compressor'),
      swapUsed: s ? Number(s[1]) * { K: 2 ** 10, M: 2 ** 20, G: 2 ** 30 }[s[2]] : 0,
      level: Number(level) || 1,
      ...am,
    };
  } catch { return null; }
}

const PRESSURE = { 1: 'fine', 2: 'tight', 4: 'critical' };
export const pressureWord = (m) => PRESSURE[m.level] ?? 'tight';
const gb1 = (b) => gib(b).toFixed(1);
// In use as Activity Monitor counts it (its Memory Used, 20 Dec 2026): all of it but the free pages and the cached
// files; a reading without those rows (an older macOS, a test's) is all but what is free for a model, as before.
export const used = (m) => Math.max(0, m.free != null && m.cached != null ? m.total - m.free - m.cached : m.total - m.avail);

// The footer's live line: "Mac 14.6/16 GB".
export const footerLabel = (m) => `Mac ${gb1(used(m))}/${Math.round(gib(m.total))} GB`;

// The share in use, 0–100.
export const usedPct = (m) => (m.total ? Math.min(100, Math.round((used(m) / m.total) * 100)) : 0);
// The remote footer's chip (screen-footer.jsx), with the share first: "Mac 73% · 11.7/16 GB".
export const macChip = (m) => `Mac ${usedPct(m)}% · ${gb1(used(m))}/${Math.round(gib(m.total))} GB`;

// The window's memory box and its card (bridge.mjs, ui.html): the reading in GB to two places, the rows Activity Monitor
// shows where the reading has them (null where not), and the pressure in words. null with no reading.
export function memOf(m) {
  if (!m?.total) return null;
  const g = (b) => (b == null ? null : Math.round(gib(b) * 100) / 100);
  return { total: g(m.total), used: g(used(m)), pct: usedPct(m), app: g(m.app), wired: g(m.wired), compressed: g(m.compressed), cached: g(m.cached), swap: g(m.swapUsed ?? 0), pressure: pressureWord(m) };
}
