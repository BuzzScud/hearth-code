// /machines and `coding machines` (19 Dec 2026, the owner's pick "1 · Full": the Remote tool and "a /machines panel"):
// every machine the Remote tool can reach, each with what Tailscale says of it, whether ssh gets in and how fast, its door
// and the Agentic Coder it runs (a task goes through the door), and its nicknames. `/machines name m2 server-1` gives one a
// nickname the tools know it by (Remote {"machine": "m2"}); `/machines name m2` takes it away.
import { listMachines, sshCheck, machineLabel, resolveMachine, nicknames, validNick } from '../tools/machines.mjs';
import { saveSettings } from './store.mjs';
import { macVersion, readState, doorRunning } from './door.mjs';
import { findRepo, versionText } from './update.mjs';
import { statusText } from './status.mjs';

// The rows, as /status has them: { mark: ✓ (reachable), ! (it cannot be reached: why), · (this Mac, or nothing to do), what, text }.
// Every outside thing can be handed in, for the tests.
export async function machinesRows({ list = null, check = sshCheck, version = macVersion, door = () => ({ ...readState(), running: doorRunning() }), repo = findRepo(), versions = versionText } = {}) {
  const all = list ?? await listMachines();
  if (!all.length) return { head: 'No machines: Tailscale did not answer here, and ~/.ssh/config names none.', rows: [] };
  const done = await Promise.all(all.map(async (m) => {
    if (m.self) return { m };
    if (m.online === false) return { m };
    const [ssh, v] = await Promise.all([
      check(m.ssh).catch((e) => ({ ok: false, why: e.message })),
      m.tailscale && /^macos$/i.test(m.os ?? '') ? version(m.name).catch((e) => ({ why: e.message })) : null,
    ]);
    return { m, ssh, v };
  }));
  const rows = [];
  for (const { m, ssh, v } of done) {
    const what = `${machineLabel(m)}${m.self ? ' · this Mac' : ''}`;
    const where = [m.os, m.address].filter(Boolean).join(' · ');
    if (m.self) {
      const d = door();
      rows.push({ mark: '·', what, text: `${where}${where ? ' · ' : ''}door ${d.on ? (d.running ? `on (port ${d.port ?? 7790})` : 'on, not running (coding door start)') : 'off (coding door on lets your other Macs hand it tasks)'}` });
      continue;
    }
    if (m.online === false) { rows.push({ mark: '!', what, text: `${where}${where ? ' · ' : ''}offline on Tailscale${m.lastSeen ? `, last seen ${m.lastSeen}` : ''}` }); continue; }
    const parts = [where || null, m.online == null ? 'from ~/.ssh/config' : 'online'];
    parts.push(ssh?.ok ? `ssh ✓ ${ssh.ms} ms (${m.ssh})` : `ssh ✗ ${ssh?.why ?? 'not tried'}`);
    if (v) parts.push(v.why ? `door: ${v.why}` : `door ✓ ${await versions(v.commit, repo)}`);
    rows.push({ mark: ssh?.ok ? '✓' : '!', what, text: parts.filter(Boolean).join(' · ') });
  }
  const named = all.filter((m) => m.nicks.length).map((m) => `${m.nicks.join(', ')} → ${m.name}`);
  return { head: `Your machines (the Remote tool reaches them by name or nickname${named.length ? `; nicknames: ${named.join(', ')}` : ''}):`, rows };
}

// A nickname given, or taken away (no target), in settings.json "machines": the nicknames after.
export async function setNickname(nick, target) {
  if (!validNick(nick)) throw new Error(`"${nick}" cannot be a nickname: letters, digits, . _ and -, up to 31.`);
  const all = { ...(await nicknames()) };
  if (target) all[nick.toLowerCase()] = String(target).trim();
  else delete all[nick.toLowerCase()];
  saveSettings({ machines: all });
  return all;
}

// `/machines name <nickname> [machine]`: { ok, text }. Without a machine, the nickname is taken away.
export async function nameMachine(nick, target, { set = setNickname, resolve = resolveMachine } = {}) {
  if (!nick) return { ok: false, text: 'Say the nickname and the machine: /machines name m2 server-1 (without the machine, the nickname goes).' };
  if (target) {
    const r = await resolve(target);
    if (r.error) return { ok: false, text: r.error };
    if (r.machine.self) { await set(nick, r.machine.name); return { ok: true, text: `${nick} now means ${r.machine.name}, this Mac (the Remote tool sends you back to the tools here for it).` }; }
    await set(nick, r.machine.name);
    return { ok: true, text: `${nick} now means ${r.machine.name}: Remote {"machine": "${nick}"} reaches it.` };
  }
  await set(nick, null);
  return { ok: true, text: `The nickname ${nick} is gone.` };
}

export const machinesText = statusText;
