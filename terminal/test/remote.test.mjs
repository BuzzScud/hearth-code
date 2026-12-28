// A model on another machine, from the terminal's side: every call carries the
// remote's key; an OpenAI-compatible remote gets only the standard fields (and
// a field it refuses is left out after); the /remote form's rows, editing and
// what it saves (remote-form.mjs). The app itself: app-remote.test.mjs.
import { test, expect } from 'bun:test';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { startFakeServer } from './fake-server.mjs';

// A throwaway home before the models part is loaded (it reads HEARTH_CODE_HOME once): nothing here reaches the real ~/.hearth-code.
process.env.HEARTH_CODE_HOME ??= mkdtempSync(join(tmpdir(), 'hearth-code-remote-home-'));
process.env.HEARTH_CODE_REMOTE_KEYSTORE = 'file';
// Nor the shell's own Claude key (22 Nov 2026: run from a shell that has ANTHROPIC_API_KEY, the form's key row read
// "ANTHROPIC_API_KEY", not "none", and the form test failed there on every commit).
delete process.env.ANTHROPIC_API_KEY;
const { streamChat, openaiBody, refusedField } = await import('../src/agent/client.mjs');
const { decide, complete } = await import('../src/flows/llm.mjs');
const { setEndpoint, dropEndpoint, MODELS, GENERIC_REMOTE, HOME, URL_MODEL } = await import('../../models/index.mjs');
const { openForm, rowsOf, moveRow, startEdit, editField, pasteField, commitEdit, toProfile, formWarning, connectionChanged, showValue, rowNote, rowChanged, modelChoices, savePlan, remotesOf, remoteChoices, withTest, openModelPick, movePick, commitPick, closePick } = await import('../src/app/remote-form.mjs');
test('the tests run in a throwaway home', () => { expect(HOME).not.toBe(join(homedir(), '.hearth-code')); });

const drain = async (it) => { const out = []; for await (const ev of it) out.push(ev); return out; };

test('a remote llama.cpp gets the same body as this Mac’s, with its key in the header', async () => {
  const fake = await startFakeServer([{ text: 'hi' }], { key: 'test-remote-0123456789' });
  setEndpoint(fake.url, { remote: true, kind: 'llama', key: 'test-remote-0123456789', model: 'x.gguf', label: 'box' });
  try {
    const evs = await drain(streamChat({ url: fake.url, messages: [{ role: 'user', content: 'hi' }], model: URL_MODEL, sampling: URL_MODEL.sampling, thinking: false, maxTokens: 50, slot: 1 }));
    expect(evs.filter((e) => e.type === 'text').map((e) => e.text).join('')).toBe('hi');
    const body = fake.requests.at(-1);
    expect(body).toMatchObject({ model: 'coding', cache_prompt: true, id_slot: 1, top_k: 20, chat_template_kwargs: { enable_thinking: false } });
    expect(fake.seen.at(-1).auth).toBe('Bearer test-remote-0123456789');
  } finally { dropEndpoint(fake.url); await fake.close(); }
});

test('llama.cpp timings.cache_n is copied onto usage.cached_tokens', async () => {
  const fake = await startFakeServer([{ text: 'hi' }], { key: 'test-remote-0123456789', cache: 38000 });
  setEndpoint(fake.url, { remote: true, kind: 'llama', key: 'test-remote-0123456789', model: 'x.gguf', label: 'box' });
  try {
    const evs = await drain(streamChat({ url: fake.url, messages: [{ role: 'user', content: 'hi' }], model: URL_MODEL, sampling: URL_MODEL.sampling, thinking: false, maxTokens: 50, slot: 1 }));
    const d = evs.find((e) => e.type === 'done');
    expect(d.timings.cache_n).toBe(38000);
    expect(d.usage.cached_tokens).toBe(38000);
  } finally { dropEndpoint(fake.url); await fake.close(); }
});

