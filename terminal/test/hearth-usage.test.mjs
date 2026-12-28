// What is left on your hearth account (21 Dec 2026, the owner: "display the customer usage somewhere on hearth code when they use
// it, or they type /usage", then of the drawing "build in the usage, its perfect"): hearth's answer read and cleaned, the corner's
// words at each width, the /usage card (every row exactly as wide as the window), a refusal for want of tokens told at once and
// never waited out, and how hearth code names itself so its tokens are told from another tool's.
import { test, expect, afterAll } from 'bun:test';
import { createServer } from 'node:http';
import { fetchUsage, usageFrom, outOfTokens, isHearthSite, hearthUsed, HEARTH_AGENT } from '../src/agent/hearth-usage.mjs';
import { cornerWords, cornerChip, hearthCard, usageShown, standOf, tok, pctWord, whenWords, chatWords, todayWords, useWords, useShown } from '../src/app/hearth-usage-card.mjs';
import { textOf } from '../src/app/usage-bar.mjs';
import { isBusy } from '../src/agent/busy.mjs';
import { streamChat } from '../src/agent/client.mjs';
import { matchCommands } from '../src/app/commands.mjs';
import { setEndpoint, dropEndpoint } from '../../models/index.mjs';

const JAN = new Date(2027, 0, 4, 9).getTime();
const answer = (over = {}) => ({ object: 'usage', limited: true, plan: 'Pro', used: 7_400_000, tokens: 12_000_000, left: 4_600_000, stopped: false, why: null, resetAt: JAN, endsAt: null, renews: true, url: 'https://customers.example/usage', by: { code: 6_100_000, chats: 1_300_000, other: 0, today: 412_000 }, ...over });
const of = (over) => usageFrom(answer(over));

test('hearth\'s answer: its numbers, one-line words, and nothing that is not one', () => {
  expect(of()).toMatchObject({ limited: true, plan: 'Pro', used: 7_400_000, tokens: 12_000_000, left: 4_600_000, extra: null, stopped: false, resetAt: JAN, renews: true, by: { code: 6_100_000, chats: 1_300_000, other: 0, today: 412_000 } });
  expect(usageFrom({ error: 'no' })).toBeNull();
  expect(usageFrom(null)).toBeNull();
  // a server's words never bring a control character or a second line to the screen, and only a web page is opened
  expect(of({ plan: 'Pro\u001b[31m\nx', why: 'a\n\nb' })).toMatchObject({ plan: 'Pro [31m x', why: 'a b' });
  expect(of({ url: 'file:///etc/passwd' }).url).toBeNull();
  expect(of({ left: -5, used: 'x' })).toMatchObject({ left: 0, used: 0 });
  // a staff key: today's alone
  expect(usageFrom({ object: 'usage', limited: false, name: 'M2 coder', today: 412_000, jobs: 36 })).toMatchObject({ limited: false, name: 'M2 coder', today: 412_000, jobs: 36 });
});

test('numbers and days as the website says them', () => {
  expect([950, 1000, 38_400, 214_000, 999_600, 4_600_000, 12_000_000].map(tok)).toEqual(['950', '1K', '38K', '214K', '1M', '4.6M', '12M']);
  expect([pctWord(0, 10), pctWord(1, 100_000), pctWord(8, 1000), pctWord(619, 1000), pctWord(9999, 10_000), pctWord(10, 10)]).toEqual(['0%', '<0.1%', '0.8%', '61%', '99%', '100%']);
  expect(whenWords(of())).toBe('starts again 4 Jan');
  expect(whenWords(of({ renews: false }))).toBe('paid until 4 Jan');
  expect(whenWords(of({ resetAt: null, endsAt: JAN, renews: false }))).toBe('ends 4 Jan');
});

