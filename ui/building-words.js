// The words a position in the World State uses for rooms, furniture and where
// people stand to each other, in the languages stories are most often written
// in, put into the English words that building-people.js reads. A language that
// is not here only means that people stand in the middle of the room. Pure.
const L = '(?<![\\p{L}])', R = '(?![\\p{L}])';
// Latin and Cyrillic words stand alone; after "|" in the third column come
// scripts without spaces between words.
const WORDS = [
  ['dining room', 'esszimmer|speisesaal|salle à manger|comedor|sala da pranzo|sala de jantar|eetkamer|jadaln\\p{L}*|yemek odas\\p{L}*|столов(?:ой|ая|ую)', '餐厅|餐廳|食堂|식당'],
  ['bathroom', 'badezimmer|salle de bains?|cuarto de baño|baño|bagno|banheiro|badkamer|łazien\\p{L}*|banyo\\p{L}*|ванн(?:ой|ая|ую)(?: комнат\\p{L}*)?', '浴室|卫生间|洗手间|風呂場|욕실|화장실'],
  ['bedroom', 'schlafzimmer|chambre|dormitorio|camera da letto|slaapkamer|sypialn\\p{L}*|yatak odas\\p{L}*|спальн\\p{L}*', '卧室|臥室|寝室|침실'],
  ['living room', 'wohnzimmer|sala de estar|soggiorno|salotto|woonkamer|salonie|salonda|гостин(?:ой|ая|ую)', '客厅|客廳|居間|リビング|거실'],
  ['library', 'bibliothek|bibliothèque|biblioteca|bibliotheek|bibliote[ck]\\p{L}*|kütüphane\\p{L}*|библиотек\\p{L}*', '图书馆|圖書館|图书室|図書館|図書室|書庫|도서관'],
  ['kitchen', 'küche|cuisine|cocina|cucina|cozinha|keuken|kuchni\\p{L}*|mutfa\\p{L}*|кухн\\p{L}*', '厨房|廚房|台所|キッチン|주방|부엌'],
  ['hallway', 'flur|korridor|couloir|pasillo|corridoio|corredor|korytarz\\p{L}*|koridor\\p{L}*|коридор\\p{L}*', '走廊|廊下|복도'],
  ['cellar', '(?<=(?:im|in den|zum) )keller|sous-sol|sótano|porão|kelder|piwnic\\p{L}*|bodrum\\p{L}*|подвал\\p{L}*|погреб\\p{L}*', '地下室|지하실'],
  ['outside', 'draußen|draussen|dehors|afuera|fuera|fuori|lá fora|buiten|na zewnątrz|dışarıda|снаружи|на улице', '外面|屋外|外で|外に|밖에서?'],
  ['garden', 'garten|jardin|jardín|giardino|jardim|ogr[óo]d\\p{L}*|bahçe\\p{L}*|саду?', '花园|花園|庭|정원'],
  ['street', 'straße|strasse|rue|calle|strada|straat|ulic\\p{L}*|sokakta|улиц\\p{L}*', '街上|大街|通り|거리'],
  ['balcony', 'balkon\\p{L}*|balcon|balcón|balcone|varanda|балкон\\p{L}*', '阳台|陽台|ベランダ|バルコニー|발코니'],
  ['stairs', 'treppe|escaliers?|escaleras?|escadas?|schod(?:y|ach|ami)|merdiven\\p{L}*|лестниц\\p{L}*', '楼梯|樓梯|階段|계단'],
  ['window', 'fenster|fenêtre|ventana|finestra|janela|okn(?:o|a|ie|em)|pencere\\p{L}*|окн\\p{L}*', '窗户|窗戶|窗边|窗邊|窗前|窗|窓|창문|창가'],
  ['doorway', 'türrahmen|türschwelle|umbral|soglia|próg|порог\\p{L}*'],
  ['door', 'tür|porte|puerta|porta|deur|drzwi\\p{L}*|kapı\\p{L}*|двер\\p{L}*', '门口|門口|门边|门前|大门|ドア|扉|문 앞|문가'],
  ['desk', 'schreibtisch|escritorio|scrivania|escrivaninha|biurk\\p{L}*|письменн\\p{L}* стол\\p{L}*', '书桌|書桌|机|책상'],
  ['armchair', 'sessel|fauteuil|sillón|poltrona|fotel\\p{L}*|кресл\\p{L}*', '扶手椅|肘掛け椅子|안락의자'],
  ['sofa', 'canapé|sofá|divano|kanap\\p{L}*|диван\\p{L}*', '沙发|沙發|ソファー?|소파'],
  ['chair', 'stuhl|(?<=(?:la|une|sa) )chaise|silla|sedia|cadeira|stoel|krze[sś]\\p{L}*|sandalye\\p{L}*|стул\\p{L}*', '椅子|의자'],
  ['bed', 'bett|(?<=(?:le|du|au|son|leur|un) )lit|cama|letto|łóżk\\p{L}*|yatakta|yatağ\\p{L}*|кроват\\p{L}*|постел\\p{L}*', '床上|床边|床邊|ベッド|침대'],
  ['table', 'tisch|mesa|tavolo|tafel|stół|stołu|stołem|stole|masa(?:da|nın|ya)?|стол(?:а|у|ом|е)?', '桌子|桌边|桌旁|餐桌|桌|テーブル|식탁|테이블'],
  ['fireplace', 'kamin|cheminée|chimenea|caminetto|lareira|kominka|kominku|kominkiem|şömine\\p{L}*|камин\\p{L}*', '壁炉|壁爐|暖炉|벽난로'],
  ['corner', 'ecke|(?<=(?:le|un|au|dans) )coin|rincón|esquina|angolo|kącie|rogu|köşe\\p{L}*|угл[ау]', '角落|隅|구석'],
  ['wall', '(?<=(?:der|die|einer) )wand|mur|pared|muro|parete|parede|muur|ścian\\p{L}*|duvar\\p{L}*|стен\\p{L}*', '墙边|墙|牆|壁|벽'],
  ['sitting', 'sitzt|sitzend|assise?|sentad[oa]|sedut[oa]|siedz\\p{L}*|oturu\\p{L}*|сид\\p{L}*', '坐|座|앉'],
  ['lying', 'liegt|liegend|allongée?|couchée?|tumbad[oa]|acostad[oa]|sdraiat[oa]|deitad[oa]|leż\\p{L}*|yatıyor|леж\\p{L}*', '躺|横たわ|寝て|누워'],
  ['opposite', 'gegenüber(?: von)?|en face d[eu]|enfrente de|di fronte a|tegenover|naprzeciw\\p{L}*|karşısında|напротив', '对面|對面|向かい|맞은편'],
  ['beside', 'neben|à côté d[eu]|al lado de|junto a|accanto a|ao lado d[eoa]|naast|obok|yanında|рядом со?|возле|около', '旁边|旁邊|身边|身邊|隣|そば|옆'],
  ['behind', 'hinter|derrière|detrás de|dietro|atrás d[eoa]|achter|arkasında|позади', '后面|後面|身后|身後|後ろ|뒤에'],
  ['in front of', 'devant|delante de|davanti a|em frente d[eoa]|przed|önünde|перед', '前面|面前|の前|앞에'],
];
const ROOMS = 11; // the first of them are places a person is in
// "in the" before a place: a small word of the language, or the ending of the place.
const IN = '(?:in|im|en|em|dans|nella|nel|nello|no|na|w|we|в|во|на|op|à|au)(?: (?:der|dem|den|la|le|el|il|lo|de|het|una?|une|seiner|ihrer|su|sa|son))? $';
const before = new RegExp(L + IN, 'iu'), LOCATIVE = /(?:[td][ae])$/iu;
const SMALL = /(?<!\p{L})(?:(?:de|du|des|dell[ao]|del|do|da|von|vom|van|der|den|dem|die|la|le|el|il|het)\s)+(?=(?:of|in) the (?:dining|bath|bed|living|library|kitchen|hallway|cellar|garden|street|balcony|stairs))/giu;
const list = WORDS.map(([word, spaced, joined = ''], index) => ({
  word, place: index < ROOMS,
  test: new RegExp([`${L}(?:${spaced})${R}`, joined && `(在?)(?:${joined})(に(?!向)|で|の中|内|里|裡|에서?)?`].filter(Boolean).join('|'), 'giu'),
}));
const JOINED = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u;
export function inEnglish(text) {
  let result = text;
  // German joins a room and its door or furniture into one word.
  result = result.replace(/(?<!\p{L})(küche|keller|garten|schlafzimmer|wohnzimmer)n?(tür|tisch|fenster|boden)(?!\p{L})/giu, (_, room, thing) => `${{ küche: 'kitchen', keller: 'cellar', garten: 'garden', schlafzimmer: 'bedroom', wohnzimmer: 'living room' }[room.toLowerCase()]} ${{ tür: 'door', tisch: 'table', fenster: 'window', boden: 'floor' }[thing.toLowerCase()]}`);
  for (const { word, place, test } of list) result = result.replace(test, (match, ...parts) => {
    const at = parts.find(item => typeof item === 'number'), joined = JOINED.test(match);
    const inside = place && (joined ? parts[0] || parts[1] : before.test(result.slice(0, at)) && !/[ю\u0431-\u0434\u0436\u0437\u043a-\u043d\u043f-\u0442]$/iu.test(match) || LOCATIVE.test(match) && /^(?:mutfa|koridor|bodrum|banyo|bahçe|sokak|salon|kütüphane|yemek|yatak)/iu.test(match));
    if (inside) return ` in the ${word} `;
    // A room that is only named ("from the kitchen"), unless it opens the position ("Kitchen, by the stove").
    const rest = result.slice(at + match.length);
    return place && word !== 'outside' && (at > 0 || joined && /^\p{L}/u.test(rest)) ? ` of the ${word} ` : joined ? ` ${word} ` : word;
  });
  return result.replace(/\s+/gu, ' ').replace(SMALL, '').trim();
}
