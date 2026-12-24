import {randomUUID} from 'expo-crypto';
import {blank} from '../redesign/waiting';
import {creatorContext} from './intelligence';
import {newUnscriptedProject,type Project} from './model';
import type {studioService} from './service';
/** Somewhere for a video without a script to go: the empty one from last time, or a new one. */
export async function blankProject(owner:string,api:ReturnType<typeof studioService>,data:Parameters<typeof creatorContext>[0]|null|undefined):Promise<Project>{
 for(const p of (await api.list()).filter(p=>!p.damaged&&blank(p))){
  const draft=await api.readEditorDraft(p.id).catch(()=>({state:'pending' as const}));
  if(draft?.state!=='pending')return p;
 }
 const now=new Date().toISOString(),p=newUnscriptedProject(owner,randomUUID,now);
 if(data)p.creatorContext=creatorContext(data,null,now);
 return api.save(p,true);
}
