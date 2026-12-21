// The hearth code logo as a puppet (21 Dec 2026, the owner's pick "1 · Prompt house" of two: "i love design 1, build it
// all"): hearth's own house with its green flame, and a blue ❯ inside for the code. Until then it was the Visor bot, a
// robot from when the app was Agentic Coder (8 Oct 2026); what it does (bot-brain.mjs) and /bot are as they were, so the
// names here still say bot. Drawn small, 10 × 10 pixels (10 columns × 5 rows), from a pose: the house squashes, stretches
// and leans; the prompt inside moves toward where it looks; the flame is its face: it breathes, dips (a blink), leaps
// (pleased, a paste), sinks to embers (a nap) and goes out (the model off); it throws sparks when it waves or jumps. A
// small version (8 × 6 pixels, three rows, the box's own line for its floor) rides the prompt box, and a ball of fire,
// spinning, changes between the two in the air. Pure: a pose in, pixels out (xterm-256 numbers, null where the window
// shows through), two pixels to a character. Nothing here knows about the screen: bot-paint.mjs puts the pixels on it.
import { HUE, FLAME } from './theme.mjs';

// Every pose is drawn on one canvas, its floor on the bottom row, its middle between columns 15 and 16.
const RIG_W = 32, RIG_H = 32, MID = 15.5;
export const GROUND = RIG_H - 1;

const inside = (x, y) => x >= 0 && x < RIG_W && y >= 0 && y < RIG_H;
const fill = (px, pts, c) => { for (const [x, y] of pts) if (inside(x, y)) px[y][x] = c; };
// Colours by xterm-256 number: the logo's white line, its blue ❯ (the app's hue) and its flame (theme.mjs FLAME). Asleep
// (the model off): plain greys, nothing lit.
const AWAKE = { wall: 255, prompt: HUE.accent, flame: FLAME.body };
const ASLEEP = { wall: 243, prompt: 240, flame: 238 };

// The house by squash (+1, +2: wider and shorter) or stretch (−1, −2: narrower and taller): [wide, tall, roof rows].
// Widths stay even, so it centres on the canvas's middle. floor: the small one stands on the box's top line instead.
const SIZES = {
  full: { dims: { '-2': [6, 12, 3], '-1': [8, 11, 4], 0: [10, 10, 5], 1: [12, 8, 4], 2: [12, 7, 4] }, floor: true, flame: 4 },
  mini: { dims: { '-2': [6, 8, 3], '-1': [6, 7, 3], 0: [8, 6, 3], 1: [10, 5, 2], 2: [10, 4, 2] }, floor: false, flame: 3 },
};
const clampI = (v, a, b) => Math.max(a, Math.min(b, Math.round(v ?? 0)));

export const POSE = {
  size: 'full', // full · mini · ball
  state: 'ready', // off · trust · loading · ready
  sq: 0, lean: 0, breath: 0, turn: 0,
  look: { x: 0, y: 0 }, // where the prompt inside leans, in pixels
  eyes: 'open', // the flame: open · blink · happy · shut · wide · half · squint
  ant: { x: 0, y: 0 }, antColor: null, // the flame's tip on its spring; another colour for the flame (a question, an error)
  arms: 'down', armPhase: 0, // up · wave: sparks over the roof; type: the flame flickers
  feet: 'stand', footPhase: 0, // walk: a little hop each step
  z: null, spin: 0, k: 0,
};
// How high each size's middle is over its floor, in pixels: for the brain (it stands 10, 6 and 8 tall).
export const EYE_UP = { full: 5, mini: 3, ball: 3 };

// The flame, rows from its foot up: three pixels wide, its tip on the left of its middle like the logo's.
const FLAME_ROWS = [[0, 2], [0, 2], [0, 1], [1, 1], [1, 1], [1, 1]];
// How tall it burns, over or under its size's own height, by what the pose says.
const BURN = { open: 0, blink: -1, happy: 1, wide: 1, half: 0, squint: -1, shut: -9 };

