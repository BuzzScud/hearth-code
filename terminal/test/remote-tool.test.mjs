// The Remote tool and your other machines (tools/machines.mjs, tools/remote.mjs, app/door.mjs task, app/machines-panel.mjs; 19 Dec 2026, the
// owner: "can we also add tools to talk to another machine? like my m4 and m2? over tailscale?"). No test reaches a real
// machine: Tailscale's status is a file (HEARTH_CODE_TAILSCALE_STATUS), ~/.ssh/config is a file (HEARTH_CODE_SSH_CONFIG), and ssh is
// a stand-in (HEARTH_CODE_SSH_BIN) that runs the command here, in a session of its own, with a home folder of its own as the
// other machine's, and ends the command's input when it is stopped, as a dropped connection does.
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, realpathSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.HEARTH_CODE_MEMORY_SAVE = 'off';
const base = realpathSync(mkdtempSync(join(tmpdir(), 'hearth-code-remote-')));
const there = join(base, 'm2-home'); // the other machine's home folder
mkdirSync(there, { recursive: true });
const fakeSsh = join(base, 'fake-ssh.mjs');
writeFileSync(fakeSsh, `#!${process.execPath}
// The test's ssh: options, the machine, the command; the command runs here in a session of its own, with the PATH sshd gives one.
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
const a = process.argv.slice(2);
let i = 0;
const opts = [];
while (i < a.length && a[i].startsWith('-')) { if (a[i] === '-o') { opts.push(a[i + 1]); i += 2; } else { opts.push(a[i]); i++; } }
const target = a[i];
const command = a[i + 1] ?? '';
if (process.env.FAKE_SSH_LOG) appendFileSync(process.env.FAKE_SSH_LOG, JSON.stringify({ target, opts, command }) + '\\n');
if (/@down$/.test(target)) { process.stderr.write('ssh: connect to host down port 22: Operation timed out\\n'); process.exit(255); }
if (/@locked$/.test(target)) { process.stderr.write('me@locked: Permission denied (publickey,password,keyboard-interactive).\\n'); process.exit(255); }
const child = spawn('/bin/zsh', ['-f', '-c', command], { cwd: process.env.FAKE_SSH_HOME, detached: true, stdio: ['pipe', 'inherit', 'inherit'], env: { ...process.env, HOME: process.env.FAKE_SSH_HOME, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' } }); // the PATH sshd gives a command
child.stdin.on('error', () => {});
process.stdin.pipe(child.stdin);
const bye = () => { try { child.stdin.end(); } catch {} setTimeout(() => process.exit(255), 30); };
process.on('SIGTERM', bye);
process.on('SIGINT', bye);
child.on('exit', (code, sig) => process.exit(code ?? 255));
`);
chmodSync(fakeSsh, 0o755);
const sshLog = join(base, 'ssh.log');
const tsFile = join(base, 'tailscale.json');
writeFileSync(tsFile, JSON.stringify({
  Self: { DNSName: 'mac-mini.tail.ts.net.', HostName: 'My Mac mini', OS: 'macOS', TailscaleIPs: ['100.64.0.4'], Online: true },
  Peer: {
    a: { DNSName: 'server-1.tail.ts.net.', HostName: 'Server-1', OS: 'macOS', TailscaleIPs: ['100.64.0.2', 'fd7a:115c:a1e0::1'], Online: true },
    b: { DNSName: 'storage-box.tail.ts.net.', HostName: 'storage-box', OS: 'linux', TailscaleIPs: ['100.64.0.3'], Online: true },
    c: { DNSName: 'old-laptop.tail.ts.net.', HostName: 'old-laptop', OS: 'macOS', TailscaleIPs: ['100.64.0.5'], Online: false, LastSeen: '2026-12-01T10:00:00Z' },
  },
}));
const sshConfig = join(base, 'ssh-config');
writeFileSync(sshConfig, ['Host droplet', '  HostName 203.0.113.10', '  User root', 'Host server-1 100.64.0.2', '  User me', 'Host *', '  UseKeychain yes', 'Host lab-box', '  HostName 10.0.0.38'].join('\n'));
Object.assign(process.env, { HEARTH_CODE_SSH_BIN: fakeSsh, FAKE_SSH_HOME: there, FAKE_SSH_LOG: sshLog, HEARTH_CODE_TAILSCALE_STATUS: tsFile, HEARTH_CODE_SSH_CONFIG: sshConfig });

