import {useEffect,useMemo,useRef,useState} from 'react';
import {Animated,Easing,Image,Pressable,Text as NativeText,View} from 'react-native';
import {adapt} from './adapt';
import {clip} from './clips';
import {haptic} from './haptics';
import {useReducedMotion} from './motion';
import {Burst} from './onboarding/HowItWorks';
import {bone,ink,orange,pink} from './onboarding/Cuts';
import {LynxrGuy} from './preview/LynxrGuy';
import {Poster} from './redesign/Poster';
import type {Ref} from './saved-videos';
import {Icon,Text,styles} from './ui';
import {back,bite,eat,hop,kick,paper,print,says,sizes,tallest,tighter,track,video,type Fit,type Row} from './writing';

const quick={useNativeDriver:true,isInteraction:false} as const,linear=Easing.linear,io=Easing.inOut(Easing.cubic);
// He is drawn on a space this big, and all of it gets smaller together on a small phone. His feet stay on `floor`.
const room={wide:390,tall:480},floor=446,ball=120,sheet={wide:296,least:150};
const words=['hook','problem','demo','cta'],flies=[[-118,-165],[112,-178],[-140,-84],[6,-215]] as const;
// Everything he moves by, worked out once.
const V={y:track(t=>video(t).y,eat.full),wide:track(t=>video(t).wide,eat.full),tall:track(t=>video(t).tall,eat.full),turn:track(t=>video(t).turn,eat.full),seen:track(t=>video(t).seen,eat.full,1/60)};
const B={own:{wide:track(t=>bite(t,false).wide,eat.full,1/60),tall:track(t=>bite(t,false).tall,eat.full,1/60)},clip:{wide:track(t=>bite(t,true).wide,eat.full,1/60),tall:track(t=>bite(t,true).tall,eat.full,1/60)}};
const P={turn:track(q=>paper(q).turn,print.ends),slot:track(q=>paper(q).slot,print.ends),seen:track(q=>paper(q).seen,print.ends,1/60),hop:track(hop,print.ends),wide:track(q=>1+0.055*kick(q),print.ends,1/60),tall:track(q=>1-0.075*kick(q),print.ends,1/60)};

function Pill({text,at,size=14}:{text:string;at:number;size?:number}){
 return <View style={{alignSelf:'flex-start',height:size*1.75,borderRadius:size,paddingHorizontal:size*0.68,justifyContent:'center',backgroundColor:at%2?orange:pink}}><NativeText allowFontScaling={false} numberOfLines={1} style={{color:ink,fontSize:size,lineHeight:size*1.3,fontWeight:'700'}}>{text}</NativeText></View>;
}
/** A bit of what he found, flying out of him and gone again. */
function Crumb({at,wait=0}:{at:number;wait?:number}){
 const k=useRef(new Animated.Value(0)).current,[x,y]=flies[at%4]!;
 useEffect(()=>{const a=Animated.timing(k,{toValue:1,duration:1250,delay:wait,easing:linear,...quick});a.start();return()=>a.stop();},[k,wait]);
 const go=useMemo(()=>{const out=(v:number)=>1-(1-v)**3,big=k.interpolate(track(v=>v<=0?0:back(Math.min(1,v*5)),1)),turn=(at%2?1:-1)*0.16;
  return {opacity:k.interpolate({inputRange:[0,0.001,0.72,1],outputRange:[0,1,1,0]}),transform:[{translateX:k.interpolate(track(v=>x*out(v),1))},{translateY:k.interpolate(track(v=>y*out(v)+50*v*v,1))},{scale:big},{rotate:k.interpolate({inputRange:[0,1],outputRange:['0rad',`${turn}rad`]})}]};
 },[k,x,y,at]);
 return <Animated.View style={[{position:'absolute',left:room.wide/2-60,top:356-13,width:120,alignItems:'center'},go]}><View><Pill text={words[at%4]!} at={at}/></View></Animated.View>;
}
/** What he turns into, standing where he stands: his own circle opens into the whole picture. */
function Becomes({name,wide,tall,on,mix}:{name:string;wide:number;tall:number;on:boolean;mix:Animated.Value}){
 const source=clip(name),[here,setHere]=useState(false);
 useEffect(()=>{if(on){setHere(true);return;}const t=setTimeout(()=>setHere(false),360);return()=>clearTimeout(t);},[on]);
 if(source===null||!here)return null;
 const go=(a:number,b:number)=>mix.interpolate({inputRange:[0,1],outputRange:[a,b]});
 return <Animated.View style={{position:'absolute',left:go(room.wide/2-ball/2,(room.wide-wide)/2),top:go(floor-ball,floor-tall),width:go(ball,wide),height:go(ball,tall),borderRadius:go(ball/2,24),backgroundColor:bone,boxShadow:'0px 14px 34px rgba(30, 27, 24, .2)'}}>
  <Animated.View style={{flex:1,overflow:'hidden',borderRadius:go(ball/2,24)}}><Animated.Image source={source} accessible={false} resizeMode="cover" style={{width:'100%',height:'100%',opacity:mix.interpolate({inputRange:[0,0.25,0.7,1],outputRange:[0,0,1,1]})}}/></Animated.View>
 </Animated.View>;
}

