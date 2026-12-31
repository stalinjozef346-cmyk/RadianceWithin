import { storyDefaults, startNumber } from './story-panels.js';
import { fittingBlockTag } from './reply-blocks.js';
import { isPlace } from './message-place.js';
import { normalizeStoryApprovals } from '../story-runtime-approvals.js';
import { settingsDefaults } from './settings-panel.js';
import { SYSTEMS, systemDefaults, systemOn } from './systems.js';
import { LANGUAGE_KEY, PRONOUNS_KEY, storyLanguage, storyPronouns } from '../story-language.js';
import { currencyDefaults, normalizeCurrencies } from './world-currency.js';
import { BODY_KEY, bodyDefaults, normalizeBodyValue, unassessedBodyRecords } from './body-state-model.js';
import { familyDefaults, normalizeFamilyBots } from './family-model.js';
import { buildingDefaults, normalizeBuildingLocations, normalizeBuildingScene } from './building-model.js';
import { ROOMS_KEY, normalizeRooms } from './rooms-model.js';
import { reputationDefaults, normalizeReputationAudiences, normalizeReputationRecords } from './reputation-model.js';
import { normalizeTurns } from './infamy.js';
import { FAME_KEY, fameDefaults } from './reputation-tracking.js';
import { RIVALS_KEY, rivalTrackingDefaults } from './rivals-tracking.js';
import { FAMILY_KEY, familyTrackingDefaults } from './family-tracking.js';
import { RELATIONS_KEY, relationsTrackingDefaults } from './relations-tracking.js';
import { questDefaults, normalizeQuests } from './quest-model.js';
import { QUESTS_KEY } from './quest-tracking.js';
import { LAST_REPLY_PARTS, lastReplyDefaults, normalizeLastReply } from './last-reply.js';
import { rivalDefaults, normalizeRivalData } from './rival-model.js';
import { relationshipDefaults, normalizeRelationshipData } from './npc-relationship-model.js';
import { WORLD_KEY, castFromPeople, normalizeBefore, normalizeCard, normalizeCast, normalizeInventoryLog, normalizeItems, normalizeOff, normalizePlayer, normalizeWealth } from './world-model.js';
import { clockValue, splitTime } from './world-clock.js';
import { BONDS_KEY, BONDS_LIMITS, normalizeBase, normalizeBondPeople, oldStarts } from './bonds-model.js';
import { normalizeStanding } from './standing.js';
import { ABILITIES_KEY, abilitiesDefaults, normalizeAbilities } from './abilities-model.js';
import { SEEDS_KEY, seedsDefaults, normalizeSeeds } from './seeds-model.js';
import { NOTEBOOK_KEY, TRUTH_MARK } from './notebook-model.js';
import { writingDefaults, normalizeWritingIgnore } from './writing-check-model.js';
import { normalizeOwnPhrases } from './own-phrases.js';

export const STORAGE_KEY = 'radiance-within:workspace:v3';
export const LEGACY_STORAGE_KEYS = ['radiance-within:workspace:v2', 'megumin-ui-studio:v1'];
export const EXPORT_FORMAT = 'radiance-within-preview';
export const TAB_IDS = Object.freeze(['preset', 'addons', 'writing', 'devmode', 'blocks', 'world', 'inventory', 'bonds', 'abilities', 'quests', 'body', 'family', 'layout', 'reputation', 'rivals', 'relationships', 'notebook', 'settings']);
export const defaultValues = { ...storyDefaults, ...lastReplyDefaults, ...settingsDefaults, ...structuredClone(systemDefaults), ...bodyDefaults, ...familyDefaults, ...structuredClone(familyTrackingDefaults), ...buildingDefaults, ...reputationDefaults, ...structuredClone(fameDefaults), ...currencyDefaults, ...questDefaults, ...rivalDefaults, ...structuredClone(rivalTrackingDefaults), ...relationshipDefaults, ...structuredClone(relationsTrackingDefaults), ...abilitiesDefaults, ...seedsDefaults, ...writingDefaults };

// The Character Sheet block was removed: a stack that still lists it drops it.
// Choices was removed: a saved stack that still lists it simply drops it.
const builtInBlocks = new Set(['world', 'inventory', 'quests', 'body', 'chatter', 'bonds']);
// Tags a custom block could use before the Inventory and World State tracking claimed them.
const WORLD_TAGS = new Set(['inventory', 'inventory_update', 'current_world_state', 'current_inventory']);
// Tags a custom block could use before Bonds tracking claimed them.
const BONDS_TAGS = new Set(['bonds_update', 'current_bonds']);
// And Abilities tracking.
const ABILITIES_TAGS = new Set(['abilities_update', 'player_abilities']);
const FAME_TAGS = new Set(['fame_update', 'player_reputation']);
const RIVALS_TAGS = new Set(['rivals_update', 'current_rivals']);
const FAMILY_TAGS = new Set(['family_update', 'current_family']);
const RELATIONS_TAGS = new Set(['relations_update', 'current_relations']);
const ROOMS_TAGS = new Set(['room_update', 'current_room', 'known_room']);
// And quest tracking.
const QUESTS_TAGS = new Set(['quests_update', 'current_quests']);
// And Planted Seeds.
const SEEDS_TAGS = new Set(['seeds_update', 'planted_seeds']);
const reservedIds = new Set(['__proto__', 'constructor', 'prototype']);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const clone = value => structuredClone(value);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value) && !reservedIds.has(value);

function invalid(path, expectation, strict) {
  if (strict) throw new TypeError(`${path} must be ${expectation}.`);
}

