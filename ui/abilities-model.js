// Abilities: the player's spells, sword arts and other unique powers, so the
// story model knows what each one does, what it costs, its pros,
// drawbacks and limitations, and who in the story knows about it. Abilities are the player's
// own: only the player knows one until the story or the author reveals it.
//
// Stored per chat workspace as `abilities.items`. Story replies may report a
// new ability, a reveal, a change or a loss in a hidden <Abilities_Update>
// block; this module reads those lines and projects them over the stored list
// the way World State and Bonds do (see docs/abilities.md). Nothing here
// touches the DOM, so the same code runs in the workspace and in the host.
import { BLOCK_PLACEMENT, locateHiddenBlocks, plainWidth, replyKey, takenIn } from './reply-blocks.js';
import { validEmbeddedPortrait } from './portrait-model.js';
import { isPlayerName, sameItem, sameName } from './world-model.js';
import { byShorterName, namedBlocks, nameBook, otherAlphabet } from './story-names.js';
import { readsEnglish } from './story-prose.js';
import { isPlace } from './message-place.js';
import { bareRow, saysNoNews } from './loose-lines.js';

export const ABILITIES_KEY = /^a[0-9a-f]{16}$/;
export const ABILITIES_ABSORBED_MAX = 20000;
export const ABILITY_LIMITS = Object.freeze({
  items: 60, name: 80, type: 40, level: 40, does: 1200, field: 600, known: 24, knownName: 80,
  history: 12, reason: 200, image: 60000, images: 1200000, ops: 32, prompt: 9000, lore: 240, uses: 99999, when: 60,
});
// Every text an ability has, in the order the page and the model read them.
export const ABILITY_TEXT = Object.freeze([
  ['does', 'What it does'], ['pros', 'Pros'], ['drawbacks', 'Drawbacks'], ['cost', 'Cost'], ['limits', 'Limitations'],
]);
export const ABILITY_TYPES = Object.freeze(['Spell', 'Barrier', 'Aura', 'Blessing', 'Curse', 'Sword art', 'Technique', 'Passive', 'Ritual']);
const HISTORY_KINDS = ['learned', 'revealed', 'changed', 'lost', 'regained', 'edited', 'lore'];

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const squash = text => String(text ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/[ \t]+/g, ' ').trim();
const line = text => squash(text).replace(/\s*\n\s*/g, ' ');
const clip = (text, max) => { const value = squash(text); return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value; };
// Several lines (one pro per line) stay as lines; blank lines go.
const lines = (text, max) => clip(String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map(squash).filter(Boolean).join('\n'), max);
const fold = text => line(text).toLowerCase().replace(/^(?:the|a|an)\s+/, '');
const words = text => fold(text).split(/[^\p{L}\p{N}'-]+/u).filter(Boolean);
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
export const newAbilityId = (taken = []) => { let id; do id = `ab_${Math.random().toString(36).slice(2, 10)}`; while (taken.includes(id)); return id; };
// The same id every time a story report is read, so the page can find the ability again.
export function storyAbilityId(seed, taken = []) {
  const hash = start => { let h = start >>> 0; for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16).padStart(8, '0'); };
  const base = `ab_s${hash(2166136261)}${hash(0x9747b28c)}`;
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}_${n}`;
  return id;
}

// ---------------------------------------------------------------- stored --
function fail(strict, path, expected) { if (strict) throw new TypeError(`Invalid workspace value at ${path}: expected ${expected}.`); }
const text = (item, key, max, path, strict, multi = false) => {
  if (item[key] === undefined || item[key] === null) return '';
  if (typeof item[key] !== 'string') { fail(strict, `${path}.${key}`, 'text'); return ''; }
  return multi ? lines(item[key], max) : clip(line(item[key]), max);
};
function normalizeHistory(value, path, strict) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) { fail(strict, path, 'a list'); return []; }
  const result = [];
  for (const [index, entry] of value.slice(-ABILITY_LIMITS.history).entries()) {
    if (!isRecord(entry) || !HISTORY_KINDS.includes(entry.kind)) { fail(strict, `${path}.${index}`, 'a history entry'); continue; }
    const item = { kind: entry.kind, text: clip(typeof entry.text === 'string' ? entry.text : '', ABILITY_LIMITS.reason) };
    if (isPlace(entry.at)) item.at = entry.at;
    if (typeof entry.reason === 'string' && entry.reason.trim()) item.reason = clip(entry.reason, ABILITY_LIMITS.reason);
    result.push(item);
  }
  return result;
}
function normalizeKnown(value, path, strict) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) { fail(strict, path, 'a list of names'); return []; }
  const result = [];
  for (const name of value) {
    if (typeof name !== 'string' || !line(name)) { fail(strict, path, 'names'); continue; }
    const clean = clip(line(name), ABILITY_LIMITS.knownName);
    if (!result.some(other => sameName(other, clean))) result.push(clean);
    if (result.length >= ABILITY_LIMITS.known) break;
  }
  return result;
}
export function normalizeAbility(item, path = 'ability', strict = false) {
  if (!isRecord(item)) { fail(strict, path, 'an ability'); return null; }
  const name = typeof item.name === 'string' ? clip(line(item.name), ABILITY_LIMITS.name) : '';
  if (!name) { fail(strict, `${path}.name`, 'a name'); return null; }
  const id = safeId(item.id) ? item.id : (fail(strict, `${path}.id`, 'an identifier'), newAbilityId());
  const ability = {
    id, name,
    type: text(item, 'type', ABILITY_LIMITS.type, path, strict),
    level: text(item, 'level', ABILITY_LIMITS.level, path, strict),
    does: text(item, 'does', ABILITY_LIMITS.does, path, strict, true),
    pros: text(item, 'pros', ABILITY_LIMITS.field, path, strict, true),
    // Cons were a part of their own once; they are drawbacks now.
    drawbacks: clip([text(item, 'cons', ABILITY_LIMITS.field, path, strict, true), text(item, 'drawbacks', ABILITY_LIMITS.field * 2, path, strict, true)].filter(Boolean).join('\n'), ABILITY_LIMITS.field * 2),
    cost: text(item, 'cost', ABILITY_LIMITS.field, path, strict, true),
    limits: text(item, 'limits', ABILITY_LIMITS.field, path, strict, true),
    everyone: item.everyone === true,
    knownBy: normalizeKnown(item.knownBy, `${path}.knownBy`, strict),
    lost: item.lost === true,
    // Sealed is lost for now: something blocks it, and it can come back.
    ...(item.lost === true && item.sealed === true ? { sealed: true } : {}),
    image: '',
    source: ['you', 'story', 'lore'].includes(item.source) ? item.source : 'you',
    history: normalizeHistory(item.history, `${path}.history`, strict),
  };
  if (item.image !== undefined && item.image !== '') {
    if (validEmbeddedPortrait(item.image, ABILITY_LIMITS.image)) ability.image = item.image;
    else fail(strict, `${path}.image`, `a PNG, JPEG or WebP picture of up to ${ABILITY_LIMITS.image} characters`);
  }
  const loreId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
  if (isRecord(item.lore) && loreId(item.lore.bookId) && loreId(item.lore.entryId)) {
    ability.lore = { bookId: item.lore.bookId, entryId: item.lore.entryId, book: clip(String(item.lore.book ?? ''), ABILITY_LIMITS.lore), title: clip(String(item.lore.title ?? ''), ABILITY_LIMITS.lore) };
  } else if (item.lore !== undefined && item.lore !== null) fail(strict, `${path}.lore`, 'a lorebook reference');
  // How often it was used, and the last time: a limit such as "once a day" needs both.
  if (Number.isSafeInteger(item.uses) && item.uses > 0) ability.uses = Math.min(item.uses, ABILITY_LIMITS.uses);
  // Without a message number it is what the player wrote themselves.
  if (isRecord(item.lastUse) && isPlace(item.lastUse.at)) {
    ability.lastUse = { at: item.lastUse.at };
    for (const [key, max] of [['when', ABILITY_LIMITS.when], ['why', ABILITY_LIMITS.reason]]) { const said = typeof item.lastUse[key] === 'string' ? clip(line(item.lastUse[key]), max) : ''; if (said) ability.lastUse[key] = said; }
  } else if (item.lastUse !== undefined && item.lastUse !== null) fail(strict, `${path}.lastUse`, 'when it was last used');
  for (const key of ['addedAt', 'updatedAt']) if (isPlace(item[key])) ability[key] = item[key];
  return ability;
}
export function normalizeAbilities(value, { strict = false } = {}) {
  if (!Array.isArray(value)) { fail(strict, 'abilities.items', 'a list'); return []; }
  if (value.length > ABILITY_LIMITS.items) fail(strict, 'abilities.items', `a list of up to ${ABILITY_LIMITS.items} abilities`);
  const result = [];
  let pictures = 0;
  for (const [index, item] of value.slice(0, ABILITY_LIMITS.items).entries()) {
    const ability = normalizeAbility(item, `abilities.items.${index}`, strict);
    if (!ability) continue;
    if (result.some(other => other.id === ability.id)) { fail(strict, `abilities.items.${index}.id`, 'an identifier used once'); ability.id = newAbilityId(result.map(other => other.id)); }
    if (result.some(other => sameAbility(other.name, ability.name))) { fail(strict, `abilities.items.${index}.name`, 'a name used once'); continue; }
    pictures += ability.image.length;
    if (pictures > ABILITY_LIMITS.images) { fail(strict, `abilities.items.${index}.image`, `pictures of up to ${ABILITY_LIMITS.images} characters in all`); pictures -= ability.image.length; ability.image = ''; }
    result.push(ability);
  }
  return result;
}
export const pictureChars = items => items.reduce((sum, item) => sum + (item.image?.length || 0), 0);
export const sameAbility = (a, b) => fold(a) === fold(b);
// "the Shamak spell" and "Shadow Steps" are Shamak and Shadow Step when a reply says them.
const core = name => { const said = line(name).replace(/\s*\([^()]*\)\s*$/, ''); return said.replace(/^the\s+/i, '').replace(/^(?:spell|ability|technique|skill)\s+(?!of\b)(?=\S)/i, '').replace(/\s+(?:spell|skill|technique|ability)$/i, '') || said; };
const likeAbility = (a, b) => sameItem(core(a), core(b));
// The ability a name means: the same name, or the only one whose name holds every word said.
export function findAbility(items, name) {
  const exact = items.find(item => sameAbility(item.name, name));
  if (exact) return exact;
  const like = items.filter(item => likeAbility(item.name, name));
  if (like.length) return like.length === 1 ? like[0] : null;
  const said = words(core(name));
  if (!said.length) return null;
  const partial = items.filter(item => said.every(word => words(item.name).includes(word)));
  return partial.length === 1 ? partial[0] : null;
}
// "Used 3 times, last on 2 May · 14:29".
export const usedText = ability => !ability.lastUse ? '' : `${ability.uses > 1 ? `Used ${ability.uses} times, last` : 'Used'} ${ability.lastUse.when ? `${/^\d{1,2}:\d\d/.test(ability.lastUse.when) ? 'at ' : /\d/.test(ability.lastUse.when) ? 'on ' : ''}${ability.lastUse.when}` : ability.lastUse.at < 0 ? 'in the chat before this one' : `in message ${ability.lastUse.at}`}`;
export const knownText = ability => ability.everyone ? 'Everyone knows'
  : ability.knownBy.length ? `Known to ${ability.knownBy.join(', ')}` : 'Nobody else knows';

// Everyday skills are no abilities: cooking, sewing, a language, being fit or
// well read. Anything with magic or fighting in it is one, whatever it is called.
const EVERYDAY_TYPE = /\b(?:craft\w*|languages?|linguistic|literacy|knowledge|academic|scholar\w*|education|domestic|household|housekeeping|culinary|cooking|trade|hobby|profession\w*|social|analytical|fitness|athletic\w*|everyday|mundane|practical|musical|artistic|(?:physical|general|life|basic) (?:skill|training|conditioning|trait))\b/i;
const EVERYDAY_NAME = /^(?:basic |amateur |home )?(?:sewing|cooking|baking|cleaning|laundry|tailoring|knitting|embroidery|reading|writing|literacy|swimming|singing|dancing|drawing|painting|gardening|fishing|carpentry|bookkeeping|housekeeping|math(?:ematics)?|astronomy|history|first aid|physical (?:conditioning|fitness|training)|(?:deductive )?reasoning|deduction|public speaking|negotiation|bargaining|haggling)$|\b(?:languages?|literacy|spoken|fluency)\b/i;
const POWER = /\b(?:magic\w*|mage|spell\w*|mana|gate|spirit\w*|aura|barrier|ward|bless\w*|divine|holy|curse\w*|demon\w*|rune\w*|ritual|arcane|element\w*|supernatural|enchant\w*|affinity|psychic|chi|ki|qi|sword\w*|blade\w*|martial|combat|fighting|weapon\w*|archery|battle)\b/i;
const POWER_TEXT = /\b(?:magic\w*|spell\w*|mana|aura|curse[sd]?|supernatural|enchant\w*)\b/i;
// A whole kind of magic ("Fire Magic", "Yin attribute") and a magic stat ("Mana
// Gate", "Mana Pool") say what a character could use, not what they can do.
const MAGIC_KIND = /^(?:the |basic |general |innate )?(?:[\p{L}'’-]+ (?:magic|magick|sorcery)|magic(?:al)?|(?:fire|water|wind|air|earth|yin|yang|light|dark(?:ness)?|shadow|ice|lightning|thunder|holy|wood|metal|elemental) (?:element|mana))(?: (?:affinity|attribute|aptitude|talent|element))?$|^(?:fire|water|wind|air|earth|yin|yang|light|dark(?:ness)?|shadow|ice|lightning|thunder|holy|wood|metal|elemental) (?:affinity|attribute|aptitude|element|talent)$/iu;
const MAGIC_STAT = /^(?:the )?(?:(?:od|mana|magic(?:al)?) )?(?:gate|pool|reserves?|capacity|attributes?|aptitude|affinity|output|circuits?|rank)$/i;
export const isMagicStat = name => { const said = line(name).replace(/\s*\([^()]*\)\s*$/, ''); return MAGIC_KIND.test(said) || MAGIC_STAT.test(said); };
export const isEveryday = ({ name = '', type = '', does = '' } = {}) => (EVERYDAY_TYPE.test(type) || EVERYDAY_NAME.test(line(name))) && !POWER.test(`${name} ${type}`) && !POWER_TEXT.test(does);

// ----------------------------------------------------------- text fields --
// "Cost: 10 mana", "Drawbacks - numbs the hand", "Side effects: …": the labels a
// reply line or a lorebook entry may use for each part of an ability.
const LABELS = [
  ['type', /^(?:type|kind|category|school)$/],
  ['level', /^(?:level|rank|tier|grade|mastery)$/],
  ['does', /^(?:does|effect|effects|what it does|description|desc|use|uses|how it works)$/],
  ['cost', /^(?:cost|costs|price|mana cost|resource|requires|requirement|requirements)$/],
  ['limits', /^(?:limits?|limitations?|cooldown|duration|range|conditions?|restrictions?)$/],
  ['pros', /^(?:pros?|strengths?|advantages?|benefits?|upsides?)$/],
  ['drawbacks', /^(?:cons?|weakness(?:es)?|disadvantages?|downsides?|counters?|drawbacks?|side effects?|consequences?|backlash|toll|risks?)$/],
  ['why', /^(?:why|reason|because|how)$/],
];
// What only a reply's line may name: who knows, whose it is, and a new name.
const REPORT_LABELS = [
  ['known', /^(?:known (?:to|by)|who (?:already )?knows|knows|(?:seen|noticed|watched|observed|felt|heard|witnessed)(?: by)?|witness(?:es)?|who (?:saw|noticed|witnessed)(?: it)?|in front of|to)$/],
  ['owner', /^(?:who|whose|owner|user|caster|wielder|character)$/],
  ['name', /^(?:name|new name|now called|renamed(?: to)?)$/],
];
// "Cooldown: 1 day" is a limitation that says little without its word.
const keepsWord = (label, value) => /^(?:cooldown|duration|range)$/i.test(squash(label)) ? `${squash(label).replace(/^./, first => first.toUpperCase())}: ${value}` : value;
const labelOf = raw => { const key = squash(raw).toLowerCase().replace(/[*_`]/g, ''); return LABELS.find(([, pattern]) => pattern.test(key))?.[0] || ''; };
const LABELED = /^\s*(?:[-*•]\s*)?\**([A-Za-z][A-Za-z ]{1,24}?)\**\s*[:=–—-]\s*(.*)$/;
// Labelled lines of a free text become the parts of an ability; the rest is what it does.
export function abilityFromText(content) {
  const result = { does: '' }, rest = [];
  let current = '', open = false;
  for (const raw0 of String(content ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    // "**Cost:** 10 mana" reads as "Cost: 10 mana"; a leading list mark stays.
    const raw = raw0.replace(/\*\*+|__+|`+/g, '');
    const match = LABELED.exec(raw), key = match ? labelOf(match[1]) : '';
    if (key && key !== 'why') { current = key; open = !squash(match[2]); result[key] = [result[key], squash(match[2])].filter(Boolean).join('\n'); continue; }
    if (!squash(raw)) { current = ''; open = false; continue; }
    // A list under a label ("Pros:" then "- fast") belongs to it, and so does
    // every line under a label that has nothing after it, up to a blank line.
    if (current && (/^\s*[-*•]/.test(raw) || open)) { result[current] = [result[current], squash(raw.replace(/^\s*[-*•]\s*/, ''))].filter(Boolean).join('\n'); continue; }
    current = ''; open = false;
    rest.push(squash(raw));
  }
  result.does = [result.does, rest.join('\n')].filter(Boolean).join('\n');
  return result;
}

// ----------------------------------------------------------------- parse --
const reportLabel = raw => { const key = squash(raw).toLowerCase(); return labelOf(raw) || REPORT_LABELS.find(([, pattern]) => pattern.test(key))?.[0] || ''; };
const PLACEHOLDER = /^(?:names?|ability|ability name|new ability|skill|spell|\[[^\]]*\]|character name|who)$/i;
const VERBS = { learned: 'learned', learnt: 'learned', gained: 'learned', new: 'learned', unlocked: 'learned', acquired: 'learned', awakened: 'learned', 'new ability': 'learned', 'new spell': 'learned', 'new skill': 'learned', ability: 'learned', abilities: 'learned',
  used: 'used', cast: 'used', activated: 'used', invoked: 'used', triggered: 'used', attempted: 'used', tried: 'used',
  revealed: 'revealed', reveal: 'revealed', 'known to': 'revealed', witnessed: 'revealed', exposed: 'revealed', showed: 'revealed',
  changed: 'changed', improved: 'changed', upgraded: 'changed', weakened: 'changed', updated: 'changed', strengthened: 'changed', mastered: 'changed', honed: 'changed', evolved: 'changed', 'level up': 'changed', 'levelled up': 'changed', 'leveled up': 'changed',
  lost: 'lost', sealed: 'lost', suppressed: 'lost', blocked: 'lost', disabled: 'lost', forgotten: 'lost', forgot: 'lost', removed: 'lost', regained: 'regained', restored: 'regained', recovered: 'regained', unsealed: 'regained', unblocked: 'regained' };
// What only blocks an ability for now, as a verb, in the reason for losing it, or
// in a change that says so ("Changed: Shamak | Why: temporarily suppressed by the collar").
const SEAL_VERB = /^(?:sealed|suppressed|blocked|disabled)$/;
const SEALED_WHY = /\btemporar(?:y|ily)\b|\bfor (?:now|the moment|the time being)\b|\buntil\b(?!.*\b(?:gave|broke|snapped|tore|burst|burned|burnt|shattered|collapsed|was|were|had|ran|died|failed|went|fell|could)\b)|^(?:only )?while\b(?=.*\b(?:is|are|remains?|stays?|lasts?|wears?|wearing|worn)\b)|^(?:suppressed|sealed|blocked|disabled)\b/i;
const FOR_GOOD = /(?<!\bnot )\b(?:for good|for ?ever|permanent(?:ly)?|irrevocabl[ey]|irreversibl[ey])\b/i;
const STOPPED = '(?:suppressed|sealed|blocked|disabled|unusable|unavailable|inaccessible)';
const SEALED_NOW = new RegExp(`\\b(?:temporarily|currently|now)\\s+${STOPPED}|\\b${STOPPED}\\s+(?:for now|temporarily|while|until|by)\\b`, 'i');
const SEALED_LIMIT = new RegExp(`^(?:temporarily|currently)\\s+${STOPPED}`, 'i');
// "No longer sealed by the collar" is no seal.
const UNSEALED = new RegExp(`\\b(?:no longer|not|never|isn['’]?t|wasn['’]?t)\\s+(?:being\\s+)?(?:temporarily\\s+|currently\\s+)?${STOPPED}`, 'gi');
const seals = (op, verb, reason, limits = '') => {
  const why = reason.replace(UNSEALED, ' ');
  return op === 'lost' ? !FOR_GOOD.test(why) && (SEAL_VERB.test(verb) || SEALED_WHY.test(why) || SEALED_NOW.test(why)) : op === 'changed' && (SEALED_NOW.test(why) || SEALED_LIMIT.test(limits));
};
// Longest first, so "new ability" is not read as "new".
const VERB_ALT = Object.keys(VERBS).sort((a, b) => b.length - a.length).join('|');
const VERB = new RegExp(`^\\s*(?:[-*•]\\s*)?(?:(.{1,40}?)\\.)?\\**(${VERB_ALT})\\**\\s*:\\s*(.+)$`, 'i');
// The same said another way: "Casts: Shamak", "Ability used: Shamak", "Shamak: used", "Used Shamak on
// Otto", a row of a table, "Shamak | Level: Adept". Each is put in the form above before it is read.
const PRESENT = { learns: 'learned', gains: 'gained', unlocks: 'unlocked', acquires: 'acquired', awakens: 'awakened', uses: 'used', use: 'used', casts: 'cast', activates: 'activated', invokes: 'invoked', triggers: 'triggered', reveals: 'revealed', shows: 'showed', changes: 'changed', improves: 'improved', upgrades: 'upgraded', weakens: 'weakened', strengthens: 'strengthened', updates: 'updated', evolves: 'evolved', loses: 'lost', forgets: 'forgot', regains: 'regained', recovers: 'recovered' };
const NOUN = '(?:abilit(?:y|ies)|spells?|skills?|powers?|techniques?|blessings?|curses?|rituals?)';
const DONE = Object.keys(VERBS).filter(verb => !/^(?:new|abilit|known|level)/.test(verb)).concat(Object.keys(PRESENT)).sort((a, b) => b.length - a.length).join('|');
const PART = '(?:Type|Level|Rank|Tier|Mastery|Does|Effects?|Description|Pros?|Strengths?|Cons?|Drawbacks?|Weakness(?:es)?|Costs?|Limits?|Limitations?|Cooldown|Range|Duration|Known [Tt]o|Seen [Bb]y|Witnesse[ds](?: [Bb]y)?|Why|Reason|Status)';
const VERB_FIRST = new RegExp(`^(?:new\\s+)?(?:${NOUN}\\s+)?(${VERB_ALT}|${DONE})(?:\\s+${NOUN})?\\s*(?:[:|]|\\s[-–—]\\s|→|->)\\s*(\\S.*)$`, 'i');
const VERB_ALONE = new RegExp(`^(?:new\\s+)?(?:${NOUN}\\s+)?(${VERB_ALT}|${DONE})(?:\\s+${NOUN})?\\s*:\\s*$`, 'i');
const VERB_LAST = new RegExp(`^(\\S.{1,60}?)\\s*(?:[:|(.]|\\s[-–—]\\s|\\s(?:(?:(?:was|is|has been|got|gets|has)(?: now)?|now)\\s)?)\\s*(${DONE}|known(?= to\\b))(?![\\p{L}\\d])\\)?\\s*(.*)$`, 'iu');
const VERB_PLAIN = new RegExp(`^(${DONE})\\s+(?=\\S)(?:${NOUN}\\s+)?(\\S.*)$`, 'i');
const WHO_FIRST = new RegExp(`^(\\p{Lu}[\\p{L}'’-]*(?:\\s\\p{Lu}[\\p{L}'’-]*){0,2})\\s+(${DONE})\\s*(?::\\s*|\\s)(?:${NOUN}\\s+)?(\\S.*)$`, 'iu');
const PARTS_INLINE = new RegExp(`\\s*[,;]\\s*(?=${PART}\\s*:)`, 'g'), PARTS_AFTER = new RegExp(`^([^|:]{2,60}?)\\s*(?:[:.]|\\s[-–—]\\s)\\s*(?=${PART}\\s*:)`);
const STATUS = new RegExp(`^(?:(?:changed|updated)\\s*:\\s*)?([^|:]{2,60}?)\\s*\\|\\s*(?:status|state)\\s*:\\s*(${DONE})(?![\\p{L}\\d])\\s*(.*)$`, 'iu');
const past = verb => { const said = PRESENT[verb.toLowerCase()] || verb.toLowerCase(); return said === 'known' ? 'revealed' : said; };
const EXTRA = /^(?:on|against|at|in front of|to|for)\b/i;
// "Learned: Rem now knows of Shamak" is no new ability.
const KNOWS_OF = new RegExp(`^(?:(?:${VERB_ALT})\\s*:\\s*)?([^|:]{2,80}?)\\s+(?:now\\s+)?(?:knows?|learn(?:ed|s|t)?|found out|(?:is|are|became|becomes)(?: now)? aware)\\s+(?:about|of)\\s+([^|]{2,80}?)\\s*(\\|.*)?$`, 'iu');
// "Shamak's level is now Adept", "Changed: Shamak cost: 10 mana".
const PART_IS = /^(?:(?:changed|updated)\s*:\s*)?([^|:]{2,60}?)(?:['’]s)?\s+(type|level|rank|cost|limitations?|drawbacks?|effects?)\s*(?::|\s(?:is|are)(?: now)?\s|\snow\s)\s*([^|]+)(\|.*)?$/i;
function inForm(row) {
  const told = KNOWS_OF.exec(row);
  if (told && /^(?:\p{Lu}|every|the |both |all )/u.test(told[1]) && !/^(?:it|its|this|that|these|those|him|her|his|them|their|what|how|where|when|why|who)\b/i.test(told[2])) return `revealed: ${told[2]} | Known to: ${told[1]} ${told[3] ?? ''}`.trim();
  const part = PART_IS.exec(row);
  if (part && !VERB.test(`${part[1]}: x`) && !/^(?:changed|updated)$/i.test(part[1])) return `changed: ${part[1]} | ${part[2]}: ${part[3]} ${part[4] ?? ''}`.trim();
  const text = row.replace(PARTS_INLINE, ' | ').replace(PARTS_AFTER, (whole, name) => VERB.test(`${name}: x`) ? whole : `${name} | `);
  const status = STATUS.exec(text);
  if (status) return `${past(status[2])}: ${status[1]}${status[3] ? status[3].startsWith('|') ? ` ${status[3]}` : ` | Why: ${status[3]}` : ''}`;
  if (VERB.test(text)) return text;
  const cells = text.split('|').map(squash);
  // The head of a table names its columns.
  if (cells.length > 2 && cells.every(cell => reportLabel(cell) || /^(?:verb|action|report|change|event|ability|abilities|spell|what)$/i.test(cell))) return '';
  let match = VERB_FIRST.exec(text);
  if (match) return `${past(match[1])}: ${match[2]}`;
  // "Ari used Shamak on Otto", "Ari learned: Huma".
  match = WHO_FIRST.exec(text);
  if (match && match[1].split(' ').every(word => /^\p{Lu}/u.test(word)) && /^["'“‘]?\p{Lu}/u.test(match[3]) && !/^(?:on|against|to|for|at|in|by)\b/i.test(match[3])) return `${match[1]}.${past(match[2])}: ${match[3]}`;
  // "Shamak: used | Seen by: Rem", "Shamak used on Otto", "Shamak sealed by the collar".
  match = VERB_LAST.exec(text);
  if (match && /^(?:$|[|:(,–—-]|(?:on|against|at|in|to|for|by|until|while|after|twice|again|because)\b)/i.test(match[3]) && !/^(?:(?:the )?player|you|i|he|she|they|it)$/i.test(match[1])) {
    const verb = past(match[2]), rest = match[3], after = rest.replace(/^[:(,–—-]\s*/, '').replace(/^to:\s*/i, 'to ').replace(/^\(?([^()|]*)\)(?=\s*(?:\||$))/, '$1');
    const by = /^by\s+([^|]+)(.*)$/i.exec(after);
    if (!rest || rest.startsWith('|')) return `${verb}: ${match[1]} ${rest}`.trim();
    if (by && VERBS[verb] === 'used') return `${verb}: ${match[1]} | Owner: ${by[1]}${by[2]}`;
    return EXTRA.test(after) && ['used', 'revealed'].includes(VERBS[verb]) ? `${verb}: ${match[1]} ${after}` : `${verb}: ${match[1]} | Why: ${after}`;
  }
  match = VERB_PLAIN.exec(text);
  if (match) return `${past(match[1])}: ${match[2]}`;
  // An ability and its parts, with no word on what happened: new if it is not kept yet, and changed if it is.
  if (cells.length > 1 && cells[0].split(/\s+/).length <= 8) {
    const labels = cells.slice(1).map(cell => reportLabel(/^([^:]{1,30}):\s*\S/.exec(cell)?.[1] || ''));
    if (labels.some(key => ['type', 'level', 'does', 'cost', 'limits', 'pros', 'drawbacks'].includes(key))) return `changed: ${text}`;
    if (labels[0] === 'known') return `revealed: ${text}`;
  }
  return null;
}
// "Novice", "Rank B", "2/10": how well an ability is mastered.
const LEVEL = /^(?:novice|beginner|apprentice|initiate|basic|intermediate|adept|skilled|advanced|proficient|expert|master(?:y|ed)?|grand ?master|legendary|(?:level|lv\.?|rank|tier|grade)\s*\w+[+-]?|\d+\s*\/\s*\d+|[sabcdef][+-]?[- ]rank)$/i;
const levelIn = text => { const said = squash(lastStep(text)).replace(/^(?:level(?:l?ed)? up\s*)?(?:from .{1,30}?\s+)?(?:(?:is |are )?(?:now|to|at)\s+)?(?:an?\s+)?/i, '').replace(/^level:?\s+(?=\p{L})/iu, '').replace(/\.$/, ''); return LEVEL.test(said) ? said : ''; };
// "Cost: same as before" and "Level: unchanged" say nothing new.
const SAME = /^(?:(?:the |still the )?same(?: as (?:before|above|ever))?|unchanged|no change|as before|not changed)\.?$/i;
const NONE_USED = /^\(?(?:none|nothing|no (?:new |other )?(?:abilit(?:y|ies)|spells?|powers?|skills?|one))(?:\s+(?:used|this|new|yet|here|cast|learned|learnt|lost|gained|changed|revealed|else|was|were|has|have|in|so)\b[^:|]*)?\)?[.!]?$/i;
// The words of the template itself, and "none": neither is something an ability has.
const TEMPLATE_WORDS = /^(?:what it does|what it costs|when it cannot be used|the new (?:cost|level|name)|what changed it|(?:where it falls short and )?what it takes from .{1,80}|what makes it strong|where it falls short|who already knows.*|what for.*|how they learned of it|why)$/i;
const NONE = /^(?:none|nothing|no|not applicable|n\/a|unknown|-+|—|\.+)\.?$/i;
const lastStep = value => /→|[-=]>/.test(value) ? squash(value.split(/→|[-=]>/).at(-1)) || value : value;
const trailingReason = value => { const match = /^(.*?)\s*\(([^()]*)\)\s*\.?$/.exec(value); return match ? [squash(match[1]), squash(match[2])] : [squash(value), '']; };
const realName = name => name && !PLACEHOLDER.test(name) && /\p{L}/u.test(name);
const HAS_NONE = /^[^\p{L}]*(?:none|nothing|no (?:recorded )?abilities)/iu;
const EMPTY_LINE = /^["'“”‘’]*(?:none|nothing|no changes?|no (?:new |recorded )?abilities(?: yet)?|n\/a|-+|\.+)\.?["'“”‘’]*\.?$/i;
const TYPE_WORDS = /^(?:spell|skill|technique|passive|talent|ritual|art|power|ability|curse|blessing|cantrip|trait|perk|stance|magic|martial art|aura|summon(?:ing)?|enchantment|charm|hex|prayer|miracle|style)s?$/i;
// "Ember Ward (Spell)" names the type; "Ember Ward (taught by Mira)" gives a reason.
const typeOrReason = inside => TYPE_WORDS.test(inside) || (/^[\p{Lu}]/u.test(inside) && inside.split(/\s+/).length <= 2 && TYPE_WORDS.test(inside.split(/\s+/).at(-1))) ? 'type' : 'reason';
const NOT_A_PERSON = /^(?:who|which|that|after|when|while|because|since|as|by|in|at|on|from|during|through)\b/i;
// "No one else", "herself": nobody besides the player.
const NOBODY = /^(?:no[ -]?one|nobody|none)\b|^(?:her|him|it|one|my|your|them)sel(?:f|ves)$|^(?:niemand|keiner|nadie|personne|nessuno|ningu[ée]m|nikt|hiç ?kimse|никто|ніхто|誰も|无人|没有人|沒有人|아무도)$/iu;
// The people a reveal names: "Mira (she saw it), Old Tomas and the smith", "only Mira",
// "no one but Mira". A clause is not a person.
// "Mira; Tomas", "Mira / Tomas", "both Mira and Tomas saw it flare": what they did is none either.
const DID = /\s+(?:both |all |each |then |also )?(?:saw|sees?|seen|watched|watches|witness(?:ed|es)?|felt|feels?|heard|hears?|noticed|notices?|learn(?:ed|s|t)?|knows?|knew|was|were|is|are|has|have|had|looked|stood)\b.*$/u;
// "Awareness unconfirmed", "not yet revealed", "Ram unaware", "possibly Echidna": nobody who surely knows.
const UNSURE = /^(?:[\p{L}'’]+ )?(?:(?:is|still|yet|currently) )*(?:un(?:known|clear|confirmed|certain|disclosed|revealed|determined|noticed)|secret|hidden|private)(?: (?:to|by|at|so|yet|for|as|whether|if)\b.*)?$|\b(?:unaware|oblivious|clueless|suspects?|not|never|\p{L}+n['’]t)(?!\p{L})|^(?:maybe|perhaps|possibly|presumably|probably|likely|potentially)\b|\?$/iu;
const MISSED = /[^,，、;；(|]{0,80}\(\s*(?:(?:is|was|still|remains?|remained|only|just|merely) )*(?:suspects?\b|suspicious|guess(?:es|ed)?\b|unaware|oblivious|clueless|asleep|unconscious|maybe\b|perhaps\b|possibly\b|probably\b|unsure\b|uncertain\b|\?|not aware|did(?:n['’]t| not) (?:see|notice|feel|hear)|saw nothing|noticed nothing)\b[^()]*\)/gi;
// "Otto from afar", "Ram through the window": where they stood is no part of the name.
const FROM = /^(\p{Lu}(?!he\b)[\p{L}'’-]+(?:\s\p{Lu}[\p{L}'’-]+)*)\s+(?:from|at|through|across|in|near|behind|over|out of|while|when|as)\s+\p{Ll}.*$/u;
const people = text => text.replace(/\bn\/a\b/gi, ' ').replace(MISSED, ' ').replace(/\([^()]*\)/g, ' ').replace(/\s+[-–—]\s+(?=\p{Ll}).*$/u, '').split(/\s*(?:[,，、;；/]|->|→|=>|⇒|\bas well as\b|\band\b|&|\+)\s*/i)
  .map(who => line(who).replace(/^[\s"“”‘'\[]+|[\s"“”’'\]]+$/g, '').replace(FROM, '$1').replace(/^(?:(?:only|just|both(?! of\b)|then|also|even|or|finally)\s+)+(?=\S)/i, '').replace(DID, '').replace(/^(?:no[ -]?one|nobody|none)(?: else)? (?:but|except(?: for)?|besides|other than|apart from|aside from)\s+/i, '').replace(/\s+(?:only|alone|so far|for now|at present|himself|herself|themselves)$/i, '')).filter(who => who && !NOBODY.test(who) && !UNSURE.test(who));
// "Everyone present", "both of them", "the others": whoever was in the scene, as the World State has it.
const THERE = /^(?:(?:every(?:one|body)|all)(?: else)? (?:of (?:them|those|the)\b|(?:who|that|present|there|here|around|nearby|close|within|watching|gathered)\b|in (?:the|this|that) (?:scene|room|house|hall|carriage|cell|shop|tavern|inn|building)\b|at (?:the|this|that) (?:table|scene|gate)\b).*|both(?: of them)?|(?:all )?(?:the )?(?:two|three|four|five) of them|all (?:two|three|four|five|six)(?: present)?|those (?:present|there|nearby|around).*|(?:the )?(?:people|characters) (?:present|there).*|(?:the )?(?:others|rest)(?: present| there)?|the (?:whole |entire )?(?:room|party|table|group))$/i;
// "Known to: Rem and Puck", "everyone", "only Subaru".
// "Everyone except Otto": whoever was in the scene, without the people named.
const BUT = /^(.*?)\b(?:every(?:one|body)|all)\b([^,;|]{0,30}?)\s(?:except|but|besides|save|apart from|other than|aside from|excluding|minus)(?:\s+for)?\s+(.+)$/i;
const knowers = value => {
  const but = BUT.exec(squash(value).replace(/^\[([^\[\]]*)\]$/, '$1')), left = but ? named(but[3]) : [];
  return but && left.length ? [...named(but[1]), `everyone present except ${left.join(' + ')}`] : named(value);
};
const named = value => people(squash(value).replace(/^\[([^\[\]]*)\]$/, '$1')).filter(who => !NOT_A_PERSON.test(who) && (who.split(/\s+/).length <= 4 || THERE.test(who)) && !NONE.test(who) && !PLACEHOLDER.test(who)).slice(0, ABILITY_LIMITS.known);
// "Rem, Ram", "nobody", "the guards": a part that only names people.
const peopleOnly = text => NOBODY.test(text) || /^(?:every(?:one|body)|all)$/i.test(text) || THERE.test(text) || (text.split(/\s*(?:[,;&]|\band\b)\s*/).filter(Boolean).every(who => /^(?:the\s+|old\s+|only\s+)?\p{Lu}[\p{L}'’.-]*(?:\s+(?:of\s+|the\s+)?\p{Lu}[\p{L}'’.-]*){0,3}(?:\s*\([^()]*\))?$/u.test(who)));
// A name may hold a colon or a dash of its own ("Water Breathing: First Form", "Blade
// Dance - Third Moon"), or a description or reason may follow one ("Ember Ward - a shell
// of warm air"): every place where the name may end.
const nameEnds = text => [...text.matchAll(/\s+[-–—]\s+|:\s+/g)].map(mark => ({ at: mark.index, next: mark.index + mark[0].length })).filter(({ at, next }) => at > 1 && next < text.length).slice(0, 12);
const isType = text => TYPE_WORDS.test(text) || ABILITY_TYPES.some(type => type.toLowerCase() === text.toLowerCase());
// Written like a name: "Third Moon", "Dance of the Dead". Not "a shell of warm air", nor a mere type.
const SMALL_WORD = /^(?:of|the|and|to|in|no|de|du|la|le|des|del|von|der)$/;
const titled = text => { const said = text.split(/\s+/); return said.length <= 6 && !isType(text) && said.every((word, n) => /^[^\p{L}]*[\p{Lu}\p{Lt}\d]/u.test(word) || (n > 0 && n < said.length - 1 && SMALL_WORD.test(word))); };
// A new ability's name and what follows it. A line that says elsewhere what it does (does) has only
// its name here, unless a whole clause follows; with other labelled parts (parts) one word is name enough.
function newName(text, does, parts) {
  const goesOn = said => does ? !isType(said) && !(/^\p{Ll}/u.test(said) && said.split(/\s+/).length > 3) : titled(said) && (parts || /\s/.test(said));
  const ends = nameEnds(text), end = ends.find((mark, n) => !goesOn(text.slice(mark.next, ends[n + 1]?.at)));
  return end ? [text.slice(0, end.at), text.slice(end.next)] : [text, ''];
}
// "Shamak twice", "Shamak x2", "Shamak again".
const TIMES = /\s*\(?(?:[x×]\s*\d+|\d+\s*(?:[x×]|times)|once(?: more)?|twice|thrice|(?:two|three|four|five|several|many|a few) times|again)\)?$/i;
// Several reports on one line ("…; Lost: Shadow Step") are read one by one, and a
// report written over several lines ("Learned: Shamak", then "Type: Spell") as one.
const SHOWN = /^(?:[-*•]\s*)?reveal(?:ed)?\s*:.*(?:->|→|=>|⇒)/i;
function reportRows(body) {
  const rows = [];
  // "Learned:" on a line of its own stands over the lines below it.
  let heading = '';
  for (const raw of plainWidth(body).replace(/\r\n?/g, '\n').split('\n').flatMap(text => bareRow(text).split(new RegExp(`;\\s*(?=(?:${VERB_ALT})\\s*:)`, 'i')))) {
    const alone = VERB_ALONE.exec(raw.trim());
    if (alone) { heading = past(alone[1]); continue; }
    const listed = raw.trim(), row = heading && listed && !/^\p{Ll}/u.test(listed) && !VERB.test(listed) && !VERB_FIRST.test(listed) && !(rows.length && VERB.test(rows.at(-1)) && reportLabel(/^([^:|]{1,30}):/.exec(listed)?.[1] || '')) ? `${heading}: ${listed}` : listed;
    if (row === listed && VERB.test(row)) heading = '';
    const pair = /^(?:[-*•]\s*)?([A-Za-z][A-Za-z ]{1,24}?)\s*:\s*(.+)$/.exec(row);
    const goesOn = pair && rows.length && VERB.test(rows.at(-1)) && reportLabel(pair[1]) && (!VERB.test(row) || (/^known to$/i.test(pair[1]) && !/→|[-=]>/.test(pair[2])));
    if (goesOn) rows[rows.length - 1] += ` | ${row.replace(/^[-*•]\s*/, '')}`;
    // A list under a reveal, one person on each line.
    else if (row && rows.length && SHOWN.test(rows.at(-1)) && !VERB.test(row) && !row.includes(':') && /^(?:[-*•]\s*)?(?:the\s+)?\p{Lu}/u.test(row) && people(row.replace(/^[-*•]\s*/, '')).every(who => who.split(/\s+/).length <= 4)) rows[rows.length - 1] += `${/(?:>|→|⇒)\s*$/.test(rows.at(-1)) ? '' : ','} ${row.replace(/^[-*•]\s*/, '')}`;
    // The end of a sentence that ran onto a second line.
    else if (row && rows.length && /^\p{Ll}/u.test(row) && !/[:|]/.test(row) && VERB.test(rows.at(-1)) && !VERB_PLAIN.test(row)) rows[rows.length - 1] += ` ${row}`;
    else if (row) rows.push(row);
  }
  return rows;
}
function abilityOps(body, dropped) {
  const ops = [];
  for (const plain of reportRows(body)) {
    if (!plain) continue;
    // "No abilities" answers the first fill; anywhere else it changes nothing, as "No changes" does.
    if (EMPTY_LINE.test(plain)) { if (HAS_NONE.test(plain)) ops.push({ op: 'checked', name: '' }); continue; }
    if (/^(?:[^\s:|]+ ){1,4}(?:has|have|possess(?:es)?) no (?:[\p{L}-]+ ){0,2}abilities\b[^:|]*$/iu.test(plain)) { ops.push({ op: 'checked', name: '' }); continue; }
    if (saysNoNews(plain) || NONE_USED.test(plain)) continue;
    const stated = inForm(plain);
    if (stated === '') continue;
    const match = stated ? VERB.exec(stated) : null;
    if (!match) { dropped.count++; continue; }
    // A line that never said "Learned" may still bring a new ability.
    const unsaid = stated.startsWith('changed: ') && !VERB.test(plain) && /\|\s*(?:type|does|effects?|description)\s*:/i.test(stated);
    const verb = match[2].toLowerCase(), op = VERBS[verb];
    const parts = match[3].split('|').map(squash);
    let head = (parts.shift() || '').replace(/^\[([^\[\]]*)\]$/, (whole, inside) => PLACEHOLDER.test(squash(inside)) || TEMPLATE_WORDS.test(squash(inside)) ? whole : squash(inside)), reason = '', known = null, alone = false;
    const fields = {}, owner = [match[1] ? squash(match[1]) : ''].filter(Boolean);
    const bare = [];
    let same = false;
    for (const part of parts) {
      const pair = /^([^:]{1,30}):\s*(.*)$/.exec(part), by = pair && /^by$/i.test(pair[1]);
      const key = by ? (op === 'revealed' ? 'known' : op === 'used' ? 'owner' : '') : pair ? reportLabel(pair[1]) : '', value = pair ? squash(pair[2]) : '';
      if (key && (!value || TEMPLATE_WORDS.test(value) || (key !== 'known' && /^\[[^\]]*\]$/.test(value)) || SAME.test(value))) { same ||= SAME.test(value); continue; }
      if (key === 'why' || (key === 'does' && op === 'used' && !reason)) reason = value;
      // Named twice ("Seen by: Rem | Known to: Rem, Ram"), everyone counts.
      else if (key === 'known' || (key === 'owner' && op === 'revealed')) [known, alone] = [[...new Set([...(known ?? []), ...knowers(value)])], !(known?.length) && !people(value).length];
      else if (key === 'owner') owner.push(value);
      // "Cons" and "Drawbacks" are one part, and so are "Range" and "Cooldown", which keep their word.
      else if (key) {
        const text = key === 'limits' && !NONE.test(value) ? keepsWord(pair[1], value) : value;
        if (!['does', 'pros', 'drawbacks', 'cost', 'limits'].includes(key) || !fields[key] || NONE.test(fields[key])) fields[key] = text;
        else if (!NONE.test(value)) fields[key] += `\n${text}`;
      }
      else if (['learned', 'changed', 'used'].includes(op)) { if (part && !TEMPLATE_WORDS.test(part) && !SAME.test(part) && !NONE.test(part)) bare.push(part); }
      // "Frost Lance -> Mira (saw it) | Tomas (saw it)"
      else if (op === 'revealed' && /->|→|=>|⇒/.test(head) && /^(?:the\s+)?\p{Lu}/u.test(part) && people(part).every(who => who.split(/\s+/).length <= 4)) head += `, ${part}`;
      // "Revealed: Shamak | Otto".
      else if (op === 'revealed' && !known && !/->|→|=>|⇒|\sto\s/.test(head) && peopleOnly(part)) known = knowers(part);
      else if (op === 'revealed' && !reason && part && !TEMPLATE_WORDS.test(part)) reason = part;
    }
    // Parts without their label, as the cells of a table have them.
    for (const part of bare) {
      const level = levelIn(part);
      if (op === 'used') { if (!known && peopleOnly(part)) { known = knowers(part); } else if (!reason) reason = part; }
      else if (level && !fields.level) fields.level = level;
      else if (op === 'changed') { if (!reason) reason = part; }
      else if (isType(part) && !fields.type) fields.type = part;
      else fields.does = fields.does ? `${fields.does}\n${part}` : part;
    }
    // Whoever saw it used was there: "Seen by: everyone" is not the whole world.
    if (op === 'used' && known) known = known.map(who => /^(?:every(?:one|body)|all)$/i.test(who) ? 'everyone present' : who);
    const mine = owner.length ? { owner: clip(owner.at(-1), ABILITY_LIMITS.knownName) } : {};
    if (NONE.test(head) || EMPTY_LINE.test(head) || NONE_USED.test(head)) { if (op === 'learned') ops.push({ op: 'checked', name: '' }); continue; }
    // What an item does is the Inventory's, however it is written up.
    if (op === 'learned' && /^(?:item|equipment|gear|tool|weapon|device|gadget|object)$/i.test(fields.type || '')) continue;
    if (op === 'revealed') {
      // "Frost Lance -> Mira, Tomas (she saw it)", "Frost Lance to everyone", "Frost Lance | Known to: Mira".
      // With "to", every split is kept, and the one whose name is an ability wins.
      const [rest, why] = trailingReason(head);
      const arrow = /^(.+?)\s*(?:->|→|=>|⇒)\s*(.+)$/.exec(rest);
      const splitBy = pattern => [...rest.matchAll(pattern)].map(found => [rest.slice(0, found.index), rest.slice(found.index + found[0].length)]).reverse().slice(0, 12);
      // The last "to" comes first: a name may hold "to" ("Path to Ruin"), the people rarely do.
      const splits = known?.length ? [[rest, known.join(', ')]] : arrow ? [[arrow[1], arrow[2]]] : [...splitBy(/\s+to\s+/gi), ...splitBy(/\s+[-–—]\s+|\s*:\s+/g)];
      const candidates = [];
      // Shown to nobody is no reveal, and nothing left out either.
      if ((alone && !arrow) || (splits.length && !people(splits[0][1]).length)) continue;
      for (const [left, right] of splits) {
        const name = clip(squash(left).replace(/\s*\([^()]*\)\s*$/, ''), ABILITY_LIMITS.name);
        const who = people(right).filter(item => !NOT_A_PERSON.test(item) && (item.split(/\s+/).length <= 4 || THERE.test(item)));
        if (realName(name) && who.length && !who.some(item => PLACEHOLDER.test(item))) candidates.push({ name, who: who.slice(0, ABILITY_LIMITS.known) });
      }
      if (!candidates.length) { dropped.count++; continue; }
      ops.push({ op, name: candidates[0].name, who: candidates[0].who, ...(candidates.some(item => item.who.some(who => THERE.test(who))) ? { there: true } : {}), ...(candidates.length > 1 ? { candidates } : {}), reason: clip(reason || why, ABILITY_LIMITS.reason), ...mine });
      continue;
    }
    // "Learned: Spell: Huma", "Used: Spell: Shamak".
    const kind = /^([\p{L} ]{3,20}?)\s*(?::|\s[-–—]\s)\s*(\S.*)$/u.exec(head);
    if (kind && isType(kind[1])) { head = kind[2]; if ((op === 'learned' || unsaid) && !fields.type) fields.type = kind[1]; }
    if (op === 'learned') {
      // "Learned: Huma, a spell of ice".
      const said = /^([^,，:]{2,60}),\s+((?:an?|which|that|lets?|allows?|allowing|able|used|it|his|her|their|my|your)\s.+)$/.exec(head);
      if (said) { head = said[1]; fields.does = fields.does ? `${said[2]}\n${fields.does}` : said[2]; }
    }
    // "Learned: Cooking, sewing, cleaning" and "Used: Shamak, Minya" name several. What is said of a new
    // one belongs to one only; a type or a level may be that of all.
    const several = (op === 'learned' && Object.keys(fields).every(key => key === 'type' || key === 'level')) || (op === 'used' && !Object.keys(fields).length);
    const list = several && !/[():]/.test(head) ? head.split(/\s*[,，、;]\s*/).map(item => item.replace(/^and\s+/i, '')).filter(Boolean) : [];
    if (list.length > 1 && list.every(item => realName(item) && item.split(/\s+/).length <= 4 && (op === 'used' ? !/\s(?:on|against|to|for|at|in)\s/i.test(item) : !Object.keys(fields).length || titled(item)))) {
      const shared = Object.fromEntries(Object.entries(fields).filter(([, value]) => !NONE.test(value)).map(([key, value]) => [key, clip(key === 'level' ? lastStep(value) : value, ABILITY_LIMITS[key])]));
      for (const item of list) ops.push({ op, name: clip(item, ABILITY_LIMITS.name), reason: clip(reason, ABILITY_LIMITS.reason), ...(op === 'learned' ? { fields: { ...shared } } : {}), ...(known ? { known } : {}), ...(op === 'used' && known?.some(who => THERE.test(who)) ? { there: true } : {}), ...mine });
      continue;
    }
    // "Frost Lance -> the thief" is what it was used on.
    if (op === 'used') head = head.replace(/\s*(?:->|→|=>|⇒)\s*/, ' on ');
    // "Changed: Shamak: Novice → Adept", "Improved: Shamak to Adept", "Changed: Shamak → El Shamak".
    if (op === 'changed') {
      const steps = /^(.+?)(?:\s*(?::|,|\(|\s[-–—]\s)\s*(?:level:?\s+)?(?:from\s+)?|\s+(?:from\s+)?)([^:,()→]{1,24}?)\s*(?:→|[-=]>|\s+to\s+)\s*([^→()]{1,24})\)?$/i.exec(head), to = /^(.+?)\s*(?:→|[-=]>|[:,(]|\s[-–—]\s|\sto\s|\sis now\s|\snow\s)\s*([^→()]{1,40})\)?$/i.exec(head);
      if (steps && LEVEL.test(squash(steps[2])) && levelIn(steps[3])) { head = steps[1]; fields.level ||= levelIn(steps[3]); }
      else if (to && levelIn(to[2])) { head = to[1]; fields.level ||= levelIn(to[2]); }
      else if (to && /→|[-=]>/.test(head) && titled(squash(to[2])) && !fields.name) { head = to[1]; fields.name = squash(to[2]); }
    }
    let [name0, why] = op === 'learned' || op === 'changed' ? [head, ''] : trailingReason(head);
    // "Used: Shamak (Spell)" gives no reason.
    if (isType(why) || LEVEL.test(why)) why = '';
    name0 = name0.replace(/\s*\(([^()]*)\)\s*$/, (whole, inside) => {
      const kind = typeOrReason(squash(inside));
      if (op === 'learned' && kind === 'type' && !fields.type) fields.type = squash(inside);
      else if (kind === 'reason' && !why) why = squash(inside);
      return '';
    });
    // "Ember Ward - a shell of warm air", "Shadow Step: sealed by the priest".
    const given = reason || why, ends = nameEnds(name0), longer = [];
    let form = false;
    if (op === 'learned') {
      const [called, rest] = newName(name0, Boolean(fields.does), Object.keys(fields).length > 0 || known !== null);
      name0 = called;
      if (rest && !fields.does) fields.does = rest;
    } else if (ends.length) {
      // Only the list of abilities can tell where the name ends, so the longer ones are tried first.
      longer.push([name0, ''], ...ends.slice(1).reverse().map(end => [name0.slice(0, end.at), name0.slice(end.next)]));
      form = titled(name0.slice(ends[0].next, ends[1]?.at));
      if (!why) why = squash(name0.slice(ends[0].next));
      name0 = name0.slice(0, ends[0].at);
    }
    const name = clip(name0.replace(/^["“”«]+|["“”»]+$/g, ''), ABILITY_LIMITS.name);
    if (!realName(name)) { dropped.count++; continue; }
    const entry = { op, name, reason: clip(reason || why, ABILITY_LIMITS.reason), ...(known ? { known } : {}), ...(op === 'used' && known?.some(who => THERE.test(who)) ? { there: true } : {}), ...mine };
    if (seals(op, verb, entry.reason, fields.limits)) entry.sealed = true;
    // "Shamak on the thief": the name may end before what it was used on.
    const usedOn = called => op === 'used' ? /^(.+?)\s+((?:on|against|to|for|at|in front of|in|near|around|through|from|with|while|before|after|during|when|and then|then|as)\s+.+)$/i.exec(called) : null, on = usedOn(name);
    if (on) {
      entry.short = squash(on[1]); entry.on = clip(on[2], ABILITY_LIMITS.reason);
      if (!known && /^in front of\s/i.test(on[2])) { entry.known = knowers(on[2].replace(/^in front of\s+/i, '')); if (entry.known.some(who => THERE.test(who))) entry.there = true; }
    }
    if (longer.length) {
      entry.tries = longer.flatMap(([called, rest]) => { const at = usedOn(called); return [[called, rest], ...(at ? [[squash(at[1]), squash(at[2])]] : [])]; })
        .map(([called, rest]) => { const because = clip(given || rest, ABILITY_LIMITS.reason); return { name: clip(called, ABILITY_LIMITS.name), reason: because, sealed: seals(op, verb, because, fields.limits) }; });
      // "Water Breathing: Second Form" is not another form of it.
      if (form) entry.form = true;
    }
    if (op === 'learned' || op === 'changed') {
      entry.fields = {};
      for (const [key, raw] of Object.entries(fields)) {
        const value = ['level', 'type', 'cost'].includes(key) ? lastStep(raw) : raw;
        if (!value) continue;
        if (key === 'name') { if (op === 'changed' && realName(value)) entry.newName = clip(value, ABILITY_LIMITS.name); continue; }
        // "Cost: none" is worth knowing; any other "none" is simply nothing, and clears what was there.
        if (NONE.test(value)) { if (key === 'cost') entry.fields.cost = 'None'; else if (op === 'changed') entry.fields[key] = ''; continue; }
        entry.fields[key] = key === 'type' ? clip(value, ABILITY_LIMITS.type) : key === 'level' ? clip(value, ABILITY_LIMITS.level) : clip(value, key === 'does' ? ABILITY_LIMITS.does : ABILITY_LIMITS.field);
      }
      if (op === 'changed') {
        // "Improved: Shamak (an hour of practice)" says how it moved, without a new value.
        if (unsaid) entry.fresh = true;
        else if ((verb !== 'changed' && verb !== 'updated') || entry.reason) entry.how = verb.charAt(0).toUpperCase() + verb.slice(1);
        if (!Object.keys(entry.fields).length && !entry.newName && !known && !entry.sealed && !entry.how) { if (!same) dropped.count++; continue; }
      }
    }
    ops.push(entry);
  }
  return ops;
}
export function parseAbilitiesReply(text) {
  const located = locateHiddenBlocks(text);
  const found = located?.found.filter(item => item.name === 'Abilities_Update') ?? [];
  const blocks = namedBlocks(text);
  if (!found.length && !blocks.length) return null;
  for (const block of found) {
    const dropped = { count: 0 };
    const ops = abilityOps(block.body, dropped).slice(0, ABILITY_LIMITS.ops);
    if (ops.length || dropped.count) blocks.push({ ops, dropped: dropped.count, raw: located.source.slice(block.start, block.end) });
  }
  return blocks.length ? { blocks, ops: blocks.flatMap(block => block.ops), dropped: blocks.reduce((sum, block) => sum + block.dropped, 0) } : null;
}
export const abilitiesReplyKey = (message, raw) => replyKey('a', message, raw);
export function abilitiesReplyEntries(message, parsed, index) {
  const seen = new Map();
  return (parsed?.blocks || []).map(block => {
    const n = seen.get(block.raw) || 0;
    seen.set(block.raw, n + 1);
    return { key: abilitiesReplyKey(message, n ? `${block.raw}#${n}` : block.raw), index, ops: block.ops, dropped: block.dropped };
  });
}

