import type { Adaptation } from './contracts';

export function brandDisplay(brand: { id: string; name: string }) {
  return brand.id === '11000000-0000-4000-8000-000000000012' && brand.name === 'Studio Test Brand'
    ? 'Example brand' : brand.name;
}

// Presentation only. Keep original records/snapshots intact and examples explicit.
export function scriptDisplay(job: Adaptation | undefined, fallback = 'Untitled script') {
  if (job?.id === '11000000-0000-4000-8000-000000000011'
    && job.title === 'Synthetic Studio Demo — not AI generation') {
    return { title: 'Studio walkthrough', example: true };
  }
  if (job?.noteKind === 'synthetic_format_fixture') return { title: 'Format walkthrough', example: true };
  if(job?.noteKind==='campaign_template')return {title:fallback.startsWith('Template')?fallback:'Template · '+fallback,example:false};
  const injected = 'LOCAL TEST OUTPUT — injected processor. This is not an extracted or AI-generated script.';
  if (job?.source?.script?.text === injected || job?.adaptation?.hook === injected) {
    return { title: 'Script walkthrough', example: true };
  }
  return { title: fallback, example: false };
}
