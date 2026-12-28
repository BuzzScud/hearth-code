// The memory's save at quit when the model is not connected (hearth not reached, no key yet): nothing connects
// after the window has gone. The save waits in a .wait file for the next window in that folder to connect, which
// hands it to its own process (AutoSave.runWaiting).
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// Each case runs in a process of its own: HOME is fixed when models/ is first imported.
function run(body) {
  const base = mkdtempSync(join(tmpdir(), 'hearth-code-start-save-'));
  const repo = join(base, 'repo');
  mkdirSync(repo, { recursive: true });
  const src = (p) => JSON.stringify(join(import.meta.dir, '..', p));
  const script = `
    const { readdirSync, readFileSync, writeFileSync, mkdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { AutoSave, waitingFor, runJob, jobsDir } = await import(${src('src/app/autosave.mjs')});
    const { URL_MODEL, MODELS } = await import(${src('../models/index.mjs')});
    const repo = ${JSON.stringify(repo)};
    const model = URL_MODEL;
    const agent = { cwd: repo, memory: {}, model, url: 'http://127.0.0.1:0', ctx: 32768, slots: null, lessons: [{ request: 'fix the legend', kind: 'fix', outcome: 'passed', files: ['legend.js'] }], messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'fix the legend' }, { role: 'assistant', content: 'Fixed.' }] };
    const files = () => { try { return readdirSync(jobsDir()).sort(); } catch { return []; } };
    const out = {};
    ${body}
    console.log(JSON.stringify(out));
    process.exit(0);
  `;
  // HEARTH_CODE_BIN: the process a save is handed to; /usr/bin/true stands in (it only has to start).
  const r = spawnSync('bun', ['-e', script], { encoding: 'utf8', env: { ...process.env, HEARTH_CODE_HOME: join(base, 'home'), HEARTH_CODE_MEMORY: join(base, 'about-you'), HEARTH_CODE_MEMORY_SAVE: 'on', HEARTH_CODE_BIN: '/usr/bin/true' }, timeout: 30_000 });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split('\n').pop());
}

test('quitting with the model off keeps the save for the next connect, and a connect hands it over on that model', () => {
  const out = run(`
    const save = new AutoSave({ agent });
    out.handed = save.leave({ stopAfter: true, modelOff: true });
    out.afterQuit = files();
    out.waiting = waitingFor(repo).length;
    out.elsewhere = waitingFor(join(repo, 'other')).length;
    // The next window here: its server answers.
    agent.url = 'http://127.0.0.1:17600'; agent.slots = { main: 0, side: 1 };
    out.ran = save.runWaiting();
    out.afterStart = files();
    const job = JSON.parse(readFileSync(join(jobsDir(), out.afterStart[0]), 'utf8'));
    out.job = { url: job.url, slot: job.slot, stopAfter: job.stopAfter, review: job.review, lessons: job.lessons.length };
  `);
  expect(out.handed).toBe(false); // nothing handed over at quit: no process loads the model for it
  expect(out.afterQuit).toHaveLength(1);
  expect(out.afterQuit[0]).toMatch(/\.wait$/);
  expect(out.waiting).toBe(1);
  expect(out.elsewhere).toBe(0); // only the folder it was made in
  expect(out.ran).toBe(1);
  expect(out.afterStart).toHaveLength(1);
  expect(out.afterStart[0]).toMatch(/\.json$/); // handed to its own process
  expect(out.job).toEqual({ url: 'http://127.0.0.1:17600', slot: 1, stopAfter: false, review: true, lessons: 1 }); // the window keeps its model
});

test('on hearth the waiting save is handed over as a hearth job: it connects again itself, and no address or key is written', () => {
  const out = run(`
    const save = new AutoSave({ agent });
    save.leave({ modelOff: true });
    agent.model = MODELS.hearth; agent.url = 'http://127.0.0.1:17600/v1'; agent.slots = null;
    agent.remoteConf = { source: 'hearth', kind: 'openai', address: 'https://customers.hearth.monster/api/v1', keyId: 'hearth' };
    out.ran = save.runWaiting();
    const job = JSON.parse(readFileSync(join(jobsDir(), files()[0]), 'utf8'));
    out.job = { url: job.url, remote: job.remote, model: job.model, slot: job.slot };
    out.text = readFileSync(join(jobsDir(), files()[0]), 'utf8');
  `);
  expect(out.ran).toBe(1);
  expect(out.job).toEqual({ url: null, remote: { source: 'hearth', kind: 'openai', address: 'https://customers.hearth.monster/api/v1', keyId: 'hearth' }, model: 'hearth', slot: null });
  expect(out.text).not.toMatch(/hc_|17600/);
});

test('a save handed over at quit never starts a model itself: with its server gone, the save waits for the next connect', async () => {
  const out = run(`
    mkdirSync(jobsDir(), { recursive: true });
    const file = join(jobsDir(), '1-1.json');
    writeFileSync(file, JSON.stringify({ cwd: repo, home: null, url: 'http://127.0.0.1:17600', remote: false, model: model.id, slot: 1, ctx: 32768, stopAfter: true, review: true, ask: false, lessons: agent.lessons, messages: agent.messages }));
    out.result = await runJob(file);
    out.files = files();
  `);
  expect(out.result).toBe(null);
  expect(out.files).toEqual(['1-1.wait']);
});

// A job file still being written does not parse yet: it is left for its writer, and an old broken one does not stop the
// others from being read (sinceLastTime ended at the first .done it could not read).
test('job files that do not parse: a fresh one is left alone, an old one goes, and the others are still read', () => {
  const out = run(`
    const { utimesSync } = await import('node:fs');
    const { sinceLastTime, pendingFor } = await import(${JSON.stringify(join(import.meta.dir, '..', 'src/app/autosave.mjs'))});
    mkdirSync(jobsDir(), { recursive: true });
    const at = (name, text, ageMs = 0) => { const f = join(jobsDir(), name); writeFileSync(f, text); if (ageMs) { const t = (Date.now() - ageMs) / 1000; utimesSync(f, t, t); } };
    at('a.done', '{ "cwd": "' + repo.replace(/\\\\/g, '/') + '", "li'); // being written
    at('b.done', 'broken', 5 * 60_000); // broken for minutes
    at('c.done', JSON.stringify({ cwd: repo, line: 'Memory: 2 saved' }));
    at('d.wait', '{ "at": "', 0);
    at('e.pending', '{ "at": "', 0);
    at('f.wait', 'broken', 5 * 60_000);
    out.lines = sinceLastTime(repo);
    out.waiting = waitingFor(repo).length;
    out.pending = pendingFor(repo).length;
    out.files = files();
  `);
  expect(out.lines).toEqual(['Memory, saved when you last quit: 2 saved']);
  expect(out.files).toEqual(['a.done', 'd.wait', 'e.pending']); // the fresh ones stay for their writers; c was read and let go
  expect(out.waiting).toBe(0);
  expect(out.pending).toBe(0);
});
