import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {Animated,Easing,Image,Text as NativeText,View,useWindowDimensions,type TextStyle} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {haptic,type Haptic} from '../haptics';
import {settle,spring,useReducedMotion} from '../motion';
import {LynxrGuy} from '../preview/LynxrGuy';
import {desktop} from '../theme';
import {Icon} from '../ui';
import {advance,beatsAfter,cap,cue,lineBox,linesOf,type Frame} from './story';
/** Black, white, the brand orange and the brand pink, and nothing else. */
export const night='#0b0a0d',blaze='#ff5b3a',hot='#f0569b',bone='#fffdfb';
const middle={flex:1,alignItems:'center',justifyContent:'center'} as const,fill={position:'absolute',inset:0} as const;

/** The song: where this frame starts in it, and where it is now. Nothing outside it means the timings run on their own. */
type Music={start:number;now:()=>number};
export const Song=createContext<Music|null>(null);
/** Counts up through `times` (ms), read off the song itself, so a late start or a slow frame never drifts. Every step can be felt. With Reduce Motion everything is simply there. */
function useSteps(times:number[],feel?:(step:number)=>Haptic|null){
 const reduced=useReducedMotion(),music=useContext(Song),[step,setStep]=useState(0),key=times.join();
 useEffect(()=>{
  setStep(0);
  if(music){
   let done=0,frame=0;
   // A frame early, because what is set now is seen on the next one.
   const tick=()=>{const ms=(music.now()-music.start)*1000+16;let n=done;while(n<times.length&&times[n]!<=ms)n++;if(n>done){done=n;setStep(n);const f=feel?.(n);if(f)haptic(f);}if(done<times.length)frame=requestAnimationFrame(tick);};
   tick();return()=>cancelAnimationFrame(frame);
  }
  const timers=times.map((t,i)=>setTimeout(()=>{setStep(i+1);const f=feel?.(i+1);if(f)haptic(f);},t));return()=>timers.forEach(clearTimeout);
 },[key,music]);
 return reduced?times.length:step;
}
/** Beats into this frame, as ms: 0 is the cut, 1 the next beat, 0.5 halfway. */
function useBeats(counts:number[]){const start=useContext(Song)?.start??cue(1);return counts.map(n=>Math.round(beatsAfter(start,n)*1000));}
const every=(n:number,gap:number,from=0)=>Array.from({length:n},(_,i)=>from+i*gap);
/** 0 to 1 once, on the native driver. */
function useRun(duration:number,delay=0,easing=settle){
 const reduced=useReducedMotion(),v=useRef(new Animated.Value(0)).current;
 useEffect(()=>{if(reduced){v.setValue(1);return;}v.setValue(0);const a=Animated.timing(v,{toValue:1,duration,delay,easing,useNativeDriver:true,isInteraction:false});a.start();return()=>a.stop();},[v,reduced,duration,delay,easing]);
 return v;
}
const at=(v:Animated.Value,a:number,b:number)=>v.interpolate({inputRange:[0,1],outputRange:[a,b]});

