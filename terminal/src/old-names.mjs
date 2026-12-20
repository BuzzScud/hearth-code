// hearth code was Agentic Coder until 20 Dec 2026 (the owner's rename: "i want to name it hearth code"). What the old
// name left behind keeps working:
//   - a switch given by its old AGENTIC_* name (a shell profile, a login item's plist, an older launcher that starts
//     this app) is read as its HEARTH_CODE_* name, which wins when both are given; the old one is then taken out, so
//     what this app starts sees one name;
//   - the state folder ~/.agentic-coder moves to ~/.hearth-code once, and the old name stays as a link to it, so an
//     older launcher, a login item or a window that still names it finds the same files;
//   - the program was app/agentic-coder: the launcher moves it to app/hearth-code and leaves a link (installedApp);
//   - a login item by its old name (com.agentic-coder.<what>) goes when the item is put in again (dropOldItem).
// start-names.mjs runs the first two as the app starts (imported first by cli.jsx, the web server and the morning
// brief); this file only defines them, so importing it changes nothing. It imports nothing of the app.
import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync, symlinkSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

export const OLD_PREFIX = 'AGENTIC_';
export const PREFIX = 'HEARTH_CODE_';
export const STATE = '.hearth-code';
export const OLD_STATE = '.agentic-coder';

// Each AGENTIC_<name> becomes HEARTH_CODE_<name> (one given by the new name too wins), then goes. Answers the names it set.
export function oldSwitches(env = process.env) {
  const set = [];
  for (const k of Object.keys(env)) {
    if (!k.startsWith(OLD_PREFIX)) continue;
    const now = PREFIX + k.slice(OLD_PREFIX.length);
    if (env[now] === undefined) {
      env[now] = env[k];
      set.push(now);
    }
    delete env[k];
  }
  return set;
}

// What a build or the door makes in ~/.hearth-code by itself, before the app has moved its folder there: the window's
// build (terminal/app/window/build.sh), the program, logs, the door's key and state, a window's sockets. A ~/.hearth-code
// that holds nothing else is not a home yet (20 Dec 2026, the M2: the hourly update ran the new code's window build
// first, which made ~/.hearth-code/build, the door then made a new key there, and the move saw the new folder and never
// ran, so the app started on an empty home: no MCP servers, rules, settings or history, and the other Mac's door key
// refused). The launcher (hearth-code-launcher.sh only_leftovers) and models/registry.mjs keep the same list.
const LEFTOVERS = ['app', 'build', 'logs', 'window', 'windows', 'door.json', 'door.key', '.DS_Store'];
export function onlyLeftovers(dir) {
  try {
    return readdirSync(dir).every((f) => LEFTOVERS.includes(f) || f.startsWith('restart.'));
  } catch {
    return false;
  }
}
const realDir = (p) => {
  try {
    return lstatSync(p).isDirectory();
  } catch {
    return false;
  }
};
const there = (p) => {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
};

// ~/.agentic-coder → ~/.hearth-code, once, with a link left at the old name. Answers what it found: 'moved', 'there'
// (the new folder is there already), 'none' (no old folder, or it is a link already) or 'left: why' (it could not be
// moved; the app then starts on the new name, as on a new Mac). A ~/.hearth-code of leftovers only (onlyLeftovers) is
// put aside first and kept in the moved folder's backups/before-move-<time>: the old folder's files win (its door key
// is the one the other Macs know).
export function moveOldHome(home = homedir()) {
  const now = join(home, STATE);
  const was = join(home, OLD_STATE);
  const oldReal = realDir(was);
  let aside = null;
  if (there(now)) {
    if (!oldReal || !realDir(now) || !onlyLeftovers(now)) return 'there';
    aside = join(home, `${STATE}.before-move-${process.pid}`);
    try {
      renameSync(now, aside);
    } catch {
      return 'there';
    }
  } else if (!oldReal) return 'none';
  try {
    renameSync(was, now);
  } catch (e) {
    if (aside) {
      try {
        renameSync(aside, now); // as it was
      } catch {}
    }
    return existsSync(now) ? 'there' : `left: ${e.code ?? e.message}`;
  }
  try {
    symlinkSync(STATE, was);
  } catch {}
  if (aside) {
    try {
      mkdirSync(join(now, 'backups'), { recursive: true });
      renameSync(aside, join(now, 'backups', `before-move-${new Date().toISOString().replace(/[:.]/g, '-')}`));
    } catch {}
  }
  return 'moved';
}

// The state folder in use, for whatever reads or writes it: ~/.hearth-code, or ~/.agentic-coder while that is still
// the real folder (the app moves it as it starts, start-names.mjs; nothing else ever does, so a test run, a bench or a
// check started from a copy of the code before then writes where the app's files really are, never to a second,
// empty ~/.hearth-code). A ~/.hearth-code of leftovers only (onlyLeftovers) is not it yet. models/registry.mjs
// stateHome is the same for the models part.
export function stateHome(home = homedir()) {
  const now = join(home, STATE);
  const was = join(home, OLD_STATE);
  if (there(now)) return realDir(now) && realDir(was) && onlyLeftovers(now) ? was : now;
  return realDir(was) ? was : now;
}

export function installedApp(path, home = homedir()) {
  return [join(home, STATE, 'app', 'hearth-code'), join(home, STATE, 'app', 'agentic-coder'), join(home, OLD_STATE, 'app', 'agentic-coder'), join(home, OLD_STATE, 'app', 'hearth-code')].includes(path);
}

// A login item by its old name, com.agentic-coder.<what>: taken out and its file deleted when the item is put in (or
// taken away) by its new name, so one item is left. Never in a test run: launchctl is the real Mac's, whatever the home.
export function dropOldItem(what, { home = homedir(), uid = process.getuid?.(), run = spawnSync } = {}) {
  if (process.env.NODE_ENV === 'test' && run === spawnSync) return false;
  const label = `com.agentic-coder.${what}`;
  if (uid !== undefined && run('/bin/launchctl', ['print', `gui/${uid}/${label}`], { stdio: 'ignore' }).status === 0) {
    run('/bin/launchctl', ['bootout', `gui/${uid}/${label}`], { stdio: 'ignore' });
  }
  try {
    unlinkSync(join(home, 'Library', 'LaunchAgents', `${label}.plist`));
    return true;
  } catch {
    return false;
  }
}

