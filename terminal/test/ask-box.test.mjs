// The question box's keys (app/app-ask.mjs over window/chat/ask-rules.mjs, 9 Oct 2026, the owner's pick "2 · Claude Code box";
// 23 Dec 2026, "1 · One box everywhere"): the model's questions as tabs, ticks only on a question that takes several,
// a pick that answers and goes on, your words as a note on a pick or as your own answer, the Chat row, sketches, the
// Submit page, and esc sending what was answered. Pure: no screen, no model.
import { test, expect } from 'bun:test';
import { askState, askKey, askClick, askPaste, askOptions, askSay, tabAnswer, boxView, CHAT_LABEL } from '../src/app/app-ask.mjs';
import * as rules from '../src/window/chat/ask-rules.mjs';

const K = (over = {}) => ({ upArrow: false, downArrow: false, leftArrow: false, rightArrow: false, return: false, escape: false, tab: false, shift: false, ctrl: false, meta: false, backspace: false, delete: false, ...over });
const KEYS = { up: K({ upArrow: true }), down: K({ downArrow: true }), left: K({ leftArrow: true }), right: K({ rightArrow: true }), enter: K({ return: true }), esc: K({ escape: true }), tab: K({ tab: true }), stab: K({ tab: true, shift: true }), bs: K({ backspace: true }) };
// Presses keys one after another: a name above, or text typed (each string one chunk, as Ink gives it).
function press(req, keys, box = askState(req)) {
  let flash = null;
  for (const k of keys) {
    const r = KEYS[k] ? askKey(req, box, '', KEYS[k]) : askKey(req, box, k, K());
    if (r.flash) flash = r.flash;
    if (r.done) return { done: r.done, box, flash };
    box = r.box;
  }
  return { box, flash };
}

const footer = { question: 'What should the footer show?', header: 'Footer', options: ['Time left', 'Messages used'], about: ['A small clock', 'A count'], recommended: 0 };
const pages = { question: 'Which pages should get it?', header: 'Pages', options: ['Home', 'Settings', 'Reports'], about: ['', '', ''], recommended: -1, several: true };
const two = { name: 'Ask', args: { ...footer, questions: [footer, pages] } };
const one = { name: 'Ask', args: { ...footer, questions: [footer] } };
// The app's own question (the check-in): one question, no tabs, no ticks, no notes, no Chat row.
const own = { name: 'Ask', args: { question: 'Am I on the right track?', options: ['Keep going'], about: ['I carry on.'], typeLabel: 'Tell me where to look…', typeAbout: 'Name a file.' } };
const pick = (label, note = '') => ({ picked: [label].flat(), note, own: '' });
const mine = (own) => ({ picked: [], note: '', own });

test('the rows: each choice with what it means, the row you type into, and the model\'s questions end with the Chat row', () => {
  expect(askOptions(footer)).toEqual([
    { label: 'Time left', choice: 'answer', text: 'Time left', about: 'A small clock', recommended: true },
    { label: 'Messages used', choice: 'answer', text: 'Messages used', about: 'A count', recommended: false },
    { label: 'Type something…', choice: 'type', about: '' },
  ]);
  expect(askOptions(footer, { notes: true }).slice(-2).map((o) => [o.choice, o.label])).toEqual([['type', 'Type an answer, or a note for your pick…'], ['chat', CHAT_LABEL]]);
  expect(askOptions(own.args).at(-1)).toEqual({ label: 'Tell me where to look…', choice: 'type', about: 'Name a file.' });
  const box = askState(two);
  // ticks only where the question takes several (it was every question of a group)
  expect(box.tabs.map((t) => [t.header, t.ticks, t.notes])).toEqual([['Footer', false, true], ['Pages', true, true]]);
  expect(askState(own).tabs.map((t) => [t.header, t.ticks, t.notes, t.options.length])).toEqual([['Question 1', false, false, 2]]);
});

test('in a group, a one-answer question answers on a number and goes on (it used to tick); the second ticks', () => {
  let r = press(two, ['2']);
  expect(r.box.at).toBe(1);
  expect(r.box.tabs[0]).toMatchObject({ answer: 'Messages used', ticked: [] });
  r = press(two, ['1', '3', 'down', ' ', ' '], r.box); // the second takes several: a number ticks, space ticks and unticks
  expect(r.box.tabs[1].ticked).toEqual([0, 2]);
  r = press(two, ['enter', 'enter'], r.box);
  expect(r.done).toEqual({ choice: 'answers', answers: ['Messages used', 'Home, Reports'], results: [pick('Messages used'), pick(['Home', 'Reports'])] });
  // space on a one-answer question does nothing
  expect(press(two, [' ']).box.tabs[0]).toMatchObject({ ticked: [], answer: null });
});

