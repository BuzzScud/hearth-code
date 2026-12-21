// Renders the logo (app/icon.svg, and icon-small.svg for 32 pixels and under) to every picture of it: icon-1024.png and
// icon.icns (all the sizes macOS uses), the window's own (window/icons), and the browser tab's and a phone's home screen's
// (src/ui/logo-png.mjs, kept as text so the built app carries them). Needs Playwright (borrowed from OTHER-PROJECT's node_modules).
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
// Playwright is borrowed from another project on this Mac: set PLAYWRIGHT_FROM
// to that project's package.json (default: ~/Desktop/OTHER-PROJECT).
const require = createRequire(process.env.PLAYWRIGHT_FROM ?? join(homedir(), 'Desktop', 'OTHER-PROJECT', 'package.json'));
const { chromium } = require('playwright');
const big = readFileSync(join(here, 'icon.svg'), 'utf8'), small = readFileSync(join(here, 'icon-small.svg'), 'utf8');
const b = await chromium.launch();
// box: the part of the 1024 drawing to show; back: a colour behind it (a phone cuts its own corners).
async function draw(svg, px, { box = '0 0 1024 1024', back = 'transparent' } = {}) {
  const p = await b.newPage({ viewport: { width: px, height: px } });
  await p.setContent(`<html><body style="margin:0;background:${back}">${svg.replace(/viewBox="[^"]*" width="\d+" height="\d+"/, `viewBox="${box}" width="${px}" height="${px}" style="display:block"`)}</body></html>`);
  const png = await p.screenshot({ omitBackground: back === 'transparent', clip: { x: 0, y: 0, width: px, height: px } });
  await p.close();
  return png;
}

// Every size macOS asks for, each drawn at its own size, then one .icns.
const set = join(here, 'icon.iconset');
rmSync(set, { recursive: true, force: true });
mkdirSync(set);
for (const [name, px] of [['16x16', 16], ['16x16@2x', 32], ['32x32', 32], ['32x32@2x', 64], ['128x128', 128], ['128x128@2x', 256], ['256x256', 256], ['256x256@2x', 512], ['512x512', 512], ['512x512@2x', 1024]]) {
  writeFileSync(join(set, `icon_${name}.png`), await draw(px <= 32 ? small : big, px));
}
writeFileSync(join(here, 'icon-1024.png'), await draw(big, 1024));
execFileSync('iconutil', ['-c', 'icns', set, '-o', join(here, 'icon.icns')]);
rmSync(set, { recursive: true, force: true });
const win = join(here, 'window', 'icons');
copyFileSync(join(here, 'icon.icns'), join(win, 'icon.icns'));
writeFileSync(join(win, 'icon.png'), await draw(big, 128));
writeFileSync(join(win, '32x32.png'), await draw(small, 32));

const TILE = '100 100 824 824';
const text = async (...a) => (await draw(...a)).toString('base64');
writeFileSync(join(here, '..', 'src', 'ui', 'logo-png.mjs'), `// The logo as pictures, written by terminal/app/render-icon.mjs from icon-small.svg and icon.svg: never by hand.
// TAB_ICON: a browser tab's, 48 × 48; PHONE_ICON: a phone's home screen's, 180 × 180.
const png = (s) => Buffer.from(s, 'base64');
export const TAB_ICON = png('${await text(small, 48, { box: TILE })}');
export const PHONE_ICON = png('${await text(big, 180, { box: TILE, back: '#1c1c1f' })}');
`);
await b.close();
console.log('wrote icon-1024.png, icon.icns, window/icons and src/ui/logo-png.mjs');
