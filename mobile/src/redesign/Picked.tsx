import {useEffect,useRef} from 'react';
import {Animated,View} from 'react-native';
import {settle,spring,useReducedMotion} from '../motion';
import {linkName} from '../pasted';
import {LynxrGuy} from '../preview/LynxrGuy';
import {desktop} from '../theme';
import {Icon,Text,styles} from '../ui';
import {Thumb} from './Poster';
import {tint} from './StreakGrid';
const beside=[-1,-0.1] as const,native={useNativeDriver:true,isInteraction:false} as const;
/** The video they pasted, held up beside lynxr, who is looking at it. When it is `going`, he takes it in. */
export function Picked({url,going=false}:{url:string;going?:boolean}){
 const reduced=useReducedMotion(),drop=useRef(new Animated.Value(0)).current,eat=useRef(new Animated.Value(going?1:0)).current,{from,who,short}=linkName(url);
 useEffect(()=>{drop.setValue(0);const a=Animated.timing(drop,{toValue:1,duration:reduced?0:460,easing:spring,...native});a.start();return()=>a.stop();},[url,reduced,drop]);
 useEffect(()=>{const a=Animated.timing(eat,{toValue:going?1:0,duration:reduced?0:420,easing:settle,...native});a.start();return()=>a.stop();},[going,reduced,eat]);
 return <View accessible accessibilityLabel={`Your ${from} video${who?` from ${who}`:''}`} style={{alignItems:'center',gap:14}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
   <Animated.View style={{width:68,height:96,borderRadius:16,borderWidth:3,borderColor:desktop.bg,backgroundColor:tint[from],alignItems:'center',justifyContent:'center',boxShadow:desktop.shadowCard,zIndex:1,
    opacity:Animated.multiply(drop,eat.interpolate({inputRange:[0,0.7,1],outputRange:[1,1,0]})),transform:[{translateY:drop.interpolate({inputRange:[0,1],outputRange:[-40,0]})},{translateX:eat.interpolate({inputRange:[0,1],outputRange:[0,93]})},{rotate:'-4deg'},{scale:eat.interpolate({inputRange:[0,1],outputRange:[1,0.2]})}]}}>
    <View style={{position:'absolute',inset:0,borderRadius:13,overflow:'hidden',alignItems:'center',justifyContent:'center'}}><Thumb of={{url,from,who,cover:null}}><Icon name="play.fill" fallback="▶" size={22}/></Thumb></View>
   </Animated.View>
   {/* Once he has it, he is in the middle on his own. */}
   <Animated.View style={{transform:[{translateX:eat.interpolate({inputRange:[0,1],outputRange:[0,-40]})},{scale:eat.interpolate({inputRange:[0,0.6,0.85,1],outputRange:[1,1,1.12,1]})}]}}><LynxrGuy size={94} gaze={going?null:beside}/></Animated.View>
  </View>
  <View style={{alignItems:'center',gap:2}}>
   <Text own style={styles.h2}>{who??`${from} video`}</Text>
   <Text own numberOfLines={1} style={[styles.dim,{maxWidth:300}]}>{short}</Text>
  </View>
 </View>;
}
