// Waiting and watching (tools/watch.mjs, 19 Dec 2026, the owner: "can we add monitoring tools to agentic coder? if it
// needs to wait for tests, or websockets, etc"): WaitFor holds a step until something is so, Monitor watches in the
// background and its matches are news for the model. The waits run for real here: a job, a port, an address, a
// WebSocket, a file, a process; and a monitor's news wakes an agent after its reply.
import { test, expect } from 'bun:test';
import net from 'node:net';
import { mkdtempSync, writeFileSync, appendFileSync, rmSync, realpathSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
const { waitFor, waitKind, patternOf, testCounts, countsLine, Monitors, monitorTool, watchNeeds, localHost } = await import('../src/tools/watch.mjs');
const { Jobs } = await import('../src/tools/jobs.mjs');
const { decide } = await import('../src/agent/permissions.mjs');
const { Agent } = await import('../src/agent/agent.mjs');
const { systemPrompt } = await import('../src/agent/prompt.mjs');
const { MODELS, DEFAULT_MODEL } = await import('../../models/index.mjs');
const { startFakeServer } = await import('./fake-server.mjs');

const dir = () => realpathSync(mkdtempSync(join(tmpdir(), 'hearth-code-watch-')));
const until = async (ok, ms = 8000) => { const t0 = Date.now(); while (!ok() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 25)); return ok(); };
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

test('a pattern as the model writes it, and a test run\'s counts from what it printed', () => {
  expect(patternOf('')).toBe(null);
  expect(patternOf('ready').test('Server READY on 3000')).toBe(true);
  expect(patternOf('/^done$/').test('done')).toBe(true);
  expect(patternOf('/^done$/').test('not done')).toBe(false);
  expect(patternOf('a(b').test('xa(by')).toBe(true); // does not compile: taken letter for letter
  expect(testCounts('...\n 12 pass\n 1 fail\n 34 expect() calls\nRan 13 tests across 2 files.')).toEqual({ passed: 12, failed: 1 });
  expect(testCounts('Tests:       1 failed, 2 skipped, 12 passed, 15 total')).toEqual({ failed: 1, skipped: 2, passed: 12 });
  expect(testCounts('====== 3 passed, 1 failed in 0.21s ======')).toEqual({ passed: 3, failed: 1 });
  expect(testCounts('# tests 5\n# pass 4\n# fail 1')).toEqual({ passed: 4, failed: 1 });
  expect(testCounts('  12 passing (30ms)\n  1 failing')).toEqual({ passed: 12, failed: 1 });
  expect(testCounts('test result: ok. 12 passed; 0 failed; 1 ignored')).toEqual({ passed: 12, failed: 0, skipped: 1 });
  expect(testCounts('compiled in 3 s')).toBe(null);
  expect(countsLine({ passed: 3, failed: 0 })).toBe('3 passed, 0 failed');
  expect(waitKind({ for: 'ws' })).toBe('websocket');
  expect(waitKind({ url: 'ws://x' })).toBe('websocket');
  expect(waitKind({ job: 'job1' })).toBe('job');
  expect(waitKind({ port: 3000 })).toBe('port');
  expect(waitKind({})).toBe(null);
});

test('WaitFor a job: a line it prints, or its end with its test counts; a pattern it never prints is said', async () => {
  const jobs = new Jobs({ firstMs: 50 });
  const d = dir();
  const { job } = await jobs.start("sleep 0.3; echo 'Server ready on 3000'; sleep 0.3; echo ' 5 pass'; echo ' 1 fail'; exit 1", { cwd: d, sandbox: false });
  const ready = await waitFor({ for: 'job', job: job.id, pattern: 'ready on' }, { cwd: d, jobs });
  expect(ready.text).toMatch(/^\(Waited \d+ s: job1 printed a line that matches\.\)\nServer ready on 3000/);
  const end = await waitFor({ for: 'job', job: 'job1' }, { cwd: d, jobs });
  expect(end.text).toMatch(/^\(Waited \d+ s: it ended\.\) job1 ended, exit code 1, after \d+ s\. Tests: 5 passed, 1 failed\./);
  expect(end.error).toBeUndefined();
  const never = await waitFor({ for: 'job', job: 'job1', pattern: 'listening' }, { cwd: d, jobs });
  expect(never.text).toContain('it ended without a line that matches listening');
  // fresh: only what it prints from now on counts (its old "ready" does not).
  const { job: two } = await jobs.start("echo ready; sleep 0.4; echo 'ready again'", { cwd: d, sandbox: false });
  await until(() => two.out.includes('ready'));
  const fresh = await waitFor({ for: 'job', job: two.id, pattern: 'ready', fresh: true }, { cwd: d, jobs });
  expect(fresh.text).toContain('ready again');
  const none = await waitFor({ for: 'job', job: 'job9' }, { cwd: d, jobs });
  expect(none.error).toBe(true);
  expect(none.text).toContain('There is no background job "job9"');
  rmSync(d, { recursive: true, force: true });
});

