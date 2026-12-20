// Signing in to an MCP server at an address (OAuth, 3 Oct 2026): a browser page opens once, you sign
// in there, and the server's tokens are kept in the Keychain (mcp-<server>-signin: the app's
// registration with that server, and its tokens) and refreshed by themselves after that. The official
// client does the protocol (discovery, registration, PKCE, the code for tokens); this file is what
// it asks the app for, and the round trip through your browser:
//   - a page on this Mac takes the browser back (http://127.0.0.1:<port>/callback; the first free
//     port of SIGNIN_PORTS), and checks the state it was sent with;
//   - the browser is opened with `open` (a test gives its own opener, that follows the redirect);
//   - with nobody there (a hub starting a server, coding -p), nothing opens: the server is marked
//     "sign in needed", and /mcp does it when you ask.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { saveSecret, readSecret, removeKey } from '../../../models/index.mjs';
import { discoveryFetch } from '../tools/mcp-discovery.mjs';

const SIGNIN_PORTS = [17690, 17699];
const SIGNIN_MS = 5 * 60_000;
const secretId = (server) => `${server.keyId}-signin`;

// What is kept for a server: { client, tokens } (JSON in the Keychain). {} when nothing is.
export function readSignin(server) {
  try { const t = readSecret(secretId(server)); return t ? JSON.parse(t) : {}; } catch { return {}; }
}
function writeSignin(server, data) {
  const keep = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
  if (!Object.keys(keep).length) { removeKey(secretId(server)); return; }
  saveSecret(JSON.stringify(keep), secretId(server), `Agentic Coder MCP sign-in · ${server.name}`);
}
// A sign-in is kept 30 days on this Mac (the owner's pick, 14 Dec 2026: "remember the device for 30 days"), counted from
// the browser round trip (at), whatever the service lets its token last (hearth's: 90 days). After that its tokens are
// not used: the server needs a sign-in again, asked when the app opens. One saved before this rule has no "at": its
// 30 days start the first time it is read. AGENTIC_SIGNIN_DAYS changes the days (tests).
const keepMs = () => (Number(process.env.AGENTIC_SIGNIN_DAYS) > 0 ? Number(process.env.AGENTIC_SIGNIN_DAYS) : 30) * 86_400_000;
export const SIGNIN_DAYS = 30;
export function signinAge(server, now = Date.now()) {
  const s = readSignin(server);
  if (!s.tokens?.access_token) return null;
  if (!(Number(s.at) > 0)) { writeSignin(server, { ...s, at: now }); return { at: now, expired: false }; }
  return { at: Number(s.at), expired: now - Number(s.at) > keepMs() };
}
export const signedIn = (server) => { const a = signinAge(server); return Boolean(a && !a.expired); };
export const signOut = (server) => removeKey(secretId(server));

