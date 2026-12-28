// The app's side of the window (12 Oct 2026: hearth code in its own window). When the window server runs the
// app (HEARTH_CODE_WINDOW_SOCK names its socket), every redraw of the app's screen also goes to the window as data:
// the conversation (view.mjs), the turn under way, the prompt as typed, the open menu, a permission question, the
// mode and the model, and for a panel the window has no view of its own yet, the app's own drawing of it. Only
// what changed is sent. The window's clicks come back as actions on the app (`act`); its keys go to the pretend
// terminal as typed, so every key does what it does in the terminal.
import { connect } from 'node:net';
import React from 'react';
import { renderToString } from 'ink';
import { printedOf, ItemFrame, PanelArea, panelOpen } from '../app/screen.jsx';
import { usageChip, textOf } from '../app/usage-bar.mjs';
import { usageShown, useShown } from '../app/hearth-usage-card.mjs';
import { ctxWord } from '../app/remote-models.mjs';
import { pressureWord, used as macUsed, memOf } from '../app/mac-memory.mjs';
import { macWatch } from '../app/mac-watch.mjs';
import { gib } from '../../../models/index.mjs';
import { AgentsView } from '../app/agents-view.jsx';
import { LoopsView } from '../app/loops-view.jsx';
import { knownOf } from '../app/start.jsx';
import { viewItem, heldView, ansiRows, stepView, trailView } from './view.mjs';
import { askState, boxView } from '../app/app-ask.mjs';
import { shortName, sizeLine } from '../app/attach.mjs';
import { wbTurn, wbAct } from './bridge-wb.mjs';
import { callWords } from './call-words.mjs';
import { setAct } from './bridge-settings.mjs';
import { menuModels, menuEfforts, menuLocal, menuHealth } from '../app/model-menu.mjs';
import { ctxParts, ctxHistory } from '../app/ctx-parts.mjs';
import { forgetService } from '../app/saved-services.mjs';
import { sharedLine, takeOverId } from '../app/app-shared.mjs';
import { attachFeed, readFeedLine } from '../agent/feed.mjs';
import { copyToClipboard } from '../app/clipboard.mjs';
import { withUndo } from '../app/edit-input.mjs';
import { isQuit } from '../flows/words.mjs';
import { loopsForWindow, loopAct, loopStart, loopAdopt, loopLibrary } from './bridge-loops.mjs';
import { installedBrowsers } from '../tools/computer.mjs';
import { AT_ONCE_PICKS, rulesNow } from '../shared/subagent-rules.mjs';

// The chat box's + menu: its switches as the app's choices (panels-settings.mjs applyChoice), and what it shows: the
// chat's connectors (agent.mjs connectorsNow), the browsers on this Mac, and whether the model can use them (the
// Computer tool comes with a model that sees, on a Mac).
const CONN_CHOICE = { browser: 'browser', screen: 'screen-conn', web: 'web-conn' };
function connOf(self) {
  try {
    const c = self?.agent?.connectorsNow?.();
    // sees: as before, whether the Screen/Computer tools are on offer (agent.mjs screenOn); c.how says which kind of
    // looking that is (agent.mjs pictureReads), so the + menu can say it: itself, its vision turning on, or the
    // server's own picture reader.
    const how = self.agent.pictureReads?.() ? (self.agent.canSee ? 'sees' : self.agent.mayLook?.() ? 'may' : 'reads') : 'none';
    return c ? { ...c, browsers: installedBrowsers(), sees: Boolean(self.agent.screenOn?.()), how } : null;
  } catch { return null; }
}

// The question box as it stands (app-ask.mjs): every tab, the row you are on, the ticks, what you typed and the answers
// so far (19 Nov 2026, the owner: "i also cant select the answer correctly"). Before, the window drew the request's
// top-level choices with row 0 lit: several questions showed one "Type something…" row, and a click counted its
// arrows from row 0 instead of from the row the box was on.
// One copy since 23 Dec 2026: the rules file's boxView, which hearth's staff chat draws from too.
export const askBoxOf = (box) => boxView(box);

// The attachments in the prompt box (App.jsx app.tray, attach.mjs trayItems) as the window shows them over the box: a
// card each with its chip, name and size, and a picture's file, shown as itself (server.mjs /pic) (19 Nov 2026, the
// owner: "when i attach a screenshot or image, it shows in the agentic coder"). Before, the window showed "[Image #1]"
// in the box and nothing else.
export function trayOf(tray) {
  return (tray ?? []).map((it) => ({ n: it.n, token: it.token, kind: it.kind, name: shortName(it.name), size: sizeLine(it), file: it.kind === 'image' ? it.file : null }));
}

// The helpers the request waits for (app-run.mjs live.helpers, from the agent's 'helper' events), as the strip at the chat
// box and the bar over the steps show them: the ones still working, not a side job (what) nor one in the background, which
// the conversation does not wait for. lastAt: when its last step came. null with none.
// task: what it was sent to do (20 Dec 2026, the owner: "make sure i can see it all": the window draws a row for each
// helper at work, its task and its last step; one that ended is the conversation's step of it).
// log: the steps it took, in order (20 Dec 2026, the owner: "add more details on what the helpers / sub agents are
// doing"): the window's row opens on them, as its finished row opens on its report.
export function helpersOf(list) {
  const on = (list ?? []).filter((h) => !h.done && !h.what && !h.background);
  // id: its row's key, the same as its finished row's call, so one opened while it works stays open when it ends; trail:
  // every step as a row (view.mjs trailView), from: how many came before the ones sent (23 Dec 2026, the owner's pick
  // "1 · Full": before, the last 40 as lines, the first ones falling off the top as it worked)
  return on.length ? on.map((h) => { const t = trailView(h.trail); return { id: h.id ?? null, kind: h.kind ?? 'Helper', task: String(h.task ?? '').slice(0, 200), started: h.started ?? null, steps: h.steps ?? 0, tokens: h.tokens ?? 0, last: String(h.last ?? '').slice(0, 120), lastAt: h.lastAt ?? h.started ?? null, waiting: h.waiting === true || h.doing === 'waiting', log: (h.log ?? []).slice(-40).map((s) => String(s).slice(0, 100)), trail: t.steps, trailFrom: t.from }; }) : null;
}

