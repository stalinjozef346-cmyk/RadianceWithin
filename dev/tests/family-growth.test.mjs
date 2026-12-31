// The Family Tree's cards: how a reported change meets what a card already says, the log of
// background changes, the monthly look at how somebody grew, and what a divorce does to the tree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bothEnds, broughtUpToDate, changedPart, growthInLooks, measureIn, resized, retold, sizeNote, sortLooks, takenFromLooks, withNamed } from '../extension/ui/family-growth.js';
import { familyPrompt, familyReplyEntries, joinMembers, parseFamilyReply, projectFamily } from '../extension/ui/family-tracking.js';
import { DEFAULT_FAMILY_TEMPLATE, FAMILY_FIELDS, FAMILY_LIMITS, FAMILY_SECTIONS, applyFamilyGrowth, createFamilyBot, fieldsOf, isStoryChange, normalizeFamilyBots, relationshipToUser } from '../extension/ui/family-model.js';
import { renderFamilyDiagram } from '../extension/ui/family-diagram.js';
import { handleFamilyAction, invalidateFamilyTransientState, renderFamilyTree } from '../extension/ui/family-tree.js';
import { attachFamily, growthDue } from '../extension/native-family.js';
import { freshChatState, normalizeState } from '../extension/ui/workspace-state.js';

const block = lines => `The story goes on.\n\n<!--\n<Family_Update>\n${[].concat(lines).join('\n')}\n</Family_Update>\n-->`;
const entries = (lines, index = 1) => { const mes = block(lines); return familyReplyEntries({ send_date: `2026-12-0${index % 9 + 1}T10:00:00.000Z`, mes }, parseFamilyReply(mes), index); };
const feed = (...replies) => replies.flatMap((lines, n) => entries(lines, n * 2 + 1));
const project = (replies, stored = [], absorbed = []) => { const view = projectFamily(stored, '', replies, { absorbed, user: 'Subaru', timeAt: index => `Day ${index}` }); normalizeFamilyBots(view.bots, { strict: true }); return view; };
const story = (...replies) => project(feed(...replies));
const who = (view, name) => view.active.members.find(item => item.name === name);
const tie = (view, name) => relationshipToUser(view.active, who(view, name).id);
const log = (view, name) => view.active.history.filter(item => item.memberId === who(view, name).id && isStoryChange(item)).map(item => [item.summary, ...item.changes.map(change => `${change.fieldId}: ${change.before} > ${change.after}`)]);
const HOME = ['Family: Rem | Wife of Subaru | Kind: lore', 'Family: Tomas | Brother of Rem | Kind: story | Age: 30 | Height: 160 cm | Appearance: Freckles, brown hair | Skills: Smithing | Occupation: Blacksmith'];
const after = (...lines) => story(HOME, ...lines.map(line => [line]));

