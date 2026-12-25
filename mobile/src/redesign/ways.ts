import {Animated} from 'react-native';
/** The three things to do on home, and which way each one is from lynxr. */
export type Aim='script'|'record'|'editor';
export const ways={
 script:{to:'/script',x:-1,y:0,colour:'#f0569b',hint:'Paste a video link, or a script you already have'},
 record:{to:'/record',x:0,y:-1,colour:'#ff5b3a',hint:'Film with the teleprompter, or without a script'},
 editor:{to:'/editor',x:1,y:0,colour:'#8fc6f5',hint:'Edit a video you filmed'},
} as const;
/** Where he has been pulled to, from the middle. */
export const pulled=new Animated.ValueXY({x:0,y:0});
/** How much of the page the colour has: 0 none, 1 as far as pulling goes, 2 all of it. */
export const flood=new Animated.Value(0);
/** Pulled this far, letting go takes them there. */
export const enough=72;
/** Which one he is being pulled to. Pulled down, or hardly at all, it is none of them. */
export function aimOf(x:number,y:number):Aim|null{
 if(Math.hypot(x,y)<10)return null;
 if(Math.abs(x)>Math.abs(y))return x<0?'script':'editor';
 return y<0?'record':null;
}
/** Let go: far enough, or a quick flick the same way. */
export function lands(aim:Aim|null,x:number,y:number,vx:number,vy:number){
 if(!aim)return false;
 const way=ways[aim],far=x*way.x+y*way.y,fast=vx*way.x+vy*way.y;
 return far>=enough&&fast>-0.3||far>=20&&fast>0.5;
}
// The words are on the page and he is above it, so a tapped word asks him to go.
let sender:((aim:Aim)=>void)|null=null;
export const send=(aim:Aim)=>sender?.(aim);
export function onSend(f:(aim:Aim)=>void){sender=f;return()=>{if(sender===f)sender=null;};}
