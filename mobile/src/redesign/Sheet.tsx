import {useEffect,useRef,type ReactNode} from 'react';
import {Animated,Modal,Pressable,ScrollView,View,useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {settle,useReducedMotion} from '../motion';
import {desktop} from '../theme';
import {Button,Text,styles} from '../ui';
/** A short sheet from the bottom, for a few choices about one thing. */
export function Sheet({title,own=false,close,children}:{title:string;own?:boolean;close:()=>void;children:ReactNode}){
 const reduced=useReducedMotion(),{height}=useWindowDimensions(),{bottom}=useSafeAreaInsets(),rise=useRef(new Animated.Value(0)).current;
 useEffect(()=>{const a=Animated.timing(rise,{toValue:1,duration:reduced?0:320,easing:settle,useNativeDriver:true});a.start();return()=>a.stop();},[rise,reduced]);
 return <Modal transparent animationType="fade" onRequestClose={close}>
  <View style={{flex:1,justifyContent:'flex-end'}}>
   <Pressable accessible={false} onPress={close} style={{position:'absolute',inset:0,backgroundColor:desktop.scrim}}/>
   <Animated.View accessibilityViewIsModal style={{maxHeight:height*0.8,backgroundColor:desktop.bg,borderTopLeftRadius:30,borderTopRightRadius:30,paddingTop:16,paddingBottom:Math.max(bottom,16),transform:[{translateY:rise.interpolate({inputRange:[0,1],outputRange:[reduced?0:260,0]})}]}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12,paddingLeft:22,paddingRight:8}}><Text own={own} accessibilityRole="header" numberOfLines={2} style={[styles.h2,{flex:1}]}>{title}</Text><Button quiet compact label="Close" onPress={close}/></View>
    <ScrollView style={{flexGrow:0}} contentContainerStyle={{paddingHorizontal:22,paddingBottom:8,gap:14}}>{children}</ScrollView>
   </Animated.View>
  </View>
 </Modal>;
}