// ------------------------------------------------------------- projection --
const remember = (ability, entry) => { ability.history.push(entry); if (ability.history.length > ABILITY_LIMITS.history) ability.history.splice(0, ability.history.length - ABILITY_LIMITS.history); };
const GROUP = /^(?:everyone|everybody|all|the public|the whole [\p{L} ]+|the (?:crowd|town|city|village|court|guild|class|world|kingdom|army|market|square))$/iu;
const FIELD_NAMES = Object.fromEntries([['type', 'Type'], ['level', 'Level'], ...ABILITY_TEXT]);
// filled: whether everything the player already has was written down once (null when a chat does not say).
// timeAt: the story time at a message, for when an ability was used. presentAt: who was in the scene there.
export function projectAbilities(items, replies, { absorbed = [], tail = null, playerNames = [], filled = null, timeAt = null, presentAt = null } = {}) {
  const view = { items: normalizeAbilities(items).map(item => ({ ...item, knownBy: [...item.knownBy], history: item.history.map(entry => ({ ...entry })) })), events: [], lastUpdate: null, dropped: 0 };
  const list = Array.isArray(replies) ? replies : [];
  const skip = takenIn(absorbed, list);
  const names = (Array.isArray(playerNames) ? playerNames : []).filter(item => typeof item === 'string' && item.trim());
  const present = new Set(list.map(reply => reply?.key));
  const tailKeys = Array.isArray(tail?.keys) ? tail.keys.filter(key => typeof key === 'string') : [];
  const replacedAt = Number.isSafeInteger(tail?.index) && tailKeys.length && !tailKeys.some(key => present.has(key)) ? tail.index : -1;
  const event = (kind, at, name = '') => view.events.push({ kind, at, name });
  // The player in a reveal: their name, or one word of it ("Kai" for "Kai Arden").
  const personaWords = new Set(names.flatMap(words));
  const isPlayer = who => isPlayerName(who, names) || (words(who).length > 0 && words(who).every(word => personaWords.has(word)));
  view.started = filled === true || (filled === null && view.items.length > 0) || list.some(reply => reply && !skip.has(reply.key) && Array.isArray(reply.ops) && reply.ops.some(op => op?.op !== 'named'));
  const everyday = [], used = new Map(), book = nameBook();
  const left = item => / except (.+)$/i.exec(item)?.[1].split(' + ') ?? [];
  // Adds the people a line names; the player is never listed as knowing their own.
  const tell = (ability, named, index = -1) => {
    const there = named.some(item => THERE.test(item)) && typeof presentAt === 'function' ? presentAt(index) : null;
    const who = Array.isArray(there) && there.length ? [...new Set(named.flatMap(item => THERE.test(item) ? there.filter(name => !left(item).some(other => sameName(other, name) || byShorterName([name], other, one => one))) : [item]))] : named;
    const everyone = who.some(item => GROUP.test(item));
    const people = who.filter(item => !GROUP.test(item) && !/^(?:you|me|myself|yourself|the player|\{\{user\}\})$/i.test(item) && !isPlayer(item));
    // "Kadomon" is the Kadomon Risch who knows it already, and "Eris Boreas Greyrat" the Eris.
    const knows = (list, name) => list.some(other => sameName(other, name)) || list.filter(other => byShorterName([name], other, item => item)).length === 1 || !!byShorterName(list, name, item => item);
    const added = people.map(name => book.of(name)).reduce((list, name) => knows([...ability.knownBy, ...list], name) ? list : [...list, name], []);
    const news = everyone && !ability.everyone;
    if (news) ability.everyone = true;
    for (const name of added) if (ability.knownBy.length < ABILITY_LIMITS.known) ability.knownBy.push(clip(name, ABILITY_LIMITS.knownName));
    return { everyone, added, changed: news || added.length > 0 };
  };
  for (const reply of list) {
    if (!reply || skip.has(reply.key) || !Array.isArray(reply.ops) || !Number.isSafeInteger(reply.index) || reply.index < 0) continue;
    const at = reply.index + 1;
    if (Number.isSafeInteger(reply.dropped) && reply.dropped > 0) view.dropped += reply.dropped;
    if (reply.index === replacedAt) { if (reply.ops.some(op => !['checked', 'named'].includes(op?.op))) event('replaced', at); continue; }
    let changed = false;
    book.open(reply.index);
    // An ability learned and used in one reply is learned first, whichever line comes first.
    const said = reply.ops.map(op => op?.op === 'changed' && op.fresh === true && typeof op.name === 'string' && !findAbility(view.items, op.name) ? { ...op, op: 'learned' } : op);
    const fresh = said.filter(op => op?.op === 'learned' && typeof op.name === 'string' && !view.items.some(item => likeAbility(item.name, op.name)));
    // "Used: Shamak and Minya on the thief", "Used: Shamak twice": the names in it, once no ability is called all that.
    const kept = name => findAbility(view.items, name) || fresh.some(op => likeAbility(op.name, name));
    const apart = op => {
      if (!op || !['used', 'lost', 'regained', 'changed', 'revealed'].includes(op.op) || typeof op.name !== 'string') return [op];
      const names = [op.short, op.name, ...(op.tries ?? []).map(item => item.name), ...(op.candidates ?? []).map(item => item.name)].filter(Boolean);
      if (names.some(kept)) return [op];
      for (const name of names) {
        const parts = name.replace(TIMES, '').split(/\s*(?:[,;&+]|\band\b)\s*/i).map(part => part.replace(TIMES, '')).filter(Boolean);
        if (!parts.some(kept)) continue;
        const who = op.candidates?.find(item => item.name === name)?.who, rest = { ...op };
        for (const key of ['short', 'on', 'tries', 'candidates', 'form']) delete rest[key];
        return parts.filter(part => kept(part) || titled(part)).map(part => ({ ...rest, name: part, ...(who ? { who } : {}), ...(!rest.reason && op.on ? { reason: op.on } : {}) }));
      }
      return [op];
    };
    const rest = said.filter(op => !fresh.includes(op)).flatMap(apart);
    for (let op of [...fresh, ...rest]) {
      if (!op || typeof op.name !== 'string' || op.op === 'checked') continue;
      // Whoever knows an ability under a description knows it under their name.
      if (op.op === 'named') {
        if (typeof op.to !== 'string' || isPlayer(op.name)) continue;
        // "Субару.Name: Subaru" is the player, who always knows.
        if (isPlayer(op.to)) { if (otherAlphabet(op.name)) for (const item of view.items) item.knownBy = item.knownBy.filter(name => !sameName(name, op.name)); continue; }
        book.add(op.name, op.to);
        for (const item of view.items) {
          const n = item.knownBy.findIndex(name => sameName(name, op.name));
          if (n < 0) continue;
          if (item.knownBy.some((name, other) => other !== n && sameName(name, op.to))) item.knownBy.splice(n, 1); else item.knownBy[n] = clip(op.to, ABILITY_LIMITS.knownName);
        }
        continue;
      }
      // "Rem.Learned: Water Healing" is Rem's, and nobody else's abilities are kept here.
      // "Shamak used: blinded the thief" names the ability first, not a person.
      if (typeof op.owner === 'string' && view.items.some(item => sameAbility(item.name, op.owner))) op = { op: op.op, name: op.owner, reason: op.reason || op.name, ...(op.known ? { known: op.known } : {}), ...(op.fields ? { fields: op.fields } : {}), ...(op.sealed ? { sealed: true } : {}) };
      if (typeof op.owner === 'string' && op.owner && !/^(?:you|me|the player|player|\{\{user\}\})$/i.test(op.owner) && !isPlayer(op.owner)) { view.dropped++; continue; }
      if (op.op === 'learned' && (isMagicStat(op.name) || isEveryday({ name: op.name, ...op.fields }))) { everyday.push(op.name); continue; }
      // A new ability is never merged into one whose name merely contains it ("Heal" and "Greater Heal").
      let ability = op.op === 'learned' ? view.items.find(item => sameAbility(item.name, op.name)) ?? view.items.find(item => likeAbility(item.name, op.name)) : null;
      // The longest name a line may mean comes first: "Water Breathing: First Form", then "Water Breathing".
      const whole = op.op !== 'learned' && Array.isArray(op.tries) ? op.tries.find(item => findAbility(view.items, item.name)) : null;
      if (whole) op = { ...op, ...whole, short: '', on: '' };
      if (op.op !== 'learned') {
        ability = findAbility(view.items, op.name);
        if (!ability && op.op === 'used' && op.short) ability = findAbility(view.items, op.short);
        if (op.form && !whole && ability && !likeAbility(ability.name, op.name)) { ability = null; op = { ...op, name: op.tries[0].name }; }
      }
      let who = Array.isArray(op.who) ? op.who : [];
      if (op.op === 'revealed' && Array.isArray(op.candidates)) {
        const exact = op.candidates.find(item => view.items.some(other => sameAbility(other.name, item.name)));
        const pick = exact || op.candidates.find(item => findAbility(view.items, item.name));
        if (pick) { who = pick.who; ability = findAbility(view.items, pick.name); }
      }
      if (op.op === 'learned') {
        if (ability) {
          // Learned anew after it was lost. What is only sealed waits for its seal to go.
          if (ability.lost && !ability.sealed) { ability.lost = false; remember(ability, { kind: 'regained', at, text: 'Learned again', ...(op.reason ? { reason: op.reason } : {}) }); ability.updatedAt = at; changed = true; }
          // Already recorded: the story may fill a part that is still empty, never rewrite one.
          const filled = Object.entries(op.fields || {}).filter(([key, value]) => Object.hasOwn(FIELD_NAMES, key) && !ability[key] && value);
          for (const [key, value] of filled) ability[key] = value;
          const told = tell(ability, Array.isArray(op.known) ? op.known : [], reply.index);
          if (told.changed) { remember(ability, { kind: 'revealed', at, text: told.everyone ? 'Revealed to everyone' : `Revealed to ${told.added.join(', ')}`, ...(op.reason ? { reason: op.reason } : {}) }); ability.updatedAt = at; changed = true; }
          if (filled.length) { remember(ability, { kind: 'changed', at, text: `Filled in ${filled.map(([key]) => FIELD_NAMES[key]).join(', ')}` }); ability.updatedAt = at; changed = true; }
          continue;
        }
        if (view.items.length >= ABILITY_LIMITS.items) { event('full', at, op.name); continue; }
        const fresh = normalizeAbility({ id: storyAbilityId(`${reply.key}|${fold(op.name)}`, view.items.map(item => item.id)), name: op.name, ...op.fields, source: 'story', addedAt: at, updatedAt: at });
        if (!fresh) { view.dropped++; continue; }
        // Who already knew it is no reveal: it is how things stood.
        tell(fresh, Array.isArray(op.known) ? op.known : [], reply.index);
        remember(fresh, { kind: 'learned', at, text: 'Added by the story', ...(op.reason ? { reason: op.reason } : {}) });
        view.items.push(fresh); event('learned', at, fresh.name); changed = true;
        continue;
      }
      // Using or showing what is not kept here is no news either.
      if (!ability && (everyday.some(name => likeAbility(name, op.name)) || isMagicStat(op.name) || isEveryday({ name: op.name }))) continue;
      if (!ability) { view.dropped++; event('unknown', at, op.name); continue; }
      if (op.op === 'revealed') {
        const told = tell(ability, who, reply.index);
        if (!told.changed) continue;
        remember(ability, { kind: 'revealed', at, text: told.everyone ? 'Revealed to everyone' : `Revealed to ${told.added.join(', ')}`, ...(op.reason ? { reason: op.reason } : {}) });
      } else if (op.op === 'changed') {
        // "Level: +1" counts on from the number there was; without one it says only that it moved.
        const step = /^([+-])\s*(\d{1,3})$/.exec(op.fields?.level ?? ''), had = /\d+(?!.*\d)/.exec(ability.level?.replace(/\/.*$/, '') ?? '');
        if (step) { const others = { ...op.fields }; delete others.level; op = { ...op, how: op.how || 'Changed', fields: had ? { ...others, level: ability.level.replace(had[0], String(Math.max(0, Number(had[0]) + Number(`${step[1]}${step[2]}`)))) } : others }; }
        const set = Object.entries(op.fields).filter(([key, value]) => Object.hasOwn(FIELD_NAMES, key) && ability[key] !== value);
        const renamed = op.newName && !view.items.some(item => item !== ability && sameAbility(item.name, op.newName)) && op.newName !== ability.name ? ability.name : '';
        const told = tell(ability, Array.isArray(op.known) ? op.known : [], reply.index);
        const seal = op.sealed === true && !ability.lost;
        if (seal) { ability.lost = true; ability.sealed = true; remember(ability, { kind: 'lost', at, text: 'Sealed for now', ...(op.reason ? { reason: op.reason } : {}) }); }
        if (!set.length && !renamed && !told.changed && !op.how) { if (!seal) continue; ability.updatedAt = at; changed = true; continue; }
        // Short values say what they were: "Level: Adept (was Novice)".
        const brief = ['level', 'type', 'cost'];
        const said = set.map(([key, value]) => brief.includes(key) && value.length <= 60 && !value.includes('\n') ? `${FIELD_NAMES[key]}: ${value}${ability[key] && ability[key].length <= 60 && !ability[key].includes('\n') ? ` (was ${ability[key]})` : ''}` : value ? `${FIELD_NAMES[key]} changed` : `${FIELD_NAMES[key]} no longer apply`);
        if (renamed) { ability.name = op.newName; said.unshift(`Renamed from ${renamed}`); }
        if (told.changed) said.push(told.everyone ? 'Revealed to everyone' : `Revealed to ${told.added.join(', ')}`);
        for (const [key, value] of set) ability[key] = value;
        remember(ability, { kind: 'changed', at, text: said.join(', ') || op.how, ...(op.reason ? { reason: op.reason } : {}) });
      } else if (op.op === 'used') {
        // Used twice in one reply is still that one moment.
        if (ability.lastUse?.at !== at) ability.uses = Math.min(ABILITY_LIMITS.uses, (ability.uses || 0) + 1);
        const why = op.reason || (op.on && !findAbility(view.items, op.name) ? op.on : '');
        ability.lastUse = { at, ...(why ? { why } : {}) };
        used.set(ability, reply.index);
        // Whoever saw it knows of it from now on.
        const told = tell(ability, Array.isArray(op.known) ? op.known : [], reply.index);
        if (told.changed) remember(ability, { kind: 'revealed', at, text: told.everyone ? 'Revealed to everyone' : `Revealed to ${told.added.join(', ')}`, reason: 'Seen when it was used' });
      } else if (op.op === 'lost' || op.op === 'regained') {
        const lost = op.op === 'lost', sealed = lost && op.sealed === true;
        if (ability.lost === lost && (ability.sealed === true) === sealed) continue;
        ability.lost = lost;
        if (sealed) ability.sealed = true; else delete ability.sealed;
        remember(ability, { kind: op.op, at, text: sealed ? 'Sealed for now' : lost ? 'Lost' : 'Regained', ...(op.reason ? { reason: op.reason } : {}) });
      } else continue;
      ability.updatedAt = at; changed = true;
    }
    if (changed) view.lastUpdate = at;
  }
  // Only the last use needs its story time.
  if (typeof timeAt === 'function') for (const [ability, index] of used) {
    const when = clip(line(timeAt(index)), ABILITY_LIMITS.when);
    if (when) ability.lastUse = { at: ability.lastUse.at, when, ...(ability.lastUse.why ? { why: ability.lastUse.why } : {}) };
  }
  // After the author's own edit the replies are taken in, so the history still knows the last one.
  if (view.lastUpdate === null) for (const item of view.items) for (const at of [item.lastUse?.at, ...item.history.filter(entry => ['learned', 'revealed', 'changed', 'lost', 'regained'].includes(entry.kind)).map(entry => entry.at)]) if (Number.isSafeInteger(at) && at > (view.lastUpdate ?? 0)) view.lastUpdate = at;
  return view;
}
// What is saved back: the abilities as shown.
export const abilitiesValues = view => ({ 'abilities.items': view.items.map(item => ({ ...item, knownBy: [...item.knownBy], ...(item.lastUse ? { lastUse: { ...item.lastUse } } : {}), history: item.history.map(entry => ({ ...entry })) })), 'abilities.filled': view.started === true });

