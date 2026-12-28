// The Loops page's other boards (21 Dec 2026; loops.js has the first): the week, where you drop a loop on an empty spot or drag one to
// another time or day; every run with what it said; the whole Library; and the form a loop is made or changed with. Each is a list
// of tiles, as loops.js draws them. c: what loops.js lends (its state A, its parts, its doing). Put in before loops.js.
window.LX = (c) => {
  const { A, K, ON, q, find, btn, small, strip, ax, nums, saidH, rowsH, act, begin, go, paint, say, focusOn } = c;
  const { W, DAY, now, pad, clamp, cap, many, icon, DN, DL, dow, onDay, clock, shortT, hm12, daysOff, dayWord, whenWord, took, daysWord, whenOf, nexts, MODE, res, sorted } = K;

  // ---- the week ---------------------------------------------------------------------------------------------------------------
  const D0 = 6, D1 = 22, hourOf = (t) => new Date(t).getHours() + new Date(t).getMinutes() / 60, ypos = (t, a = D0, b = D1) => clamp((hourOf(t) - a) / (b - a) * 100, 0, 100);
  const monday = (n = 0) => onDay(now(), -dow(now()) + n * 7, '00:00');
  const set = () => A.L.filter((l) => l.when.k === 'days' && !l.over && l.st !== 'paused');
  const planned = (d) => set().filter((l) => l.when.d.includes(d)).sort((a, b) => a.when.t.localeCompare(b.when.t));
  const upcoming = (n) => set().flatMap((l) => nexts(l.when, n).map((t) => [t, l])).sort((a, b) => a[0] - b[0]).slice(0, n);
  const dayHead = (t, i) => `<div class="lbdh${daysOff(t) === 0 ? ' td' : ''}">${DN[i]}<b>${new Date(t).getDate()}</b></div>`;
  const upRows = (n) => upcoming(n).map(([t, l]) => `<button data-lb="focus" data-a="${esc(l.key)}"><em>${daysOff(t) < 2 ? cap(dayWord(t)) : DN[dow(t)]} ${shortT(t)}</em><span>${esc(l.name)}</span></button>`).join('') || '<div><em></em><span>Nothing on set days yet.</span></div>';
  const lineAt = (y) => `<div class="lbnowl" style="top:${y.toFixed(1)}%"></div>`;
  function weekT() {
    const m = monday(), ds = DN.map((_, i) => onDay(m, i, '00:00'));
    return { k: 'week', v: 'week', c: 'lbweek', h: `<h3 class="lbtt"><button class="to" data-lb="view" data-a="week">Week${icon('to', 14)}</button><span class="sp"></span></h3><div class="lbwkm"><button class="lbhit" data-lb="view" data-a="week" aria-label="Open the week"></button>${ds.map(dayHead).join('')}${ds.map((d, i) => `<div class="dc">${daysOff(d) === 0 ? lineAt(ypos(now(), 8, 19)) : ''}${planned(i).map((l) => { const t = onDay(d, 0, l.when.t), y = ypos(t, 8, 19); return `<i class="${t < now() ? 'past' : ''}" style="top:calc(${y.toFixed(1)}% - ${(y * .17).toFixed(1)}px)">${/:/.test(shortT(t)) ? shortT(t).replace(/ [AP]M/, '') : shortT(t)}</i>`; }).join('')}</div>`).join('')}</div><div class="lbups">${upRows(3)}</div>` };
  }
  function calT() {
    const m = monday(A.wk), ds = DN.map((_, i) => onDay(m, i, '00:00')), f = (t) => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
    const ev = (d, i) => { const seen = {}; return planned(i).map((l) => { const t = onDay(d, 0, l.when.t), k = Math.round(ypos(t) / 4), j = seen[k] = (seen[k] ?? -1) + 1; return `<button class="lbev${t < now() ? ' past' : ''}" data-lb="focus" data-a="${esc(l.key)}" data-from="${i}" style="top:min(calc(${ypos(t).toFixed(1)}% + ${j * 28}px), calc(100% - 26px))" aria-label="${esc(`${l.name}, ${DL[i]} at ${hm12(l.when.t)}`)}"><em>${shortT(t)}</em>${esc(l.name)}</button>`; }).join(''); };
    return { k: 'cal', v: 'week', c: 'lbcal', h: `<h3 class="lbtt">${f(ds[0])} to ${f(ds[6])}<span class="sp"></span>${small('left', 'wk', -1, 'The week before')}${btn('This week', 'wk', 0)}${small('to', 'wk', 1, 'The week after')}</h3><div class="lbcgw"><div class="lbcg"><div></div>${ds.map(dayHead).join('')}<div class="hc">${[8, 10, 12, 14, 16, 18, 20].map((h) => `<span style="top:${(h - D0) / (D1 - D0) * 100}%">${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}</span>`).join('')}</div>${ds.map((d, i) => `<div class="lbcd${daysOff(d) === 0 ? ' td' : ''}" data-day="${i}">${daysOff(d) === 0 ? lineAt(ypos(now())) : ''}${ev(d, i)}</div>`).join('')}</div></div>${A.pop ? popH() : ''}` };
  }
  const repDays = (p) => ({ one: [p.day], wd: [0, 1, 2, 3, 4], all: [0, 1, 2, 3, 4, 5, 6] })[p.rep];
  function popH() { const p = A.pop; return `<div class="lbpop" id="lbpop" style="left:${p.x.toFixed(0)}px;top:${p.y.toFixed(0)}px" role="dialog" aria-label="New loop at this time"><h4>${esc(daysWord(repDays(p)))} at ${hm12(p.t)}</h4><textarea class="lbta" rows="3" data-bind="pop|text" id="lbpopt" aria-label="What should it do?" placeholder="What should it do?"></textarea><div class="lbseg">${[['one', `Every ${DN[p.day]}`], ['wd', 'Weekdays'], ['all', 'Every day']].map(([k, t]) => `<button class="${p.rep === k ? 'on' : ''}" data-lb="rep" data-a="${k}">${t}</button>`).join('')}</div>${p.say ? `<p class="err">${esc(p.say)}</p>` : ''}<div class="lbbs">${btn('More options', 'popmore', '', { cls: 'lbquiet' })}<span class="sp"></span>${btn('Schedule it', 'popgo', '', { cls: 'pri' })}</div></div>`; }
  const nextT = () => ({ k: 'up', v: 'up', c: 'lbup', h: `<h3 class="lbtt">Next up</h3><div class="lbups lbscroll lbfill">${upRows(12)}</div>` });
  const oftT = () => { const a = sorted(A.L.filter((l) => l.st !== 'stopped' && (l.when.k !== 'days' || l.st === 'paused'))); return { k: 'oft', v: 'oft', c: 'lboftt', h: `<h3 class="lbtt">Not on set days</h3><div class="lboft lbscroll">${a.map((l) => `<button data-lb="focus" data-a="${esc(l.key)}">${K.tiny(l)}<span><b>${esc(l.name)}</b><small>${esc(whenOf(l.when))}</small></span><em data-left="${esc(l.key)}"></em></button>`).join('') || '<div class="lbnone">None.</div>'}</div>` }; };

  // ---- runs -----------------------------------------------------------------------------------------------------------------------
  const allRuns = () => A.L.flatMap((l) => l.runs.map((r) => ({ ...r, l }))).sort((a, b) => b.t - a.t), todays = () => allRuns().filter((r) => daysOff(r.t) === 0);
  const hourWord = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
  function runsT() {
    const a = todays(), bad = a.filter((r) => r.out === 'bad').length, h1 = new Date(now()).getHours(), h0 = Math.min(9, h1, ...a.map((r) => new Date(r.t).getHours())), hs = [];
    for (let h = h0; h <= h1; h++) hs.push([h, a.filter((r) => new Date(r.t).getHours() === h)]);
    const top = Math.max(1, ...hs.map(([, x]) => x.length)), every = Math.ceil(hs.length / 7);
    return { k: 'runs', v: 'runs', c: 'lbruns', h: `<h3 class="lbtt"><button class="to" data-lb="view" data-a="runs">Runs${icon('to', 14)}</button></h3><div class="lbbigs"><span><b>${a.length}</b>today</span><span><b>${bad}</b>found something</span></div><div class="lbhrs">${hs.map(([h, x], i) => { const b = x.filter((r) => r.out === 'bad').length; return `<div><div class="bx">${b ? `<i class="lbc-bad" style="height:${b / top * 100}%"></i>` : ''}${x.length - b ? `<i class="lbc-ok" style="height:${(x.length - b) / top * 100}%"></i>` : ''}</div><small>${(hs.length - 1 - i) % every ? '' : hourWord(h)}</small></div>`; }).join('')}</div><div class="lblst">${a.slice(0, 3).map((r) => `<button data-lb="hist" data-a="${esc(r.l.key)}" data-b="${r.n}"><em>${clock(r.t).replace(/ [AP]M/, '')}</em><span>${esc(r.l.name)}</span><span class="${r.out}">${res(r)}</span></button>`).join('')}</div>` };
  }
  function tableT() {
    const a = allRuns().filter((r) => A.filter === 'all' || (A.filter === 'bad' ? r.out === 'bad' : r.out === 'ok')), on = (r) => A.hist?.key === r.l.key && A.hist?.n === r.n;
    return { k: 'table', v: 'runs', c: 'lbtab', h: `<h3 class="lbtt">${many(a.length, 'run')}<span class="sp"></span><span class="lbseg">${[['all', 'All'], ['bad', 'Found something'], ['ok', 'All clear']].map(([k, t]) => `<button class="${A.filter === k ? 'on' : ''}" data-lb="filter" data-a="${k}">${t}</button>`).join('')}</span></h3><div class="lbtb lbscroll"><div class="lbtr th"><span>When</span><span>Loop</span><span>Result</span><span>Took</span><span>What it said</span></div>${a.slice(0, 300).map((r) => `<button class="lbtr${on(r) ? ' on' : ''}" data-lb="hist" data-a="${esc(r.l.key)}" data-b="${r.n}"><em>${whenWord(r.t).replace(/^Today, /, '')}</em><b>${esc(r.l.name)}</b><span class="${r.out}">${res(r)}</span><em>${took(r.secs)}</em><span>${esc(r.words)}</span></button>`).join('') || `<div class="lbnone">${A.filter === 'all' ? 'No run yet.' : 'None of these.'}</div>`}</div>` };
  }
  function histT() {
    const h = A.hist, l = h && find(h.key), r = l?.runs.find((x) => x.n === h.n);
    return { k: 'ans', v: 'ans', c: 'lbanst', h: r ? `<h3 class="lbtt">${esc(l.name)}<small>run ${r.n}</small><span class="sp"></span>${btn('Open loop', 'open', l.key)}</h3><div class="lbgap">${nums(l, r)}</div>${saidH(r.said)}<div class="lbhs lbgrow">${strip(l, r.n, 'hist')}${ax(l)}</div>` : '<div class="lbnone">Pick a run to read what it said.</div>' };
  }
  function workT() {
    const by = A.L.map((l) => [l, l.runs.filter((r) => daysOff(r.t) === 0).reduce((a, r) => a + r.secs, 0)]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]), shown = by.slice(0, 5), whole = by.reduce((a, x) => a + x[1], 0), top = by[0]?.[1] || 1;
    return { k: 'work', v: 'work', c: 'lbwork', h: `<h3 class="lbtt">Time worked today<span class="sp"></span><small>${whole ? took(whole) : ''}</small></h3>${by.length ? `<div class="lbwk">${shown.map(([l, s]) => `<div><span>${esc(l.name)}</span><i style="width:${s / top * 100}%"></i><em>${took(s).replace(/ \d+ s$/, '')}</em></div>`).join('')}</div>` : '<div class="lbnone">No run today.</div>'}` };
  }

  // ---- the Library -----------------------------------------------------------------------------------------------------------------------
  const lib = () => A.d?.library ?? [], entry = (id) => lib().find((e) => e.id === id) ?? null;
  const WATCH = 'watch-the-factory watch-a-pull-request watch-ci watch-the-tests dev-server-check log-watcher release-watch'.split(' '), CHECK = 'accessibility-pass design-review layout-watch theme-guard build-and-lint-guard flaky-test-hunter audit-test-loop audit-checks-loop audit-scan-loop'.split(' ');
  const groupOf = (e) => { const id = e.id.replace(/^ready:/, ''); return e.from !== 'ready' ? 'yours' : WATCH.includes(id) ? 'watch' : CHECK.includes(id) || e.kind === 'test' ? 'check' : 'fix'; };
  const inGroup = (g) => { const o = g === 'watch' ? WATCH : CHECK, at = (e) => { const i = o.indexOf(e.id.replace(/^ready:/, '')); return i < 0 ? 99 : i; }; return lib().filter((e) => groupOf(e) === g).sort((a, b) => at(a) - at(b)); };
  const eIcon = (e) => K.cardIcon(e.card, e.kind), stepsLine = (st) => `<span class="lbst">${st.map(([v], i) => `<span>${i ? '<i>›</i> ' : ''}${esc(v)}</span>`).join('')}</span>`;
  const whenShort = (e) => whenOf(K.fromWords(e.every)).replace(/^./, (x) => x.toLowerCase());
  // as many ready-made ones as the tile has room for, yours first, none that is going already
  const FIRST = ['Watch CI', 'Docs keeper', 'Dev server check', 'Watch the tests', 'Design review', 'Release watch', 'Layout watch', 'Fix until green', 'Theme guard', 'Log watcher', 'Work digest', 'Watch the factory'];
  const room = (a) => { const b = q('#lbboard'); if (!a || !b || A.size === 'narrow') return 3; const col = (b.clientWidth - 172) / 12, rh = Math.max(94, (b.clientHeight - 94) / 6), w = col * a[2] + 12 * (a[2] - 1) - 34, h = rh * a[3] + 12 * (a[3] - 1) - 62; return Math.max(1, Math.floor((w + 22) / 322)) * clamp(Math.floor(h / 54), 2, 6); };
  function libT(a) {
    const on = new Set(A.L.filter((l) => !l.over).map((l) => l.name)), rank = (e) => (e.from !== 'ready' ? -1 : (FIRST.indexOf(e.name) + 100) % 100), pick = lib().filter((e) => !on.has(e.name)).sort((x, y) => rank(x) - rank(y)).slice(0, room(a));
    return { k: 'library', v: 'library', c: 'lblibs', h: `<h3 class="lbtt"><button class="to" data-lb="view" data-a="library">Library${icon('to', 14)}</button><span class="sp"></span><small>${lib().length ? `${lib().length} ready to use` : ''}</small></h3><div class="lblbr">${pick.map((e) => `<div><div class="x"><b>${esc(e.name)}</b>${stepsLine(e.picture)}</div>${btn('Use', 'use', e.id)}</div>`).join('')}</div>` };
  }
  const listed = () => entry(A.lib) ?? inGroup('watch')[0] ?? lib()[0] ?? null;
  const libRow = (e) => `<button class="${listed()?.id === e.id ? 'on' : ''}" data-lb="lib" data-a="${esc(e.id)}">${icon(eIcon(e), 17)}<span><b>${esc(e.name)}</b>${stepsLine(e.picture)}</span><em>${esc(whenShort(e))}</em></button>`;
  const groupT = (t, k, v) => ({ k, v, c: 'lbgrp', h: `<h3 class="lbtt">${t}</h3><div class="lbpl lbscroll">${inGroup(k).map(libRow).join('')}</div>` });
  const yoursT = () => { const a = inGroup('yours'); return { k: 'yours', v: 'yours', c: 'lbgrp', h: `<h3 class="lbtt">Yours<span class="sp"></span>${a.length ? `<small>${a.length} kept</small>` : ''}</h3>${a.length ? `<div class="lbpl lbscroll">${a.map(libRow).join('')}</div>` : `<div class="lbnone"><div>Loops you keep show up here, in every project.<p>${btn('Make one to keep', 'make', 'keep')}</p></div></div>`}` }; };
  const stopWords = (s) => { const m = /^(\d+(?:\.\d+)?)\s*([smhd])/.exec(s); return m ? `after ${many(Number(m[1]), { s: 'second', m: 'minute', h: 'hour', d: 'day' }[m[2]])}` : /^\d{4}-/.test(s) ? `on ${dayOf(s)}` : W.readTime(s) ? `at ${hm12(W.readTime(s))}` : s; };
  const dayOf = (iso) => new Date(`${iso.slice(0, 10)}T12:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  function pickT() {
    const e = listed(); if (!e) return { k: 'pick', v: 'pick', c: 'lbpick', h: '<div class="lbnone">Reading the Library</div>' };
    const w = K.fromWords(e.every), [b, s] = w.k === 'days' ? [hm12(w.t), daysWord(w.d).replace(/^./, (x) => x.toLowerCase())] : w.k === 'every' ? [cap(K.gapWord(w.secs).replace(/^Every /, '')), 'each lap'] : w.k === 'done' ? ['Until done', 'runs again'] : ['Its own pace', 'each run says when'];
    const stops = [e.runs !== 'no limit' ? `After ${e.runs} runs` : '', e.stopAt !== 'none' ? cap(stopWords(e.stopAt)) : '', e.cap !== 'none' ? `At ${e.cap}` : ''].filter(Boolean).join(', or ').replace(/, or (.)/g, (_, x) => `, or ${x.toLowerCase()}`), mine = e.from !== 'ready', sure = A.sure === `forget ${e.id}`;
    return { k: 'pick', v: 'pick', c: 'lbpick', h: `${K.plainRing(e.picture, `lib-${K.idOf(e.id)}`, b, s)}<h3>${esc(e.name)}</h3><p>${esc(e.about || '')}</p><div class="grow"></div><div class="lbrows lbscroll">${rowsH([['May change', MODE[e.mode]?.[0] ?? e.mode], ...(e.fills.length ? [['You fill in', e.fills.map((f) => `${esc(f.key)}${f.value ? `: ${esc(f.value)}` : ''}`).join(', ')]] : []), ...(stops ? [['Stops', esc(stops)]] : []), ...(e.project ? [['Comes with', esc(e.project)]] : []), ...(e.trusted ? [] : [['Each run', esc(e.message)]])])}</div>${btn('Use this loop', 'use', e.id, { cls: 'pri' })}${mine ? btn(sure ? 'Remove it from the Library?' : 'Remove', 'forget', e.id, { cls: `lbwide${sure ? ' bad' : ''}` }) : ''}` };
  }

  // ---- making or changing one ---------------------------------------------------------------------------------------------------------------
  const blank = (o = {}) => ({ name: '', msg: '', when: { k: 'days', d: [0, 1, 2, 3, 4], t: '09:00', n: '10', u: 'min' }, own: false, mode: 'auto', runs: '', cap: '', until: '', stop: null, go: false, never: false, effort: 'as the window', agents: 'as the window', server: 'auto', wait: '2', longest: 'no limit', picked: {}, keep: false, marks: '', priority: 'normal', allows: '', edit: null, was: '', from: null, fills: {}, say: '', ...o });
  const UNIT = { min: 60, hour: 3600, day: 86400 };
  // the page's when into the form's and back
  const formWhen = (w) => ({ ...blank().when, ...(w.k === 'days' ? { k: 'days', d: [...w.d], t: w.t } : w.k === 'every' ? (() => { const u = w.secs % 86400 === 0 ? 'day' : w.secs % 3600 === 0 ? 'hour' : 'min'; return { k: 'every', n: String(+(w.secs / UNIT[u]).toFixed(2)), u }; })() : { k: w.k }) });
  const whenB = (b) => { const w = b.when; return w.k === 'every' ? { k: 'every', secs: Math.round((Number(w.n) || 0) * UNIT[w.u]) } : w.k === 'days' ? { k: 'days', d: [...w.d].sort((x, y) => x - y), t: w.t } : { k: w.k }; };
  const nameOf = (b) => b.name.trim() || (b.msg.trim() ? W.nameFrom(b.msg) : '');
  const whyNot = (b) => {
    if (!b.msg.trim()) return ['Say what each run should do.', 'b|msg'];
    const f = Object.entries(b.fills).find(([, v]) => !String(v).trim()); if (f) return [`Type the ${f[0]} it asks for.`, `b|fills|${f[0]}`];
    if (b.when.k === 'days' && !b.when.d.length) return ['Pick at least one day.', '']; if (b.when.k === 'days' && !b.when.t) return ['Pick a time.', 'b|when|t'];
    if (b.when.k === 'every' && !(Number(b.when.n) > 0)) return ['Say how often.', 'b|when|n'];
    return null;
  };
  const endsOf = (b) => { const w = whenB(b), o = [w.k === 'done' ? 'when it’s done' : '', Number(b.runs) > 0 ? `after ${many(Number(b.runs), 'run')}` : w.k === 'done' && !/\b(fix|debug|bugs?|broken)\b/i.test(b.msg) ? 'after 20 runs' : '', b.stop ? b.stop.words : '', b.until ? `on ${dayOf(b.until)}` : '', Number(b.cap) > 0 ? `at $${Number(b.cap).toFixed(2)}` : ''].filter(Boolean); return o.length ? o.join(' or ') : b.never && w.k !== 'done' ? 'only when you stop it' : w.k === 'days' || w.secs >= 86400 ? 'when you stop it' : 'when you stop it, after 24 hours at most'; };
  const folder = () => { const f = A.L.find((l) => l.key === A.b?.edit)?.folder ?? S.last?.cwdShort ?? ''; return String(f).split('/').filter(Boolean).pop() ?? ''; };
  function prevH() {
    const b = A.b, w = whenB(b), n = w.k === 'every' ? nexts(w, Number(b.runs) > 0 ? Math.min(4, Number(b.runs)) : 4) : w.k === 'days' ? nexts(w, Number(b.runs) > 0 ? Math.min(4, Number(b.runs)) : 4) : [], may = { ask: 'asks before it changes anything', plan: 'only reports', edits: 'edits files', auto: 'works without asking', bypass: 'never asks' }[b.mode];
    const l = b.edit ? find(b.edit) : null, right = w.k === 'every' && !(l && !l.over);
    return `${K.whenRing(w)}<h3>${esc(nameOf(b) || 'Your loop')}</h3><p class="sent">${esc(whenOf(w))}. It ${may}, and ends ${esc(endsOf(b))}.</p>${folder() ? `<p class="wh">Works in ${esc(folder())}</p>` : ''}<div class="grow"></div>${n.length ? `<div class="lbnx">${n.map((x, i) => `<div>${right && !i ? 'Right away' : cap(dayWord(x))}<span>${clock(x)}</span></div>`).join('')}</div>` : w.k === 'now' ? '<div class="lbnx"><div>First run<span>Right away</span></div><div>The next ones<span>As each one ends</span></div></div>' : ''}${b.say ? `<p class="warn">${esc(b.say)}</p>` : ''}${btn(b.edit ? (l?.over ? 'Save and start again' : 'Save changes') : w.k === 'days' ? 'Schedule it' : 'Start loop', 'save', '', { cls: 'pri' })}${btn('Cancel', 'cancel', '', { cls: 'lbwide' })}`;
  }
  const inp = (bind, words, cls = '', more = '') => `<input class="lbin${cls ? ` ${cls}` : ''}" data-bind="${esc(bind)}" aria-label="${esc(words)}" autocomplete="off" spellcheck="false" ${more}>`;
  function makeTs() {
    const b = A.b, w = b.when, blanks = Object.keys(b.fills);
    const tog = (b, [k, t, d]) => `<button class="lbtog" role="switch" aria-checked="${b[k]}" data-lb="tog" data-a="${k}"><i></i><span><b>${t}</b>${d}</span></button>`;
    const kinds = [['days', 'Days and time'], ['every', 'Every so often'], ['now', 'Right away'], ['done', 'Until it’s done'], ...(b.own ? [['own', 'Its own pace']] : [])];
    return [
      { k: 'what', v: 'new', c: 'lbwhat', h: `<h3 class="lbtt">What it does</h3><div class="lbf">${inp('b|name', 'Name', '', 'placeholder="Name, for example Morning tests"')}<textarea class="lbta" data-bind="b|msg" aria-label="What each run should do" placeholder="Say what each run should do, in your own words"></textarea>${blanks.length ? `<div class="lbln">${blanks.map((k) => `<label>${esc(k)} ${inp(`b|fills|${k}`, k)}</label>`).join('')}</div>` : ''}</div>` },
      { k: 'when', v: 'when', c: 'lbwhent', h: `<h3 class="lbtt">When it runs</h3><div class="lbcol"><div class="lbseg">${kinds.map(([k, t]) => `<button class="${w.k === k ? 'on' : ''}" data-lb="bk" data-a="${k}">${t}</button>`).join('')}</div>${w.k === 'days' ? `<div class="lbln">${DN.map((d, i) => `<button class="lbdyb${w.d.includes(i) ? ' on' : ''}" data-lb="bd" data-a="${i}" aria-pressed="${w.d.includes(i)}">${d}</button>`).join('')}</div><div class="lbln">at ${inp('b|when|t', 'Time', '', 'type="time"')}</div>` : w.k === 'every' ? `<div class="lbln">Every ${inp('b|when|n', 'How many', 'nm', 'type="number" min="1"')}<span class="lbseg">${[['min', 'minutes'], ['hour', 'hours'], ['day', 'days']].map(([k, t]) => `<button class="${w.u === k ? 'on' : ''}" data-lb="bu" data-a="${k}">${t}</button>`).join('')}</span></div>` : `<div class="lbln">${w.k === 'now' ? 'The next run starts as soon as the one before it ends.' : w.k === 'done' ? 'Starts again right after each run, until the job is finished.' : 'Each run says when the next one starts, ten minutes later when it says nothing.'}</div>`}</div>` },
      { k: 'how', v: 'how', c: 'lbhowt', h: `<h3 class="lbtt">How it works</h3><div class="lbpks two">${['mode', 'effort', 'agents', 'server', 'wait', 'longest'].filter((k) => k !== 'server' || model()?.servers?.length || (b.server && b.server !== 'auto')).map((k) => K.picker(k, model(), b[k] ?? 'auto', `data-bind="b|${k}"`)).join('')}<label class="lbpk"><span>Priority</span><select data-bind="b|priority">${[['low', 'Low'], ['normal', 'Normal'], ['high', 'High']].map(([k, t]) => `<option value="${k}"${b.priority === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div><label class="lbpk lbown" title="Its own job’s commands, run with no question in every mode: the tests, the build, the linter, or a command"><span>Runs by itself</span>${inp('b|allows', 'Runs by itself', '', 'placeholder="the tests · gh run list"')}</label>` },
      { k: 'stop', v: 'stop', c: 'lbstopt', h: `<h3 class="lbtt">When it ends</h3><div class="lbcol">${w.k === 'done' ? '' : tog(b, ['never', 'Never stop', 'Only you end it, or a limit you type here'])}<div class="lbln">After ${inp('b|runs', 'Runs', 'nm', 'type="number" min="1" placeholder="any"')} runs, or ${inp('b|cap', 'Dollars', 'nm', 'inputmode="decimal" placeholder="any"')} dollars</div><div class="lbln">${b.stop ? `Ends ${esc(b.stop.words)}${small('x', 'nostop', '', 'Take that off')}` : b.until ? `On ${inp('b|until', 'Last day', '', 'type="date"')}${small('x', 'until', '', 'No last day')}` : btn('Add a last day', 'until')}</div></div>` },
      { k: 'goal', v: 'goal', c: 'lbgoal', h: `<h3 class="lbtt">Its steps</h3><textarea class="lbta lbfill" data-bind="b|marks" aria-label="Its steps, one a line" placeholder="One step a line, for a goal it works through"></textarea><div class="lbtogs lbpair">${[['go', 'Wait for my go', 'You press Go before each run'], ...(b.from && entry(b.from)?.from === 'yours' ? [] : [['keep', 'Keep in my Library', 'To use again, in every project']])].map((x) => tog(b, x)).join('')}</div>` },
      { k: 'prev', v: 'prev', c: 'lbpick lbprev', h: prevH() },
    ];
  }
  // open the form: new, from what is typed on the board or on the week, from the Library, or a loop's own rules
  const makeOf = (b) => go(() => { A.b = b; A.view = 'make'; A.pop = null; A.pick = null; });
  const readB = (text, w) => { const t = W.readNever(text)?.rest ?? text, r = W.readWhen(t); return blank({ msg: r?.rest || t, name: '', when: formWhen(w), never: Boolean(w.never), ...how() }); };
  // what the New loop tile was set to comes along; a loop's own settings when it is changed
  const how = () => Object.fromEntries(['mode', 'effort', 'agents', 'server', 'wait', 'longest'].map((k) => [k, A.nl[k]])), howOf = (l) => ({ picked: { wait: true, longest: true }, ...Object.fromEntries(['effort', 'agents', 'server', 'wait', 'longest'].map((k) => [k, K.valueOf(l, k)])) });
  // a kept loop's file says them its own way ("10 min", "off"): as the pickers have them
  const howIn = (e) => { const mins = (v) => { const m = /^(\d+)\s*(h?)/i.exec(String(v ?? '')); return m ? String(Number(m[1]) * (m[2] ? 60 : 1)) : null; }, nv = Boolean(e.never); return { never: nv, effort: e.effort ?? 'as the window', agents: e.agents ?? 'as the window', server: e.server ?? 'auto', wait: mins(e.wait) ?? (e.wait ? 'for me' : c.usual('wait', nv)), longest: mins(e.longest) ?? (e.longest ? 'no limit' : c.usual('longest', nv)), picked: { wait: Boolean(e.wait), longest: Boolean(e.longest) } }; };
  const model = () => (A.b?.edit ? find(A.b.edit)?.mdl : null) ?? c.mdlNow();
  const back = (b) => (words) => { b.say = words; A.b = b; A.view = 'make'; };
  function save() {
    const b = A.b, no = whyNot(b); if (no) { b.say = no[0]; paint(); if (no[1]) focusOn(`[data-bind="${CSS.escape(no[1])}"]`); return; }
    b.say = '';
    const form = { name: nameOf(b), message: b.msg.trim(), every: K.everyOf(whenB(b)), mode: b.mode, allows: String(b.allows ?? ''), runs: Number(b.runs) > 0 ? String(Math.round(Number(b.runs))) : 'no limit', cap: Number(b.cap) > 0 ? `$${Number(b.cap).toFixed(2)}` : 'none', askFirst: b.go, never: b.never && b.when.k !== 'done', effort: b.effort, agents: b.agents, server: b.server ?? 'auto', wait: b.wait, longest: b.longest, ...(b.marks.trim() ? { marks: b.marks } : { marks: '' }), priority: b.priority, ...(b.until ? { stopAt: b.until } : b.stop ? (b.stop.value ? { stopAt: b.stop.value } : {}) : { stopAt: 'none' }) };
    const l = b.edit ? find(b.edit) : null;
    if (b.edit && !l) { b.say = 'That loop is gone.'; paint(); return; }
    if (l) {
      go(() => { c.setFocus(l); A.view = 'board'; A.b = null; A.pick = null; });
      act(l, { op: 'edit', fields: form }, { words: `${form.name} saved`, bad: (words) => go(() => back(b)(words)) });
      if (b.keep) send({ t: 'act', do: 'loop-keep', form });
      return;
    }
    begin(b.from ? { from: b.from, fills: b.fills, form, keep: b.keep } : { ...form, keep: b.keep }, back(b));
    go(() => { A.view = 'board'; A.b = null; });
  }

  // ---- what the buttons here do ------------------------------------------------------------------------------------------------------------------
  const on = {
    more() { makeOf(readB(A.text.trim(), c.composed())); },
    make(keep) { makeOf(blank({ keep: keep === 'keep' })); setTimeout(() => focusOn('[data-bind="b|name"]'), 350); },
    edit(key) { const l = find(key); if (!l) return; const far = l.stopAt && new Date(l.stopAt).getHours() === 23 && new Date(l.stopAt).getMinutes() === 59, d = l.stopAt ? new Date(l.stopAt) : null; makeOf(blank({ edit: l.key, was: l.name, name: l.name, msg: l.msg, mode: l.mode, own: l.when.k === 'own', runs: l.max ?? '', cap: l.cap ?? '', go: l.go, never: l.never, ...howOf(l), marks: (l.marks ?? []).map((m) => m.t).join('\n'), priority: l.priority ?? 'normal', allows: (l.allows ?? []).map((w) => w.text).join(' · '), when: formWhen(l.when), until: far ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '', stop: d && !far && !l.over ? { words: `at ${clock(l.stopAt)}${daysOff(l.stopAt) ? ` ${dayWord(l.stopAt)}` : ''}`, value: null } : null })); },
    use(id) { const e = entry(id); if (!e) return; const w = K.fromWords(e.every); makeOf(blank({ from: e.id, name: e.name, msg: e.message, mode: e.mode, own: w.k === 'own', runs: e.runs === 'no limit' ? '' : e.runs, cap: e.cap === 'none' ? '' : e.cap.replace('$', ''), go: e.askFirst, ...howIn(e), allows: e.allows ?? '', fills: Object.fromEntries(e.fills.map((f) => [f.key, f.value])), when: formWhen(w), until: /^\d{4}-/.test(e.stopAt) ? e.stopAt.slice(0, 10) : '', stop: e.stopAt !== 'none' && !/^\d{4}-/.test(e.stopAt) ? { words: stopWords(e.stopAt), value: e.stopAt } : null })); },
    forget(id) { if (A.sure !== `forget ${id}`) { A.sure = `forget ${id}`; setTimeout(() => { if (A.sure === `forget ${id}`) { A.sure = null; paint(); } }, 4000); paint(); return; } A.sure = null; send({ t: 'act', do: 'loop-forget', id }); A.lib = null; setTimeout(c.load, 400); paint(); },
    cancel() { const e = A.b?.edit; go(() => { A.b = null; A.view = 'board'; if (e && find(e)) { c.setFocus(find(e)); A.view = 'one'; } }); },
    bprio(k) { if (!['low', 'normal', 'high'].includes(k)) return; A.b.priority = k; paint(); },
    save, bk(k) { A.b.when.k = k; A.b.say = ''; paint(); }, bu(k) { A.b.when.u = k; paint(); }, bd(i) { const a = A.b.when.d, n = Number(i); A.b.when.d = a.includes(n) ? a.filter((x) => x !== n) : [...a, n]; A.b.say = ''; paint(); }, bm(k) { A.b.mode = k; paint(); }, tog(k) { const b = A.b; b[k] = !b[k]; if (k === 'never') for (const x of ['wait', 'longest']) if (!b.picked[x]) b[x] = c.usual(x, b.never); paint(); }, nostop() { A.b.stop = null; paint(); },
    until() { const d = new Date(now() + 7 * DAY); A.b.until = A.b.until ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; paint(); },
    wk(d) { A.wk = Number(d) ? A.wk + Number(d) : 0; A.pop = null; paint(); }, rep(k) { A.pop.rep = k; paint(); },
    popgo() { const p = A.pop; if (!p.text.trim()) { p.say = 'Say what it should do first.'; paint(); focusOn('#lbpopt'); return; } begin({ text: p.text.trim(), every: W.schedWords({ days: repDays(p), time: p.t }) }, (words) => { A.view = 'week'; A.pop = { ...p, say: words }; }); A.pop = null; paint(); },
    popmore() { const p = A.pop; makeOf(readB(p.text.trim(), { k: 'days', d: repDays(p), t: p.t })); },
    filter(k) { A.filter = k; paint(); }, hist(key, n) { const f = () => { A.hist = { key, n: Number(n) }; A.view = 'runs'; }; if (A.view === 'runs') { f(); paint(); } else go(f); }, lib(id) { A.lib = id; paint(); },
  };

  // ---- the week, by hand: an empty spot opens a small form there; a loop dragged up or down changes its time, sideways its day -------
  const D = { e: null, on: false, done: false };
  const hourAt = (r, y, step) => clamp(Math.round((D0 + (y - r.top) / r.height * (D1 - D0)) * step) / step, D0, D1 - .5), hhmm = (h) => `${pad(Math.floor(h))}:${pad(Math.round(h % 1 * 60))}`;
  function down(e) { const v = e.target.closest?.('.lbev'); if (!v || e.button) return; Object.assign(D, { e: v, key: v.dataset.a, from: Number(v.dataset.from), x: e.clientX, y: e.clientY, dy: e.clientY - v.getBoundingClientRect().top, id: e.pointerId, on: false, to: null }); }
  document.addEventListener('pointermove', (e) => {
    if (!D.e) return;
    if (!D.on) { if (Math.hypot(e.clientX - D.x, e.clientY - D.y) < 5) return; D.on = true; A.drag = true; D.e.classList.add('drag'); try { D.e.setPointerCapture(D.id); } catch { /* gone already */ } }
    D.e.style.transform = `translate(${e.clientX - D.x}px, ${e.clientY - D.y}px)`;
    const cd = [...c.el().querySelectorAll('.lbcd')].find((x) => { const r = x.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right; });
    q('.lbev.ghost')?.remove(); if (!cd) { D.to = null; return; }
    const h = hourAt(cd.getBoundingClientRect(), e.clientY - D.dy, 4), g = document.createElement('div'); D.to = { day: Number(cd.dataset.day), t: hhmm(h) };
    g.className = 'lbev ghost'; g.style.top = `${(h - D0) / (D1 - D0) * 100}%`; g.textContent = hm12(D.to.t); cd.append(g);
  });
  const drop = (e) => {
    if (!D.e) return; const { on: did, to, key, from, e: v } = D; D.e = null; if (!did) return;
    D.done = true; setTimeout(() => { D.done = false; }); A.drag = false; A.down = false; v.classList.remove('drag'); v.style.transform = ''; q('.lbev.ghost')?.remove();
    const l = find(key); if (e.type === 'pointercancel' || !to || !l) { paint(); return; }
    const was = K.schedOf(l.when), w = { days: [...new Set(was.days.map((x) => (x === from ? to.day : x)))].sort((a, b) => a - b), time: to.t };
    const put = (s) => ({ op: 'edit', fields: { every: W.schedWords(s) } });
    if (W.schedWords(w) === W.schedWords(was)) { paint(); return; }
    // shown where you left it at once; the app's word follows
    l.when = { k: 'days', d: w.days, t: w.time }; const mine = S.last?.loops?.find((x) => l.mine && x.id === l.id); if (mine) mine.sched = w; const other = A.d?.others?.find((x) => x.pid === l.pid && x.id === l.id); if (other) other.sched = w;
    paint(); act(l, put(w), { words: `${l.name}: ${whenOf({ k: 'days', d: w.days, t: w.time })}`, undo: () => { const x = find(key); if (x) act(x, put(was), { words: `${l.name}: ${whenOf({ k: 'days', d: was.days, t: was.time })}` }); } });
  };
  document.addEventListener('pointerup', drop); document.addEventListener('pointercancel', drop);
  // the click that comes with the end of a drag is not a click
  const dragged = () => D.done;
  function clicked(e) {
    const cd = e.target.closest('.lbcd'); if (e.target.closest('.lbpop')) return;
    if (A.pop) { A.pop = null; paint(); return; } if (!cd) return;
    const r = cd.getBoundingClientRect(), box = cd.closest('.lbtile').getBoundingClientRect(), px = r.left - box.left + r.width + 8, x = px + 272 > box.width - 10 ? r.left - box.left - 280 : px;
    A.pop = { day: Number(cd.dataset.day), t: hhmm(hourAt(r, e.clientY, 2)), x: clamp(x, 10, Math.max(10, box.width - 282)), y: clamp(e.clientY - box.top - 40, 10, Math.max(10, box.height - 250)), rep: 'one', text: '', say: '' };
    paint(); focusOn('#lbpopt');
  }

  return {
    weekT, runsT, libT, on, down, clicked, dragged,
    viewTs: (v) => (v === 'week' ? [calT(), nextT(), oftT()] : v === 'runs' ? [tableT(), histT(), workT()] : v === 'library' ? [groupT('Watch', 'watch', 'library'), groupT('Check', 'check', 'check'), groupT('Fix and report', 'fix', 'fix'), yoursT(), pickT()] : makeTs()),
    show(v) { if (v === 'runs' && !(A.hist && find(A.hist.key))) { const r = allRuns()[0]; A.hist = r ? { key: r.l.key, n: r.n } : null; } if (v === 'week') A.wk = 0; },
    typed(bind) { if (/^b\|(wait|longest)$/.test(bind) && A.b) A.b.picked[bind.slice(2)] = true; if (bind.startsWith('b|') && A.b) { A.b.say = ''; paint(); } else if (bind === 'pop|text' && A.pop?.say) { A.pop.say = ''; paint(); } },
    entered(bind) { if (bind === 'pop|text') on.popgo(); else if (bind?.startsWith('b|')) save(); },
  };
};
