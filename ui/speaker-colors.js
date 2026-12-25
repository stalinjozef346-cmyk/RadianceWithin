// Who a color belongs to, which speakers a reply is told about, and which colors are
// still free. Shared by story replies (native-dialogue.js), the Dialogue Colors page, and
// everything that shows somebody in their color (live-panels.js, building-layout.js).
import { compareNames, nameParts } from './family-names.js';
import { systemOn } from './systems.js';

export const SPEAKER_LIMITS = Object.freeze({ prompt: 24, name: 100, free: 4 });
export const isHex = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const squash = value => String(value ?? '').replace(/\s+/g, ' ').trim();
export const foldSpeaker = name => squash(name).toLowerCase().replace(/^the\s+/, '');
// What somebody is, not who: "Bandit" and "Bandit Leader" are two people.
const ROLES = new Set(`man men woman women boy girl child children kid person people stranger traveler traveller passerby figure voice crowd someone somebody everyone male female lad youth beggar
guard guards guardsman watchman sentry soldier soldiers warrior fighter knight squire archer mage wizard witch sorcerer cleric healer nurse medic assassin thief thug thugs robber bandit bandits pirate raider brute mercenary hunter adventurer rogue ranger cultist acolyte monk nun
leader boss chief captain commander general king queen prince princess lord lady master mistress elder noble nobleman noblewoman officer official clerk agent detective policeman cop driver pilot
merchant trader shopkeeper vendor seller peddler innkeeper barkeep bartender barmaid tavernkeeper waiter waitress cook chef baker butcher smith blacksmith farmer fisherman miner carpenter servant maid butler steward messenger courier coachman stablehand gardener customer patron host hostess receptionist secretary student teacher professor doctor scholar librarian apprentice assistant villager townsman peasant slave prisoner
goblin orc ogre troll elf dwarf demon devil angel spirit ghost skeleton zombie vampire dragon golem slime beast monster creature wolf dog cat bird robot android machine system narrator computer clone twin sister brother mother father son daughter wife husband
mężczyzna kobieta chłopiec dziewczyna dziecko strażnik żołnierz kupiec bandyta karczmarz kowal wieśniak nieznajomy głos rycerz służąca kapitan przywódca`.split(/\s+/).map(word => nameParts(word).core[0]));
// The same words in the other languages a story can be written in: "Wache Hans" is not the
// guard called "Wache". Words that are first or family names as well (Rey, Kovács, Adam) are left out.
const FOREIGN_ROLES = new Set(`mann frau junge mädchen kind fremder fremde stimme menge wache wächter wachmann soldat ritter räuber dieb händler kaufmann wirt wirtin gastwirt schmied diener dienerin magd dienstmädchen knecht bote botin hauptmann kapitän anführer priester priesterin heiler heilerin arzt ärztin alte greis könig königin prinz prinzessin erzähler
homme femme garçon fille enfant étranger étrangère voix foule garde gardien soldat chevalier bandit voleur marchand marchande aubergiste tavernier forgeron serviteur servante domestique capitaine chef prêtre prêtresse guérisseur guérisseuse médecin vieillard vieille roi reine narrateur
hombre mujer niño niña chico chica muchacho muchacha extraño extraña desconocido desconocida multitud guardia soldado caballero bandido ladrón ladrona mercader comerciante posadero posadera tabernero herrero criado criada sirviente sirvienta capitán sacerdote sacerdotisa curandero curandera médico médica anciano anciana princesa narrador narradora
uomo donna ragazzo ragazza bambino bambina straniero straniera sconosciuto sconosciuta folla soldato cavaliere ladro mercante oste ostessa locandiere fabbro servo serva cameriera cameriere capitano capo prete guaritore guaritrice medico vecchio vecchia principe principessa narratore
homem mulher menino menina rapaz moça garoto garota estranho estranha guarda soldado cavaleiro ladrão mercador comerciante taverneiro estalajadeiro ferreiro criada empregada capitão líder curandeira velho velha rainha
vrouw jongen meisje vreemdeling stem menigte wachter bewaker soldaat ridder rover dief koopman handelaar herbergier waard smid bediende dienaar meid kapitein hoofdman priesteres genezer oude koning koningin prinses verteller
kvinna kvinde kvinne pojke flicka barn dreng pige gutt jente främling fremmed röst stemme vakt vagt soldat riddare ridder rövare røver tjuv tyv handlare köpman købmand kjøpmann värd krovært smed tjänare tjener piga tjenestepige kapten kaptajn kaptein präst prest läkare læge lege gammal gammel gamle drottning dronning dronningen berättare fortæller forteller
mies nainen poika tyttö lapsi muukalainen ääni vartija sotilas ritari rosvo varas kauppias seppä palvelija kapteeni päällikkö pappi parantaja lääkäri vanha kuningas kuningatar kertoja
férfi nő fiú lány gyerek idegen hang őr katona lovag rabló tolvaj kereskedő fogadós szolga szolgáló orvos gyógyító öreg király királynő
άντρας γυναίκα αγόρι κορίτσι παιδί ξένος ξένη φωνή φρουρός στρατιώτης ιππότης ληστής κλέφτης έμπορος πανδοχέας σιδεράς υπηρέτης υπηρέτρια καπετάνιος ιερέας γιατρός γέρος γριά βασιλιάς βασίλισσα αφηγητής
muž žena chlapec dívka dítě cizinec hlas strážný stráž voják rytíř lupič zloděj obchodník kupec hostinský hostinská kovář sluha služka kapitán velitel kněz léčitel lékař stařec stařena král královna princezna vypravěč
żebrak kupcowa strażniczka karczmarka służący pokojówka dowódca kapłan kapłanka uzdrowiciel uzdrowicielka lekarz lekarka medyk starzec staruszka staruszek stary stara król królowa książę księżniczka złodziej zbój posłaniec narrator głosy tłum chłop chłopka młodzieniec dziewczynka nieznajoma obcy gość
мужчина женщина мальчик девочка девушка парень ребёнок ребенок незнакомец незнакомка голос толпа стражник стражница стража охранник страж солдат воин рыцарь разбойник бандит вор купец торговец торговка трактирщик трактирщица кузнец слуга служанка горничная капитан командир священник жрец жрица лекарь врач целитель целительница старик старуха старушка король королева принц принцесса рассказчик
чоловік жінка хлопчик хлопець дівчинка дівчина дитина незнайомець незнайомка натовп вартовий охоронець солдат лицар розбійник злодій купець торговець корчмар шинкар слуга служниця капітан священник лікар цілитель старий стара дід королева принцеса оповідач
kadın çocuk kız yabancı ses kalabalık bekçi muhafız nöbetçi asker şövalye haydut hırsız tüccar hancı demirci hizmetçi kaptan rahip şifacı yaşlı ihtiyar kral kraliçe anlatıcı
bărbat femeie băiat fată copil străin străină voce mulțime gardian paznic soldat cavaler bandit hoț negustor hangiu fierar servitor servitoare căpitan preot vindecător bătrân bătrână rege regină
pria wanita perempuan orang asing suara penjaga pengawal prajurit ksatria perampok pencuri pedagang pelayan kapten pendeta tabib kakek nenek
lính canh thương nhân
رجل امرأة ولد بنت فتاة طفل غريب صوت حارس جندي لص تاجر حداد خادم خادمة قائد كاهن طبيب عجوز ملكة الرجل المرأة الفتاة الحارس الجندي الفارس اللص التاجر الحداد الخادم الخادمة القائد الطبيب العجوز الملك
איש אישה ילד ילדה נער נערה זר זרה קול שומר חייל גנב סוחר נפח משרת משרתת מפקד כומר רופא זקן זקנה מלך מלכה השומר החייל הסוחר
आदमी औरत लड़का लड़की बच्चा अजनबी आवाज़ पहरेदार सैनिक डाकू चोर व्यापारी लोहार नौकर नौकरानी कप्तान पुजारी वैद्य बूढ़ा बूढ़ी
男 女 男性 女性 少年 少女 子供 老人 老婆 声 兵士 衛兵 番兵 門番 騎士 山賊 盗賊 商人 店主 宿屋 鍛冶屋 召使い メイド 侍女 隊長 船長 司祭 神官 医者 女王 王子 王女 ナレーター
男人 女人 男孩 女孩 孩子 陌生人 声音 守卫 衛兵 守衛 士兵 骑士 山贼 强盗 小偷 老板 老板娘 掌柜 铁匠 仆人 女仆 队长 船长 牧师 医生 老头 国王 旁白
남자 여자 소년 소녀 아이 노인 목소리 경비병 문지기 병사 기사 산적 도적 도둑 상인 주인 대장장이 하인 하녀 대장 선장 사제 의사 여왕 왕자 공주
ผู้ชาย ผู้หญิง เด็ก ทหาร ทหารยาม ยาม อัศวิน โจร พ่อค้า แม่ค้า ช่างตีเหล็ก คนรับใช้ หัวหน้า นักบวช หมอ คนแปลกหน้า`.split(/\s+/).map(word => nameParts(word).core[0]));
// Two people in one name. The short words count in small letters only: "Robert E Lee" is one.
const JOINED = /\s(?:and|oraz|und|et)\s|[&/+,、，・]/iu, JOINED_SMALL = /\s(?:i|y|e|a|en|og|och|ja|es|és|ve|și|şi|dan|và|и|й|і|та|και|κι|और|และ)\s|\sو(?:\s|(?!ليد|ائل|سام|سيم|فاء|رد|جدي|هيب|هبة|عد)\p{L}{2})|\sו(?!יקטור|ינר|ייס|יס|ולף)\p{L}{2}/u;
const together = name => JOINED.test(name) || JOINED_SMALL.test(name);
const unnamed = name => /^(?:the|an?|some|one|another)\s/i.test(name) || !/\p{Lu}|\p{Lo}/u.test(name);
export function sameSpeaker(a, b) {
  if (foldSpeaker(a) === foldSpeaker(b)) return true;
  if (together(squash(a)) || together(squash(b))) return false;
  const { how, weak, marked } = compareNames(a, b);
  if (!how || weak || marked || unnamed(squash(a)) || unnamed(squash(b))) return false;
  // "Julius" is Julius Juukulius, but "Stark" may be any Stark, and a guard any guard.
  const [short, long] = [a, b].map(name => nameParts(name).core).sort((x, y) => x.length - y.length);
  if (how === 'same') return !short.every(word => ROLES.has(word));
  return !short.some(word => ROLES.has(word)) && !short.every(word => FOREIGN_ROLES.has(word)) && !long.some(word => !short.includes(word) && ROLES.has(word)) && !(short.length === 1 && long.at(-1) === short[0]);
}
// The one entry a name means: the same words first, else the only one it fits. "Natsuki"
// fits two Natsukis, so it is neither.
export function findSpeaker(name, rows) {
  const said = foldSpeaker(name);
  if (!said) return null;
  const exact = rows.find(row => foldSpeaker(row.name) === said);
  if (exact) return exact;
  const close = rows.filter(row => sameSpeaker(name, row.name));
  return close.length === 1 ? close[0] : null;
}