test('an OpenAI-compatible remote: its model name, the standard fields only, the effort as reasoning_effort, thinking read from "reasoning"', async () => {
  const seen = [];
  const s = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    seen.push({ body: JSON.parse(b), auth: req.headers.authorization });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning: 'thinking…' } }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
    res.end();
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${s.address().port}`;
  setEndpoint(url, { remote: true, kind: 'openai', key: 'test-hosted-0123456789', model: 'vendor/model-x', label: 'hosted' });
  try {
    const evs = await drain(streamChat({ url, messages: [{ role: 'user', content: 'hi' }], tools: [{ type: 'function', function: { name: 'Read', parameters: {} } }], model: GENERIC_REMOTE, sampling: { temperature: 0.2, top_k: 20, min_p: 0 }, thinking: true, effort: 'high', thinkCap: 500, maxTokens: 50, slot: 0 }));
    expect(evs.map((e) => e.type)).toEqual(['reasoning', 'text', 'done']);
    const { body, auth } = seen[0];
    expect(auth).toBe('Bearer test-hosted-0123456789');
    expect(body).toMatchObject({ model: 'vendor/model-x', stream: true, max_tokens: 50, temperature: 0.2, reasoning_effort: 'high', tool_choice: 'auto', parallel_tool_calls: false });
    for (const k of ['cache_prompt', 'id_slot', 'chat_template_kwargs', 'thinking_budget_tokens', 'top_k', 'min_p']) expect(k in body).toBe(false);
  } finally { dropEndpoint(url); s.close(); }
});

test('a field the server refuses (named in its 400) is left out, then and for every call after; max_tokens becomes max_completion_tokens when asked', async () => {
  const bodies = [];
  const s = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    const body = JSON.parse(b);
    bodies.push(body);
    if ('reasoning_effort' in body) { res.writeHead(400, { 'content-type': 'application/json' }); res.end('{"error":{"message":"Unsupported parameter: \'reasoning_effort\' is not supported with this model."}}'); return; }
    if ('max_tokens' in body) { res.writeHead(400); res.end('{"error":{"message":"Unsupported parameter: \'max_tokens\'. Use \'max_completion_tokens\' instead."}}'); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'fine' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${s.address().port}`;
  setEndpoint(url, { remote: true, kind: 'openai', key: null, model: 'm' });
  try {
    const one = await drain(streamChat({ url, messages: [], model: GENERIC_REMOTE, sampling: {}, thinking: true, effort: 'high', maxTokens: 9 }));
    expect(one.find((e) => e.type === 'text').text).toBe('fine');
    expect(bodies.length).toBe(3);
    expect(bodies[2]).toMatchObject({ max_completion_tokens: 9 });
    expect('reasoning_effort' in bodies[2] || 'max_tokens' in bodies[2]).toBe(false);
    await drain(streamChat({ url, messages: [], model: GENERIC_REMOTE, sampling: {}, thinking: true, effort: 'high', maxTokens: 9 }));
    expect(bodies.length).toBe(4); // remembered: right the first time
  } finally { dropEndpoint(url); s.close(); }
  expect(refusedField(500, 'reasoning_effort', { reasoning_effort: 'high' })).toBe(null);
  expect(refusedField(400, 'model not found', { reasoning_effort: 'high' })).toBe(null);
  expect(openaiBody({ model: 'coding', cache_prompt: true, top_k: 5, temperature: 1 }, { model: 'm' })).toEqual({ model: 'm', temperature: 1 });
});

test('Ollama names the ability it lacks, not the field: "does not support thinking" leaves out reasoning_effort, "does not support tools" the tools; each model remembers its own', async () => {
  const bodies = [];
  // As Ollama 0.32 answers (1 Oct 2026): thinking refused by plain-tools, tools refused by chat-only, both taken by thinker.
  const s = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    const body = JSON.parse(b);
    bodies.push(body);
    const no = (what) => { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: what, type: 'invalid_request_error' } })); };
    if (body.model === 'plain-tools' && body.reasoning_effort) return no('"plain-tools" does not support thinking');
    if (body.model === 'chat-only' && body.tools) return no('registry.ollama.ai/library/chat-only:latest does not support tools');
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: body.model }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${s.address().port}`;
  const tools = [{ type: 'function', function: { name: 'Read', parameters: {} } }];
  const ask = async (model) => {
    setEndpoint(url, { remote: true, kind: 'openai', key: null, model, label: 'svc' });
    return (await drain(streamChat({ url, messages: [{ role: 'user', content: 'hi' }], tools, model: GENERIC_REMOTE, sampling: {}, thinking: true, effort: 'high', maxTokens: 9 }))).find((e) => e.type === 'text')?.text;
  };
  try {
    expect(await ask('plain-tools')).toBe('plain-tools');
    expect(bodies.slice(-2).map((x) => 'reasoning_effort' in x)).toEqual([true, false]);
    expect(await ask('chat-only')).toBe('chat-only');
    const [asked, again] = bodies.slice(-2);
    expect(['tools' in asked, 'tools' in again, 'tool_choice' in again, 'parallel_tool_calls' in again]).toEqual([true, false, false, false]);
    // another model at the same address still thinks and gets its tools: refusals are kept per model
    expect(await ask('thinker')).toBe('thinker');
    expect(bodies.at(-1)).toMatchObject({ model: 'thinker', reasoning_effort: 'high' });
    expect('tools' in bodies.at(-1)).toBe(true);
    const n = bodies.length;
    expect(await ask('plain-tools')).toBe('plain-tools');
    expect(bodies.length).toBe(n + 1); // remembered: right the first time
  } finally { dropEndpoint(url); s.close(); }
  // a 400 about one tool (its name, say) never takes the tools away
  expect(refusedField(400, "Invalid 'tools[0].function.name': string does not match pattern", { tools: [{}] })).toBe(null);
  expect(refusedField(400, '"x" does not support thinking', { tools: [{}] })).toBe(null); // nothing of it was sent
});

test('a model whose only level is Low (it cannot think) is sent no reasoning_effort, whatever effort was chosen for the others', async () => {
  const seen = [];
  const s = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    seen.push(JSON.parse(b));
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${s.address().port}`;
  setEndpoint(url, { remote: true, kind: 'openai', key: null, model: 'tiny:3b', label: 'svc' });
  const lowOnly = { ...GENERIC_REMOTE, thinkingLevels: [GENERIC_REMOTE.thinkingLevels[0]], thinkingEffort: 'low' };
  try {
    await drain(streamChat({ url, messages: [], model: lowOnly, sampling: {}, thinking: true, effort: 'high', maxTokens: 9 }));
    expect('reasoning_effort' in seen[0]).toBe(false);
    await drain(streamChat({ url, messages: [], model: GENERIC_REMOTE, sampling: {}, thinking: true, effort: 'high', maxTokens: 9 }));
    expect(seen[1].reasoning_effort).toBe('high');
  } finally { dropEndpoint(url); s.close(); }
});

