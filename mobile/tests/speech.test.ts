import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateCues,speechRanges} from '../src/studio/speech';
import {applyShotDraft,shotDraft,clipTimeline} from '../src/studio/editing';
import {newProject} from '../src/studio/model';
import {randomUUID} from 'node:crypto';
const cues=[{start:0.2,end:0.7,text:'Actual timing fixture'},{start:1.5,end:1.8,text:'Second phrase'}];
test('speech windows reject invalid timing, overlap, blank text and source overflow',()=>{
 for(const value of [[{start:NaN,end:1,text:'x'}],[{start:1,end:0,text:'x'}],cues.slice().reverse(),[{start:0,end:3,text:'x'}],[{start:0,end:1,text:' '}],[{start:0,end:1,text:'😀'.repeat(141)}]])assert.throws(()=>validateCues(value,2));
 assert.deepEqual(validateCues(cues,2),cues);
});
test('suggested cuts retain speech margins, clip trims, and refuse speech-free selection',()=>{
 const r=speechRanges(0,2,cues,true);assert.equal(r.length,2);assert.ok(Math.abs(r[0]![0]-.05)<1e-6);assert.ok(Math.abs(r[1]![1]-1.95)<1e-6);
 assert.deepEqual(speechRanges(0,2,cues,false),[[0,2]]);assert.throws(()=>speechRanges(.9,1.1,cues,true));
});
test('durable cue edits bind to the take; invalid partial inputs cannot apply; timeline reflects reviewed cuts',()=>{
 const p=newProject(randomUUID(),{id:'script',status:'done',adaptation:{hook:'Words'}} as any,'Fixture',randomUUID,'2026-12-13T00:00:00Z');const s=p.shots[0]!;s.selectedTakeId=randomUUID();s.trimEnd=2;
 p.takes.push({id:s.selectedTakeId,shotId:s.id,file:'media/take.mp4',duration:2,width:1080,height:1920,hasAudio:true,kind:'imported',state:'ready',createdAt:p.createdAt,interrupted:false,speech:{engine:'fixture',locale:'en-US',cues}});
 const d=shotDraft(p,s);assert.deepEqual(applyShotDraft(p,s,d),p,'view must not churn legacy revision');
 const next=applyShotDraft(p,s,{...d,speechEnabled:true,removePauses:true});assert.ok(Math.abs(clipTimeline(next).total!-1.4)<1e-6);assert.deepEqual(next.takes,p.takes);
 const originalEdit=next.shots[0]!.speechEdits![s.selectedTakeId!];
 const retake=structuredClone(p.takes[0]!);retake.id=randomUUID();next.takes.push(retake);next.shots[0]!.selectedTakeId=retake.id;
 const switched=shotDraft(next,next.shots[0]!);assert.equal(switched.speechEnabled,false,'a retake never inherits caption choices');
 const saved=applyShotDraft(next,next.shots[0]!,{...switched,speechEnabled:true});assert.deepEqual(saved.shots[0]!.speechEdits![s.selectedTakeId!],originalEdit,'reviewed earlier take remains retained');
 assert.throws(()=>applyShotDraft(p,s,{...d,speechCues:'['}));assert.throws(()=>applyShotDraft(p,s,{...d,speechCues:JSON.stringify([{start:'',end:'1',text:'x'}])}));
 assert.throws(()=>applyShotDraft(p,s,{...d,speechTakeId:randomUUID()}));
});
