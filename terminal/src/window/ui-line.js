const T = new URLSearchParams(location.search).get('t');
const S = { items: {}, order: [], steps: {}, last: null, screen: null, folder: '', side: false, find: false, folderMenu: false, usageCard: false, useCard: false, memCard: false, mem: null, memAt: 0, memApps: null, memPast: null, memSwapUp: 0, memPick: 'all', memAsk: null, memRange: 'm5', modeMenu: false, modeCur: 0, subMenu: false, subCur: 0, q: '', toast: null, follow: true, sessions: null, gone: false, tps: [], skew: 0 };
/*chat:esc{*/
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/*}chat:esc*/
const svg = (d, s = 15) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
const I = {
  side: svg('<rect x="2.5" y="3" width="11" height="10" rx="2"/><path d="M6.5 3v10"/>'), plus: svg('<path d="M8 3.5v9M3.5 8h9"/>'),
  remote: svg('<path d="M3 6h9.5l-2.5-2.5M13 10H3.5L6 12.5"/>', 14), loop: svg('<path d="M12.5 7A4.5 4.5 0 0 0 4 5.2M3.5 9A4.5 4.5 0 0 0 12 10.8"/><path d="M4 2.8v2.6h2.6M12 13.2v-2.6H9.4"/>', 14),
  help: svg('<circle cx="8" cy="8" r="5.5"/><path d="M6.6 6.4a1.5 1.5 0 1 1 2.1 1.4c-.5.2-.7.6-.7 1.1M8 11.2v.1"/>', 14), gear: svg('<circle cx="8" cy="8" r="2.2"/><path d="M8 2v2M8 12v2M2 8h2M12 8h2M3.8 3.8l1.4 1.4M10.8 10.8l1.4 1.4M3.8 12.2l1.4-1.4M10.8 5.2l1.4-1.4"/>'),
  folder: svg('<path d="M2.5 4.5h4l1.2 1.5h5.8v6.5h-11z"/>'), search: svg('<circle cx="7" cy="7" r="4"/><path d="M10 10l3 3"/>', 14),
};
const tb = document.getElementById('tb');
tb.innerHTML = tb.innerHTML.replace('ICON_SEARCH', I.search);
const body = document.getElementById('body'), side = document.getElementById('side'), drops = document.getElementById('drops');
// The rail (places.js draws it, 11 Dec 2026): every place of the app, on the left of the tabs, under the title bar.
const rail = document.getElementById('rail');
function placeRail() { window.railFit?.(); placeAct(); }
// The workbench's tools in the rail, under Code (the same bar, moved: the workbench keeps drawing it).
// workbench-host.js calls it once it is mounted.
function placeAct() {
  const act = document.querySelector('.wbx-act'), wb = document.getElementById('wb'), at = rail.querySelector('.codeat');
  if (!act || !wb) return;
  if (at) { if (act.parentElement !== rail || act.nextElementSibling !== at) rail.insertBefore(act, at); }
  else if (act.parentElement !== wb) wb.prepend(act);
}
window.placeAct = placeAct;

