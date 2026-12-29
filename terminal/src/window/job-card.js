// The job card: a chip over the message box clicked (ui-line.js jobsChipHtml) opens what that background job is doing, on
// a card over the box with a pointer at its chip. A click opens it, never a hover; Esc, its ✕ or a click outside closes it.
// What it is doing comes first, in one sentence (Copying 47% · file 28 of 60 · 1 MB/s · about 1 min left), then its bar, four
// numbers (done, speed, time, left), and three tabs: Now (its last lines and what the Mac sees its processes do, which is
// all a command that prints nothing until it ends has to show), Output (its newest 40 lines) and Details (command, folder,
// start, processes). While it is open the app sends the job again each second (bridge.mjs 'job-detail', read without
// marking a line seen, so the model's next look still gets them all). Stop asks first; a job that ended keeps its card
// open, saying how it ended, and its chip until the chip's ✕ (or Remove from the list here). Ask puts "How is job2
// going?" to hearth code as a typed message.
window.JobCard = (() => {
  const J = { open: null, d: null, confirm: false, tab: 'now', html: '' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clock = (ms) => { const t = Math.max(0, Math.round(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60; return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') : m + ':' + String(s).padStart(2, '0'); };
  const dur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); if (s < 60) return s + ' s'; const m = Math.floor(s / 60); return m < 60 ? m + ' min ' + (s % 60) + ' s' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  const bytes = (n) => { if (n == null) return ''; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0, v = n; while (v >= 1000 && i < u.length - 1) { v /= 1024; i++; } return (v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)) + ' ' + u[i]; };
  const rate = (n) => (n == null ? '' : bytes(n) + '/s');
  // a speed as the command printed it ("514.82KB/s", "20.3M"), said the window's way: "515 KB/s"
  const speed = (t) => { const m = /([\d.]+)\s*([kKMGT]?)i?B?(?:\/s)?/.exec(String(t ?? '')); return m ? rate(parseFloat(m[1]) * { '': 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 }[m[2].toUpperCase()]) : String(t ?? ''); };
  const when = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  // how a job stands: run (still going), ok (ended, exit 0), bad (ended otherwise), stopped (by you, or the window closing)
  const stateOf = (j) => (!j?.ended ? 'run' : j.stopped ? 'stopped' : j.code === 0 ? 'ok' : 'bad');
  const lastLine = (d) => [...(d?.lines ?? [])].reverse().find((l) => l.trim()) ?? '';
  // a line that reads as a problem (an error, a failed test, an unknown option), never "0 fail" or "--ignore-errors"
  const BAD = /^\s*✗|\berror\b|\bfailed\b|^\s*[1-9]\d* fail\b|^\(fail\)|unrecognized|not found|no such file|permission denied|refused/i;
  const isBad = (l) => BAD.test(l);
  // why it failed: the first line that reads as a problem (rsync's "unrecognized option" heads its usage), else its last
  const whyLine = (d) => (d?.lines ?? []).find(isBad) ?? lastLine(d);
  // how long is left: the command's own time, or about, from the files done so far (rsync --progress names none for the whole copy)
  const leftOf = (d) => {
    const p = d?.progress;
    if (!p || d.ended) return null;
    if (p.left && !/^0?0:00(:00)?$/.test(p.left)) return { text: p.left.replace(/^0(\d):/, '$1:'), about: false };
    if (p.files && p.files.done >= 3 && p.files.total > p.files.done) return { text: dur(((Date.now() - d.started) / p.files.done) * (p.files.total - p.files.done)), about: true };
    return null;
  };
  // what its processes do: names, CPU, memory, network (job-look.mjs activityOf)
  const actOf = (a) => {
    if (!a) return '';
    const names = [...new Set(a.procs.map((p) => p.name))].map((n) => { const k = a.procs.filter((p) => p.name === n).length; return k > 1 ? n + ' ×' + k : n; }).join(', ');
    const parts = [names || 'no process of its own', a.cpu + '% CPU', bytes(a.mem) + ' memory'];
    if (a.net) parts.push(a.net.inRate != null && a.net.inRate > (a.net.outRate ?? 0) ? 'receiving ' + rate(a.net.inRate) + ' (' + bytes(a.net.in) + ' so far)' : a.net.outRate ? 'sending ' + rate(a.net.outRate) + ' (' + bytes(a.net.out) + ' so far)' : bytes(a.net.in + a.net.out) + ' over the network');
    return parts.join(' · ');
  };
  // the one fact that says a quiet job is alive: what it moves over the network, else its CPU
  const pulse = (a) => (!a ? '' : a.net && (a.net.inRate || a.net.outRate) ? (a.net.inRate >= (a.net.outRate ?? 0) ? 'receiving ' + rate(a.net.inRate) : 'sending ' + rate(a.net.outRate)) : a.procs.length ? a.cpu + '% CPU' : '');
  // who stopped it (jobs.mjs stop's by)
  const stopper = (d) => ({ you: 'by you', model: 'by hearth code' }[d.stopped] ?? 'when the window closed');
  // what it is doing, in plain words: { verb, text, tone }
  function say(d) {
    const ran = (d.ended ?? Date.now()) - d.started, st = stateOf(d), p = d.progress;
    if (st === 'ok') return { verb: 'Finished', text: (d.helper ? 'after ' : 'exit 0 after ') + dur(ran), tone: 'ok' };
    if (st === 'stopped') return { verb: 'Stopped', text: stopper(d) + ' after ' + dur(ran), tone: 'stopped' };
    if (st === 'bad') return { verb: 'Failed', text: (d.helper ? 'after ' : 'exit ' + (d.code ?? '?') + ' after ') + dur(ran) + (whyLine(d) ? ': ' + whyLine(d).trim() : ''), tone: 'bad' };
    if (d.helper) return { verb: 'Working', text: (d.lines ?? []).length ? 'step ' + d.lines.length + ': ' + lastLine(d).replace(/^[⏺✗]\s*/, '') : 'starting', tone: 'run' };
    const left = leftOf(d), lt = left ? ' · ' + (left.about ? 'about ' : '') + left.text + ' left' : '';
    if (p?.from === 'rsync') return { verb: 'Copying', text: p.pct + '%' + (p.files ? ' · file ' + Math.min(p.files.total, p.files.done + 1) + ' of ' + p.files.total : '') + ' · ' + speed(p.rate) + lt, tone: 'run' };
    if (p?.from === 'curl') return { verb: 'Downloading', text: p.pct + '% · ' + bytes(p.done) + ' of ' + bytes(p.total) + ' · ' + speed(p.rate) + lt, tone: 'run' };
    if (p?.from === 'tests') return { verb: 'Testing', text: many(p.pass, 'test') + ' passed' + (p.fail ? ', ' + p.fail + ' failed' : '') + ' so far', tone: p.fail ? 'bad' : 'run' };
    if (p?.pct != null) return { verb: 'Working', text: p.pct + '% done' + lt, tone: 'run' };
    const a = pulse(d.activity);
    if (!(d.lines ?? []).length) return { verb: 'Working quietly', text: 'nothing printed in ' + dur(ran) + (a ? ' · ' + a : ''), tone: 'run' };
    const quiet = d.lastOut ? Date.now() - d.lastOut : 0;
    if (quiet > 15000) return { verb: 'Quiet', text: 'last printed ' + dur(quiet) + ' ago' + (a ? ' · ' + a : ''), tone: 'run' };
    return { verb: 'Printing', text: lastLine(d), tone: 'run' };
  }

  const tile = (k, v, sub) => '<div class="tl"><span class="k">' + esc(k) + '</span><b>' + esc(v || '—') + '</b>' + (sub ? '<span class="s">' + esc(sub) + '</span>' : '') + '</div>';
  const pre = (ls, cls) => '<pre class="jcout ' + cls + '">' + ls.map((l) => (isBad(l) ? '<span class="er">' + esc(l) + '</span>' : esc(l))).join('\n') + '</pre>';
  function cardHtml(d) {
    const row = (S.last?.jobsAll ?? []).find((x) => x.id === J.open) || {};
    const about = d?.description || d?.about || row.about || '';
    let h = '<span class="nb"></span><div class="h2"><span class="id">' + esc(J.open) + '</span><span class="ab" title="' + esc(about) + '">' + esc(about) + '</span><button class="x" data-jca="close" aria-label="Close (esc)">✕</button></div>';
    if (!d) return h + '<div class="ld">Reading what it printed…</div>';
    const s = stateOf(d), w = say(d), p = d.progress, left = leftOf(d), a = d.activity, lines = d.lines ?? [], n = lines.length;
    const ran = (d.ended ?? Date.now()) - d.started;
    h += '<div class="big ' + w.tone + '"><b>' + esc(w.verb) + '</b>' + (w.text ? '<span>' + esc(w.text) + '</span>' : '') + '</div>';
    if (p?.pct != null || s !== 'run') h += '<div class="bar ' + s + '"><i style="width:' + (s === 'ok' ? 100 : Math.max(1, Math.min(100, p?.pct ?? 100))) + '%"></i></div>';
    // four numbers: what is done (or how it ended), how fast (what it printed, once ended), how long, what is left
    const done = d.helper ? many(n, 'step') : p?.files ? p.files.done + ' of ' + p.files.total + ' files' : p?.from === 'curl' ? bytes(p.done) : p?.from === 'tests' ? p.pass + ' passed' : a?.net ? bytes(a.net.in + a.net.out) : p?.pct != null ? p.pct + '%' : many(n, 'line');
    const first = s !== 'run' && !d.helper && !p ? tile('Exit code', d.stopped ? 'stopped' : String(d.code ?? '?'), d.code === 0 ? 'it went fine' : d.stopped ? stopper(d) : 'it went wrong')
      : tile(d.helper ? 'Steps' : 'Done', done, p?.filePct != null && s === 'run' ? 'this file ' + p.filePct + '%' : '');
    // a network speed is measured between two looks: the first says so
    const fast = s !== 'run' ? null : (p?.rate && speed(p.rate)) || (a?.net ? (a.net.inRate == null && a.net.outRate == null ? 'measuring…' : rate(Math.max(a.net.inRate ?? 0, a.net.outRate ?? 0))) : a ? a.cpu + '% CPU' : '');
    // a helper at work: how long since its last step (it has no speed)
    const second = d.helper && s === 'run' ? tile('Last step', d.lastOut ? dur(Date.now() - d.lastOut) + ' ago' : '—', n ? '' : 'none yet') : fast == null ? tile('Printed', d.helper ? many(n, 'step') : bytes(d.printed), n ? many(n, 'line') + ' kept' : 'nothing')
      : tile(p?.rate || a?.net ? 'Speed' : 'Load', fast, a?.net && !p && (a.net.inRate || a.net.outRate) ? ((a.net.inRate ?? 0) >= (a.net.outRate ?? 0) ? 'receiving' : 'sending') : '');
    h += '<div class="tiles">' + first + second + tile(s === 'run' ? 'Running' : 'Took', clock(ran), 'since ' + when(d.started))
      + tile('Left', s !== 'run' ? (s === 'ok' ? 'nothing' : '—') : left ? (left.about ? '~' : '') + left.text : '', s === 'run' && !left ? 'no total known' : left?.about ? 'from the files so far' : '') + '</div>';
    h += '<div class="tabs" role="tablist">' + [['now', 'Now'], ['out', 'Output' + (n ? ' · ' + n : '')], ['info', 'Details']].map(([k, t]) => '<button role="tab" aria-selected="' + (J.tab === k) + '" data-jca="tab" data-tab="' + k + '">' + t + '</button>').join('') + '</div>';
    if (J.tab === 'out') h += n ? pre(lines, 'all') : '<div class="jcout none">Nothing printed yet.</div>';
    else if (J.tab === 'info') {
      const r = (k, v) => (v ? '<div class="r"><span class="k">' + esc(k) + '</span><span class="v">' + v + '</span></div>' : '');
      h += '<div class="info">' + (d.helper ? r('What', 'a sub agent working in the background') : r('Command', '<code>' + esc(d.command) + '</code>') + r('Folder', esc(d.cwd || '')))
        + r('Started', esc(when(d.started)) + (d.ended ? ' · ended ' + esc(when(d.ended)) : '')) + r('Process', d.pid ? 'pid ' + d.pid : '')
        + (a ? r('Processes', a.procs.map((x) => esc(x.name) + ' <span class="f">' + x.pid + ' · ' + x.cpu + '% · ' + esc(bytes(x.mem)) + '</span>').join('<br>')) : '')
        + r('Printed', esc(bytes(d.printed)) + (d.lastOut ? ' · last at ' + esc(when(d.lastOut)) : '')) + '</div>';
    } else {
      h += n ? '<div class="lbl">Its last lines</div>' + pre(lines.slice(-3), 'few') : '<div class="jcout none">' + (s === 'run' ? 'It has printed nothing yet. Some commands say nothing until they end (rsync --stats, curl -s).' : 'It printed nothing.') + '</div>';
      if (a) h += '<div class="lbl">What the Mac sees it doing</div><div class="act">' + esc(actOf(a)) + '</div>';
      if (d.report) h += '<div class="lbl">Its report</div><div class="act">' + esc(d.report) + '</div>';
    }
    h += '<div class="ft">';
    if (J.confirm) h += '<span class="q">Stop ' + esc(d.id) + '? It stops partway: what it has done so far stays, the rest is not done.</span><button class="b" data-jca="stop-no">Cancel</button><button class="b red" data-jca="stop-yes">Stop it</button>';
    else h += '<button class="b" data-jca="ask">Ask hearth code</button><button class="b" data-jca="copy"' + (n ? '' : ' disabled') + '>Copy output</button><span class="sp"></span>' + (s === 'run' ? '<button class="b red" data-jca="stop">Stop</button>' : '<button class="b" data-jca="remove">Remove from the list</button>');
    return h + '</div>';
  }

  // over the chip clicked: its left edge, at most 600 px wide, kept inside the chat box; the pointer over the chip
  function place(el) {
    const st = document.getElementById('status'), pf = document.getElementById('pframe');
    if (!st || !pf || st.hidden) return;
    const s = st.getBoundingClientRect(), f = pf.getBoundingClientRect(), chip = document.querySelector('[data-jcchip="' + J.open + '"]')?.getBoundingClientRect();
    const width = Math.min(600, f.width - 8, innerWidth - 16), left = Math.max(8, Math.max(f.left, Math.min((chip?.left ?? f.left) - 6, f.left + f.width - 8 - width)));
    el.style.left = left + 'px'; el.style.width = width + 'px';
    el.style.bottom = Math.max(8, innerHeight - s.top + 8) + 'px';
    el.style.maxHeight = Math.max(220, s.top - 128) + 'px';
    el.style.setProperty('--nb', (chip ? Math.max(14, Math.min(width - 24, chip.left - left + 14)) : 24) + 'px');
    el.classList.toggle('nochip', !chip);
  }
  function draw() {
    if (!J.open) return;
    let el = document.getElementById('jcard');
    if (!el) { el = document.createElement('div'); el.id = 'jcard'; el.className = 'jcard'; el.setAttribute('role', 'dialog'); document.body.appendChild(el); }
    el.setAttribute('aria-label', 'Background job ' + J.open);
    const h = cardHtml(J.d);
    if (h !== J.html) {
      // the output follows its end unless it was scrolled up: then it stays where it was left
      const out = el.querySelector('.jcout.all'), atEnd = !out || out.scrollTop + out.clientHeight >= out.scrollHeight - 6, top = out?.scrollTop ?? 0;
      J.html = h; el.innerHTML = h;
      const o2 = el.querySelector('.jcout.all'); if (o2) o2.scrollTop = atEnd ? o2.scrollHeight : top;
    }
    place(el);
  }
  const ask = (id) => send({ t: 'act', do: 'job-detail', id });
  const chips = () => { if (typeof putStatus === 'function' && typeof statusHtml === 'function' && S.last) putStatus(statusHtml(S.last.live || {})); };
  function open(id) { J.open = id; J.d = null; J.confirm = false; J.tab = 'now'; J.html = ''; ask(id); draw(); chips(); }
  function close() { if (!J.open) return; J.open = null; J.d = null; J.confirm = false; J.html = ''; document.getElementById('jcard')?.remove(); chips(); }
  // the app's answer (ui-line.js 'job-detail'): null when the job is no longer there
  function got(id, d) { if (id !== J.open) return; if (!d) { close(); return; } J.d = d; draw(); }
  // each second while it is open: the job again, and its clock
  setInterval(() => { if (J.open) { ask(J.open); draw(); } }, 1000);
  addEventListener('resize', () => { const el = document.getElementById('jcard'); if (el) place(el); });

  // first, before the window's own clicks: a chip, its ✕, the card's buttons; a click anywhere else closes the card and goes on
  document.addEventListener('click', (e) => {
    const t = e.target;
    const x = t.closest?.('[data-jcx]');
    if (x) { e.stopPropagation(); e.preventDefault(); if (J.open === x.dataset.jcx) close(); send({ t: 'act', do: 'job-dismiss', id: x.dataset.jcx }); return; }
    const c = t.closest?.('[data-jcchip]');
    if (c) { e.stopPropagation(); e.preventDefault(); if (J.open === c.dataset.jcchip) close(); else open(c.dataset.jcchip); return; }
    if (!t.closest?.('#jcard')) { close(); return; }
    e.stopPropagation();
    const b = t.closest('[data-jca]'), a = b?.dataset.jca, d = J.d;
    if (!b || b.disabled) return;
    if (a === 'close') close();
    else if (a === 'stop') { J.confirm = true; draw(); }
    else if (a === 'stop-no') { J.confirm = false; draw(); }
    else if (a === 'stop-yes') { J.confirm = false; send({ t: 'act', do: 'job-stop', id: J.open }); draw(); setTimeout(() => J.open && ask(J.open), 300); }
    else if (a === 'remove') { const id = J.open; close(); send({ t: 'act', do: 'job-dismiss', id }); }
    else if (a === 'copy' && d) { send({ t: 'act', do: 'copy', text: (d.lines ?? []).join('\n') }); toast('Copied the last ' + many((d.lines ?? []).length, 'line') + ' of ' + d.id); }
    else if (a === 'ask' && d) { const q = 'How is ' + d.id + ' going?'; send({ t: 'act', do: 'say', text: q }); toast('Asked hearth code: “' + q + '”'); close(); }
    else if (a === 'tab') { J.tab = b.dataset.tab; draw(); }
  }, true);
  // Esc closes the card (or takes back its Stop question) and goes no further: it never stops a reply as well
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || !J.open) return; e.preventDefault(); e.stopPropagation(); if (J.confirm) { J.confirm = false; draw(); } else close(); }, true);

  return { openId: () => J.open, got, close, stateOf, dur };
})();
