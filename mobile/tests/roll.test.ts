import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {newProject,selected,type Project,type RollWord,type Take} from '../src/studio/model';
import {clipTimeline,shotDraft,applyShotDraft} from '../src/studio/editing';
import {validateCues} from '../src/studio/speech';
import {openEdit} from '../src/studio/timeline';
import {covered,cutOff,filmed,isWhole,keepWhole,pendingRoll,pickAttempt,reword,rollLines,sortRoll,splitLines,startRoll,turnedDown} from '../src/studio/roll';

const now='2026-12-22T10:00:00.400Z';
const make=(...say:string[])=>newProject(randomUUID(),{id:'s',status:'done',adaptation:{beats:say.map(s=>({say:s}))}} as any,'Fixture',randomUUID,now);
/** "|" is a one-second pause; everything else is a word of about a third of a second. */
function words(text:string):RollWord[]{
 let t=0.5;return text.split(/\s+/).filter(Boolean).flatMap(w=>{if(w==='|'){t+=1;return [];}const at=t;t+=0.32;return [{text:w,start:at,end:at+0.28}];});
}
/** What native does when a recording finishes: add the take and select it on its shot. */
function record(p:Project,said:string,extra:Partial<Take>={}):[Project,Take,RollWord[]]{
 const heard=words(said),id=randomUUID(),duration=(heard.at(-1)?.end??1)+0.6;
 const take:Take={id,shotId:p.roll!.shotIds[0]!,file:`media/${id}.mov`,duration,width:1080,height:1920,hasAudio:true,kind:'camera',state:'ready',createdAt:'2026-12-22T10:00:00Z',interrupted:false,...extra};
 return [{...p,takes:[...p.takes,take],shots:p.shots.map(s=>s.id===take.shotId&&!take.interrupted?{...s,selectedTakeId:id,trimEnd:duration}:s)},take,heard];
}
function film(p:Project,said:string,only?:string){
 const [recorded,take,heard]=record(startRoll(p,randomUUID,now,only),said);
 assert.equal(pendingRoll(recorded)?.id,take.id);
 const before=structuredClone(recorded),next=sortRoll(recorded,take,heard,randomUUID);
 assert.deepEqual(recorded,before,'input is never changed');
 valid(next,take);return next;
}
/** The rules native save and export enforce. */
function valid(p:Project,raw:Take){
 assert.equal(pendingRoll(p),null);
 assert.equal(new Set(p.takes.map(t=>t.id)).size,p.takes.length);
 for(const t of p.takes){assert.ok(p.shots.some(s=>s.id===t.shotId));if(t.attempt)validateCues(t.speech!.cues,t.duration!);}
 for(const s of p.shots){
  assert.notEqual(s.selectedTakeId,raw.id);if(!s.selectedTakeId)continue;
  const t=selected(p,s)!;assert.ok(t);assert.ok(s.trimStart>=0&&s.trimEnd!-s.trimStart>=0.1&&s.trimEnd!<=t.duration!+0.001);
  const e=s.speechEdits?.[t.id];if(e){assert.equal(e.takeId,t.id);assert.ok(e.cues.length);}
  assert.deepEqual(applyShotDraft(p,s,shotDraft(p,s)),p,'opening the editor changes nothing');
 }
}
const summary=(p:Project)=>rollLines(p).map(l=>[l.attempts.length,l.picked?.attempt?.text??null]);
const three=['I used to hate filming.','My phone kept falling off the shelf.','Now it only takes me ten minutes.'];

test('sentences become lines; fragments, abbreviations and decimals stay together',()=>{
 assert.deepEqual(splitLines('Stop scrolling right now. Wait. This is for you!'),['Stop scrolling right now.','Wait. This is for you!']);
 assert.deepEqual(splitLines('Dr. Smith saved me 3.5 hours. It was great. Really.'),['Dr. Smith saved me 3.5 hours.','It was great. Really.']);
});

test('starting a roll splits only untaken shots, keeps the script and names every speaking line',()=>{
 const p=make(three.join(' '),'');const before=structuredClone(p),next=startRoll(p,randomUUID,now);
 assert.deepEqual(p,before);assert.deepEqual(next.script,p.script);
 assert.deepEqual(next.shots.map(s=>s.spoken),[...three,'']);
 assert.equal(next.shots[0]!.id,p.shots[0]!.id);assert.deepEqual(next.shots[2]!.sourceRefs,p.shots[0]!.sourceRefs);
 assert.deepEqual(next.roll!.shotIds,next.shots.slice(0,3).map(s=>s.id));
 assert.deepEqual(startRoll(next,randomUUID,now).shots,next.shots,'starting twice does not split again');
 assert.throws(()=>startRoll(make(''),randomUUID,now));
});