const M = await import('../src/tools/machines.mjs');
const R = await import('../src/tools/remote.mjs');
const { Jobs } = await import('../src/tools/jobs.mjs');
const { waitFor } = await import('../src/tools/watch.mjs');
const { decide, DONT_ASK } = await import('../src/agent/permissions.mjs');
const { execute } = await import('../src/agent/tools.mjs');
const { machinesRows, nameMachine, setNickname } = await import('../src/app/machines-panel.mjs');
// The owner's nicknames, as /machines name sets them (in this test's own settings.json).
await setNickname('m2', 'server-1');
await setNickname('m4', 'mac-mini');
const until = async (ok, ms = 8000) => { const t0 = Date.now(); while (!ok() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 25)); return ok(); };
const project = () => { const d = realpathSync(mkdtempSync(join(base, 'project-'))); writeFileSync(join(d, 'notes.txt'), 'one\ntwo\n'); return d; };
const env = (cwd, extra = {}) => ({ cwd, signal: new AbortController().signal, jobs: new Jobs({ firstMs: 50 }), ...extra });
// The programs whose whole command is this (not a shell whose command line only holds its words, as a test runner's may).
const pids = (command) => String(spawnSync('pgrep', ['-f', `^${command}$`], { encoding: 'utf8' }).stdout ?? '').trim().split('\n').filter(Boolean);

test('the machines: Tailscale, ~/.ssh/config and your nicknames, merged; this Mac is known as itself', async () => {
  const list = await M.listMachines({ nicks: { m2: 'server-1', m4: 'mac-mini' } });
  const by = Object.fromEntries(list.map((m) => [m.name, m]));
  expect(Object.keys(by)).toEqual(['mac-mini', 'server-1', 'storage-box', 'old-laptop', 'droplet', 'lab-box']);
  expect(by['mac-mini']).toMatchObject({ self: true, nicks: ['m4'], ssh: null, address: '100.64.0.4' });
  // server-1's Host block joins it: ssh is given the Host name, so its user and key hold.
  expect(by['server-1']).toMatchObject({ self: false, nicks: ['m2'], ssh: 'server-1', address: '100.64.0.2', os: 'macOS', online: true, aliases: ['100.64.0.2'] });
  expect(by['server-1'].config.user).toBe('me');
  expect(by['storage-box']).toMatchObject({ ssh: 'storage-box', os: 'linux', config: null });
  expect(by['old-laptop']).toMatchObject({ online: false, lastSeen: '2026-12-01T10:00:00Z' });
  expect(by.droplet).toMatchObject({ tailscale: false, online: null, ssh: 'droplet', address: '203.0.113.10' });
  expect(M.sshConfigHosts({ text: 'Host *\n  User x\nHost a b\n  Port 2222\n' })).toEqual([{ names: ['a', 'b'], hostName: null, user: null, port: 2222 }]);
  const r = await M.resolveMachine('M2', { nicks: { m2: 'server-1' } });
  expect(r.machine.name).toBe('server-1');
  expect((await M.resolveMachine('100.64.0.2', { nicks: {} })).machine.name).toBe('server-1');
  expect((await M.resolveMachine('nope', { nicks: {} })).error).toMatch(/^There is no machine called "nope"\. The machines known: mac-mini = this machine, server-1, /);
  expect((await M.resolveMachine('root@203.0.113.9', { nicks: {} })).machine).toMatchObject({ ssh: 'root@203.0.113.9' });
  expect(() => M.sshArgs('-oProxyCommand=x', 'true')).toThrow('is not a machine name');
  expect(M.sshArgs('server-1', 'ls')).toEqual(['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=4', '-T', 'server-1', 'ls']);
});

