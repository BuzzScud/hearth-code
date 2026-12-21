// The Mac's notices with the app's own icon (21 Dec 2026, the owner: "use that design for the app icon, notification icon
// and everything related to icons"). macOS shows a notice with the icon of the program that sent it, and until then that
// was osascript: Script Editor's. Now a small app of our own sends it, "hearth code Notices.app" (notices.applescript in
// terminal/app/window, built beside the window by its build.sh). macOS asks you once whether it may; until you have said
// yes, or where that app is not built, osascript says it too, as before, so no notice is ever lost.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { HOME } from '../../../models/index.mjs';

export const NOTICES_ID = 'dev.hearth-code.notices';
export const noticesApp = (home = HOME) => join(home, 'app', 'hearth code Notices.app', 'Contents', 'MacOS', 'applet');
// Whether macOS lets the app with this id show notices, from its own list (com.apple.ncprefs, as `defaults export` prints
// it): the app is in it, and its "Allow notifications" bit is on. Not in the list: it has not asked yet.
const ALLOWED = 1 << 25;
export function mayNotify(xml, id = NOTICES_ID) {
  const at = String(xml ?? '').indexOf(`<string>${id}</string>`);
  if (at < 0) return false;
  const rest = xml.slice(at), next = rest.indexOf('<key>bundle-id</key>');
  const m = /<key>flags<\/key>\s*<integer>(\d+)<\/integer>/.exec(next < 0 ? rest : rest.slice(0, next));
  return Boolean(m && Number(m[1]) & ALLOWED);
}
// The words go to the app in its environment, never into a script's text.
export function sayNotice({ title, text, sound }, { home = HOME, run = execFile, has = existsSync } = {}) {
  const plain = () => run('osascript', ['-e', `display notification ${JSON.stringify(text)} with title ${JSON.stringify(title)} sound name ${JSON.stringify(sound)}`], () => {});
  const app = noticesApp(home);
  if (!has(app)) return plain();
  run('defaults', ['export', 'com.apple.ncprefs', '-'], { maxBuffer: 32 * 1024 * 1024 }, (err, out) => {
    const allowed = !err && mayNotify(out);
    run(app, [], { env: { ...process.env, NOTICE_TITLE: title, NOTICE_TEXT: text, NOTICE_SOUND: sound } }, (failed) => { if (failed && allowed) plain(); });
    if (!allowed) plain();
  });
}
