// The World State pop-up's card: the reply panels of ui/live-panels.js,
// drawn from this chat's tracked state. A strip of tabs, one for each block your block stack shows, over one
// panel, in the extension's own look: World State with the running story
// clock, Inventory with its wealth, Quests & Tasks, Body State with your
// armour, body map, trackers and injury history, Abilities, and the latest
// reply's custom blocks. A display only: edits happen in the workspace.
// Who was in a scene, for the bar under each reply (host-character-state.js), is here too.
import { renderLivePanels } from './ui/live-panels.js';
import { sceneTime } from './ui/world-clock.js';
import { sameOne, setAside, startingPeople } from './ui/bonds-model.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const filled = value => typeof value === 'string' && value.trim() !== '';
const list = value => Array.isArray(value) ? value : [];
// Without a block stack, the World State parts.
const DEFAULT_BLOCKS = Object.freeze([{ id: 'world' }, { id: 'inventory' }]);
// The workspace page each tab opens.
export const TAB_PAGES = Object.freeze({ world: 'world', inventory: 'inventory', quests: 'quests', body: 'body', layout: 'layout', abilities: 'abilities', people: 'bonds' });

// Who is in the scene now, from the World State; null when the World State does not say.
const foldName = name => String(name ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function sceneNames(data) {
  const cast = Array.isArray(data?.view?.cast) ? data.view.cast : null;
  return cast ? cast.filter(person => person?.present).map(person => String(person.name ?? '')).filter(name => foldName(name)) : null;
}
const isHere = (name, here) => here.some(other => sameOne(name, other));
// at: the number of the reply's message, from which people met in passing are left out; askers: see setAside.
export function bondsHere(bonds, data, { at = null, askers = null } = {}) {
  const all = Array.isArray(bonds?.view?.people) ? bonds.view.people : [];
  // Without the people in the scene (switched off, or World State off), nobody is placed.
  const unknown = list(data?.off).includes('cast') || data?.tracking === false || data?.parts?.world === false;
  const here = unknown ? null : sceneNames(data);
  const aside = setAside(all, bonds?.view?.fields ?? [], { at, here: here ?? [], askers }), people = all.filter(person => !aside.includes(person));
  if (!here) return { people, here: people, away: [], starting: [], known: false };
  const present = people.filter(entry => isHere(entry.name, here));
  const everyone = (Array.isArray(data?.view?.cast) ? data.view.cast : []).filter(person => person && foldName(person.name));
  // Met, but with no bond yet.
  const starting = startingPeople(all, everyone);
  // Each person's mood in the World State, by their name in Bonds: whoever is here first.
  const moods = {}, opinions = {};
  if (!list(data?.off).includes('feelings')) {
    for (const entry of [...people, ...starting]) {
      const match = [...everyone].sort((a, b) => Number(!!b.present) - Number(!!a.present)).find(person => sameOne(entry.name, person.name) && filled(person.mood));
      if (match) moods[entry.name] = match.mood.trim();
    }
  }
  if (!list(data?.off).includes('opinion')) {
    for (const entry of [...people, ...starting]) {
      const match = [...everyone].sort((a, b) => Number(!!b.present) - Number(!!a.present)).find(person => sameOne(entry.name, person.name) && filled(person.opinion));
      if (match) opinions[entry.name] = match.opinion.trim();
    }
  }
  return { people, here: present, away: people.filter(entry => !present.includes(entry)), known: true, moods, opinions, starting };
}
// Who sent a reply, when that is somebody of the story and not a narrator's card; '' otherwise.
export const senderOf = (message, data, people = []) => {
  const name = typeof message?.name === 'string' ? message.name.trim() : '';
  return name && [...list(data?.view?.cast), ...people].some(person => foldName(person?.name) && sameOne(name, person.name)) ? name : '';
};
// Each thinker's mood in the World State, matched as Bonds matches names ("Emilia"
// is "Emilia the half-elf"): whoever is here first. None while the World State is
// off or the people in the scene or their feelings are switched off.
export function thinkerMoods(names, data) {
  const off = list(data?.off);
  if (off.includes('cast') || off.includes('feelings') || data?.tracking === false || data?.parts?.world === false) return {};
  const everyone = (Array.isArray(data?.view?.cast) ? data.view.cast : []).filter(person => person && foldName(person.name) && filled(person.mood));
  const ordered = [...everyone].sort((a, b) => Number(!!b.present) - Number(!!a.present));
  const moods = {};
  for (const name of list(names)) {
    if (typeof name !== 'string' || !foldName(name)) continue;
    const match = ordered.find(person => sameOne(name, person.name));
    if (match) moods[name] = match.mood.trim();
  }
  return moods;
}

// The world view as the panels read it, whatever the projection left out.
function worldOf(view) {
  const v = view && typeof view === 'object' ? view : {};
  const scene = { ...(v.scene ?? {}) };
  scene.time = sceneTime(scene);
  return { ...v, scene, player: v.player ?? {}, cast: list(v.cast).filter(person => person && filled(person.name)), threads: list(v.threads).filter(filled),
    items: list(v.items).filter(item => item && filled(item.name)), wealth: list(v.wealth).filter(item => item && filled(item.currency)), clock: v.clock ?? null };
}

// data: { active, presetName, tracking, parts, off, currencies, user, view, changes } (view from worldProjection,
// changes from worldChanges), or null outside a chat.
// scene: { blocks, panels } from the scene reader.
// values: the chat's stored values with the replies' Body State applied, and its injury
// history (bodyHistory), whether the story tracks the body (bodyTracking) and its last
// change (lastUpdate). tab: the open tab's id.
// folds: which of the World State tab's folds are open, by id.
// layout: { worldState, colors } from their readers while the Building Layout tab is open, or null.
// abilities: { view, tracking, latest, user } from the abilities reader, or null while Abilities is off.
// colorOf: everyone's dialogue color by name (see speakerColors), or null.
// people: { html }, Character State of the latest reply, while it is a tab here; null otherwise.
export function renderWorldCard(data, { tab = 'world', scene = null, values = null, megumin = false, folds = null, layout = null, abilities = null, colorOf = null, people = null } = {}) {
  if (!data) return `<div class="rw-ext"><div class="rw-live-note"><p>Open a chat to see its World State.</p></div></div>`;
  const offNote = data.active === false ? `<div class="rw-live-note is-warning"><p><b>Radiance Within is off.</b> ${filled(data.presetName) ? `The selected preset is “${esc(data.presetName)}”, so` : 'Its preset is not selected, so'} story replies do not update this.</p><button type="button" class="menu_button rw-hud-button" data-act="use-release"><i class="fa-solid fa-power-off" aria-hidden="true"></i>Use the Radiance Within preset</button></div>` : '';
  const meguminNote = megumin ? '<div class="rw-live-note is-warning"><p><b>Megumin Suite is also switched on.</b> Switch it off in SillyTavern’s extension list, or the two will clash.</p></div>' : '';
  const state = { nativeMode: true, values: values && typeof values === 'object' ? values : {} };
  const paused = data.tracking === false;
  const panels = renderLivePanels(state, {
    blocks: Array.isArray(scene?.blocks) ? scene.blocks : DEFAULT_BLOCKS,
    tab,
    world: worldOf(data.view),
    off: new Set(list(data.off)),
    user: filled(data.user) ? data.user.trim() : '',
    currencies: Array.isArray(data.currencies) ? data.currencies : undefined,
    paused: { world: paused || data.parts?.world === false, inventory: paused || data.parts?.inventory === false },
    panels: scene?.panels ?? null,
    layout,
    abilities: abilities?.view ? abilities : null,
    changes: data.changes && typeof data.changes === 'object' ? data.changes : null,
    body: { history: list(state.values.bodyHistory), tracking: state.values.bodyTracking !== false, lastUpdate: state.values.lastUpdate ?? null },
    folds: folds && typeof folds === 'object' ? folds : {},
    colorOf,
    people,
  });
  return `<div class="rw-ext">${offNote}${meguminNote}${panels}</div>`;
}
