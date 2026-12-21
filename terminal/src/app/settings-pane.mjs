// What a command says, taken for the window's Settings pop-up (21 Dec 2026, the owner: "make the settings pop up in a
// window, instead of in the chat"): a command answers by pushing to the conversation, so while taking() runs one, pushFn
// (app-model.mjs) hands what it pushes here and the conversation stays as it was. Only what is pushed before fn returns
// is taken: anything else the app says meanwhile still goes to the chat.
export const pane = { take: null };
export function taking(fn) {
  const got = [], was = pane.take;
  pane.take = (its) => got.push(...its);
  try { fn(); } finally { pane.take = was; }
  return got;
}
