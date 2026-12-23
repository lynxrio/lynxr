import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Animated,Easing,Modal,Pressable,ScrollView,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {SymbolViewProps} from 'expo-symbols';
import {settle,useReducedMotion} from '../motion';
import {LynxrGuy,floating} from '../preview/LynxrGuy';
import {desktop} from '../theme';
import {Button,Icon,Press,Text,color,styles} from '../ui';
import {lift} from './Arrive';
import {Blob,reach} from './Blob';
import {whole} from './look';
// The same float he had in the corner, so he never jumps as this opens over him.
const float={lift},you=[0,0] as const;
export type SpillRow={label:string;detail:string;icon:SymbolViewProps['name'];onPress:()=>void};
const gather=Easing.bezier(0.45,0,0.2,1),pour=Easing.bezier(0.5,0,0.16,1),drain=Easing.bezier(0.5,0,0.2,1);
/**
 * The blob in the corner floods the page, and the page it makes is the menu. Closing drains it back into the same blob.
 * When the blob is him, the pink pours out of his cheeks instead, and his white draws together into a ball standing on it. `glow` is his blush.
 * `at` is where the guy stands, measured from the corner of the screen. `leaving` means a choice opened a new page underneath: fade away to it.
 */
export function Spill({title,rows,busy,leaving,note,blob,guy,at,glow,under,closed}:{glow:Animated.Value;/** The blob this opened over. It steps aside once it is covered, so there are never two of him. */under:Animated.Value;title:string;rows:SpillRow[];busy:boolean;leaving:boolean;note?:ReactNode;blob:number;guy:number;at:{right:number;bottom:number};closed:()=>void}){
 const reduced=useReducedMotion(),{width,height}=useWindowDimensions(),{top}=useSafeAreaInsets();
 const spill=useRef(new Animated.Value(0)).current,ball=useRef(new Animated.Value(0)).current,show=useRef(new Animated.Value(0)).current,veil=useRef(new Animated.Value(0)).current,[closing,setClosing]=useState(false);
 // Far enough for the shallowest dip in its edge to clear the opposite corner.
 useEffect(()=>()=>under.setValue(1),[under]);
 const flood=Math.hypot(width-(whole?at.right:0),height-(whole?at.bottom:0))/(blob*0.3);
 // Round and small inside him first. It only comes loose once it is big enough that the far sides of it are off the screen.
 const seed=0.3,out=0.14,loosened=out+(1-out)*(1.4-seed)/(flood-seed),small=guy/(blob*reach*2),span=(a:number,b:number)=>({inputRange:[0,1],outputRange:[a,b]});
 const go=(v:Animated.Value,toValue:number,duration:number,easing=settle,delay=0)=>Animated.timing(v,{toValue,duration,delay,easing,useNativeDriver:true});
 useEffect(()=>{
  if(reduced){spill.setValue(1);ball.setValue(1);glow.stopAnimation();show.setValue(1);const a=Animated.parallel([go(veil,1,200),go(glow,0,200)]);a.start();return()=>a.stop();}
  glow.stopAnimation();
  // The menu has to arrive whatever happens to the blush, so one being interrupted never stops the rest.
  const a=Animated.parallel([...(whole?[Animated.sequence([go(glow,1,90),go(glow,2,360,Easing.inOut(Easing.quad))]),go(ball,1,520,gather,90)]:[]),go(spill,1,820,pour),go(show,1,520,Easing.linear,380)],{stopTogether:false});
  // His first frame here is drawn before his edge catches up with the moving one underneath, so it is never shown.
  let frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{veil.setValue(1);if(whole)under.setValue(0);a.start();});});
  return()=>{cancelAnimationFrame(frame);a.stop();};
 },[reduced,spill,ball,glow,show,veil,under]);
 useEffect(()=>{if(leaving)go(veil,0,240,settle,120).start(()=>{glow.setValue(0);closed();});},[leaving]);
 function close(){
  if(closing||busy||leaving)return;setClosing(true);
  if(reduced){glow.setValue(0);go(veil,0,200).start(closed);return;}
  spill.stopAnimation();show.stopAnimation();ball.stopAnimation();glow.stopAnimation();
  Animated.parallel([go(show,0,160,Easing.linear),go(spill,0,620,drain,60),
   ...(whole?[go(ball,0,360,gather,270),Animated.sequence([Animated.timing(glow,{toValue:2,duration:0,useNativeDriver:true}),go(glow,1,330,Easing.out(Easing.quad),120)])]:[])],{stopTogether:false}).start(()=>{under.setValue(1);veil.setValue(0);closed();
   // Still a little pink when it is all back inside, and then it passes.
   if(whole)go(glow,0,520,Easing.out(Easing.quad)).start();});
 }
 const off=busy||closing||leaving;
 // Each row arrives just after the one above it.
 const enter=(i:number)=>{const start=i*0.12,range=[start,start+0.4];return {opacity:show.interpolate({inputRange:range,outputRange:[0,1],extrapolate:'clamp'}),transform:[{translateY:show.interpolate({inputRange:range,outputRange:[reduced?0:18,0],extrapolate:'clamp',easing:settle})}]};};
 return <Modal transparent animationType="none" onRequestClose={close}>
  <Animated.View accessibilityViewIsModal onAccessibilityEscape={close} style={{flex:1,overflow:'hidden',opacity:veil}}>
   {whole?<View pointerEvents="none" style={{position:'absolute',right:at.right-blob/2,bottom:at.bottom-blob/2,width:blob,height:blob}}>
    <Animated.View style={{position:'absolute',transform:[{scale:spill.interpolate({inputRange:[0,out,1],outputRange:[0,seed,flood]})}]}}><Blob size={blob} spill={spill} loose={spill.interpolate({inputRange:[0,out,loosened,1],outputRange:[0,0,1,1]})} tint={desktop.gum} lit={false}/></Animated.View>
    {/* His white, from the whole corner down to just him. It starts as the exact shape of the blob underneath. */}
    <Animated.View style={{position:'absolute',transform:[{translateX:ball.interpolate(span(at.right,0))},{translateY:Animated.add(ball.interpolate(span(at.bottom,0)),Animated.multiply(floating(lift,guy),ball))},{scale:ball.interpolate(span(1,small))}]}}><Blob size={blob} loose={ball.interpolate({inputRange:[0,0.45,1],outputRange:[1,0,0]})}/></Animated.View>
   </View>:<Animated.View pointerEvents="none" style={{position:'absolute',right:-blob/2,bottom:-blob/2,transform:[{scale:spill.interpolate({inputRange:[0,1],outputRange:[1,flood]})}]}}><Blob size={blob} spill={spill} tint={desktop.gum}/></Animated.View>}
   <View style={{flex:1,paddingTop:top+10}}>
    <Animated.View style={[{flexDirection:'row',alignItems:'center',paddingLeft:22,paddingRight:8,gap:8},enter(0)]}><Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={[styles.h1,{flex:1}]}>{title}</Text><Button quiet compact label="Close" disabled={off} onPress={close}/></Animated.View>
    <ScrollView style={{flex:1}} contentContainerStyle={{flexGrow:1,paddingHorizontal:22,paddingTop:12,paddingBottom:at.bottom+guy/2+20}}>
     {note&&<View style={{borderRadius:20,paddingHorizontal:16,paddingVertical:12,marginBottom:8,backgroundColor:color.bg}}>{note}</View>}
     {rows.map((r,i)=><Animated.View key={r.label} style={[{flexGrow:1,maxHeight:132,borderBottomWidth:i<rows.length-1?1:0,borderBottomColor:'rgba(20,20,18,.18)'},enter(i+1)]}>
      <Pressable accessibilityRole="button" accessibilityLabel={r.label} accessibilityHint={r.detail} accessibilityState={{disabled:off}} disabled={off} onPress={r.onPress} style={({pressed})=>({flexGrow:1,minHeight:84,paddingVertical:14,flexDirection:'row',alignItems:'center',gap:18,opacity:pressed?0.55:1})}>
       <Icon name={r.icon} fallback="›" size={26} tint={color.ink}/>
       <View style={{flex:1,gap:3}}><Text style={styles.h2}>{r.label}</Text><Text style={[styles.dim,{color:color.ink}]}>{r.detail}</Text></View>
      </Pressable>
     </Animated.View>)}
    </ScrollView>
   </View>
   <Press accessibilityRole="button" accessibilityLabel="Close" disabled={off} onPress={close} style={{position:'absolute',right:at.right-guy/2,bottom:at.bottom-guy/2,width:guy,height:guy}}><LynxrGuy size={guy} melt={whole?{body:ball.interpolate({inputRange:[0,0.8,1],outputRange:[0,0,1]}),eyes:ball.interpolate(span(1.25,1))}:undefined} glow={whole?glow:undefined} gaze={closing?you:null} alive parts={float}/></Press>
  </Animated.View>
 </Modal>;
}
