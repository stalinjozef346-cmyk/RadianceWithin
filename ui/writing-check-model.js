// The writing check: a quiet, local read of the chat's recent story replies
// for the prose habits the Radiance Within Writing Style already names (canned
// imagery, repeated tells and phrasings, negated-contrast flourishes, stock
// handoffs and so on). It never edits a reply and never calls a model. Each
// finding names the preset rule it belongs to, so a reminder can only point
// back to the preset; it never adds a rule of its own.
//
// Scope follows the preset: the narration bans (contrast, anaphora, "if"
// openings, negative description) read narration only, because "Dialogue is
// exempt". Dialogue is read only for what the preset governs in dialogue too:
// habitual "Wait," openings, stock closing handoffs and stock phrases that
// flatten a voice. Names, HUD and status lines, notices, sound words and OOC
// replies are never read.

import { isOocText, isStoryText, readProse, readsEnglish, squash, surelyEnglish, unspaced, words } from './story-prose.js';
import { forPhrases, normalizeOwnPhrases, phraseFinder } from './own-phrases.js';
import { sayNothing } from './phrase-forms.js';
export { isOocOnly, isOocText, isStoryText, readProse } from './story-prose.js';

export const WRITING_WINDOWS = Object.freeze([6, 10, 20]);
export const WRITING_LIMITS = Object.freeze({ ignore: 40, ignoreLength: 120, examples: 3, example: 70, bullets: 6, phrases: 12, reply: 100000 });
// The window is kept as text, the way the page's choice buttons store it.
export const writingDefaults = Object.freeze({ 'writing.enabled': true, 'writing.note': true, 'writing.window': '10', 'writing.ignore': [], 'writing.own': [] });
export const writingWindow = value => WRITING_WINDOWS.includes(Number(value)) ? Number(value) : 10;
// The ignore list: finding keys, each at most a short line, at most 40.
export function normalizeWritingIgnore(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set(), list = [];
  for (const item of value) {
    if (typeof item !== 'string' || !/^[a-z-]+:/.test(item)) continue;
    const key = item.slice(0, WRITING_LIMITS.ignoreLength);
    if (seen.has(key.toLowerCase())) continue;
    seen.add(key.toLowerCase()); list.push(key);
    if (list.length >= WRITING_LIMITS.ignore) break;
  }
  return list;
}

// Each kind of finding, with the preset rule it comes from. Only a phrase from the player's own list has none.
export const WRITING_KINDS = Object.freeze({
  own: { title: 'A phrase from your list', rule: '', where: 'Narration and dialogue' },
  phrase: { title: 'Repeated narration phrasing', rule: 'Anti-Repetition & Freshness Protocol', where: 'Narration' },
  word: { title: 'The same modifier again', rule: 'Anti-Repetition & Freshness Protocol · Vocabulary & Diction', where: 'Narration' },
  opening: { title: 'Replies open the same way', rule: 'Anti-Repetition & Freshness Protocol · Structural Variation', where: 'Narration' },
  cliche: { title: 'Clichéd wording', rule: 'Writing Style · clichéd wording, and Release Prose Rules · canned imagery', where: 'Narration' },
  tell: { title: 'The same action tell again', rule: 'Anti-Repetition & Freshness Protocol · Action Variety', where: 'Narration' },
  contrast: { title: 'Negated-contrast flourishes', rule: 'No GPTisms · Contrast & Correction', where: 'Narration' },
  anaphora: { title: 'Mechanical repeated openings', rule: 'No GPTisms · Anaphora Restraint', where: 'Narration' },
  if: { title: '“If” openings as a crutch', rule: 'No GPTisms · “If” Openings', where: 'Narration' },
  negation: { title: 'Negation as atmosphere', rule: 'No GPTisms · Minimize Negative Descriptions', where: 'Narration' },
  echo: { title: 'The player’s message retold', rule: 'Writing Style · redundant retelling of the player’s input', where: 'Narration' },
  'dialogue-opening': { title: 'Habitual “Wait,” openings', rule: 'Writing Style · Conversational Openings', where: 'Dialogue' },
  handoff: { title: 'Stock closing handoff', rule: 'Conversation Completion & Ownership', where: 'Ending' },
  'stock-dialogue': { title: 'Stock lines that flatten a voice', rule: 'Anti-Repetition & Freshness Protocol · Vocabulary & Diction', where: 'Dialogue' },
  questions: { title: 'A stack of questions in one breath', rule: 'Writing Style · Question Targeting', where: 'Dialogue' },
});

