// Local fictional roleplay samples. No live injury detection, medical assessment,
// resource simulation, or armor effectiveness is computed by this module.

const freezeMetadata = entries => Object.freeze(entries.map(entry => Object.freeze(entry)));
export const BODY_REGIONS = freezeMetadata([
  { id: 'head', label: 'Head' },
  { id: 'thorax', label: 'Thorax' },
  { id: 'stomach', label: 'Abdomen' },
  { id: 'right_arm', label: 'Right arm' },
  { id: 'left_arm', label: 'Left arm' },
  { id: 'right_leg', label: 'Right leg' },
  { id: 'left_leg', label: 'Left leg' },
]);
export const BODY_ORGANS = freezeMetadata([
  { id: 'brain', label: 'Brain' },
  { id: 'right_eye', label: 'Right eye' },
  { id: 'left_eye', label: 'Left eye' },
  { id: 'right_lung', label: 'Right lung' },
  { id: 'left_lung', label: 'Left lung' },
  { id: 'heart', label: 'Heart' },
  { id: 'liver', label: 'Liver' },
  { id: 'stomach_organ', label: 'Stomach' },
  { id: 'intestines', label: 'Intestines' },
  { id: 'right_kidney', label: 'Right kidney' },
  { id: 'left_kidney', label: 'Left kidney' },
]);
export const INJURY_LEVELS = freezeMetadata([
  { id: 'healthy', label: 'Healthy', color: '#65E59A' },
  { id: 'light', label: 'Lightly injured', color: '#BEDF85' },
  { id: 'injured', label: 'Injured', color: '#F1BC7A' },
  { id: 'severe', label: 'Severely injured', color: '#E58442' },
  { id: 'critical', label: 'Critically injured', color: '#F1656F' },
  { id: 'lost', label: 'Lost / unresponsive', color: '#111820' },
]);
export const BODY_CONDITIONS = freezeMetadata([
  { id: 'bleeding', label: 'Bleeding' },
  { id: 'fracture', label: 'Fracture' },
  { id: 'infection', label: 'Infection' },
  { id: 'bandaged', label: 'Bandaged' },
  { id: 'healing', label: 'Healing' },
  { id: 'burn', label: 'Burn' },
  { id: 'treated', label: 'Treated' },
]);

// The resources a chat tracks until the author changes them.
export const BODY_TRACKER_PRESETS = freezeMetadata([
  { id: 'blood', label: 'Blood', value: 5000, max: 5000, unit: 'mL', color: '#E77D87' },
  { id: 'mana', label: 'Mana', value: 100, max: 100, unit: '', color: '#A99AEF' },
  { id: 'stamina', label: 'Stamina', value: 100, max: 100, unit: '', color: '#A9D996' },
]);
// A chat's stored trackers: the presets while it has none and the author never
// changed them ('bodyState.trackersSet'), so removing them all keeps them gone.
export function chatTrackers(values) {
  const list = values && typeof values === 'object' ? values['bodyState.trackers'] : undefined;
  if (Array.isArray(list) && (list.length || values['bodyState.trackersSet'] === true)) return list;
  return BODY_TRACKER_PRESETS.map(item => ({ ...item }));
}

// A missing assessment is separate from the six injury levels.
export const UNASSESSED = Object.freeze({ id: 'unassessed', label: 'Unassessed', color: '#96A5B4' });
const injuryIds = new Set([UNASSESSED.id, ...INJURY_LEVELS.map(item => item.id)]);
const conditionIds = new Set(BODY_CONDITIONS.map(item => item.id));
const reservedIds = new Set(['__proto__', 'constructor', 'prototype']);
const arrayLimits = { regions: BODY_REGIONS.length, organs: BODY_ORGANS.length, trackers: 12, armor: 24 };
const kinds = Object.keys(arrayLimits);
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const clone = value => structuredClone(value);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value) && !reservedIds.has(value);
const colorPattern = /^#[0-9A-Fa-f]{6}$/;
const blankRecord = (id, severity = 'healthy') => ({ id, severity, conditions: [], note: '', treatment: '' });
const blankAnatomy = metadata => metadata.map(item => blankRecord(item.id));
export function unassessedBodyRecords(kind) {
  const parts = kind === 'regions' ? BODY_REGIONS : kind === 'organs' ? BODY_ORGANS : [];
  return parts.map(part => blankRecord(part.id, UNASSESSED.id));
}