test('a nickname is saved in settings.json and found by every tool; /machines name takes it away again', async () => {
  const set = await nameMachine('m2', 'server-1');
  expect(set).toEqual({ ok: true, text: 'm2 now means server-1: Remote {"machine": "m2"} reaches it.' });
  expect(await M.nicknames()).toEqual({ m2: 'server-1', m4: 'mac-mini' });
  expect((await nameMachine('m9', 'nope')).ok).toBe(false);
  expect((await M.resolveMachine('m2')).machine.name).toBe('server-1');
  expect((await nameMachine('m2', null)).text).toBe('The nickname m2 is gone.');
  expect(await M.nicknames()).toEqual({ m4: 'mac-mini' });
  await expect(setNickname('bad name!', 'x')).rejects.toThrow('cannot be a nickname');
  await nameMachine('m2', 'server-1');
  expect((await nameMachine('m4', 'mac-mini')).text).toBe('m4 now means mac-mini, this Mac (the Remote tool sends you back to the tools here for it).');
});

test('run: the output and exit code there, from its folder, with the usual PATH; a folder that is not there is said', async () => {
  const cwd = project();
  mkdirSync(join(there, 'site'), { recursive: true });
  writeFileSync(join(there, 'site', 'index.html'), '<h1>hi</h1>\n');
  const r = await R.remoteTool({ action: 'run', machine: 'm2', command: 'ls; echo "PATH has bun: $(echo $PATH | grep -c .bun/bin)"; exit 3', cwd: '~/site' }, env(cwd));
  expect(r.text).toBe('index.html\nPATH has bun: 1\n(exit code 3 on m2 (server-1))');
  expect(r.error).toBe(true);
  const ok = await R.remoteTool({ action: 'run', machine: 'm2', command: 'echo fine' }, env(cwd));
  expect(ok).toEqual({ text: 'fine\n(exit code 0 on m2 (server-1))' });
  const log = readFileSync(sshLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  expect(log.at(-1).target).toBe('server-1');
  expect(log.at(-1).opts).toEqual(['BatchMode=yes', 'ConnectTimeout=10', 'ServerAliveInterval=15', 'ServerAliveCountMax=4', '-T']);
  const no = await R.remoteTool({ action: 'run', machine: 'm2', command: 'pwd', cwd: '~/not-here' }, env(cwd));
  expect(no.text).toContain('(There is no folder ~/not-here on m2 (server-1).)');
  expect((await R.remoteTool({ action: 'run', machine: 'm4', command: 'ls' }, env(cwd))).text).toBe('m4 (mac-mini) is this machine: use Bash, Read and the other tools here for it.');
  expect((await R.remoteTool({ action: 'run', machine: 'old-laptop', command: 'ls' }, env(cwd))).text).toMatch(/^old-laptop is offline on Tailscale \(Tailscale last saw it 2026-12-01T10:00:00Z\)/);
});

test('a command cut off here is stopped there too: its time limit and esc', async () => {
  const cwd = project();
  const t0 = Date.now();
  const r = await R.remoteTool({ action: 'run', machine: 'm2', command: 'echo started; sleep 41399; echo never', timeout: 1 }, env(cwd));
  expect(Date.now() - t0).toBeLessThan(5000);
  expect(r.text).toBe('started\n(stopped after 1 s, there too; for a longer one use action job)');
  expect(await until(() => pids('sleep 41399').length === 0, 3000)).toBe(true);
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 400);
  const esc = await R.remoteTool({ action: 'run', machine: 'm2', command: 'sleep 41398' }, env(cwd, { signal: ac.signal }));
  expect(esc.text).toMatch(/^Stopped by the user; it was stopped on m2 \(server-1\) too\./);
  expect(await until(() => pids('sleep 41398').length === 0, 3000)).toBe(true);
});

