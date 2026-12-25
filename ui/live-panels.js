import { icon, esc, bdi, get, initialOf } from './ui.js';
import { bodyInjuryCount, renderBodyLive } from './body-state.js';
import { renderQuestHUD } from './quest-state.js';
import { questView } from './quest-model.js';
import { phaseRow } from './world-panels.js';
import { DETAIL_PART, NPC_FIELDS, PLAYER_FIELDS, SCENE_PART, formatAmount, wealthRows, conditionOf, placeLabel } from './world-model.js';
import { changeHistory, itemTitle } from './inventory-log.js';
import { addMinutes, CLOCK_GAP_CAP, dateParts, weekdayOf } from './world-clock.js';
import { changeText } from './bonds-panels.js';
import { shown, signed, valueOf } from './bonds-model.js';
import { renderStanding } from './standing.js';
import { renderBuildingPanel } from './building-layout.js';
import { renderAbilitiesLive } from './abilities-live.js';
import { windowTabs } from './reply-panels.js';
import { systemOn } from './systems.js';
import { isHex, readableOn } from './speaker-colors.js';
import { placeText } from './message-place.js';

// The World State pop-up's panels: World State, Inventory, Quests & Tasks,
// Body State, Abilities, your own blocks and the Building Layout's floor plan,
// drawn from what this chat's story has tracked so far (renderLivePanels). The
// pop-up beside the message box shows them (host-world-card.js). Character
// thoughts and Bonds are in the bar under each reply (renderCharacterState).
const BUILTIN_BLOCKS = [
  { id: 'world', label: 'World State', symbol: 'pin' },
  { id: 'people', label: 'Character State', symbol: 'message' },
  { id: 'inventory', label: 'Inventory', symbol: 'archive' },
  { id: 'quests', label: 'Quests & Tasks', symbol: 'flag' },
  { id: 'body', label: 'Body State', symbol: 'activity' },
  { id: 'layout', label: 'Building Layout', symbol: 'home' },
  { id: 'abilities', label: 'Abilities', symbol: 'wand' },
];
const go = (label, page, symbol = '') => `<button type="button" class="btn btn-sm btn-subtle" data-nav="${esc(page)}">${symbol ? icon(symbol) : ''}${esc(label)}</button>`;


const facts = (record, fields) => fields.filter(field => record[field.id]).map(field => `<div><dt>${esc(field.label)}</dt><dd>${esc(record[field.id])}</dd></div>`).join('');
const PERSON_ROWS = ['agenda', 'hands', 'opinion', 'position', 'outfit'].map(id => NPC_FIELDS.find(field => field.id === id));
// A panel with nothing to show yet, or a part switched off, with the page that changes it.
const emptyPanel = (text, action = '') => `<div class="rp-panel-empty">${esc(text)}</div>${action ? `<footer class="rp-panel-foot"><span></span>${action}</footer>` : ''}`;
// A running story clock keeps ticking where it is shown: the minutes up to the
// last message and when that was (see tickLiveClocks).
const clockAttrs = clock => clock?.running && Number.isFinite(clock.since) ? ` data-rp-clock data-base="${esc(clock.base || '')}" data-date="${esc(clock.baseDate || '')}" data-since="${esc(clock.since)}"` : '';

// The class of something that shows one person, with their dialogue color where they have one:
// --who as it is, --who-name as their name can be read in on a card. colorOf: name => '#RRGGBB'
// or '' (see speakerColors); without it nobody has one.
function wearing(cls, name, colorOf) {
  const given = colorOf?.(name), color = isHex(given) ? given : '', all = [cls, color && 'has-color'].filter(Boolean).join(' ');
  return `${all ? ` class="${esc(all)}"` : ''}${color ? ` style="--who:${color};--who-name:${readableOn(color)}"` : ''}`;
}

// The edit buttons a page puts at one place of a panel; the window has none.
const toolsOf = live => (place, ...about) => live.tools?.[place]?.(...about) ?? '';

