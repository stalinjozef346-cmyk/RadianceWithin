// Good and bad deeds apart from what an organization thinks of them, the whole world, what fades, and nicknames.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fading, isSettlement, normalizeNickname, scoresOf, sideByName, standingLabel, titleRank } from '../extension/ui/renown.js';
import { normalizeReputationAudiences } from '../extension/ui/reputation-model.js';
import { fameReplyEntries, fameValues, famePrompt, groupKind, groupView, joinGroups, parseFameReply, projectFame, sidesOpen, standingsOf } from '../extension/ui/reputation-tracking.js';
import { renderInfamyNotice } from '../extension/ui/infamy-notice.js';
import { renderFameNotice } from '../extension/ui/fame-notice.js';
import { loreAbout } from '../extension/ui/group-lore.js';
import { peopleOf } from '../extension/ui/infamy.js';

const reply = lines => `She turns.\n<!--<Fame_Update>\n${lines.join('\n')}\n</Fame_Update>-->`;
const entries = replies => replies.flatMap((lines, index) => { const mes = reply([lines].flat()); return fameReplyEntries({ mes, send_date: `d${index}` }, parseFameReply(mes), index); });
const view = (replies, options = {}) => projectFame({ audiences: [], records: [] }, entries(replies), { filled: true, playerNames: ['Mira'], ...options });
const deed = (title, among, seen, verdict = '', weight = 'major') => `Deed: ${title} | Among: ${among} | Seen as: ${seen}${verdict ? ` | To the public: ${verdict}` : ''} | Weight: ${weight} | Source: a witness | About: It happened`;
const at = (now, name) => { const group = now.audiences.find(item => item.name === name); assert.ok(group, name); return groupView(now, group.id); };
const kinds = now => now.turns.map(turn => turn.lines.map(line => `${line.good ? 'good ' : ''}${line.kind === 'title' ? line.title : line.kind}`));
const text = html => html.replace(/<button.*$/, '').replace(/<\/p>/g, ' ').replace(/<[^>]*>/g, '').trim();
const MURDER = deed('Killed the witness', 'Moretti mafia', 'admired', 'bad');
const TOWNS = ['Arlam villagers', 'Priestella residents', 'Costuul townsfolk', 'Port Vell residents', 'Banan villagers'];

