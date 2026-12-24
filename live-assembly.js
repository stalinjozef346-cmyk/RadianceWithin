// Fills the live frame's slot macros from the active engine version, the way Megumin Suite
// fills its [[tags]]: same slots, same think/CoT rule, SillyTavern macros such as {{user}}
// resolved in the text, empty slots left out. Doing it as SillyTavern macros means the text is
// in place before SillyTavern counts tokens and trims history.
import { SLOTS, macroName, meguminCleanup, versionSections } from './release/engine-format.js';
import { frameIdentifier, enabledSlots } from './release/frame.js';
import { meguminDict, fillMeguminMessages } from './megumin-preset.js';

// addonOn(key): whether the add-on a slot belongs to (Dialogue Colors) is switched on for the
// chat being answered. An add-on slot sends nothing while it is off, as Megumin leaves [[COLOR]] empty.
// personal(): the rules for the story language and your pronouns, from the Settings page, as
// { pronouns, language }. They are yours, not an engine's, so a preset made of [[tags]] gets
// them with every version.
export function createLiveAssembly({ getContext, store, addonOn = () => false, personal = () => null }) {
  let handed = new Map();
  let cache = { version: null, sections: null };
  let registered = null; // 'new' (experimental macro engine) or 'legacy', whichever this host reads
  let resolving = false;
  const names = SLOTS.map(slot => macroName(slot.key));

  function rawSections() {
    const version = store.active();
    if (!version) return null;
    if (cache.version !== version) cache = { version, sections: new Map(versionSections(version).map(s => [s.key, s.text])) };
    return cache.sections;
  }
  const slotFor = new Map(SLOTS.map(slot => [slot.key, slot]));
  function addonAllows(key) {
    const addon = slotFor.get(key)?.addon;
    if (!addon) return true;
    try { return addonOn(addon) === true; } catch { return false; }
  }
  function fill(key) {
    if (resolving) return ''; // A slot macro inside engine text must not repeat whole sections.
    const sections = rawSections();
    const raw = addonAllows(key) ? sections?.get(key) ?? '' : '';
    // As in Megumin, a slot whose text is only whitespace counts as empty and is not sent.
    if (!raw.trim()) { handed.set(key, ''); return ''; }
    resolving = true;
    try {
      const substitute = getContext()?.substituteParams;
      let value = typeof substitute === 'function' ? String(substitute(raw) ?? '') : raw;
      if (!value.trim()) value = '';
      handed.set(key, value);
      // The experimental engine unescapes \{ and \} once more over the whole card after a macro
      // returns. The text was already resolved once (Megumin's single pass), so protect it.
      return registered === 'new' ? value.replace(/\\(?=[{}])/g, '\\\\') : value;
    } finally {
      resolving = false;
    }
  }

  // Register with the macro system this host reads: the new registry when SillyTavern's
  // experimental macro engine is on (1.19's default), the legacy list when it is off.
  // Re-register if that switch changes between requests.
  function register() {
    const ctx = getContext();
    const want = ctx?.powerUserSettings?.experimental_macro_engine && typeof ctx?.macros?.register === 'function' ? 'new' : 'legacy';
    if (registered === want) return;
    unregister();
    for (const slot of SLOTS) {
      const name = macroName(slot.key);
      const handler = () => fill(slot.key);
      const description = `Radiance Within: ${slot.label} from the active engine version.`;
      try {
        if (want === 'new') ctx.macros.register(name, { handler, description });
        else ctx?.registerMacro?.(name, handler, description);
      } catch { /* Reported by the section check as a missing section. */ }
    }
    registered = want;
  }
  function unregister() {
    if (!registered) return;
    const ctx = getContext();
    for (const name of names) {
      try {
        if (registered === 'new') ctx?.macros?.registry?.unregisterMacro?.(name);
        else ctx?.unregisterMacro?.(name);
      } catch { /* ignore */ }
    }
    registered = null;
  }

  return {
    register,
    // Called before each generation: make sure the built-in text is loaded and the macros are
    // registered for the current macro engine, then forget what the previous request received.
    async prepare() {
      await store.ensureLoaded();
      register();
      handed = new Map();
    },
    // Sections a story request must carry, each exactly once and in order, with the text the
    // macros handed out for this request. Every non-empty section is expected; only the
    // prefill card may be switched off, as in Megumin, where it is off unless you turn it on.
    expectedSections(settings) {
      const sections = rawSections();
      if (!sections) return { sections: [], missing: ['engine'] };
      const on = new Set(enabledSlots(settings));
      const expected = [];
      const missing = [];
      for (const slot of SLOTS) {
        if (!sections.get(slot.key)?.trim() || (slot.key === 'prefill' && !on.has('prefill'))) continue;
        // An add-on that was off for this request sent nothing, and nothing is expected of it.
        if (slot.addon && (handed.get(slot.key) === '' || !addonAllows(slot.key))) continue;
        const value = handed.get(slot.key);
        if (typeof value !== 'string' || !value) { missing.push(slot.key); continue; }
        expected.push({ identifier: frameIdentifier(slot.key), key: slot.key, role: slot.role, content: value });
      }
      return { sections: expected, missing };
    },
    // A Megumin Suite preset (V11 Universal): fill its [[tags]] in the prepared messages from the
    // active engine version. Returns what each tag received, for the request check.
    async fillMegumin(messages) {
      await store.ensureLoaded();
      const sections = rawSections();
      if (!sections) return fillMeguminMessages(messages, {});
      const substitute = getContext()?.substituteParams;
      let extras = null;
      try { extras = personal() ?? null; } catch { /* Both tags stay empty. */ }
      return fillMeguminMessages(messages, meguminDict(sections, { colorOn: addonAllows('dialogueColor'), extras }),
        text => typeof substitute === 'function' ? substitute(text) : text);
    },
    // The preset's own Inner Chatter text, or '' when it has none.
    innerChatter() {
      const text = store.active()?.engine?.npc_inner_chatter;
      return typeof text === 'string' ? meguminCleanup(text).trim() : '';
    },
    dispose: unregister,
  };
}
