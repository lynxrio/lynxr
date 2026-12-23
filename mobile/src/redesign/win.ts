import {useSyncExternalStore} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {Win} from '../home-model';
/** A win home has found, waiting for him to react to it. Once per video, and one each time the app is opened. */
let win:(Win&{owner:string})|null=null;const looked=new Set<string>(),hearers=new Set<()=>void>();
const set=(next:typeof win)=>{win=next;hearers.forEach(f=>f());},place=(owner:string)=>`lynxr.wins.seen.${owner}`;
const seen=async(owner:string)=>{try{const v=JSON.parse(await AsyncStorage.getItem(place(owner))??'[]') as unknown;return Array.isArray(v)?v.filter((k):k is string=>typeof k==='string'):[];}catch{return [];}};
export async function offerWin(owner:string,wins:Win[]){
 if(looked.has(owner)||!wins.length)return;looked.add(owner);
 const old=await seen(owner),next=wins.find(w=>!old.includes(w.video.key));if(next)set({...next,owner});
}
/** It is on screen, so it won't be shown again. */
export async function winShown(){if(!win)return;const {owner,video}=win,old=await seen(owner);await AsyncStorage.setItem(place(owner),JSON.stringify([video.key,...old.filter(k=>k!==video.key)].slice(0,200))).catch(()=>{});}
export const endWin=()=>set(null);
export const useWin=(owner:string)=>{const w=useSyncExternalStore(f=>{hearers.add(f);return()=>{hearers.delete(f);};},()=>win);return w?.owner===owner?w:null;};
/** What he says about it. The number comes first, so it is always clear what he means. */
const plain=(n:number)=>{const step=n<100?1:10**(Math.floor(Math.log10(n))-1);return Math.floor(n/step)*step;};
export const winLine=(times:number)=>`${plain(times).toLocaleString()}x your usual. ${times>=50?'who ARE you':times>=10?'ok main character':'do that again'}`;
