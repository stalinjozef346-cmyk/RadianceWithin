import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeRelationshipData, relationshipExample, relationshipView, appendRelationshipEvent,
  addRelationshipExample, relationshipExampleStatus, restoreRelationshipExample, removeRelationshipRecord,
  upsertRelationshipActor, relationshipLabel, changeKind, changeTitle, RELATIONSHIP_LIMITS,
} from '../extension/ui/npc-relationship-model.js';
import { renderNPCRelationships, handleNPCRelationshipAction, handleRelationshipChange, handleRelationshipInput, invalidateNPCRelationshipTransientState } from '../extension/ui/npc-relationships.js';
import { normalizeState } from '../extension/ui/workspace-state.js';
import { switchSystem } from '../extension/ui/system-switch.js';

const clone = value => JSON.parse(JSON.stringify(value));
const names = data => data.actors.map(actor => actor.name);
const BF = 'nr_example_blake_fiona', MD = 'nr_example_mara_dorian';

test('Records from before one note each keep their text', () => {
  const old = {
    actors: [
      { id: 'b', name: 'Blake', role: 'Brother', relevance: 'recurring', anchorId: '', recurrenceReason: 'Family.', knowledge: 'met', knowledgeSource: 'Home', personality: 'Patient', likes: '', dislikes: 'Broken promises', values: '', goals: 'A guild charter', boundaries: '', availability: '', sourceKind: 'card', sourceRef: 'Card' },
      { id: 'f', name: 'Fiona', role: 'Archivist', relevance: 'connected', anchorId: 'b', recurrenceReason: 'Works with Blake.', knowledge: 'unknown', knowledgeSource: '', sourceKind: 'manual', sourceRef: 'Me' }],
    connections: [{ id: 'bf', aId: 'b', bId: 'f', origin: 'manual', context: { sharedContext: 'The archive.', compatibility: 'Quiet evenings', tensions: '', constraints: '' },
      baseline: { visibility: 'offscreen', storyTime: 'Spring', location: 'Town archive', source: 'Card', state: { bond: 'friends', tone: 'warm', summary: 'Friends.' } },
      events: [{ id: 'e', sequence: 1, asOf: 1, kind: 'conflict', visibility: 'offscreen', storyTime: 'Summer', location: '', source: 'Scene', title: 'A quarrel', summary: 'They argue.', basis: { cause: 'He cancelled.', opportunity: 'In town.', compatibility: '', agency: '', continuity: '' }, state: { bond: 'friends', tone: 'strained', summary: 'Strained.' } }] }],
  };
  const data = normalizeRelationshipData(old, { strict: true });
  assert.deepEqual(data.actors, [{ id: 'b', name: 'Blake', role: 'Brother', note: 'Personality: Patient Dislikes: Broken promises Goals: A guild charter', origin: 'manual' }, { id: 'f', name: 'Fiona', role: 'Archivist', note: '', origin: 'manual' }]);
  assert.equal(data.connections[0].note, 'The archive. What brings them together: Quiet evenings');
  assert.equal(data.connections[0].baseline.source, 'Card · Town archive');
  assert.equal(data.connections[0].events[0].why, 'He cancelled. In town.');
  assert.deepEqual(normalizeRelationshipData(data, { strict: true }), data, 'reads the same the second time');
});

test('Recovery clears a bad optional note and keeps the person, their ties and journal', () => {
  const data = relationshipExample();
  data.actors[0].note = 'x'.repeat(9001);
  data.actors[2].note = null;
  data.connections[0].note = 'y'.repeat(9001);
  data.connections[0].events[0].why = { bad: true };
  data.connections[1].baseline.storyTime = 'z'.repeat(121);
  const recovered = normalizeRelationshipData(data);
  assert.deepEqual(names(recovered), ['Blake', 'Fiona', 'Mara', 'Dorian']);
  assert.deepEqual([recovered.actors[0].note, recovered.actors[2].note, recovered.connections[0].note, recovered.connections[0].events[0].why, recovered.connections[1].baseline.storyTime], ['', '', '', '', '']);
  assert.equal(recovered.connections[0].events.length, 4);
  // Strict import refuses, naming the module, the record and the field.
  assert.throws(() => normalizeRelationshipData(data, { strict: true, labelErrors: true }), /^TypeError: NPC Relationships, person 1: What drives them is limited to 9,000 characters\.$/);
});

