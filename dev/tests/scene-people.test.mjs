// Who is in the scene: people a story leaves behind do not follow it from room to room, and a
// chat begun with Megumin Suite, whose replies list the scene in <Scene>, is read as it was meant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorldReader, worldProjection, createCardReader } from '../extension/native-world.js';
import { parseWorldReply, samePlace, worldPrompt, worldValues } from '../extension/ui/world-model.js';

const said = mes => ({ name: 'Mira', is_user: false, mes, send_date: new Date(1.7e12).toISOString() });
const you = { name: 'Kai', is_user: true, mes: 'I go on.' };
const reply = (prose, body) => said(`${prose}\n\n<!--\n<World_Update>\n${body}\n</World_Update>\n-->`);
const megumin = (prose, here, body, tag = 'World_Update', remote = '') => said(`${prose}\n\n<Blocks>\n<Scene>\nHere: ${here}\nRemote: ${remote}\n</Scene>\n<${tag}>\n${body}\n</${tag}>\n</Blocks>`);
const world = (chat, values = {}) => worldProjection(values, chat, { user: 'Kai', readWorld: createWorldReader(), readCard: createCardReader() });
const here = view => view.cast.filter(person => person.present).map(person => person.name);
const away = view => view.cast.filter(person => !person.present).map(person => person.name);
const chatOf = (...replies) => replies.flatMap(item => [you, item]);

test('dozens of people from a Megumin Suite chat do not stand in one room', () => {
  const crowd = Array.from({ length: 25 }, (_, n) => `Guest${String.fromCharCode(65 + n)}`);
  const replies = crowd.map((name, n) => megumin(`${name} comes in.`, `Kai, +${name}${n ? `, ${crowd[n - 1]}` : ''}`, `Loc: Hall ${n}, Inn\n${name}.Outfit: coat ${n}\n${name}.Position: by the door`));
  const view = world(chatOf(...replies, megumin('Night falls.', 'Kai, GuestY', 'Loc: Master bedroom, Inn\nGuestY.Position: on the bed')));
  assert.deepEqual(here(view), ['GuestY']);
  assert.equal(view.cast.find(person => person.name === 'GuestY').position, 'on the bed');
});

test('a <Scene> list counts without a change line, brings people back and can be empty', () => {
  const first = megumin('They talk.', 'Lona, +Mira Vale and Kai', 'Lona.Outfit: red dress\nMira Vale.Outfit: apron', 'World_State');
  const alone = megumin('Mira goes.', 'Lona', 'No changes', 'World_Update', 'Mira Vale');
  assert.deepEqual(here(world(chatOf(first))), ['Lona', 'Mira Vale']);
  assert.deepEqual(here(world(chatOf(first, alone))), ['Lona']);
  const back = world(chatOf(first, alone, megumin('Mira is back.', 'Lona, Mira Vale', 'No changes')));
  assert.deepEqual(here(back), ['Lona', 'Mira Vale']);
  assert.equal(back.cast.find(person => person.name === 'Mira Vale').outfit, 'apron');
  assert.deepEqual(here(world(chatOf(first, megumin('Silence.', 'nobody', 'No changes')))), []);
  // A template left unfilled, and a card's own <Scene> without the list, say nothing.
  for (const list of ['[names, or: nobody]', '']) assert.deepEqual(here(world(chatOf(first, megumin('Hm.', list, 'Lona.Mood: calm')))), ['Lona', 'Mira Vale']);
  assert.equal(parseWorldReply('<Scene>\nThe tavern at night.\n</Scene>\nHello.'), null);
});

test('a full <World_State> without a list is everybody in the scene', () => {
  const view = world(chatOf(reply('One.', 'Loc: Tavern\nLona.Outfit: red dress\nTom.Outfit: coat'), said('Two.\n<!--\n<World_State>\nLoc: Tavern\nLona.Outfit: red dress\n</World_State>\n-->')));
  assert.deepEqual([here(view), away(view)], [['Lona'], ['Tom']]);
});

test('older Megumin lines are read: several cells on one line, and a dash for someone who left', () => {
  const [first] = parseWorldReply('<!--<World_Update>\nTime: Night | Loc: Tavern, Axel | Wx: Rain\n- Mira\n</World_Update>-->').blocks;
  assert.deepEqual(first.ops.filter(op => op.op === 'scene').map(op => op.field).sort(), ['clock', 'location', 'weather']);
  assert.deepEqual(here(world(chatOf(reply('One.', 'Lona.Mood: calm\nMira.Mood: calm'), reply('Two.', '- Mira')))), ['Lona']);
});

