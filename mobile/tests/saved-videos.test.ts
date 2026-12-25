import assert from 'node:assert/strict';
import test from 'node:test';
import {savedVideos} from '../src/saved-videos';
import type {CreatorData} from '../src/contracts';
const tt=(n:number)=>`https://www.tiktok.com/@maker/video/730000000000000000${n}`,reel='https://www.instagram.com/reel/SAMPLEtest01/',kept='https://abc.supabase.co/storage/v1/object/public/lynxr-';
const item=(id:string,url:string,addedAt:string)=>({id,url,canon:url,platform:'x',addedAt});
test('each video is there once, newest first, wherever it came in',()=>{
 const all=savedVideos({library:[item('a',tt(1),'2026-12-01'),item('b',reel,'2026-12-03')],adaptations:[{id:'j',status:'done',sourceUrl:tt(1)+'?is_from_webapp=1',addedAt:'2026-12-05',source:{title:'three habits',cover:kept+'covers/j.jpg',clip:kept+'clips/j.mp4'}},{id:'k',status:'queued',sourceUrl:tt(2),addedAt:'2026-12-04'}]} as unknown as CreatorData,[{id:'s',url:tt(3),createdAt:'2026-12-06'},{id:'t',url:reel,createdAt:'2026-12-07'}]);
 assert.deepEqual(all.map(r=>r.url),[tt(3),tt(2),reel,tt(1)]);
 assert.deepEqual(all.map(r=>r.shareId),['s',null,'t',null]);
 const made=all.at(-1)!;assert.equal(made.who,'@maker');assert.equal(made.title,'three habits');assert.equal(made.script,'j');assert.ok(made.cover&&made.clip);
});
test('a heart does not move a video that came in with a script',()=>{
 const adaptations=[{id:'j',status:'done',sourceUrl:tt(1),addedAt:'2026-12-01'},{id:'k',status:'done',sourceUrl:tt(2),addedAt:'2026-12-02'}];
 const all=savedVideos({adaptations,library:[item('saved_1',tt(1),'2026-12-09')],sourceStates:{version:1,items:{saved_1:{state:'saved'}}}} as unknown as CreatorData);
 assert.deepEqual(all.map(r=>[r.url,r.liked]),[[tt(2),false],[tt(1),true]]);
});
test('a heart is kept, and one they took out stays out even when a script came from it',()=>{
 const data={library:[item('a',tt(1),'1'),item('b',tt(2),'2')],sourceStates:{version:1,items:{a:{state:'saved'},b:{state:'dismissed'}}},adaptations:[{id:'j',status:'done',sourceUrl:tt(2)}]} as unknown as CreatorData,all=savedVideos(data);
 assert.deepEqual(all.map(r=>[r.url,r.liked]),[[tt(1),true]]);
});
test('pictures only come from where lynxr keeps them, and a bad link is left out',()=>{
 const job=(cover:string)=>({adaptations:[{id:'j',status:'done',sourceUrl:tt(1),source:{cover}}]}) as unknown as CreatorData;
 for(const bad of ['http://abc.supabase.co/storage/v1/object/public/lynxr-covers/a.jpg','https://example.com/a.jpg','javascript:1'])assert.equal(savedVideos(job(bad))[0]!.cover,null);
 assert.deepEqual(savedVideos({library:[item('a','not a link','1')]} as unknown as CreatorData),[]);assert.deepEqual(savedVideos(null),[]);
});
