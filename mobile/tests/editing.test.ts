import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {newProject} from '../src/studio/model';
import {applyShotDraft,clipTimeline,editorJournal,nudgeTrim,shotDraft} from '../src/studio/editing';
import type {EditorDraft} from '../src/studio/editing';
function fixture(){
 const p=newProject('owner',{id:'script',status:'done',adaptation:{hook:'Authored test',beats:[{say:'Authored test',do:'Hold',show:'Notes only',t:'0-3s'}]}} as any,'Fixture',randomUUID,'2026-12-13T00:00:00Z');
 const shot=p.shots[0]!;shot.selectedTakeId='take';
 p.takes.push({id:'take',shotId:shot.id,file:'media/take.mov',duration:3,width:1080,height:1920,hasAudio:true,kind:'synthetic_fixture',state:'ready',createdAt:p.createdAt,interrupted:false});
 return p;
}
test('view and apply preserve legacy full take null, immutable source and unknown fields',()=>{
 const p=fixture();(p.shots[0] as any).futureField={measured:false};const before=structuredClone(p);
 assert.deepEqual(applyShotDraft(p,p.shots[0]!,shotDraft(p,p.shots[0]!)),before);
 const changed=applyShotDraft(p,p.shots[0]!,{...shotDraft(p,p.shots[0]!),overlayText:'Explicit overlay'});
 assert.equal(changed.shots[0]!.overlayText,'Explicit overlay');assert.equal(changed.shots[0]!.onScreen,'Notes only');
 assert.deepEqual(changed.script,before.script);assert.deepEqual(changed.shots[0]!.sourceRefs,before.shots[0]!.sourceRefs);assert.deepEqual((changed.shots[0] as any).futureField,{measured:false});assert.deepEqual(p,before);
});
test('invalid draft boundaries survive as text but cannot be applied; text limits use UTF16',()=>{
 const p=fixture(),s=p.shots[0]!,d=shotDraft(p,s);
 for(const patch of [{start:''},{start:'-'},{end:'4'},{end:'0.01'},{target:'NaN'},{target:'181'},{caption:'a'.repeat(281)},{overlayText:'😀'.repeat(71)}])assert.throws(()=>applyShotDraft(p,s,{...d,...patch}));
 assert.equal(applyShotDraft(p,s,{...d,overlayText:'😀'.repeat(70)}).shots[0]!.overlayText?.length,140);
});
test('spoken edits never populate or rewrite exported captions, including legacy defaults',()=>{
 const p=fixture(),s=p.shots[0]!;
 assert.equal(s.caption,'');assert.equal(s.captionEnabled,false);
 const changed=applyShotDraft(p,s,{...shotDraft(p,s),spoken:'Retaken words'});
 assert.equal(changed.shots[0]!.caption,'');assert.equal(changed.shots[0]!.captionEnabled,false);
 s.caption=s.spoken!;s.captionEnabled=true;
 const legacy=applyShotDraft(p,s,{...shotDraft(p,s),spoken:'Different speech'});
 assert.equal(legacy.shots[0]!.caption,s.caption);assert.equal(legacy.shots[0]!.captionEnabled,true);
 const customized=applyShotDraft(p,s,{...shotDraft(p,s),caption:'Explicit caption',captionEnabled:true});
 assert.equal(customized.shots[0]!.caption,'Explicit caption');assert.equal(customized.shots[0]!.captionEnabled,true);
 const long=applyShotDraft(p,s,{...shotDraft(p,s),spoken:'Long words '.repeat(30)});
 assert.equal(long.shots[0]!.caption,s.caption);assert.equal(long.shots[0]!.captionEnabled,true);
});
test('quick trims clamp safely and timeline never invents missing clip durations',()=>{
 const p=fixture(),d=shotDraft(p,p.shots[0]!);
 assert.equal(nudgeTrim(d,3,'start',-0.25).start,'0');assert.equal(nudgeTrim(d,3,'end',0.25).end,'3');
 assert.equal(nudgeTrim({...d,start:'2.8'},3,'start',0.25).start,'2.9');
 assert.throws(()=>nudgeTrim({...d,start:'-'},3,'start',0.25));
 assert.equal(clipTimeline(p).total,3);p.shots[0]!.selectedTakeId=null;assert.equal(clipTimeline(p).total,null);
});
test('journal serializes writes before exact-token acknowledgement and recovers after failure',async()=>{
 const events:string[]=[];let release!:()=>void;const wait=new Promise<void>(resolve=>release=resolve);
 const journal=editorJournal(async d=>{events.push('start:'+d.id);if(d.id==='first')await wait;if(d.id==='bad')throw Error('disk full');events.push('end:'+d.id);},async token=>{events.push('ack:'+token);return true;});
 const draft=(id:string)=>({id} as EditorDraft);
 const first=journal.persist(draft('first')),second=journal.persist(draft('second')),ack=journal.acknowledge('second',4);
 await Promise.resolve();await Promise.resolve();assert.deepEqual(events,['start:first']);release();await Promise.all([first,second,ack]);
 assert.deepEqual(events,['start:first','end:first','start:second','end:second','ack:second']);
 await assert.rejects(journal.persist(draft('bad')));await assert.rejects(journal.flush());
 await journal.persist(draft('retry'));await journal.flush();assert.equal(events.at(-1),'end:retry');
});
test('failed acknowledgement is reported without poisoning the next journal write',async()=>{
 let count=0;const journal=editorJournal(async()=>{count++;},async()=>{throw Error('project changed');});
 await assert.rejects(journal.acknowledge('token',2));await journal.persist({} as EditorDraft);assert.equal(count,1);
});
