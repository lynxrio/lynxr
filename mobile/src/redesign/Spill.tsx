import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Animated,Easing,Modal,Pressable,ScrollView,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {SymbolViewProps} from 'expo-symbols';
import {settle,useReducedMotion} from '../motion';
import {LynxrGuy} from '../preview/LynxrGuy';
import {Button,Icon,Press,Text,color,styles} from '../ui';
import {Blob} from './Blob';
export type SpillRow={label:string;detail:string;icon:SymbolViewProps['name'];onPress:()=>void};
const pour=Easing.bezier(0.5,0,0.16,1),drain=Easing.bezier(0.5,0,0.2,1);
/**
 * The blob in the corner floods the page, and the page it makes is the menu. Closing drains it back into the same blob.
 * `at` is where the guy stands, measured from the corner of the screen. `leaving` means a choice opened a new page underneath: fade away to it.
 */
export function Spill({title,rows,busy,leaving,note,blob,guy,at,closed}:{title:string;rows:SpillRow[];busy:boolean;leaving:boolean;note?:ReactNode;blob:number;guy:number;at:{right:number;bottom:number};closed:()=>void}){
 const reduced=useReducedMotion(),{width,height}=useWindowDimensions(),{top}=useSafeAreaInsets();
 const spill=useRef(new Animated.Value(0)).current,show=useRef(new Animated.Value(0)).current,veil=useRef(new Animated.Value(reduced?0:1)).current,[closing,setClosing]=useState(false);
 // Far enough for the shallowest dip in its edge to clear the opposite corner.
 const flood=Math.hypot(width,height)/(blob*0.3);
 const go=(v:Animated.Value,toValue:number,duration:number,easing=settle,delay=0)=>Animated.timing(v,{toValue,duration,delay,easing,useNativeDriver:true});
 useEffect(()=>{
  if(reduced){spill.setValue(1);show.setValue(1);const a=go(veil,1,200);a.start();return()=>a.stop();}
  const a=Animated.parallel([go(spill,1,820,pour),go(show,1,520,Easing.linear,380)]);a.start();return()=>a.stop();
 },[reduced,spill,show,veil]);
 useEffect(()=>{if(leaving)go(veil,0,240,settle,120).start(closed);},[leaving]);
 function close(){
  if(closing||busy||leaving)return;setClosing(true);
  if(reduced){go(veil,0,200).start(closed);return;}
  spill.stopAnimation();show.stopAnimation();
  Animated.parallel([go(show,0,160,Easing.linear),go(spill,0,620,drain,60)]).start(closed);
 }
 const off=busy||closing||leaving;
 // Each row arrives just after the one above it.
 const enter=(i:number)=>{const start=i*0.12,range=[start,start+0.4];return {opacity:show.interpolate({inputRange:range,outputRange:[0,1],extrapolate:'clamp'}),transform:[{translateY:show.interpolate({inputRange:range,outputRange:[reduced?0:18,0],extrapolate:'clamp',easing:settle})}]};};
 return <Modal transparent animationType="none" onRequestClose={close}>
  <Animated.View accessibilityViewIsModal onAccessibilityEscape={close} style={{flex:1,overflow:'hidden',opacity:veil}}>
   <Animated.View pointerEvents="none" style={{position:'absolute',right:-blob/2,bottom:-blob/2,transform:[{scale:spill.interpolate({inputRange:[0,1],outputRange:[1,flood]})}]}}><Blob size={blob} spill={spill}/></Animated.View>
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
   <Press accessibilityRole="button" accessibilityLabel="Close" disabled={off} onPress={close} style={{position:'absolute',right:at.right-guy/2,bottom:at.bottom-guy/2,width:guy,height:guy}}><LynxrGuy size={guy} alive/></Press>
  </Animated.View>
 </Modal>;
}
