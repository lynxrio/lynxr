import {useFromFolder} from './from-folder';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {randomUUID} from 'expo-crypto';
import {useRouter} from 'expo-router';
import {useSession} from '../auth';
import {useLibrary} from '../library';
import {noVideo} from '../pasted';
import {whatPasted} from '../pasted-text';
import {submissionOutbox} from '../jobs';
import {storage} from '../native-client';
import {creatorContext} from '../studio/intelligence';
import {longest,ownLines,ownProject,secondsToSay} from '../studio/own-script';
import {studioService} from '../studio/service';
import {Back,Button,ErrorText,Field,Screen,Text,styles} from '../ui';
import {backFrom} from './creative';
import {putWith} from './filing';
import {useShown} from './front';
import {openPage} from './pages';
import {PasteButton} from './PasteButton';
const place=(owner:string)=>`lynxr.own-script.${owner}`;
export const about=(s:number)=>s<55?`About ${Math.max(5,Math.round(s/5)*5)} seconds to say`:s<90?'About a minute to say':`About ${Math.round(s/60)} minutes to say`;
/** The box for a script they already have. It is the same one on the script page and over the camera, so what they started in one is there in the other. */
export function useOwnWords(owner:string,links:boolean){
 const [text,setText]=useState(''),touched=useRef(false),saving=useRef(false);
 // Half a script is never lost by leaving.
 useEffect(()=>{let on=true;void AsyncStorage.getItem(place(owner)).then(kept=>{if(on&&kept&&!touched.current)setText(kept);}).catch(()=>{});return()=>{on=false;};},[owner]);
 useEffect(()=>{if(!touched.current||saving.current)return;const t=setTimeout(()=>void AsyncStorage.setItem(place(owner),text).catch(()=>{}),300);return()=>clearTimeout(t);},[text,owner]);
 const change=(next:string)=>{touched.current=true;setText(next);};
 /** Saved for good, so the box starts empty next time. */
 const done=()=>AsyncStorage.removeItem(place(owner)).catch(()=>{});
 // A link is a video to copy, not something to read out.
 const is=whatPasted(text);
 return {text,change,done,saving,typed:links&&is.kind==='video'?is.url:null,several:links&&is.kind==='videos',wrong:is.kind==='link',ready:is.kind==='words'&&ownLines(text).length>0,seconds:secondsToSay(text)};
}
/** A script they already have, pasted or typed, and straight into the teleprompter. */
export function OwnScript({links=false,brand}:{/** The brand they were in when they started it. */brand?:string;/** A video link goes on to be written from. */links?:boolean}){
 const fromFolder=useFromFolder(),owner=useSession()!.user.id,router=useRouter(),{data}=useLibrary(),api=useMemo(()=>studioService(owner),[owner]);
 const {text,change:put,done,saving:lock,typed,several,wrong,ready,seconds}=useOwnWords(owner,links),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const change=(next:string)=>{put(next);setError(null);};
 const write=(url:string)=>router.push({pathname:'/create',params:{url,brand}});
 const batch=(all:string)=>router.push({pathname:'/inbox',params:{paste:all}});
 const take=(got:string)=>{const is=whatPasted(got);if(links&&is.kind==='video'){write(is.url);return true;}if(links&&is.kind==='videos'){batch(got);return true;}if(is.kind!=='words'||!ownLines(got).length)return false;change(got);return true;};
 // One that never got through waits here, or they would think it was being written.
 const [unsent,setUnsent]=useState(false);
 useShown(useCallback(()=>{let on=true;if(links)void submissionOutbox(storage,owner).load().then(s=>{if(on)setUnsent(!!s);}).catch(()=>{});return()=>{on=false;};},[links,owner]));
 async function save(read:boolean){
  if(lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{
   const now=new Date().toISOString(),project=ownProject(owner,text,randomUUID,now);
   if(data)project.creatorContext=creatorContext(data,null,now);
   const saved=await api.save(project,true);await done();if(brand)await putWith(owner,saved.id,brand).catch(()=>{});
   // Saved for later, so they land where it is kept and see it there.
   if(alive.current){if(read)router.replace({pathname:'/studio/[project]',params:{project:saved.id,read:'1'}});else openPage(router,'library','scripts#'+saved.id);}
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:'That didn’t save. Try again.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 return <Screen title="Script" header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}><Back label="Back" disabled={busy} onPress={()=>fromFolder()?router.back():backFrom(router)}/></View>}
  footer={typed||several?<View style={{paddingHorizontal:22,paddingTop:10,paddingBottom:6}}><Button label={several?'Look at these videos':'Write my version'} onPress={()=>{const all=text;change('');if(typed)write(typed);else batch(all);}}/></View>:ready?<View style={{paddingHorizontal:22,paddingTop:10,paddingBottom:6,gap:4}}>
   <Text style={[styles.dim,{textAlign:'center',paddingBottom:6}]}>{seconds>longest?'That’s over 10 minutes, the most you can film in one go.':about(seconds)}</Text>
   <Button label="Read it" busy={busy} disabled={busy} onPress={()=>void save(true)}/><Button quiet label="Save it for later" disabled={busy} onPress={()=>void save(false)}/>
  </View>:undefined}>
  {!text&&<PasteButton take={take} said={links?'A video link or your own script':'Your own script'} missed={links?"There’s no tiktok or instagram video, or script, in what you copied.":"There’s no script in what you copied."}/>}
  <Field multiline scrollEnabled={false} editable={!busy} accessibilityLabel="Your script" placeholder={text?undefined:links?'a video link or your own script':'your own script'} value={text} onChangeText={change} style={{fontSize:20,lineHeight:28,minHeight:220,textAlignVertical:'top'}}/>
  <ErrorText message={error??(wrong?noVideo:null)}/>
  {unsent&&!text&&<View style={{gap:8}}><Text style={styles.dim}>One video didn’t send.</Text><View style={{alignItems:'flex-start'}}><Button secondary compact label="Send it again" onPress={()=>router.push('/create')}/></View></View>}
  {links&&!text&&<Button quiet label="Paste a few links at once" onPress={()=>router.push('/inbox')}/>}
 </Screen>;
}
