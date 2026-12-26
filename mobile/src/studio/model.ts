import type {SpeechCue,SpeechEdit} from './speech';
import type { Adaptation } from '../contracts';
export type RenderEdit={removedRanges:[number,number][];zoom:number;captionPosition:'bottom'|'middle'|'top';framing:'fill'|'fit';fadeSeconds:number;gain:number;noiseGateDB:number|null};
export type MediaAnalysis={version:1;engine:'apple_local_signal_v1';measuredAt:string;processingSeconds:number;inferenceCostUSD:0;duration:number;faceAnalysis?:'complete'|'unavailable';audio:{rmsDB:number;peak:number;clippedFraction:number;windows:{start:number;end:number;rmsDB:number}[]}|null;faces:{time:number;x:number;y:number;width:number;height:number}[]};
export type Shot = {
  renderEdits?:Record<string,RenderEdit>;
  id: string;
  label: string;
  sourceRefs: string[];
  spoken: string | null;
  visual: string | null;
  onScreen: string | null;
  startSeconds: number | null;
  endSeconds: number | null;
  targetSeconds: number | null;
  caption: string;
  captionEnabled: boolean;
  overlayText?: string;
  speechEdits?: Record<string,SpeechEdit>;
  selectedTakeId: string | null;
  trimStart: number;
  trimEnd: number | null;
};
/** Timed words heard on device in one continuous recording. Seconds are from the start of the file. */
export type RollWord={text:string;start:number;end:number};
/** One try at one line. Several attempts share the roll's file; the take's shotId is the line it belongs to. */
export type Attempt={rollId:string;start:number;end:number;text:string;score:number;complete:boolean};
/** A continuous recording across several lines. Written before capture so an interrupted roll is found on reopen. */
export type Roll={version:1;id:string;startedAt:string;shotIds:string[];state:'recording'|'sorted'};
export type Take = {
  attempt?:Attempt;
  /** Every line this one recording stands in for. */
  covers?:string[];
  rollWords?:{version:1;engine:string;locale:string;words:RollWord[]};
  id: string;
  shotId: string;
  file: string;
  duration: number | null;
  width: number;
  height: number;
  hasAudio: boolean;
  kind: 'camera' | 'imported' | 'synthetic_fixture';
  analysis?:MediaAnalysis;
  speech?: {engine:string;locale:string;cues:SpeechCue[]};
  state: 'ready' | 'damaged' | 'missing' | 'archived';
  createdAt: string;
  /** How strong the natural filter was while filming. The file itself is as it was. */
  retouch?: number;
  interrupted: boolean;
};
export type Export = {
  id: string;
  file: string;
  status: 'running' | 'done' | 'interrupted' | 'failed';
  recipeRevision: number;
  duration?: number;
  width?: number;
  height?: number;
  hasAudio?: boolean;
  reason?: string;
  processingSeconds?: number;
};
export type AudioMix = {
  originalVolume:number;
  track?:{kind:'imported';file:string;duration:number;trimStart:number;trimEnd:number;volume:number;waveform:number[];usageAcknowledgedAt:string};
};
export type Project = {
  roll?:Roll;
  publicationDrafts?:Record<string,{destination:'instagram'|'tiktok'|'other';caption:string}>;
  creatorContext?:import('./intelligence').CreatorContext;
  publications?:import('./intelligence').PublicationReport[];
  workflow?:{version:1;stage:'film'|'edit'|'export';updatedAt:string};
  editPlan?:import('./recommendations').EditPlan;
  editPlanHistory?:import('./recommendations').EditPlan[];
  editHistory?:import('./recommendations').EditDecision[];
  audioMix?:AudioMix;
  /** The cut made in the editor. Once there is one, it is what gets made into the video. */
  edit?:import('./timeline').Edit;
  version: 1;
  id: string;
  ownerId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  script: {
    id: string;
    title: string;
    snapshot: Adaptation;
    intendedDuration: number | null;
    durationSource?: string | null;
  };
  shots: Shot[];
  takes: Take[];
  exports: Export[];
  recording?: {
    takeId: string;
    shotId: string;
    file: string;
    startedAt: string;
  } | null;
};
const text = (x: unknown) => (typeof x === 'string' ? x : null);
export function interval(value: unknown): [number, number] | null {
  if (typeof value !== 'string') return null;
  const m = value
    .trim()
    .match(/^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)(?:\s*s)?$/);
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  return Number.isFinite(start) && Number.isFinite(end) && end > start
    ? [start, end]
    : null;
}
export function scriptShots(job: Adaptation, uuid: () => string): Shot[] {
  if (job.status !== 'done')
    throw new Error('Open a completed script to record.');
  const shots: Shot[] = [];
  const add = (
    label: string,
    refs: string[],
    spoken: string | null,
    visual: string | null,
    onScreen: string | null,
    times: [number, number] | null,
  ) =>
    shots.push({
      id: uuid(),
      label,
      sourceRefs: refs,
      spoken,
      visual,
      onScreen,
      startSeconds: times?.[0] ?? null,
      endSeconds: times?.[1] ?? null,
      targetSeconds: times ? times[1] - times[0] : null,
      caption: '',
      captionEnabled: false,
      selectedTakeId: null,
      trimStart: 0,
      trimEnd: null,
    });
  const a = job.adaptation;
  if (a && (job.brandId || !job.source)) {
    const beats = Array.isArray(a.beats) ? a.beats.filter(Boolean) : [];
    const silent = (a as { delivery?: string }).delivery === 'silent';
    // Hook/CTA often repeat the first/last beat. Keep field provenance without duplicate recording shots.
    const first = beats[0];
    const hookIncluded =
      a.hook &&
      first &&
      [first.say, first.show].some((v) => v?.trim() === a.hook?.trim());
    if (a.hook && !hookIncluded)
      add(
        'Hook',
        ['adaptation.hook'],
        silent ? '' : a.hook,
        null,
        silent ? a.hook : null,
        null,
      );
    beats.forEach((b, i) =>
      add(
        `Beat ${i + 1}`,
        [
          `adaptation.beats[${i}]`,
          ...(i === 0 && hookIncluded ? ['adaptation.hook'] : []),
        ],
        text(b.say),
        text(b.do),
        text(b.show),
        interval((b as { t?: string }).t),
      ),
    );
    const last = beats[beats.length - 1];
    const ctaIncluded =
      a.cta &&
      last &&
      [last.say, last.show].some((v) => v?.trim() === a.cta?.trim());
    if (a.cta && !ctaIncluded)
      add(
        'CTA',
        ['adaptation.cta'],
        silent ? '' : a.cta,
        null,
        silent ? a.cta : null,
        null,
      );
    else if (ctaIncluded && shots.length)
      shots[shots.length - 1]!.sourceRefs.push('adaptation.cta');
  } else {
    const segments = job.source?.script?.segments;
    if (Array.isArray(segments) && segments.length)
      segments.forEach((s, i) => {
        if (!s || typeof s[2] !== 'string') return;
        const timed =
          Number.isFinite(s[0]) &&
          Number.isFinite(s[1]) &&
          s[0] >= 0 &&
          s[1] > s[0];
        const visuals = timed
          ? job.source?.shots?.filter(
              (v) => typeof v.t === 'number' && v.t >= s[0] && v.t < s[1],
            )
          : [];
        add(
          `Segment ${i + 1}`,
          [`source.script.segments[${i}]`],
          s[2],
          visuals
            ?.map((v) => v.visual)
            .filter(Boolean)
            .join('\n') || null,
          visuals
            ?.map((v) => v.onscreen_text)
            .filter(Boolean)
            .join('\n') || null,
          timed ? [s[0], s[1]] : null,
        );
      });
    else if (job.source?.script?.text)
      add(
        'Script',
        ['source.script.text'],
        job.source.script.text,
        null,
        null,
        null,
      );
  }
  if (!shots.length && Array.isArray(job.source?.shots))
    job.source.shots.forEach((shot, i) => {
      if (!shot || !(shot.visual || shot.onscreen_text)) return;
      add(`Scene ${i + 1}`, [`source.shots[${i}]`], null,
        text(shot.visual), text(shot.onscreen_text), null);
    });
  if (!shots.length) add('Untitled shot', [], null, null, null, null);
  return shots;
}
export function newProject(
  ownerId: string,
  job: Adaptation,
  title: string,
  uuid: () => string,
  now: string,
): Project {
  const shots = scriptShots(job, uuid);
  const adapted = !!job.adaptation && (!!job.brandId || !job.source);
  const timed = shots.every(
    (s, i) =>
      s.startSeconds !== null &&
      s.endSeconds !== null &&
      (i === 0 || s.startSeconds >= shots[i - 1]!.endSeconds!),
  );
  const duration = adapted
    ? timed
      ? Math.max(...shots.map((s) => s.endSeconds!))
      : null
    : job.source?.duration;
  const durationSource =
    typeof duration === 'number' && duration > 0
      ? adapted
        ? 'adaptation.beats.t'
        : 'source.duration'
      : null;
  return {
    version: 1,
    id: uuid(),
    ownerId,
    revision: 0,
    createdAt: now,
    updatedAt: now,
    script: {
      id: job.id,
      title,
      snapshot: JSON.parse(JSON.stringify(job)) as Adaptation,
      intendedDuration:
        typeof duration === 'number' && duration > 0 ? duration : null,
      durationSource,
    },
    shots,
    takes: [],
    exports: [],
    recording: null,
  };
}
export function addRecordingSlot(project:Project,uuid:()=>string):Project{
 if(project.recording)throw Error('Stop recording before adding a clip.');
 const template=scriptShots({id:'local-authored-slot',status:'done'},uuid)[0]!;
 return {...project,shots:[...project.shots,{...template,label:`Clip ${project.shots.length+1}`} ]};
}
export function selected(project: Project, shot: Shot) {
  return project.takes.find(
    (t) =>
      t.id === shot.selectedTakeId &&
      t.shotId === shot.id &&
      t.state === 'ready',
  );
}
export function editShot(
  p: Project,
  id: string,
  patch: Partial<Shot>,
): Project {
  return {
    ...p,
    shots: p.shots.map((s) =>
      s.id === id ? { ...s, ...patch, id: s.id, sourceRefs: s.sourceRefs } : s,
    ),
  };
}
export function trim(
  p: Project,
  id: string,
  start: number,
  end: number,
): Project {
  const shot = p.shots.find((s) => s.id === id);
  const take = shot && selected(p, shot);
  if (
    !take ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end - start < 0.1 ||
    end > (take.duration ?? 0) + 0.001
  )
    throw new Error(
      'Choose a playable take and trim within its duration (at least 0.1 seconds).',
    );
  return editShot(p, id, { trimStart: start, trimEnd: end });
}
export function move(p: Project, id: string, delta: number): Project {
  const shots = [...p.shots];
  const at = shots.findIndex((s) => s.id === id);
  const to = at + delta;
  if (at < 0 || to < 0 || to >= shots.length) return p;
  [shots[at], shots[to]] = [shots[to]!, shots[at]!];
  return { ...p, shots };
}

/** An authored capture workspace. No generated content or synthetic media. */
export function newUnscriptedProject(ownerId:string,uuid:()=>string,now:string):Project{
 const id=uuid();
 const snapshot={id,status:'done',title:'Unscripted video'} as Adaptation;
 return newProject(ownerId,snapshot,'Unscripted video',uuid,now);
}
