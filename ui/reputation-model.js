// Public reputation records: who has heard what about the player, and how sure
// it is. These validators enforce the declared knowledge boundaries for records
// you write and for those the story reports (see reputation-tracking.js).
import { isPlace } from './message-place.js';
import { FAME_TITLES, INFAMY_TITLES, SIDES, WEIGHTS as weights, deedSide, fading, isOrganization, isWorld, normalizeNickname, scoresOf, sideOf, standingLabel, titleRank, worldStanding } from './renown.js';
import { withAlso } from './story-names.js';
const metadata = entries => Object.freeze(entries.map(entry => Object.freeze(entry)));
export const RECORD_KINDS = metadata([
  { id: 'deed', label: 'Known deed' }, { id: 'rumor', label: 'Rumor' },
  { id: 'news', label: 'News' }, { id: 'bounty', label: 'Bounty notice' },
  { id: 'profile', label: 'Public connection' },
]);
export const SOURCE_KINDS = metadata([
  { id: 'witness', label: 'Identified witness' }, { id: 'evidence', label: 'Verified evidence' },
  { id: 'official', label: 'Official record' }, { id: 'hearsay', label: 'Hearsay' },
  { id: 'self', label: 'Player claim' },
]);
export const CHANNELS = metadata([
  { id: 'word_of_mouth', label: 'Word of mouth' }, { id: 'notice', label: 'Public notice' },
  { id: 'press', label: 'News report' }, { id: 'broadcast', label: 'Broadcast' },
  { id: 'organization', label: 'Organization record' },
]);
export const REPUTATION_LIMITS = Object.freeze({
  audiences: 24, records: 240, id: 80, name: 80, title: 140, summary: 1600,
  storyDate: 80, description: 400, sourceDetail: 1200, currency: 40,
  issuer: 120, jurisdiction: 120, terms: 600, bountyAmount: 1000000000,
  totalChars: 1000000, log: 8,
});

// An extraordinary deed as it stands in the browser's storage. Versions before 0.6.24 know no weight above "major" and
// would refuse the whole workspace of the chat, not only that deed: for them it is a major one.
const EXTRAORDINARY = '"significance":"legendary"', KEPT_AS = '"significance":"major","extraordinary":true';
export const textToKeep = text => typeof text === 'string' ? text.replaceAll(EXTRAORDINARY, KEPT_AS) : text;
export const textAsKept = text => typeof text === 'string' ? text.replaceAll(KEPT_AS, EXTRAORDINARY) : text;

const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const reserved = new Set(['__proto__', 'prototype', 'constructor']);
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) && !reserved.has(value);
const recordKinds = new Set(RECORD_KINDS.map(item => item.id));
const sourceKinds = new Set(SOURCE_KINDS.map(item => item.id));
const channels = new Set(CHANNELS.map(item => item.id));
const credibleSources = new Set(['witness', 'evidence', 'official']);
const certainties = new Set(['confirmed', 'unverified', 'disputed', 'debunked']);
const impacts = new Set(['positive', 'negative', 'mixed', 'neutral']);
const significances = new Set(Object.keys(weights));

function reject(message, strict) { if (strict) throw new TypeError(message); return null; }
function text(value, max, path, strict, required = false) {
  if (typeof value !== 'string') return reject(`${path} must be text.`, strict);
  const cleaned = value.trim();
  if (required && !cleaned) return reject(`${path} cannot be empty.`, strict);
  if (cleaned.length > max) return reject(`${path} is limited to ${max} characters.`, strict);
  return cleaned;
}
function list(value, limit, path, strict) {
  if (!Array.isArray(value)) { reject(`${path} must be a list.`, strict); return []; }
  if (value.length > limit) reject(`${path} is limited to ${limit} entries.`, strict);
  return value.slice(0, limit);
}
function id(value, path, strict) {
  return validId(value) ? value : reject(`${path} needs a safe, nonempty identifier.`, strict);
}
function enumValue(value, choices, path, strict) {
  return choices.has(value) ? value : reject(`${path} needs one of the supported options.`, strict);
}