test('the corner: quiet with plenty left, amber with the day under a fifth, red at none; shorter where there is less room', () => {
  expect([standOf(of()), cornerWords(of())]).toEqual(['ok', ['Pro · 4.6M left', '4.6M left']]);
  const low = of({ plan: 'Free', tokens: 250_000, used: 212_000, left: 38_000 });
  expect([standOf(low), cornerWords(low)]).toEqual(['low', ['Free · 38K left · starts again 4 Jan', 'Free · 38K left', '38K left']]);
  const out = of({ plan: 'Free', tokens: 250_000, used: 250_400, left: 0, stopped: true });
  expect([standOf(out), cornerWords(out)]).toEqual(['out', ['Free · 0 left', '0 left']]);
  // the plan used and an extra-usage budget still answering
  const extra = of({ left: 0, used: 12_150_000, extra: { usedCents: 120, budgetCents: 1000 } });
  expect([standOf(extra), cornerWords(extra)]).toEqual(['extra', ['Pro · extra $1.20 of $10.00', 'extra $1.20']]);
  expect(textOf(cornerChip(low))).toBe('Free · 38K left · starts again 4 Jan');
  expect(textOf(cornerChip(low, 24))).toBe('Free · 38K left');
  expect(textOf(cornerChip(low, 0))).toBe('38K left');
  expect([cornerChip(of())[0].fg, cornerChip(low)[0].fg, cornerChip(out)[0].fg]).toEqual([252, 215, 203]);
  // a staff key has no month: nothing in the corner
  const staff = usageFrom({ object: 'usage', limited: false, today: 5 });
  expect([cornerWords(staff), cornerChip(staff), usageShown(staff), cornerChip(null)]).toEqual([[], [], null, []]);
  expect(usageShown(low)).toEqual({ text: 'Free · 38K left · starts again 4 Jan', tone: 'warn', plan: 'Free', used: '212K', tokens: '250K', left: '38K', pct: 85, when: 'starts again 4 Jan' });
});

test('/usage on hearth: the card as it was drawn, every row as wide as the window', () => {
  const rows = (u, w, o) => hearthCard(u, w, o).map(textOf);
  for (const w of [60, 80, 100, 152]) {
    for (const u of [of(), of({ by: null }), of({ stopped: true, left: 0, why: 'You’ve used this month’s 12,000,000 tokens. hearth starts again on 4 Jan at 14:00 UTC, or add an account in Usage and plan to keep going now.' }), usageFrom({ object: 'usage', limited: false, name: 'M2 coder', today: 1 }), null]) {
      const r = rows(u, w);
      expect(r.map((l) => [...l].length)).toEqual(r.map(() => w));
      expect([r[0].slice(0, 20), r[0].at(-1), r.at(-1)[0], r.at(-1).at(-1)]).toEqual(['╭─ Your hearth usage', '╮', '╰', '╯']);
    }
  }
  const card = rows(of(), 100).map((l) => l.replace(/^│ | *│$/g, '').trimEnd());
  expect(card[0]).toMatch(/^╭─ Your hearth usage · Pro ─+ p plans · r refresh · esc ─╮$/);
  expect(card.slice(1, -1)).toEqual(['', `${'━'.repeat(40)}  61% used`, '7.4M of 12M tokens this month · starts again 4 Jan', '', 'hearth code   6.1M', 'Chats         1.3M', 'Today         412K', '', 'More tokens: customers.example/usage']);
  // 61.7% of the line is filled, the rest faint
  const line = hearthCard(of(), 100)[2];
  expect(line.filter((s) => s.t.startsWith('━')).map((s) => [s.t.length, s.fg])).toEqual([[25, 255], [15, 237]]);
  // other tools on the account get a row of their own, so the rows add up; an extra-usage budget too
  const more = rows(of({ by: { code: 1000, chats: 2000, other: 3000, today: 4000 }, extra: { usedCents: 120, budgetCents: 1000 } }), 100).join('\n');
  expect(more).toContain('Other apps    3K');
  expect(more).toContain('Extra usage   $1.20 of $10.00');
  // used up: hearth's own words
  expect(rows(of({ stopped: true, left: 0, used: 12_000_000, why: 'You’ve used this month’s tokens.' }), 100).join('\n')).toMatch(/100% used[\s\S]+You’ve used this month’s tokens\./);
  // a pass is not a month, and a staff key has none
  expect(rows(of({ plan: 'Friends & family', resetAt: null, endsAt: JAN }), 100).join('\n')).toContain('7.4M of 12M tokens · ends 4 Jan');
  expect(rows(usageFrom({ object: 'usage', limited: false, name: 'M2 coder', today: 412_000, jobs: 36 }), 100).join('\n')).toMatch(/· M2 coder [\s\S]+412K tokens today · 36 requests[\s\S]+no monthly limit/);
  expect(rows(null, 80, { asking: true })[0]).toContain('asking hearth…');
});

