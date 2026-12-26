import {practiceScript} from '../onboarding/practice';
import {canRecordScript} from '../../../shared/product';
import type {Adaptation} from '../contracts';
import type {Project} from '../studio/model';
import type {Ref} from '../saved-videos';
import {savedScripts,unfilmed} from '../studio/own-script';
import {shelfSounds,shelfTakes} from '../studio/shelf-project';
import {none,scriptBrand,videoBrand,type Filing} from './brand-of';
import {blank,editable,postable} from './waiting';
/** What the three folders on home can be: a next step, a kind of file, or one brand. */
export const steps=['film','edit','post'] as const,files=['saved','videos','broll','sfx','pack','voice','scripts','finished'] as const;
export type Kind=(typeof steps)[number]|(typeof files)[number];
export type Choice=Kind|`brand:${string}`;
export const SFX_PACK_COUNT=42;
export const kindName:Record<Kind,string>={film:'to film',edit:'to edit',post:'to post',saved:'inspo videos',videos:'my videos',broll:'b-roll',sfx:'sfx',pack:'sfx pack',voice:'voiceovers',scripts:'scripts',finished:'finished'};
export const isKind=(v:string):v is Kind=>v in kindName;
export const brandPick=(id:string):Choice=>`brand:${id}`,brandIn=(p:Choice)=>isKind(p)?null:p.slice(6);
/** Until they choose: inspo videos, b-roll, sfx, and the bundled 42-sound sfx pack as the 4th folder. */
export const usual:readonly Choice[]=['saved','broll','sfx','pack'];
export function readPicks(raw:string|null):Choice[]|null{
 try{const v=JSON.parse(raw??'null') as unknown;return Array.isArray(v)&&(v.length===3||v.length===4)&&v.every(x=>typeof x==='string'&&(isKind(x)||x.startsWith('brand:')))&&new Set(v).size===v.length?v as Choice[]:null;}catch{return null;}
}
/** Their folders. A brand that has been deleted gives its place to the first usual one that isn't there already. */
export function picksNow(saved:readonly Choice[]|null,known:ReadonlySet<string>):Choice[]{
 const out=[...saved??usual],gone=(p:Choice)=>{const b=brandIn(p);return b!==null&&b!==none&&!known.has(b);};
 out.forEach((p,i)=>{if(gone(p))out[i]=usual.find(u=>!out.includes(u))!;});
 return out;
}
/** Puts one in a place. If it is already in another place the two swap, so there are never two of the same, and this is also how they are put in order. */
export function choose(now:readonly Choice[],at:number,pick:Choice):Choice[]{
 const out=[...now],was=out.indexOf(pick);if(was>=0)out[was]=out[at]!;out[at]=pick;return out;
}
/** One dragged to another place, with the ones in between making room. */
export function moved<T>(now:readonly T[],from:number,to:number):T[]{const out=[...now],[one]=out.splice(from,1);out.splice(to,0,one!);return out;}
/** A sound or a clip: on the shelf, or put straight into the video it is in. */
export type Heard={key:string;id:string;project:Project;shelf:boolean;kind:'imported'|'voice';name:string;file:string;duration:number};
export type Shown={key:string;id:string;project:Project;shelf:boolean;file:string;duration:number};
/** Every sound once, however many pieces it was cut into, and not again for each video it was taken off the shelf for. */
export function sounds(projects:Project[],shelf:Project|null):Heard[]{
 const kept=new Set(shelf?.edit?.sounds.map(s=>s.id));
 return [...shelf?shelfSounds(shelf).map(s=>({key:s.id,id:s.id,project:shelf,shelf:true,kind:s.kind,name:s.name,file:s.file,duration:s.duration})):[],...projects.flatMap(project=>{
  const track=project.audioMix?.track,all:{id:string;shelf?:string;kind:'imported'|'voice';name:string;file:string;duration:number}[]=project.edit?project.edit.sounds:track?[{id:'track',kind:'imported',name:'your sound',file:track.file,duration:track.duration}]:[],seen=new Set<string>();
  return all.filter(s=>!(s.shelf&&kept.has(s.shelf))&&!seen.has(s.file)&&!!seen.add(s.file)).map(({id,kind,name,file,duration})=>({key:project.id+file,id,project,shelf:false,kind,name,file,duration}));
 })];
}
/** What goes on top of a video: the shelf first, then what was put on top without being on it. */
export function broll(projects:Project[],shelf:Project|null):Shown[]{
 const kept=new Set(shelf?.takes.map(t=>t.id));
 return [...shelf?shelfTakes(shelf).map(t=>({key:t.id,id:t.id,project:shelf,shelf:true,file:t.file,duration:t.duration??0})):[],...projects.flatMap(project=>{
  const on=new Set(project.edit?.overlays.filter(o=>!(o.shelf&&kept.has(o.shelf))).map(o=>o.takeId));
  return project.takes.filter(t=>on.has(t.id)&&t.state==='ready').map(t=>({key:project.id+t.id,id:t.id,project,shelf:false,file:t.file,duration:t.duration??0}));
 })];
}
export type Inside={saved:Project[];written:Adaptation[];videos:Project[];clips:Shown[];sounds:Heard[];/** Videos of others, by link. */refs:Ref[];/** Count of bundled SFX pack clips. */packCount?:number};
export const howMany=(i:Inside)=>i.saved.length+i.written.length+i.videos.length+i.clips.length+i.sounds.length+i.refs.length+(i.packCount??0);
/** What is in one of them. Home counts it and library lists it, so the number on the front is always what they find. `projects` newest first and without damaged ones. */
export function inside(pick:Choice,from:{refs:Ref[];projects:Project[];shelf:Project|null;jobs:Adaptation[];entries:Adaptation[];filing:Filing;known:ReadonlySet<string>}):Inside{
 const {projects,shelf,jobs,filing,known}=from,saved=savedScripts(projects,from.entries),footage=projects.filter(p=>!blank(p)&&!unfilmed(p)),mine=footage.filter(p=>p.script.id!==practiceScript.id),no:Inside={saved:[],written:[],videos:[],clips:[],sounds:[],refs:[]};
 const brand=brandIn(pick);
 if(brand!==null)return {...no,saved:saved.filter(p=>videoBrand(p,filing,known)===brand),written:jobs.filter(j=>scriptBrand(j,filing,known)===brand),videos:footage.filter(p=>videoBrand(p,filing,known)===brand)};
 switch(pick as Kind){
  case 'film':{const begun=new Set(footage.map(p=>p.script.id));return {...no,saved,written:jobs.filter(j=>canRecordScript(j)&&!begun.has(j.id)&&!begun.has('original:'+j.id)),videos:mine.filter(p=>!editable(p)&&!postable(p))};}
  case 'edit':return {...no,videos:mine.filter(p=>editable(p)&&!postable(p))};
  case 'post':return {...no,videos:mine.filter(p=>{const posted=new Set((p.publications??[]).map(r=>r.exportId)),done=p.exports.filter(e=>e.status==='done');return done.length>0&&!done.some(e=>posted.has(e.id));})};
  case 'scripts':return {...no,saved,written:jobs};
  case 'saved':return {...no,refs:from.refs};
  case 'videos':return {...no,videos:footage};
  case 'finished':return {...no,videos:footage.filter(postable)};
  case 'broll':return {...no,clips:broll(projects,shelf)};
  case 'sfx':return {...no,sounds:sounds(projects,shelf).filter(s=>s.kind!=='voice')};
  // Their own come first, above the ones that come with the app.
  case 'pack':return {...no,sounds:sounds([],shelf).filter(s=>s.kind!=='voice'),packCount:SFX_PACK_COUNT};
  case 'voice':return {...no,sounds:sounds(projects,shelf).filter(s=>s.kind==='voice')};
 }
}
/** Only what is for one brand. Videos of others, b-roll and sounds are nobody's in particular, so they stay whole. */
export function within(all:Inside,brand:string,{filing,known}:{filing:Filing;known:ReadonlySet<string>}):Inside{
 return {...all,saved:all.saved.filter(p=>videoBrand(p,filing,known)===brand),written:all.written.filter(j=>scriptBrand(j,filing,known)===brand),videos:all.videos.filter(p=>videoBrand(p,filing,known)===brand)};
}
/** The folders library has: for a brand what was made for it, and in general every one there is (owner, 2026-12-24). */
export const shelves=(brand:string):readonly Kind[]=>brand===none?[...files,...steps]:['scripts','videos','finished'];
export const nameIn=(kind:Kind,brand?:string)=>kind==='videos'&&brand!==undefined&&brand!==none?'footage':kindName[kind];
/** The order they put library's folders in, by brand. */
export type Orders=Record<string,Kind[]>;
export function readOrders(raw:string|null):Orders{
 try{const o:unknown=JSON.parse(raw??'{}');if(!o||typeof o!=='object'||Array.isArray(o))return {};return Object.fromEntries(Object.entries(o).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,(v as unknown[]).filter((x):x is Kind=>typeof x==='string'&&isKind(x))]));}catch{return {};}
}
/** Every folder there is, theirs first in their order. One added later goes at the end, and none is ever missing or there twice. */
export function inOrder(all:readonly Kind[],theirs:readonly Kind[]=[]):Kind[]{return [...new Set([...theirs.filter(k=>all.includes(k)),...all])];}
