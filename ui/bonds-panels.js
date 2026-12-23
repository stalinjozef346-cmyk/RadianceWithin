// The Bonds page: how each other character feels about the player, with every
// change, its reason, and how much of it counted. Shows the author's stored
// values plus, while tracking is on, what this chat's story replies changed
// (see bonds-model.js). The author's first edit takes the story's changes so
// far into the stored values.
import { icon as sharedIcon, esc, card, badge, get, initialOf } from './ui.js';
import {
  BONDS_ABSORBED_MAX, BONDS_LIMITS, LIMIT_TEXT, MAJOR_STEPS, PACES, PACE_TEXT, bondFields, bondsPrompt, bondsValues, trimLog,
  projectBonds, shown, signed, startingPeople, storedBonds, valueOf,
} from './bonds-model.js';
import { sameName } from './world-model.js';
import { worldView } from './world-panels.js';
import { keepsCast } from './world-model.js';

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
const tracking = state => get(state, 'bonds.tracking', true) !== false;
const inStack = state => get(state, 'blockStack.order', []).includes('bonds');
export const bondsFieldsOf = state => bondFields(get(state, 'blockFields.bonds', []));
function bondsReplies(state) {
  if (!state.nativeMode || !tracking(state)) return [];
  const replies = state.host?.bonds?.replies;
  return Array.isArray(replies) ? replies : [];
}
const userName = state => { const name = state.host?.bonds?.user ?? state.host?.worldState?.user; return typeof name === 'string' && name.trim() ? name.trim() : ''; };
// Bonds as shown: stored values plus this chat's story changes.
export function bondsView(state, replies = bondsReplies(state)) {
  const user = userName(state);
  return projectBonds(storedBonds(state.values), replies, { fields: get(state, 'blockFields.bonds', []), absorbed: get(state, 'bonds.absorbed', []), playerNames: user ? [user] : [],
    tail: { index: get(state, 'bonds.tailIndex', -1), keys: get(state, 'bonds.tailKeys', []) } });
}
// Who is in the scene now, from the World State.
export function presentNames(state) {
  try { return worldView(state).cast.filter(person => person.present).map(person => person.name); } catch { return []; }
}
// People the story has met who have no bond yet, at the starting values.
export function metPeople(state, view) {
  try { return startingPeople(view.people, worldView(state).cast); } catch { return []; }
}
// The author's own change takes everything the story has done so far into
// the stored values. Those replies then count once, even after a swipe.
function absorbBonds(api) {
  const replies = bondsReplies(api.state), view = bondsView(api.state, replies), v = api.state.values;
  if (!replies.length) return view;
  Object.assign(v, bondsValues(view));
  v['bonds.absorbed'] = [...new Set([...get(api.state, 'bonds.absorbed', []), ...replies.map(reply => reply.key)])].slice(-BONDS_ABSORBED_MAX);
  const last = Math.max(...replies.map(reply => reply.index));
  v['bonds.tailIndex'] = last;
  v['bonds.tailKeys'] = replies.filter(reply => reply.index === last).map(reply => reply.key).slice(-16);
  return view;
}
function save(api, view, message, focus) {
  Object.assign(api.state.values, bondsValues(view));
  api.closeModal();
  changed(api, message, focus);
}

