// Family Tree review fixes: labelled import errors, one family link per pair,
// guardian loops, growth rules, milestone editing, kinship wording, pets,
// lorebook secondary keys and the tree drawing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FAMILY_LIMITS, normalizeFamilyBots, createFamilyBot, relationshipToUser,
  applyFamilyGrowth, updateFamilyGrowth, removeFamilyGrowth, familySourceChoices, familyLinkConflicts, checkNewFamilyLinks,
} from '../extension/ui/family-model.js';
import { normalizeState } from '../extension/ui/workspace-state.js';
import { renderFamilyDiagram } from '../extension/ui/family-diagram.js';

const member = (id, name, kind = 'custom', profile = {}) => ({ id, name, kind, profile, portrait: '' });
const link = (id, type, from, to, fromLabel, toLabel) => ({ id, type, from, to, fromLabel, toLabel });
function family(extraMembers = [], extraLinks = []) {
  const base = createFamilyBot('Rowan', 'bot_rowan');
  return {
    ...base,
    members: [...base.members, member('lina', 'Lina', 'custom', { age: '30', appearance: '' }), member('aster', 'Aster', 'existing'), member('mira', 'Mira'), member('dog', 'Biscuit', 'pet'), ...extraMembers],
    relations: [link('r1', 'sibling', 'self', 'lina', 'Brother', 'Sister'), link('r2', 'partner', 'lina', 'aster', 'Wife', 'Husband'), link('r3', 'pet', 'self', 'dog', 'Caretaker', 'Pet'), ...extraLinks],
  };
}
const strict = bot => normalizeFamilyBots([bot], { strict: true })[0];

test('import errors name the family, the record and the field', () => {
  const bot = family();
  const members = [bot.members[0], member('aster', 'Aster', 'existing'), member('blank', '   ')];
  assert.throws(() => strict({ ...bot, members, relations: [] }), { message: 'Family Tree, Rowan, member 3: the name is empty.' });
  assert.throws(() => strict(family([], [link('r4', 'parent', 'mira', 'self', 'Mother', 'Son'), link('r5', 'parent', 'self', 'mira', 'Father', 'Daughter')])), /Family Tree, Rowan, connection 5 \(You and Mira\): that would make You their own ancestor\./);
});

test('a pair keeps one family link, and a guardian link may sit beside it', () => {
  const before = strict(family());
  const twice = strict(family([], [link('r4', 'parent', 'self', 'lina', 'Father', 'Daughter')]));
  assert.throws(() => checkNewFamilyLinks(before, twice), { message: 'You and Lina already have a sibling link. Two people keep one family link, though a guardian link can be added alongside it.' });
  const guarded = strict(family([], [link('r4', 'guardian', 'self', 'lina', 'Guardian', 'Ward')]));
  assert.deepEqual(familyLinkConflicts(guarded), []);
  assert.doesNotThrow(() => checkNewFamilyLinks(before, guarded));
});

test('an older save with two family links for one pair still opens, and the pair is pointed out', () => {
  const older = { ...family(), relations: [...family().relations, link('r4', 'partner', 'self', 'lina', 'Husband', 'Wife')] };
  const state = normalizeState({ schemaVersion: 2, values: { 'familyTree.bots': [older], 'familyTree.activeBotId': 'bot_rowan' } }, { strict: true });
  const loaded = state.values['familyTree.bots'][0];
  assert.equal(loaded.relations.length, 4);
  assert.deepEqual(familyLinkConflicts(loaded).map(entry => [entry.names, entry.links]), [[['Lina', 'You'], ['sibling', 'partner']]]);
  // Unrelated edits keep working; a third kind of family link for the pair does not.
  assert.doesNotThrow(() => checkNewFamilyLinks(loaded, { ...loaded, name: 'Rowan’s family' }));
  assert.throws(() => checkNewFamilyLinks(loaded, strict({ ...loaded, relations: [...loaded.relations, link('r5', 'parent', 'self', 'lina', 'Father', 'Daughter')] })), /already have a (sibling|partner) link/);
});

test('a grown child may be the guardian of their own parent', () => {
  const bot = strict(family([], [link('r4', 'parent', 'mira', 'self', 'Mother', 'Son'), link('r5', 'guardian', 'self', 'mira', 'Guardian', 'Ward')]));
  assert.equal(bot.relations.length, 5);
  assert.throws(() => strict(family([member('kai', 'Kai')], [link('r4', 'guardian', 'mira', 'kai', 'Guardian', 'Ward'), link('r5', 'guardian', 'kai', 'mira', 'Guardian', 'Ward')])), /their own (ancestor|guardian)/);
});

test('empty profile values are not stored', () => {
  assert.deepEqual(strict(family()).members.find(item => item.id === 'lina').profile, { age: '30' });
});

test('growth needs a story date, and an age change must change the age', () => {
  const bot = strict(family());
  assert.throws(() => applyFamilyGrowth(bot, { memberId: 'lina', type: 'appearance', summary: 'A scar', updates: { appearance: 'A scar across her cheek' } }), /Add when this happened in the story/);
  assert.throws(() => applyFamilyGrowth(bot, { memberId: 'lina', type: 'age', storyDate: 'Spring', summary: 'Grew', updates: { appearance: 'Taller' } }), /An age change needs a new age/);
  const grown = applyFamilyGrowth(bot, { memberId: 'lina', type: 'age', storyDate: 'Spring', summary: 'Birthday', updates: { age: '31' }, id: 'growth_a' });
  assert.deepEqual(grown.history[0].changes, [{ fieldId: 'age', before: '30', after: '31' }]);
  const full = { ...grown, history: Array.from({ length: FAMILY_LIMITS.history }, (_, index) => ({ ...grown.history[0], id: 'growth_' + index })) };
  assert.throws(() => applyFamilyGrowth(full, { memberId: 'lina', type: 'age', storyDate: 'Summer', summary: 'Birthday', updates: { age: '32' } }), /Remove an older one to record another\./);
});

