import { badge, card, esc, field, get, icon } from './ui.js';
import { systemOn, systemRow } from './systems.js';
import { findSpeaker, foldSpeaker } from './speaker-colors.js';

// The palette: in a chat, each name and color is sent with every story reply
// while Dialogue Colors is on (native-dialogue.js palettePrompt).
export const dialogueColorDefaults = {
  'dialogueColors.assignments': [
    { id: 'traveler', name: 'The traveler', traits: 'Curious, warm, and hopeful. A gentle gold feels right.', color: '#F2D08C', avoid: 'Harsh neon colors' },
    { id: 'keeper', name: 'The archive keeper', traits: 'Reserved and thoughtful. A calm blue suits their voice.', color: '#9CC5FF', avoid: 'Bright red and orange' },
  ],
};

const PALETTE = [
  ['Warm gold', '#F2D08C'], ['Soft blue', '#9CC5FF'], ['Sage', '#A9DCC3'],
  ['Lavender', '#C8B5F1'], ['Rose', '#F0B6C6'], ['Warm white', '#F4EAD4'],
];
const isColor = value => typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value);
const safeColor = value => isColor(value) ? value.toUpperCase() : '#F4EAD4';
const assignments = state => {
  const value = get(state, 'dialogueColors.assignments', []);
  return Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];
};
const button = (label, action, extra = '', cls = 'btn btn-sm') => `<button type="button" class="${esc(cls)}" data-action="colors:${action}" ${extra}>${label}</button>`;
const swatch = color => `<span class="dc-swatch" style="--character-color:${safeColor(color)}" aria-hidden="true"></span>`;

function assignmentCard(item, observations = []) {
  const color = safeColor(item.color);
  return `<article class="dc-assignment">
    <div class="dc-character">
      <span class="dc-avatar" style="--character-color:${color}" aria-hidden="true">${icon('message')}</span>
      <div class="dc-character-name"><h3>${esc(item.name || 'Unnamed character')}</h3><span>${item.sourceAvatar?'Bound to character card':'Assigned by you'}</span></div>
      ${button(`${icon('pen')} Edit`, 'edit', `data-id="${esc(item.id)}" aria-label="Edit color for ${esc(item.name || 'this character')}"`, 'btn btn-sm btn-subtle')}
    </div>
    <dl class="dc-guidance"><div><dt>Personality &amp; color guidance</dt><dd>${esc(item.traits || 'Add a few notes about their voice and personality.')}</dd></div><div><dt>Colors to avoid</dt><dd>${esc(item.avoid || 'No preference yet')}</dd></div></dl>
    <div class="dc-tracking">
      ${observations.length ? `<span>Last displayed on reply ${observations.at(-1).index+1}. ${observations.at(-1).before===item.color?'Color already matched.':observations.at(-1).before?'Display color corrected.':'Display color applied.'}</span>`:''}
      <div><span class="dc-track-label">Assigned color</span><span class="dc-color-value">${swatch(color)}<code>${color}</code></span></div>
    </div>
  </article>`;
}

// The colors the story chose itself for speakers you have not given one.
function storyPicks(state, list) {
  if (!state.nativeMode || !systemOn(state.values, 'colors')) return [];
  let story = [];
  try { story = state.host?.colors?.story; } catch { story = []; }
  // Whoever spoke last comes first.
  const last = item => item.last ?? item.index ?? -1, named = list.filter(item => typeof item.name === 'string');
  return (Array.isArray(story) ? story : []).filter(item => item && typeof item.name === 'string' && isColor(item.color) && !findSpeaker(item.name, named) && !(item.was ?? []).some(name => findSpeaker(name, named))).sort((a, b) => last(b) - last(a)).slice(0, 200);
}
function storyCard(item) {
  const color = safeColor(item.color);
  return `<article class="dc-assignment dc-story-pick">
    <div class="dc-character">
      <span class="dc-avatar" style="--character-color:${color}" aria-hidden="true">${icon('message')}</span>
      <div class="dc-character-name"><h3>${esc(item.name)}</h3><span>Chosen by the story${Number.isSafeInteger(item.index) ? ` in reply ${item.index + 1}` : ''}${Number.isSafeInteger(item.last) && item.last > item.index ? `, last used in reply ${item.last + 1}` : ''}</span></div>
      ${button(`${icon('pen')} Change`, 'adopt', `data-name="${esc(item.name)}" data-color="${color}" aria-label="Change the color for ${esc(item.name)}"`, 'btn btn-sm btn-subtle')}
    </div>
    <div class="dc-tracking"><div><span class="dc-track-label">Color</span><span class="dc-color-value">${swatch(color)}<code>${color}</code></span></div></div>
  </article>`;
}

