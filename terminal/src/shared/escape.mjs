// Two little escape helpers that had been written out again and again, in slightly
// different forms (the HTML one six times over; some of the copies dropped the quotes).
// One home for them both: esc for anything going into HTML or XML, reEsc for a plain
// string going into a RegExp.

const HTML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// A value for HTML or XML text and quoted attributes: the five characters that mean something there.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => HTML[c]);

// A string's regex characters escaped, for use inside a RegExp built from text.
export const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');