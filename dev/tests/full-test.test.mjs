// What the full play-through of 2026-12-23 turned up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getBodyRecords } from '../extension/ui/body-state-model.js';
import { switchBodyTracking } from '../extension/ui/body-state.js';
import { bodyProjection, createBodyReader } from '../extension/native-body.js';
import { parseQuestsReply, projectQuests, questsReplyEntries } from '../extension/ui/quest-tracking.js';
import { branchValues } from '../extension/chat-branch.js';
import { createAbilitiesReader } from '../extension/native-abilities.js';
import { createBondsReader } from '../extension/native-bonds.js';
import { createFameReader } from '../extension/native-reputation.js';
import { createNotebookReader } from '../extension/native-notebook.js';
import { createQuestsReader } from '../extension/native-quests.js';
import { createRivalsReader } from '../extension/native-rivals.js';
import { createSeedsReader } from '../extension/native-seeds.js';
import { createWorldReader } from '../extension/native-world.js';
import { freshChatState } from '../extension/ui/workspace-state.js';
import { renderCharacterState } from '../extension/ui/live-panels.js';
import { createRelationsReader } from '../extension/native-relations.js';
import { projectRelations, relationsPrompt } from '../extension/ui/relations-tracking.js';
import { initialOf } from '../extension/ui/ui.js';

const reply = (lines, at) => ({ is_user: false, mes: `Story.\n<!--\n<Body_Update>\n${lines}\n</Body_Update>\n-->`, send_date: at, gen_started: at, swipe_id: 0 });

test('pausing Body State keeps the wounds the story reported, and what comes meanwhile counts for nothing', () => {
  const chat = [{ is_user: true, mes: 'I fight.' }, reply('Left arm: severe | bleeding | a deep cut\nBlood: 4860/5000', '2026-12-23T00:00:00.000Z')];
  const read = createBodyReader();
  const host = { get body() { return { replies: read(chat), latest: chat.length }; } };
  const state = { nativeMode: true, host, values: {} };
  const arm = () => getBodyRecords(state, 'regions').find(item => item.id === 'left_arm').severity;
  const sent = () => bodyProjection(state.values, state.values['bodyState.tracking'] === false ? [] : read(chat)).regions.find(item => item.id === 'left_arm').severity;
  assert.equal(arm(), 'severe');
  switchBodyTracking(state, false);
  assert.equal(state.values['bodyState.tracking'], false);
  assert.equal(arm(), 'severe', 'the page keeps the wound');
  assert.equal(sent(), 'severe', 'and so does the AI');
  chat.push({ is_user: true, mes: 'I rest.' }, reply('Left arm: healthy', '2026-12-23T00:05:00.000Z'));
  assert.equal(sent(), 'severe');
  switchBodyTracking(state, true);
  assert.equal(arm(), 'severe', 'the paused reply is not taken in afterwards');
  chat.push({ is_user: true, mes: 'A healer closes it.' }, reply('Left arm: light | healing', '2026-12-23T00:10:00.000Z'));
  assert.equal(sent(), 'light', 'tracking goes on from here');
});

test('a person known by a description is shown by the first letter of its own word', () => {
  assert.equal(initialOf('The big one'), 'B');
  assert.equal(initialOf('Reinhard van Astrea'), 'R');
  assert.equal(initialOf(''), '?');
});

