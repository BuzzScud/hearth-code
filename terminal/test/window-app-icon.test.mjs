// The hearth code app icon (29 Dec 2026, the owner: "the terminal shows when I click it and I don't want that // make it
// better and seamless"): the window clicked in Finder, the Dock or Applications starts hearth itself (main.rs host mode), so
// the server hands it the page's address instead of opening a window (server.mjs runWindow host), and the window asks once
// to put itself in /Applications (applications.mjs, apps-card.js).
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { runWindow, windowApp } from '../src/window/server.mjs';
import { shouldAsk, addToApplications, opensByItself, isOurs, bundleId, oldLauncherPlaces, toTrash } from '../src/window/applications.mjs';

const plist = (id, more = '') => `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n  <key>CFBundleIdentifier</key><string>${id}</string>\n${more}</dict></plist>\n`;
// A pretend app bundle: its Info.plist and its program.
function bundle(at, id, { host = true } = {}) {
  mkdirSync(join(at, 'Contents', 'MacOS'), { recursive: true });
  writeFileSync(join(at, 'Contents', 'Info.plist'), plist(id, host ? '  <key>HearthCodeHost</key><true/>\n' : ''));
  const exe = join(at, 'Contents', 'MacOS', 'hearth-code-window');
  writeFileSync(exe, '#!/bin/sh\n');
  chmodSync(exe, 0o755);
  return at;
}
// The stand-in app: says it is there, writes the environment it got, and waits until its terminal closes.
function standIn(dir) {
  const stand = join(dir, 'stand-in.mjs');
  writeFileSync(stand, `
    import net from 'node:net';
    import { writeFileSync } from 'node:fs';
    writeFileSync(${JSON.stringify(join(dir, 'env.json'))}, JSON.stringify(process.env));
    const s = net.connect(process.env.HEARTH_CODE_WINDOW_SOCK);
    s.on('connect', () => s.write(JSON.stringify({ t: 'hi', key: process.env.HEARTH_CODE_WINDOW_KEY }) + '\\n' + JSON.stringify({ t: 'state', now: Date.now(), order: [], items: {}, input: { value: '', cursor: 0 }, live: { phase: 'idle' } }) + '\\n'));
    process.on('SIGHUP', () => process.exit(0));
    process.stdin.on('end', () => process.exit(0));
    setInterval(() => {}, 1000);
  `);
  return stand;
}

test('started by the window itself, the server says the address on its output, opens no window, and the window closing ends it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'window-host-'));
  // a window program that would leave a mark if it were started
  const mark = join(dir, 'window-started');
  const fake = join(dir, 'fake-window.sh');
  writeFileSync(fake, `#!/bin/sh\ntouch ${JSON.stringify(mark)}\n`);
  chmodSync(fake, 0o755);
  const hostIn = new PassThrough();
  let said = '';
  const done = runWindow({ folder: dir, command: [process.execPath, standIn(dir)], env: { ...process.env, HEARTH_CODE_WINDOW_HOST: '1', HEARTH_CODE_WINDOW_APP: fake }, hostIn, hostOut: (t) => { said += t; }, say: () => {} });
  for (let i = 0; i < 120 && !said.includes('hearth-window-url'); i++) await Bun.sleep(25);
  const url = /^hearth-window-url (\S+)$/m.exec(said)?.[1];
  expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?t=[0-9a-f]+$/);
  expect(said).toMatch(/^hearth-window-title hearth code — /m);
  expect((await fetch(url)).status).toBe(200);
  // the app in its tab does not think it is the window's own hearth (it would open no window of its own after it)
  for (let i = 0; i < 120 && !existsSync(join(dir, 'env.json')); i++) await Bun.sleep(25);
  expect(JSON.parse(readFileSync(join(dir, 'env.json'), 'utf8')).HEARTH_CODE_WINDOW_HOST).toBe(undefined);
  await Bun.sleep(200);
  expect(existsSync(mark)).toBe(false);
  hostIn.end(); // the window closed
  expect(await done).toBe(0);
});