export function normalizeReputationAudiences(value, { strict = false } = {}) {
  const result = [], ids = new Set();
  for (const [index, item] of list(value, REPUTATION_LIMITS.audiences, 'Reputation audiences', strict).entries()) {
    const path = `Audience ${index + 1}`;
    if (!isRecord(item)) { reject(`${path} must be a record.`, strict); continue; }
    const recordId = id(item.id, `${path} ID`, strict);
    if (recordId && ids.has(recordId)) { reject('Each reputation audience needs a unique ID.', strict); continue; }
    const name = text(item.name, REPUTATION_LIMITS.name, `${path} name`, strict, true);
    const kind = enumValue(item.kind, new Set(['place', 'faction', 'circle']), `${path} kind`, strict);
    const description = text(own(item, 'description') ? item.description : '', REPUTATION_LIMITS.description, `${path} description`, strict);
    if (!recordId || name === null || !kind || description === null) continue;
    // side: lawful, criminal or neither, and whether the player said so. nickname: what a settlement calls the player.
    const nickname = normalizeNickname(item.nickname);
    result.push(withAlso({ id: recordId, name, kind, description, ...(SIDES.includes(item.side) ? { side: item.side, ...(item.sideBy === 'you' ? { sideBy: 'you' } : {}) } : {}), ...(nickname ? { nickname } : {}) }, item.also, REPUTATION_LIMITS.name)); ids.add(recordId);
  }
  return result;
}

