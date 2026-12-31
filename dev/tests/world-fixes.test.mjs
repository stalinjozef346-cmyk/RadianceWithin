// World State and Inventory: the last reply swiped or deleted after an edit, dates of any
// calendar and language, several people on one line, money in every notation, and other
// shapes a reply writes its lines in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachWorld } from '../extension/native-world.js';
import { attachSeeds } from '../extension/native-seeds.js';
import { branchValues } from '../extension/chat-branch.js';
import { dateParts, monthIndex, rollDate } from '../extension/ui/world-clock.js';
import { presentNames, wealthEntries } from '../extension/ui/world-model.js';
import { handleWorldAction, worldView } from '../extension/ui/world-panels.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';

const hidden = (world, inventory = '', seeds = '') => 'The story goes on.\n\n<!--\n' + [['World', world], ['Inventory', inventory], ['Seeds', seeds]].filter(([, body]) => body).map(([tag, body]) => `<${tag}_Update>\n${body}\n</${tag}_Update>`).join('\n') + '\n-->';
// A chat with the tracker and the pages on it, as SillyTavern runs them.
function story(extra = {}) {
  const saved = new Map(), events = new Map(), slots = {}, context = { name1: 'Kai', name2: 'Mira', chat: [],
    eventTypes: { GENERATION_STARTED: 'start', GENERATION_ENDED: 'end' }, eventSource: { on: (type, fn) => events.set(type, [...(events.get(type) ?? []), fn]), removeListener() {} }, setExtensionPrompt: (key, text) => { slots[key] = text; } };
  const values = { ...structuredClone(freshChatState().values), ...extra }, save = () => saved.set('chat', JSON.stringify({ values }));
  save();
  const host = { getContext: () => context, currentScope: () => 'chat', storage: { getItem: key => saved.get(key) ?? null }, isReleaseSelected: async () => true };
  const world = attachWorld(host); attachSeeds(host);
  let minute = 0;
  const date = () => new Date(1.7e12 + ++minute * 60000).toISOString();
  const state = () => ({ nativeMode: true, host: { worldState: world.read() }, subtabs: {}, values });
  const told = { values, context, save,
    turn(...lines) {
      context.chat.push({ name: context.name1, is_user: true, mes: 'I go on.', send_date: date() });
      const mes = hidden(...lines), at = date();
      context.chat.push({ name: 'Mira', is_user: false, mes, swipe_id: 0, swipes: [mes], send_date: at, gen_started: at, swipe_info: [{ send_date: at, gen_started: at }] });
      return told;
    },
    swipe(...lines) {
      const message = context.chat.at(-1), at = date();
      message.mes = hidden(...lines); message.swipe_id = message.swipes.push(message.mes) - 1; message.send_date = message.gen_started = at; message.swipe_info.push({ send_date: at, gen_started: at });
      return told;
    },
    swipeTo(id) { const message = context.chat.at(-1); message.swipe_id = id; message.mes = message.swipes[id]; Object.assign(message, message.swipe_info[id]); return told; },
    edit(action, data = {}) { const live = state(); handleWorldAction(`world:${action}`, { dataset: data, closest: () => null }, { state: live, changed: save, render() {}, closeModal() {}, toast() {}, modal() {} }); return told; },
    async ask(type = 'normal') { for (const fn of events.get('start')) await fn(type, {}, false); const prompts = { ...slots }; for (const fn of events.get('end') ?? []) await fn(); return prompts; },
    view: () => { const pop = world.view().view, page = worldView(state()); assert.deepEqual([page.scene.date, page.scene.clock, page.cast, page.items, page.wealth, page.threads], [pop.scene.date, pop.scene.clock, pop.cast, pop.items, pop.wealth, pop.threads], 'the page and the window show the same'); return pop; },
  };
  return told;
}
const things = view => view.items.map(item => `${item.name} x${item.qty}`), purse = view => view.wealth.map(item => `${item.amount} ${item.currency}`);
const here = view => view.cast.filter(person => person.present).map(person => person.name);
const START = ['Date: 1 May, Year 417\nClock: 16:45\nLoc: Loot house\nRem.Mood: calm\nRam.Mood: smug\nEmilia.Mood: warm\nThread+: Find Felt in the slums\nThread+: Buy bread', 'Item+: Wallet (pocket)\nItem+: Apple x5 (bag)\nItem+: Rope (bag)\nItem+: Phone (pocket)\nWealth: 14 silver, 3 gold'];

