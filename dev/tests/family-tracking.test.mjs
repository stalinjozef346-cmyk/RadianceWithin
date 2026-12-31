// The Family Tree in the story: reading reports from replies, the projection
// over the stored families, what the AI receives, own edits next to story
// reports, the switches, and the ties to the other systems.
import test from 'node:test';
import assert from 'node:assert/strict';
import { familyPrompt, familyReplyEntries, parseFamilyReply, projectFamily, roleOf, tiesOf } from '../extension/ui/family-tracking.js';
import { FAMILY_LIMITS, createFamilyBot, kinOffset, kinStep, normalizeFamilyBots, relationshipToUser } from '../extension/ui/family-model.js';
import { compareNames, isHouseName, nameParts } from '../extension/ui/family-names.js';
import { renderFamilyDiagram } from '../extension/ui/family-diagram.js';
import { handleFamilyAction, invalidateFamilyTransientState, renderFamilyTree } from '../extension/ui/family-tree.js';
import { attachFamily, personaNames, withFamily } from '../extension/native-family.js';
import { attachRivals } from '../extension/native-rivals.js';
import { rivalPlayerPartners } from '../extension/ui/rival-model.js';
import { freshChatState, normalizeState } from '../extension/ui/workspace-state.js';
import { reservedBlockTag, withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { carried } from '../extension/preferences.js';

const block = lines => `The story goes on.\n\n<!--\n<Family_Update>\n${[].concat(lines).join('\n')}\n</Family_Update>\n-->`;
const entries = (lines, index = 1, date = `2026-12-0${index % 9 + 1}T10:00:00.000Z`) => { const mes = block(lines); return JSON.parse(JSON.stringify(familyReplyEntries({ send_date: date, mes }, parseFamilyReply(mes), index))); };
const feed = (...replies) => replies.flatMap((lines, n) => entries(lines, n * 2 + 1));
const project = (replies, { stored = [], active = '', absorbed = [], user = 'Natsuki Subaru', aliases = [] } = {}) => { const view = projectFamily(stored, active, replies, { absorbed, user, aliases, timeAt: index => `Day ${index}` }); normalizeFamilyBots(view.bots, { strict: true }); return view; };
// One list of lines per reply; replies sit at messages 2, 4, 6…
const story = (...replies) => project(feed(...replies));
const as = (user, ...replies) => project(feed(...replies), { user });
const who = (view, name) => view.active.members.find(item => item.name === name);
const names = view => view.active.members.slice(1).map(item => item.name);
const tie = (view, name) => { const member = who(view, name); return member && relationshipToUser(view.active, member.id); };
const links = view => view.active.relations.map(item => { const name = id => view.active.members.find(member => member.id === id).name; return `${name(item.from)} ${item.fromLabel} > ${name(item.to)} ${item.toLabel}`; });

test('The first relatives the story names make a family around you, with who is who to whom', () => {
  const view = story(['Family: Naoko Natsuki | Mother of Subaru | Kind: lore', 'Family: Kenichi Natsuki | Father of Subaru, husband of Naoko Natsuki | Kind: lore']);
  assert.deepEqual([view.active.name, names(view), who(view, 'Naoko Natsuki').kind], ['Your family', ['Naoko Natsuki', 'Kenichi Natsuki'], 'existing']);
  assert.deepEqual(links(view), ['Naoko Natsuki Mother > You Child', 'Kenichi Natsuki Father > You Child', 'Kenichi Natsuki Husband > Naoko Natsuki Wife']);
  assert.equal(view.lastUpdate, 2);
  // Said again, in full or by first name, changes nothing.
  const again = story(['Family: Naoko Natsuki | Mother of Subaru | Kind: lore'], ['Family: Naoko | Mother of Subaru', "Family: Naoko | Subaru's mother"]);
  assert.deepEqual([names(again), again.active.relations.length, again.lastUpdate], [['Naoko Natsuki'], 1, 2]);
  // Whoever is named first in the block may belong to someone named later.
  assert.equal(tie(story(['Family: Ram | Twin sister of Rem | Kind: lore', 'Family: Rem | Fiancée of Subaru | Kind: lore']), 'Ram'), 'Sister-in-law');
  // From your side, and the names your persona goes by.
  assert.deepEqual(links(story(['Family: Subaru | Son of Naoko and Kenichi'])), ['Naoko Parent > You Son', 'Kenichi Parent > You Son']);
  assert.equal(tie(story(['Family: Naoko | Mother of Natsuki Subaru']), 'Naoko'), 'Mother');
});

test('Ties are read however they are worded, and nothing that is no family counts', () => {
  const read = said => tiesOf(said).map(item => [item.label, ...item.to].join(' | '));
  assert.deepEqual(read('Mother of Subaru, wife of Kenichi'), ['Mother | Subaru', 'Wife | Kenichi']);
  assert.deepEqual(read('Daughter of Subaru and Emilia'), ['Daughter | Subaru | Emilia']);
  assert.deepEqual(read('Subaru’s older half-sister'), ['Older half-sister | Subaru']);
  assert.deepEqual(read('married to Subaru'), ['Spouse | Subaru']);
  assert.deepEqual(read('engaged to Subaru'), ['Betrothed | Subaru']);
  assert.deepEqual(read('ex-wife of Subaru'), ['Divorced wife | Subaru']);
  for (const said of ['Friend of Subaru', 'Maid of the mansion', 'Knight of Emilia', 'Childhood friend', 'Big sister figure to Subaru', 'Master of Rem', 'Partner in crime of Subaru']) assert.deepEqual(read(said), [], said);
  assert.deepEqual(['step-brother', 'grand daughter', 'great aunt', 'mother in law', 'foster son', 'godfather', 'twin', 'adoptive mother'].map(said => roleOf(said)).map(role => `${role.type}: ${role.label}`),
    ['sibling: Stepbrother', 'kin: Granddaughter', 'kin: Great-aunt', 'kin: Mother-in-law', 'guardian: Foster son', 'guardian: Godfather', 'sibling: Twin', 'parent: Adoptive mother']);
  const none = story(['Family: Rem | Friend of Subaru', 'Family: Otto', 'Family: Garfiel | Brother of Frederica', 'Family: Name | Mother of Subaru | Kind: lore, story or pet']);
  assert.deepEqual([names(none), none.skipped.map(item => [item.what, item.name])], [[], [['outside', 'Garfiel']]]);
  // The words the model writes when there is nothing.
  for (const line of ['Family: none', 'None', 'No changes', 'Family: nothing new', 'N/A']) assert.deepEqual([names(story([line])), story([line]).dropped, story([line]).seen], [[], 0, true], line);
  // What the instructions show as a template adds nobody.
  const template = familyPrompt(story(['Family: Naoko | Mother of Subaru']), { user: 'Subaru' }).match(/<Family_Update>\n([\s\S]*?)<\/Family_Update>/)[1].trim().split('\n');
  assert.equal(template.length, 4);
  assert.deepEqual(names(story(template)), []);
});

test('Loose shapes are still read: other verbs, brackets, bold, lines below, and no verb at all', () => {
  assert.deepEqual(names(story(["Subaru's family:", '- **Naoko.Family:** Mother of Subaru', '- **Kenichi** | Father of Subaru', 'Mako: Cousin of Subaru'])), ['Naoko', 'Kenichi', 'Mako']);
  const lia = who(story(['Family: Lia (Subaru’s younger half-sister) | Kind: story', 'Age: 9', 'Personality: shy, curious']), 'Lia');
  assert.deepEqual([lia.kind, lia.profile], ['custom', { age: '9', personality: 'shy, curious' }]);
  assert.equal(tie(story(['New member：Naoko｜mother of Subaru｜Kind：lore']), 'Naoko'), 'Mother');
  assert.equal(tie(story(['Family: Naoko, mother of Subaru']), 'Naoko'), 'Mother');
});

test('A birth, a birthday and a lasting change grow someone made in the story; a card keeps its own profile', () => {
  const view = story(['Family: Emilia | Wife of Subaru | Kind: lore | Age: 114'], ['Born: Lina | Daughter of Subaru and Emilia | Kind: story | Appearance: silver hair | Why: born at dawn in the mansion'], ['Changed: Lina | Age: 6 years | Height: 114 cm | Why: her sixth birthday'], ['Changed: Emilia | Age: 115 | Why: birthday', 'Changed: Lina | Clothing: a red dress'], ['Changed: Lina | Age: 6 years old']);
  const lina = who(view, 'Lina');
  assert.deepEqual([who(view, 'Emilia').profile, lina.kind, lina.profile], [{}, 'custom', { hair: 'Silver', age: '6 years', height: '114 cm', clothing: 'a red dress' }]);
  assert.deepEqual(view.active.history.map(item => [item.type, item.storyDate, item.summary]), [['milestone', 'Day 3', 'Born at dawn in the mansion'], ['age', 'Day 5', 'Her sixth birthday']]);
  assert.deepEqual(view.active.history[1].changes, [{ fieldId: 'age', before: 'Newborn', after: '6 years' }, { fieldId: 'height', before: '', after: '114 cm' }]);
  // Said again with nothing new, no second milestone; a new outfit alone is no milestone either.
  assert.equal(view.active.history.length, 2);
  const redressed = story(['Family: Lina | Daughter of Subaru | Kind: story | Clothing: a red dress'], ['Changed: Lina | Clothing: a blue dress']);
  assert.equal(who(redressed, 'Lina').profile.clothing, 'a red dress');
});

test('An unnamed relative gets their name later, and stays the same person', () => {
  const view = story(["Family: Subaru's mother | Mother of Subaru | Kind: story"], ['Changed: Subaru’s mother | Name: Naoko | Why: her letter was signed']);
  assert.deepEqual([names(view), tie(view, 'Naoko')], [['Naoko'], 'Mother']);
  // Named straight away in a later report.
  assert.deepEqual(names(story(["Family: Subaru's mother"], ['Family: Naoko | Mother of Subaru | Kind: lore'])), ['Naoko']);
  assert.deepEqual(names(story(['Family: Naoko | Mother of Subaru'], ["Died: Subaru's mother | Why: an illness"])), ['Naoko']);
  assert.equal(who(story(['Family: Naoko | Mother of Subaru'], ["Died: Subaru's mother | Why: an illness"]), 'Naoko').deceasedNote, 'an illness');
});

test('Pets of any kind, further relatives, in-laws and guardians find their place', () => {
  const view = story(['Pet: Mochi | Cat of Subaru | Age: 3 years', 'Family: Patrasche | Ground dragon of Subaru | Kind: pet', 'Family: Fenn | Pet of Naoko', 'Family: Naoko | Mother of Subaru'],
    ['Family: Hana | Grandmother of Subaru | Kind: story', 'Family: Mako | Older cousin of Subaru', 'Family: Theo | Son of Mako', 'Family: Roswaal | Guardian of Subaru', 'Family: Vera | Mother-in-law of Subaru', 'Family: Kai | Nephew of Subaru']);
  assert.deepEqual([who(view, 'Mochi').profile, who(view, 'Patrasche').profile, tie(view, 'Fenn')], [{ age: '3 years', species: 'Cat' }, { species: 'Ground dragon' }, 'Naoko’s pet']);
  assert.deepEqual(['Hana', 'Mako', 'Theo', 'Roswaal', 'Vera', 'Kai'].map(name => tie(view, name)), ['Grandmother', 'Older cousin', 'Son of Mako', 'Guardian', 'Mother-in-law', 'Nephew']);
  assert.deepEqual(['Grandmother', 'Great-grandfather', 'Uncle', 'Cousin', 'Niece', 'Grandson', 'Mother-in-law', 'Brother-in-law'].map(kinStep), [-2, -3, -1, 0, 1, 2, -1, 0]);
  assert.deepEqual([kinOffset({ fromLabel: 'Grandmother', toLabel: 'Grandchild' }), kinOffset({ fromLabel: 'Relative', toLabel: 'Uncle' })], [2, -1]);
  // The tree draws each of them at their own height.
  const html = renderFamilyDiagram(view.active), height = name => Number(new RegExp(`translate\\([\\d.]+ ([\\d.]+)\\)" role="button" tabindex="0" aria-pressed="false" aria-label="${name}[."]`).exec(html)[1]);
  assert.ok(height('Hana') < height('Naoko') && height('Naoko') < height('Mako') && height('Mako') < height('Theo'));
  assert.equal(height('Naoko'), height('Vera')); assert.equal(height('Theo'), height('Kai'));
  assert.match(html, /Other relatives/);
  // Once the people between are known, the longer way round is not added on top.
  const known = story(['Family: Naoko | Mother of Subaru', 'Family: Hana | Mother of Naoko'], ['Family: Hana | Grandmother of Subaru']);
  assert.deepEqual([known.active.relations.length, tie(known, 'Hana')], [2, 'Grandmother']);
});

test('An engagement becomes a marriage, a marriage can end, and only what the story wrote is taken back by it', () => {
  const wed = story(['Family: Rem | Fiancée of Subaru | Kind: lore'], ['Family: Rem | Wife of Subaru']);
  assert.deepEqual(links(wed), ['Rem Wife > You Spouse']);
  assert.deepEqual([...rivalPlayerPartners({ 'familyTree.bots': wed.bots })], ['rem']);
  const over = story(['Family: Rem | Wife of Subaru | Kind: lore'], ['Ended: Rem | Wife of Subaru | Why: they parted']);
  assert.deepEqual(links(over), ['Rem Divorced wife > You Divorced spouse']);
  assert.deepEqual([...rivalPlayerPartners({ 'familyTree.bots': over.bots })], []);
  assert.equal(tie(story(['Family: Rem | Wife of Subaru'], ['Ended: Rem'], ['Family: Rem | Wife of Subaru']), 'Rem'), 'Wife');
  // Blood does not end, and a plainer word never replaces a fuller one.
  assert.deepEqual(links(story(['Family: Naoko | Adoptive mother of Subaru'], ['Ended: Naoko | Why: they quarrelled'], ['Family: Naoko | Mother of Subaru'])), ['Naoko Adoptive mother > You Adopted child']);
  // Two different ties for one pair are a mistake: the first stays.
  const both = story(['Family: Lia | Sister of Subaru'], ['Family: Lia | Wife of Subaru']);
  assert.deepEqual([tie(both, 'Lia'), both.skipped.at(-1).what], ['Sister', 'conflict']);
  // It turned out otherwise.
  assert.deepEqual(names(story(['Family: Lia | Sister of Subaru', 'Family: Naoko | Mother of Subaru'], ['Removed: Lia | Why: she had lied'])), ['Naoko']);
  const mine = createFamilyBot('Mine', 'mine');
  mine.members.push({ id: 'lia', name: 'Lia', kind: 'custom', sourceRef: '', portrait: '', profile: { age: '9' } });
  mine.relations.push({ id: 'r', from: 'lia', to: 'self', type: 'sibling', fromLabel: 'Sister', toLabel: 'Brother' });
  assert.deepEqual(names(project(feed(['Removed: Lia']), { stored: [mine], active: 'mine' })), ['Lia']);
});

test('A death is remembered with its day and cause, and can prove wrong', () => {
  const view = story(['Family: Kenichi | Father of Subaru', 'Family: Hana | Late grandmother of Subaru'], ['Died: Kenichi | Why: an illness']);
  assert.deepEqual([who(view, 'Kenichi').deceased, who(view, 'Kenichi').deceasedAt, who(view, 'Kenichi').deceasedNote, who(view, 'Hana').deceased, tie(view, 'Hana')], [true, 'Day 3', 'an illness', true, 'Grandmother']);
  assert.match(renderFamilyDiagram(view.active), /Kenichi\. Father\. Deceased[\s\S]*>Deceased<\/text>/);
  assert.equal(who(story(['Family: Kenichi | Father of Subaru'], ['Died: Kenichi'], ['Alive: Kenichi | Why: he came back']), 'Kenichi').deceased, undefined);
  assert.deepEqual(names(story(['Died: Subaru'], ['Died: Nobody Known'])), []);
});

test('Unclear names change nobody, and a full tree says so', () => {
  const view = story(['Family: Naoko Natsuki | Mother of Rem', 'Family: Rem | Wife of Subaru', 'Family: Kenichi Vale | Father of Rem', 'Family: Mako Vale | Brother of Rem'], ['Died: Vale'], ['Family: Vale | Uncle of Subaru']);
  assert.deepEqual([view.active.members.filter(item => item.deceased).length, names(view).includes('Vale'), view.skipped.map(item => item.what)], [0, false, ['unclear', 'unclear']]);
  const crowd = story(...Array.from({ length: 4 }, (_, n) => Array.from({ length: 12 }, (__, i) => `Family: Kid${String.fromCharCode(65 + n)}${String.fromCharCode(97 + i)} | Child of Subaru`)));
  assert.deepEqual([crowd.active.members.length, crowd.skipped.at(-1).what], [FAMILY_LIMITS.members, 'full']);
});

test('The reply receives the family, closest first, with details only for people of this story', () => {
  const view = story(['Family: Emilia | Wife of Subaru | Kind: lore', 'Family: Lina | Daughter of Subaru and Emilia | Kind: story | Age: 6 | Appearance: silver hair | Voice: quick', 'Family: Kenichi | Father of Subaru | Kind: lore', 'Pet: Mochi | Cat of Lina'], ['Died: Kenichi | Why: an illness']);
  const text = familyPrompt(view, { user: 'Subaru', near: ['Lina'] });
  assert.match(text, /- Emilia: wife of Subaru\.\n- Lina \(made in this story\): daughter of Subaru and Emilia\. Age: 6; Hair: Silver; Voice: quick\.\n- Kenichi: father of Subaru\. Dead \(Day 3; an illness\)\.\n- Mochi: pet of Lina\. Species: Cat\./);
  assert.match(text, /stays out until .+ learns it for certain\./);
  assert.match(text, /before the final <Blocks> envelope/);
  assert.ok(text.length < 3000, String(text.length));
  // Someone who is not in the recent scene goes along by name, tie and age alone.
  assert.match(familyPrompt(view, { user: 'Subaru' }), /daughter of Subaru and Emilia\. Age: 6\.\n/);
  const quiet = familyPrompt(view, { user: 'Subaru', tracking: false });
  assert.match(quiet, /Emilia: wife of Subaru/); assert.doesNotMatch(quiet, /Family_Update/);
  // Nobody yet: asked once for who is already known, then only when something happens.
  assert.match(familyPrompt(project([]), { user: 'Subaru' }), /In this reply only[\s\S]*"Family: none"/);
  assert.match(familyPrompt(story(['Family: none']), { user: 'Subaru' }), /most replies change nothing/);
  assert.equal(familyPrompt(project([]), { user: 'Subaru', tracking: false }), '');
  // A large family stays within its room, and nobody is left out.
  const long = 'x'.repeat(390), many = story(...Array.from({ length: 3 }, (_, n) => Array.from({ length: 10 }, (__, i) => `Family: Kid${String.fromCharCode(65 + n)}${String.fromCharCode(97 + i)} | Child of Subaru | Kind: story | Age: 6 | Appearance: ${long} | Personality: ${long} | Background: ${long}`)));
  const big = familyPrompt(many, { user: 'Subaru', near: ['KidCj'] });
  assert.ok(big.length < 8000, String(big.length));
  for (const name of names(many)) assert.ok(big.includes(name), name);
});

// ---------------------------------------------------- relatives with alike names --
test('Names: titles, juniors, and a shared family name tell people apart', () => {
  const how = (said, known) => { const { how, weak, marked } = compareNames(said, known); return `${how}${weak ? ' weak' : ''}${marked ? ' marked' : ''}`; };
  assert.deepEqual([how('Naoko', 'Naoko Natsuki'), how('Mrs. Naoko Natsuki', 'Naoko Natsuki'), how('Naoko-san', 'Naoko'), how('Émilia', 'Emilia')], ['shorter', 'same', 'same', 'same']);
  assert.deepEqual([how('Lord Stark', 'Lady Stark'), how('Mr. Sato', 'Mrs. Sato'), how('Old Tom', 'Young Tom'), how('Robb Stark', 'Arya Stark')], ['', '', '', '']);
  assert.deepEqual([how('Lord Stark', 'Robb Stark'), how('Robert Jr.', 'Robert'), how('Robert', 'Robert the Younger'), how('Robert Sr.', 'Robert'), how('Edward IV', 'Edward III')], ['shorter weak', 'longer marked', 'shorter marked', 'same', '']);
  assert.deepEqual([nameParts('Lady').core, nameParts('The Lord of the Rings').core.length > 0, isHouseName('stark', ['Robb Stark', 'Arya Stark']), isHouseName('stark', ['Robb Stark', 'Lord Stark'])], [['lady'], true, true, false]);
});

test('Relatives who share your family name are not you, and couples are two people', () => {
  const stark = as('Arya Stark', ['Family: Lord Stark | Father of Arya', 'Family: Lady Stark | Mother of Arya, wife of Lord Stark', 'Family: Robb Stark | Son of Lord Stark'], ['Died: Lord Stark | Why: beheaded']);
  assert.deepEqual([names(stark), tie(stark, 'Lord Stark'), tie(stark, 'Lady Stark'), who(stark, 'Lord Stark').deceased, who(stark, 'Robb Stark').deceased], [['Lord Stark', 'Lady Stark', 'Robb Stark'], 'Father', 'Mother', true, undefined]);
  assert.deepEqual(names(story(['Family: Mrs. Natsuki | Mother of Subaru', 'Family: Mr. Natsuki | Father of Subaru, husband of Mrs. Natsuki'])), ['Mrs. Natsuki', 'Mr. Natsuki']);
  const rose = as('Rose', ['Family: Lily Rose | Sister of Rose', 'Family: Theo | Son of Lily Rose']);
  assert.deepEqual(links(rose), ['Lily Rose Sister > You Sibling', 'Lily Rose Mother > Theo Son']);
  assert.deepEqual(names(as('Kim', ['Family: Kim Soo-ah | Sister of Kim', 'Family: Kim Min-ji | Mother of Kim and Kim Soo-ah'])), ['Kim Soo-ah', 'Kim Min-ji']);
  // A fuller form of your own name is still you.
  assert.deepEqual(links(as('Subaru', ['Family: Natsuki Subaru | Son of Naoko', 'Family: Rem | Wife of Natsuki Subaru'])), ['Naoko Parent > You Son', 'Rem Wife > You Husband']);
  assert.deepEqual(names(story(['Family: Mr. Sato | Father-in-law of Subaru', 'Family: Mrs. Sato | Mother-in-law of Subaru', 'Family: Old Tom | Grandfather of Subaru', 'Family: Young Tom | Brother of Subaru'])), ['Mr. Sato', 'Mrs. Sato', 'Old Tom', 'Young Tom']);
});

test('A new relative with a similar name does not overwrite an old one, and a fuller name still finds its owner', () => {
  const first = ['Family: Robert | Father of Subaru', 'Family: Anna | Sister of Subaru'];
  const kin = story(first, ['Family: Robert Jr. | Son of Robert', 'Family: Anna Marie | Daughter of Anna']);
  assert.deepEqual([names(kin), tie(kin, 'Robert'), tie(kin, 'Anna')], [['Robert', 'Anna', 'Robert Jr.', 'Anna Marie'], 'Father', 'Sister']);
  assert.deepEqual(names(story(first, ['Family: Robert Jr. | Brother of Subaru', 'Family: Anna Marie | Daughter of Subaru'])), ['Robert', 'Anna', 'Robert Jr.', 'Anna Marie']);
  assert.deepEqual(names(story(first, ['Family: Anna Vale | Sister of Subaru', 'Changed: Robert | Name: Robert Vale'])), ['Robert Vale', 'Anna Vale']);
  // The same first name in another generation is another person.
  assert.deepEqual(names(story(['Family: Kenichi Vale | Father of Subaru'], ['Family: Kenichi | Son of Subaru'])), ['Kenichi Vale', 'Kenichi']);
  assert.deepEqual(names(story(['Family: Little Lina | Daughter of Subaru'], ['Family: Lina | Daughter of Subaru'])), ['Little Lina']);
});

test('Lines with other words in front, or remarks behind, give each person their own tie', () => {
  const view = story(['Family: Naoko | Mother of Subaru | Kind: lore', 'Married: Rem | Wife of Subaru', 'Father: Kenichi | Kind: lore', 'Wedding: Hugo | Brother of Naoko']);
  assert.deepEqual(['Naoko', 'Rem', 'Kenichi', 'Hugo'].map(name => tie(view, name)), ['Mother', 'Wife', 'Father', 'Uncle']);
  assert.deepEqual(links(story(['Married: Subaru and Rem'])), ['You Spouse > Rem Spouse']);
  // Under somebody's own line, a role is about them.
  assert.deepEqual(links(story(['Family: Lina | Daughter of Subaru | Kind: story', 'Mother: Emilia', 'Age: 6'])), ['You Parent > Lina Daughter', 'Emilia Mother > Lina Daughter']);
  const remarks = story(['Family: Naoko | Mother of Subaru (deceased) | Kind: lore', 'Family: Vera | Mother of Subaru (adoptive)', 'Family: Theo | Brother of Subaru by marriage', 'Family: Kenichi | Father of Subaru, Baker', 'Family: Lia | Sister of Subaru, Knight of Lugunica', 'Family: Mako | Cousin of Subaru by blood', 'Family: Tim | Son of Subaru | Kind: story, Age: 9', 'Family: Mia, Daughter of Subaru, Kind: story, Age: 38']);
  assert.deepEqual(['Naoko', 'Vera', 'Theo', 'Kenichi', 'Lia', 'Mako', 'Tim', 'Mia'].map(name => tie(remarks, name)), ['Mother', 'Adoptive mother', 'Brother-in-law', 'Father', 'Sister', 'Cousin', 'Son', 'Daughter']);
  assert.deepEqual([names(remarks).length, who(remarks, 'Naoko').deceased, who(remarks, 'Tim').profile.age, who(remarks, 'Mia').profile.age], [8, true, '9', '38']);
  const more = story(['Adopted: Lina | Daughter of Subaru | Kind: story', 'Family: Tim | Adopted by Subaru and Rem', 'Family: Rem | Wife of Subaru, daughter of Hugo', 'Family: Kenichi | Father of Subaru', 'Family: Naoko | Widow of Kenichi', 'Family: Name: Hana | Grandmother of Subaru'], ['Changed: Lina | Age: 5 -> 6 | Why: birthday'], ['Ended: Rem | Why: divorce']);
  assert.deepEqual(['Lina', 'Tim', 'Rem', 'Hana'].map(name => tie(more, name)), ['Adopted daughter', 'Adopted child', 'Divorced wife', 'Grandmother']);
  assert.deepEqual([who(more, 'Lina').profile.age, links(more).includes('Naoko Wife > Kenichi Husband')], ['6', true]);
});

test('Two people on one line are two people, and a role word can be a name', () => {
  const view = story(['Family: Rem | Wife of Subaru', 'Born: Lina and Theo | Twins of Subaru and Rem | Kind: story', 'Family: Naoko and Kenichi | Parents of Subaru | Kind: lore', 'Family: Eddard Stark, Lord of Winterfell | Uncle of Subaru']);
  assert.deepEqual(names(view), ['Rem', 'Lina', 'Theo', 'Naoko', 'Kenichi', 'Eddard Stark']);
  assert.deepEqual(['Lina', 'Theo', 'Naoko', 'Kenichi'].map(name => tie(view, name)), ['Child', 'Child', 'Parent', 'Parent']);
  const nana = story(['Family: Nana | Sister of Subaru', 'Family: Ward | Brother of Subaru', 'Family: Theo | Son of Nana']);
  assert.deepEqual([names(nana), links(nana).at(-1)], [['Nana', 'Ward', 'Theo'], 'Nana Mother > Theo Son']);
  assert.deepEqual(links(as('Nana', ['Family: Lia | Sister of Nana'])), ['Lia Sister > You Sibling']);
  // A word for both sexes says nothing about either.
  assert.ok(links(story(['Family: Kai | Nephew of Subaru'], ['Family: Theo | Son of Kai'])).includes('Kai Father > Theo Son'));
});

test('Someone unnamed is found by the exact place they have', () => {
  const view = story(["Family: Subaru's older sister", "Family: Subaru's stepmother"], ['Family: Lia | Younger sister of Subaru', 'Family: Naoko | Mother of Subaru'], ['Family: Mia | Older sister of Subaru', 'Family: Vera | Stepmother of Subaru']);
  assert.deepEqual(names(view).map(name => `${name}: ${tie(view, name)}`), ['Mia: Older sister', 'Vera: Stepmother', 'Lia: Younger sister', 'Naoko: Mother']);
  assert.equal(who(story(['Family: Vera | Stepmother of Subaru'], ["Died: Subaru's mother"]), 'Vera').deceased, undefined);
});

test('A persona with a new name keeps the family, and a relative may carry an old persona’s name', () => {
  const chat = [{ is_user: true, name: 'Natsuki Subaru', mes: 'Hi' }, { is_user: false, name: 'ReZero RPG', mes: 'Yes' }, { is_user: true, name: 'Barusu', mes: 'Hm' }, { is_user: true, name: 'Natsuki Subaru', mes: 'Hi' }];
  assert.deepEqual(personaNames(chat, 'Barusu'), ['Natsuki Subaru']);
  const replies = feed(['Family: Naoko | Mother of Subaru']);
  assert.deepEqual([names(project(replies, { user: 'Barusu' })), tie(project(replies, { user: 'Barusu', aliases: personaNames(chat, 'Barusu') }), 'Naoko')], [[], 'Mother']);
  const both = project(feed(['Family: Emilia | Wife of Subaru', 'Family: Lina | Daughter of Emilia']), { aliases: ['Emilia'] });
  assert.deepEqual(links(both), ['Emilia Wife > You Spouse', 'Emilia Mother > Lina Daughter']);
});

// ---------------------------------------------------------------- the chat --
function host(values, chat = [], attach = attachFamily) {
  const slot = [], events = new Map(), types = Object.fromEntries(['GENERATION_STARTED', 'GENERATION_ENDED', 'CHAT_CHANGED'].map(name => [name, name]));
  const ctx = { chat, name1: 'Natsuki Subaru', eventTypes: types, setExtensionPrompt(...args) { slot.push(args); }, eventSource: { on(name, fn) { events.set(name, [...(events.get(name) || []), fn]); }, off() {} } };
  const system = attach({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values }) }, isReleaseSelected: async () => true });
  return { system, ctx, slot, emit: async (name, ...args) => { for (const fn of events.get(name) || []) await fn(...args); }, start: async (type = 'normal') => { slot.length = 0; for (const fn of events.get('GENERATION_STARTED')) await fn(type, {}, false); return slot.at(-1)?.[1] ?? ''; } };
}
const reply = (lines, date = 'r1') => ({ is_user: false, send_date: date, swipe_id: 0, mes: block(lines) });