const sampleArmor = () => [
  { id: 'helmet', name: 'Reinforced helmet', slot: 'head', condition: 76, max: 100, notes: 'Protective shell · sample equipment' },
  { id: 'vest', name: 'Protective vest', slot: 'thorax', condition: 48, max: 100, notes: 'Torso protection · damaged in the sample encounter' },
  { id: 'gauntlet', name: 'Armored gauntlet', slot: 'left_arm', condition: 62, max: 100, notes: 'Hand and forearm protection · sample equipment' },
];
const sampleTrackers = () => [
  { id: 'blood', label: 'Blood', value: 4200, max: 5000, unit: 'mL', color: '#E98291' },
  { id: 'mana', label: 'Mana', value: 65, max: 100, unit: '', color: '#AFA2F5' },
  { id: 'stamina', label: 'Stamina', value: 42, max: 100, unit: '', color: '#D7C987' },
];

export function bodyScenario(name = 'injured') {
  const regions = blankAnatomy(BODY_REGIONS);
  const organs = blankAnatomy(BODY_ORGANS);
  const trackers = sampleTrackers();
  const armor = sampleArmor();
  const set = (list, id, patch) => Object.assign(list.find(item => item.id === id), patch);
  if (name === 'healthy') {
    trackers.forEach(item => { item.value = item.max; });
    armor.forEach(item => { item.condition = item.max; });
  } else if (name === 'recovering') {
    set(regions, 'left_arm', { severity: 'light', conditions: ['bandaged', 'healing'], note: 'Left forearm recovering after treatment.', treatment: 'Left forearm bandaged.' });
    set(regions, 'thorax', { severity: 'light', conditions: ['healing'], note: 'Chest wound recovering.', treatment: 'Wound treated in the story.' });
    set(regions, 'right_leg', { conditions: ['treated'], treatment: 'Right foot healed with healing magic.' });
    set(organs, 'left_lung', { severity: 'light', conditions: ['healing'], note: 'Left lung recovering in this fictional sample.', treatment: 'Restorative magic applied.' });
    trackers.find(item => item.id === 'blood').value = 4700;
    trackers.find(item => item.id === 'mana').value = 38;
    trackers.find(item => item.id === 'stamina').value = 74;
  } else {
    set(regions, 'head', { severity: 'light', note: 'Bruising near the left eye.' });
    set(regions, 'thorax', { severity: 'severe', conditions: ['fracture'], note: 'Broken ribs and an impact wound.' });
    set(regions, 'stomach', { severity: 'injured', conditions: ['infection'], note: 'Infection around an abdominal wound.' });
    set(regions, 'left_arm', { severity: 'injured', conditions: ['bleeding', 'fracture', 'bandaged'], note: 'Bleeding from the left forearm; a fracture is recorded.', treatment: 'Left forearm bandaged.' });
    set(regions, 'right_arm', { severity: 'light', note: 'Shallow cut along the upper arm.' });
    set(regions, 'right_leg', { severity: 'lost', note: 'Right leg missing.' });
    set(organs, 'left_eye', { severity: 'light', note: 'Vision blurred after the impact.' });
    set(organs, 'left_lung', { severity: 'critical', conditions: ['bleeding'], note: 'Left lung punctured.' });
    set(organs, 'intestines', { severity: 'injured', conditions: ['infection'], note: 'Infection recorded in the fictional encounter.' });
  }
  return {
    'bodyState.regions': regions,
    'bodyState.organs': organs,
    'bodyState.trackers': trackers,
    'bodyState.armor': armor,
  };
}