// ----------------------------------------------------------------- prompt --
const oneLine = value => line(String(value ?? '').replace(/\n+/g, '; '));
const PROMPT_NAMES = 8;
const whoKnows = (ability, user) => {
  if (ability.everyone) return 'everyone';
  if (!ability.knownBy.length) return `only ${user}`;
  const named = ability.knownBy.slice(0, PROMPT_NAMES), more = ability.knownBy.length - named.length;
  const all = [user, ...named, ...(more ? [`${more} more`] : [])];
  return `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
};
// How long ago a message was, counted in messages.
const agoText = (at, latest) => Number.isSafeInteger(latest) && Number.isSafeInteger(at) && at !== 0 && latest >= at ? latest - at <= 1 ? 'in the previous reply' : `${latest - at} messages ago` : '';
// Why it cannot be used, from the change that said so.
const lostWhy = ability => { const why = ability.history.filter(entry => entry.kind === 'lost').at(-1)?.reason; return why ? `, ${clip(oneLine(why), 160).replace(/[.\s]+$/, '')}` : ''; };
function abilityBlock(ability, user, full, latest = null) {
  const head = `- ${ability.name}${[ability.type, ability.level].filter(Boolean).length ? ` (${[ability.type, ability.level].filter(Boolean).join(', ')})` : ''}${ability.lost ? ` [${ability.sealed ? 'SEALED for now' : 'LOST'}: cannot be used${full ? lostWhy(ability) : ''}]` : ''}`;
  if (!full) return `${head}. Known to ${ability.everyone ? 'everyone' : ability.knownBy.length ? `${user} and ${ability.knownBy.length} ${ability.knownBy.length === 1 ? 'other' : 'others'}` : `only ${user}`}.`;
  const parts = ABILITY_TEXT.filter(([key]) => ability[key]).map(([key, label]) => `  ${label}: ${oneLine(ability[key])}`);
  if (ability.lastUse) parts.push(`  Last used: ${[ability.lastUse.when, agoText(ability.lastUse.at, latest)].filter(Boolean).join(', ') || 'earlier in the story'}${ability.lastUse.why ? ` (${ability.lastUse.why.replace(/[.\s]+$/, '')})` : ''}${ability.uses > 1 ? `. Used ${ability.uses} times so far` : ''}`);
  parts.push(`  Who knows: ${whoKnows(ability, user)}`);
  if (ability.lore?.title) parts.push(`  Lorebook entry: "${ability.lore.title}"`);
  return [head, ...parts].join('\n');
}
// A foreign name alone says nothing ("Al Shamac"); one in another alphabet does.
const inEnglish = ability => !otherAlphabet(ability.name) && readsEnglish(words(ABILITY_TEXT.map(([key]) => ability[key]).filter(Boolean).join(' ')), 3);
// The whole text stays near ABILITY_LIMITS.prompt: full entries first, then one
// line each, then a count of the rest.
// body: whether Body State is tracked too, so a cost to the body is reported there as well.
// latest: how many messages the chat holds, so "last used" can say how long ago.
export function abilitiesPrompt(view, { user = '', tracking = true, body = false, latest = null } = {}) {
  const who = user || '{{user}}';
  const items = [...(view?.items || [])].sort((a, b) => Number(a.lost) - Number(b.lost));
  const usedLine = 'Used: Ability name | Seen by: names, or nobody | Why: what for and how it went';
  const report = [
    `<!--<Abilities_Update>`,
    `Learned: New ability | Type: Spell | Level: Novice | Does: what it does | Pros: what makes it strong | Drawbacks: where it falls short and what it takes from ${who} | Cost: what it costs | Limitations: when it cannot be used | Known to: who already knows, or only ${who}`,
  ];
  // Until it was done once, a reply is asked for everything the player already has.
  const first = tracking && view?.started === false;
  const parts = `Fill in every part in a few words, from what the story and its lore say or clearly imply; leave out only what truly does not apply.`;
  const never = `Never list an everyday skill (cooking, a language, fitness), a whole kind of magic (fire magic), a magic stat (gate, mana pool), another character's ability, what an item does, practice that has not worked yet, or a secret power unknown to both ${who} and the status block.`;
  // What a first fill looks for: things that matter, not everything a person can do.
  const has = `each named spell, barrier, aura, blessing, curse, spirit contract, sword art or other combat technique, and each power unique to ${who}, as the persona, the character card, the status block, the lore and the story so far give them. Where ${who} cannot use one yet or has not noticed it, say so under Limitations.`;
  // With nothing recorded, only a short note on how to report a first ability.
  if (!items.length) {
    if (!tracking) return '';
    if (first) return [`<Player_Abilities>`, `No abilities of ${who} are recorded yet. In this reply, ${BLOCK_PLACEMENT}, write down every ability ${who} already has: ${has} One Learned line each, and a Used line for one used in this reply:`,
      `<!--<Abilities_Update>`, report[1], usedLine, `</Abilities_Update>-->`,
      `${parts} If ${who} truly has none, write only: No abilities. ${never} Later replies report only changes.`, '</Player_Abilities>'].join('\n');
    return [`<Player_Abilities>`, `${who} has no recorded abilities yet. Only if this reply gives ${who} a new ability (a spell, barrier, aura, blessing, sword art or other unique power), report it ${BLOCK_PLACEMENT}:`,
      ...report, `</Abilities_Update>-->`, `${parts} ${never} Otherwise leave the block out.`, '</Player_Abilities>'].join('\n');
  }
  const out = [`<Player_Abilities>`, `${who}'s own abilities: spells, barriers, auras, sword arts and other unique powers. Only ${who}'s abilities are listed; other characters' abilities are not tracked here.`, ''];
  // Written down while the trackers still followed the language of the story; a few in one reply.
  const abroad = [];
  let used = out.join('\n').length, shortened = 0, left = 0;
  for (const ability of items) {
    const full = abilityBlock(ability, who, true, latest);
    if (!shortened && used + full.length < ABILITY_LIMITS.prompt) { out.push(full); used += full.length + 1; if (abroad.length < 3 && !inEnglish(ability)) abroad.push(ability); continue; }
    const short = abilityBlock(ability, who, false);
    if (used + short.length < ABILITY_LIMITS.prompt + 1500) { out.push(short); used += short.length + 1; shortened++; continue; }
    left++;
  }
  if (shortened) out.push(`(${shortened} ${shortened === 1 ? 'ability is' : 'abilities are'} listed in one line to keep this short.)`);
  if (left) out.push(`(${left} more ${left === 1 ? 'ability is' : 'abilities are'} not listed here.)`);
  out.push('',
    'Rules:',
    `- An ability works as written here, and as the chat has shown it since: it does what "What it does" says and no more, its cost is paid and its drawbacks happen every time ${who} uses it, and its limitations hold; where one counts uses or time, go by when it was last used. If a lorebook entry describes it differently, this list is the newer version.`,
    `- Abilities are secret. A character who is not listed under "Who knows" does not know the ability exists: they do not name it, expect it or plan around it, and only react to what they see happen.`,
    `- ${who} uses an ability only when the player's message has ${who} use it. A lost or sealed ability cannot be used until it is regained.`,
  );
  if (tracking) out.push(
    `- ${BLOCK_PLACEMENT[0].toUpperCase() + BLOCK_PLACEMENT.slice(1)}, report only what happened in this reply. Leave the block out when nothing changed. Every reply, check: did ${who} use, learn, improve, lose or regain an ability, was one sealed or freed, or did someone hear of one or work it out?`,
    `<!--<Abilities_Update>`,
    usedLine,
    `Revealed: Ability name -> Character name, Character name (how they learned of it)`,
    report[1],
    `Changed: Ability name | Level: the new level | Why: what changed it`,
    `Sealed: Ability name (what blocks it for now)`,
    `Lost: Ability name (why it is gone for good)`,
    `Regained: Ability name (why it works again)`,
    `</Abilities_Update>-->`,
    `- Seen by: go through everyone in the scene one by one and name each who could see, hear or feel it, silent bystanders too: from then on they know of it. Leave out only who could not notice: asleep, out of sight, or nothing of it showed.`,
    `- Changed accepts the same parts as Learned; write only the ones that changed. ${parts} Name a listed ability exactly as listed. Report Learned only when the story gives ${who} a new one. ${never}`,
    ...(abroad.length ? [`- Not in English yet: ${abroad.map(ability => ability.name).join(', ')}. In this reply, also write ${abroad.length === 1 ? 'it' : 'each of them'} anew in English, with nothing else about it changed: Changed: ${abroad[0].name} | Name: its English name | Does: what it does, and so on for every part it has above.`] : []),
    ...(first ? [`- This time, also write one Learned line for each ability above that lacks a part, with the missing parts, and for each ability ${who} already has that is missing above: ${has}`] : []),
    ...(body ? [`- When a cost or drawback hurts or drains ${who}'s body, report that in Body_Update as well.`] : []),
  );
  out.push('</Player_Abilities>');
  return out.join('\n');
}

