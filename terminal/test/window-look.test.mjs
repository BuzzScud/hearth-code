// The window's chat as the owner picked it on 14 Dec 2026 ("1 · Steps box, answer under it", docs/private/design rounds/
// agentic-coder-chat-redesign-2-designs-2026-12-14.html), in a real browser: every step drawn by the window (no terminal
// text, so no purple), one box a reply with the answer open under it, one edge for every block, lists that keep their
// numbers; and the rail lighting one place, Chat closing a Code pane or panel in one press (the owner: "when i click a
// page, the chat page in the sidebar menu glitches and i have to click it twice to close it").
import { test, expect } from 'bun:test';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runWindow } from '../src/window/server.mjs';
import { viewItem, heldView, stepView } from '../src/window/view.mjs';
import { printedOf } from '../src/app/screen.jsx';
import { saveSession } from '../src/app/store.mjs';
import { findChrome } from '../src/flows/layoutcheck.mjs';
import { needs } from './needs.mjs';

// The stand-in app: says the state in AUDIT_STATE whenever that file changes, and writes down every key typed into its
// terminal and every action the window sends it.
const STAND_IN = `
import net from 'node:net';
import { readFileSync, appendFileSync, statSync } from 'node:fs';
const note = (m) => appendFileSync(process.env.AUDIT_LOG, JSON.stringify(m) + '\\n');
const s = net.connect(process.env.HEARTH_CODE_WINDOW_SOCK);
let seen = 0, inbox = '';
const say = () => { try { const at = statSync(process.env.AUDIT_STATE).mtimeMs; if (at === seen) return; seen = at; s.write(JSON.stringify({ t: 'state', now: Date.now(), ...JSON.parse(readFileSync(process.env.AUDIT_STATE, 'utf8')) }) + '\\n'); } catch {} };
s.on('connect', () => { s.write(JSON.stringify({ t: 'hi', key: process.env.HEARTH_CODE_WINDOW_KEY }) + '\\n'); say(); setInterval(say, 30); });
s.on('data', (d) => { inbox += d; let i; while ((i = inbox.indexOf('\\n')) >= 0) { const l = inbox.slice(0, i); inbox = inbox.slice(i + 1); try { note({ from: 'socket', ...JSON.parse(l) }); } catch {} } });
process.stdin.setRawMode?.(true);
process.stdin.on('data', (d) => note({ from: 'keys', data: String(d) }));
`;

async function openPage() {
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
  const done = runWindow({ folder, open: false, command: [process.execPath, standIn], env: { ...process.env, AUDIT_LOG: log, AUDIT_STATE: stateFile }, onUrl: (u) => { url = u; }, say: () => {}, another: (at, more) => opened.push([at, more]) });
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
  const type = async (text) => { for (const ch of text) { await on('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await on('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); } await Bun.sleep(200); };
  const press = async (key, code, shift = false) => { for (const t of ['rawKeyDown', 'keyUp']) await on('Input.dispatchKeyEvent', { type: t, key, windowsVirtualKeyCode: code, modifiers: shift ? 8 : 0 }); await Bun.sleep(150); };
  const got = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const close = async () => { ws.close(); chrome.kill(); writeFileSync(stateFile, '{}'); process.emit('SIGTERM'); await done; };
  return { say, js, click, type, press, on, got, errors, close, folder, opened };
}

const items = {
  u1: { t: 'user', key: 'u1', text: 'why does checkout round 19.995 down?', cards: [] },
  a1: { t: 'text', key: 'a1', text: 'It rounds with **Math.floor**, so 19.995 becomes 19.99.' },
  d1: { t: 'done', key: 'd1', past: 'Worked', secs: 41, at: 0, usd: 0, steps: 2 },
};
const base = { order: Object.keys(items), items, mode: 'ask', modelName: 'Stand-in', cwdShort: '~/project', input: { value: '', cursor: 0 }, placeholder: 'Ask anything', live: { phase: 'idle' }, files: [{ name: 'cart.mjs', add: 3, del: 1 }], todos: [{ text: 'Fix roundCents', status: 'in_progress' }], stats: {} };
const turnState = (raw, working) => {
  const ctx = { plan: null, raws: new Map() };
  const { printed, held } = printedOf(raw, working, { steps: 'grouped', open: new Set() });
  const views = printed.map((it) => viewItem(it, ctx)).filter((v) => v && v.t !== 'skip');
  const live = working ? heldView(held, ctx) : null;
  return { order: views.map((v) => v.key), items: Object.fromEntries(views.map((v) => [v.key, v])), held: live, steps: Object.fromEntries([...ctx.raws].map(([k, x]) => [k, stepView(x)])) };
};

