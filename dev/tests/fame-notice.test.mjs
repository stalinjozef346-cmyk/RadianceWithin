// What a reply did for the better to what people know of you, and the green notice under it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { admirersOf } from '../extension/ui/infamy.js';
import { renderFameNotice } from '../extension/ui/fame-notice.js';
import { renderInfamyNotice } from '../extension/ui/infamy-notice.js';
import { fameReplyEntries, famePrompt, namesIn, parseFameReply, projectFame } from '../extension/ui/reputation-tracking.js';

const reply = (...lines) => `She turns.\n<!--<Fame_Update>\n${lines.join('\n')}\n</Fame_Update>-->`;
const entries = replies => replies.flatMap((lines, index) => { const mes = reply(...[lines].flat()); return fameReplyEntries({ mes, send_date: `2026-03-01T09:${String(index).padStart(2, '0')}:00Z` }, parseFameReply(mes), index); });
const view = (replies, options = {}) => projectFame({ audiences: [], records: [] }, entries(replies), { filled: true, playerNames: ['Subaru'], ...options });
const lines = (replies, options) => view(replies, options).turns.map(turn => turn.lines.map(({ kind, good, title }) => `${good ? 'good ' : ''}${title ?? kind}`));
const texts = (replies, options) => view(replies, options).turns.map(turn => [...renderFameNotice(turn).matchAll(/<p[^>]*>([^]*?)<\/p>/g)].map(match => match[1].replace(/<[^>]*>/g, '')));
const seen = (group = 'Arlam villagers', as = 'admired') => ` | Among: ${group} | Seen as: ${as}`;
const deed = (what, group) => `Deed: ${what}${seen(group)} | Weight: major | Source: Petra`;
const rumors = (count, group) => Array.from({ length: count }, (_, n) => `Rumor: Tale no. ${n}${seen(group)} | Source: a drunk`);
const HOME = { placeAt: () => 'Village square, Arlam Village' };