test('In a chat, reports reach the next reply, a swipe does not see its own, hidden replies count, and off means nothing is sent', async () => {
  const values = freshChatState().values;
  const f = host(values, [{ is_user: true, mes: 'Hello.' }]);
  assert.match(await f.start(), /In this reply only/);
  f.ctx.chat.push(reply(['Family: Naoko | Mother of Subaru | Kind: lore']));
  assert.match(await f.start(), /- Naoko: mother of Natsuki Subaru\./);
  assert.doesNotMatch(await f.start('swipe'), /Naoko/);
  f.ctx.chat[1].is_system = true;
  assert.match(await f.start(), /Naoko/);
  f.ctx.chat[1].extra = { type: 'comment' };
  assert.doesNotMatch(await f.start(), /Naoko/);
  delete f.ctx.chat[1].extra;
  assert.deepEqual([f.system.read().replies.length, f.system.read().user], [1, 'Natsuki Subaru']);
  await f.start(); await f.emit('CHAT_CHANGED');
  assert.equal(f.slot.at(-1)[1], '');
  assert.equal(await host({ ...values, 'familyTree.enabled': false }, f.ctx.chat).start(), '');
  assert.equal(await host({ ...values, 'familyTree.tracking': false }, f.ctx.chat).start(), '');
});

