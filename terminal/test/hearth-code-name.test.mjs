// hearth code was Agentic Coder until 20 Dec 2026 (the owner's rename, "i want to name it hearth code"): the new name
// wherever it is seen, and the old one still understood where chats, files and installs from before still carry it.
// The launcher's side (the Terminal hook, the window's old app, the hearth command) is in update.test.mjs.
import { test, expect } from 'bun:test';
import { mkdirSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { isSmallTalk } from '../src/flows/index.mjs';
import { isMemoryRequest } from '../src/agent/memory.mjs';
import { realBuilt, BUILT_NOTE } from '../src/agent/studio.mjs';
import { windowApp } from '../src/window/server.mjs';
import { HOME, HEARTH_AGENTS } from '../../models/index.mjs';

test('its name, new or old, said to it: small talk, and a memory request', () => {
  for (const s of ['hi hearth code', 'hello hearth', 'thanks hearth code!', 'hi agentic coder']) expect(isSmallTalk(s)).toBe(true);
  for (const s of ["update hearth code's memory", 'save hearth memory', "update agentic coder's memory"]) expect(isMemoryRequest(s)).toBe(true);
});

test("a chat from before the rename: the design studio's folded line in the old name is still put back", () => {
  const real = '<style id="studio-css">.a{color:red}</style>';
  const old = '<style id="studio-css">/* built by Agentic Coder from the Tailwind classes: rebuilt after every change, so change the classes, never this line */</style>';
  expect(realBuilt(`${old}\n<p>x</p>`, `${real}\n<p>x</p>`)).toBe(`${real}\n<p>x</p>`);
  expect(realBuilt(`<style id="studio-css">${BUILT_NOTE}</style>`, real)).toBe(real);
  expect(BUILT_NOTE).toContain('built by hearth code');
});

test('the window built before the rename, still under its old name, is found until the launcher moves it', () => {
  const old = join(HOME, 'app', 'Agentic Coder Window.app');
  const exe = join(old, 'Contents', 'MacOS', 'agentic-coder-window'); // its program's name then too
  try {
    mkdirSync(join(exe, '..'), { recursive: true });
    writeFileSync(exe, '#!/bin/sh\n');
    chmodSync(exe, 0o755);
    expect(windowApp({})).toBe(exe);
  } finally {
    rmSync(old, { recursive: true, force: true });
  }
});

test("hearth's own agent of that name reads as an agent in the model menu, so it is not the app's name", () => {
  expect(HEARTH_AGENTS.find((a) => a.ask === 'hearth-code').name).toBe('hearth Code agent');
});
