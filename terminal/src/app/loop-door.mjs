// The way into a window's loops for what is not its board: the model's Loop tool (tools/loop.mjs, lent through shared/doors.mjs)
// and the Loops page's Start (window/bridge-loops.mjs). Both make a loop as the board's last step does, so a loop started from
// words, from the page or from the board is the same loop.
import { newUi } from './loops-board.mjs';
import { loadInto, setFill } from './loops-library.mjs';
import { setupFields } from './loops-setup.mjs';
import { findByName } from './loop-files.mjs';
import { readSentence, rulesOf, everyWord, longLived, money, modeName, cardOf, stopWords } from './loops-words.mjs';
import { schedWords } from './loop-when.mjs';
import { readWatch } from './factory-look.mjs';

// A loop of the Library with its blanks answered, as the engine takes it: { fields, trust } or { error }.
export function fieldsFrom(entry, fills = {}, state = {}) {
  const ui = newUi({ inApp: true }); // the wizard's last step as the board loads it, never shown
  loadInto(ui, entry, state);
  const su = ui.setup;
  for (const [k, v] of Object.entries(fills ?? {})) { const i = su.fills.findIndex((x) => x.key === k); if (i >= 0 && String(v ?? '').trim()) setFill(su, i, String(v).trim()); }
  const blank = su.fills.find((x) => !String(x.value ?? '').trim());
  if (blank) return { error: `Type the ${blank.key} this loop asks for first`, blank: blank.key };
  return { fields: setupFields(su, state), trust: entry.from === 'project' && entry.trusted === false ? entry.file : null };
}

