// What is using this Mac's memory (mac-apps.mjs), and how it moved (mac-watch.mjs): the processes added up by the app each
// works for, the past kept once a minute for every window, and the menu's Quit and Close, which act on nothing else.
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { groupProcs, topApps, readProcs } from '../src/app/mac-apps.mjs';
import { macWatch, pastWith, drawnTogether } from '../src/app/mac-watch.mjs';

const MB = 2 ** 20, G = 2 ** 30, MIN = 60_000;
const SAFARI = '/System/Volumes/Preboot/Cryptexes/App/System/Applications/Safari.app/Contents/MacOS/Safari';
const TERM = '/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal';
const PAGE = '/System/Library/Frameworks/WebKit.framework/Versions/A/XPCServices/com.apple.WebKit.WebContent.xpc/Contents/MacOS/com.apple.WebKit.WebContent';
const p = (pid, ppid, path, mb, more = {}) => ({ pid, ppid, path, mem: mb * MB, idle: 0, secs: 60, resp: pid, ...more });
const PROCS = [
  p(0, -1, 'kernel_task', 180), p(438, 1, '/System/Library/PrivateFrameworks/SkyLight.framework/Resources/WindowServer', 340),
  p(500, 1, TERM, 200), p(501, 500, '-zsh', 5, { resp: 500 }),
  p(600, 1, SAFARI, 170), p(601, 1, PAGE, 400, { resp: 600 }), p(602, 1, PAGE, 100, { resp: 600 }),
  p(610, 1, '/Applications/Notes Plus.app/Contents/MacOS/Notes Plus', 60), p(611, 610, '/Applications/Notes Plus.app/Contents/Frameworks/Notes Plus Helper.app/Contents/MacOS/Notes Plus Helper', 15, { resp: 610 }),
  // a window started from Terminal: its page answers to Terminal, and is hearth code's
  p(700, 1, '/x/app/hearth-code', 200, { resp: 500 }), p(701, 700, '/x/app/hearth code Window.app/Contents/MacOS/hearth-code-window', 80, { resp: 500 }), p(702, 1, PAGE, 300, { resp: 500 }),
  p(710, 700, '/x/app/hearth-code', 250, { resp: 500 }), p(711, 700, '/x/app/hearth-code', 240, { resp: 500 }), p(720, 501, '/x/app/hearth-code', 230, { resp: 500 }),
  p(721, 720, '/bin/zsh', 4, { resp: 500 }), p(722, 721, '/x/chrome-headless-shell', 90, { resp: 500 }),
  p(800, 501, 'claude', 300, { resp: 500 }), p(801, 800, '/usr/bin/git', 20, { resp: 500 }),
];
const TITLES = new Map([[710, 'this one'], [711, 'my other tab'], [720, 'in a terminal']]);

test('each process counts for the app it works for: hearth code and Claude Code with what they started, a page for its browser', () => {
  const g = groupProcs(PROCS, { titles: TITLES, self: 710 });
  expect(g.map((x) => [x.id, x.kind, x.mem])).toEqual([['hearth', 'hearth', 1394], ['app:Safari', 'app', 670], ['macos', 'macos', 520], ['claude', 'claude', 320], ['app:Terminal', 'term', 205], ['app:Notes Plus', 'app', 75]]);
  expect(g.reduce((n, x) => n + x.mem, 0)).toBe(PROCS.reduce((n, x) => n + x.mem, 0) / MB); // nothing left out, nothing twice
  const chats = g[0].parts.filter((x) => x.chat).map((x) => [x.name, x.pid, Boolean(x.here)]);
  expect(chats).toEqual([['this one', 710, true], ['my other tab', 711, true], ['in a terminal', 720, false]]);
  expect(g[0].parts.filter((x) => !x.chat).map((x) => [x.name, x.mem, x.count])).toEqual([['The window', 380, 2], ['Background services', 200, 1], ['Test browser', 90, 1], ['Shells', 4, 1]]);
  expect(g.find((x) => x.id === 'app:Notes Plus')).toMatchObject({ path: '/Applications/Notes Plus.app', parts: [{ name: 'The app' }, { name: 'Small helpers' }] });
  // the tail is one row, and holds all the rest
  const top = topApps(g, 3);
  expect(top.at(-1)).toMatchObject({ id: 'rest', name: 'Everything else', mem: 600 });
  expect(top.at(-1).parts.map((x) => x.name)).toEqual(['Claude Code', 'Terminal', 'Notes Plus']);
  expect(topApps(g, 9)).toEqual(g);
});