test('After an edit of your own, a swiped or deleted last reply leaves neither its time nor its items behind', async () => {
  const later = ['Date: 2 May, Year 417\nClock: 21:00\nLoc: Rooftop\nFelt.Mood: cocky\nLeft: Rem', 'Item+: Dagger\nItem-: Phone\nItem+: Apple x2\nWealth-: 4 silver'];
  for (const edit of [story => story.edit('item-more', { name: 'Wallet' }), story => story.edit('part', { part: 'weather' }), story => story.edit('person-away', { name: 'Ram' }), story => story.edit('tracking', { part: 'inventory' }).edit('tracking', { part: 'inventory' })]) {
    const told = edit(story().turn(...START).turn(...later)), before = told.view();
    assert.deepEqual([before.scene.clock, before.scene.location, things(before).includes('Dagger x1'), things(before).some(item => /Phone/.test(item))], ['21:00', 'Rooftop', true, false], 'an edit changes nothing else');
    // The swipe is asked for from the world before the reply it replaces.
    assert.match((await told.ask('swipe'))['radiance-within:world-state'], /Clock: 16:45\nLoc: Loot house/);
    let view = told.swipe('Clock: 17:10\nLoc: Cellar', 'Item+: Purse').view();
    assert.deepEqual([view.scene.date, view.scene.clock, view.scene.location], ['1 May, Year 417', '17:10', 'Cellar']);
    assert.ok(here(view).includes('Rem') && !here(view).includes('Felt'));
    assert.deepEqual(things(view).filter(item => !/Wallet/.test(item)), ['Apple x5', 'Rope x1', 'Phone x1', 'Purse x1']);
    assert.deepEqual(purse(view), ['14 silver', '3 gold']);
    assert.deepEqual(view.events, []);
    // The story goes on from there, and the first version comes back as it was.
    assert.equal(told.turn('Clock: 17:40', '').view().scene.clock, '17:40');
    told.context.chat.length -= 2;
    view = told.swipeTo(0).view();
    assert.deepEqual([view.scene.date, view.scene.clock, things(view).includes('Dagger x1')], ['2 May, Year 417', '21:00', true]);
    told.context.chat.length -= 2;
    view = told.view();
    assert.deepEqual([view.scene.date, view.scene.clock, things(view).includes('Dagger x1'), things(view).includes('Phone x1')], ['1 May, Year 417', '16:45', false, true]);
  }
});

test('Your own change stays when the last reply is swiped, also through a second edit', () => {
  const told = story().turn(...START).turn('Clock: 21:00\nEmilia.Mood: cross', 'Item+: Dagger\nItem+: Apple x2').edit('item-more', { name: 'Wallet' }).edit('item-more', { name: 'Apple' }).edit('clock-add', { minutes: '15' });
  let view = told.view();
  assert.deepEqual([things(view), view.scene.clock], [['Wallet x2', 'Apple x8', 'Rope x1', 'Phone x1', 'Dagger x1'], '21:15']);
  // One apple more than before that reply, and a quarter of an hour later.
  view = told.swipe('Rem.Mood: glad').view();
  assert.deepEqual([things(view), view.scene.clock, view.cast.find(person => person.name === 'Emilia').mood], [['Wallet x2', 'Apple x6', 'Rope x1', 'Phone x1'], '17:00', 'warm']);
  // An edit after the swipe takes the new version in and forgets the old one, which still counts when it comes back.
  view = told.edit('item-more', { name: 'Rope' }).swipeTo(0).view();
  assert.deepEqual(things(view), ['Wallet x2', 'Apple x8', 'Rope x2', 'Phone x1', 'Dagger x1']);
  assert.deepEqual([view.scene.clock, view.cast.find(person => person.name === 'Rem').mood], ['21:00', 'calm']);
  // What was edited away is gone from the older world too, and starting over empties it.
  told.edit('person-remove-confirm', { name: 'Ram' });
  assert.ok(!here(told.swipe('Clock: 17:00').view()).includes('Ram'));
  told.edit('inventory-reset-confirm');
  view = told.swipe('Clock: 17:05', 'Item+: Lamp').view();
  assert.deepEqual([things(view), purse(view)], [['Lamp x1'], []]);
});

