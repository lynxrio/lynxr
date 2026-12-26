import {AppleSignInButton} from '../apple-auth';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Pressable,View,useWindowDimensions} from 'react-native';
import {StatusBar} from 'expo-status-bar';
import {useVideoPlayer} from 'expo-video';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useReducedMotion} from '../motion';
import {Button,ErrorText,Paper,Text,paper as color,styles} from '../ui';
import {haptic} from '../haptics';
import {CutFrame,Ready,Song,Stack,bone,isDark,night,pink} from './Cuts';
import {scene} from './Scene';
import {cue,finale,last,story} from './story';
const seenKey='lynxr.onboarding.intro.v2';
/** They saw an intro, this one or an earlier one, or have been inside: every home that opens leaves a hello behind. */
const beenHere=async()=>(await AsyncStorage.getAllKeys()).some(k=>k.startsWith('lynxr.onboarding.intro.')||k.startsWith('lynxr.home.hello.'));
/** They have been in, so signing out brings them to the ways in, not back to the trailer. */
export const skipIntro=()=>void AsyncStorage.setItem(seenKey,'seen').catch(()=>{});
/** First open: a trailer that waits for one tap, then plays. It ends on the promise with the ways in under it, which is where everyone returning starts. */
export function Welcome({email,google,apple,busy,error,notice,policy,start,bar}:{email:()=>void;google:()=>void;apple:()=>void;busy:boolean;error:string|null;notice:string|null;policy:(p:'terms'|'privacy')=>void;start?:number;bar?:(style:'light'|'dark')=>void}){
 const [at,setAt]=useState<number|null>(start??null),[leaving,setLeaving]=useState(false),[room,setRoom]=useState(0),reduce=useReducedMotion(),{width}=useWindowDimensions(),{top,bottom}=useSafeAreaInsets();
 // The song is the clock: the cuts and every word in them are read off where it really is. A plain clock only fills in until it is heard, or if it can't play.
 const song=useVideoPlayer(require('../../assets/sound/opening.m4a')),began=useRef(0);
 function playFrom(seconds:number){began.current=Date.now()-seconds*1000;song.currentTime=seconds;song.play();}
 const heard=useCallback(()=>{if(song.playing){const real=Date.now()-song.currentTime*1000;if(Math.abs(real-began.current)<800)began.current=real;}return(Date.now()-began.current)/1000;},[song]);
 const music=useMemo(()=>at!==null&&at>0&&at<last&&began.current?{start:cue(at),now:heard}:null,[at,heard]);
 // The trailer is for a first open. Everyone else goes straight to the ways in.
 useEffect(()=>{if(start!==undefined)return;let active=true;void beenHere().then(v=>{if(active)setAt(v?last:0);}).catch(()=>{if(active)setAt(0);});return()=>{active=false;};},[start]);
 const frame=at===null?null:story[at]!,ending=at!==null&&at>=finale||busy||!!error||!!notice;
 function remember(){if(start===undefined)skipIntro();}
 function next(){setAt(n=>n===null?n:Math.min(n+1,last));}
 useEffect(()=>{if(at===finale)remember();},[at]);
 const clock=frame&&!ending&&isDark(frame)?'light':'dark';
 useEffect(()=>{bar?.(clock);},[clock,bar]);
 useEffect(()=>{
  if(at===null||at===0||at===last||busy)return;
  if(reduce){const timer=setTimeout(next,Math.max(1600,(cue(at+1)-cue(at))*1000));return()=>clearTimeout(timer);}
  // Skipped ahead: pick the song up from this frame.
  if(Math.abs(heard()-cue(at))>0.25)playFrom(cue(at));
  let ticking=0,before=Date.now();
  const tick=()=>{
   // Back after leaving the app: carry on from this frame.
   if(Date.now()-before>1000)playFrom(cue(at));
   before=Date.now();if(heard()+0.016>=cue(at+1))next();else ticking=requestAnimationFrame(tick);};
  ticking=requestAnimationFrame(tick);return()=>cancelAnimationFrame(ticking);
 },[at,reduce,busy,heard]);
 useEffect(()=>{if(busy)song.pause();},[busy,song]);
 // The ring closes before the first cut; with Reduce Motion there is no ring to wait for.
 useEffect(()=>{if(!leaving)return;haptic('hit');playFrom(0);if(reduce){setLeaving(false);setAt(1);return;}let ticking=0;const tick=()=>{if(heard()+0.016>=cue(1)){setLeaving(false);setAt(1);}else ticking=requestAnimationFrame(tick);};tick();return()=>cancelAnimationFrame(ticking);},[leaving,reduce,heard]);
 if(!frame)return <View style={{flex:1,backgroundColor:bone}}/>;
 if(!ending)return <Pressable accessibilityRole="button" accessibilityLabel={frame.words.replace(/\n/g,' ')||'lynxr'} accessibilityHint={at===0?'Starts the intro':'Skips ahead'} onPress={()=>{if(at===0)setLeaving(true);else next();}} style={{flex:1,backgroundColor:isDark(frame)?night:bone}}>
  <StatusBar style={clock}/>
  {at===0?<Ready frame={frame} leaving={leaving}/>:<Song.Provider key={at} value={music}><CutFrame frame={frame}/></Song.Provider>}
 </Pressable>;
 const promise=frame.kind==='stack'?frame:story[last]!;
 return <Paper><View style={{flex:1,backgroundColor:bone,paddingTop:top+10,paddingBottom:bottom+6}}><StatusBar style="dark"/>
  <View accessible accessibilityLabel={promise.words.replace(/\n/g,' ')} style={{flex:1,alignItems:'center',paddingHorizontal:16}} onLayout={e=>setRoom(e.nativeEvent.layout.height)}>{room>0&&<Song.Provider key={at} value={music}><Stack frame={promise} width={Math.min(width,650)-32} height={room-40} last={promise===story[last]?pink:undefined}/></Song.Provider>}</View>
  <View style={{paddingHorizontal:22,gap:8,width:'100%',maxWidth:650,alignSelf:'center'}}>
   {!!error&&<View style={{borderRadius:20,padding:14,backgroundColor:color.bg}}><ErrorText message={error}/></View>}{notice&&<Text accessibilityLiveRegion="polite" style={[scene.quiet,{textAlign:'center',color:color.ink}]}>{notice}</Text>}
   <Button label={busy?'Signing in…':'Continue with Google'} busy={busy} onPress={()=>{remember();google();}}/>
   <AppleSignInButton busy={busy} onPress={()=>{remember();apple();}}/>
   <Button quiet label="Use email" disabled={busy} onPress={()=>{remember();email();}}/>
   <View style={{flexDirection:'row',justifyContent:'center',gap:8}}>{(['terms','privacy'] as const).map(p=><Pressable key={p} accessibilityRole="link" onPress={()=>policy(p)} style={{minHeight:44,paddingHorizontal:10,justifyContent:'center'}}><Text style={[styles.dim,{color:color.ink}]}>{p==='terms'?'Terms':'Privacy policy'}</Text></Pressable>)}</View>
  </View>
 </View></Paper>;
}
