// A model that gives an update the name of the record it was shown (seen with Gemini) loses nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { locateHiddenBlocks, withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';
import { parseFamilyReply } from '../extension/ui/family-tracking.js';
import { parseRelationsReply } from '../extension/ui/relations-tracking.js';
import { parseFameReply } from '../extension/ui/reputation-tracking.js';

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

test('outside a comment they are no update, and around the real one they change nothing', () => {
  assert.deepEqual(names(`He nods.\n<Current_Family>\n${family}\n</Current_Family>`), []);
  assert.deepEqual(names(`He nods.\n<!--<Current_Family>\n<Family_Update>\n${family}\n</Family_Update>\n</Current_Family>-->`), ['Family_Update']);
  assert.deepEqual(names(`He nods.\n<!--<Player_Reputation>\n<Fame_Update>\nUnknown.\n</Fame_Update>\n<Seeds_Update>\nNone\n</Seeds_Update>\n</Player_Reputation>-->`), ['Fame_Update', 'Seeds_Update']);
});
