// Ages and words for children in the languages a story can be written in (story-language.js),
// so that somebody under 18 is known as such in any of them (relations-tracking.js). English
// itself is read there. An age counts for the person it stands with: "Mutter einer 5-Jährigen",
// "seit 14 Jahren Wirt" and "14 lat starszy" say nothing about how old they are.
const DIGITS = [0x0660, 0x06f0, 0x0966, 0x0e50];
// Full-width, Arabic, Hindi and Thai digits and marks as plain ones.
export const plainText = text => String(text ?? '').normalize('NFKC').replace(/[٠-٩۰-۹०-९๐-๙]/g, digit => String(digit.charCodeAt(0) - DIGITS.findLast(zero => digit.charCodeAt(0) >= zero)))
  .replace(/[、،]/g, ',').replace(/؛/g, ';').replace(/[。।]/g, '.').replace(/\s+/g, ' ').trim();
const START = '(?<![\\p{L}\\p{M}\\p{N}])', END = '(?![\\p{L}\\p{M}\\p{N}])';
const some = lists => lists.join('|').normalize('NFKC').replace(/\s*\n\s*/g, '');
const words = (...lists) => new RegExp(`${START}(?:${some(lists)})${END}`, 'iu');
// Japanese, Chinese and Thai do not part their words.
const inside = (...lists) => new RegExp(some(lists), 'iu');