test('whoever the reply does not speak of stays behind when the story moves', () => {
  const first = reply('The common room is full.', 'Loc: Common room, Copper Lantern Inn\nKai.Position: at the counter\nHalden.Position: by the door\nMina.Position: behind the counter\nMina.Outfit: green apron');
  const moved = world(chatOf(first, reply('Mina leads you up the stairs.', 'Loc: Guest room, Copper Lantern Inn')));
  assert.deepEqual([here(moved), away(moved)], [['Mina'], ['Halden']]);
  assert.equal(moved.cast.find(person => person.name === 'Halden').note, 'at Common room, Copper Lantern Inn');
  // Where they stood in the last room says nothing about this one.
  assert.deepEqual([moved.player.position, moved.cast.find(person => person.name === 'Mina').position], ['', '']);
  assert.equal(moved.cast.find(person => person.name === 'Mina').outfit, 'green apron');
  // Back in the common room, where Halden still is.
  const back = [reply('Mina leads you up the stairs.', 'Loc: Guest room, Copper Lantern Inn'), reply('Downstairs Halden looks up. Mina yawns.', 'Loc: Common room, Copper Lantern Inn\nKai.Position: on the stairs')];
  const again = world(chatOf(first, ...back));
  assert.deepEqual(here(again), ['Halden', 'Mina']);
  assert.equal(again.player.position, 'on the stairs');
});

test('the same place in other words moves nobody', () => {
  for (const [a, b] of [['Copper Lantern Inn', 'Common room, Copper Lantern Inn'], ['Common room, Copper Lantern Inn, Royal Capital', 'Common room by the hearth, The Copper Lantern Inn'], ['Tavern', 'tavern.'], ['Alley, behind the Copper Lantern Inn', 'Alley, near the market'], ['Behind the bar', 'Behind the bar, Copper Lantern Inn']]) assert.equal(samePlace(a, b), true, `${a} / ${b}`);
  for (const [a, b] of [['Common room, Copper Lantern Inn', 'Cellar, Copper Lantern Inn'], ['Copper Lantern Inn', 'Street outside the Copper Lantern Inn'], ['Bedroom, Inn', 'Master bedroom, Roswaal Mansion'], ["Roswaal's Study, Roswaal Mansion", "Hidden Chamber, Roswaal Mansion, behind Roswaal's Study"]]) assert.equal(samePlace(a, b), false, `${a} / ${b}`);
  const view = world(chatOf(reply('One.', 'Loc: Copper Lantern Inn\nHalden.Position: by the door'), reply('You sit.', 'Loc: Common room, Copper Lantern Inn')));
  assert.deepEqual([here(view), view.cast[0].position], [['Halden'], 'by the door']);
});

test('somebody no reply speaks of for long has gone, but the last one never goes that way', () => {
  const first = reply('Halden and Mina talk.', 'Loc: Tavern\nHalden.Mood: calm\nMina.Mood: calm');
  const quiet = (n, prose) => Array.from({ length: n }, (_, at) => reply(prose, `Clock: 10:${10 + at}`));
  assert.deepEqual(here(world(chatOf(first, ...quiet(7, 'Mina smiles.')))), ['Halden', 'Mina']);
  assert.deepEqual(here(world(chatOf(first, ...quiet(8, 'Mina smiles.')))), ['Mina']);
  assert.deepEqual(here(world(chatOf(first, ...quiet(30, 'Rain.')))).length, 1);
  // The author's own save counts as seeing them there.
  const chat = chatOf(first, ...quiet(8, 'Mina smiles.')), cast = [{ name: 'Halden', present: true, mood: 'calm', updatedAt: 2 }, { name: 'Mina', present: true, updatedAt: 2 }];
  const keys = createWorldReader()(chat).map(entry => entry.key);
  assert.deepEqual(here(world(chat, { 'world.cast': cast, 'world.savedAt': chat.length, 'world.absorbed': keys })), ['Halden', 'Mina']);
});

test('in a full scene the AI is told the names of everybody else who is there', () => {
  const crowd = Array.from({ length: 13 }, (_, n) => `Guest${String.fromCharCode(65 + n)}`);
  const text = worldPrompt(world(chatOf(reply('All come in.', 'Loc: Hall\n' + crowd.map(name => `${name}.Mood: calm`).join('\n')))), { user: 'Kai' });
  assert.match(text, /Also in the scene: GuestA, GuestB and GuestC/);
  assert.match(text, /When the scene moves to another room or place, write its Loc, a new Position for Kai/);
});