// ---- the line to the app -----------------------------------------------------------------------------
let ws = null;
// The page with no window server behind it (opened as a file, or without its word): nothing will ever draw, so it says
// how to start hearth code instead of staying an empty frame.
const ALONE = location.protocol === 'file:' || !T;
function connect() {
  if (ALONE) { S.alone = true; render(); return; }
  ws = new WebSocket('ws://' + location.host + '/ws?t=' + T);
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'hello' || m.t === 'tabs') gotTabs(m);
    // A hello with no drawn state and ready false is a tab whose app is still starting (a new chat, a saved one reopened, a
    // sleeping one woken): the page draws it itself at once (drawAhead) and the app's first state, the same tab, fills it
    // in. With nothing shown yet (the window's first tab) it draws as before.
    if (m.t === 'hello') {
      if (m.state?.start) S.homeSeen = m.state.start;
      if (!m.state && m.ready === false && S.last) { if (S.ahead !== m.active) drawAhead(m); }
      else { const ahead = S.ahead === m.active ? S.aheadKind : null; S.ahead = null; S.fillIn = ahead === 'chat'; const was = S.shownTab; S.shownTab = m.active; if (m.state?.mem) gotMem(m.state.mem); S.items = m.state?.items ?? {}; S.order = m.state?.order ?? []; S.steps = m.state?.steps ?? {}; S.last = m.state; S.folder = m.folder; wantScreen(); if (was !== m.active) { S.jumpNext = true; S.swap = was != null; PT.sent = 0; PT.force = true; } render(); fit(); }
      window.WBHOST?.state?.(m, true);
    }
    else if (m.t === 'mem') { if (m.apps) S.memApps = m.apps; if (m.past) S.memPast = m.past; if (m.swapUp != null) S.memSwapUp = m.swapUp; gotMem(m.mem); }
    else if (m.t === 'state') { if (m.start) S.homeSeen = m.start; window.WBHOST?.state?.(m, false); if (m.mem) gotMem(m.mem); Object.assign(S.items, m.items); if (m.steps) Object.assign(S.steps, m.steps); if (m.order) { S.order = m.order; const keep = new Set(m.order); for (const k of Object.keys(S.items)) if (!keep.has(k)) delete S.items[k]; } S.last = m; S.skew = Date.now() - m.now; if (m.live?.tps) S.tps = [...S.tps.slice(-40), m.live.tps]; wantScreen(); render(); }
    // server.mjs resets when an app dials: a tab the page drew ahead has nothing of the app's to clear, so it stays
    // (S.ahead); an app started again (/update) clears as before
    else if (m.t === 'reset') { if (S.ahead == null) { S.items = {}; S.order = []; S.steps = {}; S.last = null; wantScreen(); render(); } }
    else if (m.t === 'tabs') { if (m.why) toast(m.why); }
    else if (m.t === 'screen') { S.screen = m; if (!S.last) render(); }
    else if (m.t === 'exit') { S.gone = true; render(); }
    else if (typeof m.t === 'string' && m.t.startsWith('wbx-')) { window.WBHOST?.on(m); if (m.t === 'wbx-fs') window.placesFs?.(); }
    // the agent's own events (agent/feed.mjs), kept for the page; a summary that freed room says how much in a toast (22 Dec
    // 2026, the owner's pick: the chat's note, the number and a toast)
    else if (m.t === 'feed') { (S.feed ??= []).push(m.e); if (S.feed.length > 2000) S.feed.shift(); if (m.e?.t === 'compacted' && m.e.from > 0 && m.e.to >= 0) toast('Freed ' + kTok(Math.max(0, m.e.from - m.e.to)) + ' · now ' + kTok(m.e.to) + (S.last?.meter?.ctxWord ? ' of ' + S.last.meter.ctxWord : '')); }
    else if (m.t === 'error') console.error('bridge:', m.text);
    else if (m.t === 'set' || m.t === 'set-ask') window.setxGot?.(m); // the Settings pop-up (settings.js)
    else if (m.t === 'step-full') window.tlWhole?.(m.key, m.d); // a row double-clicked: its step whole (bridge.mjs 'step-full')
    else if (m.t === 'said') { if (!window.LP?.said(m.text, m.warn)) toast(m.text); } // what came of a click the app answers in words (bridge-loops.mjs: a loop's button)
  };
  ws.onopen = () => { S.down = false; S.tries = 0; downBar(); for (const m of S.held.splice(0)) ws.send(JSON.stringify(m)); ws.send(JSON.stringify({ t: 'focus', on: document.hasFocus() })); };
  ws.onclose = () => { if (S.gone) return; S.down = true; redial(); };
}
// Reconnecting (11 Dec 2026, the redesign's "stable reconnects"): before, a dropped link was dialled again every 500 ms
// for as long as it took, with nothing said of when. Now each try waits longer (0.5 s, 1, 2, 4, then every 8 s, a little
// apart so many windows do not dial together), the bar says when the next one is, and the Mac waking, the network coming
// back or the window coming to the front tries at once.
S.tries = 0;
let redialTimer = null;
function redial(now = false) {
  clearTimeout(redialTimer);
  if (S.gone || S.alone || ws?.readyState === 0 || ws?.readyState === 1) return;
  const wait = now ? 0 : Math.min(8000, 500 * 2 ** S.tries) * (0.85 + Math.random() * 0.3);
  S.tries++;
  S.retryAt = Date.now() + wait;
  downBar();
  redialTimer = setTimeout(connect, wait);
}
addEventListener('online', () => { if (S.down) redial(true); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.down) redial(true); });
addEventListener('focus', () => { if (S.down) redial(true); });
setInterval(() => { if (S.down && !S.gone) downBar(); }, 1000);
// While the link to the app is down (the Mac slept, the window sat in the background), what you click or type is held
// and sent the moment it is back, with a bar saying so (9 Dec 2026, the owner: "clicks did nothing"; their pick "Hold it
// and send"). Before, it went nowhere and nothing said so. Only the newest 200 are held; a resize needs no holding.
S.held = []; S.down = false;
const send = (m) => {
  if (ws?.readyState === 1) { ws.send(JSON.stringify(m)); return; }
  if (S.alone || S.gone || m?.t === 'resize' || m?.t === 'screen' || m?.t === 'focus') return;
  S.held.push(m); if (S.held.length > 200) S.held.shift();
  S.down = true; downBar();
};
function downBar() {
  let el = document.getElementById('downbar');
  if (!S.down) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'downbar'; el.setAttribute('role', 'status'); el.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:99;padding:6px 14px;border-radius:999px;font:13px var(--sans,system-ui);background:var(--warn,#c98a00);color:#111;box-shadow:0 2px 10px rgba(0,0,0,.25)'; document.body.append(el); }
  const left = Math.ceil(((S.retryAt || 0) - Date.now()) / 1000);
  el.textContent = (S.held.length ? 'Reconnecting… your ' + (S.held.some((m) => m.t === 'act') ? 'answer goes' : 'typing goes') + ' the moment it is back' : 'Reconnecting to hearth code…') + (S.tries > 1 && left > 0 ? ' · trying again in ' + left + ' s' : '');
}
let screenWanted = null;
// A tab whose app is still starting, drawn by the page at once (22 Dec 2026: before, the chat left stayed on, dimmed and
// out of reach, 0.86 s measured, while the launcher asked GitHub and the app started). A new chat (the
// server says which: fresh) is its start page, from the last one any tab drew; a saved chat reopened or a sleeping one woken is an empty
// chat that its conversation fills in. The box is the new tab's: what is typed goes to its app, whose terminal keeps
// the keys until it reads them, and a click is held for it (server.mjs heldActs).
// With no start page seen yet (the window opened on a saved chat) only the greeting and the box: the cards come with the
// app, never a guess ("memory off", "0 chats") that changes a moment later.
S.ahead = null; S.aheadKind = null; S.homeSeen = null; S.fillIn = false;
function aheadState(st, kind) {
  const quiet = { perm: null, panel: null, full: null, input: { value: '', cursor: 0 }, inputSeq: 0, live: { phase: 'idle' }, queued: null, tray: [], menu: null, session: null };
  if (kind === 'chat') return { ...st, ...quiet, hold: false, start: null };
  return { ...st, ...quiet, hold: true, bare: !S.homeSeen, start: S.homeSeen ?? { cwd: st.cwdShort, model: st.modelName, recent: [] } };
}
function drawAhead(m) {
  const was = S.shownTab;
  S.shownTab = m.active; S.ahead = m.active; S.aheadKind = m.fresh ? 'home' : 'chat';
  S.items = {}; S.order = []; S.steps = {}; S.last = aheadState(S.last, S.aheadKind);
  S.jumpNext = true; S.swap = was != null; PT.sent = 0; PT.force = true;
  render(); fit();
}
// The box is the one thing a chat and a start page both have: it moves from where it was to where it goes (0.3 s, most
// of the way in the first 0.1), the conversation left lifts and fades out under it (0.11 s), and the new page's own
// parts come in behind it. Between two conversations the box stays put and only the words change. None of it with
// Reduce motion.
function glideFrom() {
  const pf = document.getElementById('pframe'), cv = document.getElementById('convo');
  if (!pf || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const home = body.classList.contains('homepage');
  let ghost = null;
  if (cv && !home && cv.childElementCount) { const r = cv.getBoundingClientRect(); ghost = { node: cv.cloneNode(true), r, top: cv.scrollTop, pad: getComputedStyle(cv).padding }; }
  return { box: pf.getBoundingClientRect(), ghost, br: body.getBoundingClientRect(), home };
}
function glideTo(g) {
  const pf = document.getElementById('pframe');
  if (!pf || !g) return;
  const to = pf.getBoundingClientRect(), home = body.classList.contains('homepage');
  const dy = g.box.bottom - to.bottom, dx = (g.box.left + g.box.width / 2) - (to.left + to.width / 2);
  // the box over what fades under it
  if (g.ghost) { pf.style.position = 'relative'; pf.style.zIndex = '3'; setTimeout(() => { pf.style.position = ''; pf.style.zIndex = ''; }, 320); }
  if (Math.abs(dy) > 4 || Math.abs(dx) > 4) pf.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
  if (g.ghost) {
    // Its parts keep their ids for their looks (#items centres the column) for the 0.11 s it shows: it comes last in the
    // page, so getElementById still finds the page's own. The column stays where it was (talk.css centres it only off
    // the start page, which the page may be now).
    const n = g.ghost.node;
    n.removeAttribute('id'); n.classList.add('glide-ghost');
    for (const c of n.children) Object.assign(c.style, { maxWidth: 'var(--colw, 1060px)', marginLeft: 'auto', marginRight: 'auto' });
    Object.assign(n.style, { left: (g.ghost.r.left - g.br.left) + 'px', top: (g.ghost.r.top - g.br.top) + 'px', width: g.ghost.r.width + 'px', height: g.ghost.r.height + 'px', padding: g.ghost.pad, position: 'absolute', margin: '0', maxWidth: 'none', overflow: 'hidden' });
    body.appendChild(n); n.scrollTop = g.ghost.top;
    n.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-12px)' }], { duration: 110, easing: 'cubic-bezier(.3,0,.8,.6)', fill: 'forwards' }).finished.then(() => n.remove(), () => n.remove());
  }
  partsIn(home ? ['top', 'homeafter', 'modes'] : ['items'], g.home === home ? 0 : 110);
}
const partsIn = (ids, delay = 0) => { for (const id of ids) document.getElementById(id)?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }); };
function wantScreen() { const w = !S.last; if (w !== screenWanted) { screenWanted = w; send({ t: 'screen', on: w }); } }
const keys = (data) => send({ t: 'keys', data });
// A highlight anywhere in the chat copies itself (17 Dec 2026, the owner: "when i highlight text in the chat field, can
// you copy to clipboard?"), as the terminal's box does (app-watch.mjs): a moment after the drag stops, the words go to
// the Mac clipboard through the app (bridge.mjs act 'copy'), and a note says so. A click that clears the highlight is
// no copy, and neither is one inside a field or a workbench pane, whose own keys and selections are its own.
let copyTimer = null, copyAt = '', mouseIsDown = false, pressMoved = false, pressAt = [0, 0];
document.addEventListener('mousedown', (e) => { mouseIsDown = true; pressMoved = false; pressAt = [e.clientX, e.clientY]; }, true);
document.addEventListener('mousemove', (e) => { if (mouseIsDown && Math.abs(e.clientX - pressAt[0]) + Math.abs(e.clientY - pressAt[1]) > 3) pressMoved = true; }, true);
document.addEventListener('mouseup', (e) => { mouseIsDown = false; if (pressMoved || e.detail >= 2) { copyAt = ''; document.dispatchEvent(new Event('selectionchange')); } }, true);
document.addEventListener('selectionchange', () => {
  clearTimeout(copyTimer);
  if (mouseIsDown) return;
  copyTimer = setTimeout(() => {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const node = sel.anchorNode;
    const el = node?.nodeType === 1 ? node : node?.parentElement;
    if (!el || el.closest('input, textarea, .tb, .wbx, .side, .drop, .alone')) return;
    const text = sel.toString();
    if (!text || text === copyAt) return;
    copyAt = text;
    send({ t: 'act', do: 'copy', text });
    toast(`copied ${text.length} chars to clipboard`);
  }, 250);
});
// d arrows (down when d > 0), then the key that answers: one key a write, a little apart (15 Oct 2026: the app takes
// "↓↓↓" in one write as a single ↓, so a click on the third choice only moved one row).
let moving = Promise.resolve();
function moveThen(d, last) {
  const seq = Array(Math.abs(d)).fill(d > 0 ? '\x1b[B' : '\x1b[A');
  if (last) seq.push(last);
  pressAll(seq);
}
function pressAll(seq) { moving = moving.then(async () => { for (const k of seq) { keys(k); await new Promise((r) => setTimeout(r, 25)); } }); }
// A command run as if typed: only with an empty prompt (what you typed is never lost).
// Nor over a question, a list the app drew (/model, /settings…), the / menu or a full-screen view: the keys would go to
// it (18 Nov 2026, the UI audit: New over a permission question sent /clear and enter to the question).
function run(cmd) {
  if (cmd === '/settings' && window.setxOpen) return window.setxOpen(); // its own pop-up, over whatever is there
  if (S.alone) return toast('Opened on its own: type coding in Terminal to start hearth code');
  if (!S.last) return toast('hearth code is still starting');
  if (S.last.perm) return toast('Answer the question first');
  if (S.last.panel || S.last.full) return toast('Close what is open first: esc');
  if (S.last.menu?.items?.length) return toast('Close the / menu first: esc');
  if (S.last.input?.value) return toast('Your prompt has text: send it or clear it first');
  keys(cmd + '\r');
  return true;
}
let toastTimer = null;
function toast(t) { S.toast = t; renderDrops(); clearTimeout(toastTimer); toastTimer = setTimeout(() => { S.toast = null; renderDrops(); }, 2400); }