function normalizeSource(source, strict) {
  if (!isRecord(source)) return reject('Add a public source before saving this update.', strict);
  const kind = enumValue(source.kind, sourceKinds, 'Source type', strict);
  const name = text(source.name, REPUTATION_LIMITS.name, 'Source name', strict, true);
  const detail = text(source.detail, REPUTATION_LIMITS.sourceDetail, 'Source account or evidence', strict, true);
  const channel = enumValue(source.channel, channels, 'How the information spread', strict);
  if (!kind || name === null || detail === null || !channel) return null;
  return { kind, name, detail, channel };
}
function normalizeBounty(value, strict) {
  if (!isRecord(value)) return reject('Add the bounty notice details.', strict);
  const amount = value.amount;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || amount > REPUTATION_LIMITS.bountyAmount) return reject('Bounty amount must be a finite number from 0 to 1,000,000,000.', strict);
  const currency = text(value.currency, REPUTATION_LIMITS.currency, 'Bounty currency', strict, true);
  const issuer = text(value.issuer, REPUTATION_LIMITS.issuer, 'Bounty issuer', strict, true);
  const jurisdiction = text(value.jurisdiction, REPUTATION_LIMITS.jurisdiction, 'Bounty jurisdiction', strict, true);
  const terms = text(value.terms, REPUTATION_LIMITS.terms, 'Bounty terms', strict, true);
  const status = enumValue(value.status, new Set(['active', 'paid', 'withdrawn', 'expired']), 'Bounty status', strict);
  if ([currency, issuer, jurisdiction, terms, status].some(item => item === null)) return null;
  // Who stands behind it, when that is known: the law and people you wronged, or criminals and enemies.
  return { amount, currency, issuer, jurisdiction, terms, status, ...(['lawful', 'enemies'].includes(value.side) ? { side: value.side } : {}) };
}
function normalizeProfile(value, strict) {
  if (!isRecord(value)) return reject('Add the public occupation, family or connection details.', strict);
  const type = enumValue(value.type, new Set(['occupation', 'family', 'connection']), 'Public connection type', strict);
  const name = text(value.name, REPUTATION_LIMITS.name, 'Public connection name', strict, true);
  const relation = text(value.relation, 240, 'Public connection or role', strict, true);
  const organization = text(own(value, 'organization') ? value.organization : '', REPUTATION_LIMITS.name, 'Organization', strict);
  if (!type || name === null || relation === null || organization === null) return null;
  return { type, name, relation, ...(organization ? { organization, ...(SIDES.includes(value.side) ? { side: value.side } : {}) } : {}) };
}
function normalizeRecord(item, audiences, strict) {
  if (!isRecord(item)) return reject('Each reputation update must be a record.', strict);
  const recordId = id(item.id, 'Reputation update ID', strict);
  const eventId = id(own(item, 'eventId') ? item.eventId : item.id, 'Underlying event ID', strict);
  const kind = enumValue(item.kind, recordKinds, 'Update type', strict);
  if (!recordId || !eventId || !kind) return null;

  // Fail closed before copying private titles, summaries or source details.
  if (item.reported !== true) return reject('Unshared events cannot appear in public reputation. Add an established reporting path first.', strict);
  const recipientIds = [], recipients = new Set();
  for (const value of list(item.audienceIds, REPUTATION_LIMITS.audiences, 'Who received this information', strict)) {
    const audienceId = id(value, 'Recipient audience ID', strict);
    if (!audienceId || !audiences.has(audienceId)) {
      reject('Every recipient must be an existing audience.', strict); return null;
    }
    if (!recipients.has(audienceId)) { recipients.add(audienceId); recipientIds.push(audienceId); }
  }
  if (!recipientIds.length) return reject('Choose at least one audience that actually received this information.', strict);
  const source = normalizeSource(item.source, strict);
  const attribution = enumValue(item.attribution, new Set(['identified', 'alleged']), 'Player attribution', strict);
  const certainty = enumValue(item.certainty, certainties, 'Knowledge certainty', strict);
  if (!source || !attribution || !certainty) return null;
  if (certainty === 'confirmed' && (attribution !== 'identified' || !credibleSources.has(source.kind))) return reject('Confirmed knowledge needs identified attribution and a witness, evidence or official source. Keep hearsay and self-claims unverified.', strict);
  if (kind === 'deed' && (certainty !== 'confirmed' || attribution !== 'identified')) return reject('Known deeds need confirmed public attribution. Record uncertain allegations as rumors or news.', strict);
  if (kind === 'rumor' && certainty === 'confirmed') return reject('Rumors remain unverified, disputed or debunked. Record verified developments as a public deed or news update.', strict);
  if (kind === 'profile' && (certainty !== 'confirmed' || attribution !== 'identified')) return reject('Public occupation, family and connections need confirmed attribution. Unverified ties belong in rumors.', strict);
  if (kind === 'bounty' && certainty === 'confirmed' && source.kind !== 'official') return reject('A confirmed bounty notice needs an official source. This confirms the notice, not guilt.', strict);

  const title = text(item.title, REPUTATION_LIMITS.title, 'Update title', strict, true);
  const summary = text(own(item, 'summary') ? item.summary : '', REPUTATION_LIMITS.summary, 'Update summary', strict);
  const storyDate = text(own(item, 'storyDate') ? item.storyDate : '', REPUTATION_LIMITS.storyDate, 'Story date', strict);
  const impact = enumValue(item.impact, impacts, 'Audience reaction', strict);
  const significance = enumValue(item.significance, significances, 'Update significance', strict);
  if ([title, summary, storyDate, impact, significance].some(value => value === null)) return null;
  const result = { id: recordId, eventId, kind, title, summary, storyDate, audienceIds: recipientIds, reported: true, attribution, certainty, impact, significance, source };
  if (kind === 'bounty') { const bounty = normalizeBounty(item.bounty, strict); if (!bounty) return null; result.bounty = bounty; }
  if (kind === 'profile') { const profile = normalizeProfile(item.profile, strict); if (!profile) return null; result.profile = profile; }
  // What ordinary people make of it, whatever this audience thinks: 'good', 'bad', or nothing said.
  if (['deed', 'rumor', 'news'].includes(kind) && ['good', 'bad'].includes(item.public)) result.public = item.public;
  // Added by the story, in which message, and what changed since.
  if (item.by === 'story') result.by = 'story';
  if (isPlace(item.at) && item.at !== 0) result.at = item.at;
  const log = Array.isArray(item.log) ? item.log.filter(entry => isRecord(entry) && typeof entry.text === 'string' && entry.text.trim()).slice(-REPUTATION_LIMITS.log)
    .map(entry => ({ ...(isPlace(entry.at) && entry.at !== 0 ? { at: entry.at } : {}), text: entry.text.trim().slice(0, 200), ...(typeof entry.reason === 'string' && entry.reason.trim() ? { reason: entry.reason.trim().slice(0, 200) } : {}) })) : [];
  if (log.length) result.log = log;
  return result;
}