test('ssh that does not get there says why and what to do, never asking for a password', async () => {
  const cwd = project();
  const down = await R.remoteTool({ action: 'run', machine: 'me@down', command: 'ls' }, env(cwd));
  expect(down.text).toContain('did not answer from this Mac');
  const locked = await R.remoteTool({ action: 'run', machine: 'me@locked', command: 'ls' }, env(cwd));
  expect(locked.text).toContain('wants a password, which commands here cannot type. Never ask for it in the chat.');
  expect(locked.error).toBe(true);
});

test('read and write a file there: numbered lines, pages, a folder, one not there; write makes its folders', async () => {
  const cwd = project();
  const w = await R.remoteTool({ action: 'write', machine: 'm2', path: '~/notes/today.md', content: 'line 1\nline 2\nline 3\n' }, env(cwd));
  expect(w.text).toBe('Wrote ~/notes/today.md on m2 (server-1) (21 bytes).');
  expect(readFileSync(join(there, 'notes', 'today.md'), 'utf8')).toBe('line 1\nline 2\nline 3\n');
  const a = await R.remoteTool({ action: 'write', machine: 'm2', path: '~/notes/today.md', content: 'line 4\n', append: true }, env(cwd));
  expect(a.text).toBe('Added to ~/notes/today.md on m2 (server-1) (7 bytes; 28 bytes now).');
  const r = await R.remoteTool({ action: 'read', machine: 'm2', path: '~/notes/today.md', offset: 2, limit: 2 }, env(cwd));
  expect(r.text).toBe('~/notes/today.md on m2 (server-1):\n     2\tline 2\n     3\tline 3\n(4 lines; lines 2–3 shown. offset 4 reads on.)');
  expect((await R.remoteTool({ action: 'read', machine: 'm2', path: '~/notes' }, env(cwd))).text).toMatch(/^~\/notes on m2 \(server-1\) is a folder:\n[\s\S]*today\.md/);
  expect((await R.remoteTool({ action: 'read', machine: 'm2', path: '~/nothing.txt' }, env(cwd))).text).toBe('There is no file ~/nothing.txt on m2 (server-1).');
  writeFileSync(join(there, 'pic.bin'), Buffer.from([0, 1, 2, 3, 0, 255]));
  expect((await R.remoteTool({ action: 'read', machine: 'm2', path: '~/pic.bin' }, env(cwd))).text).toBe('~/pic.bin on m2 (server-1) is not text (6 bytes). Copy it here with action copy to look at it.');
  // A name with a quote and a space in it reaches the shell there whole.
  const odd = await R.remoteTool({ action: 'write', machine: 'm2', path: "~/it's here.txt", content: 'ok' }, env(cwd));
  expect(odd.error).toBeUndefined();
  expect(readFileSync(join(there, "it's here.txt"), 'utf8')).toBe('ok');
});

test('copy a file and a folder either way; the side here stays in the project (but in Bypass)', async () => {
  const cwd = project();
  expect((await R.remoteTool({ action: 'copy', from: 'notes.txt', to: 'm2:~/inbox/' }, env(cwd))).text).toBe(`Copied notes.txt (8 bytes) to ${there}/inbox/notes.txt on m2 (server-1).`);
  expect(readFileSync(join(there, 'inbox', 'notes.txt'), 'utf8')).toBe('one\ntwo\n');
  writeFileSync(join(there, 'report.csv'), 'a,b\n1,2\n');
  expect((await R.remoteTool({ action: 'copy', from: 'm2:~/report.csv', to: 'data/report.csv' }, env(cwd))).text).toBe('Copied ~/report.csv from m2 (server-1) to data/report.csv (8 bytes).');
  expect(readFileSync(join(cwd, 'data', 'report.csv'), 'utf8')).toBe('a,b\n1,2\n');
  mkdirSync(join(cwd, 'site', 'img'), { recursive: true });
  writeFileSync(join(cwd, 'site', 'index.html'), '<p>x</p>');
  writeFileSync(join(cwd, 'site', 'img', 'a.svg'), '<svg/>');
  expect((await R.remoteTool({ action: 'copy', from: 'site', to: 'm2:~/www/site' }, env(cwd))).text).toMatch(/^Copied the folder site into ~\/www\/site on m2 \(server-1\)/);
  expect(readFileSync(join(there, 'www', 'site', 'img', 'a.svg'), 'utf8')).toBe('<svg/>');
  expect(existsSync(join(there, 'www', 'site', '._index.html'))).toBe(false);
  expect((await R.remoteTool({ action: 'copy', from: 'm2:~/www/site', to: 'back' }, env(cwd))).text).toMatch(/^Copied the folder ~\/www\/site from m2 \(server-1\) into back/);
  expect(readFileSync(join(cwd, 'back', 'index.html'), 'utf8')).toBe('<p>x</p>');
  expect((await R.remoteTool({ action: 'copy', from: 'm2:~/report.csv', to: '/tmp/x.csv' }, env(cwd))).text).toContain('outside the project folder');
  expect((await R.remoteTool({ action: 'copy', from: 'a', to: 'b' }, env(cwd))).text).toContain('write exactly one side as machine:path');
  expect((await R.remoteTool({ action: 'copy', from: 'm2:~/missing', to: 'x' }, env(cwd))).text).toBe('There is no ~/missing on m2 (server-1).');
});