// ---- drawing --------------------------------------------------------------------------------------------
/*chat:words{*/
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const money = (n) => '$' + Number(n || 0).toFixed(2);
// One way to say a time (19 Dec 2026, the owner's pick "one time format"): "1.4 s" under 10 s, "35 s" under a minute, "1:04"
// from a minute, "1:02:03" from an hour. The reply's clock, each step, the box's bar and the end line say it the same way.
const timeOf = (ms) => { if (ms == null || !(ms >= 0)) return ''; const s = ms / 1000; if (s < 10) return s.toFixed(1) + ' s'; if (s < 60) return Math.floor(s) + ' s'; const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = String(t % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; };
const fmtSecs = (s) => timeOf(Math.max(0, s) * 1000);
const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');
const ago = (iso) => { const m = (Date.now() - Date.parse(iso)) / 60000; return !isFinite(m) ? '' : m < 60 ? Math.max(1, Math.round(m)) + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd'; };
/*}chat:words*/
// The logo (28 Dec 2026, the owner's flame, the same mark as the app icon and /Applications/Hearth; the "Prompt house"
// until then): the drawing in terminal/app/icon.svg, without its tile (logo.test.mjs keeps the two the same).
const LOGO = '<svg class="logo" viewBox="3.89 3.73 11.93 14.89" width="46.5" height="58" aria-hidden="true"><defs><linearGradient id="hearthFlame" gradientUnits="userSpaceOnUse" x1="0" y1="3.98" x2="0" y2="18.37"><stop offset="0" stop-color="#f59e0b"/><stop offset="1" stop-color="#dc4a0a"/></linearGradient></defs><path d="M7.90 18.19 7.30 18.08 6.75 17.93 6.26 17.74 5.82 17.52 5.44 17.27 5.11 16.99 4.84 16.67 4.62 16.31 4.46 15.93 4.33 15.54 4.23 15.14 4.17 14.75 4.14 14.35 4.15 13.95 4.19 13.55 4.27 13.15 4.38 12.74 4.51 12.36 4.68 12.01 4.87 11.69 5.09 11.40 5.33 11.14 5.60 10.91 5.90 10.70 6.23 10.53 6.55 10.32 6.85 10.09 7.13 9.82 7.41 9.52 7.67 9.19 7.91 8.82 8.14 8.43 8.36 8.00 8.58 7.58 8.81 7.15 9.04 6.72 9.28 6.30 9.52 5.87 9.77 5.44 10.02 5.02 10.27 4.59 10.51 4.28 10.71 4.07 10.90 3.98 11.06 4.00 11.21 4.13 11.32 4.37 11.42 4.73 11.49 5.19 11.59 5.63 11.70 6.05 11.83 6.44 11.99 6.81 12.16 7.15 12.36 7.47 12.58 7.77 12.81 8.04 13.04 8.32 13.25 8.62 13.45 8.93 13.64 9.25 13.82 9.58 13.99 9.92 14.15 10.28 14.30 10.65 14.44 11.01 14.58 11.38 14.72 11.75 14.86 12.12 14.99 12.49 15.12 12.86 15.25 13.22 15.38 13.59 15.47 13.96 15.54 14.32 15.57 14.68 15.57 15.04 15.54 15.40 15.47 15.75 15.38 16.10 15.25 16.45 15.06 16.77 14.82 17.06 14.51 17.32 14.15 17.55 13.73 17.76 13.24 17.93 12.70 18.08 12.10 18.19 11.50 18.28 10.90 18.34 10.30 18.37 9.70 18.37 9.10 18.34 8.50 18.28Z" fill="url(#hearthFlame)"/><path d="M8.44 18.30 8.00 18.21 7.60 18.10 7.23 17.97 6.91 17.80 6.63 17.62 6.38 17.41 6.18 17.17 6.02 16.91 5.90 16.62 5.80 16.33 5.73 16.04 5.69 15.75 5.67 15.46 5.67 15.16 5.70 14.86 5.76 14.56 5.84 14.26 5.94 13.98 6.06 13.73 6.20 13.49 6.36 13.27 6.55 13.08 6.75 12.91 6.97 12.76 7.21 12.63 7.44 12.48 7.67 12.30 7.88 12.10 8.08 11.88 8.27 11.63 8.45 11.36 8.63 11.07 8.79 10.76 8.95 10.44 9.12 10.13 9.29 9.81 9.47 9.50 9.65 9.18 9.83 8.86 10.01 8.55 10.20 8.23 10.37 8.00 10.53 7.85 10.67 7.78 10.79 7.80 10.89 7.89 10.98 8.07 11.05 8.33 11.10 8.68 11.17 9.00 11.26 9.31 11.36 9.60 11.47 9.88 11.60 10.13 11.75 10.37 11.91 10.59 12.08 10.79 12.25 11.00 12.41 11.21 12.56 11.44 12.70 11.68 12.83 11.92 12.95 12.18 13.07 12.44 13.18 12.71 13.28 12.99 13.39 13.26 13.49 13.53 13.59 13.80 13.69 14.08 13.79 14.35 13.89 14.62 13.98 14.89 14.05 15.16 14.10 15.43 14.12 15.70 14.12 15.97 14.10 16.23 14.05 16.49 13.98 16.75 13.89 17.01 13.75 17.25 13.57 17.46 13.34 17.65 13.07 17.83 12.76 17.98 12.40 18.11 12.00 18.21 11.56 18.30 11.11 18.36 10.67 18.41 10.22 18.43 9.78 18.43 9.33 18.41 8.89 18.36Z" fill="#fbbf24"/><path d="M9.03 18.41 8.76 18.36 8.51 18.29 8.28 18.21 8.08 18.11 7.90 17.99 7.75 17.86 7.63 17.71 7.53 17.55 7.45 17.37 7.39 17.19 7.35 17.01 7.32 16.83 7.31 16.65 7.31 16.46 7.33 16.28 7.36 16.09 7.41 15.90 7.48 15.73 7.55 15.57 7.64 15.42 7.74 15.29 7.85 15.17 7.98 15.06 8.12 14.97 8.27 14.89 8.41 14.79 8.55 14.68 8.68 14.56 8.81 14.42 8.93 14.27 9.04 14.10 9.15 13.92 9.25 13.72 9.35 13.53 9.45 13.33 9.56 13.14 9.67 12.94 9.78 12.74 9.89 12.55 10.01 12.35 10.13 12.16 10.23 12.01 10.33 11.92 10.41 11.88 10.49 11.88 10.55 11.94 10.61 12.06 10.65 12.22 10.69 12.43 10.73 12.64 10.78 12.83 10.84 13.01 10.91 13.18 11.00 13.33 11.09 13.48 11.18 13.62 11.29 13.74 11.40 13.87 11.50 14.01 11.59 14.15 11.68 14.30 11.76 14.45 11.84 14.61 11.91 14.77 11.98 14.94 12.04 15.11 12.11 15.28 12.17 15.45 12.23 15.62 12.30 15.79 12.36 15.96 12.42 16.13 12.47 16.30 12.52 16.46 12.55 16.63 12.56 16.80 12.56 16.96 12.55 17.13 12.52 17.29 12.47 17.45 12.42 17.61 12.33 17.76 12.22 17.89 12.08 18.01 11.91 18.12 11.71 18.21 11.49 18.29 11.24 18.36 10.97 18.41 10.69 18.45 10.41 18.48 10.14 18.49 9.86 18.49 9.59 18.48 9.31 18.45Z" fill="#fde68a"/></svg>';
/*chat:md{*/
// Markdown, drawn whole (14 Dec 2026, the chat redesign: an answer's "1." and "2." read "1." twice, because the blank line
// between them closed the list; tables came out as their pipes). A list stays open over blank lines when the next line
// goes on with it, and a numbered one starts where its first number says; a table is a table; *words* are slanted.
// 28 Dec 2026, the chat clean-up (the owner's screenshot: "window-loops" split over two lines, a preview's address that
// could not be clicked): a short `code` stays on one line (nw), a web address is a link that opens in a new tab, as a web
// search's sources do; # is a heading a size up from ## and ###.
const LINK = /\bhttps?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]]/g;
function md(text) {
  // the `code` and the addresses are taken out first (each a mark no text has), the words drawn (**bold** round a `name`
  // too), then they go back: the code as it was written, an address as a link
  const inline = (t) => {
    const keep = [], mark = (h) => '\u0000' + (keep.push(h) - 1) + '\u0000';
    const s = String(t).replace(/`([^`]+)`/g, (_, c) => mark('<code' + (c.length <= 40 ? ' class="nw"' : '') + '>' + esc(c) + '</code>'))
      .replace(LINK, (u) => mark('<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u) + '</a>'));
    return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<i>$2</i>').replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]);
  };
  const lines = String(text).split('\n'); const out = []; let list = null, code = null, table = null;
  const close = () => { if (list) { out.push('</' + list + '>'); list = null; } };
  const closeTable = () => { if (table) { out.push('<table>' + table.map((r, i) => '<tr>' + r.map((c) => (i ? '<td>' : '<th>') + inline(c.trim()) + (i ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</table>'); table = null; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^```/.test(line)) { if (code) { out.push('<pre>' + esc(code.join('\n')) + '</pre>'); code = null; } else { close(); closeTable(); code = []; } continue; }
    if (code) { code.push(line); continue; }
    const b = line.match(/^\s*(?:[•\-*])\s+(.*)$/), n = line.match(/^\s*(\d+)[.)]\s+(.*)$/), h = line.match(/^(#{1,4})\s+(.*)$/);
    if (b || n) { closeTable(); const kind = b ? 'ul' : 'ol'; if (list !== kind) { close(); out.push(kind === 'ol' ? '<ol start="' + n[1] + '">' : '<ul>'); list = kind; } out.push('<li>' + inline(b ? b[1] : n[2]) + '</li>'); continue; }
    if (!line.trim()) { const next = lines.slice(i + 1).find((x) => x.trim()); if (list && next && (list === 'ol' ? /^\s*\d+[.)]\s/ : /^\s*[•\-*]\s/).test(next)) continue; close(); closeTable(); continue; }
    if (/^\|.*\|\s*$/.test(line)) { close(); if (!/^\|[\s:|-]+\|\s*$/.test(line)) (table ??= []).push(line.trim().slice(1, -1).split('|')); continue; }
    close(); closeTable();
    if (h) out.push(h[1].length === 1 ? '<h2>' + inline(h[2]) + '</h2>' : '<h3>' + inline(h[2]) + '</h3>');
    else out.push('<p>' + inline(line) + '</p>');
  }
  if (code) out.push('<pre>' + esc(code.join('\n')) + '</pre>');
  close(); closeTable();
  return out.join('');
}
// The terminal's purples (its accept-edits colour and the lavenders near it) are the window's plain text (14 Dec 2026).
const NO_PURPLE = new Set(['#af87ff', '#afafff', '#8787ff', '#875fff', '#8700ff', '#af5fff', '#af87d7', '#d7afff', '#bc3fbc', '#d670d6']);
function runsHtml(rows) {
  return rows.map((runs) => '<div>' + runs.map(([t, fg, bg, f]) => {
    let st = ''; let a = NO_PURPLE.has(fg) ? '#cfcfd4' : fg, b = bg; if (f & 16) { a = bg || '#161618'; b = fg || '#e8e8ea'; }
    if (a) st += 'color:' + a + ';'; if (b) st += 'background:' + b + ';'; if (f & 1) st += 'font-weight:700;'; if (f & 2) st += 'opacity:.6;'; if (f & 4) st += 'font-style:italic;'; if (f & 8) st += 'text-decoration:underline;';
    return st ? '<span style="' + st + '">' + esc(t) + '</span>' : esc(t);
  }).join('') + '</div>').join('');
}
/*}chat:md*/
// The choices in a list the app draws as text (15 Oct 2026: a click on /model's or /settings' rows did nothing, only
// the arrows worked). The picked row has ❯; a choice is a row with ❯ or a space in that column and its words two after
// it (a heading starts in ❯'s column, a note further in). Answers { rows: the choices' row numbers, at: the picked one }.
const rowText = (runs) => runs.map((r) => r[0]).join('');
function panelChoices(rows) {
  const texts = rows.map(rowText);
  const at = texts.findIndex((t) => t.includes('❯'));
  if (at < 0) return null;
  const col = texts[at].indexOf('❯');
  const list = [];
  texts.forEach((t, i) => { if (/^[\s│┃|]*$/.test(t.slice(0, col)) && (t[col] === '❯' || t[col] === ' ') && t[col + 1] === ' ' && /[^\s─│]/.test(t[col + 2] ?? ' ')) list.push(i); });
  return list.includes(at) ? { rows: list, at } : null;
}
// /connections (bridge.mjs panel.board; connections.mjs has the cards). A click on a card opens it (its fix when it has
// one); the key field is a real field here, its key sent once with Check & save, never drawn.
const C_WORD = { ok: 'ok', bad: 'bad', busy: 'busy', off: 'off', unknown: 'unknown' };
function boardHtml(b) {
  if (b.view === 'key') {
    const c = b.cards.find((x) => x.id === b.keyFor) || { title: b.keyFor, fix: null, line: '' };
    return '<div class="panel cboard" id="panel"><div class="chd"><b>' + esc(c.title) + ' · a new key</b><span class="sum">' + esc(c.line) + '</span><div class="acts"><button class="cbtn" data-cact="conn-key-cancel">Back to the board</button></div></div>'
      + '<div class="ckeyf">' + (c.state === 'bad' ? '<div style="color:var(--bad);font-weight:600">' + esc(c.big) + '</div>' + (c.hint ? '<div class="hint">' + esc(c.hint) + '</div>' : '') : '')
      + '<div class="where">Make one at <b>' + esc(c.fix?.at || 'the service’s own key page') + '</b>, then paste it here. Nothing changes until it works.</div>'
      + '<div class="row"><input id="ckey" type="password" placeholder="paste the key" autocomplete="off" spellcheck="false"><button class="cbtn main" data-cact="conn-key">Check &amp; save</button></div>'
      + '<div class="res">' + esc(b.note || 'Only its last four are ever shown. It is kept in the Keychain once ' + c.title + ' accepts it.') + '</div></div></div>';
  }
  const by = new Map();
  for (const j of b.jobs || []) {
    const card = b.cards.find((x) => x.id === j.service);
    const name = card ? card.title : j.service === 'other' ? 'another server' : j.service;
    if (!by.has(name)) by.set(name, { state: card ? card.state : 'unknown', jobs: [] });
    by.get(name).jobs.push(j.label + (j.model ? ' · ' + j.model : ''));
  }
  const s = b.sum || {};
  const words = [s.bad ? s.bad + (s.bad === 1 ? ' needs' : ' need') + ' you' : s.busy ? s.busy + ' checking' : 'All working', s.bad || s.busy ? (s.ok ? s.ok + ' working' : '') : '', s.off ? s.off + ' off' : ''].filter(Boolean).join(' · ');
  return '<div class="panel cboard" id="panel"><div class="chd"><b>Connections</b><span class="sum' + (s.bad ? ' bad' : '') + '">' + esc(words) + '</span><div class="acts"><button class="cbtn" data-cact="conn-check">Check all again</button><button class="cbtn" data-cact="conn-close">Close</button></div></div>'
    + '<div class="cgrid">' + b.cards.map((c, i) => '<div class="ccard' + (c.state === 'bad' ? ' bad' : '') + (i === b.index ? ' on' : '') + '" role="button" tabindex="0" data-ccard="' + esc(c.id) + '">'
      + '<div class="ctop"><span class="cdot ' + (C_WORD[c.state] || 'unknown') + '"></span><span class="nm">' + esc(c.title) + '</span>' + (c.inUse && c.group === 'model' && c.id !== 'here' ? '<span class="chip">this window</span>' : '') + '<span class="tg">' + esc(c.tag) + '</span></div>'
      + '<div class="big">' + esc(c.big) + '</div><div class="ln">' + esc(c.line) + '</div>'
      + (c.hint ? '<div class="ss">' + esc(c.hint) + '</div>' : c.says ? '<div class="ss">' + esc(c.says) + '</div>' : '')
      + '<div class="ft">' + (c.state === 'bad' && c.fix ? '<button class="cbtn main" data-cfix="' + esc(c.id) + '">' + esc(c.fix.label) + '</button>' : '') + (c.jobs && c.jobs.length ? '<span class="chip">' + (c.jobs.length === 1 ? esc(c.jobs[0]) : c.jobs.length + ' jobs') + '</span>' : '') + '</div></div>').join('') + '</div>'
    + '<div class="cjobs"><div class="hd"><b>Who does what</b><span>which service answers each kind of work</span><button class="cbtn" style="margin-left:auto" data-cact="conn-jobs">Change in /profiles</button></div>'
    + [...by.entries()].map(([name, v]) => '<div class="row"><span class="cdot ' + (C_WORD[v.state] || 'unknown') + '"></span><span class="who">' + esc(name) + '</span><span class="what">' + esc(v.jobs.join(', ')) + '</span></div>').join('') + '</div>'
    + (b.note ? '<div class="res" style="margin-top:8px;color:var(--dim)">' + esc(b.note) + '</div>' : '') + '</div>';
}
function panelHtml(rows) {
  const ch = panelChoices(rows), on = new Set(ch?.rows ?? []);
  return '<div class="panel ansi" id="panel">' + rows.map((r, i) => (on.has(i) ? runsHtml([r]).replace('<div>', '<div class="pi" data-prow="' + i + '">') : runsHtml([r]))).join('') + '</div>';
}
/*chat:draw{*/
const KIND = { bash: 'Ran', job: 'Ran', diff: 'Changed', read: 'Read', search: 'Searched', list: 'Listed', thought: 'Thought', said: 'Said', todos: 'To-do', answer: 'Asked', opening: 'Opened', note: 'Note', fetched: 'Fetched', websearch: 'Web', you: 'You' };
function ends(f, parts) {
  if (!f) return '<span>said</span>';
  const o = [];
  if (f.answers) o.push('<span class="ask">? ' + plural(f.answers, 'answer') + '</span>');
  if (f.test) o.push('<span class="' + (f.testBad ? 'bad' : 'ok') + '">' + esc(f.test) + '</span>');
  if (f.fails) o.push('<span class="bad">✗ ' + f.fails + '</span>');
  if (f.files.length) o.push('<span class="ed">✎ ' + (f.files.length === 1 ? esc(f.files[0].name) : f.files.length + ' files') + '</span>');
  if (parts) o.push('<span>' + plural(parts, 'part') + '</span>');
  o.push('<span>' + plural(f.steps, 'step') + '</span>');
  return o.join('');
}
const stepHtml = (s) => '<div class="step' + (s.err ? ' err' : '') + '"><span class="k">' + (KIND[s.k] || esc(s.label || s.k)) + '</span><span class="a">' + esc(s.words) + '</span>' + (s.end ? '<span class="e">' + esc(s.end) + '</span>' : '') + '</div>';
const openRows = new Set();
function rowHtml(r) { const open = openRows.has(r.id); return '<div class="rowx" data-row="' + esc(r.id) + '"><span class="w' + (r.said ? '' : ' guess') + '">' + esc(r.words) + '</span><span class="n">' + (r.facts ? plural(r.facts.steps, 'step') : '') + '</span></div>' + (open ? '<div class="steps">' + r.steps.map(stepHtml).join('') + '</div>' : ''); }
function itemHtml(v, prev, next) {
  switch (v.t) {
    case 'user': return '<div class="you"><span class="m">❯</span><div>' + esc(v.text) + (v.pics?.length ? '<div class="pics">' + v.pics.map((p) => picHtml(p.file, p.name)).join('') + '</div>' : '') + (v.cards?.length ? '<div class="cards">' + v.cards.map(esc).join('<br>') + '</div>' : '') + '</div></div>';
    case 'text': return '<div class="reply">' + md(v.text) + '</div>';
    case 'taskrun': {
      const first = v.first || !prev || (prev.t !== 'taskrun');
      const only = first && (!next || (next.t !== 'taskrun' && next.t !== 'taskend'));
      return '<div class="trow' + (first ? ' first' : '') + (only ? ' firstonly' : '') + '"><div class="task" data-task="' + esc(v.id) + '"><span class="chev' + (v.open ? ' open' : '') + '"></span><span class="tag" style="color:' + v.color + '">' + v.label + '</span><span class="w' + (v.said ? '' : ' guess') + '">' + esc(v.last) + '</span><span class="end">' + ends(v.facts, v.rows.length) + '</span></div>' + (v.open ? '<div class="rows">' + v.rows.map(rowHtml).join('') + '</div>' : '') + '</div>';
    }
    case 'taskend': {
      const f = v.facts; const bits = [plural(f.steps, 'step'), f.reads ? 'read ' + f.reads : '', f.files.length ? 'changed ' + plural(f.files.length, 'file') : '', f.commands ? 'ran ' + plural(f.commands, 'command') : '', f.thoughts ? plural(f.thoughts, 'thought') : ''].filter(Boolean).map(esc);
      if (f.test) bits.push('<span class="' + (f.testBad ? 'bad' : 'ok') + '">' + esc(f.test) + '</span>');
      return '<div class="tend">' + bits.join('<span>·</span>') + '</div>';
    }
    // A reply that did not end done says why, as the terminal's end line does (rail.jsx EndWords): before, an interrupted
    // or stopped one read "for 1s · done", as if it had finished (19 Oct 2026, the UI sweep).
    case 'done': if (v.reason && v.reason !== 'done') { const warn = v.reason === 'interrupted' || v.left; return '<div class="endline"><span class="mk" style="color:var(--' + (warn ? 'warn' : 'faint') + ')">' + (v.reason === 'interrupted' ? '■' : '⠿') + '</span><span style="color:var(--' + (warn ? 'warn' : 'dim') + ')">' + esc(v.text || 'Stopped (' + v.reason + ')') + (v.left ? ' · ' + plural(v.left, 'layout problem') + ' left' : '') + '</span>' + (v.secs >= 1 ? ' · ' + fmtSecs(v.secs) : '') + (v.at ? ' · ' + clock(v.at) : '') + (v.usd > 0 ? ' · ' + money(v.usd) + ' for this request' : '') + '</div>'; }
      return '<div class="endline">' + esc(v.past) + ' for ' + fmtSecs(v.secs) + (v.at ? ' · done ' + clock(v.at) : '') + (v.usd > 0 ? ' · ' + money(v.usd) + ' for this request' : '') + (v.steps ? ' · ' + plural(v.steps, 'step') : '') + '</div>';
    case 'made': return '<div class="made">Made ' + v.files.map((f) => '<span class="f">' + esc(f.name) + '</span>').join('') + '</div>';
    case 'note': return '<div class="note ' + esc(v.tone) + '">· ' + esc(v.text) + '</div>';
    case 'divider': return '<div class="divider">' + esc(v.text) + '</div>';
    // A page's own card in the conversation (chat/host.js, 17 Dec 2026: hearth's staff chat): an empty place the page fills, written
    // once, so what the page put in it stays when the chat is drawn again. The window has none.
    case 'slot': return '<div class="slot7" data-slot="' + esc(v.key) + '"></div>';
    case 'ansi': return '<div class="ansi">' + runsHtml(v.rows) + '</div>';
    default: return '';
  }
}
// The task row under way (18 Oct 2026, the owner: "when i click on the dropdown or the boxes to expand or collapse, it
// doesnt work"): its arrows showed open, it looked clickable, and a click did nothing. Now each part opens and closes
// in the page, as a finished row does: the parts done so far (run: closed at first; open, its rows, which open their
// steps as a finished row's do) and the part under way (now: open at first, its last steps). Kept for this reply only.
const liveOpen = new Map();
const liveKey = (L, part) => (L.turnStart ?? 0) + ':' + part;
const liveIsOpen = (L, part) => liveOpen.get(liveKey(L, part)) ?? part === 'now';
// The thinking box open or closed: one choice for every reply, kept for the next window too (open at first).
let thinkOpen = true;
try { thinkOpen = localStorage.getItem('think-open') !== '0'; } catch {}
// What the model writes as it works, in a box (18 Oct 2026, the owner: "put thinking in a box, i can expand and collapse
// too?", then on a reply streaming its CSS line by line down the page: "thinking isnt in a box … like, what the agent
// is doing"): its thinking, then its answer as it comes. A header as a task row's; open, the newest lines at a fixed
// height, so nothing around it moves; closed, one row with the newest line. One choice for both. The answer is printed
// whole once the reply ends.
function liveBox(label, color, doing, text, kind) {
  const newest = text.trim().split('\n').filter((x) => x.trim()).pop() ?? '';
  return '<div class="trow first firstonly think"><div class="task" data-think="1"><span class="chev' + (thinkOpen ? ' open' : '') + '"></span><span class="tag" style="color:' + color + '">' + label + '</span><span class="w guess">' + esc(thinkOpen ? 'newest lines at the bottom' : newest) + '</span><span class="end"><span class="working">' + doing + '</span></span></div>'
    + (thinkOpen ? '<div class="thinkbody"><div class="thinking live' + kind + '"><div>' + esc(text.slice(-900)) + (kind ? '<span class="caret" style="width:7px;height:14px"></span>' : '') + '</div></div></div>' : '') + '</div>';
}
function liveHtml(L, held) {
  let h = '';
  if (held?.t === 'live') {
    const runOpen = liveIsOpen(L, 'run'), nowOpen = liveIsOpen(L, 'now');
    if (held.run) h += '<div class="trow first"><div class="task" data-live="' + esc(liveKey(L, 'run')) + '"><span class="chev' + (runOpen ? ' open' : '') + '"></span><span class="tag" style="color:' + held.run.color + '">' + held.run.label + '</span><span class="w">' + esc(held.run.last) + '</span><span class="end"><span>' + plural(held.run.rows.length, 'part') + '</span></span></div>' + (runOpen ? '<div class="rows">' + held.run.rows.map(rowHtml).join('') + '</div>' : '') + '</div>';
    h += '<div class="trow' + (held.run ? '' : ' first') + ' firstonly" style="' + (held.run ? 'border-radius:0 0 10px 10px;margin-top:0' : '') + '"><div class="task" data-live="' + esc(liveKey(L, 'now')) + '"><span class="chev' + (nowOpen ? ' open' : '') + '"></span><span class="tag" style="color:' + held.now.color + '">' + (held.run && held.run.label === held.now.label ? '' : held.now.label) + '</span><span class="w">' + esc(held.now.words) + '</span><span class="end"><span class="working">Working</span><span>' + plural(held.now.n, 'step') + '</span></span></div>' + (nowOpen && held.now.steps.length ? '<div class="rows"><div class="steps">' + held.now.steps.slice(-3).map(stepHtml).join('') + '</div></div>' : '') + '</div>';
  } else if (held?.t === 'heldsteps' && held.steps.length) h += '<div class="steps">' + held.steps.slice(-3).map(stepHtml).join('') + '</div>';
  if (L.thinking && !L.text) h += liveBox('THINKING', '#8a8a8a', 'Thinking', L.thinking, '');
  if (L.running) h += '<div class="running">❯ ' + esc(L.running.label || 'Running') + ' ' + esc(L.running.arg) + '</div>';
  if (L.writing) h += '<div class="running">✎ Writing ' + esc(L.writing.path || '') + '</div>';
  if (L.text) h += liveBox('ANSWERING', 'var(--accent)', 'Writing', L.text, ' said');
  return h;
}
function bar10(frac) { let h = '<span class="bar10">'; for (let i = 0; i < 10; i++) h += '<i class="' + (i < Math.round(Math.max(0, Math.min(1, frac)) * 10) ? 'on' : '') + '"></i>'; return h + '</span>'; }
function spark(vals, w, h) {
  if (vals.length < 2) return '';
  const max = Math.max(...vals, 1), n = vals.length - 1;
  const pts = vals.map((v, i) => [(i / n) * w, h - 1 - (v / max) * (h - 3)]);
  const line = pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  return '<svg width="' + w + '" height="' + h + '"><polygon points="0,' + h + ' ' + line + ' ' + w + ',' + h + '" fill="rgba(95,175,255,.28)"/><polyline points="' + line + '" fill="none" stroke="#5fafff" stroke-width="1.5"/></svg>';
}
const SPIN = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const STILL = matchMedia('(prefers-reduced-motion: reduce)');
// How the model stands (bridge.mjs modelNowOf), in the terminal footer's words (screen-footer.jsx modelLabels): a model
// on the service still loading there is not Ready, and what is typed meanwhile waits for it (app-keys.mjs). dot: the
// dot's class; wait: what a queued message waits for; hint: the line on the right while nothing is queued.
function modelNow(st) {
  const m = st?.model;
  if (st?.modelOff) return { dot: 'off', words: 'Model off · /start loads it', wait: 'sends once /start has loaded the model' };
  // Getting ready (20 Dec 2026, the owner: no "waiting for a server" words): a model starting, loading on the service or
  // connecting says one thing; real is what it does (the strip's hover, the model menu's line)
  const ready = (real, more) => ({ dot: 'busy', words: 'Getting ready…', real, wait: 'sends when it is ready', ...more });
  if (st?.starting) return ready('Starting ' + shownModel(st.modelName) + '…');
  if (m?.remote && m.state === 'loading') return ready('Loading ' + m.name + ' on the service' + (m.gb ? ' · ' + m.gb.toFixed(1) + ' GB' : '') + '…', { hint: 'You can type now: it sends when it is ready' });
  if (m?.remote && m.state === 'connecting') return ready('Connecting to ' + (m.where || 'the service') + '…');
  if (m?.remote && m.state === 'reconnecting') return ready('Reconnecting to ' + (m.where || 'the service') + '…');
  if (m?.remote && m.state === 'down') return { dot: 'off', words: (m.where || 'The service') + ' is not answering · /connections' };
  return { dot: '', words: 'Ready' };
}
// The model that is connected (4 Dec 2026, the owner: "ensure the model is always shown as what is connected"): the one that
// answered last (bridge.mjs served: hearth's door names it and its server; the Claude API and a service of models name it
// too) while it is still the one in use, else the one asked for.
// hearth's door names the model under hearth 3.0 by its file name (bonsai-2.5:27b); the window calls it hearth 3.0 (8 Dec
// 2026, the owner: "change the name to hearth 3.0 here"). Any other model keeps its own name.
// The same list as models/runtime/remote.mjs SHOWN_NAMES (15 Dec 2026: Qwen 4 and the door's names for it, so the window never
// shows "qwen"; 16 Dec 2026: arie 1.1 is hearth 4.0); shown-names.test.mjs holds the two together.
const SHOWN_NAMES = [
  [/^bonsai-2\.5:27b\b/i, 'hearth 3.0'],
  [/^(?:qwen4:35b-a3b\b|arie(?:[-\s]?1\.1)?$|hearth[-\s]?4(?:\.0)?$)/i, 'hearth 4.0'],
];
const shownModel = (m) => { const s = String(m ?? '').trim(); for (const [re, n] of SHOWN_NAMES) if (re.test(s)) return n; return m; };
// The model's own name, without the server a remote one carries ("hearth-4.0 · customers.hearth.monster" → "hearth 4.0"):
// the title-bar button and the menu's head say the model; the menu's second line says where it runs.
const modelOnly = (n) => { const s = String(n ?? '').split(' · ')[0].trim(); return s ? shownModel(s) : n; };
function connectedName(st, none = 'hearth code') { return shownModel(st?.served?.model) || shownModel(st?.modelName) || none; }
const doorName = (d) => String(d ?? '').replace(/^./, (c) => c.toUpperCase());
function whereHtml(st) {
  const sv = st?.served;
  return '<span class="g"><span class="v">' + esc(connectedName(st)) + '</span>' + (sv?.door ? ' on <span class="v">' + esc(doorName(sv.door)) + '</span>' : '') + '</span>';
}
// The server the model runs on, left of the folder in the row under the box (20 Dec 2026, the owner: "show the server we are
// using, to the left of the desktop text"): on hearth, the server its door said answered last (Boreas, Cygnus…; hearth
// picks one for each job and can move a reply, so it follows the last answer); before the first answer, the service in use
// (hearth, or its address); a model on this Mac says This Mac. null when there is no model at all.
// The door's id said as the server is called ("boreas-seats" → Boreas, "box-2" → Box 2).
const serverName = (d) => doorName(String(d ?? '').replace(/-seats$/i, '').replace(/-/g, ' '));
function serverNow(st) {
  const door = st?.served?.door;
  if (door) return { name: serverName(door), tip: 'hearth ran the last answer on ' + serverName(door) + '. hearth picks a server for each job.' };
  const cur = (st?.models ?? []).find((m) => m.on);
  if (cur) {
    if (cur.id === 'hearth') return { name: 'hearth', tip: 'hearth picks a server for each job; its name shows after the first answer.' };
    const w = String(cur.where ?? '');
    if (/^this Mac\b/i.test(w)) return { name: 'This Mac', tip: 'Runs on this Mac (' + w.replace(/^this Mac · /i, '') + ')' };
    if (w) return { name: w, tip: 'Runs on ' + w };
  }
  if (st?.modelName && !st?.model?.remote) return { name: 'This Mac', tip: 'Runs on this Mac' };
  return null;
}
const SERVER_ICON = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="4.5" rx="1.3"/><rect x="2.5" y="9" width="11" height="4.5" rx="1.3"/><path d="M5 4.75h.01M5 11.25h.01"/></svg>';
// Usage under the box (26 Dec 2026, the owner: "a usage counter here, to see the usage im using"; their pick "2 · Chip with a
// card"): a chip before the server, there from a new chat on. It leads with a plan's words (amber under a fifth, red at none) or
// a staff key's day ("44K today", hearth's count for your key, every chat), then this chat's ("chat 12K", only what the service
// reported: a stopped step adds nothing). A click opens the card over it (useCardHtml); hover only tints it, like the other chips.
const USE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 13V9.5M8 13V6M12.5 13V3"/></svg>';
const fullN = (n) => Number(n || 0).toLocaleString('en-US');
function useChipHtml(st) {
  const u = st?.use;
  if (!u) return '';
  const c = u.chatN || {};
  const tip = (u.today ? 'Your key today: ' + fullN(u.today.tokens) + ' tokens in ' + fullN(u.today.jobs) + ' request' + (u.today.jobs === 1 ? '' : 's') + ' (every chat). ' : u.month ? u.month.used + ' of ' + u.month.tokens + ' tokens used' + (u.month.when ? ' · ' + u.month.when : '') + '. ' : '')
    + 'This chat: ' + fullN(c.tokens) + ' (read ' + fullN(c.in) + ', ' + fullN(c.reused) + ' of it reused · wrote ' + fullN(c.out) + ').';
  const lead = u.lead ? '<span class="ut' + (u.lead.tone ? ' ' + u.lead.tone : '') + '" data-short="' + esc(u.lead.short) + '"><span>' + esc(u.lead.text) + '</span></span><span class="uc"><span class="sep">·</span>' : '<span class="uc">';
  return '<button class="chip uchip' + (S.useCard ? ' open' : '') + '" data-act="usechip" aria-haspopup="dialog" aria-expanded="' + Boolean(S.useCard) + '" title="' + esc(tip) + '">' + USE_ICON + lead + esc(u.chat) + '</span></button><span class="sep">·</span>';
}
// The chip's card: a staff key's day (tokens and requests) or the plan's month (a bar as full as it is), this chat (read and
// written) with its share of the day, and Open /usage, the full card. Esc or a click outside closes it.
function useCardHtml(u) {
  const c = u.chatN || {};
  const row = (l, v, d) => '<div class="ur"><span class="l">' + l + '</span><span class="v">' + v + '</span><span class="d">' + d + '</span></div>';
  const bar = (pct, tone, words) => '<div class="ush"><div class="bar"><s class="' + (tone || '') + '" style="width:' + Math.max(0, Math.min(100, pct)) + '%"></s></div><span>' + words + '</span></div>';
  let h = '<div class="mpop upop" id="upop" role="dialog" aria-label="Usage"><div class="hd">Usage<span' + (u.today ? ' title="' + esc(u.today.name) + '"' : '') + '>' + esc(u.month ? u.month.plan : u.today ? 'staff key · no monthly limit' : 'this chat') + '</span></div>';
  if (u.month) h += row('This month', esc(u.month.used) + ' of ' + esc(u.month.tokens), esc(u.month.left + ' left' + (u.month.when ? ' · ' + u.month.when : ''))) + bar(u.month.pct, u.month.tone, u.month.pct + '% used');
  if (u.today) h += row('Today', fullN(u.today.tokens), 'tokens · ' + fullN(u.today.jobs) + ' request' + (u.today.jobs === 1 ? '' : 's') + ' · your key, every chat');
  h += row('This chat', fullN(c.tokens), 'read ' + fullN(c.in) + ' · reused ' + fullN(c.reused) + ' · wrote ' + fullN(c.out));
  if (u.today) { const share = u.today.tokens ? Math.min(100, Math.round((c.tokens / u.today.tokens) * 100)) : 0; h += bar(share, '', 'this chat is ' + share + '% of today'); }
  if (u.lead) h += '<div class="sep"></div><div class="it go" role="button" tabindex="0" data-run="/usage"><span class="l">Open /usage</span><span class="d">the full card: where the tokens went</span></div>';
  return h + '<div class="ft">esc or a click outside closes it · a stopped step adds nothing · on hearth a reused token counts a quarter</div></div>';
}
// The card stands over its chip, its right edge with the chip's, inside the window (under it when there is no room above).
function placeUseCard() {
  const pop = document.getElementById('upop'), b = document.querySelector('.modes .uchip');
  if (!pop || !b) return;
  const r = b.getBoundingClientRect(), top = document.getElementById('tb')?.getBoundingClientRect().bottom ?? 44;
  pop.style.left = Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8)) + 'px';
  if (r.top - 6 - pop.offsetHeight >= top + 8) { pop.style.top = 'auto'; pop.style.bottom = (innerHeight - r.top + 6) + 'px'; }
  else { pop.style.bottom = 'auto'; pop.style.top = (r.bottom + 6) + 'px'; }
}
function openUseCard(on) {
  S.useCard = on;
  if (on) { S.find = false; S.folderMenu = false; S.usageCard = false; S.memCard = false; if (S.modeMenu) openModeMenu(false); if (S.modelMenu) openModelMenu(false); renderUsage(S.last); }
  renderDrops();
  if (S.last && put('modes', modesHtml(S.last))) fitModes();
}
function serverHtml(st) {
  const sv = serverNow(st);
  return sv ? '<span class="msv" title="' + esc(sv.tip) + '">' + SERVER_ICON + '<span class="msn">' + esc(sv.name) + '</span></span><span class="sep">·</span>' : '';
}
const kTok = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n ?? 0)));
// Every Compact button, as things stand (22 Dec 2026, the owner: "when I click compact it doesn't reduce"). While a reply
// runs it waits for the reply's end ("After this reply", the app's slash-session.mjs), once asked it can be taken back,
// and while the summary is written it says so and is not pressed again (esc stops it).
function compactBtn(cls, label) {
  const L = S.last?.live, working = L?.phase === 'working';
  if (working && L.verb === 'Compacting') return '<button class="' + cls + '" disabled title="Summing up the chat: esc stops it">Compacting</button>';
  if (S.last?.compactAfter) return '<button class="' + cls + '" data-run="/compact" title="Take back the compact that waits for this reply">Cancel compact</button>';
  if (working) return '<button class="' + cls + '" data-run="/compact" title="Sums up the chat when this reply ends">After this reply</button>';
  return '<button class="' + cls + '" data-run="/compact" title="Make room: the chat so far, summed up">' + label + '</button>';
}
const mmssOf = (ms) => timeOf(Math.max(0, ms)); // the clocks say it as everything else does (timeOf)
const nowMs = () => Date.now() - (S.skew || 0);
const STRIP_GLYPHS = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];
// The reply's header while it works (19 Dec 2026, the owner: "can we move image 11 and 12 components, into where image 13
// is? … show me 2 new and improved designs"; "its moving back and forth too much and looks fidgety, fix it"; "ensure its
// all uniform / centered / aligned"): what it does now, a few numbers, the to-do, the request's clock and the way to stop
// it. One rule for every part: one gap between parts, every number bright and every word faint, every part on the bar's
// middle line, and each cell a place of its own width, so a number changes its digits and nothing beside it moves.
// One line (the owner's pick, "we will use design 1"). null at rest. Its clock is its last part, in the rows' own time
// column, so the reply's time stands over its steps' (21 Dec 2026, the owner's pick "1 · One grid").
const num = (v) => '<b>' + v + '</b>';
function barParts(L) {
  const ls = typeof tlLive === 'function' ? tlLive(L) : { k: 'wait', verb: ['Working', ''], since: L.stepStart };
  const hp = typeof tlHelpers === 'function' ? tlHelpers(L) : null;
  const t = nowMs(), stream = ls.k === 'think' || ls.k === 'said' || ls.k === 'writing' || ls.k === 'whole';
  const glyph = STILL.matches ? '✻' : STRIP_GLYPHS[Math.floor(t / 120) % STRIP_GLYPHS.length];
  // Planning / Thinking while it waits for its first word (20 Dec 2026, the owner's pick "2 · Planning", steps.js quietOf):
  // no line, no server, no reading count; what the last step gave it, a bar over its usual time (it runs without filling
  // when no time is known, as in hearth's line), and the real reason on the word's hover. Past its usual time: amber,
  // "taking longer than usual", and Try again where the app can send it elsewhere (bridge.mjs 'elsewhere').
  const q = typeof tlQuiet === 'function' ? tlQuiet(ls) : null;
  const c = [];
  if (q) {
    if (q.about) c.push(['about <span class="ln8"><b>' + esc(q.about) + '</b></span>', '', 1]);
    // a bar whatever it waits for (21 Dec 2026: a step sent whole had none, so nothing moved but the mark)
    c.push(['<span class="mtr' + (q.p == null ? ' run' : '') + (q.slow ? ' w' : '') + '"><i style="width:' + (q.p == null ? 30 : Math.round(q.p * 100)) + '%"></i></span>', '90px', 1]);
    if (ls.k === 'whole' && q.est != null && !q.slow) c.push(['about ' + num(kTok(q.est)) + ' tokens written', '', 2]);
    if (!q.slow && q.left > 0) c.push(['about ' + num(q.left + ' s') + ' left', '', 2]);
    if (q.slow) c.push(['<span class="slow">taking longer than usual</span>', '', 0]);
    if (q.slow && q.elsewhere) c.push(['<button class="else7" data-else7="1" title="' + (q.elsewhere === 'backup' ? 'Sends this step to the backup server' : 'Sends this step to another server') + '">Try again</button>', '', 0]);
  } else if (ls.k === 'helpers' && hp) {
    // (20 Dec 2026, the owner, on "Explore · 3 helpers 7:33 · 58 steps · Search(run)": "ensure that the agentic coder is
    // showing what its doing here, cleanly"): how many and what they wrote; each helper's task, steps, time and last step
    // are its own row under the header (steps.js helperRowsHtml); one clock, the request's
    c.push([num(hp.n) + ' helper' + (hp.n === 1 ? '' : 's'), '', 0]);
    c.push([num(kTok(hp.tokens)) + ' tokens', '', 2]);
  } else if (ls.k === 'tool' && ls.job) {
    // a background job (27 Dec 2026, the owner's pick "1 · One line", notes/hearth code job strip 27 Dec): while
    // the model waits on it, a bar across the wait it asked for and the time left; the wait ends sooner when the job ends
    // or you write. The job's tag and what it is sit beside the verb (jobWhat). A look or a stop has no cells.
    const j = ls.job, end = j.act === 'wait' && j.wait > 0 && j.from ? j.from + j.wait * 1000 : null;
    if (end) {
      c.push(['<span class="mtr jw8"><i style="width:' + (Math.min(1, Math.max(0, (t - j.from) / (j.wait * 1000))) * 100).toFixed(1) + '%"></i></span>', '44px', 1]);
      c.push([num(mmssOf(end - t) || '0 s') + ' left', '58px', 0]);
    }
  } else if (ls.k === 'tool' && !ls.cmd) {
    // a step with nothing to show in the box (a file read, a search): what it is on is said beside the verb (what8)
  } else if (ls.k === 'tool') {
    // a command: the box under the bar shows it and its time, so the bar says only what it does
  } else if (stream || L.firstTokenAt) {
    // an edit or a new file as it is written: which file is said beside the verb (what8); the card shows its lines
    c.push([num(kTok(L.tokens ?? 0)) + ' tokens', '', 0]);
    c.push([num(L.tps > 0 ? Math.round(L.tps) : '–') + ' tok/s', '', 2]);
  }
  const cells = c.map(cellHtml8).join('');
  // what the verb is on, in the verb's own size beside it: the file it reads or edits, the pattern it searches (20 Dec
  // 2026, "its all matching, styles match, text is uniform": before, a cell like the numbers)
  const what = q ? '' : ls.k === 'tool' && ls.job ? jobWhat(ls.job) : ls.k === 'writing' || (ls.k === 'tool' && !ls.cmd) ? whatOf(ls) : '';
  if (q) return { glyph, verb: q.verb, kind: 'q' + ls.k + (q.about ? 'a' : '') + (q.slow ? 's' : ''), slow: q.slow, t, cells, parts: c, tip: q.tip, what };
  return { glyph, verb: ls.verb[0], kind: ls.k + (hp ? 'h' : ''), slow: false, t, cells, parts: c, what };
}
const cellHtml8 = ([h, w, p]) => '<span class="c8 p' + p + '"' + (w ? ' style="--w:' + w + '"' : '') + '>' + h + '</span>';
// a background job: its id as a tag that never gives way, then what it is (the Bash call's description), which goes first
// when the window is narrow (.wt8; fitBar8 puts the header on two lines then)
const jobWhat = (j) => '<span class="jb8">' + esc(j.id) + '</span>' + (j.about ? '<span class="wt8 jd8" title="' + esc(j.about) + '">' + esc(j.about) + '</span>' : '');
// what a step is on, said short: a file by its name (the whole path on hover), a pattern in quotes, else its words
function whatOf(ls) {
  const a = String(ls.verb[1] ?? '').trim();
  if (!a) return '';
  const vb = ls.verb[0];
  if (/^Search/.test(vb) && !/^[“"]/.test(a)) return '<span class="wt8" title="' + esc(a) + '">“' + esc(a) + '”</span>';
  const name = /^[~.\w-]*\//.test(a) && !/\s/.test(a) ? a.split('/').pop() : a;
  return '<span class="wt8' + (name !== a ? ' f' : '') + '" title="' + esc(a) + '">' + esc(name) + '</span>';
}
// planned: this request has made a to-do list of its own (steps.js: a TodoWrite in its turn). Without one, a list whose
// to-dos are all done is the request before's and is not said (20 Dec 2026, the owner's screenshot of a new message in
// the same chat: "All to-dos done" from the last request); one with to-dos left may be the one it goes on with.
// rows: the reply has a row already though no step of its own yet (the app's read of the memory): the box and its header.
function liveBarHtml(calls, planned = true, rows = false) {
  const L = S.last?.live, st = S.last;
  if (!L || L.phase !== 'working' || st?.perm) return null;
  const w = barParts(L), clock = L.turnStart ? '<span class="clk8" title="This request so far">' + num(mmssOf(w.t - L.turnStart)) + '</span>' : '';
  const stop = '<span class="esc8"><kbd>esc</kbd><span class="e2"> to stop</span></span>';
  const verb = '<span class="vg8"' + (w.tip ? ' title="' + esc(w.tip) + '"' : '') + '><i class="gl8">' + w.glyph + '</i><span>' + esc(w.verb) + '</span>' + (w.what || '') + '</span>';
  // The start of a request, before its first step (20 Dec 2026, the owner: "it looks so plain when i start a chat again,
  // in the same chat"; picked "A · Like Claude Code"): one line under the message, no box, nothing from the request before
  // (no to-dos, no "0 steps"): the verb… (the clock · its numbers · esc to stop), a reading bar beside the verb. The
  // box comes with the first step. Helpers at work keep the box: their rows are in it.
  if (calls === 0 && !rows && !(typeof tlHelpers === 'function' && tlHelpers(L))) {
    const bar = w.parts.filter(([h]) => h.includes('class="mtr')), rest = w.parts.filter(([h]) => !h.includes('class="mtr'));
    return '<div class="th8 lv st8' + (w.slow ? ' warn' : '') + '" data-kind="' + w.kind + '">' + verb + (bar.length ? '<span class="cells">' + bar.map(cellHtml8).join('') + '</span>' : '')
      + '<span class="pn8">' + clock + (rest.length ? '<span class="cells">' + rest.map(cellHtml8).join('') + '</span>' : '') + stop + '</span></div>';
  }
  const callsTx = calls ? '<span class="cl8">' + num(calls) + ' step' + (calls === 1 ? '' : 's') + '</span>' : '';
  const done = (x) => x.status === 'done' || x.status === 'completed', all = st?.todos ?? [];
  const items = planned || !all.every(done) ? all : [], at = items.findIndex((x) => !done(x));
  // every to-do done while it still works (checks, a fix they sent back): grey, so it never reads as the task under way
  const of = '<span class="of8">' + (at < 0 ? num(items.length) + ' of ' + num(items.length) + ' done' : num(at + 1) + ' of ' + num(items.length)) + '</span>';
  const title = at < 0 ? '' : '<span class="tt8">' + esc(items[at].text) + '</span>';
  const boxes = '<span class="bx8">' + items.slice(0, 12).map((x, i) => '<i class="' + (done(x) ? 'd' : i === at ? 'cur' : '') + '"></i>').join('') + '</span>';
  return '<div class="th8 lv lv1' + (w.slow ? ' warn' : '') + '" data-kind="' + w.kind + '">' + verb + '<span class="cells">' + w.cells + '</span>'
    + '<i class="br8"></i>' + (items.length ? '<span class="todo8">' + boxes + title + of + '</span>' : '') + callsTx + stop + clock + '</div>';
}
window.liveBarOn = () => true;
// Puts html into el changing only what changed when its shape is the same (the same elements in the same order): the
// digits change in place, nothing moves, and nothing that beats or slides starts again.
function morph8(el, html) {
  const t = document.createElement('template'); t.innerHTML = html;
  const src = t.content;
  const same = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.tagName === b.tagName && a.childNodes.length === b.childNodes.length && [...a.childNodes].every((x, i) => same(x, b.childNodes[i]))));
  if (el.childNodes.length !== src.childNodes.length || ![...el.childNodes].every((x, i) => same(x, src.childNodes[i]))) { el.innerHTML = html; return; }
  const copy = (a, b) => {
    if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    if (a.nodeType !== 1) return;
    for (const at of b.attributes) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    for (const at of [...a.attributes]) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
    a.childNodes.forEach((x, i) => copy(x, b.childNodes[i]));
  };
  el.childNodes.forEach((x, i) => copy(x, src.childNodes[i]));
}
window.morph8 = morph8;
// The header at any width, decided once for each state, its parts, width and to-do (never four times a second, which made it
// flicker between widths). One line while every part fits whole; else two (28 Dec 2026, the owner, on "Try ag" cut in half:
// "ensure text does not get cut off", and picked "Wrap to 2 lines" over hiding parts): what it does on the first (the verb,
// its words and bar, Try again), the to-do whole, the steps, esc and the clock on the second. Nothing is hidden or cut. Measured with
// every part at its whole width (before, the to-do's title was measured at 160 px and drawn at 34ch, so the middle part
// was squeezed and clipped), with room for a number to grow a digit. The class sits on the bar's own element, so the
// redraws keep it.
function fitBar8(el) {
  const b = el?.querySelector('.th8.lv');
  if (!b) return;
  const todos = S.last?.todos ?? [];
  const key = [b.dataset.kind, b.classList.contains('warn'), b.classList.contains('st8'), [...b.querySelectorAll('.c8, .else7')].length, b.querySelector('.wt8')?.textContent ?? '', b.querySelector('.tt8')?.textContent ?? '', todos.length, el.clientWidth, todos.findIndex((x) => x.status !== 'done' && x.status !== 'completed')].join('|');
  if (el.dataset.fit === key) return;
  el.dataset.fit = key;
  el.classList.remove('two', 'f1', 'f2', 'f3'); el.classList.add('ms');
  const r = b.getBoundingClientRect(), pad = parseFloat(getComputedStyle(b).paddingRight) || 0;
  const end = Math.max(0, ...[...b.querySelectorAll('*')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().right));
  el.classList.remove('ms');
  if (end > r.right - pad - 12) el.classList.add('two');
}
window.fitBar8 = fitBar8;
// The background commands still running once the reply has ended (27 Dec 2026, the owner: "yes, a chip over the box"):
// ● job1 what it is · running 9:03, one chip each (the app runs 4 at most), gone when the job ends. Its clock goes on
// each second (the tick under putStatus).
function jobsChipHtml(st) {
  const js = (st?.jobs ?? []).filter((j) => j?.id).slice(0, 4);
  if (!js.length) return '';
  return '<div class="jobs9">' + js.map((j) => '<span class="jc9" title="' + esc(j.id + (j.about ? ' · ' + j.about : '') + ': a background command, running until it ends, is stopped or the window closes') + '"><i></i><span class="jb">' + esc(j.id) + '</span>'
    + (j.about ? '<span class="ab">' + esc(j.about) + '</span>' : '') + '<span class="tm">· running <b>' + esc(mmssOf(nowMs() - (j.started ?? nowMs())) || '0 s') + '</b></span></span>').join('') + '</div>';
}
// The messages typed while it works (28 Dec 2026, the owner: "when an answer goes into a que, can you make it look better?",
// picked "1 · Card over the box" and "Yes, Edit and ✕"; ~/notes/hearth code queued message 28 Dec): before, one
// sand line over the box cut at 60 letters, two messages run together with "·". Now a card on the box's top: how many
// wait and when they go, then each in full (two lines at most) with Edit (back into the box) and ✕ (taken back). when:
// what they wait for. The messages at the front reach the model at its next step (app-agent.mjs steering takes them in
// order up to the first / or ! command); that command, and all behind it, wait for the reply to end.
const steerable = (t) => Boolean(t && t.trim()) && !/^[/!]/.test(t.trim());
function queuedWhen(list) {
  let lead = 0;
  while (lead < list.length && steerable(list[lead])) lead++;
  if (lead === list.length) return 'goes to hearth code when this step ends';
  if (!lead) return list.some(steerable) ? 'sends when the reply ends' : 'runs when the reply ends';
  return (lead === 1 ? 'the first goes' : 'the first ' + lead + ' go') + ' when this step ends, the rest when the reply ends';
}
