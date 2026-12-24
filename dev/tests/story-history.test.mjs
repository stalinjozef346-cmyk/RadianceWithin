// The time, place and people at every message (native-world-history.js, native-story-time.js) are
// made in one pass over the story. They have to be what reading the story anew up to that message gives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachBonds } from '../extension/native-bonds.js';
import { storyTime } from '../extension/native-story-time.js';
import { createCardReader, createWorldReader, stableStamp, worldPast, worldProjection } from '../extension/native-world.js';
import { createWorldHistory } from '../extension/native-world-history.js';
import { worldValues } from '../extension/ui/world-model.js';
import { freshChatState } from '../extension/ui/workspace-state.js';
import { sceneTime } from '../extension/ui/world-clock.js';

const START = Date.UTC(2026, 0, 1), USER = 'Ari', readWorld = createWorldReader(), readCard = createCardReader();
const CARD = [{ label: 'Time', feeds: 'time', show: true }, { label: 'Location', feeds: 'location', show: true }, { label: 'Present', feeds: 'present', show: true }];
const hid = text => `\n<!--\n<World_Update>\n${text}\n</World_Update>\n-->`;
let sent = 0;
const when = () => new Date(START + ++sent * 60000).toISOString();
const reply = (mes, date = when()) => ({ name: 'Bot', is_user: false, mes, send_date: date, gen_started: date, extra: {}, swipe_id: 0, swipes: [mes], swipe_info: [{ send_date: date, gen_started: date }] });
const said = (name = USER) => ({ name, is_user: true, mes: 'I go on.', send_date: when(), extra: {} });

// A small random generator with a seed, so that a failure can be repeated.
function dice(seed) {
  let s = seed;
  const next = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  return { chance: x => next() < x, below: n => Math.floor(next() * n), pick: list => list[Math.floor(next() * list.length)] };
}
const PEOPLE = ['Mira', 'Old Tomas', 'Tomas', 'The scarred merchant', 'Rem', 'Ram', 'Ben'], PLACES = ['Inn', 'Market', 'Old bridge', 'Harbor'];
function writer({ chance, below, pick }, card) {
  const clock = () => `${String(below(24)).padStart(2, '0')}:${String(below(60)).padStart(2, '0')}`;
  const world = () => [chance(0.3) && `Date: ${pick(['Day 3', 'Day 4', '14 Emberfall', 'Monday, 4 March'])}`, chance(0.6) && `Clock: ${clock()}`, chance(0.5) && `Loc: ${pick(PLACES)}`,
    ...Array.from({ length: below(4) }, () => `${chance(0.1) ? pick([USER, 'Ben']) : pick(PEOPLE)}.${pick(['Mood', 'Outfit', 'Opinion'])}: ${pick(['calm', 'angry', 'red cloak'])} ${below(9)}`),
    chance(0.2) && `Offscreen: ${pick(PEOPLE)} = fetching water`, chance(0.2) && `Left: ${chance(0.2) ? 'everyone' : pick(PEOPLE)}`, chance(0.1) && `${pick(PEOPLE)}.Name: ${pick(PEOPLE)}`].filter(Boolean).join('\n');
  const status = () => `\nWORLD STATE\nTime: ${chance(0.3) ? 'Afternoon' : clock()}\nLocation: ${pick(PLACES)}\nPresent: ${pick(PEOPLE)} · ${pick(PEOPLE)}`;
  return () => `Prose ${below(1e9)}.${card && chance(0.7) ? status() : ''}${chance(0.7) ? hid(world() || 'Loc: Inn') : ''}`;
}
const alone = { 'world.absorbed': [], 'world.before': null, 'world.tailIndex': -1, 'world.tailKeys': [], 'world.savedAt': -1, 'world.savedCard': null, 'world.savedStamp': 0, 'demo.world.date': '', 'demo.world.clock': '' };
function readAnew(values, chat, index, skip) {
  const { scene, cast } = worldProjection(index < (values['world.savedAt'] ?? -1) ? { ...values, ...alone } : values, chat.slice(0, index + 1), { skip, user: USER, readWorld, readCard });
  return { time: sceneTime(scene), place: scene.location, here: cast.filter(person => person.present).map(person => person.name) };
}