// ------------------------------------------------------------- rendering --
const paceRule = (pace, field) => {
  const scale = field?.type === 'meter' ? field.max / 100 : 1, p = Object.hasOwn(PACES, pace) ? PACES[pace] : PACES.steady;
  // The same smallest steps the pacing uses: 0.1 a reply and 0.3 over the budget.
  const n = (value, least) => shown(Math.round(Math.max(least, value * scale) * 10) / 10);
  return `at most +${n(p.rise, 0.1)} a reply and +${n(p.riseBudget, 0.3)} over about ten replies; drops up to −${n(p.drop, 0.1)} a reply`;
};
function trackingRow(state) {
  const on = tracking(state);
  return `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story keep track</span><p>Each reply receives how everyone feels about you, with their recent changes, and reports a change only with its reason. Every change is held to its field’s pace.</p></div><button type="button" class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="Let the story keep track" data-action="bonds:tracking"><span></span></button></div>`;
}
const EVENT_TEXT = {
  'people-full': at => `Reply ${at} named someone new while ${BONDS_LIMITS.people} people were already tracked, so they were left out. Remove someone you no longer meet.`,
  'known-late': at => `Reply ${at} tried to give starting numbers to someone already tracked, so they were left out.`,
  replaced: at => `Reply ${at} changed after your last edit. Its Bonds changes were already counted, so they are not counted again.`,
};
function trackingStatus(state, view) {
  if (!state.host) return note('In a chat with the Radiance Within preset selected, each story reply receives these bonds and reports what changed and why. This page shows sample people.');
  if (!tracking(state)) return note('Tracking is paused for this chat. Story replies do not receive Bonds, and only you change them.');
  if (!inStack(state)) return note('The Bonds block is not in your block stack, so story replies do not receive or update it.') + `<div class="s-card-actions">${btn(`${icon('plus')} Add the Bonds block`, 'story:block-add', 'data-id="bonds"', 'btn small')}</div>`;
  if (!view.fields.length) return note('Bonds has no fields yet, so there is nothing to track. Add fields, such as the Romance pack, with Edit fields below.');
  if (state.host.releaseStatus?.state === 'not-selected') return note('Tracking is on, but the Radiance Within preset is not selected in SillyTavern, so story replies do not receive Bonds yet.');
  const lines = [`Tracking this chat${view.lastUpdate != null ? `: last change in reply ${view.lastUpdate}` : ''}.`];
  const last = view.events.at(-1);
  if (last && EVENT_TEXT[last.kind]) lines.push(EVENT_TEXT[last.kind](last.at));
  if (view.limited) lines.push(`${view.limited} ${view.limited === 1 ? 'change was' : 'changes were'} held to the pace of ${view.limited === 1 ? 'its field' : 'their fields'}.`);
  const held = view.held.at(-1);
  if (held) lines.push(`Latest: reply ${held.at} asked ${held.field} ${signed(held.requested)} for ${held.name}, and none of it counted because ${LIMIT_TEXT[held.limit] || LIMIT_TEXT.budget}.`);
  if (view.unexplained) lines.push(`${view.unexplained} ${view.unexplained === 1 ? 'change came' : 'changes came'} without a reason, so ${view.unexplained === 1 ? 'it was' : 'they were'} not counted.`);
  if (view.dropped) lines.push(`${view.dropped} ${view.dropped === 1 ? 'line was' : 'lines were'} left out: about you, a field Bonds does not have, or unreadable.`);
  return note(esc(lines.join(' ')));
}
const promptButton = `<div class="s-card-actions">${btn(`${icon('eye')} See what the AI receives`, 'bonds:prompt', '', 'btn secondary')}${btn(`${icon('edit')} Edit fields`, 'story:block-fields', 'data-id="bonds"', 'btn')}</div>`;

