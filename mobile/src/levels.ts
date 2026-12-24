import {practiceScript} from './onboarding/practice';
import type {HomeVideo} from './home-model';
import type {Project} from './studio/model';
/** What kind of creator they are, from the most views one video of theirs ever got. Names and numbers are all here. */
export const levels=[
 {id:'normie',name:'mid-tier normie',views:0},
 {id:'mogger',name:'UGC mogger',views:10_000},
 {id:'micro',name:'micro influencer',views:100_000},
 {id:'influencer',name:'influencer',views:1_000_000},
 {id:'mega',name:'MEGA influencer',views:10_000_000},
 {id:'streamer',name:'stream demon',views:50_000_000},
 {id:'boss',name:'final boss',views:100_000_000},
] as const;
export type Level=(typeof levels)[number];
export type Best={views:number;weeks:number};
export const levelFor=(views:number):Level=>levels.reduce<Level>((at,l)=>views>=l.views?l:at,levels[0]);
/** The best ever, so nothing they reached is taken back when a video or an account goes away. */
export function bestOf(videos:HomeVideo[]|null,weeks:number|null,before:Best):Best{
 return {views:Math.max(before.views,...(videos??[]).map(v=>v.platform&&Number.isFinite(v.views)?v.views!:0)),weeks:Math.max(before.weeks,weeks??0)};
}
export const short=(n:number)=>n>=1e6?`${Math.floor(n/1e5)/10} million`:n>=1e3?`${Math.floor(n/100)/10}k`:String(n);
export type Step={id:string;kind:'step'|'level';/** For a level this is its own name. */title:string;detail:string|null;done:boolean;now:boolean;todo:'make'|'link'|null};
/** Everything on the way up, smallest first. The first thing not done yet is what they are on now. */
export function creatorPath({videos,projects,best,linked,names={}}:{videos:HomeVideo[]|null;projects:Project[];best:Best;/** null while that is still being looked up. */linked:boolean|null;names?:Record<string,string>}){
 const name=(l:Level)=>names[l.id]??l.name,posted=best.views>0||!!videos?.some(v=>v.platform)||projects.some(p=>!!p.publications?.length);
 const filmed=posted||projects.some(p=>p.script.id!==practiceScript.id&&p.takes.some(t=>t.state==='ready'&&t.kind!=='imported'));
 const seen=(goal:number)=>best.views>=goal?null:best.views?`your best is ${short(best.views)}`:null;
 const steps:Omit<Step,'now'|'todo'>[]=[
  {id:'account',kind:'step',title:'made your lynxr account',detail:'day one',done:true},
  {id:'filmed',kind:'step',title:'film your first video',detail:null,done:filmed},
  {id:'posted',kind:'step',title:'post it',detail:null,done:posted},
  {id:'1k',kind:'step',title:'a 1k view video',detail:seen(1000),done:best.views>=1000},
  {id:'weeks',kind:'step',title:'4 weeks in a row',detail:best.weeks>=4?null:best.weeks?`you’re on ${best.weeks}`:null,done:best.weeks>=4},
  ...levels.slice(1).map(l=>({id:l.id,kind:'level' as const,title:name(l),detail:`a ${short(l.views)} view video`,done:best.views>=l.views})),
 ];
 const at=steps.findIndex(s=>!s.done),level=levelFor(best.views),next=levels[levels.indexOf(level)+1]??null;
 return {level:name(level),next:next?{name:name(next),views:next.views}:null,steps:steps.map((s,i):Step=>{
  const now=i===at,link=now&&linked===false&&s.id!=='filmed';
  return {...s,title:s.done?({filmed:'filmed your first video',posted:'posted it'} as Record<string,string>)[s.id]??s.title:s.title,now,todo:!now?null:link?'link':'make',
   detail:link?'link your account to count it':now&&s.kind==='level'?seen(levels.find(l=>l.id===s.id)!.views)??s.detail:s.detail};
 })};
}