test('the window asks once to go in Applications: Add copies it, Not now and Never stop the asking', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'window-apps-'));
  const built = bundle(join(dir, 'hearth code Window.app'), 'dev.hearth-code.window');
  const target = join(dir, 'Applications', 'hearth code.app');
  const added = [], saved = [];
  const hostIn = new PassThrough();
  let said = '';
  const env = { ...process.env, HEARTH_CODE_WINDOW_HOST: '1', HEARTH_CODE_APPLICATIONS_TEST: '1', HEARTH_CODE_APPLICATIONS: '' };
  const apps = { built, target, settings: {}, add: async (o) => { added.push(o); return { ok: true, text: 'hearth code is in Applications' }; }, save: (p) => saved.push(p) };
  const done = runWindow({ folder: dir, command: [process.execPath, standIn(dir)], env, hostIn, hostOut: (t) => { said += t; }, say: () => {}, apps });
  for (let i = 0; i < 120 && !said.includes('hearth-window-url'); i++) await Bun.sleep(25);
  const url = /^hearth-window-url (\S+)$/m.exec(said)[1];
  const page = await (await fetch(url)).text();
  expect(page).toContain('Add hearth code to Applications?');
  const open = async () => {
    const got = [];
    const ws = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?'));
    ws.onmessage = (e) => got.push(JSON.parse(e.data));
    await new Promise((r) => { ws.onopen = r; });
    await Bun.sleep(150);
    return { ws, got };
  };
  const a = await open();
  expect(a.got.find((m) => m.t === 'apps')).toEqual({ t: 'apps', ask: true });
  a.ws.send(JSON.stringify({ t: 'apps', do: 'add' }));
  for (let i = 0; i < 80 && !a.got.some((m) => m.t === 'apps' && m.done); i++) await Bun.sleep(25);
  expect(a.got.filter((m) => m.t === 'apps').map((m) => m.busy ? 'busy' : m.done ? 'done' : 'ask')).toEqual(['ask', 'busy', 'done']);
  expect(added).toEqual([{ built, target }]);
  // asked no more in this window
  const b = await open();
  expect(b.got.some((m) => m.t === 'apps')).toBe(false);
  a.ws.close(); b.ws.close();
  hostIn.end();
  expect(await done).toBe(0);
  // Never: saved in settings, and the card goes
  const hostIn2 = new PassThrough();
  said = '';
  const done2 = runWindow({ folder: dir, command: [process.execPath, standIn(dir)], env, hostIn: hostIn2, hostOut: (t) => { said += t; }, say: () => {}, apps: { ...apps } });
  for (let i = 0; i < 120 && !said.includes('hearth-window-url'); i++) await Bun.sleep(25);
  const url2 = /^hearth-window-url (\S+)$/m.exec(said)[1];
  const got = [];
  const ws = new WebSocket(url2.replace('http://', 'ws://').replace('/?', '/ws?'));
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  for (let i = 0; i < 80 && !got.some((m) => m.t === 'apps'); i++) await Bun.sleep(25);
  ws.send(JSON.stringify({ t: 'apps', do: 'never' }));
  for (let i = 0; i < 80 && !got.some((m) => m.t === 'apps' && m.ask === false); i++) await Bun.sleep(25);
  expect(saved).toEqual([{ applicationsAsk: 'never' }]);
  ws.close();
  hostIn2.end();
  expect(await done2).toBe(0);
});

test('when the window asks to go in Applications', () => {
  const dir = mkdtempSync(join(tmpdir(), 'apps-ask-'));
  const built = bundle(join(dir, 'built.app'), 'dev.hearth-code.window');
  const old = bundle(join(dir, 'old.app'), 'dev.hearth-code.window', { host: false });
  const target = join(dir, 'hearth code.app');
  const env = { HEARTH_CODE_APPLICATIONS_TEST: '1', NODE_ENV: 'test' };
  const ask = (o) => shouldAsk({ built, target, env, platform: 'darwin', ...o });
  expect(ask()).toBe(true);
  expect(ask({ platform: 'linux' })).toBe(false);
  expect(ask({ later: true })).toBe(false); // Not now, in this window
  expect(ask({ settings: { applicationsAsk: 'never' } })).toBe(false);
  expect(ask({ env: { ...env, HEARTH_CODE_APPLICATIONS: 'off' } })).toBe(false);
  expect(ask({ env: { NODE_ENV: 'test' } })).toBe(false); // never in the tests by itself
  expect(ask({ built: old })).toBe(false); // a window from before 29 Dec could not open hearth by itself
  expect(ask({ built: join(dir, 'none.app') })).toBe(false);
  bundle(target, 'dev.hearth-code.window');
  expect(ask()).toBe(false); // there already
  expect(opensByItself(built)).toBe(true);
  expect(isOurs(target)).toBe(true);
  expect(bundleId(join(dir, 'none.app'))).toBe(null);
});