test('An oversized journal loses its oldest off-screen entries first, one pair at a time', () => {
  const base = relationshipExample(), data = { actors: [], connections: [] };
  for (let c = 0; c < 6; c += 1) {
    const connection = clone(base.connections[0]);
    connection.id = `pair_${c}`;
    connection.events = Array.from({ length: 40 }, (_, i) => ({ ...clone(base.connections[0].events[0]), id: `e${c}_${i}`, sequence: i + 1, asOf: i + 1, summary: `${i}`.padEnd(1600, '.'), why: 'w'.repeat(600), state: { bond: i === 39 ? 'married' : 'friends', tone: 'warm', summary: 's'.repeat(1600) } }));
    const a = { ...clone(base.actors[0]), id: `a${c}`, name: `A${c}` }, b = { ...clone(base.actors[2]), id: `b${c}`, name: `B${c}` };
    data.actors.push(a, b); connection.aId = a.id; connection.bId = b.id; data.connections.push(connection);
  }
  assert.ok(JSON.stringify(data).length > RELATIONSHIP_LIMITS.totalChars);
  assert.throws(() => normalizeRelationshipData(data, { strict: true }), /too large/);
  const recovered = normalizeRelationshipData(data), counts = recovered.connections.map(connection => connection.events.length);
  assert.ok(JSON.stringify(recovered).length <= RELATIONSHIP_LIMITS.totalChars);
  assert.equal(recovered.connections.length, 6);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `even trimming: ${counts}`);
  for (const connection of recovered.connections) {
    assert.equal(connection.events.at(-1).id.endsWith('_39'), true, 'the latest change survives');
    assert.equal(connection.events[0].sequence > 1, true, 'the oldest go first');
  }
  assert.ok(relationshipView({ values: { 'npcRelations.data': recovered } }).connections.every(connection => connection.current.bond === 'married'));
});

test('Hidden characters are refused on save and removed on load; messages name the record', () => {
  const data = relationshipExample();
  assert.throws(() => upsertRelationshipActor(data, { ...data.actors[0], name: 'Bl‮ekab' }), /Name contains hidden control or text-direction characters/);
  assert.throws(() => upsertRelationshipActor(data, { ...data.actors[0], name: '​​' }), /Name cannot be empty/);
  const stored = clone(data); stored.actors[0].name = 'Bl‮ake\u0000';
  assert.equal(normalizeRelationshipData(stored).actors[0].name, 'Blake');
  assert.equal(upsertRelationshipActor(data, { ...data.actors[0], note: 'Walks\n\tand tea' }).actors[0].note, 'Walks\n\tand tea');
  const bad = clone(data); bad.connections[0].events[3].sequence = 2_000_000;
  assert.throws(() => normalizeState({ schemaVersion: 3, values: { 'npcRelations.data': bad } }, { strict: true }), /NPC Relationships, tie 1, change 4: Change sequence needs a whole number from 1 to 1,000,000\./);
  const many = clone(data); many.actors = Array.from({ length: 61 }, (_, i) => ({ ...data.actors[0], id: `n${i}` }));
  assert.throws(() => normalizeRelationshipData(many, { strict: true }), /^TypeError: Keep at most 60 people\.$/);
});

test('A change and a discovery need no more than what happened', () => {
  const data = relationshipExample(), pair = data.connections[1];
  const state = { bond: 'separated', tone: 'distant', summary: 'Separated.' };
  const learned = appendRelationshipEvent(data, pair.id, { id: 'learned', sequence: 3, asOf: 2, kind: 'discovery', visibility: 'known', title: 'News', summary: 'They separated.', state });
  assert.equal(relationshipView({ values: { 'npcRelations.data': learned } }, 'known').connections[0].current.bond, 'separated');
  const world = appendRelationshipEvent(data, pair.id, { id: 'world', sequence: 3, asOf: 3, kind: 'conflict', visibility: 'offscreen', title: 'A quarrel', summary: 'They argue.', state });
  assert.equal(world.connections[1].events.at(-1).why, '');
  assert.throws(() => appendRelationshipEvent(data, pair.id, { id: 'x', sequence: 3, asOf: 3, kind: 'conflict', visibility: 'offscreen', title: 'A quarrel', summary: '', state }), /What happened cannot be empty/);
});

