import {Animated,View} from 'react-native';
import {ways} from './ways';
const pink=ways.script.colour,lamp='#ffd45e',glow='#fff0bd',wide=32,tall=38,arch={borderTopLeftRadius:wide/2,borderTopRightRadius:wide/2} as const;
/** Lynxr's front door, in the bar where home is. While he is out on home it stands open with the light on. `open` is 0 shut and 1 wide open. Shut, it is small enough that he covers all of it when he sits there. */
export function Door({open}:{open:Animated.AnimatedInterpolation<number>}){
 const to=(a:number,b:number)=>open.interpolate({inputRange:[0,1],outputRange:[a,b],extrapolate:'clamp'}),swing=open.interpolate({inputRange:[0,1],outputRange:['0deg','-112deg'],extrapolate:'clamp'});
 return <Animated.View pointerEvents="none" style={{width:wide,height:tall,transform:[{translateX:to(0,3)},{scale:to(0.5,0.56)}]}}>
  {/* The light on the floor outside. */}
  <Animated.View style={{position:'absolute',left:3,top:tall,width:wide,height:6,backgroundColor:lamp,opacity:to(0,0.55),transform:[{skewX:'42deg'}]}}/>
  <View style={{position:'absolute',inset:0,backgroundColor:lamp,...arch}}/>
  <View style={{position:'absolute',left:6.5,right:6.5,bottom:0,height:29,backgroundColor:glow,...arch}}/>
  <Animated.View style={{position:'absolute',inset:0,backgroundColor:pink,...arch,transformOrigin:'left center',transform:[{perspective:120},{rotateY:swing}]}}>
   <View style={{position:'absolute',left:wide/2-6,top:7,width:12,height:12,borderRadius:6,backgroundColor:lamp}}/>
   <View style={{position:'absolute',right:4,top:22,width:4.4,height:4.4,borderRadius:2.2,backgroundColor:lamp}}/>
  </Animated.View>
 </Animated.View>;
}
