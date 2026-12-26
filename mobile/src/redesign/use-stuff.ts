import {useCallback,useMemo,useState} from 'react';
import {entries} from '../contracts';
import {useLibrary} from '../library';
import {brandDisplay} from '../script-display';
import type {Project} from '../studio/model';
import {studioService} from '../studio/service';
import {useShelf} from '../studio/shelf';
import {workspace} from '../workspace';
import {none} from './brand-of';
import {useFiling} from './filing';
import {inside,within,type Kind} from './folder-choice';
import {useShown} from './front';
import {useSaved} from './use-saved';
/** Everything they have, and what of it is in one folder. Library counts with it and the folder's own page lists with it, so the two always agree. */
export function useStuff(owner:string){
 const {data,error,loading,refresh}=useLibrary(),filing=useFiling(owner),shelf=useShelf(owner),links=useSaved(owner),[attempt,setAttempt]=useState(0);
 // What they filmed, pasted or typed lives on this iPhone, so it shows with no connection too.
 const studio=useMemo(()=>studioService(owner),[owner]),[local,setLocal]=useState<Project[]|null>(null),[localError,setLocalError]=useState<string|null>(null);
 useShown(useCallback(()=>{
  let on=true;
  void studio.list().then(all=>{if(on){setLocal(all.filter(p=>!p.damaged));setLocalError(null);}}).catch(()=>{if(on){setLocal(old=>old??[]);setLocalError('What’s saved on this iPhone didn’t load. It’s safe. Pull down to try again.');}});
  return()=>{on=false;};
 },[studio,attempt]));
 const again=useCallback(()=>setAttempt(n=>n+1),[]);
 const brands=useMemo(()=>workspace(data,'brand',null).brands,[data]),known=useMemo(()=>new Set(brands.map(b=>b.id)),[brands]);
 const heads=useMemo(()=>[...brands.map(b=>({id:b.id,name:brandDisplay(b),own:true})),{id:none,name:'general',own:false}],[brands]);
 const jobs=useMemo(()=>workspace(data,'all',null).groups.flatMap(g=>g.jobs),[data]),projects=useMemo(()=>[...local??[]].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)),[local]);
 /** Without a brand it is all of that kind, whoever it is for. */
 const holds=useCallback((kind:Kind,brand?:string)=>{const from={refs:links.refs,projects,shelf:shelf??null,jobs,entries:entries(data),filing:filing??{},known},all=inside(kind,from);return brand===undefined?all:within(all,brand,from);},[links.refs,projects,shelf,jobs,data,filing,known]);
 return {data,error,loading,refresh,filing,links,studio,local,localError,attempt,again,brands,known,heads,projects,holds,waiting:!data&&loading&&!error||!local||!filing};
}