// When it ends, said short: "until #2562 #2563 are shipped", "after 5 runs", "at 18:30", "until 5 Jan", and the 24 hours a loop
// has that runs more than once a day.
export function endsWords(rules) {
  const w = rules.check?.factory ? readWatch(rules.check.factory) : null;
  const out = [];
  if (w?.numbers) out.push(`until ${w.numbers.map((n) => `#${n}`).join(' ')} ${w.numbers.length === 1 ? 'is' : 'are'} ${w.goal === 'shipped' ? 'shipped' : 'Ready'}`);
  else if (w) out.push(`until all open ones are ${w.goal === 'shipped' ? 'shipped' : 'Ready'}`);
  if (rules.until) out.push('until its job is done');
  if (rules.maxRuns) out.push(`${rules.maxRuns} run${rules.maxRuns === 1 ? '' : 's'} at most`);
  if (rules.stopAt) out.push(/^\d+ [A-Z][a-z]{2}$/.test(stopWords(rules.stopAt)) ? `until ${stopWords(rules.stopAt)}` : `ends ${stopWords(rules.stopAt)} at the latest`);
  if (rules.usdCap) out.push(`${money(rules.usdCap)} at most`);
  return out.length ? out.join(' · ') : rules.never ? 'only when you stop it' : longLived(rules) ? 'until you stop it' : 'until you stop it, 24 hours at most';
}

// What the Loop tool asks for ({ loop, message, name, every, until, values, mode }), made into a loop but not started:
// { fields, trust, card } or { error }, in words the model can act on.
function propose(loops, a = {}) {
  const state = loops.snapshot();
  let fields, trust = null, about = '';
  const lib = state.library ?? [];
  if (String(a.loop ?? '').trim()) {
    const entry = findByName(lib, a.loop);
    if (!entry) return { error: `There is no loop called "${a.loop}". The ones there are: ${lib.map((l) => l.name).join(', ')}. Or give message for a new one.` };
    const values = a.values && typeof a.values === 'object' && !Array.isArray(a.values) ? a.values : {};
    const got = fieldsFrom(entry, values, state);
    if (got.error) return { error: `"${entry.name}" needs a value for ${got.blank}: give it in values, like {"${got.blank}": "…"}. Ask the user if you do not know it.` };
    ({ fields, trust } = got);
    about = entry.about ?? '';
    fields = { ...fields, picture: entry.picture ?? fields.picture };
  } else if (String(a.message ?? '').trim()) fields = { message: String(a.message).trim(), name: String(a.name ?? '').trim(), every: '10m', mode: 'ask' };
  else return { error: `Loop needs loop (one of: ${lib.map((l) => l.name).join(', ')}) or message (what each run should do).` };
  if (String(a.every ?? '').trim()) fields.every = String(a.every).trim();
  const until = String(a.until ?? '').trim();
  if (until) { const runs = /^(\d+)\s*runs?$/i.exec(until); if (runs) { fields.runs = runs[1]; fields.stopAt = 'none'; } else { fields.stopAt = until.replace(/^(at|in)\s+/i, ''); fields.runs = 'no limit'; } }
  const read = rulesOf(fields);
  if (read.error) return { error: `${read.error}.` };
  const r = read.rules;
  return { fields, trust, card: { name: r.name, about, every: r.until ? 'until done' : r.sched ? schedWords(r.sched) : r.every ? `every ${everyWord(r.every)}` : 'at its own pace', ends: endsWords(r), mode: modeName(r.mode), steps: r.picture ?? null, message: r.message.slice(0, 400), changes: r.check?.factory ? 'It changes nothing by itself' : ['edits', 'auto', 'bypass'].includes(r.mode) ? `It can change files (${modeName(r.mode)})` : 'It asks before it changes anything', card: cardOf(r), stays: state.model?.where !== 'this Mac' } };
}

// A message that asks to watch the Code Factory, as the Loop tool's arguments, or null: "watch the factory until 2562 ships",
// "monitor the code factory every 10 min", "keep an eye on the factory". The app offers the loop itself then (app-run.mjs
// offerFactory): asked in the owner's words, hearth 4.0 looked first, said it would start one, and ended without doing it, after
// three minutes. A question about it, or a long message with other work in it, goes to the model.
export function factoryAsk(text) {
  const t = String(text ?? '').trim();
  if (t.length > 220 || t.includes('\n') || t.startsWith('/') || /^(how|what|why|when|who|can (you|we) (explain|tell)|is|are|did|does)\b/i.test(t) || /\?\s*$/.test(t)) return null;
  if (!/\b(watch|monitor|follow|track|keep (an eye|watch|watching|checking|looking|track|tabs))\b/i.test(t) || !/\b(code )?factory\b/i.test(t)) return null;
  if (/\b(don'?t|do not|stop|never)\s+(watch|monitor|follow|track)/i.test(t)) return null;
  const numbers = [...new Set([...t.matchAll(/(?:^|[\s#,])(\d{3,6})\b(?!\s*(?:min|m\b|s\b|sec|h\b|hour|am\b|pm\b|:))/gi)].map((m) => m[1]))];
  const f = readSentence(t).fields ?? {};
  return {
    loop: 'Watch the factory', values: { numbers: numbers.length ? numbers.join(', ') : 'all open', goal: /\b(ship|ships|shipped|merge|merges|merged|live|deploy|deploys|deployed|released?)\b/i.test(t) ? 'shipped' : 'ready' },
    ...(f.every && f.every !== 'own pace' && f.every !== 'until done' ? { every: f.every } : {}), ...(f.stopAt && f.stopAt !== 'none' ? { until: f.stopAt } : f.runs && f.runs !== 'no limit' ? { until: `${f.runs} runs` } : {}),
  };
}
// The same after "Change it…": what the new words say goes over what the first ones said. null: they say nothing it can read.
export function factoryChange(args, words) {
  const n = factoryAsk(`watch the factory ${String(words ?? '').trim().replace(/[?\n]+/g, ' ')}`);
  if (!n) return null;
  const numbers = n.values.numbers !== 'all open' || /\ball\b/i.test(words) ? n.values.numbers : null;
  const goal = n.values.goal === 'shipped' ? 'shipped' : /\bready\b/i.test(words) ? 'ready' : null;
  if (!numbers && !goal && !n.every && !n.until) return null;
  return { ...args, values: { numbers: numbers ?? args.values.numbers, goal: goal ?? args.values.goal }, ...(n.every ? { every: n.every } : {}), ...(n.until ? { until: n.until } : {}) };
}

// loopsOf(): this window's loops, made at their first use.
export const loopDoor = (loopsOf) => ({
  names: () => { try { return loopsOf().libraryNow().map((l) => ({ name: l.name, blanks: (l.fills ?? []).map((f) => f.key) })); } catch { return []; } },
  propose: (a) => propose(loopsOf(), a),
  // Only after the user's click on Start.
  start: (p) => { const m = loopsOf(); const r = m.apply({ op: 'add', fields: p.fields, trust: p.trust, wake: Boolean(m.snapshot().model?.wake) }); return typeof r === 'string' ? { text: r } : r ?? { text: 'Started' }; },
});
