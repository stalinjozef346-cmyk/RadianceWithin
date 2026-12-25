// Which floor of a building a room is on, and what the rest of the building is
// probably like. The World State often says ("Roswaal Mansion, upper floor,
// guest room"); when it does not, the kind of room and building decide. Pure.
import { LEVEL_RANGE } from './building-model.js';
import { nameIn, roomType } from './building-furnish.js';

const fold = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`´]/g, "'");

// ---- Floors in the story's words ---------------------------------------------
const NUMBERS = { ground: 1, first: 1, main: 1, entry: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const FLOOR = '(?:floor|storey|story|level)';
const NAMED = new RegExp(`\\b(${Object.keys(NUMBERS).join('|')})[\\s-]+${FLOOR}\\b`);
const NTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)[\\s-]+${FLOOR}\\b`);
// "2F" and "floor: 2" as well.
const SHORT = /(?:^|[^\p{L}\p{N}])(\d{1,2})\/?f(?![\p{L}\p{N}])/u;
const AFTER = new RegExp(`\\b${FLOOR}\\s*:?\\s+(\\d{1,2}|${Object.keys(NUMBERS).slice(-10).join('|')})\\b`);
const inRange = level => Math.max(LEVEL_RANGE.lowest, Math.min(LEVEL_RANGE.highest, level));
// The floor a location line names: a number (1 is the ground floor, -1 the
// basement), 'up', 'down' or 'top' when it only says that much, or null.
// up: the story counts from the floor above the ground floor ("first floor" is one up).
export function readFloor(text, up = false) {
  const line = fold(text);
  const under = /\b(?:basement|cellar|underground|subterranean)\s+(?:level|floor)\s+(\d)\b|\bb(\d)f?\b/.exec(line);
  if (under) return inRange(-Number(under[1] || under[2]) || -1);
  const deep = new RegExp(`\\b(${Object.keys(NUMBERS).join('|')}|\\d(?:st|nd|rd|th))[\\s-]+(?:basement|underground|cellar)[\\s-]+${FLOOR}\\b`).exec(line)?.[1];
  if (deep) return inRange(-(NUMBERS[deep] ?? parseInt(deep, 10)) || -1);
  if (/\bsub-?basement\b/.test(line)) return -2;
  if (new RegExp(`\\b(?:basement|cellar|underground|subterranean|lowest)[\\s-]+${FLOOR}\\b|\\b(?:in|to) the basement\\b|(?:^|[,;>/|→-]\\s*)(?:the\\s+)?(?:basement|cellars?|underground)\\s*(?:$|[,;>/|→-])`).test(line)) return -1;
  const named = NAMED.exec(line), nth = NTH.exec(line), after = AFTER.exec(line);
  const above = up ? 1 : 0, short = !named && !nth && !after && SHORT.exec(line);
  if (short) return inRange(Number(short[1]) || 1);
  if (named) return inRange(NUMBERS[named[1]] + (/^(?:ground|main|entry)$/.test(named[1]) ? 0 : above));
  if (nth || after) { const value = (nth || after)[1], level = NUMBERS[value] ?? Number(value); return level > 0 ? inRange(level + above) : 1; }
  if (new RegExp(`\\b(?:top|topmost|uppermost|highest)[\\s-]+${FLOOR}\\b`).test(line)) return 'top';
  if (new RegExp(`\\bupper[\\s-]+(?:${FLOOR}s?|landing|hall|hallway|corridor)\\b|\\bupstairs\\b`).test(line)) return 'up';
  if (new RegExp(`\\blower[\\s-]+${FLOOR}\\b|\\bdownstairs\\b`).test(line)) return 'down';
  return null;
}
// Whether two such readings can be the same floor.
export const floorsAgree = (a, b) => a === b || a == null || b == null
  || (a === 'up' || a === 'top') && (b === 'up' || b === 'top' || b > 1) || (b === 'up' || b === 'top') && a > 1
  || a === 'down' && b <= 1 || b === 'down' && a <= 1;

