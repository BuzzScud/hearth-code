// The window's Loops page (19 Dec 2026, the owner: "make loops show when you click the page and redesign it"): this
// window's loops as the page's cards read them, and the page's buttons and starts done by the loops engine
// (loops.mjs Loops.apply), as the board's keys do them (loops-board.mjs press). What needs the board itself (start
// over with your words, put a run's changes back with its question, a loop's rules, one run full size) opens the
// board in the chat at that loop.
import { buttonsOf, setupFields } from '../app/loops-draw.mjs';
import { newUi, openSetup, showReply, handleKey, say } from '../app/loops-board.mjs';
import { loadInto, setFill } from '../app/loops-library.mjs';

const over = (l) => l.state === 'done' || l.state === 'stopped';
const statusOf = (loops) => { try { return loops.status?.() ?? {}; } catch { return {}; } };
const modelOf = (loops) => { const st = statusOf(loops); return { on: Boolean(st.on), why: st.why ?? '', wake: Boolean(loops.wake) && !st.on && !/answering|loading/.test(st.why ?? '') }; };

// What a loop waiting for you waits for, or what it waits for itself, in a few words (loops-draw.mjs nextWords).
function waitWords(l) {
  if (l.ready) return [true, `Run ${(l.runs.at(-1)?.n ?? 0) + 1} waits for your go`];
  if (l.stuck) return [true, `Stuck: ${l.stuck}`];
  if (l.state === 'redoing') return [false, 'Putting its changes back to start over'];
  if (l.state === 'off') return [false, 'Waits for the model'];
  if (l.queued) return [false, 'After the run before it'];
  return [false, ''];
}
// Every loop of this window as the page's card reads it (places.js lpCard), with the board's own buttons for its state.
export function loopsForWindow(loops) {
  const list = loops?.loops ?? [];
  if (!list.length) return [];
  const model = modelOf(loops);
  return list.map((l) => {
    const q = l.current?.needs ?? null;
    const [needs, note] = l.current ? [false, ''] : waitWords(l);
    const state = q || needs ? 'needs' : l.current ? 'work' : l.state === 'done' ? 'done' : l.state === 'stopped' ? 'stopped' : l.state === 'paused' ? 'paused' : 'wait';
    return {
      id: l.id, kind: l.kind, name: l.name, message: String(l.message ?? '').slice(0, 400),
      every: l.until ? null : l.every ?? 'own', runs: l.current?.n ?? l.runs.at(-1)?.n ?? 0, startedAt: l.created ?? null, spent: l.spent ?? 0,
      current: l.current ? { startedAt: l.current.startedAt } : null, last: l.runs.at(-1)?.summary ?? null,
      question: q ? String(q.text ?? q.name ?? 'It asks you something').slice(0, 300) : needs ? note : null, note: needs ? '' : note,
      state, nextAt: state === 'wait' && !note && l.nextAt ? l.nextAt : null,
      buttons: buttonsOf(l, model).filter(([id]) => id !== 'open').map(([id, words]) => [id, words]),
    };
  });
}

// The board as loops-board.mjs takes it, its answers said on the board and its count kept (app-run.mjs loopsBoard).
function boardOf(self, loops, ui) {
  return {
    state: loops.snapshot(), ui, quit: () => {},
    send: (cmd) => {
      const r = loops.apply(cmd);
      if (r?.then) r.then((u) => { showReply(ui, loops.loops, u); self.setLoopsTick?.((x) => x + 1); });
      else showReply(ui, loops.loops, r);
      self.setLoopsBadge?.(self.loopsBadgeOf?.(loops));
    },
  };
}
// The board in the chat, at one loop; then() puts it where the button leads.
function boardAt(self, loops, l, then) {
  self.openLoops?.({ arg: '' });
  const ui = self.loopsUi?.current;
  if (!ui) return;
  Object.assign(ui, { view: 'main', watch: null, sel: Math.max(0, loops.loops.indexOf(l)), btn: 0, chat: { text: '', as: 'note' } });
  then(ui);
  self.setLoopsTick?.((x) => x + 1);
}

