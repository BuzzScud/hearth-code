// The question box's rules, one copy for every place it is drawn (23 Dec 2026, the owner's pick "1 · One box everywhere"):
// the terminal (app-ask.mjs gives it the prompt box's text editor), the window (the same app, through bridge.mjs) and
// hearth's staff chat (index.mjs makes a browser copy of this file and puts it just before host.js, in host.js's script:
// hearth's deploy/sync-ac-chat.mjs copies this folder and expects six scripts). So this file imports nothing, and every
// function here is plain: (box, a key or a click) → box.
//
// The box (9 Oct 2026, the owner's pick "2 · Claude Code box"): the model's questions in one box, a tab each
// (← ☐ Git guide ☐ Who gets it ✔ Submit →), ←/→ or tab to go back and forth with the answers kept, and a last row you
// type into right there. A question that takes several (several: true) ticks with space, a number or a click; any other
// answers on a pick (a number, enter, a click) and goes on to the next question not answered (23 Dec 2026, the owner's
// pick "Pick answers, moves on": in a group every question used to tick in the terminal while the window's click answered).
// Words you type and a pick go together: the pick is the answer and your words a note on it (the owner's pick "A note on
// the pick"); words with no pick are your own answer. With more than one question a Submit page shows every answer
// before they go. Esc stops: the questions you answered still go to the model, and it waits for your next message.
// "Chat about this instead", the last row of the model's questions, does the same and says you want to talk it over.
// A choice may bring a sketch (preview): the one shown is the one for the row you are on; with sketches, a click on
// another choice shows its sketch first and a second click picks it.
// The app's own questions (the check-in, stuck, the go-ahead, the step limit) are one question with no ticks, no notes
// and no Chat row: their code reads the picked words as they are.

// Your words put in where the cursor is (a paste, a letter typed on a choice). The terminal has its own editor for keys.
const insertAt = (s, text) => { const v = String(s?.value ?? ''), c = Math.min(v.length, s?.cursor ?? v.length); return { value: v.slice(0, c) + text + v.slice(c), cursor: c + text.length }; };
// The editor used when none is given: letters go in at the cursor, backspace takes the one before it, ←/→ move.
export function plainEdit(s, ch, key = {}) {
  const v = String(s?.value ?? ''), c = Math.min(v.length, s?.cursor ?? v.length);
  if (key.backspace || key.delete) return c ? { value: v.slice(0, c - 1) + v.slice(c), cursor: c - 1 } : s;
  if (key.leftArrow) return { value: v, cursor: Math.max(0, c - 1) };
  if (key.rightArrow) return { value: v, cursor: Math.min(v.length, c + 1) };
  if (ch && !key.ctrl && !key.meta && !key.return && !key.escape && !key.tab) return insertAt(s, ch);
  return s;
}

export const CHAT_LABEL = 'Chat about this instead';
const TYPE_LABEL = 'Type something…';
const NOTE_LABEL = 'Type an answer, or a note for your pick…';
const NOTE_ABOUT = 'With a pick, your words go as a note on it; alone, Enter sends them as your answer.';

// A question's rows: its choices, each with what it means (about) and its sketch (preview) when it has one, then the
// row you type into; the model's questions end with the Chat row.
export function askOptions(a = {}, { notes = false } = {}) {
  const note = notes && (a.options ?? []).length > 0; // a question with no choices has no pick to note
  return [
    ...(a.options ?? []).map((o, i) => ({ label: String(o), choice: 'answer', text: String(o), about: a.about?.[i] ?? '', recommended: i === a.recommended, ...(a.previews?.[i] ? { preview: String(a.previews[i]) } : {}) })),
    { label: a.typeLabel ?? (note ? NOTE_LABEL : TYPE_LABEL), choice: 'type', about: a.typeAbout ?? (note ? NOTE_ABOUT : '') },
    ...(notes ? [{ label: CHAT_LABEL, choice: 'chat', about: '' }] : []),
  ];
}

// The questions a request holds: the model's come all together (questions); the app's are one.
const askQuestions = (req) => (Array.isArray(req?.args?.questions) && req.args.questions.length ? req.args.questions : [req?.args ?? {}]);
export const together = (req) => Array.isArray(req?.args?.questions) && req.args.questions.length > 0;

// The box as it opens: a tab per question, on the first row of the first.
export function askState(req) {
  const notes = together(req);
  return {
    at: 0,
    tabs: askQuestions(req).map((q, i) => {
      const options = askOptions(q, { notes });
      return {
        q, header: String(q.header ?? '').trim() || `Question ${i + 1}`,
        options, selected: 0, ticked: [], typed: { value: '', cursor: 0 }, answer: null, result: null, notes,
        ticks: Boolean(q.several) && (q.options ?? []).length > 0,
        sketches: options.some((o) => o.preview),
      };
    }),
  };
}

