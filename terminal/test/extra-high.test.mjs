// Extra high on hearth (22 Dec 2026, the owner: "does qwen 4 / hearth 4.0 have an extra mode?", then "add extra high everywhere and
// ensure it all aligns and adjusts correctly"; picks "5 buttons, Extra = xhigh" and "8,192 tokens"). hearth 4.0's model, Qwen 4, has
// four levels of its own (off, low, high, xhigh) and no medium: until now hearth code's Medium and High both reached its high (same
// level, same 2,048 a step), and nothing reached its xhigh. Now the five buttons each do something of their own, the same five as
// hearth's website and API.
import { test, expect, afterAll } from 'bun:test';
import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { connectRemote, dropEndpoint, effortBudget, remoteModel, setEndpoint, thinkingLevel, DEFAULT_REMOTE, HEARTH_EXTRA_THINK, HEARTH_THINK } from '../../models/index.mjs';
import { streamChat } from '../src/agent/client.mjs';
import { Agent } from '../src/agent/agent.mjs';
import { effortWord } from '../src/app/slash-setup.mjs';

const KEY = 'hk_test-extra-high-key-0123456789abcdef';
const drain = async (it) => { const out = []; for await (const e of it) out.push(e); return out; };
// A stand-in for hearth's door: hearth-4.0 that thinks and takes tools; each chat's body is kept.
function door() {
  const seen = [];
  const s = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    const json = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.headers.authorization !== `Bearer ${KEY}`) return json(401, { error: "That key isn't one of hearth's." });
    const p = req.url.replace(/^\/door/, '');
    if (p === '/api/version') return json(200, { version: '0.40.0' });
    if (p === '/v1/models') return json(200, { object: 'list', data: [{ id: 'hearth-4.0', object: 'model', owned_by: 'hearth', role: 'code', capabilities: ['completion', 'tools', 'thinking'] }] });
    if (p === '/api/tags') return json(200, { models: [{ name: 'hearth-4.0', model: 'hearth-4.0', size: 0, digest: '', details: { format: 'gguf', family: '', parameter_size: '35B' }, role: 'code', capabilities: ['completion', 'tools', 'thinking'] }] });
    if (p === '/api/ps') return json(200, { models: [{ name: 'hearth-4.0', model: 'hearth-4.0', size: 0, digest: '', context_length: 262144 }] });
    if (p === '/api/show') return json(200, { details: {}, model_info: { 'general.basename': 'hearth', 'general.context_length': 262144 }, capabilities: ['completion', 'tools', 'thinking'] });
    if (p === '/api/chat') {
      seen.push(JSON.parse(b || '{}'));
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.write(`${JSON.stringify({ model: 'hearth-4.0', message: { role: 'assistant', content: 'Done.' }, done: false })}\n`);
      res.end(`${JSON.stringify({ model: 'hearth-4.0', message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 10, eval_count: 2 })}\n`);
      return;
    }
    json(404, { error: 'Not found.' });
  });
  return new Promise((ok) => s.listen(0, '127.0.0.1', () => ok({ base: `http://127.0.0.1:${s.address().port}/door`, seen, close: () => new Promise((d) => { s.closeAllConnections?.(); s.close(d); }) })));
}
const open = [];
afterAll(async () => { for (const d of open) await d.close(); });
const hearthRemote = (base) => ({ ...DEFAULT_REMOTE, source: 'hearth', kind: 'openai', connect: 'http', address: `${base}/v1`, model: 'hearth-4.0', key: true, keyEnd: 'cdef', keyId: 'hearth' });
const HEARTH = remoteModel({ source: 'hearth', kind: 'openai', model: 'hearth-4.0' }, { model: 'hearth-4.0' });

