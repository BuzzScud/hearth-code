// ---- the pill beside the model (12 Oct 2026, the owner's pick "2 · Gauge + card") --------------------------------
// The context and the model's memory (bridge.mjs meterOf). A click drops a card under it with the rest. (The Claude
// API's spend pill, its card and the key box left with the Claude API, 28 Dec 2026.)
const tok = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : Number(n).toLocaleString('en-US'));
const agoMs = (ms) => (ms < 90e3 ? Math.max(1, Math.round(ms / 1e3)) + ' s ago' : ms < 5400e3 ? Math.round(ms / 60e3) + ' min ago' : ms < 129600e3 ? Math.round(ms / 3600e3) + ' h ago' : Math.round(ms / 86400e3) + ' days ago');
// A free model's pill: the context used (amber at 70%, red at 85%: the footer's and the memory warning's points),
// then the memory (the Mac's in Activity Monitor's pressure colours; the service's GPU, amber while part of the model
// spills onto its CPU).
const ctxTone = (pct) => (pct >= 85 ? 'bad' : pct >= 70 ? 'warn' : null);
const macTone = (m) => (m?.pressure === 'critical' ? 'bad' : m?.pressure === 'tight' ? 'warn' : null);
const spills = (g) => g?.pct != null && g.pct < 100;
const gb = (bytes) => (bytes / 1e9).toFixed(1) + ' GB';
function worst(...tones) { return tones.includes('bad') ? 'bad' : tones.includes('warn') ? 'warn' : null; }
function ctxBar(pct, w) {
  const t = ctxTone(pct), ramp = t === 'bad' ? 'red' : t === 'warn' ? 'amber' : 'blue';
  return '<span class="fuel" style="width:' + w + '"><i class="left ' + ramp + '" style="width:' + Math.max(pct > 0 ? 3 : 0, pct) + '%"></i></span>';
}
// A model on the service not loaded yet: its context size is not known (bridge.mjs meterOf), so none is shown.
const sizing = (m) => m.remote && !m.ctx && (m.state === 'connecting' || m.state === 'loading');
function meterPill(m) {
  const parts = [];
  if (sizing(m)) parts.push('<span>ctx <span class="of">once loaded</span></span>');
  else if (m.ctx) parts.push((m.pct != null ? ctxBar(m.pct, '44px') : '') + '<span>ctx <b' + (ctxTone(m.pct) ? ' class="' + ctxTone(m.pct) + '"' : '') + '>' + (m.pct != null ? m.pct + '%' : '–') + '</b><span class="of"> of ' + esc(m.ctxWord) + '</span></span>');
  if (m.mac) parts.push('<span>Mac <b' + (macTone(m.mac) ? ' class="' + macTone(m.mac) + '"' : '') + '>' + m.mac.used.toFixed(1) + '</b>/' + Math.round(m.mac.total) + ' GB</span>');
  // A service that says neither the model's size nor its share on the GPU (hearth's door, 25 Nov 2026: "GPU null%") says nothing here.
  else if (m.gpu && (m.gpu.size || m.gpu.pct != null)) parts.push('<span>GPU <b' + (spills(m.gpu) ? ' class="warn"' : '') + '>' + (spills(m.gpu) ? m.gpu.pct + '%' : m.gpu.size ? gb(m.gpu.size) : m.gpu.pct + '%') + '</b>' + (spills(m.gpu) ? '<span class="of"> · rest on CPU</span>' : '') + '</span>');
  if (!parts.length) return '';
  const tone = worst(ctxTone(m.pct), macTone(m.mac), spills(m.gpu) ? 'warn' : null);
  return '<span class="upill free' + (tone ? ' ' + tone : '') + (S.usageCard ? ' open' : '') + '" data-act="usage">' + parts.join('<span class="sepv"></span>') + '</span>';
}
// The context alone, where no other pill says it (the Claude API, not paused): it left the working strip for the title
// bar (16 Dec 2026, the owner's pick "One line"), so it is said here and nowhere twice.
function ctxPill(st) {
  const ctx = st?.stats?.ctx, used = st?.stats?.ctxUsed;
  if (!ctx || used == null) return '';
  const pct = Math.max(0, Math.min(100, Math.round((used / ctx) * 100))), tone = ctxTone(pct);
  return '<span class="upill free plain' + (tone ? ' ' + tone : '') + '" title="The context this conversation uses">' + ctxBar(pct, '44px') + '<span>ctx <b' + (tone ? ' class="' + tone + '"' : '') + '>' + pct + '%</b><span class="of"> of ' + Math.round(ctx / 1024) + 'k</span></span></span>';
}
// The context window's meter and sizes (panels-context.mjs ctxWindowNow): a click on a size changes it (act ctx-set).
function ctxWinHtml(v) {
  const n = (x) => Number(x).toLocaleString('en-US'), kw = (x) => Math.round(x / 1024) + 'k';
  const span = Math.max(v.ctx, v.limit || v.ctx), at = (x) => Math.min(100, (x / span) * 100).toFixed(2) + '%';
  const who = v.hearth ? 'hearth' : esc(v.service);
  const why = v.limit && v.ctx === v.limit ? 'The most ' + who + ' takes. Smaller cleans up sooner and reads less each step, so replies start faster.'
    : 'Cleans up at ' + n(v.cleanAt || 0) + ': each step reads less, replies start sooner.' + (v.limit ? ' ' + kw(v.limit) + ' is the most ' + who + ' takes.' : '');
  return '<div class="cwnow"><span class="n">' + (v.pct ?? 0) + '%</span><span class="of">' + n(v.used) + ' of ' + n(v.ctx) + ' tokens</span>'
    + (v.left != null ? '<span class="left"><b>' + n(v.left) + '</b> to go<br>before it cleans up</span>' : '') + '</div>'
    + '<div class="cwtrack"><div class="u" style="width:' + at(Math.max(v.used, span / 200)) + '"></div>' + (v.cleanAt != null ? '<div class="mk" style="left:' + at(v.cleanAt) + '"></div>' : '')
    + (v.limit && v.limit !== v.ctx ? '<div class="mk end" style="left:' + at(v.ctx) + '"></div>' : '') + (v.limit ? '<div class="mk lim" style="left:calc(' + at(v.limit) + ' - 2px)"></div>' : '') + '</div>'
    + '<div class="cwlab"><span style="left:0">used ' + kw(v.used) + '</span>' + (v.cleanAt != null ? '<span class="cl" style="left:' + at(v.cleanAt) + '">cleans up ' + kw(v.cleanAt) + '</span>' : '')
    + (v.limit ? '<span class="lim" style="left:calc(' + at(v.limit) + ' - ' + (v.limit === span ? '120px' : '0px') + ')">' + who + '’s limit ' + kw(v.limit) + '</span>' : '') + '</div>'
    + '<div class="cwseg">' + v.sizes.map((x) => '<button data-ctxset="' + x.n + '" class="' + (x.on ? 'on' : '') + '"' + (x.ok ? '' : ' disabled title="' + esc(x.note) + '"') + '>' + esc(x.word) + (x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</button>').join('') + '</div>'
    + '<div class="cwwhy">' + why + ' Kept for ' + (v.hearth ? 'hearth' : 'this model') + '; the next request uses it.</div>';
}
function meterCardHtml(m) {
  const now = Date.now() - S.skew;
  const where = m.remote ? (m.where ? 'on ' + esc(m.where) : 'on the service') : 'on this Mac';
  const ct = ctxTone(m.pct);
  let ctx = '';
  if (m.win) ctx = ctxWinHtml(m.win);
  else if (m.ctx) {
    ctx = '<div class="ln"><span class="lbl">Context</span><span class="v">' + (m.ctxUsed != null ? Number(m.ctxUsed).toLocaleString('en-US') : '–') + '</span><span>of ' + Number(m.ctx).toLocaleString('en-US') + ' tokens</span><span class="r"><span class="big' + (ct ? ' ' + ct : '') + '">' + (m.pct != null ? m.pct + '%' : '–') + '</span></span></div>'
      + (m.pct != null ? '<div style="margin:8px 0 6px">' + ctxBar(m.pct, '100%').replace('class="fuel"', 'class="fuel" style="height:8px;border-radius:4px"').replace('style="width:100%"', '') + '</div>' : '')
      + '<div class="ln' + (ct ? ' ' + ct : '') + '">' + (ct === 'bad' ? '▲ nearly full: the oldest steps are summed up soon; /compact does it now' : ct === 'warn' ? '▲ filling up: /compact sums up the conversation to free room' : '<span style="color:var(--faint)">amber at 70%, red at 85% · /compact frees room</span>') + '</div>';
  } else if (sizing(m)) ctx = '<div class="ln"><span class="lbl">Context</span><span style="color:var(--faint)">its size shows once the model has loaded on the service</span></div>';
  let mem = '';
  if (m.mac) {
    const mt = macTone(m.mac);
    mem += '<div class="ln"><span class="lbl">Memory</span><span>Mac</span><span class="meter"><i style="width:' + Math.min(100, (m.mac.used / m.mac.total) * 100).toFixed(1) + '%' + (mt ? ';background:var(--' + mt + ')' : '') + '"></i></span><span class="r"><span class="v' + (mt ? ' ' + mt : '') + '">' + m.mac.used.toFixed(1) + ' of ' + Math.round(m.mac.total) + ' GB</span> · pressure ' + esc(m.mac.pressure) + '</span></div>';
    mem += '<div class="ln"><span class="lbl"></span>' + (m.state === 'off' ? '<span>the model is off and holds nothing · ctrl+t or /start loads it</span>' : m.modelGb ? '<span>the model holds <span class="v">' + m.modelGb.toFixed(1) + ' GB</span> of it (its file and its cache)</span>' : '<span style="color:var(--faint)">the model’s share shows once it has loaded</span>') + '</div>';
  } else if (m.gpu && (m.gpu.size || m.gpu.pct != null)) {
    const left = m.gpu.until ? Date.parse(m.gpu.until) - now : NaN;
    const stay = !Number.isFinite(left) ? '' : left > 86400000 ? 'kept loaded' : left > 0 ? 'unloads in ' + Math.max(1, Math.round(left / 60000)) + ' min' : '';
    mem += '<div class="ln"><span class="lbl">Memory</span><span>GPU</span><span class="meter"><i style="width:' + (m.gpu.pct ?? 100) + '%"></i></span><span class="r"><span class="v' + (spills(m.gpu) ? ' warn' : '') + '">' + (m.gpu.vram != null ? gb(m.gpu.vram) + ' of ' : '') + (m.gpu.size ? gb(m.gpu.size) : '') + '</span>' + (spills(m.gpu) ? ' <span class="warn">· ' + m.gpu.pct + '% on the GPU</span>' : ' · all on the GPU') + '</span></div>';
    mem += '<div class="ln"><span class="lbl"></span>' + (spills(m.gpu) ? '<span class="warn">the rest runs on its CPU, which is slower ·</span>' : '') + '<span style="color:var(--faint)">' + [stay, m.gpu.ms != null ? 'ping ' + m.gpu.ms + ' ms' : ''].filter(Boolean).join(' · ') + '</span></div>';
  } else if (m.remote) mem = '<div class="ln"><span class="lbl">Memory</span><span style="color:var(--faint)">' + (m.state === 'on' ? 'this service does not say what its model holds' : 'once the model is up on the service') + '</span></div>';
  const sp = m.speeds?.length > 1 ? (() => { const max = Math.max(...m.speeds), lo = Math.min(...m.speeds) * 0.6; return '<svg width="' + m.speeds.length * 12 + '" height="18" style="align-self:center">' + m.speeds.map((v, i) => { const h = 3 + ((v - lo) / Math.max(1, max - lo)) * 14; return '<rect x="' + i * 12 + '" y="' + (18 - h) + '" width="9" height="' + h + '" rx="1.5" fill="' + (i === m.speeds.length - 1 ? '#87d7ff' : '#0087af') + '"/>'; }).join('') + '</svg>'; })() : '';
  const speed = m.tps ? '<div class="sec"><div class="ln"><span class="lbl">Speed</span><span class="v">' + Math.round(m.tps) + ' tok/s</span>' + (m.ttft ? '<span>· ' + m.ttft.toFixed(1) + ' s to the first word</span>' : '') + '<span class="r">' + sp + '</span></div></div>' : '';
  return '<div class="ucard" id="ucard"><div class="hd">Context &amp; memory <span class="m">· ' + esc(m.name || '') + ' · ' + where + '</span><span class="r">free · no API bill</span></div>'
    + ctx + (mem ? '<div class="sec">' + mem + '</div>' : '') + speed
    + '<div class="src">' + (m.remote ? 'Runs on your service: nothing is billed. The context is this conversation’s; the memory is the service’s GPU (Ollama’s own figure, read every 30 s).' : 'Runs on this Mac: nothing is billed. The context is this conversation’s; the memory is the Mac’s, read every 5 s.') + '</div>'
    + '<div class="acts">' + compactBtn('bb', 'Compact now') + '<button class="bb" data-run="/model">Switch model</button></div></div>';
}
function renderUsage(st) {
  const slot = document.getElementById('uslot');
  const m = st?.meter;
  // The usage's place always holds something (18 Dec 2026): the model's meter, the context, or a plain
  // spacer, so the middle keeps its shape and the menu's placement has something to centre on.
  const h = (m ? meterPill(m) : '') || ctxPill(st) || '<span class="uspacer" aria-hidden="true"></span>';
  const real = !h.includes('uspacer');
  if (slot.dataset.h !== h) { slot.dataset.h = h; slot.innerHTML = h; fitBar(); }
  paintButton(st);
  if (!real && S.usageCard) { S.usageCard = false; renderDrops(); }
}
// Every saved key in one list (16 Dec 2026, the to-do's #3, the owner's picks: "3 keys in total, any mix of hearth and
// Claude"; at 3, "+ Add" stays and asks which key to swap out). Claude's keys with their month when on the Claude API, the
// names and ends the app sends when on hearth (hearth-tools.mjs hearthAccount claudeKeys), and hearth's one key.
const KEY_MAX = 3;
// This Mac's memory (20 Dec 2026): each reading the app takes (bridge.mjs 'mem', every 5 s; what is using it and how it
// moved come with it, mac-watch.mjs), and a state's copy. Quiet ("—", grey) once no reading came for 30 s.
const MEM_STALE_MS = 30_000;
function gotMem(m) {
  if (!m?.total) return;
  S.mem = m; S.memAt = Date.now();
  paintMem();
}
const memStale = () => !S.mem || Date.now() - S.memAt > MEM_STALE_MS;
function paintMem() {
  const b = document.getElementById('memb'); if (!b) return;
  const m = S.mem, stale = memStale();
  if (!m) { if (!b.hidden) { b.hidden = true; fitBar(); } return; }
  const tone = stale ? null : macTone(m), g = '<b class="mxgauge"><s style="width:' + (stale ? 0 : m.pct) + '%"></s></b>';
  const word = stale ? 'no reading' : m.pressure === 'critical' ? 'full' : m.pressure === 'tight' ? 'tight' : S.memSwapUp >= 0.2 ? 'spilling to disk' : '';
  const gEl = document.getElementById('memg'), pEl = document.getElementById('memp'), wEl = document.getElementById('memw');
  let moved = b.hidden;
  b.hidden = false;
  if (gEl.dataset.h !== g) { gEl.dataset.h = g; gEl.innerHTML = g; }
  const pct = stale ? '—' : m.pct + '%'; if (pEl.textContent !== pct) { pEl.textContent = pct; moved = true; }
  if (wEl.textContent !== word) { wEl.textContent = word; moved = true; } wEl.hidden = !word;
  // drawn with every state (30 a second while a reply streams): the class and the tip are set only when they change
  const cls = 'memb' + (tone ? ' ' + tone : '') + (stale ? ' stale' : '') + (S.memCard ? ' open' : '');
  if (b.className !== cls) b.className = cls;
  const tip = stale ? 'This Mac’s memory: no new reading for ' + Math.round((Date.now() - S.memAt) / 1000) + ' s' : 'This Mac’s memory: ' + m.used.toFixed(1) + ' of ' + Math.round(m.total) + ' GB in use (' + m.pct + '%) · pressure ' + m.pressure + (m.swap ? ' · swap ' + m.swap.toFixed(1) + ' GB' : '');
  if (b.title !== tip) b.title = tip;
  if (moved) fitBar();
  if (S.memCard) renderDrops();
}
// The memory menu (21 Dec 2026, the owner: "upgrade the design / functionality and mechanics of the memory bar"): the
// model menu's frame. On the left what is using the memory, app by app (mac-apps.mjs), with All of it on top; on the
// right the row picked: the whole Mac (what kind of memory, whether there is room, how it moved) or one app (what it is
// made of, how it moved, and Quit or Close, which ask first). A click or ↑↓ picks; hovering changes nothing.
const MX_KIND = [['app', 'Apps', '#338ced'], ['wired', 'macOS core', '#e76624'], ['compressed', 'Squeezed', '#9887ef'], ['cached', 'File cache', '#55555e'], ['free', 'Free', '#2e2e33']];
const MX_KIND_WHY = { app: 'What apps hold (App Memory in Activity Monitor)', wired: 'What macOS must keep in memory (Wired)', compressed: 'Memory not touched lately, packed smaller (Compressed)', cached: 'Files kept handy; given up the moment an app needs room (Cached Files)', free: 'Not used by anything' };
const MX_RANGE = [['m5', '5 minutes', 300], ['h1', '1 hour', 3600], ['d1', '1 day', 86400]];
const mxGb = (v) => (Math.round(v * 10) / 10).toFixed(1) + ' GB';
const mxMb = (mb) => (mb >= 1000 ? (mb / 1024).toFixed(1) + ' GB' : mb + ' MB');
const mxSecs = () => MX_RANGE.find(([k]) => k === S.memRange)[2];
const mxAge = (s) => (s >= 86400 ? Math.floor(s / 86400) + ' d' : s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' m' : Math.max(1, Math.floor(s / 60)) + ' m');
const mxClock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const MX_ICON = {
  all: '<svg viewBox="0 0 16 16"><rect x="3" y="4.5" width="10" height="7" rx="1.5"/><path d="M5.5 4.5v-2M8 4.5v-2M10.5 4.5v-2M5.5 13.5v-2M8 13.5v-2M10.5 13.5v-2"/></svg>',
  hearth: '<svg viewBox="0 0 16 16"><path d="M2.6 7.2 8 2.6l5.4 4.6v5.6a.8.8 0 0 1-.8.8H3.4a.8.8 0 0 1-.8-.8Z"/><path d="m6 8 1.8 1.6L6 11.2M9 11.2h1.6"/></svg>',
  claude: '<svg viewBox="0 0 16 16"><rect x="2.2" y="3.2" width="11.6" height="9.6" rx="1.8"/><path d="m5 6.4 1.8 1.6L5 9.6M8.4 9.8H11"/></svg>',
  app: '<svg viewBox="0 0 16 16"><rect x="2.6" y="2.6" width="10.8" height="10.8" rx="2.6"/><path d="M2.6 6h10.8"/></svg>',
  term: '<svg viewBox="0 0 16 16"><rect x="2.2" y="3.2" width="11.6" height="9.6" rx="1.8"/><path d="M2.2 6h11.6"/></svg>',
  macos: '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="8" rx="1.4"/><path d="M5.5 13.4h5M8 11v2.4"/></svg>',
  cmd: '<svg viewBox="0 0 16 16"><path d="m3.5 4.5 3.5 3.5-3.5 3.5M8.5 11.5h4"/></svg>',
  rest: '<svg viewBox="0 0 16 16"><path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.4"/></svg>',
};
const mxRows = () => [{ id: 'all', name: 'All of it', kind: 'all' }, ...(S.memApps?.list ?? [])];
const mxSel = () => mxRows().find((a) => a.id === S.memPick) ?? mxRows()[0];
// The readings of a range, oldest first: [[time, value, pressure]]; an app's own from its list.
function mxPoints(id) {
  const now = Date.now(), secs = mxSecs(), p = S.memPast?.[S.memRange];
  const pts = id === 'all' ? (p?.mac ?? []) : (p?.apps ?? []).filter((x) => x[1][id] != null).map((x) => [x[0], x[1][id] / 1024]);
  const a = id === 'all' ? null : S.memApps?.list?.find((g) => g.id === id);
  return (a ? [...pts.filter((x) => x[0] < S.memApps.at), [S.memApps.at, a.mem / 1024]] : pts).filter((x) => now - x[0] <= secs * 1000);
}
// How it moved: the line on a true clock (what was not recorded stays empty and says since when), the scale and the
// clock outside the plot, one dot at the end. The Mac's line takes the pressure's colour; an app's is blue.
function mxChart(id, top, W, P) {
  const pts = mxPoints(id), secs = mxSecs(), now = Date.now(), t0 = now - secs * 1000;
  if (pts.length < 2) return '<div class="mxnone" style="height:' + (P + 20) + 'px">It draws once there are two readings.</div>';
  const x = (t) => ((t - t0) / (secs * 1000)) * (W - 5), y = (v) => P - (Math.min(v, top) / top) * (P - 6);
  const col = (q) => (id !== 'all' ? '#338ced' : q === 'critical' ? 'var(--bad)' : q === 'tight' ? 'var(--warn)' : 'var(--ok)');
  let seg = '', run = [pts[0]];
  const flush = () => { if (run.length > 1) { const d = run.map((q, i) => (i ? 'L' : 'M') + x(q[0]).toFixed(1) + ' ' + y(q[1]).toFixed(1)).join(''), c = col(run[1][2]); seg += '<path d="' + d + 'L' + x(run.at(-1)[0]).toFixed(1) + ' ' + P + 'L' + x(run[0][0]).toFixed(1) + ' ' + P + 'Z" style="fill:' + c + ';opacity:.12"/><path class="ln" d="' + d + '" style="stroke:' + c + '"/>'; } };
  // no reading for this long (no window was open): the line breaks there
  const gap = 1000 * (id === 'all' ? { m5: 30, h1: 120, d1: 900 } : { m5: 150, h1: 150, d1: 1500 })[S.memRange];
  for (let i = 1; i < pts.length; i++) { if (pts[i][0] - pts[i - 1][0] > gap) { flush(); run = [pts[i]]; continue; } if (pts[i][2] !== run.at(-1)[2] && run.length > 1) { flush(); run = [run.at(-1)]; } run.push(pts[i]); }
  flush();
  const e = pts.at(-1), late = x(pts[0][0]) > 14;
  const dec = top < 2 ? 1 : 0;
  return '<div class="mxg" data-w="' + W + '"><div class="mxp" style="width:' + W + 'px"><svg width="' + W + '" height="' + P + '" viewBox="0 0 ' + W + ' ' + P + '">'
    + [0, .5, 1].map((f) => '<line class="gr" x1="0" x2="' + W + '" y1="' + y(top * f).toFixed(1) + '" y2="' + y(top * f).toFixed(1) + '"/>').join('') + seg
    + '<circle cx="' + x(e[0]).toFixed(1) + '" cy="' + y(e[1]).toFixed(1) + '" r="3.5" style="fill:' + col(e[2]) + '"/><line class="xh" y1="0" y2="' + P + '" visibility="hidden"/></svg><span class="mxtip" hidden></span></div>'
    + '<div class="mxy">' + [1, .5, 0].map((f) => '<span style="top:' + (y(top * f) - 7).toFixed(0) + 'px">' + (f ? (top * f).toFixed(dec || (top * f) % 1 ? 1 : 0) + ' GB' : '0') + '</span>').join('') + '</div>'
    + '<div class="mxx"><span>' + (late ? (W > 300 ? 'recorded since ' : 'since ') + mxClock(pts[0][0]) : mxClock(t0)) + '</span><span>now</span></div></div>';
}
const mxSeg = () => '<span class="mxseg" role="group" aria-label="How far back">' + MX_RANGE.map(([k, w]) => '<button data-mxr="' + k + '" class="' + (S.memRange === k ? 'on' : '') + '" aria-pressed="' + (S.memRange === k) + '">' + w + '</button>').join('') + '</span>';
// An app's change over the last hour (or as much of it as was recorded), in MB.
function mxMoved(id) {
  const p = (S.memPast?.h1?.apps ?? []).filter((x) => x[1][id] != null), a = S.memApps?.list?.find((g) => g.id === id);
  return p.length > 1 && a ? a.mem - p[0][1][id] : 0;
}
// What it means, in one line: the pressure first, then the disk, then who grew.
function mxSays(m) {
  const list = (S.memApps?.list ?? []).filter((a) => a.kind !== 'rest'), big = list.find((a) => a.kind !== 'macos');
  const grew = list.filter((a) => a.kind !== 'macos').map((a) => [a, mxMoved(a.id)]).sort((a, b) => b[1] - a[1])[0];
  const room = mxGb(Math.max(0, m.total - m.used)), more = grew?.[1] >= 100 ? ' ' + grew[0].name + ' grew the most lately: +' + mxMb(grew[1]) + '.' : '';
  if (m.pressure === 'critical') return ['bad', 'This Mac is out of room.', (big ? ' ' + big.name + ' holds the most, ' + mxMb(big.mem) + '.' : '') + ' Close what you don’t need.'];
  if (m.pressure === 'tight') return ['warn', 'Getting tight.', (big ? ' ' + big.name + ' holds the most, ' + mxMb(big.mem) + (grew?.[0] === big && grew[1] >= 100 ? ', and grew ' + mxMb(grew[1]) + ' lately.' : '.' + more) : '')];
  if (S.memSwapUp >= 0.2) return ['warn', 'Memory is spilling to the disk', ' (+' + mxGb(S.memSwapUp) + ' in 5 minutes), which slows the Mac.'];
  return ['ok', 'There is room.', ' About ' + room + ' more can be taken.' + more];
}
function mxAllPane(m) {
  const free = Math.max(0, m.total - m.used - (m.cached ?? 0)), v = { ...m, free }, kinds = MX_KIND.filter(([k]) => v[k] != null), [tone, a, b] = mxSays(m);
  return { head: '<span class="mic">' + MX_ICON.all + '</span><span class="mtx"><span class="mnm">This Mac’s memory</span><span class="msub">' + mxGb(m.used) + ' of ' + Math.round(m.total) + ' GB in use · ' + m.pct + '%</span></span><span class="mxtag ' + tone + '">' + (m.pressure === 'fine' ? (tone === 'warn' ? 'Spilling' : 'Fine') : m.pressure === 'tight' ? 'Tight' : 'Full') + '</span>',
    body: '<div class="mxbar">' + kinds.map(([k, n, c]) => (v[k] > 0 ? '<i style="flex:' + v[k] + ';background:' + c + '" title="' + n + ' · ' + mxGb(v[k]) + '"></i>' : '')).join('') + '</div>'
      + '<div class="mxkinds">' + kinds.map(([k, n, c]) => '<div title="' + esc(MX_KIND_WHY[k]) + '"><span><i style="background:' + c + '"></i>' + n + '</span><b>' + mxGb(v[k]) + '</b></div>').join('') + '<div title="Memory moved to the disk (Swap Used). It matters while it grows."><span>On the disk</span><b>' + mxGb(m.swap || 0) + '</b></div></div>'
      + '<p class="mxsay"><b class="' + tone + '">' + a + '</b>' + esc(b) + '</p>'
      + '<div class="mxhd">In use' + mxSeg() + '</div>' + mxChart('all', Math.round(m.total), 548, 150),
    foot: '<span class="fnote">' + (memStale() ? 'No new reading for ' + Math.round((Date.now() - S.memAt) / 1000) + ' s' : 'Read every 5 s, counted as Activity Monitor does') + '</span>' };
}
function mxAppPane(a, m) {
  const move = mxMoved(a.id), chats = a.parts.filter((p) => p.chat).length, sess = a.parts.filter((p) => p.session).length;
  const what = a.kind === 'rest' ? a.parts.length + ' smaller apps' : chats ? chats + ' conversation' + (chats > 1 ? 's' : '') + ' open' : sess ? sess + ' session' + (sess > 1 ? 's' : '') + ' open' : a.count + ' process' + (a.count > 1 ? 'es' : '');
  const max = 10, over = a.parts.length > max, shown = over ? a.parts.slice(0, max - 1) : a.parts, rest = a.parts.slice(shown.length);
  const top = a.parts[0]?.mem || 1;
  const row = (p) => {
    const note = p.here ? 'this window' : p.chat || p.session ? (p.mem && p.idle / p.mem > .7 ? 'idle · ' : '') + mxAge(p.secs) : p.count > 1 ? '× ' + p.count : '';
    return '<div class="mxr' + (p.chat && S.memAsk?.pid === p.pid ? ' ask' : '') + '"><span class="nm" title="' + esc(p.name) + '">' + esc(p.name) + '</span><span class="nt">' + note + '</span><span class="br"><i style="width:' + Math.max(2, (p.mem / top) * 100) + '%"></i></span><span class="sz">' + mxMb(p.mem) + '</span>'
      + (p.chat && !p.here ? '<button class="x" data-mxclose="' + p.pid + '" title="Close this conversation…" aria-label="Close ' + esc(p.name) + '"><svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg></button>' : '') + '</div>';
  };
  const pts = mxPoints(a.id), hi = Math.max(a.mem / 1024, ...pts.map((p) => p[1])), scale = [.25, .5, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 64].find((s) => s >= hi * 1.05) ?? Math.ceil(hi);
  let foot;
  const ask = S.memAsk;
  if (ask?.pid) foot = '<span class="fnote dimr">Close this conversation? It stays saved; a reply under way stops.</span><button class="btn" data-mxno="1">Cancel</button><button class="btn bad" data-mxyes="1">Close</button>';
  else if (ask) foot = '<span class="fnote dimr">Quit ' + esc(a.name) + '? It asks you first if something isn’t saved.</span><button class="btn" data-mxno="1">Cancel</button><button class="btn bad" data-mxyes="1">Quit</button>';
  else if (a.kind === 'app') foot = '<span class="fnote">Quitting frees about ' + mxMb(a.mem) + '</span><button class="btn" data-mxquit="1">Quit ' + esc(a.name) + '…</button>';
  else foot = '<span class="fnote">' + (a.kind === 'hearth' ? (a.parts.some((p) => p.chat && !p.here) ? 'Close a conversation with its ×. It stays saved.' : 'Close a conversation of this window with its tab.') : a.kind === 'claude' ? 'A session closes in its own Terminal tab.' : a.kind === 'macos' ? 'macOS looks after these itself.' : a.kind === 'term' ? 'Your terminal windows run in it: close a tab there.' : a.kind === 'rest' ? 'Each is small on its own.' : 'Started from a terminal.') + '</span>';
  return { head: '<span class="mic' + (a.kind === 'hearth' ? ' hearth' : '') + '">' + MX_ICON[a.kind] + '</span><span class="mtx"><span class="mnm">' + esc(a.name) + '</span><span class="msub">' + mxMb(a.mem) + ' · ' + what + '</span></span>' + (Math.abs(move) >= 50 && a.kind !== 'rest' ? '<span class="mxtag">' + (move > 0 ? '+' : '−') + mxMb(Math.abs(move)) + ' lately</span>' : ''),
    body: '<div class="mxcols' + (a.parts.some((p) => p.chat && !p.here) ? ' shut' : '') + '"><div><div class="mxhd">What it’s made of</div>' + shown.map(row).join('') + (over ? '<div class="mxr more"><span class="nm">' + rest.length + ' more</span><span></span><span></span><span class="sz">' + mxMb(rest.reduce((n, p) => n + p.mem, 0)) + '</span></div>' : '') + '</div>'
      + (a.kind === 'rest' ? '' : '<div><div class="mxhd">How it moved</div>' + mxSeg() + mxChart(a.id, scale, 168, 128) + '<div class="mxf"><span>Most it held</span><b>' + mxMb(Math.round(hi * 1024)) + '</b></div><div class="mxf" title="Not touched lately, so macOS packed it smaller"><span>Sitting idle</span><b>' + mxMb(a.idle) + '</b></div></div>') + '</div>', foot };
}
function memCardHtml(m) {
  const rows = mxRows(), sel = mxSel(), big = Math.max(1, ...rows.slice(1).map((a) => a.mem));
  const it = (a) => '<div class="it' + (a.id === sel.id ? ' cur' : '') + '" role="option" aria-selected="' + (a.id === sel.id) + '" data-mx="' + esc(a.id) + '"><span class="ic' + (a.kind === 'hearth' ? ' hearth' : '') + '">' + MX_ICON[a.kind] + '</span><span class="tx"><span class="l">' + esc(a.name) + '</span>' + (a.kind === 'all' ? '' : '<span class="br"><i style="width:' + Math.max(2, (a.mem / big) * 100) + '%"></i></span>') + '</span><span class="sz">' + (a.kind === 'all' ? mxGb(m.used) : mxMb(a.mem)) + '</span></div>';
  const p = sel.kind === 'all' ? mxAllPane(m) : mxAppPane(sel, m);
  return '<div class="ucard memx" id="memcard" role="dialog" aria-label="This Mac’s memory"><div class="pl" role="listbox" aria-label="What is using it">' + it(rows[0]) + '<div class="grp">What’s using it</div>' + (rows.length > 1 ? rows.slice(1).map(it).join('') : '<div class="mxnone">Looking…</div>') + '</div>'
    + '<div class="pr"><div class="pvh">' + p.head + '</div><div class="pvb">' + p.body + '</div><div class="pvf">' + p.foot + '</div></div>'
    + '<div class="ft"><a data-mxam="1">Open Activity Monitor</a><span class="keys">↑↓ select · esc close</span></div></div>';
}
// The pointer on the chart: a line and the reading at that time, kept through a new reading. It changes nothing else.
let mxAt = null;
function mxHover() {
  if (!S.memCard) return;
  const g = mxAt && document.elementFromPoint(mxAt[0], mxAt[1])?.closest('.mxp');
  if (!g) { document.querySelectorAll('.mxtip:not([hidden])').forEach((t) => { t.hidden = true; t.parentElement.querySelector('.xh').setAttribute('visibility', 'hidden'); }); return; }
  const id = mxSel().id, pts = mxPoints(id), W = +g.parentElement.dataset.w, secs = mxSecs() * 1000, t0 = Date.now() - secs;
  const at = t0 + ((mxAt[0] - g.getBoundingClientRect().left) / (W - 5)) * secs, q = pts.reduce((b, x) => (Math.abs(x[0] - at) < Math.abs(b[0] - at) ? x : b), pts[0]); if (!q) return;
  const px = ((q[0] - t0) / secs) * (W - 5), l = g.querySelector('.xh'), tip = g.querySelector('.mxtip');
  l.setAttribute('x1', px); l.setAttribute('x2', px); l.setAttribute('visibility', 'visible'); tip.hidden = false;
  tip.textContent = mxClock(q[0]) + ' · ' + (id === 'all' || q[1] >= 1 ? mxGb(q[1]) : Math.round(q[1] * 1024) + ' MB'); tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, px - tip.offsetWidth / 2)) + 'px';
}
document.addEventListener('mousemove', (e) => { mxAt = [e.clientX, e.clientY]; if (S.memCard) mxHover(); });
function mxClick(t) {
  const on = (s) => t.closest('#memcard ' + s);
  let x;
  if ((x = on('[data-mx]'))) { S.memPick = x.dataset.mx; S.memAsk = null; }
  else if ((x = on('[data-mxr]'))) { S.memRange = x.dataset.mxr; try { localStorage.setItem('hc-mem-range', S.memRange); } catch {} }
  else if ((x = on('[data-mxclose]'))) S.memAsk = { pid: +x.dataset.mxclose, name: mxSel().parts.find((p) => p.pid === +x.dataset.mxclose)?.name ?? 'it' };
  else if (on('[data-mxquit]')) S.memAsk = { app: mxSel().id };
  else if (on('[data-mxno]')) S.memAsk = null;
  else if (on('[data-mxyes]')) { const a = S.memAsk; S.memAsk = null; send(a.pid ? { t: 'act', do: 'mem-close', pid: a.pid } : { t: 'act', do: 'mem-quit', app: a.app }); }
  else if (on('[data-mxam]')) send({ t: 'act', do: 'mem-monitor' });
  else return false;
  renderDrops();
  return true;
}
function mxKey(k) {
  if (k === 'Escape' && S.memAsk) { S.memAsk = null; renderDrops(); return true; }
  if (k !== 'ArrowDown' && k !== 'ArrowUp') return false;
  const r = mxRows(), i = r.findIndex((a) => a.id === mxSel().id); S.memPick = r[(i + (k === 'ArrowDown' ? 1 : r.length - 1)) % r.length].id; S.memAsk = null; renderDrops(); return true;
}
function placeMemCard() {
  const c = document.getElementById('memcard'), b = document.getElementById('memb');
  // another menu opening closes the card (S.memCard false): the box says so too
  if (b && b.classList.contains('open') !== Boolean(S.memCard)) { b.classList.toggle('open', Boolean(S.memCard)); b.setAttribute('aria-expanded', String(Boolean(S.memCard))); }
  if (!c || !b) return;
  const r = b.getBoundingClientRect(), w = c.offsetWidth;
  c.style.left = Math.max(14, Math.min(innerWidth - 14 - w, r.left + r.width / 2 - w / 2)) + 'px';
  c.style.top = (r.bottom + 6) + 'px'; // where the model's menu opens
  mxHover();
}
function openMemCard(on) {
  S.memCard = on; S.memAsk = null; if (on) S.memPick = 'all';
  send({ t: 'act', do: 'mem-open', on }); // the apps are read every 5 s while it is open, once a minute otherwise
  if (on) { if (S.modelMenu) openModelMenu(false); if (S.modeMenu) openModeMenu(false); S.find = false; S.folderMenu = false; S.usageCard = false; renderUsage(S.last); }
  const b = document.getElementById('memb'); b?.classList.toggle('open', on); b?.setAttribute('aria-expanded', String(on));
  renderDrops();
}
try { const r = localStorage.getItem('hc-mem-range'); if (MX_RANGE.some(([k]) => k === r)) S.memRange = r; } catch {}
// a reading that stopped coming goes quiet; an open menu says it still is, so the apps go on being read
setInterval(() => { paintMem(); if (S.memCard && ws?.readyState === 1) send({ t: 'act', do: 'mem-open', on: true }); }, 10_000);
// The title bar at any width: the fewest steps (f1 … f4) that keep the left buttons and the right buttons 8px apart
// from the middle's pills (17 Dec 2026, the model's pill moved into the model menu; the usage pill sits left of the
// middle, the account box left of it).
function fitBar() {
  const L = tb.querySelector('.l'), R = tb.querySelector('.r');
  const apart = () => {
    const l = L.lastElementChild.getBoundingClientRect().right, r = R.firstElementChild.getBoundingClientRect().left;
    const u = document.querySelector('#uslot > *')?.getBoundingClientRect();
    const m = document.getElementById('mbtn')?.getBoundingClientRect();
    const k = document.getElementById('memb')?.getBoundingClientRect();
    const left = [u, m].filter((e) => e && e.width).reduce((x, e) => Math.min(x, e.left), innerWidth);
    const right = [u, m, k].filter((e) => e && e.width).reduce((x, e) => Math.max(x, e.right), 0);
    return l + 8 <= left && (right ? right + 8 <= r : left <= r);
  };
  tb.classList.remove('f1', 'f2', 'f3', 'f4');
  for (const f of ['f1', 'f2', 'f3', 'f4']) { if (apart()) return; tb.classList.add(f); }
}
// The mode row at any width: "shift+tab" gives way first, before the model's name has to end in ….
// The usage chip (useChipHtml, 26 Dec 2026) steps down with it: its "chat" goes first, then the row goes tight (the sub agents'
// words), then the chip keeps only today's number, then it goes. The server's name or the folder squeezed to … counts as no room
// too: the row itself never spills, its names shrink.
function fitModes() {
  const row = body.querySelector('.modes');
  if (!row) return;
  row.classList.remove('tight', 'nochat', 'short', 'nouse');
  const mn = row.querySelector('.mn'), chip = row.querySelector('.uchip');
  const cut = (e) => e && e.offsetParent !== null && e.scrollWidth > e.clientWidth + 1; // squeezed to nothing counts too
  const over = () => row.scrollWidth > row.clientWidth + 1 || cut(mn) || (chip && (cut(row.querySelector('.msn')) || cut(row.querySelector('.mf'))));
  for (const c of chip ? ['nochat', 'tight', 'short', 'nouse'] : ['tight']) if (over()) row.classList.add(c);
}
// The card under the usage pill, kept inside the window.
function placeCard() {
  const c = document.getElementById('ucard'), u = document.querySelector('#uslot .upill'), p = u?.offsetParent ? u : document.getElementById('mbtn');
  if (!c || !p) return;
  const r = p.getBoundingClientRect(), w = c.offsetWidth;
  c.style.left = Math.max(14, Math.min(innerWidth - 14 - w, r.left + r.width / 2 - w / 2)) + 'px';
}

