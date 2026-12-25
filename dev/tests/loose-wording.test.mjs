// How models really write the lines of a hidden update, and what must come of each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorldReply, projectWorld, storedWorld, worldReplyEntries } from '../extension/ui/world-model.js';
import { parseQuestsReply, projectQuests, questsReplyEntries } from '../extension/ui/quest-tracking.js';
import { abilitiesReplyEntries, parseAbilitiesReply, projectAbilities } from '../extension/ui/abilities-model.js';
import { bodyHistory, bodyPrompt, bodyReplyEntries, parseBodyReply, projectBody, storedBody } from '../extension/ui/body-tracking.js';

const hidden = (name, body) => `She nods.\n<!--\n<${name}>\n${body}\n</${name}>\n-->`;
const message = (mes, n) => ({ send_date: `d${n}`, mes });

const PURSE = 'Item+: Rope x3 (pack) | Why: bought\nItem+: Healing potion x2 (belt)\nItem+: Lantern x1 (belt)\nWealth: 12 silver, 3 gold | Why: pay';
function inventory(body) {
  const replies = [PURSE, body].flatMap((text, i) => { const m = message(hidden('Inventory_Update', text), i); return worldReplyEntries(m, parseWorldReply(m.mes), i * 2 + 1); });
  const view = projectWorld(storedWorld({}), replies, { playerNames: ['Ari'], currencies: ['silver', 'gold'] });
  return { items: Object.fromEntries(view.items.map(item => [item.name, item.qty])), notes: Object.fromEntries(view.items.map(item => [item.name, item.note])), why: Object.fromEntries(view.items.map(item => [item.name, item.why])), money: Object.fromEntries(view.wealth.map(item => [item.currency, item.amount])), left: view.droppedInventory };
}
const START = { Rope: 3, 'Healing potion': 2, Lantern: 1 };

test('inventory: a count said as what is left is the count, whatever else the line says', () => {
  for (const line of ['Item: Rope (2 left)', 'Item-: Rope x1 (2 left)', 'Item-: Rope x1 | 2 left', 'Item-: Rope x1 (now 2)', 'Item: Rope (2 remaining)', 'Rope: 3 → 2', 'Rope x3 → x2', 'Item: Rope -1', 'Rope: -1', 'Rope x1 used', 'Rope x1 (used)', 'Item used: Rope x1', 'Items used: Rope x1', 'Used item: Rope', 'Used one Rope']) assert.deepEqual(inventory(line).items, { ...START, Rope: 2 }, line);
  for (const line of ['Item+: Rope x1 (now 4)', 'Item+: Rope x4 (total)', 'Item+: Rope +1', 'Rope: +1', 'Item+: another Rope', 'Item+: Another Rope', 'Item+: one more Rope', 'Item+: an extra Rope (pack)']) assert.deepEqual(inventory(line).items, { ...START, Rope: 4 }, line);
  assert.deepEqual(inventory('Item-: Rope (none left)').items, { 'Healing potion': 2, Lantern: 1 });
  assert.equal(inventory('Item-: Rope x1 (2 left)').notes.Rope, 'pack');
});

test('inventory: what follows the count is a place, a reason or another thing, never the name', () => {
  for (const line of ['Item+: Apple x5 – pack', 'Item+: Apple × 5 - pack', 'Item+: Apple x5, pack']) { const { items, notes } = inventory(line); assert.deepEqual([items.Apple, notes.Apple], [5, 'pack'], line); }
  for (const line of ['Item+: Apple x5 - bought at the market', 'Item+: Apple x5 (pack), bought at the market']) { const { items, why } = inventory(line); assert.deepEqual([items.Apple, why.Apple], [5, 'bought at the market'], line); }
  for (const line of ['Item+: Apple x5 | Pear x2', 'Item+: Apple x5; Pear x2', 'Item+: Apple x5, Pear x2']) assert.deepEqual(inventory(line).items, { ...START, Apple: 5, Pear: 2 }, line);
  assert.deepEqual(inventory('Item+: Apple x5, Pear').items, { ...START, Apple: 5, Pear: 1 });
  // Names that only look like a wording stay names.
  for (const name of ['Sword +1', 'Another Day', 'Letter, sealed', 'Letter from Rem', 'Bow (longbow), carved']) assert.equal(inventory(`Item+: ${name}`).items[name], 1, name);
  assert.equal(inventory('Rope x2').left, 1);
});

