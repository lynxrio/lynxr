import records from './catalog.json';
import type { Adaptation } from '../src/contracts';
import type { Brand } from '../src/jobs';
export type FormatDefinition = {
  id: string;
  version: number;
  name: string;
  provenance: {
    evidenceType: 'synthetic_design';
    reference: string;
    taxonomy: 'manual-format-v1';
    taxonomyReference: string;
    permission: 'internal_prototype_only';
    commercialReuseApproved: false;
  };
  hook: {
    mechanism: 'question' | 'problem';
    modality: 'spoken';
    description: string;
  };
  beats: {
    role: 'hook' | 'problem' | 'demonstration' | 'explanation' | 'cta';
    seconds: number;
    description: string;
  }[];
  delivery: 'spoken';
  pacing: null;
  visualStructure: string | null;
  productEntry: 'mid';
  reveal: null;
  cta: { kind: 'try' | 'other'; description: string };
  audience: null;
  niche: null;
  performance: null;
  limitations: string[];
};
export const formats = records as FormatDefinition[];
export type FormatRequest = {
  version: 1;
  id: string;
  ownerId: string;
  formatId: string;
  formatVersion: number;
  brand: Brand & { description: string };
  consent: true;
  mode: 'synthetic_fixture' | 'approved_staging';
};
/** Future service input only; no values or ranking are fabricated by this prototype. */
export type PerformanceEvidence = {
  evidenceType: 'descriptive' | 'walk_forward';
  sourceId: string;
  metricDefinitionId: string;
  cutoffExclusive: string;
  targetAgeMs: number;
  ageToleranceMs: number;
  observationIds: string[];
  permissionRef: string;
  outcomeObservationTimes: string[];
  uncertainty: string;
  eligibleCreatorCount: number;
  eligiblePostCount: number;
};
export const ranking = {
  status: 'unavailable' as const,
  evidence: null as PerformanceEvidence | null,
  reason:
    'No authorized, age-comparable, timestamped observations are connected. These designs are listed without predictive ranking.',
};
export function definition(id: string, version: number) {
  const found = formats.find((f) => f.id === id && f.version === version);
  if (!found)
    throw new Error(
      'This format/version is not eligible for the internal prototype.',
    );
  return found;
}
export function demoScript(request: FormatRequest, now: string): Adaptation {
  if (
    request.mode !== 'synthetic_fixture' ||
    request.version !== 1 ||
    !request.consent ||
    !request.brand.id ||
    !request.brand.name.trim() ||
    !request.brand.description.trim()
  )
    throw new Error(
      'A confirmed internal demo request and intended brand are required.',
    );
  const format = definition(request.formatId, request.formatVersion);
  // No source dialogue, efficacy claim or supplied brand claim is automatically turned into fact.
  const hook =
    format.id === 'internal-question-demo'
      ? 'Could this fit your routine?'
      : 'Could this make your next task simpler?';
  const cta = 'Check the details for yourself.';
  const lines = [
    hook,
    `This is ${request.brand.name}. [Add one verified product fact.]`,
    cta,
  ];
  let cursor = 0;
  return {
    id: request.id,
    status: 'done',
    addedAt: now,
    title: `FORMAT DEMO · ${request.brand.name} · ${format.name}`,
    brandId: request.brand.id,
    brandName: request.brand.name,
    format: { name: format.name },
    formatEvidence: format.provenance,
    formatRequest: request,
    noteKind: 'synthetic_format_fixture',
    note: 'Synthetic editable fixture. No model, real video, performance prediction or production job.',
    adaptation: {
      hook,
      beats: format.beats.map((beat, i) => {
        const start = cursor;
        cursor += beat.seconds;
        return {
          t: `${start}-${cursor}s`,
          say: lines[i],
          do: beat.description,
          show: i === 1 ? 'Verify product facts before recording.' : '',
        };
      }),
      cta,
      caption:
        'INTERNAL SYNTHETIC FORMAT DEMO — not generated or verified product claims',
      delivery: 'spoken',
    },
  };
}
