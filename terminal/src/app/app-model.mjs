// The window's model (App.jsx): /model's picker and its choices, the hub, switching models, a copy of a
// project's files and putting it back, the limits a model runs with and its own Effort.
// The functions are the App's own, moved here word for word: the App's names (and App.jsx's) are read through
// self, which App makes at each render, so a function sees the values of the render that made it.
import { pane } from './settings-pane.mjs';
import { homedir } from 'node:os';
import { primeRows } from './screen.jsx';
import { isHomeFolder } from '../agent/prompt.mjs';
import { thinkingLevel, modelById, MODELS, DEFAULT_MODEL, remoteLabel, setEndpoint, endpointOf, OPEN_KEEP, sourceOf } from '../../../models/index.mjs';
import { copyAt, registerWindow, projectOf, othersIn, keptCopies, unregisterWindow, copyChanges, removeCopy, makeCopy, changeLines, putBack } from './copies.mjs';
import { startHub } from './hub-server.mjs';
import { MODE_OPTIONS } from './help.mjs';
import { loadSettings, saveService } from './store.mjs';
import { startModeFor } from './perm-store.mjs';
import { modeWord } from './perms.mjs';
import { modelWithLimits, readLimits, OWN_ROWS, ownOf, limitChanges, applyLimits } from './limits.mjs';
import { tildeOf, IDLE, BIG_WORDS, windowRemote } from './app-common.mjs';
import { troubleOf, HEARTH_KEYS_AT } from './connections.mjs';

