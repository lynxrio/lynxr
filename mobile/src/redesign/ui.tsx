import {useRef,type ReactNode,type ComponentRef,type Ref} from 'react';
import {ActivityIndicator,Animated,Image,KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View,type TextInputProps} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {light,mesh} from '../preview/theme';
import {LynxrGuy} from '../preview/LynxrGuy';
import {useReducedMotion} from '../ui';
export const palette={...light,muted:'#68645F',error:'#A12A23'};
export const flowStyles=StyleSheet.create({
 title:{fontFamily:'Anton',fontSize:38,lineHeight:46,color:palette.text},
 body:{fontFamily:'AlbertSans',fontSize:17,lineHeight:25,color:palette.text},
 note:{fontFamily:'AlbertSans',fontSize:15,lineHeight:22,color:palette.muted},
 card:{borderRadius:24,padding:20,gap:14,backgroundColor:'rgba(255,255,255,.85)',borderWidth:1,borderColor:'#DDDAD4'},
 row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:10},
});
export function FlowScreen({title,detail,children,footer,avatar,onProfile}:{title:string;detail?:string;children:ReactNode;footer?:ReactNode;avatar?:string|null;onProfile?:()=>void}){
 return <SafeAreaView style={{flex:1,backgroundColor:palette.bg}}><StatusBar style="dark"/>
  <View pointerEvents="none" style={{position:'absolute',inset:0,backgroundImage:mesh.default.map((c,i)=>`radial-gradient(ellipse 70% 60% at ${i%2?'100%':'0%'} ${i<2?'0%':'100%'}, ${c}, transparent 75%)`).join(', ')}}/>
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
   <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:22,gap:22,flexGrow:1,width:'100%',maxWidth:760,alignSelf:'center'}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12}}><Pressable accessibilityRole={onProfile?'button':undefined} accessibilityLabel={onProfile?'Open profile':undefined} disabled={!onProfile} onPress={onProfile} style={{minWidth:44,minHeight:44,justifyContent:'center'}}>{avatar?<Image accessibilityLabel="Your profile photo" source={{uri:avatar}} style={{width:44,height:44,borderRadius:22}}/>:<LynxrGuy size={42}/>}</Pressable><Text style={[flowStyles.body,{fontWeight:'700'}]}>lynxr</Text></View>
    <View style={{gap:8}}><Text accessibilityRole="header" style={flowStyles.title}>{title}</Text>{detail&&<Text style={flowStyles.note}>{detail}</Text>}</View>{children}
   </ScrollView>
   {footer&&<View style={{padding:18,gap:10,borderTopWidth:1,borderColor:'#E0DDD6',backgroundColor:palette.bg}}>{footer}</View>}
  </KeyboardAvoidingView>
 </SafeAreaView>;
}
export function FlowText({children,quiet=false}:{children:ReactNode;quiet?:boolean}){return <Text style={quiet?flowStyles.note:flowStyles.body}>{children}</Text>;}
export function FlowError({message}:{message:string|null}){return message?<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[flowStyles.note,{color:palette.error}]}>{message}</Text>:null;}
export function FlowButton({label,onPress,disabled=false,busy=false,secondary=false}:{label:string;onPress:()=>void;disabled?:boolean;busy?:boolean;secondary?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityState={{disabled:disabled||busy,busy}} disabled={disabled||busy} onPress={onPress} style={({pressed})=>({minHeight:52,borderRadius:26,padding:14,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:10,backgroundColor:secondary?palette.field:palette.ink,opacity:(disabled||busy)?0.6:pressed?0.8:1})}>
  {busy&&<ActivityIndicator color={secondary?palette.ink:palette.bg}/>}<Text style={[flowStyles.body,{fontWeight:'700',textAlign:'center',color:secondary?palette.ink:palette.bg}]}>{label}</Text>
 </Pressable>;
}
export function FlowField({label,...props}:TextInputProps&{label:string;ref?:Ref<ComponentRef<typeof TextInput>>}){return <View style={{gap:7}}><Text style={flowStyles.note}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={palette.muted} {...props} style={[flowStyles.body,{minHeight:52,padding:14,borderRadius:16,backgroundColor:palette.field,borderWidth:1,borderColor:'#D7D3CC'},props.style]}/></View>;}
export function Choice({label,selected,onPress,disabled=false}:{label:string;selected:boolean;onPress:()=>void;disabled?:boolean}){return <Pressable accessibilityRole="checkbox" accessibilityState={{checked:selected,disabled}} disabled={disabled} onPress={onPress} style={{minHeight:48,paddingHorizontal:18,paddingVertical:12,borderRadius:24,backgroundColor:selected?palette.gum:palette.chip,borderWidth:1,borderColor:selected?palette.ink:'#D7D3CC',opacity:disabled?0.55:1}}><Text style={flowStyles.body}>{selected?'✓ ':''}{label}</Text></Pressable>;}
export function CreationButton({onPress}:{onPress:()=>void}){
 const reduced=useReducedMotion(),scale=useRef(new Animated.Value(1)).current;
 function animate(value:number){Animated.timing(scale,{toValue:reduced?1:value,duration:120,useNativeDriver:true,isInteraction:false}).start();}
 return <Animated.View style={{transform:[{scale}]}}><Pressable accessibilityRole="button" accessibilityLabel="Create a video" onPressIn={()=>animate(0.96)} onPressOut={()=>animate(1)} onPress={onPress} style={{minHeight:76,padding:14,backgroundColor:palette.gum,borderRadius:38,alignItems:'center',flexDirection:'row',justifyContent:'center',gap:15}}><LynxrGuy size={42}/><Text style={[flowStyles.body,{fontWeight:'700'}]}>Create a video</Text></Pressable></Animated.View>;
}
