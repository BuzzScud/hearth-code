// /web: one form, like /remote's, for what the model may do on the web: Read pages (On · Off), then Save.
// hearth code searches nothing on the web by itself: the model reads a page you or it names, each site asked about first.

export const WEB_ROWS = [
  { id: 'fetch', label: 'Read pages', type: 'choice' },
  { id: 'save', label: 'Save', type: 'action' },
];
const DEFAULT_WEB = { search: 'off', fetch: true };
const CHOICES = { fetch: [true, false] };
const WORDS = { fetch: (v) => (v ? 'On' : 'Off') };
// What settings.json keeps ("web"), with the defaults filled in. search is always off (a search service was a choice
// once; a saved one is not read any more).
export const webSettings = (saved) => ({ ...DEFAULT_WEB, fetch: saved?.fetch ?? DEFAULT_WEB.fetch, search: 'off' });

// The form as it opens.
export function openWebForm(saved) {
  const values = webSettings(saved);
  return { kind: 'web', index: 0, values, saved: { ...values }, editing: null, error: null };
}

// ←→ on a choice row, clamped at the ends.
export function moveWebRow(form, id, dir) {
  const steps = CHOICES[id];
  if (!steps) return form;
  const at = Math.max(0, steps.indexOf(form.values[id]));
  const v = steps[Math.max(0, Math.min(steps.length - 1, at + dir))];
  if (v === form.values[id]) return form;
  return { ...form, values: { ...form.values, [id]: v }, error: null };
}

// What a row shows between ◀ ▶ (or after its label).
export function showWebValue(form, id) {
  if (WORDS[id]) return WORDS[id](form.values[id]);
  if (id === 'save') return 'enter to save';
  return '';
}

// The line after a row.
export function webRowNote(form, id) {
  if (id === 'fetch') return form.values.fetch ? 'the model may read a web page you or it names; each site asks you first' : 'no web page is read';
  if (id === 'save') return 'keeps it, for every folder';
  return '';
}

// The problem that stops a save, or null: nothing here can be wrong.
export const webWarning = () => null;

// The values as settings.json keeps them.
export const toWebSettings = (form) => ({ fetch: Boolean(form.values.fetch) });
