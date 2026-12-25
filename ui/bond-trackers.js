// The trackers of Bonds: what each one measures, so the story knows when to move it. Every name
// says how one character feels about the player; a name that is no feeling ("Green") says nothing,
// so its meaning is written in the tracker editor. {you} stands for the player.
const MEANINGS = {
  affection: 'how fond they are of {you}', love: 'how deeply they love {you}', romance: 'how romantic their feelings for {you} are',
  'romantic interest': 'how romantically drawn to {you} they are', infatuation: 'how smitten they are with {you}', attraction: 'how drawn to {you} they are',
  desire: 'how much they want {you}, romantically or physically', lust: 'how much they want {you} physically', longing: 'how much they miss {you} when apart',
  trust: 'how far they rely on {you} and take {you}’s word', faith: 'how firmly they believe in {you}', confidence: 'how sure they are of {you}’s abilities',
  respect: 'how highly they regard {you}', admiration: 'how much they look up to {you}', awe: 'how overwhelmed they are by {you}', approval: 'how much they agree with {you}’s choices',
  reputation: 'how well they think of {you}’s name and deeds', influence: 'how much {you}’s word sways them', loyalty: 'how firmly they stand by {you}, even at a cost',
  devotion: 'how much of themselves they would give for {you}', obedience: 'how readily they follow {you}’s orders', submission: 'how far they yield to {you}', dominance: 'how much control over {you} they try to hold',
  friendship: 'how close a friend they consider {you}', closeness: 'how near to {you} they feel', bond: 'how strong the tie they feel to {you} is', intimacy: 'how much of their private self they share with {you}',
  familiarity: 'how well they feel they know {you}', openness: 'how freely they speak their mind to {you}', honesty: 'how truthful they are with {you}', comfort: 'how at ease they are around {you}', understanding: 'how understood by {you} they feel',
  gratitude: 'how much they feel they owe {you} thanks', debt: 'how much they feel they owe {you}', sympathy: 'how much they feel for {you}', pity: 'how sorry for {you} they are', compassion: 'how much {you}’s pain moves them',
  care: 'how much {you}’s wellbeing matters to them', concern: 'how worried about {you} they are', worry: 'how worried about {you} they are', protectiveness: 'how strongly they want to keep {you} safe',
  curiosity: 'how much they want to find out about {you}', interest: 'how much of their attention goes to {you}', amusement: 'how entertaining they find {you}', patience: 'how much more of {you} they can take', tolerance: 'how much of {you} they put up with', forgiveness: 'how far they have forgiven {you}',
  tension: 'how strained things are between them and {you}', 'sexual tension': 'how charged with unspoken desire things are between them and {you}', fear: 'how afraid of {you} they are', intimidation: 'how threatened by {you} they feel', nervousness: 'how nervous they are around {you}', anxiety: 'how uneasy they are around {you}',
  wariness: 'how guarded they are around {you}', suspicion: 'how much they suspect {you} of hiding or plotting something', distrust: 'how little they believe {you}', doubt: 'how unsure of {you} they are',
  grudge: 'how much they hold against {you} for what was done to them', resentment: 'how bitter toward {you} they are', anger: 'how angry with {you} they are', irritation: 'how annoyed with {you} they are', annoyance: 'how annoyed with {you} they are', frustration: 'how frustrated with {you} they are',
  hatred: 'how much they hate {you}', hate: 'how much they hate {you}', hostility: 'how ready they are to act against {you}', contempt: 'how far beneath them they consider {you}', disgust: 'how repelled by {you} they are', dislike: 'how much they dislike {you}',
  revenge: 'how badly they want to get back at {you}', vengefulness: 'how badly they want to get back at {you}', hurt: 'how wounded by {you} they feel', betrayal: 'how betrayed by {you} they feel', disappointment: 'how let down by {you} they feel',
  jealousy: 'how jealous they are of whoever has {you}’s attention', envy: 'how much they begrudge {you} {you}’s luck and life', possessiveness: 'how much they want {you} for themselves', obsession: 'how much of their thinking turns around {you}', dependence: 'how much they need {you} to get by',
  rivalry: 'how strongly they want to outdo {you}', competitiveness: 'how strongly they want to outdo {you}', guilt: 'how guilty toward {you} they feel', shame: 'how ashamed they are in front of {you}', regret: 'how much they regret what they did to {you}',
  embarrassment: 'how flustered they are around {you}', shyness: 'how shy around {you} they are', happiness: 'how happy they are with {you}', sadness: 'how sad they are because of {you}', stress: 'how strained they are because of {you}',
};
export const TRACKER_NAMES = Object.freeze(Object.keys(MEANINGS).map(name => name[0].toUpperCase() + name.slice(1)).sort());

