import {randomUUID} from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import {File,Paths} from 'expo-file-system';
import {useCallback,useEffect,useMemo,useRef,useState,type MutableRefObject,type ReactNode} from 'react';
import {AccessibilityInfo,ActivityIndicator,AppState,ScrollView,useWindowDimensions,View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {PublishSheet} from '../PublishSheet';
import {analytics} from '../analytics';
import {haptic} from '../haptics';
import {adapt} from '../adapt';
import {Clock,useFront} from '../redesign/front';
import {room,useHold,useKeyboard,useNoBar,useOwnSwipe} from '../redesign/stay';
import {importPickedAudio,importPickedVideo} from '../studio/import';
import {addRecordingSlot,type Project,type RollWord,type Shot} from '../studio/model';
import {Recorder} from '../studio/Recorder';
import {speaks} from '../studio/roll';
import {studioService} from '../studio/service';
import {autoEdit,group} from '../studio/auto-edit';
import {useShelf} from '../studio/shelf';
import {shelfSounds,shelfTakes} from '../studio/shelf-project';
import type {SpeechCue} from '../studio/speech';
import {addTake,begin,clipAt,clock,copyClip,fileOf,openEdit,place,plain,plan as planOf,redo,removeClip,removeLayer,replaceClip,reverseClip,setClip,setLayer,sourceLength,span,splitClip,step,total,undo,type Edit,type History,type Words} from '../studio/timeline';
import {Button,ErrorText,Icon,Press,Text} from '../ui';
import {Panel,Playhead,Round,Tool,black,dim,ground,ink,pink,sheet,tile,useAt,useLater} from './kit';
import {Adding,Adjusting,Captions,Crop,Effects,Fades,Filters,ForAll,Level,OnTop,Sounds,Speed,Stickers,Transitions,Voice,Words as Typing} from './Panels';
import {Stage,type StageHandle} from './Stage';
import {Track,type Pick,type Strip,type TrackHandle} from './Track';
type Open='speed'|'volume'|'opacity'|'crop'|'filters'|'adjust'|'transition'|'effects'|'stickers'|'words'|'sound'|'voice'|'captions'|'fades'|'ontop'|'add';
const titles:Record<Open,string>={speed:'Speed',volume:'Volume',opacity:'Opacity',crop:'Crop',filters:'Filters',adjust:'Adjust',transition:'Transition',effects:'Effects',stickers:'Stickers',words:'Text',sound:'Sound',voice:'Your voice',captions:'Captions',fades:'Fade',ontop:'Overlay',add:'Add a video'};
const controls=46,tools=70;
const said=(e:unknown,or:string)=>e instanceof Error&&e.message?e.message:or;
const Clocks=({head,all}:{head:Playhead;all:number})=>{const now=useAt(head,t=>clock(t));return <Text accessibilityLabel={`${now} of ${clock(all)}`} maxFontSizeMultiplier={1.2} style={{fontSize:13,fontWeight:'600',fontVariant:['tabular-nums'],color:ink}}>{now}<Text style={{color:dim,fontWeight:'500'}}>/{clock(all)}</Text></Text>;};
/** Laid out like the editors people already know: the video, the timeline with the playhead in the middle, and the tools for whatever is picked. */
export function VideoEditor({owner,first,auto:arrived,away,leaving,changed}:{owner:string;first:Project;/** Just filmed, or never edited yet: the first cut is made for them. */auto?:boolean;away:()=>void;/** Saves what is left to save, before they go. */leaving:MutableRefObject<(()=>Promise<void>)|null>;changed:(p:Project)=>void}){
 const api=useMemo(()=>studioService(owner),[owner]),{width:screen,height:tall}=useWindowDimensions(),inset=useSafeAreaInsets(),keyboard=useKeyboard(),front=useFront(),shelf=useShelf(owner);
 const [project,setProject]=useState(first),pRef=useRef(first),[h,setH]=useState<History>(()=>begin(openEdit(first,randomUUID))),hRef=useRef(h),saved=useRef(h.now);
 const edit=h.now,all=total(edit),head=useRef<Playhead>(null as never);head.current??=new Playhead();
 const [pick,setPick]=useState<Pick>(null),[open,setOpen]=useState<Open|null>(null),[playing,setPlaying]=useState(false),[full,setFull]=useState(false),[held,setHeld]=useState(false),[dragging,setDragging]=useState(false);
 const [busy,setBusy]=useState<null|'add'|'auto'|'reverse'|'captions'|'sound'|'voice'|'make'>(null),[error,setError]=useState<string|null>(null),[problem,setProblem]=useState<string|null>(null),[did,setDid]=useState<string|null>(null),[typing,setTyping]=useState(false),[agreed,setAgreed]=useState(false),[publishing,setPublishing]=useState<string|null>(null),[talking,setTalking]=useState<number|null>(null),[seconds,setSeconds]=useState(0);
 const [strips,setStrips]=useState<Record<string,Strip>>({}),[frames,setFrames]=useState<{file:string;all:Record<string,string>}|null>(null);
 const stage=useRef<StageHandle>(null),track=useRef<TrackHandle>(null),alive=useRef(true),lock=useRef(false),stopped=useRef(false),onChanged=useRef(changed);onChanged.current=changed;
 // Everything that writes waits its turn, so each one starts from the version the last one left.
 const line=useRef<Promise<unknown>>(Promise.resolve());
 const write=useCallback(<T,>(run:()=>Promise<T>)=>{const next=line.current.catch(()=>{}).then(run);line.current=next;return next;},[]);
 const keep=useCallback((p:Project)=>{pRef.current=p;if(alive.current){setProject(p);onChanged.current(p);}return p;},[]);
 const save=useCallback(()=>write(async()=>{
  const now=hRef.current.now;if(now===saved.current)return;
  const put=(p:Project)=>api.save({...p,edit:now,workflow:{version:1,stage:'edit',updatedAt:new Date().toISOString()}});
  let p:Project;try{p=await put(pRef.current);}catch{p=await put(await api.load(first.id));}
  saved.current=now;keep(p);
 }),[api,write,keep,first.id]);
 // Leaving the app stops the listening, so it picks up again once they are back.
 const went=useRef(false),resume=useRef(()=>{});
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{if(edit===saved.current)return;if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>void save().catch(e=>{if(alive.current)setError(said(e,'Your last change didn’t save. Your video is safe.'));}),600);},[edit,save]);
 useEffect(()=>{alive.current=true;leaving.current=save;const sub=AppState.addEventListener('change',s=>{if(s==='background')went.current=true;if(s==='active')resume.current();else{setPlaying(false);void save().catch(()=>{});}});
  return()=>{alive.current=false;leaving.current=null;sub.remove();if(timer.current)clearTimeout(timer.current);void save().catch(()=>{});api.cancelVoice();};},[save,api,leaving]);
 useEffect(()=>{if(!front)setPlaying(false);},[front]);
 // One drag, one stay in a panel, one undo.
 const key=useRef<string|null>(null);
 const change=useCallback((next:Edit,k?:string)=>{setDid(null);const was=hRef.current,now=step(was,next,!!k&&k===key.current);key.current=k??null;hRef.current=now;setH(now);if(k)setDragging(true);const end=total(next);if(head.current.time>end){head.current.set(end);}},[]);
 const rest=useCallback(()=>{key.current=null;setDragging(false);},[]);
 // Undoing never forgets which recordings were already put in, or they would come back on their own the next time this opens.
 const travel=(back:History)=>{const to={...back,now:{...back.now,from:{...hRef.current.now.from,...back.now.from}}};haptic('tick');setDid(null);key.current=null;setDragging(false);hRef.current=to;setH(to);const e=to.now;setPick(p=>p&&(p.kind==='captions'?e.captions.on:p.kind==='clip'?e.clips.some(c=>c.id===p.id):e[p.kind].some((x:{id:string})=>x.id===p.id))?p:null);setOpen(null);seek(Math.min(head.current.time,total(e)));};
 const quiet=talking!==null,planText=useMemo(()=>JSON.stringify(planOf(project,quiet?{...edit,clips:edit.clips.map(c=>({...c,volume:0})),sounds:[]}:edit,false)),[project,edit,quiet]),shown=useLater(planText,140,!dragging);
 const seek=(t:number,exact=true)=>{const to=Math.min(Math.max(0,t),total(hRef.current.now));head.current.set(to);track.current?.go(to);stage.current?.seek(to,exact);};
 const show=(t:number)=>stage.current?.seek(t,false);
 // While it plays the timeline glides between what the player reports.
 const beat=useRef({time:0,at:0});
 const onTime=(t:number)=>{beat.current={time:t,at:performance.now()};};
 useEffect(()=>{
  if(!playing)return;beat.current={time:head.current.time,at:0};let id=0;
  const go=()=>{const {time,at}=beat.current;if(at){const t=Math.min(total(hRef.current.now),time+Math.min(0.12,(performance.now()-at)/1000));if(t>=head.current.time||head.current.time-t>0.25){head.current.set(t);track.current?.go(t);}}id=requestAnimationFrame(go);};
  id=requestAnimationFrame(go);return()=>cancelAnimationFrame(id);
 },[playing]);
 const play=()=>{if(!edit.clips.length)return;haptic('tick');if(!playing&&head.current.time>=all-0.05)seek(0);if(playing){setPlaying(false);seek(head.current.time);}else setPlaying(true);};
 // Pictures for the strip, once for each recording.
 const files=[...new Set(edit.clips.flatMap(c=>fileOf(project,c)??[]))].join('|'),asked=useRef(new Set<string>());
 useEffect(()=>{for(const c of hRef.current.now.clips){const f=fileOf(pRef.current,c);if(!f||asked.current.has(f))continue;asked.current.add(f);const length=sourceLength(pRef.current,c);
  void api.filmstrip(first.id,f,Math.max(0.5,Math.ceil(length/110*2)/2),120).then(s=>{if(alive.current)setStrips(all_=>({...all_,[f]:s}));}).catch(()=>{asked.current.delete(f);});}},[files,api,first.id]);
 const clip=pick?.kind==='clip'?edit.clips.find(c=>c.id===pick.id):undefined,word=pick?.kind==='words'?edit.words.find(w=>w.id===pick.id):undefined,sound=pick?.kind==='sounds'?edit.sounds.find(s=>s.id===pick.id):undefined,over=pick?.kind==='overlays'?edit.overlays.find(o=>o.id===pick.id):undefined,effect=pick?.kind==='effects'?edit.effects.find(x=>x.id===pick.id):undefined;
 useEffect(()=>{
  if(open!=='filters'||!clip)return;const f=fileOf(project,clip);if(!f||frames?.file===f)return;let here=true;
  const spot=place(edit).find(p=>p.clip.id===clip.id)!,t=clip.start+Math.min(spot.length*0.9,Math.max(0,head.current.time-spot.at))*clip.speed;
  void api.filterFrames(first.id,f,t).then(all_=>{if(here)setFrames({file:f,all:all_});}).catch(()=>{});return()=>{here=false;};
 },[open,clip?.id]);
 const close=()=>{
  rest();setTyping(false);
  // Text that was opened and left empty was never wanted.
  if(open==='words'&&word&&!word.text.trim()){const was=hRef.current.past.at(-1);if(was&&!was.words.some(w=>w.id===word.id)){const back={past:hRef.current.past.slice(0,-1),now:was,next:[]};hRef.current=back;setH(back);}else change(removeLayer(hRef.current.now,'words',word.id));setPick(null);}
  setOpen(null);setError(null);
 };
 const show_=(o:Open)=>{setPlaying(false);seek(head.current.time);key.current=null;setError(null);setOpen(o);};
 /** For tools that work on a clip when none is picked: the one under the playhead. */
 const onClip=(then:()=>void)=>{const at=clipAt(edit,head.current.time);if(at){setPick({kind:'clip',id:at.clip.id});then();}};
 async function task(kind:NonNullable<typeof busy>,run:()=>Promise<void>,or:string){
  if(lock.current)return;lock.current=true;setBusy(kind);setError(null);setPlaying(false);
  try{await run();}catch(e){if(alive.current&&!stopped.current)setError(said(e,or));}finally{lock.current=false;stopped.current=false;if(alive.current)setBusy(null);}
 }
 /** Copies videos from their photos into this one, and hands back what each became. */
 async function bring(limit:number,use:(e:Edit,take:Project['takes'][number],shot:string,n:number)=>Edit,/** One from their shelf, copied from there. */ready?:string){
  const picked=ready?[ready]:await api.pickVideos(limit);let n=0;
  for(const uri of picked){
   const copy=(source:string)=>write(async()=>{
    // An empty line of theirs is used up first; otherwise it gets a place of its own.
    let p=pRef.current,shot=p.takes.length?undefined:p.shots[0];const mine=!shot;
    if(!shot){p=await api.save(addRecordingSlot(p,randomUUID));keep(p);shot=p.shots.at(-1)!;}
    const had=new Set(p.takes.map(t=>t.id)),id=shot.id;let next:Project;
    try{next=keep(await api.importMedia(p.id,id,source));}
    catch(e){
     // Its place goes too, or it would be asked for as one more thing to film.
     if(mine){const now=await api.load(p.id).catch(()=>null);if(now&&!now.takes.some(t=>t.shotId===id))await api.save({...now,shots:now.shots.filter(s=>s.id!==id)}).then(keep,()=>{});}
     throw e;
    }
    return {take:next.takes.find(t=>!had.has(t.id))!,shot:shot.id};
   });
   if(ready)await save();
   const value=ready?await copy(uri):(await importPickedVideo(uri,Paths.cache.uri,{saveDraft:async()=>{await save();},removeTemporary:async u=>{const f=new File(u);if(f.exists)f.delete();},importMedia:copy})).value;
   if(!alive.current)return;change(use(hRef.current.now,value.take,value.shot,n++));
  }
 }
 const add=()=>void task('add',async()=>{let after=pick?.kind==='clip'?pick.id:clipAt(edit,head.current.time)?.clip.id??null;await bring(10,(e,take,shot)=>{const next=addTake(e,take,shot,after,randomUUID),i=after?e.clips.findIndex(c=>c.id===after)+1:e.clips.length;after=next.clips[i]?.id??null;return next;});setPick(null);},'That video didn’t open. Try another one.');
 /** Filmed right here, for this video. It gets its own place first, since that is where the camera keeps it. */
 const [filming,setFilming]=useState<{shot:Shot;mine:boolean;had:Set<string>;after:string|null}|null>(null);
 const film=()=>void task('add',async()=>{
  const after=pick?.kind==='clip'?pick.id:clipAt(edit,head.current.time)?.clip.id??null;
  // Asked first, so iPhone's own question never lands on top of a take. If it is a no, the camera says what to do.
  await api.permissions().catch(()=>false);await save();
  await write(async()=>{
   let p=pRef.current;const mine=!!p.takes.length||!p.shots[0];if(mine)p=keep(await api.save(addRecordingSlot(p,randomUUID)));
   if(alive.current){setPick(null);setFilming({shot:mine?p.shots.at(-1)!:p.shots[0]!,mine,had:new Set(p.takes.map(t=>t.id)),after});}
  });
 },'The camera didn’t open. Try again.');
 /** Back from the camera, with a clip or without one. */
 const filmed=()=>{
  const f=filming;if(!f)return;setFilming(null);const only=!hRef.current.now.clips.length;let got=false;
  void task('add',async()=>{
   const take=await write(async()=>{
    const p=await api.load(first.id),here=p.takes.filter(t=>t.shotId===f.shot.id),made=here.findLast(t=>t.state==='ready'&&!f.had.has(t.id));
    // Nothing filmed: its place goes too, or it would be asked for as one more thing to film.
    keep(f.mine&&!here.length?await api.save({...p,shots:p.shots.filter(s=>s.id!==f.shot.id)}):p);return made;
   });
   if(!take||!alive.current)return;
   const next=addTake(hRef.current.now,take,f.shot.id,f.after,randomUUID),spot=place(next).find(x=>x.clip.takeId===take.id);if(!spot)return;
   change(next);got=true;setTimeout(()=>{if(alive.current)seek(spot.at);},0);
  // The first thing in it is cut for them, like anything they film. After that the edit is theirs.
  },'That didn’t open here yet. What you filmed is safe, so open this video again.').then(()=>{if(only&&got&&alive.current)auto(true);});
 };
 const swap=(id:string)=>void task('add',()=>bring(1,(e,take,shot)=>({...replaceClip(e,id,take),from:{...e.from,[shot]:take.id}})),'That video didn’t open. Try another one.');
 const layer=(mine?:string)=>void task('add',async()=>bring(1,(e,take,shot)=>{const id=randomUUID(),[at]=span(e,head.current.time);setPick({kind:'overlays',id});return {...e,from:{...e.from,[shot]:take.id},overlays:[...e.overlays,{id,...mine&&{shelf:mine},takeId:take.id,at,start:0,end:Math.min(take.duration!,Math.max(0.5,total(e)-at)),volume:0,x:0.5,y:0.35,scale:0.5,rotation:0,opacity:1}]};},mine&&shelf?await api.uri(shelf.id,shelfTakes(shelf).find(t=>t.id===mine)!.file):undefined).then(()=>{if(mine&&alive.current)setOpen(null);}),'That video didn’t open. Try another one.');
 const split=()=>{
  const t=head.current.time;
  if(sound){const at=t-sound.at;if(at<0.1||at>sound.end-sound.start-0.1){setError('Move the line inside the sound first.');return;}const id=randomUUID();change({...edit,sounds:edit.sounds.flatMap(s=>s.id===sound.id?[{...s,end:s.start+at,fadeOut:0},{...s,id,at:t,start:s.start+at,fadeIn:0}]:[s])});haptic('hit');return;}
  const cut=splitClip(edit,t,randomUUID);if(!cut){setError('Move the line into the middle of a clip first.');return;}
  haptic('hit');change(cut.edit);setPick({kind:'clip',id:cut.id});
 };
 const remove=(p:NonNullable<Pick>)=>{haptic('hit');setOpen(null);setPick(null);change(p.kind==='clip'?removeClip(edit,p.id):p.kind==='captions'?{...edit,captions:{...edit.captions,on:false}}:removeLayer(edit,p.kind,p.id));if(p.kind==='clip')setTimeout(()=>seek(head.current.time),0);};
 const write_=(kind:'text'|'sticker',text:string)=>{const id=randomUUID(),[start,end]=span(edit,head.current.time),w:Words={...plain,id,kind,text,start,end,x:0.5,y:kind==='text'?0.3:0.5,scale:1,rotation:0,opacity:1,in:'none'};change({...edit,words:[...edit.words,w]},kind==='text'?'words':undefined);setPick({kind:'words',id});};
 const backwards=()=>void task('reverse',async()=>{if(!clip)return;if(clip.reversed){change(reverseClip(edit,clip.id,null));return;}const f=fileOf(project,clip)!,made=await api.reverseClip(first.id,f,clip.start,clip.end);if(alive.current)change(reverseClip(hRef.current.now,clip.id,made));},'That clip couldn’t be reversed. It’s still here as it was.');
 const music=()=>void task('sound',async()=>{
  const got=await DocumentPicker.getDocumentAsync({type:['audio/*'],copyToCacheDirectory:true,multiple:false}),file=got.canceled?null:got.assets[0];if(!file)return;
  const {value}=await importPickedAudio(file.uri,Paths.cache.uri,{saveDraft:async()=>{},importMedia:uri=>api.importSound(first.id,uri),removeTemporary:async u=>{const f=new File(u);if(f.exists)f.delete();}});
  if(!alive.current)return;const id=randomUUID(),e=hRef.current.now,at=e.sounds.length?span(e,head.current.time)[0]:0;
  change({...e,sounds:[...e.sounds,{id,kind:'imported',name:file.name.replace(/\.[^.]+$/,'').slice(0,60),...value,at,start:0,end:value.duration,volume:0.5,fadeIn:0,fadeOut:0}]});setAgreed(false);setPick({kind:'sounds',id});setOpen(null);
 },'That file didn’t work. Your sound hasn’t changed.');
 const sfx=(s:Edit['sounds'][number])=>void task('sound',async()=>{
  const made=await api.importSound(first.id,await api.uri(shelf!.id,s.file));if(!alive.current)return;const id=randomUUID(),e=hRef.current.now,at=span(e,head.current.time)[0];
  change({...e,sounds:[...e.sounds,{id,shelf:s.id,kind:'imported',name:s.name,...made,at,start:0,end:made.duration,volume:0.5,fadeIn:0,fadeOut:0}]});setAgreed(false);setPick({kind:'sounds',id});setOpen(null);
 },'That sound didn’t work. Your video hasn’t changed.');
 const talk=()=>void (async()=>{
  if(talking===null){await task('voice',async()=>{await api.startVoice(first.id);const t=head.current.time>=all-0.3?0:head.current.time;seek(t);setSeconds(0);setTalking(t);},'The microphone didn’t start. Try again.');if(alive.current&&hRef.current)setPlaying(true);return;}
  const at=talking;setPlaying(false);
  await task('voice',async()=>{const made=await api.stopVoice(first.id);if(!alive.current)return;const id=randomUUID(),e=hRef.current.now;change({...e,sounds:[...e.sounds,{id,kind:'voice',name:'your voice',...made,at,start:0,end:made.duration,volume:1,fadeIn:0,fadeOut:0}]});setPick({kind:'sounds',id});setOpen(null);},'That recording didn’t save. Try again.');
  if(alive.current)setTalking(null);
 })();
 useEffect(()=>{if(talking===null)return;const t=setInterval(()=>setSeconds(s=>s+1),1000);return()=>clearInterval(t);},[talking]);
 const listen=()=>void task('captions',async()=>{
  await save();const heard:Record<string,SpeechCue[]>={};let failed='';
  for(const id of new Set(hRef.current.now.clips.map(c=>c.takeId))){
   if(hRef.current.now.captions.cues[id]?.length)continue;const take=pRef.current.takes.find(t=>t.id===id);if(!take?.hasAudio)continue;
   try{
    if(take.attempt)continue;
    if((take.duration??0)<=60)await api.transcribe(first.id,take.shotId,id).catch(()=>api.transcribeRoll(first.id,id));else await api.transcribeRoll(first.id,id);
    const p=await write(async()=>keep(await api.load(first.id))),now=p.takes.find(t=>t.id===id);
    const cues=now?.speech?.cues.length?now.speech.cues:group(now?.rollWords?.words??[]);if(cues.length)heard[id]=cues;
   }catch(e){failed=said(e,'We couldn’t hear any words.');}
  }
  if(!alive.current)return;const e=hRef.current.now,cues={...e.captions.cues,...heard};
  if(!Object.keys(heard).length&&(failed||!e.clips.some(c=>cues[c.takeId]?.length)))throw Error(failed||'We couldn’t hear any words in this video.');
  change({...e,captions:{...e.captions,cues,on:true}});setPick({kind:'captions',id:'captions'});haptic('success');if(failed)setError(failed);
 },'We couldn’t hear any words in this video.');
 /** The cut made for them, on the phone: what was said decides what stays. One undo takes all of it back. */
 const auto=(alone=false)=>void task('auto',async()=>{
  // iPhone's own question comes first, so it can't land in the middle of the listening.
  await api.speech().catch(()=>{});went.current=false;
  setDid(null);setPick(null);await save();const heard:Record<string,RollWord[]>={};let failed='';
  // What they had already cut themselves stays how they left it: only what is new is cut for them.
  const done=new Set(alone?first.edit?.clips.map(c=>c.takeId):[]);
  if(alone&&hRef.current.now.clips.every(c=>done.has(c.takeId)))return;
  const wordsIn=(id:string)=>{const file=pRef.current.takes.find(t=>t.id===id)?.file;return pRef.current.takes.find(t=>t.file===file&&t.rollWords)?.rollWords?.words;};
  for(const id of new Set(hRef.current.now.clips.map(c=>c.takeId))){
   if(stopped.current)break;if(done.has(id)||!pRef.current.takes.find(t=>t.id===id)?.hasAudio)continue;
   // It saves what it heard itself, so leaving or editing never waits for it.
   if(!wordsIn(id))try{await api.transcribeRoll(first.id,id);await write(async()=>keep(await api.load(first.id)));}catch(e){failed=said(e,'We couldn’t hear all of it. Try again.');}
   if(!alive.current)return;heard[id]=wordsIn(id)??[];
  }
  if(failed&&went.current&&!stopped.current){again.current=alone;return;}
  if(stopped.current){if(alone)await write(async()=>keep(await api.save({...pRef.current,edit:hRef.current.now})));return;}
  // A line picked from a script already has its captions, spelled the way it was written.
  const scripted=Object.fromEntries(pRef.current.takes.flatMap(t=>t.attempt&&t.id in heard&&t.speech?.cues.length?[[t.id,t.speech.cues]]:[]));
  // With a script, only what is in it stays. A line picked out of a recording answers to that line alone.
  const read=pRef.current.shots.filter(speaks),lines=Object.fromEntries(pRef.current.takes.filter(t=>t.id in heard).map(t=>[t.id,t.attempt?read.filter(s=>s.id===t.shotId):read]));
  const made=autoEdit(hRef.current.now,heard,randomUUID,scripted,lines);
  // They didn't ask for this one, so it isn't done to them again the next time they open it.
  if(alone&&!failed&&!made?.changed)await write(async()=>keep(await api.save({...pRef.current,edit:hRef.current.now})));
  if(!made&&alone&&!failed){setDid('nobody talks in this one, so it’s all still here. tap next to post it.');return;}
  if(!made&&alone)throw Error(`${failed} You can still edit it yourself, or tap next.`);
  if(!made)throw Error(failed||'Nobody talks in this one, so there’s nothing to cut. Your video hasn’t changed.');
  if(made.changed)change(made.edit);seek(0);haptic('success');if(failed)setError(failed);
  const cut=pRef.current.takes.some(t=>t.id in heard&&t.interrupted)&&alone?'filming got cut off, so this is what we kept. ':'';
  const how=cut+(made.saved>=0.5?`cut ${Math.round(made.saved)||1}s${made.off?', and what wasn’t in your script':''}${made.captioned?made.off?', and added captions':' and added captions':''}. undo to go back, or tap next to post it.`:made.captioned?'added captions. there was nothing to cut. tap next to post it.':'it’s already tight, so nothing was cut. tap next to post it.');
  setDid(how);AccessibilityInfo.announceForAccessibility(how);
 },'That didn’t finish. Your video hasn’t changed.').then(()=>resume.current());
 const again=useRef<boolean|null>(null);
 resume.current=()=>{const how=again.current;if(how===null||lock.current||AppState.currentState!=='active')return;again.current=null;auto(how);};
 const begun=useRef(!arrived);
 useEffect(()=>{if(begun.current||!front||!hRef.current.now.clips.length)return;begun.current=true;auto(true);},[front]);
 const next=()=>void task('make',async()=>{
  close();setPick(null);await save();const last=pRef.current.exports.at(-1);
  // Nothing changed since the last one was made, so that one is it.
  if(last?.status==='done'&&pRef.current.workflow?.stage==='export'){setPublishing(last.id);return;}
  const made=await write(async()=>keep(await api.exportTimeline(first.id,planOf(pRef.current,hRef.current.now))));
  analytics.capture(owner,{event:'mobile_export_completed'});haptic('reward');if(alive.current)setPublishing(made.exports.at(-1)!.id);
 },'That didn’t finish. Your video is safe. Try again.').then(()=>write(async()=>{const p=await api.load(first.id).catch(()=>null);if(p)keep(p);}));
 useNoBar(!!filming||full||busy==='make'||talking!==null||keyboard>0);useHold(held||!!open||!!filming);const own=useOwnSwipe();
 const bar=full||keyboard?0:room(inset.bottom),floor=keyboard?keyboard:bar+inset.bottom,low=Math.min(250,Math.max(196,tall*0.265)),panel=keyboard?(open==='captions'?230:154):low+tools;
 const space=tall-inset.top-8-floor-(full?0:controls+panel),stageHeight=Math.max(120,full?Math.min(tall-inset.top-8-controls-inset.bottom-12,screen*16/9):Math.min(space,screen*0.66*16/9)),stageWidth=Math.round(stageHeight*9/16),empty=!edit.clips.length;
 const list=():ReactNode=>{
  const back=<Press key="back" accessibilityRole="button" accessibilityLabel="Back to all tools" onPress={()=>{haptic('tick');setPick(null);}} style={{width:44,height:58,borderRadius:14,backgroundColor:tile,alignItems:'center',justifyContent:'center'}}><Icon name="chevron.down" fallback="v" size={17} tint={ink}/></Press>;
  const del=pick&&<Tool key="delete" icon="trash" label="Delete" onPress={()=>remove(pick)}/>;
  const row=(kids:ReactNode)=><View style={{flexDirection:'row',gap:7,paddingLeft:12}}>{pick&&back}<ScrollView key={pick?.kind??'all'} horizontal alwaysBounceHorizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7,paddingRight:12}}>{kids}</ScrollView></View>;
  if(clip)return row(<><Tool icon="scissors" label="Split" onPress={split}/><Tool icon="arrow.triangle.2.circlepath" label="Replace" disabled={!!busy} onPress={()=>swap(clip.id)}/>{del}<Tool icon="speedometer" label="Speed" onPress={()=>show_('speed')}/><Tool icon="speaker.wave.2" label="Volume" onPress={()=>show_('volume')}/><Tool icon="crop" label="Crop" onPress={()=>show_('crop')}/><Tool icon="rotate.right" label="Rotate" onPress={()=>change(setClip(edit,clip.id,{rotation:((clip.rotation+90)%360) as 0}))}/><Tool icon="camera.filters" label="Filters" onPress={()=>show_('filters')}/><Tool icon="slider.horizontal.3" label="Adjust" onPress={()=>show_('adjust')}/><Tool icon="waveform.badge.minus" label="Less noise" on={clip.quiet} onPress={()=>change(setClip(edit,clip.id,{quiet:!clip.quiet}))}/><Tool icon="backward" label="Reverse" on={!!clip.reversed} disabled={!!busy} onPress={backwards}/><Tool icon="plus.square.on.square" label="Copy" onPress={()=>change(copyClip(edit,clip.id,randomUUID))}/></>);
  if(word)return row(<>{word.kind==='text'&&<Tool icon="pencil" label="Edit" onPress={()=>{setTyping(true);show_('words');}}/>}{word.kind==='text'&&<Tool icon="paintpalette" label="Style" onPress={()=>{setTyping(false);show_('words');}}/>}<Tool icon="plus.square.on.square" label="Copy" onPress={()=>{const id=randomUUID();change({...edit,words:[...edit.words,{...word,id,y:Math.min(0.95,word.y+0.08)}]});setPick({kind:'words',id});}}/>{del}<Tool icon="circle.lefthalf.filled" label="Opacity" onPress={()=>show_('opacity')}/></>);
  if(sound)return row(<><Tool icon="speaker.wave.2" label="Volume" onPress={()=>show_('volume')}/><Tool icon="scissors" label="Split" onPress={split}/><Tool icon="chart.line.uptrend.xyaxis" label="Fade" onPress={()=>show_('fades')}/>{del}<Tool icon="plus" label="Add sound" disabled={!!busy} onPress={()=>show_('sound')}/></>);
  if(over)return row(<><Tool icon="speaker.wave.2" label="Volume" onPress={()=>show_('volume')}/><Tool icon="circle.lefthalf.filled" label="Opacity" onPress={()=>show_('opacity')}/>{del}</>);
  if(effect)return row(<><Tool icon="sparkles" label="Change" onPress={()=>show_('effects')}/>{del}</>);
  if(pick?.kind==='captions')return row(<><Tool icon="pencil" label="Edit" onPress={()=>show_('captions')}/>{del}</>);
  return row(<><Tool icon="scissors" label="Edit" disabled={empty} onPress={()=>onClip(()=>{})}/><Tool icon="music.note" label="Sound" disabled={empty||!!busy} onPress={()=>show_('sound')}/><Tool icon="textformat" label="Text" disabled={empty} onPress={()=>{show_('words');setTyping(true);write_('text','');}}/><Tool icon="sparkles" label="Effects" disabled={empty} onPress={()=>show_('effects')}/><Tool icon="captions.bubble" label="Captions" disabled={empty||!!busy} onPress={()=>{if(edit.captions.on)setPick({kind:'captions',id:'captions'});else if(edit.clips.some(c=>edit.captions.cues[c.takeId]?.length)){change({...edit,captions:{...edit.captions,on:true}});setPick({kind:'captions',id:'captions'});}show_('captions');}}/><Tool icon="square.on.square" label="Overlay" disabled={empty||!!busy} onPress={()=>{if(shelfTakes(shelf).length)show_('ontop');else layer();}}/><Tool icon="face.smiling" label="Stickers" disabled={empty} onPress={()=>show_('stickers')}/><Tool icon="camera.filters" label="Filters" disabled={empty} onPress={()=>onClip(()=>show_('filters'))}/><Tool icon="slider.horizontal.3" label="Adjust" disabled={empty} onPress={()=>onClip(()=>show_('adjust'))}/></>);
 };
 const forAll=(patch:(c:typeof edit.clips[number])=>Partial<typeof edit.clips[number]>)=><ForAll onPress={()=>change({...edit,clips:edit.clips.map(c=>({...c,...patch(c)}))})}/>;
 const replay=()=>{const at=place(edit).find(p=>p.clip.id===pick?.id);if(at){seek(Math.max(0,at.at+at.length-0.9));setPlaying(true);setTimeout(()=>{if(alive.current)setPlaying(false);},1800);}};
 const inside=():ReactNode=>{
  if(!open)return null;const p={edit,change,rest};
  switch(open){
   case 'speed':return clip&&<Speed {...p} clip={clip}/>;
   case 'crop':return clip&&<Crop {...p} clip={clip}/>;
   case 'filters':return clip&&<Filters {...p} clip={clip} frames={frames?.all??null}/>;
   case 'adjust':return clip&&<Adjusting {...p} clip={clip}/>;
   case 'transition':return clip&&<Transitions {...p} clip={clip} played={replay}/>;
   case 'volume':{const x=clip??sound??over;return x&&<Level label="Volume" icon="speaker.wave.2.fill" max={2} value={x.volume} rest={rest} onChange={volume=>change(clip?setClip(edit,x.id,{volume}):setLayer(edit,sound?'sounds':'overlays',x.id,{volume}),'volume')}/>;}
   case 'opacity':{const x=word??over;return x&&<Level label="Opacity" icon="circle.lefthalf.filled" value={x.opacity} rest={rest} onChange={opacity=>change(setLayer(edit,word?'words':'overlays',x.id,{opacity}),'opacity')}/>;}
   case 'fades':return sound&&<Fades fadeIn={sound.fadeIn} fadeOut={sound.fadeOut} longest={sound.end-sound.start} rest={rest} onChange={f=>change(setLayer(edit,'sounds',sound.id,f),'fade')}/>;
   case 'effects':return <Effects on={effect?.kind??null} choose={kind=>{if(effect){change(setLayer(edit,'effects',effect.id,{kind}));return;}const id=randomUUID(),[start,end]=span(edit,head.current.time,2);change({...edit,effects:[...edit.effects,{id,kind,start,end}]});setPick({kind:'effects',id});seek(start);setPlaying(true);}}/>;
   case 'stickers':return <Stickers choose={f=>{write_('sticker',f);close();}}/>;
   case 'words':return word&&<Typing edit={edit} id={word.id} change={change} typing={typing} onTyping={setTyping}/>;
   case 'sound':return <Sounds shelf={shelfSounds(shelf)} choose={sfx} busy={busy==='sound'} error={error} agreed={agreed} onAgree={setAgreed} files={music} voice={()=>show_('voice')}/>;
   case 'ontop':return shelf&&<OnTop owner={owner} shelf={shelf} busy={busy==='add'} error={error} photos={()=>{setOpen(null);layer();}} choose={t=>layer(t.id)}/>;
   case 'add':return <Adding film={()=>{setOpen(null);film();}} photos={()=>{setOpen(null);add();}}/>;
   case 'voice':return <Voice on={talking!==null} busy={busy==='voice'} seconds={seconds} error={error} press={talk}/>;
   case 'captions':return <Captions edit={edit} change={change} making={busy==='captions'} more={edit.clips.some(c=>{const t=project.takes.find(x=>x.id===c.takeId);return !!t?.hasAudio&&!t.attempt&&!edit.captions.cues[c.takeId]?.length;})} error={error} make={listen} seek={t=>seek(t)} typing={typing} onTyping={setTyping}/>;
  }
 };
 const leave=()=>{setPlaying(false);void save().then(away,e=>setError(said(e,'Your last change didn’t save. Your video is safe.')));};
 const note=!open&&(error??problem);
 if(filming)return <><Clock light still/><Recorder owner={owner} project={first.id} shot={filming.shot} plain={!filming.shot.spoken?.trim()} position={1} total={1} close={filmed} saved={filmed}/></>;
 return <><Clock/><View style={{flex:1,backgroundColor:ground,paddingTop:inset.top+8}}>
  <View style={{height:full?undefined:stageHeight,flex:full?1:undefined,alignItems:'center',justifyContent:'center'}}>
   {empty?<Press accessibilityRole="button" accessibilityLabel="Add a video" disabled={busy==='add'} onPress={()=>{haptic('tick');show_('add');}} style={{width:stageWidth,height:stageHeight,borderRadius:14,backgroundColor:tile,alignItems:'center',justifyContent:'center',gap:14}}>
     {busy==='add'?<ActivityIndicator color={ink}/>:<View style={{width:58,height:58,borderRadius:16,backgroundColor:ink,alignItems:'center',justifyContent:'center'}}><Icon name="plus" fallback="+" size={26} tint={ground}/></View>}<Text style={{fontSize:16,fontWeight:'600'}}>{busy==='add'?'Adding it':'Add a video'}</Text></Press>
    :<Stage ref={stage} {...{owner,project,edit,api,pick,head:head.current,change,done:rest,remove}} plan={shown} width={stageWidth} height={stageHeight} playing={playing&&front} onPick={p=>{if(open&&open!=='words'&&open!=='captions')return;setPick(p);}} onOpen={p=>{setPick(p);setTyping(true);show_('words');}} onHold={setHeld} onTime={onTime} onEnd={()=>{setPlaying(false);head.current.set(all);track.current?.go(all);}} onProblem={setProblem}/>}
   {!full&&!open&&<View pointerEvents="box-none" style={{position:'absolute',left:12,right:12,top:0,flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start'}}>
    <Round icon="chevron.left" label="Back" size={44} onPress={leave}/>
    {!empty&&<Press accessibilityRole="button" accessibilityLabel="Auto edit" accessibilityHint="Cuts pauses and earlier tries, and adds captions" accessibilityState={{busy:busy==='auto',disabled:!!busy}} disabled={!!busy} onPress={()=>{haptic('tick');auto();}} style={{height:44,paddingHorizontal:16,borderRadius:22,flexDirection:'row',gap:7,backgroundColor:tile,alignItems:'center',justifyContent:'center',opacity:busy&&busy!=='auto'?0.5:1}}>{busy==='auto'?<ActivityIndicator size="small" color={ink}/>:<Icon name="wand.and.stars" fallback="*" size={16} tint={ink}/>}<Text maxFontSizeMultiplier={1.15} style={{fontSize:15,fontWeight:'700'}}>{busy==='auto'?'editing':'auto edit'}</Text></Press>}
    {!empty&&<Press accessibilityRole="button" accessibilityLabel="Next: post it" accessibilityState={{busy:busy==='make'}} disabled={!!busy} onPress={next} style={{height:44,paddingHorizontal:18,borderRadius:22,backgroundColor:pink,alignItems:'center',justifyContent:'center',opacity:busy&&busy!=='make'?0.5:1}}><Text maxFontSizeMultiplier={1.15} style={{fontSize:15,fontWeight:'700',color:black}}>Next</Text></Press>}
   </View>}
  </View>
  <View style={{height:controls,flexDirection:'row',alignItems:'center',paddingHorizontal:14}}>
   <View style={{flex:1}}><Clocks head={head.current} all={all}/></View>
   <Round icon={playing?'pause.fill':'play.fill'} label={playing?'Pause':'Play'} size={44} fill="transparent" glyph={20} disabled={empty} onPress={play}/>
   <View style={{flex:1,flexDirection:'row',justifyContent:'flex-end'}}>
    {!full&&<><Round icon="arrow.uturn.backward" label="Undo" size={40} fill="transparent" glyph={17} disabled={!h.past.length||!!open||!!busy} onPress={()=>travel(undo(hRef.current))}/><Round icon="arrow.uturn.forward" label="Redo" size={40} fill="transparent" glyph={17} disabled={!h.next.length||!!open||!!busy} onPress={()=>travel(redo(hRef.current))}/></>}
    <Round icon={full?'arrow.down.right.and.arrow.up.left':'arrow.up.left.and.arrow.down.right'} label={full?'Back to editing':'Full screen'} size={40} fill="transparent" glyph={16} disabled={empty||!!open} onPress={()=>{haptic('tick');setPick(null);setFull(!full);}}/></View>
  </View>
  {full?<View style={{height:12}}/>:open?<Panel title={titles[open]} height={panel} done={()=>{haptic('tick');if(talking!==null){talk();return;}close();}} left={open==='volume'&&clip?forAll(()=>({volume:clip.volume})):open==='filters'&&clip?forAll(()=>({filter:clip.filter,amount:clip.amount})):open==='adjust'&&clip?forAll(()=>({adjust:clip.adjust})):open==='transition'&&clip?forAll(()=>({transition:clip.transition})):open==='speed'&&clip?forAll(()=>({speed:Math.min(clip.speed,10)})):undefined}>{inside()}</Panel>
  :<View {...own} style={{height:low+tools}}>
   <Track ref={track} project={project} edit={edit} pick={pick} onPick={p=>{setError(null);setPick(p);}} head={head.current} strips={strips} height={low} adding={busy==='add'}
    onScrub={(t,still)=>{if(playing)setPlaying(false);head.current.set(t);stage.current?.seek(t,still);}} onHold={setHeld} change={change} done={rest} show={show}
    onAdd={()=>show_('add')} onSound={()=>show_('sound')} onTransition={id=>{setPick({kind:'clip',id});show_('transition');}} onOpen={p=>{setPick(p);if(p.kind==='words'){if(edit.words.find(w=>w.id===p.id)?.kind==='text'){setTyping(true);show_('words');}}else show_(p.kind==='sounds'||p.kind==='overlays'?'volume':p.kind==='effects'?'effects':'captions');}}/>
   <View style={{height:tools,justifyContent:'flex-start',paddingTop:4}}>{list()}</View>
   {!!note&&<Press accessibilityRole="alert" onPress={()=>{setError(null);setProblem(null);}} style={{position:'absolute',left:16,right:16,bottom:tools+6,paddingVertical:12,paddingHorizontal:16,borderRadius:16,backgroundColor:adapt('#fbe6e0','#3a2320')}}><ErrorText message={note}/></Press>}
   {(busy==='reverse'||busy==='auto'||busy==='add'&&!empty)&&<View pointerEvents={busy==='auto'?'box-none':'none'} style={{position:'absolute',alignSelf:'center',bottom:tools+10,flexDirection:'row',gap:10,alignItems:'center',paddingVertical:11,paddingHorizontal:16,borderRadius:22,backgroundColor:tile}}><ActivityIndicator color={ink}/><Text accessibilityLiveRegion="polite" style={{fontSize:14,fontWeight:'600'}}>{busy==='reverse'?'Reversing it':busy==='auto'?'Listening to your video':'Adding it'}</Text>{busy==='auto'&&<Press accessibilityRole="button" accessibilityLabel="Stop auto edit" hitSlop={14} onPress={()=>{haptic('tick');stopped.current=true;void api.cancel();}}><Text style={{fontSize:14,fontWeight:'700',textDecorationLine:'underline'}}>Stop</Text></Press>}</View>}
   {!!did&&!note&&!open&&!busy&&<Press accessibilityRole="button" accessibilityLabel={did} accessibilityHint="Closes this" onPress={()=>setDid(null)} style={{position:'absolute',left:16,right:16,bottom:tools+6,paddingVertical:12,paddingHorizontal:16,borderRadius:16,backgroundColor:tile}}><Text style={{fontSize:14,fontWeight:'600',textAlign:'center'}}>{did}</Text></Press>}
  </View>}
  <View style={{height:floor,backgroundColor:open&&!full?sheet:undefined}}/>
  {busy==='make'&&<View accessibilityViewIsModal style={{position:'absolute',left:0,right:0,top:0,bottom:0,backgroundColor:adapt('rgba(255,253,251,.95)','rgba(20,20,18,.94)'),alignItems:'center',justifyContent:'center',gap:18}}><ActivityIndicator size="large" color={ink}/><Text accessibilityLiveRegion="polite" style={{fontSize:20,fontWeight:'700'}}>Making your video</Text><Button secondary compact label="Stop" onPress={()=>{stopped.current=true;void api.cancel();}}/></View>}
 </View>
 {publishing&&<PublishSheet key={owner+publishing} project={project} exportID={publishing} owner={owner} close={()=>{setPublishing(null);void write(async()=>{keep(await api.load(first.id));}).catch(()=>{});}}/>}
 </>;
}
