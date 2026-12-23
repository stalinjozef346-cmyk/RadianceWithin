import { getEngineSizes } from './engine-sizes.js';
// A count requires a measurement of the assembled host request.
// Public source lengths from the bundled default release, in Unicode code points.
// The source comparison regression verifies these against the preset distribution.
export const publicSectionSizes = Object.freeze({core:135836, planning:8561, style:70002});

export function getTokenSummary() {
  return { total: null, complete: false, label: '—', ariaLabel: 'Prompt token count unavailable' }; // Handoff §7: unknown totals show an em dash, so the badge fits beside the title.
}

export function renderTokenBreakdown() {
  const estimate = size => '~' + Math.ceil(size / 4).toLocaleString('en-US');
  // The version chosen in Dev mode, once it has loaded; the bundled release until then.
  const sizes = getEngineSizes() ?? publicSectionSizes;
  return `<section class="tb-breakdown" aria-label="Prompt token count">
    <h2>Payload breakdown</h2>
    <dl class="tb-rows">
      <div><dt>Engine core</dt><dd>${estimate(sizes.core)}</dd></div>
      <div><dt>CoT / Logic</dt><dd>${estimate(sizes.planning)}</dd></div>
      <div><dt>Style &amp; format</dt><dd>${estimate(sizes.style)}</dd></div>
      <div><dt>Add-ons / blocks</dt><dd>Unmeasured</dd></div>
    </dl><p>Estimates use four source characters per token. The final request depends on the model and conversation.</p>
  </section>`;
}
