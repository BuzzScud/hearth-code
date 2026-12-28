// What each row of the window's Settings pop-up holds, and what a click in it does (21 Dec 2026, the owner: "some pages are
// empty, ensure the settings are in there when i click on the setting page"). Every row has its own settings here, never a
// sentence and a button: paneOf answers them as tabs of plain blocks, which settings.js draws; doIn does one change, with
// the same functions the typed command uses, and answers { text, tone }.
// Blocks: head · say · pick (one of several) · rows (a line each, with a switch, buttons) · field (a line to type) ·
// text (a page to edit) · form · kv · pre · btn.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { MODELS, modelPath, battleHold, readRecord, validKey, listArenaTests, ARENA_SUITES, ARENA_KINDS, RUN_TESTS, TEST_KINDS } from '../../../models/index.mjs';
import { PROTECTED, BLOCKED } from '../agent/permissions.mjs';
import { NET_DEFAULT } from '../tools/net-proxy.mjs';
import { screenAccessKnown, terminalApp } from '../tools/screen.mjs';
import { HOOKS, OPT_IN_HOOKS, changeHooks, hooksEnv } from '../agent/way.mjs';
import { EVENTS, eventOf, writeUserHooks, HOOK_SECS } from '../agent/user-hooks.mjs';
import { testHookForm } from '../app/hooks-form.mjs';
import { HELPER_INFO, changeHelpers, helpersEnv } from '../app/helpers.mjs';
import { memoryDirs, readFacts, healthLine, health } from '../agent/facts.mjs';
import { readInstructions, saveInstructions, INSTRUCTION_LIMITS } from '../agent/instructions.mjs';
import { filesData, saveFile } from '../app/prompt-files-hub.mjs';
import { changePermissions, modeWord } from '../app/perms.mjs';
import { entries, startModeFor, testsFor } from '../app/perm-store.mjs';
import { trustedFolders } from '../app/trust.mjs';
import { firstMode, loadSettings, saveSettings } from '../app/store.mjs';
import { rulesList, changeRules } from '../app/rules.mjs';
import { saveModeOf } from '../app/autosave.mjs';
import { MODE_OPTIONS, VERSION } from '../app/help.mjs';
import { INIT_PROMPT } from '../app/app-common.mjs';
import { listDocs, findDocsDir } from '../app/weights.mjs';
import { openWebForm, testWebForm, webSettings } from '../app/web-form.mjs';
import { PROVIDER_NAMES, PROVIDER_KEYS, SEARCH_PROVIDERS } from '../tools/web.mjs';
import { taking } from '../app/settings-pane.mjs';
import { AT_ONCE_PICKS, rulesNow } from '../shared/subagent-rules.mjs';

