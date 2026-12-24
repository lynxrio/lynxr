import {Animated,Dimensions} from 'react-native';
import {useSyncExternalStore} from 'react';
import {freshPage} from './tuck';
import type {useRouter} from 'expo-router';
// Profile, library and home sit side by side, in the order of the bottom bar. The pager moves them and the bar follows its position.
export const pages=['profile','library','home'] as const;
export type Page=(typeof pages)[number];
/** How far across the three pages the screen is, in points. */
export const across=new Animated.Value(pages.indexOf('home')*Dimensions.get('window').width);
/** The bar has already been felt under the finger, so the page landing stays quiet. */
export const felt={current:false};
let page:Page='home',show:string|undefined,mover:((to:Page,animated:boolean)=>void)|null=null;
const listeners=new Set<()=>void>(),tell=()=>listeners.forEach(f=>f()),subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
export const usePage=()=>useSyncExternalStore(subscribe,()=>page);
/** The part of library that was asked for, until library has read it. */
export const useAsked=()=>useSyncExternalStore(subscribe,()=>show);
export function answered(){if(show){show=undefined;tell();}}
export function setPage(next:Page){if(next!==page){page=next;freshPage();tell();}}
export function onMove(f:typeof mover){mover=f;return()=>{if(mover===f)mover=null;};}
export function slideTo(to:Page){if(mover)mover(to,true);else setPage(to);}
/** From anywhere else in the app: go back to the three pages, already on the right one. */
export function openPage(router:ReturnType<typeof useRouter>,to:Page,part?:string){
 show=part;page=to;freshPage();tell();mover?.(to,false);
 router.dismissTo('/');
}
