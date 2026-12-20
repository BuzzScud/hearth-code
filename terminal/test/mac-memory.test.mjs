// The Mac's memory, live in the footer only: the words, this Mac's own
// numbers, and the real app (no panel beside the start page since 28 Sep).
import { test, expect } from 'bun:test';
import { needs } from './needs.mjs';
import React from 'react';
import { renderToString } from 'ink';
import { footerLabel, pressureWord, used, usedPct, macChip, memOf } from '../src/app/mac-memory.mjs';
import { StartPage } from '../src/app/start.jsx';
import { macMemory } from '../../models/index.mjs';
import { startFakeServer } from './fake-server.mjs';
import { openTerm } from './term.mjs';
import { setup, T } from './app-setup.mjs';

const G = 2 ** 30;
// This Mac at 13:39 on 28 Sep: Gemma loaded at 16k, 1.4 GB free.
const LOADED = { total: 16 * G, avail: 1.44 * G, compressed: 3.0 * G, swapUsed: 1.07 * G, level: 2 };
// The same Mac after `hearth stop`: Gemma's 7 GB free again.
const FRESH = { ...LOADED, avail: 8.44 * G, level: 1 };
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');

test('the footer says it the way Activity Monitor does, and the pressure has a word', () => {
  expect(footerLabel(LOADED)).toBe('Mac 14.6/16 GB');
  expect(footerLabel(FRESH)).toBe('Mac 7.6/16 GB');
  expect([1, 2, 4].map((level) => pressureWord({ level }))).toEqual(['fine', 'tight', 'critical']);
});

test('the start page says nothing about the memory: that is the footer', () => {
  const out = strip(renderToString(React.createElement(StartPage, { start: { model: 'Gemma 4 12B QAT', effort: 'low', ctx: 32768, cwd: '~', git: 'not a git repository', notes: ['AGENTS.md', 'memory'], recent: [] }, width: 155 }), { columns: 155 }));
  expect(out).toContain('Pick up where you left off');
  expect(out).not.toContain('Mac memory');
  expect(out).not.toContain('does not fit');
  for (const line of out.split('\n')) expect(line.trimEnd().length).toBeLessThanOrEqual(155);
});

// The window's memory box and the remote footer's chip (20 Dec 2026, the owner: "a machine memory monitoring tool… that
// measures the machine's memory", with Activity Monitor beside it): in use as Activity Monitor counts it, all but the free
// pages and the cached files; its rows as it shows them. The owner's M4 at 18:31 that day (vm_stat, 16 KB pages).
const PAGE = 16384;
const M4 = { total: 16 * G, avail: 485853 * PAGE, compressed: 71313 * PAGE, swapUsed: 0, level: 1, free: 96569 * PAGE, cached: (259367 + 29920) * PAGE, app: (457625 - 29920) * PAGE, wired: 129255 * PAGE };
test('in use as Activity Monitor counts it: all but the free pages and the cached files; the chip and the window\'s reading', () => {
  expect(used(M4) / G).toBeCloseTo(16 - (96569 + 259367 + 29920) / 65536, 6); // 10.11 GB, not the 8.59 of total less "free for a model"
  expect(footerLabel(M4)).toBe('Mac 10.1/16 GB');
  expect([usedPct(M4), macChip(M4)]).toEqual([63, 'Mac 63% · 10.1/16 GB']);
  expect(memOf(M4)).toEqual({ total: 16, used: 10.11, pct: 63, app: 6.53, wired: 1.97, compressed: 1.09, cached: 4.41, swap: 0, pressure: 'fine' });
  // a reading without Activity Monitor's rows (an older macOS, a test's): as before, and no rows
  expect(memOf(LOADED)).toEqual({ total: 16, used: 14.56, pct: 91, app: null, wired: null, compressed: 3, cached: null, swap: 1.07, pressure: 'tight' });
  expect([memOf(null), memOf({ total: 0 })]).toEqual([null, null]);
});

test('measured on this Mac: the numbers add up', () => {
  const m = macMemory();
  expect(m.total).toBeGreaterThan(0);
  expect(m.avail).toBeGreaterThanOrEqual(0);
  expect(m.avail).toBeLessThanOrEqual(m.total);
  expect([1, 2, 4]).toContain(m.level);
  // Activity Monitor's rows (macOS 11 and on): each within the whole, and what is in use no more than all but the free pages
  if (m.cached != null) {
    for (const k of ['free', 'cached', 'app', 'wired', 'compressed']) { expect(m[k]).toBeGreaterThanOrEqual(0); expect(m[k]).toBeLessThanOrEqual(m.total); }
    expect(used(m)).toBeLessThanOrEqual(m.total - m.free);
    expect(memOf(m).pct).toBe(usedPct(m));
  }
});

test.skipIf(needs('python3'))('the real app: no memory panel beside the start page; the memory is live in the footer, and a narrow window does not cut the footer short', async () => {
  const { cwd, env } = setup();
  const fake = await startFakeServer([]);
  const t = openTerm({ cwd, cols: 155, rows: 43, env, args: ['--url', fake.url] });
  try {
    await t.waitFor('? for shortcuts'); await t.idle();
    const lines = (await t.lines()).map((l) => l.text);
    expect(lines.filter((l) => !l.includes('? for shortcuts')).join('\n')).not.toContain('Mac memory'); // nowhere on the page
    expect(lines.some((l) => l.includes('squeezed') || l.includes('swap'))).toBe(false);
    const footer = lines.find((l) => l.includes('? for shortcuts'));
    expect(footer).toMatch(/● Mac \d+\.\d\/\d+ GB/);
    t.resize(80, 24); await new Promise((r) => setTimeout(r, 150)); await t.idle(400, 5000);
    const small = (await t.lines()).map((l) => l.text);
    expect(small.find((l) => l.includes('? for shortcuts'))).not.toContain('…');
  } finally { await t.close(); await fake.close(); }
}, T);