const SEND_MS = 33; // at most 30 states a second; a burst of redraws is sent as the last of them
const REDIAL_MS = Number(process.env.HEARTH_CODE_WINDOW_REDIAL_MS) || 250, REDIAL_MAX_MS = 5000, PENDING_MAX = 200;

// key: the window server's word for its own app (HEARTH_CODE_WINDOW_KEY), said first, so the window listens to this app only.
// The keys the window's prompt field hands the app after its words (ui.html ptKey: enter, tab, shift+tab, esc, ↑ ↓,
// ctrl+c r l o t v p f), as Ink 7's useInput gives them to the app's key handler: [input, key], or null for any other.
const NO_KEY = { upArrow: false, downArrow: false, leftArrow: false, rightArrow: false, pageDown: false, pageUp: false, home: false, end: false, return: false, escape: false, ctrl: false, shift: false, tab: false, backspace: false, delete: false, meta: false, super: false, hyper: false, capsLock: false, numLock: false };
const WINDOW_KEYS = { '\r': { return: true }, '\t': { tab: true }, '\x1b[Z': { tab: true, shift: true }, '\x1b': { escape: true }, '\x1b[A': { upArrow: true }, '\x1b[B': { downArrow: true } };
export function windowKey(bytes) {
  if (typeof bytes !== 'string') return null;
  if (WINDOW_KEYS[bytes]) return ['', { ...NO_KEY, ...WINDOW_KEYS[bytes] }];
  const letter = bytes.length === 1 ? String.fromCharCode(bytes.charCodeAt(0) + 96) : '';
  if (/^[crlotvpf]$/.test(letter)) return [letter, { ...NO_KEY, ctrl: true }];
  return null;
}

