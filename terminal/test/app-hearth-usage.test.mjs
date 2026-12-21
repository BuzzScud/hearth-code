// What is left on your hearth account, in the real window (21 Dec 2026, the owner: "display the customer usage somewhere on hearth
// code when they use it, or they type /usage"), on a stand-in for hearth's address for customers: in the footer from the start, on
// after each answer, /usage with where the month went, and when the tokens run out the reply ends at once with hearth's words and
// asks what next, the work kept.
import { test, expect } from 'bun:test';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { runInPty } from './pty.mjs';
import { T, setup, quit, ON_REMOTE } from './app-setup.mjs';

const KEYS = { HEARTH_CODE_REMOTE_KEYSTORE: 'file', HEARTH_CODE_REMOTE_KEY: 'hc_test-key-0123456789abcdefghijklmnopqrstuvwxyz0123', ANTHROPIC_API_KEY: '' };
const lines = (text) => text.split('\n').map((l) => l.trimEnd());
const footer = (text) => lines(text).filter((l) => l.trim() && !l.startsWith('╰')).at(-1);

// hearth's /api/v1 for a customer's key: the model list, answers that each cost `cost` tokens, and the account's month. A tool
// call first when told to (write a file), so a reply can run out part-way.
async function customers({ tokens = 250_000, used = 24_000, cost = 12_000, write = null, resetAt = new Date(2027, 0, 1, 12).getTime(), old = false } = {}) {
  const at = { used, seen: [], looks: 0 };
  const s = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    const json = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (!req.headers.authorization?.startsWith('Bearer hc_')) return json(401, { error: { message: "That API key isn't right.", type: 'hearth', code: 'key' } });
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/api/v1/models') return json(200, { object: 'list', data: [{ id: 'hearth', object: 'model', owned_by: 'hearth' }] });
    if (u.pathname === '/api/v1/usage' && !old) {
      at.looks++;
      const left = Math.max(0, tokens - at.used);
      return json(200, { object: 'usage', limited: true, plan: 'Free', used: at.used, tokens, left, stopped: !left, why: left ? null : 'You’ve used this month’s 250,000 free tokens.', resetAt, endsAt: null, renews: true, url: 'https://customers.example/usage',
        ...(u.searchParams.get('by') === '1' ? { by: { code: at.used - 12_000, chats: 12_000, other: 0, today: 9000 } } : {}) });
    }
    if (u.pathname === '/api/v1/chat/completions') {
      const body = JSON.parse(b || '{}');
      at.seen.push({ agent: req.headers['user-agent'], body });
      if (at.used >= tokens) return json(429, { error: { message: 'You’ve used this month’s 250,000 free tokens. Choose a plan in Usage and plan to keep going now, or they start again on 1 Jan.', type: 'hearth', code: 'month' } });
      at.used += cost;
      const main = (body.tools ?? []).length > 0;
      const tool = write && main && !body.messages.some((m) => m.tool_call_id === 'c1'); // (the app's own opening read is a tool message too)
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (j) => res.write(`data: ${JSON.stringify({ model: 'hearth', ...j })}\n\n`);
      if (tool) send({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'Write', arguments: JSON.stringify(write) } }] }, finish_reason: 'tool_calls' }] });
      else send({ choices: [{ delta: { content: main ? 'Hello from hearth.' : 'ok' }, finish_reason: 'stop' }] });
      send({ choices: [], usage: { prompt_tokens: cost - 10, completion_tokens: 10 } });
      return res.end('data: [DONE]\n\n');
    }
    return json(404, { error: 'not found' });
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { ...at, get used() { return at.used; }, seen: at.seen, get looks() { return at.looks; }, url: `http://127.0.0.1:${s.address().port}/api/v1`, close: () => new Promise((d) => { s.closeAllConnections?.(); s.close(d); }) };
}
function onHearth(base, url) {
  const r0 = { source: 'hearth', address: url, port: null, connect: 'http', kind: 'openai', model: 'hearth', context: 65536, key: true, keyEnd: '0123', keyId: 'hearth' };
  writeFileSync(join(base, 'home', 'settings.json'), JSON.stringify({ remote: { ...r0, use: true }, remotes: { hearth: r0 }, hearthTools: 'never' }));
}