// Ten to seventeen in words. Together with a word for years all of them are under 18.
const TEENS = String.raw`deset|(?:jede|dva|t[řr]i|[čc]tr|pat|[šs]est|sedm)n[áa]cti?|ti|elleve|elva|tolv|tret?ten|tretton|fjorten|fjorton|femten|femton|seksten|sexton|sytten|sjutton|
zehn|elf|zwölf|(?:drei|vier|fünf|sech|sieb)zehn|tien|twaalf|(?:der|veer|vijf|zes|zeven)tien|δ[εέ]κα|[εέ]ντεκα|δ[ωώ]δεκα|δεκα(?:τρ[ίι]α|τρι[ώω]ν|τ[έε]σσερα|τεσσ[άα]ρων|π[έε]ντε|[έε]ξι|εξι|επτ[άα]|εφτ[άα])|
diez|once|doce|trece|catorce|quince|diecis[ée]is|diecisiete|kymmen(?:en)?|(?:yksi|kaksi|kolme|neljä|viisi|kuusi|seitsemän)toista|dix(?:-sept)?|onze|douze|treize|quatorze|quinze|seize|
tíz|tizen(?:egy|két|kettő|három|négy|öt|hat|hét)|sepuluh|sebelas|(?:dua|tiga|empat|lima|enam|tujuh) belas|dieci|undici|dodici|tredici|quattordici|quindici|sedici|diciassette|
dziesięć|dziesięcio|(?:jede|dwa|dwu|trzy|czter|pięt|szes|siedem)na(?:ście|stu|sto)|dez|doze|treze|catorze|dez[ea]sseis|dez[ea]ssete|zece|(?:un|doi|două|trei|pai|cinci|[șş]ai|[șş]apte)sprezece|
десяти?|(?:один|две|три|четыр|пят|шест|сем)надцат[ьи]|(?:оди|два|три|чотир|п['’ʼ]?ят|шіст|сім)надцят[ьи]|десять|mười(?: (?:một|hai|ba|bốn|tư|lăm|sáu|bảy))?|
(?:(?:إحدى|احدى|أحد|اثنت?[اي]|اثنا|ثلاثة?|أربعة?|خمسة?|ستة?|سبعة?|ثلاث|أربع|خمس|ست|سبع) )?(?:عشرة?|عشر)|(?:(?:אחת|שתים|שתיים|שלוש|ארבע|חמש|שש|שבע)[ ־-])?(?:עשרה?|עשר)|
दस|ग्यारह|बारह|तेरह|चौदह|पंद्रह|पन्द्रह|सोलह|सत्रह|열(?:한|두|세|네|다섯|여섯|일곱)?`;
const TURKISH = '|on(?: ?(?:bir|iki|üç|dört|beş|altı|yedi))?';
// "soixante-dix ans", "сто десять лет": part of a bigger number.
const BIGGER = words('soixante|vingts?|cent|mil(?:le|la)?|ciento?|cento|hundert|tausend|honderd|duizend|hundra|tusen|hundrede?|tusind|sata|tuhat|sto|tysiąc|tisíc|sutăc?|mie|сто|тисяча|тысяча|száz|ezer|yüz|bin|εκατ[όο]ν?|χίλια|مئة|مائة|ألف|מאה|אלף|सौ|हज़ार|ratus|seratus|ribu|seribu|trăm|nghìn|백|천');
// Words that only ever stand with an age.
const AGED = String.raw`Jahre? alt|jährige?[rsnm]?|let(?:ý|á|é|ého|ou|ém|ým)|år gammel|år gammal|år gamal|årig[aet]?|åring(?:en)?|χρον(?:[ώω]ν|η|ος|ο|ης|ου)|χρ|ετ[ώω]ν|a[ñn]er[oa]|vuotia(?:s|an|sta)|v(?=\.?$)|
évese?|esztendős|enni?e|jarige?|jaar oud|letni(?:a|e|ej|ego|emu|ą|m)?|lat(?:ek|ka|ki|kiem|ką)|roku życia|летн(?:ий|яя|ее|его|ей|юю|им|ему)|летк?а|річн(?:ий|а|е|ого|ої|у|им|ій|ою)|рочків|годиків|
yaş(?:ında|larında|ındaki|lı|)|tuổi|वर्षीय|(?:साल|वर्ष|बरस) (?:का|की|के)|살|세`;
// Words for years, which may also say for how long.
const YEARS = String.raw`J(?=\.?$)|let|roky|roků|år|Jahren?|a[ñn](?:os|itos)|vuotta|ans?|évi?|tahun|thn|anni|jaar|lat|lata|latach|anos|aninhos|ani|anișori|лет|год(?:а|ов)?|років|роки|р|χρ[όο]νια|سن(?:ة|وات|ين)|عام(?:ا|اً|ًا)?|أعوام|שנים|שנה|שנות|साल|वर्ष|बरस`;
const NUMBER = String.raw`(?:(?<low>\d{1,2}) ?[-–—~] ?)?(?<number>\d{1,3}(?:[ .,]\d{3})+(?!\d)|\d{1,5})`, NOT_IN = String.raw`(?<!\d)(?<!\d[.,:])`;
const PARTICLE = '(?:의|인|짜리|이며|이고|이다|이|된|입니다)?';
const FIXED = [
  new RegExp(`${NOT_IN}${NUMBER}[ -]*(?<unit>${some([AGED])})${PARTICLE}${END}`, 'giu'), new RegExp(`${NOT_IN}${NUMBER} ?(?<unit>周?[歳岁歲]|才|ขวบ)`, 'gu'),
  // "Alter: 14", "عمرها 14", "בת 14", "อายุ 14".
  new RegExp(`${START}(?:${some(['alter[s]?|wiek[u]?|edad|âge|age|età|idade|leeftijd|ålder|alder|ikä|věk|возраст[е]?|вік|віці|yaşı?|vârst[aă]|(?:élet)?kora?|ηλικ[ίι]ας?|je (?:jí|mu)|ей|ему|їй|йому|lat|лет|ال(?:عمر|سن)|ب?عمر(?:ها|ه)?|גילה?|כ?ב[ןת]|उम्र|आयु|usia|umur|berusia|berumur|tuổi|lên|나이|만'])}) ?:? ?(?:(?:of|is|just|only|ist|erst|jest|to|około|okolo|ok|etwa|ca|circa|cirka|environ|de|di|unos|ongeveer|noin|asi|около|примерно|приблизно|yaklaşık|aproximativ|cam|körülbelül|περίπου|حوالي|लगभग|sekitar|khoảng|약)\\.? )?${NUMBER}(?!\\d|[.,]\\d| ?%)`, 'giu'),
  new RegExp(`${START}(?:wiek[u]?|edad|âge|età|idade|alter|leeftijd|ålder|alder|возраст|вік|ב[ןת]) ?:? ?(?<number>${some([TEENS])})${END}`, 'giu'),
  new RegExp(`(?:年[齢龄齡]|อายุ|今年) ?:? ?\\D?${NUMBER}(?!\\d)`, 'gu'),
];
const PLAIN = [new RegExp(`${NOT_IN}${NUMBER}[ -]*(?<unit>${some([YEARS])})${END}`, 'giu'), new RegExp(`${NOT_IN}${NUMBER} ?(?<unit>ปี)`, 'gu')];
const TEEN = [new RegExp(`${START}(?<number>${some([TEENS + TURKISH])})[ -]?(?<unit>${some([AGED])})${PARTICLE}${END}`, 'giu'), new RegExp(`${START}(?<number>${some([TEENS])})[ -]?(?!an${END})(?<unit>${some([YEARS])})${END}`, 'giu'),
  /(?<![一二三四五六七八九十百千万])(?<number>十[一二三四五六七]?|[一二三四五六七八九]) ?(?<unit>[歳岁歲])/gu, new RegExp('(?<!ยี่|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า)(?<number>สิบ(?:เอ็ด|สอง|สาม|สี่|ห้า|หก|เจ็ด)?) ?(?<unit>ปี|ขวบ)'.normalize('NFKC'), 'gu')];
// One word that says it all: "quattordicenne", "δεκατετράχρονη", "quinceañera".
const TEEN_WORD = words('(?:undic|dodic|tredic|quattordic|quindic|sedic|diciassett)enn[ei]|(?:εντεκ|δωδεκ|δεκατρι|δεκατετρ|δεκαπεντ|δεκαεξ|δεκαεπτ|δεκαεφτ)άχρον(?:η|ος|ο)|quincea[ñn]er[oa]');