// An Ollama service's own chat (/api/chat), as Ollama 0.32 streams it: one JSON object a line,
// the thinking and the text in `message`, a tool call whole, the counts in the last line.
// reply(body) → { lines } (each an object), or { status, error } for a refusal.
function fakeOllamaChat(reply) {
  const bodies = [];
  const s = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    const body = JSON.parse(b);
    bodies.push(body);
    const r = reply(body, bodies.length);
    if (r.status) { res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: r.error })); return; }
    res.writeHead(200, { 'content-type': 'application/x-ndjson' });
    res.end(r.lines.map((l) => JSON.stringify(l)).join('\n'));
  });
  return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}`, bodies, close: () => new Promise((d) => s.close(d)) })));
}
const done = (o = {}) => ({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 900, prompt_eval_duration: 2e9, eval_count: 40, eval_duration: 1e9, ...o });

test('an Ollama service is asked in its own chat: the context with every request, thinking as think, its tools only, the counts and speeds from the last line', async () => {
  const f = await fakeOllamaChat(() => ({ lines: [
    { message: { role: 'assistant', content: '', thinking: 'Look at the file.' }, done: false },
    { message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'Read', arguments: { path: 'a.mjs' } } }] }, done: false },
    done(),
  ] }));
  const tools = [{ type: 'function', function: { name: 'Read', parameters: {} } }];
  const thinker = { ...GENERIC_REMOTE }; // Low and High
  try {
    setEndpoint(f.url, { remote: true, kind: 'openai', key: 'test-svc-0123456789', model: 'thinker:35b', label: 'svc', ollama: true, numCtx: 65536, thinks: true, tools: true, family: 'qwen35moe' });
    const evs = await drain(streamChat({ url: f.url, messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'read a.mjs' }], tools, model: thinker, sampling: { temperature: 0.6, top_k: 20, other: 1 }, thinking: true, effort: 'high', maxTokens: 2048, extra: { stop: ['</x>'] } }));
    expect(evs.map((e) => e.type)).toEqual(['reasoning', 'tool', 'done']);
    expect(evs[1]).toMatchObject({ index: 0, name: 'Read', args: '{"path":"a.mjs"}' });
    expect(evs[2]).toMatchObject({ finish: 'tool_calls', usage: { prompt_tokens: 900, completion_tokens: 40 }, timings: { prompt_n: 900, prompt_per_second: 450, predicted_n: 40, predicted_per_second: 40 } });
    expect(evs[2].usage.cached_tokens).toBeUndefined();
    expect(evs[2].timings.cache_n).toBeUndefined();
    const b = f.bodies[0];
    expect(b).toMatchObject({ model: 'thinker:35b', stream: true, think: true, tools, options: { num_ctx: 65536, num_predict: 2048, temperature: 0.6, top_k: 20, stop: ['</x>'] } });
    expect('other' in b.options).toBe(false);
    // Low on a model that thinks: told not to (else Qwen thinks anyway)
    await drain(streamChat({ url: f.url, messages: [], model: thinker, sampling: {}, thinking: false, maxTokens: 9 }));
    expect(f.bodies.at(-1).think).toBe(false);
    // a model that cannot think is not told either way; one that cannot use tools gets none; toolChoice none: none
    setEndpoint(f.url, { remote: true, kind: 'openai', key: null, model: 'oldchat:14b', label: 'svc', ollama: true, numCtx: null, thinks: false, tools: false, family: 'phi3' });
    await drain(streamChat({ url: f.url, messages: [], tools, model: { ...GENERIC_REMOTE, thinkingLevels: [GENERIC_REMOTE.thinkingLevels[0]], thinkingEffort: 'low' }, sampling: {}, thinking: true, effort: 'high', maxTokens: 9 }));
    const plain = f.bodies.at(-1);
    expect(['think' in plain, 'tools' in plain, 'num_ctx' in plain.options]).toEqual([false, false, false]);
    // toolChoice none on a model that can use tools (a greeting, the notes): the same tools still go, so the prompt the
    // service has read stays the same (27 Oct 2026: without them Bonsai read 5,016 tokens again after a "hello")
    setEndpoint(f.url, { remote: true, kind: 'openai', key: null, model: 'thinker:35b', label: 'svc', ollama: true, numCtx: 65536, thinks: true, tools: true, family: 'qwen35' });
    await drain(streamChat({ url: f.url, messages: [], tools, toolChoice: 'none', model: thinker, sampling: {}, thinking: false, maxTokens: 9 }));
    expect(f.bodies.at(-1).tools).toEqual(tools);
    // gpt-oss cannot turn its thinking off: Low is its least, the others its own level
    setEndpoint(f.url, { remote: true, kind: 'openai', key: null, model: 'gpt-oss:120b', label: 'svc', ollama: true, numCtx: null, thinks: true, tools: true, family: 'gptoss' });
    const oss = { ...GENERIC_REMOTE, thinkingLevels: [{ id: 'low', effort: null }, { id: 'medium', effort: 'medium' }, { id: 'high', effort: 'high' }], thinkingEffort: 'high' };
    await drain(streamChat({ url: f.url, messages: [], model: oss, sampling: {}, thinking: true, effort: 'medium', maxTokens: 9 }));
    await drain(streamChat({ url: f.url, messages: [], model: oss, sampling: {}, thinking: false, maxTokens: 9 }));
    expect(f.bodies.slice(-2).map((x) => x.think)).toEqual(['medium', 'low']);
    // a JSON answer asked for: Ollama's format
    await drain(streamChat({ url: f.url, messages: [], model: oss, sampling: {}, thinking: false, maxTokens: 9, extra: { response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: { type: 'object' } } } } }));
    expect(f.bodies.at(-1).format).toEqual({ type: 'object' });
  } finally { dropEndpoint(f.url); await f.close(); }
});

test('an Ollama done line with prompt_eval_cached_count is kept on usage and timings', async () => {
  const f = await fakeOllamaChat(() => ({ lines: [
    { message: { role: 'assistant', content: 'Four.' }, done: false },
    done({ prompt_eval_count: 40000, prompt_eval_cached_count: 38000, eval_count: 40 }),
  ] }));
  try {
    setEndpoint(f.url, { remote: true, kind: 'openai', key: null, model: 'thinker:35b', label: 'svc', ollama: true, numCtx: 65536, thinks: true, tools: true, family: 'qwen35moe' });
    const evs = await drain(streamChat({ url: f.url, messages: [{ role: 'user', content: 'hi' }], model: { ...GENERIC_REMOTE }, sampling: {}, thinking: false, maxTokens: 9 }));
    const d = evs.find((e) => e.type === 'done');
    expect(d.usage).toMatchObject({ prompt_tokens: 40000, cached_tokens: 38000 });
    expect(d.timings.cache_n).toBe(38000);
  } finally { dropEndpoint(f.url); await f.close(); }
});

test('the conversation in Ollama’s form: a tool call’s arguments as an object, its result named by its tool, the thinking kept, pictures as base64 (a tool result’s after it)', async () => {
  const { ollamaMessages } = await import('../src/agent/images.mjs');
  const pic = { path: '/tmp/a.png', mime: 'image/png', data: 'AAAA', w: 10, h: 10 };
  const out = ollamaMessages([
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'look', images: [pic] },
    { role: 'assistant', content: '', reasoning_content: 'hmm', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'Read', arguments: '{"path":"b.png"}' } }], keep: true },
    { role: 'tool', tool_call_id: 'c1', content: 'a picture', images: [{ ...pic, data: 'BBBB' }] },
    { role: 'assistant', content: 'done', tool_calls: [{ id: 'c2', function: { name: 'Bash', arguments: 'not json' } }] },
  ]);
  expect(out).toEqual([
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'look', images: ['AAAA'] },
    { role: 'assistant', content: '', thinking: 'hmm', tool_calls: [{ function: { name: 'Read', arguments: { path: 'b.png' } } }] },
    { role: 'tool', content: 'a picture', tool_name: 'Read' },
    { role: 'user', content: '(The picture that result showed.)', images: ['BBBB'] },
    { role: 'assistant', content: 'done', tool_calls: [{ function: { name: 'Bash', arguments: {} } }] },
  ]);
});

test('Ollama’s refusals: a model too old to list its abilities is asked again without tools; out of GPU memory is said plainly; an error answer carries its status', async () => {
  const f = await fakeOllamaChat((body, n) => {
    if (body.model === 'old:7b' && body.tools) return { status: 400, error: 'registry.ollama.ai/library/old:7b does not support tools' };
    if (body.model === 'huge:120b') return { status: 500, error: 'llama-server process has terminated: exit status 1: cudaMalloc failed: out of memory\nalloc_tensor_range: failed to allocate ROCm0 buffer of size 74995960832' };
    if (body.model === 'down:1b') return { status: 500, error: 'llama-server process has terminated: exit status 2' };
    return { lines: [{ message: { role: 'assistant', content: `ok ${n}` }, done: false }, done()] };
  });
  const tools = [{ type: 'function', function: { name: 'Read', parameters: {} } }];
  const ask = (model) => {
    setEndpoint(f.url, { remote: true, kind: 'openai', key: null, model, label: 'svc', ollama: true, numCtx: null, thinks: false, tools: true, family: 'llama' });
    return drain(streamChat({ url: f.url, messages: [], tools, model: GENERIC_REMOTE, sampling: {}, thinking: false, maxTokens: 9 }));
  };
  try {
    expect((await ask('old:7b')).find((e) => e.type === 'text').text).toBe('ok 2');
    expect(f.bodies.slice(-2).map((b) => 'tools' in b)).toEqual([true, false]);
    await ask('old:7b');
    expect('tools' in f.bodies.at(-1)).toBe(false); // remembered for that model
    const oom = await ask('huge:120b').catch((e) => e);
    expect(oom.message).toBe('the service has no room to load huge:120b (out of GPU memory): /model picks another, or /effort a smaller Context');
    expect([oom.status, oom.noRoom]).toEqual([500, true]); // noRoom: the agent does not summarize the conversation for it
    // "terminated" in a server's answer is an answer, not a dropped connection: it carries its status
    const down = await ask('down:1b').catch((e) => e);
    expect(down.message).toMatch(/^remote model server \(svc\) 500: /);
    expect(down.status).toBe(500);
  } finally { dropEndpoint(f.url); await f.close(); }
});

test('a key the remote does not take: the error says so and points to /remote', async () => {
  const fake = await startFakeServer([], { key: 'test-right-0123456789' });
  setEndpoint(fake.url, { remote: true, kind: 'llama', key: 'test-wrong-0123456789', label: 'box' });
  try {
    await expect(drain(streamChat({ url: fake.url, messages: [], model: URL_MODEL, sampling: {}, maxTokens: 5 }))).rejects.toThrow('the remote model (box) did not accept the API key (401); change it in /remote');
  } finally { dropEndpoint(fake.url); await fake.close(); }
});

test('a quick pick is not tried on an OpenAI-compatible remote (no template, tokens or chances there): the caller asks the usual way', async () => {
  const fake = await startFakeServer([{ text: '{"kind":"b"}' }]);
  setEndpoint(fake.url, { remote: true, kind: 'openai', key: 'k-0123456789ab', model: 'm' });
  try {
    expect(await decide({ url: fake.url, model: GENERIC_REMOTE, system: 's', user: 'u', options: ['a', 'b'] })).toBe(null);
    expect(fake.seen.length).toBe(0);
    const r = await complete({ url: fake.url, model: GENERIC_REMOTE, system: 's', user: 'u', maxTokens: 20 });
    expect(r.text).toBe('{"kind":"b"}');
    expect(fake.seen.at(-1).auth).toBe('Bearer k-0123456789ab');
  } finally { dropEndpoint(fake.url); await fake.close(); }
});

// ---- the form ----------------------------------------------------------------------------------

const labels = (f) => rowsOf(f).map((r) => r.label);
const at = (f, id) => ({ ...f, index: rowsOf(f).findIndex((r) => r.id === id) });

// Since 28 Dec 2026 the form is hearth's alone: the Run on row names it, and This Mac, the Claude API, another computer
// and another service are gone with what ran them.
test('the form is hearth\'s: Run on, its key and its model, More with the rest; nothing else on the Run on row', () => {
  const f = openForm({});
  expect(labels(f)).toEqual(['Run on', 'API key', 'Model', 'More', 'Connect']); // Connect · Save only: one row
  expect([showValue(f, 'source'), showValue(f, 'key'), showValue(f, 'model')]).toEqual(['hearth', 'none', 'hearth-4.0']);
  expect(moveRow(f, 'source', 1)).toBe(f);
  expect(moveRow(f, 'source', -1)).toBe(f);
  expect(rowNote(f, 'key')).toContain('your hearth API key (hc_…, from hearth’s API page)');
  expect(rowNote(f, 'more')).toBe('address, context, memory sent, clean up at');
  const more = moveRow(f, 'more', 1);
  expect(labels(more)).toEqual(['Run on', 'API key', 'Model', 'More', 'Address', 'Context', 'Memory sent', 'Clean up at', 'Connect']);
  expect(showValue(more, 'address')).toBe('https://customers.hearth.monster/api/v1');
  // nothing typed yet: no "Not ready" until a Connect was tried
  expect(formWarning(f)).toBe(null);
});

test('the key: typed, shown by its last four, kept for Connect; the model from what Connect lists, or picked from the list', () => {
  let f = commitEdit({ ...startEdit(at(openForm({}), 'key'), 'key'), editing: { id: 'key', value: 'hc_test-0123456789wxyz', cursor: 22 } });
  expect(showValue(f, 'key')).toBe('••••••••wxyz');
  expect(rowChanged(f, 'key')).toBe(true);
  expect(rowsOf(f)[f.index].id).toBe('model'); // enter keeps it and goes to the next row
  expect(toProfile(f)).toMatchObject({ source: 'hearth', key: true, keyEnd: 'wxyz', keyId: 'hearth' });
  // Connect named one of several: the Model row takes it, and steps through what it listed
  const t = withTest(f, { ok: true, steps: [], models: ['hearth-4.0', 'hearth-lite'], model: 'hearth-4.0' }, 1);
  expect(modelChoices(t)).toEqual(['hearth-4.0', 'hearth-lite']);
  expect(showValue(moveRow(t, 'model', 1), 'model')).toBe('hearth-lite');
  // several and none named: the list opens on the one to suggest; enter takes it; down then enter the next
  let p = withTest(f, { ok: false, needModel: true, steps: [], models: ['hearth-lite', 'hearth-4.0', 'hearth-2b'] }, 2);
  p = openModelPick(p, p.test.models);
  expect(p.pick.models).toEqual(['hearth-lite', 'hearth-4.0', 'hearth-2b']);
  expect(p.pick.models[p.pick.index]).toBe('hearth-4.0');
  expect(showValue(commitPick(p), 'model')).toBe('hearth-4.0');
  expect(commitPick(p).pick).toBe(null);
  expect(showValue(commitPick(movePick(p, 1)), 'model')).toBe('hearth-2b');
  expect(closePick(p).pick).toBe(null);
  expect(showValue(closePick(p), 'go')).toBe('pick a model');
});

test('editing a row: typed and pasted text at the cursor; a key loses its spaces and breaks, a port keeps its digits', () => {
  let f = moveRow(openForm({}), 'more', 1);
  f = startEdit(at(f, 'address'), 'address');
  f = { ...f, editing: { id: 'address', value: '', cursor: 0 } };
  for (const ch of 'gpu.example') f = { ...f, editing: editField(f.editing, ch, {}) };
  f = { ...f, editing: editField(f.editing, '', { backspace: true }) };
  f = { ...f, editing: editField(f.editing, '', { leftArrow: true }) };
  f = { ...f, editing: editField(f.editing, 'X', {}) };
  expect(f.editing).toMatchObject({ value: 'gpu.exampXl', cursor: 10 });
  f = { ...f, editing: editField(f.editing, 'u', { ctrl: true }) };
  expect(f.editing.value).toBe('l');
  f = { ...f, editing: pasteField({ id: 'address', value: '', cursor: 0 }, 'https://hearth.example/api/v1\n') };
  f = commitEdit(f);
  expect(f.profiles.hearth).toMatchObject({ address: 'https://hearth.example/api/v1', connect: 'https' });
  const k = pasteField({ id: 'key', value: '', cursor: 0 }, '  hc_abc\n def  ');
  expect(k.value).toBe('hc_abcdef');
  expect(pasteField({ id: 'port', value: '', cursor: 0 }, ' 90a80 ').value).toBe('9080');
  // the key starts empty; enter on an empty key = no key
  let g = commitEdit(startEdit(at(openForm({}), 'key'), 'key'));
  expect(g.keys.hearth).toBe('');
  expect(showValue(g, 'key')).toBe('none');
  expect(toProfile(g)).toMatchObject({ key: false, keyEnd: '' });
  // /web's form (one set of values, one key) edits the same way, the cursor staying on its row
  const w = commitEdit({ ...startEdit({ values: { search: 'brave' }, key: null, index: 1 }, 'key'), editing: { id: 'key', value: 'test-brave-0123', cursor: 15 } });
  expect(w).toMatchObject({ key: 'test-brave-0123', index: 1, editing: null });
});

test('a remote saved before hearth only (another computer, here) is not one of the form\'s: it opens on hearth, with nothing of it', () => {
  const old = { use: true, address: '10.0.0.5', port: null, connect: 'http', kind: 'llama', model: '', context: 0, key: true, keyEnd: '3f9a' };
  expect(remotesOf({ remote: old })).toEqual({ hearth: null });
  const f = openForm({ remote: old }, { on: true });
  expect([showValue(f, 'source'), showValue(f, 'key'), showValue({ ...f, more: true }, 'address')]).toEqual(['hearth', 'none', 'https://customers.hearth.monster/api/v1']);
});

test('Connect and Save only: what is kept, and which remote is in use next; the key goes to the Keychain, never to settings.json', () => {
  const f = commitEdit({ ...startEdit(at(openForm({}), 'key'), 'key'), editing: { id: 'key', value: 'hc_test-0123456789wxyz', cursor: 22 } });
  // Connect: hearth in use next, its key to be saved
  let plan = savePlan(f, {}, { connect: true });
  expect(plan.remote).toMatchObject({ source: 'hearth', use: true, key: true, keyEnd: 'wxyz' });
  expect(plan.keys).toEqual([{ op: 'save', id: 'hearth', key: 'hc_test-0123456789wxyz', source: 'hearth' }]);
  expect(JSON.stringify(plan.remotes) + JSON.stringify(plan.remote)).not.toContain('hc_test');
  // Save only with nothing in use: kept, not switched on
  plan = savePlan(f, {});
  expect(plan.remote).toMatchObject({ source: 'hearth', use: false });
  // in use already: Save only keeps it in use, Connect too (and says it changed the connection)
  const on = { remote: { ...toProfile(f), use: true }, remotes: { hearth: toProfile(f) } };
  const g = openForm(on, { on: true });
  expect(savePlan(moveRow(g, 'go', 1), on).remote).toMatchObject({ source: 'hearth', use: true });
  expect(savePlan(moveRow(g, 'go', 1), on).keys).toEqual([]); // nothing typed: no key to save
  plan = savePlan(g, on, { connect: true });
  expect(connectionChanged(on.remote, plan.remote, true)).toBe(true);
  // /model's rows: hearth, ready to switch to
  expect(remoteChoices(on).map((r) => r.name)).toEqual(['hearth · hearth-4.0']);
});

test('the warning under the form: a key with a space; nothing to say before a Connect', () => {
  const f = openForm({});
  expect(formWarning(f)).toBe(null);
  expect(formWarning({ ...f, keys: { hearth: 'has space' } })).toEqual({ tone: 'error', text: 'The API key has a space or a line break in it: paste it again.' });
  expect(formWarning({ ...f, keys: { hearth: 'hc_test-0123456789wxyz' } })).toBe(null);
});

test('the agent connects again only when the connection broke: a server that answers with an error (its words saying "terminated") is not reconnected to', async () => {
  const { Agent } = await import('../src/agent/agent.mjs');
  const { systemPrompt } = await import('../src/agent/prompt.mjs');
  const { cpSync } = await import('node:fs');
  let mode = 'answer';
  const s = createServer(async (req, res) => {
    for await (const _ of req);
    if (mode === 'drop') { req.socket.destroy(); return; }
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'llama-server process has terminated: exit status 1: cudaMalloc failed: out of memory', type: 'api_error' } }));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${s.address().port}`;
  const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-reconnect-'));
  cpSync(join(import.meta.dir, '..', 'demo-project'), cwd, { recursive: true });
  let waits = 0;
  const agent = new Agent({ url, model: URL_MODEL, cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: false, ctx: 32768, mode: 'edits', flows: false, ask: async () => ({ choice: 'yes' }), waitForServer: async () => { waits++; } });
  const notes = [];
  agent.on('note', (n) => notes.push(n));
  try {
    expect(await agent.send('hello')).toBe('error');
    expect(notes.find((n) => n.tone === 'error')?.text).toMatch(/^model server 500: .*out of memory/);
    expect(notes.some((n) => /stopped answering|restarting it/.test(n.text))).toBe(false);
    expect(waits).toBe(0);
    mode = 'drop';
    await agent.send('hello again');
    expect(waits).toBe(1); // a dropped connection: once, as before (after one quiet try: it is dropped every time)
  } finally { s.close(); }
});

