import {useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Pressable,View,useWindowDimensions} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import {useRouter} from 'expo-router';
import {momentLine,type Moment} from '../home-model';
import {spring,useReducedMotion} from '../motion';
import {TakeCover} from '../studio/TakeCover';
import {desktop} from '../theme';
import {Icon,Text,color,styles} from '../ui';
import {tint} from './StreakGrid';
import {FlowButton} from './ui';
const counting=900;
/** The one number that matters, what it counts, and what makes it good. */
function facts(m:Moment):[number:number,unit:string,why:string]{
 if(m.kind==='win')return [m.views,'views',`you usually get ${m.usual.toLocaleString()}`];
 if(m.kind==='first')return [1,'video filmed','everyone’s first one is the hardest'];
 if(m.kind==='streak')return [m.weeks,'weeks in a row',`${m.count} of ${m.target} this week`];
 return [m.count,m.count===1?'video this week':'videos this week',m.count===m.target?'that’s your whole goal':`your goal was ${m.target}`];
}
/** What happened, on a card. He looks up at it from his corner, then reacts. What he would say about it is only for VoiceOver. */
export function BigMoment({owner,moment,close}:{owner:string;moment:Moment;close:()=>void}){
 const reduced=useReducedMotion(),router=useRouter(),{height}=useWindowDimensions(),rise=useRef(new Animated.Value(0)).current;
 const [total,unit,why]=facts(moment),[shown,setShown]=useState(0),[failed,setFailed]=useState(false);
 const video='video' in moment?moment.video:null,spoken=`${total.toLocaleString()} ${unit}. ${why}`,said=momentLine(moment);
 useEffect(()=>{
  AccessibilityInfo.announceForAccessibility(`${spoken}. ${said}`);
  const a=Animated.timing(rise,{toValue:1,duration:reduced?0:420,easing:spring,useNativeDriver:true});a.start();
  if(reduced){setShown(total);return()=>a.stop();}
  let frame=0;const began=Date.now()+200,step=()=>{const t=Math.max(0,Math.min(1,(Date.now()-began)/counting));setShown(Math.round(total*(1-(1-t)**3)));if(t<1)frame=requestAnimationFrame(step);};
  step();return()=>{a.stop();cancelAnimationFrame(frame);};
 },[spoken,said,total,reduced,rise]);
 const watch=(url:string)=>void WebBrowser.openBrowserAsync(url,{presentationStyle:WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN}).catch(()=>setFailed(true));
 const go=(to:Parameters<typeof router.push>[0])=>{close();router.push(to);};
 return <View accessibilityViewIsModal style={{position:'absolute',left:0,right:0,bottom:0,height,justifyContent:'flex-end',paddingHorizontal:22,paddingBottom:172}}>
  <Animated.View style={{position:'absolute',inset:0,backgroundColor:desktop.scrim,opacity:rise}}><Pressable accessible={false} onPress={close} style={{flex:1}}/></Animated.View>
  <Animated.View style={{backgroundColor:desktop.bg,borderRadius:30,padding:22,gap:18,boxShadow:desktop.shadowCard,opacity:rise,transform:[{translateY:rise.interpolate({inputRange:[0,1],outputRange:[40,0]})}]}}>
   {video&&<View style={{flexDirection:'row',alignItems:'center',gap:14}}>
    <View style={{width:64,height:92,borderRadius:14,overflow:'hidden',alignItems:'center',justifyContent:'center',backgroundColor:video.platform?tint[video.platform]:desktop.surface2}}>
     {video.film?<TakeCover fill owner={owner} project={video.film.project} file={video.film.file} start={video.film.start}/>:<Icon name="play.fill" fallback="▶" size={22}/>}
    </View>
    <View style={{flex:1,gap:4}}>
     <Text own={!!video.title} numberOfLines={2} style={styles.h2}>{video.title||'Your video'}</Text>
     <Text style={styles.dim}>{[video.platform,video.posted_at&&new Date(video.posted_at).toLocaleDateString('en-US',{month:'short',day:'numeric'})].filter(Boolean).join(' · ')}</Text>
    </View>
   </View>}
   <View accessible accessibilityLabel={spoken} style={{gap:2}}>
    <Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={{fontSize:60,lineHeight:68,fontWeight:'800',letterSpacing:-2.5,color:moment.kind==='goal'||moment.kind==='streak'?desktop.ember:color.ink,fontVariant:['tabular-nums']}}>{shown.toLocaleString()}</Text>
    <Text style={styles.h2}>{unit}</Text>
    <Text style={[styles.body,{color:color.text2}]}>{why}</Text>
   </View>
   <View style={{gap:10}}>
    {failed&&<Text accessibilityLiveRegion="polite" style={styles.dim}>That video didn’t open. Try again.</Text>}
    {moment.kind==='win'&&!!video?.url&&<><FlowButton label="Watch it" onPress={()=>watch(video.url!)}/><FlowButton secondary label="Make one like it" onPress={()=>go({pathname:'/create',params:{url:video.url!}})}/></>}
    {moment.kind==='first'&&!!video?.project&&<FlowButton label="Open it" onPress={()=>go({pathname:'/studio/[project]',params:{project:video.project!}})}/>}
    {(moment.kind==='goal'||moment.kind==='streak')&&<FlowButton label="Make another" onPress={()=>go('/create')}/>}
    <FlowButton quiet label="Close" onPress={close}/>
   </View>
  </Animated.View>
 </View>;
}
