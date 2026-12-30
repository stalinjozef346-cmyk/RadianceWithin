// One person, one name: a reply that names somebody known by a description renames them
// in every tracker that keeps people.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFamilyReader, familyOf } from '../extension/native-family.js';
import { createRivalsReader } from '../extension/native-rivals.js';
import { rivalsOf, storyMarks } from '../extension/ui/rivals-tracking.js';
import { acceptRivalProposal, declineRivalProposal, dismissStoryMarks } from '../extension/ui/rival-model.js';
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
  // The trackers are in English only: a name from before that, in another alphabet, is asked for once more.
  const abroad = namingRule(['Лиана', 'Rem', '桜', 'Émile', 'Łucja', 'Лиана'], 'Subaru');
  assert.match(abroad, /^Listed in another alphabet: Лиана, 桜\. In this reply, write each of them once as Лиана\.Name: their name in its usual English spelling/);
  assert.match(namingRule(['The big one', 'Лиана'], 'Subaru'), /description so far: The big one\.[\s\S]*another alphabet: Лиана\./);
  assert.doesNotMatch(namingRule(['старый сторож'], 'Subaru'), /description/);
  assert.deepEqual(nameLine('Лиана.Name: Liana'), { name: 'Лиана', to: 'Liana' });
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
test('a rival first known by a description goes on under their name', () => {
  const at = (body, i) => reply(body, i), read = chat => createRivalsReader()(chat), of = (chat, values = {}) => rivalsOf(values, read(chat), { user: 'Subaru' });
  const met = at('<Rivals_Update>\nThe masked swordsman.New: hostile | Cause: grudge | Said: "I will have your head."\n</Rivals_Update>', 0);
  const waiting = of([met]), data = acceptRivalProposal(waiting.data, waiting.data.proposals[0].id);
  const accepted = { 'rivalState.data': data, 'rivalState.absorbed': read([met]).map(r => r.key) };
  const named = at('<World_Update>\nThe masked swordsman.Name: Gallus Cleaner\n</World_Update>\n<Rivals_Update>\nThe masked swordsman.Learned: fights left-handed\n</Rivals_Update>', 1);
  const duel = at('<Rivals_Update>\nGallus.Event: A duel on the bridge | Kind: contest | About: Subaru lost his sword.\n</Rivals_Update>', 2);
  const view = of([met, named, duel], accepted), [rival] = view.data.established;
  assert.deepEqual([rival.profile.name, rival.events.map(e => e.title), view.dropped], ['Gallus Cleaner', ['Learned more about them', 'A duel on the bridge'], 0]);
  // Taken back with the reply that said it, and still waiting it is one proposal.
  assert.equal(of([met], accepted).data.established[0].profile.name, 'The masked swordsman');
  const again = at('<Rivals_Update>\nGallus Cleaner.New: hostile | Cause: grudge | Said: "Next time."\n</Rivals_Update>', 2);
  assert.deepEqual(of([met, named, again]).data.proposals.map(p => p.profile.name), ['Gallus Cleaner']);
  // The accepted reference keeps its name when the new one is only a longer form of it.
  const full = at('<World_Update>\nGallus.Name: Gallus Cleaner\n</World_Update>', 3), short = { 'rivalState.data': { ...data, established: [{ ...data.established[0], profile: { ...data.established[0].profile, name: 'Gallus' } }] } };
  assert.equal(of([full], short).data.established[0].profile.name, 'Gallus');
});
test('someone you declined under a description is not suggested again under their name', () => {
  const read = chat => createRivalsReader()(chat), met = reply('<Rivals_Update>\nThe masked swordsman.New: hostile | Cause: grudge | Said: "I will have your head."\n</Rivals_Update>', 0);
  const first = rivalsOf({}, read([met]), { user: 'Subaru' }), data = dismissStoryMarks(declineRivalProposal(first.data, first.data.proposals[0].id), storyMarks('The masked swordsman'));
  const later = reply('<World_Update>\nThe masked swordsman.Name: Gallus Cleaner\n</World_Update>\n<Rivals_Update>\nGallus Cleaner.New: hostile | Cause: grudge | Said: "Next time."\n</Rivals_Update>', 1);
  const view = rivalsOf({ 'rivalState.data': data, 'rivalState.absorbed': read([met]).map(r => r.key) }, read([met, later]), { user: 'Subaru' });
  assert.deepEqual(view.data.proposals, []);
  assert.ok(!JSON.stringify(view.data).includes('Gallus'));
});
test('a relative first known by a description stays one person in the Family Tree', () => {
  const of = chat => familyOf({}, createFamilyReader()(chat), { user: 'Subaru' });
  const met = reply('<Family_Update>\nFamily: The old woman | Aunt of Subaru | Kind: story\n</Family_Update>', 0);
  const told = reply('<World_Update>\nThe old woman.Name: Mirelda Kell\n</World_Update>\n<Family_Update>\nChanged: The old woman | Age: 70\n</Family_Update>', 1);
  const later = reply('<Family_Update>\nFamily: Mirelda | Aunt of Subaru | Kind: story\nFamily: Otto | Husband of Mirelda Kell | Kind: story\n</Family_Update>', 2);
  const others = view => view.active.members.filter(m => m.kind !== 'user');
  const view = of([met, told, later]);
  assert.deepEqual([others(view).map(m => m.name), others(view)[0].profile.age, view.skipped], [['Mirelda Kell', 'Otto'], '70', []]);
  assert.deepEqual(others(of([met])).map(m => m.name), ['The old woman']);
  // A name of somebody outside the family is no word about it: the first fill is still asked for.
  assert.equal(of([reply('<World_Update>\nThe guard.Name: Tom Holt\n</World_Update>', 0)]).seen, false);
});
test('a name from before the last save by hand does not go to somebody else who has that description now', () => {
  const early = reply('<World_Update>\nThe guard.Name: Tom Holt\n</World_Update>', 0), met = reply('<Rivals_Update>\nThe guard.New: hostile | Cause: grudge | Said: "Halt."\n</Rivals_Update>', 1);
  const read = createRivalsReader(), first = rivalsOf({}, read([early, met]), { user: 'Subaru' });
  const values = { 'rivalState.data': acceptRivalProposal(first.data, first.data.proposals[0].id), 'rivalState.absorbed': read([early, met]).slice(-1).map(r => r.key) };
  assert.equal(rivalsOf(values, read([early, met]), { user: 'Subaru' }).data.established[0].profile.name, 'The guard');
});
