// The folder button's picker (ui-draw.js folderPickHtml): the folder this window works in, then the folders you worked in
// lately, newest first, each with how many chats it has saved, when you last sent a message there and its git branch.
// A folder that is gone, or one only a test or a preview made (the Mac's temporary folders), is left out.
import { statSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { historyFolders, chatCount } from '../app/store.mjs';

const isDir = (at) => { try { return statSync(at).isDirectory(); } catch { return false; } };
const TEMP = [tmpdir(), '/private/var/folders/', '/var/folders/', '/private/tmp/', '/tmp/'];
const passing = (at, skip = TEMP) => skip.some((t) => at === t.replace(/\/$/, '') || at.startsWith(t.endsWith('/') ? t : `${t}/`)) || at.includes('/Library/Caches/');

// The branch a folder's git is on: read from .git/HEAD (a worktree's .git is a file naming its own), never by running
// git. A folder inside a repository but not at its top has none.
export function branchOf(at) {
  try {
    let g = join(at, '.git');
    if (statSync(g).isFile()) {
      const m = /^gitdir:\s*(.+)$/m.exec(readFileSync(g, 'utf8'));
      if (!m) return null;
      g = resolve(at, m[1].trim());
    }
    const head = readFileSync(join(g, 'HEAD'), 'utf8').trim();
    const m = /^ref: refs\/heads\/(.+)$/.exec(head);
    return m ? m[1] : head.slice(0, 7) || null;
  } catch { return null; }
}

// One folder as the picker shows it. short: with ~ for the home folder; name: its last part ("Home" for ~ itself).
export function folderRow(at, last = null, user = homedir()) {
  const short = at === user ? '~' : at.startsWith(`${user}/`) ? `~${at.slice(user.length)}` : at;
  return { path: at, short, name: at === user ? 'Home' : basename(at) || at, chats: chatCount(at), last, branch: branchOf(at) };
}

// { now, list }: now is the window's folder; list the others, newest first, at most max. skip: the folders left out with
// all under them (the Mac's temporary ones; none for the tests, whose folders are all temporary).
export function recentFolders({ current, max = 8, user = homedir(), skip = TEMP } = {}) {
  const had = historyFolders(60);
  const nowAt = had.find((h) => h.cwd === current)?.at ?? null;
  const list = [];
  for (const { cwd, at } of had) {
    if (list.length >= max) break;
    if (cwd === current || passing(cwd, skip) || !isDir(cwd)) continue;
    list.push(folderRow(cwd, at, user));
  }
  return { now: current ? folderRow(current, nowAt, user) : null, list };
}

// A folder asked for by the page: ~ opened, made whole, its last / dropped; null unless it is a folder that is there.
export function folderAsked(at, user = homedir()) {
  let p = String(at ?? '').trim();
  if (!p || p.length > 1024 || p.includes('\0')) return null;
  if (p === '~' || p.startsWith('~/')) p = user + p.slice(1);
  if (!p.startsWith('/')) return null;
  p = resolve(p);
  return isDir(p) ? p : null;
}
