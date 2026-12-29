// What the window's job card reads of a background job (tools/job-look.mjs): its lines as a terminal leaves them, how far it
// has got from its own output, and what its processes do when it prints nothing.
import { test, expect } from 'bun:test';
import { tmpdir } from 'node:os';
import { Jobs } from '../src/tools/jobs.mjs';
import { screenLines, progressOf, activityOf } from '../src/tools/job-look.mjs';

const until = async (ok, ms = 8000) => { const t0 = Date.now(); while (!ok() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 25)); return ok(); };

test('a line drawn over itself with \\r shows its last state, as a terminal leaves it; colours go', () => {
  expect(screenLines('f1.bin\r\n\r  10%\r  70%\r 100% done\n\x1b[32mok\x1b[0m\n')).toEqual(['f1.bin', ' 100% done', 'ok']);
  expect(screenLines('')).toEqual([]);
});

test("rsync --progress: the whole copy goes by files, counted up by Apple's openrsync and down by GNU rsync; the file under way is its own %", () => {
  // what Apple's openrsync printed on a Mac, three files, the third under way
  const open = 'f1.bin\n\r  2097152  70%    1.99MB/s   00:00:00\r  3000000 100%    2.83MB/s   00:00:01 (xfer#1, to-check=1/4)\nf2.bin\n\r  3000000 100%    2.85MB/s   00:00:01 (xfer#2, to-check=2/4)\nf3.bin\n\r   196608   7%  193.83KB/s   00:00:14';
  expect(progressOf(open)).toEqual({ from: 'rsync', pct: 50, rate: '193.83KB/s', left: null, files: { done: 2, total: 4 }, done: 196608, filePct: 7 });
  const gnu = 'a.bin\n  100 100% 1MB/s 0:00:01 (xfr#1, to-chk=3/4)\nb.bin\n  100 100% 1MB/s 0:00:01 (xfr#2, to-chk=2/4)\nc.bin\n  40  40% 1MB/s 0:00:03';
  expect(progressOf(gnu)).toMatchObject({ pct: 50, files: { done: 2, total: 4 }, filePct: 40 });
  // one counted line only: told apart by which of the two its xfer# is nearer
  expect(progressOf('a.bin\n  100 100% 1MB/s 0:00:01 (xfr#1, to-chk=3/4)')).toMatchObject({ pct: 25, files: { done: 1, total: 4 } });
  expect(progressOf('a.bin\n  100 100% 1MB/s 0:00:01 (xfer#1, to-check=1/4)')).toMatchObject({ pct: 25, files: { done: 1, total: 4 } });
});

test("rsync --info=progress2, curl's meter, a test run and a plain % or [n/m] are read too; output that says nothing of it is null", () => {
  expect(progressOf('\r  2,489,000,000   7%   20.12MB/s    0:26:49 (xfr#1203, to-chk=540000/551765)')).toEqual({ from: 'rsync', pct: 7, rate: '20.12MB/s', left: '0:26:49', files: null, done: 2489000000, filePct: null });
  const curl = '  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current\n                                 Dload  Upload   Total   Spent    Left  Speed\n\r  7 34.0G    7 2489M    0     0  20.1M      0  0:28:52  0:02:03  0:26:49 20.3M';
  expect(progressOf(curl)).toEqual({ from: 'curl', pct: 7, done: 2489 * 1024 ** 2, total: 34 * 1024 ** 3, rate: '20.3MB/s', left: '0:26:49' });
  expect(progressOf(' 12 pass\n 1 fail\nRan 13 tests across 1 file. [210ms]')).toEqual({ from: 'tests', pass: 12, fail: 1, pct: null });
  expect(progressOf('building\n[12/40] compiling cart.mjs')).toEqual({ from: 'count', pct: 30, files: { done: 12, total: 40 } });
  expect(progressOf('Downloading model… 63.5%')).toEqual({ from: 'line', pct: 64 });
  expect(progressOf('listening on http://localhost:5173\nready')).toBe(null);
  expect(progressOf('')).toBe(null);
});

test("what a quiet command's processes do: its own, its shell left out; nothing for a helper or once it has ended", async () => {
  const jobs = new Jobs({ firstMs: 200 });
  // a shell that stays (two commands), so its own process is in the group as well
  const { job } = await jobs.start('sleep 7; echo done', { cwd: tmpdir(), sandbox: false });
  try {
    const a = await activityOf(job);
    expect(a.procs.map((p) => p.name)).toEqual(['sleep']);
    expect([typeof a.cpu, a.mem > 0, a.procs[0].pid > 0]).toEqual(['number', true, true]);
    // a network count only where the Mac's nettop is; a sleep moves no bytes over it either way
    expect(a.net === null || a.net.in + a.net.out === 0).toBe(true);
  } finally { jobs.stop(job, 'you'); }
  expect(await until(() => job.ended)).toBeTruthy();
  expect(await activityOf(job)).toBe(null);
  const { job: helper } = jobs.startAgent(async () => ({ text: 'done' }), { description: 'Find it' });
  expect(await activityOf(helper)).toBe(null);
  expect(await activityOf(null)).toBe(null);
});
