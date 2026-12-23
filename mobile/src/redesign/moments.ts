import {useSyncExternalStore} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {Moment} from '../home-model';
/** Something home has noticed, waiting for him to react to it. Each one happens once. */
let moment:(Moment&{owner:string})|null=null,busy=false;const looked=new Set<string>(),hearers=new Set<()=>void>();
const set=(next:typeof moment)=>{moment=next;hearers.forEach(f=>f());},place=(owner:string)=>`lynxr.moments.seen.${owner}`;
const seen=async(owner:string)=>{try{const v=JSON.parse(await AsyncStorage.getItem(place(owner))??'[]') as unknown;return Array.isArray(v)?v.filter((k):k is string=>typeof k==='string'):[];}catch{return [];}};
/** Best first. A video doing well is for opening the app, once; what the person just did is for right after they did it. */
export async function offerMoments(owner:string,all:Moment[]){
 if(moment||busy)return;busy=true;
 try{
  const old=await seen(owner),next=all.find(m=>!old.includes(m.key)&&(m.kind!=='win'||!looked.has(owner)));looked.add(owner);
  if(next&&!moment)set({...next,owner});
 }finally{busy=false;}
}
/** It is on screen, so it won't be shown again. */
export async function momentShown(){if(!moment)return;const {owner,key}=moment,old=await seen(owner);await AsyncStorage.setItem(place(owner),JSON.stringify([key,...old.filter(k=>k!==key)].slice(0,200))).catch(()=>{});}
export const endMoment=()=>set(null);
export const useMoment=(owner:string)=>{const m=useSyncExternalStore(f=>{hearers.add(f);return()=>{hearers.delete(f);};},()=>moment);return m?.owner===owner?m:null;};