test('wealth: a change said in words is a change, and a sum nobody can count is shown as unread', () => {
  for (const line of ['Wealth: spent 2 silver', 'Wealth-: 2 of 12 silver', 'Wealth-: 2 silver (10 left)', 'Wealth: 12 silver → 10', 'Paid: 2 silver to Otto', 'Paid Otto 2 silver', 'Spent 2 silver', 'Wealth: 10s 3g']) assert.deepEqual(inventory(line).money, { silver: 10, gold: 3 }, line);
  for (const line of ['Wealth: gained 5 silver', 'Got 5 silver', 'Received: 5 silver from Rem', 'Earned: 5 silver']) { const { money, items } = inventory(line); assert.deepEqual([money, items], [{ silver: 17, gold: 3 }, START], line); }
  for (const line of ['Wealth-: all silver', 'Wealth-: all of his silver', 'Wealth-: all 12 silver']) assert.deepEqual(inventory(line).money, { silver: 0, gold: 3 }, line);
  for (const line of ['Wealth: same as before', 'Wealth: unchanged', 'Wealth: no change', 'Wealth: unknown', 'Item: same as before']) { const { money, left } = inventory(line); assert.deepEqual([money, left], [{ silver: 12, gold: 3 }, 0], line); }
  assert.equal(inventory('Wealth: a few silver').left, 1);
  for (const line of ['add: Kitchen knife | 1', 'Add: Kitchen knife x1', 'Takes: Kitchen knife']) assert.equal(inventory(line).items['Kitchen knife'], 1, line);
  for (const line of ['remove: Rope | 1', 'Use: Rope']) assert.equal(inventory(line).items.Rope, 2, line);
});

const JOURNAL = 'Accepted: Goblin hunt | Type: Quest | From: Captain Holt | Goal: Goblins defeated 0/5 | Goal: Report to Holt | Reward: 30 silver | Where: North road | Due: in 3 days\nOffered: Mend the fence | Type: Task | From: Rem | Goal: Fence mended';
function quests(body) {
  const replies = [JOURNAL, body].flatMap((text, i) => { const m = message(hidden('Quests_Update', text), i), parsed = parseQuestsReply(m.mes); return parsed ? questsReplyEntries(m, parsed, i * 2 + 1) : []; });
  const view = projectQuests([], replies, { playerNames: ['Ari'] }), of = title => view.records.find(quest => quest.title === title);
  return { view, of, goals: title => of(title)?.objectives.map(item => `${item.text} ${item.current}/${item.target}`).join('; '), left: view.dropped };
}

test('quests: how far a goal is, however the count is written', () => {
  for (const said of ['Progress: Goblin hunt | Goal: Goblins defeated 3/5 (two more slain)', 'Progress: Goblin hunt | Goal: Goblins defeated: 3', 'Progress: Goblin hunt | Goal: Goblins defeated three of five', 'Progress: Goblin hunt | Goal: Three goblins defeated', 'Progress: Goblin hunt | Goal: Goblins defeated 0/5 → 3/5',
    'Progress: Goblin hunt | Goals: Goblins defeated 3/5, Report to Holt 0/1', 'Goblin hunt: Goblins defeated 3/5', 'Goblin hunt | Goal: Goblins defeated 3/5', 'Goblin hunt [in progress] | Goal: Goblins defeated 3/5', 'Goblin hunt – Progress: Goblins defeated 3/5', 'Quest: Goblin hunt | Goal: Goblins defeated 3/5', 'Active: Goblin hunt | Goblins defeated 3/5'])
    assert.equal(quests(said).goals('Goblin hunt'), 'Goblins defeated 3/5; Report to Holt 0/1', said);
  for (const said of ['Report to Holt ✓', 'Goal: [x] Report to Holt', 'Goal: Report to Holt [x]', 'Goal: ☑ Report to Holt', 'Goal: Report to Holt done']) assert.equal(quests(`Progress: Goblin hunt | ${said}`).goals('Goblin hunt'), 'Goblins defeated 0/5; Report to Holt 1/1', said);
  assert.equal(quests('Progress: Goblin hunt\n[x] Report to Holt\n[ ] Goblins defeated').goals('Goblin hunt'), 'Goblins defeated 0/5; Report to Holt 1/1');
  // Said, but nothing moved.
  for (const said of ['Report to Holt (not yet)', 'Report to Holt (in progress)', '[ ] Report to Holt', 'Report to Holt: pending', 'unchanged']) assert.equal(quests(`Progress: Goblin hunt | Goal: ${said}`).goals('Goblin hunt'), 'Goblins defeated 0/5; Report to Holt 0/1', said);
  assert.equal(quests('Ready to turn in: Goblin hunt').of('Goblin hunt').status, 'ready');
});

