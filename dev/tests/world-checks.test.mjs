// World State and Inventory, what the checks of December found: one currency under the
// forms a language bends it into, the wording of a first fill, a scene with many people,
// people switched off, names with brackets and quotation marks, and full-width signs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachWorld } from '../extension/native-world.js';
import { attachBonds } from '../extension/native-bonds.js';
import { WORLD_LIMITS, conditionOf, handsValue, parseWorldReply, placeOf, projectWorld, storedWorld, wealthRows, worldPrompt, worldReplyEntries } from '../extension/ui/world-model.js';
import { renderWorldPanels, worldPlaces } from '../extension/ui/world-panels.js';
import { metPeople, presentNames } from '../extension/ui/bonds-panels.js';
import { renderRivals } from '../extension/ui/rivals.js';
import { acceptRivalProposal, addRivalProposal, exampleRivalProposal } from '../extension/ui/rival-model.js';
import { freshChatState } from '../extension/ui/workspace-state.js';

const hidden = (world, inventory = '', tag = 'World_Update') => `The story goes on.\n\n<!--\n${world ? `<${tag}>\n${world}\n</${tag}>\n` : ''}${inventory ? `<Inventory_Update>\n${inventory}\n</Inventory_Update>\n` : ''}-->`;
// The world after these replies, each [world lines, inventory lines].
function after(replies, { currencies = ['silver', 'gold'], ...options } = {}) {
  const entries = replies.flatMap(([world = '', inventory = ''], i) => { const message = { send_date: `d${i}`, mes: hidden(world, inventory) }; return worldReplyEntries(message, parseWorldReply(message.mes), i * 2 + 1); });
  return projectWorld(storedWorld({}), entries, { playerNames: ['Ari'], currencies, latest: replies.length * 2, ...options });
}
const purse = view => view.wealth.map(item => `${item.amount} ${item.currency}`).join(', ');
const spent = (...lines) => purse(after(lines.map(line => ['', line])));
const ops = (world, inventory = '') => parseWorldReply(hidden(world, inventory))?.ops ?? null;
const people = view => view.cast.map(person => [person.name, person.present, person.note]);

test('A currency is one, however the language bends it by its number', () => {
  for (const [first, then, amount] of [['12 srebrników', '3 srebrniki', 3], ['200 zł', '150 złotych', 150], ['12 złotych', '2 złote', 2], ['5 рублей', '3 рубля', 3], ['5 копеек', '1 копейка', 1], ['5 korun', '3 koruny', 3], ['5 sreber', '3 srebra', 3], ['5 rubli', '1 rubel', 1],
    ['12 Silbermünzen', '1 Silbermünze', 1], ['12 Kronen', '1 Krone', 1], ['5 kronor', '1 krona', 1], ['12 pièces d’argent', '1 pièce d’argent', 1], ['12 monedas de plata', '1 moneda de plata', 1], ['12 srebrnych monet', '3 srebrne monety', 3], ['5 серебряных монет', '3 серебряные монеты', 3], ['12 leke', '1 lek', 1],
    ['12 silver coins', '3 silver', 3], ['12 crowns', '1 crown', 1]]) {
    const name = first.replace(/^\d+ /, '').replace(/ coins$/, '');
    assert.equal(spent(`Wealth: ${first}`, `Wealth: ${then}`), `${amount} ${name}`, `${first}, ${then}`);
  }
  // Spent, found and written as an item it is the same money, also with the name first.
  assert.equal(spent('Wealth: 12 srebrników', 'Wealth-: 2 srebrniki | Why: chleb', 'Item+: srebrniki x3', 'Wealth+: 1 srebrnik'), '14 srebrników');
  assert.equal(spent('Wealth: 12 Kronen', 'Wealth: Krone 4'), '4 Kronen');
  // The form the player listed among the story's currencies is the one that is kept.
  assert.equal(purse(after([['', 'Wealth: 12 srebrników']], { currencies: ['srebrniki'] })), '12 srebrniki');
  assert.deepEqual(wealthRows({ wealth: [{ currency: 'srebrników', amount: 12 }] }, ['srebrniki', 'gold']).map(row => [row.currency, row.amount]), [['srebrników', 12], ['gold', 0]]);
});

