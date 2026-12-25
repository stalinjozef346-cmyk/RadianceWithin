// The Blocks page: which blocks a chat keeps, the order of their tabs in the World
// State window, what the Character State bar shows, and your own custom blocks. What a
// block is asked for and how it is read is in ui/reply-panels.js.
import { icon, esc, card, get } from './ui.js';
import { reservedBlockTag } from './reply-blocks.js';
import { BAR_BLOCKS, keptBlocks, panelBlocks, panelPrompt, tagFromName, windowTabs } from './reply-panels.js';
import { systemOf, systemOn } from './systems.js';
import { leaveSystem, switchSystem, withBlock } from './system-switch.js';
import { bondsTracked } from './bonds-model.js';
import { notebookOn } from './notebook-model.js';
import { peopleInWindow, renderPeoplePlace } from './world-dock.js';

export const BLOCKS = [
  { id: 'world', name: 'World State', symbol: 'globe', page: 'world', open: 'Open World State', desc: 'Time, place, weather, and everyone in the scene: their mood, agenda, what is in their hands, and their opinion of you.' },
  { id: 'inventory', name: 'Inventory', symbol: 'archive', page: 'inventory', open: 'Open Inventory', desc: 'Only yours: every item your character carries, and the money on them.' },
  { id: 'quests', name: 'Quests & Tasks', symbol: 'flag', page: 'quests', open: 'Open Quests & Tasks', desc: 'What people and guilds asked of you, how far you are, and what it brings.' },
  { id: 'body', name: 'Body State', symbol: 'activity', page: 'body', open: 'Open Body State', desc: 'Your body, organ conditions, resources such as stamina and mana, and protective gear.' },
  { id: 'chatter', name: 'Character thoughts', symbol: 'language', desc: 'What the people in the scene really think. Only you read it; your character never hears it.' },
  { id: 'bonds', name: 'Bonds', symbol: 'heart', page: 'bonds', open: 'Open Bonds', desc: 'How each character feels about you. Every change needs a reason and comes a little at a time, so feelings grow believably.' },
];
const AUTOMATIC = { layout: { name: 'Building Layout', symbol: 'home', with: 'Comes with World State' }, abilities: { name: 'Abilities', symbol: 'wand', with: 'Has its own switch' }, people: { name: 'Character State', symbol: 'message', with: 'Character thoughts and Bonds' } };
const DEFAULT_ORDER = ['world', 'inventory', 'quests', 'body', 'bonds'];
export const BLOCK_LIMITS = Object.freeze({ name: 60, tag: 40, desc: 2000, content: 16000, blocks: 40 });

const btn = (label, action, extra = '', className = 'btn') => `<button type="button" class="${esc(className)}" data-action="${esc(action)}" ${extra}>${label}</button>`;
const customBlocks = state => get(state, 'blockStack.custom', []);
const order = state => get(state, 'blockStack.order', DEFAULT_ORDER);
const visibilityKey = id => `blockStack.overrides.${id}.visibility`;
const allBlocks = state => [...BLOCKS, ...customBlocks(state).map(block => ({ ...block, name: block.label, symbol: 'blocks', custom: true }))];
const visibilityOf = (state, block) => get(state, visibilityKey(block.id), block.visibility || 'open') === 'hidden' ? 'hidden' : 'open';
const dockOf = state => { try { return state.nativeMode ? state.host?.dock ?? null : null; } catch { return null; } };
const hostBlocks = state => { try { return state.nativeMode ? state.host?.blocks ?? null : null; } catch { return null; } };

