// Imported engine versions and the active choice. The bundled releases are the built-in
// versions, the first of them the default, and are never stored. Storage is supplied by the caller: SillyTavern's extension
// settings in the host (as Megumin keeps its custom engines), browser storage in the preview.
import { BLOCK_FIELDS, ENGINE_FIELDS, LIMITS, checkVersion, cleanLabel, stats } from './engine-format.js';
import { RELEASES, engineName, sourceHashes } from './contract.js';
import { sha256Hex } from '../sha256.js';

export const BUILTINS = Object.freeze(RELEASES.map(release => Object.freeze({
  id: release.id, builtin: true, label: release.name, engineFile: release.engineName, styleFile: release.styleName, note: release.note,
})));
export const BUILTIN = BUILTINS[0];
export const BUILTIN_ID = BUILTIN.id;
const isBuiltin = id => BUILTINS.some(item => item.id === id);
const SCHEMA = 1;

// The bundled originals, checked against the release checksums before use.
export async function loadBuiltinSources(base = new URL('./sources/', import.meta.url), fetcher = globalThis.fetch) {
  const read = async name => {
    const response = await fetcher(new URL(encodeURIComponent(name), base));
    if (!response.ok) throw new Error('The built-in version is missing from the extension folder.');
    const bytes = await response.arrayBuffer();
    if (await sha256Hex(bytes) !== sourceHashes[name]) {
      throw new Error('The built-in version does not match its checksum.');
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  };
  const files = new Map();
  const file = name => files.get(name) ?? files.set(name, read(name)).get(name);
  const load = async release => {
    const [engineText, styleText] = await Promise.all([file(release.engineName), file(release.styleName)]);
    const result = checkVersion({ engineText, styleText });
    if (!result.ok) throw new Error('The built-in version could not be read.');
    // The original engine bytes come along, so exporting the built-in gives back the very file.
    return { engine: result.version.engine, style: result.version.style, engineText };
  };
  const [first, ...others] = await Promise.allSettled(RELEASES.map(load));
  if (first.status === 'rejected') throw first.reason;
  // The other built-in versions bring a writing style, and some of them an engine, of their own.
  // One whose files are missing or damaged is left out and named; the first still works.
  const styles = {}, engines = {}, missing = [];
  for (const [index, { value }] of others.entries()) {
    const release = RELEASES[index + 1];
    if (!value) { missing.push(release.name); continue; }
    styles[release.id] = value.style;
    if (release.engineName !== engineName) engines[release.id] = { engine: value.engine, engineText: value.engineText };
  }
  return { ...first.value, styles, engines, missing };
}

function sanitizeStored(entry) {
  if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !/^v-[\w-]{1,60}$/.test(entry.id)) return null;
  const engine = {};
  for (const key of ENGINE_FIELDS) engine[key] = typeof entry.engine?.[key] === 'string' ? entry.engine[key] : '';
  for (const key of BLOCK_FIELDS) if (typeof entry.engine?.[key] === 'string') engine[key] = entry.engine[key];
  return { id: entry.id, label: cleanLabel(entry.label), engineFile: String(entry.engineFile ?? '').slice(0, 200),
    styleFile: String(entry.styleFile ?? '').slice(0, 200), sourceId: String(entry.sourceId ?? '').slice(0, 120),
    importedAt: typeof entry.importedAt === 'string' ? entry.importedAt : '', engine,
    style: typeof entry.style === 'string' ? entry.style : '' };
}

