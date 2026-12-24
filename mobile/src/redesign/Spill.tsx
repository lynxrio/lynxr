import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Animated,Easing,Modal,Pressable,ScrollView,Text as NativeText,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Drawn,Drip,Ground,Pixels,Slab,shades,type Picture,type Tone} from '../blocks/blocks';
import {Takeover} from '../blocks/Takeover';
import {haptic} from '../haptics';
import {settle,useReducedMotion} from '../motion';
import {LynxrGuy,floating} from '../preview/LynxrGuy';
import {desktop} from '../theme';
import {Press,color} from '../ui';
import {lift} from './Arrive';
import {Blob,reach} from './Blob';
import {melt,whole} from './look';
// The same float he had in the corner, so he never jumps as this opens over him.
const float={lift},you=[0,0] as const;
/** One thing you can do, as a layer of its own ground. `show` is what is waiting there. */
export type Layer={label:string;detail:string;tone:Tone;picture:Picture;show?:ReactNode;onPress:()=>void};
const gather=Easing.bezier(0.45,0,0.2,1),pour=Easing.bezier(0.5,0,0.3,1),drain=Easing.bezier(0.5,0,0.2,1);
/**
 * Creative mode. Pink blocks take over the page from where he stands while his white draws together into a ball on top of them.
 * What they leave behind is the four layers of making a video. Closing runs it all backwards.
 * `at` is where the guy stands, measured from the corner of the screen. `leaving` means a page opened underneath: the layers fade straight off it.
 */