// The World State panel, from the chat's own World State (see renderLivePanels).
function renderWorld(state, model, live) {
  if (live.paused) return emptyPanel('World State is off.', go('Open World State', 'world', 'pen'));
  return renderLiveWorld(state, model, live);
}
// The World State tab in a chat, laid out to be read at a glance: what the
// latest reply changed (folded), the time, date, place and weather in a row,
// you and the people here three to a row, then folds for who stepped away, the
// open threads and the sealed seeds, and the arc and scene phases along the
// bottom. A fold stays as you left it (live.folds). The World State page draws
// the same panel with its edit buttons (live.tools, by place) and nothing cut short.
export function renderLiveWorld(state, model, live) {
  const tools = live.tools ?? null, tool = toolsOf(live), world = model.world, off = live.off ?? new Set(), on = part => !off.has(part);
  const detail = fields => fields.filter(field => on(DETAIL_PART[field.id] ?? field.id));
  const running = !!(world.clock?.running && on('clock'));
  const people = on('cast') ? model.people : [];
  const away = on('cast') && on('offscreen') ? world.cast.filter(person => !person.present) : [];
  const you = on('player') ? facts(world.player, detail(PLAYER_FIELDS)) : '';
  const rows = detail(PERSON_ROWS);
  const mood = on('atmosphere') ? world.scene.mood : '';
  const threads = on('threads') ? world.threads : [];
  // The page has the Planted Seeds card itself, right under this panel.
  const seeds = !tools && get(state, 'seeds.enabled', true) !== false;
  const named = (on('arc') && world.scene.arc) || (on('pace') && world.scene.pace);
  const scene = ['clock', 'date', 'season', 'location', 'weather'].some(key => on(SCENE_PART[key]) && world.scene[key]);
  if (!tools && !scene && !mood && !you && !people.length && !away.length && !threads.length && !named) return emptyPanel('Nothing is recorded yet. The next story reply fills this in.', go('Open World State', 'world', 'pen'));
  const folds = live.folds ?? {};
  const fold = (id, symbol, title, count, body, extra = '') => `<details class="rp-drawer${extra}" data-rp-fold="${esc(id)}"${folds[id] ? ' open' : ''}><summary data-focus-key="fold:${esc(id)}">${icon(symbol)}<span class="rp-drawer-title">${esc(title)}</span>${count}${icon('down')}</summary><div class="rp-drawer-body">${body}</div></details>`;
  const tally = (n, one, many) => `<span class="rp-drawer-count">${esc(n)} ${esc(n === 1 ? one : many)}</span>`;
  const unset = '<strong class="is-unset">Not recorded yet</strong>';
  // The row of scene boxes: the time large and live, the date with its season, the place and the weather.
  const boxes = [];
  if (on('clock')) boxes.push(`<div class="rp-scene-box is-time${running ? ' is-live' : ''}"><span class="rp-scene-label">${icon('clock')}Time${running ? '<span class="rp-live-dot" title="Running in real time" aria-label="Running in real time"></span>' : ''}</span>${world.scene.clock ? `<strong${running ? clockAttrs(world.clock) : ''}>${esc(world.scene.clock)}</strong>` : unset}${tool('time')}</div>`);
  if (on('date') || on('season')) {
    const date = on('date') ? world.scene.date : '', season = on('season') ? world.scene.season : '';
    // The date as Day, Month and Year, the day with its weekday ("Monday - 2"); a calendar line it cannot split is shown as written.
    const parts = dateParts(date), split = parts.day || parts.month || parts.year;
    const cell = (label, value) => `<div><small>${esc(label)}</small><strong${value ? '' : ' class="is-unset"'}>${esc(value || '—')}</strong></div>`;
    const weekday = split && parts.day ? weekdayOf(date) : '', day = weekday ? `${weekday} - ${parts.day}` : parts.day;
    const extra = [parts.day ? '' : parts.weekday, parts.count ? `Day ${parts.count} of the story` : ''].filter(Boolean).join(' · ');
    const body = date ? (split ? `<div class="rp-date-parts">${cell('Day', day)}${cell('Month', parts.month)}${cell('Year', parts.year)}</div>${extra ? `<small>${esc(extra)}</small>` : ''}` : `<strong>${esc(date)}</strong>`) : on('date') ? unset : season ? `<strong>${esc(season)}</strong>` : unset;
    boxes.push(`<div class="rp-scene-box is-date"${date ? ` title="${esc(date)}"` : ''}><span class="rp-scene-label">${icon('book')}${on('date') ? 'Date' : 'Season'}${tool('scene', 'date')}</span>${body}${date && season ? `<small>${icon('sun')}${esc(season)}</small>` : ''}</div>`);
  }
  if (on('location')) boxes.push(`<div class="rp-scene-box is-place"><span class="rp-scene-label">${icon('pin')}Location${tool('scene', 'location')}</span>${world.scene.location ? `<strong>${esc(world.scene.location)}</strong>` : unset}</div>`);
  if (on('weather')) boxes.push(`<div class="rp-scene-box is-weather"><span class="rp-scene-label">${icon('cloud')}Weather${tool('scene', 'weather')}</span>${world.scene.weather ? `<strong>${esc(world.scene.weather)}</strong>` : unset}</div>`);
  const name = live.user || 'You';
  const youCard = you || (tools && on('player')) ? `<article class="rp-character rp-you is-compact${tools ? ' is-open' : ''}" data-rp-person="${esc(`you:${name}`)}"><header><span class="rp-initial" aria-hidden="true">${esc(initialOf(name))}</span><div class="rp-character-who"><h3>${esc(name)}</h3><span class="rp-character-mood">You</span></div>${tools ? '' : `<button type="button" class="rp-character-more" data-rp-more data-focus-key="more:you" aria-expanded="false" aria-label="Show everything about you" title="Show everything" hidden>${icon('down')}</button>`}</header>${you ? `<dl class="rp-facts">${you}</dl>` : ''}${tool('you')}</article>` : '';
  const cards = people.map(person => compactCard(person, rows, on('feelings'), tools, live.colorOf)).join('');
  const awayList = away.map(person => `<li${wearing('', person.name, live.colorOf)}><strong>${esc(person.name)}</strong>${person.note ? `<span>${esc(person.note)}</span>` : ''}${person.opinion && on('opinion') ? `<small>Opinion of you: ${esc(person.opinion)}</small>` : ''}${tool('away', person)}</li>`).join('');
  return `${renderReplyChanges(live, fold)}
    ${boxes.length ? `<div class="rp-scene-boxes">${boxes.join('')}</div>` : ''}
    ${mood ? `<div class="rp-scene-mood"><span class="rp-scene-label">${icon('feather')}Atmosphere</span><p>${esc(mood)}</p>${tool('scene', 'mood')}</div>` : ''}
    ${on('cast') || youCard ? `<div class="rp-section-label"><span>In this scene</span><span>${on('cast') ? `${people.length} ${people.length === 1 ? 'character' : 'characters'}${youCard ? ' and you' : ''}` : ''}</span>${tool('cast')}</div>
    <div class="rp-character-grid is-compact">${youCard}${cards || (youCard ? '' : '<div class="rp-panel-empty">No one else is recorded in this scene.</div>')}</div>${youCard && !cards && on('cast') ? '<p class="rp-panel-caption rp-alone">No one else is recorded in this scene.</p>' : ''}` : ''}
    <div class="rp-drawers">
    ${on('cast') && on('offscreen') ? fold('away', 'compass', 'Stepped away', tally(away.length, 'person', 'people'), away.length ? `<ul class="rp-away">${awayList}</ul>${tool('awayNote')}` : '<p class="rp-drawer-empty">Nobody has stepped away. Whoever leaves for a short while, or stays behind when the story moves on, is listed here.</p>') : ''}
    ${on('threads') ? fold('threads', 'flag', 'Unresolved threads', tally(threads.length, 'thread', 'threads'), (threads.length ? `<ul class="rp-threads">${threads.map(thread => `<li>${esc(thread)}</li>`).join('')}</ul>` : '<p class="rp-drawer-empty">No open threads. The story adds one when something is left unresolved.</p>') + tool('threads')) : ''}
    ${seeds ? fold('seeds', 'lock', 'Planted seeds', '<span class="rp-drawer-count">Sealed</span>', '<p class="rp-drawer-empty">Seeds stay sealed until the story brings them, so they can still surprise you. Nothing about them is shown here.</p>') : ''}
    </div>
    <footer class="rp-panel-foot">${tools ? tool('foot') : `<span>From this chat’s story so far. Change anything on the World State page.</span>${go('Open World State', 'world', 'pen')}`}</footer>
    ${named ? `<div class="rp-phase-dock">${phaseRow(world, off)}</div>` : ''}`;
}

