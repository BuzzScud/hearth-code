#!/usr/bin/env bun
// hearth — a Claude Code-style coding agent for the terminal, running on hearth.
import React from 'react';
import { render, renderToString } from 'ink';
import { App } from './app/App.jsx';
import { primeRows } from './app/screen.jsx';
import { TerminalWindow, MIN_COLS } from './app/window.mjs';
import { HOME, MODELS, DEFAULT_MODEL, modelById, connectRemote, remoteRisk, remoteLabel, thinkingLevel, HEARTH_REMOTE, URL_MODEL } from '../../models/index.mjs';
import { readLimits, modelWithLimits, OWN_ROWS, ownOf } from './app/limits.mjs';
import { runHeadless } from './headless.mjs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { pickOnTerminal } from './app/pick.mjs';
import { TrustPage, TRUST_OPTIONS } from './app/start.jsx';
import { startFolders, startFolderOf, autoStartFolder, readLastFolder, saveLastFolder } from './app/start-folder.mjs';

// hearth -p: a question from hearth code is printed and answered on the same
// terminal. Its choices are a menu like the app's (arrows, enter, or the
// number), with "Type an answer" as the last row; esc skips the question.
// A question with no choices takes a typed line.
async function askOnTerminal(question, req) {
  const options = req?.args?.options ?? [];
  process.stderr.write(`\n? ${question}\n`);
  if (options.length) {
    const pick = await pickOnTerminal([...options, 'Type an answer'], { hint: 'Enter to confirm · Esc to skip' });
    if (pick === null) return null;
    if (pick < options.length) return options[pick];
  }
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const line = await new Promise((resolve) => rl.question('> ', resolve));
  rl.close();
  return line.trim() || null;
}
import { loadSettings, listSessions, readSettingsFile } from './app/store.mjs';
import { setRulesSource } from './shared/subagent-rules.mjs';
import { helpersFrom } from './app/helpers.mjs';
import { hooksFrom, leanFrom } from './agent/way.mjs';
import { memoryOn, saveModeOf } from './app/autosave.mjs';
import { openMemory } from './agent/facts.mjs';
import { repairMemory } from './app/memory-start.mjs';
import { isTrusted, saveTrust } from './app/trust.mjs';
import { rulesFor } from './app/perm-store.mjs';
import { webSettings } from './app/web-form.mjs';
import { modeWord } from './app/perms.mjs';
import { macMemory } from './app/mac-memory.mjs';

import { VERSION, cliHelpText } from './app/help.mjs';
import { noted } from './quiet.mjs';
// How sub agents work, as the Sub agents page saved it for this Mac (settings.json "subagentRules"; shared/subagent-rules.mjs): read
// as it is needed, by the chat, a loop's run and their helpers, so a change counts within 2 s and needs no restart.
setRulesSource(() => readSettingsFile().data?.subagentRules ?? null);
export { VERSION };

// Claude Code's quick safety check: the first visit to a folder asks once
// whether you trust it, before anything there is read into the model or
// run. A yes covers the folder and everything inside it (app/trust.mjs).
async function ensureTrusted(cwd) {
  if (isTrusted(cwd)) return true;
  if (!process.stdin.isTTY) {
    process.stderr.write(`coding: ${cwd} is not a trusted folder yet. Start coding there once and say yes to the safety check.\n`);
    return false;
  }
  // The question in the start page's two columns (start.jsx): nothing here is read before a yes.
  const width = Math.max(MIN_COLS, process.stdout.columns || 100);
  const home = process.env.HOME ?? '';
  const shown = home && cwd.startsWith(home) ? `~${cwd.slice(home.length)}` : cwd;
  const model = (modelById(opts.modelId) ?? MODELS[DEFAULT_MODEL]).name;
  const page = (i) => `\n${renderToString(<TrustPage width={width} cwd={shown} model={model} selected={i} />, { columns: width })}\n\n`;
  // A menu like the ones inside the app: arrows move ❯, enter picks, 1 or 2 pick at once.
  const pick = await pickOnTerminal(TRUST_OPTIONS, { page });
  if (pick === 0) { if (saveTrust(cwd) === false) process.stderr.write('\x1b[2mtrust.json cannot be read, so this yes holds for this start only.\x1b[0m\n'); return true; }
  process.stderr.write('\x1b[2mNothing was read here. Start hearth in a folder you trust.\x1b[0m\n');
  return false;
}

const HELP = cliHelpText({ version: VERSION, modelName: MODELS[DEFAULT_MODEL].name });

