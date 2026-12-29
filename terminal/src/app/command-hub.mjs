// The Command Center: one entry of the window's rail opens this page, a card for each place to set up, with how it is
// standing. The cards are drawn
// here; each one's state is read in the browser from that page's own JSON (no endpoint of its own), and a click opens
// the place the old rail entry opened (the window's frame is told by postMessage; places.js takes only these).
import pageHtml from './command.html' with { type: 'text' };
import { esc } from '../shared/escape.mjs';

const ic = (d) => '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';

// name, what it is (the design's words), the window's place (its rail id, or the slash command), the JSON its state is
// read from, and its own page on this hub (opened when the page is not in the window).
export const CARDS = [
  { group: 'Set up', name: 'Connections', sub: 'Every service, key and tool, and how each is standing', place: '/connections', json: null, href: null,
    ic: '<path d="M3 6h9.5l-2.5-2.5M13 10H3.5L6 12.5"/>' },
  { group: 'Set up', name: 'Profiles', sub: 'Which server and model each AI, task type and skill uses', place: 'p:profiles', json: '/profiles.json', href: '/profiles',
    ic: '<circle cx="8" cy="5.5" r="2.5"/><path d="M3.5 13.5c.8-2.5 2.5-3.5 4.5-3.5s3.7 1 4.5 3.5"/>' },
  { group: 'Set up', name: 'Instructions', sub: 'AGENTS.md, TOOLS.md, SKILLS.md and the remote set', place: 'p:instructions', json: '/instructions.json', href: '/instructions',
    ic: '<path d="M4 3h8M4 6.5h8M4 10h5M4 13.5h6"/>' },
  { group: 'Set up', name: 'hearth models', sub: 'The models on hearth, your key, and how each is', place: 'p:remote', json: '/remote.json', href: '/remote',
    ic: '<circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11M8 2.5c1.8 1.8 1.8 9.2 0 11M8 2.5c-1.8 1.8-1.8 9.2 0 11"/>' },
];

function cardHtml(c) {
  return '<article class="card" tabindex="0" role="button" data-place="' + esc(c.place) + '"' + (c.json ? ' data-json="' + esc(c.json) + '"' : '') + (c.href ? ' data-href="' + esc(c.href) + '"' : '')
    + ' title="Open ' + esc(c.name) + '">'
    + '<div class="c-top"><span class="c-ic">' + ic(c.ic) + '</span><h3>' + esc(c.name) + '</h3><i class="c-dot neutral"></i></div>'
    + '<p class="c-sub">' + esc(c.sub) + '</p>'
    + '<p class="c-state"><span class="n">' + (c.json ? 'loading…' : 'opens ' + esc(c.place)) + '</span></p>'
    + '<span class="go">Go →</span></article>';
}

function commandPage() {
  const groups = [...new Set(CARDS.map((c) => c.group))].map((g) => {
    const cards = CARDS.filter((c) => c.group === g);
    return '<section class="group"><h2>' + esc(g) + ' <span class="n">' + cards.length + '</span></h2><div class="grid">' + cards.map(cardHtml).join('') + '</div></section>';
  }).join('\n');
  return pageHtml.replace('<!--CARDS-->', groups);
}

export function commandRoute(url) {
  return new Response(commandPage(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
