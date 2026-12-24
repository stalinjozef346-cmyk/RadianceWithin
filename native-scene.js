// Reply panels for story replies: Character thoughts and your own custom
// blocks (ui/reply-panels.js). Each story reply is asked for them while they are in
// your block stack. The World State pop-up shows the custom blocks, and the bar
// under each reply shows its thoughts.
import { lastTag, panelBlocks, panelPrompt, readPanels, replyThoughts, shownBlocks } from './ui/reply-panels.js';
import { isStoryReply } from './ui/reply-blocks.js';
import { notebookOn } from './ui/notebook-model.js';
import { personaNames } from './native-family.js';
import { attachStorySlot } from './native-story-slot.js';
export { customBlockTags, inStack, keptBlocks, lastTag, PANEL_TAGS, panelBlocks, panelPrompt, parseChatter, parseRows, readPanels, shownBlocks } from './ui/reply-panels.js';

const SLOT = 'radiance-within:reply-panels';
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);

// innerChatter(): the Inner Chatter text of the preset version in use, or ''.
export function attachScene({ getContext, currentScope, storage, isReleaseSelected, innerChatter = () => '' }) {
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return isRecord(v) ? v : null; } catch { return null; }
  }
  const userName = () => { const name = getContext().name1; return typeof name === 'string' ? name.trim().slice(0, 80) : ''; };
  const players = chat => { const user = userName(); return [user, ...personaNames(chat, user)].filter(Boolean); };
  const chatterText = () => { try { const text = innerChatter(); return typeof text === 'string' ? text : ''; } catch { return ''; } };
  const names = () => ({ user: userName(), char: typeof getContext().name2 === 'string' ? getContext().name2.trim().slice(0, 80) : '' });
  function promptFor(scope, kind) {
    const v = values(scope), chat = getContext().chat, last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = kind !== 'normal' && chat?.[last]?.is_user === false ? last : -1;
    let blocks = panelBlocks(v);
    // A Continue goes on with the same reply: one cut off before its panels still writes
    // them, and a panel it already holds is not asked for twice.
    if (kind === 'continue') blocks = isStoryReply(chat?.[last]) ? blocks.filter(block => lastTag(chat[last].mes, block.tag) === null) : [];
    return panelPrompt(blocks, { ...names(), previous: readPanels(chat, blocks, { skip, players: players(chat), names: names() }), notebook: notebookOn(v), chatter: chatterText() });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: SLOT, isOn: scope => panelBlocks(values(scope)).length > 0, write: promptFor });
  return {
    // The shown blocks and the latest reply's panels, for the World State pop-up.
    view() {
      const scope = currentScope(), v = values(scope);
      if (!scope || !v) return null;
      const chat = getContext().chat;
      return { blocks: shownBlocks(v), panels: readPanels(chat, panelBlocks(v).filter(block => !block.hidden), { players: players(chat), names: names() }) };
    },
    // What the bar under each reply may show: whether Bonds has its block, and a reader of one
    // reply's thoughts (speaker: its sender, when that is somebody of the story), or null while that block is off or hidden.
    bar() {
      const v = values(currentScope());
      if (!v) return null;
      const ids = shownBlocks(v).map(block => block.id), own = players(getContext().chat);
      return { bonds: ids.includes('bonds'), thoughts: ids.includes('chatter') ? (message, speaker) => replyThoughts(message, own, speaker) : null };
    },
    // Every block a reply writes, with what the replies wrote so far, for the Blocks page.
    read() {
      const v = values(currentScope()), chat = getContext().chat;
      return v ? { panels: readPanels(chat, panelBlocks(v), { players: players(chat), names: names() }), ...names() } : null;
    },
    dispose: slot.dispose,
  };
}
