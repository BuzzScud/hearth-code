// The Memory page in a real browser (25 Dec 2026, the owner's pick of two, "A · Cards first": the page like the
// Command Center). Its cards and how each is standing, a card opened and back, find from the cards, a pin from the
// picked fact, Changes, and the count the window's rail shows (a message to the page around it).
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findChrome } from '../src/flows/layoutcheck.mjs';
import { needs } from './needs.mjs';

// The hub in a process of its own with a memory of its own (the store reads its folders from the environment when it
// loads), up until the test ends. About you: the three first rules. This project: a note trusted +1, a recipe, a mistake
// at -2 (one failed task from being taken out), and one fact taken out.
async function startHub() {
  const base = mkdtempSync(join(tmpdir(), 'hearth-code-mempage-'));
  const repo = join(base, 'repo');
  mkdirSync(join(repo, '.git'), { recursive: true });
  const src = (p) => JSON.stringify(join(import.meta.dir, '..', p));
  const script = `
    const { startHub } = await import(${src('src/app/hub-server.mjs')});
    const { memoryDirs, applyChanges, openMemory, changeTrust } = await import(${src('src/agent/facts.mjs')});
    const repo = ${JSON.stringify(repo)};
    const dirs = memoryDirs(repo);
    openMemory(repo);
    const [note, , mistake, old] = applyChanges(dirs.project, { add: [
      { kind: 'project', text: 'Run the tests with bun run test.' },
      { kind: 'recipe', text: 'Add a page about hearth code.', steps: ['build it', 'save it in docs'] },
      { kind: 'mistake', text: 'Never say a check passed before reading what it printed.' },
      { kind: 'project', text: 'The old desk server ran on port 8811.' },
    ] }).added;
    changeTrust(dirs.project, [note.id], +1, 'the task passed its check');
    changeTrust(dirs.project, [mistake.id], -2, 'you corrected it');
    applyChanges(dirs.project, { retire: [{ id: old.id, reason: 'the server moved' }] });
    const s = startHub({ port: 0, cwd: repo });
    console.log('HUB ' + s.url);
    setInterval(() => {}, 1000);
  `;
  const child = Bun.spawn(['bun', '-e', script], { env: { ...process.env, HEARTH_CODE_HOME: join(base, 'home'), HEARTH_CODE_MEMORY: join(base, 'about-you'), HEARTH_CODE_MEMORY_SAVE: 'off' }, stdout: 'pipe', stderr: 'inherit' });
  const reader = child.stdout.getReader();
  let url = null;
  for (let text = ''; !url;) { const { value, done } = await reader.read(); if (done) break; text += new TextDecoder().decode(value); url = /HUB (\S+)/.exec(text)?.[1] ?? null; }
  if (!url) { child.kill(); throw new Error('the hub did not start'); }
  return { url: url.replace(/\/$/, ''), stop: () => child.kill() };
}

