// One person, one name: a reply that names somebody known by a description renames them
// in every tracker that keeps people.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nameLine, namedIn, isDescribed, namingRule } from '../extension/ui/story-names.js';
import { parseWorldReply, projectWorld, worldReplyEntries, worldPrompt, keepsCast } from '../extension/ui/world-model.js';
import { parseBondsReply, bondsReplyEntries, projectBonds, bondsPrompt } from '../extension/ui/bonds-model.js';
import { parseAbilitiesReply, abilitiesReplyEntries, projectAbilities } from '../extension/ui/abilities-model.js';
import { parseQuestsReply, questsReplyEntries, projectQuests } from '../extension/ui/quest-tracking.js';
import { parseRelationsReply, relationsReplyEntries, projectRelations } from '../extension/ui/relations-tracking.js';
import { createColorsReader, paletteRows } from '../extension/native-dialogue.js';

const FIELDS = [{ label: 'Affection', type: 'meter', max: 100, start: 20, pace: 'slow' }, { label: 'Trust', type: 'meter', max: 100, start: 30, pace: 'slow' }];
const reply = (body, n) => ({ is_user: false, mes: `The story.\n<!--${body}-->`, swipe_id: 0, send_date: `2026-12-23T1${n}:00:00Z` });
const world = chat => projectWorld({}, chat.flatMap((m, i) => { const p = parseWorldReply(m.mes); return p ? worldReplyEntries(m, p, i) : []; }), { playerNames: ['Subaru'], latest: chat.length });
const bonds = chat => projectBonds({ base: { Affection: 20, Trust: 30 } }, chat.flatMap((m, i) => { const p = parseBondsReply(m.mes); return p ? bondsReplyEntries(m, p, i) : []; }), { fields: FIELDS, playerNames: ['Subaru'] });

test('a name line is read, templates and non-names are not', () => {
  assert.deepEqual(nameLine('The scarred merchant.Name: Kadomon Risch (he introduced himself)'), { name: 'The scarred merchant', to: 'Kadomon Risch' });
  assert.deepEqual(nameLine('- The old woman.Real name: "Marta Kell".'), { name: 'The old woman', to: 'Marta Kell' });
  for (const line of ['Name.Name: their name', 'The guard.Name: unknown', 'The guard.Name: The guard', 'The guard.Mood: bored', 'The guard.Name: <name>', 'Rem.Name: Rem']) assert.equal(nameLine(line), null, line);
  assert.deepEqual(namedIn('The merchant.Name: Kadomon\nand then he left.'), []);
  assert.ok(isDescribed('The big one') && isDescribed('scarred merchant') && isDescribed('Scarred Merchant'));
  assert.ok(!isDescribed('Kadomon Risch') && !isDescribed('Old Tom'));
  assert.match(namingRule(['The big one', 'Rem'], 'Subaru'), /The big one\.Name: their name/);
  assert.equal(namingRule(['Rem'], 'Subaru'), '');
});

const first = reply(`<World_State>\nLoc: Market\nThe scarred merchant.Outfit: green apron\nThe scarred merchant.Mood: puzzled\n</World_State>\n<Bonds_Update>\nThe scarred merchant.Affection: +1 (polite)\n</Bonds_Update>\n<Colors_Update>\nThe scarred merchant = #E6A15C\n</Colors_Update>\n<Quests_Update>\nAccepted: Fetch crates | Type: Chore | From: The scarred merchant | Goal: Crates 0/2\n</Quests_Update>\n<Abilities_Update>\nLearned: Shamac | Type: Spell | Does: darkness | Known to: The scarred merchant\n</Abilities_Update>\n<Relations_Update>\nNew: The scarred merchant (merchant) & Raksha (his wife) | Married, steady | They keep a stall together | Subaru knows: no\n</Relations_Update>`, 1);
const second = reply(`<World_Update>\nThe scarred merchant.Name: Kadomon Risch\nThe scarred merchant.Mood: amused\nKadomon Risch.Agenda: sell\n</World_Update>\n<Bonds_Update>\nThe scarred merchant.Trust: +1 (kept his word)\nKadomon Risch.Affection: +1 (worked hard)\n</Bonds_Update>`, 2);