// --------------------------------------------------------------- lorebook --
const ABILITY_WORDS = /\b(?:spells?|skills?|abilit(?:y|ies)|techniques?|magic|cantrips?|rituals?|incantations?|powers?|talents?|arts?|stances?|curses?|blessings?|perks?|traits?|mana|cooldown|cast(?:s|ing)?)\b/i;
// Lorebook entries an ability could come from: included books, enabled entries
// that are not excluded; persona books first, then entries that read like an ability.
export function loreAbilityChoices(lore, items = []) {
  const excluded = new Set((lore?.excluded || []).map(ref => `${ref.bookId}:${ref.entryId}`));
  const choices = [];
  for (const book of lore?.books || []) {
    if (book.mode !== 'included') continue;
    for (const entry of book.entries || []) {
      if (!entry.enabled || excluded.has(`${book.id}:${entry.id}`)) continue;
      const title = line(entry.title) || line(entry.keys?.[0]) || `Entry ${entry.id}`;
      const linked = items.find(item => item.lore?.bookId === book.id && item.lore?.entryId === entry.id) || null;
      const looks = ABILITY_WORDS.test(`${title} ${(entry.keys || []).join(' ')} ${String(entry.content || '').slice(0, 600)}`);
      choices.push({ bookId: book.id, entryId: entry.id, book: book.name, persona: book.scope === 'persona', title, content: String(entry.content || ''), looks, linked: linked?.name || '' });
    }
  }
  return choices.sort((a, b) => Number(b.persona) - Number(a.persona) || Number(b.looks) - Number(a.looks));
}
export function abilityFromLore(choice, taken = []) {
  const parts = abilityFromText(choice.content);
  return normalizeAbility({
    id: newAbilityId(taken), name: choice.title, ...parts, source: 'lore',
    lore: { bookId: choice.bookId, entryId: choice.entryId, book: choice.book, title: choice.title },
    history: [{ kind: 'lore', text: `From the lorebook ${clip(choice.book, 80)}` }],
  });
}
export const loreEntryFor = (lore, ref) => {
  const book = (lore?.books || []).find(item => item.id === ref?.bookId);
  const entry = book?.entries?.find(item => item.id === ref?.entryId);
  return book && entry ? { book, entry } : null;
};

