function queuedCardHtml(st, when) {
  const list = st?.queuedList ?? (st?.queued ? [st.queued] : []);
  if (!list.length) return '';
  const working = (st.live?.phase ?? 'idle') === 'working';
  const words = when || (working ? queuedWhen(list) : 'sends when hearth code is free');
  return '<div class="q9" id="q9"><div class="q9h"><i class="q9d"></i><b>Waiting to send · ' + list.length + '</b><span class="q9w">· ' + esc(words) + '</span></div>'
    + list.map((t, i) => '<div class="q9r"><span class="q9n">' + (i + 1) + '</span><span class="q9t" title="' + esc(t) + '">' + esc(t) + '</span><span class="q9b">'
      + (st?.queuedList ? '<button data-act="qedit" data-i="' + i + '" title="Take it out of the line and put it back in the box to change it">Edit</button><button data-act="qdrop" data-i="' + i + '" title="Take it back: it is not sent" aria-label="Take it back">✕</button>' : '')
      + '</span></div>').join('') + '</div>';
}
function statusHtml(L) {
  // A question open below: the reply waits for you, so no timer runs over "↓ 0 tokens" as if it were stuck.
  if (L.phase === 'working' && S.last?.perm) return '<div class="ln one warn"><span class="g ac">✻ Waiting for your answer</span><span class="sp"></span>' + (L.turnStart ? '<span class="clk">' + mmssOf(nowMs() - L.turnStart) + '</span><span class="dt">·</span>' : '') + '<span class="esc">esc</span></div>';
  const st = S.last;
  if (L.phase === 'working') {
    // the working line is the reply box's header (liveBarHtml): the strip over the chat box keeps what waits its turn (a
    // message, a /compact asked for while it works) and what the app says
    const waits = [st?.compactAfter ? '⏵ Compact after this reply' : ''].filter(Boolean), card = queuedCardHtml(st);
    if (!waits.length && !st?.notice) return card;
    return '<div class="ln">' + waits.map((w) => '<span style="color:var(--sand)">' + esc(w) + '</span>').join('') + '<span class="r">' + esc(st?.notice || '') + '</span></div>' + card;
  }
  // At rest: Ready is the line under the box's, and the last answer's time and tool calls are its box's; the strip shows only
  // what has to be said (a model loading or off, a message queued, a notice).
  const now = modelNow(st), note = st.notice || (!st.queued && now.hint) || '', jobs = (typeof movedHtml === 'function' ? movedHtml() : '') + jobsChipHtml(st); // the moved line is the window's own (not the chat package's)
  if (now.words === 'Ready' && !st.queued && !note) return jobs;
  const card = queuedCardHtml(st, now.wait);
  if (card && now.words === 'Ready' && !note) return jobs + card;
  return jobs + '<div class="ln"><span class="dot' + (now.dot ? ' ' + now.dot : '') + '"></span><span' + (now.real ? ' title="' + esc(now.real) + '"' : '') + '>' + esc(now.words) + '</span>'
    + (st.served && !now.real ? '<span>· ' + whereHtml(st) + '</span>' : '') // getting ready: the server is the row under the box's
    + '<span class="r">' + esc(note) + '</span></div>' + card;
}
// A picture you attached, drawn as itself from the window server (server.mjs /pic serves only the files the app named);
// a click shows it full size (data-pic). One the browser cannot draw keeps its name.
const picUrl = (file) => '/pic?t=' + T + '&f=' + encodeURIComponent(file);
const picHtml = (file, name) => '<button class="pic" data-pic="' + esc(file) + '" title="' + esc(name || '') + ' · click to see it full size"><img src="' + esc(picUrl(file)) + '" alt="' + esc(name || 'picture') + '" onerror="this.replaceWith(Object.assign(document.createElement(\'span\'),{className:\'nopic\',textContent:this.alt}))"></button>';
// The attachments in the box (bridge.mjs trayOf), over it: a picture as itself, any other file as its chip; each with
// its name and size. Deleting the chip in the box takes its card away (the app's own tray, attach.mjs).
function trayHtml(tray) {
  if (!tray?.length) return '';
  return '<div class="tray" id="tray">' + tray.map((it) => '<div class="tcard">' + (it.file ? picHtml(it.file, it.name) : '<span class="ticon">' + esc(it.kind === 'pdf' ? 'PDF' : it.kind === 'folder' ? 'DIR' : 'FILE') + '</span>')
    + '<div class="tw"><span class="tk">' + esc(it.token) + '</span><span class="tn">' + esc(it.name) + '</span><span class="ts">' + esc(it.size) + '</span></div></div>').join('') + '</div>';
}
function picFull(file) {
  closePicFull();
  const d = document.createElement('div');
  d.className = 'picfull'; d.id = 'picfull';
  d.innerHTML = '<img src="' + esc(picUrl(file)) + '" alt=""><span class="hint">esc or click to close</span>';
  document.body.append(d);
}
function closePicFull() { const d = document.getElementById('picfull'); if (d) { d.remove(); return true; } return false; }
// The box: a real text field. Before, the box was a picture of the app's prompt: each key went to the app and the box
// was drawn again, so a click, a highlight, a double click and ⌘A/⌘X/⌘Z went nowhere (every redraw dropped them). Now
// the field is the page's own: clicks, highlights, double and triple clicks, ⌘A/⌘C/⌘X/⌘V/⌘Z and the right-click menu
// are the Mac's, and each change goes to the app as act 'input' (its value and cursor). Enter, Tab, shift+tab, esc and
// ↑↓ (in the / menu, and at the first or last line for history) still go to the app, after it has the field's latest
// words.
function promptHtml(st) {
  // one shell whatever the field holds: a change of its words or its mode never draws it again (syncPrompt sets the rest;
  // the + and the Browser chip are drawn in their own slot, connHtml)
  return '<div class="prompt pbox" id="prompt"><div class="pconn" id="pconn"></div><div class="prow"><span class="m" title="A shell command">!</span>'
    + '<div class="pin"><textarea id="ptext" rows="1" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" aria-label="Message hearth code"></textarea><div class="phint" id="phint"></div></div></div>'
    + '<div class="pbar" id="pbar"></div></div>';
}
// The box's left slot (main's + menu): the + for this chat's connectors and, while Browser is on, its chip (its ✕
// turns it off). Drawn on every state; the field itself is never drawn again.
function connHtml(st) {
  const chip = st.conn?.browser ? '<span class="bchip" title="Browser is on for this chat: the model may click, type and read pages in ' + esc(st.conn.browserApp) + '">' + GLOBE_ICON + esc(st.conn.browserApp) + '<button class="x" data-act="browser-off" title="Turn Browser off for this chat" aria-label="Turn Browser off">✕</button></span>' : '';
  const plus = st.conn ? '<button class="plus' + (S.connMenu ? ' open' : '') + '" data-act="conn" title="This chat’s connectors: Browser, Your screen, Web search" aria-label="Connectors" aria-haspopup="menu" aria-expanded="' + (S.connMenu ? 'true' : 'false') + '">' + PLUS_ICON + '</button>' : '';
  return plus + chip;
}
const GLOBE_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="8" cy="8" r="6.3"/><path d="M1.8 8h12.4M8 1.7c1.9 2 2.7 4.1 2.7 6.3S9.9 12.3 8 14.3M8 1.7C6.1 3.7 5.3 5.8 5.3 8s.8 4.3 2.7 6.3"/></svg>';
const PLUS_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';
// The + menu: this chat's connectors (bridge.mjs connOf). A row's click flips its switch (bridge.mjs act conn); the
// browser's button goes to the next one on this Mac. Browser needs a model that can look at pictures: itself, by
// turning its vision on, or through a server that reads them for it (bridge.mjs connOf `how`).
function connMenuHtml(c) {
  const row = (k, ic, l, d, dis) => '<div class="row' + (dis ? ' dis' : '') + '" role="menuitemcheckbox" aria-checked="' + Boolean(c[k]) + '"' + (dis ? '' : ' data-conn="' + k + '"') + '><span class="ic">' + ic + '</span><span class="l">' + l + '</span><span class="sw' + (c[k] ? ' on' : '') + '"></span><span class="d">' + esc(d) + '</span></div>';
  const why = c.how === 'reads' ? 'Its server reads each picture and answers about it (/model)'
    : c.how === 'may' ? 'Its vision turns on when you attach one (/model)'
      : 'Needs a model that sees pictures (/model)';
  return '<div class="mpop conn" id="cpop" role="menu"><div class="hd">This chat<span>connectors</span></div>'
    + row('browser', GLOBE_ICON, 'Browser', c.sees ? (c.how === 'reads' ? 'Click, type and read pages in ' + c.browserApp + '; each picture is read for you' : 'Click, type and read pages in ' + c.browserApp) : why, !c.sees)
    + row('screen', '▢', 'Your screen', 'Look at any app’s window; asks once per app')
    + row('web', '⌕', 'Web search', 'Search the web and read pages, no browser')
    + '<div class="sep"></div><div class="pref">Preferred browser <button data-act="browser-app" title="' + (c.browsers?.length > 1 ? 'Switch to the next browser on this Mac' : 'The only browser on this Mac') + '">' + esc(c.browserApp) + (c.browsers?.length > 1 ? ' ▾' : '') + '</button></div>'
    + '<div class="ft">Off again in every new chat · esc closes</div></div>';
}
function openConnMenu(on) {
  S.connMenu = on;
  if (on && S.modeMenu) openModeMenu(false);
  renderDrops();
  if (S.last) render();
}
// The menu stands over the + button, its left edge with the button's, inside the window.
function placeConnMenu() {
  const pop = document.getElementById('cpop'), b = document.querySelector('.prompt .plus');
  if (!pop || !b) return;
  const r = b.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.bottom = (innerHeight - r.top + 8) + 'px';
}
const STOP_ICON = '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor"/></svg>';
const CHIP_IC = {
  ask: '<svg viewBox="0 0 16 16"><path d="M8 2.5 3.5 4.3v3.4c0 2.7 1.9 4.9 4.5 5.8 2.6-.9 4.5-3.1 4.5-5.8V4.3z"/></svg>',
  edits: '<svg viewBox="0 0 16 16"><path d="M10.5 3.5l2 2-6.8 6.8-2.7.7.7-2.7z"/></svg>',
  plan: '<svg viewBox="0 0 16 16"><path d="M5.5 4.5h7M5.5 8h7M5.5 11.5h7M3 4.5h.01M3 8h.01M3 11.5h.01"/></svg>',
  auto: '<svg viewBox="0 0 16 16"><path d="M9 2.5 4 9h4l-1 4.5L12 7H8z"/></svg>',
  bypass: '<svg viewBox="0 0 16 16"><path d="M8 2.5 3.5 4.3v3.4c0 2.7 1.9 4.9 4.5 5.8 2.6-.9 4.5-3.1 4.5-5.8V4.3z"/><path d="M8 6v2.6M8 10.6h.01"/></svg>',
  sub: '<svg viewBox="0 0 16 16"><circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="12.5" r="1.5"/><path d="M4.5 5v6M4.5 8.5c0 1.6 7 .9 7 2.5"/></svg>',
};
const MODE_CHIP = { ask: 'Manual', edits: 'Accept edits', plan: 'Plan', auto: 'Auto', bypass: 'Bypass' };
function modeChipHtml(st) {
  const m = st.mode || 'ask';
  return '<button class="chip modeb ' + esc(m) + (S.modeMenu ? ' open' : '') + '" data-act="modes" aria-haspopup="menu" aria-expanded="' + Boolean(S.modeMenu) + '" title="' + esc((MODE_LINE[m] || m).replace(/^./, (c) => c.toUpperCase())) + ' · shift+tab cycles">' + (CHIP_IC[m] || CHIP_IC.ask) + '<span>' + esc(MODE_CHIP[m] || m) + '</span><span class="car"></span></button>';
}
// Sub agents as a switch: one click flips it. (design round) the words beside it are a button that opens the menu of how many
// work at once (SUB_AT): off, "Off · works alone"; on, "4 at once"; working, how many work and how many wait their turn (a
// helper the app started past the number: live.helpers[i].waiting). The numbers come from the app (subagent-rules.mjs
// AT_ONCE_PICKS, st.subagentsPicks); a number set on the Sub agents page that is not one of them is shown in its place in the
// list.
const SUB_WORDS = { 2: 'Fewest steps; a big search takes longer', 4: 'The default', 6: 'Quicker on a big change', 8: 'Quickest on a whole-repo search; uses the most steps' };
const subAtOf = (st) => (Number.isInteger(st?.subagentsAt) && st.subagentsAt > 0 ? st.subagentsAt : 4);
function subMenuOf(st) {
  const picks = Array.isArray(st?.subagentsPicks) && st.subagentsPicks.length ? st.subagentsPicks : [2, 4, 6, 8];
  return [[0, 'Off', 'The model works alone'], ...[...new Set([...picks, subAtOf(st)])].sort((a, b) => a - b).map((k) => [k, k + ' at once', SUB_WORDS[k] ?? 'Set on the Sub agents page'])];
}
// The words on the number's button; a tight row hides the .lg part, which leaves "4", "Off" or "● 6". Off is one word since
// the 29 Dec redesign ("1 · Tidy row"): "works alone" is its hover note's.
function subWords(st) {
  const on = st.subagents !== false, hs = st.live?.helpers ?? [], wait = hs.filter((h) => h.waiting).length, n = hs.length - wait, at = subAtOf(st);
  if (!on) return 'Off';
  if (n || wait) return '<i class="pdot"></i>' + n + '<span class="lg"> working' + (wait ? ' · <span class="wt">' + wait + ' waiting</span>' : '') + '</span>';
  return '<b>' + at + '</b><span class="lg"> at once</span>';
}
function subSwitchHtml(st) {
  const on = st.subagents !== false, n = (st.live?.helpers ?? []).length, hp = st.helpers, at = subAtOf(st);
  const where = !hp ? '' : hp.same ? ' on the chat’s model' : ' on ' + hp.model + (hp.where ? ' · ' + hp.where : '');
  const w = subWords(st);
  const tip = on ? 'Sub agents on: up to ' + at + ' helpers search and check at the same time' + where + '.' : 'Sub agents off: the model works alone.';
  // only the switch and the number take a click
  return '<span class="subsw' + (on ? ' on' : '') + (n ? ' run' : '') + '" title="' + esc(tip) + '">' + CHIP_IC.sub + '<span class="nm">Sub agents</span>'
    + '<button class="atb' + (S.subMenu ? ' open' : '') + '" data-act="subat" aria-haspopup="menu" aria-expanded="' + Boolean(S.subMenu) + '" title="How many helpers work at the same time">' + w + '<span class="car"></span></button>'
    + '<button class="sw' + (on ? ' on' : '') + '" data-act="subagents" role="switch" aria-checked="' + on + '" aria-label="Sub agents" title="Turn sub agents ' + (on ? 'off' : 'on') + '"><i></i></button></span>';
}
// The menu of how many at once: over the number's button as the mode's is over its own; ↑↓, enter or 1–5, esc.
function subMenuHtml() {
  const st = S.last, on = st.subagents !== false, at = subAtOf(st), hp = st.helpers, working = (st.live?.helpers ?? []).length > 0, menu = subMenuOf(st);
  const where = !hp ? 'On the chat’s service' : hp.same ? 'On the chat’s model' : 'On ' + hp.model + (hp.where ? ' · ' + hp.where : '');
  return '<div class="mpop subm" id="spop" role="menu"><div class="hd">Sub agents at once<span>1–' + menu.length + ' pick</span></div>'
    + menu.map(([k, l, d], i) => { const now = on ? k === at : k === 0; return (k === 2 ? '<div class="sep"></div>' : '') + '<div class="it' + (i === S.subCur ? ' cur' : '') + '" role="menuitemradio" aria-checked="' + now + '" data-subat="' + k + '"><span class="n">' + (i + 1) + '</span><span class="l">' + (k ? '<b>' + k + '</b> at once' : l) + '</span><span class="c">' + (now ? '✓' : '') + '</span><span class="d">' + d + '</span></div>'; }).join('')
    + '<div class="sep"></div><div class="nt">' + esc(where) + '. The model is told the number; helpers in the background follow it too.</div>'
    + (working ? '<div class="nt now">Helpers at work keep going; the new number counts from the next one.</div>' : '')
    + '<div class="ft">↑↓ choose · enter or 1–' + menu.length + ' pick · esc closes</div></div>';
}
function placeSubMenu() {
  const pop = document.getElementById('spop'), b = document.querySelector('#pbar .subsw .atb') || document.querySelector('.subsw .atb');
  if (!pop || !b) return;
  const r = b.getBoundingClientRect(), top = document.getElementById('tb')?.getBoundingClientRect().bottom ?? 44;
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  if (r.top - 6 - pop.offsetHeight >= top + 8) { pop.style.top = 'auto'; pop.style.bottom = (innerHeight - r.top + 6) + 'px'; }
  else { pop.style.bottom = 'auto'; pop.style.top = (r.bottom + 6) + 'px'; }
}
function openSubMenu(on) {
  S.subMenu = on;
  if (on) { if (S.modeMenu) S.modeMenu = false; S.find = false; S.folderMenu = false; S.usageCard = false; S.memCard = false; S.useCard = false; const st = S.last; S.subCur = Math.max(0, subMenuOf(st).findIndex(([k]) => (st?.subagents === false ? k === 0 : k === subAtOf(st)))); renderUsage(S.last); }
  renderDrops();
  if (S.last && put('modes', modesHtml(S.last))) fitModes();
}
// Off: the switch off. A number: that many at once, and on if they were off.
function pickSubAt(k) {
  openSubMenu(false);
  const st = S.last;
  if (k === 0) { if (st?.subagents !== false) send({ t: 'act', do: 'subagents', on: false }); return; }
  if (k !== subAtOf(st) || st?.subagents === false) send({ t: 'act', do: 'subagents-at', n: k });
}
// the box's own button: Send, or Stop while it works
function barHtml(st) {
  const working = (st.live?.phase ?? 'idle') === 'working';
  return working ? '<button class="send stop" data-act="stop" title="Stop · esc" aria-label="Stop">' + STOP_ICON + '</button>' : '<button class="send" data-act="send" title="Send ⏎ · new line ⇧⏎" aria-label="Send">' + SEND_ICON + '</button>';
}
// The field and the app agree through a count: each change the page sends carries the next number, and the app's state
// says the last one it took (inputSeq). The app's words go into the field only once it has taken the page's last change
// (so a letter typed while a state was on its way is never undone), or when the app changed them itself (sent, history,
// a completion, /clear).
const PT = { seq: 0, sent: 0, force: false, compEnd: 0 };
function ptField() { return document.getElementById('ptext'); }
let ptTwin = null;
function growPrompt(ta) {
  if (!ta) return;
  const home = body.classList.contains('homepage');
  const line = 22, min = home ? line * 2 : line, max = Math.max(min, Math.round(innerHeight * 0.4));
  // measured on a hidden twin, so the field itself never shrinks to a row and back (that moved the chat in WebKit)
  if (!ptTwin) { ptTwin = document.createElement('textarea'); ptTwin.tabIndex = -1; ptTwin.setAttribute('aria-hidden', 'true'); ptTwin.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;height:0;min-height:0;overflow:hidden;resize:none;border:0;padding:0;margin:0;'; document.body.append(ptTwin); }
  const cs = getComputedStyle(ta);
  Object.assign(ptTwin.style, { width: ta.clientWidth + 'px', font: cs.font, lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing, whiteSpace: cs.whiteSpace, wordBreak: cs.wordBreak, overflowWrap: cs.overflowWrap });
  ptTwin.value = ta.value || ' ';
  const need = ptTwin.scrollHeight, h = Math.max(min, Math.min(max, need)) + 'px';
  if (ta.style.height !== h) {
    chatStay.look();
    ta.style.height = h;
    chatStay.keep();
  }
  const of = need > max ? 'auto' : 'hidden'; if (ta.style.overflowY !== of) ta.style.overflowY = of;
}
function syncPrompt(st) {
  const ta = ptField(); if (!ta || !st?.input) return;
  document.getElementById('prompt')?.classList.toggle('bash', st.inputMode === 'bash');
  const ph = st.placeholder || 'Ask anything';
  if (ta.placeholder !== ph) ta.placeholder = ph;
  const v = st.input.value ?? '', took = st.inputSeq ?? 0;
  if ((PT.force || (ta.value !== v && took >= PT.sent)) && !ta.dataset.composing) {
    PT.force = false;
    const mine = document.activeElement === ta;
    ta.value = v;
    const c = Math.min(st.input.cursor ?? v.length, v.length);
    if (mine) ta.setSelectionRange(c, c);
  }
  const hint = document.getElementById('phint'), hh = st.argHint && ta.value && !ta.value.includes('\n') ? esc(ta.value) + ' <span>' + esc(st.argHint) + '</span>' : '';
  if (hint && hint.dataset.h !== hh) { hint.dataset.h = hh; hint.innerHTML = hh; }
  document.querySelector('#pbar .send:not(.stop)')?.classList.toggle('ready', Boolean(ta.value.trim()));
  growPrompt(ta);
}
// The field's words to the app; with a key, the key goes after them (act 'input' carries it, so the two never cross).
function sendPrompt(key = null) {
  const ta = ptField(); if (!ta) return;
  if (key === '\r' && ta.value.trim()) { chatStay.latest(); S.moved = null; } // a message sent: back to the newest, where it goes (and the moved line goes)
  PT.sent = ++PT.seq;
  send({ t: 'act', do: 'input', value: ta.value, cursor: ta.selectionEnd ?? ta.value.length, seq: PT.seq, ...(key ? { key } : {}) });
  document.querySelector('#pbar .send:not(.stop)')?.classList.toggle('ready', Boolean(ta.value.trim()));
}
// Typed or pasted words, a cut, an undo: the app hears the field's words at once.
document.addEventListener('input', (e) => { if (e.target?.id === 'ptext') { sendPrompt(); growPrompt(e.target); } });
document.addEventListener('compositionstart', (e) => { if (e.target?.id === 'ptext') e.target.dataset.composing = '1'; });
document.addEventListener('compositionend', (e) => { if (e.target?.id === 'ptext') { delete e.target.dataset.composing; PT.compEnd = Date.now(); sendPrompt(); } });
// In the box a highlight is the field's own: ⌘C copies it, and ⌘V can replace it (no copy of its own, or ⌘V would paste the
// highlight over itself). The chat's highlights still copy themselves (below).
// A click anywhere in the box (its padding, under the words, the bar's empty middle) puts the cursor in the field.
document.addEventListener('mousedown', (e) => {
  const box = e.target.closest?.('#prompt'); if (!box || e.button !== 0) return;
  if (e.target.closest('textarea, button, .chip, a')) return;
  const ta = ptField(); if (!ta) return;
  e.preventDefault(); ta.focus();
  const r = ta.getBoundingClientRect();
  if (e.clientY > r.bottom || e.clientX > r.right) { const n = ta.value.length; ta.setSelectionRange(n, n); }
});
// The keys the field gives the app. Everything else is the field's own (the Mac's text keys).
function ptKey(e, st) {
  const ta = e.target, menu = Boolean(st?.menu?.items?.length);
  const flat = !e.metaKey && !e.ctrlKey && !e.altKey;
  if (e.key === 'Enter' && (e.keyCode === 229 || Date.now() - PT.compEnd < 80)) return true; // the IME's own Enter
  if (e.key === 'Enter' && flat && !e.shiftKey) { e.preventDefault(); if (ta.value.trim() || menu) { sendPrompt('\r'); ta.value = ''; growPrompt(ta); syncReady(); } return true; }
  if (e.key === 'Tab' && flat) { e.preventDefault(); sendPrompt(e.shiftKey ? '\x1b[Z' : '\t'); return true; }
  if (e.key === 'Escape' && flat) { e.preventDefault(); sendPrompt('\x1b'); return true; }
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && flat && !e.shiftKey) {
    const at = ta.selectionStart, end = ta.selectionEnd, v = ta.value;
    const first = !v.slice(0, at).includes('\n'), last = !v.slice(end).includes('\n');
    if (menu || (at === end && (e.key === 'ArrowUp' ? first : last))) { e.preventDefault(); sendPrompt(e.key === 'ArrowUp' ? '\x1b[A' : '\x1b[B'); return true; }
    return true; // a line up or down inside the field: its own
  }
  // ctrl+c, ctrl+r, ctrl+l, ctrl+o, ctrl+t, ctrl+p (/compact), ctrl+f (Quick Look) and ctrl+v (a picture) are the app's; ctrl+a/e/b/k/n/h/d edit in the field
  if (e.ctrlKey && !e.metaKey && !e.altKey && /^[crlotvpf]$/i.test(e.key)) { e.preventDefault(); sendPrompt(String.fromCharCode(e.key.toLowerCase().charCodeAt(0) - 96)); return true; }
  return true;
}
function syncReady() { const ta = ptField(); document.querySelector('#pbar .send:not(.stop)')?.classList.toggle('ready', Boolean(ta?.value.trim())); }
function menuHtml(menu) {
  if (!menu?.items?.length) return '';
  return '<div class="menu" id="menu">' + menu.items.map((x, i) => '<div class="mi' + (i === menu.index ? ' on' : '') + '" data-menu="' + i + '"><span class="l">' + esc(x.label) + '</span><span class="d">' + esc(x.desc) + '</span></div>').join('') + '</div>';
}
// The model's questions as the box stands (bridge.mjs askBoxOf): a click on a choice picks it (ticks it where several may
// be picked), a click on the row you type into puts you there, a tab goes to its question. The ask as a card of its own:
// shaped like the step under way's card; one header line (what it asks, who asked, which of how many, how long it has
// waited); the chat's sizes only (the question 14, the answers 13, the small print 12, code 12.5); each answer one line,
// its note faint beside it, the one picked opened whole.
function askHead(title, more) {
  const w = askWaited();
  return '<div class="ah"><span class="am">?</span><span class="at">' + esc(title) + '</span>' + (more || '') + '<span class="aw">' + (w || 'needs your answer') + '</span></div>';
}
const askBy = (p) => (p.helper ? '<span class="ax">· asked by the ' + esc(p.helper) + ' helper</span>' : '');
const ASK_KEYS = '<kbd>↑</kbd><kbd>↓</kbd> to choose · <kbd>Enter</kbd> to answer · <kbd>Esc</kbd>';
// The Loop tool's offer: the loop itself, over Start, Not now and Change it. Nothing runs before Start.
function loopOffer(l) {
  return '<div class="aloop"><b>' + esc(l.name) + '</b><div class="lm"><span>' + esc(l.every) + '</span><span>' + esc(l.ends) + '</span></div>'
    + (l.steps?.length ? '<div class="ls">' + l.steps.map(([v, w]) => '<span><b>' + esc(v) + '</b> ' + esc(w) + '</span>').join('<i>›</i>') + '</div>' : '<div class="lw">' + esc(l.message) + '</div>')
    + '<div class="lc">' + esc(l.changes) + '. It shows on the Loops page' + (l.stays ? ', and goes on if this window closes' : '') + '.</div></div>';
}
// p.stop, p.stopHint: a page's own word for Stop and for what Esc does (hearth's build questions: "Just build", "build without answers").
function askHtml(p) {
  const B = p.box, n = B.tabs.length, multi = n > 1, t = B.tabs[B.at];
  const head = askHead(p.title || 'hearth code asks', askBy(p) + (multi ? '<span class="ax">· ' + Math.min(B.at + 1, n) + ' of ' + n + '</span>' : ''));
  const tabs = multi ? '<div class="atabs">' + B.tabs.map((x, i) => '<button class="atab' + (i === B.at ? ' on' : '') + '" data-atab="' + i + '">' + (x.answer != null ? '<span class="ok">✓</span> ' : '') + esc(x.header) + '</button>').join('') + '<button class="atab' + (B.at === n ? ' on' : '') + '" data-atab="' + n + '">Submit</button></div>' : '';
  if (!t) {
    const missing = B.tabs.some((x) => x.answer == null);
    return '<div class="perm ask">' + head + '<div class="abd">' + tabs + '<div class="arev">' + B.tabs.map((x) => '<div><div class="rq">' + esc(x.question) + '</div><div class="ra' + (x.answer == null ? ' none' : '') + '">' + (x.answer == null ? 'Not answered' : '→ ' + esc(x.answer)) + '</div></div>').join('') + '</div>'
      + '<div class="aacts"><span class="keys">' + (missing ? 'A question has no answer yet: it goes without one.' : 'Check your answers, then send them.') + '</span><span class="sp"></span><button class="abtn" data-akey="back">Back</button><button class="abtn" data-akey="stop">' + esc(p.stop || 'Stop') + '</button><button class="abtn go" data-akey="next">Submit answers</button></div></div></div>';
  }
  const draft = ASK_DRAFT[askDraftKey(p, B.at)];
  const rows = t.options.map((o, i) => {
    const on = i === t.selected, ticked = t.ticked.includes(i);
    // Chat about this instead: the last row, no number
    if (o.chat) return '<div class="aopt chat' + (on ? ' on' : '') + '" data-aopt="' + i + '"><span class="mk">↩</span><div class="lb">' + esc(o.label) + '</div></div>';
    const mk = o.type ? (on ? '❯' : '✎') : ticked ? '☑' : t.ticks ? '☐' : on ? '❯' : String(i + 1);
    // your words in a real text box: the draft is kept on this page while you type and goes whole
    const label = o.type ? '<div class="ty"><input class="ain" data-ain="' + B.at + '" value="' + esc(draft ?? t.typed ?? '') + '" placeholder="' + esc(String(o.label).replace(/[….]+$/, '')) + '…" autocomplete="off" aria-label="' + esc(String(o.label).replace(/[….]+$/, '')) + '"></div>'
      : '<div class="lb">' + esc(o.label) + (o.recommended ? '<span class="rec">recommended</span>' : '') + '</div>';
    return '<div class="aopt' + (on ? ' on' : '') + (o.type ? ' type' : '') + '" data-aopt="' + i + '"><span class="mk' + (ticked ? ' tk' : '') + '">' + mk + '</span>' + label + (o.about ? '<div class="ab">' + esc(o.about) + '</div>' : '') + '</div>';
  }).join('');
  // a choice's sketch: the row you are on, never the one under the mouse
  const pv = t.options[t.selected]?.preview;
  const list = t.sketches ? '<div class="agrid"><div class="arows">' + rows + '</div><div class="asketch' + (pv ? '' : ' none') + '">' + (pv ? '<pre>' + esc(pv) + '</pre>' : 'No sketch for this one') + '</div></div>' : '<div class="arows">' + rows + '</div>';
  const hint = t.sketches && !t.ticks ? 'Click a choice to see its sketch, again to pick it · ' : t.ticks ? 'Click to tick as many as you like · ' : '';
  return '<div class="perm ask">' + head + '<div class="abd">' + tabs + (p.loop ? loopOffer(p.loop) : '<div class="q">' + esc(t.question) + '</div>') + list
    + '<div class="aacts"><span class="keys">' + hint + ASK_KEYS + ' to ' + esc(p.stopHint || 'stop') + '</span><span class="sp"></span><button class="abtn" data-akey="stop">' + esc(p.stop || 'Stop') + '</button>' + (t.ticks || t.options[t.selected]?.type ? '<button class="abtn go" data-akey="next">' + (multi ? 'Next' : 'Done') + '</button>' : '') + '</div></div></div>';
}
// Your words in a question's text box, kept on the page while you type: a question's card is drawn again every few
// seconds (its clock), so the draft, where the cursor was and the focus are put back after each drawing.
const ASK_DRAFT = {};
const askDraftKey = (p, at) => String(p?.id ?? 'ask') + ':' + at;
function askFocusSave() {
  const el = document.activeElement;
  return el?.matches?.('input.ain') ? { at: el.dataset.ain, a: el.selectionStart, b: el.selectionEnd } : null;
}
function askFocusBack(f, root = document) {
  if (!f) return;
  const el = root.querySelector('input.ain[data-ain="' + f.at + '"]');
  if (el && document.activeElement !== el) { el.focus(); try { el.setSelectionRange(f.a, f.b); } catch {} }
}
function permHtml(p) {
  if (p.box) return askHtml(p);
  const what = p.question ? '<div class="q">' + esc(p.question) + '</div>' : p.command ? '<div class="what"><span class="pr">$ </span>' + esc(p.command) + '</div>' : p.path ? '<div class="what path">' + (p.created ? 'Create ' : 'Edit ') + esc(p.path) + '</div>' : '';
  const diff = p.hunk?.length ? '<div class="diff">' + p.hunk.map((h) => '<div class="' + (h.type === '+' ? 'add' : h.type === '-' ? 'del' : '') + '"><span class="n">' + esc(h.newNo ?? h.oldNo ?? '') + '</span>' + esc(h.type === ' ' ? ' ' : h.type) + ' ' + esc(h.text) + '</div>').join('') + '</div>' : '';
  return '<div class="perm needs">' + askHead(p.title || (p.name === 'Ask' ? 'hearth code asks' : p.name) || 'hearth code asks', askBy(p)) + '<div class="abd">' + what + diff
    + (p.autoReason ? '<div class="anote">Auto asks you: ' + esc(p.autoReason) + '</div>' : '')
    + (p.outside ? '<div class="anote">' + esc(p.outside) + '</div>' : '')
    + '<div class="arows">' + p.options.map((o, i) => '<div class="opt' + (i === p.selected ? ' on' : '') + '" data-opt="' + i + '"><span class="mk">' + (i === p.selected ? '❯' : i + 1) + '</span><div class="lb">' + esc(o) + '</div></div>').join('') + '</div>'
    + '<div class="aacts"><span class="keys">' + ASK_KEYS + ' to say no</span></div></div></div>';
}
/*}chat:draw*/
const MODES = [['ask', 'manual'], ['edits', 'accept edits'], ['plan', 'plan'], ['auto', 'auto'], ['bypass', 'bypass']];
const MODE_LINE = { ask: 'manual: asks before each change', edits: 'accept edits', plan: 'plan mode', auto: 'auto mode', bypass: 'bypass permissions' };
// The pop-up's words (help.mjs MODE_OPTIONS' notes, shorter). Bypass is picked here or with /mode, never by shift+tab.
const MODE_MENU = [['ask', 'Manual', 'Asks before every edit and command'], ['edits', 'Accept edits', 'Edits files without asking; still asks before commands'], ['plan', 'Plan', 'Reads and plans; changes nothing'], ['auto', 'Auto', 'Clear steps run, the model checks the rest, risky ones ask'], ['bypass', 'Bypass permissions', 'Never asks; no sandbox, nothing blocked but your never-list']];
const SEND_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/></svg>';
// The row under the box: Ready, the mode (its menu), the sub agents switch, the loops; the server and the folder at the right. The
// model's name left the row: the title bar's one button says it.
function modesHtml(st) {
  const rest = (st.live?.phase ?? 'idle') !== 'working' && !st.queued && modelNow(st).words === 'Ready';
  return '<div class="modes">' + (rest ? '<span class="rdy"><span class="dot"></span>Ready</span><span class="sep">·</span>' : '') + modeChipHtml(st) + '<span class="sep">·</span>' + subSwitchHtml(st)
    + (st.loopsBadge ? '<span class="sep">·</span><span class="lb" style="color:var(--accent)">' + esc(st.loopsBadge) + '</span>' : '') + '<span class="sp"></span>' + useChipHtml(st) + serverHtml(st) + folderChipHtml(st) + '</div>';
}
// The folder this window works in, as a button (29 Dec, "1 · Tidy row"; before, the row's last words, which took no click):
// its name bright, the folders over it faint (~/…/ when deep), its git branch. A click opens the picker (folderPickHtml).
const FOLDER_IC = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5a1 1 0 0 1 1-1h3l1.5 1.5h4.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/></svg>';
const HOME_IC = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5"/></svg>';
const BRANCH_IC = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5" cy="3.5" r="1.5"/><circle cx="5" cy="12.5" r="1.5"/><circle cx="11" cy="5.5" r="1.5"/><path d="M5 5v6M11 7c0 2.5-6 2-6 4"/></svg>';
const NEWWIN_IC = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 8 8M6.5 3.5h-3v9h9v-3"/></svg>';
const FINDER_IC = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M8 2.5v11M5.5 6v1M10.5 6v1M5.5 10.5c1.5 1 3.5 1 5 0"/></svg>';
// ['~/…/', 'hearth-code'] for ~/Desktop/PROJECTS/hearth-code; ['~/', 'Desktop']; ['', '~']
function folderSplit(short) {
  const s = String(short || '~').replace(/(.)\/+$/, '$1');
  if (s === '~' || s === '/') return ['', s];
  const i = s.lastIndexOf('/'), up = s.slice(0, i + 1), name = s.slice(i + 1) || s;
  return [up.split('/').filter(Boolean).length > 2 ? (up.startsWith('~') ? '~/…/' : '/…/') : up, name];
}
function folderChipHtml(st) {
  const folder = st.cwdShort || S.folder || '~', [up, name] = folderSplit(folder), now = S.folders?.now;
  const br = now && now.short === folder ? now.branch : null, open = S.folderMenu && S.folderFrom !== 'rail';
  return '<button class="chip fchip' + (open ? ' open' : '') + '" data-act="folder" aria-haspopup="menu" aria-expanded="' + Boolean(open) + '" title="' + esc(folder) + ' · the folder this window works in · click to move the window">'
    + FOLDER_IC + (up ? '<span class="fu">' + esc(up) + '</span>' : '') + '<span class="mf">' + esc(name) + '</span>' + (br ? '<span class="fb">' + BRANCH_IC + esc(br) + '</span>' : '') + '<span class="car"></span></button>';
}
// When a folder was last worked in, in words: today, yesterday, 27 Dec.
function folderWhen(iso) {
  const d = new Date(iso || ''), t = new Date();
  if (!iso || isNaN(d)) return '';
  const days = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : d.getDate() + ' ' + d.toLocaleString('en-US', { month: 'short' });
}
function folderRowHtml(f, i, here) {
  const meta = [f.short, f.chats + ' chat' + (f.chats === 1 ? '' : 's'), folderWhen(f.last)].filter(Boolean).join(' · ');
  return '<div class="frow' + (here ? ' now' : i === S.fCur ? ' cur' : '') + '"' + (here ? '' : ' role="menuitem" data-fgo="' + i + '"') + ' title="' + esc(f.path || f.short) + '">'
    + '<span class="ic">' + (f.short === '~' ? HOME_IC : FOLDER_IC) + '</span><span class="n"><span class="nm">' + esc(f.name) + '</span>' + (f.branch ? '<span class="br">' + esc(f.branch) + '</span>' : '') + '</span><span class="p">' + esc(meta) + '</span>'
    + '<span class="m">' + (here ? '<span class="tick">✓</span>' : '<button class="nwb" data-fnew="' + i + '" title="Open ' + esc(f.short) + ' in a new window; this one stays">' + NEWWIN_IC + 'New window</button>') + '</span></div>';
}
// The picker (29 Dec): this window's folder, the folders worked in lately (server.mjs /folders, folders.mjs), then any other
// folder through the Mac's own dialog, and Finder. A click moves this window there: every chat in it saves and ends, a new
// one starts there (server.mjs moveTo). With a chat still working it asks first. ↑↓ enter, ⌘enter a new window, esc.
function folderPickHtml() {
  const F = S.folders, list = F?.list ?? [], short = S.folder || '~';
  const here = F?.now ?? { short, name: short === '~' ? 'Home' : folderSplit(short)[1], chats: 0, last: null, branch: null };
  const busy = (S.tabs ?? []).filter((t) => t.state === 'work').length, ask = S.fAsk === 'pick' ? { name: 'the folder you choose' } : S.fAsk != null ? list[S.fAsk] : null;
  let h = '<div class="mpop fpick" id="fpop" role="menu" aria-label="This window works in"><div class="hd">This window works in<span>⌘O</span></div>' + folderRowHtml(here, -1, true);
  if (ask) h += '<div class="fask"><b>' + (busy === 1 ? 'A chat is' : busy + ' chats are') + ' still working.</b> Moving stops ' + (busy === 1 ? 'it' : 'them') + '; every chat stays saved in Chats.'
    + '<div class="fbt"><button data-act="fno">Cancel</button><button class="go" data-act="fyes">' + (S.fAsk === 'pick' ? 'Choose a folder' : 'Move to ' + esc(ask.name)) + '</button></div></div>';
  h += '<div class="lb2">Switch to</div>' + (!F ? '<div class="fnone">Looking for your folders…</div>' : list.length ? list.map((f, i) => folderRowHtml(f, i, false)).join('') : '<div class="fnone">No other folders yet: choose one below</div>');
  return h + '<div class="sep"></div><div class="act" role="menuitem" tabindex="0" data-act="fchoose"><span class="ic">' + FOLDER_IC + '</span><span>Choose a folder…</span><kbd>⌘O</kbd></div>'
    + '<div class="act" role="menuitem" tabindex="0" data-act="reveal"><span class="ic">' + FINDER_IC + '</span><span>Show in Finder</span><span></span></div>'
    + '<div class="ft">A click moves this window there; your chats stay saved · ⌘enter: a new window</div></div>';
}
function loadFolders() {
  if (typeof T === 'undefined' || !T) return;
  fetch('/folders?t=' + T).then((r) => r.json()).then((r) => {
    S.folders = r;
    if (S.fCur >= (r.list?.length ?? 0)) S.fCur = 0;
    if (S.folderMenu) renderDrops();
    if (S.last && put('modes', modesHtml(S.last))) fitModes();
  }).catch(() => {});
}
function openFolderPick(on, from = 'row') {
  S.folderMenu = on; S.fAsk = null;
  if (on) { S.folderFrom = from; S.fCur = 0; S.find = false; S.usageCard = false; S.memCard = false; S.useCard = false; S.subMenu = false; if (S.modeMenu) openModeMenu(false); if (S.modelMenu) openModelMenu(false); if (S.connMenu) openConnMenu(false); renderUsage(S.last); loadFolders(); }
  renderDrops();
  if (S.last && put('modes', modesHtml(S.last))) fitModes();
}
// A row's folder: this window moves there, or (fresh) a new window opens on it and this one stays.
function folderGo(i, fresh) {
  const f = S.folders?.list?.[i]; if (!f) return;
  if (fresh) {
    openFolderPick(false);
    fetch('/open-folder?t=' + T + '&at=' + encodeURIComponent(f.path)).then((r) => r.json()).then((r) => toast(r.ok ? 'Opening ' + r.folder + ' in a new window' : r.why || 'That folder could not be opened')).catch(() => {});
    return;
  }
  if ((S.tabs ?? []).some((t) => t.state === 'work') && S.fAsk !== i) { S.fAsk = i; renderDrops(); return; }
  folderMove('to=' + encodeURIComponent(f.path));
}
function folderChoose() {
  if ((S.tabs ?? []).some((t) => t.state === 'work') && S.fAsk !== 'pick') { if (!S.folderMenu) openFolderPick(true); S.fAsk = 'pick'; renderDrops(); return; }
  folderMove('pick=1');
}
function folderAskYes() { if (S.fAsk === 'pick') folderChoose(); else if (S.fAsk != null) folderGo(S.fAsk, false); }
// The move itself (server.mjs moveTo); the page loads itself again when it is done (ui-line.js 'moved').
function folderMove(q) {
  openFolderPick(false);
  fetch('/move?t=' + T + '&' + q).then((r) => r.json()).then((r) => { if (!r.ok && r.why) toast(r.why); }).catch(() => {});
}
// The picker stands over the folder button, its right edge with the button's (beside the rail's folder button when it
// was opened there), inside the window.
function placeFolderPick() {
  const pop = document.getElementById('fpop'); if (!pop) return;
  const rail = S.folderFrom === 'rail', b = rail ? document.querySelector('#rail [data-act="folder"]') : document.querySelector('.modes .fchip');
  const top = document.getElementById('tb')?.getBoundingClientRect().bottom ?? 44;
  if (!b || !b.offsetParent) { Object.assign(pop.style, { left: 'auto', right: '12px', top: (top + 8) + 'px', bottom: 'auto' }); return; }
  const r = b.getBoundingClientRect();
  if (rail) { Object.assign(pop.style, { right: 'auto', left: Math.max(8, Math.min(r.right + 8, innerWidth - pop.offsetWidth - 8)) + 'px', top: 'auto', bottom: Math.max(8, innerHeight - r.bottom) + 'px' }); return; }
  pop.style.right = 'auto'; pop.style.left = Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8)) + 'px';
  if (r.top - 6 - pop.offsetHeight >= top + 8) { pop.style.top = 'auto'; pop.style.bottom = (innerHeight - r.top + 6) + 'px'; }
  else { pop.style.bottom = 'auto'; pop.style.top = (r.bottom + 6) + 'px'; }
}
// After a move: where the window works now, the folder it left and the way back, over the box until your first message.
function movedHtml() {
  const m = S.moved; if (!m) return '';
  return '<div class="ln fmoved"><span class="dot"></span><span>Now working in <b>' + esc(m.to) + '</b></span><span class="fm2">· your chats in ' + esc(m.from) + ' are saved in Chats</span>'
    + '<span class="r"><button class="lk" data-act="fback">Switch back</button><button class="fx" data-act="fmovedx" title="Hide this line" aria-label="Hide this line">✕</button></span></div>';
}
function modeMenuHtml() {
  const m = S.last?.mode;
  return '<div class="mpop" id="mpop" role="menu"><div class="hd">Permission mode<span>shift+tab cycles</span></div>'
    + MODE_MENU.map(([k, l, d], i) => (k === 'bypass' ? '<div class="sep"></div>' : '') + '<div class="it' + (k === 'bypass' ? ' bypass' : '') + (i === S.modeCur ? ' cur' : '') + '" role="menuitemradio" aria-checked="' + (k === m) + '" data-mode="' + k + '"><span class="n">' + (i + 1) + '</span><span class="l">' + l + '</span><span class="c">' + (k === m ? '✓' : '') + '</span><span class="d">' + d + '</span></div>').join('')
    + '<div class="ft">↑↓ choose · enter or 1–5 pick · esc closes</div></div>';
}
// The pop-up stands over the mode's button, its left edge with the button's, inside the window.
function placeModeMenu() {
  const pop = document.getElementById('mpop'), b = document.querySelector('#pbar .modeb') || document.querySelector('.modeb');
  if (!pop || !b) return;
  const r = b.getBoundingClientRect(), top = document.getElementById('tb')?.getBoundingClientRect().bottom ?? 44;
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  // over its button when it fits under the title bar, else under it
  if (r.top - 6 - pop.offsetHeight >= top + 8) { pop.style.top = 'auto'; pop.style.bottom = (innerHeight - r.top + 6) + 'px'; }
  else { pop.style.bottom = 'auto'; pop.style.top = (r.bottom + 6) + 'px'; }
}
// /model and /connections inside the pop-up: the app's own panel, drawn here instead of in the prompt's place, taller, and ←
// Back (or esc) closes it in the app and shows the menu again.
const MENU_PANELS = { '/model': 'model', '/connections': 'connections' };
function menuPanelOn() { const p = S.last?.panel; return Boolean(S.menuPanel && p && p.kind === S.menuPanel); }
function menuPanelHtml() {
  const p = S.last.panel, title = S.menuPanel === 'connections' ? 'Connections' : 'Every model and its settings';
  return '<div class="mpop mpanel" id="mdrop" role="dialog" aria-label="' + title + '"><div class="hd"><button class="mback" data-mback="1">← Back</button>' + title + '<span>esc goes back</span></div>'
    + '<div class="mpbody">' + (p.board ? boardHtml(p.board) : panelHtml(p.rows)) + '</div></div>';
}
function menuBack() { if (menuPanelOn()) keys('\x1b'); S.menuPanel = null; S.menuPanelSeen = false; renderDrops(); }
// The model button's menu, one quick switcher: the set-ups saved on this Mac first (settings.json remotes, each { id,
// word, name, where, on } and, when known, { st, ms, ctx }: a pick runs /remote <word>), then this Mac's own models
// (model-menu.mjs menuLocal: a pick runs /model <id>; one not here has Get, which runs /model <id> too and the app
// says how to get it). Typing filters (S.modelQ, no field to focus: the keys come here as the menu's other keys do),
// ↑↓ and enter pick, ←→ change the effort, esc clears then closes.
const MM_ICON = {
  srv: '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="4.5" rx="1"/><rect x="2.5" y="9" width="11" height="4.5" rx="1"/><path d="M5 4.75h.01M5 11.25h.01"/></svg>',
  cloud: '<svg viewBox="0 0 16 16"><path d="M4.5 12.5h7.2a3 3 0 0 0 .4-6 4 4 0 0 0-7.7-1A3.5 3.5 0 0 0 4.5 12.5Z"/></svg>',
  mac: '<svg viewBox="0 0 16 16"><rect x="1.5" y="3" width="13" height="8" rx="1.5"/><path d="M6 13.5h4M8 11v2.5"/></svg>',
};
const MM_TICK = '<svg class="mk" viewBox="0 0 16 16" aria-label="in use"><path d="M3.5 8.5l3 3 6-7"/></svg>';
// The menu, redesigned: its top is the title-bar button opened up, in the button's order (the model in use with how it
// is doing, its effort, its context); under it the list to switch: hearth's models; then the key and the links.
MM_ICON.hearth = '<svg viewBox="0 0 16 16"><path d="M8 1.8c.5 2.3 3.8 3.7 3.8 7.1a3.8 3.8 0 0 1-7.6 0c0-1.6.8-2.7 1.7-3.5.1 1.3.7 2.1 1.5 2.4-.4-2.4.2-4.3.6-6Z"/></svg>';
const mmHere = (m) => /^this Mac\b/i.test(String(m?.where ?? ''));
// A model's name as the window says it
const mmPretty = (n) => shownModel(n);
// One name for the model in use, the same as the button's ("hearth 4.0", not "hearth" in the list and "hearth 4.0" on top)
const mmName = (m) => mmPretty(m.on && S.last?.served?.model ? S.last.served.model : m.name);
const mmIcon = (m) => (mmHere(m) ? MM_ICON.mac : m.id === 'hearth' ? MM_ICON.hearth : MM_ICON.srv);
// Where it runs, in a few words: hearth · the server that answered · a server's own address
function mmPlace(m) {
  if (mmHere(m)) return 'This Mac';
  if (m.id === 'hearth') return m.on && S.last?.served?.door ? 'hearth · ' + serverName(S.last.served.door) : m.where;
  return m.where;
}
function menuRows() {
  const q = String(S.modelQ ?? '').toLowerCase().trim();
  const hit = (m) => !q || [m.name, mmPretty(m.name), m.where, m.id].some((x) => String(x ?? '').toLowerCase().includes(q));
  // the rows in the order they are drawn (↑↓ and enter walk this list)
  return (S.last?.models ?? []).map((m) => ({ ...m, side: 'api' })).filter(hit);
}
function modelMenuHtml() {
  if (menuPanelOn()) { S.menuPanelSeen = true; return menuPanelHtml(); }
  // Its panel closed in the app (a model picked, or esc there): the pop-up closes with it.
  if (S.menuPanel && S.menuPanelSeen) { S.menuPanel = null; S.menuPanelSeen = false; setTimeout(() => openModelMenu(false)); }
  const efs = S.last?.efforts ?? [], lv = S.effortNow ?? S.last?.effortLevel ?? null, q = S.modelQ ?? '', rows = menuRows();
  return panesHtml(efs, lv, q, rows);
}
