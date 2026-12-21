// What the door lends the tools (19 Dec 2026). The tools never import the screen (layers.test.mjs), so the door
// (app/door.mjs) puts its task runner here when it is loaded, and the Remote tool's task finds it here (tools/remote.mjs).
// None here (a run that never loaded the door): a task goes over ssh.
let task = null;
export const lendTask = (fn) => { task = typeof fn === 'function' ? fn : null; };
export const doorTask = () => task;
// The same way for the Loop tool (21 Dec 2026, tools/loop.mjs): the window lends its loops (app/loop-door.mjs) when it opens.
// None here (hearth -p, a helper's process): the tool is not offered.
let loops = null;
export const lendLoops = (d) => { loops = d && typeof d.propose === 'function' ? d : null; };
export const doorLoops = () => loops;