test('a clean run picks every line with tight trims and captions in the script’s words',()=>{
 const p=film(make(...three),three.join(' | '));
 assert.deepEqual(rollLines(p).map(l=>[l.number,l.attempts.length,l.needsOneMore]),[[1,1,false],[2,1,false],[3,1,false]]);
 const s=p.shots[1]!,cues=s.speechEdits![s.selectedTakeId!]!.cues;
 assert.equal(cues.map(c=>c.text).join(' '),three[1]);
 assert.ok(Math.abs(s.trimStart-(cues[0]!.start-0.12))<0.002);assert.ok(Math.abs(s.trimEnd!-(cues.at(-1)!.end+0.2))<0.002);
 assert.ok(clipTimeline(p).total!>0);assert.equal(p.roll!.state,'sorted');
});

test('a repeated line keeps both and prefers the later when they are equally good',()=>{
 const p=film(make(...three),`${three[0]} | ${three[0]} | ${three[1]} | ${three[2]}`);
 const [l]=rollLines(p);assert.equal(l!.attempts.length,2);
 assert.ok(l!.picked!.attempt!.start>l!.attempts[1]!.attempt!.start);
});

test('fumbled then clean, with or without a pause, picks the clean one',()=>{
 for(const gap of ['|','']){
  const p=film(make(...three),`${three[0]} | my phone kept ${gap} my phone kept falling off the shelf | ${three[2]}`);
  const l=rollLines(p)[1]!;
  assert.equal(l.attempts.length,2);assert.equal(l.picked!.attempt!.text,'my phone kept falling off the shelf');
  assert.equal(l.attempts[1]!.attempt!.complete,false);
 }
});

test('a cut-off line is kept but never picked, and asks for one more',()=>{
 const p=film(make(...three),`${three[0]} | my phone kept falling | ${three[2]}`),l=rollLines(p)[1]!;
 assert.equal(l.attempts.length,1);assert.equal(l.picked,null);assert.equal(l.needsOneMore,true);
 const swapped=pickAttempt(p,l.shot.id,l.attempts[0]!.id);
 assert.equal(rollLines(swapped)[1]!.needsOneMore,false,'they can still choose it');
});

test('a skipped line has nothing and asks for one more',()=>{
 const p=film(make(...three),`${three[0]} | ${three[2]}`);
 assert.deepEqual(rollLines(p).map(l=>[l.attempts.length,l.needsOneMore]),[[1,false],[0,true],[1,false]]);
});

test('talking between lines stays out of the clips',()=>{
 const p=film(make(...three),`${three[0]} | wait is this thing on okay let me try that | ${three[1]} | ugh so hot in here | ${three[2]}`);
 assert.deepEqual(summary(p),three.map(t=>[1,t]));
});

test('fillers do not fail a line, lose to a cleaner one, and are left out of captions',()=>{
 const p=film(make(...three),`I used to um hate filming | I used to hate filming | my phone uh kept falling um off the shelf | ${three[2]}`);
 const l=rollLines(p);assert.equal(l[0]!.picked!.attempt!.text,'I used to hate filming');
 assert.ok(l[1]!.picked);assert.equal(l[1]!.picked!.speech!.cues.map(c=>c.text).join(' '),three[1]);
});

test('two similar lines stay apart, even when the first is repeated',()=>{
 const a='I love this coffee.',b='I love this app.';
 const p=film(make(a,b),`${a} | ${a} | ${b}`);
 assert.deepEqual(rollLines(p).map(l=>l.attempts.map(t=>t.attempt!.text)),[[a,a],[b]]);
});

test('captions never strand the last word of a line on its own',()=>{
 const say='Now the script sits right under the camera and I just read it.';
 const p=film(make(say),say),cues=rollLines(p)[0]!.picked!.speech!.cues;
 assert.equal(cues.map(c=>c.text).join(' '),say);
 assert.ok(cues.every(c=>c.text.split(' ').length>1),cues.map(c=>c.text).join(' | '));
});
test('misheard words still count and captions use the script',()=>{
 const p=film(make(...three),`I used to eight filming | my fone kept falling off the shelves | now it only takes me 10 minutes`);
 for(const l of rollLines(p)){assert.ok(l.picked,l.shot.spoken!);assert.equal(l.picked!.speech!.cues.map(c=>c.text).join(' '),l.shot.spoken);}
});

test('going back mid-line is not a clean take',()=>{
 const p=film(make('This is the only camera app that keeps up with me.'),'This is the only camera app that keeps camera app that keeps up with me');
 assert.equal(rollLines(p)[0]!.needsOneMore,true);
});

test('silence picks nothing and leaves the recording in the project',()=>{
 const p=film(make(...three),'');
 assert.ok(rollLines(p).every(l=>l.needsOneMore&&!l.attempts.length));assert.equal(p.takes.length,1);
});