// What the latest story reply changed, as one fold: its summary names the
// first few changes, and opening it lists them all with what they were before.
function renderReplyChanges(live, fold) {
  const changes = live.changes;
  if (!changes || !Number.isSafeInteger(changes.at)) return '';
  const lines = [];
  const was = (from, to) => from && from !== to ? `<span class="rp-was">was ${bdi(from)}</span>` : '';
  for (const item of changes.scene ?? []) lines.push({ short: esc(item.label), html: `<b>${esc(item.label)}</b><span>${esc(item.to)}</span>${item.id === 'clock' ? '' : was(item.from, item.to)}` });
  for (const item of changes.arrived ?? []) lines.push({ who: item.name, short: `${bdi(item.name)} ${item.back ? 'came back' : 'arrived'}`, html: `<b>${esc(item.name)}</b><span>${item.back ? 'Came back into the scene' : 'Arrived in the scene'}${item.mood ? `, ${bdi(item.mood)}` : ''}</span>`, tone: 'up' });
  for (const item of changes.left ?? []) lines.push({ who: item.name, short: `${bdi(item.name)} left`, html: `<b>${esc(item.name)}</b><span>Stepped away${item.note ? ` (${bdi(item.note)})` : ''}</span>`, tone: 'down' });
  // "What you hold", "Emilia’s mood": a change named in a few words for the folded summary.
  const upper = text => text.charAt(0).toUpperCase() + text.slice(1);
  const named = (who, id, label) => id === 'hands' ? (who ? `What ${bdi(who)} holds` : 'What you hold') : id === 'opinion' ? `${bdi(upper(who))}’s opinion of you` : `${who ? `${bdi(upper(who))}’s` : 'Your'} ${esc(label.toLowerCase())}`;
  for (const item of changes.you ?? []) lines.push({ short: named('', item.id, item.label), html: `<b>You · ${esc(item.label)}</b><span>${esc(item.to)}</span>${was(item.from, item.to)}` });
  for (const item of changes.people ?? []) lines.push({ who: item.name, short: named(item.name, item.id, item.label), html: `<b>${bdi(item.name)} · ${esc(item.label)}</b><span>${esc(item.to)}</span>${was(item.from, item.to)}` });
  for (const item of changes.items ?? []) {
    const gained = item.to > item.from;
    const text = item.from === 0 ? `Picked up${item.to > 1 ? ` ×${item.to}` : ''}` : item.to === 0 ? 'No longer carried' : `×${item.from} → ×${item.to}`;
    lines.push({ short: `${gained ? '+' : '−'}${bdi(item.name)}`, html: `<b>${esc(item.name)}</b><span>${esc(text)}</span>`, tone: gained ? 'up' : 'down' });
  }
  for (const item of changes.moved ?? []) lines.push({ short: `${bdi(itemTitle(item.name))} moved`, html: `<b>${esc(itemTitle(item.name))}</b><span>Now kept: ${bdi(item.to)}</span>${was(item.from, item.to)}` });
  for (const item of changes.money ?? []) {
    const delta = Math.round((item.to - item.from) * 100) / 100;
    lines.push({ short: `${delta > 0 ? '+' : '−'}${esc(formatAmount(Math.abs(delta)))} ${bdi(item.currency)}`, html: `<b>${esc(upper(item.currency))}</b><span>${esc(formatAmount(item.from))} → ${esc(formatAmount(item.to))} (${delta > 0 ? '+' : '−'}${esc(formatAmount(Math.abs(delta)))})</span>`, tone: delta > 0 ? 'up' : 'down' });
  }
  for (const thread of changes.opened ?? []) lines.push({ short: 'New thread', html: `<b>New thread</b><span>${esc(thread)}</span>` });
  for (const thread of changes.closed ?? []) lines.push({ short: 'Thread resolved', html: `<b>Resolved</b><span>${esc(thread)}</span>`, tone: 'up' });
  const preview = lines.slice(0, 3).map(line => line.short).join(' · ') + (lines.length > 3 ? ` · ${lines.length - 3} more` : '');
  const count = lines.length ? `<span class="rp-drawer-count is-accent">${lines.length} ${lines.length === 1 ? 'change' : 'changes'}</span><span class="rp-drawer-preview">${preview}</span>` : '<span class="rp-drawer-count">No changes</span>';
  const body = lines.length ? `<ul class="rp-reply-changes">${lines.map(line => `<li${wearing(line.tone ? `is-${line.tone}` : '', line.who, line.who ? live.colorOf : null)}>${line.html}</li>`).join('')}</ul>` : `<p class="rp-drawer-empty">Message ${esc(changes.at)}, the latest reply, changed nothing the World State tracks.</p>`;
  return fold('changes', 'refresh', 'Changed this reply', count, body, ' is-changes');
}

