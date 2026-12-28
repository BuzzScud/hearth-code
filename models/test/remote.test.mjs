// A model on another machine (/remote, models/runtime/remote.mjs) and
// `hearth serve` (models/runtime/serve.mjs): the address, the key, the SSH
// tunnel, the check, and what the served model is started with. Fake servers
// and a fake ssh; the real Keychain is never touched (a key file in a temp home).
import { test, expect } from 'bun:test';
import { mkdtempSync, writeFileSync, statSync, readFileSync, chmodSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';

// A throwaway home before the models part is loaded (it reads HEARTH_CODE_HOME once): nothing here reaches the real ~/.hearth-code.
process.env.HEARTH_CODE_HOME ??= mkdtempSync(join(tmpdir(), 'hearth-code-remote-home-'));
process.env.HEARTH_CODE_REMOTE_KEYSTORE = 'file';
const { parseAddress, isPrivateHost, directUrl, remoteLabel, remoteProblem, remoteRisk, probe, pickRemoteModel, pickHearthModel, hearthModelsOf, connectRemote, endpointOf, authHeaders, remoteModel, GENERIC_REMOTE, validKey, keyEnd, serverArgs, HOME } = await import('../index.mjs');
test('the tests run in a throwaway home', () => { expect([join(homedir(), '.hearth-code'), join(homedir(), '.agentic-coder')]).not.toContain(HOME); });

// A stand-in remote: /health open, the rest behind `key` (as llama-server
// --api-key); /props and /v1/models say what it runs; a chat answers one word.
// seen: every request's path and key header. (The terminal's own fake server
// is not imported: this part reaches the terminal only through its index.)
function startFakeServer(_replies, { key = null, props = false } = {}) {
  const seen = [];
  const server = createServer(async (req, res) => {
    seen.push({ path: req.url, method: req.method, auth: req.headers.authorization ?? null });
    const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.url === '/health') return json(200, { status: 'ok' });
    if (key && req.headers.authorization !== `Bearer ${key}`) return json(401, { error: { message: 'Invalid API Key' } });
    if (props && req.url === '/props') return json(200, { default_generation_settings: { n_ctx: 32768 }, total_slots: 2, model_path: '/models/Qwen3.5-9B-MTP-UD-Q5_K_XL.gguf' });
    if (props && req.url === '/v1/models') return json(200, { object: 'list', data: [{ id: 'fake-model', context_length: 65536 }] });
    for await (const _ of req) { /* the body is not needed */ }
    return json(200, { choices: [{ message: { content: 'ready' } }] });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    ok({ url: `http://127.0.0.1:${port}`, port, seen, close: () => new Promise((r) => server.close(r)) });
  }));
}

const R = (o) => ({ use: true, address: '', port: null, connect: 'http', kind: 'llama', model: '', context: 0, key: false, keyEnd: '', ...o });

test('an address: an IP, a name, a port, a whole https address with a path (its /v1 dropped), IPv6; not other schemes or passwords', () => {
  expect(parseAddress('192.168.1.40')).toEqual({ scheme: null, host: '192.168.1.40', port: null, path: '' });
  expect(parseAddress(' gpu-box:9000 ')).toEqual({ scheme: null, host: 'gpu-box', port: 9000, path: '' });
  expect(parseAddress('https://api.example.com/api/v1/')).toEqual({ scheme: 'https', host: 'api.example.com', port: null, path: '/api' });
  expect(parseAddress('[::1]:8081')).toEqual({ scheme: null, host: '::1', port: 8081, path: '' });
  expect(parseAddress('fd12::5')).toEqual({ scheme: null, host: 'fd12::5', port: null, path: '' });
  expect(parseAddress('ftp://x.example')).toBe(null);
  expect(parseAddress('http://me:pw@x.example')).toBe(null);
  expect(parseAddress('')).toBe(null);
});

test('where the calls go: the port given, else the address\'s own; https from the Connect row or the address; the label is short', () => {
  expect(directUrl(R({ address: '192.168.1.40' }))).toBe('http://192.168.1.40');
  expect(directUrl(R({ address: '192.168.1.40', port: 9000 }))).toBe('http://192.168.1.40:9000');
  expect(directUrl(R({ address: 'gpu.example', connect: 'https', kind: 'openai' }))).toBe('https://gpu.example');
  expect(directUrl(R({ address: 'https://api.example.com/api/v1', kind: 'openai' }))).toBe('https://api.example.com/api');
  expect(directUrl(R({ address: '::1', port: 8081 }))).toBe('http://[::1]:8081');
  expect(remoteLabel(R({ address: '192.168.1.40' }))).toBe('192.168.1.40');
  expect(remoteLabel(R({ address: '192.168.1.40', port: 9000 }))).toBe('192.168.1.40:9000');
});

