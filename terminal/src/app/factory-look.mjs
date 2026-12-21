// hearth's Code Factory as a loop reads it (21 Dec 2026, the owner: "can we make a loop that can monitor the code factory
// when i ask it?"). A loop file's "- Factory check: {numbers} · {goal}" makes the app read the factory itself before each
// run, as "- Page check" reads a page: the numbers on the card and in the message are the factory's own, worked out here,
// so a small model cannot misread them. The model only says what matters. Nothing here changes the factory except
// directFactory, which does one thing the owner pressed on the card (Fix it, Rerun once) and nothing else.
//   a look: { at, secs, watch, goal, server, prs: [pr], gone: [{ n, title, how, version }], counts, done }
//   a pr:   { n, title, state: 'ready' | 'wait' | 'failed' | 'held' | 'ship', why, checks: { tests, web, phone, practice }, url, head, fail }
//   a check: 'ok' · 'run' (waiting or running) · 'bad' · 'off' (not run, or not known)
// It reaches the factory through your MCP servers (tools/mcp.mjs), by the tool's name, so the server may have any name.
const STATUS = 'factory_status';
const PR = 'pull_request_status';
// What a run of a factory loop may read without asking (loop-run.mjs): these three read, and only on the factory's server.
export const FACTORY_READS = new Set([STATUS, PR, 'list_deploys']);
export const CHECKS = ['tests', 'web', 'phone', 'practice'];
const MAX_PRS = 40; // read one by one, three at a time
const oneLine = (s, n = 200) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// "2562, 2563 · shipped" → { numbers: [2562, 2563], goal: 'shipped' }; "all open" → { numbers: null, goal: 'ready' }.
export function readWatch(text) {
  const [who = '', goal = ''] = String(text ?? '').split('·');
  const numbers = [...new Set([...who.matchAll(/\d{1,7}/g)].map((m) => Number(m[0])))].filter((n) => n > 0);
  return { numbers: numbers.length ? numbers : null, goal: /ship|merg|live/i.test(goal) ? 'shipped' : 'ready' };
}
export const watchWords = (w) => `${w?.numbers?.length ? w.numbers.map((n) => `#${n}`).join(' ') : 'all open'} · until ${w?.goal === 'shipped' ? 'shipped' : 'Ready'}`;

// The connected server that has the factory's tools (hearth-factory first), or null.
export function factoryServer(hub) {
  const has = (hub?.connected?.() ?? []).filter((s) => s.tools?.some((t) => t.name === STATUS)).map((s) => s.cfg.name);
  return has.find((n) => /factory/i.test(n)) ?? has[0] ?? null;
}
// A tool's answer as data: what it says as structured content, else the JSON in its text.
export function dataOf(r) {
  if (r?.structuredContent) return r.structuredContent;
  const text = (r?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  try { return JSON.parse(text); } catch { return null; }
}

const stateOf = (s) => (s === 'success' ? 'ok' : /^(failure|error)$/.test(s) ? 'bad' : /^(pending|running|waiting)$/.test(s) ? 'run' : 'off');
// The four checks of a pull request: from its own list when it was read, else from the reasons the factory gives.
export function checksOf(why = [], list = null) {
  const out = {};
  for (const c of CHECKS) {
    const own = list?.find((x) => new RegExp(`(^|/ )${c}( \\(|$)`).test(String(x.context ?? '')));
    const said = why.map((w) => new RegExp(`^${c} (.+)$`).exec(w)?.[1]).find(Boolean);
    out[c] = own ? stateOf(own.state) : said ? stateOf(said) : list || c === 'practice' ? 'off' : 'ok';
  }
  return out;
}
// What failed, for the card and the message: the check, the test and its first line that says why.
function failOf(failed = []) {
  const f = (failed ?? []).find((x) => !x.neverRan) ?? failed?.[0];
  if (!f) return null;
  const t = f.tests?.[0];
  const test = typeof t === 'string' ? t : t?.name ?? null;
  const log = Array.isArray(f.log) ? f.log.join('\n') : String(f.log ?? '');
  const line = log.split('\n').map((l) => l.trim()).find((l) => /error|expect|fail|✗|not ok/i.test(l)) ?? log.split('\n').find((l) => l.trim()) ?? '';
  return { check: oneLine(f.check, 40), test: test ? oneLine(test, 160) : null, file: f.file ?? (typeof t === 'object' ? t?.file : null) ?? null, line: oneLine(line, 240), more: Math.max(0, (failed ?? []).reduce((n, x) => n + (x.tests?.length ?? 0) + (x.testsMore ?? 0), 0) - 1), flaky: Boolean(f.flaky), neverRan: Boolean(f.neverRan), url: f.url ?? null };
}
// Why it is where it is, in a few words, and the state that goes with it. A check still waiting is never a failure.
function placeOf({ ready, why = [], checks, one }) {
  if (one?.shipping) return ['ship', 'in the ship now'];
  const bad = CHECKS.filter((c) => c !== 'practice' && checks[c] === 'bad');
  if (bad.length) return ['failed', `${bad.join(' and ')} failed`];
  if (ready) return ['ready', 'Ready'];
  const wait = why.filter((w) => /^(tests|web|phone) (pending|running|waiting)$/.test(w));
  const other = why.filter((w) => !wait.includes(w));
  if (other.length) return ['held', oneLine(other.map((w) => w.replace('graphite-ui', 'the main branch').replace(/^not marked (\S+)$/, 'not marked $1')).join(' · '), 80)];
  const part = (one?.checkList ?? []).map((x) => (stateOf(x.state) === 'bad' ? /tests(\d)/.exec(x.context)?.[1] : null)).filter(Boolean);
  if (part.length) return ['wait', `tests part ${part.join(', ')} failed, rest running`];
  return ['wait', wait.length === 1 ? `${wait[0].split(' ')[0]} waiting` : wait.length ? `${wait.length} checks waiting` : 'waiting'];
}

async function eachOf(list, n, fn) {
  const out = new Array(list.length);
  let at = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (at < list.length) { const i = at++; out[i] = await fn(list[i], i); } }));
  return out;
}

