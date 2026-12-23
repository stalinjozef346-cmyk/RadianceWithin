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
// extras: the lines Megumin adds from its profile when the engine comes from Megumin's own
// settings (megumin-source.js): pronouns, language, content rules, the preset's own checks,
// the dialogue/narration ratio, direct language, your Banned Phrases (banAdditions), the Gemini
// line, V11 Тайна's repetition rules (config), the add-ons (Death, Combat, Immersive HTML,
// Organic NPCs & Events, Onomatopoeia, Dice), the persona switches (OOC, control) and whether
// the engine uses V11 Тайна's wording (frame). roll: how the dice are rolled (tests pass their own).
export function meguminDict(sections, { colorOn = false, extras = null, roll = rollD20s } = {}) {
  const get = key => { const text = sections?.get?.(key) ?? ''; return text.trim() ? text : ''; };
  const dict = {};
  for (let i = 1; i <= 6; i++) dict[`[[prompt${i}]]`] = get(`p${i}`);
  // The writing style sits right after the engine, where Megumin puts the style you picked.
  dict['[[aiprompt]]'] = get('writing');
  const more = extras && typeof extras === 'object' ? extras : {};
  const line = key => typeof more[key] === 'string' ? more[key] : '';
  const v11 = more.frame === 'v11';
  const planning = get('planning').trim();
  dict['[[thinking]]'] = planning ? (v11 ? planning : `${THINKING_HEADER}\n${planning}`) : '';
  // Megumin's order: ratio, colours, the formatting rules, direct language. V11 Тайна wraps
  // them in <formatting> and leaves the general rules out.
  const color = colorOn ? get('dialogueColor') : '';
  const formatting = filled(v11 ? [line('dnratio'), color, line('direct')] : [line('dnratio'), color, get('formattingRules'), line('direct')]);
  dict['[[formatting]]'] = !formatting.length ? '' : v11 ? `<formatting>\n${formatting.join('\n')}\n</formatting>` : `${FORMATTING_HEADER}\n\n${formatting.join('\n')}`;
  const banned = filled([get('banlistBuiltIn'), line('banAdditions')]);
  dict['[[banned]]'] = banned.length ? `<banlist>\n${banned.join(v11 ? '\n\n' : '\n')}\n</banlist>` : '';
  const checks = [...checkLines(get('finalChecks')), ...(banned.length ? [BANLIST_CHECK] : []), ...checkLines(line('reminderChecks')), ...checkLines(get('userControl'))];
  const numbered = checks.map((line, index) => `${index + 1}. ${line}`).join('\n');
  dict['[[reminder]]'] = !checks.length ? '' : v11 ? `<final_check>\n${line('finalCheckHead') || FINAL_CHECK_HEAD}\n${numbered}\n</final_check>` : `${REMINDER_HEADER}\n${numbered}`;
  dict['[[prefill]]'] = get('prefill');
  dict['[[pronouns]]'] = line('pronouns');
  dict['[[content]]'] = line('content');
  dict['[[Language]]'] = line('language');
  dict['[[GeminiJB]]'] = line('geminiJB');
  dict['[[config]]'] = line('config');
  // Older Megumin presets (V10) place each part on its own tag instead of in sections.
  dict['[[THINK]]'] = planning;
  dict['[[COT]]'] = '';
  dict['[[DNRATIO]]'] = line('dnratio');
  dict['[[COLOR]]'] = color;
  // From Megumin's profile these three carry only an engine's or a shared edit, as in Megumin.
  const own = key => !more.own || typeof more.own !== 'object' || more.own[key] === true ? get(key) : '';
  dict['[[formatting_rules]]'] = own('formattingRules');
  dict['[[Direct]]'] = line('direct');
  dict['[[banlist_builtin]]'] = own('banlistBuiltIn');
  dict['[[banlist]]'] = line('banAdditions');
  dict['[[final_checks]]'] = own('finalChecks');
  dict['[[reminder_checks]]'] = line('reminderChecks');
  dict['[[user]]'] = get('userControl');
  // The oldest engines' narrator persona, for a preset that carries it.
  dict['[[main]]'] = line('main');
  // The style you picked, as written, for a card that says "You narrate as [[style]]".
  dict['[[style]]'] = line('style');
  // Megumin's add-ons: each on its own tag (older presets), and together in [[addon_rules]] (V11).
  dict['[[death]]'] = line('death');
  dict['[[combat]]'] = line('combat');
  dict['[[html]]'] = line('html');
  dict['[[onomato]]'] = line('onomato');
  dict['[[npc_events]]'] = line('npcEvents');
  dict['[[addon_rules]]'] = line('addonRules');
  dict['[[OOC]]'] = line('ooc');
  dict['[[control]]'] = line('control');
  // Dice: fresh d20s for each request, so a swipe rolls again. The rules go up top
  // ([[dice_rules]]) and the numbers in this turn's notes ([[this_turn]]); an older preset
  // takes the rules with the numbers in them ([[dice]]).
  const dice = more.dice && typeof more.dice === 'object' && typeof more.dice.text === 'string' && more.dice.text.trim() ? more.dice : null;
  if (dice) {
    const rolls = roll(dice.rolls);
    dict['[[dice]]'] = dice.text.replace('[[dice_rolls]]', () => rolls.join(', '));
    dict['[[dice_rules]]'] = typeof dice.v11 === 'string' ? dice.v11 : '';
    dict['[[this_turn]]'] = `<turn_notes>\nDice rolls: ${rolls.join(', ')}\n</turn_notes>`;
  } else {
    dict['[[dice]]'] = dict['[[dice_rules]]'] = dict['[[this_turn]]'] = '';
  }
  // Older Megumin presets spell the engine parts with single brackets. Filled last, so they
  // never cut into a [[prompt1]] that is still waiting.
  for (let i = 1; i <= 6; i++) dict[`[prompt${i}]`] = dict[`[[prompt${i}]]`];
  return dict;
}

// Megumin's d20s (src/utils/dice.js): rejection sampling, so every face is equally likely.
export function rollD20s(n) {
  const count = Math.max(1, Math.min(10, Number(n) || 1));
  const limit = Math.floor(0xFFFFFFFF / 20) * 20;
  const buffer = new Uint32Array(1);
  const out = [];
  for (let guard = 0; out.length < count && guard < 200; guard++) {
    let value;
    if (globalThis.crypto?.getRandomValues) { globalThis.crypto.getRandomValues(buffer); value = buffer[0]; }
    else value = Math.floor(Math.random() * 0x100000000);
    if (value >= limit) continue;
    out.push((value % 20) + 1);
  }
  while (out.length < count) out.push(1 + Math.floor(Math.random() * 20));
  return out;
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

// The Thinking Cap's rules again as the last thing the model reads (Megumin's thinkingNudge.js):
// a user message after the last message that is not the assistant's, so a prefill stays
// last; only when the cap's own text went out. Returns true when it was added.
export function addThinkingNudge(messages, nudge, mark) {
  if (!nudge || !Array.isArray(messages)) return false;
  if (!messages.some(message => typeof message?.content === 'string' && message.content.includes(mark))) return false;
  if (messages.some(message => message?.content === nudge)) return false;
  let at = messages.length;
  while (at > 0 && messages[at - 1]?.role === 'assistant') at--;
  messages.splice(at, 0, { role: 'user', content: nudge });
  return true;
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
