import {useEffect,useRef} from 'react';
import {Animated,Easing,View} from 'react-native';
import {useReducedMotion} from '../motion';
import {desktop} from '../theme';
// A cloud of one colour: six even lobes that breathe out of step while the whole thing slowly turns, so its edge never holds still.
// Centre it on a corner of the screen: the body is fuller than the dips between lobes, so it always runs into both edges with no gap.
const lobes=[2300,3100,2700,3500,2500,3300],step=360/lobes.length,loop=(v:Animated.Value,duration:number)=>Animated.loop(Animated.sequence([1,0].map(toValue=>Animated.timing(v,{toValue,duration,easing:Easing.inOut(Easing.sin),useNativeDriver:true,isInteraction:false}))));
export function Blob({size}:{size:number}){
 const reduced=useReducedMotion(),turn=useRef(new Animated.Value(0)).current,breaths=useRef(lobes.map((_,i)=>new Animated.Value(i%2))).current;
 useEffect(()=>{
  if(reduced){turn.setValue(0);breaths.forEach(b=>b.setValue(0.5));return;}
  const all=[Animated.loop(Animated.timing(turn,{toValue:1,duration:36000,easing:Easing.linear,useNativeDriver:true,isInteraction:false})),...breaths.map((b,i)=>loop(b,lobes[i]!))];
  all.forEach(a=>a.start());return()=>all.forEach(a=>a.stop());
 },[reduced,turn,breaths]);
 const oval={position:'absolute',borderRadius:size,backgroundColor:desktop.gum} as const;
 return <Animated.View pointerEvents="none" accessible={false} style={{width:size,height:size,alignItems:'center',justifyContent:'center',transform:[{rotate:turn.interpolate({inputRange:[0,1],outputRange:['0deg','360deg']})}]}}>
  <View style={{...oval,width:size*0.84,height:size*0.84}}/>
  {breaths.map((b,i)=><Animated.View key={i} style={{...oval,width:size*0.46,height:size*0.46,transform:[{rotate:`${i*step}deg`},{translateX:b.interpolate({inputRange:[0,1],outputRange:[size*0.2,size*0.27]})},{scale:b.interpolate({inputRange:[0,1],outputRange:[0.94,1.08]})}]}}/>)}
 </Animated.View>;
}
