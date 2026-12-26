import {randomUUID} from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import {File,Paths} from 'expo-file-system';
import {useEffect,useMemo,useSyncExternalStore} from 'react';
import {importPickedAudio,importPickedVideo} from './import';
import {addRecordingSlot,type Project} from './model';
import {studioService} from './service';
import {newShelf,withSound,without} from './shelf-project';
type Api=ReturnType<typeof studioService>;
const kept=new Map<string,Project|null>(),listeners=new Set<()=>void>();
const subscribe=(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f);};},keep=(owner:string,p:Project|null)=>{kept.set(owner,p);listeners.forEach(f=>f());return p;};
// One change at a time, each from what the last one left.
let line:Promise<unknown>=Promise.resolve();
const turn=<T,>(run:()=>Promise<T>)=>{const next=line.catch(()=>{}).then(run);line=next;return next;};
const throwAway=async(uri:string)=>{const f=new File(uri);if(f.exists)f.delete();};
/** Their B-roll and sounds. Null when there are none yet, undefined until it has been read. */
export function useShelf(owner:string):Project|null|undefined{
 const api=useMemo(()=>studioService(owner),[owner]);
 useEffect(()=>{if(!kept.has(owner))void turn(async()=>{if(!kept.has(owner))keep(owner,await api.shelf());}).catch(()=>{});},[api,owner]);
 return useSyncExternalStore(subscribe,()=>kept.get(owner));
}
async function mine(owner:string,api:Api){return await api.shelf()??await api.save(newShelf(owner,randomUUID,new Date().toISOString()),true);}
/** Every one that works is kept, also when another one doesn't. */
export async function each<T>(all:T[],one:(x:T)=>Promise<void>){let bad:unknown;for(const x of all)try{await one(x);}catch(e){bad??=e;}if(bad)throw bad;}
export async function addClips(owner:string,api:Api){
 const picked=await api.pickVideos(10);
 await each(picked,uri=>turn(async()=>{
  await importPickedVideo(uri,Paths.cache.uri,{saveDraft:async()=>{},removeTemporary:throwAway,importMedia:async source=>{
   let p=await mine(owner,api),shot=p.shots.find(s=>!p.takes.some(t=>t.shotId===s.id));
   if(!shot){p=await api.save(addRecordingSlot(p,randomUUID));shot=p.shots.at(-1)!;}
   keep(owner,await api.importMedia(p.id,shot.id,source));
  }});
 }));
}
export async function addSounds(owner:string,api:Api){
 const got=await DocumentPicker.getDocumentAsync({type:['audio/*'],copyToCacheDirectory:true,multiple:true});if(got.canceled)return;
 await each(got.assets,file=>turn(async()=>{
  await importPickedAudio(file.uri,Paths.cache.uri,{saveDraft:async()=>{},removeTemporary:throwAway,importMedia:async source=>{
   const p=await mine(owner,api),made=await api.importSound(p.id,source);
   keep(owner,await api.save(withSound(p,{id:randomUUID(),name:file.name.replace(/\.[^.]+$/,'').slice(0,60),...made})));
  }});
 }));
}
export const takeOff=(owner:string,api:Api,id:string)=>turn(async()=>{
 const p=await api.shelf();if(!p)return;const {next,file}=without(p,id);if(!file)return;
 const uri=await api.uri(p.id,file).catch(()=>null);keep(owner,await api.save(next));
 // Off the list is what counts. A file that can't be removed only takes up room.
 if(uri)await throwAway(uri).catch(()=>{});
});
