// The app's hue (8 Oct 2026, the owner's pick "1 · Ocean": "i want to change the green to something else"):
// sky blue in the theme, the bot (and so the hub's icon), the loop board, the spinners and the usage card,
// and no green left anywhere the app draws by number, but the flame of the logo (21 Dec 2026, the owner's pick
// "1 · Prompt house": hearth's own green flame), which nothing else may take.
import { test, expect } from 'bun:test';
import { C, HUE, FLAME, SPINNERS } from '../src/ui/theme.mjs';
import { botPixels } from '../src/app/start.jsx';
import { STYLE, BG } from '../src/app/loops-draw.mjs';
import { cornerChip, hearthCard } from '../src/app/hearth-usage-card.mjs';
import { usageFrom } from '../src/agent/hearth-usage.mjs';

const LV = [0, 95, 135, 175, 215, 255];
// A colour that reads as green: an xterm-256 entry with a hue between 70° and 175° and some colour in it
// (the terminal's own green, 2 and 10, too). Plan mode's teal (73, 180°) is not.
function green(n) {
  if (n === 2 || n === 10) return true;
  if (n < 16 || n >= 232) return false;
  const [r, g, b] = [LV[Math.floor((n - 16) / 36)], LV[Math.floor((n - 16) / 6) % 6], LV[(n - 16) % 6]].map((x) => x / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (d < 0.15) return false;
  const h = ((max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
  return h >= 70 && h <= 175;
}
const num = (s) => Number(/^ansi256\((\d+)\)$/.exec(s)?.[1]);

test('Ocean: the theme’s own hue by its numbers, and C built from it', () => {
  expect(HUE).toEqual({ accent: 75, dim: 68, deep: 60, bright: 81, light: 117, lighter: 153 });
  expect(C.accent).toBe('ansi256(75)');
  expect(C.accentDim).toBe('ansi256(68)');
  expect(C.ok).toBe(C.accent);
  expect(C.addBg).toBe('ansi256(24)'); // added lines deep blue; removed lines stay red
  expect(C.delBg).toBe('ansi256(52)');
});

test('no green anywhere the app draws by number but the logo’s flame: the theme, every pose of the bot, the loop board, the spinners, the usage card', () => {
  const theme = Object.values(C).map(num);
  expect(theme.every(Number.isFinite)).toBe(true);
  expect(theme.filter(green)).toEqual([]);
  const poses = [];
  for (const state of ['off', 'trust', 'loading', 'ready']) for (let k = 0; k < 18; k++) for (const look of [null, 0.1, 0.5, 0.9]) poses.push(botPixels(state, k, look));
  expect([...new Set(poses.flat(2).filter((c) => c != null))].filter(green).filter((c) => !Object.values(FLAME).includes(c))).toEqual([]);
  expect(Object.values(C).map(num).some((c) => Object.values(FLAME).includes(c))).toBe(false);
  expect(Object.values(STYLE).filter(green)).toEqual([]);
  expect(Object.values(BG).filter(green)).toEqual([]);
  expect([...SPINNERS.bloom.colors, SPINNERS.orbit.waitColor].filter(green)).toEqual([]);
  // the hearth usage card and its corner chip: a month with plenty left, one running low, one out
  const of = (over = {}) => usageFrom({ object: 'usage', limited: true, plan: 'Pro', used: 7_400_000, tokens: 12_000_000, left: 4_600_000, stopped: false, why: null, resetAt: Date.now() + 7 * 86_400_000, endsAt: null, renews: true, url: 'https://customers.example/usage', ...over });
  const months = [of(), of({ used: 11_000_000, left: 1_000_000 }), of({ used: 12_000_000, left: 0, stopped: true, why: 'limit' })];
  const drawn = months.flatMap((u) => [cornerChip(u), ...hearthCard(u, 152), ...hearthCard(u, 152, { asking: true, chat: 4_000 })]).flat();
  expect(drawn.length).toBeGreaterThan(0);
  expect([...new Set(drawn.flatMap((s) => [s.fg, s.bg]).filter((c) => c != null))].filter(green)).toEqual([]);
});
