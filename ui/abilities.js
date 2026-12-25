// The Abilities page: the player's spells, sword arts and unique powers, with what
// each does, its pros, drawbacks, cost and limitations, who in the story
// knows about it, and an optional picture. Shows the stored abilities plus,
// while the story may update them, what this chat's replies reported (see
// abilities-model.js). The author's first edit takes those reports into the
// stored list, as World State and Bonds do.
import { icon as sharedIcon, esc, card, badge, get, touched } from './ui.js';
import { systemOn } from './systems.js';
import {
  ABILITIES_ABSORBED_MAX, ABILITY_LIMITS, ABILITY_TEXT, ABILITY_TYPES, abilitiesPrompt, abilitiesValues, abilityFromLore, abilityFromText,
  findAbility, knownText, loreAbilityChoices, loreEntryFor, newAbilityId, normalizeAbility, pictureChars, projectAbilities, sameAbility,
} from './abilities-model.js';
import { ABILITY_PARTS, abilityHistory, lastUseText, listOrText } from './abilities-live.js';
import { worldView } from './world-panels.js';
import { sceneTime } from './world-clock.js';
import { placeText } from './message-place.js';
import { storyLore } from './story-lore.js';
import { sinceLast, takeReplies } from './last-reply.js';
import { validEmbeddedPortrait } from './portrait-model.js';
import { sameName } from './world-model.js';
import { storyTimeline } from './seeds-model.js';