export function makeBridge(path = process.env.HEARTH_CODE_WINDOW_SOCK, key = process.env.HEARTH_CODE_WINDOW_KEY) {
  if (!path) return null;
  let sock = null, open = false, timer = null, last = null, self = null, inbox = '';
  const sentItems = new Map(); // key → the JSON last sent for it
  // Each step of the timeline (view.mjs stepView), sent when it changed: an item the app did not replace is the same
  // object, so it is not made into JSON again at every redraw.
  const sentSteps = new Map(), stepJson = new WeakMap();
  const ansiCache = new Map();
  // The call being written, read once for each new piece of it (call-words.mjs), and who answered last: kept past the
  // reply's end (the live state goes idle) until the model asked for changes (/model, /remote: then it is not said).
  let wordsOf = { args: null, out: null }, servedLast = { s: null, name: null };
  // Each printed item's view and its JSON, kept by the item (the audit of 18 Nov 2026: every send, 30 a second while a
  // reply streams, made every item of the conversation into JSON again). A view that carries the plan along (a task row:
  // view.mjs partsOf) is kept with the plan it was made after, the plan it leaves, and the steps it met, so it is used
  // again only where it would come out the same.
  const itemViews = new WeakMap(); // item → { width, planIn, planOut, raws, v, key, json }
  // The last printed list as sent: the same list (no item came; a token streamed) needs no look at its items at all.
  let lastPrinted = null;
  // The side bar's lists, worked out again only when the items change.
  let sideOf = { items: null, files: [], todos: [] };
  let sentOrder = '';
  const pendingWrites = [];
  // While the link is down only the newest state is worth sending when it is back (each state carries what changed
  // since the one before, so the caches are emptied then and the whole screen goes again): what waits is kept short.
  const send = (msg) => { const line = `${JSON.stringify(msg)}\n`; if (open) sock.write(line); else if (msg?.t !== 'state') { pendingWrites.push(line); if (pendingWrites.length > PENDING_MAX) pendingWrites.shift(); } };
  // A word for the page from the app (the Loops page's buttons): shown there as a toast.
  const said = (text, warn = false) => { if (text) send({ t: 'said', text: String(text).slice(0, 300), warn: Boolean(warn) }); };
  const watch = macWatch({ send, said });
  // The link to the window comes back by itself (9 Dec 2026, the owner: the question box "looks frozen" after a while
  // away). Before, a link that closed stayed closed: every redraw after it waited in pendingWrites for ever and the
  // window kept showing its last picture, a question box that took no answer among it. Now it is dialled again
  // (REDIAL_MS, longer each time up to REDIAL_MAX_MS), says hi again, and the whole screen is sent anew.
  let tries = 0, redial = null, closed = false;
  function fresh() { sentItems.clear(); sentSteps.clear(); sentOrder = ''; lastPrinted = null; }
  function dial() {
    redial = null;
    let s;
    try { s = connect(path); } catch { again(); return; }
    sock = s;
    s.setEncoding('utf8');
    s.on('connect', () => {
      if (s !== sock) return;
      open = true; tries = 0; inbox = '';
      s.write(`${JSON.stringify({ t: 'hi', key: key ?? '' })}\n`);
      for (const l of pendingWrites.splice(0)) s.write(l);
      if (last) { fresh(); publish(last, self); }
    });
    s.on('data', (d) => {
      if (s !== sock) return;
      inbox += d;
      let i;
      while ((i = inbox.indexOf('\n')) >= 0) {
        const line = inbox.slice(0, i); inbox = inbox.slice(i + 1);
        try { act(JSON.parse(line)); } catch { /* a line the app cannot read */ }
      }
    });
    s.on('error', () => { if (s === sock) open = false; });
    s.on('close', () => { if (s !== sock) return; open = false; again(); });
  }
  function again() {
    if (closed || redial) return;
    const ms = Math.min(REDIAL_MAX_MS, REDIAL_MS * 2 ** Math.min(tries++, 6));
    redial = setTimeout(dial, ms);
    redial.unref?.();
  }
  dial();
  if (!sock) return null;

  // The window's clicks that are not keys: a task row or one of its rows opened, the mode picked, a conversation
  // resumed. Everything else the window does goes as keys.
  // A mode chip goes as /mode does (applyChoice): its note too, Bypass's warning among them (15 Oct 2026, the window
  // audit: a chip switched to Bypass without a word). A conversation opens as /resume opens one: not while a reply is
  // under way (its messages would be swapped under it), and the start page goes (holdRef).
  // What fills the context (20 Dec 2026): worked out from the conversation's messages again only when they or the count
  // changed (a long chat is a few thousand messages: counted by their lengths, no tokenizer), scaled to the count the
  // window shows; cleans up where the agent's cleanup starts (its cleanCap × trimAt, as /context says it).
  let ctxSeen = null;
  function ctxDetailOf(who, app) {
    const a = who?.agent, ms = a?.messages;
    if (!Array.isArray(ms) || !ms.length) return { ctxParts: null, ctxHistory: null };
    const used = Number(app.stats?.ctxUsed) || null, last = ms[ms.length - 1];
    const key = ms.length + ':' + String(last?.content ?? '').length + ':' + (last?.tool_calls?.length ?? 0) + ':' + used;
    if (ctxSeen?.key !== key) {
      const per = a.ledger?.per;
      const cleanAt = a.ctx ? Math.round((a.cleanCap ?? a.ctx) * (a.trimAt ?? 0.9)) : null;
      try { ctxSeen = { key, ctxParts: ctxParts(ms, { used, per }), ctxHistory: { ...ctxHistory(ms, { used, per }), cleanAt } }; } catch { ctxSeen = { key, ctxParts: null, ctxHistory: null }; }
    }
    return { ctxParts: ctxSeen.ctxParts, ctxHistory: ctxSeen.ctxHistory };
  }

  function act(m) {
    if (!self || m?.t !== 'act') return;
    if (m.do === 'toggle' && m.id) self.toggleGroup?.(m.id);
    else if (m.do === 'mode' && m.mode) { if (self.applyChoice) self.applyChoice('mode', m.mode); else self.setMode?.(m.mode); }
    // The sub agents pill beside the mode (4 Dec 2026): flips the switch as /subagents on | off does, with its note.
    else if (m.do === 'subagents') self.applyChoice?.('subagents', m.on === true ? 'on' : m.on === false ? 'off' : 'toggle');
    // The pill's number menu (27 Dec 2026): how many work at once, as /subagents 6 sets it.
    else if (m.do === 'subagents-at' && Number.isInteger(m.n)) self.applyChoice?.('subagents-at', String(m.n));
    // The chat box's + menu (19 Dec 2026): a connector's switch, as /browser on | off does, and the browser it works in.
    else if (m.do === 'conn' && CONN_CHOICE[m.key]) self.applyChoice?.(CONN_CHOICE[m.key], m.on === true ? 'on' : m.on === false ? 'off' : 'toggle');
    else if (m.do === 'browser-app' && m.app) self.applyChoice?.('browser-app', String(m.app));
    else if (m.do === 'resume' && m.id) {
      // the app's one gate (app-run.mjs canStartTurn: a reply, a ! command, /agents), which says why itself
      if (self.canStartTurn ? !self.canStartTurn() : self.agent?.busy) { if (!self.canStartTurn) self.flash?.('Wait for hearth code to finish, or press esc first'); return; }
      if (self.holdRef) self.holdRef.current = false;
      // Ask first's yes in the window's own card (a conversation open on the other Mac): taken over, then opened.
      if (m.takeOver) takeOverId(self, m.id); else self.resumeSession?.(m.id);
    }
    // /connections' cards, its fix, a check, the key field (panels-connections.mjs connectionsAct)
    else if (typeof m.do === 'string' && m.do.startsWith('conn-')) self.connectionsAct?.(m);
    // the ctx pop-up's sizes (panels-context.mjs setContextWindow)
    else if (m.do === 'ctx-set' && Number(m.n) > 0) self.setContextWindow?.(Number(m.n));
    // A click in the window's prompt box puts the cursor there (17 Dec 2026, the owner: "let me click anywhere and have
    // it start from there"): the box is a picture in the window, so the click says the place it landed on, and the box
    // takes it as a key would. A highlight's copy is its own (17 Dec 2026: highlight text, it is on the Mac clipboard).
    else if (m.do === 'cursor' && Number.isFinite(m.at) && self.setInput) {
      self.setInput((p) => withUndo(p, { value: p.value, cursor: Math.max(0, Math.min(m.at | 0, p.value.length)), anchor: null }));
    }
    else if (m.do === 'copy' && typeof m.text === 'string' && m.text) copyToClipboard(m.text);
    // The prompt as a text field in the window (19 Dec 2026, the owner: "allow me to copy and click in the chat field like
    // claude code"): what it holds comes as it changes, with its count (seq, kept in the prompt and sent back as
    // inputSeq, so the field takes the app's words only once the app has taken its own); a key the app acts on comes in
    // the same act, after the words, so the two never cross, and goes to the app's key handler (app-keys.mjs windowKey).
    else if (m.do === 'input' && typeof m.value === 'string' && self.setInput) {
      const value = m.value, at = Number.isFinite(m.cursor) ? Math.max(0, Math.min(m.cursor | 0, value.length)) : value.length;
      self.setInput((p) => ({ ...withUndo(p, { value, cursor: at, anchor: null }), seq: Number.isFinite(m.seq) ? m.seq : (p.seq ?? 0) }));
      const k = windowKey(m.key);
      if (k) self.windowKey?.(...k);
    }
    // The box's Stop while it works (19 Dec 2026): the reply stops, as esc does then. Never esc itself: an open / menu
    // or a highlight takes an esc first.
    else if (m.do === 'stop') { if (self.agent?.busy || self.S?.current?.live?.phase === 'working') self.interrupt?.(); }
    // A message waiting its turn (28 Dec 2026, the owner's pick "1 · Card over the box", with Edit and ✕; ui.html
    // queuedCardHtml): ✕ takes it back, Edit takes it back and puts its words in the box, before what is typed there. Only
    // while it still waits at that place with those words: one sent meanwhile is never the one taken, nor its neighbour.
    else if ((m.do === 'queued-drop' || m.do === 'queued-edit') && Number.isInteger(m.i) && typeof m.text === 'string') {
      const list = self.queuedRef?.list;
      if (Array.isArray(list) && list[m.i] === m.text) {
        list.splice(m.i, 1);
        self.setQueued?.();
        if (m.do === 'queued-edit') self.setInput?.((p) => { const value = p.value ? m.text + '\n' + p.value : m.text; return { ...withUndo(p, { value, cursor: m.text.length, anchor: null }), seq: p.seq ?? 0 }; });
      }
    }
    // A message from the Agents page (21 Dec 2026): sent as one typed here and entered, so it waits its turn while a reply is
    // under way; what is half typed in this chat's own box stays there. A command (/ or !) belongs in the chat itself.
    else if (m.do === 'say' && typeof m.text === 'string' && m.text.trim()) {
      const text = m.text.trim();
      if (self.S?.current?.perm) said('It is asking you something: answer that first', true);
      else if (/^[/!]/.test(text) || isQuit(text)) said('Commands go in the chat itself: open it', true);
      else if (self.S?.current?.picker || self.agentsRef?.current?.running) said('That chat has a menu or a run open: open it first', true);
      else { const box = self.S?.current?.input; self.submit?.(text); if (box?.value) self.setInput?.(box); }
    }
    // The Loops page (bridge-loops.mjs): a loop's button, and a loop started from the Library or the New loop form.
    else if (m.do === 'loop') loopAct(self, m, said);
    else if (m.do === 'loop-start') loopStart(self, m, said);
    else if (m.do === 'loop-keep' || m.do === 'loop-forget') loopLibrary(self, m, said);
    else if (m.do === 'loop-adopt') loopAdopt(self, m, said);
    // A click on a question's row or tab (9 Dec 2026): what was clicked, worked out against the question as it is now
    // (keys-pickers.mjs permPick), never ↑/↓ counted from the window's last screen.
    else if (m.do === 'pick') self.permPick?.(m);
    // The model menu's × after its question (20 Dec 2026): a saved service forgotten on this Mac (saved-services.mjs
    // forgetService); the app's footer says it too, and the redraw sends the menu without it
    else if (m.do === 'model-forget' && typeof m.id === 'string') {
      const r = forgetService(self, m.id);
      const words = r.ok ? `Removed ${r.name}` + (r.keyRemoved ? ' and its key' : '') + ': /remote connects it again' : r.why;
      said(words, !r.ok); self.flash?.(words);
    }
    // "try another server" on a step that has sent nothing past its usual time (16 Dec 2026): to its profile's backup,
    // or on hearth sent again, where hearth's door picks the server (agent-model.mjs sendElsewhere). Once a step.
    else if (m.do === 'elsewhere') {
      if (self.agent?.sendElsewhere?.()) self.setLive?.((l) => ({ ...l, elsewhere: null }));
      else self.flash?.('It has started answering: too late to send it elsewhere (esc stops it)');
    }
    // the memory menu: opened, an app quit, a conversation closed, Activity Monitor (mac-watch.mjs)
    else if (typeof m.do === 'string' && m.do.startsWith('mem-')) watch.act(m).catch(() => {});
    // the Settings pop-up (bridge-settings.mjs)
    else if (typeof m.do === 'string' && m.do.startsWith('set-')) setAct(self, m, send);
    // the workbench's review, undo and commit message (bridge-wb.mjs), answered as { t: 'wbx-ai', id }
    else if (typeof m.do === 'string' && m.do.startsWith('wb-')) wbAct(self, m, send);
  }

  const ansiOf = (key, el, width) => {
    const k = `${key}\0${width}`;
    if (!ansiCache.has(k)) {
      if (ansiCache.size > 3000) ansiCache.clear();
      ansiCache.set(k, ansiRows(renderToString(el, { columns: width })));
    }
    return ansiCache.get(k);
  };

  // The window draws every reply's steps itself, grouped into its parts, whatever /steps the terminal shows (14 Dec 2026,
  // the owner's chat redesign "1 · Steps box, answer under it"): /steps open, the default since 22 Nov 2026, left every
  // step without a view of the window's own, so each came as the terminal's text (its font, its purple "❯ Ran").
  // One object while the opened rows stay the same, so printedOf's memo holds.
  let winView = null;
  const windowView = (v) => { const open = v?.open ?? null; if (!winView || winView.open !== open) winView = { steps: 'grouped', open }; return winView; };
  function state(app) {
    const working = app.live?.phase === 'working';
    const view = windowView(app.stepsView);
    const { printed, held } = printedOf(app.items ?? [], working, view);
    let pc = { plan: null, raws: new Map() }; // the reply's parts: the plan carried along, every step met
    const width = Math.max(60, app.width ?? 100);
    const ctx = { model: app.modelName, cwd: app.cwdShort, loaded: app.loaded ?? '', start: app.start };
    let order = [];
    const changed = {};
    if (lastPrinted?.printed === printed && lastPrinted.width === width) {
      // nothing printed changed since the last send: its order and parts as they were, nothing new to send
      order = lastPrinted.order;
      pc = { plan: lastPrinted.plan, raws: new Map(lastPrinted.raws) };
    } else {
      for (const it of printed) {
        let c = itemViews.get(it);
        if (c && c.width === width && c.planIn === pc.plan) {
          pc.plan = c.planOut;
          for (const [k, x] of c.raws) pc.raws.set(k, x);
        } else {
          // the steps it meets are noted as they go into pc, so they can be met again from the cache
          const met = [];
          const planIn = pc.plan;
          const own = { get plan() { return pc.plan; }, set plan(p) { pc.plan = p; }, raws: { set: (k, x) => { met.push([k, x]); pc.raws.set(k, x); } } };
          let v = viewItem(it, own);
          // no view of its own: the app's drawing of it, as it would print
          if (!v) v = { t: 'ansi', key: it.key ?? it.id, rows: ansiOf(`${it.key ?? it.id}\0${it.type}\0${it.open ?? ''}`, React.createElement(ItemFrame, { it, width, ...ctx }), width) };
          c = v.t === 'skip' ? { width, planIn, planOut: pc.plan, raws: met, v } : { width, planIn, planOut: pc.plan, raws: met, v, key: String(v.key ?? it.key), json: JSON.stringify(v) };
          if (it && typeof it === 'object') itemViews.set(it, c);
        }
        if (c.v.t === 'skip') continue;
        order.push(c.key);
        if (sentItems.get(c.key) !== c.json) { sentItems.set(c.key, c.json); changed[c.key] = c.v; }
      }
      lastPrinted = { printed, width, order, plan: pc.plan, raws: new Map(pc.raws) };
    }
    const live = app.live ?? {};
    const w = live.writing;
    if (w && w.args !== wordsOf.args) wordsOf = { args: w.args, out: callWords(w.name, w.args) };
    if (live.served && live.served !== servedLast.s) servedLast = { s: live.served, name: app.modelName };
    const served = servedLast.s && servedLast.name === app.modelName && !app.modelOff ? servedLast.s : null;
    const perm = app.perm ? {
      id: app.perm.req?.id ?? null, name: app.perm.req?.name, kind: app.perm.req?.kind, title: app.perm.req?.title, helper: app.perm.req?.helper ?? null,
      command: app.perm.req?.args?.command ?? null, path: app.perm.req?.prepared?.rel ?? null, created: Boolean(app.perm.req?.prepared?.created),
      hunk: (app.perm.req?.prepared?.hunk ?? []).slice(0, 80), rule: app.perm.req?.rule ?? null, autoReason: app.perm.req?.autoReason ?? null, outside: app.perm.req?.outside ?? null,
      options: (app.perm.options ?? []).map((o) => o?.label ?? String(o)), selected: app.perm.selected ?? 0, ask: Boolean(app.perm.ask),
      // What an Ask asks ("Work in …?", the model's own question): before, the window showed its choices under "Ask" alone.
      question: app.perm.req?.name === 'Ask' ? String(app.perm.req?.args?.question ?? '') || null : null,
      // The Loop tool's offer (agent.mjs askLoop): the loop itself, drawn as a card over the choices.
      loop: app.perm.req?.kind === 'loop' ? app.perm.req.args?.loop ?? null : null,
      box: app.perm.req?.name === 'Ask' ? askBoxOf(app.perm.ask ?? askState(app.perm.req)) : null,
    } : null;
    // A panel in the prompt box's place: the app's own drawing of it (the window draws a permission question itself).
    // Typed /settings opens the window's pop-up (publish), never the list in the chat.
    const panel = app.picker?.kind === 'settings' && !app.picker.title ? null : panelOpen(app) ? { kind: app.picker?.kind ?? (app.perm ? 'perm' : app.btw ? 'btw' : 'picker'), rows: ansiRows(renderToString(React.createElement(PanelArea, { app }), { columns: width })) } : null;
    // /connections (7 Dec 2026): the board as data too, so the page draws real cards; of a key being typed, only its length.
    if (panel && app.picker?.kind === 'connections' && app.board && !app.board.error) {
      const pk = app.picker;
      panel.board = { cards: app.board.cards, jobs: app.board.jobs, sum: app.board.sum, index: pk.index, view: pk.view, keyFor: pk.keyFor ?? null, typed: (pk.typed ?? '').length, note: pk.note ?? null };
    }
    // A screen that takes the whole window: /agents' tree, /loop's board.
    const full = app.agentsTree ? { kind: 'agents', rows: ansiRows(renderToString(React.createElement(AgentsView, { state: app.agentsTree, columns: app.columns, rows: app.rows, now: app.agentsNow }), { columns: app.columns })) }
      : app.loopsFrame ? { kind: 'loops', rows: ansiRows(renderToString(React.createElement(LoopsView, { frame: app.loopsFrame, columns: app.columns }), { columns: app.columns })) } : null;
    // The side bar's lists: the files this conversation changed (from its diffs, newest first) and its last to-do list.
    if (sideOf.items !== app.items) {
      const files = new Map();
      let todos = [];
      for (const it of app.items ?? []) {
        const v = it.type === 'tool' ? it.view : null;
        if (v?.kind === 'todos') todos = (v.items ?? []).map((t) => ({ text: String(t.text ?? t.content ?? '').slice(0, 200), status: t.status }));
        if (v?.kind !== 'diff' || it.error) continue;
        const name = String(v.path ?? '').split('/').pop();
        const was = files.get(name) ?? { name, add: 0, del: 0 };
        for (const h of v.hunk ?? []) { if (h.type === '+') was.add++; else if (h.type === '-') was.del++; }
        files.delete(name); files.set(name, was);
      }
      sideOf = { items: app.items, files: [...files.values()].reverse(), todos };
    }
    const { files, todos } = sideOf;
    let usageText = null, usage = null;
    try { usageText = app.usage ? textOf(usageChip(app.usage)) : null; usage = usageOf(app.usage); } catch { usageText = null; usage = null; }
    let meter = null;
    try { meter = meterOf(app); } catch { meter = null; }
    return {
      t: 'state', now: Date.now(),
      order: order.join('\n') === sentOrder ? undefined : order, items: changed,
      held: working ? heldView(held, pc) : null,
      steps: stepsOf(pc.raws),
      live: { phase: live.phase ?? 'idle', verb: live.verb ?? null, turnStart: live.turnStart ?? null, stepStart: live.stepStart ?? null, tokens: live.tokens ?? 0, tps: live.liveTps ?? null, thinking: live.thinking ? String(live.thinking.text ?? live.thinking).slice(-1200) : null, text: live.text ? String(live.text).slice(-6000) : null, writing: w ? { path: wordsOf.out?.path ?? w.path ?? w.rel ?? null, pathDone: wordsOf.out?.path != null ? Boolean(wordsOf.out.pathDone) : true, name: w.name ?? null, tokens: w.tokens ?? 0, words: wordsOf.out } : null, running: live.running ? { label: live.running.label ?? null, arg: String(live.running.arg ?? '').slice(0, 300), ...(live.running.say ? { say: String(live.running.say).slice(0, 160) } : {}), ...(live.running.job ? { job: live.running.job } : {}) } : null, waiting: Boolean(live.waiting),
        // for the timeline's line under way (7 · Smooth): the thought's tokens (its pieces, or its length where it came in a
        // few, as the saved thought counts them) and start, the answer's start, what the app does between replies
        thinkTokens: live.thinking ? Math.max(live.thinking.tokens ?? 0, Math.ceil(String(live.thinking.text ?? '').length / 3.6)) : null, thinkStart: live.thinking?.startedAt ?? null, textStart: live.text ? live.textAt ?? null : null, task: live.task ? String(live.task).slice(0, 200) : null,
        // a service that sends a tool call in one piece (steps-page.js 'whole'): since when it has been quiet, and the last reply's speed
        whole: Boolean(live.whole), lastTokenAt: live.lastTokenAt ?? null, wholeTps: live.wholeTps ?? null, readSecs: live.readSecs ?? null, queued: live.queued ?? null, room: live.room ?? null,
        // for the strip at the chat box (4 Dec 2026, the owner's pick): this step's tokens, its first word, what it reads first
        stepTokens: live.streamTokens ?? 0, firstTokenAt: live.firstTokenAt ?? null, readTok: live.readTok ?? null, readSaved: Boolean(live.readSaved), readAll: Boolean(live.readAll), readWhy: live.readWhy ?? null, elsewhere: live.elsewhere ?? null, wasQueued: Boolean(live.wasQueued),
        // the helpers this request waits for, while they work (8 Dec 2026, the owner: the strip said "running 0:00 · 0
        // tokens" while an explore helper took its 30th step): each one's kind, since when, its steps, tokens and last step
        helpers: helpersOf(live.helpers) },
      // the model that answered last and its server (hearth's door names both), while it is still the one in use
      served,
      input: { value: app.input?.value ?? '', cursor: app.input?.cursor ?? 0 }, inputSeq: app.input?.seq ?? 0, tray: trayOf(app.tray), placeholder: app.placeholder ?? '', inputMode: app.inputMode ?? 'prompt', argHint: app.argHint ?? null,
      menu: app.menu ? { kind: app.menu.kind, index: app.menu.index ?? 0, items: (app.menu.items ?? []).slice(0, 60).map((x) => ({ label: x.label, desc: x.desc ?? '' })) } : null,
      perm, panel, full,
      // the model button's menu (model-menu.mjs) and the Chats list's "Shared with M2" line (app-shared.mjs)
      models: menuHealth(menuModels(self?.settings, self?.model), { state: app.modelState?.state, ctx: app.ctx, firstWordMs: live.firstTokenAt && live.stepStart ? live.firstTokenAt - live.stepStart : null }), local: menuLocal(self?.model), ...menuEfforts(self?.model, self?.agent?.thinking, self?.agent?.effort), shared: sharedLine(self?.settings),
      mode: app.mode, subagents: app.subagents !== false, subagentsAt: rulesNow()['atOnce.side'], subagentsPicks: AT_ONCE_PICKS, conn: connOf(self), modelName: app.modelName, modelOff: Boolean(app.modelOff), starting: Boolean(app.starting), cwd: app.cwd, cwdShort: app.cwdShort,
      model: modelNowOf(app.modelState),
      hold: Boolean(app.hold), start: app.hold ? { model: app.start?.model, effort: effortWords(knownOf(app.start).effort), cwd: app.start?.cwd, git: app.start?.git ?? null, recent: (app.start?.recent ?? []).slice(0, 12).map((r) => ({ id: r.id, title: String(r.title ?? '').replace(/\s+/g, ' ').slice(0, 140), updated: r.updated ?? null, turns: r.turns ?? 0, ...(r.mac ? { mac: r.mac } : {}), ...(r.openOn ? { openOn: r.openOn } : {}) })), convs: (app.start?.recent ?? []).length, theirs: (app.start?.recent ?? []).filter((r) => r.mac).length, memory: app.start?.memory ?? null } : null,
      queued: app.queued?.length ? app.queued.join(' · ') : null, queuedList: app.queued?.length ? [...app.queued] : null, notice: app.notice ?? null, tip: app.tip ?? null, usageText, usage, meter, month: usageShown(app.month), use: useShown(app.month, { tokens: app.spent, in: app.spentIn, out: app.spentOut, reused: app.spentReused }), acct: app.acct ?? null, files, todos, spend: app.spend ?? '', loopsBadge: app.loopsBadge ?? null,
      // the background commands still running (tools/jobs.mjs shownAll), for the chip over the message box once the reply
      // has ended (27 Dec 2026, the owner: "yes, a chip over the box")
      jobs: self?.agent?.jobs?.shownAll?.() ?? [],
      // this window's loops, for the Loops page (bridge-loops.mjs)
      loops: loopsForWindow(self?.loopsRef?.current), loopsPid: process.pid,
      stats: { ctxUsed: app.stats?.ctxUsed ?? null, ctx: app.ctx ?? null },
      // what fills the context and how it grew, for the model menu's Context view (ctx-parts.mjs)
      ...ctxDetailOf(self, app),
      // this Mac's memory for the window's box (mac-memory.mjs memOf); between redraws each reading comes as 'mem'
      mem: memOf(app.mac),
      // the last reply's changed files, for the workbench's review (bridge-wb.mjs)
      wbTurn: working ? null : wbTurn(self),
      // how the last request ended and the last problem since your last message, for the tab's colour (server.mjs alertOf)
      outcome: outcomeOf(app.items),
      // the saved conversation's id once it has one (its first message), so a sleeping tab picks it up again (server.mjs)
      session: self?.sessionRef?.current?.title ? self.sessionRef.current.id ?? null : null,
    };
  }

  // Each redraw: the newest state, sent once the burst settles (SEND_MS), never more often.
  function stepsOf(raws) {
    const out = {};
    for (const [k, x] of raws) {
      let j = stepJson.get(x);
      if (!j) { j = JSON.stringify(stepView(x)); stepJson.set(x, j); }
      if (sentSteps.get(k) !== j) { sentSteps.set(k, j); out[k] = JSON.parse(j); }
    }
    return out;
  }
  function publish(app, own) {
    self = own;
    last = app;
    // /settings typed: the pop-up opens in its place (/permissions' own list, the same kind, has a title)
    if (app.picker?.kind === 'settings' && !app.picker.title) { own.setPicker?.(null); send({ t: 'set-ask' }); }
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      try {
        const s = state(last);
        if (s.order) sentOrder = s.order.join('\n');
        send(s);
      } catch (e) { send({ t: 'error', text: String(e?.stack ?? e).slice(0, 2000) }); }
    }, SEND_MS);
  }
  // The agent's event feed (agent/feed.mjs) beside the screen's state: each event as { t: 'feed', e }, so the window can
  // draw from the agent's own events rather than the terminal's drawing. → a function that stops it.
  const feed = (agent) => attachFeed(agent, (line) => { const e = readFeedLine(line); if (e) send({ t: 'feed', e }); });
  // A new reading of this Mac's memory (panels-machine.mjs, every 5 s): to the window's box at once, without a redraw.
  // Only while the link is up: the next state carries the newest anyway.
  const mem = (m) => { if (open) watch.reading(m).catch(() => {}); };
  return { publish, feed, mem, close: () => { closed = true; clearTimeout(redial); try { sock.end(); } catch {} }, get open() { return open; } };
}

