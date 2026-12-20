// Waiting a moment (moved here 19 Dec 2026 so the same helper is not written out in
// a dozen files): resolves after ms milliseconds. Files that need the timer not to
// hold the process open still build their own promise with .unref(); this is the
// plain form every other wait used.
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));