test('hearth has five levels: Off, Low, Medium, High and Extra high, and Extra high is the model\'s xhigh', () => {
  expect(HEARTH.thinkingLevels.map((l) => [l.id, l.label, l.effort])).toEqual([['off', 'Off', null], ['low', 'Low', 'low'], ['medium', 'Medium', 'medium'], ['high', 'High', 'high'], ['extra', 'Extra high', 'xhigh']]);
  // Medium stays where it starts.
  expect(HEARTH.thinkingEffort).toBe('medium');
  // What each says it does: High's note no longer says it's the xhigh (that was hearth 3.0's 27b); Extra high says how much.
  expect(HEARTH.thinkingLevels.find((l) => l.id === 'high').note).not.toMatch(/xhigh/);
  expect(HEARTH.thinkingLevels.find((l) => l.id === 'extra').note).toContain('8,192');
  // Named for one server it is hearth all the same.
  expect(remoteModel({ source: 'machine', kind: 'openai', model: 'hearth-4.0@poseidon' }, { model: 'hearth-4.0@poseidon', ollama: { known: true, thinking: true, chat: true, id: 'hearth-4.0@poseidon', family: '' } }).thinkingLevels.map((l) => l.id)).toEqual(['off', 'low', 'medium', 'high', 'extra']);
});

test('Extra high may think 8,192 tokens a step; the other levels keep the owner\'s 2,048', () => {
  expect([HEARTH_THINK, HEARTH_EXTRA_THINK]).toEqual([2048, 8192]);
  const m = { ...HEARTH, remote: { model: 'hearth-4.0' } };
  expect(['off', 'low', 'medium', 'high', 'extra'].map((e) => effortBudget(m, e))).toEqual([2048, 2048, 2048, 2048, 8192]);
});

test('a step at Extra high asks the door for xhigh; High for high, Medium for medium, Off for none', async () => {
  const d = await door();
  open.push(d);
  const c = await connectRemote(hearthRemote(d.base), { key: KEY });
  try {
    const model = { ...remoteModel(hearthRemote(d.base), { model: 'hearth-4.0' }), remote: { model: 'hearth-4.0' } };
    for (const effort of ['extra', 'high', 'medium', 'low']) {
      const lv = thinkingLevel(model, true, effort);
      await drain(streamChat({ url: c.url, conversation: 'c1', messages: [{ role: 'user', content: 'fix it' }], thinking: Boolean(lv.effort), effort: lv.id, model, sampling: {}, maxTokens: 4096 }));
    }
    await drain(streamChat({ url: c.url, conversation: 'c1', messages: [{ role: 'user', content: 'fix it' }], thinking: false, model, sampling: {}, maxTokens: 4096 }));
    expect(d.seen.map((b) => b.think)).toEqual(['xhigh', 'high', 'medium', 'low', false]);
  } finally {
    dropEndpoint(c.url);
  }
});

test('High and Extra high think fully on a routine step; Medium and Low keep the short routine think', () => {
  const url = 'http://127.0.0.1:9/extra-high-room';
  setEndpoint(url, { remote: true, kind: 'openai', ollama: true, hearth: true, model: 'hearth-4.0' });
  try {
    const room = (effort) => {
      const a = new Agent({ url, model: { ...HEARTH, remote: { model: 'hearth-4.0' } }, cwd: realpathSync(tmpdir()), system: 'x', ctx: 131072, thinking: true, effort, memory: false, way: 'model' });
      a.routineStep = () => true;
      return a.thinkRoom(1000);
    };
    expect(['low', 'medium', 'high', 'extra'].map(room)).toEqual([512, 512, 2048, 8192]);
  } finally {
    dropEndpoint(url);
  }
});

test('/effort takes a level by its own name; "extra", "extra high", "xhigh" and "max" are Extra high on hearth, the old names elsewhere', () => {
  const levels = HEARTH.thinkingLevels;
  expect(['off', 'low', 'medium', 'high', 'extra', 'Extra high', 'extra-high', 'xhigh', 'MAX'].map((w) => effortWord(w, levels))).toEqual(['off', 'low', 'medium', 'high', 'extra', 'extra', 'extra', 'extra', 'extra']);
  // A model without those levels: "off" is low and "xhigh" is high, as they always were.
  const plain = [{ id: 'low' }, { id: 'medium' }, { id: 'high' }];
  expect(['off', 'xhigh', 'high', 'extra'].map((w) => effortWord(w, plain))).toEqual(['low', 'high', 'high', 'extra']);
});
