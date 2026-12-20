// /logout (20 Dec 2026, the owner: "can we add a /logout command to hearth code, so it can log out the acct?",
// "All sign-ins"): one command signs out of every account — the MCP servers signed in at an address (hearth's
// tools and any other, mcp-auth.mjs), hearth's key (dropHearthKey) and the Claude API key in use (dropSavedKey).
// A window running on hearth or the Claude API comes back to a model on this Mac when one is ready.
import { test, expect, beforeEach } from 'bun:test';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

process.env.HEARTH_CODE_REMOTE_KEYSTORE = 'file';
delete process.env.HEARTH_CODE_REMOTE_KEY;
const { HOME, readKey, saveSecret, readSecret } = await import('../../models/index.mjs');
const { dropSavedKey } = await import('../src/app/claude-keys.mjs');
const { dropHearthKey } = await import('../src/app/hearth-tools.mjs');
const { serverOf, readServers, mcpFile } = await import('../src/app/mcp-store.mjs');
const { signedIn } = await import('../src/app/mcp-auth.mjs');
const { loadSettings } = await import('../src/app/store.mjs');
const { MODEL_COMMANDS } = await import('../src/app/slash-model.mjs');
const { slashPart } = await import('../src/app/app-slash.mjs');

const FILE = join(HOME, 'settings.json');
const KEYS = join(HOME, 'remote-keys.json');
// Stand-in keys in the real shape, built here so no key-like text sits in the file (the repo check's secrets scan).
const sk = (...rest) => ['sk', 'ant', ...rest].join('-');
const hk = (...rest) => ['hk', ...rest].join('-');
const A = sk('api03', 'stand', 'in', 'key', 'for', 'account', 'a', 'AAAA');
const HK = hk('stand-in-key-for-account-a');
const CLAUDE = { source: 'claude', address: '', port: null, connect: 'https', kind: 'claude', model: 'claude-opus-5-5', context: 0, key: true, keyEnd: 'AAAA', keyId: 'claude' };
const HEARTH = { source: 'hearth', address: 'https://employee.hearth.monster/door/v1', port: null, connect: 'https', kind: 'openai', model: '', context: 0, key: true, keyEnd: 'a-a', keyId: 'hearth' };
const file = () => JSON.parse(readFileSync(FILE, 'utf8'));

const signInto = (server) => saveSecret(JSON.stringify({ tokens: { access_token: 'stand-in-token' }, at: Date.now() }), `${server.keyId}-signin`, `hearth code MCP sign-in · ${server.name}`);
const notes = (self) => self.notes.map((n) => n.text).join('\n');
// A window stand-in: the parts /logout touches — settings, the note line, and /model's pickHere.
function window({ settings = {}, model = null } = {}) {
  const self = {
    busy: false, settings, notes: [], picked: null, mcp: [],
    busyNote: () => self.busy,
    flash: (t) => self.notes.push({ type: 'note', text: t }),
    push: (n) => self.notes.push(n),
    pickHere: (m) => { self.picked = m; },
    localModelRef: { current: model },
    agent: { mcpStale: false },
    mcpHub: { start: (name) => self.mcp.push(name) },
    runSlashFn: async (fn) => slashPart(self).runSlashFn(fn),
  };
  return self;
}

beforeEach(() => {
  rmSync(FILE, { force: true });
  writeFileSync(KEYS, JSON.stringify({}));
  rmSync(mcpFile(), { force: true });
});

test('dropSavedKey takes the Claude API key in use out of the Keychain, the list and the saved set-up', () => {
  writeFileSync(KEYS, JSON.stringify({ claude: A }));
  writeFileSync(FILE, JSON.stringify({ remote: { ...CLAUDE, use: true }, remotes: { claude: CLAUDE } }));
  expect(readKey('claude')).toBe(A);
  const removed = dropSavedKey();
  expect(removed).toMatchObject({ id: 'claude', end: 'AAAA' });
  expect(readKey('claude')).toBe(null);
  expect(file().claudeKeys).toEqual([]);
  expect(file().remotes.claude.key).toBe(false);
  expect(file().remote.key).toBe(false);
  expect(dropSavedKey()).toBe(null); // nothing left: null, and nothing written twice
});

test('dropHearthKey takes hearth’s key out of the Keychain and the saved set-up, and says when none was saved', () => {
  writeFileSync(KEYS, JSON.stringify({ hearth: HK }));
  writeFileSync(FILE, JSON.stringify({ remote: { ...HEARTH, use: true }, remotes: { hearth: HEARTH } }));
  expect(readKey('hearth')).toBe(HK);
  expect(dropHearthKey()).toBe(true);
  expect(readKey('hearth')).toBe(null);
  expect(file().remotes.hearth.key).toBe(false);
  expect(file().remote.key).toBe(false);
  expect(dropHearthKey()).toBe(false);
});

test('/logout signs out of a signed-in MCP server, the hearth key and the Claude API key, and a window on the Claude API notes the missing model', async () => {
  const gh = serverOf('github', { url: 'https://example.test/mcp', auth: 'oauth' });
  writeFileSync(mcpFile(), `${JSON.stringify({ servers: { github: { url: 'https://example.test/mcp', auth: 'oauth' } } }, null, 2)}\n`);
  writeFileSync(KEYS, JSON.stringify({ claude: A, hearth: HK })); // first: the sign-in and the keys share the key file
  signInto(gh);
  writeFileSync(FILE, JSON.stringify({ remote: { ...CLAUDE, use: true }, remotes: { claude: CLAUDE, hearth: HEARTH } }));
  expect(signedIn(serverOf('github', { url: 'https://example.test/mcp', auth: 'oauth' }))).toBe(true);
  const self = window({ settings: loadSettings() }); // the window's own view: on the Claude API
  await self.runSlashFn('/logout');
  expect(readKey('claude')).toBe(null);
  expect(readKey('hearth')).toBe(null);
  expect(readSecret(`${gh.keyId}-signin`)).toBe(null);
  expect(readServers().servers).toHaveLength(1); // the server itself stays; only its sign-in goes
  expect(signedIn(serverOf('github', { url: 'https://example.test/mcp', auth: 'oauth' }))).toBe(false);
  expect(self.mcp).toEqual(['github']); // its hub restarts so the tools drop out
  expect(self.agent.mcpStale).toBe(true);
  const text = notes(self);
  expect(text).toContain('Signed out of github');
  expect(text).toContain('hearth');
  expect(text).toContain('the Claude API key');
  expect(text).toContain('No model is ready on this Mac yet'); // the window was on the Claude API
  expect(self.picked).toBe(null);
  expect(file().remotes.claude.key).toBe(false);
  expect(file().remotes.hearth.key).toBe(false);
});

test('/logout with nothing signed in says so, and changes nothing', async () => {
  const self = window();
  await self.runSlashFn('/logout');
  expect(notes(self)).toContain('signed in nowhere');
  expect(self.picked).toBe(null);
  expect(JSON.parse(readFileSync(KEYS, 'utf8'))).toEqual({}); // no key was saved or taken
});

test('/logout while a turn is running says to wait first', async () => {
  const self = window();
  self.busy = true;
  await self.runSlashFn('/logout');
  expect(notes(self)).toContain('Wait for hearth code to finish');
});

test('the command is in the model group and found by typing /log anywhere', async () => {
  expect(MODEL_COMMANDS).toContain('logout');
  const { COMMANDS, matchCommands } = await import('../src/app/commands.mjs');
  expect(COMMANDS.some((c) => c.name === 'logout')).toBe(true);
  expect(matchCommands('/log', { room: 21 }).map((c) => c.name)).toEqual(['logout']);
});