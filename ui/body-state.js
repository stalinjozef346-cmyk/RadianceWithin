import { esc, field, get, icon, toggle, touched } from './ui.js';
import { BODY_REGIONS, BODY_ORGANS, BODY_CONDITIONS, BODY_TRACKER_PRESETS, INJURY_LEVELS, UNASSESSED, bodyScenario, getBodyRecords, normalizeBodyValue, setBodyProjector } from './body-state-model.js';
import { renderBodyDiagram, conditionIcon, injuryLevel } from './body-diagram.js';
import { BODY_ABSORBED_MAX, bodyValues, projectBody, storedBody } from './body-tracking.js';

// An editable roleplay display. In a chat, each story reply may report a change to
// the player's body in a hidden block; the records shown here are the stored ones
// with those reports applied. No medical simulation.
const tracking = state => get(state, 'bodyState.tracking', true) !== false;
let fetched = { at: 0, host: null, replies: [], latest: 0 };
function bodyReplies(state) {
  if (!state?.nativeMode || !tracking(state)) return [];
  // The host is asked at most twice a second: one render reads the records many times.
  if (fetched.host !== state.host || Date.now() - fetched.at > 500) {
    let body = null;
    try { body = state.host?.body ?? null; } catch { body = null; }
    fetched = { at: Date.now(), host: state.host, replies: Array.isArray(body?.replies) ? body.replies : [], latest: Number(body?.latest) || 0 };
  }
  return fetched.replies;
}
let memo = { key: '', view: null };
function bodyView(state) {
  const replies = bodyReplies(state);
  if (!replies.length) return null;
  const v = state.values || {};
  const key = JSON.stringify([v['bodyState.regions'], v['bodyState.organs'], v['bodyState.trackers'], v['bodyState.armor'], v['bodyState.absorbed'], v['bodyState.tailIndex'], v['bodyState.tailKeys'], replies.map(reply => reply.key)]);
  if (memo.key !== key) memo = { key, view: projectBody(storedBody(v), replies, { absorbed: v['bodyState.absorbed'], tail: { index: v['bodyState.tailIndex'], keys: v['bodyState.tailKeys'] } }) };
  return memo.view;
}
setBodyProjector(bodyView);
// The author's own change takes everything the story reported so far into the
// stored records. Those replies then count once, even after a swipe.
function absorb(api) {
  const replies = bodyReplies(api.state), view = bodyView(api.state), v = api.state.values;
  if (!replies.length || !view) return;
  Object.assign(v, bodyValues(view));
  v['bodyState.absorbed'] = [...new Set([...(Array.isArray(v['bodyState.absorbed']) ? v['bodyState.absorbed'] : []), ...replies.map(reply => reply.key)])].slice(-BODY_ABSORBED_MAX);
  const last = Math.max(...replies.map(reply => reply.index));
  v['bodyState.tailIndex'] = last;
  v['bodyState.tailKeys'] = replies.filter(reply => reply.index === last).map(reply => reply.key).slice(-16);
}
// Paused, the story's reports so far stay on record as they are; the ones that come
// while it is paused count for nothing.
export function switchBodyTracking(state, on) {
  if (on === tracking(state)) return;
  const v = state.values;
  if (!on) absorb({ state });
  v['bodyState.tracking'] = on;
  if (!on) return;
  fetched.at = 0;
  const missed = bodyReplies(state).map(reply => reply.key);
  if (missed.length) v['bodyState.absorbed'] = [...new Set([...(Array.isArray(v['bodyState.absorbed']) ? v['bodyState.absorbed'] : []), ...missed])].slice(-BODY_ABSORBED_MAX);
}
let layer = 'bones';
let selectedKind = 'regions';
let selectedId = 'left_arm';
// Until a part is picked, the first hurt part is the one shown; in the pop-up,
// with nothing hurt, the part the story reported on last (recentPart).
let picked = false;
let recentPart = null;
function selection(state) {
  if (picked) return { kind: selectedKind, id: selectedId };
  const kinds = layer === 'organs' ? ['organs', 'regions'] : ['regions', 'organs'];
  for (const kind of kinds) {
    const hurt = getBodyRecords(state, kind).find(item => hasInjury(item) || item.conditions?.length);
    if (hurt) return { kind, id: hurt.id };
  }
  if (recentPart && (layer === 'organs') === (recentPart.kind === 'organs') && getBodyRecords(state, recentPart.kind).some(item => item.id === recentPart.id)) return recentPart;
  return { kind: selectedKind, id: selectedId };
}
const PARTS = { regions: BODY_REGIONS, organs: BODY_ORGANS };
const TRACKER_PRESETS = BODY_TRACKER_PRESETS;
// Care conditions describe treatment rather than injury; "Mark healthy" keeps them.
const CARE = new Set(['bandaged', 'healing', 'treated']);
const CONDITION_GROUPS = [
  { label: 'Injuries', ids: BODY_CONDITIONS.map(item => item.id).filter(id => !CARE.has(id)) },
  { label: 'Care', ids: BODY_CONDITIONS.map(item => item.id).filter(id => CARE.has(id)) },
];
// Short tick labels for the severity scale; full labels are used everywhere else.
const SCALE_LABEL = { healthy: 'Healthy', light: 'Light', injured: 'Injured', severe: 'Severe', critical: 'Critical', lost: 'Lost' };
const ARMOR_SLOTS = [{ id: 'head', label: 'Head' }, { id: 'thorax', label: 'Thorax' }, { id: 'left_arm', label: 'Left arm / hand' }, { id: 'right_arm', label: 'Right arm / hand' }, { id: 'left_leg', label: 'Left leg / foot' }, { id: 'right_leg', label: 'Right leg / foot' }, { id: 'shield', label: 'Shield' }, { id: 'other', label: 'Other protective gear' }];
const slotLabel = slot => ARMOR_SLOTS.find(item => item.id === slot)?.label || String(slot).replaceAll('_', ' ').replace(/\b\p{Ll}/gu, letter => letter.toUpperCase());
const button = (text, action, attrs = '', cls = 'btn btn-sm') => `<button type="button" class="${esc(cls)}" data-action="body:${esc(action)}" ${attrs}>${text}</button>`;
const color = (value, fallback = '#B9CBE0') => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : fallback;
const format = value => Number(value).toLocaleString('en-US', { maximumFractionDigits: 1 });
const percent = (value, max) => Number(max) > 0 ? Math.max(0, Math.min(100, Number(value) * 100 / Number(max))) : 0;
const isPercentTracker = item => item?.id === 'mana' || item?.id === 'stamina';
const trackerSummary = item => isPercentTracker(item) ? `${format(percent(item.value, item.max))}%` : `${format(item.value)} / ${format(item.max)}${item.unit ? ` ${item.unit}` : ''}`;
const hasInjury = item => item.severity !== 'healthy' && item.severity !== UNASSESSED.id;
const areaLabel = (kind, id) => PARTS[kind]?.find(item => item.id === id)?.label || 'Body area';
const conditionLabel = id => BODY_CONDITIONS.find(item => item.id === id)?.label || id;
const areaRecords = state => ['regions', 'organs'].flatMap(kind => getBodyRecords(state, kind).map(item => ({ ...item, kind, label: areaLabel(kind, item.id) })));
const severityChip = severity => { const level = injuryLevel(severity); return `<span class="bs-sev-chip ${severity === 'lost' ? 'is-lost' : ''}" style="--injury-color:${color(level.color)}">${severity === 'lost' ? icon('close') : '<i aria-hidden="true"></i>'}${esc(level.label)}</span>`; };
const flags = item => item.conditions.map(id => `<span class="bs-condition-tag bs-condition-${esc(id)}">${conditionIcon(id)}${esc(conditionLabel(id))}</span>`).join('');

