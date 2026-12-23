import {AppleSignInButton} from '../apple-auth';
import {useEffect,useRef,useState} from 'react';
import {Pressable,View,useWindowDimensions} from 'react-native';
import {StatusBar} from 'expo-status-bar';
import {useVideoPlayer} from 'expo-video';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useReducedMotion} from '../motion';
import {Button,ErrorText,Text,color,styles} from '../ui';
import {haptic} from '../haptics';
import {CutFrame,Ready,Stack,bone,night} from './Cuts';
import {scene} from './Scene';
import {cue,finale,last,ring,story} from './story';
const seenKey='lynxr.onboarding.intro.v2';
/** First open: a trailer that waits for one tap, then plays. It ends on the promise with the ways in under it, which is where everyone returning starts. */
export function Welcome({email,google,apple,busy,error,notice,policy,start,bar}:{email:()=>void;google:()=>void;apple:()=>void;busy:boolean;error:string|null;notice:string|null;policy:(p:'terms'|'privacy')=>void;start?:number;bar?:(style:'light'|'dark')=>void}){
 const [at,setAt]=useState<number|null>(start??null),[leaving,setLeaving]=useState(false),[room,setRoom]=useState(0),reduce=useReducedMotion(),{width}=useWindowDimensions(),{top,bottom}=useSafeAreaInsets();
 // The song is the clock: every cut is timed from the moment it started, so small delays never add up.
 const song=useVideoPlayer(require('../../assets/sound/opening.m4a')),began=useRef(0);
 function playFrom(seconds:number){began.current=Date.now()-seconds*1000;song.currentTime=seconds;song.play();}
 useEffect(()=>{if(start!==undefined)return;let active=true;void AsyncStorage.getItem(seenKey).then(v=>{if(active)setAt(v==='seen'?last:0);}).catch(()=>{if(active)setAt(0);});return()=>{active=false;};},[start]);
 const frame=at===null?null:story[at]!,ending=at!==null&&at>=finale||busy||!!error||!!notice;
 function remember(){if(start===undefined)void AsyncStorage.setItem(seenKey,'seen').catch(()=>{});}
 function next(){setAt(n=>n===null?n:Math.min(n+1,last));}
 useEffect(()=>{if(at===finale)remember();},[at]);
 const clock=!frame||ending||at===0&&!leaving?'dark':'light';
 useEffect(()=>{bar?.(clock);},[clock,bar]);
 useEffect(()=>{
  if(at===null||at===0||at===last||busy)return;
  // The speaker starts a moment after it is asked to, so trust the song's own position over the clock.
  const heard=Date.now()-song.currentTime*1000;if(song.playing&&Math.abs(heard-began.current)<500)began.current=heard;
  const length=frame!.seconds*1000;let wait=began.current+cue(at+1)*1000-Date.now();
  // Skipped ahead, or back after leaving the app: pick the song up from this frame.
  if(wait<length/2||wait>length+250){if(!reduce||!began.current)playFrom(cue(at));wait=length;}
  const timer=setTimeout(next,reduce?Math.max(1600,length):wait);return()=>clearTimeout(timer);
 },[at,reduce,busy]);
 useEffect(()=>{if(busy)song.pause();},[busy,song]);
 // The ring closes before the first cut; with Reduce Motion there is no ring to wait for.
 useEffect(()=>{if(!leaving)return;haptic('hit');playFrom(0);const timer=setTimeout(()=>{setLeaving(false);setAt(1);},reduce?0:ring*1000);return()=>clearTimeout(timer);},[leaving,reduce]);
 if(!frame)return <View style={{flex:1,backgroundColor:bone}}/>;
 if(!ending)return <Pressable accessibilityRole="button" accessibilityLabel={frame.words.replace(/\n/g,' ')||'lynxr'} accessibilityHint={at===0?'Starts the intro':'Skips ahead'} onPress={()=>{if(at===0)setLeaving(true);else next();}} style={{flex:1,backgroundColor:night}}>
  <StatusBar style={clock}/>
  {at===0?<Ready frame={frame} leaving={leaving}/>:<CutFrame key={at} frame={frame}/>}
 </Pressable>;
 const promise=frame.kind==='stack'?frame:story[last]!;
 return <View style={{flex:1,backgroundColor:color.accent,paddingTop:top+10,paddingBottom:bottom+6}}><StatusBar style="dark"/>
  <View accessible accessibilityLabel={promise.words.replace(/\n/g,' ')} style={{flex:1,alignItems:'center',paddingHorizontal:16}} onLayout={e=>setRoom(e.nativeEvent.layout.height)}>{room>0&&<Stack key={at} frame={promise} width={Math.min(width,650)-32} height={room-40}/>}</View>
  <View style={{paddingHorizontal:22,gap:8,width:'100%',maxWidth:650,alignSelf:'center'}}>
   <ErrorText message={error}/>{notice&&<Text accessibilityLiveRegion="polite" style={[scene.quiet,{textAlign:'center',color:color.ink}]}>{notice}</Text>}
   <Button label={busy?'Signing in…':'Continue with Google'} busy={busy} onPress={()=>{remember();google();}}/>
   <AppleSignInButton busy={busy} onPress={()=>{remember();apple();}}/>
   <Button quiet label="Use email" disabled={busy} onPress={()=>{remember();email();}}/>
   <View style={{flexDirection:'row',justifyContent:'center',gap:8}}>{(['terms','privacy'] as const).map(p=><Pressable key={p} accessibilityRole="link" onPress={()=>policy(p)} style={{minHeight:44,paddingHorizontal:10,justifyContent:'center'}}><Text style={[styles.dim,{color:color.text2}]}>{p==='terms'?'Terms':'Privacy policy'}</Text></Pressable>)}</View>
  </View>
 </View>;
}
