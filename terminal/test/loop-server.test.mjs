// A loop's own Server (24 Dec 2026, the owner on a loop's Live controls: "can we add a menu option to change servers here?"; their
// picks: when the server picked is busy or off, "Use Auto, and say so"; loops only). hearth's door reads a model named with a server
// (hearth-4.0@neptune) and a list of choices, first choice first, giving a job the first that is free: so a loop's steps ask for
// "hearth-4.0@neptune,hearth-4.0". A preference, never a hold. The menu lists the servers that answered this model on this Mac
// lately (the door names the server with each answer): nothing is asked of the door for it.
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = join(mkdtempSync(join(tmpdir(), 'hearth-code-server-')), 'home');
process.env.HEARTH_CODE_HOME = home;
const { withServer } = await import('../src/agent/client.mjs');
const { serversSeen, serverName, isServerId } = await import('../src/agent/activity.mjs');
const { Agent } = await import('../src/agent/agent.mjs');
const L = await import('../src/app/loops.mjs');
const W = await import('../src/app/loops-words.mjs');
const { cardsOf } = await import('../src/window/bridge-loops.mjs');
const { MODELS, DEFAULT_MODEL, setEndpoint, dropEndpoint, endpointOf } = await import('../../models/index.mjs');

test('a model asked for on one server first, then anywhere: one plain name and a server as the door writes it; anything else is left alone', () => {
  expect(withServer('hearth-4.0', 'neptune')).toBe('hearth-4.0@neptune,hearth-4.0');
  expect(withServer('hearth-4.0', 'Poseidon-Seats')).toBe('hearth-4.0@poseidon-seats,hearth-4.0');
  // no server, a list of sizes (a helper's job), a run held on one server already, and what is no server's id
  for (const [m, s] of [['hearth-4.0', null], ['hearth-4.0', ''], ['hearth-2b,hearth-4b,hearth', 'neptune'], ['hearth@poseidon-seats', 'neptune'], ['hearth-4.0', 'nep tune'], ['hearth-4.0', 'neptune,hearth-9b'], ['hearth-4.0', 'a@b'], ['', 'neptune']]) expect([m, s, withServer(m, s)]).toEqual([m, s, m]);
  expect([isServerId('mini-2'), isServerId('Neptune'), isServerId('a b'), isServerId(''), serverName('poseidon-seats'), serverName('mini-2')]).toEqual([true, false, false, false, 'Poseidon seats', 'Mini 2']);
});

test('the servers on the menu: the ones that answered this model\'s own steps on this Mac, the newest first', () => {
  const file = join(home, 'requests.jsonl');
  mkdirSync(home, { recursive: true });
  const row = (at, model, door, who = 'conversation') => JSON.stringify({ at, model, served: 'qwen4:35b-a3b', ...(door ? { door } : {}), who });
  writeFileSync(file, [
    row('2026-12-24T01:00:00Z', 'hearth-4.0', 'oceanus'), row('2026-12-24T02:00:00Z', 'hearth-4.0', 'neptune'), row('2026-12-24T09:00:00Z', 'hearth-4.0', 'pontus'),
    row('2026-12-24T09:30:00Z', 'hearth-4.0', 'mini-2'), row('2026-12-24T09:40:00Z', 'hearth-4.0', 'neptune'),
    row('2026-12-24T09:50:00Z', 'hearth-9b', 'triton-seats', 'a side job'), row('2026-12-24T09:55:00Z', 'hearth-9b', 'triton-seats'), // another model, and a side job
    row('2026-12-24T09:56:00Z', 'hearth-4.0', null), row('2026-12-24T09:57:00Z', 'hearth-4.0', 'not a server!'), 'not json', '',
  ].join('\n'));
  expect(serversSeen({ file, model: 'hearth-4.0 · employee.hearth.monster', fresh: true })).toEqual([{ id: 'neptune', name: 'Neptune', at: '2026-12-24T09:40:00Z' }, { id: 'mini-2', name: 'Mini 2', at: '2026-12-24T09:30:00Z' }, { id: 'pontus', name: 'Pontus', at: '2026-12-24T09:00:00Z' }, { id: 'oceanus', name: 'Oceanus', at: '2026-12-24T01:00:00Z' }]);
  expect(serversSeen({ file, fresh: true }).map((s) => s.id)).toEqual(['triton-seats', 'neptune', 'mini-2', 'pontus', 'oceanus']);
  expect(serversSeen({ file: join(home, 'none.jsonl'), model: 'hearth-4.0', fresh: true })).toEqual([]);
});

