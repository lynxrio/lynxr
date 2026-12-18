import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importPickedVideo} from '../src/studio/import';
const cache='file:///private/qa/Caches/',uri=cache+'DocumentPicker/authorized.mp4';
test('picker import saves the pending editing journal before media mutation and removes only the new cache copy',async()=>{
 const calls:string[]=[];const result=await importPickedVideo(uri,cache,{saveDraft:async()=>{calls.push('draft');},importMedia:async u=>{calls.push('import:'+u);return {take:'imported'};},removeTemporary:async u=>{calls.push('remove:'+u);}});
 assert.deepEqual(calls,['draft','import:'+uri,'remove:'+uri]);assert.equal(result.value.take,'imported');assert.equal(result.cleanupWarning,null);
});
test('failed draft save prevents import while retaining the draft and leaving external sources untouched',async()=>{
 let imported=false,removed='';await assert.rejects(importPickedVideo(uri,cache,{saveDraft:async()=>{throw Error('Draft conflict');},importMedia:async()=>{imported=true;return null;},removeTemporary:async u=>{removed=u;}}),/Draft conflict/);assert.equal(imported,false);assert.equal(removed,uri);
 for(const outside of ['file:///private/qa/Documents/original.mp4',cache+'DocumentPicker/../original.mp4',uri+'?token=ignored'])await assert.rejects(importPickedVideo(outside,cache,{saveDraft:async()=>{throw Error('must not run');},importMedia:async()=>null,removeTemporary:async()=>{throw Error('must not remove');}}),/original video was retained/);
});
test('cleanup failure reports the successful import instead of discarding its result or re-importing',async()=>{
 const result=await importPickedVideo(uri,cache,{saveDraft:async()=>null,importMedia:async()=>({take:'retained'}),removeTemporary:async()=>{throw Error('Cache busy');}});assert.equal(result.value.take,'retained');assert.match(result.cleanupWarning!,/Video imported/);
});
