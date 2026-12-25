// Planted Seeds, a sealed section of the World State page. Seeds are events already set in motion that the
// story plays out when their time comes: a threat, a promise someone is
// waiting on, a canon event. They are hidden from the player, so this page
// never shows a seed in play, not even how many there are: a count that moves
// after a reply would give a new seed away. The player cannot edit or end a
// seed; only the story does, as attended or dismissed. The author may plant a
// canon event (sealed once planted), open the past seeds, stop new planting,
// or forget every seed in the chat. See seeds-model.js and docs/seeds.md.
import { icon, esc, card, badge, get } from './ui.js';
import { OFF_TEXT, systemOn, systemRow } from './systems.js';
import { SEED_ID_MAX, SEED_KIND_NAMES, SEED_LIMITS, SEEDS_ABSORBED_MAX, formatSeedId, normalizeSeed, projectSeeds, seedCounts, seedsValues, storyTimeline } from './seeds-model.js';
import { worldView } from './world-panels.js';
import { sinceLast, takeReplies } from './last-reply.js';

const btn = (label, action, extra = '', className = 'btn') => `<button type="button" class="${esc(className)}" data-action="${esc(action)}" ${extra}>${label}</button>`;
const note = (text, tone = '') => `<div class="s-note ${esc(tone)}">${icon('info')}<span>${text}</span></div>`;
const footer = (label, action, extra = '') => btn('Cancel', 'close-modal', '', 'btn secondary') + btn(label, action, extra, 'btn primary');
const dialogOf = el => el.closest('dialog') || document.querySelector('dialog[open]') || el.closest('[role="dialog"]') || document;
const read = (root, name) => String(root.querySelector(`[name="${esc(name)}"]`)?.value ?? '').slice(0, 65536);
const focusAttr = key => `data-focus-key="seeds:${esc(key)}"`;
// Focus goes back to the control the action came from, or to the page.
function settleFocus(key) {
  const doc = globalThis.document;
  if (!doc?.querySelector) return;
  const active = doc.activeElement;
  if (active && active !== doc.body && active.isConnected && !active.closest?.('dialog')) return;
  const node = key ? doc.querySelector(`#app [data-focus-key="seeds:${key}"]`) : null;
  if (node && !node.disabled && node.getClientRects?.().length) { node.focus(); return; }
  doc.getElementById('page-content')?.focus({ preventScroll: true });
}
function changed(api, message, focus = '') { api.changed(); api.render(); settleFocus(focus); if (message) api.toast(message); }

// ------------------------------------------------------------------ view --
const enabled = state => systemOn(state.values, 'seeds');
const planting = state => get(state, 'seeds.planting', true) !== false;
function seedReplies(state) {
  if (!state.nativeMode || !enabled(state)) return [];
  const replies = state.host?.seeds?.replies;
  return Array.isArray(replies) ? replies : [];
}
// null while nothing is counted: a paused tracker keeps what it has.
const told = (state, replies) => state.nativeMode && enabled(state) && Array.isArray(state.host?.seeds?.replies) ? replies : null;
// The story time at each message: as the chat worked it out (status block and
// running clock included), else from its World State updates.
function timeline(state) {
  const replies = state.host?.worldState?.replies, times = state.host?.seeds?.times;
  const fallback = storyTimeline(Array.isArray(replies) && systemOn(state.values, 'world') ? replies : []);
  return index => (times && typeof times === 'object' && typeof times[index] === 'string' && times[index]) || fallback(index);
}
function storyNow(state) { if (!systemOn(state.values, 'world')) return ''; try { const time = worldView(state).scene.time; return typeof time === 'string' ? time : ''; } catch { return ''; } }
const latestMessage = state => Number.isSafeInteger(state.host?.seeds?.latest) ? state.host.seeds.latest : null;
// The seeds as the story stands: stored ones plus this chat's story reports.
export function seedsView(state, replies = seedReplies(state)) {
  state = { nativeMode: state.nativeMode, host: state.host, values: sinceLast(state.values, 'seeds', told(state, replies)) };
  return projectSeeds(get(state, 'seeds.items', []), replies, { absorbed: get(state, 'seeds.absorbed', []), next: get(state, 'seeds.next', 1), floor: get(state, 'seeds.floor', 1), planting: planting(state), pauseKeys: get(state, 'seeds.pauseKeys', []), timeAt: timeline(state),
    tail: { index: get(state, 'seeds.tailIndex', -1), keys: get(state, 'seeds.tailKeys', []) } });
}
// The author's own change takes what the story reported so far into the stored
// list, so those replies count once. With keepLast, the newest message stays
// out: a swipe of it still replaces its seeds. Returns the stored part and the
// whole view; ids for new seeds come from the whole view.
export function absorb(api, { keepLast = false } = {}) {
  const all = seedReplies(api.state), latest = latestMessage(api.state), v = api.state.values;
  const replies = keepLast && latest !== null ? all.filter(reply => reply.index !== latest - 1) : all;
  const full = seedsView(api.state, all), stored = replies.length === all.length ? full : seedsView(api.state, replies);
  Object.assign(v, takeReplies(v, 'seeds', told(api.state, replies), list => seedsValues(seedsView(api.state, list)), SEEDS_ABSORBED_MAX), replies.length ? seedsValues(stored) : null);
  if (replies.length) v['seeds.next'] = stored.next;
  return { stored, full };
}