test('quests: what became of a quest, with the verb before, after or inside the line', () => {
  for (const [said, status] of [['Quest completed: Goblin hunt', 'completed'], ['Goblin hunt [completed]', 'completed'], ['Goblin hunt (completed)', 'completed'], ['[Completed] Goblin hunt', 'completed'], ['Completed - Goblin hunt', 'completed'], ['| Completed | Goblin hunt |', 'completed'], ['Resolved: Goblin hunt', 'completed'], ['Quest: Goblin hunt | Status: Completed', 'completed'], ['Task failed: Goblin hunt', 'failed']]) assert.equal(quests(said).of('Goblin hunt').status, status, said);
  const both = quests('Completed: Goblin hunt, Mend the fence');
  assert.deepEqual(both.view.records.map(quest => quest.status), ['completed', 'completed']);
  for (const said of ['Declined: Mend the fence', 'Turned down: Mend the fence']) assert.equal(quests(said).of('Mend the fence').status, 'abandoned', said);
  assert.equal(quests('Quest accepted: Mend the fence').of('Mend the fence').status, 'active');
  const letter = 'Deliver a letter';
  for (const [said, kind, status] of [[`Side quest: ${letter} | From: Otto`, 'quest', 'offered'], [`Task: ${letter} | From: Otto`, 'task', 'offered'], [`Chore: ${letter} | From: Otto`, 'chore', 'offered'], [`Offered: Quest: ${letter} | From: Otto`, 'quest', 'offered'], [`Accepted – ${letter} – From: Otto`, 'task', 'active'], [`${letter} | From: Otto | Goal: Letter delivered`, 'task', 'offered']]) {
    const quest = quests(said).of(letter);
    assert.deepEqual([quest?.kind, quest?.status, quest?.giver.name], [kind, status, 'Otto'], said);
  }
  for (const said of ['No new quests', 'Nothing changed', 'Progress: none', 'No quest updates this reply', 'None']) assert.equal(quests(said).left, 0, said);
});

test('quests: changed terms, a new name, a goal that fell away and a deadline that was lifted', () => {
  const hunt = said => quests(`Updated: Goblin hunt | ${said}`).of('Goblin hunt');
  assert.equal(hunt('Reward: 30 silver → 50 silver').reward.text, '50 silver');
  assert.equal(hunt('Due: in 3 days → tomorrow').deadline, 'tomorrow');
  for (const said of ['Reward: same', 'Reward: unchanged', 'Due: unchanged', 'Where: same as before', 'Due: none']) { const quest = hunt(said); assert.deepEqual([quest.reward.text, quest.deadline, quest.location], ['30 silver', 'in 3 days', 'North road'], said); }
  assert.equal(hunt('Due: lifted').deadline, '');
  assert.deepEqual(hunt('Goal removed: Report to Holt').objectives.map(item => item.text), ['Goblins defeated']);
  for (const said of ['Updated: Goblin hunt → Goblin purge', 'Renamed: Goblin hunt → Goblin purge', 'Updated: Goblin hunt | Title: Goblin purge']) { const { view, of } = quests(said); assert.ok(of('Goblin purge') && view.records.length === 2, said); }
  assert.equal(quests('Completed: Goblin hunt | Reward: received from Captain Holt').of('Goblin hunt').reward.received, true);
  assert.equal(quests('Completed: Goblin hunt | Reward: half paid in advance').of('Goblin hunt').reward.received, false);
  for (const giver of ['herself', 'self-imposed', 'Ari']) assert.equal(quests(`Accepted: Learn to swim | From: ${giver}`).of('Learn to swim').giver.name, 'Your own goal', giver);
});

test('quests: news that moves no goal is kept in the history', () => {
  const camp = quests('Progress: Goblin hunt | Why: they found the camp').of('Goblin hunt').log.at(-1);
  assert.deepEqual([camp.text, camp.reason], ['In progress', 'they found the camp']);
  assert.equal(quests('Postponed: Goblin hunt').of('Goblin hunt').log.at(-1).text, 'On hold');
});

