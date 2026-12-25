import {useEffect,useMemo,useRef,useState,type ComponentRef,type ReactNode} from 'react';
import {Animated,Easing,Image,Pressable,View,useWindowDimensions} from 'react-native';
import {useRouter} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {haptic,thud} from '../haptics';
import {settle,useReducedMotion} from '../motion';
import {desktop} from '../theme';
import {corner} from './Arrive';
import {goTo,useCreative,type Way} from './creative';
// Everything here is drawn by us, letters included, on a grid of square pixels. Nothing comes from a game.
type Size={width:number;height:number};
type Look={/** One pixel of it, in points. */px:number;sheet:Size;ground:number;cracks:number[];/** What it falls apart into: along the top, and the rest. */shades:{top:readonly string[];rest:readonly string[]}};
const dirt={top:[desktop.gum,'#f774b0','#ff9ac6'],rest:['#1b1a18','#2d2b28','#1b1a18',desktop.gum]};
const big:Look={px:6,shades:dirt,sheet:{width:480,height:150},ground:require('../../assets/block/ground.png'),
 cracks:[require('../../assets/block/split1.png'),require('../../assets/block/split2.png'),require('../../assets/block/split3.png'),require('../../assets/block/split4.png')]};
const ice:Look={...big,ground:require('../../assets/block/ground-ice.png'),shades:{top:['#a5d2ff','#5fa8ee'],rest:['#246bb0','#2d76bd','#1f62a3','#5fa8ee']}};
const gold:Look={...big,ground:require('../../assets/block/ground-gold.png'),shades:{top:['#f4d23c','#a06f10'],rest:['#96660a','#a06f10','#6b4703','#f4d23c']}};
const every=150,last=4,flight=640,/** All in bits, for every block, before its page slides over it. */seen=340;
type Piece={x:number;y:number;size:number;tint:string;across:number[];down:number[];scale:number[]};
const steps=Array.from({length:13},(_,i)=>i/12);
/** The bits it breaks into: each keeps the colour of where it was, jumps outwards, and is drawn into him. `to` is where he is, measured from the block. */
function pieces({width,height}:Size,{px,shades}:Look,to:{x:number;y:number}):Piece[]{
 const count=Math.round(18+width*height/4000);
 return Array.from({length:count},(_,i)=>{
  const size=px*(1+Math.floor(Math.random()*3)),x=Math.round((i+Math.random())/count*(width-size)/px)*px,high=i%3===0,y=high?0:Math.round((0.2+Math.random()*0.8)*(height-size)/px)*px,pick=high?shades.top:shades.rest;
  const ox=(x+size/2-width/2)*0.35+(Math.random()-0.5)*60,oy=-(30+Math.random()*70),dx=to.x-x-size/2,dy=to.y-y-size/2,wait=Math.random()*0.28;
  // Out first, then in, faster and faster, so it looks pulled.
  const at=(t:number)=>{const s=Math.max(0,(t-wait)/(1-wait)),pull=s**2.2,out=Math.sin(Math.min(1,s*1.25)*Math.PI/2)*(1-pull);return {x:ox*out+dx*pull,y:oy*out+dy*pull,scale:1-0.55*pull};},path=steps.map(at);
  return {x,y,size,tint:pick[Math.floor(Math.random()*pick.length)]!,across:path.map(p=>p.x),down:path.map(p=>p.y),scale:path.map(p=>p.scale)};
 });
}
/** Held, it cracks and the pink inside shows through; let go, or held long enough, it breaks. Its page opens over the bits. */
function Breakable({look,height,shift=0,label,hint,to,children}:{look:Look;height:number;/** Which part of the ground shows, so two side by side are not twins. */shift?:number;label:string;hint:string;to:Way;children:(width:number)=>ReactNode}){
 const router=useRouter(),reduced=useReducedMotion(),open=useCreative(),screen=useWindowDimensions(),him=corner(useSafeAreaInsets().bottom),box=useRef<ComponentRef<typeof View>>(null);
 const [width,setWidth]=useState(0),[stage,setStage]=useState(0),[broken,setBroken]=useState(false),[bits,setBits]=useState<Piece[]>([]);
 const fly=useRef(new Animated.Value(0)).current,back=useRef(new Animated.Value(1)).current,timers=useRef<ReturnType<typeof setTimeout>[]>([]).current,gone=useRef(false),opened=useRef(false);
 const later=(f:()=>void,ms:number)=>{timers.push(setTimeout(f,ms));},clear=()=>{timers.splice(0).forEach(clearTimeout);};
 useEffect(()=>clear,[]);
 function mend(){
  clear();opened.current=false;setStage(0);setBroken(false);setBits([]);gone.current=false;
  if(reduced)back.setValue(1);else{back.setValue(0);Animated.timing(back,{toValue:1,duration:260,easing:settle,useNativeDriver:true,isInteraction:false}).start();}
 }
 function smash(){
  if(gone.current||open)return;gone.current=true;clear();
  // Never left broken if it could not open.
  later(()=>{if(!opened.current)mend();},2000);
  // Whole again behind the page, so it is there when they come back.
  const leave=(wait:number)=>later(()=>{goTo(router,to);opened.current=true;later(mend,900);},wait);
  if(reduced){haptic('hit');leave(0);return;}
  setStage(last);
  later(()=>box.current?.measureInWindow((x,y)=>{
   thud(0.9,'stop');setBits(pieces({width,height},look,{x:screen.width-him.right-x,y:screen.height-him.bottom-y}));setBroken(true);fly.setValue(0);
   Animated.timing(fly,{toValue:1,duration:flight,easing:Easing.linear,useNativeDriver:true,isInteraction:false}).start();leave(seen);
  }),30);
 }
 function hold(){
  if(gone.current||reduced||open)return;clear();setStage(1);haptic('tick');
  for(let n=2;n<=last;n++)later(()=>{setStage(n);haptic(n<last?'tick':'tap');},every*(n-1));
  later(smash,every*(last+1));
 }
 // Let go just before the tap itself lands, so it waits a moment before it heals.
 function release(){if(gone.current||reduced)return;clear();later(()=>setStage(0),90);}
 const {sheet}=look,middle={position:'absolute',left:Math.round((width-sheet.width)/2),top:0,...sheet} as const;
 const face=<><Image source={look.ground} fadeDuration={0} style={{...middle,left:middle.left+shift}}/>{children(width)}{stage>0&&<Image source={look.cracks[stage-1]!} fadeDuration={0} style={middle}/>}</>;
 return <View ref={box} collapsable={false} onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={{flexGrow:1,flexBasis:0,minHeight:height,height,zIndex:broken?3:0}}>
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPressIn={hold} onPressOut={release} onPress={smash} style={({pressed})=>({flex:1,opacity:reduced&&pressed?0.7:1})}>
   {width>0&&<Animated.View pointerEvents="none" style={{flex:1,overflow:'hidden',opacity:broken?0:back.interpolate({inputRange:[0,0.3,1],outputRange:[0,1,1]}),transform:[{translateY:stage?2:0},{scale:back.interpolate({inputRange:[0,1],outputRange:[0.9,1]})}]}}>
    {face}
   </Animated.View>}
  </Pressable>
  {broken&&<View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,bottom:0}}>{bits.map((b,i)=><Animated.View key={i} style={{position:'absolute',left:b.x,top:b.y,width:b.size,height:b.size,backgroundColor:b.tint,transform:[{translateX:fly.interpolate({inputRange:steps,outputRange:b.across})},{translateY:fly.interpolate({inputRange:steps,outputRange:b.down})},{scale:fly.interpolate({inputRange:steps,outputRange:b.scale})}]}}/>)}</View>}
 </View>;
}
const picture=(source:number,size:Size,left:number,top:number)=><Image source={source} fadeDuration={0} style={{position:'absolute',left:Math.round(left),top:Math.round(top),...size}}/>;
const blocks=[
 {label:'Script',hint:'Paste a video link, or a script you already have',to:'/script',look:big,shift:0,icon:require('../../assets/block/script.png'),word:require('../../assets/block/words-script.png'),wide:217/3},
 {label:'Record',hint:'Film with the teleprompter, or without a script',to:'/record',look:ice,shift:-66,icon:require('../../assets/block/record.png'),word:require('../../assets/block/words-record.png'),wide:84},
 {label:'Editor',hint:'Edit a video you filmed',to:'/editor',look:gold,shift:96,icon:require('../../assets/block/editor.png'),word:require('../../assets/block/words-editor.png'),wide:217/3},
] as const;
/** 'row' is three the same, side by side. 'stack' is the first across the top with the other two under it. */
const layout='row' as 'row'|'stack';
/** What people come here to do, on home: each block breaks straight into its own page. */
export function StartBlocks(){
 const [script,record,editor]=blocks.map(b=><Breakable key={b.to} look={b.look} height={102} shift={b.shift} label={b.label} hint={b.hint} to={b.to}>{width=><>{picture(b.icon,{width:40,height:40},(width-40)/2,26)}{picture(b.word,{width:b.wide,height:21},(width-b.wide)/2,73)}</>}</Breakable>);
 if(layout==='row')return <View style={{flexDirection:'row',gap:10}}>{script}{record}{editor}</View>;
 return <View style={{gap:12}}><View style={{flexDirection:'row'}}>{script}</View><View style={{flexDirection:'row',gap:12}}>{record}{editor}</View></View>;
}
