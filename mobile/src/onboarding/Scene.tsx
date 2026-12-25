import {useEffect,useRef,useState,type ReactNode,type ComponentRef,type Ref} from 'react';
import {Animated,KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,TextInput,View,type TextInputProps} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {adapt} from '../adapt';
import {Backdrop} from '../Backdrop';
import {useClock} from '../clock';
import {settle,useReducedMotion} from '../motion';
import {Button,Field,Icon,Text,color,styles} from '../ui';
export {LynxrGuy} from '../preview/LynxrGuy';
export const scene=StyleSheet.create({
 row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
 center:{flexGrow:1,alignItems:'center',justifyContent:'center',gap:18},
 title:styles.h1,text:styles.body,quiet:styles.dim,
});
const between=6,thick=8;
/** The whole top row: a pod for each step to come, and one solid bar over the ones already done. It grows into the next pod, or pulls back out of it. */
function Progress({at,of}:{at:number;of:number}){
 const reduced=useReducedMotion(),[width,setWidth]=useState(0),done=useRef(new Animated.Value(0)).current;
 useEffect(()=>{if(reduced){done.setValue(at);return;}const a=Animated.timing(done,{toValue:at,duration:480,easing:settle,useNativeDriver:true,isInteraction:false});a.start();return()=>a.stop();},[at,reduced,done]);
 const pod=(width-between*(of-1))/of;
 return <View accessible accessibilityLabel={`Step ${at} of ${of}`} onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={{height:thick,borderRadius:thick/2,overflow:'hidden',flexDirection:'row',gap:between}}>
  {Array.from({length:of},(_,i)=><View key={i} style={{flex:1,borderRadius:thick/2,backgroundColor:adapt('rgba(20,20,18,.14)','rgba(255,253,251,.2)')}}/>)}
  {width>0&&<Animated.View style={{position:'absolute',left:0,top:0,width,height:thick,borderRadius:thick/2,backgroundColor:color.ink,transform:[{translateX:done.interpolate({inputRange:[0,1,of],outputRange:[-width,pod-width,0]})}]}}/>}
 </View>;
}
/** One question per screen: back and progress on top, the action in the thumb zone. */
/** `holding` is for a page with something to drag: it only scrolls when it has to, and never while a finger has hold of it. */
export function Scene({children,footer,back,onBack,progress,holding}:{holding?:boolean;children:ReactNode;footer?:ReactNode;back?:boolean;onBack?:()=>void;progress?:{at:number;of:number}}){
 const clock=useClock();
 return <View style={{flex:1}}><Backdrop/><StatusBar style={clock}/><SafeAreaView style={{flex:1}}>
 {/* Both rows keep their room when they are empty, so nothing below them moves from page to page. */}
 <View style={{paddingHorizontal:22,paddingTop:12,width:'100%',maxWidth:650,alignSelf:'center'}}>
  <View style={{height:thick}}>{progress&&<Progress {...progress}/>}</View>
  <View style={{height:48,justifyContent:'center',marginTop:4}}>{back&&<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} hitSlop={8} style={({pressed})=>({width:44,height:44,marginLeft:-12,alignItems:'center',justifyContent:'center',opacity:pressed?0.5:1})}><Icon name="chevron.left" fallback="‹" size={20}/></Pressable>}</View>
 </View>
 <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
 <ScrollView scrollEnabled={!holding} alwaysBounceVertical={holding===undefined} style={holding&&{overflow:'visible',zIndex:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1,paddingHorizontal:22,paddingTop:8,paddingBottom:24,gap:24,width:'100%',maxWidth:650,alignSelf:'center'}}>{children}</ScrollView>
 {footer&&<View style={{paddingHorizontal:22,paddingBottom:12,paddingTop:10,gap:8,width:'100%',maxWidth:650,alignSelf:'center'}}>{footer}</View>}
 </KeyboardAvoidingView></SafeAreaView></View>;
}
export function Heading({children,hint,center=false}:{children:ReactNode;hint?:string;center?:boolean}){return <View style={{gap:8}}><Text accessibilityRole="header" style={[scene.title,center&&{textAlign:'center'}]}>{children}</Text>{hint&&<Text style={[scene.quiet,center&&{textAlign:'center'}]}>{hint}</Text>}</View>;}
export function Next({onPress,disabled=false,busy=false,label,accessibilityLabel}:{onPress:()=>void;disabled?:boolean;busy?:boolean;label:string;accessibilityLabel?:string}){return <Button label={label} accessibilityLabel={accessibilityLabel} busy={busy} disabled={disabled} onPress={onPress}/>;}
export function SceneField({label,...props}:TextInputProps&{label:string;ref?:Ref<ComponentRef<typeof TextInput>>}){return <View style={{gap:7}}><Text style={styles.kicker}>{label}</Text><Field accessibilityLabel={label} {...props} style={[{minHeight:58},props.style]}/></View>;}
