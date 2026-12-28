// The test record: one line per test run, kept on this Mac in
// ~/.hearth-code/tests/record.jsonl (HEARTH_CODE_HOME moves it, HEARTH_CODE_TEST_RECORD
// names the file outright). `bun run test` (tools/run-suite.mjs) and `bun run check` (tools/check.mjs)
// add their result with recordTest(). Beside it, flaky.jsonl: a line for each test that failed in a
// full run and passed alone (run-suite.mjs).
//
// A line:
//   { id, at, kind, name, code, model, effort, ctx, passed, total, secs, result, part, note, raw, page, bar?, failed?, flaky?, skipped? }
//   kind    suite · check · other     (KINDS below)
//   result  pass · fail · stopped · measured (a number with no pass or fail)
//   code    the commit under test ("7595055", "7595055+" with uncommitted changes)
// A later line with the same id replaces the earlier one.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, dirname, basename, resolve, relative } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { stateHome } from '../models/registry.mjs';

export const KINDS = {
  suite: ['Unit tests', 'bun test over both parts'],
  check: ['Repo check', 'is anything in the repo that should not be: secrets, packages, where the code connects'],
  other: ['Other', 'probes and one-off checks'],
};

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
export const recordFile = () => process.env.HEARTH_CODE_TEST_RECORD ?? join(process.env.HEARTH_CODE_HOME ?? stateHome(), 'tests', 'record.jsonl');

// The commit a folder of code is at. A frozen copy has no git of its own (and
// may sit inside another repo), so it is named by its folder: "main-7595055".
export function codeLabel(dir = repo) {
  const git = (...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
  const top = git('rev-parse', '--show-toplevel');
  if (top.status !== 0 || resolve(top.stdout.trim()) !== resolve(dir)) return basename(resolve(dir));
  return git('rev-parse', '--short', 'HEAD').stdout.trim() + (git('status', '--porcelain', '--untracked-files=no').stdout.trim() ? '+' : '');
}

// Where the raw results are, as the record shows it: from the repo's top when
// they are inside the repo, from ~ when elsewhere in your home folder. The
// record is mirrored to GitHub, so a full path (your account's name) stays out.
export function rawPlace(raw, top = repo) {
  const p = String(raw ?? '');
  if (!p.startsWith('/')) return p;
  const rel = relative(resolve(top), resolve(p));
  if (rel && !rel.startsWith('..')) return rel;
  if (p === homedir() || p.startsWith(`${homedir()}/`)) return `~${p.slice(homedir().length)}`;
  // A session's temporary folder (/private/tmp/claude-501/-Users-<account>/<id>/scratchpad/…)
  // names the account too: only its last part is kept.
  if (/^\/(private\/)?(tmp|var\/folders)\//.test(p)) return `a temporary folder (${basename(p)})`;
  return p;
}

// Every line of the record, newest first. A line that does not parse is skipped. The repo check
// wrote its lines as 'other' before it had a tab of its own: they are filed under 'check'.
export function readRecord(file = recordFile()) {
  if (!existsSync(file)) return [];
  const byId = new Map();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      if (!r || !r.id || !KINDS[r.kind]) continue;
      const kind = r.kind === 'other' && /^Repo check\b/.test(r.name ?? '') ? 'check' : r.kind;
      byId.set(r.id, { ...r, kind, raw: rawPlace(r.raw), model: r.model ?? null });
    } catch { /* a cut-off line */ }
  }
  return [...byId.values()].sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// Adds one run to the record. It never throws: a test must not fail because
// its result could not be written down. Returns the line, or null.
// A test that needs a tool this Mac lacks is skipped and prints "(skipped: no pytest)" (terminal/test/needs.mjs).
// skipsIn counts those lines by reason, so a run's last lines and its record say what was not run and why;
// skipWords says it: "16 no picture helper, 9 no pytest", the most first ('' when nothing was skipped).
export function skipsIn(text, into = {}) {
  for (const m of String(text ?? '').replace(/\x1b\[[0-9;]*m/g, '').matchAll(/^\(skipped: ([^)\n]+)\)$/gm)) into[m[1]] = (into[m[1]] ?? 0) + 1;
  return into;
}
export const skipWords = (why) => Object.entries(why ?? {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${n} ${k}`).join(', ');

export function recordTest(row, { file = recordFile(), quiet = false } = {}) {
  try {
    if (!KINDS[row?.kind] || !row.name) throw new Error('a line needs a kind (tasks, sets, requests, bug, suite, check, other) and a name');
    const at = row.at ?? new Date().toISOString();
    const result = row.result ?? (row.total != null && row.passed != null ? (row.passed === row.total && row.total > 0 ? 'pass' : 'fail') : 'fail');
    const line = { id: row.id ?? `${row.kind}:${at}`, at, kind: row.kind, name: row.name, code: row.code ?? codeLabel(), model: row.model ?? null, effort: row.effort ?? null, ctx: row.ctx ?? null,
      passed: row.passed ?? null, total: row.total ?? null, secs: row.secs == null ? null : Math.round(row.secs), result, part: Boolean(row.part), note: row.note ?? '', raw: rawPlace(row.raw), page: row.page ?? '',
      ...(row.bar ? { bar: String(row.bar) } : {}), ...(Array.isArray(row.failed) && row.failed.length ? { failed: row.failed.map(String).slice(0, 50) } : {}),
      // Tests that failed in a full run and passed when their file ran again alone (run-suite.mjs).
      ...(Array.isArray(row.flaky) && row.flaky.length ? { flaky: row.flaky.map(String).slice(0, 50) } : {}),
      // Tests skipped for want of a tool on this Mac, by reason: { 'no pytest': 9 } (run-suite.mjs).
      ...(row.skipped && Object.keys(row.skipped).length ? { skipped: Object.fromEntries(Object.entries(row.skipped).map(([k, n]) => [String(k), Number(n) || 0])) } : {}),
    };
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${JSON.stringify(line)}\n`);
    if (!quiet) console.log(`recorded in the test record: ${line.name} — ${line.total != null ? `${line.passed} of ${line.total}` : line.result}${line.secs != null ? `, ${line.secs.toLocaleString()} s` : ''}`);
    return line;
  } catch (e) {
    if (!quiet) console.log(`not recorded in the test record: ${e.message}`);
    return null;
  }
}

// The flaky tests' ledger, beside the record: one line each, { at, test, code }, from `bun run test` (run-suite.mjs:
// a test that failed in the busy run and passed when its file ran again alone). `bun run check` names the recent ones.
export const flakyFile = (file = recordFile()) => join(dirname(file), 'flaky.jsonl');
export function addFlaky(tests, { at = new Date().toISOString(), code = '', file = flakyFile() } = {}) {
  try {
    if (!tests?.length) return;
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, tests.map((test) => `${JSON.stringify({ at, test: String(test), code })}\n`).join(''));
  } catch { /* a ledger that cannot be written never fails a run */ }
}
// The ledger's lines since a moment, newest first.
export function readFlaky({ since = 0, file = flakyFile() } = {}) {
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return []; }
  return text.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((x) => x?.test && Date.parse(x.at) >= since).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// The models whose file is on this Mac: the Tests tab's side panel lists these.