test.skipIf(process.platform !== 'darwin')('this Mac read for real: this very process is in it, at a size that can be', async () => {
  const l = await readProcs();
  const me = l.find((x) => x.pid === process.pid);
  expect(me.mem).toBeGreaterThan(10 * MB);
  expect(l.length).toBeGreaterThan(50);
  expect(groupProcs(l).find((x) => x.id === 'macos').mem).toBeGreaterThan(100);
});

test('the past: 5 s apart for 5 minutes, 30 s for an hour, 5 minutes for a day, and no further', () => {
  const t0 = Math.floor(1_766_300_000_000 / (30 * MIN)) * 30 * MIN;
  let past = null, ring = [];
  for (let s = 0; s <= 26 * 3600; s += 5) {
    const t = t0 + s * 1000; ring.push([t, s % 10 ? 8 : 10, s === 26 * 3600 - 600 ? 'tight' : 'fine', 0]); if (ring.length > 72) ring.shift();
    if (s % 60 === 0) past = pastWith(past, ring, { hearth: 900 }, t);
  }
  const gap = (a) => [...new Set(a.slice(1, -1).map((x, i) => x[0] - a.slice(1, -1)[i - 1]?.[0]).filter(Boolean))];
  expect([past.m5.length, past.h1.length, past.d1.length, past.a1.length, past.ad.length]).toEqual([62, 121, 289, 60, 144]); // the one under way comes on top
  expect([gap(past.m5), gap(past.h1), gap(past.d1)]).toEqual([[5000], [30_000], [300_000]]);
  expect(past.d1.slice(0, -1).filter((x) => Math.abs(x[1] - 9) > 0.1)).toEqual([]); // the mean of all of it, not of its last ones
  expect(past.d1.filter((x) => x[2] === 'tight').length).toBe(1); // a tight moment is not lost in it
  expect(JSON.stringify(past).length).toBeLessThan(40_000);
  expect(drawnTogether([], 1000)).toEqual([]);
  expect(pastWith({ v: 1, m5: 'x', h1: null }, [], null, t0).m5).toEqual([]); // a file that is not one
});

// Two windows' apps on one home, a clock of ours, no real process looked at, quit or closed.
function setup() {
  const home = mkdtempSync(join(tmpdir(), 'mac-watch-'));
  mkdirSync(join(home, 'open')); writeFileSync(join(home, 'open', '720.json'), '{"id":"a"}'); writeFileSync(join(home, 'open', '710.json'), '{"id":"b"}');
  const c = { t: 1_766_300_000_000, looks: 0, ran: [], killed: [], answer: { ok: true, err: '' }, procs: PROCS };
  const app = (pid) => { const sent = [], said = []; return { sent, said, ...macWatch({ home, pid, now: () => c.t, send: (m) => sent.push(m), said: (x) => said.push(x), look: async () => { c.looks++; return c.procs; }, exec: async (...a) => { c.ran.push(a); return c.answer; }, kill: (x) => c.killed.push(x) }) }; };
  return { home, c, app, done: () => rmSync(home, { recursive: true, force: true }) };
}
const M = { total: 16 * G, avail: 4 * G, free: 1 * G, cached: 3 * G, app: 8 * G, wired: 2 * G, compressed: 1 * G, swapUsed: 0.5 * G, level: 1 };