test('Replies written after going back count in full, without the world before the last reply too', () => {
  for (const older of [false, true]) {
    const told = story().turn(...START).turn('Clock: 18:00').turn('Date: 3 May, Year 417\nClock: 20:00', 'Item+: Dagger').edit('item-more', { name: 'Wallet' });
    if (older) { told.values['world.before'] = null; told.save(); }
    told.context.chat.length = 2;
    let view = told.turn('Clock: 17:00\nLoc: Bridge', 'Item+: Map').view();
    assert.deepEqual([view.scene.clock, view.scene.location, things(view).includes('Map x1')], ['17:00', 'Bridge', true]);
    // This one stands where the last reply taken in stood, and is not a new version of it.
    view = told.turn('Clock: 23:50', 'Item+: Fishing rod\nWealth-: 5 silver').view();
    assert.deepEqual([view.scene.clock, things(view).includes('Fishing rod x1'), purse(view), view.events], ['23:50', true, ['9 silver', '3 gold'], []]);
    // The day still turns at midnight.
    assert.equal(told.turn('Clock: 00:20').view().scene.date, older ? '4 May, Year 417' : '2 May, Year 417');
  }
});

test('An older reply corrected by hand after an edit does not bring its old news back', () => {
  const told = story().turn(...START).turn('Clock: 18:00\nLoc: Bridge', 'Item+: Map').turn('Clock: 19:00\nLoc: Harbor', 'Items: nothing').edit('item-more', { name: 'Wallet' });
  told.context.chat[3].mes = told.context.chat[3].mes.replace('18:00', '18:05').replace('Map', 'Old map');
  const view = told.view();
  assert.deepEqual([view.scene.clock, view.scene.location, things(view).filter(item => /map/i.test(item))], ['19:00', 'Harbor', ['Map x1']]);
});

test('The world before the last reply is saved with the chat, checked, and goes along to a branch', () => {
  const told = story().turn(...START).turn('Clock: 21:00', 'Item+: Dagger').edit('item-more', { name: 'Wallet' });
  const saved = JSON.parse(JSON.stringify(told.values));
  assert.equal(saved['world.before'].index, 3);
  assert.equal(saved['world.before'].keys.length, 2);
  const clean = validateValues(saved, { strict: true, nativeMode: true });
  assert.deepEqual(clean['world.before'], saved['world.before']);
  for (const broken of [{ index: -1, keys: ['x'], values: {} }, 'text', { index: 3, keys: [], values: {} }, { index: 3, keys: ['nope'], values: {} }]) {
    assert.equal(validateValues({ ...saved, 'world.before': broken }, { strict: false, nativeMode: true })['world.before'], null);
    if (!broken.keys?.includes?.('nope')) assert.throws(() => validateValues({ ...saved, 'world.before': broken }, { strict: true, nativeMode: true }), /world\.before/);
  }
  // A branch from before that reply still fits: it goes on from the world without it.
  const taken = chat => branchValues(saved, chat).some(group => group.includes('world.cast'));
  assert.ok(taken(told.context.chat) && taken(told.context.chat.slice(0, 2)));
  // So does one from a few replies earlier, and one from before all of them does not.
  assert.ok(taken([]));
  const long = story().turn(...START).turn('Clock: 17:00').turn('Clock: 18:00').turn('Clock: 19:00').turn('Clock: 20:00').turn('Clock: 21:00').edit('item-more', { name: 'Wallet' }), kept = n => branchValues(long.values, long.context.chat.slice(0, n)).some(group => group.includes('world.cast'));
  assert.deepEqual([12, 10, 4, 2, 0].map(kept), [true, true, true, false, false]);
  assert.equal(freshChatState().values['world.before'], null);
});