// The pixels of a pose: RIG_H rows of RIG_W colours (null: the window shows through).
export function rigPixels(pose = {}) {
  const p = { ...POSE, ...pose, look: { ...POSE.look, ...pose.look }, ant: { ...POSE.ant, ...pose.ant } };
  const px = Array.from({ length: RIG_H }, () => Array(RIG_W).fill(null));
  const asleep = p.state === 'off' || p.state === 'trust';
  const P = asleep ? ASLEEP : AWAKE;
  const flame = asleep ? P.flame : p.antColor ?? P.flame;
  if (p.size === 'ball') return ball(px, p, asleep ? [240, 238, 236] : [FLAME.light, flame, FLAME.dim]);
  const Z = SIZES[p.size === 'mini' ? 'mini' : 'full'];
  const [w, h, roof] = Z.dims[clampI(p.sq, -2, 2)];
  const base = GROUND - (p.feet === 'walk' && p.footPhase ? 1 : 0), top = base - h + 1;
  const lean = clampI(p.lean, -2, 2);
  const x0 = 16 - w / 2, x1 = x0 + w - 1;
  const shear = (y) => Math.round((lean * (base - y)) / h); // the higher, the further it leans

  // the roof, a line two pixels wide down each side; the walls; the floor
  for (let r = 0; r < roof; r++) {
    const y = top + r, half = Math.round(((r + 1) * w) / 2 / roof), before = Math.round((r * w) / 2 / roof);
    for (let i = Math.min(before, half - 2); i < half; i++) if (i >= 0) fill(px, [[15 - i + shear(y), y], [16 + i + shear(y), y]], P.wall);
  }
  for (let y = top + roof; y <= base; y++) fill(px, [[x0 + shear(y), y], [x1 + shear(y), y]], P.wall);
  if (Z.floor) for (let x = x0; x <= x1; x++) fill(px, [[x, base]], P.wall);

  // inside: the ❯ and the flame beside it; in a house stretched too thin for both, the flame alone
  const low = base - (Z.floor ? 1 : 0), room = low - (top + roof) + 1;
  const free = (x, y) => inside(x, y) && px[y][x] == null;
  const both = w >= 8;
  const at = x0 + (both ? Math.floor((w - 6) / 2) : Math.floor((w - 3) / 2)) + (w >= 10 ? clampI(p.look.x, -1, 1) : 0);
  if (both) {
    const mid = low - 1, lit = p.arms === 'type' && !asleep ? HUE.bright : P.prompt;
    fill(px, [[at, mid - 1], [at + 1, mid], [at, mid + 1]].filter(([x, y]) => free(x, y)), lit);
  }
  const fx = both ? at + 3 : at;
  const want = asleep ? (p.state === 'trust' ? 2 : 1) : p.state === 'loading' ? 1 + (p.k % Z.flame) : Z.flame + (BURN[p.eyes] ?? 0) + (p.breath ? 1 : 0);
  const tall = Math.max(1, Math.min(want, room + 1, FLAME_ROWS.length));
  const sway = clampI(p.ant.x, -1, 1) || (p.arms === 'type' && p.armPhase ? 1 : 0);
  // a shorter flame is the taller one's foot and its tip: never cut off flat
  for (let i = 0; i < tall; i++) {
    const [a, b] = i === tall - 1 && tall > 1 ? [1, 1] : FLAME_ROWS[i];
    const s = i === tall - 1 && tall > 2 ? sway : 0;
    for (let x = a; x <= b; x++) if (free(fx + x + s, low - i)) px[low - i][fx + x + s] = asleep ? (p.state === 'trust' ? FLAME.dim : flame) : flame;
  }
  if (!asleep && p.antColor == null && (p.arms === 'type' ? p.armPhase === 0 : p.eyes === 'happy')) fill(px, [[fx + 1, low]], FLAME.light); // its heart, lit

  // sparks over the roof: a wave, a jump
  if (!asleep && (p.arms === 'up' || p.arms === 'wave')) {
    const s = p.arms === 'wave' && p.armPhase ? 1 : 0;
    fill(px, [[14 - s + lean, top - 1 - s], [17 + s + lean, top - 2 + s]], flame);
  }
  // asleep: a z drifting up from the roof's side
  if (p.z != null) {
    const zx = x1 - 1 + Math.floor(p.z / 2), zy = top - 1 - p.z;
    fill(px, [[0, 0], [1, 0], [2, 0], [1, 1], [0, 2], [1, 2], [2, 2]].map(([x, y]) => [zx + x, zy + y]), p.z >= 3 ? 239 : 243);
  }
  return px;
}