// The engine on a clock of the test's own, as loops-never.test.mjs has it.
function world() {
  const w = { t: Date.UTC(2026, 11, 24, 8), runs: [] };
  w.m = new L.Loops({
    home: join(home, `w${Math.random().toString(36).slice(2)}`), pid: 93000 + Math.floor(Math.random() * 900), folder: home, name: 'desk', now: () => w.t,
    status: () => ({ on: true, name: 'hearth-4.0 · employee.hearth.monster', where: 'its service', limit: 3, mode: 'auto', servers: [{ id: 'neptune', name: 'Neptune', at: 'x' }, { id: 'mini-2', name: 'Mini 2', at: 'y' }] }),
    start: (spec) => { const h = { spec, sent: [] }; w.runs.push(h); return { on() {}, send: (x) => h.sent.push(x), kill() {} }; },
  });
  w.go = (ms) => { w.t += ms; w.m.tick(); };
  w.add = (f = {}) => { const r = L.rulesOf({ name: 'Network watch', mode: 'auto', message: 'watch the network', every: '10m', ...f }); expect(r.error).toBeUndefined(); return w.m.add(r.rules); };
  return w;
}

test('a loop keeps its Server, gives it to each run, takes a new one live, and Auto is none at all', () => {
  const w = world(), l = w.add({ server: 'neptune' }), plain = w.add({ name: 'Other' });
  expect([l.server, plain.server]).toEqual(['neptune', null]);
  w.go(2000);
  const run = w.runs.find((r) => r.spec.server), other = w.runs.find((r) => !r.spec.server);
  expect([run.spec.server, 'server' in other.spec ? other.spec.server : null]).toEqual(['neptune', null]);
  // the live control: from the run's next step; Auto takes it off; what is no server's name is refused
  expect(w.m.set(l.id, 'server', 'mini-2')).toEqual({ text: 'Network watch: asks for Mini 2 first, and takes any server when it is not free, from its next step' });
  expect(w.m.set(l.id, 'server', 'auto')).toEqual({ text: 'Network watch: takes whichever server is free (Auto), from its next step' });
  expect(run.sent).toEqual([{ t: 'set', server: 'mini-2' }, { t: 'set', server: null }]);
  expect(l.server).toBe(null);
  expect(w.m.set(l.id, 'server', 'not a server!')).toEqual({ error: 'That is not one of its choices' });
  w.m.set(l.id, 'server', 'neptune');
  // as the form and a loop's file say it, there and back
  expect(W.fieldsOf({ ...l, never: true })).toMatchObject({ server: 'neptune' });
  expect(W.fieldsOf({ ...plain, never: true })).toMatchObject({ server: 'auto' });
  for (const [said, is] of [['neptune', 'neptune'], ['Poseidon-Seats', 'poseidon-seats'], ['auto', null], ['Auto (fastest)', null], ['', null], ['as the window', null]]) expect([said, W.readOwn('server', said)]).toEqual([said, is]);
  expect(L.rulesOf({ message: 'x', every: '10m', server: 'two words' }).error).toContain('Server');
  // the page: the loop's own pick, and the servers to pick from
  const cards = cardsOf(w.m.snapshot().loops, w.m.snapshot().model);
  expect(cards.map((c) => [c.name, c.own.server])).toEqual([['Network watch', 'neptune'], ['Other', null]]);
  expect(cards[0].model.servers).toEqual([{ id: 'neptune', name: 'Neptune' }, { id: 'mini-2', name: 'Mini 2' }]);
});