function trackerSymbol(item) {
  if (item.id === 'blood') return conditionIcon('bleeding');
  return icon(item.id === 'mana' ? 'spark' : item.id === 'stamina' ? 'bolt' : 'sliders');
}

function renderTrackers(state) {
  const list = getBodyRecords(state, 'trackers');
  return `<section class="bs-resources" aria-label="Body resources">
    <div class="bs-tracker-list">${list.map(item => `<button type="button" class="bs-resource" style="--resource-color:${color(item.color)}" data-action="body:tracker-edit" data-id="${esc(item.id)}" aria-label="Edit ${esc(item.label)} tracker, ${esc(trackerSummary(item))}">
      <span class="bs-resource-heading">${trackerSymbol(item)}<span class="bs-resource-name">${esc(item.label)}</span><span class="bs-resource-value ${isPercentTracker(item) ? 'is-percentage' : ''}">${esc(format(isPercentTracker(item) ? percent(item.value, item.max) : item.value))}<small>${isPercentTracker(item) ? '%' : esc(item.unit)}</small></span>${isPercentTracker(item) ? '' : `<span class="bs-resource-max">of ${esc(format(item.max))}${item.unit ? ` ${esc(item.unit)}` : ''}</span>`}<span class="bs-resource-edit" aria-hidden="true">${icon('pen')}<span>Edit</span></span></span>
      <span class="bs-resource-meter" aria-hidden="true"><i style="width:${percent(item.value, item.max)}%"></i></span>
    </button>`).join('') || '<p class="bs-empty-small">No trackers yet. Add the resources your story uses.</p>'}</div>
    <div class="bs-resource-actions">${button(icon('plus'), 'tracker-new', 'aria-label="Add a tracker" title="Add a tracker"', 'bs-small-action')}${button(`${icon('sliders')}<span>Customize</span>`, 'trackers', 'title="Customize resource trackers"', 'bs-text-action')}</div>
  </section>`;
}

