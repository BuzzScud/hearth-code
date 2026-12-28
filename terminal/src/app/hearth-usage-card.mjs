// What is left on your hearth account, drawn (21 Dec 2026, the owner of the drawing: "build in the usage, its perfect"): the
// footer's words after the model ("Pro · 4.6M left") and the /usage card. Pure: screen-footer.jsx draws the rows this returns, the
// window's bridge reads usageShown, and the tests read all of it. The numbers are hearth's own (agent/hearth-usage.mjs).
//   - Plenty left: quiet. Under a fifth: amber, with when the tokens start again. None: red.
//   - The words are the website's: "starts again" for a month that comes back by itself, "paid until" for one paid by hand
//     (Bitcoin), "ends" for a pass or a trial.
// A row is a list of { t, fg, bg, b }, as card-pieces.mjs's.
import { piece as S, exact, widthOf, TONES as C } from './card-pieces.mjs';

const LOW = 0.2;
const WARN = C.warn, BAD = C.bad;

// 214K, 4.6M, 12M, 950.
export function tok(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v >= 999_500) return `${Math.round(v / 1e5) / 10}M`;
  if (v >= 1000) return `${Math.round(v / 1000)}K`;
  return String(Math.round(v));
}
const money = (cents) => `$${(cents / 100).toFixed(2)}`;
export const dayWord = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
// "0.8%", "62%": one decimal under ten, and never 100% before it is all used, as the website says it.
export function pctWord(used, total) {
  const p = (used / Math.max(1, total)) * 100;
  if (used <= 0) return '0%';
  if (p >= 100) return '100%';
  return p < 0.1 ? '<0.1%' : p < 10 ? `${p.toFixed(1)}%` : `${Math.floor(p)}%`;
}
export function whenWords(u) {
  if (u.endsAt) return `ends ${dayWord(u.endsAt)}`;
  if (!u.resetAt) return '';
  return `${u.renews ? 'starts again' : 'paid until'} ${dayWord(u.resetAt)}`;
}
export const shortPage = (url) => String(url ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');

// How it stands: 'out' (nothing is answered any more), 'extra' (the plan is used, the extra-usage budget answers), 'low', 'ok'.
export function standOf(u) {
  if (!u?.limited) return null;
  if (u.stopped) return 'out';
  if (u.left <= 0 && u.extra) return 'extra';
  return u.left / Math.max(1, u.tokens) < LOW ? 'low' : 'ok';
}
// The corner's words, the longest first: a narrow footer takes a shorter one. None for a key with no month (staff).
export function cornerWords(u) {
  const at = standOf(u);
  if (!at) return [];
  const when = whenWords(u);
  if (at === 'out') return [`${u.plan} · 0 left`, '0 left'];
  if (at === 'extra') return [`${u.plan} · extra ${money(u.extra.usedCents)} of ${money(u.extra.budgetCents)}`, `extra ${money(u.extra.usedCents)}`];
  const left = `${tok(u.left)} left`;
  return at === 'low' ? [...(when ? [`${u.plan} · ${left} · ${when}`] : []), `${u.plan} · ${left}`, left] : [`${u.plan} · ${left}`, left];
}
const TONE = { ok: null, low: 'warn', extra: 'warn', out: 'bad' };
// The footer's piece: the longest words that take at most `room` cells (the shortest when none does).
export function cornerChip(u, room = Infinity) {
  const all = cornerWords(u);
  if (!all.length) return [];
  const t = all.find((x) => x.length <= room) ?? all.at(-1);
  const tone = TONE[standOf(u)];
  return [S(t, tone === 'bad' ? BAD : tone === 'warn' ? WARN : C.text, null, tone === 'bad')];
}
// What this conversation has spent (agent.mjs spent: every step's read + written tokens, 26 Dec 2026, the owner: the usage counter
// goes in hearth code): the footer's words after the account's, on any model, once it has spent anything.
export const chatWords = (n) => (Number(n) > 0 ? `this chat ${tok(n)}` : '');
// A staff key's day (no monthly limit; 26 Dec 2026, the owner: "a usage counter here, to see the usage im using"): hearth's count
// for your key today, every chat and window. '' on a plan (the corner's words say the month) and off hearth.
export const todayWords = (u) => (u && !u.limited ? `${tok(u.today)} today` : '');
// The footer's usage words: on a staff key today's and this chat's, both always, 0 too ("44K today · this chat 0"); otherwise this
// chat's once it has spent anything.
export function useWords(u, spent) {
  const t = todayWords(u);
  return t ? `${t} · this chat ${tok(spent)}` : chatWords(spent);
}
// For the window (bridge.mjs): the same words and numbers as data.
export function usageShown(u) {
  if (!u?.limited) return null;
  return { text: cornerWords(u)[0], tone: TONE[standOf(u)], plan: u.plan, used: tok(u.used), tokens: tok(u.tokens), left: tok(u.left), pct: Math.min(100, Math.round((u.used / Math.max(1, u.tokens)) * 100)), when: whenWords(u) };
}
// The window's usage chip and its card (26 Dec 2026, the owner's pick "2 · Chip with a card"), as data: what leads the chip (a
// plan's words, or a staff key's day), this chat's count and its parts, and the full numbers for the card. u: hearth's answer
// (null off hearth or before it answers); spent: agent.mjs spent ({ tokens, in, out, reused }), counted only from what the service
// reports (on hearth the reused tokens a quarter).
const n0 = (v) => Math.max(0, Math.round(Number(v) || 0));
export function useShown(u, spent) {
  const chat = { tokens: n0(spent?.tokens), in: n0(spent?.in), out: n0(spent?.out), reused: n0(spent?.reused) };
  const month = usageShown(u);
  const lead = month ? { text: month.text, short: cornerWords(u).at(-1), tone: month.tone } : u && !u.limited ? { text: todayWords(u), short: tok(u.today), tone: null } : null;
  const today = u && !u.limited ? { tokens: n0(u.today), jobs: n0(u.jobs), name: u.name || 'staff key' } : null;
  return { lead, chat: `chat ${tok(chat.tokens)}`, chatN: chat, today, month: month ? { ...month, usedN: n0(u.used), tokensN: n0(u.tokens) } : null };
}

// The /usage card: the whole width, round corners, the title in the top border, text one cell in. u: null while hearth is asked
// for the first time. chat: what this conversation has spent (chatWords), a row of its own under where the month went; parts: what
// it read, reused (counted a quarter on hearth) and wrote, under it.
export const partsWords = (p) => (p && n0(p.read) ? `read ${tok(n0(p.read))} · reused ${tok(n0(p.reused))} · wrote ${tok(n0(p.wrote))}` : '');
export function hearthCard(u, width, { asking = false, chat = 0, parts = null } = {}) {
  const inner = width - 4;
  const rows = [];
  const line = (...segs) => rows.push([S('│', C.border), S(' '), ...exact(segs, inner), S(' '), S('│', C.border)]);
  const at = standOf(u);
  const title = [S('╭─ ', C.border), S('Your hearth usage', C.value, null, true), S(u ? ` · ${u.limited ? u.plan : u.name || 'staff key'} ` : ' ', C.dim)];
  const fits = (t) => widthOf(title) + t.length + 3 <= width;
  const keyWords = [u?.url ? ' p plans · r refresh · esc ' : ' r refresh · esc ', ' esc '].find(fits) ?? '';
  const keys = [S(asking ? ' asking hearth… ' : keyWords, C.sep), S('─╮', C.border)];
  rows.push([...title, S('─'.repeat(Math.max(1, width - widthOf(title) - widthOf(keys))), C.border), ...keys]);
  line();
  if (!u) line(S('Asking hearth…', C.dim));
  else if (!u.limited) {
    line(S(`${tok(u.today)} tokens today`, C.value, null, true), S(` · ${u.jobs.toLocaleString('en-US')} request${u.jobs === 1 ? '' : 's'}`, C.dim));
    line(S('A staff key: it has no monthly limit.', C.dim));
    if (chat > 0) { line(); line(S('This chat'.padEnd(14), C.dim), S(tok(chat), C.text)); if (partsWords(parts)) line(S(' '.repeat(14)), S(partsWords(parts), C.dim)); }
  } else {
    const pct = pctWord(u.used, u.tokens);
    const w = Math.max(8, Math.min(40, Math.floor(inner / 2)));
    const full = u.used > 0 ? Math.max(1, Math.min(w, Math.round((u.used / Math.max(1, u.tokens)) * w))) : 0;
    const tone = at === 'out' ? BAD : at === 'ok' ? C.value : WARN;
    line(S('━'.repeat(full), tone), S('━'.repeat(w - full), C.faint), S(`  ${pct} used`, C.text));
    const when = whenWords(u);
    line(S(`${tok(u.used)} of ${tok(u.tokens)} tokens${u.endsAt ? '' : ' this month'}`, C.text), ...(when ? [S(` · ${when}`, C.dim)] : []));
    if (at === 'out') { line(); for (const t of wrap(u.why || 'They are used up.', inner)) line(S(t, BAD)); }
    line();
    const row = (label, v) => line(S(label.padEnd(14), C.dim), S(v, C.text));
    if (u.by) {
      row('hearth code', tok(u.by.code));
      row('Chats', tok(u.by.chats));
      if (u.by.other) row('Other apps', tok(u.by.other));
      row('Today', tok(u.by.today));
    } else line(S(asking ? 'where they went: asking hearth…' : 'where they went shows after r', C.dim));
    if (chat > 0) { row('This chat', tok(chat)); if (partsWords(parts)) line(S(' '.repeat(14)), S(partsWords(parts), C.dim)); }
    if (u.extra) row('Extra usage', `${money(u.extra.usedCents)} of ${money(u.extra.budgetCents)}`);
    if (u.url) { line(); line(S(`More tokens: ${shortPage(u.url)}`, C.dim)); }
  }
  rows.push([S('╰', C.border), S('─'.repeat(width - 2), C.border), S('╯', C.border)]);
  return rows;
}
// Words in lines of at most n cells.
function wrap(text, n) {
  const out = [];
  let l = '';
  for (const w of String(text).split(/\s+/)) {
    if (l && l.length + 1 + w.length > n) { out.push(l); l = w; } else l = l ? `${l} ${w}` : w;
  }
  if (l) out.push(l);
  return out;
}
