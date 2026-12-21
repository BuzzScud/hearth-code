// What is using this Mac's memory, app by app (21 Dec 2026, the window's memory menu: bridge.mjs, ui.html). The sizes are
// Activity Monitor's Memory column (top's MEM), read for every process and added up by the app each one works for:
// hearth code with what its conversations started, Claude Code the same, a browser with its pages, macOS as one.
// A look takes about 0.2 s of one core, so it is taken once a minute, and every 5 s only while the menu is open.
import { execFile } from 'node:child_process';

const MB = 2 ** 20;
const UNIT = { B: 1, K: 2 ** 10, M: MB, G: 2 ** 30, T: 2 ** 40 };
const bytes = (s) => { const m = /^([\d.]+)([BKMGT])/.exec(s); return m ? Number(m[1]) * UNIT[m[2]] : 0; };
const out = (cmd, args) => new Promise((done) => execFile(cmd, args, { encoding: 'utf8', maxBuffer: 8 * MB }, (e, s) => done(e ? '' : s)));

// "03:47", "01:53:06", "2-04:00:00" → seconds
const secsOf = (t) => { const [d, r] = t.includes('-') ? t.split('-') : [0, t]; return r.split(':').reduce((n, x) => n * 60 + Number(x), 0) + Number(d) * 86400; };

// The app macOS holds responsible for a process (a browser's page → the browser). Asked of the system; without the call
// (an older macOS, a test) a process answers for itself.
let ask = null;
async function responsible() {
  if (ask) return ask;
  try {
    const { dlopen } = await import('bun:ffi');
    const lib = dlopen('/usr/lib/libSystem.dylib', { responsibility_get_pid_responsible_for_pid: { args: ['i32'], returns: 'i32' } });
    ask = (pid) => { const p = lib.symbols.responsibility_get_pid_responsible_for_pid(pid); return p > 0 ? p : pid; };
  } catch { ask = (pid) => pid; }
  return ask;
}

// Every process: { pid, ppid, secs, path, mem, idle } — idle is how much of it macOS has squeezed (nothing touched it lately).
export async function readProcs() {
  const [top, ps, resp] = await Promise.all([out('/usr/bin/top', ['-l', '1', '-stats', 'pid,mem,cmprs']), out('/bin/ps', ['-Axo', 'pid=,ppid=,etime=,comm=']), responsible()]);
  const mem = new Map();
  for (const l of top.split('\n')) { const m = /^\s*(\d+)\*?\s+(\S+)\s+(\S+)\s*$/.exec(l); if (m) mem.set(Number(m[1]), [bytes(m[2]), bytes(m[3])]); }
  const list = [];
  for (const l of ps.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/.exec(l); if (!m) continue;
    const pid = Number(m[1]), got = mem.get(pid); if (!got) continue;
    list.push({ pid, ppid: Number(m[2]), secs: secsOf(m[3]), path: m[4].trim(), mem: got[0], idle: got[1], resp: resp(pid) });
  }
  if (mem.has(0)) list.push({ pid: 0, ppid: -1, secs: 0, path: 'kernel_task', mem: mem.get(0)[0], idle: 0, resp: 0 });
  return list;
}

const base = (p) => p.split('/').pop();
const appOf = (p) => /\/([^/]+)\.app\//.exec(p)?.[1] ?? null;
const isHearth = (p) => /^hearth-code(-window)?$/.test(base(p.path));
const isClaude = (p) => base(p.path) === 'claude';
const isWebKit = (p) => p.path.includes('com.apple.WebKit.');
const TERMINALS = /\/(Terminal|iTerm|Ghostty|WezTerm|kitty|Alacritty|Warp)\.app\//;
const ofSystem = (p) => p.pid === 0 || (/^(\/System\/|\/usr\/(?!local\/)|\/sbin\/|\/bin\/|\/Library\/Apple\/)/.test(p.path) && !p.path.includes('/Applications/')) || (!p.path.includes('/') && p.path.startsWith('com.apple.'));