function parse(argv) {
  // HEARTH_CODE_DEV_URL: a stand-in server for the tests and development (hearth code runs on hearth only).
  const o = { cwd: process.cwd(), ...(process.env.HEARTH_CODE_DEV_URL ? { url: process.env.HEARTH_CODE_DEV_URL } : {}) };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => argv[++i];
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '-v' || a === '--version') o.version = true;
    else if (a === '-p' || a === '--print') { o.print = true; if (argv[i + 1] && !argv[i + 1].startsWith('-')) rest.push(val()); }
    else if (a === '-c' || a === '--continue') o.continueLast = true;
    else if (a === '--agents') o.agents = true;
    else if (a === '--resume') o.resumeId = val();
    else if (a === '--layout') val(); // one layout now (like Claude Code); still accepted so older scripts run
    // Extra high (hearth's): "extra", "extra-high" or "max"; "xhigh" stays the old name for high here.
    else if (a === '--effort') { const v = String(val() ?? '').toLowerCase().replace(/^off$/, 'low').replace(/^xhigh$/, 'high').replace(/^(extra[ _-]?high|max)$/, 'extra'); o.thinking = v !== 'low'; if (v === 'medium' || v === 'high' || v === 'extra') o.effort = v; }
    // A window's own Effort, as a level's exact id (the window gives a new chat the one its tab is on; a restart keeps its
    // own): app-model.mjs ownLevel takes it ahead of the last one picked in another window. Not in the help.
    // It is the effort from the first frame too (not hearth's default until it connects): thinking unless it is off.
    else if (a === '--level') { o.level = String(val() ?? '').toLowerCase(); o.thinking = o.level !== 'off'; if (o.level !== 'off') o.effort = o.level; }
    else if (a === '--think') o.thinking = true;
    else if (a === '--no-think') o.thinking = false;
    else if (a === '--ctx') { const v = val(); o.ctx = /^\d+k$/i.test(v) ? Number.parseInt(v, 10) * 1024 : Number(v); }
    // --permission-mode: Claude Code's name for the same flag (dontAsk, acceptEdits, bypassPermissions…).
    else if (a === '--mode' || a === '--permission-mode') o.mode = val();
    else if (a === '--yes' || a === '-y') o.yes = true;
    // --url is gone: hearth code runs on hearth only. Refused by name, so it is never sent as a message.
    else if (a === '--url') { val(); o.urlGone = true; }
    // --slots 2: the stand-in server (HEARTH_CODE_DEV_URL) keeps two slots (llama-server -np 2), so
    // side jobs (sorting, the memory's save) get their own and leave the conversation's alone.
    else if (a === '--slots') o.slots = Number(val());
    else if (a === '--no-flows') o.flows = false;
    // --way app|model: who decides for this run (agent/way.mjs), over /effort's Who decides row.
    else if (a === '--way') o.way = String(val() ?? '').toLowerCase() === 'model' ? 'model' : 'app';
    // --lean: the lean harness for this run (agent/way.mjs): the model decides, none of the app's checks.
    else if (a === '--lean') o.lean = true;
    // --start: the model loads as the window opens (otherwise it waits for /start; /autostart on keeps that).
    else if (a === '--start') o.load = true;
    // --folder <path>: work there, not where coding was typed (a restart after /update passes it).
    else if (a === '--folder') { o.folder = true; o.cwd = resolve(val() ?? '.'); }
    // --bg: start in the background, with no window (app/sessions.mjs); hearth attach opens it.
    else if (a === '--bg') o.bg = true;
    // --terminal: this window shows the app in the terminal, not in its own window (terminal/src/window/).
    else if (a === '--terminal') o.terminal = true;
    // --loop-events: one run of a loop (/loop). Its window starts it, reads what happens as JSON lines and
    // answers its questions (app/loop-run.mjs); the message comes in HEARTH_CODE_LOOP_SPEC.
    else if (a === '--loop-events') { o.loopEvents = true; o.print = true; }
    // --events: hearth -p with the agent's event feed on stdout, one versioned JSON line per event (agent/feed.mjs);
    // the answer and the app's lines go to stderr. Its questions follow --mode, as hearth -p's do.
    else if (a === '--events') { o.events = true; o.print = true; }
    else rest.push(a);
  }
  // settings.json "startFolder" (~/Desktop), else here; --folder wins. Only where a start picks its folder:
  // never hearth -p or a loop's run (they work where they were started), nor the copy a window or a background
  // session runs (its folder was picked already, and a restart inside it comes back there).
  if (!o.folder && !o.print && !process.env.HEARTH_CODE_WINDOW_CHILD && !process.env.HEARTH_CODE_IN_HOST) o.cwd = startFolderOf(loadSettings());
  if (rest.length && !(rest.length === 1 && rest[0] === 'code')) o.prompt = rest.join(' '); // `hearth code` (the app's own name) opens the app; the word alone is not a message
  return o;
}

