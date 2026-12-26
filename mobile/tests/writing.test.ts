import test from 'node:test';
import assert from 'node:assert/strict';
import {bite,eat,follow,hop,kick,paper,print,rowsOf,says,sizes,tallest,tighter,track,video} from '../src/writing';
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<0.02,`${a} is not ${b}`);
test('it only prints a script they watched being written',()=>{
 assert.equal(follow('new','done',false,4),'over');
 assert.equal(follow('new','queued',false,0),'on');assert.equal(follow('on','running',false,0),'on');
 assert.equal(follow('on','done',false,4),'out');assert.equal(follow('out','done',false,4),'out');
 assert.equal(follow('on','done',true,4),'over');assert.equal(follow('on','done',false,0),'over');
 assert.equal(follow('over','done',false,4),'over');
});
test('an error stops it, trying again starts it again, and a page with no script yet waits',()=>{
 assert.equal(follow('on','error',false,0),'over');assert.equal(follow('over','queued',false,0),'on');
 assert.equal(follow('new',undefined,false,0),'new');assert.equal(follow('on',undefined,false,0),'on');
});
test('the paper has the first four parts, without the notes to film by',()=>{
 const s=(title:string,...lines:string[])=>({title,lines});
 assert.deepEqual(rowsOf([s('Hook','one'),s('Beat 1 · 0-3s','Do: two','x'),s('Beat 2','three'),s('Call to action','four'),s('Caption','five')]),
  [{label:'hook',line:'one'},{label:'beat 1',line:'two'},{label:'beat 2',line:'three'},{label:'cta',line:'four'}]);
 assert.deepEqual(rowsOf([s('What they say','a','b','c','d','e'),s('What’s on screen','f')]),
  [{label:'they say',line:'a'},{label:null,line:'b'},{label:null,line:'c'},{label:'on screen',line:'f'}]);
 assert.deepEqual(rowsOf([s('Hook','only')]),[{label:'hook',line:'only'}]);assert.deepEqual(rowsOf([s('Hook',' ')]),[]);
});
test('a block of words is printed as whole sentences, word for word',()=>{
 const block='I spent a whole day filming this one thing. Then I found out you can just read it! It took me ten minutes, start to finish, and nobody could tell.';
 const got=rowsOf([{title:'What they say',lines:[block]}]);
 assert.equal(got.length,3);assert.equal(got.map(r=>r.line).join(' '),block);
 const none='a '.repeat(80).trim();assert.deepEqual(rowsOf([{title:'Hook',lines:[none]}]),[{label:'hook',line:none}]);
 const price=('It was $7.50 a cup and I bought one '.repeat(4)).trim()+'.';assert.equal(rowsOf([{title:'Hook',lines:[price]}])[0]!.line,price);
});
test('words that do not fit get smaller, then fewer, and it always stops',()=>{
 assert.equal(tighter({size:0,rows:4},tallest),null);
 let fit:{size:number;rows:number}|null={size:0,rows:4},last=fit,steps=0;while(fit){last=fit;fit=tighter(fit,tallest+1);steps++;}
 assert.deepEqual(last,{size:sizes.length-1,rows:1});assert.equal(steps,sizes.length+3);
});
test('a paper of any height starts hidden in him and stops in the same place above him',()=>{for(const tall of [150,276,tallest]){near(paper(0,tall).y,404);near(paper(print.ends,tall).y+tall,282);}});
test('the video is there, then eaten',()=>{
 assert.equal(video(0).seen,0);near(video(1).y,116);near(video(1).wide,1);
 near(video(eat.bite-1e-5).y,376);near(video(eat.bite-1e-5).wide,0.2);assert.equal(video(eat.bite).seen,0);
});
test('he starts and ends the bite as himself, with a clip or without',()=>{for(const clip of [true,false]){near(bite(1,clip).wide,1);near(bite(eat.full,clip).wide,1);near(bite(eat.full,clip).tall,1);}});
test('the paper only ever comes up, a bit with each kick, and all of it is out before he is done',()=>{
 let before=paper(0).y;for(let q=0;q<=print.ends;q+=0.02){const y=paper(q).y;assert.ok(y<=before+1e-9);before=y;}
 near(before,6);near(paper(print.ready-0.01).y,122);near(paper(print.ready).slot,1);near(paper(print.ends).slot,0);
 let kicks=0;for(let q=0.005;q<print.ends;q+=0.01)if(kick(q)>kick(q-0.01)+0.3)kicks++;assert.equal(kicks,print.kicks);
 near(hop(print.ready),0);near(hop(print.ends),0);assert.ok(print.ready+0.6<=print.turns&&print.turns<print.ends-2);
});
test('tracks run from the first moment to the last, always forward',()=>{const {inputRange,outputRange}=track(t=>t*2,5.8);assert.equal(inputRange[0],0);assert.equal(inputRange.at(-1),5.8);assert.equal(outputRange.at(-1),11.6);inputRange.reduce((a,b)=>{assert.ok(b>a);return b;});});
test('what it says never goes back',()=>{assert.deepEqual([...says].sort((a,b)=>a.at-b.at),[...says]);});
