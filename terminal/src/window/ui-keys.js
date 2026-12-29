// Another window on this folder: a new chat, or a saved one, each its own hearth code, while this one keeps going
// (server.mjs /new-window).
// ---- the conversations in this window ------------------------------------------ The server says every conversation
// in short (title, state, since when) with each change, and which one is shown.
S.tabs = []; S.tabActive = null;
// Whether this page is in front, for the server's "done and not looked at" (server.mjs doneOf).
addEventListener('focus', () => send({ t: 'focus', on: true }));
addEventListener('blur', () => send({ t: 'focus', on: false }));
let badgeWas = 0;
function gotTabs(m) {
  if (Array.isArray(m.tabs)) S.tabs = m.tabs;
  if (m.active != null) S.tabActive = m.active;
  renderTabs();
  // The Dock: a badge with how many wait on you, and a bounce when one more starts to (the window's own permissions).
  // (a question counts while it waits)
  const n = S.tabs.filter((t) => t.state === 'asks' || (t.alert && !t.seen)).length;
  // the tab shown has just stopped by itself (the app crashed): say so
  const shown = S.tabs.find((t) => t.id === S.tabActive);
  if (shown?.state === 'gone' && S.goneSaid !== shown.id) { S.goneSaid = shown.id; toast(shown.why); }
  try {
    const w = window.__TAURI__?.window?.getCurrentWindow?.();
    if (w && n !== badgeWas) { w.setBadgeCount?.(n || undefined); if (n > badgeWas && !document.hasFocus()) w.requestUserAttention?.(2); }
  } catch {}
  badgeWas = n;
}
const tabWait = (t) => { const s = Math.max(0, Math.round((Date.now() - (t.since || Date.now())) / 1000)); return s < 60 ? '' : s < 3600 ? Math.round(s / 60) + ' min' : Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min'; };
// What a tab's colour means, on hover: why it stopped, that it waits on you (and how long), or that it is done.
const tabWhy = (t) => t.alert === 'needs' || t.state === 'asks' ? ' · waiting for your answer' + (tabWait(t) ? ' ' + tabWait(t) : '')
  : t.alert ? ' · ' + (t.why || (t.alert === 'error' ? 'stopped' : 'done')) + (t.seen ? '' : ' (not looked at yet)') : '';
// A sleeping tab (server.mjs sleepRun): its app ended to give its memory back; zz on it, a click wakes it.
function tabHtml(t, i) {
  return '<button class="ctab ' + esc(t.state) + (t.alert ? ' al-' + esc(t.alert) + (t.seen ? '' : ' flash') : '') + (t.id === S.tabActive ? ' on' : '') + '" data-tab="' + t.id + '" title="' + esc(t.title) + (t.asleep ? ' · asleep: its app ended to free memory; a click wakes it' : tabWhy(t)) + ' (⌘' + (i + 1) + ' · drag to move)"><span class="d ' + esc(t.state) + '"></span><span class="t">' + esc(t.title) + '</span>'
    + (t.asleep ? '<span class="zz">zz</span>' : i < 9 ? '<span class="k">⌘' + (i + 1) + '</span>' : '') + (S.tabs.length > 1 || t.state === 'gone' ? '<span class="x" data-tabclose="' + t.id + '" title="' + (t.state === 'gone' ? 'Close this tab' : 'Close (⌘W): it saves first') + '">×</span>' : '') + '</button>';
}
// Only a tab that changed is drawn again; a new order, a tab more or less draws it all.
function renderTabs() {
  const el = document.getElementById('ctabs');
  if (!el) return;
  // a tab being moved, or gliding into its place: the strip is drawn again once it lands (tabDragEnd), with what came meanwhile
  if (tabDrag?.on) { tabDrag.later = true; return; }
  const want = S.tabs.map(tabHtml);
  const kids = [...el.querySelectorAll('.ctab')];
  if (kids.length === want.length && el.querySelector('.add') && kids.every((k, i) => Number(k.dataset.tab) === S.tabs[i].id && k.style.transform === '')) {
    kids.forEach((k, i) => { if (k.__h === want[i]) return; const tpl = document.createElement('template'); tpl.innerHTML = want[i]; const n = tpl.content.firstElementChild; n.__h = want[i]; k.replaceWith(n); });
    return;
  }
  el.innerHTML = want.join('') + '<button class="add" data-act="newtab" title="Another conversation in this window (⌘T)">+</button>';
  el.querySelectorAll('.ctab').forEach((k, i) => { k.__h = want[i]; });
}
// The question's head says how long it has waited, from the shown tab's own clock.
const askWaited = () => { const t = S.tabs.find((x) => x.id === S.tabActive); return t && t.state === 'asks' && tabWait(t) ? 'waiting ' + tabWait(t) : ''; };
setInterval(() => { if (S.tabs.some((t) => t.state === 'asks')) renderTabs(); }, 30000);
// a sleeping tab's tint is its own: its words fainter
function newTab(resume) { S.find = false; S.side = false; renderSide(); send({ t: 'tab', op: 'new', ...(resume ? { resume } : {}) }); }
function goTab(id) { if (id != null && id !== S.tabActive) send({ t: 'tab', op: 'go', id }); }
function closeTab(id) { send({ t: 'tab', op: 'close', id }); }
// ---- moving a tab --------- As a browser's tabs move: a press that moves TAB_PICK px picks the tab up (a press that
// does not stays a click); it follows the pointer along the strip, held inside it; the others slide aside as its middle
// passes theirs; near an edge of a strip wider than the window it scrolls; let go, it glides into its place and is
// shown; esc puts it back. Then the server is told (server.mjs moveRun), which keeps the order for ⌘1–⌘8, a reload and
// every page of the window. ⌃⇧PageUp / ⌃⇧PageDown move the tab shown one place (as in Chrome and Firefox).
const TAB_PICK = 4;
let tabDrag = null;
function tabMoveTo(id, to) {
  const at = S.tabs.findIndex((t) => t.id === id);
  if (at < 0 || to === at || to < 0 || to >= S.tabs.length) return;
  const [t] = S.tabs.splice(at, 1); S.tabs.splice(to, 0, t);
  send({ t: 'tab', op: 'move', id, to });
  renderTabs();
}
function tabDragBegin(d) {
  const strip = document.getElementById('ctabs');
  const tabs = [...strip.querySelectorAll('.ctab')];
  const from = tabs.indexOf(d.el);
  if (from < 0) return false;
  // where each tab sits in the strip's own content (so a scroll on the way moves nothing it measured)
  const s0 = strip.getBoundingClientRect().left - strip.scrollLeft;
  const box = tabs.map((t) => { const r = t.getBoundingClientRect(); return { l: r.left - s0, r: r.right - s0 }; });
  const gap = tabs.length > 1 ? box[1].l - box[0].r : 2;
  Object.assign(d, { on: true, strip, tabs, from, to: from, box, w: box[from].r - box[from].l + gap, scroll0: strip.scrollLeft, min: box[0].l - box[from].l, max: box.at(-1).r - box[from].r });
  strip.classList.add('dragging'); d.el.classList.add('lift');
  try { d.el.setPointerCapture(d.pid); } catch {}
  // near an edge of a strip that scrolls: it scrolls while held there
  const tick = () => {
    if (tabDrag !== d || !d.on || d.landing) return;
    const r = strip.getBoundingClientRect(), edge = 28;
    const v = d.px < r.left + edge ? -Math.ceil((r.left + edge - d.px) / 4) : d.px > r.right - edge ? Math.ceil((d.px - r.right + edge) / 4) : 0;
    if (v && strip.scrollWidth > strip.clientWidth) { const was = strip.scrollLeft; strip.scrollLeft += v; if (strip.scrollLeft !== was) tabDragPlace(d); }
    d.raf = requestAnimationFrame(tick);
  };
  d.raf = requestAnimationFrame(tick);
  return true;
}
function tabDragPlace(d) {
  const x = Math.max(d.min, Math.min(d.max, d.px - d.x0 + d.strip.scrollLeft - d.scroll0));
  d.el.style.transform = 'translateX(' + x + 'px)';
  // its leading edge against the others' middles where they stood: each one it half covers is one place passed (so held
  // at either end of the strip it always takes the end place, whatever the tabs' widths)
  const lead = { l: d.box[d.from].l + x, r: d.box[d.from].r + x };
  let to = d.from;
  d.box.forEach((b, i) => { const m = (b.l + b.r) / 2; if (i > d.from && lead.r > m) to++; else if (i < d.from && lead.l < m) to--; });
  d.to = to;
  d.tabs.forEach((t, i) => { if (i === d.from) return; const sh = d.from < i && i <= to ? -d.w : to <= i && i < d.from ? d.w : 0; t.style.transform = sh ? 'translateX(' + sh + 'px)' : ''; });
  // each tab's ⌘ number is the one it will have where it now stands
  const place = (i) => (i === d.from ? to : d.from < i && i <= to ? i - 1 : to <= i && i < d.from ? i + 1 : i);
  d.tabs.forEach((t, i) => { const k = t.querySelector('.k'); if (k) k.textContent = place(i) < 9 ? '⌘' + (place(i) + 1) : ''; });
}
function tabDragEnd(cancel) {
  const d = tabDrag;
  if (!d) return;
  if (!d.on) { tabDrag = null; return; } // never picked up: a click, which the click handler does
  if (d.landing) return;
  d.landing = true;
  cancelAnimationFrame(d.raf);
  S.tabDropped = Date.now(); // the click this release makes is no click
  const to = cancel ? d.from : d.to;
  // its place: the end it lands on lines up with the tab whose place it takes
  const x = to === d.from ? 0 : to > d.from ? d.box[to].r - d.box[d.from].r : d.box[to].l - d.box[d.from].l;
  if (cancel) d.tabs.forEach((t) => { if (t !== d.el) t.style.transform = ''; });
  d.el.classList.add('settle');
  d.el.style.transform = 'translateX(' + x + 'px)';
  setTimeout(() => {
    d.strip.classList.remove('dragging');
    tabDrag = null;
    const id = d.id;
    if (to !== d.from) tabMoveTo(id, to); else renderTabs();
    if (!cancel) goTab(id);
  }, STILL.matches ? 0 : 190);
}
document.getElementById('ctabs').addEventListener('pointerdown', (e) => {
  const el = e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.target.closest('.ctab');
  if (!el || tabDrag || e.target.closest('[data-tabclose]') || S.tabs.length < 2) return;
  tabDrag = { el, id: Number(el.dataset.tab), pid: e.pointerId, x0: e.clientX, px: e.clientX, on: false };
});
addEventListener('pointermove', (e) => {
  const d = tabDrag;
  if (!d || e.pointerId !== d.pid || d.landing) return;
  d.px = e.clientX;
  if (!d.on) { if (Math.abs(d.px - d.x0) < TAB_PICK || !tabDragBegin(d)) return; }
  e.preventDefault();
  tabDragPlace(d);
});
addEventListener('pointerup', (e) => { if (tabDrag && e.pointerId === tabDrag.pid) tabDragEnd(false); });
addEventListener('pointercancel', (e) => { if (tabDrag && e.pointerId === tabDrag.pid) tabDragEnd(true); });
addEventListener('blur', () => { if (tabDrag) tabDragEnd(true); });
// a middle click closes a tab, and a double click on the strip's empty end opens another, as a browser's tabs do
document.getElementById('ctabs').addEventListener('auxclick', (e) => {
  const tg = e.button === 1 && e.target.closest('[data-tab]');
  if (tg && (S.tabs.length > 1 || S.tabs.find((t) => t.id === Number(tg.dataset.tab))?.state === 'gone')) { e.preventDefault(); closeTab(Number(tg.dataset.tab)); }
});
document.getElementById('ctabs').addEventListener('dblclick', (e) => { if (e.target.id === 'ctabs') newTab(); });
function newWindow(id) {
  S.find = false; S.side = false; S.folderMenu = false; S.q = ''; renderSide();
  fetch('/new-window?t=' + T + (id ? '&resume=' + encodeURIComponent(id) : '')).then((r) => r.json())
    .then((r) => toast(r.ok ? (id ? 'Opening that conversation in a new window' : 'Opening a new chat in a new window') : 'A new window could not open'))
    .catch(() => toast('A new window could not open'));
}

// ---- keys and clicks ----------------------------------------------------------------------------------
const ARROW = { ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D' };
function keyBytes(e) {
  const mod = (e.shiftKey ? 1 : 0) + (e.altKey ? 2 : 0) + (e.ctrlKey ? 4 : 0);
  if (ARROW[e.key]) { if (e.altKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return e.key === 'ArrowLeft' ? '\x1bb' : '\x1bf'; return mod ? '\x1b[1;' + (mod + 1) + ARROW[e.key] : '\x1b[' + ARROW[e.key]; }
  switch (e.key) {
    case 'Enter': return e.shiftKey || e.altKey ? '\\\r' : '\r';
    case 'Backspace': return e.altKey ? '\x1b\x7f' : '\x7f';
    case 'Delete': return '\x1b[3~';
    case 'Tab': return e.shiftKey ? '\x1b[Z' : '\t';
    case 'Escape': return '\x1b';
    case 'Home': return '\x1b[H'; case 'End': return '\x1b[F';
    case 'PageUp': return '\x1b[5~'; case 'PageDown': return '\x1b[6~';
  }
  if (e.ctrlKey && !e.metaKey && e.key.length === 1) { const c = e.key.toLowerCase().charCodeAt(0); if (c >= 97 && c <= 122) return String.fromCharCode(c - 96); if (e.key === ' ') return '\x00'; }
  if (e.altKey && !e.metaKey && e.code?.startsWith('Key')) return '\x1b' + e.code.slice(3).toLowerCase();
  if (!e.metaKey && !e.ctrlKey && e.key.length === 1) return e.key;
  return null;
}
addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  // The workbench's own (workbench.js): a key typed in its editor, its terminal, a box of its panes or its palette is
  // that part's, never the app's.
  if (window.WB?.owns(e)) return;
  // ⌘K's palette has the keys while it is open (places.js)
  if (window.palKey?.(e)) return;
  // a tab being moved: esc puts it back where it was
  if (tabDrag?.on) { if (e.key === 'Escape') { e.preventDefault(); tabDragEnd(true); } return; }
  const fo = document.activeElement;
  // the title bar's one button, from the keyboard: Enter or space opens its menu
  // (only while it is shut: open, the menu's own keys have them, enter picks the row the cursor is on)
  if ((e.key === 'Enter' || e.key === ' ') && fo?.id === 'mbtn' && !e.metaKey && !S.modelMenu) { e.preventDefault(); openModelMenu(true); return; }
  // the memory box beside it: Enter or space opens and closes its card
  if ((e.key === 'Enter' || e.key === ' ') && fo?.id === 'memb' && !e.metaKey) { e.preventDefault(); openMemCard(!S.memCard); return; }
  if (S.take && e.key === 'Escape') { e.preventDefault(); S.take = null; renderDrops(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && !e.metaKey && (fo?.dataset?.resume)) { e.preventDefault(); fo.click(); return; } // a chat on home, picked by its keys too
  // /connections' key field: Enter checks and saves the key, Escape goes back to the board.
  if (fo?.id === 'ckey') {
    if (e.key === 'Enter') { e.preventDefault(); const v = fo.value.trim(); if (v) { send({ t: 'act', do: 'conn-key', key: v }); fo.value = ''; } return; }
    if (e.key === 'Escape') { e.preventDefault(); send({ t: 'act', do: 'conn-key-cancel' }); return; }
  }
  // a question's text box: Enter sends your words whole; ↑ ↓ and Tab hand them to the app first, then go back to the
  // box's own keys; Esc stops, as on the card
  if (fo?.matches?.('input.ain')) {
    const p = S.last?.perm, at = Number(fo.dataset.ain);
    if (e.key === 'Enter' && !e.isComposing && !e.shiftKey && !e.metaKey) { e.preventDefault(); askSend(p, at, fo.value); return; }
    if (e.key === 'Escape') { e.preventDefault(); fo.blur(); pressAll(['\x1b']); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Tab') { e.preventDefault(); askHand(p, at, fo.value); fo.blur(); keys(e.key === 'Tab' ? (e.shiftKey ? '\x1b[Z' : '\t') : e.key === 'ArrowUp' ? '\x1b[A' : '\x1b[B'); return; }
    return;
  }
  // a card picked with the keyboard opens with Enter or space, as a click does
  if ((e.key === 'Enter' || e.key === ' ') && !e.metaKey && fo?.dataset?.ccard) { e.preventDefault(); send({ t: 'act', do: 'conn-card', id: fo.dataset.ccard, open: true }); return; }
  const inField = document.activeElement?.tagName === 'INPUT';
  if (e.metaKey && e.key.toLowerCase() === 'b') { e.preventDefault(); window.railFold?.(); return; }
  if (e.metaKey && e.key.toLowerCase() === 'n') { e.preventDefault(); newWindow(); return; }
  if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === 't') { e.preventDefault(); newTab(); return; }
  if (e.ctrlKey && e.shiftKey && !e.metaKey && (e.key === 'PageUp' || e.key === 'PageDown')) { e.preventDefault(); const at = S.tabs.findIndex((t) => t.id === S.tabActive); if (at >= 0) tabMoveTo(S.tabActive, at + (e.key === 'PageUp' ? -1 : 1)); return; }
  if (e.metaKey && !e.shiftKey && /^[1-9]$/.test(e.key) && S.tabs[Number(e.key) - 1]) { e.preventDefault(); goTab(S.tabs[Number(e.key) - 1].id); window.placeGo?.('chat'); return; }
  if (e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'w' && (S.tabs.length > 1 || S.tabs.find((t) => t.id === S.tabActive)?.state === 'gone')) { e.preventDefault(); closeTab(S.tabActive); return; }
  if (e.metaKey && e.key.toLowerCase() === 'k') { e.preventDefault(); S.folderMenu = false; renderDrops(); window.palToggle?.(); return; }
  if (e.key === 'Escape' && closePicFull()) { e.preventDefault(); return; }
  // The panel inside the pop-up: esc goes back to the menu; every other key goes to the app's panel as it would below.
  if (S.modelMenu && S.menuPanel && !e.metaKey) {
    if (e.key === 'Escape') { e.preventDefault(); menuBack(); return; }
  } else if (S.modelMenu && !e.metaKey) {
    const ms = menuRows(), n = Math.max(1, ms.length);
    if (e.key === 'Escape' && S.ctxView) { e.preventDefault(); S.ctxView = false; renderDrops(); return; }
    if (e.key === 'Escape' && S.mForget) { e.preventDefault(); S.mForget = null; renderDrops(); return; }
    if (e.key === 'Escape' && S.sizeAsk) { e.preventDefault(); S.sizeAsk = null; renderDrops(); return; }
    if (e.key === 'Enter' && S.sizeAsk) { e.preventDefault(); return; }
    if (e.key === 'Enter' && S.mForget) { e.preventDefault(); return; }
    if (e.key === 'Escape') { e.preventDefault(); if (S.modelQ) { S.modelQ = ''; S.modelCur = Math.max(0, menuRows().findIndex((m) => m.on)); renderDrops(); } else openModelMenu(false); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); stepEffort(e.key === 'ArrowLeft' ? -1 : 1); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.modelCur = (S.modelCur + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; renderDrops(); return; }
    if (e.key === 'Enter') { e.preventDefault(); pickRow(ms[S.modelCur]); return; }
    // typing filters: a letter, a digit or a sign adds to it (a space once something is typed), backspace takes one off
    if (e.key === 'Backspace') { e.preventDefault(); S.modelQ = String(S.modelQ ?? '').slice(0, -1); S.modelCur = 0; renderDrops(); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && (e.key !== ' ' || S.modelQ)) { e.preventDefault(); S.modelQ = String(S.modelQ ?? '') + e.key; S.modelCur = 0; renderDrops(); return; }
    if (e.key === 'Tab' || e.key === 'Shift') { e.preventDefault(); return; }
    openModelMenu(false);
  }
  if (S.connMenu && e.key === 'Escape') { e.preventDefault(); openConnMenu(false); return; }
  if (S.useCard && e.key === 'Escape') { e.preventDefault(); openUseCard(false); return; }
  if (S.subMenu && !e.metaKey) {
    const menu = subMenuOf(S.last), n = menu.length;
    if (e.key === 'Escape') { e.preventDefault(); openSubMenu(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.subCur = (S.subCur + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; renderDrops(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickSubAt(menu[S.subCur]?.[0]); return; }
    if (/^[1-9]$/.test(e.key) && Number(e.key) <= n && !e.ctrlKey && !e.altKey) { e.preventDefault(); pickSubAt(menu[Number(e.key) - 1][0]); return; }
    openSubMenu(false);
  }
  // The folder picker (folderPickHtml): ↑↓ choose, enter moves the window there, ⌘enter opens it in a new window, esc
  // closes (or takes back its question). ⌘O asks the Mac's own dialog for any other folder.
  if (S.folderMenu) {
    const n = S.folders?.list?.length ?? 0;
    if (e.key === 'Escape') { e.preventDefault(); if (S.fAsk != null) { S.fAsk = null; renderDrops(); } else openFolderPick(false); return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.metaKey) { e.preventDefault(); if (n) { S.fCur = (S.fCur + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; renderDrops(); } return; }
    if (e.key === 'Enter') { e.preventDefault(); if (S.fAsk != null && !e.metaKey) folderAskYes(); else if (n) folderGo(S.fCur, e.metaKey); return; }
  }
  if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') { e.preventDefault(); folderChoose(); return; }
  if (S.modeMenu && !e.metaKey) {
    const n = MODE_MENU.length;
    if (e.key === 'Escape') { e.preventDefault(); openModeMenu(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.modeCur = (S.modeCur + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; renderDrops(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickMode(MODE_MENU[S.modeCur]?.[0]); return; }
    if (/^[1-5]$/.test(e.key) && !e.ctrlKey && !e.altKey) { e.preventDefault(); pickMode(MODE_MENU[Number(e.key) - 1][0]); return; }
    openModeMenu(false); // any other key closes it and goes on to the app (shift+tab cycles there)
  }
  if (S.memCard && !e.metaKey && mxKey(e.key)) { e.preventDefault(); return; }
  if (e.key === 'Escape' && S.memCard) { e.preventDefault(); openMemCard(false); return; }
  if (e.key === 'Escape' && (S.find || S.folderMenu || S.side || S.usageCard)) { e.preventDefault(); S.find = false; S.folderMenu = false; S.side = false; S.usageCard = false; S.q = ''; renderUsage(S.last); renderDrops(); renderSide(); return; }
  // In the search drop-down and the side bar, keys work the page's own way: Tab moves between the rows, Enter (or
  // space) opens the one you are on, and Enter in the box opens the first match. Everywhere else Tab still goes to the
  // app (shift-Tab picks the mode).
  const here = document.activeElement, panel = here?.closest?.('.side, .drop');
  if (panel && e.metaKey && e.key === 'Enter') {
    const row = inField ? panel.querySelector('[data-resume]') : here.closest('[data-resume]');
    if (row) { e.preventDefault(); newWindow(row.dataset.resume); return; }
  }

  if (panel && !e.metaKey && (e.key === 'Enter' || (e.key === ' ' && !inField))) {
    const row = inField ? panel.querySelector('[role="button"]') : here.matches('[role="button"]') ? here : null;
    if (row) { e.preventDefault(); row.click(); return; }
  }
  if (inField || panel) return;
  // the field's keys while the chat is the app's; while a board (/loop, /agents), a panel or a question has it, keys go as keys
  if (document.activeElement?.id === 'ptext' && !S.last?.full && !S.last?.panel && !S.last?.perm) { ptKey(e, S.last); return; }
  // a letter typed with nothing in focus while a question waits goes into its text box (numbers and space stay the box's keys)
  if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.length === 1 && !/[0-9 ]/.test(e.key) && S.last?.perm?.box && (!window.PL || PL.view === 'chat')) { const el = document.querySelector('input.ain'); if (el) { el.focus(); return; } }
  // a letter typed with nothing in focus goes into the box (the field takes it once it has the focus)
  if (!e.metaKey && !e.ctrlKey && e.key.length === 1 && ptField() && (!window.PL || PL.view === 'chat') && !S.last?.perm && !(S.last?.panel) && !S.last?.full) { ptField().focus(); return; }
  // a place other than the chat in front (Agents, Review, Git, a page): the keys are not the conversation's; esc goes back
  // (on the Loops page first one step back on the page itself, loops.js)
  if (window.PL && PL.view !== 'chat') { if (e.key === 'Escape' && !e.metaKey) { e.preventDefault(); if (!(PL.view === 'loops' && window.LP.back())) window.placeGo('chat'); } return; }
  if (e.metaKey) return; // ⌘C copies, ⌘V pastes (the paste event), ⌘Q quits: the Mac's own
  const b = keyBytes(e);
  if (b != null) { e.preventDefault(); keys(b); }
});
// A question's text box: what you type stays on this page until it goes whole (askSend), or is handed to the app as you
// leave the box (askHand), so a pick after it takes it as a note. Going into it puts the box on that row.
document.addEventListener('input', (e) => { if (e.target?.matches?.('input.ain') && S.last?.perm) ASK_DRAFT[askDraftKey(S.last.perm, Number(e.target.dataset.ain))] = e.target.value; });
document.addEventListener('focusin', (e) => {
  const el = e.target; if (!el?.matches?.('input.ain')) return;
  const p = S.last?.perm, t = p?.box?.tabs[Number(el.dataset.ain)], row = t ? t.options.findIndex((o) => o.type) : -1;
  if (row >= 0 && t.selected !== row) send({ t: 'act', do: 'pick', id: p.id ?? null, at: Number(el.dataset.ain), row });
});
function askSend(p, at, text) { if (!p) return; send({ t: 'act', do: 'pick', id: p.id ?? null, at, text: String(text ?? '') }); }
function askHand(p, at, text) { if (!p || typeof ASK_DRAFT[askDraftKey(p, at)] !== 'string') return; send({ t: 'act', do: 'pick', id: p.id ?? null, at, words: String(text ?? '') }); }
addEventListener('paste', (e) => {
  if (document.activeElement?.id === 'ptext') { if (pastedPicture(e.clipboardData)) { e.preventDefault(); sendPrompt('\x16'); } return; }
  if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA' || window.WB?.owns(e)) return;
  if (window.PL && PL.view !== 'chat') return;
  // A picture on the clipboard (a screenshot copied with ctrl+shift+⌘4, a picture copied in Finder or a browser) goes as
  // ctrl+v, the app's own key for it (app-keys.mjs attachClipboard): the app reads the Mac's clipboard and attaches it
  // as [Image #n], its card over the box. Before, ⌘V of a screenshot did nothing in the window.
  if (pastedPicture(e.clipboardData)) { e.preventDefault(); keys('\x16'); return; }
  const text = e.clipboardData?.getData('text/plain');
  if (text) { e.preventDefault(); send({ t: 'paste', text }); }
});
function pastedPicture(cd) {
  if (!cd) return false;
  for (const it of cd.items ?? []) if (it.kind === 'file' && /^image\//.test(it.type)) return true;
  return [...(cd.types ?? [])].some((t) => /^image\//.test(t)) && !cd.getData('text/plain');
}
// Files dragged onto the window (a screenshot, say): the window (main.rs) hands their paths here, and they go to the
// app as Terminal types a drop (server.mjs dropText), so each becomes [Image #n] with its card over the box.
window.agenticDropped = (paths) => {
  if (!Array.isArray(paths) || !paths.length) return;
  if (!S.last) return toast('hearth code is still starting');
  window.placeGo?.('chat');
  send({ t: 'drop', paths });
};
document.addEventListener('input', (e) => {
  // Both keep the box's caret where it was (keepField).
  if (e.target.id === 'sq') { S.q = e.target.value; renderSide(); }
});
// The live part is drawn again as the reply streams, up to 30 times a second, so a row pressed there is mostly gone by
// the release and the click lands on the part around it: 0 of 8 clicks at a person's speed opened or closed the
// THINKING box while it streamed. Its toggles act on the press, while the row is there.
const LIVE_TOGGLES = '#live [data-think], #live [data-live], #live [data-row]';
function liveToggle(el) {
  if (el.dataset.think) { thinkOpen = !thinkOpen; try { localStorage.setItem('think-open', thinkOpen ? '1' : '0'); } catch {} }
  else if (el.dataset.live) { const k = el.dataset.live; if (liveOpen.size > 40) liveOpen.clear(); liveOpen.set(k, !(liveOpen.get(k) ?? k.endsWith(':now'))); }
  else { const k = el.dataset.row; openRows.has(k) ? openRows.delete(k) : openRows.add(k); rowsVer++; }
  render();
}
document.addEventListener('mousemove', (e) => {
  const g = e.target.closest?.('#mdrop .cvg');
  document.querySelectorAll('#mdrop .cvg').forEach((el) => { if (el !== g) { el.querySelector('.tip').hidden = true; el.querySelector('.xh')?.setAttribute('visibility', 'hidden'); } });
  if (!g) return;
  const pts = g.dataset.pts.split(',').map(Number), asks = new Set(g.dataset.asks.split(',').filter(Boolean).map(Number)), svg = g.querySelector('svg'), r = svg.getBoundingClientRect();
  const i = Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX - r.left) / r.width) * (pts.length - 1)))), px = 1 + (i / (pts.length - 1)) * (r.width - 6);
  const xh = g.querySelector('.xh'); xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.setAttribute('visibility', 'visible');
  const tip = g.querySelector('.tip'); tip.hidden = false; tip.textContent = 'Step ' + (i + 1) + ' · ' + kTok(pts[i]) + (asks.has(i) ? ' · after your message' : '');
  tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, px - tip.offsetWidth / 2)) + 'px';
});
document.addEventListener('pointerdown', (e) => { const el = e.button === 0 && e.target.closest?.(LIVE_TOGGLES); if (el) liveToggle(el); });
document.addEventListener('click', (e) => {
  const t = e.target;
  // Opened on its own (ALONE): every button but Copy says how to start the app; none of them has an app to reach.
  if (S.alone && !t.closest('[data-act="copycmd"]')) { if (t.closest('button, [data-act], [data-run]')) toast('Opened on its own: type coding in Terminal to start hearth code'); return; }
  if (S.memCard && mxClick(t)) return;
  { const fx = t.closest('#mdrop [data-mforget]'); if (fx) { const m = menuRows()[+fx.dataset.mforget]; if (m && !m.on && m.side !== 'mac') { S.mForget = { id: m.id, side: m.side }; S.modelCur = +fx.dataset.mforget; renderDrops(); } return; } }
  // Two panes: a click on a row shows it on the right; Use (or Enter) switches to it
  if (S.last?.ctxParts && t.closest('#mdrop.panes .pr .cm, #mdrop.panes .pr .cvopen')) { S.ctxView = true; renderDrops(); return; }
  if (t.closest('#mdrop [data-ctxback]')) { S.ctxView = false; renderDrops(); return; }
  { const z = t.closest('#mdrop [data-ctxsize]'); if (z) { if (!z.disabled) pickSize(Number(z.dataset.ctxsize)); return; } }
  if (t.closest('#mdrop [data-szno]')) { S.sizeAsk = null; renderDrops(); return; }
  { const z = t.closest('#mdrop [data-szyes]'); if (z) { const n = Number(z.dataset.szyes); S.sizeAsk = null; S.sizeNow = n; S.sizeAt = Date.now(); send({ t: 'act', do: 'ctx-set', n }); renderDrops(); return; } }
  { const row = !S.mForget && t.closest('#mdrop.panes .it[data-i]'); if (row) { S.ctxView = false; if (+row.dataset.i !== S.modelCur) { S.modelCur = +row.dataset.i; renderDrops(); } return; } }
  if (t.closest('#mdrop [data-mforget-no]')) { S.mForget = null; renderDrops(); return; }
  { const fy = t.closest('#mdrop [data-mforget-yes]'); if (fy && S.mForget) { const m = menuRows().find((x) => x.id === S.mForget.id && x.side === S.mForget.side); S.mForget = null; if (m) { send({ t: 'act', do: 'model-forget', id: m.id, side: m.side }); } renderDrops(); return; } }
  // the mode's pop-up closes on a click anywhere outside it (its own button toggles it)
  if (S.modeMenu && !t.closest('#mpop') && !t.closest('[data-act="modes"]')) openModeMenu(false);
  if (S.subMenu && !t.closest('#spop') && !t.closest('[data-act="subat"]')) openSubMenu(false);
  { const sa = S.subMenu && t.closest('#spop [data-subat]'); if (sa) { pickSubAt(Number(sa.dataset.subat)); return; } }
  if (S.useCard && !t.closest('#upop') && !t.closest('[data-act="usechip"]')) openUseCard(false);
  { const go = S.useCard && t.closest('#upop [data-run]'); if (go) { openUseCard(false); run(go.dataset.run); return; } }
  if (S.connMenu && !t.closest('#cpop') && !t.closest('[data-act="conn"]')) openConnMenu(false);
  { const cn = t.closest('#cpop [data-conn]'); if (cn) { const k = cn.dataset.conn; send({ t: 'act', do: 'conn', key: k, on: !S.last?.conn?.[k] }); return; } }
  if (S.modelMenu && !t.closest('#mdrop')) openModelMenu(false);
  const mget = t.closest('#mdrop [data-get]'); if (mget) { openModelMenu(false); run('/model ' + mget.dataset.get + ' get'); return; }
  const mdl = t.closest('[data-model]'); if (mdl) { pickModel(mdl.dataset.model); return; }
  const eff = t.closest('[data-effort]'); if (eff) { pickEffort(eff.dataset.effort); return; }
  if (S.modelMenu && t.closest('[data-mback]')) { menuBack(); return; }
  { const mr = S.modelMenu && t.closest('#mdrop [data-run]'); if (mr && MENU_PANELS[mr.dataset.run]) { S.menuPanel = MENU_PANELS[mr.dataset.run]; S.menuPanelSeen = false; renderDrops(); run(mr.dataset.run); return; } }
  if (S.modelMenu && t.closest('#mdrop [data-run]')) openModelMenu(false);
  if (t.closest('#picfull')) { closePicFull(); return; }
  const pic = t.closest('[data-pic]'); if (pic) { picFull(pic.dataset.pic); return; }
  // /connections: a card (its own panel, or its fix), the board's buttons, the key field's Check & save.
  { const fx = t.closest('[data-cfix]'); if (fx) { send({ t: 'act', do: 'conn-card', id: fx.dataset.cfix, open: true }); return; } }
  { const ca = t.closest('[data-cact]'); if (ca) { const k = document.getElementById('ckey'); if (ca.dataset.cact === 'conn-key') { const v = (k?.value || '').trim(); if (!v) { k?.focus(); return; } send({ t: 'act', do: 'conn-key', key: v }); k.value = ''; } else send({ t: 'act', do: ca.dataset.cact }); return; } }
  { const cc = t.closest('[data-ccard]'); if (cc) { send({ t: 'act', do: 'conn-card', id: cc.dataset.ccard, open: true }); return; } }
  // the ctx pop-up's sizes: the window changes at once (bridge.mjs act ctx-set)
  { const cs = t.closest('[data-ctxset]'); if (cs) { if (!cs.disabled && !cs.classList.contains('on')) send({ t: 'act', do: 'ctx-set', n: Number(cs.dataset.ctxset) }); return; } }
  { const fn = t.closest('#fpop [data-fnew]'); if (fn) { folderGo(Number(fn.dataset.fnew), true); return; } }
  { const fg = t.closest('#fpop [data-fgo]'); if (fg) { folderGo(Number(fg.dataset.fgo), e.metaKey); return; } }
  const runBtn = t.closest('[data-run]'); if (runBtn) { if (S.usageCard) { S.usageCard = false; renderUsage(S.last); renderDrops(); } if (runBtn.closest('#rail')) window.placeGo?.('chat'); return run(runBtn.dataset.run); }
  const act = t.closest('[data-act]')?.dataset.act;
  if (act === 'side') { S.side = !S.side; if (S.side) loadSessions().then(renderSide); renderSide(); return; }
  if (act === 'find') { S.folderMenu = false; renderDrops(); window.palToggle?.(); return; }
  if (act === 'folder') { const from = t.closest('#rail') ? 'rail' : 'row'; openFolderPick(!(S.folderMenu && S.folderFrom === from), from); return; }
  if (act === 'fchoose') { folderChoose(); return; }
  if (act === 'fyes') { folderAskYes(); return; }
  if (act === 'fno') { S.fAsk = null; renderDrops(); return; }
  if (act === 'fback') { if (S.moved) folderMove('to=' + encodeURIComponent(S.moved.from)); return; }
  if (act === 'fmovedx') { S.moved = null; render(); return; }
  if (act === 'mem') { openMemCard(!S.memCard); return; }
  if (act === 'usage') { if (S.modelMenu) openModelMenu(false); S.memCard = false; S.usageCard = !S.usageCard; S.find = false; S.folderMenu = false; renderUsage(S.last); renderDrops(); return; }
  if (act === 'reveal') { fetch('/reveal?t=' + T); S.folderMenu = false; renderDrops(); return; }
  if (act === 'modes') { openModeMenu(!S.modeMenu); return; }
  if (act === 'usechip') { openUseCard(!S.useCard); return; }
  if (act === 'modelmenu') { openModelMenu(!S.modelMenu); return; }
  if (act === 'subat') { openSubMenu(!S.subMenu); return; }
  if (act === 'subagents') { send({ t: 'act', do: 'subagents', on: S.last?.subagents === false }); return; }
  if (act === 'conn') { openConnMenu(!S.connMenu); return; }
  if (act === 'browser-off') { send({ t: 'act', do: 'conn', key: 'browser', on: false }); return; }
  if (act === 'browser-app') { const c = S.last?.conn, i = c?.browsers?.indexOf(c.browserApp) ?? -1; if (c?.browsers?.length > 1) send({ t: 'act', do: 'browser-app', app: c.browsers[(i + 1) % c.browsers.length] }); return; }
  if (act === 'send') { const ta = ptField(); if (ta?.value.trim()) { sendPrompt('\r'); ta.value = ''; growPrompt(ta); syncReady(); ta.focus(); } else ta?.focus(); return; }
  if (act === 'stop') { send({ t: 'act', do: 'stop' }); return; }
  // a waiting message's Edit and ✕ (queuedCardHtml): the app takes it only while it still waits there with these words
  if (act === 'qedit' || act === 'qdrop') { const i = Number(t.closest('[data-act]').dataset.i), text = S.last?.queuedList?.[i]; if (typeof text === 'string') send({ t: 'act', do: act === 'qedit' ? 'queued-edit' : 'queued-drop', i, text }); if (act === 'qedit') ptField()?.focus(); return; }
  if (act === 'copycmd') {
    // no clipboard (a page opened as a file may have none) or a refused write: the word is selected for ⌘C instead
    const b = t.closest('[data-act]');
    const pick = () => { const r = document.createRange(); r.selectNodeContents(b.previousElementSibling); getSelection().removeAllRanges(); getSelection().addRange(r); b.textContent = '⌘C to copy'; };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText('coding').then(() => { b.textContent = 'Copied'; }, pick); else pick();
    setTimeout(() => { b.textContent = 'Copy'; }, 1800); return;
  }
  if (act === 'newwin') { newWindow(); return; }
  if (act === 'newtab') { newTab(); window.placeGo?.('chat'); return; }
  const tc = t.closest('[data-tabclose]'); if (tc) { closeTab(Number(tc.dataset.tabclose)); return; }
  const tg = t.closest('[data-tab]'); if (tg) { if (Date.now() - (S.tabDropped || 0) > 400) { goTab(Number(tg.dataset.tab)); window.placeGo?.('chat'); } return; } // a tab just moved: its release is no click
  const nw = t.closest('[data-newwin]'); if (nw) { newWindow(nw.dataset.newwin); return; }
  // a quick start on the home page: its words typed into the empty chat box, to finish and send
  const qs = t.closest('[data-start]'); if (qs) { const w = HOME_STARTS[Number(qs.dataset.start)]?.[1]; if (!w) return; const ta = ptField(); if (ta?.value.trim()) { toast('Your prompt has text: send it or clear it first'); return; } if (ta) { ta.value = w; ta.focus(); ta.setSelectionRange(w.length, w.length); sendPrompt(); growPrompt(ta); } else keys(w); return; }
  const tk = t.closest('[data-take]'); if (tk) { const k = S.take; S.take = null; if (tk.dataset.take === 'yes' && k) { send({ t: 'act', do: 'resume', id: k.id, takeOver: true }); S.find = false; S.side = false; S.q = ''; renderSide(); } renderDrops(); return; }
  const res = t.closest('[data-resume]'); if (res && res.dataset.openon) { const c = convById(res.dataset.resume); S.take = { id: res.dataset.resume, mac: res.dataset.openon, title: c?.title ?? res.querySelector('.t')?.textContent ?? '', updated: c?.updated ?? null }; renderDrops(); return; }
  if (res) { send({ t: 'act', do: 'resume', id: res.dataset.resume }); S.find = false; S.side = false; S.q = ''; renderDrops(); renderSide(); return; }
  const md_ = t.closest('[data-mode]'); if (md_) { pickMode(md_.dataset.mode); return; }
  if (t.closest(LIVE_TOGGLES)) return; // done on the press (liveToggle)
  const task = t.closest('[data-task]'); if (task) { send({ t: 'act', do: 'toggle', id: task.dataset.task }); return; }
  const row = t.closest('[data-row]'); if (row) { const k = row.dataset.row; openRows.has(k) ? openRows.delete(k) : openRows.add(k); rowsVer++; render(); return; }
  if (act === 'latest') { chatStay.latest(); return; }
  const box = S.last?.perm?.box, at = box?.tabs[box.at];
  // A click names the question and the row (keys-pickers.mjs permPick), never ↑/↓ counted from this window's last screen.
  const pid = S.last?.perm?.id ?? null;
  // the row you type into: its text box takes the focus (focusin tells the app); a choice goes with your words as a note;
  // Chat about this instead: the box closes and the chat box takes the focus
  const aopt = t.closest('[data-aopt]'); if (aopt && at) {
    const i = Number(aopt.dataset.aopt), o = at.options[i]; if (!o) return;
    if (o.type) { if (!t.closest('input.ain')) aopt.querySelector('input.ain')?.focus(); return; }
    if (o.chat) S.focusPrompt = true;
    const draft = ASK_DRAFT[askDraftKey(S.last.perm, box.at)];
    send({ t: 'act', do: 'pick', id: pid, at: box.at, row: i, ...(typeof draft === 'string' && !o.chat ? { text: draft } : {}) }); return;
  }
  const atab = t.closest('[data-atab]'); if (atab && box) { send({ t: 'act', do: 'pick', id: pid, tab: Number(atab.dataset.atab) }); return; }
  const akey = t.closest('[data-akey]')?.dataset.akey; if (akey && box) {
    const draft = at ? ASK_DRAFT[askDraftKey(S.last.perm, box.at)] : undefined;
    if (akey === 'next' && typeof draft === 'string' && draft.trim() && (at.ticks || at.options[at.selected]?.type)) { askSend(S.last.perm, box.at, draft); return; }
    pressAll([akey === 'next' ? '\r' : akey === 'back' ? '\x1b[Z' : '\x1b']); return;
  }
  const opt = t.closest('[data-opt]'); if (opt && S.last?.perm) { send({ t: 'act', do: 'pick', id: pid, row: Number(opt.dataset.opt) }); return; }
  const pr = t.closest('[data-prow]'); if (pr && S.last?.panel) { const ch = panelChoices(S.last.panel.rows), to = ch ? ch.rows.indexOf(Number(pr.dataset.prow)) : -1; if (to < 0) return; const d = to - ch.rows.indexOf(ch.at); if (d === 0) keys('\r'); else moveThen(d, ''); return; }
  const mi = t.closest('[data-menu]'); if (mi && S.last?.menu) { moveThen(Number(mi.dataset.menu) - S.last.menu.index, '\t'); return; }
  if ((S.find || S.folderMenu || S.usageCard || S.memCard) && !t.closest('.drop') && !t.closest('#fpop') && !t.closest('.ucard') && !t.closest('[data-act="folder"]')) { S.find = false; S.folderMenu = false; S.usageCard = false; if (S.memCard) openMemCard(false); renderUsage(S.last); renderDrops(); }
  // The Chats side bar too, on a click outside it (the conversation, the prompt): as Search and the folder menu.
  if (S.side && !t.closest('#side')) { S.side = false; S.q = ''; renderSide(); }
});
// While the conversation scrolls its thin bar shows, then fades back out of sight.
let scrollShow = null;
document.addEventListener('scroll', (e) => { const c = e.target; if (c?.id !== 'convo') return; c.classList.add('scrolling'); clearTimeout(scrollShow); scrollShow = setTimeout(() => c.classList.remove('scrolling'), 900); }, true);
// The pretend terminal is as wide as the conversation, so what the app draws itself fits the window.
let fitTimer = null;
function fit() { clearTimeout(fitTimer); fitTimer = setTimeout(() => { const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;font:13px var(--mono)'; probe.textContent = 'M'.repeat(100); document.body.append(probe); const cw = probe.getBoundingClientRect().width / 100; probe.remove(); send({ t: 'resize', cols: Math.floor(((document.getElementById('body')?.clientWidth || innerWidth) - 60) / cw), rows: Math.floor((innerHeight - 52) / 18) }); }, 150); }
addEventListener('resize', () => { fit(); fitBar(); fitModes(); placeCard(); placeModeMenu(); placeSubMenu(); placeFolderPick(); placeConnMenu(); placeMemCard(); placeRail(); });
placeRail();
// The footer is fitted again whenever the conversation's column changes width, not only the window.
new ResizeObserver(() => fitModes()).observe(body);
// Connected once every script of the page has run: the chat's (chat/steps.js chatStay), the places' and the job card's come
// after this one, and a state that came in between was drawn without them ("Can't find variable: chatStay").
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connect, { once: true }); else connect();