// The chat's own count (26 Dec 2026, the owner: the usage counter goes in hearth code): what this conversation has spent, read + written.
test('what this chat has spent: the footer\'s words, and a row of the /usage card under where the month went, staff\'s too', () => {
  expect([chatWords(38_400), chatWords(950), chatWords(4_600_000), chatWords(0), chatWords(null), chatWords(-5)]).toEqual(['this chat 38K', 'this chat 950', 'this chat 4.6M', '', '', '']);
  const rows = (u, w, o) => hearthCard(u, w, o).map(textOf);
  const staff = usageFrom({ object: 'usage', limited: false, name: 'M2 coder', today: 412_000, jobs: 36 });
  for (const w of [60, 80, 100, 152]) {
    for (const u of [of(), of({ by: null }), staff, null]) {
      const r = rows(u, w, { chat: 38_400 });
      expect(r.map((l) => [...l].length)).toEqual(r.map(() => w));
    }
  }
  const card = rows(of(), 100, { chat: 38_400 }).map((l) => l.replace(/^│ | *│$/g, '').trimEnd());
  expect(card.slice(5, 9)).toEqual(['hearth code   6.1M', 'Chats         1.3M', 'Today         412K', 'This chat     38K']);
  // before hearth says where the month went, and with an extra-usage budget: the chat's row still there, above the budget's
  expect(rows(of({ by: null }), 100, { chat: 38_400 }).join('\n')).toMatch(/where they went shows after r[\s\S]+This chat     38K/);
  expect(rows(of({ extra: { usedCents: 120, budgetCents: 1000 } }), 100, { chat: 38_400 }).join('\n')).toMatch(/This chat     38K[\s\S]+Extra usage/);
  expect(rows(staff, 100, { chat: 38_400 }).join('\n')).toMatch(/no monthly limit[\s\S]+This chat     38K/);
  // nothing spent yet, or no count given: the card as it was
  for (const o of [{ chat: 0 }, {}]) for (const u of [of(), staff]) expect(rows(u, 100, o)).toEqual(rows(u, 100));
  expect(rows(null, 80, { asking: true, chat: 38_400 }).join('\n')).not.toContain('This chat');
});

test('no tokens left is told at once: hearth\'s words, never waited out as a busy service', () => {
  const text = (code, message = 'You’ve used this month’s 250,000 free tokens.') => JSON.stringify({ error: { message, type: 'hearth', code } });
  for (const code of ['month', 'month-room', 'budget']) {
    const e = outOfTokens(429, text(code));
    expect(e).toMatchObject({ message: 'You’ve used this month’s 250,000 free tokens.', status: 429, outOf: code });
    expect(isBusy(e)).toBe(false);
  }
  // a busy service, another service's 429, and any other answer stay what they were
  expect(outOfTokens(429, text('busy'))).toBeNull();
  expect(outOfTokens(429, JSON.stringify({ error: { message: 'Rate limit', type: 'requests', code: 'month' } }))).toBeNull();
  expect(outOfTokens(503, text('month'))).toBeNull();
  expect(outOfTokens(429, '<html>')).toBeNull();
  expect(isBusy(Object.assign(new Error('Rate limit'), { status: 429 }))).toBe(true);
});

