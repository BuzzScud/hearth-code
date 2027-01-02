// The window's page in a real browser: the real page (src/window/ui.html) from the real window server (server.mjs), a
// stand-in app behind it, and a headless Chrome clicked and typed into over the DevTools protocol. What the audit
// found broken: the search box typed backwards (made anew at each letter, its caret at the start), rows that looked
// clickable did nothing, and every redraw rebuilt the whole conversation (17 ms on 1,050 items while an answer
// streamed, and a selection in an earlier answer was lost).
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { HOME } from '../../models/index.mjs';
import { runWindow } from '../src/window/server.mjs';
import { meterOf, modelNowOf, effortWords, askBoxOf } from '../src/window/bridge.mjs';
import { useShown } from '../src/app/hearth-usage-card.mjs';
import { askState, askKey } from '../src/app/app-ask.mjs';
import { askedQuestions } from '../src/agent/questions.mjs';
import { viewItem, heldView, stepView, stepWhole } from '../src/window/view.mjs';
import { printedOf } from '../src/app/screen.jsx';
import { knownOf } from '../src/app/start.jsx';
import { saveSession } from '../src/app/store.mjs';
import { findChrome } from '../src/flows/layoutcheck.mjs';
import { needs } from './needs.mjs';

// The stand-in app: says the state in AUDIT_STATE whenever that file changes (and after it the messages in its `also`, such
// as the agent's own events), and writes down every key typed into its terminal and every action the window sends it.
const STAND_IN = `
import net from 'node:net';
import { readFileSync, appendFileSync, statSync } from 'node:fs';
const note = (m) => appendFileSync(process.env.AUDIT_LOG, JSON.stringify(m) + '\\n');
const s = net.connect(process.env.HEARTH_CODE_WINDOW_SOCK);
let seen = 0, inbox = '';
const say = () => { try { const at = statSync(process.env.AUDIT_STATE).mtimeMs; if (at === seen) return; seen = at; const st = JSON.parse(readFileSync(process.env.AUDIT_STATE, 'utf8')); s.write(JSON.stringify({ t: 'state', now: Date.now(), ...st }) + '\\n'); for (const m of st.also ?? []) s.write(JSON.stringify(m) + '\\n'); } catch {} };
// AUDIT_SLOW_NEW: a new tab's app (not the first, its socket ends -2.sock and on) draws only after that many ms
const slow = process.env.AUDIT_SLOW_NEW && /-\\d+\\.sock$/.test(process.env.HEARTH_CODE_WINDOW_SOCK) ? Number(process.env.AUDIT_SLOW_NEW) : 0;
s.on('connect', () => { s.write(JSON.stringify({ t: 'hi', key: process.env.HEARTH_CODE_WINDOW_KEY }) + '\\n'); const go = () => { say(); setInterval(say, 30); }; if (slow) setTimeout(go, slow); else go(); });
s.on('data', (d) => { inbox += d; let i; while ((i = inbox.indexOf('\\n')) >= 0) { const l = inbox.slice(0, i); inbox = inbox.slice(i + 1); try { note({ from: 'socket', ...JSON.parse(l) }); } catch {} } });
process.stdin.setRawMode?.(true);
process.stdin.on('data', (d) => note({ from: 'keys', data: String(d) }));
`;

