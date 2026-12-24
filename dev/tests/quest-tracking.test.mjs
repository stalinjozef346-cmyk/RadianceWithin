// Quests that the story keeps by itself: reading a reply's Quests_Update, the
// journal it leads to, swipes, the author's own changes, the page and the pop-up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findObjective, findQuest, OWN_GOAL, parseGoal, parseQuestsReply, projectQuests, questBond, questsPrompt, questsTracked, QUESTS_KEY } from '../extension/ui/quest-tracking.js';
import { attachQuests, createQuestsReader } from '../extension/native-quests.js';
import { getQuests, normalizeQuests, questDefaults, QUEST_LIMITS } from '../extension/ui/quest-model.js';
import { handleQuestAction, invalidateQuestTransientState, renderQuests, renderQuestHUD } from '../extension/ui/quest-state.js';
import { renderStoryReports, storyDefaults } from '../extension/ui/story-panels.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';
import { withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { renderWorldCard } from '../extension/host-world-card.js';
import { approveReport } from '../extension/story-runtime-approvals.js';
import { switchSystem } from '../extension/ui/system-switch.js';

const hidden = body => `She nods.\n<!--\n<Quests_Update>\n${body}\n</Quests_Update>\n-->`;
const reply = (body, date, extra = {}) => ({ is_user: false, send_date: date, swipe_id: 0, mes: hidden(body), ...extra });
const me = mes => ({ is_user: true, mes });
// Replies at 1, 3, 5… with the player's turns between them.
const chatOf = (...bodies) => bodies.flatMap((body, n) => [me('…'), reply(body, `d${n}`)]);
const journal = (chat, stored = [], options = {}) => projectQuests(stored, createQuestsReader()(chat), { playerNames: ['Subaru'], ...options });
const goals = quest => quest.objectives.map(item => `${item.text} ${item.current}/${item.target}`);
const texts = quest => quest.log.map(entry => entry.text);

const LAUNDRY = "Offered: Help Rem with the laundry | Type: Task | From: Rem | Goal: Sheets hung on the lines 0/3 | Goal: Wash the used linen 0/1 | Reward: not said | Where: Rear grounds | Due: Before lunch | About: Rem asked for a second pair of hands.";

test('a quest is offered, taken on, moved and finished by the story alone', () => {
  const chat = chatOf(LAUNDRY,
    'Accepted: Help Rem with the laundry (Subaru said deal)',
    "Progress: Help Rem with the laundry | Goal: Sheets hung on the lines 2/3 | Why: two sheets are up",
    'Progress: Help Rem with the laundry | Goal: Sheets hung on the lines 3/3 | Goal: Wash the used linen: done',
    'Completed: Help Rem with the laundry | Reward: a slice of cake, received | Why: all of it is drying');
  const at = n => journal(chat.slice(0, n * 2)).records[0];
  assert.deepEqual([at(1).status, at(1).kind, at(1).giver, at(1).location, at(1).deadline, at(1).reward.mode, at(1).description],
    ['offered', 'task', { kind: 'npc', name: 'Rem' }, 'Rear grounds', 'Before lunch', 'unspecified', 'Rem asked for a second pair of hands.']);
  assert.deepEqual(goals(at(1)), ['Sheets hung on the lines 0/3', 'Wash the used linen 0/1']);
  assert.equal(at(2).status, 'active');
  assert.deepEqual(goals(at(3)), ['Sheets hung on the lines 2/3', 'Wash the used linen 0/1']);
  assert.equal(at(4).status, 'ready');
  assert.deepEqual([at(5).status, at(5).reward], ['completed', { mode: 'specified', text: 'a slice of cake', received: true }]);
  // Every change keeps its message and its reason, newest last; the id never changes.
  assert.deepEqual(at(5).log.map(entry => entry.at), [2, 4, 6, 8, 10]);
  assert.deepEqual(texts(at(5)), ['Offered', 'Taken on', 'Sheets hung on the lines 2/3', 'Sheets hung on the lines 3/3. Done: Wash the used linen', 'Completed. Reward received']);
  assert.equal(at(5).log[2].reason, 'two sheets are up');
  assert.equal(at(1).id, at(5).id);
  assert.equal(journal(chat).lastUpdate, 10);
  assert.deepEqual(journal(chat).events, []);
  // The records are exactly what the workspace accepts and saves.
  assert.deepEqual(normalizeQuests(journal(chat).records, { strict: true }), journal(chat).records);
});

test('goals are read however a reply counts them', () => {
  for (const [raw, expected] of [
    ['Goblins defeated 3/5', { text: 'Goblins defeated', current: 3, target: 5 }], ['Goblins defeated: 3 of 5', { text: 'Goblins defeated', current: 3, target: 5 }],
    ['Goblins defeated (3/5)', { text: 'Goblins defeated', current: 3, target: 5 }], ['Wolves 1,000/5,000', { text: 'Wolves', current: 1000, target: 5000 }],
    ['Goblins 7/5', { text: 'Goblins', current: 5, target: 5 }], ['Goblins +1', { text: 'Goblins', add: 1 }], ['Find the cat (done)', { text: 'Find the cat', done: true }],
    ['Find the cat ✓', { text: 'Find the cat', done: true }], ['Return it: not done', { text: 'Return it', current: 0 }], ['Find the cat', { text: 'Find the cat' }],
    // In a new request this is only how the goal is put.
    ['Get the washing done', { text: 'Get the washing done' }], ['none', null], ['', null],
  ]) assert.deepEqual(parseGoal(raw), expected, raw);
  assert.deepEqual(parseGoal('Wash the linen done', true), { text: 'Wash the linen', done: true });
  assert.deepEqual(parseGoal('0/0'), { text: '0/0' });
});

test('messy lines still count: marks, quotes, other words, fields on their own lines, other verbs', () => {
  const chat = chatOf(
    `**Accepted:** "Kill 5 goblins" | From: Northbridge Adventurers' Guild | Goal: Goblins defeated in Blue Forest 0/5 | Reward: 5 gold`,
    '- Progress: Kill 5 goblins: goblins slain 3/5 (ambush at the ford)',
    'Progress: kill the 5 goblins. | 4/5',
    'Started quest: Learn to read\nFrom: Subaru\nGoal: Learn the I letters 4/46\nAbout: He cannot read the script here.',
    'Done: Kill 5 goblins | Reward: received');
  const view = journal(chat), goblins = view.records.find(quest => /goblins/.test(quest.title)), read = view.records.find(quest => /read/.test(quest.title));
  assert.equal(view.records.length, 2);
  assert.deepEqual([goblins.kind, goblins.giver.kind, goblins.status, goals(goblins)[0]], ['quest', 'guild', 'completed', 'Goblins defeated in Blue Forest 5/5']);
  assert.deepEqual(goblins.reward, { mode: 'specified', text: '5 gold', received: true });
  assert.equal(goblins.log[1].reason, 'ambush at the ford');
  assert.deepEqual([read.giver.name, read.status, goals(read)[0], read.description], [OWN_GOAL, 'active', 'Learn the I letters 4/46', 'He cannot read the script here.']);
  assert.equal(view.dropped, 0);
});

test('nothing is made up: example lines, unknown quests, repeated counts and empty blocks change nothing', () => {
  const chat = chatOf(LAUNDRY.replace('Offered', 'Accepted'),
    'Offered: Title | Type: Quest, Task or Chore | From: who asks | Goal: what to do 0/1 | Reward: what was promised\nAccepted: Title (how Subaru agreed)',
    'Progress: Slay the dragon | Goal: Dragons slain 1/1',
    'Progress: Help Rem with the laundry | Goal: Sheets hung on the lines 2/3 | Why: two are up',
    // Restated without a reason, or accepted a second time: the count stays.
    'Accepted: Help Rem with the laundry | From: Rem | Goal: Sheets hung on the lines 0/3',
    'Progress: Help Rem with the laundry | Goal: Sheets hung on the lines 0/3',
    'No changes.');
  const view = journal(chat);
  assert.equal(view.records.length, 1);
  assert.deepEqual(goals(view.records[0]), ['Sheets hung on the lines 2/3', 'Wash the used linen 0/1']);
  assert.deepEqual(texts(view.records[0]), ['Taken on', 'Sheets hung on the lines 2/3']);
  assert.deepEqual(view.events, [{ kind: 'unknown', at: 6, name: 'Slay the dragon' }]);
  assert.equal(view.dropped, 3);
  // With a reason, a count can go down again.
  const down = journal([...chat, me('…'), reply('Progress: Help Rem with the laundry | Goal: Sheets hung on the lines 1/3 | Why: the wind tore one off', 'z')]);
  assert.equal(goals(down.records[0])[0], 'Sheets hung on the lines 1/3');
  assert.equal(parseQuestsReply('Just a story.'), null);
  assert.equal(parseQuestsReply(hidden('none')), null);
});

test('one request stays one entry, and a job done once can come back', () => {
  const same = journal(chatOf(LAUNDRY, "Offered: Help Rem with laundry | From: Rem | Goal: Sheets hung 0/3 | Reward: tea and cake", 'Offered: Help Ram in the kitchen | From: Ram | Goal: Peel the potatoes 0/20'));
  assert.deepEqual(same.records.map(quest => quest.title), ['Help Ram in the kitchen', 'Help Rem with the laundry']);
  assert.equal(same.records[1].reward.text, 'tea and cake');
  // Alike titles from different people, or for different people, are different requests.
  const letters = journal(chatOf('Offered: Deliver a letter to Ram | From: Rem | Goal: Letter delivered 0/1', 'Offered: Deliver a letter to Emilia | From: Rem | Goal: Letter delivered 0/1'));
  assert.equal(letters.records.length, 2);
  // Done, failed and turned down stay as they are until taken up again; a repeat of a done job is new.
  const bounty = "| From: Adventurers' Guild | Goal: Goblins defeated 0/5 | Reward: 5 gold";
  const again = journal(chatOf(`Accepted: Kill 5 goblins ${bounty}`, 'Completed: Kill 5 goblins | Reward: received', 'Accepted: Kill 5 goblins', `Offered: Kill 5 goblins ${bounty}`, 'Progress: Kill 5 goblins | Goal: Goblins defeated 2/5'));
  assert.deepEqual(again.records.map(quest => [quest.status, goals(quest)[0]]), [['active', 'Goblins defeated 2/5'], ['completed', 'Goblins defeated 5/5']]);
  assert.notEqual(again.records[0].id, again.records[1].id);
  const back = journal(chatOf(LAUNDRY, 'Declined: Help Rem with the laundry (he is too tired)', 'Progress: Help Rem with the laundry | Goal: Sheets hung on the lines 1/3', 'Accepted: Help Rem with the laundry (he changed his mind)'));
  assert.deepEqual([back.records[0].status, texts(back.records[0]), goals(back.records[0])[0]], ['active', ['Offered', 'Turned down', 'Taken up again'], 'Sheets hung on the lines 0/3']);
});

test('terms can change, goals can be added, and rewards are only marked received when the story says so', () => {
  const chat = chatOf(LAUNDRY.replace('Reward: not said', 'Reward: 5 gold on completion'),
    'Accepted: Help Rem with the laundry', 'Updated: Help Rem with the laundry | Reward: 8 gold | Due: Before dinner | Goal: Fold everything 0/1 | Why: it is more than she thought',
    'Completed: Help Rem with the laundry | Reward: not received yet', 'Rewarded: Help Rem with the laundry (she pays in the evening)');
  const before = journal(chat.slice(0, 6)).records[0];
  assert.deepEqual([before.reward.text, before.deadline, goals(before).at(-1)], ['8 gold', 'Before dinner', 'Fold everything 0/1']);
  assert.match(before.log.at(-1).text, /^Changed: deadline, reward\. New goal: Fold everything$/);
  assert.equal(journal(chat.slice(0, 8)).records[0].reward.received, false);
  assert.deepEqual(journal(chat).records[0].reward, { mode: 'specified', text: '8 gold', received: true });
  assert.equal(journal(chatOf(LAUNDRY.replace('not said', 'none'))).records[0].reward.mode, 'none');
  // The request said again in other words is kept, but is not a change to tell about.
  const said = journal(chatOf(LAUNDRY, 'Updated: Help Rem with the laundry | About: She would like company. | Why: they spoke of it again')).records[0];
  assert.deepEqual([said.description, texts(said)], ['She would like company.', ['Offered']]);
});

test('several lines about one quest in one reply become one entry in its history', () => {
  const view = journal(chatOf(LAUNDRY, 'Accepted: Help Rem with the laundry (They shook on it.)\nUpdated: Help Rem with the laundry | Reward: an apple tart | Why: she offered it\nProgress: Help Rem with the laundry | Goal: Sheets hung on the lines 3/3 | Goal: Wash the used linen 1/1\nCompleted: Help Rem with the laundry'));
  assert.deepEqual(view.records[0].log, [{ at: 2, text: 'Offered' }, { at: 4, text: 'Taken on. Changed: reward. Sheets hung on the lines 3/3. Done: Wash the used linen. Completed', reason: 'They shook on it. she offered it' }]);
  assert.equal(view.records[0].reward.received, false);
});

test('a chore needs no reward, and shows how it changed the bond with whoever asked', () => {
  invalidateQuestTransientState();
  const CHORE = 'Accepted: Sweep the hall | Type: Chore | From: Rem | Goal: Hall swept 0/1';
  const quests = chatOf(CHORE, 'Completed: Sweep the hall | Reward: Rem\'s gratitude and trust | Why: spotless');
  const open = journal(quests.slice(0, 2)).records[0], done = journal(quests).records[0];
  assert.deepEqual([open.kind, open.reward, done.status, done.reward.mode], ['chore', { mode: 'none', text: '', received: false }, 'completed', 'none']);
  assert.deepEqual(normalizeQuests([done], { strict: true }), [done]);
  // Something promised for it after all is a reward like any other.
  assert.deepEqual(journal(chatOf(CHORE, 'Updated: Sweep the hall | Reward: an apple tart')).records[0].reward, { mode: 'specified', text: 'an apple tart', received: false });
  assert.deepEqual(journal(chatOf(LAUNDRY, 'Updated: Help Rem with the laundry | Type: Chore')).records[0].kind, 'chore');
  for (const text of ['her trust', 'thanks', "Rem's sincere gratitude and respect"]) assert.equal(journal(chatOf(CHORE.replace('Chore', 'Task') + ` | Reward: ${text}`)).records[0].reward.mode, 'none', text);
  for (const text of ['a favour owed', 'a trust fund', "Rem's respect and 5 gold"]) assert.equal(journal(chatOf(CHORE + ` | Reward: ${text}`)).records[0].reward.text, text);
  // Every change in the message that ended it counts, and earlier ones that name it; other days do not.
  const move = (at, field, applied, reason) => ({ at, kind: 'change', field, requested: applied, applied, reason });
  const people = [{ name: 'Rem', values: {}, log: [move(2, 'Affection', 1, 'he made her laugh'), move(2, 'Trust', 1, 'he started sweeping the halls'), move(4, 'Trust', 1.5, 'the hall is spotless'), move(4, 'Tension', -1, 'he kept his word'), move(6, 'Trust', -2, 'he lied')] },
    { name: 'Ram', values: {}, log: [move(4, 'Trust', 1, 'she saw it')] }];
  assert.deepEqual(questBond(done, people), { name: 'Rem', fields: [{ field: 'Trust', sum: 2.5 }, { field: 'Tension', sum: -1 }], reasons: ['he started sweeping the halls', 'the hall is spotless', 'he kept his word'] });
  assert.equal(questBond({ ...done, giver: { kind: 'other', name: OWN_GOAL } }, people), null);
  assert.equal(questBond(done, []), null);
  // The window's cards say nothing about bonds: those are in the bar under the reply.
  const draw = quest => { invalidateQuestTransientState(); return renderQuestHUD({ nativeMode: true, values: { 'questState.records': [quest], 'bonds.people': people } }); };
  assert.match(draw(open), /Chore<\/span>/);
  handleQuestAction('quest:filter', { dataset: { view: 'hud:quests', filter: 'history' } }, { state: {}, render() {} });
  assert.doesNotMatch(renderQuestHUD({ nativeMode: true, values: { 'questState.records': [done], 'bonds.people': people } }), /Trust|feels about you/);
  // The page reads the bonds itself: the open chore says what it can do, a done one what it did.
  const values = { ...questDefaults, 'questState.records': [open], 'bonds.people': people, 'blockStack.order': ['world', 'bonds', 'quests'], 'blockFields.bonds': [{ label: 'Trust', type: 'meter', max: 100, start: 30 }, { label: 'Tension', type: 'meter', max: 100, start: 10 }] };
  invalidateQuestTransientState();
  const page = next => renderQuests({ nativeMode: true, host: { quests: { replies: [], user: 'Subaru' }, bonds: { replies: [], user: 'Subaru' } }, values: { ...values, ...next } });
  assert.match(page({}), /How <bdi>Rem<\/bdi> feels about you<\/span><strong>Trust \+1<\/strong>/);
  assert.match(page({ 'bonds.people': [] }), /No reward, just helping out[^]*?Bond<\/span><p>Helping out can change how <bdi>Rem<\/bdi> feels about you\./);
  assert.doesNotMatch(page({ 'bonds.people': [], 'bonds.tracking': false }), /Helping out can change/);
  handleQuestAction('quest:filter', { dataset: { view: 'page', filter: 'history' } }, { state: {}, render() {} });
  assert.match(page({ 'questState.records': [done] }), /How <bdi>Rem<\/bdi> feels about you<\/span><strong>Trust \+2\.5, Tension −1<\/strong><p>he started sweeping the halls\. the hall is spotless\. he kept his word\.<\/p>/);
  // The story hears about chores always, and about feelings only while Bonds is tracked.
  assert.match(questsPrompt(journal(quests.slice(0, 2)), { user: 'Subaru', bonds: true }), /\[in progress, chore\] from Rem[^]*Reward: none[^]*Chore for everyday help[^]*report what moved in Bonds_Update as well/);
  assert.doesNotMatch(questsPrompt(journal([]), { user: 'Subaru' }), /Bonds_Update/);
});

test('names and goals are matched by what they say, never by a guess between two', () => {
  const quests = normalizeQuests([
    { id: 'a', kind: 'quest', title: 'Hunt wolves in the north', giver: { kind: 'npc', name: 'Otto' }, status: 'active', objectives: [{ id: 'g1', text: 'Wolves', current: 0, target: 3 }], reward: { mode: 'none' } },
    { id: 'b', kind: 'quest', title: 'Hunt wolves in the south', giver: { kind: 'npc', name: 'Otto' }, status: 'active', objectives: [{ id: 'g1', text: 'Wolves', current: 0, target: 3 }], reward: { mode: 'none' } }]);
  assert.equal(findQuest(quests, 'Hunt wolves'), null);
  assert.equal(findQuest(quests, 'wolves in the north').id, 'a');
  const list = [{ id: 'g1', text: 'Find the red key', current: 0, target: 1 }, { id: 'g2', text: 'Find the blue key', current: 0, target: 1 }, { id: 'g3', text: 'Wolves killed', current: 2, target: 5 }];
  assert.equal(findObjective(list, { text: 'Find the key' }), null);
  assert.equal(findObjective(list, { text: 'blue key' }).id, 'g2');
  assert.equal(findObjective(list, { text: 'Goal 1' }).id, 'g1');
  assert.equal(findObjective(list, { text: 'beasts slain', target: 5 }).id, 'g3');
  assert.equal(findObjective(list, { text: '' }), null);
});

test('any text a reply may hold leaves a journal the workspace can save', () => {
  let seed = 7;
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const bits = ['Offered', 'Accepted', 'Progress', 'Updated', 'Completed', 'Failed', 'Abandoned', 'Rewarded', ':', ' | ', '|', 'Goal: ', 'Reward: ', 'From: ', 'Due: ', 'x'.repeat(400), '3/5', '0/0', '9999999999/3', '(', ')', '"', '**', '<b>', '—', 'Rem', 'the cat', 'done', '\u202e', '\n', ' ', 'received', '+2', ';', '1.', '- '];
  for (let round = 0; round < 1500; round++) {
    const chat = chatOf(...Array.from({ length: 1 + random(4) }, () => Array.from({ length: 1 + random(24) }, () => bits[random(bits.length)]).join('')));
    const view = journal(chat);
    assert.deepEqual(normalizeQuests(view.records, { strict: true }), view.records);
    assert.equal(typeof questsPrompt(view), 'string');
  }
  // A full journal takes no more, and says so.
  const full = Array.from({ length: QUEST_LIMITS.records }, (_, n) => ({ id: `q${n}`, kind: 'task', title: `Errand number ${n}`, giver: { kind: 'npc', name: 'Rem' }, status: 'active', objectives: [{ id: 'g1', text: 'x', current: 0, target: 1 }], reward: { mode: 'none' } }));
  const view = journal(chatOf(LAUNDRY), full);
  assert.equal(view.records.length, QUEST_LIMITS.records);
  assert.equal(view.events.at(-1).kind, 'full');
  assert.ok(questsPrompt(view, { user: 'Subaru' }).length < 16000);
});

test('the prompt lists what is open and what is closed, and asks for a report every reply', () => {
  const empty = questsPrompt(journal([]), { user: 'Subaru' });
  assert.match(empty, /\(Nothing open\. If Subaru already has an open request, promise or goal from earlier in the story, record it now/);
  assert.match(empty, /Every reply, check: did someone ask Subaru for something/);
  assert.match(empty, /Never accept anything for Subaru/);
  assert.match(empty, /<!--\n<Quests_Update>\nOffered: Title[^]*<\/Quests_Update>\n-->/);
  const text = questsPrompt(journal(chatOf(LAUNDRY, "Accepted: Kill 5 goblins | From: Adventurers' Guild | Goal: Goblins defeated 1/5 | Reward: 5 gold", 'Accepted: Buy bread | From: Ram | Goal: Bread 0/1', 'Completed: Buy bread')), { user: 'Subaru' });
  assert.match(text, /- Kill 5 goblins \[in progress\] from Adventurers' Guild\n  Goals: Goblins defeated 1\/5\n  Reward: 5 gold\n- Help Rem with the laundry \[offered, not accepted yet\] from Rem\n  Goals: Sheets hung on the lines 0\/3; Wash the used linen 0\/1\n  Where: Rear grounds \| Due: Before lunch\n  About: Rem asked/);
  assert.match(text, /Closed: Buy bread \(completed\)/);
  assert.doesNotMatch(text, /record it now/);
  // What the prompt shows as an example is never read as a quest.
  assert.equal(journal([me('…'), { is_user: false, send_date: 'e', swipe_id: 0, mes: text }]).records.length, 0);
});

test('swipes and deleted replies count as shown, and the hidden block leaves the history', () => {
  const chat = chatOf(LAUNDRY, 'Accepted: Help Rem with the laundry');
  const read = createQuestsReader();
  assert.equal(projectQuests([], read(chat)).records[0].status, 'active');
  assert.equal(projectQuests([], read(chat, { skip: 3 })).records[0].status, 'offered');
  chat[3] = reply('Declined: Help Rem with the laundry', 'd1', { swipe_id: 1 });
  assert.equal(projectQuests([], read(chat)).records[0].status, 'abandoned');
  assert.equal(projectQuests([], read(chat.slice(0, 1))).records.length, 0);
  assert.ok(read(chat).every(entry => QUESTS_KEY.test(entry.key)));
  assert.equal(withoutHiddenBlocks(chat[1].mes).trim(), 'She nods.');
  // Only the character's replies are read.
  assert.equal(read([{ ...chat[1], is_user: true }, { ...chat[1], is_system: true, extra: { type: 'comment' } }]).length, 0);
});

function host(values) {
  const map = new Map(), slot = [], events = new Map();
  const on = (name, fn) => events.set(name, [...(events.get(name) || []), fn]);
  const types = ['GENERATION_STARTED', 'CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED'];
  const ctx = { chat: [], scope: 'A', name1: 'Subaru', eventTypes: Object.fromEntries(types.map(name => [name, name])), setExtensionPrompt(...args) { slot.push(args); },
    eventSource: { on, off(name, fn) { events.set(name, events.get(name).filter(item => item !== fn)); } } };
  let release = true;
  const config = { getContext: () => ctx, currentScope: () => ctx.scope, storage: { getItem: name => map.get(name) ?? null }, isReleaseSelected: async () => release };
  const save = next => map.set('A', JSON.stringify({ values: next }));
  save(values);
  return { ctx, slot, save, config, emit: async (event, ...args) => { for (const fn of events.get(event) ?? []) await fn(...args); }, setRelease: value => { release = value; }, listeners: () => [...events.values()].flat().length };
}
test('each story reply receives the journal while its block is in the stack and tracking is on', async () => {
  const values = { ...storyDefaults, ...questDefaults, 'questState.records': [] };
  const f = host({ ...values, 'questState.tracking': false }), quests = attachQuests(f.config);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  f.save({ ...values, 'blockStack.order': ['world'] }); await f.emit('GENERATION_STARTED', 'normal', {}, false);
  f.save(values);
  await f.emit('GENERATION_STARTED', 'normal', {}, true);
  await f.emit('GENERATION_STARTED', 'normal', { quiet_prompt: 'x' }, false);
  await f.emit('GENERATION_STARTED', 'impersonate', {}, false);
  f.setRelease(false); await f.emit('GENERATION_STARTED', 'normal', {}, false); f.setRelease(true);
  assert.equal(f.slot.length, 0);
  await f.emit('GENERATION_STARTED', undefined, {}, false);
  const [key, text, position, depth, scan] = f.slot.at(-1);
  assert.deepEqual([key, position, depth, scan], ['radiance-within:quests', 1, 0, false]);
  assert.match(text, /what Subaru has been asked to do/);
  assert.equal(await f.slot.at(-1)[6](), true);
  await f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal' });
  assert.equal(f.slot.at(-1)[1], '');
  f.ctx.chat.push(...chatOf(LAUNDRY));
  assert.equal(quests.view()['questState.records'][0].status, 'offered');
  assert.deepEqual([quests.view().questUpdate, quests.read().user, quests.read().latest], [2, 'Subaru', 2]);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.match(f.slot.at(-1)[1], /- Help Rem with the laundry \[offered/);
  // A swipe of that reply does not see the quest it offered.
  await f.emit('GENERATION_STARTED', 'swipe', {}, false);
  assert.doesNotMatch(f.slot.at(-1)[1], /Help Rem with the laundry/);
  // Switched off halfway: the text is withdrawn, and the pop-up has nothing of it.
  f.save({ ...values, 'questState.tracking': false }); quests.refresh();
  assert.equal(f.slot.at(-1)[1], '');
  assert.equal(quests.view(), null);
  f.ctx.scope = 'B';
  assert.equal(quests.view(), null);
  quests.dispose();
  assert.equal(f.listeners(), 0);
  assert.equal(questsTracked(null), false);
});

// A workspace open on a chat, as main.js binds it.
function workspace(chat, records = []) {
  const read = createQuestsReader(), toasts = [], modals = [];
  const state = { nativeMode: true, host: { storyUpdates: { reports: [] }, releaseStatus: { state: 'ready' }, get quests() { return JSON.parse(JSON.stringify({ replies: read(chat), latest: chat.length, user: 'Subaru' })); } },
    values: { ...freshChatState().values, 'questState.records': records } };
  const api = { state, changed() {}, render() {}, closeModal() {}, navigate() {}, modal(options) { modals.push(options); }, toast(message, options = {}) { toasts.push(options.error ? `ERROR ${message}` : message); } };
  // Presses the button a page drew, found by its focus key.
  const press = (suffix, action) => {
    const tag = [...renderQuests(state).matchAll(/<button[^>]*>/g)].map(match => match[0]).find(item => new RegExp(`data-focus-key="page:[^"]*${suffix}"`).test(item));
    assert.ok(tag, `no ${suffix} button`);
    const dataset = Object.fromEntries([...tag.matchAll(/data-([a-z-]+)="([^"]*)"/g)].map(match => [match[1].replace(/-(\w)/g, (_, c) => c.toUpperCase()), match[2]]));
    assert.equal(dataset.action, `quest:${action}`);
    handleQuestAction(dataset.action, { dataset }, api);
  };
  return { state, api, toasts, modals, press };
}
test('your own change keeps what the story did, once, even after a swipe', async () => {
  invalidateQuestTransientState();
  const chat = chatOf(LAUNDRY, 'Accepted: Help Rem with the laundry', 'Progress: Help Rem with the laundry | Goal: Sheets hung on the lines 1/3 | Why: one is up');
  const w = workspace(chat);
  assert.equal(getQuests(w.state)[0].status, 'active');
  assert.deepEqual(w.state.values['questState.records'], [], 'looking saves nothing');
  await null;
  w.press('g1:plus', 'progress');
  assert.deepEqual(w.toasts, ['Progress updated.']);
  await null;
  assert.equal(goals(getQuests(w.state)[0])[0], 'Sheets hung on the lines 2/3');
  assert.equal(goals(w.state.values['questState.records'][0])[0], 'Sheets hung on the lines 2/3');
  assert.equal(w.state.values['questState.absorbed'].length, 3);
  assert.equal(w.state.values['questState.records'][0].log.length, 3);
  // The saved values are valid as they are.
  const clean = validateValues(w.state.values, { nativeMode: true });
  assert.deepEqual([clean['questState.absorbed'], clean['questState.tailIndex'], clean['questState.records']], [w.state.values['questState.absorbed'], 5, w.state.values['questState.records']]);
  // The story goes on from there.
  chat.push(me('…'), reply('Progress: Help Rem with the laundry | Goal: Sheets hung on the lines 3/3', 'e1'));
  await null;
  assert.equal(goals(getQuests(w.state)[0])[0], 'Sheets hung on the lines 3/3');
  // The reply already taken in is swiped: only its new version counts.
  await null;
  chat.splice(6); chat[5] = reply('Progress: Help Rem with the laundry | Goal: Sheets hung on the lines 3/3 | Why: x\nOffered: Fetch the clothes pegs | From: Rem | Goal: Pegs fetched 0/1', 'd2', { swipe_id: 1 });
  assert.deepEqual(getQuests(w.state).map(quest => [quest.title, goals(quest)[0]]), [['Fetch the clothes pegs', 'Pegs fetched 0/1'], ['Help Rem with the laundry', 'Sheets hung on the lines 3/3']]);
  await null;
  assert.doesNotMatch(renderQuests(w.state), /was swiped after your last change/);
  // Accepting it on the page works on a quest only the story knows so far.
  handleQuestAction('quest:filter', { dataset: { view: 'page', filter: 'offered' } }, w.api);
  w.press(':accept', 'accept');
  assert.equal(w.toasts.at(-1), 'Quest accepted.');
  await null;
  assert.deepEqual(w.state.values['questState.records'].map(quest => quest.status), ['active', 'active']);
  assert.equal(w.toasts.some(text => /^ERROR/.test(text)), false);
});

test('switching off keeps the journal, the page says how tracking stands, and shows what the AI receives', async () => {
  invalidateQuestTransientState();
  const chat = chatOf(LAUNDRY, 'Progress: Slay the dragon | Goal: Dragons 1/1');
  const w = workspace(chat), page = renderQuests(w.state);
  // Only an offer is open, so that is what the journal opens on.
  assert.match(page, /data-filter="offered"[^>]*aria-pressed="true"/);
  assert.match(page, /Help Rem with the laundry/);
  assert.match(page, /Tracking this chat: last change in message 2\. Message 4 mentioned “Slay the dragon”, which is not in the journal/);
  assert.match(page, /<p class="qt-last-change"><strong>Message 2 · <bdi>Offered<\/bdi><\/strong><\/p>/);
  assert.equal(renderStoryReports('quests', { ...w.state, values: { ...w.state.values, 'storyReports.approvals': [] } }), '');
  await null;
  w.press('prompt', 'prompt');
  assert.match(w.modals[0].body, /- Help Rem with the laundry \[offered, not accepted yet\] from Rem/);
  w.press(':details', 'details');
  assert.match(w.modals[1].body, /<h3>What happened<\/h3><ol class="qt-changes"><li><strong>Message 2 · <bdi>Offered/);
  switchSystem(w.state, 'quests', false);
  assert.equal(w.state.values['questState.tracking'], false);
  await null;
  assert.equal(getQuests(w.state)[0].title, 'Help Rem with the laundry');
  chat.push(me('…'), reply('Accepted: Help Rem with the laundry', 'x1'));
  assert.equal(getQuests(w.state)[0].status, 'offered', 'off: what replies say does not count');
  // Back on, what was said meanwhile stays left out, and the next reply counts again.
  switchSystem(w.state, 'quests', true); await null;
  assert.equal(getQuests(w.state)[0].status, 'offered');
  chat.push(me('…'), reply('Accepted: Help Rem with the laundry', 'x2')); await null;
  assert.equal(getQuests(w.state)[0].status, 'active');
});

test('the pop-up tab counts and shows the story’s quests with the last change', () => {
  invalidateQuestTransientState();
  const records = journal(chatOf(LAUNDRY, "Accepted: Kill 5 goblins | From: Adventurers' Guild | Goal: Goblins defeated 1/5 | Reward: 5 gold", 'Progress: Kill 5 goblins | Goal: Goblins defeated 2/5 | Why: one more at the ford & bridge')).records;
  const data = { active: true, view: { scene: {}, cast: [] } }, scene = { blocks: [{ id: 'world' }, { id: 'quests' }] };
  const html = renderWorldCard(data, { tab: 'quests', scene, values: { 'questState.records': records, } });
  assert.match(html, /title="Quests &amp; Tasks: 1 ongoing, 1 offered"/);
  assert.match(html, /<span class="rp-tab-count" aria-label="1 ongoing, 1 offered">2<\/span>/);
  assert.match(html, /<strong>Message 6 · <bdi>Goblins defeated 2\/5<\/bdi><\/strong><span>one more at the ford &amp; bridge<\/span>/);
  // Details opens the card where it is: the request, the reward and everything that happened, newest first.
  const state = { nativeMode: true, values: { 'questState.records': records } }, draw = () => renderQuestHUD(state, { idPrefix: 'rw-hud-quests' });
  const closed = draw(), toggle = closed.match(/<button[^>]*data-focus-key="hud:rw-hud-quests:[^"]*:details"[^>]*>/)[0];
  assert.match(toggle, /data-action="quest:more"[^>]*aria-expanded="false"[^>]*aria-label="Details: Kill 5 goblins"/);
  assert.match(closed, /<span class="qt-meta-reward" title="Reward">[^]*?5 gold/);
  assert.doesNotMatch(closed, /What happened|data-action="quest:details"/);
  let drawn = 0;
  const click = () => handleQuestAction('quest:more', { dataset: { fold: toggle.match(/data-fold="([^"]*)"/)[1] } }, { state, render() { drawn++; }, changed() {}, toast(message) { throw new Error(message); } });
  click();
  assert.match(draw(), /aria-expanded="true"[^]*?<h3>What happened<\/h3><ol class="qt-changes"><li><strong>Message 6 · <bdi>Goblins defeated 2\/5<\/bdi><\/strong>[^]*?<li><strong>Message 4 · <bdi>Taken on<\/bdi><\/strong><\/li><\/ol>/);
  assert.match(draw(), /Hide details/);
  click();
  assert.equal(draw(), closed);
  assert.equal(drawn, 2);
  // With only an offer, the tab opens on it.
  invalidateQuestTransientState();
  assert.match(renderQuestHUD({ nativeMode: true, values: { 'questState.records': records.filter(quest => quest.status === 'offered') } }), /Help Rem with the laundry/);
});

test('older chats open with tracking on, a custom block with the new tag is renamed, and older approvals still work', () => {
  const old = freshChatState().values;
  for (const key of ['questState.tracking', 'questState.absorbed', 'questState.tailIndex', 'questState.tailKeys']) delete old[key];
  old['blockStack.custom'] = [{ id: 'mine', label: 'Mine', tag: 'Quests_Update', kind: 'fields', content: 'x', visibility: 'open' }];
  old['blockStack.order'] = [...old['blockStack.order'], 'mine'];
  const clean = validateValues(old, { nativeMode: true });
  assert.deepEqual([clean['questState.tracking'], clean['questState.absorbed'], clean['questState.tailIndex'], clean['questState.tailKeys']], [true, [], -1, []]);
  assert.equal(clean['blockStack.custom'][0].tag, 'Quests_Update_Custom');
  assert.throws(() => validateValues({ ...clean, 'questState.tailIndex': -4 }, { nativeMode: true }), /questState\.tailIndex/);
  assert.deepEqual(validateValues({ ...clean, 'questState.absorbed': ['nope', `q${'0'.repeat(16)}`] }, { nativeMode: true })['questState.absorbed'], [`q${'0'.repeat(16)}`]);
  // Progress approved from a requested update lands on top of the story's own reports.
  invalidateQuestTransientState();
  const w = workspace(chatOf("Accepted: Kill 5 goblins | From: Adventurers' Guild | Goal: Goblins defeated 2/5"));
  const row = { kind: 'quest', trackerWitness: true, sourceId: 'a'.repeat(32), revision: 'b'.repeat(64), field: 'Goblins defeated', value: '4/5', quote: 'Goblins defeated is 4/5.', index: 3, swipe: 0 };
  assert.equal(approveReport(w.state, row), true);
  assert.equal(goals(getQuests(w.state)[0])[0], 'Goblins defeated 4/5');
  assert.equal(getQuests(w.state).length, 1);
});

test('a goal recorded without a count takes the one it is reported with', () => {
  const job = goal => `Accepted: Deliver letters | From: Old Hale | Goal: ${goal}`, last = (...bodies) => { const [quest] = journal(chatOf(...bodies)).records; return [quest.status, goals(quest)[0]]; };
  for (const goal of ['Deliver three letters', 'Deliver three letters 0/1']) {
    assert.deepEqual(last(job(goal), 'Progress: Deliver letters | Goal: Deliver three letters 1/3'), ['active', 'Deliver three letters 1/3']);
    assert.deepEqual(last(job(goal), 'Progress: Deliver letters | Goal: Deliver three letters 1/3', 'In Progress: Deliver letters | Goal: Deliver three letters 3/3'), ['ready', 'Deliver three letters 3/3']);
    assert.deepEqual(last(job(goal), 'Progress: Deliver letters | Goal: Deliver three letters'), ['ready', 'Deliver three letters 1/1']);
  }
  // A share of the goal, of its own count or out of 100; "by 20%" in the goal's own words is not one.
  assert.deepEqual(last(job('Field cleared'), 'Progress: Deliver letters | Goal: Field cleared 50%'), ['active', 'Field cleared 50/100']);
  assert.deepEqual(last(job('Letters 0/4'), 'Progress: Deliver letters | Goal: Letters 50%'), ['active', 'Letters 2/4']);
  assert.deepEqual(last(job('Letters 0/4'), 'Progress: Deliver letters | Goal: Letters 100%'), ['ready', 'Letters 4/4']);
  assert.deepEqual(last(job('Get the price down by 20%'), 'Progress: Deliver letters | Goal: Get the price down by 20%'), ['ready', 'Get the price down by 20% 1/1']);
});

test('a part in brackets belongs to the title, a reason does not', () => {
  const rest = '| From: guild | Goal: Ring found 0/1', titles = view => view.records.map(quest => `${quest.title} ${quest.status}`);
  assert.deepEqual(titles(journal(chatOf(`Accepted: The Lost Ring (Part 1) ${rest}`, `Accepted: The Lost Ring (Part 2) ${rest}`, 'Completed: The Lost Ring (Part 1)'))), ['The Lost Ring (Part 1) completed', 'The Lost Ring (Part 2) active']);
  assert.deepEqual(titles(journal(chatOf(`Offered: The Lost Ring (Silver) ${rest}`, `Offered: The Lost Ring (Gold) ${rest}`, 'Accepted: The Lost Ring (Silver)', 'Declined: The Lost Ring (Gold)'))), ['The Lost Ring (Gold) abandoned', 'The Lost Ring (Silver) active']);
  for (const [line, title, reason] of [['Accepted: 失われた指輪 (第二章)', '失われた指輪 (第二章)', ''], ['Accepted: Der Ring (Teil 2)', 'Der Ring (Teil 2)', ''], ['Accepted: Help Rem (Subaru said deal)', 'Help Rem', 'Subaru said deal'], ['Completed: Help Rem (day 3)', 'Help Rem', 'day 3'], ['Offered: Help Rem (she is tired, and alone)', 'Help Rem', 'she is tired, and alone']]) {
    const [op] = parseQuestsReply(hidden(line)).ops;
    assert.deepEqual([op.title, op.reason], [title, reason], line);
  }
});

test('an offer made again after it was turned down or failed is a new one', () => {
  const offer = 'Find the cat | From: Mira | Goal: Cats found 0/3', shown = (...bodies) => journal(chatOf(...bodies)).records.map(quest => `${quest.status} ${goals(quest)[0]}`);
  assert.deepEqual(shown(`Offered: ${offer}`, 'Declined: Find the cat', `Offered: ${offer}`), ['offered Cats found 0/3', 'abandoned Cats found 0/3']);
  assert.deepEqual(shown(`Accepted: ${offer}`, 'Progress: Find the cat | Goal: Cats found 2/3', 'Failed: Find the cat', `Accepted: ${offer}`), ['active Cats found 0/3', 'failed Cats found 2/3']);
  // Without its terms it is the old one: taken up again, or a line that says nothing new.
  assert.deepEqual(shown(`Offered: ${offer}`, 'Declined: Find the cat', 'Offered: Find the cat', 'Accepted: Find the cat'), ['active Cats found 0/3']);
});

test('the bond of whoever asked is found under a longer or a shorter name', () => {
  const [quest] = journal(chatOf('Accepted: Find the cat | From: Harbour master Doran | Goal: Cat found 0/1', 'Completed: Find the cat')).records;
  const people = [{ name: 'Doran', values: {}, log: [{ at: 4, kind: 'change', field: 'Trust', applied: 1, reason: 'you brought her home' }] }];
  assert.deepEqual(questBond(quest, people), { name: 'Doran', fields: [{ field: 'Trust', sum: 1 }], reasons: ['you brought her home'] });
});
