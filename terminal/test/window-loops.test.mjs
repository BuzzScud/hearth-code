// The window's Loops page in a real browser (21 Dec 2026, the owner: "make it professional grade loop page that i can build new
// loops / check on loops / schdule loops and all", then the bento board, "perfect"): the real page from the real window server, and
// behind it a stand-in app with the real loop engine and pretend runs, so a click is followed all the way: what the page shows, and
// what the engine then has (its state file). Another process's loops stand beside them. How words are read is loop-when.test.mjs,
// what the page gets is window-bridge-loops.test.mjs and factory-loop.test.mjs.
import { test, expect } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runWindow } from '../src/window/server.mjs';
import { dirOf, readState } from '../src/app/loops.mjs';
import { HOME } from '../../models/index.mjs';
import { findChrome } from '../src/flows/layoutcheck.mjs';
import { needs } from './needs.mjs';

const SRC = join(import.meta.dir, '../src');
// The app's side: the bridge and the engine are the real ones; a run does nothing until the test says so (a file).
const STAND_IN = `
const { HEARTH_CODE_WINDOW_SOCK: sock, HEARTH_CODE_WINDOW_KEY: key } = process.env;
const { makeBridge } = await import(${JSON.stringify(`${SRC}/window/bridge.mjs`)});
const { Loops } = await import(${JSON.stringify(`${SRC}/app/loops.mjs`)});
const { rulesOf } = await import(${JSON.stringify(`${SRC}/app/loops-words.mjs`)});
const now = Date.now(), at = (days, h) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d.getTime(); };
const run = (n, t, more) => ({ n, startedAt: t, endedAt: t + 5000, ok: true, tested: false, failing: null, summary: 'done', said: '', lines: 1, reason: 'done', usd: 0, files: [], point: null, until: null, redo: null, ...more });
const m = new Loops({ folder: process.cwd(), name: 'shop', status: () => ({ on: true, name: 'M', where: 'its service', limit: 3, mode: 'ask' }), start: (spec) => { const f = []; return { on: (x) => f.push(x), send: (x) => { if (x.t === 'answer') setTimeout(() => f.forEach((g) => g({ t: 'end', reason: 'done', final: 'You said ' + (x.text ?? x.choice) + '.', secs: 1, steps: 1 })), 50); }, kill() {} }; } });
const add = (o, more) => Object.assign(m.add(rulesOf(o).rules), more);
const pr = (n, state, why, tests) => ({ n, title: 'Change ' + n, state, why, checks: { tests, web: 'ok', phone: 'ok', practice: 'run' }, head: 'h', url: 'https://git.example/pulls/' + n, ...(state === 'failed' ? { fail: { check: 'tests2', test: 'words are never cut', file: 'textfit.test.mjs', line: 'expected 0, got 12', more: 0 } } : {}) });
add({ message: 'say what changed', name: 'Watch the factory', every: '10m', check: 'factory: all open · ready' }, { nextAt: now + 4e5, runs: [run(1, now - 6e5, { said: 'One failed.', summary: 'One failed.', counts: { ready: 1, not: 0, ship: 0, failed: 1, shipped: 0 } })], factory: { at: now, first: now, error: null, log: [], look: { goal: 'ready', watch: null, prs: [pr(11, 'ready', 'Ready', 'ok'), pr(12, 'failed', 'tests failed', 'bad')], gone: [], counts: { ready: 1, not: 0, ship: 0, failed: 1, shipped: 0 } } } });
add({ message: 'run the tests', name: 'Morning tests', every: 'weekdays at 9:00' }, { runs: [run(1, at(-4, 9), { tested: true, failing: 0, said: 'All pass.', summary: 'All pass.' }), run(2, at(-3, 9), { tested: true, ok: false, failing: 2, said: 'Two fail:\\n- words are cut\\n- the menu', summary: '2 fail', files: [{ path: 'a.mjs' }], point: 1 })] });
add({ message: 'fix the failing tests', name: 'Fix until green', every: 'until done', runs: '10' }, { runs: [run(1, now - 9e5, { tested: true, ok: false, failing: 8 })], state: 'needs', current: { n: 2, startedAt: now - 5000, step: 'Read a.mjs', lines: 2, needs: { id: 1, kind: 'permission', text: 'May it run: bun install', always: null, since: now } } });
add({ message: 'say what changed today', name: 'Work digest', every: 'Wednesdays at 14:00', mode: 'plan' }, { runs: [run(1, at(-6, 14), { summary: '- 4 changes, 1 loose end', said: '- 4 changes\\n- 1 loose end' })] });
const tab = { loopsRef: { current: m }, loopsOf: () => m, loopsBadgeOf: () => null, setLoopsBadge() {}, setLoopsTick() { say(); } };
const bridge = makeBridge(sock, key);
const say = () => bridge?.publish({ items: [], live: { phase: 'idle' }, input: { value: '', cursor: 0 }, mode: 'ask', modelName: 'M', cwdShort: '~/shop', width: 100, columns: 100, rows: 30, stepsView: { steps: 'grouped', open: new Set() } }, tab);
setInterval(() => { m.tick(); say(); }, 100);
`;

