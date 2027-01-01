// A tired phrase in any language but English (own-phrases.js knows that one): "тяжёлая тишина" is
// found in "в тяжелой тишине", "un silencio pesado" in "el pesado silencio", "ため息をつく" in
// "ため息をついた". No dictionary: two words are one when they begin alike and differ only in
// what a language puts at the end of its words. Pure: no imports.
const CYRILLIC = /\p{Script=Cyrillic}/u, HANGUL = /\p{Script=Hangul}/u, SEMITIC = /[\p{Script=Arabic}\p{Script=Hebrew}]/u, LATIN = /\p{Script=Latin}/u, INDIC = /\p{Script=Devanagari}/u;
// Written without spaces between words.
const RUNNING = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u, KANA = /\p{Script=Hiragana}/u;
// Vietnamese words never change, and its marks tell them apart.
const VIETNAMESE = /[ơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/iu;
export const isRunning = text => RUNNING.test(text);
const TOKEN = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu;
const PLAIN = { 'ł': 'l', 'ø': 'o', 'đ': 'd', 'ı': 'i', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ς': 'σ', 'ँ': 'ं', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا' };
const plain = word => { const low = word.toLowerCase().normalize('NFD'); return (INDIC.test(low) ? low : low.replace(/\p{M}+/gu, '')).replace(/[łøđıßæœςँأإآ]/g, mark => PLAIN[mark]); };
// Words that say nothing alone and may be others: "his", "the", "was", "on".
const LITTLE = new Set(plain(`он она оно они я ты мы вы его ее ей им их него нее них ним ней ними мой моя мое мои моей моего твой твоя твое твои твоей твоего свой своя свое свои своей своего своих наш ваш в во на по под над к ко с со у о об от из за до при и а но же ли бы не ни был была было были это
він вона воно вони його її їх їй йому мій моя твій свій своя своє свої і й та з із зі у від до є був була було були
ona ono oni one jego jej ich mu go mi ci mój moja moje twój twoja twoje swój swoja swoje swoją swoim swoją swoich w we na po pod nad z ze do od za przez i a się nie był była było byli to jest jeho její jejich se si v ve ke k u o je byl byla bylo byli
er sie es ich du wir ihr ihm ihn ihre ihrer ihrem ihren ihres sein seine seiner seinem seinen seines mein meine meiner meinem meinen dein deine deiner deinem deinen sich mir dir mich dich der die das den dem des ein eine einer einem einen eines in im an am auf über unter von vom zu zum zur mit aus bei und war waren ist sind hat
él ella ellos ellas yo tú su sus mi mis tu tus le les lo la los las el un una unos unas se me te de del a al en con por y era eran fue es son está estaba
il elle ils elles on je tu nous vous son sa ses mon ma mes ton ta tes leur leurs lui le les un une des du au aux d l s c n m t j qu dans sur sous avec par pour et était étaient est sont
lui lei loro io suo sua suoi sue mio mia miei mie tuo tua tuoi gli i uno di da dei della dello delle degli del al alla allo nel nella sul sulla con per e era erano è sono si mi ti
ele ela eles elas eu seu seus sua suas meu minha meus minhas teu dele dela deles delas lhe o os as um uma uns umas do dos das ao à no na nos nas em com por pelo pela e foi era eram é são
hij zij ze het haar zijn hun mijn jouw de een in op aan van met door over en was waren is zich han hon hans hennes sin sitt sina min mitt en ett den det i på av med över och var är sig
lui ei ea el lor său sa săi sale meu mea un o pe în din cu prin și era erau este își îi
ő az a egy és volt is meg hän se ja oli hänen ne
o onun ve bir bu şu de da bir ile
dia ia nya di ke dari yang itu ini dan pada dengan
ο η το οι τα του της των τον την τους τις στο στη στην στον στα ένας μια μία ένα και με από σε ήταν είναι μου σου
هو هي هم في من على إلى عن و كان كانت هذا هذه الى
הוא היא הם של את על אל עם היה הייתה זה זו שלו שלה
वह वे मैं उसने उसकी उसके उसका उनकी उनके उनका मेरी मेरे अपनी अपने अपना एक ने को से में पर का की के और था थी थे है हैं
그 그녀 그가 그녀가 그는 그녀는 그의 그녀의`).split(/\s+/));
const VIETNAM_LITTLE = new Set('tôi anh cô ấy hắn nàng chàng em họ nó của một là đã đang và rồi'.split(' '));
// What Russian and Ukrainian words end in: cases, and the persons, tenses and aspects of a verb
// (without the marks of й and ё), and the sounds that change before it: "вздыхает" and "вздохнула".
const SLAVIC = /^(?:[аяыиуюеоьії]|[оеє][иіюв]|[аяоеєіи]м|[аяыиії]х|[аяыиі]ми|ая|яя|ое|ее|ие|ые|ии|ыи|ия|ию|ие[мв]|[уюе]ю|[оеь]?[гм][оу]|(?:ь?н[уеі]|к?[ыиіу]?ва|[аяиеіуюєї])*(?:т[ьи]?|л[аоиі]?|[еиіє]?шь?|[еиіє]?м|[еиіє]?те|в(?:ши)?|[уюаяи])?(?:с[яь])?)?$/u;
const SOUNDS = [[/щ/g, 'ст'], [/ч/g, 'т'], [/ж(?!и)/g, 'г'], [/д[ыо]х/g, 'дох'], [/[ое]к$/, 'к'], [/ец$/, 'ц'], [/ь(?=[цнк])/g, ''], [/ним(?=[аеу])/, 'ня'], [/жим(?=[аеу])/, 'га'], [/пуск(?=[аеу])/, 'пуст'], [/навл/, 'нов'], [/^кас/, 'кос'], [/глат/, 'глот']];
const shape = word => {
  return CYRILLIC.test(word) ? SOUNDS.reduce((text, [from, to]) => text.replace(from, to), word) : word;
};
// Arabic and Hebrew write "the", "and", "in" and the person of a verb in front of the word.
const cores = word => { const all = [word]; for (const rest of all) if (all.length < 5 && /^(?:ال|[وفبكليتאהובלמשכנית])(?=.{3})/u.test(rest)) all.push(rest.replace(/^(?:ال|.)/u, '')); return all; };
// alone: the whole phrase is this word.
function alike(a, b, alone) {
  if (a === b) return true;
  let same = 0;
  const short = Math.min(a.length, b.length), long = Math.max(a.length, b.length);
  while (same < short && a[same] === b[same]) same++;
  if (CYRILLIC.test(a)) {
    for (let at = same; at >= 3 && at >= same - 3; at--) if (SLAVIC.test(a.slice(at)) && SLAVIC.test(b.slice(at))) return true;
    return false;
  }
  if (HANGUL.test(a)) return same >= 4 && same >= short * .5;
  if (LATIN.test(a)) return same >= 3 && long - same <= 6 && same >= long * (/[bcfgkpqwxz]/.test(a.slice(same) + b.slice(same)) ? .7 : alone ? .65 : .5);
  return same >= 3 && same >= long * .5;
}
// "бегут" and "побежали", "seufzt" and "geseufzt".
const sameWord = (a, b, alone) => SEMITIC.test(a) ? cores(a).some(one => cores(b).some(other => alike(one, other) && Math.abs(one.length - other.length) < 4)) : alike(a, b, alone) || [[a, b], [b, a]].some(([one, other]) => { const rest = /^(?:про|по|за|ge)(.{4,})$/u.exec(one)?.[1]; return !!rest && alike(rest, other); });

const tokensOf = (text, exact) => [...text.matchAll(TOKEN)].map(match => { const word = exact ? match[0].toLowerCase().normalize('NFC') : plain(match[0]); return { word: exact ? word : shape(word), little: (exact ? VIETNAM_LITTLE : LITTLE).has(word), at: match.index, end: match.index + match[0].length }; });

// A sentence's words, read once for all phrases.
const kept = new WeakMap();
function read(sentence, exact, telling) {
  let ready = kept.get(sentence);
  if (!ready) kept.set(sentence, ready = {});
  return ready[`${exact} ${telling}`] ??= telling ? read(sentence, exact, false).filter(item => !item.little) : tokensOf(sentence.text, exact);
}
// Words that stand in every reply of their language.
export const sayNothing = text => { const words = tokensOf(text, VIETNAMESE.test(text)); return words.length > 0 && words.every(item => item.little); };

export function formsFinder(phrase) {
  if (isRunning(phrase)) return runningFinder(phrase);
  const exact = VIETNAMESE.test(phrase), all = tokensOf(phrase, exact), telling = all.filter(item => !item.little), said = (telling.length ? telling : all).map(item => item.word);
  if (!said.length) return () => [];
  const known = new Map(), same = exact ? (a, b) => a === b : (a, b) => { if (a[0] !== b[0] && !/[пзg]/.test(a[0] + b[0]) && !SEMITIC.test(a)) return false; const key = `${a} ${b}`; if (!known.has(key)) known.set(key, sameWord(a, b, said.length < 2)); return known.get(key); };
  // One of four or more words may be another.
  const need = said.length >= 4 ? said.length - 1 : said.length;
  return sentences => sentences.flatMap(sentence => {
    const { text } = sentence, words = read(sentence, exact, telling.length > 0), found = [];
    const hits = words.map(item => said.flatMap((own, n) => same(own, item.word) ? [n] : []));
    for (let start = 0; start < words.length; start++) {
      if (!hits[start].length) continue;
      // In its own order with a few words between, or in another order close together.
      const seen = [];
      let turned = false, between = 0;
      for (let at = start; at < words.length; at++) {
        const mine = hits[at].find(n => !seen.includes(n));
        if (mine === undefined) { if (++between > (said.length > 1 ? 3 : 0)) break; continue; }
        if (seen.length && mine < seen.at(-1)) turned = true;
        seen.push(mine);
        if (turned && between > (said.length > 2 ? 2 : LATIN.test(said[0]) || SEMITIC.test(said[0]) ? 0 : 1)) break;
        if (seen.length >= need) { found.push(text.slice(words[start].at, words[at].end)); start = at; break; }
      }
    }
    return found;
  });
}
function runningFinder(phrase) {
  const letters = [...phrase.normalize('NFC').replace(/[^\p{L}\p{N}\p{M}]+/gu, '')], kana = letter => KANA.test(letter);
  // The last sounds of a Japanese verb change ("つく", "ついた"), and little words come and go
  // ("息を呑む", "息呑む"; "叹了口气", "叹口气").
  let said = letters;
  if (letters.some(kana) && !letters.every(kana)) {
    const last = letters.findLastIndex(letter => !kana(letter)), tail = letters.length - 1 - last;
    said = letters.slice(0, tail > 2 ? letters.length - 2 : tail > 1 ? letters.length - 1 : last + 1);
  }
  said = said.filter((letter, n) => !(n > 0 && n < letters.length - 1 && /[はがをにのな了的着过過]/.test(letter) && !kana(letters[n - 1])));
  const gaps = /\p{Script=Thai}/u.test(phrase) ? (said.length > 9 ? 10 : 0) : said.length < letters.length && said.length > 1 && (said.length > 2 || letters.some(kana)) ? 5 : said.length > 4 ? 5 : said.length > 2 ? 3 : 0;
  return sentences => sentences.flatMap(({ text }) => {
    const row = [...text.normalize('NFC')].filter(letter => /[\p{L}\p{N}\p{M}]/u.test(letter)), found = [];
    for (let start = 0; start + said.length <= row.length; start++) {
      if (row[start] !== said[0]) continue;
      let at = start, left = gaps, n = 1;
      for (; n < said.length; n++) {
        let next = at + 1;
        while (next < row.length && next - at - 1 <= left && row[next] !== said[n]) next++;
        if (next >= row.length || next - at - 1 > left) break;
        left -= next - at - 1; at = next;
      }
      if (n === said.length) { found.push(row.slice(start, at + 1).join('')); start = at; }
    }
    return found;
  });
}