/**
 * The wait while a script is written: he watches the video, eats it and chews. He keeps chewing for as long as it takes, and only prints once there is a real script to print.
 * `rows` is that script, or null while it is being written. After that a tap anywhere goes straight to it.
 */
export function WritingScript({of,rows,trouble,onDone}:{/** The video it is written from. */of:Ref|null;rows:readonly Row[]|null;/** The last look at how it is going did not work. */trouble:boolean;onDone:()=>void}){
 const reduced=useReducedMotion(),[tall,setTall]=useState(0),[act,setAct]=useState<'eat'|'chew'|'print'>('eat'),[said,setSaid]=useState(0),[ready,setReady]=useState(false),[meme,setMeme]=useState<'chew'|'kiss'|null>(null),[extra,setExtra]=useState(-1),[fit,setFit]=useState<Fit>({size:0,rows:4}),[long,setLong]=useState(276);
 const t=useRef(new Animated.Value(0)).current,q=useRef(new Animated.Value(0)).current,jaw=useRef(new Animated.Value(0)).current,mix=useRef(new Animated.Value(0)).current,gone=useRef(new Animated.Value(1)).current,still=useRef(new Animated.Value(0.025/0.07)).current;
 const done=useRef(onDone),over=useRef(false);done.current=onDone;
 const leave=useRef(()=>{if(over.current)return;over.current=true;Animated.timing(gone,{toValue:0,duration:220,easing:io,...quick}).start(()=>done.current());}).current;
 const has=!!rows,k=Math.min(1,tall/room.tall),chews=clip('meme-chew')!==null,kisses=clip('meme-kiss')!==null;
 useEffect(()=>{const all=says.map((s,i)=>setTimeout(()=>setSaid(n=>Math.max(n,i)),s.at));return()=>all.forEach(clearTimeout);},[]);
 const turn=useRef((into:'chew'|'kiss'|null)=>{setMeme(into);Animated.timing(mix,{toValue:into?1:0,duration:into?400:320,easing:into?back:io,useNativeDriver:false,isInteraction:false}).start();}).current;
 // Once, and never cut short: a script that is quick still gets eaten first.
 useEffect(()=>{
  if(reduced||act!=='eat')return;
  t.setValue(0);
  const a=Animated.timing(t,{toValue:eat.full,duration:eat.full*1000,easing:linear,...quick}),timers=[setTimeout(()=>haptic('hit'),eat.bite*1000),...(chews?[setTimeout(()=>turn('chew'),eat.bite*1000),setTimeout(()=>turn(null),eat.lets*1000)]:[])];
  a.start(({finished})=>{if(finished)setAct('chew');});
  return()=>{a.stop();timers.forEach(clearTimeout);};
 },[reduced,act,chews,t,turn]);
 useEffect(()=>{if(act==='chew'&&has)setAct('print');},[act,has]);
 // Slower than the bite, for as long as it takes, with something flying out now and then.
 useEffect(()=>{
  if(reduced||act!=='chew')return;
  const a=Animated.loop(Animated.sequence([1,-1,0].map((toValue,i)=>Animated.timing(jaw,{toValue,duration:i===1?560:280,easing:i===1?Easing.inOut(Easing.sin):i?Easing.in(Easing.sin):Easing.out(Easing.sin),...quick})))),more=setInterval(()=>setExtra(n=>n+1),3600);
  a.start();return()=>{a.stop();clearInterval(more);Animated.timing(jaw,{toValue:0,duration:180,...quick}).start();};
 },[reduced,act,jaw]);
 useEffect(()=>{
  if(reduced||act!=='print')return;
  q.setValue(0);
  const timers:ReturnType<typeof setTimeout>[]=[],at=(s:number,f:()=>void)=>timers.push(setTimeout(f,s*1000));
  at(print.slot,()=>setSaid(2));for(let i=0;i<print.kicks;i++)at(print.feeds+i*print.each,()=>haptic('tick'));
  at(print.ready,()=>{haptic('success');setReady(true);});if(kisses)at(print.turns,()=>turn('kiss'));
  const a=Animated.timing(q,{toValue:print.ends,duration:print.ends*1000,easing:linear,...quick});
  a.start(({finished})=>{if(finished)leave();});
  return()=>{a.stop();timers.forEach(clearTimeout);};
 },[reduced,act,kisses,q,turn,leave]);
 // With Reduce Motion he keeps still and only the words change.
 useEffect(()=>{if(!reduced||!has)return;setReady(true);haptic('success');const timer=setTimeout(leave,1600);return()=>clearTimeout(timer);},[reduced,has,leave]);

 const size=sizes[fit.size]!,rise=useMemo(()=>q.interpolate(track(s=>paper(s,long).y,print.ends)),[q,long]);
 const b=B[chews?'clip':'own'],eyes={opacity:mix.interpolate({inputRange:[0,0.5,0.95,1],outputRange:[1,1,0,0],extrapolate:'clamp'})},body={opacity:mix.interpolate({inputRange:[0,0.08,1],outputRange:[1,0,0],extrapolate:'clamp'})};
 const parts={lift:still,eyes,body},say=ready?'your script is ready':says[said]!.say;
 const wide=Animated.multiply(Animated.multiply(t.interpolate(b.wide),q.interpolate(P.wide)),jaw.interpolate({inputRange:[-1,1],outputRange:[0.965,1.035]})),high=Animated.multiply(Animated.multiply(t.interpolate(b.tall),q.interpolate(P.tall)),jaw.interpolate({inputRange:[-1,1],outputRange:[1.035,0.965]}));
 const rad=(v:{inputRange:number[];outputRange:number[]})=>({inputRange:v.inputRange,outputRange:v.outputRange.map(n=>`${n}rad`)});
 return <Animated.View style={{flex:1,minHeight:400,opacity:gone}}>
  <View style={{flex:1,maxHeight:room.tall,alignItems:'center'}} onLayout={e=>setTall(e.nativeEvent.layout.height)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
   {tall>0&&<View pointerEvents="none" style={{position:'absolute',top:0,width:room.wide,height:room.tall,transformOrigin:'top',transform:[{scale:k}]}}>
    {ready&&!reduced&&<Burst x={room.wide/2} y={164} bits={20} far={190}/>}
    {act==='print'&&!reduced&&<View style={{position:'absolute',left:0,right:0,top:-60,height:60+406,overflow:'hidden'}}>
     <Animated.View style={{position:'absolute',left:(room.wide-sheet.wide)/2,top:60,width:sheet.wide,height:long,borderRadius:14,backgroundColor:bone,boxShadow:'0px 12px 34px rgba(30, 27, 24, .14)',paddingHorizontal:20,opacity:q.interpolate(P.seen),transform:[{translateY:rise},{rotate:q.interpolate(rad(P.turn))}]}}>
      {/* Laid out in full before any of it shows, and made smaller until every line on it is whole. */}
      <View style={{position:'absolute',left:20,right:20,top:0,paddingVertical:19,gap:size*0.7}} onLayout={e=>{const h=e.nativeEvent.layout.height,next=tighter(fit,h);if(next)setFit(next);else setLong(Math.max(sheet.least,Math.min(tallest,Math.ceil(h))));}}>
       {rows?.slice(0,fit.rows).map((r,i)=><View key={i} style={{gap:size*0.32}}>{r.label!==null&&<Pill text={r.label} at={i} size={Math.min(12,size*0.8)}/>}<NativeText allowFontScaling={false} numberOfLines={16} style={{color:ink,fontSize:size,lineHeight:size*1.32,fontWeight:'700',letterSpacing:size*-0.02}}>{r.line}</NativeText></View>)}
      </View>
     </Animated.View>
    </View>}
    {act==='print'&&!reduced&&<Animated.View style={{position:'absolute',left:37,top:400,width:316,height:15,borderRadius:8,backgroundColor:adapt('#dedbd4','#35332f'),transform:[{scaleX:q.interpolate(P.slot)}]}}/>}
    {act==='eat'&&!reduced&&words.map((_,i)=><Crumb key={i} at={i} wait={3250+i*450}/>)}
    {act==='chew'&&extra>=0&&!reduced&&<Crumb key={extra} at={extra}/>}
    {act==='eat'&&!reduced&&<Animated.View style={{position:'absolute',left:(room.wide-108)/2,top:-86.5,width:108,height:173,borderRadius:16,boxShadow:'0px 10px 26px rgba(30, 27, 24, .16)',opacity:t.interpolate(V.seen),transform:[{translateY:t.interpolate(V.y)},{rotate:t.interpolate(rad(V.turn))},{scaleX:t.interpolate(V.wide)},{scaleY:t.interpolate(V.tall)}]}}>
     <View style={{flex:1,borderRadius:16,overflow:'hidden',backgroundColor:pink}}>{of?<Poster of={of}/>:<View style={{flex:1,alignItems:'center',justifyContent:'center'}}><Icon name="play.fill" fallback="▶" size={26}/></View>}</View>
    </Animated.View>}
    <Animated.View style={{position:'absolute',left:0,top:0,width:room.wide,height:floor,transformOrigin:'bottom',transform:[{translateY:q.interpolate(P.hop)},{scaleX:wide},{scaleY:high}]}}>
     <Becomes name={act==='print'?'meme-kiss':'meme-chew'} wide={act==='print'?168:256} tall={act==='print'?168:144} on={meme!==null} mix={mix}/>
     <View style={{position:'absolute',left:(room.wide-ball)/2,top:floor-ball}}><LynxrGuy size={ball} parts={parts} gaze={act==='eat'?[0,-0.9]:act==='print'?[0,-0.7]:null}/></View>
    </Animated.View>
   </View>}
  </View>
  <View accessibilityLiveRegion="polite" style={{alignItems:'center',gap:10,paddingTop:14,minHeight:98}}>
   <Text accessibilityRole="header" style={[styles.h1,{fontSize:24,lineHeight:30,letterSpacing:-0.7,textAlign:'center'}]}>{say}</Text>
   {!ready&&<Text style={[styles.dim,{fontSize:16,lineHeight:22,textAlign:'center'}]}>{trouble?'can’t check on it right now.\nlynxr keeps trying.':'you can leave.\nit’ll be here when you’re back.'}</Text>}
  </View>
  {has&&<Pressable accessibilityRole="button" accessibilityLabel="Open your script" onPress={leave} style={{position:'absolute',left:-22,right:-22,top:-20,bottom:-40}}/>}
 </Animated.View>;
}
