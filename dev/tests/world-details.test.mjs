// What the World State says of everybody in the scene, of the player and of each item: asked for
// in full, asked for again while it is missing, and shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NPC_FIELDS, belongingsParts, emptyPerson, normalizeItems, parseWorldReply, projectWorld, rebaseWorld, worldPrompt } from '../extension/ui/world-model.js';

const hidden = (world, inventory = '') => `The rain keeps on.\n<!--\n${world ? `<World_Update>\n${world}\n</World_Update>\n` : ''}${inventory ? `<Inventory_Update>\n${inventory}\n</Inventory_Update>\n` : ''}-->`;
const after = (replies, options = {}) => projectWorld({}, replies.flatMap(([world, inventory], i) => (parseWorldReply(hidden(world, inventory))?.blocks ?? []).map(block => ({ ...block, index: i * 2 + 1 }))), { playerNames: ['Ari'], latest: replies.length * 2, ...options });
const ask = (view, options = {}) => worldPrompt({ ...view, inventoryStarted: true }, { user: 'Ari', clockRuns: false, ...options });
const lacking = text => /for whoever is still in the scene: (.*?)\.(?= |$)/.exec(text)?.[1] ?? '';
const SCENE = 'Date: Monday, 1 May, Year 417\nSeason: Spring\nClock: 21:05\nLoc: Kitchen, ground floor, Halden inn\nWx: Rain\nAtmosphere: Calm\nScene phase: Building\nArc: Setup';
const ARI = 'Ari.Outfit: Grey wool cloak, white linen shirt, brown trousers, muddy boots\nAri.Position: At the stove, stirring the pot\nAri.Hands: Ladle';
const MIRA = 'Mira.Outfit: Long blue dress of heavy wool, white apron, black boots\nMira.Position: By the door, arms crossed\nMira.Mood: Wary of the noise outside\nMira.Agenda: Get Ari to eat\nMira.Hands: Empty\nMira.Opinion: Reliable, if stubborn';

test('Every reply shows the line of each detail, for the player and for everyone else', () => {
  const text = ask(after([[`${SCENE}\n${ARI}\n${MIRA}`]]));
  for (const field of ['Outfit', 'Position', 'Condition', 'Hands']) assert.match(text, new RegExp(`^Ari\\.${field}: `, 'm'));
  for (const field of NPC_FIELDS) assert.match(text, new RegExp(`^Name\\.${field.line}: `, 'm'));
  assert.match(text, /Whoever enters the scene, or comes back to it, gets every Name line/);
  // Nothing is missing, so nothing is asked for by name.
  assert.equal(lacking(text), '');
  assert.match(text, /Most replies need only a few lines\.$/);
});