test('A change is named by what it did to the tie', () => {
  const friends = { bond: 'friends', tone: 'warm' };
  assert.deepEqual([changeKind(friends, { bond: 'courting', tone: 'warm' }), changeTitle(friends, { bond: 'courting', tone: 'warm' })], ['commitment', 'Dating']);
  assert.deepEqual([changeKind(friends, { bond: 'friends', tone: 'conflict' }), changeTitle(friends, { bond: 'friends', tone: 'conflict' })], ['conflict', 'Trouble between them']);
  assert.deepEqual([changeKind({ bond: 'family', tone: 'strained' }, { bond: 'family', tone: 'warm' }), changeTitle({ bond: 'family', tone: 'strained' }, { bond: 'family', tone: 'warm' })], ['repair', 'On better terms']);
  assert.equal(changeKind(friends, { bond: 'enemies', tone: 'conflict' }), 'conflict');
  assert.equal(changeKind(friends, { ...friends }), 'life_event');
  assert.equal(relationshipLabel({ bond: 'family', tie: 'Twin sisters' }), 'Twin sisters');
});

test('Example: added once, restored when part is missing, never overwrites', () => {
  const full = addRelationshipExample({ actors: [], connections: [] });
  assert.equal(relationshipExampleStatus(full), 'complete');
  assert.deepEqual(restoreRelationshipExample(full), full);
  const edited = upsertRelationshipActor(full, { ...full.actors[2], role: 'Edited by the user' });
  const partial = removeRelationshipRecord(edited, { kind: 'actor', id: 'nr_example_blake' });
  assert.equal(relationshipExampleStatus(partial), 'partial');
  const restored = restoreRelationshipExample(partial);
  assert.equal(relationshipExampleStatus(restored), 'complete');
  assert.equal(restored.actors.find(actor => actor.id === 'nr_example_mara').role, 'Edited by the user');
  assert.equal(restored.connections.find(item => item.id === BF).events.length, 4);
});

function harness(values = {}, extra = {}) {
  invalidateNPCRelationshipTransientState();
  let modal = null, writes = 0;
  const toasts = [];
  const api = { state: { values, ...extra }, modal(value) { modal = value; }, closeModal() {}, changed() { writes += 1; }, render() {}, toast(message, options = {}) { toasts.push({ message, ...options }); }, guardDirty: () => false };
  const run = (action, dataset = {}, element = null) => handleNPCRelationshipAction(`relationship:${action}`, element || { dataset }, api);
  const form = typed => {
    const id = modal.body.match(/data-draft="([^"]+)"/)[1];
    const node = { dataset: { draft: id }, querySelector(selector) { const name = selector.match(/name="([^"]+)"/)?.[1]; return { value: typed[name] ?? '' }; } };
    return { dataset: {}, closest: () => ({ querySelector: () => node }) };
  };
  return { api, run, form, page: () => renderNPCRelationships(api.state), data: () => api.state.values['npcRelations.data'], get modal() { return modal; }, get writes() { return writes; }, toasts };
}
const inWorkspace = { closest: selector => selector === '.nr-workspace' ? {} : null };

test('A tie takes two names, what they are and nothing else', () => {
  const h = harness({ 'npcRelations.data': relationshipExample() });
  h.run('new');
  assert.match(h.modal.body, /data-guard-message="The couple you typed is not saved\."/);
  assert.match(h.modal.body, /<datalist id="nr-people"><option value="Blake">/);
  assert.equal((h.modal.body.match(/<(?:input|select|textarea)\b/g) || []).length, 8);
  const save = typed => h.run('connection-save', {}, h.form(typed)), last = () => h.toasts.at(-1).message;
  save({ a: '' }); assert.deepEqual(h.toasts.at(-1), { message: 'Enter a name.', error: true });
  save({ a: 'Ann‮', b: 'Mara' }); assert.match(last(), /^First person contains hidden control/);
  save({ a: 'Mara', b: 'mara', bond: 'interest', tone: 'warm' }); assert.equal(last(), 'Choose two different people.');
  save({ a: 'dorian', b: 'Mara', bond: 'interest', tone: 'warm' }); assert.equal(last(), 'Dorian and Mara are already here. Choose them in the list to record a change.');
  assert.equal(h.writes, 0);
  // Love interests and couples only.
  assert.doesNotMatch(h.modal.body, /value="(?:friends|family|colleagues|other)"/);
  save({ a: 'Mara', b: 'Ines', bond: 'family', tone: 'warm' }); assert.equal(last(), 'Choose what they are.');
  save({ a: 'Mara', b: 'Ines', bond: 'courting', tone: 'warm', tie: 'Childhood sweethearts', visibility: 'offscreen' });
  assert.equal(h.writes, 1, JSON.stringify(h.toasts));
  const tie = h.data().connections.at(-1);
  assert.deepEqual([names(h.data()).at(-1), tie.origin, tie.baseline.state], ['Ines', 'manual', { bond: 'courting', tone: 'warm', summary: 'Childhood sweethearts', tie: 'Childhood sweethearts' }]);
  assert.match(h.page(), /Childhood sweethearts/);
});

