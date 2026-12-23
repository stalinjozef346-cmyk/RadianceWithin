// The SillyTavern lore this chat is reading, for Abilities and story currency
// suggestions. It gathers the same sources SillyTavern scans (global, the
// character's books, the chat's book and the persona's book) and keeps the
// entries that apply now: constant entries, and entries whose keys appear in
// the recent messages. The persona's book is kept whole, since it describes
// your character. Nothing is changed or saved; it is read on demand.
const LIMITS = Object.freeze({ entries: 200, content: 6000, recent: 12, title: 240 });
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
const fold = value => String(value ?? '').toLowerCase();

// Which books are active, and where each comes from.
export async function activeBookNames(getContext, importWorldInfo = () => import('/scripts/world-info.js')) {
  const ctx = getContext();
  let wi = {};
  try { wi = await importWorldInfo(); } catch { wi = {}; }
  const books = new Map();
  const add = (name, scope) => { if (typeof name === 'string' && name.trim() && !books.has(name)) books.set(name, scope); };
  const persona = ctx.powerUserSettings?.persona_description_lorebook;
  add(persona, 'persona');
  add(ctx.chatMetadata?.[wi.METADATA_KEY ?? 'world_info'], 'chat');
  const character = ctx.characters?.[ctx.characterId];
  add(character?.data?.extensions?.world, 'character');
  const file = typeof character?.avatar === 'string' ? character.avatar.replace(/\.[^.]+$/, '') : '';
  const extra = (wi.world_info?.charLore ?? []).find(item => item?.name === file)?.extraBooks;
  for (const name of Array.isArray(extra) ? extra : []) add(name, 'character');
  for (const name of Array.isArray(wi.selected_world_info) ? wi.selected_world_info : []) add(name, 'global');
  return books;
}

export function pickEntries(book, entries, recentText, { scope = 'global', limit = LIMITS.entries } = {}) {
  const text = fold(recentText);
  const picked = [];
  for (const entry of entries) {
    if (picked.length >= limit) break;
    if (!isRecord(entry) || entry.disable === true || typeof entry.content !== 'string' || !entry.content.trim()) continue;
    const keys = [...(Array.isArray(entry.key) ? entry.key : []), ...(Array.isArray(entry.keysecondary) ? entry.keysecondary : [])].filter(key => typeof key === 'string' && key.trim());
    const applies = scope === 'persona' || entry.constant === true || keys.some(key => !/^\/.*\/[a-z]*$/i.test(key) && text.includes(fold(key.trim())));
    if (!applies) continue;
    picked.push({ id: `uid-${entry.uid}`, title: String(entry.comment || keys[0] || `Entry ${entry.uid}`).slice(0, LIMITS.title), keys: keys.slice(0, 16), content: entry.content.slice(0, LIMITS.content), enabled: true });
  }
  return picked;
}

// { books: [{ id, name, scope, mode: 'included', entries }] }, for the workspace's lore readers.
export async function readActiveLore(getContext, options = {}) {
  const ctx = getContext();
  if (typeof ctx?.loadWorldInfo !== 'function') return { books: [] };
  const names = await activeBookNames(getContext, options.importWorldInfo);
  const chat = Array.isArray(ctx.chat) ? ctx.chat : [];
  const recent = chat.slice(-LIMITS.recent).map(message => typeof message?.mes === 'string' ? message.mes : '').join('\n');
  const books = [];
  let left = LIMITS.entries;
  for (const [name, scope] of names) {
    if (left <= 0) break;
    let data = null;
    try { data = await ctx.loadWorldInfo(name); } catch { data = null; }
    const entries = Object.values(isRecord(data?.entries) ? data.entries : {});
    const picked = pickEntries(name, entries, recent, { scope, limit: left });
    left -= picked.length;
    if (picked.length) books.push({ id: `st-${scope}-${name}`.slice(0, 100), name: `${name} (SillyTavern, ${scope})`, scope, mode: 'included', active: true, entries: picked });
  }
  return { books };
}