// Story replies taken into the stored records, by key (body-tracking.js).
export const BODY_KEY = /^h[0-9a-f]{16}$/;
export const bodyDefaults = {
  'bodyState.enabled': true,
  'bodyState.tracking': true,
  'bodyState.trackersSet': false,
  'bodyState.absorbed': Object.freeze([]),
  'bodyState.tailIndex': -1,
  'bodyState.tailKeys': Object.freeze([]),
  ...bodyScenario('injured'),
};

function invalid(path, expectation, strict) {
  if (strict) throw new TypeError(`${path} must be ${expectation}.`);
}
function text(value, fallback, path, strict, maximum = 1200) {
  if (typeof value !== 'string') {
    invalid(path, 'a string', strict);
    return fallback;
  }
  if (value.length > maximum) invalid(path, `at most ${maximum} characters`, strict);
  return value.slice(0, maximum);
}
function stringField(record, key, fallback, path, strict, maximum = 1200) {
  return own(record, key) ? text(record[key], fallback, `${path}.${key}`, strict, maximum) : fallback;
}
function numeric(value, fallback, path, strict) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    invalid(path, 'a finite number', strict);
    return fallback;
  }
  return value;
}
function recordId(record, path, strict) {
  const id = stringField(record, 'id', '', path, strict, 80);
  if (!safeId(id)) {
    invalid(`${path}.id`, 'a safe, nonempty identifier', strict);
    return '';
  }
  return id;
}
function requiredString(record, key, path, strict, maximum) {
  const result = stringField(record, key, '', path, strict, maximum).trim();
  if (!result) invalid(`${path}.${key}`, 'a nonempty string', strict);
  return result;
}
function conditions(value, path, strict) {
  if (!Array.isArray(value)) {
    invalid(path, 'an array of condition identifiers', strict);
    return [];
  }
  if (value.length > BODY_CONDITIONS.length) invalid(path, 'a bounded list of unique conditions', strict);
  const result = [];
  value.slice(0, BODY_CONDITIONS.length).forEach((item, index) => {
    if (!conditionIds.has(item)) {
      invalid(`${path}[${index}]`, 'a supported condition identifier', strict);
      return;
    }
    if (!result.includes(item)) result.push(item);
  });
  return result;
}
function anatomyRecord(item, path, strict, missingSeverity) {
  let severity = stringField(item, 'severity', missingSeverity, path, strict, 20);
  if (!injuryIds.has(severity)) {
    invalid(`${path}.severity`, 'a supported injury level', strict);
    severity = missingSeverity;
  }
  return {
    id: item.id,
    severity,
    conditions: own(item, 'conditions') ? conditions(item.conditions, `${path}.conditions`, strict) : [],
    note: stringField(item, 'note', '', path, strict),
    treatment: stringField(item, 'treatment', '', path, strict),
  };
}
function boundedMeter(item, currentKey, path, strict) {
  let max = own(item, 'max') ? numeric(item.max, 100, `${path}.max`, strict) : 100;
  if (max <= 0 || max > 1e9) {
    invalid(`${path}.max`, 'greater than zero and at most 1000000000', strict);
    max = Math.max(1, Math.min(1e9, max));
  }
  const value = own(item, currentKey) ? numeric(item[currentKey], max, `${path}.${currentKey}`, strict) : max;
  if (value < 0 || value > max) invalid(`${path}.${currentKey}`, 'between zero and its maximum', strict);
  return { value: Math.max(0, Math.min(max, value)), max };
}
function trackerRecord(item, path, strict) {
  const id = recordId(item, path, strict);
  const label = requiredString(item, 'label', path, strict, 60);
  if (!id || !label) return null;
  const meter = boundedMeter(item, 'value', path, strict);
  let color = stringField(item, 'color', '#9CC5FF', path, strict, 7);
  if (!colorPattern.test(color)) {
    invalid(`${path}.color`, 'a six-digit hex color', strict);
    color = '#9CC5FF';
  }
  const unit = stringField(item, 'unit', id === 'blood' ? 'mL' : '', path, strict, 20);
  if (id === 'blood' && unit !== 'mL') {
    invalid(`${path}.unit`, 'mL for the blood tracker', strict);
    return null;
  }
  return { id, label, ...meter, unit, color: color.toUpperCase() };
}
function armorRecord(item, path, strict) {
  const id = recordId(item, path, strict);
  const name = requiredString(item, 'name', path, strict, 100);
  if (!id || !name) return null;
  const meter = boundedMeter(item, 'condition', path, strict);
  return { id, name, slot: stringField(item, 'slot', 'thorax', path, strict, 60), condition: meter.value, max: meter.max, notes: stringField(item, 'notes', '', path, strict) };
}