// 13 Dec 2026: the M2's steps on hearth ended in errors the owner had to answer by asking again.
const STALL = 'The server stopped writing mid-answer (its connection dropped). Ask again: hearth sends it to another server.';
const dropsAgent = async (url) => {
  const { Agent } = await import('../src/agent/agent.mjs');
  const { systemPrompt } = await import('../src/agent/prompt.mjs');
  const { cpSync } = await import('node:fs');
  const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-drops-'));
  cpSync(join(import.meta.dir, '..', 'demo-project'), cwd, { recursive: true });
  let waits = 0;
  const agent = new Agent({ url, model: URL_MODEL, cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: false, ctx: 32768, mode: 'edits', flows: false, ask: async () => ({ choice: 'yes' }), waitForServer: async () => { waits++; } });
  const notes = [];
  agent.on('note', (n) => notes.push(n));
  return { agent, notes, waits: () => waits };
};

test('a step hearth ended because its server went quiet mid-answer is sent again once, with a line, and no reconnect', async () => {
  const fake = await startFakeServer([{ error: STALL }, { text: 'Hello again.' }]);
  try {
    const { agent, notes, waits } = await dropsAgent(fake.url);
    expect(await agent.send('hello')).toBe('done');
    expect(fake.requests.filter((r) => r.stream).length).toBe(2);
    expect(notes.filter((n) => /stopped writing mid-answer; sending this step again/.test(n.text)).length).toBe(1);
    expect(notes.some((n) => n.tone === 'error')).toBe(false);
    expect(waits()).toBe(0);
  } finally { await fake.close(); }
});