test('Several replies deleted after an edit of your own take their time, places, people and items along, and the edit stays', async () => {
  const told = story().turn(...START).turn('Clock: 18:00\nLoc: Rooftop\nFelt.Mood: cocky\nLeft: Rem', 'Item+: Dagger\nWealth-: 4 silver').turn('Clock: 19:00\nFelt.Mood: angry\nOffscreen: Emilia = back soon', 'Item-: Apple x2').turn('Date: 2 May, Year 417\nClock: 08:00\nLoc: Royal castle, gate\nReinhard.Mood: calm', 'Item+: Pass');
  const back = [], say = view => [view.scene.date, view.scene.clock, view.scene.location, here(view).join(), things(view).join(), purse(view).join()];
  const all = [...told.context.chat], cut = n => { told.context.chat.length = 0; told.context.chat.push(...all.slice(0, n * 2)); };
  for (let n = 4; n >= 1; n--) { cut(n); back[n] = say(told.view()); }
  assert.equal(new Set(back.slice(1).map(String)).size, 4);
  cut(4); told.edit('item-more', { name: 'Wallet' });
  const saved = JSON.stringify(told.values['world.before']);
  const mine = list => list.map((part, i) => i === 4 ? part.replace('Wallet x1', 'Wallet x2') : part);
  for (let n = 4; n >= 1; n--) { cut(n); assert.deepEqual(say(told.view()), mine(back[n]), `back to ${n}`); }
  // The deleted ones written anew count from there.
  cut(2); told.turn('Clock: 18:30', 'Item+: Lamp');
  assert.deepEqual([told.view().scene.clock, told.view().scene.location, things(told.view()).includes('Lamp x1'), things(told.view()).some(item => /Pass/.test(item)), things(told.view()).includes('Wallet x2')], ['18:30', 'Rooftop', true, false, true]);
  // Kept small: a later world names what it shares with the one after it by its place there.
  cut(4); const clean = validateValues(JSON.parse(JSON.stringify(told.values)), { strict: true, nativeMode: true });
  assert.equal(JSON.stringify(clean['world.before']), saved);
  assert.ok(JSON.stringify(told.values['world.before'].earlier.values).length < JSON.stringify(told.values['world.before'].values).length / 2);
  // A broken one is dropped.
  for (const broken of [{ earlier: 'x' }, { earlier: { index: 9, keys: ['world-x'], values: {} } }]) assert.equal(validateValues({ ...told.values, 'world.before': { ...told.values['world.before'], ...broken } }, { strict: false, nativeMode: true })['world.before'].earlier, undefined);
});

test('A new persona name in the middle of a chat is still the player', async () => {
  const told = story().turn('Kai.Outfit: Black tracksuit\nKai.Hands: A map\nRem.Mood: calm', 'Items: nothing');
  told.context.name1 = 'Subaru';
  const view = told.view();
  assert.deepEqual([here(view), view.player.outfit, view.player.hands], [['Rem'], 'Black tracksuit', 'A map']);
  assert.match((await told.ask())['radiance-within:world-state'], /^Subaru\.Outfit: Black tracksuit$/m);
});