// How the conversation stands since your last message (10 Dec 2026, the owner: "red for when there is an error or issue
// that stops the chat, yellow when it needs my attention and green when its done"): the request's end line (its reason:
// done, error, stuck, limit, interrupted, declined; app-run.mjs turn-end) and the newest red note, such as "Could not start
// the model" or "The model server keeps stopping", which stop the chat without a request's end. Each by its item's key, so
// the window tells a new one from one it has already seen. → { end, fault }, each null when there is none.
export function outcomeOf(items) {
  let end = null;
  let fault = null;
  const list = Array.isArray(items) ? items : [];
  for (let i = list.length - 1; i >= 0 && !(end && fault); i--) {
    const it = list[i];
    if (it?.type === 'user') break;
    if (!end && it?.type === 'done') end = { key: String(it.key ?? i), reason: it.reason ?? 'done', text: it.text ? String(it.text).slice(0, 200) : null };
    if (!fault && it?.type === 'note' && it.tone === 'error') fault = { key: String(it.key ?? i), text: String(it.text ?? '').replace(/\s+/g, ' ').slice(0, 200) };
  }
  return { end, fault };
}

// The Claude API's usage for the title bar's pill beside the model (12 Oct 2026): the footer's words ("$43.16 left",
// usageChip) and its tone, and the numbers of the /usage card (claude-usage.mjs usageNow). null off the Claude API.
export function usageOf(u) {
  if (!u) return null;
  const tone = u.capped ? 'bad' : u.low ? 'bad' : u.pace?.beforeReset ? 'warn' : null;
  const lim = (p) => (p ? { limit: p.limit, remaining: p.remaining, reset: p.reset } : null);
  return {
    text: textOf(usageChip(u)), tone, capped: Boolean(u.capped), modelName: u.modelName ?? null,
    left: u.left, cap: u.cap, spent: u.spent, own: Boolean(u.ownLimit), tier: u.tier ?? null, tierCap: u.tierCap ?? null,
    balance: u.balance ? { usd: u.balance.usd, at: u.balance.at, since: u.balance.since, days: u.balance.days, stale: u.balance.stale } : null,
    month: u.monthName, resetsOn: u.resetsOn, today: u.today?.usd ?? 0, window: u.window ?? 0, last14: u.last14 ?? [],
    perDay: u.pace?.perDay ?? 0, runsOut: u.pace?.runsOut ?? null, beforeReset: Boolean(u.pace?.beforeReset),
    source: { kind: u.source?.kind ?? 'meter', usd: u.source?.usd ?? null, at: u.source?.at ?? null, since: u.source?.since ?? 0, days: u.source?.days ?? null, stale: Boolean(u.source?.stale) },
    limits: u.limits ? { at: u.limits.at, requests: lim(u.limits.requests), input: lim(u.limits.input), output: lim(u.limits.output) } : null,
    // the account of the key in use (claude-usage.mjs): being checked (a new key), its id's end, and this month's
    // dollars from before accounts were kept, not counted
    account: u.account ? { pending: Boolean(u.account.pending), orgEnd: u.account.orgEnd ?? null, earlier: u.account.earlier ?? 0, name: u.account.name ?? '', own: Boolean(u.account.own) } : null,
    // your keys by name (app-claude-keys.mjs), for the account box left of the model: never a key, only its last four
    keys: (u.keys ?? []).map((k) => ({ n: k.n, id: k.id, name: k.name ?? '', end: k.end ?? '', orgEnd: k.orgEnd ?? null, month: k.month ?? null, inUse: Boolean(k.inUse), checking: Boolean(k.checking) })),
  };
}