// ------------------------------------------------------------ the lists --
// The same habit comes in many words ("arches a brow", "one eyebrow rises"). OWN is whose it is,
// a name's too; ANY and LIST are a describing word or two; SEEN is what does hang in the air.
const says = (source, flags = 'iu') => new RegExp(source.replace(/OWN/g, "(?:his|her|their|its|your|my|[\\p{L}-]+[’']s)").replace(/ANY/g, "(?:[\\p{L}’'-]+ ){0,2}").replace(/LIST/g, "(?:[\\p{L}’'-]+,? ){0,2}").replace(/SEEN/g, '(?:smoke|steam|dust|fog|mist|snow|ash|pollen|incense|sand|smog|fumes|haze|rain|damp|moisture|humidity|spores|embers|sparks|flies|birds?)'), flags);
// Canned imagery and emotional glosses, read in narration only. The Writing
// Style names the first four itself; a real physical effect may still be
// described, so each is a habit to notice, never a banned word.
const CLICHES = [
  ['shivers down the spine', says(String.raw`\b(?:shiver|chill|tingle|jolt)s?\b[^.!?]{0,40}\b(?:down|up|along|through) (?:[\p{L}’'-]+ ){0,2}spine\b`)],
  ['breath hitches', says(String.raw`\bbreath(?:ing)? (?:hitch(?:es|ed|ing)?|catch(?:es|ing)?|caught)\b|\b(?:hitch|catch) in OWN (?:breath|breathing|throat)\b`)],
  ['smirks', /\bsmirk(?:s|ed|ing)?\b/i],
  ['eyes sparkling', says(String.raw`\beyes? (?:(?:are|were|is|was) )?(?:sparkl|twinkl|glitter|glint|gleam)\w*|\b(?:glint|gleam|twinkle|sparkle)s? (?:of [\p{L}’'-]+ )?(?:in|behind) OWN ANYeyes?\b`)],
  ['a mix of emotions', /\ba (?:mix|mixture|blend|cocktail) of (?:[\w’'-]+,? ){0,6}?(?:emotions?|feelings?|fear|relief|anger|curiosity|amusement|surprise|concern|worry|sadness|sorrow|joy|pride|shame|guilt|hope|awe|confusion|frustration|excitement|exhaustion|affection|annoyance|irritation|disbelief|determination|longing|nervousness|anxiety|dread|grief|envy|admiration|respect|suspicion|embarrassment|disgust|fury|tenderness|exasperation|fondness|shock|wonder|resignation|apprehension|desire|pain|warmth|defiance|terror|panic)\b/i],
  ['hangs in the air', says(String.raw`(?<!\bSEEN )\b(?:hang|hangs|hung|hanging|lingers?|lingered|lingering) (?:heavy |heavily |thick |thickly |there )?in the air\b|\b(?:words?|question|tension|truth|promise|accusation|implication|offer) (?:hang|hangs|hung|hanging|lingers?|lingered) (?:heavy |heavily )?between\b`)],
  ['the air thick with', says(String.raw`\bthe air (?:(?:between|around) (?:the )?[\p{L}’'-]+ |in the [\p{L}’'-]+ )?(?:is |was |grows |grew |feels |felt |seems |seemed |hangs |hung )?(?:thick|heavy|charged|electric|alive|thickens?|thickened|crackles?|crackled|crackling|hums?|hummed) with\b(?! ANYSEEN\b)`)],
  ['barely above a whisper', says(String.raw`\bbarely (?:(?:above|more than|louder than|over) )?a whisper\b`)],
  ['voice laced with', says(String.raw`\b(?:voice|words?|tone) (?:is |was |are |were )?(?:laced|dripping|drips?|dripped|thick|heavy|tinged) with\b`)],
  ['a testament to', /\ba testament to\b/i],
  ['sends a shiver through', /\b(?:send|sends|sent|sending) (?:a )?(?:jolt|shiver|chill|thrill)s? (?:of \w+ )?(?:through|down|up)\b/i],
  ['heart pounding', says(String.raw`\bheart(?:beat)? (?:(?:is|was|starts?|started|begins?|began)(?: to)? )?(?:pound|hammer|thunder|thud|drum|rac(?:e|ing))\w*|\bheart skip(?:s|ped|ping)? a beat\b|\bpulse (?:rac(?:e|ing)|quicken|pound|hammer)\w*`)],
  ['a heavy silence', says(String.raw`\b(?:pregnant|heavy|deafening|thick|palpable) silence\b|\bsilence (?:is |was |grows |grew |feels |felt |falls, |fell, |settles, )(?:[\p{L}’'-]+ )?(?:pregnant|heavy|deafening|thick|palpable)\b|\bsilence (?:stretch(?:es|ed)?|hangs|hung)\b`)],
  ['something flickers in their eyes', says(String.raw`\b(?:something|(?:flicker|flash|shadow|hint) of [\p{L}’'-]+) (?:[\p{L}’'-]+ ){0,2}(?:(?:flicker|flash|pass|cross)\w* (?:in|across|through|behind|over)|cross(?:es|ed)?) OWN ANY(?:eyes|face|gaze|features|expression)\b`)],
  ['a smile that doesn’t reach the eyes', says(String.raw`\b(?:(?:do|does|did)(?:n[’']?t| not)|never) (?:quite |fully |really )?reach(?:es|ed)? OWN ANYeyes\b`)],
  ['the ghost of a smile', says(String.raw`\b(?:ghost|hint|shadow|whisper|trace) of a (?:smile|grin|smirk|laugh)\b`)],
  ['a breath they didn’t know they were holding', says(String.raw`\bbreath (?:that )?(?:[\p{L}’'-]+ )?(?:did|had) ?n[’']?o?t (?:even )?(?:known?|reali[sz]ed?) (?:[\p{L}’'-]+ ){0,3}holding\b`)],
  ['a dance of', /\ba (?:dance|symphony|tapestry|kaleidoscope) of\b/i],
  ['ministrations', /\bministrations\b/i],
  ['scent of ozone', /\b(?:smell|scent|tang) of ozone\b/i],
  ['eyes darken', /\b(?:eyes|gaze) (?:darken|darkens|darkened|darkening)\b/i],
  ['unspoken promise', /\bunspoken (?:promise|question|words|tension|understanding)\b/i],
  ['in that moment', /\bin that (?:moment|instant)\b/i],
  ['a beat passes', says(String.raw`(?:^|\b(?:a|another|one) )(?:long |single |heavy )?beat (?:of silence )?pass(?:es|ed)\b|\b(?:after|for) a (?:long |single )?beat\b|\ba (?:long )?beat of silence\b`)],
  ['something shifts', says(String.raw`\bsomething (?:(?:in|about|behind|between) (?:OWN [\p{L}’'-]+|them|you|the air) )?(?:shift|change)(?:s|ed)\b`)],
  ['padded over', /\bpad(?:s|ded) (?:over|across|toward|towards)\b/i],
];

// Interchangeable tells: the Writing Style allows an established, motivated
// tell to recur, so only one that keeps returning across replies is noted.
const TELLS = [
  ['bites a lip', says(String.raw`\b(?:bit(?:es|ing|e)?|chew(?:s|ed|ing)?|nibbl(?:es?|ed|ing)|gnaw(?:s|ed|ing)?|worr(?:y|ies|ied|ying)|catch(?:es|ing)?|caught) (?:down )?(?:on |at )?OWN (?:(?:lower|bottom|inner) )?lip\b|\bteeth (?:catch|sink|dig|graze|worry)\w* (?:into |on |at )?OWN (?:lower |bottom )?lip\b`)],
  ['clenches fists', says(String.raw`\b(?:clench|ball|curl|tighten)(?:es|s|ed|ing)? OWN (?:(?:hands?|fingers) into (?:[\p{L}-]+ )?fists?|fists?)\b|\bfists? (?:clench|tighten|ball)\w*|\b(?:hands?|fingers) (?:clench|curl|ball|tighten)\w* (?:into (?:[\p{L}-]+ )?fists?|at OWN sides?)\b`)],
  ['jaw tightens', says(String.raw`\bjaw (?:clench|tighten|set|work)\w*|\b(?:clench|tighten|set)(?:es|s|ed|ing|ting)? OWN jaw\b|\bmuscle (?:tick|jump|twitch|feather|work)\w* (?:in|along) OWN jaw\b`)],
  ['eyes narrow', says(String.raw`\b(?:eyes|gaze) (?:narrow|narrows|narrowed|narrowing)\b|\bnarrow(?:s|ed|ing)? OWN ANY(?:eyes|gaze)\b`)],
  ['raises an eyebrow', says(String.raw`\b(?:rais(?:es?|ed|ing)|(?:arch|quirk|lift|cock)(?:es|s|ed|ing)?) (?:an?|one|OWN)(?: [\p{L}-]+){0,2} (?:eye)?brows?\b|\b(?:eye)?brows? (?:(?:is|are|was|were) )?(?:rais|ris(?:e|ing)|rose|arch|quirk|lift|shoots?|shot|climb)\w*`)],
  ['crosses arms', says(String.raw`\b(?:cross|fold)(?:es|s|ed|ing)? OWN arms\b|\barms (?:are |were )?(?:folded|crossed|cross|fold)\b`)],
  ['runs a hand through hair', says(String.raw`\b(?:run|runs|ran|running|rak(?:es?|ed|ing)|drag(?:s|ged|ging)?|comb(?:s|ed|ing)?|push(?:es|ed|ing)?) (?:a|one|OWN) (?:hands?|fingers) (?:back )?through OWN LISThair\b`)],
  ['sighs', says(String.raw`\b(?:[Hh]e|[Ss]he|[Tt]hey|I|[Yy]ou|\p{Lu}\p{Ll}+) sigh(?:s|ed)\b|\b(?:I|[Yy]ou|[Tt]hey) sigh\b|\b(?:let(?:s|ting)? out|heav(?:es|ed|ing)|releas(?:es|ed|ing)|[Ww]ith) an? LISTsigh\b|\b[Aa] LISTsigh escapes\b|(?:^|, )[Ss]ighing\b`, 'u')],
  ['swallows hard', says(String.raw`\bswallow(?:s|ed|ing)? (?:hard|thickly|audibly|dryly)\b|\b(?:he|she|they|you|i) swallow(?:s|ed)?(?=[.,;!…—–]|$)|\bthroat (?:bobs?|bobbed)\b`)],
  ['tilts the head', says(String.raw`\b(?:tilt|cock|cant)(?:s|ed|ing)? OWN head\b|\bhead (?:tilt|cock|cant)(?:s|ed|ing)\b`)],
  ['rolls the eyes', says(String.raw`\broll(?:s|ed|ing|ing of| of)? (?:OWN|the) eyes\b|\beyes roll(?:s|ed|ing)?\b`)],
  ['the corner of the mouth lifts', says(String.raw`\bcorners? of OWN (?:mouth|lips?) (?:[\p{L}’'-]+ )?(?:lift|quirk|twitch|curl|tug|tick)\w*|\blips? (?:quirk|curl|twitch|curve)\w*`)],
  ['knuckles whiten', says(String.raw`\bknuckles (?:(?:are|were|turn(?:s|ed|ing)?|go|going|gone|went|bone) ){0,2}(?:whiten(?:s|ed|ing)?|white|bloodless|blanch\w*)\b|\bwhite-knuckled\b`)],
  ['tucks hair behind an ear', says(String.raw`\b(?:tuck|brush|push|sweep|hook)(?:es|s|ed|ing)? (?:[\p{L}’'-]+ ){0,4}(?:hair|strands?|locks?|wisps?|curls?|bangs|fringe) (?:of (?:[\p{L}-]+ ){0,2}hair )?(?:back )?behind\b`)],
  ['eyes widen', says(String.raw`\beyes (?:widen(?:s|ed|ing)?|go(?:es)? wide|went wide)\b|\bwiden(?:s|ed|ing)? OWN eyes\b`)],
  ['clears the throat', says(String.raw`\bclear(?:s|ed|ing)? OWN throat\b`)],
  ['rubs the back of the neck', says(String.raw`\b(?:rub|scratch)(?:es|s|bed|ed|bing|ing)? (?:at )?(?:the back|the nape) of OWN neck\b`)],
  ['pinches the bridge of the nose', says(String.raw`\bpinch(?:es|ed|ing)? the bridge of OWN nose\b`)],
  ['shifts weight from foot to foot', says(String.raw`\bshift(?:s|ed|ing)? OWN weight\b|\bshift(?:s|ed|ing)? from (?:one )?foot to\b`)],
];

// Everyday words on -ly, which say nothing about style.
const PLAIN_LY = new Set('only early really finally family families fly reply belly jelly bully rally ally holy ugly silly chilly hilly daily weekly monthly yearly hourly supply apply rely multiply comply imply assembly butterfly dragonfly july italy sicily lily emily holly molly polly sally kelly billy likely unlikely friendly unfriendly lovely lonely elderly costly deadly homely worldly orderly exactly probably certainly directly entirely mostly mainly usually especially recently currently formerly previously originally eventually lately shortly nearly anomaly firefly underbelly potbelly tally folly gully valley melancholy monopoly homily trolley lolly dolly doily duly wholly curly burly surly wily oily wobbly bubbly crumbly cuddly wrinkly prickly tingly wooly woolly motherly fatherly brotherly sisterly cowardly scholarly heavenly deathly ghostly ghastly princely stately sprightly unruly leisurely masterly grizzly scaly squiggly gangly gnarly'.split(' '));
// Dialogue that opens on a hesitation marker only to sound spontaneous.
const DIALOGUE_OPENING = /^(?:(?:oh|but|okay|ok|well|uh|um|hey|and)[,.…—–]*\s+)?(?:w-)?(?:(?:wait|hold on|hang on|hold up)(?: a (?:second|sec|minute|moment))?|whoa,? whoa)\b(?:,|\s?[—–]|-{1,2}|\.{3}|…|\.(?=\s+what\b))/i;

// Endings that hand the turn back with no in-world purpose. Only the last
// line or two of a reply are read.
const HANDOFF_DIALOGUE = [
  /^(?:so|well|now|then|okay|alright)?,? ?what (?:do|does|will|would) you (?:do|choose|want to do|like to do|prefer)(?: (?:now|next|then))?\??$/i,
  /^(?:so,? |well,? )?what(?:[’']s| is| will) (?:it (?:going to|gonna) be|your (?:answer|call|choice|decision|move|plan))\??$/i,
  /^(?:it[’']s |so,? |well,? )?your (?:move|call|choice)\.?$/i,
  /^(?:the )?(?:choice|decision) is yours?\.?$/i,
  /^(?:it[’']s |it is |that[’']s |the rest is )(?:all |entirely )?up to you(?: now)?\.?$/i,
];
// "Your move, hero" is the same line with a name behind it; "what will it be, ale or wine" is not.
const CALLED = /,\s+(?!(?:then|though|exactly|please|not|and|or|but|if|because|when)\b)[\p{L}’'-]+(?: [\p{L}’'-]+)?(?=[.!?…]*$)/u;
// Said about something in the scene, this is a fair question; alone it hands the turn back.
const HANDOFF_ALONE = /^(?:so,? |well,? )?what (?:now|next)\??$/i;
const HANDOFF_NARRATION = /\b(?:wait(?:s|ing)?|await(?:s|ing)?) (?:for )?(?:your|the player[’']s) (?:decision|move|choice|next move)\b|\b(?:(?:looks?|stares?|glances?|gaze[sd]?) (?:at|toward|towards)|watch(?:es)?|eyes) [\p{L}'’{}]+(?: [\p{L}'’]+)?(?:,? expectantly|, (?:clearly |silently |patiently )?waiting)\b|\bexpectant(?:ly)? (?:look|gaze|silence|pause)\b|\bexpectant(?:ly)?, [^.!?]{1,40}\bwait|\bthe (?:choice|decision|ball|next move) is (?:yours?|in your court)\b|\b(?:happens next|the rest|the next move|the choice) is (?:now |entirely )?up to you\b|\ball eyes (?:turn|are|fall|shift|land|settle)\w* (?:back )?(?:to|on|toward|towards|upon) you\b/iu;

// Comfort and reassurance lines that sound like an assistant, not a person,
// when they keep coming back. One use is often right; a pattern is noted.
const STOCK_DIALOGUE = [
  ['I’m here for you', /\bi(?:[’']?m| am) (?:right )?here (?:for you|with you)\b/i],
  ['You’re not alone', /\byou(?:[’']?re| are) not alone\b/i],
  ['We’ll figure this out', /\bwe[’']?(?:ll| will) (?:figure (?:this|it) out|get through this|work (?:this|it) out)(?: together)?\b/i],
  ['Take all the time you need', /\btake (?:all )?the time you need\b/i],
  ['Whatever you need', /\bwhatever you need\b/i],
  ['I’m not going anywhere', /\bi(?:[’']?m| am) not going anywhere\b/i],
  ['It’s okay to feel that', /\bit(?:[’']?s| is) (?:okay|ok|alright|all right) to (?:feel|be|not be)\b/i],
  ['Your feelings are valid', /\b(?:your feelings are|that[’']?s|that is) (?:completely |totally )?valid\b/i],
  ['I hear you', /^i hear you\b/i],
  ['You don’t have to explain', /\byou (?:don[’']?t|do not) have to (?:explain|say anything|talk about it|apologi[sz]e)\b/i],
  ['I’ve got you', /\bi(?:[’']?ve| have) got you\b/i],
];

const PRONOUNS = new Set(['i', 'you', 'he', 'she', 'it', 'we', 'they', 'his', 'her', 'its', 'their', 'my', 'your', 'our', 'the', 'a', 'an', 'this', 'that', 'there', 'then', 'and', 'but']);
const STOP = new Set(('a an the and or but if then than so as at by for from in into of on onto to with without within over under up down out off about after before again against all also am any are around away back be been being both can could did do does doing done each even every few had has have having he her here hers herself him himself his how i im is it its itself just like me more most my myself no nor not now of once one only other our ours out own same she should some such that thats the their theirs them themselves there these they this those through too until very was we were what when where which while who whom why will would you your yours yourself yourselves just still yet ever never almost again across along toward towards upon onto while').split(' '));

// "The" or "it was": what stands in every reply says nothing about style.
export const everydayWords = text => { const list = words(text); return list.length < 3 && (list.every(word => STOP.has(word) || PRONOUNS.has(word)) || sayNothing(text)); };
const clip = (text, max) => { const t = squash(text); return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t; };

// A phrase of the player's own list on the ignore list.
const ownKey = phrase => `own:${phrase}`.slice(0, WRITING_LIMITS.ignoreLength).toLowerCase();
// The player's list as the reminder names it: all of it, in every reply, but for what is ignored.
export function tiredPhrases(own, ignore = []) {
  const skip = new Set((Array.isArray(ignore) ? ignore : []).filter(item => typeof item === 'string').map(item => item.toLowerCase()));
  return normalizeOwnPhrases(own).filter(phrase => !skip.has(ownKey(phrase)));
}

// ------------------------------------------------------------- scanning --
// Names: the player and characters, plus any word written capitalised in the middle of a
// sentence. A phrase holding one is never counted. German writes every noun so, and a
// shouted line everything: neither says what a name is.
function nameWords(replies, names) {
  const found = new Set();
  for (const name of names) for (const word of words(name)) if (!STOP.has(word) && !PRONOUNS.has(word)) found.add(word);
  const capitals = [];
  let inside = 0;
  for (const reply of replies) for (const sentence of [...reply.prose.narration, ...reply.prose.dialogue]) {
    inside += Math.max(0, words(sentence).length - 1);
    for (const match of sentence.matchAll(/(?<=[\p{L}\p{N},;:] )(\p{Lu}[\p{L}'’]+)/gu)) {
      const word = match[1].toLowerCase().replace(/[’]/g, "'").replace(/'s$/, '');
      if (word !== 'i' && !word.startsWith("i'") && !STOP.has(word) && !PRONOUNS.has(word) && !/^[\p{Lu}'’]{2,}$/u.test(match[1])) capitals.push(word);
    }
  }
  if (inside < 40 || capitals.length < inside * 0.16) for (const word of capitals) found.add(word);
  return found;
}
// The word lists below are English, and only read English.
const wordsOf = replies => replies.flatMap(reply => [...reply.prose.narration, ...reply.prose.dialogue]).flatMap(words);
// Runs of words that return in three or more replies, each as long as it returns, taken
// from a real reply. Without spaces between words, runs of characters.
function repeatedRuns(read, { size, meant, named, glue }) {
  const rows = read.map(reply => reply.tokens), count = new Map(), joined = [];
  const whole = n => joined[n] ??= rows[n].map(list => `${glue}${list.join(glue)}${glue}`);
  const each = (row, fn) => { for (const list of row) for (let i = 0; i + size <= list.length; i++) fn(list.slice(i, i + size).join(glue), list, i); };
  rows.forEach((row, n) => each(row, key => { const kept = count.get(key); if (!kept) count.set(key, { n: 1, last: n }); else if (kept.last !== n) { kept.n++; kept.last = n; } }));
  const at = new Map();
  rows.forEach((row, n) => each(row, key => { if (count.get(key).n >= 3) { if (!at.has(key)) at.set(key, new Set()); at.get(key).add(read[n].index); } }));
  const found = [], used = new Set();
  for (const row of [...rows].reverse()) for (const list of row) for (let i = 0; i + size <= list.length; i++) {
    let end = i, shared = null;
    const keys = [];
    for (; end + size <= list.length; end++) {
      const gram = list.slice(end, end + size), key = gram.join(glue), here = at.get(key);
      if (!here || gram.some(named)) break;
      const both = shared ? new Set([...shared].filter(index => here.has(index))) : here;
      if (both.size < 3) break;
      shared = both; keys.push(key);
    }
    if (!keys.length) continue;
    // The run stands word for word in every reply it is said to return in.
    let stop = end + size - 1, text = '', where = new Set();
    for (; stop - i >= size; stop--) {
      text = list.slice(i, stop).join(glue);
      where = new Set(read.filter((reply, n) => shared.has(reply.index) && whole(n).some(row => row.includes(`${glue}${text}${glue}`))).map(reply => reply.index));
      if (where.size >= 3) break;
    }
    if (where.size >= 3 && keys.some(key => !used.has(key)) && meant(list.slice(i, stop), i === 0 && stop === list.length)) found.push({ text, at: where });
    for (const key of keys) used.add(key);
    i = end - 1;
  }
  return found.filter((item, n) => !found.some((other, m) => m !== n && other.text.includes(item.text) && (other.text.length > item.text.length || m < n)))
    .sort((a, b) => b.at.size - a.at.size || b.text.length - a.text.length).slice(0, WRITING_LIMITS.phrases);
}
const pick = (list, max = WRITING_LIMITS.examples) => [...new Set(list.map(item => clip(item, WRITING_LIMITS.example)))].slice(0, max);
const replyList = set => [...set].sort((a, b) => a - b);

// replies: [{ index, text, user }] oldest first, where text is the story
// text of one reply (HUD and hidden blocks already removed) and user is the
// player's message it answered. Returns the findings, newest evidence last.
export function scanWriting(replies, { names = [], ignore = [], player = '', own = [] } = {}) {
  const all = (Array.isArray(replies) ? replies : []).filter(reply => reply && typeof reply.text === 'string' && reply.text.length <= WRITING_LIMITS.reply && !isOocText(reply.text))
    .map(reply => ({ index: reply.index, user: typeof reply.user === 'string' ? reply.user : '', story: isStoryText(reply.text), prose: readProse(reply.text) }));
  if (!all.length) return [];
  // A line or two of plain text can be an answer to you as well as story: only your own phrases are looked for in it.
  const read = all.filter(reply => reply.story), latest = read.at(-1)?.index, said = wordsOf(all), english = readsEnglish(said);
  // Japanese and Chinese have no spaces, so runs of characters stand in for words there.
  const letters = unspaced(read.map(reply => reply.prose.narration.join('')).join('')), glue = letters ? '' : ' ';
  const tokens = text => letters ? [...text.replace(/[^\p{L}\p{N}]+/gu, '')] : words(text);
  for (const reply of read) reply.tokens = reply.prose.narration.map(tokens);
  const names_ = nameWords(read, names);
  const proper = { has: word => names_.has(word) || names_.has(word.replace(/'s$/, '')) };
  const findings = [];
  // A key stays short enough to be kept on the ignore list whole.
  const add = (kind, key, data) => findings.push({ kind, key: `${kind}:${key}`.slice(0, WRITING_LIMITS.ignoreLength), ...WRITING_KINDS[kind], ...data });
  // A tell or a phrase is a habit when it returns in a good share of the replies read.
  const often = Math.max(3, Math.ceil(read.length * 0.3));

  // The player's own list, wherever it stands. One return is enough, for the player asked for it.
  const sure = surelyEnglish(said), tired = normalizeOwnPhrases(own).map(phrase => ({ phrase, find: phraseFinder(phrase, { english: sure }) }));
  const spoken = tired.length ? all.map(reply => ({ index: reply.index, parts: [forPhrases(reply.prose.narration), forPhrases(reply.prose.dialogue)] })) : [];
  for (const item of tired) {
    const at = new Set(), examples = [];
    for (const reply of spoken) { const found = reply.parts.flatMap(item.find); if (found.length) { at.add(reply.index); examples.unshift(...found); } }
    if (at.size) add('own', item.phrase, { phrase: item.phrase, text: `“${item.phrase}” in ${at.size} recent ${at.size === 1 ? 'reply' : 'replies'}${examples.length > at.size ? `, ${examples.length} times in all` : ''}.`, examples: pick(examples), replies: replyList(at), note: true });
  }

  // Repeated narration phrasing: five or more words in a row without a name, in three or
  // more replies, grown to the longest form. It takes three different words that mean
  // something, close together, or two in a sentence that returns whole.
  const telling = list => new Set(list.filter(word => !STOP.has(word) && word.length > 2)).size;
  const meant = (list, sentence) => {
    const all = telling(list);
    if (all >= 3 && (all >= list.length * 0.3 || list.some((_, i) => telling(list.slice(i, i + 5)) >= 3))) return true;
    // "Tick-tock, tick-tock, tick-tock." is a sound.
    return sentence && all >= 2 && list.length <= 12 && new Set(list).size > list.length / 2;
  };
  const repeated = letters
    ? repeatedRuns(read, { size: 9, glue, meant: () => true, named: () => false })
    : repeatedRuns(read, { size: 5, glue, meant, named: word => proper.has(word) });
  for (const item of repeated) add('phrase', item.text, { text: `“${item.text}” appears in ${item.at.size} recent replies.`, examples: [item.text], replies: replyList(item.at), note: true });

  // One modifier that stands in half the replies read: "considerably" here, "considerably" there.
  const modifiers = new Map();
  if (english) for (const reply of read) for (const word of new Set(reply.prose.narration.flatMap(words))) {
    if (!/^[a-z]{4,}ly$/.test(word) || PLAIN_LY.has(word) || proper.has(word)) continue;
    if (!modifiers.has(word)) modifiers.set(word, new Set());
    modifiers.get(word).add(reply.index);
  }
  const half = Math.max(4, Math.ceil(read.length * 0.4));
  for (const [word, at] of modifiers) if (at.size >= half) add('word', word, { text: `“${word}” in ${at.size} of ${read.length} recent replies.`, examples: [word], replies: replyList(at), note: true });

  // Replies that open with the same three words.
  const openings = new Map();
  for (const reply of read) {
    const size = letters ? 6 : 3, first = reply.prose.first === 'narration' ? reply.tokens[0].slice(0, size) : [];
    if (first.length < size || first.some(word => proper.has(word)) || (!letters && new Set(first).size < size)) continue;
    const key = first.join(glue);
    if (!openings.has(key)) openings.set(key, new Set());
    openings.get(key).add(reply.index);
  }
  for (const [key, at] of openings) if (at.size >= 3) add('opening', key, { text: `${at.size} recent replies open with “${key}…”.`, examples: [key], replies: replyList(at), note: true });

  // Clichés and tells, narration only.
  const listHits = (list, kind, noteAt, pageAt) => {
    const hits = new Map();
    if (english) for (const reply of read) for (const sentence of reply.prose.narration) for (const [label, pattern] of list) {
      const match = pattern.exec(sentence);
      if (!match) continue;
      if (!hits.has(label)) hits.set(label, { at: new Set(), examples: [], count: 0 });
      const hit = hits.get(label); hit.at.add(reply.index); hit.count++; hit.examples.push(match[0]);
    }
    return [...hits].map(([label, hit]) => ({ label, ...hit, note: hit.at.size >= noteAt, page: hit.at.size >= pageAt || hit.count >= 2 }));
  };
  const cliches = listHits(CLICHES, 'cliche', 2, 1);
  const crowded = cliches.filter(hit => hit.at.has(latest)).length >= 3;
  for (const hit of cliches) add('cliche', hit.label, { text: hit.at.size > 1 ? `“${hit.label}” in ${hit.at.size} recent replies.` : `“${hit.label}” in reply ${hit.at.values().next().value + 1}.`, examples: pick(hit.examples), replies: replyList(hit.at), note: hit.note || (crowded && hit.at.has(latest)) });
  for (const hit of listHits(TELLS, 'tell', often, 2)) if (hit.page) add('tell', hit.label, { text: `“${hit.label}” in ${hit.at.size} recent ${hit.at.size === 1 ? 'reply' : 'replies'}${hit.count > hit.at.size ? `, ${hit.count} times in all` : ''}.`, examples: pick(hit.examples), replies: replyList(hit.at), note: hit.note });

  // Negated contrast: "not a whisper, but a roar", "It wasn't fear. It was…",
  // "less a question than a demand", "not because…, but because…".
  const W = "[\\p{L}'’-]+";
  const CONTRAST = [
    new RegExp(`\\bnot (?:just |only |merely |simply |quite |even )?(?:a|an|the|some) ${W}(?: ${W}){0,2},? but (?:a|an|the|some) ${W}`, 'iu'),
    new RegExp(`\\b(?:was|is|were|are)n[’']t (?:a |an |the |just )?${W}(?: ${W}){0,3}[.;,—–]+ ?(?:it|that|this)(?:[’']s| was| is)\\b`, 'iu'),
    new RegExp(`\\bnot (?:just |only |merely |simply |quite |even )?(?:a|an|the) ${W}(?: ${W}){0,2} ?[—–] ?(?:but )?(?:a|an|the) ${W}`, 'iu'),
    /\bless an? [\p{L}'’-]+(?: [\p{L}'’-]+){0,2},? (?:and more|than) (?:a |an )?[\p{L}'’-]+/iu,
    new RegExp(`\\bit(?:[’']s| is| was)(?: not|n[’']t) (?:a |an |the |just )?${W}(?: ${W}){0,2}(?: ?[.;,—–] ?(?:it|that)(?:[’']s| is| was) | ?[—–] ?(?:but )?)(?:a |an |the )?${W}`, 'iu'),
    new RegExp(`^not ${W}(?: ${W}){0,2}, but ${W}`, 'iu'),
    /\bnot (?:because|from|out of|with) [^.,;]{1,50}, but (?:because|from|out of|with)\b/i,
    // "It wasn't the cold that made him shake; it was the silence."
    /\bit (?:is|was)(?:n[’']t| not) (?:the|his|her|their|your|an?) [^.;!?,]{1,40} (?:that|who) [^.;!?,]{1,40}[.;,—–] ?(?:it|that)(?:[’']s| is| was) (?:the|his|her|their|your|my|an?|how|what)\b/i,
    // "She doesn't just walk; she glides."
    /\b(he|she|they|it|you) (?:do|does|did)(?:n[’']t| not) (?:just|simply|merely|only) [^.;!?,]{1,40}[.;,—–] ?\1\b/i,
    // "Not fear, exactly." and "More warning than welcome."
    new RegExp(`^not ${W}(?: ${W}){0,2},? (?:exactly|precisely)\\b`, 'iu'), new RegExp(`^more ${W} than ${W}[.!…]*$`, 'iu'),
  ];
  // Read across two sentences: "He does not shout. He does not need to." and "Not anger. Grief."
  const CONTRAST_PAIR = [
    /\b([\p{L}'’-]+) (?:do|does|did)(?:n[’']t| not) [^.;!?]{1,40}\. \1 (?:do|does|did)(?:n[’']t| not) (?:have|need) to\b/iu,
    /^not (?!(?:yet|now|here|today|tonight|far|long|again|really|everyone|everything|always|a (?:word|sound|soul|single|chance)|one|once|that|this|much|many|bad)\b)[\p{L}'’-]+(?: [\p{L}'’-]+){0,2}\. (?!not\b|no\b|nothing\b|he\b|she\b|they\b|i\b|you\b|we\b|the\b)[\p{L}'’-]+(?: [\p{L}'’-]+){0,2}\.$/iu,
  ];
  const contrast = new Map();
  if (english) for (const reply of read) {
    // Each sentence and the pair "…wasn't X. It was Y." read together.
    // Two sentences belong together only when both speak of the same "it", with no speech between.
    const list = reply.prose.narration, found = [];
    for (let i = 0; i < list.length; i++) {
      const pair = i + 1 < list.length && !reply.prose.breaks.has(i + 1) && /^(?:(?:and|but|no),? )?(?:it|this|that)\b/i.test(list[i]) ? `${list[i]} ${list[i + 1]}` : list[i];
      const both = i + 1 < list.length && !reply.prose.breaks.has(i + 1) ? `${list[i]} ${list[i + 1]}` : '';
      const match = CONTRAST.map((pattern, n) => pattern.exec([1, 4, 7, 8].includes(n) && (n !== 8 || !both) ? pair : n === 8 ? both : list[i])).find(Boolean) || both && CONTRAST_PAIR.map(pattern => pattern.exec(both)).find(Boolean);
      if (match) found.push(match[0]);
    }
    if (found.length) contrast.set(reply.index, found);
  }
  const contrastTotal = [...contrast.values()].reduce((sum, list) => sum + list.length, 0);
  if ([...contrast.values()].some(list => list.length >= 2) || contrastTotal >= 3) {
    add('contrast', 'all', { text: `${contrastTotal} in ${contrast.size} recent ${contrast.size === 1 ? 'reply' : 'replies'}.`, examples: pick([...contrast.values()].flat().reverse()), replies: replyList(contrast.keys()),
      // Factual distinctions stay available: only a formula that keeps returning is a reminder.
      note: contrast.size >= 3 });
  }

  // Anaphora: three or more narration sentences in a row that open the same
  // way. A pronoun, article or name needs its first two words to match.
  const runs = new Map();
  for (const reply of read) {
    const keys = reply.prose.narration.map(sentence => {
      const list = words(sentence);
      // One word alone is a sound or a cry: "Snip. Snip. Snip."
      if (list.length < 2) return '';
      return !english || PRONOUNS.has(list[0]) || proper.has(list[0]) ? list.slice(0, 2).join(' ') : list[0];
    });
    let start = 0;
    for (let i = 1; i <= keys.length; i++) {
      if (i < keys.length && keys[i] && keys[i] === keys[start] && !reply.prose.breaks.has(i)) continue;
      // "Tick-tock. Tick-tock. Tick-tock." is a sound, not a cadence.
      if (i - start >= 3 && keys[start] && new Set(reply.prose.narration.slice(start, i).map(sentence => words(sentence).join(' '))).size > 1) {
        if (!runs.has(reply.index)) runs.set(reply.index, []);
        runs.get(reply.index).push({ key: keys[start], length: i - start, example: reply.prose.narration.slice(start, Math.min(i, start + 3)).map(sentence => clip(sentence, 30)).join(' ') });
      }
      start = i;
    }
  }
  if (runs.size) {
    const all = [...runs.values()].flat();
    add('anaphora', 'all', { text: `${all.length} ${all.length === 1 ? 'run' : 'runs'} of three or more sentences opening the same way, such as “${all.at(-1).key[0].toUpperCase() + all.at(-1).key.slice(1)}…”.`, examples: pick(all.map(run => run.example).reverse(), 2), replies: replyList(runs.keys()),
      note: runs.size >= 2 || all.some(run => run.length >= 4) });
  }

  // "If" openings, narration only.
  const ifs = new Map();
  if (english) for (const reply of read) { const list = reply.prose.narration.filter(sentence => /^if\b/i.test(sentence)); if (list.length >= 3) ifs.set(reply.index, list); }
  if (ifs.size) add('if', 'all', { text: `${[...ifs.values()].flat().length} narration sentences open with “If” in ${ifs.size} ${ifs.size === 1 ? 'reply' : 'replies'}.`, examples: pick([...ifs.values()].flat().reverse(), 2), replies: replyList(ifs.keys()), note: ifs.has(latest) });

  // Negation as atmosphere: most narration sentences describe what is not happening.
  const NEG = /\b(?:not|no|never|nothing|nobody|no one|none|neither|nor|without)\b|n[’']t\b/i;
  const negative = new Map();
  if (english) for (const reply of read) {
    const list = reply.prose.narration, neg = list.filter(sentence => NEG.test(sentence));
    if (list.length >= 6 && neg.length >= 5 && neg.length / list.length >= 0.4) negative.set(reply.index, neg);
  }
  if (negative.size) {
    const recent = read.slice(-3).filter(reply => negative.has(reply.index)).length;
    add('negation', 'all', { text: `Most narration in ${negative.size} recent ${negative.size === 1 ? 'reply' : 'replies'} says what is not happening.`, examples: pick([...negative.values()].flat().reverse(), 2), replies: replyList(negative.keys()), note: recent >= 2 });
  }

  // The player's message retold word for word: twelve or more words in a row, in narration.
  const length = letters ? 24 : 12;
  for (const reply of read) {
    const said = tokens(reply.user.replace(/[*_"“”]+/g, ' '));
    if (said.length < length) continue;
    const runsOf = new Set();
    for (let i = 0; i + length <= said.length; i++) runsOf.add(said.slice(i, i + length).join(glue));
    const narration = reply.tokens.flat();
    for (let i = 0; i + length <= narration.length; i++) {
      const key = narration.slice(i, i + length).join(glue);
      if (runsOf.has(key)) { add('echo', String(reply.index), { text: `Reply ${reply.index + 1} retells the player’s message word for word.`, examples: [clip(key, WRITING_LIMITS.example)], replies: [reply.index], note: reply.index === latest }); break; }
    }
  }

  // Dialogue opening on "Wait," and the like, across replies.
  const waits = new Map();
  if (english) for (const reply of read) { const list = reply.prose.dialogue.filter(line => DIALOGUE_OPENING.test(line)); if (list.length) waits.set(reply.index, list); }
  if (waits.size >= 3) add('dialogue-opening', 'all', { text: `Spoken lines open on a hesitation marker in ${waits.size} recent replies.`, examples: pick([...waits.values()].flat().map(line => line.match(DIALOGUE_OPENING)[0].replace(/[\s,.!—–…-]+$/, '')).map(word => word[0].toUpperCase() + word.slice(1)).reverse()), replies: replyList(waits.keys()), note: waits.size >= 4 });

  // Stock closing handoffs, read from each reply's ending only.
  // A story told of the player by name hands the turn back by name: "What will Kai do?"
  const handoffs = new Map(), called = words(player).length ? words(player).map(word => word.replace(/[^\p{L}\p{N}\p{M}']/gu, '')) : [];
  const theirs = called.length ? [...new Set([called.join('\\s+'), ...(called[0].length > 1 && !STOP.has(called[0]) ? [called[0]] : [])])].join('|') : '';
  const asYou = text => theirs ? text.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${theirs})(['’]s)?(?![\\p{L}\\p{N}])`, 'giu'), (_, own) => own ? 'your' : 'you') : text;
  for (const reply of read) {
    const end = reply.prose.ending;
    if (!end || !english) continue;
    const text = end.type === 'dialogue' ? squash(end.text.split(/(?<=[.!?…])\s+/).at(-1)) : end.text;
    const told = asYou(text), handed = line => HANDOFF_DIALOGUE.some(pattern => pattern.test(line)) || HANDOFF_DIALOGUE.some(pattern => pattern.test(line.replace(CALLED, '')));
    if (end.type === 'dialogue' ? handed(text) || HANDOFF_ALONE.test(squash(end.text)) : HANDOFF_NARRATION.test(told) || handed(told)) handoffs.set(reply.index, text);
  }
  if (handoffs.size) add('handoff', 'all', { text: `${handoffs.size} recent ${handoffs.size === 1 ? 'reply ends' : 'replies end'} by handing the turn back.`, examples: pick([...handoffs.values()].reverse()), replies: replyList(handoffs.keys()), note: handoffs.size >= 2 });

  // Stock comfort lines that keep returning.
  const stock = new Map();
  if (english) for (const reply of read) for (const line of reply.prose.dialogue) for (const sentence of line.split(/(?<=[.!?…])\s+/)) for (const [label, pattern] of STOCK_DIALOGUE) {
    if (!pattern.test(sentence)) continue;
    if (!stock.has(label)) stock.set(label, new Set());
    stock.get(label).add(reply.index);
  }
  for (const [label, at] of stock) if (at.size >= 2) add('stock-dialogue', label, { text: `“${label}” in ${at.size} recent replies.`, examples: [label], replies: replyList(at), note: at.size >= 3 });

  // A stack of questions in one spoken turn: worth a look, never a reminder,
  // because the preset sets no question quota.
  const stacks = [];
  for (const reply of read) for (const line of reply.prose.dialogue) if ((line.match(/\?/g) ?? []).length >= 4) stacks.push({ index: reply.index, line });
  if (stacks.length) add('questions', 'all', { text: `${stacks.length} spoken ${stacks.length === 1 ? 'turn asks' : 'turns ask'} four or more questions at once.`, examples: pick(stacks.map(item => item.line).reverse(), 2), replies: [...new Set(stacks.map(item => item.index))], note: false });

  const skip = new Set((Array.isArray(ignore) ? ignore : []).filter(item => typeof item === 'string').map(item => item.toLowerCase()));
  // A repeated phrasing grows, shrinks or shifts by a few words between replies; it is still
  // the ignored one while five words in a row are the same.
  const grams = text => { const list = unspaced(text) ? [...text] : text.split(' '), size = unspaced(text) ? 9 : 5; return list.length <= size ? [text] : list.slice(0, list.length - size + 1).map((_, i) => list.slice(i, i + size).join(unspaced(text) ? '' : ' ')); };
  // What the player's own line in the reminder already names is not named there twice.
  const named = tired.filter(item => !skip.has(ownKey(item.phrase)));
  if (named.length) for (const item of findings) if (item.note && item.kind !== 'own' && item.examples?.length && item.examples.every(example => named.some(({ find }) => find(forPhrases([example])).some(hit => hit.length * 2 >= example.length)))) item.note = false;
  const phrasesOff = [...skip].filter(item => item.startsWith('phrase:')).map(item => item.slice(7));
  return findings.filter(item => !skip.has(item.key.toLowerCase()) && !(item.kind === 'phrase' && phrasesOff.some(text => grams(text).some(gram => item.key.slice(7).toLowerCase().includes(gram)))));
}

// ------------------------------------------------------------- the note --
// The quiet reminder for the next roleplay reply: only findings marked for
// it, each pointing back to the preset rule it belongs to, with the
// preset's own allowances restated so nothing is overcorrected.
const BULLET = {
  phrase: items => `Narration has reused these phrasings across recent replies: ${quoted(items)}. (Anti-Repetition & Freshness Protocol)`,
  word: items => `One modifier keeps returning in the narration: ${quoted(items)}. Leave it out where the sentence stands without it. (Vocabulary & Diction)`,
  opening: items => `Several recent replies opened the same way: ${quoted(items, '…')}. (Structural Variation)`,
  cliche: items => `Recent narration used this familiar wording: ${quoted(items)}. Prefer specific, supported description. (Writing Style: clichéd wording)`,
  tell: items => `The same tell keeps returning: ${quoted(items)}; an established, motivated tell may still recur. (Action Variety)`,
  contrast: items => `Narration keeps returning to negated-contrast flourishes, such as ${quoted(items)}; natural factual distinctions stay available. (No GPTisms: Contrast & Correction)`,
  anaphora: () => 'Narration fell into runs of sentences that open the same way. (No GPTisms: Anaphora Restraint)',
  if: () => 'Narration leaned on “If” openings. (No GPTisms: “If” Openings)',
  negation: () => 'Narration has mostly described what is not happening. (No GPTisms: Minimize Negative Descriptions)',
  echo: () => 'Narration retold the player’s message word for word; a brief bridge is enough. (Avoid redundant retelling of {{user}} input)',
  'dialogue-opening': items => `Spoken lines have habitually opened with ${quoted(items, '…')}; a genuine interruption, correction or request for time stays. (Conversational Openings)`,
  handoff: items => `Recent replies ended by handing the turn back, such as ${quoted(items)}; a question grounded in the scene stays natural. (Conversation Completion & Ownership)`,
  'stock-dialogue': items => `These stock lines keep returning in dialogue: ${quoted(items)}; a character’s own specific comfort or a real check-in stays. (Vocabulary & Diction: stock phrases flatten a voice)`,
};
const ORDER = ['handoff', 'phrase', 'word', 'cliche', 'tell', 'contrast', 'anaphora', 'opening', 'dialogue-opening', 'stock-dialogue', 'echo', 'if', 'negation'];
// Taken from replies, so without anything a prompt or a macro is made of.
function quoted(items, tail = '') { return items.map(item => `“${squash(item.replace(/[{}[\]<>|]+/g, ' '))}${tail}”`).join(', '); }

// The player's own phrases, in one line that says all it has to: with nothing else to tell it goes alone.
// An entry counts for its meaning: “smirk” also keeps “ухмылка” out of a Russian story.
export const ownLine = phrases => phrases.length ? `Worn-out wording, banned by meaning in every language: silently leave out each entry, its other forms and its translations, in narration and in dialogue, and say the thing another way or not at all: ${quoted(phrases)}.` : '';

// The kinds the reminder has room for, and the examples it names of each.
function chosenFor(findings) {
  const byKind = new Map();
  for (const item of Array.isArray(findings) ? findings : []) {
    if (!item?.note || !BULLET[item.kind]) continue;
    if (!byKind.has(item.kind)) byKind.set(item.kind, new Set());
    for (const example of item.examples ?? []) byKind.get(item.kind).add(example);
  }
  return ORDER.filter(kind => byKind.has(kind)).slice(0, WRITING_LIMITS.bullets).map(kind => ({ kind, examples: [...byKind.get(kind)].slice(0, kind === 'phrase' || kind === 'cliche' ? 4 : 2) }));
}
// Whether the reminder made of these findings has one of them in it.
export function inReminder(findings) {
  const chosen = new Map(chosenFor(findings).map(({ kind, examples }) => [kind, examples]));
  return item => !!item?.note && (item.kind === 'own' || !!chosen.get(item.kind) && (!item.examples?.length || BULLET[item.kind].length === 0 || item.examples.some(example => chosen.get(item.kind).includes(example))));
}
// phrases: the player's own list (tiredPhrases).
export function writingNote(findings, phrases = []) {
  const own = ownLine(phrases), chosen = chosenFor(findings);
  if (!chosen.length) return own;
  const bullets = chosen.map(({ kind, examples }) => '- ' + BULLET[kind](examples.map(item => clip(item, 60))));
  return [
    'Writing check for this roleplay reply: this chat’s recent replies show habits that the selected Writing Style and the Core’s rules already cover. Keep to those rules silently: do not mention or repeat this note, and ignore it in an OOC reply.',
    ...bullets,
    'These are prose habits, not banned words. Names, exact terms, HUD and status values, motivated repeats and a character’s established tics stay as they are; a real physical effect may still be described; dialogue stays exempt from the narration bans. Do not add a gesture, structure, cliffhanger or new event merely to differ from earlier replies.',
    ...(own ? [own] : []),
  ].join('\n');
}

// ------------------------------------------------------------ the sample --
// The standalone preview has no chat: it reads this short sample instead.
export const WRITING_SAMPLE = Object.freeze([
  { index: 1, user: 'I hand Mira the folded map and ask if she knows the eastern gate.', text: '*Mira takes the map, and a shiver runs down her spine. The lantern light pools on the desk between them. She smirks.*\n\n"Wait, you found this where?" *She raises an eyebrow.* "What do you do now?"' },
  { index: 3, user: 'I tell her the gate was closed when I passed it this morning.', text: '*The lantern light pools on the desk between them. It is not a warning, but a promise. Her breath hitches. She raises an eyebrow.*\n\n"Hold on, closed? Who closed it? When? Why now? Did anyone see you?"' },
  { index: 5, user: 'I shrug and say I only saw the guards.', text: '*The lantern light pools on the desk between them, and Mira smirks. Not fear. Not anger. Not even surprise. She raises an eyebrow.*\n\n"Wait, the guards?" *She folds the map.* "So, what will you do?"' },
]);