test('enter with nothing ticked picks the choice you are on, and goes to the next question, then Submit', () => {
  let r = press(two, ['down', 'enter']);
  expect(r.box.at).toBe(1);
  expect(r.box.tabs[0].answer).toBe('Messages used');
  r = press(two, ['enter'], r.box);
  expect(r.box.at).toBe(2); // the Submit page
  r = press(two, ['enter'], r.box);
  expect(r.done).toEqual({ choice: 'answers', answers: ['Messages used', 'Home'], results: [pick('Messages used'), pick('Home')] });
});

test('your words and a pick: the pick is the answer and the words a note on it; words alone are your own answer', () => {
  // words typed first, then up to a choice and enter
  let r = press(one, ['show me 3 designs', 'up', 'up', 'enter']);
  expect(r.done).toEqual({ choice: 'answers', answers: ['Time left · note: show me 3 designs'], results: [pick('Time left', 'show me 3 designs')] });
  // words, then a number on a choice (from the row you type into, ↑ first: there a number types)
  r = press(one, ['also bold', 'up', '2']);
  expect(r.done.results).toEqual([pick('Messages used', 'also bold')]);
  // words alone: enter on the row you type into
  r = press(one, ['a progress bar', 'enter']);
  expect(r.done).toEqual({ choice: 'answers', answers: ['a progress bar'], results: [mine('a progress bar')] });
  // ticks and words: the words are a note on the ticks (they were one more tick)
  r = press(two, ['1', '1', '3', 'down', 'down', 'down', 'also on Help', 'enter', 'enter']);
  expect(r.done.answers[1]).toBe('Home, Reports · note: also on Help');
  expect(r.done.results[1]).toEqual(pick(['Home', 'Reports'], 'also on Help'));
});

test('the row you type into: letters, space and numbers type there; a letter on a choice starts your words', () => {
  let r = press(one, ['h', 'i 2', ' ', 'u']);
  expect(r.box.tabs[0].selected).toBe(2);
  expect(r.box.tabs[0].typed.value).toBe('hi 2 u');
  r = press(one, ['left', 'left', 'X', 'bs'], r.box); // ←/→ move in what you typed
  expect(r.box.tabs[0].typed).toMatchObject({ value: 'hi 2 u', cursor: 4 });
  expect(press(one, ['enter'], r.box).done.answers).toEqual(['hi 2 u']);
  // One question: no Submit page, enter sends.
  expect(press(one, ['enter']).done.answers).toEqual(['Time left']);
});

test('an empty row you type into sends nothing: it says so', () => {
  const r = press(one, ['3', 'enter']);
  expect(r.done).toBeUndefined();
  expect(r.flash).toBe('Type your answer first, or pick a choice');
});

test('Chat about this instead: no number, what was answered goes, marked chat', () => {
  // ↑ from the first row wraps to the Chat row, the last
  let r = press(two, ['up']);
  expect(r.box.tabs[0].options[r.box.tabs[0].selected].choice).toBe('chat');
  expect(press(two, ['4']).box.tabs[0].selected).toBe(0); // 4 is the Chat row: no number
  r = press(two, ['1', 'up', 'enter']); // the first answered, then Chat on the second
  expect(r.done).toEqual({ choice: 'answers', answers: ['Time left', null], results: [pick('Time left'), null], stopped: true, chat: true });
  expect(press(two, ['up', 'enter']).done).toMatchObject({ answers: [null, null], stopped: true, chat: true });
});

test('back and forth: ←/→ and tab move between the questions and keep each one\'s answer and ticks', () => {
  let r = press(two, ['right', ' ', 'left']);
  expect(r.box.at).toBe(0);
  expect(r.box.tabs[1].ticked).toEqual([0]);
  r = press(two, ['tab', 'tab', 'tab', 'tab'], r.box);
  expect(r.box.at).toBe(2); // stops at Submit
  r = press(two, ['stab'], r.box);
  expect(r.box.at).toBe(1);
  // On the row you type into, ←/→ move the cursor while it has text, and change question while empty.
  r = press(two, ['down', 'down', 'down', 'left'], r.box);
  expect(r.box.at).toBe(0);
});

test('changing an earlier answer goes on to the next one not answered, else Submit', () => {
  let r = press(two, ['enter', 'enter']); // both answered, on Submit
  r = press(two, ['left', 'left', 'down', 'enter'], r.box);
  expect(r.box.at).toBe(2);
  expect(r.box.tabs[0].answer).toBe('Messages used');
  // Skipped with →, answered the second: back to the first.
  r = press(two, ['right', 'enter']);
  expect(r.box.at).toBe(0);
});

