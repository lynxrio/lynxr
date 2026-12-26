import {useEffect,useRef,useState,type ComponentRef,type ReactNode,type Ref} from 'react';
import {ActivityIndicator,Animated,Easing,Image,Keyboard,KeyboardAvoidingView,Platform,Pressable,ScrollView,TextInput,View,useWindowDimensions,type TextInputProps} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {clip} from '../clips';
import {haptic} from '../haptics';
import {settle,spring,useReducedMotion} from '../motion';
import {LynxrGuy} from '../preview/LynxrGuy';
import {Icon,Paper,Press,Text,paper as color,styles} from '../ui';
import {Cut} from './Cuts';
const side=22,gap=10,tallest=190,biggest=128,least=112;
const native={useNativeDriver:true,isInteraction:false} as const;
/** What the guy is doing: his eyes follow the email, shut for the password, and peek when it is shown. */
export type Watching={kind:'email';typed:number}|{kind:'secret'}|{kind:'peek'}|null;
/** White, like "just create", which it opens from. The big words take whatever room the keyboard leaves. */
export function EmailPage({words,watching,ready,won,wrong,onBack,busy,says,action,children,more,switcher}:{words:[string,string];watching:Watching;ready:boolean;won:boolean;wrong:number;onBack:()=>void;busy:boolean;says:{text:string;bad:boolean}|null;action:ReactNode;children:ReactNode;more?:ReactNode;switcher?:ReactNode}){
 const [room,setRoom]=useState(0),[typing,setTyping]=useState(false),{width}=useWindowDimensions(),w=Math.min(width,650)-side*2;
 useEffect(()=>{const up=Keyboard.addListener('keyboardWillShow',()=>setTyping(true)),down=Keyboard.addListener('keyboardWillHide',()=>setTyping(false));return()=>{up.remove();down.remove();};},[]);
 return <Paper><View style={{flex:1,backgroundColor:color.bg}}><StatusBar style="dark"/><SafeAreaView style={{flex:1}}>
  <Pressable accessibilityRole="button" accessibilityLabel="Back" accessibilityState={{disabled:busy}} disabled={busy} onPress={onBack} hitSlop={8} style={({pressed})=>({width:44,height:44,marginLeft:side-12,alignItems:'center',justifyContent:'center',opacity:pressed?0.5:1})}><Icon name="chevron.left" fallback="‹" size={20}/></Pressable>
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
   <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false} contentContainerStyle={{flexGrow:1,paddingHorizontal:side,paddingBottom:12,gap:14,width:'100%',maxWidth:650,alignSelf:'center'}}>
    <View accessible accessibilityRole="header" accessibilityLabel={words.join(' ')} style={{flexGrow:1,flexShrink:1,flexBasis:least,minHeight:least,maxHeight:tallest*2+gap}} onLayout={e=>setRoom(Math.round(e.nativeEvent.layout.height))}>
     {room>0&&<Lettering words={words} width={w} height={room} watching={watching} ready={ready} won={won} wrong={wrong}/>}
    </View>
    {says&&<Bubble key={says.text} bad={says.bad}>
     <View style={{position:'absolute',right:44,top:-6,width:16,height:16,borderRadius:3,backgroundColor:color.softInk,transform:[{rotate:'45deg'}]}}/>
     <Text style={says.bad?[styles.error,{color:color.bad}]:[styles.dim,{color:color.ink}]}>{says.text}</Text>
    </Bubble>}
    <View style={{gap:10}}>{children}</View>
    {more}
   </ScrollView>
   <View style={{paddingHorizontal:side,paddingTop:4,paddingBottom:typing?10:12,gap:4,width:'100%',maxWidth:650,alignSelf:'center'}}>{action}{!typing&&switcher}</View>
  </KeyboardAvoidingView></SafeAreaView></View></Paper>;
}
/** What he says. It waits for the big words to make room. */
function Bubble({bad,children}:{bad:boolean;children:ReactNode}){
 const reduced=useReducedMotion(),show=useRef(new Animated.Value(0)).current;
 useEffect(()=>{if(reduced){show.setValue(1);return;}const a=Animated.timing(show,{toValue:1,duration:180,delay:200,easing:settle,...native});a.start();return()=>a.stop();},[reduced,show]);
 return <Animated.View accessibilityRole={bad?'alert':undefined} accessibilityLiveRegion="polite" style={{borderRadius:18,paddingHorizontal:16,paddingVertical:12,backgroundColor:color.softInk,opacity:show,transformOrigin:'right top',transform:[{scale:show.interpolate({inputRange:[0,1],outputRange:[0.94,1]})}]}}>{children}</Animated.View>;
}
/** Two lines cut to fill the room, the guy standing at the end of the second. They stretch and squash with the keyboard. */
function Lettering({words,width,height,watching,ready,won,wrong}:{words:[string,string];width:number;height:number;watching:Watching;ready:boolean;won:boolean;wrong:number}){
 const reduced=useReducedMotion(),tall=useRef(new Animated.Value(height)).current;
 useEffect(()=>{if(reduced)tall.setValue(height);else Animated.timing(tall,{toValue:height,duration:320,easing:settle,...native}).start();},[height,reduced,tall]);
 // Everything is a straight line of the height, until the guy is as big as he gets.
 const line=(h:number)=>(h-gap)/2,guy=(h:number)=>Math.min(line(h),biggest),at=[least-40,biggest*2+gap,tallest*2+gap],along=(f:(h:number)=>number)=>tall.interpolate({inputRange:at,outputRange:at.map(f),extrapolate:'clamp'});
 const rest=width-biggest-gap;
 return <View style={{flex:1}}>
  <Animated.View style={{position:'absolute',left:0,top:0,width,height:tallest,transformOrigin:'left top',transform:[{scaleY:along(h=>line(h)/tallest)}]}}><Cut text={words[0]} width={width} height={tallest} tint={color.ink}/></Animated.View>
  <Animated.View style={{position:'absolute',left:0,top:0,width:rest,height:tallest,transformOrigin:'left top',transform:[{translateY:along(h=>line(h)+gap)},{scaleX:along(h=>(width-guy(h)-gap-2)/rest)},{scaleY:along(h=>line(h)/tallest)}]}}><Cut text={words[1]} width={rest} height={tallest} tint={color.ink}/></Animated.View>
  <Animated.View style={{position:'absolute',right:0,top:0,width:biggest,height:biggest,transformOrigin:'right top',transform:[{translateY:along(h=>line(h)+gap+(line(h)-guy(h))/2)},{scale:along(h=>guy(h)/biggest)}]}}><Friend size={biggest} watching={watching} ready={ready} won={won} wrong={wrong}/></Animated.View>
 </View>;
}
const oops=clip('meme-oops'),oopsFor=2700;
/** He hops when everything is filled in and when it works. When it's wrong he shakes his head, then becomes the "oops" meme if that clip is here. */
function Friend({size,watching,ready,won,wrong}:{size:number;watching:Watching;ready:boolean;won:boolean;wrong:number}){
 const reduced=useReducedMotion(),hop=useRef(new Animated.Value(0)).current,shake=useRef(new Animated.Value(0)).current,meme=useRef(new Animated.Value(0)).current,[memed,setMemed]=useState(false);
 useEffect(()=>{
  if(reduced||!(ready||won))return;
  const up=(to:number,time:number)=>[Animated.timing(hop,{toValue:to,duration:time,easing:Easing.out(Easing.quad),...native}),Animated.timing(hop,{toValue:0,duration:time*1.3,easing:Easing.in(Easing.quad),...native})];
  const a=Animated.sequence(won?[...up(1,130),...up(0.6,100)]:up(0.7,130));a.start();return()=>{a.stop();hop.setValue(0);};
 },[ready,won,reduced,hop]);
 useEffect(()=>{if(won)haptic('success');},[won]);
 useEffect(()=>{
  if(!wrong)return;haptic('hit');if(reduced)return;
  const timers:ReturnType<typeof setTimeout>[]=[];
  Animated.sequence([1,-1,0.8,-0.6,0].map(toValue=>Animated.timing(shake,{toValue,duration:75,easing:Easing.inOut(Easing.quad),...native}))).start();
  if(oops!==null)timers.push(setTimeout(()=>{setMemed(true);Animated.timing(meme,{toValue:1,duration:450,easing:spring,...native}).start();},420));
  if(oops!==null)timers.push(setTimeout(()=>Animated.timing(meme,{toValue:0,duration:300,easing:settle,...native}).start(({finished})=>{if(finished)setMemed(false);}),420+oopsFor));
  return()=>{timers.forEach(clearTimeout);shake.stopAnimation();meme.stopAnimation();shake.setValue(0);meme.setValue(0);setMemed(false);};
 },[wrong,reduced,shake,meme]);
 const gaze=won?null:watching?.kind==='email'?[Math.min(watching.typed,26)/26*1.8-0.95,0.85] as const:watching?.kind==='peek'?[-0.6,0.85] as const:null;
 return <Animated.View accessible={false} style={{width:size,height:size,transform:[{translateY:hop.interpolate({inputRange:[0,1],outputRange:[0,-size*0.2]})},{translateX:shake.interpolate({inputRange:[-1,1],outputRange:[-size*0.09,size*0.09]})}]}}>
  <Animated.View style={{opacity:meme.interpolate({inputRange:[0,0.5],outputRange:[1,0],extrapolate:'clamp'})}}><LynxrGuy size={size} mood={!won&&watching?.kind==='secret'?'sleep':'happy'} gaze={gaze}/></Animated.View>
  {memed&&<Animated.View style={{position:'absolute',inset:-4,overflow:'hidden',borderTopLeftRadius:size*0.46,borderTopRightRadius:size*0.36,borderBottomRightRadius:size*0.48,borderBottomLeftRadius:size*0.38,opacity:meme.interpolate({inputRange:[0,0.35],outputRange:[0,1],extrapolate:'clamp'}),transform:[{scale:meme.interpolate({inputRange:[0,1],outputRange:[0.82,1]})}]}}><Image source={oops!} accessible={false} resizeMode="cover" style={{width:size+8,height:size+8}}/></Animated.View>}
 </Animated.View>;
}
/** A light field with its name inside it, so two of them and the button fit above the keyboard. `shown` adds the eye. */
export function PinkField({label,hint,met,shown,onShow,onFocus,onBlur,...props}:TextInputProps&{label:string;hint?:string;met?:boolean;shown?:boolean;onShow?:()=>void;ref?:Ref<ComponentRef<typeof TextInput>>}){
 const [focused,setFocused]=useState(false);
 return <View style={{minHeight:64,borderRadius:20,borderWidth:2,borderColor:focused?color.ink:color.softInk,backgroundColor:color.softInk,flexDirection:'row',alignItems:'center'}}>
  <View style={{flex:1}}>
   <View accessible={false} pointerEvents="none" style={{position:'absolute',top:8,left:16,right:onShow?0:16,flexDirection:'row',alignItems:'center',gap:6}}>
    <Text maxFontSizeMultiplier={1.2} style={{fontSize:13,fontWeight:'600',color:color.text2}}>{label}</Text>
    {hint&&<><Text maxFontSizeMultiplier={1.2} style={{fontSize:13,color:color.text2}}>· {hint}</Text>{met&&<Icon name="checkmark" fallback="✓" size={11}/>}</>}
   </View>
   <TextInput accessibilityLabel={hint?`${label}, ${hint}`:label} placeholderTextColor={color.dim} selectionColor={color.ink} keyboardAppearance="light" maxFontSizeMultiplier={1.3} {...props} onFocus={e=>{setFocused(true);onFocus?.(e);}} onBlur={e=>{setFocused(false);onBlur?.(e);}}
    style={{minHeight:60,paddingTop:26,paddingBottom:8,paddingLeft:16,paddingRight:onShow?4:16,fontSize:17,color:color.ink}}/>
  </View>
  {onShow&&<Pressable accessibilityRole="button" accessibilityLabel={shown?'Hide password':'Show password'} onPress={onShow} style={({pressed})=>({width:52,height:60,alignItems:'center',justifyContent:'center',opacity:pressed?0.5:1})}><Icon name={shown?'eye':'eye.slash'} fallback={shown?'hide':'show'} size={20} tint={color.text2}/></Pressable>}
 </View>;
}
/** Hollow until everything is there, then solid. */
export function PinkButton({label,ready,busy=false,onPress}:{label:string;ready:boolean;busy?:boolean;onPress:()=>void}){
 const solid=ready||busy;
 return <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:!ready||busy,busy}} disabled={!ready||busy} onPress={onPress} style={[styles.button,{minHeight:56,backgroundColor:solid?color.fill:'rgba(20,20,18,.1)'}]}>
  {busy&&<ActivityIndicator accessible={false} color={color.onFill}/>}<Text style={[styles.buttonText,{color:solid?color.onFill:'rgba(20,20,18,.7)'}]}>{label}</Text>
 </Press>;
}
