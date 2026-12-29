// What the start says (start-notes.jsx, 9 Oct 2026): the mode the last window left, where the model runs and
// where the helpers run. Before, three notes under the start page, a paragraph each; the owner's picks from four
// designs drawn by the real app: "2 · In the page" (the Menu shows them in its own rows: Model, Mode in red with
// "kept from the last window", Helpers), one line under the Launcher, and one line for a /remote once the page
// has gone. The footer's tip stays.
import { test, expect } from 'bun:test';
import React from 'react';
import { renderToString } from 'ink';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HomePage, homeItems, itemAt, actionsOf } from '../src/app/home-looks.jsx';
import { startLine, remoteNote, helpersWords } from '../src/app/start-notes.jsx';
import { runInPty } from './pty.mjs';
import { T, setup, quit, ON_REMOTE } from './app-setup.mjs';

const h = React.createElement;
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const cells = (s) => [...s].length;
const draw = (props, cols) => strip(renderToString(h(HomePage, props), { columns: cols })).split('\n');
const flat = (t) => t.replace(/\s+/g, ' ');
const NOW = new Date(2026, 9, 9, 13, 10).getTime();
const HELPERS = [
  { label: '/btw and Side jobs', model: 'llama3.2:3b', where: 'service' },
  { label: 'Pictures', model: 'llava:latest', where: 'service' },
  { label: 'Code search', model: 'embeddinggemma:latest', where: 'service' },
  { label: 'Second opinion', model: 'laguna-xs-2.1:q8_0', where: 'service' },
  { label: 'UI design · checks', model: 'Qwen3.6:35B-A3B', where: 'service' },
];
// A window as it says it: Bypass from the last window, hearth answering in 408 ms, five helpers on the service.
const SAID = {
  mode: { kind: 'mode', mode: 'bypass', word: 'bypass permissions' },
  remote: { kind: 'remote', name: 'hearth-4.0 · the hearth service', model: 'hearth-4.0', label: 'the hearth service', where: 'hearth', ms: 408, helpers: HELPERS },
};
const START = {
  model: 'hearth-4.0 · the hearth service', cwd: '~', notes: ['AGENTS.md', 'memory'], now: NOW, local: false,
  mode: 'bypass permissions', modeId: 'bypass', said: SAID,
  recent: Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, title: `Conversation ${i + 1}`, updated: new Date(NOW - (i + 1) * 3600e3).toISOString(), turns: 2 })),
};

test('the Menu says it in its own rows: the model and how fast it answered, the mode kept from the last window in red, the helpers with /profiles', () => {
  const rows = actionsOf(START);
  expect(rows.find((a) => a.id === 'model')).toMatchObject({ label: 'Model · hearth · 408 ms', key: '/model' });
  expect(rows.find((a) => a.id === 'model').does).toContain('your prompts and files go to the hearth service');
  expect(rows.find((a) => a.id === 'mode')).toMatchObject({ label: 'Mode · bypass permissions', after: ' · kept from the last window', key: 'shift+tab', tone: 203 });
  expect(rows.find((a) => a.id === 'helpers')).toMatchObject({ label: 'Helpers · 5 models on the service', key: '/profiles' });
  expect(rows.map((a) => a.id)).toEqual(['new', 'model', 'mode', 'helpers', 'resume', 'archive', 'delete', 'archived', 'settings', 'look']);
  // nothing said yet (or a start on this Mac): the rows as they were
  const plain = actionsOf({ ...START, said: null, modeId: 'ask', mode: 'manual' });
  expect(plain.find((a) => a.id === 'model').label).toBe('Switch model');
  expect(plain.find((a) => a.id === 'mode')).toMatchObject({ label: 'Mode · manual', after: '' });
  expect(plain.find((a) => a.id === 'mode').tone).toBeUndefined();
  expect(plain.some((a) => a.id === 'helpers')).toBe(false);
  // shift+tab moved on: the mode is no longer the one kept, so it no longer says so
  expect(actionsOf({ ...START, modeId: 'auto', mode: 'auto' }).find((a) => a.id === 'mode')).toMatchObject({ label: 'Mode · auto', after: '' });
  // helpers on more than one server
  expect(helpersWords([...HELPERS.slice(0, 2), { label: 'Pictures', model: 'x', where: 'hearth' }])).toBe('3 models elsewhere');
});

