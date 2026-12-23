// The World State pop-up's "Changed this reply": the world without the latest
// story reply against the world with it, part by part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { latestReply, worldChanges } from '../extension/ui/world-changes.js';
import { createCardReader, createWorldReader, worldProjection } from '../extension/native-world.js';
import { freshChatState } from '../extension/ui/workspace-state.js';

const hidden = (world, inventory = '') => `The bell rings.\n\n<!--\n<World_Update>\n${world}\n</World_Update>${inventory ? `\n<Inventory_Update>\n${inventory}\n</Inventory_Update>` : ''}\n-->`;
const person = (name, extra = {}) => ({ name, present: true, note: '', outfit: '', position: '', mood: '', agenda: '', hands: '', opinion: '', ...extra });

test('the latest reply is the last message that is not yours or a system note', () => {
  assert.equal(latestReply([{ is_user: false }, { is_user: true }]), 0);
  assert.equal(latestReply([{ is_user: false }, { is_user: false, is_system: true, extra: { type: 'comment' } }, { is_user: true }]), 0);
  assert.equal(latestReply([{ is_user: false }, { is_user: false, is_system: true }, { is_user: true }]), 1, 'a hidden reply is still the latest');
  assert.equal(latestReply([{ is_user: true }]), -1);
  assert.equal(latestReply(null), -1);
});

test('what the latest reply changed: the scene, you, who came and went, the people here, belongings, money and threads', () => {
  const values = { ...freshChatState().values, 'blockStack.order': ['world', 'inventory'], 'world.cast': [person('Mira'), person('Tomas')], 'world.currencies': ['gold'] };
  const chat = [
    { is_user: false, send_date: '2026-12-15T18:00:00.000Z', mes: hidden('Loc: The archive\nClock: 18:00\nMira.Mood: calm\nThread+: Find the atlas', 'Item+: rope x2') },
    { is_user: true, send_date: '2026-12-15T18:02:00.000Z', mes: 'I climb the stairs.' },
    { is_user: false, send_date: '2026-12-15T18:03:00.000Z', mes: hidden(['Loc: The bell tower', 'Clock: 18:30', 'Wx: Rain', 'Mira.Mood: startled', 'Kai.Position: on the stairs', 'Offscreen: Tomas = at the mill',
      'Subaru.Hands: a lantern', 'Thread-: Find the atlas', 'Thread+: Ask about the bell'].join('\n'), 'Item-: rope x1\nItem+: brass key\nWealth+: 5 gold') },
  ];
  const options = { user: 'Subaru', readWorld: createWorldReader(), readCard: createCardReader(), now: Date.parse('2026-12-15T18:04:00.000Z') };
  const last = latestReply(chat);
  const after = worldProjection(values, chat, options), before = worldProjection(values, chat, { ...options, skip: last });
  const changes = worldChanges(before, after, { at: last + 1 });
  assert.equal(changes.at, 3);
  assert.deepEqual(changes.scene.map(item => [item.label, item.from, item.to]), [['Location', 'The archive', 'The bell tower'], ['Time', '18:00', '18:30'], ['Weather', '', 'Rain']]);
  assert.deepEqual(changes.you, [{ id: 'hands', label: 'In hands', from: '', to: 'a lantern' }]);
  assert.deepEqual(changes.arrived, [{ name: 'Kai', mood: '', back: false }]);
  assert.deepEqual(changes.left, [{ name: 'Tomas', note: 'at the mill' }]);
  assert.deepEqual(changes.people.map(item => [item.name, item.label, item.from, item.to]), [['Mira', 'Mood', 'calm', 'startled']]);
  assert.deepEqual(changes.items.map(item => [item.name.toLowerCase(), item.from, item.to]), [['rope', 2, 1], ['brass key', 0, 1]]);
  assert.deepEqual(changes.money, [{ currency: 'gold', from: 0, to: 5 }]);
  assert.deepEqual(changes.opened, ['Ask about the bell']);
  assert.deepEqual(changes.closed, ['Find the atlas']);
  assert.equal(changes.count, 12);
  // The running clock does not count as a change: the story's own times are compared.
  const later = worldProjection(values, chat, { ...options, now: Date.parse('2026-12-15T18:20:00.000Z') });
  assert.equal(worldChanges(before, later, { at: 3 }).scene.find(item => item.id === 'clock').to, '18:30');
  // Parts switched off are left out, and so is a part this chat does not track.
  const quiet = worldChanges(before, after, { at: 3, off: ['weather', 'feelings', 'offscreen', 'threads'], inventory: false });
  assert.deepEqual(quiet.scene.map(item => item.id), ['location', 'clock']);
  assert.equal(quiet.people.length + quiet.left.length + quiet.opened.length + quiet.items.length + quiet.money.length, 0);
  // A reply that changes nothing, and no reply at all.
  assert.equal(worldChanges(after, after, { at: 3 }).count, 0);
  assert.equal(worldChanges(null, after).count, 0);
});

test('An item put somewhere else counts as moved, in the pop-up too', () => {
  const view = note => ({ scene: {}, items: [{ name: 'phone', qty: 1, note }], wealth: [] });
  const changes = worldChanges(view('jacket pocket'), view('desk drawer, dead battery'), { at: 4 });
  assert.deepEqual([changes.items, changes.moved, changes.count], [[], [{ name: 'phone', from: 'jacket pocket', to: 'desk drawer' }], 1]);
  assert.equal(worldChanges(view('in his jacket pocket'), view('jacket pocket, cracked'), { at: 4 }).count, 0);
});
