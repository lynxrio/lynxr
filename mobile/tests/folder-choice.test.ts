import assert from 'node:assert/strict';
import test from 'node:test';
import {brandPick,choose,howMany,inside,moved,picksNow,readPicks,shelves,sounds,usual,within,inOrder,readOrders} from '../src/redesign/folder-choice';
import {none} from '../src/redesign/brand-of';
import {isShelf,newShelf,shelfSounds,shelfTakes,without,withSound} from '../src/studio/shelf-project';
import {ownProject} from '../src/studio/own-script';
import type {Ref} from '../src/saved-videos';
import type {Project} from '../src/studio/model';
import type {Adaptation} from '../src/contracts';
let n=0;const made=(patch:Partial<Project>={}):Project=>({...ownProject('sam','Some words to say',()=>`id-${++n}`,'2026-12-24T22:00:00.000Z'),...patch});
const take=[{id:'t',state:'ready',file:'a.mov'}] as unknown as Project['takes'],done=[{id:'e',status:'done',file:'b.mp4'}] as unknown as Project['exports'];
const known=new Set(['glow','peak']),job=(id:string,brandId:string|null=null)=>({id,brandId,title:id,status:'done',adaptation:{beats:[{say:'hello there',do:'',show:''}]}}) as unknown as Adaptation;
const all=(projects:Project[],jobs:Adaptation[]=[],filing={})=>({refs:[] as Ref[],projects,shelf:null as Project|null,jobs,entries:jobs,filing,known});
test('until they choose, home has inspo videos, B-roll, sounds and the sfx pack, left to right',()=>{assert.deepEqual(picksNow(null,known),['saved','broll','sfx','pack']);});
test('picking one that is in another place swaps the two, so none is there twice',()=>{
 assert.deepEqual(choose(usual,0,'sfx'),['sfx','broll','saved','pack']);
 assert.deepEqual(choose(usual,1,brandPick('glow')),['saved','brand:glow','sfx','pack']);
 assert.deepEqual(choose(usual,1,'broll'),[...usual]);
});
test('dragging one makes the others move over',()=>{
 assert.deepEqual(moved(usual,0,2),['broll','sfx','saved','pack']);assert.deepEqual(moved(usual,2,1),['saved','sfx','broll','pack']);assert.deepEqual(moved(usual,1,1),[...usual]);
});
test('a deleted brand leaves no hole and makes no pair',()=>{
 assert.deepEqual(picksNow(['brand:gone','film','brand:glow'],known),['saved','film','brand:glow']);
 assert.deepEqual(picksNow(['brand:a','brand:b','brand:c'],new Set()),['saved','broll','sfx']);
 assert.deepEqual(picksNow([brandPick(none),'sfx','film'],new Set()),['brand:none','sfx','film']);
});
test('what was kept is only used when it still makes sense',()=>{
 assert.deepEqual(readPicks('["sfx","post","brand:glow"]'),['sfx','post','brand:glow']);
 for(const bad of [null,'','{','[]','["sfx","sfx","film"]','["sfx","film"]','["sfx","film","nope"]','{"a":1}'])assert.equal(readPicks(bad),null);
});
test('a video is in one next step at a time and leaves once it is posted',()=>{
 const words=made(),filmed=made({takes:take}),finished=made({takes:take,exports:done}),posted=made({takes:take,exports:done,publications:[{exportId:'e'}] as unknown as Project['publications']}),from=all([words,filmed,finished,posted],[job('j1')]);
 const film=inside('film',from);assert.deepEqual(film.saved,[words]);assert.equal(howMany(film),2);
 assert.deepEqual(inside('edit',from).videos,[filmed]);
 assert.deepEqual(inside('post',from).videos,[finished]);
 assert.deepEqual(inside('finished',from).videos,[finished,posted]);
 assert.equal(howMany(inside('videos',from)),3);
});
test('a script that has been filmed is not still to film',()=>{
 const from=all([made({takes:take,script:{...made().script,id:'j1'}})],[job('j1'),job('j2')]);
 assert.deepEqual(inside('film',from).written.map(j=>j.id),['j2']);
});
test('a brand holds its scripts and videos, and everything else is general',()=>{
 const a=made({takes:take}),b=made(),from=all([a,b],[job('j1','glow'),job('j2')],{[a.id]:'glow'});
 assert.equal(howMany(inside('brand:glow',from)),2);assert.equal(howMany(inside('brand:peak',from)),0);
 assert.equal(howMany(inside(brandPick(none),from)),2);
});
test('in library a brand has only its own, general the rest, and together they are what home counts',()=>{
 const a=made({takes:take}),b=made(),from=all([a,b],[job('j1','glow'),job('j2')],{[a.id]:'glow'}),sum=(kind:Parameters<typeof inside>[0])=>[...known,none].reduce((n,brand)=>n+howMany(within(inside(kind,from),brand,from)),0);
 for(const kind of ['scripts','videos','finished'] as const)assert.equal(sum(kind),howMany(inside(kind,from)));
 assert.deepEqual(within(inside('scripts',from),'glow',from).written.map(j=>j.id),['j1']);
 assert.equal(shelves(none).length,11);assert.equal(shelves('glow').length,3);
 assert.equal(howMany(inside('pack',from)),42);
});
test('a sound cut into pieces is one sound',()=>{
 const s=(file:string)=>({id:file+Math.random(),kind:'voice',name:'your voice',file,duration:3}),p=made({edit:{sounds:[s('v1'),s('v1'),s('v2')]} as unknown as Project['edit']});
 assert.deepEqual(sounds([p],null).map(x=>x.file),['v1','v2']);assert.equal(howMany(inside('voice',all([p,made()]))),2);
});
const sound=(id:string,patch={})=>({id,kind:'imported',name:id,file:`media/${id}.mp3`,duration:2,waveform:[],...patch});
test('what they add is on the shelf, newest first, and a video that uses it does not show it twice',()=>{
 let shelf=newShelf('sam',()=>`id-${++n}`,'2026-12-24T22:00:00.000Z');assert.ok(isShelf(shelf));assert.ok(!isShelf(made()));
 shelf=withSound(withSound(shelf,sound('pop') as never),sound('whoosh') as never);
 shelf={...shelf,takes:[{id:'c1',shotId:shelf.shots[0]!.id,state:'ready',file:'c1.mov',duration:4},{id:'c2',shotId:'s2',state:'recording',file:'c2.mov'}] as unknown as Project['takes']};
 assert.deepEqual(shelfSounds(shelf).map(s=>s.id),['whoosh','pop']);assert.deepEqual(shelfTakes(shelf).map(t=>t.id),['c1']);
 const video=made({takes:[{id:'x',state:'ready',file:'x.mov'},{id:'y',state:'ready',file:'y.mov'},{id:'main',state:'ready',file:'m.mov'}] as unknown as Project['takes'],edit:{sounds:[sound('used',{shelf:'pop'}),sound('song'),sound('me',{kind:'voice'})],overlays:[{id:'o1',takeId:'x',shelf:'c1'},{id:'o2',takeId:'y'}]} as unknown as Project['edit']}),from={...all([video]),shelf};
 assert.deepEqual(inside('sfx',from).sounds.map(s=>s.name),['whoosh','pop','song']);
 // The pack shows what they added themselves, above the ones that come with the app, and counts both.
 assert.deepEqual(inside('pack',from).sounds.map(s=>s.name),['whoosh','pop']);assert.equal(howMany(inside('pack',from)),44);
 assert.deepEqual(inside('voice',from).sounds.map(s=>s.name),['me']);
 assert.deepEqual(inside('broll',from).clips.map(c=>c.id),['c1','y']);assert.equal(howMany(inside('broll',from)),2);
});
test('deleting one from the shelf hands back its file and leaves a place for the next',()=>{
 let shelf=withSound(newShelf('sam',()=>`id-${++n}`,'2026-12-24T22:00:00.000Z'),sound('pop') as never);
 shelf={...shelf,takes:[{id:'c1',shotId:shelf.shots[0]!.id,state:'ready',file:'c1.mov'}] as unknown as Project['takes']};
 const clip=without(shelf,'c1');assert.equal(clip.file,'c1.mov');assert.equal(clip.next.takes.length,0);assert.equal(clip.next.shots.length,1);
 const gone=without(shelf,'pop');assert.equal(gone.file,'media/pop.mp3');assert.equal(gone.next.edit!.sounds.length,0);assert.equal(without(shelf,'nope').file,null);
});

test('library keeps every folder, in the order they put them',()=>{
 const all=shelves(none);
 assert.deepEqual(inOrder(all),[...all]);
 assert.deepEqual(inOrder(all,['post','scripts']).slice(0,3),['post','scripts','saved']);assert.equal(inOrder(all,['post','scripts']).length,11);
 assert.deepEqual(inOrder(shelves('glow'),['finished','sfx','finished']),['finished','scripts','videos']);
 assert.deepEqual(readOrders(JSON.stringify({glow:['finished','nope',3],x:'y'})),{glow:['finished']});
 for(const raw of [null,'','[]','nope','null'])assert.deepEqual(readOrders(raw),{});
});