function equipmentIcon(slot) {
  let path;
  const location = String(slot).replaceAll('_', ' ');
  const zone = equipmentZone(slot);
  if (zone === 'head') path = '<path d="M5 15V9a7 7 0 0 1 14 0v7l-5 4H8v-5H5Z"/><path d="M6 10h12M14 15h5M8 15h3v4"/>';
  else if (zone === 'lower') path = '<path d="M8 3h9v10l4 3v5H4v-5l4-3Z"/><path d="M8 7h9M8 11h9M5 17h14"/>';
  else if (/\b(?:arms?|forearms?|hands?|gauntlets?|gloves?|bracers?|braces?|wrists?|elbows?)\b/i.test(location)) path = '<path d="m7 3 10 0 2 10-3 8H8l-3-8Z"/><path d="M6 10h12M9 14v4m3-4v4m3-4v4M10 3v5m4-5v5"/>';
  else if (/shield/i.test(slot)) return icon('shield');
  else path = '<path d="M8 3 4 5l2 5-2 11h16l-2-11 2-5-4-2-4 4Z"/><path d="M8 12h8v6H8ZM8 3v5m8-5v5"/>';
  return `<svg class="icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

const EQUIPMENT_ZONES = [
  { id: 'head', label: 'Head', empty: 'No head protection' },
  { id: 'middle', label: 'Torso & arms', empty: 'No torso or arm protection' },
  { id: 'lower', label: 'Legs & feet', empty: 'No leg or foot protection' },
];
function equipmentZone(slot) {
  // The selected protection slot, not an item's name, determines placement.
  if (/head|helmet|face|neck/i.test(slot)) return 'head';
  if (/leg|foot|feet|boot|greave|shin|knee|thigh|ankle/i.test(slot)) return 'lower';
  return 'middle';
}
const integrityColor = value => value >= 60 ? '#B9C79C' : value >= 30 ? '#E2B66F' : '#EC7A82';
function equipmentCard(item) {
  const integrity = Math.round(percent(item.condition, item.max));
  return `<button type="button" class="bs-equipment" data-action="body:armor-edit" data-id="${esc(item.id)}" aria-label="Edit ${esc(item.name)}, ${esc(slotLabel(item.slot))}, integrity ${integrity}% (${esc(format(item.condition))} of ${esc(format(item.max))})" title="${esc(item.notes || item.name)}">
    <span class="bs-equipment-icon">${equipmentIcon(item.slot)}</span><span class="bs-equipment-copy"><span class="bs-equipment-top"><strong>${esc(item.name)}</strong><span class="bs-equipment-value">Integrity ${integrity}%</span></span><small>${esc(slotLabel(item.slot))}</small><span class="bs-equipment-meter" style="--integrity-color:${integrityColor(integrity)}" aria-hidden="true"><i style="width:${integrity}%"></i></span></span>
  </button>`;
}
function renderArmor(state) {
  const list = getBodyRecords(state, 'armor');
  return `<section class="bs-protection" aria-label="Protective gear by body area">
    <div class="bs-section-title"><h3>Protective gear</h3>${button(icon('plus'), 'armor-new', 'aria-label="Add protective gear" title="Add protective gear"', 'bs-small-action')}</div>
    <div class="bs-equipment-zones">${EQUIPMENT_ZONES.map(zone => {
      const items = list.filter(item => equipmentZone(item.slot) === zone.id);
      return `<section class="bs-equipment-zone bs-equipment-zone-${zone.id}" data-equipment-zone="${zone.id}" aria-label="${esc(zone.label)} protection"><h4>${esc(zone.label)}</h4><div class="bs-equipment-list">${items.map(equipmentCard).join('') || `<p class="bs-equipment-empty">${esc(zone.empty)}${state.nativeMode ? ' recorded' : ''}</p>`}</div></section>`;
    }).join('')}</div>
    <p class="bs-equipment-note">Ordinary clothing is not listed.</p>
  </section>`;
}

function selectedRecord(state) {
  const { kind, id } = selection(state);
  const list = getBodyRecords(state, kind);
  return list.find(item => item.id === id) || list[0];
}

function renderSelection(state) {
  const item = selectedRecord(state);
  if (!item) return '';
  const selectedKind = selection(state).kind;
  const level = injuryLevel(item.severity);
  return `<section class="bs-selection" aria-label="Selected body area" aria-live="polite" style="--injury-color:${item.severity === 'lost' ? '#C9D5DF' : color(level.color)}">
    <div class="bs-selection-title"><span class="bs-selection-mark ${item.severity === 'lost' ? 'is-lost' : ''}" aria-hidden="true">${item.severity === 'lost' ? icon('close') : icon(selectedKind === 'organs' ? 'heart' : 'user')}</span><div><span class="bs-eyebrow">Selected ${selectedKind === 'organs' ? 'organ' : 'area'}</span><h3>${esc(areaLabel(selectedKind, item.id))}</h3></div>${button(`${icon('pen')} Edit`, 'area-edit', `data-kind="${selectedKind}" data-id="${esc(item.id)}"`)}</div>
    <div class="bs-selection-status">${severityChip(item.severity)}${flags(item)}</div>
    <p class="bs-selection-note">${esc(item.note || (item.severity === UNASSESSED.id ? 'No assessment recorded for this area.' : item.severity === 'healthy' ? 'No injury recorded in this area.' : 'No description yet. Use Edit to add one.'))}</p>
    ${item.treatment ? `<p class="bs-treatment-note">${conditionIcon('treated')}<span>${esc(item.treatment)}</span></p>` : ''}
  </section>`;
}

function renderFindings(state) {
  const areas = areaRecords(state);
  const entries = areas.filter(item => hasInjury(item) || item.conditions.length || item.note || item.treatment);
  const emptyLabel = areas.every(item => item.severity === 'healthy') ? 'All parts healthy' : 'No condition notes';
  const chosen = selection(state);
  const row = item => {
    const current = item.kind === chosen.kind && item.id === chosen.id;
    return `<button type="button" class="bs-finding"${current ? ' aria-current="true"' : ''} data-action="body:select" data-kind="${item.kind}" data-id="${esc(item.id)}"><span class="bs-finding-bar ${item.severity === 'lost' ? 'is-lost' : ''}" style="--injury-color:${color(injuryLevel(item.severity).color)}" aria-hidden="true"></span><span class="bs-finding-body"><span class="bs-finding-head"><strong>${esc(item.label)}</strong>${severityChip(item.severity)}${item.conditions.length ? `<span class="bs-finding-symbols" aria-hidden="true">${item.conditions.map(id => `<span title="${esc(conditionLabel(id))}">${conditionIcon(id)}</span>`).join('')}</span><span class="bs-visually-hidden">Conditions: ${esc(item.conditions.map(conditionLabel).join(', '))}.</span>` : ''}</span>${item.note ? `<span class="bs-finding-note">${esc(item.note)}</span>` : ''}${item.treatment ? `<small class="bs-finding-treatment">${conditionIcon('treated')}${esc(item.treatment)}</small>` : ''}</span></button>`;
  };
  return `<section class="bs-findings" aria-label="Conditions by body part"><div class="bs-findings-heading"><h3>Conditions</h3><span>${entries.length ? `${entries.length} ${entries.length === 1 ? 'part' : 'parts'} recorded` : emptyLabel}</span></div>
    ${entries.length ? `<div class="bs-findings-grid">${entries.map(row).join('')}</div>` : `<div class="bs-healthy-message">${icon('check')}<p>No injuries or treatments recorded. Your body display stays available.</p></div>`}
  </section>`;
}

function renderKey(includeUnassessed) {
  const stops = INJURY_LEVELS.filter(level => level.id !== 'lost').map((level, index, all) => `${color(level.color)} ${Math.round((index + .5) * 100 / all.length)}%`).join(',');
  return `<section class="bs-key" aria-label="Map key"><div class="bs-section-title"><h3>Key</h3>${includeUnassessed ? `<span class="bs-scale-unassessed"><i aria-hidden="true"></i>${esc(UNASSESSED.label)}</span>` : ''}</div>
    <div class="bs-scale" role="img" aria-label="Severity scale, from ${esc(INJURY_LEVELS.map(level => level.label).join(' to '))}">
      <div class="bs-scale-bar" aria-hidden="true"><i class="bs-scale-gradient" style="background:linear-gradient(90deg,${stops})"></i><i class="bs-scale-lost"></i></div>
      <div class="bs-scale-labels" aria-hidden="true">${INJURY_LEVELS.map(level => `<span>${esc(SCALE_LABEL[level.id] || level.label)}</span>`).join('')}</div>
    </div>
    <ul class="bs-icon-key" aria-label="Condition icons">${BODY_CONDITIONS.map(item => `<li class="${CARE.has(item.id) ? 'is-care' : ''}">${conditionIcon(item.id)}${esc(item.label)}</li>`).join('')}</ul></section>`;
}

export function renderBodyHUD(state, { compact = false, idPrefix = 'body-main' } = {}) {
  if (!get(state, 'bodyState.enabled', true)) return '';
  recentPart = null;
  const areas = areaRecords(state);
  const affected = areas.filter(hasInjury).length;
  const unassessed = areas.filter(item => item.severity === UNASSESSED.id).length;
  const status = affected ? `${affected} ${affected === 1 ? 'area' : 'areas'} affected` : unassessed === areas.length ? 'Unassessed' : unassessed ? 'Partly assessed' : 'Healthy';
  const hint = layer === 'organs' ? 'Select an organ to inspect it.' : 'Select a part to inspect it, or switch to Organs to see the organs.';
  return `<section class="bs-hud ${compact ? 'bs-hud-compact' : ''}" aria-label="Body State HUD">
    <header class="bs-hud-header"><div><span class="bs-eyebrow">${icon('user')}Body state</span><h2>Your body, at a glance</h2></div><span class="bs-overall-status ${affected ? 'has-injuries' : unassessed ? '' : 'is-healthy'}">${icon(affected ? 'heart' : unassessed ? 'info' : 'check')}${status}</span></header>
    ${renderTrackers(state)}
    <div class="bs-hud-main">
      <div class="bs-body-column">
        <div class="bs-layer-controls"><div class="segmented" role="group" aria-label="Anatomy layer">${button('Bones', 'layer', `data-layer="bones" aria-pressed="${layer === 'bones'}"`, layer === 'bones' ? 'selected' : '')}${button('Organs', 'layer', `data-layer="organs" aria-pressed="${layer === 'organs'}"`, layer === 'organs' ? 'selected' : '')}</div><p class="bs-layer-hint">${hint}</p></div>
        <div class="bs-anatomy-stage">${renderBodyDiagram(state, { layer, selectedKind: selection(state).kind, selectedId: selection(state).id, idPrefix, compact })}</div>
      </div>
      <div class="bs-side-column">${renderSelection(state)}${renderArmor(state)}${renderKey(unassessed > 0)}</div>
    </div>
    ${renderFindings(state)}
  </section>`;
}

// The pop-up's Body State tab, laid out to be read at a glance: your armour and
// what you wear on the left; the body map in the middle with its status and
// colour key under it; the trackers as rings at the top right, over the injury
// history. Choosing a part or a layer stays in the pop-up; an edit opens the
// Body State page.
const LEVEL_RANK = Object.fromEntries(INJURY_LEVELS.map((level, index) => [level.id, index]));
const ranked = id => typeof id === 'string' && Object.hasOwn(LEVEL_RANK, id);
const shortLevel = id => SCALE_LABEL[id] || injuryLevel(id).label;
const injuryCount = state => areaRecords(state).filter(hasInjury).length;
export { injuryCount as bodyInjuryCount };

function trackerRing(item) {
  const share = percent(item.value, item.max), r = 30, round = 2 * Math.PI * r;
  const amount = isPercentTracker(item) ? '' : `${format(item.value)} / ${format(item.max)}${item.unit ? ` ${item.unit}` : ''}`;
  return `<button type="button" class="bs-ring${share <= 0 ? ' is-empty' : ''}" style="--resource-color:${color(item.color)}" data-action="body:tracker-edit" data-id="${esc(item.id)}" data-focus-key="ring:${esc(item.id)}" aria-label="${esc(`${item.label}: ${trackerSummary(item)}. Opens the Body State page to change it.`)}" title="${esc(`${item.label}: ${trackerSummary(item)}`)}">
    <span class="bs-ring-dial"><svg viewBox="0 0 72 72" aria-hidden="true"><circle class="bs-ring-track" cx="36" cy="36" r="${r}"/><circle class="bs-ring-fill" cx="36" cy="36" r="${r}" stroke-dasharray="${round.toFixed(2)}" stroke-dashoffset="${(round * (1 - share / 100)).toFixed(2)}" transform="rotate(-90 36 36)"/></svg><span class="bs-ring-value">${esc(format(Math.round(share)))}<small>%</small></span></span>
    <span class="bs-ring-name">${trackerSymbol(item)}<span>${esc(item.label)}</span></span>${amount ? `<small class="bs-ring-amount">${esc(amount)}</small>` : ''}
  </button>`;
}
const liveHead = (symbol, title, extra = '') => `<header class="bs-live-head"><h3>${icon(symbol)}<span>${esc(title)}</span></h3>${extra}</header>`;

function liveGear(state, player) {
  const list = getBodyRecords(state, 'armor');
  const zones = EQUIPMENT_ZONES.map(zone => {
    const items = list.filter(item => equipmentZone(item.slot) === zone.id);
    return `<section class="bs-live-zone" data-equipment-zone="${zone.id}" aria-label="${esc(zone.label)} protection"><h4>${esc(zone.label)}</h4>${items.length ? `<div class="bs-equipment-list">${items.map(equipmentCard).join('')}</div>` : '<p class="bs-live-none">None</p>'}</section>`;
  }).join('');
  const worn = [['Wearing', player?.outfit], ['In hands', player?.hands]].filter(([, value]) => typeof value === 'string' && value.trim());
  return `<section class="bs-live-card bs-live-gear" aria-label="Armour and gear">${liveHead('shield', 'Armour & gear', button(icon('plus'), 'armor-new', 'aria-label="Add protective gear on the Body State page" title="Add protective gear"', 'bs-small-action'))}
    <div class="bs-live-zones">${zones}</div>
    ${worn.length ? `<div class="bs-live-worn"><h4>Also on you</h4><dl>${worn.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value.trim())}</dd></div>`).join('')}</dl><small>From the World State. Clothing gives no protection here.</small></div>` : '<p class="bs-live-hint">Only gear that protects you is listed.</p>'}
  </section>`;
}