// "seit", "od", "منذ" before the number, "ago", "older than", "of experience" after it: a time, not an age.
const SINCE = new RegExp(`${START}(?:${some([`seit|über|vor|nach|für|während|depuis|pendant|durant|après|il y a|desde(?: hace)?|hace|durante|tras|da|per|dopo|fa|há|faz|por|após|a los|aos|od(?: ponad)?|przez|przed|po|już(?: od)?|ponad|již|už|přes|před|na|
sinds|al|gedurende|voor|i(?: över| over)?|sedan|under|efter|siden|gennem|gjennom|etter|jo|de peste|timp de|acum|peste|уже|более|через|после|спустя|за|на|вже|понад|після|протягом|по|в|у|від|от|с|έδώ και|εδώ και|για|πριν(?: από)?|επί|
منذ|قبل|بعد|لمدة|خلال|כבר|לפני|אחרי|במשך|מזה|पिछले|selama|sejak|sudah|setelah|suốt|trong|hơn|kém|από|más de|mais de|più di|plus de|meer dan|mer än|mer end|mer enn|mehr als|yli|több mint|več než|více než|больше|більше`])})(?: \\p{L}+[.])? ?$|(?:มา|นาน|เวลา|กว่า|หลัง|约?大|小|比.*)\\s?$`.normalize('NFKC'), 'iu');
const LENGTH = new RegExp(`^ ?[-–]? ?(?:(?:${some([`lang|her|später|zuvor|davor|älter|jünger|größer|im|als|(?:der |an )?(?:Berufs)?erfahrung|Dienst(?:zeit)?|verheiratet|zusammen|befreundet|de plus|plus|aînée?|d'expérience|de service|de métier|de mariage|de carrière|(?:de )?más|mayor|menor|de experiencia|de servicio|de oficio|de matrimonio|atrás|
di (?:più|esperienza|servizio|mestiere|matrimonio)|più|fa|de (?:experiência|serviço|ofício|casamento)|mais|a (?:mais|menos)|(?:temu|później|wcześniej|starsz[yaei]|młodsz[yaei]|doświadczenia|służby|stażu|praktyki|małżeństwa)|(?:starší|mladší|zkušeností|praxe|služby|manželství)|
geleden|lang|ouder|jonger|ervaring|dienst|getrouwd|sedan|äldre|yngre|erfarenhet|tjänst|siden|ældre|eldre|erfaring|tjeneste|sitten|vanhempi|nuorempi|kokemus(?:ta)?|назад|тому|спустя|старш(?:е|ий|ая|а)|младш(?:е|ий|ая)|молодш(?:ий|а)|опыта|стажа|службы|брака|досвіду|служби|
büyük|küçük|önce|sonra|tecrübe(?:li)?|deneyim(?:li)?|mai (?:mare|mic|mică|tânăr|tânără)|în urmă|de (?:experiență|serviciu|căsnicie)|óta|évvel|idősebb|fiatalabb|tapasztalat(?:tal)?|μεγαλύτερ(?:ος|η)|μικρότερ(?:ος|η)|εμπειρίας?|υπηρεσίας?|πριν|μετά|
من (?:الخبرة|الخدمة)|خبرة|خدمة|مضت|ناسيون|(?:של )?ניסיון|(?:של )?שירות|נישואים|से|पहले|बाद|बड़[ीा]|छोट[ीा]|का अनुभव|lalu|yang lalu|terakhir|lebih|lamanya|pengalaman|trước|sau|kinh nghiệm|많은|위|아래|어린|연상|연하|때|부터|전`])})${END}|ก่อน|ที่แล้ว|แล้ว|ประสบการณ์|年?[上下]|時|时|の時|のとき|の頃|的?时候|的時候|那年|から|起|以前|以[上后後])`.normalize('NFKC'), 'iu');
// Somebody else's: after "of a", "with her" and the like, by the ending of the word, or beside a parent.
const OF_A = words(`(?:einer|eines|einem|einen|ihre[rmsn]|seine[rmsn])|d['’]une?|(?:de|à|avec|pour|a) (?:une?|son|sa|ses|leur|la|sus?|uma?)|(?:de|con|a|para|por) (?:una?|su|sus|la|el)|(?:di|con|per|ad?) (?:una?|un['’]|su[oa]|il|la)|d['’]un['’]?a?|(?:de|com|para) (?:uma?|seu|sua)|dum|duma|(?:cu|pentru|al|a) (?:unei|unui|una?|o|fiul|fiica)|unei|unui|
(?:van|voor|met) (?:een|haar|zijn)|(?:till|åt|med|av|til|for|af|for) (?:en|ett|et|ei|sin|sitt|sit|hennes|hans|sønnen|datteren)|(?:με|για) (?:έναν?|μια|τον|την|το)|ενός|μιας|của|untuk|dengan|dari|milik|של|עם|مع|لـ`);
const OBLIQUE = /^(?:jährige[nm]|leté(?:ho)?|let(?:ou|ém|ým)|χρον(?:ης|ου)|vuotia(?:an|sta)|letni(?:ej|ego|emu|ą|m)|lat(?:ki|kiem|ką)|летн(?:его|ей|юю|им|ему)|річн(?:ого|ої|у|им|ій|ою))$/iu;
const PARENT = String.raw`matka|matkou|otec|mor|mora|moren|moder|far|faren|fader|Mutter|Vater|μητέρα|πατέρας|μάνα|madre|padre|äiti|isä|mère|père|anyja|apja|anya|apa|ibu|ayah|bapak|guru|pengasuh|wali|mamma|papà|moeder|vader|ojciec|mama|tata|mãe|pai|mam[ăa]|mamei|tat[ăa]|tatăl|мать|мама|отец|папа|мати|батько|тато|
annesi|babası|anne|baba|mẹ|má|cha|bố|cô giáo|thầy|giáo viên|bảo mẫu|والد|والدة|أم|أب|معلمة?|مربية|אמא|אם|אבא|אב|מורה|מטפלת|माँ|मां|पिता|शिक्षक|शिक्षिका|어머니|아버지|엄마|아빠|선생(?:님)?|교사|보모|öğretmeni|bakıcısı|doktoru|tanára|orvosa|dadája`;
const PARENTS = words(PARENT), PARENT_NEAR = inside('母|父|親|亲|妈|媽|爸|先生|老师|老師|教師|教师|家长|家長|保護者|医|醫|保姆|奶|แม่|พ่อ|ครู|หมอ|แพทย์|พี่เลี้ยง|ผู้ปกครอง');
// "mother is 16", "matka ma 16 lat": between the two stands only a small word.
const SMALL = words('ist|hat|a|est|es|tiene|ha|tem|é|is|heeft|är|har|er|on|ma|jest|má|je|имеет|має|are|este|είναι|den|die|der|i|og|och|und|et|y|e|и|і|już|tylko|dopiero|только|всего|лише|erst|nur|seulement|solo|ma dopiero|w wieku|в возрасте|у віці');
const parentOf = (before, after) => { const far = before.match(PARENTS), between = far ? before.slice(far.index + far[0].length).replace(new RegExp(SMALL.source, 'giu'), ' ').trim() : ''; return !!between || PARENTS.test(after) || PARENT_NEAR.test(before) || PARENT_NEAR.test(after) || /有个|有個|有一|がいる|がある|を持つ|있는|있음|मां|oğlu var|kızı var/.test(before + after); };