// A person in the chat's scene, small enough for three in a row: the mood
// under the name and each detail cut to a few lines. The window shows the
// More button only where something is cut, and opens the card in place. On the
// World State page (tools) the card shows everything, with its edit buttons below.
const compactCard = (person, rows, feelings, tools = null, colorOf = null) => {
  const details = facts(person, rows), mood = feelings ? person.mood : '';
  return `<article${wearing(`rp-character is-compact${tools ? ' is-open' : ''}`, person.name, colorOf)} data-rp-person="${esc(person.name)}"><header><span class="rp-initial" aria-hidden="true">${esc(initialOf(person.name))}</span><div class="rp-character-who"><h3>${esc(person.name)}</h3>${mood ? `<span class="rp-character-mood" title="${esc(mood)}">${esc(mood)}</span>` : ''}</div>${!tools && (details || mood) ? `<button type="button" class="rp-character-more" data-rp-more data-focus-key="more:${esc(person.name)}" aria-expanded="false" aria-label="Show everything about ${esc(person.name)}" title="Show everything" hidden>${icon('down')}</button>` : ''}</header>${details ? `<dl class="rp-facts">${details}</dl>` : ''}${tools?.person?.(person) ?? ''}</article>`;
};
// "the pink-haired sellsword" is P, not T.

