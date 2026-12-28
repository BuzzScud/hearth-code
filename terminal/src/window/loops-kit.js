// The Loops page's kit (21 Dec 2026, the owner: "make it seem like a actual loop page", their pick the bento board): its icons, its
// words for days and times, a loop as the page sees it, and the ring. The page itself is loops.js and loops-plan.js.
// The ring is one lap from run to run. Waiting: it fills with the time to the next run. Running: with how long this run has taken
// beside how long its runs take (never which step it is on: the app does not know that). Needs you: amber. Paused: dashed. Done:
// green. Round the big one stand the loop's own steps. Reading days and times out of words, and the next time of a loop on set
// days, are the app's own (window.LoopWhen: app/loop-when.mjs, put in the page by server.mjs), so the page and /loop never differ.
window.LK = (() => {
  const W = window.LoopWhen, MIN = 6e4, HR = 36e5, DAY = 864e5;
  const now = () => Date.now();
  const pad = (n) => String(n).padStart(2, '0'), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), cap = (s) => s.charAt(0).toUpperCase() + s.slice(1), many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const P = {
    test: '<path d="M6.5 2.5h3M7 2.5v4L3.8 12a1 1 0 0 0 .9 1.5h6.6a1 1 0 0 0 .9-1.5L9 6.5v-4M5.3 9.5h5.4"/>', debug: '<path d="M6 5.5V4a2 2 0 0 1 4 0v1.5M4.5 6.5h7v3a3.5 3.5 0 0 1-7 0zM2.5 8h2M11.5 8h2M3 12l1.8-1M13 12l-1.8-1M8 7.5v5"/>',
    web: '<circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11M8 2.5c1.8 1.8 1.8 9.2 0 11M8 2.5c-1.8 1.8-1.8 9.2 0 11"/>', task: '<path d="M5.5 4.5h7M5.5 8h7M5.5 11.5h7M2.8 4.5l.6.6 1.1-1.2M2.8 8l.6.6 1.1-1.2M2.8 11.5l.6.6 1.1-1.2"/>',
    pr: '<circle cx="4.5" cy="4" r="1.5"/><circle cx="4.5" cy="12" r="1.5"/><circle cx="11.5" cy="12" r="1.5"/><path d="M4.5 5.5v5M11.5 10.5V6.5a2 2 0 0 0-2-2H7.5M9 2.8 7.3 4.5 9 6.2"/>', factory: '<path d="M2 13.5V7l3.5 2.2V7L9 9.2V4.5h2.2l.8-2h1.5v11z"/><path d="M5 11.5h1M8 11.5h1M11 11.5h1"/>',
    plus: '<path d="M8 3.5v9M3.5 8h9"/>', skip: '<path d="M4 4.5 7.5 8 4 11.5M8.5 4.5 12 8l-3.5 3.5"/>', to: '<path d="M6.5 4.5 10 8l-3.5 3.5"/>', left: '<path d="M9.5 4.5 6 8l3.5 3.5"/>', pause: '<path d="M5.8 4v8M10.2 4v8"/>', play: '<path d="M5.5 3.8 12 8l-6.5 4.2z"/>', x: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>', ok: '<path d="M3.5 8.5 6.5 11.5 12.5 5"/>',
  };
  const icon = (k, s = 15) => svg(P[k] ?? P.task, s);

  // ---- days and times, said short -------------------------------------------------------------------------------------
  const DN = W.SHORT, DL = W.LONG, dow = W.dayIndex, onDay = W.onDay;
  const day0 = (t) => new Date(t).setHours(0, 0, 0, 0);
  const clock = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const shortT = (t) => clock(t).replace(':00', ''), hm12 = (hm) => clock(onDay(now(), 0, hm));
  const isoDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const daysOff = (t) => Math.round((day0(t) - day0(now())) / DAY);
  const shortDay = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const dayWord = (t) => { const n = daysOff(t); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 1 && n < 7 ? DL[dow(t)] : new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
  const whenWord = (t) => `${cap(dayWord(t))}, ${clock(t)}`;
  const left = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)} h ${pad(Math.floor(s % 3600 / 60))}` : `${Math.floor(s / 60)}:${pad(s % 60)}`; };
  const took = (s) => (s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min${s % 60 && s < 600 ? ` ${s % 60} s` : ''}` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`);
  const daysWord = (d) => { const w = W.daysWords(d); return d.length === 1 ? `Every ${DL[d[0]]}` : cap(w); };
  const gapWord = (s) => { const [n, w] = s % 86400 === 0 ? [s / 86400, 'day'] : s % 3600 === 0 ? [s / 3600, 'hour'] : s % 60 === 0 ? [s / 60, 'min'] : [s, 's']; return `Every ${n === 1 ? (w === 'min' ? 'minute' : w) : `${n} ${w === 'day' || w === 'hour' ? `${w}s` : w}`}`; };
  // when a loop runs: { k: 'days', d, t } · { k: 'every', secs } · { k: 'done' } · { k: 'own' }
  const whenOf = (w) => (w.k === 'every' ? gapWord(w.secs) : w.k === 'done' ? 'Until it’s done' : w.k === 'own' ? 'At its own pace' : w.k === 'now' ? 'One run after another' : `${daysWord(w.d)} at ${hm12(w.t)}`);
  const schedOf = (w) => ({ days: [...w.d].sort((a, b) => a - b), time: w.t });
  // the same as the app reads it (loops-words.mjs readEvery)
  const everyOf = (w) => (w.k === 'days' ? W.schedWords(schedOf(w)) : w.k === 'done' ? 'until done' : w.k === 'own' ? 'own pace' : w.k === 'now' ? 'right away' : `${w.secs}s`);
  const fromWords = (t) => { const s = String(t ?? '').trim(), d = W.readSched(s), m = /^(\d+(?:\.\d+)?)\s*([smhd])/.exec(s); return d && !d.error ? { k: 'days', d: d.days, t: d.time } : /^until/.test(s) ? { k: 'done' } : /^right away/.test(s) ? { k: 'now' } : m ? { k: 'every', secs: Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[m[2]] } : { k: 'own' }; };
  const nexts = (w, n, from = now()) => { const o = []; if (w.k === 'days' && w.d.length && w.t) for (let t = W.nextOn(schedOf(w), from); t && o.length < n; t = W.nextOn(schedOf(w), t)) o.push(t); else if (w.k === 'every' && w.secs > 0) for (let i = 0; i < n; i++) o.push(from + i * w.secs * 1000); return o; };

  // ---- a loop as the page sees it --------------------------------------------------------------------------------------
  const STEPS = { ask: ['Asks first', 'Looks around, and asks before any change'], plan: ['Only reports', 'Never changes a file'], edits: ['Edits files', 'Edits code, asks before anything else'], auto: ['Works on its own', 'Edits and runs commands without asking'], bypass: ['Never asks', 'Runs anything without asking'] };
  const cardIcon = (card, kind) => ({ factory: 'factory', pr: 'pr', page: 'web', tests: 'test', fixing: 'debug' })[card] ?? ({ test: 'test', debug: 'debug', web: 'web' })[kind] ?? 'task';
  const tidy = (s) => String(s ?? '').replace(/\*\*|`/g, '').replace(/ ?\/? ?"?\[\d+\.\d+ms\]"?/g, '').replace(/##\[error\]/g, '').replace(/\(pass\) /g, '').replace(/\s+\./g, '.');
  // a run's words in a line: without the dash or number a list starts with, nor a heading's marks
  const line = (s) => tidy(s).replace(/^\s*(?:[-*•]|\d+[.)]|#+)\s+/, '');
  // A run: what it came to (ok, bad, or off: you stopped it), its number (tests failing, problems left) and the factory's four counts.
  function runOf(r) {
    const c = r.counts ? [r.counts.ready, r.counts.not, r.counts.ship, r.counts.failed] : null, num = r.failing ?? r.left ?? null, cut = r.reason === 'interrupted';
    return { n: r.n, helpers: r.helpers ?? [], names: r.names ?? null, t: r.at, secs: Math.max(1, Math.round(r.ms / 1000)), c, num, out: cut ? 'off' : (c ? c[3] > 0 : num != null ? num > 0 : !r.ok) ? 'bad' : 'ok', words: line(r.words) || 'Nothing said', said: tidy(r.said ?? r.words), files: r.files, undone: r.undone, usd: r.usd || 0, reads: Boolean(c || num != null || r.tested), left: r.left != null, ended: !r.reason || r.reason === 'done' };
  }
  const res = (r) => (r.out === 'off' ? 'Stopped' : r.c ? (r.c[3] ? `${r.c[3]} failed` : 'All clear') : r.num ? (r.left ? many(r.num, 'problem') : `${r.num} failing`) : r.out === 'bad' ? (r.ended ? 'Found something' : 'Did not finish') : r.reads ? 'All clear' : 'Done');
  function loopOf(l, { mine, key }) {
    const runs = (l.history ?? []).map(runOf), done = runs.filter((r) => r.ended).slice(-5), over = l.state === 'done' || l.state === 'stopped';
    const st = l.gone && l.state === 'stopped' ? 'gone' : over ? l.state : l.current && !l.question ? 'run' : l.state === 'needs' ? 'need' : l.state === 'paused' ? 'paused' : 'wait';
    const asks = [], q = l.question;
    if (q) asks.push({ kind: l.asks?.kind ?? 'permission', always: l.asks?.always ?? null, title: ({ question: 'It asks you', ready: q, stuck: 'It’s stuck' })[l.asks?.kind] ?? 'It asks to go on', text: l.asks?.kind === 'ready' ? '' : q.replace(/^Stuck: /, ''), options: l.options ?? [] });
    for (const r of l.factory?.reds ?? []) asks.push({ kind: 'red', n: r.n, title: `#${r.n} ${r.why}`, text: tidy(r.test ?? '') || (r.line ? '' : 'Its checks were stopped part way.'), code: tidy([r.file, r.line].filter(Boolean).join('\n')), more: r.more, flaky: r.flaky });
    return { key, id: l.id, pid: l.pid ?? null, mine, name: l.name, icon: cardIcon(l.card, l.kind), kind: l.kind, steps: l.steps ?? [], msg: l.message ?? '', when: l.sched ? { k: 'days', d: l.sched.days, t: l.sched.time } : l.every == null ? { k: 'done' } : l.every === 'own' ? { k: 'own' } : l.every === 0 ? { k: 'now' } : { k: 'every', secs: l.every },
      st, over, need: l.state === 'needs', runs, asks, next: l.nextAt ?? null, runStart: l.current?.startedAt ?? null, doing: l.current?.step ?? null, running: l.current?.running ?? null, live: l.current?.live ?? null, nlines: l.current?.lines ?? 0, usual: done.length ? done.reduce((n, r) => n + r.secs, 0) / done.length : null, no: l.runs ?? 0,
      mode: l.mode ?? 'ask', max: l.max ?? null, cap: l.cap ?? null, stopAt: l.stopAt ?? null, go: Boolean(l.askFirst), ends: cap(l.ends ?? ''), endsAt: l.endsAt ?? null, spent: l.spent ?? 0, note: l.note ?? '', why: l.why ?? null, told: l.told && !l.told.read ? l.told.text : null, folder: l.folder ?? null,
      gone: Boolean(l.gone), background: Boolean(l.background), window: l.window ?? null, made: l.startedAt ?? 0, wake: (l.buttons ?? []).some(([b]) => b === 'wake'), going: (l.buttons ?? []).some(([b, w]) => b === 'pause' && w === 'Keep going'),
      marks: Array.isArray(l.marks) ? l.marks : null, priority: l.priority ?? null,
      // one that never stops: what it skipped, when it skips what it asks now, and a model it cannot reach
      // the model it runs on (mdl: its name, levels) and as it works now, its sub agents, and how it works over the window's settings (own)
      mdl: l.model ?? {}, now: l.current?.model ?? null, helpers: l.current?.helpers ?? [], own: l.own ?? {}, quiet: Boolean(l.quiet),
      // its chat (loops-chat.js), what its runs may use, what you allowed it for good, and whether you hold the run under way (its time then)
      talk: l.talk ?? [], standing: l.standing ?? [], conn: l.conn ?? {}, allowed: l.allowed ?? [], allows: l.allows ?? [], stepsMax: l.stepsMax ?? null, held: l.current?.held ?? null, undoNext: l.undoNext ?? null, was: l.was ?? null,
      never: Boolean(l.never), skips: l.skips ?? [], skipAt: l.skipAt ?? null, trouble: l.trouble ?? null, saidDone: l.saidDone ?? null,
      factory: l.factory ?? null };
  }
  const last = (l) => l.runs.at(-1) ?? null;
  // ---- the settings a loop has over the window's, as choices: [value, words] (loops-words.mjs readOwn, readEvery read the values) ----
  const levelsOf = (m) => m?.levels ?? [], levelWord = (m, id) => levelsOf(m).find((x) => x.id === id)?.label ?? null;
  const asIs = (w) => ['as the window', `Usual${w ? ` (${w})` : ''}`];
  const CHOICES = {
    steps: () => [['as /effort', 'As many as it needs'], ['20', '20 at most'], ['50', '50 at most'], ['100', '100 at most']],
    priority: () => [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']],
    every: () => [['right away', 'Right away'], ['60s', 'After 1 min'], ['600s', 'After 10 min'], ['3600s', 'After 1 hour']],
    mode: () => Object.entries(STEPS).filter(([k]) => k !== 'bypass').map(([k, [t]]) => [k, t]),
    effort: (m) => [asIs(levelWord(m, m?.level)), ...levelsOf(m).map((x) => [x.id, x.label])],
    agents: (m) => [asIs(m?.agents == null ? '' : m.agents ? 'on' : 'off'), ['on', 'On'], ['off', 'Off']],
    wait: () => [['0', 'Skips it at once'], ['2', 'Waits 2 min'], ['10', 'Waits 10 min'], ['30', 'Waits 30 min'], ['for me', 'Waits for me']],
    longest: () => [['30', '30 min'], ['60', '1 hour'], ['120', '2 hours'], ['240', '4 hours'], ['no limit', 'No limit']],
    // the server its runs ask for first (24 Dec 2026): Auto, then the ones that answered this model lately. A preference: a step
    // goes elsewhere when that server is not free, and its chat says so.
    server: (m) => [['auto', 'Auto (fastest)'], ...(m?.servers ?? []).map((x) => [x.id, x.name])],
  };
  const serverWord = (v) => cap(String(v ?? '').replace(/-/g, ' '));
  const NAMES = { every: 'Next run', mode: 'May change', effort: 'Thinking', agents: 'Sub-agents', wait: 'A question', longest: 'Longest run', steps: 'Steps a run', priority: 'Priority', server: 'Server' };
  // what a loop has now, as one of those values
  const valueOf = (l, k) => (k === 'steps' ? (l.stepsMax ? String(l.stepsMax) : 'as /effort') : k === 'priority' ? l.priority ?? 'normal' : k === 'every' ? everyOf(l.when) : k === 'mode' ? l.mode : k === 'effort' ? l.own.effort ?? 'as the window' : k === 'agents' ? (l.own.agents == null ? 'as the window' : l.own.agents ? 'on' : 'off') : k === 'server' ? l.own.server ?? 'auto' : l.own[k] == null ? (k === 'wait' ? 'for me' : 'no limit') : String(l.own[k]));
  // a picker of one of them; what stands there now is always among its choices
  const picker = (k, model, v, attrs) => { const c = CHOICES[k](model), o = c.some(([x]) => x === v) ? c : [...c, [v, k === 'every' ? whenOf(fromWords(v)) : k === 'mode' ? STEPS[v]?.[0] ?? v : k === 'steps' ? `${v} at most` : k === 'server' ? serverWord(v) : /^\d+$/.test(v) ? `${v} min` : cap(String(v))]]; return `<label class="lbpk"><span>${NAMES[k]}</span><select ${attrs}>${o.map(([x, t]) => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`; };
  const RANK = { need: 0, run: 1, wait: 2, gone: 3, paused: 4, done: 5, stopped: 6 };
  const sorted = (a) => [...a].sort((x, y) => (y.need - x.need) || RANK[x.st] - RANK[y.st] || (x.next ?? 9e15) - (y.next ?? 9e15) || x.made - y.made);
  // the word on its pill, and the colour of its last run's words
  const STATE = { need: 'Needs you', run: 'Running', wait: 'On', paused: 'Paused', done: 'Done', stopped: 'Stopped', gone: 'Ended' };
  const stateWord = (l) => (l.held != null ? 'Paused' : l.st === 'wait' ? (l.trouble ? 'Trying again' : l.note ? 'Waits' : l.when.k === 'days' ? 'Scheduled' : 'On') : l.st === 'run' && l.need ? 'Needs you' : l.going ? 'Pauses next' : STATE[l.st]);
  const stateKey = (l) => (l.held != null ? 'paused' : l.st === 'run' && l.need ? 'need' : l.st === 'gone' ? 'ended' : l.st); // the class of its tile, ring and pill
  const tone = (l) => { const r = last(l); return !r ? '' : r.out === 'bad' ? (l.need ? 'warn' : 'bad') : r.out === 'ok' && r.reads && !r.c ? 'ok' : ''; };

  // ---- the ring ---------------------------------------------------------------------------------------------------------
  const pt = (a, r, c) => { const t = a * Math.PI / 180; return [(c + r * Math.sin(t)).toFixed(2), (c - r * Math.cos(t)).toFixed(2)]; };
  const arc = (a0, a1, r, c, back) => { const [x0, y0] = pt(back ? a1 : a0, r, c), [x1, y1] = pt(back ? a0 : a1, r, c); return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} ${back ? 0 : 1} ${x1} ${y1}`; };
  const idOf = (key) => String(key).replace(/[^a-z0-9]/gi, '-');
  // the loop's own steps, written round it in the order it does them; id: what its paths are named by, so the same ring reads the same
  function wordsRing(steps, id) {
    const n = steps.length || 1;
    return steps.map(([v, w], i) => {
      const mid = (i + .5) * 360 / n, h = 180 / n - 5, back = mid > 90 && mid < 270, [x, y] = pt(i * 360 / n, 116.5, 136);
      return `<path id="lbp${id}-${i}" d="${arc(mid - h, mid + h, back ? 121 : 112, 136, back)}" fill="none"/><text text-anchor="middle"><textPath href="#lbp${id}-${i}" startOffset="50%"><tspan>${esc(v)}</tspan> ${esc(w)}</textPath></text><path class="lbch" d="M-2.6-3.8 1.4 0-2.6 3.8" transform="translate(${x} ${y}) rotate(${i * 360 / n})"/>`;
    }).join('');
  }
  const sweep = (l, t = now()) => {
    if (l.st === 'run') return l.usual ? clamp((l.held ?? t - l.runStart) / (l.usual * 1000), .01, .97) : null;
    if (l.st === 'done') return 1;
    if (!l.next || !['wait', 'need'].includes(l.st)) return 0;
    const from = l.when.k === 'days' ? W.lastOn(schedOf(l.when), l.next - 1) ?? l.next - DAY : l.when.k === 'every' ? l.next - l.when.secs * 1000 : last(l) ? last(l).t + last(l).secs * 1000 : l.made;
    return clamp((t - from) / Math.max(1000, l.next - from), .004, 1);
  };
  // what stands in the middle: [large, small]
  const waits = (l) => (/spent/.test(l.note) ? 'spending cap' : /answering/.test(l.note) ? 'for your chat' : /run before/.test(l.note) ? 'its turn' : /again in a minute/.test(l.note) ? 'coming back' : /changes back/.test(l.note) ? 'starting over' : 'for the model');
  // small: the little rings have room for two words
  function centre(l, t = now(), small = false) {
    if (l.st === 'run') return [left(Math.max(0, (l.held ?? t - l.runStart) - 999)), l.held != null ? 'paused' : `run ${l.no}`];
    if (l.st === 'paused') return [icon('pause', 30), 'paused'];
    if (l.st === 'done') return [icon('ok', 32), 'done'];
    if (l.st === 'stopped' || l.st === 'gone') return [icon('x', 28), l.st === 'gone' ? 'ended' : 'stopped'];
    if (l.trouble && l.next && l.st === 'wait') return [left(l.next - t), 'tries again'];
    if (l.next) return l.when.k === 'days' || l.next - t > 20 * HR ? [clock(l.next), dayWord(l.next)] : l.next <= t ? ['Now', 'starting'] : [left(l.next - t), small ? (l.icon === 'factory' ? 'next look' : 'next run') : l.icon === 'factory' ? 'to the next look' : 'to the next run'];
    return l.st === 'need' ? ['You', 'are needed'] : ['Waits', waits(l)];
  }
  // Drawn once; what moves (the sweep, the time) is put in by tick, so a tile is never drawn again for a second going by.
  function ring(l, big) {
    const r = big ? 88 : 53, c = big ? 136 : 60, w = big ? 12 : 7, C = 2 * Math.PI * r, k = l.st === 'stopped' || l.st === 'gone' ? 'paused' : stateKey(l);
    return `<div class="lbrg ${k}${big ? ' big' : ''}${l.st === 'run' && !l.usual ? ' nolen' : ''}" data-rg="${esc(l.key)}"><svg class="r" viewBox="0 0 ${2 * c} ${2 * c}" role="img" aria-label="${esc(`${l.name}: ${l.steps.map((x) => x.join(' ').toLowerCase()).join(', then ')}`)}">${big ? wordsRing(l.steps, idOf(l.key)) : ''}<g class="core"><circle class="tr" cx="${c}" cy="${c}" r="${r}" stroke-width="${w}"/><circle class="swp" cx="${c}" cy="${c}" r="${r}" stroke-width="${w}" data-c="${C}" stroke-dasharray="0 ${C.toFixed(1)}" transform="rotate(-90 ${c} ${c})"/></g></svg><div class="lbrc"><b></b><small></small></div></div>`;
  }
  const tiny = (l) => { const C = 2 * Math.PI * 15; return `<div class="lbrg ${stateKey(l)}" data-rg="${esc(l.key)}"><svg class="r" viewBox="0 0 36 36" aria-hidden="true"><circle class="tr" cx="18" cy="18" r="15" stroke-width="3.6"/><circle class="swp" cx="18" cy="18" r="15" stroke-width="3.6" data-c="${C}" stroke-dasharray="0 ${C}" transform="rotate(-90 18 18)"/></svg></div>`; };
  // the time put into every ring and countdown under el
  function tick(el, find) {
    const t = now();
    for (const e of el.querySelectorAll('[data-rg]')) {
      const l = find(e.dataset.rg); if (!l) continue;
      const c = e.querySelector('.swp'), f = sweep(l, t);
      if (c) { const C = Number(c.dataset.c), d = f ? `${(f * C).toFixed(1)} ${C.toFixed(1)}` : `0 ${C.toFixed(1)}`; if (c.style.strokeDasharray !== d) c.style.strokeDasharray = d; c.style.opacity = f ? 1 : 0; }
      const b = e.querySelector('.lbrc b'); if (!b) continue;
      const [x, s] = centre(l, t, !e.classList.contains('big')), small = b.nextElementSibling;
      if (b._h !== x) { b._h = x; b.innerHTML = x; } if (small.textContent !== s) small.textContent = s;
    }
    for (const e of el.querySelectorAll('[data-skip]')) { const l = find(e.dataset.skip), w = l?.skipAt ? left(l.skipAt - t) : ''; if (w && e.textContent !== w) e.textContent = w; }
    for (const e of el.querySelectorAll('[data-left]')) { const l = find(e.dataset.left), w = l && leftWord(l, t); if (w && e.textContent !== w) e.textContent = w; }
    // how long a step under way has gone, in the loop's chat
    for (const e of el.querySelectorAll('[data-since]')) { const w = left(Math.max(0, t - Number(e.dataset.since))); if (e.textContent !== w) e.textContent = w; }
  }
  const leftWord = (l, t = now()) => (l.st === 'run' ? 'running' : l.st === 'need' && !l.next ? 'needs you' : l.next ? (l.next - t > 20 * HR ? shortT(l.next) : left(l.next - t)) : l.note ? 'waits' : STATE[l.st].toLowerCase());
  // for a loop being made: the days it runs, or how often, round the ring
  function whenRing(w) {
    let o = '', b = '', s = '';
    if (w.k === 'days') {
      DN.forEach((d, i) => { const g = 360 / 7, on = w.d.includes(i), mid = (i + .5) * g, back = mid > 90 && mid < 270; o += `<path class="lbdn ${on ? 'on' : ''}" stroke-width="12" stroke-linecap="round" d="${arc(i * g + 6.5, (i + 1) * g - 6.5, 88, 136)}"/><path id="lbw${i}" d="${arc(mid - 22, mid + 22, back ? 121 : 112, 136, back)}" fill="none"/><text text-anchor="middle"${on ? ' style="fill:var(--text);font-weight:600"' : ''}><textPath href="#lbw${i}" startOffset="50%">${d}</textPath></text>`; });
      b = w.t ? hm12(w.t) : ''; s = w.d.length ? `${many(w.d.length, 'time')} a week` : 'pick a day';
    } else if (w.k === 'every') {
      const hour = w.secs <= 3600, per = clamp(Math.round((hour ? 3600 : 86400) / Math.max(60, w.secs || 60)), 1, 60), g = 360 / per, gap = Math.min(9, g * .3);
      if (per === 1) o += '<circle class="lbdn on" cx="136" cy="136" r="88" stroke-width="12"/>'; else for (let i = 0; i < per; i++) o += `<path class="lbdn on" stroke-width="12" ${g > 20 ? 'stroke-linecap="round"' : ''} d="${arc(i * g + gap / 1.2, (i + 1) * g - gap / 1.2, 88, 136)}"/>`;
      b = w.secs ? gapWord(w.secs).replace(/^Every /, '').replace(/^(minute|hour|day)$/, '1 $1') : '?'; s = `${many(per, 'time')} ${hour ? 'an hour' : 'a day'}`;
    } else { o += `<path class="lbdn on" stroke-width="12" stroke-linecap="round" d="${arc(12, 348, 88, 136)}"/><path class="lbch" style="stroke:var(--accent);stroke-width:4" d="M-8-9 2 0-8 9" transform="translate(${pt(352, 88, 136).join(' ')}) rotate(-8)"/>`; [b, s] = w.k === 'now' ? ['Again', 'as each run ends'] : w.k === 'done' ? ['Again', 'until it’s done'] : ['Again', 'when it says so']; }
    return `<div class="lbrg big"><svg class="r" viewBox="0 0 272 272" aria-hidden="true">${o}</svg><div class="lbrc"><b>${b}</b><small>${s}</small></div></div>`;
  }
  // a ring that says steps and nothing else: the Library's, and the empty board's
  const plainRing = (steps, id, big, small, cls = '') => `<div class="lbrg big ${cls}"><svg class="r" viewBox="0 0 272 272" role="img" aria-label="${esc(steps.map((x) => x.join(' ').toLowerCase()).join(', then '))}">${wordsRing(steps, id)}<circle class="tr" cx="136" cy="136" r="88" stroke-width="12"/></svg><div class="lbrc"><b>${esc(big)}</b><small>${esc(small)}</small></div></div>`;

  return { W, MIN, HR, DAY, now, pad, clamp, cap, many, icon, DN, DL, dow, onDay, day0, clock, shortT, hm12, daysOff, isoDay, shortDay, dayWord, whenWord, left, took, daysWord, gapWord, whenOf, schedOf, everyOf, fromWords, nexts,
    MODE: STEPS, cardIcon, tidy, res, loopOf, last, sorted, stateWord, stateKey, tone, idOf, wordsRing, ring, tiny, tick, leftWord, whenRing, plainRing, picker, valueOf, levelWord };
})();
