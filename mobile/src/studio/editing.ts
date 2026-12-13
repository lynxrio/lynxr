import { editShot, selected, trim } from './model';
import type { Project, Shot } from './model';

export type ShotDraft = { spoken:string;visual:string;onScreen:string;target:string;caption:string;captionEnabled:boolean;overlayText:string;start:string;end:string };
export type EditorDraft = {version:1;id:string;ownerId:string;projectId:string;shotId:string;baseRevision:number;state:'pending'|'applied'|'retained';fields:ShotDraft;appliedRevision?:number};
export function shotDraft(project:Project,shot:Shot):ShotDraft {
  return {spoken:shot.spoken??'',visual:shot.visual??'',onScreen:shot.onScreen??'',target:shot.targetSeconds?.toString()??'',
    caption:shot.caption,captionEnabled:shot.captionEnabled,overlayText:shot.overlayText??'',start:String(shot.trimStart),end:String(shot.trimEnd??selected(project,shot)?.duration??'')};
}
export function applyShotDraft(project:Project,shot:Shot,draft:ShotDraft):Project {
  const target=draft.target.trim() ? Number(draft.target) : null;
  if(target!==null && (!Number.isFinite(target)||target<=0||target>180))throw Error('Target duration must be blank or between 0 and 180 seconds.');
  if(draft.caption.length>280 || draft.overlayText.length>140)throw Error('Use at most 280 caption characters and 140 overlay characters.');
  const previousCaptionSource=shot.spoken||shot.onScreen||'';
  const speechChanged=draft.spoken!==(shot.spoken??'');
  const defaultCaptionUnedited=shot.caption===previousCaptionSource&&draft.caption===shot.caption;
  const syncCaption=speechChanged&&defaultCaptionUnedited;
  const caption=syncCaption?(draft.spoken.length<=280?draft.spoken:''):draft.caption;
  const captionEnabled=syncCaption&&draft.spoken.length>280?false:draft.captionEnabled;
  let next=editShot(project,shot.id,{spoken:draft.spoken===''&&shot.spoken===null?null:draft.spoken,
    visual:draft.visual===''&&shot.visual===null?null:draft.visual,onScreen:draft.onScreen===''&&shot.onScreen===null?null:draft.onScreen,
    targetSeconds:target,caption,captionEnabled,
    ...(draft.overlayText || shot.overlayText!==undefined ? {overlayText:draft.overlayText}: {})});
  if(selected(project,shot)) {
    const start=Number(draft.start),end=Number(draft.end);
    if(!draft.start.trim()||!draft.end.trim())throw Error('Enter both trim boundaries before saving.');
    const validated=trim(next,shot.id,start,end);
    // Keep a legacy full-duration null boundary unchanged when merely viewing.
    if(start!==shot.trimStart || end!==(shot.trimEnd??selected(project,shot)?.duration))next=validated;
  }
  return next;
}
export function nudgeTrim(draft:ShotDraft,duration:number,boundary:'start'|'end',delta:number):ShotDraft {
  const start=Number(draft.start),end=Number(draft.end);
  if(!draft.start.trim()||!draft.end.trim()||![start,end,duration,delta].every(Number.isFinite)||duration<0.1||start<0||end>duration+0.001||end-start<0.1)
    throw Error('Enter valid trim boundaries within the selected take first.');
  const value=boundary==='start' ? Math.min(end-0.1,Math.max(0,start+delta)) : Math.max(start+0.1,Math.min(duration,end+delta));
  return {...draft,[boundary]:String(Math.round(value*1000)/1000)};
}
export function clipTimeline(project:Project) {
  let offset:number|null=0;
  const clips=project.shots.map(shot=>{
    const take=selected(project,shot),end=shot.trimEnd??take?.duration;
    const duration=take&&end!==undefined&&end!==null&&Number.isFinite(end)&&end-shot.trimStart>=0.1 ? end-shot.trimStart : null;
    const start=offset;offset=offset!==null&&duration!==null?offset+duration:null;
    return {id:shot.id,label:shot.label,start,duration};
  });
  return {clips,total:offset};
}
/** Serialize native journal writes; never acknowledge a token newer than the save. */
export function editorJournal(write:(draft:EditorDraft)=>Promise<void>,ack:(token:string,revision:number)=>Promise<boolean>) {
  let tail=Promise.resolve();
  return {
    persist(draft:EditorDraft) {const next=tail.catch(()=>{}).then(()=>write(draft));tail=next;return next;},
    flush:()=>tail,
    acknowledge(token:string,revision:number) {const next=tail.then(()=>ack(token,revision));tail=next.then(()=>{},()=>{});return next;},
  };
}
