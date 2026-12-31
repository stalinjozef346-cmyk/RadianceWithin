// The World State and Inventory pages. Both show the author's stored values
// plus, while tracking is on, what this chat's story replies changed (see
// world-model.js). The author's first edit takes the story's changes so far
// into the stored values.
import { icon as sharedIcon, esc, card, editedField, get, touched } from './ui.js';
import {
  cardSignature, ARC_PHASES, CARD_FEEDS, CARD_LIMITS, FEED_PART, NPC_FIELDS, OFFSCREEN_LAPSE, PLAYER_FIELDS, SCENE_FIELDS, SCENE_PACES, SEASON_NAMES, WORLD_ABSORBED_MAX, WORLD_LIMITS, WORLD_PARTS,
  belongingsParts, cardFeed, cardValue, emptyPerson, handsParts, normalizeCard, normalizeOff, partTracked, placeOf, projectWorld, isPlayerName, rebaseWorld, recordChange, sameCurrency, sameItem, sameLabel, sameName, samePlace, startingWorld, packedBefore, threadList, trackedReplies, wealthRows, worldPrompt, worldValues, worldsBefore,
} from './world-model.js';
import { TAKE_BACK_MAX } from './last-reply.js';
import { addMinutes, clockValue, sceneTime, storyClock } from './world-clock.js';
import { findStatusBlock } from './card-status.js';
import { storyPeople } from './story-people.js';
import { systemOn } from './systems.js';
// Planted Seeds is a sealed section of this page (seeds.js reads the story time from here).
import { renderSeedsSection } from './seeds.js';
import { getCurrencies, renderCurrencies } from './world-currency.js';
// The World State window's own panels: both pages draw them, with their edit buttons.
import { renderLiveInventory, renderLiveWorld } from './live-panels.js';
import { speakerColors } from './speaker-colors.js';
import { placeText } from './message-place.js';

const icon = name => sharedIcon(({ edit: 'pen', x: 'close' })[name] || name);
const btn = (label, action, extra = '', className = 'btn') => `<button type="button" class="${esc(className)}" data-action="${esc(action)}" ${extra}>${label}</button>`;
const note = (text, tone = '') => `<div class="s-note ${esc(tone)}">${icon('info')}<span>${text}</span></div>`;
const footer = (label, action, extra = '') => btn('Cancel', 'close-modal', '', 'btn secondary') + btn(label, action, extra, 'btn primary');
const dialogOf = el => el.closest('dialog') || document.querySelector('dialog[open]') || el.closest('[role="dialog"]') || document;
const read = (root, name) => (root.querySelector(`[name="${esc(name)}"]`)?.value?.trim() || '').slice(0, 65536);
const oneLine = (root, name) => read(root, name).replace(/\s+/g, ' ');
const fold = text => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
function modalField(name, label, value = '', type = 'text', hint = '', extra = '', max = type === 'textarea' ? 4000 : 400) {
  return `<label class="s-modal-field"><span>${esc(label)}</span>${type === 'textarea'
    ? `<textarea name="${esc(name)}" rows="${max < 400 ? 2 : 3}" maxlength="${max}" placeholder="${esc(hint)}" ${extra}>${esc(value)}</textarea>`
    : `<input name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" maxlength="${max}" placeholder="${esc(hint)}" ${extra}>`}</label>`;
}
function modalSelect(name, label, options, value) {
  return `<label class="s-modal-field"><span>${esc(label)}</span><span class="select-wrap"><select name="${esc(name)}">${options.map(o => `<option value="${esc(o.value)}" ${o.value === value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>${icon('down')}</span></label>`;
}
// Keys for the controls focus returns to after a change redraws the page.
const focusAttr = (...parts) => `data-focus-key="${esc(['world', ...parts].map(part => fold(part)).join(':'))}"`;
function settleFocus(keys) {
  const doc = globalThis.document;
  if (!doc?.querySelector) return;
  const active = doc.activeElement;
  if (active && active !== doc.body && active.isConnected && !active.closest?.('dialog')) return;
  const quote = value => globalThis.CSS?.escape ? CSS.escape(value) : value.replace(/["\\]/g, '\\$&');
  for (const key of keys) {
    const node = doc.querySelector(`#app [data-focus-key="${quote(['world', ...key].map(part => fold(part)).join(':'))}"]`);
    if (node && !node.disabled && node.getClientRects?.().length) { node.focus(); return; }
  }
  doc.getElementById('page-content')?.focus({ preventScroll: true });
}
function changed(api, message, focus = []) { api.changed(); api.render(); settleFocus(focus); if (message) api.toast(message); }