// The page in a headless Chrome over the DevTools protocol, as window-page.test.mjs drives it.
async function openPage() {
  const folder = mkdtempSync(join(tmpdir(), 'window-loops-')), standIn = join(folder, 'stand-in.mjs');
  writeFileSync(standIn, STAND_IN);
  let url = null;
  const done = runWindow({ folder, open: false, command: [process.execPath, standIn], env: { ...process.env, HEARTH_CODE_NO_OPEN: '1' }, onUrl: (u) => { url = u; }, say: () => {} });
  for (let i = 0; i < 200 && !url; i++) await Bun.sleep(25);
  const chrome = Bun.spawn([findChrome(), '--headless', '--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--in-process-gpu', '--single-process', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'window-loops-chrome-'))}`, '--remote-debugging-port=0', 'about:blank'], { stderr: 'pipe', stdout: 'ignore' });
  let devtools = null;
  const reader = chrome.stderr.getReader();
  for (let text = ''; !devtools;) { const { value, done: end } = await reader.read(); if (end) break; text += new TextDecoder().decode(value); devtools = /DevTools listening on (ws:\S+)/.exec(text)?.[1] ?? null; }
  const ws = new WebSocket(devtools);
  await new Promise((r) => { ws.onopen = r; });
  let seq = 0;
  const waiting = new Map(), errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description ?? 'error'); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ')); };
  const call = (method, params = {}, sessionId) => new Promise((ok, bad) => { const id = ++seq; waiting.set(id, (m) => (m.error ? bad(new Error(m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  const on = (m, p) => call(m, p, sessionId);
  await on('Runtime.enable');
  const size = (width, height) => on('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await on('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await size(1803, 890);
  await on('Page.navigate', { url });
  const js = async (expression) => { const r = await on('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description ?? 'error'} in ${expression.slice(0, 120)}`); return r.result.value; };
  // waited for: the page, or what the engine wrote down (within a moment: its file is written at its next look)
  const until = async (what, ms = 6000) => { let v = null; for (let i = 0; i < ms / 40; i++) { v = typeof what === 'function' ? what() : await js(what); if (v) return v; await Bun.sleep(40); } return v; };
  await until(`Boolean(window.LP && window.S !== 0 && S.last?.loops?.length === 4)`);
  await js(`window.placeGo('loops')`);
  const mouse = (type, x, y, more = {}) => on('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...more });
  const spot = (sel, nth = 0) => js(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${nth}]; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top }; })()`);
  const click = async (sel, nth = 0) => { const at = await spot(sel, nth); if (!at) throw new Error(`nothing at ${sel}`); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await mouse(type, at.x, at.y); await Bun.sleep(80); };
  const type = async (text) => { for (const ch of text) { await on('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await on('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); } };
  const key = async (name, code, more = {}) => { for (const t of ['keyDown', 'keyUp']) await on('Input.dispatchKeyEvent', { type: t, key: name, windowsVirtualKeyCode: code, ...(name === 'Enter' && t === 'keyDown' ? { text: '\r' } : {}), ...more }); await Bun.sleep(80); };
  const text = (sel) => js(`document.querySelector(${JSON.stringify(sel)})?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
  const pid = await js(`S.last.loopsPid`);
  const has = (name) => readState(HOME, pid)?.loops?.filter((l) => l.name === name).at(-1) ?? null;
  const close = async () => { ws.close(); chrome.kill(); process.emit('SIGTERM'); await done; };
  return { js, until, click, type, key, text, mouse, spot, size, has, errors, close };
}
const HERO = '[data-k="hero"]';
const browser = needs('chrome', findChrome) || needs('ci-browser');

