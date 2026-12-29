# Working in this repo

hearth code: a coding agent for the terminal (`terminal/`) that runs on hearth
(`models/`). JavaScript modules (`.mjs`, Ink `.jsx`), run with Bun. README.md has the
folder map.

## Scope
- Change only what the task needs: no drive-by refactors, renames or new dependencies.
  Match the file you are in: style, names, how its neighbours are tested.
- Do not edit AGENTS.md unless the task is this file.

## Commands
- Run the app from here: `bun run start`. Installed, it is the `hearth` command.
- One test file: `bun run test ./terminal/test/<name>.test.mjs` (or `./models/test/…`;
  keep the `./`). Use it while you work: seconds, not recorded.
- All tests: `bun run test`, about 6 minutes; it adds a line to the test record. Run it
  once at the end, and never as a bare `bun test` (that is not recorded).
- Before a push: `bun run check` (the secrets scan and more; `--fast` skips the tests).

## Hard rules
- `terminal/` imports only `models/index.mjs`, and `models/` imports only
  `terminal/index.mjs`. A name the other part needs is added to that file
  (`terminal/test/two-parts.test.mjs` fails otherwise). Never weaken a failing test.
- The GitHub repo is public. Nothing secret is committed, and no home folder path or name.
  A place the code connects to for the first time is added to `KNOWN_HOSTS`
  (`tools/check.mjs`) on purpose.
- Tests never touch the user's real memory: set `HEARTH_CODE_HOME`, and
  `HEARTH_CODE_MEMORY_SAVE=off` unless the test is about saving.
- Tests never reach hearth: they use a stand-in server (`--url`, `terminal/test/fake-server.mjs`).
- A test that drives the app ends with the app quitting (`quitTyped` when text is left
  in the prompt).

## Where things go
- A practice project a test works on: `terminal/test-projects/` (never inside `terminal/test/`,
  where its own tests would run).
- A test's working copy of another project goes outside the repo.
- Every full test run goes in the test record (`~/.hearth-code/tests/record.jsonl`):
  `bun run test` and `bun run check` add their own line (`tools/record.mjs`).

## Done
A change is done when all of these hold:
- A test that covers it was run and passes (the nearest file, with `./`). Also run
  `bun run test` once at the end; it outlasts hearth code's 2-minute limit.
- Before a push: `bun run check` passed. A failure blocks the push; `--fast` is no waiver.
- No secret, home path, real memory path or cross-seam import was added. A test that
  touched the real memory, or a driven app that hung, is a failed run.
