// A loop's chat (23 Dec 2026, the owner: "make this look like the chat box", then of what it said and what it skipped "improve this"; their
// pick "One loop chat"): on an opened loop, its runs as replies you can open, your messages between them, what it skipped as a card to
// answer, and at the foot the window's own chat box. The box is the chat's (ui.html .prompt.pbox and .send, the + menu .mpop.conn), so a
// change there is a change here. A run opened says its answer, its sub agents on the portal's cards, its tests, the files it changed
// (with Put back) and every step, read from the run's own file when it is opened (places.mjs /places/loops?run=).
// c: what loops.js lends (its state A, its parts, its doing). Put in before loops.js.
window.LC = (c) => {
  const { A, K, ON, btn, small, saidH, act, paint, find, putBack, askBox, skipsH, nowLines, treeOfRun, getJ } = c;
  const { icon, clock, daysOff, shortDay, whenWord, dayWord, took, left, many, last, cap } = K;
  Object.assign(A, { rn: null, lines: {}, plus: false, keep: false, bigChat: false, skipsOpen: false, st: {} });
  const when = (t) => (daysOff(t) ? `${shortDay(t)}, ${clock(t)}` : clock(t));

  // ---- one run -------------------------------------------------------------------------------------------------------------
  const tests = (r) => (r.num == null ? null : r.left ? [r.num ? `${many(r.num, 'problem')} left on the page` : 'The page is clean', r.num ? 'bad' : 'ok'] : [r.num ? `${many(r.num, 'test')} fail${r.num === 1 ? 's' : ''}` : 'Tests pass', r.num ? 'bad' : 'ok']);
  const facts = (r) => { const t = tests(r); return [t ? `<em class="${t[1]}">${t[0]}</em>` : '', r.files ? `<em>${many(r.files, 'file')}</em>` : '', r.helpers.length ? `<em>${many(r.helpers.length, 'sub-agent')}</em>` : '', `<em>${took(r.secs)}</em>`].filter(Boolean).join(''); };
  // its steps, read once it is opened; the run under way's again as soon as it has a new line (n: how many it had when read), so a
  // step that ends is in the list when its spinner goes, and every second and a half besides while it stays open
  function linesOf(l, n) {
    const k = `${l.key}#${n}`, had = A.lines[k], live = l.runStart && n === l.no, count = live ? l.nlines : null;
    if (l.pid != null && (!had || (live && (had.n !== count || Date.now() - had.at > 1500)))) {
      A.lines[k] = { at: Date.now(), list: had?.list ?? null, n: count };
      getJ('/places/loops', `&run=${l.pid}:${l.id}:${n}`).then((r) => { A.lines[k] = { at: Date.now(), list: r.lines ?? [], n: count }; paint(); }).catch(() => { A.lines[k] = { at: Date.now(), list: had?.list ?? [], n: count }; });
    }
    return A.lines[k]?.list ?? null;
  }
  const WORD = { you: 'You', heard: 'It read your message', answer: 'You answered', ask: 'It asked', text: 'It said', check: 'The app checked', page: 'The app looked', note: 'Note' };
  // What it does now (24 Dec 2026, the owner: "show what the model is doing", their pick "In the Chat steps"): the step under way
  // with its time going, and what it thinks or writes as it comes, newest at the foot. A thought over, and a step's output, fold
  // under their line (a press opens them; what is open stays open as the run goes on).
  const stepWord = (s) => String(s ?? '').replace(/^(\w+)\(([\s\S]*)\)$/, '$1 $2');
  // Its words and its times are not in the rows as drawn: they are put in after (fillLive), each time the page looks, so the chat
  // is not drawn again twice a second while it thinks (that would start the spinner over, and take away what you had selected).
  function liveRows(l) {
    const r = l.running, v = l.live;
    return `${v ? `<li class="lbs-live"><time data-since="${v.since ?? v.at}"></time><span><b class="lbpulse">${v.what === 'writing' ? 'Writing' : 'Thinking'}</b><div class="lbthk live" data-livetext></div></span></li>` : ''}${r ? `<li class="lbs-run"><time data-since="${r.at}"></time><span><i class="lbspin"></i>${esc(`${r.label} ${r.arg}`.trim())}</span></li>` : ''}`;
  }
  function fillLive(t, l) {
    const box = t.querySelector('[data-livetext]'), words = l.live?.text ?? '';
    if (box && box.textContent !== words) box.textContent = words;
    // its last lines are the ones in sight; the top fades only when there is more above it
    if (box) { box.scrollTop = box.scrollHeight; box.classList.toggle('cut', box.scrollHeight > box.clientHeight + 1); }
    for (const x of t.querySelectorAll('[data-since]')) { const w = left(Math.max(0, Date.now() - Number(x.dataset.since))); if (x.textContent !== w) x.textContent = w; }
  }
  const opened = (k, i) => Boolean(A.st[`${k}#${i}`]);
  function stepH(l, n, x, i) {
    const k = `${l.key}#${n}`, open = opened(k, i), tool = x.kind === 'tool' || x.kind === 'fail', at = `<time>${left(Math.max(0, x.at))}</time>`;
    const fold = (words, inner, cls = '') => `<button class="lbstb${open ? ' open' : ''}${cls}" data-lb="stp" data-a="${esc(k)}" data-b="${i}" aria-expanded="${open}">${words}${icon('to', 11)}</button>${open ? inner : ''}`;
    if (x.kind === 'think') return `<li class="lbs-think">${at}<span>${fold(`<b>Thought${x.secs ? ` for ${took(x.secs)}` : ''}</b>`, `<div class="lbthk">${esc(x.text)}</div>`)}</span></li>`;
    if (tool && x.out?.length) return `<li class="lbs-${x.kind === 'fail' ? 'bad' : 'tool'}">${at}<span>${fold(esc(stepWord(x.text)), `<pre class="lbout lbscroll">${esc(x.out.join('\n'))}</pre>`)}</span></li>`;
    return `<li class="lbs-${x.kind === 'fail' ? 'bad' : tool ? 'tool' : 'word'}">${at}<span>${tool ? '' : `<b>${WORD[x.kind] ?? cap(x.kind)}</b> `}${esc(tool ? stepWord(x.text) : x.text)}</span></li>`;
  }
  function stepsH(l, n) {
    const list = linesOf(l, n), now = l.runStart && n === l.no ? liveRows(l) : '';
    if (!list) return '<p class="lbdim">Reading its steps</p>';
    if (!list.length && !now) return `<p class="lbdim">${l.runStart && n === l.no ? 'Its first step isn’t in yet.' : 'Its steps are no longer kept.'}</p>`;
    return `<ol class="lbsteps">${list.map((x, i) => stepH(l, n, x, x.i ?? i)).join('')}${now}</ol>`;
  }
  const part = (t, h, more = '') => `<section><h5>${t}<span class="sp"></span>${more}</h5>${h}</section>`;
  function runH(l, r, newest) {
    const open = A.rn === `${l.key}#${r.n}`, t = tests(r);
    const body = !open ? (newest ? saidH(r.said) : '') : `${saidH(r.said)}${r.helpers.length ? part('Its sub-agents', `<div class="lbrt" data-tree="${r.n}"></div>`) : ''}${t ? part('Tests', `<p class="lbt-${t[1]}">${r.num || r.left ? t[0] : 'All of them passed'}</p>`) : ''}${r.files ? part(`Files it changed`, `<ul class="lbfiles">${(r.names ?? []).map((f) => `<li>${esc(f)}</li>`).join('') || `<li>${many(r.files, 'file')}</li>`}</ul>`, putBack(l, r)) : ''}${part('Every step', stepsH(l, r.n))}`;
    return `<article class="lbrn ${r.out}${open ? ' open' : ''}${newest ? ' newest' : ''}" data-run="${r.n}"><button data-lb="rn" data-a="${esc(l.key)}" data-b="${r.n}" aria-expanded="${open}"><i></i><time>${when(r.t)}</time><b>${newest || open ? `Run ${r.n}` : esc(r.words)}</b><span class="lbfx">${facts(r)}</span>${icon('to', 13)}</button>${body ? `<div class="lbrb">${body}</div>` : ''}</article>`;
  }
  function nowH(l) {
    const open = A.rn === `${l.key}#${l.no}`;
    return `<article class="lbrn now${l.held != null ? ' held' : ''}${open ? ' open' : ''}" data-run="${l.no}"><button data-lb="rn" data-a="${esc(l.key)}" data-b="${l.no}" aria-expanded="${open}"><i></i><time>${when(l.runStart)}</time><b>${l.held != null ? 'Paused in the middle' : esc(c.doingLine(l))}</b><span class="lbfx"><em>Run ${l.no}</em></span>${icon('to', 13)}</button>${open ? `<div class="lbrb">${part('Every step', stepsH(l, l.no))}</div>` : liveRows(l) ? `<div class="lbrb lblv"><ol class="lbsteps">${liveRows(l)}</ol></div>` : ''}</article>`;
  }
  const youH = (t) => `<div class="you lbyou"><div>${esc(t.text)}${t.keep || t.to ? `<div class="cards">${t.keep ? 'Every run from here on' : `To: ${esc(t.to)}`}</div>` : ''}</div></div>`;

  // ---- the whole of it, oldest first -----------------------------------------------------------------------------------------
  function talkH(l) {
    const newest = last(l), rows = [...l.runs.map((r) => ({ at: r.t + r.secs * 1000, h: runH(l, r, r === newest) })), ...l.talk.map((t) => ({ at: t.at, h: youH(t) }))].sort((a, b) => a.at - b.at).map((x) => x.h);
    if (l.skips.length && !l.over) { const open = A.skipsOpen || A.bigChat; rows.push(`<div class="lbcard${open ? ' open' : ''}"><button data-lb="skips" aria-expanded="${open}">${icon('skip', 14)}<b>${many(l.skips.length, 'step')} skipped while nobody answered</b><span>${open ? '' : 'Answer'}</span>${icon('to', 13)}</button>${open ? skipsH(l) : ''}</div>`); }
    if (l.asks.length) rows.push(askBox(l)); else if (l.runStart) rows.push(nowH(l));
    else { const n = nowLines(l, true); if (n) rows.push(`<div class="lbsay">${n}</div>`); if (l.next && !l.over && !l.trouble) rows.push(`<p class="lbnext">Next run ${daysOff(l.next) || l.when.k === 'days' ? `${dayWord(l.next)} at ${clock(l.next)}` : `in <b data-left="${esc(l.key)}"></b>`}</p>`); }
    return rows.join('') || `<div class="lbnone">Its first run is next. What it says shows up here.</div>`;
  }

  // ---- the box -------------------------------------------------------------------------------------------------------------------
  const CONN = [['web', () => '⌕', 'Web search', 'Search the web and read pages'], ['browser', () => GLOBE_ICON, 'Browser', 'Click, type and read pages in your browser, with no question'], ['screen', () => '▢', 'Your screen', 'Look at any app’s window; asks once per app']];
  const plusH = (l) => `<div class="mpop conn lbconn" role="menu"><div class="hd">This loop<span>what its runs may use</span></div>${CONN.map(([k, ic, t, d]) => `<div class="row" role="menuitemcheckbox" tabindex="0" aria-checked="${l.conn[k]}" data-lb="flip" data-a="${esc(l.key)}" data-b="${k}"><span class="ic">${ic()}</span><span class="l">${t}</span><span class="sw${l.conn[k] ? ' on' : ''}"></span><span class="d">${d}</span></div>`).join('')}<div class="ft">Counts from its next step · esc closes</div></div>`;
  function footH(l) {
    const say = l.gone ? 'What ran it ended: start it again first' : l.over ? 'It starts again with this' : l.runStart ? 'It reads this at its next step' : 'Its next run starts with this';
    return `${l.standing.length ? `<div class="lbkept"><span>Every run</span>${l.standing.map((s) => `<span class="lbkc" title="${esc(s.text)}"><b>${esc(s.text)}</b><button data-lb="unkeep" data-a="${esc(l.key)}" data-b="${esc(s.id)}" aria-label="Take off: ${esc(s.text)}">${icon('x', 10)}</button></span>`).join('')}</div>` : ''}${A.plus ? plusH(l) : ''}<div class="prompt pbox lbbox"><div class="pconn"><button class="lbplus${A.plus ? ' open' : ''}" data-lb="plus" title="What its runs may use: Web search, Browser, Your screen" aria-label="What its runs may use" aria-haspopup="menu" aria-expanded="${A.plus}">${PLUS_ICON}</button></div><div class="prow"><div class="pin"><textarea rows="1" data-bind="${esc(`words|tell ${l.key}`)}" aria-label="Message this loop" placeholder="${say}" spellcheck="false"${l.gone ? ' disabled' : ''}></textarea></div></div><div class="pbar"><span class="lbseg lbkeep" role="radiogroup" aria-label="How long it counts">${[[false, 'Just once', 'For the run under way, or the next one'], [true, 'Every run', 'Every run from now on, until you take it off']].map(([v, t, d]) => `<button role="radio" aria-checked="${A.keep === v}" class="${A.keep === v ? 'on' : ''}" data-lb="keepit" data-a="${v ? 1 : ''}" title="${d}">${t}</button>`).join('')}</span><button class="send" data-lb="tell" data-a="${esc(l.key)}" aria-label="Send" title="Send (enter)">${SEND_ICON}</button></div></div>`;
  }
  const chatT = (l) => ({ k: 'chat', v: 'chat', c: `lbchat${A.bigChat ? ' big' : ''}`, chat: { key: l.key, l, head: `<h3 class="lbtt">Chat<small>${l.runs.length ? `${many(l.runs.length, 'run')} kept` : ''}</small><span class="sp"></span>${btn(A.bigChat ? 'Smaller' : 'Bigger', 'bigchat', '', { cls: 'lbquiet', tip: A.bigChat ? 'Back beside the model and its sub-agents' : 'The chat over the whole page, beside the controls' })}</h3>`, talk: talkH(l), foot: footH(l) } });

  // The box is as tall as its words, six lines at most, and its arrow lights when there is something to send.
  function size(t) { if (!t) return; t.style.height = '22px'; const h = Math.min(132, Math.max(22, t.scrollHeight)); t.style.height = `${h}px`; t.style.overflowY = t.scrollHeight > 133 ? 'auto' : 'hidden'; t.closest('.lbbox')?.querySelector('.send')?.classList.toggle('ready', Boolean(t.value.trim())); }
  // Its three parts are drawn apart, so what you type and where you read stay; it follows its newest words unless you have gone up.
  function draw(e, { key, l, head, talk, foot }, redraw) {
    if (!e._chat) { e._chat = true; e.innerHTML = '<div class="lbcb"></div><div class="lbtl"></div><div class="lbcf"></div>'; e.children[1].addEventListener('scroll', () => { e._at = e.children[1].scrollTop; e._up = e.children[1].scrollHeight - e.children[1].scrollTop - e.children[1].clientHeight > 40; }); }
    const [h, t, f] = e.children;
    if (e._key !== key) { e._key = key; e._up = false; t._h = null; }
    if (h._h !== head) redraw(h, head);
    if (t._h !== talk) {
      redraw(t, talk);
      for (const x of t.querySelectorAll('[data-tree]')) { const r = l.runs.find((y) => y.n === Number(x.dataset.tree)); if (!r) continue; const a = document.createElement('agent-run'); a.setAttribute('still', ''); x.append(a); a.sync(treeOfRun(l, r)); }
    }
    fillLive(t, l);
    if (f._h !== foot) redraw(f, foot);
    size(f.querySelector('textarea'));
  }
  // Once every tile stands where it goes (one put in another place loses where it was scrolled to): at its newest words, where you were
  // reading, or at the run you opened from its bar or were reading as the chat grew.
  function settle(e) {
    const t = e.children[1], go = e._to && t.querySelector(`[data-run="${e._to}"]`);
    if (go) { e._to = null; e._up = true; t.scrollTop += go.getBoundingClientRect().top - t.getBoundingClientRect().top - 6; e._at = t.scrollTop; }
    else { const to = e._up ? e._at ?? 0 : t.scrollHeight; if (Math.abs(t.scrollTop - to) > 1) t.scrollTop = to; }
  }
  const on = {
    // a run opened or shut; from a bar over the runs, brought into sight too
    // (the run under way grows at its foot, where the chat ends: opened or shut, the chat stays with its newest step, as it does while
    // you read the end of it; scroll up and it holds where you are)
    rn(key, n, _, to = false) { const k = `${key}#${n}`, l = find(key), now = Boolean(l?.runStart) && Number(n) === l.no && !to; A.rn = A.rn === k && !to ? null : k; const e = document.querySelector('.lbchat'); if (e) { e._up = !now; e._at = e.children[1].scrollTop; if (to) e._to = n; } paint(); },
    // a thought or a step's output opened or shut, where you are reading
    stp(k, i) { const id = `${k}#${i}`; A.st[id] = !A.st[id]; const e = document.querySelector('.lbchat'); if (e) { e._up = true; e._at = e.children[1].scrollTop; } paint(); },
    plus() { A.plus = !A.plus; paint(); },
    keepit(v) { A.keep = Boolean(v); paint(); document.querySelector('.lbbox textarea')?.focus({ preventScroll: true }); },
    unkeep(key, id) { const l = find(key); if (l) act(l, { op: 'standing-off', key: id }); },
    skips() { A.skipsOpen = !A.skipsOpen; const e = document.querySelector('.lbchat'); if (e) e._up = false; paint(); },
    bigchat() { const e = document.querySelector('.lbchat'), n = A.rn?.split('#').at(-1); if (e) { e._up = false; if (n) e._to = n; } c.go(() => { A.bigChat = !A.bigChat; }); },
  };
  return { chatT, draw, settle, size, on };
};