// Curled up mid-jump: a ball of fire, its light going round as it spins. tones: its light, its body, its shaded rim.
function ball(px, p, [light, body, rim]) {
  const cy = GROUND - 3.5, r = 3.9;
  const inB = (x, y) => (x - MID) ** 2 + (y - cy) ** 2 <= r * r;
  for (let y = GROUND - 7; y <= GROUND; y++) for (let x = 11; x <= 20; x++) if (inB(x, y)) px[y][x] = !inB(x, y + 1) || !inB(x + 1, y) ? rim : body;
  const [gx, gy] = [[0, -2], [2, 0], [0, 2], [-2, 0]][((p.spin % 4) + 4) % 4];
  const cx = 15 + gx, y0 = Math.floor(cy) + gy;
  fill(px, [[cx, y0], [cx + 1, y0], [cx, y0 + 1], [cx + 1, y0 + 1]], light);
  return px;
}

// ── Pixels to characters ──────────────────────────────────────────────────────────────────────
// Two pixel rows to a character, drawn for how Terminal.app draws SF Mono (start.jsx botGlyph, measured
// from Terminal's own font): each cell takes the glyph whose thin sliver matches the pixels beside it.
const WINDOW_GREY = 30;
const CUBE = [0, 95, 135, 175, 215, 255];
function greyOf(n) {
  if (n == null) return WINDOW_GREY;
  if (n >= 232) return 8 + (n - 232) * 10;
  if (n < 16) return [0, 128, 0, 128, 0, 128, 0, 192, 128, 255, 0, 255, 0, 255, 0, 255][n] ?? 128;
  const i = n - 16;
  return Math.round(0.3 * CUBE[Math.floor(i / 36)] + 0.59 * CUBE[Math.floor(i / 6) % 6] + 0.11 * CUBE[i % 6]);
}
const apart = (a, b) => Math.abs(greyOf(a) - greyOf(b));
export function botGlyph(up, top, bottom, down) {
  if (top == null && bottom == null) return { ch: ' ' };
  if (top === bottom) return { ch: ' ', bg: top };
  const lower = 0.175 * Math.min(apart(top, bottom), apart(top, down));
  const upper = top == null ? Infinity : 2.145 * Math.min(apart(bottom, up), apart(bottom, top));
  if (upper < lower) return { ch: '▀', fg: top, bg: bottom ?? undefined };
  if (bottom == null) return { ch: '▄', fg: top, inverse: true };
  return { ch: '▄', fg: bottom, bg: top ?? undefined };
}

// The pose's pixels cut to what it covers: { px, x0, y0 } (x0, y0: where the cut starts on the canvas).
export function trimmed(px) {
  let x0 = RIG_W, x1 = -1, y0 = RIG_H, y1 = -1;
  px.forEach((row, y) => row.forEach((c, x) => { if (c != null) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }));
  if (x1 < 0) return { px: [], x0: 0, y0: 0 };
  return { px: px.slice(y0, y1 + 1).map((row) => row.slice(x0, x1 + 1)), x0, y0 };
}
