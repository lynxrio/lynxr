import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect,useSyncExternalStore} from 'react';
import {readPicks,type Choice} from './folder-choice';
// Which three folders are on home, kept on this iPhone for each account. `seen`: they have held one, so they know how. Until they pick something else the three stay the usual ones.
type Saved={picks:Choice[]|null;seen:boolean};
const place=(owner:string)=>`lynxr.home-folders.${owner}`,held=(owner:string)=>`lynxr.home-folders.${owner}.held`,kept=new Map<string,Saved>(),listeners=new Set<()=>void>(),tell=()=>listeners.forEach(f=>f());
const subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
export function usePicks(owner:string):Saved|undefined{
 useEffect(()=>{if(kept.has(owner))return;const read=(picks:Choice[]|null,seen:boolean)=>{if(!kept.has(owner)){kept.set(owner,{picks,seen});tell();}};void Promise.all([AsyncStorage.getItem(place(owner)),AsyncStorage.getItem(held(owner))]).then(([raw,s])=>read(readPicks(raw),raw!==null||s!==null)).catch(()=>read(null,true));},[owner]);
 return useSyncExternalStore(subscribe,()=>kept.get(owner));
}
let line:Promise<unknown>=Promise.resolve();
/** Shown at once and then kept. If it can't be kept it is still what they see until the app is closed. */
export function setPicks(owner:string,next:Choice[]){kept.set(owner,{picks:next,seen:true});tell();line=line.then(()=>AsyncStorage.setItem(place(owner),JSON.stringify(next))).catch(()=>{});}
export function setHeld(owner:string){const was=kept.get(owner);if(was?.seen)return;kept.set(owner,{picks:was?.picks??null,seen:true});tell();void AsyncStorage.setItem(held(owner),'1').catch(()=>{});}