// The save a closed window handed over (app/autosave.mjs). Nobody watches it.
if (process.argv[2] === 'memory-save') {
  const { runJob } = await import('./app/autosave.mjs');
  try { await runJob(process.argv[3]); process.exit(0); } catch { process.exit(1); }
}
// The memory's review at night (app/review.mjs), and its place in the Mac's scheduler.
if (process.argv[2] === 'memory-review') {
  const { review, install, uninstall, installed, look, whyNot, HOURS, IDLE_MINS } = await import('./app/review.mjs');
  const flag = (f) => process.argv.includes(f);
  try {
    if (flag('--install')) { process.stdout.write(`The review is scheduled: once an hour between ${HOURS[0]} and ${HOURS.at(-1) + 1} in the morning, when the Mac is on power and was not used for ${IDLE_MINS} minutes.\n${install()}\ncoding memory-review --uninstall removes it.\n`); process.exit(0); }
    if (flag('--uninstall')) { process.stdout.write(uninstall() ? 'The review is no longer scheduled.\n' : 'The review was not scheduled.\n'); process.exit(0); }
    if (flag('--status')) { const no = whyNot(look()); process.stdout.write(`${installed() ? 'Scheduled' : 'Not scheduled (hearth memory-review --install)'}. Right now it would ${no ? `not run: ${no}` : 'run'}.\n`); process.exit(0); }
    const r = await review({ now: flag('--now') });
    if (process.stdout.isTTY) process.stdout.write(r.ran ? `Read ${r.read} conversation${r.read === 1 ? '' : 's'}: ${r.added} saved${r.stopped ? '; stopped, a hearth code window opened' : ''}.\n` : `Not now: ${r.why}. (--now skips the clock, the power and the idle check.)\n`);
    process.exit(0);
  } catch (e) { process.stderr.write(`hearth memory-review: ${e.message}\n`); process.exit(1); }
}
// hearth hub [tab]: the hub in the browser, on one of its tabs (help when none is named). The old one-word forms
// (hearth memory, hearth instructions) still work.
const HUB_TABS = { help: 'help', remote: 'remote', memory: 'memory', instructions: 'instructions', profiles: 'profiles', map: 'map', command: 'command' };
const OLD_HUB = ['memory', 'instructions'];
if (process.argv[2] === 'hub' || OLD_HUB.includes(process.argv[2])) {
  const name = process.argv[2] === 'hub' ? (process.argv[3] ?? 'help').toLowerCase() : process.argv[2];
  if (!HUB_TABS[name]) { process.stderr.write(`hearth hub: no tab called ${name}. Tabs: ${Object.keys(HUB_TABS).join(', ')}.\n`); process.exit(1); }
  const { startHub } = await import('./app/hub-server.mjs');
  const s = startHub({ cwd: process.cwd() });
  const url = `${s.url}?tab=${HUB_TABS[name]}`;
  process.stdout.write(`hearth code hub: ${url} (ctrl+c stops it)\n`);
  if (!process.env.HEARTH_CODE_NO_OPEN) Bun.spawn(['open', url], { stdout: 'ignore', stderr: 'ignore' });
  process.on('SIGINT', () => { s.stop(); process.exit(0); });
  await new Promise(() => {});
}
// coding window [--folder <path>] [app arguments]: the app in its own window, with no terminal needed (the window's
// "Open another folder…" and the hearth code app start it this way; `hearth` in a terminal does the same itself). Started by the
// window itself (clicked in Finder, the Dock or Applications: HEARTH_CODE_WINDOW_HOST=1) there is a window already.
if (process.argv[2] === 'window') {
  const { runWindow, windowApp } = await import('./window/server.mjs');
  if (process.env.HEARTH_CODE_WINDOW_HOST !== '1' && !windowApp()) { process.stderr.write('hearth window: the window is not built yet. hearth builds it by itself once Rust is installed (rustup.rs), or build it now with: bun run window\n'); process.exit(1); }
  const a = process.argv.slice(3);
  const at = a.indexOf('--folder');
  // The window clicked with no folder dropped on it: the folder last worked in (as the Dock app before it), when it is still one.
  const last = at < 0 && process.env.HEARTH_CODE_WINDOW_HOST === '1' ? autoStartFolder([{ path: null }], { last: readLastFolder(HOME) }).path : null;
  const folder = at >= 0 ? resolve(a[at + 1] ?? '.') : last ?? startFolderOf(loadSettings());
  const rest = at >= 0 ? [...a.slice(0, at), ...a.slice(at + 2)] : a;
  process.exit(await runWindow({ folder, args: rest, say: () => {} }));
}
// hearth session-host: the keeper of one background session (app/sessions.mjs). coding starts it, not you.
if (process.argv[2] === 'session-host') {
  const { runHost } = await import('./app/sessions.mjs');
  let spec = null;
  try { spec = JSON.parse(process.env.HEARTH_CODE_HOST_SPEC ?? ''); } catch {}
  if (!spec?.name) { process.stderr.write('hearth session-host is started by hearth itself.\n'); process.exit(2); }
  const env = { ...process.env };
  delete env.HEARTH_CODE_HOST_SPEC;
  try { process.exit((await runHost(spec, env)) ?? 0); } catch (e) { process.stderr.write(`hearth session-host: ${e.message}\n`); process.exit(1); }
}
// The menu of sessions (hearth attach).
const pickSession = async (rows, title, more = {}) => { process.stderr.write(`${title}\n`); return pickOnTerminal(rows, { hint: 'Enter to open · Esc to leave', ...more }); };
// hearth sessions: what runs in the background here. hearth attach [name]: open one in this window; ctrl+b leaves it again.
if (process.argv[2] === 'sessions' || process.argv[2] === 'attach') {
  const { listBackground, describe, viewSession, localConnect, DETACH_LABEL } = await import('./app/sessions.mjs');
  const [first] = process.argv.slice(3);
  const list = listBackground();
  const say = (t) => process.stdout.write(`${t}\n`);
  if (process.argv[2] === 'sessions') {
    if (!list.length) say(`Nothing runs in the background here. ${DETACH_LABEL} in a hearth window sends it there; hearth --bg starts one.`);
    for (const s of list) say(`  ${describe(s)}`);
    process.exit(0);
  }
  let target = first ? list.find((s) => s.name === first) : null;
  if (first && !target) { process.stderr.write(`No background session called ${first} here.${list.length ? ` These run here: ${list.map((s) => s.name).join(', ')}.` : ''}\n`); process.exit(1); }
  if (!target) {
    if (!list.length) { say(`Nothing runs in the background here. ${DETACH_LABEL} in a hearth window sends it there; hearth --bg starts one.`); process.exit(0); }
    const i = list.length === 1 ? 0 : await pickSession(list.map((s) => describe(s)), 'Background sessions on this Mac');
    if (i === null) process.exit(0);
    target = list[i];
  }
  const r = await viewSession({ connect: localConnect(target), name: target.name });
  process.exit(typeof r === 'number' ? r : 0);
}
// hearth loops [pid]: the loop board of a coding window, from another terminal (/loop makes the loops and shows this board in that window).
if (process.argv[2] === 'loops') {
  const { runBoard } = await import('./app/loops-board.mjs');
  const pid = Number(process.argv[3]);
  process.exit(await runBoard({ pid: Number.isInteger(pid) && pid > 0 ? pid : null }));
}
// hearth loops-keep [<folder>]: the loops of a window that closed, or a loop that never stops (from before its first run), going on
// without it (app/loops-keeper.mjs). The window starts it.
// hearth loops-keep --back: the ones on set days or that never stop whose process has gone, started again (a Terminal that opens runs
// it: the launcher; and the login items, through loops-start.command).
// hearth loops-keep --ensure: the loops' own login item's look (com.hearth-code.loops, every 5 minutes): Terminal opens on
// loops-start.command when loops wait; the item goes once no loop is open and none waits (app/loops-keeper.mjs ensureLook).
if (process.argv[2] === 'loops-keep') {
  const { runKeeper, bringBack, ensureLook } = await import('./app/loops-keeper.mjs');
  if (process.argv[3] === '--back') { bringBack(); process.exit(0); }
  if (process.argv[3] === '--ensure') { const { selfCommand } = await import('./app/sessions.mjs'); ensureLook(selfCommand()); process.exit(0); }
  process.exit(await runKeeper(String(process.argv[3] ?? '')));
}
// hearth pr <n> | guard <n> | watch <n>: a Gitea pull request's checks run by run, the check before a push, and a wait
// for its checks that looks every minute at most (app/pr-checks.mjs).
if (process.argv[2] === 'pr') {
  const { prCommand } = await import('./app/pr-checks.mjs');
  process.exit(await prCommand(process.argv.slice(3)));
}
// hearth status: which hearth code runs here, against GitHub's main (app/status.mjs).
if (process.argv[2] === 'status') {
  const { statusRows, statusText } = await import('./app/status.mjs');
  const s = await statusRows();
  process.stdout.write(`${statusText(s)}\n`);
  process.exit(0);
}
// hearth powers [signing <key> [here]]: what it can do from this folder, each checked; signing points git at a key you
// have (app/powers.mjs, tools/ssh.mjs configureSigning). The command line is your own Terminal: a push there is yours
// (mode 'terminal').
if (process.argv[2] === 'powers') {
  const a = process.argv.slice(3);
  if (/^sign(?:ing)?$/.test(a[0] ?? '')) {
    const { configureSigning, signingKeys } = await import('./tools/ssh.mjs');
    if (!a[1]) { const keys = signingKeys(); process.stdout.write(keys.length ? `Keys you have:\n${keys.map((k) => `  ${k.key}  ${k.kind} ${k.comment}`).join('\n')}\ncoding powers signing <key> signs every repo's commits with one; add "here" for this repo only.\n` : 'No key in ~/.ssh with its .pub beside it. Make one (ssh-keygen -t ed25519), then hearth powers signing <key>.\n'); process.exit(0); }
    const r = await configureSigning({ keyPath: a[1], cwd: process.cwd(), global: !/^(here|repo)$/.test(a[2] ?? '') });
    process.stdout.write(r.ok ? `Signing is on for ${r.scope === 'global' ? 'every repo' : 'this repo'}. Its public key, for GitHub → Settings → SSH and GPG keys → New SSH key → Signing key:\n${r.line}\n` : `${r.why}\n`);
    process.exit(r.ok ? 0 : 1);
  }
  const { powersRows, powersText } = await import('./app/powers.mjs');
  const p = await powersRows({ cwd: process.cwd(), mode: 'terminal' });
  process.stdout.write(`${powersText(p)}\n`);
  process.exit(p.rows.some((r) => r.mark === '!') ? 1 : 0);
}
// hearth send [--title t] [--body b] [--base branch] [--label l]…: push this branch, open its pull request on the repo's
// own host and add its labels (tools/send.mjs), as the Send tool does. Commits nothing.
if (process.argv[2] === 'send') {
  const a = process.argv.slice(3);
  const opt = (name) => { const i = a.indexOf(`--${name}`); return i >= 0 ? a[i + 1] ?? '' : null; };
  const labels = a.flatMap((w, i) => (w === '--label' && a[i + 1] ? a[i + 1].split(',').map((l) => l.trim()).filter(Boolean) : []));
  const { send } = await import('./tools/send.mjs');
  const r = await send({ cwd: process.cwd(), title: opt('title') ?? '', body: opt('body') ?? '', base: opt('base') || null, labels: labels.length ? labels : null });
  process.stdout.write(`${r.ok ? r.said : `Not sent: ${r.why}`}\n`);
  process.exit(r.ok ? 0 : 1);
}
// hearth connect [address]: use a model on another machine, with no model downloaded here (terminal/src/app/connect-cli.mjs).
if (process.argv[2] === 'connect') {
  const { connectCli } = await import('./app/connect-cli.mjs');
  process.exit(await connectCli(process.argv.slice(3), { settings: loadSettings(process.cwd()) }));
}

