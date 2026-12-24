import {useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import {Stack,useLocalSearchParams,useRouter} from 'expo-router';
import {useSession} from '../../src/auth';
import {useLibrary} from '../../src/library';
import {backFrom} from '../../src/redesign/creative';
import {blankProject} from '../../src/studio/blank-project';
import type {Project} from '../../src/studio/model';
import {Recorder} from '../../src/studio/Recorder';
import {startRoll} from '../../src/studio/roll';
import {studioService} from '../../src/studio/service';
import {WordsSheet} from '../../src/studio/WordsSheet';
import {desktop} from '../../src/theme';
import {Back,Button,ErrorText,Screen} from '../../src/ui';
/** From the "record" block: the camera, right away. Words for the teleprompter are added from inside it. */
export default function Record(){
 const owner=useSession()!.user.id,router=useRouter(),{from}=useLocalSearchParams<{from?:string}>(),{data}=useLibrary(),api=useMemo(()=>studioService(owner),[owner]);
 const [open,setOpen]=useState<{project:Project;words:boolean}|null>(null),[choosing,setChoosing]=useState(false),[error,setError]=useState<string|null>(null),[attempt,setAttempt]=useState(0),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const empty=async()=>{const project=await blankProject(owner,api,data);if(alive.current)setOpen({project,words:false});};
 useEffect(()=>{
  setError(null);
  // Asked first, so iPhone's own question never lands on top of a take. If it is a no, the camera page says what to do.
  void api.permissions().catch(()=>false).then(empty).catch(e=>{if(alive.current)setError(e instanceof Error?e.message:'The camera didn’t open. Try again.');});
 },[api,attempt]);
 async function use(p:Project){
  // Only the teleprompter listens, so only now does iPhone ask about that.
  await api.speech().catch(()=>undefined);
  const project=await api.save(startRoll(p,randomUUID,new Date().toISOString()));
  if(alive.current)setOpen({project,words:true});
 }
 const leave=()=>{if(from&&router.canGoBack())router.back();else backFrom(router);};
 const screen=<Stack.Screen options={{statusBarStyle:'light',orientation:'portrait',gestureEnabled:false}}/>;
 if(error&&!open)return <Screen title="Record" header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}><Back label="Back" onPress={leave}/></View>}>{screen}<ErrorText message={error}/><Button label="Try again" onPress={()=>setAttempt(n=>n+1)}/></Screen>;
 if(!open)return <View style={{flex:1,backgroundColor:desktop.camera}}>{screen}</View>;
 const {project,words}=open,lines=words?project.roll!.shotIds.flatMap(id=>project.shots.filter(s=>s.id===id)):[];
 return <>{screen}
  <Recorder owner={owner} project={project.id} shot={lines[0]??project.shots[0]!} roll={words?lines.map(s=>({id:s.id,text:s.spoken??''})):undefined} position={1} total={1}
   words={()=>setChoosing(true)} close={leave} saved={()=>router.replace({pathname:'/studio/[project]',params:{project:project.id}})}/>
  {choosing&&<WordsSheet owner={owner} now={words?project.id:null} use={use} none={empty} close={()=>setChoosing(false)}/>}
 </>;
}
