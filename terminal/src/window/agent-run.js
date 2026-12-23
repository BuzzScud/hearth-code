// The same file as hearth's chat has (hearth web/src/common/agentrun.js, 22 Dec 2026), the owner's own component: the Loops page draws a
// run's model and its sub agents with it (loops.js liveT; 23 Dec 2026, "like the animation we have on the customer portal"). Its colours
// are set in loops.css (.lbtree). Change it there first, then here.
//
// <agent-run>: an answer's sub-agents drawn as a tree, with the work passing along its lines (21 Dec 2026, the owner's own demo of it, picked
// for the chat; its motion follows a post by HeyAnantJ on X, 21 Dec 2026). agentcard.jsx puts it in the chat. One file that
// imports nothing, its styles inside it, its colours the page's own (graphite.css), so a theme, light or dark, is the page's.
//
//   el.sync(state)  how things stand, called again whenever something changes: { id, title, ask, lead, helpers }.
//                   The first call draws that; after it only what is new moves. A new id starts a new run.
//   press, still: below. The row over it (its title, its time, fold) is agentcard.jsx's.
//
// It draws what it is told and nothing else: a card moves only while its state is 'running'. Wide, it is a tree; in a narrow chat the
// cards stack and the lines run down the side. People who ask for less motion get none.
(() => {
  if (typeof customElements === 'undefined' || customElements.get('agent-run')) return; // no page to draw on, or here already
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };

  // ---- sizes. Small cards (21 Dec 2026, the owner: "make the sub agents cards smaller"; until then 280 by 110, the video's own): four side
  // by side fit the chat, where two did. h is a card's height, tall its height when a name (or the message) takes two lines.
  const CARD = { w: 204, h: 72, tall: 88 }, START_W = 252, GAP_Y = 40, GAP_X = 40, GAP_X_MANY = 14, PAD = { x: 30, top: 12, bottom: 16 };
  const STACK = { gap: 26, side: 12, rail: 20, top: 8, bottom: 12 };
  const FIT = .9; // the least a tree is shrunk before its last row goes into rows

  // ---- the characters, cell by cell. W shine · L light · B body · D shade · E underside
  const SHAPES = {
    flame: ['....LLD...', '.LD.LBBD..', 'LWWLBBBBD.', 'LBBBBBBBBD', 'LBBBBBBBBD', 'BBBBBBBBBD', 'BBBBBBBBBD', 'EBBBBDDDDE', '.EEEEEEEE.'],
    round: ['...LLLD...', '.LWWBBBLD.', '.LBBBBBBD.', 'LBBBBBBBBD', 'LBBBBBBBBD', 'LBBBBBBBBD', 'EBBBBBBBBE', '.BBBBBBDD.', '.EEBBDDEE.', '...EEEE...'],
    loaf: ['.LLLLLLLD.', 'LWWBBBBBBD', 'BBBBBBBBBD', 'BBBBBBBBBD', 'EBBBBDDDDE', '.EEEEEEEE.'],
  };
  const FACE_ROW = { flame: 3, round: 4, loaf: 2 }, SMILE_ROW = { flame: 4, round: 4, loaf: 1 };
  const INKS = ['purple', 'blue', 'orange', 'green', 'pink'];
  const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
  function sprite(shape, ink) {
    const rows = own(SHAPES, shape) ?? SHAPES.round, f = FACE_ROW[shape] ?? 4, s = SMILE_ROW[shape] ?? 4;
    const r = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${fill ? ` fill="${fill}"` : ''}/>`;
    let body = '';
    rows.forEach((row, y) => { for (let x = 0; x < row.length;) { const k = row[x]; let n = 1; while (row[x + n] === k) n++; if (k !== '.') body += `<rect class="c${k}" x="${x}" y="${y}" width="${n}" height="1"/>`; x += n; } });
    const smile = [[3, 0], [6, 0], [2, 1], [4, 1], [5, 1], [7, 1], [4, 2], [5, 2]].map(([x, y]) => r(x, s + y, 1, 1)).join('');
    const plus = (cls, x, y) => `<g class="plus ${cls}" >${r(x, y + 1, 3, 1)}${r(x + 1, y, 1, 3)}</g>`;
    const H = rows.length;
    return `<svg class="spr" data-ink="${ink}" viewBox="0 0 10 ${H}" width="28" height="${H * 2.8}" shape-rendering="crispEdges" aria-hidden="true"><g class="bob">${body}`
      + `<g class="ink"><g class="eyes">${r(3, f, 1, 2)}${r(6, f, 1, 2)}</g><g class="shut">${r(2.5, f + 1, 2, 1)}${r(5.5, f + 1, 2, 1)}</g><g class="smile">${smile}</g></g></g>`
      + `<g class="bub">${`<g class="b1">${r(8.8, -2.2, 1, 1)}</g><g class="b2">${r(8.8, -2.2, 1, 1)}${r(9.8, -4.2, 2, 2)}</g><g class="b3">${r(10, -4.6, 2, 2)}</g>`}</g>${plus('p1', 7, -3)}${plus('p2', -2, H < 8 ? -3 : -1)}</svg>`;
  }

  const ICONS = {
    chat: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/></svg>',
    tree: '<svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h2.5M7.5 8c2 0 2-4 4.5-4M7.5 8c2 0 2 4 4.5 4M7.5 8H13"/><circle cx="3.5" cy="8" r="1.5"/></svg>',
  };
  const PILLS = {
    queued: ['Queued', '<svg viewBox="0 0 14 14" width="13" height="13"><circle cx="7" cy="7" r="5.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.4 2"/></svg>'],
    running: ['Running', '<svg class="spin" viewBox="0 0 14 14" width="13" height="13"><circle cx="7" cy="7" r="5.6" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".25"/><path d="M7 1.4A5.6 5.6 0 0 0 1.4 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'],
    done: ['Done', '<svg viewBox="0 0 14 14" width="13" height="13"><circle cx="7" cy="7" r="7" class="fillc"/><path d="M4.2 7.2l1.9 1.9 3.7-4" fill="none" class="tick" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'],
    limit: ['Step limit', '<svg viewBox="0 0 14 14" width="13" height="13"><circle cx="7" cy="7" r="7" class="fillc"/><path d="M7 3.8v3.8M7 10v.2" fill="none" class="tick" stroke-width="1.7" stroke-linecap="round"/></svg>'],
    stopped: ['Stopped', '<svg viewBox="0 0 14 14" width="13" height="13"><rect x="3" y="3" width="8" height="8" rx="2" fill="currentColor"/></svg>'],
    ended: ['Ended', ''],
    asked: ['Asked back', '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5L3 7l3.5 3.5M3.5 7h6a3.5 3.5 0 0 1 0 7H8"/></svg>'],
    failed: ["Didn't finish", '<svg viewBox="0 0 14 14" width="13" height="13"><circle cx="7" cy="7" r="7" class="fillc"/><path d="M4.8 4.8l4.4 4.4M9.2 4.8L4.8 9.2" fill="none" class="tick" stroke-width="1.6" stroke-linecap="round"/></svg>'],
  };

  const hi = (d) => `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  // hearth's words for the same states (common/splitrunlib.js pillOf)
  const H_PILLS = { ...PILLS, queued: ['Waiting', '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M8 4.8V8l2.2 1.6"/><circle cx="8" cy="8" r="6"/></svg>'], running: ['Working', PILLS.running[1].replaceAll('"13"', '"11"')], done: ['Done', hi('M3 8.5l3 3 7-7')], limit: ['Step limit', hi('M8 3.5v5.5M8 12v.1')], failed: ["Didn't finish", hi('M4 4l8 8M12 4l-8 8')], stopped: ['Stopped', '<svg viewBox="0 0 16 16" width="13" height="13"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor"/></svg>'] };
  // The page's own colours (shared/uikit/base/graphite.css), light and dark: nothing here types one.
  const COLOURS = (() => { const v = (k) => `var(--${k})`, soft = (k) => `color-mix(in srgb, ${v(k)} 16%, transparent)`;
    return Object.entries({ bg: v('bg'), edge: v('line'), 'edge-2': v('line-2'), raise: 'var(--agc-chip, var(--raise))', panel: v('side'), card: v('card'), rule: 'transparent', line: v('line-2'), dot: v('text-3'), tx: v('text'), dim: v('text-3'), body: v('text-2'), lab: v('text-2'), labline: v('line-2'), tile: 'var(--agc-chip, var(--raise))', tileline: 'transparent', eye: 'var(--agc-eye, var(--side))', bubble: v('text-3'), wave: 1, amb: 0, halo: 0, spark: .9,
      'q-bg': 'var(--agc-chip, var(--raise))', q: v('text-2'), 'r-bg': 'var(--agc-chip, var(--raise))', r: v('text'), 'd-bg': soft('green'), d: v('green-text'), 'd-i': v('green'), 'l-bg': soft('yellow'), l: v('yellow'), 'l-i': v('yellow'), 'f-bg': soft('red'), f: v('red'), 'f-i': v('red'), tick: 'currentColor', goodt: v('green-text'), badt: v('red'), warnt: v('yellow'),
      green: v('green'), red: v('red'), yellow: v('yellow'), 'who-1': v('text-2'), 'who-2': v('agent-1'), 'who-3': v('agent-2'), 'who-4': v('agent-3') }).map(([k, x]) => `--a-${k}:${x};`).join(''); })();
  const CSS = `
  :host{display:block;color:var(--a-tx);font:400 14px/20px -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,system-ui,sans-serif;letter-spacing:-.005em;-webkit-font-smoothing:antialiased}
  :host([hidden]){display:none}
  *{box-sizing:border-box}
  .panel{background:var(--a-panel);border-radius:20px;overflow:hidden;transition:background .3s}
  .fit{position:relative;overflow:hidden}
  .stage{position:absolute;left:0;top:0;transform-origin:0 0}
  .stage>svg{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
  .lines{z-index:0}
  .base{fill:none;stroke:var(--a-line);stroke-width:1.25;transition:stroke .3s}.lines circle{fill:var(--a-dot);transition:fill .3s}
  .beam{fill:none;stroke-width:1.6;opacity:0}
  .tile{flex:none;display:grid;place-items:center;background:var(--a-tile);box-shadow:0 0 0 1px var(--a-tileline)}
  .card{position:absolute;z-index:1;height:${CARD.tall}px}
  .in{position:absolute;border-radius:18px}
  .in{inset:0;overflow:hidden;background:var(--a-card);transition:background .3s}
  .waves{position:absolute;inset:0}
  .wave{position:absolute;width:1000px;height:520px;margin:-260px 0 0 -500px;opacity:0;filter:blur(7px)}
  .ic{position:absolute;left:16px;top:18px;width:36px;height:36px}.ic.tile{border-radius:10px}
  .spr{position:absolute;left:3px;bottom:1px;overflow:visible}
  .nt{position:absolute;left:62px;top:16px;right:16px}.nm,.sb{white-space:nowrap}
  .nm{height:22px;font-weight:500;font-size:15px;overflow:hidden;text-overflow:ellipsis}.sb{color:var(--a-dim);overflow:hidden;text-overflow:ellipsis}
  .row{position:absolute;left:16px;right:15px;bottom:13px;height:26px;display:flex;align-items:center;gap:8px}
  .tw{flex:1;min-width:0;display:flex}
  .tx{color:var(--a-body);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.start .tx{color:var(--a-tx)}
  .pill{flex:none;display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px 0 7px;border-radius:13px;font-weight:500;white-space:nowrap}
  .pill svg{display:block;flex:none}.pill .fillc{fill:var(--i)}.pill .tick{stroke:var(--a-tick)}
  .pill:is(.queued,.stopped,.ended){background:var(--a-q-bg);color:var(--a-q)}.pill.ended{padding-left:10px}.pill.running{background:var(--a-r-bg);color:var(--a-r)}.pill.done{background:var(--a-d-bg);color:var(--a-d);--i:var(--a-d-i)}
  .pill.asked{background:var(--a-l-bg);color:var(--a-l)}.pill.limit{background:var(--a-l-bg);color:var(--a-l);--i:var(--a-l-i)}.pill.failed{background:var(--a-f-bg);color:var(--a-f);--i:var(--a-f-i)}
  .pillbox:empty{display:none}
  .spin{animation:spin .95s linear infinite}
  .lb{position:absolute;z-index:2;transform:translate(-50%,-50%);height:23px;padding:0 9px;border-radius:12px;background:var(--a-panel);box-shadow:0 0 0 1px var(--a-labline);color:var(--a-lab);font-size:13px;line-height:23px;white-space:nowrap;opacity:0;max-width:240px;transition:background .3s}
  .lb.on{opacity:1}.lb.side{transform:translate(0,-50%)}.lb span{display:block;overflow:hidden;text-overflow:ellipsis}
  .lb.good{color:var(--a-goodt)}.lb.bad{color:var(--a-badt)}.lb.warn{color:var(--a-warnt)}
  .spark{position:absolute;z-index:3;width:56px;height:56px;margin:-28px;border-radius:50%;pointer-events:none;opacity:0}
  .ink{fill:var(--a-eye)}.shut,.smile,.plus,.bub>g{opacity:0}.bub{fill:var(--a-bubble)}
  .queued .eyes{animation:blinkeye 4.6s steps(1,end) infinite}.queued .shut{animation:blinkshut 4.6s steps(1,end) infinite}
  .running .eyes{animation:look 3.8s steps(1,end) infinite}.running .shut{animation:blinkshut 3.8s steps(1,end) infinite}
  .running .bob{animation:bob 1.3s steps(1,end) infinite}
  .running.waiting .b1{animation:b1 1.9s steps(1,end) infinite}.running.waiting .b2{animation:b2 1.9s steps(1,end) infinite}.running.waiting .b3{animation:b3 1.9s steps(1,end) infinite}
  .done .eyes{opacity:0}.done .smile{opacity:1}
  .done .p1{opacity:1;animation:p1 1.5s steps(1,end) 6}.done .p2{animation:p2 1.5s steps(1,end) 6}
  :is(.limit,.failed,.stopped,.ended,.asked) .eyes{opacity:0}:is(.limit,.failed,.stopped,.ended,.asked) .shut{opacity:1}
  @keyframes spin{to{transform:rotate(360deg)}}
  @keyframes look{0%{transform:translateX(0)}18%{transform:translateX(1px)}46%{transform:translateX(0);opacity:1}50%{opacity:0}54%{opacity:1;transform:translateX(-1px)}82%{transform:translateX(0)}}
  @keyframes blinkeye{0%,92%{opacity:1}94%{opacity:0}98%{opacity:1}}
  @keyframes blinkshut{0%{opacity:0}50%{opacity:1}54%,100%{opacity:0}}
  .queued .shut{animation-name:blinkshutq}@keyframes blinkshutq{0%{opacity:0}94%{opacity:1}98%,100%{opacity:0}}
  @keyframes bob{0%{transform:translateY(0)}50%{transform:translateY(-.5px)}}
  @keyframes b1{0%{opacity:1}30%,100%{opacity:0}}@keyframes b2{0%{opacity:0}30%{opacity:1}65%,100%{opacity:0}}@keyframes b3{0%{opacity:0}65%{opacity:1}92%,100%{opacity:0}}
  @keyframes p1{0%{opacity:1}55%{opacity:0}80%{opacity:1}}@keyframes p2{0%{opacity:0}30%{opacity:1}80%,100%{opacity:0}}
  .cW{fill:var(--kW)}.cL{fill:var(--kL)}.cB{fill:var(--kB)}.cD{fill:var(--kD)}.cE{fill:var(--kE)}

  /* hearth's own parts, one look for both portals, the one the owner's demo opens with (21 Dec 2026: "make the agents look like the demo"):
     cards are graphite's .card with a thin outline, the words on the lines the flow charts' (employee/flowtree.css). Each agent has a
     colour of its own and keeps it; the other colours are a meaning: green done, yellow needs a look, red didn't finish. --agc-chip: the
     fill of a chip or an icon's tile on a card (css/agentcard.css); the chat page makes --raise the card's own colour. */
  :host{${COLOURS}--a-r-card:12px;font:400 14px/20px -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,"Helvetica Neue",sans-serif;letter-spacing:0}
  :host .panel{padding:6px;border:1px solid var(--a-edge);border-radius:16px}
  :host .base{stroke-width:1.5}:host .beam{stroke-width:1.75}
  :host .in{border:1px solid var(--a-edge);border-radius:var(--a-r-card);transition:background .3s,border-color .3s}
  :host .running .in{border-color:var(--a-edge-2)}
  :host :is(.limit,.asked) .in{border-color:var(--a-yellow)}:host .failed .in{border-color:var(--a-red)}
  :host .waves{inset:-1px}
  :host .ic{left:10px;top:11px;width:24px;height:24px}:host .ic.tile{box-shadow:none;color:var(--a-body);border-radius:7px}:host .ic.tile svg{width:14px;height:14px}
  :host .spr{left:1px;bottom:1px;width:22px;height:auto}
  :host .nt{left:42px;right:10px;top:9px}:host .nm{height:auto;margin-bottom:1px;font-size:13px;font-weight:600;line-height:16px;white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2}:host .sb{font-size:11px;line-height:15px}
  :host .row{left:10px;right:8px;bottom:8px;gap:6px;height:auto;min-height:20px}
  :host .tx{font-size:12px;line-height:16px}:host .start .tx{white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2}
  :host :is(.running.busy,.busy.plain) .tx{-webkit-mask-image:none;mask-image:none;color:var(--a-tx);animation:now 1.6s ease-in-out infinite}
  .av{flex:none;width:20px;height:20px;border-radius:6px;display:grid;place-items:center;background:var(--a-raise);color:var(--a-tx);font-size:10px;font-weight:600}
  :host .pill{height:20px;gap:5px;padding:0 8px 0 6px;font-size:11px;font-weight:600;border-radius:999px}:host .pill svg{width:11px;height:11px}:host .pill.ended{padding-left:8px}
  :host .pill.running>span{-webkit-mask-image:none;mask-image:none;animation:none}
  :host .pill .fillc{fill:none}:host .pill .tick{stroke-width:1.75}
  :host .lb{height:18px;line-height:18px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:600;background:var(--a-bg)}
  :host .lb.warn{box-shadow:0 0 0 1px var(--a-yellow)}:host .lb.bad{box-shadow:0 0 0 1px var(--a-red)}
  :host .spark{width:9px;height:9px;margin:-4.5px}
  :host .wave{filter:blur(10px)}
  :host .spr{--k:var(--a-who-1);--kW:color-mix(in srgb,var(--k) 38%,white)!important;--kL:color-mix(in srgb,var(--k) 68%,white)!important;--kB:var(--k)!important;--kD:color-mix(in srgb,var(--k) 84%,black)!important;--kE:color-mix(in srgb,var(--k) 68%,black)!important}
  :host .spr[data-ink=blue]{--k:var(--a-who-2)}:host .spr[data-ink=orange]{--k:var(--a-who-3)}:host .spr:is([data-ink=pink],[data-ink=green]){--k:var(--a-who-4)}
  :host .plus{fill:var(--a-green)}
  .card.can{cursor:pointer}.card.can:focus-visible{outline:2px solid var(--a-tx);outline-offset:2px;border-radius:var(--a-r-card,18px)}
  .card.can:hover .in{background:color-mix(in srgb,var(--a-raise) 45%,var(--a-card))}
  :host .card.picked .in{background:linear-gradient(var(--a-raise),var(--a-raise)),var(--a-card);border-color:var(--a-dot)!important}
  :host([still]) .done .plus{animation:none}
  @keyframes now{50%{opacity:.55}}
  @media (prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}}
  `;

  const STILL = matchMedia('(prefers-reduced-motion: reduce)');
  const OUT = 'cubic-bezier(.22,.7,.3,1)';

  class AgentRun extends HTMLElement {
    static observedAttributes = ['layout'];
    // press: a sub-agent's card can be pressed (its id comes out in an 'agent-pick' event); still: a run that is over is drawn as it ended,
    // with nothing acted out (a chat opened again).
    get canPress() { return this.hasAttribute('press'); }
    mark(id) { this.marked = id ?? null; for (const [k, o] of this.nodes) if (o.pick != null) { const on = String(o.pick) === String(this.marked); o.el.classList.toggle('picked', on); o.el.setAttribute('aria-expanded', on); } }
    icon(k) { return own(ICONS, k); }
    // a line and its wave are one colour, and that colour is a meaning
    tone(t) { const c = { good: 'var(--a-green)', bad: 'var(--a-red)', warn: 'var(--a-yellow)' }[t] ?? 'var(--a-tx)'; return [c, c, c, c, c]; }
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}</style><section class="panel" part="panel"><div class="fit"><div class="stage"></div></div></section>`;
      const q = (s) => this.shadowRoot.querySelector(s);
      this.el = { panel: q('.panel'), fit: q('.fit'), stage: q('.stage') };
      this.nodes = new Map(); this.edges = new Map(); this.q = []; this.now = 0; this.raf = 0; this.width = 0; this.seq = 0; this.depth = new Map();
      // on the next frame: a new height set while the browser is still measuring makes it complain
      this.ro = new ResizeObserver(() => { cancelAnimationFrame(this.sized); this.sized = requestAnimationFrame(() => { const w = this.el.fit.clientWidth; if (w && w !== this.width) this.layout(); }); });
    }
    connectedCallback() { this.ro.observe(this.el.fit); document.addEventListener('visibilitychange', this.seen); if (this.q.length) this.wake(); }
    disconnectedCallback() { this.ro.disconnect(); document.removeEventListener('visibilitychange', this.seen); cancelAnimationFrame(this.raf); this.raf = 0; }
    attributeChangedCallback(name, was, is) { if (was !== is) this.layout(); }

    // ---- time: one clock for everything that comes later. What a run still had to show while the page is not looked at
    // is shown at once, so nothing old plays over what came in meanwhile.
    tick = (t) => {
      this.raf = 0; const dt = t - (this.last ?? t); this.last = t; this.now += dt / 1000;
      try {
        this.q.sort((a, b) => a.at - b.at);
        while (this.q.length && this.q[0].at <= this.now) this.q.shift().fn();
      } finally { if (this.q.length && this.isConnected) this.raf = requestAnimationFrame(this.tick); }
    };
    wake() { if (!this.raf && this.isConnected) { this.last = undefined; this.raf = requestAnimationFrame(this.tick); } }
    seen = () => {
      if (!document.hidden) { if (this.q.length) this.wake(); return; }
      const due = this.q.sort((a, b) => a.at - b.at); this.q = []; for (const x of due) x.fn();
    };
    later(s, fn) { if (document.hidden || STILL.matches || s <= 0 || !this.isConnected) return fn(); const gen = this.gen; this.q.push({ at: this.now + s, fn: () => { if (gen === this.gen) fn(); } }); this.wake(); }
    // words that come with the light: dropped when something newer has been shown on that card meanwhile
    after(s, id, patch) { const o = this.nodes.get(id); if (!o || !patch) return; const v = ++this.seq; this.later(s, () => { if (v < (o.got ?? 0)) return; o.got = v; this.apply(o, patch); }); }
    move(el, frames, o) { return STILL.matches || document.hidden || !el ? null : el.animate(frames, { easing: OUT, fill: 'none', ...o }); }
    // ---- a run is put on the stage
    load(run, { intro = false } = {}) {
      this.gen = (this.gen ?? 0) + 1; this.q = []; this.now = 0; this.live = null; this.depth = new Map();
      this.nodes.clear(); this.edges.clear();
      this.el.stage.innerHTML = ''; this.svg = svgEl('svg', { class: 'lines', 'aria-hidden': 'true' }); this.defs = svgEl('defs', {}); this.svg.append(this.defs);
      this.el.stage.append(this.svg);
      this.el.panel.setAttribute('aria-label', run.title || 'Sub-agents');
      for (const n of run.nodes ?? []) this.addNode(n);
      for (const [a, b] of run.edges ?? []) this.addEdge(a, b);
      this.layout();
      if (intro) this.enter();
    }
    addNode(n) {
      const st = { state: 'plain', ...n }, el = document.createElement('div'), ink = INKS.includes(n.ink) ? n.ink : 'blue';
      el.innerHTML = `<div class="in"><div class="waves"></div>`
        + (n.shape ? `<div class="ic">${sprite(n.shape, ink)}</div>` : `<div class="ic tile">${this.icon(n.icon) ?? this.icon('chat')}</div>`)
        + `<div class="nt"><div class="nm" title="${esc(n.name)}">${esc(n.name)}</div><div class="sb" title="${esc(n.sub)}">${esc(n.sub)}</div></div>`
        + `<div class="row">${n.avatar ? `<span class="av" aria-hidden="true">${esc(n.avatar)}</span>` : ''}<span class="tw"><span class="tx"></span></span><span class="pillbox"></span></div></div>`;
      const q = (s) => el.querySelector(s);
      const o = { id: n.id, icon: n.icon, st: {}, el, tx: q('.tx'), pill: q('.pillbox'), waves: q('.waves'), start: Boolean(n.start) };
      if (this.canPress && n.pick != null) { // its steps are read outside this card (common/agentcard.jsx)
        o.pick = n.pick; el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-expanded', 'false'); el.setAttribute('aria-label', `${n.name}: its steps and what it found`);
        const go = () => this.dispatchEvent(new CustomEvent('agent-pick', { detail: n.pick }));
        el.addEventListener('click', go); el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      }
      this.nodes.set(n.id, o); this.el.stage.append(el); this.set(n.id, st, true);
      return o;
    }
    addEdge(a, b) {
      const key = `${a}>${b}`, id = `g${Math.random().toString(36).slice(2, 9)}`, grad = svgEl('linearGradient', { id, gradientUnits: 'userSpaceOnUse' }), s1 = svgEl('stop', { offset: 0 }), s2 = svgEl('stop', { offset: 1 });
      grad.append(s1, s2); this.defs.append(grad);
      const path = (cls, more = {}) => svgEl('path', { class: cls, pathLength: 1, ...more });
      const e = { a, b, grad, s1, s2, base: path('base'), beam: path('beam', { stroke: `url(#${id})`, 'stroke-dasharray': '1 1' }), d1: svgEl('circle', { r: 2.6 }), d2: svgEl('circle', { r: 2.6 }), lb: document.createElement('div'), label: null };
      e.lb.className = 'lb'; e.lb.innerHTML = '<span></span>';
      this.svg.append(e.base, e.beam, e.d1, e.d2); this.el.stage.append(e.lb);
      this.edges.set(key, e); return e;
    }

    // ---- where everything goes: a tree when there is room for it; when only its last row is too wide, that row in rows;
    // else a stack. Each card hangs from the first line that reaches it, so a second line or a circle cannot upset it.
    layout(glide = false) {
      const W = this.el.fit.clientWidth; if (!W || !this.nodes.size) return;
      this.width = W;
      const ids = [...this.nodes.keys()], up = new Map(), kids = new Map(ids.map((id) => [id, []])), above = (a, b) => { for (let x = a; x !== undefined; x = up.get(x)) if (x === b) return true; return false; };
      for (const e of this.edges.values()) if (kids.has(e.a) && kids.has(e.b) && !up.has(e.b) && !above(e.a, e.b)) { up.set(e.b, e.a); kids.get(e.a).push(e.b); }
      const roots = ids.filter((id) => !up.has(id)), wOf = (id) => (this.nodes.get(id).start ? START_W : CARD.w), leaf = (id) => !kids.get(id).length;
      const leaves = ids.filter(leaf).length, gx = leaves > 2 ? GAP_X_MANY : GAP_X, want = this.getAttribute('layout'), span = new Map();
      let cols = 0, lane = false; const many = (id) => kids.get(id).length > 1 && kids.get(id).every(leaf), across = (id) => (lane && up.has(id) && kids.get(up.get(id)).length > 1 && many(id) ? 1 : cols), folds = (id) => many(id) && across(id) > 0 && kids.get(id).length > across(id), gridW = (id) => across(id) * CARD.w + (across(id) - 1) * gx;
      const measure = (id) => { const k = kids.get(id), w = Math.max(wOf(id), folds(id) ? gridW(id) + (across(id) === 1 ? 0 : STACK.rail * 2) : k.reduce((n, c) => n + measure(c), 0) + Math.max(0, k.length - 1) * gx); if (folds(id)) for (const c of k) span.set(c, wOf(c)); span.set(id, w); return w; };
      const total = () => roots.reduce((n, x) => n + measure(x), 0) + (roots.length - 1) * gx;
      let treeW = total(), stack = want === 'stack'; if (!stack && want !== 'tree' && W < (treeW + 32) * FIT) { lane = true; const w = total(); if (w < treeW) treeW = w; else { lane = false; total(); } }
      if (!stack && want !== 'tree' && W < (treeW + 32) * FIT) { stack = true; lane = false; for (cols = Math.min(6, Math.floor(W / FIT / (CARD.w + gx)) + 1); cols > 1; cols--) if (((treeW = total()) + 24) * FIT <= W) { stack = false; break; } if (stack) cols = 0; }
      // How tall: 72 when its words fit on their lines, 88 when a name takes two. The sub-agents are all one height; the message and the main chat have their own.
      const stackX = STACK.side + (leaves > 1 ? STACK.rail - 6 : 0), wraps = (o, sel, line) => (o.el.querySelector(sel)?.offsetHeight ?? 0) > line * 1.5;
      for (const [id, o] of this.nodes) o.el.style.width = `${stack ? W - stackX - STACK.side : wOf(id)}px`;
      const two = [...this.nodes.values()].filter((o) => wraps(o, '.nm', 16)), high = two.some((o) => !o.start && o.id !== 'lead') ? CARD.tall : CARD.h;
      const hOf = (id) => { const o = this.nodes.get(id); return !o.start && id !== 'lead' ? high : two.includes(o) || (o.start && wraps(o, '.tx', 16)) ? CARD.tall : CARD.h; };
      const pos = new Map(), order = [], hang = new Map(); let H = 0, NW = W, scale = 1;
      if (stack) {
        let y = STACK.top; const x = stackX, w = W - x - STACK.side;
        const walk = (id) => { pos.set(id, { x, y, w }); order.push(id); y += hOf(id) + STACK.gap; for (const c of kids.get(id)) walk(c); };
        roots.forEach(walk); H = y - STACK.gap + STACK.bottom;
      } else {
        const side = Math.min(PAD.x, Math.max(12, (W - treeW) / 2)); NW = Math.max(W, treeW + side * 2);
        const put = (id, x, y, w) => { pos.set(id, { x, y, w }); order.push(id); H = Math.max(H, y + hOf(id) + PAD.bottom); };
        const place = (id, x0, y) => {
          const w = wOf(id), sp = span.get(id), k = kids.get(id); put(id, x0 + (sp - w) / 2, y, w);
          if (folds(id)) { const n = across(id), gl = x0 + (sp - gridW(id)) / 2; k.forEach((c, i) => { const row = Math.floor(i / n); put(c, gl + (i % n) * (CARD.w + gx), y + hOf(id) + GAP_Y + row * (high + GAP_Y), CARD.w); hang.set(c, { row, rail: gl - (n === 1 ? 12 : 14) }); }); return; }
          let x = x0 + (sp - (k.reduce((n, c) => n + span.get(c), 0) + Math.max(0, k.length - 1) * gx)) / 2; for (const c of k) { place(c, x, y + hOf(id) + GAP_Y); x += span.get(c) + gx; }
        };
        let x = (NW - treeW) / 2; for (const t of roots) { place(t, x, PAD.top); x += span.get(t) + gx; }
        scale = W / NW;
      }
      Object.assign(this.el.stage.style, { width: `${NW}px`, height: `${H}px`, transform: scale === 1 ? '' : `scale(${scale})` }); this.el.fit.style.height = `${Math.round(H * scale)}px`;
      this.svg.setAttribute('width', NW); this.svg.setAttribute('height', H);
      for (const [id, p] of pos) {
        const o = this.nodes.get(id), was = o.pos; o.pos = p; Object.assign(o.el.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${hOf(id)}px` });
        if (glide && was && (was.x !== p.x || was.y !== p.y)) this.move(o.el, [{ transform: `translate(${was.x - p.x}px, ${was.y - p.y}px)` }, { transform: 'none' }], { duration: 360 });
      }
      // a line through these points, its corners rounded
      const line = (pts, r) => { const n = pts.length - 1, far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); let d = `M${pts[0]}`, len = 0; for (let i = 1; i <= n; i++) { const a = pts[i - 1], p = pts[i], q = pts[i + 1], la = far(a, p); len += la; if (!q) { d += `L${p}`; break; } const lb = far(p, q), k = Math.min(r, i === 1 ? la : la / 2, i === n - 1 ? lb : lb / 2), at = (t, l) => [p[0] + (t[0] - p[0]) / l * k, p[1] + (t[1] - p[1]) / l * k]; d += la && lb ? `L${at(a, la)}Q${p} ${at(q, lb)}` : `L${p}`; } return [d, len]; };
      for (const e of this.edges.values()) {
        const a = pos.get(e.a), b = pos.get(e.b), shown = Boolean(a && b) && (up.get(e.b) === e.a || b.y > a.y); for (const x of [e.base, e.d1, e.d2, e.lb]) x.style.display = shown ? '' : 'none';
        if (!shown) { e.p1 = null; continue; }
        let pts, l, side = false; const g = hang.get(e.b), mid = a.x + a.w / 2, to = b.x + b.w / 2, foot = a.y + hOf(e.a);
        if (stack && order.indexOf(e.b) !== order.indexOf(e.a) + 1) { const rail = a.x - STACK.rail / 2 - 1, y1 = foot - 27, y2 = b.y + 26; pts = [[a.x, y1], [rail, y1], [rail, y2], [b.x, y2]]; l = [rail - 7, b.y - STACK.gap / 2]; side = true; }
        else if (g?.row) { const y1 = foot + GAP_Y / 2, y2 = b.y - GAP_Y / 2; pts = [[mid, foot], [mid, y1], [g.rail, y1], [g.rail, y2], [to, y2], [to, b.y]]; l = [to, y2]; }
        else { const my = (foot + b.y) / 2; pts = Math.abs(to - mid) < 1 ? [[mid, foot], [mid, b.y]] : [[mid, foot], [mid, my], [to, my], [to, b.y]]; l = [!stack && kids.get(e.a).length > 2 ? to : (mid + to) / 2, my]; } // three or more: each name over its own card
        const [d, len] = line(pts, side ? 10 : 15), p1 = pts[0], p2 = pts.at(-1); e.len = len; e.p1 = p1; e.p2 = p2;
        for (const x of [e.base, e.beam]) x.setAttribute('d', d);
        for (const [c, p] of [[e.d1, p1], [e.d2, p2]]) { c.setAttribute('cx', p[0]); c.setAttribute('cy', p[1]); }
        for (const [k, v] of Object.entries({ x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] })) e.grad.setAttribute(k, v);
        e.lb.classList.toggle('side', side); Object.assign(e.lb.style, { left: `${l[0]}px`, top: `${l[1]}px`, maxWidth: stack ? `${W - 60}px` : '' });
      }
      if (glide) for (const x of [this.svg, ...[...this.edges.values()].map((e) => e.lb)]) this.move(x, [{ opacity: 0 }, { opacity: 0, offset: .4 }, {}], { duration: 420, easing: 'linear' });
      this.depth = new Map(); const dep = (id, d) => { this.depth.set(id, d); for (const c of kids.get(id)) dep(c, d + 1); }; for (const t of roots) dep(t, 0);
    }
    // the cards come in from the top down, then the lines are drawn
    enter() {
      for (const [id, o] of this.nodes) this.move(o.el, [{ opacity: 0, filter: 'blur(9px)', transform: 'translateY(9px) scale(.985)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 520, delay: 60 + (this.depth.get(id) ?? 0) * 95, fill: 'backwards' });
      for (const e of this.edges.values()) {
        const delay = 640 + (this.depth.get(e.a) ?? 0) * 110; e.base.setAttribute('stroke-dasharray', '1 1');
        const an = this.move(e.base, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 420, delay, fill: 'backwards' }); if (an) an.onfinish = () => e.base.removeAttribute('stroke-dasharray'); else e.base.removeAttribute('stroke-dasharray');
        this.move(e.d1, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay, fill: 'backwards' }); this.move(e.d2, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: delay + 360, fill: 'backwards' });
      }
    }

    // ---- what changes
    swap(el, text, now) {
      text = String(text ?? ''); if (el.dataset.t === text) return; el.dataset.t = text; el.title = text;
      if (now || STILL.matches || document.hidden || !el.textContent) { el.textContent = text; if (!now) this.move(el, [{ opacity: 0, filter: 'blur(5px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 300 }); return; }
      const out = el.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(5px)' }], { duration: 130, easing: 'ease-in', fill: 'forwards' });
      out.onfinish = () => { el.textContent = el.dataset.t; out.cancel(); this.move(el, [{ opacity: 0, filter: 'blur(5px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 300 }); };
    }
    pillTo(box, state, now, word) {
      const p = own(H_PILLS, state), k = p ? `${state}|${word ?? ''}` : ''; if (box.dataset.s === k) return; const had = box.dataset.s; box.dataset.s = k;
      box.innerHTML = p ? `<span class="pill ${state}">${p[1]}<span>${esc(word ?? p[0])}</span></span>` : '';
      if (!now && had !== undefined) this.move(box.firstChild, [{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 320 });
    }
    set(id, patch, now = false) { const o = this.nodes.get(id); if (!o || !patch) return; o.got = ++this.seq; this.apply(o, patch, now); }
    apply(o, patch, now = false) {
      const was = o.st.state; Object.assign(o.st, patch); const s = o.st;
      o.el.className = `card${o.pick != null ? ' can' : ''}${o.pick != null && String(o.pick) === String(this.marked) ? ' picked' : ''} ${s.state}${s.busy ? ' busy' : ''}${s.waiting ? ' waiting' : ''}${o.start ? ' start' : ''}`;
      this.swap(o.tx, s.text, now); this.pillTo(o.pill, s.state, now, s.word);
      if (!now && s.state === 'done' && was !== 'done') this.move(o.el.querySelector('.spr'), [{ transform: 'translateY(0)' }, { transform: 'translateY(-8px)' }, { transform: 'translateY(0)' }, { transform: 'translateY(-3px)' }, { transform: 'translateY(0)' }], { duration: 520, easing: 'ease-out' });
    }
    label(a, b, { label, tone } = {}) {
      const e = this.edges.get(`${a}>${b}`); if (!e || label == null) return; const cls = ['good', 'bad', 'warn'].includes(tone) ? tone : '';
      if (e.label === label && e.tone === cls) return; const had = e.label; e.label = label; e.tone = cls;
      const put = () => { e.lb.className = `lb on ${cls}${e.lb.classList.contains('side') ? ' side' : ''}`; e.lb.firstChild.textContent = label; e.lb.title = label; this.move(e.lb, [{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 260 }); };
      if (had == null) return put();
      const an = this.move(e.lb, [{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(4px)' }], { duration: 130, easing: 'ease-in' }); if (an) an.onfinish = put; else put();
    }
    pace(e) { return Math.max(420, Math.min(780, 330 + e.len * 1.6)); } // how long the light takes, in ms
    // the light that runs down (or, back, up) a line
    beam(e, tone, back) {
      const c = this.tone(tone), ms = this.pace(e);
      e.s1.style.stopColor = c[2]; e.s2.style.stopColor = c[3];
      e.beam.getAnimations?.().forEach((a) => a.cancel());
      this.move(e.beam, [{ strokeDashoffset: back ? -1 : 1 }, { strokeDashoffset: 0 }], { duration: ms, easing: 'cubic-bezier(.4,.1,.4,1)', fill: 'forwards' });
      this.move(e.beam, [{ opacity: 0 }, { opacity: 1, offset: .06 }, { opacity: 1, offset: .55 }, { opacity: 0 }], { duration: ms + 700, easing: 'linear' });
      return ms / 1000;
    }
    spark(pt, tone) {
      const s = document.createElement('div'), c = this.tone(tone)[4]; s.className = 'spark'; Object.assign(s.style, { left: `${pt[0]}px`, top: `${pt[1]}px`, background: c });
      this.el.stage.append(s); const top = getComputedStyle(this).getPropertyValue('--a-spark') || '.8';
      const an = this.move(s, [{ opacity: 0, transform: 'scale(.35)' }, { opacity: top, transform: 'scale(1)', offset: .35 }, { opacity: 0, transform: 'scale(1.25)' }], { duration: 620 }); if (an) an.onfinish = () => s.remove(); else s.remove();
    }
    // the colour that floods a card from where the work came in: a front, what follows it, then clear again
    flood(o, pt, tone) {
      if (STILL.matches || document.hidden || !o?.pos) return; const c = this.tone(tone), a = ['good', 'bad', 'warn'].includes(tone) ? .3 : .13, x = pt[0] - o.pos.x, y = pt[1] - o.pos.y, side = x < 4;
      const mix = (k, m) => `color-mix(in srgb, ${k} ${Math.round(m * 100)}%, transparent)`;
      const at = side ? [[.1, .5], [.24, .62], [.62, .9], [.95, 1.1]] : [[.42, .07], [.5, .2], [.68, .54], [.86, .95]];
      const add = (dx, rot, ring, top, delay, ms) => {
        const w = document.createElement('div'); w.className = 'wave'; Object.assign(w.style, { left: `${x + dx}px`, top: `${y}px`, background: ring }); o.waves.append(w);
        const f = (i, opacity, offset) => ({ opacity, offset, transform: `rotate(${side ? 0 : rot}deg) scale(${at[i][0]}, ${at[i][1]})` });
        this.move(w, [f(0, 0, 0), f(1, top, .16), f(2, top, .52), f(3, 0, 1)], { duration: ms, delay, easing: 'linear', fill: 'both' }).onfinish = () => w.remove();
      };
      add(0, 0, `radial-gradient(closest-side, ${mix(c[1], a * .08)} 0, ${mix(c[1], a * .34)} 32%, ${mix(c[1], a * .66)} 52%, ${mix(c[0], a * .86)} 71%, ${mix(c[0], a * .4)} 86%, transparent 100%)`, 1, 0, 900);
    }
    // work comes in to a card with no line before it (or a card's own news): a spark, the flood, then its words change
    arrive(id, { tone = 'blue', patch, at = 'top' } = {}) {
      const o = this.nodes.get(id); if (!o?.pos) { if (patch) this.set(id, patch); return; } const pt = [o.pos.x + o.pos.w / 2, o.pos.y + (at === 'top' ? 0 : CARD.h)];
      this.spark(pt, tone); this.later(.28, () => this.flood(o, pt, tone)); this.after(.62, id, patch);
    }
    // work passes along a line: its name on the line, the light, a spark where it lands, the flood, then the words change
    send(a, b, { label, tone = 'blue', flood, back = false, patch } = {}) {
      const e = this.edges.get(`${a}>${b}`), to = back ? a : b; if (!e?.p1) { if (patch) this.set(to, patch); return; }
      const wait = e.label != null && e.label !== label ? .12 : 0; this.label(a, b, { label, tone });
      const s = wait + this.pace(e) / 1000 + .42; this.after(s, to, patch);
      this.later(wait, () => { const s = this.beam(e, tone, back), pt = back ? e.p1 : e.p2, f = flood ?? tone; this.later(s * .86, () => this.spark(pt, tone)); this.later(s + .08, () => this.flood(this.nodes.get(to), pt, f)); });
    }

    // ---- a live one. Call it with how things stand, again after every change. The first call draws that and acts nothing out;
    // after it only what is new moves. A new id starts a new run.
    //   { id, title, sub, icon, state, time, extra, since, until, ask: { name, sub, text, label }, lead: { name, sub, state, text, waiting, busy },
    //     helpers: [{ id, under, name, kind, sub, task, last, steps, waiting, done, reason, time, secs, asked, said }] }
    // reason, once done: done, answered · limit · interrupted, stopped, cancelled, declined · anything else: it didn't finish.
    sync(s = {}) {
      const hs = (s.helpers ?? []).filter((h) => h && h.id != null), fresh = !this.live || this.live.id !== s.id, LOOKS = [['round', 'blue'], ['loaf', 'orange'], ['flame', 'pink'], ['round', 'green']];
      if (fresh) {
        this.load({ title: s.title, nodes: [...(s.ask === null ? [] : [{ id: 'ask', start: true, icon: 'chat', name: s.ask?.name ?? 'Your message', sub: s.ask?.sub, avatar: s.ask?.avatar, text: s.ask?.text }]), { id: 'lead', shape: 'flame', ink: 'purple', name: s.lead?.name ?? 'Chat', sub: s.lead?.sub, state: 'queued' }], edges: s.ask === null ? [] : [['ask', 'lead']] });
        this.live = { id: s.id, seen: new Map(), made: 0, lead: null };
      } else {
        this.el.panel.setAttribute('aria-label', s.title || 'Sub-agents');
      }
      const M = this.live, clock = performance.now() / 1000, key = (h) => `h:${h.id}`, listed = new Set(hs.map((h) => String(h.id))), over = (h) => (h.under != null && h.under !== h.id && listed.has(String(h.under)) ? `h:${h.under}` : 'lead'), steps = (n) => (n ? `${n} step${n === 1 ? '' : 's'}` : '');
      const endOf = (h) => {
        const why = h.reason ?? (h.error ? 'error' : 'done'), ok = why === 'done' || why === 'answered', lim = why === 'limit', ask = why === 'asked', cut = ['interrupted', 'stopped', 'cancelled', 'canceled', 'declined'].includes(why), took = h.time ?? '', n = h.steps ? ` · ${steps(h.steps)}` : '';
        return { tone: ok ? 'good' : lim || ask ? 'warn' : cut ? 'blue' : 'bad', said: h.said ?? (ok ? 'Report sent' : lim ? 'Report so far' : ask ? 'Asked back' : cut ? 'Stopped' : "Didn't finish"), patch: { state: ok ? 'done' : lim ? 'limit' : ask ? 'asked' : cut ? 'stopped' : 'failed', word: h.word, busy: false, text: !took ? '' : !ok ? `After ${took}` : `${took}${n}`.length > 17 ? took : `${took}${n}` } };
      };
      const working = (h) => (h.waiting ? { state: 'queued', busy: false, text: h.last || 'Waiting for its turn' } : { state: 'running', busy: true, text: h.last || 'Starting' });
      const finish = (h) => { const e = endOf(h), id = key(h); this.arrive(id, { tone: e.tone, at: 'bottom', patch: e.patch }); this.later(.75, () => this.send(over(h), id, { back: true, label: e.said, tone: e.tone })); };
      // the main chat: its newest words, at most every 1.1 s, so they can be read; its end at once
      const { name: _n, sub: _s, ...lead } = s.lead ?? {}, words = JSON.stringify(lead);
      if (M.lead !== words) {
        const from = M.leadState; M.lead = words; M.leadState = lead.state; M.leadNext = lead;
        if (fresh) { this.set('lead', lead, true); if (lead.state && lead.state !== 'queued') this.label('ask', 'lead', { label: s.ask?.label ?? 'Request' }); }
        else if (from === 'queued' && lead.state === 'running') this.send('ask', 'lead', { label: s.ask?.label ?? 'Request', tone: 'warm', flood: 'lilac', patch: lead });
        else if (lead.state !== 'running' || !M.leadWait) { const last = lead.state !== 'running'; if (!last) M.leadWait = true; this.later(last ? .2 : 1.1, () => { if (!last) M.leadWait = false; this.set('lead', M.leadNext); }); }
      }
      // a new helper gets a card of its own
      const up = [], born = hs.filter((h) => !this.nodes.has(key(h)));
      for (const h of born) { if (this.nodes.has(key(h))) continue; const [shape, ink] = LOOKS[M.made++ % LOOKS.length], o = this.addNode({ id: key(h), pick: h.id, shape, ink, name: h.name ?? h.kind ?? 'Sub-agent', sub: h.sub ?? h.task ?? h.model, state: 'queued', text: 'Waiting for work' }); up.push(h); if (!fresh) this.move(o.el, [{ opacity: 0, filter: 'blur(9px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 420 }); }
      for (const h of up) this.addEdge(over(h), key(h));
      if (born.length) this.layout(!fresh);
      const here = new Set();
      for (const h of hs) {
        const id = key(h), w = M.seen.get(id), o = this.nodes.get(id); if (here.has(id)) continue; here.add(id);
        if (!w) {
          M.seen.set(id, { last: h.last, wait: Boolean(h.waiting), at: clock + 1.5 + M.seen.size * .35, ended: Boolean(h.done) });
          if (fresh) { const e = h.done ? endOf(h) : null; this.set(id, e ? e.patch : working(h), true); this.label(over(h), id, e ? { label: e.said, tone: e.tone } : { label: h.asked ?? 'Task sent' }); }
          else { this.send(over(h), id, { label: h.asked ?? 'Task sent', tone: M.seen.size % 2 ? 'blue' : 'pink', patch: working(h) }); if (h.done) this.later(1.7, () => finish(h)); } // over before it was first seen: sent, then its end
        } else if (h.done && (!w.ended || w.gone)) { w.ended = true; w.gone = false; finish(h); }
        else if (!h.done && w.ended) { w.ended = w.gone = false; w.last = h.last; w.wait = Boolean(h.waiting); w.at = clock + 1.5; this.send(over(h), id, { label: h.asked ?? 'Sent back to work', patch: working(h) }); }
        else if (!h.done && w.wait !== Boolean(h.waiting)) { w.wait = Boolean(h.waiting); w.last = h.last; w.at = clock + 1.1; this.set(id, working(h)); } // its turn came, or it is back in line
        else if (!h.done && o.st.state === 'running') {
          if (h.last !== w.last && clock > w.at) { w.at = clock + 1.1; w.last = h.last; this.set(id, { text: h.last || 'Working' }); } // a step's words stay at least 1.1 s, so they can be read
        }
      }
      // no longer in the list, with no word of how it ended: it is not working any more, and nothing more is claimed
      for (const [id, w] of M.seen) if (!here.has(id) && !w.ended) { w.ended = w.gone = true; this.set(id, { state: 'ended', busy: false }); }
      if (fresh && !this.hasAttribute('still')) this.enter();
    }
  }
  customElements.define('agent-run', AgentRun);
  window.AgentRun = AgentRun;
})();