// A button on a loop's card: act 'loop' { op, id }. say(text, warn) tells the page what came of it.
export function loopAct(self, m, said) {
  const loops = self.loopsRef?.current;
  const l = loops?.loop?.(Number(m.id));
  if (!l) { said('That loop is not in this window any more', true); return; }
  const op = String(m.op ?? '');
  const done = (r, words) => {
    const text = typeof r === 'string' ? r : r?.text ?? r?.error ?? words;
    said(text, Boolean(r?.warn || r?.error));
    self.setLoopsBadge?.(self.loopsBadgeOf?.(loops));
    self.setLoopsTick?.((x) => x + 1); // drawn again, so the page's card shows it at once
  };
  const q = l.current?.needs;
  if (/^pick[1-3]$/.test(op)) { const opt = q?.options?.[Number(op.slice(4)) - 1]; if (opt) done(loops.apply({ op: 'answer', id: l.id, choice: 'yes', text: opt }), `${l.name}: you picked “${opt}”`); return; }
  if (op === 'yes' || op === 'always' || op === 'no') { done(loops.apply({ op: 'answer', id: l.id, choice: op }), op === 'no' ? `${l.name}: you said no` : op === 'always' ? `${l.name}: yes, and it will not ask this again` : `${l.name}: yes`); return; }
  if (op === 'go' || op === 'skip') { done(loops.apply({ op, id: l.id }), op === 'go' ? `${l.name}: run ${(l.runs.at(-1)?.n ?? 0) + 1} starts` : `${l.name}: that run is left out`); return; }
  if (op === 'again') { done(loops.apply({ op: 'typed', text: `/loop ${l.id} again`, id: l.id }), `${l.name}: starting again…`); return; }
  if (op === 'wake') { done(loops.apply({ op: 'wake' }), 'Turning the model on…'); return; }
  if (op === 'run') {
    const model = modelOf(loops);
    if (l.current) said(`${l.name} is already running`);
    else if (over(l)) said(`${l.name} has ended: Start again brings it back`);
    else if (!model.on) said(`${model.why || 'The model is off'}: /start in the chat first`, true);
    else done(loops.apply({ op: 'run', id: l.id }), `${l.name}: running now`);
    return;
  }
  if (op === 'pause') {
    if (over(l)) { said(`${l.name} has ended`); return; }
    const words = l.state === 'paused' || l.pauseAfter ? `${l.name}: going again` : l.current ? `${l.name}: pauses after this run` : `${l.name}: paused`;
    done(loops.apply({ op: 'pause', id: l.id }), words);
    return;
  }
  if (op === 'stop') { if (over(l)) said(`${l.name} has already ended`); else done(loops.apply({ op: 'stop', id: l.id }), `${l.name}: stopped · its runs so far stay`); return; }
  // the board's own: one run full size, start over with your words, its rules, put a run's changes back (its question)
  if (op === 'open') { boardAt(self, loops, l, (ui) => { ui.watch = { id: l.id, n: l.current?.n ?? l.runs.at(-1)?.n ?? null, scroll: 0 }; ui.view = 'watch'; }); return; }
  if (op === 'redo') { boardAt(self, loops, l, (ui) => { ui.chat.as = 'redo'; say(ui, 'Type what to do differently, then enter: the run starts over and its changes go back · ^X again keeps them'); }); return; }
  if (op === 'rules') { boardAt(self, loops, l, (ui) => { const st = loops.snapshot(); openSetup(ui, { loop: l, state: st, mode: st.mode ?? 'ask' }); }); return; }
  if (op === 'undo') { boardAt(self, loops, l, (ui) => handleKey(boardOf(self, loops, ui), '^B')); return; }
  said(`“${op}” is not something a loop does`, true);
}

// How often, from the page's seconds, as the form's words read it (loops-words.mjs readEvery). None is left empty:
// a loop that fixes tests then runs until done, any other at its own pace.
export function everyText(secs) {
  const s = Number(secs);
  if (secs == null || secs === '' || !Number.isFinite(s) || s <= 0) return '';
  return s % 3600 === 0 ? `${s / 3600}h` : s % 60 === 0 ? `${s / 60}m` : `${Math.round(s)}s`;
}
// Start: act 'loop-start', one from the Library { from, fills } (its blanks answered on the page), or a new one
// { name, message, every, mode }. Both go as the board's Start goes: { op: 'add', fields } (loops-board.mjs startSetup).
export function loopStart(self, m, said) {
  const loops = self.loopsOf?.();
  if (!loops) { said('Loops cannot start in this window', true); return; }
  const state = loops.snapshot();
  let fields, trust = null;
  if (m.from) {
    const entry = (state.library ?? []).find((x) => x.id === m.from);
    if (!entry) { said('That loop is not in the Library any more', true); return; }
    const ui = newUi({ inApp: true }); // the wizard's last step as the board loads it, never shown
    loadInto(ui, entry, state);
    const su = ui.setup;
    for (const [k, v] of Object.entries(m.fills ?? {})) { const i = su.fills.findIndex((x) => x.key === k); if (i >= 0 && String(v ?? '').trim()) setFill(su, i, String(v).trim()); }
    const blank = su.fills.find((x) => !String(x.value ?? '').trim());
    if (blank) { said(`Type the ${blank.key} this loop asks for first`, true); return; }
    fields = setupFields(su, state);
    trust = entry.from === 'project' && entry.trusted === false ? entry.file : null;
  } else {
    const message = String(m.message ?? '').trim();
    if (!message) { said('Type what each run should do first', true); return; }
    fields = { message, name: String(m.name ?? '').trim(), every: everyText(m.every), mode: String(m.mode ?? 'ask') };
  }
  const r = loops.apply({ op: 'add', fields, trust, wake: Boolean(state.model?.wake) });
  said(typeof r === 'string' ? r : r?.text ?? 'Started', Boolean(r?.warn));
  self.setLoopsBadge?.(self.loopsBadgeOf?.(loops));
  self.setLoopsTick?.((x) => x + 1);
}
