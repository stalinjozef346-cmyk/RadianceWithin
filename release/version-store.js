// Imported engine versions and the active choice. The bundled releases are the built-in
// versions, the first of them the default, and are never stored. Storage is supplied by the caller: SillyTavern's extension
// settings in the host (as Megumin keeps its custom engines), browser storage in the preview.
import { BLOCK_FIELDS, ENGINE_FIELDS, KEPT_STYLE, LIMITS, checkVersion, cleanLabel, stats } from './engine-format.js';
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
  // The other built-in versions bring a writing style and an engine of their own.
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

  let parsed = { raw: null, value: null }; // the stored object last read, and what it holds
  let joined = { version: null, from: null, value: null }; // a preset with the style of another

  // The same stored object gives the same versions back, so each request reads them once.
  function data() {
    const raw = read();
    if (!raw || parsed.raw !== raw) parsed = { raw, value: parse(raw) };
    return parsed.value;
  }
  // A copy to change: what was read stays as it is until the change is saved.
  function edit() { const current = data(); return { ...current, versions: [...current.versions] }; }
  function parse(raw) {
    const seen = new Set();
    const versions = (Array.isArray(raw?.versions) ? raw.versions.map(sanitizeStored).filter(Boolean) : [])
      .filter(version => !seen.has(version.id) && seen.add(version.id));
    const activeId = typeof raw?.activeId === 'string' && (isBuiltin(raw.activeId) || versions.some(v => v.id === raw.activeId)) ? raw.activeId : BUILTIN_ID;
    // The writing style picked apart from the preset. None: the preset's own.
    // One that came with an earlier version and is no longer bundled gives way to the default's.
    const wanted = typeof raw?.styleId !== 'string' ? null : raw.styleId.startsWith('builtin-') && !isBuiltin(raw.styleId) ? BUILTIN_ID : raw.styleId;
    const styleId = wanted && wanted !== activeId && (isBuiltin(wanted) || versions.some(v => v.id === wanted)) ? wanted : null;
    return { schema: SCHEMA, versions, activeId, styleId };
  }
  function save(next) { write({ schema: SCHEMA, versions: next.versions, activeId: next.activeId, ...(next.styleId ? { styleId: next.styleId } : {}) }); }
  const textOf = (current, id) => loaded.get(id) ?? current.versions.find(version => version.id === id) ?? null;
  function picked(current) {
    const from = current.styleId ? textOf(current, current.styleId) : null;
    return from?.style.trim() ? from : null;
  }
  // What a request receives: the preset in use, with the writing style picked for it.
  function sent(current) {
    const version = textOf(current, current.activeId) ?? loaded.get(BUILTIN_ID) ?? null;
    const from = picked(current);
    if (!version || !from || from.style === version.style) return version;
    if (joined.version !== version || joined.from !== from) joined = { version, from, value: { ...version, style: from.style, styleFile: from.styleFile } };
    return joined.value;
  }
  // The writing styles to choose from, each under the version that brought it. A version imported
  // without a style of its own holds a copy of another's, listed only once that other is gone.
  function styleList(current) {
    const all = [...loaded.values(), ...current.versions].filter(version => version.style.trim());
    const kept = version => version.styleFile === KEPT_STYLE, listed = [];
    // The same file brought by two of your presets is one style.
    const same = version => listed.find(item => !item.builtin && item.style === version.style && item.styleFile === version.styleFile);
    for (const version of all) if (!kept(version) && (version.builtin || !same(version))) listed.push(version);
    for (const version of all) if (kept(version) && !listed.some(item => item.style === version.style)) listed.push(version);
    const chosen = picked(current) ?? textOf(current, current.activeId);
    const inUse = !chosen || listed.includes(chosen) ? chosen : same(chosen) ?? listed.find(version => version.style === chosen.style);
    return listed.map(version => {
      const file = version.styleFile === KEPT_STYLE ? '' : version.styleFile;
      return { id: version.id, builtin: Boolean(version.builtin), from: version.label, file,
        label: version.builtin ? version.label : cleanLabel(file.replace(/\.(?:txt|md)$/i, '').replace(/[\s_–—-]*\bwriting[\s_-]?style$/i, '').trim() || version.label),
        tokens: Math.ceil([...version.style].length / 4), active: version === inUse };
    });
  }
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
      const current = data(), text = sent(current), styles = styleList(current), style = styles.find(item => item.active);
      // inUse: the style and the size of what is sent. picked: the style was chosen apart from the preset.
      return { activeId: current.activeId, builtinError, limit: LIMITS.versions, styles,
        inUse: text && loaded.size ? { styleId: style?.id ?? null, styleFile: style ? style.file || style.label : '', picked: Boolean(picked(current)), stats: stats(text) } : null,
        versions: [...BUILTINS.filter(item => !loaded.size || loaded.has(item.id)), ...current.versions].map(version => summary(version, current.activeId)) };
    },
    get(id) {
      if (isBuiltin(id)) return loaded.has(id) ? structuredClone(loaded.get(id)) : null;
      const found = data().versions.find(version => version.id === id);
      return found ? structuredClone(found) : null;
    },
    activeId() { return data().activeId; },
    // Synchronous: what a request receives right now. Null only while the built-in is loading.
    active() { return sent(data()); },
    check(input) {
      const active = store.active();
      return checkVersion({ ...input, keptStyle: input.styleText == null ? active?.style ?? null : null });
    },
    add(input, { activate = false } = {}) {
      const result = store.check(input);
      if (!result.ok) return { ...result, id: null };
      const current = edit();
      if (current.versions.length >= LIMITS.versions) {
        return { ...result, ok: false, id: null, errors: [`You can keep up to ${LIMITS.versions} imported versions. Delete one you no longer need first.`] };
      }
      const id = newId();
      const entry = { id, ...result.version, importedAt: now() };
      current.versions.push(entry);
      if (activate) { current.activeId = id; current.styleId = null; }
      save(current);
      return { ...result, id };
    },
    // A preset brings its own writing style; another one can be picked after.
    setActive(id) {
      const current = edit();
      if (!isBuiltin(id) && !current.versions.some(version => version.id === id)) return false;
      current.activeId = id;
      current.styleId = null;
      save(current);
      return true;
    },
    // The writing style of any version, sent with the preset in use.
    setStyle(id) {
      const current = edit();
      if (!textOf(current, id)?.style.trim()) return false;
      current.styleId = id === current.activeId ? null : id;
      save(current);
      return true;
    },
    rename(id, label) {
      const current = edit();
      const index = current.versions.findIndex(version => version.id === id);
      if (index < 0) return false;
      current.versions[index] = { ...current.versions[index], label: cleanLabel(label) };
      save(current);
      return true;
    },
    remove(id) {
      const current = edit();
      const index = current.versions.findIndex(version => version.id === id);
      if (index < 0) return false;
      current.versions.splice(index, 1);
      if (current.activeId === id) { current.activeId = BUILTIN_ID; current.styleId = null; }
      if (current.styleId === id) current.styleId = null;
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
