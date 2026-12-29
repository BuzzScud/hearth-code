// The chat on a page of its own (chat/host.js, 17 Dec 2026, the owner's pick "A · One shared chat": hearth's staff portal shows
// hearth code's chat, only in its own colours). A page with the chat's files and nothing of the window's: the same
// conversation draws the same box as the window does, and a question is answered there, with the mouse and with the keys.
import { test, expect } from 'bun:test';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { chatStandalone, withChat } from '../src/window/chat/index.mjs';
import { viewItem, heldView, stepView } from '../src/window/view.mjs';
import { printedOf } from '../src/app/screen.jsx';
import { findChrome } from '../src/flows/layoutcheck.mjs';
import { needs } from './needs.mjs';
import { execute } from '../src/agent/tools.mjs';
import { display } from '../src/agent/tools-args.mjs';
import { UI_PAGE } from '../src/window/ui-page.mjs';

const UI = UI_PAGE; // ui.html with its parts put in (ui-page.mjs)
// the window's colour names, as its page sets them
const ROOT = /^:root \{[\s\S]*?\n\}/m.exec(UI)[0];

// a conversation as the window gets it (window-look.test.mjs's turnState)
const turnState = (raw, working) => {
  const ctx = { plan: null, raws: new Map() };
  const { printed } = printedOf(raw, working, { steps: 'grouped', open: new Set() });
  const views = printed.map((it) => viewItem(it, ctx)).filter((v) => v && v.t !== 'skip');
  return { items: views, steps: Object.fromEntries([...ctx.raws].map(([k, x]) => [k, stepView(x)])) };
};
const t0 = Date.now() - 120_000;
const raw = [
  { key: 'u1', type: 'user', text: 'can you work on code, on hearth, on the staff portal?', cards: [] },
  { key: 't1', rail: true, type: 'text', text: 'Let me look for the staff portal code.', at: t0 + 1000 },
  { key: 's1', rail: true, type: 'tool', label: 'Search', arg: '"staff portal" in web/src', view: { kind: 'search', matches: 41 }, at: t0 + 1500, ms: 800 },
  { key: 'r1', rail: true, type: 'tool', label: 'Read', arg: 'web/src/employee/pagechat.jsx', view: { kind: 'read', lines: 2238 }, at: t0 + 2500, ms: 300 },
  { key: 'a1', rail: true, type: 'text', text: 'Found it. The PIN token was dropped after **30 s**.', at: t0 + 4000 },
  { key: 'd1', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 41, at: t0 + 5000, steps: 2, calls: 2 },
];
const ASK = {
  id: 'q1', title: 'Which specific feature or bug?', by: null,
  questions: [
    { header: 'Feature', question: 'Which specific feature or bug?', options: [{ label: 'Login issue', about: 'staff sign-in drops after the PIN step', recommended: true }, { label: 'New dashboard' }, { label: 'General refactoring' }] },
    { header: 'Where', question: 'Which part of the staff portal?', options: [{ label: 'The Chats page' }, { label: 'The hearth window' }, { label: 'Both' }] },
  ],
};