// ------------------------------------------------------------- rendering --
function plantingRow(state) {
  const on = planting(state);
  return `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story plant new seeds</span><p>When the story sets something in motion, such as a threat, a promise or a coming canon event, it plants a seed and keeps it hidden. Switched off, the seeds already planted still play out.</p></div><button type="button" class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="Let the story plant new seeds" data-action="seeds:planting" ${focusAttr('planting')}><span></span></button></div>`;
}
function status(state) {
  if (!state.host) return note('In a chat with the Radiance Within preset selected, each story reply receives the seeds in play. This page shows sample seeds.');
  if (state.host.releaseStatus?.state === 'not-selected') return note('Planted Seeds is on, but the Radiance Within preset is not selected in SillyTavern, so story replies do not receive it yet.');
  return note((planting(state) ? 'Story replies receive the seeds in play, may plant new ones, and report when you learn of one in the story or one ends.'
    : 'Story replies receive the seeds in play and report when you learn of one in the story or one ends. Nothing new is planted.') +
    (systemOn(state.values, 'world') ? '' : ' World State is off, so the AI judges from the story itself when a seed is due.'));
}
// Seeds in play are sealed: nothing about them shows, not even how many there are.
function vault(state) {
  return `<div class="sd-vault"><span class="sd-vault-icon" aria-hidden="true">${icon('lock')}</span><div><strong>Seeds in play: sealed until the story brings them</strong><p>This page never shows what they are, what kind, or how many, so a new one cannot be spotted after a reply. The story plays each seed out when its time comes, whether you are ready or not. You learn of one only inside the story: a warning, a rumour, a knock at the door. ${planting(state) ? '' : 'New planting is off; seeds already planted still come.'}</p></div></div>`;
}
function canonPart() {
  return `<div class="sd-canon"><h3>Canon events</h3><p class="w-hint">Events from the canon your story follows, such as a novel, anime or game. Write one and when it comes. Once planted it is sealed like every other seed: it is not shown here again, and it cannot be edited or removed. It happens in the story at its time, unless the story changes what causes it.</p>
    <div class="s-card-actions">${btn(`${icon('plus')} Add a canon event`, 'seeds:new', focusAttr('new'), 'btn secondary')}</div></div>`;
}
const ended = view => view.items.filter(item => item.status !== 'open').slice().reverse();
function when(at, time) {
  const parts = [Number.isSafeInteger(at) ? at < 0 ? 'the chat before' : `message ${at}` : '', time].filter(Boolean);
  return parts.join(' · ');
}
function pastRow(seed) {
  const planted = when(seed.plantedAt, seed.plantedTime), endedAt = when(seed.endedAt, seed.endedTime);
  return `<article class="sd-past" aria-label="${esc(`${SEED_KIND_NAMES[seed.kind]}, ${seed.status}`)}">
    <header class="sd-past-head"><span class="sd-kind">${esc(SEED_KIND_NAMES[seed.kind])}</span><span class="sd-outcome is-${esc(seed.status)}">${seed.status === 'attended' ? 'Attended' : 'Dismissed'}</span>${seed.source === 'you' ? '<span class="sd-kind">Planted by you</span>' : ''}</header>
    <p class="sd-what">${esc(seed.what)}</p>
    ${seed.outcome ? `<p class="sd-how"><span>How it ended</span>${esc(seed.outcome)}</p>` : ''}
    ${seed.known && seed.knownHow ? `<p class="sd-how"><span>How you learned of it</span>${esc(seed.knownHow)}</p>` : ''}
    <p class="sd-dates">${icon('clock')}<span>${planted ? `Planted ${esc(planted)}` : 'Planted earlier'}${endedAt ? ` · Ended ${esc(endedAt)}` : ''}${seed.when ? ` · Was due ${esc(seed.when)}` : ''}</span></p>
  </article>`;
}
function pastCard(state, view) {
  const list = ended(view), shown = get(state, 'seeds.pastShown', false) === true;
  let body;
  // Closed, the page does not even say whether any seed has ended.
  if (!shown) body = `<div class="sd-closed">${icon('lock')}<span>Past seeds stay closed until you open them. Some may hold what your character never learned, such as who sent an attack that was stopped.</span></div><div class="s-card-actions">${btn(`${icon('eye')} Show past seeds`, 'seeds:past-show', focusAttr('past'), 'btn secondary')}</div>`;
  else body = `${list.length ? `<div class="sd-past-list">${list.map(pastRow).join('')}</div>` : '<p class="w-empty">No seed has ended yet.</p>'}<div class="s-card-actions">${btn(`${icon('lock')} Hide past seeds`, 'seeds:past-hide', focusAttr('past'), 'btn secondary')}</div>`;
  const forget = `<div class="sd-forget"><p class="w-hint">Starting a new story in this chat? Every seed, in play and past, can leave it, and the story stops following them. Replies already written are not read again.</p><div class="s-card-actions">${btn(`${icon('trash')} Forget every seed`, 'seeds:forget', focusAttr('forget'), 'btn text-danger')}</div></div>`;
  return card(shown ? `Past seeds · ${list.length}` : 'Past seeds', 'Seeds that already ended: attended when they came to pass, dismissed when they no longer will.', body + forget);
}
// The section the World State page shows, after the people in the scene.
export function renderSeedsSection(state) {
  const on = enabled(state), view = on ? seedsView(state) : null;
  const meta = `<div class="s-world-meta sd-meta"><span>${icon('lock')}Sealed while in play</span><span>${icon('hourglass')}Ended only by the story</span><span>${icon(planting(state) ? 'check' : 'close')}New planting ${planting(state) ? 'on' : 'off'}</span></div>`;
  const main = card('Planted seeds', 'Events already in motion, out of sight: a threat on its way, a promise someone is waiting on, a canon event of this world. You learn of one only inside the story, and only the story decides how it ends.',
    systemRow(state, 'seeds') + (on ? meta + plantingRow(state) + status(state) + vault(state) + canonPart() : note(OFF_TEXT)), 'sd-section');
  return on ? main + pastCard(state, view) : main;
}
export const renderSeeds = renderSeedsSection;

