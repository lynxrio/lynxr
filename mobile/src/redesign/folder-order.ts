import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect,useSyncExternalStore} from 'react';
import {readOrders,type Kind,type Orders} from './folder-choice';
// The order the folders in library are in, kept on this iPhone for each account and each brand they moved some in.
const place=(owner:string)=>`lynxr.library-folders.${owner}`,kept=new Map<string,Orders>(),listeners=new Set<()=>void>(),tell=()=>listeners.forEach(f=>f());
const subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};};
export function useOrders(owner:string):Orders|undefined{
 useEffect(()=>{if(kept.has(owner))return;const read=(o:Orders)=>{if(!kept.has(owner)){kept.set(owner,o);tell();}};void AsyncStorage.getItem(place(owner)).then(raw=>read(readOrders(raw))).catch(()=>read({}));},[owner]);
 return useSyncExternalStore(subscribe,()=>kept.get(owner));
}
let line:Promise<unknown>=Promise.resolve();
/** Shown at once and then kept. If it can't be kept it is still what they see until the app is closed. */
export function setOrder(owner:string,brand:string,next:Kind[]){const all={...kept.get(owner),[brand]:next};kept.set(owner,all);tell();line=line.then(()=>AsyncStorage.setItem(place(owner),JSON.stringify(all))).catch(()=>{});}