test('Add copies the window into Applications, tells Launch Services, and sends the old launcher to the Trash', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'apps-add-'));
  const home = join(dir, 'home');
  const built = bundle(join(dir, 'built.app'), 'dev.hearth-code.window');
  writeFileSync(join(built, 'Contents', 'MacOS', 'hearth-code-window'), '#!/bin/sh\necho new\n');
  mkdirSync(join(dir, 'Applications'));
  const target = join(dir, 'Applications', 'hearth code.app');
  const launcher = bundle(join(home, 'Desktop', 'hearth code.app'), 'com.hearthcode.launcher', { host: false });
  const notOld = bundle(join(home, 'Desktop', 'Agentic Coder.app'), 'com.someone.else', { host: false });
  const ran = [];
  const exec = async (cmd, args) => {
    ran.push(cmd.split('/').at(-1));
    if (cmd.endsWith('ditto')) { Bun.spawnSync(['/usr/bin/ditto', ...args]); return { ok: true, out: '', err: '' }; }
    return { ok: true, out: '', err: '' };
  };
  const r = await addToApplications({ built, target, exec, oldPlaces: oldLauncherPlaces({ home }), trash: (p) => toTrash(p, { home }) });
  expect(r.ok).toBe(true);
  expect(r.text).toContain('old launcher went to the Trash');
  expect(readFileSync(join(target, 'Contents', 'MacOS', 'hearth-code-window'), 'utf8')).toContain('echo new');
  expect(existsSync(`${target}.new`)).toBe(false);
  expect(ran).toEqual(['ditto', 'lsregister']); // no password asked: this account could write there
  expect(existsSync(launcher)).toBe(false);
  expect(existsSync(join(home, '.Trash', 'hearth code.app'))).toBe(true);
  expect(existsSync(notOld)).toBe(true); // another app of that name is left alone
  // another app at that name in Applications is never replaced
  const other = join(dir, 'Applications', 'other.app');
  bundle(other, 'com.someone.else');
  const r2 = await addToApplications({ built, target: other, exec, oldPlaces: [] });
  expect(r2.ok).toBe(false);
  expect(bundleId(other)).toBe('com.someone.else');
  // the copy failed (this account cannot write there): the Mac's password box is asked, and closing it says so
  const asked = [];
  const r3 = await addToApplications({ built, target: join(dir, 'Locked', 'hearth code.app'), exec: async (cmd, args) => { asked.push(cmd); return cmd.endsWith('osascript') ? { ok: false, out: '', err: 'User canceled. (-128)' } : { ok: false, out: '', err: 'no' }; }, oldPlaces: [] });
  expect(asked.at(-1)).toBe('/usr/bin/osascript');
  expect(r3).toEqual({ ok: false, text: 'Not added: the password box was closed.' });
});

test('hearth in a terminal opens the Applications copy when it is there, so the Dock shows one hearth code', () => {
  const dir = mkdtempSync(join(tmpdir(), 'apps-prefer-'));
  const apps = bundle(join(dir, 'hearth code.app'), 'dev.hearth-code.window');
  expect(windowApp({}, apps)).toBe(join(apps, 'Contents', 'MacOS', 'hearth-code-window'));
  // a window from before 29 Dec, or another app there: not that one
  const old = bundle(join(dir, 'old.app'), 'dev.hearth-code.window', { host: false });
  expect(windowApp({}, old)).not.toBe(join(old, 'Contents', 'MacOS', 'hearth-code-window'));
  // HEARTH_CODE_WINDOW_APP still wins
  expect(windowApp({ HEARTH_CODE_WINDOW_APP: join(old, 'Contents', 'MacOS', 'hearth-code-window') }, apps)).toBe(join(old, 'Contents', 'MacOS', 'hearth-code-window'));
});

