// Long chats on hearth at the same time, on this Mac (20 Dec 2026, the owner's pick "Long chats no more than seats", from
// the prompt-size report): hearth's fast servers (Neptune, Oceanus) have two seats each, and a seat holds one chat's
// reading. That morning three long chats of the M2's coder worked at once; they pushed each other off the fast seats onto
// Pontus and Mini 2, which read each one again from the start (164-189 s before the first word, against under a second on
// the seat that held it). Every window and tab on this Mac writes its long chat here while it works, and a third one is
// told so before it starts: finishing one first is quicker. It still goes on: the warning changes nothing it sends.
// One small file in hearth code's home (HEARTH_CODE_HOME, read at each use, so a test's own home holds it), as busy.mjs's.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { HOME } from '../../../models/index.mjs';

// A chat this long or longer counts (tokens): a whole read of it on a slow server takes a minute and more.
export const LONG_CHAT = 65_536;
// Seats on each of hearth's fast servers: a third long chat pushes one out.
export const FAST_SEATS = 2;
// A chat that hasn't said it is working for this long is over (its window closed, or the Mac slept).
export const LONG_FRESH_MS = 3 * 60_000;

const longFile = () => join(process.env.HEARTH_CODE_HOME ?? HOME, 'long-chats.json');
const readAll = (file) => { try { const v = JSON.parse(readFileSync(file, 'utf8')); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const alive = (pid) => { if (!(Number(pid) > 0)) return false; try { process.kill(Number(pid), 0); return true; } catch (e) { return e?.code === 'EPERM'; } };
// The chats still working: fresh, and their process still running.
function current(all, now) {
  const out = {};
  for (const [id, v] of Object.entries(all)) if (v && now - (Number(v.at) || 0) < LONG_FRESH_MS && alive(v.pid)) out[id] = v;
  return out;
}
const save = (file, all) => {
  try {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(all));
    renameSync(tmp, file);
  } catch { /* a warning only: nothing depends on it */ }
};

// This chat is working and long (id: its process and conversation). → how many other long chats are working now.
export function markLong(id, { tokens = 0, now = Date.now(), file = longFile(), pid = process.pid } = {}) {
  const all = current(readAll(file), now);
  const others = Object.keys(all).filter((k) => k !== id).length;
  all[id] = { pid, at: now, tokens: Math.round(tokens) };
  save(file, all);
  return others;
}
// This chat stopped working (its request ended), or isn't long any more.
export function clearLong(id, { now = Date.now(), file = longFile() } = {}) {
  const all = readAll(file);
  if (!(id in all)) return;
  delete all[id];
  save(file, current(all, now));
}
// What the third long chat is told.
export const longChatsWords = (others) =>
  `${others} other long chat${others === 1 ? ' is' : 's are'} working on hearth from this Mac. Its fast servers have ${FAST_SEATS} seats each, so this one may push one of them out, and that chat then reads everything again (1-3 minutes). Finishing one first is quicker; this one goes on.`;