// The Inventory tab in a chat, laid out to be read at a glance: what the latest
// reply changed, what is in your hands and the money on you in a row of boxes,
// then your belongings grouped by where each is kept. The Inventory page draws
// the same panel with its edit buttons (live.tools).
export function renderLiveInventory(state, model, live) {
  const tools = live.tools ?? null, tool = toolsOf(live), world = model.world, off = live.off ?? new Set(), on = part => !off.has(part);
  const rows = wealthRows(world, live.currencies ?? get(state, 'world.currencies', []));
  const changes = live.changes && typeof live.changes === 'object' ? live.changes : null;
  const itemChange = new Map((Array.isArray(changes?.items) ? changes.items : []).filter(entry => entry && typeof entry.name === 'string').map(entry => [entry.name.trim().toLowerCase(), entry]));
  const delta = entry => { const n = Number(entry?.to) - Number(entry?.from); return Number.isFinite(n) && n ? n : 0; };
  const signed = n => `${n > 0 ? '+' : '−'}${formatAmount(Math.abs(n))}`;
  // What the latest reply changed: items gained or lost, and money spent or found.
  const moved = [
    ...[...itemChange.values()].filter(delta).map(entry => `<li class="${delta(entry) > 0 ? 'is-gain' : 'is-loss'}"><span>${esc(itemTitle(entry.name))}</span><b>${esc(Number(entry.to) <= 0 ? 'gone' : Number(entry.from) <= 0 ? 'new' : signed(delta(entry)))}</b></li>`),
    ...(Array.isArray(changes?.moved) ? changes.moved : []).filter(entry => entry && typeof entry.name === 'string').map(entry => `<li title="${esc(`Now kept: ${entry.to}`)}"><span>${esc(itemTitle(entry.name))}</span><b>moved</b></li>`),
    ...(Array.isArray(changes?.money) ? changes.money : []).filter(delta).map(entry => `<li class="${delta(entry) > 0 ? 'is-gain' : 'is-loss'}"><span>${esc(String(entry.currency ?? '').charAt(0).toUpperCase() + String(entry.currency ?? '').slice(1))}</span><b>${esc(signed(delta(entry)))}</b></li>`),
  ];
  const hands = on('player') && on('hands') && !live.worldPaused && typeof world.player?.hands === 'string' ? world.player.hands.trim() : '';
  const boxes = [
    ...(hands ? [`<div class="rp-scene-box is-hands"><span class="rp-scene-label">${icon('user')}In your hands</span><strong>${esc(hands)}</strong></div>`] : []),
    ...rows.map(row => `<div class="rp-scene-box is-coin${row.amount > 0 ? '' : ' is-empty'}"><span class="rp-scene-label">${icon('gem')}${esc(row.currency)}${tool('coin', row)}</span><strong title="${esc(`${formatAmount(row.amount)} ${row.currency}`)}">${esc(formatAmount(row.amount))}</strong></div>`),
  ];
  // Belongings by where each is kept, one group for "in the backpack" and "backpack"; the rest are simply carried.
  const groups = [];
  for (const item of world.items) {
    const where = placeLabel(typeof item.note === 'string' ? item.note : '');
    const key = where.toLowerCase();
    const group = groups.find(entry => entry.key === key) ?? (groups.push({ key, where, items: [] }), groups.at(-1));
    group.items.push(item);
  }
  groups.sort((a, b) => (a.key === '') - (b.key === ''));
  const total = world.items.length, log = Array.isArray(world.log) ? world.log : [], folds = live.folds ?? {};
  // The boxes in one row when they fit: your hands take two columns, each coin one.
  const columns = (hands ? 2 : 0) + rows.length;
  const itemRow = item => {
    const change = itemChange.get(item.name.trim().toLowerCase()), n = delta(change);
    // What it is like ("cracked") and how it was got, in one small line.
    const about = [conditionOf(item.note), item.why].filter(text => typeof text === 'string' && text.trim()).map(itemTitle).join(' · ');
    return `<li${n ? ` class="${n > 0 ? 'is-gain' : 'is-loss'}"` : ''}><span>${esc(itemTitle(item.name))}${about ? `<small title="${esc(about)}">${esc(about)}</small>` : ''}</span>${item.qty > 1 ? `<b>×${esc(item.qty)}</b>` : ''}${n ? `<em title="Changed in the latest reply">${esc(Number(change.from) <= 0 ? 'new' : signed(n))}</em>` : ''}${tool('item', item)}</li>`;
  };
  const cards = groups.map(group => `<article class="rp-inv-group"><header>${icon(group.where ? 'archive' : 'user')}<h3>${esc(group.where || 'Carried')}</h3><span>${group.items.length}</span></header><ul>${group.items.map(itemRow).join('')}</ul></article>`).join('');
  return `${moved.length ? `<section class="rp-inv-changes" aria-label="Changed in the latest reply"><span class="rp-scene-label">${icon('refresh')}This reply</span><ul>${moved.join('')}</ul></section>` : ''}
    ${boxes.length ? `<div class="rp-scene-boxes rp-inv-boxes"${columns <= 6 ? ` style="--rp-boxes: ${columns}"` : ''}>${boxes.join('')}</div>` : ''}
    ${rows.length ? '' : tools ? tool('money') : '<p class="rp-drawer-empty">No money is recorded yet. Your story’s currencies are on the Inventory page of the extension.</p>'}
    ${tool('currencies')}
    <div class="rp-section-label"><span>Belongings</span><span>${total} ${total === 1 ? 'item' : 'items'}${groups.length > 1 || (groups.length === 1 && groups[0].where) ? ` in ${groups.length} ${groups.length === 1 ? 'place' : 'places'}` : ''}</span>${tool('items')}</div>
    ${cards ? `<div class="rp-inv-groups">${cards}</div>` : `<div class="rp-panel-empty">${world.inventoryStarted === false ? 'Nothing recorded yet. The next story reply writes down everything your character already has.' : 'Nothing carried right now. The story adds items as your character gets them.'}</div>`}
    ${log.length ? `<div class="rp-drawers"><details class="rp-drawer" data-rp-fold="inventory-log"${folds['inventory-log'] ? ' open' : ''}><summary data-focus-key="fold:inventory-log">${icon('clock')}<span class="rp-drawer-title">What happened</span><span class="rp-drawer-count">${log.length} ${log.length === 1 ? 'change' : 'changes'}</span>${icon('down')}</summary><div class="rp-drawer-body">${changeHistory(log, { shown: 12 })}</div></details></div>` : ''}
    ${tools ? '' : `<footer class="rp-panel-foot"><span>From this chat’s story so far. Change anything on the Inventory page.</span>${go('Manage inventory', 'inventory', 'archive')}</footer>`}`;
}
function renderInventory(state, model, live) {
  if (live.paused) return emptyPanel('Inventory is off.', go('Manage inventory', 'inventory', 'archive'));
  return renderLiveInventory(state, model, live);
}