test('Dates are read in any calendar and language, and roll over at midnight', () => {
  // As written, then its day, month and year, then the day after.
  for (const [date, day, month, year, next] of [
    ['14 Emberfall, Year 812', '14', 'Emberfall', '812', '15 Emberfall, Year 812'], ['14th of Emberfall, 812 AE', '14', 'Emberfall', '812 AE', '15th of Emberfall, 812 AE'],
    ['Thornsday, 14 Emberfall 812', '14', 'Emberfall', '812', '15 Emberfall 812'], ['Last Seed 17, 4E 201', '17', 'Last Seed', '201', 'Last Seed 18, 4E 201'], ['30 Emberfall', '30', 'Emberfall', '', '31 Emberfall'],
    ['Month 3, Day 12, Year 417', '12', 'Month 3', '417', 'Month 3, Day 13, Year 417'], ['May the 4th, Year 417', '4', 'May', '417', 'May the 5th, Year 417'], ['1 May 12', '1', 'May', '12', '2 May 12'], ['31 Dec 2026', '31', 'Dec', '2026', '1 Jan 2027'],
    ['2026-12-31', '31', 'December', '2026', '2027-01-01'], ['23.12.2026', '23', 'December', '2026', '24.12.2026'], ['12/23/2026', '23', 'December', '2026', '12/24/2026'],
    ['1. Mai, Jahr 417', '1', 'Mai', '417', '2. Mai, Jahr 417'], ['Dienstag, 31. Dezember 417', '31', 'Dezember', '417', 'Mittwoch, 1. Januar 418'], ['30. April 417', '30', 'April', '417', '1. Mai 417'],
    ['31 мая 417 года', '31', 'мая', '417', '1 июня 417 года'], ['12 maja 1024', '12', 'maja', '1024', '13 maja 1024'], ['31 de diciembre de 2026', '31', 'diciembre', '2026', '1 de enero de 2027'], ['1er mai, An 417', '1', 'mai', '417', '2 mai, An 417'],
    ['417年12月31日', '31', '12月', '417', '418年1月1日'], ['5月1日（土）', '1', '5月', '', '5月2日（日）'], ['417년 5월 31일', '31', '5월', '417', '417년 6월 1일'],
    ['31 December, Year 417', '31', 'December', '417', '1 January, Year 418'], ['31 December, 44 BC', '31', 'December', '44 BC', '1 January, 43 BC'], ['Day 3 of May', '3', 'May', '', 'Day 4 of May'],
  ]) {
    const parts = dateParts(date);
    assert.deepEqual([parts.day, parts.month, parts.year, rollDate(date, 1)], [day, month, year, next], date);
  }
  for (const [date, count, next] of [['Day 3', '3', 'Day 4'], ['Tag 3', '3', 'Tag 4'], ['День 5', '5', 'День 6'], ['3日目', '3', '4日目'], ['Day 3 of the siege', '', 'Day 4 of the siege']]) assert.deepEqual([dateParts(date).count, rollDate(date, 1)], [count, next], date);
  // Not a day of any month, or a date that can be read two ways: left as written.
  for (const date of ['Week 2, Year 417', 'Week 2 of Frostmoon', '3 Days Later', 'Chapter 4', '05/06/2026', 'Early spring', 'The night of the ball']) assert.deepEqual([dateParts(date).day, dateParts(date).month, rollDate(date, 1)], ['', '', date], date);
  assert.deepEqual(['May', 'мая', 'Dezember', '12月', 'Emberfall', ''].map(monthIndex), [4, 4, 11, 11, -1, -1]);
});

