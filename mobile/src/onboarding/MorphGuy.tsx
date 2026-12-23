import {useEffect,useRef,useState} from 'react';
import {Animated,Easing,Image,View} from 'react-native';
import {haptic} from '../haptics';
import {LynxrGuy} from '../preview/LynxrGuy';
import {useReducedMotion} from '../motion';
const happy=require('../../assets/reactions/happy.gif');
const ease=Easing.bezier(0.45,0,0.2,1),wake=1100,first=1500,hold=2900,rest=5200;
/** The landing page's morph: his circle opens into a happy reaction and closes back into him. The reaction is laid on his exact spot. */
export function MorphGuy({size,from='sleep'}:{size:number;from?:'sleep'|'awake'}){
 const reduced=useReducedMotion(),[awake,setAwake]=useState(from==='awake'),[memed,setMemed]=useState(false);
 const shape=useRef(new Animated.Value(0)).current,fade=useRef(new Animated.Value(0)).current;
 useEffect(()=>{
  const timers:ReturnType<typeof setTimeout>[]=[],later=(f:()=>void,ms:number)=>timers.push(setTimeout(f,ms));
  // Same clock as the web: 640ms open with the crossfade in its first 40%, 430ms back. Width and radius need the JS driver.
  const morph=(on:boolean)=>{
   const time=on?640:430,run=(v:Animated.Value,duration:number,delay=0)=>Animated.timing(v,{toValue:on?1:0,duration,delay,easing:ease,useNativeDriver:false,isInteraction:false});
   if(on){setMemed(true);haptic('hit');}
   Animated.parallel([run(shape,time),run(fade,time*0.4,on?0:time*0.6)]).start(({finished})=>{if(finished&&!on)setMemed(false);});
  };
  const cycle=()=>{morph(true);later(()=>{morph(false);later(cycle,rest);},hold);};
  const up=from==='awake'?-500:wake;
  if(from==='sleep')later(()=>setAwake(true),wake);
  if(!reduced)later(cycle,up+first);
  return()=>{timers.forEach(clearTimeout);shape.stopAnimation();fade.stopAnimation();shape.setValue(0);fade.setValue(0);setMemed(false);};
 },[from,reduced,shape,fade]);
 return <View accessible={false} style={{width:size*1.25,height:size,alignItems:'center',justifyContent:'center'}}>
  <Animated.View style={{opacity:fade.interpolate({inputRange:[0,1],outputRange:[1,0]})}}><LynxrGuy size={size} mood={awake?'happy':'sleep'}/></Animated.View>
  {memed&&<Animated.View style={{position:'absolute',height:size,alignItems:'center',overflow:'hidden',opacity:fade,width:shape.interpolate({inputRange:[0,1],outputRange:[size,size*1.25]}),borderRadius:shape.interpolate({inputRange:[0,1],outputRange:[size/2,0]})}}>
   <Image source={happy} accessible={false} resizeMode="cover" style={{width:size*1.25,height:size}}/>
  </Animated.View>}
 </View>;
}
