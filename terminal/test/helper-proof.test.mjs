// A helper's report checked against the files (src/agent/helper-proof.mjs, 28 Oct 2026): the lines it cites read from
// the files, a cite a few lines off shown at the right line, and what the files do not have named. No model.
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkReport, citesOf, claimedArtifacts, namesOf, proofBlock, refutedMissing, recheckNote } from '../src/agent/helper-proof.mjs';

const cwd = mkdtempSync(join(tmpdir(), 'hearth-code-proof-'));
mkdirSync(join(cwd, 'src', 'app'), { recursive: true });
writeFileSync(join(cwd, 'src', 'app', 'panel.mjs'), ['// The panel.', '', 'export const KEEP_DONE_MS = 6000;', '', 'export const shown = (list, now) => list.filter((h) => now - h.doneAt < KEEP_DONE_MS);', ''].join('\n'));
writeFileSync(join(cwd, 'src', 'app', 'profiles.mjs'), ['// Profiles.', 'export function writeProfiles(data) {', '  return data;', '}', 'export function helpersTo(data, model) {', '  return { ...data, model };', '}', ''].join('\n'));
writeFileSync(join(cwd, 'src', 'app', 'main.mjs'), ["import { writeProfiles, helpersTo } from './profiles.mjs';", '', 'writeProfiles({});', 'helpersTo({});', ''].join('\n'));

test('cites in the shapes a report writes them, and the code names in it', () => {
  const r = 'KEEP_DONE_MS is at `src/app/panel.mjs:3`; see line 5 in panel.mjs, and profiles.mjs, line 5 (`helpersTo`). writeProfiles() writes it; `export const KEEP_DONE_MS = 6000`.';
  expect(citesOf(r).map((c) => `${c.path}:${c.line}`)).toEqual(['src/app/panel.mjs:3', 'panel.mjs:5', 'profiles.mjs:5']);
  expect(namesOf(r).sort()).toEqual(['KEEP_DONE_MS', 'helpersTo', 'writeProfiles']);
  expect(namesOf('It reads the folder and keeps the rows for a while.')).toEqual([]);
});

test('the lines it cites, read from the files; a cite a few lines off shown where the name is', () => {
  const c = checkReport('(1) 6 seconds: line 9 in panel.mjs (KEEP_DONE_MS). (2) helpersTo, profiles.mjs:4.', cwd);
  expect(c.problems).toEqual([]);
  expect(c.proof).toEqual([
    'src/app/panel.mjs:3  export const KEEP_DONE_MS = 6000;  (cited as line 9)',
    'src/app/profiles.mjs:5  export function helpersTo(data, model) {  (cited as line 4)',
  ]);
  const block = proofBlock(c);
  expect(block).toContain('read from the files by hearth code just now');
  expect(block).toContain('  src/app/panel.mjs:3  export const KEEP_DONE_MS = 6000;');
  expect(block).not.toContain('Not confirmed');
});

test('a name with no cite is found where it is defined', () => {
  expect(checkReport('useHelperModel calls writeProfiles.', cwd).proof).toEqual(['src/app/profiles.mjs:2  export function writeProfiles(data) {']);
});

test('a review finding that says something the file has is refuted; one the file does not have goes through', () => {
  // The three shapes the second opinion got wrong on 20 Dec 2026 (a "missing import/export" it read the file for nowhere):
  expect(refutedMissing('src/app/panel.mjs: Missing export statement for `KEEP_DONE_MS` variable (it is defined but not exported).', cwd)).toBe(true);
  expect(refutedMissing('main.mjs: Missing import statement for `writeProfiles` and `helpersTo` functions.', cwd)).toBe(true);
  expect(refutedMissing('../../../tmp/x/src/app/nowhere.mjs: Missing export for `KEEP_DONE_MS`', cwd)).toBe(false); // a file the project does not have, under any name
  // A finding the files do not back: the name is nowhere in the file, so it goes through as written.
  expect(refutedMissing('src/app/panel.mjs: Missing definition for `saveProfileWithModel`', cwd)).toBe(false);
  // Not a "missing" claim, or no name, or no file it can find: never refuted.
  expect(refutedMissing('The loop in panel.mjs never ends.', cwd)).toBe(false);
  expect(refutedMissing('Missing export for `KEEP_DONE_MS` somewhere.', cwd)).toBe(false);
  expect(refutedMissing('src/app/panel.mjs: Missing export for it.', cwd)).toBe(false);
});

test('what the files do not have: a made-up function, a file not there, a line past the end', () => {
  const c = checkReport('It is `saveProfileWithModel`, at line 131 in `app-panels.mjs`; and panel.mjs:40.', cwd);
  expect(c.problems).toEqual(['app-panels.mjs is not in the project', 'src/app/panel.mjs:40 is past the end (it has 6 lines)', '`saveProfileWithModel` is not in the project']);
  expect(proofBlock(c)).toBe('Not confirmed by the files: app-panels.mjs is not in the project; src/app/panel.mjs:40 is past the end (it has 6 lines); `saveProfileWithModel` is not in the project.');
  expect(recheckNote(c.problems)).toContain('Look again with your tools and send the report again');
  expect(proofBlock(checkReport('Nothing named here.', cwd))).toBe('');
});

test('a claim that it saved a file the disk does not have is a problem; one it does have is not', () => {
  // 20 Dec 2026: an explore helper closed with "This document has been saved to …pdf" for a file it never wrote.
  expect(claimedArtifacts('The audit is done. This document has been saved to hearth-security-architecture.pdf for you.', cwd))
    .toEqual(['the report says it saved `hearth-security-architecture.pdf`, but no such file is there']);
  expect(claimedArtifacts('I wrote src/app/profiles.mjs and stopped.', cwd)).toEqual([]);
  // A claim under an absolute path that is really there is not a problem (the leading slash is kept).
  expect(claimedArtifacts('It saved the page to /etc/hosts.', '/')).toEqual([]);
  expect(checkReport('Done. The document has been saved to made-up-thing.md.', cwd).problems)
    .toEqual(['the report says it saved `made-up-thing.md`, but no such file is there']);
});

test('negations and plain prose are not claims of a made file', () => {
  expect(claimedArtifacts('It never wrote any file; nothing was saved to disk and no report was created.', cwd)).toEqual([]);
  expect(claimedArtifacts('The change was not saved; the tool said so itself.', cwd)).toEqual([]);
  expect(claimedArtifacts('It read the files and changed nothing.', cwd)).toEqual([]);
});
