// Settings as a pop-up over the page (21 Dec 2026, the owner: "make the settings pop up in a window, instead of in the
// chat", then "ensure the settings are in there when i click on the setting page"). Left, /settings' own list with what each
// holds now; right, the picked row's own settings, changed where they stand. The app makes each page (settings-panes.mjs)
// as tabs of plain blocks and this draws them; nothing is written in the chat. bridge-settings.mjs is between the two.
(() => {
  const X = { on: false, name: 'permissions', groups: null, pane: null, of: null, tab: {}, said: null, sure: null, draft: {}, html: '', down: false };
  try { const n = localStorage.getItem('hc-settings-row'); if (n) X.name = n; } catch {}
  const el = () => document.getElementById('setx');
  const rows = () => (X.groups || []).flatMap((g) => g.rows);
  const row = () => rows().find((r) => r.name === X.name) || rows()[0];
  const act = (o) => send({ t: 'act', name: X.name, ...o });
  const sw = (on, id, label, locked) => '<button class="sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + Boolean(on) + '" aria-label="' + esc(label) + '" ' + (locked ? 'disabled' : 'data-setsw="' + esc(id) + '"') + '></button>';
  const btn = (b, cls) => '<button class="' + (cls || 'btn') + (X.sure === b.id && b.sure ? ' sure' : '') + '" ' + (b.place ? 'data-setplace="' + b.place + '"' : b.run ? 'data-setrun="' + b.run + '"' : 'data-setid="' + esc(b.id) + '"' + (b.sure ? ' data-sure="1"' : '')) + '>' + esc(X.sure === b.id && b.sure ? 'Sure?' : b.label) + '</button>';
  const input = (id, f) => '<input data-f="' + esc(id) + '" type="' + (f.secret ? 'password' : 'text') + '" placeholder="' + esc(f.placeholder || '') + '" value="' + esc(f.value || '') + '" aria-label="' + esc(f.label || f.placeholder || '') + '" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">';
  const BLOCK = {
    head: (b) => '<div class="ch">' + esc(b.text) + (b.meta ? '<span>' + esc(b.meta) + '</span>' : '') + '</div>',
    say: (b) => '<p class="say' + (b.dim ? ' dim' : '') + '">' + esc(b.text) + '</p>',
    kv: (b) => '<div class="card">' + b.rows.map(([k, v]) => '<div class="kv"><span>' + esc(k) + '</span><span>' + esc(v) + '</span></div>').join('') + '</div>',
    pre: (b) => '<div class="card"><pre>' + esc(b.text) + '</pre></div>',
    btn: (b) => btn(b),
    pick: (b) => '<div class="card" role="radiogroup">' + b.options.map((o) => '<div class="r pickr" role="radio" aria-checked="' + (o.v === b.value) + '" data-setpick="' + esc(b.id) + '" data-v="' + esc(o.v) + '"><span class="rad' + (o.v === b.value ? ' on' : '') + '"></span><div class="a"><b>' + esc(o.label) + '</b>' + esc(o.note || '') + '</div></div>').join('') + '</div>',
    rows: (b) => '<div class="card">' + b.rows.map((r) => '<div class="r">' + (r.n != null ? '<i>' + r.n + '</i>' : '') + '<div class="a"><b' + (r.mono ? ' class="mono"' : '') + '>' + esc(r.label) + '</b>' + esc(r.what || '') + '</div>'
      + (r.tag ? '<span class="tag' + (r.good ? ' good' : r.bad ? ' bad' : '') + '">' + esc(r.tag) + '</span>' : '') + (r.act || []).map((x) => btn(x, 'lk')).join('') + (r.sw ? sw(r.on, r.sw, r.label, r.locked) : '') + '</div>').join('') + '</div>',
    field: (b) => '<div class="fld" data-field="' + esc(b.id) + '"' + (b.keep ? ' data-keep="1"' : '') + '>' + input(b.id, b) + '<button class="btn" data-setsend="1">' + esc(b.button) + '</button></div>',
    text: (b) => '<div class="txt" data-field="' + esc(b.id) + '"><textarea data-f="' + esc(b.id) + '" spellcheck="false" aria-label="The text"' + (b.max ? ' maxlength="' + b.max + '"' : '') + ' placeholder="' + esc(b.placeholder || '') + '">\n' + esc(b.value) + '</textarea><button class="btn" data-setsend="1">' + esc(b.button) + '</button></div>',
    form: (b) => '<div class="card frm" data-form="' + esc(b.id) + '">' + b.fields.map((f) => '<label class="kv"><span>' + esc(f.label) + '</span>' + (f.options ? '<select data-f="' + esc(b.id + '/' + f.id) + '">' + f.options.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === f.value ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>' : input(b.id + '/' + f.id, f)) + '</label>').join('') + '</div><div class="btns"><button class="btn" data-setform="' + esc(b.id) + '">' + esc(b.button) + '</button>' + (b.more || []).map((m) => m.id === 'hook-test' ? '<button class="btn" data-setform="' + esc(b.id) + '" data-as="' + esc(m.id) + '">' + esc(m.label) + '</button>' : btn(m)).join('') + '</div>',
  };
  const tabs = () => (X.of === X.name && X.pane ? X.pane.tabs : []);
  const tabNow = () => tabs().find((t) => t.id === X.tab[X.name]) || tabs()[0];
  function draw() {
    let box = el();
    if (!X.on) { box?.remove(); X.html = ''; return; }
    if (X.down) return; // a press in progress keeps its button
    if (!box) { box = document.createElement('div'); box.id = 'setx'; document.body.append(box); X.html = ''; }
    const r = row(), t = tabNow(), ts = tabs();
    const list = (X.groups || []).map((g) => '<div class="grp">' + esc(g.group.split(' · ')[0]) + '</div>' + g.rows.map((x) => '<div class="it' + (x === r ? ' cur' : '') + '" role="option" aria-selected="' + (x === r) + '" data-setrow="' + x.name + '"><span class="l">' + esc(x.label) + '</span>' + ('on' in x ? sw(x.on, 'flip:' + x.name, x.label) : '<span class="v">' + esc(x.value) + '</span>') + '</div>').join('')).join('');
    const h = '<div class="setw" role="dialog" aria-modal="true" aria-label="Settings"><div class="sl"><div class="sh">Settings</div><div class="sll" role="listbox">' + list + '</div></div>'
      + '<div class="sp"><div class="sh">' + (r ? '<span>' + esc(r.label) + '</span><span class="m">' + esc(r.value) + '</span>' : '') + '<button class="sx" data-setx="1" aria-label="Close Settings">×</button></div>'
      + (ts.length > 1 ? '<div class="stabs" role="tablist">' + ts.map((x) => '<button role="tab" aria-selected="' + (x === t) + '" class="' + (x === t ? 'on' : '') + '" data-settab="' + esc(x.id) + '">' + esc(x.label) + (x.n != null ? '<i>' + x.n + '</i>' : '') + '</button>').join('') + '</div>' : '')
      + '<div class="sb">' + (t ? t.blocks.map((b) => BLOCK[b.t]?.(b) ?? '').join('') : '<p class="say dim">Reading…</p>') + '</div></div>'
      + '<div class="ft"><span class="said' + (X.said?.bad ? ' bad' : '') + '" role="status">' + esc(X.said?.text || '') + '</span><span>↑↓ choose' + (ts.length > 1 ? ' · ←→ tabs' : '') + ' · esc closes</span></div></div>';
    if (h === X.html) return;
    const at = X.name + '/' + (t?.id ?? ''), same = box.dataset.at === at, top = box.querySelector('.sll')?.scrollTop ?? 0, pt = box.querySelector('.sb')?.scrollTop ?? 0;
    const f = document.activeElement, fid = same && f?.dataset?.f, sel = fid && 'selectionStart' in f ? [f.selectionStart, f.selectionEnd] : null;
    X.html = h; box.innerHTML = h; box.dataset.at = at;
    // what is half typed stays, with its caret
    for (const i of box.querySelectorAll('[data-f]')) { if (X.draft[i.dataset.f] != null) i.value = X.draft[i.dataset.f]; if (fid === i.dataset.f) { i.focus(); if (sel) try { i.setSelectionRange(...sel); } catch {} } }
    box.querySelector('.sll').scrollTop = top;
    if (same) box.querySelector('.sb').scrollTop = pt; else box.querySelector('.it.cur')?.scrollIntoView({ block: 'nearest' });
  }
  function show() { X.on = true; X.pane = null; X.of = null; X.said = null; X.sure = null; X.draft = {}; document.activeElement?.blur?.(); act({ do: 'set-open' }); draw(); return true; }
  function open() {
    if (!S.last) return toast('hearth code is still starting');
    if (S.last.perm) return toast('Answer the question first');
    if (S.last.panel || S.last.full) return toast('Close what is open first: esc');
    return show();
  }
  function close() { if (!X.on) return; X.on = false; X.draft = {}; draw(); }
  function pick(name) {
    if (name !== X.name) { X.said = null; X.sure = null; X.draft = {}; X.name = name; try { localStorage.setItem('hc-settings-row', name); } catch {} }
    act({ do: 'set-show' }); draw();
  }
  const go = (id, value) => { X.sure = null; X.said = null; act({ do: 'set-do', id, value }); };
  // a switch moves at once, in the list and on its page; the app's answer follows
  function flip(id) {
    let on = null;
    if (id.startsWith('flip:')) { const r = rows().find((x) => x.name === id.slice(5)); if (r) { on = r.on = !r.on; if (r.name !== X.name) { X.name = r.name; X.said = null; } } }
    for (const t of X.pane?.tabs || []) for (const b of t.blocks) if (b.t === 'rows') for (const r of b.rows) if (r.sw === id) { on ??= !r.on; r.on = on; }
    if (on != null) go(id, on);
    draw();
  }
  function sendField(box) { const f = box.querySelector('[data-f]'); go(box.dataset.field, f.value); }
  function sendForm(id, as) { const v = {}; for (const f of el().querySelectorAll('[data-form] [data-f]')) v[f.dataset.f.split('/').pop()] = f.value; go(as || id, v); }
  window.setxOpen = open;
  window.setxGot = (m) => {
    if (m.t === 'set-ask') { if (!X.on) show(); return; }
    if (m.groups) X.groups = m.groups;
    if (m.pane && m.name === X.name) { X.pane = m.pane; X.of = m.name; }
    // what was sent and taken leaves its box; what was refused stays to be put right
    if (m.said) { X.said = m.said; if (!m.said.bad) for (const k of Object.keys(X.draft)) if ((k === m.said.id || k.startsWith(m.said.id + '/')) && !el()?.querySelector('[data-keep] [data-f="' + CSS.escape(k) + '"]')) delete X.draft[k]; }
    draw();
  };
  // a question for you (a permission, no tokens left, what to remember) closes the pop-up: it would wait unseen under it
  window.setxTick = (st) => { if (X.on && (!st || st.perm || st.panel || st.full)) close(); };
  addEventListener('mousedown', (e) => { if (X.on && e.target.closest?.('#setx') && !e.target.closest('[data-f]')) X.down = true; }, true);
  addEventListener('mouseup', () => { if (X.down) setTimeout(() => { X.down = false; draw(); }, 0); }, true);
  for (const ev of ['input', 'change']) addEventListener(ev, (e) => { const k = X.on && e.target.dataset?.f; if (k) { X.draft[k] = e.target.value; e.stopImmediatePropagation(); } }, true);
  addEventListener('click', (e) => {
    const t = e.target;
    if (!t.closest?.('#setx')) { if (t.closest?.('[data-run="/settings"]')) { e.stopImmediatePropagation(); open(); } return; }
    e.stopImmediatePropagation(); X.down = false;
    const on = (a) => t.closest('[data-' + a + ']');
    let b;
    if (t.id === 'setx' || on('setx')) return close();
    if ((b = on('setsw'))) return flip(b.dataset.setsw);
    if ((b = on('setpick'))) return go(b.dataset.setpick, b.dataset.v);
    if ((b = on('setsend'))) return sendField(b.closest('[data-field]'));
    if ((b = on('setform'))) return sendForm(b.dataset.setform, b.dataset.as);
    if ((b = on('settab'))) { X.tab[X.name] = b.dataset.settab; X.sure = null; return draw(); }
    if ((b = on('setplace'))) { close(); return window.placeGo?.(b.dataset.setplace); }
    if ((b = on('setrun'))) { close(); window.placeGo?.('chat'); return run(b.dataset.setrun); }
    if ((b = on('setid'))) { if (b.dataset.sure && X.sure !== b.dataset.setid) { X.sure = b.dataset.setid; return draw(); } return go(b.dataset.setid); }
    if ((b = on('setrow'))) return pick(b.dataset.setrow);
    if (X.sure) { X.sure = null; draw(); }
  }, true);
  addEventListener('keydown', (e) => {
    if (!X.on || e.metaKey || e.isComposing) return;
    e.stopImmediatePropagation();
    const f = document.activeElement, field = f?.dataset?.f && el().contains(f);
    if (e.key === 'Escape') { e.preventDefault(); if (field) f.blur(); else close(); return; }
    if (e.key === 'Tab') { // round the pop-up's own controls, never out of it
      e.preventDefault(); const l = [...el().querySelectorAll('.sp button:not([disabled]), .sp [data-f]')], i = l.indexOf(f); l[(i + (e.shiftKey ? l.length - 1 + (i < 0 ? 1 : 0) : 1)) % l.length]?.focus(); return;
    }
    if (field) { if (e.key === 'Enter' && f.tagName === 'INPUT') { e.preventDefault(); const b = f.closest('[data-field]'), m = f.closest('[data-form]'); if (b) sendField(b); else if (m) sendForm(m.dataset.form); } return; }
    if ((e.key === 'Enter' || e.key === ' ') && f?.tagName === 'BUTTON' && el().contains(f)) return; // the browser presses it
    e.preventDefault();
    if (e.key === 'Enter' || e.key === ' ') { const r = row(); if (r && 'on' in r) flip('flip:' + r.name); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const l = tabs(), i = l.indexOf(tabNow()); if (l.length > 1) { X.tab[X.name] = l[(i + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length].id; draw(); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const r = rows(), i = r.indexOf(row()); if (r.length) pick(r[(i + (e.key === 'ArrowDown' ? 1 : r.length - 1)) % r.length].name); }
  }, true);
})();