// "a uniform home page: when you first install it, it opens hearth so you can sign in, like Claude Code" (29 Dec 2026)
test('Welcome: sign in to hearth with a pasted key, trust the folder, then the conversation starts again on the home page', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'window-welcome-'));
  const opened = [], keys = [];
  let trusted = 0;
  const need = { key: true, trust: true };
  const welcome = {
    need: () => need,
    open: (u) => opened.push(u),
    connect: async (k) => { keys.push(k); return k === 'hc_good_key_123' ? { ok: true, label: 'hearth 4.0 · customers.hearth.monster' } : { ok: false, text: 'hearth did not take that key.' }; },
    trust: () => { trusted++; },
  };
  const hostIn = new PassThrough();
  let said = '';
  const done = runWindow({ folder: dir, command: [process.execPath, standIn(dir)], env: { ...process.env, HEARTH_CODE_WINDOW_HOST: '1' }, hostIn, hostOut: (t) => { said += t; }, say: () => {}, welcome });
  for (let i = 0; i < 120 && !said.includes('hearth-window-url'); i++) await Bun.sleep(25);
  const url = /^hearth-window-url (\S+)$/m.exec(said)[1];
  const page = await (await fetch(url)).text();
  expect(page).toContain('Welcome to hearth code');
  expect((await fetch(url.replace(/\?.*/, 'logo.png'))).headers.get('content-type')).toBe('image/png');
  const got = [];
  const ws = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?'));
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  const wait = async (f) => { for (let i = 0; i < 120 && !got.some(f); i++) await Bun.sleep(25); return got.filter(f).at(-1); };
  const first = await wait((m) => m.t === 'welcome');
  expect(first).toMatchObject({ need: { key: true, trust: true }, site: 'customers.hearth.monster' });
  ws.send(JSON.stringify({ t: 'welcome', do: 'open' }));
  await wait((m) => m.t === 'welcome' && m.opened);
  expect(opened).toEqual(['https://customers.hearth.monster/tools/api']);
  // trust before the key is not the order: nothing happens until signed in
  ws.send(JSON.stringify({ t: 'welcome', do: 'key', key: 'hc_wrong' }));
  expect((await wait((m) => m.t === 'welcome' && m.say)).say).toBe('hearth did not take that key.');
  ws.send(JSON.stringify({ t: 'welcome', do: 'key', key: 'hc_good_key_123' }));
  expect(await wait((m) => m.t === 'welcome' && m.signedIn)).toMatchObject({ need: { key: false, trust: true }, label: 'hearth 4.0 · customers.hearth.monster' });
  expect(got.some((m) => m.t === 'welcome' && m.busy === 'key')).toBe(true);
  const hellos = got.filter((m) => m.t === 'hello').length;
  ws.send(JSON.stringify({ t: 'welcome', do: 'trust' }));
  await wait((m) => m.t === 'welcome' && m.done);
  expect(trusted).toBe(1);
  expect(keys).toEqual(['hc_wrong', 'hc_good_key_123']);
  // a fresh conversation is shown in place of the one that waited behind Welcome
  await wait((m) => m.t === 'hello' && got.filter((x) => x.t === 'hello').length > hellos);
  expect(got.filter((m) => m.t === 'hello').at(-1).tabs.length).toBe(1);
  // a page that opens now gets no Welcome
  const late = [];
  const ws2 = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?'));
  ws2.onmessage = (e) => late.push(JSON.parse(e.data));
  await new Promise((r) => { ws2.onopen = r; });
  await Bun.sleep(200);
  expect(late.some((m) => m.t === 'welcome')).toBe(false);
  ws.close(); ws2.close();
  hostIn.end();
  expect(await done).toBe(0);
});

