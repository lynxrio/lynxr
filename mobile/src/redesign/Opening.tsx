import {useEffect,useRef} from 'react';
import {Animated,StyleSheet,View} from 'react-native';
import {useSegments} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {settle} from '../motion';
import {LynxrGuy} from '../preview/LynxrGuy';
import {blobIn,corner,endOpening,faceIn,leaveCorner,useOpening,useTurn} from './Arrive';
import {Blob} from './Blob';
import {melt} from './look';
import {MemeBlob,useMeme} from './MemeBlob';
const ahead=[[0,0]] as const;
/** The loading screen: the real blob with the guy on it, in the corner where the bottom bar will have them. */
export function Opening(){
 const turn=useTurn(),signingUp=(useSegments() as string[]).includes('onboarding');
 useEffect(()=>{if(signingUp)leaveCorner();},[signingUp,turn]);
 return turn==='over'?null:<Corner/>;
}
function Corner(){
 const {blob,guy,right,bottom}=corner(useSafeAreaInsets().bottom),leaving=useTurn()==='leaving',stay=useRef(new Animated.Value(1)).current;
 const meme=useMeme(null,false);
 useOpening();
 useEffect(()=>{if(!leaving)return;const a=Animated.timing(stay,{toValue:0,duration:260,easing:settle,useNativeDriver:true});a.start(({finished})=>{if(finished)endOpening();});return()=>a.stop();},[leaving,stay]);
 return <Animated.View pointerEvents="none" accessible={false} accessibilityElementsHidden style={[StyleSheet.absoluteFill,{opacity:stay}]}>
  <Animated.View style={{position:'absolute',right:-blob/2,bottom:-blob/2,transform:[{scale:meme.under}]}}><Blob size={blob} pour={blobIn}/></Animated.View>
  <View style={{position:'absolute',right:0,bottom:0}}><MemeBlob at={meme.at} morph={meme.morph} size={blob} guy={{size:guy,right,bottom}}/></View>
  <View style={{position:'absolute',right:right-guy/2,bottom:bottom-guy/2}}><Animated.View style={{transform:[{scale:faceIn}]}}><LynxrGuy size={guy} melt={melt} alive looks={ahead} parts={meme.parts}/></Animated.View></View>
 </Animated.View>;
}
