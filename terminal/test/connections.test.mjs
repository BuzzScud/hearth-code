// /connections (7 Dec 2026, the owner's pick "B · Like phone widgets"): the cards, what each says, who uses it, and
// what enter does. The set-up: hearth with a key it refused, hearth's MCP server, web search off. (Since 28 Dec 2026
// hearth is the one model service: the Claude API, another service, This Mac and the door have no cards.)
import { test, expect } from 'bun:test';
import { cardsOf, jobsOf, troubleOf, openBoard, moveBoard, enterOf, keyProblem, colsFor, sumWords, summaryOf } from '../src/app/connections.mjs';
import { remotesOf } from '../src/app/remote-form.mjs';

const settings = {
  remote: { source: 'hearth', kind: 'openai', address: 'https://customers.hearth.monster/api/v1', model: 'hearth', connect: 'https', key: true, keyEnd: '8CfY', keyId: 'hearth', use: true },
  remotes: {
    hearth: { source: 'hearth', kind: 'openai', address: 'https://customers.hearth.monster/api/v1', model: 'hearth', connect: 'https', key: true, keyEnd: '8CfY', keyId: 'hearth' },
  },
};
const hearth = { kind: 'openai', source: 'hearth', address: 'https://customers.hearth.monster/api/v1', port: null, connect: 'https', keyId: 'hearth' };
const profiles = {
  profiles: { Main: { server: hearth, model: 'hearth' }, Vision: { server: hearth, model: 'hearth-lite' }, Fast: { server: hearth, model: 'hearth-2b' } },
  uses: { 'ai:main': 'Main', 'ai:pictures': 'Vision', 'ai:btw': 'Fast', 'ai:side': 'Fast', 'ai:designWrite': 'Main', 'ai:designCheck': 'Vision' },
};
const mcp = [{ name: 'hearth', on: true, state: 'connected', tools: 58, off: 0, reads: 45, where: 'customers.hearth.monster' }];
const web = { search: 'off', fetch: true, keys: {} };
const refused = 'reached in 101 ms, but the API key was not accepted';
const board = (more = {}) => cardsOf({ settings, saved: remotesOf(settings), profiles, mcp, web, ...more });

test('the owner’s set-up: hearth refused its key and holds its fix; the others say how they are', () => {
  const { cards, sum } = board({ win: { source: 'hearth', state: 'down', why: refused } });
  expect(cards.map((c) => c.id)).toEqual(['hearth', 'mcp:hearth', 'web', 'add']);
  const h = cards.find((c) => c.id === 'hearth');
  expect(h).toMatchObject({ state: 'bad', big: 'Refused its key', tag: '••8CfY', inUse: true, fix: { label: 'Paste a new key', kind: 'key', at: 'hearth’s API page (Tools → API)' } });
  expect(h.hint).toBe('It answered, so the address is right: only the key is wrong.');
  // every job runs on hearth: the profiles name its models, and the ones no profile names are the window's own (hearth too)
  expect(h.jobs).toEqual(['Main conversation', '/btw', 'Side jobs', 'Pictures', 'Code search', 'Second opinion', 'UI design · writes', 'UI design · checks', '/agents', 'Helpers it starts']);
  expect(cards.find((c) => c.id === 'mcp:hearth')).toMatchObject({ state: 'ok', big: '58 tools', says: '45 only read · 13 may change things · each asks first' });
  expect(cards.find((c) => c.id === 'web')).toMatchObject({ state: 'off', big: 'Off' });
  expect(sum).toEqual({ bad: 1, ok: 1, off: 1, busy: 0, unknown: 0 });
  expect(sumWords(sum)).toBe('1 needs you · 1 working · 1 off');
  // No key anywhere on a card: only its last four.
  expect(JSON.stringify(cards)).not.toMatch(/h[kc]_|sk-ant/);
});

test('once the new key works every card is fine, and checks in flight say so', () => {
  const ok = board({ win: { source: 'hearth', state: 'on' }, live: { hearth: { ok: true, ms: 312 } } });
  expect(ok.cards.find((c) => c.id === 'hearth')).toMatchObject({ state: 'ok', big: 'Working', fix: null, says: 'answered in 312 ms' });
  expect(sumWords(ok.sum)).toBe('All working · 1 off');
  const busy = board({ live: { hearth: { state: 'checking' } } });
  expect(busy.cards.find((c) => c.id === 'hearth')).toMatchObject({ state: 'busy', big: 'Checking…' });
});

