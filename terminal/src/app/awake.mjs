// Keeps this Mac awake while a loop is on (23 Dec 2026, "a loop that is truly a loop": a Mac asleep runs nothing). macOS's own
// caffeinate: -i holds off idle sleep, -s sleep on mains power too, -w lets it go with this process, so nothing is left on if
// the process ends however it ends. The display still sleeps. Only on a Mac; HEARTH_CODE_LOOPS_AWAKE=off: never (the tests' preload).
import { spawn } from 'node:child_process';
import { noted } from '../quiet.mjs';

const isOff = (v) => /^(off|0|false|no)$/i.test(String(v ?? ''));

// awake(true) holds it, awake(false) lets go; answers whether it is held.
export function keepAwake({ pid = process.pid, env = process.env, start = spawn, platform = process.platform } = {}) {
  let child = null;
  return (on) => {
    if (on && !child && platform === 'darwin' && !isOff(env.HEARTH_CODE_LOOPS_AWAKE)) {
      try {
        const c = start('/usr/bin/caffeinate', ['-i', '-s', '-w', String(pid)], { stdio: 'ignore', detached: false });
        child = c;
        c.on?.('exit', () => { if (child === c) child = null; });
        c.on?.('error', (e) => { noted('loops awake', e); if (child === c) child = null; });
        c.unref?.();
      } catch (e) { noted('loops awake', e); child = null; }
    }
    if (!on && child) { try { child.kill(); } catch { /* it went on its own */ } child = null; }
    return Boolean(child);
  };
}