test('the corner says what is left from the start and after an answer; /usage says where the month went; r asks again, esc closes', async () => {
  const { cwd, env, base } = setup();
  const h = await customers();
  onHearth(base, h.url);
  const r = await runInPty({ cwd, env: { ...env, ...KEYS, TZ: 'UTC' }, args: ['--no-flows'], cols: 132, rows: 44, timeoutMs: 90_000, steps: [
    { wait: ON_REMOTE, ms: 25_000 }, { wait: /Free · \d+K left/, ms: 10_000 }, { sleep: 300 }, { snapshot: 'start' },
    { type: 'hello' }, { key: 'enter' }, { wait: 'Hello from hearth.', ms: 20_000 }, { sleep: 2500 }, { snapshot: 'after' },
    { type: '/us' }, { sleep: 400 }, { snapshot: 'menu' },
    { key: 'enter' }, { wait: 'hearth code   ', ms: 10_000 }, { sleep: 300 }, { snapshot: 'card' },
    { type: 'r' }, { sleep: 800 }, { snapshot: 'again' },
    { key: 'esc' }, { waitGone: 'Your hearth usage' }, { sleep: 300 }, { snapshot: 'closed' },
    ...quit,
  ] });
  await h.close();
  expect(footer(r.snapshots.start)).toMatch(/● hearth · Free · 226K left( · .+)? │$/);
  // each request says it is hearth code, and the corner follows what hearth counted
  expect(new Set(h.seen.map((s) => s.agent))).toEqual(new Set(['hearth-code/0.1.0']));
  const left = `${Math.round((250_000 - h.used) / 1000)}K left`;
  expect(footer(r.snapshots.after)).toContain(`Free · ${left}`);
  expect(r.snapshots.menu).toMatch(/\/usage/);
  const card = lines(r.snapshots.card);
  const top = card.findIndex((l) => l.startsWith('╭─ Your hearth usage · Free '));
  expect(top).toBeGreaterThan(-1);
  expect(card[top].endsWith(' p plans · r refresh · esc ─╮')).toBe(true);
  const bottom = card.findIndex((l, i) => i > top && l.startsWith('╰'));
  expect(card.slice(top, bottom + 1).every((l) => l.length === 132)).toBe(true);
  const text = card.slice(top, bottom).join('\n');
  expect(text).toMatch(/━+ {2}\d+(\.\d)?% used/);
  expect(text).toMatch(/\d+K of 250K tokens this month · starts again 1 Jan/);
  expect(text).toMatch(/hearth code {3}\d+K[\s\S]+Chats {9}12K[\s\S]+Today {9}9K[\s\S]+More tokens: customers\.example\/usage/);
  expect(text).not.toContain('Other apps');
  expect(r.snapshots.again).toContain('Your hearth usage · Free');
  expect(r.snapshots.closed).not.toContain('Your hearth usage');
  expect(footer(r.snapshots.closed)).toContain(`Free · ${left}`);
}, T * 2);

test('the tokens run out part-way: the reply ends at once in hearth\'s words, the file stays, and it asks: a plan, or wait', async () => {
  const { cwd, env, base } = setup();
  // One step's worth left: it writes a file, and the next step is turned away.
  const h = await customers({ used: 245_000, write: { path: 'notes.txt', content: 'kept\n' } });
  onHearth(base, h.url);
  // A stand-in for the Mac's open: it writes down the page it was given.
  const bin = join(base, 'bin'), opened = join(base, 'opened.txt');
  mkdirSync(bin);
  writeFileSync(join(bin, 'open'), `#!/bin/sh\necho "$1" >> '${opened}'\n`);
  chmodSync(join(bin, 'open'), 0o755);
  const t0 = Date.now();
  const r = await runInPty({ cwd, env: { ...env, ...KEYS, TZ: 'UTC', PATH: `${bin}:${process.env.PATH}` }, args: ['--no-flows', '--mode', 'bypass'], cols: 132, rows: 44, timeoutMs: 90_000, steps: [
    { wait: ON_REMOTE, ms: 25_000 }, { wait: /Free · 5K left/, ms: 10_000 }, { sleep: 300 }, { snapshot: 'low' },
    { type: 'write notes.txt with the word kept' }, { key: 'enter' }, { wait: '1. Choose a plan', ms: 30_000 }, { sleep: 400 }, { snapshot: 'out' },
    { key: 'enter' }, { wait: 'in your browser', ms: 5000 }, { sleep: 1800 }, { snapshot: 'opened' },
    ...quit,
  ] });
  await h.close();
  expect(footer(r.snapshots.low)).toContain('Free · 5K left · starts again 1 Jan');
  const out = r.snapshots.out.replace(/\s+/g, ' ');
  expect(out).toContain('You’ve used this month’s 250,000 free tokens.');
  expect(out).toContain('Stopped: no hearth tokens left');
  expect(out).toContain('No tokens left on Free. Your changes so far are saved in your files.');
  expect(out).toMatch(/1\. Choose a plan .*2\. Wait/);
  expect(out).not.toMatch(/stayed busy|busy/i);
  expect(readFileSync(join(cwd, 'notes.txt'), 'utf8')).toBe('kept\n');
  expect(footer(r.snapshots.opened)).toContain('Free · 0 left');
  expect(existsSync(opened) && readFileSync(opened, 'utf8').trim()).toBe('https://customers.example/usage');
  expect(Date.now() - t0).toBeLessThan(60_000);
}, T * 2);

test('a hearth from before this: no corner, and /usage says so in one line', async () => {
  const { cwd, env, base } = setup();
  const h = await customers({ old: true });
  onHearth(base, h.url);
  const r = await runInPty({ cwd, env: { ...env, ...KEYS, TZ: 'UTC' }, args: ['--no-flows'], cols: 132, rows: 44, timeoutMs: 60_000, steps: [
    { wait: ON_REMOTE, ms: 25_000 }, { sleep: 1200 }, { snapshot: 'start' },
    { type: '/usage' }, { key: 'enter' }, { wait: 'does not say what is left yet', ms: 10_000 }, { sleep: 300 }, { snapshot: 'said' },
    ...quit,
  ] });
  await h.close();
  expect(footer(r.snapshots.start)).not.toMatch(/ left/);
  expect(r.snapshots.said).not.toContain('Your hearth usage');
}, T * 2);