// Context and memory for the same pill on a model that costs nothing (12 Oct 2026, the owner: "ensure remote models
// from another service show context and memory here / same for local models / since those are free"): how full the
// conversation's context is, and the memory: the Mac's for a model on this Mac (and what the model holds), the
// service's GPU for one on Ollama (its /api/ps, as the footer's gauge). null on the Claude API (its pill is the month's
// dollars, usageOf) and with --url.
// A model on a service has no context size of its own until it has loaded there (App.jsx: the 32k planned for
// stands in): none is said then.
export function meterOf(app) {
  const ms = app?.modelState;
  if (!ms || app.usage) return null;
  const st = app.stats ?? {};
  const unsure = ms.remote && (ms.state === 'connecting' || ms.state === 'loading');
  const ctx = unsure ? null : app.ctx ?? st.ctx ?? null, ctxUsed = st.ctxUsed ?? null;
  const sv = ms.remote && app.server?.loaded ? app.server : null;
  const m = !ms.remote && app.mac ? app.mac : null;
  return {
    remote: Boolean(ms.remote), state: ms.state ?? 'on', name: ms.name ?? app.modelName ?? null, where: ms.where ?? null,
    ctx, ctxUsed, pct: ctx && ctxUsed != null ? Math.min(100, Math.max(0, Math.round((ctxUsed / ctx) * 100))) : null, ctxWord: ctxWord(ctx),
    modelGb: ms.gb ?? null,
    mac: m ? { used: gib(macUsed(m)), total: gib(m.total), pressure: pressureWord(m) } : null,
    gpu: sv ? { size: sv.size ?? null, vram: sv.vram ?? null, pct: sv.gpuPct ?? null, until: sv.until ?? null, ms: sv.ms ?? null } : null,
    tps: st.tps ?? null, ttft: st.ttft ?? null, speeds: (st.speeds ?? []).slice(-8),
    // /context's meter and sizes (7 Dec 2026, "A1 · Meter"): the pop-up changes the window with them (act ctx-set).
    win: app.ctxWin ?? null,
  };
}