const SCENE = 'Date: Monday, 14 Emberfall 812\nSeason: Autumn\nClock: 09:10\nLoc: Common Room, ground floor, Red Lion inn, Old Town\nWx: Light rain\nAri.Position: by the hearth\nRem.Position: at the bar\nRem.Mood: cheerful\nRam.Position: on the stairs\nRam.Mood: bored\nThread+: Who stole the ring?\nThread+: The storm is coming';
function world(...bodies) {
  const replies = [SCENE, ...bodies].flatMap((text, i) => { const m = message(hidden('World_Update', text), i), parsed = parseWorldReply(m.mes); return parsed ? worldReplyEntries(m, parsed, i * 2 + 1) : []; });
  const view = projectWorld(storedWorld({}), replies, { playerNames: ['Ari'] });
  return { ...view.scene, view, player: view.player, of: name => view.cast.find(person => person.name === name), here: view.cast.filter(person => person.present).map(person => person.name), threads: view.threads, left: view.droppedWorld };
}
const INN = 'Common Room, ground floor, Red Lion inn, Old Town';

test('world state: a line that says nothing changed changes nothing', () => {
  for (const line of ['Loc: Same as before', 'Loc: the same', 'Loc: unchanged', 'Loc: Common Room (unchanged)', 'Loc: still in the common room', 'Loc: Unknown', 'Wx: indoors, no change', 'Wx: same as before', 'Season: Autumn (unchanged)', 'Rem.Mood: unknown', 'Rem.Mood: same as before', 'Thread+: same', 'Ari.Condition: none']) {
    const now = world(line);
    assert.deepEqual([now.location, now.weather, now.season, now.of('Rem').mood, now.threads.length, now.player.condition || '', now.left], [INN, 'Light rain', 'Autumn', 'cheerful', 2, '', 0], line);
  }
  assert.equal(world('Ari.Condition: soaked', 'Ari.Condition: normal').player.condition, '');
});

test('world state: a move, a time and a day in other words', () => {
  for (const [line, place] of [['Loc: Common Room, Red Lion inn → Cellar, Red Lion inn', 'Cellar, Red Lion inn'], ['Loc: from the common room to the kitchen', 'Kitchen'], ['| Loc | Kitchen |', 'Kitchen'], ['<Loc>Kitchen</Loc>', 'Kitchen'], ['Loc: Kitchen; Clock: 10:00', 'Kitchen'], ['Loc: Arlen Vale → Red Lion → Kitchen', 'Arlen Vale → Red Lion → Kitchen']]) assert.equal(world(line).location, place, line);
  for (const [line, clock] of [['Clock: quarter to ten', '09:45'], ['Clock: half past nine', '09:30'], ['Clock: 9 in the evening', '21:00'], ["Clock: nine o'clock at night", '21:00'], ["Clock: eight o'clock", '20:00'], ['Clock: +20 minutes', '09:30'], ['Clock: 20 minutes later', '09:30'], ['Clock: an hour and a half later', '10:40'], ['Clock: two hours later', '11:10'], ['Clock: half an hour later', '09:40'], ['Clock: 09:10 → 09:45', '09:45']]) assert.equal(world(line).clock, clock, line);
  const night = world('Clock: 23:50', 'Clock: 20 minutes later');
  assert.deepEqual([night.clock, night.date], ['00:10', 'Tuesday, 15 Emberfall 812']);
  for (const line of ['Date: Tuesday', 'Date: 15 Emberfall', 'Date: Tuesday, 15 Emberfall', 'Date: next day']) assert.equal(world(line).date, 'Tuesday, 15 Emberfall 812', line);
  assert.equal(world('Date: Monday').date, 'Monday, 14 Emberfall 812');
  assert.equal(world('Date: 3 Frostmoon').date, '3 Frostmoon');
  assert.deepEqual([world('Scene: Kitchen').pace || '', world('Scene phase: 3').pace || ''], ['', '']);
});

test('world state: whose field it is, with or without the dot, and "everyone" is nobody new', () => {
  for (const line of ['Rem Mood: angry', "Rem's Mood: angry", 'Rem - Mood: angry', 'Rem: Mood: angry', '| Rem.Mood | angry |', 'Rem.Mood: angry | Why: insulted', 'Rem.Mood: cheerful → angry']) assert.equal(world(line).of('Rem').mood, 'angry', line);
  for (const who of ['Everyone', 'Both', 'All', 'They', 'Rem and Ram']) { const now = world(`${who}.Mood: tense`); assert.deepEqual([now.view.cast.length, now.of('Rem').mood, now.of('Ram').mood], [2, 'tense', 'tense'], who); }
  const but = world('Everyone except Rem.Mood: tense');
  assert.deepEqual([but.view.cast.length, but.of('Rem').mood, but.of('Ram').mood], [2, 'cheerful', 'tense']);
});