test('A change starts from how they stand and names itself; correcting rewrites the present record', () => {
  const h = harness({ 'npcRelations.data': relationshipExample() });
  h.run('event-new', { id: BF });
  assert.match(h.modal.body, /<option value="married" selected>/);
  h.run('event-save', {}, h.form({ bond: 'married', tone: 'strained', summary: '' }));
  assert.equal(h.toasts.at(-1).message, 'Say what happened.');
  h.run('event-save', {}, h.form({ bond: 'married', tone: 'strained', summary: 'He forgot their anniversary.', visibility: 'offscreen', storyTime: 'Summer', why: 'Another route.' }));
  assert.equal(h.writes, 1, JSON.stringify(h.toasts));
  const added = h.data().connections[0].events.at(-1);
  assert.deepEqual([added.kind, added.title, added.why, added.state.summary], ['conflict', 'Trouble between them', 'Another route.', 'He forgot their anniversary.']);
  h.run('connection-edit', { id: BF });
  assert.match(h.modal.title, /^Correct Blake & Fiona$/);
  h.run('connection-save', {}, h.form({ bond: 'married', tone: 'distant', summary: 'They barely speak.' }));
  const tie = h.data().connections[0];
  assert.equal(tie.events.length, 5, 'nothing is added');
  assert.deepEqual([tie.events.at(-1).state.tone, tie.events.at(-1).summary], ['distant', 'They barely speak.']);
  // Since when they are married can be put right; the change after it keeps its own date.
  const last = tie.events.at(-1).storyTime;
  h.run('connection-edit', { id: BF });
  assert.match(h.modal.body, /Since when \(optional\)[^]*name="storyTime"[^]*The day this step began/);
  h.run('connection-save', {}, h.form({ bond: 'married', tone: 'distant', summary: 'They barely speak.', storyTime: '3 May, Year 416' }));
  const events = h.data().connections[0].events;
  assert.equal(events.find(event => event.state.bond === 'married').storyTime, '3 May, Year 416');
  assert.equal(events.at(-1).storyTime, last);
});

test('Your character finds out about one moment, or about where things stand now', () => {
  const h = harness({ 'npcRelations.data': relationshipExample() });
  h.run('panel', { panel: 'journal' });
  assert.match(h.page(), new RegExp(`data-action="relationship:reveal" data-connection="${MD}" data-sequence="2"`));
  h.run('reveal', { connection: MD, sequence: '2' });
  assert.match(h.modal.title, /Your character finds out about Mara & Dorian/);
  assert.match(h.modal.body, /agree to separate/);
  h.run('discovery-save', {}, h.form({ summary: 'Mara says they separated.', how: 'Mara told them', storyTime: 'Spring market' }));
  assert.equal(h.writes, 1, JSON.stringify(h.toasts));
  assert.equal(relationshipView(h.api.state, 'known').connections[0].current.bond, 'separated');
  assert.doesNotMatch(h.page(), new RegExp(`data-connection="${MD}" data-sequence="2"`));
  h.run('panel', { panel: 'connections' }); h.run('select', { id: BF });
  assert.match(h.page(), new RegExp(`data-connection="${BF}" data-sequence="4" data-focus-key="nr:find-out`));
  // The known view holds only what was learned.
  h.run('mode', { mode: 'known' });
  assert.doesNotMatch(h.page(), /Blake|Fiona|finds out|out of date|Record a change/);
});