// ------------------------------------------------------------------ view --
const order = state => get(state, 'blockStack.order', []);
// World State and Inventory each have their own switch.
const tracking = (state, part = 'world') => partTracked(state.values, part);
export function worldParts(state) {
  const list = order(state);
  return { world: tracking(state) && list.includes('world'), inventory: tracking(state, 'inventory') && list.includes('inventory') };
}
function worldReplies(state) {
  return state.nativeMode ? trackedReplies(state.values, state.host?.worldState?.replies) : [];
}
const userName = state => { const name = state.host?.worldState?.user; return typeof name === 'string' && name.trim() ? name.trim() : ''; };
const hostWorld = state => state.nativeMode && state.host?.worldState && typeof state.host.worldState === 'object' ? state.host.worldState : null;
const latestOf = state => { const latest = hostWorld(state)?.latest; return Number.isSafeInteger(latest) && latest >= 0 ? latest : 0; };
// What the character's own status block last said, for its listed lines.
function cardReadings(state) {
  const read = hostWorld(state)?.card;
  return Array.isArray(read) ? read.filter(entry => entry && typeof entry.value === 'string' && Number.isSafeInteger(entry.index)) : [];
}
// The story clock moves only with the story, never with real time (an older chat's
// world.clockRuns is ignored).
const clockRuns = () => false;
// Every update in the chat, those of a paused part too; null while the chat was not read.
const chatReplies = state => { const replies = hostWorld(state)?.replies; return Array.isArray(replies) ? replies : null; };
// The world as shown: stored values plus this chat's story changes, with the
// story clock run on to now.
export function worldView(state, replies = worldReplies(state), now = Date.now(), all = chatReplies(state), latest = latestOf(state)) {
  const user = userName(state), host = hostWorld(state);
  const listed = normalizeCard(get(state, 'world.card', []));
  // The status block only counts while tracking is on, as story replies do.
  const card = tracking(state) ? cardReadings(state).map(entry => {
    const item = listed.find(line => sameLabel(line.label, entry.label) && (line.path === true) === (entry.path === true));
    // A line the character leaves out feeds nothing.
    return item?.feeds && item.show ? { feeds: item.feeds, value: cardValue(item, entry.value), index: entry.index, sig: entry.sig ?? cardSignature(entry), ...(entry.backfill ? { backfill: true } : {}) } : null;
  }).filter(Boolean) : [];
  const stamps = Array.isArray(host?.stamps) ? host.stamps.map(ms => Number.isFinite(ms) && ms > 0 ? ms : NaN) : [];
  const running = { runs: clockRuns(state), savedStamp: get(state, 'world.savedStamp', 0), savedAt: get(state, 'world.savedAt', -1), stamps };
  const { stored, from } = startingWorld(state.values, all), aliases = Array.isArray(host?.aliases) ? host.aliases : [];
  const view = projectWorld(stored, replies, { from, absorbed: get(state, 'world.absorbed', []), playerNames: [user, ...aliases].filter(Boolean), currencies: get(state, 'world.currencies', []),
    tail: { index: get(state, 'world.tailIndex', -1), keys: get(state, 'world.tailKeys', []) },
    latest, off: get(state, 'world.off', []), card, savedAt: get(state, 'world.savedAt', -1), savedCard: get(state, 'world.savedCard', null), running });
  const clock = storyClock(view, { ...running, now });
  view.scene = { ...view.scene, date: clock.date, clock: clock.clock };
  view.scene.time = sceneTime(view.scene);
  view.clock = clock;
  return view;
}
// What positions said before the ones shown, since the story came to this place: the newest four of each
// person, newest first.
function earlierPositions(replies, location) {
  const said = [];
  let here = true;
  for (let i = replies.length - 1; i >= 0 && here && said.length < 120; i--) {
    const ops = Array.isArray(replies[i]?.ops) && replies[i].part !== 'inventory' ? replies[i].ops : [];
    here = !ops.some(op => op?.op === 'scene' && op.field === 'location' && op.value && !samePlace(op.value, location));
    // The reply that brought the story here may have said the position before its new place.
    if (here) said.push(...ops.filter(op => op?.op === 'set' && op.field === 'position' && typeof op.value === 'string' && op.value.trim()).reverse());
  }
  return (isWho, now) => {
    const was = [...new Set(said.filter(op => isWho(op.who)).map(op => op.value))].filter(value => value !== now).slice(0, 4);
    return was.length ? { was } : {};
  };
}
// Where the story has been and is now, for the Building Layout: every location
// line of this chat's replies (and of the character's status block) in order,
// the location shown now, and who is in the scene.
export function worldPlaces(state) {
  const replies = worldReplies(state), view = worldView(state, replies), off = new Set(normalizeOff(get(state, 'world.off', [])));
  const history = [];
  if (!off.has('location')) {
    for (const reply of replies) {
      if (!reply || reply.part === 'inventory' || !Number.isSafeInteger(reply.index) || !Array.isArray(reply.ops)) continue;
      for (const op of reply.ops) if (op?.op === 'scene' && op.field === 'location' && typeof op.value === 'string' && op.value.trim()) history.push({ index: reply.index, value: op.value });
    }
    if (tracking(state)) {
      const listed = normalizeCard(get(state, 'world.card', []));
      for (const entry of cardReadings(state)) {
        const item = listed.find(line => sameLabel(line.label, entry.label) && (line.path === true) === (entry.path === true));
        if (item?.show && item.feeds === 'location') history.push({ index: entry.index, value: cardValue(item, entry.value) });
      }
    }
    history.sort((a, b) => a.index - b.index);
  }
  const latest = history.at(-1)?.value === view.scene.location ? history.at(-1).index : null, was = off.has('position') || off.has('location') ? () => ({}) : earlierPositions(replies, view.scene.location);
  return {
    tracking: state.nativeMode === true && tracking(state), requested: order(state).includes('world'), locationOff: off.has('location'),
    location: off.has('location') ? '' : view.scene.location || '', latest, history, sky: ['weather', 'season'].filter(part => !off.has(part)).map(part => view.scene[part] || '').join(' ').trim(),
    // What a part that is switched off last held says nothing about now.
    cast: off.has('cast') ? [] : presentOf(view).map(person => ({ name: person.name, position: off.has('position') ? '' : person.position || '', ...was(who => sameName(who, person.name), person.position) })),
    // People the story knows who are not in the scene.
    away: off.has('cast') ? [] : view.cast.filter(person => !person.present).map(person => person.name),
    user: userName(state), userPosition: off.has('player') || off.has('position') ? '' : view.player?.position || '', userWas: off.has('player') ? [] : was(who => isPlayerName(who, [userName(state), ...(Array.isArray(state.host?.worldState?.aliases) ? state.host.worldState.aliases : [])].filter(Boolean)), view.player?.position).was ?? [],
  };
}
// The author's save: the stored clock now holds the time shown, and runs on from this moment.
function markSaved(api) {
  api.state.values['world.savedAt'] = latestOf(api.state);
  api.state.values['world.savedStamp'] = Date.now();
  // What the status block says now: the same readings do not undo this save, new ones do.
  api.state.values['world.savedCard'] = cardReadings(api.state).map(entry => typeof entry.sig === 'string' ? entry.sig : cardSignature(entry)).slice(0, 96);
}
// Everything shown now, status block values included, becomes the stored
// world: for a change after which something no longer feeds it.
function keepCurrent(api) {
  const view = absorbWorld(api);
  store(api, view);
  return view;
}
// The last replies taken in can still be swiped or deleted: what the world was before each of them, as it
// was before the author's change that is being made (`undo.full` is the world they saw).
let undo = null;
function store(api, view, change) {
  const v = api.state.values;
  Object.assign(v, worldValues(view));
  v['world.before'] = undo && packedBefore(undo.levels.map(({ index, keys, before }) => ({ index, keys, values: worldValues(rebaseWorld(before, undo.full, view, change)) })));
  undo = null;
  markSaved(api);
}
// The author's own change takes everything the story has done so far into
// the stored values. Those replies then count once, even after a swipe.
function absorbWorld(api) {
  const replies = worldReplies(api.state), view = worldView(api.state, replies), v = api.state.values, all = chatReplies(api.state) ?? [];
  const held = new Set(get(api.state, 'world.absorbed', [])), known = new Set(worldsBefore(v['world.before']).flatMap(level => level.keys)), levels = [];
  for (const index of [...new Set(all.map(reply => reply.index))].sort((a, b) => b - a).slice(0, TAKE_BACK_MAX)) {
    const keys = all.filter(reply => reply.index === index).map(reply => reply.key), earlier = reply => reply.index < index;
    // One the saved world holds, and nothing says any more what it was without it.
    if (levels.length && keys.some(key => held.has(key)) && !keys.some(key => known.has(key))) break;
    levels.push({ index, keys, before: worldView(api.state, replies.filter(earlier), Date.now(), all.filter(earlier), index) });
  }
  undo = levels.length ? { full: structuredClone(view), levels } : null;
  if (!replies.length) return view;
  // A swiped version that is not in the saved world any more counts again when it comes back.
  const { gone } = startingWorld(v, all);
  Object.assign(v, worldValues(view));
  markSaved(api);
  v['world.absorbed'] = [...new Set([...get(api.state, 'world.absorbed', []).filter(key => !gone.includes(key)), ...replies.map(reply => reply.key)])].slice(-WORLD_ABSORBED_MAX);
  // The latest reply taken in, and its Inventory blocks: a new version of them must not count items and money again.
  const last = Math.max(...replies.map(reply => reply.index));
  v['world.tailIndex'] = last;
  v['world.tailKeys'] = replies.filter(reply => reply.index === last && reply.part !== 'world').map(reply => reply.key).slice(-16);
  return view;
}
function save(api, view, message, focus, change) {
  store(api, view, change);
  api.closeModal();
  changed(api, message, focus);
}

const EVENT_TEXT = {
  'cast-full': at => `Reply ${at} named someone new while ${WORLD_LIMITS.cast} people were already in the scene, so they were left out.`,
  'items-full': at => `Reply ${at} added an item while the inventory already held ${WORLD_LIMITS.items} kinds of items, so it was left out.`,
  'threads-full': at => `Reply ${at} opened a thread while ${WORLD_LIMITS.threads} were open, so it was left out.`,
  'wealth-full': at => `Reply ${at} named a new currency while ${WORLD_LIMITS.currencies} were already carried, so it was left out.`,
  'item-unknown': (at, name) => `Reply ${at} used up or gave away ${name ? `“${name}”` : 'something'}, which is not in the inventory, so nothing changed.`,
  'world-long': (at, count) => `Reply ${at} wrote more than ${WORLD_LIMITS.ops} lines about the scene, so its last ${count} were left out.`,
  'inventory-long': (at, count) => `Reply ${at} wrote more than ${WORLD_LIMITS.ops} lines about your belongings, so its last ${count} were left out.`,
  replaced: at => `Reply ${at} changed after your last edit. Its scene changes count, but its item and money changes were already counted, so check the Inventory.`,
};
const PART_EVENTS = { world: ['cast-full', 'threads-full', 'world-long'], inventory: ['inventory-long', 'items-full', 'wealth-full', 'item-unknown', 'replaced'] };
function trackingStatus(state, view, part) {
  if (!state.host) return note(`In a chat with the Radiance Within preset selected, each story reply receives ${part === 'world' ? 'the scene' : 'your belongings'} and reports what changed. This page shows the sample ${part === 'world' ? 'scene' : 'inventory'}.`);
  if (state.host.releaseStatus?.state === 'not-selected') return note('The Radiance Within preset is not selected in SillyTavern, so story replies do not receive this yet.');
  // After your own edit the replies are taken in, so the history still knows the last one.
  const lastChange = part === 'world' ? view.lastWorld : view.lastInventory ?? view.log.filter(entry => !entry.own).at(-1)?.at ?? null;
  const lines = [`Tracking this chat${lastChange != null ? `: last change in reply ${lastChange}` : ''}.`];
  if (part === 'inventory' && !view.inventoryStarted) lines.push('The next story reply is asked to write down everything your character already has.');
  const last = view.events.filter(item => PART_EVENTS[part].includes(item.kind)).at(-1);
  if (last && EVENT_TEXT[last.kind]) lines.push(EVENT_TEXT[last.kind](last.at, last.name));
  const dropped = part === 'world' ? view.droppedWorld : view.droppedInventory;
  if (dropped) lines.push(part === 'world'
    ? `${dropped} ${dropped === 1 ? 'detail was' : 'details were'} left out because ${dropped === 1 ? 'it' : 'they'} listed belongings outside the hands, someone’s inventory or money, or a field this page does not keep.`
    : `${dropped} ${dropped === 1 ? 'line was' : 'lines were'} left out because ${dropped === 1 ? 'it' : 'they'} named someone else’s belongings or money, or a line this page does not keep.`);
  return note(esc(lines.join(' ')));
}
// What the story tracking does now, and what replies receive; `more`: another button beside it.
const trackingCard = (state, view, part, more = '') => card('Story tracking', '', `${trackingStatus(state, view, part)}<div class="s-card-actions">${btn(`${icon('eye')} See what the AI receives`, 'world:prompt', '', 'btn secondary')}${more}</div>`, 'w-tracking');