// The row you type into: its label without the "…", then what you typed ("Type something: also…").
export const typeLabel = (o) => String(o?.label ?? '').replace(/[….]+$/, '');

// The answer a tab gives as it stands: { picked: [the choices], note: your words with them, own: your words alone },
// or null when there is nothing to send yet (the empty row you type into, the Chat row).
export function tabResult(t) {
  const row = t.options[t.selected];
  const typed = String(t.typed?.value ?? '').trim();
  const ticked = [...t.ticked].sort((x, y) => x - y).map((i) => t.options[i].text);
  if (!t.notes) {
    // the app's own question: the choice you are on, or your words (today's rule, read as it is by its code)
    if (t.ticks && (ticked.length || typed)) return { picked: [...ticked, ...(typed ? [typed] : [])], note: '', own: '' };
    if (row?.choice === 'answer') return { picked: [row.text], note: '', own: '' };
    return row?.choice === 'type' && typed ? { picked: [], note: '', own: typed } : null;
  }
  const picked = ticked.length ? ticked : row?.choice === 'answer' ? [row.text] : [];
  if (picked.length) return { picked, note: typed, own: '' };
  return typed ? { picked: [], note: '', own: typed } : null;
}
// The answer as one line, as the box shows it and the window's chat keeps it ("Top bar · note: show me 3 designs").
export const resultLine = (r) => (!r ? null : r.own ? r.own : `${r.picked.join(', ')}${r.note ? ` · note: ${r.note}` : ''}`);
export const tabAnswer = (t) => resultLine(tabResult(t));

// What goes back to the agent when the box closes.
function sent(req, tabs, extra = {}) {
  if (together(req)) return { choice: 'answers', answers: tabs.map((t) => t.answer), results: tabs.map((t) => t.result ?? null), ...extra };
  return { choice: 'answer', text: tabs[0].answer };
}
// Esc: the answered questions go (marked stopped), or nothing was answered and it is a no.
function stopped(req, tabs) {
  if (together(req) && tabs.some((t) => t.answer != null)) return sent(req, tabs, { stopped: true });
  return { choice: 'no' };
}

const printable = (ch, key) => Boolean(ch) && !key.ctrl && !key.meta && !key.escape && !key.return && !key.tab && !key.backspace && !key.delete && !/[\x00-\x1f\x7f]/.test(ch);
const oneLine = (s) => s.replace(/\r\n?|\n/g, ' ');

// One key on the box: { box } (unchanged when it did nothing), { done } (the answer, the box closes), and a flash to
// show when the key could not do what it asks. edit: the text editor for the row you type into (the terminal's own).
export function askKey(req, box, ch, key = {}, edit = plainEdit) {
  const n = box.tabs.length;
  const multi = n > 1;
  const go = (at) => ({ box: { ...box, at: Math.max(0, Math.min(multi ? n : n - 1, at)) } });
  if (key.escape) return { done: stopped(req, box.tabs) };
  // The Submit page: enter sends, ← or shift+tab goes back to the questions.
  if (box.at === n) {
    if (key.return) return { done: sent(req, box.tabs) };
    if (key.leftArrow || (key.tab && key.shift)) return go(n - 1);
    return { box };
  }
  const t = box.tabs[box.at];
  const put = (nt) => ({ box: { ...box, tabs: box.tabs.map((x, i) => (i === box.at ? nt : x)) } });
  const kind = t.options[t.selected]?.choice;
  const typeAt = t.options.findIndex((o) => o.choice === 'type');
  // An answer for this tab: the one question is done; else on to the next one not answered, then Submit.
  const finish = (nt) => {
    const result = tabResult(nt);
    const tabs = box.tabs.map((x, i) => (i === box.at ? { ...nt, answer: resultLine(result), result } : x));
    if (!multi) return { done: sent(req, tabs) };
    const next = [...tabs.keys()].find((i) => i > box.at && tabs[i].answer == null) ?? tabs.findIndex((x) => x.answer == null);
    return { box: { ...box, tabs, at: next >= 0 ? next : n } };
  };
  const tick = (i) => ({ ...t, selected: i, ticked: t.ticked.includes(i) ? t.ticked.filter((x) => x !== i) : [...t.ticked, i] });
  if (key.tab) return go(box.at + (key.shift ? -1 : 1));
  if (key.upArrow) return put({ ...t, selected: (t.selected + t.options.length - 1) % t.options.length });
  if (key.downArrow) return put({ ...t, selected: (t.selected + 1) % t.options.length });
  if (key.return) {
    // Chat about this instead: what you answered goes, and the model waits for your message.
    if (kind === 'chat') return { done: sent(req, box.tabs, { stopped: true, chat: true }) };
    return tabResult(t) == null ? { box, flash: 'Type your answer first, or pick a choice' } : finish(t);
  }
  // On the row you type into, keys type (space and numbers too); ←/→ move in what you typed,
  // or go to the next question while it is empty.
  if (kind === 'type') {
    if ((key.leftArrow || key.rightArrow) && !t.typed.value) return multi ? go(box.at + (key.leftArrow ? -1 : 1)) : { box };
    const s = edit(t.typed, ch, key);
    return s === t.typed ? { box } : put({ ...t, typed: { ...s, value: oneLine(s.value) } });
  }
  if (key.leftArrow || key.rightArrow) return multi ? go(box.at + (key.leftArrow ? -1 : 1)) : { box };
  if (ch === ' ') return t.ticks && kind === 'answer' ? put(tick(t.selected)) : { box };
  if (/^[1-9]$/.test(ch)) {
    const i = Number(ch) - 1;
    const o = t.options[i];
    if (!o || o.choice === 'chat') return { box };
    if (o.choice === 'type') return put({ ...t, selected: i });
    return t.ticks ? put(tick(i)) : finish({ ...t, selected: i });
  }
  // A letter on a choice starts your own words: the row you type into takes it.
  if (printable(ch, key) && typeAt >= 0) return put({ ...t, selected: typeAt, typed: insertAt(t.typed, oneLine(ch)) });
  return { box };
}

