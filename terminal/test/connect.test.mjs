// `hearth connect`: your hearth API key, typed in a line (the installer's last step runs it). The key is checked like
// /remote's Connect, and only a good answer is saved: settings.json says hearth is on, the key goes to the key file,
// and nothing is downloaded. All in a throwaway home, against a stand-in for hearth (its address saved in
// settings.json, as a changed address would be), never hearth itself.
import { test, expect, beforeEach } from 'bun:test';
import { mkdtempSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startFakeServer } from './fake-server.mjs';

const home = mkdtempSync(join(tmpdir(), 'hearth-code-connect-home-'));
process.env.HEARTH_CODE_HOME ??= home;
process.env.HEARTH_CODE_REMOTE_KEYSTORE = 'file';
const { connectCli, parseConnectArgs } = await import('../src/app/connect-cli.mjs');
const { loadSettings, saveSettings } = await import('../src/app/store.mjs');
const { readKey, HOME } = await import('../../models/index.mjs');

const KEY = ['hc', 'test-connect-0123456789'].join('_');
const run = async (argv, { ask = null } = {}) => {
  const lines = [];
  const code = await connectCli(argv, { settings: loadSettings(), ask, out: (t) => lines.push(t), err: (t) => lines.push(t) });
  return { code, text: lines.join('') };
};
// A typed-in conversation: each question takes the next answer.
const typed = (...answers) => ({ line: async () => answers.shift() ?? '', secret: async () => answers.shift() ?? '' });
// hearth at the stand-in's address (as settings.json keeps a hearth address that is not the usual one).
const hearthAt = (url) => saveSettings({ remotes: { hearth: { source: 'hearth', kind: 'llama', connect: 'http', address: url, port: null, model: '', context: 0, key: false, keyEnd: '', keyId: 'hearth' } } });

beforeEach(() => {
  rmSync(join(HOME, 'settings.json'), { force: true });
  rmSync(join(HOME, 'remote-keys.json'), { force: true });
});

test('runs in a throwaway home', () => { expect(HOME).toBe(process.env.HEARTH_CODE_HOME); expect(HOME).not.toContain('.hearth-code'); });

test('the words after "hearth connect": the key, a model, --save-anyway; an address is no longer one of them', () => {
  expect(parseConnectArgs(['--key', 'k'])).toMatchObject({ key: 'k', bad: [] });
  expect(parseConnectArgs(['--model', 'm', '--save-anyway'])).toMatchObject({ model: 'm', saveAnyway: true, bad: [] });
  expect(parseConnectArgs([]).key).toBe(undefined); // asked for
  expect(parseConnectArgs(['10.0.0.5:60009']).bad).toEqual(['10.0.0.5:60009']);
  expect(parseConnectArgs(['--wat']).bad).toEqual(['--wat']);
  expect(parseConnectArgs(['-h']).help).toBe(true);
});

test('--help says what it does; an unknown word says so and saves nothing', async () => {
  const help = await run(['--help']);
  expect(help.code).toBe(0);
  expect(help.text).toContain('hearth connect: save your hearth API key');
  const bad = await run(['10.0.0.5:60009']);
  expect(bad.code).toBe(2);
  expect(bad.text).toContain('I do not know "10.0.0.5:60009"');
  expect(existsSync(join(HOME, 'settings.json'))).toBe(false);
});

test('a good key: checked, then saved with hearth on and the key kept in the key file only', async () => {
  const fake = await startFakeServer([{ text: 'ready' }], { key: KEY, props: true });
  try {
    hearthAt(fake.url);
    const { code, text } = await run(['--key', KEY]);
    expect(text).toContain('✓ Saved: hearth code runs on');
    expect(code).toBe(0);
    const s = loadSettings();
    expect(s.remote).toMatchObject({ use: true, source: 'hearth', key: true, keyId: 'hearth', keyEnd: KEY.slice(-4) });
    expect(readKey('hearth')).toBe(KEY);
    expect(readFileSync(join(HOME, 'settings.json'), 'utf8')).not.toContain(KEY);
    expect(fake.seen.some((x) => x.auth === `Bearer ${KEY}`)).toBe(true);
  } finally { await fake.close(); }
});

test('a wrong key saves nothing and says so', async () => {
  const fake = await startFakeServer([{ text: 'ready' }], { key: KEY, props: true });
  try {
    hearthAt(fake.url);
    const { code, text } = await run(['--key', ['hc', 'wrong-key-0123456789'].join('_')]);
    expect(code).toBe(1);
    expect(text).toContain('✗');
    expect(text).toContain('Nothing saved');
    expect(loadSettings().remote?.use).not.toBe(true);
    expect(readKey('hearth')).toBe(null);
  } finally { await fake.close(); }
});

test('asked in a terminal: the hidden key, and another try after a wrong one', async () => {
  const fake = await startFakeServer([{ text: 'ready' }, { text: 'ready' }], { key: KEY, props: true });
  try {
    hearthAt(fake.url);
    // a wrong key, "try another" (yes), then the right one
    const { code, text } = await run([], { ask: typed(['hc', 'wrong-key-0123456789'].join('_'), 'y', KEY) });
    expect(code).toBe(0);
    expect(text).toContain('✓ Saved');
    expect(readKey('hearth')).toBe(KEY);
  } finally { await fake.close(); }
});

test('hearth not answering: nothing saved, unless --save-anyway', async () => {
  const fake = await startFakeServer([], { key: KEY, props: true });
  const url = fake.url;
  await fake.close(); // the address now answers nothing
  hearthAt(url);
  const off = await run(['--key', KEY]);
  expect(off.code).toBe(1);
  expect(off.text).toContain('--save-anyway keeps it');
  expect(readKey('hearth')).toBe(null);
  const kept = await run(['--key', KEY, '--save-anyway']);
  expect(kept.code).toBe(0);
  expect(readKey('hearth')).toBe(KEY);
  expect(loadSettings().remote).toMatchObject({ use: true, source: 'hearth' });
});

test('no terminal and no key: a plain message, nothing saved; a key with a space is refused before anything is sent', async () => {
  const none = await run([]);
  expect(none.code).toBe(2);
  expect(none.text).toContain('give the key (--key, or --key-stdin)');
  const spaced = await run(['--key', 'hc_has a space']);
  expect(spaced.code).toBe(2);
  expect(spaced.text).toContain('a space or a line break');
  expect(existsSync(join(HOME, 'settings.json'))).toBe(false);
});

test('nothing is downloaded: no model files come into the home', async () => {
  const fake = await startFakeServer([{ text: 'ready' }], { key: KEY, props: true });
  try {
    hearthAt(fake.url);
    expect((await run(['--key', KEY])).code).toBe(0);
    expect(readdirSync(HOME).filter((f) => /models|engine|\.gguf$/.test(f))).toEqual([]);
  } finally { await fake.close(); }
});
