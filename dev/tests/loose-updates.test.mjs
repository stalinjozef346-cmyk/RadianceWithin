// Updates written in a way the instructions do not show, as models do now and then.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorldReader } from '../extension/native-world.js';
import { createQuestsReader } from '../extension/native-quests.js';
import { createSeedsReader } from '../extension/native-seeds.js';
import { projectWorld } from '../extension/ui/world-model.js';
import { projectQuests } from '../extension/ui/quest-tracking.js';
import { projectSeeds } from '../extension/ui/seeds-model.js';

const chat = (tag, bodies) => bodies.map((body, n) => ({ is_user: false, mes: `She nods.\n<!--\n<${tag}>\n${body}\n</${tag}>\n-->`, send_date: String(n), swipe_id: 0 }));
const world = (...bodies) => projectWorld({}, createWorldReader()(chat('World_Update', bodies)), { playerNames: ['Kei'], latest: bodies.length, running: { runs: false, savedStamp: 0, savedAt: -1, stamps: bodies.map((_, n) => 1000 * (n + 1)) } });
const START = 'Date: 3 May, Year 417\nClock: 14:30';

test('World State: a time in words never takes the place of the calendar date', () => {
  const when = line => { const { date, clock } = world(START, line).scene; return `${date} ${clock}`; };
  for (const line of ['Time: a few minutes later', 'Time: moments later', 'Time: half past nine', 'Time: unknown', 'Date: same day', 'Date: unchanged (3 May)', 'Date: Still 3 May, Year 417']) assert.equal(when(line), '3 May, Year 417 14:30', line);
  assert.equal(when('Time: around 9 in the evening').slice(0, 15), '3 May, Year 417');
  assert.equal(when('Date: the next day'), '4 May, Year 417 14:30');
  assert.equal(when('Date: two days later\nClock: 08:00'), '5 May, Year 417 08:00');
  assert.equal(when('Date: the next morning\nClock: 08:00'), '4 May, Year 417 08:00');
  assert.equal(when('Clock: the next morning'), '4 May, Year 417 09:00');
  // Dates stay dates, whatever the calendar.
  for (const date of ['4 May, Year 417', 'Day 12', 'Third of Harvest Moon', 'The Day of Ash', '4 Mai 417', '五月四日']) assert.equal(world(START, `Date: ${date}`).scene.date, date);
  assert.equal(world(START, 'Time: Day 4, morning').scene.date, 'Day 4');
});

test('World State: one person’s fields together are read as one line each', () => {
  const cast = line => world(line).cast.map(({ name, outfit, position, mood }) => [name, outfit, position, mood]);
  for (const line of ['Mira.Outfit: apron | Position: by the oven | Mood: calm', 'Mira | Outfit: apron | Position: by the oven | Mood: calm', 'Mira:\n- Outfit: apron\n- Position: by the oven\n- Mood: calm']) assert.deepEqual(cast(line), [['Mira', 'apron', 'by the oven', 'calm']], line);
  const view = world('Mira:\n- Outfit: apron\nKei:\n- Position: at the table\nScene:\n- Mood: tense\nLoc: Kitchen');
  assert.deepEqual([view.cast.length, view.player.position, view.scene.mood, view.scene.location], [1, 'at the table', 'tense', 'Kitchen']);
  assert.equal(world('Mira.Agenda: find the key | then leave').cast[0].agenda, 'find the key | then leave');
});

test('Quests: an end written as a status, or after the title, ends the quest', () => {
  const status = line => projectQuests([], createQuestsReader()(chat('Quests_Update', ['Accepted: Slay the wolves | Type: Quest | From: Rowan | Goal: Wolves slain 0/5', line])), {}).records.map(quest => quest.status);
  assert.deepEqual(status('Updated: Slay the wolves | Status: Completed'), ['completed']);
  assert.deepEqual(status('Slay the wolves: Completed (all dead)'), ['completed']);
  assert.deepEqual(status('- Slay the wolves | Failed | Why: they fled'), ['failed']);
  assert.deepEqual(status('Updated: Slay the wolves | Status: in progress'), ['active']);
});

test('Planted Seeds: a seed ends by its own words, and one written again under its id is no second one', () => {
  const seeds = (...lines) => projectSeeds([], createSeedsReader()(chat('Seeds_Update', ['Planted: S1 | threat | The duke sends spies to Roa | When: within 3 days | Known: no', ...lines])), {}).items.map(item => [item.id, item.status]);
  assert.deepEqual(seeds('Attended: The duke sends spies | they came at night'), [['S1', 'attended']]);
  assert.deepEqual(seeds('Attended: The festival opens | it opened'), [['S1', 'open']]);
  assert.deepEqual(seeds('Attended: not yet'), [['S1', 'open']]);
  assert.deepEqual(seeds('Planted: S1 | threat | The duke sends more spies to Roa | When: within 2 days | Known: no'), [['S1', 'open']]);
  assert.deepEqual(seeds('Planted: S2 | threat | The mill burns down | When: within 2 days | Known: no'), [['S1', 'open'], ['S2', 'open']]);
});