test('In a calendar of its own or in another language the story’s day advances, its prompt asks for no more than an unknown weekday, and seeds come due', async () => {
  for (const [first, last, next] of [['14 Emberfall, Year 812', '19 Emberfall, Year 812', '15 Emberfall, Year 812'], ['2026-12-23', '2026-12-28', '2026-12-24'], ['1. Mai, Jahr 417', '6. Mai, Jahr 417', '2. Mai, Jahr 417'], ['5月1日、417年', '5月6日、417年', '5月2日、417年'], ['29 мая 417 года', '3 июня 417 года', '30 мая 417 года']]) {
    const told = story().turn(`Date: ${first}\nClock: 23:40\nLoc: Inn`, 'Items: nothing', 'Planted: S1 | threat | The raiders strike the inn | When: within 3 days | Known: no');
    assert.equal(told.turn('Clock: 00:20').view().scene.date, next);
    // A calendar of its own, or one written in signs, does not say which weekday it is.
    const ask = (await told.ask())['radiance-within:world-state'];
    if (/Emberfall|月/.test(first)) assert.match(ask, /is missing its weekday: write/); else assert.doesNotMatch(ask, /is missing its/);
    assert.match((await told.turn(`Date: ${last}\nClock: 09:00`).ask())['radiance-within:seeds'], /- S1 [^\n]*its time has passed/, first);
  }
});

test('Several people on one line are each of them, when nobody goes by the whole of it', () => {
  const after = line => { const view = story().turn(...START).turn(line).view(); return view.cast.map(person => `${person.name}${person.present ? '' : ` (${person.note})`}: ${person.mood}`); };
  const all = { Rem: 'Rem: calm', Ram: 'Ram: smug', Emilia: 'Emilia: warm' };
  for (const line of ['Left: Rem, Ram', 'Left: Rem and Ram', 'Left: Rem & Ram (went home)', 'Left: Rem; Ram', 'Left: Rem und Ram', 'Left: Rem went home, Ram']) assert.deepEqual(after(line), [all.Emilia], line);
  for (const line of ['Offscreen: Rem and Ram = in the kitchen', 'Offscreen: Rem, Ram = in the kitchen', 'Offscreen: Rem = in the kitchen; Ram = in the kitchen']) assert.deepEqual(after(line), ['Rem (in the kitchen): calm', 'Ram (in the kitchen): smug', all.Emilia], line);
  assert.deepEqual(after('Offscreen: Rem in the kitchen')[0], 'Rem (in the kitchen): calm');
  for (const line of ['Rem & Ram.Mood: worried', 'Rem, Ram.Mood: worried', 'Rem and Ram.Mood: worried']) assert.deepEqual(after(line), ['Rem: worried', 'Ram: worried', all.Emilia], line);
  assert.deepEqual(after('Left: Everyone\nEmilia.Mood: alone'), ['Emilia: alone']);
  // Somebody named only in the reason stays, and an unknown pair or title is not taken apart wrongly.
  assert.deepEqual(after('Left: Rem, angry at Ram'), [all.Ram, all.Emilia]);
  assert.deepEqual(after('Ton, Chin and Kan.Mood: menacing').slice(3), ['Ton: menacing', 'Chin: menacing', 'Kan: menacing']);
  assert.deepEqual(after('Aldric, King of Rim.Mood: proud').slice(3), ['Aldric, King of Rim: proud']);
  assert.deepEqual(after('The innkeeper and his wife.Mood: tired').slice(3), ['The innkeeper and his wife: tired']);
  // The player on such a line is the player.
  const view = story().turn(...START).turn('Kai and Rem.Hands: Empty').view();
  assert.deepEqual([view.player.hands, view.cast.length], ['Empty', 3]);
  assert.deepEqual(presentNames('Rem und Ram, Beatrice'), ['Rem', 'Ram', 'Beatrice']);
});

