// Quest records kept in the workspace. In a chat, the story offers, moves and
// finishes them by itself (see quest-tracking.js); getQuests shows the journal
// with those reports applied. Rewards are only recorded, never paid.
import { isPlace } from './message-place.js';
const metadata = entries => Object.freeze(entries.map(entry => Object.freeze(entry)));
export const QUEST_STATUSES = metadata([
  { id: 'offered', label: 'Offered' }, { id: 'active', label: 'In progress' },
  { id: 'ready', label: 'Ready to report' }, { id: 'completed', label: 'Completed' },
  { id: 'failed', label: 'Failed' }, { id: 'abandoned', label: 'Abandoned' },
]);
export const QUEST_KINDS = metadata([{ id: 'quest', label: 'Quest' }, { id: 'task', label: 'Task' }, { id: 'chore', label: 'Chore' }]);
export const GIVER_KINDS = metadata([{ id: 'guild', label: 'Guild' }, { id: 'npc', label: 'NPC' }, { id: 'other', label: 'Other giver' }]);
export const REWARD_MODES = metadata([{ id: 'unspecified', label: 'Not specified' }, { id: 'none', label: 'No reward offered' }, { id: 'specified', label: 'Specified reward' }]);
export const QUEST_LIMITS = Object.freeze({
  records: 80, objectives: 12, id: 80, title: 140, giverName: 120,
  description: 1600, additionalInfo: 1600, location: 160, deadline: 120, dueFrom: 80,
  notes: 1200, rewardText: 600, objectiveText: 240, count: 1000000,
  log: 20, logText: 240,
  totalChars: 800000,
});

const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const reserved = new Set(['__proto__', 'prototype', 'constructor']);
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) && !reserved.has(value);
const statuses = new Set(QUEST_STATUSES.map(item => item.id));
const kinds = new Set(QUEST_KINDS.map(item => item.id));
const giverKinds = new Set(GIVER_KINDS.map(item => item.id));
const rewardModes = new Set(REWARD_MODES.map(item => item.id));
const history = new Set(['completed', 'failed', 'abandoned']);
const ongoing = new Set(['active', 'ready']);

// Control characters and invisible text-direction overrides can hide or reorder
// what a quest says. Line breaks and tabs are fine.
const HIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const HIDDEN_ALL = new RegExp(HIDDEN.source, 'g');
export const cleanQuestText = value => String(value ?? '').replace(HIDDEN_ALL, '');
const formatted = value => value.toLocaleString('en-US');