const tilde = (p) => String(p ?? '').replaceAll(homedir(), '~');
const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const day = (t) => { const d = new Date(t); return Number.isNaN(+d) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const head = (text, meta = '') => ({ t: 'head', text, meta: String(meta) });
const say = (text) => ({ t: 'say', text });
const rows = (list, none = '') => (list.length ? { t: 'rows', rows: list } : { t: 'say', text: none, dim: true });
const kv = (list) => ({ t: 'kv', rows: list.filter(Boolean) });
const page = (...blocks) => ({ tabs: [{ id: 'all', label: '', blocks: blocks.flat().filter(Boolean) }] });
const tab = (id, label, n, ...blocks) => ({ id, label, n, blocks: blocks.flat().filter(Boolean) });
const text = (items) => items.map((it) => it.text).filter(Boolean).join(' ');
const flat = (v) => (Array.isArray(v) ? v.map((x) => (Array.isArray(x) ? x[0] : x)).join('') : String(v ?? ''));
const git = (repo, args) => { const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', timeout: 3000 }); return r.status === 0 ? r.stdout.trim() : ''; };

// ---- the five switches ---------------------------------------------------------------------------
const main = (id, label, what, on) => rows([{ label, what, on, sw: `flip:${id}` }]);
const ctxOf = (self) => { const used = self.stats?.ctxUsed ?? self.agent.ctxUsed ?? 0; return `${used.toLocaleString('en-US')} of ${self.agent.ctx.toLocaleString('en-US')} tokens · ${Math.round((used / self.agent.ctx) * 100)}%`; };
const PANES = {
  meters: (self) => page(
    main('meters', 'Status bar', 'One line under the prompt, in Terminal. This window shows the same in its title bar.', self.S.current.meters),
    head('What it says now'),
    kv([['Model', self.model.name], ['Writing speed', self.stats?.tps ? `${self.stats.tps.toFixed(1)} tokens a second` : 'after the first reply'], ['Context', ctxOf(self)], ['Memory', self.model.remote ? 'on the service, not this Mac' : self.ramGb ? `${self.ramGb.toFixed(1)} GB` : 'nothing loaded'], ['Effort', self.agent.effort ?? 'as the model comes']])),
  mouse: (self) => page(
    main('mouse', 'Mouse', 'For the prompt box in Terminal. In this window the mouse always works.', self.S.current.mouse),
    head('With it on'),
    kv([['Click', 'puts the cursor there'], ['Drag', 'highlights and copies at once; delete removes it'], ['Double click', 'takes the word'], ['Triple click', 'takes the whole prompt'], ['The model’s name', 'a click starts or stops the model'], ['Hold fn', 'highlights the way Terminal does']]),
    head('With it off'),
    kv([['Option + click', 'moves the cursor'], ['Shift + arrows', 'highlight'], ['Ctrl + T', 'starts or stops the model']])),
  autostart: (self) => { const far = self.model.remote; const here = !far && existsSync(modelPath(self.model)); return page(
    main('autostart', 'Load the model as a window opens', 'Off: it waits for /start, and this Mac’s memory stays free.', Boolean(self.settings.modelAtStart)),
    head('The model it is about'),
    kv([['Model', self.model.name], ['Where', far ? `${far.label ?? far.source ?? 'a service'} · nothing loads on this Mac` : here ? `this Mac · ${(statSync(modelPath(self.model)).size / 1e9).toFixed(1)} GB` : 'its file is not on this Mac'], ['Right now', far ? 'always ready on the service' : self.modelOffNow?.() ? 'off' : 'loaded']])); },
  subagents: (self) => { const a = self.agent; const use = (j) => { const u = a.hearthUse?.(j) ?? a.helperUse?.(j); return u?.model ?? u?.use?.model ?? ''; };
    const jobs = [['helpers', 'Longer searches and side work'], ['lookup', 'Quick look-ups'], ['review', 'Checking a change'], ['pictures', 'Looking at pictures'], ['designCheck', 'Checking a page’s design']];
    // how many at once (27 Dec 2026), as the pill's number menu and /subagents 6 set it
    const at = rulesNow()['atOnce.side'], AT_WORDS = { 2: 'fewest steps; a big search takes longer', 4: 'the default', 6: 'quicker on a big change', 8: 'quickest on a whole-repo search; uses the most steps' };
    return page(main('subagents', 'Sub agents', 'Helpers search first, side by side, and the model may hand them longer work.', a.subagents !== false),
      head('How many at once', 'helpers that work at the same time, in the background too; the model is told the number'),
      { t: 'pick', id: 'sub-at', value: String(at), options: [...new Set([...AT_ONCE_PICKS, at])].sort((x, y) => x - y).map((n) => ({ v: String(n), label: `${n} at once`, note: AT_WORDS[n] ?? 'set on the Sub agents page' })) },
      head('Who does what', 'the model each kind of helper uses'), kv(jobs.map(([j, l]) => [l, use(j) || `${self.model.name}, the chat’s own`])),
      { t: 'btn', place: 'p:profiles', label: 'Change them in Profiles' }); },
  alone: (self) => page(
    main('alone', 'Working alone', 'The model answers its own questions and goes on, without waiting for you. Off unless you switch it on.', self.agent.alone === true),
    head('When it counts'),
    kv([['Mode', `Bypass only · this chat is in ${modeWord(self.agent.mode)}`], ['Model', 'hearth only'], ['This chat', self.agent.aloneOn?.() ? 'answers its own questions now' : 'every question comes to you']]),
    head('Always yours'), kv([['Never-list', 'what never runs still never runs'], ['Stopping it', 'esc, at any time']])),
  helpers: (self) => { const last = self.agent.lastHelpers ?? []; return page(
    say(helpersEnv() !== undefined ? 'HEARTH_CODE_HELPERS decides these where hearth code was started.' : 'What comes along with each request, before the first step.'),
    rows(HELPER_INFO.map((h) => ({ label: h.label, tag: h.code, what: h.what, on: self.agent.helpers.has(h.name), sw: `helper:${h.name}`, locked: helpersEnv() !== undefined }))),
    head('Last request'), last.length ? kv(last.map((x) => [x.from, `${one(x.text).slice(0, 120)} · ${(x.tokens ?? 0).toLocaleString('en-US')} tokens`])) : say('Nothing came along yet in this chat.')); },

  // ---- permissions -------------------------------------------------------------------------------
  permissions: (self, view) => {
    const cwd = self.agent.cwd, start = startModeFor(cwd), session = [...(self.agent.allowedPrefixes ?? [])];
    const where = (e) => (e.where === 'everywhere' ? 'every folder' : e.here ? 'this folder' : e.key === homedir() ? 'home folder' : tilde(e.key));
    const list = (kind) => entries(cwd, kind).map((e, i) => ({ n: i + 1, label: e.text, mono: true, tag: where(e), act: [...(e.where === 'everywhere' ? [] : [{ id: `perm-all:${kind}:${i + 1}:${e.text}`, label: 'Every folder' }]), { id: `perm-del:${kind}:${i + 1}:${e.text}`, label: 'Remove', sure: true }] }));
    const add = (kind, ph, button = 'Add') => ({ t: 'field', id: `perm-add:${kind}`, placeholder: ph, button });
    const allow = list('allow'), never = list('never'), protect = list('protect'), folders = trustedFolders();
    const yours = (loadSettings().netAllow ?? []).filter((h) => typeof h === 'string');
    const screen = process.platform !== 'darwin' ? null : screenAccessKnown();
    return { tabs: [
      tab('mode', 'Start-up', null, head('It starts in', `${start?.where === 'everywhere' ? 'every folder' : 'this folder'}, and this chat now`),
        { t: 'pick', id: 'perm-mode', value: start?.mode ?? 'last', options: [{ v: 'last', label: 'The way you left it', note: `the mode of the last window you used: ${modeWord(firstMode(null, loadSettings()).mode)}` }, ...MODE_OPTIONS].map((o) => (o.v ? o : { v: o.id, label: o.label, note: o.note })) },
        head('Tests, in Bypass'), { t: 'pick', id: 'perm-tests', value: testsFor(cwd)?.tests === 'outside' ? 'outside' : 'inside', options: [{ v: 'inside', label: 'Inside the protected space', note: 'about 40 of hearth code’s own tests cannot run there' }, { v: 'outside', label: 'Outside, as your Terminal would', note: 'each run asks first' }] },
        process.platform === 'darwin' ? [head('Your screen'), rows([{ label: 'Take pictures of the screen', what: screen === true ? `${terminalApp()} may` : screen === false ? `macOS has not said yes to ${terminalApp()} yet` : 'not checked yet', tag: screen === true ? 'allowed' : '', act: [{ id: 'screen-check', label: 'Check' }, ...(screen === true ? [] : [{ id: 'screen-setup', label: 'Set up' }])] }])] : []),
      tab('allow', 'Runs', allow.length, say('These run without asking. Commands that only read always do.'), add('allow', 'npm test, or git add *'), rows(allow, 'None saved yet. Add one here, or pick “always allow” when it asks.'),
        session.length ? [head('This session only', session.length), rows(session.map((s) => ({ label: s, mono: true })))] : []),
      tab('never', 'Never runs', never.length, say('These never run, in any mode.'), add('never', 'docker push *'), rows(never, 'None of yours yet.'), head('Fixed', 'no rule can lift them'), rows([...new Set(BLOCKED.map((b) => b.why))].map((w) => ({ label: w })))),
      tab('protect', 'Protected files', protect.length, say('A change to one of these always asks first.'), add('protect', 'config/prod.*'), rows(protect, 'None of yours yet.'), head('Built in', PROTECTED.length), rows(PROTECTED.map((p) => ({ label: p, mono: true })))),
      tab('folders', 'Folders', folders.length, say('Folders you said yes to in the safety check. A yes covers everything inside.'), rows(folders.map((f) => ({ label: tilde(f.path), mono: true, act: [{ id: `perm-forget:${f.path}`, label: 'Forget', sure: true }] })), 'None yet.')),
      tab('net', 'Sites', yours.length + NET_DEFAULT.length, say('Sites a command may reach from the protected space. Bypass reaches all of them.'), { t: 'field', id: 'net-add', placeholder: 'example.org', button: 'Add' },
        rows(yours.map((h) => ({ label: h, mono: true, act: [{ id: `net-del:${h}`, label: 'Remove', sure: true }] })), 'None of yours yet.'), head('Always on the list', NET_DEFAULT.length), rows(NET_DEFAULT.map((h) => ({ label: h, mono: true })))),
      tab('try', 'Try one', null, say('What would happen to a command here. Nothing is run.'), { t: 'field', id: 'perm-try', placeholder: 'npm test && git commit -m x', button: 'Try', keep: true }, view.tried ?? []),
    ] };
  },

  // ---- hooks -------------------------------------------------------------------------------------
  hooks: (self, view) => {
    const a = self.agent; a.userHooks?.reload();
    const all = a.way === 'app', env = hooksEnv();
    const on = (h) => !a.lean && (a.hooks.has(h.id) || (all && !OPT_IN_HOOKS.has(h.id)));
    const why = env !== undefined ? 'HEARTH_CODE_HOOKS decides these where hearth code was started.' : a.lean ? 'The lean harness is on, so none of these run.' : all ? 'The app decides each step in this chat, so all of these run. Your picks count when the model decides (/effort).' : 'Checks on the model’s work. A change counts from your next message.';
    const yours = a.userHooks?.yours ?? [], p = a.userHooks?.project, h = view.edit != null ? yours[view.edit] : null;
    return { tabs: [
      tab('checks', 'The app’s checks', HOOKS.filter(on).length, say(why),
        rows([{ label: 'Lean harness', what: 'the model checks its own work, like Claude Code: every check below is off', on: Boolean(a.lean), sw: 'lean' }]),
        rows(HOOKS.map((x, i) => ({ n: i + 1, label: x.label, what: x.what, on: on(x), sw: `hook:${x.id}`, locked: a.lean || env !== undefined || (all && !OPT_IN_HOOKS.has(x.id)) })))),
      tab('yours', 'Your own', yours.length, say('A command of yours, run at a moment you pick.'),
        rows(yours.map((x, i) => ({ label: x.command, mono: true, what: `${eventOf(x.event)?.label ?? x.event}${eventOf(x.event)?.tool ? ` · ${x.matcher && x.matcher !== '*' ? x.matcher : 'every step'}` : ''} · ${x.timeout ?? HOOK_SECS} s at most`, on: !x.off, sw: `yours:${i}`, act: [{ id: `hook-edit:${i}`, label: 'Edit' }, { id: `hook-del:${i}:${x.command}`, label: 'Remove', sure: true }] })), 'None yet.'),
        head(h ? 'Change it' : 'Add one'),
        { t: 'form', id: h ? `hook-save:${view.edit}` : 'hook-save:new', button: h ? 'Save' : 'Add', more: [{ id: 'hook-test', label: 'Test it once' }, ...(h ? [{ id: 'hook-edit:none', label: 'Cancel' }] : [])], fields: [
          { id: 'event', label: 'When', value: h?.event ?? 'PreToolUse', options: EVENTS.map((e) => [e.id, e.label]) },
          { id: 'matcher', label: 'For', value: h?.matcher ?? '', placeholder: 'every step, or Bash, Edit|Write' },
          { id: 'command', label: 'Command', value: h?.command ?? '', placeholder: 'a zsh command, run in the project folder' },
          { id: 'timeout', label: 'Time limit', value: String(h?.timeout ?? HOOK_SECS), options: [10, 30, 60, 120, 300, 600].map((s) => [String(s), `${s} s`]) }] },
        p?.list?.length || p?.error ? [head('This project’s own', '.agentic/hooks.json'), p.error && !p.list.length ? say(`Cannot be read: ${p.error}`) : rows(p.list.map((x) => ({ label: x.command, mono: true, what: eventOf(x.event)?.label ?? x.event, tag: p.answer === 'yes' ? 'runs' : 'not run' }))), say('/hooks in the chat asks about these.')] : []),
    ] };
  },

  // ---- rules and memory: the same facts, as what is read when and as what is known -----------------
  rules: (self) => {
    if (!self.agent.memory) return page(say('The memory is off here ("memory": false in settings.json), so there are no rules.'));
    const l = rulesList(memoryDirs(self.cwd));
    const row = (f, on, act) => ({ n: f.n, label: one(f.text), on, sw: `rule:${on ? 'off' : 'on'}:${f.id}`, act: [...act, ...(on ? [{ id: `rule:remove:${f.id}`, label: 'Remove', sure: true }] : [])] });
    return { tabs: [
      tab('always', 'Every start', l.always.length, say(`Read at every start, ${l.tokens.toLocaleString('en-US')} tokens in all.`), { t: 'field', id: 'rule-add', placeholder: 'Keep answers short.', button: 'Add' }, rows(l.always.map((f) => row(f, true, [{ id: `rule:always:${f.id}`, label: 'Only when it fits' }])), 'No rules yet.')),
      tab('other', 'When they fit', l.other.length, say('Read only when a request is about them.'), rows(l.other.map((f) => row(f, true, [{ id: `rule:always:${f.id}`, label: 'Every start' }])), 'None yet.')),
      tab('off', 'Switched off', l.off.length, rows(l.off.map((f) => row(f, false, [])), 'None are switched off.')),
    ] };
  },
  memory: (self) => {
    if (!self.agent.memory) return page(say('The memory is off here ("memory": false in settings.json).'));
    const dirs = memoryDirs(self.cwd), facts = (d) => (d ? readFacts(d).sort((x, y) => Number(y.always) - Number(x.always) || y.used - x.used) : []);
    const you = facts(dirs.you), here = facts(dirs.project);
    const row = (f) => ({ label: one(f.text), tag: [f.always ? 'every start' : '', f.used ? `used ${f.used}×` : 'not used yet'].filter(Boolean).join(' · '), act: [{ id: `rule:remove:${f.id}`, label: 'Take out', sure: true }] });
    return { tabs: [
      tab('save', 'Saving', null, head('After a task', 'a window you open next uses it'), { t: 'pick', id: 'memory-save', value: saveModeOf(self.settings), options: [{ v: 'ask', label: 'Ask me', note: 'shows what it would remember, then you say Save or Skip' }, { v: 'auto', label: 'Save by itself', note: 'saves without asking' }, { v: 'off', label: 'Do not save', note: 'only when you say “remember that …”' }] },
        head('How it is doing'), kv([['About you', many(you.length, 'fact')], ['This project', dirs.project ? many(here.length, 'fact') : 'none in this folder'], ['Health', healthLine(health(dirs))], ['Kept in', tilde(dirs.you)]]),
        { t: 'btn', id: 'memory-undo', label: 'Take the last save back' }, { t: 'btn', place: 'p:memory', label: 'Open the Memory page' }),
      tab('you', 'About you', you.length, rows(you.map(row), 'Nothing saved yet.')),
      tab('here', 'This project', here.length, rows(here.map(row), 'Nothing saved for this folder yet.')),
    ] };
  },
  instructions: (self) => {
    const ins = readInstructions(), files = filesData(self.cwd).files;
    const edit = (id, label, note, value, max, placeholder = '') => tab(id, label, null, say(note), { t: 'text', id: `ins:${id}`, value, max, placeholder, button: 'Save' });
    const file = (id, note) => { const f = files[id]; return f ? edit(id, f.name ?? `${id.toUpperCase()}.md`, `${note} ${f.path ? tilde(f.path) : ''}`, f.text ?? '', f.limit ?? null, 'Nothing here yet. What you write and save makes the file.') : null; };
    return { tabs: [
      edit('general', 'General', 'How it works on every request. A change counts from the next task.', ins.sections.general, INSTRUCTION_LIMITS.general),
      edit('planning', 'Planning', 'How it plans longer work.', ins.sections.planning, INSTRUCTION_LIMITS.planning),
      file('agents', 'This folder’s own notes for the model.'), file('tools', 'How it uses its tools.'), file('skills', 'Steps a request’s words bring along.'),
    ].filter(Boolean) };
  },
  web: (self) => {
    const w = webSettings(self.settings.web), claude = self.model.remote?.kind === 'claude', k = w.keys[w.search];
    return page(head('Search with'),
      { t: 'pick', id: 'web-search', value: w.search, options: [{ v: 'off', label: 'Off', note: 'it cannot search, but can still read a page' }, ...SEARCH_PROVIDERS.map((p) => ({ v: p, label: PROVIDER_NAMES[p], note: `${p === 'brave' ? 'Brave’s own web index' : 'a search made for AI agents'} · needs its key, from ${PROVIDER_KEYS[p]}` }))] },
      w.search !== 'off' ? [head(`${PROVIDER_NAMES[w.search]} key`, k ? `saved · ends in ${k.end ?? ''}` : 'none yet'), { t: 'field', id: 'web-key', placeholder: k ? 'paste a new key to change it' : 'paste the key', button: 'Save', secret: true }, rows([{ label: 'Test the key', what: 'one search', act: [{ id: 'web-test', label: 'Test' }, ...(k ? [{ id: 'web-key-del', label: 'Remove the key', sure: true }] : [])] }])] : [],
      head('Pages'),
      rows([{ label: 'Read web pages', what: 'a page you or a search names; each site asks you first', on: w.fetch, sw: 'web:fetch' },
        { label: 'Claude’s own web tools', what: `on the Claude API only${claude ? ', which this chat is on' : ''}: searches and reads on Anthropic’s side, billed to your key`, on: w.claude, sw: 'web:claude' }]));
  },

  // ---- the pages ---------------------------------------------------------------------------------
  weights: () => {
    const all = Object.values(MODELS).filter((m) => m.format !== 'mlx'), here = all.filter((m) => existsSync(modelPath(m)));
    return page(say(here.length ? 'The models on this Mac.' : 'No model file is on this Mac. These are the ones /model can get.'),
      rows(all.map((m) => ({ label: m.name, what: [m.by, m.measured?.write ? `writes ${m.measured.write} tokens a second on this Mac` : ''].filter(Boolean).join(' · '), tag: `${(m.bytes / 1e9).toFixed(1)} GB · ${here.includes(m) ? 'here' : 'not here'}`, good: here.includes(m) }))),
      here.length ? { t: 'btn', run: '/weights', label: 'See their weights in the browser' } : null);
  },
  docs: () => {
    const d = listDocs(findDocsDir());
    if (d.missing) return page(say('The docs folder was not found.'));
    const list = (l) => rows(l.map((p) => ({ label: p.title || p.name.replace(/\.\w+$/, ''), what: p.title ? p.name : '', tag: day(p.mtime), act: [{ id: `doc:${p.file}`, label: 'Open' }] })), 'None.');
    return { tabs: [tab('new', 'Newest', null, list(d.pages.slice(0, 30)), { t: 'btn', place: 'p:hub', label: 'Open All docs' }), ...d.groups.map((g) => { const l = d.pages.filter((p) => p.group === g); return tab(g, g[0].toUpperCase() + g.slice(1), l.length, list(l)); })] };
  },
  arena: () => {
    const l = listArenaTests(), hold = battleHold();
    const list = (s) => l.filter((t) => t.suite === s);
    const runs = tab('runs', 'Whole runs', RUN_TESTS.length, { t: 'btn', place: 'p:arena', label: 'Run one in the Arena' }, rows(RUN_TESTS.map((t) => ({ label: t.name, what: t.what, tag: t.total ? many(t.total, 'part') : '' }))));
    const sets = Object.entries(ARENA_SUITES).map(([s, name]) => tab(s, name, list(s).length, hold ? say('Something is running there now.') : null, { t: 'btn', place: 'p:arena', label: 'Run one in the Arena' },
      rows(list(s).map((t) => ({ n: t.n, label: t.title, what: ARENA_KINDS[t.kind] ?? t.kind, tag: [t.level, many(t.checks?.length ?? 0, 'check')].filter(Boolean).join(' · ') })), 'None yet: the Arena copies its tests here the first time it opens.')));
    return { tabs: l.length ? [...sets, runs] : [runs, ...sets] };
  },
  tests: () => {
    const all = readRecord();
    if (!all.length) return page(say('No runs yet. These are kept here, each with its result:'), rows(Object.values(TEST_KINDS).map(([label, what]) => ({ label, what }))));
    const list = (l) => rows(l.slice(0, 60).map((r) => ({ label: r.name, what: [day(r.at), r.model, r.secs ? `${Math.floor(r.secs / 60)} min ${Math.round(r.secs % 60)} s` : '', r.code].filter(Boolean).join(' · '), tag: r.total != null ? `${r.passed} of ${r.total}` : r.result, good: r.result === 'pass', bad: r.result === 'fail' })), 'No runs yet.');
    const of = (k) => all.filter((r) => k.includes(r.kind));
    return { tabs: [['all', 'Latest', all], ['suite', 'Unit tests', of(['suite'])], ['check', 'Repo check', of(['check'])], ['models', 'Models', of(['tasks', 'sets', 'requests', 'bug'])], ['other', 'Other', of(['other'])]].map(([id, label, l]) => tab(id, label, l.length, l.length > 60 ? say(`The newest 60 of ${l.length.toLocaleString('en-US')}.`) : null, list(l), id === 'all' ? { t: 'btn', run: '/tests', label: 'Open the whole record in the browser' } : null)) };
  },

  // ---- the tools ---------------------------------------------------------------------------------
  stats: (self) => page(taking(() => { self.runSlash('/stats'); }).filter((it) => it.type === 'panel').map((it) => kv(it.rows.map(([k, v]) => [flat(k).trim(), flat(v)])))),
  doctor: (self) => page(say('Checked just now.'), taking(() => { self.runSlash('/doctor'); }).filter((it) => it.type === 'panel').map((it) => rows(it.rows.map(([k, v]) => { const m = /^\s*([✓✗·])?\s*(.*)$/.exec(flat(k)); return { label: m[2].trim(), what: flat(v), tag: m[1] === '✓' ? 'fine' : m[1] === '✗' ? 'look here' : '', good: m[1] === '✓', bad: m[1] === '✗' }; }))), { t: 'btn', id: 'again', label: 'Check again' }),
  init: (self) => {
    const f = join(self.cwd, 'AGENTS.md'), here = existsSync(f);
    const notes = ['AGENTS.md', 'CLAUDE.md', 'DESIGN.md', 'README.md'].map((n) => [n, existsSync(join(self.cwd, n)) ? `${(statSync(join(self.cwd, n)).size / 1024).toFixed(1)} KB · changed ${day(statSync(join(self.cwd, n)).mtimeMs)}` : 'not here']);
    return page(say(here ? 'The model reads this project’s AGENTS.md at every start.' : 'This project has no AGENTS.md yet: notes the model reads at every start.'),
      { t: 'btn', run: '/init', label: here ? 'Have the model improve it' : 'Have the model write it' },
      head('In this folder', tilde(self.cwd)), kv(notes),
      here ? [head('AGENTS.md'), { t: 'pre', text: readFileSync(f, 'utf8').slice(0, 40_000) }] : [head('What it is asked to write'), say(INIT_PROMPT)]);
  },
  update: (self) => {
    const u = self.update, repo = self.updateRef?.current?.repo, built = process.env.HEARTH_CODE_BUILT_COMMIT;
    const log = (range, n) => (repo ? git(repo, ['log', '--format=%h%x09%cI%x09%s', `-${n}`, range]) : '').split('\n').filter(Boolean).map((l) => { const [h, at, ...s] = l.split('\t'); return { label: s.join(' '), what: '', tag: `${h} · ${day(at)}` }; });
    const from = built ?? 'HEAD', waiting = u?.commit ? log(`${from}..${u.commit}`, 40) : [];
    return page(kv([['This window runs', `hearth code ${VERSION}${built ? ` · main ${built.slice(0, 7)}` : ''}`], ['On main', u ? (u.kind === 'pull' ? 'new code, on GitHub' : `new code, ${many(u.files ?? 0, 'file')} changed`) : 'nothing newer'], ['Your chat', 'kept: it opens again where it was']]),
      u ? { t: 'btn', run: '/update', label: 'Restart on the new code' } : { t: 'btn', id: 'update-look', label: 'Look for new code' },
      waiting.length ? [head('What is new', waiting.length), rows(waiting)] : [head('In this version'), rows(log(from, 25), 'Its history is not on this Mac.')]);
  },
};
export const hasPane = (name) => Object.hasOwn(PANES, name);
export function paneOf(self, name, view = {}) {
  try { return PANES[name](self, view); } catch (e) { return page(say(`This could not be read: ${e?.message ?? e}`)); }
}

// ---- what a click does ----------------------------------------------------------------------------
const warn = (t) => ({ text: t, tone: 'warn' });
function permission(self, line) {
  const r = changePermissions(self.agent.cwd, line, { mode: self.agent.mode, session: self.agent.allowedPrefixes });
  if (r.mode) self.setMode(r.mode);
  return r;
}
// The rule a row stands for by its words, never by its number alone: another window may have changed the list meanwhile.
function permAt(self, kind, n, words) {
  const l = entries(self.agent.cwd, kind);
  if (l[n - 1]?.text === words) return n;
  return l.findIndex((e) => e.text === words) + 1;
}
function web(self, change, key = null) {
  if (key && !validKey(key)) return warn('The key has a space or a line break in it: paste it again.');
  const f = openWebForm(self.settings.web), t = text(taking(() => self.saveWeb({ ...f, values: { ...f.values, ...change }, key })));
  if (!t) self.setPicker(null); // the key could not be kept: its form says so in the chat, here the pop-up does
  return t ? { text: t } : warn('Nothing was saved: the key could not be kept on this Mac.');
}
export async function doIn(self, id, value, view = {}) {
  const [what, ...rest] = String(id).split(':'), tail = rest.join(':'), busy = Boolean(self.agent.busy), wait = warn('Wait for the reply to finish first.');
  switch (what) {
    case 'flip': return { text: text(taking(() => self.applyChoice(tail, value ? 'on' : 'off'))) };
    case 'sub-at': return { text: text(taking(() => self.applyChoice('subagents-at', String(value)))) };
    case 'helper': {
      if (busy) return wait;
      const r = changeHelpers(self.agent.helpers, value ? 'on' : 'off', tail);
      if (r.changed) { self.agent.helpers = r.on; saveSettings({ helpers: [...r.on] }); }
      return r;
    }
    case 'perm-mode': return permission(self, value === 'last' ? `mode reset${startModeFor(self.agent.cwd)?.where === 'everywhere' ? ' everywhere' : ''}` : `mode ${value}`);
    case 'perm-tests': return permission(self, `tests ${value}`);
    case 'perm-add': return String(value).trim() ? permission(self, `${tail} ${value}`) : warn('Type it first.');
    case 'perm-all': case 'perm-del': {
      const [kind, n, ...w] = rest, at = permAt(self, kind, Number(n), w.join(':'));
      return at ? permission(self, `${what === 'perm-all' ? 'everywhere' : 'remove'} ${kind} ${at}`) : warn('That one is gone already.');
    }
    case 'perm-forget': { const at = trustedFolders().findIndex((f) => f.path === tail) + 1; return at ? permission(self, `forget ${at}`) : warn('That one is gone already.'); }
    case 'net-add': return permission(self, `net add ${value}`);
    case 'net-del': return permission(self, `net remove ${tail}`);
    case 'perm-try': {
      const r = permission(self, `test ${value}`);
      if (!r.panel) return r;
      view.tried = [{ t: 'kv', rows: r.panel.rows.map(([k, v]) => (v === undefined ? ['', flat(k)] : [flat(k), flat(v)])) }];
      return {};
    }
    case 'screen-check': return { text: text(taking(() => self.runSlash('/screen'))) };
    case 'screen-setup': return { text: text(taking(() => self.runSlash('/screen setup'))) };
    case 'lean': return busy ? wait : { text: text(taking(() => self.runSlash(`/hooks ${value ? 'lean' : 'full'}`))) };
    case 'hook': {
      if (busy) return wait;
      const r = changeHooks(self.agent.hooks, value ? 'on' : 'off', tail);
      if (!r.changed) return r;
      self.agent.hooks = r.on; saveSettings({ hooks: [...r.on] });
      return { text: `${HOOKS.find((h) => h.id === tail).label} is ${value ? 'on' : 'off'} from your next message.` };
    }
    case 'yours': case 'hook-del': case 'hook-save': {
      const u = self.agent.userHooks;
      if (!u) return warn('Your hooks are off in this window (HEARTH_CODE_USER_HOOKS=off).');
      let list = u.yours.map((h) => ({ ...h }));
      const i = Number(rest[0]);
      if (what === 'yours') { if (!list[i]) return warn('That one is gone already.'); list[i].off = !value; }
      else if (what === 'hook-del') { if (list[i]?.command !== rest.slice(1).join(':')) return warn('That one is gone already.'); list = list.filter((_, k) => k !== i); }
      else {
        const v = value ?? {}, command = String(v.command ?? '').trim();
        if (!command) return warn('Type the command first.');
        if (!eventOf(v.event)) return warn('Pick when it runs.');
        const h = { event: v.event, matcher: eventOf(v.event).tool ? String(v.matcher ?? '').trim() : '', command, timeout: Number(v.timeout) || HOOK_SECS };
        if (rest[0] === 'new') list.push(h); else if (list[i]) list[i] = { ...list[i], ...h }; else return warn('That one is gone already.');
      }
      try { writeUserHooks(list); u.reload(); } catch (e) { return warn(`That could not be kept: ${e.message}`); }
      view.edit = null;
      return { text: what === 'yours' ? (value ? 'Switched on.' : 'Switched off.') : what === 'hook-del' ? 'Removed.' : 'Saved. It works from the next step on.' };
    }
    case 'hook-edit': view.edit = rest[0] === 'none' ? null : Number(rest[0]); return {};
    case 'hook-test': {
      if (!String(value?.command ?? '').trim()) return warn('Type the command first.');
      const r = await testHookForm({ values: { event: value.event, matcher: value.matcher ?? '', command: value.command, timeout: Number(value.timeout) || HOOK_SECS } }, { cwd: self.agent.cwd });
      return { text: `${r.ok ? 'It ran.' : 'It did not work.'} ${one(r.lines.map((l) => l.replace(/^[✔✗] /, '')).join(' · '))}`, tone: r.ok ? 'dim' : 'warn' };
    }
    case 'rule': case 'rule-add': {
      if (busy) return wait;
      const dirs = memoryDirs(self.cwd), f = what === 'rule' ? rulesList(dirs).all.find((x) => x.id === rest.slice(1).join(':')) : null;
      if (what === 'rule' && !f) return warn('That one is gone already.');
      const r = what === 'rule' ? changeRules(dirs, rest[0], String(f.n)) : changeRules(dirs, 'add', value);
      if (r.changed) self.agent.refreshNotes();
      return { ...r, text: r.text.replace(/ · \/(rules on|memory undo).*$/, '') };
    }
    case 'memory-save': if (process.env.HEARTH_CODE_MEMORY_SAVE) return warn('HEARTH_CODE_MEMORY_SAVE decides this where hearth code was started.'); if (!['ask', 'auto', 'off'].includes(value)) return {}; self.settings.memorySave = value; saveSettings({ memorySave: value }); return { text: 'Saved. The next window you open uses it.' };
    case 'memory-undo': return { text: text(taking(() => self.runSlash('/memory undo'))) || 'The last save was taken back.' };
    case 'ins': {
      if (tail === 'general' || tail === 'planning') { const now = readInstructions(); saveInstructions({ ...now.sections, [tail]: String(value) }, now.revision); } else { const f = filesData(self.cwd).files[tail]; saveFile(tail, self.cwd, String(value), f.revision); }
      return { text: 'Saved. It counts from your next task.' };
    }
    case 'web-search': return web(self, { search: value });
    case 'web': return web(self, { [tail]: Boolean(value) });
    case 'web-key': return String(value).trim() ? web(self, {}, String(value).trim()) : warn('Paste the key first.');
    case 'web-key-del': return web(self, {}, '');
    case 'web-test': { const r = await testWebForm(openWebForm(self.settings.web)); return { text: r.steps.map((s) => s.text).join(' · '), tone: r.ok ? 'dim' : 'warn' }; }
    case 'doc': {
      const d = listDocs(findDocsDir()), p = d.pages.find((x) => x.file === tail);
      if (!p) return warn('That page is gone.');
      if (!process.env.HEARTH_CODE_NO_OPEN) Bun.spawn(['open', join(d.dir, p.file)], { stdout: 'ignore', stderr: 'ignore' });
      return { text: `Opened ${p.name} in the browser.` };
    }
    case 'update-look': { const u = await self.updateRef?.current?.check?.(); return { text: u ? 'There is new code.' : 'Nothing newer on main.' }; }
    default: return {};
  }
}
