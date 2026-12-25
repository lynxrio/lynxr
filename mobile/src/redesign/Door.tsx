import {Animated,Image} from 'react-native';
import {desktop} from '../theme';
const wide=20,tall=22;
/** Lynxr's front door, in the bar where home is: a house with a pointed roof, and a door cut to the same shape, in the line and soft corners of the icons beside it. While he is out on home it stands open. `open` is 0 shut and 1 wide open. Shut, it is small enough that he covers all of it when he sits there. */
export function Door({open}:{open:Animated.AnimatedInterpolation<number>}){
 const to=(a:number,b:number)=>open.interpolate({inputRange:[0,1],outputRange:[a,b],extrapolate:'clamp'});
 return <Animated.View pointerEvents="none" style={{width:wide,height:tall,transform:[{translateX:to(0,4)},{scale:to(0.8,1)}]}}>
  <Image source={require('../../assets/house.png')} fadeDuration={0} style={{width:wide,height:tall,tintColor:desktop.text}}/>
  {/* Its picture starts 10 points left of the wall it hangs on, and 1 above the roof. */}
  <Animated.Image source={require('../../assets/house-door.png')} fadeDuration={0} style={{position:'absolute',left:-10,top:-1,width:12,height:26,tintColor:desktop.text,transformOrigin:[11,13,0],transform:[{scaleX:to(0,1)}]}}/>
 </Animated.View>;
}