test('private addresses (home, Tailscale, .local, a bare name) are told from the internet; open http is allowed and not warned', () => {
  for (const h of ['localhost', '127.0.0.1', '10.0.0.5', '172.20.1.1', '192.168.1.40', '100.101.12.7', 'studio.local', 'box.tail1234.ts.net', 'gpu-box', '::1', 'fd12:3456::1']) expect([h, isPrivateHost(h)]).toEqual([h, true]);
  for (const h of ['8.8.8.8', '172.32.0.1', '100.128.0.1', 'api.example.com', '2001:db8::1']) expect([h, isPrivateHost(h)]).toEqual([h, false]);
  expect(remoteRisk(R({ address: '203.0.113.9' }))).toBe(null);
  expect(remoteRisk(R({ address: '203.0.113.9', key: true }))).toBe(null);
  expect(remoteRisk(R({ address: '192.168.1.40' }))).toBe(null);
  expect(remoteRisk(R({ address: '203.0.113.9', connect: 'https' }))).toBe(null);
  expect(remoteRisk(R({ address: 'https://203.0.113.9' }))).toBe(null);
});

test('what stops a remote before anything is sent: no address, a bad one, a bad port', () => {
  expect(remoteProblem(R({}))).toBe('it has no address yet');
  expect(remoteProblem(R({ address: 'ftp://x' }))).toMatch(/not an IP/);
  expect(remoteProblem(R({ address: '10.0.0.5', port: 70000 }))).toMatch(/port/);
});

test('a key is one printable line; only a long one shows its end', () => {
  expect(validKey('ac-abc123_-.~')).toBe(true);
  expect(validKey('has space')).toBe(false);
  expect(validKey('two\nlines')).toBe(false);
  expect(validKey('')).toBe(false);
  expect(keyEnd('sk-0123456789abcdef')).toBe('cdef');
  expect(keyEnd('short')).toBe('');
});

test('the key is kept in a file readable by you only when the Keychain is not used, and never in settings.json', () => {
  const home = mkdtempSync(join(tmpdir(), 'hearth-code-remote-'));
  const script = `const m = await import(${JSON.stringify(join(import.meta.dir, '..', 'runtime', 'remote.mjs'))});
    const where = m.saveKey('test-test-0123456789');
    console.log(JSON.stringify({ where, store: m.keyStore(), read: m.readKey() }));
    m.removeKey(); console.log(JSON.stringify({ after: m.readKey() }));`;
  const r = spawnSync('bun', ['-e', script], { encoding: 'utf8', env: { ...process.env, HEARTH_CODE_HOME: home, HEARTH_CODE_REMOTE_KEYSTORE: 'file', HEARTH_CODE_REMOTE_KEY: '' } });
  const [a, b] = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  expect(a).toEqual({ where: 'file', store: 'file', read: 'test-test-0123456789' });
  expect(b).toEqual({ after: null });
  expect(statSync(join(home, 'remote-keys.json')).mode & 0o777).toBe(0o600);
  // HEARTH_CODE_REMOTE_KEY wins (a script, a test)
  const e = spawnSync('bun', ['-e', script.replace("m.saveKey('test-test-0123456789')", "'env'")], { encoding: 'utf8', env: { ...process.env, HEARTH_CODE_HOME: home, HEARTH_CODE_REMOTE_KEYSTORE: 'file', HEARTH_CODE_REMOTE_KEY: 'from-env-key' } });
  expect(JSON.parse(e.stdout.trim().split('\n')[0]).read).toBe('from-env-key');
});

