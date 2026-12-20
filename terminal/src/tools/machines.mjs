// Your other machines (the owner's ask, 19 Dec 2026: "can we also add tools to talk to another machine? like my m4 and
// m2? over tailscale?"; picks: "1 · Full", "Both" ssh and the door, "Read freely, ask to change").
//
// Who they are comes from three places, merged by name and address:
// - Tailscale (`tailscale status --json`): every machine on your tailnet, its address, system, online or not;
// - ~/.ssh/config: the Host names ssh already knows, with their user, key and port (so ssh logs in as you set it up);
// - nicknames in settings.json "machines" ({"m2": "server-1"}), set with /machines name m2 server-1.
// Commands reach one over ssh, always with BatchMode (a password or a new host key fails at once instead of waiting
// for a keyboard that is not there) and with the PATH a person's own Terminal has, so bun, coding and Homebrew's tools
// are found there too (a plain `ssh host cmd` gets /usr/bin:/bin only: measured on the M2, 19 Dec 2026).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { keysReady } from './ssh.mjs';
import { HOME } from '../../../models/index.mjs';

// The ssh program. HEARTH_CODE_SSH_BIN stands in for it (the tests: a script that runs the command here).
export const sshBin = () => process.env.HEARTH_CODE_SSH_BIN || '/usr/bin/ssh';
const TAILSCALE = ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', 'tailscale'];

// Tailscale's own status, read without stopping anything; null when it does not answer. HEARTH_CODE_TAILSCALE_STATUS
// names a file that stands in for it (as the door's tests have it). Kept 10 s, so a list and a call after it ask once.
let tsCache = null;
export function tailscaleStatus({ bins = TAILSCALE, now = Date.now() } = {}) {
  if (process.env.HEARTH_CODE_TAILSCALE_STATUS) { try { return Promise.resolve(JSON.parse(readFileSync(process.env.HEARTH_CODE_TAILSCALE_STATUS, 'utf8'))); } catch { return Promise.resolve(null); } }
  if (tsCache && now - tsCache.at < 10_000) return tsCache.p;
  const tryBin = (bin) => new Promise((done) => {
    let out = '';
    let p;
    try { p = spawn(bin, ['status', '--json'], { stdio: ['ignore', 'pipe', 'ignore'] }); } catch { done(null); return; }
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} }, 4000);
    p.stdout.on('data', (c) => { out += c; });
    p.on('error', () => { clearTimeout(t); done(null); });
    p.on('close', () => { clearTimeout(t); try { done(JSON.parse(out)); } catch { done(null); } });
  });
  const p = (async () => { for (const b of bins) { const st = await tryBin(b); if (st) return st; } return null; })();
  tsCache = { at: now, p };
  return p;
}

// ~/.ssh/config's Host blocks: [{ names: [every name on the Host line], hostName, user, port }]. Names with * ? or !
// are patterns, not machines, and are left out (a block of only those is left out whole). HEARTH_CODE_SSH_CONFIG names a file
// that stands in for it (the tests; "off": none).
export function sshConfigHosts({ home = homedir(), text = null } = {}) {
  let src = text;
  const file = process.env.HEARTH_CODE_SSH_CONFIG || join(home, '.ssh', 'config');
  if (src == null && file === 'off') return [];
  if (src == null) { try { src = readFileSync(file, 'utf8'); } catch { return []; } }
  const hosts = [];
  let cur = null;
  for (const raw of src.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^(\w+)\s*=?\s*(.+)$/.exec(line);
    if (!m) continue;
    const [, key, value] = m;
    const k = key.toLowerCase();
    if (k === 'host' || k === 'match') {
      const names = k === 'host' ? value.split(/\s+/).filter((n) => n && !/[*?!]/.test(n)) : [];
      cur = names.length ? { names, hostName: null, user: null, port: null } : null;
      if (cur) hosts.push(cur);
      continue;
    }
    if (!cur) continue;
    if (k === 'hostname') cur.hostName = value.trim();
    else if (k === 'user') cur.user = value.trim();
    else if (k === 'port') cur.port = Number(value) || null;
  }
  return hosts;
}

// The nicknames you gave (settings.json "machines": { nickname: name }, set with /machines name: app/machines-panel.mjs),
// lower case. Read from the file itself: the tools do not import the screen's settings store (layers.test.mjs).
export async function nicknames(settings = null) {
  let s = settings;
  if (!s) { try { s = JSON.parse(readFileSync(join(HOME, 'settings.json'), 'utf8')); } catch { s = {}; } } // where app/store.mjs keeps it
  const m = s?.machines;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return {};
  return Object.fromEntries(Object.entries(m).filter(([k, v]) => validNick(k) && typeof v === 'string' && v.trim()).map(([k, v]) => [k.toLowerCase(), v.trim()]));
}
export const validNick = (n) => typeof n === 'string' && /^[a-z0-9][a-z0-9._-]{0,30}$/i.test(n);

