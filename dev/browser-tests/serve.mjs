import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const variant = process.argv[2] || 'development';
if (!['baseline', 'development'].includes(variant)) throw new Error('Choose baseline or development.');
const ui = resolve(here, variant === 'baseline' ? '../../megumin-ui/dist' : '../extension/ui');
const ticket = randomUUID();
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.woff2':'font/woff2', '.json':'application/json', '.txt':'text/plain; charset=utf-8' };
const extensionFiles = new Set(['map-witness.js','sha256.js','story-runtime-approvals.js','story-runtime-context.js','story-language.js',
  'story-runtime-witness.js','release/Radiance Within Holo Alpha 1.json','release/Radiance Within Holo Alpha 1 Experimental.json','release/Radiant Rays V3.4.json','release/sources/Radiant Rays V3.4 - Core Engine and CoT.json','release/sources/Radiant Rays V3.4 - Writing Style.txt',
  'release/contract.js','release/engine-format.js',
  'release/frame.js','release/version-store.js','release/sources/Radiance Within Holo Alpha 1 - Core Engine and CoT.json',
  'release/sources/Radiance Within Holo Alpha 1 - Writing Style.txt','release/sources/Radiance Within Holo Alpha 1 Experimental - Writing Style.txt']);
let origin;
const server = createServer(async (request, response) => {
  const end = (code, body, type = 'text/plain') => {
    response.writeHead(code, { 'Content-Type': type, 'Cache-Control':'no-store', 'Cross-Origin-Resource-Policy':'same-origin' });
    response.end(body);
  };
  try {
    if (request.headers.host !== new URL(origin).host) return end(400, 'Local host required.');
    const path = decodeURIComponent(new URL(request.url, origin).pathname);
    const prefix = '/' + ticket + '/';
    if (!path.startsWith(prefix)) return end(404, 'No such fixture.');
    if (request.method === 'POST' && path === prefix + 'result') {
      if (request.headers.origin !== origin) return end(403, 'Origin mismatch.');
      const chunks = [];
      let bytes = 0;
      for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > 100000) return end(413, 'Too large.');
        chunks.push(chunk);
      }
      const report = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (report.variant !== variant || !Array.isArray(report.checks)) return end(400, 'Invalid report.');
      const file = resolve(here, variant + '-results.json');
      await writeFile(file, JSON.stringify(report, null, 2) + '\n');
      console.log(variant + ': ' + report.checks.filter(item=>item.pass).length + ' / ' + report.checks.length + ' passed. ' + file);
      return end(200, 'Recorded');
    }
    if (request.method !== 'GET') return end(405, 'GET required.');
    if (path === prefix) {
      return end(200, '<!doctype html><html lang="en"><meta charset="utf-8"><title>Radiance Within browser regression</title><body data-variant="' + variant + '"><h1>Radiance Within browser regression</h1><p id="status">Loading isolated fixture…</p><pre id="output"></pre><iframe id="workspace" title="Isolated workspace fixture" width="1440" height="900" style="border:0"></iframe><script type="module" src="checks.js"></script></body></html>', 'text/html; charset=utf-8');
    }
    if (path === prefix + 'checks.js') return end(200, await readFile(resolve(here, 'checks.js')), types['.js']);
    const requested = path.slice(prefix.length);
    if (variant === 'development' && extensionFiles.has(requested)) {
      return end(200, await readFile(resolve(ui,'..',requested)), types[extname(requested)]);
    }
    if (!path.startsWith(prefix + 'ui/')) return end(404, 'No such fixture.');
    const relative = path.slice((prefix + 'ui/').length) || 'index.html';
    const file = resolve(ui, relative);
    if (!file.startsWith(ui + sep) || !(await stat(file)).isFile()) return end(404, 'No such resource.');
    return end(200, await readFile(file), types[extname(file)] || 'application/octet-stream');
  } catch {
    return end(404, 'No such resource.');
  }
});
server.listen(0, '127.0.0.1', () => {
  origin = 'http://127.0.0.1:' + server.address().port;
  console.log('Open in a browser: ' + origin + '/' + ticket + '/');
});
