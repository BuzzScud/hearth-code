// Your services stay saved (12 Oct 2026, the owner: "i want to ensure my data is saved. i keep having to add the
// other service address and the claude api in every time we fix or change something"). Three causes were found:
// a window kept the services it read when it opened and wrote them all back with any change (store.mjs now saves
// one service at a time, on the file as it is); a copy of the app with a home of its own (a test, a preview) wrote
// its keys over yours in the Keychain and started with no services (runtime/remote.mjs keyStore, readsYours); and
// nothing put back what was lost. This file is the window's side of it:
//   followSaved     an open window takes what another window saved, every couple of seconds (App.jsx)
//   repairServices  at a window's start, a service that settings.json lost but profiles.json still uses, or whose
//                   key is still kept, comes back from the newest backup (store.mjs keepCopy), else from the profile
//   seedCopy        a copy with a home of its own starts with your services (its keys are read from yours)
//   forgetService   a service removed on purpose (20 Dec 2026, the model menu's ×): gone from settings.json, marked in
//                   removedServices so neither the watch nor the repair brings it back, its key dropped when nothing
//                   else uses it; saving the service again (/remote) clears the mark (remote-form.mjs savePlan)
import { existsSync, readFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME, REAL_HOME, isRealHome, REMOTE_SOURCES, DEFAULT_CLAUDE_MODEL, sourceOf, keyIdOf, keyEnd, readKey, removeKey } from '../../../models/index.mjs';
import { loadSettings, saveSettings, readCopies, SETTINGS_FILE, writeWhole } from './store.mjs';

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const WORD = { claude: 'Claude API', openai: 'other service', machine: 'other computer', hearth: 'hearth' };

// A service removed on purpose: marked in settings.json's removedServices (source → when) while settings.json has no
// set-up for it. A set-up saved again makes the mark meaningless, and savePlan clears it.
export const removedOnPurpose = (settings, source) => Boolean(settings?.removedServices?.[source]) && !settings?.remotes?.[source];
// The marks without these sources (saved again): what savePlan saves, or null when there is nothing to clear.
export function clearRemoved(settings, sources = []) {
  const was = settings?.removedServices;
  if (!was || !sources.some((s) => was[s])) return null;
  return Object.fromEntries(Object.entries(was).filter(([s]) => !sources.includes(s)));
}

// The model menu's × (20 Dec 2026, the owner: "add a small x … so i can delete if i want, with a confirm message"): a
// saved service forgotten on this Mac. Never the one in use. Its key goes from the Keychain (or the key file) only when
// no other set-up and no Claude key of the list uses it; profiles that named it are left as they are. Answers
// { ok, name } or { ok: false, why }.
const NAME = { claude: 'the Claude API', openai: 'the other service', machine: 'the service on this computer', hearth: 'hearth' };
export function forgetService(self, source, { save = saveSettings, dropKey = removeKey } = {}) {
  if (!REMOTE_SOURCES.includes(source)) return { ok: false, why: 'Not a saved service' };
  const inUse = self?.model?.remote ? sourceOf(self.model.remote) : null;
  if (source === inUse) return { ok: false, why: 'It is the model in use: switch to another one first' };
  const was = self?.settings?.remotes?.[source] ?? loadSettings().remotes?.[source];
  if (!was) return { ok: false, why: 'Already removed' };
  let keyFree = false;
  const next = save((now) => {
    const remotes = { ...(now.remotes ?? {}) };
    delete remotes[source];
    const id = keyIdOf(was);
    keyFree = Boolean(was.key) && !Object.values(remotes).some((r) => r?.key && keyIdOf(r) === id) && !(now.claudeKeys ?? []).some((k) => k?.id === id);
    return { remotes, removedServices: { ...(now.removedServices ?? {}), [source]: new Date().toISOString() } };
  });
  if (keyFree) { try { dropKey(keyIdOf(was)); } catch {} }
  if (self?.settings) { self.settings.remotes = next.remotes; self.settings.removedServices = next.removedServices; }
  return { ok: true, name: String(was.model || NAME[source] || source), keyRemoved: keyFree };
}