const seen = [];
let next = () => [200, {}];
const server = createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c;
  seen.push({ path: req.url, agent: req.headers['user-agent'], auth: req.headers.authorization, body: b ? JSON.parse(b) : null });
  const [status, body, type = 'application/json'] = next(req);
  res.writeHead(status, { 'content-type': type });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/api`;
afterAll(() => { dropEndpoint(url); server.closeAllConnections?.(); server.close(); });

test('asking hearth: the key, this program\'s name, today from this Mac\'s midnight, and an older hearth said as one', async () => {
  setEndpoint(url, { remote: true, kind: 'openai', key: 'hc_test', model: 'hearth', label: 'customers', hearth: true });
  next = () => [200, answer()];
  const noon = new Date(2026, 11, 21, 12, 30).getTime();
  expect(await fetchUsage(url)).toMatchObject({ plan: 'Pro', left: 4_600_000 });
  await fetchUsage(`${url}/`, { by: true, now: noon });
  expect(seen.map((s) => [s.path, s.agent, s.auth])).toEqual([['/api/v1/usage', HEARTH_AGENT, 'Bearer hc_test'], [`/api/v1/usage?by=1&since=${new Date(2026, 11, 21).getTime()}`, HEARTH_AGENT, 'Bearer hc_test']]);
  next = () => [404, { error: 'not found' }];
  expect(await fetchUsage(url)).toEqual({ missing: true });
  next = () => [200, '<!doctype html>', 'text/html'];
  expect(await fetchUsage(url)).toEqual({ missing: true });
  next = () => [401, { error: { message: "That API key isn't right, or it was revoked.", type: 'hearth', code: 'key' } }];
  expect(await fetchUsage(url)).toEqual({ error: "That API key isn't right, or it was revoked." });
});

test('a request to hearth: named as hearth code, one try when the tokens are gone, and an answer says the month moved', async () => {
  const ask = async () => { const out = []; for await (const e of streamChat({ url, messages: [{ role: 'user', content: 'hi' }], maxTokens: 10 })) out.push(e); return out; };
  let moved = 0;
  const on = () => { moved++; };
  hearthUsed.on('used', on);
  seen.length = 0;
  next = () => [200, `data: ${JSON.stringify({ model: 'hearth', choices: [{ delta: { content: 'Hello.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 2 } })}\n\ndata: [DONE]\n\n`, 'text/event-stream'];
  const got = await ask();
  expect(got.map((e) => e.type)).toEqual(['text', 'done']);
  expect([seen[0].path, seen[0].agent, moved]).toEqual(['/api/v1/chat/completions', HEARTH_AGENT, 1]);
  seen.length = 0;
  next = () => [429, { error: { message: 'You’ve used this month’s 250,000 free tokens. Choose a plan in Usage and plan to keep going now, or they start again on 1 Jan.', type: 'hearth', code: 'month' } }];
  const t0 = Date.now();
  const e = await ask().then(() => null, (x) => x);
  hearthUsed.off('used', on);
  expect(e).toMatchObject({ outOf: 'month', status: 429 });
  expect(e.message).toContain('they start again on 1 Jan');
  expect(seen).toHaveLength(1); // before: five tries over two minutes
  expect(Date.now() - t0).toBeLessThan(2000);
  expect(moved).toBe(1);
});

test('hearth\'s site by its address, and /usage in the menu on hearth as on the Claude API', () => {
  expect(['https://customers.hearth.monster/api', 'https://staff.example.invalid/door', 'https://hearth.monster.example.com', 'nope'].map(isHearthSite)).toEqual([true, true, false, false]);
  const names = (o) => matchCommands('/us', o).map((c) => c.name);
  expect(names({ remote: true, side: true })).not.toContain('usage');
  expect(names({ remote: true, side: true, hearth: true })).toContain('usage');
  expect(names({ remote: true, side: true, claude: true })).toContain('usage');
  // /key stays the Claude API's
  expect(matchCommands('/key', { remote: true, side: true, hearth: true }).map((c) => c.name)).not.toContain('key');
});

// A staff key's day and the window's chip (26 Dec 2026, the owner: "a usage counter here, to see the usage im using"; their pick
// "2 · Chip with a card"): today's tokens and this chat's, there from the start, counted only from what hearth reports.
test('a staff key: "44K today · this chat 0" from the start; a plan or no hearth keeps the chat\'s words alone', () => {
  const staff = usageFrom({ object: 'usage', limited: false, name: 'M4 coder', used: 0, today: 43_907, jobs: 3 });
  expect([todayWords(staff), todayWords(of()), todayWords(null)]).toEqual(['44K today', '', '']);
  expect([useWords(staff, 0), useWords(staff, 45_975), useWords(of(), 38_400), useWords(of(), 0), useWords(null, 950), useWords(null, 0)])
    .toEqual(['44K today · this chat 0', '44K today · this chat 46K', 'this chat 38K', '', 'this chat 950', '']);
  expect(useShown(staff, { tokens: 45_975, in: 44_124, out: 1_851 })).toEqual({ lead: { text: '44K today', short: '44K', tone: null }, chat: 'chat 46K', chatN: { tokens: 45_975, in: 44_124, out: 1_851, reused: 0 }, today: { tokens: 43_907, jobs: 3, name: 'M4 coder' }, month: null });
  const plan = useShown(of(), null);
  expect([plan.lead, plan.chat, plan.today, plan.month.usedN, plan.month.tokensN]).toEqual([{ text: 'Pro · 4.6M left', short: '4.6M left', tone: null }, 'chat 0', null, 7.4e6, 12e6]);
  expect(useShown(null, { tokens: -3 })).toEqual({ lead: null, chat: 'chat 0', chatN: { tokens: 0, in: 0, out: 0, reused: 0 }, today: null, month: null });
});
