// The World State and Inventory pages. Both show the author's stored values
// plus, while tracking is on, what this chat's story replies changed (see
// world-model.js). The author's first edit takes the story's changes so far
// into the stored values.
import { icon as sharedIcon, esc, card, badge, editedField, get, initialOf, touched } from './ui.js';
import {
  cardSignature, ARC_PHASES, CARD_FEEDS, CARD_LIMITS, FEED_PART, NPC_FIELDS, OFFSCREEN_LAPSE, OFFSCREEN_LIMIT, PLAYER_FIELDS, SCENE_FIELDS, SCENE_PACES, SCENE_PART, SEASON_NAMES, WORLD_ABSORBED_MAX, WORLD_LIMITS, WORLD_PARTS,
  belongingsParts, cardFeed, cardValue, emptyPerson, formatAmount, handsParts, normalizeCard, normalizeOff, conditionOf, partTracked, placeLabel, placeOf, projectWorld, recordChange, sameCurrency, sameItem, sameLabel, sameName, storedWorld, threadList, trackedReplies, wealthRows, worldPrompt, worldValues,
} from './world-model.js';
import { changeHistory, itemTitle } from './inventory-log.js';
import { addMinutes, clockValue, sceneTime, storyClock, CLOCK_GAP_CAP } from './world-clock.js';
import { findStatusBlock } from './card-status.js';
import { storyPeople } from './story-people.js';
// Planted Seeds is a sealed section of this page (seeds.js reads the story time from here).
import { renderSeedsSection } from './seeds.js';

