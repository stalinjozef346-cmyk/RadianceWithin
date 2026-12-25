import { card, esc, field, icon } from './ui.js';
import { alreadySo,
  RELATIONSHIP_BONDS, RELATIONSHIP_TONES, RELATIONSHIP_EVENT_KINDS, RELATIONSHIP_KNOWLEDGE, RELATIONSHIP_LIMITS,
  relationshipView, relationshipLabel, getRelationshipData, upsertRelationshipActor, changeKind, changeTitle,
  addRelationshipConnection, appendRelationshipEvent, addRelationshipExample, normalizeRelationshipData,
  relationshipExampleNeeds, relationshipExampleStatus, restoreRelationshipExample,
  hideRelationship, planRelationshipRemoval, hasHiddenRelationshipText, isBlankRelationshipText, isLove
} from './npc-relationship-model.js';
import { RELATIONS_ABSORBED_MAX, relationsHost, relationsProjection, relationsPrompt, relationsTakeIn, relationsTracking, removedTie, stepBegan, traitsIn, welcomeRelation, withoutRelation } from './relations-tracking.js';
import { storyPeople } from './story-people.js';
import { forget } from './last-reply.js';
import { daysBetween, pointOf } from './story-due.js';
import { familyOn } from './family-tracking.js';
import { compareNames } from './family-names.js';
import { isPlayerName } from './world-model.js';