function liveBody(state, idPrefix) {
  const chosen = selection(state);
  const layers = `<div class="segmented bs-live-layers" role="group" aria-label="Anatomy layer">${['bones', 'organs'].map(id => button(id === 'bones' ? 'Bones' : 'Organs', 'layer', `data-layer="${id}" data-focus-key="layer:${id}" aria-pressed="${layer === id}"`, layer === id ? 'selected' : '')).join('')}</div>`;
  return `<section class="bs-live-card bs-live-body" aria-label="Your body">${liveHead('user', 'Body', layers)}
    <div class="bs-anatomy-stage">${renderBodyDiagram(state, { layer, selectedKind: chosen.kind, selectedId: chosen.id, idPrefix, compact: true })}</div>
    <p class="bs-live-hint">${layer === 'organs' ? 'Select an organ' : 'Select a part'} to see its state under the body.</p>
  </section>`;
}

function liveStatus(state, condition) {
  const areas = areaRecords(state);
  const hurt = areas.filter(hasInjury).length, unassessed = areas.filter(item => item.severity === UNASSESSED.id).length;
  const overall = hurt ? `${hurt} ${hurt === 1 ? 'part' : 'parts'} hurt` : unassessed === areas.length ? 'Not assessed yet' : unassessed ? 'Partly assessed' : 'Healthy';
  const item = selectedRecord(state), kind = selection(state).kind;
  const level = item ? injuryLevel(item.severity) : null;
  const picked = item ? `<div class="bs-live-picked" aria-live="polite" style="--injury-color:${item.severity === 'lost' ? '#C9D5DF' : color(level.color)}">
      <div class="bs-live-picked-top"><span class="bs-eyebrow">Selected ${kind === 'organs' ? 'organ' : 'part'}</span>${button(`${icon('pen')}<span>Edit</span>`, 'area-edit', `data-kind="${kind}" data-id="${esc(item.id)}" title="Edit on the Body State page"`, 'bs-text-action')}</div>
      <div class="bs-live-picked-name"><strong>${esc(areaLabel(kind, item.id))}</strong>${severityChip(item.severity)}${flags(item)}</div>
      ${item.note ? `<p>${esc(item.note)}</p>` : ''}${item.treatment ? `<p class="bs-treatment-note">${conditionIcon('treated')}<span>${esc(item.treatment)}</span></p>` : ''}
    </div>` : '';
  return `<section class="bs-live-card bs-live-status" aria-label="Body status">${liveHead('heart', 'Body status', `<span class="bs-overall-status ${hurt ? 'has-injuries' : unassessed ? '' : 'is-healthy'}">${esc(overall)}</span>`)}
    ${typeof condition === 'string' && condition.trim() ? `<p class="bs-live-condition"><span>Condition</span>${esc(condition.trim())}</p>` : ''}
    ${picked}
  </section>${renderKey(unassessed > 0)}`;
}

function liveRings(state) {
  const list = getBodyRecords(state, 'trackers');
  return `<section class="bs-live-card bs-live-rings" aria-label="Trackers">${liveHead('activity', 'Trackers', button(`${icon('sliders')}<span>Customize</span>`, 'trackers', 'title="Customize the trackers on the Body State page"', 'bs-text-action'))}
    ${list.length ? `<div class="bs-ring-list">${list.map(trackerRing).join('')}</div>` : '<p class="bs-live-none">No trackers. Add the resources your story uses on the Body State page.</p>'}
  </section>`;
}

