import type {ReactNode,ComponentRef,Ref} from 'react';
import {KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,TextInput,View,type TextInputProps} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {Backdrop} from '../Backdrop';
import {Button,Field,Icon,Text,Wordmark,color,styles} from '../ui';
export {LynxrGuy} from '../preview/LynxrGuy';
export const scene=StyleSheet.create({
 row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
 center:{flexGrow:1,alignItems:'center',justifyContent:'center',gap:18},
 title:styles.h1,text:styles.body,quiet:styles.dim,
});
/** One question per screen: back and progress on top, the action in the thumb zone. */
/** `holding` is for a page with something to drag: it only scrolls when it has to, and never while a finger has hold of it. */
export function Scene({children,footer,back,onBack,progress,holding}:{holding?:boolean;children:ReactNode;footer?:ReactNode;back?:boolean;onBack?:()=>void;progress?:{at:number;of:number}}){
 return <View style={{flex:1}}><Backdrop/><StatusBar style="dark"/><SafeAreaView style={{flex:1}}>
 <View style={[scene.row,{paddingHorizontal:22,minHeight:52}]}>
  {back?<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} hitSlop={8} style={({pressed})=>({width:44,height:44,marginLeft:-12,alignItems:'center',justifyContent:'center',opacity:pressed?0.5:1})}><Icon name="chevron.left" fallback="‹" size={20}/></Pressable>:<Wordmark/>}
  {progress&&<View accessible accessibilityLabel={`Step ${progress.at} of ${progress.of}`} style={{flexDirection:'row',gap:6}}>{Array.from({length:progress.of},(_,i)=><View key={i} style={{height:6,width:i===progress.at-1?22:6,borderRadius:3,backgroundColor:i<progress.at?color.ink:'rgba(20,20,18,.14)'}}/>)}</View>}
 </View>
 <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
 <ScrollView scrollEnabled={!holding} alwaysBounceVertical={holding===undefined} style={holding&&{overflow:'visible',zIndex:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1,paddingHorizontal:22,paddingTop:28,paddingBottom:24,gap:24,width:'100%',maxWidth:650,alignSelf:'center'}}>{children}</ScrollView>
 {footer&&<View style={{paddingHorizontal:22,paddingBottom:12,paddingTop:10,gap:8,width:'100%',maxWidth:650,alignSelf:'center'}}>{footer}</View>}
 </KeyboardAvoidingView></SafeAreaView></View>;
}
export function Heading({children,hint,center=false}:{children:ReactNode;hint?:string;center?:boolean}){return <View style={{gap:8}}><Text accessibilityRole="header" style={[scene.title,center&&{textAlign:'center'}]}>{children}</Text>{hint&&<Text style={[scene.quiet,center&&{textAlign:'center'}]}>{hint}</Text>}</View>;}
export function Next({onPress,disabled=false,busy=false,label,accessibilityLabel}:{onPress:()=>void;disabled?:boolean;busy?:boolean;label:string;accessibilityLabel?:string}){return <Button label={label} accessibilityLabel={accessibilityLabel} busy={busy} disabled={disabled} onPress={onPress}/>;}
export function SceneField({label,...props}:TextInputProps&{label:string;ref?:Ref<ComponentRef<typeof TextInput>>}){return <View style={{gap:7}}><Text style={styles.kicker}>{label}</Text><Field accessibilityLabel={label} {...props} style={[{minHeight:58},props.style]}/></View>;}
