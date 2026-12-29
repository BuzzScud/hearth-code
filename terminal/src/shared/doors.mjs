// What the window lends the tools. The tools never import the screen (layers.test.mjs), so the window lends its loops
// here (app/loop-door.mjs) when it opens, and the Loop tool finds them here (tools/loop.mjs).
// None here (hearth -p, a helper's process): the tool is not offered.
let loops = null;
export const lendLoops = (d) => { loops = d && typeof d.propose === 'function' ? d : null; };
export const doorLoops = () => loops;