// How a report changed a part's conditions: what began (new), what ended (in
// words: "Bleeding stopped"), and what stayed. A first report lists them plainly.
const CONDITION_ENDED = { bleeding: 'Bleeding stopped', fracture: 'Fracture mended', infection: 'Infection cleared', burn: 'Burn healed', bandaged: 'Bandages off', healing: 'Healing done', treated: 'Treatment over' };
const conditionTag = (id, kind = '') => `<span class="bs-condition-tag bs-condition-${esc(id)}${kind ? ` is-${kind}` : ''}">${conditionIcon(id)}<span>${esc(kind === 'ended' ? CONDITION_ENDED[id] || `${conditionLabel(id)} ended` : conditionLabel(id))}</span>${kind === 'new' ? '<em>new</em>' : ''}</span>`;
function conditionChanges(entry) {
  const was = entry.from === null ? null : entry.was;
  const tags = was === null ? entry.conditions.map(id => conditionTag(id))
    : [...entry.conditions.filter(id => !was.includes(id)).map(id => conditionTag(id, 'new')), ...was.filter(id => !entry.conditions.includes(id)).map(id => conditionTag(id, 'ended')), ...entry.conditions.filter(id => was.includes(id)).map(id => conditionTag(id, 'kept'))];
  return tags.length ? `<span class="bs-history-conditions">${tags.join('')}</span>` : '';
}
// With the level unchanged: better when care begins or an injury ends, worse when an injury begins.
function conditionTrend(entry) {
  const was = entry.was ?? [], now = entry.conditions;
  let score = 0;
  for (const id of now) if (!was.includes(id)) score += CARE.has(id) ? 1 : -1;
  for (const id of was) if (!now.includes(id) && !CARE.has(id)) score += 1;
  return Math.sign(score);
}

// The latest replies' reports are shown; earlier ones wait in a fold that stays as you leave it.
const HISTORY_SHOWN = 4;
function liveHistory(state, history, tracking, folds = {}) {
  const chosen = selection(state);
  const now = areaRecords(state).filter(item => hasInjury(item) || item.conditions.length);
  const select = (item, key) => `data-action="body:select" data-kind="${esc(item.kind)}" data-id="${esc(item.id)}" data-focus-key="${esc(key)}"${item.kind === chosen.kind && item.id === chosen.id ? ' aria-current="true"' : ''}`;
  const nowRows = now.map(item => `<button type="button" class="bs-live-now" ${select(item, `now:${item.kind}:${item.id}`)}><span class="bs-finding-bar ${item.severity === 'lost' ? 'is-lost' : ''}" style="--injury-color:${color(injuryLevel(item.severity).color)}" aria-hidden="true"></span><span class="bs-live-now-body"><span class="bs-live-now-head"><strong>${esc(item.label)}</strong>${severityChip(item.severity)}${flags(item)}</span>${item.note ? `<small>${esc(item.note)}</small>` : ''}</span></button>`).join('');
  const groups = [];
  for (const entry of [...history].reverse()) {
    const last = groups.at(-1);
    if (last && last.at === entry.at) last.list.push(entry); else groups.push({ at: entry.at, list: [entry] });
  }
  const trend = entry => {
    if (entry.from === null) return '';
    const level = ranked(entry.from) && ranked(entry.severity) ? Math.sign(LEVEL_RANK[entry.from] - LEVEL_RANK[entry.severity]) : 0;
    const care = level || conditionTrend(entry);
    return care > 0 ? ' is-better' : care < 0 ? ' is-worse' : '';
  };
  const moved = entry => entry.from !== null && entry.from !== entry.severity;
  const reportList = list => list.map(group => `<li class="bs-history-reply"><span class="bs-history-at">Message ${esc(group.at)}</span><ul>${group.list.map(entry => `<li><button type="button" class="bs-history-item${trend(entry)}" ${select(entry, `past:${entry.at}:${entry.kind}:${entry.id}`)}><span class="bs-history-head"><strong>${esc(entry.label)}</strong>${moved(entry) ? `<span class="bs-history-from">${esc(shortLevel(entry.from))}</span><span class="bs-history-arrow" aria-label="to">→</span>` : ''}${severityChip(entry.severity)}</span>${conditionChanges(entry)}${entry.note ? `<span class="bs-history-note">${esc(entry.note)}</span>` : ''}</button></li>`).join('')}</ul></li>`).join('');
  const earlier = groups.slice(HISTORY_SHOWN);
  const past = groups.length ? `<ol class="bs-history">${reportList(groups.slice(0, HISTORY_SHOWN))}</ol>${earlier.length ? `<details class="rp-drawer bs-history-earlier" data-rp-fold="body-earlier"${folds['body-earlier'] ? ' open' : ''}><summary data-focus-key="fold:body-earlier">${icon('hourglass')}<span class="rp-drawer-title">Earlier reports</span><span class="rp-drawer-count">${earlier.length} ${earlier.length === 1 ? 'reply' : 'replies'}</span>${icon('down')}</summary><div class="rp-drawer-body"><ol class="bs-history">${reportList(earlier)}</ol></div></details>` : ''}` : '';
  const reports = history.length;
  return `<section class="bs-live-card bs-live-history" aria-label="Injury history">${liveHead('hourglass', 'Injury history', reports ? `<span class="bs-live-count">${reports} ${reports === 1 ? 'report' : 'reports'}</span>` : '')}
    <h4 class="bs-live-sub">Now</h4>
    ${now.length ? `<div class="bs-live-now-list">${nowRows}</div>` : '<p class="bs-live-none">No injuries right now.</p>'}
    <h4 class="bs-live-sub">What the story reported</h4>
    ${past || `<p class="bs-live-none">${tracking === false ? 'The story is not keeping track of your body in this chat.' : 'Nothing yet. When a reply hurts or heals you, it is listed here, newest first.'}</p>`}
  </section>`;
}

// history: bodyHistory's entries for this chat. player: what the World State says
// you wear, hold and how you are ({ outfit, hands, condition }, parts that are
// switched off left out). tracking: false when the story does not track the body.
// folds: which folds are open, by id (body-earlier: the earlier reports).
// The pop-up starts each time from the part that matters (see selection), not the one picked last time.
export function resetBodySelection() { layer = 'bones'; selectedKind = 'regions'; selectedId = 'left_arm'; picked = false; recentPart = null; }

