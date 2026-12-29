// The Sub agents page (24 Dec 2026, the owner: "create a toggleable and tunable hearth code page that controls every aspect of sub
// agent operation"; their picks: everything tunable, a page of its own beside Loops, a new design after their Run Timeline component,
// one set of settings for every chat and loop, and proof: the picture redraws, plus a real test).
// 28 Dec 2026, redesigned (the owner picked "3 · Helpers" of four designs shown on their own saved chats): the page is about the
// helpers. Left: every helper of every saved chat as a card, under its chat: its job, how far it got against the step limit in force
// now (a meter with the limit drawn on it; the limit counts replies, and a helper saved before replies were kept claims nothing), its
// time and how it ended; chips count and filter how they ended. A chat's "On a clock" opens it as before: a lane for the chat's model
// and one for each helper, as it would go with the settings now (or as it ran), what the helpers cost, and the test. Right: the
// helper pressed (its steps, and the settings that decide what it may do, changed right there), or all the settings in their five
// groups, each with what is in force and whether it is the default or yours. Guide: every setting and what it does.
// The data and every change go through /places/subagents (places.mjs); the list of settings is shared/subagent-rules.mjs's.
// Put in before places.js. Every class here starts with sa (ui.html has global .row, .card).
window.SA = (() => {
  const A = { d: null, el: null, getJ: null, postJ: null, group: 'first', view: 'now', guide: false, run: null, sure: false, busy: false, last: {}, say: '', sayAt: 0, lane: null, end: 'all', pick: null, clock: false };
  try { const k = JSON.parse(localStorage.getItem('subagents-page') || '{}'); if (typeof k.group === 'string') A.group = k.group; if (k.view === 'ran') A.view = 'ran'; if (typeof k.end === 'string') A.end = k.end; } catch {}
  const keep = () => { try { localStorage.setItem('subagents-page', JSON.stringify({ group: A.group, view: A.view, end: A.end })); } catch {} };
  const svg = (d, n = 16) => '<svg viewBox="0 0 16 16" width="' + n + '" height="' + n + '" aria-hidden="true">' + d + '</svg>';
  const IC = {
    sub: svg('<circle cx="4" cy="3.5" r="1.6"/><circle cx="12" cy="8" r="1.6"/><circle cx="4" cy="12.5" r="1.6"/><path d="M4 5.1v5.8M5.6 3.5H9a3 3 0 0 1 3 2.9M5.6 12.5H9a3 3 0 0 0 3-2.9"/>'),
    main: svg('<path d="M8 1.8v2.6M8 11.6v2.6M1.8 8h2.6M11.6 8h2.6M3.6 3.6l1.9 1.9M10.5 10.5l1.9 1.9M12.4 3.6l-1.9 1.9M5.5 10.5l-1.9 1.9"/>'),
    explore: svg('<circle cx="7" cy="7" r="4"/><path d="M10 10l3.5 3.5"/>'), lookup: svg('<path d="M3 4h10M3 8h6M3 12h8"/>'), general: svg('<path d="M10.5 3.5l2 2-7 7-2.5.5.5-2.5zM9 5l2 2"/>'),
    play: svg('<path d="M5 3.5v9l7-4.5z" fill="currentColor" stroke="none"/>', 12), stop: svg('<rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" stroke="none"/>', 12),
    left: svg('<path d="M10 3.5 5.5 8l4.5 4.5"/>', 12), clock: svg('<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>', 12),
    book: svg('<path d="M3 3.5h4a1.5 1.5 0 0 1 1 .5 1.5 1.5 0 0 1 1-.5h4v9H9a1 1 0 0 0-1 .5 1 1 0 0 0-1-.5H3zM8 4v9"/>', 14), back: svg('<path d="M4.5 6.5h5a3 3 0 0 1 0 6H7M4.5 6.5l2.5-2.5M4.5 6.5 7 9"/>', 13),
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const q = (s) => A.el?.querySelector(s);
  const put = (sel, h) => { const e = q(sel); if (!e || A.last[sel] === h) return false; const top = e.scrollTop; A.last[sel] = h; e.innerHTML = h; e.scrollTop = top; return true; };
  const clockOf = (s) => { const t = Math.max(0, Math.round(s)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const dur = (s) => (s < 60 ? (Math.round(s * 10) / 10) + ' s' : s < 3600 ? Math.floor(s / 60) + ' min ' + String(Math.round(s % 60)).padStart(2, '0') + ' s' : Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min');
  const tok = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));
  const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const when = (t) => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const specOf = (k) => A.d.spec.find((x) => x.key === k);
  const mine = (k) => A.d.own.includes(k);
  const shown = (s, v) => (s.type === 'switch' ? (v ? 'On' : 'Off') : s.type === 'choice' ? Math.round(v / 1024) + 'k' : s.type === 'set' ? v.length + ' of ' + s.choices.length : String(v));
  const say = (t) => { A.say = t; A.sayAt = Date.now(); (window.toast || (() => {}))(t); };

  // ---- the picture: one run on a clock ------------------------------------------------------------------------------------------
  // where a lane's click leads: the group whose settings moved, or would move, that part
  const groupOf = (l) => (l.main ? 'remind' : !l.sent ? (l.first && !/helpers are off$/.test(l.why || '') ? 'first' : 'kinds') : l.waited > 0 ? 'atOnce' : l.cutAt ? 'kinds' : l.first ? 'first' : 'kinds');
  function timeline() {
    const r = A.d.run;
    if (!r) return '<div class="sa-none"><b>No run with sub agents yet</b><span>When a chat or a loop here has used helpers, its newest run is drawn here. The Test button sends one now.</span></div>';
    const ran = A.view === 'ran', hs = r.lanes.filter((l) => !l.main), main = r.lanes.find((l) => l.main);
    const endOf = (l) => Math.max(l.was ? l.was.start + l.was.took : 0, l.sent === false ? 0 : l.start + l.took);
    const span = Math.max(10, ...hs.map(endOf)) * 1.06, pct = (s) => Math.max(0, Math.min(100, (s / span) * 100));
    const ticks = Array.from({ length: 5 }, (_, i) => (span / 5) * i);
    const axis = '<div class="sa-ax"><span class="sa-axl">' + (ran ? 'As it ran' : A.d.run.changed ? 'With your settings' : 'The same as it ran') + '</span><div class="sa-axt">' + ticks.map((t) => '<i style="left:' + pct(t) + '%">' + clockOf(t) + '</i>').join('') + '</div></div>';
    const grid = ticks.map((t) => '<u style="left:' + pct(t) + '%"></u>').join('');
    const lane = (l) => {
      let bars = '', note = '';
      if (l.main) {
        const steps = l.steps.filter((x) => x.at <= span);
        bars = steps.map((x) => '<s class="sa-dot' + (x.error ? ' bad' : x.look ? ' look' : '') + '" style="left:' + pct(x.at) + '%" title="' + esc(clockOf(x.at) + ' · ' + x.label + (x.arg ? ' ' + x.arg : '')) + '"></s>').join('')
          + (ran ? '' : (l.reminders || []).filter((m) => m.at <= span).map((m) => '<b class="sa-rem" style="left:' + pct(m.at) + '%" title="A reminder to use its helpers, after ' + m.after + ' looks in a row"></b>').join(''));
        const later = l.steps.length - steps.length;
        note = many(l.steps.length, 'step') + ' of its own' + (later > 0 ? ' · ' + later + ' after this clock' : '') + (!ran && (l.reminders || []).length ? ' · ' + many(l.reminders.length, 'reminder') : '');
      } else {
        const w = l.was, off = !ran && l.sent === false, t = ran ? w : l;
        const marks = (from, took) => l.trail.filter((x) => x.at >= from && x.at <= from + took).map((x) => '<em style="left:' + (took ? ((x.at - from) / took) * 100 : 0) + '%"' + (x.error ? ' class="bad"' : '') + '></em>').join('');
        if (off) bars = '<span class="sa-bar ghost" style="left:' + pct(w.start) + '%;width:' + Math.max(0.6, pct(w.took)) + '%"></span>';
        else {
          if (!ran && l.waited > 0) bars += '<span class="sa-bar wait" style="left:' + pct(w.start) + '%;width:' + Math.max(0.6, pct(l.start - w.start)) + '%"><i>Waiting ' + dur(l.waited) + '</i></span>';
          bars += '<span class="sa-bar' + (l.going ? ' going' : '') + '" style="left:' + pct(t.start) + '%;width:' + Math.max(0.6, pct(t.took)) + '%">' + marks(t.start, t.took) + '<i>' + dur(t.took) + '</i></span>';
          if (!ran && l.cutAt) bars += '<span class="sa-bar ghost" style="left:' + pct(l.start + l.took) + '%;width:' + Math.max(0.4, pct(w.start + w.took - l.start - l.took)) + '%"></span><b class="sa-cut" style="left:' + pct(l.start + l.took) + '%" title="It stops at its limit of ' + l.cutAt + ' steps"></b>';
        }
        note = off ? 'Not sent: ' + l.why : (ran ? w.steps : l.steps) + ' calls · ' + tok(ran ? w.tokens : l.tokens) + ' tokens' + (!ran && l.cutAt ? ' · stops at its limit of ' + l.cutAt + (l.report ? ', then writes its report' : ', with no report') : !ran && l.longer ? ' · would go on past where its limit stopped it' : !ran && l.unknown ? ' · its replies were not kept: a lower limit may stop it sooner' : l.reason === 'limit' ? ' · stopped at its limit' : l.going ? ' · working' : '');
      }
      const g = groupOf(l), on = A.lane === l.id;
      return '<button class="sa-ln' + (l.main ? ' main' : '') + (!ran && l.sent === false ? ' off' : '') + (on ? ' on' : '') + '" data-sa="lane" data-a="' + esc(l.id) + '" data-b="' + g + '" title="Shows its settings: ' + esc(A.d.groups.find((x) => x.id === g).name) + '">'
        + '<span class="sa-who"><span class="sa-ic ' + (l.main ? 'main' : l.kind) + '">' + (IC[l.main ? 'main' : l.kind] || IC.general) + '</span><span class="sa-nm"><b>' + esc(l.name) + '</b><small>' + esc(l.role + (l.first ? ' · sent first' : '')) + '</small></span></span>'
        + '<span class="sa-tr">' + grid + bars + '</span><span class="sa-nt">' + esc(note) + '</span></button>';
    };
    const t = r.totals, first = !ran && t.firstDone > 0 && t.firstDone <= span ? '<div class="sa-first' + (pct(t.firstDone) > 78 ? ' end' : '') + '" style="left:calc(var(--sa-who) + (100% - var(--sa-who)) * ' + (pct(t.firstDone) / 100) + ')"><i>the model’s first step</i></div>' : '';
    return axis + '<div class="sa-lanes">' + [main, ...hs].filter(Boolean).map(lane).join('') + first + '</div>' + detail(r, ran);
  }
  // what the picked lane did, call by call (a helper's trail, the model's own steps): the first helper when none is picked
  function detail(r, ran) {
    const l = r.lanes.find((x) => x.id === A.lane) || r.lanes.find((x) => !x.main) || r.lanes[0];
    if (!l) return '';
    const rows = l.main ? l.steps.map((x) => ({ at: x.at, label: x.label, arg: x.arg, error: x.error })) : l.trail;
    const cut = !ran && !l.main && l.cutStep ? l.cutStep : null, MOST = 90;
    const list = rows.slice(0, MOST).map((x, i) => '<li class="' + (x.error ? 'bad' : '') + (cut && i >= cut ? ' cut' : '') + '"><span>' + clockOf(x.at) + '</span><b>' + esc(x.label) + '</b><em>' + esc(x.arg || '') + '</em></li>').join('');
    const what = l.main ? many(l.steps.length, 'step') + ' of its own' : (l.was ? l.was.steps : l.steps) + ' calls in ' + dur(l.was ? l.was.took : l.took) + (cut ? ' · with your settings it stops after call ' + cut : '');
    return '<div class="sa-det"><h4><b>' + esc(l.name) + '</b><span>' + esc(l.role + (l.first ? ' · sent first' : '') + ' · ' + what) + '</span></h4>' + (list ? '<ol>' + list + '</ol>' : '<p>Nothing was recorded of its steps.</p>') + (rows.length > MOST ? '<p>… and ' + (rows.length - MOST) + ' more.</p>' : '') + '</div>';
  }
  const head = () => {
    const d = A.d, n = d.own.length, all = helpers(), done = all.filter((h) => h.reason === 'done').length;
    return '<span class="sa-hi">' + IC.sub + '</span><div class="sa-ht"><h2>Sub agents<span class="sa-chip ' + (d.on ? 'ok' : 'off') + '">' + (d.on ? 'On' : 'Off') + '</span></h2><p>' + (d.on ? 'Helpers that search and work beside the chat’s model' : 'Off: the model works alone. The settings wait until it is on.') + ' · ' + (n ? many(n, 'setting') + ' of yours' : 'every setting is the default') + '</p></div>'
      + '<span class="sa-sp"></span>' + (all.length ? '<div class="sa-big"><small>finished by<br>themselves</small><b>' + done + ' of ' + all.length + '</b></div>' : '')
      + '<button class="sa-sw' + (d.on ? ' on' : '') + '" role="switch" aria-checked="' + d.on + '" data-sa="master" aria-label="Sub agents" title="Turn sub agents ' + (d.on ? 'off' : 'on') + ' for the chat shown and from now on"><i></i></button>';
  };
  const bar = () => {
    const d = A.d, t = d.test;
    const runs = '<select class="sa-sel" data-sa="run" aria-label="Which run">' + (t ? '<option value="test"' + (A.run === 'test' ? ' selected' : '') + '>Test run' + (t.going ? ' · going' : ' · ' + when(t.started)) + '</option>' : '')
      + (d.run && !d.run.test && !d.runs.some((r) => r.id === d.run.id) ? '<option value="' + esc(d.run.id) + '" selected>' + esc(when(d.run.at) + ' · ' + d.run.title) + '</option>' : '') + d.runs.map((r) => '<option value="' + esc(r.id) + '"' + (d.run && !d.run.test && d.run.id === r.id ? ' selected' : '') + '>' + esc(when(r.at) + ' · ' + many(r.helpers, 'helper') + ' · ' + r.title) + '</option>').join('') + (d.runs.length || t ? '' : '<option>No run with sub agents yet</option>') + '</select>';
    const seg = '<span class="sa-seg" role="group" aria-label="Which picture"><button data-sa="view" data-a="now" aria-pressed="' + (A.view === 'now') + '">With your settings</button><button data-sa="view" data-a="ran" aria-pressed="' + (A.view === 'ran') + '">As it ran</button></span>';
    const test = t?.going ? '<button class="sa-btn warn" data-sa="teststop">' + IC.stop + 'Stop the test</button>'
      : A.sure ? '<span class="sa-sure">Uses a server for a few minutes.<button class="sa-btn pri" data-sa="testgo">' + IC.play + 'Run it</button><button class="sa-btn" data-sa="testno">Cancel</button></span>'
        : '<button class="sa-btn" data-sa="test" title="One small request that only looks, with helpers, on your servers: what really happens with these settings">' + IC.play + 'Test on a server</button>';
    if (!A.clock) return chips() + '<span class="sa-sp"></span><button class="sa-btn' + (A.guide ? ' on' : '') + '" data-sa="guide" aria-pressed="' + A.guide + '">' + IC.book + 'Guide</button>' + test;
    return '<button class="sa-btn" data-sa="cards" title="Back to every helper">' + IC.left + 'Every helper</button>' + runs + seg + '<span class="sa-sp"></span><button class="sa-btn' + (A.guide ? ' on' : '') + '" data-sa="guide" aria-pressed="' + A.guide + '">' + IC.book + 'Guide</button>' + test;
  };
  const foot = () => {
    const r = A.d.run, t = A.d.test;
    const legend = '<span><i class="k main"></i>The model’s step</span><span><i class="k help"></i>A helper at work</span><span><i class="k wait"></i>Waiting its turn</span><span><i class="k ghost"></i>Not sent, or cut</span><span><i class="k rem"></i>Reminder</span>';
    const from = !r ? '' : r.test ? (t?.going ? 'A real test, going now' : t?.error ? 'The test could not run: ' + t.error : 'A real test, ' + when(r.at) + (t?.why && t.why !== 'done' ? ' · ' + t.why : '')) : 'From your chat of ' + when(r.at) + ' · “' + r.title + '”';
    return '<div class="sa-leg">' + legend + '</div><span class="sa-from" title="' + esc(from) + '">' + esc(from) + '</span>';
  };

  // ---- the settings of one group ----------------------------------------------------------------------------------------------
  function control(s) {
    const v = A.d.values[s.key], k = esc(s.key), dis = A.busy ? ' disabled' : '';
    if (s.type === 'switch') return '<button class="sa-sw' + (v ? ' on' : '') + '" role="switch" aria-checked="' + Boolean(v) + '" data-sa="flip" data-a="' + k + '" aria-label="' + esc(s.label) + '"' + dis + '><i></i></button>';
    if (s.type === 'number') return '<span class="sa-num"><button data-sa="step" data-a="' + k + '" data-b="-1" aria-label="Less"' + (v <= s.min ? ' disabled' : dis) + '>−</button><input data-sa-in="' + k + '" value="' + v + '" inputmode="numeric" aria-label="' + esc(s.label) + '" size="3"' + dis + '><button data-sa="step" data-a="' + k + '" data-b="1" aria-label="More"' + (v >= s.max ? ' disabled' : dis) + '>+</button><em>' + esc(s.unit || '') + '</em></span>';
    if (s.type === 'choice') return '<span class="sa-seg small">' + s.choices.map((c) => '<button data-sa="pick" data-a="' + k + '" data-b="' + c + '" aria-pressed="' + (c === v) + '"' + dis + '>' + Math.round(c / 1024) + 'k</button>').join('') + '</span>';
    return '<span class="sa-set">' + s.choices.map((c) => '<button data-sa="tool" data-a="' + k + '" data-b="' + esc(c) + '" aria-pressed="' + v.includes(c) + '"' + dis + '>' + esc(c) + '</button>').join('') + '</span>';
  }
  // one setting, its control and its words: the settings card's rows, and the picked helper's "What decides it", both use it
  const row = (s) => {
    const own = mine(s.key), wide = s.type === 'set';
    return '<div class="sa-row' + (wide ? ' wide' : '') + (own ? ' own' : '') + '"><div class="sa-rl"><b>' + esc(s.label) + '</b></div>'
      + '<div class="sa-rc">' + control(s) + '</div><p><span class="sa-tag' + (own ? ' own' : '') + '">' + (own ? 'Yours' : 'Default') + '</span>' + (own ? '<button class="sa-rs" data-sa="reset" data-a="' + esc(s.key) + '" title="Back to ' + esc(shown(s, s.def)) + '" aria-label="Back to the default">' + IC.back + '</button>' : '') + esc(s.about) + (s.type === 'number' ? ' <i>' + s.min + ' to ' + s.max + ', default ' + s.def + '.</i>' : '') + '</p></div>';
  };
  function controls() {
    const d = A.d, g = d.groups.find((x) => x.id === A.group) || d.groups[0];
    const rows = d.spec.filter((s) => s.group === g.id).map(row).join('');
    const kinds = g.id !== 'kinds' ? '' : '<div class="sa-kinds"><h4>Which model each kind uses</h4><p>Set in Profiles, for helpers, look-ups and reviews.</p><button class="sa-btn" data-sa="profiles">Open Profiles</button>'
      + (d.kinds.length ? '<h4>Kinds of your own</h4>' + d.kinds.map((k) => '<div class="sa-own"><b>' + esc(k.kind) + '</b><small>' + esc([k.model && k.model !== 'main' ? 'on ' + k.model : 'on the chat’s model', k.tools ? 'tools: ' + k.tools : '', k.mode ? 'mode: ' + k.mode : '', k.isolation ? 'its own copy of the repo' : '', k.from].filter(Boolean).join(' · ')) + '</small></div>').join('') + '<p>From your agent files. They keep working as they are; a general helper’s step limit is theirs too.</p>' : '') + '</div>';
    return '<div class="sa-tabs" role="tablist">' + d.groups.map((x) => { const n = d.spec.filter((s) => s.group === x.id && mine(s.key)).length; return '<button role="tab" aria-selected="' + (x.id === g.id) + '" data-sa="group" data-a="' + x.id + '" title="' + esc(x.name + (n ? ' · ' + many(n, 'setting') + ' of yours' : '')) + '">' + esc(x.tab || x.name) + (n ? '<i>' + n + '</i>' : '') + '</button>'; }).join('') + '</div>'
      + '<p class="sa-about">' + esc(g.about) + '</p><div class="sa-rows">' + rows + kinds + '</div>';
  }
  // the run's costs, one line under the picture's bar (with the settings now; "was" when they moved)
  function stats() {
    const r = A.d.run; if (!r) return '';
    const t = r.totals, ran = A.view === 'ran';
    const one = (k, now, was) => '<span><small>' + k + '</small><b>' + now + (!ran && was && was !== now ? '<em>was ' + was + '</em>' : '') + '</b></span>';
    return one('Helpers sent', t.sent + ' of ' + t.of) + one('Their time, added up', dur(ran ? t.wasSecs : t.secs), dur(t.wasSecs)) + one('Tokens they wrote', tok(ran ? t.wasTokens : t.tokens), tok(t.wasTokens))
      + one('Before the model’s first step', (ran ? t.wasFirstDone : t.firstDone) ? dur(ran ? t.wasFirstDone : t.firstDone) : 'no wait', t.wasFirstDone ? dur(t.wasFirstDone) : 'no wait')
      + (t.wait && !ran ? one('Waiting their turn', dur(t.wait)) : '');
  }
  // under the settings: what was put back, how many are yours, and back to the defaults
  function settingsFoot() {
    const d = A.d;
    const probs = d.problems.length ? '<div class="sa-prob"><b>Put back to its default</b>' + d.problems.map((p) => '<span>' + esc(p) + '</span>').join('') + '</div>' : '';
    return probs + '<div class="sa-tf"><span>' + (d.own.length ? many(d.own.length, 'setting') + ' of yours' : 'Every setting is the default') + ' · saved for this Mac, in force within 2 s</span>' + (d.own.length ? '<button class="sa-btn" data-sa="resetall">' + IC.back + 'Back to defaults</button>' : '') + '</div>';
  }

  // ---- every helper, as a card ------------------------------------------------------------------------------------------------
  // how a helper ended, in words and one colour each: green finished, amber its step limit, grey you, red stuck or an error
  const END = [['done', 'Finished', 'ok'], ['limit', 'At its step limit', 'lim'], ['interrupted', 'Stopped by you', 'you'], ['stuck', 'Stuck', 'bad'], ['error', 'An error', 'bad']];
  const endOf = (r) => END.find((e) => e[0] === r) || ['', 'Not saved', 'you'];
  // free text cut to whole words (the house: no ellipsis in the page's styles); a long path to its folder and file
  const words = (t, n) => { t = String(t ?? '').replace(/\s+/g, ' ').trim(); return t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '') + ' …'; };
  const tail = (t) => { t = String(t ?? ''); if (t.length <= 46) return t; const m = /([^/\s]+\/[^/\s]+)(,.*)?$/.exec(t); return m ? '…/' + m[1] + (m[2] || '') : words(t, 44); };
  const helpers = () => (A.d?.helpers ?? []).flatMap((r) => r.helpers.map((h) => ({ ...h, key: r.id + '/' + h.id, chatId: r.id, chat: r.title, chatAt: r.at })));
  // its replies against the step limit in force now (the limit counts replies, not calls: a helper's calls can be many more);
  // a helper saved before its replies were kept shows its calls, and no limit is claimed
  function meter(h, big) {
    const lim = A.d.values[h.kind + '.steps'], used = h.stepReplies ?? h.replies, cls = big ? ' big' : '';
    if (!Number.isFinite(used) || !Number.isFinite(lim)) return '<div class="sa-m' + cls + '"><span class="sa-mt"><i class="' + endOf(h.reason)[2] + '" style="width:100%"></i></span><small>' + many(h.steps, 'call') + ' · its replies were not kept</small></div>';
    const span = Math.max(lim, used) * 1.08;
    return '<div class="sa-m' + cls + '"><span class="sa-mt"><i class="' + endOf(h.reason)[2] + '" style="width:' + (used / span) * 100 + '%"></i><b style="left:' + (lim / span) * 100 + '%" title="Its step limit now: ' + lim + '"></b></span><small><em>' + used + '</em> of ' + lim + ' replies'
      + (used >= lim ? ' · the limit now stops it here' : h.reason === 'limit' ? ' · stopped at an older limit; ' + lim + ' now' : '') + '</small></div>';
  }
  function chips() {
    const all = helpers(), n = (k) => all.filter((h) => h.reason === k).length;
    const one = (k, label, cls, c) => '<button class="sa-chp' + (A.end === k ? ' on' : '') + '" data-sa="end" data-a="' + k + '" aria-pressed="' + (A.end === k) + '">' + (cls ? '<i class="' + cls + '"></i>' : '') + esc(label) + '<em>' + c + '</em></button>';
    return all.length ? one('all', 'Every helper', '', all.length) + END.filter(([k]) => n(k)).map(([k, w, c]) => one(k, w, c, n(k))).join('') : '';
  }
  function wall() {
    const all = helpers();
    if (!all.length) return '<div class="sa-none"><b>No helper has worked here yet</b><span>When a chat or a loop here uses helpers, each one is shown here with how it ended. The Test button sends some now.</span></div>';
    const list = all.filter((h) => A.end === 'all' || h.reason === A.end);
    if (!list.length) return '<div class="sa-none"><b>None of these</b><span>No helper of yours ended this way.</span></div>';
    let chat = null, out = '';
    for (const h of list) {
      if (h.chatId !== chat) { chat = h.chatId; out += '<h4 class="sa-chat"><b>' + esc(words(h.chat, 90)) + '</b><span>' + esc(when(h.chatAt)) + '</span><button class="sa-btn" data-sa="clock" data-a="' + esc(h.chatId) + '" title="This chat’s helpers on a clock, with your settings">' + IC.clock + 'On a clock</button></h4>'; }
      out += '<button class="sa-hc' + (A.pick === h.key ? ' on' : '') + '" data-sa="pickh" data-a="' + esc(h.key) + '"><span class="sa-hct"><span class="sa-ic ' + esc(h.kind) + '">' + (IC[h.kind] || IC.general) + '</span><b>' + esc(words(h.name, 64)) + '</b></span>'
        + meter(h) + '<span class="sa-hcf"><span class="sa-end ' + endOf(h.reason)[2] + '">' + esc(endOf(h.reason)[1]) + '</span><span>' + esc(h.role + (h.first ? ' · sent first' : '')) + '</span><span>' + dur(h.took) + '</span></span></button>';
    }
    return out;
  }
  // the helper pressed: what it did, and the settings that decide what it may do (its kind, its step limit, its report, how it was sent)
  function picked() {
    const h = helpers().find((x) => x.key === A.pick);
    if (!h) return null;
    const spec = (k) => A.d.spec.find((x) => x.key === k);
    const keys = [h.kind + '.on', h.kind + '.steps', h.kind === 'explore' ? 'explore.tools' : null, 'report.atLimit', 'report.limitSteps', h.first ? 'first.on' : 'remind.first'].filter((k) => k && spec(k));
    const r = A.d.run, lane = r && !r.test && r.id === h.chatId ? r.lanes.find((l) => l.id === h.id) : null, trail = lane?.trail ?? null, MOST = 60;
    const steps = !trail ? '<p class="sa-about">Reading its steps…</p>' : !trail.length ? '<p class="sa-about">Nothing was recorded of its steps.</p>'
      : '<ol class="sa-steps">' + trail.slice(0, MOST).map((t) => '<li' + (t.error ? ' class="bad"' : '') + '><span>' + clockOf(t.at - lane.start) + '</span><b>' + esc(t.label) + '</b><em>' + esc(tail(t.arg)) + '</em></li>').join('') + '</ol>' + (trail.length > MOST ? '<p class="sa-about">… and ' + (trail.length - MOST) + ' more.</p>' : '');
    return '<div class="sa-ph"><span class="sa-ic ' + esc(h.kind) + '">' + (IC[h.kind] || IC.general) + '</span><div><b>' + esc(words(h.name, 80)) + '</b><small>' + esc(h.role + (h.first ? ' · sent first by the app' : ' · asked for by the model') + ' · ' + words(h.chat, 48)) + '</small></div><button class="sa-btn" data-sa="allset">All settings</button></div>'
      + meter(h, true) + '<div class="sa-facts"><span><small>How it ended</small><b class="sa-end ' + endOf(h.reason)[2] + '">' + esc(endOf(h.reason)[1]) + '</b></span><span><small>Its time</small><b>' + dur(h.took) + '</b></span><span><small>Calls</small><b>' + h.steps + '</b></span><span><small>Tokens</small><b>' + tok(h.tokens) + '</b></span></div>'
      + '<div class="sa-rows"><h4 class="sa-sub">What decides it</h4>' + keys.map((k) => row(spec(k))).join('') + '<h4 class="sa-sub">Its steps</h4>' + steps + '</div>';
  }
  const guide = () => {
    const d = A.d;
    return '<div class="sa-guide">' + d.groups.map((g) => '<section><h3>' + esc(g.name) + '<span>' + esc(g.about) + '</span></h3>' + d.spec.filter((s) => s.group === g.id).map((s) => '<div class="sa-gr' + (mine(s.key) ? ' own' : '') + '"><b>' + esc(s.label) + '</b><p>' + esc(s.about) + '</p><span>Now <em>' + esc(shown(s, d.values[s.key])) + (s.unit && s.type === 'number' ? ' ' + esc(s.unit) : '') + '</em></span><span>Default ' + esc(shown(s, s.def)) + '</span><span>' + (s.type === 'number' ? s.min + ' to ' + s.max : s.type === 'switch' ? 'On or off' : s.type === 'choice' ? s.choices.map((c) => Math.round(c / 1024) + 'k').join(', ') : 'Each on or off') + '</span></div>').join('') + '</section>').join('') + '</div>';
  };

  function paint() {
    if (!A.el || !A.d) return;
    if (!A.el.firstChild) { A.el.innerHTML = '<div class="sa"><div class="sa-card sa-main"><header class="sa-head"></header><div class="sa-tool"></div><div class="sa-pic"></div><footer class="sa-foot"></footer></div><div class="sa-side"><div class="sa-card sa-ctl"></div><div class="sa-card sa-tot"></div></div></div>'; A.last = {}; }
    put('.sa-head', head()); put('.sa-tool', bar());
    q('.sa-pic').classList.toggle('guide', A.guide);
    // "3 · Helpers" (28 Dec 2026): the page is the cards of every helper; "On a clock" on a chat leads to that chat's run on a clock
    put('.sa-pic', A.guide ? guide() : A.clock ? timeline() : '<div class="sa-wall">' + wall() + '</div>');
    put('.sa-foot', A.guide ? '<div class="sa-leg"><span>Every setting, what it does, what it is now, its default and its range. Made from the same list as the controls.</span></div>' : A.clock ? foot() : '');
    // the settings card is not drawn again while you type a number in it; a pressed helper's card takes its place
    const pick = !A.clock && A.pick ? picked() : null;
    if (!A.el.querySelector('.sa-ctl input:focus')) put('.sa-ctl', pick || controls());
    const r = A.d.run;
    put('.sa-tot', A.clock && r ? '<h3>What the helpers cost<span>' + (r.test ? 'in the test' : 'in this run') + '</span></h3><div class="sa-facts">' + stats() + '</div>' + settingsFoot() : settingsFoot());
  }
  const took = (d) => { if (!d || d.error) { if (d?.error) say(d.error); return false; } A.d = d; if (d.said) say(d.said); if (d.test && !d.test.going && A.run === 'test' && !d.run?.test) A.run = null; paint(); return true; };
  // the key goes in first (places.js's at()), so the run goes after it as more(), never as a second '?' in the path
  const path = () => '/places/subagents';
  const more = () => (A.run ? '&run=' + encodeURIComponent(A.run) : '');
  async function load() { if (A.busy || !A.getJ) return; try { took(await A.getJ(path(), more())); } catch { /* the window is busy: the next look */ } }
  async function post(body) { if (A.busy) return false; A.busy = true; try { return took(await A.postJ(path(), body, more())); } catch { say('It could not be saved'); return false; } finally { A.busy = false; paint(); } }
  const setKey = (key, value) => post({ set: { key, value } });

  function click(e) {
    const b = e.target.closest('[data-sa]'); if (!b || b.disabled) return;
    const act = b.dataset.sa, a = b.dataset.a, x = b.dataset.b;
    if (act === 'group') { A.group = a; keep(); paint(); }
    else if (act === 'lane') { A.lane = a; A.group = x; A.guide = false; const r = A.d.run; A.pick = r && !r.test && a !== 'main' ? r.id + '/' + a : null; keep(); paint(); }
    else if (act === 'end') { A.end = a; A.pick = null; keep(); paint(); }
    else if (act === 'pickh') { A.pick = a; const chat = a.split('/')[0]; if (A.run !== chat) { A.run = chat; load(); } paint(); }
    else if (act === 'clock') { A.clock = true; A.run = a; A.lane = null; A.view = 'now'; A.guide = false; load(); paint(); }
    else if (act === 'cards') { A.clock = false; A.pick = null; paint(); }
    else if (act === 'allset') { A.guide = true; paint(); }
    else if (act === 'view') { A.view = a; keep(); paint(); }
    else if (act === 'guide') { A.guide = !A.guide; paint(); }
    else if (act === 'flip') setKey(a, !A.d.values[a]);
    else if (act === 'step') { const s = specOf(a); setKey(a, Math.max(s.min, Math.min(s.max, A.d.values[a] + Number(x)))); }
    else if (act === 'pick') setKey(a, Number(x));
    else if (act === 'tool') { const now = A.d.values[a], next = now.includes(x) ? now.filter((t) => t !== x) : [...now, x]; if (!next.length) { say('At least one stays on'); return; } setKey(a, next); }
    else if (act === 'reset') post({ reset: a });
    else if (act === 'resetall') post({ reset: 'all' });
    else if (act === 'master') { const on = !A.d.on; if (typeof send === 'function') send({ t: 'act', do: 'subagents', on }); post({ on }); }
    else if (act === 'profiles') A.placeGo?.('p:profiles');
    else if (act === 'test') { A.sure = true; paint(); }
    else if (act === 'testno') { A.sure = false; paint(); }
    else if (act === 'testgo') { A.sure = false; A.run = 'test'; A.view = 'ran'; post({ test: 'start' }); }
    else if (act === 'teststop') post({ test: 'stop' });
  }
  function change(e) {
    const t = e.target;
    if (t.dataset?.sa === 'run') { A.run = t.value === 'test' ? 'test' : t.value; A.lane = null; load(); return; }
    const key = t.dataset?.saIn; if (!key) return;
    const s = specOf(key), n = Number(String(t.value).trim());
    if (!Number.isInteger(n) || n < s.min || n > s.max) { say(s.label + ': from ' + s.min + ' to ' + s.max); t.value = A.d.values[key]; return; }
    t.blur(); setKey(key, n);
  }
  function open(el, { getJ, postJ, placeGo }) {
    A.getJ = getJ; A.postJ = postJ; A.placeGo = placeGo;
    if (A.el !== el) { A.el = el; A.last = {}; el.innerHTML = ''; el.addEventListener('click', click); el.addEventListener('change', change); el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.saIn) { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); } }); }
    if (A.d) paint();
    load();
  }
  return { open, load, state: A };
})();
