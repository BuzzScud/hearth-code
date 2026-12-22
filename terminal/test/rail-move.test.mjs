// The rail's pages moved by hand (window/rail-move.js, 21 Dec 2026): the order it shows from the one kept, and where it is kept
// (/places/rail → settings.json). The drag itself: window-look.test.mjs, in a real browser.
import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makePlaces, railOrder } from '../src/window/places.mjs';
import { readSettingsFile, saveSettings } from '../src/app/store.mjs';

const src = readFileSync(join(import.meta.dir, '..', 'src', 'window', 'rail-move.js'), 'utf8');
const style = { textContent: '' };
const win = {};
new Function('window', 'document', 'matchMedia', src)(win, { createElement: () => style }, () => ({ matches: false }));
const { orderOf, usualOf } = win.RailMove;

test('the usual order: the headings, the pages by their id, the Code tools where they stand', () => {
  expect(usualOf([{ sec: 'Work', key: 'work' }, { id: 'chat' }, { act: 'side' }, { sec: 'Code', key: 'code' }, { codeat: true }, { id: 'p:map' }, { run: '/x' }]))
    .toEqual(['#work', 'chat', 'side', '#code', 'code:Files', 'code:Find in files', 'code:Source control', 'code:Tests', 'code:Run and debug', 'code:Problems', 'code:Terminal', 'p:map', '/x']);
});

test('the kept order: nothing kept is the usual one; a page the app no longer has goes; a new page comes after the one it follows; a heading is first', () => {
  const usual = ['#work', 'chat', 'side', '#code', 'files', 'map'];
  expect(orderOf(null, usual)).toEqual(usual);
  expect(orderOf(['#work', 'map', 'chat', 'side', '#code', 'files'], usual)).toEqual(['#work', 'map', 'chat', 'side', '#code', 'files']);
  expect(orderOf(['#work', 'gone', 'side', 'side', '#code', 'files', 'map'], usual)).toEqual(['#work', 'chat', 'side', '#code', 'files', 'map']);
  expect(orderOf(['chat', '#work', 'side', '#code'], usual)).toEqual(['#work', 'chat', 'side', '#code', 'files', 'map']);
});

test('/places/rail keeps the order in settings.json beside what is there, refuses what is no list of pages, and null is the usual order again', async () => {
  saveSettings({ effort: 'high' });
  const places = makePlaces({ folder: process.cwd() });
  const call = async (body) => { const r = await places.route(new Request('http://x/places/rail', body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }), new URL('http://x/places/rail')); return [r.status, await r.json()]; };
  const order = ['#work', 'p:map', 'code:Run and debug', '/connections', '#code'];
  expect(await call()).toEqual([200, { ok: true, order: null }]);
  expect(await call({ order })).toEqual([200, { ok: true, order }]);
  expect(await call()).toEqual([200, { ok: true, order }]);
  expect(readSettingsFile().data).toMatchObject({ effort: 'high', railOrder: order });
  for (const bad of [{}, { order: [] }, { order: 'chat' }, { order: ['</script><script>'] }, { order: [1] }]) expect((await call(bad))[0]).toBe(400);
  expect(railOrder()).toEqual(order);
  expect(await call({ order: null })).toEqual([200, { ok: true, order: null }]);
  expect('railOrder' in readSettingsFile().data).toBe(false);
});
