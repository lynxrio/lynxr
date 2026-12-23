import type {CreatorData} from './contracts';
import {readProfile} from '../../shared/creator-profile';
import {sourceState} from '../../shared/creator-sources';
import {generationVideoUrl} from '../../shared/product';
import type {ObservedPost} from './social-api';
import {videoIdentity} from '../../shared/creator-showcase';
import type {AccountEvidence} from '../../shared/social-evidence';
import type {Project} from './studio/model';
const week=7*86400000;
export type HomeVideo={key:string;url:string|null;title:string|null;platform:'tiktok'|'instagram'|null;posted_at:string|null;views:number|null;likes:number|null;comments:number|null;asOf:string|null;project?:string;film?:{project:string;file:string;start:number}};
const newest=(a:HomeVideo,b:HomeVideo)=>(Date.parse(b.posted_at??'')||0)-(Date.parse(a.posted_at??'')||0);
/** The person's own posts from every connected source, once each, newest first. A cover appears only when the finished video is on this iPhone. */
export function postedVideos(records:AccountEvidence[]|null,posts:ObservedPost[]|null,projects:Project[]):HomeVideo[]{
 const films=new Map<string,HomeVideo['film']>();
 for(const p of projects)for(const r of p.publications??[]){const key=videoIdentity(r.url),done=p.exports.find(e=>e.id===r.exportId&&e.status==='done');if(key&&done)films.set(key,{project:p.id,file:done.file,start:0.4});}
 const all:HomeVideo[]=[
  ...(records??[]).flatMap(a=>a.snapshot.videos.map(v=>({key:(v.url&&videoIdentity(v.url))||`${a.platform}:${v.id}`,url:v.url,title:v.caption,platform:a.platform,posted_at:v.publishedAt,views:v.views,likes:v.likes,comments:v.comments,asOf:a.snapshot.observedAt}))),
  ...(posts??[]).map(p=>({key:videoIdentity(p.url)??`post:${p.id}`,url:p.url,title:p.caption,platform:p.platform,posted_at:p.posted_at,views:p.views,likes:p.likes,comments:p.comments,asOf:p.metrics_at})),
 ];
 const seen=new Set<string>();
 return all.filter(v=>{if(seen.has(v.key))return false;seen.add(v.key);return true;}).map(v=>({...v,film:films.get(v.key)})).sort(newest);
}
/** Without social accounts the only dated fact is when a take was filmed. One entry per project per day; never called a post. */
export function filmedVideos(projects:Project[]):HomeVideo[]{
 return projects.flatMap(p=>{
  const takes=p.takes.filter(t=>t.state==='ready'),days=new Map(takes.map(t=>[new Date(t.createdAt).toDateString(),t]));
  return [...days].map(([day,t])=>({key:p.id+day,url:null,title:p.script.title,platform:null,posted_at:t.createdAt,views:null,likes:null,comments:null,asOf:null,project:p.id,film:{project:p.id,file:t.file,start:t.attempt?.start??0}}));
 }).sort(newest);
}
/** Monday to sunday, true on every day with a post. `offset` is Date.getTimezoneOffset(), so a late post counts for the day the creator had. */
export function postingWeek(dates:(string|null)[],now=new Date(),offset=0){
 const local=(ms:number)=>Math.floor((ms-offset*60000)/86400000),today=local(now.getTime()),index=(today+3)%7,days=Array<boolean>(7).fill(false);
 for(const d of dates){const ms=d?Date.parse(d):NaN,i=local(ms)-today+index;if(ms<=now.getTime()&&i>=0&&i<7)days[i]=true;}
 return {days,today:index};
}
export function homeModel<P extends {posted_at:string|null}=ObservedPost>(data:CreatorData,posts:P[]|null,now=new Date(),offset=0){
 const profile=readProfile(data),target=data.creatorProfile?profile.weeklyGoal:null;
 const here=new Date(now.getTime()-offset*60000),day=new Date(Date.UTC(here.getUTCFullYear(),here.getUTCMonth(),here.getUTCDate()));
 const start=day.getTime()-((day.getUTCDay()+6)%7)*86400000+offset*60000;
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
 return {name:typeof data.name==='string'&&data.name.trim()?data.name.trim():null,profile,target,weekStart:new Date(start).toISOString(),observedThisWeek:dated?count(start,start+week):null,streakWeeks:streak,capped:(posts?.length??0)>=200,recent:posts?.slice(0,5)??null,sources,pending:adaptations.filter(a=>a?.status==='queued'||a?.status==='running').length};
}
export type Win={video:HomeVideo;views:number;usual:number;times:number};
const fresh=30*86400000,enough=5,compared=20,many=5,floor=1000;
/**
 * Videos doing far better than this person's own usual, best first. Usual is the middle of their latest other videos on the same platform,
 * so one earlier hit doesn't move it. Too few videos, or too few views to mean anything, is no win rather than a guess.
 */
export function bigWins(videos:HomeVideo[]|null,now=new Date()):Win[]{
 const counted=(videos??[]).filter(v=>v.platform&&v.views!==null&&v.posted_at&&Date.parse(v.posted_at)<=now.getTime()).sort(newest);
 return counted.flatMap(video=>{
  if(now.getTime()-Date.parse(video.posted_at!)>fresh||video.views!<floor)return [];
  const rest=counted.filter(v=>v.key!==video.key&&v.platform===video.platform).slice(0,compared).map(v=>v.views!).sort((a,b)=>a-b);
  if(rest.length<enough)return [];
  const half=rest.length>>1,usual=Math.round(rest.length%2?rest[half]!:(rest[half-1]!+rest[half]!)/2),times=Math.floor(video.views!/usual);
  return usual>0&&times>=many?[{video,views:video.views!,usual,times}]:[];
 }).sort((a,b)=>b.times-a.times);
}
