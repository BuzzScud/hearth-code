// The window's first page (29 Dec 2026, the owner: "a uniform home page: when you first install it, it opens hearth so you
// can sign in, like Claude Code"). While hearth code has no hearth key, or the folder is not trusted yet, the window shows
// Welcome (welcome-page.js) in place of the app's own key box and safety check, which were drawn in the terminal's look:
// 1. Sign in to hearth: hearth's Connect page opens in the browser (sign in there, or make an account), and the key it gives
//    is pasted back here, checked and kept as `hearth connect` keeps it (connect-cli.mjs connectWithKey).
// 2. Trust this folder: the safety check's yes (trust.mjs saveTrust).
// Then the window starts its conversation again, and it opens on the home page. Nothing is shown when both are done already.
import { execFile } from 'node:child_process';
import { loadSettings } from '../app/store.mjs';
import { remotesOf } from '../app/remote-form.mjs';
import { isTrusted, saveTrust } from '../app/trust.mjs';
import { connectWithKey } from '../app/connect-cli.mjs';
import { readKey, keyIdOf, remoteLabel } from '../../../models/index.mjs';
import { noted } from '../quiet.mjs';

// hearth's Connect page (customers' Tools → API): signed out, it asks you to sign in first. New to hearth: its sign-up page.
export const SIGN_IN_URL = 'https://customers.hearth.monster/tools/api';
export const SIGN_UP_URL = 'https://customers.hearth.monster/signup';

// What is still to do: { key, trust } (true = still to do), and the service's name once signed in. Never in the tests by
// itself (HEARTH_CODE_WELCOME_TEST asks it there), so their windows open as before.
export function needOf(folder, { settings, env = process.env, read = readKey, trusted = isTrusted } = {}) {
  if (env.NODE_ENV === 'test' && !env.HEARTH_CODE_WELCOME_TEST) return { key: false, trust: false };
  if (/^(off|0|no|false)$/i.test(String(env.HEARTH_CODE_WELCOME ?? ''))) return { key: false, trust: false };
  let s = settings, r = null, has = false;
  try { s ??= loadSettings(folder); r = remotesOf(s).hearth; has = Boolean(r?.key && read(keyIdOf(r))); } catch (e) { noted('welcome needOf', e); }
  let label = null;
  try { label = has ? remoteLabel(r) : null; } catch {}
  return { key: !has, trust: !trusted(folder), label };
}

// The real steps; the tests and previews give their own (server.mjs runWindow `welcome`).
export const realWelcome = (folder) => ({
  need: () => needOf(folder),
  open: (url) => execFile('open', [url], () => {}),
  connect: (key) => connectWithKey(loadSettings(folder), key),
  trust: () => saveTrust(folder),
});
