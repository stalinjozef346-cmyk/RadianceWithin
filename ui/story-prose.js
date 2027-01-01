// Reading one story reply as prose: narration on one side, speech on the other,
// and everything that is neither (status panels, cards, lists, headings, code,
// a model's own thinking) left out. Used by the writing check.
export const squash = text => String(text ?? '').replace(/\s+/g, ' ').trim();
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/, NO_SPACES = /[\u3040-\u30ff\u3400-\u9fff]/;
export const words = text => String(text).toLowerCase().replace(/[’]/g, "'").match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:'[\p{L}\p{M}]+)?/gu) ?? [];
// Whether a text is written without spaces between words, as Japanese and Chinese are.
export const unspaced = text => { const letters = String(text).match(/\p{L}/gu)?.length ?? 0; return letters > 0 && (String(text).match(/[\u3040-\u30ff\u3400-\u9fff]/g)?.length ?? 0) / letters > 0.4; };

// Whether words (see above) are English ones. A terse text ("*smirks, ears twitching*") has few of
// the little words, so it takes signs of another language (at least so many) to say no.
const ENGLISH = new Set("the and of to is his with it you she he that from for my your what not this are they them have been their there into out don't it's you're i'm just".split(' '));
const OTHER = new Set('de la le les el los las que und der das ist nicht ein eine sie een het och att det inte som nie się jest jak na że il di che non per un une des est dans pas os um uma não ja ik van op zu den dem mit auf'.split(' '));
export function readsEnglish(said, least = 0) {
  const own = said.filter(word => ENGLISH.has(word)).length, other = said.filter(word => OTHER.has(word) || /[^\x00-\x7f]/.test(word)).length;
  return own * 1.5 >= other || other < least;
}
// Of a few words that could be any language's, this says no.
export const surelyEnglish = said => said.some(word => ENGLISH.has(word)) && readsEnglish(said);

// ------------------------------------------------------------- markup --
// Takes out ranges of a text, each leaving a line break.
function cut(text, ranges) {
  let result = '', at = 0;
  for (const { start, end } of ranges.sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (start < at) { at = Math.max(at, end); continue; }
    result += `${text.slice(at, start)}\n`; at = end;
  }
  return result + text.slice(at);
}
export function withoutComments(text) {
  const found = [];
  for (let from = 0; ;) {
    const start = text.indexOf('<!--', from);
    if (start < 0) break;
    const end = text.indexOf('-->', start + 4);
    // A reply that was cut off inside its hidden blocks ends there.
    found.push({ start, end: end < 0 ? text.length : end + 3 });
    if (end < 0) break;
    from = end + 3;
  }
  return found.length ? cut(text, found) : text;
}
const TAG = /<(\/?)([A-Za-z][\w-]*)((?:\s[^<>]*)?)>/g;
const THINKING = /^(?:think|thinking|thoughts?|thought[_-]process|reasoning|analysis|cot|chain[_-]of[_-]thought|scratchpad|reflection|planning|inner[_-]monologue)$/;
const PANEL = new Set('div table details section aside pre code style script ul ol dl figure center fieldset nav header footer svg button form'.split(' '));
const INLINE = new Set('font b i em strong u s q p br hr span small big sub sup mark a img li td tr th tbody thead summary'.split(' '));
// A reply can stand in one of these as a whole, for its color or font.
const WRAPPER = new Set(['div', 'section', 'center']);
const PROSE = new Set('story content narration narrative prose text output response reply scene main article body html'.split(' '));
// Cards and panels go whole, with what is in them; tags around the story itself, and
// those that only dress up a word, go alone.
function withoutPanels(text) {
  const open = [], found = [];
  for (const match of text.matchAll(TAG)) {
    const name = match[2].toLowerCase(), end = match.index + match[0].length;
    if (INLINE.has(name) || PROSE.has(name) || match[3].endsWith('/')) continue;
    if (!match[1]) { open.push({ name, start: match.index }); if (open.length > 200) open.shift(); continue; }
    const at = open.map(item => item.name).lastIndexOf(name);
    if (at < 0) { if (THINKING.test(name)) found.push({ start: 0, end, name }); continue; }
    found.push({ start: open[at].start, end, name }); open.length = at;
  }
  // Thinking that never ended takes the rest with it.
  for (const item of open) if (THINKING.test(item.name)) found.push({ start: item.start, end: text.length, name: item.name });
  const bare = value => value.replace(/<br\s*\/?>|<\/?p>/gi, '\n').replace(TAG, ' ');
  if (!found.length) return bare(text);
  const upto = new Uint32Array(text.length + 1);
  for (const match of text.matchAll(/\p{L}/gu)) upto[match.index + 1] = 1;
  for (let i = 1; i <= text.length; i++) upto[i] += upto[i - 1];
  const share = item => (upto[item.end] - upto[item.start]) / (upto[text.length] || 1);
  // A tag around the reply holds the story: an unknown one from half of it on.
  const out = found.filter(item => THINKING.test(item.name) || (WRAPPER.has(item.name) ? share(item) < 0.8 : PANEL.has(item.name) || share(item) < 0.5));
  const rest = bare(cut(text, [...out]));
  // Each paragraph in a box of its own.
  return /\p{L}/u.test(rest) || !out.every(item => WRAPPER.has(item.name)) ? rest : bare(text.replace(/<\/?(?:div|section|center)\b[^<>]*>/gi, '\n'));
}

