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
// "Two-story house", "3-storey inn", "a house with two floors": how many floors, not which one.
const STOREYS = new RegExp(`\\b(\\d{1,2}|${Object.keys(NUMBERS).slice(-10).join('|')}|single|double)(?:[\\s-]*(?:stor(?:e?ys?|ies|ied|eyed)|floors|levels|levell?ed)|-(?:floor|level))\\b(?!\\s*(?:up|above|below|down))`);
const inRange = level => Math.max(LEVEL_RANGE.lowest, Math.min(LEVEL_RANGE.highest, level));
// The floor a location line names: a number (1 is the ground floor, -1 the
// basement), 'up', 'down' or 'top' when it only says that much, or null.
// up: the story counts from the floor above the ground floor ("first floor" is one up).
export function readFloor(text, up = false) {
  const line = fold(text).replace(STOREYS, ' ');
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
// find your way around it. Checked in order; the first match wins. A floor other
// than the ground floor is drawn only when the building has it (floorsOn below).
// only: what the ground floor holds besides, as long as it is the only one.
const list = text => text.split(' ');
const GRAND = { 1: list('living entrance kitchen dining great study storage bath'), 2: list('bedroom bedroom library study bedroom bath bedroom bedroom'), '-1': list('storage storage room storage') };
const SMALL = { 1: list('living kitchen bedroom bath') };
// These are one room and no more, until the story names another.
const ONE_ROOM = /\b(?:huts?|shacks?|hovels?|outhouse|boathouse|(?:wood|tool|cow)?sheds?)$/;
// A flat on the fourth floor is itself on one floor.
export const isFlat = name => /\b(?:apartment|flat|penthouse|studio|condo|suite)\b(?!\s+(?:building|block|complex|house|tower)s?\b)/.test(fold(name));
export const isOneRoom = name => ONE_ROOM.test(fold(name));
const BLUEPRINTS = [
  [/\b(castles?|palaces?|fortress|citadel|stronghold|bastion|keep)\b/, { 1: list('throne entrance dining kitchen great training chapel storage'), 2: list('bedroom library study bedroom living bath bedroom bedroom'), 3: list('bedroom study bedroom room'), '-1': list('storage storage room storage room room') }],
  [/\b(mansion|manor|manse|manorhouse|estate|villa|residence|chateau|embassy)\b/, GRAND],
  [/\b(inn|tavern|hotel|motel|hostel|lodge|lodgings|ryokan|pub|saloon|brothel|guesthouse|izakaya)\b/, { 1: list('tavern kitchen storage dining bath'), 2: list('bedroom bedroom bedroom bedroom bedroom bedroom'), '-1': list('storage'), only: list('bedroom bedroom') }],
  [/\b(academy|school|university|college|dojo)\b/, { 1: list('great study study library dining infirmary training storage'), 2: list('study study study study bedroom bath') }],
  [/\b(dormitory|dorm|barracks|orphanage|convent)\b/, { 1: list('dining kitchen living bath storage study'), 2: list('bedroom bedroom bedroom bedroom bedroom bath'), only: list('bedroom bedroom') }],
  [/\b(hospital|clinic|infirmary|sanatorium|asylum)\b/, { 1: list('infirmary entrance study storage infirmary bath'), 2: list('infirmary infirmary infirmary study') }],
  [/\b(guild|guildhall|headquarters|hq|bank|town hall|city hall|office|guard ?house|outpost)\b/, { 1: list('great entrance study storage study bath'), 2: list('study study study bedroom') }],
  [/\b(cathedral|church|temple|abbey|monastery|priory|shrine|chapel)\b/, { 1: list('chapel study storage bedroom'), '-1': list('storage') }],
  [/\b(prison|jail|gaol|dungeon)\b/, { 1: list('study entrance room storage'), '-1': list('bedroom bedroom bedroom bedroom'), only: list('bedroom bedroom bedroom bedroom') }],
  [/\b(tower|lighthouse|observatory)\b/, { 1: list('storage entrance'), 2: list('study living'), 3: list('library bedroom') }],
  [/\b(museum|gallery|library|theat(er|re)|opera)\b/, { 1: list('great entrance library study storage bath'), 2: list('library study room room') }],
  [/\b(shop|store|boutique|bakery|smithy|forge|cafe|restaurant|teahouse|diner|studio|bar)\b/, { 1: list('room storage kitchen study'), 2: list('living bedroom bath') }],
  [/\b(warehouse|barn|stables?|mill|arena|hall)\b/, { 1: list('storage great storage study') }],
  [ONE_ROOM, { 1: list('room') }],
  [/\b(cottage|cabin|bungalow|flat|apartments?|penthouse|safehouse|hideout|bunker|chalet)\b/, SMALL],
  [/\b(house|home|townhouse|farmhouse|homestead|longhouse|parsonage|rectory|vicarage)\b/, { 1: list('living kitchen dining storage'), 2: list('bedroom bedroom study bath'), only: list('bedroom bath') }],
];
const PLAIN = { 1: list('room room room room') };
const UPPER = list('bedroom bedroom study bedroom'), LOWER = list('storage storage'), GENERIC = list('room room room room');
// A name that does not say what the building is ("Copper Lantern") leaves it to its rooms.
const TOLD_BY_ROOM = [[/\b(common room|tap ?room|bar ?room)\b/, 'inn'], [/\bthrone\b/, 'castle'], [/\bclass ?room\b/, 'school'], [/\bnave\b/, 'church']];
// Which kind of building a name says it is: a number, or -1 when it does not.
export const buildingKind = name => BLUEPRINTS.findIndex(([test]) => test.test(fold(name)));
// The kind a building is drawn as: its own name, or what one of its rooms tells.
export const kindName = (name, rooms) => kindTest(fold(name)) ? fold(name) : TOLD_BY_ROOM.find(([test]) => test.test(fold(rooms.map(room => room.name).join(', '))))?.[1] ?? fold(name);
const kindTest = value => BLUEPRINTS.find(([test]) => test.test(value));
// levels: the floors the building has, when the plan is for drawing.
export function blueprintFor(name, rooms = [], levels = null) {
  const { only = [], ...found } = kindTest(kindName(name, rooms))?.[1] ?? PLAIN;
  const plan = new Map(Object.entries(found).map(([level, rooms]) => [Number(level), rooms]).sort((a, b) => a[0] - b[0]));
  if (levels && !levels.some(level => level > 1)) plan.set(1, [...plan.get(1), ...only]);
  return plan;
}

// ---- Which floors a building has -----------------------------------------------
// A house has one floor until the story shows another. These have more by what they are, unless the
// story says otherwise; an inn has its guest rooms upstairs. No building is given a basement.
const TALL = /\b(castles?|palaces?|fortress|citadel|stronghold|bastion|keep|mansion|manor|manse|manorhouse|chateau|tower|lighthouse|observatory|hotel|townhouse)\b/, SLEEPS_ABOVE = /\b(inn|tavern|motel|hostel|lodge|lodgings|ryokan|pub|saloon|guesthouse|izakaya)\b/, JAIL = /\b(prison|jail|gaol|dungeon)\b/;
// "Two-story house" has 2, "single-story cabin" and a bungalow 1; null when nothing is said.
export function storeysIn(text) {
  const line = fold(text), said = STOREYS.exec(line)?.[1];
  if (!said) return /\bbungalow\b/.test(line) ? 1 : null;
  const count = { single: 1, double: 2 }[said] ?? NUMBERS[said] ?? Number(said);
  return count > 0 ? Math.min(LEVEL_RANGE.highest, count) : null;
}
const NO_WAY = /\b(?:no|without|lacks?|missing|never had)\b[^.;|]{0,24}\b(?:stair\w*|upstairs|upper|second|basement|cellar|attic)\b/g;
const STAIR = '(?:stairs|staircase|stairway|stairwell)', WAY = `(?:${STAIR}|steps|ladder|trap ?door|hatch|door|leads?|passage)`, ABOVE = '(?:upstairs|attic|garret|loft(?! bed)|(?:upper|second|2nd)[\\s-]+(?:floor|storey|story|landing|level))', UNDER = '(?:downstairs|basement|cellars?|undercroft)';
const GOES_UP = new RegExp(`\\b${STAIR}\\b[^.;|]{0,30}\\b(?:up|upward|upwards|above)\\b|\\b(?:up|upward)\\b[^.;|]{0,12}\\b${STAIR}\\b|\\b${WAY}\\b[^.;|]{0,40}\\b${ABOVE}\\b|\\b(?:attic|loft|upstairs)[\\s-]+${WAY}\\b|\\b(?:upper|second|2nd)[\\s-]+(?:floor|storey|story|landing)\\b`);
const GOES_DOWN = new RegExp(`\\b${STAIR}\\b[^.;|]{0,30}\\b(?:down|downward|downwards|below)\\b|\\b(?:down|downward)\\b[^.;|]{0,12}\\b${STAIR}\\b|\\b${WAY}\\b[^.;|]{0,40}\\b${UNDER}\\b|\\b(?:basement|cellar)[\\s-]+${WAY}\\b`), UNDERGROUND = /\b(?:basement|cellars?|undercroft)\b/;
const HERE_ABOVE = /\b(?:upper|second|2nd)[\s-]+(?:floor|storey|story|landing)\b|\bupstairs[\s-]+(?:hall(?:way)?|corridor|landing|passage(?:way)?|gallery|(?:bed)?rooms?|bath(?:room)?|study)\b/;
const STAIRCASE = /\b(?:stairs|staircase|stairway|stairwell)\b/;
// The other floors a room's record speaks of ("Door: far wall | stairs to the cellar"), seen from
// the floor the room is on.
function floorsBeside(record, level) {
  if (!record) return [];
  const lines = [record.story, record.state, ...[...record.doors ?? [], ...record.items ?? []].map(item => `${item.name ?? ''} ${item.place ?? ''} ${item.note ?? ''}`)].filter(Boolean).map(line => fold(line).replace(NO_WAY, ' '));
  const next = level === -1 ? 1 : level + 1, under = level === 1 ? -1 : level - 1, found = [];
  for (const line of lines) {
    // "Leads to the upper-floor corridor", or to the "upstairs hallway", on an upper floor is that floor.
    if (GOES_UP.test(line)) found.push(level > 1 && HERE_ABOVE.test(line) ? level : next);
    if (GOES_DOWN.test(line)) found.push(UNDERGROUND.test(line) ? Math.min(-1, under) : under);
    if (STAIRCASE.test(line) && !GOES_UP.test(line) && !GOES_DOWN.test(line) && level === 1) found.push(2);
  }
  return found;
}
// Every floor a building has, lowest first: the ground floor, those its rooms are on, those the
// story tells of (told: what readFloor and storeysIn found), and those between.
export function floorsOn(buildingName, rooms, told = []) {
  const name = kindName(buildingName, rooms), counts = [storeysIn(buildingName), ...told.map(item => item?.storeys)].filter(Number.isInteger), count = counts.length ? Math.max(...counts) : null, have = new Set([1]);
  if (count === null && TALL.test(name)) for (const level of blueprintFor(buildingName, rooms).keys()) if (level > 1) have.add(level);
  if (count > 1) { have.add(2); have.add(count); }
  for (const floor of told) { if (Number.isInteger(floor)) have.add(floor); else if (['up', 'down', 'top'].includes(floor)) have.add(2); }
  for (const room of rooms) {
    const level = Number.isInteger(room.level) && room.level ? room.level : 1;
    have.add(level);
    for (const other of floorsBeside(room.record, level)) have.add(other);
  }
  // Whoever stood on the stairs of a building has seen that it goes on somewhere.
  if (have.size === 1 && rooms.some(room => roomType(room.name) === 'stairs' && !/\b(?:front|porch|entrance|outside)\b/.test(fold(room.name)))) have.add(2);
  const high = Math.max(...have), low = Math.min(...have);
  // A tenth floor is drawn without the seven between.
  if (high <= 4) for (let level = 2; level < high; level++) have.add(level);
  for (let level = -1; level > low; level--) have.add(level);
  return [...have].map(inRange).filter((level, at, all) => level && all.indexOf(level) === at).sort((a, b) => a - b);
}
const HOLY = /\b(cathedral|church|temple|abbey|monastery|priory|shrine|chapel|convent)\b/;
// "Hidden vault", "the secret passage": a room behind a secret door.
export const SECRET = /\b(?:secret|hidden|concealed)\b/i;
const ATTIC = /\b(attic|garret|loft|rooftop)\b/, CELLAR = /\b(cellars?|basement|undercroft|catacombs?|crypt|dungeons?|oubliette|wine)\b/;
// What a floor the blueprint lacks, or one the story has outgrown, may hold.
export const moreRooms = (level, room = '') => level < 0 || ATTIC.test(fold(room)) ? LOWER : level > 1 ? UPPER : GENERIC;
// Gives every room a floor number. rooms: { name, floor?, level?, record? } in the order
// first visited; `floor` is what the story said (readFloor). levels: floors the building is known
// to have besides. A room whose floor nobody said goes to one that was known by then.
export function assignFloors(buildingName, rooms, levels = []) {
  const plan = blueprintFor(buildingName, rooms), kind = kindName(buildingName, rooms), have = new Set([...floorsOn(buildingName, []), ...floorsOn(kind, []), ...levels]);
  const stated = rooms.map(room => Number.isInteger(room.level) && room.level ? room.level : Number.isInteger(room.floor) ? room.floor : null);
  const upperOf = type => [...plan].find(([level, types]) => level > 1 && types.includes(type))?.[0] ?? 2;
  const top = Math.max(1, ...have, ...stated.filter(Number.isInteger), ...rooms.some(room => room.floor === 'up') ? [2] : []);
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
    if (level == null && /\bcells?\b/.test(name) && plan.has(-1) && !HOLY.test(kind) && (!JAIL.test(kind) || have.has(-1))) level = -1;
    if (level == null && /\bbalcon(?:y|ies)\b/.test(name) && plan.has(2)) level = 2;
    if (level == null && type === 'bedroom' && SLEEPS_ABOVE.test(kind) && storeysIn(buildingName) !== 1) level = 2;
    // A hallway, the stairs or a secret room are where the story already was.
    if (level == null && (type === 'hallway' || type === 'stairs' || SECRET.test(name))) level = last;
    if (level == null) level = [...plan].filter(([, types]) => types.includes(type)).map(([at]) => at).filter(at => have.has(at) && (at > 0 || type !== 'room')).sort((a, b) => (a < 0) - (b < 0) || a - b)[0] ?? 1;
    last = level;
    for (const at of [level, ...floorsBeside(room.record, level)]) have.add(at);
    if (level > 1) have.add(2);
    return level;
  });
}