test('a step that stalls twice ends in the error: sent again only once', async () => {
  const fake = await startFakeServer([{ error: STALL }, { error: STALL }, { text: 'never asked for' }]);
  try {
    const { agent, notes } = await dropsAgent(fake.url);
    expect(await agent.send('hello')).toBe('error');
    expect(fake.requests.filter((r) => r.stream).length).toBe(2);
    expect(notes.filter((n) => /sending this step again/.test(n.text)).length).toBe(1);
    expect(notes.find((n) => n.tone === 'error')?.text).toMatch(/stopped writing mid-answer/);
  } finally { await fake.close(); }
});

test('a kept connection already closed (fails at once, before any word) is sent again with nothing said', async () => {
  let posts = 0;
  const s = createServer(async (req, res) => {
    for await (const _ of req);
    if (req.method !== 'POST') { res.writeHead(404); res.end(); return; }
    if (++posts === 1) { req.socket.destroy(); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: 'Hello.' }, finish_reason: null }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const { agent, notes, waits } = await dropsAgent(`http://127.0.0.1:${s.address().port}`);
    expect(await agent.send('hello')).toBe('done');
    expect(posts).toBe(2);
    expect(waits()).toBe(0);
    expect(notes.some((n) => /stopped answering|restarting it|connecting again/.test(n.text))).toBe(false);
  } finally { s.close(); }
});