/** A word cut to fill an exact box, however tall or narrow: the trailer's stretched type. */
export function Cut({text,width,height,tint,glow}:{text:string;width:number;height:number;tint:string;glow?:string}){
 const size=height/cap,natural=advance(text)*size,box=natural+size;
 return <View style={{width,height,alignItems:'center',justifyContent:'center'}}>
  <NativeText allowFontScaling={false} accessible={false} numberOfLines={1} style={{width:box,height:size*lineBox,position:'absolute',left:(width-box)/2,top:(height-size*lineBox)/2,textAlign:'center',fontFamily:'Anton',fontSize:size,lineHeight:size*lineBox,color:tint,textTransform:'uppercase',transform:[{scaleX:width/Math.max(1,natural)}],...(glow?{textShadowColor:glow,textShadowRadius:18,textShadowOffset:{width:0,height:0}}:{})}}>{text}</NativeText>
 </View>;
}
function Say({children,tint=hot,size=28,style}:{children:ReactNode;tint?:string;size?:number;style?:TextStyle}){
 return <NativeText maxFontSizeMultiplier={1.3} accessible={false} style={[{color:tint,fontSize:size,fontWeight:'700',letterSpacing:-0.6,textAlign:'center',textTransform:'lowercase',textShadowColor:tint===hot?'rgba(240,86,155,.55)':'transparent',textShadowRadius:14,textShadowOffset:{width:0,height:0}},style]}>{children}</NativeText>;
}
const Page=({tint,children}:{tint:string;children?:ReactNode})=><View style={{...fill,backgroundColor:tint}}>{children}</View>;
/** The owner's glitch pack behind a word: 0.4 seconds of each design in one clip, only the moments dark enough for white type. That is 2.5 changes a second, under the safe limit of three. */
function Glitch({width,on}:{width:number;on:boolean}){
 const reduced=useReducedMotion();
 return <Image source={reduced?require('../../assets/reactions/ready-still.png'):require('../../assets/reactions/ready.gif')} accessible={false} fadeDuration={0} style={{position:'absolute',width,height:width*256/448,opacity:on?1:0}}/>;
}
/** The words, one at a time, on white: all of it up within 1.2 seconds. The last lands on a glitch. On the tap a ring of light closes in and the trailer starts. */
export function Ready({frame,leaving}:{frame:Frame;leaving:boolean}){
 const words=frame.words.split(/\s+/).filter(Boolean),{width,height}=useWindowDimensions(),{bottom}=useSafeAreaInsets(),last=words.length-1;
 const step=useSteps([...every(words.length,1200/(words.length||1),30),1200],s=>s<words.length?'tap':s===words.length?'hit':null);
 const ring=useRef(new Animated.Value(0)).current,gone=useSteps(leaving?[200,340]:[]);
 useEffect(()=>{if(!leaving)return;const a=Animated.timing(ring,{toValue:1,duration:cue(1)*1000-40,easing:Easing.in(Easing.quad),useNativeDriver:true});a.start();return()=>a.stop();},[leaving,ring]);
 const big=height*1.5,fades=(i:number)=>leaving&&gone>(i<last?0:1);
 return <Page tint={bone}>
  <View style={{...middle,flexDirection:'row',gap:8,paddingHorizontal:16}}>{words.map((w,i)=>{const own=i===last,shown=step>i&&!fades(i);
   return <View key={i} style={own?{minWidth:114,alignItems:'center',justifyContent:'center',marginLeft:4}:{zIndex:1}}>{own&&<Glitch width={156} on={shown}/>}<Say size={30} tint={own?bone:leaving?blaze:desktop.text} style={{opacity:shown?1:0}}>{w}</Say></View>;})}</View>
  <View style={{position:'absolute',left:0,right:0,bottom:bottom+44,alignItems:'center',opacity:step>words.length&&!leaving?1:0}}>
   <View style={{minHeight:50,borderRadius:25,paddingHorizontal:26,justifyContent:'center',backgroundColor:'#efeeea'}}><NativeText maxFontSizeMultiplier={1.4} style={{color:desktop.camera,fontSize:16,fontWeight:'600'}}>tap to continue</NativeText></View>
  </View>
  {leaving&&<><Animated.View pointerEvents="none" style={{position:'absolute',left:(width-big)/2,top:(height-big)/2,width:big,height:big,transform:[{scale:at(ring,6,1)}],backgroundImage:`radial-gradient(circle at 50% 50%, rgba(255,253,251,0) 0%, rgba(255,253,251,0) 8%, ${bone} 13%, ${hot} 18%, ${blaze} 26%, ${night} 40%, ${night} 100%)`}}/>
   <Animated.View pointerEvents="none" style={{...fill,backgroundColor:night,opacity:ring.interpolate({inputRange:[0,0.72,1],outputRange:[0,0,1]})}}/></>}
 </Page>;
}
/** A quiet page: one sentence, a line at a time, that the next frame finishes. */
function Note({frame}:{frame:Frame}){
 const lines=linesOf(frame),step=useSteps(useBeats(every(lines.length,1)),()=>'tap');
 return <Page tint={night}><View style={{...middle,paddingHorizontal:24}}><NativeText maxFontSizeMultiplier={1.3} style={{fontSize:26,fontWeight:'600',letterSpacing:-0.5,textAlign:'center'}}>{lines.map((l,i)=><NativeText key={i} style={{color:step>i?bone:'transparent'}}>{l+(i<lines.length-1?' ':'')}</NativeText>)}</NativeText></View></Page>;
}
/** One word fills the screen a letter at a time, then flips colour. */
function Giant({frame}:{frame:Frame}){
 const {width,height}=useWindowDimensions(),{top,bottom}=useSafeAreaInsets(),word=frame.words.trim()||'.',n=word.length;
 const step=useSteps(useBeats([...every(n,0.8/n),1]),s=>s===n?'hit':s<n?'tick':null);
 return <Page tint={blaze}><View style={middle}><Cut text={word.slice(0,Math.max(1,Math.min(n,step)))} width={width-20} height={height-top-bottom-20} tint={step>n?bone:night}/></View></Page>;
}
/** Lines take each other's place. */
function Swap({frame}:{frame:Frame}){
 const lines=linesOf(frame),step=useSteps(useBeats(every(lines.length,1)),()=>'tap');
 return <Page tint={night}><View style={{...middle,paddingHorizontal:24}}><Say>{lines[Math.min(lines.length,Math.max(1,step))-1]}</Say></View></Page>;
}
// The owner's four, one per letter: Toy Story, Homer, Forrest Gump, Iron Man. Each file is one clip repeated down a strip of film, a third of a loop apart.
const strips=[require('../../assets/reactions/film-f.gif'),require('../../assets/reactions/film-i.gif'),require('../../assets/reactions/film-l.gif'),require('../../assets/reactions/film-m.gif')];
/** Small words, then one enormous word whose letters are windows onto movies and memes, in black and white. White type multiplied over the clips: white lets them through, the rest stays dark. */
function Film({frame}:{frame:Frame}){
 const {width,height}=useWindowDimensions(),{top,bottom}=useSafeAreaInsets(),lines=linesOf(frame),big=lines.at(-1)??'',lead=lines.slice(0,-1).join(' ').split(' ').filter(Boolean),letters=[...big],total=Math.max(.01,advance(big));
 const step=useSteps(useBeats([...lead.map((_,i)=>Math.min(i,3)/4),1]),s=>s>lead.length?'hit':'tap'),shown=step>lead.length,w=width-20,h=(height-top-bottom)*0.62,size=Math.min(58,width*0.145);
 return <Page tint={night}><View style={{flex:1,paddingTop:top+12,paddingBottom:bottom+8,alignItems:'center'}}>
  <View style={{flex:1,justifyContent:'center',paddingHorizontal:16}}><NativeText allowFontScaling={false} accessible={false} adjustsFontSizeToFit numberOfLines={3} style={{textAlign:'center'}}>{lead.map((l,i)=><Say key={i} size={size} tint={step>i?hot:'transparent'}>{l+(i<lead.length-1?' ':'')}</Say>)}</NativeText></View>
  <View style={{width:w,height:h,overflow:'hidden',isolation:'isolate',opacity:shown?1:0}}>
   <View style={{...fill,flexDirection:'row'}}>{letters.map((l,i)=><Image key={i} source={strips[i%strips.length]} accessible={false} fadeDuration={0} resizeMode="cover" style={{width:w*advance(l)/total,height:h}}/>)}</View>
   <View style={{...fill,backgroundColor:'#808080',mixBlendMode:'saturation'}}/>
   <View style={{...fill,backgroundColor:night,mixBlendMode:'multiply'}}><Cut text={big} width={w} height={h} tint={bone}/></View>
  </View>
 </View></Page>;
}
/** Words, or whole lines, arrive and stay. */
function Build({frame,by}:{frame:Frame;by:'word'|'line'}){
 const lines=linesOf(frame),parts=by==='line'?lines:lines.join(' ').split(' '),step=useSteps(useBeats(every(parts.length,by==='line'?1:0.25)),()=>'tap');
 return <Page tint={night}><View style={{...middle,paddingHorizontal:24}}>{by==='line'?parts.map((p,i)=><Say key={i} style={{opacity:step>i?1:0}}>{p}</Say>):<NativeText style={{textAlign:'center'}}>{parts.map((p,i)=><Say key={i} tint={step>i?hot:'transparent'}>{p+(i<parts.length-1?' ':'')}</Say>)}</NativeText>}</View></Page>;
}
/** The word becomes a feed: repeated down the page, and it will not stop moving. */
function Wall({frame}:{frame:Frame}){
 const {width,height}=useWindowDimensions(),word=frame.words.trim()||'.',n=word.length,times=useBeats([...every(n,0.85/n),1]),step=useSteps(times,s=>s===n+1?'hit':'tick');
 const shown=word.slice(0,Math.max(1,Math.min(n,step))),rows=step<2?1:step<4?3:8,h=rows===1?height*0.4:height/rows-8,run=useRun(1100,times[n],Easing.in(Easing.quad));
 return <Page tint={blaze}><Animated.View style={{...middle,gap:8,transform:[{translateY:at(run,0,-height/8*1.5)}]}}>{Array.from({length:rows===8?12:rows},(_,i)=><Cut key={i} text={shown} width={width-16} height={h} tint={step>n?bone:night}/>)}</Animated.View></Page>;
}
const faces=['Snell Roundhand','American Typewriter','Didot','Futura','Zapfino','Copperplate'];
/** The middle line keeps changing its mind about who it is. */
function Fonts({frame}:{frame:Frame}){
 const [a='',b='',c='']=linesOf(frame),step=useSteps(useBeats([0.5,...every(5,0.17,1),2]),s=>s===7?'hit':s===1?'tap':'tick'),font=faces[Math.min(faces.length-1,Math.max(0,step-1))]!;
 return <Page tint={night}><View style={{...middle,gap:10,paddingHorizontal:20}}><Say size={26}>{a}</Say>
  <View style={{height:96,justifyContent:'center'}}><NativeText accessible={false} allowFontScaling={false} adjustsFontSizeToFit numberOfLines={1} style={{fontFamily:font,fontSize:font==='Zapfino'?30:54,lineHeight:font==='Zapfino'?96:undefined,fontWeight:font==='Zapfino'?undefined:'700',textAlign:'center',color:step>6?bone:hot,opacity:step>0?1:0,textShadowColor:'rgba(240,86,155,.8)',textShadowRadius:16,textShadowOffset:{width:0,height:0}}}>{b}</NativeText></View>
  <Say size={26} style={{opacity:step>6?1:0}}>{c}</Say></View></Page>;
}
/** One white frame, and it is stamped. */
function Stamp({frame}:{frame:Frame}){
 const {width}=useWindowDimensions(),[a='',b='']=linesOf(frame),reduced=useReducedMotion(),step=useSteps(useBeats([0.13,1]),s=>s===1?'hit':'tap'),flash=step<1&&!reduced;
 return <Page tint={flash?bone:night}><View style={{...middle,gap:14}}><Cut text={a} width={width*0.68} height={74} tint={blaze} glow={flash?undefined:'rgba(255,91,58,.7)'}/><Say size={28} tint={blaze} style={{opacity:step>1?1:0}}>{b||' '}</Say></View></Page>;
}
/** The word twice, and something watching from between. */
function Double({frame}:{frame:Frame}){
 const {width,height}=useWindowDimensions(),{top,bottom}=useSafeAreaInsets(),word=frame.words.trim()||'.',step=useSteps(useBeats([0.5,1,1.25]),s=>s===3?null:'hit'),h=(height-top-bottom-24)/2,watching=step>=2;
 const lid=useRef(new Animated.Value(0)).current,reduced=useReducedMotion();
 useEffect(()=>{if(step<3)return;const a=Animated.timing(lid,{toValue:1,duration:reduced?0:220,easing:spring,useNativeDriver:true});a.start();return()=>a.stop();},[step,lid,reduced]);
 const row=<Cut text={word} width={width-12} height={h} tint={watching?bone:step===1?night:blaze}/>;
 return <Page tint={step===1?blaze:night}><View style={{flex:1,paddingTop:top+4,paddingBottom:bottom+4,alignItems:'center',gap:16}}>{row}{step>0&&row}</View>
  {watching&&<View style={{...fill,...middle}}><Animated.View style={{transform:[{scaleY:lid.interpolate({inputRange:[0,1],outputRange:[0.05,1]})}]}}><LynxrGuy size={width*0.42} alive looks={sideways}/></Animated.View></View>}
 </Page>;
}
const sideways=[[-1,0],[1,0],[0,0]] as const;
/** Two words, one after the other, then the same again inside out. */
function Pair({frame}:{frame:Frame}){
 const {width,height}=useWindowDimensions(),{top,bottom}=useSafeAreaInsets(),[a='',b='']=linesOf(frame),step=useSteps(useBeats([0,0.25,0.5,0.75]),s=>s%2?'tap':'hit'),h=(height-top-bottom-60)/2,inside=step>2;
 return <Page tint={inside?blaze:night}><View style={{flex:1,paddingTop:top+14,alignItems:'center',gap:18}}><View style={{opacity:step%2?1:0.14}}><Cut text={a} width={width-44} height={h} tint={inside?night:blaze}/></View><View style={{opacity:step>0&&step%2===0?1:0}}><Cut text={b} width={width-44} height={h} tint={inside?night:blaze}/></View></View></Page>;
}
/** The takes add up faster than you can count them. */
function Count({frame}:{frame:Frame}){
 const {width,height}=useWindowDimensions(),lines=linesOf(frame),end=Number(lines.at(-1))||47,n=12,step=useSteps(useBeats(every(n,1/(n-1))),s=>s===n?'hit':'tick'),number=Math.max(1,Math.round(end*(step/n)**1.6));
 return <Page tint={night}><View style={{...middle,gap:16}}>{lines.length>1&&<Cut text={lines[0]!} width={width*0.5} height={70} tint={bone}/>}<Cut text={String(number)} width={width*(number>9?0.8:0.42)} height={height*0.42} tint={step===n?hot:bone}/></View></Page>;
}
const cracks=[[-8,1],[14,0.7],[33,0.9],[58,1.2],[81,0.6],[108,0.8],[127,1.1],[151,0.7],[172,0.9]] as const;
/** Words one at a time. The last one falls and the screen breaks where it lands. */
function Drop({frame}:{frame:Frame}){
 const {width,height}=useWindowDimensions(),lines=linesOf(frame),n=lines.length,hits=useBeats([...every(n,Math.min(0.5,2/Math.max(1,n-1))),3]),land=hits[n]!,step=useSteps([...hits,land+90],s=>s<=n?'tap':s===n+1?'hit':null),reduced=useReducedMotion();
 const fall=useRun(320,Math.max(0,land-320),Easing.in(Easing.cubic)),broken=step>n,down=height*0.3,word=lines[Math.min(n,Math.max(1,step))-1]??'';
 return <Page tint={step===n+1&&!reduced?bone:night}>
  <Animated.View style={{...middle,opacity:step>0?1:0,transform:reduced?[]:[{translateY:at(fall,0,down)}]}}><Say tint={broken?blaze:hot} style={broken&&!reduced?{transform:[{rotate:'-7deg'},{skewX:'12deg'}]}:undefined}>{word}</Say></Animated.View>
  {step>n+1&&!reduced&&<View style={{position:'absolute',left:width/2,top:height/2+down}}>{cracks.map(([turn,long])=><View key={turn} style={{position:'absolute',left:-width*long/2,width:width*long,height:1.4,backgroundColor:'rgba(255,253,251,.85)',transform:[{rotate:`${turn}deg`},{translateX:long>0.8?width*0.12:-width*0.08}]}}/>)}</View>}
 </Page>;
}
/** The guy switches on in the dark. */
function Logo(){
 const {width}=useWindowDimensions(),step=useSteps(useBeats([0.4,0.53,0.7,0.85,1]),s=>s===5?'reward':null),lit=[0,0.35,0,0.6,0.15,1][step]!;
 return <Page tint={night}><View style={middle}><View style={{opacity:lit,borderRadius:width,boxShadow:'0px 0px 70px rgba(255,253,251,.5)'}}><LynxrGuy size={width*0.36} mood={step<5?'sleep':'happy'}/></View></View></Page>;
}
/** The word on its own. Nothing else. */
function Seen({frame}:{frame:Frame}){
 const {width}=useWindowDimensions(),lines=linesOf(frame),word=lines.at(-1)??'',lead=lines.slice(0,-1).join(' '),step=useSteps(useBeats(lead?[0,1]:[0]),s=>s===(lead?2:1)?'reward':'tap'),shown=step>=(lead?2:1);
 return <Page tint={night}><View style={middle}>{shown?<Cut text={word} width={width-36} height={190} tint={bone}/>:<Say>{lead}</Say>}</View></Page>;
}
/** The promise, built one line at a time to fill whatever height it is given. */
export function Stack({frame,width,height}:{frame:Frame;width:number;height:number}){
 const lines=linesOf(frame),n=lines.length,reduced=useReducedMotion(),step=useSteps(useBeats(every(n,n>2?0.5:1)),()=>'tap'),gap=10,weights=lines.map((_,i)=>n===3&&i===1?1.9:1),sum=weights.reduce((a,b)=>a+b,0);
 return <View style={{width,height,alignItems:'center',gap}}>{lines.map((l,i)=>(reduced||i===0||step>i)&&<Cut key={i} text={l} width={width*Math.min(1,0.44+0.09*l.length)} height={(height-gap*(n-1))*weights[i]!/sum} tint={desktop.text}/>)}</View>;
}
export function CutFrame({frame}:{frame:Frame}){
 switch(frame.kind){
  case 'note':return <Note frame={frame}/>;
  case 'giant':return <Giant frame={frame}/>;
  case 'swap':return <Swap frame={frame}/>;
  case 'build':return <Build by="word" frame={frame}/>;
  case 'lines':return <Build by="line" frame={frame}/>;
  case 'wall':return <Wall frame={frame}/>;
  case 'fonts':return <Fonts frame={frame}/>;
  case 'stamp':return <Stamp frame={frame}/>;
  case 'double':return <Double frame={frame}/>;
  case 'pair':return <Pair frame={frame}/>;
  case 'count':return <Count frame={frame}/>;
  case 'drop':return <Drop frame={frame}/>;
  case 'logo':return <Logo/>;
  case 'film':return <Film frame={frame}/>;
  case 'slam':return <Seen frame={frame}/>;
  default:return <Page tint={night}/>;
 }
}
