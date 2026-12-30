// The red notice under a reply that made people think worse of you: one pane of cracked glass with
// everything that reply did (ui/infamy.js). A title is named; a bounty and deeds are only hinted at,
// for you to find out about in the story or on the Fame & Infamy page, which its last line opens.
// paneOf() writes the green one too (ui/fame-notice.js).
// Pure: no DOM, no host. host-character-state.js puts it under the reply.
import { listed, sayingsOf } from './infamy.js';
import { esc } from './ui.js';

const SKULL = 'M24 3C12 3 4.5 11 4.5 21.3c0 5.8 2.4 9.7 5.9 12.2 1.1.8 1.6 1.7 1.6 3V41c0 1.8 1.3 3 3 3h18c1.7 0 3-1.2 3-3v-4.5c0-1.3.5-2.2 1.6-3 3.5-2.5 5.9-6.4 5.9-12.2C43.5 11 36 3 24 3z';
const skull = `<svg class="radiance-infamy-skull" viewBox="0 0 48 47" aria-hidden="true"><path d="${SKULL}"/><path fill-rule="evenodd" d="${SKULL}M15.3 19.2c3.3 0 5.6 1.9 5.6 4.8 0 3.3-2.6 5.5-6 5.5-2.9 0-4.9-1.9-4.9-4.8 0-3 2-5.5 5.3-5.5zm17.4 0c3.3 0 5.3 2.5 5.3 5.5 0 2.9-2 4.8-4.9 4.8-3.4 0-6-2.2-6-5.5 0-2.9 2.3-4.8 5.6-4.8zM24 28.2l2.9 5.2c.3.6-.1 1.2-.8 1.2h-4.2c-.7 0-1.1-.6-.8-1.2zM17.7 38.5h1.3V44h-1.3zm5.6 0h1.4V44h-1.4zm5.7 0h1.3V44H29z"/><path d="M31 4.500l-4.500 5.500 2.500 3-3 4.500"/></svg>`;
const bone = '<svg class="radiance-infamy-bone" viewBox="0 0 64 20" aria-hidden="true"><path d="M11 7.4C9.5 3.7 3 3.4 2.5 7.4c-.2 1.5.5 2.2 1.4 2.6-.9.4-1.6 1.1-1.4 2.6.5 4 7 3.7 8.5 0h42c1.5 3.7 8 4 8.5 0 .2-1.5-.5-2.2-1.4-2.6.9-.4 1.6-1.1 1.4-2.6-.5-4-7-3.7-8.5 0z"/></svg>';
const cap = text => text.charAt(0).toUpperCase() + text.slice(1);
const strong = text => `<b>${esc(text)}</b>`;
// A line of ui/infamy.js in words, with the names in it.
const inWords = line => esc(sayingsOf(line)?.[line.say]?.[0] ?? '').replace(/\{(who|org|name|title)\}/g, (_, name, at) => name === 'title' ? `<strong>${esc(line.title)}</strong>` : strong(name === 'org' ? line.organization : name === 'name' ? line.name : at ? line.group : cap(line.group)));

// What a pane says: the titles first, then the rest, then the line that opens the page.
// start, sees: the words around the names. ending(highest): what follows, by whether no title is higher.
export function paneOf(lines, { start, sees, highest, ending }) {
  const titles = lines.filter(line => line.kind === 'title'), shown = titles.slice(0, 3), names = [...new Set(shown.map(line => line.title))];
  // More than three at once are counted: "A, B, C and 2 other groups".
  const inAll = title => { const named = shown.filter(line => line.title === title), more = titles.filter(line => line.title === title).length - named.length; return listed([...named.map(line => strong(line.group)), ...(more ? [more === 1 ? 'one other group' : `${more} other groups`] : [])]); };
  const said = names.map(title => `${inAll(title)} ${sees} <strong>${esc(title)}</strong>`);
  const first = said.length ? `<p class="is-title">${start} ${listed(said)}. ${ending(titles.some(line => line.title === highest))}</p>` : '';
  const rest = lines.filter(line => line.kind !== 'title').slice(0, 6).map(line => `<p>${inWords(line)}</p>`).join('');
  return `<div>${first}${rest}<button type="button" data-nav="reputation">Open the Fame/Infamy tab in the extension to view more details.</button></div>`;
}

// turn: what one reply did, as { key, lines }.
export function renderInfamyNotice(turn) {
  const lines = (turn?.lines ?? []).filter(line => !line.good);
  return lines.length ? `<div class="radiance-infamy-notice">${bone}${paneOf(lines, { start: 'Due to your recent choices,', sees: 'see you as', highest: 'Widely condemned',
    ending: highest => highest ? 'You have reached a point beyond return.' : 'Resume your actions, and you may reach a point beyond return.' })}${bone}${skull}</div>` : '';
}
