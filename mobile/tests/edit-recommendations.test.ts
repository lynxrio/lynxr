import {test} from 'node:test';import assert from 'node:assert/strict';
import {newUnscriptedProject,type Project} from '../src/studio/model';
import {buildEditPlan,decideEdit,defaultRender,keptRanges} from '../src/studio/recommendations';
let id=0;const uuid=()=>String(++id);const now='2026-12-22T00:00:00Z';
function fixture():Project{const p=newUnscriptedProject('owner',uuid,now),shot=p.shots[0]!;shot.selectedTakeId='take';p.takes=[{id:'take',shotId:shot.id,file:'media/original.mp4',duration:10,width:1920,height:1080,hasAudio:true,kind:'imported',state:'ready',createdAt:now,interrupted:false,speech:{engine:'apple_on_device',locale:'en-US',cues:[{start:.3,end:1,text:'Hello'},{start:5,end:6,text:'world'}]},analysis:{version:1,engine:'apple_local_signal_v1',measuredAt:now,processingSeconds:.2,inferenceCostUSD:0,duration:10,audio:{rmsDB:-30,peak:.2,clippedFraction:0,windows:Array.from({length:100},(_,i)=>({start:i/10,end:(i+1)/10,rmsDB:i>=15&&i<40?-60:-25}))},faces:[{time:1,x:.3,y:.5,width:.2,height:.2}]}}];return {...p,editPlan:buildEditPlan(p,uuid,now,1)};}
test('accepted cuts, captions and effects compose and survive reversible undo without media changes',()=>{
 let p=fixture();const original=JSON.stringify(p.takes);const silence=p.editPlan!.suggestions.find(s=>s.kind==='silence')!,punch=p.editPlan!.suggestions.find(s=>s.kind==='punch')!,captions=p.editPlan!.suggestions.find(s=>s.kind==='captions')!;
 p=decideEdit(p,silence.id,'accepted',now);p=decideEdit(p,punch.id,'accepted',now);p=decideEdit(p,captions.id,'accepted',now);
 assert.equal(p.shots[0]!.renderEdits!.take!.zoom,1.08);assert.equal(p.shots[0]!.speechEdits!.take!.enabled,true);assert.equal(p.shots[0]!.renderEdits!.take!.removedRanges.length,1);
 p=decideEdit(p,silence.id,'undone',now);assert.deepEqual(p.shots[0]!.renderEdits!.take!.removedRanges,[]);assert.equal(p.shots[0]!.renderEdits!.take!.zoom,1.08);
 p=decideEdit(p,captions.id,'undone',now);assert.equal(p.shots[0]!.speechEdits!.take,undefined);assert.equal(JSON.stringify(p.takes),original);assert.equal(p.editHistory?.length,5);
});
test('account/project/take mismatches and manual edits block stale recommendations',()=>{
 for(const modify of [(p:Project)=>({...p,ownerId:'other'}),(p:Project)=>({...p,id:'other'}),(p:Project)=>({...p,shots:p.shots.map(s=>({...s,selectedTakeId:'other'}))})]){const p=fixture(),s=p.editPlan!.suggestions.find(s=>s.kind==='punch')!;assert.throws(()=>decideEdit(modify(p),s.id,'accepted',now));}
 let p=fixture(),s=p.editPlan!.suggestions.find(s=>s.kind==='punch')!;p=decideEdit(p,s.id,'accepted',now);p.shots[0]!.renderEdits!.take!.zoom=1.2;assert.throws(()=>decideEdit(p,s.id,'undone',now));
});
test('cuts protect recognized speech and invalid cut topology is rejected',()=>{
 const p=fixture();assert.equal(p.editPlan!.suggestions.filter(s=>s.kind==='silence').length,1);
 assert.deepEqual(keptRanges(0,10,[[2,3],[5,6]]),[[0,2],[3,5],[6,10]]);assert.throws(()=>keptRanges(0,10,[[1,5],[4,7]]));assert.throws(()=>keptRanges(0,10,[[0,10]]));
 const rejected=decideEdit(p,p.editPlan!.suggestions[0]!.id,'rejected',now);assert.deepEqual(rejected.shots,p.shots);assert.equal(defaultRender().zoom,1);
});
test('refresh retains reversible history and refuses undo after a conflicting manual edit',()=>{
 let p=fixture();const s=p.editPlan!.suggestions.find(s=>s.kind==='punch')!;p=decideEdit(p,s.id,'accepted',now);const old=p.editPlan!;p={...p,editPlanHistory:[old],editPlan:buildEditPlan(p,uuid,now,2)};
 assert.equal(p.editPlan!.suggestions.some(s=>s.kind==='punch'),false);p=decideEdit(p,s.id,'undone',now);assert.equal(p.shots[0]!.renderEdits!.take!.zoom,1);assert.equal(p.editPlanHistory![0]!.suggestions.find(x=>x.id===s.id)!.state,'undone');
});

test('isolated recognized fillers propose exact reviewed cuts and independent undo retains originals',()=>{
 let p=fixture();p.takes[0]!.speech!.cues=[{start:.3,end:.5,text:'I think'},{start:.7,end:.9,text:'Um,'},{start:1,end:1.5,text:'this works'},{start:2,end:2.2,text:'uh'},{start:3,end:3.3,text:'today.'}];
 const original=JSON.stringify(p.takes);p={...p,editPlan:buildEditPlan(p,uuid,now,1)};
 const fillers=p.editPlan!.suggestions.filter(s=>s.kind==='filler');assert.equal(fillers.length,2);
 assert.deepEqual(fillers.map(s=>s.after.renderEdits!.take!.removedRanges),[[[.7,.9]],[[2,2.2]]]);
 assert.equal(p.shots[0]!.renderEdits,undefined);assert.ok(p.editPlan!.limitations.some(text=>text.includes('miss fillers')));
 p=decideEdit(p,fillers[0]!.id,'accepted',now);p=decideEdit(p,fillers[1]!.id,'accepted',now);
 assert.deepEqual(p.shots[0]!.renderEdits!.take!.removedRanges,[[.7,.9],[2,2.2]]);
 p=decideEdit(p,fillers[0]!.id,'undone',now);assert.deepEqual(p.shots[0]!.renderEdits!.take!.removedRanges,[[2,2.2]]);
 assert.equal(JSON.stringify(p.takes),original);
});
test('omitted fillers and multiword cues cannot become invented timed filler cuts',()=>{
 for(const cues of [[{start:.3,end:1,text:'human umbrella'},{start:2,end:3,text:'um I think'}],[{start:.3,end:1,text:'hello'},{start:5,end:6,text:'world'}]]){
  const p=fixture();p.takes[0]!.speech!.cues=cues;const plan=buildEditPlan(p,uuid,now,1);
  assert.equal(plan.suggestions.some(s=>s.kind==='filler'),false);
 }
});
