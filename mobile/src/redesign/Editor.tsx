import {useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import {File,Paths} from 'expo-file-system';
import {Studio} from '../../app/(creator)/studio/[project]';
import {useSession} from '../auth';
import {useLibrary} from '../library';
import {blankProject} from '../studio/blank-project';
import {importPickedVideo} from '../studio/import';
import {studioService} from '../studio/service';
import {Back,Button,ErrorText,LoadingCard,Screen} from '../ui';
import {ProjectList} from './ProjectList';
import {Sheet} from './Sheet';
import {useFront} from './front';
import {slideTo,useWayBack} from './pages';
import {editable} from './waiting';
const at=(time:string)=>Date.parse(time)||0;
/** The scissors: straight into editing the last video they worked on. The others are one tap away, and so is one from their phone. */
export function Editor(){
 const owner=useSession()!.user.id,{data}=useLibrary(),api=useMemo(()=>studioService(owner),[owner]),front=useFront();
 // `turn` goes up when the same video has to be opened afresh.
 const [open,setOpen]=useState<{id:string;turn:number}|null>(null),[choosing,setChoosing]=useState(false),[attempt,setAttempt]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const lock=useRef(false),alive=useRef(true),now=useRef(open),known=useRef(data),left=useRef<number|null>(null);now.current=open;known.current=data;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const show=(id:string)=>setOpen(o=>({id,turn:(o?.turn??0)+1}));
 useEffect(()=>{
  if(!front){if(now.current)left.current=Date.now();if(now.current||left.current!==null)return;}
  let here=true;setError(null);
  void (async()=>{
   const all=(await api.list()).filter(p=>!p.damaged).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)),was=now.current,mine=all.find(p=>p.id===was?.id),newest=all.find(editable),since=left.current;
   // Back where they left it, unless something was filmed or changed somewhere else since.
   if(mine&&(since===null||at(mine.updatedAt)<=since)&&!(newest&&newest.id!==mine.id&&since!==null&&at(newest.updatedAt)>since))return;
   const next=mine&&!(newest&&at(newest.updatedAt)>at(mine.updatedAt))?mine:newest??
    // Nothing filmed yet is still the editor, with nothing in it.
    await blankProject(owner,api,known.current);
   if(here&&alive.current)show(next.id);
  })().catch(e=>{if(here&&alive.current)setError(e instanceof Error?e.message:'Your videos didn’t load. Go back and try again.');});
  return()=>{here=false;};
 },[api,front]);
 async function add(){
  if(lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{
   const picked=await DocumentPicker.getDocumentAsync({type:'video/*',copyToCacheDirectory:true,multiple:false}),file=picked.canceled?null:picked.assets[0];
   if(!file)return;
   const project=await blankProject(owner,api,data);
   const added=await importPickedVideo(file.uri,Paths.cache.uri,{saveDraft:async()=>{},importMedia:uri=>api.importMedia(project.id,project.shots[0]!.id,uri),removeTemporary:async uri=>{const copy=new File(uri);if(copy.exists)copy.delete();}});
   if(alive.current){show(added.value.id);setChoosing(false);}
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:'That video didn’t open. Try another one.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 const way=useWayBack('editor'),back=()=>slideTo(way??'home');
 if(open)return <>
  <Studio key={open.id+open.turn} id={open.id} edit="1" away={back} arrow={!!way} rested={()=>{left.current=Date.now();}} corner={<Button secondary compact label="Videos" accessibilityLabel="Switch video" onPress={()=>{setError(null);setChoosing(true);}}/>}/>
  {choosing&&front&&<Sheet title="Your videos" close={()=>{if(!busy)setChoosing(false);}}>
   <Button label="Add a video" busy={busy} disabled={busy} onPress={()=>void add()}/><ErrorText message={error}/>
   <ProjectList only="edit" empty={<></>} attempt={attempt} again={()=>setAttempt(n=>n+1)} pick={next=>{if(next!==open.id)show(next);setChoosing(false);}}/>
  </Sheet>}
 </>;
 return <Screen keeps title="Editor" header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}>{way&&<Back label="Back" onPress={back}/>}</View>}>
  {error?<ErrorText message={error}/>:<LoadingCard label="Opening your video"/>}
 </Screen>;
}
