import { studioNative } from '../../modules/lynxr-studio';
import { handoffSession } from '../publishing';
import type { Project } from './model';
import { isShelf } from './shelf-project';
import {voiceSnapshot} from '../voice-calibration';
import type {VoiceSummary} from '../voice-calibration';
import type { EditorDraft } from './editing';
import type { Plan } from './timeline';
let target: string | null = null;
let initialized = false;
let ready = Promise.resolve();
export function setStudioOwner(owner: string | null) {
  if (initialized && target === owner) return ready;
  initialized = true;
  target = owner;
  ready = ready
    .catch(() => {})
    .then(async () => {
      if (studioNative) await studioNative.setOwner(owner);
    });
  return ready;
}
export function studioService(owner: string) {
  const handoff = handoffSession(() => target, owner);
  async function call<T>(run: () => Promise<T>) {
    await ready;
    if (!studioNative)
      throw new Error('Creator Studio requires this native iOS build.');
    if (target !== owner)
      throw new Error(
        'Your account changed. Reopen the project after signing in.',
      );
    const value = await run();
    if (target !== owner) throw new Error('Your account changed.');
    return value;
  }
  const decode = (raw: string) => JSON.parse(raw) as Project;
  const every = () => call(async () => JSON.parse(await studioNative!.list(owner)) as (Project & { damaged?: boolean })[]);
  return {
    voiceSnapshot:()=>call(async()=>voiceSnapshot(await studioNative!.voiceSnapshot(owner))),
    voiceStart:(slot:number,consent:boolean)=>call(async()=>voiceSnapshot(await studioNative!.voiceStart(owner,slot,consent))),
    voiceStop:()=>call(async()=>voiceSnapshot(await studioNative!.voiceStop(owner))),
    voiceAnalyze:(consent:boolean)=>call(async()=>voiceSnapshot(await studioNative!.voiceAnalyze(owner,consent))),
    voiceCancel:()=>call<void>(()=>studioNative!.voiceCancel(owner)),
    voiceDeleteRecordings:()=>call(async()=>voiceSnapshot(await studioNative!.voiceDeleteRecordings(owner))),
    voiceSaveSummary:(summary:VoiceSummary,recordingIDs:string[])=>call(async()=>voiceSnapshot(await studioNative!.voiceSaveSummary(owner,JSON.stringify(summary),recordingIDs))),
    voiceDeleteAll:()=>call(async()=>voiceSnapshot(await studioNative!.voiceDeleteAll(owner))),
    chooseAvatar:()=>call<string|null>(()=>studioNative!.chooseAvatar(owner)),
    list: async () => (await every()).filter(p => !isShelf(p)),
    /** Where their B-roll and sounds are kept, which is not one of their videos. */
    shelf: async (): Promise<Project | null> => (await every()).find(p => isShelf(p) && !p.damaged) ?? null,
    load: (id: string) =>
      call(async () => decode(await studioNative!.load(owner, id))),
    save: (p: Project, create = false) =>
      call(async () => {
        if (p.ownerId !== owner)
          throw new Error('Project belongs to another account.');
        return decode(
          await studioNative!.save(
            owner,
            JSON.stringify(p),
            create ? -1 : p.revision,
          ),
        );
      }),
    importMedia: (id: string, shotId: string, uri: string) =>
      call(async () => decode(await studioNative!.importMedia(owner, id, shotId, uri))),
    importAudio: (id:string,uri:string,revision:number,agreed:boolean)=>call(async()=>decode(await studioNative!.importAudio(owner,id,uri,revision,agreed))),
    analyzeTake:(id:string,take:string)=>call(async()=>decode(await studioNative!.analyzeTake(owner,id,take))),
    transcribe: (id:string,shot:string,take:string)=>call(async()=>decode(await studioNative!.transcribe(owner,id,shot,take))),
    /** Hears a whole continuous recording (up to 10 minutes) and stores rollWords on that take. */
    transcribeRoll:(id:string,take:string)=>call(async()=>decode(await studioNative!.transcribeRoll(owner,id,take))),
    uri: (id: string, file: string) =>
      call<string>(() => studioNative!.uri(owner, id, file)),
    readEditorDraft:(id:string)=>call<EditorDraft|null>(async()=>{
      const raw=await studioNative!.readEditorDraft(owner,id);
      return raw ? JSON.parse(raw) as EditorDraft : null;
    }),
    saveEditorDraft:(id:string,draft:EditorDraft)=>call<void>(()=>studioNative!.saveEditorDraft(owner,id,JSON.stringify(draft))),
    acknowledgeEditorDraft:(id:string,token:string,revision:number)=>call<boolean>(()=>studioNative!.acknowledgeEditorDraft(owner,id,token,revision)),
    retainEditorDraft:(id:string,token:string)=>call<boolean>(()=>studioNative!.retainEditorDraft(owner,id,token)),
    retainedEditorDrafts:(id:string)=>call<EditorDraft[]>(async()=>JSON.parse(await studioNative!.retainedEditorDrafts(owner,id))),
    export: (id: string, includeText = false) =>
      call(async () => decode(await studioNative!.exportMovieWithOptions(owner, id, includeText))),
    // The editor's own video engine. Files are named as they are in the project.
    filmstrip:(id:string,file:string,every:number,height:number)=>call(async()=>JSON.parse(await studioNative!.filmstrip(owner,id,file,every,height)) as {t:number;uri:string}[]),
    filterFrames:(id:string,file:string,at:number)=>call(async()=>JSON.parse(await studioNative!.filterFrames(owner,id,file,at)) as Record<string,string>),
    drawWords:(spec:object)=>call(async()=>JSON.parse(await studioNative!.drawWords(JSON.stringify(spec))) as {uri:string;width:number;height:number}),
    importSound:(id:string,uri:string)=>call(async()=>JSON.parse(await studioNative!.importSound(owner,id,uri)) as {file:string;duration:number;waveform:number[]}),
    startVoice:(id:string)=>call(async()=>JSON.parse(await studioNative!.startVoice(owner,id)) as {file:string}),
    stopVoice:(id:string)=>call(async()=>JSON.parse(await studioNative!.stopVoice(owner,id)) as {file:string;duration:number;waveform:number[]}),
    cancelVoice:()=>studioNative?.cancelVoice?.(),
    reverseClip:(id:string,file:string,start:number,end:number)=>call(async()=>JSON.parse(await studioNative!.reverseClip(owner,id,file,start,end)) as {file:string;duration:number}),
    pickVideos:(limit:number)=>call(async()=>JSON.parse(await studioNative!.pickVideos(owner,limit)) as string[]),
    exportTimeline:(id:string,plan:Plan)=>call(async()=>decode(await studioNative!.exportTimeline(owner,id,JSON.stringify(plan)))),
    share: (id: string, exportID: string) => call(() => handoff(() => studioNative!.shareVideo(owner, id, exportID))),
    saveVideo: (id: string, exportID: string) => call(() => handoff(() => studioNative!.saveVideo(owner, id, exportID))),
    cancel: () => studioNative?.cancelExport(),
    freeBytes: () => call<number>(() => studioNative!.freeBytes()),
    permissions: () => call<boolean>(() => studioNative!.permissions()),
    speech: () =>
      call<string>(() => studioNative!.speechPermission()),

    synthetic: (id: string, shot: string, color: string) =>
      call(async () => {
        if (!__DEV__ || process.env.EXPO_PUBLIC_LOCAL_TEST !== '1')
          throw new Error(
            'Synthetic capture is only available in a labelled local debug build.',
          );
        return decode(
          await studioNative!.syntheticTake(owner, id, shot, color),
        );
      }),
  };
}
