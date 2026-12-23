// The Agents page (21 Dec 2026, the owner's pick "3 · Bento board", then "ensure i can differentiate what cards are clicks
// or not / show me sections"). Two sides, one rule: on the right every card is a click (raised, an arrow, a ring when
// picked) and shows its chat on the left; on the left nothing but buttons and the timeline's blocks is. Right, in
// sections: Needs you · Working now · Finished · Closed today. Left: the chat you picked (its question, answered here; its
// steps and to-dos; a message to it) and today's numbers. What each chat holds is the window server's (agents-data.mjs);
// what a click does goes to that chat's app (server.mjs toTab). Loops have their own page. Put in before places.js.
window.AG = (() => {
  const $ = (id) => document.getElementById(id);
  const A = { a: null, sel: null, turn: null, find: '', range: '6h', last: {}, sure: 0, go: null, getJ: null, sent: null, opened: false, down: false, shape: null, cards: new Map() };
  try { const k = JSON.parse(localStorage.getItem('agents-page') || '{}'); if (['2h', '6h', 'day'].includes(k.range)) A.range = k.range; if (typeof k.sel === 'string') A.sel = k.sel; } catch {}
  const keep = () => { try { localStorage.setItem('agents-page', JSON.stringify({ range: A.range, sel: A.sel })); } catch {} };
  const IC = { go: svg('<path d="M6 3.5 10.5 8 6 12.5"/>'), find: svg('<circle cx="7" cy="7" r="4"/><path d="M10 10l3.5 3.5"/>'), ok: svg('<path d="M3.5 8.5l3 3 6-7"/>', 12), send: svg('<path d="M8 13V3M4 7l4-4 4 4"/>') };
  const SECTIONS = [['needs', 'Needs you', 'waiting for your answer'], ['work', 'Working now', 'running a request'], ['rest', 'Finished', 'still open in a tab'], ['closed', 'Closed today', 'saved, with no tab open']];
  const RANGE = { '2h': 'Last 2 hours', '6h': 'Last 6 hours', day: 'Today' };
  const dur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); if (s < 60) return s + ' s'; const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); };
  const clock = (t) => (t ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
  const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const base = (p) => String(p).split('/').pop();
  const put = (id, h) => { const el = $(id); if (!el || A.last[id] === h) return false; const top = el.scrollTop, had = document.activeElement?.closest?.('#' + id + ' [data-agsel]')?.dataset.agsel; A.last[id] = h; el.innerHTML = h; el.scrollTop = top; if (had) el.querySelector('[data-agsel="' + CSS.escape(had) + '"]')?.focus({ preventScroll: true }); return true; };

  // every chat, a tab first; key: what a pick is kept by (a chat keeps it when its tab is closed, or opened again)
  const all = () => [...(A.a?.tabs ?? []).map((t, i) => ({ ...t, key: t.session || 'tab' + t.id, tab: t.id, n: i + 1 })), ...(A.a?.closed ?? []).map((c) => ({ ...c, key: c.session, closed: true }))];
  const section = (x) => (x.closed ? 'closed' : x.kind === 'needs' || x.kind === 'error' ? 'needs' : x.kind === 'work' ? 'work' : 'rest');
  const word = (x, now) => ({ needs: 'Waiting ' + dur(now - x.since), work: 'Working ' + dur(now - x.since), stopped: 'You stopped it ' + clock(x.since), error: 'Stopped by an error ' + clock(x.since), asleep: 'Asleep since ' + clock(x.since), new: 'New, nothing asked yet' })[x.kind] ?? 'Done ' + clock(x.since);
  const stepWords = (s) => s.say || s.arg || (s.label === 'Update Todos' ? 'Updated its to-do list' : s.label);
  const doing = (x) => { if (x.question) return x.question.text; if (x.kind === 'error') return x.why || 'It stopped'; if (x.kind === 'work') return x.doing || 'Reading your message'; return x.said || (x.kind === 'new' ? 'Ready for your first message' : 'No answer was written'); };
  const doneN = (x) => x.todos.filter((t) => t.status === 'done').length;
  const cut = (x) => x.start && x.from && x.from - x.start > 6e4; // older rows are not kept: its counts are "at least"
  const till = (x, t, now) => t.b ?? (t.end === 'asks' ? x.since ?? now : now); // waiting for you is not work
  const worked = (x, now, from = 0) => x.turns.reduce((s, t) => s + Math.max(0, till(x, t, now) - Math.max(t.a, from)), 0);
  const dot = (x) => '<i class="agd ' + x.kind + '"></i>';
  const met = (list) => '<div class="agm">' + list.map(([v, w, c]) => '<div><b' + (c ? ' class="' + c + '"' : '') + '>' + v + '</b><small>' + w + '</small></div>').join('') + '</div>';
  function metrics(x, now) {
    const p = x.ctx && x.ctxUsed != null ? Math.min(100, Math.round((x.ctxUsed / x.ctx) * 100)) : null, plus = cut(x) ? '+' : '';
    return [[dur(worked(x, now)) + plus, 'worked'], [x.steps + plus, 'steps'], [x.todos.length ? doneN(x) + '/' + x.todos.length : '0', 'to-dos'], [x.filesN + (x.add ? ' <i class="add-n">+' + x.add + '</i>' : ''), 'files'],
      [p != null ? p + '%' : x.ctxUsed ? Math.round(x.ctxUsed / 1000) + 'k' : '0', p != null ? 'context' : 'context tokens', p >= 85 ? 'bad' : '']];
  }
  // the to-dos that fit: whole rows around the one it is on, and how many more
  function todos(x, n) {
    if (!x.todos.length) return '<div class="agnone">It made no to-do list.</div>';
    const over = x.todos.length > n, at = x.todos.findIndex((t) => t.status === 'in_progress'), i = over ? Math.max(0, Math.min((at < 0 ? doneN(x) : at) - 1, x.todos.length - n + 1)) : 0;
    return '<ul class="agtodo">' + x.todos.slice(i, over ? i + n - 1 : undefined).map((t) => '<li class="' + t.status + '"><i>' + (t.status === 'done' ? IC.ok : '') + '</i><span title="' + esc(t.text) + '">' + esc(t.text) + '</span></li>').join('') + '</ul>' + (over ? '<div class="agnone">and ' + (x.todos.length - n + 1) + ' more</div>' : '');
  }
  const steps = (list) => list.map((s) => '<div class="' + (s.err ? 'err' : '') + '"><u>' + clock(s.at) + '</u><b>' + esc(s.label) + '</b><span title="' + esc(s.arg) + '">' + esc(stepWords(s)) + '</span><s>' + (s.err ? 'failed' : s.ms == null ? '' : s.ms < 1000 ? '&lt;1 s' : dur(s.ms)) + '</s></div>').join('');
  // The timeline: a block a request, its bars the steps in it, striped where the rows are not kept. click: its blocks open.
  function track(x, now, first, click) {
    const from = A.range === 'day' ? first : now - (A.range === '6h' ? 6 : 2) * 3600e3, X = (t) => ((Math.max(from, Math.min(now, t)) - from) / (now - from)) * 100, tag = click ? 'button' : 'span';
    const blocks = x.turns.map((t, i) => {
      const b = t.b ?? now; if (b < from) return '';
      const l = X(t.a), w = Math.max(.5, X(b) - l), n = Math.max(1, Math.min(40, Math.round(w * (click ? .9 : .5)))), bins = new Array(n).fill(0), a = Math.max(from, t.a);
      for (const m of x.marks) if (m >= a && m <= b) bins[Math.min(n - 1, Math.floor(((m - a) / Math.max(1, b - a)) * n))]++;
      const top = Math.max(1, ...bins), cls = { work: 'work', asks: 'needs', done: 'done', open: 'done', error: 'error', stuck: 'error', limit: 'error' }[t.end] ?? 'stopped';
      return '<' + tag + ' class="agb ' + cls + (click && A.turn === i ? ' on' : '') + '"' + (click ? ' data-agturn="' + i + '" aria-label="The request from ' + esc(clock(t.a) + ' to ' + (t.b ? clock(t.b) : 'now')) + '"' : '') + ' style="left:' + Math.min(l, 99.5).toFixed(2) + '%;width:' + w.toFixed(2) + '%">' + (w > 1 ? bins.map((v) => '<i style="height:' + (v ? 25 + (v / top) * 75 : 0).toFixed(0) + '%"></i>').join('') : '') + '</' + tag + '>';
    }).join('');
    const old = cut(x) && x.from > from ? '<span class="agb old" style="left:' + X(x.start).toFixed(2) + '%;width:' + (X(x.from) - X(x.start)).toFixed(2) + '%"></span>' : '';
    return '<div class="agt"><div class="trk">' + blocks + old + '</div><div class="ax"><span>' + clock(from) + '</span><span>' + (click ? 'Click a block to see that request' : RANGE[A.range]) + '</span><span>' + clock(now) + '</span></div></div>';
  }

  // ---- the right side: cards that are clicks ----
  function card(x, now, first) {
    const asks = section(x) === 'needs', hot = asks || x.kind === 'work', on = x.key === A.sel;
    return '<div class="agc' + (asks ? ' asks' : hot ? ' tall' : '') + (on ? ' on' : '') + '" role="button" tabindex="0" aria-pressed="' + on + '" data-agsel="' + esc(x.key) + '"><div class="top">' + dot(x) + '<b>' + esc(word(x, now)) + '</b><span>' + (x.closed ? '' : 'tab ' + x.n) + '</span><em>' + (on ? 'Shown' : IC.go) + '</em></div><h5>' + esc(x.title) + '</h5>'
      + (hot ? '<p>' + esc(doing(x)) + '</p>' + (asks ? '' : '<div class="mid">' + (x.todos.length ? todos(x, 6) : '<div class="agsteps">' + steps(x.acts.filter((a) => a.k === 'step').slice(-5)) + '</div>') + '</div>') : '') + met(metrics(x, now).slice(0, hot ? 5 : 4)) + track(x, now, first, false) + '</div>';
  }
  function drawCards(l, now, first) {
    const el = A.a.elsewhere ? ' · ' + A.a.elsewhere + ' more open in another window' : '';
    const cards = new Map(l.map((x) => [x.key, card(x, now, first)]));
    // the same cards in the same places: only those that changed are drawn again, so a hover, a focus and a dot's beat go on
    const shape = JSON.stringify([A.find, A.a.elsewhere, SECTIONS.map(([k]) => l.filter((x) => section(x) === k).map((x) => x.key))]);
    if (shape === A.shape && $('agcards').firstChild) {
      for (const el of document.querySelectorAll('#agcards .agc')) { const key = el.dataset.agsel, h = cards.get(key); if (!h || A.cards.get(key) === h) continue; const had = document.activeElement === el, t = document.createElement('template'); t.innerHTML = h; const fresh = t.content.firstChild; el.replaceWith(fresh); if (had) fresh.focus({ preventScroll: true }); }
      A.cards = cards; return;
    }
    A.shape = shape; A.cards = cards; delete A.last.agcards;
    put('agcards', SECTIONS.map(([k, w, why]) => {
      const list = l.filter((x) => section(x) === k); if (!list.length) return '';
      return '<section><div class="agsec"><h3>' + w + '</h3><i>' + list.length + '</i><span>' + why + (k === 'closed' ? el : '') + '</span></div><div class="aggrid">' + list.map((x) => cards.get(x.key)).join('') + '</div></section>';
    }).join('') || '<div class="agnone pad">' + (A.find ? 'No chat matches “' + esc(A.find) + '”.' : 'No chats yet today. New agent starts one.') + '</div>');
  }

  // ---- the left side: the chat you picked, and today ----
  const btn = (act, w, cls = '') => '<button class="btn sm' + cls + '" data-agact="' + act + '">' + w + '</button>';
  function buttons(x) {
    if (x.closed) return btn('reopen', 'Reopen', ' pri');
    if (x.kind === 'asleep') return btn('open', 'Wake', ' pri');
    return btn('open', 'Open chat', x.question && !x.question.more ? '' : ' pri') + (x.kind === 'work' ? btn('stop', Date.now() < A.sure ? 'Stop it?' : 'Stop', Date.now() < A.sure ? ' bad' : '') : x.canSleep ? btn('sleep', 'Sleep') : '');
  }
  function question(x) {
    const q = x.question, sent = A.sent === x.key + ':' + q.id;
    return '<div class="agq"><b>' + (sent ? 'Answer sent' : q.ask ? 'It asks you' : 'It asks to go on') + '</b><p>' + esc(q.text) + '</p>' + (q.what ? '<code>' + esc(q.what) + '</code>' : '')
      + (q.more ? '<div class="agnone">' + (q.n > 1 ? many(q.n, 'question') + ' together' : 'It takes more than one answer') + ': Open chat to answer.</div>' : '<div class="agopts">' + q.options.map((o) => '<button data-agrow="' + o.row + '"' + (sent ? ' disabled' : '') + '><span>' + esc(o.label) + (o.best ? '<em>Suggested</em>' : '') + '</span>' + (o.about ? '<small>' + esc(o.about) + '</small>' : '') + '</button>').join('') + '</div>') + '</div>';
  }
  const canSay = (x) => !x.closed && !['asleep', 'error'].includes(x.kind) && (!x.question || x.question.typed);
  const sayHint = (x) => (x.closed ? 'Reopen it to send a message' : x.kind === 'asleep' ? 'Wake it to send a message' : x.kind === 'error' ? 'Open the chat to go on' : x.question ? (x.question.typed ? 'Or type your own answer' : 'Pick an answer above') : x.kind === 'work' ? 'Send a message: it reads it after this step' : 'Send this chat its next message');
  function drawPick(x, now, first) {
    $('agpick').classList.toggle('none', !x);
    if (!x) { for (const id of ['agph', 'agpm', 'agpb', 'agpt', 'agsay']) put(id, ''); return; }
    const t = A.turn != null ? x.turns[A.turn] : null;
    put('agph', '<div class="tt"><div class="agsub">' + dot(x) + '<span>' + esc(word(x, now)) + '</span>' + (x.start ? '<span>started ' + clock(x.start) + '</span>' : '') + '<span>' + (x.closed ? 'closed' : 'tab ' + x.n) + '</span>' + (x.model ? '<span>' + esc(shownModel(x.model)) + '</span>' : '') + (x.helpers ? '<span>' + many(x.helpers, 'helper') + '</span>' : '') + '</div><h4 title="' + esc(x.title) + '">' + esc(x.title) + '</h4></div><div class="agacts">' + (t ? btn('whole', 'Whole chat') : '') + buttons(x) + '</div>');
    put('agpm', met(t ? [[dur((t.b ?? now) - t.a), 'this request'], [clock(t.a), 'from'], [t.b ? clock(t.b) : 'now', 'to'], [t.n, 'steps']] : metrics(x, now)));
    const list = (t ? x.acts.filter((a) => a.at >= t.a - 2000 && a.at <= (t.b ?? now) + 2000) : x.acts).filter((a) => a.k === 'step');
    const files = x.files.length ? '<div class="agfiles">' + x.files.slice(-5).reverse().map((f) => '<div title="' + esc(f.name) + '"><span>' + esc(base(f.name)) + '</span><b class="add-n">+' + f.add + '</b><b class="del-n">−' + f.del + '</b></div>').join('') + '</div>' + (x.filesN > 5 ? '<div class="agnone">and ' + (x.filesN - 5) + ' more</div>' : '') : '<div class="agnone">No files changed.</div>';
    const asking = x.question && !t;
    const words = asking ? x.said || 'Nothing before the question' : t ? t.ask ?? 'Not kept: this message is older than the rows a chat saves.' : doing(x);
    if (put('agpb', (asking ? question(x) : '') + '<div class="l"><h4>' + (t ? 'You asked' : asking ? 'It said before' : x.kind === 'work' ? 'Now' : x.kind === 'error' ? 'Why it stopped' : 'It said last') + '</h4><p>' + esc(words) + '</p><h4>' + (t ? 'Its steps' : 'Last steps') + '</h4><div class="agsteps" id="agsteps">' + (steps(list) || '<div class="agnone">' + (t && t.n ? 'Older than the newest steps kept here: Open chat shows them.' : 'No steps.') + '</div>') + '</div></div><div class="r"><h4>To-dos' + (x.todos.length ? '<span>' + doneN(x) + ' of ' + x.todos.length + '</span>' : '') + '</h4>' + todos(x, asking ? 6 : 8) + (asking ? '' : '<h4>Files changed</h4>' + files) + '</div>')) { const s = $('agsteps'); if (s) s.scrollTop = s.scrollHeight; }
    $('agsteps')?.classList.toggle('more', $('agsteps').scrollHeight > $('agsteps').clientHeight + 2); // older steps above: the edge fades
    put('agpt', track(x, now, first, true));
    // the message box is made again only for another chat or state, so what you type stays as the page redraws
    const can = canSay(x), key = x.key + ':' + can + ':' + sayHint(x);
    if (A.sayFor !== key) { const same = A.sayFor?.startsWith(x.key + ':true') && can, typed = same ? $('agin')?.value ?? '' : ''; const focus = same && document.activeElement?.id === 'agin'; A.sayFor = key; delete A.last.agsay; put('agsay', '<input id="agin" autocomplete="off" aria-label="Message" placeholder="' + esc(sayHint(x)) + '"' + (can ? '' : ' disabled') + '><button class="btn pri" data-agact="send"' + (can ? '' : ' disabled') + '>' + IC.send + 'Send</button>'); if (typed) $('agin').value = typed; if (focus) $('agin').focus(); }
  }
  function drawDay(l, now, day0, first) {
    const H = []; for (let t = new Date(first).setMinutes(0, 0, 0); t <= now; t += 3600e3) H.push([t, l.reduce((s, x) => s + x.turns.reduce((q, u) => q + Math.max(0, Math.min(till(x, u, now), t + 3600e3) - Math.max(u.a, t)), 0), 0)]);
    const top = Math.max(1, ...H.map((h) => h[1])), plus = l.some(cut) ? '+' : '', add = l.reduce((s, x) => s + x.add, 0);
    put('agday', '<div class="agsec"><h3>Today in numbers</h3><span>' + (plus ? 'all chats together · + means at least' : 'all chats together') + '</span></div><div class="d">' + met([[dur(l.reduce((s, x) => s + worked(x, now, day0), 0)) + plus, 'worked in all'], [l.length, 'chats'], [l.reduce((s, x) => s + x.steps, 0) + plus, 'steps'], [l.reduce((s, x) => s + x.filesN, 0) + (add ? ' <i class="add-n">+' + add + '</i>' : ''), 'files']])
      + '<div class="hb" role="img" aria-label="Time worked in each hour">' + H.map(([t, v], i) => '<div><i style="height:' + (v ? Math.max(4, (v / top) * 100) : 0).toFixed(0) + '%"></i><u>' + ((H.length - 1 - i) % 3 === 0 ? clock(t).replace(':00', '') : '') + '</u></div>').join('') + '</div></div>');
  }

  function draw() {
    // never while the mouse is down: a card drawn again between the press and the letting go would lose the click
    if (!A.a || !$('agcards') || A.down) return;
    // drawn to the 10 seconds, so a second that changes nothing you can read draws nothing
    const now = Math.floor(A.a.now / 1e4) * 1e4, every = all(), l = every.filter((x) => !A.find || x.title.toLowerCase().includes(A.find.toLowerCase())), day0 = new Date(now).setHours(0, 0, 0, 0);
    // the page opens on what needs you; after that, on what you picked
    const asks = every.find((x) => section(x) === 'needs');
    if (!A.opened && asks) A.sel = asks.key;
    A.opened = true;
    if (!every.some((x) => x.key === A.sel)) { A.sel = (asks ?? every.find((x) => x.kind === 'work') ?? every.find((x) => x.tab === A.a.active) ?? every[0])?.key ?? null; A.turn = null; }
    const first = Math.min(now - 3600e3, ...every.flatMap((x) => x.turns.map((t) => Math.max(t.a, day0)))), n = (k) => every.filter((x) => section(x) === k).length;
    put('agsum', [n('needs') ? n('needs') + ' waiting on you' : 'Nothing waits on you', n('work') + ' working', n('rest') + ' finished', n('closed') + ' closed today'].join(' · '));
    for (const b of document.querySelectorAll('[data-agrange]')) { b.classList.toggle('on', b.dataset.agrange === A.range); b.setAttribute('aria-pressed', b.dataset.agrange === A.range); }
    const x = every.find((y) => y.key === A.sel); if (x && A.turn != null && !x.turns[A.turn]) A.turn = null;
    drawCards(l, now, first); drawPick(x, now, first); drawDay(every, now, day0, first);
  }
  const pick = (key) => { if (A.sel !== key) { A.turn = null; A.sure = 0; } A.sel = key; keep(); draw(); };
  const act = (x, a) => send({ t: 'tab', op: 'act', id: x.tab, act: a });
  function did(k) {
    if (k === 'new') { newTab(); A.go('chat'); return; }
    const x = all().find((y) => y.key === A.sel); if (!x) return;
    if (k === 'open') { goTab(x.tab); A.go('chat'); }
    else if (k === 'reopen') { if ((A.a.tabs?.length ?? 0) >= A.a.max) { toast(A.a.max + ' chats are open, the most at once. Close one first.'); return; } newTab(x.session); A.go('chat'); }
    else if (k === 'whole') { A.turn = null; draw(); }
    else if (k === 'sleep') { send({ t: 'tab', op: 'sleep', id: x.tab }); toast('It saves and frees its memory; its tab stays'); setTimeout(load, 400); }
    else if (k === 'stop') { if (Date.now() < A.sure) { A.sure = 0; act(x, { do: 'stop' }); toast('Stopping it'); setTimeout(load, 300); } else { A.sure = Date.now() + 4000; setTimeout(draw, 4050); } draw(); }
    else if (k === 'send') {
      const el = $('agin'), text = el?.value.trim(); if (!el || el.disabled) return; if (!text) { el.focus(); return; }
      if (x.question) { A.sent = x.key + ':' + x.question.id; act(x, { do: 'pick', id: x.question.id, text }); } else { act(x, { do: 'say', text }); toast(x.kind === 'work' ? 'Sent: it waits its turn' : 'Sent'); }
      el.value = ''; draw(); setTimeout(load, 300);
    }
  }
  function click(e) {
    A.down = false;
    const t = e.target, r = t.closest('[data-agrange]'); if (r) { A.range = r.dataset.agrange; keep(); draw(); return; }
    const b = t.closest('[data-agturn]'); if (b) { const i = Number(b.dataset.agturn); A.turn = A.turn === i ? null : i; draw(); return; }
    const s = t.closest('[data-agsel]'); if (s) { pick(s.dataset.agsel); return; }
    const o = t.closest('[data-agrow]'); if (o) { const x = all().find((y) => y.key === A.sel); if (x?.question && !o.disabled) { A.sent = x.key + ':' + x.question.id; const el = $('agin'), note = x.question.ask && el && !el.disabled ? el.value.trim() : ''; act(x, { do: 'pick', id: x.question.id, at: 0, row: Number(o.dataset.agrow), ...(note ? { text: note } : {}) }); if (note) el.value = ''; draw(); setTimeout(load, 300); } return; }
    const a = t.closest('[data-agact]'); if (a && !a.disabled) did(a.dataset.agact);
  }
  const load = () => A.getJ('/places/agents').then((a) => {
    if (!Array.isArray(a?.tabs)) return;
    A.a = a;
    // an answer the app did not take (the same question still there a while later) can be sent again
    if (A.sent) { const x = all().find((y) => y.key + ':' + y.question?.id === A.sent); A.sentN = x ? (A.sentN ?? 0) + 1 : 0; if (!x || A.sentN > 5) { A.sent = null; A.sentN = 0; } }
    try { draw(); } catch (e) { console.error('Agents page', e); }
  }).catch(() => {});
  function open(el, { getJ, placeGo }) {
    A.getJ = getJ; A.go = placeGo; A.opened = false;
    if (!el.firstChild) {
      el.innerHTML = '<div class="pane-h"><h2>Agents</h2><span class="sub" id="agsum">Reading your chats</span><span class="sp"></span><label class="agfind">' + IC.find + '<input id="agfind" autocomplete="off" aria-label="Find a chat" placeholder="Find a chat"></label><div class="seg2" role="group" aria-label="Timeline">' + [['2h', '2 hours'], ['6h', '6 hours'], ['day', 'Today']].map(([k, w]) => '<button data-agrange="' + k + '">' + w + '</button>').join('') + '</div><button class="btn pri sm" data-agact="new">' + I.plus + 'New agent</button></div>'
        + '<div class="agboard"><div class="agleft"><div class="agsec"><h3>The chat you picked</h3><span>answer it or send it a message here</span></div><section id="agpick"><header id="agph"></header><div id="agpm"></div><div id="agpb"></div><div id="agpt"></div><div id="agsay"></div></section><section id="agday"></section></div><div class="agright"><div class="aghint">Click a card to show that chat on the left</div><div id="agcards"></div></div></div>';
      el.addEventListener('click', click);
      el.addEventListener('pointerdown', () => { A.down = true; });
      for (const up of ['pointerup', 'pointercancel']) addEventListener(up, () => setTimeout(() => { if (A.down) { A.down = false; draw(); } }));
      el.addEventListener('input', (e) => { if (e.target.id === 'agfind') { A.find = e.target.value.trim(); draw(); } });
      el.addEventListener('keydown', (e) => {
        if (e.target.id === 'agin' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); did('send'); }
        else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.agc')) { e.preventDefault(); pick(e.target.dataset.agsel); }
      });
    }
    load();
  }
  return { open, load, state: A };
})();
