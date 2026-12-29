// The pieces a card in the window is drawn with (hearth's usage card, hearth-usage-card.mjs): a row is a list of
// { t: text, fg, bg, b }, colours as xterm-256 numbers, bg null for none. Pure: screen.jsx draws the rows.
import { HUE } from '../ui/theme.mjs';

const S = (t, fg = 252, bg = null, b = false) => ({ t, fg, bg, b });
export const widthOf = (segs) => segs.reduce((n, s) => n + [...s.t].length, 0);
export const textOf = (segs) => segs.map((s) => s.t).join('');
const gap = (n) => (n > 0 ? [S(' '.repeat(n))] : []);
function cut(segs, n) {
  const out = [];
  let left = n;
  for (const s of segs) {
    if (left <= 0) break;
    const ch = [...s.t];
    out.push(ch.length <= left ? s : { ...s, t: ch.slice(0, left).join('') });
    left -= Math.min(ch.length, left);
  }
  return out;
}
// Exactly n cells: cut, or filled out with spaces.
export const exact = (segs, n) => { const c = cut(segs, n); return [...c, ...gap(n - widthOf(c))]; };

// The colours: the words, the faint line, the card's border.
const C = { diamond: 173, value: 255, text: 252, dim: 245, sep: 240, faint: 237, today: 94, warn: 215, bad: 203, ok: HUE.accent, label: 244, border: 240 };

export { S as piece, C as TONES };
