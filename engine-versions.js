// Host side of Dev mode: imported versions live in SillyTavern's extension settings (as Megumin
// keeps its custom engines), and the live frame preset is saved through SillyTavern's preset manager.
import { createVersionStore, loadBuiltinSources } from './release/version-store.js';
import { buildFramePreset, frameName, matchesFrame, matchesOlderFrame } from './release/frame.js';
import { selectedMode } from './release-runtime.js';

export const SETTINGS_KEY = 'radianceWithin';

export function createHostVersionStore(getContext, loadBuiltin = () => loadBuiltinSources()) {
  return createVersionStore({
    read: () => getContext()?.extensionSettings?.[SETTINGS_KEY]?.devMode ?? null,
    write: value => {
      const ctx = getContext();
      if (!ctx?.extensionSettings) throw new Error('SillyTavern settings are unavailable.');
      const root = ctx.extensionSettings[SETTINGS_KEY] ??= {};
      root.devMode = value;
      ctx.saveSettingsDebounced?.();
    },
    loadBuiltin,
  });
}

function presetNames(ctx) {
  try { return ctx?.getPresetManager?.('openai')?.getAllPresets?.() ?? []; } catch { return []; }
}

export function frameStatus(getContext) {
  const ctx = getContext();
  const mode = selectedMode(ctx);
  return {
    name: frameName,
    api: ctx?.mainApi === 'openai' ? 'chat-completion' : 'other',
    installed: presetNames(ctx).includes(frameName),
    selected: mode === 'frame',
    intact: mode === 'frame' ? matchesFrame(ctx.chatCompletionSettings) : null,
    outdated: mode === 'frame' ? matchesOlderFrame(ctx.chatCompletionSettings) : false,
    legacySelected: mode === 'release',
  };
}

// Saves the frame as a Chat Completion preset. SillyTavern then selects it, as an import does.
// Only prompt cards and prompt-bearing utility fields are included; samplers and the
// connection stay as they are.
export async function installFrame(getContext, { overwrite = false } = {}) {
  const ctx = getContext();
  const manager = ctx?.getPresetManager?.('openai');
  if (typeof manager?.savePreset !== 'function') return { state: 'unavailable' };
  if (presetNames(ctx).includes(frameName) && !overwrite) return { state: 'exists' };
  await manager.savePreset(frameName, buildFramePreset());
  return { state: 'installed' };
}