// Small talk on an Ollama service (27 Oct 2026): no thinking first, and the tools the next message has, so that
// message reads only what is new (the service's template puts the tools at the top of the prompt).
test('a greeting on an Ollama service: answered with no thinking and with the same tools as the next message, which thinks', async () => {
  const { Agent } = await import('../src/agent/agent.mjs');
  const { systemPrompt } = await import('../src/agent/prompt.mjs');
  const { cpSync } = await import('node:fs');
  const f = await fakeOllamaChat((body, n) => ({ lines: [{ message: { role: 'assistant', content: n === 1 ? 'Hello! How can I help?' : 'Four.' }, done: false }, done()] }));
  const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-greet-'));
  cpSync(join(import.meta.dir, '..', 'demo-project'), cwd, { recursive: true });
  const model = { ...GENERIC_REMOTE, remote: { kind: 'openai', model: 'thinker:35b', ollama: '0.40.11' } };
  try {
    setEndpoint(f.url, { remote: true, kind: 'openai', key: null, model: 'thinker:35b', label: 'svc', ollama: true, numCtx: 65536, thinks: true, tools: true, family: 'qwen35' });
    const agent = new Agent({ url: f.url, model, cwd, system: systemPrompt({ cwd, git: 'test' }), thinking: true, effort: 'high', ctx: 65536, mode: 'edits', flows: false, verify: false, ask: async () => ({ choice: 'yes' }) });
    expect(await agent.send('hello')).toBe('done');
    const greet = f.bodies.find((b) => b.stream);
    expect(greet.think).toBe(false);
    expect(greet.tools?.length).toBeGreaterThan(0);
    await agent.send('what is 2 + 2? answer with one word');
    const next = f.bodies.filter((b) => b.stream).at(-1);
    expect(next.think).toBe(true);
    expect(next.tools.map((t) => t.function?.name)).toEqual(greet.tools.map((t) => t.function?.name));
    expect(next.messages[0]).toEqual(greet.messages[0]); // the same start: what was read is used again
  } finally { dropEndpoint(f.url); await f.close(); }
});

