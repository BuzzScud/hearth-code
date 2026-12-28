// The cost meter and what is left on your hearth account, in the window (App.jsx): the footer's words
// (spendWatch), the account's corner and /usage (monthWatch, openMonth). self is the App's names, read at
// the moment a function uses them (app-common.mjs liveView); the state and refs these use stay in App.jsx.
import { spendEvents, spendLabel, windowSpend } from '../agent/spend.mjs';
import { noted } from '../quiet.mjs';
import { fetchUsage, hearthUsed, isHearthSite } from '../agent/hearth-usage.mjs';
import { dayWord, shortPage, usageShown } from './hearth-usage-card.mjs';
import { openInBrowser } from './mcp-auth.mjs';

// hearth is asked what is left when the window connects, a moment after each reply (hearth counts an answer as it ends), at
// most every MONTH_BUSY_MS while a long one runs, and every MONTH_REST_MS at rest (another computer may be on the account).
const MONTH_SOON_MS = 1200, MONTH_BUSY_MS = 20_000, MONTH_REST_MS = 5 * 60_000;

export function usagePart(self) {
  // The cost meter (/remote, spend.mjs): the footer's words, after each answer and every 15 s
  // (today's total counts the other windows too).
  const spendWatch = () => {
    const show = () => self.setSpend(spendLabel());
    spendEvents.on('change', show);
    const t = setInterval(() => { if (windowSpend().requests) show(); }, 15_000);
    t.unref?.();
    return () => { spendEvents.off('change', show); clearInterval(t); };
  };
  // ---- What is left on your hearth account (21 Dec 2026, agent/hearth-usage.mjs): the footer's corner and /usage on hearth ----
  // The address of the hearth this window runs on, or null.
  const hearthUrl = () => { const r = self.remoteRef.current; const c = r?.on ? r.conn : null; return c && (c.hearth || isHearthSite(c.url)) ? c.url : null; };
  // by: where the month's tokens went too (for the card). A redraw only when what shows changes: one at rest would break copying
  // text off the screen. A hearth from before this answers "missing": it is not asked again until the window connects anew.
  const askMonth = async ({ by = false } = {}) => {
    const url = hearthUrl();
    const at = self.monthRef.current;
    if (!url || (at.missing === url && !by)) return null;
    let got = null;
    try { got = await fetchUsage(url, { by }); } catch (e) { noted('app-usage askMonth', e); return { away: true }; }
    if (hearthUrl() !== url) return null; // the window went elsewhere meanwhile
    if (got.missing) { at.missing = url; self.setMonth(null); return got; }
    if (got.error) return got;
    at.missing = null;
    // The card keeps where the tokens went until it is asked again; the corner's look does not bring it.
    self.setMonth((was) => {
      const next = got.by || !was?.by ? got : { ...got, by: was.by };
      return !by && was && JSON.stringify(usageShown(was)) === JSON.stringify(usageShown(next)) ? was : next;
    });
    return got;
  };
  const monthWatch = () => {
    const at = self.monthRef.current;
    at.missing = null;
    self.setMonth(null);
    if (!hearthUrl()) return undefined;
    let soon = null, last = 0;
    const look = () => { clearTimeout(soon); soon = null; last = Date.now(); askMonth().catch(() => {}); };
    // An answer ended: a step of a long reply waits its turn, the reply's end (monthSoon) does not.
    const used = () => { if (!soon) { soon = setTimeout(look, Math.max(MONTH_SOON_MS, MONTH_BUSY_MS - (Date.now() - last))); soon.unref?.(); } };
    at.soon = () => { clearTimeout(soon); soon = setTimeout(look, MONTH_SOON_MS); soon.unref?.(); };
    hearthUsed.on('used', used);
    const rest = setInterval(look, MONTH_REST_MS);
    rest.unref?.();
    look();
    return () => { hearthUsed.off('used', used); clearTimeout(soon); clearInterval(rest); at.soon = null; };
  };
  // /usage on hearth: the card at once, with what is known, and where the tokens went as soon as hearth says.
  const openMonth = async () => {
    self.setPicker({ kind: 'usage', hearth: true, asking: true });
    const got = await askMonth({ by: true });
    const done = (p) => (p?.kind === 'usage' && p.hearth ? { ...p, asking: false } : p);
    const bad = !got || got.missing || got.error || got.away;
    if (!bad || (self.monthRef.current.now && !got?.missing)) { self.setPicker(done); if (bad) self.flash(got?.error ?? 'hearth did not answer: this is from the last look', 4000); return; }
    self.setPicker((p) => (p?.kind === 'usage' && p.hearth ? null : p));
    self.push({ type: 'note', tone: 'dim', text: got?.missing ? 'This hearth does not say what is left yet: it comes with its next update. Usage and plan on its site has it.' : `/usage: ${got?.error ?? 'hearth did not answer. Try again in a moment.'}` });
  };
  // Your Usage and plan page, in your browser.
  const openPlans = () => {
    const url = self.monthRef.current.now?.url;
    if (!url) { self.flash('hearth has not said where that page is yet: r asks again', 3000); return; }
    openInBrowser(url);
    self.push({ type: 'note', tone: 'dim', text: `Opened ${shortPage(url)} in your browser.` });
  };
  // The question a reply ends on when the tokens ran out (app-run.mjs turn-end): a plan, or wait. at: { words, made }.
  const tokensChoice = () => {
    const at = self.monthRef.current.out ?? {};
    const u = self.monthRef.current.now;
    const back = u?.resetAt && u.renews ? `your tokens start again on ${dayWord(u.resetAt)}` : 'nothing is sent until there are tokens again';
    return { ask: true, title: `${u?.plan ? `No tokens left on ${u.plan}.` : 'No hearth tokens left.'}${at.made ? ' Your changes so far are saved in your files.' : ''}`, blurb: '', what: 'your tokens', current: null, escWord: 'close', options: [
      { id: 'plan', label: 'Choose a plan', note: u?.url ? `opens ${shortPage(u.url)} in your browser` : 'on hearth’s site, Usage and plan' },
      { id: 'wait', label: 'Wait', note: back },
    ] };
  };
  return { spendWatch, hearthUrl, monthWatch, askMonth, openMonth, openPlans, tokensChoice };
}
