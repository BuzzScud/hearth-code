// The window's page as one text (28 Dec 2026): ui.html is its frame, and its styles and script are in the files beside it,
// each put in at its /*ui:<file>*/ mark, so no file is more than a model reads whole (tools/check.mjs READ_TOKENS).
// The page served, the chat's marks (chat/index.mjs) and the tests all read UI_PAGE: the same text ui.html was alone.
import FRAME from './ui.html' with { type: 'text' };
import UI_CSS from './ui.css' with { type: 'text' };
import UI_2_CSS from './ui-2.css' with { type: 'text' };
import UI_LINE_JS from './ui-line.js' with { type: 'text' };
import UI_DRAW_JS from './ui-draw.js' with { type: 'text' };
import UI_MENU_JS from './ui-menu.js' with { type: 'text' };
import UI_BAR_JS from './ui-bar.js' with { type: 'text' };
import UI_KEYS_JS from './ui-keys.js' with { type: 'text' };

export const UI_PARTS = { 'ui.css': UI_CSS, 'ui-2.css': UI_2_CSS, 'ui-line.js': UI_LINE_JS, 'ui-draw.js': UI_DRAW_JS, 'ui-menu.js': UI_MENU_JS, 'ui-bar.js': UI_BAR_JS, 'ui-keys.js': UI_KEYS_JS };

// a file's own last line break isn't part of what it puts in: its mark stands on a line of its own
export function uiPage(frame = FRAME, parts = UI_PARTS) {
  let page = String(frame);
  for (const [name, text] of Object.entries(parts)) {
    const mark = `/*ui:${name}*/`;
    if (page.split(mark).length !== 2) throw new Error(`ui.html needs the mark ${mark} once`);
    page = page.replace(mark, () => String(text).replace(/\n$/, ''));
  }
  return page;
}

export const UI_PAGE = uiPage();
