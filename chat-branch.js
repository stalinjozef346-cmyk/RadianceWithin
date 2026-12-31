// What a branch or checkpoint takes along from the chat it was made from.
import { createAbilitiesReader } from './native-abilities.js';
import { createBodyReader } from './native-body.js';
import { createBondsReader } from './native-bonds.js';
import { createFameReader } from './native-reputation.js';
import { createNotebookReader } from './native-notebook.js';
import { createQuestsReader } from './native-quests.js';
import { createRivalsReader } from './native-rivals.js';
import { createSeedsReader } from './native-seeds.js';
import { createWorldReader } from './native-world.js';

// Not taken from replies: it always comes along.
const ALWAYS = ['dialogueColors.assignments', 'familyTree.bots', 'familyTree.activeBotId', 'familyTree.absorbed', 'familyTree.before', 'npcRelations.data', 'npcRelations.absorbed', 'npcRelations.before',
  'buildingLayout.locations', 'buildingLayout.scene', 'buildingLayout.rooms', 'buildingLayout.absorbed', 'blockStack.oldTags', 'writing.ignore', 'world.currencies', 'bonds.base', 'bonds.standing'];
// Every part that mixes what the replies reported with what you set yourself.
const PARTS = [
  ['world', createWorldReader, ['world.', 'inventory.', 'demo.world.']],
  ['bonds', createBondsReader, ['bonds.']],
  ['questState', createQuestsReader, ['questState.']],
  ['bodyState', createBodyReader, ['bodyState.']],
  ['abilities', createAbilitiesReader, ['abilities.']],
  ['reputation', createFameReader, ['reputation.']],
  ['rivalState', createRivalsReader, ['rivalState.']],
  ['notebook', createNotebookReader, ['notebook.', 'demo.notebook']],
  ['seeds', createSeedsReader, ['seeds.']],
];
const list = value => Array.isArray(value) ? value : [];

// Every version of every reply, so a reply that was swiped since still counts as here.
function versions(chat) {
  const out = [];
  for (const message of list(chat)) {
    if (!message || message.is_user) continue;
    out.push(message);
    if (Array.isArray(message.swipes) && message.swipes.length > 1) message.swipes.forEach((mes, i) => {
      if (i !== message.swipe_id && typeof mes === 'string') out.push({ ...message, mes, swipe_id: i, extra: message.swipe_info?.[i]?.extra ?? message.extra });
    });
  }
  return out;
}
// Whether everything taken into the stored records of a part was said in this chat: then
// they fit it as they are. The one reply they end with may have been written anew since.
function settled(values, name, read, chat, told) {
  const taken = list(values[`${name}.absorbed`]);
  if (!taken.length) return true;
  const found = read(told), here = new Set((Array.isArray(found) ? found : list(found?.replies)).map(reply => reply.key));
  let from = taken.length;
  while (from > 0 && !here.has(taken[from - 1])) from--;
  const rest = taken.slice(from);
  // What the last few of them changed is noted (last-reply.js), so those need not be here at all.
  const noted = new Set(), see = note => { if (note) { list(note.keys).forEach(key => noted.add(key)); see(note.earlier); } };
  see(values[`${name}.before`]);
  if (rest.every(key => noted.has(key))) return true;
  const tail = list(values[`${name}.tailKeys`]), at = values[`${name}.tailIndex`];
  return !rest.length || Number.isSafeInteger(at) && at >= 0 && at < chat.length && rest.every(key => tail.includes(key));
}
// The names of the values a branch keeps, in groups that belong together. A part whose
// records hold later replies of the other chat is left out; it is rebuilt from the replies here.
export function branchValues(values, chat) {
  if (!values || typeof values !== 'object') return [];
  const told = versions(chat), names = Object.keys(values);
  return [...ALWAYS.map(name => [name]), ...PARTS.filter(([name, reader]) => {
    try { return settled(values, name, reader(), list(chat), told); } catch { return false; }
  }).map(([, , prefixes]) => names.filter(key => prefixes.some(prefix => key.startsWith(prefix))))];
}
// The systems switched off in the other chat, of those whose records came along: what replies say
// about them until they are back on does not count here either (ui/system-switch.js).
const PART_OF = { world: 'world', inventory: 'world', bonds: 'bonds', abilities: 'abilities', quests: 'questState', body: 'bodyState', family: 'familyTree', reputation: 'reputation', rivals: 'rivalState', relationships: 'npcRelations', notebook: 'notebook', seeds: 'seeds' };
export const branchLeft = (values, names) => list(values?.['systems.left']).filter(id => names.includes(`${PART_OF[id]}.absorbed`));
