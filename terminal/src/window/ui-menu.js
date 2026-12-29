// ---- One button, one menu (19 Dec 2026, the owner: "clean this up … make a new dropdown and combine it all"): the
// title bar's middle was three pills (the key box, the context, a dot ▾), each with its own menu. Now one button says
// the model, its effort and the context; its menu holds the models, the effort, the context and the key.
function ctxNow(st) {
  const m = st?.meter;
  if (m?.ctx && m.pct != null) return { pct: m.pct, tone: ctxTone(m.pct), used: m.ctxUsed != null ? kTok(m.ctxUsed) : '', of: m.ctxWord || '' };
  const ctx = st?.stats?.ctx, used = st?.stats?.ctxUsed;
  if (!ctx || used == null) return null;
  const pct = Math.max(0, Math.min(100, Math.round((used / ctx) * 100)));
  return { pct, tone: ctxTone(pct), used: kTok(used), of: Math.round(ctx / 1024) + 'k' };
}
function paintButton(st) {
  const b = document.getElementById('mbtn'), nm = document.getElementById('mbname'), ef = document.getElementById('mbeff'), cx = document.getElementById('mbctx');
  if (!b || !nm) return;
  let moved = false;
  const name = mmPretty(modelOnly(S.modelName || 'hearth code')), e = S.modelEff || '', c = ctxNow(st), paused = Boolean(st?.usage?.capped);
  if (nm.textContent !== name) { nm.textContent = name; moved = true; }
  if (ef.textContent !== e) { ef.textContent = e; moved = true; } ef.hidden = !e;
  const h = paused ? '<b class="bad">paused</b>' : c ? '<span class="cb8"><i class="' + (c.tone || '') + '" style="width:' + Math.max(2, c.pct) + '%"></i></span><span class="pc' + (c.tone ? ' ' + c.tone : '') + '">' + c.pct + '%</span>' + (c.used ? '<span class="cx8">· ' + esc(c.used) + ' of ' + esc(c.of) + '</span>' : '') : '';
  if (cx.dataset.h !== h) { cx.dataset.h = h; cx.innerHTML = h; moved = true; } cx.hidden = !h;
  b.classList.toggle('bad', paused);
  b.title = (S.modelName || name) + (e ? ' · ' + e + ' effort' : '') + (c ? ' · context ' + c.pct + '% of ' + c.of : '') + (paused ? ' · paused at the cap' : '') + ' — the model, effort, context and key';
  if (moved) fitBar();
}
const MM_SPEED = (ms) => (ms == null ? '' : ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s');
// ---- The menu in two panes (20 Dec 2026, the owner's pick "A · Two panes" of two new designs): the list on the left; on
// the right all about the model clicked (or reached with ↑↓) before you switch: where it runs, its context, how fast its
// first word came; for the one in use its effort, context and key there, and the Context view (what fills it, how it grew).
const mmSearchHtml = (q, words = 'Switch model…') => '<div class="mq"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg><span class="qt' + (q ? '' : ' ph') + '">' + (q ? esc(q) + '<i></i>' : words) + '</span><kbd>esc</kbd></div>';
const mmPick = (m) => (m.side === 'mac' ? 'data-local' : 'data-model') + '="' + esc(m.id) + '"';
const mmEffortHtml = (efs, lv) => (efs.length > 1 ? '<span class="seg">' + efs.map((l) => '<button data-effort="' + esc(l.id) + '" class="' + (l.id === lv ? 'on' : '') + '">' + esc(l.label) + '</button>').join('') + '</span>' : '');
function mmFacts(m, st) {
  const sv = st?.served, here = m.side === 'mac' || mmHere(m);
  const runs = m.where === 'Claude API' ? 'Anthropic' : m.id === 'hearth' ? (m.on && sv?.door ? serverName(sv.door) : 'hearth') : here ? 'This Mac' : 'Your server';
  const how = m.where === 'Claude API' ? 'via the Claude API' : m.id === 'hearth' ? 'via hearth' : here ? (m.side === 'mac' ? 'its own engine' : 'a service here') : m.where;
  const ctx = m.on ? ctxNow(st)?.of ?? m.ctx : m.ctx, z = m.on ? ctxSizesOf(st) : null;
  return [['Runs on', runs, how], ['Context', ctx || '—', z && z.sizes.length > 1 ? 'your size · up to ' + Math.round(z.limit / 1024) + 'k' : ctx ? 'what it can hold' : 'known once used'], ['First word', m.ms != null ? MM_SPEED(m.ms) : '—', m.ms != null ? (m.on ? 'last reply' : 'when last used') : 'not used yet']];
}
const mmFactsHtml = (f) => '<div class="facts">' + f.map(([k, v, n]) => '<div><span class="fk">' + esc(k) + '</span><span class="fv">' + esc(v) + '</span><span class="fn">' + esc(n) + '</span></div>').join('') + '</div>';
// Removing a model (20 Dec 2026, the owner: "add a small x … so i can delete if i want, with a confirm message"): the x
// on a row asks here first, in the right pane, saying what goes and what stays; Remove sends act 'model-forget'.
function forgetAskHtml(m) {
  const what = m.where === 'Claude API' ? 'hearth code forgets this setup on this Mac, and its key unless a Claude key of your list uses it. Your Anthropic account isn’t touched.'
    : m.id === 'hearth' ? 'hearth code forgets hearth’s address and key on this Mac. Your hearth account isn’t touched.'
    : 'hearth code forgets this setup on this Mac: its address (' + esc(m.where) + ') and any key. The service itself isn’t touched.';
  return {
    head: '<span class="mic warnic">' + mmIcon(m) + '</span><span class="mtx"><span class="mnm">Remove ' + esc(mmName(m)) + '?</span><span class="msub"><span>' + esc(mmPlace(m)) + '</span></span></span>',
    body: '<p class="why">' + what + '</p><p class="why">Connect it again any time with Connect a model.</p>',
    foot: '<span class="fnote">esc cancels</span><button class="btn" data-mforget-no="1">Cancel</button><button class="btn bad" data-mforget-yes="1">Remove</button>',
  };
}// The Context view (20 Dec 2026, the owner: "when you go to click this, show the metrics in the menu, on what is taking
// the context / … context history"): the meter in the right pane opens it in the menu, ← goes back. What fills it
// (ctx-parts.mjs ctxParts: the parts in their fixed colours, what came back from each kind of tool, the biggest single
// things) and how it grew, step by step (ctxHistory), against the window's size and where it cleans up.
const CTX_COLOR = { rules: '#338ced', notes: '#e76624', you: '#00a888', think: '#d28e05', said: '#e24d8b', calls: '#0aac23', results: '#9887ef' };
const pctOf = (n, of) => (of > 0 ? Math.round((n / of) * 100) : 0);
const k1 = (n) => (Math.max(0, n) / 1000).toFixed(1) + 'k'; // the parts, all in one unit
// How it grew, cleaned up (20 Dec 2026, the owner: "CLEAN THIS UP"): no words inside the plot; the scale in a gutter on
// the right (the window's size, where it cleans up, 0), your messages as short ticks under the line instead of dots on
// it, one dot at the end, and the steps under the plot.
function ctxGrewSvg(h, ctx, cleanAt, of) {
  const pts = h?.points ?? [], W = 232, P = 74, H = P + 9, top = ctx || Math.max(...pts, 1);
  if (pts.length < 2) return '<div class="cvnone">It draws once there are two steps.</div>';
  const x = (i) => 1 + (i / (pts.length - 1)) * (W - 6), y = (v) => P - (Math.min(v, top) / top) * (P - 2);
  const line = pts.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' '), end = pts.length - 1;
  const yc = cleanAt ? y(cleanAt) : null;
  const ticks = [...new Set(h.asks ?? [])].filter((i) => i < pts.length).map((i) => '<line class="ask" x1="' + x(i).toFixed(1) + '" x2="' + x(i).toFixed(1) + '" y1="' + (P + 3) + '" y2="' + (P + 9) + '"/>').join('');
  return '<div class="cvg" data-pts="' + pts.join(',') + '" data-asks="' + (h.asks ?? []).join(',') + '"><div class="cvp"><svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-label="How the context grew, step by step">'
    + '<line class="gr" x1="0" x2="' + W + '" y1="' + y(top).toFixed(1) + '" y2="' + y(top).toFixed(1) + '"/>' + '<line class="gr" x1="0" x2="' + W + '" y1="' + P + '" y2="' + P + '"/>'
    + (yc != null ? '<line class="cl" x1="0" x2="' + W + '" y1="' + yc.toFixed(1) + '" y2="' + yc.toFixed(1) + '"/>' : '')
    + '<path class="ar" d="' + line + ' L' + x(end).toFixed(1) + ' ' + P + ' L1 ' + P + ' Z"/><path class="ln" d="' + line + '"/>'
    + '<circle class="en" cx="' + x(end).toFixed(1) + '" cy="' + y(pts[end]).toFixed(1) + '" r="3.5"/>' + ticks
    + '<line class="xh" x1="0" x2="0" y1="0" y2="' + P + '" visibility="hidden"/></svg><span class="tip" hidden></span></div>'
    + '<div class="cvy"><span style="top:' + Math.max(0, y(top) - 7).toFixed(0) + 'px">' + esc(of || kTok(top)) + '</span>' + (yc != null && P - yc > 14 && yc - y(top) > 12 ? '<span class="c" style="top:' + (yc - 7).toFixed(0) + 'px">' + pctOf(cleanAt, top) + '%</span>' : '') + '<span style="top:' + (P - 7) + 'px">0</span></div>'
    + '<div class="cvx"><span><i class="askk"></i>you wrote</span>' + (yc != null ? '<span><i class="clk"></i>cleans up</span>' : '') + '<span class="r">step ' + pts.length + '</span></div></div>';
}
function ctxViewHtml(st, sel) {
  const p = st?.ctxParts, h = st?.ctxHistory, c = ctxNow(st), ctx = st?.stats?.ctx ?? 0, used = p?.total ?? st?.stats?.ctxUsed ?? 0, of = c?.of ?? kTok(ctx);
  const head = '<button class="mic bk" data-ctxback="1" title="Back to ' + esc(mmName(sel)) + ' (esc)" aria-label="Back"><svg viewBox="0 0 16 16"><path d="M10 3.5 5.5 8 10 12.5"/></svg></button>'
    + '<span class="mtx"><span class="mnm">Context</span><span class="msub"><span>' + esc(mmName(sel)) + ' · ' + esc(kTok(used)) + ' of ' + esc(of) + (c ? ' · ' + c.pct + '%' : '') + '</span></span></span>'
    + compactBtn('btn', 'Compact');
  const foot = '<span class="fnote">' + (p?.counted ? 'Each part is estimated from its text, then scaled to the server’s count.' : 'Estimated from this chat’s text.') + '</span><a class="flink" data-act="usage">Usage and sizes' + MM_GO + '</a>';
  if (!p) return { head, body: '<p class="why">What fills it shows once this chat has a step.</p>', foot };
  const parts = p.parts.filter((q) => q.tokens > 0);
  let body = '<div class="cvtop"><span class="cvbar" role="img" aria-label="' + esc(parts.map((q) => q.label + ' ' + kTok(q.tokens)).join(', ')) + '">' + parts.map((q) => '<i style="flex:' + q.tokens + ';background:' + CTX_COLOR[q.id] + '" title="' + esc(q.label + ' · ' + kTok(q.tokens) + ' · ' + pctOf(q.tokens, used) + '%') + '"></i>').join('')
    + (ctx > used ? '<i class="free" style="flex:' + (ctx - used) + '" title="' + esc('Free · ' + kTok(ctx - used)) + '"></i>' : '') + '</span>'
    + '<span class="cvsc"><span>0</span><span>' + esc(kTok(Math.max(0, ctx - used))) + ' free</span><span>' + esc(of) + '</span></span></div>';
  const rows = [...parts].sort((a, b) => b.tokens - a.tokens).map((q) => '<div class="cvr" title="' + esc(q.note) + '"><span class="sw" style="background:' + CTX_COLOR[q.id] + '"></span><span class="nm">' + esc(q.label) + '</span><span class="tk">' + esc(k1(q.tokens)) + '</span><span class="pc">' + pctOf(q.tokens, used) + '%</span></div>'
    + (q.id === 'results' && p.tools?.length ? '<div class="cvsub">' + p.tools.slice(0, 3).map((t) => '<span>' + esc(t.label) + ' <b>' + esc(k1(t.tokens)) + '</b></span>').join('') + '</div>' : '')).join('');
  const big = (p.biggest ?? []).map((b) => '<div class="cvb"><span class="bt">' + esc(b.tool) + '</span><span class="ba" title="' + esc(b.arg) + '">' + esc(b.arg || '—') + '</span><span class="tk">' + esc(k1(b.tokens)) + '</span></div>').join('');
  body += '<div class="cvcols"><div><div class="sec">What’s taking it<span>tokens · share</span></div>' + rows + '</div>'
    + '<div><div class="sec">How it grew<span>' + (h?.points?.length ?? 0) + ' steps</span></div>' + ctxGrewSvg(h, ctx, h?.cleanAt, of) + (big ? '<div class="sec gap">Biggest items</div>' + big : '') + '</div></div>';
  return { head, body, foot };
}// One size for both of the menu's views (20 Dec 2026, the owner: "MAKE THE MAIN DROPDOWN MENU THE SAME SIZE AS THE
// CONTEXT MENU DROPDOWN"): 880 × 458 (410 until the Size row came, 20 Dec 2026), so opening the Context view moves
// nothing. The model's view fills the room with readings: a fourth tile (this chat), the context's parts in the meter
// and its three biggest under it; a model not in use is set beside the one in use, row by row, so what changes on a
// switch is plain.
const ctxN = (w) => { const m = /^(\d+(?:\.\d+)?)\s*([kKmM])/.exec(String(w ?? '')); return m ? Math.round(Number(m[1]) * (/m/i.test(m[2]) ? 1048576 : 1024)) : null; };
function ctxBarHtml(st, cls = '') {
  const p = st?.ctxParts, ctx = st?.stats?.ctx ?? 0, used = p?.total ?? 0;
  if (!p) return '';
  const parts = p.parts.filter((q) => q.tokens > 0);
  return '<span class="cvbar' + cls + '">' + parts.map((q) => '<i style="flex:' + q.tokens + ';background:' + CTX_COLOR[q.id] + '"></i>').join('') + (ctx > used ? '<i class="free" style="flex:' + (ctx - used) + '"></i>' : '') + '</span>';
}
function ctxRowParts(st) {
  const p = st?.ctxParts, c = ctxNow(st);
  if (!p || !c) return ctxRowHtml(st);
  const used = p.total, all = [...p.parts].filter((q) => q.tokens > 0).sort((a, b) => b.tokens - a.tokens);
  return '<div class="nrow"><span class="k">Context</span><button class="cm" title="What’s taking it, and how it grew">' + ctxBarHtml(st, ' thin') + '<span class="cn"><b>' + esc(kTok(used)) + '</b> of ' + esc(c.of) + '</span>' + MM_GO + '</button>' + compactBtn('mini', 'Compact') + '</div>'
    + '<div class="ctop">' + all.map((q) => '<span class="cpart"><i style="background:' + CTX_COLOR[q.id] + '"></i><span class="nm">' + esc(q.label) + '</span><b>' + esc(k1(q.tokens)) + '</b></span>').join('') + '</div><div class="cmore"><a class="cvopen">What’s taking it, and how it grew' + MM_GO + '</a></div>';
}
// The context's size, picked in the menu (20 Dec 2026, the owner: "allow me to switch context levels based on what the
// server offer", then "the servers also allow 256k context, double check": hearth's door said 262,144 for their key): the
// sizes the server gives this key and no more (panels-context.mjs ctxWindowNow: hearth's door says the most a key takes,
// another service what its model holds; the owner's pick "Hide them" for the rest), in the Effort row's look. A size
// under what this chat holds asks first (their pick: the size changes at once, the next message sums the chat up to
// fit); one too small for what every message carries (the instructions and project notes) can't be picked. A click
// sends act ctx-set, as the old pop-up's sizes did.
function ctxSizesOf(st) {
  const w = st?.meter?.win;
  if (!w?.limit || !Array.isArray(w.sizes)) return null;
  const sizes = w.sizes.filter((s) => s.ok).map((s) => ({ n: s.n, word: s.word })); // what the server doesn't give is left out
  const p = st?.ctxParts, used = p?.total ?? st?.stats?.ctxUsed ?? w.used ?? 0;
  const fixed = p ? p.parts.filter((q) => q.id === 'rules' || q.id === 'notes').reduce((a, q) => a + q.tokens, 0) : 0;
  if (S.sizeNow && (w.ctx === S.sizeNow || Date.now() - (S.sizeAt ?? 0) > 4000)) S.sizeNow = null; // the app's word wins once it comes (or it refused)
  const on = S.sizeNow ?? w.ctx;
  return { on, used, fixed, limit: w.limit, hearth: Boolean(w.hearth), where: w.hearth ? 'hearth' : (w.service || 'this service'),
    sizes: sizes.map((s) => { const tight = fixed > 0 && fixed > s.n * 0.5; return { ...s, on: s.n === on, under: !tight && s.n < used, tight }; }) };
}
function sizeRowHtml(st) {
  const z = ctxSizesOf(st);
  if (!z || z.sizes.length < 2) return '';
  const lim = Math.round(z.limit / 1024) + 'k';
  const btn = (s) => '<button data-ctxsize="' + s.n + '" class="' + [s.on ? 'on' : '', s.under && !s.on ? 'under' : '', S.sizeAsk === s.n ? 'ask' : ''].filter(Boolean).join(' ') + '"'
    + (s.tight ? ' disabled title="Too small: the instructions and project notes alone are ' + esc(kTok(z.fixed)) + '"' : s.under && !s.on ? ' title="This chat holds ' + esc(kTok(z.used)) + ': your next message sums it up to fit"' : '') + '>' + esc(s.word) + '</button>';
  let note;
  if (S.sizeAsk) {
    const w = Math.round(S.sizeAsk / 1024) + 'k';
    note = '<div class="szn ask"><span class="t">This chat holds <b>' + esc(kTok(z.used)) + '</b>, more than ' + esc(w) + ': your next message sums it up first.</span><button class="btn sm" data-szno="1">Cancel</button><button class="btn sm go" data-szyes="' + S.sizeAsk + '">Use ' + esc(w) + '</button></div>';
  } else if (z.used > z.on * 0.9) {
    // picked under what the chat holds: it stays as it is until the next message, which sums it up to fit
    note = '<div class="szn warn"><span class="t">Your next message sums this chat up to fit ' + esc(Math.round(z.on / 1024) + 'k') + ' first.</span></div>';
  } else {
    note = '<div class="szn"><span class="t">' + esc(z.hearth ? 'hearth gives your key up to ' + lim + ' · smaller answers sooner, cleans up sooner' : z.where.charAt(0).toUpperCase() + z.where.slice(1) + ' takes up to ' + lim + ' · a new size loads the model again there') + '</span></div>';
  }
  return '<div class="nrow"><span class="k">Size</span><span class="seg sz">' + z.sizes.map(btn).join('') + '</span></div>' + note;
}
function pickSize(n) {
  const z = ctxSizesOf(S.last), s = z?.sizes.find((x) => x.n === n);
  if (!s || s.tight) return;
  if (s.on) { S.sizeAsk = null; renderDrops(); return; }
  if (s.under && S.sizeAsk !== n) { S.sizeAsk = n; renderDrops(); return; }
  S.sizeAsk = null; S.sizeNow = n; S.sizeAt = Date.now();
  send({ t: 'act', do: 'ctx-set', n });
  renderDrops();
}
function cmpHtml(sel, cur, st) {
  const fa = mmFacts(sel, st), fb = cur ? mmFacts(cur, st) : null, used = st?.ctxParts?.total ?? st?.stats?.ctxUsed ?? 0;
  const room = (m) => { const n = m.on ? st?.stats?.ctx : ctxN(m.ctx); if (!n) return ['—', 'known once used']; const pc = pctOf(used, n); return [kTok(used) + ' · ' + pc + '%', pc >= 90 ? 'it cleans up first' : 'fits']; };
  const rows = [['Runs on', fa[0], fb?.[0]], ['Context', fa[1], fb?.[1]], ['First word', fa[2], fb?.[2]], ['This chat', ['', ...room(sel)], cur ? ['', ...room(cur)] : null]];
  const cell = (f) => (f ? '<td><b>' + esc(f[1]) + '</b><small>' + esc(f[2]) + '</small></td>' : '<td></td>');
  return '<table class="cmp"><thead><tr><th></th><th>' + esc(mmName(sel)) + '</th><th>' + (cur ? esc(mmName(cur)) + ' · in use' : '') + '</th></tr></thead><tbody>'
    + rows.map(([k, a, b]) => '<tr><td class="ck">' + k + '</td>' + cell(a) + cell(b) + '</tr>').join('') + '</tbody></table>';
}
// The model in use when the list has no row for it (a model on this Mac that /model runs, a set-up not saved): its view
// still says how it is doing and holds the effort, the context and the key.
function nowRow(st) {
  if (!st) return null;
  const remote = Boolean(st.model?.remote);
  return { id: '_now', side: remote ? 'api' : 'mac', on: true, name: modelOnly(S.modelName ?? st.modelName ?? 'hearth code'), where: remote ? (st.model?.where || 'its service') : 'This Mac', ms: null, ctx: null };
}
function panesHtml(efs, lv, q, rows) {
  const st = S.last, sel = rows[S.modelCur] ?? rows.find((m) => m.on) ?? (S.modelQ ? null : nowRow(st));
  let list = '', i = 0;
  for (const [grp, title] of [['api', 'Online'], ['mac', 'This Mac']]) {
    const g = rows.filter((m) => m.grp === grp);
    if (g.length) list += '<div class="grp">' + title + '</div>' + g.map((m) => '<div class="it' + (i === S.modelCur ? ' cur' : '') + (m.on ? ' on' : '') + '" role="menuitemradio" aria-checked="' + Boolean(m.on) + '" data-i="' + i++ + '" ' + mmPick(m) + '><span class="ic' + (m.id === 'hearth' && m.side !== 'mac' ? ' hearth' : '') + '">' + mmIcon(m) + '</span><span class="l">' + esc(mmName(m)) + '</span><span class="c">' + (m.on ? MM_TICK : m.side === 'mac' ? '' : '<button class="x" data-mforget="' + (i - 1) + '" title="Remove ' + esc(mmName(m)) + '…" aria-label="Remove ' + esc(mmName(m)) + '"><svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg></button>') + '</span></div>').join('');
  }
  if (!rows.length) list += '<div class="none">' + (q ? 'No model matches “' + esc(q) + '”' : 'No model saved yet') + '</div>';
  let pane = null;
  const gone = S.mForget ? rows.find((m) => m.id === S.mForget.id && m.side === S.mForget.side) : null;
  if (gone) pane = forgetAskHtml(gone);
  else if (S.ctxView && sel?.on) pane = ctxViewHtml(st, sel);
  else if (sel) {
    const now = modelNow(st), pdot = S.modelDot ? ' ' + S.modelDot : '';
    // the server that answered last, when hearth's door named it (bridge.mjs served), else where it runs
    const line = sel.on ? [now.real ?? now.words, st?.served?.door ? 'on ' + serverName(st.served.door) : mmPlace(sel)].join(' · ') : mmPlace(sel);
    const head = '<span class="mic' + (sel.id === 'hearth' && sel.side !== 'mac' ? ' hearth' : '') + '">' + mmIcon(sel) + '</span><span class="mtx"><span class="mnm"' + (sel.on ? ' id="pillname" title="' + esc(S.modelTip ?? mmName(sel)) + '"' : '') + '>' + esc(mmName(sel)) + '</span><span class="msub">' + (sel.on ? '<i class="dot' + pdot + '" id="pilldot"></i>' : '') + '<span>' + esc(line) + '</span></span></span>'
      + '<span class="tag' + (sel.on ? ' on' : '') + '">' + (sel.on ? 'In use' : 'Not in use') + '</span>';
    if (sel.on) {
      const c = ctxNow(st), used = st?.ctxParts?.total ?? st?.stats?.ctxUsed ?? 0;
      pane = { head, body: mmFactsHtml([...mmFacts(sel, st), ['In this chat', kTok(used), c ? c.pct + '% of ' + c.of : 'tokens so far']])
        + '<div class="ctl">' + (efs.length > 1 ? '<div class="nrow"><span class="k">Effort</span>' + mmEffortHtml(efs, lv) + '</div>' : '') + sizeRowHtml(st) + ctxRowParts(st) + monthRowHtml(st) + '</div>' };
    } else {
      pane = { head, body: cmpHtml(sel, rows.find((m) => m.on && m.side !== 'mac') ?? rows.find((m) => m.on) ?? null, st),
        foot: '<span class="fnote">Your next message goes to it. This chat stays as it is.</span><button class="btn go" ' + mmPick(sel) + '>Use ' + esc(mmName(sel)) + '<kbd>↵</kbd></button>' };
    }
  }
  const right = pane ? '<div class="pvh">' + pane.head + '</div><div class="pvb">' + pane.body + '</div>' + (pane.foot ? '<div class="pvf">' + pane.foot + '</div>' : '') : '';
  return '<div class="mpop m2 panes' + (S.ctxView && sel?.on && !gone ? ' ctxv' : '') + '" id="mdrop" role="menu"><div class="pl">' + mmSearchHtml(q) + '<div class="ml">' + list + '</div></div><div class="pr">' + right + '</div>'
    + '<div class="ft"><a data-run="/model">All models</a><a data-run="/connections">Connections</a><a data-run="/remote">Connect a model</a><span class="keys">↑↓ select · ↵ use' + (efs.length > 1 ? ' · ←→ effort' : '') + '</span></div></div>';
}
const MM_GO = '<svg class="gt" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>';
// The context as the button shows it, with what you can do about it: the meter opens Details (the Claude API's usage and
// key, or the model's meter and the context's sizes), Compact makes room.
// The month on hearth, beside the context in the menu: how much is used and what is left; a click is /usage.
function monthRowHtml(st) {
  const m = st?.month;
  if (!m) return '';
  return '<div class="nrow"><span class="k">Usage</span><button class="cm" data-run="/usage" title="Where this month’s tokens went"><span class="cbar"><i class="' + (m.tone || '') + '" style="width:' + Math.max(m.pct ? 2 : 0, m.pct) + '%"></i></span><span class="cn"><b class="' + (m.tone || '') + '">' + esc(m.left) + ' left</b> of ' + esc(m.tokens) + '</span>' + MM_GO + '</button></div>';
}
function ctxRowHtml(st) {
  const c = ctxNow(st), card = Boolean(st?.meter);
  const why = 'The model’s meter and the context’s sizes';
  if (!c) return card ? '<div class="nrow"><span class="k">Context</span><button class="cm" data-act="usage" title="' + why + '">' + 'Its meter and sizes' + MM_GO + '</button></div>' : '';
  const meter = '<span class="cbar"><i class="' + (c.tone || '') + '" style="width:' + Math.max(2, c.pct) + '%"></i></span><span class="cn"><b class="' + (c.tone || '') + '">' + esc(c.used || c.pct + '%') + '</b>' + (c.used ? ' of ' + esc(c.of) : '') + '</span>';
  return '<div class="nrow"><span class="k">Context</span>' + (card ? '<button class="cm" data-act="usage" title="' + why + '">' + meter + MM_GO + '</button>' : '<span class="cm">' + meter + '</span>')
    + compactBtn('mini', 'Compact') + '</div>';
}
// The effort word the button shows after the model's name ("hearth-4.0 · High"), the menu's pick at once.
function effortLabel(st) { const efs = st?.efforts ?? [], id = S.effortNow ?? st?.effortLevel, e = efs.find((l) => l.id === id); return efs.length > 1 && e ? e.label : ''; }
function stepEffort(d) { const efs = S.last?.efforts ?? [], at = efs.findIndex((l) => l.id === (S.effortNow ?? S.last?.effortLevel)), to = efs[Math.max(0, Math.min(efs.length - 1, (at < 0 ? 0 : at) + d))]; if (to) pickEffort(to.id); }
// It hangs under the model's button, centred on it, inside the window (18 Dec 2026: the model's pill moved into this
// menu, so the button in the title bar's middle is its anchor).
function placeModelMenu() {
  const pop = document.getElementById('mdrop');
  if (!pop) return;
  const b = document.getElementById('mbtn')?.getBoundingClientRect();
  const mid = b ? (b.left + b.right) / 2 : innerWidth / 2;
  pop.style.top = ((b?.bottom ?? 0) + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(mid - pop.offsetWidth / 2, innerWidth - pop.offsetWidth - 8)) + 'px';
}
function openModelMenu(on) {
  S.modelMenu = on; S.effortNow = null; S.mForget = null; S.ctxView = false; S.sizeAsk = null; S.sizeNow = null;
  const b = document.getElementById('mbtn'); b?.classList.toggle('open', on); b?.setAttribute('aria-expanded', String(on));
  if (!on && S.menuPanel) { if (menuPanelOn()) keys('\x1b'); S.menuPanel = null; S.menuPanelSeen = false; }
  if (on) { S.find = false; S.folderMenu = false; S.usageCard = false; S.memCard = false; S.useCard = false; if (S.modeMenu) openModeMenu(false); S.modelQ = ''; S.modelCur = Math.max(0, menuRows().findIndex((m) => m.on)); renderUsage(S.last); }
  renderDrops();
}
function pickModel(id) { const m = (S.last?.models ?? []).find((x) => x.id === id); openModelMenu(false); if (m && !m.on) run('/remote ' + m.word); }
// A model on this Mac: /model <id> switches to it (from a remote too); one not here yet is got: /model <id> get.
function pickLocal(id) { const m = (S.last?.local ?? []).find((x) => x.id === id); openModelMenu(false); if (m && !m.on) run('/model ' + m.id + (m.ready ? '' : ' get')); }
function pickRow(m) { if (m) (m.side === 'mac' ? pickLocal : pickModel)(m.id); }
function pickEffort(l) { if (l !== (S.effortNow ?? S.last?.effortLevel) && run('/effort ' + l)) { S.effortNow = l; render(); renderDrops(); } }
function openModeMenu(on) {
  S.modeMenu = on;
  if (on) { S.subMenu = false; S.find = false; S.folderMenu = false; S.usageCard = false; S.memCard = false; S.useCard = false; S.modeCur = Math.max(0, MODE_MENU.findIndex(([k]) => k === S.last?.mode)); renderUsage(S.last); }
  renderDrops();
  if (S.last && put('modes', modesHtml(S.last))) fitModes();
}
function pickMode(k) { openModeMenu(false); if (k && k !== S.last?.mode) send({ t: 'act', do: 'mode', mode: k }); }
// The home page (5 Dec 2026, the owner's pick "the new home"): the greeting over the chat box, which sits in the middle;
// under the box (homeAfterHtml) quick starts that type their words into it, the chats to pick up, and this folder.
function homeHtml(st) {
  const h = new Date().getHours();
  // The folder and the model, as the title bar's button says it (24 Dec 2026, the owner's picks: the line said "hearth-4.0 ·
  // customers.hearth.monster · high effort", the service's own name with its address; the thinking level is in the title bar).
  return '<div class="home">' + LOGO + '<div><div class="ttl">' + (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + '</div><div class="sub">in ' + esc(st.start?.cwd || st.cwdShort) + ' · ' + esc(modelOnly(st.start?.model || st.modelName)) + '</div></div></div>';
}
// The third: only in a git folder (24 Dec 2026, the owner's pick: ~/Desktop offered "Review my changes" with no git to read them from).
const HOME_STARTS = [['Fix a bug', 'Find and fix the bug where '], ['Write tests', 'Write tests for ', 'git'], ['Refactor a file', 'Tidy up '], ['Explain this project', 'Give me a short tour of this project: what it does, how it runs, where things are.'], ['Review my changes', 'Review my uncommitted changes and list real problems, most serious first.', 'git'], ['Make a page', 'Make one page that shows ']];
// gitSummary (prompt.mjs): "branch main, no uncommitted changes" or "branch main, 3 changed files"
function gitFact(git) {
  const m = /^branch (\S+), (.*)$/.exec(String(git ?? ''));
  if (!m) return ['Not a git folder', 'Nothing to show'];
  return [m[1], m[2] === 'no uncommitted changes' ? 'Nothing to commit' : m[2].replace(/^./, (c) => c.toUpperCase())];
}
// Home, tidied (19 Dec 2026, the owner: "make this look cleaner and better"): quieter quick starts with an icon each,
// one list of recent chats in even columns (where it is open, how long, when), and this folder's facts in a card that
// ends where the list ends. A chat's title is shown as a title: no list dash, a picture as a mark, no shouting.
const HS_IC = [
  '<path d="M6 5.5V4a2 2 0 0 1 4 0v1.5M4.5 6.5h7v3a3.5 3.5 0 0 1-7 0zM2.5 8h2M11.5 8h2M3 12l1.8-1M13 12l-1.8-1M8 7.5v5"/>',
  '<path d="M6.5 2.5h3M7 2.5v4L3.8 12a1 1 0 0 0 .9 1.5h6.6a1 1 0 0 0 .9-1.5L9 6.5v-4M5.3 9.5h5.4"/>',
  '<path d="M10.5 3.5l2 2-7 7-2.5.5.5-2.5zM9 5l2 2"/>',
  '<path d="M3 3.5h4a1.5 1.5 0 0 1 1 .5 1.5 1.5 0 0 1 1-.5h4v9H9a1 1 0 0 0-1 .5 1 1 0 0 0-1-.5H3zM8 4v9"/>',
  '<path d="M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8z"/><circle cx="8" cy="8" r="2"/>',
  '<path d="M4 2.5h5l3 3v8H4zM9 2.5v3h3"/>',
];
const FACT_IC = {
  git: '<circle cx="5" cy="4" r="1.5"/><circle cx="5" cy="12" r="1.5"/><circle cx="11" cy="7" r="1.5"/><path d="M5 5.5v5M11 8.5c0 2-6 1-6 2"/>',
  mem: '<path d="M4.5 2.5h7v11L8 11l-3.5 2.5z"/>',
  chats: '<path d="M3 4h10v7H7l-3 2.5V11H3z"/>',
};
const ic16 = (d) => '<svg viewBox="0 0 16 16" aria-hidden="true">' + d + '</svg>';
// A chat's title as a title (shown only: the saved one is untouched)
function titleHtml(t) {
  let x = String(t ?? '').replace(/\s+/g, ' ').trim().replace(/^(?:[-–•*>]+\s*)+/, '');
  const letters = x.replace(/[^A-Za-z]/g, ''), caps = letters.replace(/[^A-Z]/g, '');
  if (letters.length >= 8 && caps.length / letters.length > 0.7) x = x.toLowerCase().replace(/\bi\b/g, 'I');
  x = x.replace(/^\s*\d?(?=\[Image #)/, '');
  x = x.replace(/^./, (c) => c.toUpperCase());
  // Every row starts with a mark, so every title starts on one line (24 Dec 2026: a title with a picture began 22 px after one
  // without): the picture's for a chat that began with one, a chat's for the others.
  const pic = /\[Image #\d+\]/.test(x);
  x = x.replace(/\[Image #\d+\]\s*/g, '').replace(/^./, (c) => c.toUpperCase());
  const mark = pic ? '<span class="pic" title="It began with a picture">' + ic16('<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><circle cx="6" cy="6.5" r="1.2"/><path d="M3 12l3.5-3.5 2.5 2.5 1.5-1.5 2.5 2.5"/>') + '</span>'
    : '<span class="pic chat">' + ic16(FACT_IC.chats) + '</span>';
  return mark + esc(x || 'Untitled chat');
}
function whereTagHtml(r) {
  if (r.openOn) return '<span class="wt open" title="A window on ' + esc(r.openOn.mac) + ' has it open: you will be asked before taking it over"><i></i>open on ' + esc(r.openOn.mac) + '</span>';
  if (r.mac) return '<span class="wt" title="Made on ' + esc(r.mac) + ', shared with this Mac">' + esc(r.mac) + '</span>';
  return '<span class="wt here">this Mac</span>';
}
function homeAfterHtml(st) {
  const s = st.start ?? {}, recent = (s.recent ?? []).slice(0, 5), [branch, changes] = gitFact(s.git);
  const rows = recent.length ? recent.map((r) => '<div class="hses" tabindex="0" role="button" data-resume="' + esc(r.id) + '"' + openAttr(r) + ' title="' + esc(r.title || 'Untitled chat') + '"><span class="t">' + titleHtml(r.title) + '</span>' + whereTagHtml(r) + '<span class="n">' + (r.turns || 0) + '</span><span class="a">' + (r.updated ? esc(ago(r.updated)) : '—') + '</span></div>').join('')
    : '<div class="hempty">No chats in this folder yet. Type in the box above to start one.</div>';
  const convs = s.convs ?? (s.recent ?? []).length;
  const theirs = (s.recent ?? []).filter((r) => r.mac), from = theirs[0]?.mac, nTheirs = s.theirs ?? theirs.length;
  const git = s.git ? esc(branch) + '<small>' + esc(changes.toLowerCase()) + '</small>' : 'Not a git folder';
  const mem = s.memory ? (s.memory.project ?? 0) + ' here<small>' + (s.memory.you ?? 0) + ' about you</small>' : 'Off';
  const chats = convs + ' here' + (from ? '<small>' + nTheirs + ' from ' + esc(from) + '</small>' : '');
  // (the app says "not a git repository" for a folder with none, prompt.mjs gitSummary: a repo's words begin with "branch")
  const inGit = /^branch\s/.test(String(s.git ?? ''));
  return '<div class="hstarts">' + HOME_STARTS.map(([l, , needs], i) => (needs === 'git' && !inGit ? '' : '<button class="hstart" data-start="' + i + '">' + ic16(HS_IC[i] || '') + esc(l) + '</button>')).join('') + '</div>'
    + '<div class="hgrid"><section class="hcard hrec"><div class="hhd"><span class="hl">Recent chats</span><span class="hcols"><span>where</span><span>msgs</span><span>when</span></span></div>' + rows
    + '<button class="hmore" data-act="side">All ' + convs + ' chats<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg></button></section>'
    + '<section class="hcard hfold"><div class="hhd"><span class="hl">This folder</span></div>'
    + '<div class="hfact"><span class="hi">' + ic16(FACT_IC.git) + '</span><span class="k">Git</span><span class="v">' + git + '</span></div>'
    + '<div class="hfact"><span class="hi">' + ic16(FACT_IC.mem) + '</span><span class="k">Memory</span><span class="v">' + mem + '</span></div>'
    + '<div class="hfact"><span class="hi">' + ic16(FACT_IC.chats) + '</span><span class="k">Chats</span><span class="v">' + chats + '</span></div></section></div>';
}
