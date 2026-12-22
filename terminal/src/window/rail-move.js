// Moving the rail's pages (21 Dec 2026, the owner: "let me move around the pages"): press a page and move it, and it follows
// the pointer up and down as the tabs do along their strip (ui.html tabDrag*): the others slide aside, let go it glides into
// its place, esc puts it back, and a press that does not move stays a click. A page can go under any heading. Right click:
// one up, one down, or every page back. The order is the window server's to keep (/places/rail, settings.json railOrder), so it
// holds in every window and after a restart. places.js draws the rail and calls start(); the Code tools are the workbench's
// buttons, drawn again whenever git or a pane changes, so their places are rules in a style of ours, never set on them.
window.RailMove = (() => {
  const PICK = 4, GAP = 1;
  // The workbench's tools by the name each button carries (workbench.js renderAct data-name), in their usual order.
  const CODE = ['Files', 'Find in files', 'Source control', 'Tests', 'Run and debug', 'Problems', 'Terminal'];
  const usualOf = (list) => list.flatMap((r) => (r.sec ? ['#' + r.key] : r.codeat ? CODE.map((n) => 'code:' + n) : [r.id || r.act || r.run]));
  // The order to show: the kept one without what the app no longer has; a page it does not know yet (a new one) after the
  // page it usually follows; a heading always first, so every page is under one.
  function orderOf(kept, usual) {
    const out = [...new Set(Array.isArray(kept) ? kept : [])].filter((k) => usual.includes(k));
    usual.forEach((k, i) => { if (!out.includes(k)) out.splice(i ? out.indexOf(usual[i - 1]) + 1 : 0, 0, k); });
    const h = out.findIndex((k) => k[0] === '#');
    if (h > 0) out.unshift(...out.splice(h, 1));
    return out;
  }
  let rail = null, usual = [], order = [], save = () => {}, unfold = () => {}, drag = null, menu = null, dropped = 0;
  const css = document.createElement('style');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const elOf = (k) => rail.querySelector(k[0] === '#' ? '[data-shut="' + k.slice(1) + '"]' : k.startsWith('code:') ? '.wbx-act button[data-name="' + k.slice(5) + '"]' : ':scope > [data-place="' + k + '"], :scope > [data-act="' + k + '"], :scope > [data-run="' + k + '"]');
  const keyOf = (el) => (el.closest('.wbx-act') ? 'code:' + el.dataset.name : el.dataset.place || el.dataset.act || el.dataset.run);
  const rowAt = (t) => { const el = t.closest?.('#rail > .it, #rail > .wbx-act button'); return el && order.includes(keyOf(el)) ? el : null; };
  const same = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);

  function show() {
    let sec = null, rules = '', code = false;
    const grow = rail.querySelector('.grow');
    order.forEach((k, i) => {
      if (k[0] === '#') sec = k.slice(1);
      if (k.startsWith('code:')) {
        const b = ' > .wbx-act button[data-name="' + k.slice(5) + '"]';
        rules += '.rail' + b + '{order:' + (i + 1) + '}.rail.shut-' + sec + ':not(.slim)' + b + '{display:none}\n';
        if (!code) { code = true; rail.insertBefore(rail.querySelector('.codeat'), grow); window.placeAct?.(); }
        return;
      }
      const el = elOf(k);
      if (!el) return;
      el.style.order = i + 1;
      if (k[0] !== '#') el.dataset.sec = sec;
      rail.insertBefore(el, grow); // the tab key's order too
    });
    css.textContent = rules + '.rail > .grow{order:900}.rail > .rend{order:901}';
  }
  function set(next, keep = true) {
    if (same(next, order)) return;
    order = next;
    show();
    if (keep) save(same(order, usual) ? null : order);
  }
  // `k` right under `above` (a page or a heading); a folded section it lands in opens, so it is not lost from sight
  function put(k, above) {
    const next = order.filter((x) => x !== k), at = next.indexOf(above) + 1;
    next.splice(at, 0, k);
    unfold(next.slice(0, at).findLast((x) => x[0] === '#').slice(1));
    set(next);
  }

  // ---- the drag ------------------------------------------------------------------------------------------------------
  const seen = () => order.filter((k) => elOf(k)?.getClientRects().length);
  function begin(d) {
    const s0 = rail.getBoundingClientRect().top - rail.scrollTop;
    const keys = seen(), from = keys.indexOf(d.key);
    if (from < 1) return false;
    const box = keys.map((k) => { const r = elOf(k).getBoundingClientRect(); return { t: r.top - s0, b: r.bottom - s0 }; });
    Object.assign(d, { on: true, keys, box, from, to: from, h: box[from].b - box[from].t + GAP, scroll0: rail.scrollTop, min: box[0].b + GAP - box[from].t, max: box.at(-1).b - box[from].b });
    shut();
    rail.setPointerCapture(d.pid);
    document.documentElement.classList.add('railmove');
    const tick = () => {
      if (drag !== d || d.landing) return;
      const r = rail.getBoundingClientRect(), foot = rail.querySelector('.rend').getBoundingClientRect().top, edge = 24;
      const v = d.py < r.top + edge ? -Math.ceil((r.top + edge - d.py) / 4) : d.py > foot - edge ? Math.ceil((d.py - foot + edge) / 4) : 0, was = rail.scrollTop;
      if (v && rail.scrollHeight > rail.clientHeight) rail.scrollTop += v;
      if (rail.scrollTop !== was || !elOf(d.key)?.classList.contains('lift')) place(d);
      d.raf = requestAnimationFrame(tick);
    };
    d.raf = requestAnimationFrame(tick);
    return true;
  }
  function place(d) {
    const y = Math.max(d.min, Math.min(d.max, d.py - d.y0 + rail.scrollTop - d.scroll0));
    const top = d.box[d.from].t + y, low = d.box[d.from].b + y;
    let to = d.from;
    d.box.forEach((b, i) => { const m = (b.t + b.b) / 2; if (i > d.from && low > m) to++; else if (i && i < d.from && top < m) to--; });
    d.to = to;
    d.keys.forEach((k, i) => {
      const el = elOf(k);
      if (!el) return;
      const by = i === d.from ? y : d.from < i && i <= to ? -d.h : to <= i && i < d.from ? d.h : 0;
      el.style.transform = by ? 'translateY(' + by + 'px)' : '';
      el.classList.toggle('lift', i === d.from);
    });
    const next = after(d), into = next.slice(0, next.indexOf(d.key)).findLast((k) => k[0] === '#');
    for (const k of d.keys) if (k[0] === '#') elOf(k).classList.toggle('into', k === into);
  }
  const after = (d) => { const l = d.keys.filter((k) => k !== d.key); l.splice(d.to, 0, d.key); return l; };
  function end(cancel) {
    const d = drag;
    if (!d) return;
    if (!d.on) { drag = null; return; } // never picked up: a click
    if (d.landing) return;
    d.landing = true;
    cancelAnimationFrame(d.raf);
    dropped = Date.now(); // the click this release makes is no click
    if (cancel) { d.to = d.from; d.keys.forEach((k, i) => { if (i !== d.from) { const el = elOf(k); if (el) el.style.transform = ''; } }); }
    const y = d.to > d.from ? d.box[d.to].b - d.box[d.from].b : d.to < d.from ? d.box[d.to].t - d.box[d.from].t : 0, el = elOf(d.key);
    if (el) { el.classList.add('settle'); el.style.transform = 'translateY(' + y + 'px)'; }
    setTimeout(() => {
      document.documentElement.classList.remove('railmove');
      for (const k of d.keys) { const e = elOf(k); if (e) { e.style.transform = ''; e.classList.remove('lift', 'settle', 'into'); } }
      drag = null;
      if (d.to !== d.from) put(d.key, after(d)[d.to - 1]);
    }, still.matches ? 0 : 190);
  }

  // ---- the right click ------------------------------------------------------------------------------------------------
  function shut() { menu?.remove(); menu = null; }
  function open(e, el) {
    shut();
    const k = keyOf(el), l = seen(), i = l.indexOf(k), name = el.dataset.name || el.querySelector('.tx').textContent;
    const row = (label, off, fn) => { const b = document.createElement('button'); b.className = 'row'; b.textContent = label; b.disabled = off; b.onclick = () => { shut(); fn(); }; return b; };
    menu = document.createElement('div');
    menu.className = 'drop railmenu'; menu.setAttribute('role', 'menu');
    const lbl = document.createElement('div'); lbl.className = 'lbl'; lbl.textContent = name;
    menu.append(lbl, row('Move up', i < 2, () => put(k, l[i - 2])), row('Move down', i === l.length - 1, () => put(k, l[i + 1])), row('Put every page back', same(order, usual), () => set([...usual])));
    document.body.append(menu);
    menu.style.left = Math.min(e.clientX, innerWidth - menu.offsetWidth - 8) + 'px';
    menu.style.top = Math.min(e.clientY, innerHeight - menu.offsetHeight - 8) + 'px';
  }

  function start(o) {
    ({ rail, save, unfold } = o);
    usual = usualOf(o.list);
    order = orderOf(o.kept, usual);
    document.head.append(css);
    show();
    rail.addEventListener('pointerdown', (e) => {
      const el = e.button === 0 && e.pointerType !== 'touch' && !e.metaKey && !e.ctrlKey && !e.shiftKey && !drag && rowAt(e.target);
      if (el) drag = { key: keyOf(el), pid: e.pointerId, y0: e.clientY, py: e.clientY, on: false };
    });
    addEventListener('pointermove', (e) => {
      const d = drag;
      if (!d || e.pointerId !== d.pid || d.landing) return;
      d.py = e.clientY;
      if (!d.on && (Math.abs(d.py - d.y0) < PICK || !begin(d))) return;
      e.preventDefault();
      place(d);
    });
    addEventListener('pointerup', (e) => { if (e.pointerId === drag?.pid) end(false); });
    addEventListener('pointercancel', (e) => { if (e.pointerId === drag?.pid) end(true); });
    addEventListener('blur', () => { end(true); shut(); });
    addEventListener('click', (e) => { if (Date.now() - dropped < 80 && rail.contains(e.target)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) shut(); }, true);
    addEventListener('keydown', (e) => { if (e.key !== 'Escape' || !(menu || drag?.on)) return; e.stopImmediatePropagation(); e.preventDefault(); shut(); end(true); }, true);
    rail.addEventListener('contextmenu', (e) => { const el = rowAt(e.target); if (el) { e.preventDefault(); open(e, el); } });
  }
  // the order another window saved (null: the usual one)
  const take = (kept) => { if (!drag) set(orderOf(kept, usual), false); };
  return { start, take, orderOf, usualOf };
})();