function scalar(value, fallback, path, strict) {
  const type = typeof fallback;
  if (typeof value !== type || type === 'number' && !Number.isFinite(value)) {
    invalid(path, type === 'number' ? 'a finite number' : `a ${type}`, strict);
    return fallback;
  }
  if (type === 'string' && value.length > 65536) {
    invalid(path, 'text up to 65536 characters', strict);
    return value.slice(0, 65536);
  }
  return value;
}

function stringField(record, key, fallback, path, strict) {
  return own(record, key) ? scalar(record[key], fallback, `${path}.${key}`, strict) : fallback;
}

function requiredString(record, key, path, strict) {
  const value = stringField(record, key, '', path, strict).trim();
  if (!value) invalid(`${path}.${key}`, 'a non-empty string', strict);
  return value;
}

function recordId(record, path, strict) {
  const id = requiredString(record, 'id', path, strict);
  if (!safeId(id)) {
    invalid(`${path}.id`, 'an identifier using letters, digits, underscores, or hyphens', strict);
    return '';
  }
  return id;
}

const ABSORBED_LIMIT = 20000;

function arrayValue(value, fallback, path, strict) {
  if (!Array.isArray(value)) {
    invalid(path, 'an array', strict);
    return clone(fallback);
  }
  // The keys of replies already taken in are kept for the life of a long chat.
  const limit = path === 'demo.notebook' ? 100 : path.endsWith('.absorbed') ? ABSORBED_LIMIT : 1000;
  if (value.length > limit) {
    invalid(path, `a list of at most ${limit} items`, strict);
    return value.slice(0, limit);
  }
  return value;
}

function stringArray(value, fallback, path, strict) {
  const result = new Set();
  arrayValue(value, fallback, path, strict).forEach((item, index) => {
    if (typeof item !== 'string') {
      invalid(`${path}[${index}]`, 'a string', strict);
      return;
    }
    result.add(item);
  });
  return [...result];
}

function recordArray(value, fallback, path, strict, cleanRecord) {
  const result = [];
  const ids = new Set();
  arrayValue(value, fallback, path, strict).forEach((item, index) => {
    const itemPath = `${path}[${index}]`;
    if (!isRecord(item)) {
      invalid(itemPath, 'an object', strict);
      return;
    }
    const record = cleanRecord(item, itemPath);
    if (!record) return;
    if (record.id && ids.has(record.id)) {
      invalid(`${itemPath}.id`, 'unique within this list', strict);
      return;
    }
    if (record.id) ids.add(record.id);
    result.push(record);
  });
  return result;
}

function normalizeCustomBlocks(value, strict) {
  const taken = new Set((Array.isArray(value) ? value : []).map(block => String(isRecord(block) ? block.tag : '').toLowerCase()));
  return recordArray(value, [], 'blockStack.custom', strict, (item, path) => {
    const id = recordId(item, path, strict);
    const label = requiredString(item, 'label', path, strict);
    const tag = requiredString(item, 'tag', path, strict);
    if (id === 'quests') invalid(`${path}.id`, 'a custom identifier different from the built-in quests HUD', strict);
    if (!id || !label || builtInBlocks.has(id)) return null;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(tag)) {
      invalid(`${path}.tag`, 'a tag beginning with a letter or underscore', strict);
      return null;
    }
    // Replies are only asked for, and read with, tags that begin with a letter, have
    // up to 40 characters and are not used by a built-in block. An older block
    // outside that (a tag a later version gave a tracker included) keeps its content
    // under a tag that fits, without failing the save: the host reads it the same way,
    // and only the block editor turns a reserved tag away.
    const ownTag = fittingBlockTag(tag, taken);
    const kind = stringField(item, 'kind', 'fields', path, strict);
    const visibility = stringField(item, 'visibility', 'open', path, strict);
    return {
      id, label, tag: ownTag,
      kind: ['fields', 'text'].includes(kind) ? kind : 'fields',
      desc: stringField(item, 'desc', '', path, strict),
      content: stringField(item, 'content', '', path, strict),
      visibility: ['open', 'hidden'].includes(visibility) ? visibility : 'open',
    };
  });
}

function normalizeFields(value, key, strict) {
  return recordArray(value, defaultValues[key], key, strict, (item, path) => {
    const label = requiredString(item, 'label', path, strict);
    if (!label) return null;
    const requestedType = stringField(item, 'type', 'meter', path, strict);
    const type = ['meter', 'number', 'text', 'list'].includes(requestedType) ? requestedType : 'meter';
    const record = { label, type };
    if (type === 'meter') record.max = Math.max(1, own(item, 'max') ? scalar(item.max, 100, `${path}.max`, strict) : 100);
    // A Bonds tracker may say what it measures. The pace and starting value it had before 0.5.0 are gone.
    if (key === 'blockFields.bonds') {
      const about = stringField(item, 'about', '', path, strict).trim().slice(0, BONDS_LIMITS.about);
      // The names it had before: other chats may still tell of it by one of them.
      const was = (Array.isArray(item.was) ? item.was : []).filter(name => typeof name === 'string' && name.trim()).map(name => name.trim().slice(0, BONDS_LIMITS.field)).slice(-BONDS_LIMITS.was);
      return { ...record, ...(about ? { about } : {}), ...(was.length ? { was } : {}) };
    }
    const numeric = ['meter', 'number'].includes(type);
    const startDefault = numeric ? 0 : '';
    const start = own(item, 'start') ? item.start : startDefault;
    if (typeof start !== 'string' && (typeof start !== 'number' || !Number.isFinite(start))) {
      invalid(`${path}.start`, 'a string or finite number', strict);
      record.start = startDefault;
    } else if (numeric) {
      // A meter or number starts at a number; a meter stays within 0 and its maximum.
      record.start = type === 'meter' ? startNumber(start, record.max) : startNumber(start);
    } else record.start = String(start);
    return record;
  });
}