// ----------------------------------------------------------- World State --
const since = at => Number.isSafeInteger(at) ? `<span class="w-since">${esc(placeText(at))}</span>` : '';
const nameAttr = name => `data-name="${esc(name)}"`;
// The quiet buttons on a card: a word, or a small picture with its words on hover.
const tool = (label, action, extra = '', tone = '') => btn(label, action, extra, `w-tool${tone ? ` ${tone}` : ''}`);
const pen = (symbol, label, action, extra = '', tone = '') => btn(icon(symbol), action, `title="${esc(label)}" aria-label="${esc(label)}" ${extra}`, `w-pen${tone ? ` ${tone}` : ''}`);
// Which folds are open, by id, so a change that redraws the page leaves them as they were.
const folds = {};
let foldsWatched = false;
function watchFolds() {
  if (foldsWatched || !globalThis.document?.addEventListener) return;
  foldsWatched = true;
  document.addEventListener('toggle', event => { const id = event.target?.dataset?.rpFold; if (id) folds[id] = event.target.open; }, true);
}
const presentOf = view => view.cast.filter(person => person.present);
function clockSource(state, view) {
  if (!view.clock.clock) return '';
  const fed = view.fed.time ?? view.fed.clock;
  if (Number.isSafeInteger(fed) && fed === view.clockIndex) return `From the character’s status block in message ${fed + 1}.`;
  if (Number.isSafeInteger(view.clockIndex)) return `Set by the story in message ${view.clockIndex + 1}.`;
  return get(state, 'world.savedStamp', 0) > 0 ? 'Set on this page.' : 'From the saved scene.';
}
// The edit buttons of the World State panel, by place (see renderLiveWorld).
function worldTools(state, view, off) {
  const says = clockSource(state, view), awayOn = !off.has('offscreen');
  return {
    scene: field => pen('edit', 'Edit scene', 'world:scene-edit', focusAttr('scene-edit', field)),
    time: () => `<div class="w-tools">${tool('Set time', 'world:clock-set', focusAttr('clock-set'))}${view.scene.clock ? tool('+15 min', 'world:clock-add', `data-minutes="15" ${focusAttr('clock-add', '15')}`) + tool('+1 hour', 'world:clock-add', `data-minutes="60" ${focusAttr('clock-add', '60')}`) : ''}</div>${says ? `<small class="w-said">${esc(says)}</small>` : ''}`,
    cast: () => off.has('cast') ? '' : tool(`${icon('plus')}Add a person`, 'world:person-new', focusAttr('person-new')),
    you: () => `<div class="w-tools">${tool('Edit', 'world:player-edit', `aria-label="Edit you" ${focusAttr('player-edit')}`)}<button type="button" class="w-tool" data-nav="inventory">Open Inventory</button>${since(view.player.updatedAt)}</div>`,
    person: person => `<div class="w-tools">${tool('Edit', 'world:person-edit', `${nameAttr(person.name)} aria-label="${esc(`Edit ${person.name}`)}" ${focusAttr('person', person.name, 'edit')}`)}${awayOn ? tool('Stepped away', 'world:person-away', `${nameAttr(person.name)} ${focusAttr('person', person.name, 'away')}`) : ''}${tool('Remove', 'world:person-remove', `${nameAttr(person.name)} aria-label="${esc(`Remove ${person.name}`)}"`, 'is-danger')}${since(person.updatedAt)}</div>`,
    away: person => `${person.awayAt ? `<small class="w-said">${person.awayAt < 0 ? 'Since the chat before' : `Since message ${esc(person.awayAt)}`}</small>` : ''}<div class="w-tools">${tool('Bring back', 'world:person-back', `${nameAttr(person.name)} title="Bring into the scene" ${focusAttr('away', person.name, 'back')}`)}${tool('Edit', 'world:person-edit', `${nameAttr(person.name)} aria-label="${esc(`Edit ${person.name}`)}" ${focusAttr('away', person.name, 'edit')}`)}${tool('Remove', 'world:person-remove', `${nameAttr(person.name)} aria-label="${esc(`Remove ${person.name}`)}"`, 'is-danger')}</div>`,
    awayNote: () => `<p class="w-hint">Anyone not back within ${OFFSCREEN_LAPSE} messages leaves this list.</p>`,
    threads: () => `<div class="w-tools">${tool('Edit threads', 'world:scene-edit', focusAttr('scene-edit', 'threads'))}</div>`,
    foot: () => btn(`${icon('edit')} Edit scene`, 'world:scene-edit', focusAttr('scene-edit'), 'btn btn-sm') + btn('Clear scene', 'world:reset', '', 'btn btn-sm text-danger'),
  };
}
// The window's own panel, on the page.
const livePanel = html => `<section class="panel w-live-panel"><div class="panel-body w-live">${html}</div></section>`;

// ------------------------------------------------- what the page tracks --
const GROUPS = [['scene', 'Scene'], ['people', 'People'], ['details', 'Details']];
function fedParts(state) {
  const parts = new Map();
  for (const item of normalizeCard(get(state, 'world.card', []))) {
    if (!item.feeds || !item.show) continue;
    for (const id of item.feeds === 'time' ? ['date', 'clock'] : [FEED_PART[item.feeds]]) if (!parts.has(id)) parts.set(id, item.label);
  }
  return parts;
}
function partsCard(state) {
  const off = new Set(normalizeOff(get(state, 'world.off', []))), fed = fedParts(state);
  const chip = part => {
    const on = !off.has(part.id);
    return `<button type="button" class="w-part ${on ? 'is-on' : ''}" aria-pressed="${on}" data-action="world:part" data-part="${esc(part.id)}" ${focusAttr('part', part.id)}><span class="w-part-tick" aria-hidden="true">${icon('check')}</span><span>${esc(part.label)}</span>${on && fed.has(part.id) ? '<small>from the status block</small>' : ''}</button>`;
  };
  return card('What the World State tracks', 'Switch off anything you do not want tracked. A part that is off is left out of what replies receive, and the story stops updating it. What is saved for it stays for when you switch it back on.',
    `<div class="w-parts">${GROUPS.map(([group, label]) => `<div class="w-part-group" role="group" aria-label="${esc(label)}"><span class="w-part-label">${esc(label)}</span><div class="w-part-row">${WORLD_PARTS.filter(part => part.group === group).map(chip).join('')}</div></div>`).join('')}</div>`);
}

