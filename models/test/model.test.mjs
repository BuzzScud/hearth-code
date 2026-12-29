// The models part as the terminal sees it: hearth is the one model, its effort levels, and the thinking a level asks for.
import { test, expect } from 'bun:test';
import { MODELS, DEFAULT_MODEL, HEARTH_REMOTE, HEARTH_ADDRESS, HEARTH_MODEL, modelById, thinkingLevel, thinkingKwargs, effortBudget, stateHome, sourceOf, directUrl } from '../index.mjs';

test('hearth is the one model, and the default', () => {
  expect(Object.keys(MODELS)).toEqual(['hearth']);
  expect(DEFAULT_MODEL).toBe('hearth');
  expect(modelById('hearth')).toBe(MODELS.hearth);
  expect(modelById('qwen')).toBe(null);
  const m = MODELS.hearth;
  expect(m.name).toBe('hearth 4.0');
  expect(m.remote).toMatchObject({ source: 'hearth', kind: 'openai', model: HEARTH_MODEL });
});

test('a new set-up starts on hearth\'s address, with its key kept under hearth', () => {
  expect(HEARTH_REMOTE).toMatchObject({ use: true, source: 'hearth', kind: 'openai', address: HEARTH_ADDRESS, connect: 'https', key: true, keyId: 'hearth' });
  expect(sourceOf(HEARTH_REMOTE)).toBe('hearth');
  // The calls add /v1/… themselves, so the address is kept without it.
  expect(directUrl(HEARTH_REMOTE)).toBe(HEARTH_ADDRESS.replace(/\/v1$/, ''));
});

test('hearth\'s five levels: Off answers at once, the rest think, Medium by default', () => {
  const m = MODELS.hearth;
  expect(m.thinkingLevels.map((l) => l.id)).toEqual(['off', 'low', 'medium', 'high', 'extra']);
  expect(m.thinkingEffort).toBe('medium');
  expect(thinkingLevel(m, false).id).toBe('off');
  expect(thinkingLevel(m, true, 'high').effort).toBe('high');
  expect(thinkingLevel(m, true, 'extra').effort).toBe('xhigh');
  expect(thinkingKwargs(m, false)).toEqual({ enable_thinking: false });
  expect(thinkingKwargs(m, true, 'low')).toEqual({ enable_thinking: true, reasoning_effort: 'low' });
  // A model on a service keeps its own budgets: Extra high's 8,192, the rest the model's own.
  expect(effortBudget(m, 'extra')).toBe(8192);
  expect(effortBudget(m, 'medium')).toBe(m.thinkingBudget);
});

test('the state folder is ~/.hearth-code', () => {
  expect(stateHome('/Users/x')).toBe('/Users/x/.hearth-code');
});
