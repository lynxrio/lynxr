import type {ReactNode,ComponentRef,Ref} from 'react';
import {KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View,type TextInputProps} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {light,mesh} from '../preview/theme';
export {LynxrGuy} from '../preview/LynxrGuy';
export const ink=light.ink,pink=light.gum;
export const scene=StyleSheet.create({
 row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
 center:{flexGrow:1,alignItems:'center',justifyContent:'center',gap:18},
 title:{fontFamily:'AlbertSans',fontWeight:'800',fontSize:29,lineHeight:35,letterSpacing:-1,color:ink},
 text:{fontFamily:'AlbertSans',fontSize:17,lineHeight:24,color:ink},
 quiet:{fontFamily:'AlbertSans',fontSize:14,lineHeight:21,color:'#68645F'},
 display:{fontFamily:'Anton',fontSize:94,lineHeight:105,color:ink},
});
export function Scene({children,footer,back,onBack,pinkPage=false,label}:{children:ReactNode;footer?:ReactNode;back?:boolean;onBack?:()=>void;pinkPage?:boolean;label?:string}){
 return <SafeAreaView style={{flex:1,backgroundColor:pinkPage?pink:light.bg}}><StatusBar style="dark"/>
 {!pinkPage&&<View pointerEvents="none" style={{position:'absolute',inset:0,backgroundImage:mesh.default.map((c,j)=>`radial-gradient(ellipse 60% 50% at ${['0% 0%','0% 55%','100% 30%','100% 100%'][j]}, ${c}, transparent 70%)`).join(', ')}}/>}
 <View style={[scene.row,{paddingHorizontal:20,minHeight:44}]}>{back?<Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={{padding:10,minWidth:44}}><Text style={[scene.text,{fontSize:28}]}>‹</Text></Pressable>:<View style={{width:44}}/>}<Text style={scene.quiet}>{label??'lynxr'}</Text><View style={{width:44}}/></View>
 <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
 <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1,paddingHorizontal:24,paddingVertical:16,gap:16,width:'100%',maxWidth:650,alignSelf:'center'}}>{children}</ScrollView>
 {footer&&<View style={{paddingHorizontal:24,paddingBottom:16,paddingTop:10,gap:12,width:'100%',maxWidth:650,alignSelf:'center'}}>{footer}</View>}
 </KeyboardAvoidingView></SafeAreaView>;
}
export function Heading({children,hint}:{children:ReactNode;hint?:string}){return <View style={{gap:8}}><Text accessibilityRole="header" style={scene.title}>{children}</Text>{hint&&<Text style={scene.quiet}>{hint}</Text>}</View>;}
export function Next({onPress,disabled=false,busy=false,label='Continue'}:{onPress:()=>void;disabled?:boolean;busy?:boolean;label?:string}){return <View style={{alignSelf:'flex-end'}}><Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:disabled||busy,busy}} disabled={disabled||busy} onPress={onPress} style={{minWidth:60,minHeight:60,borderRadius:30,backgroundColor:pink,alignItems:'center',justifyContent:'center',opacity:(disabled||busy)?0.5:1}}><Text style={[scene.text,{fontSize:34}]}>{busy?'…':'›'}</Text></Pressable></View>;}
export function SceneField({label,...props}:TextInputProps&{label:string;ref?:Ref<ComponentRef<typeof TextInput>>}){return <TextInput accessibilityLabel={label} placeholderTextColor="#75716D" {...props} style={[scene.text,{padding:18,minHeight:60,borderRadius:18,backgroundColor:light.field},props.style]}/>;}