const LOOKS = inside('sieht|aussieht|aussehen|wirkt wie|wygląd|ressembl|semble|l[’\']air|apparence|parece|aparent|aparênc|aparien|sembra|aspetto|выгляд|похож|внешност|вигляда|схож|vypad|lijkt|ziet eruit|uiterlijk|ser ut|ligner|liknar|näyttä|görün|arată|înfățișare|kinéz|tűnik|μοιάζει|φαίνεται|εμφάνιση|يبدو|تبدو|مظهر|נראית?|दिखत|दिखने|terlihat|tampak|berwujud|trông|giống|ดูเหมือน|หน้าตา|見た目|外見|姿|看起来|看起來|看上去|外表|외모|겉모습|보이|보임|\\blook|\\bappear');
const LOOKS_AGE_ENGLISH = /\b(?:looks?|looking|appears?)(?: (?!than|as|at|for|after)[a-z]+){0,3} (?:(\d{1,5})(?![\d%]|[.,]\d)|ten|eleven|twelve|(?:thir|four|fif|six|seven)teen)\b(?! (?:times|feet|foot|inches|percent|people|men|days|years (?:older|younger)))/i;
const LOOKS_AGE = new RegExp(`(?:sieht|wirkt|aussehen|wygląd\\p{L}*|\\p{L}*parai\\p{L}*|air|aparent\\p{L}*|parece\\p{L}*|sembra|dimostra|выгляд\\p{L}*|вигляда\\p{L}*|vypad\\p{L}*|lijkt|ziet eruit|ser ut|ligner|näyttää|arată|kinéz\\p{L}*|μοιάζει|φαίνεται|נראית?|terlihat|tampak|trông|見た目|外見|看起来|看起來|看上去|외모)(?: (?!than|als|que|als)\\p{L}+){0,3}\\D? ?(?:${NUMBER}(?!\\d|[.,]\\d)(?! ?%)|(?<teen>(?!(?:once|elf|ti)${END})(?:${some([TEENS])}))${END})`.normalize('NFKC'), 'giu');