function normalizeNotebook(value, strict) {
  return recordArray(value, defaultValues['demo.notebook'], 'demo.notebook', strict, (item, path) => {
    const id = recordId(item, path, strict);
    const truth = requiredString(item, 'truth', path, strict);
    if (!id || !truth) return null;
    const clues = own(item, 'clues') ? recordArray(item.clues, [], `${path}.clues`, strict, (clue, cluePath) => {
      const text = requiredString(clue, 'text', cluePath, strict);
      if (!text) return null;
      const turn = own(clue, 'turn') ? scalar(clue.turn, 0, `${cluePath}.turn`, strict) : 0;
      // Below zero in a chat that goes on from another one (message-place.js).
      return { turn: isPlace(Math.round(turn)) ? Math.round(turn) : 0, text };
    }) : [];
    return {
      id, truth,
      hiddenFrom: stringField(item, 'hiddenFrom', '', path, strict),
      when: stringField(item, 'when', '', path, strict),
      changes: stringField(item, 'changes', '', path, strict),
      clueIdeas: stringField(item, 'clueIdeas', '', path, strict),
      clues,
      past: own(item, 'past') ? scalar(item.past, false, `${path}.past`, strict) : false,
      ...notebookExtras(item, path, strict),
    };
  });
}
// Optional notebook fields: who added a truth and how a filed truth was resolved.
function notebookExtras(item, path, strict) {
  const extra = {};
  if (own(item, 'origin')) {
    if (item.origin === 'story') extra.origin = 'story';
    else if (item.origin !== 'author') invalid(`${path}.origin`, '"story" or "author"', strict);
  }
  if (own(item, 'addedAt')) {
    if (isPlace(item.addedAt)) extra.addedAt = item.addedAt;
    else invalid(`${path}.addedAt`, 'a reply number', strict);
  }
  if (own(item, 'resolved') && item.resolved !== null) {
    const resolved = item.resolved;
    if (!isRecord(resolved) || !NOTEBOOK_RESOLUTIONS.has(resolved.how)) invalid(`${path}.resolved`, 'how the truth was resolved', strict);
    else if (item.past === true) {
      extra.resolved = { how: resolved.how, note: '' };
      if (own(resolved, 'note')) {
        if (typeof resolved.note === 'string' && resolved.note.length <= 400) extra.resolved.note = resolved.note;
        else invalid(`${path}.resolved.note`, 'text of at most 400 characters', strict);
      }
      if (own(resolved, 'at')) {
        if (isPlace(resolved.at)) extra.resolved.at = resolved.at;
        else invalid(`${path}.resolved.at`, 'a reply number', strict);
      }
    }
  }
  return extra;
}
const NOTEBOOK_RESOLUTIONS = new Set(['player', 'offscreen', 'out', 'learned', 'user']);

function normalizeColorAssignments(value, strict) {
  return recordArray(value, defaultValues['dialogueColors.assignments'], 'dialogueColors.assignments', strict, (item, path) => {
    const id = recordId(item, path, strict);
    const name = requiredString(item, 'name', path, strict);
    if (!id || !name) return null;
    let color = stringField(item, 'color', '#F2D08C', path, strict);
    if (!/^#[0-9a-f]{6}$/i.test(color)) {
      invalid(`${path}.color`, 'a six-digit hex color such as #F2D08C', strict);
      color = '#F2D08C';
    }
    const sourceAvatar = stringField(item, 'sourceAvatar', '', path, strict);
    if (sourceAvatar.length > 512) invalid(`${path}.sourceAvatar`, 'a card identifier up to 512 characters', strict);
    return {
      id, name, color: color.toUpperCase(),
      sourceAvatar: sourceAvatar.length <= 512 ? sourceAvatar : '',
      traits: stringField(item, 'traits', '', path, strict),
      avoid: stringField(item, 'avoid', '', path, strict),
    };
  });
}

function normalizeArray(value, key, strict, nativeMode) {
  if (key === 'storyReports.approvals') return normalizeStoryApprovals(value, {strict});
  if (key === 'questState.records') return normalizeQuests(value, { strict });
  if (key === 'reputation.turns') return normalizeTurns(value, item => FAME_KEY.test(item));
  if (key === 'reputation.audiences') return normalizeReputationAudiences(value, { strict });
  if (key === 'world.currencies') return normalizeCurrencies(value, { strict });
  if (key === 'buildingLayout.locations') return normalizeBuildingLocations(value, { strict });
  if (key === 'buildingLayout.rooms') return normalizeRooms(value);
  if (key === 'familyTree.bots') return normalizeFamilyBots(value, { strict });
  if (['bodyState.regions', 'bodyState.organs', 'bodyState.trackers', 'bodyState.armor'].includes(key)) return normalizeBodyValue(value, key, { strict, nativeMode });
  if (key === 'dialogueColors.assignments') return normalizeColorAssignments(value, strict);
  if (key === 'blockStack.custom') return normalizeCustomBlocks(value, strict);
  if (key === 'blockFields.bonds' || key === 'blockFields.sheet') return normalizeFields(value, key, strict);
  if (key === 'demo.notebook') return normalizeNotebook(value, strict);
  if (key === 'world.cast') return normalizeCast(value, { strict });
  if (key === 'world.card') return normalizeCard(value, { strict });
  if (key === 'world.off') { const list = stringArray(value, [], key, strict); return normalizeOff(list); }
  if (key === 'inventory.items') return normalizeItems(value, { strict });
  if (key === 'inventory.wealth') return normalizeWealth(value, { strict });
  if (key === 'inventory.log') return normalizeInventoryLog(value, { strict });
  if (key === 'bonds.people') return normalizeBondPeople(value, { strict });
  if (key === 'bonds.base') return normalizeBase(value);
  if (key === 'abilities.items') return normalizeAbilities(value, { strict });
  if (key === 'seeds.items') return normalizeSeeds(value, { strict });
  if (key === 'writing.own') { const list = stringArray(value, [], key, strict); return normalizeOwnPhrases(list); }
  if (key === 'writing.ignore') { const list = stringArray(value, [], key, strict); return normalizeWritingIgnore(list); }
  return stringArray(value, defaultValues[key], key, strict);
}