export function renderDialogueColors(state) {
  const list = assignments(state);
  const picks = storyPicks(state, list);
  const observed = state.host?.inspectDialogue?.() || [];
  const away = state.host?.hasChat === false;
  const own = systemRow(state, 'colors', away?'Story replies color each speaker’s quoted speech. The story picks a color for every new speaker by itself and keeps it for the rest of that chat. With a fixed Radiance Within preset, also switch on its Dialogue Colors card in Prompt Manager.':state.nativeMode?'Story replies color each speaker’s quoted speech. The story picks a color for every new speaker by itself, and it is saved below so they keep it for the rest of the chat. Change any of them, or add your own, and the story uses your choice. With a fixed Radiance Within preset, also switch on its Dialogue Colors card in Prompt Manager.':'Story replies color each speaker’s quoted speech with the colors below.');
  if (away) return card('Character colors', 'Give every voice a color that fits.', own + '<div class="dc-empty"><p>Each chat keeps its own character colors. Open a chat to see or change them.</p></div>', 'dialogue-colors-panel');
  return card('Character colors', 'Give every voice a color that fits.', own +
    `<div class="dc-section-head"><div><h3>Character palette</h3><p>Your choices stay with each character when you edit their name or notes.</p></div>${button(`${icon('plus')} Add character`, 'new')}</div>
    <div class="dc-preview-label">${!state.nativeMode?badge('Local palette'):systemOn(state.values,'colors')?badge('Sent with each reply'):''}<span>${state.nativeMode?'While Dialogue Colors is on, each story reply is told these colors. When there are more than 24, it hears of the people around lately and of your own choices. A name you add yourself should be the one the story uses.':'The reading sample uses the traveler and keeper colors when assigned.'}</span></div>
    ${list.length || picks.length ? `<div class="dc-assignment-grid">${list.map(item => assignmentCard(item,observed.filter(row => row.assignment===item.id))).join('')}${picks.map(storyCard).join('')}</div>` : `<div class="dc-empty"><p>${state.nativeMode ? 'No character colors yet. With Dialogue Colors on, the story gives each new speaker a color and it shows up here. You can also add one yourself.' : 'No character colors yet. Add a character to start your palette.'}</p></div>`}
    `, 'dialogue-colors-panel');
}

function openEditor(api, item = null) {
  const color = safeColor(item?.color || PALETTE[0][1]);
  const speaker = api.state.host?.currentSpeaker?.();
  api.modal({
    title: item?.id ? 'Edit character color' : 'Add character color',
    body: `<div class="dc-editor" data-guard-changes data-color-id="${esc(item?.id || '')}">
      ${field('Character name', `<input name="color-name" maxlength="100" value="${esc(item?.name || '')}" placeholder="e.g. The traveler">`)}
      ${speaker ? field('Character card', `<label><input type="checkbox" name="color-card" value="${esc(speaker.avatar)}" ${item?.sourceAvatar===speaker.avatar?'checked':''}> Use for ${esc(speaker.name)} in this chat</label>`) : ''}
      ${field('Personality & color guidance', `<textarea name="color-traits" rows="3" maxlength="1000" placeholder="Describe their voice and the feeling their color should have.">${esc(item?.traits || '')}</textarea>`, 'These are your notes; no personality is inferred automatically.')}
      ${field('Assigned color', `<input type="color" class="dc-color-picker" name="color-value" value="${color}">`, 'Choose a color, or start with one of the shades below.')}
      <div class="dc-palette" role="group" aria-label="Suggested colors">${PALETTE.map(([name, value]) => button(`${swatch(value)}<span>${name}</span>`, 'pick', `data-color="${value}" aria-label="Choose ${name}, ${value}"`, 'dc-palette-choice')).join('')}</div>
      ${field('Colors to avoid', `<input name="color-avoid" maxlength="300" value="${esc(item?.avoid || '')}" placeholder="e.g. Bright red, neon green">`, 'Use this to note colors that feel wrong for the character.')}
    </div>`,
    footer: `${item ? button('Remove assignment', 'remove', `data-id="${esc(item.id)}"`, 'btn btn-danger dc-remove') : ''}<button type="button" class="btn" data-action="close-modal">Cancel</button>${button('Save assignment', 'save', '', 'btn btn-primary')}`,
  });
}

