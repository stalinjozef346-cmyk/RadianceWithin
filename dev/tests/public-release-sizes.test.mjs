import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {releaseSections, releaseName} from '../extension/release/contract.js';
import {publicSectionSizes, renderTokenBreakdown} from '../extension/ui/token-breakdown.js';

test('popup estimates count only the original fixed release text and keep live context unmeasured', async () => {
  const preset = JSON.parse(await readFile(new URL('../extension/release/'+releaseName+'.json',import.meta.url), 'utf8'));
  const measured = {core:0, planning:0, style:0};
  for (const section of releaseSections(preset)) {
    const field = section.identifier.split('-').pop();
    const group = ['writing','formattingRules','banlistBuiltIn'].includes(field) ? 'style' : field === 'planning' ? 'planning' : 'core';
    measured[group] += [...section.content].length;
  }
  assert.deepEqual(measured, publicSectionSizes);
  assert.equal((renderTokenBreakdown().match(/<dt>/g)??[]).length, 4);
  assert.match(renderTokenBreakdown(), /Add-ons \/ blocks<\/dt><dd>Unmeasured/);
});