// A pretend hearth door: it says which server answered (x-hearth-door), as hearth's does. answers: the server of each reply in turn.
async function fakeDoor(answers) {
  const seen = [];
  let n = 0;
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch {}
    if (req.url !== '/api/chat') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(req.url === '/api/version' ? { version: '0.40.0' } : {})); return; }
    const side = req.headers['x-hearth-job'] === 'side';
    seen.push({ model: body.model, side });
    const door = side ? 'triton-seats' : answers[Math.min(n++, answers.length - 1)];
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'x-hearth-model': 'qwen4:35b-a3b', 'x-hearth-door': door });
    res.write(`${JSON.stringify({ model: body.model, message: { role: 'assistant', content: 'All clear.' }, done: false })}\n`);
    res.end(`${JSON.stringify({ model: body.model, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 10, prompt_eval_duration: 1e6, eval_count: 5, eval_duration: 1e6 })}\n`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => new Promise((r) => server.close(r)) };
}

test('its steps ask for the server first and anywhere after; another server answering is said once, and so is the way back', async () => {
  const door = await fakeDoor(['neptune', 'mini-2', 'mini-2', 'neptune', 'pontus']);
  const dir = mkdtempSync(join(tmpdir(), 'hearth-code-server-run-'));
  try {
    setEndpoint(door.url, { remote: true, kind: 'openai', ollama: true, hearth: true, hearthSizes: [], thinks: true, tools: true, model: 'hearth-4.0', numCtx: 131072, free: true });
    const a = new Agent({ url: door.url, model: { ...MODELS[DEFAULT_MODEL], remote: { model: 'hearth-4.0' } }, cwd: dir, system: 'x', memory: false, flows: false, mode: 'bypass', way: 'model', hooks: [], thinking: false, ctx: 131072, subagents: false });
    const notes = [];
    a.on('note', (e) => { if (e.server) notes.push(e.text); });
    // Auto, as before: the plain name
    await a.send('hello there, is anything new?');
    expect(door.seen.filter((x) => !x.side).map((x) => x.model)).toEqual(['hearth-4.0']);
    expect(a.setServer('neptune')).toBe(true);
    expect(endpointOf(door.url).prefer).toBe('neptune');
    for (const q of ['and now?', 'and again?', 'once more?', 'the last one?']) await a.send(q);
    const main = door.seen.filter((x) => !x.side).map((x) => x.model);
    expect(main.slice(1)).toEqual(Array(4).fill('hearth-4.0@neptune,hearth-4.0'));
    // answered by mini-2 twice (said once), by neptune again (said), then by pontus (said)
    expect(notes).toEqual(['Neptune was not free: this step ran on Mini 2 (Auto).', 'Back on Neptune.', 'Neptune was not free: this step ran on Pontus (Auto).']);
    // a side job is never given the server
    expect(door.seen.filter((x) => x.side).every((x) => !String(x.model).includes('@'))).toBe(true);
    // Auto again: the plain name, and nothing more is said
    a.setServer(null);
    expect('prefer' in endpointOf(door.url)).toBe(false);
    await a.send('and on Auto?');
    expect(door.seen.filter((x) => !x.side).at(-1).model).toBe('hearth-4.0');
    expect(notes).toHaveLength(3);
    expect(a.setServer('not a server!')).toBe(true); // no server's id: Auto
    expect(a.server).toBe(null);
  } finally { dropEndpoint?.(door.url); await door.close(); }
  // off hearth there is no server to ask for
  const other = 'http://127.0.0.1:9/not-hearth';
  try { setEndpoint(other, { remote: true, kind: 'openai', ollama: true, hearth: false, model: 'qwen', numCtx: 4096 }); const b = new Agent({ url: other, model: { ...MODELS[DEFAULT_MODEL], remote: { model: 'qwen' } }, cwd: dir, system: 'x', memory: false, flows: false, mode: 'bypass', way: 'model', hooks: [], thinking: false, ctx: 4096 }); expect([b.setServer('neptune'), endpointOf(other).prefer]).toEqual([false, undefined]); } finally { dropEndpoint?.(other); }
});