// read(): the stored object or null; write(object): persist it; loadBuiltin(): Promise<{engine, style, styles, engines, missing}>,
// where styles holds the writing style of each other built-in version by its id, engines the engine
// of those that do not share the first one's, and missing the names of those that could not be read.
export function createVersionStore({ read, write, loadBuiltin, now = () => new Date().toISOString(), makeId }) {
  const loaded = new Map(); // built-in id → its text
  let builtinError = null;
  let loading = null;
  const newId = makeId ?? (() => 'v-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8));

  function data() {
    const raw = read();
    const seen = new Set();
    const versions = (Array.isArray(raw?.versions) ? raw.versions.map(sanitizeStored).filter(Boolean) : [])
      .filter(version => !seen.has(version.id) && seen.add(version.id));
    const activeId = typeof raw?.activeId === 'string' && (isBuiltin(raw.activeId) || versions.some(v => v.id === raw.activeId)) ? raw.activeId : BUILTIN_ID;
    return { schema: SCHEMA, versions, activeId };
  }
  function save(next) { write({ schema: SCHEMA, versions: next.versions, activeId: next.activeId }); }
  function summary(version, activeId) {
    const text = version.builtin ? loaded.get(version.id) : version;
    return { id: version.id, label: version.label, builtin: Boolean(version.builtin), engineFile: version.engineFile,
      styleFile: version.styleFile, importedAt: version.importedAt ?? '', active: version.id === activeId,
      ...(version.note ? { note: version.note } : {}), stats: text ? stats(text) : null };
  }

  const store = {
    // Loads the built-in text once. Resolves even on failure; the error is reported by state().
    async ensureLoaded() {
      if (loaded.size) return true;
      if (!loading) {
        loading = Promise.resolve().then(loadBuiltin).then(({ engine, style, engineText, styles, engines, missing }) => {
          const shared = { engine, ...(typeof engineText === 'string' ? { engineText } : {}) };
          loaded.set(BUILTIN_ID, { ...BUILTIN, ...shared, style });
          for (const item of BUILTINS.slice(1)) if (typeof styles?.[item.id] === 'string') loaded.set(item.id, { ...item, ...(engines?.[item.id] ?? shared), style: styles[item.id] });
          builtinError = missing?.length ? `${missing.join(' and ')} could not be read from the extension folder. Copy the extension's files again.` : null;
          return true;
        }).catch(error => { builtinError = error?.message || 'The built-in version could not be loaded.'; loading = null; return false; });
      }
      return loading;
    },
    state() {
      const current = data();
      return { activeId: current.activeId, builtinError, limit: LIMITS.versions,
        versions: [...BUILTINS.filter(item => !loaded.size || loaded.has(item.id)), ...current.versions].map(version => summary(version, current.activeId)) };
    },
    get(id) {
      if (isBuiltin(id)) return loaded.has(id) ? structuredClone(loaded.get(id)) : null;
      const found = data().versions.find(version => version.id === id);
      return found ? structuredClone(found) : null;
    },
    activeId() { return data().activeId; },
    // Synchronous: what a request receives right now. Null only while the built-in is loading.
    active() {
      const current = data();
      return loaded.get(current.activeId) ?? current.versions.find(version => version.id === current.activeId) ?? loaded.get(BUILTIN_ID) ?? null;
    },
    check(input) {
      const active = store.active();
      return checkVersion({ ...input, keptStyle: input.styleText == null ? active?.style ?? null : null });
    },
    add(input, { activate = false } = {}) {
      const result = store.check(input);
      if (!result.ok) return { ...result, id: null };
      const current = data();
      if (current.versions.length >= LIMITS.versions) {
        return { ...result, ok: false, id: null, errors: [`You can keep up to ${LIMITS.versions} imported versions. Delete one you no longer need first.`] };
      }
      const id = newId();
      const entry = { id, ...result.version, importedAt: now() };
      current.versions.push(entry);
      if (activate) current.activeId = id;
      save(current);
      return { ...result, id };
    },
    setActive(id) {
      const current = data();
      if (!isBuiltin(id) && !current.versions.some(version => version.id === id)) return false;
      current.activeId = id;
      save(current);
      return true;
    },
    rename(id, label) {
      const current = data();
      const found = current.versions.find(version => version.id === id);
      if (!found) return false;
      found.label = cleanLabel(label);
      save(current);
      return true;
    },
    remove(id) {
      const current = data();
      const index = current.versions.findIndex(version => version.id === id);
      if (index < 0) return false;
      current.versions.splice(index, 1);
      if (current.activeId === id) current.activeId = BUILTIN_ID;
      save(current);
      return true;
    },
    // The engine as a Megumin-format export plus the style text, so a version can leave again.
    exportFiles(id) {
      const version = store.get(id);
      if (!version) return null;
      const engine = { id: version.sourceId || version.id, label: version.label, ...version.engine, customToggles: [] };
      // The built-in leaves as its original files, byte for byte.
      const original = version.builtin && typeof version.engineText === 'string';
      return { engineName: (version.engineFile || version.label + '.json').replace(/(\.json)?$/i, '.json'),
        engineText: original ? version.engineText : JSON.stringify(engine, null, 2) + '\n',
        styleName: original && version.styleFile ? version.styleFile : (version.label + ' - Writing Style.txt'), styleText: version.style };
    },
  };
  return store;
}
