import test from 'node:test';
import assert from 'node:assert/strict';
import {beats,cutOf,cuts,flow,lengthAfter,said} from '../src/onboarding/how';
const widths=said.map(w=>w.length*20);
test('what is left after every cut is the clean sentence',()=>{
 assert.equal(said.filter((_,i)=>cutOf(i)<0).join(' '),'my cat edits all of my videos');
 assert.equal(said[cuts[0][0]],'um');assert.equal(cutOf(0),-1);
});
test('the video gets shorter with each cut',()=>{assert.deepEqual([0,1,2,3,4].map(lengthAfter),[19,18,15,14,12]);});
test('words that stay never overlap, never run past the edge, and only ever move up',()=>{
 let before=flow(widths,0,346,11);
 for(let done=0;done<=cuts.length;done++){
  const now=flow(widths,done,346,11),stay=said.map((_,i)=>i).filter(i=>cutOf(i)<0||cutOf(i)>=done);
  stay.forEach((i,n)=>{const a=now[i]!,b=now[stay[n+1]!];assert.ok(a.x+widths[i]!<=346);if(b)assert.ok(b.line>a.line||b.line===a.line&&b.x>=a.x+widths[i]!);assert.ok(a.line<=before[i]!.line);});
  before=now;
 }
});
test('he makes every cut before the video opens up',()=>{assert.equal(beats.cuts.length,cuts.length-1);assert.ok(beats.cuts.at(-1)!<beats.open&&beats.open<beats.captions[0]&&beats.captions[1]<beats.done);});