test('What your character knows can be taken back, for one moment or for the whole couple', () => {
  const h = harness({ 'npcRelations.data': relationshipExample() });
  h.run('reveal', { connection: MD, sequence: '2' });
  h.run('discovery-save', {}, h.form({ summary: 'Mara says they separated.', how: 'Mara told them', storyTime: 'Spring market' }));
  const before = h.data().connections.find(item => item.id === MD);
  assert.equal(relationshipView(h.api.state, 'known').connections[0].current.bond, 'separated');
  // One moment: what they knew before it stays.
  h.run('panel', { panel: 'journal' });
  const shown = before.events.find(event => event.kind !== 'discovery' && event.visibility === 'known');
  if (shown) assert.match(h.page(), new RegExp(`data-action="relationship:hide" data-connection="${MD}" data-sequence="${shown.sequence}"`));
  h.run('hide', { connection: MD, sequence: '2' });
  assert.ok(!h.data().connections.find(item => item.id === MD).events.some(event => event.kind === 'discovery' && event.asOf === 2));
  assert.notEqual(relationshipView(h.api.state, 'known').connections[0]?.current.bond, 'separated');
  // The whole couple: a secret again, and everything that happened is still there.
  h.run('panel', { panel: 'connections' }); h.run('select', { id: MD });
  assert.match(h.page(), new RegExp(`Your character does not know after all`));
  h.run('hide', { connection: MD });
  assert.equal(relationshipView(h.api.state, 'known').connections.some(item => item.id === MD), false);
  const after = h.data().connections.find(item => item.id === MD);
  assert.deepEqual(after.events.map(event => event.summary), before.events.filter(event => event.kind !== 'discovery').map(event => event.summary));
  assert.ok(after.baseline.visibility === 'offscreen' && after.events.every(event => event.visibility === 'offscreen'));
  assert.doesNotMatch(h.page(), /does not know after all/);
  assert.match(h.page(), /Your character does not know about this yet/);
  // Found out anew, it can be known again.
  h.run('reveal', { connection: MD, sequence: '2' });
  h.run('discovery-save', {}, h.form({ summary: 'Mara says they separated.', how: 'Mara told them', storyTime: 'Spring market' }));
  assert.equal(relationshipView(h.api.state, 'known').connections.find(item => item.id === MD).current.bond, 'separated');
  // Not from the view of what the character knows.
  h.run('mode', { mode: 'known' });
  assert.doesNotMatch(h.page(), /relationship:hide/);
});

test('The page shows what your character believes beside the truth', () => {
  const h = harness({ 'npcRelations.data': relationshipExample() });
  assert.match(h.page(), /Not known to your character/);
  assert.match(h.page(), /Your character’s view is out of date/);
  h.run('select', { id: MD });
  assert.match(h.page(), /Your character believes<\/span><div class="nr-current-badges">.*Couple.*Steady/s);
  // A newer change nobody told them makes their view old, even when bond and tone match.
  const data = relationshipExample(), pair = data.connections[1];
  pair.events = [{ ...pair.events[0], state: { ...pair.baseline.state } }];
  const quiet = harness({ 'npcRelations.data': data });
  quiet.run('select', { id: MD });
  assert.match(quiet.page(), /Your character believes/);
});

test('Removing says what goes along, and in a chat the story does not bring it back', () => {
  const h = harness({ 'npcRelations.data': relationshipExample() }, { nativeMode: true });
  h.run('actor-remove', { id: 'nr_example_mara' });
  assert.match(h.modal.title, /^Remove Mara\?$/);
  assert.match(h.modal.body, /This also removes 1 romance and 2 changes\. The story will not bring this back by itself\./);
  h.run('remove-confirm', {}, h.form({}));
  assert.deepEqual(names(h.data()), ['Blake', 'Fiona', 'Dorian']);
  assert.deepEqual(h.data().removed, ['person:mara']);
  h.run('connection-remove', { id: BF }); h.run('remove-confirm', {}, h.form({}));
  assert.equal(h.data().removed.length, 2);
  h.run('new');
  h.run('connection-save', {}, h.form({ a: 'Blake', b: 'Fiona', bond: 'interest', tone: 'warm', visibility: 'known' }));
  h.run('new');
  h.run('connection-save', {}, h.form({ a: 'Mara', b: 'Fiona', bond: 'interest', tone: 'warm', visibility: 'known' }));
  assert.equal(h.data().removed, undefined, 'what you add yourself is welcome again');
  assert.equal(h.data().connections.length, 2);
});