test('each service keeps its key under its own name (a key saved before Run on stays under "default"), and connecting reads the right one', async () => {
  const home = mkdtempSync(join(tmpdir(), 'hearth-code-remote-'));
  const remote = JSON.stringify(join(import.meta.dir, '..', 'runtime', 'remote.mjs'));
  const script = `const m = await import(${remote});
    m.saveKey('test-claude-0123456789', 'claude'); m.saveKey('test-old-0123456789');
    console.log(JSON.stringify({ claude: m.readKey('claude'), old: m.readKey(), machine: m.readKey('machine'), search: m.readKey('search-brave') }));`;
  const run = (env) => JSON.parse(spawnSync('bun', ['-e', script], { encoding: 'utf8', env: { ...process.env, HEARTH_CODE_HOME: home, HEARTH_CODE_REMOTE_KEYSTORE: 'file', ...env } }).stdout.trim());
  expect(run({ HEARTH_CODE_REMOTE_KEY: '' })).toEqual({ claude: 'test-claude-0123456789', old: 'test-old-0123456789', machine: null, search: null });
  // HEARTH_CODE_REMOTE_KEY stands in for any remote's key, never a web search service's
  expect(run({ HEARTH_CODE_REMOTE_KEY: 'from-env-key' })).toEqual({ claude: 'from-env-key', old: 'from-env-key', machine: 'from-env-key', search: null });
  const { sourceOf, keyIdOf, REMOTE_SOURCES } = await import('../index.mjs');
  expect(REMOTE_SOURCES).toEqual(['hearth']);
  expect([sourceOf({ kind: 'openai', source: 'hearth' }), sourceOf({ kind: 'openai' }), sourceOf({ kind: 'llama' })]).toEqual(['hearth', 'openai', 'machine']);
  expect([keyIdOf({ key: true }), keyIdOf({ keyId: 'claude' })]).toEqual(['default', 'claude']);
  // connecting reads the key under the remote's own name (saved here only in a throwaway home:
  // run in one process after a file that loaded the models part first, HOME can be the real one)
  if ([join(homedir(), '.hearth-code'), join(homedir(), '.agentic-coder')].includes(HOME)) throw new Error('not in a throwaway home: the key would land in the real one');
  const fake = await startFakeServer([], { key: 'test-machine-0123456789', props: true });
  const { saveKey } = await import('../index.mjs');
  saveKey('test-machine-0123456789', 'machine');
  const c = await connectRemote(R({ source: 'machine', keyId: 'machine', address: fake.url, kind: 'llama', key: true, keyEnd: '6789' }));
  expect(endpointOf(fake.url)).toMatchObject({ key: 'test-machine-0123456789' });
  expect(c.model.remote).toEqual({ kind: 'llama', label: `127.0.0.1:${fake.port}`, source: 'machine', model: 'Qwen3.5-9B-MTP-UD-Q5_K_XL.gguf', ollama: null, mine: false, here: false });
  c.stop();
  await fake.close();
});

test('the check on llama.cpp: reached, the key refused or taken, what it runs (context, slots, file), one word back', async () => {
  const fake = await startFakeServer([], { key: 'test-right-0123456789', props: true });
  const none = await probe({ url: fake.url, kind: 'llama' });
  expect(none.ok).toBe(false);
  expect(none.error).toBe('this server needs an API key');
  const wrong = await probe({ url: fake.url, kind: 'llama', key: 'sk-wrong' });
  expect(wrong.error).toBe('the API key was not accepted');
  const right = await probe({ url: fake.url, kind: 'llama', key: 'test-right-0123456789', reply: true });
  expect(right.ok).toBe(true);
  expect(right).toMatchObject({ ctx: 32768, slots: 2, file: '/models/Qwen3.5-9B-MTP-UD-Q5_K_XL.gguf' });
  expect(right.steps.map((s) => s.text)).toEqual([expect.stringMatching(/^reached in \d+ ms$/), 'the key was accepted', 'runs Qwen3.5-9B-MTP-UD-Q5_K_XL.gguf · 32k context · 2 slots', expect.stringMatching(/^answered ".*" in [\d.]+ s$/)]);
  expect(fake.seen.filter((x) => x.path !== '/health').every((x) => x.auth === null || x.auth.startsWith('Bearer '))).toBe(true);
  await fake.close();
});