test('world state: who comes and who goes', () => {
  for (const line of ['Rem left', 'Rem leaves the room', 'Rem: left', 'Exit: Rem', 'Rem.Offscreen: yes', 'Offscreen: Rem', 'Offscreen: everyone except Ram']) assert.deepEqual(world(line).here, ['Ram'], line);
  for (const [line, note] of [['Offscreen: Rem → kitchen', 'kitchen'], ['Rem.Offscreen: kitchen', 'kitchen']]) assert.equal(world(line).of('Rem').note, note, line);
  assert.deepEqual(world('Offscreen: everyone').here, []);
  for (const line of ['Entered: Otto', 'Arrived: Otto', 'Present: Rem, Ram, Otto', 'Cast: Rem, Ram and Otto']) assert.deepEqual(world(line).here, ['Rem', 'Ram', 'Otto'], line);
  assert.deepEqual(world('Offscreen: Rem = kitchen', 'Returned: Rem').here, ['Rem', 'Ram']);
});

test('world state: open threads by other labels, several at once, closed by their words', () => {
  for (const line of ['Thread+: 1. A letter; 2. A knife', 'Thread+: A letter | A knife']) assert.deepEqual(world(line).threads.slice(2), ['A letter', 'A knife'], line);
  assert.deepEqual(world('New thread: A letter').threads.slice(2), ['A letter']);
  for (const line of ['Thread closed: #1', 'Thread resolved: Who stole the ring?', 'Closed thread: #1']) assert.deepEqual(world(line).threads, ['The storm is coming'], line);
  assert.deepEqual(world('Thread-: the storm').threads, ['Who stole the ring?']);
  assert.deepEqual(world('Thread-: all').threads, []);
});

const WOUND = 'Left arm: injured | bleeding | cut by a scythe\nRight leg: light | none | bruised\nResource+: Mana 60/100\nResource+: Stamina 80/100';
function body(...bodies) {
  const replies = [WOUND, ...bodies].flatMap((text, i) => { const m = message(hidden('Body_Update', text), i), parsed = parseBodyReply(m.mes, { names: ['Kei'] }); return parsed ? bodyReplyEntries(m, parsed, i * 2 + 1) : []; });
  const view = projectBody(storedBody({}), replies), of = id => { const part = [...view.regions, ...view.organs].find(item => item.id === id); return [part.severity, part.conditions.join(), part.note]; };
  return { of, arm: of('left_arm'), view, amount: label => view.trackers.find(item => item.label === label).value, left: view.dropped, history: bodyHistory(replies) };
}

test('body state: the level, the conditions and the look, whichever way they are told apart', () => {
  for (const line of ['Left arm: light, healing, scab', 'Left arm: light; healing; scab', 'Left arm: light (healing) - scab', 'Left arm (light): healing, scab', 'Left arm - light - healing - scab', 'Left arm | light | healing | scab', '| Left arm | light | healing | scab |', 'Left arm = light | healing | scab', 'Left arm: Level: light | Conditions: healing | Note: scab', '1. Left arm: light | healing | scab', 'L. arm: light | healing | scab', 'Left arm/hand: light | healing | scab', 'Kei.Left arm: light | healing | scab', "Kei's left arm: light | healing | scab"]) assert.deepEqual(body(line).arm, ['light', 'healing', 'scab'], line);
  assert.deepEqual(body('Left arm: injured, bandaged | wrapped in linen').arm, ['injured', 'bandaged', 'wrapped in linen']);
  assert.deepEqual(body('Left arm: injured | deep gash').arm, ['injured', '', 'deep gash']);
  // Somebody else's arm is not this one.
  for (const line of ["Rem's left arm: severe | bleeding | cut", 'Rem.Left arm: severe | bleeding | cut']) { const { arm, left } = body(line); assert.deepEqual([arm, left], [['injured', 'bleeding', 'cut by a scythe'], 1], line); }
});