function statusOf(state, block) {
  const hidden = visibilityOf(state, block) === 'hidden';
  if (block.id === 'chatter') return hidden ? 'Not written while hidden, since only you read them.' : 'Written with every reply.';
  if (block.custom) return hidden ? 'No tab. Every reply still writes it.' : 'Written with every reply.';
  if (systemOf(block.id) && !systemOn(state.values, block.id)) return `${block.name} is off. Switch it on on its page.`;
  if (block.id === 'bonds' && !bondsTracked(state.values)) return 'Has no fields, so there is nothing to keep.';
  if (block.id === 'body' && get(state, 'bodyState.tracking', true) === false) return 'Only you change it.';
  return hidden ? `${block.id === 'bonds' ? 'Not shown' : 'No tab'}. The story still keeps it.` : 'The story keeps it.';
}
// What a custom block says now, from the replies.
function saysNow(entry) {
  if (!entry) return '';
  const said = entry.text ?? (entry.rows ?? []).map(row => row.label ? `${row.label}: ${row.value}` : row.value).join(' · ');
  return said ? `<p class="s-block-now"><span>${entry.at >= 0 ? `Reply ${esc(entry.at + 1)}` : 'Starts at'}</span>${esc(said.length > 260 ? `${said.slice(0, 259).trimEnd()}…` : said)}</p>` : '';
}

function blockRow(state, block, at, last, says) {
  const id = `data-id="${esc(block.id)}"`, name = esc(block.name), move = (step, symbol, off) => btn(icon('down', symbol), `story:block-${step}`, `${id} data-focus-key="block:${esc(block.id)}:${step}" title="Move ${name} ${step}" aria-label="Move ${name} ${step}" ${off ? 'disabled' : ''}`, 'btn icon-btn small');
  const tools = [block.page ? `<button type="button" class="btn small" data-nav="${block.page}">${esc(block.open)}</button>` : '', block.id === 'bonds' ? btn('Edit trackers', 'bonds:trackers', id, 'btn small') : '', block.custom ? btn('Edit', 'story:block-edit', id, 'btn small') : ''].join('');
  return `<article class="s-block-row"><div class="s-block-head"><span class="s-block-symbol">${icon(block.symbol)}</span><div><h3>${name}</h3><span class="s-block-status">${esc(statusOf(state, block))}</span></div><div class="s-block-order">${move('up', 's-up-icon', at === 0)}${move('down', '', last)}</div></div><p>${esc(block.desc || 'Your own block.')}</p>${says}<div class="s-block-controls"><span class="select-wrap"><select data-setting="${esc(visibilityKey(block.id))}" aria-label="${name}: ${BAR_BLOCKS.includes(block.id) ? 'part of Character State' : 'tab in the World State window'}">${[['open', 'Shown'], ['hidden', 'Hidden']].map(([value, label]) => `<option value="${value}" ${value === visibilityOf(state, block) ? 'selected' : ''}>${label}</option>`).join('')}</select>${icon('down')}</span>${tools}${btn('Remove', 'story:block-remove', `${id} aria-label="Remove ${name}"`, 'btn small text-danger')}</div></article>`;
}
export function renderBlocks(state) {
  const all = allBlocks(state), active = order(state).map(id => all.find(block => block.id === id)).filter(Boolean), available = all.filter(block => !order(state).includes(block.id));
  const written = hostBlocks(state)?.panels?.custom ?? {};
  const kept = keptBlocks(state.values), shown = kept.filter(block => !block.hidden).map(block => block.id);
  const dock = dockOf(state), inWindow = peopleInWindow(dock);
  const tabs = windowTabs(shown, { abilities: systemOn(state.values, 'abilities'), layout: systemOn(state.values, 'layout'), people: inWindow }), bar = BAR_BLOCKS.filter(id => shown.includes(id)), hidden = active.filter(block => !shown.includes(block.id));
  const notShown = hidden.length ? `<p class="s-stack-hidden">Not shown: ${esc(hidden.map(block => block.name).join(', '))}.</p>` : '';
  const tab = id => { const auto = AUTOMATIC[id], block = auto ?? all.find(item => item.id === id); return `<li><span class="s-stack-summary-icon">${icon(block.symbol)}</span><span>${esc(block.name)}</span>${auto ? `<span class="s-stack-summary-status is-quiet">${esc(auto.with)}</span>` : ''}</li>`; };
  return `<div class="s-block-layout"><div>${card('Your blocks', 'Each one is a tab in the World State window. Character thoughts and Bonds are together in Character State instead. Hidden takes a block out of sight; Remove stops the story from keeping it.',
    active.length ? `<div class="s-block-stack">${active.map((block, at) => blockRow(state, block, at, at === active.length - 1, block.custom ? saysNow(written[block.id]) : '')).join('')}</div>`
      : `<div class="s-empty"><h3>No blocks yet</h3><p>Add one below. Until then, the story keeps nothing here.</p></div>`)}
 ${card('Add a block', available.length ? 'Blocks you took out are here, with everything they had.' : 'Every ready-made block is in use. Make one of your own for anything else you want the story to keep.',
    `${available.length ? `<div class="s-preset-chips">${available.map(block => btn(`${icon(block.symbol)} ${esc(block.name)}`, 'story:block-add', `data-id="${esc(block.id)}"`, 's-chip')).join('')}</div>` : ''}${btn(`${icon('plus')} Create custom block`, 'story:block-new', '', 'btn secondary')}`)}</div>
 <div>${card('World State window', tabs.length ? `${tabs.length} ${tabs.length === 1 ? 'tab' : 'tabs'}, in this order.` : '',
    tabs.length ? `<ol class="s-stack-summary">${tabs.map(tab).join('')}</ol>${notShown}` : '<div class="s-preview-launch"><p>No tab is shown. Add a block, switch one on, or set one to Shown.</p></div>')}
 ${bar.length ? card('Character State', inWindow ? 'A tab of the World State window.' : 'Under each reply.', `<ol class="s-stack-summary">${bar.map(tab).join('')}</ol>${renderPeoplePlace(dock)}`, 'people-place') : ''}
 ${card('What a reply is asked for', 'Character thoughts and your custom blocks are written by each story reply, where the story never shows them.', `<div class="s-card-actions">${btn(`${icon('eye')} See what the AI receives`, 'story:block-prompt', 'data-focus-key="blocks:prompt"', 'btn secondary')}</div>`)}
 </div></div>`;
}