// ------------------------------------------------------ Character State --
// The bar under a story reply: what the people in it thought, then how they felt
// about you once it ended (host-character-state.js). live:
// thoughts: [{ name, text }] of that reply. moods: each thinker's mood then, by name.
// bonds: null, or { fields, people, here, starting, known, moods, opinions, at }, with
// at the number of that reply's message. bondsAll: everyone, not only the people there.
// colorOf: everyone's dialogue color by name.
export function renderCharacterState({ thoughts = [], moods = {}, bonds = null, bondsAll = false, colorOf = null } = {}) {
  return (thoughts.length ? renderThoughts(thoughts, moods, colorOf) : '') + (bonds ? renderBonds(bonds, bondsAll, colorOf) : '');
}
const saidOf = (map, name) => map && Object.hasOwn(map, name) && typeof map[name] === 'string' ? map[name].trim() : '';
function renderThoughts(thoughts, moods, colorOf) {
  const cards = thoughts.map(({ name, text }) => { const mood = saidOf(moods, name); return `<article${wearing('rp-thought', name, colorOf)}><header><span class="rp-initial" aria-hidden="true">${esc(initialOf(name || '?'))}</span><div><h4>${esc(name || 'Someone')}</h4>${mood ? `<span class="rp-thought-mood">${esc(mood)}</span>` : ''}</div></header><blockquote>${esc(text)}</blockquote></article>`; });
  return `<section class="rp-state-part"><header><h3>${icon('message')}Character thoughts</h3></header><div class="rp-thought-grid">${cards.join('')}</div></section>`;
}
// One row per person: their mood in the scene and their text fields on the left, the meters
// in a grid with their numbers, and what this reply changed and why, or the change before it.
function renderBonds(bonds, bondsAll, colorOf) {
  const { fields, people, starting = [], known = true, at = null } = bonds, met = [...people, ...starting];
  const here = known ? [...bonds.here ?? [], ...starting.filter(person => person.present)] : met;
  // Whoever this reply changed belongs to its bar, also when they left in it.
  const moved = people.filter(person => !here.includes(person) && person.log?.some(entry => entry.at === at && entry.kind !== 'edit'));
  const near = [...here, ...moved], away = met.length - near.length;
  const everyone = known && away > 0 && bondsAll;
  // Later than this reply too: in a branch, or once messages were deleted, that is what you set by hand since.
  const isNow = entry => at !== null && entry.at >= at;
  const stamp = person => person.updatedAt || person.addedAt || 0;
  const listed = known && !everyone ? near : [...met].sort((a, b) => Number(here.includes(b)) - Number(here.includes(a)) || stamp(b) - stamp(a));
  const meters = fields.filter(field => field.type === 'meter' || field.type === 'number'), words = fields.filter(field => !meters.includes(field) && field.type !== 'standing'), overall = fields.find(field => field.type === 'standing');
  const choice = (id, label, n, on) => `<button type="button" class="${on ? 'selected' : ''}" data-rp-bonds="${id}" aria-pressed="${on}">${esc(label)} <b>${esc(n)}</b></button>`;
  // Everyone is here, or nobody knows who is: there is nothing to choose.
  const switcher = away > 0 ? `<div class="segmented" role="group" aria-label="Whose bonds are shown">${choice('here', 'In this scene', near.length, !everyone)}${choice('all', 'All characters', met.length, everyone)}</div>` : '';
  const meter = (field, raw) => { if (raw === null) return `<div class="rp-bond-meter is-plain"><span>${esc(field.label)}</span><strong>Not set</strong></div>`;
    const value = Number.isFinite(Number(raw)) ? Number(raw) : 0, max = Number(field.max) > 0 ? Number(field.max) : 100; return field.type === 'meter'
    ? `<div class="rp-bond-meter"><span>${esc(field.label)}</span><strong>${esc(shown(Math.round(value * 10) / 10))}<small>/${esc(max)}</small></strong><div class="rp-meter-track" role="meter" aria-label="${esc(field.label)}" aria-valuemin="0" aria-valuemax="${esc(max)}" aria-valuenow="${esc(Math.round(value))}"><span style="width:${Math.max(0, Math.min(100, value / max * 100))}%"></span></div></div>`
    : `<div class="rp-bond-meter is-plain"><span>${esc(field.label)}</span><strong>${esc(shown(Math.round(value * 10) / 10))}</strong></div>`; };
  // How much of an ask counted, and why less, is on the Bonds page.
  const change = entry => {
    const now = isNow(entry), moved = entry.kind === 'change' ? entry.applied : 0;
    const said = entry.kind === 'change' ? `${entry.field} ${signed(entry.applied ?? 0)}${entry.unforgivable ? ' · unforgivable' : entry.major ? ' · turning point' : ''}` : changeText(entry);
    return `<p class="rp-bond-last${!now ? ' is-quiet' : moved > 0 ? ' is-up' : moved < 0 ? ' is-down' : ''}"><strong>${now ? '' : `${esc(placeText(entry.at, 'Message'))} · `}${esc(said)}</strong>${entry.reason && entry.kind !== 'edit' ? `<span>${esc(entry.reason)}</span>` : ''}</p>`;
  };
  const row = person => {
    const log = Array.isArray(person.log) ? person.log : [], now = log.filter(isNow), changes = now.length ? now : log.slice(-1);
    const mood = saidOf(bonds.moods, person.name), opinion = saidOf(bonds.opinions, person.name);
    const side = [mood ? `<div><dt>Mood</dt><dd>${esc(mood)}</dd></div>` : '', opinion ? `<div><dt>Sees you as</dt><dd>${esc(opinion)}</dd></div>` : '', ...words.map(field => { const value = valueOf(person, field); return value ? `<div><dt>${esc(field.label)}</dt><dd>${esc(value)}</dd></div>` : ''; })].join('');
    // Here or not, said while everyone is shown and of somebody who is listed only for what changed.
    const tag = everyone || moved.includes(person) ? (here.includes(person) ? '<span class="rp-character-tag">In the scene</span>' : '<span class="rp-character-tag is-away">Not here</span>') : '';
    return `<article${wearing(overall ? 'rp-bond-row has-standing' : 'rp-bond-row', person.name, colorOf)}><div class="rp-bond-side"><header><span class="rp-initial" aria-hidden="true">${esc(initialOf(person.name))}</span><h4>${esc(person.name)}</h4></header>${tag}${side ? `<dl class="rp-bond-words">${side}</dl>` : ''}</div>${overall ? renderStanding(person.starting ? null : valueOf(person, overall), overall.titles) : ''}
      <div class="rp-bond-main">${meters.length && !person.starting ? `<div class="rp-bond-grid">${meters.map(field => meter(field, valueOf(person, field))).join('')}</div>` : ''}${changes.map(change).join('') || (person.starting ? '<p class="rp-bond-last is-quiet"><span>No first impression of you yet.</span></p>' : '')}</div></article>`;
  };
  return `<section class="rp-state-part"><header><h3>${icon('heart')}Bonds</h3><div class="rp-bonds-tools">${switcher}<button type="button" class="btn btn-sm" data-nav="bonds">${icon('pen')}Edit</button></div></header>
    ${listed.length ? `<div class="rp-bond-rows">${listed.map(row).join('')}</div>` : '<div class="rp-panel-empty">Nobody else is in this scene.</div>'}</section>`;
}

