import {useEffect,useRef,useState} from 'react';
import {Animated,Easing,Image,Pressable,View} from 'react-native';
import {haptic} from '../haptics';
import {settle,spring,useReducedMotion} from '../motion';
import {Cards} from '../redesign/Cards';
import {desktop} from '../theme';
import {Icon,Text,color,styles} from '../ui';
const w=78,h=125,native={useNativeDriver:true,isInteraction:false} as const;
// Drawn for lynxr, so nobody's real video is used as an example.
const videos=[
 {picture:require('../../assets/samples/matcha.jpg'),from:'tiktok',link:'tiktok.com/@someone/video/…',x:-116,y:-76,turn:-7,low:true},
 {picture:require('../../assets/samples/glow.jpg'),from:'instagram',link:'instagram.com/reel/…',x:116,y:4,turn:6,low:false},
 {picture:require('../../assets/samples/desk.jpg'),from:'tiktok',link:'tiktok.com/@someone/video/…',x:-112,y:76,turn:5,low:true},
] as const;
const circle=Array.from({length:17},(_,i)=>i/16),sway=(size:number,start:number,turns=1)=>circle.map(t=>size*Math.sin((t*turns+start)*Math.PI*2));
/** Videos from around the internet, going into their library one at a time: its link shows up in the box, then it flies in. */
export function Gather(){
 const reduced=useReducedMotion(),[link,setLink]=useState<string>(videos[0].link),time=useRef(new Animated.Value(0)).current,box=useRef(new Animated.Value(0)).current,catching=useRef(new Animated.Value(0)).current;
 const v=useRef(videos.map(()=>({pull:new Animated.Value(0),lift:new Animated.Value(0),show:new Animated.Value(1)}))).current,send=useRef<(i:number)=>void>(()=>{});
 useEffect(()=>{
  if(reduced)return;
  const float=Animated.loop(Animated.timing(time,{toValue:1,duration:11000,easing:Easing.linear,...native}));float.start();
  let alive=true,at=0,landed=0,busy=false,timer:ReturnType<typeof setTimeout>;
  const go=(value:Animated.Value,toValue:number,duration:number,easing=settle)=>Animated.timing(value,{toValue,duration,easing,...native});
  const next=(ms:number)=>{clearTimeout(timer);timer=setTimeout(()=>run(at),ms);};
  const run=(i:number)=>{
   if(busy)return;busy=true;at=(i+1)%videos.length;clearTimeout(timer);
   const {pull,lift,show}=v[i]!;setLink(videos[i]!.link);
   Animated.sequence([
    Animated.parallel([go(box,1,260),go(lift,1,320,spring)]),
    Animated.delay(420),
    go(pull,1,480,Easing.in(Easing.cubic)),
   ]).start(({finished})=>{
    if(!finished||!alive)return;
    // Felt for the first few only, so staying on this page isn't a buzz every other second.
    if(landed++<videos.length)haptic('tap');
    show.setValue(0);pull.setValue(0);lift.setValue(0);
    Animated.sequence([go(catching,1,110,Easing.out(Easing.quad)),go(catching,0,420,spring)]).start();
    go(box,0,400).start();
    Animated.sequence([Animated.delay(700),go(show,1,600)]).start(({finished})=>{if(!finished||!alive)return;busy=false;next(900);});
   });
  };
  send.current=run;next(900);
  return()=>{alive=false;clearTimeout(timer);float.stop();[time,box,catching].forEach(a=>{a.stopAnimation();a.setValue(0);});v.forEach(a=>{for(const k of ['pull','lift','show'] as const){a[k].stopAnimation();a[k].setValue(k==='show'?1:0);}});};
 },[reduced,time,box,catching,v]);
 const one=(a:number,b:number)=>({inputRange:[0,1],outputRange:[a,b]});
 return <View style={{flexGrow:1,justifyContent:'center',gap:18}}>
  <View accessible accessibilityLabel="Videos from TikTok and Instagram going into your library" style={{height:306,alignItems:'center',justifyContent:'center'}}>
   <Animated.View style={{alignItems:'center',gap:8,transform:[{scale:catching.interpolate(one(1,1.16))}]}}>
    <View style={{width:92,height:92,borderRadius:30,alignItems:'center',justifyContent:'center',backgroundColor:color.fill,boxShadow:desktop.shadowCard}}><Cards scale={1.6} filled/></View>
    <Text style={[styles.body,{fontWeight:'700'}]}>your library</Text>
   </Animated.View>
   {videos.map((video,i)=>{const {pull,lift,show}=v[i]!,left=Animated.subtract(1,pull),drift=(range:number[])=>time.interpolate({inputRange:circle,outputRange:range});return <Animated.View key={i} style={{position:'absolute',width:w,height:h,zIndex:1,opacity:Animated.multiply(show,pull.interpolate({inputRange:[0,0.85,1],outputRange:[1,1,0]})),transform:[
     {translateX:Animated.multiply(left,Animated.add(video.x,drift(sway(7,i*0.31))))},
     {translateY:Animated.add(Animated.multiply(left,Animated.add(video.y,drift(sway(9,i*0.37+0.2)))),pull.interpolate({inputRange:[0,1],outputRange:[0,-12]}))},
     {rotate:Animated.multiply(left,Animated.add(video.turn,drift(sway(2.5,i*0.4)))).interpolate({inputRange:[-90,90],outputRange:['-90deg','90deg']})},
     {scale:Animated.multiply(lift.interpolate(one(1,1.1)),Animated.multiply(pull.interpolate(one(1,0.28)),show.interpolate(one(0.8,1))))}]}}>
     <Pressable accessible={false} onPress={()=>send.current(i)} style={{flex:1,borderRadius:16,overflow:'hidden',borderWidth:2.5,borderColor:desktop.bg,boxShadow:desktop.shadowCard}}>
      <Image source={video.picture} accessible={false} resizeMode="cover" style={{width:'100%',height:'100%'}}/>
      <View style={{position:'absolute',left:5,[video.low?'bottom':'top']:5,borderRadius:8,paddingHorizontal:6,paddingVertical:2,backgroundColor:'rgba(20,20,18,.78)'}}><Text allowFontScaling={false} style={{fontSize:11,fontWeight:'700',color:color.onFill}}>{video.from}</Text></View>
     </Pressable>
    </Animated.View>;})}
  </View>
  <View accessible={false} style={{minHeight:54,borderRadius:27,paddingHorizontal:20,flexDirection:'row',alignItems:'center',gap:12,backgroundColor:color.panel}}>
   <Animated.View style={{position:'absolute',inset:0,borderRadius:27,borderWidth:2,borderColor:color.accent,opacity:box}}/>
   <Icon name="link" fallback="↗" size={17} tint={color.dim}/><Text own numberOfLines={1} style={[styles.dim,{flex:1}]}>{link}</Text>
  </View>
  <Text style={[styles.dim,{textAlign:'center'}]}>just an example. you add yours in a minute.</Text>
 </View>;
}