async function openPage({ env: more = {} } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'window-page-'));
  const log = join(folder, 'got.jsonl'), stateFile = join(folder, 'state.json'), standIn = join(folder, 'stand-in.mjs');
  writeFileSync(log, '');
  writeFileSync(standIn, STAND_IN);
  saveSession(folder, 'conv-tax', { title: 'Fix the tax rounding in checkout', messages: [{ role: 'user', content: 'a' }] });
  saveSession(folder, 'conv-docs', { title: 'Write the README install steps', messages: [{ role: 'user', content: 'a' }] });
  let n = 0;
  const say = async (st) => { writeFileSync(stateFile, JSON.stringify({ ...st, n: ++n })); await Bun.sleep(150); };
  let url = null;
  // Another window asked for (+ New, ⌘N, a chat's ↗) is written down here, never opened.
  const opened = [];
  const done = runWindow({ folder, open: false, command: [process.execPath, standIn], env: { ...process.env, AUDIT_LOG: log, AUDIT_STATE: stateFile, ...more }, onUrl: (u) => { url = u; }, say: () => {}, another: (at, more) => opened.push([at, more]) });
  for (let i = 0; i < 200 && !url; i++) await Bun.sleep(25);
  // The graphics chip in the browser's own process: a sandboxed run has no GPU process of its own.
  const chrome = Bun.spawn([findChrome(), '--headless', '--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--in-process-gpu', '--single-process', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'window-page-chrome-'))}`, '--remote-debugging-port=0', 'about:blank'], { stderr: 'pipe', stdout: 'ignore' });
  let devtools = null;
  const reader = chrome.stderr.getReader();
  for (let text = ''; !devtools;) { const { value, done: end } = await reader.read(); if (end) break; text += new TextDecoder().decode(value); devtools = /DevTools listening on (ws:\S+)/.exec(text)?.[1] ?? null; }
  const ws = new WebSocket(devtools);
  await new Promise((r) => { ws.onopen = r; });
  let seq = 0;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description); };
  const call = (method, params = {}, sessionId) => new Promise((ok, bad) => { const id = ++seq; waiting.set(id, (m) => (m.error ? bad(new Error(m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  const on = (m, p) => call(m, p, sessionId);
  await on('Runtime.enable');
  await on('Emulation.setDeviceMetricsOverride', { width: 1340, height: 860, deviceScaleFactor: 1, mobile: false });
  await on('Page.navigate', { url });
  const js = async (expression) => (await on('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  for (let i = 0; i < 80 && !(await js(`Boolean(document.getElementById('tb'))`)); i++) await Bun.sleep(50);
  const click = async (sel, nth = 0) => {
    const at = await js(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${nth}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (!at) throw new Error(`nothing at ${sel}`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await on('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await Bun.sleep(250);
  };
  // the wheel over the conversation (or what sel names), dy < 0 up, in steps a hand makes
  const wheel = async (dy, sel = '#convo') => {
    const at = await js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    for (let left = Math.abs(dy); left > 0; left -= 2000) await on('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at.x, y: at.y, deltaX: 0, deltaY: Math.sign(dy) * Math.min(2000, left) });
    await Bun.sleep(300);
  };
  const type = async (text) => { for (const ch of text) { await on('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await on('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); } await Bun.sleep(200); };
  const press = async (key, code, shift = false) => { for (const t of ['rawKeyDown', 'keyUp']) await on('Input.dispatchKeyEvent', { type: t, key, windowsVirtualKeyCode: code, modifiers: shift ? 8 : 0 }); await Bun.sleep(150); };
  const got = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const close = async () => { ws.close(); chrome.kill(); writeFileSync(stateFile, '{}'); process.emit('SIGTERM'); await done; };
  return { say, js, click, wheel, type, press, on, got, errors, close, folder, opened };
}

const items = {
  u1: { t: 'user', key: 'u1', text: 'why does checkout round 19.995 down?', cards: [] },
  a1: { t: 'text', key: 'a1', text: 'It rounds with **Math.floor**, so 19.995 becomes 19.99.' },
  d1: { t: 'done', key: 'd1', past: 'Worked', secs: 41, at: 0, usd: 0, steps: 2 },
};
const base = { order: Object.keys(items), items, mode: 'ask', modelName: 'Stand-in', cwdShort: '~/project', input: { value: '', cursor: 0 }, placeholder: 'Ask anything', live: { phase: 'idle' }, files: [{ name: 'cart.mjs', add: 3, del: 1 }], todos: [{ text: 'Fix roundCents', status: 'in_progress' }], stats: {} };

test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the search box types in order and finds; a row that looks clickable does something; a streamed answer keeps the rest of the conversation as it was', async () => {
  const p = await openPage();
  try {
    await p.say(base);
    // Search (⌘K's palette): "tax" stays "tax" and finds the one conversation; a click on it opens it.
    await p.click('[data-act="find"]');
    await p.type('tax');
    expect(await p.js(`document.getElementById('fq').value`)).toBe('tax');
    expect(await p.js(`[...document.querySelectorAll('.pal [data-resume]')].map((e) => e.dataset.resume)`)).toEqual(['conv-tax']);
    await p.click('.pal [data-resume]');
    expect(await p.js(`Boolean(document.getElementById('palscrim'))`)).toBe(false);
    expect(p.got().filter((m) => m.from === 'socket')).toContainEqual({ from: 'socket', t: 'act', do: 'resume', id: 'conv-tax' });
    // The side bar: every row with a hand opens something; the files and to-dos are lists to read.
    await p.click('[data-act="side"]');
    for (let i = 0; i < 40 && (await p.js(`document.querySelectorAll('#side [data-resume]').length`)) < 2; i++) await Bun.sleep(50);
    const rows = await p.js(`[...document.querySelectorAll('#side .row')].map((e) => ({ t: e.textContent.slice(0, 30), hand: getComputedStyle(e).cursor === 'pointer', does: Boolean(e.dataset.resume || e.dataset.act) }))`);
    expect(rows.map((r) => r.t)).toEqual(['Write the README install steps', 'Fix the tax rounding in checko', '✎ cart.mjs+3 −1', '◐Fix roundCents']);
    expect(rows.filter((r) => r.hand !== r.does)).toEqual([]);
    // More than one chat at a time: a chat's ↗ opens it in a window of its own, this one keeps its own (no resume
    // here), and the side bar closes; + New opens a new chat in another window, not /clear here.
    const resumesBefore = p.got().filter((m) => m.do === 'resume').length;
    await p.click('#side [data-newwin]', 1);
    for (let i = 0; i < 40 && !p.opened.length; i++) await Bun.sleep(50);
    expect(p.opened).toEqual([[p.folder, ['--resume', 'conv-tax']]]);
    expect(p.got().filter((m) => m.do === 'resume').length).toBe(resumesBefore);
    expect(await p.js(`document.getElementById('side').classList.contains('open')`)).toBe(false);
    await p.click('[data-act="find"]');
    await p.click('.pal [data-act="newwin"]');
    for (let i = 0; i < 40 && p.opened.length < 2; i++) await Bun.sleep(50);
    expect(p.opened[1]).toEqual([p.folder, []]);
    expect(p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('')).not.toContain('/clear');
    // A streamed answer: the earlier items keep their elements (and a selection in them); the new words come in.
    await p.js(`(() => { window.__first = document.querySelector('.reply'); const r = document.createRange(); r.selectNodeContents(window.__first); getSelection().removeAllRanges(); getSelection().addRange(r); })()`);
    for (const text of ['The', 'The rounding', 'The rounding happens in roundCents.']) await p.say({ ...base, items: {}, live: { phase: 'working', turnStart: Date.now(), tokens: 3, text } });
    expect(await p.js(`document.querySelector('.reply') === window.__first && String(getSelection()).includes('Math.floor')`)).toBe(true);
    expect(await p.js(`document.querySelector('.ch7.live .tail7').textContent`)).toContain('The rounding happens in roundCents.');
    // The answer done: it comes as an item, the part under way goes.
    await p.say({ ...base, order: [...base.order, 'a2'], items: { a2: { t: 'text', key: 'a2', text: 'The rounding happens in roundCents.' } } });
    expect(await p.js(`[document.querySelectorAll('#items .reply').length, document.querySelectorAll('.ch7.live').length, document.getElementById('live').textContent]`)).toEqual([2, 0, '']);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);
// Another session, another tab: shown another tab whose conversation is already loaded, the page kept the old scroll —
// mid-conversation, with "Jump to the latest" to press. Now a conversation shown opens at its latest.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: switching to another tab, or back, opens the conversation at its latest', async () => {
  const p = await openPage();
  try {
    // A long conversation: its top is far from its bottom.
    const many = {}, order = [];
    for (let i = 0; i < 30; i++) {
      order.push('u' + i, 'a' + i);
      many['u' + i] = { t: 'user', key: 'u' + i, text: 'Question number ' + i + ' about the checkout rounding?', cards: [] };
      many['a' + i] = { t: 'text', key: 'a' + i, text: 'Answer number ' + i + '. It rounds with **Math.floor**, so 19.995 becomes 19.99, and the line under it says why that is right for money.' };
    }
    await p.say({ ...base, order, items: many });
    const pos = () => p.js(`(() => { const c = document.getElementById('convo'); return { top: Math.round(c.scrollTop), max: Math.round(c.scrollHeight - c.clientHeight), back: !document.getElementById('back').hidden }; })()`);
    const atLatest = async (what) => {
      for (let i = 0; i < 40 && (await pos()).back; i++) await Bun.sleep(50);
      const at = await pos();
      expect(at.max, what + ': the conversation is tall enough to scroll').toBeGreaterThan(0);
      expect(at.back, what + ': no "Jump to the latest" to press').toBe(false);
      expect(at.max - at.top, what + ': at the bottom').toBeLessThan(40);
    };
    // Opened at its latest: no Jump button.
    await atLatest('the window opens');
    // Scrolled up to read an earlier answer: the button comes, as before.
    await p.wheel(-20_000);
    expect((await pos()).back).toBe(true);
    // Another tab, its conversation loaded: shown, it opens at its latest — not where the scroll was left.
    await p.click('[data-act="newtab"]');
    for (let i = 0; i < 80 && (await p.js(`document.querySelectorAll('.ctab').length`)) < 2; i++) await Bun.sleep(50);
    for (let i = 0; i < 80 && (await p.js(`document.querySelectorAll('#items .reply').length`)) < 2; i++) await Bun.sleep(50);
    await p.wheel(-20_000);
    expect((await pos()).back).toBe(true);
    await p.click('.ctab[data-tab="1"]');
    await atLatest('tab 1 shown again');
    // And the other way: scrolled up here, the tab shown next opens at its latest too.
    await p.wheel(-20_000);
    expect((await pos()).back).toBe(true);
    await p.click('.ctab[data-tab="2"]');
    await atLatest('tab 2 shown');
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// A new conversation is on screen at once: before, the chat left stayed on, dimmed and out of reach, for as long as the
// new tab's app took to start (0.86 s measured), then the new one faded in and the box jumped from the bottom to the
// middle. Now the page draws the new chat's start page itself in the click's next frames, the box glides from where it
// was to its place, the chat left lifts and fades out under it, and the app's first draw fills the page in. Recorded
// every frame from the click, as the eye sees it, with the new tab's app 0.9 s slow.
const recordFrames = `(() => { const rec = window.__rec = [], t0 = window.__t0 = performance.now(), b = document.getElementById('body');
  const tick = () => { const pf = document.getElementById('pframe'), r = pf?.getBoundingClientRect();
    rec.push({ t: Math.round(performance.now() - t0), tabs: document.querySelectorAll('.ctab').length, home: b.classList.contains('homepage'), dim: b.classList.contains('pending') || b.inert || Number(getComputedStyle(b).opacity) < 1,
      ghost: document.querySelectorAll('.glide-ghost').length, ghostOp: Number(document.querySelector('.glide-ghost') ? getComputedStyle(document.querySelector('.glide-ghost')).opacity : 1),
      box: r ? Math.round(r.bottom) : null, cards: document.querySelectorAll('#homeafter .hcard').length, text: [...b.children].filter((c) => !c.classList.contains('glide-ghost')).map((c) => c.textContent).join(' ') });
    if (performance.now() - t0 < 2400) requestAnimationFrame(tick); };
  requestAnimationFrame(tick); })()`;
const framesOf = async (p) => {
  for (let i = 0; i < 80 && (await p.js(`window.__rec.at(-1).t`)) < 2400; i++) await Bun.sleep(50);
  return (await p.js(`window.__rec`)).map((r) => ({ ...r, old: r.text.includes('why does checkout round'), blank: r.text.includes('Starting hearth code') }));
};
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a new conversation is on screen at once, drawn by the page while its app starts; the box glides to its place and the chat left fades out under it; never a blank or dimmed frame', async () => {
  const p = await openPage({ env: { AUDIT_SLOW_NEW: '900' } });
  try {
    // a start page seen once (the window's own first chat, say): the page draws the next one from it
    const start = { model: 'Stand-in', effort: 'high', cwd: '~/project', git: 'branch main, no uncommitted changes', recent: [{ id: 'conv-tax', title: 'Fix the tax rounding in checkout', updated: Date.now() - 60e3, turns: 4 }], convs: 1, memory: { project: 3, you: 2 } };
    await p.say({ ...base, order: [], items: {}, hold: true, start });
    await p.say(base);
    expect(await p.js(`document.getElementById('body').classList.contains('homepage')`)).toBe(false);
    const rest = await p.js(`Math.round(document.getElementById('pframe').getBoundingClientRect().bottom)`);
    await p.js(recordFrames);
    await p.click('[data-act="newtab"]');
    // what the new tab's app draws once it is up, 0.9 s later (the first tab's app says it too, but that tab is not shown now)
    await p.say({ ...base, order: [], items: {}, hold: true, start: { ...start, recent: [{ id: 'conv-new', title: 'Write the README install steps', updated: Date.now(), turns: 1 }, ...start.recent] } });
    const rec = await framesOf(p);
    expect(rec.length).toBeGreaterThan(60);
    // never blank, never dimmed or out of reach
    expect(rec.filter((r) => r.blank || r.dim)).toEqual([]);
    // the new chat's start page, with its cards, comes with the new tab, long before its app has started
    const shown = rec.find((r) => r.tabs === 2);
    expect(shown).toMatchObject({ home: true, cards: 2 });
    expect(shown.t).toBeLessThan(400);
    const appAt = rec.findIndex((r) => r.text.includes('Write the README install steps'));
    expect(appAt).toBeGreaterThan(-1);
    expect(rec[appAt].t - shown.t).toBeGreaterThan(500);
    expect(rec.slice(rec.indexOf(shown)).filter((r) => !r.home)).toEqual([]);
    // the chat left: once the new one shows it is only a fading copy, under the box, gone within a quarter second
    const after = rec.slice(rec.indexOf(shown));
    expect(after.filter((r) => r.old)).toEqual([]);
    expect(after[0].ghost).toBe(1);
    expect(after.filter((r) => r.ghost && r.t - shown.t > 250)).toEqual([]);
    for (let i = 1; i < after.length; i++) if (after[i].ghost && after[i - 1].ghost) expect(after[i].ghostOp).toBeLessThanOrEqual(after[i - 1].ghostOp + 0.001);
    // the box glides up from the bottom to its place on the start page: it only rises, and ends there
    const boxes = after.map((r) => r.box);
    expect(boxes[0]).toBeGreaterThan(boxes.at(-1) + 100);
    expect(Math.abs(boxes[0] - rest)).toBeLessThan(80);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i]).toBeLessThanOrEqual(boxes[i - 1] + 1);
    expect(boxes.filter((b, i) => i && b !== boxes[i - 1]).length).toBeGreaterThan(3);
    expect(await p.js(`document.querySelectorAll('.ctab').length`)).toBe(2);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);
// A saved chat opened in a new tab (the Agents page's Reopen) or a sleeping one woken: an empty chat at once, the box
// where a chat's box is, and its conversation comes in when its app has read it; never the start page, never the chat left.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a saved chat reopened in a new tab shows an empty chat at once and its conversation fills it in, never the start page', async () => {
  const p = await openPage({ env: { AUDIT_SLOW_NEW: '900' } });
  try {
    await p.say({ ...base, order: [], items: {}, hold: true, start: { model: 'Stand-in', cwd: '~/project', recent: [] } });
    await p.say(base);
    await p.js(recordFrames);
    await p.js(`newTab('conv-tax')`);
    await p.say({ ...base, order: ['r1'], items: { r1: { t: 'user', key: 'r1', text: 'Fix the tax rounding in checkout', cards: [] } } });
    const rec = await framesOf(p);
    expect(rec.filter((r) => r.blank || r.dim || r.home)).toEqual([]);
    const shown = rec.find((r) => r.tabs === 2);
    expect(shown.t).toBeLessThan(400);
    const after = rec.slice(rec.indexOf(shown));
    expect(after.filter((r) => r.old)).toEqual([]);
    const filled = after.findIndex((r) => r.text.includes('Fix the tax rounding in checkout'));
    expect(filled).toBeGreaterThan(0);
    expect(after[filled].t - shown.t).toBeGreaterThan(500);
    expect(p.got().filter((m) => m.from === 'socket' && m.do === 'resume')).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The server says which kind a starting tab is (hello's fresh), so nothing is guessed from the last click: two new chats
// asked for at once, one left and come back to while it starts, and a saved one after them each draw as what they are.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: two new chats at once, and one come back to while its app starts, draw their start page; a saved one after them does not', async () => {
  const p = await openPage({ env: { AUDIT_SLOW_NEW: '2500' } });
  const home = () => p.js(`document.getElementById('body').classList.contains('homepage')`);
  const at = async (id) => { for (let i = 0; i < 80 && (await p.js(`S.shownTab`)) !== id; i++) await Bun.sleep(25); return p.js(`S.shownTab`); };
  try {
    await p.say({ ...base, order: [], items: {}, hold: true, start: { model: 'Stand-in', cwd: '~/project', recent: [] } });
    await p.say(base);
    expect(await home()).toBe(false);
    await p.js(`newTab(); newTab()`);
    expect(await at(3)).toBe(3);
    expect(await home()).toBe(true);
    await p.js(`goTab(1)`);
    expect(await at(1)).toBe(1);
    expect(await home()).toBe(false);
    await p.js(`goTab(2)`);
    expect(await at(2)).toBe(2);
    expect(await home()).toBe(true);
    await p.js(`newTab('conv-tax')`);
    expect(await at(4)).toBe(4);
    expect(await home()).toBe(false);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// This Mac's memory beside the model's button: the box says the share in use in the pressure's colour, and a word only
// when something is up. The menu, the model menu's frame, lists what is using it; a click or ↑↓ picks, hovering never
// does; Quit and Close ask first.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the memory box says the share in the pressure\'s colour, and its menu what is using it, app by app', async () => {
  const p = await openPage();
  try {
    const mem = { total: 16, used: 11.73, pct: 73, app: 7.66, wired: 2.21, compressed: 1.22, cached: 3.81, swap: 0, pressure: 'fine' };
    await p.say({ ...base, mem });
    for (let i = 0; i < 40 && (await p.js(`document.getElementById('memb').hidden`)); i++) await Bun.sleep(50);
    const box = () => p.js(`(() => { const b = document.getElementById('memb'), m = document.getElementById('mbtn'), rb = b.getBoundingClientRect(), rm = m.getBoundingClientRect();
      return { text: b.textContent, cls: b.className, fill: b.querySelector('.mxgauge s').style.width, gap: Math.round(rb.left - rm.right), mid: Math.round((rb.top + rb.bottom) / 2 - (rm.top + rm.bottom) / 2), h: Math.round(rb.height), word: !document.getElementById('memw').hidden }; })()`);
    expect(await box()).toEqual({ text: '73%', cls: 'memb', fill: '73%', gap: 6, mid: 0, h: 28, word: false });
    // the pressure's colour and its word; swap in use while all is fine is no news
    await p.say({ ...base, mem: { ...mem, pct: 88, used: 14.1, pressure: 'tight' } });
    expect(await box()).toMatchObject({ text: '88%tight', cls: 'memb warn' });
    await p.say({ ...base, mem: { ...mem, pct: 97, used: 15.5, swap: 2.4, pressure: 'critical' } });
    expect(await box()).toMatchObject({ text: '97%full', cls: 'memb bad', fill: '97%', word: true });
    await p.js(`gotMem({ ...${JSON.stringify(mem)}, pct: 60, swap: 2.4 })`);
    expect(await box()).toMatchObject({ text: '60%', cls: 'memb', fill: '60%' });
    // only swap that grows is: the disk is filling now
    await p.js(`S.memSwapUp = 0.4; gotMem(${JSON.stringify(mem)})`);
    expect(await box()).toMatchObject({ text: '73%spilling to disk', cls: 'memb' });
    await p.js(`S.memSwapUp = 0; gotMem(${JSON.stringify(mem)})`);
    // the menu: under the box, inside the window, the model menu's size and place
    await p.click('#mbtn');
    const model = await p.js(`(() => { const r = document.getElementById('mdrop').getBoundingClientRect(); return [r.width, r.height, r.top]; })()`);
    await p.press('Escape', 27);
    const card = () => p.js(`(() => { const c = document.getElementById('memcard'); if (!c) return null; const r = c.getBoundingClientRect(), b = document.getElementById('memb').getBoundingClientRect(), v = c.querySelector('.pvb');
      return { rows: [...c.querySelectorAll('.it')].map((e) => e.querySelector('.l').textContent + ' ' + e.querySelector('.sz').textContent), on: c.querySelector('.it.cur .l').textContent, name: c.querySelector('.mnm').textContent, tag: c.querySelector('.mxtag')?.textContent ?? null,
        foot: c.querySelector('.pvf').textContent, inside: r.left >= 0 && r.right <= innerWidth, below: r.top >= b.bottom, fits: v.scrollHeight <= v.clientHeight, open: document.getElementById('memb').getAttribute('aria-expanded') }; })()`);
    await p.click('#memb');
    expect(await p.js(`(() => { const r = document.getElementById('memcard').getBoundingClientRect(); return [r.width, r.height, r.top]; })()`)).toEqual(model);
    expect(await card()).toMatchObject({ rows: ['All of it 11.7 GB'], on: 'All of it', name: 'This Mac’s memory', tag: 'Fine', inside: true, below: true, fits: true, open: 'true' });
    expect(await p.js(`[...document.querySelectorAll('#memcard .mxkinds > div')].map((e) => e.textContent)`)).toEqual(['Apps7.7 GB', 'macOS core2.2 GB', 'Squeezed1.2 GB', 'File cache3.8 GB', 'Free0.5 GB', 'On the disk0.0 GB']);
    // what is using it comes with a reading (mac-watch.mjs)
    const one = (id, name, kind, mb, parts) => ({ id, name, kind, mem: mb, idle: 10, count: parts.length, parts: parts.map((x) => ({ key: x.name, idle: 0, count: 1, secs: 8040, ...x })) });
    const list = [one('hearth', 'hearth code', 'hearth', 2100, [{ name: 'The window', mem: 900 }, { name: 'fix the <b>login</b>', mem: 700, chat: true, pid: 41 }, { name: 'my own', mem: 500, chat: true, pid: 42, here: true }]), one('app:Safari', 'Safari', 'app', 930, [{ name: 'Web pages', mem: 930, count: 4 }]), one('app:Terminal', 'Terminal', 'term', 300, [{ name: 'The app', mem: 300 }])];
    await p.js(`(() => { const t = Date.now(), at = [270, 250, 230, 210, 20, 0].map((s) => t - s * 1000); S.memApps = { at: t, list: ${JSON.stringify(list)} };
      S.memPast = { m5: { mac: at.map((x, i) => [x, 10 + i, i === 3 ? 'tight' : 'fine']), apps: at.map((x) => [x, { hearth: 1900, 'app:Safari': 930 }]) }, h1: { mac: at.map((x) => [x, 11, 'fine']), apps: at.map((x) => [x, { hearth: 1900, 'app:Safari': 930 }]) }, d1: { mac: [], apps: [] } }; gotMem(${JSON.stringify(mem)}); })()`);
    expect((await card()).rows).toEqual(['All of it 11.7 GB', 'hearth code 2.1 GB', 'Safari 930 MB', 'Terminal 300 MB']);
    expect(await p.js(`document.querySelector('#memcard .mxsay').textContent`)).toBe('There is room. About 4.3 GB more can be taken. hearth code grew the most lately: +200 MB.');
    expect(await p.js(`document.querySelectorAll('#memcard .mxp path.ln').length`)).toBe(3); // the line in the pressure's two colours, and broken where nothing was read
    // what the page asked of the app: the menu's own acts
    await p.js(`(() => { window.SENT = []; const was = ws.send.bind(ws); ws.send = (x) => { const m = JSON.parse(x); if (String(m.do).startsWith('mem-')) SENT.push(m); else was(x); }; })()`);
    // hovering picks nothing; a click does; a conversation of this window has no ×
    await p.js(`document.querySelector('#memcard [data-mx="app:Safari"]').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 5, clientY: 5 }))`);
    expect((await card()).on).toBe('All of it');
    await p.click('#memcard [data-mx=hearth]');
    expect(await card()).toMatchObject({ on: 'hearth code', name: 'hearth code', tag: '+200 MB lately', foot: 'Close a conversation with its ×. It stays saved.', fits: true });
    expect(await p.js(`[...document.querySelectorAll('#memcard .mxr')].map((e) => [e.querySelector('.nm').textContent, e.querySelector('.nt').textContent, Boolean(e.querySelector('.x'))])`)).toEqual([['The window', '', false], ['fix the <b>login</b>', '2 h 14 m', true], ['my own', 'this window', false]]);
    await p.click('#memcard [data-mxclose="41"]');
    expect((await card()).foot).toBe('Close this conversation? It stays saved; a reply under way stops.CancelClose');
    await p.press('Escape', 27); // backs out of the question, the menu stays
    expect(await card()).toMatchObject({ on: 'hearth code', foot: 'Close a conversation with its ×. It stays saved.' });
    await p.click('#memcard [data-mxclose="41"]');
    await p.click('#memcard [data-mxyes]');
    await p.press('ArrowDown', 40);
    expect(await card()).toMatchObject({ on: 'Safari', foot: 'Quitting frees about 930 MBQuit Safari…' });
    await p.click('#memcard [data-mxquit]');
    await p.click('#memcard [data-mxno]');
    await p.click('#memcard [data-mxquit]');
    await p.click('#memcard [data-mxyes]');
    await p.press('ArrowDown', 40);
    expect((await card()).foot).toBe('Your terminal windows run in it: close a tab there.'); // quitting it would end them all: not offered
    expect((await p.js(`SENT`)).filter((m) => m.do !== 'mem-open')).toEqual([{ t: 'act', do: 'mem-close', pid: 41 }, { t: 'act', do: 'mem-quit', app: 'app:Safari' }]);
    // how far back stays picked
    await p.click('#memcard [data-mxr=h1]');
    expect(await p.js(`[S.memRange, localStorage.getItem('hc-mem-range')]`)).toEqual(['h1', 'h1']);
    // Escape closes it; a click outside too; the model's menu and this one never show together
    await p.press('Escape', 27);
    expect([await card(), await p.js(`document.getElementById('memb').getAttribute('aria-expanded')`)]).toEqual([null, 'false']);
    await p.click('#memb');
    expect(await card()).not.toBeNull();
    const out = await p.js(`(() => { const r = document.getElementById('convo').getBoundingClientRect(), x = r.left + 24, y = r.bottom - 24; return { x, y, card: Boolean(document.elementFromPoint(x, y)?.closest('#memcard')) }; })()`);
    expect(out.card).toBe(false); // the conversation's lower left, clear of the menu
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.on('Input.dispatchMouseEvent', { type, x: out.x, y: out.y, button: 'left', clickCount: 1 });
    await Bun.sleep(250);
    expect(await card()).toBeNull();
    await p.click('#memb');
    await p.click('#mbtn');
    expect([await card(), await p.js(`Boolean(document.getElementById('mdrop'))`), await p.js(`document.getElementById('memb').classList.contains('open')`)]).toEqual([null, true, false]);
    await p.press('Escape', 27);
    // no reading for 30 s: quiet, and it says so
    await p.js(`S.memAt = Date.now() - 31000; paintMem()`);
    expect(await box()).toMatchObject({ text: '—no reading', cls: 'memb stale', fill: '0%' });
    await p.js(`gotMem(${JSON.stringify(mem)})`);
    // any width: the title bar's left, middle and right never meet, and the box stays right of the model's button
    for (const width of [1340, 1100, 900, 760]) {
      await p.on('Emulation.setDeviceMetricsOverride', { width, height: 860, deviceScaleFactor: 1, mobile: false });
      await Bun.sleep(250);
      const bar = await p.js(`(() => { const tb = document.getElementById('tb'), l = tb.querySelector('.l').lastElementChild.getBoundingClientRect(), r = tb.querySelector('.r').firstElementChild.getBoundingClientRect();
        const mid = ['#aslot .abox', '#uslot > *', '#mbtn', '#memb'].map((q) => document.querySelector(q)?.getBoundingClientRect()).filter((e) => e && e.width);
        return { leftOk: l.right + 8 <= Math.min(...mid.map((e) => e.left)), rightOk: Math.max(...mid.map((e) => e.right)) + 8 <= r.left, order: document.getElementById('memb').getBoundingClientRect().left >= document.getElementById('mbtn').getBoundingClientRect().right }; })()`);
      expect(bar, 'at ' + width + ' px').toEqual({ leftOk: true, rightOk: true, order: true });
    }
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The reader's place holds while a part rolls up above them. The page's own anchor (chat/steps.js chatStay) is used: the
// element under the top edge is remembered, the fold happens (a part closing on its own 10 s after it ended), and the
// scroll is put back so the reader looks at the same row.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: what the reader is looking at does not move when a part above rolls up', async () => {
  const p = await openPage();
  try {
    // a long conversation, then the reader scrolls to a fixed place in it
    const many = {}, order = [];
    for (let i = 0; i < 30; i++) {
      order.push('u' + i, 'a' + i);
      many['u' + i] = { t: 'user', key: 'u' + i, text: 'Question number ' + i + ' about the checkout rounding?', cards: [] };
      many['a' + i] = { t: 'text', key: 'a' + i, text: 'Answer number ' + i + '. It rounds with **Math.floor**, so 19.995 becomes 19.99, and the line under it says why that is right for money.' };
    }
    await p.say({ ...base, order, items: many });
    await Bun.sleep(300);
    await p.wheel(-(await p.js(`Math.round(document.getElementById('convo').scrollHeight / 2)`)));
    // the page's own anchor: the row under the top edge and where it sits
    const probe = () => p.js(`(() => { const c = document.getElementById('convo'); const a = chatStay.anchorOf(c); return a ? { key: a.el.dataset.k ?? '', y: Math.round(a.y), top: Math.round(c.scrollTop) } : null; })()`);
    const before = await probe();
    expect(before).not.toBeNull();
    // a redraw that takes height out above the reader: the conversation is drawn again with the top items gone from
    // view is not the case here — instead the same draw runs while a box above folds (the fold takes 3 s after an
    // answer ends; this conversation's answers ended long ago, so any fold due happens now)
    await p.say({ ...base, order, items: many });
    await Bun.sleep(4000);
    const after = await probe();
    console.log('anchor before', JSON.stringify(before), 'after', JSON.stringify(after));
    // the row under the top edge is the same row, at the same place: the reader was not moved
    expect(after.key).toBe(before.key);
    expect(Math.abs(after.y - before.y)).toBeLessThan(2);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);


// The status line written again keeps the conversation where it was. In the window's WebKit each status write (four
// times a second while it works) pulled a conversation pinned to its bottom up 18 px until the next draw pinned it
// back. Chrome does not do that by itself, so here the status line's write moves the scroll the way WebKit did,
// through the page's own putStatus: pinned, it stays pinned; scrolled up, it stays where the reader left it.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the status line written again never moves the conversation', async () => {
  const p = await openPage();
  try {
    const many = {}, order = [];
    for (let i = 0; i < 20; i++) {
      order.push('u' + i, 'a' + i);
      many['u' + i] = { t: 'user', key: 'u' + i, text: 'Question number ' + i + ' about the checkout rounding?', cards: [] };
      many['a' + i] = { t: 'text', key: 'a' + i, text: 'Answer number ' + i + '. It rounds with **Math.floor**, so 19.995 becomes 19.99.' };
    }
    await p.say({ ...base, order, items: many, live: { phase: 'working', turnStart: Date.now(), tokens: 5, thinking: 'Reading the cart.' } });
    await Bun.sleep(400);
    // WebKit's move, made by hand: the status line's write scrolls the conversation up 18 px
    const write = (n) => p.js(`(() => {
      const c = document.getElementById('convo');
      const was = window.put;
      window.put = (id, html) => { const r = was(id, html); if (id === 'status') c.scrollTop -= 18; return r; };
      try { putStatus('<div class="ln one"><span class="g ac">Thinking</span><span class="g">${n} tokens</span></div>'); } finally { window.put = was; }
      return { gap: Math.round(c.scrollHeight - c.clientHeight - c.scrollTop), top: Math.round(c.scrollTop) };
    })()`);
    // pinned to the bottom: still at the bottom after each write
    for (let n = 1; n <= 3; n++) expect((await write(n)).gap).toBe(0);
    // scrolled up to read: the place holds
    await p.wheel(-400);
    const at = await p.js(`Math.round(document.getElementById('convo').scrollTop)`);
    await Bun.sleep(800); // the hand off the wheel: WebKit's pull comes with no hand in it
    expect(Math.abs((await write(9)).top - at)).toBeLessThanOrEqual(1);
    expect(await p.js(`document.getElementById('back').hidden`)).toBe(false);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The keyboard and the Mac's reduce-motion setting: the search results and the side bar's conversations could only be
// clicked, and the bar's shine, the caret and the spinner moved whatever the Mac said.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: Enter and Tab work in the search box and the side bar, the row you are on shows a ring, and reduce motion stills the window', async () => {
  const p = await openPage();
  try {
    await p.say({ ...base, input: { value: 'hi', cursor: 2 } });
    const resumes = () => p.got().filter((m) => m.from === 'socket' && m.do === 'resume').map((m) => m.id);
    // Enter in the box opens the first match.
    await p.click('[data-act="find"]');
    await p.type('readme');
    for (let i = 0; i < 40 && !(await p.js(`Boolean(document.querySelector('.pal [data-resume]'))`)); i++) await Bun.sleep(50);
    await p.press('Enter', 13);
    expect(resumes()).toEqual(['conv-docs']);
    expect(p.got().filter((m) => m.from === 'keys' && m.data === '\r')).toEqual([]);
    // In the side bar: Tab from the box goes to the first conversation, which shows a ring; Tab again to the next, and
    // Enter opens it. None of these keys reach the app.
    await p.click('[data-act="side"]');
    for (let i = 0; i < 40 && (await p.js(`document.querySelectorAll('#side [data-resume]').length`)) < 2; i++) await Bun.sleep(50);
    await p.js(`document.getElementById('sq').focus()`);
    await p.press('Tab', 9);
    expect(await p.js(`[document.activeElement.dataset.resume, getComputedStyle(document.activeElement).outlineStyle]`)).toEqual(['conv-docs', 'solid']);
    await p.press('Tab', 9);
    expect(await p.js(`document.activeElement.dataset.resume`)).toBe('conv-tax');
    await p.press('Enter', 13);
    expect(resumes()).toEqual(['conv-docs', 'conv-tax']);
    expect(p.got().filter((m) => m.from === 'keys')).toEqual([]);
    // Closed, the side bar is out of Tab's reach; outside the panels Tab goes to the app again.
    expect(await p.js(`document.getElementById('side').inert`)).toBe(true);
    await p.press('Tab', 9);
    expect(p.got().filter((m) => m.from === 'keys').map((m) => m.data)).toEqual(['\t']);
    // Reduce motion: the spinner is one still mark (Claude Code's ✻). the box is a text field, its caret the Mac's
    // own; the spinner is the reply box's header's (Design 1).
    await p.on('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.say({ ...base, input: { value: 'hi', cursor: 2 }, live: { phase: 'working', turnStart: Date.now(), tokens: 3, text: '' } });
    const marks = [];
    for (let i = 0; i < 4; i++) { marks.push(await p.js(`document.querySelector('.gl8')?.textContent.slice(0, 1)`)); await Bun.sleep(300); }
    expect(new Set(marks)).toEqual(new Set(['✻']));
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// What the UI sweep of found in the window (the real app in this page, on a stand-in service): a reply stopped with esc
// ended "for 1s · done" as if it had finished, a message sent while a reply worked showed nowhere, and the line under the
// title named the mode by its id ("ask"). The end items are the bridge's own (view.mjs viewItem).
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a stopped reply says why, a message sent while it works shows as queued, and the mode has its name', async () => {
  const p = await openPage();
  try {
    const stopped = viewItem({ type: 'done', key: 'd2', reason: 'interrupted', text: 'Interrupted · What should hearth code do instead?', secs: 1.2, at: Date.now() });
    const limit = viewItem({ type: 'done', key: 'd3', reason: 'limit', text: 'Stopped at the step limit', secs: 30, at: Date.now() });
    await p.say({ ...base, order: [...base.order, 'd2', 'd3'], items: { ...items, d2: stopped, d3: limit } });
    const ends = await p.js(`[...document.querySelectorAll('#items .endline')].map((e) => e.textContent)`);
    expect(ends).toHaveLength(3);
    expect(ends[0]).toContain('Worked for 41 s'); // one time format since 19 Dec 2026 (timeOf)
    expect(ends[1]).toContain('■Interrupted · What should hearth code do instead?');
    expect(ends[1]).not.toContain(' for ');
    expect(ends[2]).toContain('Stopped at the step limit · 30 s');
    // no header over a conversation: the footer's button names the mode
    expect(await p.js(`[document.getElementById('top').textContent, document.querySelector('.modes .modeb').textContent, document.querySelector('.modes .modeb').title]`)).toEqual(['', 'Manual', 'Manual: asks before each change · shift+tab cycles']);
    // While it works, a message sent waits for the next step, and the status line says so.
    await p.say({ ...base, live: { phase: 'working', turnStart: Date.now(), tokens: 3 }, queued: 'also check the README' });
    expect(await p.js(`document.getElementById('status').textContent`)).toContain('Waiting to send · 1· goes to hearth code when this step ends1also check the README');
    // a card on the box's top, a row each in full (before: one sand line cut at 60 letters, two messages run together with
    // "·"); Edit and ✕ on each send which one, by place and words
    const long = 'and run the linter after the tests pass so we know nothing else broke, then tell me what changed';
    await p.say({ ...base, live: { phase: 'working', turnStart: Date.now(), tokens: 3 }, queued: 'also check the README · ' + long, queuedList: ['also check the README', long] });
    const card = await p.js(`(() => { const c = document.querySelector('#status .q9'), box = document.getElementById('prompt').getBoundingClientRect(), r = c.getBoundingClientRect(); return { head: c.querySelector('.q9h').textContent, rows: [...c.querySelectorAll('.q9t')].map((e) => e.textContent), buttons: [...c.querySelectorAll('.q9b button')].map((e) => e.textContent), touches: Math.abs(r.bottom - box.top) <= 2, inside: r.left >= box.left && r.right <= box.right, old: document.getElementById('status').textContent.includes('⏵ Queued') }; })()`);
    expect(card).toEqual({ head: 'Waiting to send · 2· goes to hearth code when this step ends', rows: ['also check the README', long], buttons: ['Edit', '✕', 'Edit', '✕'], touches: true, inside: true, old: false });
    await p.click('#status .q9 [data-act="qdrop"]', 1);
    await p.click('#status .q9 [data-act="qedit"]', 0);
    expect(p.got().filter((m) => m.from === 'socket' && /^queued-/.test(m.do ?? '')).map((m) => [m.do, m.i, m.text])).toEqual([['queued-drop', 1, long], ['queued-edit', 0, 'also check the README']]);
    // a / command waits for the reply's end, and the card says so
    await p.say({ ...base, live: { phase: 'working', turnStart: Date.now(), tokens: 3 }, queued: '/compact', queuedList: ['/compact'] });
    expect(await p.js(`document.querySelector('#status .q9h').textContent`)).toBe('Waiting to send · 1· runs when the reply ends');
    // the app hands the model the messages at the front, up to the first command (app-agent.mjs steering): one behind a
    // command waits for the reply too, and the card says just that
    const head = async (list) => { await p.say({ ...base, live: { phase: 'working', turnStart: Date.now(), tokens: 3 }, queued: list.join(' · '), queuedList: list }); return p.js(`document.querySelector('#status .q9h').textContent`); };
    expect(await head(['/compact', 'then check the README'])).toBe('Waiting to send · 2· sends when the reply ends');
    expect(await head(['check the README', '/compact', 'then the docs'])).toBe('Waiting to send · 3· the first goes when this step ends, the rest when the reply ends');
    expect(await head(['check the README', 'and the docs', '!ls'])).toBe('Waiting to send · 3· the first 2 go when this step ends, the rest when the reply ends');
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The new home and the conversation in boxes: the chat box between the greeting and the quick starts, a quick start
// typing its words into it, the chats to pick up and this folder's facts; then your message in a box, the model's
// answer in another, and a reply's steps in one box with a ✓ a row.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the new home puts the chat box in the middle, a quick start types into it, and a reply\'s steps share one box', async () => {
  const p = await openPage();
  try {
    const recent = [{ id: 'conv-tax', title: 'Fix the tax rounding in checkout', updated: new Date(Date.now() - 3 * 3600e3).toISOString(), turns: 4 }];
    await p.say({ ...base, order: [], items: {}, hold: true, start: { model: 'Stand-in', cwd: '~/project', git: 'branch main, 2 changed files', recent, convs: 1, memory: { you: 5, project: 12 } } });
    const home = await p.js(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { order: r('.home').bottom <= r('#pframe').top && r('#pframe').bottom <= r('.hstarts').top, centered: Math.abs(r('#pframe').left - r('.hgrid').left) < 2, starts: [...document.querySelectorAll('.hstart')].map((b) => b.textContent), chats: [...document.querySelectorAll('.hses .t')].map((e) => e.textContent), facts: [...document.querySelectorAll('.hfact')].map((e) => e.textContent), sideways: document.documentElement.scrollWidth > innerWidth }; })()`);
    expect(home).toEqual({ order: true, centered: true, starts: ['Fix a bug', 'Write tests', 'Refactor a file', 'Explain this project', 'Review my changes', 'Make a page'], chats: ['Fix the tax rounding in checkout'], facts: ['Gitmain2 changed files', 'Memory12 here5 about you', 'Chats1 here'], sideways: false });
    await p.click('.hstart', 1);
    // the field holds the words, the caret after them, and the app hears them (act 'input')
    expect(await p.js(`[document.getElementById('ptext').value, document.activeElement.id]`)).toEqual(['Write tests for ', 'ptext']);
    expect(p.got().filter((m) => m.do === 'input').map((m) => [m.value, m.cursor])).toEqual([['Write tests for ', 16]]);
    // the conversation: your message right, the answer left, each a box; the steps in one box, a ✓ a row
    await p.say({ ...base, ...turnState(turnRaw(Date.now() - 60_000), false) });
    const convo = await p.js(`(() => { const you = document.querySelector('.you').getBoundingClientRect(), c = document.getElementById('convo').getBoundingClientRect(); const boxes = [...document.querySelectorAll('#items > .ch7')].map((e) => getComputedStyle(e).backgroundColor); return { right: c.right - you.right < 30, home: document.getElementById('body').classList.contains('homepage'), oneBox: new Set(boxes).size === 1 && boxes.length > 0, marks: [...new Set([...document.querySelectorAll('#items .l7[data-r7] .b7')].map((b) => b.textContent))] }; })()`);
    // a mark says how a step went: • done, ◦ a thought, ✗ failed
    expect(convo).toEqual({ right: true, home: false, oneBox: true, marks: ['•', '◦', '✗'] });
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// the Second opinion's findings never go back on their own. They are a card under the answer, never folded into the reply's
// box, and Check these (on the last reply only) goes to the app as act 'review-send'.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))("in a real browser: the Second opinion's findings sit under the answer with Check these, which goes to the app; an older reply's card has no button", async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000;
    const review = { key: 'n2', rail: true, type: 'note', tone: 'warn', text: 'Second opinion: hearth-9b found 2 things (12 s): … · ctrl+r sends them to the model to check', review: { model: 'hearth-9b', secs: 12, findings: ['cart.mjs: the <b>group</b> class is not styled', 'cart.mjs: the regex breaks the tag'] }, at: t0 + 11_000 };
    const raw = [...turnRaw(t0), { key: 'a2', rail: true, type: 'text', text: 'Fixed: it rounds now.', at: t0 + 10_000 }, review, { key: 'd2', type: 'done', past: 'Worked', secs: 12, at: t0 + 12_000, steps: 6 }];
    await p.say({ ...base, ...turnState(raw, false) });
    const CARD = `(() => { const ks = [...document.querySelectorAll('#items > *')].map((e) => e.dataset.k), c = document.querySelector('#items > [data-k="i:n2"]'); if (!c) return null; const b = c.querySelector('[data-review7]');
      return { after: ks.indexOf('i:n2') === ks.indexOf('i:a2:t') + 1, inBox: c.classList.contains('bx'), head: c.querySelector('.rv7h').textContent, rows: [...c.querySelectorAll('li')].map((l) => l.textContent), button: b ? b.textContent : null }; })()`;
    expect(await p.js(CARD)).toEqual({ after: true, inBox: false, head: '!Second opinion · hearth-9b found 2 things (12 s) · it can be wrong', rows: ['cart.mjs: the <b>group</b> class is not styled', 'cart.mjs: the regex breaks the tag'], button: 'Check these' });
    await p.js(`document.querySelector('[data-review7]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))`);
    await new Promise((r) => setTimeout(r, 300));
    expect(p.got().filter((m) => m.from === 'socket' && m.t === 'act' && m.do === 'review-send').length).toBe(1);
    // a message after it: that reply is not the last any more, so its card keeps what it found and loses the button
    await p.say({ ...base, ...turnState([...raw, { key: 'u3', type: 'user', text: 'thanks', cards: [] }, { key: 'a3', type: 'text', text: 'You are welcome.' }], false) });
    expect(await p.js(CARD)).toMatchObject({ after: true, inBox: false, button: null });
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The home page, tidied again: the line under the greeting says the model as the title bar does; the quick starts end where the chat
// box ends, and the two that need git are not offered without it; every chat's title starts on one line, behind a mark; the folder is
// not said again on its card.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the home page says "hearth 4.0", its quick starts end with the box and fit the folder, and every title starts on one line', async () => {
  const p = await openPage();
  try {
    const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    const recent = [
      { id: 'c1', title: '[Image #1] analyze the image, why did these tools fail? how do we fix it?', updated: ago(1), turns: 3 },
      { id: 'c2', title: 'invesotgate every single part of the hearth repo // then review the file', updated: ago(7), turns: 1, mac: 'work-mac' },
      { id: 'c3', title: 'Got it: you picked option 1, so I will check recent work', updated: ago(8), turns: 2 },
      { id: 'c4', title: '[Image #1] why are sub agents failing? can you look ? and check?', updated: ago(13), turns: 2, mac: 'work-mac' },
    ];
    const start = (git) => ({ model: 'hearth-4.0 · customers.hearth.monster', effort: 'high effort', cwd: '~/Desktop', git, recent, convs: 367, theirs: 116, memory: { you: 39, project: 169 } });
    await p.say({ ...base, order: [], items: {}, hold: true, modelName: 'hearth-4.0 · customers.hearth.monster', cwdShort: '~/Desktop', start: start('not a git repository') }); // as the app says it of a folder with no git (prompt.mjs gitSummary)
    const read = () => p.js(`(() => { const r = (e) => e.getBoundingClientRect(), q = (s) => [...document.querySelectorAll(s)]; const box = r(document.getElementById('pframe')), row = r(document.querySelector('.hstarts')), last = q('.hstart').map(r).sort((a, b) => b.right - a.right)[0], grid = r(document.querySelector('.hgrid'));
      const words = q('.hses .t').map((t) => { const n = [...t.childNodes].find((x) => x.nodeType === 3); const g = document.createRange(); g.selectNodeContents(n); return Math.round(g.getBoundingClientRect().left); });
      return { sub: document.querySelector('.home .sub').textContent, starts: q('.hstart').map((b) => b.textContent), ends: [Math.round(box.right - last.right), Math.round(box.left - row.left), Math.round(grid.right - last.right)], rows: new Set(q('.hstart').map((b) => Math.round(r(b).top))).size, words, marks: q('.hses .t .pic').map((m) => (m.classList.contains('chat') ? 'chat' : 'picture')), titles: q('.hses .t').map((t) => t.textContent), head: document.querySelector('.hfold .hhd').textContent, facts: q('.hfact').map((e) => e.textContent), sideways: document.documentElement.scrollWidth > innerWidth }; })()`);
    const plain = await read();
    expect(plain.sub).toBe('in ~/Desktop · hearth 4.0');
    expect(plain.starts).toEqual(['Fix a bug', 'Refactor a file', 'Explain this project', 'Make a page']); // no git: nothing to review, no tests named
    expect(plain.head).toBe('This folder');
    expect(plain.facts).toEqual(['GitNot a git foldernothing to show', 'Memory169 here39 about you', 'Chats367 here116 from work-mac']);
    expect(plain.marks).toEqual(['picture', 'chat', 'chat', 'picture']);
    expect(plain.titles).toEqual(['Analyze the image, why did these tools fail? how do we fix it?', 'Invesotgate every single part of the hearth repo // then review the file', 'Got it: you picked option 1, so I will check recent work', 'Why are sub agents failing? can you look ? and check?']);
    expect(new Set(plain.words).size).toBe(1); // every title's first letter on one line
    // a quick start still types its own words: the third here is the fourth of the list
    await p.click('.hstart', 2);
    expect(await p.js(`document.getElementById('ptext').value`)).toBe('Give me a short tour of this project: what it does, how it runs, where things are.');
    await p.js(`(() => { const t = document.getElementById('ptext'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    // nothing said of git at all (an older app): the same four
    await p.say({ ...base, order: [], items: {}, hold: true, modelName: 'hearth-4.0 · customers.hearth.monster', cwdShort: '~/Desktop', start: start(null) });
    expect((await read()).starts).toEqual(['Fix a bug', 'Refactor a file', 'Explain this project', 'Make a page']);
    // in a repo: all six; and at every size the row ends where the box and the cards end, with nothing sideways
    await p.say({ ...base, order: [], items: {}, hold: true, modelName: 'hearth-4.0 · customers.hearth.monster', cwdShort: '~/Desktop', start: start('branch main, no uncommitted changes') });
    for (const [w, h] of [[1340, 860], [1803, 890], [1100, 760], [900, 860]]) {
      await p.on('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await Bun.sleep(80);
      const at = await read();
      expect([w, at.starts.length, at.rows, at.ends, at.sideways, new Set(at.words).size]).toEqual([w, 6, 1, [0, 0, 0], false, 1]);
    }
    // a narrow window: they go to two rows, and each row still ends with the box
    await p.on('Emulation.setDeviceMetricsOverride', { width: 640, height: 860, deviceScaleFactor: 1, mobile: false }); await Bun.sleep(80);
    const narrow = await p.js(`(() => { const r = (e) => e.getBoundingClientRect(), box = r(document.getElementById('pframe')), tops = {}; for (const b of document.querySelectorAll('.hstart')) { const x = r(b); tops[Math.round(x.top)] = Math.max(tops[Math.round(x.top)] ?? 0, x.right); } return { rows: Object.keys(tops).length, ends: Object.values(tops).map((x) => Math.round(box.right - x)), sideways: document.documentElement.scrollWidth > innerWidth }; })()`);
    expect(narrow.rows).toBeGreaterThan(1);
    expect([...new Set(narrow.ends)]).toEqual([0]);
    expect(narrow.sideways).toBe(false);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The home page lines up: the "This folder" card's icons centred on their two lines, its rows never squeezed by a short
// list beside it (with no chats each row was about 45 px, the icon pinned to the divider above it), both cards ending
// together; every card's words start where its title starts (the empty list's were 2 px left); and the row under the box,
// the / menu and the tray over it end where the box ends (they kept a chat's 8 px for the scroll bar on home too).
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the home page lines up, with no chats or five: This folder\'s icons centred and rows roomy, each card\'s words under its title, and what goes with the box as wide as it', async () => {
  const p = await openPage();
  try {
    const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    const five = Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, title: `Chat number ${i + 1}`, updated: ago(i + 1), turns: i + 1, ...(i === 1 ? { mac: 'work-mac' } : {}) }));
    const start = (recent) => ({ model: 'hearth-4.0', effort: 'high effort', cwd: '~/Desktop', git: 'not a git repository', recent, convs: recent.length, memory: { you: 2, project: 0 } });
    const look = () => p.js(`(() => { const r = (e) => e && e.getBoundingClientRect(), q = (s) => document.querySelector(s), qa = (s) => [...document.querySelectorAll(s)];
      const words = (e) => { if (!e) return null; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode()) && !n.textContent.trim()); if (!n) return null; const g = document.createRange(); g.selectNodeContents(n); return Math.round(g.getBoundingClientRect().left); };
      const edges = (e) => (e ? [Math.round(r(e).left), Math.round(r(e).right)] : null);
      return { rows: qa('.hfold .hfact').map((f) => { const b = r(f), i = r(f.querySelector('.hi')), k = r(f.querySelector('.k')), v = r(f.querySelector('.v'));
        return { h: Math.round(b.height), off: Math.round(Math.abs((i.top + i.bottom) / 2 - (k.top + v.bottom) / 2)), above: Math.round(k.top - b.top), below: Math.round(b.bottom - v.bottom) }; }),
        ends: Math.round(Math.abs(r(q('.hfold')).bottom - r(q('.hrec')).bottom)),
        box: edges(q('#pframe')), under: edges(q('.modes')), menu: edges(q('.menu')), tray: edges(q('.tray')),
        recTitle: words(q('.hrec .hl')), starts: [...qa('.hses').map((x) => Math.round(r(x.querySelector('.t')).left)), words(q('.hempty')), words(q('.hmore'))].filter((x) => x != null),
        foldTitle: words(q('.hfold .hl')), icons: qa('.hfact .hi').map((x) => Math.round(r(x).left)),
        cols: qa('.hrec .hcols span').map((x) => [Math.round(r(x).left), Math.round(r(x).right)]), cells: qa('.hses').map((x) => [Math.round(r(x.querySelector('.wt')).left), Math.round(r(x.querySelector('.n')).right), Math.round(r(x.querySelector('.a')).right)]),
        sideways: document.documentElement.scrollWidth > innerWidth }; })()`);
    for (const recent of [[], five]) {
      await p.say({ ...base, order: [], items: {}, hold: true, modelName: 'hearth-4.0', cwdShort: '~/Desktop', start: start(recent), menu: { kind: 'slash', index: 0, items: [{ label: '/effort', desc: 'How hard it thinks' }] }, tray: [{ token: '[file 1]', name: 'notes.md', size: '2 KB', kind: 'file' }] });
      const at = await look();
      expect(at.rows.length).toBe(3);
      for (const row of at.rows) {
        expect(row.off).toBeLessThanOrEqual(1); // the icon on the middle of its two lines
        expect(row.h).toBeGreaterThanOrEqual(56);
        expect(Math.min(row.above, row.below)).toBeGreaterThanOrEqual(9); // the words clear of the dividers
      }
      expect([at.ends, at.sideways]).toEqual([0, false]); // the card ends where the list ends
      // the row under the box, the / menu and the tray: the box's two edges
      expect([at.under, at.menu, at.tray]).toEqual([at.box, at.box, at.box]);
      // each card's words start where its title does: the list's marks or empty line and "All … chats"; the folder's icons
      expect(new Set(at.starts)).toEqual(new Set([at.recTitle]));
      expect(new Set(at.icons)).toEqual(new Set([at.foldTitle]));
      // the column heads over their columns: "where" from the left, "msgs" and "when" from the right
      for (const c of at.cells) expect([c[0], c[1], c[2]]).toEqual([at.cols[0][0], at.cols[1][1], at.cols[2][1]]);
    }
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The + menu in the text-field box: the + and the Browser chip have a slot of their own, so the field is never drawn again for
// them. On Home the words run across the box with the + and Send on a row under them; in a chat the +, the words and Send
// share one line. The title-bar button says the model only ("hearth-4.0 · customers.hearth.monster" → "hearth 4.0"); its tip
// keeps the server.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the box keeps its field with the + beside it, Home puts the + and Send under the words, and the button says the model only', async () => {
  const p = await openPage();
  try {
    const conn = { browser: false, screen: false, web: false, browserApp: 'Safari', browsers: ['Safari'], sees: true };
    await p.say({ ...base, order: [], items: {}, hold: true, conn, modelName: 'hearth-4.0 · customers.hearth.monster', start: { model: 'Stand-in', cwd: '~/project', recent: [], convs: 0, memory: { you: 0, project: 0 } } });
    const at = () => p.js(`(() => { const r = (s) => { const e = document.querySelector(s); if (!e || !e.offsetParent) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), b: Math.round(b.bottom), r: Math.round(b.right) }; }; return { home: document.getElementById('body').classList.contains('homepage'), text: r('#ptext'), plus: r('#pconn .plus'), send: r('#pbar .send') }; })()`);
    const home = await at();
    expect(home.home).toBe(true);
    expect(home.plus.l).toBe(home.text.l); // the words start where the + does: nothing pushes them in
    expect(home.plus.t).toBeGreaterThanOrEqual(home.text.b); // the + and Send under the words
    expect(Math.abs((home.plus.t + home.plus.b) - (home.send.t + home.send.b))).toBeLessThanOrEqual(2);
    expect(await p.js(`[document.getElementById('mbname').textContent, document.getElementById('mbtn').title.startsWith('hearth-4.0 · customers.hearth.monster')]`)).toEqual(['hearth 4.0', true]);
    // the field keeps what is typed while a state with the + comes and goes (the slot is drawn, never the field)
    await p.click('#ptext');
    await p.type('hello');
    await p.say({ ...base, conn: { ...conn, browser: true }, input: { value: 'hello', cursor: 5 }, inputSeq: 99 });
    expect(await p.js(`[document.getElementById('ptext').value, document.activeElement.id, document.querySelector('#pconn .bchip')?.textContent.replace('✕', '')]`)).toEqual(['hello', 'ptext', 'Safari']);
    const chat = await at();
    expect(chat.home).toBe(false);
    expect(chat.plus.r).toBeLessThan(chat.text.l); // the +, then the words, then Send, on one line
    expect(chat.send.l).toBeGreaterThan(chat.text.r - 1);
    // the + opens this chat's connectors; a switch's click tells the app, and the open menu shows the app's answer
    await p.click('#pconn .plus');
    expect(await p.js(`Boolean(document.getElementById('cpop'))`)).toBe(true);
    const sw = () => p.js(`[...document.querySelectorAll('#cpop .row')].map((r) => r.dataset.conn + ':' + r.querySelector('.sw').classList.contains('on'))`);
    const connActs = () => p.got().filter((m) => m.from === 'socket' && m.t === 'act' && m.do === 'conn').map((m) => [m.key, m.on]);
    expect(await sw()).toEqual(['browser:true', 'screen:false', 'web:false']);
    await p.click('#cpop [data-conn="browser"]');
    await p.say({ ...base, conn: { ...conn, browser: false }, input: { value: 'hello', cursor: 5 }, inputSeq: 99 });
    await p.click('#cpop [data-conn="web"]');
    await p.say({ ...base, conn: { ...conn, browser: false, web: true }, input: { value: 'hello', cursor: 5 }, inputSeq: 99 });
    expect([connActs(), await sw()]).toEqual([[['browser', false], ['web', true]], ['browser:false', 'screen:false', 'web:true']]);
    await p.press('Escape', 27);
    expect(await p.js(`Boolean(document.getElementById('cpop'))`)).toBe(false);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The sub agents pill's number: the switch stays the on/off; the number beside it opens a menu like the mode's (Off, then the
// app's numbers, the one in force ticked); a click, a number key or enter picks and the app is told; esc sends nothing; picked
// while off, a number turns them on; while helpers work it says how many work and how many wait their turn, and each waiting row
// says so.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the sub agents pill’s number opens its menu, picks by click and number, and says how many work and wait', async () => {
  const p = await openPage();
  try {
    const picks = { subagentsPicks: [2, 4, 6, 8] };
    const pill = `document.querySelector('.subsw .atb')?.textContent ?? null`;
    const menu = `(() => { const m = document.getElementById('spop'); if (!m) return null; const r = m.getBoundingClientRect(), b = document.querySelector('.subsw .atb').getBoundingClientRect(); return { rows: [...m.querySelectorAll('.it')].map((i) => i.querySelector('.l').textContent + (i.getAttribute('aria-checked') === 'true' ? ' ✓' : '') + (i.classList.contains('cur') ? ' <' : '')), w: Math.round(r.width), over: r.bottom <= b.top && r.top >= 0 && r.left >= 0 && r.right <= innerWidth }; })()`;
    const acts = () => p.got().filter((m) => m.from === 'socket' && m.t === 'act' && /^subagents/.test(m.do)).map((m) => [m.do, m.n ?? m.on]);
    await p.say({ ...base, ...picks, subagentsAt: 4 });
    expect(await p.js(pill)).toBe('4 at once');
    await p.click('.subsw .atb');
    expect(await p.js(menu)).toEqual({ rows: ['Off', '2 at once', '4 at once ✓ <', '6 at once', '8 at once'], w: 264, over: true });
    await p.click('#spop [data-subat="8"]');
    expect([await p.js(menu), acts()]).toEqual([null, [['subagents-at', 8]]]);
    await p.say({ ...base, ...picks, subagentsAt: 8 });
    expect(await p.js(pill)).toBe('8 at once');
    // a number key picks its row (2: "2 at once"), esc closes with nothing sent, ↑ and enter, and 1 is Off: the switch off
    await p.click('.subsw .atb'); await p.press('2', 50);
    await p.click('.subsw .atb'); await p.press('Escape', 27);
    expect(await p.js(menu)).toBe(null);
    await p.click('.subsw .atb'); await p.press('ArrowUp', 38); await p.press('Enter', 13);
    await p.click('.subsw .atb'); await p.press('1', 49);
    expect(acts()).toEqual([['subagents-at', 8], ['subagents-at', 2], ['subagents-at', 6], ['subagents', false]]);
    // the mode's menu and this one are never open together
    await p.click('.subsw .atb'); await p.click('[data-act="modes"]');
    expect([await p.js(menu), await p.js(`Boolean(document.getElementById('mpop'))`)]).toEqual([null, true]);
    await p.press('Escape', 27);
    // off: the words say so, Off is ticked, and the number it had picked turns them on again
    await p.say({ ...base, ...picks, subagents: false, subagentsAt: 8 });
    expect(await p.js(pill)).toBe('Off'); // one word since 29 Dec: "works alone" is its hover note
    await p.click('.subsw .atb');
    expect((await p.js(menu)).rows[0]).toBe('Off ✓ <');
    await p.click('#spop [data-subat="8"]');
    expect(acts().at(-1)).toEqual(['subagents-at', 8]);
    // while they work: 6 sent at 4 at once, 2 wait their turn
    const t0 = Date.now() - 30_000;
    const h = (n, waiting = false) => ({ id: `h${n}`, kind: 'Explore', task: `part ${n}`, started: t0 + n, steps: waiting ? 0 : 3, tokens: waiting ? 0 : 900, last: waiting ? '' : 'Read(~/project/src/a.mjs)', lastAt: Date.now() - 1000, waiting });
    await p.say({ ...base, ...picks, subagentsAt: 4, live: { phase: 'working', turnStart: t0, stepStart: null, tokens: 0, waiting: true, running: { label: 'Explore', arg: 'part 1' }, helpers: [h(1), h(2), h(3), h(4), h(5, true), h(6, true)] } });
    expect(await p.js(pill)).toBe('4 working · 2 waiting');
    expect(await p.js(`[...document.querySelectorAll('#items .hs7 .wt7')].map((e) => e.textContent)`)).toEqual(['waits its turn', 'waits its turn']);
    await p.click('.subsw .atb');
    expect(await p.js(`document.querySelector('#spop .nt.now')?.textContent`)).toBe('Helpers at work keep going; the new number counts from the next one.');
    await p.press('Escape', 27);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The usage chip: before the server, there from a new chat on; a click opens its card (esc, a click outside or Open /usage closes it);
// a narrow window takes it down a step at a time, and the server's name is never squeezed for it.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the usage chip stands before the server, opens its card, and gives way a step at a time', async () => {
  const p = await openPage();
  try {
    const staff = { limited: false, name: 'staff key', today: 43_907, jobs: 3 };
    const use = (spent) => useShown(staff, spent);
    const row = () => p.js(`(() => { const r = document.querySelector('.modes'), c = r.querySelector('.uchip'), n = r.querySelector('.msn'); return { text: r.textContent, shown: Boolean(c && c.offsetWidth), cls: r.className, fits: r.scrollWidth <= r.clientWidth + 1, server: n ? n.scrollWidth <= n.clientWidth + 1 : null }; })()`);
    await p.say({ ...base, use: use({ tokens: 0, in: 0, out: 0 }) });
    expect(await row()).toEqual({ text: 'Ready·Manual·Sub agents4 at once44K today·chat 0·This Mac·~/project', shown: true, cls: 'modes', fits: true, server: true });
    // the card: the day, this chat, Open /usage; esc closes it, and so does a click outside
    await p.click('.uchip');
    expect(await p.js(`document.getElementById('upop')?.innerText.replace(/\\n+/g, ' / ')`)).toBe('Usage / staff key · no monthly limit / Today / 43,907 / tokens · 3 requests · your key, every chat / This chat / 0 / read 0 · reused 0 · wrote 0 / this chat is 0% of today / Open /usage / the full card: where the tokens went / esc or a click outside closes it · a stopped step adds nothing · on hearth a reused token counts a quarter');
    expect(await p.js(`(() => { const c = document.getElementById('upop').getBoundingClientRect(), b = document.querySelector('.uchip').getBoundingClientRect(); return [c.bottom <= b.top, Math.round(c.right) === Math.round(b.right), c.top >= 0]; })()`)).toEqual([true, true, true]);
    await p.press('Escape', 27);
    expect(await p.js(`Boolean(document.getElementById('upop'))`)).toBe(false);
    await p.click('.uchip');
    await p.click('#convo');
    expect(await p.js(`Boolean(document.getElementById('upop'))`)).toBe(false);
    // the numbers move while it is open, and Open /usage runs /usage and closes it
    await p.click('.uchip');
    await p.say({ ...base, use: use({ tokens: 45_975, in: 44_124, out: 1_851 }) });
    expect(await p.js(`document.querySelectorAll('#upop .ur .v')[1].textContent + ' · ' + document.querySelector('.uchip').textContent`)).toBe('45,975 · 44K today·chat 46K');
    await p.click('#upop [data-run]');
    expect(await p.js(`Boolean(document.getElementById('upop'))`)).toBe(false);
    expect(p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('')).toContain('/usage\r');
    // narrower: "chat" first, then the row goes tight, then only today's number; the server's name stays whole throughout
    const at = async (width) => { await p.on('Emulation.setDeviceMetricsOverride', { width, height: 860, deviceScaleFactor: 1, mobile: false }); await p.say({ ...base, use: use({ tokens: 312_400, in: 301_200, out: 11_200 }), n: width }); await Bun.sleep(300); return row(); };
    const steps = [];
    for (const w of [1340, 900, 760, 720, 690, 640]) { const r = await at(w); steps.push(r.cls.replace(/^modes ?/, '') || 'all'); expect([w, r.fits, r.server]).toEqual([w, true, true]); }
    expect(steps[0]).toBe('all');
    // each width takes at most the steps the narrower one does, in order
    const order = ['all', 'nochat', 'nochat tight', 'nochat tight short', 'nochat tight short nouse'];
    const rank = steps.map((c) => order.indexOf(c));
    expect(rank.every((r) => r >= 0)).toBe(true);
    expect(rank).toEqual([...rank].sort((a, b) => a - b));
    expect(rank.at(-1)).toBeGreaterThan(1);
    // narrower than the row can hold even without it (it spilled there before the chip too): the chip is gone
    expect((await at(480)).shown).toBe(false);
  } finally { await p.close(); }
}, 90_000);

// The bottom of the window: the prompt in a box with no paste hint and an arrow for Send, one row under it with the mode as
// its only button, and a pop-up that picks a mode by a click, a number or the arrows and enter. shift+tab still goes to the
// app, which cycles all but Bypass.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the box and one row under it; the mode button opens a pop-up that picks by click, number and arrows', async () => {
  const p = await openPage();
  try {
    await p.say({ ...base, mode: 'bypass' });
    const row = () => p.js(`(() => { const r = document.querySelector('.modes'); return { text: r.textContent, buttons: r.querySelectorAll('button').length, mode: r.querySelector('.modeb').className }; })()`);
    // the sub agents switch beside the mode: on unless the app says off at rest Ready is this row's, each thing said
    // once; shift+tab is the button's tip the server in use left of the folder: This Mac for a model here the switch's
    // number is a button of its own (how many at once), and since 29 Dec the folder is one too: four buttons
    expect(await row()).toEqual({ text: 'Ready·Bypass·Sub agents4 at onceThis Mac·~/project', buttons: 4, mode: 'chip modeb bypass' });
    expect(await p.js(`[document.getElementById('ptext').placeholder, document.querySelector('.send').title]`)).toEqual(['Ask anything', 'Send ⏎ · new line ⇧⏎']);
    const modes = () => p.got().filter((m) => m.from === 'socket' && m.do === 'mode').map((m) => m.mode);
    const pop = () => p.js(`(() => { const m = document.getElementById('mpop'); return m ? [...m.querySelectorAll('.it')].map((i) => i.querySelector('.l').textContent + (i.querySelector('.c').textContent ? ' ✓' : '') + (i.classList.contains('cur') ? ' <' : '')) : null; })()`);
    // a click opens it over the button, the mode now ticked and the keys' place on it; a number picks and closes it
    await p.click('[data-act="modes"]');
    expect(await pop()).toEqual(['Manual', 'Accept edits', 'Plan', 'Auto', 'Bypass permissions ✓ <']);
    expect(await p.js(`(() => { const m = document.getElementById('mpop').getBoundingClientRect(), b = document.querySelector('.modeb').getBoundingClientRect(); return m.bottom <= b.top && m.left >= 0 && m.top >= 0; })()`)).toBe(true);
    await p.press('2', 50);
    expect([modes(), await pop()]).toEqual([['edits'], null]);
    // the arrows and enter
    await p.say({ ...base, mode: 'edits' });
    await p.click('[data-act="modes"]');
    expect((await pop())[1]).toBe('Accept edits ✓ <');
    await p.press('ArrowDown', 40);
    await p.press('ArrowDown', 40);
    expect((await pop())[3]).toBe('Auto <');
    await p.press('Enter', 13);
    expect(modes()).toEqual(['edits', 'auto']);
    // a click on a mode; esc and a click outside close it with nothing sent; picking the mode it is in sends nothing
    await p.click('[data-act="modes"]');
    await p.click('#mpop [data-mode="plan"]');
    expect(modes()).toEqual(['edits', 'auto', 'plan']);
    await p.click('[data-act="modes"]');
    await p.press('Escape', 27);
    expect(await pop()).toBe(null);
    await p.click('[data-act="modes"]');
    await p.click('#items');
    expect(await pop()).toBe(null);
    await p.click('[data-act="modes"]');
    await p.click('#mpop [data-mode="edits"]');
    expect(modes()).toEqual(['edits', 'auto', 'plan']);
    // the sub agents pill: a click sends the other state, and the app's answer redraws it
    const subs = () => p.got().filter((m) => m.from === 'socket' && m.do === 'subagents').map((m) => m.on);
    await p.click('[data-act="subagents"]');
    expect(subs()).toEqual([false]);
    await p.say({ ...base, mode: 'edits', subagents: false });
    // the words say what it means now; only the switch clicks
    expect(await p.js(`[document.querySelector('.subsw').textContent, document.querySelector('.subsw').className, document.querySelector('.subsw .sw').getAttribute('aria-checked')]`)).toEqual(['Sub agentsOff', 'subsw', 'false']);
    await p.click('.subsw .nm');
    expect(subs()).toEqual([false]); // its words take no click ("only allow the toggle to be clicked")
    await p.click('[data-act="subagents"]');
    expect(subs()).toEqual([false, true]);
    // none of those keys reached the app; with the pop-up shut shift+tab does
    expect(p.got().filter((m) => m.from === 'keys')).toEqual([]);
    await p.press('Tab', 9, true);
    expect(p.got().filter((m) => m.from === 'keys').map((m) => m.data)).toEqual(['\x1b[Z']);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// A press held as long as a person holds one: the part under way is drawn again with each state while the thinking
// streams, so a box pressed was gone by the release and 0 of 8 clicks opened or closed it. The line under way shows or
// hides what streams on the press.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: what streams shows and hides on a press of the line under way, held while the thinking streams', async () => {
  const p = await openPage();
  try {
    let n = 0, on = true;
    const think = () => ({ ...base, order: [], items: {}, live: { phase: 'working', turnStart: Date.now(), tokens: n, thinking: Array.from({ length: 6 + n }, (_, i) => `Thought line ${i}`).join('\n') } });
    await p.say(think());
    const streaming = (async () => { while (on) { n++; await p.say(think()); } })();
    const shown = () => p.js(`Boolean(document.querySelector('.ch7.live .tail7'))`);
    const press = async () => {
      const at = await p.js(`(() => { const r = document.querySelector('[data-tail7]').getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; })()`);
      await p.on('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await p.on('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
      await Bun.sleep(400); // two states or more arrive while it is held
      await p.on('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
      await Bun.sleep(200);
    };
    expect(await shown()).toBe(true);
    await press();
    expect([await shown(), await p.js(`localStorage.getItem('think-open')`)]).toEqual([false, '0']);
    await press();
    expect([await shown(), await p.js(`localStorage.getItem('think-open')`)]).toEqual([true, '1']);
    on = false;
    await streaming;
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The Usage card on the Claude API: a Change API key button runs /remote key, which opens the form of the service in
// use typing in its key row. the pill shows only at the cap.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a model still loading on the service is not Ready, shows no context size yet, and the greeting names it as the title bar does', async () => {
  const p = await openPage();
  try {
    const name = 'Qwen3.6:35B-A3B', where = '203.0.113.9:60009';
    const at = (state, more = {}) => {
      const app = { modelState: { remote: true, state, name, where, gb: state === 'loading' ? 26.1 : null }, ctx: state === 'on' ? 262144 : 32768, stats: { ctxUsed: 5571 }, ...more };
      return { ...base, order: [], items: {}, hold: true, modelName: `${name} · ${where}`, start: { model: `${name} · ${where}`, effort: effortWords(knownOf({ effort: state === 'connecting' ? 'high' : 'on', svc: app.modelState }).effort), cwd: '~/project', recent: [] }, meter: meterOf(app), model: modelNowOf(app.modelState) };
    };
    // the context's size: the title bar's one button, nothing until the service says it
    const seen = () => p.js(`({ status: document.getElementById('status').textContent, dot: document.querySelector('#mdrop #pilldot')?.className ?? null, pill: document.getElementById('mbctx').textContent, sub: document.querySelector('.home .sub').textContent })`);
    // its card (the meter and the sizes): the menu's Details, esc closes it
    const card = async () => { await openMenu(); await p.click('#mdrop [data-act="usage"]'); const t = await p.js(`document.getElementById('ucard').textContent`); await p.press('Escape', 27); return t; };
    // The model's dot lives in the model menu's head now: the menu is opened to read it.
    const openMenu = async () => { if (!await p.js(`Boolean(document.getElementById('mdrop'))`)) await p.click('[data-act="modelmenu"]'); };
    const closeMenu = async () => { if (await p.js(`Boolean(document.getElementById('mdrop'))`)) await p.press('Escape', 27); };
    // Connecting: no effort yet (the levels are a stand-in's until the service answers)
    await p.say(at('connecting'));
    await openMenu();
    // the strip says Getting ready…, what it does on its hover and in the model menu's head
    const real = () => p.js(`({ tip: document.querySelector('#status .ln span[title]')?.title ?? null, menu: document.querySelector('#mdrop .msub')?.textContent ?? null })`);
    expect(await seen()).toMatchObject({ status: expect.stringContaining('Getting ready…'), dot: 'dot busy', pill: '', sub: `in ~/project · ${name}` }); // the model as the title bar says it: no address, no thinking level (24 Dec 2026)
    expect((await seen()).status).not.toContain('Connecting');
    expect(await real()).toMatchObject({ tip: `Connecting to ${where}…`, menu: expect.stringContaining(`Connecting to ${where}…`) });
    await closeMenu();
    // Loading on the service: not Ready, what you type waits, no size until the service says it
    await p.say(at('loading'));
    await openMenu();
    let s = await seen();
    expect(s).toMatchObject({ dot: 'dot busy', pill: '', sub: `in ~/project · ${name}` });
    expect(s.status).toContain('Getting ready…');
    expect(s.status).not.toContain('on the service');
    expect((await real()).tip).toBe(`Loading ${name} on the service · 26.1 GB…`);
    expect(s.status).toContain('You can type now: it sends when it is ready');
    expect(s.status).not.toContain('Ready');
    await closeMenu();
    expect(await card()).toContain('its size shows once the model has loaded on the service');
    // A message typed meanwhile: queued, and says what it waits for
    await p.say({ ...at('loading'), queued: 'fix the tax rounding' });
    expect((await seen()).status).toContain('Waiting to send · 1· sends when it is ready1fix the tax rounding');
    // Loaded: the size the service runs it at with its GPU, the pill's dot plain; home has no "Ready" row over the
    // box, so nothing says it is still loading
    await p.say(at('on', { server: { loaded: true, size: 26.1e9, vram: 26.1e9, gpuPct: 100, until: null, ms: 40 } }));
    await openMenu();
    s = await seen();
    expect(s).toMatchObject({ dot: 'dot', pill: expect.stringMatching(/^2%· [\d.]+k of 256k$/), sub: `in ~/project · ${name}`, status: '' }); // the greeting names the model as the title bar does; its thinking level is the title bar's (24 Dec 2026, the owner's pick)
    expect(await p.js(`document.getElementById('status').hidden`)).toBe(true);
    // A service that says neither the size nor the GPU's share (hearth's door): nothing for it
    await p.say(at('on', { server: { loaded: true, size: null, vram: null, gpuPct: null, until: null, ms: 40 } }));
    expect((await seen()).pill).toMatch(/^2%· [\d.]+k of 256k$/);
    await closeMenu();
    expect(await card()).not.toContain('null');
    // The service gone: said, not Ready
    await p.say(at('down'));
    await openMenu();
    expect(await seen()).toMatchObject({ status: expect.stringContaining(`${where} is not answering · /connections`), dot: 'dot off' });
    await closeMenu();
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The model's questions in the window: four questions showed as one "Type something…" row, and a click counted its arrows
// from row 0, not from the row the box was on.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the model\'s questions show a tab each with their choices, and a click picks the choice clicked from the row the box is on', async () => {
  const p = await openPage();
  try {
    const questions = askedQuestions({
      question: 'What bothers you most?', options: [{ label: 'Hard to follow', about: 'Steps blur together' }, { label: 'Too cluttered' }, { label: 'Changes hard to read' }],
      more: [{ header: 'Look', question: 'What feel?', options: ['Calm', 'Dense'] }, { header: 'Parts', question: 'Which parts?', options: ['Top bar', 'Prompt'], several: true }],
    });
    const req = { name: 'Ask', args: { questions } };
    let box = askState(req);
    for (let i = 0; i < 2; i++) box = askKey(req, box, '', { downArrow: true }).box; // the keyboard left it on row 2
    const ask = (b) => ({ ...base, perm: { name: 'Ask', options: [], selected: 0, box: askBoxOf(b) } });
    await p.say(ask(box));
    const keysSent = () => p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('');
    expect(await p.js(`[...document.querySelectorAll('.atab')].map((e) => e.textContent)`)).toEqual(['Question 1', 'Look', 'Parts', 'Submit']);
    expect(await p.js(`document.querySelector('.perm .q').textContent`)).toBe('What bothers you most?');
    expect(await p.js(`[...document.querySelectorAll('.aopt .lb')].map((e) => e.textContent)`)).toEqual(['Hard to follow', 'Too cluttered', 'Changes hard to read', 'Chat about this instead']);
    expect(await p.js(`document.querySelector('.aopt .ab').textContent`)).toBe('Steps blur together');
    expect(await p.js(`document.querySelector('.aopt.on').dataset.aopt`)).toBe('2');
    // A card of its own ("ensure all text is uniform, aligned correctly"): one header line; the marks in one column; the
    // title, the question, the answers and the keys on one left edge; the chat's sizes only (the question 14, an answer 13,
    // its note and the keys 12)
    expect(await p.js(`document.querySelector('.perm .ah').textContent`)).toBe('?hearth code asks· 1 of 3needs your answer');
    expect(await p.js(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), mid = (s) => Math.round(r(s).left + r(s).width / 2); return { marks: [...new Set([mid('.perm .ah .am'), ...[...document.querySelectorAll('.aopt .mk')].map((m) => Math.round(m.getBoundingClientRect().left + m.getBoundingClientRect().width / 2))])].length, edge: [...new Set(['.perm .ah .at', '.perm .q', '.aopt .lb', '.perm .aacts .keys'].map((s) => Math.round(r(s).left)))].length, sizes: ['.perm .q', '.aopt .lb', '.aopt .ab', '.perm .aacts .keys'].map((s) => getComputedStyle(document.querySelector(s)).fontSize) }; })()`)).toEqual({ marks: 1, edge: 1, sizes: ['14px', '13px', '12px', '12px'] });
    // A click names the question and the row: before, it was ↑/↓ counted from this window's last screen, then Enter,
    // and an old screen made the count wrong. No keys go now.
    const picks = () => p.got().filter((m) => m.from === 'socket' && m.t === 'act' && m.do === 'pick').map(({ at: a, row, tab }) => ({ at: a, row, tab }));
    await p.click('[data-aopt="0"]');
    expect(picks()).toEqual([{ at: 0, row: 0, tab: undefined }]);
    // The box on the third question (several may be ticked): a click names that row, a tab its question
    box = { ...box, at: 2 };
    await p.say(ask(box));
    expect(await p.js(`[...document.querySelectorAll('.aopt .mk')].map((e) => e.textContent)`)).toEqual(['☐', '☐', '✎', '↩']);
    await p.click('[data-aopt="1"]');
    await p.click('[data-atab="0"]');
    expect(picks().slice(1)).toEqual([{ at: 2, row: 1, tab: undefined }, { at: undefined, row: undefined, tab: 0 }]);
    expect(keysSent()).toBe('');
    // The link to the app drops (the Mac slept): a click is held with a bar saying so, and sent when the link is back
    await p.js(`(ws.onclose = null, ws.close(), S.down = true, downBar(), setTimeout(connect, 700), true)`);
    await Bun.sleep(100);
    await p.click('[data-aopt="0"]');
    expect(await p.js(`document.getElementById('downbar')?.textContent ?? null`)).toBe('Reconnecting… your answer goes the moment it is back');
    for (let i = 0; i < 40 && picks().length < 4; i++) await Bun.sleep(50);
    expect(picks()[3]).toEqual({ at: 2, row: 0, tab: undefined });
    expect(await p.js(`document.getElementById('downbar')`)).toBeNull();
    // Every choice's explanation in full, not only the row you are on: none cut, none hidden
    box = { ...box, at: 0 };
    await p.say(ask(box));
    expect(await p.js(`[...document.querySelectorAll('.aopt .ab')].map((e) => [getComputedStyle(e).display, getComputedStyle(e).whiteSpace])`)).toEqual([['block', 'normal'], ['block', 'normal']]); // the first choice's, and the text box's (what your words do)
    // Your words in a real text box: typed there, kept when the card is drawn again, then a click on a choice sends them
    // with it as a note; no keys go
    expect(await p.js(`document.querySelectorAll('input.ain').length`)).toBe(1);
    await p.js(`(() => { const el = document.querySelector('input.ain'); el.value = 'only the steps'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await p.say(ask({ ...box, tabs: box.tabs.map((t, i) => (i === 0 ? { ...t, selected: 1 } : t)) }));
    expect(await p.js(`document.querySelector('input.ain').value`)).toBe('only the steps');
    await p.click('[data-aopt="0"]');
    expect(p.got().filter((m) => m.from === 'socket' && m.t === 'act' && m.do === 'pick').at(-1)).toMatchObject({ at: 0, row: 0, text: 'only the steps' });
    expect(keysSent()).toBe('');
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The reply as the bridge sends it (view.mjs viewItem, heldView, stepView over the app's own grouping): its items, the part
// under way and every step. The turn: a line, a plan that moves from its first to-do to its second, a read, a thought, an
// edit and a test run.
const todosAt = (now) => ({ kind: 'todos', items: [{ text: 'Find the bug', status: now === 0 ? 'in_progress' : 'done' }, { text: 'Fix and test it', status: now === 1 ? 'in_progress' : 'pending' }] });
const turnRaw = (t0) => [
  { key: 'u2', type: 'user', text: 'fix the rounding', cards: [] },
  { key: 't1', rail: true, type: 'text', text: 'Looking at the cart first.', at: t0 + 1000 },
  { key: 'p1', rail: true, type: 'tool', label: 'TodoWrite', arg: '2 to-dos', view: todosAt(0), at: t0 + 2000, ms: 3 },
  { key: 'r1', rail: true, type: 'tool', label: 'Read', arg: 'cart.mjs', view: { kind: 'read', lines: 2, total: 2, content: 'export const total = (x) =>\n  Math.floor(x * 100) / 100;' }, at: t0 + 3000, ms: 4 },
  { key: 'k1', rail: true, type: 'thinking', text: 'It floors. It should round.', secs: 2.5, tokens: 12, at: t0 + 4000 },
  { key: 'p2', rail: true, type: 'tool', label: 'TodoWrite', arg: '2 to-dos', view: todosAt(1), at: t0 + 7000, ms: 2 },
  { key: 'e1', rail: true, type: 'tool', label: 'Update', arg: 'cart.mjs', view: { kind: 'diff', path: 'cart.mjs', hunk: [{ type: '-', text: '  Math.floor(x * 100) / 100;', oldNo: 2 }, { type: '+', text: '  Math.round(x * 100) / 100;', newNo: 2 }] }, at: t0 + 8000, ms: 5 },
  { key: 'b1', rail: true, type: 'tool', label: 'Bash', arg: 'bun test', view: { kind: 'bash', code: 1, lines: ['cart.test.mjs:', '(pass) rounds', '(fail) totals', '', ' 4 pass', ' 1 fail'] }, at: t0 + 9000, ms: 900 },
];
const turnState = (raw, working) => {
  const ctx = { plan: null, raws: new Map() };
  const { printed, held } = printedOf(raw, working, { steps: 'grouped', open: new Set() });
  const views = printed.map((it) => viewItem(it, ctx)).filter((v) => v && v.t !== 'skip');
  const live = working ? heldView(held, ctx) : null;
  return { order: views.map((v) => v.key), items: Object.fromEntries(views.map((v) => [v.key, v])), held: live, steps: Object.fromEntries([...ctx.raws].map(([k, x]) => [k, stepView(x)])) };
};
// Each part as drawn: its head (▸ a to-do, ⏺ the model's line), under way or folded, its rows (the step's name or the model's
// words | what it was on | what it came to, or a failure's words after ⎿; the line that only adds to a row.inf7, is INFO's),
// what is open. The step under way is the spinner line, read on its own (LIVE).
const PARTS = `[...document.querySelectorAll('#items .ch7')].map((el) => { const h = el.querySelector('.hd7:not(.none)'); return { title: h ? (h.querySelector('.ti.plan') ? '▸ ' : '⏺ ') + h.querySelector('.ti').textContent.trim() : '', live: el.classList.contains('live'), shut: el.classList.contains('shut'), lines: [...el.querySelectorAll('.tl7 > .s7 > .l7:not(.live)')].map((l) => { const sub = l.nextElementSibling?.matches('.sub7:not(.inf7)') ? l.nextElementSibling.querySelector('.v').textContent : l.querySelector('.rs7')?.textContent ?? ''; return [l.querySelector('.nm, .sy').textContent, l.querySelector('.ar')?.textContent ?? '', sub].join(' | '); }), open: el.querySelectorAll('.det7').length }; })`;
// what the line under each row adds: the row's name | its line
const INFO = `[...document.querySelectorAll('#items .inf7')].map((e) => e.previousElementSibling.querySelector('.nm').textContent + ' | ' + [...e.querySelectorAll('.i7')].map((x) => x.textContent).join(' / '))`;
const LIVE = `(() => { const l = document.querySelector('.ch7.live .l7.live'); return l ? [l.querySelector('.vb').textContent, l.querySelector('.ar')?.textContent ?? '', l.querySelector('.mt').textContent] : null; })()`;
// The strip at the chat box: its rows, and the bar over the reply's steps. The strip over the chat box, its parts joined by " | ".
const STRIP = `[...document.querySelectorAll('#pframe.on #status .ln')].map((l) => [...l.children].map((c) => c.textContent.trim()).filter(Boolean).join(' | '))`;
const BAR = `[...document.querySelectorAll('.th8')].map((b) => b.textContent)`;
// The reply box's header while it works: the strip over the box and the step
// under way's own line became this one line over the reply's steps: the verb, its numbers, the to-do, the calls, the clock
// and esc, each a part (HEAD). The step under way is a card of what it writes, runs or reads, its time on the right (CARD:
// its words, its time). Its parts are read in that order whatever their place: the start of a request draws the clock
// first, "Planning… (0:12 · about 3 s left · esc to stop)".
const HEAD = `(() => { const h = document.querySelector('#items > .th8w.live8 .th8.lv'); return h ? [h.querySelector('.vg8 > span').textContent, ...['.wt8', '.cells > *', '.tt8', '.of8', '.cl8', '.clk8', '.esc8'].flatMap((q) => [...h.querySelectorAll(q)]).map((e) => e.textContent.trim())].filter(Boolean) : null; })()`;
// The start of a request, before its first step: a line, no box (START).
const START = `(() => { const el = document.querySelector('#items > .th8w.live8'); if (!el) return null; const h = el.querySelector('.th8.lv'); return { line: h.classList.contains('st8'), box: getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)', todo: Boolean(h.querySelector('.todo8')), steps: h.querySelector('.cl8')?.textContent.trim() ?? null, pinned: getComputedStyle(el).position === 'sticky' }; })()`;
const CARD = `(() => { const c = document.querySelector('.ch7.live .cd7.bare'); return c ? [c.querySelector('.bb7').textContent, c.querySelector('.tm7')?.textContent ?? ''] : null; })()`;
// the last reply's box: its top line's key and words, its last line's key, and whether a working bar is drawn
const BOX_ENDS = `(() => { const all = [...document.querySelectorAll('#items > *')], top = all.findLastIndex((e) => e.classList.contains('bx-top')), end = all.findIndex((e, i) => i >= top && e.classList.contains('bx-end')); return { top: [all[top].dataset.k.slice(0, 3), ...[...all[top].querySelectorAll('.th8 > *')].map((e) => e.textContent.trim()).filter(Boolean)], end: all[end].dataset.k.slice(0, 3), bar: Boolean(document.querySelector('#items > .th8w.live8')) }; })()`;
const WARN = `Boolean(document.querySelector('#items > .th8w.live8 .th8.lv.warn'))`;

// The reply under way in parts: each part a box with every step on a line, the part under way says what it does now; a
// line opens in place and a finished part folds, in the page alone, and what is new slides in while the rest keeps its
// elements.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the reply under way in parts, a step opens in place, a finished part folds, and the next state keeps both', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000, raw = turnRaw(t0);
    const at = (n, live) => ({ ...base, ...turnState(raw.slice(0, n), true), live: { phase: 'working', turnStart: t0, stepStart: Date.now() - 2000, tokens: 3, ...live } });
    await p.say(at(7, { running: { label: 'Bash', arg: 'bun test' } }));
    // the plan named each part; the model's line stays as its first line; a thought is a faint row of its own; the
    // part under way ends with the step under way
    expect(await p.js(PARTS)).toEqual([
      { title: '▸ Find the bug', live: false, shut: false, open: 0, lines: ['Looking at the cart first. |  | ', 'Planned | Find the bug · Fix and test it | 2 to-dos', 'Read | cart.mjs | 2 lines', 'Thought | It floors. It should round. | 12 tokens'] },
      { title: '▸ Fix and test it', live: true, shut: false, open: 0, lines: ['To-do | ✓ Find the bug | 1 of 2 done', 'Edited | cart.mjs | +1 −1'] },
    ]);
    // under a row, what came back: the file's first words, the change's first line
    expect(await p.js(INFO)).toEqual(['Read | export const total = (x) =>', 'Edited | line 2 · + Math.round(x * 100) / 100;']);
    // nothing shows on a row's hover; how long each took is always in sight on its right a step under a tenth of a second
    // says so, never "0.0 s"
    expect(await p.js(`[...document.querySelectorAll('.ch7')[0].querySelectorAll('.tl7 .l7')].map((l) => l.title)`)).toEqual(['', '', '', '']);
    expect(await p.js(`[...document.querySelectorAll('.ch7')[0].querySelectorAll('.tl7 .l7 .du')].map((d) => [d.textContent, getComputedStyle(d).opacity])`)).toEqual([['<0.1 s', '1'], ['<0.1 s', '1'], ['2.5 s', '1']]);
    // the header: what it does now, the to-do, the turn's calls and clock, how to stop it; the card under way: the
    // command, its time on the right
    expect(await p.js(HEAD)).toEqual(['Testing', 'Fix roundCents', '1 of 1', '4 steps', expect.stringMatching(/^1:0\d$/), 'esc to stop']);
    expect(await p.js(CARD)).toEqual(['bun test', expect.stringMatching(/^\d+\.\d s$/)]);
    expect(await p.js(`document.querySelector('.ch7.live .cd7 .cmd7').textContent`)).toBe('bun test');
    // the box's own two lines and nothing over it while it works; who answers is the title bar's one button, said once
    const bars = await p.js(BAR);
    expect(bars).toHaveLength(2);
    expect(bars[0]).toBe('4 stepsOpen all·Close all');
    expect(await p.js(`document.getElementById('status').textContent`)).toBe('');
    expect(await p.js(`[document.getElementById('mbname').textContent, document.getElementById('modes').textContent.includes('Stand-in')]`)).toEqual(['Stand-in', false]);
    // a thought's row opens to the whole of it on a press, and closes again
    await p.click('[data-r7="k1"]');
    expect(await p.js(`document.querySelector('[data-k="k1"] .det7').innerText`)).toBe('It floors. It should round.');
    await p.click('[data-r7="k1"]');
    expect(await p.js(`document.querySelector('[data-k="k1"] .det7')`)).toBe(null);
    // A line opens in place: the file as read; a change with its line numbers and Copy inside its box.
    await p.click('[data-r7="r1"]');
    expect(await p.js(`document.querySelector('.ch7 .det7 .out').innerText`)).toBe('export const total = (x) =>\n  Math.floor(x * 100) / 100;');
    await p.click('[data-r7="e1"]');
    expect(await p.js(`(() => { const d = document.querySelector('.ch7.live .det7'); return [[...d.querySelectorAll('.diff > div')].map((r) => r.className + ' ' + r.querySelector('.n').textContent), Boolean(d.querySelector('.cpw > .diff + .cp7'))]; })()`)).toEqual([['del 2', 'add 2'], true]);
    // A finished part folds by its title.
    await p.click('[data-o7="p:p1"]');
    expect((await p.js(PARTS))[0]).toMatchObject({ shut: true, open: 1 });
    await p.js(`document.querySelector('[data-k="e1"]').__kept = 1`);
    // The next state: the test run done, the next reply thinking. What was open or folded stays; the new line slides in.
    await p.say(at(8, { thinking: 'Two of them fail on the totals.', thinkStart: Date.now() - 1500 }));
    const now = await p.js(PARTS);
    expect(now[0]).toMatchObject({ shut: true, open: 1 });
    // a test run that failed says which tests failed, under its row, and how many on its right
    expect(now[1].lines).toEqual(['To-do | ✓ Find the bug | 1 of 2 done', 'Edited | cart.mjs | +1 −1', 'Ran | bun test | ✗ totals']);
    expect(await p.js(`document.querySelector('[data-k="b1"] .l7 .rs7').textContent`)).toBe('1 failed');
    expect((await p.js(HEAD))[0]).toBe('Thinking');
    expect(await p.js(CARD)).toEqual(['Two of them fail on the totals.', expect.stringMatching(/^\d+\.\d s$/)]);
    expect(await p.js(HEAD)).toContain('5 steps');
    expect(now[1].open).toBe(1);
    expect(await p.js(`[document.querySelector('[data-k="e1"]').__kept, document.querySelector('[data-k="b1"]').classList.contains('enter7'), document.querySelector('[data-k="e1"]').classList.contains('enter7')]`)).toEqual([1, true, false]);
    // Unfolded again by its title; nothing went to the app: no keys, no actions.
    await p.click('[data-o7="p:p1"]');
    expect((await p.js(PARTS))[0].shut).toBe(false);
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// A finished part rolls up by itself 10 s after it was drawn finished; the part under way stays open, and so does a part
// with a step opened by hand. The page's clock is moved on 11 s rather than waited for.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a finished part rolls up 10 s after it ended; the part under way and one opened by hand stay open', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000, raw = turnRaw(t0);
    const at = (n) => ({ ...base, ...turnState(raw.slice(0, n), true), live: { phase: 'working', turnStart: t0, stepStart: Date.now() - 2000, tokens: 3, running: { label: 'Bash', arg: 'bun test' } } });
    await p.say(at(7));
    const shut = async () => (await p.js(PARTS)).map((x) => [x.live, x.shut]);
    expect(await shut()).toEqual([[false, false], [true, false]]);
    await p.js(`(() => { const n = Date.now.bind(Date); Date.now = () => n() + 11_000; })()`);
    for (let i = 0; i < 20 && (await shut())[0][1] === false; i++) await Bun.sleep(100);
    expect(await shut()).toEqual([[false, true], [true, false]]);
    // rolled up: its rows slid up under its head, so the bottom row is the one last in sight (its foot at the box's foot), its head
    // and step count kept. Measured, not read from the style: Chrome 161 calls flex-end "flow-end". Rows hung from the top instead
    // would show the first row there, and fail it.
    const foot = `(() => { const b = document.querySelector('.ch7 .in7'); return Math.round(b.lastElementChild.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom); })()`;
    await Bun.sleep(900); // its roll up is drawn over 0.75 s
    expect(await p.js(foot)).toBe(0);
    expect(await p.js(`(() => { const b = document.querySelector('.ch7 .in7'); b.style.justifyContent = 'flex-start'; const d = ${foot}; b.style.justifyContent = ''; return d > 0; })()`)).toBe(true);
    expect((await p.js(PARTS))[0].title).toBe('▸ Find the bug');
    // opened by hand: it stays open however long it waits
    await p.click('[data-o7="p:p1"]');
    expect(await shut()).toEqual([[false, false], [true, false]]);
    await p.js(`(() => { const n = Date.now; Date.now = () => n() + 11_000; })()`);
    await Bun.sleep(600);
    expect(await shut()).toEqual([[false, false], [true, false]]);
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// Always at the newest, and rows by click alone. A long reply under way: look-ups the model said nothing for (a part with
// no line of its own), then a part it named.
const lookups = (n, t0) => [
  { key: 'u1', type: 'user', text: 'what failed this week?', cards: [] },
  ...Array.from({ length: 3 }, (_, i) => ({ key: 'm' + i, rail: true, type: 'tool', label: 'hearth · search_chats', arg: 'query: word ' + i, view: { kind: 'answer', question: 'hearth · search_chats query: word ' + i, text: i + ' chats' }, at: t0 + i * 1000, ms: 400 })),
  { key: 'k0', rail: true, type: 'thinking', text: 'The room is filling up. '.repeat(30), secs: 4, tokens: 120, at: t0 + 4000 },
  { key: 's0', rail: true, type: 'text', text: 'Now the machines themselves.' },
  ...Array.from({ length: n }, (_, i) => ({ key: 'b' + i, rail: true, type: 'tool', label: 'Bash', arg: 'check machine ' + i, view: { kind: 'bash', code: 0, lines: ['one', 'machine ' + i + ' answers'] }, at: t0 + 5000 + i * 100, ms: 300 })),
];
const lookupsAt = (n, t0, live = {}) => ({ ...base, ...turnState(lookups(n, t0), true), live: { phase: 'working', turnStart: t0, stepStart: Date.now() - 1000, tokens: 3, running: { label: 'Bash', arg: 'check one more' }, ...live } });
const PLACE = `(() => { const c = document.getElementById('convo'); return { gap: Math.round(c.scrollHeight - c.clientHeight - c.scrollTop), jump: !document.getElementById('back').hidden }; })()`;

test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the conversation keeps to its newest through a resized window and a long reply; only scrolling up lets go, and coming back near the end, Jump or a message sent follows again', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000, size = (width, height) => p.on('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await p.say(lookupsAt(24, t0));
    await Bun.sleep(400);
    expect(await p.js(`(() => { const c = document.getElementById('convo'); return c.scrollHeight - c.clientHeight; })()`)).toBeGreaterThan(200);
    expect(await p.js(PLACE)).toEqual({ gap: 0, jump: false });
    // the window shorter, narrower, taller again, and more written after each
    for (const [i, [w, h]] of [[1340, 520], [900, 520], [900, 860], [1340, 560]].entries()) {
      await size(w, h);
      await Bun.sleep(250);
      expect(await p.js(PLACE), w + ' x ' + h).toEqual({ gap: 0, jump: false });
      await p.say(lookupsAt(25 + i, t0));
      expect(await p.js(PLACE), w + ' x ' + h + ', one more step').toEqual({ gap: 0, jump: false });
    }
    // moved with no hand in it (the engine, 50 px, as WebKit does when the lines under the chat are written): put back
    await p.js(`document.getElementById('convo').scrollTop -= 50`);
    await Bun.sleep(400);
    expect(await p.js(PLACE)).toEqual({ gap: 0, jump: false });
    // a nudge of the wheel does not stop it
    await p.wheel(-20);
    await Bun.sleep(400);
    expect(await p.js(PLACE)).toEqual({ gap: 0, jump: false });
    // scrolled up to read: it stays there, to the pixel, while steps are added and the parts above come due to fold
    await p.wheel(-260);
    const mark = `(() => { const c = document.getElementById('convo'), a = chatStay.anchorOf(c); window.__a ??= a.el; return Math.round(window.__a.getBoundingClientRect().top); })()`;
    const y = await p.js(mark);
    expect((await p.js(PLACE)).jump).toBe(true);
    for (const n of [30, 34]) { await p.say(lookupsAt(n, t0)); await Bun.sleep(200); }
    await p.js(`(() => { const n = Date.now.bind(Date); Date.now = () => n() + 11_000; })()`);
    await Bun.sleep(700);
    expect(await p.js(mark)).toBe(y);
    expect(await p.js(`document.querySelector('#items > .ch7').classList.contains('shut')`)).toBe(false);
    // Jump to the latest: at the end again, following, and what was due to fold folds
    await p.click('#back');
    await Bun.sleep(1200);
    expect(await p.js(PLACE)).toEqual({ gap: 0, jump: false });
    expect(await p.js(`document.querySelector('#items > .ch7').classList.contains('shut')`)).toBe(true);
    // up again, and a message sent: back at the newest
    await p.wheel(-260);
    expect((await p.js(PLACE)).jump).toBe(true);
    await p.click('#ptext');
    await p.type('go on');
    await p.press('Enter', 13);
    expect(await p.js(PLACE)).toEqual({ gap: 0, jump: false });
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a row opens on a click and closes on the next one in the same place; the pointer over it does nothing, a highlight opens nothing, and a folded part always has a line to click', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000;
    const mouse = (type, x, y, more = {}) => p.on('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !more.buttons ? 'none' : 'left', clickCount: 1, ...more });
    const press = async (x, y) => { for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased']) await mouse(t, x, y); await Bun.sleep(200); };
    const row = (key) => p.js(`(() => { const e = document.querySelector('[data-r7="${key}"]'), r = e.getBoundingClientRect(); return { open: e.classList.contains('op'), y: Math.round(r.top), x: Math.round(r.left + 200), mid: r.top + r.height / 2, sub: (() => { const s = e.nextElementSibling?.matches('.sub7') ? e.nextElementSibling.getBoundingClientRect() : null; return s && s.top + 8; })() }; })()`);
    await p.say(lookupsAt(24, t0));
    await Bun.sleep(300);
    // a click: open, the row where it was; more steps come and it is still there; the same place again: closed, and at the newest
    const was = await row('b20');
    await press(was.x, was.mid);
    expect(await row('b20')).toMatchObject({ open: true, y: was.y });
    await p.say(lookupsAt(27, t0));
    await p.say(lookupsAt(27, t0, { running: null, waiting: true })); // the step under way shows less: no pull either
    expect(await row('b20')).toMatchObject({ open: true, y: was.y });
    await press(was.x, was.mid);
    expect((await row('b20')).open).toBe(false);
    expect(await p.js(PLACE)).toEqual({ gap: 0, jump: false });
    expect(await p.js(`Boolean(document.querySelector('.room7'))`)).toBe(false);
    // the line under a row is the row's too
    const two = await row('b22');
    await press(two.x, two.sub);
    expect(await row('b22')).toMatchObject({ open: true, y: two.y });
    await press(two.x, two.sub - 20);
    expect((await row('b22')).open).toBe(false);
    // a drag over a row's words highlights them and opens nothing
    const three = await row('b21');
    await mouse('mouseMoved', three.x - 60, three.mid);
    await mouse('mousePressed', three.x - 60, three.mid);
    for (let i = 1; i <= 5; i++) await mouse('mouseMoved', three.x - 60 + i * 14, three.mid, { buttons: 1 });
    await mouse('mouseReleased', three.x + 10, three.mid);
    await Bun.sleep(200);
    expect([(await row('b21')).open, await p.js(`String(getSelection()).length > 0`)]).toEqual([false, true]);
    // the first look-ups, with no line of the model's: due to fold, they fold under the pointer too, and say what they were
    await p.js(`getSelection().removeAllRanges()`);
    const first = () => p.js(`(() => { const e = document.querySelector('#items > .ch7'), h = e.querySelector('.hd7:not(.none)'); return { shut: e.classList.contains('shut'), head: h ? h.querySelector('.ti').textContent : null }; })()`);
    expect(await first()).toEqual({ shut: false, head: null });
    await p.on('Emulation.setDeviceMetricsOverride', { width: 1340, height: 1700, deviceScaleFactor: 1, mobile: false });
    await Bun.sleep(200);
    const over = await row('m1');
    await mouse('mouseMoved', over.x, over.mid);
    await p.js(`(() => { const n = Date.now.bind(Date); Date.now = () => n() + 11_000; })()`);
    for (let i = 0; i < 30 && !(await first()).shut; i++) await Bun.sleep(100);
    expect(await first()).toEqual({ shut: true, head: 'hearth · search_chats ×3 · 1 thought' });
    await mouse('mouseMoved', over.x, over.mid + 4);
    await Bun.sleep(900);
    expect((await first()).shut).toBe(true);
    // its line opens it, and closes it
    await p.click('#items > .ch7 .hd7');
    expect((await first()).shut).toBe(false);
    await p.click('#items > .ch7 .hd7');
    expect((await first()).shut).toBe(true);
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// A reply done: a web search shows its query and its sources ("show lines during web search, sources"), an answer that
// pastes a whole file folds to its first lines, Copy is only inside a box ("ONLY KEEP IT INSIDE OF THE CODE BOX"), and
// the end line counts tool calls, not the model's replies.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a web search with its sources, a pasted file folded, Copy inside boxes, and the end line in steps', async () => {
  const p = await openPage();
  try {
    // ended just now, so its box is still open (it folds 3 s after a reply ends, window-look.test.mjs)
    const t0 = Date.now() - 9000;
    const sources = Array.from({ length: 6 }, (_, i) => ({ title: `Bun 1.3 notes, part ${i + 1}`, url: `https://www.site${i + 1}.example/bun`, age: i ? null : '2 days ago' }));
    const file = '```html\n' + Array.from({ length: 40 }, (_, i) => `<p>line ${i + 1}</p>`).join('\n') + '\n```';
    const raw = [
      { key: 'u2', type: 'user', text: 'what is new in bun 1.3? and make me a page', cards: [] },
      { key: 'w1', rail: true, type: 'tool', label: 'WebSearch', arg: '"bun 1.3"', view: { kind: 'websearch', count: 6, service: 'Anthropic', query: 'bun 1.3', sources }, at: t0 + 1000, ms: 1200 },
      { key: 'r1', rail: true, type: 'tool', label: 'Read', arg: 'index.html', view: { kind: 'read', lines: 2, total: 2, content: '<p>a</p>\n<p>b</p>' }, at: t0 + 3000, ms: 4 },
      { key: 'a2', rail: true, type: 'text', text: `Here it is:\n\n${file}` },
      { key: 'd2', rail: true, type: 'done', reason: 'done', past: 'Baked', secs: 9, at: t0 + 9000, steps: 1, calls: 2 },
    ];
    await p.say({ ...base, ...turnState(raw, false) });
    expect((await p.js(PARTS))[0].lines).toEqual(['Web search | “bun 1.3” | 6 sources', 'Read | index.html | 2 lines']);
    // how long each took, on its right
    expect(await p.js(`[...document.querySelectorAll('.l7')].map((e) => [e.title, e.querySelector('.du').textContent])`)).toEqual([['', '1.2 s'], ['', '<0.1 s']]);
    const srcs = () => p.js(`[...document.querySelectorAll('.src7')].map((a) => a.querySelector('.host').textContent + ' ' + a.getAttribute('href'))`);
    expect(await srcs()).toEqual([1, 2, 3, 4].map((i) => `site${i}.example https://www.site${i}.example/bun`));
    expect(await p.js(`document.querySelector('.src7 .age').textContent`)).toBe('2 days ago');
    expect(await p.js(`document.querySelector('.srcmore').textContent`)).toBe('+ 2 more sources');
    await p.click('.srcmore');
    expect((await srcs()).length).toBe(6);
    expect(await p.js(`document.querySelector('.srcmore').textContent`)).toBe('Show fewer');
    // the pasted file: folded to its first lines, opened by its button; Copy in its code box and nowhere beside the message
    const reply = () => p.js(`(() => { const r = document.querySelector('.reply7'); return { open: r.classList.contains('open'), button: r.querySelector('.more7').textContent, h: Math.round(r.querySelector('.rb').getBoundingClientRect().height) }; })()`);
    const shut = await reply();
    expect(shut).toMatchObject({ open: false, button: 'Show all · 44 lines' });
    await p.click('[data-fold7]');
    const open = await reply();
    expect(open).toMatchObject({ open: true, button: 'Show less' });
    expect(open.h).toBeGreaterThan(shut.h * 2);
    expect(await p.js(`[...document.querySelectorAll('.cp7')].map((b) => b.parentElement.firstElementChild.tagName)`)).toEqual(['PRE']);
    // the box's bar: the reply's tool calls, not its replies, said as steps (one word for a count everywhere); its foot
    // when it was done
    expect((await p.js(BAR)).at(-1)).toMatch(/^2 steps·9\.0 s/); // one time format since 19 Dec 2026
    const end = await p.js(`[...document.querySelectorAll('#items .bf7')].at(-1).textContent`);
    expect(end).toMatch(/^done \d/);
    expect(end).not.toContain('step');
    expect(await p.js(`document.querySelectorAll('#items .endline').length`)).toBe(0);
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The thinking as it streams: what streams grows with its text up to ten whole lines (five until the card of), its newest
// at the bottom, and nothing above it moves.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: what streams is ten whole lines at most, its newest in, and nothing above it moves', async () => {
  const p = await openPage();
  try {
    const turnStart = Date.now();
    const at = async (thinking) => {
      await p.say({ ...base, live: { phase: 'working', turnStart, tokens: 50, thinking } });
      return p.js(`(() => { const t = document.querySelector('.ch7.live .tail7'), inner = t.firstElementChild; const r = t.getBoundingClientRect(), last = inner.getBoundingClientRect(), lh = parseFloat(getComputedStyle(t).lineHeight); const you = document.querySelector('.you, .user, [data-key="u1"]'); return { h: Math.round(r.height), lines: r.height / lh, hidden: (last.height - r.height) / lh, lastIn: last.bottom <= r.bottom + 1, under: Math.round(document.querySelector('#items > .th8w.live8').getBoundingClientRect().top - r.bottom), status: Boolean(document.querySelector('#items > .th8w.live8 .th8.lv')), you: you ? Math.round(you.getBoundingClientRect().top) : null }; })()`);
    };
    const short = await at('The user wants the totals.');
    const long = await at(Array.from({ length: 60 }, (_, i) => `Line ${i + 1} of the thinking, about the totals and the rounding in checkout.`).join('\n'));
    const longer = await at(Array.from({ length: 220 }, (_, i) => `Step ${i + 1}: and more.`).join('\n'));
    expect(short.lines).toBeCloseTo(1, 1);
    expect(short.under).toBeGreaterThanOrEqual(0);
    for (const r of [long, longer]) {
      expect(r.lines).toBeCloseTo(10, 1);
      expect(Math.abs(r.hidden - Math.round(r.hidden))).toBeLessThan(0.05); // the lines cut off above are whole lines
      expect(r.h).toBe(long.h);
      expect(r.under).toBe(short.under); // the working bar is the box's last line, right under what streams (23 Dec 2026)
      expect(r.you).toBe(short.you);
      expect(r.lastIn).toBe(true);
      expect(r.status).toBe(true); // the details in the reply box's header, while it works (19 Dec 2026, Design 1)
    }
    expect(await p.js(`document.querySelector('.ch7.live .tail7').textContent.includes('Step 220: and more.')`)).toBe(true);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The thinking, then the answer as it comes: the line under way says Thinking with its time bar, a press hides what
// streams and that holds for the next reply; the answer as it comes takes the same place, the line then says Writing.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the thinking, then the answer as it comes, under the line under way, hidden by a press and kept so for the next reply', async () => {
  const p = await openPage();
  try {
    // (Design 1): what it does and its numbers are the header's, a press on it shows or hides what streams; what
    // streams is the card under way's
    const box = () => p.js(`(() => { const head = document.querySelector('#items > .th8w.live8 .th8.lv'); if (!head) return null; const part = document.querySelector('.ch7.live'), t = part?.querySelector('.tail7'); return { tag: head.querySelector('.vg8 > span').textContent, said: [...head.querySelectorAll('.cells > *')].map((g) => g.textContent.trim()).filter(Boolean).join(' | '), tail: t ? t.textContent : null, mono: Boolean(t?.classList.contains('w')), say: Boolean(t?.classList.contains('say7')), font: t ? getComputedStyle(t).fontFamily : null, h: part ? Math.round(part.getBoundingClientRect().height) : 0 }; })()`);
    const lines = (n) => Array.from({ length: n }, (_, i) => `Line ${i + 1} of the thinking.`).join('\n');
    let turnStart = Date.now();
    await p.say({ ...base, live: { phase: 'working', turnStart, stepStart: Date.now() - 4000, firstTokenAt: Date.now() - 3200, tokens: 50, stepTokens: 20, tps: 5, thinking: lines(3), thinkTokens: 20, thinkStart: Date.now() - 4000 } });
    const open = await box();
    expect(open).toMatchObject({ tag: 'Thinking', said: '50 tokens | 5 tok/s', mono: false });
    expect(open.tail).toContain('Line 3 of the thinking.');
    await p.click('[data-tail7]');
    const shut = await box();
    expect(shut).toMatchObject({ tag: 'Thinking', tail: null });
    expect(shut.h).toBeLessThan(open.h);
    // Hidden, the part stays one height as the thinking grows.
    await p.say({ ...base, live: { phase: 'working', turnStart, tokens: 90, thinking: lines(40) } });
    expect(await box()).toMatchObject({ tail: null, h: shut.h });
    // The next reply starts hidden too; a press shows it again.
    turnStart += 60_000;
    await p.say({ ...base, live: { phase: 'working', turnStart, tokens: 5, thinking: 'A new thought.' } });
    expect(await box()).toMatchObject({ tag: 'Thinking', tail: null });
    await p.click('[data-tail7]');
    expect((await box()).tail).toContain('A new thought.');
    // The answer as it comes, the thought still there until the reply ends: Writing, its words counted, in the same place.
    await p.say({ ...base, live: { phase: 'working', turnStart, tokens: 9, stepTokens: 4, thinking: 'A new thought.', text: 'Here it is.', textStart: Date.now() } });
    // the answer streams in the answer's own look, not code type
    const writing = await box();
    expect(writing).toMatchObject({ tag: 'Writing', said: expect.stringMatching(/^9 tokens/), mono: false, say: true, tail: 'Here it is.' });
    expect(writing.font).not.toMatch(/mono/i);
    const css = Array.from({ length: 60 }, (_, i) => `.part-${i + 1} { padding: ${i}px; }`).join('\n');
    await p.say({ ...base, live: { phase: 'working', turnStart, tokens: 900, text: css } });
    expect(await p.js(`(() => { const t = document.querySelector('.ch7.live .tail7'), last = t.firstElementChild.getBoundingClientRect(); return t.textContent.includes('.part-60 { padding: 59px; }') && last.bottom <= t.getBoundingClientRect().bottom + 1; })()`)).toBe(true);
    await p.click('[data-tail7]');
    expect(await box()).toMatchObject({ tag: 'Writing', tail: null });
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// hearth sends a tool call in one piece once it is written. After 15 s of quiet the header says it is writing the step (the
// first step before the request's first one; "Planning" until 2 Jan 2027, when they saw it was never planning), with about
// how much is written at the last reply's speed, that it shows when it is done, and what came before it in the card; the
// real reason on its hover.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a call hearth is still writing says Writing the first step, with about how much is written', async () => {
  const p = await openPage();
  try {
    const turnStart = Date.now() - 300_000;
    const said = { phase: 'working', turnStart, tokens: 30, text: 'Let me write the dashboard file.', textStart: Date.now() - 201_000 };
    const TIP = `document.querySelector('#items > .th8w.live8 .vg8')?.title ?? null`;
    // 200 s quiet at 18 tokens a second: about 3.6k written.
    await p.say({ ...base, live: { ...said, whole: true, lastTokenAt: Date.now() - 200_000, wholeTps: 18 } });
    expect((await p.js(HEAD)).slice(0, 3)).toEqual(['Writing the first step', 'about 3.6k tokens written', 'shows when it’s done']);
    expect(await p.js(TIP)).toBe('hearth sends this step whole, once it is written');
    // the card: what came before it, its time on the right; no server words
    expect(await p.js(CARD)).toEqual(['Let me write the dashboard file.', expect.stringMatching(/^3:2\d$/)]);
    expect(await p.js(`document.querySelector('.ch7.live .est7')`)).toBe(null);
    // Past the most this step may write (its room: 3k on hearth): taking longer than usual, amber, and not "shows when it's done".
    await p.say({ ...base, live: { ...said, whole: true, lastTokenAt: Date.now() - 398_000, wholeTps: 31, room: 3000 } });
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Writing the first step', 'taking longer than usual']);
    expect(await p.js(HEAD)).not.toContain('shows when it’s done');
    expect(await p.js(WARN)).toBe(true);
    await p.say({ ...base, live: { ...said, whole: true, lastTokenAt: Date.now() - 200_000, wholeTps: 18, room: 6000 } });
    expect(await p.js(HEAD)).toContain('about 3.6k tokens written');
    // No speed known yet: the words alone.
    await p.say({ ...base, live: { ...said, whole: true, lastTokenAt: Date.now() - 40_000, wholeTps: null } });
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Writing the first step', 'shows when it’s done']);
    expect((await p.js(HEAD)).join(' ')).not.toMatch(/tokens written/);
    // Under 15 s of quiet, or a service that streams its calls: the answer's own line.
    await p.say({ ...base, live: { ...said, whole: true, lastTokenAt: Date.now() - 5_000, wholeTps: 18 } });
    expect((await p.js(HEAD))[0]).toBe('Writing');
    await p.say({ ...base, live: { ...said, whole: false, lastTokenAt: Date.now() - 200_000, wholeTps: 18 } });
    expect((await p.js(HEAD))[0]).toBe('Writing');
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// Its Next line (2 Jan 2027, picked "1 · In the bar"): on a service that sends a step whole, the model says "Next: …" before
// each call; from the moment it says it, the header's words are its words, with about how much of the call is written and
// that it shows when it is done. What it said before the line stays in the card; the line is not said twice.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: its Next line is the header’s words while hearth writes the step', async () => {
  const p = await openPage();
  try {
    const turnStart = Date.now() - 120_000, done = turnState(turnRaw(Date.now() - 100_000).slice(0, 4), true);
    const live = (more) => ({ ...base, ...done, live: { phase: 'working', turnStart, tokens: 30, whole: true, wholeTps: 38, room: 16000, textStart: Date.now() - 46_000, ...more } });
    // said 45 s ago, at 38 a second: about 1.7k tokens of the call written since
    await p.say(live({ text: 'Next: writing login.js, the sign-in form', lastTokenAt: Date.now() - 45_000 }));
    expect((await p.js(HEAD)).slice(0, 3)).toEqual(['Writing login.js, the sign-in form', 'about 1.7k tokens written', 'shows when it’s done']);
    expect(await p.js(CARD)).toBe(null);
    expect(await p.js(WARN)).toBe(false);
    // the moment it is said (no 15 s of quiet needed), markdown marks gone; what it said before it stays in the card
    await p.say(live({ text: 'The form goes on the home page.\n**Next:** writing login.js', lastTokenAt: Date.now() - 500 }));
    expect((await p.js(HEAD))[0]).toBe('Writing login.js');
    expect((await p.js(CARD))[0]).toBe('The form goes on the home page.');
    // past the most it may write: amber, taking longer than usual, its words kept
    await p.say(live({ text: 'Next: writing login.js, the sign-in form', lastTokenAt: Date.now() - 45_000, room: 1500 }));
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Writing login.js, the sign-in form', 'taking longer than usual']);
    expect(await p.js(WARN)).toBe(true);
    // not a Next line yet, not its last line, or a service that streams its calls: the answer's own line
    for (const more of [{ text: 'Nex', lastTokenAt: Date.now() - 500 }, { text: 'Next: writing login.js\nand', lastTokenAt: Date.now() - 500 }, { text: 'Next: writing login.js', lastTokenAt: Date.now() - 500, whole: false }]) {
      await p.say(live(more));
      expect((await p.js(HEAD))[0]).toBe('Writing');
    }
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// Once the step lands, its Next line goes with it (app-run.mjs): a faint row over the step's row, in the rows' columns, not
// a line said between steps (which would start a part of its own). A step with a line of its own is not folded into the
// reads before it; one without keeps today's grouping.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a landed step’s Next line is a faint row over it, and keeps it out of a group', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000;
    const read = (key, arg, next, at) => ({ key, rail: true, type: 'tool', label: 'Read', arg, ...(next ? { next } : {}), view: { kind: 'read', lines: 3, total: 3, content: '1\tx' }, at: t0 + at, ms: 4 });
    const raw = [{ key: 'u7', type: 'user', text: 'add a sign-in form', cards: [] }, read('r1', 'index.html', 'reading the home page', 1000), read('r2', 'site.css', 'reading the styles the form should match', 2000), read('r3', 'theme.css', null, 3000), read('r4', 'old.css', null, 4000)];
    await p.say({ ...base, ...turnState(raw, false), live: { phase: 'idle' } });
    await p.click('#items .ch7.bx .hd7');
    const ROWS = `[...document.querySelectorAll('#items .ch7 .l7')].map((e) => (e.classList.contains('nx7') ? 'next: ' : '') + [...e.querySelectorAll('.sy, .nm, .ar')].map((x) => x.textContent.trim()).filter(Boolean).join(' | '))`;
    const rows = await p.js(ROWS);
    expect(rows).toEqual(['next: Reading the home page', 'Read | index.html', 'next: Reading the styles the form should match', 'Read | 3 files']);
    // faint, in the rows' columns: its words start where a row's name does
    const look = await p.js(`(() => { const all = [...document.querySelectorAll('#items .ch7 .l7')], n = all.find((e) => e.classList.contains('nx7')), r = all[all.indexOf(n) + 1]; return { faint: getComputedStyle(n).color !== getComputedStyle(r.querySelector('.nm')).color, left: Math.round(n.querySelector('.sy').getBoundingClientRect().left - r.querySelector('.nm').getBoundingClientRect().left) }; })()`);
    expect(look).toEqual({ faint: true, left: 0 });
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// A reply with no words before its call (thinking off) sends nothing at all until the call is whole. Once reading what is
// new should be done, and 15 s more, it is writing its next step; before, Planning; in hearth's line, Planning too, the
// line only on the word's hover.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a step that has sent nothing past its reading time says Writing the next step', async () => {
  const p = await openPage();
  try {
    const turnStart = Date.now() - 600_000;
    const step = (more) => ({ ...base, live: { phase: 'working', turnStart, tokens: 30, waiting: true, whole: true, wholeTps: 9, ...more } });
    const TIP = `document.querySelector('#items > .th8w.live8 .vg8')?.title ?? null`;
    const TEXT = `document.querySelector('#items > .th8w.live8 .th8.lv').textContent`;
    // Read for about 5 s, then 120 s of nothing: writing, about 1.1k tokens at 9 a second; after a step of the request's
    // own, writing the next step (before it there is no step: the first step).
    await p.say(step({ stepStart: Date.now() - 125_000, readSecs: 5 }));
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Writing the first step', 'about 1.1k tokens written']);
    await p.say({ ...step({ stepStart: Date.now() - 125_000, readSecs: 5 }), ...turnState(turnRaw(Date.now() - 200_000).slice(0, 4), true) });
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Writing the next step', 'about 1.1k tokens written']);
    // Inside its reading time: Planning (the reply's first step), a bar over its usual time and about how long is left.
    await p.say(step({ stepStart: Date.now() - 2_000, readSecs: 5, readTok: 5100 }));
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Planning the first step', expect.stringMatching(/^about [234] s left$/)]);
    expect(await p.js(`Boolean(document.querySelector('#items > .th8w.live8 .mtr:not(.run) i'))`)).toBe(true);
    expect(await p.js(TIP)).toBe('Reading 5.1k tokens of new text before its first word, usually about 5 s');
    expect(await p.js(TEXT)).not.toMatch(/Reading|tokens of|server|in line/);
    // Past it (and 15 s more not yet): still Planning, not amber.
    await p.say(step({ stepStart: Date.now() - 12_000, readSecs: 5, readTok: 5100 }));
    expect((await p.js(HEAD))[0]).toBe('Planning the first step');
    expect(await p.js(WARN)).toBe(false);
    // In hearth's line: Planning, its bar runs without filling (no time known), the line only on the hover, and no
    // In line › Reading › Writing card.
    await p.say(step({ stepStart: Date.now() - 5_000, readSecs: 5, queued: 'Atlas is busy (2 ahead)', wasQueued: true }));
    expect((await p.js(HEAD))[0]).toBe('Planning the first step');
    expect(await p.js(`Boolean(document.querySelector('#items > .th8w.live8 .mtr.run'))`)).toBe(true);
    expect(await p.js(TIP)).toBe('In hearth’s line: Atlas is busy (2 ahead)');
    expect(await p.js(TEXT)).not.toMatch(/line|Atlas|server/);
    expect(await p.js(CARD)).toBe(null);
    expect(await p.js(`document.querySelector('.stg7')`)).toBe(null);
    // A minute and more in the line: still thinking, amber.
    await p.say(step({ stepStart: Date.now() - 125_000, readSecs: 5, queued: 'Atlas is busy' }));
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Still thinking', 'taking longer than usual']);
    // No reading speed known, or a service that streams its calls: not planning its next step, but long: still thinking.
    await p.say(step({ stepStart: Date.now() - 125_000, readSecs: null }));
    expect((await p.js(HEAD))[0]).toBe('Still thinking');
    await p.say(step({ stepStart: Date.now() - 125_000, readSecs: 5, whole: false }));
    expect((await p.js(HEAD))[0]).toBe('Still thinking');
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// A new message in the same chat (picked "A · Like Claude Code"): before its first step the reply is one line under the
// message, no box, and nothing of the request before (its finished to-dos, "0 steps"); with the first step come the box and
// its header. The header stays in its place, not pinned over the rows. A finished list from before is not said until the
// request makes its own; one with to-dos left still is.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a new request starts as one line with nothing from the request before, its box comes with the first step, and the header is not pinned', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 90_000;
    const old = [{ text: 'Find the bug', status: 'done' }, { text: 'Fix and test it', status: 'done' }];
    const ask = [{ key: 'u2', type: 'user', text: 'commit and push it', cards: [] }];
    const live = { phase: 'working', turnStart: t0, stepStart: t0, tokens: 0, waiting: true, whole: true, readSecs: 4, wholeTps: 50 };
    await p.say({ ...base, ...turnState(ask, true), todos: old, live });
    expect(await p.js(START)).toEqual({ line: true, box: false, todo: false, steps: null, pinned: false });
    expect(await p.js(HEAD)).toEqual(['Writing the first step', expect.stringMatching(/^about [34]\.\dk tokens written$/), 'shows when it’s done', expect.stringMatching(/^1:3\d$/), 'esc to stop']);
    // its first step: the box and its header; the finished list from before still unsaid
    const ran = { key: 'b9', rail: true, type: 'tool', label: 'Bash', arg: 'git status', view: { kind: 'bash', code: 0, lines: ['clean'] }, at: t0 + 30_000, ms: 200 };
    const next = { ...live, stepStart: Date.now() - 2000, readSecs: 5, readTok: 3000, whole: false };
    await p.say({ ...base, ...turnState([...ask, ran], true), todos: old, live: next });
    expect(await p.js(START)).toEqual({ line: false, box: true, todo: false, steps: '1 step', pinned: false });
    // a list from before with a to-do left may be the one it goes on with: said
    await p.say({ ...base, ...turnState([...ask, ran], true), todos: [old[0], { text: 'Fix and test it', status: 'in_progress' }], live: next });
    expect(await p.js(HEAD)).toEqual(expect.arrayContaining(['Fix and test it', '2 of 2', '1 step']));
    // a list of its own, all done: said
    const plan = { key: 'p9', rail: true, type: 'tool', label: 'TodoWrite', arg: '1 to-do', view: { kind: 'todos', items: [{ text: 'Push it', status: 'completed' }] }, at: t0 + 40_000, ms: 2 };
    await p.say({ ...base, ...turnState([...ask, ran, plan], true), todos: [{ text: 'Push it', status: 'completed' }], live: next });
    expect(await p.js(HEAD)).toEqual(expect.arrayContaining(['1 of 1 done', '2 steps']));
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// What it does while nothing has come: Planning before the reply's first tool call, Thinking about what the last step gave
// it after one, a bar over its usual time, the real reason on the word's hover, and past its usual time amber with Try
// again, which goes to the app.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a long read says Planning or Thinking about what came back, and offers Try again past its usual time', async () => {
  const p = await openPage();
  try {
    const turnStart = Date.now() - 60_000;
    const step = (more, chat = {}) => ({ ...base, ...chat, live: { phase: 'working', turnStart, tokens: 30, waiting: true, whole: false, ...more } });
    const TIP = `document.querySelector('#items > .th8w.live8 .vg8')?.title ?? null`;
    const TEXT = `document.querySelector('#items > .th8w.live8 .th8.lv').textContent`;
    // The first step of a session: the whole conversation read; Planning, about how long is left, no server words.
    await p.say(step({ stepStart: Date.now() - 3_000, readSecs: 13, readTok: 42_000, readSaved: true, readAll: true, wasQueued: true }));
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Planning the first step', expect.stringMatching(/^about \d+ s left$/)]);
    expect(await p.js(TIP)).toBe('Reading 42.0k tokens of conversation before its first word, usually about 13 s');
    expect(await p.js(TEXT)).not.toMatch(/Reading|tokens|server|in line|first step on/);
    expect(await p.js(CARD)).toBe(null);
    expect(await p.js(`Boolean(document.querySelector('.th8.lv .clk8'))`)).toBe(true); // the header's clock: not a frozen screen
    // After a step: Thinking about what it gave it, a file read, then the tests.
    const t0 = Date.now() - 20_000;
    await p.say(step({ stepStart: Date.now() - 2_000, readSecs: 6, readTok: 12_000 }, turnState(turnRaw(t0).slice(0, 4), true)));
    expect((await p.js(HEAD)).slice(0, 3)).toEqual(['Thinking', 'about cart.mjs', expect.stringMatching(/^about \d s left$/)]);
    await p.say(step({ stepStart: Date.now() - 2_000, readSecs: 6, readTok: 12_000 }, turnState(turnRaw(t0), true)));
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Thinking', 'about the test results']);
    // Past its usual time and 15 s more, on hearth: still thinking, amber, Try again; pressed, it goes to the app.
    await p.say(step({ stepStart: Date.now() - 45_000, readSecs: 12, readTok: 42_000, elsewhere: 'hearth' }));
    expect((await p.js(HEAD)).slice(0, 3)).toEqual(['Still thinking', 'taking longer than usual', 'Try again']);
    expect(await p.js(WARN)).toBe(true);
    expect(await p.js(`document.querySelector('[data-else7]').title`)).toBe('Sends this step to another server');
    await p.js(`document.querySelector('[data-else7]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))`);
    await new Promise((r) => setTimeout(r, 300));
    const sent = () => p.got().filter((m) => m.from === 'socket' && m.t === 'act' && m.do === 'elsewhere').length;
    expect(sent()).toBe(1);
    // With a profile's backup, its hover says so; with neither, Esc only.
    await p.say(step({ stepStart: Date.now() - 45_000, readSecs: 12, readTok: 42_000, elsewhere: 'backup' }));
    expect(await p.js(`[document.querySelector('[data-else7]').textContent, document.querySelector('[data-else7]').title]`)).toEqual(['Try again', 'Sends this step to the backup server']);
    await p.say(step({ stepStart: Date.now() - 45_000, readSecs: 12, readTok: 42_000 }));
    expect(await p.js(`document.querySelector('[data-else7]')`)).toBe(null);
    expect(await p.js(HEAD)).toEqual(expect.arrayContaining(['taking longer than usual', 'esc to stop']));
    // No speed known at all: its bar runs without filling, and it says so after a minute.
    await p.say(step({ stepStart: Date.now() - 20_000, readSecs: null, readTok: 9_000 }));
    expect([(await p.js(HEAD))[0], await p.js(WARN), await p.js(`Boolean(document.querySelector('#items > .th8w.live8 .mtr.run'))`)]).toEqual(['Planning the first step', false, true]);
    expect(await p.js(TIP)).toBe('Reading 9.0k tokens of new text before its first word');
    await p.say(step({ stepStart: Date.now() - 70_000, readSecs: null, readTok: 9_000 }));
    expect([await p.js(WARN), (await p.js(HEAD)).includes('taking longer than usual')]).toEqual([true, true]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// A picture you attach shows in the window: the prompt's tray draws each picture as itself over the box (the window
// server serves only the files the app named), a click shows it full size and esc closes it, a sent message shows its
// pictures, and ⌘V of a copied screenshot goes to the app as ctrl+v (its own key for the clipboard's picture) while text
// still pastes as text.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: an attached picture shows over the box and in the sent message, opens full size, and ⌘V of a picture goes as ctrl+v', async () => {
  const p = await openPage();
  try {
    // a real PNG, 2×2 red, and one the app never named
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
    const shot = join(p.folder, 'Screenshot 2026-11-19 at 9.41.07 AM.png'), other = join(p.folder, 'secret.png');
    writeFileSync(shot, png); writeFileSync(other, png);
    const tray = [{ n: 1, token: '[Image #1]', kind: 'image', name: 'Screenshot 9.41 AM', size: '2×2 · 75 B', file: shot }, { n: 2, token: '[PDF #2]', kind: 'pdf', name: 'invoice.pdf', size: 'PDF · 1 page · 9 KB', file: null }];
    await p.say({ ...base, input: { value: 'what is wrong here? [Image #1] [PDF #2] ', cursor: 40 }, tray });
    for (let i = 0; i < 40 && !(await p.js(`document.querySelector('#tray .pic img')?.complete && document.querySelector('#tray .pic img').naturalWidth > 0`)); i++) await Bun.sleep(50);
    expect(await p.js(`[...document.querySelectorAll('#tray .tcard')].map((c) => c.textContent)`)).toEqual(['[Image #1]Screenshot 9.41 AM2×2 · 75 B', 'PDF[PDF #2]invoice.pdfPDF · 1 page · 9 KB']);
    expect(await p.js(`document.querySelector('#tray .pic img').naturalWidth`)).toBe(2);
    // only what the app named is served
    expect(await p.js(`fetch('/pic?t=' + T + '&f=' + encodeURIComponent(${JSON.stringify(other)})).then((r) => r.status)`)).toBe(404);
    expect(await p.js(`fetch('/pic?f=' + encodeURIComponent(${JSON.stringify(shot)})).then((r) => r.status)`)).toBe(403);
    // typing draws the box again, never the tray's pictures
    await p.js(`window.__img = document.querySelector('#tray .pic img')`);
    await p.say({ ...base, input: { value: 'what is wrong here? [Image #1] [PDF #2] x', cursor: 41 }, tray });
    expect(await p.js(`document.querySelector('#tray .pic img') === window.__img`)).toBe(true);
    // a click: full size; esc closes it and nothing goes to the app
    const keysBefore = p.got().filter((m) => m.from === 'keys').length;
    await p.click('#tray .pic');
    expect(await p.js(`Boolean(document.querySelector('#picfull img'))`)).toBe(true);
    await p.press('Escape', 27);
    expect(await p.js(`Boolean(document.getElementById('picfull'))`)).toBe(false);
    expect(p.got().filter((m) => m.from === 'keys').length).toBe(keysBefore);
    // ⌘V of a copied screenshot: ctrl+v to the app; text: as text
    await p.js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'image.png', { type: 'image/png' })); dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await p.js(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'hello'); dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await Bun.sleep(300);
    const typed = p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('');
    expect(typed).toContain('\x16');
    expect(typed).toContain('\x1b[200~hello\x1b[201~');
    expect(typed).not.toContain('image.png');
    // sent: the message shows its picture; the box's tray is gone
    const u2 = { t: 'user', key: 'u2', text: 'what is wrong here? [Image #1]', cards: ['▣ [Image #1] Screenshot 9.41 AM · 2×2 · 75 B'], pics: [{ n: 1, file: shot, name: 'shot.png' }] };
    await p.say({ ...base, order: [...base.order, 'u2'], items: { u2 }, input: { value: '', cursor: 0 }, tray: [] });
    for (let i = 0; i < 40 && !(await p.js(`document.querySelector('.you .pics .pic img')?.naturalWidth > 0`)); i++) await Bun.sleep(50);
    expect(await p.js(`document.querySelector('.you .pics .pic img').naturalWidth`)).toBe(2);
    expect(await p.js(`document.querySelectorAll('#tray').length`)).toBe(0);
    // nothing makes the window scroll sideways
    expect(await p.js(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// Nothing in the working line is cut (picked "Wrap to 2 lines"): a slow step with Try again and a long to-do, at a wide, a
// middling and a narrow width. Every part shows whole, ends inside the line, and nothing is clipped; short of room the
// to-do and the steps go to a second line, under the verb's words.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the working line never cuts Try again or the to-do, and goes to two lines when short of room', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000, long = 'Fix the pages that dispatched window events before the page was ready, and test them on a phone';
    const todos = [{ text: 'Read the pages', status: 'done' }, { text: 'Find the bug', status: 'done' }, { text: long, status: 'in_progress' }, ...[4, 5, 6, 7].map((n) => ({ text: 'Step ' + n, status: 'pending' }))];
    await p.say({ ...base, ...turnState(turnRaw(t0), true), todos, live: { phase: 'working', turnStart: Date.now() - 6_401_000, stepStart: Date.now() - 45_000, tokens: 30, waiting: true, whole: false, readSecs: 12, readTok: 42_000, elsewhere: 'hearth' } });
    expect(await p.js(HEAD)).toEqual(expect.arrayContaining(['Still thinking', 'about the test results', 'taking longer than usual', 'Try again']));
    const at = (w) => p.js(`(() => {
      const el = document.querySelector('#items > .th8w.live8'); el.style.width = '${w}px'; window.fitBar8(el);
      const h = el.querySelector('.th8.lv'), box = h.getBoundingClientRect();
      const vis = (e) => e.getClientRects().length && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
      const parts = [...h.querySelectorAll('.vg8 > span, .cells > *, .tt8, .of8, .cl8, .clk8, .esc8')].filter(vis);
      const tryAgain = h.querySelector('[data-else7]').getBoundingClientRect();
      return {
        words: parts.map((e) => e.textContent.trim()).filter(Boolean),
        inside: parts.every((e) => { const r = e.getBoundingClientRect(); return r.left >= box.left - 0.5 && r.right <= box.right + 0.5; }),
        cut: [...h.querySelectorAll('*')].some((e) => vis(e) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') || h.scrollWidth > h.clientWidth + 1,
        tryAgain: Math.round(tryAgain.width) >= 50,
        two: el.classList.contains('two'),
      };
    })()`);
    const words = ['Still thinking', 'about the test results', 'taking longer than usual', 'Try again', long, '3 of 7', '5 steps', 'esc to stop', expect.stringMatching(/^1:46:4\d$/)];
    for (const w of [1400, 1000, 760, 520]) {
      const r = await at(w);
      expect([w, r.words.filter((x) => x)]).toEqual([w, expect.arrayContaining(words)]);
      expect([w, r.inside, r.cut, r.tryAgain]).toEqual([w, true, false, true]);
    }
    // the to-do this long does not fit beside the rest even at 1400: two lines; a short one fits on one
    expect((await at(1400)).two).toBe(true);
    await p.say({ ...base, ...turnState(turnRaw(t0), true), todos: todos.map((x) => (x.text === long ? { ...x, text: 'Fix it' } : x)), live: { phase: 'working', turnStart: Date.now() - 6_401_000, stepStart: Date.now() - 45_000, tokens: 30, waiting: true, whole: false, readSecs: 12, readTok: 42_000, elsewhere: 'hearth' } });
    const short = await at(1400);
    expect([short.two, short.inside, short.cut]).toEqual([false, true, false]);
    // every to-do done while it still works: grey "7 of 7 done", never "All to-dos done" as if it were the task
    await p.say({ ...base, ...turnState(turnRaw(t0), true), todos: todos.map((x) => ({ ...x, status: 'done' })), live: { phase: 'working', turnStart: Date.now() - 6_401_000, stepStart: Date.now() - 2_000, tokens: 30, waiting: true, whole: false, readSecs: 12, readTok: 42_000 } });
    expect(await p.js(HEAD)).toEqual(expect.arrayContaining(['7 of 7 done']));
    expect(await p.js(`document.querySelector('#items > .th8w.live8 .th8.lv').textContent`)).not.toMatch(/All to-dos done/);
    await p.js(`document.querySelector('#items > .th8w.live8').style.width = ''`);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// Rows say it once and say what matters: a command run in another folder says the command, the folder by its name in a
// tag, and under it its first line (two searches ending on the same line read as the same answer); no "exit 0" when it
// worked; a check names its page by the file, says its first finding on one line and how many more, and opens on all of
// them.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a Ran row drops its cd for a folder tag and says its first line; a check row is one line, all findings when opened', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000;
    const findings = ['focus (1/5): The page shows a placeholder/empty state ("Start hearth code to use this window") instead of the planned dashboard with a greeting banner, status cards, and an activity list: the entire main content is missing.', 'spacing (2/5): The single centered card is isolated with no surrounding layout.', 'alignment (3/5): with only one element there is no meaningful alignment.', 'contrast (3/5): the planned status tags and accent colours are absent.'];
    const raw = [
      { key: 'u2', type: 'user', text: 'check for errors', cards: [] },
      { key: 'b7', rail: true, type: 'tool', label: 'Bash', arg: 'cd ~/worktrees/subagents-redesign-1228 && grep -n "\\.ms\\b" terminal/src/window/ui.html', view: { kind: 'bash', code: 0, lines: ['1784:function syncReady() {', '2199:function pickLocal(id) {'] }, at: t0 + 1000, ms: 40 },
      { key: 'b8', rail: true, type: 'tool', label: 'Bash', arg: 'cd ~/Desktop && ls', view: { kind: 'bash', code: 0, lines: ['a', 'b'] }, at: t0 + 2000, ms: 40 },
      { key: 'c7', rail: true, type: 'note', tone: 'dim', text: 'UI design: 4 to change', check: { title: 'Design look', page: '../worktrees/subagents-redesign-1228/terminal/src/window/ui.html', problems: findings, bad: '4 to change', sent: true, secs: 18 }, at: t0 + 3000 },
      { key: 'd7', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 3, at: t0 + 4000, steps: 3, calls: 3 },
    ];
    await p.say({ ...base, ...turnState(raw, false), cwdShort: '~/Desktop' });
    await p.click('[data-all7="open"]');
    await p.click('[data-all7="close"]'); await p.click('[data-all7="open"]');
    for (const k of ['b7', 'b8', 'c7']) if (await p.js(`Boolean(document.querySelector('.l7.op[data-r7="${k}"]'))`)) await p.click(`.l7[data-r7="${k}"]`);
    const row = (k) => p.js(`(() => { const r = document.querySelector('.l7[data-r7="${k}"]'), s = r.closest('.s7') ?? r.parentElement, sub = s.querySelector('.sub7 .v'); return { cmd: (r.querySelector('.ar .cm7') ?? r.querySelector('.ar')).textContent, tag: r.querySelector('.ar .dir7')?.textContent ?? null, right: r.querySelector('.rs7').textContent, under: sub?.textContent ?? null, underLines: sub ? Math.round(sub.getBoundingClientRect().height / parseFloat(getComputedStyle(sub).lineHeight || '18')) : 0, tagShown: r.querySelector('.ar .dir7') ? r.querySelector('.ar .dir7').getBoundingClientRect().right <= r.querySelector('.ar').getBoundingClientRect().right + 0.5 : null }; })()`);
    expect(await row('b7')).toMatchObject({ cmd: 'grep -n "\\.ms\\b" terminal/src/window/ui.html', tag: 'subagents-redesign-1228', right: '2 lines', under: '1784:function syncReady() {', tagShown: true });
    // the chat's own folder: no tag
    expect(await row('b8')).toMatchObject({ cmd: 'ls', tag: null, right: '2 lines' });
    const c = await row('c7');
    expect(c).toMatchObject({ cmd: 'ui.html', right: '4 to changesent back to fix', under: findings[0] + '+3 more', underLines: 1 });
    // opened: the page whole, every finding on a line of its own
    await p.click('.l7[data-r7="c7"]');
    expect(await p.js(`(() => { const d = document.querySelector('.l7[data-r7="c7"]').closest('.s7').querySelector('.det7'); return [d.querySelector('.pg7').textContent, [...d.querySelectorAll('.fnd7 > div')].map((e) => e.textContent)]; })()`)).toEqual(['../worktrees/subagents-redesign-1228/terminal/src/window/ui.html', findings]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The answer's text: a short `name` never splits over two lines ("window–" / "loops"), a web address is a link, a long line
// in a code block wraps inside it instead of running off to the side.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: an answer keeps short code whole, links its addresses and wraps long code lines', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000;
    const words = '**`subagents.js`** — restored. Checked: all four subagents test files pass, and the ' + Array.from({ length: 12 }, (_, i) => '`window-loops-' + i + '`').join(' and ') + ' tests have the same failures before and after.';
    const answer = words + '\n\nThe preview is still running at http://127.0.0.1:47951/?t=3a68 (click "Today").\n\n```\ncd ~/worktrees/subagents-redesign-1228\ngit commit -m "feat(window): The Sub agents page is the helpers: every helper of every saved chat as a card, its meter against the limit"\n```';
    const raw = [
      { key: 'u2', type: 'user', text: 'is it done?', cards: [] },
      { key: 'b6', rail: true, type: 'tool', label: 'Bash', arg: 'bun test', view: { kind: 'bash', code: 0, lines: [' 38 pass', ' 0 fail'] }, at: t0 + 1000, ms: 900 },
      { key: 'a6', rail: true, type: 'text', text: answer, at: t0 + 2000 },
      { key: 'd6', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 3, at: t0 + 3000, steps: 1, calls: 1 },
    ];
    await p.say({ ...base, ...turnState(raw, false) });
    const look = (w) => p.js(`(() => {
      document.getElementById('items').style.width = '${w}px';
      const r = [...document.querySelectorAll('.reply')].at(-1);
      return {
        boldCode: r.querySelectorAll('b > code.nw').length, stars: r.textContent.includes('**'),
        chips: r.querySelectorAll('code.nw').length,
        split: [...r.querySelectorAll('code.nw')].filter((c) => c.getClientRects().length > 1).length,
        link: r.querySelector('a')?.getAttribute('href') ?? null,
        tab: r.querySelector('a')?.target ?? null,
        sideways: [...r.querySelectorAll('pre')].some((e) => e.scrollWidth > e.clientWidth + 1),
      };
    })()`);
    for (const w of [1000, 700, 520]) expect([w, await look(w)]).toEqual([w, { boldCode: 1, stars: false, chips: 13, split: 0, link: 'http://127.0.0.1:47951/?t=3a68', tab: '_blank', sideways: false }]);
    await p.js(`document.getElementById('items').style.width = ''`);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// Nothing in the chat is cut through its letters: a busy chat, done and at work, at a wide, a middling and a narrow
// width. A line that must stay one line ends in "…" (the row's whole words are a double-click away); nothing is clipped
// without it, and nothing runs off to the side.
const CLIPPED = `(() => {
  const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const out = [];
  for (const e of document.querySelectorAll('#items *')) {
    if (!vis(e) || !e.textContent.trim() || e.matches('svg, svg *, .mtr, .mtr *, .bx8, .bx8 *, pre, .dt, .dt *, .hl9s, .tail7, .tail7 *, .code7, .code7 *')) continue;
    const cs = getComputedStyle(e), clips = cs.overflowX !== 'visible';
    if (clips && e.scrollWidth > e.clientWidth + 1 && cs.textOverflow !== 'ellipsis') out.push((e.className || e.tagName) + ': ' + e.textContent.trim().slice(0, 40));
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page sideways');
  return out;
})()`;
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: nothing in a busy chat is cut through its letters, done or at work, wide or narrow', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 600_000;
    const long = 'Fix the pages that dispatched window events before the page was ready, and test them on a phone';
    const raw = [
      { key: 'u3', type: 'user', text: '[Image #1] analyze the image // can we clean up and improve the hearth code chat ui / text?', cards: [] },
      { key: 't3', rail: true, type: 'text', text: 'Looking at the window first.', at: t0 + 500 },
      { key: 'b3', rail: true, type: 'tool', label: 'Bash', arg: 'cd ~/worktrees/subagents-redesign-1228 && grep -n "\\.ms\\b\\|\'ms\'\\|classList.*ms\\|ready" terminal/src/window/ui.html terminal/src/window/subagents.js terminal/src/window/places.js', view: { kind: 'bash', code: 0, lines: ['2199:function pickLocal(id) { const m = (S.last?.local ?? []).find((x) => x.id === id); openModelMenu(false); if (m && !m.on) run(\'/model \' + m.id + (m.ready ? \'\' : \' get\')); }'] }, at: t0 + 1000, ms: 40 },
      { key: 'k3', rail: true, type: 'thinking', text: 'The automatic note is asking me to fix a specific problem: ".ms .ready" — the script is putting the class .ms and .ready on the page, but there is no style that specifies them. ' .repeat(3), secs: 55, tokens: 184, at: t0 + 2000 },
      { key: 'c3', rail: true, type: 'note', tone: 'dim', text: 'UI design: 4 to change', check: { title: 'Design look', page: '../worktrees/subagents-redesign-1228/terminal/src/window/ui.html', problems: ['focus (1/5): The page shows a placeholder/empty state ("Start hearth code to use this window") instead of the planned Hearth dashboard with greeting banner, status cards, and activity list: the entire main content is missing.', 'spacing (2/5): no surrounding layout structure.'], bad: '4 to change', sent: true, secs: 18 }, at: t0 + 3000 },
      { key: 'l3', rail: true, type: 'note', tone: 'dim', text: 'Layout check: 1 problem', check: { page: '../worktrees/subagents-redesign-1228/terminal/src/window/ui.html', problems: ['The script puts the class .ms, .ready on the page, but no style names them, so that change shows nothing. Add the style it is for.'], sent: true, secs: 0.6 }, at: t0 + 3100 },
      { key: 'a3', rail: true, type: 'text', text: '**subagents.css** — added the styles for the chips, the card wall, the step meters, the `window-loops` and `window` tests, and http://127.0.0.1:47951/?t=3a685de3be507ee0946a77a513e2d7e10f3b (click "Today").\n\n```\ngit commit -m "feat(window): The Sub agents page is the helpers — every helper of every saved chat as a card, its meter against the limit"\n```', at: t0 + 4000 },
    ];
    const todos = [{ text: 'Read', status: 'done' }, { text: 'Find', status: 'done' }, { text: long, status: 'in_progress' }, ...[4, 5, 6, 7].map((n) => ({ text: 'Step ' + n, status: 'pending' }))];
    const done = [...raw, { key: 'd3', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 7498, at: t0 + 5000, steps: 125, calls: 125 }];
    for (const [name, st] of [['done', { ...base, ...turnState(done, false), cwdShort: '~/Desktop' }], ['working', { ...base, ...turnState(raw, true), todos, cwdShort: '~/Desktop', live: { phase: 'working', turnStart: Date.now() - 6_401_000, stepStart: Date.now() - 45_000, tokens: 43_200, waiting: true, whole: false, readSecs: 12, readTok: 42_000, elsewhere: 'hearth' } }]]) {
      await p.say(st);
      if (name === 'done') await p.click('[data-all7="open"]');
      for (const w of [1340, 900, 640]) {
        await p.on('Emulation.setDeviceMetricsOverride', { width: w, height: 860, deviceScaleFactor: 1, mobile: false });
        await Bun.sleep(400);
        await p.js(`(() => { const el = document.querySelector('#items > .th8w.live8'); if (el) window.fitBar8(el); })()`);
        expect([name, w, await p.js(CLIPPED)]).toEqual([name, w, []]);
      }
    }
    await p.on('Emulation.setDeviceMetricsOverride', { width: 1340, height: 860, deviceScaleFactor: 1, mobile: false });
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

// A double-click on a row shows everything in it: the window asks the app for that step whole (act 'step-full'), and the
// row opens on all of it, long lines wrapped; one press still opens the short version and closes; a double-click on a row
// shown whole closes it.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a double-click opens a row on everything in it, every line of a command and of a new file', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000;
    const out = Array.from({ length: 150 }, (_, i) => 'out ' + (i + 1) + (i === 3 ? ' ' + 'w'.repeat(400) : ''));
    const file = Array.from({ length: 200 }, (_, i) => ({ type: '+', text: 'const line' + (i + 1) + ' = ' + (i + 1) + ';', newNo: i + 1 }));
    const raw = [
      { key: 'u2', type: 'user', text: 'run it', cards: [] },
      { key: 'b9', rail: true, type: 'tool', label: 'Bash', arg: 'bun run build', view: { kind: 'bash', code: 0, lines: out }, at: t0 + 1000, ms: 900 },
      { key: 'w9', rail: true, type: 'tool', label: 'Write', arg: 'big.mjs', view: { kind: 'diff', path: 'big.mjs', created: true, hunk: file }, at: t0 + 2000, ms: 30 },
      { key: 'd9', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 3, at: t0 + 3000, steps: 2, calls: 2 },
    ];
    await p.say({ ...base, ...turnState(raw, false) });
    // a reply that ended long ago shows folded: Open all opens it for good, each row on its short version
    await p.click('[data-all7="open"]');
    const dbl = async (sel) => {
      const at = await p.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const r = e.getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; })()`);
      for (const n of [1, 2]) for (const type of ['mousePressed', 'mouseReleased']) await p.on('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: n });
      await Bun.sleep(300);
    };
    const row = (k) => p.js(`(() => { const r = document.querySelector('.l7[data-r7="${k}"]'); const s = r?.closest('.s7') ?? r?.parentElement; const d = s?.querySelector('.det7'); if (!d) return { open: false }; return { open: true, all: d.classList.contains('all'), head: d.querySelector('.all7')?.textContent ?? null, lines: d.querySelectorAll('.out > div, .diff > div').length, sideways: [...d.querySelectorAll('.out, .diff')].some((e) => e.scrollWidth > e.clientWidth + 1) }; })()`);
    const asked = () => p.got().filter((m) => m.from === 'socket' && m.t === 'act' && m.do === 'step-full').map((m) => m.key);
    // one press closes it, the next opens the short version (its first 6 and last 18 lines and the gap), as before
    await p.click('.l7[data-r7="b9"]');
    expect(await row('b9')).toEqual({ open: false });
    await p.click('.l7[data-r7="b9"]');
    expect(await row('b9')).toMatchObject({ open: true, all: false, lines: 25 });
    await p.click('.l7[data-r7="b9"]');
    expect(await row('b9')).toEqual({ open: false });
    // a double-click: the app is asked for it whole; till it comes, the short version and "getting all of it…"
    await dbl('.l7[data-r7="b9"]');
    expect(asked()).toEqual(['b9']);
    expect(await row('b9')).toMatchObject({ open: true, all: true, head: 'Everythinggetting all of it…' });
    // it comes (bridge.mjs answers with view.mjs stepWhole): all 150 lines, the long one wrapped, nothing to the side
    await p.js(`window.tlWhole('b9', ${JSON.stringify(stepWhole(raw[1]))})`);
    expect(await row('b9')).toEqual({ open: true, all: true, head: 'Everything150 lines of output', lines: 150, sideways: false });
    // a double-click on it again: closed
    await dbl('.l7[data-r7="b9"]');
    expect(await row('b9')).toEqual({ open: false });
    // a command past the app's 150 lines: its cut said in words, with what hearth code got around it
    await p.js(`window.tlWhole('b9', ${JSON.stringify({ ...stepWhole(raw[1]), head: [...out.slice(0, 75), '… 412 lines cut …', ...out.slice(75)], n: 151 })})`);
    await dbl('.l7[data-r7="b9"]');
    await p.js(`window.tlWhole('b9', ${JSON.stringify({ ...stepWhole(raw[1]), head: [...out.slice(0, 75), '… 412 lines cut …', ...out.slice(75)], n: 151 })})`);
    expect(await p.js(`document.querySelector('.l7[data-r7="b9"]').closest('.s7').querySelector('.det7.all .out .gap')?.textContent`)).toBe('… 412 more lines the command printed here were not kept: hearth code got the first 75 and the last 75');
    expect((await row('b9')).head).toBe('Everything150 lines of output');
    await dbl('.l7[data-r7="b9"]');
    // a new file of 200 lines, open on its short version (60 lines and "… 140 more"): a double-click, all 200
    expect(await row('w9')).toMatchObject({ open: true, all: false, lines: 61 });
    await dbl('.l7[data-r7="w9"]');
    await p.js(`window.tlWhole('w9', ${JSON.stringify(stepWhole(raw[2]))})`);
    expect(await row('w9')).toEqual({ open: true, all: true, head: 'Everything200 lines', lines: 200, sideways: false });
    expect(asked()).toEqual(['b9', 'b9', 'w9']); // each double-click asks again: a step shown whole is never an old copy
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The step under way as a card and the details at the chat box. The bridge's call words (call-words.mjs callWords).
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the card shows a call as it is written, the strip at the chat box says who answers with the context and the to-do, and Open all opens every line', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000, raw = turnRaw(t0);
    // what hearth's door really sends: the model's file name, which the window shows as hearth 3.0
    const served = { model: 'bonsai-2.5:27b', door: 'atlas', at: Date.now() };
    const edit = { kind: 'edit', name: 'Edit', path: 'cart.mjs', old: { lines: 1, text: '  Math.floor(x * 100) / 100;' }, new: { lines: 2, text: '  // round, not floor\n  Math.round(x * 100' } };
    const at = (writing, more = {}) => ({ ...base, ...turnState(raw.slice(0, 7), true), served, stats: { ctx: 131072, ctxUsed: 58982 }, todos: [{ text: 'Find the bug', status: 'done' }, { text: 'Fix and test it', status: 'in_progress' }], live: { phase: 'working', turnStart: t0, stepStart: Date.now() - 3000, firstTokenAt: Date.now() - 2300, tokens: 418, stepTokens: 30, tps: 41, writing }, ...more });
    await p.say(at({ name: 'Edit', path: 'cart.mjs', tokens: 30, words: edit }));
    // the card: what it does and on what, its time; the edit's old line, then its new ones as they come
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Editing', 'cart.mjs']);
    expect((await p.js(CARD))[1]).toMatch(/^\d\.\d s$/);
    const rows = () => p.js(`[...document.querySelectorAll('.ch7.live .code7.diff > div')].map((r) => [r.className, r.querySelector('.n').textContent, r.querySelector('.t').textContent])`);
    expect(await rows()).toEqual([['del', '', '  Math.floor(x * 100) / 100;'], ['add', '', '  // round, not floor'], ['add', '', '  Math.round(x * 100']]);
    // the header: what it does and on which file, the request's tokens and speed, the to-do under way, the calls, the
    // clock and esc; who answers and how full the context is: the title bar's one button
    expect(await p.js(HEAD)).toEqual(['Editing', 'cart.mjs', '418 tokens', '41 tok/s', 'Fix and test it', '2 of 2', '4 steps', expect.stringMatching(/^1:0\d$/), 'esc to stop']);
    expect(await p.js(`[document.getElementById('mbname').textContent, document.getElementById('mbctx').textContent]`)).toEqual(['hearth 3.0', '45%· 59.0k of 128k']);
    // the box's ends while it works: its top line is the header it has when done, with no second clock; the working bar is
    // its last line, under what it writes
    expect(await p.js(BOX_ENDS)).toEqual({ top: ['th:', '4 steps', 'Open all', '·', 'Close all'], end: 'tl:', bar: true });
    // a narrow column (the editor open beside it): nothing goes and nothing is cut; short of room the to-do and the
    // steps go to a second line
    const kept = (w) => p.js(`(() => { const el = document.querySelector('#items > .th8w.live8'); el.style.width = '${w}px'; window.fitBar8(el); const h = el.querySelector('.th8.lv'); const vis = (e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; const parts = [h.querySelector('.vg8 > span'), ...h.querySelectorAll('.cells > *, .tt8, .of8, .cl8, .clk8, .esc8 kbd, .esc8 .e2')].filter((e) => e && vis(e)).map((e) => e.textContent.trim()).filter(Boolean); return { r: parts.join(' | '), cut: [...h.querySelectorAll('*')].some((e) => vis(e) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') || h.scrollWidth > h.clientWidth + 1 }; })()`);
    const all = expect.stringMatching(/^Editing \| 418 tokens \| 41 tok\/s \| Fix and test it \| 2 of 2 \| 4 steps \| esc \| to stop \| 1:0\d$/);
    const two = () => p.js(`document.querySelector('#items > .th8w.live8').classList.contains('two')`);
    expect(await kept(900)).toEqual({ r: all, cut: false });
    expect(await two()).toBe(false);
    expect(await kept(420)).toEqual({ r: all, cut: false });
    expect(await two()).toBe(true);
    await p.js(`document.querySelector('#items > .th8w.live8').style.width = ''`);
    expect(await p.js(`document.querySelector('#pframe.on > #bottom > #prompt') !== null`)).toBe(true);
    // the model that is connected, where the window names it, and what was asked for in the model menu's head
    await p.click('[data-act="modelmenu"]');
    expect(await p.js(`[document.getElementById('pillname').textContent, document.getElementById('pillname').title, document.querySelector('#mdrop .pvh .msub').textContent]`)).toEqual(['hearth 3.0', 'Asked for Stand-in · answered by hearth 3.0 on Atlas', 'Ready · on Atlas']);
    await p.press('Escape', 27);
    // a new file: its newest lines with their numbers
    const file = Array.from({ length: 14 }, (_, i) => `line ${27 + i}`).join('\n');
    await p.say(at({ name: 'Write', path: 'test/cart.test.mjs', tokens: 300, words: { kind: 'write', name: 'Write', path: 'test/cart.test.mjs', text: { lines: 40, text: file } } }));
    expect((await p.js(HEAD)).slice(0, 2)).toEqual(['Writing', 'cart.test.mjs']);
    expect((await rows()).map((r) => r[1])).toEqual(['31', '32', '33', '34', '35', '36', '37', '38', '39', '40']);
    // Open all opens every line of the reply's steps (the group's too); Close all closes them
    await p.say(at(null, { live: { phase: 'idle' } }));
    await p.say({ ...base, ...turnState(raw, false), served });
    const open = () => p.js(`[document.querySelectorAll('#items .l7[data-r7]').length, document.querySelectorAll('#items .l7.op').length, document.querySelectorAll('#items .det7').length]`);
    expect((await open()).slice(1)).toEqual([0, 0]);
    await p.click('[data-all7="open"]');
    const [lines, opened, details] = await open();
    expect([opened, details]).toEqual([lines, lines]);
    await p.click('[data-all7="close"]');
    expect((await open()).slice(1)).toEqual([0, 0]);
    // the reply over: no header at rest; the title bar's button says who answered; another model picked: its own name again
    expect(await p.js(HEAD)).toBe(null);
    // the reply over: the same top line, now with its time; the foot at the bottom
    expect(await p.js(BOX_ENDS)).toEqual({ top: ['th:', '5 steps', '·', expect.stringMatching(/^\d+:\d\d$/), 'Open all', '·', 'Close all'], end: 'bf:', bar: false });
    expect(await p.js(`document.getElementById('mbname').textContent`)).toBe('hearth 3.0');
    await p.say({ ...base, ...turnState(raw, false), served: null, modelName: 'coder:30b' });
    await p.click('[data-act="modelmenu"]');
    // a model's name as it is written (the model menu in two panes)
    expect(await p.js(`document.getElementById('pillname').textContent`)).toBe('coder:30b');
    await p.press('Escape', 27);
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// the user, with a screenshot of the strip reading "Explore… request 9:32 | running 0:00 0 tokens" and the bar "0 steps ·
// 9:32" while an explore helper (the app's search first, on hearth) took its 30th step: "i see no progress // or is it
// working?". the user, with a screenshot of "Explore · 3 helpers 7:33 · 58 steps · 4.5k tokens · Search(run) … 1 tool call
// 7:34": "ensure that the agentic coder is showing what its doing here, cleanly". The header says what they do (Exploring),
// how many and what they wrote, with one clock, the request's; each helper at work is a row of its own: its kind, its task,
// its steps and its time, its last step under it in the rows' words; one that ended is the reply's own step, a row like any
// other.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: while helpers work the header says how many, each is a row with its task, steps, time and last step in words, and one clock; after them, as before', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 572_000, ask = [{ key: 'u2', type: 'user', text: 'run its tests', cards: [] }];
    const running = { label: 'Explore', arg: 'its tests, handed to a helper first · 30 steps · Read(~/project/src)' };
    const helper = (n, more = {}) => ({ kind: 'Explore', task: 'its tests, handed to a helper first', started: t0 + 1000, steps: 30, tokens: 12400, last: 'Read(~/project/src)', lastAt: Date.now() - 4000, ...more, ...n });
    const ROWS = `[...document.querySelectorAll('#items .hp7')].map((r) => [r.querySelector('.nm').textContent, r.querySelector('.ar').textContent, r.querySelector('.rs7').textContent, r.querySelector('.du').textContent, r.nextElementSibling?.classList.contains('sub7') ? r.nextElementSibling.querySelector('.v').textContent : ''])`;
    // the screenshot's state: helpers sent before the conversation's first reply, so no step of its own has started
    const at = (raw, live) => ({ ...base, ...turnState(raw, true), live: { phase: 'working', turnStart: t0, stepStart: null, tokens: 0, waiting: true, ...live } });
    await p.say(at(ask, { running, helpers: [helper()] }));
    let head = await p.js(HEAD);
    expect(head).toEqual(['Exploring', '1 helper', '12.4k tokens', 'Fix roundCents', '1 of 1', expect.stringMatching(/^9:3\d$/), 'esc to stop']); // no "0 steps" (20 Dec 2026)
    expect(head.filter((x) => /\d:\d\d/.test(x))).toHaveLength(1);
    expect(head.join(' ')).not.toMatch(/running|Read\(|\bExplore\b/);
    expect(await p.js(ROWS)).toEqual([['Explore', 'its tests', '30 steps', expect.stringMatching(/^9:3\d$/), 'Read ~/project/src']]);
    expect(await p.js(`document.querySelector('.subsw .atb').textContent`)).toBe('1 working');
    // three side by side, the first ended: it is the reply's own step; the two at work a row each, their last steps in words
    const ended = { key: 'x1', rail: true, type: 'tool', label: 'Explore', arg: 'where it is, handed to a helper first', view: { kind: 'agent', steps: 12, secs: 300, reason: 'done', content: '⏺ Search(roundCents)\n\nfound it' }, at: t0 + 2000, ms: 300_000 };
    await p.say(at([...ask, ended], { running: null, helpers: [helper({ steps: 31, tokens: 13000, lastAt: Date.now() - 9000 }), helper({ task: 'what depends on it, handed to a helper first', steps: 14, tokens: 7100, last: 'Search(cart.test)', lastAt: Date.now() - 2000, started: t0 + 1500 })] }));
    expect(await p.js(HEAD)).toEqual(['Exploring', '2 helpers', '20.1k tokens', 'Fix roundCents', '1 of 1', '1 step', expect.stringMatching(/^9:3\d$/), 'esc to stop']);
    expect(await p.js(ROWS)).toEqual([['Explore', 'its tests', '31 steps', expect.stringMatching(/^9:3\d$/), 'Read ~/project/src'], ['Explore', 'what depends on it', '14 steps', expect.stringMatching(/^9:3\d$/), 'Searched “cart.test”']]);
    expect((await p.js(PARTS)).flatMap((x) => x.lines)).toContain('Explore | where it is | 12 steps');
    // the ended one opens to what it did and its report
    await p.click('[data-r7="x1"]');
    expect(await p.js(`document.querySelector('[data-k="x1"] .det7').innerText`)).toContain('found it');
    expect(await p.js(`document.querySelector('.subsw .atb').textContent`)).toBe('2 working');
    // the helpers done (or one in the background, which the conversation does not wait for: bridge.mjs leaves it out): a
    // command of the conversation's own shows as before, its time from when its step began
    await p.say(at([...ask, ended], { running: { label: 'Bash', arg: 'bun test' }, stepStart: Date.now() - 5000, tokens: 420, helpers: null }));
    head = await p.js(HEAD);
    expect(head).toEqual(['Testing', 'Fix roundCents', '1 of 1', '1 step', expect.stringMatching(/^9:3\d$/), 'esc to stop']);
    expect(head.join(' ')).not.toContain('helper');
    expect(await p.js(ROWS)).toEqual([]);
    expect(await p.js(CARD)).toEqual(['bun test', expect.stringMatching(/^\d\.\d s$/)]);
    expect(await p.js(`document.querySelector('.subsw .atb').textContent`)).toBe('4 at once');
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// the user, with two screenshots of an Explore row opened on its steps: "when i click on the explor row, to see what the sub
// agent is doing, it keeps snapping up and wont let me see / it also looks wrong", under the row, newest at the bottom, stays
// open when it ends. The whole card was written again every second, so its list of steps was a new one each time, back at its
// top; every helper row with steps looked opened; the steps were raw calls ("⏺ Search(MCP)") in a black box of their own; the
// rows changed places as the helpers worked.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: an opened helper\'s steps stay where you scroll them through redraws, follow the newest otherwise, read as rows, and stay open when it ends', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 300_000;
    // an older reply's helper with the same id (a server that numbers its calls from 0 each time): it never opens for this one
    const older = [{ key: 'u1b', type: 'user', text: 'and the tests?', cards: [] }, { key: 'x0', rail: true, type: 'tool', label: 'Explore', arg: 'an older look', call: 'h1', view: { kind: 'agent', steps: 1, secs: 4, reason: 'done', content: 'x', trail: [{ at: t0 - 590_000, label: 'List', arg: '.', kind: 'list', count: 3 }], report: 'old' }, at: t0 - 600_000, ms: 4000 }, { key: 'd0', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 5, at: t0 - 590_000, steps: 1, calls: 1 }];
    const ask = [...older, { key: 'u2', type: 'user', text: 'what tools does hearth have?', cards: [] }];
    const STEPS = [['List', '~/project', { kind: 'list', count: 8 }], ['Search', 'MCP', { kind: 'search', count: 12 }], ['Search', 'MCP', { kind: 'search', count: 12 }], ['Read', '~/project/README.md', { kind: 'read', error: 'no such file' }], ['Read', '~/project/hearth-server/shared/one/very/deep/folder/of/tools/mcpserver.mjs', { kind: 'read', lines: 200, total: 812 }], ['Search', 'Terminal', { kind: 'search', count: 3 }]];
    for (let i = 0; i < 24; i++) STEPS.push(['Search', 'term ' + i, { kind: 'search', count: i }]);
    STEPS.push(['Search', 'MCP', { kind: 'search', count: 12 }]);
    const trail = (n) => STEPS.slice(0, n).map(([label, arg, more], i) => ({ at: t0 + 2000 + i * 3000, label, arg, ...more }));
    const helper = (id, task, n, started) => ({ id, kind: 'Explore', task, started, steps: n, tokens: 900 * n, last: n ? STEPS[n - 1][0] + '(' + STEPS[n - 1][1] + ')' : '', lastAt: t0 + 2000 + (n - 1) * 3000, log: [], trail: trail(n), trailFrom: 0 });
    // given newest-moved-last, as the app's list is: drawn in the order they began
    const live = (n, more = []) => ({ ...base, ...turnState([...ask, ...more], true), live: { phase: 'working', turnStart: t0, stepStart: null, tokens: 0, waiting: true, running: { label: 'Explore', arg: 'x' }, helpers: [helper('h2', 'what depends on it', 5, t0 + 1500), helper('h1', 'where it is', n, t0 + 1000)] } });
    await p.say(live(25));
    expect(await p.js(`[...document.querySelectorAll('#items .hp7 .ar')].map((e) => e.textContent)`)).toEqual(['where it is', 'what depends on it']);
    // no row looks opened until one is
    expect(await p.js(`document.querySelectorAll('#items .hp7.op').length`)).toBe(0);
    await p.click('[data-r7="hlp:h1"]');
    expect(await p.js(`[...document.querySelectorAll('#items .hp7')].map((r) => r.classList.contains('op'))`)).toEqual([true, false]);
    // its steps as rows, in the rows' words: the same step again in a row is one row; one it took before says so; a
    // failure says why; a long path keeps its end; the last row says it is working, with its time
    const ROWS9 = `[...document.querySelectorAll('#items .hl9s .hs9')].map((r) => [...r.children].slice(0, 4).map((c) => c.textContent))`;
    const rows = await p.js(ROWS9);
    expect(rows.slice(0, 5)).toEqual([['•', 'Listed', '~/project', '8 entries'], ['•', 'Searched', '“MCP”', '12 matches×2'], ['✗', 'Read', '~/project/README.md', 'no such file'], ['•', 'Read', '…/of/tools/mcpserver.mjs', '200 of 812 lines'], ['•', 'Searched', '“Terminal”', '3 matches']]);
    expect(rows.at(-1)).toEqual([expect.any(String), 'Working', 'on its next step', '']);
    expect(await p.js(`document.querySelector('#items .hl9').innerText`)).not.toMatch(/⏺|Search\(|Copy/);
    // the last step is the newest row, not a line under the helper's row as well
    expect(await p.js(`document.querySelector('[data-hk="hlp:h1"] .sub7')`)).toBe(null);
    // it follows its newest row
    const PLACE = `(() => { const s = document.querySelector('#items .hl9s'); return { top: Math.round(s.scrollTop), gap: Math.round(s.scrollHeight - s.clientHeight - s.scrollTop), same: s === window.__hl9, chip: s.parentElement.querySelector('.hl9n').hidden ? '' : s.parentElement.querySelector('.hl9n').textContent }; })()`;
    await p.js(`window.__hl9 = document.querySelector('#items .hl9s'), 1`);
    expect(await p.js(PLACE)).toMatchObject({ gap: 0, same: true, chip: '' });
    expect(await p.js(`document.querySelector('#items .hl9s').scrollHeight > document.querySelector('#items .hl9s').clientHeight + 100`)).toBe(true);
    // a new step: still at the newest
    await p.say(live(26));
    expect(await p.js(PLACE)).toMatchObject({ gap: 0, same: true });
    // scrolled up by hand: it stays there while steps come and the card is drawn again and again (it went back to its
    // top every second)
    await p.wheel(-150, '#items .hl9s');
    const left = await p.js(PLACE);
    expect(left.gap).toBeGreaterThan(100);
    for (let n = 27; n <= 30; n++) { await p.say(live(n)); await Bun.sleep(400); }
    const after = await p.js(PLACE);
    expect(after).toMatchObject({ top: left.top, same: true });
    expect(after.chip).toMatch(/^↓ \d+ newer$/);
    // the conversation did not move under it either
    // "↓ n newer": back to the newest, and it follows again
    await p.click('#items .hl9n');
    expect(await p.js(PLACE)).toMatchObject({ gap: 0, chip: '' });
    await p.say(live(31));
    expect(await p.js(PLACE)).toMatchObject({ gap: 0, same: true });
    expect((await p.js(ROWS9)).at(-2)).toEqual(['•', 'Searched', '“MCP”', '12 matches' + 'again']);
    // it ends: its finished row opens by itself on the same steps, at the newest, then its report, where its row was (it
    // came in above the helper still at work and went up out of sight); the other works on
    const TOP = (q) => `Math.round(document.querySelector(${JSON.stringify(q)}).getBoundingClientRect().top)`;
    const wasAt = await p.js(TOP('[data-r7="hlp:h1"]'));
    const ended = { key: 'x9', rail: true, type: 'tool', label: 'Explore', arg: 'where it is', call: 'h1', view: { kind: 'agent', steps: 31, secs: 95, reason: 'done', tokens: 27900, content: 'x', trail: trail(31), report: 'The tools are in **mcpserver.mjs**.' }, at: t0 + 1000, ms: 95_000 };
    await p.say({ ...live(31, [ended]), live: { ...live(31).live, helpers: [helper('h2', 'what depends on it', 6, t0 + 1500)] } });
    await Bun.sleep(300);
    const done = await p.js(`(() => { const d = document.querySelector('[data-k="x9"] .det7'); if (!d) return null; const s = d.querySelector('.hl9s'); return { rows: s.querySelectorAll('.hs9').length, gap: Math.round(s.scrollHeight - s.clientHeight - s.scrollTop), report: d.querySelector('.hrep9').innerText.trim(), live: s.querySelector('.hs9.now') != null }; })()`);
    expect(done).toEqual({ rows: 30, gap: 0, report: 'The tools are in mcpserver.mjs.', live: false });
    expect(await p.js(`document.querySelector('[data-k="x0"] .det7')`)).toBe(null);
    // under its row, what it did in one line, not every call it made
    expect(await p.js(`document.querySelector('[data-k="x9"] .sub7 .v').textContent`)).toBe('did: 28 searches · 1 list · 1 read · 1 failed');
    expect(await p.js(`document.querySelectorAll('#items .hp7').length`)).toBe(1);
    expect(Math.abs((await p.js(TOP('[data-r7="x9"]'))) - wasAt)).toBeLessThanOrEqual(2);
    // a click shuts it like any row
    await p.click('[data-r7="x9"]');
    expect(await p.js(`document.querySelector('[data-k="x9"] .det7')`)).toBe(null);
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// the user, with a screenshot of "Reading al… cat ~/.agentic/memory/facts/*.md.agentic/memory/facts/*.md; cat NOTES/MAP.md":
// the app's read before the first step is a row like any other, one word for its name and what it read (its lines), never
// the command it stands for, which never ran; nothing in a row's name is cut. (this one is an old chat's, saved without the
// count of its facts.)
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the memory read says Read and what it read, never the command it stands for, and no name is cut', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 20_000, cmd = 'cat ~/.agentic/memory/facts/*.md .agentic/memory/facts/*.md; cat NOTES/MAP.md';
    const raw = [
      { key: 'u3', type: 'user', text: 'test the helpers', cards: [] },
      { key: 'o1', rail: true, type: 'tool', label: 'Reading all memory files', arg: cmd, given: true, view: { kind: 'opening', title: 'Reading all memory files', command: cmd, lines: ['49 facts about you · 152 about this project', "Claude's notes: 40 topics"], content: 'hearth code read these for you.' }, at: t0 + 1000, ms: 30 },
    ];
    await p.say({ ...base, ...turnState(raw, true), live: { phase: 'working', turnStart: t0, stepStart: Date.now() - 1000, waiting: true, tokens: 0 } });
    expect((await p.js(PARTS)).flatMap((x) => x.lines)).toEqual(["Read | memory | 49 facts about you · 152 about this project · Claude's notes: 40 topics"]);
    expect(await p.js(`document.getElementById('items').innerText`)).not.toContain('cat ~/');
    expect(await p.js(`[...document.querySelectorAll('#items .l7 .nm')].filter((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width > e.clientWidth + 1; }).length`)).toBe(0);
    await p.click('[data-r7="o1"]');
    expect(await p.js(`document.querySelector('[data-k="o1"] .det7 .out').innerText`)).toBe("49 facts about you · 152 about this project\nClaude's notes: 40 topics");
    expect(p.got()).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// the user, with a screenshot of "Planning the next step · 1 step · 29 s" over "Read all memory files · 36 facts about you ·
// 107 about this project · 101 left out · Clau…" ("can we improve it?"; picked "1 · One grid"): the app's own read is no step
// of the reply, so the header says the first step and counts none; the row says how many of its facts were read, its words
// whole under it; the header's clock stands in the rows' time column; a bar runs while hearth writes a step it sends whole,
// and after a minute with no speed known it says it takes long.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: before the first step the memory read is a row and not a step, nothing of it is cut, and the clock stands over the rows’ times', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 29_000, cmd = 'cat ~/.agentic/memory/facts/*.md .agentic/memory/facts/*.md; cat NOTES/MAP.md';
    const lines = ['36 facts about you · 107 about this project · 101 left out', 'git: main, 3 changed · last 15 commits', '57 entries at the top of the folder', 'code map: 9 top folders', 'and its part terminal.md', "Claude's notes: 20 topics"];
    const ask = { key: 'u4', type: 'user', text: 'what skill is this?', cards: [] };
    const read = { key: 'o4', rail: true, type: 'tool', label: 'Reading all memory files', arg: cmd, given: true, view: { kind: 'opening', title: 'Reading all memory files', command: cmd, lines, facts: { read: 42, all: 143 }, content: 'hearth code read these for you.' }, at: t0 + 300, ms: null };
    const ran = { key: 'b4', rail: true, type: 'tool', label: 'Bash', arg: 'git status', view: { kind: 'bash', code: 0, lines: ['clean'] }, at: t0 + 20_000, ms: 6700 };
    const live = { phase: 'working', turnStart: t0, stepStart: t0 + 300, tokens: 0, waiting: true, whole: true, readSecs: 1, wholeTps: null, elsewhere: 'hearth' };
    const RUNS = `Boolean(document.querySelector('#items > .th8w.live8 .mtr.run'))`;
    const CUT = `[...document.querySelectorAll('#items .l7 .nm, #items .l7 .rs7, #items .sub7 .v, #items > .th8w.live8 .th8.lv')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)`;
    // the screenshot's moment: the box, no step counted, a bar that runs, the row in words, none cut
    await p.say({ ...base, todos: [], ...turnState([ask, read], true), live });
    expect(await p.js(START)).toEqual({ line: false, box: true, todo: false, steps: null, pinned: false });
    expect(await p.js(HEAD)).toEqual(['Writing the first step', 'shows when it’s done', expect.stringMatching(/^(29|3\d) s$/), 'esc to stop']);
    expect([await p.js(RUNS), await p.js(WARN)]).toEqual([true, false]);
    expect(await p.js(`[...document.querySelectorAll('[data-k="o4"] .nm, [data-k="o4"] .ar, [data-k="o4"] .rs7, [data-k="o4"] .sub7 .v')].map((e) => e.textContent)`)).toEqual(['Read', 'memory', '42 of 143 facts', "36 about you · 107 about this project · 101 did not fit · git: main, 3 changed · last 15 commits · 57 entries at the top of the folder · code map: 9 top folders · and its part terminal.md · Claude's notes: 20 topics"]);
    expect(await p.js(CUT)).toEqual([]);
    // after a minute, with no speed known: it says so, with Try again
    await p.say({ ...base, todos: [], ...turnState([ask, read], true), live: { ...live, turnStart: t0 - 50_000, stepStart: t0 - 50_000 } });
    expect((await p.js(HEAD)).slice(0, 3)).toEqual(['Writing the first step', 'taking longer than usual', 'Try again']);
    expect(await p.js(WARN)).toBe(true);
    // with a step of its own: one step, and the clock's right edge is the rows' times'
    await p.say({ ...base, todos: [], ...turnState([ask, read, ran], true), live: { ...live, stepStart: Date.now() - 2000, readSecs: 5, readTok: 3000, whole: false } });
    expect(await p.js(HEAD)).toEqual(expect.arrayContaining(['Thinking', '1 step', 'esc to stop']));
    expect(await p.js(`(() => { const r = (q) => { const e = document.querySelector(q).getBoundingClientRect(); return [Math.round(e.left), Math.round(e.right)]; }; return JSON.stringify(r('#items > .th8w.live8 .clk8')) === JSON.stringify(r('[data-k="b4"] .du')); })()`)).toBe(true);
    // done: the app counted its own read among the calls; the box does not (the older chats' too)
    const done = (calls) => ({ key: 'd4', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 32, at: Date.now(), steps: calls, calls });
    await p.say({ ...base, todos: [], ...turnState([ask, read, ran, done(2)], false), live: { phase: 'idle' } });
    expect(await p.js(`document.querySelector('#items > .th8w .th8').textContent`)).toMatch(/^1 step·32 s/);
    await p.say({ ...base, todos: [], ...turnState([ask, read, done(1)], false), live: { phase: 'idle' } });
    expect(await p.js(`document.querySelector('#items > .th8w .th8').textContent`)).toMatch(/^32 s/); // no "0 steps"
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// /connections in the window is a page of real cards (bridge.mjs sends the board as data), the one that needs you red
// with its fix; a click opens a card or its fix, and the key field is a real field whose key goes once, with Enter or
// Check & save, never drawn back.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: /connections is cards; the refused key’s fix and the key field send what the app needs', async () => {
  const p = await openPage();
  try {
    const cards = [
      { id: 'hearth', group: 'model', title: 'hearth', tag: '••8CfY', state: 'bad', big: 'Refused its key', line: 'customers.hearth.monster · hearth', says: 'Reached in 101 ms, but the API key was not accepted', hint: 'It answered, so the address is right: only the key is wrong.', fix: { label: 'Paste a new key', kind: 'key', at: 'hearth → Tools → API → Keys' }, jobs: ['Main conversation', '/btw'], inUse: true },
      { id: 'gpu', group: 'model', title: 'GPU box', tag: '••FwAA', state: 'ok', big: 'Working', line: 'gpu.lan · coder:30b', says: 'answered in 240 ms', fix: null, jobs: [], inUse: false },
      { id: 'mcp:hearth', group: 'tools', title: 'hearth', tag: 'MCP', state: 'ok', big: '58 tools', line: 'customers.hearth.monster', says: '45 only read · 13 may change things · each asks first', fix: null, jobs: [], inUse: false },
    ];
    const jobs = [{ id: 'main', label: 'Main conversation', service: 'hearth', model: 'hearth' }, { id: 'btw', label: '/btw', service: 'hearth', model: 'hearth-2b' }];
    const board = { cards, jobs, sum: { bad: 1, ok: 2, off: 0, busy: 0, unknown: 0 }, index: 0, view: 'board', keyFor: null, typed: 0, note: null };
    await p.say({ ...base, panel: { kind: 'connections', rows: [], board } });
    expect(await p.js(`[...document.querySelectorAll('.ccard .nm')].map((e) => e.textContent)`)).toEqual(['hearth', 'GPU box', 'hearth']);
    expect(await p.js(`document.querySelector('.cboard .chd .sum').textContent`)).toBe('1 needs you · 2 working');
    expect(await p.js(`document.querySelector('.ccard.bad .big').textContent`)).toBe('Refused its key');
    expect(await p.js(`document.querySelector('.ccard.on')?.dataset.ccard`)).toBe('hearth');
    expect(await p.js(`document.querySelector('.cjobs').textContent`)).toContain('Main conversation · hearth, /btw · hearth-2b');
    await p.click('[data-cfix="hearth"]');
    await p.click('[data-ccard="gpu"]');
    await p.click('[data-cact="conn-check"]');
    // The key field: what is typed stays in the field (and out of the page's state); Enter sends it once.
    await p.say({ ...base, panel: { kind: 'connections', rows: [], board: { ...board, view: 'key', keyFor: 'hearth' } } });
    expect(await p.js(`document.querySelector('.ckeyf .where').textContent`)).toContain('hearth → Tools → API → Keys');
    expect(await p.js(`document.activeElement?.id`)).toBe('ckey');
    await p.type('hk_test_0123456789');
    await p.say({ ...base, panel: { kind: 'connections', rows: [], board: { ...board, view: 'key', keyFor: 'hearth', note: 'still here' } } });
    expect(await p.js(`document.getElementById('ckey').value`)).toBe('hk_test_0123456789'); // a new state keeps it
    await p.press('Enter', 13);
    await Bun.sleep(200);
    const acts = p.got().filter((m) => m.from === 'socket' && m.t === 'act').map(({ from, t, ...m }) => m);
    expect(acts).toEqual([
      { do: 'conn-card', id: 'hearth', open: true },
      { do: 'conn-card', id: 'gpu', open: true },
      { do: 'conn-check' },
      { do: 'conn-key', key: 'hk_test_0123456789' },
    ]);
    // nothing typed in the field reached the app as keys
    expect(p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('')).not.toContain('hk_test');
    expect(await p.js(`document.getElementById('ckey').value`)).toBe('');
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// the ctx pop-up changes the context window. The meter (used, where it cleans up, the service's limit) and the sizes; a
// click on one sends it; a size past the limit is crossed and sends nothing. hearth at 128k by default, every size to 128k
// picked with a click; and a key hearth holds at 64k still shows 64k as its most.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the ctx pop-up shows the window’s meter and changes it with a click', async () => {
  const p = await openPage();
  try {
    const { windowView } = await import('../src/app/context-window.mjs');
    const sizes = async () => p.js(`[...document.querySelectorAll('.cwseg button')].map((b) => [b.firstChild.textContent, b.disabled, b.className])`);
    const show = async (ctx, limit, used, cleanAt) => {
      const win = windowView({ ctx, used, cleanAt, limit, service: 'customers.hearth.monster', hearth: true });
      const meter = { remote: true, state: 'on', name: 'hearth', where: 'customers.hearth.monster', ctx, ctxUsed: used, pct: win.pct, ctxWord: win.sizes.find((x) => x.on)?.word, win };
      await p.say({ ...base, meter });
    };
    // hearth's default, 128k: every size to it can be picked, 256k is past what hearth takes
    await show(131072, 131072, 40776, 114278);
    // the card opens from the title bar's one button: its menu's Details
    await p.click('#mbtn');
    await p.click('#mdrop [data-act="usage"]');
    const card = await p.js(`document.getElementById('ucard').textContent`);
    expect(card).toContain('31%');
    expect(card).toContain('40,776 of 131,072 tokens');
    expect(card).toContain('73,502 to go');
    expect(card).toContain('hearth’s limit 128k');
    expect(card).toContain('The most hearth takes.');
    expect(await sizes()).toEqual([['16k', false, ''], ['32k', false, ''], ['64k', false, ''], ['128k', false, 'on'], ['256k', true, '']]);
    await p.click('[data-ctxset="262144"]'); // crossed out: nothing
    await p.click('[data-ctxset="131072"]'); // the one in use: nothing
    await p.click('[data-ctxset="65536"]'); // down to 64k: sent
    let acts = p.got().filter((m) => m.from === 'socket' && m.t === 'act').map(({ from, t, ...m }) => m);
    expect(acts).toEqual([{ do: 'ctx-set', n: 65536 }]);
    // a key hearth holds at 64k: its door says 65,536, so 64k is the most and 128k is crossed out
    await show(65536, 65536, 6965, 40550);
    expect(await sizes()).toEqual([['16k', false, ''], ['32k', false, ''], ['64k', false, 'on'], ['128k', true, ''], ['256k', true, '']]);
    expect(await p.js(`document.getElementById('ucard').textContent`)).toContain('hearth’s limit 64k');
    await p.click('[data-ctxset="131072"]'); // crossed out: nothing more
    await p.click('[data-ctxset="32768"]');
    acts = p.got().filter((m) => m.from === 'socket' && m.t === 'act').map(({ from, t, ...m }) => m);
    expect(acts).toEqual([{ do: 'ctx-set', n: 65536 }, { do: 'ctx-set', n: 32768 }]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// . A tab dragged along the strip in a real browser, its path recorded frame by frame: it lifts only past 4 px (a press that
// does not move is a click), keeps the same place under the pointer all the way, the others slide aside one by one, and it
// lands with no jump; the order is the server's after (⌘ numbers follow), the moved tab is shown; esc puts one back;
// ⌃⇧PageUp moves the shown one.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a tab drags to another place naturally, and the order holds', async () => {
  const p = await openPage();
  try {
    await p.say(base);
    await p.click('[data-act="newtab"]');
    await p.click('[data-act="newtab"]');
    const ids = () => p.js(`[...document.querySelectorAll('.ctab')].map((t) => Number(t.dataset.tab))`);
    for (let i = 0; i < 80 && (await ids()).length < 3; i++) await Bun.sleep(50);
    expect(await ids()).toEqual([1, 2, 3]);
    const box = (i) => p.js(`(() => { const r = document.querySelectorAll('.ctab')[${i}].getBoundingClientRect(); return { l: r.left, r: r.right, y: r.top + r.height / 2, w: r.width }; })()`);
    const shown = () => p.js(`Number(document.querySelector('.ctab.on')?.dataset.tab)`);
    const mouse = (type, x, y) => p.on('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    // a press that moves 2 px is still a click: tab 1 shown, nothing lifted
    const b0 = await box(0);
    await mouse('mouseMoved', b0.l + 40, b0.y); await mouse('mousePressed', b0.l + 40, b0.y);
    await mouse('mouseMoved', b0.l + 42, b0.y);
    expect(await p.js(`Boolean(document.querySelector('.ctab.lift'))`)).toBe(false);
    await mouse('mouseReleased', b0.l + 42, b0.y); await Bun.sleep(300);
    expect(await shown()).toBe(1);
    expect(await ids()).toEqual([1, 2, 3]);
    // Tab 1 dragged past tab 3's middle, 6 px a frame, the page sampling every frame (rAF) the lifted tab's left edge and
    // the others' places.
    await p.js(`(() => { window.__path = []; const go = () => { const ts = [...document.querySelectorAll('.ctab')]; window.__path.push({ at: performance.now(), lifted: document.querySelector('.ctab.lift')?.getBoundingClientRect().left ?? null, lefts: ts.map((t) => t.getBoundingClientRect().left), ids: ts.map((t) => Number(t.dataset.tab)) }); if (window.__path.length < 2000) requestAnimationFrame(go); }; requestAnimationFrame(go); })()`);
    const b2 = await box(2);
    const grab = b0.l + 40;
    await mouse('mousePressed', grab, b0.y);
    const follow = [];
    const end = grab + (b2.l - b0.l) + 12; // a little past where it is held, at the strip's end
    for (let x = grab; x <= end; x += 6) {
      await mouse('mouseMoved', x, b0.y);
      const left = await p.js(`document.querySelector('.ctab.lift')?.getBoundingClientRect().left ?? null`);
      if (left != null) follow.push(left - x);
    }
    expect(follow.length).toBeGreaterThan(10);
    // the same place under the pointer every step (held inside the strip at its end only)
    const held = follow.slice(0, -3);
    expect(Math.max(...held) - Math.min(...held)).toBeLessThan(1);
    expect(Math.abs(held[0] - (b0.l - grab))).toBeLessThan(1);
    // the two it passed have slid left by its width (their transition ends within a few frames)
    await Bun.sleep(300);
    const slid = await p.js(`[...document.querySelectorAll('.ctab')].map((t) => t.style.transform)`);
    expect(slid[1]).toMatch(/^translateX\(-\d/);
    expect(slid[2]).toMatch(/^translateX\(-\d/);
    const before = await p.js(`document.querySelector('.ctab.lift').getBoundingClientRect().left`);
    await mouse('mouseReleased', end, b0.y);
    await Bun.sleep(700);
    const path = await p.js(`window.__path.splice(0)`);
    expect(await ids()).toEqual([2, 3, 1]);
    expect(await shown()).toBe(1);
    // landing: from where it was let go to its new slot, never a jump of more than 40 px in one frame, and where it
    // ends drawn again is where it glided to
    const landed = path.filter((f) => f.at > 0);
    const glide = landed.map((f) => (f.ids[0] === 1 ? f.lefts[0] : f.ids.indexOf(1) >= 0 ? f.lefts[f.ids.indexOf(1)] : null)).filter((v) => v != null);
    let jump = 0;
    for (let i = 1; i < glide.length; i++) jump = Math.max(jump, Math.abs(glide[i] - glide[i - 1]));
    expect(jump).toBeLessThan(Math.max(40, Math.abs(before - (await box(2)).l) / 2 + 1));
    expect(Math.abs(glide.at(-1) - (await box(2)).l)).toBeLessThan(1);
    // the server keeps it: ⌘1 is tab 2 now, and the moved tab says ⌘3
    expect(await p.js(`document.querySelectorAll('.ctab')[2].querySelector('.k').textContent`)).toBe('⌘3');
    await Bun.sleep(300);
    expect(await ids()).toEqual([2, 3, 1]);
    // esc while dragging puts it back
    const c0 = await box(0);
    await mouse('mouseMoved', c0.l + 30, c0.y); await mouse('mousePressed', c0.l + 30, c0.y);
    for (let x = c0.l + 30; x < c0.l + 30 + c0.w * 1.6; x += 8) await mouse('mouseMoved', x, c0.y);
    expect(await p.js(`Boolean(document.querySelector('.ctab.lift'))`)).toBe(true);
    await p.press('Escape', 27);
    await mouse('mouseReleased', c0.l + 30 + c0.w * 1.6, c0.y);
    await Bun.sleep(500);
    expect(await ids()).toEqual([2, 3, 1]);
    // ⌃⇧PageUp: the shown tab (1, at the end) one place to the left
    for (const t of ['rawKeyDown', 'keyUp']) await p.on('Input.dispatchKeyEvent', { type: t, key: 'PageUp', code: 'PageUp', windowsVirtualKeyCode: 33, modifiers: 2 | 8 });
    await Bun.sleep(400);
    expect(await ids()).toEqual([2, 1, 3]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

// The redesign: each place opens from the rail over the chat, a tab click is the chat again; Review keeps and undoes a hunk
// in the real repo; the keys are not the conversation's while a place is in front; ⌘B folds the rail to icons.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the rail opens Agents, Review, Git and a hub page over the chat; Review keeps and undoes a hunk; ⌘K finds places; ⌘B folds the rail', async () => {
  const p = await openPage();
  const { execSync } = await import('node:child_process');
  const sh = (c) => String(execSync(c, { cwd: p.folder, stdio: 'pipe' }));
  sh('git init -q && git config user.email t@example.com && git config user.name t && printf "a\\nb\\nc\\nd\\ne\\nf\\ng\\nh\\ni\\nj\\nk\\n" > cart.mjs && git add cart.mjs && git commit -qm first');
  sh('printf "a\\nB\\nc\\nd\\ne\\nf\\ng\\nh\\ni\\nJ\\nk\\n" > cart.mjs && printf "new\\n" > fresh.txt');
  const until = async (expr) => { for (let i = 0; i < 80; i++) { if (await p.js(expr)) return true; await Bun.sleep(60); } return false; };
  try {
    await p.say(base);
    // the slim title bar: the model, and ⌘K on the right; its old buttons are gone
    expect(await p.js(`[document.getElementById('tb').getBoundingClientRect().height, document.querySelectorAll('#tb .bb').length, Boolean(document.querySelector('#tb .kbtn'))]`)).toEqual([44, 0, true]);
    // Agents: a card for the one tab, shown on the left
    await p.click('[data-place="agents"]');
    expect(await until(`document.querySelectorAll('#agcards .agc').length === 1`)).toBe(true);
    expect(await p.js(`[document.getElementById('pview').hidden, document.querySelector('#agcards .agc.on .top em').textContent, document.querySelector('[data-place="agents"]').classList.contains('on')]`)).toEqual([false, 'Shown', true]);
    // the keys are not the conversation's while a place is in front; esc is the chat again
    await p.type('zz');
    expect(p.got().filter((m) => m.from === 'keys')).toEqual([]);
    await p.press('Escape', 27);
    expect(await p.js(`document.getElementById('pview').hidden`)).toBe(true);
    // Review: the two hunks and the new file; Keep stages the first, Undo puts the second back (a copy kept first)
    await p.click('[data-place="review"]');
    expect(await until(`document.querySelectorAll('.hunk [data-rvkeep]').length === 2`)).toBe(true);
    expect(await p.js(`[...document.querySelectorAll('[data-rvfile]')].map((e) => e.dataset.rvfile)`)).toEqual(['cart.mjs', 'fresh.txt', 'got.jsonl', 'stand-in.mjs', 'state.json']);
    await p.click('[data-rvkeep]');
    expect(await until(`document.querySelectorAll('.hunk.kept').length === 1`)).toBe(true);
    expect(sh('git diff --cached --numstat')).toBe('1\t1\tcart.mjs\n');
    await p.click('[data-rvundo]');
    expect(await until(`document.querySelectorAll('[data-rvundo]').length === 0`)).toBe(true);
    expect(sh('cat cart.mjs').split('\n').slice(0, 11).join('')).toBe('aBcdefghijk');
    expect(sh(`ls "$HEARTH_CODE_HOME/window/undone" 2>/dev/null || ls ${JSON.stringify(process.env.HEARTH_CODE_HOME ?? '')}/window/undone`).trim().length > 0).toBe(true);
    // Commit… goes to the conversation as a message (the app's own checks hold), and the chat is shown
    await p.click('[data-rv="commit"]');
    expect(p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('')).toContain('Commit the changes I kept');
    expect(await p.js(`document.getElementById('pview').hidden`)).toBe(true);
    // Git: the branch and its commit, no remote
    await p.click('[data-place="git"]');
    expect(await until(`Boolean(document.querySelector('.branch b'))`)).toBe(true);
    expect(await p.js(`[document.querySelector('.branch b').textContent.length > 0, document.querySelector('.box.wide .li .lt').textContent]`)).toEqual([true, 'first']);
    // a hub page inside the window
    await p.click('[data-place="p:memory"]');
    expect(await until(`/\\/memory$/.test(document.querySelector('.pframe-page')?.src ?? '')`)).toBe(true);
    // a tab click is the chat again
    await p.click('[data-tab]');
    expect(await p.js(`[document.getElementById('pview').hidden, document.querySelector('[data-place="chat"]').classList.contains('on')]`)).toEqual([true, true]);
    // ⌘K finds a place: "agen" first is Agents, enter opens it
    await p.click('[data-act="find"]');
    await p.type('agen');
    expect(await p.js(`document.querySelector('.pal .o.on .ow').textContent`)).toBe('Agents');
    await p.press('Enter', 13);
    expect(await p.js(`[Boolean(document.getElementById('palscrim')), document.getElementById('pview').hidden]`)).toEqual([false, false]);
    // ⌘B: icons only, kept; again: the names
    await p.on('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'b', code: 'KeyB', windowsVirtualKeyCode: 66, modifiers: 4 });
    await p.on('Input.dispatchKeyEvent', { type: 'keyUp', key: 'b', code: 'KeyB', windowsVirtualKeyCode: 66, modifiers: 4 });
    expect(await until(`document.getElementById('rail').getBoundingClientRect().width === 52`)).toBe(true);
    expect(await p.js(`localStorage.getItem('rail-folded')`)).toBe('1');
    // the fold you make glides: its width sampled every frame goes one way only, over several frames, to 188
    const path = await p.js(`new Promise((done) => { const w = []; const rail = document.getElementById('rail'); document.querySelector('[data-act="fold"]').click(); const t0 = performance.now(); const tick = () => { w.push(Math.round(rail.getBoundingClientRect().width)); if (performance.now() - t0 < 400) requestAnimationFrame(tick); else done(w); }; requestAnimationFrame(tick); })`);
    expect(path.at(-1)).toBe(188);
    expect(path.every((w, i) => i === 0 || w >= path[i - 1])).toBe(true);
    expect(new Set(path.filter((w) => w > 52 && w < 188)).size).toBeGreaterThanOrEqual(4);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

// The Agents page: cards in named sections on the right, each a click; the left side is the one picked and today's numbers,
// with no card in it. A question is answered there, a message sent, Stop asks first; what is typed stays.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the Agents page has sections of cards you click, a side that only shows, and answers, messages and Stop go to the chat', async () => {
  const p = await openPage();
  const until = async (expr) => { for (let i = 0; i < 80; i++) { if (await p.js(expr)) return true; await Bun.sleep(60); } return false; };
  const acts = () => p.got().filter((m) => m.from === 'socket' && ['say', 'pick', 'stop'].includes(m.do)).map(({ from, t, ...m }) => m);
  const now = Date.now(), day0 = new Date(now).setHours(0, 0, 0, 0), at = Math.max(day0 + 1, now - 60_000);
  saveSession(p.folder, 'closed-one', { title: 'Name the export <b>file</b>', messages: [], items: [{ key: 'u', type: 'user', text: 'Name it' }, { key: 'r', type: 'tool', label: 'Read', arg: 'a.mjs', view: { kind: 'read', lines: 3 }, at, ms: 2 }, { key: 'd', type: 'done', reason: 'interrupted', secs: 5, at: at + 1 }] });
  const box = { at: 0, tabs: [{ header: 'Page', question: 'Which page should I fix?', several: false, ticks: false, options: [{ label: 'The old one', about: 'It is a leftover', type: false, recommended: true }, { label: 'Another', about: '', type: false, recommended: false }, { label: 'Type something…', about: '', type: true, recommended: false }], selected: 0, ticked: [], typed: '', answer: null }] };
  try {
    await p.say({ ...base, perm: { id: 'q7', name: 'Ask', title: 'Ask', options: [], box } });
    await p.click('[data-place="agents"]');
    const sections = `[...document.querySelectorAll('#agcards section')].map((s) => s.querySelector('h3').textContent + ' ' + s.querySelectorAll('.agc').length)`;
    expect(await until(`document.querySelectorAll('#agcards .agc').length === 2`)).toBe(true);
    expect(await p.js(sections)).toEqual(['Needs you 1', 'Closed today 1']);
    // what is a click: every card, with a hand and an arrow or "Shown"; nothing on the left side but its buttons
    expect(await p.js(`[...document.querySelectorAll('.agc')].map((c) => [getComputedStyle(c).cursor, c.getAttribute('role'), Boolean(c.querySelector('.top em').textContent || c.querySelector('.top em svg'))])`)).toEqual([['pointer', 'button', true], ['pointer', 'button', true]]);
    expect(await p.js(`[document.querySelectorAll('.agleft .agc').length, getComputedStyle(document.getElementById('agday')).cursor, getComputedStyle(document.getElementById('agday')).borderTopWidth, document.querySelectorAll('#agday button, #agday [role="button"]').length]`)).toEqual([0, 'auto', '0px', 0]);
    // the question whole, its answers but not the row you type into; one click answers, and it cannot go twice
    expect(await p.js(`[document.querySelector('.agq p').textContent, [...document.querySelectorAll('[data-agrow] span')].map((e) => e.textContent)]`)).toEqual(['Which page should I fix?', ['The old oneSuggested', 'Another']]);
    for (const [w, h] of [[1000, 720], [1340, 860]]) { await p.on('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await Bun.sleep(80); expect([w, await p.js(`[...document.querySelectorAll('[data-agrow]')].every((b) => b.getBoundingClientRect().bottom <= document.getElementById('agpt').getBoundingClientRect().top)`)]).toEqual([w, true]); }
    await p.click('[data-agrow="1"]');
    expect(acts()).toEqual([{ do: 'pick', id: 'q7', at: 0, row: 1 }]);
    expect(await p.js(`[...document.querySelectorAll('[data-agrow]')].every((b) => b.disabled)`)).toBe(true);
    // another question: your own words
    await p.say({ ...base, perm: { id: 'q8', name: 'Ask', title: 'Ask', options: [], box } });
    expect(await until(`document.querySelector('[data-agrow]')?.disabled === false`)).toBe(true);
    await p.click('#agin'); await p.type('the one in docs'); await Bun.sleep(1300);
    expect(await p.js(`[document.getElementById('agin').value, document.activeElement.id]`)).toEqual(['the one in docs', 'agin']); // the page redrew; the words and the cursor stayed
    await p.press('Enter', 13);
    expect(acts().at(-1)).toEqual({ do: 'pick', id: 'q8', text: 'the one in docs' });
    // at work: a message, then Stop, which asks first
    await p.say({ ...base, perm: null, live: { phase: 'working', turnStart: now, tokens: 0, running: { label: 'Bash', arg: 'bun test', say: 'Run the tests' } } });
    expect(await until(`document.querySelector('#agcards h3').textContent === 'Working now'`)).toBe(true);
    expect(await p.js(`document.querySelector('#agpb p').textContent`)).toBe('Run the tests');
    await p.click('#agin'); await p.type('and the tax'); await p.click('[data-agact="send"]');
    expect(acts().at(-1)).toEqual({ do: 'say', text: 'and the tax' });
    await p.click('[data-agact="stop"]');
    expect([acts().at(-1).do, await p.js(`document.querySelector('[data-agact="stop"]').textContent`)]).toEqual(['say', 'Stop it?']);
    await p.click('[data-agact="stop"]');
    expect(acts().at(-1)).toEqual({ do: 'stop' });
    // a closed chat: a click shows it (its title as words, never as markup); no message to it, but Reopen
    await p.click('.agc', 1);
    expect(await p.js(`[document.querySelector('#agph h4').textContent, document.querySelector('.agc.on h5').textContent, document.getElementById('agin').disabled, [...document.querySelectorAll('.agacts button')].map((b) => b.textContent)]`)).toEqual(['Name the export <b>file</b>', 'Name the export <b>file</b>', true, ['Reopen']]);
    expect(await p.js(`document.querySelector('.agc.on .agd').className`)).toBe('agd stopped');
    // a block of its timeline is that request; the pick is kept when the page is left and opened again
    await p.click('[data-agturn]');
    expect(await p.js(`[document.querySelector('#agpb p').textContent, Boolean(document.querySelector('[data-agact="whole"]'))]`)).toEqual(['Name it', true]);
    await p.click('[data-place="chat"]'); await p.click('[data-place="agents"]');
    expect(await p.js(`document.querySelector('.agc.on h5').textContent`)).toBe('Name the export <b>file</b>');
    // a press held while the page would draw again: the click still lands; a card with nothing new stays the same element
    const spot = await p.js(`(() => { const c = document.querySelector('.agc:not(.on)'), r = c.getBoundingClientRect(); window.__card = document.querySelector('.agc.on'); return { x: r.x + 60, y: r.y + 30 }; })()`);
    await Bun.sleep(1300);
    expect(await p.js(`window.__card === document.querySelector('.agc.on')`)).toBe(true);
    await p.on('Input.dispatchMouseEvent', { type: 'mousePressed', ...spot, button: 'left', clickCount: 1 });
    await p.say({ ...base, perm: null, live: { phase: 'working', turnStart: now, tokens: 0, running: { label: 'Bash', arg: 'bun test', say: 'Something new' } } }); await Bun.sleep(1300);
    await p.on('Input.dispatchMouseEvent', { type: 'mouseReleased', ...spot, button: 'left', clickCount: 1 });
    expect(await until(`document.querySelector('.agc.on')?.classList.contains('tall') && document.querySelector('.agc.on p').textContent === 'Something new'`)).toBe(true);
    // find: a chat by its name, and none
    await p.click('#agfind'); await p.type('export');
    expect(await p.js(sections)).toEqual(['Closed today 1']);
    await p.type('zzz');
    expect(await p.js(`document.getElementById('agcards').textContent`)).toBe('No chat matches “exportzzz”.');
    // nothing cut off at the window's usual sizes
    for (const [w, h] of [[1340, 860], [1803, 844], [1000, 720]]) { await p.on('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await Bun.sleep(80); expect([w, await p.js(`(() => { const v = document.querySelector('.pv[data-view="agents"]'), i = document.getElementById('agin').getBoundingClientRect(); return [v.scrollWidth <= v.clientWidth, i.bottom < innerHeight, document.getElementById('agday').getBoundingClientRect().bottom <= innerHeight + 1]; })()`)]).toEqual([w, [true, true, true]]); }
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: /model and /connections open whole inside the model pop-up, with ← Back; the prompt stays below', async () => {
  const p = await openPage();
  try {
    const sent = () => p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('');
    const models = [{ id: 'hearth', word: 'hearth', name: 'hearth', where: 'customers.hearth.monster', on: true }];
    await p.say({ ...base, models, local: [], efforts: [], effortLevel: null });
    // the menu opens from the model's button in the title bar's middle
    await p.click('[data-act="modelmenu"]');
    await p.click('#mdrop [data-run="/model"]');
    // the command went, and the pop-up stays open
    expect(sent()).toContain('/model\r');
    expect(await p.js(`Boolean(document.getElementById('mdrop'))`)).toBe(true);
    // the app's panel arrives: drawn inside the pop-up, not in the prompt's place
    const rows = ['Pick a model', '❯ hearth 4.0   customers.hearth.monster', '  hearth 3.0   customers.hearth.monster'].map((t) => [[t, null, null, 0]]);
    await p.say({ ...base, models, local: [], efforts: [], effortLevel: null, panel: { kind: 'model', rows } });
    expect(await p.js(`document.querySelector('#mdrop.mpanel .hd').textContent`)).toContain('Every model and its settings');
    expect(await p.js(`document.querySelector('#mdrop.mpanel #panel').textContent`)).toContain('hearth 4.0');
    expect(await p.js(`document.querySelectorAll('#panel').length`)).toBe(1);
    expect(await p.js(`Boolean(document.querySelector('#bottom #panel'))`)).toBe(false);
    // inside the window, taller than the menu
    expect(await p.js(`(() => { const r = document.getElementById('mdrop').getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight && r.width > 400; })()`)).toBe(true);
    // ← Back: esc to the app (its panel closes), the menu again
    await p.click('#mdrop [data-mback]');
    expect(sent().endsWith('\x1b')).toBe(true);
    await p.say({ ...base, models, local: [], efforts: [], effortLevel: null });
    expect(await p.js(`Boolean(document.querySelector('#mdrop [data-run="/connections"]'))`)).toBe(true);
    // /connections the same way; esc goes back one level, then closes
    await p.click('#mdrop [data-run="/connections"]');
    expect(sent()).toContain('/connections\r');
    await p.say({ ...base, models, local: [], efforts: [], effortLevel: null, panel: { kind: 'connections', rows: ['Connections', '  hearth · connected'].map((t) => [[t, null, null, 0]]) } });
    expect(await p.js(`document.querySelector('#mdrop.mpanel .hd').textContent`)).toContain('Connections');
    await p.press('Escape', 27);
    expect(sent().endsWith('\x1b')).toBe(true);
    await p.say({ ...base, models, local: [], efforts: [], effortLevel: null });
    expect(await p.js(`Boolean(document.querySelector('#mdrop:not(.mpanel)'))`)).toBe(true);
    await p.press('Escape', 27);
    expect(await p.js(`Boolean(document.getElementById('mdrop'))`)).toBe(false);
    // a model picked in the panel closes it in the app: the pop-up closes with it
    await p.click('[data-act="modelmenu"]');
    await p.click('#mdrop [data-run="/model"]');
    await p.say({ ...base, models, local: [], efforts: [], effortLevel: null, panel: { kind: 'model', rows } });
    await p.say({ ...base, models, local: [], efforts: [], effortLevel: null });
    await Bun.sleep(50);
    expect(await p.js(`Boolean(document.getElementById('mdrop'))`)).toBe(false);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The model menu in two panes: the list on the left in two groups (Online, This Mac), only what is connected and what is on
// this Mac; a click on a row shows it on the right and sends nothing, Use or enter switches; the one in use holds the
// effort, the context and the key; typing filters; ←→ the effort; × asks before a saved service is removed; the meter opens
// the Context view; every view is the same size, its head as tall as the search row, one label column, one right edge.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the model menu is two panes — the list, and the model clicked with its readings; Use switches, × asks first, the Context view, one size, all aligned', async () => {
  const p = await openPage();
  try {
    const models = [{ id: 'hearth', word: 'hearth', name: 'hearth-4.0', where: 'customers.hearth.monster', on: true, st: 'online', ms: 420, ctx: '256k' }, { id: 'gpu', word: 'gpu', name: 'coder:30b', where: 'gpu.lan:60009', on: false, ctx: '1M' }];
    const efforts = [{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }];
    const parts = [['rules', 'Instructions', 7600], ['notes', 'Project notes', 2800], ['you', 'Your messages', 10800], ['think', 'Its thinking', 15300], ['said', 'Its replies', 1000], ['calls', 'Its tool calls', 4300], ['results', 'Tool results', 37300]];
    const ctxParts = { total: 79100, counted: true, parts: parts.map(([id, label, tokens]) => ({ id, label, note: '', tokens })), tools: [{ label: 'Files read', n: 11, tokens: 19400 }, { label: 'Commands', n: 36, tokens: 12600 }], biggest: [{ tool: 'Read', arg: 'window/server.mjs', tokens: 3600 }] };
    const ctxHistory = { points: [2000, 9000, 30000, 52000, 79100], asks: [0, 3], cleanAt: 117965 };
    const state = { ...base, modelName: 'hearth-4.0', models, efforts, effortLevel: 'high', stats: { ctx: 262144, ctxUsed: 79100 } };
    await p.say(state);
    const sent = () => p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('');
    const rows = () => p.js(`[...document.querySelectorAll('#mdrop .it')].map((i) => i.querySelector('.l').textContent + (i.getAttribute('aria-checked') === 'true' ? ' ✓' : ''))`);
    const text = (sel) => p.js(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);
    const right = () => p.js(`[document.querySelector('#mdrop .pvh .mnm')?.textContent, document.querySelector('#mdrop .pvh .tag')?.textContent ?? null]`);
    await p.click('[data-act="modelmenu"]');
    // the model in use: its name and state in the head, the button's effort; four readings
    expect(await p.js(`[document.getElementById('pillname').textContent, document.querySelector('#mdrop .pvh .msub').textContent, document.getElementById('mbeff').textContent]`)).toEqual(['hearth 4.0', 'Ready · customers.hearth.monster', 'High']);
    expect(await p.js(`[...document.querySelectorAll('#mdrop .facts .fv')].map((e) => e.textContent)`)).toEqual(['hearth', '256k', '420 ms', '79.1k']);
    // the list: hearth's models and the saved services, no groups; the one in use ticked with the cursor on it; × on a
    // saved service that is not in use
    expect(await p.js(`[...document.querySelectorAll('#mdrop .grp')].map((g) => g.textContent)`)).toEqual([]);
    expect(await rows()).toEqual(['hearth 4.0 ✓', 'coder:30b']);
    expect(await p.js(`[document.querySelector('#mdrop .it.cur')?.dataset.model, Boolean(document.querySelector('#mdrop .it[data-model="gpu"] .x')), Boolean(document.querySelector('#mdrop .it[data-model="hearth"] .x')), Boolean(document.querySelector('#mdrop .it[data-local] .x'))]`)).toEqual(['hearth', true, false, false]);
    // a click on a row shows it and sends nothing; beside the one in use, row by row; Use (or enter) switches
    await p.click('#mdrop .it[data-model="gpu"] .l');
    expect([sent(), ...(await right())]).toEqual(['', 'coder:30b', 'Not in use']);
    expect(await p.js(`[...document.querySelectorAll('#mdrop .cmp td.ck')].map((e) => e.textContent)`)).toEqual(['Runs on', 'Context', 'First word', 'This chat']);
    expect(await text('#mdrop .btn.go')).toBe('Use coder:30b↵');
    // one size, one frame: the same box in each view; the head as tall as the search row; the left edge, the label column
    // and the right edge the same in every part
    const lay = () => p.js(`(() => {
      const R = (e) => e.getBoundingClientRect(), d = document.getElementById('mdrop'), pr = R(d.querySelector('.pr')), L = pr.left + 16, Rt = pr.right - 16, r1 = (v) => Math.round(v);
      const vis = (s) => [...d.querySelectorAll(s)].filter((e) => e.offsetParent);
      const mq = R(d.querySelector('.mq')), ph = R(d.querySelector('.pvh'));
      return { size: r1(R(d).width) + 'x' + r1(R(d).height), head: [r1(mq.height), r1(ph.height), r1(mq.bottom - ph.bottom)],
        lefts: [...new Set(vis('.pvh > :first-child, .pvb > :not(.ctl):not(.cmore), .pvb .nrow .k, .pvf > :first-child:not(.mrow), .pvf .mrow .k, .cmp td.ck').map((e) => r1(R(e).left - L)))],
        rights: [...new Set(vis('.pvh > :last-child, .pvf > :last-child:not(.mrow), .pvf .mrow .go, .pvb .nrow > :last-child, .pvb .cmore > :last-child, .pvb > .facts, .pvb > .cmp, .pvb > .cvcols, .pvb > .cvtop').map((e) => r1(Rt - R(e).right)))],
        values: [...new Set(vis('.pvb .nrow .seg, .pvb .nrow .cbar, .pvb .nrow .cvbar, .pvf .mrow .v, .pvb .ctop').map((e) => r1(R(e).left - L)))] };
    })()`);
    const other = await lay();
    expect(other).toEqual({ size: '880x458', head: [45, 45, 0], lefts: [0], rights: [0], values: [] });
    await p.click('#mdrop .it[data-model="hearth"] .l');
    expect(await lay()).toEqual({ size: '880x458', head: [45, 45, 0], lefts: [0], rights: [0], values: [74] });
    // typing filters (the keys go nowhere else), backspace takes one off, esc clears, then closes
    await p.type('cod');
    expect([await text('#mdrop .mq .qt'), await rows()]).toEqual(['cod', ['coder:30b']]);
    await p.press('Backspace', 8);
    expect(await text('#mdrop .mq .qt')).toBe('co');
    await p.type('x');
    expect(await text('#mdrop .none')).toBe('No model matches “cox”');
    await p.press('Escape', 27);
    expect([await text('#mdrop .mq .qt'), (await rows()).length]).toEqual(['Switch model…', 2]);
    expect(sent()).toBe('');
    // ←→: the effort, and the title bar's button with it at once
    await p.press('ArrowLeft', 37);
    expect(sent()).toBe('/effort medium\r');
    expect(await p.js(`[document.getElementById('mbeff').textContent, document.querySelector('#mdrop [data-effort="medium"]').classList.contains('on')]`)).toEqual(['Medium', true]);
    // × asks first, in the right pane; Cancel and esc keep it; Remove sends the act once and the menu stays open
    const forgets = () => p.got().filter((m) => m.from === 'socket' && m.t === 'act' && m.do === 'model-forget').map(({ id, side }) => id + ':' + side);
    await p.click('#mdrop .it[data-model="gpu"] .x');
    expect([await text('#mdrop .pvh .mnm'), await p.js(`[...document.querySelectorAll('#mdrop .pvf .btn')].map((b) => b.textContent)`), sent()]).toEqual(['Remove coder:30b?', ['Cancel', 'Remove'], '/effort medium\r']);
    await p.press('Enter', 13);
    expect([forgets(), await text('#mdrop .pvh .mnm')]).toEqual([[], 'Remove coder:30b?']);
    await p.click('#mdrop [data-mforget-no]');
    expect([forgets(), await text('#mdrop .pvh .mnm')]).toEqual([[], 'coder:30b']);
    await p.click('#mdrop .it[data-model="gpu"] .x');
    await p.press('Escape', 27);
    expect([forgets(), await p.js(`Boolean(document.getElementById('mdrop'))`), await text('#mdrop .pvh .mnm')]).toEqual([[], true, 'coder:30b']);
    await p.click('#mdrop .it[data-model="gpu"] .x');
    await p.click('#mdrop [data-mforget-yes]');
    expect([forgets(), await p.js(`Boolean(document.getElementById('mdrop'))`)]).toEqual([['gpu:api'], true]);
    await p.press('Escape', 27);
    // the Context view: what fills it, how it grew; the meter opens it, ← and esc go back; the same size
    await p.say({ ...state, effortLevel: 'medium', ctxParts, ctxHistory });
    await p.click('[data-act="modelmenu"]');
    expect(await p.js(`[...document.querySelectorAll('#mdrop .ctop .cpart')].map((e) => e.textContent)`)).toEqual(['Tool results37.3k', 'Its thinking15.3k', 'Your messages10.8k', 'Instructions7.6k', 'Its tool calls4.3k', 'Project notes2.8k', 'Its replies1.0k']);
    await p.click('#mdrop .pvb .cm');
    expect([await text('#mdrop.ctxv .pvh .mnm'), await text('#mdrop.ctxv .pvh .msub'), (await lay()).size]).toEqual(['Context', 'hearth 4.0 · 79.1k of 256k · 30%', '880x458']);
    expect(await p.js(`[...document.querySelectorAll('#mdrop .cvr')].map((e) => e.querySelector('.nm').textContent + ' ' + e.querySelector('.tk').textContent + ' ' + e.querySelector('.pc').textContent)`)).toEqual(['Tool results 37.3k 47%', 'Its thinking 15.3k 19%', 'Your messages 10.8k 14%', 'Instructions 7.6k 10%', 'Its tool calls 4.3k 5%', 'Project notes 2.8k 4%', 'Its replies 1.0k 1%']);
    expect(await p.js(`[document.querySelectorAll('#mdrop .cvg .ask').length, document.querySelector('#mdrop .cvsub').textContent, Boolean(document.querySelector('#mdrop .pvf [data-act="usage"]'))]`)).toEqual([2, 'Files read 19.4kCommands 12.6k', true]);
    expect((await lay()).rights).toEqual([0]);
    await p.press('Escape', 27);
    expect([await p.js(`Boolean(document.querySelector('#mdrop.ctxv'))`), await text('#mdrop .pvh .mnm')]).toEqual([false, 'hearth 4.0']);
    await p.click('#mdrop .pvb .cvopen');
    await p.click('#mdrop [data-ctxback]');
    expect(await p.js(`Boolean(document.querySelector('#mdrop.ctxv'))`)).toBe(false);
    await p.press('Escape', 27);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

// The context's size in the model menu. The Size row under Effort: only the sizes the server gives; one too small for the
// instructions and project notes is crossed out; a size above what the chat holds is sent at once; one under it asks
// first (Cancel, esc, enter do nothing), then Use sends it and the row says the next message sums the chat up; a key the
// door gives 128k has no 256k; a model whose window isn't changed here (another service) has no row.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the model menu’s Size row shows the sizes the server gives and changes the context with a click', async () => {
  const p = await openPage();
  try {
    const { windowView } = await import('../src/app/context-window.mjs');
    const models = [{ id: 'hearth', word: 'hearth', name: 'hearth-4.0', where: 'customers.hearth.monster', on: true, st: 'online', ms: 420, ctx: '128k' }, { id: 'gpu', word: 'gpu', name: 'coder:30b', where: 'gpu.lan:60009', on: false, ctx: '1M' }];
    const efforts = [{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }];
    const parts = [['rules', 'Instructions', 7600], ['notes', 'Project notes', 2800], ['you', 'Your messages', 10800], ['think', 'Its thinking', 15300], ['said', 'Its replies', 1000], ['calls', 'Its tool calls', 4300], ['results', 'Tool results', 37300]];
    const ctxParts = { total: 79100, counted: true, parts: parts.map(([id, label, tokens]) => ({ id, label, note: '', tokens })), tools: [], biggest: [] };
    const stateOf = (ctx, limit) => {
      const win = windowView({ ctx, used: 79100, cleanAt: Math.round(ctx * 0.9), limit, service: 'customers.hearth.monster', hearth: true });
      return { ...base, modelName: 'hearth-4.0', models, local: [], efforts, effortLevel: 'high', ctxParts, stats: { ctx, ctxUsed: 79100 }, meter: { remote: true, state: 'on', name: 'hearth', where: 'customers.hearth.monster', ctx, ctxUsed: 79100, pct: win.pct, ctxWord: Math.round(ctx / 1024) + 'k', win } };
    };
    const sizes = () => p.js(`[...document.querySelectorAll('#mdrop [data-ctxsize]')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '') + (b.disabled ? ' x' : '') + (b.classList.contains('under') ? ' !' : ''))`);
    const note = () => p.js(`document.querySelector('#mdrop .szn')?.textContent ?? null`);
    const acts = () => p.got().filter((m) => m.from === 'socket' && m.t === 'act' && m.do === 'ctx-set').map((m) => m.n);
    const lay = () => p.js(`(() => {
      const R = (e) => e.getBoundingClientRect(), d = document.getElementById('mdrop'), pr = R(d.querySelector('.pr')), L = pr.left + 16, Rt = pr.right - 16, r1 = (v) => Math.round(v), b = d.querySelector('.pvb');
      return { size: r1(R(d).width) + 'x' + r1(R(d).height), scrolls: b.scrollHeight > b.clientHeight + 1, segs: [...d.querySelectorAll('.pvb .nrow .seg')].map((e) => [r1(R(e).left - L), r1(Rt - R(e).right)]) };
    })()`);
    // the user's key: the door gives 256k; 128k in use (the size kept on this Mac)
    await p.say(stateOf(131072, 262144));
    await p.click('[data-act="modelmenu"]');
    expect(await p.js(`[...document.querySelectorAll('#mdrop .nrow .k')].map((e) => e.textContent)`)).toEqual(['Effort', 'Size', 'Context']);
    expect(await sizes()).toEqual(['16k x', '32k !', '64k !', '128k*', '256k']);
    expect(await note()).toBe('hearth gives your key up to 256k · smaller answers sooner, cleans up sooner');
    expect(await p.js(`[...document.querySelectorAll('#mdrop .facts .fn')][1].textContent`)).toBe('your size · up to 256k');
    // the same frame: Effort's and Size's controls start and end in the same places; nothing scrolls
    expect(await lay()).toEqual({ size: '880x458', scrolls: false, segs: [[74, 0], [74, 0]] });
    // crossed out and the one in use: nothing; 256k (more than the chat holds): sent at once
    await p.click('#mdrop [data-ctxsize="16384"]');
    await p.click('#mdrop [data-ctxsize="131072"]');
    await p.click('#mdrop [data-ctxsize="262144"]');
    expect([acts(), await sizes()]).toEqual([[262144], ['16k x', '32k !', '64k !', '128k', '256k*']]);
    // the app's word comes back: 256k in use
    await p.say(stateOf(262144, 262144));
    expect([await sizes(), await p.js(`document.getElementById('mbctx').textContent`)]).toEqual([['16k x', '32k !', '64k !', '128k', '256k*'], '30%· 79.1k of 256k']);
    // 64k (under the chat's 79.1k) asks first; Cancel, esc and enter send nothing and keep the menu
    await p.click('#mdrop [data-ctxsize="65536"]');
    expect(await note()).toBe('This chat holds 79.1k, more than 64k: your next message sums it up first.CancelUse 64k');
    await p.click('#mdrop [data-szno]');
    await p.click('#mdrop [data-ctxsize="65536"]');
    await p.press('Enter', 13);
    await p.press('Escape', 27);
    expect([acts(), await note(), await p.js(`Boolean(document.getElementById('mdrop'))`)]).toEqual([[262144], 'hearth gives your key up to 256k · smaller answers sooner, cleans up sooner', true]);
    await p.click('#mdrop [data-ctxsize="65536"]');
    await p.click('#mdrop [data-szyes]');
    expect(acts()).toEqual([262144, 65536]);
    await p.say(stateOf(65536, 262144));
    expect([await sizes(), await note()]).toEqual([['16k x', '32k !', '64k*', '128k', '256k'], 'Your next message sums this chat up to fit 64k first.']);
    await p.press('Escape', 27);
    // a new key: the door gives 128k, so 256k isn't there
    await p.say(stateOf(131072, 131072));
    await p.click('[data-act="modelmenu"]');
    expect([await sizes(), await note()]).toEqual([['16k x', '32k !', '64k !', '128k*'], 'hearth gives your key up to 128k · smaller answers sooner, cleans up sooner']);
    await p.press('Escape', 27);
    // another service: its window isn't changed here, so no Size row
    await p.say({ ...base, modelName: 'coder:30b', models: models.map((m) => ({ ...m, on: m.id === 'gpu' })), local: [], ctxParts, stats: { ctx: 1000000, ctxUsed: 79100 }, meter: { remote: true, state: 'on', name: 'coder:30b', where: 'gpu.lan:60009', ctx: 1000000, ctxUsed: 79100, pct: 8, ctxWord: '977k', win: null } });
    await p.click('[data-act="modelmenu"]');
    expect([await sizes(), await note()]).toEqual([[], null]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

// the model button opens a menu of the saved models and the efforts, a pick typed as /remote and /effort are. (The Chats
// list's other-Mac tags went with the sharing between Macs) before taking over one open in a window there.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the model button opens its menu, and a pick runs /remote or /effort', async () => {
  const p = await openPage();
  try {
    const models = [{ id: 'hearth', word: 'hearth', name: 'hearth', where: 'customers.hearth.monster', on: true }, { id: 'coder', word: 'coder', name: 'coder:30b', where: 'hearth', on: false }];
    await p.say({ ...base, models, efforts: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }], effortLevel: 'high' });
    const sent = () => p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('');
    const menu = () => p.js(`(() => { const m = document.getElementById('mdrop'); return m ? [...m.querySelectorAll('.it[data-model]')].map((i) => i.querySelector('.l').textContent + (i.getAttribute('aria-checked') === 'true' ? ' ✓' : '')) : null; })()`);
    expect(await menu()).toBe(null);
    await p.click('[data-act="modelmenu"]');
    expect(await menu()).toEqual(['hearth ✓', 'coder:30b']);
    // it hangs under the model's button, centred on it
    expect(await p.js(`(() => { const m = document.getElementById('mdrop').getBoundingClientRect(), b = document.getElementById('mbtn').getBoundingClientRect(); return m.top >= b.bottom && Math.abs((m.left + m.right) / 2 - (b.left + b.right) / 2) < 2; })()`)).toBe(true);
    expect(await p.js(`[...document.querySelectorAll('#mdrop [data-effort]')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : ''))`)).toEqual(['Low', 'High*']);
    // a click on a row shows it on the right and sends nothing; its Use switches
    await p.click('.it[data-model="coder"]');
    expect([sent(), await p.js(`document.querySelector('#mdrop .pvh .mnm').textContent`)]).toEqual(['', 'coder:30b']);
    await p.click('#mdrop .btn.go[data-model="coder"]');
    expect([sent(), await menu()]).toEqual(['/remote coder\r', null]);
    // the one in use changes nothing; an effort is run and the menu stays
    await p.click('[data-act="modelmenu"]');
    await p.click('.it[data-model="hearth"]');
    expect(sent()).toBe('/remote coder\r');
    await p.click('[data-act="modelmenu"]');
    await p.click('[data-effort="low"]');
    expect(sent()).toBe('/remote coder\r/effort low\r');
    expect(await p.js(`document.querySelector('#mdrop [data-effort="low"]').classList.contains('on')`)).toBe(true);
    await p.press('Escape', 27);
    expect(await menu()).toBe(null);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

// The prompt box as a text field. A real field ("allow me to copy and click in the chat field like claude code"): a click
// puts its caret where it landed; what is typed there goes to the app with where the caret is (act input); a highlight
// anywhere in the chat copies itself (act copy); one in the field is the field's (⌘C).
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a click in the prompt box puts the cursor there, and a highlight copies itself', async () => {
  const p = await openPage();
  try {
    await p.say({ ...base, input: { value: 'fix the tax rounding now', cursor: 24 } });
    const acts = () => p.got().filter((m) => m.from === 'socket' && m.t === 'act').map(({ from, t, ...m }) => m);
    const clickAt = async (at) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.on('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 }); await Bun.sleep(200); };
    // where the words before a place end on the screen: the field's font, from its left edge (one line, so its middle)
    const xOf = (before) => p.js(`(() => { const ta = document.getElementById('ptext'), cs = getComputedStyle(ta), r = ta.getBoundingClientRect(); const c = document.createElement('canvas').getContext('2d'); c.font = cs.font; return { x: r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) + c.measureText(${JSON.stringify(before)}).width + 1, y: r.top + r.height / 2 }; })()`);
    expect(await p.js(`document.getElementById('ptext').value`)).toBe('fix the tax rounding now');
    // A click on "tax" (the 9th letter, 0-based 8) puts the caret before it, in the field; a click alone sends nothing
    await clickAt(await xOf('fix the '));
    expect(await p.js(`[document.activeElement.id, document.getElementById('ptext').selectionStart]`)).toEqual(['ptext', 8]);
    expect(acts()).toEqual([]);
    // what is typed there goes in there, and the app hears the words and where the caret is
    await p.type('a ');
    expect(await p.js(`document.getElementById('ptext').value`)).toBe('fix the a tax rounding now');
    expect(acts().filter((m) => m.do === 'input').at(-1)).toMatchObject({ value: 'fix the a tax rounding now', cursor: 10 });
    // A click past the last letter: the caret at the end
    await clickAt(await p.js(`(() => { const r = document.getElementById('ptext').getBoundingClientRect(); return { x: r.right - 4, y: r.top + r.height / 2 }; })()`));
    expect(await p.js(`document.getElementById('ptext').selectionStart`)).toBe(26);
    // A highlight in the field is the field's (⌘C copies it): nothing goes to the app for it
    await p.js(`document.getElementById('ptext').setSelectionRange(0, 3)`);
    await Bun.sleep(400);
    expect(acts().filter((m) => m.do === 'copy')).toEqual([]);
    // A highlight in the conversation copies itself: the words go to the app as act copy, and a note says so.
    const word = await p.js(`(() => { const el = [...document.querySelectorAll('#convo *')].find((e) => e.children.length === 0 && e.textContent.includes('Math.floor')); const r = document.createRange(); const n = [...el.childNodes].find((c) => c.nodeType === 3 && c.textContent.includes('Math.floor')); r.setStart(n, n.textContent.indexOf('Math.floor')); r.setEnd(n, n.textContent.indexOf('Math.floor') + 'Math.floor'.length); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, text: r.toString() }; })()`);
    expect(word.text).toBe('Math.floor');
    for (const type of ['mouseMoved', 'mousePressed', 'mouseMoved', 'mouseReleased']) await p.on('Input.dispatchMouseEvent', { type, x: word.x, y: word.y, button: 'left', clickCount: 1 });
    await p.js(`(() => { const el = [...document.querySelectorAll('#convo *')].find((e) => e.children.length === 0 && e.textContent.includes('Math.floor')); const n = [...el.childNodes].find((c) => c.nodeType === 3 && c.textContent.includes('Math.floor')); const r = document.createRange(); r.setStart(n, n.textContent.indexOf('Math.floor')); r.setEnd(n, n.textContent.indexOf('Math.floor') + 'Math.floor'.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
    for (let i = 0; i < 40 && !acts().some((m) => m.do === 'copy'); i++) await Bun.sleep(50);
    expect(acts().filter((m) => m.do === 'copy')).toEqual([{ do: 'copy', text: 'Math.floor' }]);
    expect(await p.js(`document.querySelector('.toast')?.textContent`)).toBe('copied 10 chars to clipboard');
    // A click that clears the highlight copies nothing more.
    const before = acts().filter((m) => m.do === 'copy').length;
    await p.click('[data-act="side"]');
    await Bun.sleep(400);
    expect(acts().filter((m) => m.do === 'copy').length).toBe(before);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// Compact that works. Clicked while a reply ran, the app turned it away with a notice the strip never drew, so the click
// did nothing; the count stayed the last reply's. Now the button says what it will do (After this reply, Cancel compact,
// Compacting), the strip says a compact waits and draws the app's notice while it works, and a summary that freed room says
// how much in a toast.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: Compact says what it will do while it works, the strip says a compact waits, and a toast says what it freed', async () => {
  const p = await openPage();
  try {
    const parts = [['rules', 'Instructions', 14300], ['notes', 'Project notes', 4900], ['you', 'Your messages', 15100], ['think', 'Its thinking', 15600], ['said', 'Its replies', 1100], ['calls', 'Its tool calls', 2100], ['results', 'Tool results', 53300]];
    const ctxParts = { total: 106400, counted: true, parts: parts.map(([id, label, tokens]) => ({ id, label, note: '', tokens })), tools: [], biggest: [] };
    const models = [{ id: 'hearth', word: 'hearth', name: 'hearth-4.0', where: 'customers.hearth.monster', on: true, st: 'online', ms: 420, ctx: '128k' }];
    const stateOf = (more) => ({ ...base, modelName: 'hearth-4.0', models, local: [], ctxParts, stats: { ctx: 131072, ctxUsed: 106400 }, meter: { remote: true, state: 'on', name: 'hearth', where: 'customers.hearth.monster', ctx: 131072, ctxUsed: 106400, pct: 81, ctxWord: '128k', win: null }, ...more });
    const button = () => p.js(`(() => { const b = [...document.querySelectorAll('#mdrop .nrow button.mini')].find((e) => e.dataset.run === '/compact' || e.disabled && /Compact/.test(e.textContent)); return b ? b.textContent + (b.disabled ? ' (off)' : '') : null; })()`);
    const strip = () => p.js(`document.getElementById('status').textContent`);
    const typed = () => p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('');
    const menu = async () => { if (!(await p.js(`Boolean(document.getElementById('mdrop'))`))) await p.click('[data-act="modelmenu"]'); };
    const working = { phase: 'working', turnStart: Date.now(), tokens: 40 };
    // at rest: Compact
    await p.say(stateOf({}));
    await menu();
    expect(await button()).toBe('Compact');
    // while a reply runs: After this reply, and a click types /compact (the app makes it wait for the reply's end)
    await p.say(stateOf({ live: working }));
    expect(await button()).toBe('After this reply');
    await p.click('#mdrop .nrow button.mini[data-run="/compact"]');
    expect(typed()).toContain('/compact\r');
    // the app's word comes back: a compact waits, and the strip says so with the app's notice beside it
    await p.say(stateOf({ live: working, compactAfter: true, notice: 'Compact after this reply: it runs when this reply ends' }));
    expect(await strip()).toBe('⏵ Compact after this reply' + 'Compact after this reply: it runs when this reply ends');
    await menu();
    expect(await button()).toBe('Cancel compact');
    // a refusal while it works is drawn too (before: the strip kept only a queued message, so nothing showed)
    await p.say(stateOf({ live: working, notice: 'Wait for hearth code to finish, or press esc first', queued: 'also check the README' }));
    expect(await strip()).toBe('Wait for hearth code to finish, or press esc first' + 'Waiting to send · 1· goes to hearth code when this step ends1also check the README');
    // the summary being written: the button says so and is not pressed again; solid, not faded
    await p.say(stateOf({ live: { ...working, verb: 'Compacting' } }));
    expect(await button()).toBe('Compacting (off)');
    expect(await p.js(`getComputedStyle(document.querySelector('#mdrop .nrow button.mini[disabled]')).opacity`)).toBe('1');
    // done: the new count, and a toast says what it freed
    await p.say({ ...stateOf({ stats: { ctx: 131072, ctxUsed: 21000 }, ctxParts: { ...ctxParts, total: 21000 } }), also: [{ t: 'feed', e: { v: 1, t: 'compacted', at: Date.now(), summary: 'GOAL …', n: 1, from: 106400, to: 21000 } }] });
    expect(await p.js(`document.querySelector('.toast')?.textContent ?? null`)).toBe('Freed 85.4k · now 21.0k of 128k');
    await menu();
    expect([await button(), await p.js(`document.querySelector('#mdrop .nrow .cn')?.textContent ?? null`)]).toEqual(['Compact', '21.0k of 128k']);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// A background job waited on: the header names the job and what it is, with a
// bar across the wait and its time left going down, instead of "Jobs job1"; narrow, the tag stays; once the reply has
// ended, a chip over the box says the job still runs, and it is not there while a reply runs.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a job waited on says which job, what it is and the time left; after the reply a chip says it still runs', async () => {
  const p = await openPage();
  try {
    const t0 = Date.now() - 60_000, raw = turnRaw(t0), from = Date.now() - 60_000;
    const job = { id: 'job1', about: '30-minute session watch', started: Date.now() - 540_000, act: 'wait', wait: 600, from };
    const working = (j, more = {}) => ({ ...base, ...turnState(raw.slice(0, 7), true), ...more, live: { phase: 'working', turnStart: t0, stepStart: from, tokens: 3, running: { label: 'Jobs', arg: 'job1', job: j } } });
    await p.say(working(job));
    const BAR1 = `(() => { const b = document.querySelector('.th8.lv1'); return b ? { verb: b.querySelector('.vg8 > span').textContent, tag: b.querySelector('.jb8')?.textContent ?? null, about: b.querySelector('.jd8')?.offsetParent ? b.querySelector('.jd8').textContent : null, cells: [...b.querySelectorAll('.c8')].filter((c) => c.offsetParent).map((c) => c.textContent), fill: parseFloat(b.querySelector('.jw8 i')?.style.width ?? 'NaN'), over: b.scrollWidth - b.clientWidth } : null; })()`;
    let one = null;
    for (let i = 0; i < 20 && !one?.tag; i++) { await Bun.sleep(100); one = await p.js(BAR1); }
    expect(one.verb).toBe('Waiting on');
    expect(one.tag).toBe('job1');
    expect(one.about).toBe('30-minute session watch');
    expect(one.cells[0]).toBe('');
    expect(one.cells[1]).toMatch(/^(9:0\d|8:5\d) left$/);
    expect(one.fill).toBeGreaterThan(9);
    expect(one.fill).toBeLessThan(12);
    expect(one.over).toBeLessThanOrEqual(1);
    await Bun.sleep(1300);
    expect((await p.js(BAR1)).cells[1]).not.toBe(one.cells[1]);
    // narrow: nothing goes and nothing is cut, the to-do and the steps on a second line if need be (before, the bar
    // and what the job is were hidden here)
    await p.on('Emulation.setDeviceMetricsOverride', { width: 760, height: 860, deviceScaleFactor: 1, mobile: false });
    await Bun.sleep(600);
    const narrow = await p.js(BAR1);
    expect([narrow.tag, narrow.about, narrow.cells.length, narrow.over <= 1]).toEqual(['job1', '30-minute session watch', 2, true]);
    await p.on('Emulation.setDeviceMetricsOverride', { width: 1340, height: 860, deviceScaleFactor: 1, mobile: false });
    // a look and a stop: their own verbs, no bar
    await p.say(working({ ...job, act: 'look', wait: 0 }));
    await Bun.sleep(400);
    expect(await p.js(BAR1)).toMatchObject({ verb: 'Checking on', tag: 'job1', cells: [] });
    await p.say(working({ ...job, act: 'stop', wait: 0 }));
    await Bun.sleep(400);
    expect(await p.js(BAR1)).toMatchObject({ verb: 'Stopping', tag: 'job1', cells: [] });
    // while a reply runs, no chip, though the job runs
    const jobs = [{ id: 'job1', about: '30-minute session watch', started: Date.now() - 600_000 }];
    const CHIP = `[...document.querySelectorAll('#status .jc9')].filter((c) => c.offsetParent).map((c) => c.textContent)`;
    await p.say(working(job, { jobs }));
    await Bun.sleep(400);
    expect(await p.js(CHIP)).toEqual([]);
    // the reply over, the job still running: its chip, its clock going on
    await p.say({ ...base, ...turnState(raw, false), jobs });
    let chip = [];
    for (let i = 0; i < 20 && !chip.length; i++) { await Bun.sleep(100); chip = await p.js(CHIP); }
    expect(chip).toHaveLength(1);
    // its ring turns while nothing says how far it has got, then its id, what it is and its clock
    expect(chip[0]).toMatch(/^job130-minute session watch10:0\d$/);
    await Bun.sleep(1200);
    expect((await p.js(CHIP))[0]).not.toBe(chip[0]);
    // the job ended: no chip
    await p.say({ ...base, ...turnState(raw, false), jobs: [] });
    await Bun.sleep(400);
    expect(await p.js(CHIP)).toEqual([]);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// A job's chip clicked: its card over the box, a pointer at the chip, what the app answers (bridge.mjs 'job-detail') drawn as
// one sentence, a bar, four numbers and Now / Output / Details; Stop asks first; Esc takes back the question, then closes
// the card, and never reaches the app as an Esc; Ask and Copy; a job that ended keeps its chip, saying how, until its ✕.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a job chip clicked opens its card; Stop asks first; Esc, Ask, Copy and an ended chip\'s ✕', async () => {
  const p = await openPage();
  try {
    const now = Date.now();
    const jobsAll = [
      { id: 'job1', about: 'Copy the photos', started: now - 150_000, ended: null, code: null, stopped: null, helper: false, pct: 47 },
      { id: 'job2', about: 'Copy with --info=progress2', started: now - 60_000, ended: now - 30_000, code: 1, stopped: null, helper: false, pct: null },
    ];
    const st = { ...base, jobsAll };
    await p.say(st);
    const CHIPS = `[...document.querySelectorAll('#status .jc9')].map((c) => c.textContent)`;
    let chips = [];
    for (let i = 0; i < 20 && chips.length < 2; i++) { await Bun.sleep(100); chips = await p.js(CHIPS); }
    expect(chips[0]).toMatch(/^job1Copy the photos47% · 2:3\d$/);
    expect(chips[1]).toBe('job2✕ failed · exit 1✕');
    const acts = (what) => p.got().filter((m) => m.from === 'socket' && m.do === what);
    const keys = () => p.got().filter((m) => m.from === 'keys').map((m) => m.data).join('');
    await p.click('[data-jcchip="job1"]');
    expect(acts('job-detail').map((m) => m.id)).toContain('job1');
    expect(await p.js(`document.querySelector('#jcard .ld')?.textContent`)).toBe('Reading what it printed…');
    const lines = ['part-09.bin', '  2621440 100%    1.20MB/s   00:00:02 (xfer#10, to-check=10/60)', 'part-10.bin', '  1048576  40%    1.10MB/s   00:00:01'];
    const d1 = { id: 'job1', about: 'Copy the photos', started: now - 150_000, description: 'Copy the photos to the backup drive', command: 'rsync -a --progress photos/ /Volumes/Backup/photos/', cwd: '~/Pictures', pid: 4242, helper: false, ended: null, code: null, stopped: null, lines, more: 0, printed: 9000, lastOut: now,
      progress: { from: 'rsync', pct: 17, rate: '1.10MB/s', left: null, files: { done: 10, total: 60 }, done: 1048576, filePct: 40 }, activity: { procs: [{ pid: 4242, cpu: 3.1, mem: 3_000_000, name: 'rsync' }, { pid: 4243, cpu: 1, mem: 2_000_000, name: 'rsync' }], cpu: 4.1, mem: 5_000_000, net: null } };
    await p.say({ ...st, also: [{ t: 'job-detail', id: 'job1', d: d1 }] });
    await Bun.sleep(300);
    const card = await p.js(`(() => { const c = document.getElementById('jcard'), r = c.getBoundingClientRect(), chip = document.querySelector('#status .jc9.on').getBoundingClientRect();
      return { verb: c.querySelector('.big b').textContent, says: c.querySelector('.big span').textContent, tiles: [...c.querySelectorAll('.tl')].map((t) => t.textContent), few: c.querySelector('.jcout.few').textContent, act: c.querySelector('.act').textContent,
        lit: document.querySelector('#status .jc9.on [data-jcchip], #status .jc9.on')?.dataset.jcchip, above: r.bottom <= chip.top, width: Math.round(r.width), buttons: [...c.querySelectorAll('.ft .b')].map((b) => b.textContent) }; })()`);
    expect(card).toMatchObject({ verb: 'Copying', lit: 'job1', above: true, act: 'rsync ×2 · 4.1% CPU · 4.8 MB memory', buttons: ['Ask hearth code', 'Copy output', 'Stop'] });
    expect(card.says).toMatch(/^17% · file 11 of 60 · 1\.1 MB\/s · about \d+ min \d+ s left$/);
    expect(card.tiles.slice(0, 2)).toEqual(['Done10 of 60 filesthis file 40%', 'Speed1.1 MB/s']);
    expect(card.tiles[3]).toMatch(/^Left~\d+ min \d+ sfrom the files so far$/);
    expect(card.few).toBe(lines.slice(-3).join('\n'));
    expect(card.width).toBeLessThanOrEqual(600);
    await p.click('[data-tab="out"]');
    expect(await p.js(`document.querySelector('#jcard .jcout.all').textContent`)).toBe(lines.join('\n'));
    await p.click('[data-tab="info"]');
    expect(await p.js(`document.querySelector('#jcard .info').textContent`)).toContain('Commandrsync -a --progress photos/ /Volumes/Backup/photos/Folder~/Pictures');
    // Stop asks first; Esc takes the question back and the card stays; the app never gets the Esc
    await p.click('[data-jca="stop"]');
    expect(await p.js(`document.querySelector('#jcard .ft .q').textContent`)).toBe('Stop job1? It stops partway: what it has done so far stays, the rest is not done.');
    await p.press('Escape', 27);
    expect(await p.js(`[Boolean(document.getElementById('jcard')), Boolean(document.querySelector('#jcard .ft .q'))]`)).toEqual([true, false]);
    expect(acts('job-stop')).toEqual([]);
    await p.click('[data-jca="stop"]');
    await p.click('[data-jca="stop-yes"]');
    expect(acts('job-stop').map((m) => m.id)).toEqual(['job1']);
    await p.click('[data-jca="copy"]');
    expect(acts('copy').at(-1).text).toBe(lines.join('\n'));
    await p.press('Escape', 27);
    expect(await p.js(`Boolean(document.getElementById('jcard'))`)).toBe(false);
    expect(keys()).not.toContain('\x1b');
    // Ask: the question goes as one typed, and the card closes
    await p.click('[data-jcchip="job1"]');
    await p.say({ ...st, also: [{ t: 'job-detail', id: 'job1', d: d1 }] });
    await p.click('[data-jca="ask"]');
    expect(acts('say').map((m) => m.text)).toEqual(['How is job1 going?']);
    expect(await p.js(`Boolean(document.getElementById('jcard'))`)).toBe(false);
    // a click outside closes it
    await p.click('[data-jcchip="job1"]');
    await p.click('#convo');
    expect(await p.js(`Boolean(document.getElementById('jcard'))`)).toBe(false);
    // an ended job: why it failed first (rsync's error heads its usage), its exit code, Remove instead of Stop
    await p.click('[data-jcchip="job2"]');
    const d2 = { id: 'job2', about: 'Copy with --info=progress2', started: now - 60_000, description: 'Copy with --info=progress2', command: 'rsync -a --info=progress2 photos/ copy/', cwd: '~/Pictures', pid: 4250, helper: false, ended: now - 30_000, code: 1, stopped: null, lines: ["rsync: unrecognized option `--info=progress2'", 'usage: rsync [-0468BCDEFHIKLOPRSTWVabcdghiklnopqrtuvxyz] [-e program]', '        source ... directory'], more: 0, printed: 1400, lastOut: now - 30_000, progress: null, activity: null };
    await p.say({ ...st, also: [{ t: 'job-detail', id: 'job2', d: d2 }] });
    await Bun.sleep(300);
    expect(await p.js(`(() => { const c = document.getElementById('jcard'); return [c.querySelector('.big').textContent, c.querySelector('.tl').textContent, [...c.querySelectorAll('.ft .b')].map((b) => b.textContent)]; })()`))
      .toEqual(["Failedexit 1 after 30 s: rsync: unrecognized option `--info=progress2'", 'Exit code1it went wrong', ['Ask hearth code', 'Copy output', 'Remove from the list']]);
    // its chip's ✕: the chip goes from the list, its card with it
    await p.click('[data-jcx="job2"]');
    expect(acts('job-dismiss').map((m) => m.id)).toEqual(['job2']);
    expect(await p.js(`Boolean(document.getElementById('jcard'))`)).toBe(false);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The folder button (29 Dec, "1 · Tidy row"; before, the row's folder was words that took no click): its picker lists the
// folders worked in lately with their branch; a folder moves the window there (server.mjs moveTo), the page loads itself
// again and says where it is now, with Switch back.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the folder button opens its picker, a folder moves the window there, and Switch back returns', async () => {
  const p = await openPage({ env: { HEARTH_CODE_FOLDERS_TEMP: '1' } });
  try {
    const other = mkdtempSync(join(tmpdir(), 'window-page-other-'));
    mkdirSync(join(other, '.git')); writeFileSync(join(other, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    appendFileSync(join(HOME, 'history.jsonl'), `${JSON.stringify({ cwd: other, text: 'hi', at: new Date().toISOString() })}\n`);
    const until = async (expr) => { for (let i = 0; i < 100; i++) { if (await p.js(`(() => { try { return Boolean(${expr}); } catch { return false; } })()`)) return true; await Bun.sleep(80); } return false; };
    await p.say({ ...base, cwdShort: p.folder });
    // the folder is a button: its name bright, the folders over it shortened
    expect(await p.js(`[document.querySelector('.modes .fchip .fu').textContent, document.querySelector('.modes .fchip .mf').textContent, document.querySelector('.modes .fchip').dataset.act]`)).toEqual(['/…/', basename(p.folder), 'folder']);
    await p.click('.modes .fchip');
    expect(await until(`document.querySelector('#fpop [data-fgo]')`)).toBe(true);
    const rows = () => p.js(`[...document.querySelectorAll('#fpop .frow')].map((r) => [r.querySelector('.nm').textContent, r.querySelector('.br')?.textContent ?? null, r.classList.contains('now')])`);
    const shown = await rows();
    expect(shown[0]).toEqual([basename(p.folder), null, true]); // this window's folder first, ticked
    expect(shown).toContainEqual([basename(other), 'main', false]);
    // over its button, inside the window
    expect(await p.js(`(() => { const b = document.querySelector('.modes .fchip').getBoundingClientRect(), r = document.getElementById('fpop').getBoundingClientRect(); return [Math.round(r.right) === Math.round(b.right), r.bottom <= b.top, r.top >= 0]; })()`)).toEqual([true, true, true]);
    await p.press('Escape', 27);
    expect(await p.js(`Boolean(document.getElementById('fpop'))`)).toBe(false);
    // a folder: the window moves there; the page loads itself again and says so
    await p.click('.modes .fchip');
    expect(await until(`document.querySelector('#fpop [data-fgo]')`)).toBe(true);
    const at = await p.js(`[...document.querySelectorAll('#fpop [data-fgo]')].findIndex((r) => r.querySelector('.nm').textContent === ${JSON.stringify(basename(other))})`);
    await p.click('#fpop [data-fgo]', at);
    expect(await until(`document.querySelector('.fmoved')`)).toBe(true);
    await p.say({ ...base, cwdShort: other });
    expect(await until(`document.querySelector('.modes .fchip .mf')?.textContent === ${JSON.stringify(basename(other))}`)).toBe(true);
    expect(await until(`document.querySelector('.modes .fchip .fb')?.textContent === 'main'`)).toBe(true);
    expect(await p.js(`document.querySelector('.fmoved').textContent`)).toBe(`Now working in ${other}· your chats in ${p.folder} are saved in ChatsSwitch back✕`);
    // Switch back: the folder it came from, and the line says so
    await p.click('[data-act="fback"]');
    expect(await until(`document.querySelector('.fmoved')?.textContent.startsWith(${JSON.stringify('Now working in ' + p.folder)})`)).toBe(true);
    await p.say({ ...base, cwdShort: p.folder });
    expect(await until(`document.querySelector('.modes .fchip .mf')?.textContent === ${JSON.stringify(basename(p.folder))}`)).toBe(true);
    // ✕ hides the line
    await p.click('[data-act="fmovedx"]');
    expect(await p.js(`Boolean(document.querySelector('.fmoved'))`)).toBe(false);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);