const icon = name => sharedIcon(({ edit: 'pen', x: 'close' })[name] || name);
const btn = (label, action, extra = '', className = 'btn') => `<button type="button" class="${esc(className)}" data-action="${esc(action)}" ${extra}>${label}</button>`;
const note = (text, tone = '') => `<div class="s-note ${esc(tone)}">${icon('info')}<span>${text}</span></div>`;
const footer = (label, action, extra = '') => btn('Cancel', 'close-modal', '', 'btn secondary') + btn(label, action, extra, 'btn primary');
const dialogOf = el => el.closest('dialog') || document.querySelector('dialog[open]') || el.closest('[role="dialog"]') || document;
const read = (root, name) => String(root.querySelector(`[name="${esc(name)}"]`)?.value ?? '').slice(0, 65536);
const fold = text => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const idAttr = ability => `data-id="${esc(ability.id)}"`;
const focusAttr = (...parts) => `data-focus-key="${esc(['abilities', ...parts].map(part => fold(part)).join(':'))}"`;
// A new ability takes focus to its own card; otherwise focus stays where the page put it back.
function settleFocus(keys, force = false) {
  const doc = globalThis.document;
  if (!doc?.querySelector) return;
  const active = doc.activeElement;
  if (!force && active && active !== doc.body && active.isConnected && !active.closest?.('dialog')) return;
  const quote = value => globalThis.CSS?.escape ? CSS.escape(value) : value.replace(/["\\]/g, '\\$&');
  for (const key of keys) {
    const node = doc.querySelector(`#app [data-focus-key="${quote(['abilities', ...key].map(part => fold(part)).join(':'))}"]`);
    if (node && !node.disabled && node.getClientRects?.().length) { node.focus(); return; }
  }
  doc.getElementById('page-content')?.focus({ preventScroll: true });
}
function changed(api, message, focus = [], force = false) { api.changed(); api.render(); settleFocus(focus, force); if (message) api.toast(message); }

// ------------------------------------------------------------------ view --
const enabled = state => systemOn(state.values, 'abilities');
const tracking = state => get(state, 'abilities.tracking', true) !== false;
function abilityReplies(state) {
  if (!state.nativeMode || !enabled(state) || !tracking(state)) return [];
  const replies = state.host?.abilities?.replies;
  return Array.isArray(replies) ? replies : [];
}
// null while nothing is counted: a paused tracker keeps what it has.
const told = (state, replies) => state.nativeMode && enabled(state) && tracking(state) && Array.isArray(state.host?.abilities?.replies) ? replies : null;
const bodyTracked = state => systemOn(state.values, 'body') && get(state, 'bodyState.tracking', true) !== false;
const latestMessage = state => Number.isSafeInteger(state.host?.abilities?.latest) ? state.host.abilities.latest : null;
const userName = state => { const name = state.host?.abilities?.user ?? state.host?.bonds?.user; return typeof name === 'string' && name.trim() ? name.trim() : ''; };
// The abilities as shown: stored ones plus this chat's story reports.
export function abilitiesView(state, replies = abilityReplies(state)) {
  const user = userName(state), world = state.host?.worldState?.replies, times = state.host?.abilities?.times, present = state.host?.abilities?.present;
  // The story time at a reply as the chat worked it out, else from its World State lines.
  const lines = storyTimeline(Array.isArray(world) && systemOn(state.values, 'world') ? world : []);
  state = { nativeMode: state.nativeMode, values: sinceLast(state.values, 'abilities', told(state, replies)) };
  return projectAbilities(get(state, 'abilities.items', []), replies, { absorbed: get(state, 'abilities.absorbed', []), playerNames: user ? [user] : [],
    tail: { index: get(state, 'abilities.tailIndex', -1), keys: get(state, 'abilities.tailKeys', []) }, filled: get(state, 'abilities.filled', null), timeAt: index => (times && typeof times === 'object' && typeof times[index] === 'string' && times[index]) || lines(index), presentAt: index => Array.isArray(present?.[index]) ? present[index] : [] });
}
// The author's own change takes everything the story reported so far into the
// stored list. Those replies then count once, even after a swipe.
export function absorb(api) {
  const replies = abilityReplies(api.state), view = abilitiesView(api.state, replies), v = api.state.values;
  Object.assign(v, takeReplies(v, 'abilities', told(api.state, replies), list => abilitiesValues(abilitiesView(api.state, list)), ABILITIES_ABSORBED_MAX), replies.length ? abilitiesValues(view) : null);
  return view;
}
// Once you keep the list yourself, no reply is asked for everything again on its own.
function save(api, view, message, focus, force = false) {
  Object.assign(api.state.values, abilitiesValues(view), { 'abilities.filled': true });
  api.closeModal();
  changed(api, message, focus, force);
}

// ------------------------------------------------------------- rendering --
const EVENT_TEXT = {
  learned: (at, name) => `Reply ${at} added ${name}.`,
  unknown: (at, name) => `Reply ${at} mentioned ${name}, which is not one of your abilities, so it was left out.`,
  full: (at, name) => `Reply ${at} tried to add ${name} while ${ABILITY_LIMITS.items} abilities were already recorded. Remove one you no longer use.`,
  replaced: at => `Reply ${at} changed after your last edit. Its reports were already counted, so they are not counted again.`,
};
function trackingRow(state) {
  const on = tracking(state);
  return `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story add and reveal abilities</span><p>When you use an ability, it is noted with the story time, so its limitations hold. Everyone who sees it used, or is told about it, is added to who knows. A new power the story gives you is added here for you to check. Everyday skills, whole kinds of magic and mana stats are left out.</p></div><button type="button" class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="Let the story add and reveal abilities" data-action="abilities:tracking"><span></span></button></div>`;
}
function status(state, view) {
  if (!state.host) return note('In a chat with the Radiance Within preset selected, each story reply receives these abilities. This page shows sample abilities.');
  if (state.host.releaseStatus?.state === 'not-selected') return note('Abilities is on, but the Radiance Within preset is not selected in SillyTavern, so story replies do not receive it yet.');
  const asks = tracking(state) && view.started === false ? view.items.length ? ' The next one also adds any power your character already has that is missing here, and fills in the parts left empty.' : ' The next one writes down every power your character already has.' : '';
  const lines = [tracking(state) ? `Story replies receive your abilities and may report changes${view.lastUpdate != null ? `: the last one in reply ${view.lastUpdate}` : ''}.${asks}` : 'Story replies receive your abilities. Only you change them.'];
  const last = view.events.at(-1);
  // Said while it is news: not once a later reply changed something else.
  if (last && EVENT_TEXT[last.kind] && last.at >= (view.lastUpdate ?? 0)) lines.push(EVENT_TEXT[last.kind](last.at, last.name));
  if (view.dropped) lines.push(`${view.dropped} ${view.dropped === 1 ? 'line was' : 'lines were'} left out: about an ability you do not have, or unreadable.`);
  return note(esc(lines.join(' ')));
}
const paragraphs = text => esc(text);
function sourceText(ability) {
  if (ability.lore) return `From the lorebook ${ability.lore.book || ''}${ability.lore.title ? ` · ${ability.lore.title}` : ''}`;
  if (ability.source === 'story') return ability.addedAt > 0 ? `Added by the story in reply ${ability.addedAt}` : 'Added by the story';
  return 'Added by you';
}
// Every change with its reason, newest first; the last few without opening it.
function history(ability) {
  const log = abilityHistory(ability), count = ability.history.length, last = ability.history.at(-1);
  // Being added, with nothing since, is already said below the card.
  const news = ability.history.some(entry => entry.kind !== 'learned' || entry.reason);
  return log && news ? `<details class="ab-history"><summary>${icon('clock')}<span>${esc(`${last.text}${last.reason ? `: ${last.reason}` : ''}`)}</span><small>${count} ${count === 1 ? 'change' : 'changes'}</small></summary>${log}</details>` : '';
}
function abilityCard(ability) {
  const secret = !ability.everyone && !ability.knownBy.length;
  const tags = [ability.type, ability.level].filter(Boolean).map(tag => `<span class="ab-tag">${esc(tag)}</span>`).join('') + (ability.lost ? `<span class="ab-tag is-lost">${ability.sealed ? 'Sealed' : 'Lost'}</span>` : '');
  const parts = ABILITY_PARTS.filter(([key]) => ability[key]), used = lastUseText(ability);
  const picture = ability.image && validEmbeddedPortrait(ability.image, ABILITY_LIMITS.image)
    ? `<figure class="ab-picture"><img src="${esc(ability.image)}" alt="Picture for ${esc(ability.name)}"><figcaption class="w-actions">${btn(`${icon('image')} Change`, 'abilities:picture', `${idAttr(ability)} ${focusAttr('picture', ability.id)}`, 'btn small')}${btn('Remove', 'abilities:picture-remove', idAttr(ability), 'btn small text-danger')}</figcaption></figure>`
    : `<div class="ab-picture is-empty">${btn(`${icon('image')}<span>Add a picture</span>`, 'abilities:picture', `${idAttr(ability)} ${focusAttr('picture', ability.id)} aria-label="Add a picture for ${esc(ability.name)}"`, 'ab-picture-add')}</div>`;
  return `<article class="ab-card ${ability.lost ? 'is-lost' : ''}" aria-label="${esc(ability.name)}">
    <div class="ab-body">
      <header class="ab-head"><div class="ab-title"><h4>${esc(ability.name)}</h4>${tags ? `<div class="ab-tags">${tags}</div>` : ''}</div>
        <span class="ab-known ${secret ? 'is-secret' : ''}">${icon(secret ? 'lock' : 'eye')}<span>${esc(knownText(ability))}</span></span></header>
      ${ability.does ? `<p class="ab-does">${paragraphs(ability.does)}</p>` : '<p class="ab-does is-empty">No description yet. Edit it to tell the AI what this ability does.</p>'}
      ${parts.length ? `<div class="ab-trade">${parts.map(([key, label, tone]) => `<section class="ab-trade-col ${tone}"><h5>${label}</h5>${listOrText(ability[key])}</section>`).join('')}</div>` : ''}
      ${used ? `<p class="ab-used">${icon('wand')}<span>${esc(used)}</span></p>` : ''}
      ${history(ability)}
      <footer class="ab-foot"><span class="ab-source">${esc(sourceText(ability))}</span><div class="w-actions">${btn(`${icon('edit')} Edit`, 'abilities:edit', `${idAttr(ability)} ${focusAttr('edit', ability.id)}`, 'btn small')}${ability.lore ? btn(`${icon('refresh')} Update from lorebook`, 'abilities:lore-refresh', idAttr(ability), 'btn small') : ''}${btn('Remove', 'abilities:remove', idAttr(ability), 'btn small text-danger')}</div></footer>
    </div>
    ${picture}
  </article>`;
}
function renderPage(state) {
  const view = abilitiesView(state);
  const items = view.items, secret = items.filter(item => !item.everyone && !item.knownBy.length).length;
  const switchCard = card('Story tracking', '', trackingRow(state) + status(state, view) + `<div class="s-card-actions">${btn(`${icon('eye')} See what the AI receives`, 'abilities:prompt', '', 'btn secondary')}${tracking(state) && view.started !== false ? btn(`${icon('refresh')} Let the story fill in what is missing`, 'abilities:refill', focusAttr('refill'), 'btn') : ''}</div>`);
  const overview = `<div class="s-world-overview"><div class="s-world-top"><span class="eyebrow">ABILITIES</span>${badge(state.host ? 'Chat workspace' : 'Local preview')}</div>
    <h3>Your character’s spells, sword arts and unique powers</h3>
    <div class="s-world-meta"><span>${icon('wand')}${items.length} ${items.length === 1 ? 'ability' : 'abilities'}</span><span>${icon('lock')}${secret} secret</span><span>${icon('eye')}${items.length - secret} known to others</span></div>
    <p>The AI is told what each ability does, its pros and drawbacks, what it costs and its limitations. Only you know an ability until the story or you reveal it to someone.</p></div>`;
  const waiting = loreAbilityChoices(storyLore(state), items).filter(choice => !choice.linked && (choice.persona || choice.looks)).length;
  const loreHint = waiting ? note(`${waiting} ${waiting === 1 ? 'entry' : 'entries'} in your active lorebooks ${waiting === 1 ? 'reads' : 'read'} like ${waiting === 1 ? 'an ability' : 'abilities'} or ${waiting === 1 ? 'comes' : 'come'} from your persona’s lorebook. Use Add from a lorebook to bring ${waiting === 1 ? 'it' : 'them'} in.`) : '';
  const list = items.length ? `<div class="ab-list">${items.map(item => abilityCard(item)).join('')}</div>`
    : '<p class="w-empty">No abilities yet. Add one, or bring one in from a lorebook entry that describes it.</p>';
  return overview + switchCard + card(`Your abilities · ${items.length}`, 'Only your own. Edit any of them, and add a picture to tell them apart at a glance.',
    loreHint + list + `<div class="s-card-actions">${btn(`${icon('plus')} Add an ability`, 'abilities:new', focusAttr('new'), 'btn secondary')}${btn(`${icon('book')} Add from a lorebook`, 'abilities:lore', focusAttr('lore'), 'btn')}</div>`);
}
export function renderAbilities(state) { return renderPage(state); }

// --------------------------------------------------------------- editor --
const field = (label, input, hint = '') => `<label class="s-modal-field"><span>${label}</span>${input}${hint ? `<small class="ab-field-hint">${hint}</small>` : ''}</label>`;
const textInput = (name, value, max, placeholder = '', extra = '') => `<input name="${name}" value="${esc(value)}" maxlength="${max}" placeholder="${esc(placeholder)}" ${extra}>`;
const textArea = (name, value, max, placeholder = '', rows = 3) => `<textarea name="${name}" maxlength="${max}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
// When it was last used, as one line to write in: a story time, or the message it was used in.
const lastUsed = ability => !ability?.lastUse ? '' : ability.lastUse.when || placeText(ability.lastUse.at, 'Message');
function writtenUse(before, text) {
  if (!text) return { lastUse: undefined, uses: undefined };
  const at = /^(?:message|reply)\s+(\d{1,7})$/i.exec(text), why = before?.lastUse?.why;
  return { lastUse: { ...(at && Number(at[1]) ? { at: Number(at[1]) } : { at: 0, when: text }), ...(why ? { why } : {}) }, uses: before?.uses || 1 };
}
const timeNow = state => { try { return systemOn(state.values, 'world') ? sceneTime(worldView(state).scene) : ''; } catch { return ''; } };
function editor(api, ability) {
  const a = ability || { name: '', type: '', level: '', does: '', pros: '', drawbacks: '', cost: '', limits: '', everyone: false, knownBy: [], lost: false };
  const known = a.everyone ? 'everyone' : a.knownBy.length ? 'some' : 'you', now = timeNow(api.state);
  api.modal({
    title: ability ? `Edit ${ability.name}` : 'Add an ability',
    size: 'wide',
    body: `<div class="s-modal-form ab-form" data-guard-changes data-ability="${esc(ability?.id || '')}">
      <div class="ab-form-row is-three">${field('Name', textInput('ab-name', a.name, ABILITY_LIMITS.name, 'Frost Lance'))}${field('Type', textInput('ab-type', a.type, ABILITY_LIMITS.type, 'Spell, barrier, sword art…', 'list="ab-types"'))}${field('Level', textInput('ab-level', a.level, ABILITY_LIMITS.level, 'Novice, rank 2…'))}</div>
      <datalist id="ab-types">${ABILITY_TYPES.map(type => `<option value="${esc(type)}"></option>`).join('')}</datalist>
      ${field('What it does', textArea('ab-does', a.does, ABILITY_LIMITS.does, 'What happens when you use it, and how strong it is.', 3))}
      <div class="ab-form-row">${field('Pros', textArea('ab-pros', a.pros, ABILITY_LIMITS.field, 'One per line', 3))}${field('Drawbacks', textArea('ab-drawbacks', a.drawbacks, ABILITY_LIMITS.field * 2, 'Where it falls short, and what using it takes from you', 3))}</div>
      <div class="ab-form-row">${field('Cost', textArea('ab-cost', a.cost, ABILITY_LIMITS.field, '10 Mana, a drop of blood…', 2))}${field('Limitations', textArea('ab-limits', a.limits, ABILITY_LIMITS.field, 'Cooldown, range, what it needs…', 2))}</div>
      <div class="ab-form-row">${field('Who knows about it', `<select name="ab-known"><option value="you" ${known === 'you' ? 'selected' : ''}>Only you</option><option value="some" ${known === 'some' ? 'selected' : ''}>You and the people named here</option><option value="everyone" ${known === 'everyone' ? 'selected' : ''}>Everyone</option></select>`)}${field('People who know', textInput('ab-known-by', a.knownBy.join(', '), 600, 'Mira, Old Tomas'), 'Separate names with commas.')}</div>
      <div class="ab-form-row">${field('Can you use it now?', `<select name="ab-lost"><option value="no" ${a.lost ? '' : 'selected'}>Yes, it is ready to use</option><option value="sealed" ${a.lost && a.sealed ? 'selected' : ''}>No, it is sealed for now</option><option value="yes" ${a.lost && !a.sealed ? 'selected' : ''}>No, it is lost</option></select>`)}${field('Last used', textInput('ab-used', lastUsed(ability), ABILITY_LIMITS.when, now || '14 May · 17:49'), `${now ? `In the story it is now ${esc(now)}. ` : 'The story time, or “Message 12”. '}Leave it empty if you have not used it yet.`)}</div>
      <p class="w-hint">The AI treats this text as the truth about the ability. Anything you leave empty is simply not mentioned.</p></div>`,
    footer: footer(ability ? 'Save changes' : 'Add ability', 'abilities:save'),
  });
}
const names = value => [...new Set(String(value).split(/[,;\n]/).map(name => name.replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, ABILITY_LIMITS.known);

// -------------------------------------------------------------- pictures --
const pictureUploads = new Map();
async function rasterPicture(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new TypeError('Choose a PNG, JPEG, or WebP picture.');
  if (file.size > 6000000) throw new TypeError('Choose a picture of up to 6 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new TypeError('That picture could not be read. Try another image.')); image.src = url; });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40000000) throw new TypeError('Choose a smaller picture.');
    for (const [edge, quality] of [[256, .82], [200, .72], [144, .64]]) {
      const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d'); if (!context) throw new TypeError('Picture resizing is unavailable in this browser.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL('image/webp', quality);
      if (validEmbeddedPortrait(result, ABILITY_LIMITS.image)) return result;
    }
    throw new TypeError('This picture is still too large. Try a simpler or smaller picture.');
  } finally { URL.revokeObjectURL(url); }
}
// Opens in the click itself; the picture is read only after it is chosen.
function choosePicture(api, id) {
  const token = Symbol('ability-picture');
  pictureUploads.set(id, token);
  const picker = document.createElement('input'); picker.type = 'file'; picker.accept = 'image/png,image/jpeg,image/webp';
  picker.oncancel = () => { if (pictureUploads.get(id) === token) pictureUploads.delete(id); };
  picker.onchange = async () => {
    try {
      const file = picker.files?.[0]; if (!file) return;
      const picture = await rasterPicture(file);
      if (pictureUploads.get(id) !== token) return;
      setPicture(api, id, picture);
    } catch (error) { if (pictureUploads.get(id) === token) api.toast(error.message || 'That picture could not be added.', { error: true }); }
    finally { if (pictureUploads.get(id) === token) pictureUploads.delete(id); }
  };
  picker.click();
}
export function setPicture(api, id, picture) {
  const view = absorb(api), ability = view.items.find(item => item.id === id);
  if (!ability) return false;
  if (picture && !validEmbeddedPortrait(picture, ABILITY_LIMITS.image)) { api.toast('That picture could not be added.', { error: true }); return false; }
  if (picture && pictureChars(view.items) - ability.image.length + picture.length > ABILITY_LIMITS.images) {
    api.toast('Pictures for abilities are full. Remove a picture from another ability first.', { error: true });
    return false;
  }
  ability.image = picture || '';
  save(api, view, picture ? `Picture added to ${ability.name}.` : `Picture removed from ${ability.name}.`, [['picture', id]]);
  return true;
}

// ------------------------------------------------------------- lorebook --
function lorePicker(api) {
  const lore = storyLore(api.state), view = abilitiesView(api.state);
  const choices = loreAbilityChoices(lore, view.items);
  if (!choices.length) {
    api.modal({ title: 'Add from a lorebook', body: `${note('No lorebook entries apply to this chat yet. They come from the lorebooks active in SillyTavern: everything in your persona’s lorebook, and entries of the others that are always on or that the recent story names.')}`,
      footer: btn('Close', 'close-modal', '', 'btn secondary') });
    return;
  }
  const shown = choices.slice(0, 150);
  const row = choice => `<label class="ab-lore-row ${choice.linked ? 'is-linked' : ''}"><input type="checkbox" name="ab-lore" value="${esc(`${choice.bookId}:${choice.entryId}`)}" ${choice.linked ? 'disabled' : ''}><span><strong>${esc(choice.title)}</strong><small>${esc(choice.book)}${choice.persona ? ' · Persona lore' : ''}${choice.looks ? ' · Reads like an ability' : ''}${choice.linked ? ` · Already added as ${esc(choice.linked)}` : ''}</small><em>${esc(choice.content.replace(/\s+/g, ' ').slice(0, 160))}${choice.content.length > 160 ? '…' : ''}</em></span></label>`;
  api.modal({
    title: 'Add from a lorebook', size: 'wide',
    body: `<div class="s-modal-form" data-guard-changes><p class="w-hint">Entries from your active lorebooks, your persona’s lorebook and entries that read like an ability first. Each one you choose becomes an ability: lines such as “Cost:”, “Drawbacks:” or “Pros:” fill those parts, and the rest becomes what it does. You can edit everything afterwards.</p>
      <div class="ab-lore-list">${shown.map(row).join('')}</div>${choices.length > shown.length ? `<p class="w-hint">Showing the first ${shown.length} of ${choices.length} entries.</p>` : ''}</div>`,
    footer: footer('Add selected', 'abilities:lore-add'),
  });
}

// --------------------------------------------------------------- actions --
export async function handleAbilitiesAction(action, el, api) {
  if (!action.startsWith('abilities:')) return false;
  const a = action.slice(10), id = el.dataset?.id;
  if (a === 'tracking') {
    // What the story already reported is kept when its updates are paused.
    if (tracking(api.state)) Object.assign(api.state.values, abilitiesValues(absorb(api)));
    api.state.values['abilities.tracking'] = !tracking(api.state);
    // Replies written while the story could not change them count for nothing.
    if (tracking(api.state)) {
      const missed = abilityReplies(api.state).map(reply => reply.key);
      if (missed.length) api.state.values['abilities.absorbed'] = [...new Set([...get(api.state, 'abilities.absorbed', []), ...missed])].slice(-ABILITIES_ABSORBED_MAX);
    }
    changed(api, api.state.values['abilities.tracking'] ? 'The story can add and reveal abilities again.' : 'Only you change abilities now.');
  } else if (a === 'refill') {
    // Everything so far is taken in, so only the next reply's answer counts as the new fill.
    const view = absorb(api);
    Object.assign(api.state.values, abilitiesValues(view), { 'abilities.filled': false, 'abilities.before': null, 'abilities.tailIndex': -1, 'abilities.tailKeys': [] });
    changed(api, 'The next story reply adds the powers your character already has and fills in the parts left empty. Nothing here is removed.', [['new']]);
  } else if (a === 'prompt') {
    const text = abilitiesPrompt(abilitiesView(api.state), { user: userName(api.state), tracking: tracking(api.state), body: bodyTracked(api.state), latest: latestMessage(api.state) });
    api.modal({ title: 'What the AI receives', size: 'wide', body: `${api.state.host ? '' : note('In a chat, each story reply receives this text. {{user}} becomes your persona’s name.')}${text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : note('There are no abilities yet, and the story may not add any, so replies receive nothing.')}`, footer: btn('Close', 'close-modal', '', 'btn secondary') });
  } else if (a === 'new') {
    if (abilitiesView(api.state).items.length >= ABILITY_LIMITS.items) { api.toast(`Abilities keeps up to ${ABILITY_LIMITS.items}. Remove one first.`); return true; }
    editor(api, null);
  } else if (a === 'edit') {
    const ability = abilitiesView(api.state).items.find(item => item.id === id);
    if (ability) editor(api, ability);
  } else if (a === 'save') {
    const d = dialogOf(el), original = d.querySelector('[data-ability]')?.dataset.ability || '';
    const name = read(d, 'ab-name').replace(/\s+/g, ' ').trim().slice(0, ABILITY_LIMITS.name);
    if (!name) { api.toast('Give this ability a name.', { error: true }); return true; }
    const view = absorb(api);
    const clash = view.items.find(item => sameAbility(item.name, name) && item.id !== original);
    if (clash) { api.toast(`You already have ${clash.name}. Use another name, or edit ${clash.name}.`, { error: true }); return true; }
    const known = read(d, 'ab-known'), people = names(read(d, 'ab-known-by'));
    if (known === 'some' && !people.length) { api.toast('Name the people who know, or choose Only you.', { error: true }); return true; }
    const before = original ? view.items.find(item => item.id === original) : null;
    if (!before && view.items.length >= ABILITY_LIMITS.items) { api.toast(`Abilities keeps up to ${ABILITY_LIMITS.items}. Remove one first.`); return true; }
    // Fields left as they were keep what the story wrote meanwhile.
    const edited = key => !before || touched(d, `ab-${key}`);
    const next = normalizeAbility({
      ...(before || { id: newAbilityId(view.items.map(item => item.id)), source: 'you', history: [] }),
      ...Object.fromEntries(['name', 'type', 'level', ...ABILITY_TEXT.map(([key]) => key)].filter(edited).map(key => [key, key === 'name' ? name : read(d, `ab-${key}`)])),
      // "Everyone" keeps the names already listed; "Only you" makes it a secret again.
      ...(edited('known') || edited('known-by') ? { everyone: known === 'everyone', knownBy: known === 'you' ? [] : people } : {}),
      ...(edited('used') ? writtenUse(before, read(d, 'ab-used').replace(/\s+/g, ' ').trim()) : {}),
      ...(edited('lost') ? { lost: read(d, 'ab-lost') !== 'no', sealed: read(d, 'ab-lost') === 'sealed' } : {}),
    });
    if (!next) { api.toast('That ability could not be saved.', { error: true }); return true; }
    if (before) {
      const keys = ['name', 'type', 'level', ...ABILITY_TEXT.map(([key]) => key), 'everyone', 'lost', 'sealed'];
      const changes = keys.some(key => before[key] !== next[key]) || before.knownBy.join('\n') !== next.knownBy.join('\n') || lastUsed(before) !== lastUsed(next);
      if (changes) { next.history.push({ kind: 'edited', text: 'Edited by you' }); next.history = next.history.slice(-ABILITY_LIMITS.history); }
      view.items[view.items.indexOf(before)] = next;
    } else view.items.push(next);
    save(api, view, before ? `${name} is saved.` : `${name} is added.`, [['edit', next.id]], !before);
  } else if (a === 'remove') {
    const ability = abilitiesView(api.state).items.find(item => item.id === id);
    if (ability) api.modal({ title: `Remove ${ability.name}?`, body: `<p>${esc(ability.name)} leaves this chat, with its picture. The AI is no longer told about it.</p>`, footer: footer('Remove', 'abilities:remove-confirm', idAttr(ability)) });
  } else if (a === 'remove-confirm') {
    const view = absorb(api), ability = view.items.find(item => item.id === id);
    if (!ability) { api.closeModal(); return true; }
    view.items = view.items.filter(item => item.id !== id);
    save(api, view, `${ability.name} is removed.`, [['new']]);
  } else if (a === 'picture') {
    if (abilitiesView(api.state).items.some(item => item.id === id)) choosePicture(api, id);
  } else if (a === 'picture-remove') {
    pictureUploads.delete(id);
    setPicture(api, id, '');
  } else if (a === 'lore') {
    lorePicker(api);
  } else if (a === 'lore-add') {
    const d = dialogOf(el), lore = storyLore(api.state), view = absorb(api);
    const picked = [...d.querySelectorAll('[name="ab-lore"]')].filter(input => input.checked && !input.disabled).map(input => String(input.value));
    if (!picked.length) { api.toast('Choose at least one entry.', { error: true }); return true; }
    const choices = loreAbilityChoices(lore, view.items);
    let added = 0, skipped = 0;
    for (const ref of picked) {
      const choice = choices.find(item => `${item.bookId}:${item.entryId}` === ref);
      if (!choice || choice.linked || view.items.length >= ABILITY_LIMITS.items || view.items.some(item => sameAbility(item.name, choice.title))) { skipped++; continue; }
      const ability = abilityFromLore(choice, view.items.map(item => item.id));
      if (ability) { view.items.push(ability); added++; } else skipped++;
    }
    if (!added) { api.toast(skipped ? 'Those entries are already abilities, or their names are taken.' : 'Nothing was added.', { error: true }); return true; }
    save(api, view, `${added} ${added === 1 ? 'ability' : 'abilities'} added from the lorebook${skipped ? `; ${skipped} skipped because the name is taken` : ''}.`, [['lore']]);
  } else if (a === 'lore-refresh') {
    const ability = abilitiesView(api.state).items.find(item => item.id === id);
    if (ability) api.modal({ title: `Update ${ability.name} from the lorebook?`, body: `<p>The parts the lorebook entry describes replace what ${esc(ability.name)} says now, including your own edits to those parts. Parts the entry does not mention, who knows it and its picture stay as they are.</p>`, footer: footer('Update', 'abilities:lore-refresh-confirm', idAttr(ability)) });
  } else if (a === 'lore-refresh-confirm') {
    const view = absorb(api), ability = view.items.find(item => item.id === id);
    const found = ability && loreEntryFor(storyLore(api.state), ability.lore);
    if (!found) { api.toast('That lorebook entry is not among the lorebook entries that apply to this chat right now.', { error: true }); return true; }
    const parts = abilityFromText(found.entry.content), set = Object.entries(parts).filter(([key, value]) => value && ability[key] !== undefined);
    const next = normalizeAbility({ ...ability, ...Object.fromEntries(set) });
    next.history.push({ kind: 'lore', text: 'Updated from the lorebook' });
    next.history = next.history.slice(-ABILITY_LIMITS.history);
    view.items[view.items.indexOf(ability)] = next;
    save(api, view, `${ability.name} is updated from the lorebook.`, [['edit', id]]);
  } else return false;
  return true;
}
// Used by the search index and the tests.
export const abilityNamed = (state, name) => findAbility(abilitiesView(state).items, name);
export const knownToSomeone = (ability, name) => ability.everyone || ability.knownBy.some(other => sameName(other, name));
