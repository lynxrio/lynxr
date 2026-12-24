import {useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import {canRecordScript} from '../../../shared/product';
import {entries,scriptTitle,type Adaptation} from '../contracts';
import {useLibrary} from '../library';
import {pastedVideo} from '../pasted';
import {PasteButton} from '../redesign/PasteButton';
import {Sheet} from '../redesign/Sheet';
import {scriptDisplay} from '../script-display';
import {Button,ErrorText,LoadingCard,NavigationRow} from '../ui';
import {creatorContext} from './intelligence';
import type {Project} from './model';
import {openRecordingProject} from './open-project';
import {ownLines,ownProject,readable} from './own-script';
import {studioService} from './service';
/** Over the camera: what the teleprompter says. Paste it, or pick one of their scripts. */
export function WordsSheet({owner,now:current,use,none,close}:{owner:string;/** The script in the camera, if there is one. */now:string|null;use:(p:Project)=>Promise<void>;/** Back to filming without words. */none:()=>Promise<void>;close:()=>void}){
 const {data,loading}=useLibrary(),api=useMemo(()=>studioService(owner),[owner]);
 const [projects,setProjects]=useState<Project[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;void api.list().then(all=>{if(alive.current)setProjects(all.filter(p=>!p.damaged).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));}).catch(()=>{if(alive.current){setProjects([]);setError('Your saved scripts didn’t load. You can still paste one.');}});return()=>{alive.current=false;};},[api]);
 async function go(run:()=>Promise<void>){
  if(lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{await run();if(alive.current)close();}catch(e){if(alive.current)setError(e instanceof Error?e.message:'That didn’t open. Try again.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 const take=(text:string)=>{
  if(!ownLines(text).length||text.trim().split(/\s+/).length<4&&pastedVideo(text))return false;
  void go(async()=>{const at=new Date().toISOString(),p=ownProject(owner,text,randomUUID,at);if(data)p.creatorContext=creatorContext(data,null,at);await use(await api.save(p,true));});return true;
 };
 const pick=(job:Adaptation,title:string)=>go(async()=>{const at=new Date().toISOString();await use(await openRecordingProject({owner,job,title,api,context:data?creatorContext(data,job.brandId,at):undefined,isCurrent:()=>alive.current,id:randomUUID,now:at}));});
 const mine=(projects??[]).filter(p=>readable(p)&&p.id!==current),used=new Set((projects??[]).map(p=>p.script.id)),jobs=data?entries(data).filter(j=>canRecordScript(j)&&!used.has(j.recordingVersion==='original'?'original:'+j.id:j.id)):[];
 return <Sheet title="Your script" close={()=>{if(!lock.current)close();}}>
  <PasteButton take={take} disabled={busy} said="Your own script" missed="There’s no script in what you copied."/>
  <ErrorText message={error}/>
  {projects===null||!data&&loading?<LoadingCard label="Finding your scripts…"/>:<View>
   {mine.map(p=><NavigationRow key={p.id} own label={scriptDisplay(p.script.snapshot,p.script.title).title} icon="text.alignleft" drawn="script" disabled={busy} onPress={()=>void go(()=>use(p))}/>)}
   {jobs.map(j=>{const {title}=scriptDisplay(j,scriptTitle(j,data!));return <NavigationRow key={j.id} own label={title} detail="Written by lynxr" icon="text.quote" drawn="script" disabled={busy} onPress={()=>void pick(j,title)}/>;})}
  </View>}
  {!!current&&<Button quiet label="Film without a script" disabled={busy} onPress={()=>void go(none)}/>}
 </Sheet>;
}
