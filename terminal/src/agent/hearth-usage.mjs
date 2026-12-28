// What is left on your hearth account (21 Dec 2026, the owner: "we need to find a way to ensure we can display the customer usage
// somewhere on hearth code when they use it, or they type /usage and see it", then of the drawing: "build in the usage, its
// perfect"). hearth answers for the key in use (its shared/custapi.mjs keyUsage), with the numbers its own Usage and plan page
// shows, so nothing is counted here:
//   GET <hearth>/v1/usage              the plan, the tokens used and left, when they start again
//   GET <hearth>/v1/usage?by=1&since=  where the month's went too (hearth code, chats, other apps) and today's, for /usage
// A staff key has no month to run out of: hearth says today's tokens alone (limited: false). A hearth from before this answers
// 404 (missing). The drawing is app/hearth-usage-card.mjs, the App's part app/app-usage.mjs.
import { EventEmitter } from 'node:events';
import { authHeaders } from '../../../models/index.mjs';

// 'used': an answer from hearth ended (client.mjs), so what is left has moved.
export const hearthUsed = new EventEmitter();
// How hearth code names itself to hearth, so its tokens are told from another tool's on the same account.
export const HEARTH_AGENT = 'hearth-code/0.1.0';
// A prompt token hearth's model already held from the step before counts a quarter of a fresh one on hearth (27 Dec 2026, the
// owner's pick; hearth's shared/meter.mjs REUSED_SHARE): what "this chat" counts on hearth, as hearth counts it.
export const HEARTH_REUSED_SHARE = 0.25;
export const hearthCounted = ({ read = 0, reused = 0, wrote = 0 } = {}) => Math.round(read - Math.min(read, reused) * (1 - HEARTH_REUSED_SHARE) + wrote);

const LOOK_MS = 10_000;
const bare = (url) => String(url ?? '').replace(/\/+$/, '');
// hearth's own site, also when it was saved as "another service" rather than hearth.
export const isHearthSite = (url) => { try { return /(^|\.)hearth\.monster$/i.test(new URL(url).hostname); } catch { return false; } };

const count = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0);
const moment = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
// A server's words as they go on the screen: one line, no control characters.
const words = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, n) : '');
const page = (v) => { try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; } catch { return null; } };

// hearth's answer, cleaned: null when it is not one.
export function usageFrom(j, now = Date.now()) {
  if (j?.object !== 'usage') return null;
  if (j.limited !== true) return { limited: false, name: words(j.name, 60), used: count(j.used), today: count(j.today), jobs: count(j.jobs), url: page(j.url), at: now };
  const tokens = count(j.tokens);
  const by = j.by && typeof j.by === 'object' ? { code: count(j.by.code), chats: count(j.by.chats), other: count(j.by.other), today: count(j.by.today) } : null;
  return {
    limited: true, plan: words(j.plan, 40) || 'hearth', used: count(j.used), tokens, left: Math.min(tokens, count(j.left)),
    extra: count(j.extra?.budgetCents) ? { usedCents: count(j.extra.usedCents), budgetCents: count(j.extra.budgetCents) } : null,
    stopped: j.stopped === true, why: words(j.why, 400) || null, resetAt: moment(j.resetAt), endsAt: moment(j.endsAt), renews: j.renews !== false, url: page(j.url), by, at: now,
  };
}

// Asks hearth. url: the connection's address (…/api, …/door). → the usage, { missing: true } (a hearth from before it), or
// { error } in hearth's words. Throws when hearth cannot be reached.
export async function fetchUsage(url, { by = false, now = Date.now(), fetchFn = fetch, headers = authHeaders(url), signal } = {}) {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const t = AbortSignal.timeout(LOOK_MS);
  const r = await fetchFn(`${bare(url)}/v1/usage${by ? `?by=1&since=${midnight}` : ''}`, { headers: { accept: 'application/json', ...headers, 'user-agent': HEARTH_AGENT }, signal: signal ? AbortSignal.any([signal, t]) : t });
  if (r.status === 404) return { missing: true };
  const j = await r.json().catch(() => null);
  if (!r.ok) return { error: words(typeof j?.error === 'string' ? j.error : j?.error?.message, 200) || `hearth answered ${r.status}` };
  return usageFrom(j, now) ?? { missing: true };
}

// hearth saying the account has no tokens for this: a 429 with a code of its own (its v1Fail). Not a busy service, so it is
// neither waited for nor asked again (busy: false, busy.mjs isBusy). Until 21 Dec 2026 it was: five tries over two minutes in
// every window, then "The service stayed busy". month: used up; month-room: this request is more than what is left; budget: the
// day's limit the hearth team set. → the error to throw, or null.
const OUT = new Set(['month', 'month-room', 'budget']);
export function outOfTokens(status, text) {
  if (status !== 429) return null;
  let e = null;
  try { e = JSON.parse(text)?.error; } catch { return null; }
  if (e?.type !== 'hearth' || !OUT.has(e.code)) return null;
  return Object.assign(new Error(words(e.message, 400) || 'Your hearth tokens are used up.'), { status, busy: false, outOf: e.code });
}
