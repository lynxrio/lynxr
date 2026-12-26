import {keptRanges} from './recommendations';
import {speechRanges,type SpeechCue} from './speech';
import {selected,type Project,type Take} from './model';
// The editor's own copy of the cut: clips back to back, with words, sounds and effects laid over them. The takes and the script lines are never changed by it.
export const filters=['warm','cool','pop','fade','mono','noir','film','soft'] as const;
export const effects=['zoom','shake','split','blur','grain','flash'] as const;
export const transitions=['black','white','blur','zoom','slide','spin'] as const;
export const fonts=['classic','bold','serif','type','hand','loud'] as const;
export const entrances=['none','fade','pop','slide'] as const;
export type Font=(typeof fonts)[number];
export const adjustments=['retouch','brightness','contrast','saturation','warmth','sharpen','vignette'] as const;
export type Adjust=Partial<Record<(typeof adjustments)[number],number>>;
export type Clip={id:string;takeId:string;start:number;end:number;speed:number;volume:number;framing:'fill'|'fit';zoom:number;x:number;y:number;rotation:0|90|180|270;flip:boolean;filter:string|null;amount:number;adjust:Adjust;quiet:boolean;transition:{kind:string;seconds:number}|null;
 /** Played backwards: a file of its own, made from what the clip was. */
 reversed?:{file:string;duration:number;start:number;end:number}};
