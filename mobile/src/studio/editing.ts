import {defaultRender,keptRanges} from './recommendations';
import {validateCues,speechRanges} from './speech';
import { editShot, selected, trim } from './model';
import type { CaptionStyle, Project, Shot } from './model';

export type ShotDraft = { spoken:string;visual:string;onScreen:string;target:string;caption:string;captionEnabled:boolean;overlayText:string;start:string;end:string;speechCues?:string;speechTakeId?:string;speechEnabled?:boolean;removePauses?:boolean;captionStyle?:CaptionStyle;autoZoom?:boolean;voiceEnhance?:boolean };
export type EditorDraft = {version:1;id:string;ownerId:string;projectId:string;shotId:string;baseRevision:number;state:'pending'|'applied'|'retained';fields:ShotDraft;appliedRevision?:number};
export function shotDraft(project:Project,shot:Shot):ShotDraft {
  const edit=shot.selectedTakeId?shot.speechEdits?.[shot.selectedTakeId]:undefined;
  const render=shot.selectedTakeId?shot.renderEdits?.[shot.selectedTakeId]:undefined;
  return {spoken:shot.spoken??'',visual:shot.visual??'',onScreen:shot.onScreen??'',target:shot.targetSeconds?.toString()??'',
    caption:shot.caption,captionEnabled:shot.captionEnabled,overlayText:shot.overlayText??'',start:String(shot.trimStart),end:String(shot.trimEnd??selected(project,shot)?.duration??''),
    ...(render?{captionStyle:render.captionStyle??'clean',autoZoom:!!render.autoZoom,voiceEnhance:!!render.voiceEnhance}:{captionStyle:'clean',autoZoom:false,voiceEnhance:false}),
    ...(selected(project,shot)?.speech ? {speechCues:JSON.stringify(edit?.takeId===shot.selectedTakeId?edit.cues:selected(project,shot)!.speech!.cues),speechTakeId:shot.selectedTakeId!,speechEnabled:edit?.takeId===shot.selectedTakeId?edit.enabled:false,removePauses:edit?.takeId===shot.selectedTakeId?edit.removePauses:false}: {})};
}
export function applyShotDraft(project:Project,shot:Shot,draft:ShotDraft):Project {
  const target=draft.target.trim() ? Number(draft.target) : null;
  if(target!==null && (!Number.isFinite(target)||target<=0||target>180))throw Error('Target duration must be blank or between 0 and 180 seconds.');
  if(draft.caption.length>280 || draft.overlayText.length>140)throw Error('Use at most 280 caption characters and 140 overlay characters.');
  let next=editShot(project,shot.id,{spoken:draft.spoken===''&&shot.spoken===null?null:draft.spoken,
    visual:draft.visual===''&&shot.visual===null?null:draft.visual,onScreen:draft.onScreen===''&&shot.onScreen===null?null:draft.onScreen,
    targetSeconds:target,caption:draft.caption,captionEnabled:draft.captionEnabled,
    ...(draft.overlayText || shot.overlayText!==undefined ? {overlayText:draft.overlayText}: {})});
  if(selected(project,shot)) {
    const start=Number(draft.start),end=Number(draft.end);
    if(!draft.start.trim()||!draft.end.trim())throw Error('Enter both trim boundaries before saving.');
    const validated=trim(next,shot.id,start,end);
    // Keep a legacy full-duration null boundary unchanged when merely viewing.
    if(start!==shot.trimStart || end!==(shot.trimEnd??selected(project,shot)?.duration))next=validated;
    const takeId=shot.selectedTakeId!;
    const existing=shot.renderEdits?.[takeId];
    const hasChanges=(draft.captionStyle!==undefined&&draft.captionStyle!==(existing?.captionStyle??'clean'))
      ||(draft.autoZoom!==undefined&&!!draft.autoZoom!==!!existing?.autoZoom)
      ||(draft.voiceEnhance!==undefined&&!!draft.voiceEnhance!==!!existing?.voiceEnhance);
    if(hasChanges){
      const base=existing??defaultRender();
      next=editShot(next,shot.id,{renderEdits:{...next.shots.find(s=>s.id===shot.id)?.renderEdits,[takeId]:{
        ...base,
        ...(draft.captionStyle!==undefined?{captionStyle:draft.captionStyle}:{}),
        ...(draft.autoZoom!==undefined?{autoZoom:!!draft.autoZoom}:{}),
        ...(draft.voiceEnhance!==undefined?{voiceEnhance:!!draft.voiceEnhance}:{}),
      }}});
    }
  }
  if(draft.speechCues!==undefined) {
    const take=selected(project,shot);
    if(!take||take.id!==draft.speechTakeId)throw Error('The selected take changed. Speech edits were retained for review.');
    let parsed:unknown;try{parsed=JSON.parse(draft.speechCues);}catch{throw Error('Caption edits are incomplete. Review the timing fields before saving.');}
    if(Array.isArray(parsed))parsed=parsed.map(c=>({...c,start:typeof c.start==='string'?(c.start.trim()?Number(c.start):NaN):c.start,end:typeof c.end==='string'?(c.end.trim()?Number(c.end):NaN):c.end}));
    const cues=validateCues(parsed,take.duration??0);
    if((draft.speechEnabled||draft.removePauses)&&!cues.length)throw Error('Recognize speech before enabling timed captions or pause removal.');
    speechRanges(Number(draft.start),Number(draft.end),cues,!!draft.removePauses);
    const speechEdit={takeId:take.id,cues,enabled:!!draft.speechEnabled,removePauses:!!draft.removePauses};
    if(shot.speechEdits?.[take.id]||speechEdit.enabled||speechEdit.removePauses||JSON.stringify(cues)!==JSON.stringify(take.speech?.cues))next=editShot(next,shot.id,{speechEdits:{...shot.speechEdits,[take.id]:speechEdit}});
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
    let duration=take&&end!==undefined&&end!==null&&Number.isFinite(end)&&end-shot.trimStart>=0.1 ? end-shot.trimStart : null;
    const edit=take?shot.speechEdits?.[take.id]:undefined;
    if(duration!==null&&take) {
      try{duration=keptRanges(shot.trimStart,end!,shot.renderEdits?.[take.id]?.removedRanges??[]).flatMap(([a,b])=>speechRanges(a,b,edit?.cues??[],edit?.takeId===take.id&&!!edit.removePauses)).reduce((n,[a,b])=>n+b-a,0);}catch{duration=null;}
    }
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