// Currency, issuer and jurisdiction compare without case or repeated spaces.
const identityText = value => value.trim().toLowerCase().replace(/\s+/g, ' ');
// Import and storage errors name the record they came from; editors pass the
// plain message because the open editor already shows which record it is.
function recordLabel(item, index) {
  const title = isRecord(item) && typeof item.title === 'string' ? item.title.trim().slice(0, 60) : '';
  return `Fame & Infamy update ${index + 1}${title ? ` (${title})` : ''}`;
}
export function normalizeReputationRecords(value, audiences, { strict = false, labelErrors = false } = {}) {
  const knownAudiences = new Set(normalizeReputationAudiences(audiences, { strict }).map(item => item.id));
  const result = [], ids = new Set(), publicEvents = new Set();
  let totalChars = 2;
  for (const [index, item] of list(value, REPUTATION_LIMITS.records, 'Public reputation updates', strict).entries()) {
    let record;
    try { record = normalizeRecord(item, knownAudiences, strict); }
    catch (error) { if (labelErrors) throw new TypeError(`${recordLabel(item, index)}: ${error.message}`); throw error; }
    if (!record) continue;
    const fail = message => reject(labelErrors ? `${recordLabel(item, index)}: ${message}` : message, strict);
    if (ids.has(record.id)) { fail('Each public update needs a unique ID.'); continue; }
    const eventKeys = record.kind === 'deed'
      ? record.audienceIds.map(audience => JSON.stringify(['deed', record.eventId, audience]))
      : record.kind === 'bounty'
        ? record.audienceIds.map(audience => JSON.stringify(['bounty', record.eventId, identityText(record.bounty.issuer), identityText(record.bounty.jurisdiction), identityText(record.bounty.currency), audience]))
        : [];
    if (eventKeys.some(key => publicEvents.has(key))) {
      fail(record.kind === 'bounty' ? 'This audience already has that bounty notice. Edit its existing notice instead of counting a repeated report twice.' : 'This audience already has a deed from that event. Edit its existing update instead of counting it twice.');
      continue;
    }
    const size = JSON.stringify(record).length + (result.length ? 1 : 0);
    if (totalChars + size > REPUTATION_LIMITS.totalChars) { fail('The reputation collection is too large. Export a copy before reducing older records.'); break; }
    result.push(record); ids.add(record.id); eventKeys.forEach(key => publicEvents.add(key)); totalChars += size;
  }
  return result;
}

export function getReputationAudiences(state) {
  return normalizeReputationAudiences(isRecord(state?.values) && own(state.values, 'reputation.audiences') ? state.values['reputation.audiences'] : []);
}
export function getReputationRecords(state) {
  return normalizeReputationRecords(isRecord(state?.values) && own(state.values, 'reputation.records') ? state.values['reputation.records'] : [], getReputationAudiences(state));
}
export function getActiveReputationAudience(state) {
  const audiences = getReputationAudiences(state), selected = state?.values?.['reputation.activeAudienceId'];
  return audiences.find(item => item.id === selected) || audiences[0] || null;
}
const recognitionLabel = score => score >= 70 ? 'Famous here' : score >= 40 ? 'Well known' : score >= 15 ? 'Known locally' : score > 0 ? 'Known to a few' : 'Unknown here';
const WORLD_RECOGNITION = 'Known everywhere';

