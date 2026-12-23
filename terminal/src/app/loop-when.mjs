// When a loop on set days runs (21 Dec 2026, the owner: "schdule loops and all"): "weekdays at 9:00", "Mon, Wed and Fri at
// 14:00", "every day at 17:30", read from plain words, said back, and its next time worked out on this Mac's own clock (its
// days, not 24-hour steps, so a change to summer time moves nothing).
//   sched: { days: [0 … 6], time: 'HH:MM' }   0 is Monday, 6 is Sunday
// Everything is inside one function that uses nothing from outside it: the Loops page runs the very same one (server.mjs puts
// its text in the page), so what the page says while you type is what /loop and a loop's file read too.
export function makeWhen() {
  const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const ALL = [0, 1, 2, 3, 4, 5, 6], WORK = [0, 1, 2, 3, 4], REST = [5, 6];
  const PART = { morning: '09:00', afternoon: '14:00', evening: '18:00', night: '21:00' };
  const two = (n) => String(n).padStart(2, '0');

  // ---- the words ----
  const NAME = String.raw`(?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?)`;
  const ANY = String.raw`(?:mon(?:days?)?|tue(?:s|sdays?)?|wed(?:s|nesdays?)?|thu(?:r|rs|rsdays?)?|fri(?:days?)?|sat(?:urdays?)?|sun(?:days?)?)`;
  const AND = String.raw`(?:\s*,\s*(?:and\s+)?|\s*(?:&|\+|\/)\s*|\s+and\s+)`;
  const TO = String.raw`(?:\s*[-–—]\s*|\s+(?:to|through|thru)\s+)`;
  const PARTS = String.raw`(?:morning|afternoon|evening|night)`;
  const AMPM = String.raw`(?:am|pm|a\.m\.?|p\.m\.?)`;
  // a time that is a time wherever it stands (9am, 9:30, noon), and one that needs its "at" (at 9)
  const SURE = String.raw`(?:noon|midday|midnight|\d{1,2}(?::\d{2})?\s*${AMPM}(?![a-z])|\d{1,2}:\d{2}(?![\d:]))`;
  const TIME = String.raw`(?:(?:at|@)\s*${SURE}|${SURE}|(?:at|@)\s*\d{1,2}(?![\d:.%]))`;
  const LIST = String.raw`${ANY}(?:(?:${AND}|${TO})(?:on\s+)?${ANY})+`;
  // the days as people say them; the first that is found counts
  const DAYS = [
    String.raw`(?:(?:every|each|on)\s+)?(?:work|week)\s?days?`,
    String.raw`(?:(?:every|each|on|at|the)\s+)*weekends?`,
    String.raw`(?:(?:every|each|on)\s+)?${LIST}`,
    String.raw`(?:every|each|on)\s+${ANY}`,
    String.raw`${NAME}`,
    String.raw`(?:every|each)\s+(?:day|week|${PARTS})|daily|nightly|weekly`,
  ];
  const dayOf = (w) => SHORT.findIndex((d) => String(w).toLowerCase().startsWith(d.toLowerCase()));
  function daysOf(words) {
    const s = String(words).toLowerCase();
    if (/(?:work|week)\s?days?/.test(s)) return WORK;
    if (/weekends?/.test(s)) return REST;
    const names = [...s.matchAll(new RegExp(String.raw`\b${ANY}\b`, 'g'))];
    if (!names.length) return /\bweek(?:ly)?\b/.test(s) ? [0] : ALL;
    const out = new Set();
    names.forEach((m, i) => {
      const d = dayOf(m[0]), next = names[i + 1];
      out.add(d);
      // "Mon to Thu": the days between too, over a Sunday as well
      if (next && new RegExp(`^${TO}$`).test(s.slice(m.index + m[0].length, next.index))) for (let k = d; k !== dayOf(next[0]); k = (k + 1) % 7) out.add(k);
    });
    return [...out].sort((a, b) => a - b);
  }
  // A time as 'HH:MM', or null. An hour alone from 1 to 6 is the afternoon's ("at 5"), any other as it stands.
  function readTime(text) {
    const s = String(text ?? '').trim().toLowerCase().replace(/^(?:at|@)\s*/, '');
    if (/^(noon|midday)$/.test(s)) return '12:00';
    if (s === 'midnight') return '00:00';
    const m = /^(\d{1,2})(?::(\d{2}))?\s*(a|p)?\.?(?:m\.?)?$/.exec(s);
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h > 23 || min > 59 || (m[3] && (h < 1 || h > 12))) return null;
    if (m[3]) h = (h % 12) + (m[3] === 'p' ? 12 : 0);
    else if (!m[2] && h >= 1 && h <= 6 && !/^0/.test(m[1])) h += 12;
    return `${two(h)}:${two(min)}`;
  }
  const find = (source, s) => new RegExp(String.raw`(^|[\s,;(])(${source})(?=$|[\s,;.!?)]|:\s)`, 'i').exec(s);
  const cutOut = (text, cuts) => {
    let out = String(text);
    for (const [a, b] of [...cuts].sort((x, y) => y[0] - x[0])) out = `${out.slice(0, a)} ${out.slice(b)}`;
    return out.replace(/\s+/g, ' ').replace(/\s+([,.!?;])/g, '$1').replace(/(^|[,;]\s*)(?:and|then)\s*$/i, '').replace(/^[\s,;:.-]+|[\s,;:-]+$/g, '').trim();
  };
  // Set days in a sentence: { sched, found: [the phrases], rest: the sentence without them }, or null when it has none.
  function readDays(text) {
    const s = String(text ?? '');
    let at = null;
    for (const d of DAYS) { const m = find(d, s); if (m) { at = [m.index + m[1].length, m.index + m[1].length + m[2].length]; break; } }
    const cuts = [];
    let time = null, part = null, days = ALL;
    const sure = (from) => { // a time further off counts when it is no other: "until 6pm", "stop at 18:30" say when it ends
      const re = new RegExp(String.raw`(^|[\s,;(])((?:at\s+|@\s*)?${SURE})(?=$|[\s,;.!?)])`, 'gi');
      re.lastIndex = from;
      for (let m; (m = re.exec(s));) { if (/\b(?:until|till|stop|stops|end|ends|by|before|after|since|from|for)(?:\s+at)?\s*$/i.test(s.slice(0, m.index + m[1].length))) continue; return [m.index + m[1].length, m.index + m[0].length, m[2]]; }
      return null;
    };
    if (at) {
      const words = s.slice(...at);
      days = daysOf(words);
      part = new RegExp(PARTS, 'i').exec(words)?.[0] ?? (/nightly/i.test(words) ? 'night' : null);
      let [a, b] = at;
      const p = part ? null : new RegExp(String.raw`^\s+${PARTS}s?(?![a-z])`, 'i').exec(s.slice(b));
      if (p) { part = p[0].trim().replace(/s$/i, ''); b += p[0].length; }
      // its time: right after the days, else right before them, else a sure one anywhere
      const after = new RegExp(String.raw`^\s*,?\s*(${TIME})(?=$|[\s,;.!?)])`, 'i').exec(s.slice(b));
      const before = after ? null : new RegExp(String.raw`(?:^|[\s,;(])(${TIME})\s*,?\s*$`, 'i').exec(s.slice(0, a));
      if (after) { time = readTime(after[1]); if (time) b += after[0].length; }
      else if (before && !/\b(?:until|till|stop|stops|end|ends|by|before|after|since|from)\s*$/i.test(s.slice(0, before.index + 1))) { time = readTime(before[1]); if (time) a = before.index + (before[0].length - before[0].trimStart().length); }
      cuts.push([a, b]);
      if (!time) { const x = sure(0); if (x && (x[1] <= a || x[0] >= b) && (time = readTime(x[2]))) cuts.push([x[0], x[1]]); }
    } else {
      const x = sure(0);
      if (!x || !/^(?:at|@)/i.test(x[2]) || !(time = readTime(x[2]))) return null;
      cuts.push([x[0], x[1]]);
    }
    return { sched: { days: [...days], time: time ?? PART[String(part ?? 'morning').toLowerCase()] }, found: cuts.sort((x, y) => x[0] - y[0]).map(([x, y]) => s.slice(x, y).trim().replace(/^,\s*/, '')), rest: cutOut(s, cuts), timed: Boolean(time) };
  }
  // The same as a form's or a file's whole answer ("weekdays at 9:00"): a sched, { error } when it names days but reads badly,
  // or null when it is not about days at all.
  function readSched(text) {
    const s = String(text ?? '').trim();
    const looks = new RegExp(String.raw`\b(?:${ANY}|(?:work|week)\s?days?|weekends?|day|daily|nightly|weekly|week|${PARTS})\b|^(?:at|@)\s*\d`, 'i').test(s) && !/\d\s*(?:d|days?)$/i.test(s);
    if (!looks) return null;
    const alone = new RegExp(String.raw`^${ANY}(?![a-z])`, 'i').test(s) ? `on ${s}` : /^(?:day|morning|afternoon|evening|night|week)\b/i.test(s) ? `every ${s}` : s;
    const r = readDays(alone);
    return r && !r.rest && !/\d/.test(r.rest) ? r.sched : { error: 'Which days, and what time: like weekdays at 9:00, or Mon, Thu at 14:00' };
  }
  // ---- how often, and until when, for the page's box (loops-words.mjs readSentence has /loop's own, tried first there) ----
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
  function readGap(text) {
    const s = String(text ?? '');
    const m = /(^|[\s,;(])((?:every|each)\s+(?:(half\s+an?|\d+(?:\.\d+)?|an?|one|two|three|four|five|six|ten|fifteen|twenty|thirty)\s*)?(minutes?|mins?|m|hours?|hrs?|h)|hourly)(?=$|[\s,;.!?)])/i.exec(s);
    if (!m) return null;
    const n = /^half/i.test(m[3] ?? '') ? 0.5 : m[3] ? NUM[m[3].toLowerCase()] ?? Number(m[3]) : 1;
    const secs = Math.round(n * (/^h/i.test(m[4] ?? 'h') ? 3600 : 60));
    return secs > 0 ? { secs, found: [m[2].trim()], rest: cutOut(s, [[m.index + m[1].length, m.index + m[0].length]]) } : null;
  }
  // a loop that never stops, in plain words; the phrase is taken out of what each run is told
  const NEVER = /[\s,]*(?:\band\s+)?\b(?:(?:and\s+)?(?:never|don'?t|do not)\s+stop(?:ping)?|non-?\s?stop|for\s?ever|around the clock|24\/7|until i (?:say stop|stop (?:it|you)|tell you to stop)|without stopping)\b/i;
  const readNever = (text) => { const s = String(text ?? ''), m = NEVER.exec(s); return m ? { rest: `${s.slice(0, m.index)}${s.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim() } : null; };
  const readDone = (text) => /\b(?:until|till)\b[^.]*\b(?:done|pass|passes|green|fixed|works?|clean|nothing|all|finished|ready)\b/i.test(String(text ?? ''));
  // What plain words say about when: { kind: 'days', sched } · { kind: 'every', secs } · { kind: 'done' } · null.
  function readWhen(text) {
    const gap = readGap(text);
    if (gap) return { kind: 'every', secs: gap.secs, rest: gap.rest };
    const d = readDays(text);
    if (d) return { kind: 'days', sched: d.sched, rest: d.rest };
    return readDone(text) ? { kind: 'done', rest: String(text).trim() } : null;
  }
  // A name from the words, without its times: "run the tests every weekday at 9 and tell me what broke" → "Run the tests".
  function nameFrom(text) {
    const s = (readWhen(text)?.rest ?? String(text ?? '')).replace(/\b(?:until|till)\b.*$/i, '').replace(/\s+/g, ' ').trim();
    const first = s.split(/\s+(?:and|then|so)\s+|[,;:]\s+|[.!?](?:\s|$)/).map((x) => x.trim()).find((x) => x.length > 2) ?? s;
    let out = '';
    for (const w of first.split(' ')) { if (`${out} ${w}`.trim().length > 28) break; out = `${out} ${w}`.trim(); }
    out = out || first.slice(0, 28);
    return out ? out.charAt(0).toUpperCase() + out.slice(1) : 'New loop';
  }

  // ---- said back ----
  const daysWords = (days) => {
    const d = [...new Set(days)].sort((a, b) => a - b), s = d.join('');
    if (s === '0123456') return 'every day';
    if (s === '01234') return 'weekdays';
    if (s === '56') return 'weekends';
    if (d.length === 1) return `${LONG[d[0]]}s`;
    return d.length > 2 && '0123456'.includes(s) ? `${SHORT[d[0]]} to ${SHORT[d.at(-1)]}` : d.map((i) => SHORT[i]).join(', ');
  };
  const schedWords = (sched) => `${daysWords(sched.days)} at ${sched.time}`;
  const okSched = (x) => Boolean(x && Array.isArray(x.days) && x.days.length && x.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time ?? ''));

  // ---- its times ----
  const dayIndex = (t) => (new Date(t).getDay() + 6) % 7;
  const onDay = (t, n, time) => { const [h, m] = String(time).split(':').map(Number), d = new Date(t); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d.getTime(); };
  // the first time after t, and the last one at or before it (null: a sched with no day)
  function nextOn(sched, t) { for (let i = 0; i < 9; i++) { const x = onDay(t, i, sched.time); if (x > t && sched.days.includes(dayIndex(x))) return x; } return null; }
  function lastOn(sched, t) { for (let i = 0; i < 9; i++) { const x = onDay(t, -i, sched.time); if (x <= t && sched.days.includes(dayIndex(x))) return x; } return null; }

  return { SHORT, LONG, readTime, readDays, readSched, readGap, readNever, readDone, readWhen, nameFrom, daysWords, schedWords, okSched, dayIndex, onDay, nextOn, lastOn };
}
export const { readTime, readDays, readSched, readNever, readWhen, nameFrom, daysWords, schedWords, okSched, dayIndex, nextOn, lastOn } = makeWhen();
