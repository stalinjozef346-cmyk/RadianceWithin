import { badge, card, esc, field, get, icon } from './ui.js';
import { systemOn } from './systems.js';
import { currencyHint, currencyList, getCurrencies } from './world-currency.js';
import { REPUTATION_LIMITS, RECORD_KINDS, SOURCE_KINDS, CHANNELS, normalizeReputationAudiences, normalizeReputationRecords, getReputationAudiences, getReputationRecords, getActiveReputationAudience, reputationView, audienceView, standings } from './reputation-model.js';
import { FADE_DAYS, FORGOTTEN, NICKNAME_MAX, WEIGHTS, WORLD_AFTER, isSettlement, isWorld, leaning, nicknameDue, scoresOf, sideByName, sideOf, titleRank, worldSide, worldStanding, FAME_TITLES, INFAMY_TITLES } from './renown.js';
import { FAME_ABSORBED_MAX, famePrompt, fameValues, joinGroups, logText, projectFame, renamed, tidyValues } from './reputation-tracking.js';
import { bondsTracked } from './bonds-model.js';
import { remade, renoted, sinceLast, takeReplies } from './last-reply.js';
import { alsoOf, namesOf, withAlso } from './story-names.js';
import { alsoField, alsoKept, keptName, openJoinConfirm, openJoinPicker } from './join-entries.js';
import { rivalNames } from './rivals-tracking.js';
import { questsTracked } from './quest-tracking.js';
import { placeText } from './message-place.js';