// What a window follows of the file, and what it keeps of the service it uses: the model it runs and whether it is on.
// claudeKeys (19 Nov 2026): the Claude API keys' list, names and all (claude-keys.mjs).
const FOLLOWED = ['remotes', 'memoryToRemote', 'remoteCleanAt', 'claudeKeys', 'removedServices'];
export function followSaved(mine, file = loadSettings()) {
  let changed = false;
  for (const k of FOLLOWED) {
    if (same(mine[k], file[k])) continue;
    if (file[k] === undefined) delete mine[k]; else mine[k] = file[k];
    changed = true;
  }
  const r = mine.remote;
  const saved = r ? file.remotes?.[sourceOf(r)] : null;
  if (saved) {
    const next = { ...r, ...saved, model: r.model || saved.model, use: r.use };
    if (!same(next, r)) { mine.remote = next; changed = true; }
  }
  return changed;
}

// The window's watch on settings.json, called every couple of seconds (App.jsx): when the file changed, a service
// this window knows and the file no longer has is written back (nothing removes a service on purpose: it was lost,
// say to a window still on a version from before this), then followSaved. Answers the lines to show, or [].
export function savedWatch(mine, { file = SETTINGS_FILE } = {}) {
  const read = () => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
  let seen = read();
  return () => {
    const text = read();
    if (text === seen) return [];
    seen = text;
    const said = [];
    const now = loadSettings();
    const lost = REMOTE_SOURCES.filter((s) => mine.remotes?.[s] && !now.remotes?.[s] && !removedOnPurpose(now, s));
    if (lost.length) {
      saveSettings((now) => ({ remotes: { ...Object.fromEntries(lost.map((s) => [s, mine.remotes[s]])), ...(now.remotes ?? {}) } }));
      seen = read();
      for (const s of lost) said.push(`Kept the ${WORD[s]} set-up${mine.remotes[s].address ? ` (${mine.remotes[s].address})` : ''}: another window had saved settings without it.`);
    }
    followSaved(mine);
    return said;
  };
}

// settings: settings.json as it is; profiles: profiles.json ({ profiles }); copies: store.mjs readCopies('settings'),
// the newest first; keyOf(id): the key kept under that id, or null. Answers { patch, said }: what to save (null when
// nothing) and a line for each thing done or found.
export function repairServices({ settings = {}, profiles = null, copies = [], keyOf = () => null, claudeModel = DEFAULT_CLAUDE_MODEL }) {
  const remotes = { ...(settings.remotes ?? {}) };
  const said = [];
  let changed = false;
  const used = Object.values(profiles?.profiles ?? {}).filter((p) => p?.server?.source);
  for (const s of REMOTE_SOURCES) {
    if (remotes[s] || removedOnPurpose(settings, s)) continue;
    const profile = used.find((p) => p.server.source === s);
    const key = keyOf(s);
    // Still used by a profile, or its key still kept: lost, not removed. (A Claude key alone is enough to use it.)
    if (!profile && !(key && s === 'claude')) continue;
    const backup = copies.find((c) => c.data?.remotes?.[s])?.data.remotes[s];
    let back = backup ?? null;
    if (!back && profile) {
      const k = keyOf(profile.server.keyId ?? s);
      back = { source: s, address: profile.server.address ?? '', port: profile.server.port ?? null, connect: profile.server.connect ?? (s === 'claude' ? 'https' : 'http'), kind: profile.server.kind, model: profile.model ?? '', context: 0, key: Boolean(k), keyEnd: keyEnd(k), keyId: profile.server.keyId ?? s };
    }
    if (!back) back = { source: 'claude', address: '', port: null, connect: 'https', kind: 'claude', model: claudeModel, context: 0, key: true, keyEnd: keyEnd(key), keyId: 'claude' };
    remotes[s] = back;
    changed = true;
    said.push(`Brought back the ${WORD[s]} set-up${back.address ? ` (${back.address})` : ''}: settings.json had lost it${backup ? '; taken from its last backup' : profile ? '; taken from your profiles' : '; its key was still kept'}.`);
  }
  // A key's end that is not the key kept (the footer and /remote show it): the key kept is the one used. A key gone
  // from a service this window is not running on is left in quiet (22 Dec 2026, the owner): it says so when that
  // service is picked, not as a note at every window's start.
  const inUse = settings.remote?.use ? sourceOf(settings.remote) : null;
  for (const [s, r] of Object.entries(remotes)) {
    if (!r?.key) continue;
    const k = keyOf(keyIdOf(r));
    if (!k) { if (s === inUse) said.push(`The ${WORD[s] ?? s} key is not kept any more: /remote ${s === 'openai' ? 'service' : s === 'machine' ? 'computer' : s} to type it once.`); continue; }
    if (keyEnd(k) && keyEnd(k) !== r.keyEnd) { remotes[s] = { ...r, keyEnd: keyEnd(k) }; changed = true; }
  }
  if (!changed) return { patch: null, said };
  const patch = { remotes };
  const r = settings.remote;
  if (r && remotes[sourceOf(r)] && !same(remotes[sourceOf(r)].keyEnd, r.keyEnd)) patch.remote = { ...r, keyEnd: remotes[sourceOf(r)].keyEnd };
  return { patch, said };
}