test('Submit with a question not answered sends it as null; esc sends what was answered (stopped), or a no', () => {
  // The second answered, back on the first (not answered), then tab twice to Submit.
  expect(press(two, ['right', 'enter', 'tab', 'tab', 'enter']).done).toEqual({ choice: 'answers', answers: [null, 'Home'], results: [null, pick('Home')] });
  expect(press(two, ['enter', 'esc']).done).toEqual({ choice: 'answers', answers: ['Time left', null], results: [pick('Time left'), null], stopped: true });
  expect(press(two, ['esc']).done).toEqual({ choice: 'no' });
});

test('the app\'s own question: a number picks at once, no ticks, no notes: the typed row answers as before', () => {
  expect(press(own, ['1']).done).toEqual({ choice: 'answer', text: 'Keep going' });
  expect(press(own, [' ']).box.tabs[0].ticked).toEqual([]);
  expect(press(own, ['look in src', 'enter']).done).toEqual({ choice: 'answer', text: 'look in src' });
  // words typed, then the choice: the choice as it is (its code reads "Keep going"), no note glued on
  expect(press(own, ['look in src', 'up', 'enter']).done).toEqual({ choice: 'answer', text: 'Keep going' });
  expect(press(own, ['esc']).done).toEqual({ choice: 'no' });
});

test('a paste goes into the row you type into, on one line', () => {
  const box = askPaste(askState(one), 'two\nlines');
  expect(box.tabs[0].selected).toBe(2);
  expect(box.tabs[0].typed.value).toBe('two lines');
  expect(tabAnswer(box.tabs[0])).toBe('two lines');
});

test('a click: a one-answer choice answers, a several choice ticks, the row you type into is only gone to', () => {
  let r = askClick(two, askState(two), { at: 0, row: 1 });
  expect(r.box.tabs[0].answer).toBe('Messages used');
  r = askClick(two, r.box, { at: 1, row: 2 });
  expect(r.box.tabs[1]).toMatchObject({ ticked: [2], answer: null });
  r = askClick(two, r.box, { at: 1, row: 3 });
  expect(r.box.tabs[1].selected).toBe(3);
  expect(r.done).toBeUndefined();
  // the Chat row, clicked
  expect(askClick(two, askState(two), { at: 0, row: 3 }).done).toMatchObject({ chat: true, stopped: true });
});

test('sketches: kept on a choice; with them a click on another choice shows its sketch, the next click picks it', () => {
  const layout = { question: 'Where should the card go?', header: 'Place', options: ['Top bar', 'Side panel'], about: ['', ''], previews: ['[card][card]', '| card |\n| card |'], recommended: 0 };
  const req = { name: 'Ask', args: { ...layout, questions: [layout, pages] } };
  const box = askState(req);
  expect(box.tabs[0].sketches).toBe(true);
  expect(box.tabs[0].options[1].preview).toBe('| card |\n| card |');
  expect(box.tabs[1].sketches).toBe(false);
  let r = askClick(req, box, { at: 0, row: 1 });
  expect(r.box.tabs[0]).toMatchObject({ selected: 1, answer: null });
  r = askClick(req, r.box, { at: 0, row: 1 });
  expect(r.box.tabs[0].answer).toBe('Side panel');
  // the row you are on picks at the first click (its sketch is the one shown)
  expect(askClick(req, box, { at: 0, row: 0 }).box.tabs[0].answer).toBe('Top bar');
});

test('your words sent whole (a window\'s text box): a note on the ticks or the pick, else your own answer', () => {
  let r = askSay(one, askState(one), 0, 'a bar');
  expect(r.done.results).toEqual([mine('a bar')]);
  r = askClick(two, askState(two), { at: 1, row: 0 });
  r = askSay(two, { ...r.box, at: 1 }, 1, 'and Help');
  expect(r.box.tabs[1].result).toEqual(pick('Home', 'and Help'));
  // a box with no row to type into is left as it is
  const bare = { at: 0, tabs: [{ ...askState(one).tabs[0], options: [{ label: 'x', choice: 'answer', text: 'x' }] }] };
  expect(askSay(one, bare, 0, 'hi').box).toBe(bare);
});

test('the box as a page draws it, and the rules file needs no editor of the terminal\'s', () => {
  const v = boxView(askState(two));
  expect(v.tabs[0]).toMatchObject({ header: 'Footer', ticks: false, notes: true, typed: '', selected: 0 });
  expect(v.tabs[0].options.map((o) => [o.label, o.type, o.chat])).toEqual([['Time left', false, false], ['Messages used', false, false], ['Type an answer, or a note for your pick…', true, false], [CHAT_LABEL, false, true]]);
  // the plain editor (the browser's copy has no other): typing, ←, backspace
  let r = rules.askKey(one, askState(one), 'h', K());
  r = rules.askKey(one, r.box, 'i', K());
  r = rules.askKey(one, r.box, '', K({ backspace: true }));
  expect(r.box.tabs[0].typed).toEqual({ value: 'h', cursor: 1 });
});