test('Two currencies of a story are never joined', () => {
  for (const [first, then] of [['12 silver', '4 silver marks'], ['12 srebra', '3 srebrniki'], ['12 gold', '3 golden crowns'], ['12 marks', '3 markers'], ['12 Silber', '3 Silberlinge'], ['12 monedas de plata', '3 monedas de oro'], ['12 złotych monet', '3 srebrne monety'], ['5 dinars', '3 dineros']])
    assert.equal(spent(`Wealth: ${first}`, `Wealth: ${then}`), `${first}, ${then}`);
  // Named on one line they are two, and each keeps its own name from then on.
  assert.equal(spent('Wealth: 12 silver, 5 silver marks', 'Wealth: 4 silver marks'), '12 silver, 4 silver marks');
  assert.equal(purse(after([['', 'Wealth: 12 crowns, 5 gold crowns'], ['', 'Wealth: 3 crowns']], { currencies: ['crowns'] })), '3 crowns, 5 gold crowns');
  assert.equal(purse(after([['', 'Wealth: 5 gold crowns']], { currencies: ['gold', 'crowns'] })), '5 crowns');
  // A thing whose name begins like the money is a thing.
  assert.deepEqual(after([['', 'Wealth: 12 srebra\nItem+: Srebrny pierścień x1']]).items.map(item => item.name), ['Srebrny pierścień']);
});

