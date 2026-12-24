// Everyone the World State and Bonds of this chat know, without the player:
// the people their character has met. One that is off names nobody.
import { worldView } from './world-panels.js';
import { bondsView } from './bonds-panels.js';
import { systemOn } from './systems.js';

export function storyPeople(state, user = '') {
  const names = [], self = String(user ?? '').trim().toLowerCase();
  if (systemOn(state.values, 'world')) try { names.push(...worldView(state).cast.map(person => person.name)); } catch { /* no World State in this chat */ }
  if (systemOn(state.values, 'bonds')) try { names.push(...bondsView(state).people.map(person => person.name)); } catch { /* no Bonds in this chat */ }
  return [...new Set(names)].filter(name => typeof name === 'string' && name.trim() && name.trim().toLowerCase() !== self);
}