// The palette as the story should use it: your choices first, then the story's
// own for everyone you have not given a color.
const nameOf = row => squash(row.name).slice(0, SPEAKER_LIMITS.name);
export function paletteRows(values, story = []) {
  const picks = Array.isArray(story) ? story : [];
  const chosen = (Array.isArray(values?.['dialogueColors.assignments']) ? values['dialogueColors.assignments'] : [])
    .filter(row => row && typeof row === 'object' && nameOf(row) && isHex(row.color))
    .map(row => ({ name: nameOf(row), color: row.color.toUpperCase(), avoid: squash(row.avoid).slice(0, 120), story: false }))
    // A color you chose for "The scarred merchant" is his under his name too.
    .map(row => { const now = picks.find(item => item?.was?.some(name => foldSpeaker(name) === foldSpeaker(row.name))); return now ? { ...row, name: nameOf(now) } : row; });
  const picked = picks.filter(row => row && nameOf(row) && isHex(row.color) && !findSpeaker(row.name, chosen))
    .map(row => ({ name: nameOf(row), color: row.color.toUpperCase(), avoid: '', story: true, index: row.index, last: row.last ?? row.index }));
  return [...chosen, ...picked];
}
// Everyone's dialogue color, by any name they go by: name => '#RRGGBB', or '' for somebody
// without one, for a name that fits several speakers, and for all while Dialogue Colors is off.
export function speakerColors(values, story = []) {
  if (!systemOn(values, 'colors')) return () => '';
  const rows = paletteRows(values, story), known = new Map();
  const renamed = (Array.isArray(story) ? story : []).filter(item => item && Array.isArray(item.was));
  const find = name => {
    const said = foldSpeaker(name), exact = rows.find(row => foldSpeaker(row.name) === said);
    if (!said || exact) return exact?.color ?? '';
    // What somebody was called before their name was known, unless two were called that.
    const now = renamed.filter(item => item.was.some(old => foldSpeaker(old) === said));
    if (now.length) return now.length === 1 ? findSpeaker(now[0].name, rows)?.color ?? '' : '';
    return findSpeaker(name, rows)?.color ?? '';
  };
  return name => { if (!known.has(name)) known.set(name, find(name)); return known.get(name); };
}

