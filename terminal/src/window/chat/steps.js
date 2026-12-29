// The window's timeline (27 Oct 2026, the owner's pick "7 · Smooth" of five rounds of designs, private:
// docs/private/design rounds/hearth-code-window-steps-v5-2026-10-27.html). Each part of a reply is a box: the model's
// line (or the to-do it moved on to) over a timeline of every step in it, thinking, tool calls, what it writes and the
// app's own steps, each its coloured verb (tools blue, thinking violet, writing sand, the app grey, a failure red), when it
// started, what it was on, how it went and how long it took; a click opens it in place. The part under way says in one
// row what it is doing and for how long, its plan under it, and what streams shows its newest five lines with a time bar.
// Every part, line and message keeps its element: only what changed is written, and what is new slides in.
// server.mjs puts this file into ui.html; it uses the page's own esc, md, itemHtml, plural, SPIN, STILL, S and render.
(() => {
  const FAM = { tools: 'var(--ch-fam-tools)', think: 'var(--ch-fam-think)', write: 'var(--ch-fam-write)', app: 'var(--ch-fam-app)', fail: 'var(--bad)' };
  const fam = (d) => (d.err || d.k === 'error' ? FAM.fail : d.k === 'think' ? FAM.think : d.k === 'said' || d.k === 'writing' || d.k === 'whole' ? FAM.write : d.k === 'note' || d.k === 'machine' ? FAM.app : FAM.tools);
  const TESTY = /\b(test|tests|pytest|vitest|jest|lake build|check)\b/;
  const base = (p) => String(p ?? '').split('/').pop();
  const cut = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const plain = (t) => String(t ?? '').replace(/\*\*|__|`/g, '').replace(/^\s*(\d+\.|[-*•])\s+/gm, '').replace(/\s+/g, ' ').trim();
  const firstSentence = (t) => plain(t).split(/(?<=[.!?])\s+(?=[A-Z0-9"(])/)[0] ?? '';
  // a step's time, said as every time in the chat is (the page's timeOf: "1.4 s", "35 s", "1:04")
  // (20 Dec 2026, the owner: "make sure i can see it all … text is uniform and clean"): a step under a tenth of a second
  // says "<0.1 s", not "0.0 s", which read as a time that never started
  const dur = (ms) => (ms == null || ms < 0 ? '' : ms < 100 ? '<0.1 s' : typeof timeOf === 'function' ? timeOf(ms) : (ms / 1000).toFixed(1) + ' s');
  const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const ktok = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n ?? 0));
  const now = () => Date.now() - (S.skew || 0);
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h + ':' + s.length; };
  // a step of the reply's own; the app's read before the first one (opening.mjs) is a row, not a step: the model has done
  // nothing yet (21 Dec 2026, the owner's screenshot: "Planning the next step · 1 step" before its first)
  const isCall = (d) => !['think', 'said', 'note', 'machine', 'opening'].includes(d.k);
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  // each plan step's list before it, set by draw for the turn: a later plan step says what moved (ccOf 'todos')
  let todoPrev = new Map();
  // what is opened (a step, a source list), what is folded (a part, a long answer opened), kept for this window
  const opened = new Set(), shut = new Set(), unfolded = new Set(), unshut = new Set();
  // shown WHOLE (28 Dec 2026, the owner: "ensure i can double click and see everything in that row, i want to be able to see
  // everything hearth code is doing / writing / testing"): the rows double-clicked, what the app sent of each (bridge.mjs
  // 'step-full'; false when the chat no longer holds it), and the working card (tailAll: what it writes now, all of it)
  let allSeq = 0; // counts what came whole, so a part with a row shown whole draws again when it comes
  const allOn = new Set(), allGot = new Map(), runKeys = new Map(); // runKeys: a row that is several steps (the same file changed again and again)
  let tailAll = false;
  let tailOpen = true;
  try { tailOpen = localStorage.getItem('think-open') !== '0'; } catch {}

  // ---- the conversation's place ----
  // Always at the newest (21 Dec 2026, the owner: "how do we fix hearth code, so its always snapped to the bottom? i keep
  // having to scroll down and adjust the whole window when it moves"). Each draw used to ask "is it within 40 px of its
  // end?", so a height that changed between two draws (the window resized, a file opened beside the chat, a part rolling
  // up) let go of the bottom, and it stayed let go. Now following is a fact that is kept: on from the start; off only when
  // you scroll up, or open something to read; on again when you come back near the end, close what you opened, send a
  // message or press Jump to the latest. Any change of size puts the conversation back before it is painted: at its end
  // while it follows, else with what you were looking at where it was.
  // SNAP: let go this close to the end and it goes back to it, so a nudge of the trackpad does not stop it.
  const SNAP = 48;
  const stay = { c: null, on: true, by: null, rows: new Set(), anchor: null, top: 0, hand: 0, touch: 0, moved: 0, gap: 0, room: 0, deep: 0, down: false, timer: null };
  const gapOf = (c) => c.scrollHeight - stay.room - c.clientHeight - c.scrollTop;
  const topIn = (el) => el.getBoundingClientRect().top - stay.c.getBoundingClientRect().top;
  // The row under the conversation's top edge, walked down to the one the reader is looking at: a fold happens inside a
  // reply's box, so the box alone would not move and nothing would be held (17 Dec 2026).
  function anchorOf(c) {
    const ct = c.getBoundingClientRect().top;
    let el = c;
    for (;;) {
      let next = null;
      for (const kid of el.children) if (kid.getBoundingClientRect().bottom > ct + 1) { next = kid; break; }
      if (!next) break;
      el = next;
    }
    return { el, y: el.getBoundingClientRect().top - ct };
  }
  // follow again: what waited to fold while you read folds now (the draw asked for)
  function back() {
    const was = stay.on;
    clearTimeout(stay.timer);
    Object.assign(stay, { on: true, by: null, anchor: null });
    stay.rows.clear();
    if (!was) setTimeout(() => window.render?.(), 0);
  }
  function leave(by) { stay.on = false; stay.by = by; }
  // Did the conversation move by your hand (the wheel, a finger, its scroll bar, a key) since it was last put in its place?
  // A move with no hand in it is the engine's own (WebKit pulls it up to 50 px when the lines under it are written again,
  // 17 and 21 Dec 2026) and is put back.
  function notice() {
    const c = stay.c;
    stay.deep = 0;
    if (!c?.isConnected || !c.clientHeight) return;
    const dy = c.scrollTop - stay.top;
    if (Math.abs(dy) < 1 || !(stay.down || Date.now() - stay.hand < 700)) return;
    const gap = stay.gap = gapOf(c);
    if (gap <= 1 || (dy > 0 && gap < SNAP)) back();
    else if (dy < 0 && stay.on) leave('hand');
    if (!stay.on) stay.anchor = anchorOf(c);
    stay.top = c.scrollTop;
  }
  // Around a change to the page: look() before it, keep() after. One inside another (the status line in a draw) looks once,
  // at the start: what moved since then is the change itself.
  function look() {
    if (stay.deep++) return;
    if (S.jumpNext) back(); // another conversation is about to be drawn: at its latest
    else { notice(); stay.deep = 1; }
  }
  // room under the end while a row you opened is held: without it a shorter line under way (a thought done, now three
  // lines) pulled the row down from under the pointer, and the next click hit another one
  function roomTo(px) {
    const c = stay.c, want = Math.max(0, Math.ceil(px));
    if (want === stay.room) return;
    let el = c.querySelector(':scope > .room7');
    if (!want) el?.remove();
    else { if (!el) { el = document.createElement('div'); el.className = 'room7'; c.append(el); } el.style.height = want + 'px'; }
    stay.room = want;
  }
  // at the end while it follows; else what you were looking at goes back to where it was
  function keep() {
    const c = stay.c;
    stay.deep = Math.max(0, stay.deep - 1);
    if (!c?.isConnected || !c.clientHeight) return;
    if (S.jumpNext) { S.jumpNext = false; back(); }
    if (!stay.on) {
      if (!stay.anchor?.el.isConnected) stay.anchor = anchorOf(c);
      const dy = topIn(stay.anchor.el) - stay.anchor.y, to = c.scrollTop + dy;
      if (stay.by === 'row') roomTo(to - (c.scrollHeight - stay.room - c.clientHeight));
      if (Math.abs(dy) >= 0.5) c.scrollTop = to;
      if (stay.by === 'hand' && gapOf(c) <= 1) back();
    }
    if (stay.on) { roomTo(0); if (gapOf(c) > 0) c.scrollTop = c.scrollHeight; }
    stay.top = c.scrollTop;
    if (typeof backButton === 'function') backButton();
  }
  // let go near the end: back to it (how far your hand took it, not what was written since)
  function settle() { clearTimeout(stay.timer); stay.timer = setTimeout(() => { if (!stay.on && stay.by === 'hand' && !stay.down && stay.gap < SNAP) { back(); keep(); } }, 200); }
  const sizes = new ResizeObserver(() => { stay.deep = 0; keep(); });
  function watch(c) {
    if (stay.c === c) return;
    sizes.disconnect();
    clearTimeout(stay.timer);
    Object.assign(stay, { c, on: true, by: null, anchor: null, down: false, room: 0, deep: 0 });
    stay.rows.clear();
    if (!c) return;
    for (const el of [c, ...c.children]) sizes.observe(el);
    stay.top = c.scrollTop;
    c.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || (stay.on && e.deltaY > 0)) return;
      notice();
      stay.hand = Date.now();
      if (stay.on && c.scrollTop > 0) { leave('hand'); stay.anchor = anchorOf(c); stay.gap = 0; }
      if (!stay.on) settle();
    }, { passive: true });
    c.addEventListener('touchmove', () => { stay.hand = stay.touch = Date.now(); }, { passive: true });
    c.addEventListener('pointerdown', () => { stay.down = true; });
    c.addEventListener('scroll', () => {
      // a flick on a phone goes on by itself after the finger is up: still your hand
      const t = Date.now();
      if (t - stay.touch < 3000 && t - stay.moved < 200) stay.hand = t;
      stay.moved = t;
      notice();
      if (!stay.on) settle();
      if (typeof backButton === 'function') backButton();
    }, { passive: true });
  }
  const letGo = () => { if (stay.down) { stay.down = false; if (!stay.on) settle(); } };
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, letGo, true);
  document.addEventListener('pointermove', (e) => { if (!e.buttons) letGo(); }, { passive: true, capture: true });
  document.addEventListener('keydown', (e) => { if (/^(PageUp|PageDown|Home|End|ArrowUp|ArrowDown)$/.test(e.key) && !e.target.closest?.('input, textarea')) stay.hand = Date.now(); }, true);
  // Something opened or closed by a click (its key, the element that stays when it is drawn again): it stays under the
  // pointer, so the next click closes it. Opened, the conversation waits there for you to read; the last one closed, it
  // follows again.
  function turned(key, el, opening, change) {
    look();
    const y = stay.c && el ? topIn(el) : null;
    if (opening) { stay.rows.add(key); if (stay.on) leave('row'); }
    if (!stay.on && y != null) stay.anchor = { el, y: opening ? y : Math.max(0, y) };
    change();
    if (!opening) { stay.rows.delete(key); if (stay.by === 'row' && !stay.rows.size) back(); }
    render();
    keep();
  }
  window.chatStay = { watch, look, keep, anchorOf, latest: () => { back(); keep(); }, get on() { return stay.on; } };

  // ---- a step in words ----
  function verbOf(d) {
    if (d.err || d.k === 'error') return ['Failed', (d.label ? d.label + ' · ' : '') + (d.message || d.arg || '')];
    switch (d.k) {
      case 'think': return ['Thought', firstSentence(d.text)];
      case 'said': return [String(d.text).length > 300 ? 'Wrote' : 'Said', plain(d.text)];
      case 'note': return ['App', d.text];
      case 'machine': return ['App', 'gave it ' + [d.notes?.length ? plural(d.notes.length, d.notes.every((n) => n.from === 'memory') ? 'memory fact' : 'note') : '', d.design?.length ? plural(d.design.length, 'design card') : ''].filter(Boolean).join(' and ')];
      case 'read': case 'same': return [/^SKILLS\//.test(d.arg) ? 'Skill' : /^RULES\//.test(d.arg) ? 'Guide' : 'Reading', d.arg];
      case 'search': return ['Searching', d.arg];
      case 'list': return ['Listing', d.arg];
      case 'diff': return [d.created ? 'Writing' : 'Editing', d.path];
      case 'bash': case 'job': return [TESTY.test(d.arg) ? 'Testing' : 'Running', d.arg];
      case 'todos': return ['Planning', plural((d.items ?? []).length, 'to-do') + ' · ' + (d.items ?? []).filter((t) => t.done).length + ' done'];
      case 'answer': return ['Asking you', d.question];
      case 'websearch': return ['Web search', d.query ? '“' + d.query + '”' : 'the query was not saved'];
      case 'fetched': return ['Fetched', d.url];
      case 'computer': return [d.verb || 'Computer', [d.what, d.detail].filter(Boolean).join(' · ')];
      default: return [d.label || d.k, d.arg ?? d.text ?? ''];
    }
  }
  // The helpers the request waits for (bridge.mjs helpersOf) as one (8 Dec 2026, the owner, on "running 0:00 · 0 tokens"
  // at the chat box while an explore helper took its 30th step: "i see no progress // or is it working?"): how many,
  // since the first began, their steps and tokens together, and the step that came last (its helper's kind). null with none.
  // (20 Dec 2026, the owner, on "Explore · 3 helpers 7:33 · 58 steps · Search(run)": "ensure that the agentic coder is
  // showing what its doing here, cleanly"): each one with its task, so the window draws a row for each (helperRowsHtml);
  // one that ended is the conversation's own step of it, a row like any other.
  function helpersOf(L) {
    // in the order they began: the app puts the one that took a step last at the end of its list, and the rows swapped
    // places under the pointer as they worked (23 Dec 2026)
    const hs = (L?.helpers ?? []).filter((h) => !h.done).sort((a, b) => (a.started ?? 0) - (b.started ?? 0));
    if (!hs.length) return null;
    const newest = hs.reduce((a, h) => ((h.lastAt ?? 0) >= (a.lastAt ?? 0) ? h : a));
    return { n: hs.length, kind: newest.kind, kinds: [...new Set(hs.map((h) => h.kind))], last: newest.last ?? '', since: Math.min(...hs.map((h) => h.started ?? now())), steps: hs.reduce((x, h) => x + (h.steps ?? 0), 0), tokens: hs.reduce((x, h) => x + (h.tokens ?? 0), 0), list: hs };
  }
  // what helpers of these kinds do, said as the header's verb: Exploring, Looking up, Reviewing; helpers of mixed kinds, Working
  const HELPER_VERB = { Explore: 'Exploring', Lookup: 'Looking up', Review: 'Reviewing', Plan: 'Planning', Test: 'Testing', Agent: 'Working' };
  const helperVerb = (hp) => (hp.kinds.length === 1 ? HELPER_VERB[hp.kinds[0]] ?? 'Working' : 'Working');
  // a helper's task as it was sent, without the app's own words for a search it hands out first
  const taskOf = (t) => String(t ?? '').replace(/,? handed to a helper first$/, '').trim();
  // a helper's step as it says it ("Search(run)", agent-helpers.mjs), in the rows' own words: ['Searched', '“run”']
  const STEP_DONE = { Read: 'Read', View: 'Read', Search: 'Searched', Grep: 'Searched', Glob: 'Searched', List: 'Listed', Bash: 'Ran', Update: 'Edited', Edit: 'Edited', Write: 'Wrote', Create: 'Wrote', WebSearch: 'Searched the web', WebFetch: 'Fetched', TodoWrite: 'Planned', Map: 'Read the map' };
  function stepWords(raw) {
    const m = /^(\w+)\(([\s\S]*)\)$/.exec(String(raw ?? '').trim());
    if (!m) return [String(raw ?? ''), ''];
    const [, label, arg] = m, v = STEP_DONE[label] ?? label;
    return [v, v === 'Searched' || v === 'Searched the web' ? '“' + arg + '”' : arg];
  }
  // the step under way, from the app's live state: what it does now and since when
  const LABEL_VERB = { Read: 'Reading', View: 'Reading', Search: 'Searching', Grep: 'Searching', Glob: 'Searching', List: 'Listing', Edit: 'Editing', Update: 'Editing', Write: 'Writing', WebSearch: 'Searching the web', WebFetch: 'Fetching', TodoWrite: 'Planning', Ask: 'Asking you', Agent: 'Asking a helper', Map: 'Reading the map' };
  function liveStepOf(L) {
    const since = L.stepStart ?? L.turnStart ?? now();
    // hearth (an Ollama service) sends a tool call in one piece once it is written: its words stop while a long one is
    // written, so after 15 s of quiet the line says so, with about how much is written at the last reply's speed
    // (21 Nov 2026: a dashboard file written for 5 minutes read "Writing… 16 words" the whole time)
    const quiet = L.whole && L.lastTokenAt && !L.waiting && !L.running && !L.task ? (now() - L.lastTokenAt) / 1000 : 0;
    if (quiet >= 15) return { key: 'live', k: 'whole', text: L.text, since: L.lastTokenAt, tps: L.wholeTps ?? null, room: L.room ?? null, verb: ['Writing its next step', 'sent in one piece when it is done'] };
    // A reply with no words before its call (thinking off) sends nothing at all until the call is whole: once reading what is
    // new should be done (readSecs, at the service's usual reading speed) and 15 s more have passed, it is writing (21 Nov 2026:
    // a dashboard written for 11 minutes read "Waiting… for the model to read what is new" the whole time). Not while it waits in line.
    const readEnd = L.whole && L.waiting && !L.queued && !L.running && !L.task && L.readSecs != null && L.stepStart ? L.stepStart + L.readSecs * 1000 : null;
    if (readEnd && (now() - readEnd) / 1000 >= 15) return { key: 'live', k: 'whole', text: null, since: readEnd, tps: L.wholeTps ?? null, room: L.room ?? null, verb: ['Writing its next step', 'sent in one piece when it is done'] };
    // the answer once it comes (the thought before it is still in the live state until the reply ends)
    if (L.text) return { key: 'live', k: 'said', text: L.text, since: L.textStart ?? since, verb: ['Writing', ''] };
    if (L.thinking) return { key: 'live', k: 'think', text: L.thinking, tokens: L.thinkTokens ?? 0, since: L.thinkStart ?? since, verb: ['Thinking', ''] };
    // the call being written, by its words (bridge.mjs callWords): an edit, a file, a command
    if (L.writing) {
      const w = L.writing, words = w.words ?? null, cmd = words?.kind === 'command' ? words.text?.text ?? '' : '';
      const vb = words?.kind === 'edit' || w.name === 'Edit' ? 'Editing' : words?.kind === 'command' || w.name === 'Bash' ? (TESTY.test(cmd) ? 'Testing' : 'Running') : 'Writing';
      const path = words?.path ?? w.path;
      return { key: 'live', k: 'writing', words, since, verb: [vb, path ? base(path) : cmd ? cmd.split('\n')[0] : w.name === 'Edit' ? 'an edit' : w.name ? 'a ' + w.name + ' call' : ''] };
    }
    // helpers at work: the reply waits for them (its running call is theirs, the Agent tool or the app's search first)
    const hw = helpersOf(L);
    // (display() labels a helper's call Explore, Lookup, Agent or its own kind, in small letters)
    const ran = String(L.running?.label ?? '').toLowerCase();
    if (hw && (!L.running || ['agent', 'explore', 'lookup'].includes(ran) || hw.kinds.some((k) => String(k).toLowerCase() === ran))) return { key: 'live', k: 'helpers', since: hw.since, hp: hw, verb: [helperVerb(hw), ''] };
    // a background job waited on, looked at or stopped (27 Dec 2026, the owner: "when its running a job, can we design it to
    // look better?", picked "1 · One line"): which job and what it does, not the tool's name ("Jobs job1"); the header
    // says what the job is and the wait's time left (ui.html barParts). Still a tool step, so the box under it is as before.
    if (L.running?.label === 'Jobs' && L.running.job?.id) { const j = L.running.job; return { key: 'live', k: 'tool', since, cmd: null, job: j, verb: [j.act === 'wait' ? 'Waiting on' : j.act === 'stop' ? 'Stopping' : 'Checking on', j.id] }; }
    if (L.running) { const lb = L.running.label ?? ''; return { key: 'live', k: 'tool', since, cmd: lb === 'Bash' ? L.running.arg ?? '' : null, verb: [lb === 'Bash' ? (TESTY.test(L.running.arg) ? 'Testing' : 'Running') : LABEL_VERB[lb] ?? lb, L.running.arg ?? ''] }; }
    if (L.task) return { key: 'live', k: 'tool', since, verb: ['Working', L.task] };
    // waiting in hearth's line, the service reading what is new (its time known), or only waiting
    if (L.waiting && L.queued) return { key: 'live', k: 'wait', since, verb: ['Waiting in line', L.queued] };
    // Reading what is new (16 Dec 2026, the owner: "can we change the ui to include what its actually doing? instead of it
    // looking like its frozen?"): how much it reads and about how long that takes, the whole time, never a bare "Waiting…".
    // Past its usual time and 15 s more ("over"), the card says so and offers Esc or another server (readCardHtml).
    if (L.waiting) {
      const secs = L.stepStart ? (now() - L.stepStart) / 1000 : 0, est = L.readSecs != null && L.readSecs >= 0 ? L.readSecs : null;
      const what = L.readTok > 0 ? ktok(L.readTok) + ' tokens' + (L.readAll ? ' of conversation' : ' of new text') : 'what is new';
      const over = est != null ? secs > est + 15 : secs > 60;
      return { key: 'live', k: 'read', since, est, saved: Boolean(L.readSaved), over, verb: ['Reading', what + (est != null ? ' · about ' + Math.max(1, Math.round(est)) + ' s' : '')] };
    }
    return { key: 'live', k: 'wait', since, verb: ['Waiting', ''] };
  }

  // ---- the words while it waits for its first word (20 Dec 2026, the owner: "can we design the agentic coder, to show
  // 'thinking' or 'planning' instead of it saying its waiting in line, or for a server"; picked "2 · Planning") ----
  // A wait in hearth's line, the read before the first word, nothing back yet, a step hearth sends whole: the header says
  // Planning the first step (before the reply's first tool call), Thinking about what the last step gave it, or Planning the next step;
  // the real reason is on the word, one hover away (their rule: nothing on a page acts out work). Past its usual time it
  // says so, amber, with Try again. Only where the page draws the working header (ui.html liveBarOn): hearth's page, which
  // draws the card's own line, keeps its words.
  let turnCalls = 0, lastCall = null;
  const QUIET = new Set(['wait', 'read', 'whole']);
  // what the step before gave it, in a few words: the file it read or changed, the tests, a search, the plan
  function aboutOf(d) {
    if (!d) return '';
    if (d.k === 'diff') return base(d.path);
    if (d.k === 'bash' || d.k === 'job') return d.tests || TESTY.test(d.arg ?? '') ? 'the test results' : 'what the command printed';
    if (d.k === 'websearch') return 'the search results';
    if (d.k === 'fetched') return host(d.url) || 'the page';
    if (d.k === 'todos') return 'the plan';
    if ((d.k === 'read' || d.k === 'same') && d.arg) return base(d.arg);
    if (d.k === 'search' || d.k === 'list') return 'what the search found';
    if (d.k === 'answer' && asked(d)) return 'your answer';
    if (d.k === 'answer' && d.arg && /^(Read|View)/.test(d.label ?? '')) return base(d.arg);
    if (d.k === 'answer' && /^(Search|Grep|Glob|List)/.test(d.label ?? '')) return 'what the search found';
    return 'what came back';
  }
  // the real reason, said on hover
  function realWhy(ls, L) {
    if (ls.k === 'wait' && L.queued) return 'In hearth’s line: ' + L.queued;
    if (ls.k === 'read') return 'Reading ' + (L.readTok > 0 ? ktok(L.readTok) + ' tokens' + (L.readAll ? ' of conversation' : ' of new text') : 'what is new') + ' before its first word' + (ls.est != null ? ', usually about ' + Math.max(1, Math.round(ls.est)) + ' s' : '');
    if (ls.k === 'whole') return 'hearth sends this step whole, once it is written';
    return 'Sent: no word back yet';
  }
  function quietOf(ls, L = liveL ?? {}) {
    if (!ls || !QUIET.has(ls.k) || typeof window.liveBarOn !== 'function' || !window.liveBarOn()) return null;
    const secs = Math.max(0, (now() - (ls.since ?? now())) / 1000);
    const usual = ls.k === 'read' && ls.est != null ? ls.est : null;
    // slow: a read past its usual time and 15 s (liveStepOf's over), a step sent whole past the most it may write, else a
    // minute (a step sent whole with no speed known too, 21 Dec 2026: it never said so)
    const slow = ls.k === 'read' ? Boolean(ls.over) : ls.k === 'whole' && estOf(ls).est != null ? estOf(ls).slow : secs > 60;
    const first = turnCalls === 0;
    // (20 Dec 2026: before the request's first step a step sent whole is its first, not "the next step")
    const verb = slow ? 'Still thinking' : first ? 'Planning the first step' : ls.k === 'whole' ? 'Planning the next step' : 'Thinking';
    const about = !first && ls.k !== 'whole' ? aboutOf(lastCall) : '';
    const p = usual != null ? Math.max(0, Math.min(0.99, secs / Math.max(0.001, usual))) : null;
    const left = usual != null ? Math.ceil(usual - secs) : null;
    return { verb, about, slow, p, left, est: ls.k === 'whole' ? estOf(ls).est : null, tip: realWhy(ls, L), elsewhere: L.elsewhere ?? null };
  }
  window.tlQuiet = (ls) => quietOf(ls);

  // what opens under a step: the change with its line numbers, the command and what it printed (the failing lines red),
  // the thought as written, what the app gave the model
  const HOT = (l) => /\b(fail(ed|ures?|ing)?|errors?|✗|not ok|Traceback|exception)\b/i.test(l) && !/\b(fail(ed|ures?)?|errors?)\W{0,3}0\b|\b0\s+(fail(ed|ures?)?|errors?)\b/i.test(l);
  // the app's own cut in a long command's output (tools/run.mjs: its first and last lines kept, this line between)
  const CUT_MARK = /^… (\d+) lines cut …$/;
  function detailHtml(d) {
    if (d.k === 'think') return '<div class="dt"><div class="prose md">' + md(String(d.text).replace(/^[ \t]+/gm, '')) + '</div></div>';
    // a check opened (28 Dec 2026, the owner's pick "One line, click for more"): its page whole, then every finding on a
    // line of its own; shown whole, none cut
    if (d.k === 'check') return '<div class="dt">' + (d.page ? '<div class="cmd pg7">' + esc(d.page) + '</div>' : '') + (d.problems?.length ? '<div class="out fnd7">' + d.problems.map((x) => '<div>' + esc(x) + '</div>').join('') + (d.more ? '<div class="gap">… ' + d.more + ' more: double-click for all of them</div>' : '') + '</div>' : '<div class="prose">' + esc(d.text) + '</div>') + '</div>';
    if (d.k === 'said' || d.k === 'note') return '<div class="dt"><div class="prose">' + esc(d.text) + '</div></div>';
    if (d.k === 'machine') return '<div class="dt">' + (d.notes ?? []).map((n) => '<div class="memo"><span class="chip7">' + esc(n.from) + ' · ' + n.tokens + ' tokens</span> ' + esc(n.text) + '</div>').join('') + (d.design?.length ? '<div class="memo"><span class="chip7">design cards</span> ' + d.design.map(esc).join(', ') + '</div>' : '') + '</div>';
    if (d.k === 'diff') return '<div class="dt"><div class="diff">' + (d.hunk ?? []).map(([t, o, n, x]) => '<div class="' + (t === '+' ? 'add' : t === '-' ? 'del' : '') + '"><span class="n">' + (t === '-' ? o ?? '' : n ?? '') + '</span><span class="t">' + esc(x) + '</span></div>').join('') + (d.more ? '<div><span class="n"></span><span class="t dim">… ' + d.more + ' more lines</span></div>' : '') + '</div></div>';
    if (d.k === 'bash' || d.k === 'job') {
      // the app's own cut, said with what it kept (hearth code got the lines around it, never these)
      const at = (d.head ?? []).findIndex((l) => CUT_MARK.test(l));
      const line = (l, i) => { const c = CUT_MARK.exec(l); return c ? '<div class="gap">… ' + plural(Number(c[1]), 'more line') + ' the command printed here ' + (Number(c[1]) === 1 ? 'was' : 'were') + ' not kept' + (d.whole && at >= 0 ? ': hearth code got the first ' + at + ' and the last ' + (d.head.length - at - 1) : '') + '</div>' : '<div' + (HOT(l) ? ' class="hot"' : '') + '>' + esc(l) + '</div>'; };
      const out = (d.head ?? []).map(line).join('') + ((d.tail ?? []).length ? (d.n > d.head.length + d.tail.length ? '<div class="gap">… ' + (d.n - d.head.length - d.tail.length) + ' lines between …</div>' : '') + d.tail.map(line).join('') : '');
      return '<div class="dt"><div class="cmd">' + esc(d.arg) + '</div>' + (d.n ? '<div class="out">' + out + '</div>' : '') + '</div>';
    }
    if (d.k === 'opening') return '<div class="dt"><div class="out">' + (d.lines ?? []).map((l) => '<div>' + esc(l) + '</div>').join('') + '</div></div>';
    if (d.k === 'todos') return '<div class="dt">' + (d.items ?? []).map((t) => '<div class="todo' + (t.done ? ' done' : t.now ? ' now' : '') + '">' + (t.done ? '✓' : t.now ? '▸' : '○') + ' ' + esc(t.text) + '</div>').join('') + '</div>';
    if (d.k === 'answer' && d.found == null) return '<div class="dt"><div class="prose">' + esc(d.question) + '</div><div class="ans">→ ' + esc(d.answer || '(no answer kept)') + '</div></div>';
    // a Computer step opens on the picture it came back with (the page's picUrl; a host without it shows the words)
    if (d.k === 'computer' && d.pic && typeof picUrl === 'function') return '<div class="dt"><img class="cshot" src="' + esc(picUrl(d.pic)) + '" alt="' + esc((d.what || '') + ' after: ' + (d.verb || '')) + '"></div>';
    if (d.k === 'agent' && Array.isArray(d.trail)) return agentHtml(d);
    if (d.content?.length) return '<div class="dt"><div class="out">' + d.content.map((l) => '<div>' + esc(l) + '</div>').join('') + '</div></div>';
    if (d.message) return '<div class="dt"><div class="cmd bad">' + esc(d.message) + '</div></div>';
    return '<div class="dt"><div class="cmd">' + esc(d.arg || d.url || '') + '</div></div>';
  }

  // ---- a line: one row a step ----
  // (14 Dec 2026, the owner's chat redesign "1 · Steps box, answer under it", docs/private/design rounds/
  // agentic-coder-chat-redesign-2-designs-2026-12-14.html; before it, 19 Nov 2026's "A · Claude Code transcript".) A row
  // is a mark, the step's name, what it was on, what it came to and how long it took, each in its own column, the same in
  // every row. Colour only says something: ✓ green passed, ✗ red failed, ! amber sent back or a warning; the rest is
  // grey and white (no purple, no blue names). Reads, searches and lists in a row are one row; edits to one file in a row
  // are one row with their sum; the same failure twice is one row. A thought is a faint row that opens to the whole of it.
  const failed = (d) => Boolean(d.err || d.k === 'error');
  const LOOK = new Set(['read', 'same', 'search', 'list']);
  const looks = (d) => LOOK.has(d.k) && !failed(d);
  const NAME = { Reading: 'Read', Searching: 'Searched', Listing: 'Listed', Skill: 'Skill', Guide: 'Guide' };
  // An MCP step says "hearth" once (25 Dec 2026, the owner, on "hearth · hearth_source": "why is it duplicate hearth? can we
  // make it look better?", then their pick of two designs on one page: "use design 2 but change source to hearth"): its
  // server is the row's name, and its tool leads the row's words, faint, without the server's name in front of it and with
  // words for its underscores: "hearth  source  query: usage", "hearth-factory  pull request status  number: 2731".
  // An MCP step's label is "server · tool" (agent-mcp.mjs), neither with a space in it; null for any other label.
  const MCP_LABEL = /^([^\s·]+) · ([^\s·]+)$/;
  function mcpOf(label) {
    const m = MCP_LABEL.exec(String(label ?? ''));
    if (!m) return null;
    const [, server, tool] = m, low = tool.toLowerCase();
    const said = [server, server.split(/[-_.]/)[0]].map((p) => p.toLowerCase()).find((p) => low.length > p.length + 1 && low.startsWith(p) && /[-_.]/.test(low[p.length]));
    return { server, tool: (said ? tool.slice(said.length + 1) : tool).replace(/[_-]+/g, ' ').trim() || tool };
  }
  const isMcp = (d) => d.k === 'mcp' || (failed(d) && MCP_LABEL.test(d.label ?? ''));
  // a tool that answers in words (the Browser, an MCP tool) comes as an 'answer' too; only Ask's is your answer
  const asked = (d) => d.k === 'answer' && (!d.label || d.label === 'Ask');
  const toolSays = (d) => d.k === 'answer' && !asked(d);
  // A command that starts by going to a folder ("cd ~/worktrees/x && grep …", 28 Dec 2026, the owner's pick "Command + folder
  // tag"): the row says the command, and the folder by its name in a faint tag after it; the opened row has it whole.
  // The folder the chat works in says nothing, so it has no tag.
  function cdOf(arg) {
    const a = String(arg ?? ''), m = /^\s*cd\s+("[^"]+"|'[^']+'|[^\s;&|]+)\s*(?:&&|;)\s*/.exec(a);
    if (!m || !a.slice(m[0].length).trim()) return { cmd: a, dir: '' };
    const path = m[1].replace(/^["']|["']$/g, '').replace(/\/+$/, ''), here = String(S.last?.cwdShort ?? '').replace(/\/+$/, '');
    return { cmd: a.slice(m[0].length), dir: path === here || path === '.' ? '' : path.split('/').pop() || path };
  }
  const CHECK_NAME = { 'Layout check': 'Layout', 'Design look': 'Design', 'Page check': 'Page', 'Second look': 'Reviewed' };
  // a step's name and what it was on
  function ccOf(d) {
    if (isMcp(d)) { const t = mcpOf(d.label); if (t) return [t.server, failed(d) ? (d.arg && d.arg !== d.message ? d.arg : '') : d.arg ?? '']; }
    if (failed(d)) return [d.label || 'Error', d.arg && d.arg !== d.message ? d.arg : ''];
    switch (d.k) {
      case 'diff': return [d.created ? 'Wrote' : 'Edited', d.path];
      case 'bash': case 'job': return ['Ran', cdOf(d.arg).cmd];
      // the plan: its to-dos the first time, then the one it ticked off or moved to (todoPrev, set by draw)
      case 'todos': { const prev = todoPrev.get(d), items = d.items ?? [];
        if (!prev) return ['Planned', items.map((t) => t.text).join(' · ')];
        const ticked = items.filter((t, i) => t.done && !prev[i]?.done), now = items.find((t) => t.now);
        return ['To-do', ticked.length ? '✓ ' + ticked.map((t) => t.text).join(' · ✓ ') : now ? '▸ ' + now.text : items.map((t) => t.text).join(' · ')]; }
      // the app's read before the first step (opening.mjs): what it read, in words, never the command it stands for
      // (20 Dec 2026: "Reading al…" over "cat ~/.agentic/memory/facts/*.md …", a command that never ran); "memory", not
      // "all memory files": how many of its facts it read is on the right (21 Dec 2026)
      case 'opening': return ['Read', String(d.title || d.label || 'what the project holds').replace(/^Reading\s+/i, '').replace(/^all memory files$/, 'memory')];
      // a helper's report: its kind, and its task as it was sent
      case 'agent': return [d.label || 'Helper', taskOf(d.task || d.arg)];
      case 'answer': return asked(d) ? ['Asked', d.question] : [d.label, String(d.question ?? '').replace(d.label, '').trim() || d.arg || ''];
      case 'websearch': return ['Web search', d.query ? '“' + d.query + '”' : ''];
      case 'fetched': return ['Fetched', d.url];
      case 'computer': return [d.verb || 'Computer', [d.what, d.detail].filter(Boolean).join(' · ')];
      case 'check': return [CHECK_NAME[d.title] ?? d.title, base(d.page)];
      case 'think': return ['Thought', plain(d.text)];
      // "." is the folder it works in: its name says which (21 Dec 2026)
      case 'list': return ['Listed', (!d.arg || d.arg === '.') && d.where ? d.where : d.arg];
      case 'note': return ['Note', d.text];
      default: { const [v, t] = verbOf(d); return [NAME[v] ?? v, t]; }
    }
  }
  // its mark and the colour that says how it went (a class of the row)
  function toneOf(d) {
    if (failed(d)) return 'bad';
    if (d.k === 'check') return d.problems?.length ? 'warn' : 'ok';
    if (d.tests) return d.tests.failed ? 'bad' : 'ok';
    if ((d.k === 'bash' || d.k === 'job') && d.code) return 'bad';
    if (asked(d) && d.answer) return 'ok';
    if (d.k === 'note') return d.tone === 'error' ? 'bad' : 'warn';
    if (d.k === 'think') return 'faint';
    return '';
  }
  const MARK = { ok: '✓', bad: '✗', warn: '!', faint: '◦', '': '•' };
  // The line under a row (⎿) that did not fail: what it looked through and what came back (21 Dec 2026, the owner: "keep the
  // current style and look and design, just add more info to the rows"): the first words of a file read, the first hits of a
  // search or where it found nothing, the first names of a folder, the first line a change adds, the last line a command said.
  // Lines of plain text, two at most, each cut at the row's edge; an old chat, saved without these, has none.
  const more = (t) => '<small>' + esc(t) + '</small>';
  const sizeOf = (b) => (b < 1000 ? b + ' bytes' : b < 1e6 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB');
  const SAYS = /[\p{L}\p{N}]{2}/u, HEADER = /^(?:<!doctype\b|<html\b|#!|['"]use (?:strict|client|server)['"])/i;
  // a file as read carries its line numbers ("   12\t…")
  const firstWords = (ls) => (ls ?? []).map((l) => String(l).replace(/^\s*\d+\t/, '').trim()).find((l) => SAYS.test(l) && !HEADER.test(l)) ?? '';
  // names in a line, as many as fit in about 110 letters, so how many more there are is not what the row's edge cuts
  const namesOf = (ls, count) => {
    const show = [];
    for (let len = 0, i = 0; i < (ls ?? []).length && show.length < 7 && (len += ls[i].length + 3) <= 110; i++) show.push(ls[i]);
    if (!show.length && ls?.length) show.push(cut(ls[0], 90));
    const rest = count - show.length;
    return show.length ? show.join(' · ') + (rest > 0 ? ' · … ' + rest + ' more' : count == null && show.length < ls.length ? ' · …' : '') : '';
  };
  // a long file comes back as its parts ("  23-88    ## At a glance"): their names
  const partsIn = (ls) => (ls ?? []).map((l) => /^\s*\d+-\d+\s+(.*)$/.exec(l)?.[1].replace(/^#+\s*/, '').trim()).filter(Boolean);
  // how many phrases a plain "a|b|c" is; a pattern with groups or escapes is not counted
  const phrases = (p) => { const n = /[()[\]\\]/.test(p) ? 1 : String(p ?? '').split('|').filter(Boolean).length; return n > 1 ? n + ' phrases' : ''; };
  const lookedIn = (d) => (d.where ? 'looked in ' + d.where : '');
  function infoOf(d) {
    if (failed(d) || d.tests?.failed) return [];
    if (d.outline) { const ps = partsIn(d.content); return [ps.length ? 'its parts: ' + namesOf(ps) : '']; }
    if (d.k === 'read' || d.k === 'same') return [firstWords(d.content)];
    if (d.k === 'search') return d.count ? (d.content ?? []).slice(0, 2).map((l) => { const m = /^(.*?:\d+):\s*(.*)$/.exec(l); return m ? base(m[1]) + ' · ' + plain(m[2]).replace(/^\|\s*/, '') : l; }) : [[phrases(d.arg), lookedIn(d)].filter(Boolean).join(' · ')];
    if (d.k === 'list') return [namesOf(d.content, d.count ?? 0)];
    if (d.found != null) return [d.found ? namesOf(d.content, d.found) : ['Nothing matches', lookedIn(d)].filter(Boolean).join(' · ')];
    if (d.k === 'diff') { const h = d.hunk ?? [], x = h.find((l) => l[0] === '+' && SAYS.test(l[3]) && !HEADER.test(l[3].trim())) ?? h.find((l) => l[0] === '-' && SAYS.test(l[3])); return x ? [{ line: x[0] === '-' ? x[1] : x[2], add: x[0] === '+', text: x[3].trim() }] : []; }
    // a command: its first line that says something (28 Dec 2026: the last line, which two searches can share, read as the
    // same answer twice); a test run: its last, the count
    if (d.k === 'bash') { const ls = [...(d.head ?? []), ...(d.tail ?? [])].filter((l) => SAYS.test(l) && !/^… \d+ lines cut …$/.test(l)); return [((d.tests ? ls.pop() : ls[0]) ?? '').trim()]; }
    return [];
  }
  const infoHtml = (ls) => { const on = ls.filter(Boolean); return on.length ? '<div class="sub7 inf7"><span class="k">⎿</span><span class="v">' + on.map((l) => '<span class="i7">' + (typeof l === 'string' ? esc(cut(l, 240)) : (l.line ? 'line ' + l.line + ' · ' : '') + '<span class="' + (l.add ? 'add' : 'del') + '">' + (l.add ? '+ ' : '− ') + esc(cut(l.text, 200)) + '</span>') + '</span>').join('') + '</span></div>' : ''; };
  // what it came to, on the right; a failure's words go under the row (⎿), being long
  const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);
  function rightOf(d) {
    if (failed(d)) return '';
    if (d.k === 'diff') return '<span class="add">+' + d.add + '</span> <span class="del">−' + d.del + '</span>';
    if (d.tests) return d.tests.failed ? d.tests.failed + ' failed' : d.tests.passed + ' passed' + (d.code ? more('exit ' + d.code) : '');
    if ((d.k === 'bash' || d.k === 'job') && d.code) return 'exit ' + d.code;
    if (d.k === 'job') return 'in the background';
    if (d.k === 'bash') return d.n ? plural(d.n, 'line') : 'no output'; // a failure says its exit code; a command that worked, nothing more
    if (d.k === 'think') return d.tokens ? plural(d.tokens, 'token') : '';
    if (d.k === 'todos') { const items = d.items ?? [], done = items.filter((t) => t.done).length; return todoPrev.get(d) ? done + ' of ' + items.length + ' done' : plural(items.length, 'to-do'); }
    if (d.k === 'opening') return !d.facts ? '' : d.facts.read < d.facts.all ? d.facts.read + ' of ' + plural(d.facts.all, 'fact') : plural(d.facts.all, 'fact');
    if (d.k === 'agent') return plural(d.steps ?? 0, 'step') + (d.tokens ? ' · ' + esc(d.tokens) + ' tokens' : '') + (d.reason && !['done', 'answered'].includes(d.reason) ? ' · ' + esc(d.reason) : '');
    if (d.k === 'websearch') return plural(d.sources?.length || d.count || 0, 'source');
    if (d.found != null) return many(d.found, 'file', 'files');
    if (toolSays(d)) return '<span class="mono">' + esc(cut(plain(d.answer), 64)) + '</span>';
    if (d.k === 'answer') return d.answer ? 'You: ' + esc(cut(d.answer, 80)) : 'no answer kept';
    if (d.k === 'read' || d.k === 'same') return (d.outline && d.total ? plural(d.total, 'line') + more('its outline') : d.lines ? (d.total > d.lines ? d.lines + ' of ' : '') + plural(d.total > d.lines ? d.total : d.lines, 'line') : '') + (d.bytes ? more(sizeOf(d.bytes)) : '');
    if (d.k === 'search') return many(d.count ?? 0, 'match', 'matches') + (d.files ? more(plural(d.files, 'file')) : '');
    if (d.k === 'list') return d.count ? many(d.count, 'entry', 'entries') : '';
    if (d.k === 'check') return d.problems?.length ? esc(d.bad ?? plural(d.problems.length, 'problem') + (d.again ? ' left' : '')) + (d.sent ? '<small>sent back to fix</small>' : '') : esc(cut((d.ok ?? 'nothing broken').split(' · ')[0], 60)) + (d.where ? '<small>' + esc(d.where) + '</small>' : d.title === 'Layout check' ? '<small>1440 px, phone, dark</small>' : '');
    return '';
  }
  // a test run that failed: the tests that failed, from what it printed (✗ lines, "(fail)" lines), three at most
  const FAIL_LINE = /^\s*(?:✗|×|✕|\(fail\)|FAIL\b|not ok\b)\s*/;
  function failsOf(d) {
    const ls = [...(d.head ?? []), ...(d.tail ?? [])].filter((l, i, a) => FAIL_LINE.test(l) && a.indexOf(l) === i).map((l) => l.replace(FAIL_LINE, '').replace(/\s*\[[\d.]+\s*m?s\]\s*$/, '').trim());
    return ls.length ? ls.slice(0, 3).map((l) => '✗ ' + esc(cut(l, 120))).join('<br>') + (ls.length > 3 ? '<br>… ' + (ls.length - 3) + ' more' : '') : '';
  }
  // what the app's read before the first step holds, whole, in the line under its row (21 Dec 2026: on the right it was cut at
  // "Clau…" with half the row empty); the facts are counted on the right
  const openingWords = (d) => { const t = (d.lines ?? []).join(' · ').replace(/\b(\d+) left out\b/, '$1 did not fit'); return d.facts ? t.replace(/^(\d+) facts? about/, '$1 about') : t; };
  const under = (d) => failed(d) ? esc(d.why ? cut(d.message, 260).replace(/\.$/, '') : cut(d.message || d.arg || 'failed', 260)) + (d.why ? '<span class="why7"> · ' + esc(d.why) + '</span>' : '') : d.k === 'opening' ? esc(openingWords(d)) : d.k === 'agent' && (d.trail?.length || d.log?.length) ? 'did: ' + esc(trailSum(d.trail ?? trailOf({ log: d.log }).list)) : d.k === 'check' && d.problems?.length ? '<span class="one7">' + esc(d.problems[0]) + '</span>' + (d.problems.length + (d.more ?? 0) > 1 ? '<span class="mo7">+' + (d.problems.length - 1 + (d.more ?? 0)) + ' more</span>' : '') : d.tests?.failed ? failsOf(d) : '';
  // a row; a click opens what it holds, the next one closes it, and the pointer over it does nothing (21 Dec 2026, the
  // owner: "remove the hover over the row to open it? allow click to open the row and click to close it / every row")
  function ccHtml(key, d, name, arg, n) {
    const tone = toneOf(d), sub = under(d), right = rightOf(d) + (n > 1 && d.k === 'diff' ? ' <small>' + n + ' edits</small>' : n > 1 && failed(d) ? ' <small>×' + n + '</small>' : '');
    return '<div class="l7' + (tone ? ' ' + tone : '') + (opened.has(key) ? ' op' : '') + '" data-r7="' + esc(key) + '"><span class="b7">' + MARK[tone] + '</span><span class="nm">' + esc(name) + '</span><span class="ar' + (d.k === 'bash' || d.k === 'job' || d.k === 'diff' || LOOK.has(d.k) || d.found != null ? ' mono' : '') + '">' + (isMcp(d) && mcpOf(d.label) ? '<span class="mcp7">' + esc(mcpOf(d.label).tool) + '</span>' : '') + ((d.k === 'bash' || d.k === 'job') && cdOf(d.arg).dir ? '<span class="cm7">' + esc(cut(arg, 220)) + '</span><span class="dir7">' + esc(cdOf(d.arg).dir) + '</span>' : esc(cut(arg, d.k === 'think' ? 600 : 220))) + '</span><span class="rs7">' + right + '</span><span class="du">' + (d.ms != null ? dur(d.ms) : '') + '</span></div>'
      + (sub ? '<div class="sub7"><span class="k">⎿</span><span class="v">' + sub + '</span></div>' : infoHtml(infoOf(d)))
      + (opened.has(key) ? detBox(key, d) : '');
  }
  // what a row opens on: the short version (one click), or all of it (a double-click), with how much that is
  function detBox(key, d) {
    if (!allOn.has(key)) return '<div class="det7">' + detailHtml(d) + '</div>';
    const ks = runKeys.get(key) ?? [key], each = ks.map((k) => allGot.get(k));
    const got = each.some((x) => x === undefined) ? undefined : each.every((x) => x === false) ? false : ks.length > 1 ? { ...d, hunk: each.flatMap((x, i) => (x || S.steps[ks[i]] || {}).hunk ?? []), more: 0 } : each[0];
    const w = got || d;
    const size = got === undefined ? 'getting all of it…' : got === false ? 'this is all the chat still holds' : wholeSize(w);
    return '<div class="det7 all"><div class="all7"><b>Everything</b>' + (size ? '<span>' + esc(size) + '</span>' : '') + '</div>' + detailHtml(w) + '</div>';
  }
  // how much a whole step is, in its own terms
  function wholeSize(d) {
    if (d.k === 'bash' || d.k === 'job') return plural((d.head ?? []).filter((l) => !CUT_MARK.test(l)).length, 'line') + ' of output';
    if (d.k === 'diff') return plural((d.hunk ?? []).length, 'line');
    if (d.k === 'check') return plural((d.problems ?? []).length, 'finding');
    if (d.k === 'agent' && Array.isArray(d.trail)) return plural(d.trail.length, 'step');
    if (d.k === 'websearch') return plural((d.sources ?? []).length, 'source');
    if (d.content?.length) return plural(d.content.length, 'line');
    return '';
  }
  // what the model said inside a part (a line the plan moved past): its words, plain
  function sayHtml(key, text) {
    const t = String(text ?? ''), long = t.length > 300;
    return '<div class="l7 say"' + (long ? ' data-r7="' + esc(key) + '"' : '') + '><span class="b7"></span><span class="sy">' + esc(long && !opened.has(key) ? cut(plain(t), 300) : t) + '</span></div>';
  }
  // reads, searches and lists in a row: "Read · 2 files, 1 pattern"; one alone names what it read
  function lookHtml(group) {
    const [k0, d0] = group[0];
    if (group.length === 1) { const [nm, ar] = ccOf(d0); return [k0, ccHtml(k0, d0, nm, ar, 1)]; }
    const n = (ks) => group.filter(([, d]) => ks.includes(d.k)).length, r = n(['read', 'same']), s = n(['search']), l = n(['list']);
    const name = r ? 'Read' : s ? 'Searched' : 'Listed';
    const words = [r ? plural(r, 'file') : '', s ? (r ? 'searched ' : '') + plural(s, 'pattern') : '', l ? (r || s ? 'listed ' : '') + plural(l, 'folder') : ''].filter(Boolean).join(', ');
    const key = 'g:' + k0, ms = group.reduce((x, [, d]) => x + (d.ms ?? 0), 0);
    const inner = opened.has(key) ? '<div class="grp7">' + group.map(([k, d]) => { const [nm, ar] = ccOf(d); return '<div class="gl7" data-r7="' + esc(k) + '"><span class="nm">' + esc(nm) + '</span> <span class="ar">' + esc(cut(ar, 200)) + '</span></div>' + (opened.has(k) ? detBox(k, d) : ''); }).join('') + '</div>' : '';
    const hits = group.reduce((x, [, d]) => x + (d.k === 'search' ? d.count ?? 0 : 0), 0), read = group.reduce((x, [, d]) => x + (d.k === 'read' || d.k === 'same' ? d.lines ?? 0 : 0), 0);
    const came = [s ? many(hits, 'match', 'matches') : '', read ? plural(read, 'line') : ''].filter(Boolean).join(' · ');
    // each of them, and what it came to, on the line under
    const each = group.slice(0, 4).map(([, d]) => { const [, ar] = ccOf(d); return cut(LOOK.has(d.k) && d.k !== 'search' ? ar : '“' + ar + '”', 60) + ' ' + (d.k === 'search' ? many(d.count ?? 0, 'match', 'matches') : d.k === 'list' ? many(d.count ?? 0, 'entry', 'entries') : d.lines ? plural(d.lines, 'line') : ''); }).map((t) => t.trim());
    const said = infoHtml([each.join(' · ') + (group.length > 4 ? ' · … ' + (group.length - 4) + ' more' : '')]);
    return [key, '<div class="l7 grp' + (opened.has(key) ? ' op' : '') + '" data-r7="' + esc(key) + '"><span class="b7">•</span><span class="nm">' + name + '</span><span class="ar">' + esc(words) + '</span><span class="rs7">' + came + '</span><span class="du">' + (ms ? dur(ms) : '') + '</span></div>' + said + inner];
  }
  // the app's own lines for the model (dim notes, what it read for it) are not rows: the reply's box counts them
  const appLine = (d) => d.k === 'machine' || (d.k === 'note' && (d.tone ?? 'dim') === 'dim');
  // The step under way as a card (4 Dec 2026, the owner's pick "Inline card (Claude Code)", then "combine it at the chat
  // box"): its line says what it does and on what, and how long this step has taken; under it the words as the model
  // writes them: the thought, the answer, the change or file of a call (its old lines, then its new ones), a command. The
  // rest (tokens, speed, the first word, who answers, the context, the to-do) is the strip at the chat box (ui.html).
  // What streams grows with its text to TAIL_LINES whole lines, its newest at the bottom; a press on the line hides it.
  const GLYPHS = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];
  const TAIL_LINES = 10;
  // About how much a call that comes whole has written, at the last reply's speed; past the most this reply may write
  // (its room: 25 Nov 2026, "about 12.4k tokens so far" on hearth, whose steps write 3k at most) the time is the server's.
  function estOf(ls) {
    const secs = (now() - ls.since) / 1000, est = ls.k === 'whole' && ls.tps > 0 ? Math.round(secs * ls.tps) : null;
    return { est, slow: est != null && ls.room > 0 && est > ls.room };
  }
  function cardHtml(ls) {
    // the page's header says what it does and for how long (ui.html liveBarOn, 19 Dec 2026, the owner: "this is redundant …
    // clean it up when it writes"): the card shows only what it writes, the thought, the words, the edit, the command
    if (typeof window.liveBarOn === 'function' && window.liveBarOn()) {
      // hidden by a press on the header (the line under way since Design 1): nothing streams here until the next press.
      // A read or a wait in line keeps its steps to the first word and why it reads so much (16 Dec 2026, the owner: the
      // waiting line says what it does); its warning and "Try another server" are the header's own.
      const reading = ls.k === 'read' || (ls.k === 'wait' && ls.verb[0] === 'Waiting in line');
      // Thinking / Planning (quietOf): no steps to the first word, no server words; a step sent whole shows only its words
      const q = quietOf(ls);
      if (ls.k === 'helpers') return { helpers: ls.hp };
      const body = !tailOpen ? '' : q ? (ls.k === 'whole' && ls.text ? tailHtml(ls) : '') : reading ? readBodyHtml(ls, false) : ls.k === 'wait' ? '' : bodyHtml(ls);
      if (!body) return '';
      // its time on the right, in the rows' own time column (19 Dec 2026, the owner: "ensure the text box always shows the
      // time in the row too, on the right side")
      const code = body.startsWith('<div class="code7');
      return '<div class="cd7 bare' + (code ? ' code' : '') + (tailAll ? ' all' : '') + '"><div class="bb7">' + body + '</div><span class="du tm7" data-since="' + (ls.since ?? '') + '" title="This step so far">' + dur(now() - ls.since) + '</span></div>';
    }
    const [vb, tg] = ls.verb;
    // the request is open while nothing has come: a dot that beats beside the time, so a long read is not a frozen screen
    const beat = ls.k === 'read' || ls.k === 'wait' ? '<span class="hb7' + (ls.over ? ' slow' : '') + '" title="The request is open: the server has it"></span>' : '';
    const line = '<div class="l7 live" data-tail7="1" style="--c:' + fam(ls) + '"><span class="b7 ac">' + (STILL.matches ? '✻' : GLYPHS[Math.floor(now() / 120) % GLYPHS.length]) + '</span><span class="nm vb">' + esc(vb) + '…</span>' + (tg ? '<span class="ar">' + esc(cut(tg, 160)) + '</span>' : '') + '<span class="mt">' + beat + dur(now() - ls.since) + '</span></div>';
    const body = tailOpen ? bodyHtml(ls) : '';
    return '<div class="cd7' + (tailAll ? ' all' : '') + '">' + line + (body ? '<div class="bd7">' + body + '</div>' : '') + '</div>';
  }
  // The helpers at work, a row each (20 Dec 2026, the owner: "make sure i can see it all"): its mark turning while it
  // works, its kind, its task, its steps and its own time, in the rows' columns; under it, its last step in the rows' words
  // ("Searched “run”", not "Search(run)"). One that ended is the reply's own step, a row above.
  // A press on the row opens the steps it took under it (23 Dec 2026, the owner on an opened Explore row: "it keeps snapping
  // up and wont let me see / it also looks wrong", their picks "1 · Full", under the row, newest at the bottom, stays open):
  // before, the whole card was written again every second, so the list of steps was a new one each time, back at its top.
  // Now each helper is an element kept by its id; only its row is written again, and its steps are kept and only added to.
  const hkOf = (h) => 'hlp:' + (h.id ?? h.task ?? '');
  const glyphNow = () => (STILL.matches ? '✻' : GLYPHS[Math.floor(now() / 120) % GLYPHS.length]);
  function helperHeadHtml(h, key, open, g) {
    const [v, a] = stepWords(h.last);
    // opened, its last step is the newest row of its steps, not a line of its own as well
    const sub = open ? '' : '<div class="sub7 hs7" data-r7="' + esc(key) + '"><span class="k">⎿</span><span class="v">' + (h.waiting ? '<span class="wt7">waits its turn</span>' : h.last ? esc(v) + (a ? ' <span class="mono">' + esc(cut(a, 110)) + '</span>' : '') : 'starting') + '</span></div>';
    return '<div class="l7 hp7 run' + (open ? ' op' : '') + '" data-r7="' + esc(key) + '"><span class="b7">' + g + '</span><span class="nm">' + esc(h.kind ?? 'Helper') + '</span><span class="ar">' + esc(cut(taskOf(h.task) || 'its task', 160)) + '</span><span class="rs7">' + plural(h.steps ?? 0, 'step') + '</span><span class="du" data-since="' + (h.started ?? '') + '">' + dur(now() - (h.started ?? now())) + '</span></div>' + sub;
  }
  // the rows alone, for a page that draws the card as one piece of html (no live header)
  const helperRowsHtml = (hp) => hp.list.map((h) => helperHeadHtml(h, hkOf(h), false, glyphNow())).join('');
  function helpersInto(x, hp) {
    let box = x.firstElementChild;
    if (!box?.classList.contains('hb9w')) { x.innerHTML = '<div class="cd7 bare hps hb9w"></div>'; box = x.firstElementChild; }
    x.dataset.h = 'helpers';
    const have = new Map([...box.children].map((c) => [c.dataset.hk, c])), g = glyphNow();
    let prev = null;
    for (const h of hp.list) {
      const key = hkOf(h), open = opened.has(key);
      hlpStart.set(key, h.started ?? 0);
      let b = have.get(key);
      if (!b) { b = document.createElement('div'); b.className = 'hb9'; b.dataset.hk = key; b.innerHTML = '<div class="hh9"></div>'; }
      write(b.firstElementChild, helperHeadHtml(h, key, open, g));
      prev = place(box, b, prev);
      have.delete(key);
      if (open) logInto(b, key, h);
      else if (b.querySelector(':scope > .hl9')) { b.querySelector(':scope > .hl9').remove(); logPlace.delete(key); } // opened again: at its newest
    }
    for (const b of have.values()) b.remove();
  }
  // A helper's steps (bridge.mjs helpersOf trail; an older app sends only its lines, "⏺ Search(run)"), a row each in the rows'
  // columns: its mark, what it did, on what, what it came to and how long since the step before. The same step again and
  // again in a row is one row (×3); one it took before says "again". Newest at the bottom; while it works, a last row says
  // so with its time.
  const shortPath = (a) => (/\s/.test(a) || a.length <= 64 || !a.includes('/') ? a : '…/' + a.split('/').slice(-3).join('/'));
  const SEARCHY = new Set(['Searched', 'Searched the web']);
  function trailOf(h) {
    if (Array.isArray(h.trail)) return { list: h.trail, from: h.trailFrom ?? 0 };
    return { list: (h.log ?? []).map((l) => { const bad = /^✗/.test(l), m = /^\S+\s+(\w+)\(([\s\S]*)\)$/.exec(String(l)); return m ? { label: m[1], arg: m[2], ...(bad ? { error: 'failed' } : {}) } : { label: 'App', arg: String(l).replace(/^\S+\s+/, ''), kind: 'note', ...(bad ? { error: 'failed' } : {}) }; }), from: 0 };
  }
  function cameTo(t) {
    if (t.kind === 'read' || t.kind === 'same') return t.lines ? (t.total > t.lines ? t.lines + ' of ' + plural(t.total, 'line') : plural(t.lines, 'line')) : t.total ? plural(t.total, 'line') : '';
    if (t.kind === 'search') return t.count != null ? many(t.count, 'match', 'matches') : '';
    if (t.kind === 'list') return t.count != null ? many(t.count, 'entry', 'entries') : '';
    if (t.kind === 'websearch') return t.count != null ? plural(t.count, 'source') : '';
    if (t.kind === 'bash' || t.kind === 'job') return t.code ? 'exit ' + t.code : t.out != null ? (t.out ? plural(t.out, 'line') : 'no output') : '';
    if (t.kind === 'diff') return '<span class="add">+' + (t.add ?? 0) + '</span> <span class="del">−' + (t.del ?? 0) + '</span>';
    return '';
  }
  function trailRowHtml(t, n, again, ms) {
    const bad = Boolean(t.error), app = t.kind === 'note' || t.label === 'App';
    const mc = (t.kind === 'mcp' || bad) && !app ? mcpOf(t.label) : null;
    const v = app ? 'App' : mc ? mc.server : STEP_DONE[t.label] ?? t.label, raw = String(t.arg ?? '');
    const a = SEARCHY.has(v) ? '“' + raw + '”' : app ? raw : shortPath(raw);
    const right = (bad ? '<span class="why9">' + esc(cut(t.error, 90)) + '</span>' : cameTo(t)) + (n > 1 ? '<small>×' + n + '</small>' : again ? '<small>again</small>' : '');
    return '<div class="hs9' + (bad ? ' bad' : app ? ' app' : '') + '"><span class="b7">' + (bad ? MARK.bad : app ? MARK.warn : MARK['']) + '</span><span class="nm">' + esc(v) + '</span><span class="ar' + (app ? '' : ' mono') + '">' + (mc ? '<span class="mcp7">' + esc(mc.tool) + '</span>' : '') + esc(cut(a, 4000)) + '</span><span class="rs7">' + right + '</span><span class="du">' + (ms != null && ms >= 0 ? dur(ms) : '') + '</span></div>';
  }
  // [key, html] a row: keyed by where it starts, so a row that grows (×2, ×3) is written again in its place
  function trailRows(list, from, t0, live) {
    const out = [];
    if (from > 0) out.push(['more', '<div class="hs9 more"><span class="b7"></span><span class="nm"></span><span class="ar">… ' + plural(from, 'earlier step') + '</span><span class="rs7"></span><span class="du"></span></div>']);
    const sig = (t) => (t.label ?? '') + '\0' + (t.arg ?? '') + '\0' + (t.error ?? '');
    const seen = new Set();
    for (let i = 0; i < list.length;) {
      const k = sig(list[i]);
      let j = i + 1;
      while (j < list.length && sig(list[j]) === k) j++;
      const before = i > 0 ? list[i - 1].at : t0, end = list[j - 1].at;
      out.push(['s' + (from + i), trailRowHtml(list[i], j - i, seen.has(k), end != null && before != null ? end - before : null)]);
      seen.add(k);
      i = j;
    }
    if (live) out.push(['now', '<div class="hs9 now"><span class="b7">' + live.g + '</span><span class="nm">Working</span><span class="ar">on its next step</span><span class="rs7"></span><span class="du" data-since="' + live.since + '">' + dur(now() - live.since) + '</span></div>']);
    return out;
  }
  // Where each list of steps is: following its newest row (from the start), or where your hand left it. Kept by the
  // helper's key, so the finished row it turns into opens at the same place.
  const logPlace = new Map();
  const logSt = (key) => { let st = logPlace.get(key); if (!st) logPlace.set(key, (st = { follow: true, top: 0, hand: 0, down: false })); return st; };
  function logInto(b, key, h) {
    let lg = b.querySelector(':scope > .hl9');
    if (!lg) { lg = document.createElement('div'); lg.className = 'hl9'; lg.innerHTML = '<div class="hl9s"></div><button class="hl9n" data-hl9n hidden></button>'; b.append(lg); wireLog(lg.firstElementChild, key); }
    const sc = lg.firstElementChild, { list, from } = trailOf(h);
    const since = h.lastAt ?? h.started ?? now();
    const have = new Map([...sc.children].map((c) => [c.dataset.i, c]));
    let prev = null;
    for (const [k, html] of trailRows(list, from, h.started ?? null, { g: glyphNow(), since })) {
      let r = have.get(k);
      if (!r) { r = document.createElement('div'); r.dataset.i = k; }
      write(r, html);
      prev = place(sc, r, prev);
      have.delete(k);
    }
    for (const r of have.values()) r.remove();
    fitLog(sc, logSt(key));
  }
  // following: at its newest row; else back where it was left (a redraw or a move of the element puts it back)
  function fitLog(sc, st) {
    if (st.follow) { if (sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1) sc.scrollTop = sc.scrollHeight; }
    else if (Math.abs(sc.scrollTop - st.top) >= 1) sc.scrollTop = st.top;
    st.top = sc.scrollTop;
    newerChip(sc, st);
  }
  // "↓ 3 newer": rows under what you see while you read further up; a press goes back to the newest and follows it
  function newerChip(sc, st) {
    const edge = sc.scrollTop + sc.clientHeight;
    sc.classList.toggle('up9', sc.scrollTop > 1);
    sc.classList.toggle('dn9', edge < sc.scrollHeight - 1);
    const chip = sc.parentElement?.querySelector(':scope > .hl9n');
    if (!chip) return;
    const n = st.follow ? 0 : [...sc.children].filter((r) => r.offsetTop >= edge - 4 && r.dataset.i !== 'now').length;
    chip.hidden = !n;
    const t = n ? '↓ ' + n + ' newer' : '';
    if (chip.textContent !== t) chip.textContent = t;
  }
  // a hand on it (the wheel, a finger, a drag) moves it, and stops it following unless it is left at the newest row; any
  // other move is the engine's own and is put back. The wheel stays with it while it can move that way, so the
  // conversation does not scroll under it; at its top or end the conversation takes the wheel as before.
  function wireLog(sc, key) {
    if (sc.dataset.on) return;
    sc.dataset.on = '1';
    sc.dataset.hk = key;
    const st = logSt(key);
    const can = (dy) => (dy < 0 ? sc.scrollTop > 0 : sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1);
    sc.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || !can(e.deltaY)) return;
      e.stopPropagation();
      st.hand = Date.now();
      if (e.deltaY < 0) st.follow = false;
    }, { passive: true });
    sc.addEventListener('touchmove', (e) => { st.hand = Date.now(); if (can(-1) || can(1)) e.stopPropagation(); }, { passive: true });
    sc.addEventListener('pointerdown', () => { st.down = true; });
    sc.addEventListener('scroll', () => {
      const end = sc.scrollHeight - sc.clientHeight - sc.scrollTop <= 6;
      if (st.down || Date.now() - st.hand < 800) st.follow = end;
      else if (st.follow && !end) sc.scrollTop = sc.scrollHeight;
      else if (!st.follow && Math.abs(sc.scrollTop - st.top) >= 1) sc.scrollTop = st.top;
      st.top = sc.scrollTop;
      newerChip(sc, st);
    }, { passive: true });
  }
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { for (const st of logPlace.values()) st.down = false; }, true);
  document.addEventListener('click', (e) => {
    const chip = e.target.closest?.('[data-hl9n]');
    const sc = chip?.parentElement?.querySelector(':scope > .hl9s');
    if (!sc) return;
    const st = logSt(sc.dataset.hk);
    st.follow = true;
    sc.scrollTop = sc.scrollHeight;
    st.top = sc.scrollTop;
    newerChip(sc, st);
  });
  // A helper's finished row (its call is the id the row had while it worked): opened then, it opens too, at the same place
  // in its steps, and stays open until a click shuts it (their pick "Stay open").
  // The conversation keeps it where the helper's row was: its finished row comes in above the helpers still at work, and
  // held by their card, it went up out of sight (23 Dec 2026).
  // Only once that helper is no longer at work, and only the newest finished row of that id that began after it did: a
  // server that numbers its calls from 0 each time gives an id again, and an older reply's row of it is still here.
  let carried = null;
  const hlpStart = new Map();
  function carryOpen() {
    const live = [...opened].filter((k) => k.startsWith('hlp:'));
    if (!live.length) return;
    const working = S.last?.live?.phase === 'working';
    const still = new Set((S.last?.live?.helpers ?? []).filter((h) => !h.done).map(hkOf));
    for (const was of live) {
      if (still.has(was)) continue;
      const since = (hlpStart.get(was) ?? 0) - 2000;
      let d = null;
      for (const x of Object.values(S.steps ?? {})) if (x?.k === 'agent' && x.call && 'hlp:' + x.call === was && (x.at == null || x.at >= since) && (!d || (x.at ?? 0) >= (d.at ?? 0))) d = x;
      // it ended with no row of its own (stopped, or sent to the background): forgotten once the reply is over
      if (!d) { if (!working) { opened.delete(was); logPlace.delete(was); hlpStart.delete(was); } continue; }
      const block = stay.c && !stay.on ? [...document.querySelectorAll('#items .hb9')].find((b) => b.dataset.hk === was) : null;
      if (block) carried = { key: d.key, y: topIn(block) };
      opened.delete(was); opened.add(d.key); byHand.add(d.key);
      if (stay.rows.delete(was)) stay.rows.add(d.key);
      if (logPlace.has(was)) { logPlace.set(d.key, logPlace.get(was)); logPlace.delete(was); }
      hlpStart.delete(was);
    }
  }
  // what a finished helper did, in one line under its row (23 Dec 2026: every step it took, as calls, ran to ten lines):
  // "15 reads · 14 searches · 4 lists · 1 failed"; its steps are in the row when it is opened
  const SUM = { Read: 'read', Searched: 'search', 'Searched the web': 'web search', Listed: 'list', Ran: 'command', Edited: 'edit', Wrote: 'file written', Fetched: 'fetch', Planned: 'plan' };
  function trailSum(list) {
    const n = new Map();
    let bad = 0;
    for (const t of list) { if (t.error) { bad++; continue; } if (t.kind === 'note' || t.label === 'App') continue; const v = STEP_DONE[t.label] ?? t.label, w = SUM[v] ?? String(v).toLowerCase(); n.set(w, (n.get(w) ?? 0) + 1); }
    const out = [...n].sort((a, b) => b[1] - a[1]).map(([w, k]) => (w === 'search' ? many(k, 'search', 'searches') : w === 'file written' ? many(k, 'file written', 'files written') : w === 'fetch' ? many(k, 'fetch', 'fetches') : plural(k, w)));
    return [...out, bad ? bad + ' failed' : ''].filter(Boolean).join(' · ');
  }
  // a finished helper's steps when its row is opened: the same rows, then its report as it wrote it
  function agentHtml(d) {
    const rows = trailRows(d.trail, d.trailFrom ?? 0, d.at ?? null, null).map(([k, h]) => '<div data-i="' + k + '">' + h + '</div>').join('');
    return '<div class="dt ag9"><div class="hl9 done"><div class="hl9s" data-hk="' + esc(d.key) + '">' + rows + '</div><button class="hl9n" data-hl9n hidden></button></div>'
      + (d.report ? '<div class="prose md hrep9">' + md(String(d.report)) + '</div>' : '') + '</div>';
  }
  // after a finished row is drawn: its list of steps where it was (carried from the row it had while it worked), else at
  // its start
  function logsIn(root) {
    for (const sc of root.querySelectorAll('.hl9.done > .hl9s')) {
      const key = sc.dataset.hk, fresh = !sc.dataset.on, known = logPlace.has(key);
      wireLog(sc, key);
      const st = logSt(key);
      if (fresh && !known) { st.follow = false; st.top = 0; }
      fitLog(sc, st);
    }
  }
  // what streams: its newest words, TAIL_LINES whole lines at most, starting at a whole word
  function tailHtml(d) {
    let t = d.k === 'said' || d.k === 'whole' ? String(d.text ?? '') : plain(d.text);
    if (t.length > 3200 && !tailAll) { t = t.slice(-3200); t = '… ' + t.slice(t.search(/\s/) + 1); }
    // (20 Dec 2026, "its all matching, styles match"): the answer streams in the answer's own look, its caret after its last word
    if (d.k === 'said' && typeof md === 'function') {
      const h = md(t), caret = '<span class="caret7"></span>', at = h.search(/<\/(p|li|td|th|h[1-6]|code)>(?![\s\S]*<\/(p|li|td|th|h[1-6]|code)>)/);
      return '<div class="tail7 say7"><div class="md">' + (at >= 0 ? h.slice(0, at) + caret + h.slice(at) : h + caret) + '</div></div>';
    }
    return '<div class="tail7' + (d.k === 'whole' ? ' w' : '') + '"><div>' + esc(t) + '<span class="caret7"></span></div></div>';
  }
  const codeRow = (mark, n, text, last) => '<div class="' + (mark === '+' ? 'add' : mark === '-' ? 'del' : '') + '"><span class="n">' + (n ?? '') + '</span><span class="t">' + esc(text) + (last ? '<span class="caret7"></span>' : '') + '</span></div>';
  // a call as it is written: an edit's old lines then its new ones, a file with its line numbers, a command
  function wordsHtml(w) {
    if (!w) return '';
    const rows = [];
    if (w.kind === 'edit') {
      for (const x of (w.old?.text ?? '').split('\n')) if (w.old) rows.push(['-', null, x]);
      for (const x of (w.new?.text ?? '').split('\n')) if (w.new) rows.push(['+', null, x]);
    } else if (w.kind === 'write' && w.text) {
      const ls = w.text.text.split('\n'), first = w.text.lines - ls.length + 1;
      ls.forEach((x, i) => rows.push(['+', first + i, x]));
    } else if (w.kind === 'command' && w.text) {
      return '<div class="code7"><div class="cmd7">' + esc(tailAll ? w.text.text : w.text.text.split('\n').slice(-TAIL_LINES).join('\n')) + '<span class="caret7"></span></div></div>';
    }
    if (!rows.length) return '';
    const shown = tailAll ? rows : rows.slice(-TAIL_LINES);
    return '<div class="code7 diff' + (w.kind === 'edit' ? ' nonum' : '') + '">' + shown.map(([m, n, x], i) => codeRow(m, n, x, i === shown.length - 1)).join('') + '</div>';
  }
  function bodyHtml(ls) {
    if (ls.k === 'helpers') return '<div class="hps">' + helperRowsHtml(ls.hp) + '</div>';
    if (ls.k === 'think' || ls.k === 'said') return tailHtml(ls);
    if (ls.k === 'whole') {
      const { est, slow } = estOf(ls);
      const said = est != null ? (slow ? 'slower than its last reply: the server is slow or busy (this step writes ' + ktok(ls.room) + ' tokens at most)' : 'about ' + ktok(est) + ' tokens so far, at its last reply’s ' + Math.round(ls.tps) + ' a second') : 'its size shows once it lands';
      return (ls.text ? tailHtml(ls) : '') + '<div class="est7">hearth sends a call <b>whole</b> once it is written: ' + esc(said) + '</div>';
    }
    if (ls.k === 'writing') return wordsHtml(ls.words);
    if (ls.k === 'read' || (ls.k === 'wait' && ls.verb[0] === 'Waiting in line')) return readBodyHtml(ls);
    if (ls.k === 'tool' && ls.cmd) return '<div class="code7"><div class="cmd7">' + esc(ls.cmd) + '</div></div>';
    return '';
  }
  // Under "Reading" and "Waiting in line": the steps to its first word (In line › Reading › Writing), why it reads more
  // than the step's new lines, where the time comes from, and past its usual time what you can do: Esc stops it, and on
  // hearth or a profile with a backup, "try another server" (bridge.mjs 'elsewhere', agent-model.mjs sendElsewhere).
  let liveL = null;
  function readBodyHtml(ls, warnLine = true) {
    const L = liveL ?? {}, inLine = ls.k === 'wait';
    const stages = [(inLine || L.wasQueued) ? ['In line', inLine ? 'now' : 'done'] : null, ['Reading', inLine ? '' : 'now'], ['Writing', '']].filter(Boolean);
    const strip = '<div class="stg7">' + stages.map(([n, c]) => '<span class="' + c + '">' + (c === 'done' ? '✓ ' : '') + n + '</span>').join('<span class="sep">›</span>') + '</div>';
    const why = L.readWhy ? 'It reads more than the new lines: ' + L.readWhy + '.' : !inLine && L.readAll && L.readTok > 8000 ? 'The whole conversation: the first step on this server since it opened.' : '';
    const from = !inLine && ls.est != null && ls.saved ? 'Time from this server’s reading speed last session.' : !inLine && ls.est == null ? 'No reading speed known for this server yet: it shows after this reply.' : '';
    const lines = [why, from].filter(Boolean).map((t) => '<div class="est7">' + esc(t) + '</div>').join('');
    const usual = ls.est != null ? ', usually about ' + Math.max(1, Math.round(ls.est)) + ' s' : '';
    const warn = warnLine && ls.over ? '<div class="warn7">⚠ Taking longer than usual: ' + esc(dur(now() - ls.since)) + esc(usual) + ' <span class="sep">·</span> <kbd>Esc</kbd> stops it'
      + (L.elsewhere ? ' <span class="sep">·</span> <button class="else7" data-else7="1">' + (L.elsewhere === 'backup' ? 'Send to the backup server' : 'Try another server') + '</button>' : '') + '</div>' : '';
    return strip + lines + warn;
  }
  window.tlLive = (L) => liveStepOf(L);
  // a step whole, as the app sent it for a row double-clicked (bridge.mjs 'step-full')
  window.tlWhole = (key, d) => { if (![...allOn].some((k) => (runKeys.get(k) ?? [k]).includes(key))) return; allGot.set(key, d || false); allSeq++; render(); };
  // a row back to its short version or closed: what came whole is let go (a whole file can be large)
  function dropAll(key) { allOn.delete(key); for (const k of runKeys.get(key) ?? [key]) allGot.delete(k); }
  function wantAll(key) {
    allOn.add(key); opened.add(key);
    for (const k of runKeys.get(key) ?? [key]) { allGot.delete(k); if (typeof send === 'function') send({ t: 'act', do: 'step-full', key: k }); }
  }
  // the working header's clock and numbers, four times a second (ui.html's tick), and back to the plain bar when it ends
  window.tlBarTick = () => {
    const el = document.querySelector('#items > .th8w.live8');
    if (!el || typeof window.liveBarHtml !== 'function') return;
    const h = window.liveBarHtml(Number(el.dataset.calls) || 0, el.dataset.plan === '1', el.dataset.rows === '1');
    if (h) { writeBar(el, h); window.fitBar8?.(el); } else render();
    // the step under way's time goes on with the bar's clock (a long command may send nothing for a while)
    for (const e of document.querySelectorAll('#items .cd7.bare .tm7[data-since], #items .hp7 .du[data-since], #items .hs9.now .du[data-since]')) { const v = dur(now() - Number(e.dataset.since)); if (e.textContent !== v) e.textContent = v; }
  };
  window.tlEst = estOf;
  window.tlHelpers = helpersOf;
  // the rows of a part: the model's line when the plan renamed it, each step (opened, what it holds under it), a web
  // search's sources, the step under way
  function linesOf(p, ls) {
    const out = [];
    if (p.line) out.push([p.key + '#said', sayHtml(p.key + '#said', p.line)]);
    const ds = p.keys.map((k) => [k, S.steps[k]]).filter(([, d]) => d && !appLine(d));
    for (let i = 0; i < ds.length;) {
      const [k, d] = ds[i];
      if (d.k === 'said') { out.push([k, sayHtml(k, d.text)]); i++; continue; }
      if (looks(d)) { let j = i; while (j < ds.length && looks(ds[j][1])) j++; out.push(lookHtml(ds.slice(i, j))); i = j; continue; }
      // the same file changed again and again, or the same failure: one row
      let j = i + 1;
      const same = (x) => (d.k === 'diff' && !failed(d) ? x.k === 'diff' && !failed(x) && !x.created && !d.created && x.path === d.path : failed(d) && failed(x) && x.label === d.label && (x.message || x.arg) === (d.message || d.arg));
      while (j < ds.length && same(ds[j][1])) j++;
      const run = ds.slice(i, j).map(([, x]) => x), [nm, ar] = ccOf(d);
      const sum = run.length > 1 && d.k === 'diff' ? { ...d, add: run.reduce((s, x) => s + x.add, 0), del: run.reduce((s, x) => s + x.del, 0), ms: run.reduce((s, x) => s + (x.ms ?? 0), 0), hunk: run.flatMap((x) => x.hunk ?? []) } : d;
      runKeys.set(k, ds.slice(i, j).map(([x]) => x));
      out.push([k, ccHtml(k, sum, nm, ar, run.length)]);
      if (d.k === 'websearch') {
        const all = opened.has(k + '#src'), n = (d.sources ?? []).length, show = all ? n : Math.min(n, 4);
        for (const [x, s] of (d.sources ?? []).slice(0, show).entries()) out.push([k + '#' + x, '<a class="src7" href="' + esc(s.url) + '" target="_blank" rel="noopener"><span class="fav">' + esc((host(s.url)[0] ?? '?').toUpperCase()) + '</span><span class="host">' + esc(host(s.url)) + '</span><span class="st">' + esc(s.title || s.url) + '</span><span class="age">' + esc(s.age ?? '') + '</span></a>']);
        if (n > 4) out.push([k + '#more', '<div class="srcmore" data-r7="' + esc(k + '#src') + '">' + (all ? 'Show fewer' : '+ ' + plural(n - 4, 'more source')) + '</div>']);
      }
      i = j;
    }
    if (ls) out.push(['live', cardHtml(ls)]);
    return out;
  }

  // ---- a part ----
  // Its head is the model's line for it or the to-do the plan moved on to, two lines at most while it is folded, whole
  // when open; on the right what the part came to (files changed, tests, failures) and its steps. A press folds or opens
  // it. A reply's last three parts are open at first, the ones before folded (foldsOf).
  const inlineCode = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>');
  // A part the model said nothing for has no head while it is open, as before. Folded, it shut to nothing: its rows were
  // there only while the pointer held it open (21 Dec 2026). Now its steps name it: "hearth · search_chats ×5 · 2 thoughts".
  // An MCP step by its server and its tool, as its row says them (25 Dec 2026): "hearth search chats ×5 · hearth source",
  // not "hearth ×6", which the server's name alone gave.
  function stepsLine(ds) {
    const by = new Map();
    for (const d of ds) { const t = d.k !== 'think' && isMcp(d) ? mcpOf(d.label) : null, nm = d.k === 'think' ? 'thought' : t ? t.server + ' ' + t.tool : ccOf(d)[0]; by.set(nm, (by.get(nm) ?? 0) + 1); }
    const th = by.get('thought');
    by.delete('thought');
    return [...[...by].map(([nm, c]) => nm + (c > 1 ? ' ×' + c : '')), th ? plural(th, 'thought') : ''].filter(Boolean).join(' · ');
  }
  function partHead(p, n, live, turn, closed) {
    const ds = p.keys.map((k) => S.steps[k]).filter((d) => d && !appLine(d)), acts = ds.filter(isCall);
    const own = !p.title || (!p.said && !p.plan);
    if (own && (live || !ds.length || !(closed || unshut.has(p.key)))) return '<div class="hd7 none"></div>';
    const text = own ? stepsLine(ds) : closed ? p.title : p.full ?? p.title;
    const title = '<span class="cv">▶</span><span class="ti' + (own || p.plan ? ' plan' : '') + '">' + inlineCode(text) + '</span>';
    if (live) return '<div class="hd7" data-o7="' + esc(p.key) + '">' + title + '</div>';
    const files = {}; for (const d of acts) if (d.k === 'diff') { const f = files[base(d.path)] ??= { a: 0, r: 0 }; f.a += d.add; f.r += d.del; }
    const names = Object.keys(files), test = acts.filter((d) => d.tests).pop(), fails = acts.filter(failed).length;
    // how long its steps took, and how many looked and found nothing (21 Dec 2026)
    const took = ds.reduce((s, d) => s + (d.ms ?? 0), 0), none = acts.filter((d) => !failed(d) && ((d.k === 'search' && !d.count) || d.found === 0)).length;
    const sum = [names.length ? '<span class="ed"><span class="fn">' + esc(names.length === 1 ? names[0] : names.length + ' files') + '</span> <span class="add">+' + names.reduce((s, x) => s + files[x].a, 0) + '</span> <span class="del">−' + names.reduce((s, x) => s + files[x].r, 0) + '</span></span>' : '', test ? (test.tests.failed ? '<span class="bad">✗ ' + test.tests.failed + ' failed</span>' : '<span class="ok">✓ ' + test.tests.passed + ' passed</span>') : '', fails ? '<span class="bad">✗ ' + fails + '</span>' : '', acts.length ? '<span>' + plural(acts.length, 'step') + '</span>' : '', took >= 100 ? '<span class="tk7">' + dur(took) + '</span>' : '', none ? '<span class="tk7">' + none + ' found nothing</span>' : ''].filter(Boolean).join('<span class="sep">·</span>');
    return '<div class="hd7" data-o7="' + esc(p.key) + '">' + title + '<span class="oc">' + sum + '</span></div>';
  }
  // the to-dos under the spinner line, in two rows: what is done as a count, the one under way, the next two and how
  // many more
  function planOf(turn) {
    const last = turn.steps.filter((d) => d.k === 'todos').pop(), items = last?.items ?? [];
    if (!items.length) return '';
    const done = items.filter((t) => t.done).length, i = items.findIndex((t) => !t.done);
    if (i < 0) return '<div class="plan7"><div><span class="k">⎿</span><span class="done">☒ ' + plural(done, 'to-do') + ' done</span></div></div>';
    const next = items.slice(i + 1).filter((t) => !t.done), more = next.length - 2;
    return '<div class="plan7"><div><span class="k">⎿</span>' + (done ? '<span class="done">☒ ' + done + ' done</span><span class="sep">·</span>' : '') + '<span class="now">☐ ' + esc(cut(items[i].text, 80)) + '</span></div>'
      + (next.length ? '<div><span class="k"></span>' + next.slice(0, 2).map((t) => '<span>☐ ' + esc(cut(t.text, 48)) + '</span>').join('<span class="sep">·</span>') + (more > 0 ? '<span class="sep">· +' + more + ' more</span>' : '') + '</div>' : '') + '</div>';
  }

  // ---- kept elements ----
  const COPY = '<button class="cp7" data-copy7 title="Copy"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5.5" y="5.5" width="8.5" height="8.5" rx="2"/><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/></svg></button>';
  // Copy in the top corner of a code block, a command's output, a change and an opened thought, inside its box
  function addCopy(root) {
    for (const el of root.querySelectorAll('pre, .dt .out, .dt .diff, .dt .prose.md')) {
      if (el.parentElement?.classList.contains('cpw')) continue;
      const w = document.createElement('div'); w.className = 'cpw'; el.replaceWith(w); w.append(el); w.insertAdjacentHTML('beforeend', COPY);
    }
  }
  function write(el, html) { const h = hash(html); if (el.dataset.h !== h) { el.innerHTML = html; el.dataset.h = h; addCopy(el); } }
  // the working header: its digits changed in place (ui.html morph8), so nothing in it moves or starts again
  function writeBar(el, html) { const h = hash(html); if (el.dataset.h !== h) { if (window.morph8) window.morph8(el, html); else el.innerHTML = html; el.dataset.h = h; } }
  // A step's whole name (25 Dec 2026, the owner, on an MCP tool's row cut to "hearth · h…": "i do not want this to be cut
  // off"): the name column is as wide as the part's longest name (76 px at least: steps.css --nmw), the same in each of its
  // rows so their words still start on one edge; each list of a helper's steps fits its own. Measured from the words in
  // each name's own type, so no layout is read; set only when the names changed.
  let nmPen = null;
  function namesWide(ns) {
    let w = 0;
    for (const n of ns) {
      const t = n.textContent, cs = t && getComputedStyle(n);
      if (!t) continue;
      if (!cs.fontSize) return -1; // not styled yet: measured on the next draw
      nmPen ??= document.createElement('canvas').getContext('2d');
      nmPen.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      w = Math.max(w, nmPen.measureText(t).width);
    }
    return w;
  }
  // true once every list in it is fitted; false (tried again at the next draw) while it is not in the page or not styled yet
  function fitNames(el) {
    if (!el.isConnected) return false;
    // not the step under way's verb (hearth's staff and phone chat draw it as a row, in a column of its own): "Writing its
    // next step…" widened every row of the part while it ran, and they went back when it ended (25 Dec 2026)
    for (const [box, sel] of [[el, '.l7:not(.live) > .nm'], ...[...el.querySelectorAll('.hl9s')].map((sc) => [sc, '.hs9 > .nm'])]) {
      const ns = [...box.querySelectorAll(sel)], key = hash(ns.map((n) => n.textContent).join('\n'));
      if (box.dataset.nm7 === key) continue;
      const w = namesWide(ns);
      if (w < 0) return false;
      box.dataset.nm7 = key;
      if (w) box.style.setProperty('--nmw', Math.ceil(w) + 2 + 'px'); else box.style.removeProperty('--nmw');
    }
    return true;
  }
  const made = (cls, key, quiet) => { const el = document.createElement('div'); el.className = cls + (quiet ? '' : ' enter7'); el.dataset.k = key; return el; };
  function place(box, el, prev) { if ((prev ? prev.nextSibling : box.firstChild) !== el) box.insertBefore(el, prev ? prev.nextSibling : box.firstChild); return el; }
  function partInto(el, p, n, t0, live, turn, quiet, closed) {
    // a finished part that nothing changed in is left as it is
    const sig = live ? null : [p.key, p.keys.length, n, t0, closed, [...opened].join(','), [...allOn].join(','), allSeq, p.keys.filter((k) => !S.steps[k]).length].join('|');
    if (sig && el.dataset.sig === sig) return;
    el.dataset.sig = sig ?? '';
    if (!el.firstChild) el.innerHTML = '<div class="hd7w"></div><div class="fold7"><div class="in7"><div class="tl7"></div><div class="live7"><div class="li7"></div></div></div></div>';
    el.classList.add('ch7');
    el.classList.toggle('live', Boolean(live));
    el.classList.toggle('shut', Boolean(closed));
    write(el.querySelector('.hd7w'), partHead(p, n, live, turn, closed));
    if (live) write(el.querySelector('.li7'), ''); // the to-do under way is the strip's, at the chat box (ui.html)
    const tl = el.querySelector('.tl7'), have = new Map([...tl.children].map((x) => [x.dataset.k, x]));
    let prev = null;
    for (const [k, html] of linesOf(p, live)) {
      const x = have.get(k) ?? made('s7', k, quiet);
      if (html && typeof html === 'object') { prev = place(tl, x, prev); helpersInto(x, html.helpers); }
      else { write(x, html); prev = place(tl, x, prev); }
      have.delete(k);
    }
    for (const x of have.values()) x.remove();
    logsIn(tl);
    el.nm7 = true; // its names are fitted once it is in the page (draw)
  }
  // a message: an answer that pastes a whole file folds to its first lines; the end line counts tool calls
  function itemOf(v) {
    if (v.t === 'text') {
      const block = Math.max(0, ...[...String(v.text).matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1].split('\n').length));
      if (block >= 25) { const open = unfolded.has(v.key), n = String(v.text).split('\n').length; return '<div class="reply reply7' + (open ? ' open' : '') + '"><div class="rb">' + md(v.text) + '</div><button class="more7" data-fold7="' + esc(v.key) + '">' + (open ? 'Show less' : 'Show all · ' + plural(n, 'line')) + '</button></div>'; }
    }
    if (v.t === 'done' && v.calls != null) return itemHtml({ ...v, steps: 0 }, null, null).replace(/<\/div>$/, ' · ' + plural(v.calls, 'step') + '</div>');
    return itemHtml(v, null, null);
  }
  // The Second opinion's findings under the answer (28 Dec 2026, the owner's pick "Note only"): never sent on their own.
  // Check these, on the last reply only, sends them to the model (bridge.mjs review-send), as ctrl+r then enter does.
  function reviewCardHtml(v, open) {
    const r = v.review, n = r.findings.length;
    return '<div class="rv7"><div class="rv7h"><span class="mk">!</span>Second opinion · ' + esc(r.model) + ' found ' + plural(n, 'thing') + (r.secs ? ' (' + r.secs + ' s)' : '') + ' <span class="sep">·</span> <span class="dim">it can be wrong</span></div>'
      + '<ul>' + r.findings.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul>'
      + (open ? '<div class="rv7b"><button class="else7" data-review7="1">Check these</button><span class="dim">the model checks each one and fixes what is real · ctrl+r</span></div>' : '') + '</div>';
  }

  // ---- the conversation ----
  // A reply is one box (14 Dec 2026, the owner's pick "1 · Steps box, answer under it"): its bar (tool calls, time, Open
  // all · Close all), its parts, the app's checks and the model's words between them, and its foot (what it made, when it
  // was done, what it cost, the app's own lines as one count); the answer under the box, open, on the box's inner edge.
  // The elements stay flat in #items (each kept and only rewritten when it changed); the box is drawn by classes: bx on
  // every member, bx-top on the first and bx-end on the last. A reply still working keeps every word inside its box; the
  // last words go under it once it has ended.
  let drawnOnce = false;
  const appsOpen = new Set();
  // A reply's box folds to its bar and foot 3 s after it ended well (15 Dec 2026, the owner: "when its done writing and
  // all, close it after 3 seconds, so it doesnt stay open"). One that ended in an error or a stop stays open; so does one
  // with a part or a step opened by hand while it worked; a chat opened again shows its replies folded at once (they
  // ended long ago). Open all opens it for good; Close all folds it again.
  const FOLD_MS = 3000;
  const boxShut = new Set(), boxKept = new Set(), boxOpen = new Set(), byHand = new Set();
  let foldTimer = null;
  // a step of the part, or a row of several of them (its key 'g:' and the first one's), or a line under it ('#')
  const partHas = (p, h) => { const x = h.replace(/^g:/, ''); return p.keys.some((k) => x === k || x.startsWith(k + '#')); };
  const touchedBy = (t) => t.blocks.some((b) => b.part && (byHand.has(b.part.key) || [...byHand].some((h) => partHas(b.part, h))));
  function foldOf(t) {
    const key = t.done?.key;
    if (!key || boxKept.has(key)) return false;
    if (boxShut.has(key)) return true;
    if ((t.done.reason && t.done.reason !== 'done') || touchedBy(t)) { boxKept.add(key); return false; }
    const left = FOLD_MS - (now() - (t.done.at || 0));
    // while you read further up, or a row you opened, it waits: it folds when you are back at the newest (21 Dec 2026)
    if (left <= 0) { if (!stay.on && boxOpen.has(key)) return false; boxShut.add(key); return true; }
    boxOpen.add(key);
    clearTimeout(foldTimer);
    foldTimer = setTimeout(() => render(), left + 20);
    return false;
  }
  // a part folded: by a click; else the reply's parts before its last three are, until opened, and not with a row open in it
  const foldsOf = (p, older) => (older && !unshut.has(p.key) && !rowOpen(p)) || dueOf(p);
  // A finished part rolls up by itself 10 s after the window first drew it finished (16 Dec 2026, the owner: "after each
  // row is built and written, close it after 10 seconds automatically, so it doesnt say open", then their pick "1 · Roll
  // up" in ~/notes/hearth-code step parts close after 10s/). Not one opened or folded by hand, nor one with a
  // step opened by hand. The part under way stays open. The pointer has no say (21 Dec 2026, the owner: "remove the hover
  // over the row to open it"): one under it used to stay open and shut as it left. Nothing folds by itself while you read
  // further up, or a row you opened (draw).
  const PART_MS = 10000;
  const doneSeen = new Map();
  let partTimer = null, partAt = Infinity;
  function wakeIn(ms) {
    const at = now() + ms;
    if (partTimer && partAt <= at) return;
    clearTimeout(partTimer);
    partAt = at;
    partTimer = setTimeout(() => { partTimer = null; partAt = Infinity; render(); }, ms + 20);
  }
  const rowOpen = (p) => [...opened].some((h) => partHas(p, h));
  const keptByHand = (p) => unshut.has(p.key) || byHand.has(p.key) || rowOpen(p) || [...byHand].some((h) => partHas(p, h));
  function dueOf(p) {
    if (keptByHand(p)) return false;
    if (!doneSeen.has(p.key)) doneSeen.set(p.key, now());
    const left = PART_MS - (now() - doneSeen.get(p.key));
    if (left > 0) { wakeIn(left); return false; }
    return true;
  }
  // under a tenth of a second the header says "<0.1 s" like its rows, never "0.0 s" (23 Dec 2026, on hearth's phone chat)
  const footSecs = (s) => (s >= 0 && s < 0.1 ? '<0.1 s' : typeof fmtSecs === 'function' ? fmtSecs(s) : dur(s * 1000));
  function footHtml(t) {
    const d = t.done, bits = [];
    if (t.made?.files?.length) bits.push('<span>Made</span>' + t.made.files.map((f) => '<span class="f">' + esc(f.name) + '</span>').join(''));
    if (d && d.reason && d.reason !== 'done') bits.push('<span class="warn">' + esc(d.text || 'Stopped (' + d.reason + ')') + (d.left ? ' · ' + plural(d.left, 'layout problem') + ' left' : '') + '</span>');
    if (d?.at) bits.push('<span>done ' + esc(clock(d.at)) + '</span>');
    if (d?.usd > 0) bits.push('<span>' + esc(money(d.usd)) + '</span>');
    if (d?.reread) bits.push('<span>' + esc(d.reread) + '</span>');
    if (t.apps.length) bits.push('<button class="lk8" data-apps7="' + t.i + '">' + plural(t.apps.length, 'app note') + (appsOpen.has(t.i) ? ' ▾' : ' ▸') + '</button>');
    return '<div class="bf7">' + bits.join('<span class="sep">·</span>') + '</div>'
      + (appsOpen.has(t.i) ? '<div class="apps7">' + t.apps.map((a) => '<div><span class="k">·</span><span>' + esc(a) + '</span></div>').join('') + '</div>' : '');
  }
  // list: the printed items; st: the state (its held part, the live state); box: #items
  function draw(list, st, box) {
    carryOpen();
    const working = st?.live?.phase === 'working';
    if (!working) tailAll = false; // the working card's "all of it" lasts while it works (the app stops sending it whole then too)
    const held = working ? st.held : null;
    const blocks = [];
    for (const v of list) {
      if (v.t === 'taskend') continue;
      if (v.t === 'taskrun' && v.parts) { for (const p of v.parts) blocks.push({ part: p }); continue; }
      // a check or a thought after the reply's steps: a step of a part of its own, joined to the one before it
      if (v.t === 'step') {
        S.steps[v.key] ??= v.step;
        const last = blocks.at(-1);
        if (last?.part?.loose) { last.part.keys.push(v.key); continue; }
        blocks.push({ part: { key: 'p:' + v.key, title: '', said: false, keys: [v.key], loose: true } });
        continue;
      }
      blocks.push({ item: v });
    }
    let ls = null, hp = null;
    if (working) {
      ls = liveStepOf(st.live);
      liveL = st.live;
      hp = helpersOf(st.live);
      if (held?.t === 'live' && held.parts) { let live = false; for (const p of held.parts) { blocks.push({ part: p, live: Boolean(p.now) }); live ||= Boolean(p.now); } if (!live) blocks.push({ part: { key: 'p:live', title: held.line ?? '', said: Boolean(held.line), keys: [] }, live: true }); }
      else if (held) blocks.push({ old: true });
      else blocks.push({ part: { key: 'p:live', title: '', said: false, keys: [] }, live: true });
    }
    // the turns: each part numbered within its turn, its times from the turn's start, the turn's own counts
    let turn = null, lastUser = -1;
    const prevs = new Map();
    blocks.forEach((b, i) => { if (b.item?.t === 'user') lastUser = i; });
    const turns = [];
    blocks.forEach((b, i) => {
      if (b.item?.t === 'user' || !turn) { turn = { n: 0, start: null, steps: [], think: 0, parts: 0, apps: [], i: turns.length, blocks: [] }; turns.push(turn); }
      b.turn = turn;
      turn.blocks.push(b);
      if (b.part) {
        b.n = ++turn.n; turn.parts++;
        for (const k of b.part.keys) { const d = S.steps[k]; if (!d) continue; turn.steps.push(d); if (d.k === 'todos') { if (turn.plan) prevs.set(d, turn.plan); turn.plan = d.items ?? []; } if (appLine(d)) turn.apps.push(d.k === 'machine' ? 'Read ' + plural((d.notes ?? []).length, 'note') + ' for the model' + (d.design?.length ? ' and ' + plural(d.design.length, 'design card') : '') : d.text); if (d.k === 'think') turn.think += d.tokens ?? 0; turn.start ??= d.at ?? null; }
      }
      // a turn that ended started where its end line says (so its times read as they did while it worked)
      if (b.item?.t === 'done' && b.item.at > 0 && b.item.secs != null) { turn.start = b.item.at - b.item.secs * 1000; turn.secs = b.item.secs; }
      if (working && i > lastUser) turn.start = st.live.turnStart ?? turn.start;
    });
    todoPrev = prevs;
    // each turn: its box (when it has steps), what goes in it, and the answer under it
    const ordered = [];
    for (const t of turns) {
      const live = working && t.i === turns.length - 1;
      t.boxed = t.parts > 0 || t.blocks.some((b) => b.old);
      const texts = t.blocks.filter((b) => b.item?.t === 'text');
      const answer = t.boxed && !live ? texts.at(-1) : null;
      const older = t.blocks.filter((b) => b.part && !b.live).length - 3;
      let seen = 0;
      const inBox = [], after = [];
      for (const b of t.blocks) {
        if (b.part) { if (!b.live) b.older = seen++ < older; inBox.push(b); continue; }
        const v = b.item;
        if (!v) { inBox.push(b); continue; }
        if (v.t === 'user') { ordered.push(b); continue; }
        // a page's own card (host.js: hearth's Changes, Retry, an OK to give…) goes after the answer, never in the box
        if (v.t === 'slot') { after.push(b); continue; }
        // the Second opinion's findings: under the answer, never in the box (28 Dec 2026); Check these on the last reply only
        if (v.t === 'note' && v.review) { b.reviewOpen = t.i === turns.length - 1; if (!live) { after.push(b); continue; } }
        if (!t.boxed) { after.push(b); continue; }
        if (v.t === 'done') { t.done = v; t.calls = v.calls; continue; }
        if (v.t === 'made') { t.made = v; continue; }
        if (v.t === 'note' && (v.tone ?? 'dim') === 'dim') { t.apps.push(v.text); continue; }
        if (b === answer) { after.push(b); continue; }
        inBox.push(b);
      }
      if (t.boxed) {
        const folded = !live && foldOf(t), members = folded ? [] : inBox.map((b) => ((b.inBox = true), b));
        // The reply under way: its working bar is the box's last line, under what it writes now, as Claude Code's is
        // (23 Dec 2026, the owner: "can we move this part … to the bottom instead? as it writes?"), and the box keeps
        // its top line, the header it has when done ("fix the top portion and make it look like the top"): when the
        // reply ends the bar goes and the foot takes the bottom; the top stays. A question open: the header alone, as before.
        // Before its first step the bar is one line with no box (ui.html liveBarHtml), so no header over it.
        if (live && typeof window.liveBarHtml === 'function' && !st?.perm) {
          const bare = !hp && !t.steps.some((d) => isCall(d) || d.k === 'opening');
          ordered.push(...(bare ? [] : [{ bar: t, inBox: true, over: true }]), ...members, { bar: t, inBox: true, low: true });
        } else ordered.push({ bar: t, inBox: true }, ...members);
        if (!live) ordered.push({ foot: t, inBox: true });
      }
      ordered.push(...after);
    }
    // the box's ends: the first and last of each run of members
    ordered.forEach((b, i) => { b.top = b.inBox && !ordered[i - 1]?.inBox; b.end = b.inBox && !ordered[i + 1]?.inBox; });
    // the reply under way: its tool calls so far and the last one, for the words while it waits (quietOf)
    { const tw = working ? turns.at(-1) : null, cs = tw ? tw.steps.filter(isCall) : []; turnCalls = cs.length; lastCall = cs.at(-1) ?? null; }
    const have = new Map([...box.children].map((el) => [el.dataset.k, el]));
    const fresh = !drawnOnce || ordered.filter((b) => !have.has(b.part ? b.part.key : b.item ? 'i:' + b.item.key : 'old')).length > 6;
    drawnOnce = true;
    let prev = null;
    for (const b of ordered) {
      let el;
      if (b.part) {
        const key = b.part.key;
        el = have.get(key);
        // the part under way keeps its box when its first step comes and its key becomes that step's
        if (!el && b.live) el = have.get('p:live') ?? [...have.values()].find((x) => x.classList.contains('live'));
        el ??= made('', key, fresh);
        have.delete(el.dataset.k);
        el.dataset.k = key;
        // by itself it folds only while the conversation follows; one folded already stays so
        const closed = !b.live && (shut.has(key) || (foldsOf(b.part, b.older) && (stay.on || !el.firstChild || el.classList.contains('shut'))));
        partInto(el, b.part, b.n, b.turn.start, b.live ? ls : null, b.turn, fresh, closed);
      } else if (b.bar) {
        // the box's top line is 'th:', the working bar under way at its bottom 'tl:' (draw's order above)
        const key = (b.low ? 'tl:' : 'th:') + b.bar.i, t = b.bar, given = t.steps.filter((d) => d.k === 'opening').length, calls = t.calls != null ? Math.max(0, t.calls - given) : t.steps.filter(isCall).length; // (the app counts its own read too)
        const secs = t.secs != null ? t.secs : t.start ? (now() - t.start) / 1000 : null;
        el = have.get(key) ?? made('th8w', key, fresh);
        have.delete(key);
        el.dataset.turn = t.done?.key ?? '';
        // the reply under way: its helpers' steps too, while they work (its own count takes a helper in once it has ended)
        // (over: the top line while the bar works at the bottom: its count, never blank, and no second clock)
        const helping = hp && t.i === turns.length - 1 && !b.over ? '<span>·</span><span>' + plural(hp.n, 'helper') + ' at work</span>' : '';
        // the reply under way: its working header, when the page draws one (ui.html liveBarHtml); else the bar as it was
        // (planned: this request made its own to-do list, so the header's list is this request's; 20 Dec 2026)
        const lb = b.low ? window.liveBarHtml(calls, Boolean(t.plan), given > 0) : null;
        el.classList.toggle('live8', Boolean(lb));
        el.dataset.calls = calls;
        el.dataset.plan = t.plan ? '1' : '';
        el.dataset.rows = given ? '1' : '';
        // the header is the line under way now: a press on it shows or hides what streams, as the verb's own line did
        // (27 Oct 2026, "7 · Smooth"), kept for the next reply too
        if (lb) { el.dataset.tail7 = '1'; el.title = tailOpen ? 'Press to hide what it writes' : 'What it writes is hidden: press to show it'; }
        else if (el.dataset.tail7) { delete el.dataset.tail7; el.removeAttribute('title'); }
        if (lb) { writeBar(el, lb); window.fitBar8?.(el); }
        else write(el, '<div class="th8">' + (calls || helping || b.over ? '<span><b>' + calls + '</b> step' + (calls === 1 ? '' : 's') + '</span>' + helping : '') + (secs != null && !b.over ? (calls || helping ? '<span>·</span>' : '') + '<span class="v">' + (t.secs != null ? footSecs(secs) : mmss(secs * 1000)) + '</span>' : '') + '<span class="sp"></span><button class="lk8" data-all7="open">Open all</button><span>·</span><button class="lk8" data-all7="close">Close all</button></div>');
      } else if (b.foot) {
        const key = 'bf:' + b.foot.i;
        el = have.get(key) ?? made('bf7w', key, fresh);
        have.delete(key);
        write(el, footHtml(b.foot));
      } else if (b.item) {
        const key = 'i:' + b.item.key;
        el = have.get(key) ?? made('it7', key, fresh);
        have.delete(key);
        write(el, b.item.t === 'note' && b.item.review ? reviewCardHtml(b.item, b.reviewOpen) : itemOf(b.item));
      } else {
        el = have.get('old') ?? made('it7', 'old', true);
        have.delete('old');
        write(el, liveHtml(st.live, held));
      }
      el.classList.toggle('bx', Boolean(b.inBox));
      el.classList.toggle('bx-top', Boolean(b.top));
      el.classList.toggle('bx-end', Boolean(b.end));
      prev = place(box, el, prev);
      if (el.nm7 && fitNames(el)) el.nm7 = false;
    }
    for (const el of have.values()) el.remove();
    if (carried) {
      const row = [...box.querySelectorAll('[data-r7]')].find((r) => r.dataset.r7 === carried.key)?.closest('.s7');
      if (row && !stay.on) stay.anchor = { el: row, y: carried.y };
      carried = null;
    }
  }
  window.tlDraw = draw;

  // While it works the times move: the conversation is drawn again five times a second (only what changed is written).
  setInterval(() => {
    if (S.last?.live?.phase !== 'working' || typeof frame === 'undefined' || frame !== 'main') return;
    look();
    draw(S.order.map((k) => S.items[k]).filter(Boolean), S.last, document.getElementById('items'));
    keep();
  }, 200);

  // A click opens a step, a part, a long answer or the app's notes, and the next one closes it; one on the working header
  // shows or hides what streams. What was pressed is kept from the press to the release, since the part under way is drawn
  // again five times a second in between; a drag, to highlight a row's words, opens nothing (21 Dec 2026: it did).
  const PRESS = '[data-r7],[data-o7],[data-fold7],[data-tail7],[data-apps7],[data-all7]';
  let press = null, lastUp = null;
  document.addEventListener('pointerdown', (e) => {
    press = null;
    if (e.button !== 0 || e.ctrlKey) return;
    if (e.target.closest('[data-else7]')) { e.preventDefault(); if (typeof send === 'function') send({ t: 'act', do: 'elsewhere' }); return; }
    if (e.target.closest('[data-review7]')) { e.preventDefault(); if (typeof send === 'function') send({ t: 'act', do: 'review-send' }); return; }
    // the line under a row (⎿) is the row's too
    const el = e.target.closest(PRESS) ?? e.target.closest('.s7 > .sub7')?.parentElement.querySelector('[data-r7]');
    if (el) press = { el, x: e.clientX, y: e.clientY, data: { ...el.dataset }, box: el.closest('.s7, .hd7w, [data-k]'), part: el.closest('.ch7'), bar: el.closest('[data-turn]') };
  });
  // how many presses in a row this one is (2: a double-click), as the Mac counts them; it comes with the mouse's own press
  document.addEventListener('mousedown', (e) => { if (press) press.n = e.detail; });
  document.addEventListener('pointercancel', () => { press = null; });
  document.addEventListener('pointerup', (e) => {
    const p = press;
    press = null;
    if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 4) return;
    const flip = (set, k) => (set.has(k) ? set.delete(k) : set.add(k));
    const { r7, o7, fold7, apps7, all7, tail7 } = p.data;
    if (all7) {
      const turn = p.bar?.dataset.turn, open = all7 === 'open';
      turned('all:' + (p.bar?.dataset.k ?? ''), p.bar ?? p.box, open, () => {
        if (turn) { if (open) { boxShut.delete(turn); boxKept.add(turn); } else { boxKept.delete(turn); boxShut.add(turn); } }
        if (!open) stay.rows.clear();
        if (turn && !open) return;
        if (turn) render();
        allRows(p.bar ?? p.el, open);
      });
    } else if (r7) {
      // the second press of a double-click (its count, at the Mac's own double-click speed, comes with the press): what
      // the first press did is undone by wholeOf's choice; else one press opens or closes, as before
      if (p.n >= 2 && lastUp?.key === r7) { const was = lastUp.was; lastUp = null; wholeOf(r7, p.el, p.box, was); }
      else {
        lastUp = { key: r7, was: opened.has(r7) && allOn.has(r7) ? 'whole' : opened.has(r7) ? 'short' : 'shut' };
        byHand.add(r7); turned(r7, p.box, !opened.has(r7), () => { flip(opened, r7); if (!opened.has(r7)) dropAll(r7); });
      }
    }
    else if (o7) {
      const opening = Boolean(p.part?.classList.contains('shut'));
      byHand.add(o7);
      // the rows opened inside it go out of sight with it
      if (!opening) for (const r of p.part?.querySelectorAll('[data-r7]') ?? []) stay.rows.delete(r.dataset.r7);
      turned(o7, p.box, opening, () => { if (opening) { shut.delete(o7); unshut.add(o7); } else { shut.add(o7); unshut.delete(o7); } });
    } else if (fold7) turned('fold:' + fold7, p.box, !unfolded.has(fold7), () => flip(unfolded, fold7));
    else if (apps7) { const i = Number(apps7); turned('apps:' + i, p.box, !appsOpen.has(i), () => flip(appsOpen, i)); }
    else if (tail7) {
      // a double-click on the working card: all it has written so far, not its last lines (the app sends it whole while
      // this is on, bridge.mjs liveAll); again, back to its last lines
      if (p.n >= 2 && lastUp?.key === '#tail') { lastUp = null; tailOpen = true; tailAll = !tailAll; if (typeof send === 'function') send({ t: 'act', do: 'live-all', on: tailAll }); }
      else { lastUp = { key: '#tail' }; tailOpen = !tailOpen; }
      try { localStorage.setItem('think-open', tailOpen ? '1' : '0'); } catch {}
      render();
    }
  });
  // A double-click on a row (28 Dec 2026, the owner: "ensure i can double click and see everything in that row"). Its two
  // presses opened and closed it (or closed and opened it), so it stands as it was (was); now a row opens on ALL of it
  // (detBox), a group with all of its steps; a row that was shown whole closes; a line of words opens.
  function wholeOf(r7, el, box, was) {
    window.getSelection?.()?.removeAllRanges?.(); // a double-click also selects a word: not wanted here
    byHand.add(r7);
    if (was === 'whole') return turned(r7, box, false, () => { opened.delete(r7); dropAll(r7); });
    const grp = el.classList.contains('grp');
    if (!grp && !el.matches('.l7:not(.say):not(.hp7), .gl7')) return turned(r7, box, true, () => opened.add(r7));
    turned(r7, box, true, () => {
      if (!grp) return wantAll(r7);
      allOn.add(r7); opened.add(r7); render();
      const row = [...document.querySelectorAll('.l7.grp[data-r7]')].find((x) => x.dataset.r7 === r7);
      for (const g of row?.parentElement?.querySelectorAll('.grp7 .gl7[data-r7]') ?? []) wantAll(g.dataset.r7);
    });
  }
  // Open all or Close all: every line of that reply's steps (its parts, up to the next reply), groups and their lines too:
  // a group opened shows lines of its own, so it is gone over again until nothing new opens.
  function allRows(btn, open) {
    const bar = btn.closest('[data-k]');
    const keysUnder = () => { const ks = [], parts = []; for (let el = bar?.nextElementSibling; el && !el.dataset.k?.startsWith('th:') && !el.querySelector('.you'); el = el.nextElementSibling) { for (const r of el.querySelectorAll('[data-r7]')) if (!r.dataset.r7.endsWith('#src')) ks.push(r.dataset.r7); for (const h of el.querySelectorAll('[data-o7]')) parts.push(h.dataset.o7); } return { ks, parts }; };
    for (let round = 0; round < 3; round++) {
      const { ks, parts } = keysUnder();
      const before = opened.size;
      for (const k of ks) { if (open) opened.add(k); else { opened.delete(k); dropAll(k); } }
      for (const k of parts) if (open) { shut.delete(k); unshut.add(k); } else { shut.add(k); unshut.delete(k); }
      // the bar stays where it was pressed (turned; 14 Dec 2026)
      render();
      if (!open || opened.size === before) break;
    }
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy7]');
    if (!b) return;
    const host = b.parentElement, el = host.firstElementChild;
    const text = el.matches('.diff') ? [...el.children].map((r) => (r.classList.contains('add') ? '+' : r.classList.contains('del') ? '-' : ' ') + (r.querySelector('.t')?.textContent ?? '')).join('\n') : String(el.innerText ?? el.textContent).replace(/\n{3,}/g, '\n\n').trim();
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;opacity:0'; document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch {} ta.remove();
    }
    b.classList.toggle('done', ok); b.classList.toggle('fail', !ok);
    clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('done', 'fail'), 1600);
  });
})();