test('Money is read in every notation, and an empty purse is empty', () => {
  const read = text => wealthEntries(text).map(({ currency, amount }) => `${amount} ${currency}`).join(', ');
  for (const [text, want] of [['12,50 Euro', '12.5 Euro'], ['1.250,75 €', '1250.75 euros'], ['40 €', '40 euros'], ['40€', '40 euros'], ['€40', '40 euros'], ['₹500', '500 rupees'], ['US$40', '40 dollars'], ['1.250 Goldmünzen', '1250 Goldmünzen'], ['1 250 рублей', '1250 рублей'], ["1'250 Franken", '1250 Franken'],
    ['1 gold 20 silver', '1 gold, 20 silver'], ['3 gp 5 sp', '3 gp, 5 sp'], ['20 silver & 5 copper', '20 silver, 5 copper'], ['1 Gold und 20 Silber', '1 Gold, 20 Silber'], ['銀貨12枚', '12 銀貨'], ['one gold', '1 gold'], ['100k credits', '100000 credits'], ['2.5 million credits', '2500000 credits'], ['12 silver remaining', '12 silver'], ['14 silver - 2 silver = 12 silver', '12 silver'], ['12 silver, no gold', '12 silver, 0 gold'],
    ['1,250 credits', '1250 credits'], ['12 silver,3 gold', '12 silver, 3 gold'], ['14 → 12 silver', '12 silver'], ['3 rings of 20 gold', ''], ['five hundred gold', '']]) assert.equal(read(text), want, text);
  const after = line => purse(story().turn(...START).turn('Clock: 17:00', line).view());
  for (const line of ['Wealth: none', 'Wealth: none | Why: robbed', 'Wealth: 0', 'Wealth: nothing', 'Wealth: no money carried', 'Wealth-: all']) assert.deepEqual(after(line), ['0 silver', '0 gold'], line);
  for (const line of ['Wealth: unchanged', 'Wealth: none | Why: nothing changed', 'Wealth-: none', 'Wealth+: none']) assert.deepEqual(after(line), ['14 silver', '3 gold'], line);
  assert.deepEqual(after('Gold: none'), ['14 silver', '0 gold']);
  const view = story().turn(...START).turn('', 'Wealth: none | Why: robbed').view();
  assert.deepEqual(view.log.slice(-2).map(entry => [entry.name, entry.from, entry.to, entry.why]), [['silver', 14, 0, 'robbed'], ['gold', 3, 0, 'robbed']]);
});

test('With more than ten people present the prompt tells of those the story spoke of last', async () => {
  const guests = ['Anna', 'Bruno', 'Clara', 'Dorian', 'Edda', 'Felix', 'Greta', 'Hugo', 'Ines', 'Jonas'];
  const told = story().turn('Loc: Ballroom\nEmilia.Mood: warm\nRem.Mood: calm').turn(guests.map(name => `${name}.Mood: polite`).join('\n')).turn('Emilia.Mood: furious');
  const listed = async () => [...(await told.ask())['radiance-within:world-state'].split('</Current_World_State>')[0].matchAll(/^(\w+)\.Mood:/gm)].map(match => match[1]);
  assert.deepEqual(await listed(), ['Emilia', ...guests.slice(1)]);
  // An edit of your own keeps that.
  told.edit('part', { part: 'weather' });
  assert.deepEqual(await listed(), ['Emilia', ...guests.slice(1)]);
});

