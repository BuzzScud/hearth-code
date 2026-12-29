// The folder button (29 Dec, "1 · Tidy row"): the row's folder is a button, its picker lists the folders worked in lately
// (folders.mjs, from the history of messages sent and the chats saved), and a pick moves the window there: every chat in it
// saves and ends, a new chat starts in the new folder (server.mjs moveTo). Before, a window stayed on one folder for good
// and "Open another folder…" opened a second window.
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, basename } from 'node:path';
import { recentFolders, branchOf, folderAsked, folderRow } from '../src/window/folders.mjs';
import { historyFolders, chatCount, saveSession } from '../src/app/store.mjs';
import { runWindow } from '../src/window/server.mjs';
import { HOME } from '../../models/index.mjs';

const said = (cwd, at) => { mkdirSync(HOME, { recursive: true }); appendFileSync(join(HOME, 'history.jsonl'), `${JSON.stringify({ cwd, text: 'hi', at })}\n`); };

test('the picker\'s folders: newest first, each once, with its chats, its last message and its git branch; gone and temporary ones left out', () => {
  const root = mkdtempSync(join(tmpdir(), 'folders-'));
  const [a, b, c, gone] = ['alpha', 'beta', 'gamma', 'gone'].map((n) => join(root, n));
  for (const d of [a, b, c]) mkdirSync(d);
  mkdirSync(join(b, '.git')); writeFileSync(join(b, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  // a worktree: its .git is a file naming its own folder
  mkdirSync(join(root, 'wt-git')); writeFileSync(join(root, 'wt-git', 'HEAD'), 'ref: refs/heads/fix-tabs\n'); writeFileSync(join(c, '.git'), 'gitdir: ../wt-git\n');
  saveSession(b, 'chat-1', { title: 'one', messages: [{ role: 'user', content: 'x' }] });
  saveSession(b, 'chat-2', { title: 'two', messages: [{ role: 'user', content: 'x' }] });
  said(a, '2026-12-20T10:00:00.000Z'); said(b, '2026-12-27T10:00:00.000Z'); said(gone, '2026-12-28T10:00:00.000Z'); said(a, '2026-12-29T09:00:00.000Z'); said(c, '2026-12-29T10:00:00.000Z');
  // the history: newest first, each folder once with its last time
  const had = historyFolders(60).filter((h) => h.cwd.startsWith(root));
  expect(had).toEqual([{ cwd: c, at: '2026-12-29T10:00:00.000Z' }, { cwd: a, at: '2026-12-29T09:00:00.000Z' }, { cwd: gone, at: '2026-12-28T10:00:00.000Z' }, { cwd: b, at: '2026-12-27T10:00:00.000Z' }]);
  expect([chatCount(b), chatCount(a)]).toEqual([2, 0]);
  expect([branchOf(b), branchOf(c), branchOf(a)]).toEqual(['main', 'fix-tabs', null]);
  // the window works in c: it is "now", the rest follow newest first, the gone one is not there
  const r = recentFolders({ current: c, max: 50, skip: [] });
  expect(r.now).toMatchObject({ path: c, name: 'gamma', branch: 'fix-tabs', last: '2026-12-29T10:00:00.000Z' });
  expect(r.list.filter((f) => f.path.startsWith(root)).map((f) => [f.name, f.chats, f.branch])).toEqual([['alpha', 0, null], ['beta', 2, 'main']]);
  // as the app runs: the Mac's temporary folders (where tests and previews work) are left out
  expect(recentFolders({ current: c, max: 50 }).list.some((f) => f.path.startsWith(root))).toBe(false);
  // the home folder is Home, with ~ for its path
  expect(folderRow(homedir())).toMatchObject({ short: '~', name: 'Home' });
  expect(folderRow(join(homedir(), 'Desktop', 'x-not-there'))).toMatchObject({ short: '~/Desktop/x-not-there', name: 'x-not-there', chats: 0 });
});

test('a folder asked for by the page: ~ opened, a trailing / dropped, only one that is there and whole', () => {
  const root = mkdtempSync(join(tmpdir(), 'folders-asked-'));
  expect(folderAsked(`${root}/`)).toBe(root);
  expect(folderAsked('~')).toBe(homedir());
  for (const bad of ['', 'relative/path', `${root}/nope`, `${root}\0x`, join(root, '..', basename(root), 'nope'), null, undefined]) expect(folderAsked(bad)).toBe(null);
  writeFileSync(join(root, 'file.txt'), 'x');
  expect(folderAsked(join(root, 'file.txt'))).toBe(null); // a file is not a folder
});

test('the window moves: every chat saves and ends, one new chat starts in the new folder, the page is told, and back again', async () => {
  const root = mkdtempSync(join(tmpdir(), 'window-move-'));
  const [a, b, c] = ['first', 'second', 'third'].map((n) => { const d = join(root, n); mkdirSync(d); return d; });
  // The stand-in app: says where it runs; q ends it. A closed terminal ends it as a closed tab's app (it saves, then ends).
  const stand = join(root, 'stand-in.mjs');
  writeFileSync(stand, `
    import net from 'node:net';
    const s = net.connect(process.env.HEARTH_CODE_WINDOW_SOCK);
    s.on('connect', () => { s.write(JSON.stringify({ t: 'hi', key: process.env.HEARTH_CODE_WINDOW_KEY }) + '\\n'); s.write(JSON.stringify({ t: 'state', now: Date.now(), order: ['u'], items: { u: { t: 'user', key: 'u', text: process.cwd() } }, live: { phase: 'idle' }, args: process.argv.slice(2) }) + '\\n'); });
    process.stdin.setRawMode?.(true);
    process.stdin.on('data', (d) => { if (String(d).includes('q')) process.exit(0); });
    process.on('SIGHUP', () => process.exit(0));
  `);
  // Welcome stand-in: a folder not trusted yet asks its yes after a move, as at a start
  let untrusted = new Set(), trusted = [];
  let cwdNow = a;
  const welcome = { need: () => ({ key: false, trust: untrusted.has(cwdNow) }), open() {}, connect: async () => ({ ok: true }), trust() { trusted.push(cwdNow); untrusted.delete(cwdNow); } };
  const opened = [];
  let url = null;
  const done = runWindow({ folder: a, args: ['-c', '--mode', 'auto'], open: false, command: [process.execPath, stand], env: { ...process.env, HEARTH_CODE_READY_MS: '800' }, welcome, onUrl: (u) => { url = u; }, say: () => {}, another: (at, more) => opened.push([at, more]) });
  for (let i = 0; i < 80 && !url; i++) await Bun.sleep(25);
  const base = url.split('?')[0], key = url.split('?t=')[1];
  const got = [];
  const ws = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?'));
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  await new Promise((r) => { ws.onopen = r; });
  const until = async (ok, ms = 4000) => { for (let i = 0; i < ms / 25 && !ok(); i++) await Bun.sleep(25); return ok(); };
  const hellos = () => got.filter((m) => m.t === 'hello');
  const shownCwd = () => { const s = [...got].reverse().find((m) => m.t === 'state' || (m.t === 'hello' && m.state)); return s?.items?.u?.text ?? s?.state?.items?.u?.text; };
  expect(await until(() => shownCwd()?.endsWith('/first'))).toBe(true);
  expect(hellos()[0].fresh).toBe(false); // the window was started with -c: its first chat goes on from the last one
  // a second chat in the window
  ws.send(JSON.stringify({ t: 'tab', op: 'new' }));
  expect(await until(() => got.some((m) => m.t === 'tabs' && m.tabs.length === 2))).toBe(true);
  // only with the key; a folder that is not there is refused, nothing moves
  expect((await fetch(`${base}move?to=${encodeURIComponent(b)}`)).status).toBe(403);
  expect((await fetch(`${base}folders`)).status).toBe(403);
  expect(await (await fetch(`${base}move?t=${key}&to=${encodeURIComponent(join(root, 'nope'))}`)).json()).toEqual({ ok: false, why: 'That folder is not there' });
  expect(await (await fetch(`${base}move?t=${key}&to=${encodeURIComponent(a)}`)).json()).toMatchObject({ ok: true, same: true });
  expect((await (await fetch(`${base}folders?t=${key}`)).json()).now).toMatchObject({ path: a, name: 'first' });
  // the move
  const moved = await (await fetch(`${base}move?t=${key}&to=${encodeURIComponent(b)}`)).json();
  cwdNow = b;
  expect(moved).toMatchObject({ ok: true });
  expect(await until(() => got.some((m) => m.t === 'moved'))).toBe(true);
  expect(got.find((m) => m.t === 'moved')).toMatchObject({ t: 'moved', folder: moved.folder, from: moved.from });
  // one tab is left, its app started in the new folder, as a new chat: no -c from the window's start, its switches kept
  expect(await until(() => got.filter((m) => m.t === 'tabs').at(-1)?.tabs.length === 1)).toBe(true);
  expect(await until(() => shownCwd()?.endsWith('/second'))).toBe(true);
  expect(hellos().at(-1)).toMatchObject({ folder: moved.folder, fresh: true });
  expect((await (await fetch(`${base}folders?t=${key}`)).json()).now).toMatchObject({ path: b, name: 'second' });
  // a page that opens now is on the new folder
  const ws2 = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?'));
  const got2 = [];
  ws2.onmessage = (e) => got2.push(JSON.parse(e.data));
  expect(await until(() => got2.some((m) => m.t === 'hello'))).toBe(true);
  expect(got2.find((m) => m.t === 'hello').folder).toBe(moved.folder);
  ws2.close();
  // a folder not trusted yet: Welcome asks its yes first; a move waits for it; the yes starts the chat there
  untrusted.add(c);
  got.length = 0;
  cwdNow = c; // what Welcome's stand-in is asked about from now on
  expect(await (await fetch(`${base}move?t=${key}&to=${encodeURIComponent(c)}`)).json()).toMatchObject({ ok: true });
  expect(await until(() => got.some((m) => m.t === 'moved'))).toBe(true);
  // the page reloads for the new folder and is told Welcome's step at once (as a page that opens during Welcome)
  const ws3 = new WebSocket(url.replace('http://', 'ws://').replace('/?', '/ws?'));
  const got3 = [];
  ws3.onmessage = (e) => got3.push(JSON.parse(e.data));
  expect(await until(() => got3.some((m) => m.t === 'welcome'))).toBe(true);
  expect(got3.find((m) => m.t === 'welcome')).toMatchObject({ need: { trust: true } });
  expect(await (await fetch(`${base}move?t=${key}&to=${encodeURIComponent(a)}`)).json()).toEqual({ ok: false, why: 'Sign in first, then move the window' });
  ws3.send(JSON.stringify({ t: 'welcome', do: 'trust' }));
  expect(await until(() => got3.some((m) => m.t === 'welcome' && m.done))).toBe(true);
  expect(trusted).toEqual([c]);
  expect(await until(() => [...got3].reverse().find((m) => m.t === 'state')?.items?.u?.text?.endsWith('/third'))).toBe(true);
  expect(got3.filter((m) => m.t === 'hello').at(-1)).toMatchObject({ fresh: true }); // a new chat, not the window's -c
  ws3.close();
  // Switch back: the folder it came from
  expect(await (await fetch(`${base}move?t=${key}&to=${encodeURIComponent(a)}`)).json()).toMatchObject({ ok: true });
  cwdNow = a;
  expect(await until(() => shownCwd()?.endsWith('/first'))).toBe(true);
  // New window on a row: another window on that folder, this one stays
  expect(await (await fetch(`${base}open-folder?t=${key}&at=${encodeURIComponent(b)}`)).json()).toMatchObject({ ok: true });
  expect(await (await fetch(`${base}open-folder?t=${key}&at=${encodeURIComponent(join(root, 'nope'))}`)).json()).toMatchObject({ ok: false });
  expect(opened).toEqual([[b, []]]);
  ws.send(JSON.stringify({ t: 'keys', data: 'q' }));
  expect(await done).toBe(0);
  ws.close();
}, 30_000);
