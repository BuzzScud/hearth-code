// Usage in the window (21 Dec 2026; the chip of 26 Dec 2026, the owner's pick "2 · Chip with a card"): the chip under the chat box
// before the server, its card, and the Usage row of the model's menu. The window's own functions, taken from the page and run here
// on what bridge.mjs sends (hearth-usage-card useShown, usageShown).
import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { usageShown, useShown } from '../src/app/hearth-usage-card.mjs';
import { UI_PAGE } from '../src/window/ui-page.mjs';

const page = UI_PAGE; // ui.html with its parts put in (ui-page.mjs)
const fn = (name, arg = 'st') => new RegExp(`^function ${name}\\(${arg}\\) \\{[\\s\\S]*?^\\}$`, 'm').exec(page)[0];
const line = (name) => new RegExp(`^const ${name} = .*$`, 'm').exec(page)[0];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const S = { useCard: false };
const { monthRowHtml, useChipHtml, useCardHtml } = new Function('esc', 'MM_GO', 'S', `${line('USE_ICON')}\n${line('fullN')}\n${fn('monthRowHtml')}\n${fn('useChipHtml')}\n${fn('useCardHtml', 'u')}\nreturn { monthRowHtml, useChipHtml, useCardHtml };`)(esc, '›', S);
const pro = { limited: true, plan: 'Pro', used: 7.4e6, tokens: 12e6, left: 4.6e6, stopped: false, resetAt: Date.UTC(2027, 0, 4, 12), renews: true };
const staff = { limited: false, name: 'M4 AGENTIC CODER DEC 15', used: 0, today: 43_907, jobs: 3 };
const none = { tokens: 0, in: 0, out: 0 };
const spent = { tokens: 45_975, in: 44_124, out: 1_851 };

test('a staff key: the chip says the day and this chat, 0 from the start, and the tip has the exact numbers', () => {
  const html = useChipHtml({ use: useShown(staff, none) });
  expect(html).toContain('data-act="usechip"');
  expect(html).toContain('data-short="44K"><span>44K today</span></span><span class="uc"><span class="sep">·</span>chat 0</span></button>');
  expect(html).toContain('title="Your key today: 43,907 tokens in 3 requests (every chat). This chat: 0 (read 0, 0 of it reused · wrote 0)."');
  expect(html).toEndWith('<span class="sep">·</span>');
  expect(useChipHtml({ use: useShown(staff, spent) })).toContain('chat 46K');
});

test('a plan: the chip leads with its words, amber under a fifth and red at none', () => {
  const html = useChipHtml({ use: useShown(pro, spent) });
  expect(html).toContain('<span class="ut" data-short="4.6M left"><span>Pro · 4.6M left</span></span>');
  expect(html).toContain('7.4M of 12M tokens used · starts again 4 Jan.');
  expect(useChipHtml({ use: useShown({ ...pro, left: 1e6 }, none) })).toContain('<span class="ut warn"');
  expect(useChipHtml({ use: useShown({ ...pro, left: 0, stopped: true }, none) })).toContain('<span class="ut bad"');
});

test('off hearth (or before it answers) the chip is this chat alone; no use at all draws nothing; words stay words', () => {
  expect(useChipHtml({ use: useShown(null, spent) })).toContain('<span class="uc">chat 46K</span></button>');
  for (const st of [undefined, {}, { use: null }]) expect(useChipHtml(st)).toBe('');
  expect(useChipHtml({ use: useShown({ ...pro, plan: '<img src=x>' }, none) })).not.toContain('<img');
});

test('the card: the day with its requests, this chat read and written, its share of the day, and Open /usage', () => {
  const html = useCardHtml(useShown(staff, spent));
  expect(html).toContain('<div class="hd">Usage<span title="M4 AGENTIC CODER DEC 15">staff key · no monthly limit</span></div>');
  expect(html).toContain('<span class="l">Today</span><span class="v">43,907</span><span class="d">tokens · 3 requests · your key, every chat</span>');
  expect(html).toContain('<span class="l">This chat</span><span class="v">45,975</span><span class="d">read 44,124 · reused 0 · wrote 1,851</span>');
  expect(html).toContain('this chat is 100% of today');
  expect(useCardHtml(useShown(staff, none))).toContain('this chat is 0% of today');
  expect(html).toContain('data-run="/usage"');
  // a plan's card has its month as a bar; off hearth there is no /usage to open
  expect(useCardHtml(useShown(pro, none))).toContain('<span class="l">This month</span><span class="v">7.4M of 12M</span>');
  expect(useCardHtml(useShown(pro, none))).toContain('width:62%');
  expect(useCardHtml(useShown(null, spent))).not.toContain('data-run');
});

test('the menu row: a bar as full as the month; none on a staff key', () => {
  const html = monthRowHtml({ month: usageShown(pro) });
  expect(html).toContain('width:62%');
  expect(html).toContain('>4.6M left</b> of 12M');
  for (const st of [undefined, {}, { month: null }, { month: usageShown(staff) }]) expect(monthRowHtml(st)).toBe('');
});

test('the chip stands before the server, and steps down in a narrow row: chat, then tight, then today\'s number, then itself', () => {
  expect(page).toContain("'<span class=\"sp\"></span>' + useChipHtml(st) + serverHtml(st)");
  expect(page).toContain("for (const c of chip ? ['nochat', 'tight', 'short', 'nouse'] : ['tight']) if (over()) row.classList.add(c);");
  expect(page).toContain('.modes.nochat .uchip .ut ~ .uc { display: none; }');
  expect(page).toContain('monthRowHtml(st)');
});