// --------------------------------------------------------------- editor --
const field = (label, input, hint = '') => `<label class="s-modal-field"><span>${label}</span>${input}${hint ? `<small class="sd-field-hint">${hint}</small>` : ''}</label>`;
function editor(api) {
  api.modal({
    title: 'Add a canon event',
    size: 'wide',
    body: `<div class="s-modal-form sd-form" data-guard-changes>
      ${field('What happens', `<textarea name="sd-what" maxlength="${SEED_LIMITS.what}" rows="3" placeholder="A mana disaster sweeps the whole region away, scattering everyone in it across the world."></textarea>`)}
      ${field('When it comes', `<input name="sd-when" maxlength="${SEED_LIMITS.when}" placeholder="Day 40, within two weeks, the spring after the festival…">`, 'Use the story’s own time. A day such as “Day 40”, “12 May” or “within two weeks” lets the AI count the days.')}
      ${field('What can change it', `<textarea name="sd-changes" maxlength="${SEED_LIMITS.changes}" rows="2" placeholder="Leave empty if nothing in the story can stop it."></textarea>`)}
      ${field('Does your character know it is coming?', `<select name="sd-known"><option value="no" selected>No</option><option value="yes">Yes</option></select>`)}
      <div class="s-note">${icon('lock')}<span>Once planted, this event is sealed. It is not shown here again, and it cannot be edited or removed. It happens in the story when its time comes, unless what you wrote under What can change it happens first.</span></div></div>`,
    footer: footer('Plant and seal', 'seeds:plant'),
  });
}