const opts = parse(process.argv.slice(2));
if (opts.help) { process.stdout.write(HELP); process.exit(0); }
if (opts.urlGone) { process.stderr.write('hearth code runs on hearth only: --url is not taken.\n'); process.exit(2); }
if (opts.version) { process.stdout.write(`${VERSION}\n`); process.exit(0); }
// hearth --bg: the app starts in a session with no window (app/sessions.mjs); a first
// prompt is worked on at once, so the model loads with it.
if (opts.bg) {
  if (opts.print) { process.stderr.write('coding: --bg starts a window-less session; -p answers once here. Use one.\n'); process.exit(2); }
  const { canHost, startHost, OLD_BUN } = await import('./app/sessions.mjs');
  if (!canHost()) { process.stderr.write(`hearth --bg: ${OLD_BUN()}\n`); process.exit(1); }
  const args = process.argv.slice(2).filter((a) => a !== '--bg');
  try {
    const rec = await startHost({ folder: opts.cwd, args, cols: process.stdout.columns || 120, rows: process.stdout.rows || 40 });
    process.stdout.write(`Started in the background: ${rec.name}. Open it with: hearth attach ${rec.name}\n`);
    process.exit(0);
  } catch (e) { process.stderr.write(`hearth --bg: ${e.message}\n`); process.exit(1); }
}
// Commands run where the agent works, as if coding had been typed there (--folder, or settings.json "startFolder").
if (opts.folder || opts.cwd !== process.cwd()) { try { process.chdir(opts.cwd); } catch { process.stderr.write(`coding: no folder ${opts.cwd}\n`); process.exit(2); } }
// A copy of the app with a home of its own (a preview, a worktree's try-out) starts with your services
// (saved-services.mjs seedCopy); a run of hearth -p keeps the home it was given as it is.
if (!opts.print) {
  const { seedCopy } = await import('./app/saved-services.mjs');
  if (seedCopy()) process.env.HEARTH_CODE_SEEDED = '1';
}
// The model named with --model; else, on a stand-in server, that server's (URL_MODEL); else hearth.
opts.modelId = (modelById(opts.modelId) ?? (opts.url ? URL_MODEL : null) ?? modelById(loadSettings(opts.cwd).model) ?? MODELS[DEFAULT_MODEL]).id;