const lower = (s) => String(s ?? '').toLowerCase();
const tsName = (x) => x?.DNSName?.split('.')[0] || lower(x?.HostName).replace(/[^a-z0-9.-]+/g, '-');
const agoOf = (t) => (t && !String(t).startsWith('0001') ? t : null);

// Every machine there is to reach, merged: [{ name, nicks, aliases, ssh, address, addresses, os, online, lastSeen,
// self, tailscale, config }]. ssh: what ssh is given to reach it (a Host name of ~/.ssh/config when one names it, so its
// user, key and port hold; else its Tailscale name). self: this machine (never reached over ssh: Bash is for here).
export async function listMachines({ status, hosts, nicks, home = homedir() } = {}) {
  const st = status === undefined ? await tailscaleStatus() : status;
  const cfg = hosts ?? sshConfigHosts({ home });
  const nick = nicks ?? await nicknames();
  const out = [];
  const peers = st ? [{ ...st.Self, self: true }, ...Object.values(st.Peer ?? {})] : [];
  for (const p of peers) {
    if (!p) continue;
    const name = tsName(p);
    if (!name) continue;
    const addresses = (p.TailscaleIPs ?? []).map(String);
    out.push({ name, nicks: [], aliases: [], ssh: null, address: addresses.find((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a)) ?? addresses[0] ?? null, addresses, os: p.OS ?? null, online: p.self ? true : Boolean(p.Online), lastSeen: agoOf(p.LastSeen), self: Boolean(p.self), tailscale: true, config: null });
  }
  // A Host block joins the machine it names (by Tailscale name, or by its address / HostName), else it is one of its own.
  for (const h of cfg) {
    const keys = new Set([...h.names, h.hostName].filter(Boolean).map(lower));
    const hit = out.find((m) => keys.has(lower(m.name)) || m.addresses.some((a) => keys.has(a)) || (h.hostName && lower(h.hostName).split('.')[0] === lower(m.name)));
    if (hit) {
      if (!hit.config) { hit.config = h; hit.ssh = h.names[0]; }
      hit.aliases.push(...h.names.filter((n) => lower(n) !== lower(hit.name) && !hit.aliases.includes(n)));
      continue;
    }
    out.push({ name: h.names[0], nicks: [], aliases: h.names.slice(1), ssh: h.names[0], address: h.hostName ?? null, addresses: h.hostName ? [h.hostName] : [], os: null, online: null, lastSeen: null, self: false, tailscale: false, config: h });
  }
  for (const m of out) if (!m.ssh && !m.self) m.ssh = m.name;
  for (const [n, target] of Object.entries(nick)) {
    const m = findIn(out, target);
    if (m && !m.nicks.includes(n)) m.nicks.push(n);
  }
  return out;
}

// The machine a name means: a nickname, its Tailscale name, a Host name or an address (case does not matter).
function findIn(list, name) {
  const n = lower(name).trim();
  if (!n) return null;
  return list.find((m) => lower(m.name) === n) ?? list.find((m) => m.nicks.includes(n)) ?? list.find((m) => m.aliases.some((a) => lower(a) === n))
    ?? list.find((m) => m.addresses.includes(n)) ?? list.find((m) => lower(m.name).split('.')[0] === n.split('.')[0] && n.includes('.')) ?? null;
}
// → { machine } or { error } with the names there are.
export async function resolveMachine(name, opts = {}) {
  const list = opts.list ?? await listMachines(opts);
  const nick = opts.nicks ?? await nicknames();
  const raw = String(name ?? '').trim();
  if (!raw) return { error: `Say which machine: ${namesLine(list)}.` };
  const target = nick[lower(raw)] ?? raw;
  const m = findIn(list, target) ?? findIn(list, raw);
  if (!m) {
    // user@host or an address that ~/.ssh/config and Tailscale do not know: ssh may still reach it, as typed.
    if (/^[\w.-]+@[\w.-]+$/.test(raw) || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(raw)) return { machine: { name: raw, nicks: [], aliases: [], ssh: raw, address: raw.split('@').pop(), addresses: [], os: null, online: null, lastSeen: null, self: false, tailscale: false, config: null } };
    return { error: `There is no machine called "${raw}". ${namesLine(list)}. A nickname is set with /machines name <nickname> <machine>.` };
  }
  return { machine: m };
}
function namesLine(list) {
  const shown = list.map((m) => `${m.name}${m.nicks.length ? ` (${m.nicks.join(', ')})` : ''}${m.self ? ' = this machine' : ''}`);
  return shown.length ? `The machines known: ${shown.join(', ')}` : 'No machines are known: Tailscale did not answer and ~/.ssh/config names none';
}
// A machine's address (WaitFor port on one of your machines by name): its Tailscale address, else null.
export async function machineAddress(name) {
  const r = await resolveMachine(name).catch(() => ({}));
  return r.machine?.address ?? null;
}
// How a machine is said to the model and to you: its nickname first.
export const machineLabel = (m) => (m.nicks?.length ? `${m.nicks[0]} (${m.name})` : m.name);

