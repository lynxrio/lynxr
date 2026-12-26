import {useEffect,useRef} from 'react';
import {Animated,StyleSheet,View,useColorScheme,useWindowDimensions} from 'react-native';
import {useSegments} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {settle} from '../motion';
import {LynxrGuy} from '../preview/LynxrGuy';
import {centre,corner,endOpening,faceIn,leaveCorner,useOpening,useTurn,wide} from './Arrive';
import {Blob} from './Blob';
import {melt} from './look';
import {MemeBlob,useMeme} from './MemeBlob';
const ahead=[[0,0]] as const;
/** The loading screen: the whole screen is him, so it is white with his eyes in the middle, exactly where the bottom bar will have them.
 * At night that would be a white flash in a dark room, so there he is a white ball in the middle instead. */
export function Opening(){
 const turn=useTurn(),signingUp=(useSegments() as string[]).includes('onboarding');
 useEffect(()=>{if(signingUp)leaveCorner();},[signingUp,turn]);
 return turn==='over'?null:<Eyes/>;
}
function Eyes(){
 const inset=useSafeAreaInsets().bottom,{width,height}=useWindowDimensions(),{blob,guy,right,bottom}=corner(inset),{far,up}=centre(width,height,inset),leaving=useTurn()==='leaving',stay=useRef(new Animated.Value(1)).current;
 const meme=useMeme(null,false),box=Math.ceil(right+blob/2),tall=Math.ceil(bottom+blob/2),night=useColorScheme()==='dark';
 useOpening();
 useEffect(()=>{if(!leaving)return;const a=Animated.timing(stay,{toValue:0,duration:260,easing:settle,useNativeDriver:true});a.start(({finished})=>{if(finished)endOpening();});return()=>a.stop();},[leaving,stay]);
 return <Animated.View pointerEvents="none" accessible={false} accessibilityElementsHidden style={[StyleSheet.absoluteFill,{opacity:stay}]}>
  {/* Popping in is part of this one size: iOS goes soft on his eyes when something inside here changes size. */}
  <Animated.View style={{position:'absolute',right:0,bottom:0,width:box,height:tall,transformOrigin:[box-right,tall-bottom,0],transform:[{translateX:far},{translateY:up},{scale:Animated.multiply(faceIn,wide)}]}}>
   {night&&<Animated.View style={{position:'absolute',right:right-blob/2,bottom:bottom-blob/2,opacity:meme.under}}><Blob size={blob}/></Animated.View>}
   <View style={{position:'absolute',right:0,bottom:0}}><MemeBlob at={meme.at} morph={meme.morph} size={blob} guy={{right,bottom}}/></View>
   <View style={{position:'absolute',right:right-guy/2,bottom:bottom-guy/2}}><LynxrGuy size={guy} melt={melt&&{...melt,shift:0}} alive looks={ahead} parts={meme.parts}/></View>
  </Animated.View>
 </Animated.View>;
}