test('A partner the story married you to is no rival, in the chat and on the page', async () => {
  const values = freshChatState().values, chat = [{ is_user: true, mes: 'I do.' }, { ...reply(['Family: Emilia | Wife of Subaru | Kind: lore']) }];
  chat[1].mes += '\n<!--\n<Rivals_Update>\nEmilia.New: envious | Cause: competition | Tie: friend | Said: She vowed to beat you.\n</Rivals_Update>\n-->';
  assert.deepEqual([...rivalPlayerPartners(withFamily(values, chat, { user: 'Natsuki Subaru' }))], ['emilia']);
  const paused = { ...values, 'familyTree.tracking': false };
  assert.equal(withFamily(paused, chat), paused);
  assert.match(await host(paused, chat, attachRivals).start(), /Do not report New again: Emilia/);
  assert.doesNotMatch(await host(values, chat, attachRivals).start(), /Do not report New again: Emilia/);
});

test('The hidden block never shows, its tags are reserved, and the switches follow you to new chats', () => {
  assert.equal(withoutHiddenBlocks('Prose.\n<Family_Update>\nFamily: x\n</Family_Update>').trim(), 'Prose.');
  assert.ok(reservedBlockTag('Family_Update') && reservedBlockTag('current_family'));
  assert.ok(carried('familyTree.tracking') && !carried('familyTree.bots') && !carried('familyTree.absorbed'));
  const old = freshChatState();
  delete old.values['familyTree.absorbed'];
  old.values['blockStack.custom'] = [{ id: 'mine', name: 'Mine', tag: 'Family_Update', template: 'x', visibility: 'open' }];
  const opened = normalizeState(old);
  assert.notEqual(opened.values['blockStack.custom'][0]?.tag, 'Family_Update');
  assert.deepEqual([opened.values['familyTree.absorbed'], opened.values['familyTree.tracking']], [[], true]);
  assert.deepEqual(normalizeState({ ...opened, values: { ...opened.values, 'familyTree.absorbed': ['f0123456789abcdef', 'x', 7] } }).values['familyTree.absorbed'], ['f0123456789abcdef']);
});