export function validateValues(values, { strict = true, nativeMode = false } = {}) {
  if (!isRecord(values)) {
    invalid('values', 'an object', strict);
    return clone(defaultValues);
  }
  // Introduce the new reply tab once for older workspaces. Preserve a custom
  // block that previously used the new built-in ID rather than dropping it.
  const newBodyFeature = !own(values, 'bodyState.enabled');
  const newQuestFeature = !own(values, 'questState.records');
  if (newBodyFeature && Array.isArray(values['blockStack.custom']) && values['blockStack.custom'].some(block => isRecord(block) && block.id === 'body')) {
    const ids = new Set(values['blockStack.custom'].map(block => block?.id));
    let migratedId = 'custom_body';
    for (let suffix = 2; ids.has(migratedId); suffix++) migratedId = `custom_body_${suffix}`;
    values = { ...values, 'blockStack.custom': values['blockStack.custom'].map(block => isRecord(block) && block.id === 'body' ? { ...block, id: migratedId } : block) };
    if (Array.isArray(values['blockStack.order'])) values['blockStack.order'] = values['blockStack.order'].map(id => id === 'body' ? migratedId : id);
    if (own(values, 'blockStack.overrides.body.visibility')) values[`blockStack.overrides.${migratedId}.visibility`] = values['blockStack.overrides.body.visibility'];
    delete values['blockStack.overrides.body.visibility'];
  }
  if (newQuestFeature && Array.isArray(values['blockStack.custom']) && values['blockStack.custom'].some(block => isRecord(block) && block.id === 'quests')) {
    const ids = new Set(values['blockStack.custom'].map(block => block?.id));
    let migratedId = 'custom_quests';
    for (let suffix = 2; ids.has(migratedId); suffix++) migratedId = `custom_quests_${suffix}`;
    values = { ...values, 'blockStack.custom': values['blockStack.custom'].map(block => isRecord(block) && block.id === 'quests' ? { ...block, id: migratedId } : block) };
    if (Array.isArray(values['blockStack.order'])) values['blockStack.order'] = values['blockStack.order'].map(id => id === 'quests' ? migratedId : id);
    if (own(values, 'blockStack.overrides.quests.visibility')) values[`blockStack.overrides.${migratedId}.visibility`] = values['blockStack.overrides.quests.visibility'];
    delete values['blockStack.overrides.quests.visibility'];
  }
  // The Inventory block arrives once for older workspaces: a custom block that
  // used its ID or one of its tags is renamed, the Character Sheet's Gold and
  // Inventory fields move to it, and the free-text cast becomes people.
  const newInventoryFeature = !own(values, 'inventory.items');
  // World State and Inventory shared one switch before: a paused chat keeps both paused.
  const sharedPause = !own(values, 'inventory.tracking') && values['world.tracking'] === false;
  if (newInventoryFeature && Array.isArray(values['blockStack.custom'])) {
    const custom = values['blockStack.custom'];
    const ids = new Set(custom.map(block => block?.id)), tags = new Set(custom.map(block => String(isRecord(block) ? block.tag : '').toLowerCase()));
    let migratedId = 'custom_inventory';
    for (let suffix = 2; ids.has(migratedId); suffix++) migratedId = `custom_inventory_${suffix}`;
    const renamed = custom.map(block => {
      if (!isRecord(block)) return block;
      let next = block;
      if (block.id === 'inventory') next = { ...next, id: migratedId };
      if (typeof block.tag === 'string' && WORLD_TAGS.has(block.tag.toLowerCase())) {
        let tag = `${block.tag}_Custom`;
        for (let n = 2; tags.has(tag.toLowerCase()); n++) tag = `${block.tag}_Custom_${n}`;
        tags.add(tag.toLowerCase());
        next = { ...next, tag };
      }
      return next;
    });
    values = { ...values, 'blockStack.custom': renamed };
    if (custom.some(block => isRecord(block) && block.id === 'inventory')) {
      if (Array.isArray(values['blockStack.order'])) values['blockStack.order'] = values['blockStack.order'].map(id => id === 'inventory' ? migratedId : id);
      if (own(values, 'blockStack.overrides.inventory.visibility')) values[`blockStack.overrides.${migratedId}.visibility`] = values['blockStack.overrides.inventory.visibility'];
      delete values['blockStack.overrides.inventory.visibility'];
    }
  }
  // Before 0.5.0 everybody started at the values of the fields. A chat from then keeps them, for the people it knows.
  if (!own(values, 'bonds.base') && own(values, 'blockFields.bonds')) values = { ...values, 'bonds.base': oldStarts(values['blockFields.bonds']) };
  if (newInventoryFeature && Array.isArray(values['blockFields.sheet'])) {
    values = { ...values, 'blockFields.sheet': values['blockFields.sheet'].filter(item => !(isRecord(item) && typeof item.label === 'string'
      && ((/^gold$/i.test(item.label.trim()) && item.type === 'number') || (/^inventory$/i.test(item.label.trim()) && item.type === 'list')))) };
  }
  // Bonds tracking, and later Abilities and Planted Seeds, arrive once: a custom block that used one of their tags is renamed.
  for (const [marker, reserved] of [['bonds.people', BONDS_TAGS], ['abilities.items', ABILITIES_TAGS], ['seeds.items', SEEDS_TAGS], ['questState.absorbed', QUESTS_TAGS], ['reputation.absorbed', FAME_TAGS], ['rivalState.absorbed', RIVALS_TAGS], ['familyTree.absorbed', FAMILY_TAGS], ['npcRelations.absorbed', RELATIONS_TAGS], ['buildingLayout.rooms', ROOMS_TAGS]]) {
  if (!own(values, marker) && Array.isArray(values['blockStack.custom'])) {
    const tags = new Set(values['blockStack.custom'].map(block => String(isRecord(block) ? block.tag : '').toLowerCase()));
    values = { ...values, 'blockStack.custom': values['blockStack.custom'].map(block => {
      if (!isRecord(block) || typeof block.tag !== 'string' || !reserved.has(block.tag.toLowerCase())) return block;
      let tag = `${block.tag}_Custom`;
      for (let n = 2; tags.has(tag.toLowerCase()); n++) tag = `${block.tag}_Custom_${n}`;
      tags.add(tag.toLowerCase());
      return { ...block, tag };
    }) };
  }
  }
  // The clock became its own line: an older Time line splits into the calendar and the clock.
  if (!own(values, 'demo.world.date') && !own(values, 'demo.world.clock') && typeof values['demo.world.time'] === 'string') {
    const split = splitTime(values['demo.world.time']);
    values = { ...values, 'demo.world.date': split.date.slice(0, 80), 'demo.world.clock': split.clock };
  }
  if (!own(values, 'world.cast') && typeof values['demo.world.people'] === 'string' && values['demo.world.people'].trim()) {
    values = { ...values, 'world.cast': castFromPeople(values['demo.world.people']) };
  }
  // Older threads were one paragraph; each sentence becomes its own thread.
  if (newInventoryFeature && typeof values['demo.world.threads'] === 'string' && !values['demo.world.threads'].includes('\n')) {
    values = { ...values, 'demo.world.threads': values['demo.world.threads'].split(/(?<=[.!?])\s+(?=\S)/).map(item => item.trim()).filter(Boolean).slice(0, 8).join('\n') };
  }
  const defaults = nativeMode ? freshChatState().values : defaultValues;
  const clean = clone(defaults);
  for (const [key, fallback] of Object.entries(defaults)) {
    if (!own(values, key) || ['world.player', 'buildingLayout.scene', 'reputation.records', 'rivalState.data', 'npcRelations.data'].includes(key)) continue;
    clean[key] = Array.isArray(fallback) ? normalizeArray(values[key], key, strict, nativeMode) : scalar(values[key], fallback, key, strict);
  }
  clean[LANGUAGE_KEY] = storyLanguage(clean[LANGUAGE_KEY]);
  clean[PRONOUNS_KEY] = storyPronouns(clean[PRONOUNS_KEY]);
  if (!/^(?:|[A-Za-z0-9_-]{1,80})$/.test(clean['questState.tracked'])) {
    invalid('questState.tracked', 'a quest ID or nothing', strict);
    clean['questState.tracked'] = '';
  }
  // Scene references depend on the already validated, persistent geometry.
  // Older workspaces receive a reconciled local sample, without adding a reply block.
  clean['buildingLayout.scene'] = normalizeBuildingScene(
    own(values, 'buildingLayout.scene') ? values['buildingLayout.scene'] : defaults['buildingLayout.scene'],
    clean['buildingLayout.locations'], { strict: strict && own(values, 'buildingLayout.scene') }
  );
  // Public reports are validated against the explicit audiences that received them.
  clean['reputation.records'] = normalizeReputationRecords(
    own(values, 'reputation.records') ? values['reputation.records'] : defaults['reputation.records'],
    clean['reputation.audiences'], { strict: strict && own(values, 'reputation.records'), labelErrors: true }
  );
  // A group the story named may be open on the page before it is stored here.
  if (!/^group_[a-z0-9_]{1,40}$/.test(clean['reputation.activeAudienceId']) && !clean['reputation.audiences'].some(audience => audience.id === clean['reputation.activeAudienceId'])) clean['reputation.activeAudienceId'] = clean['reputation.audiences'][0]?.id || '';
  const publicName = clean['reputation.subjectName'].trim();
  if (!publicName || publicName.length > 80) invalid('reputation.subjectName', 'non-empty text of at most 80 characters', strict);
  clean['reputation.subjectName'] = publicName.slice(0, 80) || '{user}';
  // Rival candidates stay noncanonical until accepted; the empty initial store
  // deliberately does not create a character during restore or migration.
  clean['rivalState.data'] = normalizeRivalData(
    own(values, 'rivalState.data') ? values['rivalState.data'] : defaults['rivalState.data'],
    { strict: strict && own(values, 'rivalState.data'), labelErrors: true }
  );

  // NPC relationships have an explicit OOC journal and separate learned view.
  clean['npcRelations.data'] = normalizeRelationshipData(
    own(values, 'npcRelations.data') ? values['npcRelations.data'] : defaults['npcRelations.data'],
    { strict: strict && own(values, 'npcRelations.data'), labelErrors: true }
  );

  const validBlockIds = new Set([...builtInBlocks, ...clean['blockStack.custom'].map(block => block.id)]);
  clean['blockStack.order'] = clean['blockStack.order'].filter(id => validBlockIds.has(id));
  // Body State follows Quests when Quests already sits right after World State.
  if (newBodyFeature && clean['blockStack.order'].includes('world') && !clean['blockStack.order'].includes('body')) {
    const order = clean['blockStack.order'], world = order.indexOf('world');
    order.splice(order[world + 1] === 'quests' ? world + 2 : world + 1, 0, 'body');
  }
  if (newQuestFeature && clean['blockStack.order'].includes('world') && !clean['blockStack.order'].includes('quests')) clean['blockStack.order'].splice(clean['blockStack.order'].indexOf('world') + 1, 0, 'quests');
  if (sharedPause) clean['inventory.tracking'] = false;
  if (newInventoryFeature && clean['blockStack.order'].includes('world') && !clean['blockStack.order'].includes('inventory')) clean['blockStack.order'].splice(clean['blockStack.order'].indexOf('world') + 1, 0, 'inventory');
  // What the player wears and holds; story replies already taken in, by key.
  clean['world.player'] = normalizePlayer(own(values, 'world.player') ? values['world.player'] : defaults['world.player'], { strict: strict && own(values, 'world.player') });
  clean['world.absorbed'] = clean['world.absorbed'].filter(key => WORLD_KEY.test(key));
  clean['world.tailKeys'] = clean['world.tailKeys'].filter(key => WORLD_KEY.test(key)).slice(-16);
  clean['bonds.standing'] = normalizeStanding(clean['bonds.standing'], { strict });
  clean['bonds.absorbed'] = clean['bonds.absorbed'].filter(key => BONDS_KEY.test(key));
  clean['bonds.tailKeys'] = clean['bonds.tailKeys'].filter(key => BONDS_KEY.test(key)).slice(-16);
  clean['abilities.absorbed'] = clean['abilities.absorbed'].filter(key => ABILITIES_KEY.test(key));
  clean['abilities.tailKeys'] = clean['abilities.tailKeys'].filter(key => ABILITIES_KEY.test(key)).slice(-16);
  clean['reputation.absorbed'] = clean['reputation.absorbed'].filter(key => FAME_KEY.test(key));
  clean['reputation.tailKeys'] = clean['reputation.tailKeys'].filter(key => FAME_KEY.test(key)).slice(-16);
  if (!Number.isSafeInteger(clean['reputation.tailIndex']) || clean['reputation.tailIndex'] < -1) {
    invalid('reputation.tailIndex', 'a whole number of at least -1', strict);
    clean['reputation.tailIndex'] = -1;
  }
  clean['familyTree.absorbed'] = clean['familyTree.absorbed'].filter(key => FAMILY_KEY.test(key));
  clean['npcRelations.absorbed'] = clean['npcRelations.absorbed'].filter(key => RELATIONS_KEY.test(key));
  clean['rivalState.absorbed'] = clean['rivalState.absorbed'].filter(key => RIVALS_KEY.test(key));
  clean['rivalState.tailKeys'] = clean['rivalState.tailKeys'].filter(key => RIVALS_KEY.test(key)).slice(-16);
  if (!Number.isSafeInteger(clean['rivalState.tailIndex']) || clean['rivalState.tailIndex'] < -1) {
    invalid('rivalState.tailIndex', 'a whole number of at least -1', strict);
    clean['rivalState.tailIndex'] = -1;
  }
  // A chat from before the story kept this: done when something is written down already.
  if (!own(values, 'reputation.filled')) clean['reputation.filled'] = clean['reputation.records'].length > 0;
  clean['questState.absorbed'] = clean['questState.absorbed'].filter(key => QUESTS_KEY.test(key));
  clean['questState.tailKeys'] = clean['questState.tailKeys'].filter(key => QUESTS_KEY.test(key)).slice(-16);
  if (!Number.isSafeInteger(clean['questState.tailIndex']) || clean['questState.tailIndex'] < -1) {
    invalid('questState.tailIndex', 'a whole number of at least -1', strict);
    clean['questState.tailIndex'] = -1;
  }
  clean['bodyState.absorbed'] = clean['bodyState.absorbed'].filter(key => BODY_KEY.test(key));
  clean['bodyState.tailKeys'] = clean['bodyState.tailKeys'].filter(key => BODY_KEY.test(key)).slice(-16);
  if (!Number.isSafeInteger(clean['bodyState.tailIndex']) || clean['bodyState.tailIndex'] < -1) {
    invalid('bodyState.tailIndex', 'a whole number of at least -1', strict);
    clean['bodyState.tailIndex'] = -1;
  }
  clean['seeds.absorbed'] = clean['seeds.absorbed'].filter(key => SEEDS_KEY.test(key));
  clean['buildingLayout.absorbed'] = clean['buildingLayout.absorbed'].filter(key => ROOMS_KEY.test(key));
  clean['seeds.tailKeys'] = clean['seeds.tailKeys'].filter(key => SEEDS_KEY.test(key)).slice(-16);
  if (!Number.isSafeInteger(clean['seeds.tailIndex']) || clean['seeds.tailIndex'] < -1) {
    invalid('seeds.tailIndex', 'a whole number of at least -1', strict);
    clean['seeds.tailIndex'] = -1;
  }
  clean['seeds.pauseKeys'] = clean['seeds.pauseKeys'].filter(key => SEEDS_KEY.test(key)).slice(-20000);
  if (!Number.isSafeInteger(clean['seeds.floor']) || clean['seeds.floor'] < 1 || clean['seeds.floor'] > 1000000) {
    invalid('seeds.floor', 'a whole number from 1 to 1000000', strict);
    clean['seeds.floor'] = 1;
  }
  // The next seed id never goes back below one already used.
  if (!Number.isSafeInteger(clean['seeds.next']) || clean['seeds.next'] < 1 || clean['seeds.next'] > 1000000) {
    invalid('seeds.next', 'a whole number from 1 to 1000000', strict);
    clean['seeds.next'] = 1;
  }
  clean['seeds.next'] = Math.max(clean['seeds.next'], clean['seeds.floor'], ...clean['seeds.items'].map(item => Number(item.id.slice(1)) + 1));
  // A chat from before the first fill: done when it already has abilities.
  if (!own(values, 'abilities.filled')) clean['abilities.filled'] = clean['abilities.items'].length > 0;
  if (!Number.isSafeInteger(clean['abilities.tailIndex']) || clean['abilities.tailIndex'] < -1) {
    invalid('abilities.tailIndex', 'a whole number of at least -1', strict);
    clean['abilities.tailIndex'] = -1;
  }
  if (!Number.isSafeInteger(clean['bonds.tailIndex']) || clean['bonds.tailIndex'] < -1) {
    invalid('bonds.tailIndex', 'a whole number of at least -1', strict);
    clean['bonds.tailIndex'] = -1;
  }
  if (!Number.isSafeInteger(clean['world.tailIndex']) || clean['world.tailIndex'] < -1) {
    invalid('world.tailIndex', 'a whole number of at least -1', strict);
    clean['world.tailIndex'] = -1;
  }
  // The world without the last reply taken in, for when that reply is swiped or deleted.
  clean['world.before'] = normalizeBefore(clean['world.before'], { strict });
  // The other trackers note what that reply changed.
  const KEYS = { bonds: BONDS_KEY, questState: QUESTS_KEY, bodyState: BODY_KEY, abilities: ABILITIES_KEY, reputation: FAME_KEY, rivalState: RIVALS_KEY, seeds: SEEDS_KEY, familyTree: FAMILY_KEY, npcRelations: RELATIONS_KEY, notebook: NOTEBOOK_KEY };
  for (const name of LAST_REPLY_PARTS) clean[`${name}.before`] = normalizeLastReply(clean[`${name}.before`], name, KEYS[name]);
  // When the author last saved the World State: the message count then, and the time, which the story clock runs on from.
  if (!Number.isSafeInteger(clean['world.savedAt']) || clean['world.savedAt'] < -1) {
    invalid('world.savedAt', 'a whole number of at least -1', strict);
    clean['world.savedAt'] = -1;
  }
  // What the status block said at the author's last save: null before any record.
  const savedCard = clean['world.savedCard'];
  if (savedCard !== null && savedCard !== undefined && !(Array.isArray(savedCard) && savedCard.length <= 96 && savedCard.every(item => typeof item === 'string' && item.length <= 600))) {
    invalid('world.savedCard', 'a list of up to 96 status block readings', strict);
    clean['world.savedCard'] = null;
  } else if (savedCard === undefined) clean['world.savedCard'] = null;
  if (!(clean['world.savedStamp'] >= 0)) {
    invalid('world.savedStamp', 'a time of at least 0', strict);
    clean['world.savedStamp'] = 0;
  }
  clean['demo.world.clock'] = clockValue(clean['demo.world.clock']);
  if (!['6', '10', '20'].includes(clean['writing.window'])) {
    if (own(values, 'writing.window')) invalid('writing.window', '6, 10 or 20', strict);
    clean['writing.window'] = '10';
  }
  clean['world.cardTitle'] = clean['world.cardTitle'].replace(/\s+/g, ' ').trim().slice(0, 40);
  for (const [key, value] of Object.entries(values)) {
    const match = /^blockStack\.overrides\.([A-Za-z0-9_-]+)\.visibility$/.exec(key);
    if (!match || !validBlockIds.has(match[1])) continue;
    const visibility = scalar(value, 'open', key, strict);
    clean[key] = ['open', 'hidden'].includes(visibility) ? visibility : 'open';
  }
  for (const block of clean['blockStack.custom']) {
    const key = `blockStack.overrides.${block.id}.visibility`;
    if (!own(clean, key)) clean[key] = block.visibility;
  }

  if (!clean['familyTree.bots'].some(bot => bot.id === clean['familyTree.activeBotId'])) clean['familyTree.activeBotId'] = clean['familyTree.bots'][0]?.id || '';

  if (own(clean, 'notebook.maxTruths')) clean['notebook.maxTruths'] = Math.max(1, Math.min(10, Math.round(clean['notebook.maxTruths'])));
  // Story replies already taken into the notebook, by key, and the highest truth number given out.
  clean['notebook.absorbed'] = clean['notebook.absorbed'].filter(key => NOTEBOOK_KEY.test(key));
  const nextId = clean['notebook.nextId'];
  if (!Number.isSafeInteger(nextId) || nextId < 0) {
    invalid('notebook.nextId', 'a whole number of at least 0', strict);
    clean['notebook.nextId'] = 0;
  }
  const truthIds = new Set(clean['demo.notebook'].map(truth => truth.id));
  // A truth the story keeps is opened by its mark (its id and wording), one of your record also by its id.
  clean['demo.notebookOpened'] = clean['demo.notebookOpened'].filter(id => truthIds.has(id) || TRUTH_MARK.test(id)).slice(-300);
  // A system that is on again counts what its replies say.
  clean['systems.left'] = SYSTEMS.map(system => system.id).filter(id => clean['systems.left'].includes(id) && !systemOn(clean, id));
  return clean;
}