test('when several models are listed and none named: a coder over vision and embeddings, a :latest tag over a quant; Connect uses that one', () => {
  expect(pickRemoteModel([])).toBe(null);
  expect(pickRemoteModel(['only'])).toBe('only');
  expect(pickRemoteModel(['llava:latest', 'laguna-xs-2.1:bf16', 'laguna-xs-2.1:latest', 'nomic-embed-text'])).toBe('laguna-xs-2.1:latest');
  expect(pickRemoteModel(['alpha:latest', 'coder:30b', 'tiny:3b'])).toBe('coder:30b');
  expect(pickRemoteModel(['llava:latest', 'bakllava'])).toBe('llava:latest');
});

test('the check on an OpenAI-compatible server: its model list, the one it has picked, its context; a wrong address says so', async () => {
  const fake = await startFakeServer([], { key: 'test-right-0123456789', props: true });
  const r = await probe({ url: fake.url, kind: 'openai', key: 'test-right-0123456789', reply: true });
  expect(r.ok).toBe(true);
  expect(r).toMatchObject({ models: ['fake-model'], model: 'fake-model', ctx: 65536 });
  const keyless = await probe({ url: fake.url, kind: 'openai' });
  expect(keyless.error).toMatch(/but it needs an API key$/);
  await fake.close();
  // Several models, none named: picks a coder and asks it (Connect no longer stops for the Model row).
  const many = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/models') { res.end(JSON.stringify({ data: ['llava:latest', 'coder:7b', 'tiny:3b'].map((id) => ({ id })) })); return; }
    for await (const _ of req) { /* body unused */ }
    res.end(JSON.stringify({ choices: [{ message: { content: 'ready' } }] }));
  });
  await new Promise((r) => many.listen(0, '127.0.0.1', r));
  try {
    const picked = await probe({ url: `http://127.0.0.1:${many.address().port}`, kind: 'openai', reply: true });
    expect(picked.ok).toBe(true);
    expect(picked.model).toBe('coder:7b');
    expect(picked.modelRows.map((m) => m.id)).toEqual(['llava:latest', 'coder:7b', 'tiny:3b']);
    expect(picked.steps.map((s) => s.text)).toEqual([
      expect.stringMatching(/^reached in \d+ ms$/),
      'using coder:7b of 3',
      'model coder:7b',
      expect.stringMatching(/^answered "ready"/),
    ]);
    // The form passes autoPick: false so Connect can open the list instead of guessing.
    const listed = await probe({ url: `http://127.0.0.1:${many.address().port}`, kind: 'openai', reply: true, autoPick: false });
    expect(listed.ok).toBe(false);
    expect(listed.needModel).toBe(true);
    expect(listed.models).toEqual(['llava:latest', 'coder:7b', 'tiny:3b']);
    expect(listed.model).toBe(null);
    expect(listed.error).toMatch(/^pick a model: it has 3/);
  } finally { await new Promise((r) => many.close(r)); }
  // hearth's door (20 Nov 2026): a key with no bound model lists hearth's agents beside the GPU tags. Connect (autoPick false,
  // no model named) lists just the agents; a model picked from that list, or the CLI's autoPick, asks for it by name.
  const door = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/models') { res.end(JSON.stringify({ data: ['hearth-lite', 'hearth', 'bonsai-2:27b', 'bonsai-2:9b', 'hearth/oto', 'hearth-2b', 'hearth-9b'].map((id) => ({ id })) })); return; }
    let b = ''; for await (const c of req) b += c;
    door.asked = JSON.parse(b || '{}').model;
    res.end(JSON.stringify({ choices: [{ message: { content: 'ready' } }] }));
  });
  await new Promise((r) => door.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${door.address().port}`;
    const listed = await probe({ url, kind: 'openai', key: 'hk_test-0123456789', reply: true, autoPick: false, hearth: true });
    expect(listed.needModel).toBe(true);
    expect(listed.models).toEqual(['hearth-lite', 'hearth']);
    const lite = await probe({ url, kind: 'openai', key: 'hk_test-0123456789', model: 'hearth-lite', reply: true, autoPick: false, hearth: true });
    expect(lite.ok).toBe(true);
    expect(lite.model).toBe('hearth-lite');
    expect(door.asked).toBe('hearth-lite');
    expect(lite.models.slice(0, 2)).toEqual(['hearth-lite', 'hearth']);
    const cli = await probe({ url, kind: 'openai', key: 'hk_test-0123456789', reply: true, hearth: true });
    expect(cli.model).toBe('hearth');
  } finally { await new Promise((r) => door.close(r)); }
  // An older door lists only hearth/<mode>: the agents map onto those, hearth first.
  expect(hearthModelsOf(['bonsai-2:27b', 'hearth/lite', 'hearth/oto'])).toEqual(['hearth/lite', 'hearth/oto']);
  expect(pickHearthModel(['bonsai-2:27b', 'hearth/lite', 'hearth/oto'])).toBe('hearth/oto');
  expect(pickHearthModel(['hearth-lite', 'hearth'], 'hearth lite')).toBe('hearth-lite');
  expect(pickHearthModel(['coder:7b', 'tiny:3b'])).toBe('coder:7b');
  // A port nothing listens on (taken and let go at once).
  const free = createServer();
  await new Promise((r) => free.listen(0, '127.0.0.1', r));
  const port = free.address().port;
  await new Promise((r) => free.close(r));
  const gone = await probe({ url: `http://127.0.0.1:${port}`, kind: 'llama', timeoutMs: 2000 });
  expect(gone.error).toBe('nothing is listening at that address and port');
});