const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
// How different two colors look (a weighted distance, 0 to about 765).
export function colorDistance(a, b) {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b), mean = (r1 + r2) / 2;
  return Math.sqrt((2 + mean / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - mean) / 256) * (b1 - b2) ** 2);
}
const luminance = hex => { const [r, g, b] = rgb(hex).map(part => (part /= 255) <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export function contrast(a, b) { const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); }
// A color as text on a dark card: as it is where it reads well there, else moved toward white
// only until it does.
export const CARD_GROUND = '#0C1A26';
export function readableOn(hex, ground = CARD_GROUND, least = 5) {
  const from = rgb(hex);
  for (let step = 0; ; step++) {
    const color = `#${from.map(part => Math.round(part + (255 - part) * step / 50).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
    if (step === 50 || contrast(color, ground) >= least) return color;
  }
}
function hsl(h, s, l) {
  const a = s * Math.min(l, 1 - l), part = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${part(0)}${part(8)}${part(4)}`.toUpperCase();
}
const shades = light => (light ? [[.62, .34], [.45, .42]] : [[.78, .74], [.55, .66]]).flatMap(([s, l]) => Array.from({ length: 24 }, (_, n) => hsl(n * 15, s, l)));
const DARK = shades(false), LIGHT = shades(true);
// A few colors far from every one in use, easy to read on the page they stand on.
export function freeColors(used, { light = false, count = SPEAKER_LIMITS.free } = {}) {
  const near = used.filter(isHex), picked = [];
  if (!near.length) return [];
  const pool = light ? LIGHT : DARK;
  while (picked.length < count) {
    let best = null, most = -1;
    for (const color of pool) {
      const gap = Math.min(...[...near, ...picked].map(other => colorDistance(color, other)));
      if (gap > most) { most = gap; best = color; }
    }
    if (!best || most < 40) break;
    picked.push(best);
  }
  return picked;
}
// The words that tell one speaker, to see whether a text names them.
export const tellingWords = name => nameParts(name).core.filter(word => word.length > 2 || /[^\x00-\x7f]/.test(word));