export function renderBodyLive(state, { idPrefix = 'rw-hud-body', history = [], player = null, tracking = true, folds = {} } = {}) {
  if (!get(state, 'bodyState.enabled', true)) return '';
  const known = (Array.isArray(history) ? history : []).filter(entry => entry && Object.hasOwn(PARTS, entry.kind) && PARTS[entry.kind].some(part => part.id === entry.id) && (ranked(entry.severity) || entry.severity === UNASSESSED.id) && Number.isSafeInteger(entry.at))
    .map(entry => ({ ...entry, label: areaLabel(entry.kind, entry.id), from: ranked(entry.from) || entry.from === UNASSESSED.id ? entry.from : null, conditions: (Array.isArray(entry.conditions) ? entry.conditions : []).filter(id => BODY_CONDITIONS.some(item => item.id === id)), was: (Array.isArray(entry.was) ? entry.was : []).filter(id => BODY_CONDITIONS.some(item => item.id === id)), note: typeof entry.note === 'string' ? entry.note : '' }));
  recentPart = known.length ? { kind: known.at(-1).kind, id: known.at(-1).id } : null;
  return `<div class="bs-live">
    <div class="bs-live-col is-gear">${liveGear(state, player)}</div>
    <div class="bs-live-col is-body">${liveBody(state, idPrefix)}${liveStatus(state, player?.condition)}</div>
    <div class="bs-live-col is-side">${liveRings(state)}${liveHistory(state, known, tracking, folds && typeof folds === 'object' ? folds : {})}</div>
  </div>`;
}

export function renderBodyState(state) {
  const enabled = get(state, 'bodyState.enabled', true);
  const last = state.nativeMode ? bodyView(state) : null;
  const trackingNote = state.nativeMode && enabled ? `<p class="bs-preview-note">${icon('info')}${!tracking(state) ? 'The story is not updating your body in this chat. Your records stay as they are, and only you change them.' : last?.lastUpdate ? `Tracking this chat: last change in reply ${esc(last.lastUpdate.at)}.` : 'Tracking this chat: no reply has changed your body yet. A reply reports a wound, a treatment or healing as the story shows it.'}</p>` : '';
  return `<div class="bs-workspace"><div class="bs-preferences">${toggle('bodyState.enabled', 'Body State', 'Show your body, resources, and protective gear in the World State window.', state, true)}${state.nativeMode && enabled ? toggle('bodyState.tracking', 'Let the story keep track', 'Each story reply receives your injuries and resources and reports what changed in a hidden block.', state, true) : ''}</div>${trackingNote}
    ${enabled && state.nativeMode ? renderBodyHUD(state) : enabled ? `<div class="bs-sample-controls"><span class="bs-sample-tag" title="Sample data for this preview">Sample</span><div class="bs-samples" role="group" aria-label="Load a sample">${['injured', 'recovering', 'healthy'].map(id => button(id[0].toUpperCase() + id.slice(1), 'scenario', `data-scenario="${id}"`, 'btn btn-sm btn-subtle')).join('')}</div></div>${renderBodyHUD(state)}<p class="bs-preview-note">${icon('info')}An editable roleplay sample. Live reply tracking will be connected in the extension.</p>` : `<section class="bs-disabled"><span>${icon('user')}</span><h2>Body State is turned off</h2><p>The body HUD is hidden from your replies. Your records are kept here for when you enable it again.</p></section>`}
  </div>`;
}