test('WaitFor ends early when the user writes, on esc, and at its time, saying which', async () => {
  const jobs = new Jobs({ firstMs: 50 });
  const d = dir();
  const { job } = await jobs.start('sleep 5', { cwd: d, sandbox: false });
  const heard = new AbortController();
  setTimeout(() => heard.abort(), 300);
  const t0 = Date.now();
  const r = await waitFor({ for: 'job', job: job.id, timeout: 30 }, { cwd: d, jobs, heard: heard.signal });
  expect(Date.now() - t0).toBeLessThan(3000);
  expect(r.text).toContain('the user sent a message, which comes with this result; answer it first');
  const timed = await waitFor({ for: 'job', job: job.id, timeout: 1 }, { cwd: d, jobs });
  expect(timed.text).toMatch(/1 s are up\.\) job1 · running/);
  jobs.stopAll({ now: true });
  rmSync(d, { recursive: true, force: true });
});

test('WaitFor a port: until something listens, and until it closes; a machine by name is asked for its address', async () => {
  const port = await freePort();
  const server = net.createServer((s) => s.end());
  setTimeout(() => server.listen(port, '127.0.0.1'), 400);
  const open = await waitFor({ for: 'port', port, timeout: 10 }, { cwd: tmpdir() });
  expect(open.text).toMatch(new RegExp(`localhost:${port} is open`));
  setTimeout(() => server.close(), 300);
  const closed = await waitFor({ for: 'port', port, closed: true, timeout: 10 }, { cwd: tmpdir() });
  expect(closed.text).toContain('is closed: nothing listens there now');
  const asked = [];
  const none = await waitFor({ for: 'port', port, host: 'm2', timeout: 1 }, { cwd: tmpdir(), resolveHost: async (h) => { asked.push(h); return '127.0.0.1'; } });
  expect(asked).toEqual(['m2']);
  expect(none.text).toContain(`m2:${port} is still closed`);
  expect((await waitFor({ for: 'port', port: 0 }, {})).error).toBe(true);
});

test('WaitFor an address: the status wanted and the words on its page; one that never answers is said', async () => {
  let n = 0;
  const server = Bun.serve({ port: 0, fetch: () => (++n < 3 ? new Response('starting', { status: 503 }) : new Response('<h1>Dashboard ready</h1>', { status: 200 })) });
  try {
    const url = `http://127.0.0.1:${server.port}/`;
    const r = await waitFor({ for: 'url', url, pattern: 'dashboard ready', timeout: 15 }, { cwd: tmpdir() });
    expect(r.text).toMatch(/answers, status 200, and its page matches dashboard ready/);
    expect(n).toBeGreaterThanOrEqual(3);
    const want = await waitFor({ for: 'url', url, status: 404, timeout: 1 }, { cwd: tmpdir() });
    expect(want.text).toContain('status 200 (waiting for 404)');
  } finally { server.stop(true); }
  const port = await freePort();
  const gone = await waitFor({ for: 'url', url: `http://127.0.0.1:${port}/`, timeout: 1 }, { cwd: tmpdir() });
  expect(gone.text).toContain('nothing answers there');
});

