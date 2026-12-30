import { esc, field, icon, card, select, switchRow } from './ui.js';
import { SYSTEMS, systemRow } from './systems.js';
import { renderPeoplePlace } from './world-dock.js';
import { LANGUAGES, LANGUAGE_KEY, LANGUAGE_LENGTH, MIXED, PRONOUNS, PRONOUNS_KEY, isListedLanguage, languageDefaults, languageLabel, readLanguage, storyLanguage } from '../story-language.js';

export const settingsDefaults = { ...languageDefaults };

// The language in use when "Another language…" was picked. It stays in use until the name typed
// there can be one.
let before = null;
function renderLanguageCard(state) {
  const language = storyLanguage(state.values[LANGUAGE_KEY]), listed = isListedLanguage(language), other = !listed || before !== null;
  const typed = !listed || (before !== null && language !== before) ? language : '';
  const options = LANGUAGES.map(item => `<option value="${esc(item.value)}"${!other && item.value === language ? ' selected' : ''}>${esc(item.label)}</option>`).join('');
  return card('Story language', 'The language your story is written in, and how it refers to your character. Trackers and everything else in the extension stay in English.', `<div class="form-grid">${
    field('Language', `<span class="select-wrap"><select name="storyLanguage">${options}<option value=""${other ? ' selected' : ''}>Another language…</option></select>${icon('down')}</span>`, !other && language === MIXED ? 'The narration follows the language you write in. In dialogue, each character speaks their own language.' : '')}${
    field('Your character’s pronouns', select(PRONOUNS_KEY, PRONOUNS, state))}${
    other ? field('Name of the language', `<input name="storyLanguageOther" maxlength="${LANGUAGE_LENGTH}" value="${esc(typed)}" autocomplete="off">`, typed ? '' : `${languageLabel(language)} is used until you type a name.`) : ''}</div>`, 'settings-language');
}
export function handleLanguageInput(event, api) {
  const { name, value } = event.target ?? {}, values = api.state.values;
  if (name === 'storyLanguage' && event.type === 'change') {
    before = value ? null : storyLanguage(values[LANGUAGE_KEY]);
    if (value) { values[LANGUAGE_KEY] = storyLanguage(value); api.changed(); }
    api.render();
    if (!value) document.querySelector('[name="storyLanguageOther"]')?.focus();
    return true;
  }
  if (name !== 'storyLanguageOther') return false;
  // Saved as you type. The page is not drawn again here, or the click that left the field would miss.
  before ??= storyLanguage(values[LANGUAGE_KEY]);
  const said = readLanguage(value);
  if (event.type === 'change' && !said) {
    event.target.value = isListedLanguage(before) ? '' : before;
    if (value.trim()) api.toast('A language name has only letters, spaces, brackets and hyphens.');
  }
  values[LANGUAGE_KEY] = said || before;
  api.changed();
  if (event.type === 'change' && said) before = null;
  return true;
}
// Shown while Summaryception, an extension that writes summaries of the chat, is there.
const SUMMARY_TROUBLE = Object.freeze({
  regex: 'SillyTavern’s Regex extension is off, so this has no effect. Turn it on under Extensions, Manage extensions.',
  old: 'Your Summaryception does not use Regex rules yet, so this has no effect. Update it under Extensions, Manage extensions.',
  option: '“Apply regex scripts to summarizer input” is off in Summaryception, so this has no effect. You find it there under Prompts.',
  preset: 'It rests now, because no Radiance Within preset is selected.',
});
export function renderSummaries(summaries) {
  if (!summaries) return '';
  const { on, why } = summaries;
  return card('Summaryception', 'What goes into the summaries it writes of your story.', switchRow({ label: 'Keep tracker notes out of summaries', on, action: 'settings:summaries',
    desc: on ? 'Summaryception reads the story only. Notebook secrets, planted seeds, World State, Bonds and every other hidden note of a reply stay out.'
      : 'Off: Summaryception reads the hidden notes of each reply along with the story. That costs tokens, and the notes can end up in a summary.' })
    + (on && SUMMARY_TROUBLE[why] ? `<p class="settings-note" role="status">${esc(SUMMARY_TROUBLE[why])}</p>` : '')
    + '<p class="settings-note">Your chat and your trackers stay as they are, and so do summaries already written. It works through a rule in SillyTavern’s Regex list, “Radiance Within: keep tracker notes out of summaries”.</p>', 'settings-summaries');
}
export function renderSettings(state) {
  // Without a chat there is no workspace to export, import or reset, only the settings themselves.
  const chat = state.host?.hasChat !== false;
  const workspace = state.host
    ? 'Manage the Radiance Within workspace for this chat.'
    : 'Manage this browser’s local workspace.';
  const everywhere = state.host?.sharing === true;
  const reach = state.host ? card('Where your settings apply', 'Your story language, blocks, switches, tracker fields and Writing Check options.',
    switchRow({ label: 'Use the same settings with every bot and chat', on: everywhere, action: 'settings:sharing',
      desc: everywhere ? 'A change in any chat now changes it in all of them. Turn this off and your other chats go back to the settings they had before.'
        : chat ? 'Off: a new bot or chat starts with the settings you changed last, and each chat then keeps its own. Turn this on and every chat uses the ones you see here.'
          : 'Off: a new bot or chat starts with these settings, and each chat then keeps its own. Turn this on and every chat uses these.' }) +
    '<p class="settings-note">Your preset and engine version are already the same everywhere. What a story has tracked always stays with that chat.</p>', 'settings-reach') : '';
  // Every system's switch in one place. Each is the same one its own page shows.
  const systems = card('Systems', 'While a system is off, nothing about it is sent to the AI or read from replies. What it has recorded is kept.', `<div class="sys-list">${SYSTEMS.map(system => systemRow(state, system.id)).join('')}</div>`);
  const people = renderPeoplePlace(state.nativeMode ? state.host?.dock : null);
  return reach + renderLanguageCard(state) + (people ? card('Character State', 'Where you see Character thoughts and Bonds, in every chat.', people, 'people-place') : '') + renderSummaries(state.nativeMode ? state.host?.summaries : null) + systems + (!chat ? card('Workspace', 'Each chat has a workspace of its own.', '<p>Open a chat to export, import or reset its workspace.</p>') : card('Workspace', workspace, `<div class="button-row">
    <button type="button" class="btn" data-action="export">${icon('download')}Export workspace</button>
    <button type="button" class="btn" data-action="import">${icon('upload')}Import workspace</button>
    <button type="button" class="btn btn-subtle" data-action="reset">${icon('reset')}Reset workspace</button>
  </div>`)) + card('About Radiance Within', 'You Make my Day Brighter', `<div class="settings-about">
    <span class="settings-spark">${icon('sun')}</span>
    <div><p>Radiance Within’s interface is based on Megumin Suite 11.5 by KazumaONIISAN / Arif-salah.</p>
    <div class="button-row">
      <a class="btn btn-subtle" href="https://github.com/Arif-salah/Megumin-Suite/tree/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d" target="_blank" rel="noopener noreferrer">${icon('code')}Original source</a>
      <a class="btn btn-subtle" href="https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/License" target="_blank" rel="noopener noreferrer">CC BY-NC 4.0</a>
    </div></div></div>`);
}