// ---------------------------------------------------------------- editor --
const HELP = { fields: 'One field per line. Say what it starts at after a colon, such as “Fuel: 40/100”, or give a hint in brackets, such as “Weather: [sun, rain or fog]”. Leave it empty to let the story choose the lines.', text: 'What the story should write there, such as “Three short rumours, one per line”.' };
const label = (text, control, help = '') => `<label class="s-modal-field"><span>${esc(text)}</span>${control}${help ? `<small class="s-field-help">${esc(help)}</small>` : ''}</label>`;
const options = (list, value) => list.map(([id, name]) => `<option value="${id}" ${id === value ? 'selected' : ''}>${name}</option>`).join('');
function editor(api, block = null) {
  const kind = block?.kind === 'text' ? 'text' : 'fields', limit = (key, text) => Math.max(BLOCK_LIMITS[key], String(text ?? '').length);
  api.modal({ title: block ? 'Edit custom block' : 'Create custom block', body: `<div class="s-modal-form" data-guard-changes data-block-id="${esc(block?.id || '')}">
    ${label('Name', `<input name="block-name" maxlength="${limit('name', block?.label)}" value="${esc(block?.label || '')}" placeholder="e.g. Travel log">`, 'The name of its tab.')}
    ${label('What it keeps', `<textarea name="block-desc" rows="2" maxlength="${limit('desc', block?.desc)}" placeholder="e.g. How far we have come and what the road was like">${esc(block?.desc || '')}</textarea>`)}
    <div class="s-grid s-grid-two">${label('Content', `<select name="block-kind">${options([['fields', 'Fields'], ['text', 'Free text']], kind)}</select>`)}
    ${label('Tab in the World State window', `<select name="block-visibility">${options([['open', 'Shown'], ['hidden', 'Hidden']], block ? visibilityOf(api.state, block) : 'open')}</select>`)}</div>
    <label class="s-modal-field"><span>Fields or text</span><textarea name="block-content" rows="4" maxlength="${limit('content', block?.content)}">${esc(block?.content || '')}</textarea><small class="s-field-help">For fields: ${esc(HELP.fields)}</small><small class="s-field-help">For free text: ${esc(HELP.text)}</small></label>
    <details class="s-block-more"><summary>Tag ${icon('down')}</summary>${label('Tag in the reply', `<input name="block-tag" maxlength="60" value="${esc(block?.tag || '')}" placeholder="Made from the name">`, 'The story writes the block between these tags. You can leave it alone.')}</details></div>`,
  footer: `${block ? btn('Delete block', 'story:block-delete', `data-id="${esc(block.id)}"`, 'btn text-danger s-footer-left') : ''}${btn('Cancel', 'close-modal', '', 'btn secondary')}${btn('Save block', 'story:block-save', '', 'btn primary')}` });
}