export function modelPart(self) {
  // /model's Effort row is the highlighted model's own levels. The level you chose is kept by name (levelId, on), so
  // moving the cursor never changes it; a model without it shows its nearest (thinkingLevel: Medium is High there). A
  // remote's row has no levels: the model in use's.
  const pickModelOf = (pk) => { const m = pk.models[pk.index]; return m?.thinkingLevels ? m : self.model; };
  const pickLevels = (pk) => pickModelOf(pk).thinkingLevels ?? [];
  const pickLevel = (pk) => thinkingLevel(pickModelOf(pk), pk.on, pk.levelId);
  const listOtherWindows = () => {
    if (process.env.HEARTH_CODE_WINDOWS === 'off') return undefined;
    // A moment after the window opens (git is asked which project this is): nothing typed meanwhile waits on it.
    const t = setTimeout(() => {
      let kept = [];
      try {
        const m = copyAt(self.opts.cwd);
        if (m) { self.copyRef.current = m; self.setInCopy(true); registerWindow(self.opts.cwd, { copyOf: m.original }); }
        else {
          const p = projectOf(self.opts.cwd);
          registerWindow(self.opts.cwd);
          self.othersRef.current = othersIn(p.root);
          kept = keptCopies(p.root);
        }
      } catch {}
      if (self.othersRef.current.length && !isHomeFolder(self.opts.cwd)) {
        // Already answering a message typed at once: said in a line instead of asked.
        if (self.agent.busy) self.push({ type: 'note', text: 'Another window is also working in this folder. /copy gives this window its own copy.', tone: 'warn' });
        else openChoice('same-folder');
      }
      else if (kept.length) self.push({ type: 'note', text: `A window that closed earlier left changes in its own copy, not yet put back: open a window in ${tildeOf(kept[0].work)} and type /copy.`, tone: 'warn' });
    }, 300);
    // The window closes: its file goes, and so does its copy when nothing is left to put back.
    let tidied = false;
    const tidy = () => {
      if (tidied) return;
      tidied = true;
      self.remoteFnRef.current.unloadOnQuit?.();
      unregisterWindow();
      const m = self.copyRef.current;
      if (!m) return;
      try { if (!copyChanges(m).changes.length) removeCopy(m); } catch {}
    };
    process.once('exit', tidy);
    // The app closes (quit) before the process ends: tidy then.
    return () => { clearTimeout(t); process.off('exit', tidy); tidy(); };
  };
  const pushFn = (...its) => {
    if (pane.take) { pane.take(its); return; } // the window's Settings pop-up shows it instead (settings-pane.mjs)
    // The App tool's command (app-self.mjs) listens for the notes it causes.
    if (self.tapRef?.current) for (const it of its) if (typeof it.text === 'string') self.tapRef.current.push(it.text);
    const fold = its.filter((it) => it.type === 'note' && it.fold);
    let list = its.filter((it) => !(it.type === 'note' && it.fold));
    if (fold.length) self.heldNotes.current.push(...fold.map((it) => it.text));
    if (!list.length) return;
    if (self.heldNotes.current.length) { list = [{ type: 'note', tone: 'dim', text: self.heldNotes.current.join(' · ') }, ...list]; self.heldNotes.current = []; }
    if (self.railOn.current && self.pre.current && list.some((it) => it.type !== 'machine')) {
      list = [{ type: 'machine', ...self.pre.current }, ...list];
      self.pre.current = null;
      self.setLive((l) => ({ ...l, pre: null }));
    }
    const made = list.map((it) => ({ key: `i${++self.seq}`, ...(self.railOn.current && it.rail === undefined ? { rail: true } : {}), ...it }));
    // Kept on the conversation until drawn, so a save before then has them too (panels-machine.mjs saveNowFn).
    const s = self.sessionRef.current;
    if (s) (s.pending ??= []).push(...made.map((it) => ({ it, at: Date.now() })));
    queueMicrotask(() => {
      try { primeRows(made, self.measure.current); } catch {}
      self.setItems((xs) => [...xs, ...made]);
    });
  };
  const fold = (f) => { const s = self.folds.current; s.list.push(f); if (s.list.length > 50) s.list.shift(); s.back = 0; };

  const flashFn = (text, ms = 2000) => { self.setNotice(text); setTimeout(() => self.setNotice((n) => (n === text ? null : n)), ms); };

  const setModeFn = (m) => { self.agent.mode = m; self.setModeState(m); };

  // The menus that /mode, /meters and /mouse open when typed alone: a title, a line
  // on what it sets, the options with what each does, the one in use.
  // applyChoice is also what the typed forms use, so both say the same.
  // (/effort opens the Effort and limits panel instead: openEffortLimits.)
  const choiceMenu = (id) => {
    if (id === 'memory-save') {
      // Asked at a start about what the last window's second look found, or after a task.
      const again = self.pendingSaveRef.current?.again;
      return { title: 'Remember for next time?', blurb: again ? 'What the last window found when it read the conversation again is listed above. /memory undo takes a save back.' : 'What hearth code learned in that task is listed above. /memory undo takes a save back.', what: 'memory', current: 'save', options: [{ id: 'save', label: 'Save', note: 'read at every start from now on' }, { id: 'skip', label: 'Skip', note: 'not saved, and not offered again; /update memory still saves it if you ask' }] };
    }
    // Archive or delete a conversation (the home page's rows): yes or no, the one picked from the
    // conv-action picker (its id and label kept in convActionRef).
    if (id === 'archive-conv') {
      const t = self.convActionRef.current;
      return { ask: true, title: `Archive “${t?.label ?? 'the conversation'}”?`, blurb: '', what: 'the conversation', current: 'yes', options: [
        { id: 'yes', label: 'Archive it', recommended: true, note: 'moved to archive/; /archived brings it back' },
        { id: 'no', label: 'No, leave it', note: 'stays in the list' },
      ] };
    }
    if (id === 'delete-conv') {
      const t = self.convActionRef.current;
      return { ask: true, title: `Delete “${t?.label ?? 'the conversation'}”?`, blurb: '', what: 'the conversation', current: 'no', options: [
        { id: 'yes', label: 'Delete it', note: 'gone for good' },
        { id: 'no', label: 'No, leave it', recommended: true, note: 'stays in the list' },
      ] };
    }
    if (id === 'startmode') {
      const st = startModeFor(self.agent.cwd);
      const now = st && !st.here ? ` Now it starts in ${modeWord(st.mode)}, saved ${st.where === 'everywhere' ? 'for every folder' : `for ${st.key.replace(homedir(), '~')}`}.` : '';
      return { title: 'Start-up mode', blurb: `What hearth code starts in for ${self.agent.cwd.replace(homedir(), '~')}, saved for this folder; /mode and shift+tab change this conversation, and with nothing saved a window starts in the mode the last one was left in.${now}`, what: 'startmode', current: st?.here ? st.mode : 'reset', options: [...MODE_OPTIONS, { id: 'reset', label: 'Not saved', note: 'use the one saved above it or for every folder, else the last window\'s mode' }] };
    }
    if (id === 'mode') return { title: 'Mode', blurb: 'How hearth code asks before it changes things. For this conversation; shift+tab switches too.', what: 'mode', current: self.agent.mode, options: MODE_OPTIONS };
    // Two windows in one project (copies.mjs): asked as a window opens there, and when its copy changed files.
    if (id === 'same-folder') {
      const o = self.othersRef.current[0];
      const when = o?.at ?? o?.started;
      const mins = when ? Math.max(1, Math.round((Date.now() - Date.parse(when)) / 60_000)) : null;
      return { title: self.othersRef.current.length > 1 ? `${self.othersRef.current.length} other windows are already working in this folder` : 'Another window is already working in this folder',
        blurb: o?.task ? `It is working on "${o.task}"${mins ? ` (${mins} min ago)` : ''}.` : 'It has not been given a task yet.', what: 'this folder', current: null, options: [
          { id: 'copy', label: 'Work in my own copy', note: 'both windows can change files safely; I ask before putting my changes back' },
          { id: 'share', label: 'Share this folder', note: 'both change the same files, so one window can overwrite the other\'s work' },
        ] };
    }
    if (id === 'copy-back') {
      const list = self.copyAsk.current.lines ?? [];
      const word = list.length === 1 ? 'file' : 'files';
      return { title: `This window worked in its own copy and changed ${list.length} ${word}`,
        blurb: `${list.slice(0, 6).map((l) => `${l.path} ${l.status === 'D' ? 'removed' : `+${l.add} −${l.del}${l.status === 'A' ? ' new file' : ''}`}`).join(' · ')}${list.length > 6 ? ` · and ${list.length - 6} more` : ''}`, what: 'the changes', current: null, options: [
          { id: 'back', label: 'Put them back into the real folder', note: `into ${tildeOf(self.copyRef.current?.original ?? '')}; a file the other window also changed is merged` },
          { id: 'show', label: 'Show me the changes first', note: 'the lines that changed, then this question again' },
          { id: 'later', label: 'Not now', note: 'the copy stays; /copy brings this question back' },
        ] };
    }
    if (id === 'copy-conflict') {
      const c = self.copyAsk.current.conflicts ?? [];
      return { title: `${c.length === 1 ? '1 file was' : `${c.length} files were`} changed in both windows: ${c.slice(0, 3).join(', ')}${c.length > 3 ? '…' : ''}`,
        blurb: 'The same lines changed here and in the real folder, so these were not put back. The rest went back.', what: 'those files', current: null, options: [
          { id: 'leave', label: 'Leave those as they are', note: 'the real folder keeps its version; /copy asks again later' },
          { id: 'mine', label: 'Use this window\'s version for those', note: 'overwrites the other window\'s change in those files' },
        ] };
    }
    // Save only kept a service that can connect: connect now? (asked as the app's questions are).
    if (id === 'remote-saved') {
      const a = self.savedAskRef.current ?? {};
      return { ask: true, title: a.again ? `Connect to ${a.label} again now, with the changes?` : `Connect to ${a.label} now?`, blurb: '', what: 'the remote', current: null, escWord: 'not now', options: [
        { id: 'connect', label: 'Connect now', recommended: true, note: `checks it answers, then this window uses ${a.model ?? 'it'} there` },
        { id: 'later', label: 'Not now', note: `it stays saved: /remote ${self.remoteWord(a.source)} connects it any time` },
      ] };
    }
    // A reply that ended because your hearth account has no tokens left (app-usage.mjs): a plan, or wait?
    if (id === 'hearth-tokens') return self.tokensChoice();
    // A connect that would move Main: this window only, or every window.
    if (id === 'remote-scope') {
      const r = self.remoteRef.current.pendingScope ?? {};
      const there = `${r.model || 'its model'} · ${remoteLabel(r)}`;
      const main = self.mainNow()?.label ?? 'Main';
      return { ask: true, title: `Use ${there} in which windows?`, blurb: '', what: 'the remote', current: null, escWord: 'not now', options: [
        { id: 'window', label: 'Just this window', recommended: true, note: `this window and all its jobs run there; other windows stay on ${main}` },
        { id: 'all', label: 'Every window', note: 'it becomes Main: every window on this Mac moves there from its next step' },
      ] };
    }
    // A new window whose saved set-up is not where Main is: where it starts.
    if (id === 'start-where') {
      const r = self.settings.remote ?? {};
      const main = self.mainNow();
      return { ask: true, title: 'Where should this window start?', blurb: '', what: 'the start', current: null, escWord: 'Main', options: [
        { id: 'main', label: `On Main: ${main?.label ?? 'Main'}`, recommended: true, note: 'where the other windows are' },
        { id: 'window', label: `Just this window on ${r.model || 'the model'} · ${remoteLabel(r)}`, note: 'where the last connect went; other windows stay on Main' },
        { id: 'all', label: `Every window on ${r.model || 'the model'} · ${remoteLabel(r)}`, note: 'it becomes Main: every window on this Mac moves there from its next step' },
      ] };
    }
    if (id === 'remote-down') {
      const why = self.remoteRef.current.why ?? 'it did not answer';
      const r = windowRemote(self, { tried: true }) ?? self.settings.remote;
      const where = remoteLabel(r);
      const t = troubleOf(why);
      // a key the service refused said "not answering", with Try again first and no way to paste a new key.
      if (t.kind === 'key') {
        const name = sourceOf(r) === 'hearth' ? 'hearth' : 'The service';
        return { title: `${name} ${t.big === 'Refused its key' ? 'refused its key' : t.big === 'Its key is missing' ? 'has no key in the Keychain' : 'needs a key'} · ${where}`, blurb: `${why[0].toUpperCase()}${why.slice(1)}. ${/not accepted/.test(why) ? 'It answered, so the address is right: only the key is wrong. ' : ''}Nothing changes until a new key works.`, what: 'the remote', current: null, options: [
          { id: 'newkey', label: t.fix, note: sourceOf(r) === 'hearth' ? `make one at ${HEARTH_KEYS_AT}` : 'checked first, kept only when it works' },
          { id: 'retry', label: 'Try again', note: 'if the key was put right on the service' },
          { id: 'edit', label: 'Open /connections', note: 'every service, key and tool, and how each is' },
        ] };
      }
      return { title: `The remote model is not answering · ${where}`, blurb: `${why[0].toUpperCase()}${why.slice(1)}.`, what: 'the remote', current: null, options: [
        { id: 'retry', label: 'Try again', note: 'connect to it again' },
        { id: 'edit', label: 'Open /connections', note: 'every service and how each is; enter on it changes its address, key or how it connects' },
      ] };
    }
    // /model on a service: a model that cannot use tools is picked only after a yes (the user's pick).
    if (id === 'service-chat-only') {
      const m = self.chatOnlyRef.current?.m;
      return { title: `${m?.id ?? 'This model'} cannot use tools`, blurb: 'On it hearth code can only answer in words: no file reads, edits, commands or searches. The chat stays, and /model switches back.', what: 'the model', current: 'stay', options: [
        { id: 'stay', label: `Stay on ${self.model.remote?.model ?? self.model.name}`, note: 'nothing changes' },
        { id: 'switch', label: `Switch to ${m?.id ?? 'it'} anyway`, note: 'it answers in words only; its settings come next' },
      ] };
    }
    if (id === 'mouse') return { title: 'Mouse in the prompt box', blurb: 'Drag over the text you are typing to highlight it: copied at once, delete removes it, typing replaces it. A click on the model’s label in the footer starts or stops it. The conversation’s text stays Terminal’s: rest the pointer on it, then drag. Kept for next time.', what: 'the mouse', current: self.S.current.mouse ? 'on' : 'off', options: [{ id: 'on', label: 'On', note: 'click, drag to highlight, double click for a word, triple click for the whole prompt, click the model’s label' }, { id: 'off', label: 'Off', note: 'the mouse stays Terminal’s; option+click and ctrl+t still work' }] };
    return { title: 'Status bar', blurb: 'Model, speed, memory and effort on one line under the prompt. Kept for next time.', what: 'the status bar', current: self.S.current.meters ? 'on' : 'off', options: [{ id: 'on', label: 'On', note: 'show it under the prompt' }, { id: 'off', label: 'Off', note: 'hide it; /stats has the numbers' }] };
  };
  // The hub in the browser (/weights, /docs, /help): one small server per
  // window, closed with it. Answers { server, url } or null after a warning.
  // extra: more of the hub's address (/test: run=1, the model and test to pick).
  const openHub = (tab, extra = {}) => {
    // The design style picked on the Instructions page: this window uses it from the next page request, as /design style does.
    const onDesign = (next) => { self.settings.design = next; if (self.agentRef.current) self.agentRef.current.designSaved = next; };
    // A Thinking level picked on the hub's Tune tab: this window's for that model (another window keeps its own), in use
    // from its next step when it is the model in use.
    const onLevel = (name, id) => {
      if (self.agent?.model?.remote?.model !== name) { if (self.levelsRef) self.levelsRef.current[name] = id; return; }
      useLevel(id);
      const lv = (self.agent.model.thinkingLevels ?? []).find((l) => l.id === id);
      if (lv) self.push({ type: 'note', text: `Thinking ${lv.label}, picked in the hub: in use from the next step.`, tone: 'dim' });
    };
    try { self.weightsRef.current ??= startHub({ onDesign, onLevel, cwd: self.cwd }); } catch (e) { self.push({ type: 'note', text: `Could not start the hub: ${e.message}`, tone: 'warn' }); return null; }
    const more = Object.entries(extra).filter(([, v]) => v != null && v !== '').map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join('');
    const url = `${self.weightsRef.current.url}?tab=${tab}${more}`;
    if (!process.env.HEARTH_CODE_NO_OPEN) Bun.spawn(['open', url], { stdout: 'ignore', stderr: 'ignore' });
    return { server: self.weightsRef.current, url };
  };
  const openChoice = (id) => { const c = choiceMenu(id); self.setPicker({ kind: 'choice', id, ...c, index: Math.max(0, c.options.findIndex((o) => o.id === c.current)) }); };

  // ---- Several windows in one project (copies.mjs) ----
  // Makes this window's own copy and moves it there (its tests, its AGENTS.md, its commands).
  const startCopy = () => {
    self.push({ type: 'note', text: 'Making your own copy of this folder…', tone: 'dim' });
    setTimeout(async () => {
      try {
        const m = makeCopy(self.agent.cwd);
        self.agent.moveTo(m.work);
        try { await self.agent.rewind?.whenMoved(); } catch {}
        self.copyRef.current = m;
        self.setInCopy(true);
        registerWindow(m.work, { copyOf: m.original });
        self.push({ type: 'note', text: `Working in your own copy now (${m.kind === 'worktree' ? 'a git worktree' : 'a copy of the folder'} at ${tildeOf(m.work)}). When a request changes files, I ask before putting them back into ${tildeOf(m.original)}.`, tone: 'dim' });
      } catch (e) {
        self.push({ type: 'note', text: `Could not make a copy: ${e.message}. This window shares the folder.`, tone: 'warn' });
      }
    }, 30);
  };
  // After a request (or /copy): the copy's changes not yet put back, asked about once per set.
  // force: ask even about changes already answered with "Not now".
  const askCopyBack = ({ force = false } = {}) => {
    const m = self.copyRef.current;
    if (!m) return false;
    let changes;
    try { changes = copyChanges(m).changes; } catch (e) { self.push({ type: 'note', text: `Could not look at the copy: ${e.message}.`, tone: 'warn' }); return false; }
    if (!changes.length) return false;
    const key = changes.map((c) => `${c.path}:${c.to}`).join('|');
    if (!force && key === self.copyAsk.current.key) return false;
    self.copyAsk.current = { ...self.copyAsk.current, key, changes, lines: changeLines(m, changes) };
    openChoice('copy-back');
    return true;
  };
  const doPutBack = (opts2 = {}) => {
    const m = self.copyRef.current;
    if (!m) return;
    let r;
    try { r = putBack(m, opts2); } catch (e) { self.push({ type: 'note', text: `Could not put the changes back: ${e.message}. They stay in the copy.`, tone: 'error' }); return; }
    const n = r.applied.length;
    if (n) self.push({ type: 'note', text: `Put ${n === 1 ? '1 file' : `${n} files`} back into ${tildeOf(m.original)}${r.merged.length ? ` (${r.merged.length} merged with the other window's changes)` : ''}.`, tone: 'dim' });
    self.copyAsk.current.key = null;
    if (r.conflicts.length) { self.copyAsk.current.conflicts = r.conflicts; setTimeout(() => openChoice('copy-conflict'), 60); }
  };

  // ---- /remote: the model on another machine (remote-form.mjs, models/runtime/remote.mjs) ----
  // To the remote: connect first (the tunnel when it goes by SSH, the key from
  // the Keychain, the check), and only then let the model on this Mac go.
  // One that does not answer changes nothing when this Mac's model is running;
  // at the start (none running) it asks what to do (remote-down).
  // Big-model mode (models/runtime/remote.mjs): /effort's Steps, Tries and Command output start
  // from the model in use, so a switch to or from a big model on a service moves them; what /effort
  // saved still wins. A model on a service with its own settings (/model's menu) has its own rows
  // and its own Effort; the next model has its own, or the shared ones again. Called before
  // agent.model is set; says so when the mode or the settings come or go.
  const relimit = (m) => {
    const was = self.limitsRef.current;
    const fresh = readLimits({ ...loadSettings(self.opts.cwd), remote: self.settings.remote }, m);
    // Who decides moves too: a big model on a service decides for itself (BIG_HARNESS), unless /effort saved one.
    // Its own instructions (/tune) are its own: none of the model before it.
    const { notes: _n, notesOf: _o, toolsOff: _t, ...kept } = was;
    const next = { ...kept, ...Object.fromEntries(OWN_ROWS.map((id) => [id, fresh[id]])), way: fresh.way, preset: fresh.preset, ...(fresh.notes || fresh.toolsOff ? { notes: fresh.notes, toolsOff: fresh.toolsOff, notesOf: fresh.notesOf } : {}) };
    const name = m.remote?.model ?? m.name;
    const own = m.remote ? ownOf(self.settings, m.remote.model) : null;
    ownLevel(m, own);
    const moved = limitChanges(was, next);
    if (!moved.length) return;
    self.limitsRef.current = next;
    applyLimits(self.agent, next);
    const list = moved.map((c) => `${c.label} ${c.from} → ${c.to}`).join(' · ');
    // Big-model mode's note is one of the start's: a line, the new values only.
    const brief = moved.map((c) => BIG_WORDS[c.id]?.(c.to) ?? `${c.label.toLowerCase()} ${c.to}`).join(', ');
    self.push({ type: 'note', text: m.harness
      ? `Big-model mode for ${name}${own?.limits ? ' (its own settings)' : ''}: ${brief}, ${m.harness.read.whole}-line reads · /effort`
      : own?.limits ? `${name}’s own settings: ${list}. /effort changes them.`
        : self.agent.model?.harness ? `Big-model mode off: ${list}.` : `The shared settings again: ${list}.`, tone: 'dim' });
  };
  // Keep loaded (/effort's Model rows): how long the service keeps the model after each request
  // (open: OPEN_KEEP, asked again while this window is open, so it goes once it closes), carried by
  // every request to it.
  const applyKeep = (values = self.limitsRef.current) => {
    const conn = self.remoteRef.current.conn;
    if (!conn?.info?.ollama) return;
    setEndpoint(conn.url, { ...endpointOf(conn.url), keepAlive: typeof values.keepLoaded === 'number' ? values.keepLoaded : OPEN_KEEP });
  };
  // A model's Effort as it comes into use, from its next reply. A model on /remote: this window's own for it (what it
  // picked, or what it started on: --level, a new chat's tab or a restart), else the last one picked in any window (/model's menu, /effort), else its default,
  // thinking on unless it cannot think (remoteModel); --think or --no-think at the start win over the default. What it
  // takes stays this window's: a reconnect or a switch back to it keeps it, whatever another window picked since. Back
  // on this Mac: the shared one again. Nothing is saved here: only a level you pick is.
  const ownLevel = (m, own) => {
    const levels = m.thinkingLevels ?? [];
    const name = m.remote?.model, mine = name ? self.levelsRef?.current?.[name] ?? self.opts.level ?? null : null;
    let lv = mine && levels.length > 1 ? levels.find((l) => l.id === mine) : null;
    if (!lv) lv = own?.level && levels.length > 1 ? levels.find((l) => l.id === own.level) : null;
    if (!lv && m.remote && self.opts.thinking === undefined) lv = thinkingLevel(m, m.thinkingDefault ?? true, m.thinkingEffort);
    if (!lv && !m.remote && self.agent.model?.remote) { const s = loadSettings(self.opts.cwd); lv = thinkingLevel(m, self.opts.thinking ?? s.thinking ?? m.thinkingDefault ?? true, s.effort); }
    if (lv && name && levels.length > 1 && self.levelsRef) self.levelsRef.current[name] = lv.id;
    // (Its id is not enough: a model that cannot think has one level, the same id with thinking on or off.)
    if (lv && (lv.id !== thinkingLevel(m, self.agent.thinking, self.agent.effort).id || Boolean(lv.effort) !== Boolean(self.agent.thinking))) self.setThinking(Boolean(lv.effort), lv.effort ? lv.id : undefined, { target: null });
  };
  // Your pick of Effort for a model on /remote, kept as its own (with its own rows, if it has them).
  const saveOwnLevel = (m, lv) => {
    const name = m?.remote?.model;
    if (!name || (m.thinkingLevels ?? []).length < 2) return;
    if (self.levelsRef) self.levelsRef.current[name] = lv.id; // this window's from now on
    setOwn(name, { ...(ownOf(self.settings, name) ?? {}), level: lv.id }); // and where a new window starts
  };
  // A conversation opened again at the Effort it was saved with (app-run.mjs resumeSession), for this window only:
  // nothing is saved for other windows. A model not up yet takes it as it comes into use (ownLevel).
  const useLevel = (id) => {
    const m = self.agent?.model?.remote ? self.agent.model : self.model;
    const name = m?.remote?.model;
    if (!id || !name) return;
    const levels = m.thinkingLevels ?? [];
    if (levels.length && !levels.some((l) => l.id === id)) return; // not one of this model's levels
    if (self.levelsRef) self.levelsRef.current[name] = id;
    const lv = levels.find((l) => l.id === id);
    if (lv && (lv.id !== thinkingLevel(m, self.agent.thinking, self.agent.effort).id || Boolean(lv.effort) !== Boolean(self.agent.thinking))) self.setThinking(Boolean(lv.effort), lv.effort ? lv.id : undefined, { target: null });
  };
  // A model's own settings on the service (null: none, it follows the shared ones), kept by model
  // in the service's set-up ("tuned"), as its Context is ("contexts", setServiceCtx).
  const setOwn = (name, own) => {
    const src = sourceOf(self.settings.remote);
    const put = (p) => { const tuned = { ...(p?.tuned ?? {}) }; if (own) tuned[name] = own; else delete tuned[name]; return { ...p, tuned }; };
    const saved = saveService(src, put);
    self.settings.remote = put(self.settings.remote);
    self.settings.remotes = saved.remotes;
  };
  return { pickLevels, pickLevel, listOtherWindows, pushFn, fold, flashFn, setModeFn, openHub, openChoice, startCopy, askCopyBack, doPutBack, relimit, applyKeep, saveOwnLevel, setOwn, ownLevel, useLevel };
}
