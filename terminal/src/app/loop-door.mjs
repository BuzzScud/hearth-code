// The way into a window's loops for what is not its board: the model's Loop tool (tools/loop.mjs, lent through shared/doors.mjs)
// and the Loops page's Start (window/bridge-loops.mjs). Both make a loop as the board's last step does, so a loop started from
// words, from the page or from the board is the same loop.
import { newUi } from './loops-board.mjs';
import { loadInto, setFill } from './loops-library.mjs';
import { setupFields } from './loops-setup.mjs';
import { findByName } from './loop-files.mjs';
import { readSentence, rulesOf, everyWord, longLived, money, modeName, cardOf, stopWords } from './loops-words.mjs';
import { schedWords } from './loop-when.mjs';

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

// When it ends, said short: "after 5 runs", "at 18:30", "until 5 Jan", and the 24 hours a loop has that runs more than once a day.
export function endsWords(rules) {
  const out = [];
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

// loopsOf(): this window's loops, made at their first use.
export const loopDoor = (loopsOf) => ({
  names: () => { try { return loopsOf().libraryNow().map((l) => ({ name: l.name, blanks: (l.fills ?? []).map((f) => f.key) })); } catch { return []; } },
  propose: (a) => propose(loopsOf(), a),
  // Only after the user's click on Start.
  start: (p) => { const m = loopsOf(); const r = m.apply({ op: 'add', fields: p.fields, trust: p.trust, wake: Boolean(m.snapshot().model?.wake) }); return typeof r === 'string' ? { text: r } : r ?? { text: 'Started' }; },
});
