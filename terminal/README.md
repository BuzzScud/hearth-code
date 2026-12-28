# Part 1 · The terminal

The coding agent you talk to. It gets its model from the models part through one file,
`../models/index.mjs`, and never reads a model's settings directly.

| Folder | What is there |
|---|---|
| `src/cli.jsx` | The `hearth` command: the app, `-p` (one answer and exit), and the commands (`hearth connect`, `hearth sessions`, `hearth loops`, `hearth hub`, `hearth status`…). |
| `src/app/` | The screen (Ink), its keys, the slash commands and their panels, the hub's pages, loops, background sessions, the memory's saves. |
| `src/agent/` | The agent: the tool loop, the prompt and the instructions, the memory, the checks it runs on its own work, helpers and `/agents`. |
| `src/flows/` | The focused paths: fix, change, several files, rename, explain, and the questions it asks before it starts. |
| `src/tools/` | What the model's tools do: files, search, the shell (fenced in), git, the web, MCP, pictures and PDFs, the browser. |
| `src/window/` | The app in its own Mac window (built with Rust when it is installed), and its pages. |
| `src/ui/` | Colours, the logo and the parts the screen is drawn with. |
| `rules/` | The working instructions, the prompt files (TOOLS.md, SKILLS.md) and the ready-made loops. |
| `test/` | Unit tests, and the app driven by keys in a real terminal (`pty.mjs`) against a stand-in model server (`fake-server.mjs`). |
| `test-projects/`, `demo-project/` | Small practice projects the tests work on. |
| `app/` | The `hearth` launcher (it builds GitHub's `main` and updates itself), the Mac app and its icon, the window's build. |
| `scripts/` | Screen captures, the code map, the devtools shim. |

## Screen

The conversation scrolls above a prompt box; under it the footer shows the model, where it runs, what is
left on your hearth account and the mode. `?` lists the keys, `/` the commands, `/help` everything.
`/meters on` adds a status bar (speed, context, effort).

## Effort and limits

**Effort** is how much the model thinks before it acts: Off, Low, Medium (hearth's default), High or Extra
high, set with `/effort`, in `/model`, or `--effort` at start. `/effort` also holds the limits: steps a
request, tries, the context window and when the conversation is summed up. `/tune` sets the model's own
sampling and instructions.

## Memory

hearth code remembers on its own, on this Mac: one small file per fact, in the project's `.agentic/memory`
and in `~/.agentic/memory` for what is about you. After a task it shows what it would save and asks
(`/memory` lists it; `/memory undo` takes the last save back). Facts come back with a request they fit.
`hearth memory-review` reads the day's conversations again at night (`--install` schedules it).

## Permissions

It asks before every edit and before commands that change things, unless you switch the mode
(`shift+tab`). Some commands are always refused (deleting folders wholesale, `sudo`, a force push);
files like `.env`, keys and `.git` always ask. Commands run fenced in: they cannot read your home folder
beyond the project, signal other programs or open a connection off this Mac unless you allow it.
`/permissions` saves your own rules on top.

## Develop

```
bun run start                       # the app from source
bun run test ./terminal/test/app.test.mjs   # one file
bun run test                        # everything
node terminal/scripts/capture-ui.mjs    # the real app, screens saved as HTML
```
