// The player's own list of tired phrases for the Writing Check: a phrase counts as returned
// in its other forms too ("smirks" and "smirked", "a shiver down his spine" and "a cold shiver
// down Mira's spine"). Pure. This file knows how English changes its words, phrase-forms.js the rest.
import { formsFinder, isRunning } from './phrase-forms.js';
export const OWN_PHRASES = Object.freeze({ items: 40, length: 80 });

const squash = text => String(text ?? '').replace(/\s+/g, ' ').trim();
// “a beat passes…” as it is meant: without the marks around it.
export const cleanPhrase = text => squash(text).replace(/^[\s"'“”„«»‘’*_.,;:…-]+|[\s"'“”„«»‘’*_.,;:!?…-]+$/gu, '').slice(0, OWN_PHRASES.length).trim();
export const samePhrase = (a, b) => cleanPhrase(a).toLowerCase() === cleanPhrase(b).toLowerCase();
export function normalizeOwnPhrases(value) {
  const list = [];
  for (const item of Array.isArray(value) ? value : []) {
    const phrase = typeof item === 'string' ? cleanPhrase(item) : '';
    if (!/[\p{L}\p{N}]/u.test(phrase) || list.some(other => samePhrase(other, phrase))) continue;
    list.push(phrase);
    if (list.length >= OWN_PHRASES.items) break;
  }
  return list;
}

const TOKEN = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’][\p{L}\p{M}]+)?/gu;
const ARTICLES = new Set(['a', 'an', 'the']), SUBJECTS = new Set(['i', 'you', 'he', 'she', 'it', 'we', 'they']);
// "His spine", "the spine" and "Mira's spine" are one phrase.
const WHOSE = new Set([...ARTICLES, 'his', 'her', 'their', 'its', 'my', 'your', 'our']);
// A story in the past tense says "ran" and "caught" for "runs" and "catches".
const FORMS = new Map('ran:run caught:catch held:hold hung:hang bit:bite bitten:bite rose:rise risen:rise fell:fall fallen:fall came:come went:go gone:go goes:go took:take taken:take gave:give given:give felt:feel shook:shake shaken:shake drew:draw drawn:draw broke:break broken:break sank:sink sunk:sink spoke:speak spoken:speak stood:stand left:leave lit:light grew:grow grown:grow swung:swing clung:cling flung:fling crept:creep swept:sweep wore:wear worn:wear tore:tear torn:tear found:find kept:keep said:say says:say knew:know known:know made:make threw:throw thrown:throw stole:steal stolen:steal struck:strike slid:slide wound:wind bent:bend lost:lose met:meet sat:sit am:be is:be are:be was:be were:be been:be being:be has:have had:have having:have does:do did:do done:do'.split(' ').map(pair => pair.split(':')).concat([["couldn't", "can't"]]));
function stem(word) {
  let text = FORMS.get(word) ?? word;
  const cut = /^(.{3,})(?:ing|ed)$/.exec(text);
  if (cut) text = cut[1].replace(/([bdgkmnprtv])\1$/, '$1');
  else if (/^.{3,}(?:s|x|z|ch|sh)es$/.test(text)) text = text.slice(0, -2);
  else if (/^.{2,}[^s]s$/.test(text)) text = text.slice(0, -1);
  return text.length > 3 ? text.replace(/e$/, '').replace(/y$/, 'i') : text;
}
const token = word => { const low = word.toLowerCase().replace(/’/g, "'"), of = /^(.+)'s$/.exec(low); return WHOSE.has(low) ? { whose: true, stem: low } : { whose: !!of, stem: stem(of ? of[1] : low) }; };
const tokensOf = text => [...text.matchAll(TOKEN)].map(match => ({ ...token(match[0]), at: match.index, end: match.index + match[0].length }));
const fits = (word, said) => WHOSE.has(word.stem) ? said.whose || word.stem.startsWith('a') && said.stem === 'one' : word.stem === said.stem;

// Sentences ready to be searched, once for all phrases.
export const forPhrases = sentences => sentences.map(text => ({ text, words: tokensOf(text) }));
// Finds one phrase in them: every place where it stands, as it is written there.
// english: the story is. In another language an English phrase is looked for both ways.
export function phraseFinder(phrase, { english = true } = {}) {
  const text = cleanPhrase(phrase);
  const forms = formsFinder(text);
  if (isRunning(text) || /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text)) return forms;
  if (!english) { const words = phraseFinder(text); return sentences => { const found = words(sentences); return found.length ? found : forms(sentences); }; }
  const all = tokensOf(text);
  // "A beat passes" is "one beat passes" too, and "she smirks" is "Rem smirks"; "a smirk" keeps its article.
  const said = all.length > 1 && SUBJECTS.has(all[0].stem) || all.length > 2 && ARTICLES.has(all[0].stem) ? all.slice(1) : all;
  if (!said.length) return () => [];
  // One or two words may stand between the words of a longer phrase.
  const between = said.length > 2 ? 2 : 0;
  // A phrase that runs over the end of a sentence is looked for in the whole text.
  const over = /[.!?…]\s+\S/.test(text);
  return sentences => (over ? forPhrases([sentences.map(({ text }) => text).join(' ')]) : sentences).flatMap(({ text: sentence, words }) => {
    const found = [];
    for (let start = 0; start + said.length <= words.length; start++) {
      if (!fits(said[0], words[start])) continue;
      let at = start, left = between, n = 1;
      for (; n < said.length; n++) {
        let next = at + 1;
        while (next < words.length && next - at - 1 <= left && !fits(said[n], words[next])) next++;
        // "Eyes gleam" is "eyes were gleaming" too.
        if (!between && next < words.length && !fits(said[n], words[next]) && words[next].stem === 'be' && words[next + 1] && fits(said[n], words[next + 1])) { at = next + 1; continue; }
        if (next >= words.length || next - at - 1 > left) break;
        left -= next - at - 1; at = next;
      }
      if (n === said.length) { found.push(sentence.slice(words[start].at, words[at].end)); start = at; }
    }
    return found;
  });
}
