import {useMemo,useState} from 'react';
import {View} from 'react-native';
import {useRouter} from 'expo-router';
import type {CreatorData} from '../contracts';
import type {ObservedPost} from '../social-api';
import type {AccountEvidence} from '../../../shared/social-evidence';
import {sourceState} from '../../../shared/creator-sources';
import {readProfile} from '../../../shared/creator-profile';
import {showcase,videoIdentity,type ShowcaseObservation} from '../../../shared/creator-showcase';
import {FlowButton,FlowText,flowStyles} from './ui';

type RankedItem =
 | {kind:'lynxr'|'personal'|'niche_reference'|'saved_reference';key:string;url:string;title:string;views:number|null;likes:number|null;comments:number|null;observedAt?:string;sourceId?:string;tier:number}
 | {kind:'tracked';key:string;url:string;title:string;platform:'tiktok'|'instagram';views:number|null;likes:number|null;comments:number|null;observedAt:string|null;tier:number};

export function CreatorShowcase({owner,data,records,posts,view,action,busy}:{owner:string;data:CreatorData;records:AccountEvidence[]|null;posts?:ObservedPost[]|null;view:(url:string)=>void;action:(id:string,state:'saved'|'dismissed'|null)=>void;busy:boolean}){
 const router=useRouter(),[expanded,setExpanded]=useState<string|null>(null);
 const profile=readProfile(data),niche=profile.niches[0];
 const videos=useMemo<RankedItem[]>(()=>{
  const observations:ShowcaseObservation[]=(records??[]).flatMap(a=>a.snapshot.videos.flatMap(v=>v.url?[{ownerId:owner,ownership:'authorized_provider' as const,provider:a.snapshot.provider,platform:a.platform,url:v.url,title:v.caption||'Your TikTok video',observedAt:a.snapshot.observedAt,publishedAt:v.publishedAt,views:v.views,likes:v.likes,comments:v.comments,shares:v.shares}]:[]));
  const references=(data.library??[]).flatMap(item=>{
   if(!item||typeof item.url!=='string'||!videoIdentity(item.url)||sourceState(data,item.id)==='dismissed')return [];
   const job=data.adaptations?.find(j=>j.libraryId===item.id&&j.status==='done');
   // Only actual labelled brand context can establish a niche match.
   const brand=job?.brandId?(Array.isArray(data.brands)?data.brands:[]).find((b:{id:string})=>b?.id===job.brandId):null;
   return [{ownerId:owner,url:item.url,title:item.title||job?.source?.title||'Saved reference',niches:typeof brand?.niche==='string'?[brand.niche]:[],scriptId:job?.id??null,sourceId:item.id}];
  });
  const base=showcase({ownerId:owner,observations,references,niches:profile.niches}) as RankedItem[];
  const tracked=(posts??[]).flatMap<RankedItem>(p=>{
   if(p.origin!=='tracked')return [];
   const key=videoIdentity(p.url);
   if(!key)return [];
   return [{kind:'tracked',key,url:p.url,title:p.caption||`Your ${p.platform==='tiktok'?'TikTok':'Instagram'} video`,platform:p.platform,views:p.views,likes:p.likes,comments:p.comments,observedAt:p.metrics_at??p.posted_at,tier:1.5}];
  });
  const combined=[...base.map(v=>({...v,tier:v.kind==='lynxr'?0:v.kind==='personal'?1:v.kind==='niche_reference'?2:3})),...tracked];
  const metric=(a:RankedItem,b:RankedItem,k:'views'|'likes'|'comments')=>(b[k]??-1)-(a[k]??-1);
  combined.sort((a,b)=>a.tier-b.tier||metric(a,b,'views')||metric(a,b,'likes')||metric(a,b,'comments')||a.key.localeCompare(b.key));
  const seen=new Set<string>();
  return combined.filter(v=>{if(seen.has(v.key))return false;seen.add(v.key);return true;}).slice(0,8);
 },[owner,data,records,posts]);
 return <>
  <FlowText>Your top {videos.length}/8 videos</FlowText>
  <FlowText quiet>Your TikTok and Instagram videos appear first, ranked by observed views and engagement. Niche and saved references fill any remaining slots.</FlowText>
  {!videos.length&&<View style={flowStyles.card}><FlowText>Your next reference starts here.</FlowText><FlowText quiet>Connect TikTok/Instagram or share a video link directly to Lynxr to see your top 8 here.</FlowText><FlowButton label="Import or batch analyze links" onPress={()=>router.push('/inbox')}/></View>}
  {videos.map((v,idx)=>{
   const job=data.adaptations?.find(j=>j.status==='done'&&data.library?.some(l=>l.id===j.libraryId&&videoIdentity(l.url)===v.key));
   const source=job?.source;
   const badge=v.kind==='lynxr'?'Your Lynxr publication':v.kind==='personal'?'Your connected account':v.kind==='tracked'?`Your tracked ${v.platform==='tiktok'?'TikTok':'Instagram'}`:v.kind==='niche_reference'?'Niche recommendation':'Saved reference · recommendation';
   const isOwned=v.kind==='personal'||v.kind==='lynxr'||v.kind==='tracked';
   return <View key={v.key} style={flowStyles.card}>
    <FlowText quiet>#{idx+1} · {badge}</FlowText>
    <FlowText>{v.title}</FlowText>
    {isOwned?<><FlowText quiet>{v.views===null?'Views unavailable':`${v.views.toLocaleString()} views`} · {v.likes===null?'Likes unavailable':`${v.likes.toLocaleString()} likes`}</FlowText>{v.observedAt&&<FlowText quiet>Observed {new Date(v.observedAt).toLocaleDateString()} · account sample, not a causal result.</FlowText>}</>:<FlowText quiet>Personal performance metrics unavailable for this reference.</FlowText>}
    <View style={flowStyles.row}><FlowButton secondary label="Watch video" onPress={()=>view(v.url)}/><FlowButton secondary label={expanded===v.key?'Hide format':'Understand format'} onPress={()=>setExpanded(expanded===v.key?null:v.key)}/></View>
    {'sourceId' in v&&v.sourceId&&<View style={flowStyles.row}><FlowButton secondary label={sourceState(data,v.sourceId)==='saved'?'Unsave reference':'Save reference'} disabled={busy} onPress={()=>action(v.sourceId!,sourceState(data,v.sourceId!)==='saved'?null:'saved')}/><FlowButton secondary label="Dismiss reference" disabled={busy} onPress={()=>action(v.sourceId!,'dismissed')}/></View>}
    {expanded===v.key&&<View style={{gap:10}}>
     {source?<><FlowText>{source.title||'Analyzed source structure'}</FlowText><FlowText quiet>{source.duration?`${source.duration}s source · `:''}{source.shots?.length??0} analyzed shots</FlowText>{source.script?.segments?.slice(0,4).map((s,i)=><FlowText key={i}>{s[0]}–{s[1]}s · {s[2]}</FlowText>)}{source.shots?.slice(0,3).map((s,i)=><FlowText quiet key={i}>{s.visual||s.onscreen_text}</FlowText>)}<FlowButton secondary label="Open full source analysis" onPress={()=>router.push({pathname:'/scripts/[id]',params:{id:job!.id}})}/></>:<FlowText quiet>Analyze this video to inspect its actual hook, beats and shot structure. Performance alone does not explain why it worked.</FlowText>}
     <FlowButton label={source?'Generate my personalized script':'Analyze and create my script'} onPress={()=>router.push({pathname:'/create',params:{url:v.url}})}/>
    </View>}
   </View>;
  })}
  <View style={flowStyles.card}><FlowText>Hook starters{niche?` · ${niche}`:''}</FlowText><FlowText quiet>Writing prompts to personalize, not measured performance claims.</FlowText><FlowText>“The {niche||'creative'} mistake I wish I’d caught sooner…”</FlowText><FlowText>“Here’s what changed when I tried one different approach…”</FlowText><FlowButton secondary label="Build a script from inspiration" onPress={()=>router.push('/create')}/></View>
 </>;
}