function reject(message, strict) { if (strict) throw new TypeError(message); return null; }
function text(value, max, label, strict, required = false) {
  if (typeof value !== 'string') return reject(`${label} must be text.`, strict);
  if (HIDDEN.test(value) && strict) return reject(`${label} contains hidden control or text-direction characters. Remove them and try again.`, strict);
  const clean = cleanQuestText(value).trim();
  if (required && !clean) return reject(`${label} cannot be empty.`, strict);
  if (clean.length > max) return reject(`${label} is limited to ${max} characters.`, strict);
  return clean;
}
function option(value, choices, label, strict) {
  return choices.has(value) ? value : reject(`${label} needs one of the supported options.`, strict);
}
function identifier(value, label, strict) {
  return validId(value) ? value : reject(`${label} needs a safe, nonempty identifier.`, strict);
}
function count(value, min, max, label, strict) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
    ? value : reject(`${label} must be a whole number from ${formatted(min)} to ${formatted(max)}.`, strict);
}
function optionalText(item, key, max, label, strict) {
  return text(own(item, key) ? item[key] : '', max, label, strict);
}
function normalizeObjectives(value, strict) {
  if (!Array.isArray(value) || !value.length || value.length > QUEST_LIMITS.objectives) {
    return reject(`Each quest needs from 1 to ${QUEST_LIMITS.objectives} objectives.`, strict);
  }
  const result = [], ids = new Set();
  for (const item of value) {
    // Never discard one malformed goal and declare the remaining goals complete.
    if (!isRecord(item)) return reject('Each objective must be a record.', strict);
    const id = identifier(item.id, 'Objective ID', strict);
    const label = text(item.text, QUEST_LIMITS.objectiveText, 'Objective', strict, true);
    const target = count(item.target, 1, QUEST_LIMITS.count, 'Objective target', strict);
    const current = target === null ? null : count(item.current, 0, target, 'Objective progress', strict);
    if (!id || label === null || target === null || current === null) return null;
    if (ids.has(id)) return reject('Objectives in a quest need unique IDs.', strict);
    result.push({ id, text: label, current, target }); ids.add(id);
  }
  return result;
}
function normalizeReward(value, strict) {
  if (!isRecord(value)) return reject('Add the reward terms, even when they were not specified.', strict);
  const mode = option(value.mode, rewardModes, 'Reward terms', strict);
  const description = text(own(value, 'text') ? value.text : '', QUEST_LIMITS.rewardText, 'Reward description', strict, mode === 'specified');
  const received = own(value, 'received') ? value.received : false;
  if (typeof received !== 'boolean') return reject('Reward receipt must be true or false.', strict);
  if (!mode || description === null) return null;
  if (mode !== 'specified') {
    if (received || description) reject('An unspecified or absent reward cannot have a description or be marked received. Specify the reward terms first.', strict);
    return { mode, text: '', received: false };
  }
  return { mode, text: description, received };
}
// What the story changed and in which message, newest last.
function normalizeLog(value, strict) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return reject('Quest changes must be a list.', strict) ?? [];
  const result = [];
  for (const entry of value.slice(-QUEST_LIMITS.log)) {
    const change = isRecord(entry) && typeof entry.text === 'string' ? cleanQuestText(entry.text).trim().slice(0, QUEST_LIMITS.logText) : '';
    if (!change || !isPlace(entry.at) || entry.at === 0) { reject('Each quest change needs a message number and a text.', strict); continue; }
    const reason = typeof entry.reason === 'string' ? cleanQuestText(entry.reason).trim().slice(0, QUEST_LIMITS.logText) : '';
    result.push({ at: entry.at, text: change, ...(reason ? { reason } : {}) });
  }
  return result;
}
function normalizeQuest(item, strict) {
  if (!isRecord(item)) return reject('Each quest must be a record.', strict);
  const id = identifier(item.id, 'Quest ID', strict);
  const kind = option(item.kind, kinds, 'Quest type', strict);
  const title = text(item.title, QUEST_LIMITS.title, 'Quest title', strict, true);
  let status = option(item.status, statuses, 'Quest status', strict);
  const description = optionalText(item, 'description', QUEST_LIMITS.description, 'Quest description', strict);
  const additionalInfo = optionalText(item, 'additionalInfo', QUEST_LIMITS.additionalInfo, 'Additional information', strict);
  const location = optionalText(item, 'location', QUEST_LIMITS.location, 'Quest location', strict);
  const deadline = optionalText(item, 'deadline', QUEST_LIMITS.deadline, 'Quest deadline', strict);
  // The story time the deadline was given at: "within 5 days" counts from there.
  const dueFrom = optionalText(item, 'dueFrom', QUEST_LIMITS.dueFrom, 'Start of the quest deadline', strict);
  const notes = optionalText(item, 'notes', QUEST_LIMITS.notes, 'Quest notes', strict);
  if (!isRecord(item.giver)) return reject('Add the NPC, guild or other giver.', strict);
  const giverKind = option(item.giver.kind, giverKinds, 'Giver type', strict);
  const giverName = text(item.giver.name, QUEST_LIMITS.giverName, 'Giver name', strict, true);
  const objectives = normalizeObjectives(item.objectives, strict);
  const reward = normalizeReward(item.reward, strict);
  if ([id, kind, title, status, description, additionalInfo, location, deadline, dueFrom, notes, giverKind, giverName, objectives, reward].some(value => value === null)) return null;
  const log = normalizeLog(own(item, 'log') ? item.log : undefined, strict);
  const allMet = objectives.every(objective => objective.current === objective.target);
  if ((status === 'ready' || status === 'completed') && !allMet) {
    reject('Ready-to-report or completed quests need every objective fulfilled. Correct the progress or use In progress.', strict);
    status = 'active';
  } else if (status === 'active' && allMet) status = 'ready';
  return { id, kind, title, description, additionalInfo, giver: { kind: giverKind, name: giverName }, location, deadline, ...(deadline && dueFrom ? { dueFrom } : {}), status, objectives, reward, notes,
    ...(log.length ? { log } : {}) };
}

