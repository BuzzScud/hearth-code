// The Loop tool (21 Dec 2026, the owner: "can we make a loop that can monitor the code factory when i ask it?", their pick:
// started both ways, with /loop and in plain words). Before, the model could only look once and answer: nothing it had
// goes on after its reply. It proposes a loop here; the user sees it as a card and starts it, or not. The window lends its
// loops (shared/doors.mjs), and the question is the conversation's own (agent.mjs askLoop), put in every mode.
import { doorLoops } from '../shared/doors.mjs';

export async function loopTool(args, env, door = doorLoops()) {
  const err = (text, message = text) => ({ text, error: true, view: { kind: 'error', message: String(message).slice(0, 200) } });
  if (!door || !env.askLoop) return err('Loops start only in a hearth code window, from its own conversation. Tell the user to type /loop there.', 'No loops here');
  const p = door.propose(args ?? {});
  if (p.error) return err(p.error);
  const a = await env.askLoop(p.card);
  if (a.stopped) return err('Stopped before the user answered.', 'stopped');
  if (a.no) return { text: 'The user pressed Not now: no loop was started. Do not propose it again unless they ask.', view: { kind: 'answer', question: `Start the loop “${p.card.name}”?`, text: 'Not now' } };
  if (a.change) return { text: `The user wants it changed first, and wrote: ${a.change}\nNo loop was started. Call Loop again with that change.`, view: { kind: 'answer', question: `Start the loop “${p.card.name}”?`, text: a.change } };
  const r = door.start(p);
  if (r.warn) return err(`The loop did not start: ${r.text}`, r.text);
  return { text: `Started. ${r.text}\nIt runs by itself from now on, and the Loops page shows it. Say in one line what it watches and when it ends, and stop: do not do its first run yourself.`, view: { kind: 'answer', question: `Start the loop “${p.card.name}”?`, text: 'Started' } };
}