// ----------------------------------------- the character's status block --
const FEED_LABEL = Object.fromEntries(CARD_FEEDS.map(feed => [feed.id, feed.label]));
const lineName = item => item.path ? `${item.label} (the → line)` : item.label;
function statusCard(state) {
  const items = normalizeCard(get(state, 'world.card', [])), read = cardReadings(state), title = get(state, 'world.cardTitle', '');
  const found = hostWorld(state)?.status;
  const valueOf = item => read.find(entry => !entry.backfill && sameLabel(entry.label, item.label) && (entry.path === true) === (item.path === true));
  const row = (item, index) => {
    const seen = valueOf(item);
    return `<li><div class="w-status-main"><strong>${esc(lineName(item))}</strong>${seen ? `<span class="w-status-value">${esc(seen.value)}</span>` : `<span class="w-status-value is-unset">${state.host ? 'Not in the recent replies' : 'Read from each reply in a chat'}</span>`}${item.feeds ? (item.show ? `<span class="w-status-feed">${icon('link')}${esc(FEED_LABEL[item.feeds])}</span>` : `<span class="w-status-feed is-paused">${esc(FEED_LABEL[item.feeds])}: tracked here while left out</span>`) : ''}</div>
      <div class="w-actions"><button type="button" class="btn small w-status-show ${item.show ? 'is-on' : ''}" aria-pressed="${item.show}" data-action="world:card-show" data-index="${index}" ${focusAttr('card', item.label, 'show')}>${item.show ? `${icon('eye')} Shown` : 'Left out'}</button>${btn(`${icon('edit')} Edit`, 'world:card-edit', `data-index="${index}" ${focusAttr('card', item.label, 'edit')}`, 'btn small')}${btn('Remove', 'world:card-remove', `data-index="${index}"`, 'btn small text-danger')}</div></li>`;
  };
  const offer = found && Array.isArray(found.lines) && found.lines.some(line => !items.some(item => sameLabel(item.label, line.label) && (item.path === true) === (line.path === true)));
  const body = (items.length
    ? `${title ? `<p class="w-status-title">${icon('panel')}<span>${esc(title)}</span>${btn('Rename', 'world:card-title', focusAttr('card-title'), 'btn small')}</p>` : ''}<ul class="w-status">${items.map(row).join('')}</ul>
      <p class="w-hint">Shown lines stay in the character’s block, in this order. A shown line that feeds a part gives the World State its value, so the hidden update never repeats it. A line left out feeds nothing: the World State tracks that part itself.</p>`
    : `<p class="w-empty">No status block is listed. If this character writes one in every reply, such as Day, Time, Location or who is present, find it here. Its date, time and season already count without that.</p>`) +
    (offer ? note(`Message ${esc(found.index + 1)} has a status block${found.title ? `, “${esc(found.title)}”` : ''}, with ${esc(found.lines.length)} lines.`) : '') +
    `<div class="s-card-actions">${btn(`${icon('search')} Find it in the last reply`, 'world:card-find', focusAttr('card-find'), items.length ? 'btn small' : 'btn secondary')}${btn(`${icon('plus')} Add a line`, 'world:card-new', focusAttr('card-new'), 'btn small')}${items.length ? btn('Clear the list', 'world:card-clear', '', 'btn small text-danger') : ''}</div>`;
  return card('The character’s own status block', 'Some character cards write their own world state in every visible reply. List its lines so the World State takes those values from it instead of tracking the same things twice, and choose what the character keeps showing.', body);
}

// Arc phase and scene phase as five-step bars: the steps behind dimmed, the
// current one lit. A phase the story named in its own words shows no bar.
function phaseBox(label, value, steps) {
  const said = String(value || '').trim().toLowerCase();
  const at = said ? steps.findIndex(step => said === step.toLowerCase() || said.startsWith(step.toLowerCase())) : -1;
  const spoken = at >= 0 ? `step ${at + 1} of ${steps.length}, ${steps[at]}` : said ? value : 'not set';
  return `<div class="w-phase"><span class="w-phase-label">${esc(label)}</span><strong>${esc(value || 'Not set')}</strong>${said && at < 0 ? '' : `<div class="w-phase-bar" role="img" aria-label="${esc(`${label}: ${spoken}`)}">${steps.map((_, i) => `<span class="${i < at ? 'is-past' : i === at ? 'is-now' : ''}"></span>`).join('')}</div>`}</div>`;
}
export function phaseRow(view, off = new Set()) {
  const boxes = [];
  if (!off.has('arc')) boxes.push(phaseBox('Arc phase', view.scene.arc, ARC_PHASES));
  if (!off.has('pace')) boxes.push(phaseBox('Scene phase', view.scene.pace, SCENE_PACES));
  return boxes.length ? `<div class="w-phases">${boxes.join('')}</div>` : '';
}

// The page's first card is the World State tab of the World State window with edit
// buttons on it; below it stand the page's own cards.
function renderWorldPage(state) {
  watchFolds();
  const view = worldView(state), off = offList(state);
  let story = [];
  try { story = state.host?.colors?.story ?? []; } catch { story = []; }
  const live = { off, folds, user: userName(state), changes: state.host?.worldChanges ?? null, tools: worldTools(state, view, off), colorOf: speakerColors(state.values, story) };
  return livePanel(renderLiveWorld(state, { world: view, people: off.has('cast') ? [] : presentOf(view) }, live)) +
    renderSeedsSection(state) + trackingCard(state, view, 'world') + statusCard(state) + partsCard(state);
}

// -------------------------------------------------------------- Inventory --
// The edit buttons of the Inventory panel, by place (see renderLiveInventory).
function inventoryTools(state, view, rows) {
  const wealthKey = row => row === undefined || row.currency === rows[0]?.currency ? focusAttr('wealth') : focusAttr('wealth', row.currency);
  const full = view.items.length >= WORLD_LIMITS.items;
  return {
    coin: row => pen('edit', 'Edit wealth', 'world:wealth-edit', wealthKey(row)),
    money: () => `<div class="w-no-money"><p class="rp-drawer-empty">No money is recorded yet.</p>${tool('Edit wealth', 'world:wealth-edit', wealthKey())}</div>`,
    currencies: () => currencyFold(state),
    items: () => tool(`${icon('plus')}Add an item`, 'world:item-new', `${focusAttr('item-new')}${full ? ` title="${esc(`At most ${WORLD_LIMITS.items} kinds of items`)}"` : ''}`),
    item: item => `<div class="w-item-tools">${pen('minus', `One ${item.name} less`, 'world:item-less', `${nameAttr(item.name)} ${focusAttr('item', item.name, 'less')}`)}${pen('plus', `One more ${item.name}`, 'world:item-more', `${nameAttr(item.name)} ${focusAttr('item', item.name, 'more')}${item.qty >= WORLD_LIMITS.qty ? ' disabled' : ''}`)}${pen('edit', `Edit ${item.name}`, 'world:item-edit', `${nameAttr(item.name)} ${focusAttr('item', item.name, 'edit')}`)}${pen('x', `Remove ${item.name}`, 'world:item-remove', nameAttr(item.name), 'is-danger')}</div>`,
  };
}
// The names of this story's money, right under the money itself.
function currencyFold(state) {
  const names = getCurrencies(state);
  return `<details class="rp-drawer w-currency-fold" data-rp-fold="currencies"${folds.currencies ? ' open' : ''}><summary data-focus-key="fold:currencies">${icon('gem')}<span class="rp-drawer-title">Story currencies</span>${names.length ? `<span class="rp-drawer-count">${names.length}</span><span class="rp-drawer-preview">${esc(names.join(', '))}</span>` : ''}${icon('down')}</summary><div class="rp-drawer-body">${renderCurrencies(state)}</div></details>`;
}
function renderInventoryPage(state) {
  watchFolds();
  const view = worldView(state), currencies = get(state, 'world.currencies', []), rows = wealthRows(view, currencies);
  const live = { off: offList(state), folds, currencies, changes: state.host?.worldChanges ?? null, worldPaused: !worldParts(state).world, tools: inventoryTools(state, view, rows) };
  return livePanel(renderLiveInventory(state, { world: view }, live)) +
    trackingCard(state, view, 'inventory', view.items.length || view.wealth.length || view.log.length ? btn('Start over', 'world:inventory-reset', focusAttr('inventory-reset'), 'btn text-danger') : '');
}

export function renderWorldPanels(page, state) {
  if (page === 'world') return renderWorldPage(state);
  if (page === 'inventory') return renderInventoryPage(state);
  return null;
}