const ask = (view, options = {}) => worldPrompt(view, { user: 'Ari', clockRuns: false, ...options });
const block = (text, tag) => new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`).exec(text.slice(text.lastIndexOf('<!--')))[1];
test('A listed currency is asked for under its own name', () => {
  assert.match(ask(after([['Loc: Halden', 'Wealth: 12 srebrników']])), /^Wealth: the new total of a currency that changed, such as 12 silver, with its name spelled exactly as listed \| Why:/m);
  assert.doesNotMatch(ask(after([['Loc: Halden', 'Items: nothing\nItem+: Rope']])), /spelled exactly as listed/);
});

test('A first fill is asked for in full, without the words of later changes', () => {
  const first = ask(after([])), lines = block(first, 'World_State');
  assert.doesNotMatch(first, /only when|Most replies need only|Thread-|^(?:Left|Offscreen|Item-|Item):/m);
  for (const field of ['Date', 'Season', 'Clock', 'Loc', 'Wx', 'Atmosphere', 'Scene phase', 'Arc', 'Ari.Outfit', 'Ari.Position', 'Ari.Condition', 'Ari.Hands', 'Name.Outfit', 'Name.Position', 'Name.Mood', 'Name.Agenda', 'Name.Hands', 'Name.Opinion', 'Thread+']) assert.ok(lines.split('\n').some(line => line.startsWith(`${field}: `)), field);
  // Afterwards the lines are those of a change again.
  const later = ask(after([['Date: 1 May, Year 417\nClock: 21:05\nLoc: Halden\nScene phase: Building\nArc: Setup']]));
  assert.match(later, /^Date: the full date with weekday, day, month and year$/m);
  assert.match(later, /Date, Season and Clock go into every block, changed or not.*Write them only when that shifts\./s);
  assert.match(block(later, 'World_Update'), /^Left: Name$/m);
  // The example copied word for word records nothing, whichever it is.
  for (const text of [first, later, ask(after([]), { body: true, quests: true }), ask(after([['Loc: Halden', 'Wealth: 2 gold']]), { body: true, quests: true })]) {
    const copied = parseWorldReply(`Text.\n${text.slice(text.lastIndexOf('<!--'), text.lastIndexOf('-->') + 3)}`);
    assert.deepEqual((copied?.ops ?? []).filter(op => !['pace', 'arc'].includes(op.field)), []);
  }
});

test('Each request asks for the date until the day, the month and the year are recorded', () => {
  const missing = ask(after([['Clock: 21:05\nLoc: Halden']]));
  assert.match(missing, /^Date: the full date with weekday, day, month and year$/m);
  assert.match(missing, /No date is recorded yet: write Date in full in this reply\./);
  assert.match(ask(after([['Loc: Halden\nDate: 1 May']])), /“1 May”, is missing its year: write Date in full in this reply\./);
  assert.doesNotMatch(ask(after([['Loc: Halden\nDate: 1 May, Year 417']])), /write Date in full/);
  // Switched off, or written in the character's own status block, it is not asked for here.
  assert.doesNotMatch(ask(after([['Loc: Halden']]), { off: ['date'] }), /Date/);
  assert.doesNotMatch(ask(after([['Loc: Halden']]), { card: [{ label: 'Date', show: true, feeds: 'date' }] }), /write Date in full/);
});

// A chat with the World State and Bonds of the host on it.
function story(extra = {}) {
  const slots = {}, events = new Map(), context = { name1: 'Ari', name2: 'Mira', chat: [], eventTypes: { GENERATION_STARTED: 'start' }, eventSource: { on: (type, fn) => events.set(type, [...(events.get(type) ?? []), fn]), removeListener() {} }, setExtensionPrompt: (key, text) => { slots[key] = text; } };
  const values = { ...structuredClone(freshChatState().values), ...extra };
  const host = { getContext: () => context, currentScope: () => 'chat', storage: { getItem: () => JSON.stringify({ values }) }, isReleaseSelected: async () => true };
  const world = attachWorld(host); attachBonds(host);
  return { values, turn(...lines) { context.chat.push({ name: 'Ari', is_user: true, mes: 'On.', send_date: 'u' }, { name: 'Mira', is_user: false, mes: hidden(...lines), send_date: `d${context.chat.length}` }); return this; },
    state: () => ({ nativeMode: true, host: { worldState: world.read() }, subtabs: {}, values }),
    async ask() { for (const fn of events.get('start')) await fn('normal', {}, false); return { ...slots }; } };
}
test('Injuries are left to Body State and quests to the journal while those are on', async () => {
  const told = story().turn('Loc: Halden\nAri.Condition: tired');
  let prompt = (await told.ask())['radiance-within:world-state'];
  assert.match(prompt, /^Ari\.Condition: a passing state and why, .*never an injury, which belongs to Body State/m);
  assert.match(prompt, /A thread is an open question or tension; quests and tasks belong to the quest journal\./);
  assert.match(prompt, /^Thread\+: a new open question or tension$/m);
  Object.assign(told.values, { 'bodyState.enabled': false, 'questState.tracking': false });
  prompt = (await told.ask())['radiance-within:world-state'];
  assert.doesNotMatch(prompt, /Body State|quest journal/);
  assert.match(prompt, /^Thread\+: a new open goal$/m);
});

const crowd = Array.from({ length: WORLD_LIMITS.cast }, (_, i) => `Guest ${String.fromCharCode(65 + i)}`);
const full = crowd.flatMap(name => ['Outfit: Coat', 'Position: By the wall', 'Mood: Calm', 'Agenda: Wait', 'Hands: A mug', 'Opinion: Curious'].map(line => `${name}.${line}`));
test('A scene of 24 people with every field, its threads and all items is read whole', () => {
  const scene = ['Date: 1 May, Year 417', 'Season: Spring', 'Clock: 18:40', 'Loc: Hall', 'Wx: Rain', 'Atmosphere: Warm', 'Scene phase: Building', 'Arc: Setup', 'Ari.Outfit: Cloak', 'Ari.Position: Door', 'Ari.Condition: Tired', 'Ari.Hands: Empty'];
  const threads = Array.from({ length: WORLD_LIMITS.threads }, (_, i) => `Thread+: Question ${i} of the night`), items = Array.from({ length: WORLD_LIMITS.items }, (_, i) => `Item+: Thing ${i + 1000} (bag)`);
  const view = after([[[...scene, ...full, ...threads].join('\n'), [...items, 'Wealth: 12 silver'].join('\n')]]);
  assert.deepEqual([view.cast.length, view.cast.every(person => person.outfit && person.opinion && person.hands), view.threads.length, view.items.length, purse(view)], [24, true, 8, 60, '12 silver']);
  assert.deepEqual([view.events, view.dropped], [[], 0]);
});
test('What a reply writes past the limit is said to be left out', () => {
  const lines = Array.from({ length: WORLD_LIMITS.ops + 7 }, (_, i) => `${crowd[i % 24]}.Mood: Calm ${i}`).join('\n');
  assert.deepEqual(after([[lines]]).events, [{ kind: 'world-long', at: 2, name: 7 }]);
  const told = story().turn(lines);
  assert.match(renderWorldPanels('world', told.state()), /Reply 2 wrote more than 240 lines about the scene, so its last 7 were left out\./);
});

test('The plan knows what positions said before, since the story came to this place', () => {
  const told = story().turn('Loc: Inn, Cellar\nPresent: Mira\nMira.Position: By the barrels\nAri.Position: On the stairs').turn('Loc: Inn, Common Room\nMira.Position: On the bench\nAri.Position: At the bar').turn('Mira.Position: Humming a song').turn('Mira.Position: Humming a song\nAri.Position: Smiling at Mira');
  const places = worldPlaces(told.state());
  assert.deepEqual([places.cast, places.userPosition, places.userWas], [[{ name: 'Mira', position: 'Humming a song', was: ['On the bench'] }], 'Smiling at Mira', ['At the bar']]);
});

test('With the people in the scene switched off nobody is taken to be there', async () => {
  const saved = { 'world.cast': [{ name: 'Mira', present: true, position: 'at the bar', opinion: 'fond' }], 'world.player': { position: 'by the door' } };
  const on = story(saved).turn('Loc: Inn, Common Room\nClock: 20:00'), off = story({ ...saved, 'world.off': ['cast'] }).turn('Loc: Old Lighthouse, Lamp Room\nClock: 23:00');
  assert.deepEqual([worldPlaces(on.state()).cast, presentNames(on.state()), metPeople(on.state(), { people: [] }).length], [[{ name: 'Mira', position: 'at the bar' }], ['Mira'], 1]);
  const state = off.state();
  assert.deepEqual([worldPlaces(state).cast, worldPlaces(state).userPosition, presentNames(state), metPeople(state, { people: [] })], [[], 'by the door', [], []]);
  assert.match((await on.ask())['radiance-within:bonds'], /^Mira: /m);
  assert.doesNotMatch((await off.ask())['radiance-within:bonds'], /^Mira: /m);
  // A position that is switched off no longer places anyone either.
  assert.deepEqual([worldPlaces(story({ ...saved, 'world.off': ['position'] }).state()).cast, worldPlaces(story({ ...saved, 'world.off': ['player'] }).state()).userPosition], [[{ name: 'Mira', position: '' }], '']);
  const rival = exampleRivalProposal(), rivals = acceptRivalProposal(addRivalProposal({ proposals: [], established: [], dismissedTriggers: [] }, rival), rival.id), there = { ...saved, 'world.cast': [{ name: rival.profile.name, present: true }] };
  const drawn = extra => { const told = story({ ...there, ...extra }), live = told.state(); live.values['rivalState.data'] = rivals; return renderRivals(live); };
  assert.match(drawn({}), /rv-near-label/);
  assert.doesNotMatch(drawn({ 'world.off': ['cast'] }), /rv-near-label/);
  assert.equal(state.values['world.cast'].length, 1, 'what was recorded is kept');
});

test('A name with brackets stays whole', () => {
  const cooks = ['Jo (the cook).Mood: Bored\nJo (the guard).Mood: Calm'];
  assert.deepEqual(people(after([cooks, ['Offscreen: Jo (the cook) = in the kitchen, back soon']])), [['Jo (the cook)', false, 'in the kitchen, back soon'], ['Jo (the guard)', true, '']]);
  assert.deepEqual(people(after([cooks, ['Left: Jo (the guard)']])), [['Jo (the cook)', true, '']]);
  assert.deepEqual(people(after([['Tomas.Mood: Calm\nJo.Mood: Calm'], ['Offscreen: Tomas (in the yard)\nOffscreen: Jo (the cook) = in the loft (back soon)']])), [['Tomas', false, 'in the yard'], ['Jo', false, 'in the loft (back soon)']]);
  const items = (...lines) => after(lines.map(line => ['', line])).items.map(item => [item.name, item.qty, placeOf(item.note), conditionOf(item.note)]);
  const ropes = 'Item+: Rope (10 m) x1 (in the pack)\nItem+: Rope (20 m) x1 (in the pack)';
  assert.deepEqual(items(ropes, 'Item: Rope (10 m) (at the belt)'), [['Rope (10 m)', 1, 'belt', ''], ['Rope (20 m)', 1, 'pack', '']]);
  assert.deepEqual(items(ropes, 'Item-: Rope (20 m) | Why: lost'), [['Rope (10 m)', 1, 'pack', '']]);
  assert.deepEqual(items(ropes, 'Item+: Rope (10 m)'), [['Rope (10 m)', 2, 'pack', ''], ['Rope (20 m)', 1, 'pack', '']]);
  assert.deepEqual(items('Item+: Letter (from Mira) x1 (desk)', 'Item: Letter (from Mira) (bag)'), [['Letter (from Mira)', 1, 'bag', '']]);
  // A size alone says what a thing is like, not where it is.
  assert.deepEqual(items('Item+: Rope (10 m) (at the belt)'), [['Rope', 1, 'belt', '10 m']]);
});

test('Quotation marks go only when they stand around the whole value', () => {
  for (const [value, want] of [['"Loud" and merry', '"Loud" and merry'], ['Loud and "merry"', 'Loud and "merry"'], ['“Loud” and “merry”', '“Loud” and “merry”'], ['"Loud and merry"', 'Loud and merry'], ['„Głośno”', 'Głośno'], ["'Calm'", 'Calm']]) assert.equal(after([[`Atmosphere: ${value}`]]).scene.mood, want);
  assert.equal(after([['Loc: Karczma „Pod Latarnią”']]).scene.location, 'Karczma „Pod Latarnią”');
  assert.equal(handsValue('a copy of "The Road"'), 'a copy of "The Road"');
  assert.deepEqual(people(after([['Tom "Old Dog".Mood: Calm']])), [['Tom "Old Dog"', true, '']]);
});

test('Lines with full-width signs are read like the plain ones', () => {
  for (const [wide, plain] of [['Item＋：回復薬×２（鞄）｜Why：贈り物', 'Item+: 回復薬 x2 (鞄) | Why: 贈り物'], ['Item－：回復薬 x１｜Why：飲んだ', 'Item-: 回復薬 x1 | Why: 飲んだ'], ['Items：剣（背中）、林檎３個（鞄）', 'Items: 剣 (背中), 林檎 x3 (鞄)'], ['Items：剑（背上），盾牌（背上）；苹果 x3（包）', 'Items: 剑 (背上), 盾牌 (背上); 苹果 x3 (包)'],
    ['Wealth：３４ 銀貨、５ 金貨｜Why：報酬', 'Wealth: 34 銀貨, 5 金貨 | Why: 報酬'], ['Wealth：银币1，250枚，金币5枚', 'Wealth: 银币1250枚, 金币5枚'], ['アリ．Item+：縄 ｜ Where：鞄 ｜ Qty：２', 'アリ.Item+: 縄 | Where: 鞄 | Qty: 2'], ['Item-：りんご、パン', 'Item-: りんご, パン']]) {
    const [one, two] = [ops('', wide), ops('', plain)].map(list => list?.map(({ name, ...op }) => ({ ...op, name: name?.replace(/、|, /g, '/') })));
    assert.ok(one?.length, wide); assert.deepEqual(one, two, wide);
  }
  assert.deepEqual(ops('ミラ．Mood：不安\nOffscreen：レム＝台所、ラム＝庭\nThread－：＃２、＃３\nClock：１４：３５'), ops('ミラ.Mood: 不安\nOffscreen: レム = 台所, ラム = 庭\nThread-: #2, #3\nClock: 14:35'));
  assert.deepEqual(people(after([['ミラ（女将）.Mood：不安\nレム.Mood：静か'], ['Offscreen：ミラ（女将）＝台所、すぐ戻る\nLeft：レム（帰宅）']])), [['ミラ（女将）', false, '台所、すぐ戻る']]);
  // Prose keeps its own signs.
  assert.deepEqual(ops('Atmosphere：静か、暖かい（少し）', 'Item+：剣｜Why：ミラから、贈り物（感謝）').map(op => op.value ?? op.why), ['静か、暖かい（少し）', 'ミラから、贈り物（感謝）']);
  assert.equal(ops('No changes。'), null);
});
