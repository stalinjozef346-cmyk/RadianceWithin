// The outside of a building: about 25 meters of ground around it, with the ways, gardens, trees,
// walls, water and other buildings the story tells of there. A reply tells them once, as the room
// "Outside" of that building (rooms-model.js); until then they are a guess from what the building is
// and where the story has it. Told or guessed, they come as the same short lines ("Iron gate | front,
// 30 m"), so both are laid out by the same rules. Pure: the same lines give the same ground.
import { levelOf } from './building-model.js';
import { withoutGaze } from './building-people.js';
import { kindName, isFlat } from './building-floors.js';
import { outsideStretches, roomType } from './building-furnish.js';
import { LEADS_OUT } from './building-rooms.js';
import { pieceNamed, pieceOf } from './building-pieces.js';

export const fold = text => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`´]/g, "'").replace(/\bcentre\b/g, 'center').replace(/\s+/g, ' ').trim();
const r1 = value => Math.round(value * 10) / 10;
// A unit is half a meter. How far the ground reaches, and where a wall around it stands by itself.
export const REACH_OUT = 50, METER = 2;
export const OUTSIDE = 'Outside';
export const isOutsideName = name => /^(?:the )?(?:outside|outdoors|exterior|grounds|surroundings|outdoor (?:area|grounds))$/u.test(fold(name));
// A flat is one floor of a larger house, so its own outside is only drawn once the story tells it.
export const hasOutside = (building, record) => !!record?.items?.length || !isFlat(building.name) && !UNDER.test(fold(building.name));
const UNDER = /\b(?:(?:space|star|air|steam|flag|war) ?ships?|ships?|galleons?|frigates?|schooners?|yachts?|ferry|ferries|trains?|carriages?|(?:space|orbital) ?stations?|orbital|submarines?|dungeons?|caves?|caverns?|bunkers?|underground|sewers?|catacombs?|mines?|dreams?|void)\b/u;

// ---- What stands there -----------------------------------------------------------
// kind: way (a line on the ground), ring (a wall or fence), gate, area, house, thing.
// size in units, across x deep. The first that fits a name decides.
const piece = (id, kind, w, d, test, more = {}) => ({ id, kind, w, d, test, ...more });
const TYPES = [
  piece('gate', 'gate', 8, 2, /\b(?:\w*gates?|torii|gateways?|archways?|gatehouses?|drawbridges?|wickets?|turnstiles?|(?:carriage|cart|wagon|side|rear|yard|garden|vehicle|service|estate|street|road) entrances?|main entrance to the grounds|(?:opening|gap) in the (?:wall|fence|hedge))\b/),
  piece('bridge', 'thing', 6, 12, /\bbridges?\b/),
  piece('pier', 'thing', 5, 18, /\b(?:piers?|docks?|jett(?:y|ies)|wharfs?|landing stages?)\b/, { near: 'water' }),
  piece('lamp', 'thing', 2, 2, /\b(?:lamp ?posts?|street ?(?:lamps?|lights?)|lanterns?|lamps?|torch(?:es)?|braziers?)\b/),
  piece('sign', 'thing', 2.4, 2, /\b(?:signs?|sign ?posts?|sign ?boards?|notice ?boards?|mail ?box(?:es)?|letter ?box(?:es)?)\b/),
  piece('rail', 'thing', 5, 1.2, /\b(?:hitching (?:rails?|posts?|bars?)|(?:wheel|tether\w*|tying|horse) rails?)\b/),
  piece('awning', 'thing', 10, 5, /\b(?:awnings?|canop(?:y|ies)|lean ?-?tos?)\b/),
  piece('bench', 'thing', 4, 1.6, /\b(?:benches|bench|seats?)\b/),
  piece('stall', 'thing', 6, 5, /\b(?:stalls?|booths?|kiosks?|food carts?)\b/),
  piece('cart', 'thing', 5, 9, /\b(?:(?:hand|ox|push|dog)?carts?|wheel ?barrows?|barrows?|wagons?|carriages?|coach(?:es)?)\b/),
  piece('car', 'thing', 4, 9, /\b(?:cars?|vans?|trucks?|vehicles?|taxis?|buses|bus|limousines?|pickups?)\b/),
  piece('tent', 'thing', 7, 7, /\b(?:tents?|marquees?|pavilion tents?|yurts?)\b/),
  piece('fire', 'thing', 3, 3, /\b(?:camp ?fires?|fire ?pits?|bonfires?)\b/),
  piece('hay', 'thing', 3.4, 3, /\b(?:hay ?(?:stacks?|bales?|ricks?)?|straw bales?)\b/),
  piece('hives', 'thing', 6, 1.8, /\b(?:(?:bee ?)?hives?|skeps?|apiar(?:y|ies))\b/),
  piece('logs', 'thing', 5, 2.4, /\b(?:wood ?piles?|log ?piles?|firewood|stacked (?:logs|wood)|logs|lumber|timber)\b/),
  piece('boat', 'thing', 4, 10, /\b(?:boats?|row ?boats?|canoes?|dinghy|gondolas?)\b/, { near: 'water' }),
  piece('well', 'thing', 4, 4, /\b(?:wells?|water pumps?|pumps?)\b/),
  piece('fountain', 'thing', 8, 8, /\bfountains?\b/),
  piece('statue', 'thing', 3, 3, /\b(?:statues?|monuments?|obelisks?|sculptures?|busts?|gargoyles?|memorials?)\b/),
  piece('flag', 'thing', 2, 2, /\b(?:flag ?poles?|flags?|banners?|standards)\b/),
  piece('stump', 'thing', 3, 3, /\b(?:(?:tree )?stumps?|chopping blocks?)\b/),
  piece('hedge', 'ring', 0, 2.4, /\b(?:hedges?|hedgerows?|topiary walls?)\b/),
  piece('fence', 'ring', 0, 1, /\b(?:fences?|fencing|palisades?|railings?|pickets?|barricades?)\b/),
  piece('wall', 'ring', 0, 2, /\b(?:(?:curtain |outer |perimeter |boundary |garden |estate |castle |stone |brick |low |high |old |city |town |defensive |crumbling |mossy |ruined )*walls?|ramparts?|battlements?)\b/),
  piece('moat', 'ring', 0, 9, /\bmoats?\b/, { water: true }),
  piece('greenhouse', 'house', 12, 8, /\b(?:green ?houses?|glass ?houses?|conservator(?:y|ies)|hot ?houses?)\b/),
  piece('gazebo', 'house', 8, 8, /\b(?:gazebos?|pavilions?|rotundas?|bandstands?|tea ?houses?|summer ?houses?|arbou?rs?|pergolas?)\b/),
  piece('stable', 'house', 20, 11, /\b(?:stables?|barns?|coach ?houses?|carriage ?houses?|hay ?lofts?|cow ?sheds?|byres?|granar(?:y|ies))\b/),
  piece('shed', 'house', 7, 6, /\b(?:sheds?|huts?|shacks?|out ?houses?|privy|privies|kennels?|chicken coops?|coops?|well ?houses?|garages?|tool ?houses?|wood ?sheds?|smoke ?houses?|dog ?houses?|shelters?)\b/),
  piece('tower', 'house', 9, 9, /\b(?:towers?|turrets?|silos?|wind ?mills?|light ?houses?|bell ?towers?|watch ?towers?)\b/),
  piece('chapel', 'house', 12, 20, /\b(?:chapels?|church(?:es)?|temples?|shrines?|mausoleums?|crypts?|cathedrals?)\b/),
  piece('garden', 'area', 18, 14, /\b(?:(?:rose|flower|herb|kitchen|vegetable|walled|formal|front|back|side|tea|zen|botanical)? ?gardens?|flower ?beds?|vegetable patch(?:es)?|(?:\w+ )?beds?|rose ?bushes|allotments?|parterres?|flowers|borders|crop rows)\b/),
  piece('graves', 'area', 18, 16, /\b(?:graves?|grave ?yards?|cemeter(?:y|ies)|tomb ?stones?|head ?stones?|burial ground)\b/),
  piece('orchard', 'area', 24, 20, /\b(?:orchards?|(?:apple|cherry|fruit|plum|pear|olive|lemon) trees|vineyards?)\b/),
  piece('field', 'area', 34, 22, /\b(?:(?:wheat|corn|barley|rice|flower|crop)? ?fields?|crops?|farm ?land|paddocks?|pastures?|paddy|paddies|meadows?|plough\w* land|sports? (?:field|ground)|pitch)\b/),
  piece('forest', 'area', 60, 22, /\b(?:forests?|woods|woodlands?|groves?|copses?|thickets?|jungles?|tree ?lines?|(?:line|wall|edge|belt|stand) of (?:\p{L}+ )?(?:trees|pines|firs|oaks|birches)|wilderness|undergrowth|bamboo)\b/u),
  piece('water', 'area', 24, 18, /\b(?:ponds?|lakes?|lagoons?|pools?|hot ?springs?|springs?|sea|ocean|coast(?:line)?|beach(?:es)?|shore(?:line)?|harbou?rs?|bay|swamps?|marsh(?:es)?|bog)\b/),
  piece('rocks', 'area', 24, 16, /\b(?:cliffs?|ravines?|chasms?|gorges?|slopes?|hills?|hillsides?|mountains?(?:ides?)?|ridges?|rock faces?|crags?|outcrops?|boulders?|rocks?|ruins?|rubble|craters?)\b/),
  piece('court', 'area', 26, 18, /\b(?:(?:front |main |inner |cobbled |paved |stable |training |drill |practice |castle )*(?:court ?yards?|yards?|grounds?)|plazas?|(?:town |market |village |public )?squares?|fore ?courts?|terraces?|patios?|parade grounds?|market ?places?|markets?|car ?parks?|parking(?: lots?| spaces?)?|basketball courts?|tennis courts?|play ?grounds?|circle|arena)\b/),
  piece('lawn', 'area', 28, 18, /\b(?:lawns?|grass|green|park|clearing)\b/),
  piece('river', 'way', 0, 12, /\b(?:rivers?|streams?|brooks?|creeks?|canals?|waterways?)\b/, { water: true }),
  piece('road', 'way', 0, 13, /\b(?:roads?|streets?|highways?|boulevards?|thoroughfares?|lanes?|alley(?:s|ways?)?|crossroads?|pavements?|sidewalks?|tram ?lines?|railways?|rail ?road|tracks)\b/),
  piece('drive', 'way', 0, 7, /\b(?:drives?|drive ?ways?|carriage ?ways?|avenues?|approach(?:es)?|promenades?|causeways?)\b/),
  piece('path', 'way', 0, 3.6, /\b(?:paths?|foot ?paths?|path ?ways?|walk ?ways?|walks?|trails?|track|stepping stones?|(?:front |stone |marble |wide |broad |porch )*(?:steps|stairs|stairway)|porch|veranda|door ?steps?|door ?stones?|threshold|flag ?stones?)\b/),
  piece('house', 'house', 18, 14, /\b(?:houses?|cottages?|shops?|stores?|inns?|taverns?|warehouses?|workshops?|smith(?:y|ies)|forges?|baker(?:y|ies)|schools?|offices?|apartments?|guard ?houses?|mills?|store ?houses?|outbuildings?|buildings?|blocks?|(?:roof|house) ?tops|quarters|dormitor(?:y|ies)|barracks|cabins?|townhouses?|mansions?|villas?|homes?|cafes?|restaurants?|hotels?|banks?|skyscrapers?|factor(?:y|ies)|huts|dwellings?|tenements?|slums?|farm ?houses?|neighbou?rs?|kiosks|library|libraries|halls?|guild ?hall|town hall|castles?|palaces?)\b/),
  piece('bush', 'thing', 4, 4, /\b(?:bushes|bush|shrubs?|shrubbery|ferns?|brambles?|reeds?|topiar(?:y|ies)|planters?)\b/),
  piece('tree', 'thing', 11, 11, /\b(?:trees?|oaks?|willows?|pines?|firs?|birch(?:es)?|maples?|elms?|beech(?:es)?|cedars?|cypress(?:es)?|palms?|yews?|poplars?|spruces?|sakuras?|cherry|chestnuts?|ash trees?|saplings?)\b/),
];
export const PLAIN_KIND = new Map(TYPES.map(item => [item.id, item]));
// "Gravel drive with old oaks" is the drive; "gate of the garden" the gate.
export function groundPiece(name) {
  const whole = fold(name), head = whole.replace(/\s(?:with|without|from|leading|lined|flanked|that|which|for|to|along|beside|behind|under|by|near|overlooking|surrounded|covered|full|of (?=the|his|her|their))\s.*$/u, ''), counted = /\b(?:line|row|cluster|group|pair|ring|stand|belt|clump|handful|scattering|patch|wall|few|couple|number|stretch|strip|edge|bed|beds)s? of (.+)$/u.exec(head)?.[1];
  let best = null;
  const search = text => { for (const type of TYPES) { const match = [...text.matchAll(new RegExp(type.test.source, 'gu'))].at(-1); if (match) { const end = match.index + match[0].length; if (!best || end > best.end) best = { type, end }; } } return best?.type; };
  if (/\b(?:line|wall|edge|belt|stand) of\b.*\b(?:trees|pines|firs|oaks|birches)\b/u.test(head)) return PLAIN_KIND.get('forest');
  const found = (counted && search(counted)) || search(head);
  // An oak pillar is no oak.
  // A garden table is a table, and garden stools are no garden.
  const last = head.split(' ').at(-1);
  if (found && ['area', 'way', 'ring'].includes(found.kind) && best?.end < head.length && !new RegExp(found.test.source, 'u').test(last) && pieceNamed(last) !== 'prop') { const art = pieceNamed(head), base = pieceOf(art); return { id: 'piece', kind: 'thing', w: Math.max(1.4, base.w), d: Math.max(1.4, base.d), art }; }
  if (found && !(found.id === 'tree' && new RegExp(`(?:${found.test.source}) (?!trees?\\b|blossoms?\\b|saplings?\\b|groves?\\b|branch|trunk|roots?\\b|and\\b)\\p{L}+$`, 'u').test(head))) return found;
  const inside = pieceNamed(head), base = pieceOf(inside);
  return { id: inside === 'prop' ? 'prop' : 'piece', kind: 'thing', w: Math.max(2, base.w), d: Math.max(2, base.d), art: inside };
}

// ---- Where it is said to be ---------------------------------------------------------
// Hundreds of meters off is not on this map.
export const farOff = place => /\b(?:hundreds?|thousands?|kilomet\w+|km|miles?|leagues?|(?:[6-9]\d|\d{3,}) ?(?:m|met(?:er|re)s?|yards|paces))\b/u.test(fold(place));
export const NUMBER = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12, several: 5, many: 9, few: 4, some: 4, pair: 2, couple: 2 };
const RELATED = /\b(from|between|along(?:side)?|lining|flanking|(?:on |at )?(?:either|both|each) sides? of|(?:all )?around|surrounding|encircling|beside|next to|near|by|against|close to|inside|within|in the (?:middle|center) of|(?:middle|center) of|in|on|at the (?:end|foot|edge) of|(?:end|edge) of|at|in front of|before|across(?: from)?|beyond|past|on the (?:other|far) side of|opposite|behind|outside|over|above|under|leading to|to|toward|towards)\s+(?:the |a |an |its |their |his |her )?([\p{L}][\p{L}' -]*)/gu;
export const HOUSE = /^(?:(?:main |front |whole |entire |back |rear |side |left |right |far |near |outer )*(?:building|house|mansion|manor|castle|inn|tavern|place|property|grounds|estate|plot|site|wing|wall|walls|facade|residence|cottage|cabin|tower|church|temple|shop|school|academy|palace|outside|area))$/u;
export const DOOR = /\b(?:doors?|entrance|doorway|front steps|steps|porch|threshold|veranda)\b/u;
export function readGround(place) {
  const said = fold(place).replace(/\b(left|right|front|back) of (?:the )?(?:center|middle|axis)\b/gu, '$1').replace(/'s (?:[\p{L}-]+ )?(?:sides?|walls?|edges?|corners?|ends?|front|back|eaves|roof|doors?|entrance)\b/gu, '').replace(/\bnorth(?:ern)?[- ]?(?=east|west)/g, 'back ').replace(/\bsouth(?:ern)?[- ]?(?=east|west)/g, 'front ').replace(/\b(?:north(?:ern)?|rear)\b/g, 'back').replace(/\bsouth(?:ern)?\b/g, 'front').replace(/\bwest(?:ern)?\b/g, 'left').replace(/\beast(?:ern)?\b/g, 'right').replace(/\b(?:out )?(?:front of|before) the (?:building|house|mansion|manor|castle|inn|tavern|place)\b/g, 'front').replace(/\bbehind the (?:building|house|mansion|manor|castle|inn|tavern|place)\b/g, 'back');
  const spot = { all: /\b(?:all around|surround\w*|encircl\w*|(?:on )?(?:all|every|three) sides?|around the (?:building|house|mansion|manor|castle|grounds|property|estate|whole|entire|plot|yard|edge)|perimeter|everywhere|scattered|throughout|on both sides$)\b/u.test(said) };
  const meters = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|to|–|and)\s*(\d+(?:[.,]\d+)?))?\s*(?:m\b|met(?:er|re)s?\b|paces\b|steps\b|yards\b)/u.exec(said) ?? /\bfrom (\d+)\b/u.exec(said);
  if (meters) { spot.from = Number(meters[1].replace(',', '.')) * METER; if (meters[2]) spot.to = Number(meters[2].replace(',', '.')) * METER; }
  else if (/\b(?:far|distant|edge|horizon)\b/u.test(said)) spot.from = 50; else if (/\b(?:against|right by|adjoining|attached|directly)\b/u.test(said)) spot.from = 1;
  const plain = said.replace(/[(),;]/g, ' , ');
  for (const match of plain.matchAll(RELATED)) {
    const how = match[1], of = match[2].replace(/\s+(?:and|or|with|where|that|which|on|at|in|from)\b.*$/u, '').trim();
    if (!of || /^(?:(?:front|back|left|right|center|middle|far|near)(?: (?:sides?|parts?|half|ends?|edges?|corners?|of .*|left|right))?$|(?:sides?|distance|edge|corners?|both|all|night|day|snow)\b)/u.test(of) || HOUSE.test(of) && !/^(?:from|to|leading to)$/.test(how)) { if (/^(?:from)$/.test(how) && DOOR.test(of)) spot.fromDoor = true; continue; }
    const rel = /^from$/.test(how) ? 'from' : /^(?:to|toward|towards|leading to)$/.test(how) ? 'to' : /^between$/.test(how) ? 'between' : /^(?:along|alongside|lining|flanking)$|sides? of$/.test(how) && !/other|far/.test(how) ? 'along' : /around|surrounding|encircling/.test(how) ? 'around' : /inside|within|middle|center|^in$|^on$|^over$/.test(how) ? 'in' : /across|beyond|past|other|far side|opposite|behind|outside/.test(how) ? 'beyond' : 'beside';
    if (rel === 'between') { const [a, b] = of.split(/\s+and\s+(?:the )?/u); spot.between = [a, (b ?? /\bbetween\b.*?\band\s+(?:the |a )?([\p{L}' -]+)/u.exec(plain)?.[1] ?? '').trim()]; }
    else spot[rel] ??= of;
  }
  const words = said.replace(/\b(?:left|right|back|front|far) (?:of|side of) (?:the |a )?(?!building|house)[\p{L}' -]+/gu, ' ').replace(/\bin front of (?!the (?:building|house))[\p{L}' -]+/gu, ' ');
  spot.side = /\b(front|back)\b/u.exec(words)?.[1] ?? '';
  spot.lateral = /\b(left|right)\b/u.exec(words)?.[1] ?? '';
  spot.corner = /\bcorners?\b/u.test(words);
  if (!spot.side && spot.lateral) { spot.side = spot.lateral; spot.lateral = ''; }
  // "Left, 10 m toward front", "left, near the back corner": on the left, at that end of it.
  else if (spot.side && spot.lateral && /^\W*(?:the |on |at |to |far )*(?:left|right)\b(?! (?:front|back)\b)/u.test(words)) { spot.end = spot.side; spot.side = spot.lateral; spot.lateral = ''; }
  // "Front and sides", "left, right and back": a fence there, and none where nothing was said.
  const listed = /\band (?:both |the )?sides\b/u.test(words) ? [spot.side, 'left', 'right'] : /\b(?:front|back|left|right)\b(?: sides?)?(?:,| and| &)\s*(?:the )?\b(?:front|back|left|right)\b/u.test(words) ? words.match(/\b(?:front|back|left|right)\b/gu) : [];
  if (new Set(listed.filter(Boolean)).size > 1) spot.sides = [...new Set(listed.filter(Boolean))];
  return spot;
}

// ---- The front ------------------------------------------------------------------------
// The wall the main door is in, and where in the building that door is.
export function frontOf(location) {
  const ground = location.rooms.filter(room => levelOf(room) === 1), rooms = ground.length ? ground : location.rooms, right = Math.max(...rooms.map(room => room.x + room.width)), bottom = Math.max(...rooms.map(room => room.y + room.height)), left = Math.min(...rooms.map(room => room.x)), top = Math.min(...rooms.map(room => room.y));
  const box = { x: left, y: top, width: right - left, height: bottom - top }, doors = [];
  for (const opening of location.openings) {
    const room = opening.type === 'door' && rooms.find(item => item.id === opening.roomId);
    if (!room) continue;
    const across = opening.wall === 'north' || opening.wall === 'south', at = (across ? room.x : room.y) + opening.offset + opening.width / 2, line = opening.wall === 'north' ? room.y : opening.wall === 'south' ? room.y + room.height : opening.wall === 'west' ? room.x : room.x + room.width;
    const along = opening.offset + opening.width / 2;
    if (!outsideStretches(location, room, opening.wall).some(([from, to]) => from <= along + .01 && to >= along - .01)) continue;
    const edge = { north: line - top, south: bottom - line, west: line - left, east: right - line }[opening.wall];
    // Out of an inner nook there is no way to the street.
    const free = rooms.every(other => other === room || (across ? other.x >= at || other.x + other.width <= at : other.y >= at || other.y + other.height <= at) || { north: other.y >= line, south: other.y + other.height <= line, west: other.x >= line, east: other.x + other.width <= line }[opening.wall]);
    const type = roomType(room.name), rank = (LEADS_OUT.test(fold(opening.note)) ? 4 : 0) + (type === 'entrance' ? 3 : room.kind === 'hall' ? 2 : 1) + (free ? 2 : 0) - edge / 20;
    doors.push({ wall: opening.wall, x: across ? at : line, y: across ? line : at, rank, free });
  }
  const main = doors.sort((a, b) => b.rank - a.rank)[0] ?? { wall: 'south', x: left + box.width / 2, y: bottom };
  return { box, main, others: doors.filter(door => door !== main && door.free) };
}

// ---- A guess, for a building nobody has seen from outside yet ------------------------------
const CITY = /\b(?:city|capital|downtown|metropolis|urban|district|quarter|ward|street|avenue|boulevard|manhattan|new york|tokyo|london|paris|slums?|town(?! hall)|market)\b/u, VILLAGE = /\b(?:village|hamlet|settlement|farm)\b/u, WILD = /\b(?:forest|woods|jungle|wilderness|swamp|marsh|grove|taiga)\b/u, HIGH = /\b(?:mountains?|peaks?|cliffs?|highlands?|ridge|pass|canyon)\b/u, COAST = /\b(?:sea|ocean|coast|beach|island|isle|harbou?r|port|bay|shore|lake)\b/u, SAND = /\b(?:desert|dunes?|oasis|wasteland)\b/u;
export const MODERN = /\b(?:apartments?|office|skyscraper|suburb\w*|highway|modern|high ?school|parking|new york|tokyo|los angeles|police|airport|station|subway|convenience|mall|motel|clinic|hospital|studio)\b/u;
// What kind of place it is: that decides what usually stands around it, and how it is laid out.
const KINDS = [['castle', /\b(?:castle|palace|fortress|citadel|stronghold|bastion|keep)s?\b/], ['estate', /\b(?:mansion|manor|manse|manorhouse|estate|villa|chateau|embassy)\b/], ['inn', /\b(?:inn|tavern|hotel|motel|hostel|lodge|lodgings|ryokan|pub|saloon|brothel|guesthouse|izakaya)\b/], ['school', /\b(?:academy|school|university|college|dojo)\b/], ['church', /\b(?:cathedral|church|temple|abbey|monastery|priory|shrine|chapel)\b/], ['prison', /\b(?:prison|jail|gaol|dungeon)\b/], ['tower', /\b(?:(?:watch ?|bell ?)?tower|lighthouse|observatory)\b/], ['dock', /\bwarehouse\b/], ['farm', /\b(?:barn|stables?|mill|farmhouse|farm|homestead|ranch)\b/], ['hall', /\b(?:hospital|clinic|infirmary|sanatorium|asylum|guild|guildhall|headquarters|hq|bank|town hall|city hall|office|guard ?house|outpost|museum|gallery|library|theat(?:er|re)|opera|arena|shop|store|boutique|bakery|smithy|forge|cafe|restaurant|teahouse|diner|studio|bar)\b/], ['cabin', /\b(?:cabin|hut|shack|hideout|chalet|shed)\b/]];
export function siteOf(name, around = '') {
  const own = kindName(name, []), all = `${fold(name)} ${around}`, city = CITY.test(all) && !/\b(?:suburb\w*|residential)\b/u.test(all) && !(VILLAGE.test(all) && !/\b(?:city|capital|downtown|metropolis|tokyo|london|paris|new york)\b/u.test(all)), wild = !city && WILD.test(all), kind = KINDS.find(([, test]) => test.test(own))?.[0] ?? (wild && !VILLAGE.test(all) ? 'cabin' : 'home');
  return { kind: city && kind === 'farm' && /\b(?:barn|stables?|mill)\b/u.test(own) ? 'dock' : kind, city, village: !city && VILLAGE.test(all), wild, high: !city && HIGH.test(all), coast: COAST.test(all), sand: SAND.test(all), modern: MODERN.test(all), water: /\blake\b/u.test(all) ? 'Lake' : /\bharbou?r|port\b/u.test(all) ? 'Harbor' : 'Sea', barn: /\b(?:barn|stables?)\b/u.test(own) };
}
// The usual things, without a distance where the site plan knows better (building-site.js). Told
// ones take the place of their own kind.
export function usualGrounds(site, seed) {
  const { kind, city, village, wild, high, coast, modern } = site, out = [], item = (name, place = '', more = {}) => out.push({ name, place, guess: true, ...more }), some = n => seed % n === 0;
  const street = (back = 'Back lane') => { if (village && !city) { item('Village road', 'front, 7 m'); return; } item(modern ? 'Street' : 'Main street', 'front, 5 m'); item(back, back === 'Alley' ? 'back, 7 m' : 'back, 15 m'); item(modern ? 'Street lights' : 'Street lamps', 'along the street', { count: 5 }); };
  const woods = () => item(high ? 'Pine forest' : 'Forest', 'back, left and right, 24 m');
  if (kind === 'castle') {
    item('Curtain wall', 'all around, 28 m'); item('Gatehouse', 'front, 28 m'); item('Paved courtyard', 'front'); item('Towers', 'at the corners of the wall', { count: 4 });
    item('Stables'); item('Smithy', '', { size: [7, 5] }); item('Barracks', 'right', { size: [6, 12] }); item('Castle chapel', '', { size: [6, 9] }); item('Training yard', '', { size: [11, 9] }); item('Well', 'front'); item('Kitchen garden', 'back', { size: [12, 7] }); item('Hay bales', '', { count: 2 }); item('Cart'); item('Flagpole', 'front');
  } else if (kind === 'estate') {
    item(city ? 'Estate wall' : 'Iron fence', 'all around, 28 m'); item('Iron gate', 'front, 28 m'); item(city ? 'Street' : 'Country road', 'front, 33 m'); item('Gravel drive', 'front, from the gate to the door'); item('Fountain', 'in the drive');
    item(some(2) ? 'Coach house' : 'Stables'); item('Carriage'); item('Kitchen garden', '', { size: [9, 6] }); item('Greenhouse', '', { size: [6, 4] }); item('Rose garden', 'back', { size: [14, 8] }); item('Pond', '', { size: [10, 7] }); item('Gazebo'); item('Benches', 'beside the rose garden', { count: 2 }); item('Lanterns', 'flanking the front door', { count: 2 });
    if (!city) woods();
  } else if (kind === 'inn') {
    if (city) { street(); item(modern ? 'Parking lot' : 'Stable'); } else { item('Main road', 'front, 9 m'); item(modern ? 'Parking lot' : 'Stable'); item('Kitchen garden', '', { size: [7, 5] }); }
    item(modern ? 'Neon sign' : 'Hanging sign', 'front, beside the door'); item(modern ? 'Bins' : 'Barrels', 'back, against the wall', { count: 3 });
    if (modern) item('Cars', 'in the parking lot', { count: 3 }); else { if (!city) { item('Wagon'); item('Hitching post', 'front, 3 m'); item('Benches', 'flanking the front door', { count: 2 }); } item('Hay bales', '', { count: 2 }); item('Well'); item('Woodpile', 'back, against the wall'); }
  } else if (kind === 'school') {
    item('School wall', 'all around, 28 m'); item('School gate', 'front, 28 m'); item(city || modern ? 'Street' : 'Road', 'front, 33 m'); item('Avenue', 'front, from the gate to the door'); item(modern ? 'Sports field' : 'Training yard', 'back', { size: [24, 13] }); item(modern ? 'Gymnasium building' : 'Dormitory building', '', { size: [8, 14] }); item('Storage shed'); item('Courtyard garden', 'left', { size: [7, 9] }); item('Benches', 'along the avenue', { count: 4 }); item('Flagpole', 'front');
  } else if (kind === 'church') {
    item('Low stone wall', 'all around, 24 m'); item('Lychgate', 'front, 24 m'); item(city ? 'Street' : village ? 'Village road' : 'Road', 'front, 29 m'); item('Stone path', 'front, from the gate to the door'); item('Graveyard', '', { size: [11, 15] }); item('Yew trees', 'along the path', { count: 4 }); item('Herb garden', '', { size: [8, 7] }); item('Tool shed'); item('Well'); item('Benches', 'along the path', { count: 2 });
  } else if (kind === 'prison') {
    item('High wall', 'all around, 25 m'); item('Iron gate', 'front, 25 m'); item('Watchtowers', 'at the corners of the wall', { count: 4 }); item('Road', 'front, 30 m'); item('Exercise yard', '', { size: [12, 16] }); item('Guard house', '', { size: [7, 9] }); item('Storage shed');
  } else if (kind === 'tower') { item('Winding path', 'front, from the door'); item('Tool shed'); item('Vegetable patch', '', { size: [6, 4] }); item('Woodpile', 'against the wall'); item('Well'); if (!coast) item('Rocks', 'back', { size: [14, 7] }); if (!coast && !high && !city) woods(); }
  else if (kind === 'dock') { item('Street', 'front, 11 m'); if (!coast) item('Back lane', 'back, 15 m'); item('Loading yard', 'front', { size: [16, 9] }); item('Crates', 'in the loading yard', { count: 4 }); item('Barrels', 'in the loading yard', { count: 3 }); item(modern ? 'Truck' : 'Cart'); if (coast) item('Pier', 'back, on the shore'); item(modern ? 'Street lights' : 'Street lamps', 'along the street', { count: 4 }); }
  else if (kind === 'farm') { item('Dirt road', 'front, 13 m'); item(site.barn ? 'Farmhouse' : 'Barn'); item('Tool shed'); item('Hay bales', '', { count: 4 }); item('Cart'); item('Well'); item('Vegetable garden', '', { size: [8, 6] }); item('Wheat field', 'back', { size: [30, 14] }); item('Paddock', '', { size: [11, 14] }); item('Apple orchard', 'front', { size: [13, 9] }); item('Fence', 'around the paddock'); }
  else if (kind === 'hall') { street(city ? 'Alley' : 'Back lane'); item('Benches', 'front, against the wall', { count: 2 }); item(modern ? 'Bins' : 'Crates', 'back, against the wall', { count: 3 }); if (modern) item('Cars', 'along the street', { count: 3 }); else { item('Notice board', 'front, beside the door'); item('Cart', 'back'); } }
  else if (kind === 'cabin') { item('Forest', 'all around, 13 m'); item('Trail', 'front, from the door'); item('Woodpile', 'against the wall'); item('Chopping block'); item('Well'); item('Vegetable patch', '', { size: [6, 4] }); item('Smokehouse', '', { size: [3.4, 3] }); }
  else {
    if (city) street(); else item(village ? 'Village road' : modern ? 'Street' : 'Country road', 'front, 11 m');
    item(modern ? 'Front walk' : 'Garden path', 'front, from the door to the road'); if (!city) item(modern ? 'Fence' : 'Garden fence', 'front, 9 m');
    if (city) { item(modern ? 'Terrace' : 'Paved yard', 'back', { size: [6, 3.5] }); item('Vegetable garden', 'back', { size: [6, 4] }); item('Shed', 'back'); item('Tree', 'back'); }
    else { item('Vegetable garden', '', { size: [8, 5] }); item(modern ? 'Garage' : 'Shed'); item('Apple tree', 'back', { count: 2 }); }
    if (modern) { item('Mailbox', 'front, beside the gate'); if (!city) { item('Car', 'beside the garage'); item('Terrace', 'back', { size: [6, 3.5] }); } } else { item('Well'); item('Woodpile', 'against the wall'); item('Bench', 'front, against the wall'); if (village && !city) { item('Chicken coop', '', { size: [3, 2.6] }); item('Houses', 'beyond the road', { count: 3 }); item('Wheat field', 'back', { size: [34, 9] }); } }
  }
  if (wild && !out.some(one => one.name === 'Forest')) item('Forest', 'back, left and right, 24 m');
  if (high) item('Cliffs', 'back, 24 m');
  if (coast) item(site.water, 'back, 22 m');
  return out;
}
const GROUNDS = [['snow', /\b(?:snow\w*|ice|icy|frost\w*|frozen|blizzard)\b/u], ['sand', /\b(?:sand\w*|desert|beach|dunes?)\b/u], ['stone', /\b(?:cobble\w*|paved|paving|pavement|stone|flagstones?|concrete|asphalt|tiles?|brick)\b/u], ['earth', /\b(?:earth\w*|dirt|mud\w*|gravel|ash\w*|soil|dust\w*|barren|scorched|wasteland)\b/u], ['rock', /\b(?:rock\w*|volcan\w*|lava|crag\w*)\b/u], ['grass', /\b(?:grass\w*|lawn|meadow|moss\w*|green|leaves|leaf)\b/u]];
export const groundTold = text => { const said = fold(text); if (/\bsnow(?!drops?)\w*\b/u.test(said) && !/\b(?:no|without|melted|melting|last of the) snow/u.test(said)) return 'snow'; return GROUNDS.map(([id, test]) => ({ id, at: said.search(test) })).filter(item => item.at >= 0).sort((a, b) => a.at - b.at)[0]?.id ?? ''; };

// Shared with the site plan (building-site.js), which lays all of this out.
// The sides of a building as one faces its main door, by the wall that door is in.
export const SIDE_OF = { south: { front: 'south', back: 'north', left: 'west', right: 'east' }, north: { front: 'north', back: 'south', left: 'east', right: 'west' }, west: { front: 'west', back: 'east', left: 'north', right: 'south' }, east: { front: 'east', back: 'west', left: 'south', right: 'north' } };
export const treeKind = name => /\b(?:pines?|firs?|spruces?|cedars?|conifer\w*|evergreen\w*|taiga|yews?|cypress\w*)\b/u.test(fold(name)) ? 'pine' : /\b(?:cherry|sakura|plum)\b/u.test(fold(name)) ? 'blossom' : /\b(?:dead|bare|leafless|withered|burnt|charred)\b/u.test(fold(name)) ? 'bare' : /\b(?:palms?|jungle)\b/u.test(fold(name)) ? 'palm' : 'tree';
export const hit = (a, b, gap = 0) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
export const mid = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });


// ---- Who is out there ------------------------------------------------------------------
const WORDS = text => fold(text).replace(/[^\p{L}\p{N}' ]+/gu, ' ').split(' ').filter(word => word.length > 2);
// Where words like "by the fountain" or "at the front gate" are on the ground, or null.
// The middle of a way, along its bends.
function halfway(points) {
  const legs = points.slice(1).map((point, n) => Math.hypot(point[0] - points[n][0], point[1] - points[n][1]));
  let rest = legs.reduce((sum, leg) => sum + leg, 0) * .55;
  for (const [n, leg] of legs.entries()) { if (rest <= leg) { const t = leg ? rest / leg : 0, [a, b] = [points[n], points[n + 1]]; return { x: r1(a[0] + (b[0] - a[0]) * t), y: r1(a[1] + (b[1] - a[1]) * t) }; } rest -= leg; }
  const last = points.at(-1); return { x: r1(last[0]), y: r1(last[1]) };
}
export function groundSpot(grounds, text) {
  // Whoever watches the gate from the steps is on the steps.
  const said = withoutGaze(fold(text));
  if (!said) return null;
  // "The house" is this very building, not the one next door.
  const words = new Set(WORDS(said).filter(word => !/^(?:houses?|buildings?)$/u.test(word)).flatMap(word => [word, word.replace(/s$/u, '')])), step = { south: [0, 1], north: [0, -1], west: [-1, 0], east: [1, 0] }[grounds.door.wall], at = (x, y) => ({ x: r1(x), y: r1(y) });
  let best = null;
  // "The rear corner" is not the rear lane: words that only say which one do not name a thing.
  const naming = name => { const all = WORDS(name).map(word => word.replace(/s$/u, '')), own = all.filter(word => !/^(?:rear|back|front|left|right|side|main|old|small|large|big|little|upper|lower|outer|inner|and|the|with)$/u.test(word)); return own.length ? own : all; };
  const offer = (score, spot) => { if (!best || score > best.score) best = { score, ...spot }; };
  for (const item of grounds.pieces) {
    if (!item.name && item.type !== 'tree') continue;
    const own = naming(item.name), hits = own.filter(word => words.has(word)).length, kind = TYPES.find(type => type.id === item.type), typed = !hits && kind && kind.id !== 'house' && new RegExp(kind.test.source, 'u').test(said);
    if (!hits && !typed) {
      // "Beside the cabbages": what the line says of the beds.
      const known = item.note ? WORDS(item.note).map(word => word.replace(/s$/u, '')).filter(word => word.length > 3 && !/^(?:with|from|into|toward|between|house|building|door|facing|ground|path|side|worn|stone|wooden)$/u.test(word) && words.has(word)).length : 0;
      if (known) { const c = mid(item), dx = grounds.door.x - c.x, dy = grounds.door.y - c.y, far = Math.hypot(dx, dy) || 1, reach = Math.min(item.width, item.height) / 2 + 1.6; offer(.52 + known * .02, at(c.x + dx / far * reach, c.y + dy / far * reach)); }
      continue;
    }
    // "The garden" is not the garden gate or the garden shed.
    const partly = hits && !typed && !words.has(own.at(-1)) && hits < own.length, other = partly && own.some(word => words.has(word) && !['prop', 'piece', item.type].includes(groundPiece(word).id));
    if (other) continue;
    const c = mid(item), inside = ['garden', 'graves', 'orchard', 'field', 'court', 'awning', 'lawn', 'woods', 'forest', 'rocks', 'gate', 'bridge', 'pier'].includes(item.type) && !/\b(?:beside|by|near|next to|edge)\b/u.test(said);
    // Out in the open they stand on this side of it, toward the door.
    const dx = grounds.door.x - c.x, dy = grounds.door.y - c.y, far = Math.hypot(dx, dy) || 1, reach = Math.min(item.width, item.height) / 2 + 1.6;
    offer((partly ? .45 : hits ? hits / own.length + hits : .5) - (item.again ? .1 : 0), inside ? at(c.x, c.y) : at(c.x + dx / far * reach, c.y + dy / far * reach));
  }
  // At a fence, a hedge or one of its posts: inside it, on the side that is named, at its corner or along it.
  const sideNames = SIDE_OF[grounds.door.wall], named = [...new Set((said.match(/\b(?:rear|back|front|left|right)\b/gu) ?? []).map(word => word === 'rear' ? 'back' : word))];
  for (const ring of grounds.rings) {
    const own = ring.name ? naming(ring.name) : [], hits = own.filter(word => words.has(word)).length, posts = ring.type === 'fence' && ring.name && /\b(?:fence|fence ?posts?|posts?|rails?|railings?)\b/u.test(said);
    if (!posts && !(hits && (ring.type !== 'wall' || hits > 1 || own.length < 2 && /\b(?:perimeter|outer|curtain|estate|garden|boundary)\b/u.test(said)) && words.has(own.at(-1)))) continue;
    const wanted = named.map(side => sideNames[side]), count = ['first', 'second', 'third', 'fourth', 'fifth'].findIndex(word => new RegExp(`\\b${word}\\b`, 'u').test(said)), side = ring.sides.find(one => wanted.includes(one.side)) ?? ring.sides[count >= 0 && ring.sides.length === 2 ? 1 : 0], across = side.width > side.height, other = wanted.find(one => one !== side.side && (across ? ['west', 'east'] : ['north', 'south']).includes(one));
    const share = /\bcorner\b/u.test(said) && other ? other === 'west' || other === 'north' ? .05 : .95 : other ? other === 'west' || other === 'north' ? .22 : .78 : count >= 0 ? .2 + count * .16 : .5;
    const c = mid({ x: Math.min(...grounds.built.map(one => one.x)), y: Math.min(...grounds.built.map(one => one.y)), width: 0, height: 0 }), into = across ? Math.sign(c.y - side.y) || 1 : Math.sign(c.x - side.x) || 1;
    offer((posts || hits > 1 ? 1.3 : .7) + hits * .2 + (wanted.includes(side.side) ? .2 : 0) + ring.sides.length * .01, across ? at(side.x + side.width * share, side.y + side.height / 2 + into * 2) : at(side.x + side.width / 2 + into * 2, side.y + side.height * share));
  }
  for (const way of grounds.ways) { const own = naming(way.name), hits = own.filter(word => words.has(word)).length; if (hits || way.main && /\b(?:path|drive|driveway|walkway|approach)\b/u.test(said) || way.type === 'road' && /\b(?:street|road|sidewalk|pavement)\b/u.test(said) || way.type === 'river' && /\b(?:river|stream|water)\b/u.test(said)) { const [a, b] = way.points; offer(hits ? hits + .4 : .6, way.side ? at(Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? grounds.door.x : (a[0] + b[0]) / 2, Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? (a[1] + b[1]) / 2 : grounds.door.y) : halfway(way.points)); } }
  // The entrance from the road is at the road.
  const way = grounds.ways.find(one => one.main), gateway = way && /\b(?:road|street|lane|yard|village|gate)(?:way)?(?:'s)? (?:side )?entrance\b|\bentrance (?:from|to|off) the (?:road|street|lane|yard|village)\b/u.test(said);
  if (gateway) { const end = way.points.at(-1); offer(2.3, at(end[0] - step[0] * 5, end[1] - step[1] * 5)); }
  if (!gateway && /\b(?:right|immediately|directly|just) (?:outside|before|in front of) (?:the |an? )?(?:open )?(?:front |main )?(?:door|doorway|entrance)\b|\bon the (?:threshold|doorstep)\b/u.test(said)) offer(1.1, at(grounds.door.x + step[0] * 1.8, grounds.door.y + step[1] * 1.8));
  if (!gateway && /\b(?:front door|doorstep|doorway|entrance|front steps|steps|porch|door|threshold|veranda|(?:front|broad|worn) flag ?stone)\b/u.test(said)) offer(.9, at(grounds.door.x + step[0] * 4.4, grounds.door.y + step[1] * 4.4));
  const side = /\b(?:behind|back|rear|backyard)\b/u.test(said) ? -1 : /\b(?:in front|outside|front)\b/u.test(said) ? 1 : 0;
  if (side > 0) offer(.2, at(grounds.door.x + step[0] * 12, grounds.door.y + step[1] * 12));
  if (side < 0) offer(.3, at(step[0] ? (step[0] > 0 ? grounds.x + REACH_OUT - 12 : grounds.x + grounds.width - REACH_OUT + 12) : grounds.x + grounds.width / 2, step[1] ? (step[1] > 0 ? grounds.y + REACH_OUT - 12 : grounds.y + grounds.height - REACH_OUT + 12) : grounds.y + grounds.height / 2));
  return best && { x: best.x, y: best.y };
}
// people: [{ id, name, kind, color, position }]. scene: the location line, for whoever names no place.
export function placeOutside(grounds, people, scene = '') {
  const base = groundSpot(grounds, scene) ?? groundSpot(grounds, 'in front'), placed = [];
  // Nobody stands in a tree, on a roof or inside a wall.
  const OPEN = new Set(['bush', 'flowers', 'border', 'garden', 'graves', 'orchard', 'field', 'court', 'awning', 'lawn', 'woods', 'forest', 'rocks', 'gate', 'bridge', 'pier', 'water']), solid = [...(grounds.built ?? []).map(rect => ({ ...rect, gap: .9 })), ...grounds.pieces.filter(item => !OPEN.has(item.type) && !item.wide).map(item => ({ ...item, gap: item.type === 'tree' ? -1.5 : .5 }))], fits = at => solid.every(item => at.x < item.x - item.gap || at.x > item.x + item.width + item.gap || at.y < item.y - item.gap || at.y > item.y + item.height + item.gap), free = at => placed.every(other => Math.hypot(other.x - at.x, other.y - at.y) >= 2.4);
  const known = person => placed.find(other => other.name && new RegExp(`(?<!\\p{L})${fold(other.kind === 'user' ? `you|player|${other.name.split(' ')[0]}` : other.name.split(' ')[0]).replace(/[^\p{L}\p{N}| ]/gu, '')}(?!\\p{L})`, 'u').test(fold(person.position)));
  // "Beside Paul in the yard" is beside Paul, wherever in the yard that is.
  const named = other => fold(other.kind === 'user' ? `you|player|${(other.name ?? '').split(' ')[0]}` : other.name.split(' ')[0]).replace(/[^\p{L}\p{N}| ]/gu, '').replace(/\|$/u, '');
  const joins = new Map(people.map(person => { const said = withoutGaze(fold(person.position)), found = people.filter(other => other !== person && other.name).map(other => ({ other, at: said.search(new RegExp(`\\b(?:beside|next to|alongside|by|with|behind)(?: the)? (?:${named(other)})(?!\\p{L})(?!'s)`, 'u')) })).filter(item => item.at >= 0).sort((x, y) => x.at - y.at)[0]; return [person, found]; }));
  const waits = [...people].sort((a, b) => (joins.get(a) ? 1e3 - joins.get(a).at : 0) - (joins.get(b) ? 1e3 - joins.get(b).at : 0) || Number(!!groundSpot(grounds, b.position)) - Number(!!groundSpot(grounds, a.position)));
  for (const person of waits) {
    const mate = known(person), host = placed.find(other => other.id === joins.get(person)?.other.id), sideways = ['east', 'west'].includes(grounds.door.wall), aim = host ? { x: host.x + (sideways ? 0 : 2.6), y: host.y + (sideways ? 2.6 : 0) } : groundSpot(grounds, person.position) ?? (mate ? { x: mate.x + 2, y: mate.y } : base);
    let spot = aim;
    if (!free(aim) || !fits(aim)) for (let ring = 1, best = null; ring < 12 && !best; ring++) for (let k = 0; k < 8 && !best; k++) { const at = { x: aim.x + Math.cos(k * Math.PI / 4 + ring) * ring * 1.4, y: aim.y + Math.sin(k * Math.PI / 4 + ring) * ring * 1.4 }; if (free(at) && fits(at)) spot = best = at; }
    placed.push({ ...person, x: r1(spot.x), y: r1(spot.y) });
  }
  return people.map(person => placed.find(item => item.id === person.id));
}
// Whether somebody's position says they are out in the open.
export const OUT_THERE = /\b(?:outside|outdoors|gardens?|court ?yard|back ?yard|yard|grounds|front gate|gates?|street|road|lawn|stables?|driveway|front steps|porch|graveyard|orchard|fields?|pond)\b/iu;