// The provider the official client asks (its OAuthClientProvider). redirectUrl: where the browser
// comes back (null: nobody is there to sign in, so a sign-in that is needed is only noted).
export function oauthProvider(server, { redirectUrl = null, onRedirect = null } = {}) {
  let verifier = null;
  let discovery = null;
  let state = null;
  const saved = () => readSignin(server);
  const redirect = redirectUrl ?? `http://127.0.0.1:${SIGNIN_PORTS[0]}/callback`;
  return {
    // With nobody there, still an address (a client registered with one), but no browser opens.
    get redirectUrl() { return redirect; },
    get clientMetadata() {
      return { client_name: 'Agentic Coder', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' };
    },
    state() { state = randomBytes(16).toString('base64url'); return state; },
    expectedState: () => state,
    // A registration made for another way back (another port) is made again.
    clientInformation() { const c = saved().client; return c && (!Array.isArray(c.redirect_uris) || c.redirect_uris.includes(redirect)) ? c : undefined; },
    saveClientInformation(info) { writeSignin(server, { ...saved(), client: info }); },
    tokens() { const a = signinAge(server); return a && !a.expired ? saved().tokens : undefined; },
    saveTokens(tokens) { writeSignin(server, { ...saved(), tokens }); },
    redirectToAuthorization(url) {
      if (!onRedirect) throw Object.assign(new Error('it needs you to sign in (/mcp, then s on the server)'), { signin: true });
      return onRedirect(url);
    },
    saveCodeVerifier(v) { verifier = v; },
    codeVerifier() { if (!verifier) throw new Error('the sign-in was not started here'); return verifier; },
    saveDiscoveryState(s) { discovery = s; },
    discoveryState() { return discovery ?? undefined; },
    invalidateCredentials(scope) {
      const s = saved();
      if (scope === 'all') writeSignin(server, {});
      else if (scope === 'client') writeSignin(server, { ...s, client: undefined });
      else if (scope === 'tokens') writeSignin(server, { ...s, tokens: undefined });
      else if (scope === 'verifier') verifier = null;
      else if (scope === 'discovery') discovery = null;
    },
  };
}

// The tab the browser lands on (20 Dec 2026, the owner's picks "B · hearth's look" and "wait for the key"). Before, it said
// "Signed in" on a bare white page the moment the browser came back, before the state was checked and the code swapped for
// tokens, so it could say Signed in to a sign-in that then failed. Now, with a code, the tab is sent at once with a
// Finishing… card and the request is held; when signIn ends, the rest is sent: Signed in (the tokens are kept by then) or
// the real reason, and a style that hides the Finishing card. No script on the page, and every word from the service is
// escaped. Without a code (the service said no) the answer goes at once. Held at most HOLD_MS: then "look in Agentic Coder".
const HOLD_MS = 20_000;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hostOf = (url) => { try { return new URL(url).host; } catch { return ''; } };
const dayOf = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const sentence = (t) => { const x = String(t ?? '').trim().replace(/\s+/g, ' '); return x ? `${x[0].toUpperCase()}${x.slice(1)}${/[.!?]$/.test(x) ? '' : '.'}` : ''; };
// hearth's colours: dark as its staff portal, light as its paper look, as the Mac is set.
const TAB_CSS = `:root{--bg:#222221;--side:#1d1c1b;--card:#2a2a29;--raise:#353532;--line:#3b3a37;--text:#f3f1ea;--text-2:#b8b5aa;--text-3:#aaa79c;--ok:#6ccb8e;--bad:#f2877a;color-scheme:dark}
@media (prefers-color-scheme:light){:root{--bg:#f4f0e6;--side:#ece7db;--card:#fcfaf4;--raise:#e3ddcf;--line:#ded8ca;--text:#211e19;--text-2:#504b41;--text-3:#655f53;--ok:#2f7d4f;--bad:#b54a3c;color-scheme:light}}
*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:var(--bg);color:var(--text);font:14px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif}
main{min-height:100vh;display:grid;place-items:center;padding:24px 16px}
.card{width:100%;max-width:480px;display:flex;flex-direction:column;gap:12px;padding:24px;border:1px solid var(--line);border-radius:14px;background:var(--card)}
.steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.steps span{font-size:12px;color:var(--text-3);padding-top:8px;border-top:3px solid var(--line)}.steps span.d{color:var(--text-2);border-top-color:var(--ok)}
.res{display:flex;align-items:center;gap:12px}.res h1{margin:0;font-size:19px;line-height:1.3}.res p{margin:2px 0 0;color:var(--text-2);overflow-wrap:anywhere}
.ring{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;border:2px solid var(--ok);color:var(--ok)}.ring.bad{border-color:var(--bad);color:var(--bad)}
.ring.wait{border-color:var(--line);border-top-color:var(--text-2);animation:spin .9s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.ring.wait{animation:none}}
dl{margin:0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 14px;padding:10px 12px;border-radius:10px;background:var(--side);font-size:13px}dt{color:var(--text-3)}dd{margin:0;overflow-wrap:anywhere}
kbd{font:11.5px ui-monospace,"SF Mono",Menlo,monospace;padding:1px 6px;border-radius:6px;border:1px solid var(--line);background:var(--raise)}
.foot{margin:0;font-size:12.5px;color:var(--text-3)}`;
const TICK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CROSS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const steps = (n) => `<div class="steps">${['1 · Signed in', '2 · Allowed it', '3 · Back in the app'].map((w, i) => `<span${i < n ? ' class="d"' : ''}>${w}</span>`).join('')}</div>`;
// One card. state: wait (the key is being fetched) · ok · bad (reason) · still (nothing ended it in HOLD_MS).
function tabCard(server, { state, reason = '', said = false, now = Date.now() } = {}) {
  const name = esc(server?.name || 'the server');
  const host = esc(hostOf(server?.url));
  const where = `<dt>Server</dt><dd>${name}${host ? ` · ${host}` : ''}</dd>`;
  if (state === 'ok') {
    return `<section class="card">${steps(3)}<div class="res"><span class="ring">${TICK}</span><div><h1>Agentic Coder is connected</h1><p>It can use ${name} now, as you.</p></div></div>`
      + `<dl>${where}<dt>Kept</dt><dd>on this Mac until ${esc(dayOf(now + keepMs()))}</dd></dl><p class="foot">You can close this tab (<kbd>⌘W</kbd>).</p></section>`;
  }
  if (state === 'bad') {
    return `<section class="card">${steps(said ? 1 : 2)}<div class="res"><span class="ring bad">${CROSS}</span><div><h1>Not connected</h1><p>${esc(sentence(reason) || 'The sign-in did not finish.')}</p></div></div>`
      + `<dl>${where}<dt>Try again</dt><dd>In Agentic Coder: <kbd>/mcp</kbd>, then <kbd>s</kbd> on ${name}</dd></dl><p class="foot">You can close this tab (<kbd>⌘W</kbd>).</p></section>`;
  }
  if (state === 'still') {
    return `<section class="card">${steps(2)}<div class="res"><span class="ring wait"></span><div><h1>Still finishing</h1><p>Look in Agentic Coder: it says there when it's done.</p></div></div><dl>${where}</dl><p class="foot">You can close this tab (<kbd>⌘W</kbd>).</p></section>`;
  }
  return `<section class="card" id="wait">${steps(2)}<div class="res"><span class="ring wait"></span><div><h1>Finishing…</h1><p>Agentic Coder is getting its key from ${name}.</p></div></div><p class="foot">Leave this tab open for a moment.</p></section>`;
}
const tabHead = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark light"><title>Sign-in · Agentic Coder</title><style>${TAB_CSS}</style></head><body><main>`;
// The whole tab at one state (a refused sign-in, a second visit, and tests).
export const signinTab = (server, at) => `${tabHead()}${tabCard(server, at)}</main></body></html>`;
// The result for a signIn's return: { ok } · { ok: false, error }.
const resultOf = (r) => (r?.ok ? { state: 'ok' } : { state: 'bad', reason: r?.error || 'the sign-in was stopped' });
const TAB_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" };

// The way back for the browser: the first free port of SIGNIN_PORTS.
// → { url, port, code: Promise, finish(result), close }. finish sends the held tab the rest (once).
async function callbackPage(who = {}) {
  for (let port = SIGNIN_PORTS[0]; port <= SIGNIN_PORTS[1]; port++) {
    let done;
    const code = new Promise((resolve) => { done = resolve; });
    let held = null;
    let holdTimer = null;
    let last = null;
    const finish = (r) => {
      if (r) last = resultOf(r);
      if (!held) return;
      clearTimeout(holdTimer);
      held.end(`<style>#wait{display:none}</style>${tabCard(who, last ?? { state: 'still' })}</main></body></html>`);
      held = null;
    };
    const server = createServer((req, res) => {
      const u = new URL(req.url, `http://127.0.0.1:${port}`);
      if (u.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
      const p = u.searchParams;
      // A second visit (a reload): what is known now, never held.
      if (held || last) { res.writeHead(200, TAB_HEADERS); res.end(signinTab(who, last ?? { state: 'still' })); return; }
      if (!p.get('code')) {
        last = { state: 'bad', said: true, reason: `${hostOf(who.url) || 'The service'} said: ${p.get('error_description') ?? p.get('error') ?? 'no code came back'}` };
        res.writeHead(400, TAB_HEADERS);
        res.end(signinTab(who, last));
        done(p);
        return;
      }
      res.writeHead(200, TAB_HEADERS);
      res.write(`${tabHead()}${tabCard(who, { state: 'wait' })}`);
      held = res;
      holdTimer = setTimeout(() => finish(), HOLD_MS);
      done(p);
    });
    const up = await new Promise((resolve) => { server.once('error', () => resolve(false)); server.listen(port, '127.0.0.1', () => resolve(true)); });
    if (up) return { port, url: `http://127.0.0.1:${port}/callback`, code, finish, close: () => new Promise((r) => { finish(); server.closeAllConnections?.(); server.close(() => r()); }) };
  }
  throw new Error(`no free port for the way back (${SIGNIN_PORTS.join('–')})`);
}

export const openInBrowser = (url) => { spawn('open', [url], { stdio: 'ignore', detached: true }).unref(); };

// Where the server says its sign-in details are (19 Nov 2026, hearth's Code Factory: "Dynamic Client Registration
// rejected (HTTP 405)"). A server may keep them only at the address its 401 names (WWW-Authenticate resource_metadata),
// not at /.well-known/oauth-protected-resource; without asking it first, the client never learns the sign-in server
// and posts to /register at the site's root. → URL, or undefined (no 401, no address, or the server can't be reached).
async function resourceMetadataOf(serverUrl, { fetchFn = (...a) => globalThis.fetch(...a), extract } = {}) {
  try {
    const res = await fetchFn(serverUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Agentic Coder', version: '0' } } }),
    });
    await res.body?.cancel?.().catch(() => {});
    return res.status === 401 ? extract(res).resourceMetadataUrl : undefined;
  } catch { return undefined; }
}

// Sign in to one server: the client's own sign-in (auth) with the browser in the middle.
// open(url): opens the page (the browser). onStep(text): what is happening, for the screen.
// → { ok, already } · { ok: false, error }
// fetchFn: what the client fetches with (a test's own server); the sign-in details are also looked for under the
// issuer's own path (mcp-discovery.mjs).
export async function signIn(server, { open = openInBrowser, signal, timeoutMs = SIGNIN_MS, onStep = () => {}, fetchFn = discoveryFetch() } = {}) {
  const { auth, extractWWWAuthenticateParams } = await import('@modelcontextprotocol/client');
  const back = await callbackPage(server);
  let timer;
  let result;
  try {
    let opened = false;
    // The browser is opened and not waited on: the tab it lands on is held until this sign-in ends, so waiting on whatever
    // opens it (a test's stand-in reads the whole tab) would wait on itself. The real opener (`open`) never waited anyway.
    const provider = oauthProvider(server, { redirectUrl: back.url, onRedirect: (url) => { opened = true; onStep('Opened the sign-in page in your browser · waiting for you there (esc stops)'); Promise.resolve().then(() => open(String(url))).catch(() => {}); } });
    const serverUrl = new URL(server.url);
    const resourceMetadataUrl = await resourceMetadataOf(serverUrl, { fetchFn, extract: extractWWWAuthenticateParams });
    const first = await auth(provider, { serverUrl, fetchFn, resourceMetadataUrl });
    if (first === 'AUTHORIZED') return (result = { ok: true, already: !opened });
    const stop = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer from the browser in ${Math.round(timeoutMs / 60_000)} minutes`)), timeoutMs);
      signal?.addEventListener('abort', () => reject(new Error('stopped')), { once: true });
    });
    const params = await Promise.race([back.code, stop]);
    const code = params.get('code');
    if (!code) return (result = { ok: false, error: `the service did not sign you in: ${params.get('error_description') ?? params.get('error') ?? 'no code came back'}` });
    if (params.get('state') !== provider.expectedState()) return (result = { ok: false, error: 'the page that came back was not the one this sign-in opened (its state did not match)' });
    onStep('Signed in in the browser · getting the tokens…');
    const r = await auth(provider, { serverUrl, fetchFn, resourceMetadataUrl, authorizationCode: code, iss: params.get('iss') ?? undefined });
    if (r !== 'AUTHORIZED') return (result = { ok: false, error: 'the service asked for another sign-in' });
    writeSignin(server, { ...readSignin(server), at: Date.now() });
    return (result = { ok: true });
  } catch (e) {
    return (result = { ok: false, error: String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 240) });
  } finally {
    clearTimeout(timer);
    // The held tab hears how it ended (a refusal was answered already), then the way back closes.
    if (!result?.already) back.finish(result ?? { ok: false, error: 'the sign-in was stopped' });
    await back.close();
  }
}
