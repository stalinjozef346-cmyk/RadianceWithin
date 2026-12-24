// The language the story is written in and the pronouns of the player's character: two settings
// of your own (Settings page), and the words the AI is told them in. Megumin Suite's wording for
// both (buildBaseDict.js, CC BY-NC 4.0, see UPSTREAM_LICENSE), so a preset made of its [[tags]]
// receives what it always did. Pure: no SillyTavern imports.
export const LANGUAGE_KEY = 'story.language';
export const PRONOUNS_KEY = 'story.pronouns';
export const languageDefaults = Object.freeze({ [LANGUAGE_KEY]: 'English', [PRONOUNS_KEY]: '' });
export const LANGUAGE_LENGTH = 40;

// No single language: the narration follows the player, and each character speaks their own.
export const MIXED = 'Mixed';
// value: the name the AI is given, and what is saved. label: each language by its own name first.
export const LANGUAGES = Object.freeze([
  [MIXED, 'Neutral', 'mixed languages'], ['English'], ['Arabic', 'العربية'], ['Chinese (Simplified)', '简体中文', 'Chinese, Simplified'], ['Chinese (Traditional)', '繁體中文', 'Chinese, Traditional'],
  ['Czech', 'Čeština'], ['Danish', 'Dansk'], ['Dutch', 'Nederlands'], ['Finnish', 'Suomi'], ['French', 'Français'], ['German', 'Deutsch'], ['Greek', 'Ελληνικά'],
  ['Hebrew', 'עברית'], ['Hindi', 'हिन्दी'], ['Hungarian', 'Magyar'], ['Indonesian', 'Bahasa Indonesia'], ['Italian', 'Italiano'], ['Japanese', '日本語'],
  ['Korean', '한국어'], ['Norwegian', 'Norsk'], ['Polish', 'Polski'], ['Portuguese (Brazil)', 'Português', 'Portuguese, Brazil'], ['Romanian', 'Română'],
  ['Russian', 'Русский'], ['Spanish', 'Español'], ['Swedish', 'Svenska'], ['Thai', 'ไทย'], ['Turkish', 'Türkçe'], ['Ukrainian', 'Українська'], ['Vietnamese', 'Tiếng Việt'],
].map(([value, own, name = value]) => Object.freeze({ value, own: own ?? value, label: own ? `${own} (${name})` : value })));

// A language as it is saved: one of the list, a name you typed (letters, spaces, brackets and
// hyphens), or '' for anything else.
export function readLanguage(value) {
  const said = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '', like = said.toLowerCase();
  const known = LANGUAGES.find(item => [item.value, item.own, item.label].some(name => name.toLowerCase() === like));
  if (known) return known.value;
  return said.length <= LANGUAGE_LENGTH && /^\p{L}[\p{L}\p{M} ()-]*$/u.test(said) ? said : '';
}
// Old chats have no language yet, and a damaged one is no reason to refuse the chat.
export const storyLanguage = value => readLanguage(value) || languageDefaults[LANGUAGE_KEY];
export const isListedLanguage = value => LANGUAGES.some(item => item.value === value);
export const languageLabel = value => LANGUAGES.find(item => item.value === value)?.label ?? value;

const PRONOUN_LINES = Object.freeze({
  he: '{{user}} is male. Always portray and address him as such.',
  she: '{{user}} is female. Always portray and address her as such.',
  they: '{{user}} uses they/them pronouns. Always portray and address them as such.',
});
export const PRONOUNS = Object.freeze([{ value: '', label: 'Not set' }, { value: 'he', label: 'He' }, { value: 'she', label: 'She' }, { value: 'they', label: 'They' }]);
export const storyPronouns = value => Object.hasOwn(PRONOUN_LINES, value) ? value : '';

// The hidden updates are read by code that knows their fixed words, English month names and
// English times ("within 3 days"), so the rule for another language says what stays in English.
const readByCode = (name, story = 'the story') => 'The hidden updates and trackers are the one exception, because a program reads them. In them, every tag, section name, field name, ' +
  'fixed word (such as none, nothing, only, yes or no) and word taken from a list you are given (kinds, levels, steps, tones, body parts, family ties) stays in English, exactly as given. ' +
  'Digits and the marks : | ( ) are the plain ASCII ones. Clock times are HH:MM. Ages are in digits, as age 24. Dates are day Month, Year, such as 1 May, Year 417, with English month names or the invented ones of the story’s own calendar. When and Due are in English too, such as within 3 days or tomorrow evening. ' +
  'In Loc, the room, the floor and the kind of building are in English, such as common room, La Paloma Inn. ' +
  `Only the free text in their fields is in ${name}. A name, title or currency already in the records keeps exactly the spelling it has there, whatever the story writes; a new one is spelled as in ${story}, in its basic form.`;
const MIXED_RULE = `[LANGUAGE RULE]
THIS STORY MIXES LANGUAGES.
- Narration, and all else outside dialogue: the language {{user}}’s messages are written in. Lines quoted in another language do not change it.
- Dialogue: each character speaks the language they would really speak at that moment, in its own script, and keeps to it although {{user}} writes in another. Someone who speaks Russian answers in Russian, even when {{user}} writes in English. They use {{user}}’s language only as far as they know it and have a reason to. Someone for whom the card, the lore and the story name no other language speaks the narration’s.
- Characters understand only the languages they know. Do not translate or explain what is said in another language, unless someone in the scene does so or {{user}} asks for it.`;
export function languageRule(value) {
  if (storyLanguage(value) === MIXED) return `${MIXED_RULE}\n${readByCode('the narration’s language, thoughts included', 'the narration')}`;
  const name = storyLanguage(value), rule = `[LANGUAGE RULE]\nALL OUTPUT EXCEPT THINKING MUST BE IN ${name.toUpperCase()} ONLY.`;
  return name === languageDefaults[LANGUAGE_KEY] ? rule : `${rule}\n${readByCode(name)}`;
}
export const pronounRule = value => PRONOUN_LINES[storyPronouns(value)] ?? '';

// What a preset's [[Language]] and [[pronouns]] receive, from a chat's saved values.
export const tagRules = values => ({ language: languageRule(values?.[LANGUAGE_KEY]), pronouns: pronounRule(values?.[PRONOUNS_KEY]) });

// Whether a card that goes out with this kind of reply holds the tag. SillyTavern keeps one
// order of cards for every character, under the id 100001.
function carriesTag(settings, tag, type) {
  const orders = Array.isArray(settings?.prompt_order) ? settings.prompt_order : [];
  const order = (orders.find(item => String(item?.character_id) === '100001') ?? orders[0])?.order;
  const on = Array.isArray(order) ? new Set(order.filter(row => row?.enabled).map(row => row.identifier)) : null;
  return (Array.isArray(settings?.prompts) ? settings.prompts : []).some(card => typeof card?.content === 'string' && card.content.includes(tag) && (!on || on.has(card.identifier)) &&
    (!Array.isArray(card.injection_trigger) || !card.injection_trigger.length || card.injection_trigger.includes(type)));
}
// The rules that have to be sent beside the preset: the ones it has no [[tag]] for (tagged:
// whether its tags are filled at all). English needs none there.
export function missingRules(values, { settings = null, tagged = false, type = 'normal' } = {}) {
  const has = tag => tagged && carriesTag(settings, tag, type), rules = tagRules(values);
  return [
    storyLanguage(values?.[LANGUAGE_KEY]) === languageDefaults[LANGUAGE_KEY] || has('[[Language]]') ? '' : rules.language,
    has('[[pronouns]]') ? '' : rules.pronouns,
  ].filter(Boolean).join('\n\n');
}
