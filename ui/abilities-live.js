// Abilities in the World State pop-up: what the latest reply changed, then a
// card for each ability with what it does, its pros, drawbacks, cost and
// limitations, when it was last used and who knows about it. Its history opens
// in place. The Abilities page draws an ability's history from here too.
import { icon, esc } from './ui.js';
import { ABILITY_LIMITS, knownText, usedText } from './abilities-model.js';
import { validEmbeddedPortrait } from './portrait-model.js';
import { placeText } from './message-place.js';

const upper = text => text.charAt(0).toUpperCase() + text.slice(1);
const STORY_KINDS = ['learned', 'revealed', 'changed', 'lost', 'regained'];
const TONES = { learned: 'up', regained: 'up', lost: 'down' };

// Every kept change of one ability, newest first, with its reason.
export function abilityHistory(ability) {
  const rows = [...ability.history].reverse().map(entry => `<li class="is-${TONES[entry.kind] ?? 'moved'}"><span>${esc(upper(entry.text))}</span><small>${Number.isSafeInteger(entry.at) ? esc(placeText(entry.at, 'Message')) : 'Changed by you'}${entry.reason ? ` · ${esc(upper(entry.reason))}` : ''}</small></li>`);
  return rows.length ? `<ul class="w-log ab-log">${rows.join('')}</ul>` : '';
}
// "Used 3 times, last on 14 May · 17:49", with what for.
export const lastUseText = ability => ability.lastUse ? `${usedText(ability)}${ability.lastUse.why ? `. ${upper(ability.lastUse.why)}` : ''}` : '';
export const listOrText = text => {
  const items = String(text).split('\n').filter(Boolean);
  return items.length > 1 ? `<ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : `<p>${esc(items[0] || '')}</p>`;
};
// What the reply at `latest` did to one ability, in a few words.
function replyChanges(ability, latest) {
  if (!Number.isSafeInteger(latest)) return [];
  const said = ability.history.filter(entry => entry.at === latest && STORY_KINDS.includes(entry.kind))
    .map(entry => ({ kind: entry.kind, text: entry.kind === 'learned' ? 'new' : entry.kind === 'lost' ? entry.text === 'Sealed for now' ? 'sealed for now' : 'lost' : entry.kind === 'regained' ? 'usable again' : entry.text.charAt(0).toLowerCase() + entry.text.slice(1), why: entry.reason || '' }));
  if (ability.lastUse?.at === latest) said.unshift({ kind: 'used', text: 'used', why: ability.lastUse.why || '' });
  return said;
}
export const ABILITY_PARTS = Object.freeze([['pros', 'Pros', 'is-pro'], ['drawbacks', 'Drawbacks', 'is-drawback'], ['cost', 'Cost', 'is-cost'], ['limits', 'Limitations', 'is-limit']]);
function abilityCard(ability, latest) {
  const secret = !ability.everyone && !ability.knownBy.length;
  const about = [ability.type, ability.level].filter(Boolean).join(' · ');
  const facts = [...ABILITY_PARTS.map(([key, label, tone]) => [label, ability[key], tone]), ['Last used', lastUseText(ability), 'is-used']].filter(([, value]) => value);
  // Being added, with nothing since, is no history yet.
  const log = ability.history.some(entry => entry.kind !== 'learned' || entry.reason) ? abilityHistory(ability) : '';
  // The image chosen on the Abilities page; until there is one, a plain icon.
  const own = ability.image && validEmbeddedPortrait(ability.image, ABILITY_LIMITS.image);
  const picture = `<span class="rp-ability-mark${own ? ' has-image' : ''}" aria-hidden="true">${own ? `<img src="${esc(ability.image)}" alt="">` : icon('wand')}</span>`;
  const fresh = replyChanges(ability, latest).length > 0;
  return `<article class="rp-ability${ability.lost ? ' is-lost' : ''}${fresh ? ' is-fresh' : ''}" aria-label="${esc(ability.name)}">
    <header>${picture}<div><h3>${esc(ability.name)}</h3>${about ? `<span class="rp-ability-type">${esc(about)}</span>` : ''}</div>${ability.lost ? `<span class="rp-ability-lost">${ability.sealed ? 'Sealed' : 'Lost'}</span>` : ''}</header>
    <p class="rp-ability-known${secret ? ' is-secret' : ''}">${icon(secret ? 'lock' : 'eye')}<span>${esc(knownText(ability))}</span></p>
    ${ability.does ? `<p class="rp-ability-does">${esc(ability.does)}</p>` : ''}
    ${facts.length ? `<dl>${facts.map(([label, value, tone]) => `<div class="${tone}"><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : ''}
    ${log ? `<details data-rp-keep="ability:${esc(ability.id)}"><summary data-focus-key="ability:${esc(ability.id)}"><span>History</span>${icon('down')}</summary><div class="rp-ability-more">${log}</div></details>` : ''}
  </article>`;
}
// live: { view, tracking, latest, user } from the abilities reader.
export function renderAbilitiesLive(live) {
  const view = live.view, items = [...view.items].sort((a, b) => Number(a.lost) - Number(b.lost));
  const all = items.flatMap(item => replyChanges(item, live.latest).map(change => ({ ...change, name: item.name })));
  // A first fill adds many at once: one line for them all.
  const added = all.filter(change => change.kind === 'learned').length;
  const changes = added > 4 ? [{ kind: 'learned', name: `${added} abilities`, text: 'new' }, ...all.filter(change => change.kind !== 'learned')] : all;
  const secret = items.filter(item => !item.everyone && !item.knownBy.length).length, sealed = items.filter(item => item.lost && item.sealed).length, lost = items.filter(item => item.lost && !item.sealed).length;
  const waiting = live.tracking && view.started === false;
  const empty = waiting ? 'Nothing recorded yet. The next story reply writes down every power your character already has.'
    : live.tracking ? 'No abilities yet. The story adds one when your character learns it, and you can add your own on the Abilities page.' : 'No abilities yet. The story may not add any for this chat, so add them on the Abilities page.';
  const count = [`${items.length} ${items.length === 1 ? 'ability' : 'abilities'}`, secret ? `${secret} secret` : '', sealed ? `${sealed} sealed` : '', lost ? `${lost} lost` : ''].filter(Boolean).join(', ');
  return `${changes.length ? `<section class="rp-inv-changes" aria-label="Changed in the latest reply"><span class="rp-scene-label">${icon('refresh')}This reply</span><ul>${changes.map(change => `<li class="${change.kind === 'lost' ? 'is-loss' : change.kind === 'learned' || change.kind === 'regained' ? 'is-gain' : ''}"${change.why ? ` title="${esc(upper(change.why))}"` : ''}><span>${esc(change.name)}</span><b>${esc(change.text)}</b></li>`).join('')}</ul></section>` : ''}
    <div class="rp-section-label"><span>Your abilities</span><span>${esc(count)}</span></div>
    ${items.length ? `<div class="rp-abilities">${items.map(item => abilityCard(item, live.latest)).join('')}</div>` : `<div class="rp-panel-empty">${esc(empty)}</div>`}
    ${items.length && waiting ? '<p class="rp-panel-caption">The next story reply adds any power your character already has that is missing here, and fills in the parts left empty.</p>' : ''}
    <footer class="rp-panel-foot"><span>${live.tracking ? 'From this chat’s story so far. Change anything on the Abilities page.' : 'Only you change these for this chat.'}</span><button type="button" class="btn btn-sm btn-subtle" data-nav="abilities">${icon('wand')}Manage abilities</button></footer>`;
}
