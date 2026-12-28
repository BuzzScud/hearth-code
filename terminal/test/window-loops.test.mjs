// The window's Loops page in a real browser (21 Dec 2026, the owner: "make it professional grade loop page that i can build new
// loops / check on loops / schdule loops and all", then the bento board, "perfect"): the real page from the real window server, and
// behind it a stand-in app with the real loop engine and pretend runs, so a click is followed all the way: what the page shows, and
// what the engine then has (its state file). Another process's loops stand beside them. How words are read is loop-when.test.mjs,
// what the page gets is window-bridge-loops.test.mjs and factory-loop.test.mjs.
import { test, expect } from 'bun:test';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
// a run that says what the test tells it to, a line at a time (say.jsonl in its folder): for a loop whose words say "folds"
const { readFileSync } = await import('node:fs');
let fedAt = 0;
const fed = (say) => setInterval(() => { try { const all = readFileSync(process.cwd() + '/say.jsonl', 'utf8').split('\\n').filter(Boolean); for (const x of all.slice(fedAt)) say(JSON.parse(x)); fedAt = all.length; } catch {} }, 40);
const m = new Loops({ folder: process.cwd(), name: 'shop', status: () => ({ on: true, name: 'M', where: 'its service', limit: 3, mode: 'ask', levels: [{ id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }], level: 'medium', agents: true, servers: [{ id: 'boreas', name: 'Boreas' }, { id: 'box-2', name: 'Box 2' }] }), start: (spec) => { const f = [], say = (e) => f.forEach((g) => g(e)); if (/folds/.test(spec.prompt)) fed(say); if (/live/.test(spec.prompt)) setTimeout(() => { say({ t: 'model', name: 'm', doing: 'working', tps: 41.3, used: 32768, ctx: 131072, tokens: 1234, level: spec.effort === 'high' ? 'High' : 'Medium', mode: spec.mode, agents: true }); say({ t: 'helper', id: 'a', kind: 'Explore', task: 'Read the pages', model: 'm', steps: 2, last: 'Read(b.mjs)', log: ['⏺ Read(a.mjs)', '⏺ Read(b.mjs)'], tokens: 90, done: false }); say({ t: 'helper', id: 'b', kind: 'Agent', task: 'Run the tests', steps: 1, last: 'Bash(bun test)', log: ['⏺ Bash(bun test)'], tokens: 9, done: true, secs: 12, reason: 'done' }); }, 60); return { on: (x) => f.push(x), send: (x) => { if (x.t === 'helper-stop') say({ t: 'helper', id: x.id, steps: 2, done: true, secs: 3, reason: 'stopped' }); if (x.t === 'set' && x.effort) say({ t: 'model', level: x.effort }); if (x.t === 'note') { say({ t: 'tool', label: 'Read', arg: 'menu.jsx' }); say({ t: 'heard', text: x.text, after: null }); } if (x.t === 'note' && /wrap up/.test(x.text)) setTimeout(() => say({ t: 'end', reason: 'done', final: 'The menu is one line now.', secs: 4, steps: 3, files: [{ path: process.cwd() + '/src/menu.jsx', by: 'edit' }], point: 1, tests: { ok: true, count: 0 } }), 50); if (x.t === 'answer') setTimeout(() => f.forEach((g) => g({ t: 'end', reason: 'done', final: 'You said ' + (x.text ?? x.choice) + '.', secs: 1, steps: 1 })), 50); }, kill() {} }; } });
const add = (o, more) => Object.assign(m.add(rulesOf(o).rules), more);
const pr = (n, state, why, tests) => ({ n, title: 'Change ' + n, state, why, checks: { tests, web: 'ok', phone: 'ok', practice: 'run' }, head: 'h', url: 'https://git.example/pulls/' + n, ...(state === 'failed' ? { fail: { check: 'tests2', test: 'words are never cut', file: 'textfit.test.mjs', line: 'expected 0, got 12', more: 0 } } : {}) });
add({ message: 'say what changed', name: 'Watch the factory', every: '10m', check: 'factory: all open · ready' }, { nextAt: now + 4e5, runs: [run(1, now - 6e5, { said: 'One failed.', summary: 'One failed.', counts: { ready: 1, not: 0, ship: 0, failed: 1, shipped: 0 } })], factory: { at: now, first: now, error: null, log: [], look: { goal: 'ready', watch: null, prs: [pr(11, 'ready', 'Ready', 'ok'), pr(12, 'failed', 'tests failed', 'bad')], gone: [], counts: { ready: 1, not: 0, ship: 0, failed: 1, shipped: 0 } } } });
add({ message: 'run the tests', name: 'Morning tests', every: 'weekdays at 9:00' }, { runs: [run(1, at(-4, 9), { tested: true, failing: 0, said: 'All pass.', summary: 'All pass.' }), run(2, at(-3, 9), { tested: true, ok: false, failing: 2, said: 'Two fail:\\n- words are cut\\n- the menu', summary: '2 fail', files: [{ path: 'a.mjs' }], point: 1 })] });
add({ message: 'fix the failing tests', name: 'Fix until green', every: 'until done', runs: '10', allows: 'the tests' }, { runs: [run(1, now - 9e5, { tested: true, ok: false, failing: 8 })], state: 'needs', current: { n: 2, startedAt: now - 5000, step: 'Read a.mjs', lines: 2, needs: { id: 1, kind: 'permission', text: 'May it run: bun install', always: null, since: now } } });
add({ message: 'say what changed today', name: 'Work digest', every: 'Wednesdays at 14:00', mode: 'plan' }, { runs: [run(1, at(-6, 14), { summary: '- 4 changes, 1 loose end', said: '- 4 changes\\n- 1 loose end' })] });
const tab = { loopsRef: { current: m }, loopsOf: () => m, loopsBadgeOf: () => null, setLoopsBadge() {}, setLoopsTick() { say(); } };
const bridge = makeBridge(sock, key);
const say = () => bridge?.publish({ items: [], live: { phase: 'idle' }, input: { value: '', cursor: 0 }, mode: 'ask', modelName: 'M', cwdShort: '~/shop', width: 100, columns: 100, rows: 30, stepsView: { steps: 'grouped', open: new Set() } }, tab);
setInterval(() => { m.tick(); say(); }, 100);
`;

// The same app, but where a run reaches its model without the window (a service): a loop that never stops goes to a process of its
// own before its first run (loops-keeper.mjs handOver). That process is the real one (runKeeper), here in the stand-in, under the
// number of the stand-in's parent (a live one), with the same pretend runs.
const KEEPS = `
const { handOver, runKeeper } = await import(${JSON.stringify(`${SRC}/app/loops-keeper.mjs`)});
const { loopsDir } = await import(${JSON.stringify(`${SRC}/app/loops.mjs`)});
const { readdirSync } = await import('node:fs');
const REACH = { name: 'M', where: 'its service', limit: 3, mode: 'ask' };
m.reach = () => REACH;
m.goOn = (mm, ids) => handOver(mm, ids, REACH, { env: {}, start: () => ({ on() {}, unref() {} }) });
let kept = null;
setInterval(() => { if (!kept && readdirSync(loopsDir()).some((f) => f.startsWith('keep-'))) kept = runKeeper(null, { pid: process.ppid, every: 100, signals: false, start: m.start, awake: null }); }, 100);
`;

// The page in a headless Chrome over the DevTools protocol, as window-page.test.mjs drives it.
async function openPage({ keeps = false } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'window-loops-')), standIn = join(folder, 'stand-in.mjs');
  writeFileSync(standIn, STAND_IN + (keeps ? KEEPS : ''));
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
  const has = (name, at = pid) => readState(HOME, at)?.loops?.filter((l) => l.name === name).at(-1) ?? null;
  const close = async () => { ws.close(); chrome.kill(); process.emit('SIGTERM'); await done; };
  return { js, until, click, type, key, text, mouse, spot, size, has, errors, close, folder };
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
    expect(await p.text('.lbask')).toMatch(/#12 tests failed.*words are never cut.*Fix it Rerun once Leave it/);
    expect(await p.js(`document.querySelector('.lbask code').textContent`)).toContain('expected 0, got 12'); // shown where the tile has the height for it
    await p.js(`document.querySelector('[data-bind^="words|own"]').focus()`); await p.type('ask the author');
    await Bun.sleep(1300); // the page looks every second, and the state comes many times
    expect(await p.js(`document.querySelector('[data-bind^="words|own"]').value`)).toBe('ask the author');
    await p.key('Enter', 13);
    expect(await p.until(() => p.has('Watch the factory')?.lastNote?.text)).toBe('About #12: ask the author');
    expect(await p.until(() => p.has('Watch the factory')?.handled?.length)).toBe(1);

    // a question of its run, answered here
    await focus('Fix until green');
    expect(await p.text('.lbask')).toMatch(/It asks to go on.*May it run: bun install.*Yes No/);
    expect(await p.text(`${HERO} .lbhx p`)).toMatch(/^Until it’s done · run 2 · 10 at most · ends (\w{3} \d+, )?\d{1,2}:\d\d [AP]M$/); // its 24 hours (27 Dec 2026)
    expect(await p.js(`!document.querySelector('${HERO} [data-lb="flip"][data-b="never"]')`)).toBe(true); // no Never stop on one that runs until done: the engine turns it down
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
    // when its 24 hours are up (27 Dec 2026, the owner's pick "Keep it, show it"): in its line, and Never stop takes the end away
    await focus('Watch the factory');
    expect(await p.text(`${HERO} .lbhx p`)).toMatch(/ · ends (\w{3} \d+, )?\d{1,2}:\d\d [AP]M/);
    expect(await p.js(`document.querySelector('${HERO} [data-lb="flip"][data-b="never"]').title`)).toMatch(/^It ends .*, 24 hours after it started\. Never stop: /);
    await p.click(`${HERO} [data-lb="flip"][data-b="never"]`);
    expect(await p.until(() => p.has('Watch the factory')?.never === true && p.has('Watch the factory')?.endsAt == null)).toBe(true);
    expect(await p.until(`!document.querySelector('${HERO} .lbhx p').textContent.includes(' ends ') && !document.querySelector('${HERO} [data-lb="flip"][data-b="never"]')`)).toBe(true);
    // what it runs by itself (27 Dec 2026, its Allows line): listed in its live controls, and a × takes one off
    await focus('Fix until green');
    await p.click(`${HERO} [data-lb="open"]`);
    expect(await p.until(`[...document.querySelectorAll('.lbctl .lbown + .lbok code')].map((e) => e.textContent).join() === 'the tests'`)).toBe(true);
    await p.click('.lbctl [data-lb="unallow"]');
    expect(await p.until(() => p.has('Fix until green')?.allows?.length === 0)).toBe(true);
    expect(await p.until(`!document.querySelector('.lbctl .lbown')`)).toBe(true);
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

test.skipIf(browser)('one that never stops: the model and its sub-agents as they work, a sub-agent opened and stopped, and the live controls', async () => {
  const p = await openPage();
  try {
    await p.until(`document.querySelectorAll('.lbsq').length === 3`);
    await p.js(`document.getElementById('lbnew').focus()`); await p.type('look at it live, never stop');
    const pick = (k, v, sel = `[data-bind="nl|${k}"]`) => p.js(`(() => { const i = document.querySelector('${sel}'); i.value = '${v}'; for (const t of ['input', 'change']) i.dispatchEvent(new Event(t, { bubbles: true })); return i.value; })()`);
    expect(await p.js(`['wait', 'longest'].map((k) => document.querySelector('[data-bind="nl|' + k + '"]').value)`)).toEqual(['2', '120']); // the longest run follows "never stop"; a question waits 2 minutes on every loop (24 Dec 2026)
    await pick('effort', 'high'); await p.click('[data-k="new"] [data-lb="start"]');
    const name = 'Look at it live', live = '[data-k="live"]', cards = `[...document.querySelector('${live} agent-run').shadowRoot.querySelectorAll('.card .nm')].map((e) => e.textContent)`;
    expect(await p.until(() => p.has(name))).toMatchObject({ message: 'look at it live', never: true, every: 0, effort: 'high', agents: null, wait: 2, longest: 120, endsAt: null });
    expect(await p.until(`document.querySelector('${HERO} h3').textContent === '${name}' && ${cards}.length === 3`)).toBe(true);
    expect(await p.js(cards)).toEqual(['M', 'Read the pages', 'Run the tests']);
    expect(await p.text(`${live} .lblh`)).toBe('Working now 1 sub-agent at work M Working High thinking 41 tokens a second 25% of its memory 1.2k tokens written');
    // the words on a line stand on a ground of their own, or the line goes through them (23 Dec 2026, the owner's screenshot): every colour the
    // cards name is one this window has
    expect(await p.js(`[...new Set([...document.querySelector('${live} agent-run').shadowRoot.querySelectorAll('.lb, .in')].map((e) => getComputedStyle(e).backgroundColor))].filter((c) => c === 'transparent' || /, 0(\\.\\d+)?\\)$/.test(c))`)).toEqual([]);
    // opened: every part in its own tile, and the tree is the same element all along
    await p.js(`document.querySelector('${live} agent-run').kept = true`);
    await p.click(`${HERO} [data-lb="open"]`);
    expect(await p.until(`Boolean(document.querySelector('.lbchat .lbbox')) && ${cards}.length === 3`)).toBe(true);
    expect(await p.js(`document.querySelector('${live} agent-run').kept`)).toBe(true);
    await p.js(`document.querySelector('${live} agent-run').dispatchEvent(new CustomEvent('agent-pick', { detail: 'a' }))`);
    expect(await p.text('.lbsub')).toMatch(/^Read the pages Stop this one Looks, changes nothing · 2 steps · 90 tokens Read a\.mjs Read b\.mjs$/);
    await p.click('.lbsub [data-lb="substop"]'); expect(await p.text('.lbsub [data-lb="substop"]')).toBe('Stop it?'); await p.click('.lbsub [data-lb="substop"]');
    expect(await p.until(() => p.has(name)?.current?.helpers?.find((h) => h.id === 'a')?.reason)).toBe('stopped');
    await p.key('Escape', 27); expect(await p.js(`[LP.state.view, document.querySelector('.lbsub').innerHTML]`)).toEqual(['one', '']);
    // the live controls
    await pick('effort', 'medium', '[data-set="effort"]'); expect(await p.until(() => p.has(name)?.effort === 'medium')).toBe(true);
    await pick('every', '600s', '[data-set="every"]'); expect(await p.until(() => p.has(name)?.every === 600)).toBe(true);
    // its own Server (24 Dec 2026, the owner: "can we add a menu option to change servers here?"): Auto first, then the servers that
    // answered this model lately; a pick is the loop's, and Auto takes it off again
    expect(await p.js(`[...document.querySelectorAll('.lbctl [data-set="server"] option')].map((o) => [o.value, o.textContent, o.selected])`)).toEqual([['auto', 'Auto (fastest)', true], ['boreas', 'Boreas', false], ['box-2', 'Box 2', false]]);
    expect(await p.js(`[...document.querySelectorAll('.lbctl section')].find((x) => x.querySelector('h4').textContent === 'Model').querySelectorAll('.lbpk span:first-child').length ? [...[...document.querySelectorAll('.lbctl section')].find((x) => x.querySelector('h4').textContent === 'Model').querySelectorAll('.lbpk > span:first-child')].map((x) => x.textContent) : []`)).toEqual(['Thinking', 'Server', 'Steps a run', 'Sub-agents']);
    await pick('server', 'boreas', '[data-set="server"]'); expect(await p.until(() => p.has(name)?.server === 'boreas')).toBe(true);
    expect(await p.until(`document.querySelector('.lbctl [data-set="server"]').value === 'boreas'`)).toBe(true);
    await pick('server', 'auto', '[data-set="server"]'); expect(await p.until(() => p.has(name)?.server === null)).toBe(true);
    await p.click('[data-lb="flip"][data-b="agents"]'); expect(await p.until(() => p.has(name)?.agents === false)).toBe(true);
    await p.click('[data-lb="cut"]'); await p.click('[data-lb="cut"]'); expect(await p.until(() => p.has(name)?.runs?.at(-1)?.summary)).toBe('stopped by you');
    for (const [w, h] of [[1024, 768], [480, 800], [1803, 890]]) {
      await p.size(w, h); await Bun.sleep(250);
      expect([w, await p.js(`(() => { const b = document.getElementById('lbboard'); return [b.scrollWidth - b.clientWidth, [...document.querySelectorAll('.lbtile')].filter((t) => t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1).map((t) => t.dataset.k)]; })()`)]).toEqual([w, [0, []]]);
    }
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

test.skipIf(browser)('an opened loop is a chat: its box is the chat’s, a message counts once or for every run, a run opens to its steps and files, and every control counts', async () => {
  const p = await openPage();
  try {
    await p.until(`document.querySelectorAll('.lbsq').length === 3`);
    await p.js(`document.getElementById('lbnew').focus()`); await p.type('look at it live, never stop'); await p.click('[data-k="new"] [data-lb="start"]');
    const name = 'Look at it live', box = '.lbchat .lbbox textarea', it = () => p.has(name);
    expect(await p.until(`document.querySelector('${HERO} h3').textContent === '${name}'`)).toBe(true);
    await p.click(`${HERO} [data-lb="open"]`);
    expect(await p.until(`Boolean(document.querySelector('${box}'))`)).toBe(true);
    expect(await p.until(() => it()?.current?.helpers?.length === 2)).toBe(true); // its first run is under way
    // the window's own chat box, drawn by the same rules as the chat's
    const look = (sel) => p.js(`(() => { const c = getComputedStyle(document.querySelector('${sel}')); return [c.borderRadius, c.borderTopWidth, c.display]; })()`);
    expect(await look('.lbbox')).toEqual(await look('.prompt.pbox:not(.lbbox)'));
    // enter sends, shift+enter is a new line; the run under way reads it, and the box is empty again
    await p.click(box); await p.type('Leave the logo'); await p.key('Enter', 13, { modifiers: 8 }); await p.type('and the prices');
    await p.key('Enter', 13);
    expect(await p.until(() => it()?.talk?.[0]?.text)).toBe('Leave the logo\nand the prices');
    expect(await p.js(`document.querySelector('${box}').value`)).toBe('');
    expect(await p.until(`document.querySelectorAll('.lbyou').length === 1`)).toBe(true);
    // for every run from now on: kept over the box till you take it off, and the next message is just once again
    await p.click('[data-lb="keepit"][data-a="1"]'); await p.click(box); await p.type('Use short words'); await p.key('Enter', 13);
    expect(await p.until(() => it()?.standing?.[0]?.text)).toBe('Use short words');
    expect(await p.until(`document.querySelector('.lbkc b')?.textContent`)).toBe('Use short words');
    expect(await p.text('.lbkeep [aria-pressed="true"], .lbkeep .on')).toBe('Just once');
    await p.click('[data-lb="unkeep"]'); expect(await p.until(() => it()?.standing?.length === 0)).toBe(true);
    // the + menu, as the chat's; esc closes it and nothing else
    await p.click('[data-lb="plus"]');
    expect(await p.js(`[...document.querySelectorAll('.lbconn .row')].map((e) => [e.querySelector('.l').textContent, e.getAttribute('aria-checked')])`)).toEqual([['Web search', 'true'], ['Browser', 'false'], ['Your screen', 'true']]);
    await p.click('.lbconn .row', 0); expect(await p.until(() => it()?.conn?.web === false)).toBe(true); expect(await p.until(`document.getElementById('lbtoast').innerText`)).toBe(`${name}: web search is off from its next step`);
    await p.key('Escape', 27); expect(await p.js(`[LP.state.view, Boolean(document.querySelector('.lbconn'))]`)).toEqual(['one', false]);
    // held between two steps, and on from there
    await p.click('.lbone [data-lb="hold"]'); expect(await p.until(() => it()?.current?.held != null)).toBe(true);
    expect(await p.until(`document.querySelector('.lbone .lbpill').textContent.trim() === 'Paused'`)).toBe(true); expect(await p.text('.lbone [data-lb="hold"]')).toBe('Carry on');
    await p.click('.lbone [data-lb="hold"]'); expect(await p.until(() => it()?.current?.held == null)).toBe(true);
    // the controls: a switch, a list, and a limit you type (enter, or leaving it)
    await p.click('[data-lb="flip"][data-b="browser"]'); expect(await p.until(() => it()?.conn?.browser === true)).toBe(true);
    const put = async (k, v) => { await p.js(`(() => { const i = document.querySelector('[data-set="${k}"]'); i.focus(); i.select?.(); })()`); await p.type(v); await p.key('Enter', 13); };
    await put('runs', '40'); expect(await p.until(() => it()?.maxRuns)).toBe(40);
    await put('cap', '2.50'); expect(await p.until(() => it()?.usdCap)).toBe(2.5);
    await p.js(`(() => { const i = document.querySelector('[data-set="priority"]'); i.value = 'high'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    expect(await p.until(() => it()?.priority === 'high')).toBe(true);
    await put('runs', 'lots'); expect(await p.until(`document.getElementById('lbtoast').innerText.length > 0`)).toBe(true); expect(it().maxRuns).toBe(40); // a no, and what stood stays
    // the run under way opens to its steps so far; ended, to its answer, tests, files and steps
    await p.click('.lbrn.now > button'); expect(await p.until(`document.querySelector('.lbrn.now .lbsteps')?.innerText.includes('Read menu.jsx')`)).toBe(true);
    await p.click(box); await p.type('wrap up'); await p.key('Enter', 13);
    expect(await p.until(() => it()?.runs?.length)).toBe(1);
    expect(await p.until(`Boolean(document.querySelector('.lbrn.newest'))`)).toBe(true);
    if (!(await p.js(`document.querySelector('.lbrn.newest').classList.contains('open')`))) await p.click('.lbrn.newest > button');
    expect(await p.until(`document.querySelector('.lbrn.open .lbsteps')?.innerText.includes('Read menu.jsx')`)).toBe(true);
    expect(await p.js(`[...document.querySelectorAll('.lbrn.open h5')].map((e) => e.firstChild.textContent)`)).toEqual(['Its sub-agents', 'Tests', 'Files it changed', 'Every step']);
    expect(await p.text('.lbrn.open .lbsaid')).toBe('The menu is one line now.');
    expect(await p.until(`document.querySelector('.lbfiles')?.innerText.includes('src/menu.jsx')`)).toBe(true); // a count first, their names with the page's next look
    // nothing runs over at any size, with the run open; at the owner's window the page does not scroll
    for (const [w, h] of [[1024, 768], [480, 800], [1466, 800], [1803, 890]]) {
      await p.size(w, h); await Bun.sleep(250);
      expect([w, await p.js(`(() => { const b = document.getElementById('lbboard'), c = document.querySelector('.lbchat').getBoundingClientRect(), x = document.querySelector('.lbbox').getBoundingClientRect(); return [b.scrollWidth - b.clientWidth, x.bottom <= c.bottom && x.right <= c.right, [...document.querySelectorAll('.lbtile')].filter((t) => t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1).map((t) => t.dataset.k)]; })()`)]).toEqual([w, [0, true, []]]);
    }
    expect(await p.js(`(() => { const b = document.getElementById('lbboard'); return b.scrollHeight - b.clientHeight; })()`)).toBe(0);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

test.skipIf(browser)('a loop that never stops goes to a process of its own before its first run: the page follows it, and its chat and controls reach it there', async () => {
  const p = await openPage({ keeps: true });
  try {
    await p.until(`document.querySelectorAll('.lbsq').length === 3`);
    await p.js(`document.getElementById('lbnew').focus()`); await p.type('look at it live, never stop'); await p.click('[data-k="new"] [data-lb="start"]');
    const name = 'Look at it live', live = '[data-k="live"]', cards = `[...document.querySelector('${live} agent-run').shadowRoot.querySelectorAll('.card .nm')].map((e) => e.textContent)`;
    // in focus all along, while it goes from this window to the other process (never another loop, not even for a moment)
    const seen = new Set();
    for (let i = 0; i < 40; i++) { seen.add(await p.text(`${HERO} h3`)); await Bun.sleep(100); }
    expect([...seen]).toEqual([name]);
    const there = await p.until(`LP.state.d?.others?.find((l) => l.name === ${JSON.stringify(name)} && l.was)`);
    expect(there).toMatchObject({ background: true, was: expect.stringMatching(/^\d+:\d+$/) });
    const kpid = there.pid;
    expect(await p.js(`[(S.last.loops ?? []).some((l) => l.name === ${JSON.stringify(name)}), LP.state.focus]`)).toEqual([false, `${kpid}:${there.id}`]);
    // its first run is the process's: its model and sub-agents drawn as before
    expect(await p.until(`${cards}.length === 3`, 9000)).toBe(true);
    expect(p.has(name, kpid)?.current?.n).toBe(1);
    // opened: its chat and its controls reach it there
    await p.click(`${HERO} [data-lb="open"]`);
    expect(await p.until(`Boolean(document.querySelector('.lbchat .lbbox textarea'))`)).toBe(true);
    await p.click('.lbchat .lbbox textarea'); await p.type('Leave the logo'); await p.key('Enter', 13);
    expect(await p.until(() => p.has(name, kpid)?.talk?.[0]?.text)).toBe('Leave the logo');
    await p.click('.lbone [data-lb="hold"]'); expect(await p.until(() => p.has(name, kpid)?.current?.held != null)).toBe(true);
    expect(await p.until(`document.querySelector('.lbone [data-lb="hold"]')?.textContent === 'Carry on'`)).toBe(true);
    await p.click('.lbone [data-lb="hold"]'); expect(await p.until(() => p.has(name, kpid)?.current?.held == null)).toBe(true);
    await p.click('[data-lb="flip"][data-b="web"]'); expect(await p.until(() => p.has(name, kpid)?.conn?.web === false)).toBe(true);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

// 24 Dec 2026, the owner, of a loop on screen that said "Thinking" and "117 tokens" for a minute: "how do we make it so the screen looks
// more alive and shows what the model is doing?", their pick "In the Chat steps". The run under way says its thinking as it comes, the
// step under way with its time, each thought and each step's output folded under its line; its sub-agents say what they do now.
test.skipIf(browser)('the run under way, live in its chat: its thinking as it comes, the step under way with its time, and a thought and a step\'s output that fold', async () => {
  const p = await openPage();
  const say = (...evs) => appendFileSync(join(p.folder, 'say.jsonl'), evs.map((e) => `${JSON.stringify(e)}\n`).join(''));
  try {
    await p.until(`document.querySelectorAll('.lbsq').length === 3`);
    await p.js(`document.getElementById('lbnew').focus()`); await p.type('show how it folds, never stop'); await p.click('[data-k="new"] [data-lb="start"]');
    const name = 'Show how it folds', now = '.lbrn.now', it = () => p.has(name);
    expect(await p.until(`document.querySelector('${HERO} h3').textContent === '${name}'`)).toBe(true);
    await p.click(`${HERO} [data-lb="open"]`);
    expect(await p.until(`Boolean(document.querySelector('.lbchat ${now}'))`)).toBe(true);
    // it thinks: the words so far under the run, with how long it has been at it, and the run's own line says so too
    say({ t: 'model', name: 'm', doing: 'working', tokens: 10 }, { t: 'live', what: 'thinking', text: 'netstat shows no pids' });
    expect(await p.until(`document.querySelector('${now} [data-livetext]')?.textContent`)).toBe('netstat shows no pids');
    expect(await p.text(`${now} .lbs-live b`)).toBe('Thinking');
    expect(await p.text(`${now} > button b`)).toBe('Thinking'); // by its words as they come: the model's own line still says Working
    expect(await p.text(`${now} .lbs-live time`)).toMatch(/^0:0\d$/);
    // more words, and a second gone by: put into the row that is there, which is not drawn again (a spinner would start over twice
    // a second, and what you had selected would be gone)
    await p.js(`document.querySelector('${now} .lbs-live').dataset.mark = 'kept'`);
    const t0 = await p.text(`${now} .lbs-live time`);
    say({ t: 'live', what: 'thinking', text: 'netstat shows no pids, so lsof' });
    expect(await p.until(`document.querySelector('${now} [data-livetext]')?.textContent === 'netstat shows no pids, so lsof'`)).toBe(true);
    expect(await p.until(`document.querySelector('${now} .lbs-live time')?.textContent !== ${JSON.stringify(t0)}`, 3000)).toBe(true);
    expect(await p.js(`document.querySelector('${now} .lbs-live').dataset.mark`)).toBe('kept');
    // a long thought shows its end, and fades at the top only then
    expect(await p.js(`document.querySelector('${now} [data-livetext]').classList.contains('cut')`)).toBe(false);
    say({ t: 'live', what: 'thinking', text: `${'It goes on and on about the ports. '.repeat(120)}THE END` });
    expect(await p.until(`document.querySelector('${now} [data-livetext]')?.classList.contains('cut')`)).toBe(true);
    expect(await p.js(`(() => { const b = document.querySelector('${now} [data-livetext]'); return [b.clientHeight < 180, b.scrollHeight - b.scrollTop - b.clientHeight < 2]; })()`)).toEqual([true, true]);
    // the thought is over and a step begins: a spinner, what it runs, its time; the run's line says the step
    say({ t: 'thought', text: 'netstat shows no pids, so lsof it is.', secs: 76 }, { t: 'running', label: 'Bash', arg: 'lsof -nP -iTCP -sTCP:LISTEN' });
    expect(await p.until(`Boolean(document.querySelector('${now} .lbs-run .lbspin')) && !document.querySelector('${now} .lbs-live')`)).toBe(true);
    expect(await p.text(`${now} .lbs-run > span`)).toBe('Bash lsof -nP -iTCP -sTCP:LISTEN');
    expect(await p.text(`${now} > button b`)).toBe('Bash lsof -nP -iTCP -sTCP:LISTEN');
    expect(await p.text(`${now} .lbs-run time`)).toMatch(/^0:0\d$/);
    // the step ends with what it printed; the next one reads a file far away, named by its name on the run's line
    say({ t: 'tool', label: 'Bash', arg: 'lsof -nP -iTCP -sTCP:LISTEN', error: false, test: false, out: ['rapportd 718 *:49156 (LISTEN)', 'ControlCe 725 *:7000 (LISTEN)'] }, { t: 'running', label: 'Read', arg: '/Users/me/Desktop/Network watch/last.txt' });
    expect(await p.until(`document.querySelector('${now} > button b')?.textContent === 'Read last.txt'`)).toBe(true);
    say({ t: 'tool', label: 'Read', arg: '/Users/me/Desktop/Network watch/last.txt', error: true, test: false, out: ['No such file'] });
    expect(await p.until(() => it()?.current?.running === null && it()?.current?.step?.startsWith('Read'))).toBe(true);
    // opened: every step, a thought and a step's output folded under their lines
    await p.click(`${now} > button`);
    const rows = `[...document.querySelectorAll('${now} .lbsteps > li')].map((e) => [e.className, e.querySelector('span').innerText.replace(/\\s+/g, ' ').trim()])`;
    expect(await p.until(`document.querySelectorAll('${now} .lbsteps > li').length === 3`)).toBe(true);
    expect(await p.js(rows)).toEqual([['lbs-think', 'Thought for 1 min 16 s'], ['lbs-tool', 'Bash lsof -nP -iTCP -sTCP:LISTEN'], ['lbs-bad', 'Read /Users/me/Desktop/Network watch/last.txt']]);
    expect(await p.js(`[...document.querySelectorAll('${now} .lbstb')].map((e) => e.getAttribute('aria-expanded'))`)).toEqual(['false', 'false', 'false']);
    await p.click(`${now} .lbs-think .lbstb`);
    expect(await p.text(`${now} .lbs-think .lbthk`)).toBe('netstat shows no pids, so lsof it is.');
    await p.click(`${now} .lbs-tool .lbstb`);
    expect(await p.js(`document.querySelector('${now} .lbs-tool .lbout').textContent`)).toBe('rapportd 718 *:49156 (LISTEN)\nControlCe 725 *:7000 (LISTEN)');
    await p.click(`${now} .lbs-bad .lbstb`);
    expect(await p.js(`document.querySelector('${now} .lbs-bad .lbout').textContent`)).toBe('No such file');
    // what is open stays open as the run goes on; a press shuts it
    say({ t: 'tool', label: 'Bash', arg: 'date', error: false, test: false, out: ['2026-12-24 03:40:28 EST'] }, { t: 'live', what: 'writing', text: 'All cl' });
    expect(await p.until(`document.querySelectorAll('${now} .lbsteps > li').length === 5`)).toBe(true);
    expect(await p.js(`[...document.querySelectorAll('${now} .lbstb')].map((e) => e.getAttribute('aria-expanded'))`)).toEqual(['true', 'true', 'true', 'false']);
    expect(await p.js(`[document.querySelector('${now} .lbs-live b').textContent, document.querySelector('${now} [data-livetext]').textContent]`)).toEqual(['Writing', 'All cl']);
    await p.click(`${now} .lbs-think .lbstb`);
    expect(await p.js(`Boolean(document.querySelector('${now} .lbs-think .lbthk'))`)).toBe(false);
    // shut and opened again with more steps than fit: the chat is at its newest step, where the run goes on
    await p.click(`${now} > button`);
    say(...Array.from({ length: 30 }, (_, i) => ({ t: 'tool', label: 'Read', arg: `part-${i + 1}.txt`, error: false, test: false })));
    expect(await p.until(() => it()?.current?.step === 'Read part-30.txt')).toBe(true);
    // (the page has them too, and its row stands still again, before the press: its words went when the steps came)
    expect(await p.until(`document.querySelector('${now} > button b')?.textContent === 'Read part-30.txt' && !document.querySelector('${now} .lbs-live')`)).toBe(true);
    await p.click(`${now} > button`);
    expect(await p.until(`document.querySelectorAll('${now} .lbsteps > li').length >= 34`, 1500)).toBe(true); // read again because it has new lines, not on a timer
    await Bun.sleep(300);
    expect(await p.js(`(() => { const t = document.querySelector('.lbchat').children[1]; return [t.scrollHeight > t.clientHeight + 100, t.scrollHeight - t.scrollTop - t.clientHeight < 3]; })()`)).toEqual([true, true]);
    // a sub-agent's card says what it does now: the step under way, a far file by its name; then that it thinks
    say({ t: 'helper', id: 'a', kind: 'Explore', task: 'Read the snapshot', model: 'm', steps: 1, last: 'Read(a.txt)', doing: 'working', now: 'Read(/Users/me/Desktop/Network watch/last.txt)', log: ['⏺ Read(a.txt)'], tokens: 9, done: false });
    const card = `([...document.querySelector('[data-k="live"] agent-run').shadowRoot.querySelectorAll('.card')].find((e) => e.textContent.includes('Read the snapshot'))?.textContent ?? '')`;
    expect(await p.until(`${card}.includes('Read last.txt')`, 8000)).toBe(true);
    expect(await p.js(`${card}.includes('/Users/me')`)).toBe(false);
    await Bun.sleep(1800); // (a card's words stand at least a second before the next ones take their place: agent-run.js)
    say({ t: 'helper', id: 'a', kind: 'Explore', task: 'Read the snapshot', model: 'm', steps: 1, last: 'Read(a.txt)', doing: 'thinking', now: null, log: ['⏺ Read(a.txt)'], tokens: 19, done: false });
    expect(await p.until(`${card}.includes('Thinking')`, 8000)).toBe(true);
    // nothing runs over at any size, with the run open and something of it unfolded
    for (const [w, h] of [[1024, 768], [480, 800], [1803, 890]]) {
      await p.size(w, h); await Bun.sleep(250);
      expect([w, await p.js(`(() => { const b = document.getElementById('lbboard'), t = document.querySelector('.lbchat').children[1].getBoundingClientRect(); return [b.scrollWidth - b.clientWidth, [...document.querySelectorAll('.lbsteps li > span, .lbthk, .lbout')].filter((e) => e.getBoundingClientRect().right > t.right + 1).length]; })()`)]).toEqual([w, [0, 0]]);
    }
    // the run ends: its record keeps each thought and each step's output, and the run opens on them as before
    say({ t: 'text', text: 'All clear.' }, { t: 'end', reason: 'done', final: 'All clear.', secs: 9, steps: 33 });
    expect(await p.until(() => it()?.runs?.length)).toBe(1);
    expect(await p.until(`Boolean(document.querySelector('.lbrn.newest'))`)).toBe(true);
    if (!(await p.js(`document.querySelector('.lbrn.newest').classList.contains('open')`))) await p.click('.lbrn.newest > button');
    expect(await p.until(`document.querySelector('.lbrn.newest .lbs-think')?.innerText.includes('Thought for 1 min 16 s')`)).toBe(true);
    expect(await p.js(`Boolean(document.querySelector('.lbrn.newest .lbs-live, .lbrn.newest .lbs-run'))`)).toBe(false);
    // what you had unfolded while it ran is still unfolded, now read from its record; a press shuts it
    expect(await p.until(`document.querySelector('.lbrn.newest .lbs-tool .lbout')?.textContent`)).toBe('rapportd 718 *:49156 (LISTEN)\nControlCe 725 *:7000 (LISTEN)');
    await p.click('.lbrn.newest .lbs-tool .lbstb');
    expect(await p.js(`Boolean(document.querySelector('.lbrn.newest .lbs-tool .lbout'))`)).toBe(false);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 90_000);

// The Sub agents page (24 Dec 2026, the owner: "create a toggleable and tunable hearth code page that controls every aspect of sub
// agent operation … done when: the page loads successfully in hearth code and displays all control options"). Its data and its
// forecast are subagents-page.test.mjs's; here it is opened in the window, every setting is found as a control, and a click is saved.
test.skipIf(browser)('the Sub agents page loads from the sidebar, shows every setting as a control, saves a change and marks it yours, and fits the window', async () => {
  const { SPEC, GROUPS } = await import('../src/shared/subagent-rules.mjs');
  const { readSettingsFile } = await import('../src/app/store.mjs');
  const saved = () => readSettingsFile().data.subagentRules ?? {};
  const p = await openPage();
  try {
    // it is in the sidebar, under Automate, after Loops
    expect(await p.js(`[...document.querySelectorAll('.rail [data-place]')].map((b) => b.dataset.place).filter((x) => ['loops', 'subagents', 'p:memory'].includes(x))`)).toEqual(['loops', 'subagents', 'p:memory']);
    await p.js(`window.placeGo('subagents')`);
    expect(await p.until(`Boolean(document.querySelector('.sa-ctl .sa-row'))`)).toBe(true);
    expect(await p.text('.sa-head h2')).toBe('Sub agents On');
    expect(await p.text('.sa-none b')).toBe('No run with sub agents yet'); // none saved in this home: nothing is drawn that did not happen
    // every setting is a control, group by group
    expect(await p.js(`[...document.querySelectorAll('.sa-tabs button')].map((b) => b.textContent)`)).toEqual(GROUPS.map((g) => g.tab));
    const found = [];
    for (const g of GROUPS) { await p.click(`.sa-tabs [data-a="${g.id}"]`); found.push(...await p.js(`[...document.querySelectorAll('.sa-row')].map((r) => [r.querySelector('b').textContent, Boolean(r.querySelector('.sa-sw, .sa-num, .sa-seg, .sa-set')), r.querySelector('.sa-tag').textContent, r.querySelector('p').textContent.length > 30])`)); }
    expect(found).toEqual(SPEC.map((x) => [x.label, true, 'Default', true]));
    // a switch, a number by its buttons, a number typed, a tool: each saved for this Mac and marked yours
    await p.click('.sa-tabs [data-a="first"]');
    await p.click('[data-sa="flip"][data-a="first.loopsCodeOnly"]');
    expect(await p.until(() => saved()['first.loopsCodeOnly'] === false)).toBe(true);
    await p.click('[data-sa="step"][data-a="first.work"][data-b="-1"]');
    expect(await p.until(() => saved()['first.work'] === 2)).toBe(true);
    expect(await p.until(`document.querySelector('[data-sa-in="first.work"]').value === '2' && document.querySelectorAll('.sa-tag.own').length === 2`)).toBe(true);
    await p.js(`(() => { const i = document.querySelector('[data-sa-in="first.smallFiles"]'); i.focus(); i.value = '20'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    expect(await p.until(() => saved()['first.smallFiles'] === 20)).toBe(true);
    // out of its range: said, put back, nothing saved
    await p.js(`(() => { const i = document.querySelector('[data-sa-in="first.minChars"]'); i.focus(); i.value = '900'; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await Bun.sleep(300);
    expect([await p.js(`document.querySelector('[data-sa-in="first.minChars"]').value`), 'first.minChars' in saved()]).toEqual(['12', false]);
    await p.click('.sa-tabs [data-a="kinds"]');
    await p.click('[data-sa="tool"][data-b="WebSearch"]');
    expect(await p.until(() => Array.isArray(saved()['explore.tools']) && !saved()['explore.tools'].includes('WebSearch'))).toBe(true);
    expect(await p.until(`document.querySelector('.sa-ht p').textContent.includes('4 settings of yours')`)).toBe(true);
    // one back, then all
    await p.click('.sa-tabs [data-a="first"]');
    await p.click('[data-sa="reset"][data-a="first.work"]');
    expect(await p.until(() => !('first.work' in saved()))).toBe(true);
    await p.click('[data-sa="resetall"]');
    expect(await p.until(() => Object.keys(saved()).length === 0)).toBe(true);
    expect(await p.until(`document.querySelectorAll('.sa-tag.own').length === 0 && document.querySelector('.sa-ht p').textContent.includes('every setting is the default')`)).toBe(true);
    // the guide: every setting with what it does, what it is now, its default and its range
    await p.click('[data-sa="guide"]');
    expect(await p.js(`[...document.querySelectorAll('.sa-gr')].map((r) => r.querySelector('b').textContent)`)).toEqual(SPEC.map((x) => x.label));
    await p.click('[data-sa="guide"]');
    // the test asks first, and Cancel starts nothing
    await p.click('[data-sa="test"]');
    expect(await p.text('.sa-sure')).toBe('Uses a server for a few minutes. Run it Cancel');
    await p.click('[data-sa="testno"]');
    expect(await p.js(`[Boolean(document.querySelector('.sa-sure')), SA.state.d.test]`)).toEqual([false, null]);
    // the switch itself
    await p.click('[data-sa="master"]');
    expect(await p.until(() => readSettingsFile().data.subagents === false)).toBe(true);
    expect(await p.until(`document.querySelector('.sa-head h2').textContent === 'Sub agentsOff'`)).toBe(true);
    await p.click('[data-sa="master"]');
    expect(await p.until(() => readSettingsFile().data.subagents === true)).toBe(true);
    // it fills the window and nothing runs off it, at the owner's sizes and a small one
    for (const [w, h] of [[1803, 890], [1350, 900], [1100, 760]]) {
      await p.size(w, h); await Bun.sleep(200);
      const fit = await p.js(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), pv = r('.pv[data-view="subagents"]'), a = r('.sa-main'), b = r('.sa-side'), tabs = [...document.querySelectorAll('.sa-tabs button')].map((x) => Math.round(x.getBoundingClientRect().top)); return { sideways: document.documentElement.scrollWidth > innerWidth, inside: a.left >= pv.left && b.right <= pv.right + 1 && a.bottom <= pv.bottom + 1 && b.bottom <= pv.bottom + 1, tabRows: new Set(tabs).size }; })()`);
      expect([w, fit]).toEqual([w, { sideways: false, inside: true, tabRows: 1 }]);
    }
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

