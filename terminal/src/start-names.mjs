// As the app starts (imported first by cli.jsx, the web server and the morning brief, before any file reads a switch or
// the state folder): the old names read as the new ones, and ~/.agentic-coder moved to ~/.hearth-code once with a link
// left (old-names.mjs). Only the installed app starting does this: never a test run, a copy run from source, nor a
// script or a check of the models part, which use whichever folder is the real one (stateHome) until then.
import { oldSwitches, moveOldHome, installedApp } from './old-names.mjs';

oldSwitches();
// The installed app, or one the launcher started (the coding command, a login item, a Terminal's lines): never a copy
// run from source (bun run start in a worktree, a test, the morning brief), which uses the real folder as it is.
if (!process.env.HEARTH_CODE_HOME && process.env.NODE_ENV !== 'test' && (installedApp(process.execPath) || process.env.HEARTH_CODE_LAUNCHER)) moveOldHome();
