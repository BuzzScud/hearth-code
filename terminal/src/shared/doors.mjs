// What the door lends the tools (19 Dec 2026). The tools never import the screen (layers.test.mjs), so the door
// (app/door.mjs) puts its task runner here when it is loaded, and the Remote tool's task finds it here (tools/remote.mjs).
// None here (a run that never loaded the door): a task goes over ssh.
let task = null;
export const lendTask = (fn) => { task = typeof fn === 'function' ? fn : null; };
export const doorTask = () => task;
