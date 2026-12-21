import {test} from 'node:test';
import assert from 'node:assert/strict';
import {importPickedVideo,importPickedAudio} from '../src/studio/import';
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

test('audio import removes its newly allocated picker copy on success and failure',async()=>{
 const audio=cache+'DocumentPicker/owned.m4a';
 for(const fail of [false,true]){
  const removed:string[]=[];const action=importPickedAudio(audio,cache,{saveDraft:async()=>null,importMedia:async()=>{if(fail)throw Error('Audio conflict');return {audio:'retained'};},removeTemporary:async u=>{removed.push(u);}});
  if(fail)await assert.rejects(action,/Audio conflict/);else assert.deepEqual((await action).value,{audio:'retained'});
  assert.deepEqual(removed,[audio]);
 }
});
test('audio import never removes an external original or accepts a traversed picker path',async()=>{
 for(const outside of ['file:///private/qa/Documents/original.m4a',cache+'DocumentPicker/../original.m4a'])await assert.rejects(importPickedAudio(outside,cache,{saveDraft:async()=>assert.fail('No mutation'),importMedia:async()=>assert.fail('No import'),removeTemporary:async()=>assert.fail('No external deletion')}),/original audio was retained/);
});

test('encoded separators cannot redirect picker cleanup outside its private copy',async()=>{
 for(const uri of [cache+'DocumentPicker/%2e%2e%2foriginal.m4a',cache+'DocumentPicker/%5c..%5coriginal.m4a',cache+'DocumentPicker/name%00.m4a']){
  for(const importer of [importPickedVideo,importPickedAudio])await assert.rejects(importer(uri,cache,{saveDraft:async()=>assert.fail('No draft mutation'),importMedia:async()=>assert.fail('No import'),removeTemporary:async()=>assert.fail('No deletion')}),/private temporary copy/);
 }
});