test('what went wrong is sorted: the key, or getting there', () => {
  expect(troubleOf(refused)).toMatchObject({ kind: 'key', big: 'Refused its key', fix: 'Paste a new key' });
  expect(troubleOf("The remote's API key is missing from the Keychain")).toMatchObject({ kind: 'key', big: 'Its key is missing' });
  expect(troubleOf('reached in 30 ms, but it needs an API key')).toMatchObject({ kind: 'key', big: 'Needs a key' });
  expect(troubleOf('nothing listening at 10.0.0.5:11434')).toMatchObject({ kind: 'reach', big: 'Not answering', fix: 'Check its address' });
  expect(troubleOf('Nothing is listening at that address and port')).toMatchObject({ kind: 'reach' });
  expect(troubleOf('it would not answer: 500')).toMatchObject({ kind: 'other' });
  // hearth saved with no key at all: it needs one, and the card says so before any check.
  const s2 = { ...settings, remotes: { ...settings.remotes, hearth: { ...settings.remotes.hearth, key: false, keyEnd: null } } };
  const c = cardsOf({ settings: s2, saved: remotesOf(s2), profiles }).cards.find((x) => x.id === 'hearth');
  expect(c).toMatchObject({ state: 'bad', big: 'Needs a key', tag: 'no key', fix: { kind: 'key' } });
});

test('who does what: each job and its service, and with no profiles every job is the window’s', () => {
  const saved = remotesOf(settings);
  const jobs = jobsOf({ profiles, saved, inUse: 'hearth' });
  expect(jobs.find((j) => j.id === 'pictures')).toMatchObject({ service: 'hearth', model: 'hearth-lite', profile: 'Vision' });
  expect(jobs.find((j) => j.id === 'btw')).toMatchObject({ service: 'hearth', model: 'hearth-2b', profile: 'Fast' });
  expect(jobs.find((j) => j.id === 'search')).toMatchObject({ label: 'Code search', service: 'hearth', profile: 'Main' }); // no profile of its own: Main's
  expect(jobsOf({ profiles: null, saved, inUse: 'hearth' }).every((j) => j.service === 'hearth' && j.profile === null)).toBe(true);
});

test('the board as a picker: starts on what needs you, moves by card and by row, enter does the card’s fix', () => {
  const { cards } = board({ win: { source: 'hearth', state: 'down', why: refused } });
  let pk = openBoard({ cards });
  expect(cards[pk.index].id).toBe('hearth');
  expect(openBoard({ cards, keyFor: 'hearth' })).toMatchObject({ view: 'key', keyFor: 'hearth', typed: '' });
  pk = moveBoard(pk, cards, { rightArrow: true }, 3);
  expect(cards[pk.index].id).toBe('mcp:hearth');
  pk = moveBoard(pk, cards, { downArrow: true }, 3);
  expect(cards[pk.index].id).toBe('add'); // the row under it: clamped to the last card
  expect(moveBoard({ index: 0 }, cards, { leftArrow: true }, 3).index).toBe(0);
  expect(enterOf(cards.find((c) => c.id === 'hearth'))).toEqual({ do: 'key', source: 'hearth' });
  expect(enterOf(cards.find((c) => c.id === 'mcp:hearth'))).toEqual({ do: 'mcp', name: 'hearth', signin: false });
  expect(enterOf(cards.find((c) => c.id === 'web'))).toEqual({ do: 'web' });
  expect(colsFor(150)).toBe(4); expect(colsFor(100)).toBe(3); expect(colsFor(80)).toBe(2); expect(colsFor(50)).toBe(1);
});

test('a key typed in the field is looked at before it is sent', () => {
  expect(keyProblem('hearth', '')).toBe('paste the key, then enter');
  expect(keyProblem('hearth', 'abc')).toBe('hearth’s keys start hc_');
  expect(keyProblem('hearth', 'hc_Q7xv2LmP9wR4tY8uZ3aB6cD1eF0g')).toBe(null);
  expect(keyProblem('hearth', 'hk_Q7xv2LmP9wR4tY8uZ3aB6cD1eF0g')).toBe(null); // a staff key still reads as one
  expect(keyProblem('hearth', 'hc_ab cd')).toBe('a key has no spaces');
  expect(keyProblem('openai', 'short')).toBe('that is too short for a key');
  expect(summaryOf([{ group: 'add', state: 'off' }])).toEqual({ bad: 0, ok: 0, off: 0, busy: 0, unknown: 0 });
});
