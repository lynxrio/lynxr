import type {CreatorData} from '../contracts';
import type {Project} from './model';
import {readProfile} from '../../../shared/creator-profile';
import {videoIdentity} from '../../../shared/creator-showcase';
export type CreatorContext={version:1;niches:string[];weeklyGoal:number;brand:{id:string;name:string;niche?:string;objective?:string}|null;capturedAt:string};
export type PublicationReport={version:1;id:string;url:string;exportId:string;reportedAt:string;verification:'creator_reported';sourceScriptId:string;editingRecipeRevision:number};
export function creatorContext(data:CreatorData,brandId:string|null|undefined,now:string):CreatorContext{
 const profile=readProfile(data),brand=(Array.isArray(data.brands)?data.brands:[]).find(b=>b?.id===brandId);
 return {version:1,niches:[...profile.niches],weeklyGoal:profile.weeklyGoal,brand:brand&&typeof brand.name==='string'?{id:brand.id,name:brand.name,...(typeof brand.niche==='string'?{niche:brand.niche}:{}),...(typeof brand.objective==='string'?{objective:brand.objective}:{})}:null,capturedAt:now};
}
export function reportPublication(p:Project,exportId:string,url:string,id:string,now:string):Project{
 const identity=videoIdentity(url),video=p.exports.find(e=>e.id===exportId&&e.status==='done');if(!identity||!video)throw Error('Choose a finished export and a valid Instagram or TikTok publication URL.');
 const u=new URL(url);u.search='';u.hash='';
 const report:PublicationReport={version:1,id,url:u.href,exportId,reportedAt:now,verification:'creator_reported',sourceScriptId:p.script.id,editingRecipeRevision:video.recipeRevision};
 const existing=p.publications??[];if(existing.some(r=>videoIdentity(r.url)===identity&&r.exportId===exportId))return p;
 return {...p,publications:[...existing,report]};
}
/** All relationships are explicit. A share outcome is never treated as a published result. */
export function evidenceSummary(p:Project){return {sourceUrl:p.script.snapshot.sourceUrl??null,scriptId:p.script.id,campaign:p.script.snapshot.campaignSource??p.script.snapshot.fromAgency??null,creator:p.creatorContext??null,decisions:p.editHistory??[],exports:p.exports.filter(e=>e.status==='done').map(e=>({id:e.id,recipeRevision:e.recipeRevision,processingSeconds:e.processingSeconds??null})),publications:p.publications??[],verifiedPerformanceSamples:0,learning:'No causal conclusion. Verified post-level observations and repeated samples are required.'};}
