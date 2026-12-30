// What a reply did for the worse to what people know of you, and the red notice under it. The green one: fame-notice.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { peopleOf, normalizeTurns } from '../extension/ui/infamy.js';
import { renderInfamyNotice } from '../extension/ui/infamy-notice.js';
import { fameReplyEntries, fameValues, famePrompt, parseFameReply, projectFame } from '../extension/ui/reputation-tracking.js';

const reply = (...lines) => `She turns.\n<!--<Fame_Update>\n${lines.join('\n')}\n</Fame_Update>-->`;
const entries = replies => replies.flatMap((lines, index) => { const mes = reply(...[lines].flat()); return fameReplyEntries({ mes, send_date: `2026-03-01T09:0${index}:00Z` }, parseFameReply(mes), index); });
const view = (replies, options = {}) => projectFame({ audiences: [], records: [] }, entries(replies), { filled: true, playerNames: ['Subaru'], ...options });
const said = ({ kind, good, title }) => `${good ? 'good ' : ''}${title ?? kind}`;
const lines = (replies, options) => view(replies, options).turns.map(turn => turn.lines.map(said));
const THEFT = 'Deed: Robbed the granary | Among: Arlam villagers | Seen as: condemned | Weight: major | Source: the miller saw it';
const FIRE = 'Deed: Burned the mill down | Among: Arlam villagers | Seen as: condemned | Weight: major | Source: the miller saw it';