// A custom block stays empty until a reply writes it.
const waiting = what => emptyPanel(`The last story reply has no ${what} yet. The next one writes them.`);

// A custom block's value, with a meter for "98/100 (a scraped palm)": the bar, the numbers and the reason.
function customValue(value) {
  const meter = /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/.exec(value);
  if (!meter || !(Number(meter[2]) > 0)) return esc(value);
  const percent = Math.round(Math.max(0, Math.min(1, Number(meter[1]) / Number(meter[2]))) * 100);
  const why = value.slice(meter[0].length).trim().replace(/^\((.*)\)$/s, '$1').trim();
  return `<span class="rp-custom-meter"><strong>${esc(meter[1])}<small> / ${esc(meter[2])}</small></strong><span class="rp-meter-track"><span style="width:${percent}%"></span></span>${why && why !== '=' ? `<small>${esc(why)}</small>` : ''}</span>`;
}
function renderCustom(block, live) {
  const heading = `<div class="rp-custom-heading">${icon('blocks')}<div><h3>${esc(block.label)}</h3><p>${esc(block.desc || 'Your custom reply block')}</p></div></div>`;
  const entry = live.panels?.custom?.[block.id];
  if (!entry) return heading + waiting(block.label || 'block');
  const rows = Array.isArray(entry.rows) ? entry.rows : [];
  const body = typeof entry.text === 'string' ? (entry.text.trim() ? `<div class="rp-custom-text">${esc(entry.text)}</div>` : '')
    : rows.length ? `<dl class="rp-custom-fields">${rows.map(row => `<div><dt>${esc(row.label || '')}</dt><dd>${customValue(String(row.value ?? ''))}</dd></div>`).join('')}</dl>` : '';
  if (!body && Array.isArray(entry.rows) && !rows.length && entry.at >= 0) return `${heading}<div class="rp-panel-empty">Nothing at the moment, says message ${esc(entry.at + 1)}.</div>`;
  if (!body) return heading + waiting(block.label || 'block');
  return `${heading}${body}<footer class="rp-panel-foot"><span>${Number.isSafeInteger(entry.at) && entry.at >= 0 ? `From message ${esc(entry.at + 1)}.` : 'What it starts at. The next story reply writes it.'}</span>${go('Edit blocks', 'blocks', 'pen')}</footer>`;
}

// In a chat, the Body State tab is laid out to be read at a glance (renderBodyLive):
// armour and what you wear, the body map with its status, the trackers as rings
// and the injury history the replies reported (live.body).
function renderBody(state, idPrefix, live) {
  if (get(state, 'bodyState.enabled', true) === false) return emptyPanel('Body State is off.', go('Open Body State', 'body', 'activity'));
  let html = '';
  const off = live.off ?? new Set(), on = part => !off.has(part);
  // While the World State is off, it says nothing about you here either.
  const you = on('player') && !live.paused?.world ? live.world?.player ?? {} : {};
  const player = { outfit: on('outfit') ? you.outfit : '', hands: on('hands') ? you.hands : '', condition: on('condition') ? you.condition : '' };
  try { html = renderBodyLive(state, { idPrefix, history: live.body?.history, player, tracking: live.body?.tracking, folds: live.folds }); } catch { html = ''; }
  const at = live.body?.lastUpdate?.at;
  return html ? `<div class="rw-body-hud rw-body-live">${html}</div><footer class="rp-panel-foot"><span>From this chat’s story so far${Number.isSafeInteger(at) ? `; the last change was in message ${esc(at)}` : ''}. Edit anything on the Body State page.</span>${go('Open Body State', 'body', 'activity')}</footer>`
    : emptyPanel('Body State could not be drawn. Open the Body State page to see it.', go('Open Body State', 'body', 'activity'));
}
// The floor plan reads the replies' location lines (live.layout), which the
// pop-up hands over only while this tab is open.
function renderLayout(state, live) {
  try { return renderBuildingPanel({ ...state, host: { ...state.host, ...live.layout } }); }
  catch { return emptyPanel('The floor plan could not be drawn. Open the Building Layout page to see it.', go('Open Building Layout', 'layout', 'home')); }
}
function renderAbilities(live) {
  try { return renderAbilitiesLive(live.abilities); }
  catch { return emptyPanel('Your abilities could not be drawn. Open the Abilities page to see them.', go('Open Abilities', 'abilities', 'wand')); }
}
function renderQuests(state, idPrefix) {
  let html = '';
  try { html = renderQuestHUD(state, { compact: true, idPrefix }); } catch { html = ''; }
  return html || emptyPanel('Quests could not be drawn. Open the Quests & Tasks page to see them.', go('Open Quests & Tasks', 'quests', 'flag'));
}