// How the model stands, for the window's status line and the dot in its title bar (18 Oct 2026, the owner: the window
// said Ready for the ~12 s a model on the service was still loading, where the terminal's footer said so): App.jsx's
// modelState, null with --url.
export function modelNowOf(ms) {
  if (!ms) return null;
  return { remote: Boolean(ms.remote), state: ms.state ?? 'on', name: ms.name ?? null, where: ms.where ?? null, gb: ms.gb ?? null };
}

// The start page's thinking (18 Oct 2026, the owner: "it should say thinking on"): a model with steps says its effort
// ("high effort"); one that only thinks or not says so ("thinking on"; "no thinking" for one that cannot). The level's
// label, lower case (models/registry.mjs thinkingLevel, models/runtime/remote.mjs remoteLevels); null while not known
// (start.jsx knownOf: a model on a service that has not answered yet).
export function effortWords(level) {
  if (!level) return null;
  if (level === 'on' || level === 'off') return `thinking ${level}`;
  if (level === 'none') return 'no thinking';
  return `${level} effort`;
}

export const windowBridge = makeBridge();
// The socket is this app's alone (14 Oct 2026, a screen recording of the window flashing): read once above, it is
// taken out of the env, so what the app starts (its commands, the tests it runs, a coding typed in Bash) never
// connects too. Each copy that did was a new connection, and the window (server.mjs) took it for the app started
// again: it dropped the conversation, showed the raw terminal for a moment, then took that copy's drawing.
// Its key goes too; a copy that still has the socket (one started before this fix) is not heard without it.
// Bun.spawn with no env of its own still hands a child what was taken out here: start an app copy with { env }.
delete process.env.HEARTH_CODE_WINDOW_SOCK;
delete process.env.HEARTH_CODE_WINDOW_KEY;