test('WaitFor a WebSocket: it connects; a message that matches, after one sent to it; one that is not up yet is tried again', async () => {
  const port = await freePort();
  const got = [];
  let server = null;
  setTimeout(() => {
    server = Bun.serve({
      port,
      fetch(req, s) { return s.upgrade(req) ? undefined : new Response('no', { status: 400 }); },
      websocket: {
        open(ws) { ws.send('hello'); },
        message(ws, m) { got.push(String(m)); ws.send('building…'); setTimeout(() => ws.send(JSON.stringify({ type: 'build', status: 'done' })), 150); },
      },
    });
  }, 600);
  try {
    const open = await waitFor({ for: 'websocket', url: `ws://127.0.0.1:${port}/`, timeout: 10 }, { cwd: tmpdir() });
    expect(open.text).toMatch(/took the connection/);
    const r = await waitFor({ for: 'websocket', url: `ws://127.0.0.1:${port}/`, pattern: '"status":"done"', send: 'build please', timeout: 10 }, { cwd: tmpdir() });
    expect(r.text).toContain('sent a message that matches');
    expect(r.text).toContain('{"type":"build","status":"done"}');
    expect(r.text).toContain('building…'); // the messages before it
    expect(got).toContain('build please');
  } finally { server?.stop(true); }
});

test('WaitFor a file: it appears, holds a line, changes, is gone; one outside the project is refused (but in Bypass)', async () => {
  const d = dir();
  const f = join(d, 'out.log');
  setTimeout(() => writeFileSync(f, 'starting\n'), 200);
  expect((await waitFor({ for: 'file', path: 'out.log', timeout: 5 }, { cwd: d })).text).toMatch(/out\.log is there, 9 bytes/);
  setTimeout(() => appendFileSync(f, 'compiled OK\n'), 200);
  const line = await waitFor({ for: 'file', path: 'out.log', pattern: 'compiled', timeout: 5 }, { cwd: d });
  expect(line.text).toContain('has a line that matches.)\ncompiled OK');
  setTimeout(() => appendFileSync(f, 'more\n'), 200);
  expect((await waitFor({ for: 'file', path: 'out.log', changed: true, timeout: 5 }, { cwd: d })).text).toContain('out.log changed');
  setTimeout(() => rmSync(f), 200);
  expect((await waitFor({ for: 'file', path: 'out.log', gone: true, timeout: 5 }, { cwd: d })).text).toContain('out.log is gone');
  const away = await waitFor({ for: 'file', path: '/etc/hosts', timeout: 1 }, { cwd: d });
  expect(away.error).toBe(true);
  expect((await waitFor({ for: 'file', path: '/etc/hosts', timeout: 1 }, { cwd: d, bypass: true })).text).toContain('/etc/hosts is there');
  rmSync(d, { recursive: true, force: true });
});

test('WaitFor a process: until it ends', async () => {
  const child = spawn('sleep', ['0.5']);
  const r = await waitFor({ for: 'process', pid: child.pid, timeout: 10 }, { cwd: tmpdir() });
  expect(r.text).toContain(`process ${child.pid} ended`);
  expect((await waitFor({ for: 'process', pid: 1.5 }, {})).error).toBe(true);
});

test('a monitor of a job: the lines that match come in batches; it ends with its job, and that end is news too', async () => {
  const jobs = new Jobs({ firstMs: 50 });
  const d = dir();
  const news = [];
  const monitors = new Monitors({ onNews: (m, lines, end) => news.push({ id: m.id, lines, end }), flushMs: 150, pollMs: 50 });
  const { job } = await jobs.start("for i in 1 2 3; do echo \"step $i\"; echo \"ERROR in step $i\"; sleep 0.2; done", { cwd: d, sandbox: false });
  const r = await monitorTool({ action: 'start', source: 'job', job: job.id, pattern: 'error', from: 'start' }, { cwd: d, jobs, monitors });
  expect(r.text).toMatch(/^Watching: mon1 watches job1 \(.+\) for error\. Each line that matches comes to you as news/);
  expect(await until(() => news.some((n) => n.end))).toBe(true);
  const lines = news.flatMap((n) => n.lines);
  expect(lines).toEqual(['ERROR in step 1', 'ERROR in step 2', 'ERROR in step 3']);
  expect(news.at(-1).end).toBe('job1 ended, exit code 0');
  expect(monitors.line(monitors.get('mon1'))).toMatch(/^mon1 · ended after \d+ s \(job1 ended, exit code 0\) · job1 .+ · 3 matches$/);
  rmSync(d, { recursive: true, force: true });
});