export function normalizeBodyValue(value, key, { strict = false, nativeMode = false } = {}) {
  const kind = typeof key === 'string' ? key.replace(/^bodyState\./, '') : '';
  if (!kinds.includes(kind)) {
    if (strict) throw new TypeError('Unsupported Body State value.');
    return undefined;
  }
  const setting = `bodyState.${kind}`;
  if (!Array.isArray(value)) {
    invalid(setting, 'an array', strict);
    return nativeMode ? unassessedBodyRecords(kind) : clone(bodyDefaults[setting]);
  }
  const anatomy = kind === 'regions' ? BODY_REGIONS : kind === 'organs' ? BODY_ORGANS : null;
  const missingSeverity = nativeMode ? UNASSESSED.id : 'healthy';
  const allowedIds = anatomy ? new Set(anatomy.map(item => item.id)) : null;
  const limit = arrayLimits[kind];
  if (value.length > limit) invalid(setting, `an array of at most ${limit} records`, strict);
  const ids = new Set();
  const result = [];
  value.slice(0, limit).forEach((item, index) => {
    const path = `${setting}[${index}]`;
    if (!isRecord(item)) {
      invalid(path, 'an object', strict);
      return;
    }
    const id = recordId(item, path, strict);
    if (!id) return;
    if (allowedIds && !allowedIds.has(id)) {
      invalid(`${path}.id`, 'a supported anatomy identifier', strict);
      return;
    }
    if (ids.has(id)) {
      invalid(`${path}.id`, 'unique within the array', strict);
      return;
    }
    ids.add(id);
    const normalized = anatomy ? anatomyRecord({ ...item, id }, path, strict, missingSeverity) : kind === 'trackers' ? trackerRecord(item, path, strict) : armorRecord(item, path, strict);
    if (normalized) result.push(normalized);
  });
  return anatomy ? anatomy.map(item => result.find(record => record.id === item.id) || blankRecord(item.id, missingSeverity)) : result;
}

// The Body State page registers how the story's reports are applied (body-tracking.js),
// so every reader of the records sees the body as the story left it.
let projector = null;
export function setBodyProjector(fn) { projector = typeof fn === 'function' ? fn : null; }

export function getBodyRecords(state, kind) {
  if (!kinds.includes(kind)) return [];
  const key = `bodyState.${kind}`;
  const nativeMode = state?.nativeMode === true;
  if (nativeMode && projector) {
    let view = null;
    try { view = projector(state); } catch { view = null; }
    if (view && Array.isArray(view[kind])) return normalizeBodyValue(view[kind].map(({ updatedAt, ...item }) => item), key, { nativeMode });
  }
  if (nativeMode && kind === 'trackers') return normalizeBodyValue(chatTrackers(state?.values), key, { nativeMode });
  const value = state?.values && own(state.values, key) ? state.values[key] : nativeMode ? [] : bodyDefaults[key];
  return normalizeBodyValue(value, key, { nativeMode });
}
