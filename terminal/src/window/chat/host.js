// The chat on a page that isn't hearth code's window (17 Dec 2026, the owner's pick "A · One shared chat": hearth's staff
// portal shows this same chat, only in its own colours). The window draws its chat from the terminal app's state and sends
// your keys back to it; a page without that app gives the chat what to draw and hears what you did:
//
//   const chat = createChat(root, { onAnswer(answers), onStop() });
//   chat.update({ items, steps, live, ask });
//
// - items: the conversation as the window's view items: { t: 'user', text }, { t: 'taskrun', parts: [{ key, title, said, keys }] },
//   { t: 'text', text } (an answer), { t: 'made', files }, { t: 'note', tone, text }, { t: 'done', … }.
//   { t: 'slot', key }: a place for the page's own card, after the answer it follows (never in the box): chat.slots() gives
//   each one's element by key; it's written once, so what the page puts in it stays when the chat is drawn again.
// - steps: each step a part names, by key: { k: 'read' | 'search' | 'diff' | 'bash' | 'think' | 'said' | 'todos' | 'answer' | …,
//   arg, at, ms, err, … } (the window's step data, view.mjs).
// - live: the reply under way, as the window's S.last.live ({ phase: 'working', turnStart, stepStart, … }), or null.
// - ask: a question for you, or null: { title, by, questions: [{ header, question, many, options: [{ label, about, recommended, preview }] }] }.
//   The card keeps its own place (which question, what's picked, what you typed); onAnswer gets [{ question, answer, picked,
//   note, own }] once, when you send (answer: the line the review shows, null for one not answered). Esc or Stop calls
//   onStop({ answers }), "Chat about this instead" onStop({ answers, chat: true }). Its rules are the window's own
//   (chat/ask-rules.mjs, as AskRules, 23 Dec 2026, the owner's pick "1 · One box everywhere"): the same keys, clicks,
//   notes on a pick, sketches and Chat row. ask.stop and ask.stopHint: the page's own word for Stop and for what Esc does.
//   The card is written again only when more than its clock changed ("waiting 0:31" is set in place): a card written again
//   under a finger loses the tap, the click landing on a row that is gone (23 Dec 2026, hearth's phone chat).
//
// It uses the window's own drawing (esc.js, words.js, md.js, draw.js, steps.js), so it needs those on the page first. They
// read a few names the window's page has; this file gives them to a page that has none: S, render, askWaited, SEND_ICON
// and T. One chat a page: the drawing finds its places by id (#convo, #items, #status, #bottom).
(() => {
  if (typeof window.tlDraw !== 'function' || typeof window.askHtml !== 'function' || !window.AskRules) throw new Error('chat/host.js comes after esc.js, words.js, md.js, draw.js, steps.js and ask-rules');
  const W = window;
  // the names the drawing reads, for a page without the window's
  W.S ??= { items: {}, order: [], steps: {}, last: null };
  W.T ??= '';
  W.SEND_ICON ??= '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3M4 7l4-4 4 4"/></svg>';
  let askSince = null;
  W.askWaited ??= () => {
    if (askSince == null) return '';
    const s = Math.max(0, Math.floor((Date.now() - askSince) / 1000));
    return 'waiting ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };

  // the question's card: hearth's ask as the rules' request (the model's questions, together), and the box they keep
  const R = W.AskRules;
  const reqOf = (ask) => ({ name: 'Ask', args: { questions: (ask.questions ?? []).map((q, i) => ({
    question: q.question || '', header: q.header || 'Question ' + (i + 1), several: Boolean(q.many),
    options: (q.options ?? []).map((o) => o.label), about: (q.options ?? []).map((o) => o.about || ''),
    previews: (q.options ?? []).map((o) => o.preview || ''), recommended: (q.options ?? []).findIndex((o) => o.recommended),
  })) } });
  let asks = 0;

  W.createChat = function createChat(root, { onAnswer = () => {}, onStop = () => {} } = {}) {
    root.classList.add('acchat');
    root.innerHTML = '<div class="convo" id="convo"><div id="items"></div></div><div class="pframe on" id="pframe"><div class="status" id="status" hidden></div><div id="bottom"></div></div>';
    // at its newest until you scroll up or open a row (steps.js, the conversation's place)
    chatStay.watch(root.querySelector('#convo'));
    let ask = null, req = null, box = null, sent = false, pid = null;
    const put = (id, html) => { const el = root.querySelector('#' + id); if (el && el.innerHTML !== html) { el.innerHTML = html; return true; } return false; };
    const permOf = () => ({ id: pid, title: ask.title || box.tabs[box.at]?.q?.question || 'hearth asks', helper: ask.by || null, box: R.boxView(box), stop: ask.stop || '', stopHint: ask.stopHint || '' });
    // the question's card: its clock alone is set in place; anything else writes it again
    const CLOCK = /<span class="aw">([^<]*)<\/span>/;
    let askKey = null;
    const putAsk = (html) => {
      const key = html.replace(CLOCK, '');
      if (html && key === askKey) { const aw = root.querySelector('#bottom .aw'), now = CLOCK.exec(html)?.[1]; if (aw && now != null && aw.textContent !== now) aw.textContent = now; return false; }
      askKey = html ? key : null;
      return put('bottom', html);
    };
    const draftOf = (at) => ASK_DRAFT[askDraftKey({ id: pid }, at)];

    W.render = function render() {
      const st = S.last;
      chatStay.look();
      tlDraw(S.order.map((k) => S.items[k]).filter(Boolean), st, root.querySelector('#items'));
      const html = st?.live ? statusHtml(st.live) : '';
      put('status', html); root.querySelector('#status').hidden = !html;
      const f = askFocusSave();
      if (putAsk(box && !sent ? askHtml(permOf()) : '')) askFocusBack(f, root);
      root.classList.toggle('asking', Boolean(box && !sent));
      chatStay.keep();
    };
    const tick = setInterval(() => { if (S.last?.live?.phase === 'working' || (box && !sent)) render(); }, 250);

    // what a key or a click did: the box as it is now, or the box closed with its answers
    function apply(r) {
      if (!r || sent) return;
      if (r.done) return close(r.done);
      if (r.box) box = r.box;
      render();
    }
    function close(d) {
      sent = true; askSince = null;
      for (const k of Object.keys(ASK_DRAFT)) delete ASK_DRAFT[k];
      const answers = box.tabs.map((t, i) => ({ question: t.q?.question ?? '', answer: d.answers?.[i] ?? null, ...(d.results?.[i] ?? { picked: [], note: '', own: '' }) }));
      if (d.choice === 'answers' && !d.stopped) onAnswer(answers);
      else onStop(d.chat ? { answers, chat: true } : { answers });
      render();
    }
    const say = (at) => apply(R.askSay(req, box, at, draftOf(at) ?? ''));
    const hand = (at) => { const d = draftOf(at); if (typeof d === 'string') box = R.askWords(box, at, d); };

    root.addEventListener('input', (e) => { if (e.target.matches?.('input.ain') && box && !sent) ASK_DRAFT[askDraftKey({ id: pid }, Number(e.target.dataset.ain))] = e.target.value; });
    root.addEventListener('focusin', (e) => {
      if (!e.target.matches?.('input.ain') || !box || sent) return;
      const at = Number(e.target.dataset.ain), t = box.tabs[at], row = t ? t.options.findIndex((o) => o.choice === 'type') : -1;
      if (row >= 0 && t.selected !== row) apply(R.askClick(req, box, { at, row }));
    });
    root.addEventListener('click', (e) => {
      if (!box || sent) return;
      const o = e.target.closest('[data-aopt]');
      if (o) {
        const at = box.at, row = Number(o.dataset.aopt), opt = box.tabs[at]?.options[row];
        if (!opt) return;
        if (opt.choice === 'type') { if (!e.target.closest('input.ain')) o.querySelector('input.ain')?.focus(); return; }
        if (opt.choice !== 'chat') hand(at);
        return apply(R.askClick(req, box, { at, row }));
      }
      const tab = e.target.closest('[data-atab]'); if (tab) { box = { ...box, at: Math.max(0, Math.min(box.tabs.length > 1 ? box.tabs.length : 0, Number(tab.dataset.atab))) }; return render(); }
      const k = e.target.closest('[data-akey]')?.dataset.akey;
      const t = box.tabs[box.at];
      // the text box as it is now goes with Next: words cleared after a pick are no note (they went as one before, 23 Dec 2026)
      if (k === 'next') { const d = draftOf(box.at); if (typeof d === 'string') hand(box.at); return t && typeof d === 'string' && d.trim() && (t.ticks || t.options[t.selected]?.choice === 'type') ? say(box.at) : apply(R.askKey(req, box, '', { return: true })); }
      if (k === 'back') return apply(R.askKey(req, box, '', { tab: true, shift: true }));
      if (k === 'stop') return apply(R.askKey(req, box, '', { escape: true }));
    });
    // the keys the card names, as the window's: 1-9 pick (or tick), ↑↓ move, ←→ and tab change question, Enter answers,
    // Esc stops; a letter goes into the text box, where Enter sends your words whole
    const onKey = (e) => {
      if (!box || sent || e.metaKey || e.ctrlKey || e.altKey) return;
      const inBox = e.target.matches?.('input.ain') && root.contains(e.target);
      if (!inBox && e.target.closest?.('input, textarea, [contenteditable]')) return;
      if (inBox) {
        const at = Number(e.target.dataset.ain);
        if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) { e.preventDefault(); return say(at); }
        if (e.key === 'Escape') { e.preventDefault(); e.target.blur(); return apply(R.askKey(req, box, '', { escape: true })); }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Tab') { e.preventDefault(); hand(at); e.target.blur(); return apply(R.askKey(req, box, '', e.key === 'Tab' ? { tab: true, shift: e.shiftKey } : e.key === 'ArrowUp' ? { upArrow: true } : { downArrow: true })); }
        return;
      }
      const KEY = { Escape: { escape: true }, Enter: { return: true }, ArrowUp: { upArrow: true }, ArrowDown: { downArrow: true }, ArrowLeft: { leftArrow: true }, ArrowRight: { rightArrow: true }, Tab: { tab: true, shift: e.shiftKey } }[e.key];
      if (KEY) { e.preventDefault(); return apply(R.askKey(req, box, '', KEY)); }
      if (/^[1-9 ]$/.test(e.key)) { e.preventDefault(); return apply(R.askKey(req, box, e.key, {})); }
      if (e.key.length === 1) { const el = root.querySelector('input.ain'); if (el) el.focus(); } // the letter goes in with the focus
    };
    document.addEventListener('keydown', onKey);

    return {
      update({ items = [], steps = {}, live = null, ask: a = null } = {}) {
        S.items = {}; S.order = [];
        items.forEach((v, i) => { const k = v.key ?? 'v' + i; S.items[k] = v; S.order.push(k); });
        Object.assign(S.steps, steps);
        S.last = { ...(S.last ?? {}), live: live ? { phase: 'working', ...live } : { phase: 'idle' }, perm: a && !sent ? {} : null };
        // a new question (another one, or the first): a card of its own
        const id = a ? a.id ?? JSON.stringify(a.questions?.map((q) => q.question)) : null;
        if (!a) { ask = null; req = null; box = null; sent = false; askSince = null; }
        else if (!ask || (ask.id ?? JSON.stringify(ask.questions?.map((q) => q.question))) !== id) { ask = a; req = reqOf(a); box = R.askState(req); sent = false; pid = 'ask' + ++asks; askSince = a.since ?? Date.now(); }
        S.last.perm = box && !sent ? permOf() : null;
        render();
      },
      // the page's own places, by key (items { t: 'slot' }), as drawn now
      slots() { return new Map([...root.querySelectorAll('[data-slot]')].map((el) => [el.dataset.slot, el])); },
      destroy() { clearInterval(tick); chatStay.watch(null); document.removeEventListener('keydown', onKey); root.innerHTML = ''; root.classList.remove('acchat', 'asking'); },
    };
  };
})();