// What a child, a pupil or a teenager is called, as somebody's plain name for what they are.
// Words that also mean a grown young woman (девушка, dziewczyna, chica, ragazza) are left out.
const CHILD = String.raw`dítě|děvče|děvčátko|holčička|holka|kluk|chlapec|chlapeček|žák|žákyně|školák|školačka|puberťák|puberťačka|nezletil[ýá]|mladistv[ýá]|dospívající|středoškol(?:ák|ačka)|
tonåring|tonårig|elev|flicka|småflicka|pojke|skol(?:flicka|pojke|elev|barn|tjej|kille)|gymnasist|gymnasieelev|minderårig|omyndig|småbarn|bebis|pige|dreng|skole(?:pige|dreng|elev|barn|jente|gutt)|mindreårig|umyndig|tenåring|jente|gutt|spedbarn|skoleelev|
Mädchen(?! für alles)|Bub|Kleinkind|Schulkind|Teenager(?:in)?|Jugendliche[r]?|jugendlich|Schüler(?:in)?|Schul(?:mädchen|junge)|Gymnasiast(?:in)?|(?:Grund|Real|Haupt|Mittel|Ober|Berufs)schüler(?:in)?|Säugling|minderjährig(?:e[rs]?)?|
παιδί|παιδάκι|κορίτσι|κοριτσάκι|αγόρι|αγοράκι|έφηβ(?:ος|η)|μαθητής|μαθήτρια|ανήλικ(?:ος|η|ο)|μωρό|νήπιο|
niñ[oa]|niñit[oa]|adolescente|chiquill[oa]|chaval[a]?|escolar|colegiala?|menor de edad|crío|cría|pequeñ[oa] niñ[oa]|estudiante de (?:secundaria|instituto|primaria|preparatoria|bachillerato|la eso|colegio)|liceísta|
lapsi|tyttö|pikkutyttö|poika|pikkupoika|teini|teini-ikäinen|koululainen|koulu(?:tyttö|poika)|oppilas|lukiolainen|alaikäinen|vauva|taapero|enfant|fillette|petite fille|garçonnet|petit garçon|jeune garçon|gamin|gosse|môme|bambin|adolescente?|él[èe]ve|écoli(?:er|ère)|collégien(?:ne)?|lycéen(?:ne)?|mineure|encore mineure?|bébé|
gyerek|gyermek|kis(?:lány|fiú|gyerek)|kisbaba|fiú|kamasz|tini|tinédzser|diák(?:lány|fiú)?|iskolás|(?:általános |közép)iskolás|tanuló|gimnazista|kiskorú|bakfis|serdülő|csecsemő|
bocah|remaja|siswa|siswi|murid|pelajar|balita|bayi|anak kecil|anak-anak|anak sekolah|(?:anak|pelajar|murid) (?:SD|SMP|SMA|SMK)|gadis (?:kecil|remaja|cilik|belia)|di bawah umur|ABG|
bambin[oa]|bimba|ragazzin[oa]|fanciull[oa]|minorenne|scolar[oa]|alunn[oa]|liceale|neonat[oa]|student(?:e|essa) (?:liceale|del liceo|delle (?:superiori|medie|elementari))|
meisje|jongen|jongetje|tiener|puber|scholier[e]?|schol[iy]ere|leerlinge?|school(?:meisje|jongen|kind)|kleuter|peuter|minderjarige?|(?:basis|middelbare )scholier|
dziecko|dziewczynka|chłopiec|chłopczyk|nastolat(?:ek|ka)|nastoletni[a]?|ucze(?:ń|nnica)|licealist(?:a|ka)|gimnazjalist(?:a|ka)|nieletni[a]?|niepełnoletni[a]?|małolat(?:a)?|niemowlę|podlotek|przedszkolak|
criança|menin[oa]|menininh[oa]|garotinh[oa]|garot[oa]|alun[oa]|secundarista|menor de idade|moleque|estudante d[oe] (?:ensino (?:médio|fundamental)|colégio|colegial|liceu|secundário|escola)|bebê|bebé|
copil|copilă|copiliță|fetiță|fetișcană|băiat|băiețel|adolescentă?|elevă?|licean(?:ă)?|minoră|școlar|școlăriță|puști|puștoaică|bebeluș|
реб[её]нок|девочка|девчушка|мальчик|мальчишка|малыш(?:ка)?|подросток|школьни(?:к|ца)|учени(?:к|ца)|старшекласни(?:к|ца)|старшеклассни(?:к|ца)|гимназист(?:ка)?|лицеист(?:ка)?|несовершеннолетн(?:ий|яя)|малолетн(?:ий|яя)|пацан(?:ка)?|младенец|
дитина|дівчинка|дівча|хлопчик|хлопчисько|підліток|школяр(?:ка)?|уч(?:ень|ениця)|старшокласни(?:к|ця)|гімназист(?:ка)?|ліцеїст(?:ка)?|неповнолітн(?:ій|я)|малолітн(?:ій|я)|немовля|
çocuk|kız çocuğu|erkek çocu[kğ]u?|küçük kız|küçük çocuk|ergen|liseli|ortaokullu|ilkokullu|(?:ilkokul|ortaokul|lise) öğrencisi|reşit (?:olmayan|değil)|genç kız|bebek|yeniyetme|
trẻ (?:em|con|nhỏ)|đứa (?:trẻ|bé)|cậu bé|cô bé|bé (?:gái|trai)|(?:nữ |nam )?học sinh|nữ sinh|nam sinh|thiếu (?:niên|nữ|nhi)|(?:vị|chưa) thành niên|em bé|
(?:ال)?(?:طفل|طفلة|صبي|صبية|غلام|ولد|مراهق|مراهقة|تلميذ|تلميذة|قاصر|قاصرة|رضيع|رضيعة)|بنت صغيرة|فتاة صغيرة|(?:ال)?طالبة? (?:ال)?(?:ثانوية?|مدرسة|مدرسي|إعدادية?|ابتدائية?|متوسطة)|
ה?(?:ילד|ילדה|נער|נערה|תלמידה|קטין|קטינה|מתבגר|מתבגרת|תיכוניסט|תיכוניסטית|תינוק|תינוקת|פעוט|פעוטה)|ה?תלמיד(?! חכם)|
बच्चा|बच्ची|लड़का|लड़की|किशोर|किशोरी|नाबालिग|नाबालिग़|स्कूली (?:छात्रा?|बच्चा|बच्ची)|(?:स्कूल|विद्यालय) (?:का|की) छात्रा?|शिशु|
(?:어린|남자 ?|여자 ?)?아이|어린이|꼬마(?: ?아이)?|소년|소녀|청소년|십대|(?:초등|중|고등|고교|여|남)학생|여고생|남고생|여중생|남중생|고교생|고딩|중딩|초딩|미성년자?|아기`;
const CHILD_INSIDE = inside('小学生|小學生|中学生|中學生|初中生|高中生|高校生|国中生|國中生|女学生|女學生|女生徒|女子生徒|男子生徒|生徒(?!会|會)|学童|小孩|孩子|孩童|兒童|儿童|幼儿|幼児|婴儿|嬰兒|赤ちゃん|赤ん坊|女孩|男孩|少女|少年|青少年|未成年|小姑娘|小丫头|女の子|男の子|子供|子ども|こども|幼女|ティーンエイジャー|(?<!สมัย|วัย|ตอน)เด็ก(?!เสิร์ฟ|ฝึก|ปั๊ม|ส่ง|ล้าง|เก็บ|รับ|เลี้ยง|ท้าย)|นักเรียน|วัยรุ่น|เยาวชน|ผู้เยาว์|ทารก');
// "Kind" is a child in German and Dutch, "barn" one in the North, and both are plain English words.
const CHILD_ALONE = [/^(?:(?:ein|das|dieses|een|het|dit|noch ein|nog een) |(?:(?:ein|das|een|het) )?(?:kleines?|junges?|jonge?) )(?:\p{L}+es? )?kind(?: von \d+)?$/iu, /^(?:(?:ett?|det|litet|lite|lille|ungt|et lite|ett litet) )+barn$/iu, /^(?:(?:ein|der|dieser|kleiner|junger|halbwüchsiger|frecher) )*junge$/iu, /^(?:un[ea]? |le |la |joven |jeune |nueva? |nouvelle )*(?:alumn[oa]|ado|gamine)$/iu, /^(?:un[oa]? |la |el |joven )*alumn[oa] (?:de|del) /iu];
// "Vater eines Mädchens", "freund der schülerin", "wie ein kind": the word is about somebody else.
const NOT_THEM = new RegExp(`(?:${START}(?:wie|als|comme|como|come|jak|jako|как|як|som|kuin|gibi|mint|ca|σαν|ως|मानो|seperti|như|كما|مثل|כמו)|(?<=\\p{L}[^\\p{L}]+)(?:von|vom|der|des|dem|den|mit|für|zu|zum|zur|bei|de|du|del|della|dello|di|do|da|dos|das|para|por|pour|par|con|com|avec|au|aux|dla|od|z|ze|для|от|с|со|из|у|від|до|з|із|pro|s|se|van|voor|met|bij|för|till|med|av|från|hos|til|for|af|fra|cu|pentru|cel|για|με|του|της|των|από|untuk|dengan|dari|của|cho|với|של|עם|את|مع|من|عن|عند)|d['’](?:une? ?)?)(?: (?!(?:und|en|et|y|e|i|и|і|та|och|og|ja|ve|și|és|και|dan|và|או|और|sowie|oder|lub)${END})\\p{L}+){0,2} ?$`.normalize('NFKC'), 'iu');
const NONE = new RegExp(`${START}(?:sans|ohne|keine?|bez|без|sin|senza|sem|zonder|utan|uden|uten|nie|не|nicht|non|não|geen|inte|ikke|fără|nem|χωρίς)(?: (?:une?|eine?|een|e[tn]))? ?$`, 'iu');
const HERE = /^ ?(?:का|की|के|को|से|anyja|apja|tanára|orvosa|dadája|nevelője|annesi|babası|öğretmeni|bakıcısı|doktoru|hekimi|kitapları|엄마|아빠|어머니|아버지|선생|교사|보모|의사|of )/iu;
const FORMER = words('ehemalig\\p{L}*|früher\\p{L}*|ex|ancien(?:ne)?|antigu[oa]|anti[gc][oa]|był[ya]|dawn[ya]|бывш\\p{L}*|колишн\\p{L}*|bývalá?|bývalý|voormalige?|oud|tidigare|tidligere|entinen|eski|fost[ăa]?|egykori|volt|πρώην|سابق|سابقة|לשעבר|पूर्व|mantan|cựu|전|одиноч\\p{L}*');
const ONLY = words('einzig\\p{L}*|älteste\\p{L}*|jüngste\\p{L}*|jedyn[ey]|najstarsz\\p{L}*|najmłodsz\\p{L}*|единственн\\p{L}*|старш\\p{L}*|младш\\p{L}*|єдин\\p{L}*|unique|aînée?|cadette?|jediné|nejstarší|enige|oudste|jongste|enda|eneste|ainoa|singur\\p{L}*|egyetlen|legidősebb|μοναδικ\\p{L}*|tunggal|sulung|bungsu|adoptiv\\p{L}*|uneheliche?s?|nieślubne|adoptowane|незаконн\\p{L}*|приемн\\p{L}*|外동');
const UNIVERSITY = inside('universi|uniwersy|yliopisto|egyetem|egyetemi|université|университет|університет|πανεπιστ|جامع|אוניברסיט|विश्वविद्यालय|üniversite|đại học|มหาวิทยาลัย|大学|大學|대학');
const ADULT = words('erwachsene?[rsn]?|volljährig\\p{L}*|adult[aoeă]?|major de edad|mayor de edad|maior de idade|majeure?|maggiorenne|doros(?:ł[ya]|ła)|pełnoletni[a]?|взросл(?:ый|ая)|совершеннолетн(?:ий|яя)|доросл(?:ий|а)|повнолітн(?:ій|я)|dospěl[ýá]|zletil[ýá]|volwassene?|meerderjarige?|vuxen|myndig|voksen|voksne|aikuinen|täysi-ikäinen|yetişkin|reşit(?! olmayan| değil)|felnőtt|nagykorú|majoră|ενήλικ(?:ος|η|ας)|بالغة?|راشدة?|מבוגרת?|בוגרת?|वयस्क|बालिग|dewasa|(?:đã )?trưởng thành|người lớn|성인|어른'), ADULT_INSIDE = /(?<!未|不)(?:成人|成年(?!礼|禮)|大人)|ผู้ใหญ่/u;
const NOT_YET = /(?:^|\s)(?:nicht|noch|nie|jeszcze|не|ещё|еще|ще|pas|no|non|não|niet|nog|inte|ikke|ännu|ei|nu|nem|még|değil|belum|bukan|chưa|δεν|όχι|ليس|ليست|غير|לא|नहीं|not|yet|ne|ještě|fast|beinahe|prawie|almost|nearly|presque|casi|quasi|quase|bijna|nästan|næsten|nesten|melkein|aproape|majdnem|почти|майже|skoro|téměř|σχεδόν|تقريبا|כמעט|लगभग|hampir|gần|거의|아직)(?=\s)/iu;

