// The server under the chat box, left of the folder (20 Dec 2026, the owner: "show the server we are using, to the left of
// the desktop text"): the window's own serverNow, taken from the page and run here, says the server hearth's door named
// for the last answer, else the service, else This Mac; the row under the box draws it before the folder.
import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/window/ui.html', import.meta.url), 'utf8');
const doorName = /^const doorName = .*$/m.exec(page)?.[0];
const serverNameSrc = /^const serverName = .*$/m.exec(page)?.[0];
const serverNowSrc = /^function serverNow\(st\) \{[\s\S]*?^\}$/m.exec(page)?.[0];
const serverNow = new Function(`${doorName}\n${serverNameSrc}\n${serverNowSrc}\nreturn serverNow;`)();

test('it names the server hearth answered on, and follows the last answer', () => {
  const hearth = { models: [{ id: 'hearth', where: 'employee.hearth.monster', on: true }], model: { remote: true } };
  expect(serverNow({ ...hearth, served: { model: 'qwen4:35b-a3b', door: 'neptune' } }).name).toBe('Neptune');
  expect(serverNow({ ...hearth, served: { model: 'qwen4:35b-a3b', door: 'oceanus' } }).name).toBe('Oceanus');
  expect(serverNow({ ...hearth, served: { model: 'qwen4:35b-a3b', door: 'poseidon-seats' } }).name).toBe('Poseidon');
  expect(serverNow({ ...hearth, served: { model: 'qwen4:35b-a3b', door: 'mini-2' } }).name).toBe('Mini 2');
  // before the first answer: the service, never an empty slot
  expect(serverNow(hearth).name).toBe('hearth');
});

test('another service says its address, a model on this Mac says This Mac, and no model says nothing', () => {
  expect(serverNow({ models: [{ id: 'openai', where: '192.0.2.10', on: true }], model: { remote: true } }).name).toBe('192.0.2.10');
  expect(serverNow({ models: [{ id: 'ollama', where: 'this Mac · localhost', on: true }], model: { remote: true } }).name).toBe('This Mac');
  expect(serverNow({ models: [], modelName: 'qwen', model: { remote: false } }).name).toBe('This Mac');
  expect(serverNow({})).toBe(null);
});

// the usage chip (26 Dec 2026) stands between the spacer and the server: the server is still just before the folder
test('the row under the box draws the server just before the folder', () => {
  expect(page).toContain(`'<span class="sp"></span>' + useChipHtml(st) + serverHtml(st) + '<span class="mf"`);
});