// One look at the factory. Answers a look, or { error } in plain words. prev: the last look, so a pull request that left the
// factory since is looked up (shipped, and in which version; or closed).
export async function readFactory(hub, watch, { prev = null, signal, now = () => Date.now() } = {}) {
  const t0 = now();
  const w = typeof watch === 'string' ? readWatch(watch) : watch ?? readWatch('');
  await hub?.ready?.(15_000);
  const server = factoryServer(hub);
  if (!server) {
    const asks = (hub?.status?.() ?? []).filter((s) => s.state === 'signin').map((s) => s.name);
    return { error: asks.length ? `sign in to ${asks[0]} first (/mcp)` : "none of your MCP servers has the factory's tools (/mcp)" };
  }
  const call = async (tool, args) => { const r = await hub.call(server, tool, args, { signal }); if (r?.isError) throw new Error(oneLine((r.content ?? []).map((c) => c.text ?? '').join(' '), 160) || `${tool} failed`); return dataOf(r); };
  let st;
  try { st = await call(STATUS, {}); } catch (e) { return { error: oneLine(e.message, 200) }; }
  if (!st || !Array.isArray(st.ready) || !Array.isArray(st.not_ready)) return { error: 'the factory answered with something this app does not know' };
  const rows = [...st.ready.map((r) => ({ n: r.pr, title: r.title, ready: true, why: [] })), ...st.not_ready.map((r) => ({ n: r.pr, title: r.title, ready: false, why: r.why ?? [], fixes: r.get_ready_fixes ?? [] }))]
    .filter((r) => Number.isInteger(r.n) && (!w.numbers || w.numbers.includes(r.n)));
  const read = async (n) => { try { return await call(PR, { number: n }); } catch { return null; } };
  const ones = await eachOf(rows.slice(0, MAX_PRS), 3, (r) => read(r.n));
  const prs = rows.map((r, i) => {
    const one = ones[i] ?? null;
    const checks = checksOf(r.why, one?.checkList?.length ? one.checkList : null);
    const [state, why] = placeOf({ ...r, checks, one });
    const fail = state === 'failed' ? failOf(one?.failed) ?? { check: CHECKS.find((c) => checks[c] === 'bad'), test: null, line: '', more: 0 } : null;
    return { n: r.n, title: oneLine(r.title, 160), state, why, checks, url: one?.url ?? null, head: one?.head ? String(one.head).slice(0, 12) : null, ...(st.getting_ready?.includes(r.n) ? { getting: true } : {}), ...(fail ? { fail } : {}) };
  });
  // The ones named, or here last time, that are not in the factory now: shipped (and in which version), or closed.
  const here = new Set([...st.ready, ...st.not_ready].map((r) => r.pr));
  const left = [...new Set([...(w.numbers ?? []), ...(prev?.prs ?? []).map((p) => p.n)])].filter((n) => !here.has(n));
  const known = new Map((prev?.gone ?? []).map((g) => [g.n, g]));
  let deploys = null;
  const deployOf = async (n) => { if (!deploys) { try { deploys = (await call('list_deploys', { limit: 20 }))?.deploys ?? []; } catch { deploys = []; } } return deploys.find((d) => new RegExp(`#${n}\\b`).test(String(d.title)))?.version ?? null; };
  // Whether a pull request that is not open went out: its deploy names it, it was merged, or hearth knows the deploy it went in.
  // A ship merges its own pull request and closes the ones it carried (#2557 read "closed" while 0.8.714 was "ship of #2557").
  const outAs = (one, version) => (version || one?.state === 'merged' || one?.merged || (one?.state === 'closed' && one.deploy) ? 'shipped' : one?.state === 'closed' ? 'closed' : 'unknown');
  const missing = [];
  // The ones that left before: looked at again while it is not known how (closed a moment before its deploy was listed, or open).
  const gone = [];
  for (const g of (prev?.gone ?? []).filter((x) => !here.has(x.n) && !left.includes(x.n))) {
    if (g.version || (g.seen ?? 0) >= 12) { gone.push(g); continue; }
    const version = await deployOf(g.n);
    const one = version ? null : await read(g.n);
    const how = version ? 'shipped' : one?.state === 'open' ? 'open' : one ? outAs(one, null) : g.how;
    gone.push({ ...g, how, version, seen: how === 'open' ? 0 : (g.seen ?? 0) + 1 });
  }
  for (const n of left) {
    const was = known.get(n);
    if (was?.version) { gone.push(was); continue; }
    const one = await read(n);
    const title = oneLine(one?.title ?? prev?.prs?.find((p) => p.n === n)?.title ?? was?.title ?? '', 160);
    // Still open: it is not gone. In the ship now, it is a row of its own; else the factory's list is missing it (below).
    if (one && one.state === 'open') {
      if (one.shipping) prs.push({ n, title, state: 'ship', why: 'in the ship now', checks: checksOf([], one.checkList ?? []), url: one.url ?? null, head: one.head ? String(one.head).slice(0, 12) : null });
      else missing.push(n);
      continue;
    }
    const version = await deployOf(n);
    gone.push({ n, title, how: outAs(one, version), version });
  }
  // Pull requests that are still open and not in the factory's list: one may have lost its label; when it is most of what was here,
  // the list itself is out of step (21 Dec 2026: for six minutes it held three week-old ones and none of the fourteen open, and the
  // loop said "both have shipped"). That is no look: the last good one stays, and this one says why.
  if (missing.length && missing.length * 2 >= (prev?.prs?.length || w.numbers?.length || 1)) return { error: `the factory's list is out of step: ${missing.slice(0, 6).map((n) => `#${n}`).join(' ')}${missing.length > 6 ? ` and ${missing.length - 6} more` : ''} ${missing.length === 1 ? 'is' : 'are'} open but not in it` };
  for (const n of missing) gone.push({ n, title: oneLine(prev?.prs?.find((p) => p.n === n)?.title ?? '', 160), how: 'open', version: null });
  prs.sort((a, b) => (a.state === 'ready' ? 0 : 1) - (b.state === 'ready' ? 0 : 1) || a.n - b.n);
  const counts = { ready: prs.filter((p) => p.state === 'ready').length, not: prs.filter((p) => ['wait', 'held'].includes(p.state)).length, ship: prs.filter((p) => p.state === 'ship').length, failed: prs.filter((p) => p.state === 'failed').length, shipped: gone.filter((g) => g.how === 'shipped').length };
  return { at: t0, secs: Math.round((now() - t0) / 100) / 10, watch: w.numbers, goal: w.goal, server, prs, gone: gone.slice(-20), counts, done: doneOf({ watch: w.numbers, goal: w.goal, prs, gone }) };
}
// Whether everything it watches is where you wanted it: Ready (or shipped), or shipped. "All open" needs something to have been there.
export function doneOf({ watch, goal, prs, gone }) {
  const okHere = (p) => goal !== 'shipped' && p.state === 'ready';
  const okGone = (g) => g && (g.how === 'shipped' || g.how === 'closed');
  if (watch?.length) return watch.every((n) => { const p = prs.find((x) => x.n === n); return p ? okHere(p) : Boolean(okGone(gone.find((g) => g.n === n))); });
  return prs.length ? prs.every(okHere) : gone.length > 0;
}

// What changed between two looks, a line each: { n, text, kind }. Nothing: [].
export function sinceLook(prev, look) {
  if (!prev?.prs) return [];
  const was = new Map(prev.prs.map((p) => [p.n, p]));
  const out = [];
  const add = (n, text, kind = '') => out.push({ n, text, kind });
  for (const p of look.prs) {
    const o = was.get(p.n);
    if (!o) { add(p.n, `joined${p.state === 'ready' ? ', Ready' : p.state === 'failed' ? `: ${p.why}` : ''}`, p.state === 'failed' ? 'bad' : ''); continue; }
    const news = CHECKS.filter((c) => o.checks[c] !== p.checks[c] && c !== 'practice');
    const failed = news.filter((c) => p.checks[c] === 'bad'), passed = news.filter((c) => p.checks[c] === 'ok' && o.checks[c] !== 'off'), again = news.filter((c) => p.checks[c] === 'run' && ['bad', 'ok'].includes(o.checks[c]));
    const pushed = o.head && p.head && o.head !== p.head;
    if (p.state === 'ship' && o.state !== 'ship') add(p.n, 'is in the ship now', 'ship');
    else if (failed.length) add(p.n, `${failed.join(' and ')} failed${p.fail?.test ? `: ${oneLine(p.fail.test, 80)}` : ''}`, 'bad');
    else if (p.state === 'ready' && o.state !== 'ready') add(p.n, `became Ready${passed.length ? ` (${passed.join(' and ')} passed)` : ''}`, 'ok');
    else if (pushed) add(p.n, 'has a new commit: its checks run again');
    else if (again.length) add(p.n, `${again.join(' and ')} run again`);
    else if (passed.length) add(p.n, `${passed.join(' and ')} passed`, 'ok');
    else if (p.state !== o.state || (p.state === 'held' && p.why !== o.why)) add(p.n, p.state === 'ready' ? 'became Ready' : p.why);
  }
  const before = new Set((prev.gone ?? []).map((g) => g.n));
  for (const g of look.gone) {
    if (before.has(g.n)) { const o = prev.gone.find((x) => x.n === g.n); if (g.how === 'shipped' && o.how !== 'shipped') add(g.n, `shipped${g.version ? ` in ${g.version}` : ''}`, 'ship'); else if (g.version && !o.version) add(g.n, `is live in ${g.version}`, 'ship'); continue; }
    add(g.n, g.how === 'shipped' ? `shipped${g.version ? ` in ${g.version}` : ''}` : g.how === 'closed' ? 'was closed' : g.how === 'open' ? 'is not in the factory now, though it is still open' : 'is not in the factory now', g.how === 'shipped' ? 'ship' : '');
  }
  return out;
}

export const countsLine = (c) => `Ready ${c.ready} · Not ready ${c.not} · Shipping ${c.ship} · Failed ${c.failed}`;
const redWords = (p) => `#${p.n} ${p.why}${p.fail?.test ? `: ${p.fail.test}` : ''}${p.fail?.file ? ` (${p.fail.file})` : ''}${p.fail?.line ? `. ${p.fail.line}` : ''}${p.fail?.more ? ` · and ${plural(p.fail.more, 'more failed test')}` : ''}${p.fail?.flaky ? ' · hearth says this test is flaky on that machine' : ''}${p.fail?.neverRan ? " · no test ran: the machine's network dropped" : ''}`;

// The factory as the run's message starts with it: read by the app just now, the numbers as they are.
export function factoryNote(look, { since = [], first = false, did = null } = {}) {
  if (look?.error) return `(${did ? `${did.words}\n` : ''}The app could not read the factory just now: ${look.error}. Say so in one line, and nothing else.)`;
  const time = new Date(look.at).toTimeString().slice(0, 5);
  const rows = look.prs.map((p) => `- #${p.n} ${p.title}: ${p.state === 'failed' ? `FAILED. ${redWords(p).replace(/^#\d+ /, '')}` : p.why}`);
  return [
    `(The factory, read by the app at ${time}. These numbers are right: use them as they are, and call no tool to read them again.`,
    ...(did ? [did.words] : []),
    `Watching: ${watchWords({ numbers: look.watch, goal: look.goal })}`,
    countsLine(look.counts),
    ...rows,
    ...look.gone.slice(-8).map((g) => `- #${g.n} ${g.title}: ${g.how === 'shipped' ? `shipped${g.version ? ` in ${g.version}` : ''}` : g.how === 'closed' ? 'closed' : g.how === 'open' ? 'still open, not in the factory now (not shipped)' : 'not in the factory now (not known to have shipped)'}`),
    first ? 'This is the first look: there is nothing to compare with yet.' : since.length ? `Changed since the last look:\n${since.map((s) => `- #${s.n} ${s.text}`).join('\n')}` : 'Changed since the last look: nothing.',
    ...(look.done ? ['Everything it watches is where the owner wanted it: this is the last run.'] : []),
  ].join('\n') + ')';
}
// A look in a line, for the run's log on the board.
export const lookWords = (ev) => (ev.error ? `The factory could not be read: ${ev.error}` : `The factory: ${countsLine(ev.look.counts)} (${Number(ev.look.secs ?? 0).toFixed(1)} s)`);

// The failed ones that wait for a word from you: not the ones you left, or already sent to be fixed or run again, at that commit.
export const redKey = (p) => `${p.n}:${p.head ?? ''}`;
export const redsOf = (look, handled = []) => (look?.prs ?? []).filter((p) => p.state === 'failed' && !handled.includes(redKey(p)));

// One thing the owner pressed on the card, done by the app exactly as pressed: Fix it hands that pull request to hearth's own
// fixer with what failed; Rerun once asks Get ready for that one number. Answers { ok, words } for the message and the card.
export async function directFactory(hub, d, { signal } = {}) {
  const n = Number(d?.n);
  const fix = d?.what === 'fix';
  const asked = fix ? `Fix it on #${n}` : `Rerun once on #${n}`;
  if (!Number.isInteger(n) || n <= 0 || !['fix', 'rerun'].includes(d?.what)) return { ok: false, words: 'The owner pressed a button this app does not know: nothing was done.', card: 'Nothing was done' };
  await hub?.ready?.(15_000);
  const server = factoryServer(hub);
  if (!server) return { ok: false, words: `The owner pressed ${asked}, and the factory's tools are not connected: nothing was done.`, card: `#${n}: not done, the factory's tools are not connected` };
  try {
    const r = fix ? await hub.call(server, 'fix_pull_request', { number: n, ...(d.about ? { what: oneLine(d.about, 600) } : {}) }, { signal }) : await hub.call(server, 'get_ready', { numbers: [n] }, { signal });
    const v = dataOf(r);
    const text = oneLine((r?.content ?? []).map((c) => c.text ?? '').join(' '), 400);
    if (r?.isError) return { ok: false, words: `The owner pressed ${asked}. The factory said no: ${text}`, card: `#${n}: the factory said no: ${oneLine(text, 120)}` };
    // Get ready takes only what it can do: a number it skipped says why.
    const skipped = !fix && !(v?.asked ?? []).some((a) => a.pr === n) ? (v?.skipped ?? []).find((s) => s.pr === n)?.why ?? 'it did not take it' : null;
    if (skipped) return { ok: false, words: `The owner pressed ${asked}. Get ready left it out: ${skipped}`, card: `#${n} was not run again: ${oneLine(skipped, 120)}` };
    return { ok: true, words: `The owner pressed ${asked}, and the app did exactly that. The factory answered: ${text}`, card: fix ? `Sent #${n} to hearth to fix` : `Asked for #${n}'s checks to run again` };
  } catch (e) { return { ok: false, words: `The owner pressed ${asked}. It did not go through: ${oneLine(e.message, 200)}`, card: `#${n}: not done: ${oneLine(e.message, 120)}` }; }
}
