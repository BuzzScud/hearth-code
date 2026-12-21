// One answer from the model with nothing around it: no tools, no project notes, no memory, no skills, no helpers (21 Dec 2026).
// For a loop's look at the Code Factory (app/factory-look.mjs): the app has read every number, so the run only has to say what
// changed. As a full run it read the README and the memory, matched a skill and sent three helpers to search first, for minutes,
// every five minutes, to write three lines.
import { streamChat } from './client.mjs';

const SYSTEM = 'You write a short report for the user of hearth code, from the message below and nothing else. You have no tools and need none: everything you may say is in the message. Follow its steps, in plain short lines. No preamble, no advice, nothing that is not in the message.';
const MOST = 700; // tokens: a report is under 12 lines

export async function plainAnswer({ url, model, prompt, signal, maxTokens = MOST, onNote = () => {}, stream = streamChat }) {
  const t0 = Date.now();
  let text = '';
  for await (const ev of stream({ url, model, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }], tools: [], thinking: false, maxTokens, signal })) {
    if (ev.type === 'text') text += ev.text;
    else if (ev.type === 'queued') onNote(`Waiting for the model: ${ev.why ?? 'busy'}${ev.ahead ? ` (${ev.ahead} ahead)` : ''}`);
  }
  if (signal?.aborted) return { reason: 'interrupted', finalText: '', secs: (Date.now() - t0) / 1000, steps: 0 };
  return { reason: text.trim() ? 'done' : 'error', finalText: text.trim() || 'The model answered with nothing.', secs: (Date.now() - t0) / 1000, steps: 0 };
}