// What groups of people have heard about you. The story reports it, and you can
// write or correct it here. Every record passes the model's knowledge gate:
// a group knows only what reached it.
const tabs = new Map(), drafts = new Map();
let epoch = 0, contextVersion = 0, draftSequence = 0;
export function invalidateReputationTransientState() { epoch++; contextVersion++; tabs.clear(); drafts.clear(); }
const TAB_OPTIONS = [{ id: 'overview', label: 'Overview' }, { id: 'deeds', label: 'Deeds' }, { id: 'reports', label: 'Rumors & news' }, { id: 'bounties', label: 'Bounties' }, { id: 'ties', label: 'Public ties' }];
const KINDS = { deed: { icon: 'spark', label: 'Known deed', description: 'A confirmed act this audience has heard about.' }, rumor: { icon: 'message', label: 'Rumor', description: 'An unverified, disputed or debunked claim.' }, news: { icon: 'file', label: 'News', description: 'A public report, announcement or correction.' }, bounty: { icon: 'flag', label: 'Bounty notice', description: 'A posted reward or wanted notice, with its issuer.' }, profile: { icon: 'link', label: 'Public tie', description: 'An occupation, family tie or connection people know.' } };
const AUDIENCE_KINDS = [{ id: 'place', label: 'Place / community' }, { id: 'faction', label: 'Faction / organization' }, { id: 'circle', label: 'Social circle' }];
const CERTAINTIES = [{ id: 'confirmed', label: 'Confirmed' }, { id: 'unverified', label: 'Unverified' }, { id: 'disputed', label: 'Disputed' }, { id: 'debunked', label: 'Debunked' }];
const IMPACTS = [{ id: 'positive', label: 'Admired' }, { id: 'negative', label: 'Condemned' }, { id: 'mixed', label: 'Divisive' }, { id: 'neutral', label: 'Neutral' }];
const SIGNIFICANCE = [{ id: 'minor', label: 'Minor' }, { id: 'notable', label: 'Notable' }, { id: 'major', label: 'Major' }, { id: 'legendary', label: 'Extraordinary' }];
const SIDE_OPTIONS = [{ id: '', label: 'Not known yet' }, { id: 'lawful', label: 'Lawful' }, { id: 'criminal', label: 'Criminal' }, { id: 'neither', label: 'Neither' }];
const PUBLIC_VIEWS = [{ id: '', label: 'Not said' }, { id: 'good', label: 'A good deed' }, { id: 'bad', label: 'A bad deed' }];
const PROFILE_TYPES = [{ id: 'occupation', label: 'Occupation' }, { id: 'family', label: 'Family' }, { id: 'connection', label: 'Connection' }];
const BOUNTY_STATUSES = [{ id: 'active', label: 'Active' }, { id: 'paid', label: 'Paid / fulfilled' }, { id: 'withdrawn', label: 'Withdrawn' }, { id: 'expired', label: 'Expired' }];
const button = (text, action, attrs = '', cls = 'btn btn-sm') => `<button type="button" class="${esc(cls)}" data-action="reputation:${esc(action)}" ${attrs}>${text}</button>`;
const input = (name, value = '', attrs = '') => `<input name="${esc(name)}" value="${esc(value)}" ${attrs}>`;
const textarea = (name, value = '', max = 1600, rows = 3, placeholder = '') => `<textarea name="${esc(name)}" maxlength="${max}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
const select = (name, options, value = '') => `<span class="select-wrap"><select name="${esc(name)}">${options.map(option => `<option value="${esc(option.id)}" ${String(option.id) === String(value) ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}</select>${icon('down')}</span>`;
const cancel = '<button type="button" class="btn" data-action="close-modal">Cancel</button>';
const clone = value => structuredClone(value);
const read = (form, name) => String(form?.querySelector(`[name="${name}"]`)?.value ?? '').trim();
const formFor = (el, kind) => el.closest('dialog')?.querySelector(`[data-reputation-form="${kind}"]`);
const unique = (prefix, list) => { const base = `${prefix}_${Date.now().toString(36)}`; let id = base, suffix = 1; while (list.some(item => item.id === id)) id = `${base}_${suffix++}`; return id; };
const subject = state => typeof state?.values?.['reputation.subjectName'] === 'string' ? state.values['reputation.subjectName'].trim().slice(0, 80) || '{user}' : '{user}';
// '{user}' stays stored so SillyTavern can resolve it; people read "You".
const displayName = state => subject(state) === '{user}' ? 'You' : subject(state);
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const ATTENTION_HELP = 'Attention affects Recognition only. Only deeds change Fame and Infamy.';
// Records that describe the same underlying event, grouped by eventId.
function eventGroups(records) {
  const groups = new Map();
  for (const record of records) groups.set(record.eventId, [...(groups.get(record.eventId) || []), record]);
  return groups;
}
function freshEventId(records) {
  const used = new Set(records.flatMap(record => [record.id, record.eventId]));
  const base = `event_${Date.now().toString(36)}`; let id = base, suffix = 1;
  while (used.has(id)) id = `${base}_${suffix++}`;
  return id;
}
const labelFor = (options, id) => options.find(option => option.id === id)?.label || id;
const attrs = (audience, record = null) => `data-audience-id="${esc(audience?.id || '')}"${record ? ` data-id="${esc(record.id)}"` : ''}`;
const money = (amount, currency) => !(Number(amount) > 0) ? 'No sum named' : `${Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`;
const tabFor = audience => tabs.get(audience?.id || '') || 'overview';
const certaintyLabel = record => record.certainty === 'confirmed' && record.kind === 'bounty' ? 'Notice confirmed' : labelFor(CERTAINTIES, record.certainty);
const certaintyBadge = record => `<span class="rp-certainty is-${esc(record.certainty)}">${icon(record.certainty === 'confirmed' ? 'check' : record.certainty === 'debunked' ? 'close' : 'help')}${esc(certaintyLabel(record))}</span>`;

// ------------------------------------------------------- the story's part --
const enabled = state => systemOn(state.values, 'reputation');
const tracking = state => get(state, 'reputation.tracking', true) !== false;
const noticesOn = (state, side) => get(state, `reputation.${side}Notices`, true) !== false;
const list = value => Array.isArray(value) ? value : [];
const userName = state => { const name = state.host?.reputation?.user; return typeof name === 'string' ? name.trim() : ''; };
const alias = state => subject(state) === '{user}' ? '' : subject(state);
const fameReplies = state => state.nativeMode && enabled(state) && tracking(state) ? list(state.host?.reputation?.replies) : [];
// null while nothing is counted: a paused tracker keeps what it has.
const told = (state, replies) => state.nativeMode && enabled(state) && tracking(state) && Array.isArray(state.host?.reputation?.replies) ? replies : null;
// The records as shown: stored ones plus this chat's story reports.
export function fameView(state, replies = fameReplies(state)) {
  state = { ...state, values: sinceLast(state.values, 'reputation', told(state, replies)) };
  const times = state.host?.reputation?.times, places = state.host?.reputation?.places;
  const people = [...list(get(state, 'world.cast', [])), ...list(get(state, 'bonds.people', []))].flatMap(person => person ? namesOf(person) : []).concat(rivalNames(state.values), list(state.host?.reputation?.people)).filter(name => typeof name === 'string');
  return projectFame({ audiences: get(state, 'reputation.audiences', []), records: get(state, 'reputation.records', []) }, replies, {
    absorbed: get(state, 'reputation.absorbed', []), tail: { index: get(state, 'reputation.tailIndex', -1), keys: get(state, 'reputation.tailKeys', []) },
    playerNames: [userName(state), alias(state)], people, currencies: getCurrencies(state), filled: get(state, 'reputation.filled', null), now: state.host?.reputation?.now || '', turns: get(state, 'reputation.turns', []), admirers: state.host?.reputation?.admirers || '',
    timeAt: index => times && typeof times === 'object' && typeof times[index] === 'string' ? times[index] : '',
    placeAt: index => typeof places?.[index] === 'string' ? places[index] : '' });
}
// The group on view, once it is one with another.
const selected = ({ values }, view) => view.moved.has(values['reputation.activeAudienceId']) ? { 'reputation.activeAudienceId': view.moved.get(values['reputation.activeAudienceId']) } : {};
// The same state with those reports counted in, for everything that only reads.
function withStory(state, view = fameView(state)) {
  return { ...state, values: { ...state.values, ...selected(state, view), 'reputation.audiences': view.audiences, 'reputation.records': view.records } };
}
// What an own edit starts from: everything the story reported so far is taken
// into the stored records. Those replies then count once, even after a swipe.
export function takenIn(state) {
  const replies = fameReplies(state), view = fameView(state, replies), patch = { ...fameValues(view), ...selected(state, view) };
  // Groups that are one now are one in the notes of the newest replies too, so one that is swiped away takes its own along.
  const tidy = view.moved.size ? remade(state.values, 'reputation', tidyValues) : {};
  state = { ...state, values: { ...state.values, ...tidy } };
  return { ...tidy, ...takeReplies(state.values, 'reputation', told(state, replies), list => fameValues(fameView(state, list)), FAME_ABSORBED_MAX), ...patch };
}
// Once you write something down yourself, no reply is asked for everything again on its own.
const keep = (host, patch) => Object.assign(host.state.values, takenIn(host.state), { 'reputation.filled': true }, patch);

const EVENT_TEXT = {
  added: (at, name) => `Reply ${at} added “${name}”.`,
  unknown: (at, name) => `Reply ${at} mentioned “${name}”, which is not recorded here, so it was left out.`,
  full: (at, name) => `Reply ${at} tried to add “${name}” while ${REPUTATION_LIMITS.records} records were already kept. Remove some you no longer need.`,
  groups: (at, name) => `Reply ${at} named ${name} while ${REPUTATION_LIMITS.audiences} audiences were already kept. Remove one you no longer need.`,
  replaced: at => `Reply ${at} changed after your last edit. Its reports were already counted, so they are not counted again.`,
};
const note = text => `<p class="rp-preview-note">${icon('info')}<span>${text}</span></p>`;
function storyStatus(state, view) {
  if (!state.host) return note('In a chat with the Radiance Within preset selected, each story reply receives this. This page shows sample records.');
  if (state.host.releaseStatus?.state === 'not-selected') return note('Fame & Infamy is on, but the Radiance Within preset is not selected in SillyTavern, so story replies do not receive it yet.');
  const asks = tracking(state) && view.started === false ? ' The next one writes down what people already know about you.' : '';
  const lines = [tracking(state) ? `Story replies receive this and may report changes${view.lastUpdate != null ? `: the last one in reply ${view.lastUpdate}` : ''}.${asks}` : 'Story replies receive this. Only you change it.'];
  const last = view.events.at(-1);
  // Said while it is news: not once a later reply changed something else.
  if (last && last.at >= (view.lastUpdate ?? 0)) lines.push(EVENT_TEXT[last.kind](last.at, last.name));
  if (view.dropped) lines.push(`${view.dropped} ${view.dropped === 1 ? 'line was' : 'lines were'} left out: about something not recorded here, without a group that heard it, or unreadable.`);
  return note(esc(lines.join(' ')));
}
function storyCard(state, view) {
  const told = tracking(state);
  const trackingRow = `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story spread word of you</span><p>Deeds that get around, rumors, news, bounties, public roles and nicknames are added here, with who told it and who heard it. Word reaches another group only when someone in the story carries it there. How one person feels about you stays in Bonds.</p></div><button type="button" class="switch ${told ? 'on' : ''}" role="switch" aria-checked="${told}" aria-label="Let the story spread word of you" data-action="reputation:tracking"><span></span></button></div>`;
  const noticeRow = (side, label, copy) => `<div class="setting-row"><div class="setting-copy"><span class="setting-label">${label}</span><p>${copy}</p></div><button type="button" class="switch ${noticesOn(state, side) ? 'on' : ''}" role="switch" aria-checked="${noticesOn(state, side)}" aria-label="${label}" data-action="reputation:notices" data-side="${side}" ${told ? '' : 'disabled'}><span></span></button></div>`;
  const noticeRows = noticeRow('fame', 'Fame notices', 'A green notice under a reply when people think better of you for it: a new title or nickname, good deeds and rumors that get around, a public tie, or a bounty that criminals or enemies put on you.')
    + noticeRow('infamy', 'Infamy notices', 'A red notice under a reply when people think worse of you for it: a new title or nickname, deeds and bad rumors that get around, a bad deed that only those who wanted it know of, a tie they condemn, or a bounty of the law.');
  return card('Story tracking', '', trackingRow + noticeRows + storyStatus(state, view) + `<div class="s-card-actions">${button(`${icon('eye')} See what the AI receives`, 'prompt', '', 'btn secondary')}${told && view.started !== false ? button(`${icon('refresh')} Let the story fill in what is missing`, 'refill', '', 'btn') : ''}</div>`, 'rp-story-card');
}
// Who wrote a record down, and everything that changed since, newest first.
const origin = record => record.by === 'story' ? `From the story${Number.isSafeInteger(record.at) ? record.at < 0 ? ', in the chat before' : `, reply ${record.at}` : ''}` : 'Added by you';
function recordHistory(record, audiences) {
  if (!record.log?.length) return '';
  const rows = [...record.log].reverse().map(entry => `<li><span>${esc(logText(entry.text, audiences))}</span><small>${Number.isSafeInteger(entry.at) ? placeText(entry.at) : 'Changed by you'}${entry.reason ? ` · ${esc(entry.reason.charAt(0).toUpperCase() + entry.reason.slice(1))}` : ''}</small></li>`).join('');
  return `<section class="rp-detail-history"><h3>What changed</h3><ul class="w-log">${rows}<li><span>${esc(origin(record))}</span></li></ul></section>`;
}
const logged = (record, text, reason = '') => [...(record.log ?? []), { text, ...(reason ? { reason: reason.slice(0, 200) } : {}) }].slice(-REPUTATION_LIMITS.log);

// What an open editor depends on. News about anything else, such as a story
// reply that arrives meanwhile, does not cost you what you typed.
function snapshot(api, type, target = {}) {
  const audiences = getReputationAudiences(api.state), records = getReputationRecords(api.state), group = type.startsWith('audience') || type === 'nickname';
  return JSON.stringify([
    audiences.find(item => item.id === (group ? target.id : getActiveReputationAudience(api.state)?.id)) ?? null,
    group ? type === 'audience-remove' && records.filter(item => item.audienceIds.includes(target.id)).map(item => item.id) : records.find(item => item.id === target.id) ?? null,
    type === 'subject' ? subject(api.state) : '',
  ]);
}
function draftStamp(api, type, target = {}) {
  drafts.clear();
  const token = `rp_draft_${++draftSequence}`;
  drafts.set(token, { type, target: clone(target), epoch, contextVersion, audienceId: getActiveReputationAudience(api.state)?.id || '', snapshot: snapshot(api, type, target) });
  return `data-reputation-form="${esc(type)}" data-draft="${token}"`;
}
function checkedDraft(api, el, type) {
  const form = formFor(el, type), draft = drafts.get(form?.dataset?.draft);
  if (!form || !draft || draft.type !== type || draft.epoch !== epoch || draft.contextVersion !== contextVersion || draft.audienceId !== (getActiveReputationAudience(api.state)?.id || '') || draft.snapshot !== snapshot(api, type, draft.target)) {
    throw new TypeError('This view changed while the editor was open. Open it again to keep the latest public records.');
  }
  return { form, draft };
}
function finish(api, message = '', close = true) {
  drafts.clear();
  if (close) api.closeModal();
  api.changed(); api.render(); if (message) api.toast(message);
}
function activeAudience(api, requestedId = '') {
  const audience = getActiveReputationAudience(api.state);
  if (!audience || requestedId && audience.id !== requestedId) { api.toast('Choose this audience again before making changes.'); return null; }
  return audience;
}
function activeRecord(api, id, audienceId = '') {
  const audience = activeAudience(api, audienceId);
  if (!audience) return null;
  const record = reputationView(api.state, audience.id).records.find(item => item.id === id);
  if (!record) api.toast('That public record is not available for the selected audience.');
  return record || null;
}
// Event IDs shared by more than one record, refreshed on every page render.
let renderLinks = new Set();
function sourceMeta(record, audiences) {
  const reach = audiences.filter(audience => record.audienceIds.includes(audience.id)).map(audience => audience.name);
  return `<div class="rp-record-meta"><span>${icon('users')}${esc(record.source.name)}</span>${record.storyDate ? `<span>${icon('clock')}${esc(record.storyDate)}</span>` : ''}${renderLinks.has(record.eventId) ? `<span class="rp-linked-chip">${icon('link')}Same event as another record</span>` : ''}</div><div class="rp-reach" title="${esc(reach.join(', '))}">${icon('globe')}Known to ${esc(reach.slice(0, 2).join(' · '))}${reach.length > 2 ? ` <span>+${reach.length - 2} more</span>` : ''}</div>`;
}
// What the public makes of it, beside what this audience does.
const publicChip = record => record.public ? `<span class="rp-impact is-${record.public === 'good' ? 'positive' : 'negative'}">${record.public === 'good' ? 'Good' : 'Bad'} deed</span>` : '';
const impactRow = (record, chip) => record.public ? `<div class="rp-impacts">${chip}${publicChip(record)}</div>` : chip;
function recordCard(record, audience, audiences, compact = false) {
  const kind = KINDS[record.kind], bounty = record.kind === 'bounty' ? record.bounty : null;
  return `<article class="rp-record ${compact ? 'is-compact' : ''} rp-kind-${esc(record.kind)} ${record.certainty === 'debunked' ? 'is-debunked' : ''}"><div class="rp-record-top"><span class="rp-kind-label">${icon(kind.icon)}${esc(kind.label)}</span>${certaintyBadge(record)}</div><h3>${button(esc(record.title), 'record-detail', attrs(audience, record), 'rp-record-title')}</h3>${bounty ? `<div class="rp-bounty-value"><strong>${esc(money(bounty.amount, bounty.currency))}</strong><span class="rp-status is-${esc(bounty.status)}">${esc(labelFor(BOUNTY_STATUSES, bounty.status))}</span></div>` : ''}${record.summary ? `<p class="rp-record-summary">${esc(record.summary)}</p>` : ''}${record.kind === 'deed' ? impactRow(record, `<span class="rp-impact is-${esc(record.impact)}">${esc(labelFor(IMPACTS, record.impact))} · ${esc(labelFor(SIGNIFICANCE, record.significance))}</span>`) : ''}${sourceMeta(record, audiences)}<div class="rp-record-foot">${button('Source & reach', 'record-detail', `${attrs(audience, record)} aria-label="Source and reach: ${esc(record.title)}"`, 'rp-text-button')}<span>${bounty ? 'Notice ≠ proof of guilt · ' : record.attribution === 'alleged' ? 'Identity alleged · ' : ''}${esc(origin(record))}${record.log?.length ? ` · ${plural(record.log.length, 'change')}` : ''}</span></div></article>`;
}
function emptyState(symbol, title, copy, action = '', compact = false) {
  return `<div class="rp-empty ${compact ? 'is-compact' : ''}"><span>${icon(symbol)}</span><h3>${esc(title)}</h3><p>${esc(copy)}</p>${action}</div>`;
}
function sectionHeading(title, subtitle = '', action = '') {
  return `<header class="rp-section-heading"><div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>${action}</header>`;
}
// Everything the page shows is counted from the same checked records, once for all audiences.
function viewsOf(state) {
  const audiences = getReputationAudiences(state), records = getReputationRecords(state), all = standings(audiences, records, state.host?.reputation?.now ?? ''), made = new Map();
  const of = audience => { if (!made.has(audience.id)) made.set(audience.id, audienceView(audiences, audience, records.filter(record => record.audienceIds.includes(audience.id)), all)); return made.get(audience.id); };
  return { audiences, records, all, of, get world() { return all.world; } };
}
// An organization has a view of you of its own, and criminals nothing but that.
const hasStanding = view => !view.judges || (view.isOrganization && !view.isWorld);
const FAR_TITLES = { fame: `${FAME_TITLES[2]} or higher`, infamy: `${INFAMY_TITLES[2]} or worse` };
const shortList = (names, most) => names.length > most ? `${names.slice(0, most).join(', ')} and ${names.length - most} more` : names.join(', ');
// What the whole world's view rests on, or how far it is from having one. names: with who and what.
function worldBasis(world, side, names = true) {
  const places = world.places[side], legends = world.legends.filter(record => worldSide(record) === side), who = names && places.length ? `: ${shortList(places.map(group => group.name), 6)}` : '';
  const hold = `${places.length === 1 ? 'settlement holds' : 'settlements hold'} you at ${FAR_TITLES[side]}${who}`;
  if (!(world[side] > 0)) return places.length ? `${places.length} of ${WORLD_AFTER} settlements ${places.length === 1 ? 'holds' : 'hold'} you at ${FAR_TITLES[side]}${who}` : `No settlement holds you at ${FAR_TITLES[side]} yet`;
  return [legends.length ? `From ${legends.length === 1 ? 'an extraordinary deed' : `${legends.length} extraordinary deeds`}${names ? `: ${shortList(legends.map(record => `“${record.title}”`), 3)}` : ''}` : '', places.length >= WORLD_AFTER ? `${places.length} ${hold}` : ''].filter(Boolean).join('. ');
}
// How many titles this audience's view has lost since anything notable happened. One that is gone already, or that an
// extraordinary deed holds up, loses none.
function fadedTitles(views, view) {
  const { fade } = views.all, before = [...fade.before];
  if (!fade.gone) return {};
  for (let index = before.length, rest = fade.gone - fade.after; rest > 0 && index-- > 0;) { rest -= before[index]; before[index] = 0; }
  const full = { ...fade, before, after: 0 }, then = view.isWorld ? worldStanding(views.audiences, views.records, full) : scoresOf(views.records, view.audience, full);
  const lost = (was, now) => Math.max(0, titleRank(Math.abs(was)) - titleRank(Math.abs(now)));
  return { fame: lost(then.fame, view.fameScore), infamy: lost(then.infamy, view.infamyScore), standing: then.standing * view.standingScore < 0 ? 0 : lost(then.standing, view.standingScore) };
}
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four'];
function fadeLine(view, lost, word = 'lower') {
  if (!(lost > 0)) return '';
  // The last report may have no date to count from.
  const least = view.faded * FADE_DAYS, days = view.quiet >= least ? view.quiet : `at least ${least}`;
  return `Nothing notable for ${days} days: ${COUNT_WORDS[lost] ?? lost} ${lost === 1 ? 'title' : 'titles'} ${word}.`;
}
// Fame and Infamy read as titles. The preview weights still choose the title;
// the help explains what earns each one, so no number or bar is shown.
function titleCard(title, label, basis, tone, symbol, earned, faded = '') {
  return `<article class="rp-score-card rp-title-card is-${tone} ${earned ? 'is-earned' : ''}"><div class="rp-score-label">${icon(symbol)}${title}${tone === 'standing' ? '' : '<span>Title here</span>'}</div><strong class="rp-title-value">${esc(label)}</strong><p class="rp-title-basis">${esc(basis)}</p>${faded ? `<p class="rp-title-basis">${esc(faded)}</p>` : ''}</article>`;
}
// other: deeds this audience admires or condemns while the public does not.
const deedBasis = (count, word, other, title) => count ? `From ${plural(count, 'confirmed deed')} known here` : other ? `Nothing known here brings you ${title}` : `No ${word} deeds known here`;
function standingBasis({ likedDeeds, dislikedDeeds }) {
  const parts = [likedDeeds ? plural(likedDeeds, 'admired deed') : '', dislikedDeeds ? plural(dislikedDeeds, 'condemned deed') : ''].filter(Boolean);
  return parts.length ? `From ${parts.join(' and ')} known here` : 'No admired or condemned deeds known here';
}
function summaryCards(views, view) {
  const { audience } = view, total = view.bountyTotals.length ? view.bountyTotals.map(item => money(item.amount, item.currency)).join(' · ') : 'No confirmed active notices', faded = fadedTitles(views, view);
  const fameBasis = view.isWorld ? worldBasis(views.world, 'fame', false) : deedBasis(view.fameDeeds, 'admired', view.likedDeeds, 'Fame'), infamyBasis = view.isWorld ? worldBasis(views.world, 'infamy', false) : deedBasis(view.infamyDeeds, 'condemned', view.dislikedDeeds, 'Infamy');
  const cards = [
    ...(view.judges ? [titleCard('Fame', view.fameLabel, fameBasis, 'fame', 'spark', view.fameScore > 0, fadeLine(view, faded.fame)), titleCard('Infamy', view.infamyLabel, infamyBasis, 'infamy', 'moon', view.infamyScore > 0, fadeLine(view, faded.infamy))] : []),
    ...(hasStanding(view) ? [titleCard('Standing with them', view.standingLabel, standingBasis(view), 'standing', 'users', view.standingScore !== 0, fadeLine(view, faded.standing, view.standingScore < 0 ? 'milder' : 'lower'))] : []),
    `<article class="rp-score-card rp-bounty-summary ${view.activeBounties.length ? 'has-bounty' : ''}"><div class="rp-score-label">${icon('flag')}Bounties<span>Confirmed notices</span></div><div class="rp-bounty-count"><strong>${view.activeBounties.length}</strong><span>active</span></div><p class="rp-bounty-total">${esc(total)}</p>${button('View notices', 'tab', `${attrs(audience)} data-panel="bounties"`, 'rp-text-button')}</article>`,
  ];
  return `<div class="rp-summary-grid${cards.length === 3 ? '' : ` has-${cards.length}`}">${cards.join('')}</div>`;
}
function publicTie(record, audience) {
  const profile = record.profile, symbol = profile.type === 'family' ? 'heart' : profile.type === 'occupation' ? 'book' : 'link';
  return `<article class="rp-public-tie"><span class="rp-tie-symbol">${icon(symbol)}</span><div><span class="rp-eyebrow">${esc(labelFor(PROFILE_TYPES, profile.type))}</span><h3>${button(esc(profile.name), 'record-detail', attrs(audience, record), 'rp-record-title')}</h3>${profile.organization && !`${profile.name} ${profile.relation}`.toLowerCase().includes(profile.organization.toLowerCase()) ? `<p>${esc(profile.organization)}</p>` : ''}<p>${esc(profile.relation)}</p><span class="rp-tie-source">${record.source.name === 'Common knowledge' ? 'Common knowledge' : `Known through ${esc(record.source.name)}`}</span><div class="rp-tie-proof">${certaintyBadge(record)}${button('Source & reach', 'record-detail', `${attrs(audience, record)} aria-label="Source and reach: ${esc(record.title)}"`, 'rp-text-button')}</div></div></article>`;
}
function renderOverview(views, view) {
  const { audiences } = views, audience = view.audience, feats = view.knownFeats.slice(0, 3), reports = view.records.filter(record => ['rumor', 'news'].includes(record.kind)).slice().reverse().slice(0, 3);
  return `${summaryCards(views, view)}<div class="rp-overview-columns"><section class="reputation-panel">${sectionHeading('What you’re known for', 'Confirmed deeds that reached this audience.', button('All deeds', 'tab', `${attrs(audience)} data-panel="deeds"`, 'rp-text-button'))}<div class="rp-record-list">${feats.length ? feats.map(record => recordCard(record, audience, audiences, true)).join('') : emptyState('spark', 'No confirmed feats here', 'A deed becomes part of your reputation only when it can be attributed and reported.', '', true)}</div></section><aside class="rp-overview-side"><section class="reputation-panel">${sectionHeading('Your public ties', 'Only the connections known here.', button('View all', 'tab', `${attrs(audience)} data-panel="ties"`, 'rp-text-button'))}<div class="rp-tie-list">${view.publicProfile.length ? view.publicProfile.slice(0, 3).map(record => publicTie(record, audience)).join('') : '<p class="rp-inline-empty">No occupation, family ties or connections have been established publicly.</p>'}</div></section><section class="rp-knowledge-card">${icon('eye')}<h3>Known here, not everywhere</h3><p>Reputation follows reports, witnesses and evidence. Other places may know a different story.</p>${button('How knowledge spreads', 'knowledge', '', 'rp-text-button')}</section></aside></div><section class="reputation-panel rp-circulating">${sectionHeading('What people are saying', 'News and uncertain claims stay distinct.', button('All reports', 'tab', `${attrs(audience)} data-panel="reports"`, 'rp-text-button'))}<div class="rp-report-grid">${reports.length ? reports.map(record => recordCard(record, audience, audiences, true)).join('') : emptyState('message', 'Nothing circulating here', 'No public rumors or news have reached this audience.', '', true)}</div></section>`;
}
function renderTab(tab, views, view) {
  const { audiences } = views, audience = view.audience;
  if (tab === 'overview') return renderOverview(views, view);
  if (tab === 'deeds') return `<section class="reputation-panel">${sectionHeading('Known deeds', 'How this audience regards your confirmed actions.', button(icon('plus') + ' Record deed', 'record-new', `${attrs(audience)} data-kind="deed"`, 'btn btn-sm'))}<div class="rp-feed-grid">${view.byKind.deed.length ? view.byKind.deed.slice().reverse().map(record => recordCard(record, audience, audiences)).join('') : emptyState('spark', 'A reputation still unwritten', 'Unwitnessed or unshared actions do not appear in this list.')}</div></section>`;
  if (tab === 'reports') {
    const reports = view.records.filter(record => ['rumor', 'news'].includes(record.kind)).slice().reverse();
    return `<section class="reputation-panel">${sectionHeading('Rumors & news', 'What is circulating, what is disputed, and what has been corrected.', button(icon('plus') + ' Add report', 'add-menu', attrs(audience), 'btn btn-sm'))}<div class="rp-feed-grid">${reports.length ? reports.map(record => recordCard(record, audience, audiences)).join('') : emptyState('message', 'No reports here yet', 'Rumors need a source and a path to this audience, just like other public information.')}</div></section>`;
  }
  if (tab === 'bounties') return `<section class="reputation-panel">${sectionHeading('Bounty notices', 'A posted accusation is not proof that the deed happened.', button(icon('plus') + ' Add notice', 'record-new', `${attrs(audience)} data-kind="bounty"`, 'btn btn-sm'))}<div class="rp-bounty-rule">${icon('info')}Only confirmed, active notices are included in the overview. Different currencies stay separate.</div><div class="rp-feed-grid">${view.byKind.bounty.length ? view.byKind.bounty.slice().reverse().map(record => recordCard(record, audience, audiences)).join('') : emptyState('shield', 'No bounty notices known here', 'No active or historical notice has been recorded for this audience.')}</div></section>`;
  return `<section class="reputation-panel">${sectionHeading('Public occupation & connections', 'What people can reasonably know about your place in the world.', button(icon('plus') + ' Add public tie', 'record-new', `${attrs(audience)} data-kind="profile"`, 'btn btn-sm'))}<div class="rp-public-groups">${PROFILE_TYPES.map(type => { const records = view.publicProfile.filter(record => record.profile.type === type.id); return `<section><h3 class="rp-profile-group-title">${esc(type.label)}</h3>${records.length ? records.map(record => publicTie(record, audience)).join('') : '<p class="rp-inline-empty">Not publicly established here.</p>'}</section>`; }).join('')}</div><p class="rp-profile-note">${icon('lock')}Private family, character-card and Notebook details are not copied into this view.</p></section>`;
}
function audienceMenu(views, audience) {
  const label = `Audience: ${audience.name}. Change audience`;
  const items = views.audiences.map(item => button(`<span><strong>${esc(item.name)}</strong><small>${esc(views.of(item).recognitionLabel)}</small></span>${item.id === audience.id ? icon('check') : ''}`, 'audience-select', `data-audience-id="${esc(item.id)}" aria-pressed="${item.id === audience.id}"`, 'rp-menu-item')).join('');
  return `<details class="rp-audience-menu"><summary class="rp-audience-picker" aria-label="${esc(label)}" title="${esc(audience.name)}"><span class="rp-picker-name">${esc(audience.name)}</span>${icon('down')}</summary><div class="rp-menu" role="group" aria-label="Audiences">${items}${button(`${icon('settings')}<span>Manage audiences</span>`, 'audiences', 'aria-haspopup="dialog"', 'rp-menu-item rp-menu-manage')}</div></details>`;
}
// What they call you, with the button to write, change or remove it. group: none while nobody has written down what
// the whole world thinks.
function nicknameLine(views, group = null) {
  const text = group?.nickname?.text, world = !group || isWorld(group), whom = group?.name ?? 'The whole world', data = `data-id="${esc(group?.id ?? '')}"`;
  if (text) return `<div class="rp-called"><span>${world ? 'People everywhere' : 'They'} call you “${esc(text)}”</span>${button(icon('pen'), 'nickname-edit', `${data} aria-label="Edit the nickname: ${esc(whom)}" title="Edit nickname" aria-haspopup="dialog"`, 'rp-identity-edit')}</div>`;
  return (world ? views.world.open : isSettlement(group)) ? `<div class="rp-called">${button('Give a nickname', 'nickname-edit', `${data} aria-label="Give a nickname: ${esc(whom)}" aria-haspopup="dialog"`, 'rp-text-button')}</div>` : '';
}
// What the whole world thinks, or how far it is from knowing you.
function worldCard(views, active) {
  const { world } = views, group = views.audiences.find(isWorld), [fame, infamy] = [world.places.fame.length, world.places.infamy.length], titles = { fame: FAME_TITLES, infamy: INFAMY_TITLES };
  const lines = world.open ? ['fame', 'infamy'].filter(side => world[side] > 0).map(side => `<span class="rp-world-line"><span class="is-${side}">${side === 'fame' ? 'Fame' : 'Infamy'}: ${esc(titles[side][titleRank(world[side])])}</span> ${esc(worldBasis(world, side))}.</span>`).join('')
    : `<span class="rp-world-line">${esc(fame || infamy ? worldBasis(world, infamy > fame ? 'infamy' : 'fame') : `It takes ${WORLD_AFTER} settlements that respect or distrust you, or one extraordinary deed that people know was yours`)}.</span>`;
  const body = `<strong>${icon('globe')}<span>${world.open ? 'The whole world knows you' : 'The whole world does not know you yet'}</span></strong>${lines}`, isActive = !!group && group.id === active.id;
  return `<section class="rp-world ${isActive ? 'is-active' : ''}" aria-label="The whole world">${group ? button(body, 'audience-select', `data-audience-id="${esc(group.id)}" aria-pressed="${isActive}"`, 'rp-world-view') : `<div class="rp-world-view">${body}</div>`}${nicknameLine(views, group)}</section>`;
}
// Every audience at a glance, so a reader sees at once who knows nothing.
function acrossAudiences(views, active) {
  if (views.audiences.length < 2) return '';
  const items = views.audiences.filter(item => !isWorld(item)).map(item => {
    const view = views.of(item);
    const titles = [view.fameScore > 0 ? `<span class="is-fame">${esc(view.fameLabel)}</span>` : '', view.infamyScore > 0 ? `<span class="is-infamy">${esc(view.infamyLabel)}</span>` : '', hasStanding(view) && view.standingScore ? `<span>Standing: ${esc(view.standingLabel)}</span>` : ''].join('');
    return button(`<strong>${esc(item.name)}</strong><small>${esc(view.recognitionLabel)}</small><span class="rp-across-titles">${titles || `<span>${!view.judges ? esc(view.standingLabel) : view.fameDeeds + view.infamyDeeds > 0 ? FORGOTTEN : 'No fame or infamy yet'}</span>`}</span>${view.nickname ? `<span class="rp-across-nickname">“${esc(view.nickname)}”</span>` : ''}`, 'audience-select', `data-audience-id="${esc(item.id)}" aria-pressed="${item.id === active.id}"`, `rp-across-item ${item.id === active.id ? 'is-active' : ''}`);
  }).join('');
  return `<section class="rp-across" aria-labelledby="rp-across-heading"><h2 id="rp-across-heading" class="rp-across-heading">${icon('globe')}Across audiences</h2><div class="rp-across-list">${items}</div></section>`;
}
function recognitionBasis(view, world) {
  if (view.isWorld && world.open && !view.recognitionEvents) return world.legends.length ? 'From an extraordinary deed' : `From ${Math.max(world.places.fame.length, world.places.infamy.length)} settlements`;
  if (view.recognitionEvents) return `From ${plural(view.recognitionEvents, 'confirmed public event')}`;
  return view.recognitionLabel === 'Only unconfirmed reports' ? 'Rumors only, nothing confirmed' : 'No confirmed public events';
}
export function renderReputation(stored) {
  const told = fameView(stored), state = withStory(stored, told), settings = storyCard(stored, told);
  const views = viewsOf(state), audience = getActiveReputationAudience(state), view = audience && views.of(audience);
  renderLinks = new Set([...eventGroups(views.records)].filter(([, members]) => members.length > 1).map(([eventId]) => eventId));
  const actions = `<div class="rp-toolbar-actions">${button(icon('help'), 'knowledge', 'aria-label="How reputation knowledge works" title="Knowledge rules"', 'rp-square-button')}${button(icon('plus') + ' <span>Record <span class="rp-wide-only">public </span>update</span>', 'add-menu', `${attrs(audience)} ${audience ? '' : 'disabled'}`, 'btn btn-sm btn-primary')}</div>`;
  const recognition = audience ? `<div class="rp-recognition"><span>Recognition here</span><strong>${esc(view.recognitionLabel)}</strong><small>${esc(recognitionBasis(view, views.world))}</small></div>` : '';
  const header = `<div class="rp-toolbar rp-header"><div class="rp-audience-heading"><span class="rp-person-symbol">${icon('user')}</span><div><div class="rp-header-name-row"><h2 class="rp-header-name">${esc(displayName(state))}</h2>${button(icon('pen'), 'subject-edit', 'aria-label="Edit your public name" title="Edit public name"', 'rp-identity-edit')}${badge(state.nativeMode ? 'Active chat' : 'Local preview')}</div><div class="rp-seen-by"><span>as seen by</span>${audience ? audienceMenu(views, audience) : `<span class="rp-no-audience-label">no audience yet</span>`}</div>${audience ? nicknameLine(views, audience) : ''}</div></div>${recognition}${actions}</div>${audience?.description ? `<p class="rp-audience-desc">${icon('info')}<span>${esc(audience.description)}</span></p>` : ''}`;
  const waiting = !!stored.host && tracking(stored) && told.started === false;
  if (!audience) return `<div class="rp-workspace">${settings}${header}<section class="reputation-panel rp-no-audience">${emptyState('users', 'Who knows your story?', waiting ? 'The next story reply writes down what people already know about you. You can also add a community, faction or social circle yourself.' : tracking(stored) && stored.host ? 'No group has heard of you yet. The story adds one when word of you gets around, or you can add a community, faction or social circle yourself.' : 'Add a community, faction or social circle to begin. Reputation stays with the audiences that actually receive it.', button(icon('plus') + ' Add audience', 'audience-new', '', 'btn btn-primary'))}</section></div>`;
  const active = tabFor(audience), prefix = `reputation-${audience.id}`;
  const counts = { deeds: view.byKind.deed.length, reports: view.byKind.rumor.length + view.byKind.news.length, bounties: view.byKind.bounty.length, ties: view.byKind.profile.length };
  const tabLabel = tab => `${esc(tab.label)}${Object.hasOwn(counts, tab.id) ? `<span class="rp-tab-count" aria-label="${counts[tab.id]} ${counts[tab.id] === 1 ? 'record' : 'records'}">${counts[tab.id]}</span>` : ''}`;
  return `<div class="rp-workspace">${settings}${header}${worldCard(views, audience)}${acrossAudiences(views, audience)}<div class="reputation-tabs" role="tablist" aria-label="Reputation sections">${TAB_OPTIONS.map(tab => button(tabLabel(tab), 'tab', `${attrs(audience)} data-panel="${tab.id}" role="tab" id="${prefix}-tab-${tab.id}" aria-controls="${prefix}-panel-${tab.id}" aria-selected="${active === tab.id}" tabindex="${active === tab.id ? '0' : '-1'}"`, 'reputation-tab')).join('')}</div><div class="rp-tab-content">${TAB_OPTIONS.map(tab => `<div id="${prefix}-panel-${tab.id}" role="tabpanel" aria-labelledby="${prefix}-tab-${tab.id}" tabindex="0" ${active === tab.id ? '' : 'hidden'}>${active === tab.id ? renderTab(tab.id, views, view) : ''}</div>`).join('')}</div><footer class="rp-footer"><span>${icon('eye')}Only information that reached this audience</span></footer></div>`;
}

// The audience menu is a native disclosure; close it on an outside click.
globalThis.document?.addEventListener?.('click', event => {
  for (const menu of globalThis.document.querySelectorAll('.rp-audience-menu[open]')) if (!menu.contains(event.target)) menu.open = false;
});

function openKnowledge(api) {
  drafts.clear();
  api.modal({ title: 'How reputation becomes known', body: `<div class="rp-knowledge-guide"><p>The story reports what gets around, and you can add or correct it. Either way, an audience knows something only when a source vouches for it and someone carried it there.</p><ol><li><strong>Someone can know it.</strong> An identified witness, verified evidence or an official record establishes an account. Your own claim starts as a claim.</li><li><strong>The account reaches people.</strong> A conversation, notice, news report or other established channel carries it to specific audiences.</li><li><strong>Those people form a view.</strong> Different communities may admire or condemn the same action. Knowing a story locally does not make it world knowledge.</li></ol><div class="rp-knowledge-example">${icon('lock')}<p>Slaying a dragon alone is not automatically a famous feat. A later discovery or verified trophy can become evidence, but it still needs attribution and a reported path to an audience.</p></div><p><strong>Rumors stay uncertain.</strong> Disputed and debunked claims stay labeled. A confirmed bounty only confirms the notice exists, not guilt. Private family ties and Notebook secrets do not become public automatically.</p><p><strong>Organizations have a standing with you.</strong> It is what a faction, a circle or a household thinks of your deeds, apart from what the public makes of them. Killing someone for a gang pleases the gang and is still a bad deed. Criminals have only this standing, no Fame or Infamy.</p><p><strong>The whole world can come to know you.</strong> That takes ${WORLD_AFTER} settlements that hold you at ${FAR_TITLES.fame}, or at ${FAR_TITLES.infamy}, or one extraordinary deed that people know was yours.</p><p><strong>Titles fade.</strong> While you do nothing notable, every title falls by one after each ${FADE_DAYS} story days. Your deeds stay listed, and what an extraordinary deed brought never falls below ${FAME_TITLES[2]} or ${INFAMY_TITLES[2]}. Without story dates nothing fades.</p><p><strong>A settlement can give you a nickname.</strong> It has one at a time, good or bad. The whole world can give you one too once it knows you. You can write, change or remove it.</p><details><summary>How titles are earned</summary><p>Each confirmed deed counts ${WEIGHTS.minor}, ${WEIGHTS.notable}, ${WEIGHTS.major} or ${WEIGHTS.legendary} points for minor, notable, major or extraordinary significance, up to 100. Admired deeds count toward Fame and condemned deeds toward Infamy. Divisive and neutral deeds count toward neither. The two never cancel out. For an organization they follow what the public makes of a deed, once that is said. Its standing with you is what it admires less what it condemns. Rumors, bounties, public ties and repeated news never add to any of them.</p><dl class="rp-title-ladder"><div><dt>Fame</dt><dd>Appreciated (1+), Respected (15+), Celebrated (40+), Renowned (70+)</dd></div><div><dt>Infamy</dt><dd>Questioned (1+), Distrusted (15+), Notorious (40+), Widely condemned (70+)</dd></div><div><dt>Standing</dt><dd>Useful or Doubted (1+), Trusted or Unwelcome (15+), Valued or Despised (40+), Honored or Hated (70+)</dd></div><div><dt>Recognition</dt><dd>Known to a few (1+), Known locally (15+), Well known (40+), Famous here (70+)</dd></div></dl><p>One notable admired deed makes you Appreciated; two make you Respected. Recognition counts each confirmed public event once, using its attention level, whether it is a deed, a news story, a notice or a public tie. It is not a share of the world's population. These rules check the source that is named; they can't tell whether the account is true.</p></details></div>`, footer: '<button class="btn btn-primary" data-action="close-modal">Understood</button>' });
}
function openAudiences(api) {
  drafts.clear();
  const audiences = getReputationAudiences(api.state), current = getActiveReputationAudience(api.state);
  api.modal({ title: 'Whose view are you seeing?', body: `<p class="rp-modal-intro">Choose a place, faction or circle. Each audience knows only the reports that reached it.</p><div class="rp-audience-list">${audiences.map(audience => `<article class="rp-audience-card"><div>${button(`<span class="rp-audience-card-icon">${icon(audience.kind === 'place' ? 'home' : audience.kind === 'faction' ? 'shield' : 'users')}</span><span><strong>${esc(audience.name)}</strong><small>${esc(labelFor(AUDIENCE_KINDS, audience.kind))}${['lawful', 'criminal'].includes(sideOf(audience)) ? ` · ${esc(labelFor(SIDE_OPTIONS, sideOf(audience)))}` : ''}</small></span>${current?.id === audience.id ? icon('check') : ''}`, 'audience-select', `data-audience-id="${esc(audience.id)}" aria-pressed="${current?.id === audience.id}"`, 'rp-audience-select')}${button(icon('pen'), 'audience-edit', `data-id="${esc(audience.id)}" aria-label="Edit ${esc(audience.name)}"`, 'rp-square-button')}</div>${audience.also?.length ? `<p class="j-known">Also ${esc(audience.also.join(', '))}</p>` : ''}${audience.description ? `<p>${esc(audience.description)}</p>` : ''}</article>`).join('') || '<p class="rp-inline-empty">No audiences yet.</p>'}</div>`, footer: `${button(icon('plus') + ' Add audience', 'audience-new', '', 'btn btn-primary')}<button class="btn" data-action="close-modal">Done</button>` });
}
// What counts while nobody has said which side they are on.
const SIDE_GUESS = { lawful: 'The name alone says lawful, so they count as lawful until the story or you say otherwise.', criminal: 'The name alone says criminal, so they count as criminals until the story or you say otherwise.', '': 'The name alone does not tell. The lorebook or the story can, or you choose it here.' };
const sideHint = name => `${SIDE_GUESS[sideByName(name)]} Criminals have only a standing with you, no Fame or Infamy.`;
function openAudienceEditor(api, audience = null) {
  api.modal({ title: audience ? 'Edit audience' : 'Add an audience', body: `<div class="rp-editor" data-guard-changes ${draftStamp(api, 'audience', { id: audience?.id || '' })}>${field('Audience name', input('name', audience?.name || '', 'maxlength="80" required placeholder="e.g. Northbridge residents"'))}${field('Audience type', select('kind', AUDIENCE_KINDS, audience?.kind || 'place'))}${field('Description (optional)', textarea('description', audience?.description || '', 400, 3, 'Who belongs to this group?'))}${audience && isWorld(audience) ? '' : field('Which side are they on?', select('side', SIDE_OPTIONS, audience?.side || ''), sideHint(audience?.name || ''))}${audience ? alsoField(audience) : ''}<p class="rp-editor-help">Adding an audience does not spread existing news to it. It hears of something when the story carries word there, or when you add it.</p></div>`, footer: `${audience ? button('Remove audience', 'audience-remove', `data-id="${esc(audience.id)}"`, 'btn btn-danger rp-modal-secondary') : ''}${audience && getReputationAudiences(api.state).length > 1 ? button('Join with…', 'audience-join', `data-id="${esc(audience.id)}"`, 'btn') : ''}${cancel}${button(audience ? 'Save audience' : 'Add audience', 'audience-save', '', 'btn btn-primary')}` });
}
// What they think of you when you write it, for a nickname that says the opposite: it stays until that changes.
function nicknameFor(api, group) {
  const views = viewsOf(api.state), side = leaning(isWorld(group) ? views.world : views.all.of(group));
  return side ? { for: side } : {};
}
// As much as the deed it is for: the story gives another one only for a greater deed, or once they turn on you.
function nicknameWeight(api, group) {
  const views = viewsOf(api.state), due = nicknameDue({ ...group, nickname: null }, views.records, views.all.of(group), views.world);
  return due ? due.weight : Math.max(0, ...views.records.filter(record => record.kind === 'deed' && (isWorld(group) || record.audienceIds.includes(group.id))).map(record => WEIGHTS[record.significance]));
}
function openNicknameEditor(api, group) {
  const has = group?.nickname?.text ? group.nickname : null, world = !group || isWorld(group), views = viewsOf(api.state), scores = world ? views.world : views.all.of(group), bad = has ? !has.good : scores.infamy > scores.fame;
  api.modal({ title: has ? 'Edit nickname' : 'Give a nickname', body: `<div class="rp-editor" data-guard-changes ${draftStamp(api, 'nickname', { id: group?.id || '' })}><div class="rp-editor-context">${icon(world ? 'globe' : 'home')}<span>${esc(world ? 'The whole world' : group.name)}</span></div>${field('What they call you', input('nickname', has?.text || '', `maxlength="${NICKNAME_MAX}" required placeholder="e.g. the Hero"`))}${field('How it speaks of you', select('good', [{ id: 'good', label: 'Well' }, { id: 'bad', label: 'Badly' }], bad ? 'bad' : 'good'))}${has?.why ? `<p class="rp-editor-help">They call you this for: ${esc(has.why)}</p>` : ''}<p class="rp-editor-help">${world ? 'People everywhere may call you this.' : 'Only they call you this. Other settlements have names of their own for you.'} The story keeps to it until you do something greater or they turn on you.</p></div>`, footer: `${has ? button('Remove', 'nickname-remove', '', 'btn btn-danger rp-modal-secondary') : ''}${cancel}${button('Save', 'nickname-save', '', 'btn btn-primary')}` });
}
function openSubjectEditor(api) {
  api.modal({ title: 'Your public name', body: `<div class="rp-editor" data-guard-changes ${draftStamp(api, 'subject')}>${field('Name or known alias', input('name', subject(api.state) === '{user}' ? '' : subject(api.state), 'maxlength="80" placeholder="You"'))}<p class="rp-editor-help">Leave it blank to show “You”. A known alias labels this page only. It does not reveal secret identities or rename people in other tools.</p></div>`, footer: cancel + button('Save name', 'subject-save', '', 'btn btn-primary') });
}
function openAddMenu(api, audience) {
  drafts.clear();
  api.modal({ title: 'Record a public update', body: `<p class="rp-modal-intro">What has reached <strong>${esc(audience.name)}</strong>? Choose the kind of public information.</p><div class="rp-add-options">${RECORD_KINDS.map(kind => { const info = KINDS[kind.id]; return button(`<span>${icon(info.icon)}</span><span><strong>${esc(info.label)}</strong><small>${esc(info.description)}</small></span>`, 'record-new', `${attrs(audience)} data-kind="${kind.id}"`, 'rp-add-option'); }).join('')}</div><p class="rp-editor-help">An unshared action stays out of reputation. Unverified claims belong in rumors, even if the player knows the truth.</p>`, footer: cancel });
}
// What the public can make something of.
const PUBLIC_KINDS = ['deed', 'rumor', 'news'];
function eventOptions(records, record) {
  const options = [{ id: '', label: 'Its own event' }];
  let selected = '';
  for (const [eventId, members] of eventGroups(records)) {
    const others = members.filter(item => item.id !== record?.id);
    if (!others.length) continue;
    const lead = others.find(item => item.kind === 'deed') || others[0];
    const title = lead.title.length > 60 ? `${lead.title.slice(0, 59)}…` : lead.title;
    options.push({ id: eventId, label: `${title} · ${KINDS[lead.kind].label}${others.length > 1 ? ` and ${others.length - 1} more` : ''}` });
    if (record?.eventId === eventId) selected = eventId;
  }
  return { options, selected };
}
function openRecordEditor(api, audience, kind, record = null) {
  const audiences = getReputationAudiences(api.state), records = getReputationRecords(api.state), info = KINDS[kind];
  if (!info) return;
  const confirmedOnly = ['deed', 'profile'].includes(kind), source = record?.source || {}, bounty = record?.bounty || {}, profile = record?.profile || {};
  const certainty = record?.certainty || (kind === 'rumor' ? 'unverified' : 'confirmed');
  const knowledgeOptions = kind === 'rumor' ? CERTAINTIES.filter(option => option.id !== 'confirmed') : confirmedOnly ? CERTAINTIES.filter(option => option.id === 'confirmed') : CERTAINTIES;
  const attributionOptions = confirmedOnly ? [{ id: 'identified', label: 'Identified as you' }] : [{ id: 'identified', label: 'Identified as you' }, { id: 'alleged', label: 'Only alleged to be you' }];
  const recipients = record?.audienceIds || [audience.id];
  const shared = !!record && record.audienceIds.length > 1 && record.audienceIds.includes(audience.id);
  const sharedNote = shared ? `<section class="rp-shared-note">${icon('users')}<div><p>Known to ${esc(plural(record.audienceIds.length, 'audience'))}. Changes apply to all of them unless you save a separate copy for ${esc(audience.name)}.</p>${field('Apply these changes to', select('scope', [{ id: 'all', label: `All ${record.audienceIds.length} audiences that know it` }, { id: 'only', label: `Only ${audience.name} (a separate copy of the same event)` }], 'all'))}<p class="rp-editor-help rp-scope-hint" hidden>The copy stays linked to the same event and is known only to ${esc(audience.name)}, so “Who heard it” and “Same event as” are locked.</p></div></section>` : '';
  const publicField = PUBLIC_KINDS.includes(kind) ? field('What the public makes of it', select('public', PUBLIC_VIEWS, record?.public || ''), 'This is apart from how this audience sees it: a gang can admire a killing that is a bad deed to everyone else.') : '';
  const significance = kind === 'deed'
    ? `<div class="form-grid">${field('How this audience sees it', select('impact', IMPACTS, record?.impact || 'positive'))}${field('Significance', select('significance', SIGNIFICANCE, record?.significance || 'notable'))}</div>${publicField}`
    : `<div class="form-grid">${field('How much attention it drew', select('significance', SIGNIFICANCE, record?.significance || 'minor'))}</div><p class="rp-editor-help">${ATTENTION_HELP}</p>${publicField}`;
  const typeFields = kind === 'bounty' ? `<section class="rp-editor-section"><h3>Notice details</h3><div class="form-grid">${field('Reward amount', input('amount', bounty.amount ?? 0, 'type="number" min="0" max="1000000000" step="0.01" required'))}${field('Currency', input('currency', bounty.currency || (record ? '' : getCurrencies(api.state)[0] || ''), `maxlength="40" required list="rp-currency-options" placeholder="e.g. ${esc(getCurrencies(api.state)[0] || 'silver')}"`) + currencyList(api.state, 'rp-currency-options'), currencyHint(api.state))}${field('Issuer', input('issuer', bounty.issuer || '', 'maxlength="120" required'))}${field('Jurisdiction', input('jurisdiction', bounty.jurisdiction || audience.name, 'maxlength="120" required'))}${field('Notice status', select('bountyStatus', BOUNTY_STATUSES, bounty.status || 'active'))}</div>${field('Terms / stated accusation', textarea('terms', bounty.terms || '', 600, 2, 'What does the notice actually ask for?'))}<p class="rp-editor-help">Confirming a notice does not confirm its accusation or add Infamy.</p></section>` : kind === 'profile' ? `<section class="rp-editor-section"><h3>The publicly known tie</h3><div class="form-grid">${field('Type', select('profileType', PROFILE_TYPES, profile.type || 'occupation'))}${field('Person, group or role', input('profileName', profile.name || '', 'maxlength="80" required placeholder="e.g. Caravan guide"'))}</div>${field('Public relationship / role', input('relation', profile.relation || '', 'maxlength="240" required placeholder="e.g. Licensed escort, partner, guild contact"'))}${field('Organization (optional)', input('organization', profile.organization || '', 'maxlength="80" placeholder="e.g. Northbridge Caravanners"'))}<p class="rp-editor-help">Use only ties this audience has learned about. Private family records are not imported here.</p></section>` : '';
  const events = eventOptions(records, record);
  api.modal({ title: record ? `Edit ${info.label.toLowerCase()}` : `Add ${info.label.toLowerCase()}`, size: 'wide', body: `<div class="rp-editor" data-guard-changes ${draftStamp(api, 'record', { id: record?.id || '', kind })}><div class="rp-editor-context">${icon(info.icon)}<span>${esc(info.label)} · ${esc(audience.name)}</span></div>${sharedNote}<section class="rp-editor-group"><h3>${icon(info.icon)}What happened</h3>${field('Headline', input('title', record?.title || '', 'maxlength="140" required placeholder="A short, clear title"'))}${field('What people know or claim', textarea('summary', record?.summary || '', 1600, 3, 'Describe the public account, without adding private facts.'))}<div class="form-grid">${field('Story date / time (optional)', input('storyDate', record?.storyDate || '', 'maxlength="80" placeholder="e.g. Day 12, morning"'))}${field('Certainty', select('certainty', knowledgeOptions, certainty))}</div>${significance}${typeFields}</section><section class="rp-editor-group"><h3>${icon('eye')}Who says so<span>Required</span></h3><div class="form-grid">${field('Source type', select('sourceKind', [{ id: '', label: 'Choose a source type' }, ...SOURCE_KINDS], source.kind || ''))}${field('Named source', input('sourceName', source.name || '', 'maxlength="80" required placeholder="Who witnessed, verified or reported it?"'))}</div>${field('What establishes this account?', textarea('sourceDetail', source.detail || '', 1200, 3, 'Describe the witness account, evidence, record or origin of the rumor.'))}<div class="form-grid">${field('How it spread', select('channel', [{ id: '', label: 'Choose how it spread' }, ...CHANNELS], source.channel || ''))}${field('Attribution', select('attribution', attributionOptions, record?.attribution || 'identified'))}</div><p class="rp-editor-help">A name, evidence and a communication route are required. No source, no public update. Hearsay or self-claims cannot confirm themselves.</p></section><section class="rp-editor-group"><h3>${icon('users')}Who heard it</h3><fieldset class="rp-recipient-options"><legend>Who has heard this?</legend><div>${audiences.map(item => `<label><input type="checkbox" name="audienceIds" value="${esc(item.id)}" ${recipients.includes(item.id) ? 'checked' : ''}><span>${esc(item.name)}</span></label>`).join('')}</div></fieldset>${field('Same event as', select('eventId', events.options, events.selected), 'Link repeated reports of one event, such as a news story about a known deed, so it is only counted once.')}</section></div>`, footer: `${record ? button('Remove record', 'record-remove', attrs(audience, record), 'btn btn-danger rp-modal-secondary') : ''}${cancel}${button(record ? 'Save public record' : 'Add public record', 'record-save', '', 'btn btn-primary')}` });
}
function openRecordDetails(api, audience, record) {
  drafts.clear();
  const audiences = getReputationAudiences(api.state).filter(item => record.audienceIds.includes(item.id));
  const linked = getReputationRecords(api.state).filter(item => item.eventId === record.eventId && item.id !== record.id);
  const extra = record.kind === 'bounty' ? `<section class="rp-detail-bounty"><strong>${esc(money(record.bounty.amount, record.bounty.currency))}</strong><span class="rp-status is-${esc(record.bounty.status)}">${esc(labelFor(BOUNTY_STATUSES, record.bounty.status))}</span><p>${esc(record.bounty.terms)}</p><dl><div><dt>Issued by</dt><dd>${esc(record.bounty.issuer)}</dd></div><div><dt>Jurisdiction</dt><dd>${esc(record.bounty.jurisdiction)}</dd></div></dl><p class="rp-editor-help">This records the notice. It does not establish guilt.</p></section>` : record.kind === 'profile' ? `<div class="rp-detail-tie"><span>${esc(labelFor(PROFILE_TYPES, record.profile.type))}</span><strong>${esc(record.profile.name)}</strong><p>${esc(record.profile.relation)}</p></div>` : '';
  const linkedHtml = linked.length ? `<div class="rp-detail-audiences rp-detail-linked"><span>Same event as</span>${linked.map(item => `<span class="rp-audience-chip">${esc(item.title)} · ${esc(KINDS[item.kind].label)}</span>`).join('')}</div>` : '';
  const correct = record.kind === 'deed' ? button('Dispute or debunk', 'record-correct', attrs(audience, record), 'btn') : '';
  api.modal({ title: record.title, body: `<div class="rp-record-details"><div class="rp-detail-badges"><span class="rp-kind-label">${icon(KINDS[record.kind].icon)}${esc(KINDS[record.kind].label)}</span>${certaintyBadge(record)}${record.kind === 'deed' ? `<span class="rp-impact is-${esc(record.impact)}">${esc(labelFor(IMPACTS, record.impact))}</span>` : ''}${publicChip(record)}</div>${record.summary ? `<p class="rp-detail-summary">${esc(record.summary)}</p>` : ''}${extra}<section class="rp-detail-source"><h3>Why this audience knows</h3><dl><div><dt>Source</dt><dd>${esc(record.source.name)}<small>${esc(labelFor(SOURCE_KINDS, record.source.kind))}</small></dd></div><div><dt>How it spread</dt><dd>${esc(labelFor(CHANNELS, record.source.channel))}</dd></div><div><dt>Attribution</dt><dd>${record.attribution === 'identified' ? 'Identified as you' : 'Alleged identity'}</dd></div>${record.storyDate ? `<div><dt>Story date</dt><dd>${esc(record.storyDate)}</dd></div>` : ''}<div><dt>Written down</dt><dd>${esc(origin(record))}</dd></div></dl><p>${esc(record.source.detail)}</p><div class="rp-detail-audiences"><span>Known to</span>${audiences.map(item => `<span class="rp-audience-chip">${esc(item.name)}</span>`).join('')}</div>${linkedHtml}</section>${recordHistory(record, getReputationAudiences(api.state))}</div>`, footer: `${button('Remove', 'record-remove', attrs(audience, record), 'btn btn-danger rp-modal-secondary')}${correct}${button(icon('pen') + ' Edit record', 'record-edit', attrs(audience, record), 'btn')}<button class="btn btn-primary" data-action="close-modal">Done</button>` });
}
function openCorrection(api, audience, record) {
  const names = getReputationAudiences(api.state).filter(item => record.audienceIds.includes(item.id)).map(item => item.name).join(', ');
  api.modal({ title: 'Dispute or debunk this deed', body: `<div class="rp-editor" data-guard-changes ${draftStamp(api, 'correct', { id: record.id })}><p class="rp-modal-intro"><strong>${esc(record.title)}</strong> moves to Rumors &amp; news with a label. Its source history stays, and it stops adding Fame or Infamy.</p>${field('What is the story now?', select('certainty', [{ id: 'disputed', label: 'Disputed: the account is challenged' }, { id: 'debunked', label: 'Debunked: shown to be false' }], 'disputed'))}${field('What changed (optional)', textarea('note', '', 400, 2, 'e.g. A second witness says the rescuer was someone else.'))}<p class="rp-editor-help">This changes the record for every audience that knew it: ${esc(names)}.</p></div>`, footer: cancel + button('Record correction', 'record-correct-confirm', attrs(audience, record), 'btn btn-primary') });
}
function openRemoval(api, type, target, title, body, buttonText) {
  api.modal({ title, body: `<div ${draftStamp(api, type, target)}><p>${body}</p></div>`, footer: cancel + button(buttonText, `${type}-confirm`, '', 'btn btn-danger') });
}
export async function handleReputationAction(name, el, host) {
  if (!name.startsWith('reputation:')) return false;
  const action = name.slice(11);
  // Everything below reads what the page shows; only `keep` and `host` write.
  const api = { ...host, state: withStory(host.state) };
  try {
    if (action === 'tracking') {
      // What the story already reported is kept when its updates are paused.
      const on = tracking(host.state);
      if (on) Object.assign(host.state.values, takenIn(host.state));
      host.state.values['reputation.tracking'] = !on;
      // Replies written while the story could not change it count for nothing.
      const missed = on ? [] : fameReplies(host.state).map(reply => reply.key);
      if (missed.length) host.state.values['reputation.absorbed'] = [...new Set([...get(host.state, 'reputation.absorbed', []), ...missed])].slice(-FAME_ABSORBED_MAX);
      finish(host, on ? 'Only you change Fame & Infamy now.' : 'The story can spread word of you again.', false); return true;
    }
    if (action === 'notices') {
      const side = el.dataset.side === 'fame' ? 'fame' : 'infamy', on = noticesOn(host.state, side);
      host.state.values[`reputation.${side}Notices`] = !on;
      finish(host, `${side === 'fame' ? 'Fame' : 'Infamy'} notices are ${on ? 'off' : 'on'}.`, false); return true;
    }
    if (action === 'refill') {
      // Everything so far is taken in, so only the next reply's answer counts as the new fill.
      Object.assign(host.state.values, takenIn(host.state), { 'reputation.filled': false, 'reputation.before': null, 'reputation.tailIndex': -1, 'reputation.tailKeys': [] });
      finish(host, 'The next story reply adds what people already know about you and is missing here. Nothing is removed.', false); return true;
    }
    if (action === 'prompt') {
      const v = host.state.values, text = famePrompt(fameView(host.state), { user: userName(host.state), tracking: tracking(host.state), bonds: bondsTracked(v), quests: questsTracked(v), abilities: systemOn(v, 'abilities') && v['abilities.tracking'] !== false, alias: alias(host.state), currencies: getCurrencies(host.state), lore: host.state.host?.reputation?.lore ?? {}, notices: noticesOn(host.state, 'fame') || noticesOn(host.state, 'infamy') });
      host.modal({ title: 'What the AI receives', size: 'wide', body: `${host.state.host ? '' : note('In a chat, each story reply receives this text. {{user}} becomes your persona’s name.')}${text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : note('No group has heard of you yet, and the story may not add any, so replies receive nothing.')}`, footer: '<button class="btn btn-primary" data-action="close-modal">Close</button>' });
      return true;
    }
    if (action === 'knowledge') { openKnowledge(api); return true; }
    if (action === 'audiences') { openAudiences(api); return true; }
    if (action === 'audience-new') { openAudienceEditor(api); return true; }
    if (action === 'audience-edit') { const audience = getReputationAudiences(api.state).find(item => item.id === el.dataset.id); if (audience) openAudienceEditor(api, audience); return true; }
    if (action === 'audience-select') {
      const audience = getReputationAudiences(api.state).find(item => item.id === el.dataset.audienceId);
      if (audience) { contextVersion++; host.state.values['reputation.activeAudienceId'] = audience.id; finish(host, `Viewing reputation among ${audience.name}.`); }
      return true;
    }
    if (action === 'nickname-edit') {
      const audiences = getReputationAudiences(api.state), group = el.dataset.id ? audiences.find(item => item.id === el.dataset.id) : audiences.find(isWorld);
      if (group || !el.dataset.id) openNicknameEditor(api, group); return true;
    }
    if (action === 'nickname-save' || action === 'nickname-remove') {
      const { form, draft } = checkedDraft(api, el, 'nickname'), audiences = getReputationAudiences(api.state), found = audiences.find(item => draft.target.id ? item.id === draft.target.id : isWorld(item));
      if (draft.target.id && !found) throw new TypeError('That audience was removed.');
      // The whole world has an entry of its own once there is something to write down about it.
      const group = found ?? { id: unique('audience', audiences), name: 'The public', kind: 'place', description: '' }, had = group.nickname;
      const text = read(form, 'nickname').replace(/^["“”„«»\s]+|["“”„«»\s]+$/g, ''), good = read(form, 'good') !== 'bad', gone = action === 'nickname-remove';
      if (gone && !had) throw new TypeError('There is no nickname to remove.');
      if (!gone && !text) throw new TypeError(had?.text ? 'Write what they call you, or choose Remove.' : 'Write what they call you.');
      // One that is taken away stays noted, so the story does not bring it back for the same deed.
      const nickname = gone ? { ...had, text: '' } : had && had.text === text && had.good === good ? had : { text, good, weight: nicknameWeight(api, group), ...nicknameFor(api, group) }, named = { ...group, nickname };
      keep(host, { 'reputation.audiences': normalizeReputationAudiences(found ? audiences.map(item => item === found ? named : item) : [...audiences, named], { strict: true }) });
      finish(host, gone ? 'Nickname removed.' : 'Nickname saved.'); return true;
    }
    if (action === 'audience-save') {
      const { form, draft } = checkedDraft(api, el, 'audience'), audiences = getReputationAudiences(api.state), id = draft.target.id || unique('audience', audiences);
      if (draft.target.id && !audiences.some(item => item.id === id)) throw new TypeError('That audience was removed.');
      const record = { id, name: read(form, 'name'), kind: read(form, 'kind'), description: read(form, 'description') };
      const before = audiences.find(item => item.id === id), side = form.querySelector('[name="side"]') ? read(form, 'side') : before?.side ?? '';
      // Only a side you chose yourself is noted as yours.
      Object.assign(record, side ? { side, ...(side !== before?.side || before.sideBy === 'you' ? { sideBy: 'you' } : {}) } : {}, before?.nickname ? { nickname: before.nickname } : {});
      const saved = before ? withAlso(record, alsoKept(form, before), REPUTATION_LIMITS.name) : record;
      // A name that is a group's own from now on leads to that group alone.
      const others = audiences.map(item => item.also && item.id !== id ? withAlso(item, item.also.filter(name => alsoOf([name], record.name).length), REPUTATION_LIMITS.name) : item);
      const next = normalizeReputationAudiences(before ? others.map(item => item.id === id ? saved : item) : [...others, saved], { strict: true });
      keep(host, { 'reputation.audiences': next, ...(draft.target.id ? {} : { 'reputation.activeAudienceId': id }) });
      // Its bounties hold under the new name.
      if (before && before.name !== saved.name) {
        const anew = records => records.map(item => renamed(item, [before.name], saved.name));
        Object.assign(host.state.values, { 'reputation.records': anew(host.state.values['reputation.records']) }, renoted(host.state.values, 'reputation', 'reputation.records', anew));
      }
      if (!draft.target.id) contextVersion++;
      finish(host, draft.target.id ? 'Audience updated.' : 'Audience added. No reports have reached it yet.'); return true;
    }
    if (action === 'audience-join') {
      const audiences = getReputationAudiences(api.state), audience = audiences.find(item => item.id === el.dataset.id), records = getReputationRecords(api.state);
      if (audience) openJoinPicker(api, { entry: audience, what: 'group', action: 'reputation:audience-join-with', others: audiences.filter(item => item !== audience).map(item => ({ name: item.name, also: item.also, about: `${labelFor(AUDIENCE_KINDS, item.kind)} · ${plural(records.filter(record => record.audienceIds.includes(item.id)).length, 'report')}`, data: { id: audience.id, other: item.id } })) });
      return true;
    }
    if (action === 'audience-join-with' || action === 'audience-join-save') {
      const audiences = getReputationAudiences(api.state), pair = [el.dataset.id, el.dataset.other].map(id => audiences.find(item => item.id === id));
      if (!pair[0] || !pair[1]) throw new TypeError('One of these audiences was removed.');
      const names = pair.map(item => item.name), join = (from, name) => joinGroups(from, pair[0].id, pair[1].id, name, names);
      if (action === 'audience-join-with') {
        const records = getReputationRecords(api.state), joined = join({ audiences, records }, names[0]), here = reputationView({ host: api.state.host, values: { 'reputation.audiences': joined.audiences, 'reputation.records': joined.records } }, joined.audiences.find(item => pair.some(one => one.id === item.id)).id);
        const told = pair.reduce((sum, item) => sum + records.filter(record => record.audienceIds.includes(item.id)).length, 0) - here.records.length;
        openJoinConfirm(api, { names, what: 'group', action: 'reputation:audience-join-save', data: { id: pair[0].id, other: pair[1].id },
          result: [{ label: 'Reports', value: String(here.records.length) }, { label: 'Recognition', value: here.recognitionLabel }, ...(here.judges ? [{ label: 'Fame', value: here.fameLabel }, { label: 'Infamy', value: here.infamyLabel }] : []), ...(hasStanding(here) ? [{ label: 'Standing with them', value: here.standingLabel }] : []), ...(here.nickname ? [{ label: 'Nickname', value: `“${here.nickname}”` }] : [])],
          notes: told > 0 ? [`${told === 1 ? 'One report was' : `${told} reports were`} known to both, so ${told === 1 ? 'it counts' : 'each counts'} once.`] : [] });
        return true;
      }
      const name = keptName(el.closest('dialog'), names), joinIn = values => { const next = join({ audiences: normalizeReputationAudiences(values['reputation.audiences']), records: normalizeReputationRecords(values['reputation.records'], values['reputation.audiences']) }, name); return { 'reputation.audiences': next.audiences, 'reputation.records': normalizeReputationRecords(next.records, next.audiences) }; };
      const taken = { ...host.state.values, ...takenIn(host.state), 'reputation.filled': true }, now = joinIn(taken);
      // Checked before anything is written.
      normalizeReputationRecords(now['reputation.records'], normalizeReputationAudiences(now['reputation.audiences'], { strict: true }), { strict: true });
      Object.assign(host.state.values, taken, remade(taken, 'reputation', joinIn), { 'reputation.activeAudienceId': now['reputation.audiences'].find(item => pair.some(one => one.id === item.id)).id });
      for (const item of pair) tabs.delete(item.id); contextVersion++; finish(host, `${names[0]} and ${names[1]} are one audience now: ${name}.`); return true;
    }
    if (action === 'audience-remove') {
      const audience = getReputationAudiences(api.state).find(item => item.id === el.dataset.id);
      if (audience) openRemoval(api, 'audience-remove', { id: audience.id }, 'Remove this audience?', `Remove <strong>${esc(audience.name)}</strong>? Reports shared with other audiences stay in place. Records known only to this audience will be removed.`, 'Remove audience');
      return true;
    }
    if (action === 'audience-remove-confirm') {
      const { draft } = checkedDraft(api, el, 'audience-remove'), id = draft.target.id;
      const audiences = getReputationAudiences(api.state).filter(item => item.id !== id);
      const records = getReputationRecords(api.state).map(record => ({ ...record, audienceIds: record.audienceIds.filter(audienceId => audienceId !== id) })).filter(record => record.audienceIds.length);
      const next = normalizeReputationRecords(records, audiences, { strict: true });
      keep(host, { 'reputation.audiences': audiences, 'reputation.records': next });
      if (host.state.values['reputation.activeAudienceId'] === id) host.state.values['reputation.activeAudienceId'] = audiences[0]?.id || '';
      tabs.delete(id); contextVersion++; finish(host, 'Audience removed. Other public records were kept.'); return true;
    }
    if (action === 'subject-edit') { openSubjectEditor(api); return true; }
    if (action === 'subject-save') {
      const { form } = checkedDraft(api, el, 'subject'), value = read(form, 'name');
      if (value.length > 80) throw new TypeError('Use a public name of up to 80 characters.');
      host.state.values['reputation.subjectName'] = value || '{user}'; finish(host, value ? 'Public name updated.' : 'Your public name shows as “You”.'); return true;
    }
    const audience = activeAudience(api, el.dataset.audienceId); if (!audience) return true;
    if (action === 'tab') {
      if (TAB_OPTIONS.some(tab => tab.id === el.dataset.panel)) { tabs.set(audience.id, el.dataset.panel); api.render(); }
    } else if (action === 'add-menu') openAddMenu(api, audience);
    else if (action === 'record-new') openRecordEditor(api, audience, el.dataset.kind);
    else if (action === 'record-edit' || action === 'record-detail') {
      const record = activeRecord(api, el.dataset.id, audience.id);
      if (record) action === 'record-edit' ? openRecordEditor(api, audience, record.kind, record) : openRecordDetails(api, audience, record);
    } else if (action === 'record-save') {
      const { form, draft } = checkedDraft(api, el, 'record'), records = getReputationRecords(api.state), existing = records.find(record => record.id === draft.target.id);
      if (draft.target.id && !existing) throw new TypeError('That public record was removed.');
      const kind = draft.target.kind, nothing = existing ? 'Nothing was changed.' : 'Nothing was added.';
      // A separate copy for this audience keeps the same event, so a different
      // reaction never counts the event twice.
      const split = !!existing && read(form, 'scope') === 'only' && existing.audienceIds.length > 1 && existing.audienceIds.includes(audience.id);
      const id = existing && !split ? existing.id : unique('report', records);
      const chosenEvent = read(form, 'eventId');
      if (chosenEvent && !records.some(item => item.eventId === chosenEvent && item.id !== existing?.id)) throw new TypeError(`${nothing} That linked event no longer exists. Open the editor again.`);
      // "Its own event" keeps a record's eventId unless it is leaving a shared
      // group, so a reviewed report can never be recorded a second time.
      const linkedOthers = existing ? records.filter(item => item.id !== existing.id && item.eventId === existing.eventId) : [];
      let eventId = chosenEvent;
      if (split) eventId = existing.eventId;
      else if (!eventId && existing && !linkedOthers.length) eventId = existing.eventId;
      else if (!eventId) eventId = records.some(item => item.eventId === id && item.id !== id) ? freshEventId(records) : id;
      const audienceIds = split ? [audience.id] : [...form.querySelectorAll('[name="audienceIds"]:checked')].map(control => control.value);
      const sourceKind = read(form, 'sourceKind'), channel = read(form, 'channel');
      if (!sourceKind) throw new TypeError(`${nothing} A private or unwitnessed action is not public knowledge. Choose who or what established this account.`);
      if (!channel) throw new TypeError(`${nothing} Even a witnessed event needs a reporting path. Choose how it reached these audiences.`);
      const record = {
        id, eventId, kind,
        title: read(form, 'title'), summary: read(form, 'summary'), storyDate: read(form, 'storyDate'), audienceIds,
        reported: true, attribution: read(form, 'attribution'), certainty: read(form, 'certainty'),
        impact: kind === 'deed' ? read(form, 'impact') : existing?.impact || 'neutral',
        significance: read(form, 'significance') || existing?.significance || 'minor',
        source: { kind: sourceKind, name: read(form, 'sourceName'), detail: read(form, 'sourceDetail'), channel },
        // Where it came from and what changed since stay with it.
        ...(existing ? { ...(existing.by ? { by: existing.by } : {}), ...(existing.at ? { at: existing.at } : {}), log: logged(existing, split ? `Separate copy for ${audience.name}` : 'Edited by you') } : {}),
      };
      const said = form.querySelector('[name="public"]') ? read(form, 'public') : existing?.public;
      if (said && PUBLIC_KINDS.includes(kind)) record.public = said;
      if (kind === 'bounty') {
        const rawAmount = read(form, 'amount'), amount = Number(rawAmount);
        if (!rawAmount || !Number.isFinite(amount)) throw new TypeError(`${nothing} Enter a valid bounty amount.`);
        record.bounty = { amount, currency: read(form, 'currency'), issuer: read(form, 'issuer'), jurisdiction: read(form, 'jurisdiction'), terms: read(form, 'terms'), status: read(form, 'bountyStatus'), ...(existing?.bounty?.side ? { side: existing.bounty.side } : {}) };
      }
      if (kind === 'profile') {
        const old = existing?.profile, organization = read(form, 'organization');
        // The side is the organization's: another one has its own.
        record.profile = { type: read(form, 'profileType'), name: read(form, 'profileName'), relation: read(form, 'relation'), organization, ...(old?.side && old.organization === organization ? { side: old.side } : {}) };
      }
      const candidate = split
        ? [...records.map(item => item.id === existing.id ? { ...item, audienceIds: item.audienceIds.filter(audienceId => audienceId !== audience.id) } : item), record]
        : existing ? records.map(item => item.id === id ? record : item) : [...records, record];
      const next = normalizeReputationRecords(candidate, getReputationAudiences(api.state), { strict: true });
      keep(host, { 'reputation.records': next });
      finish(host, split ? `Saved a separate copy for ${audience.name}. The other audiences keep the original.` : record.audienceIds.includes(audience.id) ? 'Public record saved.' : 'Public record saved for the selected recipient audiences.');
    } else if (action === 'record-correct') {
      const record = activeRecord(api, el.dataset.id, audience.id);
      if (record?.kind === 'deed') openCorrection(api, audience, record);
    } else if (action === 'record-correct-confirm') {
      const { form, draft } = checkedDraft(api, el, 'correct'), records = getReputationRecords(api.state), existing = records.find(item => item.id === draft.target.id);
      if (!existing || existing.kind !== 'deed') throw new TypeError('That deed was changed or removed. Open it again.');
      const certainty = read(form, 'certainty'), note = read(form, 'note');
      if (!['disputed', 'debunked'].includes(certainty)) throw new TypeError('Choose whether the deed is disputed or debunked.');
      const label = certainty === 'debunked' ? 'Debunked' : 'Disputed';
      // The note always fits: the older summary is shortened if needed.
      const addition = `${label}: ${note}`, room = 1600 - addition.length - 2;
      const base = existing.summary.length > room ? `${existing.summary.slice(0, Math.max(0, room - 1)).trimEnd()}…` : existing.summary;
      const summary = note ? `${base}${base ? '\n\n' : ''}${addition}` : existing.summary;
      const corrected = { ...existing, kind: 'news', certainty, summary, log: logged(existing, label, note) };
      keep(host, { 'reputation.records': normalizeReputationRecords(records.map(item => item.id === existing.id ? corrected : item), getReputationAudiences(api.state), { strict: true }) });
      tabs.set(audience.id, 'reports');
      finish(host, `${label}. It now sits under Rumors & news and no longer adds Fame or Infamy.`);
    } else if (action === 'record-remove') {
      const record = activeRecord(api, el.dataset.id, audience.id);
      if (record) openRemoval(api, 'record-remove', { id: record.id }, 'Remove this public record?', `Remove <strong>${esc(record.title)}</strong> from its recipient audiences? Reputation indices will be recalculated from the remaining records.`, 'Remove record');
    } else if (action === 'record-remove-confirm') {
      const { draft } = checkedDraft(api, el, 'record-remove'), records = getReputationRecords(api.state).filter(record => record.id !== draft.target.id);
      keep(host, { 'reputation.records': normalizeReputationRecords(records, getReputationAudiences(api.state), { strict: true }) });
      finish(host, 'Public record removed. Reputation updated.');
    } else return false;
  } catch (error) { host.toast(error.message || 'This public update could not be saved.'); }
  return true;
}
// A separate copy keeps its event and its single audience, so those controls lock.
export function handleReputationChange(event) {
  const el = event.target;
  // The guess follows the name as you write it.
  const side = el?.matches?.('[data-reputation-form="audience"] input[name="name"]') ? el.closest('[data-reputation-form]').querySelector('select[name="side"]') : null;
  if (side) { const hint = side.closest('.field')?.querySelector('.field-help'); if (hint) hint.textContent = sideHint(el.value); return true; }
  if (!el?.matches?.('select[name="scope"]')) return false;
  const form = el.closest('[data-reputation-form="record"]');
  if (!form) return false;
  const only = el.value === 'only';
  form.querySelectorAll('[name="audienceIds"], [name="eventId"]').forEach(control => { control.disabled = only; });
  const hint = form.querySelector('.rp-scope-hint');
  if (hint) hint.hidden = !only;
  return true;
}
export function handleReputationKeydown(event, api) {
  const menu = event.key === 'Escape' ? event.target.closest?.('.rp-audience-menu[open]') : null;
  if (menu) { event.preventDefault(); menu.open = false; menu.querySelector('summary')?.focus(); return true; }
  const target = event.target.closest?.('[data-action="reputation:tab"][role="tab"]');
  if (!target || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return false;
  const audience = getActiveReputationAudience(withStory(api.state));
  if (!audience || target.dataset.audienceId !== audience.id) return false;
  event.preventDefault();
  const current = Math.max(0, TAB_OPTIONS.findIndex(tab => tab.id === target.dataset.panel));
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? TAB_OPTIONS.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + TAB_OPTIONS.length) % TAB_OPTIONS.length;
  tabs.set(audience.id, TAB_OPTIONS[index].id); api.render();
  globalThis.document?.querySelector?.(`[data-action="reputation:tab"][data-audience-id="${audience.id}"][data-panel="${TAB_OPTIONS[index].id}"]`)?.focus({ preventScroll: true });
  return true;
}
