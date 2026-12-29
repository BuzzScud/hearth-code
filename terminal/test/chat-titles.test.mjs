// A chat's title where its first message says nothing (24 Dec 2026, the owner's home page listed a chat called "1": the first
// message is the title, and that one answered a question). The lists show your first later message with real words, else the first
// line the model wrote; the saved title changes as soon as you write one (app-run.mjs).
import { test, expect } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = join(mkdtempSync(join(tmpdir(), 'hearth-code-titles-')), 'home');
process.env.HEARTH_CODE_HOME = home;
const { weakTitle, betterTitle, titleOf, chipless } = await import('../src/app/home-nav.mjs');
const { titleOf: tabTitle } = await import('../src/window/server.mjs');
const { saveSession, listSessions } = await import('../src/app/store.mjs');

const BYPASS = "\n\n(Bypass permissions is on: you may do whatever the user's own Terminal can.)";

test('a title of fewer than four letters or digits says nothing; a short real one does', () => {
  for (const t of ['1', '2', 'ok', 'yes', 'y', 'go', 'no', '?', '  ', '', '[Image #1]', '[Image #1] ok', 'A.']) expect([t, weakTitle(t)]).toEqual([t, true]);
  for (const t of ['help', 'fix it', 'why?? no', '2026', '[Image #1] analyze the errors and fix them', 'héllo wörld', '(untitled)']) expect([t, weakTitle(t)]).toEqual([t, false]);
});

test('the title shown: your first later message with real words, else what the model wrote first, else as it is', () => {
  // the chat of that morning: "1" twice, then the model's answer
  const one = [{ role: 'system', content: 'You are hearth code.' }, { role: 'user', content: `1${BYPASS}` }, { role: 'assistant', content: '' }, { role: 'tool', content: 'The user did not answer.' }, { role: 'user', content: `1${BYPASS}` }, { role: 'assistant', content: "Got it — you picked option 1, so I'll check recent work and give you a short status.\n\n**Recent work (hearth):**\n- Latest deploy" }];
  expect(betterTitle('1', one)).toBe("Got it — you picked option 1, so I'll check recent work and give you a short sta"); // 80 characters, as a saved title is
  // a later message of yours wins, without what the app added after it; an automatic note is not yours
  expect(betterTitle('ok', [{ role: 'user', content: 'ok' }, { role: 'assistant', content: 'Which file?' }, { role: 'user', content: '[Automatic note: the tests ran]' }, { role: 'user', content: `the tax   rounding in\ncheckout.mjs${BYPASS}` }])).toBe('the tax rounding in checkout.mjs');
  // the model's own first line, without its marks
  expect(betterTitle('yes', [{ role: 'user', content: 'yes' }, { role: 'assistant', content: '\n## **Done:** the menu is one line\nmore' }])).toBe('Done: the menu is one line');
  // pieces (a picture with words), nothing better, and a real title left alone
  expect(betterTitle('[Image #1]', [{ role: 'user', content: [{ type: 'image' }, { type: 'text', text: '[Image #1]' }] }, { role: 'user', content: [{ type: 'text', text: 'what is on this screen?' }] }])).toBe('what is on this screen?');
  expect([betterTitle('1', []), betterTitle('1'), betterTitle('1', [{ role: 'user', content: '1' }, { role: 'assistant', content: 'ok' }])]).toEqual(['1', '1', '1']);
  expect(betterTitle('fix the bug', [{ role: 'user', content: 'fix the bug' }, { role: 'user', content: 'and write the tests for it too' }])).toBe('fix the bug');
});

test('the lists of chats show the better title; the saved one is not changed', () => {
  const cwd = join(home, 'Desktop');
  saveSession(cwd, 'chat-1', { title: '1', messages: [{ role: 'user', content: `1${BYPASS}` }, { role: 'assistant', content: 'Got it: you picked option 1.' }] });
  saveSession(cwd, 'chat-2', { title: 'analyze the errors and fix them', messages: [{ role: 'user', content: 'analyze the errors and fix them' }] });
  const list = listSessions(cwd);
  expect(Object.fromEntries(list.map((s) => [s.id, [s.title, s.turns]]))).toEqual({ 'chat-1': ['Got it: you picked option 1.', 1], 'chat-2': ['analyze the errors and fix them', 1] });
  expect(titleOf(list.find((s) => s.id === 'chat-1'))).toBe('Got it: you picked option 1.');
});

// 28 Dec 2026, the owner's tab "[Image #1] analyze the image a…": an attachment's chip says nothing as a title
test("a title leaves out its attachments' chips: the chat's title, the lists of chats and the window's tab", () => {
  expect(chipless('[Image #1] analyze the image // can we clean up the chat?')).toBe('analyze the image // can we clean up the chat?');
  expect(chipless('look at [PDF #2] and [File #3] please [Folder #4]')).toBe('look at and please');
  expect(chipless('[Image #1]')).toBe('[Image #1]');
  expect(weakTitle('[Image #1] [PDF #2] ok')).toBe(true);
  expect(betterTitle('[Image #12] why is it cut off?')).toBe('why is it cut off?');
  expect(tabTitle({ st: { order: ['u1'], items: { u1: { t: 'user', text: '[Image #1] analyze the image\nand fix it' } } } })).toBe('analyze the image and fix it');
});