test('while Connect checks: the line says what was found, what it waits for and for how long, not only "checking…"', () => {
  const form = { ...openForm({}, {}), source: 'openai' };
  expect(rowNote({ ...form, test: { running: true, id: 1 } }, 'go')).toBe('reaching it, checking the key, asking for one word…');
  const waiting = { running: true, id: 1, steps: [{ ok: true, text: 'reached in 73 ms' }, { ok: true, text: 'model big:latest · 32k context' }], waiting: 'asking big:latest for one word (the service may first load it: up to 3 min)', secs: 42 };
  expect(rowNote({ ...form, test: waiting }, 'go')).toBe('✔ reached in 73 ms · ✔ model big:latest · 32k context · asking big:latest for one word (the service may first load it: up to 3 min)… 42 s · esc stops');
  expect(showValue({ ...form, test: waiting }, 'go')).toBe('checking…');
});

test('Memory sent (3 Oct 2026): one row behind More saves settings.json "memoryToRemote": the project\'s (the default) · all of it · none', () => {
  let f = moveRow(openForm({}), 'more', 1);
  expect(labels(f)).toContain('Memory sent');
  expect(showValue(f, 'memory')).toBe('the project’s');
  expect(rowNote(f, 'memory')).toBe('the project’s facts go with a conversation; facts about you stay on this Mac');
  expect(rowChanged(f, 'memory')).toBe(false);
  expect(savePlan(f, {}).memoryToRemote).toBeUndefined(); // nothing changed: nothing written
  f = moveRow(f, 'memory', 1);
  expect([showValue(f, 'memory'), rowNote(f, 'memory'), rowChanged(f, 'memory')]).toEqual(['all of it', 'every fact goes with a conversation, about you too', true]);
  f = moveRow(f, 'memory', 1);
  expect([showValue(f, 'memory'), rowNote(f, 'memory')]).toEqual(['none', 'no memory goes with the first step of a conversation']);
  expect(moveRow(f, 'memory', 1).memory).toBe('none'); // stops at the end
  expect(savePlan(f, {}).memoryToRemote).toBe('none');
  expect(rowNote(moveRow(f, 'more', -1), 'more')).toBe('memory sent none');
  // a saved choice opens as it was
  const g = openForm({ memoryToRemote: 'all' });
  expect([showValue(g, 'memory'), rowChanged(g, 'memory')]).toEqual(['all of it', false]);
});