test('the World State keeps one person with everything known about him', () => {
  const view = world([first, second]);
  assert.deepEqual(view.cast.map(p => p.name), ['Kadomon Risch']);
  assert.deepEqual([view.cast[0].outfit, view.cast[0].mood, view.cast[0].agenda], ['green apron', 'amused', 'sell']);
  assert.equal(view.dropped, 0);
});
test('two entries of one person become one', () => {
  const both = reply('<World_Update>\nKadomon Risch.Mood: glad\n</World_Update>\n<Bonds_Update>\nKadomon Risch.Trust: +1 (help)\n</Bonds_Update>', 2);
  const named = reply('<World_Update>\nThe scarred merchant.Name: Kadomon Risch\n</World_Update>', 3);
  const cast = world([first, both, named]).cast;
  assert.deepEqual(cast.map(p => [p.name, p.outfit, p.mood]), [['Kadomon Risch', 'green apron', 'glad']]);
  const people = bonds([first, both, named]).people;
  assert.equal(people.length, 1);
  assert.deepEqual([people[0].name, people[0].values.Affection, people[0].values.Trust, people[0].log.length], ['Kadomon Risch', 21, 31, 2]);
});
test('Bonds follow the name given in the World State, whichever name the reply still uses', () => {
  const view = bonds([first, second]);
  assert.equal(view.people.length, 1);
  assert.deepEqual([view.people[0].name, view.people[0].values.Affection, view.people[0].values.Trust], ['Kadomon Risch', 22, 31]);
  assert.equal(view.dropped, 0);
  // Another merchant later on is somebody else.
  const third = reply('<Bonds_Update>\nThe scarred merchant.Trust: -1 (a second one, rude)\n</Bonds_Update>', 3);
  assert.deepEqual(bonds([first, second, third]).people.map(p => p.name), ['Kadomon Risch', 'The scarred merchant']);
});
test('Bonds can name somebody themselves while the World State is not kept', () => {
  const own = reply('<Bonds_Update>\nThe scarred merchant.Name: Kadomon Risch\n</Bonds_Update>', 2);
  assert.deepEqual(bonds([first, own]).people.map(p => p.name), ['Kadomon Risch']);
  assert.match(bondsPrompt(bonds([first]), { user: 'Subaru', naming: true }), /The scarred merchant\.Name: their name/);
  assert.doesNotMatch(bondsPrompt(bonds([first]), { user: 'Subaru' }), /\.Name:/);
  assert.equal(keepsCast({ 'world.tracking': false }), false);
  assert.equal(keepsCast({ 'world.off': ['cast'] }), false);
  assert.equal(keepsCast({}), true);
});
test('quests, abilities, couples and colors use the name too', () => {
  const chat = [first, second], entries = (parse, make) => chat.flatMap((m, i) => { const p = parse(m.mes); return p ? make(m, p, i) : []; });
  assert.equal(projectQuests([], entries(parseQuestsReply, questsReplyEntries), { playerNames: ['Subaru'] }).records[0].giver.name, 'Kadomon Risch');
  assert.deepEqual(projectAbilities({ items: [] }, entries(parseAbilitiesReply, abilitiesReplyEntries), { playerNames: ['Subaru'] }).items[0].knownBy, ['Kadomon Risch']);
  const couples = projectRelations({}, entries(parseRelationsReply, relationsReplyEntries), { user: 'Subaru' });
  assert.deepEqual(couples.data.actors.map(p => p.name).sort(), ['Kadomon Risch', 'Raksha']);
  const story = createColorsReader()(chat);
  assert.deepEqual(story.map(p => [p.name, p.color]), [['Kadomon Risch', '#E6A15C']]);
  assert.deepEqual(paletteRows({ 'dialogueColors.assignments': [{ name: 'The scarred merchant', color: '#112233' }] }, story).map(r => [r.name, r.color]), [['Kadomon Risch', '#112233']]);
});
test('the World State asks for the name only while somebody has none', () => {
  assert.match(worldPrompt(world([first]), { user: 'Subaru' }), /The scarred merchant\.Name: their name/);
  assert.doesNotMatch(worldPrompt(world([first, second]), { user: 'Subaru' }), /\.Name:/);
  assert.match(worldPrompt(world([first, second]), { user: 'Subaru', known: ['The big one'] }), /The big one\.Name:/);
});
test('the player is never renamed', () => {
  const odd = reply('<World_Update>\nSubaru.Name: Natsuki Subaru\nThe scarred merchant.Name: Subaru\n</World_Update>', 2);
  assert.deepEqual(world([first, odd]).cast.map(p => p.name), ['The scarred merchant']);
});
