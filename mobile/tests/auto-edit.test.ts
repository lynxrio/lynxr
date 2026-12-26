import assert from 'node:assert/strict';
import test from 'node:test';
import {autoEdit} from '../src/studio/auto-edit';
import {captionLines,total,type Edit} from '../src/studio/timeline';
let n=0;const uuid=()=>`id-${++n}`;
const clip=(takeId:string,end:number,patch={})=>({id:uuid(),takeId,start:0,end,speed:1,volume:1,framing:'fill',zoom:1,x:0,y:0,rotation:0,flip:false,filter:null,amount:1,adjust:{},quiet:false,transition:null,...patch});
const edit=(clips:unknown[],patch={})=>({version:1,clips,words:[],sounds:[],effects:[],overlays:[],from:{},captions:{on:false,y:.74,scale:1,cues:{}},...patch}) as unknown as Edit;
/** "at:words" said at three words a second. */
const say=(...parts:[number,string][])=>parts.flatMap(([at,text])=>text.split(' ').map((w,i)=>({text:w,start:at+i/3,end:at+i/3+.3})));
const spoken=(e:Edit)=>captionLines(e).map(l=>l.text).join(' ');
test('pauses come out, words stay whole, and captions go on',()=>{
 const got=autoEdit(edit([clip('a',12)]),{a:say([1,'this is the first thing'],[6,'and here is another one'])},uuid)!;
 assert.equal(got.edit.clips.length,2);assert.equal(spoken(got.edit),'this is the first thing and here is another one');
 assert.ok(got.edit.clips[0]!.start<=1&&got.edit.clips[0]!.end>=1+4/3+.3);assert.ok(total(got.edit)<4.5&&got.saved>7);assert.ok(got.edit.captions.on);
});
test('the last try of a line is the one that stays, in one recording or across several',()=>{
 const one=autoEdit(edit([clip('a',14)]),{a:say([0,'my favourite trick is the lighting'],[4,'my favourite trick is the lighting setup'],[9,'so try it tonight'])},uuid)!;
 assert.equal(spoken(one.edit),'my favourite trick is the lighting setup so try it tonight');
 const two=autoEdit(edit([clip('a',4),clip('b',4)]),{a:say([0,'stop buying new cameras']),b:say([1,'stop buying new cameras'])},uuid)!;
 assert.deepEqual(two.edit.clips.map(c=>c.takeId),['b']);
});
test('ums and a start said over are taken out, and nothing else',()=>{
 const got=autoEdit(edit([clip('a',9)]),{a:say([0,'um so here is so here is the plan uh for today'])},uuid)!;
 assert.equal(spoken(got.edit),'so here is the plan for today');
 for(let i=1;i<got.edit.clips.length;i++)assert.ok(got.edit.clips[i]!.start>=got.edit.clips[i-1]!.end);
});
test('a line that comes back much later, and short ones said twice, are left alone',()=>{
 const got=autoEdit(edit([clip('a',30)]),{a:say([0,'you need a better hook'],[3,'one two buckle'],[6,'look at this chart'],[9,'numbers never lie friends'],[12,'and that is why'],[15,'you need a better hook'],[18,'go go'],[20,'go go'])},uuid)!;
 assert.equal(spoken(got.edit),'you need a better hook one two buckle look at this chart numbers never lie friends and that is why you need a better hook go go go go');
});
test('a clip with no talking stays whole, and with none at all there is nothing to do',()=>{
 const got=autoEdit(edit([clip('a',5),clip('quiet',6)]),{a:say([1,'here is the view'])},uuid)!;
 assert.deepEqual([got.edit.clips.at(-1)!.start,got.edit.clips.at(-1)!.end],[0,6]);
 assert.equal(autoEdit(edit([clip('quiet',6)]),{quiet:[]},uuid),null);assert.equal(autoEdit(edit([]),{},uuid),null);
});
test('what is laid over the video moves with it, and running it twice changes nothing more',()=>{
 const heard={a:say([5,'hello to everyone watching'],[12,'this is the good part'])},at=(12+0.1);
 const got=autoEdit(edit([clip('a',15)],{words:[{id:'w',text:'wow',start:12.1,end:13.1}],sounds:[{id:'s',at:12.1,start:0,end:1}]}),heard,uuid)!;
 const second=got.edit.clips[1]!,where=got.edit.clips[0]!.end-got.edit.clips[0]!.start+(at-second.start);
 assert.ok(Math.abs(got.edit.words[0]!.start-where)<0.01);assert.ok(Math.abs(got.edit.sounds[0]!.at-where)<0.01);
 const more=autoEdit(got.edit,heard,uuid)!;assert.equal(more.changed,false);assert.equal(total(more.edit),total(got.edit));
});
test('trims, speed and their own caption fixes are kept',()=>{
 const own=[{start:2,end:3,text:'My Fix'}],got=autoEdit(edit([clip('a',9,{start:2,speed:2})],{captions:{on:true,y:.74,scale:1,cues:{a:own}}}),{a:say([0,'cut this off'],[2,'keep the rest of it'],[7,'yes'])},uuid)!;
 assert.ok(got.edit.clips.every(c=>c.start>=2&&c.speed===2));assert.deepEqual(got.edit.captions.cues.a,own);
});
test('captions already written with the script’s words are the ones that go on',()=>{
 const own=[{start:1,end:2,text:'UGC is easy'}],got=autoEdit(edit([clip('a',4)]),{a:say([1,'you gc is easy'])},uuid,{a:own})!;
 assert.ok(got.edit.captions.on);assert.deepEqual(got.edit.captions.cues.a,own);
});
test('lines that only sound alike all stay',()=>{
 for(const [a,b] of [['step one is to wash','step two is to wash'],['i love this one','i love that one'],['it costs five dollars','it costs ten dollars']] as const){
  const got=autoEdit(edit([clip('a',12)]),{a:say([0,a],[5,b])},uuid)!;assert.equal(spoken(got.edit),`${a} ${b}`);
 }
});
test('a clip with hardly any talking keeps its whole length, and still gets its captions',()=>{
 const got=autoEdit(edit([clip('a',30),clip('b',8),clip('c',6)]),{a:say([3,'yeah']),b:say([2,'mm']),c:say([1,'and that is how it works'])},uuid)!;
 assert.deepEqual(got.edit.clips.slice(0,2).map(c=>[c.takeId,c.start,c.end]),[['a',0,30],['b',0,8]]);assert.ok(spoken(got.edit).startsWith('yeah'));
});
test('a clip added later gets captions too, and the ones already there stay as they are',()=>{
 const own=[{start:1,end:2,text:'My Fix'}],heard={a:say([1,'this was the first one']),b:say([1,'and this one is new'])},e=edit([clip('a',4),clip('b',4)],{captions:{on:true,y:.74,scale:1,cues:{a:own}}});
 const got=autoEdit(e,heard,uuid)!;assert.ok(got.captioned&&got.changed);assert.deepEqual(got.edit.captions.cues.a,own);assert.equal(got.edit.captions.cues.b![0]!.text,'and this one is new');
 assert.equal(autoEdit(got.edit,heard,uuid)!.captioned,false);
});