// Headless Chrome and a page in it, driven over the DevTools protocol (as window-page.test.mjs does).
async function startChrome() {
  const chrome = Bun.spawn([findChrome(), '--headless', '--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--in-process-gpu', '--single-process', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'memory-page-chrome-'))}`, '--remote-debugging-port=0', 'about:blank'], { stderr: 'pipe', stdout: 'ignore' });
  let devtools = null;
  const reader = chrome.stderr.getReader();
  for (let text = ''; !devtools;) { const { value, done } = await reader.read(); if (done) break; text += new TextDecoder().decode(value); devtools = /DevTools listening on (ws:\S+)/.exec(text)?.[1] ?? null; }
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
  const js = async (expression) => (await on('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const until = async (expression, ms = 5000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await Bun.sleep(50)) if (await js(expression)) return true; return false; };
  const go = async (url) => { await on('Page.navigate', { url }); };
  const click = async (sel) => {
    const at = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (!at) throw new Error(`nothing at ${sel}`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await on('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await Bun.sleep(150);
  };
  const type = async (text) => { for (const ch of text) { await on('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await on('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); } await Bun.sleep(150); };
  const press = async (key, code) => { for (const t of ['rawKeyDown', 'keyUp']) await on('Input.dispatchKeyEvent', { type: t, key, windowsVirtualKeyCode: code }); await Bun.sleep(150); };
  return { js, until, go, click, type, press, errors, stop: () => { ws.close(); chrome.kill(); } };
}

test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: Memory opens on the Command Center\'s cards with how each is standing; a card opens its list and Esc is the cards again; find looks in both memories; a pin is saved; the rail gets the count', async () => {
  const hub = await startHub();
  const b = await startChrome();
  try {
    await b.go(hub.url + '/memory');
    expect(await b.until(`document.querySelectorAll('.card').length === 11`)).toBe(true);
    // the groups, each card's count and dot: amber where a fact is one failed task from being taken out, grey when empty
    const cards = `[...document.querySelectorAll('.card')].map((c) => [c.closest('.group').querySelector('h2').firstChild.textContent.trim(), c.dataset.v, c.querySelector('.c-n')?.textContent ?? null, c.querySelector('.c-dot').className.replace('c-dot', '').trim()])`;
    expect(await b.js(cards)).toEqual([
      ['Facts', 'you', '2', 'ok'], ['Facts', 'project', '3', 'warn'], // the two first rules (three until 28 Dec 2026)
      ['Kinds', 'rules', '2', 'ok'], ['Kinds', 'pinned', '0', ''], ['Kinds', 'worked', '0', ''], ['Kinds', 'failed', '0', ''], ['Kinds', 'mistake', '1', 'warn'], ['Kinds', 'recipe', '1', 'ok'],
      ['History', 'changes', expect.stringMatching(/^\d+$/), 'ok'], ['History', 'retired', '1', ''], ['History', 'about', null, ''],
    ]);
    expect(await b.js(`document.querySelector('.card[data-v="project"] .c-state').textContent`)).toContain('1 near taken out');
    expect(await b.js(`document.querySelector('.card[data-v="recipe"] .c-peek').textContent`)).toContain('Add a page about hearth code.');
    // the big title and the pills, the Command Center's: the first pill is the amber count
    expect(await b.js(`[document.getElementById('title').textContent, document.querySelector('#status .chip').textContent.replace(/\\s+/g, ' ').trim(), document.querySelector('#status .chip .dot').className]`)).toEqual(['Memory', '1 near taken out', 'dot warn']);
    // nothing scrolls sideways and no card's name is cut
    expect(await b.js(`[document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll('.card h3')].filter((h) => h.scrollWidth > h.clientWidth + 1).map((h) => h.textContent)]`)).toEqual([true, []]);
    // a card opens its list and the picked fact; Esc is the cards again
    await b.click('.card[data-v="mistake"]');
    expect(await b.js(`[document.getElementById('title').textContent, document.getElementById('home').hidden, document.querySelectorAll('#list .item').length, document.getElementById('reader').textContent.includes('one fail from taken out')]`)).toEqual(['Mistakes to avoid', true, 1, true]);
    expect(await b.js(`location.hash`)).toBe('#mistake');
    await b.press('Escape', 27);
    expect(await b.js(`[document.getElementById('home').hidden, document.getElementById('inside').hidden, document.getElementById('title').textContent]`)).toEqual([false, true, 'Memory']);
    // find from the cards looks through both memories; Esc there is the cards again
    await b.press('/', 191);
    await b.type('tests');
    expect(await b.js(`[document.getElementById('title').textContent, [...document.querySelectorAll('#list .item .x')].map((x) => x.textContent)]`)).toEqual(['Found', ['Run the tests with bun run test.']]);
    await b.press('Escape', 27);
    expect(await b.js(`[document.getElementById('home').hidden, document.getElementById('q').value]`)).toEqual([false, '']);
    // This project, the trusted note first; Pin saves it, and the Pinned card counts it back on the cards
    await b.click('.card[data-v="project"]');
    expect(await b.js(`document.querySelector('#reader .fact').textContent`)).toBe('Run the tests with bun run test.');
    await b.click('#reader button[data-do="pin"]');
    expect(await b.until(`Boolean(document.querySelector('#reader .tag.pinned'))`)).toBe(true);
    await b.click('[data-home]');
    expect(await b.js(`[document.querySelector('.card[data-v="pinned"] .c-n').textContent, document.querySelector('.card[data-v="pinned"] .c-dot').className]`)).toEqual(['1', 'c-dot ok']);
    // Changes: by day, the pin in it, and the way to take the last save back
    await b.click('.card[data-v="changes"]');
    expect(await b.js(`[document.querySelectorAll('#list .day').length > 0, document.querySelector('#list .item .what').textContent, Boolean(document.getElementById('undo'))]`)).toEqual([true, 'pinned', true]);
    // How it works: one box, the numbers and where the files are
    await b.click('[data-home]');
    await b.click('.card[data-v="about"]');
    expect(await b.js(`[document.getElementById('aboutbox').hidden, document.getElementById('lbox').hidden, document.getElementById('aboutbox').textContent.includes('How the memory is kept')]`)).toEqual([false, true, true]);
    // inside the window (a page around it): the page tells it how many facts are near taken out, for the rail's badge
    const around = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response(`<!doctype html><meta charset="utf-8"><iframe src="${hub.url}/memory" style="width:1200px;height:800px;border:0"></iframe><script>window.got = []; addEventListener('message', (e) => got.push(e.data));</script>`, { headers: { 'content-type': 'text/html; charset=utf-8' } }) });
    try {
      await b.go(`http://127.0.0.1:${around.port}/`);
      expect(await b.until(`window.got?.some((m) => m?.memory)`, 8000)).toBe(true);
      expect(await b.js(`window.got.find((m) => m?.memory)`)).toEqual({ memory: { attention: 1 } });
    } finally { around.stop(true); }
    expect(b.errors).toEqual([]);
  } finally { b.stop(); hub.stop(); }
}, 30_000);