const icon = name => sharedIcon(({ edit: 'pen', x: 'close' })[name] || name);
const btn = (label, action, extra = '', className = 'btn') => `<button type="button" class="${esc(className)}" data-action="${esc(action)}" ${extra}>${label}</button>`;
const note = (text, tone = '') => `<div class="s-note ${esc(tone)}">${icon('info')}<span>${text}</span></div>`;
const footer = (label, action, extra = '') => btn('Cancel', 'close-modal', '', 'btn secondary') + btn(label, action, extra, 'btn primary');
const dialogOf = el => el.closest('dialog') || document.querySelector('dialog[open]') || el.closest('[role="dialog"]') || document;
const read = (root, name) => (root.querySelector(`[name="${esc(name)}"]`)?.value?.trim() || '').slice(0, 65536);
const fold = text => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
function modalField(name, label, value = '', type = 'text', hint = '', extra = '') {
  return `<label class="s-modal-field"><span>${esc(label)}</span>${type === 'textarea'
    ? `<textarea name="${esc(name)}" rows="3" maxlength="4000" placeholder="${esc(hint)}">${esc(value)}</textarea>`
    : `<input name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" maxlength="400" placeholder="${esc(hint)}" ${extra}>`}</label>`;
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
// The world as shown: stored values plus this chat's story changes, with the
// story clock run on to now.
export function worldView(state, replies = worldReplies(state), now = Date.now()) {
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
  const view = projectWorld(storedWorld(state.values), replies, { absorbed: get(state, 'world.absorbed', []), playerNames: user ? [user] : [], currencies: get(state, 'world.currencies', []),
    tail: { index: get(state, 'world.tailIndex', -1), keys: get(state, 'world.tailKeys', []) },
    latest: latestOf(state), off: get(state, 'world.off', []), card, savedAt: get(state, 'world.savedAt', -1), savedCard: get(state, 'world.savedCard', null), running });
  const clock = storyClock(view, { ...running, now });
  view.scene = { ...view.scene, date: clock.date, clock: clock.clock };
  view.scene.time = sceneTime(view.scene);
  view.clock = clock;
  return view;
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
  const latest = history.at(-1)?.value === view.scene.location ? history.at(-1).index : null;
  return {
    tracking: state.nativeMode === true && tracking(state), requested: order(state).includes('world'), locationOff: off.has('location'),
    location: off.has('location') ? '' : view.scene.location || '', latest, history,
    cast: view.cast.filter(person => person.present).map(person => ({ name: person.name, position: person.position || '' })),
    user: userName(state), userPosition: view.player?.position || '',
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
  Object.assign(api.state.values, worldValues(view));
  markSaved(api);
  return view;
}
// The author's own change takes everything the story has done so far into
// the stored values. Those replies then count once, even after a swipe.
function absorbWorld(api) {
  const replies = worldReplies(api.state), view = worldView(api.state, replies), v = api.state.values;
  if (!replies.length) return view;
  Object.assign(v, worldValues(view));
  markSaved(api);
  v['world.absorbed'] = [...new Set([...get(api.state, 'world.absorbed', []), ...replies.map(reply => reply.key)])].slice(-WORLD_ABSORBED_MAX);
  // The latest reply taken in, and its Inventory blocks: a new version of them must not count items and money again.
  const last = Math.max(...replies.map(reply => reply.index));
  v['world.tailIndex'] = last;
  v['world.tailKeys'] = replies.filter(reply => reply.index === last && reply.part !== 'world').map(reply => reply.key).slice(-16);
  return view;
}
function save(api, view, message, focus) {
  Object.assign(api.state.values, worldValues(view));
  markSaved(api);
  api.closeModal();
  changed(api, message, focus);
}

const TRACKED_TEXT = {
  world: 'Each reply receives the current scene in the original World State lines, then reports only what changed in a hidden block. The Inventory has its own switch.',
  inventory: 'Each reply receives your belongings and money, then reports only what came in, went out or moved in a hidden block. The World State has its own switch.',
};
function trackingRow(state, part) {
  const on = tracking(state, part);
  return `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story keep track</span><p>${TRACKED_TEXT[part]}</p></div><button type="button" class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="Let the story keep track" data-action="world:tracking" data-part="${part}"><span></span></button></div>`;
}
const EVENT_TEXT = {
  'cast-full': at => `Reply ${at} named someone new while ${WORLD_LIMITS.cast} people were already in the scene, so they were left out.`,
  'items-full': at => `Reply ${at} added an item while the inventory already held ${WORLD_LIMITS.items} kinds of items, so it was left out.`,
  'threads-full': at => `Reply ${at} opened a thread while ${WORLD_LIMITS.threads} were open, so it was left out.`,
  'wealth-full': at => `Reply ${at} named a new currency while ${WORLD_LIMITS.currencies} were already carried, so it was left out.`,
  'item-unknown': (at, name) => `Reply ${at} used up or gave away ${name ? `“${name}”` : 'something'}, which is not in the inventory, so nothing changed.`,
  replaced: at => `Reply ${at} changed after your last edit. Its scene changes count, but its item and money changes were already counted, so check the Inventory.`,
};
const PART_EVENTS = { world: ['cast-full', 'threads-full'], inventory: ['items-full', 'wealth-full', 'item-unknown', 'replaced'] };
function trackingStatus(state, view, part) {
  const name = part === 'world' ? 'World State' : 'Inventory';
  if (!state.host) return note(`In a chat with the Radiance Within preset selected, each story reply receives ${part === 'world' ? 'the scene' : 'your belongings'} and reports what changed. This page shows the sample ${part === 'world' ? 'scene' : 'inventory'}.`);
  if (!tracking(state, part)) return note('Tracking is paused for this chat. Story replies do not receive this, and only you change it.');
  if (!order(state).includes(part)) return note(`The ${name} block is not in your block stack, so story replies do not receive or update it.`) + `<div class="s-card-actions">${btn(`${icon('plus')} Add the ${name} block`, 'story:block-add', `data-id="${part}"`, 'btn small')}</div>`;
  if (state.host.releaseStatus?.state === 'not-selected') return note('Tracking is on, but the Radiance Within preset is not selected in SillyTavern, so story replies do not receive this yet.');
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
const promptButton = `<div class="s-card-actions">${btn(`${icon('eye')} See what the AI receives`, 'world:prompt', '', 'btn secondary')}</div>`;

// ----------------------------------------------------------- World State --
const fact = (label, value, empty = 'Not recorded') => `<div><dt>${esc(label)}</dt><dd class="${value ? '' : 'is-unset'}">${esc(value || empty)}</dd></div>`;
const since = at => Number.isSafeInteger(at) ? `<span class="w-updated">${icon('spark')}Reply ${esc(at)}</span>` : '';
const nameAttr = name => `data-name="${esc(name)}"`;
// Mood heads the card; agenda, hands and opinion come before position and outfit.
const PERSON_ORDER = ['agenda', 'hands', 'opinion', 'position', 'outfit'].map(id => NPC_FIELDS.find(field => field.id === id));
function personCard(person) {
  const rows = PERSON_ORDER.filter(field => partOn(field.id)).map(field => fact(field.label, person[field.id], field.id === 'hands' ? 'Nothing noted' : 'Not recorded')).join('');
  return `<article class="w-person"><header><span class="w-initial" aria-hidden="true">${esc(initialOf(person.name))}</span><div><h4>${esc(person.name)}</h4>${person.mood && partOn('mood') ? `<span class="w-mood">${esc(person.mood)}</span>` : ''}</div>${since(person.updatedAt)}</header>
    ${rows ? `<dl class="w-facts">${rows}</dl>` : ''}
    <div class="w-actions">${btn(`${icon('edit')} Edit`, 'world:person-edit', `${nameAttr(person.name)} ${focusAttr('person', person.name, 'edit')}`, 'btn small')}${partOn('offscreen') ? btn('Stepped away', 'world:person-away', `${nameAttr(person.name)} ${focusAttr('person', person.name, 'away')}`, 'btn small') : ''}${btn('Remove', 'world:person-remove', nameAttr(person.name), 'btn small text-danger')}</div></article>`;
}
// Which parts are on, for the page being drawn. People's fields use the detail parts.
let drawing = new Set();
const PERSON_PART = { outfit: 'outfit', position: 'position', condition: 'condition', hands: 'hands', mood: 'feelings', agenda: 'agenda', opinion: 'opinion' };
const partOn = id => !drawing.has(PERSON_PART[id] || id);
const sceneOn = id => !drawing.has(SCENE_PART[id] || id);

// ------------------------------------------------------------ story clock --
// The page's clocks tick once a second while one is on screen. Each holds the
// time up to the last message and when that was; the live gap counts up to
// the same cap the story uses.
let ticker = null;
function tickClocks() {
  const doc = globalThis.document;
  const face = doc?.querySelector?.('[data-world-clock]');
  if (!face) { clearInterval(ticker); ticker = null; return; }
  const now = Date.now(), since = Number(face.dataset.since), runs = face.dataset.runs === '1';
  let shown = { date: face.dataset.date || '', clock: face.dataset.base || '' };
  if (runs && since > 0 && shown.clock) shown = addMinutes(shown, Math.floor(Math.min(Math.max(0, now - since), CLOCK_GAP_CAP) / 60000));
  for (const node of doc.querySelectorAll('[data-clock-text]')) if (node.textContent !== (shown.clock || '--:--')) node.textContent = shown.clock || '--:--';
  for (const node of doc.querySelectorAll('[data-clock-date]')) if (shown.date && node.textContent !== shown.date) node.textContent = shown.date;
  const label = `Story time ${shown.clock || 'not set'}${shown.date ? `, ${shown.date}` : ''}`;
  if (face.getAttribute('aria-label') !== label) face.setAttribute('aria-label', label);
  face.classList.toggle('is-tick', runs && Math.floor(now / 1000) % 2 === 0);
}
function startTicker() {
  if (ticker || typeof setInterval !== 'function' || !globalThis.document?.querySelector) return;
  ticker = setInterval(tickClocks, 1000);
  ticker?.unref?.();
}
function clockSource(state, view) {
  if (!view.clock.clock) return 'Not set yet. Set it here, or the next story reply sets it.';
  const fed = view.fed.time ?? view.fed.clock;
  if (Number.isSafeInteger(fed) && fed === view.clockIndex) return `From the character’s status block in message ${fed + 1}.`;
  if (Number.isSafeInteger(view.clockIndex)) return `Set by the story in message ${view.clockIndex + 1}.`;
  return get(state, 'world.savedStamp', 0) > 0 ? 'Set on this page.' : 'From the saved scene.';
}
function clockCard(state, view) {
  const runs = clockRuns(state), clockOn = sceneOn('clock'), dateOn = sceneOn('date');
  const clock = clockOn ? view.clock : { ...view.clock, clock: '', running: false };
  const running = clockOn && clock.running;
  const status = !clockOn ? 'The clock is switched off below, under What the World State tracks.'
    : !clock.clock ? clockSource(state, view)
    : !runs ? 'Moves only with the story: it changes when a reply or you set it.'
    : running ? 'Running in real time. Time away from the chat counts for at most 30 minutes.'
    : 'It starts running once the story or you set it in this chat.';
  const face = `<div class="w-clock-face ${running ? 'is-running' : ''}" role="timer" aria-label="Story time ${esc(clock.clock || 'not set')}${dateOn && clock.date ? `, ${esc(clock.date)}` : ''}" data-world-clock data-base="${esc(running ? clock.base : clock.clock)}" data-date="${esc(dateOn ? (running ? clock.baseDate : clock.date) : '')}" data-since="${esc(running ? clock.since : 0)}" data-runs="${running ? 1 : 0}">
      <span class="w-clock-digits"><span data-clock-text>${esc(clock.clock || '--:--')}</span></span>
      <span class="w-clock-24" aria-hidden="true"><span class="w-clock-led"></span>24H</span>
      ${dateOn ? `<span class="w-clock-date" data-clock-date>${esc(clock.date || 'No date recorded')}</span>` : ''}</div>`;
  const actions = clockOn ? `<div class="s-card-actions">${btn(`${icon('clock')} Set the time`, 'world:clock-set', focusAttr('clock-set'), 'btn small')}${btn('+15 min', 'world:clock-add', `data-minutes="15" ${focusAttr('clock-add', '15')}`, 'btn small')}${btn('+1 hour', 'world:clock-add', `data-minutes="60" ${focusAttr('clock-add', '60')}`, 'btn small')}</div>` : (dateOn ? `<div class="s-card-actions">${btn(`${icon('edit')} Set the date`, 'world:clock-set', focusAttr('clock-set'), 'btn small')}</div>` : '');
  const runRow = clockOn && runs ? `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Run in real time</span><p>Every real minute in play moves the story clock on a minute. The story still jumps it for travel, time skips or sleep.</p></div><button type="button" class="switch ${runs ? 'on' : ''}" role="switch" aria-checked="${runs}" aria-label="Run in real time" data-action="world:clock-runs" ${focusAttr('clock-runs')}><span></span></button></div>` : '';
  return card('Story clock', 'The time of day on a 24-hour clock, kept apart from the calendar.',
    `<div class="w-clock">${face}<div class="w-clock-side"><p class="w-clock-status">${esc(status)}</p>${clockOn && clock.clock ? `<p class="w-hint">${esc(clockSource(state, view))}</p>` : ''}${actions}</div></div>${runRow}`);
}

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
    : `<p class="w-empty">No status block is listed. If this character writes one in every reply, such as Day, Time, Location or who is present, find it here.</p>`) +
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

function renderWorldPage(state) {
  drawing = new Set(normalizeOff(get(state, 'world.off', [])));
  const view = worldView(state);
  const present = view.cast.filter(person => person.present), away = view.cast.filter(person => !person.present);
  const context = state.host ? 'Chat workspace' : 'Local preview';
  const meta = [
    sceneOn('date') && view.scene.date ? `<span>${icon('book')}<span data-clock-date>${esc(view.scene.date)}</span></span>` : '',
    sceneOn('season') && view.scene.season ? `<span data-world-season>${icon('sun')}${esc(view.scene.season)}</span>` : '',
    sceneOn('clock') && view.scene.clock ? `<span>${icon('clock')}<span data-clock-text>${esc(view.scene.clock)}</span></span>` : '',
    sceneOn('weather') && view.scene.weather ? `<span>${icon('cloud')}${esc(view.scene.weather)}</span>` : '',
  ].join('');
  const player = view.player;
  if (sceneOn('clock') || sceneOn('date')) setTimeout(startTicker, 0);
  return `<div class="s-world-overview"><div class="s-world-top"><span class="eyebrow">WORLD STATE</span>${badge(context)}</div>
    <h3>${esc(sceneOn('location') ? view.scene.location || 'No location recorded' : 'Location not tracked')}</h3>
    <div class="s-world-meta">${meta}</div>
    ${sceneOn('mood') && view.scene.mood ? `<p>${esc(view.scene.mood)}</p>` : ''}
    ${phaseRow(view, drawing)}
    ${partOn('threads') && view.threads.length ? `<div class="w-threads"><span>${icon('flag')}Open threads</span><ul>${view.threads.map(thread => `<li>${esc(thread)}</li>`).join('')}</ul></div>` : ''}
    <div class="s-card-actions">${btn(`${icon('edit')} Edit scene`, 'world:scene-edit', focusAttr('scene-edit'), 'btn primary')}${btn('Clear scene', 'world:reset', '', 'btn text-danger')}</div></div>` +
    (sceneOn('clock') || sceneOn('date') ? clockCard(state, view) : '') +
    card('Story tracking', 'The scene, the people in it and what is in their hands. Nobody’s inventory is part of the World State.', trackingRow(state, 'world') + trackingStatus(state, view, 'world') + promptButton) +
    (partOn('player') ? card('You', 'What your character wears, where they are, how they are, and only what is in their hands. Everything else you carry is on the Inventory page.',
      `<div class="w-player">${since(player.updatedAt)}<dl class="w-facts">${PLAYER_FIELDS.filter(field => partOn(field.id)).map(field => fact(field.label, player[field.id], field.id === 'hands' ? 'Nothing noted' : 'Not recorded')).join('') || '<div><dd class="is-unset">Every detail about you is switched off.</dd></div>'}</dl></div>
      <div class="s-card-actions">${btn(`${icon('edit')} Edit`, 'world:player-edit', focusAttr('player-edit'), 'btn small')}<button type="button" class="btn small" data-nav="inventory">${icon('archive')} Open Inventory</button></div>`) : '') +
    (partOn('cast') ? card(`In the scene · ${present.length}`, 'Each person’s mood, agenda, what is in their hands, and their opinion of you. What they own stays unknown until the story shows it.',
      (present.length ? `<div class="w-people">${present.map(personCard).join('')}</div>` : '<p class="w-empty">No one else is recorded in this scene.</p>') +
      `<div class="s-card-actions">${btn(`${icon('plus')} Add a person`, 'world:person-new', focusAttr('person-new'), 'btn secondary')}</div>`) : '') +
    (partOn('cast') && partOn('offscreen') && away.length ? card(`Stepped away · ${away.length}`, `People who stepped out and will be back soon, at most ${OFFSCREEN_LIMIT}. Anyone not back within ${OFFSCREEN_LAPSE} messages leaves this list, and someone who leaves for a long time is not listed at all.`,
      `<ul class="w-away">${away.map(person => `<li><div><strong>${esc(person.name)}</strong><span>${esc(person.note || 'Stepped away')}</span>${person.awayAt ? `<span class="w-away-since">since message ${esc(person.awayAt)}</span>` : ''}${person.opinion && partOn('opinion') ? `<span class="w-away-opinion">Opinion of you: ${esc(person.opinion)}</span>` : ''}</div>${since(person.updatedAt)}<div class="w-actions">${btn('Bring into the scene', 'world:person-back', `${nameAttr(person.name)} ${focusAttr('away', person.name, 'back')}`, 'btn small')}${btn(`${icon('edit')} Edit`, 'world:person-edit', `${nameAttr(person.name)} ${focusAttr('away', person.name, 'edit')}`, 'btn small')}${btn('Remove', 'world:person-remove', nameAttr(person.name), 'btn small text-danger')}</div></li>`).join('')}</ul>`) : '') +
    renderSeedsSection(state) + statusCard(state) + partsCard(state);
}

// -------------------------------------------------------------- Inventory --
function renderInventoryPage(state) {
  const view = worldView(state);
  const rows = wealthRows(view, get(state, 'world.currencies', []));
  const carried = rows.filter(row => row.amount > 0);
  const count = view.items.reduce((sum, item) => sum + item.qty, 0);
  const places = new Set(view.items.map(item => placeOf(item.note).toLowerCase()).filter(Boolean)).size;
  return `<div class="s-world-overview w-inventory-top"><div class="s-world-top"><span class="eyebrow">INVENTORY</span>${badge(state.host ? 'Chat workspace' : 'Local preview')}</div>
    <h3>Everything your character carries</h3>
    <div class="s-world-meta"><span>${icon('archive')}${view.items.length} ${view.items.length === 1 ? 'kind of item' : 'kinds of items'} · ${count} in all${places ? ` · ${places} ${places === 1 ? 'place' : 'places'}` : ''}</span><span>${icon('gem')}${carried.length ? esc(carried.map(row => `${formatAmount(row.amount)} ${row.currency}`).join(' · ')) : 'No money carried'}</span></div>
    <p>Only yours. Other characters’ belongings are never tracked; you find them out in the story.</p></div>` +
    card('Wealth', 'Only the money your character carries right now. Money in a bank, a house or a chest is not counted.',
      (rows.length ? `<div class="w-wealth">${rows.map(row => `<div class="w-coin ${row.amount > 0 ? '' : 'is-empty'}"><span>${esc(row.currency)}</span><strong>${esc(formatAmount(row.amount))}</strong></div>`).join('')}</div>`
        : '<p class="w-empty">No currencies yet. Add one here, or set your story currencies in Settings.</p>') +
      `<div class="s-card-actions">${btn(`${icon('edit')} Edit wealth`, 'world:wealth-edit', focusAttr('wealth'), 'btn small')}<button type="button" class="btn small" data-nav="settings">${icon('settings')} Story currencies</button></div>`) +
    card(`Items · ${view.items.length} of ${WORLD_LIMITS.items}`, 'Every item your character has on them or left somewhere safe, with where it is kept and how they got it. What is in their hands right now is on the World State page.',
      (view.items.length ? `<ul class="w-items">${view.items.map(item => `<li><div><strong>${esc(itemTitle(item.name))}</strong>${item.qty > 1 ? `<span class="w-qty">×${esc(item.qty)}</span>` : ''}${item.note ? `<span class="w-where">${esc([placeLabel(item.note), conditionOf(item.note)].filter(Boolean).join(' · ') || item.note)}</span>` : ''}${item.why ? `<span class="w-why">${esc(itemTitle(item.why))}</span>` : ''}</div>${since(item.addedAt)}<div class="w-actions"><span class="w-step">${btn(icon('minus'), 'world:item-less', `${nameAttr(item.name)} ${focusAttr('item', item.name, 'less')} aria-label="${esc(`One ${item.name} less`)}" title="One less"`, 'btn small')}${btn(icon('plus'), 'world:item-more', `${nameAttr(item.name)} ${focusAttr('item', item.name, 'more')} aria-label="${esc(`One more ${item.name}`)}" title="One more"${item.qty >= WORLD_LIMITS.qty ? ' disabled' : ''}`, 'btn small')}</span>${btn(`${icon('edit')} Edit`, 'world:item-edit', `${nameAttr(item.name)} ${focusAttr('item', item.name, 'edit')}`, 'btn small')}${btn('Remove', 'world:item-remove', nameAttr(item.name), 'btn small text-danger')}</div></li>`).join('')}</ul>`
        : '<p class="w-empty">Nothing is recorded yet.</p>') +
      `<div class="s-card-actions">${btn(`${icon('plus')} Add an item`, 'world:item-new', focusAttr('item-new'), 'btn secondary')}</div>`) +
    card('What happened', 'What came in, went out or moved, newest first. Your own changes are marked.', changeHistory(view.log, { shown: 10, empty: 'Nothing yet. What the story adds, uses up or moves is listed here with the reason.' })) +
    card('Story tracking', 'Each reply receives your inventory and money, and reports only what was gained, lost or spent.', trackingRow(state, 'inventory') + trackingStatus(state, view, 'inventory') +
      `<div class="s-card-actions">${btn(`${icon('eye')} See what the AI receives`, 'world:prompt', '', 'btn secondary')}${view.items.length || view.wealth.length || view.log.length ? btn('Start over', 'world:inventory-reset', focusAttr('inventory-reset'), 'btn text-danger') : ''}</div>`);
}

export function renderWorldPanels(page, state) {
  if (page === 'world') return renderWorldPage(state);
  if (page === 'inventory') return renderInventoryPage(state);
  return null;
}

// --------------------------------------------------------------- actions --
// People match the way the story names them (the/a dropped); items also fold plurals.
const findByName = (list, name) => list.find(entry => fold(entry.name) === fold(name)) || list.find(entry => ('qty' in entry ? sameItem : sameName)(entry.name, name));
function personEditor(api, person) {
  const away = person && !person.present;
  api.modal({
    title: person ? `Edit ${person.name}` : 'Add a person',
    body: `<div class="s-modal-form" data-guard-changes data-person="${esc(person?.name || '')}">${modalField('person-name', 'Name', person?.name || '', 'text', 'As the story calls them')}
      ${modalSelect('person-where', 'Where they are', [{ value: 'here', label: 'In the scene' }, { value: 'away', label: 'Stepped away, back soon' }], away ? 'away' : 'here')}
      ${modalField('person-note', 'If they stepped away, where they went', person?.note || '', 'text', 'To fetch water')}
      <p class="w-hint">Stepped away is only for someone coming back soon. Someone leaving for a long time can be removed; the story brings them back when they return.</p>
      ${NPC_FIELDS.map(field => modalField(`person-${field.id}`, field.label, person?.[field.id] || '', 'text', field.id === 'hands' ? 'At most one thing per hand' : field.id === 'opinion' ? 'A few words, such as “wary, but curious”' : '')).join('')}
      <p class="w-hint">In hands keeps only what is held. What they own stays unknown until the story shows it.</p></div>`,
    footer: footer(person ? 'Save changes' : 'Add person', 'world:person-save'),
  });
}
function itemEditor(api, item) {
  api.modal({
    title: item ? `Edit ${item.name}` : 'Add an item',
    body: `<div class="s-modal-form" data-guard-changes data-item="${esc(item?.name || '')}">${modalField('item-name', 'Item', item?.name || '', 'text', 'Rope')}${modalField('item-qty', 'How many', String(item?.qty || 1), 'number', '', `min="1" max="${WORLD_LIMITS.qty}" step="1"`)}${modalField('item-note', 'Where it is kept', item?.note || '', 'text', 'Backpack, belt pouch, coat pocket')}${modalField('item-why', 'How they got it', item?.why || '', 'text', 'Bought at the market')}</div>`,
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
      // What replies wrote while this was paused stays left out.
      const missed = (api.state.host?.worldState?.replies ?? []).filter(reply => (reply?.part === 'inventory') === (part === 'inventory') && typeof reply?.key === 'string').map(reply => reply.key);
      v['world.absorbed'] = [...new Set([...get(api.state, 'world.absorbed', []), ...missed])].slice(-WORLD_ABSORBED_MAX);
    }
    v[`${part}.tracking`] = !on;
    v[`${other}.tracking`] = otherOn;
    changed(api, part === 'inventory' ? on ? 'Inventory tracking is paused for this chat. Everything in it is kept.' : 'The story keeps track of your belongings again.'
      : on ? 'World State tracking is paused for this chat. The story’s changes so far are kept.' : 'The story keeps track of the scene again.');
  } else if (a === 'prompt') {
    const view = worldView(api.state), preview = !api.state.host;
    // While paused, this is what replies would receive once tracking is on again.
    const shown = { world: order(api.state).includes('world'), inventory: order(api.state).includes('inventory') };
    const pausedParts = [['world', 'World State'], ['inventory', 'Inventory']].filter(([part]) => shown[part] && !tracking(api.state, part)).map(([, name]) => name);
    const text = worldPrompt(view, { user: userName(api.state), ...shown, off: get(api.state, 'world.off', []), card: get(api.state, 'world.card', []), cardTitle: get(api.state, 'world.cardTitle', ''), clockRunning: view.clock.running, clockRuns: clockRuns(api.state), known: storyPeople(api.state, userName(api.state)) });
    api.modal({ title: 'What the AI receives', size: 'wide', body: `${preview ? note('In a chat, each story reply receives this text. {{user}} becomes your persona’s name.') : pausedParts.length ? note(`${pausedParts.join(' and ')} tracking is paused, so replies do not receive ${pausedParts.length > 1 ? 'this' : 'that part'} now. This is what they would receive.`) : ''}${text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : note('Neither the World State nor the Inventory block is in your block stack, so replies receive nothing.')}`, footer: btn('Close', 'close-modal', '', 'btn secondary') });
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
    const view = absorbWorld(api);
    if (!view.scene.clock) { api.toast('Set the story time first.', { error: true }); return true; }
    Object.assign(view.scene, addMinutes(view.scene, minutes));
    save(api, view, `The story time is ${view.scene.clock}${view.scene.date ? `, ${view.scene.date}` : ''}.`, [['clock-add', String(minutes)]]);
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
    api.modal({ title: 'You', body: `<div class="s-modal-form" data-guard-changes>${PLAYER_FIELDS.map(field => modalField(`player-${field.id}`, field.label, player[field.id] || '', 'text', field.id === 'hands' ? 'At most one thing per hand, or Empty' : '')).join('')}<p class="w-hint">In hands keeps only what is held. Pockets, bags and worn storage belong in the Inventory.</p></div>`, footer: footer('Save', 'world:player-save') });
  } else if (a === 'player-save') {
    const d = dialogOf(el), view = absorbWorld(api);
    const hands = handsParts(read(d, 'player-hands')), outfit = belongingsParts(read(d, 'player-outfit').slice(0, 160));
    for (const field of PLAYER_FIELDS) if (touched(d, `player-${field.id}`)) view.player[field.id] = field.id === 'hands' ? hands.value : field.id === 'outfit' ? outfit.value : read(d, `player-${field.id}`).slice(0, field.size);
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
    const hands = handsParts(read(d, 'person-hands')), outfit = belongingsParts(read(d, 'person-outfit').slice(0, 160)), note = belongingsParts(read(d, 'person-note').slice(0, 160));
    const wasAway = !person.present;
    if (edited('name')) person.name = newName;
    if (edited('where')) person.present = read(d, 'person-where') !== 'away';
    person.note = person.present ? '' : edited('note') ? note.value : person.note;
    if (person.present) delete person.awayAt;
    else if (!wasAway || !person.awayAt) stepAway(api, person);
    for (const field of NPC_FIELDS) if (edited(field.id)) person[field.id] = field.id === 'hands' ? hands.value : field.id === 'outfit' ? outfit.value : read(d, `person-${field.id}`).slice(0, field.size);
    save(api, view, `${person.name} is saved.` + handsNote(hands.dropped) + outfitNote(outfit.dropped + (person.present ? 0 : note.dropped)), [person.present ? ['person', person.name, 'edit'] : ['away', person.name, 'edit']]);
  } else if (a === 'person-away' || a === 'person-back') {
    const view = absorbWorld(api), person = findByName(view.cast, name);
    if (!person) return true;
    person.present = a === 'person-back';
    if (person.present) { person.note = ''; delete person.awayAt; } else stepAway(api, person);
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
    // Story currencies stay listed from Settings at 0; any other currency at 0 is dropped.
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
