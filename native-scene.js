// Reply panels for story replies: Character thoughts and your own custom
// blocks (ui/reply-panels.js). Each story reply is asked for them while they are in
// your block stack, and the World State pop-up shows what the replies wrote.
import { panelBlocks, panelPrompt, readPanels, shownBlocks } from './ui/reply-panels.js';
import { notebookOn } from './ui/notebook-model.js';
import { personaNames } from './native-family.js';
export { customBlockTags, inStack, keptBlocks, lastTag, PANEL_TAGS, panelBlocks, panelPrompt, parseChatter, parseRows, readPanels, shownBlocks } from './ui/reply-panels.js';

const SLOT = 'radiance-within:reply-panels';
// A Continue carries on the same reply, which already has its panels.
const STORY_TYPES = ['normal', 'swipe', 'regenerate'];
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);

// innerChatter(): the Inner Chatter text of the preset version in use, or ''.
export function attachScene({ getContext, currentScope, storage, isReleaseSelected, innerChatter = () => '' }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  let epoch = 0, slot = false, disposed = false, held = null;
  // GENERATION_STOPPED runs first: SillyTavern does not wait for it.
  const on = (key, fn, first = false) => { if (types?.[key]) { listeners.push([types[key], fn]); if (first && typeof eventSource.makeFirst === 'function') eventSource.makeFirst(types[key], fn); else eventSource.on(types[key], fn); } };
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return isRecord(v) ? v : null; } catch { return null; }
  }
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  const players = chat => { const user = userName(); return [user, ...personaNames(chat, user)].filter(Boolean); };
  const chatterText = () => { try { const text = innerChatter(); return typeof text === 'string' ? text : ''; } catch { return ''; } };
  const names = () => ({ user: userName(), char: typeof getContext().name2 === 'string' ? getContext().name2.trim().slice(0, 80) : '' });
  function clear() {
    epoch++;
    held = null;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
  function place(entry) {
    slot = true;
    // ST 1.19 IN_CHAT, depth zero, system role. Excluded from World Info scanning.
    getContext().setExtensionPrompt(SLOT, entry.prompt, 1, 0, false, 0, entry.filter);
  }
  let placed = null;
  async function start(type, options, dryRun) {
    if (dryRun !== false) return;
    const kind = type || 'normal';
    // A quiet generation or Impersonate during a story reply (a quick reply's /gen, an
    // expression check) is not asked for panels, and leaves the story reply's in place.
    if (kind === 'quiet' || kind === 'impersonate' || options?.quiet_prompt) {
      if (slot && placed) { held = placed; slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
      return;
    }
    clear();
    if (!STORY_TYPES.includes(kind) || options?.automatic_trigger || options?.quiet_prompt || options?.quietToLoud || options?.signal?.aborted) return;
    const scope = currentScope(), chat = getContext().chat, version = epoch;
    const current = () => !disposed && version === epoch && getContext().chat === chat && !options?.signal?.aborted && panelBlocks(values(scope)).length > 0;
    if (!current()) return;
    try {
      if (await isReleaseSelected() !== true || !current()) return;
      const v = values(scope), blocks = panelBlocks(v);
      const last = Array.isArray(chat) ? chat.length - 1 : -1;
      const skip = ['swipe', 'regenerate'].includes(kind) && chat?.[last]?.is_user === false ? last : -1;
      const prompt = panelPrompt(blocks, { ...names(), previous: readPanels(chat, blocks, { skip, players: players(chat), names: names() }), notebook: notebookOn(v), chatter: chatterText() });
      if (!prompt || !current()) return;
      placed = { prompt, filter: async () => current() && await isReleaseSelected() === true && current() };
      place(placed);
    } catch { if (version === epoch) clear(); }
  }
  // The request of a quiet generation or Impersonate puts the held panels back; the story
  // request uses them up. A generation's end does not: a quiet generation can end while the
  // story prompt is built. Panels left by a story generation that sent nothing (a slash
  // command) are replaced at the next story generation and held out of the others.
  function sent(data) {
    if (data?.type === 'quiet' || data?.type === 'impersonate') { if (held) { const entry = held; held = null; place(entry); } return; }
    clear();
  }
  const clearAll = () => clear();
  on('GENERATION_STARTED', start);
  on('CHAT_COMPLETION_SETTINGS_READY', sent);
  on('GENERATION_STOPPED', clearAll, true);
  for (const type of ['CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED']) on(type, clearAll);
  return {
    // The shown blocks and the latest reply's panels, for the World State pop-up.
    view() {
      const scope = currentScope(), v = values(scope);
      if (!scope || !v) return null;
      const chat = getContext().chat;
      return { blocks: shownBlocks(v), panels: readPanels(chat, panelBlocks(v).filter(block => !block.hidden), { players: players(chat), names: names() }) };
    },
    // Every block a reply writes, with what the replies wrote so far, for the Blocks page.
    read() {
      const v = values(currentScope()), chat = getContext().chat;
      return v ? { panels: readPanels(chat, panelBlocks(v), { players: players(chat), names: names() }), ...names() } : null;
    },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
