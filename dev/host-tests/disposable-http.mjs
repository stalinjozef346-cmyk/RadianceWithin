import assert from 'node:assert/strict';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {releaseName} from '../extension/release/contract.js';

// The fixture owner places this run's random marker in a disposable installation.
// Refuse to write to a general-purpose server, including a normal local one.
const [port, marker, mode = 'save'] = process.argv.slice(2);
assert.match(port ?? '', /^\d{2,5}$/);
assert.match(marker ?? '', /^[\da-f]{32}$/);
assert.ok(['save','readback'].includes(mode));
const origin = 'http://127.0.0.1:' + port;
const base = '/scripts/extensions/third-party/Radiance-Within/';
const extension = new URL('../extension/',import.meta.url);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
async function request(path, options) {
  const res = await fetch(origin+path, options);
  assert.equal(res.status, 200, path+' returned HTTP '+res.status);
  return res;
}
assert.equal((await (await request(base+'radiance-qa-marker.txt')).text()).trim(), marker, 'Fixture identity mismatch');
const csrf = await request('/csrf-token');
const token = (await csrf.json()).token;
const cookie = csrf.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
const post = (path, data) => request(path, {method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':token,'Cookie':cookie},body:JSON.stringify(data)});
const version = await (await request('/version')).json();
assert.equal(version.pkgVersion, '1.19.0');
const extensions = await (await request('/api/extensions/discover')).json();
assert.deepEqual(extensions.filter(e=>e.name==='third-party/Radiance-Within'), [{type:'local',name:'third-party/Radiance-Within'}]);

async function verifyFiles(folder, prefix='') {
  const verified = [];
  for (const item of await readdir(folder,{withFileTypes:true})) {
    const name = prefix + item.name;
    if (item.isDirectory()) {
      verified.push(...await verifyFiles(new URL(encodeURIComponent(item.name)+'/',folder),name+'/'));
    } else if (/\.(?:js|json|html|css|png|txt)$/i.test(name)) {
      const bytes = await readFile(new URL(encodeURIComponent(item.name),folder));
      const served = await request(base+name.split('/').map(encodeURIComponent).join('/'));
      const got = digest(Buffer.from(await served.arrayBuffer()));
      assert.equal(got, digest(bytes), name+' differs from the development file');
      verified.push({file:name,sha256:got});
    }
  }
  return verified;
}
const files = await verifyFiles(extension);
const preset = JSON.parse(await readFile(new URL('release/'+releaseName+'.json',extension),'utf8'));
if (mode === 'save') {
  const saved = await (await post('/api/presets/save',{name:releaseName,apiId:'openai',preset})).json();
  assert.equal(saved.name, releaseName);
}
const settings = await (await post('/api/settings/get',{})).json();
const i = settings.openai_setting_names.indexOf(releaseName);
assert.notEqual(i,-1);
const stored = settings.openai_settings[i];
assert.deepEqual(typeof stored==='string'?JSON.parse(stored):stored,preset);
const report = {time:new Date().toISOString(),version:version.pkgVersion,mode, discovery:'third-party/Radiance-Within',
  deployment:'fresh disposable server data directory',served:files.length,files,
  savedPresetMatches:true, browserExecution:false, modelGeneration:false};
await writeFile(new URL('../audit/HOST_HTTP_'+mode.toUpperCase()+'.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log('SillyTavern '+version.pkgVersion+' discovered the local extension, served '+files.length+' identical files and returned the complete saved Chat Completion preset ('+mode+').');