test.skipIf(browser)('every loop on this Mac, the one in focus large with what needs you, and its buttons do what they say', async () => {
  // Another process's loops: a real one, so its folder is read as a window's.
  const other = Bun.spawn(['sleep', '90']);
  mkdirSync(dirOf(HOME, other.pid), { recursive: true });
  writeFileSync(join(dirOf(HOME, other.pid), 'state.json'), JSON.stringify({ v: 1, pid: other.pid, name: 'old window', background: true, model: { on: true }, loops: [{ id: 9, kind: 'web', name: 'Release watch', message: 'read the page', every: 3600, state: 'waiting', nextAt: Date.now() + 9e5, created: 1, handled: [], spent: 0, mode: 'ask', runs: [{ n: 1, startedAt: 1, endedAt: 2, ok: true, summary: 'Bun 1.4.3 is out.', said: 'Bun 1.4.3 is out.' }] }] }));
  const p = await openPage();
  const small = (name) => `[...document.querySelectorAll('.lbsq')].find((e) => e.innerText.includes(${JSON.stringify(name)}))`;
  try {
    expect(await p.until(`document.querySelectorAll('.lbsq').length === 4`)).toBe(true);
    // it opens on one that needs you; every other loop is a small ring, the ones that need you first
    const names = `[document.querySelector('.lbhero h3').textContent, ...[...document.querySelectorAll('.lbsqh b')].map((e) => e.textContent)]`;
    expect((await p.js(names)).slice(0, 2).sort()).toEqual(['Fix until green', 'Watch the factory']);
    expect((await p.js(names)).sort()).toEqual(['Fix until green', 'Morning tests', 'Release watch', 'Watch the factory', 'Work digest']);
    // a run's words in a line: a list's dash is not one of them
    expect(await p.js(`${small('Work digest')}.querySelector('.lbsqf .w').textContent`)).toBe('4 changes, 1 loose end');
    expect(await p.text('.lbsum')).toBe('2 need you 1 on 2 scheduled');
    // nothing is covered or cut, at the owner's window, a laptop's and a narrow one; and at the owner's nothing scrolls
    for (const [w, h] of [[1024, 768], [480, 800], [1803, 890]]) {
      await p.size(w, h); await Bun.sleep(200);
      expect([w, await p.js(`(() => { const v = document.querySelector('.pv[data-view="loops"]'), r = v.getBoundingClientRect(), b = document.getElementById('lbboard'); return [v.scrollWidth - v.clientWidth, b.scrollWidth - b.clientWidth, [...v.querySelectorAll('.lbtile')].filter((t) => t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().right > r.right).map((t) => t.dataset.k)]; })()`)]).toEqual([w, [0, 0, []]]);
    }
    expect(await p.js(`(() => { const b = document.getElementById('lbboard'); return b.scrollHeight - b.clientHeight; })()`)).toBe(0);

    // the factory: what failed in full, and one button for one number
    const focus = async (name) => { if ((await p.text(`${HERO} h3`)) !== name) { await p.js(`${small(name)}.querySelector('.lbhit').click()`); expect(await p.until(`document.querySelector('${HERO} h3').textContent === ${JSON.stringify(name)}`)).toBe(true); } };
    await focus('Watch the factory');
    expect(await p.text('.lbask')).toMatch(/#12 tests failed.*words are never cut.*expected 0, got 12.*Fix it Rerun once Leave it/);
    await p.js(`document.querySelector('[data-bind^="words|own"]').focus()`); await p.type('ask the author');
    await Bun.sleep(1300); // the page looks every second, and the state comes many times
    expect(await p.js(`document.querySelector('[data-bind^="words|own"]').value`)).toBe('ask the author');
    await p.key('Enter', 13);
    expect(await p.until(() => p.has('Watch the factory')?.lastNote?.text)).toBe('About #12: ask the author');
    expect(await p.until(() => p.has('Watch the factory')?.handled?.length)).toBe(1);

    // a question of its run, answered here
    await focus('Fix until green');
    expect(await p.text('.lbask')).toMatch(/It asks to go on.*May it run: bun install.*Yes No/);
    expect(await p.text(`${HERO} .lbhx p`)).toBe('Until it’s done · run 2 · 10 at most');
    await p.click('.lbask [data-b="yes"]');
    expect(await p.until(() => p.has('Fix until green')?.current === null || !p.has('Fix until green')?.current?.needs)).toBe(true);

    // the runs: a bar each, with what it said; Put back and Stop ask once more
    await focus('Morning tests');
    expect(await p.js(`[...document.querySelectorAll('${HERO} .lbcl')].map((e) => e.innerText.trim())`)).toEqual(['0', '2']);
    expect(await p.js(`[...document.querySelectorAll('${HERO} .lbsaid > *')].map((e) => [e.className, e.textContent])`)).toEqual([['', 'Two fail'], ['li', 'words are cut'], ['li', 'the menu']]);
    await p.click(`${HERO} .lbcl`, 0);
    expect(await p.text(`${HERO} .lbans`)).toMatch(/^Run 1, .*Close All pass\.$/);
    await p.key('Escape', 27);
    expect(await p.text(`${HERO} .lbans`)).toMatch(/^Run 2, .*Put back Two fail/);
    await p.click(`${HERO} [data-lb="put"]`);
    expect(await p.text(`${HERO} [data-lb="put"]`)).toBe('Put back 1 file?');
    await p.click(`${HERO} [data-lb="stop"]`);
    expect([await p.text(`${HERO} [data-lb="stop"]`), p.has('Morning tests').state]).toEqual(['Stop it?', 'waiting']);
    await p.click(`${HERO} [data-lb="stop"]`);
    expect(await p.until(() => p.has('Morning tests')?.state === 'stopped')).toBe(true);
    expect(await p.until(`!${small('Morning tests')} && document.querySelector('${HERO} h3').textContent !== 'Morning tests'`)).toBe(true);
    await p.click('[data-lb="undo"]');
    expect(await p.until(() => p.has('Morning tests')?.state === 'waiting')).toBe(true);

    // the other process's: the same button is a command in its folder
    expect(await p.until(`Boolean(${small('Release watch')})`)).toBe(true);
    await p.js(`${small('Release watch')}.querySelector('[data-lb="pause"]').click()`);
    const cmd = join(dirOf(HOME, other.pid), 'cmd');
    await p.until(() => existsSync(cmd) && readdirSync(cmd).some((f) => f.endsWith('.json')));
    expect(readdirSync(cmd).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(cmd, f), 'utf8')))).toMatchObject([{ op: 'pause', id: 9 }]);
    await focus('Release watch');
    expect(await p.text(`${HERO} .lbhx p`)).toBe('Every hour · run 1 · in the background');
    expect(p.errors).toEqual([]);
  } finally { other.kill(); rmSync(dirOf(HOME, other.pid), { recursive: true, force: true }); await p.close(); }
}, 90_000);

