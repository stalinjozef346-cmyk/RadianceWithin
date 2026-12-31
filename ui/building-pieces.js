// Everything that can stand in a room on the floor plan: what it is called, how big it usually is
// and where it belongs. Pure data and names; the drawings are in building-art.js and
// building-art-more.js. Sizes are in plan units: two units are a meter.
//
// where: 'wall' stands with its back to a wall, 'hang' hangs on one, 'floor' stands free,
// 'top' is small enough to stand on a table. tall: reaches above a window.
const piece = (id, label, w, d, where = 'floor', more = {}) => Object.freeze({ id, label, w, d, where, ...more });
export const PIECES = Object.freeze([
  piece('sofa', 'Sofa', 4.4, 2), piece('bed', 'Bed', 3.4, 4.4, 'wall'), piece('table', 'Table', 3, 2), piece('chair', 'Chair', 1.1, 1.1),
  piece('cabinet', 'Cabinet', 2.4, 1.1, 'wall', { tall: true }), piece('desk', 'Desk', 3, 1.5, 'wall'), piece('counter', 'Counter', 4, 1.3, 'wall'), piece('plant', 'Plant', 1, 1),
  piece('stairs', 'Stairs', 2.6, 5, 'wall'), piece('armchair', 'Armchair', 1.8, 1.8), piece('bookshelf', 'Bookshelf', 3, .9, 'wall', { tall: true }), piece('wardrobe', 'Wardrobe', 3, 1.3, 'wall', { tall: true }),
  piece('nightstand', 'Nightstand', 1, 1, 'wall'), piece('stove', 'Stove', 2, 1.4, 'wall', { tall: true }), piece('sink', 'Sink', 1.6, 1.2, 'wall'), piece('bath', 'Bath', 3.6, 1.8, 'wall'),
  piece('fireplace', 'Fireplace', 3.4, 1.2, 'wall', { tall: true }), piece('rug', 'Rug', 5, 3.4, 'floor', { flat: true }), piece('bench', 'Bench', 3.2, .9, 'wall'), piece('piano', 'Piano', 3, 3.6),
  piece('barrel', 'Barrel', 1.3, 1.3, 'wall'), piece('crate', 'Crate', 1.4, 1.2, 'wall'),
  // Beds and seats
  piece('fourposter', 'Four-poster bed', 4.2, 4.6, 'wall', { tall: true }), piece('bunkbed', 'Bunk bed', 2.2, 4.2, 'wall', { tall: true }), piece('crib', 'Cradle', 1.4, 2.2, 'wall'),
  piece('bedroll', 'Bedroll', 1.6, 3.8, 'floor'), piece('hammock', 'Hammock', 1.8, 5, 'floor'), piece('stool', 'Stool', .8, .8), piece('chaise', 'Chaise longue', 1.7, 3.8, 'floor'),
  piece('throne', 'Throne', 2.2, 2.2, 'wall', { tall: true }), piece('cushion', 'Cushion', 1, 1, 'floor', { flat: true }),
  // Tables and places to work
  piece('vanity', 'Dressing table', 2.4, 1.2, 'wall'), piece('workbench', 'Workbench', 4, 1.6, 'wall'), piece('lectern', 'Lectern', 1.2, 1), piece('altar', 'Altar', 4, 1.6, 'wall'),
  piece('easel', 'Easel', 1.6, 1.4), piece('loom', 'Loom', 3, 2.2), piece('forge', 'Forge', 3.4, 2.4, 'wall', { tall: true }), piece('anvil', 'Anvil', 1.5, .8),
  piece('cauldron', 'Cauldron', 1.6, 1.6), piece('alchemy', 'Alchemy set', 2, 1, 'top'), piece('computer', 'Computer', 1.4, .9, 'top'),
  // Storage
  piece('chest', 'Chest', 2, 1.1, 'wall'), piece('dresser', 'Dresser', 2.6, 1.1, 'wall'), piece('displaycase', 'Display case', 2.4, 1.1, 'wall'), piece('weaponrack', 'Weapon rack', 3, .8, 'wall', { tall: true }),
  piece('armorstand', 'Armor stand', 1.3, 1.1, 'wall', { tall: true }), piece('coatrack', 'Coat rack', 1.1, 1.1, 'wall', { tall: true }), piece('winerack', 'Wine rack', 2.8, 1, 'wall', { tall: true }),
  piece('sacks', 'Sacks', 1.8, 1.4, 'wall'), piece('basket', 'Basket', 1, 1), piece('luggage', 'Luggage', 1.4, .9), piece('fridge', 'Fridge', 1.4, 1.4, 'wall', { tall: true }), piece('washer', 'Washing machine', 1.3, 1.3, 'wall'),
  // Light and decoration
  piece('lamp', 'Lamp', .9, .9, 'top'), piece('candles', 'Candles', .8, .8, 'top'), piece('brazier', 'Brazier', 1.4, 1.4), piece('mirror', 'Mirror', 1.4, .5, 'hang'), piece('screen', 'Folding screen', 3.2, .8),
  piece('curtain', 'Curtain', 2.6, .5, 'hang'), piece('statue', 'Statue', 1.4, 1.4), piece('painting', 'Painting', 1.8, .4, 'hang'), piece('banner', 'Banner', 1.4, .4, 'hang'), piece('wallshelf', 'Wall shelf or hooks', 2.2, .6, 'hang'), piece('vase', 'Vase', .8, .8, 'top'),
  piece('clock', 'Clock', 1.1, .8, 'wall', { tall: true }), piece('globe', 'Globe', 1.1, 1.1), piece('trophy', 'Trophy', 1.2, .8, 'hang'), piece('sconce', 'Wall lamp', .8, .7, 'hang'), piece('television', 'Television', 2.6, .5, 'wall'), piece('harp', 'Harp', 1.8, 1.2),
  // Parts of the room
  piece('pillar', 'Pillar', 1.2, 1.2), piece('fountain', 'Fountain', 3.6, 3.6), piece('pool', 'Pool', 7, 4.6), piece('bars', 'Iron bars', 5, .5), piece('ladder', 'Ladder', 1.2, .7, 'wall', { tall: true }), piece('toilet', 'Toilet', 1.1, 1.5, 'wall'),
  piece('cage', 'Cage', 1.8, 1.8), piece('dummy', 'Training dummy', 1.2, 1.2),
  // Things people leave about
  piece('books', 'Books', .9, .8, 'top'), piece('papers', 'Papers', 1, .8, 'top'), piece('dishes', 'Dishes', 1.1, .8, 'top'), piece('bottles', 'Bottles', .8, .7, 'top'), piece('clothes', 'Clothes', 1.3, 1, 'top', { flat: true }),
  piece('weapon', 'Weapon', 2, .5, 'top'), piece('arms', 'Weapon on the wall', 2.2, .4, 'hang'), piece('blackboard', 'Blackboard', 5, .4, 'hang'), piece('whiteboard', 'Whiteboard', 4, .4, 'hang'), piece('noticeboard', 'Notice board', 2.6, .4, 'hang'), piece('gun', 'Gun', .9, .6, 'top'), piece('rifle', 'Rifle', 2.2, .5, 'top'), piece('key', 'Key', .8, .4, 'top'), piece('debris', 'Debris', 2, 1.6, 'floor', { flat: true }), piece('flowers', 'Flowers', .8, .8, 'top'),
  // Whatever else the story names: a small tag with its name.
  piece('prop', 'Prop', .9, .9, 'top'),
]);
const BY_ID = new Map(PIECES.map(item => [item.id, item]));
export const pieceOf = id => BY_ID.get(id) ?? BY_ID.get('prop');