if (opts.print) {
  // A loop's run: its message and what "always" already covers come from the window that started it.
  let loop = null;
  if (opts.loopEvents) {
    const { loopIO } = await import('./app/loop-run.mjs');
    let spec = {};
    try { spec = JSON.parse(process.env.HEARTH_CODE_LOOP_SPEC ?? '{}'); } catch { /* no message: said below */ }
    opts.prompt = spec.prompt;
    const { modeOf } = await import('./agent/permissions.mjs');
    const mode = modeOf(opts.mode) ?? 'ask';
    loop = { io: loopIO({ mode, allow: spec.allow ?? [], once: spec.once ?? [], unattended: Boolean(spec.unattended), allows: spec.allows ?? [] }), mode, effort: spec.effort ?? null, agents: spec.agents ?? null, helpersFirst: spec.helpersFirst !== false, server: spec.server ?? null, conn: spec.conn ?? null, steps: Number(spec.steps) || null, rewind: null, points: [], resume: null, confirm: Boolean(spec.confirm), testsFirst: spec.testsFirst !== false };
    // A follow-up (the web, terminal/src/web/runner.mjs): the conversation of the run before it, from its transcript.
    if (spec.resume) { try { loop.resume = JSON.parse((await import('node:fs')).readFileSync(spec.resume, 'utf8')).messages ?? null; } catch { /* starts fresh: said by the run's first note */ } }
    // Its copies for undo (rewind.mjs): one session a loop, kept apart from the window's own. Each message
    // of the run is a point; the window puts back from the first to the last (loops.mjs undo).
    if (spec.rewind && process.env.HEARTH_CODE_REWIND !== 'off') {
      const { Rewind } = await import('./app/rewind.mjs');
      const rw = new Rewind({ home: HOME, session: String(spec.rewind) });
      const finish = rw.finish.bind(rw);
      rw.finish = async (...a) => { const p = await finish(...a); if (p) loop.points.push(p); return p; };
      loop.rewind = rw;
    }
    // A loop with a page check (rules/loops "- Page check: {page}"): the page is opened in a hidden browser
    // first, and what it found goes above the message, so the model starts from the real page, not a guess.
    if (spec.check?.page && opts.prompt) {
      const { checkPage, pageCheckNote } = await import('./flows/layoutcheck.mjs');
      loop.check = { ...spec.check, run: () => checkPage(spec.check.page, { cwd: opts.cwd, access: Boolean(spec.check.access) }) };
      loop.io.page('start', { page: spec.check.page });
      const found = await loop.check.run();
      loop.io.page('before', found);
      opts.prompt = `${pageCheckNote(found)}\n\n${opts.prompt}`;
    }
    // Plan mode only reads, as in the window.
    if (mode === 'plan' && opts.prompt) opts.prompt += '\n\n[Plan mode is on: only read and search. Do not change files or run commands that change anything. Reply with a short numbered plan, then stop.]';
    process.on('SIGTERM', () => process.exit(143));
  }
  if (!opts.prompt) { process.stderr.write('hearth -p needs a prompt\n'); process.exit(2); }
  if (!(await ensureTrusted(opts.cwd))) process.exit(2);
  const settings = loadSettings(opts.cwd);
  // The limits /effort saved: the context and thinking cap for the server, the rest for the agent.
  let limits = readLimits(settings, modelById(opts.modelId) ?? MODELS[DEFAULT_MODEL]);
  const model = modelWithLimits(modelById(opts.modelId) ?? MODELS[DEFAULT_MODEL], limits);
  let url = opts.url;
  let ctx = opts.ctx ?? (limits.context || undefined);
  let slots = url && opts.slots > 1 ? { main: 0, side: 1 } : undefined;
  // hearth, as /remote saved it (or as a new set-up starts), unless a stand-in server is set.
  let remote = null;
  let runModel = model;
  // Pictures named in the prompt (a dragged path, or @shot.png).
  const { droppedFiles } = await import('./agent/images.mjs');
  const media = await import('./tools/media.mjs');
  const { existsSync } = await import('node:fs');
  const { resolve: resolvePath } = await import('node:path');
  const picPaths = [...new Set([...droppedFiles(opts.prompt, opts.cwd).filter((d) => d.kind === 'image').map((d) => d.path), ...[...opts.prompt.matchAll(/(^|\s)@(\S+)/g)].map((m) => resolvePath(opts.cwd, m[2])).filter((p) => media.isImage(p) && existsSync(p))])];
  const images = picPaths.map((p) => media.preparedImage(p));
  let canSee = false;
  let helperJobs = null;
  if (!url) {
    // The remote /remote has on, as the window uses it; else hearth as saved; else hearth as a new set-up starts.
    const saved = settings.remote?.use ? settings.remote : settings.remotes?.hearth ? { ...HEARTH_REMOTE, ...settings.remotes.hearth, use: true } : HEARTH_REMOTE;
    try { remote = await connectRemote(saved); } catch (e) { process.stderr.write(`hearth: hearth did not answer at ${remoteLabel(saved)}: ${e.message}. /remote in the app (or hearth connect) sets its key.\n`); process.exit(1); }
    settings.remote = saved;
    const risk = remoteRisk(settings.remote);
    process.stderr.write(`· On the remote model: ${remote.model.name}${risk ? ` · ⚠ ${risk}` : ''}\n`);
    url = remote.url;
    ctx = opts.ctx ?? remote.ctx;
    // Big-model mode (models/runtime/remote.mjs): the rows it moves start from the remote model, as in the app,
    // and so do the ones /model's menu kept for that model, with its Effort (unless --effort or --think says).
    const own = readLimits(settings, remote.model);
    limits = { ...limits, ...Object.fromEntries(OWN_ROWS.map((id) => [id, own[id]])) };
    // Else the model's default: thinking on, at its own level, unless it cannot think (remoteModel). The
    // shared Effort is this Mac's models'; --think, --no-think and --effort still win.
    const levels = remote.model.thinkingLevels ?? [];
    const lv = (levels.length > 1 ? levels.find((l) => l.id === ownOf(settings, remote.model.remote?.model)?.level) : null)
      ?? thinkingLevel(remote.model, remote.model.thinkingDefault ?? true, remote.model.thinkingEffort);
    // lv.effort is what turns thinking on (a level with no effort is Off). A fallback On with effort
    // null used to make hearth -p send think: false on hearth.
    if (opts.thinking === undefined) { opts.thinking = Boolean(lv.effort); if (lv.effort && lv.effort !== true) opts.effort ??= lv.id; }
    runModel = modelWithLimits(remote.model, limits);
    canSee = Boolean(remote.vision);
    if (remote.slots > 1) slots = { main: 0, side: 1 };
    // A web run (terminal/src/web/runner.mjs): its side jobs (summaries, the second look, Stays on task) go to
    // the admin's Helper model through the same gateway. A window sets its helpers from /subagents instead
    // (app-panels.mjs); other runs of hearth -p keep doing them on the main model.
    if (process.env.HEARTH_CODE_WEB_RUN === '1' && settings.webHelper?.model && remote.model.remote?.ollama) {
      const { ollamaModel } = await import('../../models/index.mjs');
      const entry = await ollamaModel({ url: remote.url, model: settings.webHelper.model }).catch(() => null);
      helperJobs = { side: { on: true, model: settings.webHelper.model, entry } };
      process.stderr.write(`· Side jobs on ${settings.webHelper.model}\n`);
    }
  }
  // A llama.cpp stand-in server says whether it can look at pictures.
  if (url && !remote && images.length) { try { canSee = Boolean((await (await fetch(`${url.replace(/\/+$/, '')}/props`, { signal: AbortSignal.timeout(3000) })).json())?.modalities?.vision); } catch { canSee = false; } }
  // Your MCP servers (app/mcp-start.mjs), started now so their tools are there for the request.
  const { openMcp } = await import('./app/mcp-start.mjs');
  const mcp = openMcp(opts.cwd);
  if (mcp?.broken) process.stderr.write(`· MCP: ${mcp.broken}\n`);
  if (mcp?.project?.servers.length && mcp.project.answer !== 'yes') process.stderr.write(`· MCP: this project's own servers (.agentic/mcp.json) are not started: say yes to them in the app first\n`);
  mcp?.hub.on('state', ({ name, state, error }) => { if (state === 'failed' || state === 'signin') process.stderr.write(`· MCP: ${name} is not running: ${error}\n`); });
  const stop = async () => { remote?.stop(); await mcp?.hub.stopAll().catch(() => {}); };
  process.on('SIGINT', async () => { await stop(); process.exit(130); });
  try {
    const visionOn = null;
    // --mode for a plain run too: it was read and then left out, so `hearth -p … --mode bypass` ran in Manual, its
    // commands offline, with no word of it. A loop's run gets its mode with the loop's own parts below.
    const { modeOf } = await import('./agent/permissions.mjs');
    const asked = !loop && opts.mode ? modeOf(opts.mode) : null;
    if (!loop && opts.mode && !asked) process.stderr.write(`· --mode ${opts.mode} is not a mode (auto, manual, edits, plan, bypass, dontask): the run goes on as if it were not given\n`);
    if (asked === 'dontask') process.stderr.write("· Don't ask: file changes in the project go through; anything that would ask is refused (/permissions allow lets a command run)\n");
    let printed = false;
    const r = await runHeadless({
      images, canSee, visionOn, userHooks: true,
      prompt: opts.prompt, cwd: opts.cwd, url, model: runModel, ctx: ctx ?? 32768,
      thinking: opts.thinking ?? settings.thinking ?? model.thinkingDefault ?? true, effort: opts.effort ?? settings.effort, autoApprove: !!opts.yes, flows: opts.flows, slots, warm: !!slots, limits,
      // What you saved with /permissions: commands that run without asking, and the ones that never run.
      permissions: (dir) => rulesFor(dir),
      // The context helpers: as /helpers left them (HEARTH_CODE_HELPERS wins).
      helpers: helpersFrom(settings),
      // Who decides (--way, else HEARTH_CODE_WAY, else /effort's row in limits) and the hooks /hooks left on.
      way: opts.way, hooks: hooksFrom(settings), lean: opts.lean ?? leanFrom(settings),
      // /remote's Clean up at: where a remote model's memory is cleaned up (0: when nearly full).
      workRoom: Number(settings.remoteCleanAt) || 0,
      // --agents: the request goes through /agents' six stages (agents-run.mjs) instead of one message.
      agents: !!opts.agents,
      // The web as /web left it: a search service and reading pages (each asks, or --yes allows).
      web: webSettings(settings.web), subagents: loop?.agents ?? settings.subagents !== false, alone: settings.alone === true,
      // Your MCP servers (/mcp): each tool asks, or --yes allows. A project's own servers run only
      // if you said yes to them in the app before: nobody is here to be asked.
      mcp: mcp?.hub ?? null,
      // The design examples and the layout check: as /design left them (HEARTH_CODE_DESIGN… wins).
      design: settings.design ?? {},
      // The memory: facts brought back, and what the run taught saved before it ends. Saved only when Memory save is
      // auto (or HEARTH_CODE_MEMORY_SAVE=on): with "ask" nobody is here to be asked, and "off" is off.
      memory: memoryOn(settings) ? { save: saveModeOf(settings) === 'auto', claude: false } : false,
      // hearth code's questions: asked on the terminal when there is one; otherwise unanswered.
      answers: process.stdin.isTTY && !loop ? askOnTerminal : null,
      // A loop's run: its window's mode, its questions answered on the loop board, a note typed there sent
      // when the turn ends, and a half-fix kept when fewer tests fail (agent.mjs madeProgress).
      ...(asked ? { mode: asked } : {}),
      ...(loop ? { mode: loop.mode, askUser: loop.io.ask, more: loop.io.more, steering: loop.io.steering, signal: loop.io.signal, onAgent: (a) => { if (!loop.helpersFirst) a.helpersFirst = false; if (loop.server) a.setServer?.(loop.server); loop.io.watch(a, { effort: loop.effort, agents: settings.subagents !== false, conn: loop.conn }); }, keepProgress: true, testsFirst: loop.testsFirst, maxSteps: loop.steps, rewind: loop.rewind, resume: loop.resume } : {}),
      helperJobs,
      ...(opts.events && !loop ? { feed: (line) => process.stdout.write(`${line}\n`) } : {}),
      // What the app read for it before its first step (the project map, the files a question names) ends " [app]".
      onEvent: loop ? loop.io.event : (type, ev) => { if (type === 'answer') { if (!printed) (opts.events ? process.stderr : process.stdout).write(`${String(ev.text ?? '').trim()}\n`); printed = true; return; } if (type === 'tool') process.stderr.write(`${ev.error ? '✗' : '⏺'} ${ev.label}(${ev.arg})${ev.given ? ' [app]' : ''}\n`); if (type === 'note') process.stderr.write(`· ${ev.text}\n`); if (type === 'queued' && ev?.why) process.stderr.write(`· in hearth's line: ${ev.why}${ev.ahead ? ` (${ev.ahead} ahead)` : ''}\n`); if (type === 'busy' && ev?.task) process.stderr.write(`· ${ev.task}\n`); },
    });
    // HEARTH_CODE_TRANSCRIPT=<file>: the whole conversation and every step, for a measurement that scores a run
    // (models/evals/tools/follow-through-replay.mjs). Nothing is written without it.
    if (process.env.HEARTH_CODE_TRANSCRIPT) {
      try { (await import('node:fs')).writeFileSync(process.env.HEARTH_CODE_TRANSCRIPT, JSON.stringify({ reason: r.reason, secs: r.secs, steps: r.steps, outTokens: r.outTokens, asked: r.asked, finalText: r.finalText, messages: r.messages, log: r.log })); } catch (e) { process.stderr.write(`· the transcript was not written: ${e.message}\n`); }
    }
    if (loop) {
      // What it cost on a paid service, and its copies for undo with the files it changed (its own, not another's).
      const { windowSpend } = await import('./agent/spend.mjs');
      const files = new Map();
      for (const p of loop.points) for (const f of p.files ?? []) if (f.by !== 'other' && !files.has(f.path)) files.set(f.path, { path: f.path, by: f.by });
      // A loop that fixes the page until it is clean looks again, so the board can tell a run that is not getting closer.
      if (loop.check?.after && r.reason === 'done') loop.io.page('after', await loop.check.run());
      // A fixing loop's run that says LOOP DONE: the app runs the tests itself, and the loop ends only if they pass.
      if (loop.confirm && r.reason === 'done') {
        const { saysDone, confirmDone } = await import('./app/loop-run.mjs');
        if (saysDone(r.finalText)) {
          const command = (await import('./agent/prompt.mjs')).testCommand(opts.cwd);
          if (command) loop.io.confirm('start', { command });
          loop.io.confirm('after', await confirmDone({ cwd: opts.cwd, mode: loop.mode, command, signal: loop.io.signal }));
        }
      }
      loop.io.end(r, { usd: windowSpend().usd, point: loop.points[0]?.n ?? null, until: loop.points.at(-1)?.n ?? null, files: [...files.values()] });
    } else if (!printed) process.stdout.write(`${r.finalText.trim()}\n`);
    await stop();
    process.exit(r.reason === 'done' ? 0 : 1);
  } catch (e) {
    process.stderr.write(`coding: ${e.message}\n`);
    loop?.io.fail(e.message);
    await stop();
    process.exit(1);
  }
} else {
  if (!process.stdin.isTTY) { process.stderr.write('hearth needs a terminal. For scripts use: hearth -p "…"\n'); process.exit(2); }
  // Its own window: the window server runs this app in a pretend terminal and the window draws it
  // (terminal/src/window/). Not with --terminal, over SSH, inside a session or the window's own copy, or where the
  // window is not built.
  if (!process.env.HEARTH_CODE_WINDOW_CHILD && !process.env.HEARTH_CODE_IN_HOST && process.stdout.isTTY) {
    // The window starts on its own (openWindowFree), so this Terminal can be closed while it stays open.
    const { windowWanted, openWindowFree } = await import('./window/server.mjs');
    if (windowWanted(opts)) {
      const { homedir } = await import('node:os');
      openWindowFree({ folder: opts.cwd, args: process.argv.slice(2) });
      process.stdout.write(`hearth code is opening in its own window (${opts.cwd.replace(homedir(), '~')}). You can close this Terminal; closing the window quits. \`hearth --terminal\` runs it here instead.\n`);
      process.exit(0);
    }
  }
  // The app runs in a background session and this window shows it (app/sessions.mjs), so
  // ctrl+b can leave it running. Not inside a session already, and not where this Bun cannot.
  if (!process.env.HEARTH_CODE_IN_HOST && process.stdout.isTTY) {
    const { sessionsOn, hostThisWindow, viewSession } = await import('./app/sessions.mjs');
    if (sessionsOn()) {
      const code = await hostThisWindow({ folder: opts.cwd, args: process.argv.slice(2), view: (v) => viewSession(v) });
      if (code !== null) process.exit(code);
    }
  }
  // Typed in the home folder: the folder to work in, picked without asking: the last one worked in, else
  // the home folder. The safety check is then about that one.
  const folders = startFolders(opts);
  if (folders) {
    const { path: at, why } = autoStartFolder(folders, { last: readLastFolder(HOME) });
    const { homedir } = await import('node:os');
    const shown = at === homedir() ? '~' : at.startsWith(`${homedir()}/`) ? `~${at.slice(homedir().length)}` : at;
    process.stderr.write(`\x1b[2mWorking in ${shown} (${why === 'last' ? 'the folder you last worked in' : 'your home folder'}). hearth --folder <path> starts somewhere else.\x1b[0m\n`);
    opts.cwd = at;
    opts.picked = true;
    process.chdir(at);
    // In a background session, its list shows the folder picked.
    if (process.env.HEARTH_CODE_IN_HOST) { const { noteFolder } = await import('./app/sessions.mjs'); noteFolder(process.env.HEARTH_CODE_IN_HOST, at); }
  }
  // Step 1, before anything in the folder is read: the safety check.
  if (!(await ensureTrusted(opts.cwd))) process.exit(0);
  // The next start from the home folder (and the Dock app's double-click) comes back here.
  saveLastFolder(HOME, opts.cwd);
  // What the start loaded, for the start page: the notes read into the model, settings a folder
  // file set, the git state, and the conversations had here (start.jsx).
  try {
    const { projectNotes, gitSummary, notesRoom } = await import('./agent/prompt.mjs');
    const st = loadSettings(opts.cwd);
    if (memoryOn(st)) { try { repairMemory(); openMemory(opts.cwd); } catch {} }
    const names = [...new Set(projectNotes(opts.cwd, notesRoom(), { memory: memoryOn(st) }).files.map((p) => (p.endsWith('/memory') ? 'memory' : p.split('/').pop())))];
    const git = gitSummary(opts.cwd);
    // also: what this folder changes at the start (its own settings file, a start-up mode saved with /permissions).
    const also = [
      ...(st.fromFolder?.length ? [`folder settings (${st.fromFolder.filter((k) => k !== 'thinking').join(', ')})`] : []),
      ...(st.modeFrom && st.mode !== 'ask' ? [`starts in ${modeWord(st.mode)} (/permissions)`] : []),
    ];
    opts.start = { notes: names, git, also, recent: listSessions(opts.cwd) };
    // The page's other parts, each left out when it cannot be read: the app's newest changes (its own
    // git history; HEARTH_CODE_NEWS=off leaves them out, as the app's tests do: they would change with
    // every commit), the folders you worked in (the others listed from your home folder), the facts
    // the memory holds, and the sessions running in the background with no window on them.
    const { homedir } = await import('node:os');
    const tilde = (p) => (p === homedir() ? '~' : p.startsWith(`${homedir()}/`) ? `~${p.slice(homedir().length)}` : p);
    try {
      const { findRepo, runGit } = await import('./app/update.mjs');
      const repo = findRepo();
      const log = repo && !/^(off|0|false|no)$/i.test(process.env.HEARTH_CODE_NEWS ?? '') ? await runGit(repo, ['log', '-5', '--format=%cI%x09%s'], { timeout: 1500 }) : null;
      if (log?.ok) opts.start.news = log.out.split('\n').filter(Boolean).map((l) => { const [at, ...text] = l.split('\t'); return { at, text: text.join('\t') }; });
    } catch {}
    try {
      const { recentFolders } = await import('./app/store.mjs');
      const all = recentFolders({ max: 50 });
      opts.start.folders = all.length;
      if (opts.cwd === homedir()) opts.start.places = all.filter((f) => f.folder !== opts.cwd).slice(0, 6).map((f) => ({ folder: tilde(f.folder), convs: f.convs, updated: f.updated }));
    } catch {}
    if (memoryOn(st)) {
      try {
        const { memoryDirs, readFacts } = await import('./agent/facts.mjs');
        const d = memoryDirs(opts.cwd);
        opts.start.memory = { you: readFacts(d.you).length, project: d.project ? readFacts(d.project).length : 0 };
      } catch {}
    }
    try {
      const { listBackground } = await import('./app/sessions.mjs');
      opts.start.running = listBackground().filter((r) => r.name !== process.env.HEARTH_CODE_IN_HOST && !r.viewers).map((r) => ({ name: r.name, folder: tilde(r.folder ?? '') }));
    } catch {}
    opts.loaded = [
      names.join(' + ') || 'no AGENTS.md',
      ...(st.fromFolder?.length ? [`folder settings (${st.fromFolder.filter((k) => k !== 'thinking').join(', ')})`] : []),
      ...(st.modeFrom && st.mode !== 'ask' ? [`${modeWord(st.mode)} (/permissions)`] : []),
      git === 'not a git repository' ? 'no git' : `git: ${git}`,
    ].join(' · ');
  } catch {}
  // A clear window, as `clear` leaves it (what was on screen moves up into
  // the scrollback): the welcome starts near the top, the prompt box sits on
  // the last lines, with space in between. The app starts on the second line:
  // its live part stays a line short of the window (screen.jsx), so a start
  // page held live still ends on the last line.
  if (process.stdout.isTTY) process.stdout.write(`${'\n'.repeat(process.stdout.rows || 24)}\x1b[2;1H`);
  // This Mac's memory for the footer's chip and the window's memory box (App.jsx reads it again every 5 s).
  try { opts.macMem = macMemory(); } catch { opts.macMem = null; }
  // Measure the welcome before the first frame, so the space above the
  // prompt box is right from the start (App measures everything after it).
  try {
    const { homedir } = await import('node:os');
    const cwdShort = opts.cwd.startsWith(homedir()) ? `~${opts.cwd.slice(homedir().length)}` : opts.cwd;
    const modelName = (modelById(opts.modelId) ?? MODELS[DEFAULT_MODEL]).name;
    primeRows([{ key: 'welcome', type: 'welcome' }], { width: Math.max(MIN_COLS, process.stdout.columns || 100), modelName, cwdShort, loaded: opts.loaded ?? '', start: { ...opts.start, model: modelName, cwd: cwdShort } });
  } catch {}
  const win = new TerminalWindow(process.stdout);
  // /update asks for a restart: set here, run once this window has closed.
  let restartArgs = null;
  // incrementalRendering (Ink writes only the lines that changed): tried for /agents' 58-row tree,
  // it broke the full-window switch and a question's prompt in the app tests, so it is off unless
  // HEARTH_CODE_INCREMENTAL=on; the tree moves at 8 frames a second without it.
  const incremental = (process.env.HEARTH_CODE_INCREMENTAL ?? 'off') === 'on';
  // A promise that failed with nobody waiting for it ends a Bun program, and the window with it, its model left loaded
  // (the audit of): written to <home>/logs/app-errors.log instead, and the window goes on.
  process.on('unhandledRejection', (e) => { import('./app/store.mjs').then((st) => st.logAppError('unhandled rejection', e)).catch(() => {}); });
  // Raw keys from before the first draw: Ink turns raw mode on only in an effect after its first frame is written, 70-90
  // ms later on a busy Mac, and keys typed in that gap went through the terminal's line mode: enter became "\n" and the
  // whole line came as one chunk, which the prompt took as text with a new line in it, so the message was never sent (2
  // to 6 of every 40 quick starts under load). Raw from here, the keys wait unread until Ink reads them.
  if (process.stdin.isTTY) { try { process.stdin.setRawMode(true); } catch { /* not a terminal that takes it */ } }
  const instance = render(<App opts={opts} win={win} onRestart={(a) => { restartArgs = a; }} />, { stdout: win, exitOnCtrlC: false, patchConsole: true, maxFps: 30, incrementalRendering: incremental });
  const bye = () => { try { instance.unmount(); } catch {} };
  process.on('SIGTERM', bye);
  // The terminal is gone: its window closed (SIGHUP), or the pseudo-terminal that held the app ended (stdin
  // ends: a host that stopped, a harness done with it). The app closes as on quit, and should that take more
  // than a few seconds (a save waiting on a model, a server that will not stop), it ends anyway. nothing
  // bounded it: one day's test runs left 101 apps whose terminals had gone, 2.9 GB of memory.
  const gone = () => { bye(); setTimeout(() => process.exit(0), Number(process.env.HEARTH_CODE_HANGUP_GRACE_MS) || 5000).unref(); };
  process.on('SIGHUP', gone);
  process.stdin.on('end', gone);
  await instance.waitUntilExit();
  if (restartArgs) {
    // The launcher waiting on this app starts the new version (see update.mjs).
    const { leaveRestart, withStartFolder, RESTART_CODE } = await import('./app/update.mjs');
    // The launcher starts it where coding was typed: a folder picked or given comes along (a moved window's own wins).
    leaveRestart(withStartFolder(restartArgs, opts));
    process.stdout.write('\x1b[2m  ↻ Restarting on the update…\x1b[0m\n');
    process.exit(RESTART_CODE);
  }
  // "Saved." only when the last save worked (store.mjs lastSessionSave); else why it did not.
  const notSaved = (await import('./app/store.mjs')).lastSessionSave();
  process.stdout.write(notSaved ? `\x1b[33m  Not saved: ${notSaved}. hearth -c opens the conversation as it was last saved.\x1b[0m\n` : '\x1b[2m  Saved. Continue this conversation with: hearth -c\x1b[0m\n');
  process.exit(0);
}
