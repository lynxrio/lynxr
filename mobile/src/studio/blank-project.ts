import {randomUUID} from 'expo-crypto';
import {blank} from '../redesign/waiting';
import {creatorContext} from './intelligence';
import {newUnscriptedProject,type Project} from './model';
import type {studioService} from './service';
// Somewhere for a video without a script to go: the empty one from last time, or a new one.
let last:Promise<unknown>=Promise.resolve();
/** One at a time, so the camera and the editor getting ready together share one instead of making two. */
export function blankProject(...from:Parameters<typeof find>){const next=last.catch(()=>{}).then(()=>find(...from));last=next;return next;}
async function find(owner:string,api:ReturnType<typeof studioService>,data:Parameters<typeof creatorContext>[0]|null|undefined):Promise<Project>{
 for(const p of (await api.list()).filter(p=>!p.damaged&&blank(p))){
  const draft=await api.readEditorDraft(p.id).catch(()=>({state:'pending' as const}));
  if(draft?.state!=='pending')return p;
 }
 const now=new Date().toISOString(),p=newUnscriptedProject(owner,randomUUID,now);
 if(data)p.creatorContext=creatorContext(data,null,now);
 return api.save(p,true);
}