test('connecting registers the address with its key and kind (every call then carries the key); stop takes it away', async () => {
  const fake = await startFakeServer([], { key: 'test-right-0123456789', props: true });
  const c = await connectRemote(R({ address: fake.url, kind: 'llama', key: true, keyEnd: '6789' }), { key: 'test-right-0123456789' });
  expect(c).toMatchObject({ url: fake.url, ctx: 32768, slots: 2 });
  expect(c.model).toMatchObject({ id: 'remote', name: `Qwen3.5-9B-MTP-UD-Q5_K_XL.gguf · 127.0.0.1:${fake.port}`, bytes: 0, remote: { kind: 'llama' } });
  expect(endpointOf(fake.url)).toMatchObject({ remote: true, kind: 'llama', key: 'test-right-0123456789' });
  expect(authHeaders(`${fake.url}/`)).toEqual({ authorization: 'Bearer test-right-0123456789' });
  c.stop();
  expect(endpointOf(fake.url)).toBe(null);
  await expect(connectRemote(R({ address: fake.url, key: true }), { key: 'sk-wrong' })).rejects.toThrow('the API key was not accepted');
  await expect(connectRemote(R({ address: '' }))).rejects.toThrow('The remote is not set up: it has no address yet. Open /remote');
  await fake.close();
});