test('A size on the card moves by what somebody grew, in its own unit and with its own words', () => {
  for (const [before, told, now] of [['160 cm', '10 cm taller', '170 cm'], ['160 cm', '+10 cm', '170 cm'], ['160 cm', 'grew 10 cm taller over the summer', '170 cm'], ['160 cm', '170 cm (10 cm taller)', '170 cm'], ['160 cm', '-2 cm', '158 cm'], ['1.60 m', '+10 cm', '1.70 m'],
    ["5'3\"", '2 inches taller', "5'5\""], ['160', 'grew by 4 cm', '164'], ['about 160 cm, tall for her age', '165 cm', 'about 165 cm, tall for her age'], ['50 cm at birth', '75 cm', '75 cm'], ['160 cm', 'Tall for her age', '160 cm; Tall for her age'], ['', '170 cm', '170 cm'], ['', '+10 cm', null]]) assert.equal(resized(before, told), now, `${before} / ${told}`);
  assert.equal(resized('62 kg', '3 kg heavier', true), '65 kg');
  assert.equal(measureIn('tall'), null);
  assert.deepEqual([sizeNote('160 cm', '170 cm'), sizeNote('160 cm', '158 cm'), sizeNote('62 kg', '65 kg', true), sizeNote('', '170 cm')], ['Grew 10 cm.', 'Shrank 2 cm.', 'Gained 3 kg.', '']);
});
test('Growth told in words or among the looks still reaches the height; a comparison is no growth', () => {
  assert.deepEqual(['two inches taller', 'grew an inch', '10 cm taller than last year', '10 cm taller than Marta'].map(told => resized('160 cm', told)), ['165 cm', '163 cm', '170 cm', '160 cm']);
  assert.deepEqual(growthInLooks('Tall and lanky, approximately two inches taller than fourteen months ago'), { sizes: [{ value: 'approximately two inches taller than fourteen months ago', weight: false }], rest: 'Tall and lanky' });
  assert.deepEqual(growthInLooks('hair two inches longer, a scar').sizes, []);
  const grown = after('Changed: Tomas | Appearance: Freckles, two inches taller than last year | Why: a growth spurt');
  assert.deepEqual([who(grown, 'Tomas').profile.height, who(grown, 'Tomas').profile.appearance], ['165 cm', 'Freckles']);
  assert.deepEqual(log(grown, 'Tomas'), [['A growth spurt', 'height: 160 cm > 165 cm']]);
  for (const [before, told, now] of [['160 cm', 'Grew another 10 cm since Frostmoon Y419, now taller than Marta Weiss', '170 cm'], ['', 'Grew another 10 cm since Frostmoon Y419, now taller than Marta Weiss', null], ['', 'Grew 3 cm by Y419', null], ['', '10 cm taller than Marta', '10 cm taller than Marta'], ['160 cm', '175 cm, taller than Marta', '175 cm, taller than Marta']]) assert.equal(resized(before, told), now, told);
  // Without a height on the card the log keeps it, and the looks stay free of what will be out of date.
  const lanky = story(['Family: Rem | Wife of Subaru | Kind: lore', 'Family: Tobias | Brother of Rem | Kind: story | Appearance: Tall and lanky'], ['Changed: Tobias | Appearance: Tall and lanky, two inches taller than last year | Why: still growing']);
  assert.deepEqual([who(lanky, 'Tobias').profile, log(lanky, 'Tobias')], [{ appearance: 'Tall and lanky' }, [['Still growing', 'height:  > two inches taller than last year']]]);
});
test('A long biography reaches the AI with its beginning and its latest line, and a full one leaves the news to the log', () => {
  const long = `Born in Lowmere. ${'She walked the coast for a year. '.repeat(9)}Opened a bakery in Y420.`, sent = bothEnds(long, 260);
  assert.ok(sent.length <= 260 && sent.startsWith('Born in Lowmere.') && sent.endsWith('Opened a bakery in Y420.') && sent.includes(' … '), sent);
  assert.equal(bothEnds('Born in Lowmere.', 260), 'Born in Lowmere.');
  const full = 'He mends boats. '.repeat(49).trim(), view = story([...HOME, `Changed: Tomas | Biography: ${full}`]);
  const own = structuredClone(view.bots), card = own[0].members.find(item => item.name === 'Tomas'); card.profile.background = full;
  const next = project(entries('Changed: Tomas | Biography: + Lost his left hand to a saw in Y421.', 3), own);
  assert.deepEqual([who(next, 'Tomas').profile.background, log(next, 'Tomas').at(-1)], [full, ['Biography: Lost his left hand to a saw in Y421.', 'background:  > Lost his left hand to a saw in Y421.']]);
});
test('The log shows only the part of a long text that changed', () => {
  assert.deepEqual(changedPart('160 cm', '170 cm'), ['160 cm', '170 cm']);
  assert.deepEqual(changedPart("Miller's daughter from the house by the river, married Subaru two years ago and gave birth to Elin", "Miller's daughter from the house by the river, married Subaru in Y416 and gave birth to Elin"), ['… married Subaru two years ago and gave …', '… married Subaru in Y416 and gave …']);
});
test('The day a marriage ended stands in the log of somebody from this story', () => {
  const view = story(['Family: Marta | Wife of Subaru | Kind: story | Age: 24'], ['Ended: Marta | Wife of Subaru | Why: divorced by mutual agreement']);
  assert.deepEqual([log(view, 'Marta'), view.active.history[0].storyDate], [[['Divorced by mutual agreement', 'tie: Wife of Subaru > Divorced wife of Subaru']], 'Day 3']);
  assert.deepEqual(story(['Family: Rem | Wife of Subaru | Kind: lore'], ['Ended: Rem | Wife of Subaru']).active.history, []);
});
test('A first mention that says something changed is logged, a plain first mention only written down', () => {
  const view = after('Changed: Tomas | Build: Stronger shoulders and forearms | Age: Nearly three years'), plain = after('Changed: Tomas | Eyes: Grey');
  assert.deepEqual(log(view, 'Tomas'), [['Now nearly three years.', 'build:  > Stronger shoulders and forearms', 'age: 30 > Nearly three years']]);
  assert.deepEqual([who(plain, 'Tomas').profile.eyes, log(plain, 'Tomas')], ['Grey', []]);
});
test('A line of a biography that went out of date is replaced where it stands, and nothing else is', () => {
  assert.equal(broughtUpToDate("Miller's daughter, married Subaru two years ago and gave birth to Elin last spring.", 'Married Subaru over three years ago and raising Elin by the mill.'), "Miller's daughter, married Subaru over three years ago and gave birth to Elin last spring. Raising Elin by the mill.");
  assert.equal(broughtUpToDate('Born last spring; took her first six independent steps during family supper.', 'Born in spring Y417, took her first six independent steps at family supper in Y418, follows her grandfather everywhere.'), 'Born in spring Y417; took her first six independent steps at family supper in Y418. Follows her grandfather everywhere.');
  assert.equal(broughtUpToDate("Learned carpentry in Subaru's workshop during the months before winter Y420.", "Learned carpentry in Subaru's workshop and lost his father Oswin to winter fever in Y420."), "Learned carpentry in Subaru's workshop during the months before winter Y420. Lost his father Oswin to winter fever in Y420.");
  assert.equal(broughtUpToDate("Miller's daughter. She loves gardens.", 'Runs the mill now.'), null);
  assert.equal(broughtUpToDate('Moved to Arden two years ago', 'Opened a bakery two years ago'), null);
});
test('A new detail joins what is written; only the same thing said anew takes its place', () => {
  assert.equal(retold('Freckles', 'a raven tattoo on his arm'), 'Freckles; a raven tattoo on his arm');
  assert.equal(retold('She loves gardens.', 'plays the lute'), 'She loves gardens. Plays the lute.');
  assert.equal(retold('Reads short words', 'reads short words'), 'Reads short words');
  assert.equal(retold('Shy, curious', 'bold, curious'), 'bold, curious');
  assert.equal(retold('Shy with strangers; loves the sea', 'at ease with strangers', 'Shy with strangers'), 'at ease with strangers; loves the sea');
  assert.ok(retold('x'.repeat(795), 'a scar').length <= 800);
  assert.deepEqual(sortLooks('Long blue hair, grey eyes, a small scar'), { hair: 'Long blue', eyes: 'Grey', rest: 'A small scar' });
  assert.deepEqual(sortLooks('Black hair tied in a braid'), { hair: '', eyes: '', rest: 'Black hair tied in a braid' });
  assert.deepEqual(takenFromLooks('Tall, brown hair, a scar', 'hair'), { value: 'Brown', looks: 'Tall, a scar' });
  assert.equal(withNamed('Pointed ears; Weight: 62 kg', 'weight', '65 kg'), 'Pointed ears; Weight: 65 kg');
});
test('Growth changes the value on the card and is noted in the log; what is new is added beside the rest', () => {
  assert.deepEqual(who(after('Family: Tomas | Brother of Rem'), 'Tomas').profile, { age: '30', height: '160 cm', hair: 'Brown', appearance: 'Freckles', skills: 'Smithing', occupation: 'Blacksmith' });
  const grown = after('Changed: Tomas | Height: 10 cm taller | Why: a year at the forge');
  assert.equal(who(grown, 'Tomas').profile.height, '170 cm');
  assert.deepEqual(log(grown, 'Tomas'), [['A year at the forge', 'height: 160 cm > 170 cm']]);
  assert.deepEqual(log(after('Changed: Tomas | Height: +10 cm'), 'Tomas'), [['Grew 10 cm.', 'height: 160 cm > 170 cm']]);
  for (const line of ['Changed: Tomas | Tattoo: a raven on his arm', 'Changed: Tomas | New tattoo: a raven on his arm', 'Changed: Tomas | Appearance: +tattoo: a raven on his arm']) { const looks = who(after(line), 'Tomas').profile.appearance; assert.match(looks, /^Freckles; .*raven on his arm$/, line); assert.equal(log(after(line), 'Tomas').length, 1, line); }
  for (const line of ['Changed: Tomas | Skills: + swimming', 'Changed: Tomas | Skill: swimming', 'Changed: Tomas | Skills: swimming', 'Changed: Tomas | Learned: swimming', 'Learned: Tomas | to swimming']) assert.equal(who(after(line), 'Tomas').profile.skills, 'Smithing; swimming', line);
  const strong = after('Changed: Tomas | Strength: stronger after training | Weight: 80 kg', 'Changed: Tomas | Weight: +4 kg');
  assert.equal(who(strong, 'Tomas').profile.physique, 'Strength: stronger after training; Weight: 84 kg');
  const dyed = after('Changed: Tomas | Hair: black | Why: dyed it', 'Changed: Tomas | Occupation: Guard | Why: the forge burned down');
  assert.deepEqual([who(dyed, 'Tomas').profile.hair, who(dyed, 'Tomas').profile.appearance, who(dyed, 'Tomas').profile.occupation], ['black', 'Freckles', 'Guard']);
  // No height known: the log says so, and no number is made up.
  const unknown = story(['Family: Lina | Daughter of Subaru | Kind: story | Age: 6'], ['Changed: Lina | Height: +10 cm | Why: a good summer']);
  assert.deepEqual([who(unknown, 'Lina').profile.height, log(unknown, 'Lina')], [undefined, [['A good summer', 'height:  > +10 cm']]]);
  // People from a card keep no profile and no log, and the instructions' own example changes nobody.
  const lore = after('Changed: Rem | Height: 170 cm | Skills: + swimming | Why: x');
  assert.deepEqual([who(lore, 'Rem').profile, log(lore, 'Rem')], [{}, []]);
  assert.deepEqual(log(after('Changed: Tomas | Age: the new one | Skills: + the new one | Why: what happened'), 'Tomas'), []);
});
test('What you wrote on a card stays when the story changes something else on it', () => {
  const bot = createFamilyBot('Your family', 'story');
  bot.members.push({ id: 'lina', name: 'Lina', kind: 'custom', sourceRef: '', portrait: '', profile: { height: 'about 160 cm, tall for her age', appearance: 'A scar from the well. Always muddy knees.', skills: 'Climbs any tree', background: 'Born in the mansion.' } });
  bot.relations.push({ id: 'r', from: 'self', to: 'lina', type: 'parent', fromLabel: 'Father', toLabel: 'Daughter' });
  const view = project(feed(['Changed: Lina | Height: +10 cm | Tattoo: a small raven | Skills: + reading | Why: a year passed']), [bot]);
  assert.deepEqual(who(view, 'Lina').profile, { height: 'about 170 cm, tall for her age', appearance: 'A scar from the well. Always muddy knees. Tattoo: a small raven.', skills: 'Climbs any tree; reading', background: 'Born in the mansion.' });
  assert.equal(bot.members[1].profile.skills, 'Climbs any tree', 'the saved card itself is not touched');
});
test('A child the story names without saying where they come from gets a card once details are told', () => {
  const view = story(['Family: Lina | Daughter of Subaru'], ['Changed: Lina | Age: 5'], ['Changed: Lina | Age: 6 | Why: her birthday']);
  assert.deepEqual([who(view, 'Lina').kind, who(view, 'Lina').profile, who(view, 'Lina').guess], ['custom', { age: '6' }, undefined]);
  assert.equal(who(story(['Family: Lina | Daughter of Subaru | Kind: lore'], ['Changed: Lina | Age: 5']), 'Lina').kind, 'existing');
  assert.equal(who(story(['Family: Lina | Daughter of Subaru | Kind: lore'], ['Changed: Lina | Kind: story | Age: 5']), 'Lina').profile.age, '5');
});
test('Whom somebody likes most is one of the family, and the story can change it', () => {
  const view = after('Changed: Tomas | Likes most: Rem | Why: she raised him', 'Changed: Tomas | Alignment: closest to Subaru');
  assert.equal(who(view, 'Tomas').closest, view.active.rootId);
  assert.deepEqual(log(view, 'Tomas'), [['She raised him', 'closest:  > Rem'], ['Likes Subaru most now.', 'closest: Rem > Subaru']]);
  assert.equal(who(after('Changed: Tomas | Likes most: Otto'), 'Tomas').closest, undefined);
  const rem = after('Changed: Tomas | Likes most: Rem'), id = who(rem, 'Rem').id;
  assert.equal(normalizeFamilyBots([{ ...rem.active, members: rem.active.members.filter(item => item.id !== id), relations: [] }])[0].members.find(item => item.name === 'Tomas').closest, undefined);
  const joined = joinMembers({ ...rem.active, members: [...rem.active.members, { ...who(rem, 'Rem'), id: 'other', name: 'Rem of the mansion' }] }, id, 'other', 'Rem');
  assert.equal(joined.members.find(item => item.name === 'Tomas').closest, id);
});
test('A death keeps its day, its cause and the last words, however the reply puts it', () => {
  const view = after('Killed: Tomas | When: 3 Frostmoon, late evening | Why: a fire at the forge | Last words: "Look after Rem."');
  const { deceased, deceasedAt, deceasedNote, lastWords } = who(view, 'Tomas');
  assert.deepEqual([deceased, deceasedAt, deceasedNote, lastWords], [true, '3 Frostmoon, late evening', 'a fire at the forge', 'Look after Rem.']);
  assert.match(renderFamilyDiagram(view.active), /Tomas\. Brother-in-law\. Deceased/);
  // Told later, the last words still find their place, and the dead do not grow.
  const later = after('Died: Tomas | Why: a fire', 'Changed: Tomas | Last words: Look after Rem. | Height: 180 cm');
  assert.deepEqual([who(later, 'Tomas').lastWords, who(later, 'Tomas').profile.height, who(later, 'Tomas').deceasedAt], ['Look after Rem.', '160 cm', 'Day 3']);
  assert.deepEqual(Object.keys(who(after('Died: Tomas | Last words: No.', 'Alive: Tomas'), 'Tomas')).filter(key => /decea|last/.test(key)), []);
  assert.equal(who(after('Died: Rem | Last words: Subaru.'), 'Rem').lastWords, undefined, 'a character from a card keeps no card of their own here');
});
test('A divorce makes a divorced spouse at the edge of the tree, and their relatives are in-laws no more', () => {
  for (const line of ['Divorced: Rem and Subaru', 'Ended: Rem | Wife of Subaru | Why: divorce', 'Changed: Rem | Status: divorced', 'Changed: Rem | Divorced from Subaru', 'Changed: Rem | Ex-wife of Subaru', 'Rem | Divorced wife of Subaru', 'Ended: Subaru and Rem | Marriage']) {
    const view = after(line);
    assert.deepEqual([tie(view, 'Rem'), tie(view, 'Tomas')], ['Divorced wife', 'Brother of Rem'], line);
  }
  assert.equal(tie(after('Separated: Rem and Subaru'), 'Rem'), 'Former wife');
  assert.equal(tie(after('Divorced: Rem and Subaru', 'Married: Rem and Subaru'), 'Rem'), 'Wife');
  assert.deepEqual([tie(after(), 'Rem'), tie(after(), 'Tomas')], ['Wife', 'Brother-in-law']);
  const split = after('Born: Lina | Daughter of Subaru and Rem', 'Divorced: Rem and Subaru', 'Married: Emilia and Subaru');
  assert.deepEqual([tie(split, 'Lina'), tie(split, 'Tomas')], ['Daughter', 'Brother of Rem']);
  const at = name => Number(new RegExp(`translate\\((-?[\\d.]+) [\\d.]+\\)" role="button"[^>]*aria-label="${name}\\.`).exec(renderFamilyDiagram(split.active))[1]);
  assert.ok(at('Emilia') - at('You') <= 204, 'the new wife stands beside you');
  assert.ok(at('Rem') - at('Emilia') > 204 && at('Tomas') > at('Rem'), 'the divorced one stands apart, with her relatives behind her');
  assert.match(renderFamilyDiagram(split.active), /is-over/);
});
test('A half-sister is told from a sister by the parents they share', () => {
  const parents = ['Family: Paul | Father of Subaru', 'Family: Zenith | Mother of Subaru'];
  assert.equal(tie(story([...parents, 'Born: Aisha | Daughter of Paul and Lilia']), 'Aisha'), 'Half-sister');
  assert.equal(tie(story([...parents, 'Born: Norn | Daughter of Paul and Zenith']), 'Norn'), 'Sister');
  assert.equal(tie(story([...parents, 'Family: Tim | Son of Paul']), 'Tim'), 'Brother');
});
test('Every card has the same sections, and an older family keeps what it had', () => {
  assert.deepEqual(FAMILY_SECTIONS.map(section => section.label), ['Physical traits', 'Appearance', 'Attire', 'Age', 'Biography', 'Death', 'Occupation', 'Alignment in the family']);
  assert.ok(DEFAULT_FAMILY_TEMPLATE.every(item => !FAMILY_FIELDS.some(field => field.id === item.id)));
  const older = { id: 'old', name: 'Old', members: [{ id: 'self', name: 'You', kind: 'user' }, { id: 'lina', name: 'Lina', kind: 'custom', profile: { appearance: 'Silver hair', height: '114 cm', clothing: 'Boots', background: 'Born here.', magic: 'Fire' }, deceased: true, deceasedNote: 'Day 3 · a fever' }], relations: [], history: [],
    template: [{ id: 'age', label: 'Age / life stage' }, { id: 'appearance', label: 'Looks' }, { id: 'scent', label: 'Scent' }, { id: 'magic', label: 'Magic' }] };
  const [bot] = normalizeFamilyBots([older], { strict: true });
  assert.deepEqual([bot.template.map(item => item.id), fieldsOf(bot).length], [['scent', 'magic'], FAMILY_FIELDS.length + 2]);
  assert.deepEqual([bot.members[1].profile, bot.members[1].deceasedNote], [older.members[1].profile, 'Day 3 · a fever']);
});
test('A full log makes room for a milestone of your own by letting go of the oldest change', () => {
  const view = after(), bot = view.active, id = who(view, 'Tomas').id;
  bot.history = Array.from({ length: FAMILY_LIMITS.history }, (_, n) => ({ id: `g_${n}`, memberId: id, type: 'appearance', storyDate: `Day ${n + 1}`, summary: 'Grew.', changes: [{ fieldId: 'height', before: `${n} cm`, after: `${n + 1} cm` }], createdAt: '2026-12-01T00:00:00.000Z' }));
  const next = applyFamilyGrowth(bot, { memberId: id, type: 'milestone', storyDate: 'Day 200', summary: 'Opened his own forge.', updates: { occupation: 'Master smith' } });
  assert.deepEqual([next.history.length, next.history[0].id, isStoryChange(next.history.at(-1))], [FAMILY_LIMITS.history, 'g_1', false]);
});