export function normalizeQuests(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { reject('Quests & Tasks must be a list.', strict); return []; }
  if (value.length > QUEST_LIMITS.records) reject(`Keep no more than ${QUEST_LIMITS.records} quests in this preview.`, strict);
  const result = [], ids = new Set();
  let totalChars = 2;
  for (const item of value) {
    if (result.length >= QUEST_LIMITS.records) break;
    const record = normalizeQuest(item, strict);
    if (!record) continue;
    if (ids.has(record.id)) { reject('Every quest needs a unique ID.', strict); continue; }
    const size = JSON.stringify(record).length + (result.length ? 1 : 0);
    if (totalChars + size > QUEST_LIMITS.totalChars) { reject('The quest collection is too large. Export a copy before reducing older records.', strict); break; }
    result.push(record); ids.add(record.id); totalChars += size;
  }
  return result;
}
// quest-tracking.js registers how the story's reports are read and taken in, so
// every reader sees the journal as the story left it, and every writer keeps it.
let projector = null;
export function setQuestProjector(value) { projector = value && typeof value.read === 'function' && typeof value.takeIn === 'function' ? value : null; }
export function setQuests(state, records) {
  projector?.takeIn(state);
  state.values['questState.records'] = records;
}
export function getQuests(state) {
  if (projector && state?.nativeMode === true) {
    let shown = null;
    try { shown = projector.read(state); } catch { shown = null; }
    if (Array.isArray(shown)) return normalizeQuests(shown);
  }
  return normalizeQuests(isRecord(state?.values) && own(state.values, 'questState.records') ? state.values['questState.records'] : []);
}
export function questProgress(record) {
  const objectives = isRecord(record) ? normalizeObjectives(record.objectives, false) : null;
  if (!objectives) return { current: 0, target: 0, percent: 0, met: 0, total: 0, allMet: false };
  const current = objectives.reduce((sum, objective) => sum + objective.current, 0);
  const target = objectives.reduce((sum, objective) => sum + objective.target, 0);
  const met = objectives.filter(objective => objective.current === objective.target).length;
  return { current, target, percent: Math.round(current / target * 100), met, total: objectives.length, allMet: met === objectives.length };
}
const readyFirst = list => [...list].sort((a, b) => (a.status === 'ready' ? 0 : 1) - (b.status === 'ready' ? 0 : 1));
export function questView(state, { filter = 'ongoing' } = {}) {
  const records = readyFirst(getQuests(state));
  const groups = {
    ongoing: records.filter(record => ongoing.has(record.status)),
    offered: records.filter(record => record.status === 'offered'),
    history: records.filter(record => history.has(record.status)),
  };
  const counts = { ongoing: groups.ongoing.length, offered: groups.offered.length, history: groups.history.length, ready: records.filter(record => record.status === 'ready').length };
  const selected = ['ongoing', 'offered', 'history'].includes(filter) ? filter : 'ongoing';
  return { records, visible: groups[selected], counts };
}
export function withQuestProgress(record, objectiveId, current) {
  const [quest] = normalizeQuests([record], { strict: true });
  if (!ongoing.has(quest.status)) throw new TypeError('Accept or reopen this quest before changing quick progress.');
  const target = quest.objectives.find(objective => objective.id === objectiveId);
  if (!target) throw new TypeError('That objective is no longer available.');
  count(current, 0, target.target, 'Objective progress', true);
  const objectives = quest.objectives.map(objective => objective.id === objectiveId ? { ...objective, current } : { ...objective });
  const status = objectives.every(objective => objective.current === objective.target) ? 'ready' : 'active';
  return normalizeQuests([{ ...quest, objectives, status }], { strict: true })[0];
}

const samples = [
  {
    id: 'blue_forest_goblins', kind: 'quest', title: 'Kill 5 goblins',
    description: 'The guild master asked me to kill five goblins in Blue Forest.',
    additionalInfo: 'The guild master said the goblins usually ambush lone adventurers for their loot.',
    giver: { kind: 'guild', name: 'Northbridge Adventurers’ Guild' }, location: 'Blue Forest', deadline: '', status: 'active',
    objectives: [{ id: 'goblins', text: 'Goblins defeated in Blue Forest', current: 2, target: 5 }],
    reward: { mode: 'unspecified', text: '', received: false }, notes: '',
  },
  {
    id: 'mira_satchel', kind: 'task', title: 'Return Mira’s lost satchel',
    description: 'Mira asked me to find her lost satchel and bring it back to the inn.',
    additionalInfo: 'She said it had a blue ribbon tied to the handle.',
    giver: { kind: 'npc', name: 'Mira, the innkeeper' }, location: 'Northbridge inn', deadline: '', status: 'ready',
    objectives: [{ id: 'recover_satchel', text: 'Recover Mira’s satchel', current: 1, target: 1 }],
    reward: { mode: 'specified', text: '5 gold', received: false }, notes: 'The satchel has been found. Return to Mira to report and hand it in.',
  },
  {
    id: 'eastern_road_notice', kind: 'task', title: 'Inspect the eastern road',
    description: 'A guild notice asks for a volunteer to check a reported obstruction on the eastern road.',
    additionalInfo: 'The posting asks for a report before anyone attempts to clear the route.',
    giver: { kind: 'guild', name: 'Northbridge Adventurers’ Guild' }, location: 'Eastern road', deadline: '', status: 'offered',
    objectives: [{ id: 'inspect_route', text: 'Inspect the reported obstruction', current: 0, target: 1 }],
    reward: { mode: 'none', text: '', received: false }, notes: 'An offer only; the player has not accepted this task.',
  },
];
// The tracked quest is pinned to the top of the reply panel while it is in progress.
// questState.absorbed and the tail say which replies are already part of the records.
export const questDefaults = { 'questState.records': samples, 'questState.tracked': '',
  'questState.tracking': true, 'questState.absorbed': Object.freeze([]), 'questState.tailIndex': -1, 'questState.tailKeys': Object.freeze([]) };