test('a job there is a job here: WaitFor waits for its line, its end is news, and a stop ends it there', async () => {
  const cwd = project();
  const e = env(cwd);
  const ended = [];
  e.jobs.onEnd = (j) => ended.push(j);
  const r = await R.remoteTool({ action: 'job', machine: 'm2', command: 'echo building; sleep 0.5; echo " 7 pass"; echo " 0 fail"' }, e);
  expect(r.text).toMatch(/^Started job1 on m2 \(server-1\): echo building/);
  const job = e.jobs.get('job1');
  expect(job.command).toBe('on m2 (server-1): echo building; sleep 0.5; echo " 7 pass"; echo " 0 fail"');
  const w = await waitFor({ for: 'job', job: 'job1', timeout: 20 }, { cwd, jobs: e.jobs });
  expect(w.text).toMatch(/job1 ended, exit code 0, after \d+ s\. Tests: 7 passed, 0 failed\./);
  expect(ended).toEqual([job]);
  const long = await R.remoteTool({ action: 'job', machine: 'm2', command: 'sleep 41397' }, e);
  expect(long.text).toMatch(/^Started job2/);
  expect(await until(() => pids('sleep 41397').length > 0, 3000)).toBe(true); // the sleep there
  e.jobs.stop(e.jobs.get('job2'), 'model');
  expect(await until(() => pids('sleep 41397').length === 0, 4000)).toBe(true);
  expect(await until(() => e.jobs.get('job2').ended)).toBeTruthy();
});