async function openPage() {
  const dir = mkdtempSync(join(tmpdir(), 'chat-host-'));
  const file = join(dir, 'page.html');
  writeFileSync(file, `<!DOCTYPE html><html><head><meta charset="utf-8">${chatStandalone({ rootCss: ROOT })}
<style>html, body { margin: 0; background: var(--win); color: var(--text); font: 14px/1.5 var(--sans); } #root { width: 820px; margin: 0 auto; }</style></head>
<body><div id="root"></div><script>window.got = []; window.stops = 0; window.chat = createChat(document.getElementById('root'), { onAnswer: (a) => got.push(a), onStop: () => stops++ });</script></body></html>`);
  const chrome = Bun.spawn([findChrome(), '--headless', '--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--in-process-gpu', '--single-process', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'chat-host-chrome-'))}`, '--remote-debugging-port=0', 'about:blank'], { stderr: 'pipe' });
  let devtools = null;
  const reader = chrome.stderr.getReader();
  for (let text = ''; !devtools;) { const { value, done } = await reader.read(); if (done) break; text += new TextDecoder().decode(value); devtools = /DevTools listening on (ws:\S+)/.exec(text)?.[1]; }
  const ws = new WebSocket(devtools);
  await new Promise((r) => { ws.onopen = r; });
  let seq = 0;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
  const call = (method, params = {}, sessionId) => new Promise((ok, bad) => { const id = ++seq; waiting.set(id, (m) => (m.error ? bad(new Error(m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  const on = (m, p) => call(m, p, sessionId);
  await on('Runtime.enable');
  await on('Emulation.setDeviceMetricsOverride', { width: 1100, height: 860, deviceScaleFactor: 1, mobile: false });
  await on('Page.navigate', { url: 'file://' + file });
  const js = async (expression) => (await on('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  for (let i = 0; i < 80 && !(await js(`Boolean(window.chat)`)); i++) await Bun.sleep(50);
  const click = async (sel, nth = 0) => {
    const at = await js(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${nth}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (!at) throw new Error(`nothing at ${sel}`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await on('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await Bun.sleep(120);
  };
  const key = async (k, code) => { for (const t of ['keyDown', 'keyUp']) await on('Input.dispatchKeyEvent', { type: t, key: k, windowsVirtualKeyCode: code, ...(t === 'keyDown' && k.length === 1 ? { text: k } : {}) }); await Bun.sleep(60); };
  const update = (state) => js(`chat.update(${JSON.stringify(state)}), true`);
  const close = () => { ws.close(); chrome.kill(); };
  return { js, click, key, update, errors, close };
}

test('the chat goes into the window just as before, and host.js is only for a page of its own', () => {
  // the window's page has no host.js: it keeps its own S, render and keys
  expect(withChat(UI)).not.toContain('W.createChat = function createChat');
  const page = chatStandalone({ rootCss: ROOT });
  const at = (s) => page.indexOf(s);
  // the drawing comes before the page's way in, which checks for it
  expect(at('function md(')).toBeGreaterThan(-1);
  expect(at('function askHtml(')).toBeLessThan(at('W.createChat = function createChat'));
  expect(at('window.tlDraw = draw')).toBeLessThan(at('W.createChat = function createChat'));
  expect(page).toContain('--win: #161618');
});

test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser, a page with only the chat: the window\'s box for the same reply, then a question answered by mouse and keys', async () => {
  const p = await openPage();
  try {
    const conv = turnState(raw, false);
    await p.update(conv);
    // the same members as the window draws for a reply: your message, the box (its bar, its foot), the answer under it
    const members = await p.js(`[...document.querySelectorAll('#items > *')].map((e) => (e.classList.contains('bx-top') ? '[' : '') + e.dataset.k.split(':')[0] + (e.classList.contains('bx-end') ? ']' : ''))`);
    expect(members[0]).toBe('i');
    expect(members.some((m) => m.startsWith('[th'))).toBe(true);
    expect(members.some((m) => m.endsWith(']'))).toBe(true);
    expect(await p.js(`document.querySelector('#items .you')?.textContent.includes('staff portal')`)).toBe(true);
    expect(await p.js(`[...document.querySelectorAll('#items .reply')].some((e) => e.innerHTML.includes('<b>30 s</b>'))`)).toBe(true);
    // nothing asked: no card, no working line
    expect(await p.js(`document.querySelector('#bottom').innerHTML`)).toBe('');
    expect(await p.js(`document.querySelector('#status').hidden`)).toBe(true);

    // a question: its own card, the window's markup (.perm.ask), the first tab, hearth's pick marked, a row to type in
    await p.update({ ...conv, live: { turnStart: Date.now() - 60_000, stepStart: Date.now() - 2000 }, ask: ASK });
    expect(await p.js(`Boolean(document.querySelector('#bottom .perm.ask'))`)).toBe(true);
    expect(await p.js(`document.querySelector('#bottom .perm .q').textContent`)).toBe('Which specific feature or bug?');
    expect(await p.js(`[...document.querySelectorAll('#bottom .atab')].map((e) => e.textContent.trim())`)).toEqual(['Feature', 'Where', 'Submit']);
    expect(await p.js(`document.querySelectorAll('#bottom .aopt').length`)).toBe(5); // 3 choices, the row you type into, Chat about this instead
    expect(await p.js(`document.querySelectorAll('#bottom input.ain').length`)).toBe(1);
    expect(await p.js(`document.querySelector('#bottom .aopt .rec')?.textContent`)).toBe('recommended');
    expect(await p.js(`document.querySelector('#bottom .perm .aw').textContent`)).toMatch(/^waiting \d+:\d\d$/);
    // the working line says it waits for you, once
    expect(await p.js(`document.querySelector('#status').textContent`)).toContain('Waiting for your answer');

    // the first by mouse: the second question follows
    await p.click('#bottom .aopt', 0);
    expect(await p.js(`document.querySelector('#bottom .perm .q').textContent`)).toBe('Which part of the staff portal?');
    // the second in its own words, by keys: 4 goes to the row you type into, a letter puts you in its text box, Enter sends them
    await p.key('4', 52);
    for (const ch of 'both, chats first') await p.key(ch, 0);
    await p.key('Enter', 13);
    expect(await p.js(`[...document.querySelectorAll('#bottom .arev .ra')].map((e) => e.textContent)`)).toEqual(['→ Login issue', '→ both, chats first']); // the window's review, as it writes it
    expect(await p.js(`got.length`)).toBe(0);
    // Submit answers: sent once, and the card goes
    await p.click('#bottom [data-akey="next"]');
    expect(await p.js(`got`)).toEqual([[{ question: 'Which specific feature or bug?', answer: 'Login issue', picked: ['Login issue'], note: '', own: '' }, { question: 'Which part of the staff portal?', answer: 'both, chats first', picked: [], note: '', own: 'both, chats first' }]]);
    expect(await p.js(`document.querySelector('#bottom').innerHTML`)).toBe('');
    await p.key('Enter', 13);
    expect(await p.js(`got.length`)).toBe(1);

    // a page's own card: a slot after the answer, outside the box; what the page put in it stays when the chat is drawn again
    const withSlot = { ...conv, items: [...conv.items, { t: 'slot', key: 'cards:a1' }] };
    await p.update(withSlot);
    expect(await p.js(`(() => { const el = chat.slots().get('cards:a1'); if (!el) return 'none'; el.innerHTML = '<button id="retry">Retry</button>'; return el.closest('.bx') ? 'in the box' : 'after'; })()`)).toBe('after');
    await p.update(withSlot);
    await p.update({ ...withSlot, live: { turnStart: Date.now() } });
    await p.update(withSlot);
    expect(await p.js(`document.querySelector('#items #retry')?.textContent`)).toBe('Retry');
    // after the answer it follows
    expect(await p.js(`(() => { const a = [...document.querySelectorAll('#items .reply')].at(-1), s = document.querySelector('#items [data-slot]'); return Boolean(a.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING); })()`)).toBe(true);
    // gone from the items, gone from the page
    await p.update(conv);
    expect(await p.js(`chat.slots().size`)).toBe(0);

    // another question, stopped with Esc: onStop, no answer
    await p.update({ ...conv, ask: { ...ASK, id: 'q2' } });
    await p.key('Escape', 27);
    expect(await p.js(`[got.length, stops]`)).toEqual([1, 1]);
    // the window's rules (23 Dec 2026, "1 · One box everywhere"): words typed, then a pick, go as a note on the pick
    await p.update({ ...conv, ask: { ...ASK, id: 'q3' } });
    for (const ch of 'soon') await p.key(ch, 0);
    await p.click('#bottom .aopt', 1);
    await p.click('#bottom .aopt', 0);
    await p.click('#bottom [data-akey="next"]');
    expect(await p.js(`got[1].map((a) => [a.answer, a.note])`)).toEqual([['New dashboard · note: soon', 'soon'], ['The Chats page', '']]);
    expect(p.errors).toEqual([]);
  } finally {
    p.close();
  }
}, 60_000);

// 23 Dec 2026, hearth's customers' chat on a phone. A tap on a choice was lost when the card was written again under the finger
// (its clock ticks once a second): now the clock is set in place and the rows stay the same elements until something else
// changes. A page names its own Stop (a build's questions: "Skip, just build", Esc "to skip"). And a reply that took under a
// tenth of a second says "<0.1 s" in its header, as its rows do, not "0.0 s".
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the question\'s clock ticks in place, a page names its own Stop, and a quick reply says <0.1 s', async () => {
  const p = await openPage();
  try {
    const conv = turnState(raw.map((x) => (x.type === 'done' ? { ...x, secs: 0.04 } : x)), false);
    await p.update({ ...conv, ask: { ...ASK, id: 'q9', since: Date.now() - 31_000, stop: 'Skip, just build', stopHint: 'skip' } });
    expect(await p.js(`document.querySelector('#items .th8 .v').textContent`)).toBe('<0.1 s');
    await p.js(`window.row0 = document.querySelector('#bottom .aopt'), window.was = document.querySelector('#bottom .aw').textContent, true`);
    await Bun.sleep(2300);
    // the clock moved on, and the row is the element it was
    expect(await p.js(`[document.querySelector('#bottom .aopt') === window.row0, document.querySelector('#bottom .aw').textContent !== window.was, /^waiting 0:3\\d$/.test(document.querySelector('#bottom .aw').textContent)]`)).toEqual([true, true, true]);
    expect(await p.js(`[document.querySelector('#bottom [data-akey="stop"]').textContent, document.querySelector('#bottom .keys').textContent.trim().endsWith('to skip')]`)).toEqual(['Skip, just build', true]);
    // a pick still writes the card again: the next question's rows
    await p.click('#bottom .aopt', 1);
    expect(await p.js(`document.querySelector('#bottom .aopt') === window.row0`)).toBe(false);
    // words typed, kept by Tab, then cleared: Next goes with the text box as it is now, so nothing is sent as their answer
    await p.update({ ...conv, ask: { ...ASK, id: 'q10' } });
    await p.click('#bottom input.ain');
    for (const ch of 'later') await p.key(ch, 0);
    await p.key('Tab', 9);
    await p.click('#bottom [data-atab="0"]');
    await p.js(`(() => { const el = document.querySelector('#bottom input.ain'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await p.click('#bottom [data-akey="next"]');
    await p.click('#bottom [data-atab="2"]');
    expect(await p.js(`document.querySelector('#bottom .arev .ra').textContent`)).toBe('Not answered');
    // the page's Stop is still Stop to the card: onStop, no answer
    await p.click('#bottom [data-akey="stop"]');
    expect(await p.js(`[got.length, stops]`)).toEqual([0, 1]);
    expect(p.errors).toEqual([]);
  } finally {
    p.close();
  }
}, 60_000);

