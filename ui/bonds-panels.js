// The Bonds page: how each other character feels about the player, with every
// change, its reason, and how much of it counted. Shows the author's stored
// values plus, while Bonds is on, what this chat's story replies changed
// (see bonds-model.js). The author's first edit takes the story's changes so
// far into the stored values.
import { icon as sharedIcon, esc, card, badge, get, initialOf, switchRow } from './ui.js';
import {
  BONDS_ABSORBED_MAX, BONDS_LIMITS, LIMIT_TEXT, STEPS, baseOf, bondFields, bondsPrompt, bondsValues, trimLog,
  dropBondFields, isCalled, isRaised, joinPeople, leastMissed, normalizeBondPeople, projectBonds, renameBondFields, scaleBondFields, setAside, shown, shownFields, shownPeople, signed, startingPeople, storedBonds, valueOf,
} from './bonds-model.js';
import { STANDING, STANDING_RULES, STANDING_TITLES, TITLE_MAX, normalizeStanding, renderStanding, standingOf, titleRange } from './standing.js';
import { TRACKER_NAMES, isClear, meaningOf, meaningShown, nameProblem } from './bond-trackers.js';
import { sameName } from './world-model.js';
import { worldView } from './world-panels.js';
import { keepsCast } from './world-model.js';
import { systemOn } from './systems.js';
import { remade, sinceLast, takeReplies } from './last-reply.js';
import { alsoOf } from './story-names.js';
import { alsoField, alsoKept, keptName, openJoinConfirm, openJoinPicker } from './join-entries.js';
import { openAskers, questsProjection, questsTracked } from './quest-tracking.js';
import { placeText } from './message-place.js';

