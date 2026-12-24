import {useCallback,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import {File,Paths} from 'expo-file-system';
import {useFocusEffect,useRouter} from 'expo-router';
import {useSession} from '../../src/auth';
import {useLibrary} from '../../src/library';
import {backFrom} from '../../src/redesign/creative';
import {ProjectList} from '../../src/redesign/ProjectList';
import {Sheet} from '../../src/redesign/Sheet';
import {editable} from '../../src/redesign/waiting';
import {blankProject} from '../../src/studio/blank-project';
import {importPickedVideo} from '../../src/studio/import';
import {studioService} from '../../src/studio/service';
import {Back,Button,ErrorText,LoadingCard,Screen} from '../../src/ui';
import {Studio} from './studio/[project]';
/** From the "editor" block: straight into editing the last video they worked on. The others are one tap away, and so is one from their phone. */
export default function Editor(){
 const owner=useSession()!.user.id,router=useRouter(),{data}=useLibrary(),api=useMemo(()=>studioService(owner),[owner]);
 const [id,setId]=useState<string|null>(null),[choosing,setChoosing]=useState(false),[attempt,setAttempt]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),lock=useRef(false),here=useRef(false);
 useFocusEffect(useCallback(()=>{
  here.current=true;
  // Nothing filmed yet is still the editor, with nothing in it.
  void api.list().then(all=>all.filter(p=>!p.damaged&&editable(p)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0]??blankProject(owner,api,data)).then(p=>{if(here.current)setId(now=>now??p.id);})
   .catch(e=>{if(here.current)setError(e instanceof Error?e.message:'Your videos didn’t load. Go back and try again.');});
  return()=>{here.current=false;};
 },[api]));
 async function add(){
  if(lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{
   const picked=await DocumentPicker.getDocumentAsync({type:'video/*',copyToCacheDirectory:true,multiple:false}),file=picked.canceled?null:picked.assets[0];
   if(!file)return;
   const project=await blankProject(owner,api,data);
   const added=await importPickedVideo(file.uri,Paths.cache.uri,{saveDraft:async()=>{},importMedia:uri=>api.importMedia(project.id,project.shots[0]!.id,uri),removeTemporary:async uri=>{const copy=new File(uri);if(copy.exists)copy.delete();}});
   if(here.current){setId(added.value.id);setChoosing(false);}
  }catch(e){if(here.current)setError(e instanceof Error?e.message:'That video didn’t open. Try another one.');}
  finally{lock.current=false;if(here.current)setBusy(false);}
 }
 const back=()=>backFrom(router);
 if(id)return <>
  <Studio key={id} id={id} edit="1" away={back} corner={<Button secondary compact label="Videos" accessibilityLabel="Switch video" onPress={()=>{setError(null);setChoosing(true);}}/>}/>
  {choosing&&<Sheet title="Your videos" close={()=>{if(!busy)setChoosing(false);}}>
   <Button label="Add a video" busy={busy} disabled={busy} onPress={()=>void add()}/><ErrorText message={error}/>
   <ProjectList only="edit" empty={<></>} attempt={attempt} again={()=>setAttempt(n=>n+1)} pick={next=>{setId(next);setChoosing(false);}}/>
  </Sheet>}
 </>;
 return <Screen title="Editor" header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}><Back label="Back" onPress={back}/></View>}>
  {error?<ErrorText message={error}/>:<LoadingCard label="Opening your video"/>}
 </Screen>;
}