const t0 = Date.now() - 120_000;
const answer = 'Fixed it. Two problems were there:\n\n1. **The clipped text**: the `.kv` column now wraps.\n\n2. **A phone bug**: the tag drops to its own line.\n\n| Width | Sideways |\n|---|---|\n| 1280 | no |';
const raw = [
  { key: 'u1', type: 'user', text: 'fix this area please', cards: [] },
  { key: 't1', rail: true, type: 'text', text: 'The value column overflows the card. I will fix the CSS and check it.', at: t0 + 1000 },
  { key: 'e1', rail: true, type: 'tool', label: 'Update', arg: 'audit.html', view: { kind: 'diff', path: 'audit.html', hunk: [{ type: '-', text: 'a', oldNo: 3 }, { type: '+', text: 'b', newNo: 3 }] }, at: t0 + 2000, ms: 5 },
  { key: 'n1', rail: true, type: 'note', tone: 'dim', text: 'Read again: about 40.7k tokens the service had already read, 219 s.' },
  { key: 'k1', rail: true, type: 'thinking', text: 'The page is rendering. Next, the phone width.', secs: 4.4, tokens: 20, at: t0 + 3000 },
  { key: 't2', rail: true, type: 'text', text: 'Now let me check the phone width.', at: t0 + 4000 },
  { key: 'w1', rail: true, type: 'tool', label: 'Browser', arg: 'run', view: { kind: 'answer', question: 'Browser run', text: '{"docWidth":390,"hasHScroll":false}' }, at: t0 + 5000, ms: 9 },
  { key: 'b1', rail: true, type: 'tool', label: 'Bash', arg: 'open audit.html && echo "reopened"', view: { kind: 'bash', code: 0, lines: ['reopened'] }, error: false, at: t0 + 6000, ms: 70 },
  { key: 'a1', rail: true, type: 'text', text: answer, at: t0 + 7000 },
  { key: 'c1', rail: true, type: 'note', tone: 'dim', text: 'Layout check, audit.html: nothing broken at 1440 px, on a phone or in dark mode (0.5 s).', check: { page: 'audit.html', problems: [], secs: 0.45, again: true, sent: true }, at: t0 + 7100 },
  { key: 'c2', rail: true, type: 'note', tone: 'dim', text: 'UI design: hearth says audit.html looks right (4.7/5 · focus 5) (27 s).', check: { title: 'Design look', page: 'audit.html', problems: [], ok: '4.7/5 · focus 5', where: '27 s' }, at: t0 + 7200 },
  { key: 'q1', rail: true, type: 'tool', label: 'Ask', arg: 'Is it right?', view: { kind: 'answer', question: 'Is it right?', text: 'Looks good' }, at: t0 + 7300, ms: null },
  { key: 'm1', rail: true, type: 'made', files: [{ path: 'audit.html', bytes: 2000, created: false }] },
  { key: 'd1', rail: true, type: 'done', reason: 'done', past: 'Distilled', secs: 3000, at: t0 + 8000, steps: 6, calls: 5, reread: 'read again 1× (4 min)' },
];
// the terminal's purples, and the window's old lavenders: none of them may be drawn
const PURPLES = ['rgb(175, 135, 255)', 'rgb(175, 175, 255)', 'rgb(183, 162, 242)', 'rgb(200, 200, 240)', 'rgb(143, 138, 158)'];

