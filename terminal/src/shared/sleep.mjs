// Waiting a moment (moved here): resolves after ms milliseconds. Files that need
// the timer not to hold the process open still build their own promise with.unref;
// this is the plain form every other wait used.
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));