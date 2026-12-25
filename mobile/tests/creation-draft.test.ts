import {test} from 'node:test';import assert from 'node:assert/strict';import {creationDraft} from '../src/creation-draft';import {newUnscriptedProject,addRecordingSlot} from '../src/studio/model';
test('inspiration drafts resume per owner without carrying consent or corrupting foreign data',async()=>{
 const map=new Map<string,string>(),storage={getItem:async(k:string)=>map.get(k)??null,setItem:async(k:string,v:string)=>{map.set(k,v);},removeItem:async(k:string)=>{map.delete(k);}};
 const a=creationDraft(storage,'a'),b=creationDraft(storage,'b');await a.save('partial inspiration link','brand');assert.equal(await b.load(),null);assert.deepEqual(await a.load(),{url:'partial inspiration link',brand:'brand'});assert.equal([...map.values()][0]!.includes('consent'),false);
 await storage.setItem('lynxr.creation-draft.v1.b','invalid');await assert.rejects(()=>b.load());assert.equal(await storage.getItem('lynxr.creation-draft.v1.b'),'invalid');await a.clear();assert.equal(await a.load(),null);
});
test('adding a recording slot preserves immutable source and every original take',()=>{
 let n=0;const p=newUnscriptedProject('owner',()=>String(++n),'2026-12-22');const next=addRecordingSlot(p,()=>String(++n));assert.equal(next.shots.length,2);assert.equal(next.shots[1]!.selectedTakeId,null);assert.deepEqual(next.script,p.script);assert.deepEqual(next.takes,p.takes);assert.deepEqual(next.shots[0],p.shots[0]);
});
test('draft is stored under a name the iPhone keychain accepts',async()=>{const keys:string[]=[];await creationDraft({getItem:async()=>null,setItem:async k=>{keys.push(k);},removeItem:async()=>{}},'0b6f-owner').save('https://www.tiktok.com/@a/video/1','');assert.match(keys[0]!,/^[\w.-]+$/);});