// Every report of the chat, for what one audience thinks and for the world: checked once for all of them.
// now: the story time, for what has faded since.
export function standings(audiences, records, now = '') {
  const fade = fading(records, now);
  let world = null;
  return { fade, of: audience => scoresOf(records, audience, fade), get world() { return world ??= worldStanding(audiences, records, fade); },
    // What the settlements that make the world's opinion know best, biggest first.
    get best() { const ids = new Set(Object.values(this.world.places).flat().map(group => group.id)); return records.filter(record => record.kind === 'deed' && record.impact !== 'neutral' && record.audienceIds.some(id => ids.has(id))).sort((a, b) => weights[b.significance] - weights[a.significance]).map(record => record.title); } };
}
export function reputationView(state, audienceId = '', now = state?.host?.reputation?.now ?? '') {
  const audiences = getReputationAudiences(state);
  const audience = audienceId ? audiences.find(item => item.id === audienceId) || null : getActiveReputationAudience(state);
  // Apply reach and reporting before recovery limits, duplicate checks or
  // scoring. An unreached report must never displace this audience's facts.
  const raw = state?.values?.['reputation.records'];
  const reached = audience && Array.isArray(raw) ? raw.filter(item =>
    isRecord(item) && item.reported === true && Array.isArray(item.audienceIds) && item.audienceIds.includes(audience.id)) : [];
  const records = normalizeReputationRecords(reached, audiences), every = normalizeReputationRecords(Array.isArray(raw) ? raw : [], audiences), ids = new Set(every.flatMap(item => item.audienceIds.includes(audience?.id) ? [item.id] : []));
  const whole = records.every(item => ids.has(item.id)) ? every : [...every.filter(item => !item.audienceIds.includes(audience.id) && !records.some(own => own.id === item.id)), ...records];
  return audienceView(audiences, audience, records, standings(audiences, whole, now));
}
// One audience's view of the player. records: the checked reports that reached it. all: standings() of the chat.
export function audienceView(audiences, audience, records, all) {
  const byKind = Object.fromEntries(RECORD_KINDS.map(item => [item.id, records.filter(record => record.kind === item.id)]));
  const scores = audience ? all.of(audience) : { fame: 0, infamy: 0, standing: 0, recognition: 0, events: 0 }, isAll = !!audience && isWorld(audience);
  // The public is the whole world: a report that reached it is no title yet.
  const fameScore = isAll ? all.world.fame : scores.fame, infamyScore = isAll ? all.world.infamy : scores.infamy;
  const side = audience ? sideOf(audience) : '', sides = audience ? byKind.deed.map(record => deedSide(record, audience)) : [];
  const recognitionScore = scores.recognition;
  const hasUnconfirmedReports = records.some(item => ['unverified', 'disputed'].includes(item.certainty));
  const activeBounties = byKind.bounty.filter(item => item.bounty.status === 'active' && item.certainty === 'confirmed' && item.attribution === 'identified');
  const currencies = new Map();
  for (const item of activeBounties) {
    const key = identityText(item.bounty.currency), existing = currencies.get(key);
    if (existing) existing.amount += item.bounty.amount;
    else currencies.set(key, { currency: item.bounty.currency, amount: item.bounty.amount });
  }
  return {
    audience, records, byKind, fameScore, infamyScore, recognitionScore,
    recognitionLabel: isAll && all.world.open ? WORLD_RECOGNITION : recognitionScore === 0 && hasUnconfirmedReports ? 'Only unconfirmed reports' : recognitionLabel(recognitionScore), fameLabel: FAME_TITLES[titleRank(fameScore)], infamyLabel: INFAMY_TITLES[titleRank(infamyScore)],
    // What each title rests on, for the line under it: counts of confirmed
    // deeds and of distinct confirmed public events known to this audience.
    fameDeeds: sides.filter(item => item === 'fame').length, infamyDeeds: sides.filter(item => item === 'infamy').length, recognitionEvents: scores.events,
    // side: 'lawful', 'criminal', 'neither' or '' for unknown. An organization has a standing with you of its own, and
    // criminals only that. quiet: story days since anything notable. faded: how many titles that has cost.
    side, isWorld: isAll, isOrganization: !!audience && isOrganization(audience), judges: side !== 'criminal', standingScore: scores.standing, standingLabel: standingLabel(scores.standing, scores.divided, byKind.deed.some(item => ['positive', 'negative'].includes(item.impact))),
    likedDeeds: byKind.deed.filter(item => item.impact === 'positive').length, dislikedDeeds: byKind.deed.filter(item => item.impact === 'negative').length, quiet: all.fade.quiet, faded: all.fade.gone,
    nickname: audience?.nickname?.text || '',
    activeBounties, bountyTotals: [...currencies.values()], publicProfile: byKind.profile,
    knownFeats: byKind.deed.slice().reverse().sort((a, b) => weights[b.significance] - weights[a.significance]),
    buzzCount: [...byKind.rumor, ...byKind.news].filter(item => ['unverified', 'disputed'].includes(item.certainty)).length,
  };
}

