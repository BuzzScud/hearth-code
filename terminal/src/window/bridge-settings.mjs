// The app's side of the window's Settings pop-up (settings.js). The page asks with { t: 'act', do: 'set-…' }: set-open (the
// list and the row in front), set-show (another row), set-do (one change in it). The answer is { t: 'set', groups, name,
// pane, said }; what each row holds and does is settings-panes.mjs.
import { hasPane, paneOf, doIn } from './settings-panes.mjs';
import { modeWord } from '../app/perms.mjs';

const SWITCHES = new Set(['meters', 'mouse', 'autostart', 'subagents', 'alone']); // applyChoice's own names
let view = {}; // what the row in front has open: the hook being changed, the last command tried

const listOf = (self) => (self.settingsNow?.() ?? []).map((g) => ({ group: g.group, rows: g.rows.map((r) => ({ name: r.name, label: r.label, value: r.name === 'permissions' ? `${r.value.split(' · ')[0]} · ${modeWord(self.agent.mode)}` : r.value, ...(SWITCHES.has(r.name) ? { on: /^on\b/.test(r.value) } : {}) })) }));
export async function setAct(self, m, send) {
  if (!hasPane(m.name)) return;
  if (m.do === 'set-show') { view = {}; send({ t: 'set', name: m.name, pane: paneOf(self, m.name, view) }); return; }
  if (m.do === 'set-open') { view = {}; send({ t: 'set', groups: listOf(self), name: m.name, pane: paneOf(self, m.name, view) }); return; }
  if (m.do !== 'set-do') return;
  let said;
  try { said = await doIn(self, m.id, m.value, view); } catch (e) { said = { text: e?.message ?? String(e), tone: 'warn' }; }
  // a switch is React state: read once it has been drawn
  setTimeout(() => send({ t: 'set', groups: listOf(self), name: m.name, pane: paneOf(self, m.name, view), said: { id: m.id, text: said?.text ?? '', bad: said?.tone === 'warn' || said?.tone === 'error' } }), 80);
}