test('a server on another address answering 401 to everything but /health (llama-server --api-key) is told apart from a wrong kind', async () => {
  const s = createServer((req, res) => { res.writeHead(req.url === '/health' ? 404 : 401); res.end(); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${s.address().port}`;
  expect((await probe({ url, kind: 'llama' })).error).toMatch(/answered 404: is it a llama\.cpp server\?/);
  s.close();
});

test('the Test row on a server that wants max_completion_tokens (OpenAI’s reasoning models): asked again that way, and it answers', async () => {
  const asked = [];
  const s = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/models') { res.end(JSON.stringify({ data: [{ id: 'reasoner' }] })); return; }
    // Any other GET (Ollama's /api/version, which this server is not): not found, as on OpenAI.
    if (req.method === 'GET') { res.writeHead(404); res.end('{}'); return; }
    const body = JSON.parse(b);
    asked.push(Object.keys(body).filter((k) => /tokens/.test(k)));
    if ('max_tokens' in body) { res.writeHead(400); res.end(JSON.stringify({ error: { message: "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead." } })); return; }
    res.end(JSON.stringify({ choices: [{ message: { content: 'ready' } }] }));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const r = await probe({ url: `http://127.0.0.1:${s.address().port}`, kind: 'openai', reply: true });
  s.close();
  expect(r.ok).toBe(true);
  expect(asked).toEqual([['max_tokens'], ['max_completion_tokens']]);
  expect(r.steps.at(-1).text).toMatch(/^answered "ready"/);
});

test('the check on an Ollama service that never loads the model: it says what the service keeps loaded instead and what to pick, and told the form what it was waiting for', async () => {
  // A pretend Ollama: two models; the big one never answers, a smaller one is loaded and kept for ever.
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
      if (req.url === '/v1/models') return json({ object: 'list', data: [{ id: 'big-coder:latest' }, { id: 'small:35b' }] });
      if (req.url === '/api/version') return json({ version: '0.32.12' });
      if (req.url === '/api/tags') return json({ models: [{ name: 'big-coder:latest', size: 51.7e9 }, { name: 'small:35b', size: 23.9e9 }] });
      if (req.url === '/api/show') return json({ details: { family: 'k2', parameter_size: '80B' }, capabilities: ['completion', 'tools'], model_info: {} });
      if (req.url === '/api/ps') return json({ models: [{ name: 'small:35b', size: 23.1e9, size_vram: 23.1e9, context_length: 32768, expires_at: '2319-01-13T09:33:45Z' }] });
      if (req.url === '/api/chat') { if (JSON.parse(body).model === 'small:35b') return json({ message: { content: 'ready' } }); return; } // the big one: no word, ever
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    const told = [];
    const r = await probe({ url, kind: 'openai', model: 'big-coder:latest', reply: true, numCtx: 32768, replyMs: 400, onStep: (f) => told.push(f) });
    expect(r.ok).toBe(false);
    expect(r.error).toBe('no answer in 1 min: the service did not load big-coder:latest (52 GB). It keeps small:35b loaded (23 GB, set to stay for ever), which may leave no room: pick small:35b, which is ready, or free the service first');
    expect(r.loaded).toEqual(['small:35b']);
    // Before the long wait the form was told what had been found and what is waited for.
    expect(told).toHaveLength(1);
    expect(told[0].steps.map((s) => s.ok)).toEqual([true, true]);
    expect(told[0].waiting).toBe('asking big-coder:latest for one word (the service may first load it: up to 1 min)');
    // The one that is loaded answers.
    const ok = await probe({ url, kind: 'openai', model: 'small:35b', reply: true, numCtx: 32768, replyMs: 2000 });
    expect(ok.ok).toBe(true);
    expect(ok.steps.at(-1).text).toMatch(/^answered "ready" in/);
  } finally { server.closeAllConnections?.(); server.close(); }
}, 20_000);

// 18 Oct 2026: Connect while another window's long reply ran on the service waited its whole 3 min, then said the
// model was not loaded and to pick the 0.3 GB model kept beside it. The model was loaded all along, and only busy.
test('the check on an Ollama service whose model is loaded but busy with another request: ready after a short wait, never "did not load"', async () => {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
      if (req.url === '/v1/models') return json({ object: 'list', data: [{ id: 'busy:35b' }, { id: 'tiny:270m' }] });
      if (req.url === '/api/version') return json({ version: '0.32.12' });
      if (req.url === '/api/tags') return json({ models: [{ name: 'busy:35b', size: 26.1e9 }, { name: 'tiny:270m', size: 0.34e9 }] });
      if (req.url === '/api/show') return json({ details: { family: 'qwen35moe', parameter_size: '36.0B' }, capabilities: ['completion', 'tools'], model_info: {} });
      if (req.url === '/api/ps') return json({ models: [{ name: 'tiny:270m', size: 0.34e9, size_vram: 0.34e9, context_length: 32768, expires_at: '2319-01-26T17:35:49Z' }, { name: 'busy:35b', size: 26.1e9, size_vram: 26.1e9, context_length: 262144, expires_at: '2026-10-18T22:15:02Z' }] });
      if (req.url === '/api/chat') return; // a long reply of another window runs ahead: no word for this one yet
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    const told = [];
    const t0 = Date.now();
    const r = await probe({ url, kind: 'openai', model: 'busy:35b', reply: true, busyMs: 300, replyMs: 10_000, onStep: (f) => told.push(f) });
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(r.ok).toBe(true);
    expect(r.busy).toBe(true);
    expect(r.steps.at(-1)).toEqual({ ok: true, text: 'loaded · busy with another request (another window or Mac), so the first reply waits for that one' });
    expect(told[0].waiting).toBe('asking busy:35b for one word (it is loaded; a request already on the service goes first)');
    // Out of time before the short wait: the error says it is loaded and busy, and names no other model to pick.
    const late = await probe({ url, kind: 'openai', model: 'busy:35b', reply: true, busyMs: 10_000, replyMs: 300 });
    expect(late.ok).toBe(false);
    expect(late.error).toBe('no answer in 1 min, though busy:35b is loaded on the service: a request ahead of it (another window or Mac) is still running, and Ollama answers one at a time. Try again once that one ends');
  } finally { server.closeAllConnections?.(); server.close(); }
}, 20_000);