test('Welcome is not shown when the key and the folder are there already, nor in the tests by themselves', async () => {
  const { needOf } = await import('../src/window/welcome.mjs');
  const settings = { remotes: { hearth: { source: 'hearth', key: true, keyId: 'k1', address: 'customers.hearth.monster' } }, remote: { source: 'hearth', key: true, keyId: 'k1', use: true, address: 'customers.hearth.monster' } };
  const env = { HEARTH_CODE_WELCOME_TEST: '1' };
  const yes = () => true, no = () => false;
  expect(needOf('/x', { settings, env, read: () => 'hc_abc', trusted: yes })).toMatchObject({ key: false, trust: false });
  expect(needOf('/x', { settings, env, read: () => null, trusted: yes })).toMatchObject({ key: true, trust: false }); // the key gone from the Keychain
  expect(needOf('/x', { settings: {}, env, read: () => 'hc_abc', trusted: no })).toMatchObject({ key: true, trust: true }); // a first install
  expect(needOf('/x', { settings: {}, env: { NODE_ENV: 'test' }, read: () => null, trusted: no })).toEqual({ key: false, trust: false });
  expect(needOf('/x', { settings: {}, env: { HEARTH_CODE_WELCOME: 'off' }, read: () => null, trusted: no })).toEqual({ key: false, trust: false });
});

test('a pasted key is checked as hearth connect checks it, and kept only when hearth takes it', async () => {
  const { connectWithKey } = await import('../src/app/connect-cli.mjs');
  const kept = [];
  const keep = (form) => kept.push(form.keys.hearth);
  expect(await connectWithKey({}, '  ', { keep })).toEqual({ ok: false, text: 'Paste your key first: it starts with hc_.' });
  expect((await connectWithKey({}, 'hc_a b', { keep })).ok).toBe(false);
  const refused = await connectWithKey({}, 'hc_refused', { keep, check: async () => ({ ok: false, steps: [{ ok: true, text: 'hearth answers' }, { ok: false, text: 'hearth said 401: Invalid API Key' }] }) });
  expect(refused).toEqual({ ok: false, text: 'hearth said 401: Invalid API Key' });
  expect(kept).toEqual([]);
  const ok = await connectWithKey({}, 'hc_taken_123', { keep, check: async () => ({ ok: true, steps: [{ ok: true, text: 'hearth answers' }], models: [] }) });
  expect(ok.ok).toBe(true);
  expect(kept).toEqual(['hc_taken_123']);
});

test("Welcome's fresh conversation gets the window's own arguments: the chat it was opened on, a first prompt", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'window-welcome-args-'));
  const stand = standIn(dir);
  const argsLog = join(dir, 'args.log');
  const launcher = join(dir, 'launcher.sh');
  writeFileSync(launcher, `#!/bin/sh\necho "$*" >> ${JSON.stringify(argsLog)}\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(stand)}\n`);
  chmodSync(launcher, 0o755);
  const welcome = { need: () => ({ key: false, trust: true }), open: () => {}, connect: async () => ({ ok: true }), trust: () => {} };
  const hostIn = new PassThrough();
  let said = '';
  const done = runWindow({ folder: dir, args: ['--resume', 'conv-1'], env: { ...process.env, HEARTH_CODE_WINDOW_HOST: '1', HEARTH_CODE_LAUNCHER: launcher }, hostIn, hostOut: (t) => { said += t; }, say: () => {}, welcome });
  for (let i = 0; i < 120 && !said.includes('hearth-window-url'); i++) await Bun.sleep(25);
  const url = /^hearth-window-url (\S+)$/m.exec(said)[1];
  const got = [];
  const ws = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?'));
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  for (let i = 0; i < 120 && !got.some((m) => m.t === 'welcome'); i++) await Bun.sleep(25);
  const lines = () => { try { return readFileSync(argsLog, 'utf8').trim().split('\n').filter(Boolean); } catch { return []; } };
  for (let i = 0; i < 200 && lines().length < 1; i++) await Bun.sleep(25); // the first one has started (behind Welcome)
  ws.send(JSON.stringify({ t: 'welcome', do: 'trust' }));
  for (let i = 0; i < 200 && lines().length < 2; i++) await Bun.sleep(25);
  expect(lines()).toEqual(['--resume conv-1', '--resume conv-1']);
  ws.close();
  hostIn.end();
  expect([0, 129]).toContain(await done); // through a launcher (a shell) its hang-up ends it with 129
}, 20_000);