// -------------------------------------------------------------- lines --
const QUOTES = '"“”„«»「」『』';
const HAS_QUOTE = new RegExp(`[${QUOTES}]`);
// Where a line stops being a label: its first colon that is no part of 18:30.
function colonAt(line) {
  for (let at = 0; at < line.length && at <= 60; at++) if ((line[at] === ':' || line[at] === '：') && at > 0 && !(/\d/.test(line[at - 1]) && /\d/.test(line[at + 1] ?? ''))) return at;
  return -1;
}
const endsLikeSentence = line => /[.!?…。！？]["”’»」』)\]*_~]*$/.test(line) && !/\b[ap]\.?\s?m\.$/i.test(line);
const LEAD = /^(?:[•·▸►▪■□●○◆◇❖◈◉★☆✦✧✿❀♡♥➤➔※⟡→|│┃║╔╚╠╭╰╒└├┌═─☰【〔\uFE0F\u200D]|\p{Extended_Pictographic})/u;
const CUTS = /\s(?:[→⟶➔➜➤»›▸▶|┃│·•∙]|-+>)\s/u;
const STARTS_SENTENCE = /^(?:the|an?|this|that|there|then|it|he|she|they|you|we|i|his|her|their|your|my|our|its|one|only|at|in|on|by|for|from|with|and|but|or|so|as|when|what|who|where|how|if|no|not|now)\s/i;
// Bars, "+5 XP", "Name = Mira", "A) Attack", "Status:".
const TRACKER = /[▓░█▒▰▱]{2}|^[+−-]\d+\s|^[A-H]\)\s|^[\p{L} ]{1,30} = \S|^\p{Lu}\p{L}*(?:\s?[&/]\s?\p{L}+)*[:：]$/u;
const SCENE_NUMBER = /^(?:day|night|week|year|turn|chapter|scene|part|act|session|episode)\s+[\dIVX]+\b/i;
const STATUS = /^(?:(?:current|inner|physical|mental) )?(?:status|mood|locations?|place|setting|time|date|day|weather|outfit|cloth(?:es|ing)|wearing|health|hp|mp|mana|stamina|energy|condition|state|position|posture|inventory|items?|gold|thoughts?|feelings?|emotions?|relationships?|affection|trust|quests?|objectives?|goals?|stats?|level|notes?|summary)$/i;
const TIME_OF_DAY = /\b(?:dawn|morning|noon|midday|afternoon|dusk|evening|night|midnight)\b/i, SOMEONE = /\b(?:i|he|she|they|we|you|it)\b/i;
// "Mira hesitates: the door is open." has a verb before its colon, "Current mood:" none.
const TOLD = /\s\p{Ll}{2,}(?:s|ed)$/u;
// "- Пойдём, - сказала она.": hyphens can set speech apart as dashes do.
const HYPHEN_SPEECH = /^\*?-\s+\S.*[,.!?…]\s-\s\S/u;
// A status line, a heading of a scene, an entry of a list. Never a line of the story.
function aside(line) {
  const plain = line.replace(/[*_~`]+/g, '').trim();
  if (!plain) return true;
  if (/^(?:>|#|\||\[\/?[A-Za-z]|[-=_*~]{3,}$)/.test(line) || /^[╔╚╠╭╰╒└├┌║┃│]/.test(plain) || /^【[^】]*】$/.test(plain)) return true;
  // "* Outfit: …", "- Go to the mill", "1. Ask Rem": a list. "* She waits. *" is narration.
  if ((/^\*\s+\S/.test(line) && !line.endsWith('*')) || (/^(?:[-+]|\d{1,2}[.)])\s+\S/.test(plain) && !HYPHEN_SPEECH.test(plain))) return true;
  const lead = LEAD.test(plain), sentence = endsLikeSentence(plain);
  // "The tavern common room, late evening, light rain outside"
  if (!sentence && plain.length < 120 && plain.includes(',') && TIME_OF_DAY.test(plain) && !SOMEONE.test(plain) && !HAS_QUOTE.test(plain)) return true;
  if (TRACKER.test(plain) || (!sentence && SCENE_NUMBER.test(plain))) return true;
  if (LEAD.test(plain) && !sentence && (!HAS_QUOTE.test(plain) || CUTS.test(plain))) return true;
  if (!sentence && !HAS_QUOTE.test(plain) && (CUTS.test(plain) || /\b\d+\s?\/\s?\d+\b/.test(plain) || /^[(\[〔].*[)\]〕]$/.test(plain))) return true;
  const at = colonAt(plain);
  if (at < 0) return false;
  const label = plain.slice(0, at).replace(LEAD, '').trim(), value = plain.slice(at + 1).trim();
  if (!label || label.length > 40 || /[.!?…,;"“”«»„]/.test(label) || label.split(/\s+/).length > 5) return false;
  const spoken = HAS_QUOTE.test(value), flowing = /[.!?…]\s+\p{Lu}/u.test(value);
  if (STATUS.test(label)) return !spoken || lead || /\bthoughts?$/i.test(label) || /^(?:\*\*|__)/.test(line);
  // **Mira:** *She nods.* "Hello.": a script, whose name is taken off below.
  if (spoken || /^[^:：]*[:：](?:\*\*|__)?\s*\*(?!\*)/.test(line)) return lead && HAS_QUOTE.test(value[0]);
  if (lead || /^(?:\*\*|__)[^*_]+(?:[:：]\s*(?:\*\*|__)|(?:\*\*|__)\s*[:：])/.test(line)) return value ? !(lead && flowing && sentence) : !sentence;
  // A single asterisk opens narration, and what is said after a colon is speech.
  if (/^\*(?!\*)/.test(line) || !value || value[0] === '‘') return false;
  return !(flowing || (sentence && (STARTS_SENTENCE.test(label) || TOLD.test(label))));
}
function storyLines(text) {
  const kept = [], hyphens = text.split('\n').some(line => HYPHEN_SPEECH.test(line.trim()));
  let fenced = false;
  for (const raw of text.split('\n')) {
    let line = raw.trim();
    if (/^(?:```|~~~)/.test(line)) { fenced = !fenced; continue; }
    // Where speech is set apart by hyphens, a line with nothing but speech is no entry of a list.
    if (hyphens && /^-\s+\p{Lu}.*[.!?…]$/u.test(line) && !HYPHEN_SPEECH.test(line)) line = `—${line.slice(1)}`;
    if (fenced || !line || aside(line.slice(0, 2000))) { kept.push(''); continue; }
    // **Mira:** "Hello." in a script: the name is a label.
    line = line.replace(/^\**\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*)?[:：]\**\s*(?=["“„«「『]|\*(?!\*))/u, '');
    // An inch mark is not a quote; a speech running on over paragraphs opens each one
    // without closing it, so the line's speech ends with the line.
    const count = mark => line.split(mark).length - 1;
    if (count('"') % 2 === 1) line = line.replace(/(\d)"(?=\s|\p{P}|$)/u, '$1″');
    if (count('"') % 2 === 1 && /^\*?\s*"/.test(line)) line += '"';
    if (count('“') > count('”') && !line.includes('„')) line += '”';
    kept.push(line);
  }
  return kept.join('\n');
}

// ------------------------------------------------------------- speech --
const PAIRS = [/„([^„“”"\n]{1,4000})[“”"]/, /“([^“”]{1,4000})”/, /"([^"\n]{1,4000})"/, /「([^「」]{1,4000})」/, /『([^『』]{1,4000})』/];
// 'Come with me,' she said. The mark at the end stands behind a comma or a full stop.
const STRAIGHT = /(?<![\p{L}\p{N}])'((?:[^'\n]|(?<=\p{L})'(?=\p{L})){1,4000}(?<=[,.!?…—–-]))'(?!\p{L})/;
// Which marks set speech apart differs by language and by habit.
function speechMarks(body) {
  const list = [...PAIRS], first = body.indexOf('«'), other = body.indexOf('»');
  if (first >= 0 || other >= 0) list.push(other >= 0 && (first < 0 || other < first) ? /»([^«»]{1,4000})«/ : /«([^«»]{1,4000})»/);
  if (!body.includes('“') && !body.includes('„') && body.includes('”')) list.push(/”([^”\n]{1,4000})”/);
  if (!/["“”„«»]/.test(body)) list.push(/(?<![\p{L}\p{N}])‘((?:[^‘’\n]|’(?=\p{L})){1,4000})’(?!\p{L})/, STRAIGHT);
  return new RegExp(list.map(item => item.source).join('|'), 'gu');
}
const SPOKEN = '‖';
// "— Nie wiem — mówi Rem." and "—Ven —dijo ella—. Quédate."
// A dash inside what is said: in Russian the words around a speech end in a mark before the dash
// («— Маяк — это не просто башня, — сказала она.»).
const INNER_DASH = /(?<=[\p{Script=Cyrillic}\p{N}»]\s)[—–-](?=\s)/gu;
const DASHES = /\s[—–]\s|\s[—–](?=\p{L})|[—–](?=[.,;:]?(?:\s|$))/u;
// "*She nods.* I am not angry.": narration in asterisks and speech left bare. A thought in
// italics between plain paragraphs, or a word that is only stressed, does not make it so.
function bareSpeech(body) {
  if (HAS_QUOTE.test(body) || /(?<!\p{L})‘/u.test(body) || new RegExp(STRAIGHT.source, 'u').test(body)) return false;
  let starred = 0, bare = 0, mixed = 0, rows = 0;
  for (const line of body.split('\n')) {
    let acts = 0;
    const rest = line.replace(/(^|[.!?…~]\s*)\*([^*]+)\*/g, (match, before, act) => { acts += act.length; return before; });
    const left = rest.match(/\p{L}/gu)?.length ?? 0;
    starred += acts; bare += left;
    if (acts) { rows++; if (left) mixed++; }
  }
  const share = starred / (starred + bare || 1);
  return bare > 0 && (/^\s*\*/.test(body) ? share >= .15 && (mixed > 0 || rows > 1) : share >= .35 && mixed > 0);
}
// A reply's narration sentences and dialogue spans, in order. Markdown emphasis is only
// formatting. breaks: the sentences that come right after speech, so that no row of
// them runs across it. first: whether the reply opens on narration or on speech.
export function readProse(text) {
  const body = storyLines(withoutPanels(withoutComments(String(text ?? '').replace(/\r\n?/g, '\n'))));
  const dialogue = [], spoken = said => { const plain = squash(said.replace(/\*+/g, '')).replace(/^[.,;:]\s/, ''); if (!plain) return '\n'; dialogue.push(plain); return `\n${SPOKEN}\n`; };
  let masked = body.replaceAll(SPOKEN, ' ');
  const starred = masked.replace(/\*\*+/g, '');
  if (bareSpeech(starred)) masked = starred.split('\n').map(line => line.split(/(\*[^*]+\*)/).map(part => /^\*.*\*$/.test(part) ? part : /\p{L}/u.test(part) ? spoken(part) : part).join('')).join('\n');
  else {
    masked = masked.replace(speechMarks(masked), (match, ...found) => spoken(found.find(item => typeof item === 'string') ?? ''));
    // "— Nie wiem — mówi Rem. — Chodź.": speech and narration take turns.
    masked = masked.split('\n').map(line => /^\*?[—–]\s*\S/.test(line) || HYPHEN_SPEECH.test(line) ? line.replace(/^\*?[—–-]\s*/, '').replace(INNER_DASH, '‒').split(/[—–]/.test(line) ? DASHES : /\s-\s/).map((part, n) => n % 2 ? part : spoken(part)).join('\n') : line).join('\n');
  }
  const narration = [], breaks = new Set();
  let spoke = false, first = '', tag = false;
  for (const part of masked.replace(/\*{1,3}|_{2,}/g, ' ').split('\n')) {
    if (part.trim() === SPOKEN) { spoke = true; tag = false; first ||= 'dialogue'; continue; }
    const clean = squash(part);
    if (!/[\p{L}\p{N}]/u.test(clean)) continue;
    first ||= 'narration';
    if (spoke) breaks.add(narration.length);
    // "she asks." after the last words spoken still leaves the reply ending on them.
    tag = spoke && words(clean).length <= 4 && !clean.endsWith('?');
    spoke = false;
    for (const sentence of clean.split(NO_SPACES.test(clean) ? /(?<=[.!?…。！？][”’)\]]?)\s*(?=\S)/u : /(?<=[.!?…][”’)\]]{0,3})\s+(?=\S)/u)) if (words(sentence).length) narration.push(squash(sentence));
  }
  const last = !narration.length || spoke || tag ? dialogue.at(-1) : null;
  const ending = last ? { type: 'dialogue', text: last } : narration.length ? { type: 'narration', text: narration.at(-1) } : null;
  return { narration, dialogue, breaks, first, ending };
}