// The repair at a window's start, on the real files: saves what it brought back. Answers the lines to show.
// HEARTH_CODE_SERVICES_REPAIR=off leaves it out (the tests: test-env.mjs).
export function repairNow() {
  if (process.env.HEARTH_CODE_SERVICES_REPAIR === 'off') return [];
  let profiles = null;
  try { profiles = JSON.parse(readFileSync(join(HOME, 'profiles.json'), 'utf8')); } catch {}
  // HEARTH_CODE_REMOTE_KEY stands in for every key: it says nothing of the keys kept.
  const keyOf = process.env.HEARTH_CODE_REMOTE_KEY ? () => null : (id) => readKey(id);
  let said = [];
  saveSettings((now) => {
    const res = repairServices({ settings: now, profiles, copies: readCopies('settings'), keyOf });
    said = process.env.HEARTH_CODE_REMOTE_KEY ? res.said.filter((l) => !l.includes('key is not kept')) : res.said;
    return res.patch ?? {};
  });
  return said;
}

// A copy of the app with a home of its own (a preview, a worktree's try-out; not a test) starts with your services:
// what settings.json says of them and profiles.json, copied once, when its home has no settings yet. Its keys are
// read from yours when it needs them (runtime/remote.mjs readsYours), never copied to a file. HEARTH_CODE_SEED=off: none.
// Answers whether it copied.
const SEEDED = ['remote', 'remotes', 'memoryToRemote', 'remoteCleanAt'];
export function seedCopy({ home = HOME, from = REAL_HOME } = {}) {
  if (isRealHome(home) || process.env.NODE_ENV === 'test' || process.env.HEARTH_CODE_SEED === 'off') return false;
  const mine = join(home, 'settings.json');
  if (existsSync(mine)) return false;
  let yours;
  try { yours = JSON.parse(readFileSync(join(from, 'settings.json'), 'utf8')); } catch { return false; }
  const copy = Object.fromEntries(SEEDED.filter((k) => yours[k] !== undefined).map((k) => [k, yours[k]]));
  if (!Object.keys(copy).length) return false;
  mkdirSync(home, { recursive: true });
  writeWhole(mine, `${JSON.stringify(copy, null, 2)}\n`);
  if (!existsSync(join(home, 'profiles.json')) && existsSync(join(from, 'profiles.json'))) copyFileSync(join(from, 'profiles.json'), join(home, 'profiles.json'));
  return true;
}
