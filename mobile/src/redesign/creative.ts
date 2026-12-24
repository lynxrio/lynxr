import {useSyncExternalStore} from 'react';
import type {useRouter} from 'expo-router';
/** The pages where things get made. */
export type Way='/script'|'/record'|'/editor';
// Creative mode lives in the bar, above the pages. Anything on a page can open it, and can tell when it has closed again.
let opener:((back:boolean)=>void)|null=null,open=false;
const listeners=new Set<()=>void>(),subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
export function onCreative(f:(back:boolean)=>void){opener=f;return()=>{if(opener===f)opener=null;};}
export function openCreative(){opener?.(false);}
/** From a block on home, straight to its page. */
export function goTo(router:ReturnType<typeof useRouter>,to:Way,/** In place of the one that is open. */instead=false){through=false;if(instead)router.replace(to);else router.push(to);}
/** The page is simply there under the colour, and going back leads home. */
export function goUnder(router:ReturnType<typeof useRouter>,to:Way){through=false;router.push({pathname:to,params:{still:'1'}});}
/** From inside creative mode: the page is simply there underneath, for the layers to fade off. */
export function goThrough(router:ReturnType<typeof useRouter>,to:Way){through=true;router.push({pathname:to,params:{still:'1'}});}
export function setCreative(next:boolean){if(next!==open){open=next;listeners.forEach(f=>f());}}
export const useCreative=()=>useSyncExternalStore(subscribe,()=>open);
// Going back leads to where they came from: creative mode if they picked the page there, home if they tapped its block.
let through=false;
export function backFrom(router:ReturnType<typeof useRouter>){
 if(!through||!opener){through=false;router.dismissTo('/');return;}
 // The layers come up over the page first, so home never shows for a moment in between.
 through=false;opener(true);setTimeout(()=>router.dismissTo('/'),160);
}
const ways=['/script','/record','/editor'];
/** For the bar, once home is back: whether they swiped back to it from a page they opened in creative mode, which should be open again then. Asking uses it up. */
export function takeAgain(from:string){const was=through&&ways.includes(from);through=false;return was;}