// --------------------------------------------------------------- actions --
export async function handleSeedsAction(action, el, api) {
  if (!action.startsWith('seeds:')) return false;
  const a = action.slice(6);
  const v = api.state.values;
  if (a === 'planting') {
    // Pausing keeps what the replies already there planted, and leaves out
    // plants from any reply written or swiped after it. Planting again takes
    // in everything, so nothing written while paused plants later.
    if (planting(api.state)) {
      const absorbed = new Set(get(api.state, 'seeds.absorbed', []));
      v['seeds.planting'] = false;
      v['seeds.pauseKeys'] = seedReplies(api.state).map(reply => reply.key).filter(key => !absorbed.has(key)).slice(-SEEDS_ABSORBED_MAX);
    } else { absorb(api); v['seeds.planting'] = true; v['seeds.pauseKeys'] = []; }
    changed(api, v['seeds.planting'] ? 'The story can plant new seeds again.' : 'The story plants no new seeds now. Seeds in play still come.', 'planting');
  } else if (a === 'new') {
    if (seedCounts(seedsView(api.state)).yours >= SEED_LIMITS.canon) { api.toast(`You already have ${SEED_LIMITS.canon} canon events waiting to come. Add another after one of them comes.`); return true; }
    editor(api);
  } else if (a === 'plant') {
    const d = dialogOf(el);
    const what = read(d, 'sd-what').replace(/\s+/g, ' ').trim(), whenText = read(d, 'sd-when').replace(/\s+/g, ' ').trim();
    if (!/\p{L}/u.test(what)) { api.toast('Write what happens.', { error: true }); return true; }
    if (!whenText) { api.toast('Say when it comes.', { error: true }); return true; }
    const { stored, full } = absorb(api, { keepLast: true });
    if (seedCounts(full).yours >= SEED_LIMITS.canon) { api.toast(`You already have ${SEED_LIMITS.canon} canon events waiting to come. Add another after one of them comes.`, { error: true }); return true; }
    if (full.next > SEED_ID_MAX) { api.toast('This chat has used every seed id. Forget every seed to start over.', { error: true }); return true; }
    const at = latestMessage(api.state), known = read(d, 'sd-known') === 'yes', number = Math.max(full.next, stored.next);
    const seed = normalizeSeed({ id: formatSeedId(number), kind: 'canon', what, when: whenText, changes: read(d, 'sd-changes'), known, status: 'open', source: 'you',
      plantedTime: storyNow(api.state), ...(at === null ? {} : { plantedAt: at, ...(known ? { knownAt: at } : {}) }) });
    if (!seed) { api.toast('That event could not be planted.', { error: true }); return true; }
    // Seeds in play come before the ones that ended.
    const open = stored.items.filter(item => item.status === 'open');
    v['seeds.items'] = [...open, seed, ...stored.items.filter(item => item.status !== 'open')].map(item => ({ ...item }));
    v['seeds.next'] = number + 1;
    api.closeModal();
    changed(api, 'The canon event is planted and sealed.', 'new');
  } else if (a === 'past-show') {
    api.modal({ title: 'Show past seeds?', body: '<p>Past seeds are events that already ended. Some may hold what your character never learned in the story, such as who sent an attack that was stopped. They stay open until you hide them again.</p>', footer: footer('Show past seeds', 'seeds:past-show-confirm') });
  } else if (a === 'past-show-confirm') {
    v['seeds.pastShown'] = true;
    api.closeModal();
    changed(api, '', 'past');
  } else if (a === 'past-hide') {
    v['seeds.pastShown'] = false;
    changed(api, '', 'past');
  } else if (a === 'forget') {
    api.modal({ title: 'Forget every seed?', body: '<p>Every seed in this chat, in play and past, is forgotten. The story stops following them, and they cannot be brought back. Replies already written are not read again.</p>', footer: footer('Forget every seed', 'seeds:forget-confirm') });
  } else if (a === 'forget-confirm') {
    const { full } = absorb(api);
    v['seeds.items'] = [];
    v['seeds.next'] = full.next;
    // Every id used so far stays retired.
    v['seeds.floor'] = full.next;
    v['seeds.pastShown'] = false;
    api.closeModal();
    changed(api, 'Every seed is forgotten.', 'forget');
  } else return false;
  return true;
}