function meter(field, value) {
  if (field.type === 'meter') {
    const percent = Math.max(0, Math.min(100, value / field.max * 100));
    return `<div class="b-meter"><div class="b-meter-head"><span>${esc(field.label)}</span><strong>${esc(shown(Math.round(value * 10) / 10))}<small> / ${esc(field.max)}</small></strong></div><div class="b-track" role="meter" aria-label="${esc(field.label)}" aria-valuemin="0" aria-valuemax="${esc(field.max)}" aria-valuenow="${esc(Math.round(value))}"><span style="width:${percent}%"></span></div></div>`;
  }
  return `<div class="b-meter b-plain"><div class="b-meter-head"><span>${esc(field.label)}</span><strong>${esc(field.type === 'number' ? shown(Math.round(value * 10) / 10) : value || 'Not set')}</strong></div></div>`;
}
export function changeText(entry) {
  if (entry.kind === 'known') return `Starting numbers: ${entry.text || ''}`;
  if (entry.kind === 'set') return `${entry.field} became ${entry.text || ''}`;
  if (entry.kind === 'edit') return `${entry.field} set to ${shown(entry.to)} by you`;
  const asked = Number.isFinite(entry.requested) && entry.requested !== entry.applied ? ` of ${signed(entry.requested)} asked` : '';
  return `${entry.field} ${signed(entry.applied ?? 0)}${asked}${entry.major ? ' · turning point' : ''}`;
}
function changeRow(entry) {
  const held = entry.limit && LIMIT_TEXT[entry.limit] ? `<small class="b-held">Held back: ${esc(LIMIT_TEXT[entry.limit])}.</small>` : '';
  const tone = entry.kind === 'change' ? (entry.applied > 0 ? 'up' : entry.applied < 0 ? 'down' : 'flat') : 'info';
  return `<li class="b-change is-${tone}"><span class="b-at">Reply ${esc(entry.at)}</span><div><strong>${esc(changeText(entry))}</strong>${entry.reason ? `<span>${esc(entry.reason)}</span>` : ''}${held}</div></li>`;
}
function personCard(person, fields, here) {
  const recent = person.log.slice(-4).reverse();
  return `<article class="b-person"><header><span class="w-initial" aria-hidden="true">${esc(initialOf(person.name))}</span><div><h4>${esc(person.name)}</h4>${here ? '<span class="b-here">In the scene</span>' : ''}</div>${Number.isSafeInteger(person.updatedAt) ? `<span class="w-updated">${icon('spark')}Reply ${esc(person.updatedAt)}</span>` : ''}</header>
    <div class="b-meters">${fields.map(field => meter(field, valueOf(person, field))).join('')}</div>
    ${recent.length ? `<div class="b-recent"><span>Recent changes</span><ul>${recent.map(changeRow).join('')}</ul></div>` : `<p class="b-quiet">${person.starting ? 'Starting values. Nothing has changed how they feel about you yet.' : 'No changes yet. Everyone starts at the starting values of each field.'}</p>`}
    <div class="w-actions">${btn(`${icon('edit')} Edit`, 'bonds:person-edit', `${nameAttr(person.name)} ${focusAttr('person', person.name, 'edit')}`, 'btn small')}${person.starting ? '' : btn('Remove', 'bonds:person-remove', nameAttr(person.name), 'btn small text-danger')}</div></article>`;
}
function paceCard(state, fields) {
  const paced = fields.filter(field => field.type === 'meter' || field.type === 'number');
  if (!paced.length) return '';
  return card('Pace', 'How fast each feeling can change. The story may ask for more; only this much counts. Rises count for less once a meter is past half, and drops can be larger than rises.',
    `<div class="b-paces">${paced.map(field => `<div class="b-pace-row"><div><strong>${esc(field.label)}</strong><span>${esc(PACE_TEXT[field.pace])}: ${esc(paceRule(field.pace, field))}.</span></div><div class="b-pace-choice" role="group" aria-label="${esc(field.label)} pace">${Object.entries(PACES).map(([id, pace]) => btn(esc(pace.label), 'bonds:pace', `data-field="${esc(field.label)}" data-pace="${id}" aria-pressed="${field.pace === id}" ${focusAttr('pace', field.label, id)}`, `b-pace-button ${field.pace === id ? 'is-on' : ''}`)).join('')}</div></div>`).join('')}</div>
    <p class="w-hint">A turning point the story marks major, such as a rescue or a betrayal, may move ${MAJOR_STEPS.rise} times the step for a rise and ${MAJOR_STEPS.drop} times for a drop, past the ten-reply budget, once in about twenty replies for each feeling.</p>`);
}
function renderBondsPage(state) {
  const view = bondsView(state), fields = view.fields, here = presentNames(state);
  const isHere = person => here.some(name => sameName(name, person.name));
  const people = [...view.people, ...(view.fields.length && inStack(state) ? metPeople(state, view) : [])].sort((a, b) => Number(isHere(b)) - Number(isHere(a)) || (b.updatedAt || b.addedAt || 0) - (a.updatedAt || a.addedAt || 0));
  return `<div class="s-world-overview"><div class="s-world-top"><span class="eyebrow">BONDS</span>${badge(state.host ? 'Chat workspace' : 'Local preview')}</div>
    <h3>How the people in your story feel about you</h3>
    <div class="s-world-meta"><span>${icon('users')}${people.length} ${people.length === 1 ? 'person' : 'people'}</span><span>${icon('heart')}${fields.length ? esc(fields.map(field => field.label).join(' · ')) : 'No fields yet'}</span></div>
    <p>Feelings grow at the pace you set for each field, never all at once. Every change keeps its reason, and the part that did not count says why.</p></div>` +
    card('Story tracking', 'Only feelings about you: never clothing, posture or place.', trackingRow(state) + trackingStatus(state, view) + promptButton) +
    paceCard(state, fields) +
    card(`People · ${people.length}`, 'Everyone you have met, people in the scene first.',
      (!fields.length ? '<p class="w-empty">Add fields first, then the story can record bonds.</p>'
        : people.length ? `<div class="b-people">${people.map(person => personCard(person, fields, isHere(person))).join('')}</div>` : '<p class="w-empty">No bonds yet. People appear here once you meet them, or when you add someone.</p>') +
      (fields.length ? `<div class="s-card-actions">${btn(`${icon('plus')} Add a person`, 'bonds:person-new', focusAttr('person-new'), 'btn secondary')}</div>` : ''));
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
        const value = person ? valueOf(person, field) : field.start;
        const extra = field.type === 'meter' ? `type="number" min="0" max="${esc(field.max)}" step="0.1"` : field.type === 'number' ? 'type="number" step="0.1"' : 'type="text" maxlength="80"';
        const shownValue = field.type === 'meter' || field.type === 'number' ? shown(Math.round(value * 10) / 10) : value;
        return `<label class="s-modal-field"><span>${esc(field.label)}${field.type === 'meter' ? ` (0 to ${esc(field.max)})` : ''}</span><input name="bond-${index}" data-bond-field="${esc(field.label)}" data-was="${esc(shownValue)}" ${extra} value="${esc(shownValue)}"></label>`;
      }).join('')}
      <p class="w-hint">Your numbers are not held to the pace; only the story’s changes are. Use this for a relationship the story should start from, such as an old friend or a spouse.</p></div>`,
    footer: footer(person ? 'Save changes' : 'Add person', 'bonds:person-save'),
  });
}

export function handleBondsAction(action, el, api) {
  if (!action.startsWith('bonds:')) return false;
  const a = action.slice(6), name = el.dataset.name, fields = bondsFieldsOf(api.state);
  if (a === 'tracking') {
    const on = tracking(api.state);
    if (on) absorbBonds(api);
    api.state.values['bonds.tracking'] = !on;
    changed(api, on ? 'Bonds tracking paused for this chat. The story’s changes so far are kept.' : 'The story keeps track of bonds again.');
  } else if (a === 'prompt') {
    const view = bondsView(api.state), preview = !api.state.host;
    const text = bondsPrompt(view, { user: userName(api.state), present: presentNames(api.state), naming: !keepsCast(api.state.values) });
    api.modal({ title: 'What the AI receives', size: 'wide', body: `${preview ? note('In a chat, each story reply receives this text. {{user}} becomes your persona’s name.') : !tracking(api.state) ? note('Tracking is paused, so replies receive nothing now. This is what they would receive.') : !inStack(api.state) ? note('The Bonds block is not in your block stack, so replies receive nothing now. This is what they would receive.') : ''}${text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : note('Bonds has no fields yet, so replies receive nothing.')}`, footer: btn('Close', 'close-modal', '', 'btn secondary') });
  } else if (a === 'pace') {
    const label = el.dataset.field, pace = el.dataset.pace;
    if (typeof pace !== 'string' || !Object.hasOwn(PACES, pace)) return true;
    const list = get(api.state, 'blockFields.bonds', []);
    const index = list.findIndex(field => fold(field.label) === fold(label));
    if (index < 0) return true;
    api.state.values['blockFields.bonds'] = list.map((field, i) => i === index ? { ...field, pace } : field);
    changed(api, `${list[index].label} now moves at a ${PACES[pace].label.toLowerCase()} pace.`, [['pace', label, pace]]);
  } else if (a === 'person-new') {
    if (!fields.length) { api.toast('Add Bonds fields first.'); return true; }
    if (bondsView(api.state).people.length >= BONDS_LIMITS.people) { api.toast(`Bonds keeps up to ${BONDS_LIMITS.people} people. Remove someone first.`); return true; }
    personEditor(api, null, fields);
  } else if (a === 'person-edit') {
    const view = bondsView(api.state), person = findByName([...view.people, ...metPeople(api.state, view)], name);
    if (person) personEditor(api, person, fields);
  } else if (a === 'person-save') {
    const d = dialogOf(el), original = d.querySelector('[data-person]')?.dataset.person || '';
    const newName = read(d, 'bond-name').replace(/\s+/g, ' ').slice(0, BONDS_LIMITS.name);
    if (!newName) { api.toast('Give this person a name.', { error: true }); return true; }
    const clash = bondsView(api.state).people.find(entry => sameName(entry.name, newName) && !(original && sameName(entry.name, original)));
    if (clash) { api.toast(`${clash.name} already has bonds. Use another name, or edit ${clash.name}.`, { error: true }); return true; }
    // Read and check every number before anything changes.
    const next = [];
    for (const input of d.querySelectorAll('[data-bond-field]')) {
      const field = fields.find(item => item.label === input.dataset.bondField);
      if (!field) continue;
      const raw = String(input.value ?? '').trim();
      // A value left as it was shown stays exactly as stored.
      if (original && input.dataset.was !== undefined && raw === input.dataset.was) continue;
      if (field.type === 'meter' || field.type === 'number') {
        const number = Number(raw);
        if (input.validity?.badInput || raw === '' || !Number.isFinite(number) || (field.type === 'meter' && (number < 0 || number > field.max)) || Math.abs(number) > 1e6) {
          api.toast(field.type === 'meter' ? `Enter ${field.label} from 0 to ${field.max}.` : `Enter a number for ${field.label}.`, { error: true });
          return true;
        }
        next.push([field, Math.round(number * 10) / 10]);
      } else next.push([field, raw.slice(0, 80)]);
    }
    const view = absorbBonds(api);
    let person = original ? view.people.find(entry => sameName(entry.name, original)) : null;
    if (!person) {
      if (view.people.length >= BONDS_LIMITS.people) { api.toast(`Bonds keeps up to ${BONDS_LIMITS.people} people. Remove someone first.`); return true; }
      person = { name: newName, values: {}, log: [] };
      view.people.push(person);
    }
    person.name = newName;
    const at = Math.max(0, ...view.people.flatMap(entry => entry.log.map(item => item.at)), view.lastUpdate || 0);
    for (const [field, value] of next) {
      const before = valueOf(person, field);
      person.values[field.label] = value;
      if ((field.type === 'meter' || field.type === 'number') && before !== value && original) {
        person.log.push({ at, kind: 'edit', field: field.label, from: before, to: value, reason: 'Set by you' });
        trimLog(person.log);
      }
    }
    save(api, view, `${newName}’s bonds are saved.`, [['person', newName, 'edit']]);
  } else if (a === 'person-remove') {
    const person = findByName(bondsView(api.state).people, name);
    if (person) api.modal({ title: `Remove ${person.name}?`, body: `<p>${esc(person.name)}’s bonds and their history leave this chat. If the story names them again, they start from the starting values.</p>`, footer: footer('Remove', 'bonds:person-remove-confirm', nameAttr(person.name)) });
  } else if (a === 'person-remove-confirm') {
    const view = absorbBonds(api), person = findByName(view.people, name);
    if (!person) { api.closeModal(); return true; }
    view.people.splice(view.people.indexOf(person), 1);
    save(api, view, `${person.name} was removed from Bonds.`, [['person-new']]);
  } else return false;
  return true;
}
