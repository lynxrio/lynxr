import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {newProject,type Project} from '../src/studio/model';
import {addTake,begin,captionLines,clipAt,copyClip,dragLayer,dragMedia,moveClip,openEdit,place,plain,plan,redo,removeClip,replaceClip,reverseClip,setClip,setLine,span,speedClip,splitClip,startEdit,step,ticks,total,trimClip,undo,type Edit} from '../src/studio/timeline';
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<0.002,`${a} is not ${b}`);
function filmed(...lengths:number[]):Project{
 const p=newProject('o',{id:'s',status:'done',adaptation:{beats:lengths.map((_,i)=>({say:`line ${i}`}))}} as any,'t',randomUUID,'2026-12-24T00:00:00Z');
 p.shots.forEach((s,i)=>{const id='take'+i;s.selectedTakeId=id;p.takes.push({id,shotId:s.id,file:`media/${id}.mov`,duration:lengths[i]!,width:1080,height:1920,hasAudio:true,kind:'camera',state:'ready',createdAt:'',interrupted:false});});
 return p;
}
const made=(...lengths:number[]):[Project,Edit]=>{const p=filmed(...lengths);return [p,startEdit(p,randomUUID)];};
test('the first cut keeps trims, removed parts, words, captions and sound already set',()=>{
 const p=filmed(4,3),[a,b]=p.shots as any;
 a.trimStart=1;a.renderEdits={take0:{removedRanges:[[2,3]],zoom:1.5,framing:'fit',gain:1,captionPosition:'bottom',fadeSeconds:0,noiseGateDB:null}};a.overlayText='hello';
 b.speechEdits={take1:{takeId:'take1',cues:[{start:0.5,end:1,text:'hi'}],enabled:true,removePauses:false}};
 p.audioMix={originalVolume:0.5,track:{kind:'imported',file:'media/x.m4a',duration:9,trimStart:1,trimEnd:8,volume:0.4,waveform:[],usageAcknowledgedAt:''}};
 const before=structuredClone(p),e=startEdit(p,randomUUID);
 assert.deepEqual(e.clips.map(c=>[c.start,c.end,c.zoom,c.framing,c.volume]),[[1,2,1.5,'fit',0.5],[3,4,1.5,'fit',0.5],[0,3,1,'fill',0.5]]);
 assert.deepEqual(e.words.map(w=>[w.text,w.start,w.end]),[['hello',0,2]]);
 assert.equal(e.captions.on,true);assert.deepEqual(captionLines(e).map(l=>[l.start,l.end,l.text]),[[2.5,3,'hi']]);
 assert.equal(e.sounds[0]!.volume,0.4);assert.deepEqual(p,before);
});
test('split, speed and trim keep the timeline back to back and inside the recording',()=>{
 let [p,e]=made(4,2);
 const cut=splitClip(e,1.5,randomUUID)!;e=cut.edit;
 assert.deepEqual(e.clips.map(c=>[c.start,c.end]),[[0,1.5],[1.5,4],[0,2]]);assert.equal(e.clips[1]!.id,cut.id);
 assert.equal(splitClip(e,1.52,randomUUID),null);assert.equal(splitClip(e,0,randomUUID),null);
 e=speedClip(e,cut.id,2);near(total(e),1.5+1.25+2);
 const fast=splitClip(e,2,randomUUID)!.edit;near(fast.clips[1]!.end,2.5);near(total(fast),total(e));
 e=trimClip(p,e,cut.id,'start',0.5);near(e.clips[1]!.start,2.5);
 e=trimClip(p,e,cut.id,'end',99);near(e.clips[1]!.end,4);e=trimClip(p,e,cut.id,'start',99);near(e.clips[1]!.end-e.clips[1]!.start,0.2);
 near(speedClip(made(0.5)[1],made(0.5)[1].clips[0]!.id,10).clips[0]!.speed,1);
 const [,s]=made(0.5);near(speedClip(s,s.clips[0]!.id,10).clips[0]!.speed,5);
 const all=place(e);all.slice(1).forEach((x,i)=>near(x.at,all[i]!.at+all[i]!.length));
 assert.equal(clipAt(e,total(e))!.clip,e.clips.at(-1));assert.equal(clipAt({...e,clips:[]},0),null);
});
test('move, copy, delete, replace and reverse',()=>{
 const [p,e]=made(1,2,3),ids=e.clips.map(c=>c.id);
 assert.deepEqual(moveClip(e,ids[0]!,2).clips.map(c=>c.id),[ids[1],ids[2],ids[0]]);assert.deepEqual(moveClip(e,ids[2]!,-4).clips.map(c=>c.id),[ids[2],ids[0],ids[1]]);
 const copy=copyClip(e,ids[1]!,randomUUID);assert.equal(copy.clips.length,4);assert.notEqual(copy.clips[2]!.id,ids[1]);
 near(total(removeClip(e,ids[2]!)),3);near(replaceClip(e,ids[2]!,p.takes[1]!).clips[2]!.end,2);
 const back=reverseClip(e,ids[2]!,{file:'media/r.mov',duration:3});assert.equal(plan(p,back).clips[2]!.file,'media/r.mov');assert.deepEqual(reverseClip(back,ids[2]!,null).clips[2],e.clips[2]);
});
test('a line filmed later finds its place, one filmed again replaces the old one, and deleted clips stay out',()=>{
 const p=filmed(1,2,3);p.shots[1]!.selectedTakeId=null;
 p.edit=startEdit(p,randomUUID);assert.deepEqual(p.edit.clips.map(c=>c.takeId),['take0','take2']);
 p.shots[1]!.selectedTakeId='take1';assert.deepEqual(openEdit(p,randomUUID).clips.map(c=>c.takeId),['take0','take1','take2']);
 p.edit=openEdit(p,randomUUID);p.edit=splitClip(p.edit,0.5,randomUUID)!.edit;
 p.takes.push({...p.takes[0]!,id:'again',file:'media/again.mov'});p.shots[0]!.selectedTakeId='again';
 p.edit=openEdit(p,randomUUID);assert.deepEqual(p.edit.clips.map(c=>c.takeId),['again','take1','take2']);
 p.edit=removeClip(p.edit,p.edit.clips[1]!.id);assert.deepEqual(openEdit(p,randomUUID).clips.map(c=>c.takeId),['again','take2']);
 p.takes.find(t=>t.id==='take2')!.state='missing';assert.deepEqual(openEdit(p,randomUUID).clips.map(c=>c.takeId),['again']);
});
test('captions follow cuts and speed, and can be corrected',()=>{
 let [,e]=made(6);e={...e,captions:{...e.captions,on:true,cues:{take0:[{start:1,end:2,text:'one'},{start:4,end:5,text:'two'}]}}};
 e=splitClip(e,3,randomUUID)!.edit;e=removeClip(e,e.clips[0]!.id);e=speedClip(e,e.clips[0]!.id,2);
 assert.deepEqual(captionLines(e).map(l=>[l.start,l.end,l.text]),[[0.5,1,'two']]);
 assert.equal(captionLines(setLine(e,captionLines(e)[0]!,'too'))[0]!.text,'too');
});
test('bars drag inside the video, and the plan leaves out what is past the end',()=>{
 let [p,e]=made(5);e={...e,words:[{...plain,id:'w',kind:'text',text:'hey',start:1,end:3,x:0.5,y:0.5,scale:1,rotation:0,opacity:1,in:'none'}],
  sounds:[{id:'s',kind:'imported',name:'',file:'media/s.m4a',duration:20,waveform:[],at:1,start:0,end:20,volume:1,fadeIn:0,fadeOut:0}]};
 assert.deepEqual([dragLayer(e,'words','w','all',9).words[0]!.start,dragLayer(e,'words','w','all',9).words[0]!.end],[3,5]);
 near(dragLayer(e,'words','w','start',9).words[0]!.start,2.8);near(dragMedia(p,e,'sounds','s','start',2).sounds[0]!.at,3);near(dragMedia(p,e,'sounds','s','start',-9).sounds[0]!.at,1);
 near(plan(p,e).sounds[0]!.end,4);assert.equal(plan(p,e).words.length,1);assert.equal(plan(p,e,false).words.length,0);
 const short=trimClip(p,e,e.clips[0]!.id,'end',-4.2);assert.equal(plan(p,short).words.length,0);assert.equal(plan(p,short).sounds.length,0);assert.equal(short.words.length,1);
 assert.deepEqual(span(e,4.9),[4,5]);assert.deepEqual(span(e,1),[1,4]);
});
test('undo and redo walk whole steps, and a drag is one step',()=>{
 const [,e]=made(4),id=e.clips[0]!.id;let h=begin(e);
 h=step(h,setClip(e,id,{volume:0.9}));h=step(h,setClip(e,id,{volume:0.5}),true);assert.equal(h.past.length,1);
 h=undo(h);assert.equal(h.now,e);h=redo(h);assert.equal(h.now.clips[0]!.volume,0.5);assert.equal(undo(begin(e)).now,e);
 assert.equal(step(undo(h),setClip(e,id,{zoom:2})).next.length,0);
});
test('a video added goes after the clip they are on, and the ruler never crowds',()=>{
 const [p,e]=made(1,2),next=addTake(e,{...p.takes[0]!,id:'new',duration:7},'shot9',e.clips[0]!.id,randomUUID);
 assert.deepEqual(next.clips.map(c=>c.takeId),['take0','new','take1']);assert.equal(next.from.shot9,'new');
 for(const px of [8,30,60,120,240])assert.ok(ticks(px)*px>=62);
});
test('a video on top keeps its own timing and leaves with its file',()=>{
 const [p,e]=made(5,8),over={...e,overlays:[{id:'o',takeId:'take1',at:1,start:0,end:8,volume:1,x:0.5,y:0.5,scale:0.5,rotation:0,opacity:1}]};
 near(plan(p,over).overlays[0]!.end,8);near(dragMedia(p,over,'overlays','o','end',9).overlays[0]!.end,8);near(dragMedia(p,over,'overlays','o','all',-9).overlays[0]!.at,0);
 p.edit=over;p.takes[1]!.state='missing';assert.equal(openEdit(p,randomUUID).overlays.length,0);assert.equal(plan(p,over).overlays.length,0);
});
test('a line filmed with the natural filter gets it in the cut, and only that one',()=>{
 const p=filmed(4,3);p.takes[0]!.retouch=0.65;
 const e=startEdit(p,randomUUID),clips=plan(p,e).clips;
 assert.deepEqual(clips.map(c=>c.adjust),[{retouch:0.65},{}]);
 const off=setClip(e,e.clips[0]!.id,{adjust:{...e.clips[0]!.adjust,retouch:0}});
 assert.equal(plan(p,off).clips[0]!.adjust.retouch,0);
});
