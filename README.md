# hearth code

A coding agent for your terminal, in the style of Claude Code, running on **hearth**. It reads your
project, edits files, runs commands and tests, and asks before anything that changes things. You type
`hearth` in a project folder and talk to it.

The model runs on hearth (`customers.hearth.monster`). Nothing is downloaded to your Mac: commands,
edits and the memory stay on your Mac, and your prompts and the files the model reads go to hearth with
your API key.

## Install

**You need:** a Mac, an internet connection, and a hearth API key (`hc_…`, from hearth's API page).

```sh
curl -fsSL https://raw.githubusercontent.com/BuzzScud/hearth-code/main/install.sh | sh
```

It does four steps and prints a ✓ after each:

1. **Checks your Mac**: macOS and Apple's command line tools (a window opens to install them if they are
   missing; finish it, then run the line again).
2. **Installs Bun** (what builds and runs the app), if you don't have it. It asks first.
3. **Downloads hearth code** into `~/hearth-code`.
4. **Builds the app** and adds the `hearth` command (in `~/.local/bin`, added to your PATH), then asks
   for your hearth API key. The key is checked, then kept in the macOS Keychain.

It is safe to run again: finished steps are skipped. `HEARTH_CODE_DIR=~/somewhere` puts the code
elsewhere. hearth code updates itself from GitHub's `main` when it starts.

No key yet, or a new one? `hearth connect` asks for it again, and `/remote` in the app does the same.

**The app icon.** With Rust installed ([rustup.rs](https://rustup.rs)), hearth builds its own Mac window the first time it
starts. That window offers, once, to add **hearth code** to Applications. After that you can open it from Spotlight,
Launchpad or the Dock with no Terminal, and drop a folder on the icon to open hearth code there. Each update refreshes the copy in Applications.
The first time, the window opens on **Welcome**: sign in to hearth in your browser, paste the key it gives you, say yes to
the folder, and it goes on to the home page.

## Use it

```
cd any/project
hearth                     # start here
hearth "fix the tests"     # start with a first prompt
hearth -c                  # continue the last conversation in this folder
hearth -p "what does x do" # answer once and exit
hearth -p "fix the tests" --mode dontask  # for scripts and CI: edits go through, whatever would ask is refused
```

The first time you start it in a folder it asks whether you trust that folder. Type `/` for the
commands, `?` for the keys, and `/help` for everything on one page.

### What it can do

- **Read, edit, run.** Files, search, git, the shell and your tests, each asking first unless you
  switch the mode (`shift+tab`: Manual, Accept edits, Auto, Plan, Bypass). `/permissions` saves what may
  run without asking and what never runs.
- **`/agents`**: one request taken through six stages (define, plan, test-first build, verify, review,
  ship) on a live agent tree. It never commits: every step is a `/rewind` point.
- **`/loop`**: a message sent again by itself: every so often, on set days, or until its job is done.
  `hearth loops` shows the loop board from another terminal.
- **Sub agents**: helpers that search and work side by side on hearth's smaller models (`/subagents`).
- **MCP servers** (`/mcp`): tools from programs on your Mac and services on the internet. **Plugins**
  (`/plugins`): skills, helper agents, hooks and MCP servers in one folder, in Claude Code's layout.
- **The web** (`/web`): search with Brave Search or Tavily (your key), and read pages (each site asks first).
- **Pictures and PDFs**: drag a file in, paste a screenshot with `ctrl+v`, or name it with `@file.png`.
- **Memory** (`/memory`): what it learns about you and the project, kept on your Mac, asked about
  before it is saved.
- **Background sessions**: `ctrl+b` sends a window to the background; `hearth attach` opens it again.
- **The hub** (`hearth hub`): the Remote, Profiles, Memory, Instructions and Help pages in your browser.
- **`/usage`**: what is left on your hearth account this month, and where it went.

## Commands for development

Run from this folder:

```
bun install                # the packages
bun run start              # run from source (bun terminal/src/cli.jsx)
bun run test               # every unit test: terminal/test and models/test, a file per process
bun run test ./terminal/test/<name>.test.mjs   # one file
bun run check              # before a push: secrets, packages, where the code connects, the tests
bun run build              # the one-file app, dist/hearth-code
bun run install-cli        # put the launcher at ~/.local/bin and build the app from GitHub's main
```

## Two parts

| Part | Folder | What it is |
|---|---|---|
| **1 · The terminal** | [`terminal/`](terminal/README.md) | The agent you talk to: the screen, keys, permissions, the tool loop, the focused paths (fix, change, several files, rename), the questions it asks you. |
| **2 · The model** | [`models/`](models/README.md) | hearth: its address, your key, the check that it answers, and the model list. |

The terminal talks to the models part through one file, `models/index.mjs`.

```
hearth-code/
├─ terminal/            part 1 · the agent terminal
│  ├─ src/              cli, app (the screen), agent (the loop), flows, tools, ui, window
│  ├─ test/             unit tests and the app driven by keys in a real terminal
│  ├─ test-projects/    small practice projects some tests work on
│  ├─ rules/            the instructions and the ready-made loops
│  ├─ scripts/          captures, the code map, the devtools shim
│  ├─ app/              the `hearth` launcher script, the icon, the window (the hearth code app)
│  └─ demo-project/     a small project the tests work on
├─ models/              part 2 · hearth
│  ├─ index.mjs         the one entry the terminal imports
│  ├─ registry.mjs      where the state lives, and how a model is asked to think
│  ├─ runtime/          remote.mjs (hearth's address, key and check), ollama.mjs (what hearth's door says of its model)
│  └─ test/             unit tests of the models part
└─ tools/               the test runner, the pre-push check and the test record
```

Your settings, conversations, logs and the memory are kept in `~/.hearth-code` (`HEARTH_CODE_HOME`
moves it); a project's own settings in its `.agentic/` folder.

## Shared instructions

hearth code reads `AGENTS.md` (or `CLAUDE.md`) from the working folder and every folder above it, up to
your home folder, at the start of every session. `/init` writes one for a project. `/instructions` opens
the working instructions and the prompt files (TOOLS.md, SKILLS.md) in the hub.

## License

GPL-3.0: see [LICENSE](LICENSE).