// Drawing in parts (15 Oct 2026, the window audit: each state rebuilt the whole conversation, 17 ms a redraw on 1,050
// items while an answer streamed, and a selection in an earlier answer was lost at every word). Now each item keeps its
// own element while it is the same, and each other part (the answer under way, the status line, the prompt, the mode
// row) is written only when its own text changed. frame: which body is up ('main', 'screen' before the app draws as
// data, 'gone' once it quit); parts: the text last written into each part; drawn: each item's element and what made it.
let frame = null;
const parts = {};
const drawn = new Map();
let rowsVer = 0; // a step row opened or closed (openRows): the task rows are drawn again
function put(id, html) {
  if (parts[id] === html) return false;
  parts[id] = html;
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
  return true;
}
function frameOf(kind, html) {
  if (frame === kind && kind !== 'main') { if (put('frame', html)) body.innerHTML = html; return; }
  frame = kind;
  for (const k of Object.keys(parts)) delete parts[k];
  drawn.clear();
  if (kind !== 'main') { parts.frame = html; body.innerHTML = html; return; }
  body.innerHTML = '<div class="convo-wrap"><div class="convo" id="convo"><div id="top"></div><div id="items"></div><div id="live"></div></div>'
    + '<button class="back" id="back" data-act="latest" hidden>Jump to the latest</button></div>'
    + '<div id="trayat"></div><div id="menuat"></div><div class="pframe" id="pframe"><div class="status" id="status"></div><div id="bottom"></div></div><div id="modes"></div><div id="homeafter"></div><div id="full"></div>';
  chatStay.watch(document.getElementById('convo')); // it keeps to its newest until you scroll up or open a row (chat/steps.js)
  // A made-new conversation frame opens at its latest (17 Dec 2026, the owner: coming back from a place or another tab
  // landed mid-conversation with "Jump to the latest" to press): the first draw scrolls to the bottom, once.
  S.jumpNext = true;
}
// The items in order, each element made again only when its item (or what sits beside it, which decides a task row's
// corners) changed; the ones kept are left alone, so what you selected in them stays selected.
function itemsInto(list, box) {
  const seen = new Set();
  let at = box.firstChild;
  list.forEach((v, i) => {
    const prev = list[i - 1], next = list[i + 1];
    const ctx = (prev?.t ?? '') + '|' + (next?.t ?? '') + '|' + (v.t === 'taskrun' ? rowsVer : '');
    let d = drawn.get(v.key);
    if (!d || d.v !== v || d.ctx !== ctx) {
      const html = itemHtml(v, prev, next);
      if (!d || d.html !== html) {
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        const el = tpl.content.firstElementChild ?? document.createElement('span');
        if (d?.el === at) at = at.nextSibling;
        d?.el.remove();
        d = { el };
      }
      Object.assign(d, { v, ctx, html });
      drawn.set(v.key, d);
    }
    seen.add(v.key);
    if (d.el === at) at = at.nextSibling; else box.insertBefore(d.el, at);
  });
  while (at) { const n = at.nextSibling; at.remove(); at = n; }
  for (const k of drawn.keys()) if (!seen.has(k)) drawn.delete(k);
}
const atEnd = (c) => !c || c.scrollHeight - c.scrollTop - c.clientHeight < 40;
// Scrolled up from the newest: a button back to it (the conversation stops following then, chat/steps.js chatStay).
function backButton() { const b = document.getElementById('back'); if (b) b.hidden = chatStay.on || atEnd(document.getElementById('convo')); }
function render() {
  // another conversation just came in (a new one, or another tab): where the box was and the chat left, looked at before
  // the draw, for the glide after it (glideTo)
  let glide = null;
  if (S.swap) { S.swap = false; glide = glideFrom(); }
  if (S.gone) return frameOf('gone', '<div class="gone">hearth code has quit. Close this window, or run coding again.</div>');
  if (S.alone) return frameOf('alone', '<div class="alone"><div class="card"><h1>Start hearth code to use this window</h1><p>This is the page of hearth code’s own window. It fills in when the app runs behind it, so opened on its own it stays empty.</p><div class="cmd"><span class="gt">$</span><span>coding</span><button type="button" data-act="copycmd">Copy</button></div><p class="small">Type it in Terminal in any project folder: the window opens with your conversation.</p></div></div>');
  const st = S.last;
  // The model's name, its tip and its effort now live in the model menu's head (17 Dec 2026, the owner: the middle
  // pill moved into the menu); drawn there while the menu is open, and kept here for when it opens.
  const name = connectedName(st);
  const tip = st?.served && shownModel(st.served.model) !== shownModel(st.modelName) ? 'Asked for ' + shownModel(st.modelName) + ' · answered by ' + shownModel(st.served.model) + (st.served.door ? ' on ' + doorName(st.served.door) : '') : name;
  if (name !== S.modelName || tip !== S.modelTip) { S.modelName = name; S.modelTip = tip; fitBar(); }
  S.modelEff = effortLabel(st);
  S.modelDot = modelNow(st).dot;
  const md = document.getElementById('mbdot'); if (md) md.className = 'dot' + (S.modelDot ? ' ' + S.modelDot : '');
  paintButton(st);
  window.setxTick?.(st);
  window.railWho?.();
  window.LP?.fresh();
  renderUsage(st);
  // The + menu too (27 Dec 2026, the owner: "the broswer doesnt toggle on and off"): its switches are the app's, so a
  // click flipped Browser in the app and the chip came, but the open menu kept the switch it was drawn with.
  if (S.usageCard || S.find || S.modeMenu || S.subMenu || S.modelMenu || S.useCard || S.connMenu) renderDrops();
  if (S.side) renderSide();
  // Before the app draws as data (the folder question, the safety check): its own screen, as drawn.
  if (!st) return frameOf('screen', '<div class="screen">' + (S.screen ? runsHtml(S.screen.rows) : '<span style="color:var(--faint)">Starting hearth code…</span>') + '</div>');
  if (frame !== 'main') frameOf('main');
  // Its place is held across the draw (chat/steps.js chatStay: 17 Dec 2026, "it keeps jumping up and down", and 21 Dec 2026,
  // "always snapped to the bottom"): at its newest while it follows, else what you were looking at stays where it was.
  // Looked at before the draw: the status strip and the box under it can resize the conversation itself.
  chatStay.look();
  const all = S.order.map((k) => S.items[k]).filter(Boolean);
  const home = st.hold && !all.some((v) => v.t === 'user');
  const top = document.getElementById('top');
  top.className = home ? 'fill' : '';
  body.classList.toggle('homepage', Boolean(home));
  put('homeafter', home && !st.bare ? homeAfterHtml(st) : '');
  const rd = document.getElementById('raildot'); if (rd) rd.className = 'dot' + (S.modelDot ? ' ' + S.modelDot : '');
  // over a conversation nothing (6 Dec 2026, "1 · Tidy"): the tab, the title bar and the footer say what the header said
  put('top', home ? homeHtml(st) : '');
  // the conversation with its timeline (steps-page.js, 27 Oct 2026): the parts of each reply, the one under way among them
  tlDraw(home ? [] : all, home ? null : st, document.getElementById('items'));
  put('live', '');
  // home says the model once, in its greeting: no "Ready" row over the box (a model starting or loading still shows)
  putStatus(home && (st.live?.phase ?? 'idle') !== 'working' && !st.queued && modelNow(st).words === 'Ready' ? '' : statusHtml(st.live || {}));
  // the tray in a place of its own: a key typed draws the box again, never its pictures
  put('trayat', st.perm || (st.panel && !(S.modelMenu && S.menuPanel && st.panel.kind === S.menuPanel)) ? '' : trayHtml(st.tray));
  // the / menu over the frame; in the frame the strip and the prompt (a question or a panel in the prompt's place: no frame)
  const inMenu = Boolean(S.modelMenu && S.menuPanel && st.panel && st.panel.kind === S.menuPanel);
  const boxed = !st.perm && (!st.panel || inMenu);
  const bottomChanged = put('menuat', boxed ? menuHtml(st.menu) : '');
  // /connections' key field keeps what is typed and its focus when the board is drawn again (a check that came back).
  const ck = document.getElementById('ckey'), ckVal = ck ? ck.value : null, ckFocus = ck && document.activeElement === ck;
  const askF = askFocusSave();
  if (!st.perm?.box) { for (const k of Object.keys(ASK_DRAFT)) delete ASK_DRAFT[k]; }
  if (put('bottom', st.perm ? permHtml(st.perm) : st.panel && !inMenu ? (st.panel.board ? boardHtml(st.panel.board) : panelHtml(st.panel.rows)) : promptHtml(st))) { delete parts.pbar; delete parts.pconn; PT.sent = 0; askFocusBack(askF); }
  if (S.focusPrompt && !st.perm) { S.focusPrompt = false; ptField()?.focus(); }
  if (document.getElementById('pbar')) { put('pconn', connHtml(st)); put('pbar', barHtml(st)); syncPrompt(st); }
  { const k2 = document.getElementById('ckey'); if (k2) { if (ckVal !== null && k2 !== ck) k2.value = ckVal; if (ckFocus || (k2 !== ck && !k2.value)) k2.focus(); } }
  document.getElementById('pframe').classList.toggle('on', boxed);
  if (put('modes', modesHtml(st))) fitModes();
  put('full', st.full ? '<div class="full ansi">' + runsHtml(st.full.rows) + '</div>' : '');
  if (st.full && document.activeElement?.id === 'ptext') document.activeElement.blur(); // the board has the keys now
  chatStay.keep();
  if (bottomChanged) document.getElementById('menu')?.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  if (glide) glideTo(glide);
  // a chat drawn ahead empty (a saved one reopened, a sleeping one woken): its conversation comes in as it arrives
  if (S.fillIn) { S.fillIn = false; if (all.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) partsIn(['items']); }
}
// the status line, not there at all while it is empty (the part under way says the rest)
// The conversation's scroll is held across it (17 Dec 2026, the owner's screen recording: "the chat ui is jumping"): in
// the window's WebKit a status line written again (container-type: inline-size, for its narrow-column words) pulled the
// conversation up 18 px with nothing changed in its size, four times a second while it worked, until the next draw
// pinned it back. Pinned to the bottom it stays pinned; scrolled up, it stays where the reader left it.
function putStatus(html) {
  chatStay.look();
  put('status', html);
  const el = document.getElementById('status'); if (el) el.hidden = !html;
  chatStay.keep();
}
setInterval(() => {
  const L = S.last?.live;
  if (L?.phase !== 'working' || frame !== 'main') return;
  putStatus(statusHtml(L));
  window.tlBarTick?.();
}, 250);
// a background command running after the reply: its chip's clock, each second (jobsChipHtml); not on the home page
setInterval(() => {
  const st = S.last;
  if (!st?.jobs?.length || st.live?.phase === 'working' || frame !== 'main' || document.body.classList.contains('homepage')) return;
  putStatus(statusHtml(st.live || {}));
}, 1000);

