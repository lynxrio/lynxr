import {Animated,Keyboard} from 'react-native';
import {usePathname} from 'expo-router';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {bar} from './Arrive';
import {useFront} from './front';
const listeners=new Set<()=>void>(),tell=()=>listeners.forEach(f=>f()),subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
/** Filming and editing are pages. One video or script opens over them, and the bar stays there with it. */
export type Tool='teleprompter'|'editor';
export const toolOf=(path:string):Tool|null=>path==='/record'?'teleprompter':path.startsWith('/studio/')?'editor':null;
// A script that has not been filmed opens on the same page as the editor. While that page is about filming, the bar says so, and the plus films it.
let film:(()=>void)|null=null;
export function useFilming(on:boolean,start:()=>void){
 const now=useRef(start);now.current=start;
 useEffect(()=>{if(!on)return;const mine=()=>now.current();film=mine;tell();return()=>{if(film===mine){film=null;tell();}};},[on]);
}
export const filmThis=()=>film?.();
/** What is open over the pages, if anything. */
export function useTool():Tool|null{
 const path=usePathname(),filming=useSyncExternalStore(subscribe,()=>!!film),open=toolOf(path);
 return open==='editor'&&filming?'teleprompter':open;
}
/** 0 on the pages, 1 while something is open over them: lynxr is in the bar, and the bubble is on the one that is open. */
export const tool=new Animated.Value(0),pages_=tool.interpolate({inputRange:[0,1],outputRange:[1,0]});
/** What the bar takes up above the home indicator, with a little air over it. */
export const room=(inset:number)=>{const {tall,floor}=bar(inset);return tall+floor-inset+10;};
// Anything that needs the whole screen for a while asks the bar to go: a take, a render, the keyboard.
let asks=0;
export const useBarGone=()=>useSyncExternalStore(subscribe,()=>asks>0);
export function useNoBar(wanted:boolean){const on=useFront()&&wanted;useEffect(()=>{if(!on)return;asks++;tell();return()=>{asks--;tell();};},[on]);}
// A card on a page that a swipe should not carry off. The bar can stay.
let holds=0;
export const useHeld=()=>useSyncExternalStore(subscribe,()=>holds>0||asks>0);
export function useHold(on:boolean){useEffect(()=>{if(!on)return;holds++;tell();return()=>{holds--;tell();};},[on]);}
/** How much of the screen the keyboard takes, 0 when it is down. */
export function useKeyboard(){
 const [tall,setTall]=useState(0);
 useEffect(()=>{const a=Keyboard.addListener('keyboardWillShow',e=>setTall(e.endCoordinates.height)),b=Keyboard.addListener('keyboardWillHide',()=>setTall(0));return()=>{a.remove();b.remove();};},[]);
 return tall;
}
export const useKeyboardUp=()=>useKeyboard()>0;
// Leaving by the bar is the same as leaving by the back button, so whatever is open saves first and then lets them go.
type Gate=(go:()=>void)=>void;
let gate:Gate|null=null;
export function onLeave(f:Gate){gate=f;return()=>{if(gate===f)gate=null;};}
export const leaveTool=(go:()=>void)=>gate?gate(go):go();
/** For something that is swiped sideways itself: the pages stay put from the moment a finger lands on it, before either can start to move. */
export function useOwnSwipe(){
 const on=useRef(false),set=useRef((now:boolean)=>{if(on.current===now)return;on.current=now;holds+=now?1:-1;tell();}).current;
 useEffect(()=>()=>set(false),[set]);
 return {onTouchStart:()=>set(true),onTouchEnd:(e:{nativeEvent:{touches:readonly unknown[]}})=>{if(!e.nativeEvent.touches.length)set(false);},onTouchCancel:()=>set(false)};
}
