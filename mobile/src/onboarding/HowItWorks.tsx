import {useEffect,useMemo,useRef,useState} from 'react';
import {Animated,Easing,Image,Pressable,Text as NativeText,View,type TextStyle} from 'react-native';
import {clip} from '../clips';
import {haptic} from '../haptics';
import {settle,useReducedMotion} from '../motion';
import {LynxrGuy} from '../preview/LynxrGuy';
import {adapt} from '../adapt';
import {Text,color} from '../ui';
import {beats,cutOf,cuts,flow,lengthAfter,long,off,said,type Spot} from './how';
import {bone,ink,orange,pink} from './Cuts';
import {scene} from './Scene';

const move=Easing.inOut(Easing.cubic),ball=148,still=20,captions=[['my cat','edits'],['all of','my videos']] as const;
const quick={useNativeDriver:true,isInteraction:false} as const;
const type=(size:number,tint:TextStyle['color']):TextStyle=>({color:tint,fontSize:size,lineHeight:size*1.2,fontWeight:'800',letterSpacing:-size*0.03});
/** Goes to 1 when `on` is, on the native side. With Reduce Motion it is simply there. */
function useGo(on:boolean,duration:number,reduced:boolean,easing=move,delay=0){
 const v=useRef(new Animated.Value(0)).current;
 useEffect(()=>{
  if(reduced||!on){v.setValue(on?1:0);return;}
  const a=Animated.timing(v,{toValue:1,duration,delay,easing,...quick});a.start();return()=>a.stop();
 },[on,duration,delay,easing,reduced,v]);
 return v;
}
const between=(v:Animated.Value,from:number,to:number)=>v.interpolate({inputRange:[0,1],outputRange:[from,to]});