// A click on a row in the window (9 Dec 2026, the owner: "clicks did nothing"): the question and the row it was on, not
// keys counted from an old screen. The box is put on that question and row as it stands here, then that row does what
// enter (or space, for a question that takes several) does there. The row you type into is only gone to. With sketches,
// a click on a choice you are not on shows its sketch first; the next click on it picks it.
export function askClick(req, box, { at, row } = {}, edit = plainEdit) {
  const tab = box.tabs[at];
  if (!tab || !Number.isInteger(row) || row < 0 || row >= tab.options.length) return { box };
  const on = { ...box, at, tabs: box.tabs.map((x, i) => (i === at ? { ...x, selected: row } : x)) };
  const o = tab.options[row];
  if (o.choice === 'type') return { box: on };
  if (o.choice === 'answer' && tab.sketches && !tab.ticks && (box.at !== at || tab.selected !== row)) return { box: on };
  return tab.ticks && o.choice === 'answer' ? askKey(req, on, ' ', {}, edit) : askKey(req, on, '', { return: true }, edit);
}

// A paste goes into the row you type into (one line), wherever you are in the question.
export function askPaste(box, text) {
  const t = box.tabs[box.at];
  const typeAt = t?.options.findIndex((o) => o.choice === 'type') ?? -1;
  if (!t || typeAt < 0) return box;
  const nt = { ...t, selected: typeAt, typed: insertAt(t.typed, oneLine(String(text))) };
  return { ...box, tabs: box.tabs.map((x, i) => (i === box.at ? nt : x)) };
}

// Your words for a question, whole, as a window's text box sends them (it keeps the draft itself while you type).
export function askWords(box, at, text) {
  const t = box.tabs[at];
  if (!t || typeof text !== 'string') return box;
  const value = oneLine(text);
  return { ...box, tabs: box.tabs.map((x, i) => (i === at ? { ...x, typed: { value, cursor: value.length } } : x)) };
}

// The words sent whole, then answered as enter does on the row you type into: with ticks or a pick, a note on them;
// alone, your own answer. A box with no row to type into is left as it is.
export function askSay(req, box, at, text, edit = plainEdit) {
  const t = box.tabs[at];
  const typeAt = t?.options.findIndex((o) => o.choice === 'type') ?? -1;
  if (typeAt < 0) return { box };
  const b = askWords(box, at, text);
  return askKey(req, { ...b, at, tabs: b.tabs.map((x, i) => (i === at ? { ...x, selected: typeAt } : x)) }, '', { return: true }, edit);
}

// The box as a page draws it (the window's askHtml, the staff chat, the Agents page): every tab, the row you are on, the
// ticks, what you typed, the answers so far and each choice's sketch.
export function boxView(box) {
  return {
    at: box.at,
    tabs: box.tabs.map((t) => ({
      header: t.header, question: String(t.q?.question ?? ''), several: Boolean(t.q?.several), ticks: Boolean(t.ticks), notes: Boolean(t.notes), sketches: Boolean(t.sketches),
      options: t.options.map((o) => ({ label: String(o.label ?? ''), about: String(o.about ?? ''), type: o.choice === 'type', chat: o.choice === 'chat', recommended: Boolean(o.recommended), ...(o.preview ? { preview: String(o.preview) } : {}) })),
      selected: t.selected, ticked: [...t.ticked], typed: t.typed?.value ?? '', answer: t.answer,
    })),
  };
}