export function Spill({layers,busy,leaving,note,blob,guy,at,under,again,closed}:{/** The blob this opened over. It steps aside once it is covered, so there are never two of him. */under:Animated.Value;/** Back from a page they picked here: it is simply still open. */again:boolean;layers:Layer[];busy:boolean;leaving:boolean;note?:ReactNode;blob:number;guy:number;at:{right:number;bottom:number};closed:()=>void}){
 const reduced=useReducedMotion(),{width,height}=useWindowDimensions(),{top,bottom}=useSafeAreaInsets(),value=(v:number)=>useRef(new Animated.Value(v)).current;
 const fill=value(0),ball=value(0),show=value(0),veil=value(0),[closing,setClosing]=useState(false);
 useEffect(()=>()=>under.setValue(1),[under]);
 const small=guy/(blob*reach*2),span=(a:number,b:number)=>({inputRange:[0,1],outputRange:[a,b]});
 // In the corner he peeks in. Here he is a whole ball, so he comes clear of the edges.
 const clear=[{translateX:ball.interpolate(span(0,-12))},{translateY:ball.interpolate(span(0,-12))}];
 const go=(v:Animated.Value,toValue:number,duration:number,easing=settle,delay=0)=>Animated.timing(v,{toValue,duration,delay,easing,useNativeDriver:true});
 useEffect(()=>{
  if(reduced||again){fill.setValue(1);ball.setValue(1);show.setValue(1);const a=go(veil,1,again?90:200);a.start(()=>{if(whole)under.setValue(0);});return()=>a.stop();}
  const a=Animated.parallel([...(whole?[go(ball,1,520,gather,40)]:[]),go(fill,1,860,pour),go(show,1,720,Easing.linear,640)],{stopTogether:false});
  const beats=layers.map((_,i)=>setTimeout(()=>haptic('tick'),820+i*110));
  // His first frame here is drawn before his edge catches up with the moving one underneath, so it is never shown.
  let frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{veil.setValue(1);if(whole)under.setValue(0);a.start();});});
  return()=>{cancelAnimationFrame(frame);beats.forEach(clearTimeout);a.stop();};
 },[reduced]);
 useEffect(()=>{
  if(!leaving)return;
  // Just long enough for the new page to be there before it is seen. No pink and nothing empty in between.
  go(veil,0,180,settle,110).start(closed);
 },[leaving]);
 function close(){
  if(closing||busy||leaving)return;setClosing(true);
  if(reduced){go(veil,0,200).start(closed);return;}
  [fill,show,ball].forEach(v=>v.stopAnimation());
  Animated.parallel([go(show,0,180,Easing.linear),go(fill,0,640,drain,90),
   ...(whole?[go(ball,0,360,gather,300)]:[])],{stopTogether:false}).start(()=>{under.setValue(1);veil.setValue(0);closed();});
 }
 const off=busy||closing||leaving;
 // Each layer comes up from below and stops on the one before it.
 const enter=(i:number)=>{const start=i*0.15,range=[start,start+0.4];return {opacity:show.interpolate({inputRange:[start,start+0.08],outputRange:[0,1],extrapolate:'clamp'}),transform:[{translateY:show.interpolate({inputRange:range,outputRange:[reduced?0:90,0],extrapolate:'clamp',easing:settle})}]};};
 return <Modal transparent animationType="none" onRequestClose={close}>
  <Animated.View accessibilityViewIsModal onAccessibilityEscape={close} style={{flex:1,overflow:'hidden',opacity:veil}}>
   {reduced?<View pointerEvents="none" style={{position:'absolute',inset:0,backgroundColor:desktop.gum}}/>:<Takeover width={width} height={height} x={width-at.right} y={height-at.bottom} fill={fill}/>}
   <View style={{flex:1}}>
    <Animated.View style={[{paddingTop:top+4,height:top+100},enter(0)]}>
     <View pointerEvents="none" style={{position:'absolute',right:30,top:top+58}}><CloudPicture/></View>
     <View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:22,gap:14}}>
      <Press accessibilityRole="button" accessibilityLabel="Close creative mode" disabled={off} hitSlop={8} onPress={close} style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}><Slab kind="secondary"/><Drawn name="shut" size={24}/></Press>
      <Pixels accessibilityRole="header" adjustsFontSizeToFit size={40} shade="#4d1230" style={{flex:1}}>Creative mode</Pixels>
     </View>
    </Animated.View>
    <ScrollView bounces={false} style={{flex:1}} contentContainerStyle={{flexGrow:1}}>
     {note&&<View style={{padding:16,backgroundColor:color.bg}}>{note}</View>}
     {layers.map((l,i)=><Animated.View key={l.label} style={[{flexGrow:i===layers.length-1?1.15:1,flexBasis:0,minHeight:118,zIndex:layers.length-i},enter(i+1)]}>
      {/* The last one runs on below, so nothing shows under it while it is still coming up. */}
      <View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:i===layers.length-1?-100:0}}><Ground fill={l.tone} shift={i*36+12}/></View>
      <Pressable accessibilityRole="button" accessibilityLabel={l.label} accessibilityHint={l.detail} accessibilityState={{disabled:off}} disabled={off} onPress={()=>{haptic('tap');l.onPress();}} style={({pressed})=>({flex:1,flexDirection:'row',alignItems:'center',gap:18,paddingLeft:24,paddingRight:22,paddingTop:14,paddingBottom:i===layers.length-1?bottom:0,backgroundColor:pressed?'rgba(255,253,251,.14)':'transparent'})}>
       <Drawn name={l.picture} size={48}/>
       <View style={{flex:1,gap:4}}><Pixels size={50} shade={shades[l.tone]}>{l.label}</Pixels><NativeText numberOfLines={2} style={{color:desktop.bg,fontSize:16,lineHeight:21,fontWeight:'500',textTransform:'lowercase',textShadowColor:shades[l.tone],textShadowRadius:3,paddingRight:i===layers.length-1?guy:0}}>{l.detail}</NativeText></View>
       {l.show}
      </Pressable>
      <Drip of={i?layers[i-1]!.tone as 'coal'|'ice'|'gold':'gum'} style={{top:0}}/>
     </Animated.View>)}
    </ScrollView>
   </View>
   {whole&&<Animated.View pointerEvents="none" style={{position:'absolute',right:at.right-blob/2,bottom:at.bottom-blob/2,width:blob,height:blob}}>
    {/* His white, from the whole blob down to just him. It starts as the exact shape of the blob underneath. */}
    <Animated.View style={{position:'absolute',transform:[...clear,{translateY:Animated.multiply(floating(lift,guy),ball)},{scale:ball.interpolate(span(1,small))}]}}><Blob size={blob} loose={ball.interpolate({inputRange:[0,0.45,1],outputRange:[1,0,0]})}/></Animated.View>
   </Animated.View>}
   <Animated.View style={{position:'absolute',right:at.right-guy/2,bottom:at.bottom-guy/2,width:guy,height:guy,transform:clear}}><Press accessibilityRole="button" accessibilityLabel="Close" disabled={off} onPress={close} style={{flex:1}}><LynxrGuy size={guy} melt={whole?{body:ball.interpolate({inputRange:[0,0.8,1],outputRange:[0,0,1]}),eyes:ball.interpolate(span(melt!.eyes,1)),shift:ball.interpolate(span(melt!.shift,0))}:undefined} gaze={closing?you:null} alive parts={float}/></Press></Animated.View>
  </Animated.View>
 </Modal>;
}
const CloudPicture=()=><Animated.Image source={require('../../assets/block/cloud.png')} fadeDuration={0} style={{width:84,height:21}}/>;
