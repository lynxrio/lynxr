import {useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {AccessibilityInfo,Animated,Easing,useWindowDimensions,View,type StyleProp,type ViewStyle} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {spring,useReducedMotion} from '../motion';
// Opening the app: the blob is the loading screen. When the page is ready everything else comes out of it, nearest first. Once per launch.
/** The corner everything lives in: the blob on the very corner, and where the guy stands, measured from it. */
export const corner=(inset:number)=>({blob:330,guy:80,right:56,bottom:inset?62:50});
const hidden=0.001,pourMs=1150,eyesAt=560,after=620,spread=560,travel=640,out=Easing.bezier(0.2,0.85,0.25,1);
// Shared by the loading screen and the bottom bar, so one takes over from the other without anything moving.
export const blobIn=new Animated.Value(0),faceIn=new Animated.Value(hidden),lift=new Animated.Value(0);
let done=false,ready=false,born=0;
const waiting=new Set<()=>void>();
/** The page has what it needs, so its pieces can start coming out. */
export function arrive(){
 if(ready||asked)return;asked=true;
 if(mood==='wait')setMood(null);
 // Mid-meme: he turns back into himself first, then the page comes out of him.
 if(mood||!onScreen)open();else setTimeout(open,2200);
}
function open(){if(ready)return;ready=true;waiting.forEach(f=>f());waiting.clear();setTimeout(()=>{done=true;arrived.forEach(f=>f());arrived.clear();},after+spread+travel);}
const arrived=new Set<()=>void>();
/** What he turns into while there is no page yet: `wait` when it is taking a while, `offline` when it can't be reached. */
export type Mood='wait'|'offline';
const patience=1800;
let mood:Mood|null=null,onScreen=false,asked=false;
const moods=new Set<()=>void>();
export function setMood(next:Mood|null){if(next!==mood){mood=next;moods.forEach(f=>f());}}
export const useMood=()=>useSyncExternalStore(f=>{moods.add(f);return()=>{moods.delete(f);};},()=>mood);
/** Whoever is drawing the meme says when it is up and when he is himself again. */
export function moodShown(on:boolean){onScreen=on;if(!on&&asked)open();}
/** A quick start never shows it. */
function losePatience(){if(ready||asked)return;const t=setTimeout(()=>{if(!ready&&!asked&&!mood)setMood('wait');},Math.max(0,(born||Date.now())+patience-Date.now()));return()=>clearTimeout(t);}
export function whenArrived(f:()=>void){if(done){f();return;}arrived.add(f);return()=>{arrived.delete(f);};}
const still=()=>AccessibilityInfo.isReduceMotionEnabled().catch(()=>true);
function growBlob(){
 if(born)return;born=Date.now();
 void still().then(reduced=>{
  if(reduced){blobIn.setValue(1);faceIn.setValue(1);return;}
  // He pours in from the corner, and his eyes open once there is enough of him to hold them. The blob does its own easing (Blob.tsx, `pour`).
  Animated.timing(faceIn,{toValue:1,duration:420,delay:eyesAt,easing:spring,useNativeDriver:true,isInteraction:false}).start();
  Animated.timing(blobIn,{toValue:1,duration:pourMs,easing:Easing.linear,useNativeDriver:true,isInteraction:false}).start();
 });
}
let floats=0,float:Animated.CompositeAnimation|null=null;
/** The guy's slow float, one for every copy of him in the corner. */
function useFloat(){
 const reduced=useReducedMotion();
 useEffect(()=>{
  if(reduced)return;
  if(!floats++){float=Animated.loop(Animated.sequence([1,0].map(toValue=>Animated.timing(lift,{toValue,duration:2500,easing:Easing.inOut(Easing.sin),useNativeDriver:true,isInteraction:false}))));float.start();}
  return()=>{if(!--floats){float?.stop();float=null;lift.setValue(0);}};
 },[reduced]);
}
// Who has the corner. The loading screen keeps it until the bar has drawn the same thing underneath, or bows out if another page opened.
type Turn='loading'|'leaving'|'over';
let turn:Turn='loading',loaders=0,taken=false;
const hearers=new Set<()=>void>(),say=(next:Turn)=>{turn=next;hearers.forEach(f=>f());};
export function useLoading(){
 useEffect(()=>{loaders++;return()=>{loaders--;setTimeout(()=>{if(!loaders&&!taken&&turn==='loading')say('leaving');},120);};},[]);
}
/** For the bar: grow the blob if nothing has yet, and take over from the loading screen. */
export function useCorner(shown:boolean){
 useFloat();
 // The loading screen finishes any meme it is in the middle of before the bar takes over.
 useEffect(()=>{if(!shown)return;taken=true;growBlob();const t=setInterval(()=>{if(turn==='over'||!onScreen){clearInterval(t);say('over');}},250),calm=losePatience();return()=>{clearInterval(t);calm?.();};},[shown]);
}
export function useOpening(){
 useFloat();
 useEffect(()=>{growBlob();return losePatience();},[]);
 useEffect(()=>()=>{if(!taken){born=0;blobIn.setValue(0);faceIn.setValue(hidden);}},[]);
}
export const useTurn=()=>useSyncExternalStore(f=>{hearers.add(f);return()=>{hearers.delete(f);};},()=>turn);
/** Sign-up has no corner blob, so the loading screen leaves whatever it was in the middle of. Home may have claimed the corner before handing over to it. */
export function leaveCorner(){if(turn!=='loading')return;setMood(null);say('leaving');}
export const endOpening=()=>say('over');
/** One piece of the page. `first` does not wait for the page to load. */
export function Emerge({first,style,children}:{first?:boolean;style?:StyleProp<ViewStyle>;children:ReactNode}){
 const {width,height}=useWindowDimensions(),guy=corner(useSafeAreaInsets().bottom),box=useRef<import('react').ComponentRef<typeof View>>(null),t=useRef(new Animated.Value(done?1:0)).current,[from,setFrom]=useState({x:0,y:0}),began=useRef(done);
 useEffect(()=>{
  if(began.current)return;
  let active=true;
  const go=()=>{void still().then(reduced=>{
   if(!active)return;
   if(reduced||!box.current){t.setValue(1);return;}
   // Measured where it belongs, before it is moved.
   box.current.measureInWindow((left,y,w,h)=>{
    if(!active)return;began.current=true;
    // Home is one of three pages side by side, so its left can be counted from the first of them.
    const x=((left%width)+width)%width;
    const dx=width-guy.right-(x+w/2),dy=height-guy.bottom-(y+h/2);
    setFrom({x:dx,y:dy});
    const wait=Math.max(0,(born||Date.now())+after-Date.now())+(first?0:spread*Math.min(1,Math.hypot(dx,dy)/Math.hypot(width,height)));
    Animated.timing(t,{toValue:1,duration:travel,delay:wait,easing:out,useNativeDriver:true}).start();
   });
  });};
  if(first||ready)go();else waiting.add(go);
  return()=>{active=false;waiting.delete(go);};
 },[first,height,width,guy.right,guy.bottom,t]);
 return <Animated.View ref={box} collapsable={false} style={[style,{opacity:t.interpolate({inputRange:[0,0.25],outputRange:[0,1],extrapolate:'clamp'}),transform:[
  {translateX:t.interpolate({inputRange:[0,1],outputRange:[from.x,0]})},{translateY:t.interpolate({inputRange:[0,1],outputRange:[from.y,0]})},
  {scale:from.x||from.y?t.interpolate({inputRange:[0,1],outputRange:[0.08,1]}):1}]}]}>{children}</Animated.View>;
}