test('Editing a person keeps three boxes and refuses a name that is taken', () => {
  const h = harness({ 'npcRelations.data': relationshipExample() });
  h.run('actor-edit', { id: 'nr_example_blake' });
  assert.equal((h.modal.body.match(/<(?:input|select|textarea)\b/g) || []).length, 3);
  h.run('actor-save', {}, h.form({ name: 'fiona' }));
  assert.equal(h.toasts.at(-1).message, 'fiona is already here.');
  h.run('actor-save', {}, h.form({ name: 'Blake Rowan', role: 'Brother', note: 'Wants his charter.' }));
  assert.deepEqual(h.data().actors[0], { id: 'nr_example_blake', name: 'Blake Rowan', role: 'Brother', note: 'Wants his charter.', origin: 'example' });
});

test('Limits show before a form is filled, and the example button reflects what is there', () => {
  const crowded = relationshipExample(), pair = crowded.connections[0];
  crowded.actors.push(...Array.from({ length: 56 }, (_, i) => ({ ...crowded.actors[0], id: `p${i}`, name: `Person ${i}` })));
  crowded.connections.push(...Array.from({ length: 78 }, (_, i) => ({ ...pair, id: `x${i}`, aId: `p${i % 40}`, bId: `p${40 + (i % 13) }`, origin: 'manual', events: [] })).filter((item, i, all) => all.findIndex(other => other.aId === item.aId && other.bId === item.bId) === i));
  const h = harness({ 'npcRelations.data': crowded });
  assert.equal(relationshipView(h.api.state).connections.length, 80);
  assert.match(h.page(), /All 80 places for couples are in use/);
  assert.match(h.page(), /data-action="relationship:new" data-focus-key="nr:track" disabled/);
  h.run('new');
  assert.match(h.toasts.at(-1).message, /All 80 places for couples are in use\. Remove one to add another\./);
  const partial = harness({ 'npcRelations.data': removeRelationshipRecord(relationshipExample(), { kind: 'connection', id: MD }) });
  assert.match(partial.page(), /Restore example/);
  partial.run('example'); partial.run('example');
  assert.equal(partial.writes, 1);
  assert.equal(partial.toasts.at(-1).message, 'The example is already here.');
  const chat = harness({ 'npcRelations.data': { actors: [], connections: [] } }, { nativeMode: true });
  assert.doesNotMatch(chat.page(), /Preview example/);
  assert.match(chat.page(), /people who keep coming back fall in love, date, marry/);
  // A full journal says so where nothing more can be added.
  const full = relationshipExample(), base = full.connections[1].events[0];
  full.connections[1].events = Array.from({ length: 40 }, (_, index) => ({ ...base, id: `f${index + 1}`, sequence: index + 1, asOf: index + 1 }));
  const hf = harness({ 'npcRelations.data': full });
  hf.run('panel', { panel: 'journal' });
  assert.match(hf.page(), /this journal is full\. Remove an entry to make room/);
});

test('The switch keeps the records and hides the page', () => {
  const h = harness({ 'npcRelations.data': relationshipExample() }), before = h.page();
  switchSystem(h.api.state, 'relationships', false); switchSystem(h.api.state, 'relationships', true);
  assert.equal(h.page(), before);
  h.run('tracking');
  assert.equal(h.api.state.values['npcRelations.tracking'], false);
  h.run('prompt');
  assert.match(h.modal.body, /receive nothing/, 'an example is never sent');
});

test('Each tie carries its starting record; Known only when that start was known', () => {
  const state = { values: { 'npcRelations.data': relationshipExample() } };
  const overview = relationshipView(state), known = relationshipView(state, 'known');
  assert.equal(overview.connections[0].start.visibility, 'offscreen');
  assert.equal(known.connections.length, 1);
  assert.equal(known.connections[0].start.state.bond, 'partners');
  assert.doesNotMatch(JSON.stringify(known), /Blake|Fiona|baseline|stable home/);
  assert.deepEqual(known.actors.map(actor => [actor.name, actor.note]), [['Mara', ''], ['Dorian', '']]);
});

