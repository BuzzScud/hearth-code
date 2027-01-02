// The window's panels, this Mac's memory, the service's models and saving the session (app-panels.mjs puts the parts together).
// Moved from app-panels.mjs word for word; a name from another part is read through own.
import { preloadOllama, endpointOf, ollamaPs, OPEN_KEEP, OPEN_KEEP_MS, thinkingLevel } from '../../../models/index.mjs';
import { saveSession, lastSessionSave, noteSessionSave } from './store.mjs';
import { macMemory } from './mac-memory.mjs';
import { windowBridge } from '../window/bridge.mjs';

export function panelsMachine(self, own) {
  // This Mac's memory, read every 5 s (a few ms): the footer's chip and the window's memory box, whatever the model
  // runs on.
  const readMacMemory = () => {
    // the first reading comes with the app's start (cli.mjs opts.macMem): none off a Mac, and none in a test's own app
    if (!self.opts.macMem) return;
    windowBridge?.mem?.(self.opts.macMem);
    const id = setInterval(() => {
      const m = macMemory();
      if (!m) return;
      const prev = self.macRef.current;
      self.macRef.current = m;
      // the window's box takes every reading as it comes; the terminal is drawn again only for a new pressure
      windowBridge?.mem?.(m);
      if (!prev || prev.level !== m.level) self.redrawMac((n) => n + 1);
    }, Number(process.env.HEARTH_CODE_MAC_EVERY) || 5000); // ms; the tests read it faster
    return () => clearInterval(id);
  };
  const readServicePs = () => {
    self.psRef.current = null;
    if (!self.psConn) return;
    const name = self.model.remote.model;
    let on = true;
    const read = async () => {
      const p = await ollamaPs({ url: self.psConn.url, model: name }).catch(() => null);
      if (!on) return;
      const prev = self.psRef.current;
      self.psRef.current = p;
      const spill = (x) => (x?.loaded ? (x.gpuPct ?? 100) < 100 : null);
      if (!prev || spill(prev) !== spill(p) || Boolean(prev.loaded) !== Boolean(p?.loaded)) self.redrawPs((n) => n + 1);
      // Keep loaded "while open": with less than two thirds of OPEN_KEEP left, the model is kept
      // another OPEN_KEEP (an empty request at the context the replies use, so nothing loads again),
      // and so is one kept for ever (keep_alive -1, an older version's). One the service already let
      // go of is not loaded back from here: the next reply does that.
      // Only while the window is still on this service: a look already under way as it went back to
      // this Mac (leaveService) would load the model it has just let go.
      const ep = endpointOf(self.psConn.url);
      const left = p?.loaded && p.until ? Date.parse(p.until) - Date.now() : NaN;
      if (self.remoteRef.current.conn === self.psConn && ep?.keepAlive === OPEN_KEEP && !ep.hearth && (left < OPEN_KEEP_MS * 2 / 3 || left > 24 * 3600_000)) {
        self.renewRef.current = preloadOllama({ url: self.psConn.url, model: name, numCtx: ep.numCtx ?? null, keepAlive: OPEN_KEEP, timeoutMs: 10_000 }).catch(() => {}).finally(() => { self.renewRef.current = null; });
      }
    };
    // Once a service, then every 30 s; not again on hearth, and a service that gives no answer is asked half as often each
    // time, every 5 minutes at the least often.
    const every = Number(process.env.HEARTH_CODE_PS_EVERY) || 30_000; // ms; the tests read it faster
    let wait = every, id = null;
    const next = () => { if (!on) return; id = setTimeout(async () => { await read(); wait = self.psRef.current ? every : Math.min(wait * 2, Math.max(every, 300_000)); next(); }, wait); };
    read().then(() => { if (!endpointOf(self.psConn?.url)?.hearth) next(); });
    return () => { on = false; clearTimeout(id); };
  };

  const saveNowFn = () => {
    const s = self.sessionRef.current;
    if (!s.title) return;
    // lessons: what happened in each turn, for the memory's review at night.
    const slimImages = (m) => (m.images ? { ...m, images: m.images.map(({ data, ...rest }) => rest) } : m);
    // What was pushed but not drawn yet (pushFn adds it a moment later, and s.items follows only after the render).
    // The save as a reply ends ran before its answer and end line were drawn, so a conversation opened again showed
    // it without its last answer. One not drawn in 5 s was dropped on purpose.
    const drawn = new Set(s.items.map((it) => it.key));
    s.pending = (s.pending ?? []).filter((p) => !drawn.has(p.it.key) && Date.now() - p.at < 5000);
    const items = [...s.items, ...s.pending.map((p) => p.it).filter((it) => it.type !== 'welcome')];
    // its Effort (the level's id), so it opens again at it (app-run.mjs resumeSession)
    let level = null;
    try { level = (self.agent.model?.thinkingLevels ?? []).length > 1 ? thinkingLevel(self.agent.model, self.agent.thinking, self.agent.effort)?.id ?? null : null; } catch { level = null; }
    try { saveSession(self.cwd, s.id, { title: s.title, messages: self.agent.messages.map(slimImages), items: items.slice(-300), mode: self.agent.mode, ...(level ? { level } : {}), lessons: self.agent.lessons, open: s.open ?? [], ...self.agent.toolsSaved() }); } catch (e) {
      // Said once a reason (it is tried again at every step), and kept for the line the window ends with (cli.jsx).
      const why = e?.message ?? String(e);
      if (lastSessionSave() !== why) self.push({ type: 'note', text: `This conversation could not be saved: ${why}. /resume will not have what came since.`, tone: 'warn' });
      noteSessionSave(why);
    }
  };
  return { readMacMemory, readServicePs, saveNowFn };
}
