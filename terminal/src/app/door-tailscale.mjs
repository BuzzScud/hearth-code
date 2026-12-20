// Tailscale's side of the door, moved out of door.mjs on 19 Dec 2026 so the two can be read
// apart: the door itself (door.mjs) and the way other Macs are named, found and remembered.
// door.mjs re-exports the public names below, so importers keep taking them from that file.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { MAC_NAME } from './jump-box.mjs';
import { loadSettings, saveSettings } from './store.mjs';

// The name the other Mac reaches this one by: Tailscale's name for it (which is
// often not the Mac's own name), else the Mac's own.
export function tailscaleName() {
  for (const bin of ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', 'tailscale']) {
    const r = spawnSync(bin, ['status', '--json'], { encoding: 'utf8', timeout: 5000 });
    if (r.status !== 0) continue;
    try { const n = JSON.parse(r.stdout)?.Self?.DNSName?.split('.')[0]; if (n) return n; } catch {}
  }
  return hostname().split('.')[0].toLowerCase();
}
const TAILSCALE = ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', 'tailscale'];
// The Tailscale name of the Mac at an address (what hearth attach takes), else the address.
// Asked without stopping the door: other windows are served meanwhile.
export function tailscalePeer(addr, { bins = TAILSCALE } = {}) {
  const tryBin = (bin) => new Promise((done) => {
    let out = '';
    let p;
    try { p = spawn(bin, ['status', '--json'], { stdio: ['ignore', 'pipe', 'ignore'] }); } catch { done(null); return; }
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} }, 4000);
    p.stdout.on('data', (c) => { out += c; });
    p.on('error', () => { clearTimeout(t); done(null); });
    p.on('close', () => {
      clearTimeout(t);
      try {
        const st = JSON.parse(out);
        const peer = [st.Self, ...Object.values(st.Peer ?? {})].find((x) => (x?.TailscaleIPs ?? []).includes(addr));
        done(peer?.DNSName?.split('.')[0] || null);
      } catch { done(null); }
    });
  });
  return (async () => { for (const b of bins) { const n = await tryBin(b); if (n) return n; } return addr; })();
}
// Tailscale's own status (`tailscale status --json`), read without stopping anything; null when it does
// not answer. HEARTH_CODE_TAILSCALE_STATUS names a file that stands in for it (the tests).
function tailscaleStatus({ bins = TAILSCALE } = {}) {
  if (process.env.HEARTH_CODE_TAILSCALE_STATUS) { try { return Promise.resolve(JSON.parse(readFileSync(process.env.HEARTH_CODE_TAILSCALE_STATUS, 'utf8'))); } catch { return Promise.resolve(null); } }
  const tryBin = (bin) => new Promise((done) => {
    let out = '';
    let p;
    try { p = spawn(bin, ['status', '--json'], { stdio: ['ignore', 'pipe', 'ignore'] }); } catch { done(null); return; }
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} }, 4000);
    p.stdout.on('data', (c) => { out += c; });
    p.on('error', () => { clearTimeout(t); done(null); });
    p.on('close', () => { clearTimeout(t); try { done(JSON.parse(out)); } catch { done(null); } });
  });
  return (async () => { for (const b of bins) { const st = await tryBin(b); if (st) return st; } return null; })();
}
// The other Macs on this Tailscale network, for /jumptomac's box: { self, macs: [{ name, online, lastSeen }] },
// each by the name hearth attach takes (its Tailscale name); null when Tailscale does not answer.
export async function tailscaleMacs(opts) {
  const st = await tailscaleStatus(opts);
  if (!st) return null;
  const nameOf = (x) => x?.DNSName?.split('.')[0] || String(x?.HostName ?? '').toLowerCase().replace(/[^a-z0-9.-]+/g, '-');
  const macs = Object.values(st.Peer ?? {}).filter((x) => /^macos$/i.test(x?.OS ?? '')).map((x) => ({ name: nameOf(x), online: Boolean(x.Online), lastSeen: x.LastSeen && !String(x.LastSeen).startsWith('0001') ? x.LastSeen : null })).filter((m) => MAC_NAME.test(m.name));
  return { self: nameOf(st.Self), macs };
}
// The Macs /jumptomac's box lists as saved (settings.json "macs"), the one gone to last first. A Mac gone to
// before the list existed (lastMac) counts as saved.
export function savedMacs(s = loadSettings()) {
  const list = Array.isArray(s.macs) ? s.macs.filter((m) => typeof m === 'string' && MAC_NAME.test(m)) : s.lastMac ? [s.lastMac] : [];
  return s.lastMac && list.includes(s.lastMac) ? [s.lastMac, ...list.filter((m) => m !== s.lastMac)] : list;
}
export const saveMac = (host) => saveSettings({ macs: [...new Set([host, ...savedMacs()])] });
export const forgetMac = (host) => saveSettings({ macs: savedMacs().filter((m) => m !== host) });
