import {useEffect,useRef,useState} from 'react';
import {AppState,View} from 'react-native';
import {backendUrl} from '../native-client';
import {Button,Text,styles} from '../ui';
import {setMood,useLoading} from './Arrive';
/** Any answer at all means they are online and the trouble is ours. */
const online=()=>{const stop=new AbortController(),t=setTimeout(()=>stop.abort(),6000);return fetch(backendUrl,{method:'HEAD',signal:stop.signal}).then(()=>true,()=>false).finally(()=>clearTimeout(t));};
/** Nothing could be loaded. The guy shows it, this says it, and it tries again on its own. */
export function Offline({retry,busy=false,outside=false}:{retry:()=>void;busy?:boolean;/** Before they are in, where there is no camera to go to. */outside?:boolean}){
 const trying=useRef(busy);trying.current=busy;
 const again=useRef(retry),[ours,setOurs]=useState(false);again.current=()=>{if(!trying.current)retry();};
 useLoading();
 useEffect(()=>{
  // Once his eyes are down where he sits, if this is where the app opened.
  let active=true;const upset=setTimeout(()=>setMood('offline'),2000);
  const check=()=>void online().then(yes=>{if(active)setOurs(yes);return yes;});check();
  const timer=setInterval(()=>{check();again.current();},5000),back=AppState.addEventListener('change',s=>{if(s==='active')again.current();});
  return()=>{active=false;clearTimeout(upset);clearInterval(timer);back.remove();setMood(null);};
 },[]);
 return <View accessibilityLiveRegion="polite" style={{gap:18,paddingTop:24,alignItems:'flex-start'}}>
  <View style={{gap:6}}><Text accessibilityRole="header" style={styles.h1}>{ours?'lynxr isn’t loading':'no internet'}</Text>
   <Text style={styles.body}>{ours?'That’s on us. We’ll keep trying.':outside?'We’ll keep trying. Your videos are safe on this phone.':'We’ll keep trying. You can still film, and your videos are on this phone.'}</Text></View>
  <Button label="Try again" busy={busy} onPress={retry}/>
 </View>;
}