// ---- commands over ssh ----------------------------------------------------------------------------------------------
export const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
// The PATH a person's own Terminal has, first: what bun's, the hearth command's and Homebrew's installers add.
const PATH_FIRST = 'export PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:$PATH" PYTHONUNBUFFERED=1';
// A folder there, as the shell there should read it: ~ and ~/… stay its home, anything else quoted.
export function remoteDir(dir) {
  const d = String(dir ?? '').trim();
  if (!d || d === '~') return '~';
  if (d.startsWith('~/')) return `~/${shq(d.slice(2))}`;
  return shq(d);
}
// The command as the machine's shell runs it: the PATH, the folder, then what was asked.
export const remoteCommand = (command, { cwd = null } = {}) => `${PATH_FIRST}\n${cwd ? `cd ${remoteDir(cwd)} || exit 2\n` : ''}${command}`;
const SAFE_TARGET = /^(?!-)[\w.@:%+-]+$/;
// ssh's words for one command there. tty: a terminal there (-tt), so stopping it here stops it there too (a background
// job); without, none (-T). The options given first win in ssh, so nothing later can undo BatchMode.
export function sshArgs(target, command, { tty = false, connectSecs = 10 } = {}) {
  if (!SAFE_TARGET.test(String(target ?? ''))) throw new Error(`"${target}" is not a machine name ssh can be given.`);
  return ['-o', 'BatchMode=yes', '-o', `ConnectTimeout=${connectSecs}`, '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=4', tty ? '-tt' : '-T', target, command];
}

// One command there: { code, out, err, timedOut, stopped }. input: what it reads (a file sent with write); without, its
// input is held open and never written, until it ends (tools/remote.mjs guarded: the command there ends when that input
// closes, so a time limit or esc here stops it there too). The output kept is the newest maxChars; a Buffer when raw.
export async function sshRun(target, command, { timeoutMs = 120_000, signal, input = null, maxChars = 400_000, raw = false } = {}) {
  await keysReady().catch(() => false);
  return new Promise((done) => {
    let child;
    try { child = spawn(sshBin(), sshArgs(target, command), { stdio: ['pipe', 'pipe', 'pipe'], env: process.env }); } catch (e) { done({ code: 255, out: raw ? Buffer.alloc(0) : '', err: e.message, timedOut: false, stopped: false }); return; }
    child.stdin.on('error', () => {});
    const outs = [];
    let outLen = 0;
    let err = '';
    let timedOut = false;
    let stopped = false;
    child.stdout.on('data', (c) => { outs.push(c); outLen += c.length; while (outLen > maxChars && outs.length > 1) outLen -= outs.shift().length; });
    child.stderr.on('data', (c) => { err += c; if (err.length > 40_000) err = err.slice(-40_000); });
    const stop = () => { stopped = true; try { child.kill('SIGTERM'); } catch {} };
    const timer = setTimeout(() => { timedOut = true; try { child.kill('SIGTERM'); } catch {} }, timeoutMs);
    signal?.addEventListener('abort', stop, { once: true });
    child.on('error', (e) => { err += e.message; });
    child.on('close', (code, sig) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      const buf = Buffer.concat(outs);
      done({ code: code ?? (sig ? 128 : 255), out: raw ? buf : buf.toString('utf8'), err, timedOut, stopped });
    });
    if (input != null) child.stdin.end(input);
  });
}

// Whether ssh gets in, quickly (the /machines panel): { ok, ms, why }.
export async function sshCheck(target, { timeoutMs = 8000 } = {}) {
  const t0 = Date.now();
  const r = await sshRun(target, 'true', { timeoutMs });
  if (r.code === 0) return { ok: true, ms: Date.now() - t0 };
  const err = String(r.err).trim().split('\n').filter(Boolean).pop() ?? '';
  return { ok: false, why: r.timedOut ? 'no answer in time' : /Permission denied/.test(err) ? 'its key was turned down' : /Host key verification failed/.test(err) ? 'this Mac has never connected to it (ssh once in Terminal to trust it)' : /Could not resolve/.test(err) ? 'its name does not resolve' : err.slice(0, 120) || `exit code ${r.code}` };
}