export function freshState() {
  return {
    schemaVersion: 3,
    values: clone(defaultValues),
    subtabs: {},
    activeTab: 'preset',
    lastSaved: null,
  };
}

function normalizeMap(value, options, path, strict) {
  if (!isRecord(value)) {
    invalid(path, 'an object', strict);
    return {};
  }
  const result = {};
  for (const [key, allowed] of Object.entries(options)) {
    if (!own(value, key)) continue;
    const selected = scalar(value[key], '', `${path}.${key}`, strict);
    if (allowed.includes(selected)) result[key] = selected;
  }
  return result;
}

export function normalizeState(input, { strict = false, nativeMode = false } = {}) {
  if (!isRecord(input)) {
    invalid('state', 'an object', strict);
    return freshState();
  }
  if (own(input, 'schemaVersion') && ![1, 2, 3].includes(input.schemaVersion)) {
    throw new TypeError('Unsupported workspace version. The saved copy was kept.');
  }
  const requestedTab = own(input, 'activeTab') ? scalar(input.activeTab, 'preset', 'activeTab', strict) : 'preset';
  let lastSaved = null;
  if (own(input, 'lastSaved') && input.lastSaved !== null) {
    const timestamp = scalar(input.lastSaved, '', 'lastSaved', strict);
    if (timestamp && Number.isFinite(Date.parse(timestamp))) lastSaved = new Date(timestamp).toISOString();
  }
  return {
    schemaVersion: 3,
    values: validateValues(own(input, 'values') ? input.values : {}, { strict, nativeMode }),
    subtabs: own(input, 'subtabs') ? normalizeMap(input.subtabs, { notebook: ['active', 'past'] }, 'subtabs', strict) : {},
    // Planted Seeds had its own tab before it became part of World State.
    activeTab: TAB_IDS.includes(requestedTab) ? requestedTab : requestedTab === 'seeds' ? 'world' : requestedTab === 'preview' ? 'blocks' : 'preset',
    lastSaved,
  };
}