test('Whoever came in without a detail is named until it is told', () => {
  const thin = [`${SCENE}\n${ARI}\n${MIRA}`], comes = ['Roswaal.Position: On the stairs\nRoswaal.Mood: Amused\nRoswaal.Agenda: Watch them\nRoswaal.Hands: Empty'];
  assert.equal(lacking(ask(after([thin, comes]))), 'Roswaal: Outfit, Opinion');
  const told = ['Roswaal.Outfit: Purple and yellow striped coat, white ruff, high black boots\nRoswaal.Opinion: An amusing guest'];
  assert.equal(lacking(ask(after([thin, comes, told]))), '');
  // A few words are too few for an outfit; that somebody wears nothing is all there is to say.
  assert.equal(lacking(ask(after([thin, comes, ['Roswaal.Outfit: Dark hood\nRoswaal.Opinion: A guest']]))), 'Roswaal: Outfit');
  assert.equal(lacking(ask(after([thin, comes, ['Roswaal.Outfit: Nothing but a towel\nRoswaal.Opinion: A guest']]))), '');
  // The trackers are in English only: what is there in another alphabet is asked for once more.
  assert.equal(lacking(ask(after([thin, comes, ['Roswaal.Outfit: 黒いローブと革のブーツ\nRoswaal.Opinion: A guest']]))), 'Roswaal: Outfit');
  const abroad = after([['Date: Monday, 1 May, Year 417\nClock: 21:05\nLoc: Kitchen, Серебряный Фонарь inn\nSeason: Весна\nWx: Café-grey drizzle, 5° “cold” – Ærø\nAtmosphere: Calm\nScene phase: Building\nArc: Setup\n' + ARI + '\nAri.Condition: Уставший\nThread+: Who lit the fire?\nThread+: Кто послал людей?']]);
  assert.equal(lacking(ask(abroad)), 'Season, Loc; Ari: Condition');
  assert.match(ask(abroad), /Not in English: close #2 with Thread- in this reply, and open the same again in English with Thread\+\./);
  assert.doesNotMatch(ask(after([thin, comes, told])), /Not in English|not in English/);
  // The scene and the player are asked for alike, and a part switched off never is.
  const bare = after([['Date: Monday, 1 May, Year 417\nClock: 21:05\nLoc: Halden\nSeason: Spring\nAri.Position: At the gate']]);
  assert.equal(lacking(ask(bare)), 'Wx, Atmosphere, Scene phase, Arc; Ari: Outfit, Hands');
  assert.equal(lacking(ask(bare, { off: ['weather', 'atmosphere', 'pace', 'arc', 'outfit'] })), 'Ari: Hands');
  // Whoever has left, or stepped away, is not asked for.
  assert.equal(lacking(ask(after([thin, comes, ['Left: Roswaal']]))), '');
  assert.equal(lacking(ask(after([thin, comes, ['Offscreen: Roswaal = the cellar']]))), '');
});

test('How somebody’s body fares is kept for everyone', () => {
  const view = after([[`${SCENE}\n${ARI}\n${MIRA}`], ['Mira.Condition: Bruised left cheek from the fall, tired\nAri.Condition: Soaked to the skin']]);
  assert.equal(view.cast[0].condition, 'Bruised left cheek from the fall, tired');
  assert.equal(view.player.condition, 'Soaked to the skin');
  assert.match(ask(view), /^Mira\.Condition: Bruised left cheek from the fall, tired$/m);
  // Fine is nothing to tell, and it is never asked for as if it were missing.
  const well = after([[`${SCENE}\n${ARI}\n${MIRA}`], ['Mira.Condition: Bruised'], ['Mira.Condition: Fine']]);
  assert.equal(well.cast[0].condition, '');
  assert.equal(lacking(ask(well)), '');
  assert.equal(emptyPerson('Mira').condition, '');
});

test('A full outfit is kept whole', () => {
  const outfit = 'White and purple everyday dress with blood on the sleeves, detached sleeves, white thigh-high boots with mud on one sole, a flower hairpin in her silver hair and a green glintstone pendant on a thin chain';
  assert.equal(after([[`Loc: Garden\nEmilia.Outfit: ${outfit}`]]).cast[0].outfit, outfit);
  for (const worn of ['Black coat with 6 gold buttons, grey trousers', 'Brown tunic, satchel (worn brown leather), boots', 'Green cloak, backpack with brass buckles, sandals']) assert.deepEqual(belongingsParts(worn), { value: worn, dropped: 0 });
  assert.deepEqual(belongingsParts('Green cloak, purse with 3 silver, satchel (rope, 2 apples)'), { value: 'Green cloak', dropped: 2 });
});

test('An item keeps what it is, and one without that is asked for', () => {
  const first = after([[SCENE, 'Item+: Lantern x1 (backpack) | About: small brass lantern, burns for about six hours, half full | Why: bought at the market\nItem+: Rope']]);
  assert.deepEqual(first.items.map(({ name, qty, note, about, why }) => ({ name, qty, note, about, why })), [
    { name: 'Lantern', qty: 1, note: 'backpack', about: 'small brass lantern, burns for about six hours, half full', why: 'bought at the market' },
    { name: 'Rope', qty: 1, note: '', about: undefined, why: undefined }]);
  assert.match(ask(first), /also write Item: name \| About: … for each in this reply’s <Inventory_Update>: Rope\.$/);
  // The descriptions themselves are not sent back.
  assert.doesNotMatch(ask(first), /brass lantern/);
  const said = after([[SCENE, 'Item+: Rope x2'], ['', 'Item: Rope | About: ten meters of hemp, frayed at one end']]);
  assert.deepEqual([said.items[0].qty, said.items[0].about, said.log.length], [2, 'ten meters of hemp, frayed at one end', 1]);
  assert.doesNotMatch(ask(said), /without a description/);
  // On a line of several, nobody can say which one it describes.
  assert.deepEqual(after([[SCENE, 'Item+: rope x1; torch x3 | About: dry and ready']]).items.map(item => item.about), [undefined, undefined]);
  assert.deepEqual(normalizeItems([{ name: 'Rope', qty: 1, note: '', about: ' hemp  rope ' }]), [{ name: 'Rope', qty: 1, note: '', about: 'hemp rope' }]);
});

test('The words of the example are never taken for an answer', () => {
  for (const options of [{}, { body: true, quests: true }]) for (const view of [after([]), after([[SCENE, 'Item+: Rope']])]) {
    const text = worldPrompt({ ...view, inventoryStarted: view.items.length > 0 }, { user: 'Ari', ...options });
    const got = parseWorldReply(`Text.\n${text.slice(text.lastIndexOf('<!--'), text.lastIndexOf('-->') + 3)}`);
    assert.deepEqual((got?.blocks ?? []).flatMap(block => block.ops).filter(op => !/^(?:forget|offscreen)$/.test(op.op)), []);
  }
});

// Full sentences, as models write them.
const line = (text, before = 'Outfit: Grey wool cloak, white linen shirt, brown trousers, muddy boots') => after([[`Loc: Yard\n${before ? `Mira.${before}` : ''}`], [text]]).cast.find(person => person.name === 'Mira');

test('What an outfit says besides money and the contents of a bag stays', () => {
  const kept = text => belongingsParts(text).value;
  for (const worn of ['Black vest with 12 silver pieces sewn on, white shirt', 'Purple robe worth 50 gold, slippers', '2 piece swimsuit in red, straw hat', 'Chest wrapped with a bandage, grey trousers', 'Purse of red leather, white dress']) assert.equal(kept(worn), worn);
  assert.equal(kept('Leather belt with a pouch of coins, brown trousers'), 'Leather belt, brown trousers');
  assert.equal(kept('Long grey coat with a small purse of 12 silver, boots'), 'Long grey coat, boots');
  assert.equal(kept('Cloak, 30 gold coins, backpack with two flasks and rope'), 'Cloak');
});

test('A line that adds to the last one, or says what became of it, loses nothing', () => {
  assert.equal(line('Mira.Outfit: Same as before, but the cloak is now soaked').outfit, 'Grey wool cloak, white linen shirt, brown trousers, muddy boots, the cloak is now soaked');
  assert.equal(line('Mira.Outfit: Unchanged, except for a torn sleeve').outfit, 'Grey wool cloak, white linen shirt, brown trousers, muddy boots, except for a torn sleeve');
  assert.equal(line('Mira.Outfit: White blouse, black skirt → torn at the hem, bare feet').outfit, 'White blouse, black skirt, torn at the hem, bare feet');
  assert.equal(line('Mira.Outfit: Grey cloak → long red silk dress, sandals').outfit, 'long red silk dress, sandals');
  assert.equal(line('Mira.Opinion: Same as before, but warmer', 'Opinion: Reliable, if stubborn').opinion, 'Reliable, if stubborn, warmer');
  assert.equal(line('Mira.Outfit: Same as before').outfit, 'Grey wool cloak, white linen shirt, brown trousers, muddy boots');
  // Said again in the next reply, it is not added twice.
  assert.equal(after([['Mira.Outfit: Grey cloak'], ['Mira.Outfit: Same, but now soaked'], ['Mira.Outfit: Same, but now soaked']]).cast[0].outfit, 'Grey cloak, now soaked');
});

test('Several fields on one line, bound hands and somebody carried are read as they are', () => {
  const mira = line('Mira.Outfit: Black dress, white apron; Position: At the door; Mood: calm: she trusts him');
  assert.deepEqual([mira.outfit, mira.position, mira.mood], ['Black dress, white apron', 'At the door', 'calm: she trusts him']);
  for (const hands of ['Bound behind her back with rope', 'Wrists cuffed behind her back', 'Arms wrapped around Kai\'s waist', 'Carrying Kai over her shoulder', 'One gloved hand on the attacker\'s wrist']) assert.equal(line(`Mira.Hands: ${hands}`).hands, hands);
  assert.equal(line('Mira.Hands: Sword at her belt').hands, 'Empty');
  for (const well of ['Fine; nothing ails her', 'Healthy and unharmed']) assert.equal(line(`Mira.Condition: ${well}`, 'Condition: Bruised').condition, '');
  assert.equal(line('Mira.Condition: Fine, but limping').condition, 'Fine, but limping');
});

test('A description that is too long ends after a whole part', () => {
  const said = line(`Mira.Outfit: ${Array.from({ length: 30 }, (_, i) => `linen piece ${String.fromCharCode(97 + i % 26)}`).join(', ')}`).outfit;
  assert.match(said, /linen piece [a-z]…$/);
  assert.ok(said.length <= 360);
});

test('What an item is like is read from every way of saying it', () => {
  const items = (...lines) => after([[SCENE, 'Item+: Cell phone (tracksuit pocket)\nItem+: Purse\nItem+: Rope x2 (backpack)'], ['', lines.join('\n')]]).items, about = (...lines) => Object.fromEntries(items(...lines).filter(item => item.about).map(item => [item.name, item.about]));
  assert.deepEqual(about('Item: Rope | About: hemp, 10 m | frayed at one end | Condition: damp | Why: checked it'), { Rope: 'hemp, 10 m, frayed at one end, damp' });
  assert.deepEqual(about('Item: Purse | About: red leather | Size: palm-sized'), { Purse: 'red leather, Size: palm-sized' });
  assert.deepEqual(about('Item: Cell phone; Purse | About: black flip phone; small red leather purse'), { 'Cell phone': 'black flip phone', Purse: 'small red leather purse' });
  assert.deepEqual(about('Item: Cell phone (tracksuit pocket), About: black flip phone'), { 'Cell phone': 'black flip phone' });
  assert.deepEqual(about('Rope | About: hemp, x2 coils'), { Rope: 'hemp, x2 coils' });
  assert.deepEqual(about('Item: Smartphone | About: black, cracked'), { 'Cell phone': 'black, cracked' });
  // A description gives nobody a new thing, and the example's own word is none.
  for (const said of ['Item: Grappling hook | About: iron, three prongs', 'Item: name | About: a black flip phone', 'Item: rope, Purse | About: a rope']) assert.deepEqual(items(said).map(item => item.name), ['Cell phone', 'Purse', 'Rope']);
  assert.deepEqual(items('Item: Lantern x1 | About: brass').at(-1).name, 'Lantern');
  assert.deepEqual(after([[SCENE, 'Item: Lantern | About: brass\nItem: Rope | About: hemp']]).items.map(item => item.about), ['brass', 'hemp']);
});

test('What nobody can tell is not asked for in every reply', () => {
  const cat = [`${SCENE}\n${ARI}\nTama.Outfit: Red collar\nTama.Position: On the sill\nTama.Mood: Sleepy\nTama.Agenda: Nap\nTama.Hands: Empty`], next = i => [`Tama.Mood: Sleepy ${i}\nTama.Opinion: Unknown`];
  const asked = Array.from({ length: 8 }, (_, n) => lacking(ask(after([cat, ...Array.from({ length: n }, (_, i) => next(i))]))));
  assert.deepEqual(asked.map(Boolean), [true, true, true, true, false, true, false, true]);
  assert.equal(asked[0], 'Tama: Outfit, Opinion');
});

test('With Body State on, the player’s Condition leaves injuries to it', () => {
  const text = ask(after([[`${SCENE}\n${ARI}\n${MIRA}`]]), { body: true });
  assert.match(text, /^Ari\.Condition: a passing state .*never an injury/m);
  assert.match(text, /^Name\.Condition: how their body fares/m);
});

test('An edited description also reaches the world without the last reply', () => {
  const before = after([[SCENE, 'Item+: Rope']]), full = after([[SCENE, 'Item+: Rope'], ['Clock: 22:00']]), wanted = structuredClone(full);
  wanted.items[0].about = 'hemp, 10 m';
  assert.equal(rebaseWorld(before, full, wanted).items[0].about, 'hemp, 10 m');
});