// ---------------------------------------------------------------- defaults --
// The standalone preview shows two sample abilities; a chat starts with none.
const SAMPLE = Object.freeze([
  { id: 'ab_sample1', name: 'Frost Lance', type: 'Spell', level: 'Adept', does: 'Forms a lance of ice in your hand and throws it. It pierces light armour and pins a target in place for a moment.',
    pros: 'Strong at range\nCan pin someone who runs', drawbacks: 'Weak against fire\nNumbs the casting hand for about a minute', cost: '10 Mana', limits: 'Needs a free hand. Once every few breaths.',
    everyone: false, knownBy: ['The archive keeper'], lost: false, source: 'you', history: [{ kind: 'revealed', at: 14, text: 'Revealed to The archive keeper', reason: 'She saw the frost on the window' }] },
  { id: 'ab_sample2', name: 'Veil of Embers', type: 'Barrier', level: '', does: 'Raises a ring of drifting embers that burns away arrows and thrown blades.', pros: 'Covers everyone beside you',
    drawbacks: 'Leaves you short of breath', cost: '4 Mana for each breath it stands', limits: 'You must stand still, and rain puts it out',
    everyone: false, knownBy: [], lost: false, source: 'you', history: [] },
]);
export const abilitiesDefaults = Object.freeze({
  'abilities.enabled': true, 'abilities.tracking': true, 'abilities.items': SAMPLE, 'abilities.filled': true,
  'abilities.absorbed': Object.freeze([]), 'abilities.tailIndex': -1, 'abilities.tailKeys': Object.freeze([]),
});
