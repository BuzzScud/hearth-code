// The Loops page (21 Dec 2026, the owner: "make it professional grade loop page that i can build new loops / check on loops /
// schdule loops and all", then "try a bento baord / bento grid style / make it seem like a actual loop page"): a board of tiles that
// fills the window. The big tile is the loop in focus: its ring, what needs you or what it said last, its runs so far, its buttons.
// Each other loop is a small ring; a click puts it on the big tile. Beside them: a new loop in one line of words, the week, today's
// runs and the Library; the loops and the Library always close their rows, so one more loop leaves no hole. Open is a board of that
// loop alone. The week, every run, the whole Library and the form are loops-plan.js; words, times and the ring are loops-kit.js.
// Every loop on this Mac is here, whichever window it runs in or none (loops-keeper.mjs): this window's as its state says them, with
// the runs from its file; a button on another's goes to its own process (places.mjs /places/loops). Put in before places.js.
window.LP = (() => {
  const K = window.LK, { icon, cap, clamp, clock, daysOff, dayWord, whenWord, whenOf, shortDay, took, res, last, sorted, stateWord, stateKey, tone, idOf, ring, MODE } = K, many = K.many, kilo = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 9950 ? 0 : 1).replace(/\.0$/, '')}k` : String(n ?? 0));
  const A = { d: null, L: [], view: 'board', focus: null, name: null, pick: null, ask: 0, text: '', chip: null, say: '', filter: 'all', hist: null, wk: 0, lib: null, b: null, pop: null, size: 'wide', fresh: null, sure: null, words: {}, wait: null, heard: [], down: false, drag: false, opened: false, nl: { mode: 'auto', effort: 'as the window', agents: 'as the window', server: 'auto', wait: '2', longest: 'no limit', gap: '0', own: {} }, sub: null, okOpen: false };
  try { const k = JSON.parse(localStorage.getItem('loops-page') || '{}'); if (['board', 'one', 'week', 'runs', 'library'].includes(k.view)) A.view = k.view; for (const x of ['focus', 'name', 'lib']) if (typeof k[x] === 'string') A[x] = k[x]; } catch {}
  const keep = () => { try { localStorage.setItem('loops-page', JSON.stringify({ view: A.view === 'make' ? 'board' : A.view, focus: A.focus, name: A.name, lib: A.lib })); } catch {} };
  let el = null, io = {};
  const q = (s, r = el) => r?.querySelector(s) ?? null;

  // ---- the loops: this window's from its state, with every run and answer from its file, then the others ----------------
  function all() {
    const srv = A.d?.others ?? [], pid = S.last?.loopsPid ?? null, file = new Map(srv.filter((l) => l.pid === pid).map((l) => [l.id, l]));
    const mine = (S.last?.loops ?? []).map((l) => {
      const f = file.get(l.id), history = f ? [...f.history, ...(l.history ?? []).filter((r) => r.n > (f.history.at(-1)?.n ?? 0))] : l.history;
      return K.loopOf({ ...f, ...l, pid, history, message: f?.message ?? l.message, folder: f?.folder ?? null, window: null, background: false, gone: false }, { mine: true, key: `${pid}:${l.id}` });
    });
    return [...mine, ...srv.filter((l) => l.pid !== pid).map((l) => K.loopOf(l, { mine: false, key: `${l.pid}:${l.id}` }))];
  }
  const find = (key) => A.L.find((l) => l.key === key) ?? null;
  // one you stopped is off the board; its runs stay in Runs, and Undo or its own page starts it again
  const board = () => A.L.filter((l) => l.st !== 'stopped');
  // the loop in focus: the one picked, the same one after it moved to the background (its number changes), else the first
  // The one in focus. A loop that never stops goes from this window to a process of its own before its first run (loops-keeper.mjs
  // handOver): followed there by where it came from (was), and until it is there, a second or two, still shown as it was.
  const cur = () => {
    const l = find(A.focus) ?? (A.focus && A.L.find((x) => x.was === A.focus));
    if (l) {
      if (l.key !== A.focus) { const old = A.focus; A.focus = l.key; if (A.rn?.startsWith(`${old}#`)) A.rn = `${l.key}${A.rn.slice(old.length)}`; }
      A.seen = { l, at: Date.now() };
      return l;
    }
    if (A.seen?.l.key === A.focus && Date.now() - A.seen.at < 8000) return A.seen.l;
    return A.L.find((x) => x.name === A.name && x.st !== 'stopped') ?? sorted(board())[0] ?? null;
  };
  const setFocus = (l) => { A.focus = l?.key ?? null; A.name = l?.name ?? null; };

  // ---- small parts -----------------------------------------------------------------------------------------------------------
  const btn = (words, op, a = '', { b = '', c = '', cls = '', tip = '' } = {}) => `<button class="btn${cls ? ` ${cls}` : ''}" data-lb="${op}" data-a="${esc(a)}"${b !== '' ? ` data-b="${esc(b)}"` : ''}${c !== '' ? ` data-c="${esc(c)}"` : ''}${tip ? ` title="${esc(tip)}"` : ''}>${words}</button>`;
  const small = (k, op, a, words, b = '') => `<button class="lbib" data-lb="${op}" data-a="${esc(a)}"${b !== '' ? ` data-b="${esc(b)}"` : ''} aria-label="${esc(words)}">${icon(k, 14)}</button>`;
  const field = (bind, words, ph, more = '') => `<input class="lbin" data-bind="${esc(bind)}" aria-label="${esc(words)}" placeholder="${esc(ph)}" spellcheck="false" autocomplete="off"${more}>`;
  // what a run said: its lines, a heading for a short line that ends in a colon, a dot for a list's
  const saidH = (t) => `<div class="lbsaid lbscroll">${String(t || '').split('\n').filter((x) => x.trim()).map((x) => { const s = x.trim(), li = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(s); return /^(?:#+\s*)?[A-Z][^.#]{3,28}:$/.test(s) ? `<h5>${esc(s.replace(/^#+\s*/, '').slice(0, -1))}</h5>` : `<p${li ? ' class="li"' : ''}>${esc(li ? li[1] : s.replace(/^#+\s*/, '')).replace(/#\d{3,6}\b/g, '<b>$&</b>')}</p>`; }).join('')}</div>`;
  // the runs so far, a bar each, oldest first: the factory's four counts, how many failed, or how long it took
  const bar = (c, h) => `<i class="lbc-${c}" style="height:${h.toFixed(1)}%"></i>`;
  function strip(l, sel, op = 'run') {
    const rs = l.runs; if (!rs.length) return '<div class="lbnone">No run yet.</div>';
    const col = (r, h) => `<button class="lbcl${sel === r.n ? ' on' : ''}" data-lb="${op}" data-a="${esc(l.key)}" data-b="${r.n}" aria-label="${esc(`Run ${r.n}, ${whenWord(r.t)}: ${r.words}`)}">${h}</button>`;
    if (rs.some((r) => r.c)) { const top = Math.max(1, ...rs.map((r) => (r.c ?? []).reduce((a, b) => a + b, 0))); return `<div class="lbstrip">${rs.map((r) => col(r, r.c ? [['bad', 3], ['wait', 1], ['ship', 2], ['ready', 0]].filter(([, i]) => r.c[i]).map(([c, i]) => bar(c, r.c[i] / top * 100)).join('') : bar('wait', 6))).join('')}</div>`; }
    // Many runs: how long each took, red for one that found something, with its number only then; a few say their number each.
    const lots = rs.length > 12, v = (r) => (lots ? r.secs : r.num ?? r.secs), top = Math.max(1, ...rs.map(v));
    return `<div class="lbstrip few" style="max-width:${rs.length * 74}px">${rs.map((r) => col(r, `${(lots ? r.num > 0 : r.num != null) ? `<em>${r.num}</em>` : ''}${bar(r.out === 'off' ? 'wait' : r.out, Math.max(10, v(r) / top * (rs.some((x) => (lots ? x.num > 0 : x.num != null)) ? 72 : 100)))}`)).join('')}</div>`;
  }
  const ax = (l) => { const w = (t) => (daysOff(t) ? shortDay(t) : clock(t)); return l.runs.length > 1 ? `<div class="lbax"${l.runs.some((r) => r.c) ? '' : ` style="max-width:${l.runs.length * 74}px"`}><span>${w(l.runs[0].t)}</span><span>${w(last(l).t)}</span></div>` : ''; };
  // how long a loop that never stops has been going, in its two largest parts
  const going = (l) => { const m = Math.max(0, Math.floor((Date.now() - l.made) / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? `${d} d ${h} h` : h ? `${h} h ${m % 60} min` : `${m} min`; };
  function nums(l, r) {
    if (r?.c) return `<div class="lbnums"><span style="--k:var(--ok)"><b>${r.c[0]}</b>ready</span><span style="--k:var(--accent)"><b>${r.c[2]}</b>in the ship</span><span style="--k:var(--lbwait)"><b>${r.c[1]}</b>not ready</span><span style="--k:var(--bad)"><b>${r.c[3]}</b>failed</span></div>`;
    const bad = l.runs.filter((x) => x.out === 'bad').length, one = l.runs.filter((x) => x.ended);
    return `<div class="lbnums">${l.never && !l.over && l.made ? `<span class="nk"><b>${going(l)}</b>going</span>` : ''}<span class="nk"><b>${l.runs.length < 30 ? l.runs.length : last(l).n}</b>run${l.runs.length === 1 ? '' : 's'}</span>${l.runs.length ? `<span class="nk"><b>${bad}</b>found something</span>${one.length ? `<span class="nk"><b>${took(Math.round(one.reduce((a, x) => a + x.secs, 0) / one.length))}</b>each</span>` : ''}` : ''}${l.spent ? `<span class="nk"><b>$${l.spent.toFixed(2)}</b>${l.cap ? `of $${Number(l.cap).toFixed(2)}` : 'spent'}</span>` : ''}</div>`;
  }
  // ---- the numbers across the board, counted from the loops and their runs (22 Dec 2026, the redesigned page) ----
  const todayRuns = () => all().flatMap((l) => l.runs.map((r) => ({ ...r, l })));
  function metsT() {
    const B = all(), T = todayRuns().filter((r) => !daysOff(r.t)), on = B.filter((l) => l.runStart && !l.gone), subs = on.reduce((n, l) => n + l.helpers.filter((h) => !h.done).length, 0);
    const spent = B.reduce((a, l) => a + (l.spent ?? 0), 0), caps = B.filter((l) => l.cap);
    const capSum = caps.reduce((a, l) => a + Number(l.cap), 0), pct = capSum ? Math.min(100, Math.round(spent / capSum * 100)) : null;
    const card = (b, w, meter) => `<div class="lbmet"><b>${b}</b><span>${w}</span>${meter ?? ''}</div>`;
    return { k: 'mets', v: 'mets', c: 'lbmets', h: `${card(on.length, `working now, of ${many(B.filter((l) => !l.over).length, 'loop')}`)}${card(subs, `sub-agent${subs === 1 ? '' : 's'} at work`)}${card(T.length, 'runs today')}${card(T.filter((r) => r.out === 'bad').length, 'found something today')}${card(`$${spent.toFixed(2)}`, capSum ? `spent of $${capSum.toFixed(2)} capped` : 'spent', pct != null ? `<div class="lbmeter"><i style="width:${pct}%"></i></div>` : '')}` };
  }

  // ---- working now (23 Dec 2026, the owner: "ensure i can see the model and sub agents too, like the animation we have on the customer
  // portal"): the model as it works, and under it each sub agent, drawn by the portal's own <agent-run>. Only what the run says is
  // drawn: with none under way, the last run's sub agents as they ended, or nothing. A press on one opens its steps, and its Stop.
  const DOING = { starting: 'Starting', thinking: 'Thinking', writing: 'Writing', working: 'Working', queued: 'In line', checking: 'Checking its work', busy: 'Waits for the model' };
  const modelName = (l) => l.mdl.name || l.now?.name || 'The model', atWork = (l) => l.helpers.filter((h) => !h.done);
  const doingWord = (l) => (l.held != null ? 'Paused' : l.need ? 'Waits for you' : l.now?.doing === 'queued' && l.now.ahead ? `In line, ${l.now.ahead} ahead` : DOING[l.now?.doing] ?? 'Working');
  function liveHead(l) {
    const m = l.now, on = Boolean(l.runStart), busy = atWork(l).length, level = m?.level ?? K.levelWord(l.mdl, l.own.effort ?? l.mdl.level), used = m?.used && m?.ctx ? Math.min(100, Math.round(m.used / m.ctx * 100)) : null;
    const word = on ? doingWord(l) : l.trouble ? (l.trouble.tokens ? 'No tokens left' : 'Can’t be reached') : l.mdl.on === false ? 'Off' : 'Free', st = on ? (l.need ? 'need' : l.held != null ? 'free' : 'run') : l.trouble ? 'need' : 'free';
    const num = (b, w, more = '') => `<span><b>${b}</b>${w}${more}</span>`;
    return `<h3 class="lbtt">Working now<span class="sp"></span><small>${on ? (busy ? `${many(busy, 'sub-agent')} ${l.held != null ? 'paused' : 'at work'}` : l.own.agents === false || m?.agents === false ? 'sub-agents are off' : 'no sub-agent right now') : ''}</small></h3><div class="lbmd ${st}"><i></i><b>${esc(modelName(l))}</b><span>${esc(word)}</span><span class="sp"></span>${level ? `<em>${esc(level)}${/^off$/i.test(level) ? ' · no thinking' : ' thinking'}</em>` : ''}</div>${on && m ? `<div class="lbmm">${num(m.tps ? Math.round(m.tps) : '–', 'tokens a second')}${num(used == null ? '–' : `${used}%`, 'of its memory', `<i class="lbmeter"><i style="width:${used ?? 0}%"></i></i>`)}${num(kilo(m.tokens), 'tokens written')}</div>` : ''}`;
  }
  const KIND = { Explore: 'Looks, changes nothing', Lookup: 'Looks one thing up', Agent: 'May change files' };
  const stepWord = (s) => String(s ?? '').replace(/^[⏺✗]\s*/, '').replace(/^(\w+)\((.*)\)?$/, (_, a, b) => `${a} ${b.replace(/\)$/, '')}`); // "⏺ Read(a.mjs)" → "Read a.mjs"
  // A step in a few words for a card (24 Dec 2026, the owner, of the sub-agent cards: "ensure these update fully too"): a file by its
  // name, not its whole path ("Read /Users/…/Network watch/last.txt" → "Read last.txt"); and what it does now while it works.
  const shortStep = (s) => stepWord(s).replace(/^(Read|Write|Update|Create|Edit|List|MakeDir|Rename) (.+)$/, (_, a, p) => `${a} ${p.replace(/\/+$/, '').split('/').pop()}`);
  const helperLine = (h, live) => (!live || h.done ? shortStep(h.last) : h.now ? shortStep(h.now) : h.doing === 'thinking' ? 'Thinking' : h.doing === 'writing' ? 'Writing' : h.doing === 'waiting' ? 'Waits its turn' : shortStep(h.last));
  // the model's own line: the step under way, else what it does (thinking, writing: by its words as they come, which are ahead of
  // its once-a-second line), else its last step
  const modelLine = (l) => (l.running ? shortStep(`${l.running.label}(${l.running.arg})`) : l.live ? DOING[l.live.what] ?? 'Thinking' : ['thinking', 'writing'].includes(l.now?.doing) ? doingWord(l) : l.doing || doingWord(l));
  const subsOf = (l) => (l.runStart ? { n: l.no, list: l.helpers, live: true } : { n: last(l)?.n, list: last(l)?.helpers ?? [], live: false });
  function treeOf(l, big) {
    const { n, list, live } = subsOf(l), busy = list.filter((h) => !h.done).length;
    if (!live && !list.length) return null;
    return { id: `${l.key} ${n}${big ? ' open' : ''}`, title: `Run ${n} of ${l.name}`, ask: big ? { name: `Run ${n}`, sub: 'What it was asked', text: l.msg.split('\n')[0].slice(0, 160), label: 'Task' } : null,
      lead: { name: modelName(l), sub: big ? 'The model' : live ? `Run ${n}` : `Run ${n}, over`, state: !live ? 'done' : l.need || l.held != null ? 'queued' : 'running', waiting: busy > 0, busy: live && !l.need && l.held == null, text: !live ? 'Its run ended' : l.held != null ? 'Paused by you' : l.need ? 'Waits for you' : busy ? `${busy} at work` : modelLine(l) },
      helpers: list.map((h) => ({ id: h.id, name: h.task || h.kind || 'Sub-agent', sub: KIND[h.kind] ?? h.kind ?? 'Sub-agent', last: helperLine(h, live), steps: h.steps ?? 0, waiting: live && l.held != null && !h.done, done: Boolean(h.done), reason: h.reason ?? null, time: h.secs == null ? null : took(h.secs) })) };
  }
  // one sub agent, opened: what it was sent to do, its steps so far, and Stop while it works
  function subH(l) {
    const { list, live } = subsOf(l), h = list.find((x) => String(x.id) === String(A.sub)); if (!h) return '';
    const sure = A.sure === `sub ${h.id}`;
    return `<h4><b>${esc(h.task || h.kind || 'Sub-agent')}</b><span class="sp"></span>${live && !h.done ? btn(sure ? 'Stop it?' : 'Stop this one', 'substop', l.key, { b: h.id, cls: sure ? 'bad' : '' }) : ''}${small('x', 'sub', '', 'Close')}</h4><p>${esc([KIND[h.kind] ?? h.kind, h.model && h.model !== l.now?.name ? h.model : '', many(h.steps ?? 0, 'step'), h.tokens ? `${kilo(h.tokens)} tokens` : '', h.secs != null ? took(h.secs) : ''].filter(Boolean).join(' · '))}</p>${h.log?.length ? `<ol class="lbscroll">${h.log.map((s) => `<li class="${/^✗/.test(s) ? 'bad' : ''}">${esc(stepWord(s))}</li>`).join('')}</ol>` : `<p>${live && !h.done ? 'Its first step isn’t in yet.' : 'Its steps went with its run.'}</p>`}`;
  }
  const liveT = (l, big = false) => ({ k: 'live', v: 'live', c: `lblive${big ? ' big' : ''}`, live: { head: liveHead(l), tree: treeOf(l, big), sub: subH(l), none: l.over ? 'Nothing is running: this loop has ended.' : l.trouble ? 'It tries again by itself, and goes on when the model answers.' : l.st === 'paused' ? 'Nothing is running: this loop is paused.' : 'Its model and sub-agents show here while a run is going.' } });
  // the tree is one element for as long as the tile stands, so what moves in it goes on moving: only the words round it are drawn again
  function drawLive(e, { head, tree, sub, none }) {
    if (!e._tree) {
      e.innerHTML = '<div class="lblh"></div><div class="lbtree lbscroll"><agent-run press></agent-run><p></p></div><div class="lbsub"></div>'; e._tree = e.querySelector('agent-run');
      e._tree.addEventListener('agent-pick', (ev) => { A.sub = String(A.sub) === String(ev.detail) ? null : ev.detail; paint(); });
    }
    const [h, t, s] = e.children, say = t.lastElementChild;
    if (h._h !== head) redraw(h, head); if (s._h !== sub) redraw(s, sub);
    h.classList.toggle('by', Boolean(sub)); t.classList.toggle('by', Boolean(sub));
    e._tree.hidden = !tree; say.hidden = Boolean(tree); if (say.textContent !== none) say.textContent = none;
    if (tree) { const k = JSON.stringify(tree); if (e._k !== k) { e._k = k; e._tree.sync(tree); } e._tree.mark(sub ? A.sub : null); fitTree(e); }
  }
  // Every sub agent in sight: a tree taller than its place is laid out wider and drawn smaller, down to seven tenths; past that it scrolls.
  function fitTree(e) {
    const t = e.children[1], r = e._tree, n = r.nodes.size, W = t.clientWidth, H = t.clientHeight, key = `${A.size} ${W} ${H} ${n} ${r.offsetHeight}`; if (!W || e._fit === key) return;
    let k = 1; const put = (x) => { k = x; r.style.width = x === 1 ? '' : `${W / x}px`; r.style.transform = x === 1 ? '' : `scale(${x})`; r.style.margin = ''; r.layout(); };
    for (const x of A.size === 'narrow' ? [1] : [1, .9, .82, .75, .7]) { put(x); if (r.offsetHeight * x <= H + 1) break; }
    if (r.offsetHeight * k > H + 1 && k < 1) { put(1); } // it scrolls either way: then at its own size
    if (k < 1) { const h = r.offsetHeight; r.style.margin = `${Math.max(0, Math.round((H - h * k) / 2))}px 0 ${Math.round(h * (k - 1))}px`; }
    e._fit = `${A.size} ${W} ${H} ${n} ${r.offsetHeight}`;
  }

  // ---- the live controls: each counts at once, the mode, thinking and sub agents from the run's next step --------------------------
  // Each a row: its name, then what it is. pauseAfter: Pause while a run is going, so it ends first (the ring's Pause now holds it there).
  const subsOn = (l) => l.own.agents ?? l.now?.agents ?? l.mdl.agents ?? true, IS = { agents: subsOn, never: (l) => l.never, askFirst: (l) => l.go, pauseAfter: (l) => l.going, web: (l) => l.conn.web, browser: (l) => l.conn.browser, screen: (l) => l.conn.screen };
  const ctlT = (l) => {
    const off = l.over || l.gone, dis = off ? ' disabled' : '', key = esc(l.key), pick = (k) => K.picker(k, l.mdl, K.valueOf(l, k), `data-set="${k}" data-a="${key}"${dis}`);
    const sw = (k, t, d) => `<button class="lbpk lbsw" role="switch" aria-checked="${Boolean(IS[k](l))}" data-lb="flip" data-a="${key}" data-b="${k}" title="${esc(d)}"${dis}><span>${t}</span><i></i></button>`;
    const num = (k, t, v, ph, d) => `<label class="lbpk" title="${esc(d)}"><span>${t}</span><input class="lbin" data-set="${k}" data-a="${key}" value="${esc(v)}" placeholder="${ph}" spellcheck="false" autocomplete="off" aria-label="${esc(t)}"${dis}></label>`;
    const group = (t, rows) => `<section><h4>${t}</h4>${rows.join('')}</section>`;
    const allowed = l.allowed.length ? `<button class="lbpk lbmore" data-lb="okopen" aria-expanded="${A.okOpen}" title="What you answered Always to: it does these without asking"><span>Allowed for good</span><b>${l.allowed.length}</b>${icon('to', 12)}</button>${A.okOpen ? '<div class="lbok">' : ''}${!A.okOpen ? '' : l.allowed.map((a) => `<div><code title="${esc(a.text)}">${esc(a.text)}</code>${off ? '' : `<button data-lb="disallow" data-a="${key}" data-b="${esc(a.key)}" aria-label="Take back: ${esc(a.text)}" title="Take it back: it asks again">${icon('x', 11)}</button>`}</div>`).join('')}${A.okOpen ? '</div>' : ''}` : '';
    // what it runs by itself, its own job's commands (27 Dec 2026, a loop's Allows line): each with a × to take it off
    const own = l.allows.length ? `<div class="lbpk lbown" title="Its own job’s commands: they run with no question, in every mode"><span>Runs by itself</span><b>${l.allows.length}</b></div><div class="lbok">${l.allows.map((w) => `<div><code title="${esc(w.text)}">${esc(w.text)}</code>${off ? '' : `<button data-lb="unallow" data-a="${key}" data-b="${esc(w.key)}" aria-label="Take off: ${esc(w.text)}" title="Take it off: it asks before that again">${icon('x', 11)}</button>`}</div>`).join('')}</div>` : '';
    return { k: 'ctl', v: 'ctl', c: 'lbctl', h: `<h3 class="lbtt">Live controls<span class="sp"></span>${l.gone ? '' : btn('Edit all', 'edit', l.key, { cls: 'lbquiet' })}</h3><div class="lbscroll lbctls">${[
      group('Run', [pick('every'), pick('longest'), pick('wait'), ...(l.runStart ? [sw('pauseAfter', 'Pause after this run', 'It ends the run under way first, then waits for you')] : []), sw('askFirst', 'Wait for my go', 'Each run waits until you press Go'), ...(l.when.k === 'done' ? [] : [sw('never', 'Never stop', 'Only you end it, or a limit you typed')])]),
      // Server: on a service whose servers are known (they answered this model lately), or when this loop names one
      group('Model', [pick('effort'), ...(l.mdl.servers?.length || l.own.server ? [pick('server')] : []), pick('steps'), sw('agents', 'Sub-agents', 'It may split its work between them')]),
      group('Access', [pick('mode'), sw('web', 'Web search', 'It may search the web and read pages'), sw('browser', 'Browser', 'It may click, type and read pages in your browser, with no question'), sw('screen', 'Your screen', 'It may look at any app’s window; it asks once per app'), ...(own ? [own] : []), ...(allowed ? [allowed] : [])]),
      group('Limits', [num('runs', 'Runs at most', l.max ?? '', 'any', 'It ends after this many runs'), num('cap', `Dollars at most${l.cap && l.spent ? ` (${l.spent.toFixed(2)} spent)` : ''}`, l.cap ? Number(l.cap).toFixed(2) : '', 'any', 'On a paid model: it ends when it has spent this much'), num('stopAt', 'Ends at', l.stopAt ? (daysOff(l.stopAt) ? K.isoDay(l.stopAt) : clock(l.stopAt)) : '', 'never', 'A time like 6pm, a while like 2h, or a day like 2026-12-28'), pick('priority')]),
    ].join('')}<div class="lbrows">${rowsH([...(l.over && l.why ? [['Ended', esc(cap(l.why))]] : []), ['Runs in', `<span class="lbone1" title="${esc(l.folder ?? '')}">${esc(String(l.folder ?? 'this folder').split('/').slice(-2).join('/'))}</span>`]])}</div></div>` };
  };
  // a goal's steps and priority: ticked on the tile or the big one, done through the bridge to the loop's own file
  const PRIOR = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']];
  const marksH = (l) => {
    const done = l.marks.filter((m) => m.done).length, pct = Math.round(done / l.marks.length * 100);
    return `<div class="lbmarks"><div class="lbmeter" role="img" aria-label="${pct}% of the steps done"><i style="width:${pct}%"></i></div><p>${done} of ${l.marks.length} steps done</p>${l.marks.map((m, i) => `<button class="lbmk${m.done ? ' done' : ''}" data-lb="mark" data-a="${esc(l.key)}" data-b="${i}" aria-pressed="${m.done}"><i></i><span>${esc(m.t)}</span></button>`).join('')}${l.priority ? `<div class="lbprio">${PRIOR.map(([k, w]) => `<button class="${l.priority === k ? 'on' : ''}" data-lb="prio" data-a="${esc(l.key)}" data-b="${k}">${w}</button>`).join('')}</div>` : ''}</div>`;
  };
  const runWord = (r) => `Run ${r.n}, ${daysOff(r.t) ? whenWord(r.t) : clock(r.t)}`;
  // putting back what a run changed asks once more, on the button itself
  // While a run is going it is done the moment that one ends, before the next begins (loops.mjs undo later).
  const putBack = (l, r) => (l.undoNext === r.n ? '<small>put back when this run ends</small>' : r.files && !r.undone && !l.gone && (l.st !== 'run' || A.view === 'one') ? btn(A.sure === `put ${l.key} ${r.n}` ? `Put back ${many(r.files, 'file')}?` : 'Put back', 'put', l.key, { b: r.n, cls: A.sure === `put ${l.key} ${r.n}` ? 'bad' : 'lbquiet', tip: 'Puts back the files this run changed; one changed since stays as it is' }) : r.undone ? '<small>put back</small>' : '');
  const firstRun = (l) => (l.st === 'run' ? 'The first run is going.' : l.next ? `Its first run is ${dayWord(l.next)} at ${clock(l.next)}.` : l.note ? `${l.note}.` : 'It has not run yet.');
  const answer = (l, r, back) => `<div class="lbans"><h4>${r ? runWord(r) : 'Its answer'}<span class="sp"></span>${r ? putBack(l, r) : ''}${back ? btn(`${icon('x', 13)}Close`, 'unpick', '', { cls: 'lbquiet' }) : ''}</h4>${r ? saidH(r.said) : `<div class="lbsaid"><p>${esc(firstRun(l))}</p></div>`}</div>`;
  const line = (h, words, cls = '') => `<div class="lbans lbline ${cls}"><h4>${h}</h4><div class="lbsaid"><p>${esc(words)}</p></div></div>`;

  // ---- what waits for you: a question of its run, a run that waits for your go, a stuck loop, or a failed pull request ------
  const own = (l, a) => `own ${l.key} ${a.n ?? 'q'}`;
  const askBtns = (l, a) => {
    const b = (w, what, cls = '', tip = '') => btn(w, 'ans', l.key, { b: what, c: a.n ?? '', cls, tip });
    if (a.kind === 'red') return b('Fix it', 'fix', 'pri', `Hands #${a.n} to hearth’s own fixer, with what failed`) + b('Rerun once', 'rerun') + b('Leave it', 'leave', '', 'Says nothing more about it until its next commit');
    if (a.kind === 'question') return a.options.map((o, i) => b(esc(o), `pick${i + 1}`, i ? '' : 'pri')).join('');
    if (a.kind === 'ready') return b('Go', 'go', 'pri') + b('Skip this one', 'skip');
    if (a.kind === 'stuck') return b('Try again', 'run', 'pri');
    return b('Yes', 'yes', 'pri') + (a.always ? b('Always', 'always', '', `It will not ask again: ${a.always}`) : '') + b('No', 'no');
  };
  const OWN = { red: (a) => `Or tell it what to do about #${a.n}`, question: () => 'Your own answer', ready: () => 'Or tell it something for this run', stuck: () => 'Or give it a hint' };
  const ownRow = (l, a) => `<div class="lbbs">${field(`words|${own(l, a)}`, (OWN[a.kind] ?? (() => 'Tell it something'))(a), (OWN[a.kind] ?? (() => 'Tell it something'))(a), ` data-send="ans" data-a="${esc(l.key)}" data-c="${a.n ?? ''}"`)}${btn('Send', 'ans', l.key, { b: 'own', c: a.n ?? '' })}</div>`;
  function askBox(l) {
    const n = l.asks.length, i = A.ask % n, a = l.asks[i];
    return `<div class="lbask lbscroll"><h4><span>${esc(a.title)}</span><span class="sp"></span>${l.skipAt && a.kind !== 'red' ? `<small title="With no answer it skips this, goes on, and keeps it for you"><i>skips in </i><b data-skip="${esc(l.key)}">…</b></small>` : ''}${n > 1 ? `${small('left', 'askto', -1, 'The one before')}<small>${i + 1} of ${n}</small>${small('to', 'askto', 1, 'The next one')}` : ''}</h4>${a.text ? `<p>${esc(a.text)}</p>` : ''}${a.code ? `<code>${esc(a.code)}</code>` : ''}${a.more || a.flaky ? `<small>${[a.more ? `and ${many(a.more, 'more failed test')}` : '', a.flaky ? 'hearth says this test is flaky on that machine' : ''].filter(Boolean).join(' · ')}</small>` : ''}<div class="${a.kind === 'question' ? 'lbopts' : 'lbbs'}">${askBtns(l, a)}</div>${ownRow(l, a)}</div>`;
  }
  // what a loop that never stops skipped while nobody answered: yours to allow, or to leave
  const skipsH = (l) => `<div class="lbasks lbscroll lbskips">${[...l.skips].reverse().map((s) => `<div><div><h4>${esc(s.text)}</h4><p>${esc(`${s.times > 1 ? `${s.times} times, last in run ${s.n}` : `Run ${s.n}`}, ${daysOff(s.at) ? whenWord(s.at) : clock(s.at)}${s.why ? `. Auto’s check was not sure: ${s.why}` : ''}`)}</p></div><div class="lbbs">${s.can ? btn(s.always ? 'Allow' : 'Allow once', 'skipok', l.key, { b: s.key, tip: s.always ? 'It may do this from now on, without asking' : 'Its next run may do this once; it asks again after that' }) : `${field(`words|skip ${l.key} ${s.key}`, 'Your answer', 'Your answer', ` data-send="skip" data-a="${esc(l.key)}" data-c="${esc(s.key)}"`)}${btn('Send', 'skipsay', l.key, { b: s.key })}`}${btn('Leave it', 'skipno', l.key, { b: s.key, cls: 'lbquiet', tip: 'Takes it off this list; nothing is allowed' })}</div></div>`).join('')}</div>`;

  // ---- one loop's head and buttons ----------------------------------------------------------------------------------------------
  const pill = (l) => `<span class="lbpill ${stateKey(l)}"><i></i>${stateWord(l)}</span>`;
  const where = (l) => (l.gone || l.mine ? '' : l.background ? 'in the background' : l.window ? `in ${l.window}` : 'in another window');
  // when its 24 hours are up (27 Dec 2026, the owner's pick "Keep it, show it"): a loop that may end does, 24 hours after it started,
  // and before, nothing said when; Never stop (the button beside it, and the switch in Live controls) takes the end away, except on one
  // that runs until its job is done (the engine turns that down: it has its own end)
  const endsH = (l) => (l.endsAt && !l.never && !l.over ? `${daysOff(l.endsAt) ? `${shortDay(l.endsAt)}, ` : ''}${clock(l.endsAt)}` : '');
  const meta = (l) => [l.never ? 'Never stops' : '', l.never && l.when.k === 'now' ? '' : whenOf(l.when), l.no || l.runs.length ? `run ${l.runStart ? l.no : last(l)?.n ?? l.no}` : 'no run yet', l.factory?.watching?.replace(' · ', ', ') ?? '', l.max ? `${l.max} at most` : '', l.stopAt && !l.over ? `ends ${daysOff(l.stopAt) ? shortDay(l.stopAt) : clock(l.stopAt)}` : '', endsH(l) && !l.stopAt ? `ends ${endsH(l)}` : '', where(l)].filter(Boolean).join(' · ');
  const head = (l, open) => `<header class="lbhh"><span class="lbhi">${icon(l.icon, 17)}</span><div class="lbhx"><h3 title="${esc(l.name)}">${esc(l.name)}</h3><p>${esc(meta(l))}</p></div>${pill(l)}${open ? btn('Open', 'open', l.key) : ''}</header>`;
  function acts(l) {
    const sure = A.sure === `stop ${l.key}`, edit = btn('Edit', 'edit', l.key);
    if (l.st === 'gone') return btn('Start again', 'adopt', l.key, { cls: 'pri' }) + btn('Remove', 'clear', l.key);
    if (l.over) return btn(l.st === 'done' ? 'Run it again' : 'Start again', 'again', l.key, { cls: 'pri' }) + edit + btn('Remove', 'clear', l.key);
    return (l.wake ? btn('Turn the model on', 'wake', l.key, { cls: 'pri' }) : l.runStart && l.icon !== 'factory' ? (l.held != null ? btn('Carry on', 'hold', l.key, { cls: 'pri', tip: 'It goes on from where it was' }) : btn('Pause now', 'hold', l.key, { b: 1, tip: 'It stops between two steps, and goes on from there when you say so' })) + btn(A.sure === `cut ${l.key}` ? 'End this run?' : 'Next run now', 'cut', l.key, { cls: A.sure === `cut ${l.key}` ? 'bad' : '', tip: 'Ends the run under way and starts the next one' }) : btn(l.runStart ? 'Running now' : l.icon === 'factory' ? 'Look now' : 'Run now', 'now', l.key, { cls: l.st === 'paused' ? 'pri' : '' }))
      + (l.runStart && l.icon !== 'factory' ? '' : btn(l.st === 'paused' ? 'Resume' : l.going ? 'Keep going' : 'Pause', 'pause', l.key)) + (endsH(l) && l.when.k !== 'done' ? btn('Never stop', 'flip', l.key, { b: 'never', tip: `It ends ${endsH(l)}, 24 hours after it started. Never stop: only you end it, or a limit you typed` }) : '') + edit + btn(sure ? 'Stop it?' : 'Stop', 'stop', l.key, { cls: sure ? 'bad' : '' });
  }
  // what it does now or waits for, over its last answer
  const nowLines = (l, open = false) => (l.never && !l.over && (l.trouble || l.saidDone) ? [l.trouble && !l.over ? line(l.trouble.tokens ? 'No tokens left' : 'It can’t reach the model', `Since ${clock(l.trouble.since)}, ${many(l.trouble.tries, 'try').replace('trys', 'tries')} so far. It goes on by itself as soon as it answers.`, 'warn') : '', l.saidDone && !l.over ? line(`Run ${l.saidDone} said the job is done`, 'It never stops, so the next run looks for what to make better.') : ''].filter(Boolean).slice(0, 1) : [l.factory?.error ? line('The last look', `It did not get through: ${l.factory.error}`, 'warn') : '', l.st === 'run' ? (open ? '' : line('Now', l.held != null ? 'Paused in the middle of its run' : atWork(l).length ? `${many(atWork(l).length, 'sub-agent')} at work` : l.doing || doingWord(l), 'doing')) : l.over && l.why ? line(l.st === 'done' ? 'Done' : 'Ended', cap(l.why)) : l.note && l.runs.length ? line('Now', l.note) : '', l.told ? line('Its next run starts with', `“${l.told}”`) : '']).join('');
  function heroT(l) {
    const r = A.pick?.key === l.key ? l.runs.find((x) => x.n === A.pick.n) : null;
    return { k: 'hero', v: `loop-${idOf(l.key)}`, c: `lbhero ${stateKey(l)}`, h: `${head(l, true)}<div class="lbhm">${ring(l, true)}<div class="lbhr">${r ? answer(l, r, true) : l.asks.length ? askBox(l) : `${nowLines(l)}${l.st === 'run' && !l.runs.length ? '' : answer(l, last(l))}${l.skips.length && !l.over ? `<div class="lbskl"><span title="Skipped while nobody answered">${many(l.skips.length, 'step')} skipped<i> while nobody answered</i></span>${btn('Look', 'open', l.key)}</div>` : ''}`}</div></div>${l.marks?.length ? `<div class="lbscroll lbhmarks">${marksH(l)}</div>` : ''}<div class="lbhs">${nums(l, r ?? last(l))}${l.runs.length ? strip(l, r?.n) + ax(l) : ''}</div><div class="lbbs">${acts(l)}</div>` };
  }
  const emptyT = () => ({ k: 'hero', v: 'loop-0', c: 'lbhero zero', h: A.d ? K.plainRing([['SAY', 'what to do'], ['PICK', 'when'], ['START', 'it']], 'zero', 'No loops yet', 'write or pick one', 'zero') : '<div class="lbnone">Reading your loops</div>' });
  const squareT = (l) => ({ k: `l${idOf(l.key)}`, v: `loop-${idOf(l.key)}`, c: `lbsq ${stateKey(l)}${A.fresh === l.key ? ' fresh' : ''}`, h: `<button class="lbhit" data-lb="focus" data-a="${esc(l.key)}" aria-label="Show ${esc(l.name)} on the big tile"></button><div class="lbsqh">${icon(l.icon, 14)}<b>${esc(l.name)}</b>${l.over ? '' : small(l.st === 'paused' ? 'play' : 'pause', 'pause', l.key, `${l.st === 'paused' ? 'Resume' : 'Pause'} ${l.name}`)}</div>${l.marks?.length ? `<div class="lbscroll lbmq">${marksH(l)}</div>` : ''}<div class="lbsqm">${ring(l)}<div class="lbsqf"><span>${esc(l.need ? (l.asks.length > 1 ? `${l.asks.length} things for you` : l.asks[0]?.kind === 'red' ? l.asks[0].title : 'It waits for you') : l.st === 'run' && l.doing ? l.doing : l.note || whenOf(l.when))}</span><span class="w ${tone(l)}">${esc(l.st === 'gone' ? 'What ran it ended' : last(l)?.words ?? 'No run yet')}</span></div></div>` });

  // ---- a new loop, in one line of words ---------------------------------------------------------------------------------------------
  const CHIPS = [['e10', { k: 'every', secs: 600 }, 'Every 10 min'], ['never', { k: 'now', never: true }, 'Never stop'], ['e60', { k: 'every', secs: 3600 }, 'Hourly'], ['wd9', { k: 'days', d: [0, 1, 2, 3, 4], t: '09:00' }, 'Weekdays 9 AM'], ['done', { k: 'done' }, 'Until done']];
  // between the runs of one that never stops: asked for each loop (their pick), the first one lit
  const GAPS = [['0', 'Right away'], ['60', '1 min'], ['600', '10 min'], ['3600', '1 hour']], gapW = (s) => (Number(s) ? { k: 'every', secs: Number(s), never: true } : { k: 'now', never: true });
  const readWhen = (text) => { const nv = K.W.readNever(text); if (nv) { const w = readWhen(nv.rest); return w && w.k !== 'done' ? { ...w, never: true, said: true } : gapW(A.nl.gap); } const r = K.W.readWhen(text); return !r ? null : r.kind === 'days' ? { k: 'days', d: r.sched.days, t: r.sched.time } : r.kind === 'every' ? { k: 'every', secs: r.secs } : { k: 'done' }; };
  const composed = () => (A.chip === 'never' ? gapW(A.nl.gap) : A.chip ? CHIPS.find((c) => c[0] === A.chip)[1] : readWhen(A.text) ?? CHIPS[0][1]);
  const neverRow = () => `<button class="lbchip on" data-lb="chip" data-a="e10" aria-pressed="true" title="Only you stop it, or a limit you type. Press again for the other choices">Never stop${icon('x', 11)}</button><span class="lbgapw">Next run</span>${GAPS.map(([k, t]) => `<button class="lbchip${A.nl.gap === k ? ' on' : ''}" data-lb="gap" data-a="${k}" aria-pressed="${A.nl.gap === k}">${t}</button>`).join('')}`;
  const chipRow = () => { const read = readWhen(A.text), w = composed(); if (w.never && !(w.said && !A.chip)) return neverRow(); return `${read ? `<button class="lbchip${A.chip ? '' : ' on'}" data-lb="chip" data-a="">${esc(whenOf(read))}${read.never ? ', never stops' : ''}</button>` : ''}${CHIPS.filter(([, x]) => !read || whenOf(x) !== whenOf(read)).slice(0, read ? 3 : 5).map(([k, , t]) => `<button class="lbchip${A.chip === k || (!A.chip && !read && k === 'e10') ? ' on' : ''}" data-lb="chip" data-a="${k}">${t}</button>`).join('')}`; };
  const newNote = () => { const w = composed(), nx = w.k === 'days' ? K.nexts(w, 1)[0] : null; return A.say ? `<p class="warn">${esc(A.say)}</p>` : A.wait ? '<p>Starting it</p>' : `<p>${nx ? `First run ${dayWord(nx)} at ${clock(nx)}.` : w.k === 'done' ? 'Starts now, and again until it’s done.' : w.never ? 'Starts now. Only you stop it.' : 'First run starts now.'} ${A.nl.mode === 'auto' ? 'It works on its own; risky things ask.' : `${(MODE[A.nl.mode]?.[0] ?? 'Works on its own').toLowerCase()}, ${(MODE[A.nl.mode]?.[1] ?? '').toLowerCase()}.`}</p>`; };
  // how it works, on the tile itself (23 Dec 2026, over the window's settings; "More" is the whole form, with what you typed)
  const HOW = ['mode', 'effort', 'agents', 'server', 'wait', 'longest'], usual = (k, never) => (k === 'wait' ? '2' : never ? '120' : 'no limit');
  const mdlNow = () => A.L.find((l) => l.mine && l.mdl.name)?.mdl ?? S.last?.loopModel ?? A.L[0]?.mdl ?? {};
  // the longest run follows whether it never stops, until you pick it yourself; a question waits 2 minutes on every loop (24 Dec 2026)
  const follow = () => { const nv = Boolean(composed().never); for (const k of ['wait', 'longest']) if (!A.nl.own[k]) A.nl[k] = usual(k, nv); };
  const newT = () => (follow(), { k: 'new', v: 'new', c: 'lbnew', h: `<h3 class="lbtt">New loop<span class="sp"></span>${btn('More', 'more', '', { cls: 'lbquiet', tip: 'The whole form: days, limits, steps, the Library' })}</h3><textarea class="lbta" data-bind="text" id="lbnew" aria-label="What should hearth keep doing?" placeholder="What should hearth keep doing? For example: run the tests every weekday at 9 and tell me what broke"></textarea><div class="lbchips" id="lbchips"></div><div class="lbpks two">${HOW.filter((k) => k !== 'server' || mdlNow().servers?.length).map((k) => K.picker(k, mdlNow(), A.nl[k], `data-bind="nl|${k}"`)).join('')}</div><div class="lbnf"><div id="lbnote"></div>${btn('Start loop', 'start', '', { cls: 'pri' })}</div>` });
  // the chips and the note follow what you type, and nothing else on the tile is drawn again
  const draft = () => { follow(); for (const k of ['wait', 'longest']) { const i = q(`[data-bind="nl|${k}"]`); if (i && i.value !== A.nl[k]) i.value = A.nl[k]; } for (const [id, h] of [['#lbchips', chipRow()], ['#lbnote', newNote()]]) { const e = q(id); if (e && e._h !== h) { e._h = h; e.innerHTML = h; } } };

  // ---- one loop, opened ----------------------------------------------------------------------------------------------------------------
  const tellPh = (l) => (l.runStart ? 'It reads this at its next step' : `Tell it something for its next ${l.icon === 'factory' ? 'look' : 'run'}`);
  const tellRow = (l) => `<div class="lbbs">${field(`words|tell ${l.key}`, 'Tell it something', tellPh(l), ` data-send="tell" data-a="${esc(l.key)}"`)}${btn('Send', 'tell', l.key)}</div>`;
  const tellH = (l) => `<h3 class="lbtt">Tell it something</h3><textarea class="lbta lbfill" data-bind="${esc(`words|tell ${l.key}`)}" aria-label="Tell it something" placeholder="For example: skip the slow tests today"></textarea><div class="lbnf"><p>${l.gone ? 'What ran it ended: start it again first.' : l.told ? `Its next run starts with: “${esc(l.told)}”` : l.over ? 'It starts again with this.' : l.runStart ? 'It reads this at its next step.' : 'Its next run starts with this.'}</p>${btn('Send', 'tell', l.key, { cls: 'pri' })}</div>`;
  const tabOf = (l) => (l.mine || l.background ? null : S.tabs?.find?.((t) => t.pid === l.pid) ?? null);
  const rowsH = (list) => list.map(([k, v]) => `<div><span>${k}</span><div>${v}</div></div>`).join('');
  const aboutT = (l, msg) => ({ k: 'about', v: 'about', c: 'lbaboutt', h: `<h3 class="lbtt">How it’s set<span class="sp"></span>${tabOf(l) ? btn('Go to it', 'tab', tabOf(l).id, { cls: 'lbquiet' }) : ''}${l.gone ? '' : btn('Edit', 'edit', l.key)}</h3><div class="lbrows lbscroll">${rowsH([['When', whenOf(l.when)], ['May change', `${MODE[l.mode]?.[0] ?? l.mode}: ${(MODE[l.mode]?.[1] ?? '').replace(/^./, (c) => c.toLowerCase())}`], ['Ends', esc(l.over && l.why ? cap(l.why) : endsH(l) && !l.stopAt ? `${endsH(l)}, 24 hours after it started, unless you stop it first` : l.ends)], ...(l.go ? [['Each time', 'Waits for your go']] : []), ...(l.cap ? [['Spending', `$${l.spent.toFixed(2)} of $${Number(l.cap).toFixed(2)}`]] : []), ['Runs', l.never && !l.gone ? 'In the background, always: closing this window, a crash or a restart does not end it' : l.gone ? 'Nothing runs it now' : l.mine ? 'With this window' : l.background ? 'In the background, with no window: a crash or a restart does not end it' : esc(cap(where(l)))], ...(l.folder ? [['Folder', esc(l.folder)]] : []), ...(l.never && !l.over ? [['Questions', 'Waits 10 minutes for you, then skips it and lists it here'], ['No model', 'Tries again by itself, and a failed try is no run']] : []), ...(msg ? [['Each run', esc(l.msg).replace(/\n+/g, '<br>')]] : [])])}</div>` });
  const CK = { ok: 'passed', run: 'waiting or running', bad: 'failed', off: 'not run' };
  const prRow = (p) => `<button class="lbprr s-${p.state}" data-lb="url" data-a="${esc(p.url ?? '')}" aria-label="${esc(`#${p.n} ${p.title}: ${p.why}. Opens it in the browser`)}"><span class="n">#${p.n}</span><span class="t">${esc(p.title)}</span><span class="c">${['tests', 'web', 'phone', 'practice'].map((k) => `<i class="k-${p.checks?.[k] ?? 'off'}" title="${k}: ${CK[p.checks?.[k] ?? 'off']}"></i>`).join('')}</span><span class="y">${esc(p.why)}</span></button>`;
  function oneTs(l) {
    const picked = A.pick?.key === l.key ? A.pick.n : null, r = l.runs.find((x) => x.n === picked) ?? last(l), v = `loop-${idOf(l.key)}`;
    const t = [{ k: 'one', v, c: `lbone ${stateKey(l)}`, h: `${head(l)}<div class="lbom">${ring(l, true)}${l.factory ? '' : `<div class="lbhs">${nums({ ...l, spent: 0 }, r)}${strip(l, picked)}${ax(l)}</div>`}</div><div class="lbbs">${acts(l)}</div>` }]; // (what it spent is with the live controls)
    const steps = l.mine && r ? btn('Every step', 'steps', l.key, { cls: 'lbquiet', tip: 'Opens this loop’s last run in the chat, step by step' }) : '';
    if (l.factory) {
      const f = l.factory, reds = l.asks.length;
      t.push({ k: 'mid', v: 'mid', c: 'lbmid', h: reds ? `<h3 class="lbtt">Needs you<span class="sp"></span><small>${reds === 1 ? '1 thing' : `${reds} things`}</small></h3><div class="lbasks lbscroll">${l.asks.map((a) => `<div><div><h4>${esc(a.title)}</h4><p>${esc(a.text || a.code || '')}</p></div><div class="lbbs">${askBtns(l, a)}</div></div>`).join('')}</div>${l.gone ? '' : tellRow(l)}` : `<h3 class="lbtt">Needs you</h3><div class="lbnone">Nothing right now.</div>${l.gone ? '' : tellRow(l)}` });
      t.push({ k: 'side', v: 'side', c: 'lbside', h: `<h3 class="lbtt">Pull requests<span class="sp"></span><small>tests, web, phone, practice</small></h3>${f.error ? `<p class="lberr">The last look did not get through: ${esc(f.error)}${f.at ? `. This is the one at ${clock(f.at)}.` : ''}</p>` : ''}${f.prs?.length ? `<div class="lbprs lbscroll">${f.prs.map(prRow).join('')}</div>` : `<div class="lbnone">${f.counts ? 'Nothing it watches is in the factory now.' : 'The first look is next.'}</div>`}` });
      t.push({ k: 'strip', v: 'runs', c: 'lbstrips', h: `<div class="lbtwo"><div><h3 class="lbtt">Runs</h3>${nums(l, r)}${strip(l, picked)}${ax(l)}</div><div>${answer(l, r)}</div></div>` });
      t.push(aboutT(l, true));
      return t.map((x) => ({ ...x, g: 'pr' }));
    }
    // What it said, the first line large; under it the answers before that one. A click reads one.
    const lines = String(r?.said ?? '').split('\n').filter((x) => x.trim()), more = [...l.runs].reverse().filter((x) => x !== r).slice(0, 8);
    const was = (x) => `<button data-lb="run" data-a="${esc(l.key)}" data-b="${x.n}"><em>${daysOff(x.t) ? shortDay(x.t) : clock(x.t).replace(/ [AP]M/, '')}</em><span class="${x.out === 'bad' ? 'bad' : ''}">${esc(x.words)}</span><small>${took(x.secs)}</small></button>`;
    t.push(liveT(l), C.chatT(l), ctlT(l));
    return t;
  }

  // ---- where every tile goes ------------------------------------------------------------------------------------------------------------
  // The loops and the Library fill whole rows whatever their number, so a new loop adds a tile and never leaves a hole.
  function fill(n, bands, min) {
    const out = []; let libAt = null, left = n, i = 0, row = 0;
    while (left > 0 || !libAt) {
      const [c, r, w, h, mayLib] = bands[i] || [1, row, 12, 2, true]; i++; row = Math.max(row, r + h);
      const k = Math.min(Math.floor(w / min), left), withLib = mayLib && k === left && w - k * min >= 3; let x = c;
      if (!k && !withLib) continue;
      const each = withLib ? (k ? clamp(Math.floor((w - 3) / k), min, min + 1) : 0) : Math.floor(w / k), more = withLib ? 0 : w - each * k;
      for (let j = 0; j < k; j++) { const y = each + (j >= k - more ? 1 : 0); out.push([x, r, y, h]); x += y; }
      if (withLib) libAt = [x, r, c + w - x, h]; left -= k;
    }
    return { out, lib: libAt, row };
  }
  const FIX = { // [column, row, columns, rows]
    pr: { wide: { one: [1, 1, 4, 4], mid: [5, 1, 4, 4], side: [9, 1, 4, 4], strip: [1, 5, 8, 2], about: [9, 5, 4, 2] }, mid: { one: [1, 1, 5, 4], mid: [6, 1, 7, 4], side: [1, 5, 12, 3], strip: [1, 8, 12, 2], about: [1, 10, 12, 2] } }, // a loop on the factory
    one: { wide: { one: [1, 1, 3, 3], live: [4, 1, 6, 3], ctl: [10, 1, 3, 6], chat: [1, 4, 9, 3] }, mid: { one: [1, 1, 5, 4], live: [6, 1, 7, 4], chat: [1, 5, 7, 6], ctl: [8, 5, 5, 6] } },
    big: { wide: { chat: [1, 1, 9, 6], ctl: [10, 1, 3, 6] }, mid: { chat: [1, 1, 7, 6], ctl: [8, 1, 5, 6] } }, // its chat over the page
    week: { wide: { cal: [1, 1, 9, 6], up: [10, 1, 3, 3], oft: [10, 4, 3, 3] }, mid: { cal: [1, 1, 12, 5], up: [1, 6, 6, 3], oft: [7, 6, 6, 3] } },
    runs: { wide: { table: [1, 1, 7, 6], ans: [8, 1, 5, 4], work: [8, 5, 5, 2] }, mid: { table: [1, 1, 12, 4], ans: [1, 5, 7, 3], work: [8, 5, 5, 3] } },
    library: { wide: { watch: [1, 1, 4, 8], yours: [1, 9, 4, 4], check: [5, 1, 4, 8], fix: [5, 9, 4, 4], pick: [9, 1, 4, 12] }, mid: { watch: [1, 1, 6, 8], check: [1, 9, 6, 8], fix: [7, 11, 6, 6], yours: [1, 17, 12, 4], pick: [7, 1, 6, 10] } }, // twelve half rows
    make: { wide: { what: [1, 1, 8, 2], when: [1, 3, 4, 2], how: [5, 3, 4, 2], stop: [1, 5, 4, 2], goal: [5, 5, 4, 2], prev: [9, 1, 4, 6] }, mid: { what: [1, 1, 7, 2], when: [1, 3, 7, 2], how: [1, 5, 7, 2], stop: [1, 7, 7, 2], goal: [1, 9, 7, 2], prev: [8, 1, 5, 6] } },
  };
  function boardAt(n) {
    // The numbers, then the loop in focus with its model and sub agents beside it, and a new loop; under them the other loops, the week
    // and the runs. With no loop yet the first tile takes the place of both. The Library stands where the loops leave room for it.
    const h = n || A.L.length ? { hero: [1, 2, 4, 4], live: [5, 2, 5, 4] } : { hero: [1, 2, 9, 4] };
    // Up to seven loops fit the window with nothing to scroll: as they grow in number the Library goes first, then the week, then the
    // runs (each has its tab); an eighth starts a row under them.
    if (A.size === 'wide') {
      const f = fill(n, [n <= 3 ? [1, 6, 6, 2, true] : n === 4 ? [1, 6, 9, 2] : [1, 6, 12, 2], [1, 8, 12, 2, true]], 2); if (f.lib?.[1] >= 8 && n <= 6) f.lib = null;
      return { mets: [1, 1, 12, 1], ...h, new: [10, 2, 3, 4], week: n <= 3 ? [7, 6, 3, 2] : null, runs: n <= 4 ? [10, 6, 3, 2] : null, sq: f.out, library: f.lib };
    }
    const f = fill(n, [[1, 10, 12, 2, true]], 3);
    return { mets: [1, 1, 12, 1], ...(h.live ? { hero: [1, 2, 5, 4], live: [6, 2, 7, 4] } : { hero: [1, 2, 12, 4] }), new: [1, 6, 6, 4], week: [7, 6, 6, 2], runs: [7, 8, 6, 2], sq: f.out, library: f.lib };
  }
  const area = (p) => (p ? `grid-area:${p[1]}/${p[0]}/span ${p[3]}/span ${p[2]};` : '');

  // ---- drawing -----------------------------------------------------------------------------------------------------------------------------
  function tiles() {
    if (A.view === 'one' && !cur()) A.view = 'board';
    if (A.view === 'make' && !A.b) A.view = 'board';
    if (A.view === 'board') {
      const f = cur(), here = f && f.st !== 'stopped' ? f : sorted(board())[0] ?? null, sq = sorted(board().filter((l) => l !== here)), a = boardAt(sq.length);
      return [{ ...metsT(), at: a.mets }, { ...(here ? heroT(here) : emptyT()), at: a.hero }, ...(here && a.live ? [{ ...liveT(here), at: a.live }] : []), { ...newT(), at: a.new }, ...sq.map((l, i) => ({ ...squareT(l), at: a.sq[i] })), ...(a.week ? [{ ...X.weekT(), at: a.week }] : []), ...(a.runs ? [{ ...X.runsT(), at: a.runs }] : []), ...(a.library ? [{ ...X.libT(a.library), at: a.library }] : [])];
    }
    if (A.view === 'one' && A.bigChat && !cur().factory) return [C.chatT(cur()), ctlT(cur())].map((x) => ({ ...x, at: FIX.big[A.size]?.[x.k] }));
    return (A.view === 'one' ? oneTs(cur()) : X.viewTs(A.view)).map((x) => ({ ...x, at: FIX[x.g || A.view][A.size]?.[x.k] }));
  }
  function headH() {
    const B = board(), n = (f) => B.filter(f).length, need = n((l) => l.need);
    const sum = [[need, need === 1 ? 'needs you' : 'need you', 'need'], [n((l) => l.st === 'run' && !l.need), 'running'], [n((l) => l.st === 'wait' && l.when.k !== 'days'), 'on'], [n((l) => l.st === 'wait' && l.when.k === 'days'), 'scheduled'], [n((l) => l.st === 'paused'), 'paused'], [n((l) => l.st === 'done'), 'done'], [n((l) => l.st === 'gone'), 'ended']].filter((x) => x[0]).map(([a, w, c]) => `<span class="${c || ''}"><b>${a}</b> ${w}</span>`).join('');
    const deep = A.view === 'one' ? cur()?.name : A.view === 'make' ? (A.b?.edit ? `Edit ${A.b.was}` : 'New loop') : null;
    return `<h2>${deep ? `<button data-lb="view" data-a="board">Loops</button><i>›</i>${esc(deep)}` : 'Loops'}</h2>${deep ? '' : `<span class="lbsum">${sum}</span>`}<span class="sp"></span><span class="lbseg" role="tablist">${[['board', 'Board'], ['week', 'Week'], ['runs', 'Runs'], ['library', 'Library']].map(([k, t]) => `<button role="tab" aria-selected="${A.view === k}" class="${A.view === k ? 'on' : ''}" data-lb="view" data-a="${k}">${t}</button>`).join('')}</span>${btn(`${icon('plus')}New loop`, 'make', '', { cls: 'pri' })}`;
  }
  // What is typed lives in A, by the name on its field (data-bind: a path into A), never in a tile's words: so a tile is drawn again
  // only when what it says changed, and a field you type in is not touched by it.
  const spot = (bind) => { const p = bind.split('|'), k = p.pop(); let o = A; for (const x of p) o = o?.[x]; return [o, k]; };
  const valueOf = (bind) => { const [o, k] = spot(bind); return o?.[k] ?? ''; };
  const fillIn = (e) => { for (const i of e.querySelectorAll('[data-bind]')) { const v = String(valueOf(i.dataset.bind)); if (i.type === 'checkbox') { const on = Boolean(valueOf(i.dataset.bind)); if (i.checked !== on) i.checked = on; } else if (i.value !== v) i.value = v; } };
  function redraw(e, h) {
    const a = e.contains(document.activeElement) ? document.activeElement : null, sel = a?.dataset.bind ? [a.selectionStart, a.selectionEnd] : null;
    const back = !a ? null : a.dataset.bind ? `[data-bind="${CSS.escape(a.dataset.bind)}"]` : a.dataset.lb ? `[data-lb="${a.dataset.lb}"][data-a="${CSS.escape(a.dataset.a ?? '')}"]${a.dataset.b ? `[data-b="${CSS.escape(a.dataset.b)}"]` : ''}` : null;
    const at = [...e.querySelectorAll('.lbscroll')].map((x) => x.scrollTop);
    e._h = h; e.innerHTML = h; fillIn(e);
    e.querySelectorAll('.lbscroll').forEach((x, i) => { if (at[i]) x.scrollTop = at[i]; });
    const f = back && e.querySelector(back); if (f) { f.focus({ preventScroll: true }); if (sel) try { f.setSelectionRange(...sel); } catch { /* a number's field has none */ } }
  }
  function paint() {
    // never while the mouse is down or a loop is dragged: what is under it stays what it was
    if (!el || A.down || A.drag) { A.late = true; return; }
    A.late = false; A.L = all();
    if (A.wait) arrived();
    const h = headH(), hd = q('#lbhead'); if (hd._h !== h) redraw(hd, h);
    const g = q('#lbgrid'), had = new Map([...g.children].map((e) => [e.dataset.k, e])), cls = `lbgrid ${A.size}${A.view === 'library' ? ' fine' : A.view === 'board' ? ' seven' : ''}`;
    if (g.className !== cls) g.className = cls;
    tiles().forEach((t, i) => {
      let e = had.get(t.k); had.delete(t.k);
      if (!e) { e = document.createElement('section'); e.dataset.k = t.k; }
      const c = `lbtile ${t.c}`, css = `${A.size === 'narrow' ? '' : area(t.at)}view-transition-name:lb-${t.v}`;
      if (e.className !== c) e.className = c;
      if (e._css !== css) { e._css = css; e.style.cssText = css; }
      if (t.live) drawLive(e, t.live); else if (t.chat) C.draw(e, t.chat, redraw); else if (e._h !== t.h) redraw(e, t.h);
      if (g.children[i] !== e) g.insertBefore(e, g.children[i] ?? null);
    });
    for (const e of had.values()) e.remove();
    const chat = q('.lbchat', g); if (chat) C.settle(chat);
    if (A.refill) { A.refill = false; fillIn(el); }
    draft(); more(); K.tick(el, find);
    if (A.was !== A.view) { A.was = A.view; q('#lbboard').scrollTop = 0; }
    keep();
  }
  // a list or an answer longer than its place fades at its end, since the scroll bars are hidden
  const fade = (e) => e.classList.toggle('more', e.scrollHeight - e.clientHeight - e.scrollTop > 3);
  const more = () => { for (const e of el.querySelectorAll('.lbscroll')) fade(e); };
  // a change you asked for glides; the page's own redraws never do
  const go = (fn) => {
    const run = () => { try { fn(); paint(); } catch (e) { console.error('Loops page', e); } };
    if (!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { run(); return; }
    const t = document.startViewTransition(run); for (const p of [t.ready, t.finished, t.updateCallbackDone]) p?.catch?.(() => {});
  };
  function say(words, undo = null) {
    const e = q('#lbtoast'); if (!e) { toast(words); return; }
    clearTimeout(say.t); e.innerHTML = `<span>${esc(words)}</span>${undo ? '<button data-lb="undo">Undo</button>' : ''}`; A.undo = undo;
    say.t = setTimeout(() => { e.innerHTML = ''; A.undo = null; }, undo ? 6000 : 3800);
  }

  // ---- doing things -----------------------------------------------------------------------------------------------------------------------------
  // A button on a loop: this window's goes to the app (bridge.mjs act 'loop'), any other's to its own process. What came of it is said
  // in the app's words, or in o.words when it went well; o.undo puts it back; o.bad(words) shows a no where you were.
  function act(l, m, o = {}) {
    const heard = (words, warn) => { if (warn) (o.bad ?? say)(words || 'It could not be done'); else say(o.words ?? words, o.undo ?? null); };
    if (m.op === 'adopt') { send({ t: 'act', do: 'loop-adopt', pid: l.pid, id: l.id }); setTimeout(load, 700); return; }
    if (l.mine) { A.heard.push({ heard, till: Date.now() + 5000 }); send({ t: 'act', do: 'loop', id: l.id, ...m }); return; }
    io.postJ('/places/loops', { pid: l.pid, id: l.id, ...m }).then((r) => { heard(r.said, r.warn || !r.ok); load(); setTimeout(load, 900); }).catch(() => say('It could not be sent'));
  }
  // the app's answer to the last thing sent (ui.html 'said'); true: said here, as it should be
  function said(words, warn) {
    if (!el || window.PL?.view !== 'loops') return false;
    if (A.wait) { if (warn) refused(words); return true; }
    A.heard = A.heard.filter((x) => x.till > Date.now());
    const x = A.heard.shift(); if (x) x.heard(words, warn); else say(words);
    return true;
  }
  // A loop you started: the page is on the board at once, and puts it on the big tile when it is there; a no goes back to where you were.
  function begin(m, back) { A.wait = { had: new Set(all().map((l) => l.key)), back, at: Date.now() }; A.say = ''; send({ t: 'act', do: 'loop-start', ...m }); setTimeout(() => { if (A.wait && Date.now() - A.wait.at >= 6000) refused('It did not start. Is the chat still starting?'); }, 6100); }
  function refused(words) { const w = A.wait; A.wait = null; go(() => w?.back(words)); }
  function arrived() {
    const l = A.L.find((x) => x.mine && !A.wait.had.has(x.key)); if (!l) return;
    A.wait = null; A.refill = true; A.text = ''; A.chip = null; A.say = ''; A.pick = null; A.pop = null; setFocus(l); A.fresh = l.key;
    setTimeout(() => { if (A.fresh === l.key) { A.fresh = null; paint(); } }, 4000);
    say(l.next && l.when.k === 'days' ? `${l.name} is scheduled: ${dayWord(l.next)} at ${clock(l.next)}` : `${l.name} started`);
  }
  // Stop and Put back ask once more on the button itself; a second press within 4 s does it
  const sure = (what) => { if (A.sure === what) { A.sure = null; return true; } A.sure = what; setTimeout(() => { if (A.sure === what) { A.sure = null; paint(); } }, 4000); paint(); return false; };
  const typed = (k) => String(A.words[k] ?? '').trim();
  const focusOn = (s) => q(s)?.focus({ preventScroll: true });
  const ON = {
    view(v) { if (A.view === v) return; go(() => { A.view = v; A.pick = null; A.pop = null; A.b = null; X.show(v); }); },
    focus(key) { go(() => { A.sub = null; setFocus(find(key)); A.pick = null; A.ask = 0; A.view = 'board'; }); },
    open(key) { go(() => { setFocus(find(key)); if (A.pick?.key !== key) A.pick = null; A.ask = 0; A.view = 'one'; }); },
    run(key, n) { if (A.view === 'one' && !find(key)?.factory) { C.on.rn(key, Number(n), null, true); return; } A.pick = A.pick?.key === key && A.pick.n === Number(n) ? null : { key, n: Number(n) }; paint(); },
    unpick() { A.pick = null; paint(); },
    askto(d) { const n = cur()?.asks.length || 1; A.ask = (A.ask + Number(d) + n) % n; paint(); },
    ans(key, what, n) {
      const l = find(key); if (!l) return;
      const a = l.asks.find((x) => String(x.n ?? '') === String(n ?? '')) ?? l.asks[0], k = a ? own(l, a) : '', red = a?.kind === 'red';
      let text = '';
      if (what === 'own') { text = typed(k); if (!text) { focusOn(`[data-bind="${CSS.escape(`words|${k}`)}"]`); return; } delete A.words[k]; fillIn(el); }
      A.ask = 0;
      act(l, red ? { op: 'direct', what: what === 'own' ? 'words' : what, n: Number(n), text } : what === 'own' ? { op: 'note', text } : { op: what });
    },
    now(key) { const l = find(key); if (!l) return; if (l.runStart) { say(l.asks.some((a) => a.kind !== 'red') ? 'It’s in the middle of a run: it waits for your answer.' : 'It’s already running.'); return; } A.pick = null; act(l, { op: 'run' }); },
    pause(key) { const l = find(key); if (l) act(l, { op: 'pause' }, { words: `${l.name} ${l.st === 'paused' ? 'resumed' : l.going ? 'goes on' : l.st === 'run' ? 'pauses after this run' : 'paused'}`, undo: () => { const x = find(key); if (x) act(x, { op: 'pause' }); } }); },
    stop(key) { const l = find(key); if (!l || !sure(`stop ${key}`)) return; const view = A.view; act(l, { op: 'stop' }, { words: `${l.name} stopped`, undo: () => { const x = find(key); if (x) act(x, { op: 'again' }, { words: `${l.name} is back` }); go(() => { setFocus(x); A.view = view; }); } }); if (view === 'one') go(() => { A.view = 'board'; A.pick = null; }); },
    again(key) { const l = find(key); if (l) act(l, { op: 'again' }, { words: `${l.name} starts again` }); },
    adopt(key) { const l = find(key); if (l) act(l, { op: 'adopt' }); },
    wake(key) { const l = find(key); if (l) act(l, { op: 'wake' }); },
    clear(key) { const l = find(key); if (l) act(l, { op: 'clear' }, { words: `${l.name} removed` }); if (A.view === 'one') go(() => { A.view = 'board'; }); },
    put(key, n) { const l = find(key); if (l && sure(`put ${key} ${n}`)) act(l, { op: 'undo', n: Number(n), later: Boolean(l.runStart) }); },
    steps(key) { const l = find(key); if (l) { send({ t: 'act', do: 'loop', id: l.id, op: 'open' }); io.placeGo('chat'); } },
    tell(key) { const l = find(key), k = `tell ${key}`, text = typed(k); if (!l) return; if (!text) { focusOn(`[data-bind="${CSS.escape(`words|${k}`)}"]`); return; } if (l.gone) { say('What ran it ended: start it again first'); return; } delete A.words[k]; const keep = A.keep; A.keep = false; fillIn(el); paint(); act(l, { op: 'note', text, keep }, { words: keep ? `${l.name}: every run from now on` : l.runStart ? `${l.name} reads it at its next step` : `${l.name} reads it at its next ${l.icon === 'factory' ? 'look' : 'run'}` }); },
    chip(k) { A.chip = k || null; draft(); },
    // a goal's step ticked or its priority set: sent as it is; the engine answers how many are left
    mark(key, i) { const l = find(key); if (!l?.marks?.[Number(i)]) return; act(l, { op: 'marks', marks: l.marks.map((m, x) => (x === Number(i) ? { ...m, done: !m.done } : m)) }); },
    prio(key, p) { const l = find(key); if (l) act(l, { op: 'priority', priority: p }); },
    gap(k) { if (!GAPS.some((g) => g[0] === k)) return; A.nl.gap = k; if (!A.chip) A.chip = 'never'; draft(); },
    skipok(key, k) { const l = find(key); if (l) act(l, { op: 'skip-allow', key: k }); },
    skipsay(key, k) { const l = find(key), w = `skip ${key} ${k}`, text = typed(w); if (!l) return; if (!text) { focusOn(`[data-bind="${CSS.escape(`words|${w}`)}"]`); return; } delete A.words[w]; act(l, { op: 'skip-answer', key: k, text }); },
    cut(key) { const l = find(key); if (l && sure(`cut ${key}`)) act(l, { op: 'cut' }, { words: `${l.name}: the next run starts` }); },
    sub(id) { A.sub = id || null; paint(); },
    substop(key, id) { const l = find(key); if (l && sure(`sub ${id}`)) act(l, { op: 'helper-stop', helper: id }); },
    flip(key, k) { const l = find(key); if (!l || !IS[k]) return; if (k === 'pauseAfter') { act(l, { op: 'pause' }, { words: l.going ? `${l.name} goes on` : `${l.name} pauses after this run` }); return; } act(l, { op: 'set', k, v: IS[k](l) ? 'off' : 'on' }); },
    hold(key, on) { const l = find(key); if (l) act(l, { op: 'hold', on: Boolean(on) }); },
    okopen() { A.okOpen = !A.okOpen; paint(); },
    disallow(key, k) { const l = find(key); if (l) act(l, { op: 'disallow', key: k }); },
    unallow(key, k) { const l = find(key); if (l) act(l, { op: 'unallow', key: k }); },
    skipno(key, k) { const l = find(key); if (l) act(l, { op: 'skip-leave', key: k }); },
    url(u) { if (!u) return; io.postJ('/places/loops', { open: u }).then((r) => { if (!r.ok) say(r.said || 'It could not open'); }).catch(() => say('It could not open')); },
    tab(id) { goTab(Number(id)); io.placeGo('loops'); },
    undo() { const u = A.undo; q('#lbtoast').innerHTML = ''; A.undo = null; u?.(); },
  };
  // esc: one step back on this page; false when there is none left (then it is the chat again)
  function back() {
    if (A.pop) { A.pop = null; paint(); return true; }
    if (A.view === 'make') { ON.cancel(); return true; }
    if (A.plus) { ON.plus(); return true; }
    if (A.sub) { ON.sub(''); return true; }
    if (A.rn) { A.rn = null; paint(); return true; }
    if (A.bigChat && A.view === 'one') { ON.bigchat(); return true; }
    if (A.pick) { ON.unpick(); return true; }
    if (A.view !== 'board') { ON.view('board'); return true; }
    return false;
  }
  function click(e) {
    A.down = false;
    if (X.dragged()) return;
    const t = e.target.closest('[data-lb]');
    if (A.plus && !e.target.closest('.lbconn') && t?.dataset.lb !== 'plus') { A.plus = false; A.late = true; }
    if (!t && e.target.closest('.lbbox')) { q('.lbbox textarea')?.focus(); }
    if (t && el.contains(t)) { ON[t.dataset.lb]?.(t.dataset.a ?? '', t.dataset.b, t.dataset.c); if (A.late) paint(); return; }
    X.clicked(e); if (A.late) paint();
  }

  const X = window.LX({ A, K, ON, q, mdlNow, usual, all, find, board, cur, setFocus, btn, small, field, saidH, strip, ax, nums, rowsH, runWord, act, begin, go, paint, say, focusOn, readWhen, composed, load: () => load(), el: () => el });
  Object.assign(ON, X.on);
  const treeOfRun = (l, r) => treeOf({ ...l, runStart: null, runs: [r] });
  const C = window.LC({ A, K, ON, btn, small, saidH, act, paint, go, find, putBack, askBox, skipsH, nowLines, treeOfRun, doingLine: (l) => (atWork(l).length ? `${many(atWork(l).length, 'sub-agent')} at work` : modelLine(l)), getJ: (...a) => io.getJ(...a) });
  Object.assign(ON, C.on);
  // the tile's own Start (the full form stays on the header's New loop) and its inline More options
  ON.start = function start() {
    if (A.wait) return;
    if (!A.text.trim()) { A.say = 'Say what it should do first.'; draft(); focusOn('#lbnew'); return; }
    const r = readWhen(A.text), w = composed();
    begin({ text: A.text.trim(), ...(A.chip || !r || r.k !== 'days' ? { every: K.everyOf(w) } : {}),
      never: Boolean(w.never), ...Object.fromEntries(HOW.map((k) => [k, A.nl[k]])) },
      (words) => { A.view = 'board'; A.say = words; });
    draft();
  };

  // ---- the page ------------------------------------------------------------------------------------------------------------------------------------
  const load = () => io.getJ?.('/places/loops').then((r) => { if (!Array.isArray(r?.others)) return; A.d = r; if (window.PL) PL.lpCount = r.others; begun(); paint(); }).catch(() => {});
  // it opens on what needs you, else on what you looked at last
  function begun() { if (A.opened) return; A.opened = true; A.L = all(); const l = sorted(board()).find((x) => x.need); if (l && A.view === 'board') setFocus(l); X.show(A.view); }
  const sizeOf = (w) => (w >= 1130 ? 'wide' : w >= 800 ? 'mid' : 'narrow');
  function fit() { const b = q('#lbboard'), s = sizeOf(b.clientWidth - 40), h = b.clientHeight; if (!b.clientWidth || (s === A.size && Math.abs(h - (A.tall ?? 0)) < 40)) { more(); return; } A.size = s; A.tall = h; paint(); }
  function open(root, given) {
    io = given; A.opened = false;
    if (!root.firstChild) {
      el = root;
      el.innerHTML = '<div class="pane-h" id="lbhead"></div><div class="lbboard" id="lbboard"><div class="lbgrid" id="lbgrid"></div></div><div id="lbtoast" role="status"></div>';
      el.addEventListener('click', click);
      el.addEventListener('pointerdown', (e) => { A.down = true; X.down(e); });
      for (const up of ['pointerup', 'pointercancel']) addEventListener(up, () => setTimeout(() => { if (A.down) { A.down = false; if (A.late) paint(); } }));
      el.addEventListener('input', (e) => {
        const b = e.target.dataset.bind; if (!b) return;
        const [o, k] = spot(b); if (o) o[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
        if (e.target.closest('.lbbox')) C.size(e.target);
        if (b === 'text') { A.say = ''; draft(); } else if (b.startsWith('nl|')) { A.nl.own[k] = true; draft(); } else X.typed(b);
      });
      // a live control: the loop has it at once, and the page says when it counts
      el.addEventListener('change', (e) => { const { set, a } = e.target.dataset, l = set && find(a); if (l) act(l, { op: 'set', k: set, v: e.target.value }, { bad: (words) => { say(words); const t = e.target.closest('.lbtile'); if (t) t._h = null; paint(); } }); });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { if (back()) { e.preventDefault(); e.stopPropagation(); } return; }
        if (e.key !== 'Enter' || e.isComposing) return;
        const d = e.target.dataset ?? {};
        // the chat's box: enter sends, shift+enter is a new line; a control you typed in counts at enter
        if (e.target.matches('.lbbox textarea')) { if (!e.shiftKey) { e.preventDefault(); ON.tell(e.target.closest('.lbbox').querySelector('.send').dataset.a); } return; }
        if (d.set) { e.target.blur(); return; }
        if (e.target.matches('[role="menuitemcheckbox"]')) { e.target.click(); return; }
        if (d.send) { e.preventDefault(); if (d.send === 'ans') ON.ans(d.a, 'own', d.c); else if (d.send === 'skip') ON.skipsay(d.a, d.c); else ON.tell(d.a); }
        else if (e.metaKey || e.ctrlKey) { if (d.bind === 'text') ON.start(); else X.entered(d.bind); }
      });
      el.addEventListener('scroll', (e) => { if (e.target.classList?.contains('lbscroll')) fade(e.target); }, true);
      new ResizeObserver(fit).observe(q('#lbboard'));
      A.size = sizeOf(q('#lbboard').clientWidth - 40);
    }
    if (A.d) begun();
    paint(); load();
    clearInterval(A.beat); A.beat = setInterval(() => { if (!document.hidden && window.PL?.view === 'loops') K.tick(el, find); }, 500);
  }
  // this window's loops changed (ui.html, each state): drawn at once, not at the next look
  let was = '';
  const fresh = () => { if (!el || window.PL?.view !== 'loops') return; const k = JSON.stringify([S.last?.loops, S.last?.loopsPid]); if (k === was) return; was = k; paint(); };
  return { open, load, fresh, said, back, state: A, fill, boardAt };
})();