test('a monitor of a log file, of an address (each change), and of a WebSocket; a stop is not news; four at most', async () => {
  const d = dir();
  const news = [];
  const monitors = new Monitors({ onNews: (m, lines, end) => news.push({ id: m.id, lines, end }), flushMs: 100, pollMs: 50 });
  writeFileSync(join(d, 'app.log'), 'old line\n');
  const f = await monitors.start({ source: 'file', path: 'app.log' }, { cwd: d });
  appendFileSync(join(d, 'app.log'), 'new one\nand ano');
  setTimeout(() => appendFileSync(join(d, 'app.log'), 'ther\n'), 150);
  expect(await until(() => news.filter((n) => n.id === 'mon1').flatMap((n) => n.lines).length === 2)).toBe(true);
  expect(news.filter((n) => n.id === 'mon1').flatMap((n) => n.lines)).toEqual(['new one', 'and another']); // not the old line; a line cut in two is one
  monitors.stop(f.monitor);
  let status = 503;
  const server = Bun.serve({ port: 0, fetch: () => new Response(status === 200 ? 'ok' : 'down', { status }) });
  const ws = Bun.serve({ port: 0, fetch(req, s) { return s.upgrade(req) ? undefined : new Response('no'); }, websocket: { open(c) { c.send('tick 1'); c.send('deploy finished'); } } });
  try {
    const u = await monitors.start({ source: 'url', url: `http://127.0.0.1:${server.port}/`, every: 2 }, { cwd: d });
    expect(await until(() => news.some((n) => n.id === 'mon2'))).toBe(true);
    status = 200;
    expect(await until(() => news.filter((n) => n.id === 'mon2').flatMap((n) => n.lines).length === 2, 6000)).toBe(true);
    const seen = news.filter((n) => n.id === 'mon2').flatMap((n) => n.lines);
    expect(seen[0]).toMatch(/status 503$/);
    expect(seen[1]).toMatch(/status 200 \(was: status 503\)$/);
    const w = await monitors.start({ source: 'websocket', url: `ws://127.0.0.1:${ws.port}/`, pattern: 'finished' }, { cwd: d });
    expect(await until(() => news.filter((n) => n.id === 'mon3').flatMap((n) => n.lines).some((l) => l === 'deploy finished'))).toBe(true);
    expect(news.filter((n) => n.id === 'mon3').flatMap((n) => n.lines).some((l) => l === 'tick 1')).toBe(false);
    await monitors.start({ source: 'file', path: 'app.log' }, { cwd: d });
    await monitors.start({ source: 'file', path: 'app.log' }, { cwd: d });
    expect((await monitors.start({ source: 'file', path: 'app.log' }, { cwd: d })).error).toContain('4 monitors are watching already');
    const before = news.length;
    const stopped = await monitorTool({ action: 'stop', id: 'all' }, { monitors });
    expect(stopped.text).toBe('Stopped 4 monitors.');
    appendFileSync(join(d, 'app.log'), 'after the stop\n');
    await new Promise((r) => setTimeout(r, 300));
    expect(news.length).toBe(before);
    expect(u.monitor.stoppedBy).toBe('model');
    expect(w.monitor.ended).toBeTruthy();
  } finally { monitors.stopAll(); server.stop(true); ws.stop(true); rmSync(d, { recursive: true, force: true }); }
});

test('a monitor ends by itself after its matches, and its time; what is left is sent with why', async () => {
  const d = dir();
  const news = [];
  const monitors = new Monitors({ onNews: (m, lines, end) => news.push({ lines, end }), flushMs: 100, pollMs: 50 });
  writeFileSync(join(d, 'a.log'), '');
  await monitors.start({ source: 'file', path: 'a.log', max: 2 }, { cwd: d });
  appendFileSync(join(d, 'a.log'), 'one\ntwo\nthree\n');
  expect(await until(() => news.some((n) => n.end))).toBe(true);
  expect(news.flatMap((n) => n.lines)).toEqual(['one', 'two']);
  expect(news.at(-1).end).toBe('2 matches, its most');
  const t = await monitors.start({ source: 'file', path: 'a.log' }, { cwd: d });
  t.monitor.until = Date.now(); // its 30 min are up
  expect(await until(() => news.filter((n) => n.end).length === 2, 3000)).toBe(true);
  expect(news.at(-1).end).toBe('its 30 min were up');
  rmSync(d, { recursive: true, force: true });
});

