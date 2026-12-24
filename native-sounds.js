import { attachStorySlot } from './native-story-slot.js';

const SLOT = 'radiance-within:cinematic-sounds';
export const SOUND_RULE = 'Cinematic Sounds is enabled for this roleplay reply. When an action already causes a relevant, audible environmental sound, you may render its short phonetic cue in Markdown bold inside the narration’s single asterisks, keeping the outer pair: *The latch gives a **click**.* A spoken sound stays inside its quotation marks. Quiet beats may have none. Preserve the user’s actions, spoken dialogue and HUD fields. Do not add a sound, movement or line of dialogue solely to use this styling. In OOC discussion omit this feature.';

export function attachSounds({getContext,currentScope,storage,isReleaseSelected}) {
  function enabled(scope) {
    if (!scope || currentScope()!==scope) return false;
    try { return JSON.parse(storage.getItem(scope))?.values?.['onomatopoeia.enabled'] === true; } catch { return false; }
  }
  // Every story reply (new, swipe, regenerate, continue) gets the same optional styling rule.
  return attachStorySlot({getContext,currentScope,isReleaseSelected,name:SLOT,isOn:enabled,write:()=>SOUND_RULE});
}