test('body state: a line without a level keeps the one on record, and "same" keeps the rest', () => {
  for (const [line, arm] of [['Left arm: healing', ['injured', 'healing', 'cut by a scythe']], ['Left arm: bleeding stopped', ['injured', '', 'cut by a scythe']], ['Left arm: no longer bleeding | bandaged', ['injured', 'bandaged', 'cut by a scythe']], ['Left arm: unchanged', ['injured', 'bleeding', 'cut by a scythe']], ['Left arm: injured | same | same', ['injured', 'bleeding', 'cut by a scythe']], ['Left arm: injured | unchanged | bandaged now', ['injured', 'bleeding', 'bandaged now']], ['Left arm: amputated', ['lost', '', 'amputated']], ['Left arm: mild | burn | red', ['light', 'burn', 'red']]]) { const now = body(line); assert.deepEqual([now.arm, now.left], [arm, 0], line); }
  // On a part that was well, a break is an injury.
  assert.deepEqual(body('Right arm: fractured').of('right_arm'), ['injured', 'fracture', 'fractured']);
  assert.deepEqual(body('Left arm: bleeding stopped').history.at(-1).was, ['bleeding']);
  assert.deepEqual(body('Left arm: unchanged').history.length, 2);
});

test('body state: the whole body, and parts under their everyday names', () => {
  const well = body('Whole body: healthy');
  assert.deepEqual([well.arm[0], well.of('right_leg')[0], well.of('head')[0]], ['healthy', 'healthy', 'unassessed']);
  // How someone is on the whole heals no part of them.
  const awake = body('Condition: healthy | none | awake again');
  assert.deepEqual([awake.arm[0], awake.left], ['injured', 0]);
  const fell = body('Whole body: light | none | bruised all over');
  assert.deepEqual([fell.arm[0], fell.of('head')], ['injured', ['light', '', 'bruised all over']]);
  for (const [word, id] of [['Left ear', 'head'], ['Throat', 'head'], ['Lip', 'head'], ['Collarbone', 'thorax'], ['Groin', 'stomach'], ['Left thumb', 'left_arm']]) assert.equal(body(`${word}: injured | none | hit`).of(id)[2], 'hit', word);
  for (const line of ['No injuries', 'Nothing changed', 'None', 'Unhurt']) assert.equal(body(line).left, 0, line);
});

test('body state: a resource in words', () => {
  for (const [said, mana] of [['depleted', 0], ['empty (Shamak)', 0], ['fully restored', 100], ['half', 50], ['spent 20', 40], ['recovered 10', 70], ['reduced by 20', 40], ['down to 40', 40], ['40 of 100', 40], ['40 out of 100', 40], ['same', 60]]) { const now = body(`Mana: ${said}`); assert.deepEqual([now.amount('Mana'), now.left], [mana, 0], said); }
  for (const line of ['Mana 40/100', 'Mana -20', 'Mana (magic): 40/100', 'Mana: 40/100 | Stamina: 60/100']) assert.equal(body(line).amount('Mana'), 40, line);
  assert.equal(body('Mana: 40/100 | Stamina: 60/100').amount('Stamina'), 60);
  assert.equal(body('Mana: low').left, 1);
  assert.equal(body('New resource: Focus 10/20').amount('Focus'), 10);
});

test('body state: the treatment and the protective gear written by hand reach the story, and only then', () => {
  const plain = { regions: [{ id: 'left_arm', severity: 'injured', conditions: ['bleeding'], note: 'cut' }], organs: [], trackers: [], armor: [] };
  assert.doesNotMatch(bodyPrompt(plain, { user: 'Kei' }), /Treatment|gear/);
  const told = bodyPrompt({ ...plain, regions: [{ ...plain.regions[0], treatment: 'stitched; wrapped in linen' }, { id: 'head', severity: 'healthy', conditions: [], note: '', treatment: 'old salve' }], armor: [{ id: 'a', name: 'Oak shield', slot: 'left_arm', condition: 40, max: 80, notes: 'split rim' }, { id: 'b', name: 'Cap', slot: 'head', condition: 10, max: 10, notes: '' }] }, { user: 'Kei' });
  assert.match(told, /\nTreatment so far: Left arm: stitched, wrapped in linen\nProtective gear: Oak shield \(Left arm; 50% intact; split rim\), Cap \(Head\)\n<\/Current_Body>/);
  assert.equal(parseBodyReply(hidden('Body_Update', 'Protective gear: Oak shield (Left arm; 50% intact)')), null);
});