test('what they may reach: a job, this Mac, your network and your machines look freely; the internet asks as WebFetch does', () => {
  const ctx = (mode = 'ask', inside = true) => ({ mode, cwd: tmpdir(), inside, rules: {} });
  expect(localHost('localhost')).toBe(true);
  expect(localHost('server-1')).toBe(true);
  expect(localHost('server-1.tail1234.ts.net')).toBe(true);
  expect(localHost('100.106.190.75')).toBe(true);
  expect(localHost('192.168.1.154')).toBe(true);
  expect(localHost('example.com')).toBe(false);
  expect(localHost('8.8.8.8')).toBe(false);
  expect(watchNeeds('WaitFor', { for: 'websocket', url: 'wss://api.example.com/feed' })).toEqual({ site: 'api.example.com' });
  expect(watchNeeds('Monitor', { action: 'stop', id: 'mon1' })).toEqual({ local: true });
  for (const mode of ['ask', 'plan', 'auto', 'edits']) {
    expect(decide('WaitFor', { for: 'job', job: 'job1' }, ctx(mode)).decision).toBe('allow');
    expect(decide('WaitFor', { for: 'url', url: 'http://localhost:3000' }, ctx(mode)).decision).toBe('allow');
    expect(decide('Monitor', { action: 'start', source: 'websocket', url: 'ws://server-1:8080' }, ctx(mode)).decision).toBe('allow');
  }
  expect(decide('WaitFor', { for: 'url', url: 'https://example.com/' }, ctx('ask'))).toEqual({ decision: 'ask', rule: 'WebFetch(example.com)' });
  expect(decide('WaitFor', { for: 'url', url: 'https://example.com/' }, ctx('auto')).decision).toBe('check');
  expect(decide('WaitFor', { for: 'url', url: 'https://example.com/' }, { ...ctx('ask'), rules: { allow: ['WebFetch(example.com)'] } }).decision).toBe('allow');
  expect(decide('WaitFor', { for: 'url', url: 'https://example.com/' }, ctx('bypass')).decision).toBe('allow');
  expect(decide('WaitFor', { for: 'file', path: '/etc/hosts' }, ctx('ask', false)).decision).toBe('deny');
  expect(decide('WaitFor', { for: 'file', path: 'a.log' }, ctx('plan', true)).decision).toBe('allow');
  expect(decide('WaitFor', { for: 'url', url: 'not an address' }, ctx('ask')).decision).toBe('deny');
});

test('a monitor\'s matches after the reply wake the agent once, as a job\'s end does; a cleared conversation stops its monitors', async () => {
  const d = dir();
  writeFileSync(join(d, 'server.log'), '');
  const fake = await startFakeServer([
    { tool: { name: 'Monitor', args: { action: 'start', source: 'file', path: 'server.log', pattern: 'error' } } },
    { text: 'Watching the log.' },
  ]);
  const agent = new Agent({ url: fake.url, model: MODELS[DEFAULT_MODEL], cwd: d, system: systemPrompt({ cwd: d, git: 'test' }), thinking: false, ctx: 32768, mode: 'ask', flows: false, way: 'model', hooks: [], verify: false, ask: async () => ({ choice: 'yes' }) });
  agent.monitors.flushMs = 100;
  const waits = [];
  agent.on('jobs-waiting', (e) => waits.push(e));
  await agent.send('Watch server.log for errors.');
  expect(agent.monitors.running().length).toBe(1);
  appendFileSync(join(d, 'server.log'), 'GET / 200\nTypeError: x is undefined\n');
  expect(await until(() => waits.length >= 1)).toBe(true);
  const w = agent.jobWake();
  expect(w.shown).toBe('mon1 saw something');
  expect(w.text).toBe('(From hearth code, not the user: monitor mon1 (server.log for error) saw:\nTypeError: x is undefined)\nSomething you are monitoring happened after your last reply. Act on it if it needs you (Monitor with action stop ends a watch you no longer need); if nothing needs doing, say so in one line.');
  expect(agent.jobWake()).toBe(null); // told once
  agent.reset();
  expect(agent.monitors.running().length).toBe(0);
  appendFileSync(join(d, 'server.log'), 'another error\n');
  await new Promise((r) => setTimeout(r, 400));
  expect(agent.jobNews).toEqual([]);
  await fake.close();
  rmSync(d, { recursive: true, force: true });
});