const sampleAudiences = [
  { id: 'northbridge', name: 'Northbridge residents', kind: 'place', description: 'People reached by local conversation, public notices and the town bulletin.' },
  { id: 'watch', name: 'Northbridge Town Watch', kind: 'faction', description: 'The watch has its own reports and priorities. Its view need not match the town.' },
  { id: 'ashfen', name: 'Ashfen travelers', kind: 'circle', description: 'A distant circle with no established route for these local stories yet.' },
];
const publicRecord = (id, kind, title, summary, audienceIds, source, extra = {}) => ({
  id, eventId: id, kind, title, summary, storyDate: 'Early autumn · local example', audienceIds,
  reported: true, attribution: 'identified', certainty: 'confirmed', impact: 'neutral', significance: 'minor', source, ...extra,
});
const publicSource = (kind, name, detail, channel) => ({ kind, name, detail, channel });
const sampleRecords = [
  publicRecord('bridge_rescue', 'deed', 'The bridge rescue', 'Pulled two stranded travelers clear when the footbridge gave way.', ['northbridge', 'watch'], publicSource('witness', 'Maera Dunn, rescued traveler', 'Maera recognized the rescuer and gave her account to residents and the watch at the town meeting.', 'word_of_mouth'), { impact: 'positive', significance: 'notable' }),
  publicRecord('caravan_escort', 'deed', 'Brought the caravan home', 'Guided a delayed supply caravan safely into Northbridge.', ['northbridge'], publicSource('official', 'Northbridge Caravanners', 'The signed escort report credits the player by name. The guild shared the account with local customers.', 'organization'), { eventId: 'caravan_return', impact: 'positive' }),
  publicRecord('watch_gate', 'deed', 'The broken inspection gate', 'The watch condemns the damage caused while forcing passage through a closed inspection gate.', ['watch'], publicSource('official', 'Captain Voss', 'Two watch officers identified the player. Their damage report was read at the watch briefing.', 'organization'), { impact: 'negative', significance: 'notable' }),
  publicRecord('gray_fox_rumor', 'rumor', 'A friend among the Gray Foxes?', 'Market gossip links the player to a discreet trading circle. No reliable confirmation has surfaced.', ['northbridge'], publicSource('hearsay', 'Bram, market vendor', 'Bram repeated a second-hand claim to nearby stallholders; none could establish the supposed meeting.', 'word_of_mouth'), { certainty: 'unverified', attribution: 'alleged', impact: 'mixed' }),
  publicRecord('patron_rumor', 'rumor', 'A wealthy patron behind the journey', 'A gossip column suggests a noble household funds the player. Its source has been challenged.', ['northbridge'], publicSource('hearsay', 'The Northbridge Ledger gossip column', 'Readers saw the column, but the named household disputes its account and no contract has been produced.', 'press'), { certainty: 'disputed', attribution: 'alleged' }),
  publicRecord('cargo_notice', 'bounty', 'Wanted for questioning', 'A public notice seeks information locating the player for a missing-cargo inquiry. The notice is not proof of guilt.', ['northbridge', 'watch'], publicSource('official', 'Office of the Harbor Magistrate', 'The signed notice names the player and is posted at the harbor gate and watch office.', 'notice'), { bounty: { amount: 250, currency: 'silver', issuer: 'Harbor Magistrate', jurisdiction: 'Northbridge harbor district', terms: 'Information leading to the player being interviewed by the watch. No finding of guilt is recorded.', status: 'active' } }),
  publicRecord('caravan_bulletin', 'news', 'Supply caravan reaches Northbridge', 'The town bulletin repeats the guild account of the safe arrival and names the player as escort.', ['northbridge'], publicSource('official', 'Northbridge town bulletin', 'The bulletin cites the guild escort report already known to local customers; this is the same caravan event.', 'press'), { eventId: 'caravan_return', impact: 'positive' }),
  publicRecord('public_occupation', 'profile', 'Caravan guide', 'Listed publicly as an available guide for local trade routes.', ['northbridge'], publicSource('official', 'Caravanners service register', 'The public service board lists the player by name with the guide role.', 'organization'), { profile: { type: 'occupation', name: 'Caravan guide', relation: 'Available through the Northbridge Caravanners' } }),
  publicRecord('public_family', 'profile', 'Rowan', 'A partnership acknowledged in the town’s public register.', ['northbridge'], publicSource('official', 'Northbridge public register', 'The player and Rowan publicly registered the partnership; residents can consult the entry.', 'organization'), { profile: { type: 'family', name: 'Rowan', relation: 'Partner · publicly acknowledged' } }),
  publicRecord('public_connection', 'profile', 'Northbridge Caravanners', 'A professional connection established by public escort work.', ['northbridge'], publicSource('official', 'Caravanners contract board', 'The guild named the player as an occasional escort on its public contracting board.', 'notice'), { profile: { type: 'connection', name: 'Northbridge Caravanners', relation: 'Occasional escort and professional contact' } }),
];
export const reputationDefaults = {
  'reputation.subjectName': '{user}',
  'reputation.activeAudienceId': 'northbridge',
  'reputation.audiences': normalizeReputationAudiences(sampleAudiences, { strict: true }),
  'reputation.records': normalizeReputationRecords(sampleRecords, sampleAudiences, { strict: true }),
};
