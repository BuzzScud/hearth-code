// The Terminal view's words while the model has not written its first word (20 Dec 2026, the owner: "can we design the
// agentic coder, to show 'thinking' or 'planning' instead of it saying its waiting in line, or for a server"; picked
// "2 · Planning", the same rules as the window's chat/steps.js quietOf): planning before the reply's first tool call,
// thinking about what the last step gave it, planning the next step while a service writes a call it sends whole, and past
// its usual time, still thinking and taking longer than usual. Never hearth's line, a server or a reading count.
const TESTY = /\b(test|tests|pytest|vitest|jest|lake build|check)\b/;
const base = (p) => String(p ?? '').split('/').pop();
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const fmtK = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));

// What a finished step gave the model, in a few words (a rail item: { type: 'tool', label, arg, view })
export function aboutOf(it) {
  if (!it) return '';
  const v = it.view ?? {}, label = String(it.label ?? '');
  if (v.kind === 'diff' || /^(Update|Edit|Write|Wrote|MultiEdit)$/.test(label)) return base(v.path ?? it.arg);
  if (v.kind === 'bash' || label === 'Bash') return v.tests || TESTY.test(it.arg ?? '') ? 'the test results' : 'what the command printed';
  if (v.kind === 'websearch' || label === 'WebSearch') return 'the search results';
  if (v.kind === 'fetched' || label === 'WebFetch') return host(it.arg) || 'the page';
  if (v.kind === 'search' || v.kind === 'list' || /^(Grep|Glob|Search|List)$/.test(label)) return 'what the search found';
  if (v.kind === 'todos' || label === 'TodoWrite') return 'the plan';
  if (label === 'Ask' || label === 'AskUserQuestion') return 'your answer';
  if ((v.kind === 'read' || v.kind === 'same' || label === 'Read') && it.arg) return base(it.arg);
  return 'what came back';
}

// The reply under way's tool calls: the items since the last thing you sent
export function turnTools(items) {
  const out = [];
  for (let i = (items?.length ?? 0) - 1; i >= 0; i--) {
    const it = items[i];
    if (it?.type === 'user') break;
    if (it?.type === 'tool') out.unshift(it);
  }
  return out;
}

// The note for the working line (screen-live.jsx Spinner), or null when the model is writing, a tool runs, or nothing waits.
export function thinkWords(live, items, now = Date.now()) {
  if (!live || live.phase !== 'working' || live.running || live.task || live.writing) return null;
  const step = live.stepStart ? Math.max(0, (now - live.stepStart) / 1000) : 0;
  const busy = live.busyUntil > now;
  // a service that sends a call whole (live.whole): quiet since its last word, or past the time reading what is new takes
  const readEnd = live.whole && live.waiting && !live.queued && live.readSecs != null && live.stepStart ? live.stepStart + live.readSecs * 1000 : null;
  const quiet = live.whole && live.lastTokenAt && !live.waiting ? (now - live.lastTokenAt) / 1000 : readEnd && now > readEnd ? (now - readEnd) / 1000 : 0;
  const whole = quiet >= 15;
  if (!busy && !live.waiting && !whole) return null;
  const tools = turnTools(items);
  if (whole) {
    const guess = live.wholeTps > 0 ? Math.round(quiet * live.wholeTps) : 0;
    if (live.room > 0 && guess > live.room) return ' · still thinking, taking longer than usual';
    return ` · planning the next step${guess ? ` (about ${fmtK(guess)} tokens written)` : ''}`;
  }
  const known = !busy && !live.queued && live.readSecs != null;
  const slow = known ? step > live.readSecs + 15 : step > 60;
  const about = tools.length ? aboutOf(tools.at(-1)) : '';
  const what = about ? ` about ${about}` : '';
  if (slow) return ` · still thinking${what}, taking longer than usual`;
  const left = known ? Math.ceil(live.readSecs - step) : 0;
  return ` · ${tools.length ? 'thinking' : 'planning'}${what}${left > 0 ? ` (about ${left} s left)` : ''}`;
}
