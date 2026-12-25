import {useEffect,useRef} from 'react';
import {Animated,Easing,View} from 'react-native';
import {thud} from '../haptics';
import {settle,useReducedMotion} from '../motion';
import {desktop} from '../theme';
import {Icon,Loud,Press,color} from '../ui';
const most=21,fall=70,native={useNativeDriver:true,isInteraction:false} as const;
/** How heavy a goal is, 0 to 1. The first few steps already feel different from each other. */
const weight=(n:number)=>Math.pow((n-1)/(most-1),0.7);
/** The weekly goal. The number stomps harder the higher it goes, and each landing is felt with it. Going down it only sets itself down. */
export function Goal({value,onChange,disabled}:{value:number;onChange:(n:number)=>void;disabled:boolean}){
 const reduced=useReducedMotion(),up=useRef(new Animated.Value(0)).current,squash=useRef(new Animated.Value(0)).current,ground=useRef(new Animated.Value(0)).current,push=useRef(new Animated.Value(0)).current,grow=useRef(new Animated.Value(weight(value))).current,timers=useRef(new Set<ReturnType<typeof setTimeout>>()).current;
 useEffect(()=>()=>{timers.forEach(clearTimeout);timers.clear();},[timers]);
 useEffect(()=>{if(reduced)grow.setValue(weight(value));},[reduced,grow,value]);
 const go=(v:Animated.Value,toValue:number,duration:number,easing=settle)=>Animated.timing(v,{toValue,duration,easing,...native});
 function step(by:1|-1){
  const to=value+by;
  if(to<1||to>most){
   thud(1,'stop');
   if(!reduced){push.setValue(by);go(push,0,260).start();}
   return;
  }
  onChange(to);const w=weight(to);
  if(reduced){thud(by>0?w:w*0.7);return;}
  // Felt as it lands. Every tap keeps its own, however fast they come.
  const t=setTimeout(()=>{timers.delete(t);thud(by>0?w:w*0.7);},by>0?fall:0);timers.add(t);
  go(grow,w,200).start();
  if(by<0){up.setValue(0);squash.setValue(-0.25*w-0.1);go(squash,0,220).start();return;}
  up.setValue(0.35+0.65*w);squash.setValue(0);
  Animated.sequence([
   go(up,0,fall,Easing.in(Easing.quad)),
   Animated.parallel([
    Animated.sequence([go(squash,0.3+0.7*w,45,Easing.out(Easing.quad)),go(squash,-0.3*w,90,Easing.inOut(Easing.quad)),go(squash,0,120)]),
    Animated.sequence([w,-0.6*w,0.3*w,0].map(v=>go(ground,v,45,Easing.inOut(Easing.quad)))),
   ]),
  ]).start();
 }
 const key=(by:1|-1,label:string,icon:'minus'|'plus')=>{const end=value+by<1||value+by>most;return <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:disabled||end}} disabled={disabled} onPress={()=>step(by)} style={{width:60,height:60,borderRadius:30,alignItems:'center',justifyContent:'center',backgroundColor:color.softInk,opacity:disabled||end?0.4:1}}><Icon name={icon} fallback={by<0?'−':'+'} size={22}/></Press>;};
 return <View style={{flexGrow:1,justifyContent:'center'}}>
  <Animated.View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,transform:[{translateY:ground.interpolate({inputRange:[-1,1],outputRange:[-9,9]})}]}}>
   {key(-1,'Decrease weekly goal','minus')}
   <Animated.View style={{flex:1,transformOrigin:'center bottom',transform:[{translateX:push.interpolate({inputRange:[-1,1],outputRange:[-10,10]})},{translateY:up.interpolate({inputRange:[0,1],outputRange:[0,-64]})},{scale:grow.interpolate({inputRange:[0,1],outputRange:[0.86,1.14]})},{scaleX:squash.interpolate({inputRange:[-1,1],outputRange:[0.88,1.12]})},{scaleY:squash.interpolate({inputRange:[-1,1],outputRange:[1.16,0.8]})}]}}>
    <Loud size={140} numberOfLines={1} accessibilityLabel={`Weekly goal ${value}`} accessibilityLiveRegion="polite" style={{textAlign:'center',fontVariant:['tabular-nums'],color:desktop.ember}}>{value}</Loud>
   </Animated.View>
   {key(1,'Increase weekly goal','plus')}
  </Animated.View>
 </View>;
}