const by = (name, item) => ({ ...item, name });
const bare = prose => said(prose);

test('replies without a World State change still say who is there', () => {
  const first = reply('Halden and Mina talk.', 'Loc: Tavern\nHalden.Mood: calm\nMina.Mood: calm');
  for (const between of [bare('Halden pours. Mina smiles.'), reply('Halden pours. Mina smiles.', 'No changes'), said('Halden pours.\n<!--\n<Inventory_Update>\nItem+: beer x1\n</Inventory_Update>\n-->')])
    assert.deepEqual(here(world(chatOf(first, ...Array.from({ length: 9 }, () => ({ ...between })), reply('Mina laughs.', 'Clock: 11:00')))), ['Halden', 'Mina']);
});

test('a move told without names does not empty the scene', () => {
  const first = reply('Mira smiles.', 'Loc: Common room, Inn\nTom.Mood: calm'), then = reply('Mira sits down.', 'Mira.Outfit: apron');
  assert.deepEqual(here(world(chatOf(first, then, by('Narrator', reply('She takes your hand and leads you up.', 'Loc: Guest room, Inn'))))), ['Mira']);
  assert.deepEqual(here(world(chatOf(first, then, by('Narrator', reply('You walk on alone.', 'Loc: Garden'))))), []);
  const twins = reply('Rem and Ram wait. Tom waves.', 'Loc: Hall, Mansion\nRem.Mood: calm\nRam.Mood: cold');
  assert.deepEqual(here(world(chatOf(twins, reply('Rem leads the way, the others behind her.', 'Loc: Garden, Mansion')))), ['Rem', 'Ram']);
});

test('names are found in any ending and script, and not inside other words', () => {
  const pair = (a, b, prose) => here(world(chatOf(reply('.', `Loc: Kitchen, House\n${a}.Mood: calm\n${b}.Mood: calm`), reply(prose, 'Loc: Garden'))));
  assert.deepEqual(pair('Лена', 'Марк', 'Ты берёшь Лену за руку.'), ['Лена']);
  assert.deepEqual(pair('Mira', 'Tomek', 'Bierzesz Mirę za rękę.'), ['Mira']);
  assert.deepEqual(pair('Rem', 'Emilia', 'Emilia-tan smiles. You remember the ramp.'), ['Emilia']);
  assert.deepEqual(pair('山田太郎', '花子', '太郎は庭に出た。'), ['山田太郎']);
  assert.deepEqual(pair("Kai's mother", "Kai's father", 'Your mother follows you out.'), ["Kai's mother"]);
  assert.deepEqual(pair('The innkeeper', 'Halden', 'The old innkeeper nods.'), ['The innkeeper']);
});

test('in a group chat whoever replies is there', () => {
  const first = reply('All sit.', 'Loc: Hall, Mansion\nRem.Mood: calm\nRam.Mood: calm\nEmilia.Mood: calm');
  const moved = by('Rem', reply('I follow you with the lamp.', 'Loc: Garden, Mansion'));
  assert.deepEqual(here(world(chatOf(first, moved))), ['Rem']);
  assert.deepEqual(here(world(chatOf(first, moved, by('Ram', bare('I am right behind you.')), by('Rem', reply('I yawn.', 'Rem.Mood: sleepy'))))), ['Rem', 'Ram']);
});

test('somebody the reply left behind by name is found there again, unless they went elsewhere', () => {
  const first = reply('Halden and Mina talk.', 'Loc: Tavern\nHalden.Mood: calm\nMina.Mood: calm'), back = reply('Halden looks up. Mina sits.', 'Loc: Tavern');
  const left = note => here(world(chatOf(first, reply('Mina comes along.', `Loc: Garden\nOffscreen: Halden (${note})`), back)));
  assert.deepEqual(left('at the tavern'), ['Halden', 'Mina']);
  assert.deepEqual(left('went home'), ['Mina']);
  assert.deepEqual(here(world(chatOf(first, reply('Mina comes along.', 'Loc: Garden'), reply('Mina talks.', 'Offscreen: Halden (gone to Axel)'), back))), ['Mina']);
});

test('a carriage is one place whatever road it is on', () => {
  assert.equal(samePlace('Dragon carriage, Capital', 'Dragon carriage, forest road'), true);
  assert.equal(samePlace('Carriage outside the mansion', 'Mansion'), false);
});