export type Style={font:Font;color:string;box:string|null;outline:boolean;align:'left'|'center'|'right'};
export type Words=Style&{id:string;kind:'text'|'sticker';text:string;start:number;end:number;x:number;y:number;scale:number;rotation:number;opacity:number;in:(typeof entrances)[number]};
/** A video on top of the main ones. */
export type Overlay={id:string;/** Which one on their shelf it was copied from. */shelf?:string;takeId:string;at:number;start:number;end:number;volume:number;x:number;y:number;scale:number;rotation:number;opacity:number};
export type Sound={id:string;shelf?:string;kind:'imported'|'voice';name:string;file:string;duration:number;waveform:number[];at:number;start:number;end:number;volume:number;fadeIn:number;fadeOut:number};
export type Effect={id:string;kind:string;start:number;end:number};
export type Captions=Style&{on:boolean;y:number;scale:number;cues:Record<string,SpeechCue[]>};
export type Edit={version:1;clips:Clip[];words:Words[];sounds:Sound[];effects:Effect[];overlays:Overlay[];captions:Captions;/** Which take of each line is already in the cut, so a line filmed again finds its place. */from:Record<string,string>};
export type Placed={clip:Clip;at:number;length:number};
export const shortest=0.1,longestVideo=600;
const round=(n:number)=>Math.round(n*1000)/1000,clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n));
export const plain:Style={font:'classic',color:'#fffdfb',box:null,outline:true,align:'center'};
export const clipLength=(c:Clip)=>(c.end-c.start)/c.speed;
export function place(edit:Edit):Placed[]{let at=0;return edit.clips.map(clip=>{const length=clipLength(clip),here=at;at+=length;return {clip,at:here,length};});}
export const total=(edit:Edit)=>edit.clips.reduce((n,c)=>n+clipLength(c),0);
/** What is on screen at a time. The very end belongs to the last clip. */
export function clipAt(edit:Edit,time:number){const all=place(edit);return all.find(p=>time<p.at+p.length-0.0005)??all.at(-1)??null;}
export const takeOf=(p:Project,c:Clip)=>p.takes.find(t=>t.id===c.takeId);
export const fileOf=(p:Project,c:Clip)=>c.reversed?.file??takeOf(p,c)?.file??null;
export const sourceLength=(p:Project,c:Clip)=>c.reversed?.duration??takeOf(p,c)?.duration??c.end;
const fresh=(id:string,take:Take,start:number,end:number):Clip=>({id,takeId:take.id,start:round(start),end:round(end),speed:1,volume:1,framing:'fill',zoom:1,x:0,y:0,rotation:0,flip:false,filter:null,amount:1,adjust:take.retouch?{retouch:clamp(take.retouch,0,1)}:{},quiet:false,transition:null});
/** A line's picked take as clips, keeping the cuts already made to it: its trim, what was taken out, and its pauses. */
function clipsFor(p:Project,shotId:string,uuid:()=>string):Clip[]{
 const shot=p.shots.find(s=>s.id===shotId)!,take=selected(p,shot);
 if(!take?.duration)return [];
 const old=shot.renderEdits?.[take.id],speech=shot.speechEdits?.[take.id],end=Math.min(shot.trimEnd??take.duration,take.duration),start=clamp(shot.trimStart,0,Math.max(0,end-shortest));
 let ranges:[number,number][]=[[start,end]];
 try{ranges=keptRanges(start,end,old?.removedRanges??[]).flatMap(([a,b])=>speechRanges(a,b,speech?.cues??[],!!speech?.removePauses) as [number,number][]);}catch{ranges=[[start,end]];}
 return ranges.filter(([a,b])=>b-a>=shortest).map(([a,b])=>({...fresh(uuid(),take,a,b),framing:old?.framing??'fill',zoom:old?.zoom??1,volume:clamp((old?.gain??1)*(p.audioMix?.originalVolume??1),0,2)}));
}
const cuesOf=(p:Project)=>{const all:Record<string,SpeechCue[]>={};for(const t of p.takes)if(t.speech?.cues.length)all[t.id]=t.speech.cues;for(const s of p.shots)for(const [id,e] of Object.entries(s.speechEdits??{}))if(e.cues.length)all[id]=e.cues;return all;};
/** The first cut, from what they filmed and whatever was already set on it. */
export function startEdit(p:Project,uuid:()=>string):Edit{
 const from:Record<string,string>={},clips:Clip[]=[],words:Words[]=[];let at=0;
 for(const s of p.shots){
  const mine=clipsFor(p,s.id,uuid);if(!mine.length)continue;
  from[s.id]=s.selectedTakeId!;clips.push(...mine);
  const length=mine.reduce((n,c)=>n+clipLength(c),0),say=(text:string,y:number)=>words.push({...plain,id:uuid(),kind:'text',text,start:round(at),end:round(at+length),x:0.5,y,scale:1,rotation:0,opacity:1,in:'none'});
  if(s.overlayText?.trim())say(s.overlayText.trim(),0.18);
  if(s.captionEnabled&&s.caption.trim()&&!s.speechEdits?.[s.selectedTakeId!]?.enabled)say(s.caption.trim(),0.76);
  at+=length;
 }
 const track=p.audioMix?.track;
 return {version:1,clips,words,effects:[],overlays:[],from,
  sounds:track?[{id:uuid(),kind:'imported',name:'your sound',file:track.file,duration:track.duration,waveform:track.waveform,at:0,start:track.trimStart,end:track.trimEnd,volume:track.volume,fadeIn:0,fadeOut:0}]:[],
  captions:{...plain,on:p.shots.some(s=>!!s.selectedTakeId&&!!s.speechEdits?.[s.selectedTakeId]?.enabled),y:0.74,scale:1,cues:cuesOf(p)}};
}
/** The saved cut, caught up with anything filmed since: a new line goes in after the one before it, a line filmed again takes the old one's place. Clips they threw out stay out. */
export function openEdit(p:Project,uuid:()=>string):Edit{
 const saved=p.edit;
 if(!saved||saved.version!==1)return startEdit(p,uuid);
 let clips=saved.clips.filter(c=>takeOf(p,c)?.state==='ready');const from={...saved.from},before:string[]=[];
 for(const s of p.shots){
  const take=selected(p,s);
  if(take&&from[s.id]!==take.id){
   const mine=clipsFor(p,s.id,uuid),old=from[s.id],at=old?clips.findIndex(c=>c.takeId===old):-1;
   if(mine.length){
    from[s.id]=take.id;
    if(at>=0)clips=[...clips.slice(0,at),...mine,...clips.slice(at).filter(c=>c.takeId!==old)];
    // Filmed again after its clip was thrown out counts as wanting it back.
    else{const last=clips.findLastIndex(c=>before.includes(c.takeId));clips=before.length?[...clips.slice(0,last<0?clips.length:last+1),...mine,...clips.slice(last<0?clips.length:last+1)]:[...mine,...clips];}
   }
  }
  if(from[s.id])before.push(from[s.id]!);
 }
 return {...saved,clips,from,overlays:(saved.overlays??[]).filter(o=>p.takes.some(t=>t.id===o.takeId&&t.state==='ready')),captions:{...saved.captions,cues:{...cuesOf(p),...saved.captions.cues}}};
}
export const setClip=(e:Edit,id:string,patch:Partial<Clip>):Edit=>({...e,clips:e.clips.map(c=>c.id===id?{...c,...patch,id:c.id}:c)});
/** Cuts the clip under the playhead in two. Null when the playhead is too close to an edge to leave two clips. */
export function splitClip(e:Edit,time:number,uuid:()=>string):{edit:Edit;id:string}|null{
 const on=clipAt(e,time);if(!on)return null;
 const {clip,at}=on,cut=round(clip.start+(time-at)*clip.speed);
 if((cut-clip.start)/clip.speed<shortest||(clip.end-cut)/clip.speed<shortest)return null;
 const id=uuid(),i=e.clips.indexOf(clip);
 return {id,edit:{...e,clips:[...e.clips.slice(0,i),{...clip,end:cut,transition:null},{...clip,id,start:cut},...e.clips.slice(i+1)]}};
}
export const removeClip=(e:Edit,id:string):Edit=>({...e,clips:e.clips.filter(c=>c.id!==id)});
export function copyClip(e:Edit,id:string,uuid:()=>string):Edit{const i=e.clips.findIndex(c=>c.id===id);return i<0?e:{...e,clips:[...e.clips.slice(0,i+1),{...e.clips[i]!,id:uuid()},...e.clips.slice(i+1)]};}
export function moveClip(e:Edit,id:string,to:number):Edit{const c=e.clips.find(x=>x.id===id);if(!c)return e;const rest=e.clips.filter(x=>x.id!==id);rest.splice(clamp(Math.round(to),0,rest.length),0,c);return {...e,clips:rest};}
/** Drags one end of a clip, in seconds as seen on the timeline, never past the recording or into nothing. */
export function trimClip(p:Project,e:Edit,id:string,edge:'start'|'end',by:number):Edit{
 const c=e.clips.find(x=>x.id===id);if(!c)return e;
 const move=by*c.speed,least=shortest*c.speed;
 return setClip(e,id,edge==='start'?{start:round(clamp(c.start+move,0,c.end-least))}:{end:round(clamp(c.end+move,c.start+least,Math.max(c.end,sourceLength(p,c))))});
}
/** Slower or faster, but never so fast that nothing is left of it. */
export const speedClip=(e:Edit,id:string,speed:number):Edit=>{const c=e.clips.find(x=>x.id===id);return c?setClip(e,id,{speed:round(clamp(speed,0.1,Math.min(10,(c.end-c.start)/shortest)))}):e;};
export function reverseClip(e:Edit,id:string,made:{file:string;duration:number}|null):Edit{
 const c=e.clips.find(x=>x.id===id);if(!c)return e;
 if(c.reversed&&!made){const {reversed,...rest}=c;return {...e,clips:e.clips.map(x=>x.id===id?{...rest,start:reversed.start,end:reversed.end}:x)};}
 return made?setClip(e,id,{reversed:{...made,start:c.start,end:c.end},start:0,end:round(made.duration)}):e;
}
/** Another recording in the clip's place, as close to its length as it goes. */
export const replaceClip=(e:Edit,id:string,take:Take):Edit=>{const c=e.clips.find(x=>x.id===id);if(!c||!take.duration)return e;const {reversed:_,...rest}=c;return {...e,clips:e.clips.map(x=>x.id===id?{...rest,takeId:take.id,start:0,end:round(Math.min(take.duration!,Math.max(c.end-c.start,shortest)))}:x)};};
export function addTake(e:Edit,take:Take,shotId:string,after:string|null,uuid:()=>string):Edit{
 if(!take.duration)return e;const i=after?e.clips.findIndex(c=>c.id===after):e.clips.length-1;
 return {...e,from:{...e.from,[shotId]:take.id},clips:[...e.clips.slice(0,i+1),fresh(uuid(),take,0,take.duration),...e.clips.slice(i+1)]};
}
type Layer='words'|'sounds'|'effects'|'overlays';
export const setLayer=<K extends Layer>(e:Edit,kind:K,id:string,patch:Partial<Edit[K][number]>):Edit=>({...e,[kind]:(e[kind] as {id:string}[]).map(x=>x.id===id?{...x,...patch,id}:x)});
export const removeLayer=(e:Edit,kind:Layer,id:string):Edit=>({...e,[kind]:(e[kind] as {id:string}[]).filter(x=>x.id!==id)});
/** When something new goes in at the playhead, and for how long. It never starts so late that there is no time to see it. */
export function span(e:Edit,time:number,want=3):[number,number]{const all=total(e),start=clamp(time,0,Math.max(0,all-Math.min(1,all)));return [round(start),round(Math.min(all,start+want))];}
/** Drags a bar on the timeline: the whole thing, or one end of it. */
export function dragLayer(e:Edit,kind:'words'|'effects',id:string,edge:'start'|'end'|'all',by:number):Edit{
 const x=e[kind].find(v=>v.id===id);if(!x)return e;const all=total(e);
 if(edge==='all'){const length=x.end-x.start,start=clamp(x.start+by,0,Math.max(0,all-length));return setLayer(e,kind,id,{start:round(start),end:round(start+length)});}
 return setLayer(e,kind,id,edge==='start'?{start:round(clamp(x.start+by,0,x.end-0.2))}:{end:round(clamp(x.end+by,x.start+0.2,Math.max(all,x.start+0.2)))});
}
/** Sounds and videos on top: their ends stop where the file does. */
export function dragMedia(p:Project,e:Edit,kind:'sounds'|'overlays',id:string,edge:'start'|'end'|'all',by:number):Edit{
 const s=(e[kind] as (Sound|Overlay)[]).find(v=>v.id===id);if(!s)return e;const longest='duration' in s?s.duration:p.takes.find(t=>t.id===s.takeId)?.duration??s.end;
 if(edge==='all')return setLayer(e,kind,id,{at:round(clamp(s.at+by,0,Math.max(0,total(e)-shortest)))});
 if(edge==='end')return setLayer(e,kind,id,{end:round(clamp(s.end+by,s.start+shortest,longest))});
 const go=clamp(by,Math.max(-s.start,-s.at),s.end-s.start-shortest);return setLayer(e,kind,id,{start:round(s.start+go),at:round(s.at+go)});
}
/** What was said, where it now falls in the cut. */
export type Line={key:string;takeId:string;index:number;start:number;end:number;text:string};
export function captionLines(e:Edit):Line[]{
 return place(e).flatMap(({clip,at})=>clip.reversed?[]:(e.captions.cues[clip.takeId]??[]).flatMap((cue,index)=>{
  const a=Math.max(cue.start,clip.start),b=Math.min(cue.end,clip.end);
  // A sliver of a word left by a cut is noise, not a caption.
  return b-a<0.08||!cue.text.trim()?[]:[{key:clip.id+index,takeId:clip.takeId,index,start:round(at+(a-clip.start)/clip.speed),end:round(at+(b-clip.start)/clip.speed),text:cue.text.trim()}];}));
}
export const setLine=(e:Edit,line:Pick<Line,'takeId'|'index'>,text:string):Edit=>({...e,captions:{...e.captions,cues:{...e.captions.cues,[line.takeId]:(e.captions.cues[line.takeId]??[]).map((c,i)=>i===line.index?{...c,text}:c)}}});
/** How words are drawn, the same on the phone's screen and in the finished video. */
export const drawing=(w:Style&{text:string;kind?:Words['kind']})=>({text:w.text,font:w.font,size:w.kind==='sticker'?220:84,color:w.color,box:w.kind==='sticker'?null:w.box,outline:w.kind!=='sticker'&&w.outline&&!w.box,align:w.align,width:900});
/** Everything the video engine needs, with only what falls inside the cut. */
export function plan(p:Project,e:Edit,withWords=true){
 const all=total(e),inside=<T extends {start:number;end:number}>(xs:T[])=>xs.filter(x=>x.start<all-0.03).map(x=>({...x,end:Math.min(x.end,all)}));
 return {version:1,
  clips:e.clips.flatMap(({takeId:_,reversed:__,...c})=>{const clip=e.clips.find(x=>x.id===c.id)!,file=fileOf(p,clip);return file?[{...c,file}]:[];}),
  sounds:e.sounds.filter(s=>s.at<all-0.03).map(({id,file,at,start,end,volume,fadeIn,fadeOut})=>({id,file,at,start,end:Math.min(end,start+all-at),volume,fadeIn,fadeOut})),
  overlays:e.overlays.flatMap(({takeId,...o})=>{const file=p.takes.find(t=>t.id===takeId&&t.state==='ready')?.file;return file&&o.at<all-0.03?[{...o,x:clamp(o.x,0,1),y:clamp(o.y,0,1),file,end:Math.min(o.end,o.start+all-o.at)}]:[];}),
  effects:inside(e.effects).map(({kind,start,end})=>({kind,start,end})),
  words:!withWords?[]:[
   ...inside(e.words).filter(w=>w.text.trim()).map(w=>({id:w.id,start:w.start,end:w.end,x:clamp(w.x,0,1),y:clamp(w.y,0,1),scale:w.scale,rotation:w.rotation,opacity:w.opacity,in:w.in,draw:drawing(w)})),
   ...(e.captions.on?inside(captionLines(e)).map(l=>({id:l.key,start:l.start,end:l.end,x:0.5,y:e.captions.y,scale:e.captions.scale,rotation:0,opacity:1,in:'none',draw:drawing({...e.captions,text:l.text})})):[]),
  ]};
}
export type Plan=ReturnType<typeof plan>;
/** Undo and redo: whole cuts, newest last. Dragging one thing is one step. */
export type History={past:Edit[];now:Edit;next:Edit[]};
export const begin=(now:Edit):History=>({past:[],now,next:[]});
export const step=(h:History,now:Edit,join=false):History=>now===h.now?h:{past:join?h.past:[...h.past,h.now].slice(-60),now,next:[]};
export const undo=(h:History):History=>h.past.length?{past:h.past.slice(0,-1),now:h.past.at(-1)!,next:[h.now,...h.next]}:h;
export const redo=(h:History):History=>h.next.length?{past:[...h.past,h.now],now:h.next[0]!,next:h.next.slice(1)}:h;
/** 00:04 on the ruler and next to play; longer ones the same way. */
export const clock=(s:number)=>`${String(Math.floor(Math.max(0,s)/60)).padStart(2,'0')}:${String(Math.floor(Math.max(0,s)%60)).padStart(2,'0')}`;
/** Where the ruler puts its numbers, so they never crowd. */
export const ticks=(perSecond:number)=>[0.5,1,2,5,10,15,30,60].find(s=>s*perSecond>=62)??120;
