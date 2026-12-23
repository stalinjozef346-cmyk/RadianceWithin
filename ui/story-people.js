// Everyone the World State and Bonds of this chat know, without the player:
// the people their character has met.
import { worldView } from './world-panels.js';
import { bondsView } from './bonds-panels.js';

export function storyPeople(state, user = '') {
  const names = [], self = String(user ?? '').trim().toLowerCase();
  try { names.push(...worldView(state).cast.map(person => person.name)); } catch { /* no World State in this chat */ }
  try { names.push(...bondsView(state).people.map(person => person.name)); } catch { /* no Bonds in this chat */ }
  return [...new Set(names)].filter(name => typeof name === 'string' && name.trim() && name.trim().toLowerCase() !== self);
}