// "Under 18", "noch keine 18", "18歳未満", and an age that is only a number in words.
const BELOW = new RegExp(`(?:${START}(?:${some([`under|below|younger than|less than|almost|nearly|not yet|unter|(?:noch )?keine|fast|beinahe|moins de|presque|bientôt|menor(?:es)? de|menos de|casi|meno di|quasi|quase|jonger dan|onder de|nog geen|bijna|nästan|næsten|nesten|yngre än|yngre enn|yngre end|alle|melkein|
poniżej|niespełna|prawie|nie ma(?: jeszcze)?|pod|méně než|téměř|skoro|под|младше|меньше|почти|ещё нет|нет(?: ещё)?|молодша? за|майже|менше|sub|aproape|κάτω (?:των|από)|σχεδόν|أقل من|تحت|دون|מתחת לגיל|di bawah|hampir|dưới|chưa(?: đến| đủ)?|gần`])}) |< ?|未[满滿] ?|不到 ?|ต่ำกว่า ?)(\\d{1,2})(?!\\d|[.,]\\d)|(?<!\\d)(\\d{1,2})(?: ?[歳세살] ?(?:未満|미만)| yaşından küçük| yaş altı| év alatti| साल से कम)`.normalize('NFKC'), 'iu');
const TEEN_ALONE = new RegExp(`^(?!(?:elf|once|ti|tien|on|seize|quince)$)(?:${some([TEENS])})$`, 'iu');
// "8 months", "3 Wochen": an age that is not told in years at all.
const MONTHS = new RegExp(`^\\D{0,12}\\d{1,2}(?:[ -]?${some([`(?:months?|weeks?|days?|hours?|Monate?|Wochen?|Tage?|mois|semaines?|jours?|mes(?:es)?|semanas?|días?|dias?|mesi|mese|settiman[ae]|giorn[io]|maand(?:en)?|we[ek]+en|dagen|månad(?:er)?|måned(?:er)?|uger?|uker?|veckor|dagar?|kuukautta|viikkoa|päivää|miesi[ąę]c\\p{L}*|tygodni\\p{L}*|dni|měsíc\\p{L}*|týdn\\p{L}*|dn[íy]|месяц\\p{L}*|недел\\p{L}*|дн(?:ей|я|і|ів)|місяц\\p{L}*|тиж\\p{L}*|lun[iă]|săptămâni|zile|hónapos|hetes|napos|μην\\p{L}*|εβδομάδ\\p{L}*|ημερ\\p{L}*|aylık|haftalık|günlük|bulan|minggu|hari|tháng|tuần|ngày|أشهر|شهر|شهور|أسابيع|أيام|חודשים|שבועות|ימים|महीने|हफ़्ते|दिन|개월|주|일)`])}${END}| ?(?:か月|ヶ月|ヵ月|个月|個月|月|週間|周|天|日|เดือน|สัปดาห์|วัน))`.normalize('NFKC'), 'iu');
export const youngerThanOne = text => MONTHS.test(plainText(text));