// The two views: Story overview is out of character and holds everything; the
// other holds only what the player's character has learned. All markup,
// selections and counts use the view that is open.
let mode = 'overview', panel = 'connections', selected = '', epoch = 0, serial = 0, mapPerson = '';
const filters = { text: '', person: '', pair: '', kind: '', visibility: '' };
const clearFilters = () => { for (const key of Object.keys(filters)) filters[key] = ''; };
const drafts = new Map();
const cancel = '<button type="button" class="btn" data-action="close-modal">Cancel</button>';
const done = '<button type="button" class="btn btn-primary" data-action="close-modal">Done</button>';
const button = (text, action, attrs = '', cls = 'btn btn-sm') => `<button type="button" class="${esc(cls)}" data-action="relationship:${esc(action)}" ${attrs}>${text}</button>`;
const input = (name, value = '', max = 160, placeholder = '') => `<input name="${esc(name)}" value="${esc(value)}" maxlength="${max}" placeholder="${esc(placeholder)}">`;
const textarea = (name, value = '', max = 1200, placeholder = '') => `<textarea name="${esc(name)}" rows="3" maxlength="${Math.max(max, String(value).length)}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
const select = (name, entries, value) => `<span class="select-wrap"><select name="${esc(name)}">${entries.map(item => `<option value="${esc(item.id)}" ${String(value) === String(item.id) ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select>${icon('down')}</span>`;
const read = (form, name) => String(form?.querySelector(`[name="${name}"]`)?.value ?? '').trim();
const label = (entries, id) => entries.find(item => item.id === id)?.label || id || 'Not recorded';
const initials = name => name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toLocaleUpperCase();
const uid = prefix => `${prefix}_${Date.now().toString(36)}_${(++serial).toString(36)}`;
// The people the player's character has met, read once for everything drawn in one go.
let met = null;
export function peopleMet(state) {
  if (met?.state !== state) { met = { state, names: storyPeople(state, relationsHost(state).user) }; queueMicrotask(() => { met = null; }); }
  return met.names;
}
const storyOn = state => relationsProjection(state, peopleMet(state));
const projected = state => ({ values: { 'npcRelations.data': storyOn(state).data } });
const viewOf = (state, which = mode) => { const story = storyOn(state), view = relationshipView(projected(state), which); return { ...view, actors: view.actors.map(actor => ({ ...actor, knowledge: story.knowledge[actor.id] || 'unknown' })) }; };
const dataOf = state => getRelationshipData(projected(state));
// Your own change starts from what the story reported so far.
function commit(api, next) { Object.assign(api.state.values, relationsTakeIn(api.state, peopleMet(api.state)), { 'npcRelations.data': normalizeRelationshipData(next, { strict: true }) }); Object.assign(api.state.values, forget(api.state.values, 'npcRelations')); }
const fullSnapshot = api => JSON.stringify(dataOf(api.state));
const actorFor = (view, id) => view.actors.find(actor => actor.id === id);
const pairTitle = (view, connection) => `${actorFor(view, connection.aId)?.name || '?'} & ${actorFor(view, connection.bId)?.name || '?'}`;
const visibilityOptions = [{ id: 'offscreen', label: 'Your character does not know' }, { id: 'known', label: 'Your character knows' }];

const focusKey = (...parts) => `data-focus-key="${esc(['nr', ...parts].join(':'))}"`;
const selector = value => String(value).replace(/["\\]/g, '\\$&');
const fieldError = (message, name) => Object.assign(new TypeError(message), { field: name });
const loveIcon = state => state.bond === 'former_partners' ? 'link' : 'heart';
// Errors name the field: it is focused and marked invalid until it is edited.
function markInvalid(error) {
  const doc = globalThis.document, name = error?.field;
  if (!doc || !name) return;
  const control = doc.querySelector(`dialog[open] [data-relationship-form] [name="${selector(name)}"]`);
  if (!control) return;
  control.closest('details')?.setAttribute('open', '');
  control.setAttribute('aria-invalid', 'true');
  control.addEventListener('input', () => control.removeAttribute('aria-invalid'), { once: true });
  control.addEventListener('change', () => control.removeAttribute('aria-invalid'), { once: true });
  control.focus();
}
// Used when the control that had focus is gone after a removal or redraw.
function settleFocus(keys) {
  const doc = globalThis.document;
  if (!doc || !keys.length) return;
  const active = doc.activeElement;
  // The page itself is only a fallback, never a settled place for focus.
  if (active && active !== doc.body && active.id !== 'page-content' && active.isConnected) return;
  for (const key of keys) {
    const node = doc.querySelector(`#app [data-focus-key="${selector(key)}"]`) || doc.querySelector(`[data-focus-key="${selector(key)}"]`);
    if (node && !node.disabled && node.getClientRects().length) { node.focus(); return; }
  }
  doc.getElementById('page-content')?.focus({ preventScroll: true });
}

export function invalidateNPCRelationshipDialogState() { drafts.clear(); }
export function invalidateNPCRelationshipTransientState() {
  epoch++; invalidateNPCRelationshipDialogState(); mode = 'overview'; panel = 'connections'; selected = ''; mapPerson = ''; clearFilters();
}
function focusFirstField() {
  globalThis.document?.querySelector('dialog[open] [data-relationship-form] input:not([type=hidden]):not([readonly]), dialog[open] [data-relationship-form] select, dialog[open] [data-relationship-form] textarea')?.focus();
}
function requireOverview() {
  if (mode !== 'overview') throw new TypeError('Open Story overview to change something.');
}
function draftAttrs(api, type, target, extra = {}) {
  requireOverview(); drafts.clear(); const id = uid('nr_draft');
  drafts.set(id, { type, target, extra, epoch, snapshot: fullSnapshot(api) });
  return `data-relationship-form="${type}" data-draft="${id}"`;
}
function checkedDraft(api, element, type) {
  requireOverview();
  const form = element?.closest?.('dialog')?.querySelector(`[data-relationship-form="${type}"]`);
  const draft = drafts.get(form?.dataset?.draft);
  if (!form || !draft || draft.type !== type || draft.epoch !== epoch || draft.snapshot !== fullSnapshot(api)) throw new TypeError('These relationships changed while the editor was open. Open it again before saving.');
  return { form, draft };
}
function finish(api, message, focus = []) {
  drafts.clear(); api.closeModal(); api.changed(); api.render(); settleFocus(focus); if (message) api.toast(message);
}
function trackLimit(view) {
  return view.connections.length >= RELATIONSHIP_LIMITS.connections ? `All ${RELATIONSHIP_LIMITS.connections} places for couples are in use` : '';
}
function exampleButton(state, cls = 'nr-text-button', key = 'example') {
  if (mode !== 'overview' || state.nativeMode) return '';
  const data = dataOf(state), status = relationshipExampleStatus(data);
  if (status === 'complete') return '';
  const needs = relationshipExampleNeeds(data), text = icon('play') + (status === 'partial' ? ' Restore example' : ' Preview example');
  if (needs.fits) return button(text, 'example', focusKey(key), cls);
  const why = `The example needs ${needs.actors} free ${needs.actors === 1 ? 'place' : 'places'} for people and ${needs.connections} for couples.`;
  return `<span class="nr-limit-note">No room for the example</span>${button(text, 'example', `${focusKey(key)} disabled title="${esc(why)}"`, cls)}`;
}
function toolbarActions(view) {
  if (mode !== 'overview') return '';
  const full = trackLimit(view);
  return `${full ? `<span class="nr-limit-note">${esc(full)}</span>` : ''}${button(icon('plus') + ' Add a couple', 'new', `${focusKey('track')} ${full ? 'disabled' : ''}`, 'btn btn-primary')}`;
}
function avatar(actor, cls = '') {
  return `<span class="nr-avatar ${esc(cls)}" aria-hidden="true">${esc(initials(actor.name) || '?')}</span>`;
}
function bondBadge(state) {
  return `<span class="nr-bond">${icon(loveIcon(state))}${esc(relationshipLabel(state))}</span>`;
}
function toneBadge(state) {
  return `<span class="nr-tone is-${esc(state.tone)}">${esc(label(RELATIONSHIP_TONES, state.tone))}</span>`;
}
function originBadge(connection) {
  return `<span class="nr-origin">${icon(connection.origin === 'example' ? 'play' : connection.origin === 'manual' ? 'pen' : 'book')}${connection.origin === 'example' ? 'Example' : connection.origin === 'manual' ? 'Written by you' : 'From the story'}</span>`;
}
function disclosureTag(event) {
  return `<span class="nr-disclosure ${event.visibility === 'offscreen' ? 'is-offscreen' : ''}">${icon(event.visibility === 'offscreen' ? 'moon' : 'eye')}${event.visibility === 'offscreen' ? 'Your character does not know' : event.kind === 'discovery' ? 'Found out' : 'Your character knows'}</span>`;
}
function emptyView(view, state) {
  const known = mode === 'known', told = relationsTracking(state.values);
  return `<section class="nr-empty"><span class="nr-empty-icon">${icon(known ? 'eye' : 'users')}</span><span class="nr-eyebrow">${known ? 'Only what has reached your character' : 'Lives beyond the current scene'}</span><h3>${known ? 'Nothing learned yet' : 'No love interests yet'}</h3><p>${known ? 'A love interest or couple appears here once your character sees it or hears of it.' : told && state.nativeMode ? 'As the story goes on, people who keep coming back fall in love, date, marry, quarrel and break up, also while your character is elsewhere. It all appears here. You can also add a couple yourself.' : 'Add two people and where they stand: a love interest, dating, married.'}</p><div class="nr-empty-actions">${known ? button('Open Story overview', 'mode', 'data-mode="overview"', 'btn nr-soft-button') : `${exampleButton(state, 'btn', 'empty-example')}${button(icon('plus') + ' Add a couple', 'new', focusKey('empty-track'), 'btn btn-primary')}`}</div></section>`;
}
function graphOrder(view) {
  const result = [], seen = new Set();
  const visit = id => { if (seen.has(id)) return; seen.add(id); const actor = actorFor(view, id); if (actor) result.push(actor); };
  for (const connection of view.connections) { visit(connection.aId); visit(connection.bId); }
  return result;
}
// Up to four people sit on a circle; one person being shown sits on the left
// with everyone they know in a column on the right; larger casts use two
// columns with outer lanes, where 40 labelled links still never overlap.
const CIRCLE_MAX = 4;
function circleLayout(actors) {
  const n = actors.length, flat = n <= 2, rx = flat ? 150 : 205, ry = flat ? 0 : n === 3 ? 130 : 165;
  const cy = Math.max(ry + 78, 110), positions = new Map();
  actors.forEach((actor, index) => {
    const angle = flat ? (index ? 0 : Math.PI) : -Math.PI / 2 + (2 * Math.PI * index) / n;
    positions.set(actor.id, { x: 300 + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) });
  });
  return { positions, height: cy + ry + 78 };
}
function starLayout(actors, centre) {
  const others = actors.filter(actor => actor.id !== centre), positions = new Map();
  others.forEach((actor, index) => positions.set(actor.id, { x: 490, y: 78 + index * 125 }));
  positions.set(centre, { x: 110, y: 78 + (Math.max(others.length, 1) - 1) * 62.5 });
  return { positions, height: Math.max(others.length, 1) * 125 + 30 };
}
function columnLayout(actors) {
  return { positions: new Map(actors.map((actor, index) => [actor.id, { x: index % 2 ? 435 : 165, y: 78 + Math.floor(index / 2) * 145 }])), height: Math.ceil(actors.length / 2) * 145 + 30 };
}
// Boxes in map units across (sized for the narrowest map) and pixels down.
const overlaps = (p, q) => Math.abs(p.x - q.x) < (p.w + q.w) / 2 && Math.abs(p.y - q.y) < (p.h + q.h) / 2;
const LABEL_STEPS = [.5, .42, .58, .34, .66, .26, .74], LABEL_SHIFTS = [0, -22, 22, -44, 44];
// Distance from a point to a line segment, and whether a segment passes under a box.
function segmentDistance(c, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + dx * t - c.x, a.y + dy * t - c.y);
}
function crosses(box, a, b) {
  for (let k = 0; k <= 60; k++) {
    const x = a.x + (b.x - a.x) * k / 60, y = a.y + (b.y - a.y) * k / 60;
    if (Math.abs(x - box.x) <= box.w / 2 && Math.abs(y - box.y) <= box.h / 2) return true;
  }
  return false;
}
// Put each circle label centred on its own line, clear of every card, earlier
// label and every other line, so no label can be read as another pair's.
// Returns false when some label cannot be placed that way.
function placeCircleLabels(positions, labels) {
  const cards = [...positions.values()].map(p => ({ x: p.x, y: p.y, w: 150, h: 112 })), placed = [];
  for (const item of labels) {
    let found = null;
    for (const t of LABEL_STEPS) {
      for (const shift of LABEL_SHIFTS) {
        const box = { x: item.a.x + (item.b.x - item.a.x) * t, y: item.a.y + (item.b.y - item.a.y) * t + shift, w: 146, h: 34 };
        if (segmentDistance(box, item.a, item.b) > 2) continue;
        if (labels.some(other => other !== item && crosses(box, other.a, other.b))) continue;
        if (![...cards, ...placed].some(other => overlaps(box, other))) { found = box; break; }
      }
      if (found) break;
    }
    if (!found) return false;
    item.x = found.x; item.y = found.y; placed.push(found);
  }
  return true;
}
function mapEdges(view, positions, layout) {
  return view.connections.map(connection => {
    const a = positions.get(connection.aId), b = positions.get(connection.bId);
    let path, lane = 'center', x, y = (a.y + b.y) / 2;
    if (layout === 'circle') { path = `M${a.x} ${a.y}L${b.x} ${b.y}`; x = (a.x + b.x) / 2; }
    else if (layout === 'star') {
      // Centre to centre: the cards cover the ends, and the label sits on the midpoint.
      path = `M${a.x} ${a.y}L${b.x} ${b.y}`; x = (a.x + b.x) / 2;
    } else if (a.x === b.x) {
      // Same column: leave from the outer side and bow around the cards in between.
      const side = a.x < 300 ? -1 : 1, edge = a.x + side * 60, bow = side < 0 ? 22 : 578;
      path = `M${edge} ${a.y}C${bow} ${a.y},${bow} ${b.y},${edge} ${b.y}`;
      lane = side < 0 ? 'left' : 'right'; x = edge * .25 + bow * .75;
    } else {
      // Across the columns: an S-curve through the open middle lane.
      const left = a.x < b.x ? a : b, right = left === a ? b : a;
      path = `M${left.x + 60} ${left.y}C300 ${left.y},300 ${right.y},${right.x - 60} ${right.y}`; x = 300;
    }
    return { connection, lane, x, y, a, b, path };
  });
}
function renderMap(view, current) {
  const actors = graphOrder(view);
  const centre = mapPerson && actors.some(actor => actor.id === mapPerson) ? mapPerson : '';
  let layout = centre ? 'star' : actors.length <= CIRCLE_MAX ? 'circle' : 'columns';
  let { positions, height: base } = layout === 'star' ? starLayout(actors, centre) : layout === 'circle' ? circleLayout(actors) : columnLayout(actors);
  let labels = mapEdges(view, positions, layout);
  if (layout === 'circle' && !placeCircleLabels(positions, labels)) {
    layout = 'columns'; ({ positions, height: base } = columnLayout(actors)); labels = mapEdges(view, positions, layout);
  }
  const edges = labels.map(({ connection, path }) => `<path d="${path}" data-a="${esc(connection.aId)}" data-b="${esc(connection.bId)}" class="nr-map-line ${current?.id === connection.id ? 'is-selected' : ''} is-${esc(connection.current.tone)}"/>`).join('');
  if (layout === 'columns') {
    // Labels sharing a lane never overlap: later ones move down the lane.
    for (const laneName of ['left', 'center', 'right']) {
      let last = -Infinity;
      for (const item of labels.filter(entry => entry.lane === laneName).sort((p, q) => p.y - q.y)) { item.y = Math.max(item.y, last + (laneName === 'center' ? 44 : 40)); last = item.y; }
    }
  }
  const height = Math.max(210, base, ...labels.map(item => item.y + 34));
  const place = item => item.lane === 'left' ? `left:max(46px,${item.x / 6}%)` : item.lane === 'right' ? `left:min(calc(100% - 46px),${item.x / 6}%)` : `left:${item.x / 6}%`;
  const bondLabels = labels.map(item => {
    const { connection } = item, pair = pairTitle(view, connection), bond = relationshipLabel(connection.current), tone = label(RELATIONSHIP_TONES, connection.current.tone);
    return button(icon(loveIcon(connection.current)) + `<span>${esc(bond)}</span>`, 'select', `data-id="${esc(connection.id)}" data-a="${esc(connection.aId)}" data-b="${esc(connection.bId)}" ${focusKey('map', connection.id)} style="${place(item)};top:${item.y}px" aria-pressed="${current?.id === connection.id}" aria-label="${esc(pair)}: ${esc(bond)}, ${esc(tone)}" title="${esc(pair)} · ${esc(bond)} · ${esc(tone)}"`, `nr-map-bond is-${item.lane} ${current?.id === connection.id ? 'is-selected' : ''}`);
  }).join('');
  const shown = mapPerson ? actorFor(view, mapPerson) : null;
  const choices = graphOrder({ ...view, connections: view.allConnections || view.connections });
  const showSelect = `<label class="nr-map-show"><span>Show</span><span class="select-wrap"><select name="nrMapPerson" aria-label="Show connections for"><option value="">Everyone</option>${choices.map(actor => `<option value="${esc(actor.id)}" ${actor.id === mapPerson ? 'selected' : ''}>${esc(actor.name)}</option>`).join('')}</select>${icon('down')}</span></label>`;
  return `<section class="nr-map-panel"><header><div><h3>${icon('link')}Connection map</h3><p>${shown ? `Showing ${esc(shown.name)}’s love life. ` : ''}Choose a couple to follow their story. Point at a person to light up who they are linked to; arrow keys move between people.</p></div><div class="nr-map-tools">${choices.length > 2 ? showSelect : ''}<span>${actors.length} ${actors.length === 1 ? 'person' : 'people'}</span></div></header><div class="nr-map-scroll"><div class="nr-map-canvas is-${layout}" style="height:${height}px"><svg class="nr-map-edges" viewBox="0 0 600 ${height}" preserveAspectRatio="none" aria-hidden="true">${edges}</svg>${actors.map(actor => { const p = positions.get(actor.id), involved = current && [current.aId, current.bId].includes(actor.id); return button(`${avatar(actor)}<strong>${esc(actor.name)}</strong><span>${esc(actor.role)}</span>`, 'actor-details', `data-id="${esc(actor.id)}" ${focusKey('person', actor.id)} style="left:${p.x / 6}%;top:${p.y}px" aria-label="View ${esc(actor.name)}" title="${esc(actor.name)} · ${esc(actor.role)}"`, `nr-map-person ${involved ? 'is-involved' : ''} ${actor.id === centre ? 'is-centre' : ''}`); }).join('')}${bondLabels}</div></div><div class="nr-map-legend"><span><i></i>Connection</span><span><i class="is-conflict"></i>Strained or in conflict</span><span>${icon('user')}Recurring cast only</span>${shown ? button('Show everyone', 'map-person', `data-id="" ${focusKey('map-everyone')}`, 'nr-text-button') : ''}</div></section>`;
}
// Story overview only: how your character's view differs from the truth.
function belief(connection, known) {
  if (!known) return { state: 'hidden', text: 'Not known to your character' };
  if (known.current.bond !== connection.current.bond || known.current.tone !== connection.current.tone || undisclosedChange(connection)) return { state: 'stale', text: `Your character believes: ${relationshipLabel(known.current)} · ${label(RELATIONSHIP_TONES, known.current.tone)}` };
  return { state: 'same', text: 'Your character’s view matches' };
}
function connectionList(view, current, knownById = null) {
  return `<section class="nr-connection-list" aria-label="All tracked connections">${view.connections.map(connection => {
    const a = actorFor(view, connection.aId), b = actorFor(view, connection.bId), seen = knownById ? belief(connection, knownById.get(connection.id)) : null;
    const tag = seen && seen.state !== 'same' ? `<span class="nr-belief-tag is-${seen.state}">${icon(seen.state === 'hidden' ? 'moon' : 'eye')}${seen.state === 'hidden' ? 'Not known to your character' : 'Your character’s view is out of date'}</span>` : '';
    return button(`<span class="nr-pair-avatars">${avatar(a)}${avatar(b)}</span><span class="nr-connection-copy"><strong>${esc(pairTitle(view, connection))}</strong><span>${esc(relationshipLabel(connection.current))} <span aria-hidden="true">·</span> ${esc(label(RELATIONSHIP_TONES, connection.current.tone))}</span>${tag}</span>${icon('book')}`, 'select', `data-id="${esc(connection.id)}" ${focusKey('row', connection.id)} aria-pressed="${current?.id === connection.id}"`, `nr-connection-row ${current?.id === connection.id ? 'is-selected' : ''}`);
  }).join('')}</section>`;
}
function beliefPanel(connection, known) {
  const seen = belief(connection, known);
  if (seen.state === 'same') return `<p class="nr-belief is-same">${icon('eye')}Your character’s view matches this.</p>`;
  if (seen.state === 'hidden') return `<div class="nr-belief is-hidden"><span class="nr-eyebrow">${icon('moon')}Known to your character</span><p>Your character does not know about this yet.</p></div>`;
  return `<div class="nr-belief is-stale"><span class="nr-eyebrow">${icon('eye')}Your character believes</span><div class="nr-current-badges">${bondBadge(known.current)}${toneBadge(known.current)}</div><p>${esc(known.current.summary)}</p>${known.current.storyTime ? `<small>As of ${esc(known.current.storyTime)}</small>` : ''}</div>`;
}
const journalFull = connection => connection.history.length >= RELATIONSHIP_LIMITS.events;
// The newest world moment, when the character does not know it.
function unseenMoment(connection, known) {
  const seen = belief(connection, known);
  if (seen.state === 'same') return null;
  return connection.history.findLast(event => event.kind !== 'discovery')?.sequence ?? 0;
}
// How they got here: one mark for every step they took, with its day.
function stepsPath(connection) {
  const known = mode === 'known', step = moment => relationshipLabel(moment.state);
  let moments = [...(connection.start ? [connection.start] : []), ...connection.history.filter(event => known || event.kind !== 'discovery')];
  // An older step your character heard of late comes before where the two stand now.
  const now = moments.findLastIndex(moment => step(moment) === relationshipLabel(connection.current)), late = now < 0 ? [] : moments.slice(now + 1);
  if (late.length) { let from = now; while (from > 0 && step(moments[from - 1]) === step(moments[now])) from--; moments = [...moments.slice(0, from), ...late, ...moments.slice(from, now + 1)]; }
  const steps = moments.filter((moment, n) => !n || step(moment) !== step(moments[n - 1]));
  if (steps.length < 2) return '';
  const shown = steps.slice(-6), first = steps.length - shown.length;
  return `<ol class="nr-path" aria-label="How they got here">${first ? `<li class="is-earlier"><span>${first} earlier</span></li>` : ''}${shown.map((moment, n) => `<li ${n === shown.length - 1 ? 'aria-current="step"' : ''}><strong>${esc(relationshipLabel(moment.state))}</strong><small>${known && moment.kind === 'discovery' ? 'Heard of it: ' : ''}${esc(moment.storyTime)}</small></li>`).join('')}</ol>`;
}
function currentDetail(view, connection, knownById = null) {
  if (!connection) return '';
  const current = connection.current, a = actorFor(view, connection.aId), b = actorFor(view, connection.bId), overview = mode === 'overview';
  const full = journalFull(connection), attrs = key => `data-id="${esc(connection.id)}" ${focusKey(key, connection.id)}`, unseen = knownById ? unseenMoment(connection, knownById.get(connection.id)) : null;
  const latest = connection.history.at(-1), changes = connection.history.length;
  const turns = [connection.start, ...connection.history.filter(item => item.kind !== 'discovery')].filter(Boolean);
  // "Since" dates the step they are at; a quarrel or a kind word on the way is only the last change.
  const when = !overview ? 'As of' : turns.length < 2 ? alreadySo(connection.origin, current) ? 'First told' : 'Since' : turns.at(-2).state.bond === current.bond ? 'Last change' : 'Since';
  const facts = [[when, current.storyTime], ['Source', current.source], ['Behind it', connection.note]].filter(([, text]) => text);
  return `<aside class="nr-detail"><header><span class="nr-eyebrow">${overview ? 'How they stand today' : 'What your character knows'}</span>${originBadge(connection)}</header><div class="nr-detail-pair"><div>${avatar(a, 'is-large')}<strong>${esc(a.name)}</strong></div><span>${icon('link')}</span><div>${avatar(b, 'is-large')}<strong>${esc(b.name)}</strong></div></div><div class="nr-current-badges">${bondBadge(current)}${toneBadge(current)}</div><p class="nr-current-summary">${esc(current.summary)}</p>${knownById ? beliefPanel(connection, knownById.get(connection.id)) : ''}${knownById ? `<div class="nr-find-out">${unseen === null ? '' : button(icon('eye') + ' Your character finds out', 'reveal', `data-connection="${esc(connection.id)}" data-sequence="${unseen}" ${focusKey('find-out', connection.id)} ${full ? 'disabled title="This journal is full"' : ''}`, 'nr-text-button')}${knownById.has(connection.id) ? button(icon('moon') + ' Your character does not know after all', 'hide', `data-connection="${esc(connection.id)}" ${focusKey('hide', connection.id)}`, 'nr-text-button') : ''}</div>` : ''}${stepsPath(connection)}${facts.length ? `<dl class="nr-current-meta">${facts.map(([name, text]) => `<div><dt>${name}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>` : ''}<div class="nr-detail-footer">${changes ? button(icon('book') + ` ${changes} ${changes === 1 ? 'change' : 'changes'}`, 'history', attrs('history'), 'nr-text-button') : ''}${overview ? `${full ? '<span class="nr-limit-note">This journal is full</span>' : ''}${button(icon('plus') + ' Record a change', 'event-new', `${attrs('event-new')} ${full ? 'disabled' : ''}`)}` : ''}</div>${overview ? `<div class="nr-detail-remove">${button(icon('pen') + ' Correct', 'connection-edit', attrs('detail-edit'), 'nr-text-button')}${button(icon('trash') + ' Remove', 'connection-remove', attrs('detail-remove'), 'nr-text-button nr-danger')}</div>` : ''}${latest && changes ? `<div class="nr-latest"><span>Last change</span><strong>${esc(latest.title)}</strong><p>${esc(latest.summary)}</p>${disclosureTag(latest)}</div>` : ''}</aside>`;
}
// Journal filters live for this page visit only and never include hidden records.
const filterActive = () => Object.values(filters).some(Boolean);
const matchesText = (parts, text) => !text || parts.join(' ').toLocaleLowerCase().includes(text.toLocaleLowerCase());
function entryMatches(view, connection, event, f) {
  return (!f.pair || connection.id === f.pair) && (!f.person || [connection.aId, connection.bId].includes(f.person))
    && (!f.kind || event.kind === f.kind) && (!f.visibility || event.visibility === f.visibility)
    && matchesText([event.title, event.summary, event.state.summary, event.storyTime, event.source, pairTitle(view, connection)], f.text);
}
function startMatches(view, connection, f) {
  const start = connection.start;
  return !!start && !f.kind && (!f.pair || connection.id === f.pair) && (!f.person || [connection.aId, connection.bId].includes(f.person))
    && (!f.visibility || start.visibility === f.visibility) && matchesText(['How it began', start.state.summary, start.storyTime, start.source, pairTitle(view, connection)], f.text);
}
const revealed = (connection, sequence) => connection.history.some(event => event.kind === 'discovery' && event.asOf === sequence);
// True when the world moved on after the newest moment your character knows,
// even if the bond and tone happen to be unchanged.
function undisclosedChange(connection) {
  const knownAt = Math.max(0, ...connection.history.filter(event => event.visibility === 'known').map(event => event.kind === 'discovery' ? event.asOf : event.sequence));
  return connection.history.some(event => event.kind !== 'discovery' && event.visibility === 'offscreen' && event.sequence > knownAt);
}
function revealControl(connection, sequence, visibility) {
  if (mode !== 'overview') return '';
  if (visibility === 'known') return button(icon('moon') + ' They do not know this after all', 'hide', `data-connection="${esc(connection.id)}" data-sequence="${sequence}" ${focusKey('hide', connection.id, sequence)}`, 'nr-text-button nr-reveal');
  if (revealed(connection, sequence)) return `<span class="nr-revealed">${icon('eye')}Your character found out</span>`;
  return button(icon('eye') + ' Your character finds out', 'reveal', `data-connection="${esc(connection.id)}" data-sequence="${sequence}" ${focusKey('reveal', connection.id, sequence)} ${journalFull(connection) ? 'disabled title="This journal is full"' : ''}`, 'nr-text-button nr-reveal');
}
const sourceLine = source => source ? `${icon('book')}<span>${esc(source)}</span>` : '';
function startArticle(connection) {
  const start = connection.start;
  return `<article class="nr-event is-start"><span class="nr-event-mark">${icon('flag')}</span><div class="nr-event-card"><header><span>${esc(start.storyTime)}</span>${disclosureTag({ visibility: start.visibility, kind: 'start' })}</header><h3>How it began</h3><div class="nr-event-outcome">${bondBadge(start.state)}${toneBadge(start.state)}</div><p class="nr-event-state">${esc(start.state.summary)}</p><footer>${sourceLine(start.source)}${revealControl(connection, 0, start.visibility)}</footer></div></article>`;
}
function eventArticle(connection, event) {
  const said = event.state.summary !== event.summary && event.kind !== 'discovery' ? `<p class="nr-event-state">${esc(event.state.summary)}</p>` : '';
  return `<article class="nr-event"><span class="nr-event-mark">${icon(event.kind === 'conflict' ? 'bolt' : event.kind === 'discovery' ? 'eye' : event.kind === 'repair' ? 'heart' : 'link')}</span><div class="nr-event-card"><header><span>${esc(event.storyTime)}</span>${disclosureTag(event)}</header><h3>${esc(event.title)}</h3><p>${esc(event.summary)}</p><div class="nr-event-outcome">${bondBadge(event.state)}${toneBadge(event.state)}</div>${said}${event.why ? `<p class="nr-event-why">${icon('compass')}<span>${esc(event.why)}</span></p>` : ''}<footer>${sourceLine(event.source)}${mode === 'overview' ? `${event.kind !== 'discovery' ? revealControl(connection, event.sequence, event.visibility) : ''}${button(icon('trash') + ' Remove', 'event-remove', `data-id="${esc(event.id)}" data-connection="${esc(connection.id)}" ${focusKey('entry', connection.id, event.id)}`, 'nr-text-button nr-danger nr-event-remove')}` : ''}</footer></div></article>`;
}
function historyItems(view, connection, f = null) {
  const active = f && Object.values(f).some(Boolean);
  const showStart = connection.start && (!active || startMatches(view, connection, f));
  const entries = connection.history.filter(event => !active || entryMatches(view, connection, event, f));
  if (!entries.length && !showStart) return `<div class="nr-journal-empty">${icon('book')}<h3>Nothing has changed yet</h3><p>${mode === 'overview' ? 'Changes appear here with their story time and the reason behind them.' : 'Changes your character learns about appear here.'}</p></div>`;
  // Sequence is local to a pair, so never claim a cross-pair global chronology.
  return `<div class="nr-timeline">${entries.toReversed().map(event => eventArticle(connection, event)).join('')}${showStart ? startArticle(connection) : ''}</div>`;
}
function journalFilters(view) {
  const select = (name, value, first, entries) => `<span class="select-wrap"><select name="${name}" aria-label="${esc(first)}"><option value="">${esc(first)}</option>${entries.map(item => `<option value="${esc(item.id)}" ${item.id === value ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select>${icon('down')}</span>`;
  const people = graphOrder(view).map(actor => ({ id: actor.id, label: actor.name }));
  const pairs = view.connections.map(connection => ({ id: connection.id, label: pairTitle(view, connection) }));
  const kinds = RELATIONSHIP_EVENT_KINDS.filter(kind => kind.id !== 'friendship' && (mode === 'overview' || view.connections.some(connection => connection.history.some(event => event.kind === kind.id))));
  return `<div class="nr-journal-filters" role="search" aria-label="Filter the change journal"><span class="nr-search">${icon('search')}<input type="search" name="nrFilterText" value="${esc(filters.text)}" placeholder="Search the journal" aria-label="Search the journal" maxlength="120"></span>${select('nrFilterPerson', filters.person, 'Everyone', people)}${select('nrFilterPair', filters.pair, 'All couples', pairs)}${select('nrFilterKind', filters.kind, 'All kinds', kinds)}${mode === 'overview' ? select('nrFilterVisibility', filters.visibility, 'Known or not', visibilityOptions) : ''}${filterActive() ? button('Clear filters', 'filter-clear', focusKey('filter-clear'), 'nr-text-button') : ''}</div>`;
}
// The newest change first: by story day, then by reply; yours count as the latest of their day.
function newestFirst(a, b) {
  const last = connection => connection.history.at(-1) ?? connection.start, reply = moment => Number(/^Reply (\d+)$/.exec(moment?.source || '')?.[1] ?? (moment?.source && !/ of the chat before$/.test(moment.source) ? 1e9 : 0));
  const one = last(a), two = last(b), gap = one && two ? daysBetween(pointOf(one.storyTime), pointOf(two.storyTime)) : null;
  return gap || reply(two) - reply(one);
}
function journal(view) {
  const total = view.connections.reduce((sum, connection) => sum + connection.history.length, 0);
  const showFilters = total >= 6 || filterActive(), f = showFilters ? filters : null;
  const groups = view.connections.filter(connection => !f || !filterActive() || startMatches(view, connection, f) || connection.history.some(event => entryMatches(view, connection, event, f)))
    .sort(newestFirst);
  return `<section class="nr-journal"><header class="nr-section-heading"><div><h3>What changed between them</h3><p>The newest changes come first, down to how each romance began.</p></div></header>${showFilters ? journalFilters(view) : ''}${groups.length ? groups.map(connection => `<section class="nr-journal-group"><header><h3>${esc(pairTitle(view, connection))}</h3><span>${connection.history.length} ${connection.history.length === 1 ? 'entry' : 'entries'}${mode === 'overview' && journalFull(connection) ? ' · this journal is full. Remove an entry to make room' : ''}</span></header>${historyItems(view, connection, f)}</section>`).join('') : `<div class="nr-journal-empty">${icon('search')}<h3>No journal entries match</h3><p>Try fewer filters or another search.</p>${button('Clear filters', 'filter-clear', focusKey('filter-clear-empty'), 'btn btn-sm')}</div>`}</section>`;
}
// "Likes: … Dislikes: … Wants: …" as rows, anything else as it is written.
function noteBlock(note) {
  const { '': own, ...traits } = traitsIn(note), rows = Object.entries(traits);
  return `${own ? `<p>${esc(own)}</p>` : ''}${rows.length ? `<dl class="nr-traits">${rows.map(([name, text]) => `<div><dt>${name}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>` : ''}`;
}
function cast(view) {
  const overview = mode === 'overview';
  return `<section class="nr-cast"><header class="nr-section-heading"><div><h3>${overview ? 'The people around you' : 'People your character knows of'}</h3><p>${overview ? 'What they like, dislike and want decides how things go between them. The story keeps it, and you can change it.' : 'Only people in a romance your character has learned of.'}</p></div>${overview ? `<span class="nr-capacity">${view.actors.length} of ${RELATIONSHIP_LIMITS.actors} people</span>` : ''}</header><div class="nr-cast-grid">${view.actors.map(actor => `<article class="nr-person-card"><header>${avatar(actor, 'is-large')}<div><h3>${esc(actor.name)}</h3>${actor.role ? `<p>${esc(actor.role)}</p>` : ''}</div></header><span class="nr-knowledge">${icon(actor.knowledge === 'unknown' ? 'moon' : 'eye')}${esc(label(RELATIONSHIP_KNOWLEDGE, actor.knowledge))}</span>${noteBlock(actor.note) || '<p></p>'}<footer>${button(icon('link') + ' Show on the map', 'map-person', `data-id="${esc(actor.id)}" ${focusKey('cast', actor.id)}`, 'nr-text-button')}${overview ? `${button(icon('pen') + ' Edit', 'actor-edit', `data-id="${esc(actor.id)}" ${focusKey('cast-edit', actor.id)}`, 'nr-text-button')}${button(icon('trash') + ' Remove', 'actor-remove', `data-id="${esc(actor.id)}" ${focusKey('cast-remove', actor.id)}`, 'nr-text-button nr-danger')}` : ''}</footer></article>`).join('')}</div></section>`;
}

const status = text => `<p class="nr-status">${icon('info')}<span>${text}</span></p>`;
const SKIPPED = { unclear: name => `it was not clear who ${name} is`, full: name => `there is no room left for ${name}`, journal: name => `the journal of ${name} is full`, young: name => `love between ${name} is not kept, because one of them is described as a child`, partner: name => `love between ${name} is not kept, because one of them is your character’s partner` };
function storyStatus(state, story) {
  if (!state.host) return status('In a chat, each story reply receives these love lives. This page is a local preview.');
  if (state.host.releaseStatus?.state === 'not-selected') return status('NPC Relationships is on, but Radiance Within does not run with the preset selected in SillyTavern, so story replies do not receive them yet.');
  const lines = [relationsTracking(state.values) ? `Story replies receive these love lives and move them on${story.lastUpdate != null ? `: the last change was in reply ${story.lastUpdate}` : ''}.` : 'Story replies receive these love lives, and only you change them.'];
  const last = story.skipped.at(-1);
  // Said while it is news: not once a later reply changed something else.
  if (last && SKIPPED[last.what] && last.at > (story.lastUpdate ?? 0)) lines.push(`One line of reply ${last.at} was left out: ${SKIPPED[last.what](last.name)}.`);
  return status(esc(lines.join(' ')));
}
function chatCard(state, story) {
  const told = state.values['npcRelations.tracking'] !== false;
  const tracked = `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story keep them</span><p>In the background, people who keep coming back meet someone, fall in love, date, marry, quarrel and break up, step by step as story time passes. You see every change here.</p></div><button type="button" class="switch ${told ? 'on' : ''}" role="switch" aria-checked="${told}" aria-label="Let the story keep them" data-action="relationship:tracking"><span></span></button></div>`;
  return card('Story tracking', '', `${tracked}${storyStatus(state, story)}<div class="s-card-actions">${button(icon('eye') + ' See what the AI receives', 'prompt', focusKey('prompt'), 'btn secondary')}</div>`, 'nr-story-card');
}
export function renderNPCRelationships(state) {
  const story = storyOn(state);
  const full = viewOf(state);
  if (mapPerson && !full.actors.some(actor => actor.id === mapPerson)) mapPerson = '';
  // "Show" narrows the map and the list to one person's ties.
  const view = mapPerson ? { ...full, allConnections: full.connections, connections: full.connections.filter(connection => [connection.aId, connection.bId].includes(mapPerson)) } : full;
  const current = view.connections.find(item => item.id === selected) || view.connections[0] || null, overview = mode === 'overview';
  const knownById = overview ? new Map(viewOf(state, 'known').connections.map(connection => [connection.id, connection])) : null;
  const content = panel === 'cast' && full.actors.length ? cast(full) : !full.connections.length ? emptyView(full, state) : panel === 'journal' ? journal(full) : `<div class="nr-workbench"><div>${renderMap(view, current)}${connectionList(view, current, knownById)}</div>${currentDetail(view, current, knownById)}</div>`;
  const count = full.connections.length ? `<span>${full.connections.length} ${full.connections.length === 1 ? 'couple' : 'couples'}</span>` : '';
  const perspective = (id, symbol, title, small) => button(`${icon(symbol)}<span><strong>${title}</strong><small>${small}</small></span>`, 'mode', `data-mode="${id}" aria-pressed="${mode === id}"`, `nr-perspective ${mode === id ? 'is-selected' : ''}`);
  return `<section class="nr-workspace" aria-label="NPC Relationships"><header class="nr-workspace-header"><div><span class="nr-eyebrow">${icon('users')}The world keeps its connections</span><h2>Lives beyond your own.</h2><p>Love interests, couples and breakups among the people around you, also while your character is elsewhere.</p></div><div class="nr-toolbar">${button(icon('help'), 'guide', 'aria-label="How NPC Relationships work" title="How it works"', 'nr-icon-button')}${toolbarActions(full)}</div></header><div class="nr-perspectives" role="group" aria-label="Relationship perspective">${perspective('overview', 'globe', 'Story overview', 'Everything, out of character')}${perspective('known', 'eye', 'Known to your character', 'Only what they learned')}</div><div class="nr-navigation"><div class="nr-tabs" role="group" aria-label="Relationship display">${[{ id: 'connections', label: 'Couples' }, { id: 'journal', label: 'What changed' }, { id: 'cast', label: 'People' }].map(item => button(item.label, 'panel', `data-panel="${item.id}" ${focusKey('panel', item.id)} aria-pressed="${panel === item.id}"`, `nr-tab ${panel === item.id ? 'is-selected' : ''}`)).join('')}</div><div class="nr-view-meta">${count}${exampleButton(state)}</div></div>${content}${chatCard(state, story, true)}</section>`;
}

function shownActor(api, id) {
  const actor = actorFor(viewOf(api.state), id);
  if (!actor) throw new TypeError('This person is not available in the current view.');
  return actor;
}
function shownConnection(api, id) {
  const connection = viewOf(api.state).connections.find(item => item.id === id);
  if (!connection) throw new TypeError('This couple is not available in the current view.');
  return connection;
}
function openActorDetails(api, actor) {
  drafts.clear();
  const view = viewOf(api.state), ties = view.connections.filter(item => [item.aId, item.bId].includes(actor.id)), overview = mode === 'overview';
  const list = ties.map(item => `<li><strong>${esc(actorFor(view, item.aId === actor.id ? item.bId : item.aId)?.name || '')}</strong><span>${esc(relationshipLabel(item.current))} · ${esc(label(RELATIONSHIP_TONES, item.current.tone))}</span></li>`).join('');
  api.modal({ title: actor.name, size: 'wide', body: `<div class="nr-dialog"><header class="nr-actor-heading">${avatar(actor, 'is-large')}<div><h3>${esc(actor.name)}</h3>${actor.role ? `<p>${esc(actor.role)}</p>` : ''}<span class="nr-knowledge">${esc(label(RELATIONSHIP_KNOWLEDGE, actor.knowledge))}</span></div></header>${noteBlock(actor.note)}${list ? `<ul class="nr-tie-list">${list}</ul>` : ''}</div>`,
    footer: `${overview ? `${button(icon('trash') + ' Remove', 'actor-remove', `data-id="${esc(actor.id)}"`, 'nr-text-button nr-danger')}${button(icon('pen') + ' Edit', 'actor-edit', `data-id="${esc(actor.id)}"`)}` : ''}${ties.length && mapPerson !== actor.id ? button(icon('link') + ' Show only them', 'map-person', `data-id="${esc(actor.id)}"`) : ''}${done}` });
}
function openRemoval(api, target) {
  requireOverview();
  const data = dataOf(api.state), plan = planRelationshipRemoval(data, target), kind = plan.target.kind, story = !!api.state.nativeMode;
  const name = id => data.actors.find(item => item.id === id)?.name || '', connection = data.connections.find(item => item.id === (kind === 'event' ? plan.target.connectionId : plan.target.id));
  const subject = kind === 'actor' ? plan.actors[0].name : kind === 'connection' ? `${name(connection.aId)} & ${name(connection.bId)}` : plan.events.find(item => !item.isDependent)?.title || 'this change';
  const count = (n, one, many) => n ? `${n} ${n === 1 ? one : many}` : '';
  const along = kind === 'event' ? [count(plan.events.filter(item => item.isDependent).length, 'moment your character found out about it', 'moments your character found out about it')] : [kind === 'actor' ? count(plan.counts.connections, 'romance', 'romances') : '', count(plan.counts.events, 'change', 'changes')];
  const also = along.filter(Boolean).join(' and '), again = kind === 'event' ? 'Where they stand now is worked out from what remains.' : story ? 'The story will not bring this back by itself. You can add it again yourself.' : '';
  const pairs = kind === 'actor' && plan.connections.length ? `<ul class="nr-tie-list">${plan.connections.map(item => `<li><strong>${esc(item.aName)} &amp; ${esc(item.bName)}</strong></li>`).join('')}</ul>` : '';
  api.modal({ title: `Remove ${subject}?`, body: `<div class="nr-dialog nr-removal" ${draftAttrs(api, 'remove', plan.target)}><p>${also ? `This also removes ${esc(also)}. ` : ''}${again}</p>${pairs}</div>`, footer: `${cancel}${button('Remove', 'remove-confirm', '', 'btn btn-danger')}` });
}
// Visible labels for every editor field, so a message names what the user sees.
const editorLabels = { name: 'Name', role: 'Who they are', note: 'What they are like', a: 'First person', b: 'Second person', tie: 'In your own words', summary: 'The text', why: 'What led to it', storyTime: 'Story time', how: 'How they found out' };
const missing = value => isBlankRelationshipText(value);
function refuseHidden(form) {
  for (const [name, text] of Object.entries(editorLabels)) if (hasHiddenRelationshipText(form?.querySelector?.(`[name="${name}"]`)?.value)) throw fieldError(`${text} contains hidden control or text-direction characters. Remove them and try again.`, name);
}
const filterNames = { nrFilterText: 'text', nrFilterPerson: 'person', nrFilterPair: 'pair', nrFilterKind: 'kind', nrFilterVisibility: 'visibility' };
export function handleRelationshipChange(event, api) {
  const el = event?.target;
  if (!api || !el?.closest?.('.nr-workspace')) return false;
  // Only redraw when something changed: the search box also fires change when a
  // redraw replaces it, and a second redraw inside the first one would fail.
  if (el.name === 'nrMapPerson') { const value = String(el.value || ''); if (value !== mapPerson) { mapPerson = value; selected = ''; api.render(); } return true; }
  if (filterNames[el.name]) { const key = filterNames[el.name], value = String(el.value || '').slice(0, 120); if (value !== filters[key]) { filters[key] = value; api.render(); } return true; }
  return false;
}
export function handleRelationshipInput(event, api) {
  const el = event?.target;
  if (el?.name !== 'nrFilterText' || !el.closest?.('.nr-workspace')) return false;
  const value = String(el.value || '').slice(0, 120);
  if (value !== filters.text) { filters.text = value; api.render(); }
  return true;
}
// Arrow keys move between people on the map; Ctrl+Enter saves an open editor.
export function handleRelationshipKeydown(event) {
  const el = event?.target, doc = globalThis.document;
  if (!doc || event.defaultPrevented || event.isComposing) return false;
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && el?.closest?.('dialog[open] [data-relationship-form="actor"], dialog[open] [data-relationship-form="connection"], dialog[open] [data-relationship-form="event"], dialog[open] [data-relationship-form="discovery"]')) {
    const save = el.closest('dialog').querySelector('.modal-footer .btn-primary:not([disabled])');
    if (!save) return false;
    event.preventDefault(); save.click(); return true;
  }
  if (!el?.matches?.('.nr-map-person') || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return false;
  const people = [...el.closest('.nr-map-canvas').querySelectorAll('.nr-map-person')], index = people.indexOf(el);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? people.length - 1 : ['ArrowRight', 'ArrowDown'].includes(event.key) ? (index + 1) % people.length : (index - 1 + people.length) % people.length;
  event.preventDefault(); people[next]?.focus(); return true;
}
// Pointing at or focusing a person lights up their ties and fades the rest.
let interactionsInstalled = false;
// A person lights up all of their ties; a connection label lights up that one
// connection and its two people.
const MAP_TARGET = '.nr-map-person, .nr-map-bond';
function highlight(doc, target) {
  for (const canvas of doc.querySelectorAll('.nr-map-canvas[data-focus-person]')) if (canvas !== target?.closest('.nr-map-canvas')) { delete canvas.dataset.focusPerson; canvas.querySelectorAll('.is-related').forEach(node => node.classList.remove('is-related')); }
  if (!target) return;
  const canvas = target.closest('.nr-map-canvas'), bond = target.matches('.nr-map-bond');
  const id = target.dataset.id, a = target.dataset.a, b = target.dataset.b, partners = new Set(bond ? [a, b] : [id]);
  canvas.dataset.focusPerson = bond ? `${a}|${b}` : id;
  for (const node of canvas.querySelectorAll('[data-a]')) {
    const related = bond ? node.dataset.a === a && node.dataset.b === b : node.dataset.a === id || node.dataset.b === id;
    node.classList.toggle('is-related', related);
    if (related) { partners.add(node.dataset.a); partners.add(node.dataset.b); }
  }
  for (const node of canvas.querySelectorAll('.nr-map-person')) node.classList.toggle('is-related', partners.has(node.dataset.id));
}
export function installRelationshipInteractions() {
  const doc = globalThis.document;
  if (!doc || interactionsInstalled) return;
  interactionsInstalled = true;
  const focusedTarget = () => doc.activeElement?.closest?.(MAP_TARGET) || null;
  doc.addEventListener('mouseover', event => { const target = event.target?.closest?.(MAP_TARGET); if (target) highlight(doc, target); });
  doc.addEventListener('mouseout', event => { const target = event.target?.closest?.(MAP_TARGET); if (target && !target.contains(event.relatedTarget)) highlight(doc, focusedTarget()); });
  doc.addEventListener('focusin', event => { if (event.target?.closest?.('.nr-map-canvas') || doc.querySelector('.nr-map-canvas[data-focus-person]')) highlight(doc, event.target?.closest?.(MAP_TARGET) || null); });
}
const nowIn = state => relationsHost(state).now || '';
const editor = (api, type, target, message, body) => `<div class="nr-editor" ${draftAttrs(api, type, target)} data-guard-changes data-guard-message="${message}">${body}</div>`;
function openActorEditor(api, actor) {
  requireOverview();
  api.modal({ title: `Edit ${actor.name}`, body: editor(api, 'actor', { id: actor.id }, 'What you changed is not saved.', `<div class="nr-form-grid">${field('Name', input('name', actor.name))}${field('Who they are', input('role', actor.role, RELATIONSHIP_LIMITS.role, 'e.g. Head maid of the mansion'))}</div>${field('What they are like (optional)', textarea('note', actor.note, 400, 'Likes: old maps, rain. Dislikes: broken promises. Wants: a house by the sea.'), 'The AI reads this when it decides how things go between them. What you write stays.')}`), footer: `${cancel}${button(icon('save') + ' Save', 'actor-save', '', 'btn btn-primary')}` });
  focusFirstField();
}
const tieFields = (state, summaryLabel, placeholder, help = '') => `<div class="nr-form-grid">${field('What they are', select('bond', RELATIONSHIP_BONDS.filter(bond => isLove(bond.id)), state.bond))}${field('How it feels now', select('tone', RELATIONSHIP_TONES, state.tone))}</div>${field('In your own words (optional)', input('tie', state.tie || '', RELATIONSHIP_LIMITS.tie, 'e.g. Childhood sweethearts'), 'Shown instead of the choice above.')}${field(summaryLabel, textarea('summary', state.summary, RELATIONSHIP_LIMITS.summary, placeholder), help)}`;
// A new tie, or the present one put right.
function openConnectionEditor(api, connection = null) {
  requireOverview();
  const view = viewOf(api.state, 'overview'), names = [...new Set([...view.actors.map(actor => actor.name), ...peopleMet(api.state)])].slice(0, 120);
  const people = connection ? '' : `<datalist id="nr-people">${names.map(name => `<option value="${esc(name)}"></option>`).join('')}</datalist><div class="nr-form-grid">${['a', 'b'].map(name => field(editorLabels[name], input(name, '', RELATIONSHIP_LIMITS.name, 'Name').replace('<input ', '<input list="nr-people" autocomplete="off" '))).join('')}</div>`;
  const tie = tieFields(connection?.current || { bond: 'interest', tone: 'warm', summary: '' }, 'What draws them to each other (optional)', 'e.g. He stays until her shop closes.');
  const rest = connection ? field('Since when (optional)', input('storyTime', stepBegan(dataOf(api.state), connection.id).storyTime, RELATIONSHIP_LIMITS.storyTime, 'e.g. 12 May, Year 417'), 'The day this step began. The AI is told how long ago that was.') : `<div class="nr-form-grid">${field('Does your character know?', select('visibility', visibilityOptions, 'offscreen'))}${field('Since when (optional)', input('storyTime', nowIn(api.state), RELATIONSHIP_LIMITS.storyTime, 'e.g. Early spring'))}</div>`;
  api.modal({ title: connection ? `Correct ${pairTitle(view, connection)}` : 'Add a couple', size: 'wide', body: editor(api, 'connection', connection ? { id: connection.id } : { id: uid('connection'), isNew: true }, 'The couple you typed is not saved.', `${connection ? '' : `<div class="nr-notice">${icon('info')}<p>For a love interest or couple among the people around your character. Your character’s own ties are in Bonds.</p></div>`}${people}${tie}${rest}`), footer: `${cancel}${button(icon('save') + (connection ? ' Save' : ' Add couple'), 'connection-save', '', 'btn btn-primary')}` });
  focusFirstField();
}
function openEventEditor(api, connection) {
  requireOverview();
  const view = viewOf(api.state, 'overview');
  api.modal({ title: `What changed between ${pairTitle(view, connection)}`, size: 'wide', body: editor(api, 'event', { id: connection.id }, 'The change you typed is not saved.', `${tieFields({ ...connection.current, summary: '' }, 'What happened', 'e.g. He missed her birthday, and they argued.')}${field('What led to it (optional)', input('why', '', RELATIONSHIP_LIMITS.why))}<div class="nr-form-grid">${field('Does your character know?', select('visibility', visibilityOptions, 'offscreen'))}${field('Story time (optional)', input('storyTime', nowIn(api.state), RELATIONSHIP_LIMITS.storyTime))}</div>`), footer: `${cancel}${button(icon('save') + ' Save change', 'event-save', '', 'btn btn-primary')}` });
  focusFirstField();
}
function openDiscovery(api, connection, sequence) {
  requireOverview();
  const view = viewOf(api.state, 'overview'), moment = sequence === 0 ? connection.start : connection.history.find(item => item.kind !== 'discovery' && item.sequence === sequence);
  if (!moment) throw new TypeError('This entry is no longer available.');
  if (journalFull(connection)) throw new TypeError('This journal is full. Remove an entry to make room.');
  api.modal({ title: `Your character finds out about ${pairTitle(view, connection)}`, size: 'wide', body: editor(api, 'discovery', { id: connection.id, sequence }, 'What you typed is not saved.', `<div class="nr-current-badges">${bondBadge(moment.state)}${toneBadge(moment.state)}</div>${field('What they learn', textarea('summary', sequence === 0 ? moment.state.summary : moment.summary, RELATIONSHIP_LIMITS.summary))}<div class="nr-form-grid">${field('How they found out (optional)', input('how', '', 300, 'e.g. Rem told them'))}${field('Story time (optional)', input('storyTime', nowIn(api.state), RELATIONSHIP_LIMITS.storyTime))}</div>`), footer: `${cancel}${button(icon('save') + ' Save', 'discovery-save', '', 'btn btn-primary')}` });
  focusFirstField();
}
function openHistory(api, connection) {
  drafts.clear();
  const view = viewOf(api.state);
  api.modal({ title: pairTitle(view, connection), size: 'wide', body: `<div class="nr-dialog"><div class="nr-dialog-heading"><p>${mode === 'overview' ? 'Everything that changed between them.' : 'Only what your character has learned.'}</p>${mode === 'overview' && journalFull(connection) ? '<p class="nr-limit-note">This journal is full. Remove an entry to make room.</p>' : ''}</div>${historyItems(view, connection)}</div>`, footer: done });
}
function openGuide(api) {
  drafts.clear();
  const part = (symbol, title, text) => `<section>${icon(symbol)}<h3>${title}</h3><p>${text}</p></section>`;
  api.modal({ title: 'How NPC Relationships work', size: 'wide', body: `<div class="nr-dialog nr-guide"><div class="nr-guide-grid">${part('heart', 'Lives of their own', 'People who keep coming back in your story fall in love, also with somebody your character has never met. The AI does this in the background. Friendships, family and other ties are not kept here.')}${part('compass', 'Step by step, for a reason', 'From love interest to dating, couple, engaged and married, and also quarrels and breakups. What they like, dislike and want decides, and it takes story time. Nothing moves while the story stands still.')}${part('eye', 'Truth and knowledge are apart', 'A change your character did not see stays marked as unknown to them until someone tells them or they notice.')}${part('pen', 'You have the last word', 'Add, correct or remove anything. What you remove is not brought back by the story. People you meet only once are left out. Your character’s own ties are in Bonds, their relatives in the Family Tree.')}</div></div>`, footer: done });
}
const stateOf = (form, before = null) => {
  const bond = read(form, 'bond'), tone = read(form, 'tone'), tie = read(form, 'tie').replace(/\s+/g, ' ');
  if (!isLove(bond)) throw fieldError('Choose what they are.', 'bond');
  // Your own words belong to the choice they were typed for.
  const kept = tie && !(before && before.tie === tie && before.bond !== bond) ? tie : '';
  return { bond, tone, ...(kept && kept !== relationshipLabel({ bond }) ? { tie: kept } : {}) };
};
// Who a typed name means: somebody already here, or someone new.
function personFor(api, data, form, name) {
  const said = read(form, name).replace(/\s+/g, ' ');
  if (missing(said)) throw fieldError('Enter a name.', name);
  const { user, aliases } = relationsHost(api.state);
  if (isPlayerName(said, [user, ...aliases])) throw fieldError('That is your character. Their own ties are in Bonds.', name);
  const found = data.actors.find(actor => actor.name.toLowerCase() === said.toLowerCase()) || (() => { const close = data.actors.filter(actor => compareNames(said, actor.name).how === 'same'); return close.length === 1 ? close[0] : null; })();
  if (found) return found;
  if (data.actors.length >= RELATIONSHIP_LIMITS.actors) throw fieldError(`There is room for ${RELATIONSHIP_LIMITS.actors} people. Remove someone first.`, name);
  const added = { id: uid('npc'), name: said, role: '', note: '', origin: 'manual' };
  data.actors.push(added);
  return added;
}
function saveConnection(api, form, target) {
  refuseHidden(form);
  const data = dataOf(api.state), summary = read(form, 'summary');
  if (!target.isNew) {
    const connection = data.connections.find(item => item.id === target.id);
    if (!connection) throw new TypeError('This couple is no longer available.');
    const shownSince = stepBegan(data, connection.id).storyTime;
    // The present state is put right where it was written.
    const record = connection.events.findLast(event => event.kind !== 'discovery') ?? connection.baseline, before = record.state, state = stateOf(form, before);
    record.state = { ...state, summary: summary || relationshipLabel(state) };
    // What the character found out was this moment, so it is put right with it,
    // in the words they learned it in.
    for (const { state: told } of connection.events.filter(event => event.kind === 'discovery' && event.asOf === (record.sequence ?? 0))) {
      if (told.bond === before.bond && told.tone === before.tone) { delete told.tie; Object.assign(told, state); }
      if (told.summary === before.summary) told.summary = record.state.summary;
    }
    if (record.sequence && record.summary === before.summary && summary) record.summary = summary;
    if (record.sequence) record.id = uid('change');
    // Since when they are at this step.
    const since = read(form, 'storyTime');
    if (form.querySelector('[name="storyTime"]') && since !== shownSince) { const began = stepBegan(data, connection.id); began.storyTime = since; if (began.sequence) began.id = uid('change'); }
    if (connection.origin === 'story') connection.origin = 'manual';
    commit(api, data);
    return target.id;
  }
  const a = personFor(api, data, form, 'a'), b = personFor(api, data, form, 'b');
  if (a === b) throw fieldError('Choose two different people.', 'b');
  if (data.connections.some(item => [item.aId, item.bId].includes(a.id) && [item.aId, item.bId].includes(b.id))) throw fieldError(`${a.name} and ${b.name} are already here. Choose them in the list to record a change.`, 'b');
  const state = stateOf(form);
  commit(api, addRelationshipConnection(welcomeRelation(data, [a.name, b.name], removedTie(a.id, b.id)), { id: target.id, aId: a.id, bId: b.id, origin: 'manual', note: '', baseline: { visibility: read(form, 'visibility'), storyTime: read(form, 'storyTime'), source: 'Added by you', state: { ...state, summary: summary || relationshipLabel(state) } }, events: [] }));
  return target.id;
}
const next = connection => Math.max(0, ...connection.events.map(event => event.sequence)) + 1;
// Focus moves to the neighbour of what was removed, never to the page itself.
const neighbour = (list, id, keep) => { const at = list.findIndex(item => item.id === id); return [...list.slice(at + 1), ...list.slice(0, at).reverse()].find(keep); };
function removeRecord(api, target) {
  const before = viewOf(api.state, 'overview'), data = withoutRelation(dataOf(api.state), target);
  commit(api, api.state.nativeMode ? data : (({ removed, ...rest }) => rest)(data));
  if (!data.connections.some(item => item.id === selected)) selected = '';
  if (target.kind === 'actor') {
    const near = neighbour(before.actors, target.id, actor => data.actors.some(item => item.id === actor.id));
    panel = 'cast';
    return finish(api, 'Removed.', [...(near ? [`nr:cast:${near.id}`] : []), 'nr:empty-track', 'nr:track']);
  }
  if (target.kind === 'connection') {
    const near = neighbour(before.connections, target.id, item => data.connections.some(kept => kept.id === item.id));
    selected = near?.id || ''; panel = 'connections';
    return finish(api, 'Couple removed.', [...(near ? [`nr:row:${near.id}`] : []), 'nr:empty-track', 'nr:track']);
  }
  const history = before.connections.find(item => item.id === target.connectionId)?.history || [], kept = new Set(data.connections.find(item => item.id === target.connectionId)?.events.map(event => event.id));
  const near = neighbour(history, target.id, event => kept.has(event.id));
  return finish(api, 'Change removed.', [...(near ? [`nr:entry:${target.connectionId}:${near.id}`] : []), `nr:history:${target.connectionId}`, 'nr:panel:journal']);
}
export function handleNPCRelationshipAction(name, element, api) {
  if (!name.startsWith('relationship:')) return false;
  const action = name.slice(13), data = element?.dataset || {};
  try {
    if (action === 'mode') {
      if (!['overview', 'known'].includes(data.mode)) return true;
      mode = data.mode; selected = ''; mapPerson = ''; clearFilters(); drafts.clear(); api.closeModal(); api.render();
    } else if (action === 'panel') {
      if (!['connections', 'journal', 'cast'].includes(data.panel)) return true;
      panel = data.panel; drafts.clear(); api.render();
    } else if (action === 'select') { selected = shownConnection(api, data.id).id; panel = 'connections'; api.render(); }
    else if (action === 'actor-details') openActorDetails(api, shownActor(api, data.id));
    else if (action === 'history') openHistory(api, shownConnection(api, data.id));
    else if (action === 'guide') openGuide(api);
    else if (action === 'tracking') {
      const v = api.state.values, on = v['npcRelations.tracking'] !== false;
      // What the story already reported is kept when it stops reporting.
      if (on) Object.assign(v, relationsTakeIn(api.state, peopleMet(api.state)));
      v['npcRelations.tracking'] = !on;
      // Replies written while the story could not report count for nothing.
      const missed = on ? [] : relationsHost(api.state).replies.map(reply => reply.key);
      if (missed.length) v['npcRelations.absorbed'] = [...new Set([...(v['npcRelations.absorbed'] || []), ...missed])].slice(-RELATIONS_ABSORBED_MAX);
      api.changed(); api.render(); api.toast(on ? 'Only you change their love lives now.' : 'The story moves their love lives on again.');
    } else if (action === 'prompt') {
      const v = api.state.values, host = relationsHost(api.state);
      const text = relationsPrompt(storyOn(api.state), { user: host.user, tracking: relationsTracking(v), family: familyOn(v), notebook: v['notebook.tracking'] !== false, near: host.near, now: host.now, silence: host.silence, regulars: host.regulars });
      api.modal({ title: 'What the AI receives', size: 'wide', body: text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : status('There are no couples and the story does not add any, so replies receive nothing.'), footer: done });
    } else if (action === 'example') {
      requireOverview(); if (api.state.nativeMode) throw new TypeError('Examples are available in the standalone preview.');
      const current = dataOf(api.state), present = relationshipExampleStatus(current);
      if (present === 'complete') { api.toast('The example is already here.'); return true; }
      commit(api, present === 'absent' ? addRelationshipExample(current) : restoreRelationshipExample(current)); panel = 'connections'; selected = '';
      finish(api, present === 'absent' ? 'Example added. It is not your story.' : 'The missing parts of the example are back.', ['nr:row:nr_example_blake_fiona', 'nr:track']);
    } else if (action === 'actor-edit') { requireOverview(); openActorEditor(api, shownActor(api, data.id)); }
    else if (action === 'actor-remove') openRemoval(api, { kind: 'actor', id: data.id });
    else if (action === 'connection-remove') openRemoval(api, { kind: 'connection', id: data.id });
    else if (action === 'event-remove') openRemoval(api, { kind: 'event', id: data.id, connectionId: data.connection });
    else if (action === 'hide') {
      requireOverview();
      const connection = shownConnection(api, data.connection), moment = data.sequence === undefined ? null : Number(data.sequence);
      commit(api, hideRelationship(dataOf(api.state), connection.id, moment));
      selected = connection.id;
      finish(api, moment === null ? 'Your character knows nothing of them now.' : 'Your character does not know this now.', [`nr:reveal:${connection.id}:${moment}`, `nr:find-out:${connection.id}`, `nr:row:${connection.id}`]);
    }
    else if (action === 'remove-confirm') removeRecord(api, checkedDraft(api, element, 'remove').draft.target);
    else if (action === 'actor-save') {
      const { form, draft } = checkedDraft(api, element, 'actor'), current = dataOf(api.state), actor = current.actors.find(item => item.id === draft.target.id), said = read(form, 'name').replace(/\s+/g, ' ');
      if (!actor) throw new TypeError('This person is no longer available.');
      refuseHidden(form);
      if (missing(said)) throw fieldError('Enter a name.', 'name');
      if (current.actors.some(item => item !== actor && item.name.toLowerCase() === said.toLowerCase())) throw fieldError(`${said} is already here.`, 'name');
      const { user, aliases } = relationsHost(api.state), { seen, ...rest } = actor;
      if (said.toLowerCase() !== actor.name.toLowerCase() && isPlayerName(said, [user, ...aliases])) throw fieldError('That is your character. Their own ties are in Bonds.', 'name');
      // A person you described is yours: the story no longer renames or drops them.
      commit(api, upsertRelationshipActor(current, { ...rest, ...(seen && said === actor.name && read(form, 'role') === actor.role ? { seen } : {}), name: said, role: read(form, 'role'), note: read(form, 'note'), origin: actor.origin === 'example' ? 'example' : 'manual' }));
      finish(api, 'Saved.', [`nr:cast-edit:${actor.id}`, `nr:person:${actor.id}`]);
    } else if (action === 'new') {
      requireOverview(); const full = trackLimit(viewOf(api.state, 'overview'));
      if (full) throw new TypeError(`${full}. Remove one to add another.`);
      openConnectionEditor(api);
    } else if (action === 'connection-edit') openConnectionEditor(api, shownConnection(api, data.id));
    else if (action === 'connection-save') {
      const { form, draft } = checkedDraft(api, element, 'connection');
      selected = saveConnection(api, form, draft.target); panel = 'connections';
      finish(api, draft.target.isNew ? 'Couple added.' : 'Corrected.', [`nr:row:${selected}`]);
    } else if (action === 'event-new') {
      const connection = shownConnection(api, data.id);
      if (journalFull(connection)) throw new TypeError('This journal is full. Remove an entry to record another.');
      openEventEditor(api, connection);
    } else if (action === 'event-save') {
      const { form, draft } = checkedDraft(api, element, 'event'), current = dataOf(api.state), connection = current.connections.find(item => item.id === draft.target.id);
      if (!connection) throw new TypeError('This couple is no longer available.');
      refuseHidden(form);
      const summary = read(form, 'summary'), before = (connection.events.findLast(event => event.kind !== 'discovery') ?? connection.baseline).state;
      if (missing(summary)) throw fieldError('Say what happened.', 'summary');
      const state = { ...stateOf(form, before), summary }, sequence = next(connection);
      commit(api, appendRelationshipEvent(current, connection.id, { id: uid('change'), sequence, asOf: sequence, kind: changeKind(before, state), visibility: read(form, 'visibility'), storyTime: read(form, 'storyTime'), source: 'Added by you', title: changeTitle(before, state), summary, why: read(form, 'why'), state }));
      selected = connection.id; finish(api, 'Change saved.', [`nr:event-new:${connection.id}`]);
    } else if (action === 'reveal') {
      const sequence = Number(data.sequence);
      if (!Number.isSafeInteger(sequence) || sequence < 0) throw new TypeError('This entry is no longer available.');
      openDiscovery(api, shownConnection(api, data.connection), sequence);
    } else if (action === 'discovery-save') {
      const { form, draft } = checkedDraft(api, element, 'discovery'), current = dataOf(api.state), connection = current.connections.find(item => item.id === draft.target.id), asOf = draft.target.sequence;
      const moment = asOf === 0 ? connection?.baseline : connection?.events.find(event => event.kind !== 'discovery' && event.sequence === asOf);
      if (!moment) throw new TypeError('This entry is no longer available.');
      refuseHidden(form);
      const how = read(form, 'how'), id = uid('change');
      commit(api, appendRelationshipEvent(current, connection.id, { id, sequence: next(connection), asOf, kind: 'discovery', visibility: 'known', storyTime: read(form, 'storyTime'), source: how || 'Added by you', title: 'Your character found out', summary: read(form, 'summary') || moment.state.summary, why: '', state: { ...moment.state, summary: read(form, 'summary') || moment.state.summary } }));
      selected = connection.id;
      // On to the pair's next unknown moment, then to the new entry.
      const later = connection.events.filter(item => item.kind !== 'discovery' && item.visibility === 'offscreen' && item.sequence > asOf).map(item => `nr:reveal:${connection.id}:${item.sequence}`);
      finish(api, 'Your character knows this now.', [...later, `nr:entry:${connection.id}:${id}`, `nr:row:${connection.id}`]);
    } else if (action === 'map-person') {
      const id = String(data.id || '');
      if (id) shownActor(api, id);
      mapPerson = id; selected = ''; panel = 'connections'; drafts.clear(); api.closeModal(); api.render(); settleFocus([id ? `nr:person:${id}` : 'nr:track', 'nr:panel:connections']);
    } else if (action === 'filter-clear') {
      clearFilters(); api.render(); globalThis.document?.querySelector('#app [name="nrFilterText"]')?.focus();
    } else return false;
  } catch (error) { api.toast(error.message || 'This could not be saved.', { error: true }); markInvalid(error); }
  return true;
}