// What a name says a thing is. Checked in order, so "bedside table" is no bed and "bookshelf" no
// book. The last word group that fits a name decides: "chest beside the bed" never reaches here,
// because a name holds the thing alone.
const NAMES = [
  // A music box is no crate: it stands on a table under its own name.
  ['prop', /\b(?:music(?:al)?|jewel(?:l?ery|ry|s)?|trinket|snuff|pill|match|tinder|lunch|ring|puzzle|cigar|cigarette|sewing|pencil|cash|letter|money|tackle|bento|first[- ]aid) ?box(?:es)?\b/],
  ['nightstand', /\b(?:night ?stands?|night tables?|bedside (?:tables?|cabinets?|stands?|cupboards?))\b/],
  ['fourposter', /\b(?:four[- ]?posters?(?: beds?)?|canop(?:y|ied) beds?|(?:royal|king'?s|queen'?s) bed)\b/], ['bunkbed', /\b(?:bunks?|bunk ?beds?|double[- ]decker beds?)\b/], ['crib', /\b(?:cribs?|cradles?|cots? for (?:a|the) baby|bassinets?)\b/],
  ['bedroll', /\b(?:bed ?rolls?|sleeping (?:bags?|mats?|rolls?)|futons?|pallets?|straw (?:beds?|mattress(?:es)?|pallets?)|mattress(?:es)?|nest of blankets|pile of (?:furs|blankets))\b/], ['hammock', /\bhammocks?\b/],
  ['sconce', /\b(?:(?:wall|mounted) (?:lamps?|lanterns?|lights?|torch(?:es)?|candles?|sconces?)|sconces?|gas ?lamps?)\b/],
  ['wallshelf', /\b(?:(?:wall|spice|hanging|floating) shel(?:f|ves)|(?:pots?|pans?|cookware|spice|key|utensil|tool|hanging|wall|mug|plate) racks?|racks? of (?:pots|pans|keys|tools|spices)|hanging (?:pots|pans|herbs|utensils)|peg ?boards?|(?:coat|cloak|hat|key|wall|clothes) ?(?:hooks?|pegs?)|row of (?:hooks|pegs))\b/],
  ['weaponrack', /\b(?:(?:weapons?|swords?|spears?|guns?|rifles?|bows?|axes?|blades?) (?:racks?|stands?|walls?|displays?)|racks? of (?:weapons|swords|spears|guns|blades|training (?:swords|weapons)|practice (?:swords|weapons)))\b/],
  ['armorstand', /\b(?:armou?r (?:stands?|racks?|displays?)|suits? of armou?r|mannequins?|dress forms?)\b/], ['coatrack', /\b(?:(?:coat|cloak|hat|clothes) (?:racks?|stands?|trees?|hooks?|pegs?)|row of (?:hooks|pegs))\b/],
  ['winerack', /\b(?:wine (?:racks?|shel(?:f|ves)|cabinets?)|bottle racks?)\b/], ['bookshelf', /\b(?:book ?shel(?:f|ves)|book ?cases?|book ?stacks?|shel(?:f|ves)(?: (?:of|with|full of) books)?|shelving)\b/],
  ['displaycase', /\b(?:display (?:cases?|cabinets?)|glass (?:cases?|cabinets?)|vitrines?|show ?cases?|curio cabinets?|trophy cases?)\b/],
  ['vanity', /\b(?:vanit(?:y|ies)(?: (?:tables?|desks?))?|dressing tables?|makeup tables?)\b/], ['dresser', /\b(?:dressers?|chests? of drawers|drawers|commodes?|bureaus?|sideboards?|credenzas?|console tables?|buffets?)\b/],
  ['wardrobe', /\b(?:wardrobes?|armoires?|closets?|lockers?)\b/], ['workbench', /\b(?:work ?benches|work ?bench|work ?tables?|tool benches|tool bench|carpenter'?s bench|butcher'?s (?:block|table)|operating tables?|examination tables?)\b/],
  ['alchemy', /\b(?:alchem\w+(?: (?:sets?|tables?|tools|equipment|apparatus))?|alembics?|retorts?|distillation (?:sets?|apparatus)|glassware|beakers?|flasks? and vials|test tubes?|microscopes?)\b/],
  ['altar', /\b(?:altars?|shrines?)\b/], ['lectern', /\b(?:lecterns?|pulpits?|podiums?|music stands?|book stands?|reading stands?)\b/], ['easel', /\b(?:easels?|canvas(?:es)? on (?:a|an) (?:stand|easel)|(?:standing|wheeled|rolling|small) (?:blackboards?|chalkboards?|whiteboards?))\b/], ['blackboard', /\b(?:black ?boards?|chalk ?boards?)\b/], ['whiteboard', /\b(?:white ?boards?|projector screens?|projection screens?)\b/],
  ['noticeboard', /\b(?:notice ?boards?|notices? board|bulletin ?boards?|cork ?boards?|(?:quest|request|job|mission|bounty|message|evidence|key) ?boards?)\b/],
  ['loom', /\b(?:looms?|spinning wheels?|sewing (?:machines?|tables?))\b/], ['forge', /\b(?:forges?|furnaces?|kilns?|smelters?)\b/], ['anvil', /\banvils?\b/], ['cauldron', /\b(?:cauldrons?|kettles? over|big pots?|cooking pots?|vats?)\b/],
  ['throne', /\bthrones?\b/], ['chaise', /\b(?:chaises?(?: longues?| lounges?)?|day ?beds?|fainting couch(?:es)?|divans?|loungers?|sun ?beds?)\b/], ['sofa', /\b(?:sofas?|couch(?:es)?|settees?|love ?seats?)\b/],
  ['armchair', /\b(?:arm ?chairs?|easy chairs?|wing(?:back|ed)? chairs?|recliners?|rocking chairs?|leather chairs?|upholstered chairs?)\b/], ['stool', /\b(?:stools?|ottomans?|poufs?|foot ?rests?|foot ?stools?)\b/],
  ['cushion', /\b(?:cushions?|pillows?|floor (?:seats?|pillows?)|zabutons?|bean ?bags?)\b/], ['bench', /\b(?:benches|bench|pews?|window seats?)\b/], ['chair', /\b(?:chairs?|seats?)\b/],
  ['computer', /\b(?:computers?|laptops?|monitors?|terminals?|workstations?)\b/], ['television', /\b(?:televisions?|tvs?|(?:flat|projector|projection) ?screens?|projectors?)\b/], ['fridge', /\b(?:fridges?|refrigerators?|freezers?|ice ?box(?:es)?|vending machines?)\b/],
  ['washer', /\b(?:washing machines?|washers?|dryers?|dish ?washers?)\b/], ['toilet', /\b(?:toilets?|latrines?|priv(?:y|ies)|chamber ?pots?|urinals?|commodes?)\b/],
  ['desk', /\b(?:desks?|writing tables?|secretar(?:y|ies)|escritoires?)\b/], ['counter', /\b(?:counters?|bar|kitchen islands?|islands?|reception|worktops?)\b/],
  ['dishes', /\b(?:tea ?(?:sets?|pots?|cups?|trays?|services?)|trays?|plates?|bowls?|cups?|mugs?|goblets?|dishes|cutlery|breakfast|(?:left ?over )?(?:food|meals?)|fruit bowls?|bread|pitchers?|jugs?|water basins?|samovars?)\b/],
  ['table', /\btables?\b/], ['stove', /\b(?:stoves?|ovens?|cookers?|ranges?|hobs?|cook ?tops?|hearth oven)\b/], ['fireplace', /\b(?:fire ?places?|hearths?|mantel(?:piece)?s?|fire ?pits?|chimneys?)\b/],
  ['sink', /\b(?:sinks?|wash ?basins?|wash ?stands?|basins?|troughs?|water pumps?)\b/], ['bath', /\b(?:baths?|bath ?tubs?|tubs?|showers?|shower (?:stalls?|cabins?))\b/], ['pool', /\b(?:pools?|hot ?springs?|ponds?)\b/], ['fountain', /\b(?:fountains?|wells?)\b/],
  ['basket', /\b(?:baskets?|hampers?|(?:umbrella|waste|paper|laundry) (?:stands?|bins?|baskets?)|bins?|buckets?|pails?|trash ?cans?)\b/], ['luggage', /\b(?:luggage|suitcases?|travel(?:ling|ing)? (?:bags?|cases?|chests?|trunks?|packs?)|duffels?|back ?packs?|satchels?|bags?|packs?|knapsacks?|briefcases?|sports bags?)\b/],
  ['sacks', /\b(?:sacks?|grain|flour|hay ?(?:bales?|stacks?)?|bales?|straw|coal|firewood|wood ?piles?|log ?piles?|logs)\b/], ['barrel', /\b(?:barrels?|kegs?|casks?)\b/],
  ['crate', /\b(?:crates?|box(?:es)?|parcels?|packages?|cases)\b/], ['chest', /\b(?:chests?|trunks?|coffers?|strong ?box(?:es)?|safes?|coffins?|sarcophag(?:us|i))\b/], ['cabinet', /\b(?:cabinets?|cupboards?|hutch(?:es)?|pantr(?:y|ies)|racks?|stands?|larders?)\b/],
  ['mirror', /\b(?:mirrors?|looking glass(?:es)?)\b/], ['screen', /\b(?:folding screens?|(?:privacy|room|paper|dressing) screens?|screens?|room dividers?|partitions?)\b/], ['curtain', /\b(?:curtains?|drapes?|draper(?:y|ies)|veils?)\b/],
  ['banner', /\b(?:banners?|flags?|standards?|pennants?|tapestr(?:y|ies)|wall hangings?|crests?|coats? of arms|posters?)\b/], ['painting', /\b(?:paintings?|portraits?|pictures?|photographs?|photos?|murals?|frescos?|framed \w+|maps? on the wall|wall maps?|maps?)\b/],
  ['trophy', /\b(?:troph(?:y|ies)|mounted (?:heads?|antlers?)|antlers?|deer heads?|taxiderm\w+)\b/], ['clock', /\b(?:clocks?|grandfather clocks?)\b/], ['globe', /\b(?:globes?|orrer(?:y|ies)|astrolabes?|telescopes?|crystal balls?)\b/],
  ['candles', /\b(?:candles?|candelabr(?:a|um|as)|candle ?sticks?|candle ?holders?|incense(?: burners?)?)\b/], ['brazier', /\b(?:braziers?|torch(?:es)?|fire ?bowls?|charcoal burners?)\b/], ['lamp', /\b(?:lamps?|lanterns?|lights?|chandeliers?|sconces?|crystal lights?|lumines?)\b/],
  ['statue', /\b(?:statues?|busts?|sculptures?|figurines?|idols?|gargoyles?|totems?)\b/], ['pillar', /\b(?:pillars?|columns?|posts?|beams?)\b/], ['ladder', /\bladders?\b/], ['stairs', /\b(?:stairs?|staircases?|steps|stairways?)\b/],
  ['bars', /\b(?:(?:iron |cell |prison )?bars|grates?|railings?|balustrades?|fences?|portcullis)\b/], ['cage', /\b(?:(?:bird|animal)? ?cages?|kennels?|dog (?:beds?|houses?)|aquariums?|fish tanks?|terrariums?)\b/], ['dummy', /\b(?:(?:training|practice|straw|target|sparring) (?:dumm(?:y|ies)|targets?)|dumm(?:y|ies)|targets?|punching bags?)\b/],
  ['harp', /\b(?:harps?|lutes?|guitars?|violins?|cellos?|drums?|instruments?)\b/], ['piano', /\b(?:pianos?|organs?|harpsichords?|keyboards?)\b/],
  ['flowers', /\b(?:flowers?|bouquets?|roses|lilies|wreaths?)\b/], ['vase', /\b(?:vases?|urns?|amphorae?|jars?)\b/], ['plant', /\b(?:plants?|ferns?|potted \w+|pots? of \w+|bonsais?|palms?|trees?|ivy|herbs?|shrubs?|cact(?:us|i)|planters?)\b/],
  ['bottles', /\b(?:bottles?|vials?|potions?|flasks?|decanters?|wine|sake|liquor|medicines?|glass(?:es)?)\b/], ['papers', /\b(?:rolled maps?|map rolls?|(?:sealed )?correspondence|papers?|letters?|documents?|scrolls?|reports?|notes?|parchments?|files?|contracts?|ink ?wells?|quills?|newspapers?|envelopes?|sheet music)\b/],
  ['books', /\b(?:books?|tomes?|ledgers?|journals?|grimoires?|diar(?:y|ies)|magazines?|novels?)\b/], ['clothes', /\b(?:clothes|clothing|laundry|garments?|cloaks?|coats?|jackets?|dress(?:es)?|robes?|uniforms?|shirts?|boots|shoes|towels?|blankets?|linens?|scarf|scarves|apron|track ?suits?)\b/],
  ['gun', /\b(?:guns?|pistols?|revolvers?|handguns?|flintlocks?)\b/], ['rifle', /\b(?:rifles?|muskets?|shotguns?|carbines?|arquebus(?:es)?)\b/], ['key', /\b(?:keys?|key ?rings?|key ?chains?)\b/],
  ['weapon', /\b(?:swords?|spears?|axes?|bows?|crossbows?|sabers?|sabres?|rapiers?|staffs?|staves|daggers?|knives|knife|katanas?|blades?|maces?|morning ?stars?|shields?|halberds?|whips?|hammers?|weapons?|broken lance)\b/],
  ['debris', /\b(?:(?:broken|shattered|smashed) (?:\w+ )*?(?:pieces?|fragments?|bits|remains|tea ?pots?|tea ?cups?|cups?|plates?|vases?|bottles?|jars?|mugs?|china|crockery|pottery|porcelain|dishes)|debris|rubble|shards?|splinters?|broken glass|wreckage|ash(?:es)?|scorch marks?|blood ?stains?|pool of blood|blood|rubbish|garbage|puddles?|stains?|dust|cobwebs?|ruins?)\b/],
  ['bed', /\b(?:beds?|cots?|berths?)\b/], ['rug', /\b(?:rugs?|carpets?|mats?|runners?|tatami|pelts?|(?:bear|animal|wolf) ?skins?|furs?)\b/],
];
const fold = text => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`´]/g, "'");
// "Oak chest with iron bands": what comes after "with" only describes it.
const known = new Map();
export function pieceNamed(name) {
  const text = String(name ?? '');
  if (!known.has(text)) { if (known.size > 2000) known.clear(); known.set(text, readName(text)); }
  return known.get(text);
}
const PATTERNS = NAMES.map(([id, test]) => [id, new RegExp(test.source, 'g')]);
function readName(name) {
  const whole = fold(name).replace(/[^\p{L}\p{N}' -]+/gu, ' ').replace(/\s+/g, ' ').trim(), head = whole.replace(/\s(?:with|without|from|made of|covered (?:in|with)|carved|bearing|holding|showing|depicting|for)\s.*$/u, '');
  const search = text => {
    // The thing itself comes last in a name: "wooden table lamp" is a lamp, "desk chair" a chair.
    let best = null;
    PATTERNS.forEach(([id, test], order) => { const match = [...text.matchAll(test)].at(-1); if (match) { const end = match.index + match[0].length; if (!best || end > best.end || end === best.end && (match[0].length > best.size || match[0].length === best.size && order < best.order)) best = { id, end, size: match[0].length, order }; } });
    return best?.id;
  };
  // "Rack of practice swords" and "chest of drawers" are a thing's whole name.
  const named = NAMES.find(([, test]) => new RegExp(`^(?:${test.source})$`, 'u').test(head));
  if (named) return named[0];
  // "Stack of old books" and "vase of lilies" are what stands before the "of", unless that only counts.
  const of = /^(.+?)\s+of\s+(.+)$/u.exec(head), counts = /\b(?:pile|stack|heap|set|pair|row|bundle|bunch|collection|number|lot|couple|scattering|mess|assortment|armful|handful|group|line|piece|bits|trail|pool|wall|suit)s?$/u;
  const found = of ? (counts.test(of[1]) ? search(head) : search(of[1]) ?? search(head)) : search(head);
  return found ?? search(whole) ?? 'prop';
}