// A new conversation has no observations. Samples remain confined to the standalone preview.
export function freshChatState() {
  const state = freshState();
  const v = state.values;
  for (const key of Object.keys(v)) {
    if (key.startsWith('demo.world.') && typeof v[key] === 'string') v[key] = '';
  }
  for (const key of ['demo.notebook', 'demo.notebookOpened', 'dialogueColors.assignments',
    'questState.records', 'familyTree.bots', 'buildingLayout.locations',
    'reputation.audiences', 'reputation.records', 'world.currencies', 'bodyState.regions', 'bodyState.organs',
    'bodyState.trackers', 'bodyState.armor']) v[key] = [];
  for (const kind of ['regions', 'organs']) v['bodyState.' + kind] = unassessedBodyRecords(kind);
  // A new chat keeps the default Bonds fields, so bonds are tracked from the first reply; nobody has one yet.
  v['blockFields.sheet'] = [];
  v['world.player'] = { outfit: '', position: '', condition: '', hands: '' };
  for (const key of ['world.cast', 'world.absorbed', 'world.tailKeys', 'inventory.items', 'inventory.wealth', 'inventory.log', 'bonds.people', 'bonds.absorbed', 'bonds.tailKeys', 'abilities.items', 'abilities.absorbed', 'abilities.tailKeys', 'seeds.items', 'seeds.absorbed', 'seeds.tailKeys', 'bodyState.absorbed', 'bodyState.tailKeys', 'questState.absorbed', 'questState.tailKeys', 'reputation.absorbed', 'reputation.tailKeys', 'reputation.turns', 'rivalState.absorbed', 'rivalState.tailKeys', 'familyTree.absorbed', 'npcRelations.absorbed']) v[key] = [];
  v['world.tailIndex'] = -1;
  v['world.before'] = null;
  Object.assign(v, lastReplyDefaults);
  v['bodyState.tailIndex'] = -1;
  v['questState.tailIndex'] = -1;
  v['world.off'] = [];
  v['world.card'] = [];
  v['world.cardTitle'] = '';
  v['world.savedAt'] = -1;
  v['world.savedStamp'] = 0;
  v['world.savedCard'] = null;
  v['seeds.tailIndex'] = -1;
  v['seeds.next'] = 1;
  v['seeds.pastShown'] = false; v['seeds.openShown'] = false;
  v['seeds.floor'] = 1;
  v['seeds.pauseKeys'] = [];
  v['abilities.tailIndex'] = -1;
  // The first story reply writes down what the player already has.
  v['abilities.filled'] = false;
  v['bonds.tailIndex'] = -1;
  v['bonds.base'] = {};
  v['buildingLayout.scene'] = { mode: 'outside', locationId: '', roomId: '', occupants: [] };
  v['familyTree.activeBotId'] = '';
  v['reputation.activeAudienceId'] = '';
  v['reputation.tailIndex'] = -1;
  v['rivalState.tailIndex'] = -1;
  // The first story reply writes down what people already know.
  v['reputation.filled'] = false;
  return state;
}
