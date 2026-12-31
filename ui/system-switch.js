// Switching a story system on or off, the same way from its page, the Settings page and the block
// stack. Off, what the story did with it so far is taken into its records first. Back on, it goes
// on from there: what replies say about it while it is off in this chat never counts.
import { SYSTEMS, systemOf, systemOn } from './systems.js';
import { paletteRows } from './speaker-colors.js';
import { handleWorldAction } from './world-panels.js';
import { absorbBonds } from './bonds-panels.js';
import { absorb as absorbAbilities } from './abilities.js';
import { takeInQuests } from './quest-state.js';
import { switchBodyTracking } from './body-state.js';
import { familyTakeIn } from './family-tracking.js';
import { takenIn as fameTakenIn } from './reputation.js';
import { takenIn as rivalsTakenIn } from './rivals-own.js';
import { relationsTakeIn } from './relations-tracking.js';
import { peopleMet } from './npc-relationships.js';
import { absorbNotebook } from './story-panels.js';
import { absorb as absorbSeeds } from './seeds.js';
import { takeInRooms } from './building-layout.js';

// The World State and the Inventory share one record, and its page's own action takes it in.
const quiet = state => ({ state, changed() {}, render() {}, toast() {} });
const takeInWorld = part => state => { handleWorldAction('world:tracking', { dataset: { part } }, quiet(state)); };
// read: where the host lists the replies that report on it. name: how its values begin. takeIn: writes
// what those replies did so far into the records.
const RECORDS = {
  world: { read: 'worldState', name: 'world', takeIn: takeInWorld('world') },
  inventory: { read: 'worldState', name: 'world', takeIn: takeInWorld('inventory') },
  bonds: { read: 'bonds', name: 'bonds', takeIn: state => absorbBonds({ state }) },
  abilities: { read: 'abilities', name: 'abilities', takeIn: state => absorbAbilities({ state }) },
  quests: { read: 'quests', name: 'questState', takeIn: takeInQuests },
  // Its own option for what the story may change stays as it was.
  body: { read: 'body', name: 'bodyState', takeIn(state) { const on = state.values['bodyState.tracking']; switchBodyTracking(state, false); state.values['bodyState.tracking'] = on; } },
  family: { read: 'family', name: 'familyTree', takeIn: state => Object.assign(state.values, familyTakeIn(state)) },
  reputation: { read: 'reputation', name: 'reputation', takeIn: state => Object.assign(state.values, fameTakenIn(state)) },
  rivals: { read: 'rivals', name: 'rivalState', takeIn: state => Object.assign(state.values, rivalsTakenIn(state)) },
  relationships: { read: 'relations', name: 'npcRelations', takeIn: state => Object.assign(state.values, relationsTakeIn(state, peopleMet(state))) },
  notebook: { read: 'notebook', name: 'notebook', takeIn: state => absorbNotebook({ state }) },
  seeds: { read: 'seeds', name: 'seeds', takeIn: state => absorbSeeds({ state }) },
};
const KEYS_MAX = 20000;

// The stack with a block added. Each goes next to what it belongs with.
export function withBlock(stack, id) {
  const list = [...stack], at = other => list.indexOf(other);
  if (list.includes(id)) return list;
  if (id === 'world' && list.includes('inventory')) list.splice(at('inventory'), 0, id);
  else if (id === 'inventory' && list.includes('world')) list.splice(at('world') + 1, 0, id);
  else if (id === 'quests' && list.includes('world')) list.splice(at(list.includes('inventory') ? 'inventory' : 'world') + 1, 0, id);
  else list.push(id);
  return list;
}
const left = state => Array.isArray(state.values['systems.left']) ? state.values['systems.left'] : [];

// Before a system goes off in this chat: its records are brought up to now. Without a chat there are none.
export function leaveSystem(state, id) {
  if (!systemOn(state.values, id) || state.nativeMode && state.host?.hasChat === false) return;
  RECORDS[id]?.takeIn(state);
  state.values['systems.left'] = [...new Set([...left(state), id])];
}
// Whether this chat's replies, or the character's own status block, say anything about it.
function told(state, record) {
  try { const host = state.host?.[record.read]; return [host?.replies, host?.card].some(list => Array.isArray(list) && list.length > 0); } catch { return false; }
}
// The colors the story gave to speakers stand in its replies alone.
function takeInColors(state) {
  let story = [];
  try { story = state.host?.colors?.story ?? []; } catch { return; }
  const own = state.values['dialogueColors.assignments'];
  if (!systemOn(state.values, 'colors') || !Array.isArray(own) || !Array.isArray(story)) return;
  const ids = new Set(own.map(item => item.id));
  state.values['dialogueColors.assignments'] = [...own, ...paletteRows(state.values, story).filter(row => row.story).map((row, index) => {
    let id = `story_${index + 1}`;
    while (ids.has(id)) id += '_';
    ids.add(id);
    return { id, sourceAvatar: '', name: row.name, traits: '', color: row.color, avoid: '' };
  })];
}
// For a copy that leaves the chat, such as an export: what the story tracked by itself is written into
// the records of this state, and every switch stays as it is. One that was switched off from another
// chat is read as when it comes back on: its replies still count.
export function takeInStory(state) {
  takeInColors(state);
  takeInRooms(state);
  const v = state.values, switches = [...SYSTEMS.map(system => system.key), 'blockStack.order'].filter(key => Object.hasOwn(v, key));
  for (const [id, record] of Object.entries(RECORDS)) {
    if (!told(state, record) || !systemOn(v, id) && left(state).includes(id)) continue;
    const { key, block } = systemOf(id), before = { ...v };
    v[key] = true;
    if (block) v['blockStack.order'] = withBlock(Array.isArray(v['blockStack.order']) ? v['blockStack.order'] : [], block);
    try { record.takeIn(state); }
    catch { for (const name of Object.keys(v)) delete v[name]; Object.assign(v, before); /* Its saved records go along as they are. */ }
    for (const name of switches) v[name] = before[name];
  }
  return state;
}
// Replies written while it was off here are left out. Where it was switched off from another chat,
// its records were not brought up to then, so every reply still counts.
function leaveOut(state, id) {
  const record = RECORDS[id];
  if (!record || !left(state).includes(id)) return;
  let replies = [];
  try { replies = state.host?.[record.read]?.replies ?? []; } catch { /* the replies cannot be read now */ }
  const missed = replies.filter(reply => typeof reply?.key === 'string' && (record.read !== 'worldState' || (reply.part === 'inventory') === (id === 'inventory'))).map(reply => reply.key);
  const key = `${record.name}.absorbed`, taken = Array.isArray(state.values[key]) ? state.values[key] : [];
  if (missed.length) state.values[key] = [...new Set([...taken, ...missed])].slice(-KEYS_MAX);
}
export function switchSystem(state, id, on) {
  const system = systemOf(id), v = state.values;
  if (!system || systemOn(v, id) === on) return;
  if (!on) leaveSystem(state, id);
  v[system.key] = on;
  if (!on) return;
  // One that lives in a reply block needs that block, so it is put back.
  if (system.block) v['blockStack.order'] = withBlock(Array.isArray(v['blockStack.order']) ? v['blockStack.order'] : [], system.block);
  leaveOut(state, id);
  v['systems.left'] = left(state).filter(item => item !== id);
}