function finish(api, message) {
  api.closeModal();
  api.changed();
  api.render();
  api.toast(message);
}

export function handleDialogueColorAction(name, el, api) {
  if (!name.startsWith('colors:')) return false;
  const action = name.slice(7);
  const list = assignments(api.state);
  if (action === 'new') {
    openEditor(api);
  } else if (action === 'edit') {
    const item = list.find(entry => entry.id === el.dataset.id);
    if (item) openEditor(api, item);
  } else if (action === 'adopt') {
    // A color the story chose becomes yours to change; it keeps its name and color until you do.
    openEditor(api, { name: el.dataset.name || '', color: isColor(el.dataset.color) ? el.dataset.color : PALETTE[0][1], traits: '', avoid: '' });
  } else if (action === 'pick') {
    const picker = el.closest('dialog')?.querySelector('[name="color-value"]');
    if (picker && isColor(el.dataset.color)) picker.value = el.dataset.color;
  } else if (action === 'save') {
    const form = el.closest('dialog')?.querySelector('[data-color-id]');
    if (!form) return true;
    const read = key => (form.querySelector(`[name="color-${key}"]`)?.value || '').trim();
    const characterName = read('name');
    const color = read('value');
    if (!characterName) { api.toast('Give this character a name.'); return true; }
    if (!isColor(color)) { api.toast('Choose a color in #RRGGBB format.'); return true; }
    const original = form.dataset.colorId;
    if (list.some(item => item.id !== original && foldSpeaker(item.name) === foldSpeaker(characterName))) { api.toast(`${characterName} already has a color. Edit that one.`); return true; }
    if (original && !list.some(item => item.id === original)) { api.toast('This assignment has changed. Open it again to edit.'); return true; }
    let id = original;
    if (!id) {
      const base = `character_${Date.now().toString(36)}`;
      id = base;
      let suffix = 1;
      while (list.some(item => item.id === id)) id = `${base}_${suffix++}`;
    }
    const cardChoice = form.querySelector('[name="color-card"]');
    const previous = list.find(record => record.id === id);
    const sourceAvatar = cardChoice?.checked ? api.state.host?.currentSpeaker?.()?.avatar : (cardChoice && previous?.sourceAvatar===cardChoice.value) ? '' : (previous?.sourceAvatar ?? '');
    if (cardChoice?.checked && sourceAvatar !== cardChoice.value) { api.toast('The active card changed. Reopen the editor.'); return true; }
    if (sourceAvatar && list.some(record=>record.id!==id && record.sourceAvatar===sourceAvatar)) {api.toast('This card already has an assignment. Edit its existing color.');return true;}
    const item = { id, sourceAvatar, name: characterName.slice(0, 100), traits: read('traits').slice(0, 1000), color: color.toUpperCase(), avoid: read('avoid').slice(0, 300) };
    api.state.values['dialogueColors.assignments'] = original ? list.map(entry => entry.id === original ? item : entry) : [...list, item];
    finish(api, 'Character color saved.');
  } else if (action === 'remove') {
    api.state.values['dialogueColors.assignments'] = list.filter(item => item.id !== el.dataset.id);
    finish(api, 'Character color assignment removed.');
  } else return false;
  return true;
}
