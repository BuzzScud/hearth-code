// The hearth code hub: /instructions, /remote and the window's pages start this one small local server
// (127.0.0.1 only). It hands out
//   /                 the hub page (hub.html, built in): tabs Remote · Profiles · Memory · Instructions · Help
//   /help, /help.json the Help page and what it lists (help.mjs)
//   /map, /map.json   the Map (the window's rail, under Code): every file of the folder as a flow chart, a graph and
//                     notes, read live (map-hub.mjs)
//   /memory, /memory.json the memory: what hearth code remembers about you and this project (memory-hub.mjs)
//   /profiles, /profiles.json, /profiles/…   the Profiles tab: the profiles of /profiles, read from and saved to
//                     the same file (profiles-hub.mjs)
//   /remote, /remote.json, /remote/…   the Remote tab: hearth's models, a card each, one model in full (remote-hub.mjs)
//   /instructions, /instructions/…   the instructions and prompt files (instructions-hub.mjs)
//   /command          the Command Center: a card for each page, its state read in the browser from each page's own
//                     JSON above (command-hub.mjs, command.html)
//   /favicon.ico      the tab icon every page asks for: the logo (ui/logo-png.mjs)
import hubHtml from './hub.html' with { type: 'text' };
import helpHtml from './help.html' with { type: 'text' };
import memoryHtml from './memory.html' with { type: 'text' };
import instructionsHtml from './instructions.html' with { type: 'text' };
import remoteHtml from './remote.html' with { type: 'text' };
import profilesHtml from './profiles.html' with { type: 'text' };
import { instructionsRoute } from './instructions-hub.mjs';
import { memoryRoute } from './memory-hub.mjs';
import { remoteHub } from './remote-hub.mjs';
import { profilesHub } from './profiles-hub.mjs';
import { mapRoute } from './map-hub.mjs';
import { commandRoute } from './command-hub.mjs';
import { helpData, VERSION } from './help.mjs';
import { MODELS, DEFAULT_MODEL } from '../../../models/index.mjs';
import { TAB_ICON } from '../ui/logo-png.mjs';

// The hub's usual address. A fixed port keeps a page's saved place from one start to the next, since the browser keeps
// it per address. Taken already (a second hearth code window) → any free port. HEARTH_CODE_HUB_PORT overrides; 0 = any
// free port, which every test run uses.
const envPort = Number(process.env.HEARTH_CODE_HUB_PORT || NaN);
export const HUB_PORT = Number.isInteger(envPort) && envPort >= 0 ? envPort : 8757;

// What a tab says when a request from another page is turned away (the words each tab's own check said).
const refusedWords = (path) => (path.startsWith('/memory/') ? 'only the hub page may change the memory'
  : path.startsWith('/instructions') ? 'Open the editor from this local hub.' : path.startsWith('/profiles/') ? 'not from this hub' : 'only the hub page may do this');

// onDesign: called when the Instructions page saves a design style (the app's window uses it from its next page
// request). cwd: the folder whose memory the Memory tab shows.
export function startHub({ port = HUB_PORT, onDesign, onLevel, cwd = process.cwd(), instructionsHome } = {}) {
  const model = MODELS[DEFAULT_MODEL];
  const remote = remoteHub({ cwd, onLevel });
  const profiles = profilesHub({ cwd });
  const serve = (p) => Bun.serve({
    hostname: '127.0.0.1', port: p,
    async fetch(req, srv) {
      // Only this Mac's own pages, before any route: a request must name this hub by its own address (another name
      // that resolves here is DNS rebinding: its pages would count as this hub's own origin), and a request a page of
      // another address sends here, with its Origin, is turned away whatever its method.
      const url = new URL(req.url);
      const host = String(req.headers.get('host') ?? '').toLowerCase();
      const origin = req.headers.get('origin');
      const away = host !== `127.0.0.1:${srv.port}` && host !== `localhost:${srv.port}`;
      if (away || (origin && origin.toLowerCase() !== `http://${host}`)) {
        return Response.json({ error: away ? 'Open the hub at its own address on this Mac.' : refusedWords(url.pathname) }, { status: 403, headers: { 'cache-control': 'no-store' } });
      }
      const page = (text) => new Response(text, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
      if (url.pathname === '/') return page(hubHtml);
      if (url.pathname === '/help') return page(helpHtml);
      if (url.pathname === '/command') return commandRoute(url);
      if (url.pathname === '/map' || url.pathname === '/map.json') return mapRoute(url, cwd);
      if (url.pathname === '/memory') return page(memoryHtml);
      if (url.pathname === '/profiles') return page(profilesHtml);
      if (url.pathname === '/profiles.json' || url.pathname.startsWith('/profiles/')) { const r = await profiles.route(req, url); if (r) return r; }
      if (url.pathname === '/remote') return page(remoteHtml);
      if (url.pathname.startsWith('/remote')) { const r = await remote.route(req, url); if (r) return r; }
      if (url.pathname === '/instructions') return page(instructionsHtml);
      if (url.pathname.startsWith('/instructions')) return instructionsRoute(req, url, cwd, instructionsHome, { onDesign });
      if (url.pathname.startsWith('/memory')) { const r = await memoryRoute(req, url, cwd); if (r) return r; }
      if (url.pathname === '/help.json') return Response.json(helpData({ version: VERSION, modelName: model?.name ?? '', effort: model?.thinkingLevels ?? [] }), { headers: { 'cache-control': 'no-store' } });
      if (url.pathname === '/favicon.ico') return new Response(TAB_ICON, { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=86400' } });
      return new Response('not found', { status: 404 });
    },
  });
  let server;
  try { server = serve(port); } catch (e) { if (!port) throw e; server = serve(0); }
  return { url: `http://127.0.0.1:${server.port}/`, port: server.port, stop: () => { remote.stop(); server.stop(true); } };
}
