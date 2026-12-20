// The Mac's memory, live in the footer: "● Mac 14.6/16 GB", the dot in
// Activity Monitor's pressure colours. Units are Activity Monitor's (GB =
// 2^30 bytes), so a 16 GB Mac says 16. (A panel beside the welcome box,
// drawn once as the window opened, was taken out on 28 Sep: it went stale.)
import { gib } from '../../../models/index.mjs';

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