// ------------------------------------------------------ the monthly look --
test('Once a story month the reply is asked how the people of this story changed, and an answer ends it', () => {
  const chat = [], days = [], say = (day, lines) => { chat.push({ is_user: true, mes: 'I wait.' }, { is_user: false, name: 'GM', mes: lines ? block(lines) : 'The story goes on.' }); days.push(`Day ${day}`, `Day ${day}`); };
  const replies = () => chat.flatMap((message, index) => { const parsed = parseFamilyReply(message.mes); return parsed ? familyReplyEntries(message, parsed, index).map(entry => ({ ...entry, index })) : []; });
  const due = () => growthDue(chat, replies(), index => days[index], days.at(-1), ['Tomas'])[0]?.months ?? false;
  say(1, HOME); assert.equal(due(), false);
  say(20); assert.equal(due(), false);
  say(31); assert.equal(due(), 1, 'thirty days on');
  say(31); assert.equal(due(), 1, 'asked once more when no answer came');
  say(32); assert.equal(due(), false, 'and then left alone');
  say(61); assert.equal(due(), 2, 'until the next month');
  say(61, ['Changed: none']); assert.equal(due(), false);
  say(80, ['Changed: Tomas | Height: +1 cm']); assert.equal(due(), false);
  say(109); assert.equal(due(), false); say(110); assert.equal(due(), 1);
  assert.deepEqual(growthDue(chat, replies(), () => '', '', ['Tomas']), [], 'without a story date nothing is asked');
  // Somebody new is not asked about before a month with them has passed, whatever was looked at before.
  say(500, ['Family: Mimi | Sister of Tomas | Kind: story | Age: 9']);
  assert.deepEqual(growthDue(chat, replies(), index => days[index], days.at(-1), ['Tomas', 'Mimi']), [{ name: 'Tomas', months: 14 }]);
});
test('Months that only this world has count too, and the whole card goes along with whoever is in the scene', async () => {
  const at = (date, lines = '') => `The story goes on.\n<!--\n<World_Update>\nDate: ${date}\nTime: 09:10\n</World_Update>${lines && `\n<Family_Update>\n${[].concat(lines).join('\n')}\n</Family_Update>`}\n-->`;
  const chat = [], add = (date, lines, text = 'I wait.') => chat.push({ is_user: true, mes: text }, { is_user: false, send_date: `r${chat.length}`, swipe_id: 0, mes: at(date, lines) });
  const slot = [], events = {}, types = Object.fromEntries(['GENERATION_STARTED', 'GENERATION_ENDED', 'CHAT_CHANGED'].map(name => [name, name]));
  const ctx = { chat, name1: 'Subaru', eventTypes: types, setExtensionPrompt(...args) { slot.push(args); }, eventSource: { on(name, fn) { (events[name] ??= []).push(fn); }, off() {} } };
  const system = attachFamily({ getContext: () => ctx, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values: freshChatState().values }) }, isReleaseSelected: async () => true });
  const next = async () => { slot.length = 0; for (const fn of events.GENERATION_STARTED) await fn('normal', {}, false); return slot.at(-1)[1]; };
  add('14 Emberfall 812', HOME); add('15 Emberfall 812');
  let text = await next();
  assert.match(text, /Tomas \(made in this story\): brother of Rem\. Age: 30; Height: 160 cm; Hair: Brown; Appearance: Freckles; Occupation: Blacksmith; Skills: Smithing\./);
  assert.doesNotMatch(text, /last looked at/);
  add('20 Emberfall 812'); add('20 Emberfall 812'); add('2 Frostmoon 812');
  text = await next();
  assert.match(text, /Tomas \(made in this story\): brother of Rem\. Age: 30\./); assert.match(text, /last looked at: Tomas \(about a month\)\./);
  // The page shows the same text the reply gets.
  const { asks, replies } = system.read(), view = projectFamily([], '', replies, { user: 'Subaru' });
  assert.equal(familyPrompt(view, { user: 'Subaru', ...asks(view) }), text);
  add('3 Frostmoon 812', ['Changed: Tomas | Height: +1 cm | Why: still growing']);
  assert.doesNotMatch(await next(), /last looked at/);
  add('3 Frostmoon 812', '', 'I visit Tomas.');
  assert.match(await next(), /Height: 161 cm/);
});
test('The question names only living people of this story, and goes only to them', () => {
  const view = after('Family: Mimi | Sister of Tomas | Kind: story | Age: 20', 'Died: Mimi');
  const text = familyPrompt(view, { user: 'Subaru', growth: [{ name: 'Tomas', months: 14 }] });
  assert.match(text, /since this one was last looked at: Tomas \(about 14 months\)\./);
  assert.doesNotMatch(familyPrompt(view, { user: 'Subaru' }), /last looked at/);
  assert.doesNotMatch(familyPrompt(view, { user: 'Subaru', tracking: false, growth: [{ name: 'Tomas', months: 1 }] }), /last looked at/);
});