const LEARNED = 'Learned: Shamak | Type: Spell | Level: Novice | Does: black mist | Cost: 20 mana | Known to: Rem\nLearned: Return by Death | Type: Curse | Does: back in time | Known to: only Ari';
function abilities(body) {
  const replies = [LEARNED, body].flatMap((text, i) => { const m = message(hidden('Abilities_Update', text), i); return abilitiesReplyEntries(m, parseAbilitiesReply(m.mes), i * 2 + 1); });
  const view = projectAbilities([], replies, { playerNames: ['Ari'], presentAt: () => ['Rem', 'Ram', 'Otto'] });
  const one = name => view.items.find(item => item.name === name);
  return { names: view.items.map(item => item.name), one, shamak: one('Shamak') ?? {}, left: view.dropped };
}

test('abilities: a use is a use however the line is put, and everyone named saw it', () => {
  for (const line of ['Used: Shamak | Seen by: Rem, Ram', 'Used - Shamak | Seen by: Ram', 'Used | Shamak | Seen by: Ram', '| Used | Shamak | Ram | to flee |', '1. Used: Shamak | Seen by: Ram', 'Shamak: used | Seen by: Ram', 'Shamak used | Seen by: Ram', 'Shamak (used) | Seen by: Ram', 'Shamak was used on the thief | Seen by: Ram', 'Ability used: Shamak | Seen by: Ram', 'Spell cast: Shamak | Seen by: Ram', 'Casts: Shamak | Seen by: Ram', 'Ari used: Shamak | Seen by: Ram', 'Ari used Shamak on the thief | Seen by: Ram', 'Used Shamak | Seen by: Ram', 'Used: Shamak x2 | Seen by: Ram', 'Used: Shamak twice | Seen by: Ram', 'Used: [Shamak] | Seen by: [Ram]', 'Used: Spell: Shamak | Seen by: "Ram"', 'Used: Shamak then he ran | Seen by: Ram from afar', 'Used: Shamak, Seen by: Ram, Why: to flee', 'Tried: Shamak | Seen by: Ram | Why: it failed', 'Used:\n- Shamak | Seen by: Ram']) {
    const { shamak, left } = abilities(line);
    assert.deepEqual([shamak.uses, shamak.knownBy, left], [1, ['Rem', 'Ram'], 0], line);
  }
  for (const line of ['Used: Shamak and Return by Death | Seen by: Otto', 'Used: Shamak, Return by Death on the thief | Seen by: Otto']) { const { one, shamak, left } = abilities(line); assert.deepEqual([shamak.uses, one('Return by Death').uses, one('Return by Death').knownBy, left], [1, 1, ['Otto'], 0], line); }
  assert.equal(abilities('Used: Shamak | Effect: blinded the thief | Seen by: Ram').shamak.lastUse.why, 'blinded the thief');
  assert.equal(abilities('Used: Shamak (Spell) | Seen by: Ram').shamak.lastUse.why, undefined);
  assert.equal(abilities('Used: Foo and Bar | Seen by: Ram').left, 1);
});

test('abilities: whoever could not see it, or only may have, does not know of it', () => {
  for (const line of ['everyone except Otto', 'everyone but Otto', 'everyone present except Otto', 'all besides Otto', 'Ram, Otto (asleep)', 'Ram, Otto?', 'Ram, Otto (maybe)', 'Ram, possibly Otto', 'Ram, Otto (only suspects)']) assert.deepEqual(abilities(`Used: Shamak | Seen by: ${line}`).shamak.knownBy, ['Rem', 'Ram'], line);
  for (const line of ['everyone', 'everyone present', 'all three', 'Rem and everyone nearby', 'Rem, Ram, and Otto']) assert.deepEqual(abilities(`Used: Shamak | Seen by: ${line}`).shamak.knownBy, ['Rem', 'Ram', 'Otto'], line);
  for (const line of ['same as before', 'Unknown', 'nobody', 'no one', 'Ari']) assert.deepEqual(abilities(`Used: Shamak | Seen by: ${line}`).shamak.knownBy, ['Rem'], line);
  for (const line of ['Revealed: Shamak | Otto', 'Known to: Shamak | Otto', 'Witnessed: Shamak | By: Otto', 'Shamak known to Otto', 'Shamak is now known to Otto', 'Shamak revealed to Otto', 'Shamak | Known to: Otto', 'Learned: Otto now knows of Shamak', 'Otto now knows about Shamak']) { const { shamak, names, left } = abilities(line); assert.deepEqual([shamak.knownBy, names.length, left], [['Rem', 'Otto'], 2, 0], line); }
});

