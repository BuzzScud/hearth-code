// The "Add hearth code to Applications?" card (29 Dec 2026, the owner: "adds to Applications, asks first"): server.mjs sends
// { t: 'apps', ask } when the window opens (applications.mjs shouldAsk), and what came of Add ({ done, text }). The buttons
// answer { t: 'apps', do: 'add' | 'later' | 'never' }.
(function () {
  let card = null, hideTimer = null;
  const style = document.createElement('style');
  style.textContent = `
#appsCard { position: fixed; right: 18px; bottom: 18px; z-index: 60; width: 372px; box-sizing: border-box; padding: 14px 16px 14px;
  border: 1px solid var(--hair2, #34343a); border-radius: 12px; background: var(--raise, #1e1e21); color: var(--text, #e8e8ea);
  box-shadow: 0 8px 28px rgba(0,0,0,.35); font: 13px/1.45 var(--sans, -apple-system, system-ui, sans-serif); }
#appsCard[hidden] { display: none; }
#appsCard .t { font-weight: 600; margin: 0 0 3px; color: var(--text, #e8e8ea); }
#appsCard .d { color: var(--dim, #a0a0a7); margin: 0 0 12px; }
#appsCard .row { display: flex; gap: 8px; }
#appsCard button { flex: none; white-space: nowrap; height: 28px; padding: 0 12px; border-radius: 7px; border: 1px solid var(--hair2, #34343a); background: transparent;
  color: var(--text, #e8e8ea); font: 500 12px var(--sans, -apple-system, system-ui, sans-serif); cursor: pointer; }
#appsCard button.go { background: var(--accent, #5fafff); border-color: var(--accent, #5fafff); color: var(--on-accent, #0b1220); }
#appsCard button:disabled { cursor: default; opacity: 1; background: var(--hair2, #34343a); border-color: var(--hair2, #34343a); color: var(--dim, #a0a0a7); }
#appsCard .x { margin-left: auto; }
#appsCard .row[hidden] { display: none; }`;
  document.head.appendChild(style);
  const make = () => {
    card = document.createElement('div');
    card.id = 'appsCard';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Add hearth code to Applications');
    card.innerHTML = '<p class="t">Add hearth code to Applications?</p><p class="d">Open it from Spotlight, Launchpad or the Dock, straight into its window: no Terminal.</p>'
      + '<div class="row"><button class="go" data-do="add">Add to Applications</button><button data-do="later">Not now</button><button class="x" data-do="never">Never</button></div>';
    card.addEventListener('click', (e) => { const b = e.target.closest('button[data-do]'); if (b && !b.disabled) send({ t: 'apps', do: b.dataset.do }); });
    document.body.appendChild(card);
  };
  window.appsCard = (m) => {
    clearTimeout(hideTimer);
    if (!card) { if (!m.ask && !m.done && !m.busy) return; make(); }
    const d = card.querySelector('.d'), row = card.querySelector('.row'), go = card.querySelector('.go');
    card.hidden = false;
    if (m.busy) { go.disabled = true; go.textContent = 'Adding'; return; }
    go.disabled = false; go.textContent = 'Add to Applications';
    if (m.done) { card.querySelector('.t').textContent = 'Added to Applications'; d.textContent = m.text || ''; row.hidden = true; hideTimer = setTimeout(() => { card.hidden = true; }, 6000); return; }
    if (m.text) d.textContent = m.text;
    if (!m.ask) card.hidden = true;
  };
})();
