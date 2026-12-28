// The cost meter (/remote): what this window's requests to a paid service cost, and today's total
// over every window. Each window keeps one small file a day, spend/<day>/<pid>.json, so the total
// adds up the windows you closed too, and no two windows ever write the same file.
// The price: the service's own figure for the answer (OpenRouter's usage.cost), else its price
// list (the model list's pricing), dollars a million tokens. A service
// of your own (Ollama, llama.cpp, an address on your network) is free and counts nothing; one
// whose price is not known counts the tokens sent and back instead.
import { EventEmitter } from 'node:events';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { HOME } from '../../../models/index.mjs';

export const spendEvents = new EventEmitter();
export const spendDir = () => join(process.env.HEARTH_CODE_HOME ?? HOME, 'spend');
// Today as YYYY-MM-DD, in this Mac's own time.
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Dollars for one answer: null when its price is not known.
// usage: { prompt_tokens, completion_tokens, cached_tokens?, cache_write_tokens?, cost? }; price: { in, out, hit? } $ a million.
// Read from the prompt cache costs the price's hit (a tenth of input when it names none); written to it a quarter
// more than plain input.
export function costOf(usage, price) {
  if (!usage) return null;
  if (Number.isFinite(usage.cost)) return usage.cost;
  if (!price) return null;
  const all = usage.prompt_tokens ?? 0;
  const cached = Math.min(usage.cached_tokens ?? 0, all);
  const written = Math.min(usage.cache_write_tokens ?? 0, all - cached);
  return ((all - cached - written) * price.in + cached * (price.hit ?? price.in * 0.1) + written * price.in * 1.25 + (usage.completion_tokens ?? 0) * price.out) / 1e6;
}

// This window since it opened: dollars, and the tokens of answers whose price is not known; and
// the prompt cache's share of what was sent (cacheOf): sent, hit (read from it), wrote, saved ($).
const mine = { usd: 0, tokensIn: 0, tokensOut: 0, unpriced: 0, requests: 0, cache: { sent: 0, hit: 0, wrote: 0, saved: 0 } };
export const windowSpend = () => ({ ...mine, cache: { ...mine.cache } });

// What the prompt cache did for one answer: the tokens sent, read from the cache (hit) and written to it,
// and the dollars it saved against sending it all at the plain price (a hit costs the price's hit, a write a
// quarter more than plain). null when the answer says nothing of a cache (a service that keeps none).
export function cacheOf(usage, price) {
  if (!usage || (usage.cached_tokens == null && usage.cache_write_tokens == null)) return null;
  const sent = usage.prompt_tokens ?? 0;
  const hit = Math.min(usage.cached_tokens ?? 0, sent);
  const wrote = Math.min(usage.cache_write_tokens ?? 0, sent - hit);
  const saved = price ? (hit * (price.in - (price.hit ?? price.in * 0.1)) - wrote * price.in * 0.25) / 1e6 : 0;
  return { sent, hit, wrote, saved };
}
const addCache = (a = {}, b) => ({ sent: (a.sent ?? 0) + b.sent, hit: (a.hit ?? 0) + b.hit, wrote: (a.wrote ?? 0) + b.wrote, saved: (a.saved ?? 0) + b.saved });

// One answer from a remote: counted, written to today's file, and told to the screen.
// ep: the remote's endpoint (models remote.mjs: price, free). Returns its dollars (null: not known; 0: free).
// (A save handed over by a window that closed counts under that window: HEARTH_CODE_SPEND_PID, autosave.mjs.)
export function recordSpend(ep, usage, { dir = spendDir(), pid = process.env.HEARTH_CODE_SPEND_PID ?? process.pid, now = new Date() } = {}) {
  if (!ep?.remote || !usage) return null;
  if (ep.free && !Number.isFinite(usage.cost)) return 0;
  const usd = costOf(usage, ep.price);
  const cache = cacheOf(usage, ep.price);
  mine.requests++;
  if (cache) mine.cache = addCache(mine.cache, cache);
  if (usd == null) { mine.unpriced++; mine.tokensIn += usage.prompt_tokens ?? 0; mine.tokensOut += usage.completion_tokens ?? 0; }
  else mine.usd += usd;
  try {
    const day = join(dir, dayOf(now));
    mkdirSync(day, { recursive: true });
    const file = join(day, `${pid}.json`);
    let kept = {};
    try { kept = JSON.parse(readFileSync(file, 'utf8')); } catch {}
    // Each service's own dollars too (byService), and by kind of service (byKind). A file from before keeps its one service's.
    const label = ep.label ?? null;
    const by = { ...(kept.byService ?? (kept.service && kept.usd ? { [kept.service]: kept.usd } : {})) };
    const kinds = { ...(kept.byKind ?? {}) };
    if (label && usd) by[label] = (by[label] ?? 0) + usd;
    if (ep.kind && usd) kinds[ep.kind] = (kinds[ep.kind] ?? 0) + usd;
    // The prompt cache's tokens and savings by kind of service too (since 13 Oct 2026): /usage's CACHE row.
    const caches = { ...(kept.cacheByKind ?? {}) };
    if (ep.kind && cache) caches[ep.kind] = addCache(caches[ep.kind], cache);
    const next = {
      usd: (kept.usd ?? 0) + (usd ?? 0),
      tokensIn: (kept.tokensIn ?? 0) + (usd == null ? usage.prompt_tokens ?? 0 : 0),
      tokensOut: (kept.tokensOut ?? 0) + (usd == null ? usage.completion_tokens ?? 0 : 0),
      service: label, byService: by, byKind: kinds, ...(Object.keys(caches).length ? { cacheByKind: caches } : {}), updated: now.toISOString(),
    };
    writeFileSync(`${file}.tmp`, JSON.stringify(next));
    renameSync(`${file}.tmp`, file);
  } catch { /* the meter only shows less */ }
  spendEvents.emit('change', { usd });
  return usd;
}

// Today over every window: { usd, windows } (windows: those that spent anything today).
export function todaySpend({ dir = spendDir(), now = new Date() } = {}) {
  const day = join(dir, dayOf(now));
  let usd = 0, windows = 0;
  let files = [];
  try { files = readdirSync(day).filter((f) => f.endsWith('.json')); } catch {}
  for (const f of files) {
    try {
      const j = JSON.parse(readFileSync(join(day, f), 'utf8'));
      if ((j.usd ?? 0) > 0 || (j.tokensIn ?? 0) > 0) windows++;
      usd += j.usd ?? 0;
    } catch {}
  }
  return { usd, windows };
}

// Dollars as the footer shows them: cents, or to a tenth of a cent below a cent.
export const money = (usd) => (usd > 0 && usd < 0.01 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`);
const kTok = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));

// The footer's words: "$0.03 this window · $0.31 today, 3 windows"; tokens when the price is not
// known; '' before anything was spent (and always on a free service).
export function spendLabel(win = windowSpend(), today = todaySpend()) {
  if (win.usd > 0) return `${money(win.usd)} this window · ${money(today.usd)} today${today.windows > 1 ? `, ${today.windows} windows` : ''}`;
  if (win.unpriced) return `${kTok(win.tokensIn)} sent · ${kTok(win.tokensOut)} back`;
  return '';
}
