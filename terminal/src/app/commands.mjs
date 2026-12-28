// Slash commands shown in the menu when you type "/".
export const COMMANDS = [
  { name: 'help', desc: 'Open the Help page in the browser: every command, key and setting' },
  { name: 'status', desc: "Which hearth code runs, against GitHub's main: this app, the hearth command, the window and this folder" },
  { name: 'clear', desc: 'Start a new conversation: clears the screen and what the model remembers of this one, back in the folder you started in' },
  { name: 'compact', desc: 'Summarize the conversation to free memory', arg: '[what to keep]' },
  { name: 'btw', desc: 'Ask a quick side question without interrupting the main conversation: on a remote, the lowest model there answers when it is ready', arg: '[question]' },
  { name: 'agents', desc: 'Take a request through spec, plan, test-first build, verify, review and ship on a live agent tree; alone: open it', arg: '[request|demo|resume|stop]' },
  // picker: typed alone, the command opens a menu of its choices (like Claude Code's)
  { name: 'effort', desc: 'Effort, search and limits in one panel: thinking, embedder, reranker, context, tries, steps', arg: '[low|medium|high|extra]', picker: true },
  { name: 'mode', desc: 'Pick the mode: auto, manual, accept edits, plan or bypass permissions (shift+tab)', arg: '[auto|manual|edits|plan|bypass]', picker: true },
  { name: 'permissions', desc: 'What runs without asking, what never runs, which files always ask, and the start-up mode', arg: '[allow|never|protect|remove|mode|forget|test]' },
  { name: 'design', desc: 'Ask with the design examples; alone: the folder and what is on · on|off, check on|off, ask on|off (look before it checks), sets all|<set,set>, style auto|opus|fable|mix, studio [on|off] (the UI pieces), init (this project\'s DESIGN.md from its styles)', arg: '[request|on|off|check|ask|sets|style|studio|init]' },
  { name: 'init', desc: 'Write an AGENTS.md with notes about this project' },
  { name: 'memory', desc: 'What hearth code remembers about you and this project; undo takes the last save back', arg: '[undo|open]' },
  { name: 'instructions', desc: 'Edit the instructions and prompt files (AGENTS, TOOLS, SKILLS.md) in the hub' },
  // /skills (28 Oct 2026): your saved skills (~/.hearth-code/skills, every project) and SKILLS.md's (agent/skill-store.mjs).
  { name: 'skills', desc: 'Your saved skills and SKILLS.md’s: steps a request’s words bring, kept for every project; save turns this conversation into one', arg: '[save [name]|show <name>|remove <name>|open|library]' },
  // /plugins (19 Nov 2026, as Claude Code's /plugin): skills, helper agents, hooks and MCP servers in one folder (agent/plugins.mjs).
  { name: 'plugins', desc: 'Plugins: skills, helper agents, hooks and MCP servers that come in one folder (Claude Code\'s layout); add one from a folder or a git address, switch it on or off', arg: '[add <folder|git address>|on|off|show|remove <name>|open]' },
  { name: 'rules', desc: 'What the model reads at every start, numbered; add, switch off or remove a rule', arg: '[add|off|on|remove|always|open]' },
  { name: 'helpers', desc: 'The context helpers (Scout, Medic, Oracle, Sentry): what comes along with a request before the first step; switch one on or off', arg: '[on|off] [number|name|all]' },
  { name: 'hooks', desc: "The app's checks (empty reply, tests after a change, done check…) as hooks: which run while the model decides (/effort's Who decides); switch one on or off; lean switches them all off (the model checks its own work, like Claude Code), full brings them back", arg: '[on|off] [number|name|all] | lean | full' },
  { name: 'rewind', desc: 'Put the files and the conversation back to before one of your messages (esc twice)' },
  { name: 'resume', desc: 'Pick up an earlier conversation in this folder; a number opens the one the start page numbers so', arg: '[n]', picker: true },
  { name: 'archive', desc: 'Archive a conversation: it goes into an archive/ folder, off the start page; /archived brings it back', picker: true },
  { name: 'delete', desc: 'Delete a conversation: its file is gone, for good; /archived keeps the ones only put away', picker: true },
  { name: 'archived', desc: 'The archived conversations in this folder: pick one and enter brings it back', picker: true },
  { name: 'model', desc: 'Pick the model and its effort; /model <name> goes straight to one on this Mac' },
  // /tune (27 Oct 2026): the model in use in one panel; on a model of an Ollama service its own rows (app/limits.mjs TUNE_ROWS).
  { name: 'tune', desc: 'Tune the model in use: a preset, temperature and sampling, thinking time, steps and its own instructions; t tests them on 3 short Arena tasks', arg: '[notes <text>|notes off|test]', picker: true },
  { name: 'profiles', desc: 'Profiles: a server, a model and its settings by name; give each AI, task type, category and skill one, and a change reaches the next request, mid-task too' },
  { name: 'browser', desc: 'The Browser connector of this chat, as the + in the window’s chat box: /browser on | off lets the model click, type and read pages in your browser (off again in every new chat); /browser safari | chrome picks the browser', arg: '[on|off|browser]' },
  { name: 'subagents', desc: 'Sub agents on or off: /subagents on | off flips the switch (the pill beside the mode); /subagents 2, 4, 6 or 8 sets how many work at once (the pill’s number); alone it opens /profiles on its AIs group, the helper models one per job; /subagents <model> runs the helpers the Agent tool starts on that model', arg: '[on|off|2|4|6|8|model]' },
  { name: 'alone', desc: 'Working alone on hearth in Bypass: off by default — every question comes to you, even in Bypass, and waits for your answer. /alone on lets the model answer its own questions and goes on; /alone off puts them back with you', arg: '[on|off]', picker: true },
  // On hearth: what is left on your account this month and where it went.
  { name: 'usage', desc: 'Your usage on hearth: what is left this month and where it went' },
  { name: 'logout', desc: 'Sign out of every account: the signed-in MCP servers and the hearth key' },
  { name: 'remote', desc: 'hearth: your key, its model and how it connects; Connect checks it first', arg: '[hearth|key|on]', picker: true },
  { name: 'loop', desc: 'A message sent again by itself: every so often, on set days (every weekday at 9), or until its job is done. Alone: your loops, or a page to set one up; with words: /loop run the tests every 10 min until 6pm', arg: '[what it should do, how often, when it stops]' },
  { name: 'web', desc: 'What the model may do on the web: search with Brave Search or Tavily (your API key), read pages (each site asks first), and Claude’s own web tools on the Claude API; Test checks the key', picker: true },
  { name: 'mcp', desc: 'Your MCP servers: tools from programs on this Mac and services on the internet (GitHub, a database, your own scripts); add one, Test it, switch its tools on or off and mark the ones that only read; each tool asks before its first use' },
  { name: 'jobs', desc: 'The commands the model runs in the background (a dev server, a long test run): each one, how long it has run, its last lines; /jobs stop <id|all> stops them', arg: '[stop <id|all>]' },
  { name: 'home', desc: 'The start page as the Menu (one list of conversations and actions) or the Launcher (the logo); alone: the other one', arg: '[menu|launcher]' },
  { name: 'stats', desc: 'Speed, memory and context used' },
  { name: 'meters', desc: 'Show or hide the status bar under the prompt', arg: '[on|off]', picker: true },
  { name: 'mouse', desc: 'Drag to highlight the text you are typing in the prompt box (copied at once, delete removes it); click the model’s label in the footer to start or stop it', arg: '[on|off]', picker: true },
  { name: 'steps', desc: 'How a reply’s steps show: grouped (a row for each kind of work; a click or ctrl+o opens it), open (every step) or words (only what the model says); alone: the next one', arg: '[grouped|open|words]' },
  { name: 'bot', desc: 'The little house over the prompt box: hide it (it waves and dives into the box) or show it again (it pops back out); alone: the other one', arg: '[hide|show]' },
  { name: 'doctor', desc: 'Check the model, the server and this Mac' },
  { name: 'update', desc: 'Restart on new hearth code code, keeping this conversation · /update memory saves to memory now', arg: '[memory]' },
  { name: 'settings', desc: 'Everything else in one menu: status bar, helpers, rules, instructions, memory, the hub pages and the tools' },
  // /context (7 Dec 2026, the owner's pick "A1 · Meter"): the context window's meter and sizes; /context 32k sets it at once.
  { name: 'context', desc: 'The context window on this service: how full it is, where it cleans up, and the sizes it takes; ←→ and enter change it, or /context 32k', arg: '[size]' },
  // /connections (7 Dec 2026, the owner's pick "B · Like phone widgets"): everything hearth code connects to as one board of
  // cards (panels-connections.mjs). Before /exit (which stays last), and only when there is room, so the rows before it keep their places.
  { name: 'connections', desc: 'Everything hearth code connects to, on one board: each model service and its key, This Mac, your MCP servers, web search and your other Macs; what needs you says why, with its fix' },
  // /powers (17 Dec 2026): what it can do from this folder, each checked; before /exit, and only when there is room.
  { name: 'powers', desc: 'What it can do from this folder, each checked: signed commits, the ssh agent and servers, git push, the sign-in, pull requests and Send', arg: '[signing <key> [here]]' },
  // /machines (19 Dec 2026): your other machines for the Remote tool; after /powers, and only when there is room.
  { name: 'exit', desc: 'Quit hearth code' },
];