// ---------------------------------------------------------------- the page --
function page(values = {}, replies = []) {
  invalidateFamilyTransientState();
  const state = { nativeMode: true, subtabs: {}, values: { ...freshChatState().values, ...values }, host: { family: { replies, user: 'Subaru', times: {}, latest: 20 }, releaseStatus: { state: 'selected' }, lookupFamilyCards: () => ({ complete: true, matches: [] }) } };
  const modals = [], toasts = [];
  // Every change must pass the check a save makes.
  const api = { state, modal: options => modals.push(options), closeModal() {}, changed() { normalizeState({ schemaVersion: 3, values: state.values }, { strict: true, nativeMode: true }); }, render() {}, toast: text => toasts.push(text) };
  const act = (name, dataset = {}, form = null) => handleFamilyAction(`family:${name}`, { dataset, closest: () => form && ({ querySelector: selector => selector.startsWith('[data-family-form') ? form : null }) }, api);
  const typed = (fields, dataset = {}) => ({ dataset, querySelector: selector => { const name = /name="([^"]+)"/.exec(selector)?.[1]; return name in fields ? { value: String(fields[name]), checked: fields[name] === true } : null; } });
  const later = async (...more) => { state.host = { ...state.host, family: { ...state.host.family, replies: [...state.host.family.replies, ...more] } }; await null; };
  return { state, modals, toasts, act, typed, later };
}
const saved = p => p.state.values['familyTree.bots'][0];
const idOf = (p, name) => /data-id="([^"]+)"/.exec(new RegExp(`aria-label="${name}\\.[^>]*`).exec(renderFamilyTree(p.state))[0])[1];

test('The page shows the story’s family without writing anything, and an own edit takes it in once', async () => {
  const p = page({}, feed(['Family: Naoko | Mother of Subaru | Kind: story | Age: 41'], ['Family: Kenichi | Father of Subaru | Kind: lore']));
  const html = renderFamilyTree(p.state);
  assert.match(html, /aria-label="Subaru\. You/); assert.match(html, /aria-label="Naoko\. Mother/); assert.match(html, /the last change was in reply 4/);
  assert.equal(p.state.values['familyTree.bots'].length, 0);
  const id = idOf(p, 'Naoko');
  await p.act('member-save', { botId: 'story' }, p.typed({ name: 'Naoko', 'profile-age': '42' }, { botId: 'story', id, kind: 'custom' }));
  assert.deepEqual([p.toasts.at(-1), saved(p).members.map(item => item.name), saved(p).members[1].profile.age, p.state.values['familyTree.activeBotId'], p.state.values['familyTree.absorbed'].length], ['Family member updated.', ['You', 'Naoko', 'Kenichi'], '42', 'story', 2]);
  await null;
  assert.equal((renderFamilyTree(p.state).match(/aria-label="Kenichi\. Father/g) || []).length, 1);
  // The next report goes on top of your version.
  await p.later(...entries(['Changed: Naoko | Age: 43 | Why: her birthday'], 9));
  assert.match(renderFamilyTree(p.state), /aria-label="Naoko\. Mother\. Age 43/);
  assert.equal(saved(p).members[1].profile.age, '42');
});

test('Someone or a tie you take out does not come back by the story, until you add them yourself', async () => {
  const p = page({}, feed(['Family: Naoko Natsuki | Mother of Subaru', 'Family: Rem | Wife of Subaru'], ['Family: Kenichi | Father of Subaru']));
  await p.act('member-remove-confirm', { botId: 'story', id: idOf(p, 'Naoko Natsuki') });
  await null;
  const wed = p.state.values['familyTree.bots'][0].relations.find(item => item.type === 'partner');
  await p.act('relation-remove-confirm', { botId: 'story', id: wed.id });
  await p.later(...entries(['Family: Naoko | Mother of Subaru', 'Family: Rem | Wife of Subaru', 'Family: Mako | Cousin of Subaru'], 9));
  const html = renderFamilyTree(p.state);
  assert.doesNotMatch(html, /Naoko/); assert.match(html, /aria-label="Rem\. Not connected yet/); assert.match(html, /aria-label="Mako\. Cousin/);
  await p.act('member-save', { botId: 'story' }, p.typed({ name: 'Naoko Natsuki', anchor: 'self', role: 'mother' }, { botId: 'story', id: '', kind: 'custom' }));
  assert.equal(saved(p).members.at(-1).name, 'Naoko Natsuki', p.toasts.at(-1));
  assert.ok(!(saved(p).removed || []).some(mark => /naoko/.test(mark)));
  // Someone you give another name does not return beside it under the old one.
  await null;
  await p.act('member-save', { botId: 'story' }, p.typed({ name: 'Taro' }, { botId: 'story', id: idOf(p, 'Kenichi'), kind: 'existing' }));
  await p.later(...entries(['Family: Kenichi | Father of Subaru'], 11));
  assert.deepEqual((renderFamilyTree(p.state).match(/aria-label="(?:Kenichi|Taro)\./g) || []), ['aria-label="Taro.']);
});

test('Passing away, a grandmother, and the switches work from the page', async () => {
  const p = page({}, feed(['Family: Kenichi | Father of Subaru | Kind: lore']));
  await p.act('member-save', { botId: 'story' }, p.typed({ name: 'Kenichi', deceased: true, deceasedNote: 'Last winter' }, { botId: 'story', id: idOf(p, 'Kenichi'), kind: 'existing' }));
  assert.deepEqual([saved(p).members[1].deceased, saved(p).members[1].deceasedNote], [true, 'Last winter']);
  await null;
  await p.act('member-save', { botId: 'story' }, p.typed({ name: 'Hana', anchor: 'self', role: 'grandmother' }, { botId: 'story', id: '', kind: 'custom' }));
  assert.deepEqual([saved(p).relations.at(-1).type, saved(p).relations.at(-1).fromLabel, saved(p).relations.at(-1).toLabel], ['kin', 'Grandmother', 'Grandchild']);
  // Pausing keeps what was reported; replies written meanwhile count for nothing.
  await p.later(...entries(['Family: Naoko | Mother of Subaru'], 9));
  await p.act('tracking');
  assert.ok(saved(p).members.some(item => item.name === 'Naoko'));
  await p.later(...entries(['Family: Mako | Cousin of Subaru'], 11));
  assert.doesNotMatch(renderFamilyTree(p.state), /Mako/);
  assert.match(renderFamilyTree(p.state), /only you change it/);
  await p.act('tracking'); await null;
  assert.doesNotMatch(renderFamilyTree(p.state), /Mako/);
  await p.act('prompt');
  assert.match(p.modals.at(-1).body, /Current_Family[\s\S]*Naoko: mother of Subaru/);
});

test('A second family starts empty, and the story writes in the open one', async () => {
  const p = page({}, feed(['Family: Naoko | Mother of Subaru']));
  await p.act('bot-save', {}, p.typed({ name: 'Another life' }, {}));
  assert.deepEqual(p.state.values['familyTree.bots'].map(item => [item.name, item.members.length]), [['Your family', 2], ['Another life', 1]]);
  await p.later(...entries(['Family: Rem | Wife of Subaru'], 9));
  const html = renderFamilyTree(p.state);
  assert.match(html, /Another life/); assert.match(html, /aria-label="Rem\. Wife/); assert.doesNotMatch(html, /Naoko/);
  await p.act('bot-switch', { botId: 'story' }); await null;
  assert.match(renderFamilyTree(p.state), /aria-label="Naoko\. Mother/); assert.doesNotMatch(renderFamilyTree(p.state), /aria-label="Rem/);
});

test('What you removed or rewrote stays that way however the story names it', async () => {
  const p = page({}, feed(['Family: Naoko | Mother of Subaru', 'Family: Rem | Wife of Subaru', 'Family: Anna | Sister of Subaru', 'Family: Lord Vale | Uncle of Subaru']));
  const relation = (type, name) => saved(p).relations.find(item => item.type === type && [item.from, item.to].includes(saved(p).members.find(one => one.name === name).id));
  // A tie taken out does not return under a fuller name; a rewritten one gets no second beside it.
  await p.act('member-save', { botId: 'story' }, p.typed({ name: 'Rem' }, { botId: 'story', id: idOf(p, 'Rem'), kind: 'existing' })); await null;
  await p.act('relation-remove-confirm', { botId: 'story', id: relation('partner', 'Rem').id }); await null;
  const sister = relation('sibling', 'Anna'), ends = { from: sister.from, to: sister.to };
  await p.act('relation-save', {}, p.typed({ from: ends.from, to: ends.to, type: 'kin', fromLabel: 'Cousin', toLabel: 'Cousin' }, { botId: 'story', id: sister.id, type: 'kin' })); await null;
  await p.act('member-remove-confirm', { botId: 'story', id: idOf(p, 'Naoko') }); await null;
  await p.act('member-remove-confirm', { botId: 'story', id: idOf(p, 'Lord Vale') });
  await p.later(...entries(['Family: Rem Natsuki | Wife of Subaru', 'Family: Anna | Sister of Subaru', 'Family: Naoko Natsuki | Mother of Subaru', 'Family: Lord Vale | Uncle of Subaru', 'Family: Lady Vale | Aunt of Subaru', 'Family: Naomi | Aunt of Subaru'], 9));
  const html = renderFamilyTree(p.state);
  assert.match(html, /aria-label="Rem\. Not connected yet/, p.toasts.join(' | ')); assert.match(html, /aria-label="Anna\. Cousin/);
  assert.doesNotMatch(html, /Naoko|Lord Vale/); assert.match(html, /aria-label="Lady Vale\. Aunt/); assert.match(html, /aria-label="Naomi\. Aunt/);
  // Adding the person yourself lets the story speak of them again.
  await p.act('member-save', { botId: 'story' }, p.typed({ name: 'Naoko', anchor: 'self', role: 'mother' }, { botId: 'story', id: '', kind: 'custom' }));
  assert.ok(!(saved(p).removed || []).some(mark => /naoko/.test(mark)), JSON.stringify(saved(p).removed));
});

test('A family line counts however a model writes it, and only a certain tie of a named person joins', () => {
  const told = lines => { const bot = projectFamily([], '', entries([].concat(lines), 1), { user: 'Natsuki Subaru' }).active, name = id => id === bot.rootId ? 'You' : bot.members.find(item => item.id === id).name; return bot.relations.map(item => `${name(item.from)}, ${item.fromLabel} of ${name(item.to)}`); };
  for (const lines of ['Family | Kenichi | Father of Subaru | Kind: lore', 'Family - Kenichi | Father of Subaru', 'Family: Kenichi / Father of Subaru / Kind: lore', 'Family: Kenichi; Father of Subaru; Kind: lore', 'Family: Kenichi → Father of Subaru', 'Father of Subaru: Kenichi', 'Kenichi is the father of Subaru.', 'Subaru’s father is Kenichi.',
    ['### Family', '- Kenichi – Father of Subaru'], ['Name: Kenichi', 'Relation: Father of Subaru', 'Kind: lore'], ['| Name | Tie | Kind |', '|---|---|---|', '| Kenichi | Father of Subaru | lore |'], 'Family: Kenichi | Father of Subaru and his sister']) assert.deepEqual(told(lines), ['Kenichi, Father of You'], String(lines));
  for (const lines of ['Family: Kenichi | Father of Subaru | Kind: lore | Family: Sora | Brother of Subaru', '1. Family: Kenichi | Father of Subaru 2. Family: Sora | Brother of Subaru', 'Family: Father: Kenichi, Brother: Sora']) assert.deepEqual(told(lines), ['Kenichi, Father of You', 'Sora, Brother of You'], lines);
  // Nobody, a rumour and a question are no relative; an unknown name goes by the tie.
  for (const line of ['Family: None | Father of Subaru', 'Family: Tomas | Uncle of Subaru?', 'Family: Tomas | Uncle of Subaru (rumoured)']) assert.deepEqual(told(line), [], line);
  assert.deepEqual(told('Family: Unknown | Father of Subaru'), ["Subaru's father, Father of You"]);
  // The wife under her new name is no second wife.
  assert.deepEqual(told(['Family: Emilia Tivey | Wife of Subaru', 'Family: Emilia Natsuki | Wife of Subaru']), ['Emilia Tivey, Wife of You']);
});

test('What changed is read as it is now, and an end or a death reaches only whom it names', () => {
  const START = ['Family: Naoko | Mother of Subaru', 'Family: Rem | Wife of Subaru', 'Family: Lina | Daughter of Subaru and Rem | Kind: story | Age: 5 | Appearance: freckles', 'Family: Patrasche | Pet of Subaru | Age: 2'];
  const after = lines => projectFamily([], '', [...entries(START, 1), ...entries([].concat(lines), 3)], { user: 'Natsuki Subaru' }).active, who = (bot, name) => bot.members.find(item => item.name === name);
  for (const line of ['Changed: Lina | Age: 5 → 6', 'Changed: Lina | Age: 6 (was 5)', 'Changed: Lina | Age: from 5 to 6', 'Changed: Lina | Age: +1', 'Changed: Lina - Age: 6 - her birthday', 'Changed: Lina (Age: 6)', 'Changed: Lina | New age: 6', 'Lina.Age: 6', 'Lina | Age: 6', 'Birthday: Lina turns 6']) assert.equal(who(after(line), 'Lina').profile.age, '6', line);
  const year = after('Changed: Everyone | Age: +1 | Why: a year passed');
  assert.deepEqual([who(year, 'Lina').profile.age, who(year, 'Patrasche').profile.age], ['6', '3']);
  // One new detail does not wipe out the rest.
  assert.deepEqual(who(after('Changed: Lina | Hair: cut short | Why: lice'), 'Lina').profile, { age: '5', appearance: 'freckles', hair: 'cut short' });
  assert.equal(who(after('Changed: Lina | Appearance: +a scar'), 'Lina').profile.appearance, 'freckles; a scar');
  for (const [line, note] of [['Died: Naoko of a fever', 'a fever'], ['Died: Naoko - a fever', 'a fever'], ['Changed: Naoko | Died of a fever', 'a fever'], ['Changed: Naoko | Status: deceased', '']]) { const bot = after(line); assert.deepEqual([who(bot, 'Naoko').deceased, who(bot, 'Naoko').deceasedNote, who(bot, 'Rem').deceased], [true, note, undefined], line); }
  assert.equal(who(after('Died: Naoko | Why: presumed dead'), 'Naoko').deceased, undefined);
  const parted = after('Ended: Rem & Subaru | Why: they divorced').relations.map(item => item.toLabel + item.fromLabel).filter(text => /divorced/i.test(text));
  assert.equal(parted.length, 1);
  assert.equal(who(after('Changed: Subaru’s father | Name: Kenichi'), 'Kenichi').name, 'Kenichi');
  assert.equal(who(after('Family: Kenichi | Late father of Subaru'), 'Kenichi').deceased, true);
});