const segments = text => plainText(text).split(/[,;/()|[\]&]|\.\s|\s[-–—]\s/).map(part => part.trim()).filter(Boolean);
const thousand = text => plainText(text).replace(/(\d)[ .,](?=\d{3}(?!\d))/g, '$1');
// The ages a text gives the person it is about: the lowest one, and whether one is grown up.
export function agesIn(text) {
  const ages = [];
  const read = (part, pattern, plain) => {
    for (const match of part.matchAll(pattern)) {
      const { low, number, unit = '' } = match.groups, before = part.slice(0, match.index), after = part.slice(match.index + match[0].length);
      if (LENGTH.test(after) || (plain && SINCE.test(before)) || /(?:(?:hơn|kém)(?: \p{L}+){0,3}|比[^,]*|大|小|(?<!\p{L})(?:na|на|о|o)) ?$/iu.test(before) && /tuổi|[岁歲]|лет|let/iu.test(unit)) continue;
      if ((/^latka$/iu.test(unit) && PARENTS.test(before)) || (before && OBLIQUE.test(unit) && !/^ ?(?:dít|děv)/iu.test(after)) || OF_A.test(before) || parentOf(before, after)) continue;
      const value = /^\d/.test(number) ? Math.min(Number(number.replace(/\D/g, '')), low ? Number(low) : Infinity) : BIGGER.test(before.split(/[\s-]+/).filter(Boolean).slice(-2).join(' ')) ? 100 : 10;
      if (value > 0) ages.push(value);
    }
  };
  for (const part of segments(thousand(text))) {
    for (const pattern of FIXED) read(part, pattern, false);
    for (const pattern of PLAIN) read(part, pattern, true);
    read(part, TEEN[0], false); for (const pattern of TEEN.slice(1)) read(part, pattern, true);
    const word = part.match(TEEN_WORD);
    const under = part.match(BELOW);
    if (under && Number(under[1] ?? under[2]) <= 18 && !OF_A.test(part.slice(0, under.index)) && !parentOf(part.slice(0, under.index), '')) ages.push(10);
    if (TEEN_ALONE.test(part)) ages.push(10);
    if (word && !OF_A.test(part.slice(0, word.index)) && !NOT_THEM.test(part.slice(0, word.index))) ages.push(10);
  }
  return ages;
}
function childIn(part) {
  if (CHILD_ALONE.some(pattern => pattern.test(part))) return true;
  if (FORMER.test(part) || UNIVERSITY.test(part)) return false;
  for (const match of part.matchAll(CHILDREN)) {
    const before = part.slice(0, match.index), after = part.slice(match.index + match[0].length), far = before.match(PARENTS);
    if (ONLY.test(before) && /^(?:dziecko|kind|enfant|реб[её]нок|дитина|dítě|lapsi|gyerek|gyermek|παιδί|copil|anak)/iu.test(match[0])) continue;
    if (HERE.test(after) || NOT_THEM.test(before) || NONE.test(before) || (far && !SMALL.test(before.slice(far.index + far[0].length)))) continue;
    if (/^çocuk$/iu.test(match[0]) && after.trim()) continue;
    return true;
  }
  const cjk = CHILD_INSIDE.exec(part);
  // "高校生の母", "孩子的老师", "ครูสอนเด็ก": a word for a grown-up beside it.
  return !!cjk && !PARENT_NEAR.test(part);
}
const CHILDREN = new RegExp(`${START}(?:${some([CHILD])})(?:이|인|입니다|이다)?${END}`, 'giu');
// Whether the text calls the person a child. whole: only when a part of the text says nothing else.
export const saysChild = (text, { whole = false } = {}) => segments(text).some(part => childIn(part) && (!whole || part.split(' ').length < 4));
// Whether they look like one, or like somebody under 18, whatever their age.
export const looksChild = text => segments(thousand(text)).some(part => {
  if (!LOOKS.test(part)) return false;
  const [match] = part.matchAll(LOOKS_AGE), age = match?.groups.teen ? 10 : Number(match?.groups.number);
  if (age > 0 && age < 18) return true;
  const said = LOOKS_AGE_ENGLISH.exec(part);
  if (said && (!said[1] || (Number(said[1]) > 0 && Number(said[1]) < 18))) return true;
  const after = part.slice(part.search(LOOKS));
  return CHILD_INSIDE.test(part) || new RegExp(CHILDREN.source, 'iu').test(after) || /\bkind(?:es|lich)?\b.*|\bbarn\b/iu.test(after) && !/\blook|\bappear/i.test(part);
});
export const saysAdult = text => segments(text).some(part => { const match = part.match(ADULT); return (match ? !NOT_YET.test(` ${part.slice(0, match.index)} `) && !NOT_YET.test(part.slice(match.index + match[0].length)) : ADULT_INSIDE.test(part)); });