test.skipIf(browser)('a loop in one line of words, on the week, from the Library, and changed: what the engine then has', async () => {
  const p = await openPage();
  try {
    expect(await p.until(`document.querySelectorAll('.lbsq').length === 3`)).toBe(true);
    // words: its days and time are read out of them, and shown before you start it
    await p.click('[data-k="new"] [data-lb="start"]');
    expect(await p.text('#lbnote')).toBe('Say what it should do first.');
    await p.type('Tidy the notes every weekday at 8:30 and tell me what you moved');
    expect(await p.text('#lbchips .on')).toBe('Weekdays at 8:30 AM');
    expect(await p.text('#lbnote')).toMatch(/^First run \w+ at 8:30 AM\. It works on its own; risky things ask\.$/);
    await p.click('[data-k="new"] [data-lb="start"]');
    expect(await p.until(`document.querySelector('${HERO} h3').textContent === 'Tidy the notes'`)).toBe(true);
    expect(await p.js(`document.getElementById('lbnew').value`)).toBe('');
    expect(await p.text('#lbtoast')).toMatch(/^Tidy the notes is scheduled: \w+ at 8:30 AM$/);
    expect(await p.until(() => p.has('Tidy the notes'))).toMatchObject({ message: 'Tidy the notes and tell me what you moved', sched: { days: [0, 1, 2, 3, 4], time: '08:30' }, mode: 'auto', endsAt: null, runs: [], current: null });

    // the week: an empty spot makes one there; one dragged changes its time and day, and Undo puts it back
    await p.click('.lbseg [data-a="week"]');
    expect(await p.until(`document.querySelectorAll('.lbev').length === 11`)).toBe(true);
    const thu = await p.spot('.lbcd', 3), y = (h) => thu.t + (h - 6) / 16 * thu.h;
    for (const type of ['mousePressed', 'mouseReleased']) await p.mouse(type, thu.x, y(12) + 2);
    expect(await p.text('#lbpop h4')).toBe('Every Thursday at 12:00 PM');
    await p.type('look at the log'); await p.click('[data-lb="popgo"]');
    expect(await p.until(() => p.has('Look at the log'))).toMatchObject({ sched: { days: [3], time: '12:00' } });
    await p.click('.lbseg [data-a="week"]'); await Bun.sleep(150);
    const which = await p.js(`[...document.querySelectorAll('.lbev')].findIndex((e) => e.innerText.includes('Work digest'))`), ev = await p.spot('.lbev', which), sat = await p.spot('.lbcd', 5);
    await p.mouse('mousePressed', ev.x, ev.t + 5);
    for (const [x, yy] of [[ev.x + 30, ev.t + 20], [sat.x, y(16) + 5]]) await p.mouse('mouseMoved', x, yy, { buttons: 1 });
    await Bun.sleep(1200); // through the page's own redraws
    expect(await p.text('.lbev.ghost')).toBe('4:00 PM');
    await p.mouse('mouseReleased', sat.x, y(16) + 5);
    expect(await p.until(() => p.has('Work digest')?.sched?.days?.[0] === 5)).toBe(true);
    expect(p.has('Work digest').sched).toEqual({ days: [5], time: '16:00' });
    expect(await p.until(`document.getElementById('lbtoast').innerText.startsWith('Work digest: Every Saturday at 4:00 PM')`)).toBe(true);
    await p.click('[data-lb="undo"]');
    expect(await p.until(() => p.has('Work digest')?.sched?.time === '14:00')).toBe(true);

    // the Library: every ready-made loop; Use opens the form with its settings and its blanks
    await p.click('.lbseg [data-a="library"]');
    expect(await p.until(`document.querySelectorAll('.lbpl button').length >= 20`)).toBe(true);
    await p.click('[data-lb="lib"][data-a="ready:dev-server-check"]'); await p.click('[data-k="pick"] [data-lb="use"]');
    expect(await p.js(`[...document.querySelectorAll('[data-bind^="b|fills"]')].map((i) => i.dataset.bind + '=' + i.value)`)).toEqual(['b|fills|url=http://localhost:5173']);
    await p.click('[data-lb="bk"][data-a="days"]'); await p.click('[data-lb="tog"][data-a="go"]'); await p.click('[data-lb="tog"][data-a="keep"]');
    await p.js(`(() => { const i = document.querySelector('[data-bind="b|name"]'); i.value = 'My server'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    expect(await p.text('.sent')).toMatch(/^Weekdays at 9:00 AM\. It .*, and ends when you stop it\.$/);
    await p.click('[data-lb="save"]');
    expect(await p.until(() => p.has('My server'))).toMatchObject({ kind: 'web', askFirst: true, sched: { days: [0, 1, 2, 3, 4], time: '09:00' }, message: expect.stringContaining('http://localhost:5173') });
    expect(await p.until(`LP.state.d.library.some((e) => e.from === 'yours' && e.name === 'My server' && e.every === 'weekdays at 09:00')`)).toBe(true);

    // changed: only what you change; a no is said in the form, with what you typed still there
    await p.until(`document.querySelector('${HERO} h3')?.textContent === 'My server'`);
    await p.click(`${HERO} [data-lb="edit"]`);
    expect(await p.js(`document.querySelector('[data-bind="b|name"]').value`)).toBe('My server');
    await p.click('[data-lb="bk"][data-a="every"]'); await p.js(`(() => { const i = document.querySelector('[data-bind="b|when|n"]'); i.value = '0'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await p.click('[data-lb="save"]');
    expect(await p.text('[data-k="prev"] .warn')).toBe('Say how often.');
    await p.js(`(() => { const i = document.querySelector('[data-bind="b|when|n"]'); i.value = '45'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await p.click('[data-lb="save"]');
    expect(await p.until(() => p.has('My server')?.every === 2700)).toBe(true);
    expect(p.has('My server')).toMatchObject({ sched: null, askFirst: true, kind: 'web' });

    // every run of every loop; esc goes back a step at a time, then to the chat
    await p.click('.lbseg [data-a="runs"]'); await p.click('[data-lb="filter"][data-a="bad"]');
    expect(await p.js(`[...document.querySelectorAll('.lbtr:not(.th)')].map((e) => e.children[1].textContent + ': ' + e.children[2].textContent).sort()`)).toEqual(['Fix until green: 8 failing', 'Morning tests: 2 failing', 'Watch the factory: 1 failed']);
    await p.key('Escape', 27);
    expect(await p.js(`[LP.state.view, PL.view]`)).toEqual(['board', 'loops']);
    await p.key('Escape', 27);
    expect(await p.js(`PL.view`)).toBe('chat');
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);
