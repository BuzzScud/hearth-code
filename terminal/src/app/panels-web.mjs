// The window's panels, /web: what the model may do on the web (app-panels.mjs puts the parts together).
// Moved from app-panels.mjs word for word; a name from another part is read through own.
import { openWebForm, toWebSettings, webSettings } from './web-form.mjs';
import { saveSettings } from './store.mjs';

export function panelsWeb(self, own) {
  // ---- /web: what the model may do on the web (web-form.mjs, tools/web.mjs) ----
  const openWebPicker = () => self.setPicker(openWebForm(self.settings.web));
  // Save: settings.json. The tools change with it, so the next reply reads the instructions again.
  const saveWeb = (pk) => {
    const w = toWebSettings(pk);
    self.setPicker(null);
    self.settings.web = saveSettings({ web: w }).web;
    self.agent.web = webSettings(self.settings.web);
    self.push({ type: 'note', text: `Web saved: ${w.fetch ? 'pages can be read, each site asked about first' : 'no pages read'}.`, tone: 'dim' });
  };
  return { openWebPicker, saveWeb };
}