test('a killing for the mafia: the mafia trusts you, the notice is red, and a town judges it once it hears', () => {
  const now = view([MURDER]), mafia = at(now, 'Moretti mafia');
  assert.deepEqual([mafia.fameScore, mafia.infamyScore, mafia.standingLabel, mafia.side], [0, 0, 'Trusted', 'criminal']);
  assert.deepEqual(kinds(now), [['secret']]);
  assert.equal(text(renderInfamyNotice(now.turns[0])), 'You did something terrible. Nobody outside the Moretti mafia knows yet.');
  assert.equal(renderFameNotice(now.turns[0]), '');
  const later = view([MURDER, 'Spread: Killed the witness -> Port Vell residents (a fisherman saw it)']);
  assert.equal(at(later, 'Port Vell residents').infamyLabel, 'Distrusted');
  assert.equal(at(later, 'Moretti mafia').standingLabel, 'Trusted');
  assert.deepEqual(kinds(later), [['secret'], ['Distrusted', 'deeds']]);
});
test('one line for the mafia and a town is two views, whichever of them it gives', () => {
  for (const seen of ['admired', 'condemned']) {
    const now = view([deed('Killed the witness', 'Moretti mafia, Port Vell residents', seen, 'bad')]);
    assert.equal(at(now, 'Port Vell residents').infamyLabel, 'Distrusted', seen);
    assert.ok(at(now, 'Moretti mafia').standingScore >= 0, seen);
    assert.deepEqual(kinds(now), [['Distrusted', 'deeds']], seen);
  }
});
test('catching a criminal is Fame, and what his gang thinks of it is only their standing with you', () => {
  const now = view([[deed('Caught the boss', 'City Police', 'admired', 'good'), deed('Caught the boss', 'Moretti mafia', 'condemned', 'good')]]);
  assert.equal(at(now, 'City Police').fameLabel, 'Respected');
  assert.equal(at(now, 'Moretti mafia').standingLabel, 'Unwelcome');
  assert.deepEqual(kinds(now), [['good Respected', 'good deeds']]);
});
test('a cruel order of lawful people is a bad deed they thank you for', () => {
  const now = view([deed('Burned the village down', 'Royal Knights', 'admired', 'bad')]), knights = at(now, 'Royal Knights');
  assert.deepEqual([knights.standingLabel, knights.fameScore, knights.infamyLabel], ['Trusted', 0, 'Distrusted']);
  assert.deepEqual(kinds(now), [['secret']]);
});
test('which side a group is on: by its name, by the story, and by the player above all', () => {
  for (const [name, side] of [['Moretti mafia', 'criminal'], ['Thieves’ Guild', 'criminal'], ['Thieves’ Bane Guild', ''], ['Royal Knights', 'lawful'], ['City Watch', 'lawful'], ['Merchants’ Association', ''], ['Arlam villagers', '']]) assert.equal(sideByName(name), side, name);
  const coin = deed('Killed the witness', 'Silver Coin guild', 'admired', 'bad');
  for (const line of ['Faction: Silver Coin guild | Side: criminal', 'Faction: the Silver Coin guild (criminal)', 'Group: Silver Coin guild | Side: an illegal ring', 'Faction: Silver Coin guild = criminal']) {
    assert.equal(at(view([[coin, line]]), 'Silver Coin guild').side, 'criminal', line);
    assert.deepEqual(kinds(view([[line, coin]])), [['secret']], line);
  }
  assert.equal(at(view([[coin, 'Faction: Silver Coin guild | Side: lawful, criminal or neither']]), 'Silver Coin guild').side, '');
  const stored = view([[coin, 'Faction: Silver Coin guild | Side: neither']]);
  assert.equal(at(stored, 'Silver Coin guild').side, 'neither');
  const mine = { audiences: [{ ...stored.audiences[0], side: 'criminal', sideBy: 'you' }], records: stored.records };
  assert.equal(projectFame(mine, entries(['Faction: Silver Coin guild | Side: lawful']), { filled: true }).audiences[0].side, 'criminal');
  assert.deepEqual(normalizeReputationAudiences([{ id: 'a', name: 'x', kind: 'faction', side: 'evil', nickname: 'no' }]), [{ id: 'a', name: 'x', kind: 'faction', description: '' }]);
});
test('a public tie to criminals is no good news, and among themselves it is none at all', () => {
  const tie = (among, seen) => `Known as: Enforcer | Type: occupation | Organization: Moretti mafia | Among: ${among} | Seen as: ${seen}`;
  assert.deepEqual(kinds(view([tie('Port Vell residents', 'neutral')])), [['tie']]);
  assert.deepEqual(kinds(view([tie('Moretti mafia', 'admired')])), []);
  assert.deepEqual(kinds(view([[tie('Port Vell residents', 'neutral').replace(/Moretti mafia/, 'Silver Coin'), 'Faction: Silver Coin | Side: criminal']])), [['tie']]);
});
test('five settlements make the whole world know you, not households, orders or one part of a town', () => {
  const some = groups => view(groups.map(group => deed(`Saved the ${group}`, group, 'admired', 'good')));
  assert.equal(standingsOf(some(TOWNS.slice(0, 4))).world.open, false);
  assert.equal(standingsOf(some([...TOWNS.slice(0, 4), 'Mathers household', 'Royal Knights', 'Market district people', 'Adventurers’ Guild'])).world.open, false);
  const now = some(TOWNS);
  assert.deepEqual([standingsOf(now).world.fame > 0, standingsOf(now).world.infamy], [true, 0]);
  assert.deepEqual(kinds(now).at(-1), ['good Respected', 'good world', 'good deeds']);
  assert.match(text(renderFameNotice(now.turns.at(-1))), /The whole world now recognizes you as Respected\./);
  // Small things do not add up to it.
  assert.equal(standingsOf(view(TOWNS.map(group => deed(`Helped the ${group}`, group, 'admired', 'good', 'notable')))).world.open, false);
  for (const [name, is] of [['Arlam Village', true], ['Royal capital residents', true], ['Port Vell residents', true], ['The public', false], ['Roswaal Mansion household', false], ['Slums of the capital', false]]) assert.equal(isSettlement({ name, kind: 'place' }), is, name);
});
test('one extraordinary deed is enough, once people know that it was you', () => {
  const king = among => deed('Killed the king', among, 'condemned', 'bad', 'legendary');
  assert.equal(standingsOf(view([king('Royal capital residents')])).world.open, true);
  assert.deepEqual(kinds(view([king('Royal capital residents')])), [['Notorious', 'world', 'deeds']]);
  // Known only to those who ordered it, or as talk about somebody masked, it is not.
  assert.equal(standingsOf(view([deed('Killed the king', 'Moretti mafia', 'admired', 'bad', 'legendary')])).world.open, false);
  assert.equal(standingsOf(view([`${king('Royal capital residents')} | Doer: unknown, masked`])).world.open, false);
  assert.equal(standingsOf(view([king('Mathers household')])).world.open, false);
  assert.equal(standingsOf(view([deed('Killed the king', 'Moretti mafia', 'admired', 'bad', 'legendary'), 'Spread: Killed the king -> Royal capital residents (a letter was found)'])).world.open, true);
});
test('before that, "the public" is the people around, and nobody else', () => {
  const small = deed('Saved a cat', 'The whole world', 'admired', 'good', 'minor');
  assert.deepEqual(view([small], { placeAt: () => 'Village square, Arlam Village, Mathers Domain' }).audiences.map(group => group.name), ['Arlam Village']);
  assert.deepEqual(view([small.replace('The whole world', 'Arlam villagers, the public')]).audiences.map(group => group.name), ['Arlam villagers']);
  assert.deepEqual(view([deed('Killed the king', 'the public', 'condemned', 'bad', 'legendary')]).audiences.map(group => group.name), ['The public']);
});
test('every 30 days without anything notable cost one title, for all alike, and an extraordinary deed keeps the second', () => {
  const days = list => ({ timeAt: index => list[index], now: list.at(-1) }), saved = [deed('Saved the mill', 'Arlam villagers', 'admired', 'good'), deed('Drove the bandits off', 'Arlam villagers', 'admired', 'good')];
  const label = now => at(view(saved, days(['Day 1', 'Day 5', now])), 'Arlam villagers').fameLabel;
  assert.deepEqual(['Day 5', 'Day 34', 'Day 35', 'Day 65', 'Day 95', 'Day 900', ''].map(label), ['Celebrated', 'Celebrated', 'Respected', 'Appreciated', 'No acclaim recorded', 'No acclaim recorded', 'Celebrated']);
  // The deeds stay, and a new one builds on what is left.
  const back = view([...saved, deed('Found the lost child', 'Arlam villagers', 'admired', 'good', 'notable')], days(['Day 1', 'Day 5', 'Day 40', 'Day 41']));
  assert.deepEqual([at(back, 'Arlam villagers').fameScore, back.records.length], [27, 3]);
  // Active elsewhere, you are not forgotten; small things do not count for that.
  const elsewhere = weight => at(view([...saved, deed('Fed the poor', 'Costuul townsfolk', 'admired', 'good', weight)], days(['Day 1', 'Day 5', 'Day 30', 'Day 50'])), 'Arlam villagers').fameLabel;
  assert.deepEqual([elsewhere('notable'), elsewhere('minor')], ['Celebrated', 'Respected']);
  const king = view([deed('Killed the king', 'Royal capital residents', 'condemned', 'bad', 'legendary')], days(['Day 1', 'Day 900']));
  assert.deepEqual([at(king, 'Royal capital residents').infamyLabel, titleRank(standingsOf(king).world.infamy)], ['Distrusted', 2]);
  // Fading brings no notice, and a date without a year or a loop back in time takes nothing away.
  assert.deepEqual(kinds(view([...saved, 'Rumor: He drinks | Among: Arlam villagers | Seen as: neutral'], days(['Day 1', 'Day 5', 'Day 300', 'Day 300']))).length, 2);
  assert.equal(at(view(saved, days(['Day 40', 'Day 45', 'Day 2'])), 'Arlam villagers').fameLabel, 'Celebrated');
});
test('a deed written in later for an earlier day does not turn the clock back', () => {
  const record = (id, storyDate) => ({ id, eventId: id, kind: 'deed', impact: 'positive', significance: 'major', storyDate, audienceIds: ['a'], certainty: 'confirmed', attribution: 'identified' });
  const list = [record('one', 'Day 50'), record('two', 'Day 3')];
  assert.equal(scoresOf(list, { id: 'a', name: 'Arlam', kind: 'place' }, fading(list, 'Day 60')).fame, 50);
});
test('a settlement gives one nickname, for something it knows, and another only for more or once it turns', () => {
  const hero = 'Nickname: the Hero | Among: Arlam villagers | Why: saved the mill', save = deed('Saved the mill', 'Arlam villagers', 'admired', 'good');
  const now = view([[hero, save]]), group = now.audiences[0];
  assert.deepEqual([group.nickname.text, group.nickname.good, group.nickname.why], ['the Hero', true, 'saved the mill']);
  assert.match(text(renderFameNotice(now.turns[0])), /The Arlam villagers now call you the Hero\./);
  const called = (...replies) => view(replies).audiences[0].nickname?.text;
  // Not worth one, not the place's to give, one is there already, or it is the player's own name.
  assert.equal(called([hero, deed('Fed a cat', 'Arlam villagers', 'admired', 'good', 'minor')]), undefined);
  assert.equal(view([save, 'Nickname: the Hero | Among: Port Vell residents']).audiences.length, 1);
  assert.equal(called([save, hero], 'Nickname: the Clown | Among: Arlam villagers'), 'the Hero');
  assert.equal(called([save, 'Nickname: Mira | Among: Arlam villagers']), undefined);
  assert.equal(called([save, 'Nickname: what they call Mira | Among: the group | Why: what earned it']), undefined);
  assert.equal(called([save, hero], [deed('Slew the dragon', 'Arlam villagers', 'admired', 'good', 'legendary'), 'Nickname: the Dragonslayer | Among: Arlam villagers']), 'the Dragonslayer');
  const turned = view([[save, hero], [deed('Burned the mill', 'Arlam villagers', 'condemned', 'bad'), deed('Killed the elder', 'Arlam villagers', 'condemned', 'bad'), 'Nickname: the Butcher | Among: Arlam villagers']]);
  assert.deepEqual([turned.audiences[0].nickname.text, turned.audiences[0].nickname.good], ['the Butcher', false]);
  assert.match(text(renderInfamyNotice(turned.turns[1])), /The Arlam villagers now call you the Butcher\./);
  // Orders and gangs give none.
  assert.equal(view([[deed('Won the duel', 'Royal Knights', 'admired', 'good'), 'Nickname: the Blade | Among: Royal Knights']]).audiences[0].nickname, undefined);
});
test('the player’s own nickname stays, and one that was taken away does not come back for the same deed', () => {
  const save = deed('Saved the mill', 'Arlam villagers', 'admired', 'good'), base = view([save]), again = nickname => projectFame({ audiences: [{ ...base.audiences[0], nickname }], records: base.records }, entries(['Nickname: the Hero | Among: Arlam villagers']), { filled: true }).audiences[0].nickname.text;
  assert.equal(again({ text: 'the Fool', good: false, weight: 25, for: 'good' }), 'the Fool');
  assert.equal(again({ text: '', good: true, weight: 25 }), '');
  assert.equal(again({ text: 'the Fool', good: false, weight: 25 }), 'the Hero');
  assert.deepEqual(normalizeNickname({ text: ` ${'x'.repeat(60)} `, good: true, weight: 3, for: 'good' }), { text: 'x'.repeat(40), good: true, weight: 0 });
});
test('the whole world has a nickname only once it knows you, and every place keeps its own', () => {
  const saved = TOWNS.map(group => deed(`Saved the ${group}`, group, 'admired', 'good')), world = 'Nickname: the Savior | Among: the whole world';
  assert.deepEqual(view([saved[0], world]).audiences.map(group => group.nickname?.text), [undefined]);
  const now = view([[saved[0], 'Nickname: the Miller’s Friend | Among: Arlam villagers'], ...saved.slice(1), world]);
  assert.deepEqual(now.audiences.map(group => [group.name, group.nickname?.text]).filter(([, name]) => name), [['Arlam villagers', 'the Miller’s Friend'], ['The public', 'the Savior']]);
  assert.match(text(renderFameNotice(now.turns.at(-1))), /^✨?People everywhere now call you the Savior\./);
  const told = famePrompt(now, { user: 'Mira' });
  assert.match(told, /\nThe whole world: Known everywhere; fame: Respected; call Mira “the Savior”/);
  assert.match(told, /Arlam villagers \(place\): [^\n]*call Mira “the Miller’s Friend”/);
  assert.match(told, /Rulers and strangers far away have heard of Mira too/);
});
test('the story is asked for a side and a nickname only while there is one to give', () => {
  const coin = view([deed('Killed the witness', 'Silver Coin guild', 'admired', 'bad')]), told = famePrompt(coin, { user: 'Mira', lore: { 'Silver Coin guild': 'A crime ring of Port Vell.' } });
  assert.deepEqual(sidesOpen(coin), ['Silver Coin guild']);
  assert.match(told, /Not said yet with Faction: Silver Coin guild \(the lorebook: “A crime ring of Port Vell\.”\)\. Say it once/);
  assert.doesNotMatch(famePrompt(view([MURDER]), {}), /Not said yet with Faction/);
  assert.match(famePrompt(view([MURDER]), {}), /Moretti mafia \(faction, criminal\): Known locally; standing with them: Trusted\n- Deed, admired, a bad deed to the public, major/);
  assert.doesNotMatch(told, /Nickname:/);
  assert.match(famePrompt(view([deed('Saved the mill', 'Arlam villagers', 'admired', 'good')]), { user: 'Mira' }), /By now Arlam villagers would have a nickname for Mira[^]*\nNickname: what they call Mira \| Among: the group/);
  assert.doesNotMatch(famePrompt(view([[deed('Saved the mill', 'Arlam villagers', 'admired', 'good'), 'Nickname: the Hero | Among: Arlam villagers']]), {}), /Nickname:/);
});
test('taken into the records and read again, everything stands as it was', () => {
  const list = entries([[MURDER, 'Faction: Silver Coin | Side: criminal'], [deed('Saved the mill', 'Arlam villagers, Silver Coin', 'admired', 'good'), 'Nickname: the Hero | Among: Arlam villagers']]), first = projectFame({ audiences: [], records: [] }, list, { filled: true, timeAt: () => 'Day 3', now: 'Day 9' });
  const kept = JSON.parse(JSON.stringify(fameValues(first))), again = projectFame({ audiences: kept['reputation.audiences'], records: kept['reputation.records'] }, list, { filled: true, absorbed: list.map(item => item.key), turns: kept['reputation.turns'], now: 'Day 9' });
  assert.deepEqual([again.audiences, again.records, again.turns], [first.audiences, first.records, first.turns]);
});
test('two groups that are joined keep what either had', () => {
  const group = (id, more) => ({ id, name: id, kind: 'place', description: '', ...more }), nickname = { text: 'the Hero', good: true, weight: 25 };
  assert.deepEqual(joinGroups({ audiences: [group('a'), group('b', { nickname, side: 'neither' })], records: [] }, 'a', 'b', 'a').audiences[0], { ...group('a'), side: 'neither', nickname, also: ['b'] });
});
test('what a lorebook says of an organization: its own entry first, else the sentence that names it', () => {
  const books = [{ comment: 'Arc 4: The Witch Cult attack', key: ['witch cult'], content: 'A long arc. The Witch Cult is a feared group of fanatics.' }, { comment: 'Silver Coin', key: ['silver'], content: '## Silver Coin\n**A crime ring** of Port Vell.' }, { comment: 'Off', key: ['Rose Order'], disable: true, content: 'Rose Order' }];
  assert.equal(loreAbout('The Silver Coin guild', books), 'Silver Coin A crime ring of Port Vell.');
  assert.equal(loreAbout('Witch Cult', books), 'The Witch Cult is a feared group of fanatics.');
  for (const name of ['Rose Order', 'City guards', 'Merchants', '']) assert.equal(loreAbout(name, books), '', name);
});
test('the words for a standing', () => {
  assert.deepEqual([0, 4, 15, 40, 70, -4, -15, -40, -70].map(score => standingLabel(score)), ['Nothing between you yet', 'Useful', 'Trusted', 'Valued', 'Honored', 'Doubted', 'Unwelcome', 'Despised', 'Hated']);
  assert.equal(standingLabel(0, true), 'Neither for nor against you');
});
test('residents of a place are its people whatever it is called, in any language, and some of them are not the place', () => {
  for (const name of ['Pirate Cove residents', 'Watch City residents', 'Castle Town residents', 'Temple City residents', 'Residents of Thieves’ Landing', 'Dorfbewohner von Arlam', 'mieszkańcy Arlam', 'aldeanos de Arlam', 'アーラム村の村人', 'жители деревни Арлам']) assert.deepEqual([sideByName(name), groupKind(name), isSettlement({ name, kind: groupKind(name) })], ['', 'place', true], name);
  for (const name of ['Arlam village elders', 'Children of Arlam village', 'Azure Cloud Sect', 'Roswaal Mansion residents']) assert.equal(isSettlement({ name, kind: groupKind(name) }), false, name);
  for (const [name, side] of [['The Court of Miracles', ''], ['The Supreme Court', 'lawful'], ['LAPD', 'lawful'], ['The Bratva', 'criminal'], ['Diebesgilde', 'criminal'], ['Residents of the bandit camp', 'criminal']]) assert.equal(sideByName(name), side, name);
  // A sect where the story is stays an organization, and its disciples are the sect.
  const sect = view([deed('Won the duel', 'Azure Cloud Sect', 'admired', 'neither'), deed('Broke through', 'Azure Cloud Sect disciples', 'admired')], { placeAt: () => 'Courtyard, Azure Cloud Sect' });
  assert.deepEqual(sect.audiences.map(group => [group.name, group.kind]), [['Azure Cloud Sect', 'faction']]);
  // Heard of from afar by its bare name, a town is one once the story gets there.
  const town = view([deed('Saved the mill', 'Costuul', 'admired', 'good'), deed('Saved the bridge', 'Costuul', 'admired', 'good')], { placeAt: index => ['Arlam Village', 'Docks, Costuul'][index] ?? 'Arlam Village' });
  assert.deepEqual([town.audiences[0].kind, town.audiences.length], ['place', 1]);
});
test('a secret names everybody who was told, and names are said with their article', () => {
  const now = view([[MURDER, deed('Killed the witness', 'Falcone family', 'condemned', 'bad'), 'Faction: Falcone family | Side: criminal']]);
  assert.equal(text(renderInfamyNotice(now.turns[0])), 'You did something terrible. Nobody outside the Moretti mafia and the Falcone family knows yet.');
  assert.equal(text(renderInfamyNotice(view([deed('Planted evidence', '12th Precinct detectives', 'admired', 'bad')]).turns[0])), 'You did something terrible. Nobody outside the 12th Precinct detectives knows yet.');
  for (const [name, said] of [['Chicago Police Department', 'the people of the Chicago Police Department'], ['LAPD', 'the people of the LAPD'], ['Village of Crook’s End', 'the people of the Village of Crook’s End'], ['Mars colonists', 'the Mars colonists'], ['Dorfbewohner von Arlam', 'Dorfbewohner von Arlam'], ['Emilia’s camp', 'the people of Emilia’s camp']]) assert.equal(peopleOf(name), said);
});
test('a deed that divides an organization is neither fame nor infamy there, whatever the public makes of it', () => {
  const now = at(view([deed('Crippled the young master', 'Royal Knights', 'divisive', 'bad')]), 'Royal Knights');
  assert.deepEqual([now.fameScore, now.infamyScore, now.standingScore], [0, 0, 0]);
});
test('the verdict of the public, the side and the nickname are read in the words a reply uses', () => {
  const verdict = said => view([deed('Did it', 'Moretti mafia', 'admired', said)]).records[0].public;
  for (const said of ['bad (murder)', 'terrible', 'negative', 'monstrous', 'schlecht', 'zły', 'malo', '悪い']) assert.equal(verdict(said), 'bad', said);
  for (const said of ['good (caught a murderer)', 'positive', 'praiseworthy', 'gut', 'dobry', 'bueno', '良い']) assert.equal(verdict(said), 'good', said);
  for (const said of ['neither good nor bad', 'not good']) assert.equal(verdict(said), undefined, said);
  const side = said => view([[deed('Won', 'Silver Coin guild', 'admired', 'good'), `Faction: Silver Coin guild | Side: ${said}`]]).audiences[0].side;
  for (const [said, is] of [['criminal organization', 'criminal'], ['against the law', 'criminal'], ['thieves', 'criminal'], ['kriminell', 'criminal'], ['lawful good', 'lawful'], ['not criminal', 'neither'], ['unknown', undefined]]) assert.equal(side(said), is, said);
  assert.equal(view([[deed('Won', 'Silver Coin guild', 'admired', 'good'), 'Faction: Silver Coin guild: criminal']]).audiences[0].side, 'criminal');
  const save = deed('Saved the mill', 'Arlam villagers', 'admired', 'good'), more = deed('Saved the bridge', 'Costuul townsfolk', 'admired', 'good');
  for (const line of ['Nickname: "the Hero" of Arlam', 'Nickname: the Hero -> Arlam villagers', 'Nickname: the Hero - Arlam villagers', 'Nickname: Arlam villagers | the Hero', 'Arlam villagers | Nickname: the Hero', 'Nickname: They call him the Hero | Among: Arlam villagers', 'Nickname - the Hero | Among: Arlam villagers'])
    assert.deepEqual(view([[save, more, line]]).audiences.map(group => group.nickname?.text), ['the Hero', undefined], line);
  for (const line of ['Among: Arlam villagers | Weight: major | Deed: Saved the mill | To the public: good | Seen as: admired', 'Deed: Saved the mill — Among: Arlam villagers — Seen as: admired — To the public: good — Weight: major', 'Deed: Saved the mill | Among: Dorfbewohner von Arlam | Seen as: bewundert | To the public: gut | Weight: bedeutend'])
    assert.deepEqual(view([line]).records.map(record => [record.title, record.impact, record.public, record.significance]), [['Saved the mill', 'positive', 'good', 'major']], line);
  // The words of the form are no organization.
  assert.equal(view(['Known as: Guard | Type: occupation | Organization: one Mira belongs to or works with, if any | Among: Arlam villagers | Seen as: neutral | About: He guards']).records[0].profile.organization, undefined);
});
test('a king killed for an organization that nobody calls criminal stays its secret, until somebody else hears', () => {
  const kill = deed('Poisoned the emperor', 'Shadow Court', 'admired', 'bad', 'legendary'), now = view([kill]);
  assert.deepEqual([standingsOf(now).world.open, kinds(now)], [false, [['secret']]]);
  assert.equal(standingsOf(view([kill, 'Spread: Poisoned the emperor -> Imperial capital residents (the criers)'])).world.open, true);
  for (const few of ['Dawn Treader crew', 'Emilia’s camp']) assert.equal(standingsOf(view([deed('Killed the king', few, 'condemned', 'bad', 'legendary')])).world.open, false, few);
  assert.equal(standingsOf(view([deed('Slew the dragon', 'Royal Knights', 'admired', 'good', 'legendary')])).world.open, true);
});
test('what the story is told fits what is on record, and what it answers is taken', () => {
  const told = famePrompt(view([...TOWNS.map(group => deed(`Saved the ${group}`, group, 'admired', 'good')), 'Nickname: the Savior | Among: the whole world']), { user: 'Mira' });
  assert.match(told, /The whole world: Known everywhere; fame: Respected; call Mira “the Savior”/);
  assert.doesNotMatch(told, /heard nothing yet/);
  // One deed is not told twice.
  assert.equal(famePrompt(view([deed('Slew the king', 'the whole world', 'condemned', 'bad', 'legendary')]), { user: 'Mira' }).match(/Slew the king/g).length, 1);
  // "Smith and Sons" is one firm, and the question is not asked again.
  const firm = ['Known as: Clerk | Type: occupation | Organization: Smith and Sons | Among: Arlam villagers | Seen as: neutral | About: keeps the books'];
  assert.deepEqual([sidesOpen(view(firm)), sidesOpen(view([...firm, 'Faction: Smith and Sons | Side: lawful']))], [['Smith and Sons'], []]);
  for (const name of ['People of Arlam', 'Lugunica commoners']) assert.equal(groupKind(name), 'place', name);
});
test('replies from before this version bring no news of the whole world, and the next one that has some does', () => {
  const old = TOWNS.map(group => deed(`Saved the ${group}`, group, 'admired')), five = view(old);
  assert.equal(standingsOf(five).world.open, true);
  assert.equal(kinds(five).flat().includes('good world'), false);
  const more = [...TOWNS.map(group => deed(`Drove a dragon away from ${group}`, group, 'admired', 'good'))];
  assert.deepEqual(kinds(view([...old, ...more])).flat().filter(kind => kind === 'good world'), ['good world']);
});
test('joined, the side that you gave stands above the story\u2019s, and none is called yours that was not', () => {
  const group = (id, more) => ({ id, name: id, kind: 'faction', description: '', ...more }), join = (a, b) => { const { side, sideBy } = joinGroups({ audiences: [group('a', a), group('b', b)], records: [] }, 'a', 'b', 'a').audiences[0]; return [side, sideBy]; };
  assert.deepEqual(join({ side: 'lawful' }, { side: 'criminal', sideBy: 'you' }), ['criminal', 'you']);
  assert.deepEqual(join({ side: 'lawful', sideBy: 'you' }, { side: 'criminal' }), ['lawful', 'you']);
  assert.deepEqual(join({}, { side: 'criminal' }), ['criminal', undefined]);
});
test('a full list of groups is not asked for a nickname of the whole world that it could not keep', () => {
  const now = view(TOWNS.map(group => deed(`Saved the ${group}`, group, 'admired', 'good'))), full = { ...now, audiences: [...now.audiences, ...Array.from({ length: 24 - now.audiences.length }, (_, i) => ({ id: `x${i}`, name: `Order ${i}`, kind: 'faction', description: '' }))] };
  assert.match(famePrompt(now, {}), /By now [^\n]*the whole world would have a nickname/);
  assert.doesNotMatch(famePrompt(full, {}), /By now [^\n]*the whole world would have a nickname/);
});
test('whoever happened to be there is no organization', () => {
  const now = view([deed('Won a brawl', 'People at the Docks', 'admired', 'good')]);
  assert.equal(at(now, 'People at the Docks').isOrganization, false);
  assert.doesNotMatch(famePrompt(now, {}), /standing with them/);
});
test('the people of an organization on its own line are the organization, not somebody else who heard', () => {
  const secret = [['secret']], among = groups => view([[`Known as: New member of the Moretti mafia | Type: occupation | Organization: Moretti mafia | Among: ${groups} | Seen as: neutral`, deed('Killed the clerk', groups, 'admired', 'bad')]], { placeAt: () => 'Back room, Moretti Wine Cellar, Slums' });
  for (const groups of ['Moretti mafia leadership and cellar associates', 'Moretti mafia, inner circle', 'the Moretti mafia, everyone present']) {
    const now = among(groups);
    assert.deepEqual(now.audiences.map(group => group.side || group.kind), ['faction'], groups);
    assert.deepEqual(kinds(now), secret, groups);
    assert.equal(text(renderInfamyNotice(now.turns[0])), 'You did something terrible. Nobody outside the Moretti mafia knows yet.');
  }
  assert.deepEqual(view(['Known as: Courier of the Moretti mafia | Type: occupation | Organization: Moretti mafia | Among: cellar associates | Seen as: neutral']).turns, []);
  // Others keep their own name, and in the street those present are the street.
  assert.equal(among('Moretti mafia, harbor clerks').audiences.length, 2);
  assert.equal(view([deed('Stabbed a guard', 'Moretti mafia, everyone present', 'condemned', 'bad')], { placeAt: () => 'Market square, Priestella' }).audiences.length, 2);
  assert.equal(view([deed('Won a bet', 'tavern crew', 'admired', 'good')]).audiences[0].name, 'Tavern crew');
});
test('a deed that several groups heard of is described once, and an extraordinary one stands first', () => {
  const now = view([deed('Killed the king', 'Royal capital residents', 'condemned', 'bad', 'legendary'), ...Array.from({ length: 9 }, (_, i) => deed(`${['Stole', 'Broke', 'Burned', 'Sank', 'Forged', 'Sold', 'Hid', 'Lost', 'Won'][i]} the ${['crown', 'gate', 'barn', 'ferry', 'seal', 'relic', 'map', 'banner', 'duel'][i]}`, 'Royal capital residents, Port Vell residents', 'condemned', 'bad'))]);
  const told = famePrompt(now, { user: 'Mira' }), [, capital] = told.split('Royal capital residents (place)');
  assert.match(capital, /^[^\n]*\n- Deed, condemned, [^\n]*legendary: Killed the king/);
  assert.equal(told.match(/: Won the duel\. It happened/g).length, 1);
  assert.match(told, /- Deed, condemned, major: Won the duel \(as above\)\n/);
});
test('an organization that knew something before it faded hardly remembers you, and is not said to know nothing', () => {
  const days = { timeAt: () => 'Day 1', now: 'Day 80' }, now = view([[deed('Paid the debt', 'Silver Coin guild', 'admired', 'good', 'notable')]], days);
  assert.deepEqual([at(now, 'Silver Coin guild').standingLabel, standingLabel(0), standingLabel(0, true, true)], ['Hardly remembered', 'Nothing between you yet', 'Neither for nor against you']);
  assert.match(famePrompt(now, {}), /standing with them: Hardly remembered/);
});
test('a title with more than three groups at once counts the others', () => {
  const pane = groups => text(renderFameNotice(view([deed('Saved the assembly', groups, 'admired', 'good')]).turns[0]));
  assert.match(pane('Royal Guard, Council of Elders, Arlam villagers, Priestella residents'), /the Arlam villagers and one other group recognize you as Respected\./);
  assert.match(pane('Royal Guard, Council of Elders, Arlam villagers, Priestella residents, Costuul townsfolk'), /and 2 other groups recognize you as Respected\./);
  assert.match(pane('Royal Guard, Council of Elders, Arlam villagers'), /and the Arlam villagers recognize you as Respected\./);
});
test('a nickname for what they knew before stays a kind one, though they turned on you in the same reply', () => {
  const save = deed('Turned the dagger of the Archbishop on him', 'Royal Capital residents', 'admired', 'good'), kill = deed('Shot at the Emperor', 'Royal Capital residents', 'condemned', 'bad', 'legendary');
  const last = (...lines) => { const now = view([save, lines]); return { now, line: now.turns.at(-1).lines.find(line => line.kind === 'nickname'), nickname: at(now, 'Royal Capital residents').nickname }; };
  const kind = 'Nickname: Dagger Knight | Among: Royal Capital residents | Why: his fight with the Archbishop and the dagger';
  for (const lines of [[kind, kill], [kill, kind]]) { const { now, line } = last(...lines); assert.equal(line.good, true); assert.match(famePrompt(now, { user: 'Mira' }), /By now Royal Capital residents, the whole world would have a nickname for Mira/); }
  const unkind = 'Nickname: the Kingslayer | Among: Royal Capital residents | Why: he shot at the Emperor';
  for (const lines of [[unkind, kill], [kill, unkind], [kill, 'Nickname: the Kingslayer | Among: Royal Capital residents']]) assert.equal(last(...lines).line.good, undefined);
  // They have a kind one already, and turning on you brings no second one.
  const again = view([[save, 'Nickname: the Hero | Among: Royal Capital residents'], [kill, kind]]);
  assert.equal(at(again, 'Royal Capital residents').nickname, 'the Hero');
});
