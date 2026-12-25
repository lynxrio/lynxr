import {useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {AccessibilityInfo,Animated,Easing,useWindowDimensions,View,type StyleProp,type ViewStyle} from 'react-native';
import {spring,useReducedMotion} from '../motion';
// Opening the app: the whole screen is him, so it is white with his eyes in the middle. When the page is ready his eyes go down to where he sits, his
// outline closes in around them, and everything else comes out of him, nearest first. Once per launch.
/** The corner everything lives in: how big the blob is, and where its middle and the guy's are, measured from the corner. His own shape at his own size, peeking in: a little of him is off the side and off the bottom. */
export const corner=(inset:number)=>({blob:142,guy:80,right:46,bottom:inset?44:42});
/** The bar at the bottom: how tall it is, and what is left under it. */
export const bar=(inset:number)=>({tall:64,floor:inset?24:14});
/** Home has him low, by the thumb: how far down his middle is, and how big he is there. */
export const middle=(height:number)=>height<700?{y:Math.round(height*0.71),ball:86}:{y:Math.round(height*0.744),ball:104};
/** The five places in the bar: how wide it is, its rounded end, and how much of it each one gets. */
export const slots=(width:number)=>{const wide=Math.min(420,width-44),edge=8;return {wide,edge,each:(wide-edge*2)/5};};
/** On the other pages he is the home icon, all of him inside the bar: where his middle is, from the bottom right, and how big he is. */
export const seated=(width:number,inset:number)=>{const {tall,floor}=bar(inset),{wide,edge,each}=slots(width);return {right:width-((width-wide)/2+edge+each/2),bottom:floor+tall/2,ball:35};};
/** While the app opens his eyes are in the middle of the screen, this much bigger than in the corner. `far` and `up` are how to get there from the corner. */
export const wide=1.6;
export const centre=(width:number,height:number,inset:number)=>{const {right,bottom}=corner(inset);return {far:right-width/2,up:bottom-height/2};};
/** While there is a card to look at, he watches it from the right. */
export const perch=(inset:number)=>{const {tall,floor}=bar(inset);return {right:78,bottom:floor+tall+20};};
const hidden=0.001,eyesAt=120,wakes=1000,after=520,spread=260,travel=640,out=Easing.bezier(0.2,0.85,0.25,1);
// Shared by the loading screen and the bottom bar, so one takes over from the other without anything moving.
export const faceIn=new Animated.Value(hidden),lift=new Animated.Value(0);
let done=false,ready=false,born=0;
const waiting=new Set<()=>void>();
/** The page has what it needs, so its pieces can start coming out. */
export function arrive(){
 if(ready||asked)return;asked=true;
 // Mid-meme: he turns back into himself first, then the page comes out of him.
 if(mood||!onScreen)open();else setTimeout(open,2200);
}
/** 0 while the whole screen is him, 1 once he is down on home. */
export const came=new Animated.Value(0);
/** His outline: far off the edges of the screen, then closing in around his eyes. White on white, so there is nothing of it to see until it moves. */
export const closing={opacity:came.interpolate({inputRange:[0,0.3],outputRange:[0,1],extrapolate:'clamp'}),scale:came.interpolate({inputRange:[0,1],outputRange:[9,1],extrapolate:'clamp'})};
let leaves=0;
function open(){if(ready)return;ready=true;leaves=Math.max((born||Date.now())+wakes,Date.now()+120);
 void still().then(reduced=>{if(reduced)came.setValue(1);else Animated.timing(came,{toValue:1,duration:760,delay:Math.max(0,leaves-Date.now()),easing:Easing.bezier(0.45,0,0.2,1),useNativeDriver:true,isInteraction:false}).start();});
waiting.forEach(f=>f());waiting.clear();setTimeout(()=>{done=true;arrived.forEach(f=>f());arrived.clear();},leaves-Date.now()+after+spread+travel);}
const arrived=new Set<()=>void>();
/** What he turns into while there is no page yet: `wait` when it is taking a while, `offline` when it can't be reached. */
export type Mood='wait'|'offline';
let mood:Mood|null=null,onScreen=false,asked=false;
const moods=new Set<()=>void>();
export function setMood(next:Mood|null){if(next!==mood){mood=next;moods.forEach(f=>f());}}
export const useMood=()=>useSyncExternalStore(f=>{moods.add(f);return()=>{moods.delete(f);};},()=>mood);
/** Whoever is drawing the meme says when it is up and when he is himself again. */
export function moodShown(on:boolean){onScreen=on;if(!on&&asked)open();}
export function whenArrived(f:()=>void){if(done){f();return;}arrived.add(f);return()=>{arrived.delete(f);};}
const still=()=>AccessibilityInfo.isReduceMotionEnabled().catch(()=>true);
function growBlob(){
 if(born)return;born=Date.now();
 void still().then(reduced=>{
  if(reduced){faceIn.setValue(1);return;}
  Animated.timing(faceIn,{toValue:1,duration:420,delay:eyesAt,easing:spring,useNativeDriver:true,isInteraction:false}).start();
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
 useEffect(()=>{if(!shown)return;taken=true;growBlob();let t:ReturnType<typeof setTimeout>;const swap=()=>{if(turn==='over'||!onScreen)say('over');else t=setTimeout(swap,100);};swap();return()=>clearTimeout(t);},[shown]);
}
export function useOpening(){
 useFloat();
 useEffect(()=>{growBlob();},[]);
 useEffect(()=>()=>{if(!taken){born=0;faceIn.setValue(hidden);}},[]);
}
export const useTurn=()=>useSyncExternalStore(f=>{hearers.add(f);return()=>{hearers.delete(f);};},()=>turn);
/** Sign-up has no corner blob, so the loading screen leaves whatever it was in the middle of. Home may have claimed the corner before handing over to it. */
export function leaveCorner(){if(turn!=='loading')return;setMood(null);say('leaving');}
export const endOpening=()=>say('over');
/** One piece of the page. `first` does not wait for the page to load. */
export function Emerge({first,style,children}:{first?:boolean;style?:StyleProp<ViewStyle>;children:ReactNode}){
 const {width,height}=useWindowDimensions(),box=useRef<import('react').ComponentRef<typeof View>>(null),t=useRef(new Animated.Value(done?1:0)).current,[from,setFrom]=useState({x:0,y:0}),began=useRef(done);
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
    const dx=width/2-(x+w/2),dy=middle(height).y-(y+h/2);
    setFrom({x:dx,y:dy});
    const wait=Math.max(0,leaves+after-Date.now())+(first?0:spread*Math.min(1,Math.hypot(dx,dy)/Math.hypot(width,height)));
    Animated.timing(t,{toValue:1,duration:travel,delay:wait,easing:out,useNativeDriver:true}).start();
   });
  });};
  if(first||ready)go();else waiting.add(go);
  return()=>{active=false;waiting.delete(go);};
 },[first,height,width,t]);
 return <Animated.View ref={box} collapsable={false} style={[style,{opacity:t.interpolate({inputRange:[0,0.25],outputRange:[0,1],extrapolate:'clamp'}),transform:[
  {translateX:t.interpolate({inputRange:[0,1],outputRange:[from.x,0]})},{translateY:t.interpolate({inputRange:[0,1],outputRange:[from.y,0]})},
  {scale:from.x||from.y?t.interpolate({inputRange:[0,1],outputRange:[0.08,1]}):1}]}]}>{children}</Animated.View>;
}