/** One word of what is said. It slides along as others are cut, slips to another line without crossing the page, and leaves when it is cut itself. */
function Word({text,spot,size,high,cut,done,aim,reduced}:{text:string;spot:Spot;size:number;high:number;cut:number;done:number;aim:number;reduced:boolean}){
 const x=useRef(new Animated.Value(spot.x)).current,y=useRef(new Animated.Value(spot.line*high)).current,here=useRef(new Animated.Value(1)).current,line=useRef(spot.line);
 const gone=cut>=0&&cut<done,left=useGo(gone,550,reduced),struck=useGo(cut>0&&aim>=cut,250,reduced,move,200);
 useEffect(()=>{
  if(gone)return;
  const to=spot.line*high,slip=line.current!==spot.line;line.current=spot.line;
  if(reduced){x.setValue(spot.x);y.setValue(to);return;}
  const a=slip?Animated.sequence([Animated.timing(here,{toValue:0,duration:190,delay:120,...quick}),Animated.parallel([Animated.timing(x,{toValue:spot.x,duration:0,...quick}),Animated.timing(y,{toValue:to,duration:0,...quick})]),Animated.timing(here,{toValue:1,duration:190,...quick})])
   :Animated.parallel([Animated.timing(x,{toValue:spot.x,duration:380,delay:120,easing:move,...quick}),Animated.timing(y,{toValue:to,duration:0,...quick}),Animated.timing(here,{toValue:1,duration:120,...quick})]);
  a.start();return()=>a.stop();
 },[spot.x,spot.line,high,gone,reduced,x,y,here]);
 return <Animated.View style={{position:'absolute',left:0,top:0,opacity:Animated.multiply(here,between(left,1,0)),transform:[{translateX:x},{translateY:y},{scale:between(left,1,1.25)},{rotate:left.interpolate({inputRange:[0,1],outputRange:['0deg','28deg']})}]}}>
  <NativeText allowFontScaling={false} style={type(size,cut<0?color.ink:orange)}>{text}</NativeText>
  {cut>0&&<Animated.View style={{position:'absolute',left:-4,right:-4,top:size*0.6,height:5,borderRadius:3,backgroundColor:orange,transformOrigin:'left',transform:[{scaleX:struck}]}}/>}
 </Animated.View>;
}
/** How long the video is, with what gets cut in orange. */
function Length({width,done,reduced}:{width:number;done:number;reduced:boolean}){
 const [now,setNow]=useState(long),to=lengthAfter(done),each=width/long;
 useEffect(()=>{if(now<=to)return;const t=setTimeout(()=>setNow(n=>reduced?to:n-1),reduced?0:130);return()=>clearTimeout(t);},[now,to,reduced]);
 const shift=useRef(off.map(()=>new Animated.Value(0))).current,bar=useRef(new Animated.Value(0)).current;
 useEffect(()=>{
  const run=(v:Animated.Value,toValue:number)=>Animated.timing(v,{toValue,duration:reduced?0:400,delay:reduced?0:100,easing:move,...quick});
  const a=Animated.parallel([run(bar,-(long-lengthAfter(done))*each),...shift.map((v,i)=>run(v,-(long-lengthAfter(Math.min(done,i)))*each))]);
  a.start();return()=>a.stop();
 },[done,each,reduced,bar,shift]);
 return <View style={{width,gap:6}}>
  <NativeText allowFontScaling={false} style={[type(28,color.ink),{fontVariant:['tabular-nums']}]}>0:{String(now).padStart(2,'0')}</NativeText>
  <View style={{height:10,borderRadius:5,overflow:'hidden',backgroundColor:adapt('rgba(20,20,18,.12)','rgba(255,253,251,.2)')}}>
   <Animated.View style={{position:'absolute',left:0,top:0,width,height:10,borderRadius:5,backgroundColor:color.ink,transform:[{translateX:bar}]}}/>
   {off.map((o,i)=>i>=done&&<Animated.View key={i} style={{position:'absolute',left:o.at*each,top:0,width:o.takes*each,height:10,backgroundColor:orange,transform:[{translateX:shift[i]!}]}}/>)}
  </View>
 </View>;
}
/** Bits of our two colors, once. */
export function Burst({x,y,bits,far}:{x:number;y:number;bits:number;far:number}){
 const v=useRef(new Animated.Value(0)).current;
 useEffect(()=>{const a=Animated.timing(v,{toValue:1,duration:900,easing:Easing.out(Easing.cubic),...quick});a.start();return()=>a.stop();},[v]);
 return <View pointerEvents="none" style={{position:'absolute',left:x,top:y}}>{Array.from({length:bits},(_,i)=>{
  const turn=i/bits*Math.PI*2+i%3*0.2,reach=far+i*37%50,size=i%3?10:7;
  return <Animated.View key={i} style={{position:'absolute',left:-size/2,top:-size/2,width:size,height:size,borderRadius:size/2,backgroundColor:i%2?pink:orange,opacity:v.interpolate({inputRange:[0,0.5,1],outputRange:[1,0.8,0]}),transform:[{translateX:between(v,0,Math.cos(turn)*reach)},{translateY:between(v,0,Math.sin(turn)*reach+40)}]}}/>;
 })}</View>;
}
/** Our own cat, for a build that has no clip: only its head and paws, over a laptop, on pink. */
function DrawnCat(){
 const ear=(left:`${number}%`)=><View style={{position:'absolute',left,top:'27.5%',width:'13%',height:'13%',borderRadius:3,backgroundColor:ink,transform:[{scaleY:1.7},{rotate:'45deg'}]}}/>;
 const dot=(left:`${number}%`,top:`${number}%`,wide:`${number}%`,tint:string)=><View style={{position:'absolute',left,top,width:wide,aspectRatio:1,borderRadius:999,backgroundColor:tint}}/>;
 return <View style={{position:'absolute',inset:0,backgroundColor:pink}}>
  {ear('32%')}{ear('55%')}{dot('28%','27%','44%',ink)}{dot('38%','42%','6%',bone)}{dot('56%','42%','6%',bone)}
  <View style={{position:'absolute',left:'22%',top:'56%',width:'56%',height:'30%',borderRadius:10,backgroundColor:bone}}/>
  <View style={{position:'absolute',left:'14%',top:'84%',width:'72%',height:'5%',borderRadius:999,backgroundColor:bone}}/>
  {dot('29%','52%','11%',ink)}{dot('60%','52%','11%',ink)}
 </View>;
}
/** White words with a black edge, landing one at a time. The one that just landed is pink. */
function Caption({lines,size,reduced}:{lines:readonly string[];size:number;reduced:boolean}){
 const words=lines.flatMap((l,line)=>l.split(' ').map(w=>({w,line}))),[up,setUp]=useState(reduced?words.length:1);
 useEffect(()=>{if(up>words.length)return;const t=setTimeout(()=>setUp(n=>n+1),340);return()=>clearTimeout(t);},[up,words.length]);
 const edge=size*0.1,around=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6)*edge,Math.sin(i*Math.PI/6)*edge] as const);
 return <View style={{alignItems:'center'}}>{lines.map((l,line)=><View key={l} style={{flexDirection:'row',gap:size*0.26}}>{words.map((o,i)=>o.line===line&&<View key={i} style={{opacity:i<up?1:0}}>
  {around.map(([x,y],n)=><NativeText key={n} allowFontScaling={false} style={[type(size,ink),{position:'absolute',left:x,top:y}]}>{o.w}</NativeText>)}
  <NativeText allowFontScaling={false} style={type(size,i===up-1&&up<=words.length?'#ff8fc0':bone)}>{o.w}</NativeText>
 </View>)}</View>)}</View>;
}

