import {useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {randomUUID} from 'expo-crypto';
import {useRouter} from 'expo-router';
import {useSession} from '../auth';
import {useLibrary} from '../library';
import {pastedVideo} from '../pasted';
import {creatorContext} from '../studio/intelligence';
import {longest,ownLines,ownProject,secondsToSay} from '../studio/own-script';
import {studioService} from '../studio/service';
import {Back,Button,ErrorText,Field,Screen,Text,styles} from '../ui';
import {backFrom} from './creative';
import {PasteButton} from './PasteButton';
const place=(owner:string)=>`lynxr.own-script.${owner}`;
const about=(s:number)=>s<55?`About ${Math.max(5,Math.round(s/5)*5)} seconds to say`:s<90?'About a minute to say':`About ${Math.round(s/60)} minutes to say`;
/** A script they already have, pasted or typed, and straight into the teleprompter. */
export function OwnScript({links=false}:{/** A video link goes on to be written from. */links?:boolean}){
 const owner=useSession()!.user.id,router=useRouter(),{data}=useLibrary(),api=useMemo(()=>studioService(owner),[owner]);
 const [text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),lock=useRef(false),alive=useRef(true),touched=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 // Half a script is never lost by leaving.
 useEffect(()=>{void AsyncStorage.getItem(place(owner)).then(kept=>{if(alive.current&&kept&&!touched.current)setText(kept);}).catch(()=>{});},[owner]);
 useEffect(()=>{if(!touched.current||lock.current)return;const t=setTimeout(()=>void AsyncStorage.setItem(place(owner),text).catch(()=>{}),300);return()=>clearTimeout(t);},[text,owner]);
 const change=(next:string)=>{touched.current=true;setText(next);setError(null);};
 const ready=ownLines(text).length>0,seconds=secondsToSay(text);
 // A link on its own is a video to copy, not something to read out.
 const videoIn=(got:string)=>got.trim().split(/\s+/).length<4?pastedVideo(got):null,typed=links?videoIn(text):null;
 const write=(url:string)=>router.push({pathname:'/create',params:{url}});
 const take=(got:string)=>{const url=videoIn(got);if(url&&links){write(url);return true;}if(url||!ownLines(got).length)return false;change(got);return true;};
 async function save(read:boolean){
  if(lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{
   const now=new Date().toISOString(),project=ownProject(owner,text,randomUUID,now);
   if(data)project.creatorContext=creatorContext(data,null,now);
   const saved=await api.save(project,true);await AsyncStorage.removeItem(place(owner)).catch(()=>{});
   if(alive.current)router.replace({pathname:'/studio/[project]',params:read?{project:saved.id,read:'1'}:{project:saved.id}});
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:'That didn’t save. Try again.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 return <Screen title="Script" header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}><Back label="Back" disabled={busy} onPress={()=>backFrom(router)}/></View>}
  footer={typed?<View style={{paddingHorizontal:22,paddingTop:10,paddingBottom:6}}><Button label="Write my version" onPress={()=>{change('');write(typed);}}/></View>:ready?<View style={{paddingHorizontal:22,paddingTop:10,paddingBottom:6,gap:4}}>
   <Text style={[styles.dim,{textAlign:'center',paddingBottom:6}]}>{seconds>longest?'That’s over 10 minutes, the most you can film in one go.':about(seconds)}</Text>
   <Button label="Read it" busy={busy} disabled={busy} onPress={()=>void save(true)}/><Button quiet label="Save it for later" disabled={busy} onPress={()=>void save(false)}/>
  </View>:undefined}>
  {!text&&<PasteButton take={take} said={links?'A video link or your own script':'Your own script'} missed={links?"There’s no link or script in what you copied.":"There’s no script in what you copied."}/>}
  <Field multiline scrollEnabled={false} editable={!busy} accessibilityLabel="Your script" placeholder={text?undefined:links?'a video link or your own script':'your own script'} value={text} onChangeText={change} style={{fontSize:20,lineHeight:28,minHeight:220,textAlignVertical:'top'}}/>
  <ErrorText message={error}/>
  {links&&!text&&<Button quiet label="Paste a few links at once" onPress={()=>router.push('/inbox')}/>}
 </Screen>;
}
