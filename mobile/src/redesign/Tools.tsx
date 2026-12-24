import {useEffect,useRef,useState} from 'react';
import {Animated,Image,Pressable} from 'react-native';
import {settle,spring,useReducedMotion} from '../motion';
// What he is for comes out from behind him: writing, filming, editing. Each time home is landed on, then every so often while they stay.
const waits=1300,stays=2300,again=16000,size=44,near=34,far=96;
const tools=[{source:require('../../assets/block/pencil.png'),angle:203},{source:require('../../assets/block/camera.png'),angle:236},{source:require('../../assets/block/scissors.png'),angle:269}] as const;
/** Put it under the blob. `at` is his middle, from the corner. `on` while home is in front of them and he is not busy with anything else. */
export function Tools({at,on,press}:{at:{right:number;bottom:number};on:boolean;press:()=>void}){
 const reduced=useReducedMotion(),[out,setOut]=useState(false),each=useRef(tools.map(()=>new Animated.Value(0))).current;
 useEffect(()=>{
  if(!on)return;
  let timer:ReturnType<typeof setTimeout>,running:Animated.CompositeAnimation|undefined;
  const move=(toValue:number,quick=false)=>Animated.stagger(quick?0:toValue?110:60,each.map(v=>Animated.timing(v,{toValue,duration:reduced?200:toValue?460:quick?140:240,easing:toValue&&!reduced?spring:settle,useNativeDriver:true,isInteraction:false})));
  const away=()=>{running=move(0);running.start(({finished})=>{if(finished)setOut(false);});timer=setTimeout(show,again);};
  const show=()=>{setOut(true);running=move(1);running.start();timer=setTimeout(away,stays);};
  timer=setTimeout(show,waits);
  // Something else needs him: back behind him at once.
  return()=>{clearTimeout(timer);running?.stop();move(0,true).start(({finished})=>{if(finished)setOut(false);});};
 },[on,reduced,each]);
 if(!out)return null;
 return <>{tools.map(({source,angle},i)=>{
  const turn=angle*Math.PI/180,x=Math.cos(turn),y=Math.sin(turn),from=reduced?far:near,go=(way:number)=>each[i]!.interpolate({inputRange:[0,1],outputRange:[way*from,way*far]});
  return <Animated.View key={angle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:'absolute',right:at.right-size/2,bottom:at.bottom-size/2,opacity:each[i]!.interpolate({inputRange:[0,0.15],outputRange:[0,1],extrapolate:'clamp'}),transform:[{translateX:go(x)},{translateY:go(y)}]}}>
   {/* Whoever reaches for one gets him. */}
   <Pressable accessible={false} onPress={press}><Image source={source} fadeDuration={0} style={{width:size,height:size}}/></Pressable>
  </Animated.View>;
 })}</>;
}