/**
 * What comes after "hola": a short video with an "um" in it. They tap the um out, and lynxr cuts the rest and adds the captions.
 * It waits for them: after a few seconds a finger shows where to tap, and keeps showing. "Let's create" is under it the whole time, so nobody has to watch.
 */
export function HowItWorks({name}:{name:string}){
 const reduced=useReducedMotion(),[box,setBox]=useState({w:0,h:0}),[wide,setWide]=useState<Record<number,number>>({});
 const [begun,setBegun]=useState(false),[done,setDone]=useState(0),[aim,setAim]=useState(0),[open,setOpen]=useState(false),[caption,setCaption]=useState(-1),[ended,setEnded]=useState(false);
 const tapped=done>0,k=Math.min(1,box.w/346,box.h/540),size=Math.max(24,40*k),high=size*1.3,top=92,small=124*k;
 const widths=said.map((_,i)=>wide[i]??0),ready=box.w>0&&said.every((_,i)=>wide[i]!==undefined);
 const spots=useMemo(()=>flow(widths,done,box.w,size*0.27),[widths.join(),done,box.w,size]);
 const wordsTop=top+small+26*k,bigH=Math.min(400,box.h-top-52),bigW=Math.min(box.w-24,bigH*0.805);
 useEffect(()=>{const t=setTimeout(()=>setBegun(true),2000);return()=>clearTimeout(t);},[]);
 useEffect(()=>{
  if(!tapped)return;
  const timers:ReturnType<typeof setTimeout>[]=[],at=(ms:number,f:()=>void)=>timers.push(setTimeout(f,ms));
  beats.cuts.forEach((ms,i)=>{at(ms-450,()=>setAim(i+1));at(ms,()=>{haptic('tap');setDone(i+2);});});
  at(beats.open,()=>setOpen(true));beats.captions.forEach((ms,i)=>at(ms,()=>setCaption(i)));
  at(beats.done,()=>{haptic('success');setEnded(true);});
  return()=>timers.forEach(clearTimeout);
 },[tapped]);
 const cut=()=>{if(done)return;haptic('hit');setDone(1);};
 // Nobody touching it: a finger comes in, taps, and goes again. It only shows them; the cut is theirs to make.
 const finger=useRef(new Animated.Value(0)).current;
 useEffect(()=>{
  if(!begun||tapped||reduced||!ready)return;
  const a=Animated.sequence([Animated.delay(3000),Animated.loop(Animated.sequence([Animated.timing(finger,{toValue:1,duration:1700,easing:Easing.linear,...quick}),Animated.delay(1500),Animated.timing(finger,{toValue:0,duration:0,...quick})]))]);
  a.start();return()=>{a.stop();finger.setValue(0);};
 },[begun,tapped,reduced,ready,finger]);

 const say=!begun?'':!tapped?'tap the “um”.':!open?'nice. lynxr gets the rest.':!ended?'and the captions.':'that’s editing. done.';
 const middle=(word:number,on=spots):[number,number]=>[(on[word]?.x??0)+(widths[word]??0)/2,wordsTop+(on[word]?.line??0)*high+size*0.6];
 // Where he is: over "hola", waiting in the corner, on the word he is cutting (where it was, not where the line closes up to), then on the corner of the finished video.
 const target:{x:number;y:number;r:number}=!begun?{x:box.w/2,y:box.h/2-50,r:ball/2}:open?{x:Math.min(box.w-34,(box.w+bigW)/2-10),y:top+bigH+4,r:44}:aim>0?(([x,y])=>({x,y:y-6,r:36}))(middle(cuts[aim]![0]!,flow(widths,aim,box.w,size*0.27))):{x:box.w-42,y:box.h-50,r:46};
 const spot=useRef(new Animated.ValueXY()).current,big=useRef(new Animated.Value(1)).current,turn=useRef(new Animated.Value(0)).current,hop=useRef(new Animated.Value(0)).current,placed=useRef(false);
 useEffect(()=>{
  if(!box.w)return;
  const to={x:target.x-ball/2,y:target.y-ball/2},scale=target.r*2/ball;
  if(reduced||!placed.current){placed.current=true;spot.setValue(to);big.setValue(scale);return;}
  const duration=open?800:aim>0?450:650,a=Animated.parallel([Animated.timing(spot,{toValue:to,duration,easing:move,...quick}),Animated.timing(big,{toValue:scale,duration,easing:move,...quick}),Animated.timing(turn,{toValue:open?0:aim,duration:open?0:duration,easing:move,...quick})]);
  a.start();return()=>a.stop();
 },[target.x,target.y,target.r,aim,open,reduced,box.w,spot,big,turn]);
 useEffect(()=>{if(!tapped||reduced)return;const a=Animated.sequence([Animated.timing(hop,{toValue:-34,duration:260,easing:Easing.out(Easing.quad),...quick}),Animated.timing(hop,{toValue:0,duration:260,easing:Easing.in(Easing.quad),...quick})]);a.start();return()=>a.stop();},[tapped,reduced,hop]);
 // The video grows out of its corner. Its size and corners need the JS side.
 const grow=useRef(new Animated.Value(0)).current;
 useEffect(()=>{if(!open)return;if(reduced){grow.setValue(1);return;}const a=Animated.timing(grow,{toValue:1,duration:700,easing:move,useNativeDriver:false,isInteraction:false});a.start();return()=>a.stop();},[open,reduced,grow]);
 // One small pop when it is all done.
 const pop=useRef(new Animated.Value(1)).current;
 useEffect(()=>{if(!ended||reduced)return;const a=Animated.sequence([Animated.timing(pop,{toValue:1.04,duration:130,easing:settle,...quick}),Animated.timing(pop,{toValue:1,duration:260,easing:move,...quick})]);a.start();return()=>a.stop();},[ended,reduced,pop]);
 const g=(from:number,to:number)=>between(grow,from,to);
 const hola=useGo(begun,250,reduced),work=useGo(begun&&ready,450,reduced,settle,reduced?0:250),beat=useRef(new Animated.Value(1)).current;
 useEffect(()=>{if(!begun||tapped||reduced)return;const a=Animated.loop(Animated.sequence([1.06,1].map(toValue=>Animated.timing(beat,{toValue,duration:520,easing:Easing.inOut(Easing.sin),...quick}))));a.start();return()=>a.stop();},[begun,tapped,reduced,beat]);
 const gone=useGo(open,320,reduced),popped=useGo(tapped,450,reduced);
 const [ux,uy]=middle(2),um=(widths[2]??0)+14,photo=clip('meme-cat-typing');
 return <View style={{flex:1,minHeight:430}} onLayout={e=>{const {width:w,height:h}=e.nativeEvent.layout;setBox(b=>Math.abs(b.w-w)<1&&Math.abs(b.h-h)<1?b:{w,h});}}>
  {/* Every word is measured where nobody sees it, so the lines can be worked out before and after each cut. */}
  {box.w>0&&<View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:'absolute',left:0,top:0,opacity:0}}>{said.map((w,i)=><View key={`${i}${size}`} style={{position:'absolute'}} onLayout={e=>{const n=e.nativeEvent.layout.width;setWide(all=>all[i]===n?all:{...all,[i]:n});}}><NativeText allowFontScaling={false} numberOfLines={1} style={type(size,ink)}>{w}</NativeText></View>)}</View>}
  {!begun&&<Animated.View style={{position:'absolute',left:0,right:0,top:box.h/2+44,opacity:box.w?between(hola,1,0):0}}><Text accessibilityRole="header" style={[scene.title,{textAlign:'center'}]}>hola <Text style={scene.title}>{name}</Text> 🖖</Text></Animated.View>}
  {begun&&<Text accessibilityRole="header" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.15} style={[scene.title,{maxWidth:270}]}>{say}</Text>}
  {begun&&ready&&<Animated.View style={{position:'absolute',inset:0,opacity:work}}>
   <Animated.View pointerEvents="none" style={{position:'absolute',inset:0,transform:[{scale:pop}]}}><Animated.View accessible={false} style={{position:'absolute',left:g(0,(box.w-bigW)/2),top,width:g(small,bigW),height:g(small,bigH),borderRadius:g(20,28),boxShadow:'0px 10px 26px rgba(30, 27, 24, .16)'}}>
    <Animated.View style={{flex:1,overflow:'hidden',borderRadius:g(20,28),backgroundColor:'#4a3524'}}>
     <Animated.View style={{position:'absolute',top:0,left:g(0,(bigW-bigH)*(photo?0.62:0.5)),width:g(small,bigH),height:g(small,bigH)}}>
      {photo?<Image source={photo} accessible={false} resizeMode="cover" style={{width:'100%',height:'100%'}}/>:<DrawnCat/>}
     </Animated.View>
     {caption>=0&&<View style={{position:'absolute',left:0,right:0,bottom:still}}><Caption key={caption} lines={captions[caption]!} size={Math.min(38,bigW/8.4)} reduced={reduced}/></View>}
    </Animated.View>
   </Animated.View></Animated.View>
   <Animated.View accessible={false} pointerEvents={open?'none':'box-none'} style={{position:'absolute',inset:0,opacity:between(gone,1,0)}}>
    <View style={{position:'absolute',left:small+22,top:top+small-52}}><Length width={box.w-small-22} done={done} reduced={reduced}/></View>
    <View pointerEvents="none" accessible accessibilityLabel={said.filter((_,i)=>cutOf(i)<0||cutOf(i)>=done).join(' ')} style={{position:'absolute',left:0,top:wordsTop}}>{said.map((w,i)=>i!==2&&<Word key={`${i}${size}`} text={w} spot={spots[i]!} size={size} high={high} cut={cutOf(i)} done={done} aim={aim} reduced={reduced}/>)}</View>
    <Animated.View pointerEvents={tapped?'none':'auto'} style={{position:'absolute',left:ux-um/2,top:uy-size*0.64,opacity:between(popped,1,0),transform:[{scale:Animated.multiply(beat,between(popped,1,1.25))},{rotate:popped.interpolate({inputRange:[0,1],outputRange:['0deg','-28deg']})}]}}>
     <Pressable accessibilityRole="button" accessibilityLabel="Cut the um" disabled={tapped} onPressIn={cut} onPress={cut} hitSlop={14} style={{width:um,height:size*1.28,borderRadius:size*0.5,backgroundColor:orange,alignItems:'center',justifyContent:'center'}}><NativeText allowFontScaling={false} style={type(size,ink)}>um</NativeText></Pressable>
    </Animated.View>
   </Animated.View>
   {!tapped&&!reduced&&<Animated.View pointerEvents="none" style={{position:'absolute',left:ux-20,top:uy-16,width:46,height:46,borderRadius:23,borderWidth:2,borderColor:'rgba(20,20,18,.45)',backgroundColor:'rgba(120,118,114,.4)',opacity:finger.interpolate({inputRange:[0,0.15,0.8,1],outputRange:[0,1,1,0]}),transform:[{translateX:finger.interpolate({inputRange:[0,0.3,0.55,1],outputRange:[90,32,0,0]})},{translateY:finger.interpolate({inputRange:[0,0.3,0.55,1],outputRange:[150,54,0,0]})},{scale:finger.interpolate({inputRange:[0,0.58,0.68,0.8,1],outputRange:[1,1,0.8,1,1]})}]}}/>}
   {tapped&&!reduced&&<Burst x={ux} y={uy} bits={12} far={70}/>}
  </Animated.View>}
  {box.w>0&&<Animated.View pointerEvents="none" style={{position:'absolute',left:0,top:0,width:ball,height:ball,transform:[{translateX:spot.x},{translateY:spot.y},{translateY:hop},{scale:big},{rotate:turn.interpolate({inputRange:[0,1,2,3],outputRange:['0deg','-360deg','0deg','-360deg']})}]}}><LynxrGuy size={ball} gaze={begun&&!open?(aim?[0,0]:[-0.8,-1]):null}/></Animated.View>}
  {ended&&!reduced&&<Burst x={box.w/2} y={top+bigH/2} bits={20} far={190}/>}
 </View>;
}
