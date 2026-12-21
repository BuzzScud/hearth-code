// Loops on set days and times (21 Dec 2026, the owner: "i can build new loops / check on loops / schdule loops and all"): what
// plain words say about when (loop-when.mjs), said back and read again, and the next time worked out by the calendar.
import { test, expect } from 'bun:test';
import { makeWhen, readDays, readSched, readTime, readWhen, nameFrom, schedWords, okSched, nextOn, lastOn } from '../src/app/loop-when.mjs';

const at = (s) => new Date(s).getTime(); // this Mac's own time, as the app reads it
const say = (text) => { const r = readDays(text); return r ? `${schedWords(r.sched)} | ${r.rest}` : null; };

test('days and a time in a sentence, taken out of what each run does', () => {
  expect(say('run the tests every weekday at 9 and tell me what broke')).toBe('weekdays at 09:00 | run the tests and tell me what broke');
  expect(say('check the site on Mondays and Thursdays at 14:00')).toBe('Mon, Thu at 14:00 | check the site');
  expect(say('at 7:30am every day, read the news')).toBe('every day at 07:30 | read the news');
  expect(say('every Monday morning summarise last week')).toBe('Mondays at 09:00 | summarise last week');
  expect(say('Mon to Thu 5pm write the digest')).toBe('Mon to Thu at 17:00 | write the digest');
  expect(say('every night at 11pm clean the logs')).toBe('every day at 23:00 | clean the logs');
  expect(say('nightly: rebuild the docs')).toBe('every day at 21:00 | : rebuild the docs'.replace('| : ', '| '));
  expect(say('weekends at noon check the backups')).toBe('weekends at 12:00 | check the backups');
  expect(say('every weekday run the tests at 8:30')).toBe('weekdays at 08:30 | run the tests');
  expect(say('every Friday at 5 write the release notes')).toBe('Fridays at 17:00 | write the release notes');
  expect(say('Fri to Mon at 10:00 look at the queue')).toBe('Mon, Fri, Sat, Sun at 10:00 | look at the queue');
  // a time alone is every day
  expect(say('post the summary at 6pm')).toBe('every day at 18:00 | post the summary');
});

test('words that are not days or a time stay what they are', () => {
  for (const s of ['monitor the build', 'look at 3 files', 'read the sun page', 'check the logs until 6pm', 'run the tests, stop at 18:30', 'fix the second bug', 'watch pull request 2562']) expect([s, readDays(s)]).toEqual([s, null]);
  // when it stops is not when it runs
  expect(say('every weekday check the queue until 6pm')).toBe('weekdays at 09:00 | check the queue until 6pm');
});

test('a whole answer, in a form or a file: read, or said why not, and never half read', () => {
  expect(readSched('weekdays at 09:00')).toEqual({ days: [0, 1, 2, 3, 4], time: '09:00' });
  expect(readSched('Mon, Wed 14:00')).toEqual({ days: [0, 2], time: '14:00' });
  expect(readSched('day at 8:15')).toEqual({ days: [0, 1, 2, 3, 4, 5, 6], time: '08:15' }); // "every" was taken off before
  expect(readSched('Tue')).toEqual({ days: [1], time: '09:00' });
  expect(readSched('weekdays at 25:00').error).toMatch(/Which days/);
  expect(readSched('Monday maybe').error).toMatch(/Which days/);
  for (const s of ['10m', '2 hours', '1d', '3 days', 'own pace', 'until done', 'soon', '']) expect([s, readSched(s)]).toEqual([s, null]);
});

test('every set of days said back is read as the same days, at any time', () => {
  let n = 0;
  for (let bits = 1; bits < 128; bits++) for (const time of ['00:00', '05:05', '09:00', '17:30', '23:59']) {
    const sched = { days: [0, 1, 2, 3, 4, 5, 6].filter((d) => bits & (1 << d)), time };
    expect(okSched(sched)).toBe(true);
    expect([schedWords(sched), readSched(schedWords(sched))]).toEqual([schedWords(sched), sched]);
    n++;
  }
  expect(n).toBe(635);
  for (const bad of [null, {}, { days: [], time: '09:00' }, { days: [7], time: '09:00' }, { days: [1], time: '9:00' }, { days: [1], time: '24:00' }]) expect(okSched(bad)).toBe(false);
});

