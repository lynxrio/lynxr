import {generationVideoUrl} from '../../shared/product';
import {sourceState} from '../../shared/creator-sources';
import {entries,type CreatorData} from './contracts';
import {linkName} from './pasted-link';
/** A video of someone else's that they put in, by link. */
export type Ref={url:string;from:'tiktok'|'instagram';who:string|null;title:string|null;/** Lynxr's own picture and copy of it. There is one once a script was written from it. */cover:string|null;clip:string|null;liked:boolean;/** The script made from it. */script:string|null;/** Shared to the app and not in the library yet. */shareId:string|null;at:string};
const stored=/^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/lynxr-(?:covers|clips)\/[\w./-]+$/;
const testing=/^http:\/\/127\.0\.0\.1:\d+\/storage\/v1\/object\/public\/lynxr-(?:covers|clips)\/[\w./-]+$/;
const file=(v:unknown,local:boolean)=>typeof v==='string'&&(stored.test(v)||local&&testing.test(v))?v:null;
const plain=(raw:unknown)=>{try{return generationVideoUrl(raw as string);}catch{return null;}};
/** Every video they put in once, newest first by when it first came in, wherever it came in: the library, a script, or shared from another app. `local`: a test build, whose server is this computer. */
export function savedVideos(data:CreatorData|null|undefined,links:{id:string;url:string;createdAt:string}[]=[],local=false):Ref[]{
 const all=new Map<string,Ref>(),gone=new Set<string>(),mark=(id:string)=>{try{return sourceState(data??{},id);}catch{return null;}};
 const put=(raw:unknown,at:unknown,more:Partial<Ref>)=>{
  const url=plain(raw);if(!url||gone.has(url))return;
  const {from,who}=linkName(url),was=all.get(url),when=typeof at==='string'?at:'',known=Object.fromEntries(Object.entries(more).filter(([,v])=>v));
  all.set(url,{...was??{url,from,who,title:null,cover:null,clip:null,liked:false,script:null,shareId:null,at:when},...known,...(was&&when&&(!was.at||when<was.at)?{at:when}:{})});
 };
 for(const item of Array.isArray(data?.library)?data.library:[]){
  if(!item||typeof item.id!=='string')continue;const state=mark(item.id),url=plain(item.url);
  if(state==='dismissed'){if(url){gone.add(url);all.delete(url);}continue;}
  put(item.url,item.addedAt,{title:item.title||null,liked:state==='saved'});
 }
 for(const job of entries(data??undefined)){
  const source=job.source as {title?:string;cover?:unknown;clip?:unknown}|undefined,url=plain(job.sourceUrl),was=url?all.get(url):undefined;
  put(job.sourceUrl,job.addedAt??job.createdAt,{title:was?.title||source?.title||null,cover:file(source?.cover,local),clip:file(source?.clip,local),script:was?.script??(job.status==='done'?job.id:null)});
 }
 for(const l of links)put(l.url,l.createdAt,{shareId:l.id});
 return [...all.values()].sort((a,b)=>b.at.localeCompare(a.at));
}