test('Journal filters and search narrow the entries and never offer hidden records', () => {
  const data = relationshipExample();
  data.connections[1].events.push({ ...data.connections[1].events[0], id: 'more', sequence: 3, asOf: 3, kind: 'repair', title: 'A letter' });
  const h = harness({ 'npcRelations.data': data });
  h.run('panel', { panel: 'journal' });
  assert.match(h.page(), /name="nrFilterText"/);
  assert.equal(handleRelationshipChange({ target: { ...inWorkspace, name: 'nrFilterKind', value: 'conflict' } }, h.api), true);
  assert.equal((h.page().match(/<article class="nr-event"/g) || []).length, 2);
  assert.doesNotMatch(h.page(), /How it began/);
  assert.equal(handleRelationshipInput({ target: { ...inWorkspace, name: 'nrFilterText', value: 'wedding' } }, h.api), true);
  assert.match(h.page(), /No journal entries match/);
  h.run('filter-clear');
  assert.equal((h.page().match(/<article class="nr-event"/g) || []).length, 7);
  h.run('mode', { mode: 'known' });
  assert.doesNotMatch(h.page(), /name="nrFilterText"|Blake|Fiona/);
});

test('The map labels every tie, uses a circle for small casts and can show one person', () => {
  const data = relationshipExample();
  data.connections.push({ ...data.connections[1], id: 'manual_bm', aId: 'nr_example_blake', bId: 'nr_example_mara', origin: 'manual', events: [] });
  const h = harness({ 'npcRelations.data': data });
  let html = h.page();
  assert.equal((html.match(/class="nr-map-bond /g) || []).length, 3);
  assert.match(html, /data-focus-key="nr:map:manual_bm"/);
  assert.match(html, /data-focus-key="nr:row:manual_bm"/);
  assert.match(html, /class="nr-map-canvas is-circle"/);
  handleRelationshipChange({ target: { ...inWorkspace, name: 'nrMapPerson', value: 'nr_example_dorian' } }, h.api);
  html = h.page();
  assert.equal((html.match(/class="nr-connection-row/g) || []).length, 1);
  assert.match(html, /class="nr-map-canvas is-star"/);
  assert.match(html, /nr-map-person[^"]*is-centre/);
  h.run('map-person', { id: '' });
  assert.equal((h.page().match(/class="nr-connection-row/g) || []).length, 3);
  h.run('panel', { panel: 'cast' });
  assert.match(h.page(), /4 of 60 people/);
});

test('Five or more people use columns; a circle that cannot fit its labels falls back to columns', () => {
  const data = relationshipExample();
  data.actors.push({ ...data.actors[0], id: 'nr_extra', name: 'Ines', role: 'Ferry pilot' });
  data.connections.push({ ...data.connections[0], id: 'nr_extra_link', aId: data.actors[0].id, bId: 'nr_extra', events: [] });
  assert.match(harness({ 'npcRelations.data': data }).page(), /class="nr-map-canvas is-columns"/);
  const four = relationshipExample(), ids = four.actors.map(actor => actor.id);
  const link = (a, b) => ({ ...relationshipExample().connections[0], id: `k${a}${b}`, aId: ids[a], bId: ids[b], events: [] });
  four.connections = [link(0, 1), link(1, 2), link(2, 3), link(0, 3)];
  assert.match(harness({ 'npcRelations.data': four }).page(), /class="nr-map-canvas is-circle"/);
  four.connections = [];
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) four.connections.push(link(a, b));
  const html = harness({ 'npcRelations.data': four }).page();
  assert.match(html, /class="nr-map-canvas is-columns"/);
  assert.equal((html.match(/class="nr-map-bond/g) || []).length, 6);
});

test('Recovery keeps the newest journal entries and the discoveries about them', () => {
  const data = relationshipExample(), pair = data.connections[1], template = pair.events[0];
  pair.events = Array.from({ length: 45 }, (_, index) => ({ ...template, id: `w${index + 1}`, sequence: index + 1, asOf: index + 1, state: { ...template.state, bond: index === 44 ? 'married' : 'partners' } }));
  pair.events.push({ ...template, id: 'seen', sequence: 46, asOf: 45, kind: 'discovery', visibility: 'known', state: { ...template.state, bond: 'married' } });
  const events = normalizeRelationshipData(data).connections[1].events.map(event => event.id);
  assert.equal(events.length, 40);
  assert.ok(events.includes('seen') && events.includes('w45') && !events.includes('w1'));
});