function renderBlock(state, model, block, live) {
  if (block.id === 'world') return renderWorld(state, model, { ...live, paused: live.paused?.world });
  if (block.id === 'people') return `<div class="radiance-cstate is-tab"><div class="radiance-cstate-body">${live.people.html || '<div class="rp-panel-empty">Nothing to show yet. The next story reply says what the people in the scene think and feel.</div>'}</div></div>`;
  if (block.id === 'inventory') return renderInventory(state, model, { ...live, paused: live.paused?.inventory, worldPaused: live.paused?.world });
  if (block.id === 'quests') return renderQuests(state, 'rw-hud-quests');
  if (block.id === 'body') return renderBody(state, 'rw-hud-body', live);
  if (block.id === 'layout') return renderLayout(state, live);
  if (block.id === 'abilities') return renderAbilities(live);
  return renderCustom(block, live);
}

// ------------------------------------------------------------ live panels --
// The panels in a chat, drawn from what its story has tracked so far: the
// World State pop-up beside the message box shows these. `live` holds the chat's World State view,
// the latest reply's own panels and the blocks your block stack shows, in its order.
export function renderLivePanels(state, live) {
  const given = (Array.isArray(live?.blocks) ? live.blocks : []).filter(block => block?.id);
  const blocks = windowTabs(given.map(block => block.id), { abilities: !!live?.abilities?.view, layout: systemOn(state.values, 'layout'), people: !!live?.people }).map(id => {
    const own = BUILTIN_BLOCKS.find(item => item.id === id), block = given.find(item => item.id === id);
    return own ? { ...own } : { ...block, symbol: 'blocks', label: block.label || block.tag || 'Block' };
  });
  if (!blocks.length) return `<div class="rp-no-blocks">${icon('panel')}<div><p>Everything in this window is off or hidden.</p></div>${go('Open Settings', 'settings', 'settings')}</div>`;
  const world = live.world, off = live.off ?? new Set();
  const model = { world, people: off.has('cast') ? [] : world.cast.filter(person => person.present) };
  const open = blocks.find(block => block.id === live.tab) ?? blocks[0];
  let quests = { ongoing: 0, offered: 0 };
  try { quests = questView(state).counts; } catch { /* The tab says what went wrong. */ }
  const counts = {
    world: live.paused?.world ? 0 : model.people.length,
    inventory: live.paused?.inventory ? 0 : world.items.length,
    quests: quests.ongoing + quests.offered,
    body: get(state, 'bodyState.enabled', true) === false ? 0 : (() => { try { return bodyInjuryCount(state); } catch { return 0; } })(),
    abilities: (live.abilities?.view?.items ?? []).filter(item => !item.lost).length,
  };
  // What each tab's number counts, said on hover and to a screen reader.
  const counted = {
    world: n => `${n} ${n === 1 ? 'person' : 'people'} in the scene`,
    inventory: n => `${n} ${n === 1 ? 'kind' : 'kinds'} of items`,
    quests: () => [`${quests.ongoing} ongoing`, quests.offered ? `${quests.offered} offered` : ''].filter(Boolean).join(', '),
    body: n => `${n} ${n === 1 ? 'part' : 'parts'} hurt`,
    abilities: n => `${n} ${n === 1 ? 'ability' : 'abilities'} you can use`,
  };
  const tabs = blocks.map(block => {
    const n = counts[block.id], said = n ? counted[block.id]?.(n) : '';
    return `<button type="button" id="rw-live-tab-${esc(block.id)}" class="rp-tab ${block === open ? 'active' : ''}" role="tab" aria-selected="${block === open}" aria-controls="rw-live-panel" tabindex="${block === open ? '0' : '-1'}" data-rw-tab="${esc(block.id)}" title="${esc(said ? `${block.label}: ${said}` : block.label)}">${icon(block.symbol)}<span>${esc(block.label)}</span>${n ? `<span class="rp-tab-count"${said ? ` aria-label="${esc(said)}"` : ''}>${n}</span>` : ''}</button>`;
  }).join('');
  return `<section class="rp-master is-open rp-live" aria-label="World State"><div class="rp-tab-bar"><div class="rp-tabs" role="tablist" aria-label="World State panels">${tabs}</div></div><div class="rp-panel" id="rw-live-panel" role="tabpanel" aria-labelledby="rw-live-tab-${esc(open.id)}" data-rw-panel="${esc(open.id)}">${renderBlock(state, model, open, live)}</div></section>`;
}
// Keeps each running story clock in `root` at the time now, between redraws.
export function tickLiveClocks(root, now = Date.now()) {
  const face = root?.querySelector?.('[data-rp-clock]');
  if (!face) return;
  const since = Number(face.dataset.since);
  if (!(since > 0)) return;
  const shown = addMinutes({ date: face.dataset.date || '', clock: face.dataset.base || '' }, Math.floor(Math.min(Math.max(0, now - since), CLOCK_GAP_CAP) / 60000));
  if (shown.clock && face.textContent !== shown.clock) face.textContent = shown.clock;
  const date = root.querySelector('[data-rp-date]');
  if (date && shown.date && date.textContent !== shown.date) date.textContent = shown.date;
}
