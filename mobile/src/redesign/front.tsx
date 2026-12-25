import {createContext,useContext,useEffect,useRef,useState,type EffectCallback} from 'react';
import {Stack,useIsFocused} from 'expo-router';
import {useClock} from '../clock';
// The pages sit side by side and stay alive while another one is in front. Each is told whether it is the one they are on. Anything opened over the pages always is.
const Here=createContext<boolean|null>(null);
export const InPage=Here.Provider;
export function useFront(){const here=useContext(Here),focused=useIsFocused();return here!==false&&focused;}
/** Like useFocusEffect, for something that may be on a page: once to get it ready, then again each time they come back to it. */
export function useShown(run:EffectCallback){
 const front=useFront(),was=useRef(front),[turn,setTurn]=useState(0);
 useEffect(()=>{if(front&&!was.current)setTurn(n=>n+1);was.current=front;},[front]);
 useEffect(run,[run,turn]);
}
const settles=260,lingers=360;
/** Come to rest here, not just passing. It lasts until the page has slid all the way out, unless something opens on top. */
export function useLanded(){
 const paged=useContext(Here)!==null,front=useFront(),focused=useIsFocused(),[landed,setLanded]=useState(!paged);
 useEffect(()=>{if(!paged)return;if(!focused){setLanded(false);return;}const t=setTimeout(()=>setLanded(front),front?settles:lingers);return()=>clearTimeout(t);},[paged,front,focused]);
 return paged?landed&&focused:true;
}
/** The clock at the top: light over the camera, dark everywhere else. Only the page in front has a say. */
export function Clock({light=false,still=false}:{light?:boolean;/** No swiping back out of it. */still?:boolean}){
 const paged=useContext(Here)!==null,front=useFront(),clock=useClock();
 if(paged&&!front)return null;
 return <Stack.Screen options={{statusBarStyle:light?'light':clock,orientation:'portrait',...(still&&!paged?{gestureEnabled:false}:{})}}/>;
}