test('enter connects once hearth has what Connect needs (its key); Connect · Save only share the last row', async () => {
  const { formReady } = await import('../src/app/remote-form.mjs');
  // no key yet: not ready (its door turns every call away without one); enter edits the rows, as before
  const fresh = openForm({});
  expect(formReady(fresh)).toBe(false);
  const f = { ...fresh, keys: { ...fresh.keys, hearth: 'hc_test0123456789' } };
  expect(formReady(f)).toBe(true);
  expect(f.action).toBe('connect');
  expect(rowNote(f, 'go')).toBe('checks it answers, saves it, then this window uses hearth-4.0 there');
  // → on the last row picks Save only, ← Connect again
  const save = moveRow(f, 'go', 1);
  expect(save.action).toBe('save');
  expect(rowNote(save, 'go')).toBe('keeps it, without connecting · nothing connects yet');
  expect(moveRow(save, 'go', -1).action).toBe('connect');
  // saved and in use: ready from the start, its key kept where it was
  const on = { remote: { ...toProfile(f), use: true }, remotes: { hearth: toProfile(f) } };
  expect(formReady(openForm(on, { on: true }))).toBe(true);
  expect(rowNote(moveRow(openForm(on, { on: true }), 'go', 1), 'go')).toBe('keeps it · Connect uses it now');
});

