import { icon, card, switchRow } from './ui.js';
import { renderCurrencyCard } from './world-currency.js';

export const settingsDefaults = {};

export function renderSettings(state) {
  // Without a chat there is no workspace to export, import or reset, only the settings themselves.
  const chat = state.host?.hasChat !== false;
  const workspace = state.host
    ? 'Manage the Radiance Within workspace for this chat.'
    : 'Manage this browser’s local workspace.';
  const everywhere = state.host?.sharing === true;
  const reach = state.host ? card('Where your settings apply', 'Your blocks, switches, tracker fields and Writing Check options.',
    switchRow({ label: 'Use the same settings with every bot and chat', on: everywhere, action: 'settings:sharing',
      desc: everywhere ? 'A change in any chat now changes it in all of them. Turn this off and your other chats go back to the settings they had before.'
        : chat ? 'Off: a new bot or chat starts with the settings you changed last, and each chat then keeps its own. Turn this on and every chat uses the ones you see here.'
          : 'Off: a new bot or chat starts with these settings, and each chat then keeps its own. Turn this on and every chat uses these.' }) +
    '<p class="settings-note">Your preset and engine version are already the same everywhere. What a story has tracked, its character colors and its currencies always stay with that chat.</p>', 'settings-reach') : '';
  return reach + renderCurrencyCard(state) + (!chat ? card('Workspace', 'Each chat has a workspace of its own.', '<p>Open a chat to export, import or reset its workspace.</p>') : card('Workspace', workspace, `<div class="button-row">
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
