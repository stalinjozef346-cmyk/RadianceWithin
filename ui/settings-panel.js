import { icon, card } from './ui.js';
import { renderCurrencyCard } from './world-currency.js';

export const settingsDefaults = {};

export function renderSettings(state) {
  const workspace = state.host
    ? 'Manage the Radiance Within workspace for this chat.'
    : 'Manage this browser’s local workspace.';
  return renderCurrencyCard(state) + card('Workspace', workspace, `<div class="button-row">
    <button type="button" class="btn" data-action="export">${icon('download')}Export workspace</button>
    <button type="button" class="btn" data-action="import">${icon('upload')}Import workspace</button>
    <button type="button" class="btn btn-subtle" data-action="reset">${icon('reset')}Reset workspace</button>
  </div>`) + card('About Radiance Within', 'You Make my Day Brighter', `<div class="settings-about">
    <span class="settings-spark">${icon('sun')}</span>
    <div><p>Radiance Within’s interface is based on Megumin Suite 11.5 by KazumaONIISAN / Arif-salah.</p>
    <div class="button-row">
      <a class="btn btn-subtle" href="https://github.com/Arif-salah/Megumin-Suite/tree/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d" target="_blank" rel="noopener noreferrer">${icon('code')}Original source</a>
      <a class="btn btn-subtle" href="https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/License" target="_blank" rel="noopener noreferrer">CC BY-NC 4.0</a>
    </div></div></div>`);
}
