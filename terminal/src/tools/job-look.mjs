// What the window's job card shows about a background job (Jobs, jobs.mjs): its lines as a terminal leaves them (a line
// written over with \r shows its last state only), how far it has got when its output says so, and what its processes
// are doing when it prints nothing (CPU, memory, bytes over the network). Read only: nothing here marks a line seen, so
// the model's next look with Jobs still gets every line.
import { execFile } from 'node:child_process';

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;

// The text as a terminal shows it: each line's last \r part (a progress line drawn over itself), colours gone.
export function screenLines(text) {
  if (!text) return [];
  return String(text).replace(ANSI, '').replace(/\n$/, '').split('\n').map((l) => { const parts = l.split('\r').filter((p) => p.length); return parts.length ? parts[parts.length - 1] : ''; });
}

const num = (s) => Number(String(s).replace(/,/g, ''));
const UNITS = { '': 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 };
const bytesOf = (n, u = '') => n * (UNITS[String(u).toUpperCase().replace(/I?B$/, '')] ?? 1);

// How far a job has got, from its newest lines: { pct, done, total, rate, left, files, from } or null. Read: rsync's
// --progress (one file at a time, its to-check count for the whole copy) and --info=progress2, curl's meter, a test run's
// counts, and a plain "47%" or "[12/40]" on the newest line.
export function progressOf(text) {
  const lines = screenLines(String(text ?? '').slice(-8000)).filter((l) => l.trim()).slice(-30).reverse();
  // rsync: "  2097152  70%  1.99MB/s  0:00:00 (xfer#1, to-check=1/4)". A file still under way has no to-check: the whole
  // copy is the newest line that has one. GNU rsync counts to-check down (files left); Apple's openrsync counts it up
  // (files done): told apart by two such lines, or with one by which of the two its xfer# is nearer.
  const RS = /^\s*([\d,]+)\s+(\d{1,3})%\s+([\d.]+\s?[KMGT]?B\/s)\s+(\d+:\d\d(?::\d\d)?)(?:\s+\((?:xfer|xfr)#(\d+),\s*(?:to-check|to-chk|ir-chk)=(\d+)\/(\d+)\))?/;
  const rs = lines.map((l) => RS.exec(l)).filter(Boolean);
  if (rs.length) {
    const now = rs[0], ck = rs.filter((r) => r[7] != null), [a, b] = ck;
    let files = null;
    if (a) {
      const n = num(a[6]), all = num(a[7]), up = b ? num(a[6]) > num(b[6]) : Math.abs(num(a[5]) - n) <= Math.abs(num(a[5]) - (all - n));
      files = { done: up ? n : all - n, total: all };
    }
    // --progress names each file on a line of its own, and its % is that file's: the whole copy goes by files counted.
    // --info=progress2 prints only its one line, whose % is the whole copy's already.
    const whole = Boolean(files) && lines.some((l) => !RS.test(l));
    return { from: 'rsync', pct: whole ? Math.round((files.done / Math.max(1, files.total)) * 100) : num(now[2]), rate: now[3].replace(/\s/g, ''), left: whole ? null : now[4], files: whole ? files : null, done: num(now[1]), filePct: whole && now[7] == null ? num(now[2]) : null };
  }
  for (const l of lines) {
    // curl's meter: "% Total % Received % Xferd Average Dload Upload Total Spent Left Speed"
    const c = /^\s*(\d{1,3})\s+([\d.]+[kMGT]?)\s+(\d{1,3})\s+([\d.]+[kMGT]?)\s+\d+\s+[\d.]+[kMGT]?\s+([\d.]+[kMGT]?)\s+[\d.]+[kMGT]?\s+([\d:-]+)\s+([\d:-]+)\s+([\d:-]+)\s+([\d.]+[kMGT]?)\s*$/.exec(l);
    if (c) return { from: 'curl', pct: num(c[1]), done: bytesOf(parseFloat(c[4]), c[4].replace(/[\d.]/g, '')), total: bytesOf(parseFloat(c[2]), c[2].replace(/[\d.]/g, '')), rate: c[9] + 'B/s', left: /\d/.test(c[8]) ? c[8] : null };
    // a test run's summary: " 12 pass" / " 1 fail" / "Ran 40 tests across 3 files"
    const t = /^\s*(\d+)\s+pass\b/.exec(l);
    if (t) { const f = lines.map((x) => /^\s*(\d+)\s+fail\b/.exec(x)).find(Boolean); return { from: 'tests', pass: num(t[1]), fail: f ? num(f[1]) : 0, pct: null }; }
    const of = /\[\s*(\d+)\s*\/\s*(\d+)\s*\]/.exec(l);
    if (of && num(of[2]) > 0) return { from: 'count', pct: Math.round((num(of[1]) / num(of[2])) * 100), files: { done: num(of[1]), total: num(of[2]) } };
    const p = /(\d{1,3}(?:\.\d+)?)\s?%/.exec(l);
    if (p && num(p[1]) <= 100) return { from: 'line', pct: Math.round(num(p[1])) };
  }
  return null;
}

const run = (file, args) => new Promise((resolve) => { execFile(file, args, { timeout: 3000, maxBuffer: 4 << 20 }, (e, out) => resolve(e && !out ? '' : String(out ?? ''))); });
// job → { at, bytes: { pid: [in, out] }, inR, outR }: the look a speed is measured from. Looks closer than RATE_MS (two
// windows asking at once) keep the speed already measured, never one worked out over a few milliseconds.
const seen = new WeakMap();
const RATE_MS = 750;

const SHELLS = new Set(['zsh', 'bash', 'sh', 'dash', 'fish', '-zsh', '-bash']);

// What a command's processes do now: { procs: [{ pid, cpu, mem, name }], cpu, mem, net }, net being the bytes they moved over
// the network and how fast since the last look (nettop: the user's own processes, no password; a Mac only, else null). Its
// processes are those of its group (run.mjs starts each command as a group of its own), its shell left out when it ran
// anything else. null for a helper or a job that has ended.
export async function activityOf(job) {
  if (!job || job.ended || job.agent || !job.pid) return null;
  // every process with its group, as both macOS and Linux ps write it (their -g means different things)
  const ps = await run('/bin/ps', ['-A', '-o', 'pid=,pgid=,pcpu=,rss=,comm=']);
  const all = ps.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(l)).filter((m) => m && Number(m[2]) === job.pid)
    .map((m) => ({ pid: Number(m[1]), cpu: Number(m[3]), mem: Number(m[4]) * 1024, name: m[5].trim().split('/').pop() }));
  const procs = all.some((p) => !SHELLS.has(p.name)) ? all.filter((p) => !SHELLS.has(p.name)) : all;
  const net = process.platform === 'darwin' ? await run('/usr/bin/nettop', ['-P', '-L', '1', '-x', '-J', 'bytes_in,bytes_out']) : '';
  const bytes = {};
  for (const l of net.split('\n')) { const m = /^(.+)\.(\d+),(\d+),(\d+),/.exec(l); if (m && procs.some((p) => p.pid === Number(m[2]))) bytes[m[2]] = [Number(m[3]), Number(m[4])]; }
  const now = Date.now(), was = seen.get(job);
  let inB = 0, outB = 0, inR = null, outR = null;
  for (const [i, o] of Object.values(bytes)) { inB += i; outB += o; }
  if (was && now - was.at < RATE_MS) ({ inR, outR } = was);
  else {
    for (const [pid, [i, o]] of Object.entries(bytes)) {
      const w = was?.bytes?.[pid], secs = (now - (was?.at ?? now)) / 1000;
      if (w && secs > 0) { inR = (inR ?? 0) + Math.max(0, i - w[0]) / secs; outR = (outR ?? 0) + Math.max(0, o - w[1]) / secs; }
    }
    seen.set(job, { at: now, bytes, inR, outR });
  }
  return { procs: procs.slice(0, 8), cpu: Math.round(procs.reduce((a, p) => a + p.cpu, 0) * 10) / 10, mem: procs.reduce((a, p) => a + p.mem, 0), net: Object.keys(bytes).length ? { in: inB, out: outB, inRate: inR, outRate: outR } : null };
}