// /settings: the commands kept out of the / menu, in three groups. Enter on a
// row runs the command; each one still works typed in full (/doctor), and
// /help lists them with the rest.
export const SETTINGS = [
  { group: 'Setup', rows: [
    { name: 'permissions', label: 'Permissions', note: 'what runs without asking, what never runs' },
    { name: 'meters', label: 'Status bar', note: 'model, speed and memory under the prompt' },
    { name: 'mouse', label: 'Mouse', note: 'drag to highlight text in the prompt box' },
    { name: 'helpers', label: 'Helpers', note: 'what comes along with each request' },
    // The sub agents switch (4 Dec 2026): enter flips it (run), as the pill beside the mode in the window does.
    { name: 'subagents', label: 'Sub agents', note: 'searches handed to helpers on smaller models', run: '/subagents toggle' },
    { name: 'alone', label: 'Working alone', note: 'off by default: every question comes to you, even in Bypass; on: it answers its own questions', run: '/alone toggle' },
    { name: 'hooks', label: 'Hooks', note: "the app's checks, while the model decides" },
    { name: 'rules', label: 'Rules', note: 'what the model reads at every start' },
    { name: 'instructions', label: 'Instructions', note: 'instructions and prompt files, in the browser' },
    { name: 'memory', label: 'Memory', note: 'what it remembers about you and this project' },
    { name: 'web', label: 'Web', note: 'search the web and read pages' },
  ] },
  { group: 'Tools', rows: [
    { name: 'stats', label: 'Stats', note: 'speed, memory and context used' },
    { name: 'doctor', label: 'Doctor', note: 'check the model, the server and this Mac' },
    { name: 'init', label: 'Init', note: 'write an AGENTS.md for this project' },
    { name: 'update', label: 'Update', note: 'restart on new code, keep this conversation' },
  ] },
];
export const IN_SETTINGS = new Set(SETTINGS.flatMap((g) => g.rows.map((r) => r.name)));