test('the Menu with those rows fits every window, never wider than it, and Helpers is an item: a click on it is found, enter opens /profiles', () => {
  for (const [cols, room] of [[149, 41], [120, 50], [100, 21], [80, 17]]) {
    const lines = draw({ start: { ...START, room }, width: cols }, cols);
    expect(lines.length).toBe(room);
    for (const l of lines) expect(cells(l.trimEnd())).toBeLessThanOrEqual(cols);
    const text = lines.join('\n');
    expect(text).toContain('Model · hearth · 408 ms');
    expect(text).toContain('Mode · bypass permissions · kept from the last window');
    expect(text).toContain('Helpers · 5 models on the service');
    const items = homeItems({ ...START, room }, cols);
    const helpers = items.find((it) => it.key === 'act:helpers');
    expect(helpers).toBeTruthy();
    expect(helpers.does).toBe('opens /profiles: which model each helper uses');
    const r = helpers.rects[0];
    expect(itemAt(items, r.row, r.from + 6)?.key).toBe('act:helpers');
    expect(lines[r.row]).toContain('Helpers ·');
  }
});

test('the Launcher\'s one line: whole in a wide window, losing words from the right in a narrow one, never wider than it', () => {
  const text = (w) => startLine(SAID, w).map((p) => p.map((x) => x.t).join('')).join('  ·  ');
  expect(text(149)).toBe('⏵⏵ bypass, kept from the last window  ·  hearth-4.0 on the hearth service, 408 ms  ·  5 helper models on the service');
  expect(text(120)).toBe('⏵⏵ bypass, kept from the last window  ·  hearth-4.0 on the hearth service, 408 ms  ·  5 helper models on the service');
  expect(text(100)).toBe('⏵⏵ bypass  ·  hearth-4.0 on the hearth service, 408 ms  ·  5 helper models on the service');
  expect(text(80)).toBe('⏵⏵ bypass  ·  hearth-4.0 on the hearth service');
  for (const w of [149, 120, 100, 90, 80, 70]) expect(cells(text(w))).toBeLessThanOrEqual(w - 4);
  // the bypass in its red, the rest grey
  expect(startLine(SAID, 149)[0][0]).toMatchObject({ t: '⏵⏵ bypass', c: 'ansi256(203)' });
  // only what was said: a start on this Mac in Bypass, a service at an address
  expect(startLine({ mode: SAID.mode }, 149).map((p) => p.map((x) => x.t).join('')).join('')).toBe('⏵⏵ bypass, kept from the last window');
  const svc = { remote: { ...SAID.remote, name: 'coder:30b · 127.0.0.1:8080', model: 'coder:30b', label: '127.0.0.1:8080', where: 'OpenAI-compatible', ms: 12, helpers: [] } };
  expect(startLine(svc, 149).map((p) => p.map((x) => x.t).join('')).join('')).toBe('coder:30b on 127.0.0.1:8080, 12 ms');
});

test('a /remote once the page has gone: one line, where there were two paragraphs', () => {
  const line = remoteNote(SAID.remote);
  expect(line).toBe('On the remote: hearth-4.0 · the hearth service · hearth · answered in 408 ms · 5 helpers stay on the service');
  expect(cells(`· ${line}`)).toBeLessThanOrEqual(120); // with its mark, one line in the owner's smallest window (120 columns)
  expect(line).toMatch(ON_REMOTE);
  expect(remoteNote({ ...SAID.remote, helpers: [] })).toBe('On the remote: hearth-4.0 · the hearth service · hearth · answered in 408 ms');
});
