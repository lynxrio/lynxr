import {newProject,type Project,type Take} from './model';
import {plain,type Edit,type Sound} from './timeline';
import type {Adaptation} from '../contracts';
// B-roll and sound effects that belong to no video yet. They are kept as one more project, so they are as private and as safe as the others and go when the account does. It is never listed as a video.
const shelfId='lynxr:shelf';
export const isShelf=(p:{script?:{id?:string}})=>p.script?.id===shelfId;
const nothing=():Edit=>({version:1,clips:[],words:[],sounds:[],effects:[],overlays:[],captions:{...plain,on:false,y:0.8,scale:1,cues:{}},from:{}});
export const newShelf=(owner:string,uuid:()=>string,now:string):Project=>({...newProject(owner,{id:shelfId,status:'done',title:'Shelf'} as Adaptation,'Shelf',uuid,now),edit:nothing()});
export const shelfTakes=(p:Project|null|undefined):Take[]=>[...p?.takes??[]].filter(t=>t.state==='ready').reverse();
export const shelfSounds=(p:Project|null|undefined):Sound[]=>[...p?.edit?.sounds??[]].reverse();
export const withSound=(p:Project,s:Pick<Sound,'id'|'name'|'file'|'duration'|'waveform'>):Project=>{const edit=p.edit??nothing();return {...p,edit:{...edit,sounds:[...edit.sounds,{...s,kind:'imported',at:0,start:0,end:s.duration,volume:0.5,fadeIn:0,fadeOut:0}]}};};
/** Taken off the shelf, with the file that can go too. Videos it was used in have their own copy. */
export function without(p:Project,id:string):{next:Project;file:string|null}{
 const take=p.takes.find(t=>t.id===id),sound=p.edit?.sounds.find(s=>s.id===id);
 if(take){const shots=p.shots.filter(s=>s.id!==take.shotId);return {next:{...p,takes:p.takes.filter(t=>t.id!==id),shots:shots.length?shots:p.shots.map(s=>({...s,selectedTakeId:null}))},file:take.file};}
 return sound?{next:{...p,edit:{...p.edit!,sounds:p.edit!.sounds.filter(s=>s.id!==id)}},file:sound.file}:{next:p,file:null};
}
