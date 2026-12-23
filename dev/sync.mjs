// Copies the extension from the repository root into dev/extension, where the tests look for it.
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = fileURLToPath(new URL('./extension/', import.meta.url));
const notExtension = new Set(['dev', 'README.md', 'CHANGELOG.md', 'node_modules']);

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
for (const name of await readdir(root)) {
  if (name.startsWith('.') || notExtension.has(name)) continue;
  await cp(join(root, name), join(target, name), { recursive: true });
}
