import {randomUUID} from 'expo-crypto';
import {useCallback,useMemo,useRef,useState} from 'react';
import {shareInbox,type SharedLink} from '../../modules/lynxr-share-inbox';
import {useLibrary} from '../library';
import {client} from '../native-client';
import {productApi} from '../product-api';
import {savedVideos,type Ref} from '../saved-videos';
import {useShown} from './front';
/** The videos they put in, and what they do to one. A heart is there at once and goes back if it couldn't be kept. */
export function useSaved(owner:string){
 const {data,refresh}=useLibrary(),api=useMemo(()=>productApi(client!,owner),[owner]),[links,setLinks]=useState<SharedLink[]>([]),[now,setNow]=useState<Record<string,boolean|'gone'>>({}),line=useRef<Promise<unknown>>(Promise.resolve());
 const look=useCallback(()=>shareInbox.list(owner).then(setLinks).catch(()=>{}),[owner]);
 useShown(useCallback(()=>{void look();},[look]));
 const refs=useMemo(()=>savedVideos(data,links,process.env.EXPO_PUBLIC_LOCAL_TEST==='1').flatMap(r=>{const n=now[r.url];return n==='gone'?[]:n===undefined?[r]:[{...r,liked:n}];}),[data,links,now]);
 const mark=useCallback((of:Pick<Ref,'url'>&{shareId?:string|null},how:'add'|'like'|'unlike'|'remove')=>{
  if(how!=='add')setNow(n=>({...n,[of.url]:how==='remove'?'gone':how==='like'}));
  const next=line.current.catch(()=>{}).then(async()=>{
   try{
    await api.sourceMark({id:'saved_'+randomUUID(),url:of.url},how);
    if(how==='remove'&&of.shareId)await shareInbox.acknowledge(of.shareId,owner).catch(()=>{});
    await Promise.all([refresh(),look()]);
   }finally{setNow(({[of.url]:_,...rest})=>rest);}
  });
  line.current=next;return next;
 },[api,owner,refresh,look]);
 return {refs,mark};
}
