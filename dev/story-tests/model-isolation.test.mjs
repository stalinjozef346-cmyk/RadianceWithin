import test from 'node:test';
import assert from 'node:assert/strict';
import { relationshipExample, relationshipView, normalizeRelationshipData } from '../extension/ui/npc-relationship-model.js';
import { reputationDefaults, reputationView, REPUTATION_LIMITS } from '../extension/ui/reputation-model.js';
import { normalizeBodyValue, getBodyRecords, unassessedBodyRecords, INJURY_LEVELS } from '../extension/ui/body-state-model.js';
import { renderBodyState, renderBodyHUD, handleBodyAction } from '../extension/ui/body-state.js';
import { normalizeRivalPortrait } from '../extension/ui/rival-model.js';
import { createFamilyBot, normalizeFamilyBots } from '../extension/ui/family-model.js';

test('A learned event has the same known representation on branches with different private histories', () => {
  const state = hidden => {
    const data = relationshipExample(), pair = data.connections[1];
    const event = structuredClone(pair.events[0]);
    pair.events = hidden ? [event] : [];
    const sequence = hidden ? 2 : 1;
    pair.events.push({ ...event, id: 'visible', sequence, asOf: sequence, visibility: 'known' });
    return { values: { 'npcRelations.data': normalizeRelationshipData(data, { strict: true }) } };
  };
  assert.deepEqual(relationshipView(state(false), 'known'), relationshipView(state(true), 'known'));
  assert.notDeepEqual(relationshipView(state(false), 'overview'), relationshipView(state(true), 'overview'));
});

test('Recovery of the reached audience ignores unrelated claims, duplicate IDs and records beyond its bounds', () => {
  const values = structuredClone(reputationDefaults);
  const record = { ...values['reputation.records'][0], audienceIds: ['northbridge'] };
  const view = records => reputationView({ values: { ...values, 'reputation.records': records } }, 'northbridge');
  const remote = { ...record, audienceIds: ['watch'] };
  assert.deepEqual(view([remote, record]), view([record]));
  const unrelated = Array.from({ length: REPUTATION_LIMITS.records }, (_, i) => ({ ...remote, id: 'other_' + i, eventId: 'other_' + i }));
  assert.deepEqual(view([...unrelated, record]), view([record]));
  const privateClaims = unrelated.map(item => ({ ...item, audienceIds: ['northbridge'], reported: false }));
  assert.deepEqual(view([...privateClaims, record]), view([record]));
  assert.deepEqual(view([{ ...record, audienceIds: ['northbridge', 'missing'] }]).records, []);
});

test('Family and rival strict imports enforce image container structure and pixel bounds', () => {
  const image = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8VMAAAAASUVORK5CYII=';
  const url = raw => 'data:image/png;base64,' + raw;
  const bot = createFamilyBot('Fixture', 'fixture');
  const family = portrait => normalizeFamilyBots([{ ...bot, members: [{ ...bot.members[0], portrait }] }], { strict: true })[0].members[0].portrait;
  const rival = portrait => normalizeRivalPortrait(portrait, { strict: true });
  const huge = Buffer.from(image, 'base64');
  huge.writeUInt32BE(10000, 16);
  huge.writeUInt32BE(10000, 20);
  for (const validate of [family, rival]) {
    assert.equal(validate(url(image)), url(image));
    for (const bad of [url('iVBORw0KGgo='), url(huge.toString('base64')), url(huge.subarray(0, 33).toString('base64')), 'data:image/webp;base64,UklGRgAAAABXRUJQ', 'data:image/jpeg;base64,/9j/2Q==']) {
      assert.throws(() => validate(bad));
    }
  }
});

test('Unknown native anatomy stays unassessed across normalization, rendering and a sample action', () => {
  const state = { nativeMode: true, values: { 'bodyState.enabled': true, 'bodyState.regions': [], 'bodyState.organs': [] } };
  assert.equal(INJURY_LEVELS.length, 6);
  for (const [kind, count] of [['regions', 7], ['organs', 11]]) {
    const unknown = unassessedBodyRecords(kind);
    assert.equal(unknown.length, count);
    assert.deepEqual(getBodyRecords(state, kind), unknown);
    assert.deepEqual(normalizeBodyValue(unknown, kind, { strict: true }), unknown);
  }
  // A chat starts with the Blood, Mana and Stamina trackers until the author changes them.
  assert.deepEqual(getBodyRecords(state, 'trackers').map(item => item.id), ['blood', 'mana', 'stamina']);
  assert.deepEqual(getBodyRecords({ nativeMode: true, values: { 'bodyState.trackers': [], 'bodyState.trackersSet': true } }, 'trackers'), []);
  assert.deepEqual(getBodyRecords(state, 'armor'), []);
  const page = renderBodyState(state);
  assert.match(page, /bs-overall-status[^>]*>[^]*?Unassessed<\/span>/);
  assert.doesNotMatch(page, /All (?:areas|parts) healthy|Load a sample|data-action="body:scenario"|Sample body state|bs-sample-tag/);
  assert.match(page, /Left arm[^<]*Unassessed/);
  const before = structuredClone(state);
  handleBodyAction('body:scenario', { dataset: { scenario: 'injured' } }, { state });
  assert.deepEqual(state, before);
  state.values['bodyState.regions'] = [{ id: 'head', severity: 'healthy' }];
  assert.match(renderBodyHUD(state), /Partly assessed/);
  state.values['bodyState.regions'][0].severity = 'critical';
  assert.match(renderBodyHUD(state), /1 area affected/);
  state.values['bodyState.enabled'] = false;
  assert.equal(renderBodyHUD(state), '');
  assert.equal(state.values['bodyState.regions'][0].severity, 'critical');
});

test('Strict meter edits reject impossible values or ambiguous blood units, recovery preserves valid custom units', () => {
  const blood = { id: 'blood', label: 'Blood', value: 4000, max: 5000, unit: 'mL', color: '#ffffff' };
  const strict = data => normalizeBodyValue(data, 'trackers', { strict: true });
  for (const value of [5001, -1, NaN, Infinity]) assert.throws(() => strict([{ ...blood, value }]));
  assert.throws(() => strict([{ ...blood, unit: 'points' }]));
  assert.deepEqual(normalizeBodyValue([{ ...blood, unit: 'L' }], 'trackers'), []);
  assert.equal(normalizeBodyValue([{ ...blood, value: 5001 }], 'trackers')[0].value, 5000);
  assert.equal(strict([{ ...blood, id: 'focus', unit: 'points' }])[0].unit, 'points');
  assert.equal(strict([blood])[0].value, 4000);
});
