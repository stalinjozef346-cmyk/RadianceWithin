// Megumin Suite's own Chat Completion presets, such as "Megumin Suite V11 Universal": cards made
// of Megumin's [[tags]] ([[prompt1]], [[thinking]], [[banned]]...). Megumin Suite fills those tags
// in each request. With Megumin Suite switched off, Radiance Within fills them from the active
// engine version, the way Megumin fills them for an engine like this one, and removes the tags it
// has nothing for, so no [[tag]] reaches the model. The section headers below are Megumin Suite's
// own words (src/prompts/presetFrame.js, CC BY-NC 4.0, see UPSTREAM_LICENSE).
import { MEGUMIN_TAGS, meguminCleanup } from './release/engine-format.js';

export const THINKING_HEADER = '## your thinking steps:';
export const FORMATTING_HEADER = '## FORMATTING RULES:';
export const REMINDER_HEADER = '## final reminder:\nBefore you output, check:';
export const BANLIST_CHECK = 'Nothing in the response is on the banlist.';
export const FINAL_CHECK_HEAD = 'Before you output, check:';

// A Megumin preset carries the engine's first part as [[prompt1]] in one of its cards.
export function isMeguminPreset(settings) {
  const prompts = settings?.prompts;
  return Array.isArray(prompts) && prompts.some(prompt => typeof prompt?.content === 'string' && prompt.content.includes('[[prompt1]]'));
}

const filled = parts => parts.map(part => String(part ?? '').trim()).filter(Boolean);
// One check per line; a number the text already carries is dropped, as Megumin does.
const checkLines = text => String(text ?? '').split(/\r?\n/).map(line => line.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);

// What each tag receives. sections: Map of slot key → raw engine text (versionSections).
// colorOn: whether Dialogue Colors is switched on for this chat (Megumin's [[COLOR]] add-on).
// extras: the player's own lines, { pronouns, language }, or null.
// A tag that is not listed here belongs to a part Radiance Within does not have (Megumin's dice,
// add-ons, content rules and the like): the cleanup below removes it.
export function meguminDict(sections, { colorOn = false, extras = null } = {}) {
  const get = key => { const text = sections?.get?.(key) ?? ''; return text.trim() ? text : ''; };
  const dict = {};
  for (let i = 1; i <= 6; i++) dict[`[[prompt${i}]]`] = get(`p${i}`);
  // The writing style sits right after the engine, where Megumin puts the style you picked.
  dict['[[aiprompt]]'] = get('writing');
  const line = key => typeof extras?.[key] === 'string' ? extras[key] : '';
  const planning = get('planning').trim();
  dict['[[thinking]]'] = planning ? `${THINKING_HEADER}\n${planning}` : '';
  // Megumin's order: the colours, then the formatting rules.
  const color = colorOn ? get('dialogueColor') : '';
  const formatting = filled([color, get('formattingRules')]);
  dict['[[formatting]]'] = formatting.length ? `${FORMATTING_HEADER}\n\n${formatting.join('\n')}` : '';
  const banned = get('banlistBuiltIn').trim();
  dict['[[banned]]'] = banned ? `<banlist>\n${banned}\n</banlist>` : '';
  const checks = [...checkLines(get('finalChecks')), ...(banned ? [BANLIST_CHECK] : []), ...checkLines(get('userControl'))];
  dict['[[reminder]]'] = checks.length ? `${REMINDER_HEADER}\n${checks.map((check, index) => `${index + 1}. ${check}`).join('\n')}` : '';
  dict['[[prefill]]'] = get('prefill');
  dict['[[pronouns]]'] = line('pronouns');
  dict['[[Language]]'] = line('language');
  // Older Megumin presets (V10) place each part on its own tag instead of in sections.
  dict['[[THINK]]'] = planning;
  dict['[[COLOR]]'] = color;
  dict['[[formatting_rules]]'] = get('formattingRules');
  dict['[[banlist_builtin]]'] = get('banlistBuiltIn');
  dict['[[final_checks]]'] = get('finalChecks');
  dict['[[user]]'] = get('userControl');
  // Older Megumin presets spell the engine parts with single brackets. Filled last, so they
  // never cut into a [[prompt1]] that is still waiting.
  for (let i = 1; i <= 6; i++) dict[`[prompt${i}]`] = dict[`[[prompt${i}]]`];
  return dict;
}

const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasTag = text => MEGUMIN_TAGS.some(tag => text.includes(tag));

// Fills the tags in place, in the prepared messages, as Megumin's prompt step does: a tag whose
// text is empty goes with its line, the rest of Megumin's tags are removed, runs of blank lines
// are collapsed, and a system card left with nothing in it is dropped. Only messages that hold a
// tag are touched. Returns what each tag received in this request (after SillyTavern's macros).
export function fillMeguminMessages(messages, dict, substitute = text => text) {
  const handed = new Map();
  if (!Array.isArray(messages)) return handed;
  const emptied = new Set();
  for (const message of messages) {
    if (!message || typeof message.content !== 'string' || !message.content.includes('[') || !hasTag(message.content)) continue;
    let content = message.content;
    for (const [tag, raw] of Object.entries(dict)) {
      if (!content.includes(tag)) continue;
      // A tag written inside a filled text is removed, not filled, so the part is sent
      // (and checked) as it was handed out.
      let value = raw ? meguminCleanup(String(substitute(raw) ?? '')) : '';
      if (!value.trim()) value = '';
      if (!value) content = content.replace(new RegExp(`^[ \\t]*${escapeRegex(tag)}[ \\t]*\\r?\\n?`, 'gm'), '');
      content = content.split(tag).join(value);
      // Recorded as the request carries it (the card's cleanup below leaves it as it is).
      if (value) handed.set(tag, value);
    }
    content = meguminCleanup(content);
    message.content = content;
    // A card made only of tags (the Content rule, or a prefill card while the engine has no
    // prefill) is dropped rather than sent empty: an empty assistant turn ends some requests.
    if (!content.trim()) emptied.add(message);
  }
  for (let i = messages.length - 1; i >= 0; i--) if (emptied.has(messages[i])) messages.splice(i, 1);
  return handed;
}

// The request check: each filled part is in the request (a long one exactly once), and no tag is left.
export function inspectMegumin(messages, handed) {
  const texts = (Array.isArray(messages) ? messages : []).flatMap(message =>
    typeof message?.content === 'string' ? [message.content] : Array.isArray(message?.content) ? message.content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text) : []);
  const failed = [];
  for (const [tag, filledValue] of handed ?? []) {
    // The blank lines around a part may be collapsed with the card's own, so the ends are not compared.
    const value = filledValue.trim();
    let count = 0;
    for (const text of texts) {
      let at = text.indexOf(value);
      while (at >= 0 && count < 2) { count++; at = text.indexOf(value, at + value.length); }
    }
    // A short part (a style line, a ratio) can also occur in the card, lore or chat; it only
    // has to be there. A long one sent twice means a duplicated section.
    if (count === 0 || (count > 1 && value.length >= 200)) failed.push(tag);
  }
  const left = MEGUMIN_TAGS.filter(tag => tag.startsWith('[[') && texts.some(text => text.includes(tag)));
  if (left.length) failed.push(...left);
  return { ok: !failed.length, failed };
}
