// "Continue in a new chat": the story goes on in a fresh chat of the same character. The last
// replies go along as they are, and so does everything tracked; the old chat stays as it was.
import { scopeParts, keyFromParts } from './host-state.js';
import { isWrittenReply } from './ui/reply-blocks.js';
import { movedPlaces } from './ui/message-place.js';
import { normalizeState } from './ui/workspace-state.js';

const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value);
const snippetsOf = store => Array.isArray(store?.layers) ? store.layers.flat().filter(isRecord) : [];

// Where the new chat starts: with what the player wrote before the last `count` replies.
export function startOf(chat, count) {
  let from = chat.length;
  for (let left = count; left > 0 && from > 0;) if (isWrittenReply(chat[--from])) left--;
  while (from > 0 && chat[from - 1]?.is_user) from--;
  return from;
}
// Summaryception's memory as its own Import carries it into another chat ("Carry Over as Earlier
// History"): the summaries stay, and the numbers of the messages they were made from go.
function earlierHistory(store) {
  const strip = ({ turnRange, span, stale, ...rest }) => ({ ...rest, text: String(rest.text ?? ''), imported: true, span: null });
  return { ...(store.lineage === undefined ? {} : { lineage: store.lineage }), layers: store.layers.map(layer => (Array.isArray(layer) ? layer : []).filter(isRecord).map(strip)), summarizedUpTo: -1, ghostedIndices: [],
    archive: isRecord(store.archive) ? Object.fromEntries(Object.entries(store.archive).filter(([, item]) => isRecord(item)).map(([id, item]) => [id, strip(item)])) : {} };
}
// What would go along now: { replies, open, summaries }, or null while there is nothing to go on
// from. With summaries, `open` counts the replies that are in none yet: all of those go along, or
// they would be in no memory at all.
export function nextChatPlan(ctx) {
  const chat = ctx?.chat;
  if (!Array.isArray(chat) || ctx.groupId != null || ctx.characters?.[ctx.characterId]?.avatar === undefined) return null;
  const replies = chat.filter(isWrittenReply).length, store = ctx.chatMetadata?.summaryception, summaries = snippetsOf(store).length;
  if (!replies) return null;
  const upTo = summaries && Number.isSafeInteger(store.summarizedUpTo) ? store.summarizedUpTo : -1;
  return { replies, summaries, open: summaries ? chat.slice(upTo + 1).filter(isWrittenReply).length : 0 };
}

const PART = / - Part (\d+)$/;
export function nextName(name, taken) {
  const base = name.replace(PART, ''), used = new Set(taken.map(item => item.toLowerCase()));
  for (let part = Number(PART.exec(name)?.[1] ?? 1) + 1; ; part++) if (!used.has(`${base} - Part ${part}`.toLowerCase())) return `${base} - Part ${part}`;
}

// state: the workspace with everything the replies said taken into its records. count: how many
// replies go along when there are no summaries. Resolves to the new chat's name; throws with a
// message for the person, and then nothing was made.
export async function continueInNewChat({ getContext, scope, storage, state, count, fetch: send, busy = () => false }) {
  const ctx = getContext(), plan = nextChatPlan(ctx), parts = scopeParts(scope);
  if (!plan || parts?.[1] !== 'character') throw new Error('Open a chat with one character first.');
  if (busy()) throw new Error('Wait until the reply is finished.');
  const { chat, chatMetadata = {} } = ctx, character = ctx.characters[ctx.characterId], old = chatMetadata.summaryception;
  const from = plan.summaries ? Math.min(old.summarizedUpTo + 1, startOf(chat, 1)) : startOf(chat, Math.max(1, count));
  const messages = structuredClone(chat.slice(from));
  for (const message of messages) if (message.extra?.sc_ghosted) { delete message.extra.sc_ghosted; message.is_system = false; }
  // SillyTavern's own Summarize keeps its summary in the message it was made after.
  if (messages.length > 1 && !messages.slice(0, -1).some(message => message.extra?.memory)) {
    const memory = chat.slice(0, from).findLast(message => message?.extra?.memory)?.extra.memory;
    if (memory) messages[0].extra = { ...messages[0].extra, memory };
  }
  // Like a branch: the chat's own settings go along. What counts messages does not.
  const { summaryception, ...metadata } = structuredClone(chatMetadata);
  for (const name of ['timedWorldInfo', 'lastInContextMessageId']) delete metadata[name];
  Object.assign(metadata, { main_chat: character.chat, integrity: ctx.uuidv4() }, plan.summaries ? { summaryception: earlierHistory(summaryception) } : {});

  const post = async (url, body) => { const answer = await send(url, { method: 'POST', cache: 'no-cache', headers: ctx.getRequestHeaders(), body: JSON.stringify(body) }); if (!answer.ok) throw new Error(`${url}: ${answer.status}`); return answer.json(); };
  let name;
  try {
    const files = await post('/api/characters/chats', { avatar_url: character.avatar, simple: true });
    name = nextName(character.chat, (Array.isArray(files) ? files : []).map(file => String(file?.file_name ?? '').replace(/\.jsonl$/i, '')));
  } catch { throw new Error('SillyTavern did not answer. Check that it is still running.'); }
  const text = JSON.stringify(normalizeState({ ...state, values: movedPlaces(state.values, from, chat.length) }, { nativeMode: true }));
  const key = keyFromParts([...parts.slice(0, 3), name, parts[4]]);
  // The records first: without them the new chat would start from nothing.
  try { storage.setItem(key, text); } catch { throw new Error('Your browser’s storage is full, so no new chat was made. Delete chats you no longer need, then try again.'); }
  try {
    if (busy() || getContext().chat !== chat) throw new Error('The chat changed.');
    await post('/api/chats/save', { ch_name: character.name, file_name: name, chat: [{ chat_metadata: metadata, user_name: 'unused', character_name: 'unused' }, ...messages], avatar_url: character.avatar, force: false });
  } catch {
    storage.removeItem(key);
    throw new Error('The new chat could not be saved. This chat is as it was.');
  }
  await ctx.openCharacterChat(name);
  return name;
}