test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: every step drawn by the window in one box a reply, the answer under it, one edge, no purple, lists that count', async () => {
  const p = await openPage();
  try {
    await p.say({ ...base, ...turnState(raw, false), mode: 'bypass', subagents: false, cwdShort: '~/Desktop' });
    // a reply that ended long ago (a chat opened again) shows folded: its bar and foot only, the answer under it
    const boxOf = () => p.js(`[...document.querySelectorAll('#items > *')].map((e) => (e.classList.contains('bx-top') ? '[' : '') + (e.dataset.k.split(':')[0]) + (e.classList.contains('bx-end') ? ']' : '') + (e.classList.contains('bx') ? '' : '*'))`);
    expect(await boxOf()).toEqual(['i*', '[th', 'bf]', 'i*']);
    // Close all keeps it folded; Open all opens it for good
    await p.click('[data-all7="close"]');
    expect(await boxOf()).toEqual(['i*', '[th', 'bf]', 'i*']);
    await p.click('[data-all7="open"]');
    await p.click('[data-all7="close"]');
    await p.click('[data-all7="open"]');
    expect(await boxOf()).toEqual(['i*', '[th', 'p', 'p', 'p', 'bf]', 'i*']);
    const look = await p.js(`(() => {
      const L = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent).map((e) => Math.round(e.getBoundingClientRect().left));
      const R = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent).map((e) => Math.round(e.getBoundingClientRect().right));
      const u = (a) => [...new Set(a)];
      const kids = [...document.querySelectorAll('#items > *')];
      const colours = new Set([...document.querySelectorAll('#items *, .modes *, #pframe *')].filter((e) => e.offsetParent).map((e) => getComputedStyle(e).color));
      return {
        ansi: document.querySelectorAll('#items .ansi').length,
        rows: [...document.querySelectorAll('#items .l7:not(.say):not(.live)')].map((l) => [l.querySelector('.b7').textContent, l.querySelector('.nm').textContent, l.querySelector('.rs7').textContent].join(' ')),
        box: kids.map((e) => (e.classList.contains('bx-top') ? '[' : '') + (e.dataset.k.split(':')[0]) + (e.classList.contains('bx-end') ? ']' : '') + (e.classList.contains('bx') ? '' : '*')),
        bar: document.querySelector('.th8').textContent, foot: document.querySelector('.bf7').textContent,
        lists: [...document.querySelectorAll('#items > .it7 .reply ol')].map((o) => o.start + ':' + o.children.length), table: document.querySelectorAll('#items .reply table td').length,
        outer: u([...L('#items > .bx'), ...L('#pframe')]), right: u([...R('#items > .bx'), ...R('#pframe')]),
        inner: u([...L('#items > .it7 .reply > p'), ...L('#items > .it7 .reply > ol')].map((x) => x - L('#items > .bx')[0])),
        marks: u([...document.querySelectorAll('#items .l7:not(.say) .b7, #items .hd7:not(.none) .cv')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.left + r.width / 2); })),
        purple: [...colours].filter((c) => ${JSON.stringify(PURPLES)}.includes(c)),
        status: document.getElementById('status').hidden, modes: document.querySelector('.modes').textContent,
      };
    })()`);
    // nothing is the terminal's text; a row each: a mark that says how it went, its name, what it came to
    expect(look.ansi).toBe(0);
    expect(look.rows).toEqual(['• Edited +1 −1', '◦ Thought 20 tokens', '• Browser {"docWidth":390,"hasHScroll":false}', '• Ran 1 lineexit 0', '✓ Layout nothing broken1440 px, phone, dark', '✓ Design 4.7/5', '✓ Asked You: Looks good']);
    // one box: the bar, the parts and the checks, the foot; the answer under it, outside the box
    expect(look.box).toEqual(['i*', '[th', 'p', 'p', 'p', 'bf]', 'i*']);
    expect(look.bar).toMatch(/^5 steps·50:00Open all·Close all$/); // one time format since 19 Dec 2026 (timeOf); "steps" since 20 Dec
    expect(look.foot).toMatch(/^MadeAudit\.html|^Madeaudit\.html·done \d+:\d\d (AM|PM)·read again 1× \(4 min\)·1 app note ▸$/);
    // the list keeps its numbers over the blank line between them; the table is a table
    expect(look.lists).toEqual(['1:2']);
    expect(look.table).toBe(2);
    // one edge: the box and the chat box start and end together; the answer's words on the box's inner edge; one mark column
    expect(look.outer).toHaveLength(1);
    expect(look.right).toHaveLength(1);
    expect(look.inner).toEqual([15]);
    expect(look.marks).toHaveLength(1);
    expect(look.purple).toEqual([]);
    // at rest the strip is gone and the line under the box says Ready, the mode and where, each once
    expect(look.status).toBe(true);
    // 19 Dec 2026 (the owner's picks "under the box, tidied" and "the button is the switch"): the mode, the sub agents
    // switch and where; the model's name is the title bar's one button now
    expect(look.modes).toBe('Ready·Bypass·Sub agentsOff · works aloneThis Mac·~/Desktop');
    // Open all left the view at its bar, where it was pressed (21 Dec 2026: what you open stays under the pointer); back at
    // the newest, the app notes open from the foot
    await p.click('#back');
    await p.click('[data-apps7]');
    expect(await p.js(`document.querySelector('.apps7').textContent`)).toContain('Read again: about 40.7k tokens');
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a reply that just ended well folds 3 s later; one that ended in an error stays open', async () => {
  const p = await openPage();
  try {
    const boxOf = () => p.js(`[...document.querySelectorAll('#items > *')].map((e) => e.dataset.k.split(':')[0]).join(' ')`);
    const ended = (reason, key) => raw.map((r) => (r.type === 'done' ? { ...r, key, reason, at: Date.now() } : r));
    await p.say({ ...base, ...turnState(ended('done', 'd2'), false) });
    expect(await boxOf()).toBe('i th p p p bf i');
    await Bun.sleep(3300);
    expect(await boxOf()).toBe('i th bf i');
    await p.say({ ...base, ...turnState(ended('error', 'd3'), false) });
    await Bun.sleep(3300);
    expect(await boxOf()).toBe('i th p p p bf i');
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// 25 Dec 2026, the owner, on an MCP tool's row cut to "hearth · h…": "i do not want this to be cut off" (their picks: the
// column fits the names, lined up per group of steps, a second line when narrow), then "why is it duplicate hearth?" and
// "use design 2 but change source to hearth": the server is the name, the tool (said once) leads the words
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: an MCP step is named by its server, its tool leads its words without the server\'s name again; a name is never cut: its group\'s column fits the longest, its rows line up, another group keeps 76 px, a narrow one puts a long name on a second line', async () => {
  const p = await openPage();
  try {
    const mcp = (key, label, arg, at) => ({ key, rail: true, type: 'tool', label, arg, view: { kind: 'mcp', lines: 1, content: 'PR #2731: 14 of 14 checks passed.', ms: 3 }, at, ms: 3 });
    const steps = [
      { key: 'u1', type: 'user', text: 'is the usage counter shipped?', cards: [] },
      { key: 't1', rail: true, type: 'text', text: 'I will look at the factory and the source.', at: t0 + 1000 },
      mcp('m1', 'hearth-factory · pull_request_status', 'number: 2731', t0 + 2000),
      { key: 'k1', rail: true, type: 'thinking', text: 'It passed. Now the source.', secs: 1.2, tokens: 9, at: t0 + 3000 },
      mcp('m2', 'hearth · hearth_source', 'query: usage', t0 + 4000),
      mcp('m3', 'hearth-factory-staging-eu · list_deploys', 'since: today', t0 + 4500),
      { key: 't2', rail: true, type: 'text', text: 'Now a helper, then the tests.', at: t0 + 5000 },
      // a helper's own MCP step, in its list of steps (opened below)
      { key: 'h1', rail: true, type: 'tool', label: 'Explore', arg: 'look at the meter', view: { kind: 'agent', steps: 2, secs: 3, reason: 'done', trail: [{ at: t0 + 5200, label: 'hearth · hearth_source', arg: 'query: meter', kind: 'mcp' }, { at: t0 + 5300, label: 'Read', arg: 'shared/meter.mjs', kind: 'read', lines: 12, total: 12 }], report: 'The meter counts per conversation.' }, at: t0 + 5400, ms: 3000 },
      { key: 'b1', rail: true, type: 'tool', label: 'Bash', arg: 'bun run test ./meter.test.mjs', view: { kind: 'bash', code: 0, lines: ['ok'] }, error: false, at: t0 + 6000, ms: 70 },
      { key: 'a1', rail: true, type: 'text', text: 'Yes: PR #2731 passed.', at: t0 + 7000 },
      { key: 'd1', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 8, at: Date.now(), steps: 6, calls: 5 },
    ];
    await p.say({ ...base, ...turnState(steps, false) });
    const names = (has) => p.js(`(() => { const part = [...document.querySelectorAll('#items > .ch7')].find((e) => e.textContent.includes(${JSON.stringify(has)})); return [...part.querySelectorAll('.l7 > .nm')].map((n) => { const r = n.getBoundingClientRect(), tool = n.parentElement.querySelector('.ar .mcp7'); return { t: n.textContent, tool: tool?.textContent ?? null, words: n.parentElement.querySelector('.ar').textContent, left: Math.round(r.left), w: n.clientWidth, needs: n.scrollWidth, h: Math.round(r.height), row: n.parentElement.clientWidth }; }); })()`);
    const wide = await names('pull request status');
    // the server once, as the name; the tool after it, without "hearth" again and with words for its underscores
    expect(wide.map((n) => [n.t, n.tool])).toEqual([['hearth-factory', 'pull request status'], ['Thought', null], ['hearth', 'source'], ['hearth-factory-staging-eu', 'list deploys']]);
    expect(wide[2].words).toBe('sourcequery: usage');
    for (const n of wide) {
      expect(n.needs).toBeLessThanOrEqual(n.w); // whole: nothing past its column
      expect(n.left).toBe(wide[0].left); // the rows' names start on one edge
      expect(n.w).toBe(wide[0].w); // and so do their words
    }
    expect(wide[0].w).toBeGreaterThan(76);
    expect(Math.max(...wide.map((n) => n.h))).toBeLessThan(26); // one line each in a wide window
    const other = await names('bun run test');
    expect(other.map((n) => [n.t, n.w])).toEqual([['Explore', 76], ['Ran', 76]]); // the group with no long name keeps 76 px
    // the helper's list of steps, opened: its MCP step said the same way, its names lined up and whole
    await p.click('.l7[data-r7]', await p.js(`[...document.querySelectorAll('.l7[data-r7]')].findIndex((e) => e.querySelector('.nm')?.textContent === 'Explore')`));
    const helper = await p.js(`[...document.querySelectorAll('.ag9 .hs9')].map((r) => { const n = r.querySelector('.nm'); return { t: n.textContent, tool: r.querySelector('.ar .mcp7')?.textContent ?? null, left: Math.round(n.getBoundingClientRect().left), w: n.clientWidth, needs: n.scrollWidth }; })`);
    expect(helper.map((n) => [n.t, n.tool])).toEqual([['hearth', 'source'], ['Read', null]]);
    for (const n of helper) { expect(n.needs).toBeLessThanOrEqual(n.w); expect(n.left).toBe(helper[0].left); }
    // narrow (a file open beside the chat, hearth's phone chat): past 40 % of the row the long name goes on to a second line
    await p.js(`[...document.querySelectorAll('#items > .ch7')].find((e) => e.textContent.includes('pull request status')).style.width = '420px'`);
    await Bun.sleep(100);
    const long = (await names('pull request status')).find((n) => n.t === 'hearth-factory-staging-eu');
    expect(long.needs).toBeLessThanOrEqual(long.w);
    expect(long.w).toBeLessThanOrEqual(Math.ceil(long.row * 0.4) + 1);
    expect(long.h).toBeGreaterThan(30);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: the rail lights one place; Chat closes a Code pane or a panel in one press; a pane opened over a page shows the chat beside it', async () => {
  const p = await openPage();
  try {
    await p.say(base);
    for (let i = 0; i < 40 && !(await p.js(`Boolean(document.querySelector('#rail .wbx-act button[data-name="Files"]'))`)); i++) await Bun.sleep(50);
    const where = () => p.js(`({ on: [...document.querySelectorAll('#rail .it.on, #rail .wbx-act button.on')].map((b) => b.dataset.place || b.dataset.name), page: !document.getElementById('pview').hidden })`);
    const files = '#rail .wbx-act button[data-name="Files"]', chat = '[data-place="chat"]';
    await p.click('[data-place="agents"]');
    expect(await where()).toEqual({ on: ['agents'], page: true });
    // Files over a page: the page goes, the chat shows beside the pane, and only Files is lit
    await p.click(files);
    expect(await where()).toEqual({ on: ['Files'], page: false });
    // one press of Chat closes the pane
    await p.click(chat);
    expect(await where()).toEqual({ on: ['chat'], page: false });
    // a page closes the pane too, and Chat closes the page in one press
    await p.click(files);
    await p.click('[data-place="p:memory"]');
    expect(await where()).toEqual({ on: ['p:memory'], page: true });
    await p.click(chat);
    expect(await where()).toEqual({ on: ['chat'], page: false });
    // a bottom panel (Terminal, Problems) is a Code pane for the rail
    await p.click('#rail .wbx-act button[data-name="Problems"]');
    expect(await where()).toEqual({ on: ['Problems'], page: false });
    await p.click(chat);
    expect(await where()).toEqual({ on: ['chat'], page: false });
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The rail's pages moved by hand (rail-move.js, 21 Dec 2026, the owner: "let me move around the pages"): a page and a Code tool dragged
// under another heading, a press that does not move still a click, esc, a fold, the right click, and the order there after a reload.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a page is dragged to another place in the rail and stays there after a reload; a click still opens it; esc and Put every page back undo it', async () => {
  const p = await openPage();
  // the rows as they are seen, top to bottom
  const seen = () => p.js(`[...document.querySelectorAll('#rail > .sec, #rail > .it, #rail > .wbx-act button')].filter((e) => e.getClientRects().length).map((e) => ({ y: e.getBoundingClientRect().top, n: e.dataset.shut ? '#' + e.dataset.shut : e.dataset.name || e.dataset.place || e.dataset.act })).sort((a, b) => a.y - b.y).map((x) => x.n)`);
  const mid = (n) => p.js(`(() => { const e = document.querySelector(${JSON.stringify(n[0] === '#' ? `#rail [data-shut="${n.slice(1)}"]` : `#rail [data-place="${n}"], #rail > [data-act="${n}"], #rail .wbx-act button[data-name="${n}"]`)}); const r = e.getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2 }; })()`);
  const mouse = (type, x, y, button = 'left') => p.on('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  const drag = async (a, b, { drop = true } = {}) => {
    const from = await mid(a), to = await mid(b);
    await mouse('mousePressed', from.x, from.y);
    for (let i = 1; i <= 8; i++) await mouse('mouseMoved', from.x, from.y + ((to.y - from.y) * i) / 8);
    if (drop) { await mouse('mouseReleased', to.x, to.y); await Bun.sleep(300); }
  };
  const ready = async () => { for (let i = 0; i < 60 && !(await p.js(`Boolean(document.querySelector('#rail .wbx-act button[data-name="Files"]'))`)); i++) await Bun.sleep(50); };
  try {
    await p.say(base);
    await ready();
    const usual = await seen();
    // the names rail-move.js knows the Code tools by are the ones the workbench draws
    expect(usual.slice(usual.indexOf('#code') + 1, usual.indexOf('p:map'))).toEqual(['Files', 'Find in files', 'Source control', 'Tests', 'Run and debug', 'Problems', 'Terminal']);
    await drag('loops', 'agents');
    await drag('Terminal', 'side');
    const moved = await seen();
    expect(moved.slice(0, moved.indexOf('#code'))).toEqual(['#work', 'chat', 'Terminal', 'side', 'loops', 'agents', 'review', 'git']);
    expect([...moved].sort()).toEqual([...usual].sort());
    // moving opened nothing; a click still does, and the tools drawn again stay where they were put
    expect(await p.js(`[document.getElementById('pview').hidden, WB.state().panel ?? null]`)).toEqual([true, null]);
    await p.click('#rail .wbx-act button[data-name="Terminal"]');
    expect(await p.js('WB.state().panel')).toBe('terminal');
    expect(await seen()).toEqual(moved);
    await p.click('[data-place="loops"]');
    expect(await p.js(`document.querySelector('[data-place="loops"]').classList.contains('on')`)).toBe(true);
    // esc puts a page being moved back, and the chat never hears that esc
    const keys = p.got().filter((m) => m.from === 'keys').length;
    await drag('review', 'Problems', { drop: false });
    await p.press('Escape', 27);
    const at = await mid('chat');
    await mouse('mouseReleased', at.x, at.y);
    await Bun.sleep(250);
    expect(await seen()).toEqual(moved);
    expect(p.got().filter((m) => m.from === 'keys').length).toBe(keys);
    // a folded heading hides every page under it, Map too, and none that was moved out
    await p.click('[data-shut="code"]');
    const folded = await seen();
    expect(folded.slice(folded.indexOf('#code'), folded.indexOf('#auto') + 1)).toEqual(['#code', '#auto']);
    expect(folded).toContain('Terminal');
    await p.click('[data-shut="code"]');
    // kept by the server, so a page loaded again has it
    await p.on('Page.reload');
    await Bun.sleep(400);
    await ready();
    expect(await seen()).toEqual(moved);
    // the right click: every page back
    const r = await mid('loops');
    await mouse('mousePressed', r.x, r.y, 'right');
    await mouse('mouseReleased', r.x, r.y, 'right');
    await Bun.sleep(150);
    expect(await p.js(`[...document.querySelectorAll('.railmenu button')].map((b) => b.textContent)`)).toEqual(['Move up', 'Move down', 'Put every page back']);
    await p.click('.railmenu button', 2);
    expect(await seen()).toEqual(usual);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// The style audit of 17 Dec 2026 (~/Desktop/Fixes/ac style audit 17 Dec): the muted grey had turned into itself
// (--mute: var(--mute), so every mark meant to be quiet showed as bright as the words), the menus' 9 px ▾ read as a dot
// beside the · separator, "Open all" / "Close all" and the mode buttons were 15-20 px tall, words were down to 9.5 px,
// unstyled text fell back to mono, and answers ran ~150 letters a line.
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: one muted grey, drawn carets, 24 px buttons, 11 px words at least, sans by default, answers wrap at 760 px', async () => {
  const p = await openPage();
  try {
    await p.say({ ...base, ...turnState(raw, false), mode: 'bypass', subagents: true, cwdShort: '~/Desktop' });
    await Bun.sleep(400);
    const got = await p.js(`(() => {
      const root = getComputedStyle(document.documentElement);
      const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity > 0.05; };
      const marks = new Set(['cv', 'fav', 'car', 'k', 'x', 'd']);
      const tiny = [...document.querySelectorAll('body *')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && /[A-Za-z0-9]/.test(n.textContent)) && parseFloat(getComputedStyle(e).fontSize) < 11 && ![...e.classList].some((c) => marks.has(c))).map((e) => e.className + ':' + getComputedStyle(e).fontSize);
      const short = [...document.querySelectorAll('.lk8, .modeb, .subsw')].filter(vis).filter((e) => e.getBoundingClientRect().height < 24).map((e) => e.className);
      const car = document.querySelector('.modeb .car');
      const para = document.querySelector('.reply p'), table = document.querySelector('.reply table');
      return {
        mute: root.getPropertyValue('--mute').trim(),
        carDrawn: getComputedStyle(car).fontSize === '0px' && getComputedStyle(car).borderRightStyle === 'solid',
        short, tiny,
        body: /monospace/.test(getComputedStyle(document.body).fontFamily),
        para: parseFloat(getComputedStyle(para).maxWidth), table: getComputedStyle(table).maxWidth,
        subOn: (() => { const probe = document.createElement('span'); probe.style.color = 'var(--accent)'; document.body.appendChild(probe); const acc = getComputedStyle(probe).color; probe.remove(); return getComputedStyle(document.querySelector('.subsw .sw.on')).backgroundColor === acc; })(),
      };
    })()`);
    expect(got).toEqual({ mute: '#6d6d74', carDrawn: true, short: [], tiny: [], body: false, para: 760, table: 'none', subOn: true });
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);

// 25 Dec 2026, a second look at the MCP rows of the same day: a folded part its steps name says each MCP tool (the
// server's name alone made "hearth ×3" of three tools), and the step under way in hearth's staff and phone chat (a row
// of its own there: no header says it) does not widen the names of the part's rows while it runs
test.skipIf(needs('chrome', findChrome) || needs('ci-browser'))('in a real browser: a folded part names its MCP steps by server and tool; the step under way in a chat with no header leaves the name column as its rows need it', async () => {
  const p = await openPage();
  try {
    const mcp = (key, label, arg, at) => ({ key, rail: true, type: 'tool', label, arg, view: { kind: 'mcp', lines: 1, content: 'ok', ms: 3 }, at, ms: 3 });
    const bash = (key, at) => ({ key, rail: true, type: 'tool', label: 'Bash', arg: 'echo ' + key, view: { kind: 'bash', code: 0, lines: ['ok'] }, error: false, at, ms: 20 });
    const said = (key, text, at) => ({ key, rail: true, type: 'text', text, at });
    const steps = [
      { key: 'u1', type: 'user', text: 'what do the chats say about usage?', cards: [] },
      mcp('m1', 'hearth · search_chats', 'query: usage', t0 + 1000), mcp('m2', 'hearth · search_chats', 'query: meter', t0 + 1100), mcp('m3', 'hearth · hearth_source', 'query: usage', t0 + 1200),
      { key: 'k1', rail: true, type: 'thinking', text: 'Two chats and the source.', secs: 1, tokens: 5, at: t0 + 1300 },
      said('t1', 'One.', t0 + 2000), bash('b1', t0 + 2100), said('t2', 'Two.', t0 + 3000), bash('b2', t0 + 3100), said('t3', 'Three.', t0 + 4000), bash('b3', t0 + 4100), said('t4', 'Four.', t0 + 5000), bash('b4', t0 + 5100),
      said('a1', 'They say the meter counts per conversation.', t0 + 6000),
      { key: 'd1', rail: true, type: 'done', reason: 'done', past: 'Worked', secs: 6, at: Date.now(), steps: 8, calls: 7 },
    ];
    await p.say({ ...base, ...turnState(steps, false) });
    await Bun.sleep(300);
    const heads = await p.js(`[...document.querySelectorAll('#items > .ch7 .hd7:not(.none) .ti')].map((e) => e.textContent)`);
    expect(heads).toContain('hearth search chats ×2 · hearth source · 1 thought');
    // working, in a page with no header that says the step under way (hearth's staff and phone chat): its row has a long verb
    await p.js(`window.liveBarOn = () => false`);
    const going = [steps[0], bash('b9', t0 + 1000)];
    await p.say({ ...base, ...turnState(going, true), live: { phase: 'working', turnStart: t0, stepStart: Date.now() - 2000, tokens: 3, running: { label: 'hearth-factory-staging-eu · list_deploys_since', arg: 'since: today' } } });
    await Bun.sleep(400);
    const live = await p.js(`(() => { const part = document.querySelector('#items > .ch7.live'); if (!part) return null; const v = part.querySelector('.l7.live > .nm'), n = part.querySelector('.l7:not(.live) > .nm'); return { verb: v?.textContent ?? null, name: n?.textContent ?? null, w: n?.clientWidth ?? null }; })()`);
    expect(live?.verb ?? '').toMatch(/hearth-factory-staging-eu|Running|Working/);
    expect(live.name).toBe('Ran');
    expect(live.w).toBe(76);
    expect(p.errors).toEqual([]);
  } finally { await p.close(); }
}, 60_000);