// 21 Dec 2026, the owner, with a screenshot of the steps box ("Read … File not found", "FindFile" and a blank, "Listed ."):
// "keep the current style and look and design, just add more info to the rows". The same moment, made by the real tools: each
// row says what it was on and what came back, with one line under it; beside an open file the result goes under its step.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: each row says what it was on, where it looked and what came back, wide and narrow', async () => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'row-info-')));
  mkdirSync(join(cwd, 'oct docs'));
  writeFileSync(join(cwd, 'oct docs/reaudit.md'), '\n# Chainkeeper re-audit\n\nA loop checks it again.\n');
  writeFileSync(join(cwd, 'cart.mjs'), '#!/usr/bin/env node\nexport const total = 1;\n');
  mkdirSync(join(cwd, 'oct docs/long'));
  writeFileSync(join(cwd, 'oct docs/long/notes.md'), Array.from({ length: 900 }, (_, i) => (i % 300 ? `A line about the audit, number ${i}, long enough to fill the page.` : `## Part ${i / 300 + 1}`)).join('\n'));
  const at = Date.now() - 60_000;
  let n = 0;
  const step = async (name, args, ms) => { const out = await execute(name, args, {}, { cwd }); return { key: 's' + ++n, rail: true, type: 'tool', name, ...display(name, args), view: out.view, error: out.error, at: at + n * 1000, ms }; };
  const steps = [
    await step('Read', { path: 'docs/hearth/loop-notes.md' }, 200),
    { key: 'k1', rail: true, type: 'thinking', text: 'The search found nothing. The folder name has a space. '.repeat(12), secs: 2.9, tokens: 146, at },
    await step('Search', { pattern: 'audit loop|auditing loop|self-audit' }, 16000),
    { key: 'k2', rail: true, type: 'thinking', text: 'Look by name.', secs: 1.1, tokens: 21, at },
    await step('FindFile', { pattern: 'chainkeeper*' }, 10),
    await step('FindFile', { pattern: 'chainkeeper', path: 'docs' }, 10),
    await step('List', { path: '.' }, 10),
    { key: 'k3', rail: true, type: 'thinking', text: 'There it is.', secs: 1, tokens: 9, at },
    await step('Search', { pattern: 'loop' }, 400),
    { key: 'k5', rail: true, type: 'thinking', text: 'And the long one.', secs: 1, tokens: 9, at },
    await step('Read', { path: 'oct docs/long/notes.md' }, 10),
    { key: 'k4', rail: true, type: 'thinking', text: 'Now the code.', secs: 1, tokens: 9, at },
    await step('Read', { path: 'cart.mjs' }, 10),
    { key: 'b1', rail: true, type: 'tool', label: 'Bash', arg: 'bun test loops', view: { kind: 'bash', code: 0, lines: ['loops.test.mjs:', '', ' 18 pass', ' 0 fail', 'Ran 18 tests across 4 files.'] }, at, ms: 2100 },
  ];
  const p = await openPage();
  try {
    await p.update(turnState([raw[0], raw[1], ...steps, { key: 'd9', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 41, at: Date.now(), steps: 9, calls: 9 }], false));
    await p.js(`document.querySelector('[data-all7="open"]')?.click(), document.querySelector('[data-all7="close"]')?.click(), true`);
    const rows = () => p.js(`[...document.querySelectorAll('#items .l7:not(.say)')].map((l) => { const s = l.nextElementSibling; return [l.querySelector('.nm').textContent, l.querySelector('.ar').textContent, l.querySelector('.rs7').textContent, s?.matches('.sub7') ? s.querySelector('.v').textContent : ''].join(' | '); })`);
    const got = await rows(), home = (t) => t.replace(homedir(), '~');
    expect(got.filter((r) => !r.startsWith('Thought'))).toEqual([
      `Read | docs/hearth/loop-notes.md |  | File not found · there is no “docs” folder in ${home(cwd)}`,
      `Searched | audit loop|auditing loop|self-audit | 0 matches | 3 phrases · looked in ${home(cwd)}`,
      `FindFile | chainkeeper* | 0 files | Nothing matches · looked in ${home(cwd)}`,
      `FindFile | chainkeeper in docs |  | There is no docs · looked in ${home(cwd)}`,
      `Listed | . | 2 entries | cart.mjs · oct docs/`.replace(' . ', ` ${home(cwd)} `),
      'Searched | loop | 1 match1 file | reaudit.md:4 · A loop checks it again.',
      // a long file says its parts, not its own path again
      expect.stringMatching(/^Read \| oct docs\/long\/notes\.md \| 900 linesits outline\d+ KB \| its parts: Part 1 · Part 2 · Part 3/),
      'Read | cart.mjs | 2 lines44 bytes | export const total = 1;',
      // a command that worked says no "exit 0" (28 Dec 2026, the chat clean-up): only a failure's exit code is said
      'Ran | bun test loops | 18 passed | Ran 18 tests across 4 files.',
    ]);
    expect(got[1]).toEndWith(' | 146 tokens | ');
    // a long thought shows three lines, the rest a press away; a line under a row stays one line; nothing hangs out sideways
    const size = () => p.js(`({ thought: Math.round(document.querySelector('.l7.faint .ar').getBoundingClientRect().height / 20), info: Math.max(...[...document.querySelectorAll('.i7')].map((e) => e.getBoundingClientRect().height)), out: [...document.querySelectorAll('#items .l7 > *, #items .sub7')].filter((e) => e.getBoundingClientRect().right > document.querySelector('#items > .bx').getBoundingClientRect().right).length, under: [...document.querySelectorAll('#items .l7:not(.faint)')].filter((l) => l.querySelector('.rs7').textContent && l.querySelector('.rs7').getBoundingClientRect().top >= l.querySelector('.ar').getBoundingClientRect().bottom - 1).length, cut: [...document.querySelectorAll('#items .rs7')].filter((e) => e.offsetWidth && e.scrollWidth > e.clientWidth + 1).length })`);
    const wide = await size();
    expect(wide).toMatchObject({ thought: 3, out: 0, under: 0, cut: 0 });
    expect(wide.info).toBeLessThan(22);
    // the same rows in the column beside an open file
    await p.js(`document.getElementById('root').style.width = '400px', true`);
    await Bun.sleep(120);
    expect(await rows()).toEqual(got);
    expect(await size()).toMatchObject({ thought: 3, out: 0, under: 7, cut: 0 });
    expect(p.errors).toEqual([]);
  } finally { p.close(); }
}, 60_000);
