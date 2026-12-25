import {Animated,View,useWindowDimensions} from 'react-native';
import {Paper,Text} from '../ui';
import {middle} from './Arrive';
import {flood,pulled,ways,type Aim} from './ways';
// A drop: narrow where it leaves him, round and wide on the side he is going to. Circles along a line, close enough together that its sides are straight.
const beads=11,long=112,thin=58,fat=102;
const drop=Array.from({length:beads},(_,i)=>{const t=i/(beads-1);return {x:long*t,r:thin+(fat-thin)*t};});
const turned={script:'180deg',record:'-90deg',editor:'0deg'} as const;
/** The colour of where he is being pulled. It comes out from behind him and reaches that way, with the name on that side, and let go it fills the page. */
export function Drop({aim,armed,veil}:{aim:Aim;armed:boolean;veil:Animated.Value}){
 const {width,height}=useWindowDimensions(),{y,ball}=middle(height),way=ways[aim],whole=Math.hypot(width,height),up=aim==='record';
 const follow=[{translateX:pulled.x},{translateY:pulled.y}];
 // Beside him there is what is left between him and the edge of the screen. Above him there is all the room it wants.
 const room=width/2-ball/2-40-20,place=up?{left:16,right:16,top:y-ball/2-48-98}:{width:room,top:y-26,...(aim==='script'?{left:14}:{right:14})};
 // It is the word on the page (JustHim) that grows, so it starts exactly on it, at its size.
 const from=up?{x:0,y:height<700?51:61,size:20/54}:{x:aim==='script'?4.6:-5.2,y:-2,size:20/32},grow=(a:number,b:number)=>flood.interpolate({inputRange:[0,1],outputRange:[a,b],extrapolate:'clamp'});
 return <Paper><Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:'absolute',inset:0,overflow:'hidden',opacity:veil}}>
  <Animated.View style={{position:'absolute',left:width/2,top:y,width:0,height:0,transform:[...follow,{rotate:turned[aim]},{scale:flood.interpolate({inputRange:[0,1,2],outputRange:[0.22,1,1.2]})}]}}>
   {drop.map(({x,r})=><View key={x} style={{position:'absolute',left:x-r,top:-r,width:r*2,height:r*2,borderRadius:r,backgroundColor:way.colour}}/>)}
  </Animated.View>
  <Animated.View style={{position:'absolute',left:width/2-whole,top:y-whole,width:whole*2,height:whole*2,borderRadius:whole,backgroundColor:way.colour,transform:[...follow,{scale:flood.interpolate({inputRange:[0,1,2],outputRange:[(ball/2-6)/whole,(ball/2-6)/whole,1]})}]}}/>
  <Animated.View style={{position:'absolute',...place,alignItems:'center',opacity:Animated.multiply(flood.interpolate({inputRange:[0.018,0.021],outputRange:[0,1],extrapolate:'clamp'}),veil.interpolate({inputRange:[0.65,1],outputRange:[0,1],extrapolate:'clamp'})),transform:[{translateX:grow(from.x,0)},{translateY:grow(from.y,0)},{scale:grow(from.size,1)}]}}>
   <Text maxFontSizeMultiplier={1} numberOfLines={1} adjustsFontSizeToFit style={up?{fontSize:54,lineHeight:62,fontWeight:'800',letterSpacing:-2.4}:{fontSize:32,lineHeight:44,fontWeight:'800',letterSpacing:-1.44}}>{aim}</Text>
   <Animated.View style={{opacity:flood.interpolate({inputRange:[1,1.15],outputRange:[1,0],extrapolate:'clamp'})}}><Text maxFontSizeMultiplier={1.2} style={{fontSize:20,lineHeight:26,fontWeight:'700',letterSpacing:-0.6,opacity:armed?1:0}}>let go</Text></Animated.View>
  </Animated.View>
 </Animated.View></Paper>;
}