test('refilming one line leaves the others, and a bad retry keeps the old pick',()=>{
 const p=film(make(...three),`${three[0]} | my phone kept | ${three[2]}`),line=rollLines(p)[1]!.shot;
 const fixed=film(p,`my phone | ${three[1]}`,line.id);
 assert.deepEqual(fixed.shots.filter(s=>s.id!==line.id),p.shots.filter(s=>s.id!==line.id));
 const picked=rollLines(fixed)[1]!.picked!;assert.equal(picked.attempt!.text,three[1]);
 const worse=film(fixed,'my phone kept falling',line.id);
 assert.equal(rollLines(worse)[1]!.picked!.id,picked.id);assert.equal(worse.shots[1]!.trimStart,picked.attempt!.start);
});

test('swapping changes trims and captions together, and edited captions survive',()=>{
 const p=film(make(...three),`${three[0]} | ${three[0]} | ${three[1]} | ${three[2]}`),l=rollLines(p)[0]!,other=l.attempts[1]!;
 const q=pickAttempt(p,l.shot.id,other.id),s=q.shots[0]!;
 assert.deepEqual([s.selectedTakeId,s.trimStart,s.trimEnd],[other.id,other.attempt!.start,other.attempt!.end]);
 s.speechEdits![other.id]={...s.speechEdits![other.id]!,enabled:false};
 const back=pickAttempt(pickAttempt(q,s.id,l.picked!.id),s.id,other.id);
 assert.equal(back.shots[0]!.speechEdits![other.id]!.enabled,false);
 assert.throws(()=>pickAttempt(p,p.shots[1]!.id,other.id));
});

test('an interrupted roll is found on reopen; an abandoned one is archived by the next',()=>{
 const [p,take]=record(startRoll(make(...three),randomUUID,now),three[0]!,{interrupted:true});
 assert.equal(pendingRoll(p)?.id,take.id);assert.equal(rollLines(p)[0]!.attempts.length,0);assert.equal(rollLines(p)[0]!.needsOneMore,true);
 const next=startRoll(p,randomUUID,now);
 assert.equal(next.takes[0]!.state,'archived');assert.equal(pendingRoll(next),null);
});

test('a messy five-line roll comes out right',()=>{
 const five=['Stop filming the same line twenty times.','This app follows your voice while you talk.','Mess up and you just say it again.','It keeps the best take of every line.','Try it on your next video.'];
 const p=film(make(five.join(' ')),[
  'okay um ready','stop filming the same','stop filming the same line twenty times','this app follows your uh your voice',
  'sorry','this app follows your voice while you talk','mess up and you just say it again','mess up and you just um say it again',
  'it keeps the best take of','wait no','it keeps the best take','it keeps the best take of every line','that was good','try it on your next'].join(' | '));
 const l=rollLines(p);assert.equal(l.length,5);
 assert.deepEqual(l.map(x=>x.picked?.attempt?.text??null),['stop filming the same line twenty times','this app follows your voice while you talk','mess up and you just say it again','it keeps the best take of every line',null]);
 assert.deepEqual(l.map(x=>x.attempts.length),[2,2,2,3,1]);
 assert.deepEqual(l.filter(x=>x.needsOneMore).map(x=>x.number),[5]);
});

