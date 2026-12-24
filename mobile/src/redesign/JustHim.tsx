import type {ReactNode} from 'react';
import {Animated,Pressable,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Icon,Text,color,styles} from '../ui';
import {Emerge,middle} from './Arrive';
import {flood,pulled,send,ways,type Aim} from './ways';
const loud=(size:number)=>({fontSize:size,lineHeight:size*1.2,fontWeight:'800',letterSpacing:-0.045*size} as const);
// The words around him go as soon as he is pulled, and the rest once the colour fills the page.
const near={opacity:flood.interpolate({inputRange:[0.02,0.12],outputRange:[1,0],extrapolate:'clamp'})};
const full={opacity:flood.interpolate({inputRange:[1,1.4],outputRange:[1,0],extrapolate:'clamp'})};
// The one he goes to is taken over by the same word in the colour (Drop), from the first point he moves, so there are never two of it.
const mine={
 script:{opacity:pulled.x.interpolate({inputRange:[-0.8,-0.7],outputRange:[0,1],extrapolate:'clamp'})},
 editor:{opacity:pulled.x.interpolate({inputRange:[0.7,0.8],outputRange:[1,0],extrapolate:'clamp'})},
 record:{opacity:pulled.y.interpolate({inputRange:[-1.1,-1],outputRange:[0,1],extrapolate:'clamp'})},
};
// No pressed look: a tap goes straight into the move, and a dim first read as a stutter.
function Word({aim,arrow}:{aim:Aim;arrow:'up'|'left'|'right'}){
 return <Pressable accessibilityRole="button" accessibilityLabel={aim} accessibilityHint={ways[aim].hint} hitSlop={6} onPress={()=>send(aim)} style={{minWidth:64,minHeight:48,alignItems:'center',justifyContent:'center',gap:arrow==='up'?3:9,flexDirection:arrow==='up'?'column-reverse':arrow==='left'?'row-reverse':'row'}}>
  <Icon name={`chevron.${arrow}`} fallback={arrow==='up'?'⌃':arrow==='left'?'‹':'›'} size={12} tint={color.dim}/>
  <Animated.View style={mine[aim]}><Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={loud(20)}>{aim}</Text></Animated.View>
 </Pressable>;
}
/** Home: who it is for, what to do next and what they have made, then lynxr by the thumb with a word for each way he can go. He himself is drawn above the pages (BottomCreatorBar), so he can walk between them. */
export function JustHim({name,children}:{name:string|null;children?:ReactNode}){
 const {width,height}=useWindowDimensions(),{top}=useSafeAreaInsets(),{y,ball}=middle(height),side=(width-ball)/2,short=height<700;
 return <Animated.View style={[{flex:1},full]}>
  <View style={{paddingTop:top+(short?4:12),paddingHorizontal:18,gap:short?12:16}}>
   {name!==null&&<Emerge style={{paddingHorizontal:4}}><Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={[styles.h1,{fontSize:34,lineHeight:42}]}>hey, <Text style={[styles.h1,{fontSize:34,lineHeight:42}]}>{name}</Text></Text></Emerge>}
   {children}
  </View>
  <Animated.View pointerEvents="box-none" style={[{position:'absolute',inset:0},near]}>
   <Emerge style={{position:'absolute',left:side,width:ball,top:y-ball/2-(short?52:62),alignItems:'center'}}><Word aim="record" arrow="up"/></Emerge>
   {/* Level with his eyes, their arrows between him and them. */}
   <Emerge style={{position:'absolute',left:0,width:side,top:y-24,alignItems:'center'}}><Word aim="script" arrow="left"/></Emerge>
   <Emerge style={{position:'absolute',right:0,width:side,top:y-24,alignItems:'center'}}><Word aim="editor" arrow="right"/></Emerge>
  </Animated.View>
 </Animated.View>;
}
