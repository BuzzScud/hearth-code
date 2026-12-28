// The slash commands of the model: /model, /tune, /profiles, /subagents, /alone, /usage, /logout, /stats, /doctor (app-slash.mjs
// sends each its own).
import { remoteLabel, removeKey, keyIdOf, sourceOf } from '../../../models/index.mjs';
import { kindWord } from './remote-form.mjs';
import { showLimit } from './limits.mjs';
import { useHelperModel } from './subagents-cmd.mjs';
import { openTune, saveTuneNotes } from './tune-cmd.mjs';
import { saveSettings } from './store.mjs';
import { readServers } from './mcp-store.mjs';
import { signedIn, signOut } from './mcp-auth.mjs';

// hearth's key out of the Keychain, and its set-up kept without it. true when there was one.
export function dropHearthKey() {
  let had = false;
  saveSettings((now) => {
    const h = now.remotes?.hearth;
    const r = now.remote && sourceOf(now.remote) === 'hearth' ? now.remote : null;
    if (!h?.key && !r?.key) return {};
    had = true;
    try { removeKey(keyIdOf(h?.key ? h : r)); } catch { /* it was not in the Keychain any more */ }
    const put = (x) => ({ ...x, key: false, keyEnd: '' });
    return {
      ...(h ? { remotes: { ...now.remotes, hearth: put(h) } } : {}),
      ...(r ? { remote: put(r) } : {}),
    };
  });
  return had;
}

export const MODEL_COMMANDS = ['model', 'tune', 'profiles', 'subagents', 'alone', 'usage', 'logout', 'stats', 'doctor'];

export function slashModel(self) {
  return async (cmd, arg, busy, line) => {
    switch (cmd) {
      case 'model': {
        self.openModelPicker();
        break;
      }
      // /tune: the panel (tune-cmd.mjs openTune); /tune notes <text> or off: the model's own instructions.
      case 'tune': {
        const m = /^notes?(?:\s+([\s\S]*))?$/i.exec(arg.trim());
        if (m && !m[1]?.trim()) { const notes = (self.limitsRef.current.notes ?? ''); self.push({ type: 'note', text: notes ? `${self.model.remote?.model ?? self.model.name}’s own instructions: ${notes}` : 'No instructions of its own: /tune notes <what it should do> gives it some.', tone: 'dim' }); break; }
        if (m) { saveTuneNotes(self, m[1]); break; }
        openTune(self);
        break;
      }
      case 'profiles': {
        self.openProfilesPanel();
        break;
      }
      // /subagents is a row group of /profiles now (8 Oct 2026, the owner's pick): typed, it opens there.
      case 'subagents': {
        // /subagents on | off | toggle: the sub agents switch (4 Dec 2026, panels-settings.mjs applyChoice).
        if (/^(on|off|toggle)$/i.test(arg.trim())) { self.applyChoice('subagents', arg.trim().toLowerCase()); break; }
        // /subagents 2 | 4 | 6 | 8 (27 Dec 2026): how many work at once, as the pill's menu sets it (applyChoice 'subagents-at').
        if (/^\d+$/.test(arg.trim())) { self.applyChoice('subagents-at', arg.trim()); break; }
        // /subagents <model> (subagents-cmd.mjs): the helpers on that model; alone, /profiles on its AIs group.
        if (arg.trim()) { await useHelperModel(self, arg.trim()); break; }
        self.openProfilesPanel({ group: 'ai' });
        break;
      }
      // /alone (16 Dec 2026): working alone on hearth in Bypass (agent.mjs aloneOn, agent-checks.mjs answerAlone).
      // /alone on | off | toggle: flip the switch (panels-settings.mjs applyChoice); alone, open the picker.
      case 'alone': {
        if (/^(on|off|toggle)$/i.test(arg.trim())) { self.applyChoice('alone', arg.trim().toLowerCase()); break; }
        self.openChoice('alone');
        break;
      }
      case 'usage': {
        // On hearth: what is left on your account this month, and where it went (app-usage.mjs openMonth).
        if (self.hearthUrl()) { await self.openMonth(); break; }
        self.push({ type: 'note', text: `/usage shows what is left on your hearth account; this window runs on ${self.model.remote ? self.model.remote.label : 'a server given with --url'}. /remote hearth connects it.`, tone: 'dim' });
        break;
      }
      // /logout: sign out of every account at once — the MCP servers signed in at an address (mcp-auth.mjs, the same
      // as /mcp's o) and hearth's key (dropHearthKey). The window keeps the connection it has until it restarts.
      case 'logout': {
        if (busy) { self.flash('Wait for hearth code to finish, or press esc first'); break; }
        const done = [];
        let servers = [];
        try { servers = readServers().servers; } catch {}
        for (const s of servers) {
          if (s.runs !== 'address' || s.auth !== 'oauth' || !signedIn(s)) continue;
          try { signOut(s); } catch {}
          try { self.mcpHub?.start(s.name); } catch {}
          self.agent.mcpStale = true;
          done.push(s.name);
        }
        if (dropHearthKey()) done.push('hearth');
        if (!done.length) { self.push({ type: 'note', text: 'You are signed in nowhere: no signed-in MCP server and no hearth key.', tone: 'dim' }); break; }
        self.push({ type: 'note', text: `Signed out of ${done.join(', ')}. Sign in again: /mcp for a server's sign-in, /remote for hearth's key. This window keeps its connection until it restarts.`, tone: 'ok' });
        break;
      }
      case 'stats':
        self.push({ type: 'panel', title: 'Stats', pad: 20, rows: [
          ['model', self.model.name],
          ['context used', `${(self.stats.ctxUsed ?? self.agent.ctxUsed).toLocaleString()} of ${self.agent.ctx.toLocaleString()} tokens`],
          ['writing speed', self.stats.tps ? `${self.stats.tps.toFixed(1)} tokens/s (last reply)` : '—'],
          ['reading speed', self.stats.pps ? `${Math.round(self.stats.pps)} tokens/s (last long read)` : '—'],
          ['written so far', `${(self.stats.outTokens ?? 0).toLocaleString()} tokens in ${self.stats.requests ?? 0} replies`],
          ['memory', self.memoryNote.current ?? '—'],
          ['pictures', self.agent.canSee ? 'on: it can look at pictures' : 'this model cannot look at pictures'],
          ['limits', `context ${showLimit('context', self.limitsRef.current.context)} · thinking cap ${showLimit('thinking', self.limitsRef.current.thinking)} · ${self.limitsRef.current.tries} tries · ${self.limitsRef.current.steps} steps · /effort moves them`],
          ['server', self.model.remote ? `${remoteLabel(self.settings.remote)} · ${kindWord(self.settings.remote?.kind)}${self.remoteRef.current.conn ? '' : ' · not connected'}` : self.opts.url ?? '—'],
        ] });
        break;
      case 'doctor':
        self.doctor();
        break;
    }
  };
}