test('the apps are looked at once a minute, by one window; at every reading while the menu is open; the past is there for a new window', async () => {
  const s = setup();
  try {
    const a = s.app(710), b = s.app(711);
    for (let i = 0; i < 24; i++) { await a.reading({ ...M, swapUsed: (0.5 + i * 0.02) * G }); await b.reading(M); s.c.t += 5000; } // 2 minutes, two windows
    expect(s.c.looks).toBe(2);
    expect(a.sent.at(-1)).toMatchObject({ t: 'mem', mem: { pct: 75, pressure: 'fine' } });
    expect(a.sent.at(-1).apps).toBeUndefined(); // closed: the reading alone
    expect(a.sent.at(-1).swapUp).toBeGreaterThan(0.3);
    const c = s.app(730);
    await c.reading(M); await c.act({ do: 'mem-open', on: true });
    expect(c.sent.at(-1).past.m5.mac.length).toBeGreaterThan(10); // not from nothing
    expect(c.sent.at(-1).apps.list[0]).toMatchObject({ id: 'hearth', name: 'hearth code' });
    expect(JSON.stringify(c.sent.at(-1).apps)).not.toContain('"path"');
    const n = s.c.looks; s.c.t += 5000; await c.reading(M); expect(s.c.looks).toBe(n + 1);
    s.c.t += 30_000; const k = s.c.looks; await c.reading(M); expect(s.c.looks).toBe(k); // the page went away without a word
    expect(JSON.parse(readFileSync(join(s.home, 'mac-memory.json'), 'utf8')).v).toBe(1);
    writeFileSync(join(s.home, 'mac-memory.json'), '{broken'); s.c.t += MIN; await s.app(740).reading(M);
    expect(JSON.parse(readFileSync(join(s.home, 'mac-memory.json'), 'utf8')).m5.length).toBe(1);
  } finally { s.done(); }
});

test('Quit asks the app picked and no other; Close only a conversation of hearth code\'s in another window', async () => {
  const s = setup();
  try {
    const a = s.app(710);
    await a.reading(M); await a.act({ do: 'mem-open', on: true });
    await a.act({ do: 'mem-quit', app: 'app:Safari' });
    expect(s.c.ran.at(-1)[0]).toBe('/usr/bin/osascript');
    expect(s.c.ran.at(-1)[1].at(-1)).toBe('/System/Volumes/Preboot/Cryptexes/App/System/Applications/Safari.app');
    const n = s.c.ran.length;
    for (const app of ['app:Terminal', 'macos', 'hearth', 'claude', 'app:Nope', undefined]) await a.act({ do: 'mem-quit', app });
    expect(s.c.ran.length).toBe(n); // a terminal holds other conversations, macOS is no app, the rest is not there
    s.c.answer = { ok: false, err: 'execution error: Not authorized to send Apple events to Safari. (-1743)' };
    await a.act({ do: 'mem-quit', app: 'app:Safari' });
    expect(a.said.at(-1)).toContain('Automation');
    await a.act({ do: 'mem-close', pid: 720 });
    expect([s.c.killed, a.said.at(-1)]).toEqual([[720], 'Closed. It stays in your conversations.']);
    for (const pid of [710, 711, 600, 438, 0, 1, '720', undefined]) await a.act({ do: 'mem-close', pid });
    s.c.procs = PROCS.map((x) => (x.pid === 720 ? { ...x, path: SAFARI } : x)); // the number went to another program
    await a.act({ do: 'mem-close', pid: 720 });
    expect(s.c.killed).toEqual([720]);
    await a.act({ do: 'mem-monitor' });
    expect(s.c.ran.at(-1)).toEqual(['/usr/bin/open', ['-a', 'Activity Monitor']]);
    expect(existsSync(join(s.home, 'open', '720.json'))).toBe(true);
  } finally { s.done(); }
});
