// hearth code in /Applications (29 Dec 2026, the owner: "it updates everything and adds to Applications, asks first; this
// is the standard approach"). The window built at <home>/app/hearth code Window.app opens hearth by itself when it is clicked
// (terminal/app/window/src/main.rs, host mode), so a copy of it in /Applications is the app's icon: Spotlight, Launchpad and
// the Dock find it, and no Terminal opens. The window asks once (the card apps-card.js draws): Add to Applications, Not
// now (asked again next time) or Never (settings.json applicationsAsk: "never"). Each window build puts its new copy there
// too (terminal/app/window/build.sh), and `hearth` in a terminal opens that copy (server.mjs windowApp), so the Dock shows
// one hearth code.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

export const APPLICATIONS_APP = '/Applications/hearth code.app';
// The window's id (build.sh's Info.plist): a bundle at APPLICATIONS_APP with another id is not ours, and is never replaced.
const WINDOW_ID = 'dev.hearth-code.window';
// The click-to-start launcher this replaced (terminal/app/make-app.sh until 29 Dec 2026, an AppleScript droplet).
const OLD_LAUNCHER_IDS = ['com.hearthcode.launcher', 'com.agenticcoder.launcher', 'com.bonsaicode.launcher'];

const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, (err, out, errOut) => resolve({ ok: !err, out: String(out ?? ''), err: String(errOut || err?.message || '') })));

// A bundle's id from its Info.plist (an XML plist, as build.sh and osacompile write them), or null.
export function bundleId(app) {
  try { return /<key>CFBundleIdentifier<\/key>\s*<string>([^<]*)<\/string>/.exec(readFileSync(join(app, 'Contents', 'Info.plist'), 'utf8'))?.[1] ?? null; } catch { return null; }
}
// Whether `app` is hearth code's own window (and so may be replaced by a newer build).
export const isOurs = (app) => bundleId(app) === WINDOW_ID;

// Whether the window should ask. Only on a Mac, with a window built that opens hearth by itself (build.sh marks it
// HearthCodeHost), while /Applications has no hearth code, unless Never was picked, Not now was picked in this window, or
// the asking is off (HEARTH_CODE_APPLICATIONS=off, and always in the tests).
export function shouldAsk({ built, settings = {}, env = process.env, target = APPLICATIONS_APP, platform = process.platform, later = false } = {}) {
  if (platform !== 'darwin' || later) return false;
  if (env.NODE_ENV === 'test' && !env.HEARTH_CODE_APPLICATIONS_TEST) return false;
  if (/^(off|0|no|false)$/i.test(String(env.HEARTH_CODE_APPLICATIONS ?? ''))) return false;
  if (settings.applicationsAsk === 'never') return false;
  if (!built || !existsSync(built) || !opensByItself(built)) return false;
  return !existsSync(target);
}
// A window built from 29 Dec 2026 on starts hearth itself when clicked; an older one in /Applications would only say
// "Starting hearth code…".
export function opensByItself(app) {
  try { return /<key>HearthCodeHost<\/key>\s*<true\/>/.test(readFileSync(join(app, 'Contents', 'Info.plist'), 'utf8')); } catch { return false; }
}

// Copies `built` to `target`: through a copy beside it, then moved in, so a half copy is never the app. When this account
// cannot write there, the Mac's own password box asks (an admin's), and the copy is given back to this account so the next
// window build can refresh it. Launch Services is told, so Spotlight and the Dock know it at once. Old launchers left on the
// Desktop or in the repo folder go to the Trash. { ok, text } for the card.
export async function addToApplications({ built, target = APPLICATIONS_APP, exec = run, oldPlaces = oldLauncherPlaces(), trash = toTrash } = {}) {
  if (!built || !existsSync(built)) return { ok: false, text: 'The window is not built yet: start hearth once more, then try again.' };
  if (existsSync(target) && !isOurs(target)) return { ok: false, text: `${basename(target)} in Applications is another app: it was left alone.` };
  const tmp = `${target}.new`;
  let done = false;
  try {
    rmSync(tmp, { recursive: true, force: true });
    const c = await exec('/usr/bin/ditto', [built, tmp]);
    if (c.ok) {
      rmSync(target, { recursive: true, force: true });
      renameSync(tmp, target);
      done = true;
    }
  } catch { /* not this account's to write: asked below */ }
  if (!done) {
    try { rmSync(tmp, { recursive: true, force: true }); } catch {}
    const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
    const user = process.env.USER || basename(homedir());
    const sh = `rm -rf ${q(tmp)} && /usr/bin/ditto ${q(built)} ${q(tmp)} && rm -rf ${q(target)} && mv ${q(tmp)} ${q(target)} && chown -R ${q(user)} ${q(target)}`;
    const as = `do shell script "${sh.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}" with administrator privileges with prompt "hearth code would like to add itself to your Applications folder."`;
    const r = await exec('/usr/bin/osascript', ['-e', as]);
    if (!r.ok) return { ok: false, text: /-128|cancel/i.test(r.err) ? 'Not added: the password box was closed.' : 'Not added: this account cannot write to Applications.' };
  }
  await exec('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', target]);
  let moved = 0;
  for (const p of oldPlaces) if (OLD_LAUNCHER_IDS.includes(bundleId(p) ?? '') && trash(p)) moved++;
  return { ok: true, text: `hearth code is in Applications: open it from Spotlight, Launchpad or the Dock.${moved ? ` The old launcher went to the Trash.` : ''}` };
}

// Where the old click-to-start launcher was put: the Desktop (where the owner kept it) and the repo folder (make-app.sh
// built it beside README.md), under its three names.
export function oldLauncherPlaces({ home = homedir(), repo = process.env.HEARTH_CODE_REPO } = {}) {
  const names = ['hearth code.app', 'Agentic Coder.app', 'Bonsai Code.app'];
  const dirs = [join(home, 'Desktop'), ...(repo ? [repo] : [])];
  return dirs.flatMap((d) => names.map((n) => join(d, n)));
}
// Into the Trash (so it can be put back), under a name the Trash does not have yet.
export function toTrash(p, { home = homedir() } = {}) {
  try {
    const bin = join(home, '.Trash');
    mkdirSync(bin, { recursive: true });
    let to = join(bin, basename(p));
    for (let i = 2; existsSync(to); i++) to = join(bin, basename(p).replace(/\.app$/, ` ${i}.app`));
    renameSync(p, to);
    return true;
  } catch { return false; }
}
