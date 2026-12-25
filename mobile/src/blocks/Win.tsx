import {useEffect,useRef} from 'react';
import {AccessibilityInfo,Animated,Easing,Modal,Pressable,Text as NativeText,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {thud} from '../haptics';
import {settle,spring,useReducedMotion} from '../motion';
import {desktop} from '../theme';
import {Drawn,Ground,Pixels} from './blocks';
import {inBlocks} from './on';
import {LynxrGuy} from '../preview/LynxrGuy';
const tints=[desktop.gum,'#ff9ac6','#f4d23c','#79bdff','#1b1a18'],bits=Array.from({length:22},(_,i)=>{const turn=i/22*Math.PI*2+(i%3)*0.2,far=90+(i*37)%90;return {x:Math.cos(turn)*far*1.3,y:Math.sin(turn)*far*0.7+30,size:i%3?9:15,tint:tints[i%tints.length]!};});
/** Something real got finished: a sign drops from the top of the screen, stays long enough to read, and goes back up. A tap sends it off early. */
export function Win({title,detail,closed}:{title:string;detail:string;closed:()=>void}){
 const reduced=useReducedMotion(),{width}=useWindowDimensions(),{top}=useSafeAreaInsets(),fall=useRef(new Animated.Value(0)).current,burst=useRef(new Animated.Value(0)).current,gone=useRef(false),end=useRef(closed);end.current=closed;
 const away=()=>{if(gone.current)return;gone.current=true;Animated.timing(fall,{toValue:0,duration:reduced?160:300,easing:settle,useNativeDriver:true}).start(()=>end.current());};
 useEffect(()=>{
  AccessibilityInfo.announceForAccessibility(`${title}. ${detail}`);
  Animated.timing(fall,{toValue:1,duration:reduced?200:460,easing:reduced?settle:spring,useNativeDriver:true}).start();
  const land=setTimeout(()=>{thud(0.8,'stop');if(!reduced)Animated.timing(burst,{toValue:1,duration:760,easing:Easing.out(Easing.cubic),useNativeDriver:true}).start();},260),t=setTimeout(away,3600);
  return()=>{clearTimeout(land);clearTimeout(t);};
 },[]);
 return <Modal transparent animationType="none" onRequestClose={away}><Pressable accessible={false} onPress={away} style={{flex:1}}>
  <View pointerEvents="none" style={{position:'absolute',left:width/2,top:top+50}}>{bits.map((b,i)=><Animated.View key={i} style={{position:'absolute',width:b.size,height:b.size,borderRadius:inBlocks?0:b.size/2,backgroundColor:b.tint,opacity:burst.interpolate({inputRange:[0,0.05,0.7,1],outputRange:[0,1,1,0]}),transform:[{translateX:burst.interpolate({inputRange:[0,1],outputRange:[0,b.x]})},{translateY:burst.interpolate({inputRange:[0,1],outputRange:[0,b.y]})}]}}/>)}</View>
  <Animated.View accessible accessibilityRole="alert" accessibilityLabel={`${title}. ${detail}`} style={{position:'absolute',left:16,right:16,top:top+6,height:88,...(inBlocks?{padding:3,backgroundColor:desktop.text}:{borderRadius:30,backgroundColor:desktop.bg,boxShadow:'0px 12px 36px rgba(30,27,24,.2)'}),opacity:reduced?fall:1,transform:[{translateY:reduced?0:fall.interpolate({inputRange:[0,1],outputRange:[-(top+110),0]})}]}}>
   {!inBlocks?<View style={{flex:1,flexDirection:'row',alignItems:'center',gap:14,paddingHorizontal:18}}><LynxrGuy size={52}/><View style={{flex:1,gap:2}}><NativeText numberOfLines={1} style={{color:desktop.text,fontSize:21,fontWeight:'700',letterSpacing:-0.4,textTransform:'lowercase'}}>{title}</NativeText><NativeText numberOfLines={1} style={{color:desktop.muted,fontSize:15,fontWeight:'500',textTransform:'lowercase'}}>{detail}</NativeText></View></View>:<View style={{flex:1,padding:4,backgroundColor:'#ff9ac6'}}><View style={{flex:1,flexDirection:'row',alignItems:'center',gap:14,paddingHorizontal:14,overflow:'hidden'}}><Ground fill="coal"/><Drawn name="trophy" size={48}/>
    <View style={{flex:1,gap:2}}><Pixels adjustsFontSizeToFit size={30} tint="#f4d23c" shade="#5a4708">{title}</Pixels><NativeText numberOfLines={1} style={{color:desktop.bg,fontSize:15,fontWeight:'500',textTransform:'lowercase'}}>{detail}</NativeText></View>
   </View></View>}
  </Animated.View>
 </Pressable></Modal>;
}
