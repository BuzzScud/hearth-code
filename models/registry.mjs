// Where hearth code keeps its state on this Mac (~/.hearth-code), and how a model is asked to think.
// The models themselves are hearth's: runtime/remote.mjs names them (MODELS, DEFAULT_MODEL).
import { homedir, tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The state folder: ~/.hearth-code. HEARTH_CODE_HOME overrides.
export const stateHome = (home = homedir()) => join(home, '.hearth-code');
const NEW_HOME = stateHome();
const CHOSEN = process.env.HEARTH_CODE_HOME ?? NEW_HOME;
// Inside a test run (bun test sets NODE_ENV=test, and its children keep it) the home is never the real
// one, whatever the order the files load in: a throwaway takes its place. terminal/test/test-env.mjs gives every
// test process its own throwaway first, so this is the last line, not the usual one.
export const HOME = process.env.NODE_ENV === 'test' && resolve(CHOSEN) === NEW_HOME ? mkdtempSync(join(tmpdir(), 'hearth-code-test-home-')) : CHOSEN;
// Your own home, whatever HEARTH_CODE_HOME says: a copy of the app with a home of its own (a test, a preview, a
// worktree's try-out) is not you, and keeps its keys to itself (runtime/remote.mjs keyStore).
export const REAL_HOME = NEW_HOME;
export const isRealHome = (home = HOME) => resolve(home) === NEW_HOME;
export const LOG_DIR = join(HOME, 'logs');

// The thinking level for on/off plus an effort id ('medium' | 'high').
// Thinking off is the level without an effort (Low: answers straight away).
export function thinkingLevel(model, thinking, effort) {
  const levels = model?.thinkingLevels ?? [];
  if (!thinking) return levels.find((l) => !l.effort) ?? { id: 'low', label: 'Low', effort: null };
  return levels.find((l) => l.id === (effort ?? model?.thinkingEffort) && l.effort)
    ?? levels.find((l) => l.id === model?.thinkingEffort)
    ?? { id: 'on', label: 'On', effort: null };
}

// The thinking a reply may use follows Effort: a model's own budget (thinkingBudget) is Medium's; High gets twice
// it, Low (where Low still thinks) half, never under THINK_FLOOR. A cap picked in /effort (thinkingFixed,
// limits.mjs modelWithLimits) holds at every level, and a model on a service keeps its own levels' budgets
// (hearth's HEARTH_THINK).
export const THINK_SCALE = { low: 0.5, medium: 1, high: 2, xhigh: 2 };
const THINK_FLOOR = 512;
export function effortBudget(model, effort) {
  const base = model?.thinkingBudget ?? 2048;
  if (model?.remote) return model?.thinkingLevels?.find((l) => l.id === effort)?.budget ?? base;
  if (model?.thinkingFixed) return base;
  return Math.max(THINK_FLOOR, Math.round(base * (THINK_SCALE[effort ?? model?.thinkingEffort] ?? 1)));
}
// The most any level may think.
export const serverBudget = (model) => (model?.thinkingFixed || model?.remote ? model?.thinkingBudget ?? 2048 : effortBudget(model, 'high'));

// What to send the chat template for thinking off, or on at an effort.
export function thinkingKwargs(model, thinking, effort) {
  const own = model?.templateKwargs ?? {};
  if (!thinking) return { ...own, enable_thinking: false };
  const lv = thinkingLevel(model, true, effort);
  return { ...own, enable_thinking: true, ...(lv.effort ? { reasoning_effort: lv.effort } : {}) };
}
