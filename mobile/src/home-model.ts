import type {CreatorData} from './contracts';
import {readProfile} from '../../shared/creator-profile';
import {sourceState} from '../../shared/creator-sources';
import {generationVideoUrl} from '../../shared/product';
import type {ObservedPost} from './social-api';
const week=7*86400000;
export function homeModel(data:CreatorData,posts:ObservedPost[]|null,now=new Date()){
 const profile=readProfile(data),target=data.creatorProfile?profile.weeklyGoal:null;
 const day=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
 const start=day.getTime()-((day.getUTCDay()+6)%7)*86400000;
 const dated=posts?.filter(p=>p.posted_at&&Date.parse(p.posted_at)<=now.getTime())??null;
 const count=(a:number,b:number)=>dated!.filter(p=>Date.parse(p.posted_at!)>=a&&Date.parse(p.posted_at!)<b).length;
 let streak:number|null=null;
 if(dated&&target&&posts!.length<200){streak=0;let end=count(start,start+week)>=target?start+week:start;while(streak<52&&count(end-week,end)>=target){streak++;end-=week;}}
 sourceState(data,'__state_version_check__');
 const adaptations=Array.isArray(data.adaptations)?data.adaptations:[];
 const sources=(Array.isArray(data.library)?data.library:[]).flatMap(item=>{
  if(!item||typeof item.id!=='string')return [];
  try{
   const state=sourceState(data,item.id);if(state==='dismissed')return [];
   const url=generationVideoUrl(item.url),job=adaptations.find(a=>a.libraryId===item.id&&a.status==='done');
   const speech=job?.source?.script?.segments?.find(s=>typeof s?.[2]==='string'&&s[2].trim())?.[2];
   const text=job?.source?.shots?.find(s=>s?.onscreen_text?.trim())?.onscreen_text;
   return [{id:item.id,url,title:item.title||job?.source?.title||'Saved video reference',state,hook:speech||text||null,hookKind:speech?'Spoken reference':text?'On-screen text':null}];
  }catch{return [];}
 }).reverse();
 return {name:typeof data.name==='string'&&data.name.trim()?data.name.trim():null,profile,target,weekStart:new Date(start).toISOString(),observedThisWeek:dated?count(start,start+week):null,streakWeeks:streak,capped:posts?.length===200,recent:posts?.slice(0,5)??null,sources,pending:adaptations.filter(a=>a?.status==='queued'||a?.status==='running').length};
}