test('A clock line keeps its newest time, and a reply that names the day does not turn it as well', () => {
  const after = (line, extra = '') => { const { scene } = story().turn(...START).turn(line, extra).view(); return `${scene.date.split(',')[0]} ${scene.clock}`; };
  for (const [line, want] of [['Clock: 16:45 → 17:10', '1 May 17:10'], ['Clock: 16:45 -> 18:05', '1 May 18:05'], ['Clock: 16:45–17:10', '1 May 17:10'], ['Clock: from 16:45 to 17:10', '1 May 17:10'], ['Clock: 17:10 (25 minutes later)', '1 May 17:10'],
    ['Clock: 20.30', '1 May 20:30'], ['Clock: 20 Uhr', '1 May 20:00'], ['Clock: 20h', '1 May 20:00'], ['Clock: 午後8時30分', '1 May 20:30'], ['Clock：20：30', '1 May 20:30'], ['Clock: 2030', '1 May 20:30'], ['Clock: 24:00', '2 May 00:00'], ['Clock = 17:10', '1 May 17:10'],
    ['Clock: 08:00', '2 May 08:00'], ['Date: 1 May, Year 417\nClock: 08:00', '1 May 08:00'], ['Clock: 08:00\nDate: 2 May, Year 417', '2 May 08:00'], ['Clock: 18:00 (next day)', '2 May 18:00'], ['Time: 2 May, 16:45 → 18:00', '2 May 18:00'], ['Date: 1 May → 2 May, Year 417', '2 May 16:45'],
    ['Clock: 2h later', '1 May 18:45'], ['Clock: 16:00', '1 May 16:00']]) assert.equal(after(line), want, line);
  // The same through the character's own status block.
  const told = story({ 'world.card': [{ label: 'Date', feeds: 'date', show: true }, { label: 'Time', feeds: 'clock', show: true }] });
  const block = (date, time) => { told.turn('Rem.Mood: calm'); const message = told.context.chat.at(-1); message.mes = message.swipes[0] = `**Date:** ${date}\n**Time:** ${time}\n**Place:** Inn\n\n${message.mes}`; return told.view().scene; };
  block('1 May, Year 417', '16:45');
  const scene = block('1 May, Year 417', '08:00');
  assert.deepEqual([scene.date, scene.clock], ['1 May, Year 417', '08:00']);
});

test('Goals close by their number with or without the sign, and by "settled"', () => {
  const after = (...lines) => { const told = story().turn(...START); for (const line of lines) told.turn(line); return told.view().threads; };
  for (const line of ['Thread-: 1', 'Thread-: #1', 'Thread 1-: found her', 'Thread-: 1. Find Felt', 'Thread #1: settled']) assert.deepEqual(after(line), ['Buy bread'], line);
  assert.deepEqual(after('Thread-: 1', 'Thread-: 1'), []);
  assert.deepEqual(after('Thread-: 1, 2'), []);
  assert.deepEqual(after('Thread-: 9'), ['Find Felt in the slums', 'Buy bread']);
  assert.deepEqual(after('Thread+: #3 Find the smith').at(-1), 'Find the smith');
});

test('With Location switched off the first fill ends once something is recorded', async () => {
  const told = story({ 'world.off': ['location', 'player', 'cast', 'offscreen'] });
  assert.match((await told.ask())['radiance-within:world-state'], /nothing is recorded yet[^]*<World_State>/);
  told.turn('Date: 1 May, Year 417\nClock: 09:00', 'Items: nothing');
  const prompt = (await told.ask())['radiance-within:world-state'];
  assert.doesNotMatch(prompt, /nothing is recorded yet|<World_State>/);
  assert.match(prompt, /<World_Update>/);
});

test('Belongings are found in the shapes a reply writes them in', () => {
  const after = line => things(story().turn(...START).turn('', line).view());
  for (const [line, want] of [['Item-: Rope and apple', ['Wallet x1', 'Apple x4', 'Phone x1']], ['Item-: Rope, Apple x2', ['Wallet x1', 'Apple x3', 'Phone x1']], ['Item: Apple x5 → x3', ['Wallet x1', 'Apple x3', 'Rope x1', 'Phone x1']], ['Item-: Apple -3', ['Wallet x1', 'Apple x2', 'Rope x1', 'Phone x1']]]) assert.deepEqual(after(line), want, line);
  for (const [line, want] of [['Item+: Bolt x1,000 (chest)', 'Bolt x1000'], ['Item+: Меч х2', 'Меч x2'], ['Item+: りんご3個', 'りんご x3'], ['Item+: Torch: 2', 'Torch x2'], ['Item+ = Torch x2', 'Torch x2'], ['Item+: Letter, sealed', 'Letter, sealed x1'], ['Item+: Sword +1', 'Sword +1 x1']]) assert.equal(after(line).at(-1), want, line);
  for (const line of ['Item: Rope → backpack', 'Item: Rope (bag → backpack)']) assert.equal(story().turn(...START).turn('', line).view().items.find(item => item.name === 'Rope').note, 'backpack', line);
});
