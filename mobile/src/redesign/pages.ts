import {Animated,Dimensions} from 'react-native';
import {useSyncExternalStore} from 'react';
import {freshPage,newBar} from './tuck';
import type {useRouter} from 'expo-router';
// Side by side in the order they have in the bar at the bottom. Lynxr follows the pager's position.
export const pages=['home','library','teleprompter','editor','profile'] as const;
export type Page=(typeof pages)[number];
/** How far across the pages the screen is, in points. */
export const across=new Animated.Value(pages.indexOf('home')*Dimensions.get('window').width);
/** The bar has already been felt under the finger, so the page landing stays quiet. */
export const felt={current:false};
let page:Page='home',show:string|undefined,mover:((to:Page,animated:boolean)=>void)|null=null;
const listeners=new Set<()=>void>(),tell=()=>listeners.forEach(f=>f()),subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
export const usePage=()=>useSyncExternalStore(subscribe,()=>page);
/** The part of library that was asked for, until library has read it. */
export const useAsked=()=>useSyncExternalStore(subscribe,()=>show);
export function answered(){if(show){show=undefined;tell();}}
// The brand they pressed film inside of, for as long as they stay on the camera.
let brand:string|undefined;
export const filmingFor=()=>brand;
export function filmFor(id:string|undefined){brand=id;cameFrom('teleprompter','library');slideTo('teleprompter');}
// The camera has a way back only when a page sent them there: lynxr pulled on home, or film pressed in library. By the bar or a swipe it is just another tab. The editor always has one.
let back:{on:Page;to:Page}|undefined;
export function cameFrom(to:Page,from:Page){back={on:to,to:from};tell();}
export const useWayBack=(on:Page)=>useSyncExternalStore(subscribe,()=>back?.on===on?back.to:null);
/** The page they were on when they came to the editor, however they came. */
let before:Page='home';
export const beforeEditor=()=>before;
const leaving=(next:Page)=>{if(next==='editor'&&page!=='editor')before=page;};
export function setPage(next:Page){
 if(next!=='teleprompter')brand=undefined;
 if(next===page)return;
 // Theirs stays while it slides out of sight, and is gone by the next time.
 const old=back;if(old&&old.on!==next)setTimeout(()=>{if(back===old&&page!==old.on){back=undefined;tell();}},450);
 leaving(next);page=next;freshPage();tell();
}
export function onMove(f:typeof mover){mover=f;return()=>{if(mover===f)mover=null;};}
/** The pages were just made. They start in place without a scroll, so nothing else says where they are, and `across` would still be wherever the last person signed out. */
export function startPages(width:number){across.stopAnimation();across.setValue(pages.indexOf(page)*width);newBar();}
/** Asks library for something while they are already on it. */
export function ask(part:string){show=part;tell();}
export function slideTo(to:Page,part?:string){if(part){show=part;tell();}if(mover)mover(to,true);else setPage(to);}
/** Already there, with nothing seen of the way. */
export function jumpTo(to:Page){if(mover)mover(to,false);else setPage(to);}
/** From anywhere else in the app: go back to the pages, already on the right one. */
export function openPage(router:ReturnType<typeof useRouter>,to:Page,part?:string){
 show=part;brand=back=undefined;leaving(to);page=to;freshPage();tell();mover?.(to,false);
 router.dismissTo('/');
}