test('changed terms put a goal in the new words instead of getting lost', () => {
  const quest = lines => questsReplyEntries({ mes: lines, send_date: lines, swipe_id: 0 }, parseQuestsReply(`Story.\n<!--\n<Quests_Update>\n${lines}\n</Quests_Update>\n-->`), Number(lines.length));
  const first = quest('Accepted: A Debt to Reinhard | Type: Task | From: Subaru | Goal: Repay Reinhard\'s kindness 0/1');
  const goals = (...more) => projectQuests([], [...first, ...more.flatMap((line, i) => quest(line).map(entry => ({ ...entry, index: 200 + i })))], { playerNames: ['Subaru'] }).records[0];
  const now = goals('Updated: A Debt to Reinhard | Goal: Repay Reinhard\'s medical expenses 0/1 | Why: Subaru promised to repay every coin.');
  assert.deepEqual(now.objectives.map(item => [item.text, item.current, item.target]), [["Repay Reinhard's medical expenses", 0, 1]]);
  assert.match(now.log.at(-1).text, /Goal now: Repay Reinhard's medical expenses/);
  const both = goals('Updated: A Debt to Reinhard | Goal: Repay Reinhard\'s kindness 0/1; Repay Reinhard\'s medical expenses 0/1 | Why: now both');
  assert.deepEqual(both.objectives.map(item => item.text), ["Repay Reinhard's kindness", "Repay Reinhard's medical expenses"]);
  const same = goals('Updated: A Debt to Reinhard | Goal: kindness 0/1 | Reward: 3 coppers');
  assert.deepEqual(same.objectives.map(item => item.text), ["Repay Reinhard's kindness"], 'a short name for the goal is not a new goal');
});

test('every part of a branch is checked against the replies it was made with', () => {
  const at = '2026-12-23T10:00:00.000Z';
  const say = lines => ({ is_user: false, mes: `Story.\n<!--\n${lines}\n-->`, send_date: at, gen_started: at, swipe_id: 0 });
  const chat = [{ is_user: true, mes: 'I act.' }, say(`<World_Update>\nLoc: Tavern\n</World_Update>\n<Bonds_Update>\nMira.Trust: +1 (kind)\n</Bonds_Update>\n<Quests_Update>\nOffered: Find the cat | Goal: Cat found 0/1\n</Quests_Update>\n<Body_Update>\nLeft arm: light | | bruised\n</Body_Update>\n<Abilities_Update>\nNew: Spark | Type: Fire magic | What: a small flame\n</Abilities_Update>\n<Fame_Update>\nRumor: He fought alone | Among: villagers | Seen as: admired | Source: a baker | About: said in the square\n</Fame_Update>\n<Rivals_Update>\nDorian.New: envious | Cause: declared | Tie: stranger | Said: You are my rival! | Wants: to win\n</Rivals_Update>\n<Notebook_Update>\nTruth: The baker is a spy | Hidden from: Mira\n</Notebook_Update>\n<Seeds_Update>\nPlanted: S1 | threat | wolves come | When: within 3 days\n</Seeds_Update>`)];
  const readers = { world: createWorldReader, bonds: createBondsReader, questState: createQuestsReader, bodyState: createBodyReader, abilities: createAbilitiesReader, reputation: createFameReader, rivalState: createRivalsReader, notebook: createNotebookReader, seeds: createSeedsReader };
  const values = freshChatState().values;
  for (const [name, reader] of Object.entries(readers)) {
    const found = reader()(chat), keys = (Array.isArray(found) ? found : found.replies).map(entry => entry.key);
    assert.ok(keys.length, name);
    values[`${name}.absorbed`] = keys;
  }
  const kept = names => names.flat();
  for (const name of Object.keys(readers)) assert.ok(kept(branchValues(values, chat)).includes(`${name}.absorbed`), `${name} comes along`);
  for (const name of Object.keys(readers)) assert.ok(!kept(branchValues(values, chat.slice(0, 1))).includes(`${name}.absorbed`), `${name} is rebuilt from an earlier point`);
});

test('with nobody around, the Character State bar has nothing to show, and says nobody is there once bonds are kept', () => {
  assert.equal(renderCharacterState({ thoughts: [], bonds: null }), '');
  const bonds = { fields: [], people: [{ name: 'Rem', values: {}, log: [], addedAt: 1 }], here: [], starting: [], known: true, at: 9 };
  assert.match(renderCharacterState({ bonds }), /In this scene <b>0<\/b>[^]*All characters <b>1<\/b>[^]*Nobody else is in this scene\./);
  assert.doesNotMatch(renderCharacterState({ bonds }), /Character thoughts/);
});

test('a couple that was one before the story told of them is not "since today"', () => {
  const feed = lines => lines.map((line, i) => ({ mes: `Story.\n<!--\n<Relations_Update>\n${line}\n</Relations_Update>\n-->`, at: `2026-12-23T10:0${i}:00.000Z` })).map(({ mes, at }, i) => createRelationsReader()([{ is_user: false, mes, send_date: at, gen_started: at, swipe_id: 0 }]).map(entry => ({ ...entry, index: i }))).flat();
  const say = (lines, now) => relationsPrompt(projectRelations(undefined, feed(lines), { user: 'Subaru', timeAt: () => '1 May, Year 1, 12:00' }), { user: 'Subaru', now });
  const married = 'New: Kadomon (merchant) & Raksha (his wife) | Married, steady | They raise a daughter. | Subaru knows: yes';
  assert.match(say([married], '1 May, Year 1, 18:00'), /Married, steady\. They raise a daughter/);
  assert.match(say([married], '9 May, Year 1, 18:00'), /Married, steady, for at least 8 days\./);
  const met = 'New: Blake (guard) & Fiona (baker) | Love interest, warm | They met over a loaf. | Subaru knows: no';
  assert.match(say([met], '1 May, Year 1, 18:00'), /Love interest, warm, since today\./);
});