const icon = name => sharedIcon(({ edit: 'pen', x: 'close' })[name] || name);
const btn = (label, action, extra = '', className = 'btn') => `<button type="button" class="${esc(className)}" data-action="${esc(action)}" ${extra}>${label}</button>`;
const note = (text, tone = '') => `<div class="s-note ${esc(tone)}">${icon('info')}<span>${text}</span></div>`;
const footer = (label, action, extra = '') => btn('Cancel', 'close-modal', '', 'btn secondary') + btn(label, action, extra, 'btn primary');
const dialogOf = el => el.closest('dialog') || document.querySelector('dialog[open]') || el.closest('[role="dialog"]') || document;
const read = (root, name) => (root.querySelector(`[name="${esc(name)}"]`)?.value?.trim() || '').slice(0, 65536);
const fold = text => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const nameAttr = name => `data-name="${esc(name)}"`;
const focusAttr = (...parts) => `data-focus-key="${esc(['bonds', ...parts].map(part => fold(part)).join(':'))}"`;
function settleFocus(keys) {
  const doc = globalThis.document;
  if (!doc?.querySelector) return;
  const active = doc.activeElement;
  if (active && active !== doc.body && active.isConnected && !active.closest?.('dialog')) return;
  const quote = value => globalThis.CSS?.escape ? CSS.escape(value) : value.replace(/["\\]/g, '\\$&');
  for (const key of keys) {
    const node = doc.querySelector(`#app [data-focus-key="${quote(['bonds', ...key].map(part => fold(part)).join(':'))}"]`);
    if (node && !node.disabled && node.getClientRects?.().length) { node.focus(); return; }
  }
  doc.getElementById('page-content')?.focus({ preventScroll: true });
}
function changed(api, message, focus = []) { api.changed(); api.render(); settleFocus(focus); if (message) api.toast(message); }

// ------------------------------------------------------------------ view --
const enabled = state => systemOn(state.values, 'bonds');
const worldOn = state => systemOn(state.values, 'world');
// The player's own trackers; the page also shows Standing (shownFields), which is set up apart.
export const bondsFieldsOf = state => bondFields(get(state, 'blockFields.bonds', []), baseOf(state.values));
// Without an open chat the page sets up the trackers; there are no people yet.
const noChat = state => state.host?.hasChat === false;
function bondsReplies(state) {
  if (!state.nativeMode || !enabled(state) || noChat(state)) return [];
  const replies = state.host?.bonds?.replies;
  return Array.isArray(replies) ? replies : [];
}
// null while nothing is counted: a paused tracker keeps what it has.
const told = (state, replies) => state.nativeMode && enabled(state) && Array.isArray(state.host?.bonds?.replies) ? replies : null;
const userName = state => { const name = state.host?.bonds?.user ?? state.host?.worldState?.user; return typeof name === 'string' && name.trim() ? name.trim() : ''; };
// Bonds as shown: stored values plus this chat's story changes.
export function bondsView(state, replies = bondsReplies(state)) {
  const user = userName(state);
  state = { nativeMode: state.nativeMode, values: sinceLast(state.values, 'bonds', told(state, replies)) };
  return projectBonds(storedBonds(state.values), replies, { fields: get(state, 'blockFields.bonds', []), absorbed: get(state, 'bonds.absorbed', []), playerNames: user ? [user] : [],
    tail: { index: get(state, 'bonds.tailIndex', -1), keys: get(state, 'bonds.tailKeys', []) } });
}
// Whether the World State says who is in the scene; with that part off it only holds who was there last.
const castOn = state => worldOn(state) && keepsCast(state.values);
// Who is in the scene now, from the World State; nobody while that is off.
function castOf(state) {
  if (!castOn(state)) return [];
  try { return worldView(state).cast; } catch { return []; }
}
export function presentNames(state, cast = castOf(state)) {
  return cast.filter(person => person.present).map(person => person.name);
}
// People the story has met who have no bond yet.
export function metPeople(state, view, cast = castOf(state)) {
  try { return startingPeople(view.people, cast); } catch { return []; }
}
// Who is left out: people met in passing (see setAside).
const chatAt = state => state.host?.bonds?.reply ?? null;
const askersOf = state => () => questsTracked(state.values) ? openAskers(questsProjection(state).records) : [];
const leftOut = (state, view, here = presentNames(state)) => setAside(view.people, view.tracked, { at: noChat(state) ? null : chatAt(state), here, askers: askersOf(state) });
// The author's own change takes everything the story has done so far into
// the stored values. Those replies then count once, even after a swipe.
export function absorbBonds(api) {
  const replies = bondsReplies(api.state), view = bondsView(api.state, replies), v = api.state.values;
  Object.assign(v, takeReplies(v, 'bonds', told(api.state, replies), list => bondsValues(bondsView(api.state, list)), BONDS_ABSORBED_MAX), replies.length ? bondsValues(view) : null);
  return view;
}
// What the newest reply had changed is noted in the names and scales of then; it follows a change of them.
function carryLastReply(values, carry) {
  const before = values['bonds.before'], people = before?.values?.['bonds.people'];
  if (people) values['bonds.before'] = { ...before, values: { ...before.values, 'bonds.people': { had: carry(people.had), was: carry(people.was) } } };
}
// The message a change of your own is written down at.
const lastPlace = (api, view) => Math.max(0, ...view.people.flatMap(entry => entry.log.map(item => item.at)), view.lastUpdate || 0, api.state.host?.bonds?.reply || 0);
function save(api, view, message, focus) {
  Object.assign(api.state.values, bondsValues(view));
  api.closeModal();
  changed(api, message, focus);
}

// ------------------------------------------------------------- rendering --
const EVENT_TEXT = {
  'people-full': at => `Reply ${at} named someone new while ${BONDS_LIMITS.people} people were already tracked, so they were left out. Remove someone you no longer meet.`,
  'known-late': at => `Reply ${at} gave first numbers to someone who already has theirs, so they were left out.`,
  replaced: at => `Reply ${at} changed after your last edit. Its Bonds changes were already counted, so they are not counted again.`,
};
const inWords = names => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
function trackingStatus(state, view, aside) {
  if (!view.fields.length) return note('Bonds has no trackers yet, so there is nothing to track. Add the first one with Edit trackers below.');
  if (noChat(state)) return note(state.host.sharing ? 'These trackers are used with every bot and chat. Open a chat to see how its people feel about you.' : 'Every new chat starts with these trackers. Chats you have already used keep their own.');
  if (!state.host) return note('In a chat with the Radiance Within preset selected, each story reply receives these bonds and reports what changed and why. This page shows sample people.');
  const left = aside.length ? `${aside.length} ${aside.length === 1 ? 'person' : 'people'} you only met in passing ${aside.length === 1 ? 'is' : 'are'} left out until you meet them again${aside.length <= 3 ? `: ${inWords(aside.map(person => person.name))}` : ''}.` : '';
  if (state.host.releaseStatus?.state === 'not-selected') return note(esc(['Bonds is on, but the Radiance Within preset is not selected in SillyTavern, so story replies do not receive it yet.', left].filter(Boolean).join(' ')));
  const lines = [`Tracking this chat${view.lastUpdate != null ? `: last change in reply ${view.lastUpdate}` : ''}.`];
  if (left) lines.push(left);
  const last = view.events.at(-1);
  if (last && EVENT_TEXT[last.kind]) lines.push(EVENT_TEXT[last.kind](last.at));
  if (view.limited) lines.push(`${view.limited} ${view.limited === 1 ? 'change was partly' : 'changes were partly'} held back, because feelings do not move that far at once.`);
  const held = view.held.at(-1);
  if (held) lines.push(`Latest: reply ${held.at} asked ${held.field} ${signed(held.requested)} for ${held.name}, and none of it counted because ${LIMIT_TEXT[held.limit] || LIMIT_TEXT.budget}.`);
  if (view.unexplained) lines.push(`${view.unexplained} ${view.unexplained === 1 ? 'change came' : 'changes came'} without a reason, so ${view.unexplained === 1 ? 'it was' : 'they were'} not counted.`);
  if (view.dropped) lines.push(`${view.dropped} ${view.dropped === 1 ? 'line was' : 'lines were'} left out: about you, for a tracker Bonds does not have, or unreadable.`);
  return note(esc(lines.join(' ')));
}
const promptButton = `<div class="s-card-actions">${btn(`${icon('eye')} See what the AI receives`, 'bonds:prompt', '', 'btn secondary')}</div>`;

function meter(field, value) {
  if (value === null) return `<div class="b-meter b-plain"><div class="b-meter-head"><span>${esc(field.label)}</span><strong class="b-unset">Not set</strong></div></div>`;
  if (field.type === 'meter') {
    const percent = Math.max(0, Math.min(100, value / field.max * 100));
    return `<div class="b-meter"><div class="b-meter-head"><span>${esc(field.label)}</span><strong>${esc(shown(Math.round(value * 10) / 10))}<small> / ${esc(field.max)}</small></strong></div><div class="b-track" role="meter" aria-label="${esc(field.label)}" aria-valuemin="0" aria-valuemax="${esc(field.max)}" aria-valuenow="${esc(Math.round(value))}"><span style="width:${percent}%"></span></div></div>`;
  }
  return `<div class="b-meter b-plain"><div class="b-meter-head"><span>${esc(field.label)}</span><strong>${esc(field.type === 'number' ? shown(Math.round(value * 10) / 10) : value || 'Not set')}</strong></div></div>`;
}
export function changeText(entry) {
  if (entry.kind === 'known') return entry.text ? `First numbers: ${entry.text}` : 'Met you again';
  if (entry.kind === 'set') return `${entry.field} became ${entry.text || ''}`;
  if (entry.kind === 'edit' && !entry.field) return entry.text || 'Set by you';
  if (entry.kind === 'edit') { const now = entry.text || shown(entry.to); return now ? `${entry.field} set to ${now} by you` : `${entry.field} cleared by you`; }
  const asked = Number.isFinite(entry.requested) && entry.requested !== entry.applied && !isRaised(entry) ? ` of ${signed(entry.requested)} asked` : '';
  return `${entry.field} ${signed(entry.applied ?? 0)}${asked}${entry.unforgivable ? ' · unforgivable' : entry.major ? ' · turning point' : ''}`;
}
function changeRow(entry) {
  const why = entry.limit && LIMIT_TEXT[entry.limit], held = why ? `<small class="b-held">${esc(isRaised(entry) ? why[0].toUpperCase() + why.slice(1) : `Held back: ${why}`)}.</small>` : '';
  const tone = entry.kind === 'change' ? (entry.applied > 0 ? 'up' : entry.applied < 0 ? 'down' : 'flat') : 'info';
  return `<li class="b-change is-${tone}"><span class="b-at">${esc(placeText(entry.at))}</span><div><strong>${esc(changeText(entry))}</strong>${entry.reason ? `<span>${esc(entry.reason)}</span>` : ''}${held}</div></li>`;
}
// The slider says it all at a glance; pointing at it also tells the number and what last moved it.
function standing(person, field) {
  const last = person.log.findLast(entry => entry.kind === 'change' && entry.field === field.label);
  return renderStanding(valueOf(person, field), field.titles, { reason: last ? `Last change: ${signed(last.applied ?? 0)}, ${last.reason}` : '' });
}
function personCard(person, fields, here, company = false) {
  const recent = person.log.slice(-4).reverse(), fresh = person.starting && !recent.length, overall = fields.find(field => field.type === 'standing'), others = fields.filter(field => field !== overall);
  return `<article class="b-person"><header><span class="w-initial" aria-hidden="true">${esc(initialOf(person.name))}</span><div><h4>${esc(person.name)}</h4>${here ? '<span class="b-here">In the scene</span>' : ''}${person.also?.length ? `<small class="j-known">Also ${esc(person.also.join(', '))}</small>` : ''}</div>${Number.isSafeInteger(person.updatedAt) ? `<span class="w-updated">${icon('spark')}${esc(placeText(person.updatedAt))}</span>` : ''}</header>
    ${fresh ? '' : `${overall ? standing(person, overall) : ''}${others.length ? `<div class="b-meters">${others.map(field => meter(field, valueOf(person, field))).join('')}</div>` : ''}`}
    ${recent.length ? `<div class="b-recent"><span>Recent changes</span><ul>${recent.map(changeRow).join('')}</ul></div>` : `<p class="b-quiet">${fresh ? 'No first impression of you yet. The story gives them their own numbers once something personal happens between you.' : 'No changes yet.'}</p>`}
    <div class="w-actions">${btn(`${icon('edit')} Edit`, 'bonds:person-edit', `${nameAttr(person.name)} ${focusAttr('person', person.name, 'edit')}`, 'btn small')}${company ? btn('Join with…', 'bonds:join', `${nameAttr(person.name)} ${focusAttr('person', person.name, 'join')}`, 'btn small') : ''}${person.starting ? '' : btn('Remove', 'bonds:person-remove', nameAttr(person.name), 'btn small text-danger')}</div></article>`;
}
const TYPE_TEXT = { number: 'a count', text: 'a few words', list: 'a list' };
const minus = text => text.replace(/-/g, '−');
const usesOwnStanding = state => bondsFieldsOf(state).some(field => fold(field.label) === fold(STANDING));
function standingPart(state) {
  if (usesOwnStanding(state)) return '<p class="w-hint">Bonds has a Standing of its own, a slider with a title for every 25 points. It stays away while one of your trackers has that name: rename or remove yours to use it.</p>';
  const { on, titles } = standingOf(state.values), { reply, rise, fall, deed, harm } = STANDING_RULES;
  return `<div class="b-standing-part">${switchRow({ label: STANDING, desc: `Where you stand with each person all in all, from −100 to 100, with a title for every 25 points. The story weighs the trackers, what happened between you, how you treat them and theirs, and how you met.${on ? '' : ' It is off: replies neither receive nor change it. Numbers it already has are kept.'}`, on, action: 'bonds:standing', data: ` ${focusAttr('standing')}` })}
    ${on ? `<ol class="b-titles">${titles.map((title, i) => `<li><strong>${esc(title)}</strong><small>${minus(titleRange(i))}</small></li>`).join('')}</ol>
    <p class="w-hint">One reply moves Standing by ${reply} at most, and about ten replies together raise it by ${rise} or lower it by ${fall} at most. A great deed, such as saving their life, adds up to ${deed}. Serious harm costs ${harm[0]} to ${harm[1]} at once, and something that cannot be forgiven costs two titles. From 50 up, a rise counts for less.</p>` : ''}</div>`;
}
function trackerCard(state, fields) {
  const titles = !usesOwnStanding(state) && standingOf(state.values).on;
  return card(`Trackers · ${fields.length}`, 'What the story keeps for every character, about you. All of them move by the same rule: what happens between you.',
    (fields.length ? `<div class="b-trackers">${fields.map(field => `<div class="b-tracker"><strong>${esc(field.label)}</strong><small>${field.type === 'meter' ? `0 to ${esc(field.max)}` : TYPE_TEXT[field.type]}</small>${isClear(field) ? `<span>${esc(meaningShown(field))}</span>` : '<span class="b-unclear">The story cannot tell what this measures. Say it in a few words with Edit trackers.</span>'}</div>`).join('')}</div>` : '<p class="w-empty">No trackers yet.</p>') +
    `<div class="s-card-actions">${btn(`${icon('edit')} Edit trackers`, 'bonds:trackers', focusAttr('trackers'), 'btn')}</div>` +
    (fields.some(field => field.type === 'meter' || field.type === 'number') ? `<p class="w-hint">Each character starts at numbers of their own. A small moment moves one by 1 or 2, a reply by ${STEPS.reply} at most, and about ten replies by ${STEPS.budget}. Only a turning point, such as a rescue or a betrayal, goes further, by up to ${STEPS.major}. The higher a meter is, the harder it rises.${fields.some(field => field.type === 'meter' && field.max !== 100) ? ' That is for a tracker out of 100; one with another maximum moves in proportion.' : ''}</p>` : '') + standingPart(state) +
    (titles ? `<div class="s-card-actions">${btn(`${icon('edit')} Edit titles`, 'bonds:titles', focusAttr('titles'), 'btn')}</div>` : ''));
}
// Whom somebody can be joined with. Of two people one has a bond at least, or there is nothing to join yet.
function joinable(state, view, person, cast) {
  const others = view.people.filter(other => !sameName(other.name, person.name));
  return person.starting || !view.people.some(other => sameName(other.name, person.name)) ? others : [...others, ...metPeople(state, view, cast)];
}
function renderBondsPage(state) {
  const view = bondsView(state), fields = view.fields, cast = castOf(state), here = presentNames(state, cast), aside = leftOut(state, view, here);
  const isHere = person => here.some(name => sameName(name, person.name) || isCalled(person, name));
  const people = [...shownPeople({ ...view, people: view.people.filter(person => !aside.includes(person)) }), ...(fields.length ? metPeople(state, view, cast) : [])].sort((a, b) => Number(isHere(b)) - Number(isHere(a)) || (b.updatedAt || b.addedAt || 0) - (a.updatedAt || a.addedAt || 0));
  return `<div class="s-world-overview"><div class="s-world-top"><span class="eyebrow">BONDS</span>${badge(noChat(state) ? 'No chat open' : state.host ? 'Chat workspace' : 'Local preview')}</div>
    <h3>How the people in your story feel about you</h3>
    <div class="s-world-meta">${noChat(state) ? '' : `<span>${icon('users')}${people.length} ${people.length === 1 ? 'person' : 'people'}</span>`}<span>${icon('heart')}${fields.length ? esc(fields.map(field => field.label).join(' · ')) : 'No trackers yet'}</span></div>
    <p>Feelings follow what happens in the story, a little at a time. Every change keeps its reason, and the part that did not count says why.</p></div>` +
    card('Story tracking', 'Each story reply receives how everyone feels about you, and reports a change only with its reason.', trackingStatus(state, view, aside) + promptButton) +
    trackerCard(state, bondsFieldsOf(state)) +
    (noChat(state) ? '' : card(`People · ${people.length}`, 'Everyone you have met, people in the scene first.',
      (!fields.length ? '<p class="w-empty">Add trackers first, then the story can record bonds.</p>'
        : people.length ? `<div class="b-people">${people.map(person => personCard(person, fields, isHere(person), joinable(state, view, person, cast).length > 0)).join('')}</div>` : '<p class="w-empty">No bonds yet. People appear here once you meet them, or when you add someone.</p>') +
      (fields.length ? `<div class="s-card-actions">${btn(`${icon('plus')} Add a person`, 'bonds:person-new', focusAttr('person-new'), 'btn secondary')}</div>` : '')));
}
export function renderBondsPanels(page, state) {
  return page === 'bonds' ? renderBondsPage(state) : null;
}

// --------------------------------------------------------------- actions --
const findByName = (list, name) => list.find(entry => fold(entry.name) === fold(name)) || list.find(entry => sameName(entry.name, name));
function personEditor(api, person, fields) {
  api.modal({
    title: person ? `Edit ${person.name}` : 'Add a person',
    body: `<div class="s-modal-form" data-guard-changes data-person="${esc(person?.name || '')}"><label class="s-modal-field"><span>Name</span><input name="bond-name" value="${esc(person?.name || '')}" maxlength="80" placeholder="As the story calls them"></label>
      ${fields.map((field, index) => {
        const value = person ? valueOf(person, field) : null, counted = field.type !== 'text' && field.type !== 'list', ranged = field.type === 'meter' || field.type === 'standing';
        const extra = ranged ? `type="number" min="${esc(field.min ?? 0)}" max="${esc(field.max)}" step="0.1"` : field.type === 'number' ? 'type="number" step="0.1"' : 'type="text" maxlength="80"', empty = counted ? ' placeholder="The story decides"' : '';
        const shownValue = value === null ? '' : counted ? shown(Math.round(value * 10) / 10) : value;
        return `<label class="s-modal-field"><span>${esc(field.label)}${ranged ? ` (${minus(String(field.min ?? 0))} to ${esc(field.max)})` : ''}</span><input name="bond-${index}" data-bond-field="${esc(field.label)}" data-was="${esc(shownValue)}" ${extra}${empty} value="${esc(shownValue)}"></label>`;
      }).join('')}
      ${person ? alsoField(person) : ''}<p class="w-hint">Your numbers count as you write them. Leave one empty and the story gives this character a first number that fits them.</p></div>`,
    footer: footer(person ? 'Save changes' : 'Add person', 'bonds:person-save'),
  });
}

// ------------------------------------------------------- the tracker editor --
const EXAMPLE = 'Say what it measures, such as: how envious of you they are';
function trackerRow(field = {}) {
  const label = field.label || '';
  return `<div class="b-tracker-row"><input aria-label="Field" name="tracker-label" value="${esc(label)}" maxlength="40" list="bond-tracker-names" placeholder="Jealousy, Fear, Respect…"><select aria-label="Type" name="tracker-type">${['meter', 'number', 'text', 'list'].map(type => `<option value="${type}" ${type === (field.type || 'meter') ? 'selected' : ''}>${type}</option>`).join('')}</select><input aria-label="Max" name="tracker-max" type="number" min="1" value="${esc(field.max ?? 100)}">${btn(icon('x'), 'bonds:tracker-remove', 'aria-label="Remove tracker"', 'btn icon-btn small')}
    <input class="b-tracker-about${label && meaningOf(label) || field.about ? '' : ' is-needed'}" aria-label="What it measures" name="tracker-about" value="${esc(field.about || '')}" maxlength="${BONDS_LIMITS.about}" placeholder="${esc(label ? meaningShown({ label }) || EXAMPLE : EXAMPLE)}"></div>`;
}
function trackerEditor(api) {
  const fields = bondsFieldsOf(api.state);
  api.modal({ title: 'Bonds trackers', body: `<div class="s-modal-form" data-guard-changes data-trackers><p>Each tracker is one feeling or attitude a character has toward you. A name such as Jealousy explains itself. For any other name, say what it measures on the line below it, so the story knows when to move it.</p>
      <div class="b-tracker-labels" aria-hidden="true"><span>Field</span><span>Type</span><span>Max</span></div><div class="b-tracker-list">${fields.map(trackerRow).join('')}</div>${btn(`${icon('plus')} Add a tracker`, 'bonds:tracker-add', '', 'btn secondary')}
      <datalist id="bond-tracker-names">${TRACKER_NAMES.map(name => `<option value="${esc(name)}"></option>`).join('')}</datalist></div>`, footer: footer('Save trackers', 'bonds:trackers-save') });
}
// The nine titles of Standing, from the worst to the best, each beside the points it covers.
function titlesEditor(api) {
  const { titles } = standingOf(api.state.values);
  api.modal({ title: 'Standing titles', body: `<div class="s-modal-form" data-guard-changes data-titles><p>Each title covers 25 points. Leave one empty for its usual word.</p>
      <div class="b-title-rows">${titles.map((title, i) => `<label class="b-title-row"><span>${minus(titleRange(i))}</span><input name="standing-title" value="${esc(title)}" maxlength="${TITLE_MAX}" placeholder="${esc(STANDING_TITLES[i])}"></label>`).join('')}</div>${btn(`${icon('reset')} Use the default titles`, 'bonds:titles-default', '', 'btn secondary')}</div>`, footer: footer('Save titles', 'bonds:titles-save') });
}
// While a name is typed, the line below it shows what the name already says.
export function handleBondsInput(event) {
  const el = event?.target;
  if (!el?.matches?.('[name="tracker-label"], [name="tracker-about"]')) return false;
  const row = el.closest('.b-tracker-row'), about = row?.querySelector('[name="tracker-about"]');
  el.removeAttribute('aria-invalid');
  if (about && el !== about) { about.placeholder = meaningShown({ label: el.value }) || EXAMPLE; about.classList.toggle('is-needed', !meaningOf(el.value)); about.removeAttribute('aria-invalid'); }
  return true;
}
function saveTrackers(el, api) {
  const rows = [...dialogOf(el).querySelectorAll('.b-tracker-row')], next = [], renamed = new Map(), scales = new Map(), had = bondsFieldsOf(api.state);
  const refuse = (row, name, message) => { const input = row.querySelector(`[name="${name}"]`); input?.setAttribute?.('aria-invalid', 'true'); input?.focus?.(); api.toast(message, { error: true }); };
  for (const row of rows) {
    const label = read(row, 'tracker-label').replace(/\s+/g, ' '), about = read(row, 'tracker-about').replace(/\s+/g, ' ').slice(0, BONDS_LIMITS.about), type = read(row, 'tracker-type');
    if (!label && !about) continue;
    if (!label) return refuse(row, 'tracker-label', 'Give this tracker a name.');
    const was = had.find(field => field.label === row.querySelector('[name="tracker-label"]')?.defaultValue), problem = was?.label === label ? '' : nameProblem(label);
    if (problem) return refuse(row, 'tracker-label', problem);
    if (next.some(field => fold(field.label) === fold(label))) return refuse(row, 'tracker-label', `${label} is there twice. Keep one of them.`);
    if (!about && !meaningOf(label)) return refuse(row, 'tracker-about', `Say what ${label} measures, so the story knows when to move it.`);
    const field = { label, type: ['meter', 'number', 'text', 'list'].includes(type) ? type : 'meter' };
    if (field.type === 'meter') {
      const max = Number(read(row, 'tracker-max'));
      if (!(max >= 1 && max <= 1e6)) return refuse(row, 'tracker-max', `Give ${label} a maximum of 1 or more.`);
      field.max = max;
      if (was?.type === 'meter' && was.max !== max) scales.set(label, max / was.max);
    }
    if (about) field.about = about;
    if (was && was.label !== label) renamed.set(was.label, label);
    const names = [...(was?.was || []), ...(was ? [was.label] : [])].filter(name => fold(name) !== fold(label));
    if (names.length) field.was = [...new Set(names)].slice(-BONDS_LIMITS.was);
    next.push(field);
  }
  // A name in use again is that tracker's own.
  for (const field of next) if (field.was) { field.was = field.was.filter(name => !next.some(other => fold(other.label) === fold(name))); if (!field.was.length) delete field.was; }
  const added = next.filter(field => !had.some(old => fold(old.label) === fold(field.label)) && ![...renamed.values()].includes(field.label));
  const values = api.state.values, before = get(api.state, 'blockFields.bonds', []);
  if (JSON.stringify(next) !== JSON.stringify(before)) {
    // The numbers so far were counted with the trackers as they were. One under a new name keeps them, and one with a new maximum keeps its share of the bar.
    const view = absorbBonds(api), { base } = storedBonds(values);
    // A tracker that was here before comes back with its numbers, unless they are of a longer meter.
    const start = [{ values: base, log: [] }], over = field => person => Object.entries(person.values).some(([label, value]) => fold(label) === fold(field.label) && value > field.max);
    const gone = added.filter(field => field.type === 'meter' && [...view.people, ...start].some(over(field))).map(field => field.label);
    // A tracker of the player's own named Standing leaves its numbers to nobody: the one of Bonds has another scale.
    for (const { label } of had) if (fold(label) === fold(STANDING) && !renamed.has(label) && !next.some(field => fold(field.label) === fold(label))) gone.push(label);
    const carry = people => scaleBondFields(renameBondFields(dropBondFields(people, gone), renamed), scales);
    if (renamed.size || scales.size || gone.length) {
      Object.assign(values, bondsValues({ people: carry(view.people) }));
      carryLastReply(values, carry);
    }
    values['bonds.base'] = carry(start)[0].values;
    values['blockFields.bonds'] = next;
  }
  const now = bondsView(api.state), unset = added.filter(field => field.type === 'meter' || field.type === 'number').map(field => now.fields.find(item => item.label === field.label)).filter(field => field && (!now.people.length || now.people.some(person => valueOf(person, field) === null))).map(field => field.label);
  api.closeModal();
  changed(api, unset.length && !noChat(api.state) ? `Trackers saved. Each character gets a first number for ${[unset.slice(0, -1).join(', '), unset.at(-1)].filter(Boolean).join(' and ')} with the next replies.` : 'Trackers saved.', [['trackers']]);
}

export function handleBondsAction(action, el, api) {
  if (!action.startsWith('bonds:')) return false;
  const a = action.slice(6), name = el.dataset.name, fields = shownFields(api.state.values);
  if (a === 'prompt') {
    const view = bondsView(api.state), preview = !api.state.host || noChat(api.state);
    const text = bondsPrompt(view, { user: userName(api.state), present: presentNames(api.state), naming: !castOn(api.state), at: noChat(api.state) ? null : chatAt(api.state), askers: askersOf(api.state) });
    api.modal({ title: 'What the AI receives', size: 'wide', body: `${preview ? note('In a chat, each story reply receives this text. {{user}} becomes your persona’s name.') : ''}${text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : note('Bonds has no trackers yet, so replies receive nothing.')}`, footer: btn('Close', 'close-modal', '', 'btn secondary') });
  } else if (a === 'trackers') trackerEditor(api);
  else if (a === 'standing') {
    const setting = normalizeStanding(api.state.values['bonds.standing']);
    api.state.values['bonds.standing'] = { ...setting, on: !setting.on };
    changed(api, setting.on ? 'Standing is off. Its numbers are kept for when you switch it back on.' : 'Standing is on.', [['standing']]);
  } else if (a === 'titles') titlesEditor(api);
  else if (a === 'titles-default') {
    dialogOf(el).querySelectorAll('[name="standing-title"]').forEach((input, i) => { input.value = STANDING_TITLES[i]; });
  } else if (a === 'titles-save') {
    const titles = [...dialogOf(el).querySelectorAll('[name="standing-title"]')].map(input => String(input.value ?? ''));
    api.state.values['bonds.standing'] = normalizeStanding({ ...normalizeStanding(api.state.values['bonds.standing']), titles });
    api.closeModal();
    changed(api, 'Titles saved.', [['titles']]);
  }
  else if (a === 'tracker-add') {
    const list = dialogOf(el).querySelector('.b-tracker-list');
    if (list.children.length >= BONDS_LIMITS.fields) { api.toast(`Bonds keeps up to ${BONDS_LIMITS.fields} trackers.`); return true; }
    list.insertAdjacentHTML('beforeend', trackerRow());
    list.lastElementChild.querySelector('[name="tracker-label"]').focus();
  } else if (a === 'tracker-remove') el.closest('.b-tracker-row')?.remove();
  else if (a === 'trackers-save') saveTrackers(el, api);
  else if (a === 'person-new') {
    if (!fields.length) { api.toast('Add a tracker first.'); return true; }
    const view = bondsView(api.state);
    if (view.people.length >= BONDS_LIMITS.people && !leftOut(api.state, view).length) { api.toast(`Bonds keeps up to ${BONDS_LIMITS.people} people. Remove someone first.`); return true; }
    personEditor(api, null, fields);
  } else if (a === 'person-edit') {
    const view = bondsView(api.state), person = findByName([...view.people, ...metPeople(api.state, view)], name);
    if (person) personEditor(api, person, fields);
  } else if (a === 'person-save') {
    const d = dialogOf(el), original = d.querySelector('[data-person]')?.dataset.person || '';
    const newName = read(d, 'bond-name').replace(/\s+/g, ' ').slice(0, BONDS_LIMITS.name);
    if (!newName) { api.toast('Give this person a name.', { error: true }); return true; }
    const known = bondsView(api.state), before = known.people.find(entry => original && sameName(entry.name, original)), clash = known.people.find(entry => sameName(entry.name, newName) && !(original && sameName(entry.name, original)));
    // Somebody met in passing comes back with the numbers they had, and any written here.
    const back = !original && !!clash && leftOut(api.state, known).includes(clash);
    if (clash && !back) { api.toast(`${clash.name} already has bonds. Use another name, or edit ${clash.name}.`, { error: true }); return true; }
    // Read and check every number before anything changes.
    const next = [];
    for (const input of d.querySelectorAll('[data-bond-field]')) {
      const field = fields.find(item => item.label === input.dataset.bondField);
      if (!field) continue;
      const raw = String(input.value ?? '').trim();
      if (back && raw === '' && !input.validity?.badInput) continue;
      // A value left as it was shown stays exactly as stored.
      if (original && input.dataset.was !== undefined && raw === input.dataset.was) continue;
      if (field.type !== 'text' && field.type !== 'list') {
        const least = field.type === 'number' ? -1e6 : field.min ?? 0, most = field.type === 'number' ? 1e6 : field.max;
        // Left empty: the story gives them a number.
        if (raw === '' && !input.validity?.badInput) { next.push([field, null]); continue; }
        const number = Number(raw);
        if (input.validity?.badInput || !Number.isFinite(number) || number < least || number > most) {
          api.toast(field.type !== 'number' ? `Enter ${field.label} from ${minus(String(least))} to ${most}.` : `Enter a number for ${field.label}.`, { error: true });
          return true;
        }
        next.push([field, Math.round(number * 10) / 10]);
      } else next.push([field, raw.slice(0, 80)]);
    }
    const view = absorbBonds(api);
    let person = original || back ? view.people.find(entry => sameName(entry.name, original || newName)) : null;
    const added = !person || back, renamed = !!person && person.name !== newName;
    if (!person) {
      const room = view.people.length >= BONDS_LIMITS.people ? leastMissed(leftOut(api.state, view)) : null;
      if (room) view.people.splice(view.people.indexOf(room), 1);
      if (view.people.length >= BONDS_LIMITS.people) { api.toast(`Bonds keeps up to ${BONDS_LIMITS.people} people. Remove someone first.`); return true; }
      person = { name: newName, values: {}, log: [] };
      view.people.push(person);
    }
    if (!back) person.name = newName;
    // A name that is somebody's own from now on leads to them alone.
    for (const entry of view.people) if (entry.also) { entry.also = alsoOf(entry === person && before ? alsoKept(d, before) : entry.also, entry.name).filter(name => entry === person || !sameName(name, newName)); if (!entry.also.length) delete entry.also; }
    if (original) carryLastReply(api.state.values, people => people.map(entry => sameName(entry.name, original) ? { ...entry, name: newName } : entry));
    const at = lastPlace(api, view);
    for (const [field, value] of next) {
      const before = valueOf(person, field), number = Number.isFinite;
      if (value !== null) person.values[field.label] = value;
      else if (field.start === undefined) delete person.values[field.label]; else person.values[field.label] = '';
      if ((before ?? '') === (value ?? '')) continue;
      // Kept with the reply it was changed at, so the bars of the replies before it stay as they were.
      person.log.push({ at, kind: 'edit', field: field.label, ...(number(before) ? { from: before } : {}), ...(number(value) ? { to: value } : value ? { text: value } : {}), reason: 'Set by you' });
      trimLog(person.log);
    }
    // By your own hand, so they count as more than somebody met in passing.
    if ((added || renamed) && !person.log.some(entry => entry.kind === 'edit')) person.log.push({ at, kind: 'edit', field: '', text: added ? 'Added by you' : 'Renamed by you', reason: '' });
    save(api, view, `${person.name}’s bonds are saved.`, [['person', person.name, 'edit']]);
  } else if (a === 'join') {
    const view = bondsView(api.state), person = findByName([...view.people, ...metPeople(api.state, view)], name);
    if (!person) return true;
    const numbers = other => other.starting ? 'In the scene, no numbers yet' : fields.filter(field => field.type !== 'text' && field.type !== 'list').map(field => [field.label, valueOf(other, field)]).filter(([, value]) => value !== null).map(([label, value]) => `${label} ${shown(Math.round(value))}`).join(' · ');
    openJoinPicker(api, { entry: person, action: 'bonds:join-with', others: joinable(api.state, view, person).map(other => ({ name: other.name, also: other.also, about: numbers(other), data: { name: person.name, other: other.name } })) });
  } else if (a === 'join-with') {
    const view = bondsView(api.state), names = [name, el.dataset.other], joined = joinPeople(view.people, ...names, name, { fields: view.tracked }).find(person => sameName(person.name, name));
    if (!joined) { api.closeModal(); return true; }
    openJoinConfirm(api, { names, action: 'bonds:join-save', data: { name, other: el.dataset.other },
      result: fields.map(field => ({ label: field.label, value: valueOf(joined, field) })).map(({ label, value }) => ({ label, value: typeof value === 'number' ? shown(Math.round(value * 10) / 10) : value || 'Not set' })) });
  } else if (a === 'join-save') {
    const names = [name, el.dataset.other], kept = keptName(dialogOf(el), names), view = absorbBonds(api), at = lastPlace(api, view);
    Object.assign(api.state.values, bondsValues(view));
    Object.assign(api.state.values, remade(api.state.values, 'bonds', values => bondsValues({ people: joinPeople(normalizeBondPeople(values['bonds.people']), ...names, kept, { fields: view.tracked, at }) })));
    api.closeModal();
    changed(api, `${names[0]} and ${names[1]} are one entry now: ${kept}.`, [['person', kept, 'edit']]);
  } else if (a === 'person-remove') {
    const person = findByName(bondsView(api.state).people, name);
    if (person) api.modal({ title: `Remove ${person.name}?`, body: `<p>${esc(person.name)}’s bonds and their history leave this chat. If the story names them again, it gives them a new first impression.</p>`, footer: footer('Remove', 'bonds:person-remove-confirm', nameAttr(person.name)) });
  } else if (a === 'person-remove-confirm') {
    const view = absorbBonds(api), person = findByName(view.people, name);
    if (!person) { api.closeModal(); return true; }
    view.people.splice(view.people.indexOf(person), 1);
    save(api, view, `${person.name} was removed from Bonds.`, [['person-new']]);
  } else return false;
  return true;
}
