import {useEffect,useMemo,useRef,useState} from 'react';
import {AccessibilityInfo,Animated,Easing,Image,PanResponder,View,type ImageSourcePropType} from 'react-native';
import {haptic,thud} from '../haptics';
import {settle,spring,useReducedMotion} from '../motion';
import {desktop} from '../theme';
import {Text,color,styles} from '../ui';
const w=78,h=125,native={useNativeDriver:true,isInteraction:false} as const;
// Real covers stay out of the repo until the people who made them say yes, so an app built without them shows the drawn ones.
const covers=(require as unknown as {context(dir:string,deep:boolean,match:RegExp):{(file:string):number;keys():string[]}}).context('../../assets/samples',false,/^\.\/cover-[a-z]+\.jpg$/);
const real=covers.keys().length===3;
const pick=(name:string,from:string,drawn:ImageSourcePropType,drawnFrom:string)=>real?{picture:covers(`./cover-${name}.jpg`) as ImageSourcePropType,from}:{picture:drawn,from:drawnFrom};
const videos=[
 {...pick('medal','instagram',require('../../assets/samples/matcha.jpg'),'tiktok'),x:-116,y:-76,turn:-7},
 {...pick('app','instagram',require('../../assets/samples/glow.jpg'),'instagram'),x:116,y:4,turn:6},
 {...pick('breakup','instagram',require('../../assets/samples/desk.jpg'),'tiktok'),x:-112,y:76,turn:5},
];
/** The middle of the library tile, and how close a video's own middle has to be let go to land in it. */
const home={x:0,y:-15},reach=88;
const circle=Array.from({length:17},(_,i)=>i/16),sway=(size:number,start:number)=>circle.map(t=>size*Math.sin((t+start)*Math.PI*2));
const one=(a:number,b:number)=>({inputRange:[0,1],outputRange:[a,b]});
// The library's own three cards. What they drag in takes the front one, and the ones before it move back a place.
const slots=[{x:0,y:0,turn:0,size:1},{x:-19,y:4,turn:-13,size:0.88},{x:19,y:4,turn:13,size:0.88}] as const,cw=35,ch=54;
const places=slots.map((_,i)=>i),spot=(at:Animated.Value,of:(s:typeof slots[number])=>number)=>at.interpolate({inputRange:places,outputRange:slots.map(of)});
function Card({slot,picture}:{slot:number;picture?:ImageSourcePropType}){
 const reduced=useReducedMotion(),at=useRef(new Animated.Value(slot)).current;
 useEffect(()=>{const a=Animated.timing(at,{toValue:slot,duration:reduced?0:420,easing:spring,...native});a.start();return()=>a.stop();},[at,reduced,slot]);
 return <Animated.View style={{position:'absolute',width:cw,height:ch,zIndex:3-slot,borderRadius:9,overflow:'hidden',backgroundColor:desktop.bg,opacity:picture||!slot?1:0.62,...(picture&&{borderWidth:1.5,borderColor:desktop.bg}),transform:[{translateX:spot(at,s=>s.x)},{translateY:spot(at,s=>s.y)},{rotate:at.interpolate({inputRange:places,outputRange:slots.map(s=>`${s.turn}deg`)})},{scale:spot(at,s=>s.size)}]}}>
  {!!picture&&<Image source={picture} accessible={false} resizeMode="cover" style={{width:'100%',height:'100%'}}/>}
 </Animated.View>;
}
/** Videos floating around the library. They drag one in themselves; now and then one leans that way to show how. */
export function Gather({added,onAdd,onHold}:{added:readonly number[];onAdd:(i:number)=>void;onHold:(held:boolean)=>void}){
 const reduced=useReducedMotion(),time=useRef(new Animated.Value(0)).current,open=useRef(new Animated.Value(0)).current,bump=useRef(new Animated.Value(0)).current,lean=useRef(new Animated.ValueXY()).current;
 const v=useRef(videos.map(()=>({at:new Animated.ValueXY(),lift:new Animated.Value(0),gone:new Animated.Value(0)}))).current;
 const [held,setHeld]=useState<number|null>(null);
 // The first to start is the only one that moves: a second finger can't take another.
 const now=useRef({held:null as number|null,over:false,tapped:{i:-1,at:0},alive:true,reduced,added,onAdd}).current;now.reduced=reduced;now.added=added;now.onAdd=onAdd;
 useEffect(()=>{now.alive=true;return()=>{now.alive=false;};},[now]);
 useEffect(()=>{if(reduced)return;const float=Animated.loop(Animated.timing(time,{toValue:1,duration:11000,easing:Easing.linear,...native}));float.start();return()=>{float.stop();time.setValue(0);};},[reduced,time]);
 useEffect(()=>{onHold(held!==null);},[held,onHold]);useEffect(()=>()=>onHold(false),[onHold]);
 const started=added.length>0;
 useEffect(()=>{
  if(reduced||started||held!==null)return;
  let i=0,timer:ReturnType<typeof setTimeout>;
  const nudge=()=>{const card=videos[i]!,{at,lift}=v[i]!;i=(i+1)%videos.length;const x=(home.x-card.x)*0.26,y=(home.y-card.y)*0.26;
   Animated.parallel([
    Animated.sequence([Animated.timing(at,{toValue:{x,y},duration:520,easing:settle,...native}),Animated.timing(at,{toValue:{x:0,y:0},duration:620,easing:spring,...native})]),
    Animated.sequence([Animated.timing(lift,{toValue:0.6,duration:520,easing:settle,...native}),Animated.timing(lift,{toValue:0,duration:620,easing:settle,...native})]),
    Animated.sequence([Animated.delay(260),Animated.timing(open,{toValue:0.45,duration:260,easing:settle,...native}),Animated.timing(open,{toValue:0,duration:480,easing:settle,...native})]),
   ]).start(({finished})=>{if(finished)timer=setTimeout(nudge,1900);});};
  timer=setTimeout(nudge,1200);
  return()=>{clearTimeout(timer);v.forEach((a,k)=>{if(now.held!==k){a.at.stopAnimation();a.at.setValue({x:0,y:0});a.lift.stopAnimation();a.lift.setValue(0);}});open.stopAnimation();open.setValue(0);};
 },[reduced,started,held,v,open,now]);
 const pans=useMemo(()=>{
  const to=(value:Animated.Value,toValue:number,duration:number,easing=settle)=>Animated.timing(value,{toValue,duration:now.reduced?0:duration,easing,...native});
  const rest=()=>{now.over=false;Animated.parallel([to(open,0,300),Animated.timing(lean,{toValue:{x:0,y:0},duration:now.reduced?0:320,easing:spring,...native})]).start();};
  const free=(i:number)=>{if(now.held===i)now.held=null;if(now.alive)setHeld(h=>h===i?null:h);};
  const add=(i:number)=>{
   if(now.added.includes(i))return;
   const {at,gone}=v[i]!,card=videos[i]!;now.held=i;
   Animated.parallel([Animated.timing(at,{toValue:{x:home.x-card.x,y:home.y-card.y},duration:now.reduced?0:200,easing:Easing.in(Easing.quad),...native}),to(gone,1,200,Easing.in(Easing.quad))]).start(()=>{
    if(!now.alive)return;
    thud(0.7);rest();free(i);now.onAdd(i);AccessibilityInfo.announceForAccessibility('Added to your library');
    if(!now.reduced)Animated.sequence([to(bump,1,90,Easing.out(Easing.quad)),to(bump,0,460,spring)]).start();
   });
  };
  const back=(i:number)=>{const {at,lift}=v[i]!;rest();Animated.parallel([Animated.timing(at,{toValue:{x:0,y:0},duration:now.reduced?0:460,easing:spring,...native}),to(lift,0,300)]).start(()=>free(i));};
  return videos.map((card,i)=>({add:()=>add(i),handlers:PanResponder.create({
   onStartShouldSetPanResponder:()=>now.held===null&&!now.added.includes(i),
   // Once it is in their hand it stays there: no scrolling the page, no swiping back.
   onPanResponderTerminationRequest:()=>false,onShouldBlockNativeResponder:()=>true,
   onPanResponderGrant:()=>{const {at,lift}=v[i]!;now.held=i;setHeld(i);at.stopAnimation();at.setValue({x:0,y:0});lift.stopAnimation();to(lift,1,180,spring).start();haptic('tick');},
   onPanResponderMove:(_,g)=>{
    if(now.held!==i)return;v[i]!.at.setValue({x:g.dx,y:g.dy});
    const x=card.x+g.dx-home.x,y=card.y+g.dy-home.y,over=Math.hypot(x,y)<reach;
    if(!now.reduced)lean.setValue({x:Math.max(-9,Math.min(9,x*0.08)),y:Math.max(-9,Math.min(9,y*0.08))});
    if(over!==now.over){now.over=over;open.stopAnimation();to(open,over?1:0,over?260:220,over?spring:settle).start();if(over)haptic('tick');}
   },
   onPanResponderRelease:(_,g)=>{
    if(now.held!==i)return;
    if(Math.hypot(card.x+g.dx-home.x,card.y+g.dy-home.y)<reach){add(i);return;}
    // Dragging isn't for everyone, so two taps put it in as well.
    if(Math.hypot(g.dx,g.dy)<8){const t=Date.now(),twice=now.tapped.i===i&&t-now.tapped.at<420;now.tapped={i,at:t};if(twice){add(i);return;}}
    back(i);
   },
   onPanResponderTerminate:()=>{if(now.held===i)back(i);},
  }).panHandlers}));
 },[bump,lean,now,open,v]);
 return <View style={{flexGrow:1,justifyContent:'center',gap:18}}>
  <View style={{height:306,alignItems:'center',justifyContent:'center'}}>
   <Animated.View accessible accessibilityLabel={`Your library, ${added.length} ${added.length===1?'video':'videos'}`} style={{alignItems:'center',gap:8,transform:[{translateX:lean.x},{translateY:lean.y},{scale:Animated.multiply(open.interpolate(one(1,1.18)),bump.interpolate(one(1,1.2)))}]}}>
    <View style={{width:92,height:92,borderRadius:30,alignItems:'center',justifyContent:'center',backgroundColor:color.fill,boxShadow:desktop.shadowCard}}>
     {places.slice(added.length).map(slot=><Card key={`blank${slot}`} slot={slot}/>)}
     {added.map((i,n)=><Card key={i} slot={added.length-1-n} picture={videos[i]!.picture}/>)}
    </View>
    <Text style={[styles.body,{fontWeight:'700'}]}>your library</Text>
   </Animated.View>
   {videos.map((video,i)=>{if(added.includes(i))return null;const {at,lift,gone}=v[i]!,calm=Animated.subtract(1,lift),drift=(range:number[])=>Animated.multiply(calm,time.interpolate({inputRange:circle,outputRange:range}));return <Animated.View key={i} {...pans[i]!.handlers}
    accessible accessibilityRole="button" accessibilityLabel={`Video from ${video.from}, ${i+1} of ${videos.length}`} accessibilityHint="Adds it to your library" accessibilityActions={[{name:'activate'}]} onAccessibilityAction={()=>pans[i]!.add()} onAccessibilityTap={()=>pans[i]!.add()}
    style={{position:'absolute',width:w,height:h,zIndex:held===i?3:1,transform:[
     {translateX:Animated.add(Animated.add(video.x,at.x),drift(sway(7,i*0.31)))},
     {translateY:Animated.add(Animated.add(video.y,at.y),drift(sway(9,i*0.37+0.2)))},
     {rotate:Animated.add(Animated.multiply(lift.interpolate(one(1,0.35)),video.turn),drift(sway(2.5,i*0.4))).interpolate({inputRange:[-90,90],outputRange:['-90deg','90deg']})},
     {scale:Animated.multiply(lift.interpolate(one(1,1.14)),gone.interpolate(one(1,cw/w/1.14)))}]}}>
     <View style={{flex:1,borderRadius:16,overflow:'hidden',borderWidth:2.5,borderColor:desktop.bg,boxShadow:desktop.shadowCard}}>
      <Image source={video.picture} accessible={false} resizeMode="cover" style={{width:'100%',height:'100%'}}/>
      <View style={{position:'absolute',left:5,bottom:5,borderRadius:8,paddingHorizontal:6,paddingVertical:2,backgroundColor:'rgba(20,20,18,.78)'}}><Text allowFontScaling={false} style={{fontSize:11,fontWeight:'700',color:desktop.onCamera}}>{video.from}</Text></View>
     </View>
    </Animated.View>;})}
  </View>
  <Text style={[styles.dim,{textAlign:'center'}]}>just an example. you can paste yours anytime.</Text>
 </View>;
}