// ------------------------------------------------------------------ page --
function page(...replies) {
  invalidateFamilyTransientState();
  const state = { nativeMode: true, subtabs: {}, values: freshChatState().values, host: { family: { replies: feed(...replies), user: 'Subaru', times: {}, latest: 20, asks: () => ({ near: ['Tomas'], growth: [] }) }, releaseStatus: { state: 'selected' }, lookupFamilyCards: () => ({ complete: true, matches: [] }) } };
  const modals = [], toasts = [], api = { state, modal: options => modals.push(options), closeModal() {}, changed() { normalizeState({ schemaVersion: 3, values: state.values }, { strict: true, nativeMode: true }); }, render() {}, toast: text => toasts.push(text) };
  const act = (name, dataset = {}, form = null) => { const el = { dataset, textContent: '', closest: () => form && ({ querySelector: selector => selector.startsWith('[data-family-form') ? form : null }) }; return handleFamilyAction(`family:${name}`, el, api).then(() => el); };
  const typed = (fields, dataset = {}) => ({ dataset, notes: [], insertAdjacentHTML(at, html) { this.notes.push(html); }, querySelector: selector => { const name = /name="([^"]+)"/.exec(selector)?.[1]; return name in fields ? { value: String(fields[name]), checked: fields[name] === true } : null; } });
  const member = name => (state.values['familyTree.bots'][0] ?? projectFamily([], '', feed(...replies), { user: 'Subaru' }).active).members.find(item => item.name === name);
  return { state, modals, toasts, act, typed, member };
}
test('The editor has your sections in order, the other fields folded away, and saves death and alignment', async () => {
  const p = page(HOME), id = p.member('Tomas').id;
  await p.act('member-edit', { botId: 'story', id });
  const body = p.modals.at(-1).body, heads = [...body.matchAll(/<section class="ft-part[^>]*aria-label="([^"]+)"/g)].map(found => found[1]);
  assert.deepEqual(heads, FAMILY_SECTIONS.map(section => section.label));
  assert.ok(body.indexOf('name="name"') < body.indexOf('Physical traits'));
  assert.match(body, /<details class="ft-more"><summary>More details <span>1 filled in<\/span><\/summary>[\s\S]*name="profile-personality"[\s\S]*name="profile-skills"/);
  assert.match(body, /name="deceasedAt"/); assert.match(body, /name="lastWords"/); assert.match(body, /<option value="self"[^>]*>You \(you\)<\/option>/);
  const rem = p.member('Rem').id;
  await p.act('member-save', { botId: 'story' }, p.typed({ name: 'Tomas', 'profile-height': '162 cm', closest: rem, closestWhy: 'she raised him', deceased: true, deceasedAt: '3 Frostmoon', deceasedNote: 'a fire', lastWords: 'Go.' }, { botId: 'story', id, kind: 'custom' }));
  assert.equal(p.toasts.at(-1), 'Family member updated.');
  const saved = p.member('Tomas');
  assert.deepEqual([saved.profile.height, saved.closest, saved.closestWhy, saved.deceased, saved.deceasedAt, saved.deceasedNote, saved.lastWords], ['162 cm', rem, 'she raised him', true, '3 Frostmoon', 'a fire', 'Go.']);
  await p.act('select', { botId: 'story', id });
  const html = renderFamilyTree(p.state);
  assert.match(html, /<strong>Deceased<\/strong> · 3 Frostmoon · a fire/); assert.match(html, /Last words<\/small>“Go\.”/); assert.match(html, /Likes most[\s\S]*she raised him/);
  // Someone from a card has no such sections.
  await p.act('member-edit', { botId: 'story', id: rem });
  assert.doesNotMatch(p.modals.at(-1).body, /ft-part|name="lastWords"|name="closest"/);
});
test('The log stands folded and read only on the card of somebody made in the story, apart from your own milestones', async () => {
  const p = page(HOME, ['Changed: Tomas | Height: +10 cm | Skills: + swimming | Why: a long summer']), id = p.member('Tomas').id;
  await p.act('select', { botId: 'story', id });
  const shut = renderFamilyTree(p.state);
  assert.match(shut, /Background changes<\/span><em>1<\/em>/); assert.match(shut, /class="ft-log-body"[^>]*hidden/);
  await p.act('log', { botId: 'story', id });
  const log = /<section class="ft-log">[\s\S]*?<\/section>/.exec(renderFamilyTree(p.state))[0];
  assert.match(log, /aria-expanded="true"/); assert.match(log, /A long summer/); assert.match(log, /<b>Height<\/b> <del>160 cm<\/del>[\s\S]*<ins>170 cm<\/ins>/); assert.match(log, /<b>Skills<\/b> <ins>\+ swimming<\/ins>/);
  assert.equal(log.match(/data-action/g).length, 1, 'nothing in it can be edited');
  await p.act('detail-tab', { botId: 'story', id, panel: 'growth' });
  assert.match(renderFamilyTree(p.state), /No milestones recorded yet/);
  await p.act('select', { botId: 'story', id: p.member('Rem').id });
  assert.doesNotMatch(renderFamilyTree(p.state), /ft-log/);
});
test('You can say yourself whether somebody was made in this story, and are asked before a card is emptied', async () => {
  const p = page(HOME), rem = p.member('Rem').id, tomas = p.member('Tomas').id;
  await p.act('member-save', { botId: 'story' }, p.typed({ name: 'Rem', origin: 'custom' }, { botId: 'story', id: rem, kind: 'existing' }));
  assert.equal(p.member('Rem').kind, 'custom');
  const form = p.typed({ name: 'Tomas', origin: 'existing' }, { botId: 'story', id: tomas, kind: 'custom' });
  const button = await p.act('member-save', { botId: 'story' }, form);
  assert.deepEqual([p.member('Tomas').kind, button.textContent, form.notes.length], ['custom', 'Save anyway', 1]);
  await p.act('member-save', { botId: 'story' }, form);
  assert.deepEqual([p.member('Tomas').kind, p.member('Tomas').profile], ['existing', {}]);
});