test('times as people write them', () => {
  expect(['9am', '9:30 pm', 'at 12am', '12pm', 'noon', 'midnight', '18:05', '9', '5', '05', '17'].map(readTime)).toEqual(['09:00', '21:30', '00:00', '12:00', '12:00', '00:00', '18:05', '09:00', '17:00', '05:00', '17:00']);
  expect(['25', '9:75', '13pm', '0am', 'soon', ''].map(readTime)).toEqual([null, null, null, null, null, null]);
});

test('the next time is by the calendar: later today, tomorrow, after a weekend, and over a change of the clocks', () => {
  const wk = { days: [0, 1, 2, 3, 4], time: '09:00' };
  expect(nextOn(wk, at('2026-12-21T08:59:59'))).toBe(at('2026-12-21T09:00:00')); // a Monday
  expect(nextOn(wk, at('2026-12-21T09:00:00'))).toBe(at('2026-12-22T09:00:00')); // at the very time: the next one
  expect(nextOn(wk, at('2026-12-25T12:00:00'))).toBe(at('2026-12-28T09:00:00')); // Friday noon: Monday
  expect(nextOn({ days: [0], time: '09:00' }, at('2026-12-21T09:00:01'))).toBe(at('2026-12-28T09:00:00'));
  expect(lastOn(wk, at('2026-12-28T08:00:00'))).toBe(at('2026-12-25T09:00:00'));
  expect(lastOn(wk, at('2026-12-21T09:00:00'))).toBe(at('2026-12-21T09:00:00'));
  // 9 in the morning stays 9 in the morning whatever the clocks do (US: 14 March and 7 November 2027)
  for (const day of ['2027-03-13', '2027-03-14', '2027-11-06', '2027-11-07']) expect(new Date(nextOn({ days: [0, 1, 2, 3, 4, 5, 6], time: '09:00' }, at(`${day}T09:00:00`))).getHours()).toBe(9);
  expect(nextOn({ days: [], time: '09:00' }, at('2026-12-21T09:00:00'))).toBeNull();
});

test('for the page as you type: how often, set days, until done, and a name without the times', () => {
  const w = (t) => { const r = readWhen(t); return r && (r.kind === 'days' ? schedWords(r.sched) : r.kind === 'every' ? r.secs : 'done'); };
  expect(w('check CI every 5 min')).toBe(300);
  expect(w('check CI every half an hour')).toBe(1800);
  expect(w('check CI every fifteen minutes')).toBe(900);
  expect(w('look at the queue hourly')).toBe(3600);
  expect(w('every 2 hours check the tests')).toBe(7200);
  expect(w('run the tests every weekday at 9')).toBe('weekdays at 09:00');
  expect(w('fix the failing tests until they pass')).toBe('done');
  expect(w('tidy the notes')).toBeNull();
  expect(nameFrom('run the tests every weekday at 9 and tell me what broke')).toBe('Run the tests');
  expect(nameFrom('fix the failing tests until they pass')).toBe('Fix the failing tests');
  expect(nameFrom('every 10 min')).toBe('New loop');
  expect(nameFrom('summarise everything that happened in the repository yesterday')).toBe('Summarise everything that');
});

test('the page runs the same words: the function stands alone', () => {
  const page = new Function(`return (${makeWhen.toString()})()`)();
  expect(page.readWhen('run the tests every weekday at 9').sched).toEqual({ days: [0, 1, 2, 3, 4], time: '09:00' });
  expect(page.nextOn({ days: [0], time: '09:00' }, at('2026-12-21T10:00:00'))).toBe(at('2026-12-28T09:00:00'));
});
