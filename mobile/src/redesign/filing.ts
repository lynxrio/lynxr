import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect,useSyncExternalStore} from 'react';
import {none,readFiling,type Filing} from './brand-of';
// Kept on this iPhone, next to the videos it is about.
const place=(owner:string)=>`lynxr.brand-of.${owner}`,kept=new Map<string,Filing>(),empty:Filing={},listeners=new Set<()=>void>();
const subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
let line:Promise<unknown>=Promise.resolve();
async function load(owner:string){const have=kept.get(owner);if(have)return have;const read=readFiling(await AsyncStorage.getItem(place(owner)));const now=kept.get(owner)??read;kept.set(owner,now);listeners.forEach(f=>f());return now;}
/** Which brand each script and video was put with. Null until it has been read. */
export function useFiling(owner:string):Filing|null{
 useEffect(()=>{void load(owner).catch(()=>{if(!kept.has(owner)){kept.set(owner,empty);listeners.forEach(f=>f());}});},[owner]);
 return useSyncExternalStore(subscribe,()=>kept.get(owner)??null);
}
/** Puts a script or a video with a brand. One at a time, so two in a row never lose one. */
export function putWith(owner:string,id:string,brand:string){
 const run=line.then(async()=>{const next={...await load(owner),[id]:brand===none?'':brand};await AsyncStorage.setItem(place(owner),JSON.stringify(next));kept.set(owner,next);listeners.forEach(f=>f());});
 line=run.catch(()=>{});return run;
}