test('a task over ssh when the other Mac\'s door is not there: its steps as they come, its answer as news', async () => {
  const cwd = project();
  // The "coding" over there: prints the feed of a run, as coding -p --events does, and its answer on stderr.
  mkdirSync(join(there, '.local', 'bin'), { recursive: true });
  writeFileSync(join(there, '.local', 'bin', 'coding'), `#!/bin/sh
echo "args: $*" >&2
printf '%s\\n' '{"v":1,"t":"turn-start","at":1}'
printf '%s\\n' '{"v":1,"t":"tool","at":2,"name":"Read","label":"Read","arg":"package.json"}'
printf '%s\\n' '{"v":1,"t":"tool","at":3,"name":"Bash","label":"Bash","arg":"npm test","error":true,"view":{"message":"exit code 1"}}'
printf '%s\\n' '{"v":1,"t":"assistant","at":4,"text":"The tests fail in one place: sum.js adds strings. Fixed it; 12 pass now."}'
echo "The tests fail in one place" >&2
`);
  chmodSync(join(there, '.local', 'bin', 'coding'), 0o755);
  const e = env(cwd);
  const news = [];
  e.jobs.onEnd = (j) => news.push(j);
  const r = await R.remoteTool({ action: 'task', machine: 'm2', prompt: 'make the tests pass', folder: '~/site', mode: 'edits' }, e);
  expect(r.text).toMatch(/^Handed the task to m2 \(server-1\)'s hearth code as job1 \(mode edits, in ~\/site\)\./);
  expect(await until(() => news.length === 1, 15000)).toBe(true);
  const job = news[0];
  expect(job.kind).toBe('task');
  expect(job.code).toBe(0);
  expect(job.out).toContain("(the door: no key for server-1's door is kept here");
  expect(job.out).toContain('• Read package.json\n• Bash npm test ✗ exit code 1\n');
  expect(job.report).toBe('Its answer:\nThe tests fail in one place: sum.js adds strings. Fixed it; 12 pass now.');
  const log = readFileSync(sshLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  expect(log.at(-1).command).toContain("coding -p --events --mode edits --folder ~/'site' 'make the tests pass'");
  // No coding there: said plainly. (Only the far side's PATH is looked in: the stand-in gives the PATH sshd gives a command,
  // then the far side's own folders come first, so this Mac's coding is never run.)
  rmSync(join(there, '.local', 'bin', 'coding'));
  const e2 = env(cwd);
  const done2 = [];
  e2.jobs.onEnd = (j) => done2.push(j);
  await R.remoteTool({ action: 'task', machine: 'm2', prompt: 'x', folder: '~' }, e2);
  expect(await until(() => done2.length === 1, 15000)).toBe(true);
  expect(done2[0].report).toContain('has no coding command: install hearth code there first');
  expect((await R.remoteTool({ action: 'task', machine: 'm2', prompt: 'x' }, env(cwd))).text).toContain('needs "folder"');
});

test('what Remote may do: read freely, ask to change every time, a secret always asks, the hard stops hold; Bypass runs it all', () => {
  const ctx = (mode) => ({ mode, cwd: base, inside: true, rules: {} });
  const read = [
    { action: 'machines' }, { action: 'read', machine: 'm2', path: '~/a.txt' }, { action: 'run', machine: 'm2', command: 'git status && ls -la' },
    { action: 'run', machine: 'm2', command: 'cd ~/site && bun test' }, { action: 'job', machine: 'm2', command: 'tail -f /var/log/system.log' }, { action: 'task', machine: 'm2', prompt: 'look', folder: '~', mode: 'plan' },
  ];
  const change = [
    { action: 'run', machine: 'm2', command: 'npm install' }, { action: 'write', machine: 'm2', path: 'a', content: 'x' }, { action: 'copy', from: 'a', to: 'm2:b' },
    { action: 'job', machine: 'm2', command: 'npm run dev' }, { action: 'task', machine: 'm2', prompt: 'fix it', folder: '~' },
  ];
  for (const mode of ['ask', 'edits', 'auto', 'plan']) for (const a of read) expect(decide('Remote', a, ctx(mode))).toEqual({ decision: 'allow' });
  for (const mode of ['ask', 'edits', 'auto']) for (const a of change) expect(decide('Remote', a, ctx(mode))).toEqual({ decision: 'ask', once: true });
  for (const a of change) expect(decide('Remote', a, ctx('plan')).decision).toBe('deny');
  for (const a of change) expect(decide('Remote', a, ctx('bypass')).decision).toBe('allow');
  for (const a of [{ action: 'read', machine: 'm2', path: '~/.ssh/id_ed25519' }, { action: 'run', machine: 'm2', command: 'cat ~/site/.env' }, { action: 'run', machine: 'm2', command: 'cat ~/.zsh_history' }, { action: 'copy', from: 'm2:~/.aws/credentials', to: 'x' }]) {
    expect(R.remoteNeeds(a)).toBe('secret');
    expect(decide('Remote', a, ctx('ask'))).toEqual({ decision: 'ask', once: true });
  }
  expect(decide('Remote', { action: 'run', machine: 'm2', command: 'rm -rf ~' }, ctx('ask')).decision).toBe('deny');
  expect(decide('Remote', { action: 'run', machine: 'm2', command: 'rm -rf ~' }, ctx('bypass')).decision).toBe('allow');
  expect(decide('Remote', { action: 'run', machine: 'm2', command: 'npm install' }, ctx(DONT_ASK)).decision).toBe('deny');
  expect(decide('Remote', { action: 'run', machine: 'm2', command: 'ls' }, ctx(DONT_ASK)).decision).toBe('allow');
});

test('the Remote tool through execute, and the /machines rows: online, ssh, the door, offline, this Mac', async () => {
  const cwd = project();
  const r = await execute('Remote', { action: 'machines' }, {}, { cwd, maxResultChars: 4000, permissionsNow: () => ({ mode: 'ask' }), signal: new AbortController().signal, jobs: null });
  expect(r.text).toMatch(/^m4 \(mac-mini\) · macOS · this machine · 100\.64\.0\.4\nm2 \(server-1\) · macOS · online · 100\.64\.0\.2 · ssh server-1\n/);
  expect(r.text).toContain('old-laptop · macOS · offline, last seen 2026-12-01T10:00:00Z');
  const p = await machinesRows({ check: async (t) => (t === 'server-1' ? { ok: true, ms: 42 } : { ok: false, why: 'no answer in time' }), version: async (h) => (h === 'server-1' ? { commit: 'a'.repeat(40) } : { why: 'no key for its door kept here yet' }), door: () => ({ on: true, running: true, port: 7790 }), versions: async () => "GitHub's main (aaaaaaa)" });
  const row = (w) => p.rows.find((x) => x.what.startsWith(w));
  expect(row('m4')).toEqual({ mark: '·', what: 'm4 (mac-mini) · this Mac', text: 'macOS · 100.64.0.4 · door on (port 7790)' });
  expect(row('m2')).toEqual({ mark: '✓', what: 'm2 (server-1)', text: "macOS · 100.64.0.2 · online · ssh ✓ 42 ms (server-1) · door ✓ GitHub's main (aaaaaaa)" });
  expect(row('old-laptop').mark).toBe('!');
  expect(row('droplet')).toMatchObject({ mark: '!', text: '203.0.113.10 · from ~/.ssh/config · ssh ✗ no answer in time' });
  expect(p.head).toContain('nicknames: m4 → mac-mini, m2 → server-1');
});

test('a task through the door: hearth -p --events there, in its folder and mode, its events as they come; a stop stops it there', async () => {
  const D = await import('../src/app/door.mjs');
  const { saveKey } = await import('../../models/index.mjs');
  const launcher = join(base, 'fake-coding.sh');
  const argsLog = join(base, 'launcher-args.log');
  // The other Mac's hearth code (the door runs its launcher): the feed of a run on stdout, its answer on stderr.
  writeFileSync(launcher, `#!/bin/sh
for a in "$@"; do printf '%s\\n' "$a"; done > ${argsLog}
case "$*" in *forever*) sleep 41396 ;; esac
echo '{"v":1,"t":"tool","at":1,"name":"Read","label":"Read","arg":"a.js","view":{"kind":"file","text":"${'x'.repeat(3000)}"}}'
echo '{"v":1,"t":"assistant","at":2,"text":"a is 1."}'
echo 'not a line of the feed'
echo 'a is 1.' >&2
`);
  chmodSync(launcher, 0o755);
  const folder = realpathSync(mkdtempSync(join(base, 'door-project-')));
  const door = await D.openDoor({ host: '127.0.0.1', port: 0, key: 'task-k', mac: 'server-1', peerName: () => 'mac-mini', startEnv: { ...process.env, HEARTH_CODE_LAUNCHER: launcher }, taskWaitMs: 500 });
  process.env.HEARTH_CODE_DOOR_AT = `server-1=127.0.0.1:${door.address().port}`;
  try {
    await expect(D.taskOnMac('server-1', { folder, prompt: 'what is a?' })).rejects.toMatchObject({ nokey: true });
    saveKey('task-k', 'door-server-1', 'test');
    const events = [];
    const r = await D.taskOnMac('server-1', { folder, prompt: 'what is a?', mode: 'plan' }, { onEvent: (e) => events.push(e) });
    expect(r).toEqual({ code: 0, err: 'a is 1.\n' });
    expect(events).toEqual([{ t: 'tool', name: 'Read', label: 'Read', arg: 'a.js', error: false }, { t: 'assistant', text: 'a is 1.' }]); // a file's text stays there
    expect(readFileSync(argsLog, 'utf8').split('\n').slice(0, 7)).toEqual(['-p', '--events', '--mode', 'plan', '--folder', folder, 'what is a?']);
    // A prompt longer than a hello may be (4 KB) goes whole, in a frame of its own.
    const long = `fix it: ${'y'.repeat(6000)}`;
    await D.taskOnMac('server-1', { folder, prompt: long, mode: 'nonsense' });
    const sent = readFileSync(argsLog, 'utf8').split('\n');
    expect(sent[3]).toBe('auto'); // a mode it does not know is auto
    expect(sent[6]).toBe(long);
    await expect(D.taskOnMac('server-1', { folder: join(base, 'not-here'), prompt: 'x' })).rejects.toThrow('No folder');
    // Stopped here: the run there stops with it.
    const ac = new AbortController();
    const running = D.taskOnMac('server-1', { folder, prompt: 'wait forever' }, { signal: ac.signal });
    expect(await until(() => pids('sleep 41396').length > 0, 5000)).toBe(true);
    ac.abort();
    await expect(running).rejects.toMatchObject({ stopped: true });
    expect(await until(() => pids('sleep 41396').length === 0, 6000)).toBe(true);
    // The Remote tool's task goes through the door when a key is kept for it; the answer is the job's report.
    const e = env(project());
    const done = [];
    e.jobs.onEnd = (j) => done.push(j);
    await R.remoteTool({ action: 'task', machine: 'm2', prompt: 'what is a?', folder }, e);
    expect(await until(() => done.length === 1, 15000)).toBe(true);
    expect(done[0].out).toBe("(through m2 (server-1)'s door)\n• Read a.js\n");
    expect(done[0].report).toBe('Its answer:\na is 1.');
    expect(done[0].code).toBe(0);
    saveKey('wrong', 'door-server-1', 'test');
    await expect(D.taskOnMac('server-1', { folder, prompt: 'x' })).rejects.toThrow("server-1's door did not take the key kept here");
  } finally { door.close(); delete process.env.HEARTH_CODE_DOOR_AT; }
});

test('an older door says it cannot take a task, and the Remote tool goes over ssh instead', async () => {
  const net = await import('node:net');
  const D = await import('../src/app/door.mjs');
  const { F, frame } = await import('../src/app/sessions.mjs');
  const { saveKey } = await import('../../models/index.mjs');
  const old = net.createServer((s) => { s.once('data', () => s.end(frame(F.NOTE, { text: 'the door does not know that' }))); });
  await new Promise((r) => old.listen(0, '127.0.0.1', r));
  process.env.HEARTH_CODE_DOOR_AT = `server-1=127.0.0.1:${old.address().port}`;
  saveKey('old-k', 'door-server-1', 'test');
  try {
    await expect(D.taskOnMac('server-1', { folder: base, prompt: 'x' })).rejects.toMatchObject({ older: true, message: 'server-1 runs an older hearth code, whose door cannot take a task yet (it updates at its next start)' });
    const e = env(project());
    const done = [];
    e.jobs.onEnd = (j) => done.push(j);
    await R.remoteTool({ action: 'task', machine: 'm2', prompt: 'what is a?', folder: '~' }, e);
    expect(await until(() => done.length === 1, 15000)).toBe(true);
    expect(done[0].out).toContain('(the door: server-1 runs an older hearth code, whose door cannot take a task yet (it updates at its next start); going over ssh instead)');
    expect(JSON.parse(readFileSync(sshLog, 'utf8').trim().split('\n').at(-1)).command).toContain("coding -p --events --mode auto --folder ~ 'what is a?'");
  } finally { old.close(); delete process.env.HEARTH_CODE_DOOR_AT; }
});