const plain = label => String(label ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// What a tracker with this name measures, or '' for a name that says nothing by itself.
// "Secret jealousy" is a kind of jealousy, so it explains itself as well.
export function meaningOf(label) {
  const name = plain(label);
  if (Object.hasOwn(MEANINGS, name)) return MEANINGS[name];
  return name.split(' ').some(word => Object.hasOwn(MEANINGS, word)) ? `how strong their ${name} toward {you} is` : '';
}
// A stranger may well begin high on these: they say how somebody is, what they have heard, or how a
// first meeting feels. High on any other tracker, somebody has a past with the player.
const AT_FIRST_SIGHT = new Set('curiosity interest amusement attraction patience tolerance openness honesty comfort confidence happiness sadness stress shyness nervousness anxiety embarrassment wariness suspicion distrust doubt irritation annoyance respect awe admiration approval reputation influence intimidation obedience submission dominance competitiveness'.split(' '));
export const tellsPast = label => !plain(label).split(' ').some(word => AT_FIRST_SIGHT.has(word));
// The author's own words about the player ("how envious they are of me") name the player as well.
// "me" is a word of other languages too, there before a verb: "cuánto me odia" stays as it is.
const ENGLISH = /(?:^|\s)(?:how|what|the|they|their|them|much|towards?|whether|with|of|is|are|for|about)(?=\s|$)/i;
const named = (text, name) => text.replace(/\{you\}’s|\{\{user\}\}(?:'|’)s|\b(?:your|my)\b/gi, () => `${name}’s`).replace(/\{you\}|\{\{user\}\}|\byou\b/gi, () => name)
  .replace(ENGLISH.test(text) ? /(?<![\p{L}\p{M}])me(?![\p{L}\p{M}])/giu : /(?<![\p{L}\p{M}])me(?=\s*(?:$|[.,;!?)]))/giu, () => name);
const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
export const isClear = field => !!(clean(field?.about) || meaningOf(field?.label));
// For the story, with the player's name in it.
export function meaningFor(field, name) {
  return named(clean(field.about) || meaningOf(field.label) || `how strong their “${field.label}” toward {you} is`, name);
}
// For the page, which speaks to the player.
export const meaningShown = field => clean(field.about).replace(/\{\{user\}\}(?:'|’)s/gi, 'your').replace(/\{\{user\}\}/gi, 'you') || meaningOf(field.label).replaceAll('{you}’s', 'your').replaceAll('{you}', 'you');

// A name the story can write in a line such as "Mira.Jealousy: +1 (why)", or why it cannot.
const TAKEN = new Set(['known', 'start', 'starting', 'starts at', 'history', 'first impression', 'name', 'field', 'major', 'unforgivable', 'standing', 'recent']);
export function nameProblem(label) {
  if (!/^\p{L}[\p{L}\p{M}' -]*$/u.test(label)) return `${label} needs a name of letters only, with spaces or hyphens between words.`;
  if (label.length > 38) return `${label.slice(0, 20)}… is too long. Use up to 38 letters.`;
  return TAKEN.has(plain(label)) ? `${label} already means something else in Bonds. Pick another name.` : '';
}