// A search box drawn again keeps its caret (15 Oct 2026, the window audit: the box was made anew at each letter with its
// caret at the start, so "tax" came out "xat" and found nothing). focus: put the caret in it even if it was elsewhere.
function keepField(id, draw, focus) {
  const old = document.getElementById(id);
  const had = old && document.activeElement === old ? [old.selectionStart, old.selectionEnd] : null;
  draw();
  const el = document.getElementById(id);
  if (!el || !(had || focus)) return;
  el.focus();
  const end = el.value.length;
  el.setSelectionRange(had ? had[0] : end, had ? had[1] : end);
}
// The side bar and the drop-downs follow the app while they are open (its files and to-dos), drawn only when changed.
let sideHtml = '', dropsHtml = '';
function renderSide() {
  // Closed, it is out of reach of Tab too (inert), not only out of sight.
  side.inert = !S.side;
  if (!S.side) { side.classList.remove('open'); sideHtml = ''; return; }
  side.classList.add('open');
  const q = S.q.trim().toLowerCase();
  const chats = (S.sessions ?? []).filter((c) => !q || String(c.title).toLowerCase().includes(q));
  const files = S.last?.files ?? [], todos = S.last?.todos ?? [];
  const done = todos.filter((t) => t.status === 'done' || t.status === 'completed').length;
  // Only a conversation opens on a click; the files and to-dos are lists to read (row static: no hand, no hover).
  const sh = S.last?.shared;
  const shared = sh?.with ? '<div class="shared' + (sh.ok ? '' : ' off') + '"><span class="dot"></span>' + (sh.ok ? 'Shared with ' + esc(sh.with) + ' · up to date' : esc(sh.with) + ' not reached · its chats as last copied') + '</div>' : '';
  const h = '<div class="in"><div class="search">' + I.search + '<input id="sq" placeholder="Search conversations" value="' + esc(S.q) + '"></div>' + shared
    + '<div class="sect"><span class="lbl">Conversations</span><span class="r">' + chats.length + '</span></div>' + (chats.length ? chats.map(chatRow).join('') : '<div class="row static"><span class="t" style="color:var(--faint)">' + (S.sessions == null ? 'Loading…' : q ? 'None match “' + esc(S.q.trim()) + '”' : 'None saved in this folder yet') + '</span></div>')
    + '<div class="sect"><span class="lbl">Files changed</span><span class="r">' + files.length + '</span></div>' + (files.length ? files.map((f) => '<div class="row static"><span class="t">✎ ' + esc(f.name) + '</span><span class="a"><span style="color:var(--accent)">+' + f.add + '</span> <span style="color:var(--bad)">−' + f.del + '</span></span></div>').join('') : '<div class="row static"><span class="t" style="color:var(--faint)">None in this conversation yet</span></div>')
    + '<div class="sect"><span class="lbl">To-do</span><span class="r">' + done + '/' + todos.length + '</span></div>' + (todos.length ? todos.map((t) => { const ok = t.status === 'done' || t.status === 'completed'; return '<div class="row static"><span class="a" style="color:' + (ok ? 'var(--accent)' : 'var(--faint)') + '">' + (ok ? '✓' : t.status === 'in_progress' ? '◐' : '○') + '</span><span class="t">' + esc(t.text) + '</span></div>'; }).join('') : '<div class="row static"><span class="t" style="color:var(--faint)">No to-do list yet</span></div>') + '</div>';
  if (h === sideHtml) return;
  sideHtml = h;
  keepField('sq', () => { side.innerHTML = h; }, false);
}
function renderDrops() {
  let h = '';
  if (S.folderMenu) h += '<div class="drop atrail" style="width:360px"><div class="lbl" style="padding:4px 8px 6px">This window works in</div><div class="row static"><span class="t" style="font-family:var(--mono)">' + esc(S.folder) + '</span></div><div class="row" tabindex="0" role="button" data-act="reveal"><span class="t">Show in Finder</span></div><div class="row" tabindex="0" role="button" data-act="other"><span class="t">Open another folder…</span><span class="a">a new window</span></div></div>';
  if (S.usageCard && S.last?.meter) h += meterCardHtml(S.last.meter);
  if (S.modeMenu && S.last) h += modeMenuHtml();
  if (S.subMenu && S.last) h += subMenuHtml();
  if (S.useCard && S.last?.use) h += useCardHtml(S.last.use);
  if (S.connMenu && S.last?.conn) h += connMenuHtml(S.last.conn);
  if (S.modelMenu && S.last) h += modelMenuHtml();
  if (S.memCard && S.mem) h += memCardHtml(S.mem);
  if (S.take) h += takeCardHtml(S.take);
  if (S.toast) h += '<div class="toast">' + esc(S.toast) + '</div>';
  if (h !== dropsHtml) {
    dropsHtml = h;
    drops.innerHTML = h;
  }
  placeCard();
  placeModeMenu();
  placeSubMenu();
  placeUseCard();
  placeConnMenu();
  placeModelMenu();
  placeMemCard();
}
// Your other Mac's mark on a conversation it has too: its name, or "● open on M2" while a window there has it open.
function macTag(c) { return c.openOn ? '<span class="mtag open">● open on ' + esc(c.openOn.mac) + '</span>' : c.mac ? '<span class="mtag">' + esc(c.mac) + '</span>' : ''; }
const openAttr = (c) => (c.openOn ? ' data-openon="' + esc(c.openOn.mac) + '"' : '');
const convById = (id) => (S.sessions ?? []).find((c) => c.id === id) ?? (S.last?.start?.recent ?? []).find((c) => c.id === id) ?? null;
// Ask first (the owner's pick): a conversation open in a window on the other Mac is taken over only after a yes.
function takeCardHtml(k) {
  const me = S.last?.shared?.me || 'this Mac';
  return '<div class="drop take" role="dialog" aria-label="Open on ' + esc(k.mac) + '"><h3>Open on ' + esc(k.mac) + ' right now</h3>'
    + '<p><b>' + esc(k.title) + '</b> is open in a window on ' + esc(k.mac) + (k.updated ? ', last saved ' + esc(ago(k.updated)) + ' ago' : '') + '.</p>'
    + '<p>Take it over here? ' + esc(k.mac) + '’s window stops saving it and says it continued on ' + esc(me) + '. Everything up to its last save comes with it.</p>'
    + '<div class="bts"><button class="btn" data-take="no">Cancel</button><button class="btn pri" data-take="yes">Take it over</button></div></div>';
}
async function loadSessions() { try { S.sessions = await (await fetch('/sessions?t=' + T)).json(); } catch { S.sessions = []; } }
// A saved conversation in the lists: a click picks it up here; ↗ (or ⌘Enter on the row) opens it in a window of its own.
function chatRow(c) {
  return '<div class="row" tabindex="0" role="button" data-resume="' + esc(c.id) + '"' + openAttr(c) + '><span class="t">' + esc(c.title) + '</span><span class="a">' + macTag(c) + esc(ago(c.updated)) + '</span>'
    + '<button class="nw" tabindex="-1" data-newwin="' + esc(c.id) + '" title="Open in a new window (⌘Enter)">↗</button></div>';
}