// --------------------------------------------------------------- actions --
// People match the way the story names them (the/a dropped); items also fold plurals.
const findByName = (list, name) => list.find(entry => fold(entry.name) === fold(name)) || list.find(entry => ('qty' in entry ? sameItem : sameName)(entry.name, name));
// What a person's or the player's detail says, with an example of what belongs there. The longer
// ones get room for a few lines.
const DETAIL_HINTS = {
  outfit: 'Everything worn, from head to foot, with colors and materials', position: 'Where exactly, and doing what', condition: 'Tired, hurt, soaked, and from what',
  mood: 'What they feel and why', agenda: 'What they want right now', hands: 'At most one thing per hand, or Empty', opinion: 'A few words, such as “wary, but curious”',
};
const sizeOf = id => NPC_FIELDS.find(field => field.id === id).size;
const detailField = (who, field, value) => modalField(`${who}-${field.id}`, field.label, value || '', ['outfit', 'condition', 'position', 'agenda', 'opinion'].includes(field.id) ? 'textarea' : 'text', DETAIL_HINTS[field.id], '', field.size);
function personEditor(api, person) {
  const away = person && !person.present;
  api.modal({
    title: person ? `Edit ${person.name}` : 'Add a person',
    body: `<div class="s-modal-form" data-guard-changes data-person="${esc(person?.name || '')}">${modalField('person-name', 'Name', person?.name || '', 'text', 'As the story calls them')}
      ${modalSelect('person-where', 'Where they are', [{ value: 'here', label: 'In the scene' }, { value: 'away', label: 'Stepped away, back soon' }], away ? 'away' : 'here')}
      ${modalField('person-note', 'If they stepped away, where they went', person?.note || '', 'text', 'To fetch water')}
      <p class="w-hint">Stepped away is only for someone coming back soon. Someone leaving for a long time can be removed; the story brings them back when they return.</p>
      ${NPC_FIELDS.map(field => detailField('person', field, person?.[field.id])).join('')}
      <p class="w-hint">In hands keeps only what is held. What they own stays unknown until the story shows it.</p></div>`,
    footer: footer(person ? 'Save changes' : 'Add person', 'world:person-save'),
  });
}
function itemEditor(api, item) {
  api.modal({
    title: item ? `Edit ${item.name}` : 'Add an item',
    body: `<div class="s-modal-form" data-guard-changes data-item="${esc(item?.name || '')}">${modalField('item-name', 'Item', item?.name || '', 'text', 'Rope')}${modalField('item-qty', 'How many', String(item?.qty || 1), 'number', '', `min="1" max="${WORLD_LIMITS.qty}" step="1"`)}${modalField('item-note', 'Where it is kept', item?.note || '', 'text', 'Backpack, belt pouch, coat pocket')}${modalField('item-about', 'What it is', item?.about || '', 'textarea', 'What it looks like, what it does and what state it is in', '', WORLD_LIMITS.about)}${modalField('item-why', 'How they got it', item?.why || '', 'text', 'Bought at the market')}</div>`,
    footer: footer(item ? 'Save item' : 'Add item', 'world:item-save'),
  });
}
// Someone stepping away now, counted in messages so they drop out if they do not come back.
function stepAway(api, person) {
  // In a chat, always marked: someone away without a mark counts as long gone.
  if (hostWorld(api.state)) person.awayAt = Math.max(1, latestOf(api.state)); else delete person.awayAt;
}
const offList = state => new Set(normalizeOff(get(state, 'world.off', [])));
const listText = items => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items.join('');
const CLOCK_ERROR = 'Write the clock as HH:MM on a 24-hour clock, such as 18:10.';
const choices = (id, values) => `<datalist id="${esc(id)}">${values.map(value => `<option value="${esc(value)}"></option>`).join('')}</datalist>`;
function sceneField(field, value) {
  if (field.id === 'clock') return modalField('scene-clock', 'Clock (24-hour)', value, 'text', '18:10', `inputmode="numeric" autocomplete="off" data-was="${esc(value)}"`);
  if (field.id === 'date') return modalField('scene-date', 'Calendar', value, 'text', 'Day 3, or Monday, June 21');
  if (field.id === 'season') return modalField('scene-season', 'Season', value, 'text', 'Late autumn, or the story’s own name for it', 'list="w-season-choices"') + choices('w-season-choices', SEASON_NAMES);
  if (field.id === 'pace') return modalField('scene-pace', 'Scene phase', value, 'text', SCENE_PACES.join(', '), 'list="w-pace-choices"') + choices('w-pace-choices', SCENE_PACES);
  if (field.id === 'arc') return modalField('scene-arc', 'Arc phase', value, 'text', ARC_PHASES.join(', '), 'list="w-arc-choices"') + choices('w-arc-choices', ARC_PHASES);
  return modalField(`scene-${field.id}`, field.label, value);
}
// The clock a form holds: undefined when it has none or it is unchanged
// (the shown time keeps running), '' when cleared, null when unreadable.
function readClock(root, name) {
  const input = root.querySelector?.(`[name="${esc(name)}"]`);
  if (!input) return undefined;
  const value = read(root, name);
  if (value === (input.dataset?.was ?? '')) return undefined;
  if (!value) return '';
  return clockValue(value) || null;
}
// A sample status block for the standalone workspace, read the way a reply in a chat is.
const SAMPLE_STATUS = { index: 0, ...findStatusBlock('WORLD STATE\nDay: 3 | Season: Late autumn | Time: 18:10 (Evening)\n◆ Old town → Lantern Archive → Reading room\nCondition: Tired but unhurt\nPresent: The archive keeper') };
const handsNote = dropped => dropped ? ' In hands keeps at most two held things; pockets, bags and worn storage belong in the Inventory.' : '';
const outfitNote = dropped => dropped ? ' Money and bag contents were left out of the outfit; belongings are not part of the World State.' : '';

