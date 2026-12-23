import { card, esc, field, icon, toggle } from './ui.js';
import {
  RIVAL_APPROACHES, RIVAL_PROFILE_FIELDS, RIVAL_GROUNDING_FIELDS,
  RIVAL_SOURCE_TYPES, RIVAL_EVENT_KINDS, RIVAL_ROLES, RIVAL_CONDITIONS, RIVAL_LIMITS,
  addRivalProposal, updateRivalProposal,
  acceptRivalProposal, declineRivalProposal, exampleRivalProposal, normalizeRivalPortrait,
  RIVAL_EXISTING_SOURCES, RIVAL_RELATIONSHIPS, RIVAL_BASES, RIVAL_EXISTING_APPROACHES, RIVAL_PARTNER_REFUSAL, RIVAL_FAMILY_PARTNER,
  dismissStoryMarks, findRivalByName, removeRival
} from './rival-model.js';
import { APPROACH_NOW, CONDITION_NOW, RIVALS_ABSORBED_MAX, ROLE_NOW, rivalsOf, rivalsPrompt, rivalsView, storyMarks } from './rivals-tracking.js';
import { bondsTracked } from './bonds-model.js';
import { familyValues } from './family-tracking.js';
import { relationsProjection } from './relations-tracking.js';
import { storyPeople } from './story-people.js';
import { questsTracked } from './quest-tracking.js';
import { worldView } from './world-panels.js';

