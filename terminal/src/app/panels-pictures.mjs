// The window's panels, pictures (app-panels.mjs puts the parts together): whether a message with a picture goes as it
// is. hearth reads pictures itself; anything else says so and the message goes with a line saying a picture was attached.
import { remoteLabel, endpointOf } from '../../../models/index.mjs';

export function panelsPictures(self) {
  // true: the message waits; false: it goes now (text only, with a note why).
  const needVision = () => {
    // A Pictures helper on the service (/subagents) describes it; the message goes now.
    if (self.model.remote && self.agent.helperUse?.('pictures')) return false;
    // hearth's door reads pictures itself (abilities readsPictures); the message goes now, picture and all.
    if (self.model.remote && endpointOf(self.agent.url)?.hearth) return false;
    if (self.model.remote) { self.push({ type: 'note', text: `The model at ${remoteLabel(self.settings.remote)} cannot look at pictures. The message goes with a line saying so.`, tone: 'warn' }); return false; }
    if (self.opts.url) { self.push({ type: 'note', text: 'The model server given with --url is not looking at pictures. The message goes with a line saying so.', tone: 'warn' }); return false; }
    return false;
  };
  return { needVision };
}