test('abilities: a new one keeps its name and every part said of it', () => {
  for (const line of ['Learned: Huma | Type: Spell | Level: Novice | Does: ice shards', 'Learned: Huma | Spell | Novice | ice shards', '| Learned | Huma | Spell | Novice | ice shards |', 'Huma | Type: Spell | Level: Novice | Does: ice shards', 'Spell: Huma | Level: Novice | Does: ice shards', 'New spell: "Huma" | Type: Spell | Level: Novice | Does: ice shards', 'Learned:\n- Huma\nType: Spell\nLevel: Novice\nDoes: ice\nshards']) {
    const { one, left } = abilities(line), huma = one('Huma');
    assert.deepEqual([huma?.type, huma?.level, huma?.does, left], ['Spell', 'Novice', 'ice shards', 0], line);
  }
  for (const line of ['Learned: Huma, a spell of ice', 'Learned: Huma - a spell of ice', 'Ari learned Huma, a spell of ice']) { const { names, one } = abilities(line); assert.deepEqual([names.length, one('Huma')?.does], [3, 'a spell of ice'], line); }
  for (const line of ['Learned: Huma, Goa', 'Learned: Huma, Goa | Type: Spell', 'Learned: Huma; Goa | Type: Spell', 'Learned:\n- Huma\n- Goa', 'Learned:\n1. Huma: ice\n2. Goa: fire']) assert.deepEqual(abilities(line).names.slice(2), ['Huma', 'Goa'], line);
  assert.equal(abilities('Learned: Huma | Range: 10 m | Cooldown: 1 day | Limitations: not indoors').one('Huma').limits, 'Range: 10 m\nCooldown: 1 day\nnot indoors');
  // Names that only look like a wording stay names.
  for (const name of ['Knows of Doom', 'Path to Ruin', 'Dance of the Dead, Third Step', 'Cast Iron Body', 'Lost Whisper', 'Smoke and Mirrors', 'Water Breathing: First Form', 'High Level: a thing']) assert.equal(abilities(`Learned: ${name} | Type: Spell | Does: x`).names[2], name, name);
});

test('abilities: a change reaches the part it names, and "same as before" changes nothing', () => {
  for (const line of ['Changed: Shamak | Level: Novice → Adept', 'Changed: Shamak: Novice → Adept', 'Changed: Shamak from Novice to Adept', 'Improved: Shamak to Adept', 'Improved: Shamak (Novice → Adept)', 'Improved: Shamak | Level up to Adept', 'Level up: Shamak | Adept', 'Shamak | Level: Adept', 'Shamak: Level: Adept', 'Changed: Shamak, Level: Adept', 'Changed: Shamak level: Adept', "Shamak's level is now Adept"]) { const { shamak, names, left } = abilities(line); assert.deepEqual([shamak.level, shamak.cost, names.length, left], ['Adept', '20 mana', 2, 0], line); }
  const same = abilities('Changed: Shamak | Cost: same | Level: unchanged');
  assert.deepEqual([same.shamak.level, same.shamak.cost, same.left], ['Novice', '20 mana', 0]);
  assert.equal(abilities('Changed: Shamak | Level: +1').shamak.level, 'Novice');
  assert.equal(abilities('Changed: Shamak | Level: Rank 3\nChanged: Shamak | Level: +1').shamak.level, 'Rank 4');
  assert.deepEqual(abilities('Changed: Shamak → El Shamak').names, ['El Shamak', 'Return by Death']);
  for (const line of ['Shamak: sealed until dawn', 'Shamak | Status: sealed by the collar', 'Shamak has been sealed by the collar']) { const { shamak, left } = abilities(line); assert.deepEqual([shamak.sealed, left], [true, 0], line); }
  for (const line of ['No ability used', 'None used this reply', 'Nothing new', 'Used: nothing this time', 'Used: no abilities', 'Ari has no abilities', '| Action | Ability | Seen by | Why |\n|---|---|---|---|']) { const { shamak, names, left } = abilities(line); assert.deepEqual([shamak.uses, names.length, left], [undefined, 2, 0], line); }
  for (const line of ['Rem used: Shamak', 'Rem learned Huma', 'Note: Shamak drained his gate']) { const { shamak, names, left } = abilities(line); assert.deepEqual([shamak.uses, names.length, left], [undefined, 2, 1], line); }
});
