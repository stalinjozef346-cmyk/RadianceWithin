// What the lorebooks this chat reads say an organization is, for Fame & Infamy: the opening of the entry named
// after it, or the sentence that first names it. Looked up only while nothing says which side it is on, and kept
// until a book is changed, or the chat reads other books. Nothing is changed or saved.
import { activeBookNames } from './native-active-lore.js';
import { loreAbout } from './ui/group-lore.js';

const BOOKS = 24;
export function createGroupReader(getContext, importWorldInfo) {
  const known = new Map(), { eventSource, eventTypes, event_types } = getContext(), types = eventTypes ?? event_types ?? {};
  // A lorebook linked to the chat, the character or the persona while playing is told by no event of SillyTavern's.
  let from = '', round = 0;
  const forget = () => { round++; known.clear(); }, heard = [types.WORLDINFO_UPDATED, types.WORLDINFO_SETTINGS_UPDATED, types.CHAT_CHANGED].filter(Boolean);
  for (const type of heard) eventSource.on(type, forget);
  return {
    // { [name]: text } for the names an entry was found for.
    async read(names) {
      const ctx = getContext();
      if (names.length && typeof ctx.loadWorldInfo === 'function') {
        try {
          const books = [...(await activeBookNames(getContext, importWorldInfo)).keys()].slice(0, BOOKS), now = JSON.stringify(books);
          if (now !== from) { forget(); from = now; }
          const missing = names.filter(name => !known.has(name)), entries = [], mine = round;
          if (missing.length) for (const book of books) {
            const data = await ctx.loadWorldInfo(book).catch(() => null);
            if (data?.entries && typeof data.entries === 'object') for (const entry of Object.values(data.entries)) entries.push(entry);
          }
          // Another chat was opened meanwhile, or a book was saved: these are not its words.
          if (mine !== round) return {};
          for (const name of missing) known.set(name, loreAbout(name, entries));
        } catch { /* Without its lorebooks the story still tells which side a group is on. */ }
      }
      return Object.fromEntries(names.map(name => [name, known.get(name) ?? '']).filter(([, text]) => text));
    },
    dispose() { for (const type of heard) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, forget); known.clear(); },
  };
}
