// /tune in the window: the panel and the model's own instructions. Each takes the window (`self`, as slash-model.mjs has it): /tune and its keys
// (keys-pickers.mjs) call them, so the App lists none of them.
import { ownOf, cleanNotes, modelWithLimits, NOTES_MAX } from './limits.mjs';

// The model in use, tuned in one panel: on an Ollama service its own settings with /tune's rows (panels-effort.mjs
// openOwnSettings, tune); anywhere else /effort, which is what there is to tune.
export function openTune(self) {
  if (!self.onService()) {
    self.push({ type: 'note', text: `/tune’s own rows (Preset, Top-p, Top-k, Thinking time, its instructions) are for a model on a service such as hearth. ${self.model.remote ? self.model.remote.label : self.model.name} has Effort and limits: /effort, open now.`, tone: 'dim' });
    self.openEffortLimits();
    return;
  }
  self.openOwnSettings({ id: self.model.remote.model }, { tune: true });
}

// /tune notes <text>: the model in use's own instructions (kept by model with its rows: "tuned"), the last part
// of the working instructions from its next message; off (or none) takes them out.
export function saveTuneNotes(self, text) {
  if (!self.onService()) { self.push({ type: 'note', text: 'A model’s own instructions are for a model on a service such as hearth; for every model, /instructions has the working instructions.', tone: 'dim' }); return; }
  const name = self.model.remote.model;
  const notes = /^(off|none|clear|remove)$/i.test(String(text ?? '').trim()) ? '' : cleanNotes(text);
  const prev = ownOf(self.settings, name);
  if ((prev?.notes ?? '') === notes) { self.push({ type: 'note', text: notes ? `${name}’s own instructions are already those.` : `${name} has no instructions of its own: /tune notes <what it should do> gives it some.`, tone: 'dim' }); return; }
  const own = { ...(prev ?? {}) };
  if (notes) own.notes = notes; else delete own.notes;
  self.setOwn(name, Object.keys(own).length ? own : null);
  const { notes: _n, ...rest } = self.limitsRef.current;
  self.limitsRef.current = notes || rest.toolsOff ? { ...rest, ...(notes ? { notes } : {}), notesOf: name } : rest;
  self.agent.model = modelWithLimits(self.model, self.limitsRef.current);
  const cut = String(text ?? '').trim().length > NOTES_MAX ? ` (cut to ${NOTES_MAX} characters)` : '';
  self.push({ type: 'note', text: notes ? `Saved ${name}’s own instructions${cut}: from its next message, the last part of its working instructions. /tune shows them; /tune notes off takes them out.` : `${name}’s own instructions taken out, from its next message.`, tone: 'dim' });
}

