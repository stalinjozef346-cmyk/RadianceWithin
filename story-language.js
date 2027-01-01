// The language the story is written in and the pronouns of the player's character: two settings
// of your own (Settings page), and the words the AI is told them in. The language is that of the
// roleplay only; the trackers are always in English. Megumin Suite's wording for both
// (buildBaseDict.js, CC BY-NC 4.0, see UPSTREAM_LICENSE), so a preset made of its [[tags]]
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

// The setting is for the roleplay alone. What the extension keeps and shows is English in every
// chat, whatever the story, the player or the preset speaks: its pages are, and the code that
// reads the updates knows English words, month names and times ("within 3 days").
const TRACKERS = `TRACKERS MUST BE IN ENGLISH ONLY: every hidden update, reply panel and NPC_Inner_Chatter entry, with all names of things, notes, reasons and descriptions in them. Leave nothing there in the story’s language. This goes before anything else said about their language, and holds whatever language the story, {{user}} or an older entry uses. Put into English what they take from the story, and an older entry too whenever you update it. Tags, labels and fixed words stay exactly as given, and digits and the marks : | ( ) are the plain ASCII ones. A new name, title or currency gets its usual English spelling, in Latin letters and its basic form, such as Medea; one already in the records, {{user}}’s own included, keeps exactly the spelling it has there until a rule here asks for its English one.`;
// The same for a story that no rule is sent for: in English, or in whatever the player writes.
const TRACKERS_ALONE = 'Write every hidden update, reply panel and NPC_Inner_Chatter entry in English only, whatever language the story or {{user}} uses.';
// Every record is a memory of the chat, so it never outweighs the chat itself.
const ROLEPLAY_FIRST = '[ROLEPLAY FIRST]\nThe records sent with this chat (World State, Bonds, quests, family, rooms and all others) only remember the roleplay. Where one disagrees with what the chat has shown, newest messages first, the roleplay is right: write the reply by it, and correct that record in this reply’s update if the update has a line for it. What a record keeps hidden or adds beyond the chat is no disagreement.';
const MIXED_RULE = `[LANGUAGE RULE]
THIS STORY MIXES LANGUAGES.
- Narration, and all else outside dialogue and trackers: the language {{user}}’s messages are written in. Lines quoted in another language do not change it.
- Dialogue: each character speaks the language they would really speak at that moment, in its own script, and keeps to it although {{user}} writes in another. Someone who speaks Russian answers in Russian, even when {{user}} writes in English. They use {{user}}’s language only as far as they know it and have a reason to. Someone for whom the card, the lore and the story name no other language speaks the narration’s.
- Characters understand only the languages they know. Do not translate or explain what is said in another language, unless someone in the scene does so or {{user}} asks for it.`;
export function languageRule(value) {
  const name = storyLanguage(value);
  if (name === MIXED) return `${MIXED_RULE}\n${TRACKERS}`;
  if (name === languageDefaults[LANGUAGE_KEY]) return `[LANGUAGE RULE]\nALL OUTPUT EXCEPT THINKING MUST BE IN ${name.toUpperCase()} ONLY.`;
  return `[LANGUAGE RULE]\nALL OUTPUT EXCEPT THINKING AND TRACKERS MUST BE IN ${name.toUpperCase()} ONLY.\n${TRACKERS}`;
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
// whether its tags are filled at all). English needs none there, only the line about the trackers
// while the reply writes any (trackers). With them goes the rule that the roleplay comes first.
export function missingRules(values, { settings = null, tagged = false, type = 'normal', trackers = false } = {}) {
  const has = tag => tagged && carriesTag(settings, tag, type), rules = tagRules(values);
  return [
    has('[[Language]]') ? '' : storyLanguage(values?.[LANGUAGE_KEY]) === languageDefaults[LANGUAGE_KEY] ? trackers && TRACKERS_ALONE : rules.language,
    has('[[pronouns]]') ? '' : rules.pronouns,
    trackers && ROLEPLAY_FIRST,
  ].filter(Boolean).join('\n\n');
}