test('a milestone can be edited or removed without changing current details', () => {
  const grown = applyFamilyGrowth(strict(family()), { memberId: 'lina', type: 'age', storyDate: 'Spring', summary: 'Birthday', updates: { age: '31' }, id: 'growth_a' });
  const edited = updateFamilyGrowth(grown, 'growth_a', { storyDate: 'Late spring', summary: 'Her thirty-first birthday' });
  assert.equal(edited.history[0].storyDate, 'Late spring');
  assert.equal(edited.history[0].summary, 'Her thirty-first birthday');
  assert.deepEqual(edited.history[0].changes, grown.history[0].changes);
  assert.throws(() => updateFamilyGrowth(grown, 'growth_a', { storyDate: '', summary: 'x' }), /Add when this happened/);
  assert.throws(() => updateFamilyGrowth(grown, 'growth_a', { storyDate: 'Spring', summary: '  ' }), /Briefly explain/);
  const removed = removeFamilyGrowth(edited, 'growth_a');
  assert.equal(removed.history.length, 0);
  assert.equal(removed.members.find(item => item.id === 'lina').profile.age, '31');
  assert.throws(() => removeFamilyGrowth(removed, 'growth_a'), /no longer here/);
});

test('kinship wording covers in-laws, aunts, uncles, nieces and nephews', () => {
  const bot = strict(family([member('ivo', 'Ivo'), member('oma', 'Oma'), member('tess', 'Tess'), member('nell', 'Nell'), member('jun', 'Jun')], [
    link('r4', 'parent', 'oma', 'self', 'Mother', 'Son'), link('r5', 'parent', 'oma', 'tess', 'Mother', 'Daughter'),
    link('r6', 'parent', 'lina', 'nell', 'Mother', 'Daughter'), link('r7', 'partner', 'self', 'ivo', 'Husband', 'Husband'),
    link('r8', 'parent', 'jun', 'ivo', 'Father', 'Son'),
  ]));
  assert.equal(relationshipToUser(bot, 'aster'), 'Brother-in-law');
  assert.equal(relationshipToUser(bot, 'nell'), 'Niece');
  assert.equal(relationshipToUser(bot, 'jun'), 'Father-in-law');
  assert.equal(relationshipToUser(bot, 'tess'), 'Sibling');
  assert.equal(relationshipToUser(bot, 'dog'), 'Your pet');
  assert.equal(relationshipToUser(bot, 'mira'), 'Not connected yet');
});

test('people linked elsewhere but not to you are named as such', () => {
  const bot = strict(family([member('kai', 'Kai')], [link('r4', 'sibling', 'mira', 'kai', 'Sister', 'Brother')]));
  assert.equal(relationshipToUser(bot, 'mira'), 'Not linked to you');
  const lonely = strict({ ...family(), relations: family().relations.filter(item => item.type !== 'pet') });
  assert.equal(relationshipToUser(lonely, 'dog'), 'Not linked yet');
});

test('the tree draws pets, an unconnected tray, lateral guardians and a full legend', () => {
  const bot = strict(family([], [link('r4', 'parent', 'aster', 'self', 'Father', 'Son'), link('r5', 'guardian', 'self', 'aster', 'Guardian', 'Ward')]));
  const html = renderFamilyDiagram(bot, { selectedId: 'lina' });
  assert.match(html, /Biscuit\. Your pet\./);
  assert.match(html, />Pets</);
  assert.doesNotMatch(html, /Companions|companion/);
  assert.match(html, /class="fd-tray"[^>]*>.*Not connected yet/);
  assert.match(html, /aria-label="Mira\. Not connected yet\./);
  assert.match(html, /aria-label="You\. Select to view relationships\."/);
  assert.match(html, /fd-guardian-link/);
  assert.match(html, /fd-legend-sibling[^<]*<\/i>Siblings/);
  assert.match(html, /fd-legend-pet[^<]*<\/i>Pets/);
  assert.match(html, /data-family-scroll="bot_rowan"/);
  const noPets = renderFamilyDiagram(strict({ ...family(), members: family().members.filter(item => item.kind !== 'pet'), relations: family().relations.filter(item => item.type !== 'pet') }));
  assert.doesNotMatch(noPets, /fd-legend-pet/);
});

test('a repaired copy of a family with two members linked to one card keeps both, the later one unlinked', () => {
  const bots = normalizeState({ schemaVersion: 3, values: { 'familyTree.bots': [{ id: 'bot1', name: 'Rowan', members: [{ id: 'self', name: 'You', kind: 'user' }] }] } }, { nativeMode: true }).values['familyTree.bots'];
  const linked = (id, name) => ({ id, name, kind: 'existing', sourceRef: 'card:Ann.png', sourceKey: 'card:Ann.png', portrait: '', profile: {} });
  bots[0].members.push(linked('m1', 'Ann'), linked('m2', 'Ann again'));
  const saved = { schemaVersion: 3, values: { 'familyTree.bots': bots } };
  assert.throws(() => normalizeState(structuredClone(saved), { strict: true, nativeMode: true }), /already linked/);
  const repaired = normalizeState(structuredClone(saved), { strict: false, nativeMode: true });
  const members = repaired.values['familyTree.bots'][0].members;
  assert.deepEqual(members.map(m => [m.name, m.sourceKey ?? null]), [['You', null], ['Ann', 'card:Ann.png'], ['Ann again', null]]);
  assert.doesNotThrow(() => normalizeState(JSON.parse(JSON.stringify(repaired)), { strict: true, nativeMode: true }));
});