const dialogOf = el => el.closest('dialog') || document.querySelector('dialog[open]') || document;
const read = (root, name, max) => (root.querySelector(`[name="${name}"]`)?.value ?? '').trim().slice(0, max);
function changed(api, message) { api.changed(); api.render(); if (message) api.toast(message); }
const STILL = 'Its records stay as they are.';

function save(el, api) {
  const dialog = dialogOf(el), v = api.state.values, id = dialog.querySelector('[data-block-id]')?.dataset.blockId || '', list = customBlocks(api.state), old = list.find(block => block.id === id);
  if (id && !old) { api.closeModal(); changed(api, 'This block is gone, so there was nothing to save.'); return; }
  const wrong = message => api.toast(message, { error: true });
  const size = (key, was) => Math.max(BLOCK_LIMITS[key], String(was ?? '').length);
  const name = read(dialog, 'block-name', size('name', old?.label)).replace(/\s+/g, ' ');
  if (!name) return wrong('Give the block a name.');
  if (!old && list.length >= BLOCK_LIMITS.blocks) return wrong(`A chat holds up to ${BLOCK_LIMITS.blocks} custom blocks. Delete one first.`);
  const taken = new Set(list.filter(block => block.id !== id).map(block => String(block.tag).toLowerCase())), typed = read(dialog, 'block-tag', 200).replace(/^<|>$/g, '').replace(/\s+/g, '_').replace(/[^A-Za-z0-9_]/g, '');
  const tag = typed || tagFromName(name, taken);
  if (!/^[A-Za-z]/.test(tag)) return wrong('A tag begins with a letter. Leave it empty to have one made from the name.');
  if (tag.length > BLOCK_LIMITS.tag) return wrong('Use a tag of up to 40 letters, numbers or underscores.');
  if (taken.has(tag.toLowerCase())) return wrong(`Another block already uses the tag ${tag}.`);
  if (tag !== old?.tag && reservedBlockTag(tag)) return wrong(`${tag} already means something else in a reply. Use another tag, such as ${tag.slice(0, 33)}_Custom.`);
  const block = { id: old?.id ?? freshId(api.state), label: name, tag, kind: read(dialog, 'block-kind', 10) === 'text' ? 'text' : 'fields', desc: read(dialog, 'block-desc', size('desc', old?.desc)), content: read(dialog, 'block-content', size('content', old?.content)), visibility: read(dialog, 'block-visibility', 10) === 'hidden' ? 'hidden' : 'open' };
  // It keeps its place in the list, and in the stack.
  v['blockStack.custom'] = old ? list.map(item => item.id === old.id ? block : item) : [...list, block];
  if (!old) v['blockStack.order'] = [...order(api.state), block.id];
  v[visibilityKey(block.id)] = block.visibility;
  if (old && old.tag !== tag) retire(api.state, old.tag);
  api.closeModal();
  changed(api, old && old.tag !== tag ? 'Saved. Under its new tag the block starts over with the next reply.' : old ? 'Block saved.' : api.state.nativeMode ? 'Block added. The next story reply writes it.' : 'Block added.');
}
// Earlier replies still carry a tag that is no longer used, so it keeps being left out
// of what the AI reads back.
function retire(state, tag) {
  const used = new Set(customBlocks(state).map(block => String(block.tag).toLowerCase()));
  state.values['blockStack.oldTags'] = [...new Set([...get(state, 'blockStack.oldTags', []), tag])].filter(item => !used.has(String(item).toLowerCase())).slice(-60);
}
function freshId(state) {
  const used = new Set(allBlocks(state).map(block => block.id)), base = `blk_${Date.now()}`;
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}_${n}`;
  return id;
}

export function handleBlockAction(action, el, api) {
  const name = action.slice(6), v = api.state.values, id = el.dataset.id, find = () => allBlocks(api.state).find(block => block.id === id);
  if (name === 'block-add') {
    if (!find()) return true;
    // A block that is a system comes back switched on, as its own switch would bring it back.
    if (systemOf(id)) switchSystem(api.state, id, true);
    v['blockStack.order'] = withBlock(order(api.state), id);
    changed(api);
  } else if (name === 'block-remove') {
    const block = find();
    if (systemOf(id)) leaveSystem(api.state, id);
    v['blockStack.order'] = order(api.state).filter(item => item !== id);
    changed(api, !block ? '' : block.custom ? `${block.name} is taken out. You can add it again below; Edit has a Delete button.` : block.id === 'chatter' ? 'Replies no longer write character thoughts.' : `The story no longer keeps ${block.name}. ${STILL}`);
  } else if (name === 'block-up' || name === 'block-down') {
    // Past anything in the stack that this version does not know.
    const known = new Set(allBlocks(api.state).map(block => block.id)), list = order(api.state).filter(item => known.has(item)), from = list.indexOf(id), to = from + (name === 'block-up' ? -1 : 1);
    if (from >= 0 && to >= 0 && to < list.length) { [list[from], list[to]] = [list[to], list[from]]; v['blockStack.order'] = list; changed(api); }
  } else if (name === 'block-new') editor(api);
  else if (name === 'block-edit') { const block = customBlocks(api.state).find(item => item.id === id); if (block) editor(api, block); }
  else if (name === 'block-save') save(el, api);
  else if (name === 'block-delete') {
    const block = customBlocks(api.state).find(item => item.id === id);
    if (block) api.modal({ title: `Delete ${block.label}?`, body: '<p>This takes the block out of this chat for good. What earlier replies wrote in it stays in those replies, unseen.</p>', footer: `${btn('Cancel', 'close-modal', '', 'btn secondary')}${btn('Delete block', 'story:block-delete-confirm', `data-id="${esc(id)}"`, 'btn primary')}` });
  } else if (name === 'block-delete-confirm') {
    const gone = customBlocks(api.state).find(block => block.id === id);
    v['blockStack.custom'] = customBlocks(api.state).filter(block => block.id !== id);
    if (gone) retire(api.state, gone.tag);
    v['blockStack.order'] = order(api.state).filter(item => item !== id);
    delete v[visibilityKey(id)];
    api.closeModal();
    changed(api, 'Block deleted.');
  } else if (name === 'block-prompt') {
    const host = hostBlocks(api.state), blocks = panelBlocks(v), off = api.state.host?.releaseStatus?.state === 'not-selected';
    const text = panelPrompt(blocks, { user: host?.user || '', char: host?.char || '', previous: host?.panels ?? null, notebook: notebookOn(v) });
    api.modal({ title: 'What the AI receives', size: 'wide', body: `<p>${!text ? 'Nothing: Character thoughts and custom blocks are not in use. The other blocks show theirs on their own pages.' : !api.state.nativeMode ? 'In a chat, this is added to each story reply.' : off ? 'Nothing is sent: Radiance Within does not run with the preset selected in SillyTavern.' : 'This is added to each story reply in this chat.'}</p>${text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : ''}`, footer: btn('Close', 'close-modal', '', 'btn secondary') });
  } else return false;
  return true;
}