test('changing the words on the camera keeps the lines that were left alone',()=>{
 const p=startRoll(make('First line goes here.','Second line goes here.','Third line goes here.'),randomUUID,now),say=(q:Project)=>q.roll!.shotIds.map(id=>q.shots.find(s=>s.id===id)!.spoken),ids=p.roll!.shotIds;
 const before=structuredClone(p),one=reword(p,'First line goes here.\nSecond line is new.\nThird line goes here.',randomUUID);
 assert.deepEqual(p,before,'input is never changed');assert.deepEqual(one.roll!.shotIds,ids);assert.deepEqual(say(one),['First line goes here.','Second line is new.','Third line goes here.']);assert.deepEqual(one.script,p.script);
 // Two sentences in one line are two lines, in their place.
 const more=reword(p,'First line goes here.\nSecond line goes here. And one more sentence.\nThird line goes here.',randomUUID);
 assert.deepEqual(say(more),['First line goes here.','Second line goes here.','And one more sentence.','Third line goes here.']);
 assert.deepEqual([more.roll!.shotIds[0],more.roll!.shotIds[1],more.roll!.shotIds[3]],ids);assert.deepEqual(more.shots.map(s=>s.id),more.roll!.shotIds);assert.equal(new Set(more.shots.map(s=>s.id)).size,4);
 const less=reword(p,'Third line goes here.',randomUUID);assert.deepEqual(less.roll!.shotIds,[ids[2]]);assert.deepEqual(less.shots.map(s=>s.id),[ids[2]]);
 const front=reword(p,'A brand new opening line.\n'+say(p).join('\n'),randomUUID);assert.deepEqual(front.roll!.shotIds.slice(1),ids);assert.equal(front.shots[0]!.spoken,'A brand new opening line.');
 assert.throws(()=>reword(p,'  \n ',randomUUID),/words/);assert.throws(()=>reword({...p,recording:{} as never},'Hello there friend.',randomUUID),/recording/);
});
test('a filmed line taken out of the words keeps its footage, and a retake of one line stays about that line',()=>{
 const filmed=film(make('First line goes here.','Second line goes here.'),'first line goes here | second line goes here'),again=startRoll(filmed,randomUUID,now);
 const gone=reword(again,'Second line goes here.',randomUUID);
 assert.deepEqual(gone.takes,again.takes);for(const t of gone.takes)assert.ok(gone.shots.some(s=>s.id===t.shotId));assert.equal(gone.roll!.shotIds.length,1);
 const only=startRoll(filmed,randomUUID,now,filmed.shots[1]!.id),said=reword(only,'Second line but better.',randomUUID);
 assert.deepEqual(said.roll!.shotIds,only.roll!.shotIds);assert.equal(said.shots.length,only.shots.length);assert.equal(said.shots[0]!.spoken,only.shots[0]!.spoken);
});

const stop=(p:Project,said:string,only?:string)=>{const [recorded,take,heard]=record(startRoll(p,randomUUID,now,only),said);return {take,next:filmed(recorded,take,heard,randomUUID)};};
test('a finished recording always has something to edit, whatever was said in it',()=>{
 const one='User made videos are any text, photo or review created by everyday people rather than by a brand itself.';
 for(const [script,said] of [[[one],'user made videos are any text photo or review maybe make it move like a teeny bit faster created by everyday people rather than by a brand itself'],[three,`${three[0]} | my phone kept | ${three[2]}`],[three,'something else entirely'],[three,'']] as const){
  const {take,next}=stop(make(...script),said),first=next.shots[0]!;
  assert.deepEqual([first.selectedTakeId,first.trimStart,first.trimEnd],[take.id,0,take.duration]);
  assert.ok(isWhole(next)&&next.shots.every(s=>covered(next,s)));assert.equal(pendingRoll(next),null);assert.ok(next.shots.slice(1).every(s=>!s.selectedTakeId));
  let n=0;const cut=openEdit(next,()=>`c${++n}`);assert.deepEqual(cut.clips.map(c=>[c.takeId,c.start,c.end]),[[take.id,0,Math.round(take.duration!*1000)/1000]]);
 }
});
test('when every line came out whole the best tries are what gets edited',()=>{
 const {next}=stop(make(...three),`${three[0]} | ${three.join(' | ')}`);
 assert.ok(!isWhole(next)&&next.shots.every(s=>selected(next,s)?.attempt?.complete));
});
test('filming one line again uses what was just filmed, even said differently',()=>{
 const start=film(make(...three),`${three[0]} | my phone kept | ${three[2]}`),line=rollLines(start)[1]!.shot,{take,next}=stop(start,'totally other words',line.id);
 assert.equal(next.shots[1]!.selectedTakeId,take.id);assert.deepEqual([next.shots[0],next.shots[2]],[start.shots[0],start.shots[2]]);
});
test('a recording that was turned down before is brought back',()=>{
 const p=film(make('This is the only camera app that keeps up with me.'),'This is the only camera app that keeps camera app that keeps up with me');
 assert.ok(turnedDown(p));const back=keepWhole(p);assert.ok(isWhole(back)&&!turnedDown(back));assert.ok(!turnedDown(film(make(...three),three.join(' | '))));
});
test('backing out of filming it again never makes filmed lines go missing',()=>{
 const {next}=stop(make(...three),'something else entirely'),again=startRoll(next,randomUUID,now);
 assert.ok(isWhole(again)&&again.shots.every(s=>covered(again,s)));
});
test('a take that got cut off is used when there is nothing else, and never over a chosen one',()=>{
 const p=make('Say this.'),shot=p.shots[0]!,take={...stop(p,'say this').take,shotId:shot.id,interrupted:true},cut={...p,takes:[take]} as Project;
 assert.deepEqual([cutOff(cut).shots[0]!.selectedTakeId,cutOff(cut).shots[0]!.trimEnd],[take.id,take.duration]);
 const chosen={...cut,takes:[{...take,id:'kept',interrupted:false},take],shots:[{...shot,selectedTakeId:'kept'}]} as Project;assert.equal(cutOff(chosen),chosen);
});