// A part's name, in plain words.
function partName(p, app) {
  if (isWebKit(p)) return p.path.includes('WebContent') ? 'Web pages' : p.path.includes('GPU') ? 'Page graphics' : 'Page network';
  if (p.pid === 0) return 'The system itself';
  const n = base(p.path);
  if (n.startsWith('chrome-headless-shell')) return 'Test browser';
  if (n === app) return 'The app';
  if (n === 'WindowServer') return 'The screen (WindowServer)';
  if (n === 'mds_stores' || n === 'Spotlight' || n === 'mds') return 'Spotlight';
  if (app && (/\.xpc\//.test(p.path) || /(Helper|Broker|Service|Agent)$/.test(n))) return 'Small helpers';
  if (n === 'sh' || n === 'zsh' || n === 'bash' || n === '-zsh') return 'Shells';
  return n.replace(/^com\.apple\./, '').replace(/^-/, '');
}

// The processes by app, biggest first: [{ id, name, kind, mem, idle, count, parts: [{ name, mem, count, …}] }], sizes in MB.
// titles: pid → the conversation's name, for hearth code's own (conv-sync.mjs's open records).
// self: this app's pid; a conversation of the same window (another tab) is marked here, and closes with its tab.
export function groupProcs(list, { titles = new Map(), self = null } = {}) {
  const by = new Map(list.map((p) => [p.pid, p]));
  const under = (p, is) => { for (let q = p, n = 0; q && n < 40; q = by.get(q.ppid), n++) if (is(q)) return q; return null; };
  const groups = new Map(), mine = by.get(self)?.ppid ?? 0;
  const add = (id, name, kind, p, part, path) => {
    let g = groups.get(id); if (!g) groups.set(id, g = { id, name, kind, mem: 0, idle: 0, count: 0, parts: new Map(), ...(path ? { path } : {}) });
    g.mem += p.mem; g.idle += p.idle; g.count++;
    const key = part.key ?? part.name; let x = g.parts.get(key); if (!x) g.parts.set(key, x = { ...part, key, mem: 0, idle: 0, count: 0, secs: 0 });
    x.mem += p.mem; x.idle += p.idle; x.count++; x.secs = Math.max(x.secs, p.secs);
  };
  for (const p of list) {
    const r = by.get(p.resp) ?? p;
    const h = under(p, isHearth), c = h ? null : under(p, isClaude);
    if (h || (isWebKit(p) && (TERMINALS.test(r.path) || isHearth(r)))) {
      const chat = titles.get(p.pid);
      const part = chat ? { key: 'chat' + p.pid, name: chat, chat: true, pid: p.pid, ...(p.pid === self || (mine > 1 && p.ppid === mine) ? { here: true } : {}) }
        : h && !isHearth(p) ? { name: partName(p), started: true }
        : isWebKit(p) || base(p.path) === 'hearth-code-window' ? { name: 'The window', own: true } : { name: 'Background services', own: true };
      add('hearth', 'hearth code', 'hearth', p, part); continue;
    }
    if (c) { add('claude', 'Claude Code', 'claude', p, isClaude(p) ? { key: 's' + p.pid, name: 'Session', session: true, pid: p.pid } : { name: partName(p), started: true }); continue; }
    const app = ofSystem(r) ? null : appOf(r.path);
    if (app) { add('app:' + app, app, TERMINALS.test(r.path) ? 'term' : 'app', p, { name: partName(p, app) }, r.path.slice(0, r.path.indexOf('.app/') + 4)); continue; }
    if (ofSystem(p) || ofSystem(r)) { add('macos', 'macOS', 'macos', p, { name: partName(p) }); continue; }
    add('cmd:' + base(p.path), base(p.path), 'cmd', p, { name: partName(p) });
  }
  const mb = (b) => Math.round(b / MB);
  return [...groups.values()].map((g) => ({ ...g, mem: mb(g.mem), idle: mb(g.idle), parts: [...g.parts.values()].map((x) => ({ ...x, mem: mb(x.mem), idle: mb(x.idle) })).sort((a, b) => b.mem - a.mem) }))
    .sort((a, b) => b.mem - a.mem);
}

// The list as the menu shows it: the biggest `keep` apps, the rest as one row.
export function topApps(groups, keep = 6) {
  const head = groups.slice(0, keep), rest = groups.slice(keep), sum = (k) => rest.reduce((n, g) => n + g[k], 0);
  if (!rest.length) return head;
  return [...head, { id: 'rest', name: 'Everything else', kind: 'rest', mem: sum('mem'), idle: sum('idle'), count: sum('count'), parts: rest.map((g) => ({ key: g.id, name: g.name, mem: g.mem, idle: g.idle, count: g.count, secs: 0 })) }];
}
