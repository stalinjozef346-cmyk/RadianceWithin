// A model that gives an update the name of the record it was shown (seen with Gemini) loses nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { locateHiddenBlocks, withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { parseFamilyReply } from '../extension/ui/family-tracking.js';
import { parseRelationsReply } from '../extension/ui/relations-tracking.js';
import { parseFameReply } from '../extension/ui/reputation-tracking.js';
import { createRivalsReader } from '../extension/native-rivals.js';
import { parseBondsReply } from '../extension/ui/bonds-model.js';
import { parseQuestsReply } from '../extension/ui/quest-tracking.js';
import { parseAbilitiesReply } from '../extension/ui/abilities-model.js';
import { parseSeedsReply } from '../extension/ui/seeds-model.js';
import { parseWorldReply } from '../extension/ui/world-model.js';
import { parseColorsReply } from '../extension/native-dialogue.js';

const names = text => locateHiddenBlocks(text)?.found.map(block => block.name) ?? [];
const family = 'Family: Kenichi Natsuki | Father of Subaru | Kind: lore | Age: 40', couple = 'New: Kadomon Risch (Merchant) & Raksha Risch (Wife) | married, steady | Married for years | Subaru knows: no';

test('Current_Family, Current_Relations and Player_Reputation in a comment are the updates', () => {
  const reply = `He nods.\n\n<!--\n<Bonds_Update>\nMira.Trust: +1 (bread)\n</Bonds_Update>\n<Current_Family>\n${family}\n</Current_Family>\n<Current_Relations>\n${couple}\n</Current_Relations>\n<Player_Reputation>\nDeed: Saved the miller | Among: villagers | Seen as: admired | Weight: notable\n</Player_Reputation>\n-->`;
  assert.deepEqual(names(reply), ['Bonds_Update', 'Family_Update', 'Relations_Update', 'Fame_Update']);
  assert.equal(parseFamilyReply(reply, 'Subaru').blocks.flatMap(block => block.ops).length, 1);
  assert.equal(parseRelationsReply(reply, ['Subaru']).blocks.flatMap(block => block.ops).length, 1);
  assert.equal(parseFameReply(reply).blocks.flatMap(block => block.ops).length, 1);
  assert.equal(withoutHiddenBlocks(reply).replace(/<!--\s*-->/, '').trim(), 'He nods.');
});

test('Current_Rivals in a comment is the update, and in the open it is none', () => {
  const said = 'Julius.New: envious | Cause: envy | Said: "I will not lose."', read = mes => createRivalsReader()([{ is_user: false, mes, send_date: 'd', swipe_id: 0 }]).flatMap(reply => reply.ops).length;
  assert.equal(read(`He nods.\n<!--\n<Current_Rivals>\n${said}\n</Current_Rivals>\n-->`), 1);
  assert.equal(read(`He nods.\n<Current_Rivals>\n${said}\n</Current_Rivals>`), 0);
});

test('outside a comment they are no update, and around the real one they change nothing', () => {
  assert.deepEqual(names(`He nods.\n<Current_Family>\n${family}\n</Current_Family>`), []);
  assert.deepEqual(names(`He nods.\n<!--<Current_Family>\n<Family_Update>\n${family}\n</Family_Update>\n</Current_Family>-->`), ['Family_Update']);
  assert.deepEqual(names(`He nods.\n<!--<Player_Reputation>\n<Fame_Update>\nUnknown.\n</Fame_Update>\n<Seeds_Update>\nNone\n</Seeds_Update>\n</Player_Reputation>-->`), ['Fame_Update', 'Seeds_Update']);
});

test('the records of the other systems in a comment are their updates too', () => {
  const hidden = (tag, body) => `He nods.\n<!--\n<${tag}>\n${body}\n</${tag}>\n-->`;
  assert.equal(parseBondsReply(hidden('Current_Bonds', 'Mira.Trust: +1 (bread)')).ops.length, 1);
  assert.equal(parseQuestsReply(hidden('Current_Quests', 'Completed: Firewood | Why: stacked')).ops.length, 1);
  assert.equal(parseAbilitiesReply(hidden('Player_Abilities', 'Sealed: Ember Ward (a curse)')).ops.length, 1);
  assert.equal(parseSeedsReply(hidden('Planted_Seeds', 'Attended: S4 | they came')).ops.length, 1);
  assert.deepEqual(parseColorsReply(hidden('Dialogue_Colors', 'Sela = #AA88CC')), [{ name: 'Sela', color: '#AA88CC' }]);
  assert.ok(parseWorldReply(hidden('Current_Inventory', 'Wealth: 12 silver')));
  assert.deepEqual(names(hidden('Author_Notebook', 'Clue T01: soot')), ['Notebook_Update']);
  // An echo of these two would move dates and cut long notes.
  assert.deepEqual([names(hidden('Current_World_State', 'Clock: 19:42')), names(hidden('Current_Body', 'Head: light | none | bruised'))], [[], []]);
});

test('an echo of the record counts nothing, and beside the update it does not bring old values back', () => {
  const quests = '- Firewood [in progress, chore] from Mira\n  Goals: Stack the woodshed 2/5\n  Reward: none', bonds = 'Mira: Affection 40/100, Trust 54/100, Standing not set\n- Recent: reply 4 Trust +1.5 (she helped)';
  assert.deepEqual(parseQuestsReply(`Hm.\n<!--\n<Current_Quests>\n${quests}\n</Current_Quests>\n-->`)?.ops ?? [], []);
  assert.deepEqual(parseBondsReply(`Hm.\n<!--\n<Current_Bonds>\n${bonds}\n</Current_Bonds>\n-->`)?.ops ?? [], []);
  const both = `Hm.\n<!--\n<Inventory_Update>\nWealth: 12 silver | Why: a room\n</Inventory_Update>\n<Current_Inventory>\nWealth: 31 silver\n</Current_Inventory>\n-->`;
  assert.deepEqual(names(both), ['Inventory_Update', 'Current_Inventory']);
  assert.equal(withoutHiddenBlocks(both).trim(), 'Hm.');
});