// Typed only: they run typed in full, and /help lists them.
// /subagents went to /settings (4 Dec 2026): its row there is the sub agents switch; typed alone it still opens /profiles
// on its AIs group (8 Oct 2026), /subagents on | off flips the switch.
// /home too (8 Oct 2026): the Menu or the Launcher as the start page.
export const TYPED_ONLY = new Set(['home', 'archive', 'delete', 'archived', 'browser']);
// On a remote only (8 Oct 2026): profiles are servers and models on /remote, so on this Mac's own model
// /profiles is not in the menu (typed in full it says so).
const REMOTE_MENU = new Set(['profiles']);
// On hearth only: /usage reads your hearth account; typed in full elsewhere it says so.
const HEARTH_MENU = new Set(['usage']);
// On an Ollama service only (27 Oct 2026): /tune's own rows are a service model's; anywhere else, typed in full,
// it opens /effort and says so.
const SERVICE_MENU = new Set(['tune']);
// In the / menu where it fits: listed in the whole menu in a window with room for more rows than the 18 an
// 80 × 24 window holds, the last of them going first; found in any window once its name is typed.
export const WHEN_ROOM = new Set(['tune', 'loop', 'mcp', 'jobs', 'status', 'skills', 'bot', 'steps', 'plugins', 'context', 'connections', 'powers', 'logout']);
// /btw works only where another model, or a second lane, can take the question while the main one
// works: on a remote (3 Oct 2026, the owner's pick), or a server given with --url --slots 2. On
// this Mac's own model it is not in the menu; typed in full it says where it works.
export const REMOTE_ONLY = new Set(['btw']);

// The / menu: every command but the ones /settings holds. service: on an Ollama service now.
// room: the rows the menu may take in this window (19 at 80 × 24). side: a side question can be
// taken here (a remote, or a server with a second lane). hearth: on hearth now.
export function matchCommands(value, { service = false, room = 18, side = false, remote = false, hearth = false } = {}) {
  const m = /^\/(\S*)$/.exec(value);
  if (!m) return [];
  const q = m[1].toLowerCase();
  const all = COMMANDS.filter((c) => !IN_SETTINGS.has(c.name) && !TYPED_ONLY.has(c.name) && (side || !REMOTE_ONLY.has(c.name)) && (remote || !REMOTE_MENU.has(c.name)) && (hearth || !HEARTH_MENU.has(c.name)) && (service || !SERVICE_MENU.has(c.name)));
  // Too many for the window: the when-there-is-room ones go, the last of them first.
  const free = room - all.filter((c) => !WHEN_ROOM.has(c.name)).length;
  // (Only the ones listed here: /tune off a service takes no row from the ones after it.)
  const kept = new Set([...WHEN_ROOM].filter((n) => all.some((c) => c.name === n)).slice(0, Math.max(0, free)));
  const shown = q || all.length <= room ? all : all.filter((c) => !WHEN_ROOM.has(c.name) || kept.has(c.name));
  return shown.filter((c) => c.name.startsWith(q)).concat(shown.filter((c) => !c.name.startsWith(q) && c.name.includes(q)));
}
