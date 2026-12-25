import {useEffect,useRef,type ReactNode} from 'react';
import {Animated,Modal,Pressable,ScrollView,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Drawn,Slab,Top,useBlocks} from '../blocks/blocks';
import {settle,useReducedMotion} from '../motion';
import {desktop} from '../theme';
import {Button,Text,styles} from '../ui';
/** A short sheet from the bottom, for a few choices about one thing. */
export function Sheet({title,own=false,shut='Close',close,children}:{title:string;/** What the button that closes it says. */shut?:string;own?:boolean;close:()=>void;children:ReactNode}){
 const tone=useBlocks(),square=!!tone,reduced=useReducedMotion(),{height}=useWindowDimensions(),{bottom}=useSafeAreaInsets(),rise=useRef(new Animated.Value(0)).current;
 useEffect(()=>{const a=Animated.timing(rise,{toValue:1,duration:reduced?0:320,easing:settle,useNativeDriver:true});a.start();return()=>a.stop();},[rise,reduced]);
 return <Modal transparent animationType="fade" onRequestClose={close}>
  <View style={{flex:1,justifyContent:'flex-end'}}>
   <Pressable accessible={false} onPress={close} style={{position:'absolute',inset:0,backgroundColor:desktop.scrim}}/>
   <Animated.View accessibilityViewIsModal style={{maxHeight:height*0.8,backgroundColor:desktop.bg,borderTopLeftRadius:square?0:30,borderTopRightRadius:square?0:30,borderTopWidth:square?3:0,borderColor:desktop.text,paddingTop:square?0:16,paddingBottom:Math.max(bottom,16),transform:[{translateY:rise.interpolate({inputRange:[0,1],outputRange:[reduced?0:260,0]})}]}}>
    {tone?<View style={{zIndex:2,paddingTop:10}}><Top tone={tone} title={title} above={10}><View style={{paddingHorizontal:22,height:52,justifyContent:'center'}}><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={8} style={({pressed})=>({width:44,height:44,alignItems:'center',justifyContent:'center',opacity:pressed?0.5:1})}><Slab kind="secondary"/><Drawn name="shut" size={24}/></Pressable></View></Top></View>
    :<View style={{flexDirection:'row',alignItems:'center',gap:12,paddingLeft:22,paddingRight:8}}><Text own={own} accessibilityRole="header" numberOfLines={2} style={[styles.h2,{flex:1}]}>{title}</Text><Button quiet compact label={shut} onPress={close}/></View>}
    <ScrollView style={{flexGrow:0}} contentContainerStyle={{paddingTop:square?38:0,paddingHorizontal:22,paddingBottom:8,gap:14}}>{children}</ScrollView>
   </Animated.View>
  </View>
 </Modal>;
}