test('admired deeds are told with the title they bring, from Respected on', () => {
  assert.deepEqual(lines([`Deed: Swept a yard${seen()} | Weight: minor | Source: a boy`, deed('Saved the children'), deed('Healed the wounded'), deed('Killed the beast')]),
    [['good deeds'], ['good Respected', 'good deeds'], ['good Celebrated', 'good deeds'], ['good Renowned', 'good deeds']]);
  const said = texts([deed('Saved the children'), [deed('Healed the wounded'), deed('Killed the beast')]]);
  assert.equal(said[0][0], 'Due to your recent goodwill, the Arlam villagers recognize you as Respected. Resume your actions, and people will look up to you even more.');
  assert.equal(said[1][0], 'Due to your recent goodwill, the Arlam villagers recognize you as Renowned. There is hardly anybody left who does not look up to you.');
  assert.deepEqual(lines([[deed('Saved the children')]], { filled: false }), []);
});
test('a deed nobody is said to admire or condemn brings neither fame nor a notice', () => {
  const plain = 'Deed: Robbed the granary | Among: Arlam villagers | Weight: major | Source: the miller', known = view([plain]);
  assert.deepEqual([known.records[0].impact, known.turns], ['neutral', []]);
  // Once the story says how it is seen, it counts.
  assert.deepEqual(lines([plain, 'Changed: Robbed the granary | Seen as: condemned | Why: the elder spoke of it']), [['Distrusted', 'deeds']]);
});
test('one pane for each side when a reply did both, each with its own lines', () => {
  const turn = view([[deed('Saved the children'), 'Deed: Burned the mill | Among: Royal Knights | Seen as: condemned | Weight: major | Source: the miller']]).turns[0], green = renderFameNotice(turn), red = renderInfamyNotice(turn);
  assert.match(green, /^<div class="radiance-fame-notice">[^]*Respected/); assert.doesNotMatch(green, /Distrusted|children/);
  assert.match(red, /^<div class="radiance-infamy-notice">[^]*Distrusted/); assert.doesNotMatch(red, /Respected|mill/);
  assert.equal((green.match(/data-nav="reputation"/g) ?? []).length, 1);
  assert.equal(renderFameNotice(null), '');
  assert.equal(renderFameNotice({ key: 'k', lines: [{ kind: 'deeds', say: 0, group: 'x' }] }), '');
});
test('smiles, admirers, children and tea need the people of a place, where the story is', () => {
  const people = rumors(5), at = options => texts(people, options).flat();
  assert.deepEqual(at({ ...HOME, admirers: 'girls' }), ['There is pleasant news surrounding you.', 'The Arlam villagers offer you smiles and waves.', 'Girls shyly avert their gaze from you.', 'Children run ahead of you, laughing in joy.', 'There is pleasant news surrounding you.']);
  assert.deepEqual(at({ ...HOME, admirers: 'men' })[2], 'Men offer you winks and adore you.');
  assert.deepEqual(at(HOME)[2], 'Children run ahead of you, laughing in joy.');
  assert.deepEqual([...new Set(at({ placeAt: () => 'Capital', admirers: 'girls' }))], ['There is pleasant news surrounding you.', 'There is pleasant news surrounding you among the Arlam villagers.']);
  const tie = n => `Known as: Squire ${n} | Type: connection | Organization: Royal Knights${seen()}`;
  assert.deepEqual(texts([tie(1), tie(2), tie(3)], HOME).flat(), ['The Arlam villagers recognize you as an associate of the Royal Knights and exchange good words about you with one another.', 'The Arlam villagers invite you for tea.', 'The Arlam villagers recognize you as an associate of the Royal Knights and exchange good words about you with one another.']);
});
test('public ties: admired, only known, known to the world, or dividing people', () => {
  const tie = (as, group = 'Arlam villagers') => `Known as: Squire | Type: connection | Organization: House Astrea${seen(group, as)}`;
  assert.deepEqual(texts([tie('neutral')], HOME), [['The Arlam villagers recognize you as an associate of House Astrea.']]);
  // The world knows of it once it knows you: before that, the public is the people around.
  assert.deepEqual(texts([tie('neutral', 'The public')]), [['The people who were there recognize you as an associate of House Astrea.']]);
  assert.deepEqual(texts([`Deed: Slew the dragon${seen('Arlam villagers', 'admired')} | Weight: legendary | Source: Petra`, tie('neutral', 'The public')]).at(-1), ['The world knows you work for House Astrea.']);
  assert.deepEqual(lines([tie('divisive')]), []);
  assert.deepEqual(lines([tie('condemned')]), [['tie']]);
  assert.deepEqual(lines([`Known as: Butler | Type: occupation${seen('Arlam villagers', 'neutral')}`]), []);
});
test('a bounty is green when criminals or enemies posted it, red when the law did, and never told of', () => {
  const bounty = more => `Bounty: Dead or alive | Among: Arlam villagers | Amount: 5 gold${more}`;
  for (const more of [' | Issuer: the Black Fang | Side: criminals and enemies', ' | Issuer: Elsa | Side: enemies', ' | Side: criminals', ' | Issuer: the bandits of the pass']) assert.deepEqual(lines([bounty(more)]), [['good bounty']], more);
  for (const more of [' | Issuer: the Watch | Side: lawful', ' | Issuer: the thief-takers\' guild | Side: lawful', ' | Issuer: the elder', '']) assert.deepEqual(lines([bounty(more)]), [['bounty']], more);
  assert.deepEqual(texts([bounty(' | Issuer: Elsa | Side: enemies')]), [['You can feel hostile stares from the shadows.']]);
  assert.equal(view([bounty(' | Issuer: Elsa, Side: enemies')]).records[0].bounty.side, 'enemies');
});
test('the side of a bounty in the words models use, and issuers that only hunt criminals', () => {
  const of = more => lines([`Bounty: Dead or alive${seen()} | Amount: 5 gold | ${more}`])[0][0];
  for (const more of ['Side: bandits', 'Side: the Black Fang bandits', 'Side: underworld', 'Side: a rival gang', 'Side: cultists', 'Side: hostile', 'Side: not lawful', 'Side: criminals, not the law', 'Issuer: the Black Fang (criminals)', 'Issuer: the Thieves’ Guild', 'Side: unknown | Issuer: Pirates of the Red Sail']) assert.equal(of(more), 'good bounty', more);
  for (const more of ['Side: law', 'Side: Lawful (the Watch)', 'Side: lawful, not criminals', 'Side: lawful (against criminals)', 'Side: the Watch, against the bandits', 'Side: private', 'Issuer: Thieves’ Bane Guild', 'Issuer: Bounty Hunters’ Guild', 'Issuer: Gangway Inn', 'Issuer: Watch captain', 'Issuer: Crime Investigation Office', 'Issuer: Royal Knights, to stop the bandits', 'Issuer: Demon Slayer Corps']) assert.equal(of(more), 'bounty', more);
});
test('the Watch and the bandits can post the same words: two bounties, two notices', () => {
  const bounty = (sum, more) => `Bounty: Wanted: Subaru${seen()} | Amount: ${sum} gold | ${more}`, both = [bounty(50, 'Issuer: the Watch | Side: lawful'), bounty(500, 'Issuer: the Black Fang | Side: criminals')];
  assert.deepEqual(lines(both), [['bounty'], ['good bounty']]);
  assert.deepEqual(view([...both, both[1]]).records.map(record => [record.bounty.amount, record.bounty.side]), [[50, 'lawful'], [500, 'enemies']]);
});
test('a reason behind how a deed is seen does not turn it into a divided opinion', () => {
  const of = as => lines([`Deed: Opened the gate${seen('Arlam villagers', as)} | Weight: major | Source: Petra`])[0]?.[0] ?? '';
  for (const as of ['admired (he saved them from danger)', 'admired for facing the threat', 'Admired — he stood up to a notorious bandit', 'greatly respected (killed the criminals they feared)']) assert.equal(of(as), 'good Respected', as);
  for (const as of ['condemned (he robbed the good elder)', 'condemned for betraying their trust', 'feared; he struck a respected man']) assert.equal(of(as), 'Distrusted', as);
  for (const as of ['admired (some fear him)', 'respected but feared', 'condemned (but admired by the young)', 'divisive (admired by servants, feared by guards)', 'admired by the villagers, feared by the guards']) assert.equal(of(as), '', as);
});
test('other plain words for admired and condemned count as those', () => {
  const of = as => lines([`Deed: Opened the gate${seen('Arlam villagers', as)} | Weight: major | Source: Petra`])[0]?.[0] ?? '';
  for (const as of ['loved', 'adored', 'revered', 'appreciated', 'thankful', 'cheered', 'worshipped', 'favorable']) assert.equal(of(as), 'good Respected', as);
  for (const as of ['reviled', 'loathed', 'angry', 'furious', 'disgusted', 'resented', 'disapproving', 'a monster', 'unpopular']) assert.equal(of(as), 'Distrusted', as);
  assert.equal(of('loved and reviled'), '');
});
test('a price on somebody else, or one person who heard, is no news of you', () => {
  assert.deepEqual(namesIn('She nods.\n<!--\n<Bonds_Update>\nEmilia.Known: Affection 20, Standing 10 (a friend)\nElsa Granhiert.Standing: -3 (you got away)\n</Bonds_Update>\n-->'), ['Emilia', 'Elsa Granhiert']);
  const people = ['Emilia', 'Elsa Granhiert'];
  for (const line of ['Bounty: Wanted: Emilia', 'Bounty: Elsa Granhiert', 'Bounty: Bounty on Elsa Granhiert']) assert.deepEqual(lines([`${line}${seen()} | Amount: 40 gold | Issuer: the Watch | Side: lawful`], { people }), [], line);
  assert.deepEqual(lines([`Bounty: Kidnapping of Emilia${seen()} | Amount: 40 gold | Issuer: the Watch | Side: lawful`], { people }), [['bounty']]);
  assert.deepEqual(lines([deed('Saved the children', 'Emilia')], { people }), []);
});
test('who admires you: the Settings page, then the persona, otherwise nobody is named', () => {
  for (const [pronouns, persona, who] of [['he', '', 'girls'], ['she', '', 'men'], ['they', 'Gender: Male', ''], ['', 'Name: Gam\nGender: Male\nAge: 19', 'girls'], ['', 'Sex: Female', 'men'], ['', '[Gender = "female"]', 'men'], ['', 'Pronouns: she/her', 'men'], ['', 'A tall man with grey eyes.', 'girls'], ['', 'A young woman from Lugunica.', 'men'], ['', 'He met a man and a woman.', ''], ['', 'An adventurer.', ''], ['', undefined, ''],
    ['', 'Gender: Female\nAge: 16', ''], ['she', 'She is 17 years old.', ''], ['she', 'A sixteen-year-old mage.', ''], ['she', 'Age: 24', 'men'], ['she', 'A teenage girl.', '']]) assert.equal(admirersOf(pronouns, persona), who, `${pronouns} | ${persona}`);
});
test('no men’s line for a girl under 18, however the persona says her age, and none by the gender of somebody else', () => {
  for (const age of ['Lily, 17, female.', 'Lily (15)', 'Lily | Female | 16 | mage', 'Lily is 15.', '17 y.o.', '17yo', 'Age is 16', 'Age: about 16', 'Freshly turned 17', 'She looks 16 but is 300 years old.', 'Apparent age: 14, true age: 400', 'A high school student', 'a twelve year old', 'preteen', 'Alter: 16', '年齢：１６', '16歳', '16 лет', '"age": "16"']) assert.equal(admirersOf('she', age), '', age);
  for (const age of ['Age: 24', 'Age("19") Body("165cm")', 'Age: 25. Lost her parents at the age of 9.', '**Age:** 21\n1. calm 2. kind', '120 years old, 5 feet tall', 'Age: 1,200 years', 'Age: unknown', 'A 26-year-old baker, 5\'7"']) assert.equal(admirersOf('she', age), 'men', age);
  for (const [persona, who] of [['Gender: F\nAge: 22', 'men'], ['Gender: M', 'girls'], ['{"name":"Rei","age":22,"gender":"female"}', 'men'], ['Gender: Trans woman', 'men'], ['Sex: male, gender: female', 'men'], ['Gender: Female (disguised as a man)', 'men'],
    ['Gender: Non-binary\nBorn female', ''], ['Pronouns: they/them. Dresses like a man.', ''], ['Gender: Genderfluid, male body', ''], ['A nonbinary mage, raised as a girl.', ''], ['He is a wandering knight. His sister is a kind girl.', ''], ['He is an adventurer who once saved a woman.', ''], ['She is a knight, trained by an old man.', '']]) assert.equal(admirersOf('', persona), who, persona);
});
test('who is behind a bounty is asked for only while a notice needs it', () => {
  const known = view([deed('Saved the children')]);
  assert.match(famePrompt(known, { notices: true }), /Bounty: [^\n]*\| Side: lawful, or criminals and enemies/);
  assert.doesNotMatch(famePrompt(known), /Bounty: [^\n]*Side:/);
});
