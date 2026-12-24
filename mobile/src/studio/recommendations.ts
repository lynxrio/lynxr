import {selected,type Project,type Shot,type RenderEdit} from './model';
import {validateCues,type SpeechEdit} from './speech';
type Patch=Partial<Pick<Shot,'renderEdits'|'speechEdits'|'selectedTakeId'|'visual'>>;
export type EditSuggestion={id:string;shotId:string;takeId:string;kind:'captions'|'silence'|'filler'|'take'|'punch'|'autozoom'|'framing'|'position'|'normalization'|'noise'|'transition'|'broll';title:string;reason:string;state:'pending'|'accepted'|'rejected'|'undone';before:Patch;after:Patch};
export type EditPlan={version:1;id:string;ownerId:string;projectId:string;baseRevision:number;createdAt:string;processingSeconds:number;inferenceCostUSD:0;suggestions:EditSuggestion[];limitations:string[]};
export type EditDecision={planId:string;suggestionId:string;kind:EditSuggestion['kind'];decision:'accepted'|'rejected'|'undone';at:string;takeId:string;shotId:string};
export const defaultRender=():RenderEdit=>({removedRanges:[],zoom:1,captionPosition:'bottom',framing:'fill',fadeSeconds:0,gain:1,noiseGateDB:null});
export function keptRanges(start:number,end:number,removed:[number,number][]):[number,number][]{
 if(!Number.isFinite(start)||!Number.isFinite(end)||end-start<.1||removed.length>500)throw Error('Invalid edit timing.');
 let previous=0;const keep:[number,number][]=[];let cursor=start;
 for(const [a,b] of removed){if(!Number.isFinite(a)||!Number.isFinite(b)||a<previous||b<=a)throw Error('Invalid edit timing.');previous=b;
  if(b<=start||a>=end)continue;if(a>cursor+.001)keep.push([cursor,Math.min(a,end)]);cursor=Math.max(cursor,b);
 }if(end>cursor+.001)keep.push([cursor,end]);
 if(!keep.length||keep.some(([a,b])=>b-a<.1))throw Error('These cuts leave no usable clip. Review the edit.');return keep;
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function buildEditPlan(p:Project,uuid:()=>string,now:string,processingSeconds:number):EditPlan{
 const suggestions:EditSuggestion[]=[],limitations=['On-device English transcription is limited to 60-second takes and available language resources.','Technical signal and transcript suggestions require human review; no semantic take-quality or causal performance claim.','B-roll and soundtrack choices need your own cleared media.','Recognition can miss fillers. Listen to the original before accepting cuts.'];
 for(const shot of p.shots){const take=selected(p,shot);if(!take||!take.duration)continue;const duration=take.duration,start=shot.trimStart,end=shot.trimEnd??duration;
  const add=(kind:EditSuggestion['kind'],title:string,reason:string,before:Patch,after:Patch)=>suggestions.push({id:uuid(),shotId:shot.id,takeId:take.id,kind,title,reason,state:'pending',before,after});
  const render=shot.renderEdits?.[take.id]??defaultRender();
  // Each recommendation patches one render field; decisions are merged field-wise below.
  const effect=(kind:EditSuggestion['kind'],title:string,reason:string,patch:Partial<RenderEdit>)=>{if(Object.keys(patch).every(k=>same(render[k as keyof RenderEdit],patch[k as keyof RenderEdit])))return;add(kind,title,reason,{renderEdits:{[take.id]:Object.fromEntries(Object.keys(patch).map(k=>[k,render[k as keyof RenderEdit]])) as RenderEdit}},{renderEdits:{[take.id]:patch as RenderEdit}});};
  const cues=take.speech?.cues?validateCues(take.speech.cues,duration):[];
  if(cues.length){const current=shot.speechEdits?.[take.id];if(!current?.enabled)add('captions','Enable synchronized captions',`${cues.length} recognized caption cues. Review recognition and timing before export.`,{speechEdits:current?{[take.id]:current}:{}},{speechEdits:{[take.id]:{takeId:take.id,cues,enabled:true,removePauses:current?.removePauses??false}}});}
  const analysis=take.analysis;
  if(analysis?.faceAnalysis==='unavailable')limitations.push('Face-position analysis was unavailable for a take; review caption placement and framing manually.');
  if(analysis?.audio){
   const quiet:[number,number][]=[];
   for(const w of analysis.audio.windows){if(w.rmsDB>-42||w.end<=start||w.start>=end)continue;const a=Math.max(start,w.start),b=Math.min(end,w.end);const last=quiet.at(-1);if(last&&a-last[1]<.02)last[1]=b;else quiet.push([a,b]);}
   for(const [a,b] of quiet){const left=a+.12,right=b-.12;if(right-left<.65||cues.some(c=>c.start<right+.15&&c.end>left-.15))continue;
    try{keptRanges(start,end,[[left,right]]);effect('silence',`Cut quiet pause ${left.toFixed(2)}–${right.toFixed(2)}s`,'Measured below −42 dBFS; no overlapping recognized speech. Quiet speech can still be missed.',{removedRanges:[[left,right]]});}catch{}
   }
   const rms=analysis.audio.rmsDB,peak=analysis.audio.peak;
   if(peak>0&&rms< -20){const gain=Math.min(4,Math.pow(10,(-18-rms)/20),.89/peak);if(gain>1.12)effect('normalization','Normalize speech level',`Measured RMS ${rms.toFixed(1)} dBFS. Peak-limited gain ${gain.toFixed(2)}×; this is not a LUFS measurement.`,{gain});}
   const floor=analysis.audio.windows.map(w=>w.rmsDB).sort((a,b)=>a-b)[Math.floor(analysis.audio.windows.length*.1)];
   if(floor!==undefined&&floor> -65&&floor< -30)effect('noise','Reduce low-level background noise',`Conservative downward gate near ${floor.toFixed(0)} dBFS. Preview for lost quiet consonants; this cannot remove all noise.`,{noiseGateDB:Math.min(-30,floor+3)});
  }
  // Only isolated filler cues have sufficiently precise timing for a proposed cut.
  const fillerPattern=/^(um+|uh+|er+m?|ah+|hm+|like|you know|basically|literally|i mean)[.,!?]?$/i;
  for(const c of cues){if(!fillerPattern.test(c.text.trim())||c.start<start+.15||c.end>end-.15)continue;
   try{keptRanges(start,end,[[c.start,c.end]]);effect('filler',`Remove “${c.text}” at ${c.start.toFixed(2)}s`,'Transcript-based filler candidate; listen before accepting.',{removedRanges:[[c.start,c.end]]});}catch{}
  }
  if(end-start>=5)effect('punch','Try a subtle punch-in','Optional 8% crop for this shot; inspect face and hand framing.',{zoom:1.08});
  if(end-start>=6)effect('autozoom','Enable dynamic punch-in zoom','Subtle rhythmic 1.0×–1.09× alternating zoom on export; inspect face and hand framing.',{autoZoom:true});
  if(analysis?.audio)effect('normalization','Boost voice clarity','On-device rumble filter, gentle presence boost, and peak-safe limiting on export.',{voiceEnhance:true});
  if(take.width>take.height)effect('framing','Keep the full horizontal frame','Fit the source within the vertical canvas instead of cutting away the sides.',{framing:'fit'});
  if(analysis?.faces.length){const low=analysis.faces.some(f=>f.y<.35);effect('position',`Move captions to ${low?'top':'bottom'}`,'Sampled on-device face bounds inform placement; review movement, graphics and platform controls.',{captionPosition:low?'top':'bottom'});}
  if(p.shots.indexOf(shot)>0)effect('transition','Add a short fade through black','Editable 0.12-second edge fade; the default remains a jump cut.',{fadeSeconds:.12});
  if(shot.visual&&end-start>4)add('broll','Mark a B-roll opportunity','Production note only. Record or import the shot yourself; no stock footage is inserted.',{visual:shot.visual},{visual:shot.visual+'\nB-roll placement: consider covering the middle of this shot with your own supporting footage.'});
  const alternatives=p.takes.filter(t=>t.shotId===shot.id&&t.id!==take.id&&t.state==='ready'&&t.duration&&t.analysis?.audio);
  if(analysis?.audio&&analysis.audio.clippedFraction>.005){const better=alternatives.find(t=>t.analysis!.audio!.clippedFraction<analysis.audio!.clippedFraction/2&&t.duration!>=end);if(better)add('take','Review a less-clipped take','Measured clipping is lower in this alternate take. Content and delivery still need your review.',{selectedTakeId:take.id},{selectedTakeId:better.id});}
 }
 return {version:1,id:uuid(),ownerId:p.ownerId,projectId:p.id,baseRevision:p.revision,createdAt:now,processingSeconds,inferenceCostUSD:0,suggestions,limitations};
}
export function decideEdit(p:Project,id:string,decision:'accepted'|'rejected'|'undone',now:string):Project{
 const plan=[p.editPlan,...(p.editPlanHistory??[])].find(plan=>plan?.suggestions.some(s=>s.id===id));if(!plan||plan.version!==1||plan.ownerId!==p.ownerId||plan.projectId!==p.id)throw Error('Editing recommendations belong to another project.');
 const s=plan.suggestions.find(s=>s.id===id);if(!s)throw Error('Recommendation unavailable.');
 if(decision==='undone'?s.state!=='accepted':!['pending','undone','rejected'].includes(s.state))throw Error('Recommendation already resolved.');
 const shot=p.shots.find(x=>x.id===s.shotId),take=p.takes.find(t=>t.id===s.takeId&&t.shotId===s.shotId&&t.state==='ready');if(!shot||!take)throw Error('The source take changed. Re-analyze.');
 let patch:Patch={};
 if(decision!=='rejected'){
  const expected=decision==='undone'?s.after:s.before,replacement=decision==='undone'?s.before:s.after;
  for(const key of Object.keys(expected) as (keyof Patch)[]){
   if(key==='renderEdits'){
    const cur=shot.renderEdits?.[s.takeId]??defaultRender(),from:Partial<RenderEdit>=expected.renderEdits?.[s.takeId]??{},to:Partial<RenderEdit>=replacement.renderEdits?.[s.takeId]??{};let next={...cur};
    for(const field of Object.keys(from) as (keyof RenderEdit)[]){
     if(field==='removedRanges'){
      // Independent cuts compose; undo removes only this instruction's exact range.
      const ranges=decision==='undone'?cur.removedRanges.filter(r=>!(from.removedRanges??[]).some(f=>same(f,r))):[...cur.removedRanges,...(to.removedRanges??[])];
      const sorted=ranges.sort((a,b)=>a[0]-b[0]);const merged:[number,number][]=[];for(const r of sorted){const last=merged.at(-1);if(last&&r[0]<=last[1])throw Error('Pause suggestions overlap. Undo the existing cut before accepting another.');merged.push(r);}
      keptRanges(shot.trimStart,shot.trimEnd??take.duration!,merged);next.removedRanges=merged;
     }else{if(!same(cur[field],from[field]))throw Error('This edit changed since the suggestion. Undo or re-analyze first.');Object.assign(next,{[field]:to[field]});}
    }patch.renderEdits={...shot.renderEdits,[s.takeId]:next};
   }else if(key==='speechEdits'){
    if(!same(shot.speechEdits?.[s.takeId],expected.speechEdits?.[s.takeId]))throw Error('Captions changed. Re-analyze before applying.');const next={...shot.speechEdits};if(replacement.speechEdits?.[s.takeId])next[s.takeId]=replacement.speechEdits[s.takeId]!;else delete next[s.takeId];patch.speechEdits=next;
   }else{if(!same(shot[key],expected[key]))throw Error('This field changed. Re-analyze before applying.');Object.assign(patch,{[key]:replacement[key]});}
  }
  if(shot.selectedTakeId!==s.takeId&&!(decision==='undone'&&s.kind==='take'&&shot.selectedTakeId===s.after.selectedTakeId))throw Error('Selected take changed. Re-select the source take first.');
 }
 return {...p,shots:p.shots.map(x=>x.id===shot.id?{...x,...patch}:x),editPlan:p.editPlan?.id===plan.id?{...plan,suggestions:plan.suggestions.map(x=>x.id===id?{...x,state:decision}:x)}:p.editPlan,editPlanHistory:p.editPlanHistory?.map(old=>old.id===plan.id?{...old,suggestions:old.suggestions.map(x=>x.id===id?{...x,state:decision}:x)}:old),editHistory:[...(p.editHistory??[]),{planId:plan.id,suggestionId:s.id,kind:s.kind,decision,at:now,takeId:s.takeId,shotId:s.shotId}]};
}