// The page shows the stored rivals with this chat's story reports on top. A
// suggestion from the story waits under Proposals and is reviewed in the same
// editor as a draft of your own.
const drafts = new Map();
const portraitUploads = new Map();
let activeSection = null, epoch = 0, sequence = 0;
const cancel = '<button type="button" class="btn" data-action="close-modal">Cancel</button>';
const done = '<button type="button" class="btn btn-primary" data-action="close-modal">Done</button>';
const button = (text, action, attrs = '', cls = 'btn btn-sm') => `<button type="button" class="${esc(cls)}" data-action="rival:${esc(action)}" ${attrs}>${text}</button>`;
const input = (name, value, max, placeholder = '') => `<input name="${esc(name)}" value="${esc(value || '')}" maxlength="${max}" placeholder="${esc(placeholder)}">`;
const textarea = (name, value, max, placeholder = '') => `<textarea name="${esc(name)}" rows="3" maxlength="${max}" placeholder="${esc(placeholder)}">${esc(value || '')}</textarea>`;
const select = (name, options, value) => `<span class="select-wrap"><select name="${esc(name)}">${options.map(item => `<option value="${esc(item.id)}" ${item.id === value ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select>${icon('down')}</span>`;
const read = (form, name) => String(form?.querySelector(`[name="${name}"]`)?.value ?? '').trim();
const label = (items, id) => items.find(item => item.id === id)?.label || (id === 'unknown' ? 'Unknown' : id || 'Not known');
const title = record => record.profile.name || 'Untitled proposal';
const originLabel = origin => ({ example: 'Preview example', manual: 'Manual proposal', story: 'Story proposal' })[origin] || 'Proposal';
const list = value => Array.isArray(value) ? value : [];

// ------------------------------------------------------- the story's part --
const enabled = state => state.values?.['rivalState.enabled'] !== false;
const tracking = state => state.values?.['rivalState.tracking'] !== false;
const userOf = host => typeof host?.user === 'string' ? host.user.trim() : '';
const repliesOf = (state, host = state.host?.rivals) => state.nativeMode && tracking(state) ? list(host?.replies) : [];
// The rivals as shown: the stored ones plus this chat's story reports.
function projected(state, host = state.host?.rivals) {
  const at = (map, index) => typeof map?.[index] === 'string' ? map[index] : '';
  return rivalsOf(familyValues(state), repliesOf(state, host), { user: userOf(host), timeAt: index => at(host?.times, index), placeAt: (index, name) => at(host?.places, `${index}|${name}`) || at(host?.places, index) });
}
const viewOf = (state, story = projected(state)) => rivalsView(familyValues(state), story);
const dataOf = state => projected(state).data;
// What an own edit starts from: everything the story reported so far is taken
// into the stored rivals. Those replies then count once, even after a swipe.
function takenIn(state) {
  const host = state.host?.rivals, replies = repliesOf(state, host), patch = { 'rivalState.data': projected(state, host).data };
  if (!replies.length) return patch;
  const last = Math.max(...replies.map(reply => reply.index));
  return { ...patch, 'rivalState.absorbed': [...new Set([...list(state.values['rivalState.absorbed']), ...replies.map(reply => reply.key)])].slice(-RIVALS_ABSORBED_MAX),
    'rivalState.tailIndex': last, 'rivalState.tailKeys': replies.filter(reply => reply.index === last).map(reply => reply.key).slice(-16) };
}
// Writes one change of your own. A change the rules refuse writes nothing.
function store(api, change) {
  const taken = takenIn(api.state);
  Object.assign(api.state.values, taken, { 'rivalState.data': change(taken['rivalState.data']) });
}
// Someone of the story you declined is not suggested by it again. Only an opaque mark is kept, never a name.
function dismissStory(data, record) {
  if (!isExisting(record) || !record.profile?.name) return data;
  // A reply may have suggested the same person while the draft was open.
  const again = findRivalByName(data.proposals, record.profile.name);
  if (again?.origin === 'story' && isExisting(again)) data = declineRivalProposal(data, again.id);
  return dismissStoryMarks(data, storyMarks(record.profile.name));
}
const initial = value => Array.from(value.trim())[0]?.toLocaleUpperCase() || '?';
const approachIcon = value => ({ friendly: 'shield', envious: 'flag', hostile: 'bolt', friendship: 'heart' })[value] || 'help';
const PROFILE_GROUPS = [
  { id: 'identity', short: 'Identity', title: 'Identity', icon: 'user', keys: ['name', 'age', 'pronouns', 'species', 'occupation', 'affiliation'] },
  { id: 'appearance', short: 'Appearance', title: 'Appearance & presence', icon: 'eye', keys: ['appearance', 'clothing', 'voice'] },
  { id: 'personality', short: 'Personality', title: 'Personality & capabilities', icon: 'compass', keys: ['personality', 'values', 'goals', 'skills', 'weaknesses'] }
];
const GROUNDING_GROUPS = [
  { id: 'setting', short: 'Setting', title: 'Setting & shared context', keys: ['setting', 'location', 'playerContext', 'knownReputation', 'knownSkills'] },
  { id: 'fit', short: 'Why it fits', title: 'Why this rivalry fits', keys: ['opportunity', 'motive', 'connection', 'powerFit', 'loreLimits'] }
];
const HELPS = {
  age: 'Leave blank if unknown.', pronouns: 'Leave blank if unknown.', affiliation: 'Only established affiliations.', voice: 'Speech, mannerisms, or tone, if known.',
  weaknesses: 'Limits, vulnerabilities, and costs keep the character grounded.',
  setting: 'World, genre, and relevant timeline.', location: 'Where they are and how they can plausibly meet the player.',
  playerContext: 'Who the player is in this situation, including any disguise or access limits.',
  knownReputation: 'Only deeds and reputation this character could know. State if nothing is known.',
  knownSkills: 'Only skills witnessed or credibly reported. State if nothing is known.',
  opportunity: 'The meaningful event or shared pursuit that makes a rival relevant now.',
  motive: 'Their own reason to compete, challenge, or seek a connection. The story reads this.',
  connection: 'How they encounter or learn about the player; respect travel and access.',
  powerFit: 'Abilities, experience, resources, and limits that fit the setting.',
  loreLimits: 'Canon constraints and details the proposal must not contradict.'
};

const APPROACH_IDS = new Set(RIVAL_APPROACHES.map(item => item.id));
const EXISTING_APPROACH_IDS = new Set(RIVAL_EXISTING_APPROACHES);
const RELATIONSHIP_IDS = new Set(RIVAL_RELATIONSHIPS.map(item => item.id));
const BASIS_IDS = new Set(RIVAL_BASES.map(item => item.id));
const isExisting = record => Boolean(record?.existing);
const existingSubtitle = record => [label(RIVAL_EXISTING_SOURCES, record.existing.source), RIVAL_RELATIONSHIPS.find(item => item.id === record.existing.relationship)?.label].filter(Boolean).join(' · ');
const existingBadge = `<span class="rv-existing-badge">${icon('link')}Existing character</span>`;
const SOURCE_IDS = new Set(RIVAL_SOURCE_TYPES.map(item => item.id));
const proposalsFull = view => view.proposals.length >= RIVAL_LIMITS.proposals;
const establishedFull = view => view.established.length >= RIVAL_LIMITS.established;
const PROPOSALS_FULL = `${RIVAL_LIMITS.proposals} proposals are waiting, the most a story can hold. Accept or decline one to add another.`;
const ESTABLISHED_FULL = `This story already has ${RIVAL_LIMITS.established} established rivals, the most it can keep.`;
// The example exists only to explore the page: it is never offered in a real
// chat, and once declined it is not offered again.
function exampleStatus(state) {
  if (state.nativeMode) return 'hidden';
  const data = dataOf(state), trigger = exampleRivalProposal().triggerId;
  if (data.dismissedTriggers.includes(trigger)) return 'hidden';
  if (data.established.some(item => item.triggerId === trigger)) return 'established';
  return data.proposals.some(item => item.triggerId === trigger) ? 'pending' : 'available';
}
function exampleButton(state, cls) {
  const status = exampleStatus(state);
  const blocked = status === 'available' && proposalsFull(viewOf(state));
  return status === 'hidden' ? '' : button(icon('play') + (status === 'established' ? ' View example rival' : ' Preview example'), 'example', blocked ? 'disabled aria-describedby="rv-limit-note"' : '', cls);
}
const groundingRequired = value => !value.existing;
const progressText = item => item.total ? `${item.done}/${item.total}` : 'Optional';
// Required fields per editor section, for the section index.
function sectionProgress(value) {
  const required = (fields, values, keys) => keys.map(key => fields.find(item => item.id === key)).filter(item => item.required !== false);
  const count = (specs, values) => ({ done: specs.filter(spec => String(values?.[spec.id] ?? '').trim()).length, total: specs.length });
  const sources = value.grounding?.sources || [];
  const started = sources.filter(source => [source.label, source.reference, source.note].some(text => String(text ?? '').trim()));
  const complete = started.filter(source => SOURCE_IDS.has(source.kind) && source.label?.trim() && source.reference?.trim()).length;
  const tail = GROUNDING_GROUPS.map(group => ({ id: group.id, short: group.short, ...count((groundingRequired(value) ? group.keys : []).map(key => RIVAL_GROUNDING_FIELDS.find(item => item.id === key)), value.grounding) }));
  if (value.existing) {
    const linked = value.existing, has = text => Boolean(String(text ?? '').trim());
    return [
      { id: 'identity', short: 'Who', done: Number(has(value.profile?.name)) + Number(has(linked.reference)), total: 2 },
      { id: 'rivalry', short: 'Rivalry', done: Number(RELATIONSHIP_IDS.has(linked.relationship) && linked.relationship !== 'romantic') + Number(BASIS_IDS.has(linked.basis)) + Number(has(linked.moment)), total: 3 },
      { id: 'approach', short: 'Approach', done: EXISTING_APPROACH_IDS.has(value.approach) ? 1 : 0, total: 1 },
      ...tail,
      { id: 'sources', short: 'Sources', done: complete, total: started.length },
    ];
  }
  return [
    ...PROFILE_GROUPS.map(group => ({ id: group.id, short: group.short, ...count(required(RIVAL_PROFILE_FIELDS, value.profile, group.keys), value.profile) })),
    { id: 'approach', short: 'Approach', done: APPROACH_IDS.has(value.approach) ? 1 : 0, total: 1 },
    ...tail,
    { id: 'sources', short: 'Sources', done: complete, total: Math.max(1, sources.length) },
  ];
}
function progressBadge(item) {
  const ready = item.done >= item.total;
  return `<span class="rv-progress ${ready && item.total ? 'is-complete' : ''}" data-progress="${esc(item.id)}">${ready && item.total ? icon('check') : ''}<span>${progressText(item)}</span></span>`;
}
// A comparable copy of the editor's contents, for the "discard changes?" check.
function comparable(value) {
  const trim = item => String(item ?? '').trim();
  return JSON.stringify([value.portrait || '', RIVAL_PROFILE_FIELDS.map(item => trim(value.profile?.[item.id])), value.approach,
    RIVAL_GROUNDING_FIELDS.map(item => trim(value.grounding?.[item.id])),
    (value.grounding?.sources || []).map(source => [source.kind, trim(source.label), trim(source.reference), trim(source.note)]),
    value.existing ? [value.existing.source, trim(value.existing.reference), value.existing.relationship, value.existing.basis, trim(value.existing.moment)] : null]);
}
// Characters already in this workspace who could be linked as a rival: people
// of the story so far, the NPC cast and Family Tree members
// (not you, not pets). A partner in the Family Tree is marked as one, so the
// partner rule applies.
function existingCharacters(state) {
  const values = familyValues(state) || {}, data = dataOf(state), found = [], seen = new Map();
  const fold = text => text.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  const taken = new Set([...data.proposals, ...data.established].filter(isExisting).map(item => fold(item.profile.name)));
  // The same person in several Family Trees keeps the strongest tie: partner, then family.
  const rank = tie => tie === 'romantic' ? 2 : tie === 'family' ? 1 : 0;
  const add = (name, source, reference, relationship = '') => {
    const clean = typeof name === 'string' ? name.trim() : '';
    const key = source + ':' + fold(clean);
    if (!clean || clean.length > 160) return;
    const known = seen.get(key);
    if (known) { if (rank(relationship) > rank(known.relationship)) known.relationship = relationship; return; }
    const person = { name: clean, source, reference: reference.slice(0, 400), relationship, taken: taken.has(fold(clean)) };
    seen.set(key, person); found.push(person);
  };
  for (const bot of values['familyTree.bots'] || []) {
    const self = (bot.members || []).find(member => member.kind === 'user');
    for (const member of bot.members || []) {
      if (!member || member.kind === 'user' || member.kind === 'pet') continue;
      const ties = (bot.relations || []).filter(edge => self && [edge.from, edge.to].includes(self.id) && [edge.from, edge.to].includes(member.id)).map(edge => edge.type);
      add(member.name, 'family', `Family Tree · ${bot.name || 'Family'} · ${member.name}`, ties.includes('partner') ? 'romantic' : ties.some(type => ['parent', 'sibling', 'guardian'].includes(type)) ? 'family' : '');
    }
  }
  const met = storyPeople(state, userOf(state.host?.rivals));
  for (const name of met) add(name, 'story', `In the story so far · ${name}`);
  for (const actor of relationsProjection(state, met).data.actors) add(actor?.name, 'npc', `NPC Relationships · ${actor?.name || ''}`);
  return found.slice(0, 300);
}
export function invalidateRivalDialogState() {
  drafts.clear();
  portraitUploads.clear();
}
export function invalidateRivalTransientState() {
  epoch++;
  invalidateRivalDialogState();
  activeSection = null;
}

function stamp(record) {
  let hash = 2166136261;
  for (const character of JSON.stringify(record)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `${epoch}_${(hash >>> 0).toString(36)}`;
}
function recordAttrs(record) { return `data-id="${esc(record.id)}" data-stamp="${stamp(record)}"`; }
function findProposal(api, element, requireStamp = true) {
  const record = viewOf(api.state).proposals.find(item => item.id === element?.dataset?.id);
  if (!record) throw new TypeError('This proposal is no longer open. Open the current Rivals view.');
  if (requireStamp && element?.dataset?.stamp !== stamp(record)) throw new TypeError('This proposal changed. Review the latest version before continuing.');
  return record;
}
// Source rows left empty are not part of the draft.
const filled = value => ({ ...value, grounding: { ...value.grounding, sources: value.grounding.sources.filter(source => [source.label, source.reference, source.note].some(text => String(text ?? '').trim())) } });
function newIdentity() {
  const suffix = `${Date.now().toString(36)}_${(++sequence).toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return { id: `rival_${suffix}`, triggerId: `opportunity_${suffix}`, origin: 'manual' };
}
// What an open dialog depends on. News about anyone else, such as a story reply
// that arrives meanwhile, does not cost you what you typed.
function snapshotOf(state, type, target = {}) {
  if (target.isNew) return '';
  const view = viewOf(state), waiting = view.proposals.find(item => item.id === target.id);
  if (waiting) return JSON.stringify(waiting);
  const rival = view.established.find(item => item.id === target.id);
  if (!rival) return 'gone';
  const { history, known, partner, ...reference } = rival;
  return JSON.stringify(reference);
}
const stillOpen = (state, target) => { const view = viewOf(state); return target.isNew || view[target.established ? 'established' : 'proposals'].some(item => item.id === target.id); };
function draftStamp(api, type, target, portrait = '') {
  // Only the open dialog's draft stays valid. A picture still preparing for the
  // same draft survives redraws and prompts; closing the dialog drops it.
  drafts.clear();
  const id = `rv_draft_${++sequence}`;
  drafts.set(id, { type, target: structuredClone(target), epoch, snapshot: snapshotOf(api.state, type, target), portrait: normalizeRivalPortrait(portrait) });
  return `data-rival-form="${type}" data-draft="${id}"`;
}
function checkedDraft(api, element, type) {
  const form = element.closest?.('dialog')?.querySelector(`[data-rival-form="${type}"]`);
  const draft = drafts.get(form?.dataset?.draft);
  if (!form || !draft || draft.type !== type || draft.epoch !== epoch || draft.snapshot !== snapshotOf(api.state, type, draft.target)) {
    throw new TypeError('The Rivals view changed while this was open. Open it again before saving.');
  }
  if (!stillOpen(api.state, draft.target)) {
    throw new TypeError('This character is no longer here. Open the current Rivals view.');
  }
  return { form, draft };
}
function finish(api, message, section = activeSection ?? 'proposals', focusSelector = '') {
  invalidateRivalDialogState();
  activeSection = section;
  api.closeModal();
  api.changed();
  api.render();
  if (focusSelector && typeof document !== 'undefined') document.querySelector(focusSelector)?.focus();
  if (message) api.toast(message);
}

function originBadge(record) {
  return `<span class="rv-origin ${record.origin === 'example' ? 'is-example' : ''}">${icon(record.origin === 'example' ? 'play' : record.origin === 'story' ? 'book' : 'pen')}${esc(originLabel(record.origin))}</span>`;
}
function approachBadge(approach, prefix = '') {
  return `<span class="rv-approach is-${esc(approach)}">${icon(approachIcon(approach))}${prefix ? `<span>${esc(prefix)}</span>` : ''}${esc(label(RIVAL_APPROACHES, approach))}</span>`;
}
function avatar(record, large = false) {
  const portrait = normalizeRivalPortrait(record.portrait || '');
  return `<span class="rv-avatar ${large ? 'is-large' : ''} ${portrait ? 'has-picture' : ''}" aria-hidden="true">${portrait ? `<img src="${esc(portrait)}" alt="">` : esc(initial(record.profile.name || '?'))}</span>`;
}
function issueText(issue) { return typeof issue === 'string' ? issue : issue?.message || 'Complete the required proposal fields.'; }
function issuesBlock(record, { compact = false } = {}) {
  if (!record.issues.length) return `<p class="rv-readiness is-ready">${icon('check')}<span>Ready for your review${compact ? '' : '. Required fields are complete; whether it fits is up to you.'}</span></p>`;
  return `<div class="rv-readiness is-incomplete">${icon('file')}<div><span>${record.issues.length} ${record.issues.length === 1 ? 'detail needs' : 'details need'} attention before acceptance.</span>${compact ? '' : `<details><summary>See what is missing</summary><ul>${record.issues.map(item => `<li>${esc(issueText(item))}</li>`).join('')}</ul></details>`}</div></div>`;
}
function proposalCard(record) {
  const attrs = recordAttrs(record);
  return `<article class="rv-proposal-card"><header class="rv-character-header">${avatar(record)}<div><div class="rv-character-kicker">${originBadge(record)}${isExisting(record) ? existingBadge : ''}</div><h3>${button(esc(title(record)), 'review', attrs, 'rv-title-button')}</h3><p>${esc(isExisting(record) ? existingSubtitle(record) || 'Where they come from is not supplied yet' : [record.profile.occupation, record.profile.species].filter(Boolean).join(' · ') || 'Character details not yet supplied')}</p></div></header><div class="rv-card-body">${approachBadge(record.approach, 'Initial approach')}${isExisting(record)
    ? `<div class="rv-fit-summary"><span>What they said or did</span><p>${esc(record.existing.moment || 'Describe what set up the rivalry before accepting this proposal.')}</p></div>${record.grounding.motive ? `<div class="rv-fit-summary"><span>What drives them</span><p>${esc(record.grounding.motive)}</p></div>` : ''}`
    : `<div class="rv-fit-summary"><span>Why now</span><p>${esc(record.grounding.opportunity || 'Describe a meaningful encounter or shared pursuit before accepting this proposal.')}</p></div><div class="rv-fit-summary"><span>Their motivation</span><p>${esc(record.grounding.motive || 'Give this character an independent reason to become a rival.')}</p></div>`}${issuesBlock(record, { compact: true })}</div><footer class="rv-card-actions">${button('Decline', 'decline', attrs, 'rv-text-button rv-muted-action')}<span class="rv-action-spacer"></span>${button(icon('pen') + ' Customize', 'edit', attrs)}${button(icon('eye') + ' Review', 'review', attrs, 'btn btn-sm rv-primary-soft')}</footer></article>`;
}
function establishedCard(record) {
  const latest = record.history.at(-1);
  return `<article class="rv-established-card"><header class="rv-character-header">${avatar(record)}<div><div class="rv-character-kicker">${record.near ? `<span class="rv-near-label">${icon('pin')}In the scene</span>` : ''}${record.origin === 'example' ? originBadge(record) : ''}${isExisting(record) ? existingBadge : `<span class="rv-lock-label">${icon('lock')}Approved reference</span>`}</div><h3>${button(esc(title(record)), 'details', `data-id="${esc(record.id)}"`, 'rv-title-button')}</h3><p>${esc(isExisting(record) ? existingSubtitle(record) : [record.profile.occupation, record.profile.species].filter(Boolean).join(' · '))}</p></div></header><div class="rv-card-body">${record.partner ? `<p class="rv-card-note is-partner">${icon('heart')}<span>Your partner now, says the Family Tree. The story keeps their contests playful.</span></p>` : ''}${approachBadge(record.known.approach)}<dl class="rv-card-known"><div><dt>Role</dt><dd>${esc(label(RIVAL_ROLES, record.known.role))}</dd></div><div><dt>Condition</dt><dd>${esc(label(RIVAL_CONDITIONS, record.known.condition))}</dd></div></dl>${record.known.lastSeen ? `<p class="rv-last-seen">${icon('pin')}<span>${esc(record.known.lastSeen)}</span></p>` : ''}${latest ? `<div class="rv-fit-summary"><span>${esc(label(RIVAL_EVENT_KINDS, latest.kind))}${latest.at ? ` · Reply ${latest.at}` : ''}</span><p>${esc(latest.title)}</p></div>` : '<p class="rv-card-note">Nothing has happened between you since they became a rival.</p>'}</div><footer class="rv-card-actions"><span class="rv-history-count">${icon('book')}${record.history.length} ${record.history.length === 1 ? 'development' : 'developments'}</span><span class="rv-action-spacer"></span>${button('View rival', 'details', `data-id="${esc(record.id)}"`, 'btn btn-sm rv-primary-soft')}</footer></article>`;
}
function emptyState(section, state) {
  if (section === 'established') return `<div class="rv-empty"><span class="rv-empty-mark">${icon('users')}</span><span class="rv-eyebrow">Room for a meaningful connection</span><h3>No established rivals yet</h3><p>Accept a proposal and they move here. What happens between you is added as the story goes on.</p>${button('View proposals', 'section', 'data-section="proposals"', 'btn rv-primary-soft')}</div>`;
  return `<div class="rv-empty"><span class="rv-empty-mark">${icon('compass')}</span><span class="rv-eyebrow">Let the story make room</span><h3>No suitable rival right now</h3><p>Most stories go a long way without one. ${state.nativeMode && enabled(state) && tracking(state) ? 'When someone in the story sets out to be your rival, they appear here for you to accept or decline.' : 'A rivalry needs a shared stake, believable timing, and a character who belongs in your world.'}</p><div class="rv-empty-actions">${button(icon('plus') + ' Draft proposal', 'new', '', 'btn btn-primary')}${exampleButton(state, 'btn')}</div><span class="rv-empty-caption">${exampleStatus(state) === 'hidden' ? 'Nobody becomes a rival without your yes.' : 'Examples are illustrative. Nobody becomes a rival without your yes.'}</span></div>`;
}

const EVENT_TEXT = {
  proposed: (at, name) => `Reply ${at} suggested ${name} as a rival. They wait under Proposals.`,
  partner: (at, name) => `Reply ${at} named ${name} as a rival. They are your character’s partner, so they were left out.`,
  unknown: (at, name) => `Reply ${at} mentioned ${name}, who is not a rival here, so it was left out.`,
  full: (at, name) => `Reply ${at} suggested ${name} while ${RIVAL_LIMITS.proposals} proposals were already waiting. Accept or decline one first.`,
  replaced: at => `Reply ${at} changed after your last edit. Its reports were already counted, so they are not counted again.`,
};
const status = text => `<p class="rv-status">${icon('info')}<span>${text}</span></p>`;
function storyStatus(state, story) {
  if (!state.host) return status('In a chat, each story reply receives your accepted rivals. This page is a local preview.');
  if (state.host.releaseStatus?.state === 'not-selected') return status('Rivals is on, but Radiance Within does not run with the preset selected in SillyTavern, so story replies do not receive it yet.');
  const lines = [tracking(state) ? `Story replies receive your rivals and may report what happens${story.lastUpdate != null ? `: the last report was in reply ${story.lastUpdate}` : ''}.` : 'Story replies receive your rivals, and they stay as they are now.'];
  const last = story.events.at(-1);
  // Said while it is news: not once a later reply changed something else.
  if (last && last.at >= (story.lastUpdate ?? 0)) lines.push(EVENT_TEXT[last.kind](last.at, last.name));
  if (story.dropped) lines.push(`${story.dropped} ${story.dropped === 1 ? 'line was' : 'lines were'} left out: about someone who is no rival here, or unreadable.`);
  return status(esc(lines.join(' ')));
}
function storyCard(state, story) {
  const on = enabled(state), told = tracking(state);
  const trackingRow = `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story follow your rivals</span><p>What happens between you, a change of heart, an injury or a death is added to them. Someone new only ever waits under Proposals. How warmly they feel about you stays in Bonds.</p></div><button type="button" class="switch ${told ? 'on' : ''}" role="switch" aria-checked="${told}" aria-label="Let the story follow your rivals" data-action="rival:tracking"><span></span></button></div>`;
  return card('Rivals in this chat', 'Switch it off to stop sending your rivals to the AI. They are kept.',
    toggle('rivalState.enabled', 'Use Rivals', 'Each story reply receives your accepted rivals, what drives them and what happened last.', state, true) +
    (on ? trackingRow + storyStatus(state, story) + `<div class="s-card-actions">${button(`${icon('eye')} See what the AI receives`, 'prompt', '', 'btn secondary')}</div>`
      : status('Rivals is off for this chat. Story replies receive nothing about your rivals, and the story cannot change them.')), 'rv-story-card');
}
// Who is in the scene, from the World State.
function here(state) {
  try { return worldView(state).cast.filter(person => person.present).map(person => person.name); } catch { return []; }
}
const isHere = (record, names) => !['deceased', 'missing'].includes(record.known.condition) && names.some(name => findRivalByName([record], name));

export function renderRivals(state) {
  const story = projected(state), view = viewOf(state, story);
  const section = activeSection ?? (view.proposals.length || !view.established.length ? 'proposals' : 'established');
  const present = section === 'established' && view.established.length ? here(state) : [];
  const records = section === 'established' ? view.established.map(record => ({ ...record, near: isHere(record, present) })) : view.proposals;
  const full = proposalsFull(view);
  const draft = view.proposals.length || section === 'established' ? button(icon('plus') + ' Draft proposal', 'new', full ? 'disabled aria-describedby="rv-limit-note"' : '', 'btn btn-primary') : '';
  return `<section class="rv-workspace" aria-label="Rivals">${storyCard(state, story)}<header class="rv-workspace-header"><div><span class="rv-eyebrow">${icon('users')}Connections with a reason</span><h2>A worthy rival. A story of their own.</h2><p>Someone who measures themselves against you, for their own reasons. You decide who becomes one.</p></div><div class="rv-toolbar">${button(icon('help'), 'guide', 'aria-label="How Rivals works" title="How Rivals works"', 'rv-icon-button')}${draft}</div></header>${full ? `<p class="rv-limit-note" id="rv-limit-note">${icon('info')}<span>${esc(PROPOSALS_FULL)}</span></p>` : ''}<div class="rv-navigation"><div class="rv-sections" role="group" aria-label="Rival view">${[{ id: 'proposals', label: 'Proposals' }, { id: 'established', label: 'Established' }].map(item => button(`${item.label}<span>${view[item.id].length}</span>`, 'section', `data-section="${item.id}" aria-pressed="${section === item.id}"`, `rv-section-button ${section === item.id ? 'is-selected' : ''}`)).join('')}</div>${(view.proposals.length || section === 'established') && exampleStatus(state) !== 'hidden' ? exampleButton(state, 'rv-text-button') : '<span class="rv-quiet-label">Your story, your decision</span>'}</div><div class="rv-collection">${records.length ? `<div class="rv-card-grid">${records.map(section === 'proposals' ? proposalCard : establishedCard).join('')}</div>` : emptyState(section, state)}</div></section>`;
}

function recordDetails(fields, values, { identity = false } = {}) {
  return `<dl class="rv-detail-list ${identity ? 'is-identity' : ''}">${fields.map(item => `<div><dt>${esc(item.label)}</dt><dd>${values[item.id] ? esc(values[item.id]) : '<span class="rv-not-supplied">Not supplied</span>'}</dd></div>`).join('')}</dl>`;
}
function referenceSections(record) {
  return PROFILE_GROUPS.map((group, index) => `<details class="rv-detail-section" ${index === 0 ? 'open' : ''}><summary>${icon(group.icon)}<span>${esc(group.title)}</span>${icon('down')}</summary>${recordDetails(group.keys.map(key => RIVAL_PROFILE_FIELDS.find(item => item.id === key)), record.profile, { identity: index === 0 })}</details>`).join('');
}
function groundingSections(record) {
  return GROUNDING_GROUPS.map(group => `<details class="rv-detail-section"><summary>${icon('compass')}<span>${esc(group.title)}</span>${icon('down')}</summary>${recordDetails(group.keys.map(key => RIVAL_GROUNDING_FIELDS.find(item => item.id === key)), record.grounding)}</details>`).join('');
}
function sourcesSection(record) {
  return `<details class="rv-detail-section"><summary>${icon('book')}<span>Declared sources</span><span class="rv-summary-count">${record.grounding.sources.length}</span>${icon('down')}</summary><div class="rv-sources">${record.grounding.sources.length ? record.grounding.sources.map(source => `<article class="rv-source"><span>${esc(label(RIVAL_SOURCE_TYPES, source.kind))}</span><h4>${esc(source.label || 'Untitled source')}</h4><p class="rv-source-reference">${esc(source.reference || 'Reference not supplied')}</p>${source.note ? `<p>${esc(source.note)}</p>` : ''}</article>`).join('') : `<p class="rv-inline-empty">${isExisting(record) ? 'No other source written down.' : 'Add a source before accepting this proposal.'}</p>`}<p class="rv-small-note">References are written with the proposal. Radiance does not look them up or check them.</p></div></details>`;
}
// What links an existing character: where they live, how they relate to your
// character and the story moment that set the rivalry up. Nothing is copied.
function existingSection(record) {
  const linked = record.existing, chosen = (items, id) => items.find(item => item.id === id)?.label || 'Not chosen yet';
  return `<section class="rv-existing" aria-label="Existing character"><div class="rv-existing-link">${icon('link')}<div><span>${esc(label(RIVAL_EXISTING_SOURCES, linked.source))}</span><strong>${esc(linked.reference || 'Where to find them is not supplied yet')}</strong></div></div><dl class="rv-detail-list"><div><dt>Relationship to your character</dt><dd>${esc(chosen(RIVAL_RELATIONSHIPS, linked.relationship))}</dd></div><div><dt>What set up the rivalry</dt><dd>${esc(chosen(RIVAL_BASES, linked.basis))}</dd></div></dl>${linked.moment ? `<div class="rv-existing-moment"><span>What they said or did</span><blockquote>${esc(linked.moment)}</blockquote></div>` : '<p class="rv-inline-empty">What they said or did in the story is not supplied yet.</p>'}${linked.relationship === 'romantic' || record.issues?.includes(RIVAL_FAMILY_PARTNER) ? `<div class="rv-notice">${icon('heart')}<p>${esc(linked.relationship === 'romantic' ? RIVAL_PARTNER_REFUSAL : RIVAL_FAMILY_PARTNER)}</p></div>` : ''}<p class="rv-small-note">Who they are stays in their own card, lorebook entry or record. Nothing there is copied or changed, and declining never touches it.</p></section>`;
}
function reviewBody(record) {
  if (isExisting(record)) {
    return `<div class="rv-review"><header class="rv-review-header">${avatar(record, true)}<div>${originBadge(record)}${existingBadge}<h3>${esc(title(record))}</h3><p>${esc(existingSubtitle(record) || 'Where they come from is not supplied yet')}</p>${approachBadge(record.approach, 'Initial approach')}</div></header>${record.origin === 'example' ? `<div class="rv-notice">${icon('play')}<p>Illustrative sample for exploring this interface. Its character, world, and source references are examples.</p></div>` : ''}${record.grounding.opportunity || record.grounding.motive ? `<div class="rv-review-lead"><h3>Why this rivalry fits</h3>${record.grounding.opportunity ? `<p>${esc(record.grounding.opportunity)}</p>` : ''}${record.grounding.motive ? `<p><strong>What drives them:</strong> ${esc(record.grounding.motive)}</p>` : ''}</div>` : ''}${issuesBlock(record)}${existingSection(record)}${groundingSections(record)}${sourcesSection(record)}</div>`;
  }
  return `<div class="rv-review"><header class="rv-review-header">${avatar(record, true)}<div>${originBadge(record)}<h3>${esc(title(record))}</h3><p>${esc(record.profile.occupation || 'Occupation not supplied')}</p>${approachBadge(record.approach, 'Initial approach')}</div></header>${record.origin === 'example' ? `<div class="rv-notice">${icon('play')}<p>Illustrative sample for exploring this interface. Its character, world, and source references are examples.</p></div>` : ''}<div class="rv-review-lead"><h3>Why this opportunity fits</h3><p>${esc(record.grounding.opportunity || 'The opportunity has not been described yet.')}</p>${record.grounding.motive ? `<p><strong>Their motive:</strong> ${esc(record.grounding.motive)}</p>` : ''}</div>${issuesBlock(record)}<p class="rv-reference-note">${icon('book')}<span>This is an out-of-character reference. Approval does not give the player-character knowledge of every detail.</span></p>${referenceSections(record)}${groundingSections(record)}${sourcesSection(record)}</div>`;
}
function openReview(api, record) {
  invalidateRivalDialogState();
  const full = establishedFull(viewOf(api.state));
  const blocked = record.issues.length ? 'disabled title="Complete the missing details before accepting"' : full ? 'disabled aria-describedby="rv-accept-limit"' : '';
  api.modal({ title: 'Review rival proposal', size: 'wide', body: `${full ? `<div class="rv-notice" id="rv-accept-limit">${icon('info')}<p>${esc(ESTABLISHED_FULL)} This proposal can wait here.</p></div>` : ''}${reviewBody(record)}`, footer: `${button('Decline', 'decline', recordAttrs(record), 'btn rv-modal-secondary rv-decline-button')}${button(icon('pen') + ' Customize', 'edit', recordAttrs(record), 'btn')}${button(icon('check') + ' Accept proposal', 'accept', `${recordAttrs(record)} ${blocked}`, 'btn btn-primary')}` });
}

function editorField(metadata, value, prefix, multiline = false, needed = false) {
  const optional = prefix === 'profile' ? !metadata.required : prefix === 'grounding' && !needed;
  const text = `${metadata.label}${optional ? ' (optional)' : ''}`;
  const control = multiline ? textarea(`${prefix}.${metadata.id}`, value, metadata.max) : input(`${prefix}.${metadata.id}`, value, metadata.max);
  return field(text, control, HELPS[metadata.id] || '');
}
function sourceEditor(source, index) {
  return `<section class="rv-source-editor" data-rival-source data-source-index="${index}"><header><h4>Source ${index + 1}</h4>${button(icon('trash'), 'source-remove', `data-source-index="${index}" aria-label="Remove source ${index + 1}"`, 'rv-icon-button')}</header><div class="rv-form-grid">${field('Source type', select('sourceKind', RIVAL_SOURCE_TYPES, source.kind), '', `Source ${index + 1} type`)}${field('Source label', input('sourceLabel', source.label, 160, 'e.g. Guild charter'), '', `Source ${index + 1} label`)}</div>${field('Reference', input('sourceReference', source.reference, 400, 'A real scene, entry ID, or supplied reference'), '', `Source ${index + 1} reference`)}${field('Relevant facts (optional)', textarea('sourceNote', source.note, 1200, 'What this source establishes for the character.'), '', `Source ${index + 1} relevant facts (optional)`)}</section>`;
}
function portraitEditor(record) {
  const portrait = normalizeRivalPortrait(record.portrait || '');
  return `<section class="rv-portrait-editor" aria-label="Rival picture">${avatar(record, true)}<div class="rv-portrait-controls"><h3>Picture <span>(optional)</span></h3><p>Add a face to their character reference.</p><div class="rv-portrait-actions">${button(icon('image') + (portrait ? ' Replace picture' : ' Add picture'), 'portrait-upload', 'aria-describedby="rv-picture-help"', 'btn btn-sm rv-primary-soft')}${portrait ? button(icon('close') + ' Remove picture', 'portrait-remove', '', 'rv-text-button rv-muted-action') : ''}</div><p class="rv-portrait-help" id="rv-picture-help">PNG, JPEG or WebP · up to 6 MB. Locks with the profile when accepted.</p><p class="rv-portrait-status" data-rival-picture-status role="status">Picture stays in this draft until you save it.</p></div></section>`;
}
async function rasterPortrait(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new TypeError('Choose a PNG, JPEG, or WebP picture.');
  if (file.size > RIVAL_LIMITS.portraitFileBytes) throw new TypeError('Choose a picture of up to 6 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new TypeError('That picture could not be read. Try another image.'));
      image.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > RIVAL_LIMITS.portraitPixels) throw new TypeError('Choose a smaller picture for this portrait.');
    for (const [edge, quality] of [[320, .8], [240, .7], [160, .62]]) {
      const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new TypeError('Picture resizing is unavailable in this browser.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const portrait = normalizeRivalPortrait(canvas.toDataURL('image/webp', quality));
      if (portrait) return portrait;
    }
    throw new TypeError('This portrait is still too large. Try a simpler or smaller picture.');
  } finally { URL.revokeObjectURL(url); }
}
// The open dialog's draft when it belongs to this editing session.
function liveDraft(lineage) {
  const dialog = typeof document === 'undefined' ? null : document.getElementById('modal');
  const form = dialog?.open ? dialog.querySelector('[data-rival-form]') : null;
  const draft = form && drafts.get(form.dataset.draft);
  return draft && draft.target.lineage === lineage ? { form, draft } : null;
}
function markPreparing(form, preparing) {
  const status = form.querySelector('[data-rival-picture-status]');
  if (status) status.textContent = preparing ? 'Preparing your picture…' : 'Picture stays in this draft until you save it.';
  // Save waits for the picture, so it is never dropped silently.
  const save = form.closest('dialog')?.querySelector('[data-action="rival:save"]');
  if (save) { save.disabled = preparing; if (preparing) save.setAttribute('aria-busy', 'true'); else save.removeAttribute('aria-busy'); }
}
function choosePortrait(api, element) {
  const { draft } = checkedDraft(api, element, 'editor');
  const lineage = draft.target.lineage, startEpoch = epoch;
  const upload = { preparing: false };
  portraitUploads.set(lineage, upload);
  const live = () => {
    if (portraitUploads.get(lineage) !== upload || epoch !== startEpoch) return null;
    const found = liveDraft(lineage);
    return found && stillOpen(api.state, found.draft.target) && found.draft.snapshot === snapshotOf(api.state, found.draft.type, found.draft.target) ? found : null;
  };
  const release = () => {
    const found = live();
    if (portraitUploads.get(lineage) === upload) portraitUploads.delete(lineage);
    if (found?.draft.type === 'editor') markPreparing(found.form, false);
  };
  const picker = document.createElement('input');
  picker.type = 'file'; picker.accept = 'image/png,image/jpeg,image/webp';
  picker.oncancel = release;
  picker.onchange = async () => {
    const file = picker.files?.[0], start = live();
    if (!file || !start) { release(); return; }
    upload.preparing = true;
    if (start.draft.type === 'editor') markPreparing(start.form, true);
    try {
      const portrait = await rasterPortrait(file);
      const found = live();
      if (!found) return;
      portraitUploads.delete(lineage);
      if (found.draft.type === 'editor') {
        // Read the live fields after decoding, so typing during the upload is kept.
        openEditor(api, { value: { ...editorValue(found.form, found.draft), portrait }, target: found.draft.target });
      } else {
        // A prompt in front of the draft is open: the picture waits in the draft behind it.
        found.draft.target.value = { ...found.draft.target.value, portrait };
      }
    } catch (error) {
      if (live()) { release(); api.toast(error.message || 'That picture could not be added.'); }
    } finally { if (portraitUploads.get(lineage) === upload) portraitUploads.delete(lineage); }
  };
  picker.click();
}
function blankEditorValue(existing = false) {
  return {
    portrait: '', profile: Object.fromEntries(RIVAL_PROFILE_FIELDS.map(item => [item.id, ''])), approach: 'friendly',
    grounding: { ...Object.fromEntries(RIVAL_GROUNDING_FIELDS.map(item => [item.id, ''])), sources: existing ? [] : [{ kind: 'user', label: '', reference: '', note: '' }] },
    ...(existing ? { existing: { source: 'lorebook', reference: '', relationship: '', basis: '', moment: '' } } : {}),
  };
}
const choiceSelect = (name, items, value, blank, labelOf = item => item.label) => `<span class="select-wrap"><select name="${esc(name)}">${blank ? `<option value="">${esc(blank)}</option>` : ''}${items.map(item => `<option value="${esc(item.id)}" ${item.id === value ? 'selected' : ''}>${esc(labelOf(item))}</option>`).join('')}</select>${icon('down')}</span>`;
function existingEditor(api, current, section) {
  const linked = current.existing, people = existingCharacters(api.state);
  const picker = people.length ? field('Pick someone from this workspace (optional)', `<span class="select-wrap"><select name="existingPick"><option value="">Fills in the details below</option>${people.map(person => `<option value="${esc(JSON.stringify({ name: person.name, source: person.source, reference: person.reference, relationship: person.relationship }))}" ${person.taken ? 'disabled' : ''}>${esc(person.name)} · ${esc(label(RIVAL_EXISTING_SOURCES, person.source))}${person.taken ? ' (already a rival)' : person.relationship === 'romantic' ? ' (partner)' : ''}</option>`).join('')}</select>${icon('down')}</span>`, 'From the story so far, the NPC cast and the Family Tree. You can still edit everything.') : '<p class="rv-small-note">No characters from the story so far, the NPC cast or the Family Tree are in this workspace yet. Type their name and where to find them.</p>';
  const who = section({ id: 'identity', title: 'Who they are', icon: 'user' }, `${picker}<div class="rv-form-grid">${field('Name', input('profile.name', current.profile.name, 160), 'As the story names them.')}${field('Where they come from', choiceSelect('existing.source', RIVAL_EXISTING_SOURCES, linked.source))}</div>${field('Where to find them', input('existing.reference', linked.reference, 400, 'e.g. Guild lorebook · Kael, or the character card name'), 'Their card, lorebook entry or record stays the source of who they are. Nothing is copied or changed there.')}`);
  const rivalry = section({ id: 'rivalry', title: 'What made them a rival', icon: 'flag' }, `<p class="rv-editor-note">Teasing, banter or a one-off joke is not a rivalry. Use this when the story shows them setting out to compete with your character, envying them, or challenging them, even in a friendly way.</p><div class="rv-form-grid">${field('Relationship to your character', choiceSelect('existing.relationship', RIVAL_RELATIONSHIPS, linked.relationship, 'Choose a relationship', item => item.id === 'romantic' ? 'Romantic partner (cannot become a rival)' : item.label), 'Before the rivalry began.')}${field('What set up the rivalry', choiceSelect('existing.basis', RIVAL_BASES, linked.basis, 'Choose what happened'))}</div>${field('What they said or did', textarea('existing.moment', linked.moment, 1200, 'e.g. “One day I’m going to be better than you. Just wait.”'), 'The story moment, ideally quoted. It should show they mean it, not that they were joking.')}`);
  return who + rivalry;
}
function openEditor(api, { record = null, value = null, target = null, view = null } = {}) {
  const given = value || record || blankEditorValue();
  const current = isExisting(given) && !EXISTING_APPROACH_IDS.has(given.approach) ? { ...given, approach: 'friendly' } : given;
  const draftTarget = target || (record ? { id: record.id, isNew: false } : { ...newIdentity(), isNew: true });
  const saved = record || (!draftTarget.isNew ? viewOf(api.state).proposals.find(item => item.id === draftTarget.id) : null);
  if (!draftTarget.isNew && !saved) throw new TypeError('This proposal is no longer open.');
  // The first opening sets the baseline for "Discard your changes?".
  if (!draftTarget.baseline) draftTarget.baseline = comparable(current);
  if (!draftTarget.lineage) draftTarget.lineage = `rv_line_${++sequence}`;
  const progress = sectionProgress(current);
  const index = `<nav class="rv-editor-index" aria-label="Sections to complete">${progress.map(item => button(`<span>${esc(item.short)}</span>${progressBadge(item)}`, 'jump', `data-target="${esc(item.id)}"`, 'rv-index-button')).join('')}</nav>`;
  const section = (group, inner, open = progress.find(item => item.id === group.id)?.total !== 0) => `<details class="rv-editor-section" data-rv-section="${esc(group.id)}" ${open ? 'open' : ''}><summary>${icon(group.icon || 'compass')}<span>${esc(group.title)}</span>${progressBadge(progress.find(item => item.id === group.id))}${icon('down')}</summary>${inner}</details>`;
  const linkedCharacter = isExisting(current);
  const approachOptions = linkedCharacter ? RIVAL_APPROACHES.filter(item => EXISTING_APPROACH_IDS.has(item.id)) : RIVAL_APPROACHES;
  api.modal({ title: draftTarget.isNew ? (linkedCharacter ? 'Draft a rival from your story' : 'Draft a rival proposal') : 'Customize rival proposal', size: 'wide', body: `<div class="rv-editor" ${draftStamp(api, 'editor', draftTarget, current.portrait || '')}>${portraitEditor(current)}${index}<p class="rv-editor-note">Save an incomplete draft anytime. Every section needs its required fields before you can accept; acceptance locks the approved reference.${linkedCharacter ? '' : ' Unknown reputation or skills can be stated explicitly.'}</p>${saved?.origin === 'example' ? '<p class="rv-editor-note">You are editing a preview example. Its illustrative origin stays visible.</p>' : ''}${linkedCharacter ? existingEditor(api, current, section) : PROFILE_GROUPS.map((group, position) => section(group, `<div class="${position === 0 ? 'rv-form-grid' : ''}">${group.keys.map(key => { const metadata = RIVAL_PROFILE_FIELDS.find(item => item.id === key); return editorField(metadata, current.profile[key], 'profile', metadata.max > 160); }).join('')}</div>`)).join('')}<section class="rv-editor-section rv-approach-editor" data-rv-section="approach"><h3>${icon('users')}Initial approach${progressBadge(progress.find(item => item.id === 'approach'))}</h3>${field('How they first approach the player', select('approach', approachOptions, linkedCharacter && !EXISTING_APPROACH_IDS.has(current.approach) ? 'friendly' : current.approach), linkedCharacter ? 'Friendly rivalry fits a declared challenge between friends; envious or hostile fit envy or a grudge. Future experiences may change it.' : 'A starting tendency. Future experiences may change the relationship.')}</section>${GROUNDING_GROUPS.map(group => section(group, group.keys.map(key => editorField(RIVAL_GROUNDING_FIELDS.find(item => item.id === key), current.grounding[key], 'grounding', true, groundingRequired(current))).join(''))).join('')}${section({ id: 'sources', title: 'Declared sources', icon: 'book' }, `<p class="rv-editor-note">${linkedCharacter ? 'Optional here: what they said or did is the ground of this rivalry.' : 'At least one complete source is needed for acceptance. Use actual references; typing a source does not verify it.'}</p><div class="rv-source-editors">${current.grounding.sources.map(sourceEditor).join('')}</div>${button(icon('plus') + ' Add source', 'source-add', current.grounding.sources.length >= 12 ? 'disabled' : '', 'rv-text-button')}${current.grounding.sources.length ? `<p class="rv-small-note">${current.grounding.sources.length} / 12 sources. Empty rows are not saved.</p>` : ''}`)}</div>`, footer: `${saved ? button('Decline proposal', 'decline', recordAttrs(saved), 'btn rv-modal-secondary rv-decline-button') : ''}${cancel}${button(icon('save') + ' Save proposal', 'save', '', 'btn btn-primary')}` });
  const form = typeof document === 'undefined' ? null : document.querySelector('#modal [data-rival-form="editor"]');
  if (form && portraitUploads.get(draftTarget.lineage)?.preparing) markPreparing(form, true);
  restoreEditorView(view);
}
// Keeps the section index current while the author types.
export function handleRivalInput(event) {
  const form = event?.target?.closest?.('[data-rival-form="editor"]');
  const draft = form && drafts.get(form.dataset.draft);
  if (!draft) return false;
  if (event.target.name === 'existingPick' && event.target.value) {
    let person = null;
    try { person = JSON.parse(event.target.value); } catch { person = null; }
    const set = (name, value) => { const control = form.querySelector(`[name="${name}"]`); if (control && typeof value === 'string') control.value = value; };
    if (person && typeof person.name === 'string') {
      set('profile.name', person.name); set('existing.source', person.source); set('existing.reference', person.reference);
      set('existing.relationship', typeof person.relationship === 'string' ? person.relationship : '');
    }
  }
  for (const item of sectionProgress(editorValue(form, draft))) {
    for (const badge of form.querySelectorAll(`[data-progress="${item.id}"]`)) {
      const ready = item.done >= item.total;
      badge.classList.toggle('is-complete', ready && item.total > 0);
      badge.innerHTML = `${ready && item.total ? icon('check') : ''}<span>${progressText(item)}</span>`;
    }
  }
  return true;
}
// Where the editor was, so going back from a prompt returns to the same place.
function editorView(dialog) {
  const view = { scroll: dialog?.scrollTop || 0 }, active = typeof document === 'undefined' ? null : document.activeElement;
  if (!active || !dialog?.contains(active)) return view;
  const name = active.getAttribute('name'), action = active.dataset?.action;
  if (name) {
    view.name = name; view.index = [...dialog.querySelectorAll('[name]')].filter(node => node.getAttribute('name') === name).indexOf(active);
    if (typeof active.selectionStart === 'number') { view.start = active.selectionStart; view.end = active.selectionEnd; }
  }
  else if (action && action !== 'close-modal') view.action = action;
  return view;
}
function restoreEditorView(view) {
  const dialog = typeof document === 'undefined' ? null : document.getElementById('modal');
  if (!view || !dialog?.open) return;
  dialog.scrollTop = view.scroll || 0;
  const target = view.name ? [...dialog.querySelectorAll('[name]')].filter(node => node.getAttribute('name') === view.name)[view.index]
    : view.action ? [...dialog.querySelectorAll('[data-action]')].find(node => node.dataset.action === view.action) : null;
  target?.focus({ preventScroll: true });
  if (target && typeof view.start === 'number') { try { target.setSelectionRange(view.start, view.end); } catch { /* not a text field */ } }
}
function focusSafeChoice() {
  if (typeof document !== 'undefined') document.querySelector('#modal [data-action="rival:draft-back"]')?.focus();
}
function backToDraft(api, element) {
  const type = element.closest('dialog')?.querySelector('[data-rival-form]')?.dataset.rivalForm;
  if (type !== 'discard') return false;
  const { draft } = checkedDraft(api, element, type);
  const { value, view, ...target } = draft.target;
  openEditor(api, { value, target, view });
  return true;
}
// Closing an edited draft asks first, and closing a prompt in front of a draft
// (Esc, the X or the backdrop) goes back to the draft. Returns true when handled.
export function rivalDiscardCheck(api) {
  const dialog = typeof document === 'undefined' ? null : document.getElementById('modal');
  const form = dialog?.open ? dialog.querySelector('[data-rival-form]') : null;
  const draft = form && drafts.get(form.dataset.draft);
  if (!draft) return false;
  if (draft.type === 'discard') {
    try { return backToDraft(api, form); } catch { return false; }
  }
  if (draft.type !== 'editor') return false;
  const value = editorValue(form, draft);
  if (!portraitUploads.get(draft.target.lineage)?.preparing && comparable(value) === draft.target.baseline) return false;
  api.modal({ title: 'Discard your changes?', body: `<div class="rv-confirmation" ${draftStamp(api, 'discard', { ...draft.target, value, view: editorView(dialog) })}><p>Your changes to this proposal are not saved.</p></div>`, footer: `${button('Keep editing', 'draft-back', '', 'btn')}${button('Discard changes', 'discard-confirm', '', 'btn btn-danger')}` });
  focusSafeChoice();
  return true;
}
function editorValue(form, draft = drafts.get(form?.dataset?.draft)) {
  const linked = form?.querySelector?.('[name="existing.source"]') ? {
    existing: { source: read(form, 'existing.source'), reference: read(form, 'existing.reference'), relationship: read(form, 'existing.relationship'), basis: read(form, 'existing.basis'), moment: read(form, 'existing.moment') }
  } : {};
  return {
    ...linked,
    portrait: draft?.portrait || '',
    profile: Object.fromEntries(RIVAL_PROFILE_FIELDS.map(item => [item.id, read(form, `profile.${item.id}`)])),
    approach: read(form, 'approach'),
    grounding: {
      ...Object.fromEntries(RIVAL_GROUNDING_FIELDS.map(item => [item.id, read(form, `grounding.${item.id}`)])),
      sources: [...form.querySelectorAll('[data-rival-source]')].map(row => ({ kind: read(row, 'sourceKind'), label: read(row, 'sourceLabel'), reference: read(row, 'sourceReference'), note: read(row, 'sourceNote') }))
    }
  };
}
function openConfirmation(api, record, type) {
  if (type === 'accept' && record.issues.length) throw new TypeError('Complete the required character, setting, and source details before accepting.');
  const formAttrs = draftStamp(api, type, { id: record.id, isNew: false });
  api.modal(type === 'accept' ? {
    title: 'Accept and lock this character?', size: 'wide',
    body: `<div class="rv-confirmation" ${formAttrs}><div class="rv-notice is-lock">${icon('lock')}<p><strong>This approved reference becomes read-only.</strong> Check the character below before accepting, and add a picture first if you want one. The story knows them as your rival from the next reply, and what happens later has its own Last known record.</p></div>${reviewBody(record)}</div>`,
    footer: `${button('Back to review', 'review', recordAttrs(record), 'btn rv-modal-secondary')}${cancel}${button(icon('lock') + ' Accept & lock reference', 'accept-confirm', '', 'btn btn-primary')}`
  } : {
    title: 'Decline this proposal?',
    body: `<div class="rv-confirmation" ${formAttrs}><p>Remove the proposed character <strong>${esc(title(record))}</strong> and their draft details?</p><p>${isExisting(record) ? 'The story will not suggest them again. You can still draft them yourself.' : 'This opportunity will not be offered again.'}</p></div>`,
    footer: `${cancel}${button('Decline proposal', 'decline-confirm', '', 'btn btn-danger')}`
  });
}

function knownDetails(record) {
  const where = record.existing ? ({ character_card: 'In their character card', lorebook: 'In their lorebook entry', npc: 'In NPC Relationships', family: 'In the Family Tree', story: 'In the story so far' })[record.existing.source] || 'In their own source' : '';
  const known = record.existing ? { ...record.known, skills: record.known.skills || where, appearance: record.known.appearance || where, affiliation: record.known.affiliation || where } : record.known;
  return `<div class="rv-known-panel"><div class="rv-known-heading"><span>${icon('eye')}Last known</span><p>This begins with the approved reference. Only developments learned in the story can update it.</p></div><div class="rv-known-statuses"><div><span>Approach</span><strong>${esc(label(RIVAL_APPROACHES, known.approach))}</strong></div><div><span>Role</span><strong>${esc(label(RIVAL_ROLES, known.role))}</strong></div><div><span>Condition</span><strong>${esc(label(RIVAL_CONDITIONS, known.condition))}</strong></div></div><dl class="rv-detail-list"><div><dt>Skills & capabilities</dt><dd>${esc(known.skills || 'Not known')}</dd></div><div><dt>Appearance</dt><dd>${esc(known.appearance || 'Not known')}</dd></div><div><dt>Affiliation</dt><dd>${esc(known.affiliation || 'Not known')}</dd></div><div><dt>Last seen</dt><dd>${esc(known.lastSeen || 'Not recorded yet')}</dd></div></dl></div>`;
}
// What an entry changed, in words.
function changesOf(event) {
  const { approach, role, condition } = event.changed ?? {};
  return [approach && APPROACH_NOW[approach], role && ROLE_NOW[role], condition && CONDITION_NOW[condition]].filter(text => text && !event.title.toLowerCase().includes(text.toLowerCase()));
}
function historyDetails(record) {
  if (!record.history.length) return `<div class="rv-history-empty">${icon('book')}<h3>Nothing has happened yet</h3><p>Contests, clashes, help and discoveries between you are added here once the story shows them.</p></div>`;
  const rows = [...record.history].reverse().map(event => {
    const changes = changesOf(event), when = [event.storyTime, event.source].filter(Boolean).join(' · ');
    return `<li><span class="rv-history-marker">${icon(event.kind === 'aid' || event.kind === 'sacrifice' ? 'heart' : event.kind === 'revelation' ? 'eye' : 'flag')}</span><article><div class="rv-history-meta"><span>${esc(label(RIVAL_EVENT_KINDS, event.kind))}</span><span>${esc(when)}</span></div><h4>${esc(event.title)}</h4>${event.summary ? `<p>${esc(event.summary)}</p>` : ''}${changes.length ? `<div class="rv-history-changes">${changes.map(text => `<span>${esc(text)}</span>`).join('')}</div>` : ''}</article></li>`;
  }).join('');
  return `<ol class="rv-history">${rows}</ol>`;
}
function openDetails(api, record, inspector = 'known') {
  invalidateRivalDialogState();
  const selected = ['profile', 'known', 'history'].includes(inspector) ? inspector : 'known', id = `data-id="${esc(record.id)}"`;
  const body = selected === 'profile' ? `<div class="rv-reference-intro">${icon('lock')}<p><strong>Approved character reference</strong>Locked at acceptance. This out-of-character reference does not make every biography detail known in the roleplay.</p></div>${isExisting(record) ? existingSection(record) : referenceSections(record)}${groundingSections(record)}${sourcesSection(record)}` : selected === 'history' ? historyDetails(record) : knownDetails(record);
  api.modal({ title: title(record), size: 'wide', body: `<div class="rv-established-detail"><header class="rv-review-header">${avatar(record, true)}<div><span class="rv-lock-label">${icon('lock')}Established rival</span>${record.origin === 'example' ? originBadge(record) : ''}${isExisting(record) ? existingBadge : ''}<h3>${esc(title(record))}</h3><p>${esc(isExisting(record) ? existingSubtitle(record) : [record.profile.occupation, record.profile.species].filter(Boolean).join(' · '))}</p></div></header>${record.partner ? `<div class="rv-notice">${icon('heart')}<p>The Family Tree lists them as your character’s partner now. The story keeps their contests playful.</p></div>` : ''}<div class="rv-inspector-nav" role="group" aria-label="Rival details">${[{ id: 'known', label: 'Last known' }, { id: 'history', label: 'Known history' }, { id: 'profile', label: 'Character reference' }].map(item => button(item.label, 'inspector', `${id} data-inspector="${item.id}" aria-pressed="${selected === item.id}"`, 'rv-inspector-button')).join('')}</div><div class="rv-inspector-content">${body}</div></div>`, footer: `${button('Remove rival', 'remove', id, 'btn rv-modal-secondary rv-decline-button')}${done}` });
}
function findRival(api, element) {
  const record = viewOf(api.state).established.find(item => item.id === element?.dataset?.id);
  if (!record) throw new TypeError('This rival is no longer in the current view.');
  return record;
}
const backTo = (record, inspector) => button('Back', 'inspector', `data-id="${esc(record.id)}" data-inspector="${inspector}"`, 'btn');
function openGuide(api) {
  invalidateRivalDialogState();
  const part = (mark, heading, text) => `<section>${icon(mark)}<h3>${heading}</h3><p>${text}</p></section>`;
  api.modal({ title: 'How Rivals works', size: 'wide', body: `<div class="rv-guide"><p>A rival measures themselves against your character, for their own reasons. It can be friendly, envious or hostile. Most scenes need none.</p><div class="rv-guide-grid">${part('compass', 'Who can become one', 'Someone in the story who means it: they challenge you, vow to outdo you, envy what you achieved, hold a grudge or go after the same goal. Teasing does not count, and a romantic partner cannot become a rival. You can also draft a new character.')}${part('check', 'You decide', 'The story can only suggest someone. They wait under Proposals until you accept or decline them. Accepting locks who they are; someone you declined is not suggested again.')}${part('book', 'The story follows them', 'Each reply receives your rivals as they stand now. Contests, clashes, help, a change of heart, an injury or a death are written into their history, with the reply and the story time.')}${part('eye', 'Only what is known', 'Last known and Known history hold what your character saw or was told. The approved reference is out of character: nobody in the story knows all of it.')}</div><details class="rv-detail-section"><summary>${icon('link')}<span>How it fits with the other systems</span>${icon('down')}</summary><div class="rv-guide-rules"><p><strong>Bonds</strong> keeps how warmly they feel about you. Rivals keeps the contest between you.</p><p><strong>Fame &amp; Infamy</strong> keeps what groups heard, such as a duel in front of a crowd.</p><p><strong>Quests</strong> keeps a challenge you took on as something to do.</p><p><strong>World State</strong> says who is in the scene, and where a rival was last seen.</p><p><strong>Family Tree</strong> decides who your partner is.</p></div></details></div>`, footer: done });
}

export async function handleRivalAction(name, element, api) {
  if (!name.startsWith('rival:')) return false;
  const action = name.slice(6);
  try {
    if (action === 'tracking') {
      // What the story already reported is kept when it stops reporting.
      const on = tracking(api.state);
      if (on) store(api, data => data);
      api.state.values['rivalState.tracking'] = !on;
      // Replies written while the story could not report count for nothing.
      const missed = on ? [] : repliesOf(api.state).map(reply => reply.key);
      if (missed.length) api.state.values['rivalState.absorbed'] = [...new Set([...list(api.state.values['rivalState.absorbed']), ...missed])].slice(-RIVALS_ABSORBED_MAX);
      api.changed(); api.render();
      api.toast(on ? 'Only you change your rivals now.' : 'The story follows your rivals again.');
    } else if (action === 'prompt') {
      const v = api.state.values, host = api.state.host?.rivals, view = viewOf(api.state);
      const text = rivalsPrompt(view, { user: userOf(host), tracking: tracking(api.state), bonds: bondsTracked(v), quests: questsTracked(v), fame: v['reputation.enabled'] !== false && v['reputation.tracking'] !== false, near: list(host?.near) });
      api.modal({ title: 'What the AI receives', size: 'wide', body: `${api.state.host ? '' : status('In a chat, each story reply receives this text. {{user}} becomes your persona’s name.')}${enabled(api.state) ? '' : status('Rivals is off, so replies receive nothing now. This is what they would receive.')}${text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : status('You have no rivals, and the story is not asked to look for one, so replies receive nothing.')}`, footer: done });
    } else if (action === 'section') {
      if (!['proposals', 'established'].includes(element?.dataset?.section)) return true;
      activeSection = element.dataset.section;
      api.render();
    } else if (action === 'guide') openGuide(api);
    else if (action === 'new') {
      if (proposalsFull(viewOf(api.state))) throw new TypeError(PROPOSALS_FULL);
      invalidateRivalDialogState();
      api.modal({ title: 'Who could become a rival?', body: `<div class="rv-kind-choice">${button(`${icon('user')}<strong>A new character</strong><span>An original character grounded in your setting, with a profile you write and approve.</span>`, 'new-original', '', 'rv-kind-option')}${button(`${icon('link')}<strong>Someone already in the story</strong><span>A character from your card, lorebooks, NPC cast or Family Tree who has set out to be your rival. Their details stay where they are.</span>`, 'new-existing', '', 'rv-kind-option')}</div><p class="rv-small-note">Teasing or a one-off joke is not a rivalry, and a romantic partner cannot become one.</p>`, footer: cancel });
    } else if (action === 'new-original' || action === 'new-existing') {
      if (proposalsFull(viewOf(api.state))) throw new TypeError(PROPOSALS_FULL);
      openEditor(api, action === 'new-existing' ? { value: blankEditorValue(true) } : {});
    } else if (action === 'example') {
      const state = exampleStatus(api.state), raw = dataOf(api.state), example = exampleRivalProposal();
      if (state === 'hidden') throw new TypeError(api.state.nativeMode ? 'The example is only shown in the local preview, never in a story.' : 'You declined the example, so it is not offered again.');
      if (state === 'established') {
        activeSection = 'established'; api.render();
        openDetails(api, viewOf(api.state).established.find(item => item.triggerId === example.triggerId) || viewOf(api.state).established.find(item => item.origin === 'example'));
      } else if (state === 'pending') {
        const pending = raw.proposals.find(item => item.triggerId === example.triggerId);
        activeSection = 'proposals'; api.render();
        openReview(api, viewOf(api.state).proposals.find(item => item.id === pending.id));
      } else {
        if (proposalsFull(viewOf(api.state))) throw new TypeError(PROPOSALS_FULL);
        store(api, data => addRivalProposal(data, example));
        finish(api, 'Example added to Proposals. It is only for exploring this page.', 'proposals');
        openReview(api, viewOf(api.state).proposals.find(item => item.id === example.id));
      }
    } else if (action === 'jump') {
      const target = element.closest('dialog')?.querySelector(`[data-rv-section="${element.dataset.target}"]`);
      if (target) {
        if (target.tagName === 'DETAILS') target.open = true;
        target.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
        target.querySelector('input, select, textarea')?.focus({ preventScroll: true });
      }
    } else if (action === 'draft-back') {
      backToDraft(api, element);
    } else if (action === 'discard-confirm') {
      api.closeModal();
    } else if (action === 'review' || action === 'edit') {
      const record = findProposal(api, element);
      action === 'edit' ? openEditor(api, { record }) : openReview(api, record);
    } else if (action === 'portrait-upload') choosePortrait(api, element);
    else if (action === 'portrait-remove') {
      const { form, draft } = checkedDraft(api, element, 'editor');
      const value = { ...editorValue(form, draft), portrait: '' };
      openEditor(api, { value, target: draft.target });
    } else if (action === 'source-add' || action === 'source-remove') {
      const { form, draft } = checkedDraft(api, element, 'editor'), value = editorValue(form);
      if (action === 'source-add') {
        if (value.grounding.sources.length >= 12) throw new TypeError('A proposal can have up to 12 sources.');
        value.grounding.sources.push({ kind: 'user', label: '', reference: '', note: '' });
      } else {
        const index = Number(element?.dataset?.sourceIndex);
        if (!Number.isInteger(index) || index < 0 || index >= value.grounding.sources.length) throw new TypeError('This source is no longer in the editor.');
        value.grounding.sources.splice(index, 1);
      }
      openEditor(api, { value, target: draft.target });
    } else if (action === 'save') {
      const { form, draft } = checkedDraft(api, element, 'editor'), value = filled(editorValue(form, draft));
      if (draft.target.isNew) {
        const { id, triggerId, origin } = draft.target;
        store(api, data => addRivalProposal(data, { id, triggerId, origin, ...value }));
      } else {
        // Immutable identifiers are looked up internally, never rendered or hashed.
        store(api, data => {
          const original = data.proposals.find(item => item.id === draft.target.id);
          if (!original) throw new TypeError('This proposal is no longer open.');
          const saved = updateRivalProposal(data, { id: original.id, triggerId: original.triggerId, origin: original.origin, ...value });
          // Under a new name they are still the person the story suggested.
          return original.origin === 'story' && isExisting(original) && !findRivalByName([{ profile: value.profile }], original.profile.name) ? dismissStoryMarks(saved, storyMarks(original.profile.name)) : saved;
        });
      }
      const id = draft.target.id;
      finish(api, 'Proposal saved. Review it before acceptance.', 'proposals');
      openReview(api, viewOf(api.state).proposals.find(item => item.id === id));
    } else if (action === 'accept' || action === 'decline') {
      openConfirmation(api, findProposal(api, element), action);
    } else if (action === 'accept-confirm' || action === 'decline-confirm') {
      const type = action === 'accept-confirm' ? 'accept' : 'decline';
      const { draft } = checkedDraft(api, element, type), record = viewOf(api.state).proposals.find(item => item.id === draft.target.id);
      if (type === 'accept' && record?.issues.includes(RIVAL_FAMILY_PARTNER)) throw new TypeError(RIVAL_FAMILY_PARTNER);
      store(api, data => type === 'accept' ? acceptRivalProposal(data, draft.target.id) : dismissStory(declineRivalProposal(data, draft.target.id), record));
      finish(api, type === 'accept' ? `${title(record)} is your rival now. The approved reference is locked.` : 'Proposal declined and removed.', type === 'accept' ? 'established' : 'proposals',
        type === 'accept' ? `[data-action="rival:details"][data-id="${draft.target.id}"]` : '[data-action="rival:section"][data-section="proposals"]');
    } else if (action === 'details' || action === 'inspector') {
      openDetails(api, findRival(api, element), element?.dataset?.inspector || 'known');
    } else if (action === 'remove') {
      const record = findRival(api, element);
      api.modal({ title: `Remove ${title(record)}?`, body: `<div class="rv-confirmation" ${draftStamp(api, 'remove', { id: record.id, established: true })}><p><strong>${esc(title(record))}</strong>${record.history.length ? ` and ${record.history.length} ${record.history.length === 1 ? 'development' : 'developments'}` : ''} will be removed from your rivals. This cannot be undone.</p><p>The character stays in the story, their card and your lorebooks. The story will not suggest them as a rival again; you can still draft them yourself.</p></div>`, footer: `${backTo(record, 'known')}${button('Remove rival', 'remove-confirm', '', 'btn btn-danger')}` });
    } else if (action === 'remove-confirm') {
      const { draft } = checkedDraft(api, element, 'remove'), record = viewOf(api.state).established.find(item => item.id === draft.target.id);
      store(api, data => removeRival(data, record.id, storyMarks(record.profile.name)));
      finish(api, `${title(record)} is no longer a rival.`, 'established', '[data-action="rival:section"][data-section="established"]');
    } else return false;
  } catch (error) { api.toast(error.message || 'This rival update could not be saved.'); }
  return true;
}