test('The time, the place and the people at each message are what the story up to it says, through swipes, edits, deletions, hidden replies and saves', () => {
  let compared = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const roll = dice(seed * 7919), { chance, below, pick } = roll, card = seed % 3 === 0, text = writer(roll, card);
    const chat = [reply(text())], more = () => chat.push(said(chance(0.15) ? pick(['Ben', 'Cy']) : USER), reply(text()));
    let values = { 'blockStack.order': ['world', 'inventory'], 'world.card': card ? CARD : [], 'world.off': chance(0.2) ? [pick(['clock', 'offscreen', 'cast', 'location'])] : [] };
    for (let turns = below(9); turns >= 0; turns--) more();
    const steps = {
      more, edit: at => { if (!chat[at].is_user) chat[at].mes = text(); }, hide: at => { chat[at].is_system = !chat[at].is_system; },
      swipe: () => { const last = chat.at(-1); if (last.is_user) return; last.mes = text(); last.swipes.push(last.mes); last.swipe_id = last.swipes.length - 1; last.send_date = when(); last.swipe_info.push({ send_date: last.send_date, gen_started: last.send_date }); },
      delete: at => { if (chat.length > 2) chat.splice(at, 1); }, cut: () => { if (chat.length > 3) chat.length -= 1 + below(2); },
      // The same chat loaded again: other objects with the same text.
      load: () => { const again = structuredClone(chat); chat.length = 0; chat.push(...again); },
      // What the workspace writes down when the author changes something.
      save: () => {
        const all = readWorld(chat), last = all.at(-1)?.index ?? -1, world = skip => worldValues(worldProjection(values, chat, { skip, user: USER, readWorld, readCard })), keys = all.filter(entry => entry.index === last).map(entry => entry.key);
        values = { ...values, ...world(-1), 'world.absorbed': all.map(entry => entry.key).filter(() => chance(0.95)), 'world.before': last >= 0 && chance(0.8) ? { index: last, keys, values: world(last) } : null, 'world.tailIndex': last, 'world.tailKeys': keys, 'world.savedAt': chat.length, 'world.savedCard': readCard(chat, values['world.card']).map(entry => entry.sig) };
      },
    };
    for (let round = 0; round < 12; round++) {
      const step = round ? pick(Object.keys(steps)) : 'start', skip = chance(0.3) && !chat.at(-1).is_user ? chat.length - 1 : -1;
      steps[step]?.(below(chat.length));
      const asked = storyTime(values, chat, skip < chat.length ? skip : -1, USER), other = storyTime(values, chat, -1, USER), past = worldPast(values, chat, { skip: skip < chat.length ? skip : -1, user: USER });
      for (let index = 0; index < chat.length; index++) {
        if (chance(0.3)) continue;
        const want = readAnew(values, chat, index, skip < chat.length ? skip : -1), note = `seed ${seed}, round ${round} (${step}), message ${index}`;
        if (chance(0.2)) other.timeAt(index);
        if (want.time) assert.equal(asked.timeAt(index), want.time, note);
        assert.equal(asked.placeAt(index), want.place, note);
        if (index >= (values['world.savedAt'] ?? -1)) assert.deepEqual(past.scene(index).cast.filter(person => person.present).map(person => person.name), want.here, note);
        compared++;
      }
      const now = readAnew(values, chat, chat.length - 1, skip < chat.length ? skip : -1);
      if (chat.length > (values['world.savedAt'] ?? -1)) assert.equal(asked.now, now.time);
    }
  }
  assert.ok(compared > 5000, `${compared} messages compared`);
});

test('A message from before the author’s save has the time of its own story, not the saved one', () => {
  const chat = [reply(`One.${hid('Date: Day 2\nClock: 09:00')}`), said(), reply(`Two.${hid('Clock: 11:30')}`), said(), reply('Three.')];
  const values = { 'blockStack.order': ['world'], 'demo.world.date': 'Day 9', 'demo.world.clock': '20:00', 'world.savedAt': 4, 'world.absorbed': readWorld(chat).map(entry => entry.key) };
  const time = storyTime(values, chat, -1, USER);
  assert.deepEqual([0, 2, 4].map(time.timeAt), ['Day 2 · 09:00', 'Day 2 · 11:30', 'Day 9 · 20:00']);
  assert.equal(time.now, 'Day 9 · 20:00');
});

test('A long chat is read once: asking for every message, and once more after a new reply, takes no second pass over the story', () => {
  const chat = [], values = { 'blockStack.order': ['world'] };
  let applied = 0;
  const counting = (list, options) => readWorld(list, options).map(({ ops, ...entry }) => Object.defineProperty(entry, 'ops', { enumerable: true, get() { applied++; return ops; } }));
  for (let turn = 0; turn < 400; turn++) chat.push(said(), reply(`Turn ${turn}.${hid(`Clock: ${String(turn % 24).padStart(2, '0')}:15\nLoc: Room ${turn}\nMira.Mood: ${turn}`)}`));
  const past = createWorldHistory({ readWorld: counting, readCard, stampOf: stableStamp }), all = () => { const world = past(values, chat, { user: USER }); return chat.map((message, index) => world.scene(index).location); };
  all();
  const first = applied;
  assert.ok(first <= 400 * 12, `${first} looks at 400 updates`);
  chat.push(said(), reply(`More.${hid('Loc: Attic')}`));
  assert.equal(past(values, chat, { user: USER }).scene(chat.length - 1).scene.location, 'Attic');
  assert.ok(applied - first <= 12, `${applied - first} looks for one new reply`);
  // A swipe being asked for leaves out the last reply and nothing else.
  assert.equal(past(values, chat, { user: USER, skip: chat.length - 1 }).scene(chat.length - 1).scene.location, 'Room 399');
  assert.ok(applied - first <= 12);
});

test('Bonds counts the people in the scene as the World State shows them, those of the character’s status block too', async () => {
  const heard = {}, prompts = {}, chat = [reply(`One.${hid('Mira.Mood: Calm')}`), said(), reply('Two.\nWORLD STATE\nTime: 14:10\nLocation: Inn\nPresent: Rem')];
  const values = { ...freshChatState().values, 'world.card': CARD };
  const context = { chat, name1: USER, eventTypes: { GENERATION_STARTED: 'start' }, eventSource: { on: (name, run) => { heard[name] = run; }, off() {} }, setExtensionPrompt: (name, text) => { prompts[name] = text; } };
  const bonds = attachBonds({ getContext: () => context, currentScope: () => 'A', storage: { getItem: () => JSON.stringify({ values }) }, isReleaseSelected: async () => true });
  await heard.start('normal', {}, false);
  const text = prompts['radiance-within:bonds'];
  assert.match(text, /\nRem: [^\n]*in the scene/);
  assert.doesNotMatch(text, /\nMira: /);
  bonds.dispose();
});
