import {useEffect,useMemo,useRef,useState} from 'react';import {View} from 'react-native';
import {randomUUID} from 'expo-crypto';import {useRouter} from 'expo-router';
import {useSession} from '../auth';import {useLibrary} from '../library';
import {FlowButton,FlowError} from '../redesign/ui';import {studioService} from './service';import {newUnscriptedProject} from './model';import {creatorContext} from './intelligence';
export function DirectCaptureButton(){
 const owner=useSession()!.user.id,router=useRouter(),{data}=useLibrary(),api=useMemo(()=>studioService(owner),[owner]);
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),lock=useRef(false),active=useRef(true),identity=useRef(owner);identity.current=owner;
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[owner]);
 return <View style={{gap:8}}><FlowButton secondary label={busy?'Opening the camera…':'Skip the script, just film'} disabled={busy} onPress={()=>{
  if(lock.current)return;lock.current=true;setBusy(true);setError(null);
  const now=new Date().toISOString(),p=newUnscriptedProject(owner,randomUUID,now);
  if(data)p.creatorContext=creatorContext(data,null,now);
  void api.save(p,true).then(saved=>{if(active.current&&identity.current===owner)router.push({pathname:'/studio/[project]',params:{project:saved.id}});}).catch(e=>{if(active.current&&identity.current===owner)setError(e.message);}).finally(()=>{lock.current=false;if(active.current&&identity.current===owner)setBusy(false);});
 }}/><FlowError message={error}/></View>;
}