function nativeSelect(name, options, value) {
  return `<span class="select-wrap"><select name="${esc(name)}">${options.map(option => `<option value="${esc(option.id)}" ${value === option.id ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}</select>${icon('down')}</span>`;
}
function input(name, value, type = 'text', attrs = '') { return `<input name="${esc(name)}" type="${type}" value="${esc(value)}" ${attrs}>`; }
function textarea(name, value, placeholder = '') { return `<textarea name="${esc(name)}" rows="3" maxlength="1000" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`; }
const cancel = '<button type="button" class="btn" data-action="close-modal">Cancel</button>';
const areaTitle = (kind, id, severity) => `${areaLabel(kind, id)} · ${injuryLevel(severity).label}`;

function severityScale(levels, value) {
  return `<div class="field bs-severity-field"><span class="field-label">Injury level</span><div class="bs-severity-scale" role="group" aria-label="Injury level">${levels.map(level => `<button type="button" class="bs-severity-step ${level.id === value ? 'selected' : ''} ${level.id === 'lost' ? 'is-lost' : ''} ${level.id === UNASSESSED.id ? 'is-unassessed' : ''}" style="--injury-color:${level.id === 'lost' ? '#C9D5DF' : color(level.color)}" data-action="body:severity" data-severity="${esc(level.id)}" aria-pressed="${level.id === value}"><i aria-hidden="true">${level.id === 'lost' ? icon('close') : ''}</i><span>${esc(level.label)}</span></button>`).join('')}</div></div>`;
}
function conditionChoices(item) {
  return `<div class="bs-condition-editor"><span class="field-label">Conditions</span>${CONDITION_GROUPS.map(group => `<div class="bs-condition-group"><span class="bs-condition-group-label">${esc(group.label)}</span><div class="bs-condition-choices" role="group" aria-label="${esc(group.label)}">${group.ids.map(id => button(`<span class="bs-choice-tick" aria-hidden="true">${icon('check')}</span>${conditionIcon(id)}${esc(conditionLabel(id))}`, 'condition', `data-condition="${id}" data-was="${item.conditions.includes(id)}" aria-pressed="${item.conditions.includes(id)}"`, `bs-condition-choice ${CARE.has(id) ? 'is-care' : ''} ${item.conditions.includes(id) ? 'selected' : ''}`)).join('')}</div></div>`).join('')}</div>`;
}

function openAreaEditor(api, kind, id) {
  const item = getBodyRecords(api.state, kind).find(record => record.id === id);
  if (!item || !Object.hasOwn(PARTS, kind)) return;
  const levels = api.state.nativeMode || item.severity === UNASSESSED.id ? [UNASSESSED, ...INJURY_LEVELS] : INJURY_LEVELS;
  api.modal({
    title: areaTitle(kind, id, item.severity),
    body: `<div class="bs-editor" data-body-form="area" data-kind="${kind}" data-id="${esc(id)}" data-was="${esc(item.severity)}"><input name="severity" type="hidden" value="${esc(item.severity)}">${severityScale(levels, item.severity)}${conditionChoices(item)}${field('Injury note', textarea('note', item.note, 'e.g. Left lung punctured; bleeding from the forearm.'))}${field('Treatment or healing', textarea('treatment', item.treatment, 'e.g. Left forearm bandaged; right foot healed with healing magic.'))}</div>`,
    footer: `${button(`${icon('check')} Mark healthy`, 'area-healthy', `data-kind="${kind}" data-id="${esc(id)}" title="Sets the level to Healthy and clears injuries. Care tags and treatment notes stay."`, 'btn bs-modal-secondary')}${cancel}${button('Save body state', 'area-save', '', 'btn btn-primary')}`,
  });
}
// Keep the scale buttons and the dialog title in step with the stored draft value.
function setDraftSeverity(form, value) {
  const control = form.querySelector('[name="severity"]');
  if (!control) return;
  control.value = value;
  for (const node of form.querySelectorAll('[data-severity]')) { const on = node.dataset.severity === value; node.setAttribute('aria-pressed', String(on)); node.classList.toggle('selected', on); }
  const title = form.closest?.('dialog')?.querySelector?.('#modal-title');
  if (title && Object.hasOwn(PARTS, form.dataset.kind)) title.textContent = areaTitle(form.dataset.kind, form.dataset.id, value);
}

function openTrackerEditor(api, item = null) {
  const source = item || { id: '', label: '', value: 100, max: 100, unit: '', color: '#9CC5FF' };
  const asPercent = isPercentTracker(source);
  const amountFields = asPercent
    ? field('Remaining (%)', input('value', percent(source.value, source.max), 'number', 'min="0" max="100" step="any"'))
    : `${field('Current amount', input('value', source.value, 'number', 'min="0" step="any"'))}${field('Maximum amount', input('max', source.max, 'number', 'min="0.1" step="any"'))}${field('Unit', input('unit', source.unit, 'text', source.id === 'blood' ? 'readonly' : 'maxlength="16" placeholder="e.g. mL, points"'))}`;
  api.modal({ title: item ? `Edit ${item.label.toLowerCase()}` : 'Add a resource tracker', body: `<div class="bs-editor" data-body-form="tracker" data-id="${esc(source.id)}">${field('Tracker name', input('label', source.label, 'text', 'maxlength="60" placeholder="e.g. Focus, energy, hunger"'))}<div class="form-grid">${amountFields}${field('Color', input('color', color(source.color), 'color', 'class="bs-color-input"'))}</div></div>`, footer: `${item ? button('Remove tracker', 'tracker-remove', `data-id="${esc(item.id)}"`, 'btn btn-danger bs-modal-secondary') : ''}${cancel}${button('Save tracker', 'tracker-save', '', 'btn btn-primary')}` });
}

function openTrackers(api) {
  const list = getBodyRecords(api.state, 'trackers');
  const available = TRACKER_PRESETS.filter(preset => !list.some(item => item.id === preset.id));
  api.modal({ title: 'Customize resource trackers', body: `<p>Keep the resources that matter for your character. Values are edited manually in this preview.</p><div class="bs-manage-list">${list.map(item => `<div><span style="--resource-color:${color(item.color)}">${trackerSymbol(item)}<strong>${esc(item.label)}</strong><small>${esc(trackerSummary(item))}</small></span>${button('Edit', 'tracker-edit', `data-id="${esc(item.id)}"`)}${button(icon('close'), 'tracker-remove', `data-id="${esc(item.id)}" data-manage="true" aria-label="Remove ${esc(item.label)} tracker"`, 'bs-small-action')}</div>`).join('') || '<p class="bs-empty-small">No trackers selected.</p>'}</div>${available.length ? `<div class="bs-readd"><h3>Add a standard tracker</h3><div>${available.map(item => button(`${trackerSymbol(item)} ${esc(item.label)}`, 'tracker-add', `data-id="${item.id}"`)).join('')}</div></div>` : ''}`, footer: `${button(`${icon('plus')} Custom tracker`, 'tracker-new', '', 'btn bs-modal-secondary')}<button type="button" class="btn btn-primary" data-action="close-modal">Done</button>` });
}

function openArmorEditor(api, item = null) {
  const source = item || { id: '', name: '', slot: 'thorax', condition: 100, max: 100, notes: '' };
  const slots = [...ARMOR_SLOTS];
  if (!slots.some(slot => slot.id === source.slot)) slots.push({ id: source.slot, label: source.slot });
  api.modal({ title: item ? 'Edit protective gear' : 'Add protective gear', body: `<p>Record armor or gear that gives real protection. Ordinary clothing is not listed.</p><div class="bs-editor" data-body-form="armor" data-id="${esc(source.id)}">${field('Name', input('name', source.name, 'text', 'maxlength="100" placeholder="e.g. Reinforced helmet, enchanted shield"'))}${field('Protects', nativeSelect('slot', slots, source.slot))}<div class="form-grid">${field('Current integrity', input('condition', source.condition, 'number', 'min="0" step="any"'))}${field('Maximum integrity', input('max', source.max, 'number', 'min="0.1" step="any"'))}</div>${field('Notes', textarea('notes', source.notes, 'e.g. Cracked plate; protects against slashing.'))}</div>`, footer: `${item ? button('Remove gear', 'armor-remove', `data-id="${esc(item.id)}"`, 'btn btn-danger bs-modal-secondary') : ''}${cancel}${button('Save gear', 'armor-save', '', 'btn btn-primary')}` });
}

function formFor(el, type) { return el.closest('dialog')?.querySelector(`[data-body-form="${type}"]`); }
function read(form, name) { return (form.querySelector(`[name="${name}"]`)?.value || '').trim(); }
function uniqueId(prefix, list) { const base = `${prefix}_${Date.now().toString(36)}`; let id = base; for (let n = 1; list.some(item => item.id === id); n += 1) id = `${base}_${n}`; return id; }
function saveCollection(api, kind, list) {
  const value = normalizeBodyValue(list, `bodyState.${kind}`, { strict: true });
  absorb(api);
  api.state.values[`bodyState.${kind}`] = value;
  // The author chose these trackers: an empty list now stays empty.
  if (kind === 'trackers') api.state.values['bodyState.trackersSet'] = true;
}
function finish(api, message) { api.closeModal(); api.changed(); api.render(); api.toast(message); }

export function handleBodyAction(name, el, api) {
  if (!name.startsWith('body:')) return false;
  const action = name.slice(5);
  // The enable control lives in the shell. Stale body controls cannot edit a hidden HUD.
  if (!get(api.state, 'bodyState.enabled', true)) return true;
  if (action === 'layer') {
    layer = el.dataset.layer === 'organs' ? 'organs' : 'bones';
    selectedKind = layer === 'organs' ? 'organs' : 'regions';
    selectedId = layer === 'organs' ? 'heart' : 'left_arm';
    picked = false;
    api.render();
  } else if (action === 'select') {
    const kind = el.dataset.kind;
    if (!Object.hasOwn(PARTS, kind) || !getBodyRecords(api.state, kind).some(item => item.id === el.dataset.id)) return true;
    selectedKind = kind; selectedId = el.dataset.id; picked = true;
    if (kind === 'organs') layer = 'organs';
    else layer = 'bones';
    api.render();
  } else if (action === 'scenario') {
    if (api.state.nativeMode || !['injured', 'recovering', 'healthy'].includes(el.dataset.scenario)) return true;
    Object.assign(api.state.values, bodyScenario(el.dataset.scenario));
    api.changed(); api.render(); api.toast(`${el.dataset.scenario[0].toUpperCase() + el.dataset.scenario.slice(1)} body sample loaded.`);
  } else if (action === 'area-edit') {
    openAreaEditor(api, el.dataset.kind, el.dataset.id);
  } else if (action === 'severity') {
    const form = formFor(el, 'area'); if (!form) return true;
    if (![UNASSESSED, ...INJURY_LEVELS].some(level => level.id === el.dataset.severity)) return true;
    setDraftSeverity(form, el.dataset.severity);
  } else if (action === 'condition') {
    if (!BODY_CONDITIONS.some(item => item.id === el.dataset.condition)) return true;
    const active = el.getAttribute('aria-pressed') !== 'true';
    el.setAttribute('aria-pressed', String(active)); el.classList.toggle('selected', active);
  } else if (action === 'area-healthy') {
    const form = formFor(el, 'area'); if (!form) return true;
    setDraftSeverity(form, 'healthy');
    form.querySelector('[name="note"]').value = '';
    for (const node of form.querySelectorAll('[data-condition]')) { if (CARE.has(node.dataset.condition)) continue; node.setAttribute('aria-pressed', 'false'); node.classList.remove('selected'); }
    api.toast('Marked healthy in this draft. Care tags and treatment notes are kept; save to apply.');
  } else if (action === 'area-save') {
    const form = formFor(el, 'area'); if (!form) return true;
    const kind = form.dataset.kind, id = form.dataset.id;
    if (!Object.hasOwn(PARTS, kind)) return true;
    const list = getBodyRecords(api.state, kind);
    // What you left as it was keeps what a story reply wrote while this was open.
    const now = list.find(record => record.id === id), pressed = [...form.querySelectorAll('[data-condition][aria-pressed="true"]')].map(node => node.dataset.condition);
    const left = [...form.querySelectorAll('[data-condition]')].filter(node => node.dataset.was !== undefined && node.dataset.was === node.getAttribute('aria-pressed')).map(node => node.dataset.condition);
    const text = key => now && !touched(form, key) ? now[key] : read(form, key).slice(0, 1000);
    const item = { id, severity: now && form.dataset.was === read(form, 'severity') ? now.severity : read(form, 'severity'), conditions: now ? [...now.conditions.filter(condition => left.includes(condition)), ...pressed.filter(condition => !left.includes(condition))] : pressed, note: text('note'), treatment: text('treatment') };
    try { saveCollection(api, kind, list.map(record => record.id === id ? item : record)); } catch { api.toast('Choose a valid injury level and conditions.'); return true; }
    finish(api, api.state.nativeMode ? 'Body state updated.' : 'Body state saved in this preview.');
  } else if (action === 'trackers') openTrackers(api);
  else if (action === 'tracker-new') {
    if (getBodyRecords(api.state, 'trackers').length >= 12) { api.toast('This preview supports up to 12 resource trackers.'); return true; }
    openTrackerEditor(api);
  } else if (action === 'tracker-edit') {
    const item = getBodyRecords(api.state, 'trackers').find(record => record.id === el.dataset.id); if (item) openTrackerEditor(api, item);
  } else if (action === 'tracker-add') {
    const list = getBodyRecords(api.state, 'trackers'), item = TRACKER_PRESETS.find(record => record.id === el.dataset.id);
    if (!item || list.some(record => record.id === item.id) || list.length >= 12) return true;
    saveCollection(api, 'trackers', [...list, { ...item }]); api.changed(); api.render(); openTrackers(api);
  } else if (action === 'tracker-save') {
    const form = formFor(el, 'tracker'); if (!form) return true;
    const list = getBodyRecords(api.state, 'trackers'), id = form.dataset.id || uniqueId('resource', list);
    const previous = list.find(record => record.id === id), asPercent = isPercentTracker(previous);
    const amount = read(form, 'value') === '' ? NaN : Number(read(form, 'value'));
    if (asPercent && (!Number.isFinite(amount) || amount < 0 || amount > 100)) { api.toast('Enter a percentage between 0 and 100.'); return true; }
    // The story's own change to an amount you did not touch stays.
    const item = { id, label: read(form, 'label'), value: previous && !touched(form, 'value') ? previous.value : asPercent ? amount * previous.max / 100 : amount, max: asPercent ? previous.max : Number(read(form, 'max')), unit: asPercent ? previous.unit : read(form, 'unit'), color: read(form, 'color') };
    if (!item.label || !Number.isFinite(item.value) || !Number.isFinite(item.max) || item.max <= 0 || item.value < 0 || item.value > item.max) { api.toast('Enter a name and an amount between zero and a positive maximum.'); return true; }
    if (!/^#[0-9a-f]{6}$/i.test(item.color)) { api.toast('Choose a valid tracker color.'); return true; }
    try { saveCollection(api, 'trackers', form.dataset.id ? list.map(record => record.id === id ? item : record) : [...list, item]); } catch { api.toast('Check the tracker details and try again.'); return true; }
    finish(api, 'Resource tracker saved.');
  } else if (action === 'tracker-remove') {
    saveCollection(api, 'trackers', getBodyRecords(api.state, 'trackers').filter(item => item.id !== el.dataset.id));
    if (el.dataset.manage) { api.changed(); api.render(); openTrackers(api); }
    else finish(api, 'Resource tracker removed.');
  } else if (action === 'armor-new') {
    if (getBodyRecords(api.state, 'armor').length >= 24) { api.toast('This preview supports up to 24 pieces of protective gear.'); return true; }
    openArmorEditor(api);
  } else if (action === 'armor-edit') {
    const item = getBodyRecords(api.state, 'armor').find(record => record.id === el.dataset.id); if (item) openArmorEditor(api, item);
  } else if (action === 'armor-save') {
    const form = formFor(el, 'armor'); if (!form) return true;
    const list = getBodyRecords(api.state, 'armor'), id = form.dataset.id || uniqueId('armor', list), before = list.find(record => record.id === id);
    const item = { id, name: read(form, 'name'), slot: read(form, 'slot'), condition: before && !touched(form, 'condition') ? before.condition : read(form, 'condition') === '' ? NaN : Number(read(form, 'condition')), max: Number(read(form, 'max')), notes: before && !touched(form, 'notes') ? before.notes : read(form, 'notes').slice(0, 1000) };
    if (!item.name || !Number.isFinite(item.condition) || !Number.isFinite(item.max) || item.max <= 0 || item.condition < 0 || item.condition > item.max) { api.toast('Enter a name and valid integrity values.'); return true; }
    try { saveCollection(api, 'armor', form.dataset.id ? list.map(record => record.id === id ? item : record) : [...list, item]); } catch { api.toast('Check the gear details and try again.'); return true; }
    finish(api, 'Protective gear saved.');
  } else if (action === 'armor-remove') {
    saveCollection(api, 'armor', getBodyRecords(api.state, 'armor').filter(item => item.id !== el.dataset.id)); finish(api, 'Protective gear removed.');
  } else return false;
  return true;
}

export function handleBodyKeydown(event, api) {
  const target = event.target.closest?.('[data-action="body:select"][role="button"]');
  if (!target || !['Enter', ' '].includes(event.key)) return false;
  event.preventDefault(); handleBodyAction('body:select', target, api); return true;
}
