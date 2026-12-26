import {useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import {useRouter} from 'expo-router';
import {useSession} from '../auth';
import {useLibrary} from '../library';
import {blankProject} from '../studio/blank-project';
import type {Project} from '../studio/model';
import {Recorder} from '../studio/Recorder';
import {reword,startRoll} from '../studio/roll';
import {studioService} from '../studio/service';
import {WordsSheet} from '../studio/WordsSheet';
import {desktop} from '../theme';
import {Back,Button,ErrorText,Screen} from '../ui';
import {putWith} from './filing';
import {Clock,useFront,useLanded} from './front';
import {filmingFor,slideTo,useWayBack} from './pages';
import {useHold} from './stay';
import {blank} from './waiting';
type Open={project:Project;words:boolean};
/** The plus: the camera, right away. Words for the teleprompter are added from inside it. It is one of the pages, and `leave` is for when it was opened over something else instead. */
export function Film({leave}:{leave?:()=>void}){
 const owner=useSession()!.user.id,router=useRouter(),{data}=useLibrary(),api=useMemo(()=>studioService(owner),[owner]),front=useFront(),landed=useLanded();
 const [open,setOpen]=useState<Open|null>(null),[choosing,setChoosing]=useState(false),[error,setError]=useState<string|null>(null),[attempt,setAttempt]=useState(0),[ready,setReady]=useState(false);
 const alive=useRef(true),now=useRef(open),known=useRef(data);now.current=open;known.current=data;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useHold(choosing);
 const empty=async()=>{const project=await blankProject(owner,api,known.current);if(alive.current)setOpen({project,words:false});};
 const failed=(e:unknown)=>{if(alive.current)setError(e instanceof Error?e.message:'The camera didn’t open. Try again.');};
 // Everything around the camera is there before they get here. The camera itself waits until they stop on this page, so swiping past never turns it on.
 useEffect(()=>{if(!landed)void empty().catch(failed);},[api]);
 useEffect(()=>{
  if(!landed){setReady(false);return;}
  let here=true;setError(null);
  void (async()=>{
   // Asked first, so iPhone's own question never lands on top of a take. If it is a no, the camera page says what to do.
   await api.permissions().catch(()=>false);
   const was=now.current;
   // A script they put in and swiped away from is still there, unless it has been filmed or deleted since.
   const same=was?(await api.list()).find(p=>p.id===was.project.id&&!p.damaged):undefined;
   if(!here)return;
   if(was&&same&&(was.words?!!same.roll&&!same.takes.some(t=>t.state==='ready'):blank(same)))setOpen({project:same,words:was.words});else await empty();
   if(here)setReady(true);
  })().catch(e=>{if(here)failed(e);});
  return()=>{here=false;};
 },[api,landed,attempt]);
 async function use(was:Project){
  // Opening it first gets back whatever was being filmed if the app closed in the middle.
  const p=await api.load(was.id);
  if(p.takes.some(t=>t.state==='ready')&&!was.takes.some(t=>t.state==='ready')){if(leave)router.replace({pathname:'/studio/[project]',params:{project:p.id}});else router.push({pathname:'/studio/[project]',params:{project:p.id}});return;}
  // Only the teleprompter listens, so only now does iPhone ask about that.
  await api.speech().catch(()=>undefined);
  const project=await api.save(startRoll(p,randomUUID,new Date().toISOString()));
  if(alive.current)setOpen({project,words:true});
 }
 /** They changed the words on the camera. The script they came from says the same from now on. */
 async function edit(text:string){
  const project=await api.save(reword(now.current!.project,text,randomUUID));
  if(alive.current)setOpen({project,words:true});
 }
 const way=useWayBack('teleprompter'),back=leave??(way?()=>slideTo(way):undefined);
 const saved=(project:Project)=>{
  const brand=filmingFor(),to={pathname:'/studio/[project]' as const,params:{project:project.id}};
  if(brand&&!project.script.snapshot?.brandId)void putWith(owner,project.id,brand).catch(()=>{});
  if(leave)router.replace(to);else router.push(to);
 };
 if(error&&!open)return <Screen title="Record" header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}>{back&&<Back label="Back" onPress={back}/>}</View>}><Clock still/><ErrorText message={error}/><Button label="Try again" onPress={()=>setAttempt(n=>n+1)}/></Screen>;
 if(!open)return <View style={{flex:1,backgroundColor:desktop.camera}}><Clock light still/></View>;
 const {project,words}=open,lines=words?project.roll!.shotIds.flatMap(id=>project.shots.filter(s=>s.id===id)):[];
 return <><Clock light still/>
  <Recorder owner={owner} project={project.id} on={ready&&landed} shot={lines[0]??project.shots[0]!} roll={words?lines.map(s=>({id:s.id,text:s.spoken??''})):undefined} position={1} total={1}
   words={()=>setChoosing(true)} edit={words?edit:undefined} close={back} saved={()=>saved(project)}/>
  {choosing&&front&&<WordsSheet owner={owner} now={words?project.id:null} use={use} none={empty} close={()=>setChoosing(false)}/>}
 </>;
}
