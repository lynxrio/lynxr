import {useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Pressable,View,useWindowDimensions} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import {useRouter} from 'expo-router';
import type {Win} from '../home-model';
import {settle,spring,useReducedMotion} from '../motion';
import {TakeCover} from '../studio/TakeCover';
import {desktop} from '../theme';
import {Icon,Text,color,styles} from '../ui';
import {tint} from './StreakGrid';
import {FlowButton} from './ui';
import {winLine} from './win';
const counting=900;
/** The numbers of a video that did far better than usual. He reacts to them from his corner, in `Says`. */
export function BigWin({owner,win,close}:{owner:string;win:Win;close:()=>void}){
 const reduced=useReducedMotion(),router=useRouter(),{height}=useWindowDimensions(),rise=useRef(new Animated.Value(0)).current,[views,setViews]=useState(0);
 const {video,usual,times}=win,[failed,setFailed]=useState(false);
 useEffect(()=>{
  AccessibilityInfo.announceForAccessibility(`${win.views.toLocaleString()} views. You usually get ${usual.toLocaleString()}. ${winLine(times)}`);
  const a=Animated.timing(rise,{toValue:1,duration:reduced?0:420,easing:spring,useNativeDriver:true});a.start();
  if(reduced){setViews(win.views);return()=>a.stop();}
  let frame=0;const began=Date.now()+200,step=()=>{const t=Math.max(0,Math.min(1,(Date.now()-began)/counting));setViews(Math.round(win.views*(1-(1-t)**3)));if(t<1)frame=requestAnimationFrame(step);};
  step();return()=>{a.stop();cancelAnimationFrame(frame);};
 },[win,usual,times,reduced,rise]);
 const watch=()=>{if(video.url)void WebBrowser.openBrowserAsync(video.url,{presentationStyle:WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN}).catch(()=>setFailed(true));};
 return <View accessibilityViewIsModal style={{position:'absolute',left:0,right:0,bottom:0,height,justifyContent:'center',paddingHorizontal:22,paddingBottom:200}}>
  <Animated.View style={{position:'absolute',inset:0,backgroundColor:desktop.scrim,opacity:rise}}><Pressable accessible={false} onPress={close} style={{flex:1}}/></Animated.View>
  <Animated.View style={{backgroundColor:desktop.bg,borderRadius:30,padding:22,gap:18,boxShadow:desktop.shadowCard,opacity:rise,transform:[{translateY:rise.interpolate({inputRange:[0,1],outputRange:[40,0]})}]}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:14}}>
    <View style={{width:64,height:92,borderRadius:14,overflow:'hidden',alignItems:'center',justifyContent:'center',backgroundColor:video.platform?tint[video.platform]:desktop.surface2}}>
     {video.film?<TakeCover fill owner={owner} project={video.film.project} file={video.film.file} start={video.film.start}/>:<Icon name="play.fill" fallback="▶" size={22}/>}
    </View>
    <View style={{flex:1,gap:4}}>
     <Text own={!!video.title} numberOfLines={2} style={styles.h2}>{video.title||'Your video'}</Text>
     <Text style={styles.dim}>{[video.platform,video.posted_at&&new Date(video.posted_at).toLocaleDateString('en-US',{month:'short',day:'numeric'})].filter(Boolean).join(' · ')}</Text>
    </View>
   </View>
   <View accessible accessibilityLabel={`${win.views.toLocaleString()} views. You usually get ${usual.toLocaleString()}`} style={{gap:2}}>
    <Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={{fontSize:60,lineHeight:68,fontWeight:'800',letterSpacing:-2.5,color:color.ink,fontVariant:['tabular-nums']}}>{views.toLocaleString()}</Text>
    <Text style={styles.h2}>views</Text>
    <Text style={[styles.body,{color:color.text2}]}>you usually get {usual.toLocaleString()}</Text>
   </View>
   <View style={{gap:10}}>
    {failed&&<Text accessibilityLiveRegion="polite" style={styles.dim}>That video didn’t open. Try again.</Text>}
    {video.url&&<FlowButton label="Watch it" onPress={watch}/>}
    {video.url&&<FlowButton secondary label="Make one like it" onPress={()=>{const url=video.url!;close();router.push({pathname:'/create',params:{url}});}}/>}
    <FlowButton quiet label="Close" onPress={close}/>
   </View>
  </Animated.View>
 </View>;
}
/** His own words, next to him. Two drops lead back to him, so it is plainly him talking. */
export function Says({children,right,bottom}:{children:string;right:number;bottom:number}){
 const reduced=useReducedMotion(),pop=useRef(new Animated.Value(0)).current;
 useEffect(()=>{const a=Animated.timing(pop,{toValue:1,duration:reduced?0:360,delay:reduced?0:180,easing:spring,useNativeDriver:true});a.start();return()=>a.stop();},[pop,reduced]);
 return <Animated.View pointerEvents="none" style={{position:'absolute',left:22,right,bottom,opacity:pop.interpolate({inputRange:[0,0.4],outputRange:[0,1],extrapolate:'clamp'}),transformOrigin:'right bottom',transform:[{scale:pop.interpolate({inputRange:[0,1],outputRange:[0.6,1]})}]}}>
  <View style={{backgroundColor:desktop.bg,borderRadius:24,paddingHorizontal:16,paddingVertical:14}}><Text own maxFontSizeMultiplier={1.3} style={{fontSize:20,lineHeight:25,fontWeight:'700',letterSpacing:-0.4,color:color.ink}}>{children}</Text></View>
  <View style={{position:'absolute',right:2,bottom:-8,width:16,height:16,borderRadius:8,backgroundColor:desktop.bg}}/>
  <View style={{position:'absolute',right:-9,bottom:-15,width:8,height:8,borderRadius:4,backgroundColor:desktop.bg}}/>
 </Animated.View>;
}
