// Welcome (29 Dec 2026, the owner: "a uniform home page: when you first install it, it opens hearth so you can sign in,
// like Claude Code"; "make it look better / nicer"). server.mjs sends { t: 'welcome', need: { key, trust }, label, folder,
// site } while hearth code has no hearth key or the folder is not trusted yet (welcome.mjs), and again after each step
// ({ busy, say, opened, signedIn, done }). The page answers { t: 'welcome', do: 'open' | 'signup' | 'key' | 'trust', key }.
// Done: it fades, and the conversation the server started again opens on the home page.
(function () {
  let root = null, last = null, opened = false;
  const style = document.createElement('style');
  style.textContent = `
#welcome { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; overflow: auto; background:
  radial-gradient(900px 420px at 50% -120px, rgba(255,150,70,.10), transparent 70%), var(--win, #161618);
  color: var(--text, #e8e8ea); font: 14px/1.5 var(--sans, -apple-system, system-ui, sans-serif); transition: opacity .28s ease; }
#welcome[hidden] { display: none; }
#welcome.gone { opacity: 0; pointer-events: none; }
#welcome .wl-drag { position: fixed; top: 0; left: 0; right: 0; height: 44px; }
#welcome .wl-box { width: min(540px, calc(100vw - 48px)); padding: 56px 0 40px; }
#welcome .wl-head { text-align: center; margin-bottom: 26px; }
#welcome .wl-logo { width: 76px; height: 76px; border-radius: 18px; box-shadow: 0 10px 34px rgba(255,140,60,.18), 0 2px 10px rgba(0,0,0,.4); }
#welcome h1 { margin: 16px 0 6px; font-size: 27px; line-height: 1.2; font-weight: 650; letter-spacing: -.02em; color: var(--text, #e8e8ea); }
#welcome .wl-sub { margin: 0; color: var(--dim, #a0a0a7); font-size: 14.5px; }
#welcome .wl-count { display: inline-block; margin-top: 14px; padding: 3px 10px; border-radius: 999px; border: 1px solid var(--hair2, rgba(255,255,255,.12));
  color: var(--dim, #a0a0a7); font-size: 12px; font-variant-numeric: tabular-nums; }
#welcome .wl-step { display: grid; grid-template-columns: 30px 1fr; gap: 14px; padding: 18px 20px; margin: 12px 0; border-radius: 14px;
  background: var(--card, #1b1b1e); border: 1px solid var(--hair, rgba(255,255,255,.07)); transition: border-color .2s, opacity .2s; }
#welcome .wl-step.on { border-color: var(--accent-line, rgba(95,175,255,.5)); box-shadow: 0 0 0 4px var(--accent-bg, rgba(95,175,255,.11)); }
#welcome .wl-step.later { opacity: .5; }
#welcome .wl-num { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-weight: 650; font-size: 13px;
  background: var(--raise2, #29292d); color: var(--text, #e8e8ea); }
#welcome .wl-step.on .wl-num { background: var(--accent, #5fafff); color: var(--on-accent, #0b1a2b); }
#welcome .wl-step.done .wl-num { background: var(--ok, #4fb59a); color: #0b1a14; }
#welcome h2 { margin: 3px 0 4px; font-size: 15.5px; font-weight: 600; color: var(--text, #e8e8ea); }
#welcome .wl-step p { margin: 0 0 12px; color: var(--dim, #a0a0a7); }
#welcome .wl-step.done p, #welcome .wl-step.later .wl-more { display: none; }
#welcome .wl-step.done h2 { margin-bottom: 0; }
#welcome .wl-done { color: var(--ok-soft, #6fd3a8); font-size: 13px; }
#welcome .wl-done[hidden], #welcome .wl-more[hidden], #welcome .wl-say[hidden], #welcome .wl-hint[hidden] { display: none; }
#welcome .wl-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
#welcome button { height: 34px; padding: 0 15px; border-radius: 8px; border: 1px solid var(--hair2, rgba(255,255,255,.12)); background: var(--raise, #1f1f22);
  color: var(--text, #e8e8ea); font: 550 13px var(--sans, -apple-system, system-ui, sans-serif); cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 7px; }
#welcome button:hover { background: var(--raise2, #29292d); }
#welcome button.go { background: var(--accent, #5fafff); border-color: var(--accent, #5fafff); color: var(--on-accent, #0b1a2b); }
#welcome button.go:hover { filter: brightness(1.07); }
#welcome button:disabled, #welcome button.go:disabled { cursor: default; filter: none; background: var(--raise2, #29292d); border-color: var(--raise2, #29292d); color: var(--dim, #a0a0a7); }
#welcome .wl-link { background: none; border: 0; padding: 0; height: auto; color: var(--accent, #5fafff); font-weight: 500; }
#welcome .wl-link:hover { background: none; text-decoration: underline; }
#welcome .wl-key { display: flex; gap: 8px; margin-top: 14px; }
#welcome .wl-key input { flex: 1; min-width: 0; height: 34px; box-sizing: border-box; padding: 0 12px; border-radius: 8px; border: 1px solid var(--hair2, rgba(255,255,255,.12));
  background: var(--well, #131315); color: var(--text, #e8e8ea); font: 13px ui-monospace, Menlo, monospace; outline: none; }
#welcome .wl-key input:focus { border-color: var(--accent-line, rgba(95,175,255,.5)); box-shadow: 0 0 0 3px var(--accent-bg, rgba(95,175,255,.11)); }
#welcome .wl-hint { margin: 12px 0 0; color: var(--dim, #a0a0a7); font-size: 13px; }
#welcome .wl-say { margin: 9px 0 0; color: var(--bad-soft, #ff9b9b); font-size: 13px; }
#welcome .wl-folder { display: flex; align-items: center; gap: 8px; max-width: 100%; box-sizing: border-box; margin: 2px 0 12px; padding: 8px 12px; border-radius: 9px;
  background: var(--well, #131315); border: 1px solid var(--hair, rgba(255,255,255,.07)); color: var(--text, #e8e8ea); }
#welcome .wl-name { font-weight: 600; white-space: nowrap; }
#welcome .wl-step > div { min-width: 0; }
#welcome .wl-in { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--faint, #96969d);
  font: 12px ui-monospace, Menlo, monospace; }
#welcome .wl-foot { display: flex; align-items: center; justify-content: center; gap: 7px; margin-top: 20px; color: var(--faint, #96969d); font-size: 12.5px; }
#welcome svg { flex: none; }`;
  document.head.appendChild(style);
  const ic = {
    out: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h4v4M13 3 7.5 8.5M12 9.5V13H3V4h3.5"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 8.5 3 3 6-7"/></svg>',
    folder: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M1.75 4.25c0-.69.56-1.25 1.25-1.25h3.1l1.5 1.5H13c.69 0 1.25.56 1.25 1.25v6.5c0 .69-.56 1.25-1.25 1.25H3c-.69 0-1.25-.56-1.25-1.25z"/></svg>',
    lock: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="7" width="10" height="7" rx="1.6"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>',
  };
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const say = (m) => send({ t: 'welcome', ...m });
  function make() {
    root = document.createElement('div');
    root.id = 'welcome';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Welcome to hearth code');
    root.innerHTML = `<div class="wl-drag" data-tauri-drag-region></div><div class="wl-box">
  <div class="wl-head"><img class="wl-logo" src="/logo.png" alt=""><h1>Welcome to hearth code</h1>
    <p class="wl-sub">Your coding agent on hearth. Sign in once, trust your folder, and you're in.</p><span class="wl-count"></span></div>
  <div class="wl-step" data-step="key"><div class="wl-num">1</div><div>
    <h2>Sign in to hearth</h2><div class="wl-done" hidden></div>
    <div class="wl-more"><p>hearth opens in your browser. Sign in, or make an account, then copy a key from its Connect page.</p>
      <div class="wl-row"><button class="go" data-do="open">Open hearth to sign in ${ic.out}</button><button class="wl-link" data-do="signup">New to hearth? Make an account</button></div>
      <p class="wl-hint" hidden>Signed in? Copy a key on Connect (it starts with hc_) and paste it here.</p>
      <div class="wl-key"><input type="password" placeholder="Paste your key: hc_…" autocomplete="off" spellcheck="false" aria-label="Your hearth key"><button data-do="key">Connect</button></div>
      <p class="wl-say" hidden></p></div></div></div>
  <div class="wl-step" data-step="trust"><div class="wl-num">2</div><div>
    <h2>Trust this folder</h2><div class="wl-done" hidden></div>
    <div class="wl-more"><div class="wl-folder">${ic.folder}<b class="wl-name"></b><span class="wl-in"></span></div>
      <p>hearth code reads its notes (AGENTS.md) and can read, edit and run things here once you allow them. A yes covers everything inside it.</p>
      <div class="wl-row"><button class="go" data-do="trust">Trust and start</button><button data-do="other">Open another folder…</button></div>
      <p class="wl-say" hidden></p></div></div></div>
  <div class="wl-foot">${ic.lock}<span>Your key stays in this Mac's Keychain. Settings → Connections changes it later.</span></div>
</div>`;
    const input = root.querySelector('input');
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-do]');
      if (!b || b.disabled) return;
      const d = b.dataset.do;
      if (d === 'key') say({ do: 'key', key: input.value });
      else if (d === 'other') fetch('/other-folder?t=' + T).then((r) => r.json()).catch(() => null);
      else { if (d === 'open' || d === 'signup') { opened = true; draw(); setTimeout(() => input.focus(), 50); } say({ do: d }); }
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); say({ do: 'key', key: input.value }); } });
    document.body.appendChild(root);
  }
  function draw() {
    const m = last;
    if (!m || !root) return;
    const keyStep = root.querySelector('[data-step="key"]'), trustStep = root.querySelector('[data-step="trust"]');
    const keyOn = m.need.key, trustOn = !m.need.key && m.need.trust;
    const steps = [keyStep, trustStep];
    keyStep.className = 'wl-step ' + (keyOn ? 'on' : 'done');
    trustStep.className = 'wl-step ' + (trustOn ? 'on' : m.need.trust ? 'later' : 'done');
    for (const st of steps) {
      const done = st.classList.contains('done');
      st.querySelector('.wl-num').innerHTML = done ? ic.check : st === keyStep ? '1' : '2';
      st.querySelector('.wl-more').hidden = done;
      st.querySelector('.wl-done').hidden = !done;
    }
    keyStep.querySelector('.wl-done').textContent = 'Signed in' + (m.label ? ' · ' + m.label : '');
    // the folder's own name, then where it is, cut in the middle when long: a long path never wraps the card
    const parts = String(m.folder).replace(/\/+$/, '').split('/'), name = parts.pop() || m.folder;
    let where = parts.join('/');
    if (where.length > 42) where = where.slice(0, 14) + '…' + where.slice(-26);
    trustStep.querySelector('.wl-name').textContent = name;
    const inEl = trustStep.querySelector('.wl-in');
    inEl.textContent = where ? 'in ' + where : '';
    inEl.title = m.folder;
    trustStep.querySelector('.wl-done').textContent = 'Trusted · ' + name;
    const left = (m.need.key ? 1 : 0) + (m.need.trust ? 1 : 0);
    root.querySelector('.wl-count').textContent = left === 2 ? 'Step 1 of 2' : left === 1 ? (m.need.key ? 'One step' : 'Step 2 of 2') : 'Ready';
    const go = keyStep.querySelector('button[data-do="key"]');
    go.disabled = m.busy === 'key';
    go.textContent = m.busy === 'key' ? 'Checking' : 'Connect';
    keyStep.querySelector('.wl-hint').hidden = !opened;
    // what went wrong, under the step it is about
    for (const st of steps) {
      const s = st.querySelector('.wl-say'), mine = Boolean(m.say) && st.classList.contains('on');
      s.textContent = mine ? m.say : '';
      s.hidden = !mine;
    }
  }
  window.welcomePage = (m) => {
    if (m.done) { if (root) { last = { ...m, need: { key: false, trust: false } }; draw(); root.classList.add('gone'); setTimeout(() => { root.hidden = true; }, 320); } return; }
    if (!root) make();
    if (m.opened) opened = true;
    last = m;
    root.hidden = false; root.classList.remove('gone');
    draw();
    if (m.need.key && !m.busy && !m.say) setTimeout(() => { if (opened) root.querySelector('input').focus(); }, 50);
  };
})();
