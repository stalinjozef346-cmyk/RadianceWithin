import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { RELEASES, buildReleasePreset, sourceHashes } from '../extension/release/contract.js';

export const root = new URL('../../', import.meta.url);
export const out = new URL('../extension/release/', import.meta.url);
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');

async function original(name, directory) {
  const source = new URL(name, directory);
  try {
    return { source, bytes: await readFile(source) };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const source = new URL('sources/' + name, out);
    return { source, bytes: await readFile(source) };
  }
}

export async function build(directory = root, { engineName, styleName } = RELEASES[0]) {
  const files = {};
  const sources = {};
  for (const name of [engineName, styleName]) {
    const { bytes, source } = await original(name, directory);
    if (sha(bytes) !== sourceHashes[name]) throw new Error('Original release checksum mismatch: ' + name);
    files[name] = bytes.toString('utf8');
    sources[name] = source;
  }
  const preset = buildReleasePreset(JSON.parse(files[engineName]), files[styleName]);
  const data = JSON.stringify(preset, null, 2) + '\n';
  return { data, digest: sha(data), sources };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await mkdir(new URL('sources/', out), { recursive: true });
  const digests = [];
  for (const release of RELEASES) {
    const { data, digest, sources } = await build(root, release);
    for (const name of [release.engineName, release.styleName]) {
      const destination = new URL('sources/' + name, out);
      if (sources[name].href !== destination.href) await copyFile(sources[name], destination);
    }
    await writeFile(new URL(release.name + '.json', out), data);
    digests.push([release.name, digest]);
    console.log(release.name + ': ' + digest);
  }
  await writeFile(new URL('integrity.js', out), '// The checksum of each fixed preset in this folder.\nexport const presetHashes = Object.freeze({\n' +
    digests.map(([name, digest]) => `  ${JSON.stringify(name)}: ${JSON.stringify(digest)},\n`).join('') + '});\n');
}