test('rooms of one house are two places, whether the room or the town is written first', () => {
  for (const [a, b] of [['Arlen Vale, Lantern Rest Inn, Common Room', 'Arlen Vale, Lantern Rest Inn, Cellar'], ['Common room, Rest Inn, Arlen Vale', 'Common room, Lion Inn, Arlen Vale'], ['王都、食堂', '王都、庭']]) assert.equal(samePlace(a, b), false, `${a} / ${b}`);
  for (const [a, b] of [['Kitchen, Red Lion inn, Old Town', 'Kitchen, ground floor, Red Lion inn'], ['Arlen Vale, Lantern Rest Inn, Common Room', 'Lantern Rest Inn, Common Room'], ['Dining hall, Roswaal Mansion', 'Roswaal Mansion — Dining hall']]) assert.equal(samePlace(a, b), true, `${a} / ${b}`);
});

test('open threads given as a list are one thread each, and "none" is no thread', () => {
  const threads = body => world(chatOf(reply('.', 'Thread+: Old one'), reply('.', body))).threads;
  assert.deepEqual(threads('Threads: Who burned the bridge; The sealed letter'), ['Old one', 'Who burned the bridge', 'The sealed letter']);
  assert.deepEqual(threads('Threads:\n- Who burned the bridge: a guard?\n- The sealed letter\nMood: tense'), ['Old one', 'Who burned the bridge: a guard?', 'The sealed letter']);
  assert.deepEqual(threads('Thread+: Who burned it; and why'), ['Old one', 'Who burned it; and why']);
  for (const none of ['Threads: none', 'Thread+: None.', 'Thread-: none']) assert.deepEqual(threads(none), ['Old one']);
});

test('the rule about belongings speaks of hands only while hands are kept', () => {
  const view = world(chatOf(reply('.', 'Loc: Hall\nMira.Mood: calm')));
  assert.match(worldPrompt(view, { user: 'Kai' }), /carries beyond their hands/);
  assert.doesNotMatch(worldPrompt(view, { user: 'Kai', off: ['hands'] }), /beyond their hands/);
});

test('a change by hand does not make everybody move on with the player', () => {
  const chat = chatOf(reply('The guard bars the gate. Mina laughs.', 'Loc: Market\nThe guard.Position: by the gate\nMina.Mood: glad'), reply('Mina hums.', 'Mina.Mood: calm')), next = reply('You walk down to the water.', 'Loc: Pier');
  const read = createWorldReader(), saved = { ...worldValues(world(chat)), 'world.savedAt': chat.length, 'world.absorbed': read(chat).map(entry => entry.key) };
  const moved = [...chat, { is_user: true, mes: 'Go on.' }, { ...next, send_date: 'later' }];
  assert.deepEqual(here(world(moved)), ['Mina']);
  assert.deepEqual(here(world(moved, saved)), ['Mina']);
  // Somebody the player put there themselves comes along with the one the story spoke of last.
  assert.deepEqual(here(world(moved, { ...saved, 'world.cast': [...saved['world.cast'], { name: 'Rem', present: true }] })), ['Mina', 'Rem']);
});

test('nobody of the last place comes along by a word that only looks like them', () => {
  const square = reply('The square is loud.', 'Loc: Arlam, Village square\nCorwin Hale.Position: Beside Kai\nThe village headwoman.Position: By the wagon\nThe village headwoman.Mood: Tired');
  const bedroom = prose => reply(prose, "Loc: Kai's bedroom, Mansion\nEmilia.Position: In the chair\nBeatrice.Position: On the bed");
  // A reply without a block spoke of Corwin last; then "the three of you" are Kai and the two it speaks of.
  const came = prose => here(world(chatOf(square, said('Corwin holds the cord. Was Kai released?'), bedroom(prose)))).sort();
  assert.deepEqual(came('The bedroom is quiet around the three of you. Beatrice lies down, Emilia sits.'), ['Beatrice', 'Emilia']);
  assert.deepEqual(came('Both of them stay, Emilia in the chair and Beatrice on the bed.'), ['Beatrice', 'Emilia']);
  assert.deepEqual(came('The four of you go up. Emilia sits, Beatrice lies down.'), ['Beatrice', 'Corwin Hale', 'Emilia']);
  assert.deepEqual(came('Emilia and Beatrice go ahead. The others follow.'), ['Beatrice', 'Corwin Hale', 'Emilia']);
  // "The village" is not its headwoman.
  assert.deepEqual(came('"The village was frightening today," Emilia says to Beatrice.'), ['Beatrice', 'Emilia']);
  assert.deepEqual(came('The headwoman follows Emilia and Beatrice in.'), ['Beatrice', 'Emilia', 'The village headwoman']);
});
