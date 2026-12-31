// A picture question through the Mcp tool (agent-mcp.mjs runMcp): hearth's door reads a conversation's
// pictures for models that cannot see them, and the note that stands in for one carries its id. A model
// that asks the picture reader — the door's own look_at_picture, the bare name, or an MCP spelling of
// either — gets its question answered, not a "There is no MCP tool" dead end (30 Dec 2026: twelve
// conversations tried hearth_look_at_picture and were told it does not exist). Sample data only.
import { test, expect, afterAll } from 'bun:test';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.HEARTH_CODE_HOME = mkdtempSync(join(tmpdir(), 'hearth-code-mcp-picture-home-'));
process.env.HEARTH_CODE_REMOTE_KEYSTORE = 'file';
const { Agent } = await import('../src/agent/agent.mjs');
const { setEndpoint, dropEndpoint, URL_MODEL } = await import('../../models/index.mjs');

// A stand-in door: answers the picture question for the picture it kept, as the real door does.
const door = Bun.serve({
  port: 0,
  fetch: (req) => {
    const u = new URL(req.url);
    if (req.method === 'POST' && u.pathname === '/api/look') {
      return req.json().then((b) => (b?.id === 'abc1234567'
        ? Response.json({ ok: true, text: 'The "Runs on" popup is at x=412, y=233.' })
        : Response.json({ ok: false, text: "That picture isn't kept any more. Ask the person to send it again." })));
    }
    return new Response('not found', { status: 404 });
  },
});
const endpoint = { remote: true, hearth: true, key: 'test-key', model: 'hearth', label: 'standin door' };
const agentOf = () => {
  setEndpoint(door.url, endpoint);
  return new Agent({ url: door.url, model: URL_MODEL, cwd: realpathSync(tmpdir()), system: 'x', thinking: false, flows: false });
};
const ask = (tool, args) => ({ name: 'Mcp', args: JSON.stringify({ tool, arguments: args }) });
afterAll(() => door.stop());

test('the door\'s picture question reaches the picture reader, and its answer comes back as the tool\'s', async () => {
  const agent = agentOf();
  try {
    const out = await agent.runMcp(ask('hearth_look_at_picture', { id: 'abc1234567', question: 'where is the popup?' }));
    expect(out.text).toContain('The "Runs on" popup is at x=412, y=233.');
    expect(out.error).toBeFalsy();
    // The bare name, and the MCP spellings, go the same way.
    for (const tool of ['look_at_picture', 'mcp__hearth__look_at_picture', 'mcp__hearth-code__look_at_picture']) {
      const again = await agent.runMcp(ask(tool, { id: 'abc1234567', question: 'what colour is it?' }));
      expect(again.text).toContain('x=412');
    }
    // A call to the tool by name, with its arguments as they stand.
    const direct = await agent.runMcp({ name: 'hearth_look_at_picture', args: JSON.stringify({ id: 'abc1234567', question: 'and now?' }) });
    expect(direct.text).toContain('x=412');
  } finally {
    dropEndpoint(door.url);
  }
});

test('a picture question with no id, or no question, is said plainly', async () => {
  const agent = agentOf();
  try {
    const noId = await agent.runMcp(ask('hearth_look_at_picture', { question: 'where is the popup?' }));
    expect(noId.error).toBe(true);
    expect(noId.text).toContain('needs the picture');
    const noQ = await agent.runMcp(ask('hearth_look_at_picture', { id: 'abc1234567' }));
    expect(noQ.error).toBe(true);
    expect(noQ.text).toContain('needs the picture');
  } finally {
    dropEndpoint(door.url);
  }
});

test('what the picture reader cannot answer goes back as it said it', async () => {
  const agent = agentOf();
  try {
    const out = await agent.runMcp(ask('hearth_look_at_picture', { id: 'zzzzzzzzzz', question: 'what colour?' }));
    expect(out.error).toBe(true);
    expect(out.text).toContain("That picture isn't kept any more");
  } finally {
    dropEndpoint(door.url);
  }
});

test('a server that does not read pictures is told the tool is not there, as before', async () => {
  const plain = Bun.serve({ port: 0, fetch: () => new Response('not found', { status: 404 }) });
  setEndpoint(plain.url, { remote: true, kind: 'openai', key: 'test-key', model: 'coder:30b' });
  const agent = new Agent({ url: plain.url, model: URL_MODEL, cwd: realpathSync(tmpdir()), system: 'x', thinking: false, flows: false });
  try {
    const out = await agent.runMcp(ask('hearth_look_at_picture', { id: 'abc1234567', question: 'where is the popup?' }));
    expect(out.error).toBe(true);
    expect(out.text).toMatch(/There is no MCP tool|No MCP tool/);
  } finally {
    dropEndpoint(plain.url);
    plain.stop();
  }
});