export function handleWorldAction(action, el, api) {
  if (!action.startsWith('world:')) return false;
  const a = action.slice(6), name = el.dataset.name;
  if (a === 'tracking') {
    const part = el.dataset?.part === 'inventory' ? 'inventory' : 'world', on = tracking(api.state, part), v = api.state.values;
    const other = part === 'world' ? 'inventory' : 'world', otherOn = tracking(api.state, other);
    // Turning tracking off keeps what the story and the status block have done so far.
    if (on) keepCurrent(api);
    else {
      // What replies wrote while this was off stays left out.
      const missed = (api.state.host?.worldState?.replies ?? []).filter(reply => (reply?.part === 'inventory') === (part === 'inventory') && typeof reply?.key === 'string').map(reply => reply.key);
      v['world.absorbed'] = [...new Set([...get(api.state, 'world.absorbed', []), ...missed])].slice(-WORLD_ABSORBED_MAX);
    }
    v[`${part}.tracking`] = !on;
    v[`${other}.tracking`] = otherOn;
    changed(api, part === 'inventory' ? on ? 'Inventory is off for this chat. Everything in it is kept.' : 'Inventory is on.'
      : on ? 'World State is off for this chat. Everything recorded so far is kept.' : 'World State is on.');
  } else if (a === 'prompt') {
    const view = worldView(api.state), preview = !api.state.host;
    const text = worldPrompt(view, { user: userName(api.state), ...worldParts(api.state), off: get(api.state, 'world.off', []), card: get(api.state, 'world.card', []), cardTitle: get(api.state, 'world.cardTitle', ''), clockRunning: view.clock.running, clockRuns: clockRuns(api.state), known: storyPeople(api.state, userName(api.state)), body: systemOn(api.state.values, 'body'), quests: systemOn(api.state.values, 'quests') });
    api.modal({ title: 'What the AI receives', size: 'wide', body: `${preview ? note('In a chat, each story reply receives this text. {{user}} becomes your persona’s name.') : ''}${text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : note('World State and Inventory are off, so replies receive nothing about them.')}`, footer: btn('Close', 'close-modal', '', 'btn secondary') });
  } else if (a === 'scene-edit') {
    const view = worldView(api.state);
    api.modal({ title: 'Edit the scene', body: `<div class="s-modal-form" data-guard-changes>${SCENE_FIELDS.map(field => sceneField(field, view.scene[field.id] || '')).join('')}${modalField('scene-threads', 'Open threads', view.threads.join('\n'), 'textarea', 'One goal per line')}</div>`, footer: footer('Save scene', 'world:scene-save') });
  } else if (a === 'scene-save') {
    const d = dialogOf(el), clock = readClock(d, 'scene-clock');
    if (clock === null) { api.toast(CLOCK_ERROR, { error: true }); return true; }
    const view = absorbWorld(api);
    for (const field of SCENE_FIELDS) if (field.id !== 'clock' && touched(d, `scene-${field.id}`)) view.scene[field.id] = read(d, `scene-${field.id}`).replace(/\s+/g, ' ').slice(0, field.size);
    if (clock !== undefined) view.scene.clock = clock;
    if (touched(d, 'scene-threads')) view.threads = threadList(read(d, 'scene-threads'));
    save(api, view, 'Scene updated.', [['scene-edit']]);
  } else if (a === 'clock-set') {
    const view = worldView(api.state), clockOn = !offList(api.state).has('clock'), dateOn = !offList(api.state).has('date');
    api.modal({ title: clockOn ? 'Set the story time' : 'Set the date', body: `<div class="s-modal-form" data-guard-changes>${clockOn ? sceneField(SCENE_FIELDS.find(field => field.id === 'clock'), view.scene.clock || '') : ''}${dateOn ? sceneField(SCENE_FIELDS.find(field => field.id === 'date'), view.scene.date || '') : ''}</div>`, footer: footer('Save', 'world:clock-save') });
  } else if (a === 'clock-save') {
    const d = dialogOf(el), clock = readClock(d, 'scene-clock');
    if (clock === null) { api.toast(CLOCK_ERROR, { error: true }); return true; }
    const view = absorbWorld(api);
    if (clock !== undefined) view.scene.clock = clock;
    if (d.querySelector?.('[name="scene-date"]')) view.scene.date = read(d, 'scene-date').replace(/\s+/g, ' ').slice(0, 80);
    save(api, view, view.scene.clock ? `The story time is ${view.scene.clock}${view.scene.date ? `, ${view.scene.date}` : ''}.` : 'The story time is cleared.', [['clock-set']]);
  } else if (a === 'clock-add') {
    const minutes = Number(el.dataset.minutes);
    if (!Number.isSafeInteger(minutes) || minutes <= 0) return true;
    if (!worldView(api.state).scene.clock) { api.toast('Set the story time first.', { error: true }); return true; }
    const view = absorbWorld(api);
    Object.assign(view.scene, addMinutes(view.scene, minutes));
    save(api, view, `The story time is ${view.scene.clock}${view.scene.date ? `, ${view.scene.date}` : ''}.`, [['clock-add', String(minutes)]], { minutes });
  } else if (a === 'part') {
    const part = WORLD_PARTS.find(item => item.id === el.dataset.part);
    if (!part) return true;
    // What the story did so far is kept either way.
    const off = offList(api.state), turningOff = !off.has(part.id);
    keepCurrent(api);
    if (turningOff) off.add(part.id); else off.delete(part.id);
    api.state.values['world.off'] = WORLD_PARTS.map(item => item.id).filter(id => off.has(id));
    changed(api, turningOff ? `${part.label}: no longer tracked. What is saved stays for when you switch it back on.` : `${part.label}: tracked again.`, [['part', part.id]]);
  } else if (a === 'card-find') {
    const found = state => state.host ? hostWorld(state)?.status : SAMPLE_STATUS;
    const status = found(api.state);
    if (!status || !Array.isArray(status.lines) || !status.lines.length) {
      api.modal({ title: 'No status block found', body: `<p>None of the last five replies has a status block: three or more lines such as <em>Day: 3</em> or <em>Location: the inn</em>, one after another.</p><p>You can add its lines yourself.</p>`, footer: btn('Close', 'close-modal', '', 'btn secondary') + btn(`${icon('plus')} Add a line`, 'world:card-new', '', 'btn primary') });
      return true;
    }
    const items = normalizeCard(get(api.state, 'world.card', []));
    const listed = line => items.some(item => sameLabel(item.label, line.label) && (item.path === true) === (line.path === true));
    const rows = status.lines.map((line, index) => {
      const feeds = cardFeed(line.label, line.path === true), had = listed(line);
      return `<label class="w-found"><input type="checkbox" name="found-${index}" data-label="${esc(line.label)}" data-path="${line.path ? 1 : 0}" ${had ? 'disabled' : 'checked'}><span><strong>${esc(lineName(line))}</strong><span>${esc(line.value)}</span>${had ? '<small>Already listed</small>' : feeds ? `<small>${icon('link')}Feeds ${esc(FEED_LABEL[feeds])}</small>` : ''}</span></label>`;
    }).join('');
    api.modal({ title: api.state.host ? `Status block in message ${status.index + 1}` : 'A sample status block', size: 'wide', body: `<div class="s-modal-form" data-card-found data-title="${esc(status.title || '')}">${api.state.host ? '' : note('This preview has no chat, so this is a sample. In a chat, the lines come from the newest reply that has a status block.')}${status.title ? `<p class="w-hint">Its title: “${esc(status.title)}”</p>` : ''}<div class="w-found-list">${rows}</div><p class="w-hint">Lines that feed a part give the World State their value. You can change that for each line afterwards.</p></div>`, footer: footer('Add the selected lines', 'world:card-add-found') });
  } else if (a === 'card-add-found') {
    const d = dialogOf(el), box = d.querySelector?.('[data-card-found]');
    const picked = [...(d.querySelectorAll?.('[data-card-found] input[type="checkbox"]') || [])].filter(input => input.checked && !input.disabled).map(input => ({ label: input.dataset.label, path: input.dataset.path === '1' }));
    if (!picked.length) { api.toast('Select at least one line.', { error: true }); return true; }
    const items = normalizeCard(get(api.state, 'world.card', []));
    let added = 0;
    for (const line of picked) {
      if (items.length >= CARD_LIMITS.items) break;
      if (items.some(item => sameLabel(item.label, line.label) && (item.path === true) === line.path)) continue;
      items.push({ label: line.label.slice(0, CARD_LIMITS.label), show: true, feeds: cardFeed(line.label, line.path), ...(line.path ? { path: true } : {}) });
      added++;
    }
    api.state.values['world.card'] = normalizeCard(items);
    if (!get(api.state, 'world.cardTitle', '') && box?.dataset.title) api.state.values['world.cardTitle'] = box.dataset.title.slice(0, CARD_LIMITS.title);
    api.closeModal();
    const fed = [...new Set(api.state.values['world.card'].filter(item => item.feeds).map(item => FEED_LABEL[item.feeds]))];
    changed(api, `Added ${added} ${added === 1 ? 'line' : 'lines'}.${fed.length ? ` The World State now takes ${listText(fed)} from the status block.` : ''}${picked.length > added && items.length >= CARD_LIMITS.items ? ` The list keeps up to ${CARD_LIMITS.items} lines.` : ''}`, [['card-find']]);
  } else if (a === 'card-new' || a === 'card-edit') {
    const items = normalizeCard(get(api.state, 'world.card', [])), index = a === 'card-edit' ? Number(el.dataset.index) : -1, item = items[index] || null;
    if (a === 'card-new' && items.length >= CARD_LIMITS.items) { api.toast(`The list keeps up to ${CARD_LIMITS.items} lines. Remove one first.`); return true; }
    if (a === 'card-edit' && !item) return true;
    api.modal({ title: item ? `Edit ${lineName(item)}` : 'Add a status block line', body: `<div class="s-modal-form" data-guard-changes data-card-line="${item ? index : -1}">${modalField('card-label', 'Line', item?.label || '', 'text', 'Such as Time, Location or Present', `maxlength="${CARD_LIMITS.label}"`)}${item?.path ? '<p class="w-hint">This is the line of places joined by arrows.</p>' : ''}
      ${modalSelect('card-show', 'In the character’s block', [{ value: 'show', label: 'Keep showing it' }, { value: 'hide', label: 'Leave it out' }], item && !item.show ? 'hide' : 'show')}
      ${modalSelect('card-feeds', 'The World State takes it as', CARD_FEEDS.map(feed => ({ value: feed.id, label: feed.label })), item ? item.feeds : '')}
      <p class="w-hint">A line you add here that the character does not write yet is added to their block. A line that feeds a part gives the World State its value, so it is not tracked twice.</p></div>`, footer: footer(item ? 'Save line' : 'Add line', 'world:card-save') });
  } else if (a === 'card-save') {
    const d = dialogOf(el), index = Number(d.querySelector?.('[data-card-line]')?.dataset.cardLine ?? -1);
    const label = read(d, 'card-label').replace(/\s+/g, ' ').slice(0, CARD_LIMITS.label);
    if (!label) { api.toast('Name the line, such as Time or Location.', { error: true }); return true; }
    const items = normalizeCard(get(api.state, 'world.card', [])), item = items[index] || null;
    const path = item?.path === true;
    if (items.some((entry, n) => n !== index && sameLabel(entry.label, label) && (entry.path === true) === path)) { api.toast(`${label} is already listed.`, { error: true }); return true; }
    const feeds = CARD_FEEDS.some(feed => feed.id === read(d, 'card-feeds')) ? read(d, 'card-feeds') : '';
    const next = { label, show: read(d, 'card-show') !== 'hide', feeds, ...(path ? { path: true } : {}) };
    // A line that stops feeding a part leaves its value in the World State.
    if (item?.feeds && item.show && (next.feeds !== item.feeds || !next.show)) keepCurrent(api);
    if (item) items[index] = next;
    else { if (items.length >= CARD_LIMITS.items) { api.toast(`The list keeps up to ${CARD_LIMITS.items} lines. Remove one first.`); return true; } items.push(next); }
    api.state.values['world.card'] = normalizeCard(items);
    api.closeModal();
    changed(api, `${label} is saved.`, [['card', label, 'edit'], ['card-new']]);
  } else if (a === 'card-show') {
    const items = normalizeCard(get(api.state, 'world.card', [])), item = items[Number(el.dataset.index)];
    if (!item) return true;
    if (item.show && item.feeds) keepCurrent(api);
    item.show = !item.show;
    api.state.values['world.card'] = items;
    const tracked = item.feeds ? (item.show ? ` The World State takes ${FEED_LABEL[item.feeds]} from it from the next reply.` : ` The World State tracks ${FEED_LABEL[item.feeds]} itself, from the value shown now.`) : '';
    changed(api, `${lineName(item)}: ${item.show ? 'the character keeps showing it.' : 'the character leaves it out of their block.'}${tracked}`, [['card', item.label, 'show']]);
  } else if (a === 'card-remove') {
    const items = normalizeCard(get(api.state, 'world.card', [])), index = Number(el.dataset.index), item = items[index];
    if (!item) return true;
    if (item.feeds && item.show) keepCurrent(api);
    items.splice(index, 1);
    api.state.values['world.card'] = items;
    if (!items.length) api.state.values['world.cardTitle'] = '';
    changed(api, `${lineName(item)} was removed from the list.${item.feeds ? ` The World State tracks ${FEED_LABEL[item.feeds]} itself again.` : ''}`, [['card-new']]);
  } else if (a === 'card-title') {
    api.modal({ title: 'Name of the status block', body: `<div class="s-modal-form" data-guard-changes>${modalField('card-title', 'Its title in the reply', get(api.state, 'world.cardTitle', ''), 'text', 'Such as WORLD STATE', `maxlength="${CARD_LIMITS.title}"`)}</div>`, footer: footer('Save', 'world:card-title-save') });
  } else if (a === 'card-title-save') {
    api.state.values['world.cardTitle'] = read(dialogOf(el), 'card-title').replace(/\s+/g, ' ').slice(0, CARD_LIMITS.title);
    api.closeModal();
    changed(api, 'The name is saved.', [['card-title']]);
  } else if (a === 'card-clear') {
    api.modal({ title: 'Clear the status block list?', body: '<p>Every listed line goes. The World State tracks those parts itself again, and replies are no longer told what the character’s block shows.</p>', footer: footer('Clear the list', 'world:card-clear-confirm') });
  } else if (a === 'card-clear-confirm') {
    if (normalizeCard(get(api.state, 'world.card', [])).some(item => item.feeds && item.show)) keepCurrent(api);
    api.state.values['world.card'] = [];
    api.state.values['world.cardTitle'] = '';
    api.closeModal();
    changed(api, 'The status block list is cleared.', [['card-find']]);
  } else if (a === 'reset') {
    api.modal({ title: 'Clear this scene?', body: '<p>This removes the calendar, the season, the clock, the location, weather, atmosphere, scene phase and arc phase, the open threads, everyone in the scene and what you wear and hold. Your inventory and money stay.</p>', footer: footer('Clear scene', 'world:reset-confirm') });
  } else if (a === 'reset-confirm') {
    const view = absorbWorld(api);
    for (const field of SCENE_FIELDS) view.scene[field.id] = '';
    view.threads = []; view.cast = [];
    view.player = { outfit: '', position: '', condition: '', hands: '' };
    save(api, view, 'Scene cleared.', [['scene-edit']]);
  } else if (a === 'inventory-reset') {
    api.modal({ title: 'Start the inventory over?', body: '<p>This clears every item, the money and the history. The next story reply then writes down everything your character has again. The World State stays.</p>', footer: footer('Start over', 'world:inventory-reset-confirm') });
  } else if (a === 'inventory-reset-confirm') {
    const view = absorbWorld(api);
    view.items = []; view.wealth = []; view.log = [];
    // A new version of the last reply may fill it in too.
    api.state.values['world.tailIndex'] = -1; api.state.values['world.tailKeys'] = [];
    save(api, view, 'The inventory is empty. The next story reply fills it in.', [['item-new']]);
  } else if (a === 'player-edit') {
    const player = worldView(api.state).player;
    api.modal({ title: 'You', body: `<div class="s-modal-form" data-guard-changes>${PLAYER_FIELDS.map(field => detailField('player', field, player[field.id])).join('')}<p class="w-hint">In hands keeps only what is held. Pockets, bags and worn storage belong in the Inventory.</p></div>`, footer: footer('Save', 'world:player-save') });
  } else if (a === 'player-save') {
    const d = dialogOf(el), view = absorbWorld(api);
    const hands = handsParts(read(d, 'player-hands')), outfit = belongingsParts(oneLine(d, 'player-outfit').slice(0, sizeOf('outfit')));
    for (const field of PLAYER_FIELDS) if (touched(d, `player-${field.id}`)) view.player[field.id] = field.id === 'hands' ? hands.value : field.id === 'outfit' ? outfit.value : oneLine(d, `player-${field.id}`).slice(0, field.size);
    save(api, view, 'Your character is updated.' + handsNote(hands.dropped) + outfitNote(outfit.dropped), [['player-edit']]);
  } else if (a === 'person-new') {
    if (worldView(api.state).cast.length >= WORLD_LIMITS.cast) { api.toast(`The World State keeps up to ${WORLD_LIMITS.cast} people. Remove someone first.`); return true; }
    personEditor(api, null);
  } else if (a === 'person-edit') {
    const person = findByName(worldView(api.state).cast, name);
    if (person) personEditor(api, person);
  } else if (a === 'person-save') {
    const d = dialogOf(el), original = d.querySelector('[data-person]')?.dataset.person || '';
    const newName = read(d, 'person-name').replace(/\s+/g, ' ').slice(0, WORLD_LIMITS.name);
    if (!newName) { api.toast('Give this person a name.', { error: true }); return true; }
    const current = worldView(api.state);
    const clash = current.cast.find(entry => sameName(entry.name, newName) && !(original && sameName(entry.name, original)));
    if (clash) { api.toast(`${clash.name} is already in the World State. Use another name, or edit ${clash.name}.`, { error: true }); return true; }
    const view = absorbWorld(api);
    let person = original ? view.cast.find(entry => sameName(entry.name, original)) : null;
    const isNew = !person, edited = id => isNew || touched(d, `person-${id}`);
    if (!person) {
      if (view.cast.length >= WORLD_LIMITS.cast) { api.toast(`The World State keeps up to ${WORLD_LIMITS.cast} people. Remove someone first.`); return true; }
      person = emptyPerson(newName);
      view.cast.push(person);
    }
    const hands = handsParts(read(d, 'person-hands')), outfit = belongingsParts(oneLine(d, 'person-outfit').slice(0, sizeOf('outfit'))), note = belongingsParts(read(d, 'person-note').slice(0, 160));
    const wasAway = !person.present;
    if (edited('name')) person.name = newName;
    if (edited('where')) person.present = read(d, 'person-where') !== 'away';
    person.note = person.present ? '' : edited('note') ? note.value : person.note;
    if (person.present) { delete person.awayAt; if (wasAway) delete person.seenAt; }
    else if (!wasAway || !person.awayAt) stepAway(api, person);
    for (const field of NPC_FIELDS) if (edited(field.id)) person[field.id] = field.id === 'hands' ? hands.value : field.id === 'outfit' ? outfit.value : oneLine(d, `person-${field.id}`).slice(0, field.size);
    save(api, view, `${person.name} is saved.` + handsNote(hands.dropped) + outfitNote(outfit.dropped + (person.present ? 0 : note.dropped)), [person.present ? ['person', person.name, 'edit'] : ['away', person.name, 'edit']]);
  } else if (a === 'person-away' || a === 'person-back') {
    const view = absorbWorld(api), person = findByName(view.cast, name);
    if (!person) return true;
    person.present = a === 'person-back';
    if (person.present) { person.note = ''; delete person.awayAt; delete person.seenAt; } else stepAway(api, person);
    save(api, view, person.present ? `${person.name} is back in the scene.` : `${person.name} stepped away. If they are not back within ${OFFSCREEN_LAPSE} messages, they leave the list.`, person.present ? [['person', person.name, 'away'], ['person-new']] : [['away', person.name, 'back'], ['person-new']]);
  } else if (a === 'person-remove') {
    const person = findByName(worldView(api.state).cast, name);
    if (person) api.modal({ title: `Remove ${person.name}?`, body: `<p>${esc(person.name)} and everything recorded about them leave the World State. The story can bring them back.</p>`, footer: footer('Remove', 'world:person-remove-confirm', nameAttr(person.name)) });
  } else if (a === 'person-remove-confirm') {
    const view = absorbWorld(api), person = findByName(view.cast, name);
    if (!person) { api.closeModal(); return true; }
    view.cast.splice(view.cast.indexOf(person), 1);
    save(api, view, `${person.name} was removed from the World State.`, [['person-new']]);
  } else if (a === 'item-new') {
    if (worldView(api.state).items.length >= WORLD_LIMITS.items) { api.toast(`The inventory keeps up to ${WORLD_LIMITS.items} kinds of items. Remove one first.`); return true; }
    itemEditor(api, null);
  } else if (a === 'item-edit') {
    const item = findByName(worldView(api.state).items, name);
    if (item) itemEditor(api, item);
  } else if (a === 'item-save') {
    const d = dialogOf(el), original = d.querySelector('[data-item]')?.dataset.item || '';
    const itemName = read(d, 'item-name').replace(/\s+/g, ' ').slice(0, WORLD_LIMITS.item);
    if (!itemName) { api.toast('Give the item a name.', { error: true }); return true; }
    const qty = Math.round(Number(read(d, 'item-qty')));
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > WORLD_LIMITS.qty) { api.toast(`Choose how many, from 1 to ${WORLD_LIMITS.qty}.`, { error: true }); return true; }
    const clash = worldView(api.state).items.find(entry => sameItem(entry.name, itemName) && !(original && sameItem(entry.name, original)));
    if (clash) { api.toast(`${clash.name} is already in the inventory. Edit it to change how many.`, { error: true }); return true; }
    const view = absorbWorld(api), at = latestOf(api.state);
    let item = original ? view.items.find(entry => sameItem(entry.name, original)) : null;
    const isNew = !item, edited = id => isNew || touched(d, `item-${id}`);
    if (!item) {
      if (view.items.length >= WORLD_LIMITS.items) { api.toast(`The inventory keeps up to ${WORLD_LIMITS.items} kinds of items. Remove one first.`); return true; }
      item = { name: itemName, qty: 0, note: '' };
      view.items.push(item);
    }
    const kept = edited('note') ? read(d, 'item-note').slice(0, WORLD_LIMITS.note) : item.note, from = item.qty, count = edited('qty') ? qty : from, called = edited('name') ? itemName : item.name, moved = from > 0 && kept && placeOf(kept).toLowerCase() !== placeOf(item.note).toLowerCase();
    Object.assign(item, { name: called, qty: count, note: kept });
    const why = read(d, 'item-why').replace(/\s+/g, ' ').slice(0, WORLD_LIMITS.why);
    if (edited('why')) { if (why) item.why = why; else delete item.why; }
    const about = read(d, 'item-about').replace(/\s+/g, ' ').slice(0, WORLD_LIMITS.about);
    if (edited('about')) { if (about) item.about = about; else delete item.about; }
    if (from !== count || moved) recordChange(view.log, { at, own: true, kind: 'item', name: called, from, to: count, where: moved && from === count ? placeOf(kept) || kept : '' });
    if (from !== count) delete item.addedAt;
    save(api, view, `${called} is saved.`, [['item', called, 'edit']]);
  } else if (a === 'item-more' || (a === 'item-less' && (findByName(worldView(api.state).items, name)?.qty ?? 0) > 1)) {
    const view = absorbWorld(api), item = findByName(view.items, name);
    if (!item) return true;
    const from = item.qty;
    item.qty = Math.min(WORLD_LIMITS.qty, from + (a === 'item-more' ? 1 : -1));
    recordChange(view.log, { at: latestOf(api.state), own: true, kind: 'item', name: item.name, from, to: item.qty });
    // The new number shows right there; a message for every step would pile up.
    save(api, view, '', [['item', item.name, a === 'item-more' ? 'more' : 'less']]);
  } else if (a === 'item-remove' || a === 'item-less') {
    const item = findByName(worldView(api.state).items, name);
    if (item) api.modal({ title: `Remove ${item.name}?`, body: `<p>${esc(item.name)}${item.qty > 1 ? ` (all ${esc(item.qty)})` : ''} leaves the inventory.</p>`, footer: footer('Remove', 'world:item-remove-confirm', nameAttr(item.name)) });
  } else if (a === 'item-remove-confirm') {
    const view = absorbWorld(api), item = findByName(view.items, name);
    if (!item) { api.closeModal(); return true; }
    view.items.splice(view.items.indexOf(item), 1);
    recordChange(view.log, { at: latestOf(api.state), own: true, kind: 'item', name: item.name, from: item.qty, to: 0 });
    save(api, view, `${item.name} was removed from the inventory.`, [['item-new']]);
  } else if (a === 'wealth-edit') {
    const rows = wealthRows(worldView(api.state), get(api.state, 'world.currencies', []));
    api.modal({ title: 'Money carried', body: `<div class="s-modal-form" data-guard-changes data-wealth>${note('Only the money your character carries right now.')}${rows.map((row, index) => `<label class="s-modal-field"><span>${esc(row.currency)}</span><input name="wealth-${index}" data-currency="${esc(row.currency)}" type="number" min="0" max="${WORLD_LIMITS.amount}" step="0.01" value="${esc(row.amount)}"></label>`).join('')}
      <div class="w-new-coin">${modalField('wealth-new-name', 'Another currency', '', 'text', 'Credits')}${modalField('wealth-new-amount', 'Amount', '', 'number', '0', `min="0" max="${WORLD_LIMITS.amount}" step="0.01"`)}</div></div>`, footer: footer('Save wealth', 'world:wealth-save') });
  } else if (a === 'wealth-save') {
    const d = dialogOf(el);
    // An empty field is 0; text a number field cannot read is an error, not 0.
    const amount = (value, bad) => { if (bad) return null; const number = Number(value); return value === '' ? 0 : Number.isFinite(number) && number >= 0 && number <= WORLD_LIMITS.amount ? Math.round(number * 100) / 100 : null; };
    const next = [];
    for (const input of d.querySelectorAll('[data-currency]')) {
      const value = amount(input.value.trim(), input.validity?.badInput);
      if (value === null) { api.toast(`Enter an amount of at least 0 for ${input.dataset.currency}.`, { error: true }); return true; }
      next.push({ currency: input.dataset.currency, amount: value, edited: editedField(input) });
    }
    const extra = read(d, 'wealth-new-name').replace(/\s+/g, ' ').slice(0, 40);
    if (extra) {
      const raw = read(d, 'wealth-new-amount'), box = d.querySelector('[name="wealth-new-amount"]');
      if (raw === '' && !box?.validity?.badInput) { api.toast(`Enter how much ${extra} your character carries.`, { error: true }); return true; }
      const value = amount(raw, box?.validity?.badInput);
      if (value === null) { api.toast(`Enter an amount of at least 0 for ${extra}.`, { error: true }); return true; }
      const same = next.find(row => sameCurrency(row.currency, extra));
      if (same) { api.toast(`${same.currency} is already listed. Change its amount above.`, { error: true }); return true; }
      next.push({ currency: extra, amount: value, edited: true });
    }
    // The story currencies stay listed at 0; any other currency at 0 is dropped.
    const amountIn = (wealth, currency) => wealth.find(entry => sameCurrency(entry.currency, currency))?.amount ?? 0;
    // Money the story spent or found while the editor was open stays as the story left it.
    const after = wealth => [...next.map(row => ({ currency: row.currency, amount: row.edited ? row.amount : amountIn(wealth, row.currency) })), ...wealth.filter(entry => !next.some(row => sameCurrency(row.currency, entry.currency)))].filter(row => row.amount > 0).map(({ currency, amount }) => ({ currency, amount }));
    const carried = after(worldView(api.state).wealth);
    if (carried.length > WORLD_LIMITS.currencies) { api.toast(`Up to ${WORLD_LIMITS.currencies} currencies can be carried. Set one to 0 first.`, { error: true }); return true; }
    const view = absorbWorld(api);
    for (const row of next) if (row.edited) {
      const before = amountIn(view.wealth, row.currency);
      if (before !== row.amount) recordChange(view.log, { at: latestOf(api.state), own: true, kind: 'money', name: row.currency, from: before, to: row.amount });
    }
    view.wealth = after(view.wealth);
    save(api, view, 'Wealth updated.', [['wealth']]);
  } else return false;
  return true;
}