// ---- Whole buildings -----------------------------------------------------------
// The rooms a kind of building usually has, floor by floor. They are drawn
// unexplored until the story goes in, so a building keeps its shape as you
// find your way around it. Checked in order; the first match wins.
const list = text => text.split(' ');
const GRAND = { 1: list('living entrance kitchen dining great study storage bath'), 2: list('bedroom bedroom library study bedroom bath bedroom bedroom'), '-1': list('storage storage room storage') };
const SMALL = { 1: list('living kitchen bedroom bath') };
// These are one room and no more, until the story names another.
const ONE_ROOM = /\b(?:huts?|shacks?|hovels?|outhouse|boathouse|(?:wood|tool|cow)?sheds?)$/;
export const isOneRoom = name => ONE_ROOM.test(fold(name));
const BLUEPRINTS = [
  [/\b(castles?|palaces?|fortress|citadel|stronghold|bastion|keep)\b/, { 1: list('throne entrance dining kitchen great training chapel storage'), 2: list('bedroom library study bedroom living bath bedroom bedroom'), 3: list('bedroom study bedroom room'), '-1': list('storage storage room storage room room') }],
  [/\b(mansion|manor|manse|manorhouse|estate|villa|residence|chateau|embassy)\b/, GRAND],
  [/\b(inn|tavern|hotel|motel|hostel|lodge|lodgings|ryokan|pub|saloon|brothel|guesthouse|izakaya)\b/, { 1: list('tavern kitchen storage dining bath'), 2: list('bedroom bedroom bedroom bedroom bedroom bedroom'), '-1': list('storage') }],
  [/\b(academy|school|university|college|dojo)\b/, { 1: list('great study study library dining infirmary training storage'), 2: list('study study study study bedroom bath') }],
  [/\b(dormitory|dorm|barracks|orphanage|convent)\b/, { 1: list('dining kitchen living bath storage study'), 2: list('bedroom bedroom bedroom bedroom bedroom bath') }],
  [/\b(hospital|clinic|infirmary|sanatorium|asylum)\b/, { 1: list('infirmary entrance study storage infirmary bath'), 2: list('infirmary infirmary infirmary study') }],
  [/\b(guild|guildhall|headquarters|hq|bank|town hall|city hall|office|guard ?house|outpost)\b/, { 1: list('great entrance study storage study bath'), 2: list('study study study bedroom') }],
  [/\b(cathedral|church|temple|abbey|monastery|priory|shrine|chapel)\b/, { 1: list('chapel study storage bedroom'), '-1': list('storage') }],
  [/\b(prison|jail|gaol|dungeon)\b/, { 1: list('study entrance room storage'), '-1': list('bedroom bedroom bedroom bedroom') }],
  [/\b(tower|lighthouse|observatory)\b/, { 1: list('storage entrance'), 2: list('study living'), 3: list('library bedroom') }],
  [/\b(museum|gallery|library|theat(er|re)|opera)\b/, { 1: list('great entrance library study storage bath'), 2: list('library study room room') }],
  [/\b(shop|store|boutique|bakery|smithy|forge|cafe|restaurant|teahouse|diner|studio|bar)\b/, { 1: list('room storage kitchen study'), 2: list('living bedroom bath') }],
  [/\b(warehouse|barn|stables?|mill|arena|hall)\b/, { 1: list('storage great storage study') }],
  [ONE_ROOM, { 1: list('room') }],
  [/\b(cottage|cabin|bungalow|flat|apartments?|penthouse|safehouse|hideout|bunker|chalet)\b/, SMALL],
  [/\b(house|home|townhouse|farmhouse|homestead|longhouse|parsonage|rectory|vicarage)\b/, { 1: list('living kitchen dining storage'), 2: list('bedroom bedroom study bath') }],
];
const PLAIN = { 1: list('room room room room') };
const UPPER = list('bedroom bedroom study bedroom'), LOWER = list('storage storage'), GENERIC = list('room room room room');
// A name that does not say what the building is ("Copper Lantern") leaves it to its rooms.
const TOLD_BY_ROOM = [[/\b(common room|tap ?room|bar ?room)\b/, 'inn'], [/\bthrone\b/, 'castle'], [/\bclass ?room\b/, 'school'], [/\bnave\b/, 'church']];
// Which kind of building a name says it is: a number, or -1 when it does not.
export const buildingKind = name => BLUEPRINTS.findIndex(([test]) => test.test(fold(name)));
export function blueprintFor(name, rooms = []) {
  const kindOf = value => BLUEPRINTS.find(([test]) => test.test(value))?.[1], seen = fold(rooms.map(room => room.name).join(', '));
  const found = kindOf(fold(name)) || kindOf(TOLD_BY_ROOM.find(([test]) => test.test(seen))?.[1] ?? '') || PLAIN;
  return new Map(Object.entries(found).map(([level, rooms]) => [Number(level), rooms]).sort((a, b) => a[0] - b[0]));
}
const HOLY = /\b(cathedral|church|temple|abbey|monastery|priory|shrine|chapel|convent)\b/;
const ATTIC = /\b(attic|garret|loft|rooftop)\b/, CELLAR = /\b(cellars?|basement|undercroft|catacombs?|crypt|dungeons?|oubliette|wine)\b/;
// What a floor the blueprint lacks, or one the story has outgrown, may hold.
export const moreRooms = (level, room = '') => level < 0 || ATTIC.test(fold(room)) ? LOWER : level > 1 ? UPPER : GENERIC;
// Gives every room a floor number. rooms: { name, floor?, level? } in the order
// first visited; `floor` is what the story said (readFloor).
export function assignFloors(buildingName, rooms) {
  const plan = blueprintFor(buildingName, rooms);
  const stated = rooms.map(room => Number.isInteger(room.level) && room.level ? room.level : Number.isInteger(room.floor) ? room.floor : null);
  const upperOf = type => [...plan].find(([level, types]) => level > 1 && types.includes(type))?.[0] ?? 2;
  const top = Math.max(1, ...plan.keys(), ...stated.filter(Number.isInteger));
  let last = 1;
  return rooms.map((room, index) => {
    const type = roomType(nameIn(buildingName, room.name)), name = fold(room.name);
    let level = stated[index];
    if (level == null && room.floor === 'up') level = upperOf(type);
    if (level == null && room.floor === 'down') level = 1;
    if (level == null && room.floor === 'top') level = Math.max(2, top);
    if (level == null && ATTIC.test(name)) level = inRange(top + 1);
    if (level == null && CELLAR.test(name) && !CELLAR.test(fold(buildingName))) level = -1;
    // Cells are under a castle, balconies above its yard.
    if (level == null && /\bcells?\b/.test(name) && plan.has(-1) && !HOLY.test(fold(buildingName))) level = -1;
    if (level == null && /\bbalcon(?:y|ies)\b/.test(name) && plan.has(2)) level = 2;
    // A hallway or the stairs are where the story already was.
    if (level == null && (type === 'hallway' || type === 'stairs')) level = last;
    if (level == null) level = [...plan].filter(([, types]) => types.includes(type)).map(([at]) => at).filter(at => at > 0 || type !== 'room').sort((a, b) => (a < 0) - (b < 0) || a - b)[0] ?? 1;
    last = level;
    return level;
  });
}
