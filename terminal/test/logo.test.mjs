// The logo (21 Dec 2026, the owner's pick "1 · Prompt house": "use that design for the app icon, notification icon and
// everything related to icons or logos"): one drawing everywhere it is shown, no picture of it left behind, and the
// Mac's notices sent by an app that carries it (window/notices.mjs), without ever losing one.
import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TAB_ICON, PHONE_ICON } from '../src/ui/logo-png.mjs';
import { mayNotify, sayNotice, noticesApp, NOTICES_ID } from '../src/window/notices.mjs';

const ROOT = join(import.meta.dir, '..', '..');
const read = (p) => readFileSync(join(ROOT, p));
const text = (p) => read(p).toString('utf8');
// The mark in the app icon: its house, ❯ and flame, as drawn.
const MARK = /<g transform="[^"]*">(<path .*?)<\/g>/.exec(text('terminal/app/icon.svg'))[1];

test('one logo: the window’s home page, the web page’s sign-in and title, and the Bench draw the app icon’s own mark', () => {
  expect(MARK.match(/<path /g)).toHaveLength(3);
  expect(text('terminal/src/window/ui.html').split(MARK)).toHaveLength(2);
  expect(text('terminal/src/web/page.html').split(MARK)).toHaveLength(4);
  expect(text('models/evals/tools/model-shootout-page.mjs').split(MARK)).toHaveLength(2);
});

test('its pictures: the Mac’s icon is the window’s too, and the tab’s and phone’s are PNGs of their sizes', () => {
  expect(read('terminal/app/window/icons/icon.icns').equals(read('terminal/app/icon.icns'))).toBe(true);
  const size = (png) => { expect(png.subarray(1, 4).toString()).toBe('PNG'); return [png.readUInt32BE(16), png.readUInt32BE(20)]; };
  expect(size(TAB_ICON)).toEqual([48, 48]);
  expect(size(PHONE_ICON)).toEqual([180, 180]);
  expect(size(read('terminal/app/icon-1024.png'))).toEqual([1024, 1024]);
  expect(size(read('terminal/app/window/icons/icon.png'))).toEqual([128, 128]);
  expect(size(read('terminal/app/window/icons/32x32.png'))).toEqual([32, 32]);
});

const listed = (id, flags) => `<dict>\n<key>bundle-id</key>\n<string>${id}</string>\n<key>flags</key>\n<integer>${flags}</integer>\n</dict>`;
test('macOS’s own list says whether our notices may show: in it with its bit on', () => {
  const on = 41951246, off = 8396814;
  expect(mayNotify(listed('com.apple.other', on) + listed(NOTICES_ID, on))).toBe(true);
  expect(mayNotify(listed(NOTICES_ID, off) + listed('com.apple.other', on))).toBe(false);
  expect(mayNotify(listed('com.apple.other', on))).toBe(false); // it has not asked yet
  expect(mayNotify(`<dict><key>bundle-id</key><string>${NOTICES_ID}</string></dict>` + listed('com.apple.other', on))).toBe(false); // never the next app's
  expect(mayNotify('')).toBe(false);
});

test('a notice goes through our app; until macOS allows it, or without the app, osascript says it too', () => {
  const words = { title: 'hearth code needs you', text: 'Fix "the" $(login) is waiting', sound: 'Glass' };
  const say = ({ has = true, prefs = '', breaks = false }) => {
    const ran = [];
    sayNotice(words, { home: '/h', has: () => has, run: (cmd, args, a, b) => {
      const done = b ?? a;
      ran.push({ cmd, args, env: b ? a.env : null });
      if (cmd === 'defaults') done(null, prefs); else done(cmd === noticesApp('/h') && breaks ? new Error('gone') : null);
    } });
    return ran.filter((r) => r.cmd !== 'defaults');
  };
  const cmds = (o) => say(o).map((r) => r.cmd);
  const allowed = listed(NOTICES_ID, 1 << 25);
  expect(cmds({ prefs: allowed })).toEqual([noticesApp('/h')]); // once, with our icon
  expect(cmds({ prefs: '' }).sort()).toEqual([noticesApp('/h'), 'osascript'].sort());
  expect(cmds({ has: false })).toEqual(['osascript']);
  expect(cmds({ prefs: allowed, breaks: true })).toEqual([noticesApp('/h'), 'osascript']);
  const [ours] = say({ prefs: allowed });
  expect(ours.args).toEqual([]); // the words in its environment, never on a command line or in a script
  expect([ours.env.NOTICE_TITLE, ours.env.NOTICE_TEXT, ours.env.NOTICE_SOUND]).toEqual([words.title, words.text, words.sound]);
});