// ------------------------------------------------------------- whether --
// An OOC reply is plain assistant text, or carries an explicit marker.
const OOC_MARK = /^[\s*_~`]*(?:\(\(|[[({<]?\s*OOC\b|\/\/)/i;
export const isOocText = text => OOC_MARK.test(String(text ?? '').slice(0, 200));
// A message that is out of character as a whole. "((OOC: shorter please)) I open the door." plays on.
export function isOocOnly(text) {
  const said = String(text ?? '').trim();
  if (!isOocText(said)) return false;
  const rest = said.replace(/^[\s*_~`]*(?:\(\([\s\S]*?\)\)|\[\[[\s\S]*?\]\]|\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}|<ooc>[\s\S]*?<\/ooc>|\/\/[^\n]*(?:\n|$))[\s*_~`]*/i, '');
  return rest === said || isOocText(rest) || words(rest).length < 2;
}
export function isStoryText(text) {
  const t = String(text ?? '');
  if (isOocText(t)) return false;
  if (/\*[^*\n]{2,}\*/.test(t) || /["“«„「『»”][^"“”«»„「」『』\n]{2,}["”“»」』«]/.test(t)) return true;
  // Plain prose, or speech set apart by dashes or single quotes.
  return /^\s*[—–]\s*\p{L}/mu.test(t) || /(?<!\p{L})‘[^‘’\n]{2,}/u.test(t) || new RegExp(STRAIGHT.source, 'u').test(t) || t.split('\n').some(line => HYPHEN_SPEECH.test(line)) || words(t.slice(0, 4000)).length >= 40 || (CJK.test(t) && t.length >= 80);
}
