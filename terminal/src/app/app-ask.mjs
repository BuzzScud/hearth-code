// The question box in the terminal (9 Oct 2026, the owner's pick "2 · Claude Code box"). Its rules are window/chat/ask-rules.mjs,
// the one copy every place uses (23 Dec 2026, "1 · One box everywhere"); here they get the prompt box's own text
// editor, so the row you type into moves by word and letter as the prompt does. app-keys.mjs applies the keys.
import { editInput } from './edit-input.mjs';
import * as rules from '../window/chat/ask-rules.mjs';

export { askOptions, askState, typeLabel, tabResult, tabAnswer, resultLine, askPaste, askWords, boxView, together, CHAT_LABEL } from '../window/chat/ask-rules.mjs';

export const askKey = (req, box, ch, key) => rules.askKey(req, box, ch, key, editInput);
export const askClick = (req, box, where) => rules.askClick(req, box, where, editInput);
export const askSay = (req, box, at, text) => rules.askSay(req, box, at, text, editInput);
