// What the window's model button lists (12 Dec 2026, the owner: "when i click on the middle button, i want it to bring
// up a dropdown menu too"): the set-ups saved on this Mac (settings.json remotes), each with where it runs and the
// /remote word that connects it, and the efforts of the model in use. The window runs `/remote <word>` and
// `/effort <id>` for a pick, so a pick goes the way the typed command does (its questions and notes too).
import { sourceOf, thinkingLevel } from '../../../models/index.mjs';
import { ctxWord } from './remote-models.mjs';

const WORD = { hearth: 'hearth' };
const hostOf = (a) => { try { return new URL(String(a)).hostname; } catch { return String(a ?? '').split(/[/:]/)[0]; } };
const local = (h) => /^(localhost|127\.\d+\.\d+\.\d+|::1)$/.test(h);

export function menuModels(settings, model) {
  const inUse = model?.remote ? sourceOf(model.remote) : null;
  return Object.entries(settings?.remotes ?? {})
    // Only what this person has connected: hearth answers only with a key kept (key: true); the one in use always shows.
    .filter(([k, r]) => WORD[k] && r && (k === inUse || r.key === true))
    .map(([k, r]) => {
      const h = hostOf(r.address);
      const where = local(h) ? `this Mac · ${h}` : h;
      return { id: k, word: WORD[k], name: String(r.model || (k === 'hearth' ? 'hearth' : WORD[k])), where, on: k === inUse };
    });
}

// How each service is doing, for the menu's rows (16 Dec 2026, the owner's pick "1 · Full redesign": each row says if
// it is online and how fast). Only from what this window has seen, never a ping of its own (traffic to a service is
// real AI calls only): the one in use is online, connecting or not answering as its connection says, with its context
// and how long its last reply took to start (the first word's wait). A service used earlier in this run keeps the
// context and wait it had then, without a dot: nobody has asked it since. `seen` remembers them by service.
const SEEN = new Map();
const STATE = { on: 'online', connecting: 'busy', reconnecting: 'busy', loading: 'busy', down: 'offline' };
export function menuHealth(models, { state, ctx, firstWordMs } = {}, seen = SEEN) {
  return models.map((m) => {
    const was = seen.get(m.id) ?? {};
    if (!m.on) return { ...m, ...(was.ctx ? { ctx: ctxWord(was.ctx) } : {}), ...(was.ms != null ? { ms: was.ms } : {}) };
    const now = { ctx: ctx || was.ctx || null, ms: firstWordMs != null && firstWordMs >= 0 ? Math.round(firstWordMs) : was.ms ?? null };
    seen.set(m.id, now);
    return { ...m, st: STATE[state] ?? null, ...(now.ctx ? { ctx: ctxWord(now.ctx) } : {}), ...(now.ms != null ? { ms: now.ms } : {}) };
  });
}

// The efforts the model in use has ({ id, label }) and the one it runs at.
export function menuEfforts(model, thinking, effort) {
  const levels = (model?.thinkingLevels ?? []).map((l) => ({ id: l.id, label: l.label }));
  let now = null;
  try { now = levels.length ? thinkingLevel(model, thinking, effort).id ?? null : null; } catch {}
  return { efforts: levels, effortLevel: now };
}
