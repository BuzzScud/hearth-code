// What is left on your hearth account, in the window (21 Dec 2026): the words after the folder under the chat box, and the Usage row of
// the model's menu. The window's own functions, taken from the page and run here on what bridge.mjs sends (hearth-usage-card usageShown).
import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { usageShown } from '../src/app/hearth-usage-card.mjs';

const page = readFileSync(new URL('../src/window/ui.html', import.meta.url), 'utf8');
const fn = (name) => new RegExp(`^function ${name}\\(st\\) \\{[\\s\\S]*?^\\}$`, 'm').exec(page)[0];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const { monthHtml, monthRowHtml } = new Function('esc', 'MM_GO', `${fn('monthHtml')}\n${fn('monthRowHtml')}\nreturn { monthHtml, monthRowHtml };`)(esc, '›');
const pro = { limited: true, plan: 'Pro', used: 7.4e6, tokens: 12e6, left: 4.6e6, stopped: false, resetAt: Date.UTC(2027, 0, 4, 12), renews: true };

test('under the box: the plan and what is left, a press asks /usage', () => {
  const html = monthHtml({ month: usageShown(pro) });
  expect(html).toContain('>Pro · 4.6M left</button>');
  expect(html).toContain('data-run="/usage"');
  expect(html).toContain('7.4M of 12M tokens used · starts again 4 Jan');
  expect(html).toContain('<button class="mus"');
  expect(monthHtml({ month: usageShown({ ...pro, left: 1e6 }) })).toContain('<button class="mus warn"');
  expect(monthHtml({ month: usageShown({ ...pro, left: 0, stopped: true }) })).toContain('<button class="mus bad"');
});

test('the menu row: a bar as full as the month', () => {
  const html = monthRowHtml({ month: usageShown(pro) });
  expect(html).toContain('width:62%');
  expect(html).toContain('>4.6M left</b> of 12M');
});

test('no hearth account, a staff key or no answer yet: neither draws, and a plan named oddly stays words', () => {
  for (const st of [undefined, {}, { month: null }, { month: usageShown({ limited: false }) }]) expect([monthHtml(st), monthRowHtml(st)]).toEqual(['', '']);
  expect(monthHtml({ month: usageShown({ ...pro, plan: '<img src=x>' }) })).not.toContain('<img');
});

test('it stands after the folder, and a press on it runs its command', () => {
  expect(page).toMatch(/class="mf" title="[^\n]*monthHtml\(st\)/);
  expect(page).toContain('monthRowHtml(st)');
});