test('a condemned deed is told, with the title it brings, and a second one only when the title rises', () => {
  assert.deepEqual(lines([THEFT, FIRE, 'Deed: Kicked a dog | Among: Arlam villagers | Seen as: condemned | Weight: minor | Source: a boy']), [
    ['Distrusted', 'deeds'], ['Notorious', 'deeds'], ['deeds']]);
});
test('one small misdeed brings no title, and what divides people or names no organization no notice', () => {
  assert.deepEqual(lines([['Deed: Kicked a dog | Among: Arlam villagers | Seen as: condemned | Weight: minor | Source: a boy']]), [['deeds']]);
  assert.deepEqual(lines([['Rumor: He talks to spirits | Among: Arlam villagers | Seen as: divisive', 'Known as: Butler | Type: occupation | Among: Arlam villagers | Seen as: neutral']]), []);
});
test('the reply that writes down what people already knew has no notice', () => {
  const all = [THEFT, 'Bounty: Wanted for theft | Among: Arlam villagers | Amount: 50 silver | Issuer: the elder'];
  assert.deepEqual(lines([all], { filled: false }), []);
  // Something of it may have happened just then, and says so.
  assert.deepEqual(lines([[...all, `${FIRE} | New: yes`]], { filled: false }), [['Notorious', 'deeds']]);
  assert.deepEqual(lines([[THEFT, `Known as: Butler | Among: Arlam villagers | Seen as: neutral | New: yes`]], { filled: false }), []);
  assert.deepEqual(lines([all, FIRE], { filled: false }), [['Notorious', 'deeds']]);
});
test('rumors, bounties and ties, and word that reaches another group', () => {
  const rumor = 'Rumor: He sold the children | Among: Arlam villagers | Seen as: condemned | Source: a drunk';
  assert.deepEqual(lines([rumor, 'Spread: He sold the children -> Royal Knights (a courier)']), [['rumors'], ['rumors']]);
  assert.deepEqual(lines([rumor, 'Confirmed: He sold the children (a guard found them)'])[1], ['deeds']);
  assert.deepEqual(lines([rumor, 'Disputed: He sold the children (they are home)', 'Debunked: He sold the children (they are home)']).length, 1);
  assert.deepEqual(lines([THEFT, 'Disputed: Robbed the granary (he was away)']).length, 1);
  assert.deepEqual(lines(['Bounty: Wanted for theft | Among: Arlam villagers | Amount: 50 silver | Issuer: the elder', 'Changed: Wanted for theft | Amount: 80 silver | Why: more was missing', 'Closed: Wanted for theft | Status: withdrawn']), [['bounty']]);
  assert.match(renderInfamyNotice(view(['Known as: Acolyte | Type: connection | Organization: Witch\'s Cult | Among: Arlam villagers | Seen as: condemned | About: Seen at their fire']).turns[0]), /<b>The Arlam villagers<\/b> recognize you as a member of <b>the Witch&#39;s Cult<\/b>\./);
  assert.deepEqual(view(['Known as: Member of the Witch\'s Cult | Type: connection | Among: Arlam villagers | Seen as: condemned']).turns[0].lines[0].organization, 'the Witch\'s Cult');
  assert.deepEqual(lines(['Known as: Cheat | Type: occupation | Organization: none | Among: Arlam villagers | Seen as: condemned']), []);
});
test('somebody masked is not known to be you', () => {
  assert.deepEqual(lines([['Deed: Robbed the bank | Among: Arlam villagers | Seen as: condemned | Doer: unknown, masked', 'Bounty: Wanted, the masked thief | Among: Arlam villagers | Amount: 50 silver | Doer: unknown']]), []);
});
test('lines about the people around you need them to be there', () => {
  const rumor = 'Rumor: He sold the children | Among: Arlam villagers | Seen as: condemned | Source: a drunk';
  const pane = placeAt => renderInfamyNotice(view([rumor], { placeAt }).turns[0]);
  const two = placeAt => renderInfamyNotice(view([rumor, rumor.replace('sold the children', 'poisoned the well')], { placeAt }).turns[1]);
  assert.match(two(() => 'Village square, Arlam Village, Mathers Domain'), /<b>The Arlam villagers<\/b> are looking away from you and whispering between each other\./);
  assert.match(two(() => 'Loot House, Slums, Capital'), /There are bad rumors about you circling among <b>the Arlam villagers<\/b>\./);
  for (const place of ['Loot House, Slums, Capital', '']) assert.match(pane(() => place), /There are bad rumors circling around you\./);
});
test('no wording comes twice in a row, also after the replies were taken into the records', () => {
  const texts = turns => turns.map(turn => renderInfamyNotice(turn).match(/<p>([^]*?)<\/p>/)[1].replace(/<[^>]*>/g, ''));
  const many = line => ['granary', 'bakery', 'chapel', 'mill', 'smithy', 'stable'].map(word => line.replace('#', word));
  const kinds = { rumors: 'Rumor: He sold the # | Among: Arlam villagers | Seen as: condemned | Source: a drunk', bounty: 'Bounty: Robbery of the # | Among: Arlam villagers | Amount: 5 silver | Issuer: the elder', deeds: 'Deed: Threw mud at the # | Among: Arlam villagers | Seen as: condemned | Weight: minor | Source: a boy' };
  for (const line of Object.values(kinds)) for (const place of ['Arlam Village', 'Capital']) {
    const list = many(line), first = view(list, { placeAt: () => place }), said = texts(first.turns);
    assert.equal(said.length, 6);
    said.forEach((text, n) => assert.notEqual(text, said[n - 1], `${place}: ${text}`));
  }
  // The words are kept with the reply, so an older notice never changes its text.
  const list = entries(many(kinds.bounty)), head = projectFame({ audiences: [], records: [] }, list.slice(0, 3), { filled: true }), kept = JSON.parse(JSON.stringify(fameValues(head)));
  const later = projectFame({ audiences: kept['reputation.audiences'], records: kept['reputation.records'] }, list, { filled: true, absorbed: list.slice(0, 3).map(item => item.key), turns: kept['reputation.turns'] });
  assert.deepEqual(texts(later.turns), texts(projectFame({ audiences: [], records: [] }, list, { filled: true }).turns));
});
test('a reply that was swiped away after it was taken in does not make a wording come twice', () => {
  const deed = word => `Deed: Threw mud at the ${word} | Among: Arlam villagers | Seen as: condemned | Weight: minor | Source: a boy`, words = turns => turns.map(turn => turn.lines[0].say);
  const [one, two, , other] = entries([deed('mill'), deed('smithy'), deed('chapel'), deed('stable')]), first = projectFame({ audiences: [], records: [] }, [one, two], { filled: true });
  assert.deepEqual(words(first.turns), [0, 1]);
  const stored = projectFame({ audiences: [], records: [] }, [one], { filled: true }), options = { filled: true, absorbed: [one.key], turns: fameValues(first)['reputation.turns'] };
  const swiped = projectFame(stored, [one, { ...other, index: 1 }], options).turns.filter(turn => turn.key !== two.key);
  assert.deepEqual(words(swiped), [0, 1]);
  // Swiped back, it says what it said.
  assert.deepEqual(words(projectFame(stored, [one, two], options).turns), [0, 1]);
});
test('the pane: title first, one ending, nothing told of a bounty or a deed', () => {
  const turn = view([[THEFT, FIRE, 'Deed: Struck the elder | Among: Arlam villagers | Seen as: condemned | Weight: major | Source: his wife', 'Bounty: Wanted for theft | Among: Arlam villagers | Amount: 50 silver | Issuer: the elder']]).turns[0], html = renderInfamyNotice(turn);
  assert.match(html, /^<div class="radiance-infamy-notice">.*?<p class="is-title">Due to your recent choices, <b>the Arlam villagers<\/b> see you as <strong>Widely condemned<\/strong>\. You have reached a point beyond return\.<\/p>/);
  assert.doesNotMatch(html, /granary|silver|elder|Wanted|title="/);
  assert.equal((html.match(/data-nav="reputation"/g) ?? []).length, 1);
  assert.match(renderInfamyNotice(view([THEFT]).turns[0]), /see you as <strong>Distrusted<\/strong>\. Resume your actions, and you may reach a point beyond return\./);
  const two = view([[THEFT, 'Spread: Robbed the granary -> Royal Knights (a courier)']]).turns[0];
  assert.match(renderInfamyNotice(two), /<b>the Arlam villagers<\/b> and <b>the Royal Knights<\/b> see you as <strong>Distrusted/);
  assert.equal(renderInfamyNotice(null), '');
  assert.match(renderInfamyNotice({ key: 'k', lines: [{ kind: 'tie', say: 0, group: 'the <i>x</i>', organization: '<b>y' }] }), /The &lt;i&gt;x&lt;\/i&gt;<\/b> recognize you as a member of <b>&lt;b&gt;y/);
});
test('taken into the records, a reply keeps its lines, and they are cleaned', () => {
  const list = entries([THEFT, FIRE]), first = projectFame({ audiences: [], records: [] }, list, { filled: true }), kept = JSON.parse(JSON.stringify(fameValues(first)));
  const later = projectFame({ audiences: kept['reputation.audiences'], records: kept['reputation.records'] }, list, { filled: true, absorbed: list.map(item => item.key), turns: kept['reputation.turns'] });
  assert.deepEqual(later.turns.map(renderInfamyNotice), first.turns.map(renderInfamyNotice));
  assert.deepEqual(normalizeTurns([null, { key: 'a' }, { key: 'b', lines: [{ kind: 'title', group: 'x', title: 'King' }, { kind: 'title', group: 'x', title: 'Respected' }, { kind: 'joke', group: 'x', say: 0 }, { kind: 'deeds', group: 'x' }, { kind: 'deeds', group: 'x', say: 9 }, { kind: 'tie', group: 'x', say: 0 }] }, { key: 'c', lines: [{ kind: 'deeds', group: 'x', say: 1, extra: 1 }] }]), [{ key: 'c', lines: [{ kind: 'deeds', group: 'x', say: 1 }] }]);
  assert.equal(normalizeTurns(Array.from({ length: 90 }, (_, n) => ({ key: `k${n}`, lines: [{ kind: 'deeds', group: 'x', say: 0 }] }))).length, 40);
});
test('groups inside a sentence', () => {
  for (const [name, said] of [['Arlam Village', 'the people of Arlam Village'], ['Arlam villagers', 'the Arlam villagers'], ['The public', 'people everywhere'], ['Residents of the capital', 'the residents of the capital'], ['Adventurers’ Guild', 'the people of the Adventurers’ Guild'], ['Royal capital', 'the people of the Royal capital'],
    ['Emilia’s camp', 'the people of Emilia’s camp'], ['House Astrea', 'the people of House Astrea'], ['Roswaal Mansion household', 'the people of the Roswaal Mansion household'], ['The Watch', 'the people of the Watch'], ['Royal Knights', 'the Royal Knights'], ['People at Loot House', 'the people at Loot House']]) assert.equal(peopleOf(name), said);
});
test('groups and organizations that are many people, have an "of" in their name or no name of their own', () => {
  for (const [name, said] of [['Slum dwellers', 'the Slum dwellers'], ['Beggars', 'the beggars'], ['Royal Selection candidates', 'the Royal Selection candidates'], ['Holt’s men', 'Holt’s men'], ['Captain Holt’s men', 'Captain Holt’s men'], ['Mansion’s servants', 'the Mansion’s servants'], ['Order of the Silver Rose', 'the people of the Order of the Silver Rose'],
    ['Church of the Dragon', 'the people of the Church of the Dragon'], ['Kingdom of Lugunica', 'the people of the Kingdom of Lugunica'], ['City of Priestella', 'the people of the City of Priestella'], ['Town guard', 'the people of the Town guard'], ['Whole village', 'the people of the whole village'], ['Mansion', 'the people of the Mansion'], ['Roswaal Mansion', 'the people of Roswaal Mansion'], ['Lugunica', 'the people of Lugunica']]) assert.equal(peopleOf(name), said);
  const org = more => view([`Known as: ${more} | Type: connection | Among: Arlam villagers | Seen as: condemned`]).turns[0]?.lines[0].organization;
  for (const [name, said] of [['Knights of Lugunica', 'the Knights of Lugunica'], ['Order of the Silver Rose', 'the Order of the Silver Rose'], ['Captain Holt’s men', 'Captain Holt’s men'], ['House Astrea', 'House Astrea'], ['Merchants’ Association', 'the Merchants’ Association']]) assert.equal(org(`Agent | Organization: ${name}`), said);
  // What is no organization makes no tie, and a remark is no part of its name.
  for (const [line, said] of [['Knight in training'], ['Agent of chaos'], ['Member of staff'], ['Agent | Organization: not specified'], ['Agent | Organization: independent'], ['Agent | Organization: none (freelance)'], ['Agent | Organization: Mathers household (servant)', 'the Mathers household'],
    ['Agent | Organization: Royal Knights, Lugunica', 'the Royal Knights'], ['Agent | Organization: "House Astrea"', 'House Astrea'], ['Knight of the Round Table, sworn in by Emilia', 'the Round Table'], ['Agent | Organization: Northern Watch', 'the Northern Watch']]) assert.equal(org(line), said, line);
  // Whoever stands against an organization, or was one of theirs, is not one of theirs.
  for (const line of ['Corwin Hale’s declared rival', 'Rival of Corwin Hale', 'Prisoner', 'Enemy of the order', 'Suspect in the assault', 'Wanted by the garrison', 'Former squire', 'Ex-knight', 'Duelist | Role: rival to their captain']) assert.equal(org(`${line} | Organization: Royal Knights`), undefined, line);
  for (const line of ['Spy for the enemy', 'Member of a rival gang', 'Prisoner’s guard', 'Hunter of traitors', 'Target shooter', 'Expert tracker']) assert.equal(org(`${line} | Organization: Royal Knights`), 'the Royal Knights', line);
});
test('the organization and the view of a tie are asked for only while the notices need them', () => {
  const known = view([THEFT]);
  assert.match(famePrompt(known, { notices: true }), /Known as: role or tie \| Type: [^|]+\| Organization: one [^|]+ belongs to or works with, if any \| Among: [^|]+\| Seen as: /);
  assert.doesNotMatch(famePrompt(known), /Organization/);
  const first = { audiences: [], records: [], started: false };
  assert.match(famePrompt(first, { notices: true }), /\| New: yes at its end when/);
  assert.doesNotMatch(famePrompt(first), /New: yes/);
});
test('an evil deed is never told as fame: what divides a group brings no title on either side', () => {
  const among = 'S.A. Group, Satisfy playerbase, Unified Ranking watchers', deeds = as => [0, 1, 2, 3].map(n => `Deed: Slaughter ${'abcd'[n]}${n} | Among: ${among} | Seen as: ${as} | Weight: major | Source: witnesses`);
  assert.deepEqual(lines([deeds('divisive')]), []);
  assert.deepEqual(lines([deeds('condemned')]), [['Widely condemned', 'Widely condemned', 'Widely condemned', 'deeds']]);
});
test('one group is told of on one side in one reply, also in replies saved with both', () => {
  const both = [0, 1].map(n => `Deed: Slaughter ${'ab'[n]}${n} | Among: Royal Knights | Seen as: condemned | Weight: major | Source: Petra`).concat([0, 1].map(n => `Deed: Rescue ${'cd'[n]}${n} | Among: Royal Knights, Arlam villagers | Seen as: admired | Weight: major | Source: Petra`));
  const titles = lines([both])[0].filter(line => /^(?:good )?[A-Z]/.test(line));
  assert.deepEqual(titles, ['Notorious', 'good Celebrated']);
  const line = (group, title, good) => ({ kind: 'title', group, title, ...(good ? { good } : {}) });
  assert.deepEqual(normalizeTurns([{ key: 'f', lines: [line('the S', 'Notorious'), line('the S', 'Celebrated', true), line('the T', 'Distrusted'), line('the T', 'Renowned', true), { kind: 'deeds', good: true, group: 'the T', say: 0 }] }])[0].lines, [line('the S', 'Notorious'), line('the T', 'Renowned', true), { kind: 'deeds', good: true, group: 'the T', say: 0 }]);
  // As 0.6.16 saved a slaughter that divided a village which had admired you: no good deed in it, so the green title was never earned.
  assert.deepEqual(normalizeTurns([{ key: 'f', lines: [line('the T', 'Distrusted'), line('the T', 'Renowned', true)] }])[0].lines, [line('the T', 'Distrusted')]);
});
const views = as => view([`Deed: Something was done | Among: Arlam villagers | Seen as: ${as} | Weight: major | Source: Petra`]).records[0].impact;
test('how a deed is seen, in the words models use: nothing evil is admired, nothing good condemned', () => {
  for (const as of ['condemned as a monster', 'condemned as a cruel tyrant', 'horror', 'with terror', 'cruel', 'ruthless and vile', 'a murderer', 'as a traitor', 'Traitor', 'an enemy', 'public enemy', 'negatively', 'very unfavorably', 'dreaded', 'despicable', 'he lost their trust', 'loss of respect', 'trust shattered', 'broken trust', 'threat to good people', 'dangerous to good people',
    'hostile to heroes', 'condemned by all good people', 'condemned, no admiration', 'a monster who killed the hero', 'notorious for killing a hero', 'condemned, even if a few admire it', 'mostly condemned, though a few admire it', 'condemned by most, admired by a few', 'once admired, now condemned', 'admired to condemned']) assert.equal(views(as), 'negative', as);
  for (const as of ['a hero who slew the monster', 'fearless', 'grateful that the tyrant is dead', 'relieved the murderer is gone', 'heroic for ending the cruel reign', 'as a savior', 'champion', 'courageous', 'renowned', 'admired, no longer feared', 'admired, even if a few condemn it', 'formerly condemned, now admired', 'good to the poor', 'more or less admired', 'a bad-ass hero']) assert.equal(views(as), 'positive', as);
  // Taken back, or no word on a side at all.
  for (const as of ['far from heroic', 'anything but heroic', 'not a hero', 'a false hero', 'an anti-hero', 'less trusted', 'not fully trusted', 'lack of respect', 'admired by no one', 'no longer trusted', 'up to no good', 'neither admired nor condemned', 'not condemned', 'no longer feared', 'terrific']) assert.equal(views(as), 'neutral', as);
  for (const as of ['feared and respected', 'ruthless but respected', 'impressed by the cruelty', 'awe and terror', 'famous for his cruelty', 'admired for his courage and feared for his cruelty', 'horrified, though some admire him', 'admired by the bandits, feared by the guards', 'condemned | Seen as: admired']) assert.equal(views(as), 'mixed', as);
  assert.deepEqual(view(['Deed: Burned the mill | Hero Party | condemned | major']).records.map(record => [record.title, record.impact]), [['Burned the mill', 'negative']]);
});
test('groups that see one deed in different ways keep their own side, however word of it goes on', () => {
  const told = (what, group, as) => `${what} | Among: ${group} | Seen as: ${as} | Source: a drunk`, both = kind => [told(`${kind}: Burned the mill`, 'Black Fang bandits', 'admired'), told(`${kind}: Burned the mill`, 'Arlam villagers', 'condemned')];
  const sides = (...replies) => { const now = view(replies); return Object.fromEntries(now.audiences.map(group => [group.name, now.records.filter(record => record.audienceIds.includes(group.id)).map(record => `${record.kind} ${record.impact}`).join(', ')])); };
  const titles = (...replies) => lines(replies).at(-1), deeds = both('Deed').map(line => line.replace('a drunk', 'the miller | Weight: major')), [good, bad] = both('Rumor');
  // A rumor the bandits cheer is no praise from the village, in one reply or in two, and not once it is confirmed.
  for (const replies of [[[good, bad]], [good, bad]]) {
    assert.deepEqual(sides(...replies), { 'Black Fang bandits': 'rumor positive', 'Arlam villagers': 'rumor negative' });
    assert.deepEqual(sides(...replies, bad, 'Confirmed: Burned the mill (a guard found the torch)'), { 'Black Fang bandits': 'deed positive', 'Arlam villagers': 'deed negative' });
  }
  // What is true of it is true for both.
  assert.deepEqual(sides(deeds, 'Debunked: Burned the mill (it was lightning)'), { 'Black Fang bandits': 'news positive', 'Arlam villagers': 'news negative' });
  // It goes on as the line says, as those see it who carried it, and otherwise on neither side.
  for (const list of [deeds, [...deeds].reverse()]) {
    assert.equal(sides(list, 'Spread: Burned the mill -> Royal Knights (a villager told them)')['Royal Knights'], 'deed negative');
    // Whoever carried it, what bandits think of it is no view of the Knights.
    assert.equal(sides(list, 'Spread: Burned the mill -> Royal Knights (a courier)')['Royal Knights'], 'deed negative');
    assert.equal(sides(list, 'Spread: Burned the mill -> Royal Knights (a bandit bragged)')['Royal Knights'], 'deed negative');
  }
  assert.deepEqual(titles(deeds[0], 'Spread: Burned the mill -> Royal Knights | Seen as: condemned'), ['Distrusted', 'deeds']);
  // A new view is that of the group it names, or of everybody.
  const one = told('Deed: Burned the mill', 'Black Fang bandits, Arlam villagers', 'condemned | Weight: major');
  assert.deepEqual(sides(one, 'Changed: Burned the mill | Among: Black Fang bandits | Seen as: admired | Why: they were paid'), { 'Black Fang bandits': 'deed positive', 'Arlam villagers': 'deed negative' });
  assert.deepEqual(sides(deeds, 'Changed: Burned the mill | Among: Black Fang bandits | Seen as: condemned | Why: it was theirs'), { 'Black Fang bandits': 'deed negative', 'Arlam villagers': 'deed negative' });
  assert.deepEqual(sides(deeds, 'Changed: Burned the mill | Seen as: condemned | Why: a child died in it'), { 'Black Fang bandits': 'deed negative', 'Arlam villagers': 'deed negative' });
  assert.deepEqual(sides(deeds[0], 'Changed: Burned the mill | Seen as: no longer admired | Why: a child died in it'), { 'Black Fang bandits': 'deed neutral' });
  // The story is asked for it that way: one line for each side.
  assert.match(famePrompt(view([deeds])), /Seen as is the side most of that group takes: people condemn cruelty and what harms them/);
  // One group on both sides in one reply is divided, whichever line comes first; in a later reply only Changed changes a view.
  const praise = told('Deed: Burned the mill', 'Arlam villagers, Black Fang bandits', 'admired'), blame = told('Deed: Burned the mill', 'Arlam villagers, Royal Knights', 'condemned');
  assert.deepEqual(sides([praise, blame]), { 'Arlam villagers': 'deed mixed', 'Black Fang bandits': 'deed positive', 'Royal Knights': 'deed negative' });
  assert.deepEqual(sides([blame, praise]), { 'Arlam villagers': 'deed mixed', 'Royal Knights': 'deed negative', 'Black Fang bandits': 'deed positive' });
  assert.deepEqual(sides(blame, praise), { 'Arlam villagers': 'deed negative', 'Royal Knights': 'deed negative', 'Black Fang bandits': 'deed positive' });
  // What bandits admire is no fame. Different groups of ordinary people on different sides are told of on both.
  assert.deepEqual(lines([deeds]), [['Distrusted', 'deeds']]);
  assert.deepEqual(lines([deeds.map(line => line.replace('Black Fang bandits', 'Costuul townsfolk'))]), [['Distrusted', 'deeds', 'good Respected', 'good deeds']]);
});
